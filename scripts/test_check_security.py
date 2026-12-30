import shutil
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
URL = 'https://example.org/reference'


class StaticSecurityTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        directory = tempfile.TemporaryDirectory()
        cls.addClassCleanup(directory.cleanup)
        cls.root = Path(directory.name)
        shutil.copytree(ROOT / 'docs', cls.root / 'docs')
        (cls.root / 'docs' / 'security-fixtures').mkdir()
        (cls.root / 'scripts').mkdir()
        shutil.copy(ROOT / 'scripts/check-security.py', cls.root / 'scripts')
        for name in ('package.json', 'package-lock.json', '.node-version'):
            shutil.copy(ROOT / name, cls.root)

    def check(self, content, extension='html'):
        path = self.root / 'docs' / 'security-fixtures' / f'fixture.{extension}'
        path.write_text(content, encoding='utf-8')
        try:
            return subprocess.run(
                [sys.executable, str(self.root / 'scripts/check-security.py')],
                capture_output=True, text=True, check=False,
            )
        finally:
            path.unlink()

    def test_user_navigation(self):
        result = self.check(
            f'<a href="{URL}">引用元</a>\n'
            f'<a href="{URL}?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">原典</a>'
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.strip(), 'security invariants: ok')

    def test_tool_csp_is_the_only_wasm_exception(self):
        path = self.root / 'docs/_headers'
        original = path.read_text(encoding='utf-8')
        cases = (
            original.replace("script-src 'self';", "script-src 'self' 'wasm-unsafe-eval';", 1),
            original.replace('/tools/*', '/guide/*'),
            original.replace('/tools/*\n  ! Content-Security-Policy', '/tools/*'),
            original.replace("connect-src 'none';", "connect-src 'none' 'self';", 1),
            original.replace("'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'",
                             "'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src *"),
            original + '\n/guide/*\n  Content-Security-Policy: script-src \'self\' \'wasm-unsafe-eval\'\n',
        )
        try:
            for headers in cases:
                with self.subTest(headers=headers):
                    path.write_text(headers, encoding='utf-8')
                    result = self.check('')
                    self.assertEqual(result.returncode, 1, result.stdout)
                    self.assertIn('CSP', result.stderr)
        finally:
            path.write_text(original, encoding='utf-8')

    def test_external_references_outside_navigation(self):
        cases = {
            'html': [
                f'<img src="{URL}">',
                f'<source srcset="/same.webp 1x, {URL} 2x">',
                f'<link rel="prefetch" href="{URL}">',
                f'<script src="{URL}"></script>',
                f'<style>body {{ background: url("{URL}") }}</style>',
                f'<meta http-equiv="refresh" content="0; url={URL}">',
                f'<form action="{URL}"></form>',
                f'<iframe src="{URL}"></iframe>',
                f'<object data="{URL}"></object>',
                f'<svg><a href="{URL}">SVG</a></svg>',
                f'<textarea><a href="{URL}">出典</a></textarea>',
                f'<a href="{URL}">出典</a><img src="{URL}">',
                f'<a href="{URL}" target="_blank">出典</a>',
                f'<a href="{URL}" target="_blank" rel="noopener">出典</a>',
                f'<a href="{URL}" download>出典</a>',
                '<a href="http://example.org/reference">出典</a>',
                '<a href="https://example.org:99999/reference">出典</a>',
            ],
            'css': [f'@import "{URL}";'],
            'drawio.svg': [f'<svg><a href="{URL}">SVG</a></svg>'],
        }
        for extension, pages in cases.items():
            for page in pages:
                with self.subTest(extension=extension, page=page):
                    result = self.check(page, extension)
                    self.assertEqual(result.returncode, 1, result.stdout)
                    self.assertIn('外部 origin reference', result.stderr)

    def test_same_origin_lookalike_is_external(self):
        result = self.check('<img src="https://radiation.moe.example.org/image.png">')
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn('外部 origin reference', result.stderr)

    def test_drawio_svg_root_namespace(self):
        svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>図</text></svg>'
        result = self.check('<?xml version="1.0" encoding="UTF-8"?>\n<!-- draw.io -->\n' + svg, 'drawio.svg')
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_drawio_svg_namespace_does_not_exempt_references(self):
        cases = [
            '<svg xmlns="http://www.w3.org/2000/svg"><image href="http://www.w3.org/2000/svg"/></svg>',
            '<svg xmlns="https://example.org"><text>図</text></svg>',
            '<!-- <svg xmlns="http://www.w3.org/2000/svg"> --><svg/>',
        ]
        for svg in cases:
            with self.subTest(svg=svg):
                result = self.check(svg, 'drawio.svg')
                self.assertEqual(result.returncode, 1, result.stdout)
                self.assertIn('外部 origin reference', result.stderr)

    def test_ping_is_forbidden_even_with_same_origin_url(self):
        result = self.check('<a href="/reference" ping="/telemetry">出典</a>')
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn('<a ping> は使用できません', result.stderr)

    def test_base_cannot_set_a_default_target(self):
        result = self.check(f'<base target="_blank"><a href="{URL}">出典</a>')
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn('<base> は使用できません', result.stderr)

    def test_pdf_links_require_an_exception(self):
        for url in ('https://example.org/reference.pdf', '/reference%2ePDF?edition=2#page=3'):
            with self.subTest(url=url):
                result = self.check(f'<a href="{url}">出典</a>')
                self.assertEqual(result.returncode, 1, result.stdout)
                self.assertIn('例外一覧にない PDF への直接リンク', result.stderr)
        url = 'https://nepp.nasa.gov/files/19493/T031206_MT29F2G08B.pdf'
        result = self.check(f'<a href="{url}">出典</a>')
        self.assertEqual(result.returncode, 0, result.stderr)
