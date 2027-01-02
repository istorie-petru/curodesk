"""The paper preview of a document in the designer: its parts as HTML pages, the way Texign prints them. designer.py keeps the
file, the choices and the LaTeX; this file only shows."""

from __future__ import annotations

import html
import re
import sqlite3
from html.parser import HTMLParser

from .... import i18n, map_figures
from ...curonotes import latex as notebook_latex, markdown as notebook_markdown
from . import designer
from . import parts as made
from . import questions, themes


_KEEP = {"b", "strong", "i", "em", "u", "s", "sup", "sub", "code", "mark", "br", "small"}


class _Clean(HTMLParser):
    """A note's inline markup with only harmless tags left; everything else becomes its text."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out: list[str] = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "sup" and "cdx-footnote-ref" in (a.get("class") or "") and a.get("data-note"):
            # a footnote: its mark here, its text for the foot of the page the preview puts it on (as notes=foot prints)
            self.out.append(f'<sup class="dp-fn" data-note="{html.escape(clean(a["data-note"]))}">')
        elif tag in _KEEP:
            self.out.append(f"<{tag}>")

    def handle_endtag(self, tag):
        if tag in _KEEP and tag != "br":
            self.out.append(f"</{tag}>")

    def handle_data(self, data):
        self.out.append(html.escape(data))


def clean(markup: str) -> str:
    p = _Clean()
    p.feed(markup or "")
    p.close()
    return "".join(p.out)


def _items_html(items: list, ordered: bool) -> str:
    tag = "ol" if ordered else "ul"
    parts = []
    for it in items:
        text = (it.get("content") or it.get("text") or "") if isinstance(it, dict) else str(it)
        sub = _items_html(it.get("items") or [], ordered) if isinstance(it, dict) and it.get("items") else ""
        parts.append(f"<li>{clean(text)}{sub}</li>")
    return f"<{tag}>{''.join(parts)}</{tag}>"


def body_offset(m: dict, blocks: list[dict]) -> int:
    """Where a Text part's highest heading prints, 0 being # (István 2026-12-20, heading normalisation): normalised, a text with only
    ## and ### prints them as # and ## (one level lower under a heading typed on the part); turned off, the headings as written."""
    if m.get("headings") == "keep":
        used = [int((b.get("data") or {}).get("level") or 2) for b in blocks or [] if b.get("type") == "header"]
        return max(0, min(used, default=1) - 1)
    return 1 if m.get("heading") else 0


def book_chapters(blocks: list[dict]) -> list[dict]:
    """A book's Text part without a heading of its own, cut where its highest headings open chapters (\\chapter in print, a page of
    its own in the preview): [{heading, html}], the first without a heading when the text starts before its first one."""
    used = [int((b.get("data") or {}).get("level") or 2) for b in blocks if b.get("type") == "header"]
    top, out = min(used, default=0), []
    for b in blocks:
        if b.get("type") == "header" and int((b.get("data") or {}).get("level") or 2) == top:
            out.append({"heading": html.unescape(re.sub(r"<[^>]+>", "", (b.get("data") or {}).get("text", ""))), "blocks": []})
        else:
            if not out:
                out.append({"heading": "", "blocks": []})
            out[-1]["blocks"].append(b)
    return [{"heading": c["heading"], "html": blocks_html(c["blocks"], 2)} for c in out]


