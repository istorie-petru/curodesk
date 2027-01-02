"""What Settings > TeX engine shows (István 2027-01-02, "redesign around my data, my defaults, themes and layouts"): four views.

- Start: what each kind of new document starts as, drawn as a small page; your templates; what a note made into a PDF takes.
- Looks: Texign's own looks and yours, each drawn on paper and on a screen; a look of yours is a built-in look with your colours,
  font and spacing (themes.py keeps them).
- My details: who you are, how to reach you, what covers and last pages print, your pictures, on one page.
- Builds: whether TeX Live is ready, then every PDF made, the ones that need a look first, and your saved recipes.

The router (routers/settings_apps.py, page.py) only passes these values to templates/settings_pdf_engine.html.
"""

from __future__ import annotations

import sqlite3
from typing import Any

from .... import i18n
from . import designer, settings, themes

KIND_SHAPES = {"plan": "land", "slides": "wide"}  # the paper a kind's page is drawn on: A4 upright unless said here
FACE_NAMES = {"sans": i18n.N_("Sans serif"), "serif": i18n.N_("Serif")}
ABOUT = {"texign": i18n.N_("Texign's own: sans serif, numbered headings, a bar beside boxes"),
         "academic": i18n.N_("Serif, a title page, dot leaders, sources apart"),
         "classroom": i18n.N_("Worksheets: a band behind the title, big numbers"),
         "ceremony": i18n.N_("Diplomas and programmes: framed, centred, gold"),
         "bold": i18n.N_("Posters and slides that shout: heavy type, red and yellow")}


def _colours(conn: sqlite3.Connection, style: str, face: str, mine: str) -> dict[str, str]:
    """The colours a page of this look is drawn in: on a screen the look's own page; on paper yours, else the look's, else Texign's."""
    base = style.removesuffix("-print") if style.removesuffix("-print") in designer.FACES else "texign"
    own = designer.FACES[base][face] if face in ("print", "screen") else None
    palette = themes.palette(conn, mine) if mine else None
    colours = {**themes.BORDO, "paper": "#ffffff"}
    if face == "screen":
        colours.update(own or {})
    else:
        colours.update(palette or own or {})
    return colours


def sketch(conn: sqlite3.Connection, style: str, face: str = "print", mine: str = "", shape: str = "", kind: str = "article") -> dict[str, Any]:
    """A small drawing of a page: its paper and colours, where its title goes and how it is lettered."""
    base = style.removesuffix("-print") if style.removesuffix("-print") in designer.STYLES else "texign"
    st = designer.STYLES[base]
    c = _colours(conn, base, face, mine)
    return {"paper": c["paper"], "ink": c["ink"], "accent": c["accent"], "rule": c["rule"], "muted": c["muted"], "shape": shape,
            "title": "band" if kind == "worksheet" else st["title"], "face": st["face"], "frame": bool(st.get("frame")), "heavy": bool(st.get("heavy")),
            "book": kind == "book", "boxes": st["callouts"]}


def look_items(conn: sqlite3.Connection) -> list[dict[str, str]]:
    """Every look a kind can start as: Texign's own, then yours."""
    items = [{"uid": k, "name": i18n.gettext(v["name"])} for k, v in designer.STYLES.items() if not v.get("print")]
    return items + [{"uid": t["uid"], "name": t["name"]} for t in designer.my_looks(conn)]


def start(conn: sqlite3.Connection, picked: str = "") -> dict[str, Any]:
    """Start: each kind New offers, drawn as it starts; the one picked opens its rows."""
    from . import starts

    kinds = []
    for key in designer.NEW_KINDS:
        look = designer.default_look(conn, key)
        mine = designer.kind_colours(conn, key)
        face = look.get("face") or "print"
        name_of = next((x["name"] for x in look_items(conn) if x["uid"] == (mine or look["style"])), look["style"])
        sub = " · ".join(p for p in (name_of, i18n.gettext(designer.DENSITY[look["density"]]["name"]),
                                      i18n.gettext(designer.LOOK_CHOICES["face"]["screen"]) if face == "screen" else "") if p)
        kinds.append({"key": key, "name": i18n.gettext(designer.KINDS[key]), "sub": sub, "look": mine or look["style"], "density": look["density"],
                      "face": face, "font": look.get("font") or "texign",
                      "saved": designer.saved_default(conn, f"{designer.LOOK_KEY}_{key}") is not None,
                      "sketch": sketch(conn, look["style"], face, mine or ("" if face == "screen" else settings.get(conn)["theme"]),
                                       KIND_SHAPES.get(key, ""), key)})
    on = next((k for k in kinds if k["key"] == picked), kinds[0])
    from urllib.parse import quote

    templates = [{"name": t["name"], "path": t["path"], "href": "/documents/new?start=" + quote("template:" + t["path"]),
                  "kind": i18n.gettext(designer.KINDS.get(t.get("kind") or "", "")) if t.get("kind") in designer.KINDS else ""}
                 for t in starts.my_templates(conn)]
    return {"kinds": kinds, "on": on, "looks": look_items(conn), "templates": templates,
            "densities": [{"uid": k, "name": i18n.gettext(v["name"])} for k, v in designer.DENSITY.items()],
            "faces": [{"uid": k, "name": i18n.gettext(v)} for k, v in designer.LOOK_CHOICES["face"].items()],
            "fonts": [{"uid": k, "name": i18n.gettext(v[0])} for k, v in designer.FONTS.items()]}


