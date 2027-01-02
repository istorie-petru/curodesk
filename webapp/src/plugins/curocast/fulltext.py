"""The text of an article, safe to show: a feed's own markup, or the page fetched when the feed sends only an excerpt (István 2026-12-31).

`clean` reads markup into a small tree the page builds element by element (never as HTML): a node is a string, or
[tag, {attributes}, [children]]. Only reading tags stay (paragraphs, headings, quotes, lists, code, emphasis, links, tables, pictures);
anything else gives up its text and keeps nothing of itself, and scripts, styles, frames and forms go whole. A link keeps only an
http(s) address; a picture keeps only its number in the item's own list of pictures, which come through Curo (comics.picture), so the
site never sees the browser.

`extract` finds the article in a whole page: the block whose paragraphs hold the most text (an <article> or <main> when it holds most of
it), so menus, sidebars and footers stay out.
"""

from __future__ import annotations

import html
import re
from html.parser import HTMLParser
from typing import Any
from urllib.parse import urljoin, urlparse

Node = Any  # str | list (tag, attrs, children)

KEEP = {"p", "h2", "h3", "h4", "blockquote", "ul", "ol", "li", "pre", "code", "em", "strong", "a", "br", "hr", "figure", "figcaption",
        "img", "sup", "sub", "s", "table", "thead", "tbody", "tr", "td", "th", "dl", "dt", "dd"}
RENAME = {"h1": "h2", "h5": "h4", "h6": "h4", "b": "strong", "i": "em", "del": "s", "strike": "s", "cite": "em", "tt": "code", "kbd": "code"}
DROP = {"script", "style", "iframe", "object", "embed", "form", "input", "button", "select", "textarea", "noscript", "svg", "template",
        "canvas", "video", "audio", "map", "head", "title", "meta", "link", "dialog"}
PAGE_DROP = DROP | {"nav", "header", "footer", "aside", "menu"}  # a whole page's furniture
VOID = {"br", "hr", "img", "input", "meta", "link", "source", "wbr", "area", "base", "col", "embed", "param", "track"}
BLOCKS = {"p", "h2", "h3", "h4", "blockquote", "ul", "ol", "li", "pre", "figure", "table", "dl", "hr", "div", "section", "article"}
MOST_TEXT = 120_000  # characters kept of one article: a long essay fits, a whole book page does not
_SPACE = re.compile(r"\s+")
_JUNK_CLASS = re.compile(r"(?:share|social|comment|related|newsletter|subscribe|promo|advert|sidebar|footer|byline-tools|cookie)", re.IGNORECASE)


class _Element:
    __slots__ = ("tag", "attrs", "children", "parent")

    def __init__(self, tag: str, attrs: dict[str, str], parent: "_Element | None"):
        self.tag, self.attrs, self.children, self.parent = tag, attrs, [], parent


class _Reader(HTMLParser):
    """Markup into a loose tree of _Element and text; tags left open close with their parent, as browsers do."""

    def __init__(self, drop: set[str], page: bool = False):
        super().__init__(convert_charrefs=True)
        self.root = _Element("root", {}, None)
        self.here = self.root
        self.drop, self.page, self.skipping = drop, page, 0

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if self.skipping:
            if tag not in VOID:
                self.skipping += 1
            return
        if tag in self.drop or (self.page and tag in ("div", "section", "ul", "span", "p") and _JUNK_CLASS.search(dict(attrs).get("class") or "")):
            if tag not in VOID:
                self.skipping = 1
            return
        el = _Element(tag, {k.lower(): (v or "") for k, v in attrs}, self.here)
        self.here.children.append(el)
        if tag not in VOID:
            self.here = el

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag.lower() not in VOID and not self.skipping and self.here.tag == tag.lower():
            self.here = self.here.parent or self.root

    def handle_endtag(self, tag):
        tag = tag.lower()
        if self.skipping:
            if tag not in VOID:
                self.skipping -= 1
            return
        node = self.here
        while node is not None and node.tag != tag:
            node = node.parent
        if node is not None and node.parent is not None:
            self.here = node.parent

    def handle_data(self, data):
        if not self.skipping:
            self.here.children.append(data)


def _read(markup: str, drop: set[str], page: bool = False) -> _Element:
    reader = _Reader(drop, page)
    try:
        reader.feed(markup or "")
        reader.close()
    except (AssertionError, ValueError):  # broken markup: keep what was read
        pass
    return reader.root


def _text_of(el: Any) -> str:
    if isinstance(el, str):
        return el
    return "".join(_text_of(c) for c in el.children)