def blocks_html(blocks: list[dict], level: int = 2) -> str:
    """A note's blocks as plain HTML for the paper preview (figures by their source, no scripts)."""
    out = []
    top = min((int((b.get("data") or {}).get("level") or 2) for b in blocks or [] if b.get("type") == "header"), default=1)
    for b in blocks or []:
        data, kind = b.get("data") or {}, b.get("type")
        if kind == "paragraph":
            out.append(f"<p>{clean(data.get('text', ''))}</p>")
        elif kind == "header":
            h = min(6, level + 1 + max(0, int(data.get("level") or 2) - top))  # as the print: the note's highest heading is a section
            out.append(f"<h{h}>{clean(data.get('text', ''))}</h{h}>")
        elif kind == "list":
            out.append(_items_html(data.get("items") or [], data.get("style") == "ordered"))
        elif kind == "quote":
            out.append(f"<blockquote>{clean(data.get('text', ''))}</blockquote>")
        elif kind == "callout":
            out.append(f"<aside class=\"dp-callout\"><b>{clean(data.get('title', ''))}</b> {clean(data.get('message', ''))}</aside>")
        elif kind == "code":
            out.append(f"<pre>{html.escape(data.get('code') or '')}</pre>")
        elif kind == "delimiter":
            out.append("<p class=\"dp-delim\">* * *</p>")
        elif kind == "table":
            out.append(_table_html(data.get("content") or [], bool(data.get("withHeadings"))))
        elif kind == "timeline":  # as texign-structures' timeline prints it: dates in a column, a dot per event on a line, the text beside
            rows = "".join(f'<div class="dp-tl-row"><span class="dp-tl-date">{html.escape(str(it.get("date") or ""))}</span><span class="dp-tl-dot"></span>'
                           f'<div class="dp-tl-text">{f"<b>{clean(it.get("title") or "")}</b>" if it.get("title") else ""}'
                           f'{f"<div>{clean(it.get("description") or "")}</div>" if it.get("description") else ""}</div></div>'
                           for it in data.get("items") or [] if isinstance(it, dict))
            out.append(f'<div class="dp-timeline">{rows}</div>')
        elif kind == "image":
            for img in data.get("images") or ([{"src": data["url"]}] if data.get("url") else []):
                src = img.get("src") or ""
                if map_figures.is_old(src):
                    out.append(f"<p class=\"dp-moved\">{html.escape(i18n.gettext(map_figures.LINE))}</p>")
                elif src.startswith("data:image/"):
                    out.append(f"<figure><img src=\"{html.escape(src)}\" alt=\"\">"
                               f"<figcaption>{clean(data.get('caption') or '')}</figcaption></figure>")
    return "\n".join(out)


def _table_html(rows: list, headings: bool, every_wraps: bool = False) -> str:
    """The preview's table, with the print's column widths: as in notebook_latex._table a short column keeps its text's width
    (class is-n) and the long ones share the rest of the line equally (is-x); a long table (`every_wraps`) shares it all."""
    rows = [r for r in rows if r]
    if not rows:
        return ""
    width = max(len(r) for r in rows)
    longest = [max((len(r[c]) if c < len(r) and isinstance(r[c], str) else 0) for r in rows) for c in range(width)]
    wraps = [every_wraps or n > notebook_latex.TABLE_SHORT for n in longest]
    share = f' data-style="width: {100 / sum(wraps):.2f}%"' if any(wraps) else ""
    out = []
    for i, r in enumerate(rows):
        cells = [(f'<span class="dp-answer-cell">{clean(c[1:])}</span>' if isinstance(c, str) and c.startswith("\x00") else clean(c if isinstance(c, str) else "")) for c in r] + [""] * (width - len(r))
        tag = "th" if headings and i == 0 else "td"
        out.append("<tr>" + "".join(f'<{tag} class="is-{"x" if wraps[c] else "n"}"{share if wraps[c] and i == 0 else ""}>{x}</{tag}>' for c, x in enumerate(cells)) + "</tr>")
    return "<table>" + "".join(out) + "</table>"


