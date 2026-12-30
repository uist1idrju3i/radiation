"""Generate offline license pages and the relinkable source archive."""

from html import escape
from pathlib import Path
import re
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[2]
TOOLS = ROOT / "tools"
PAGES = ROOT / "docs/tools/shieldose2"
CRATE = TOOLS / "crates/rad-shieldose2"

LICENSE_PAGE = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title} | radiation.moe</title>
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="/style.css">
  <script src="/app.js" defer></script>
</head>
<body>
  <a class="skip" href="#main">本文へ移動</a>
  <header class="site-header"><div class="shell header-inner">
    <a class="brand" href="/">radiation.moe</a>
    <nav aria-label="メインメニュー">
      <a href="/guide/">技術解説</a>
      <a href="/tools/" aria-current="location">ツール</a>
      <a href="https://deepwiki.com/uist1idrju3i/radiation">DeepWiki</a>
    </nav>
  </div></header>
  <main id="main" class="shell prose" tabindex="-1">
    <h1>{title}</h1>
    <p><a href="/tools/shieldose2/">SHIELDOSE-2 に戻る</a></p>
<pre>{text}</pre>
  </main>
  <footer class="site-footer"><div class="shell">当サイトは現状有姿で提供し、いかなる保証も行いません。</div></footer>
</body>
</html>
"""


def main():
    license_ = (CRATE / "upstream/LICENCE").read_text()
    split = license_.index("GNU GENERAL PUBLIC LICENSE\n")
    for slug, title, body in (
        ("lgpl-3.0", "GNU Lesser General Public License v3", license_[:split].rstrip()),
        ("gpl-3.0", "GNU General Public License v3", license_[split:].rstrip()),
    ):
        literal_text = re.sub(r" +$", lambda m: "&#32;" * len(m[0]),
                              escape(body).replace("http://", "http&#58;//"), flags=re.M)
        (PAGES / slug / "index.html").write_text(
            LICENSE_PAGE.format(text=literal_text, title=title), encoding="utf-8"
        )
    files = [ROOT / file for file in [
        "LICENSE", "THIRD_PARTY_NOTICES.md", "tools/Cargo.toml", "tools/Cargo.lock",
        "tools/rust-toolchain.toml",
        "tools/checks/shieldose2_tables.f90", "tools/checks/shieldose2_reference.f90",
        "tools/checks/shieldose2_reference.py", "docs/tools/shieldose2/source/index.html",
        "tools/checks/package_shieldose2_source.py",
    ]]
    files.extend(p for p in (TOOLS / "crates").rglob("*") if p.is_file())
    with ZipFile(PAGES / "source" / "shieldose2-corresponding-source.zip", "w", ZIP_DEFLATED) as archive:
        for file in sorted(files):
            item = ZipInfo(file.relative_to(ROOT).as_posix())
            item.compress_type = ZIP_DEFLATED
            archive.writestr(item, file.read_bytes())


if __name__ == "__main__":
    main()