class _Cleaner:
    def __init__(self, base: str, pictures: list[str], keep_pictures: bool):
        self.base, self.pictures, self.keep_pictures, self.length = base, pictures, keep_pictures, 0

    def picture(self, el: _Element) -> Node | None:
        if not self.keep_pictures:
            return None
        src = (el.attrs.get("data-src") or el.attrs.get("src") or "").strip()
        if not src or src.startswith("data:") or el.attrs.get("width") in ("0", "1") or el.attrs.get("height") in ("0", "1"):
            return None
        url = urljoin(self.base, html.unescape(src))
        if not url.startswith(("http://", "https://")):
            return None
        if url not in self.pictures:
            if len(self.pictures) >= 300:
                return None
            self.pictures.append(url)
        out: dict[str, Any] = {"n": self.pictures.index(url)}
        if el.attrs.get("alt"):
            out["alt"] = el.attrs["alt"][:300]
        w, h = (el.attrs.get("width") or "").split(".")[0], (el.attrs.get("height") or "").split(".")[0]
        if w.isdigit() and h.isdigit() and 16 <= int(w) <= 10000 and 16 <= int(h) <= 20000:  # room kept for it before it comes
            out["w"], out["h"] = int(w), int(h)
        return ["img", out, []]

    def nodes(self, el: _Element, pre: bool = False) -> list[Node]:
        out: list[Node] = []
        for child in el.children:
            if self.length > MOST_TEXT:
                break
            if isinstance(child, str):
                text = child if pre else _SPACE.sub(" ", child)
                if text:
                    self.length += len(text)
                    out.append(text)
                continue
            tag = RENAME.get(child.tag, child.tag)
            if tag == "img":
                node = self.picture(child)
                if node:
                    out.append(node)
                continue
            inner = self.nodes(child, pre or tag == "pre")
            if tag not in KEEP:
                if child.tag in BLOCKS or child.tag in ("div", "section", "article", "main", "center"):
                    out += _blocks(inner)
                else:
                    out += inner
                continue
            attrs: dict[str, Any] = {}
            if tag == "a":
                href = urljoin(self.base, (child.attrs.get("href") or "").strip())
                if not href.startswith(("http://", "https://")):
                    out += inner
                    continue
                attrs["href"] = href
            if tag in ("br", "hr"):
                out.append([tag, {}, []])
                continue
            if tag in ("td", "th") and child.attrs.get("colspan", "").isdigit():
                attrs["colspan"] = min(int(child.attrs["colspan"]), 12)
            if not inner and tag not in ("td", "th"):
                continue
            if tag in ("p", "li", "h2", "h3", "h4", "figcaption") and not _has_content(inner):
                continue
            out.append([tag, attrs, inner])
        return _joined(out)


def _joined(nodes: list[Node]) -> list[Node]:
    """Neighbouring pieces of text as one."""
    out: list[Node] = []
    for n in nodes:
        if isinstance(n, str) and out and isinstance(out[-1], str):
            out[-1] += n
        else:
            out.append(n)
    return out


def _has_content(nodes: list[Node]) -> bool:
    for n in nodes:
        if isinstance(n, str):
            if n.strip():
                return True
        elif n[0] == "img" or (n[0] not in ("br", "hr") and _has_content(n[2])):
            return True
    return False


def _blocks(nodes: list[Node]) -> list[Node]:
    """What a div held: loose text and inline parts become paragraphs, blocks stay as they are."""
    out: list[Node] = []
    run: list[Node] = []

    def flush():
        if _has_content(run):
            out.append(["p", {}, _trim(list(run))])
        run.clear()

    for n in nodes:
        if isinstance(n, list) and n[0] in BLOCKS:
            flush()
            out.append(n)
        elif isinstance(n, list) and n[0] == "br" and run and isinstance(run[-1], list) and run[-1][0] == "br":
            run.pop()
            flush()
        else:
            run.append(n)
    flush()
    return out


def _trim(nodes: list[Node]) -> list[Node]:
    while nodes and isinstance(nodes[0], str) and not nodes[0].strip():
        nodes = nodes[1:]
    while nodes and (isinstance(nodes[-1], str) and not nodes[-1].strip() or isinstance(nodes[-1], list) and nodes[-1][0] == "br"):
        nodes = nodes[:-1]
    if nodes and isinstance(nodes[0], str):
        nodes = [nodes[0].lstrip()] + nodes[1:]
    if nodes and isinstance(nodes[-1], str):
        nodes = nodes[:-1] + [nodes[-1].rstrip()]
    return nodes