def preview(conn: sqlite3.Connection, doc: dict, answers: bool = False, variant: int = 0) -> dict:
    """What the paper preview shows, module by module: {id, type, html or fields}, the theme's colours and the outline. `answers`
    shows the answer sheet; an exam from the bank shows one of its variants."""
    doc = designer.printed_parts(doc)
    d = doc["design"]
    colors = {**themes.BORDO, "paper": "#ffffff", "write": "#8c939a", **(themes.palette(conn, d["theme"]) or {}),
              **designer.face_over(doc, themes.palette(conn, d["theme"]))}
    doc, front = designer.resolved(conn, doc)
    outline, key, grid = [], [], []
    state = {"numbered": 0, "exercise": 0, "prefix": "", "section": ""}
    lang = d["lang"] if d["lang"] in i18n.LANGS else ""
    exam = designer.exam_result(conn, doc)
    shown = exam.variants[max(0, min(variant, len(exam.variants) - 1))] if exam and exam.variants else None
    short: dict[str, int] = {}
    for s_ in exam.shortages if exam else []:
        bid = questions.bank_parts(doc["modules"])[s_.block]["id"]
        short[bid] = short.get(bid, 0) + s_.missing

    def questions_part(part: dict, items: list[dict]) -> None:
        part["items"] = [questions.view(it, answers) for it in items]
        if items:
            state["exercise"] += 1
            part["number"] = state["exercise"]
            letters = designer.question_labels(doc.get("look"), items, part.get("title") or "")
            pts = [it.get("points") or 0 for it in items if it["type"] != "text"]
            if any(pts) and (doc.get("look") or {}).get("exercise") == "section":  # the rule on its heading: "(10 × 1p)"
                short = (doc.get("look") or {}).get("points") == "short"
                each = len(set(pts)) == 1
                n, p = (len(pts), pts[0]) if each else (1, sum(pts))
                worth = f"{p:g}p" if short else (i18n.gettext("1 point") if p == 1 else i18n.gettext("%(a)s points", a=f"{p:g}"))
                part["rule"] = f"({n} × {worth})" if n > 1 else f"({worth})"
            rows = [(next(letters), it) for it in items if it["type"] != "text"]
            number, inline = f"{state['prefix']}{state['exercise']}", len(rows) == 1 and not part.get("title") and not part.get("bank")
            key.append({"number": number, "short": inline, "rows": [(x, questions.answer_text(it, lang), it.get("criteria") or []) for x, it in rows],
                        "points": sum(float(it.get("key_points", it.get("points")) or 0) for x, it in rows), "section": state["section"]})
            grid.append({"number": number, "short": inline, "rows": [r for x, it in rows for r in questions.grid_rows(it, x, lang)]})

    def one(m: dict, siblings: list[dict]) -> dict:
        part = {"id": m["id"], "type": m["type"], "label": designer.MODULES[m["type"]][0], **{k: m[k] for k in designer.LAYOUT if k in m}, **{k: m[k] for k in ("qgap", "qnext") if m.get(k)}}
        if m["type"] in designer.PART_LAYOUTS:
            part["layout"] = designer.layout_of(doc, m, m["type"])
            if m["type"] == "title" and designer.screen_title(doc, m):
                part["layout"] = "screen"
        if m["type"] == "title":
            part["thesis"] = {k: m.get(k, "") for k in designer.THESIS}
            part["details"] = designer.title_details(m, doc, lang)
            part["sides"] = designer.header_sides(m, part["details"])
            part.update(instructions=blocks_html(notebook_markdown.markdown_to_blocks(m["instructions"])) if m.get("instructions") else "")
        kind = m["type"]
        try:
            if kind in ("notes", "appendix"):
                notes = designer._notes(conn, m["sources"])
                part["notes"] = []
                for note in notes:
                    state["numbered"] += 1
                    part["notes"].append({"title": note["title"], "number": state["numbered"], "html": blocks_html(note["blocks"])})
                    outline.append(note["title"])
                if kind == "appendix" and m.get("heading"):
                    outline.append(m["heading"])
                    part["heading"] = m["heading"]
                    part["html"] = blocks_html(notebook_markdown.markdown_to_blocks(m.get("body") or ""))
            elif kind == "text":
                part["heading"] = m["heading"]
                if m["heading"]:
                    outline.append(m["heading"])
                blocks = notebook_markdown.markdown_to_blocks(m["body"])
                part["html"] = blocks_html(blocks, 2 + body_offset(m, blocks))  # body h3 = a section, as the print
            elif kind == "map":
                part["moved"], part["href"] = map_figures.LINE, map_figures.link(conn, m["src"])
            elif kind == "cover":
                part["design"] = designer.cover_of(doc["design"])
                part["src"] = "/explorer/files/open?path=" + html.escape(m["src"]) if m.get("src") and part["design"] in designer.PICTURE_COVERS else ""
                got = designer._picture(conn, m["src"]) if part["src"] else None
                part["tone"] = designer.photo_look(got[0])[1] if got else {"tone": "light", "top": 0.55, "foot": 0.5, "levels": False}
            elif kind == "picture":
                part["src"] = "/explorer/files/open?path=" + html.escape(m["src"]) if m["src"] else ""
                part["caption"] = m["caption"]
                part["labels"], part["label_lines"] = m["labels"], m["label_lines"]
            elif kind == "quote":
                part.update(html=blocks_html(notebook_markdown.markdown_to_blocks(designer.quote_lines(m["body"]))), author=m["author"], ref=m["ref"])
            elif kind == "wordbank":
                part.update(title=m["title"], words=designer._bank_words(m))
            elif kind == "divider":
                part.update(style=m["style"], size=m["size"])
            elif kind == "table":
                part["caption"] = m["caption"]
                part["html"] = _table_html([[("\x00" + c[1:].strip()) if isinstance(c, str) and c.startswith("=") else c for c in r] for r in m["rows"]], m["headings"], bool(m.get("long")))
            elif kind == "exercises":
                part["title"] = m["title"]
                questions_part(part, designer.resolve_items(conn, m["items"]))
            elif kind == "bank":
                part.update(title=m["title"], bank=True, qtype=m["qtype"], count=m["count"], teaching=exam is not None)
                questions_part(part, designer._bank_items(shown, m))
                if m["qtype"] == "map":  # an old blank map, removed with Atlas
                    part["moved"], part["href"] = map_figures.LINE, map_figures.link(conn, "/atlas/maps/" + m["map"]) if m["map"] else ""
                part["short"] = short.get(m["id"], 0)
            elif kind == "grid":
                filled = [g for g in grid if g["rows"]]
                # a sheet of its own, as it prints: the name line, the title in the middle, the one line that says how
                part.update(title=m["title"], grid=filled, how=made.grid_how([r for g in filled for r in g["rows"]], lang) if filled else "",
                            names=[(f, i18n.translate(made.NAME_WORDS[f], lang or None)) for f in ("name", "cls", "date")])
            elif kind == "answers":
                start = float((doc.get("look") or {}).get("pts_start") or 0) if designer.kind_of_doc(doc) == "worksheet" else 0
                groups: list[dict] = []  # the key under each top-level section's heading, when the part splits it (István 2026-12-12)
                for ex in key:
                    if not groups or (m.get("by_section") and groups[-1]["head"] != ex["section"]):
                        groups.append({"head": ex["section"] if m.get("by_section") else "", "key": []})
                    groups[-1]["key"].append({**ex, "flow": bool(m.get("flow") == "inline" and not any(r[2] for r in ex["rows"]))})
                part.update(title=m["title"], key=list(key), groups=groups, show="answers", start=start)  # the key prints on the answer sheet only
            elif kind == "glossary":
                part["title"] = m["title"]
                part["terms"] = designer._glossary(conn, [n["uid"] for n in designer._all_notes(conn, doc) if n.get("uid")])
            elif kind in ("bibliography", "contents"):
                part["title"] = m["title"]
                if kind == "bibliography":  # it prints only when a note cites a work or a map has a source (István 2026-12-20)
                    part["cited"] = designer._cites_anything(doc["modules"])
            elif kind == "chapters":
                part.update(intro=m["intro"], chapters=[])
                for chapter in designer.chapters_of(conn, m, lang or None):
                    outline.append(chapter["name"])
                    part["chapters"].append({"name": chapter["name"], "terms": chapter["terms"], "check": chapter["check"],
                                             "notes": [{"title": n["title"] or "Untitled", "html": blocks_html(n["blocks"])} for n in chapter["notes"]]})
            elif kind in made.MODULES:
                part.update(made.preview(m, front, lang, blocks_html))
            elif kind == "section":
                if m.get("restart"):
                    state.update(exercise=0, prefix=m["restart"] + ".")
                part.update(title=m["title"], label=designer.section_label(m, siblings, d.get("lang", "")), frame=m["frame"], color=m["color"],
                            keep=m["keep"], newpage=m["newpage"], head=m.get("head", "heading"), children=[one(x, [y for y in m["children"] if y["type"] == "section" and y["numbering"] != "none"]) for x in m["children"]])
            elif kind == "columns":
                part.update(mode=m["mode"], widths=list(designer.WIDTHS[m["widths"]]), gap=m["gap"], rule=m["rule"], align=m["align"], cell_align=m.get("cell_align") or [],
                            cols=[[one(x, [y for y in c if y["type"] == "section" and y["numbering"] != "none"]) for x in c] for c in m["cols"]])
        except designer.DocumentError as exc:
            part["error"] = str(exc)
        return part

    top = [y for y in doc["modules"] if y["type"] == "section" and y["numbering"] != "none"]
    parts = []
    for m in doc["modules"]:
        state["section"] = designer.section_label(m, top, d.get("lang", "")) if m["type"] == "section" else ""
        parts.append(one(m, top))
        if d["doc_class"] == "book" and m["type"] == "text" and not m["heading"] and m.get("body"):
            parts[-1]["chapters"] = book_chapters(notebook_markdown.markdown_to_blocks(m["body"]))
            outline.extend(c["heading"] for c in parts[-1]["chapters"] if c["heading"])
    for p in parts:
        if p["type"] == "contents":
            p["outline"] = outline
    look = doc.get("look") or designer.clean_look({})
    furniture = None
    if any(look["header"] + look["footer"]):
        furniture = {k: [_pieces(x, doc) for x in look[k]] for k in ("header", "footer")}
    elif designer.STYLES[designer.style_of(doc)]["runhead"] == "centred" and designer.kind_of_doc(doc) != "slides":
        # \texignrunhead{centred}: the article's title (a book's chapter) centred on top, the page number at the foot
        top = [{"k": "chapter"}] if doc["design"]["doc_class"] == "book" else [{"t": doc["title"]}]
        furniture = {"header": [[], top, []], "footer": [[], [{"k": "page"}], []], "runhead": True}
    elif designer.kind_of_doc(doc) != "slides":
        # texign-layout's own furniture: the running head (the chapter or section in force) inside, the page number outside, on top
        furniture = {"header": [[{"k": "mark"}], [], [{"k": "page"}]], "footer": [[], [], []], "texign": True}
    info = None
    if exam:
        info = {"names": [v["name"] for v in exam.variants], "index": exam.variants.index(shown) if shown else 0,
                "short": sum(s.missing for s in exam.shortages)}
    key = designer.style_of(doc)
    style = {"key": key.removesuffix("-print"), "print": bool(designer.STYLES[key].get("print")), "face": designer.STYLES[key]["face"], "scope": "classroom" if designer.kind_of_doc(doc) == "worksheet" else "papers", "kind": designer.kind_of_doc(doc), "density": designer.density_of(doc), "numbers": designer.STYLES[key]["numbers"],
             "callouts": designer.STYLES[key]["callouts"], "chapter": designer.layout_of(doc, None, "chapter"), "points": designer.total_points(doc), "year": (doc.get("date") or "")[:4],
             "made": designer.face_of(doc), "frame": bool(designer.STYLES[key].get("frame")), "heavy": bool(designer.STYLES[key].get("heavy")), "page": designer.page_box(doc)}
    written = notebook_latex._doc_date(doc.get("date") or "", (doc.get("design") or {}).get("lang") or "")  # as \date prints it
    return {"parts": parts, "colors": colors, "front": front, "doc": {**doc, "look": look, "written_date": written}, "furniture": furniture, "answers": answers, "exam": info, "style": style,
            "variant_name": shown["name"] if shown else ""}


def _pieces(text: str, doc: dict) -> list[dict]:
    """A header or footer slot for the pages preview: plain words, and {page}, {pages} and {name} kept as marks."""
    out, last = [], 0
    for m in re.finditer(r"\{(" + "|".join(designer.TOKENS) + r")\}", text):
        out.append({"t": text[last:m.start()]})
        key = m.group(1)
        total = designer.total_points(doc)
        points = (i18n.translate(i18n.N_("1 point") if total == 1 else i18n.N_("%(a)s points"), (doc.get("design") or {}).get("lang") or None) % {"a": f"{total:g}"}) if total else ""
        out.append({"k": key} if key in ("page", "pages", "name", "variant") else {"t": {"title": doc["title"], "author": doc.get("author") or "", "date": doc.get("date") or "", "total": points}[key]})
        last = m.end()
    out.append({"t": text[last:]})
    return [x for x in out if x.get("k") or x["t"]]


