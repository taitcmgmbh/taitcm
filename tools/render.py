"""Refresh shared markup before committing. No runtime fetch or build on Pages."""
import argparse
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGES = sorted([*ROOT.glob("*.html"), *ROOT.glob("en/*.html")])


def render(page):
    text = page.read_text(encoding="utf-8")
    current = re.search(r'<body data-page="([^"]+)"', text)[1]
    header = (page.parent / "components/header.html").read_text(encoding="utf-8")
    footer = (page.parent / "components/footer.html").read_text(encoding="utf-8")
    header = header.replace(f'data-page="{current}"',
                            f'data-page="{current}" class="active" aria-current="page"')
    # Derive language links from the reviewed SEO alternates, including legal pages.
    for code, lang in [("de", "de-CH"), ("en", "en")]:
        target = re.search(rf'hreflang="{lang}" href="https://taitcm.ch/([^"]*)"', text)[1]
        prefix = "../" if page.parent.name == "en" else "./"
        header, count = re.subn(rf'href="[^"]+"(?=[^>]*data-lang="{code}")',
                                f'href="{prefix}{target}"', header)
        if count != 1:
            raise ValueError(f"{page}: missing {code} link")
    for name, content in [("header", header), ("footer", footer)]:
        start, end = f"<!-- shared:{name} -->", f"<!-- /shared:{name} -->"
        if text.count(start) != 1 or text.count(end) != 1:
            raise ValueError(f"{page}: invalid {name} markers")
        before, rest = text.split(start)
        _, after = rest.split(end)
        text = before + start + "\n" + content.strip() + "\n" + end + after
    return text


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    stale = []
    check = parser.parse_args().check
    for page in PAGES:
        result = render(page)
        if result != page.read_text(encoding="utf-8"):
            if check:
                stale.append(str(page))
            else:
                page.write_text(result, encoding="utf-8")
    if stale:
        raise SystemExit("Run python tools/render.py for: " + ", ".join(stale))
    print(f"Checked {len(PAGES)} pages")