def clean(markup: str, base: str, pictures: list[str], keep_pictures: bool = True) -> list[Node]:
    """The markup as a safe tree; `pictures` (the item's list) gains every picture it shows that it does not hold yet."""
    root = _read(markup, DROP)
    return _blocks(_Cleaner(base, pictures, keep_pictures).nodes(root))


def text_length(tree: list[Node]) -> int:
    total = 0
    for n in tree:
        total += len(n.strip()) if isinstance(n, str) else text_length(n[2])
    return total


def picture_count(tree: list[Node]) -> int:
    return sum((1 if n[0] == "img" else picture_count(n[2])) for n in tree if isinstance(n, list))


# ---- the article in a whole page ----

def _score(el: _Element, scores: dict[int, tuple[float, _Element]]) -> int:
    """Each element's own paragraph text; its parent gains it too, halved, so the block that holds the article wins."""
    total = 0
    own = 0
    for child in el.children:
        if isinstance(child, str):
            continue
        inner = _score(child, scores)
        total += inner
        if child.tag in ("p", "pre", "blockquote", "li") or child.tag.startswith("h"):
            text = _SPACE.sub(" ", _text_of(child)).strip()
            own += len(text) if len(text) >= 25 or child.tag.startswith("h") else 0
    links = sum(len(_text_of(a)) for a in _all(el, "a"))
    whole = len(_SPACE.sub(" ", _text_of(el)))
    density = 1 - (links / whole) if whole else 0
    score = (own + total * 0.25) * max(density, 0.1)
    scores[id(el)] = (score, el)
    return own


def _all(el: _Element, tag: str):
    for child in el.children:
        if isinstance(child, _Element):
            if child.tag == tag:
                yield child
            yield from _all(child, tag)


def extract(page: str, base: str, pictures: list[str]) -> tuple[str, list[Node]]:
    """(the page's title, its article as a safe tree); an empty tree when no article was found."""
    root = _read(page, PAGE_DROP - {"head", "title", "meta"}, page=True)
    title = ""
    for t in _all(root, "title"):
        title = _SPACE.sub(" ", _text_of(t)).strip()
        break
    for meta in _all(root, "meta"):
        if meta.attrs.get("property") == "og:title" and meta.attrs.get("content"):
            title = meta.attrs["content"].strip()
            break
    _strip_head(root)
    scores: dict[int, tuple[float, _Element]] = {}
    _score(root, scores)
    ranked = sorted(scores.values(), key=lambda s: s[0], reverse=True)
    if not ranked or ranked[0][0] < 200:
        return title, []
    best = ranked[0][1]
    for tag in ("article", "main"):
        for el in _all(root, tag):
            mine = scores.get(id(el), (0, el))[0]
            if mine >= ranked[0][0] * 0.6 and len(_text_of(el)) < len(_text_of(best)) * 3:
                best = el
                break
    cleaner = _Cleaner(base, pictures, True)
    tree = _blocks(cleaner.nodes(best))
    if tree and title and isinstance(tree[0], list) and tree[0][0] == "h2" and _SPACE.sub(" ", _flat(tree[0][2])).strip() == title:
        tree = tree[1:]  # the reader shows the title already
    return title, tree


def _strip_head(root: _Element) -> None:
    root.children = [c for c in root.children if not (isinstance(c, _Element) and c.tag == "head")]
    for el in list(_all(root, "head")):
        if el.parent is not None:
            el.parent.children = [c for c in el.parent.children if c is not el]


def _flat(nodes: list[Node]) -> str:
    return "".join(n if isinstance(n, str) else (" " if n[0] in ("br", "img") else "") + _flat(n[2]) + (" " if n[0] in BLOCKS or n[0] in ("li", "td", "th", "h2", "h3", "h4") else "")
                   for n in nodes)


flat = _flat


def host(url: str) -> str:
    return (urlparse(url).hostname or "").lower()


# ---- what a feed keeps of its text (István 2027-01-02: "filter out junk", harder per feed, links off, only the pictures) ----

TIDY = ("", "strict", "pictures")  # "" = the usual clean-up every feed gets; picked per feed in its Details
_LISTS = ("ul", "ol", "dl")
_LEAD_IN = re.compile(r"[:：]\s*$")
# WordPress's line under each article of its feed ("The post X appeared first on Y."): a signature, not the article
SIGNATURE = re.compile(r"^\s*(?:the post .{1,400} appeared first on .{1,200}|articolul .{1,400} apare prima dat[ăa] [îi]n .{1,200})\.?\s*$", re.IGNORECASE | re.DOTALL)