def looks(conn: sqlite3.Connection, picked: str = "") -> dict[str, Any]:
    """Looks: Texign's own and yours, each drawn on paper and on a screen; the one picked opens below."""
    out = []
    for key, st in designer.STYLES.items():
        if st.get("print"):
            continue
        out.append({"key": key, "name": i18n.gettext(st["name"]), "mine": False, "about": i18n.gettext(ABOUT.get(key, "")),
                    "paper": sketch(conn, key, "print"), "screen": sketch(conn, key, "screen")})
    for lk in designer.my_looks(conn):
        base = i18n.gettext(designer.STYLES[lk["style"]]["name"])
        out.append({"key": lk["uid"], "name": lk["name"], "mine": True, "about": i18n.gettext("Yours, from %(a)s") % {"a": base},
                    "paper": sketch(conn, lk["style"], "print", lk["uid"]), "screen": sketch(conn, lk["style"], "screen")})
    on = next((x for x in out if x["key"] == picked), None)
    result: dict[str, Any] = {"all": out, "on": on, "default_colours": settings.get(conn)["theme"]}
    if on is None:
        return result
    if on["mine"]:
        look = themes.look_of(conn, on["key"])
        colours = themes.palette(conn, on["key"]) or themes.BORDO
        from .page import COLOUR_LABELS

        result["edit"] = {"style": look["style"], "font": look["font"] if look["font"] in designer.FONTS else "texign", "density": look["density"],
                          "rows": [{"key": k, "label": COLOUR_LABELS[k], "value": colours[k]} for k in themes.TOKENS],
                          "styles": [{"uid": k, "name": i18n.gettext(v["name"])} for k, v in designer.STYLES.items() if not v.get("print")],
                          "fonts": [{"uid": k, "name": i18n.gettext(v[0])} for k, v in designer.FONTS.items()],
                          "densities": [{"uid": "", "name": i18n.gettext("As each kind")}]
                          + [{"uid": k, "name": i18n.gettext(v["name"])} for k, v in designer.DENSITY.items()],
                          "sample": sketch(conn, look["style"], "print", on["key"])}
    else:
        st = designer.STYLES[on["key"]]
        part = designer.PART_LAYOUTS
        result["sets"] = [("type", i18n.gettext("Letters"), i18n.gettext(FACE_NAMES[st["face"]])),
                          ("file-text", i18n.gettext("Title"), i18n.gettext(part["title"].get(st["title"], st["title"]))),
                          ("list", i18n.gettext("Contents"), i18n.gettext(part["contents"].get(st["contents"], st["contents"]))),
                          ("book-open", i18n.gettext("Chapter openings"), i18n.gettext(designer.CHAPTER_LAYOUTS.get(st["chapter"], st["chapter"]))),
                          ("library", i18n.gettext("Bibliography"), i18n.gettext(part["bibliography"].get(st["bibliography"], st["bibliography"])))]
        result["sample"] = sketch(conn, on["key"], "print")
    return result


def details(conn: sqlite3.Connection) -> dict[str, Any]:
    """My details: settings.ME and the cover's own details (settings.COVER) are one record, shown once."""
    from . import cover_rules
    from .page import FRONT_LABELS, ME_LABELS

    stored = settings.front(conn)
    pictures = [{"uid": "", "name": i18n.gettext("None")}] + designer.picture_choices(conn)
    me = [{"key": k, "label": ME_LABELS.get(k, FRONT_LABELS[k]), "value": stored[k], "pictures": pictures if k in ("logo", "signature") else None}
          for k in settings.ME]
    cover = [{"key": k, "label": FRONT_LABELS[k], "value": stored[k]} for k in settings.COVER if k not in settings.ME]
    return {"me": me, "front": cover, "cover_options": cover_rules.options(conn)}


def builds(conn: sqlite3.Connection, ready: bool, install: str) -> dict[str, Any]:
    """Builds: TeX Live on top, then the builds that need a look, the rest, and the saved recipes."""
    from . import library, page

    rows = page.build_rows(conn)
    recipes = [{"name": r["name"], "sub": " · ".join(p for p in (r["spec"].get("doc_class", "").capitalize(), page._sources(r["spec"])) if p)}
               for r in library.recipes(conn)]
    return {"ready": ready, "install": install, "check": [r for r in rows if r["error"] or r["problems"]],
            "done": [r for r in rows if not (r["error"] or r["problems"])], "recipes": recipes}
