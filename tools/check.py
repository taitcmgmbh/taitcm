"""Offline validation for the published pages. Run with python tools/check.py."""
import json
import re
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from urllib.parse import unquote, urljoin, urlsplit

sys.dont_write_bytecode = True
from render import PAGES, ROOT, render

SITE = "https://taitcm.ch/"
VOID = set("area base br col embed hr img input link meta param source track wbr".split())
FILES = {p.relative_to(ROOT).as_posix() for p in ROOT.rglob("*")
         if p.is_file() and ".git" not in p.parts}


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.url = SITE + path.relative_to(ROOT).as_posix().removesuffix("index.html")
        self.ids = set()
        self.links = []
        self.tags = []
        self.stack = []
        self.alts = {}
        text = path.read_text(encoding="utf8")
        assert render(path) == text, f"Run python tools/render.py for {path}"
        self.feed(text)
        self.close()
        assert not self.stack, self.stack
        for tag in ["title", "main", "h1", "nav", "footer", "header"]:
            assert self.tags.count(tag) == 1, (path, tag)
        assert text.count('name="description"') == 1
        assert text.count(f'rel="canonical" href="{self.url}"') == 1
        assert text.count(f'property="og:url" content="{self.url}"') == 1
        graph = json.loads(text.split('<script type="application/ld+json">')[1].split("</script>")[0])["@graph"]
        assert graph[0]["url"] == self.url
        assert {"MedicalClinic", "Person"} <= {item["@type"] for item in graph}
        if path.name == "faq.html":
            assert len(graph[0]["mainEntity"]) == self.tags.count("summary") == 12
        assert set(self.alts) == {"de-CH", "en", "x-default"}
        assert self.alts["de-CH"] == self.alts["x-default"]
        assert self.alts["en" if path.parent.name == "en" else "de-CH"] == self.url

    def handle_starttag(self, tag, attrs):
        self.tags.append(tag)
        if tag not in VOID:
            self.stack.append(tag)
        a = dict(attrs)
        assert len(attrs) == len(a), (self.url, self.getpos())
        if "id" in a:
            assert a["id"] not in self.ids, (self.url, a["id"])
            self.ids.add(a["id"])
        if tag == "img":
            assert "alt" in a and a["src"]
        if tag == "iframe":
            assert a["title"] and "frameborder" not in a
        if a.get("target") == "_blank":
            assert "noopener" in a["rel"].split()
        if "hreflang" in a:
            assert a["hreflang"] not in self.alts
            self.alts[a["hreflang"]] = a["href"]
        if "data-lang" in a:
            code = "de-CH" if a["data-lang"] == "de" else "en"
            assert urljoin(self.url, a["href"]) == self.alts[code]
        for key in ("href", "src"):
            if key in a:
                self.links.append(urlsplit(urljoin(self.url, a[key])))

    def handle_startendtag(self, tag, attrs):
        assert tag in VOID
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        assert self.stack and self.stack.pop() == tag, (self.url, tag, self.getpos())


pages = {page.url: page for page in map(Page, PAGES)}
sitemap = ET.parse(ROOT / "sitemap.xml").getroot()
assert len(sitemap) == len(pages) == 16
assert {entry[0].text for entry in sitemap} == pages.keys()
for entry in sitemap:
    page = pages[entry[0].text]
    assert {a.attrib["hreflang"]: a.attrib["href"] for a in entry[1:]} == page.alts
    assert all(pages[target].alts == page.alts for target in page.alts.values())
    for link in page.links:
        assert link.scheme in {"https", "tel", "mailto"}, link
        if link.netloc != "taitcm.ch":
            continue
        filename = unquote(link.path[1:]) + ("index.html" if link.path.endswith("/") else "")
        assert filename in FILES, (page.url, filename)
        if link.fragment:
            assert link.fragment in pages[SITE + link.path[1:]].ids
css = (ROOT / "style/style.css").read_text(encoding="utf8")
assert css.count("{") == css.count("}")
for resource in re.findall(r'url\("([^"]+)"\)', css):
    assert urlsplit(urljoin(SITE + "style/style.css", resource)).path[1:] in FILES
print(f"Validated {len(pages)} pages and {sum(len(p.links) for p in pages.values())} link/resource references")