def _link_share(node: Node) -> tuple[int, int, int]:
    """(letters, letters inside links, links) of a node."""
    if isinstance(node, str):
        n = len(node.strip())
        return n, 0, 0
    if node[0] == "a":
        n = len(_flat(node[2]).strip())
        return n, n, 1
    total = linked = links = 0
    for kid in node[2]:
        a, b, c = _link_share(kid)
        total, linked, links = total + a, linked + b, links + c
    return total, linked, links


def _is_link_list(node: Node) -> bool:
    """A list whose items are links and little else: a menu, a table of contents, "read also", an archive."""
    items = [k for k in node[2] if isinstance(k, list) and k[0] in ("li", "dt", "dd")]
    if len(items) < 2:
        return False
    shares = [_link_share(i) for i in items]
    return all(links >= 1 and linked >= 0.7 * total for total, linked, links in shares)


def _is_link_line(node: Node, strict: bool) -> bool:
    """A paragraph made of links: "Tags: a, b, c", a row of share links; with `strict` also one that is mostly links, or a lone short link."""
    total, linked, links = _link_share(node)
    if not links or not total:
        return False
    if links >= 2 and linked >= 0.75 * total and total < 600:
        return True
    if strict:
        return linked >= 0.5 * total or (links == 1 and linked >= 0.9 * total and total < 90)
    return False


def _only_picture_link(node: Node) -> bool:
    return isinstance(node, list) and node[0] == "a" and bool(node[2]) and all(isinstance(k, list) and k[0] == "img" or isinstance(k, str) and not k.strip() for k in node[2])


def _home(href: str) -> bool:
    return urlparse(href).path in ("", "/")


_PICTURE_FILE = re.compile(r"\.(?:jpe?g|png|webp|gif|avif)(?:[?#].*)?$", re.IGNORECASE)


def _tidy_nodes(nodes: list[Node], strict: bool) -> list[Node]:
    out: list[Node] = []
    dropped_after: list[int] = []  # where a block was dropped, so the "Read also:" line before it goes too
    for n in nodes:
        if isinstance(n, str):
            out.append(n)
            continue
        tag = n[0]
        if tag == "a" and _only_picture_link(n):
            href = n[1].get("href", "")
            if _home(href) or (strict and not _PICTURE_FILE.search(href)):  # the site's logo; with strict, a picture that leads elsewhere (a promo)
                continue
        if tag in _LISTS and _is_link_list(n):
            dropped_after.append(len(out))
            continue
        if tag == "p" and SIGNATURE.match(_flat(n[2])):
            continue
        if tag in ("p", "h4", "h3", "figcaption", "dd", "dt") and _is_link_line(n, strict):
            dropped_after.append(len(out))
            continue
        if strict and tag == "table" and _link_share(n)[1] > 0.5 * max(_link_share(n)[0], 1):
            continue
        if tag == "img":
            out.append(n)
            continue
        kids = _tidy_nodes(n[2], strict)
        if tag not in ("br", "hr", "td", "th") and not _has_content(kids):
            continue
        out.append([tag, n[1], kids])
    for at in sorted(set(dropped_after), reverse=True):  # a short lead-in ("Mai puteți citi:", "Related") right before a dropped list or line
        if 0 < at <= len(out) and isinstance(out[at - 1], list) and out[at - 1][0] in ("p", "h2", "h3", "h4"):
            line = _flat(out[at - 1][2]).strip()
            if len(line) < 60 and (_LEAD_IN.search(line) or out[at - 1][0] != "p"):
                out.pop(at - 1)
    return out


def _unlinked(nodes: list[Node]) -> list[Node]:
    out: list[Node] = []
    for n in nodes:
        if isinstance(n, list) and n[0] == "a":
            out += _unlinked(n[2])
        elif isinstance(n, list):
            out.append([n[0], n[1], _unlinked(n[2])])
        else:
            out.append(n)
    return _joined(out)


def _pictures_in(nodes: list[Node]) -> list[Node]:
    out: list[Node] = []
    for n in nodes:
        if isinstance(n, list):
            out += [n] if n[0] == "img" else _pictures_in(n[2])
    return out


def tidy(tree: list[Node], level: str = "", links: bool = True) -> list[Node]:
    """What a feed's reader shows of an article's tree: menus, link lists, tag lines and the site's logo out ("" for every feed);
    `strict` also takes out paragraphs that are mostly links, lone short links and pictures that lead to other pages; `pictures`
    keeps the pictures alone. Without `links` a link shows as its words."""
    if level == "pictures":
        return _pictures_in(_tidy_nodes(tree, False))  # the logo and the link lists go first
    out = _tidy_nodes(tree, level == "strict")
    return out if links else _unlinked(out)
