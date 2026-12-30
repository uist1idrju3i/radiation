#!/usr/bin/env python3
"""Validate static security invariants for the radiation site."""

import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
errors = []

def fail(message):
    errors.append(message)

headers = (ROOT / 'docs/_headers').read_text(encoding='utf-8')
required = [
    '! Access-Control-Allow-Origin',
    'X-Content-Type-Options: nosniff',
    'X-Frame-Options: DENY',
    'Referrer-Policy: no-referrer',
    'Cross-Origin-Embedder-Policy: require-corp',
    'Cross-Origin-Opener-Policy: same-origin',
    'Cross-Origin-Resource-Policy: same-origin',
    'Cache-Control: public, max-age=0, must-revalidate, no-transform',
]
for directive in required:
    if directive not in headers:
        fail(f'_headers に必須 directive がありません: {directive}')

def check_csp_rules(source):
    csp_name = 'content-security-policy'
    rules = []
    route = None
    for raw in source.splitlines():
        line = raw.strip()
        if not line or line.startswith('#'):
            continue
        if not raw[0].isspace():
            route = line
            continue
        if line.lower() == f'! {csp_name}':
            rules.append((route, None))
        elif line.split(':', 1)[0].lower() == csp_name:
            rules.append((route, line.partition(':')[2].strip()))

    expected_routes = [('/*', False), ('/tools/*', True), ('/tools/*', False),
                       ('/sw.js', True), ('/sw.js', False)]
    if [(path, value is None) for path, value in rules] != expected_routes:
        fail('_headers の CSP は /*、/tools/*、/sw.js にのみ、この順で設定してください')
        return

    def directives(policy):
        values = {}
        for part in policy.split(';'):
            words = part.lower().split()
            if not words:
                continue
            key, *args = words
            if key in values:
                fail(f'CSP に重複した directive があります: {key}')
            values[key] = args
        return values

    page, tools, sw = (directives(rules[i][1]) for i in (0, 2, 4))
    if page.get('connect-src') != ["'none'"] or page.get('script-src') != ["'self'"]:
        fail('ページ本体の CSP は connect-src none、script-src self に固定してください')
    if any("'wasm-unsafe-eval'" in args for policy in (page, sw) for args in policy.values()):
        fail('wasm-unsafe-eval は /tools/* にのみ指定できます')
    if tools != {**page, 'script-src': ["'self'", "'wasm-unsafe-eval'"]}:
        fail('/tools/* の CSP は script-src の wasm-unsafe-eval 以外をページ本体と同じにしてください')
    if sw.get('connect-src') != ["'self'"] or sw.get('script-src') != ["'self'"]:
        fail('/sw.js の CSP は cache 更新のための connect-src self、script-src self に固定してください')
    for name, args in {'default-src': ["'none'"], 'worker-src': ["'self'"],
                       'object-src': ["'none'"]}.items():
        if page.get(name) != args:
            fail(f'ページ本体の CSP に必須 directive がありません: {name}')


check_csp_rules(headers)

pdf_link_exceptions = {
    'https://nepp.nasa.gov/files/19493/T031206_MT29F2G08B.pdf',
    'https://nepp.nasa.gov/files/25337/Oldham_NSREC2011SC.pdf',
    'https://nepp.nasa.gov/files/19773/06_301_Task%2014%20-%20Charge%20Generation%20and%20Collection%20from%20Heavy%20Ions%20and%20Protons%20-%20102197.3.14.4%20Johnston.pdf',
    'https://rstein.web.cern.ch/sites/test-static-05.web.cern.ch/files/Presentations/2014-01-XX_ASAP14_accelerator_school/ASAP14_BeamInstrumentation_1.pdf',
    'https://nepp.nasa.gov/docs/tasks/EEE-Parts-Bulletin/EEE-PartsBltn_2020V12-No1-201119-PEMs-Part2-CL20-6169.pdf',
}


def is_pdf_path(url):
    return unquote(re.split(r'[?#]', url, maxsplit=1)[0]).lower().endswith('.pdf')


class HtmlNavigation(HTMLParser):
    anchor = re.compile(
        r'<a href="(?P<url>https://[^\s"\'<>\\]+)"'
        r'(?: target="_blank" rel="noopener noreferrer")?>'
    )
    text_tags = {'iframe', 'noembed', 'noframes', 'noscript', 'plaintext', 'textarea', 'title', 'xmp'}

    def __init__(self, text):
        super().__init__()
        self.line_offsets = [0, *(match.end() for match in re.finditer('\n', text))]
        self.url_offsets = set()
        self.foreign_tags = []
        self.text_tag = None
        self.has_ping = False
        self.has_base = False
        self.unapproved_pdf_links = set()
        self.feed(text)
        self.close()

    def handle_starttag(self, tag, attrs):
        if self.text_tag:
            return
        if tag in self.text_tags:
            self.text_tag = tag
        if tag in ('svg', 'math'):
            self.foreign_tags.append(tag)
        if tag == 'base':
            self.has_base = True
        if tag != 'a':
            return
        for name, value in attrs:
            if name == 'href' and value and is_pdf_path(value) and value not in pdf_link_exceptions:
                self.unapproved_pdf_links.add(value)
        if any(name == 'ping' for name, _ in attrs):
            self.has_ping = True
        if self.foreign_tags:
            return
        match = self.anchor.fullmatch(self.get_starttag_text())
        if not match:
            return
        url = attrs[0][1]
        if url != match['url'].replace('&amp;', '&') or https_origin(url) is None:
            return
        line, column = self.getpos()
        self.url_offsets.add(self.line_offsets[line - 1] + column + match.start('url'))

    def handle_endtag(self, tag):
        if self.text_tag:
            if self.text_tag == tag and tag != 'plaintext':
                self.text_tag = None
            return
        if self.foreign_tags and self.foreign_tags[-1] == tag:
            self.foreign_tags.pop()


def https_origin(url):
    if not url.lower().startswith('https://') or '\\' in url or any(c.isspace() for c in url):
        return None
    try:
        parts = urlsplit(url)
        if parts.hostname and parts.username is None and parts.password is None:
            return parts.hostname, 443 if parts.port is None else parts.port
    except ValueError:
        return None
    return None


# AI 生成の来歴を示す C2PA メタデータ内の URL は、読み込まれない。内容を変えたら hash を見直す。
c2pa_exempt = {
    ROOT / 'docs/social-preview-source.png': 'dca0158d19278c3ccdc0c689e5a5290c2e5a4f4d09de9e4ef43d35fe40db24e3',
}

svg_namespace = re.compile(
    r'\A(?:<\?xml [^?]*\?>\s*)?(?:<!--[^<]*?-->\s*)?'
    r'<svg\s+xmlns="(?P<url>http://www\.w3\.org/2000/svg)"',
)

for path in (ROOT / 'docs').rglob('*'):
    if not path.is_file() or path.name == '_headers':
        continue
    if path in c2pa_exempt:
        if hashlib.sha256(path.read_bytes()).hexdigest() != c2pa_exempt[path]:
            fail(f'C2PA 例外の hash が一致しません: {path.relative_to(ROOT)}')
        continue
    text = path.read_bytes().decode('utf-8', errors='ignore')
    navigation_offsets = set()
    namespace = svg_namespace.match(text) if path.name.endswith('.drawio.svg') else None
    if path.suffix.lower() == '.html':
        navigation = HtmlNavigation(text)
        if navigation.has_ping:
            fail(f'<a ping> は使用できません: {path.relative_to(ROOT)}')
        if navigation.has_base:
            fail(f'<base> は使用できません: {path.relative_to(ROOT)}')
        for url in sorted(navigation.unapproved_pdf_links):
            fail(f'例外一覧にない PDF への直接リンク: {path.relative_to(ROOT)} -> {url}')
        navigation_offsets = navigation.url_offsets
    for match in re.finditer(r'https?://[^\s"\'<>)]+', text, re.IGNORECASE):
        if match.start() in navigation_offsets or (namespace and match.start() == namespace.start('url')):
            continue
        url = match.group()
        if https_origin(url) not in (('radiation.moe', 443), ('radiation-moe.pages.dev', 443)):
            fail(f'外部 origin reference があります: {path.relative_to(ROOT)} -> {url}')

app = (ROOT / 'docs/app.js').read_text(encoding='utf-8')
for api in ('fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'EventSource'):
    if api in app:
        fail(f'docs/app.js に通信 API があります: {api}')


# browser E2E が使う npm / Node 設定を必須にし、direct dependency は exact version で固定する。
package_json = ROOT / 'package.json'
package_lock = ROOT / 'package-lock.json'
node_version = ROOT / '.node-version'
for required_file in (package_json, package_lock, node_version):
    if not required_file.exists():
        fail(f'browser E2E に必要なファイルがありません: {required_file.relative_to(ROOT)}')

if package_json.exists() and package_lock.exists():
    package_data = json.loads(package_json.read_text(encoding='utf-8'))
    lock_data = json.loads(package_lock.read_text(encoding='utf-8'))
    lock_root = lock_data.get('packages', {}).get('', {})
    for section in ('dependencies', 'devDependencies'):
        dependencies = package_data.get(section, {})
        if dependencies != lock_root.get(section, {}):
            fail(f'package.json と package-lock.json の {section} が一致しません')
        for name, spec in dependencies.items():
            if spec.startswith(('^', '~')):
                fail(f'npm dependency は exact version にしてください: {name}')
            locked = lock_data.get('packages', {}).get(f'node_modules/{name}', {})
            if locked.get('version') != spec:
                fail(f'npm dependency の lockfile version が一致しません: {name}')

if node_version.exists() and not re.fullmatch(r'\d+\.\d+\.\d+', node_version.read_text(encoding='utf-8').strip()):
    fail('.node-version は major.minor.patch 形式で固定してください')

sw = (ROOT / 'docs/sw.js').read_text(encoding='utf-8')
match = 'asset-manifest.json' in sw
if not match:
    fail('docs/sw.js が asset manifest を読んでいません')
manifest = ROOT / 'docs/asset-manifest.json'
if not manifest.exists():
    fail('docs/asset-manifest.json がありません')
else:
    data = json.loads(manifest.read_text(encoding='utf-8'))
    sw_version = re.search(r'assetManifestVersion\s*=\s*(\d+)', sw)
    manifest_version = data.get('version')
    valid_manifest_version = isinstance(manifest_version, int) and not isinstance(manifest_version, bool) and manifest_version > 0
    if not sw_version or not valid_manifest_version or int(sw_version.group(1)) != manifest_version:
        fail('asset manifest version と docs/sw.js の assetManifestVersion は正の整数で一致している必要があります')
    for asset in data.get('precache', []):
        if asset in ('/', '/index.html'):
            target = ROOT / 'docs/index.html'
        else:
            target = ROOT / 'docs' / asset.lstrip('/')
        if not target.exists():
            fail(f'precache asset が実在しません: {asset}')

if errors:
    for error in errors:
        print(f'error: {error}', file=sys.stderr)
    sys.exit(1)
print('security invariants: ok')
