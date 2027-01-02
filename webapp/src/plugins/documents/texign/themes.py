"""Document colour themes: Texign's own and the user's. The app's colour theme never reaches a document.

A theme is eight colours named as Texign names them, printed on white paper. Since the PDF engine settings rework (István 2027-01-02)
a theme of the user's is a whole look: beside its colours it names the built-in look it is based on (a designer.STYLES key), a font
and a spacing, kept under "look". A document that picks it takes those three into its own look and its colours as its colour theme;
nothing stays linked, as with notes copied in.
"""

from __future__ import annotations

import json
import re
import sqlite3

from .... import db, readability

PLAIN = "texign"
STORE = "texign_themes"
BORDO = {"ink": "#1f2328", "muted": "#5c6670", "rule": "#d0d4d9", "accent": "#963a45", "example": "#963a45", "remark": "#5c6670",
         "warning": "#b0781f", "source": "#963a45"}  # Texign's own colours, what a new theme starts from
TOKENS = tuple(BORDO)
FLOORS = {"ink": 7.0, "accent": 6.9, "muted": 4.5, "example": 4.5, "remark": 4.5, "source": 4.5, "warning": 3.0}  # on white; Texign's accent is 6.96
NAME = re.compile(r"^[a-z0-9][a-z0-9-]{0,31}$")
PAPER = "#ffffff"


class ThemeError(ValueError):
    """A theme that cannot be used, with a message for the user."""


def custom(conn: sqlite3.Connection) -> dict[str, dict[str, str]]:
    try:
        return json.loads(db.get_app_meta(conn, STORE) or "{}")
    except ValueError:
        return {}


def names(conn: sqlite3.Connection) -> dict[str, str]:
    return {PLAIN: "Texign Bordo", **{k: k for k in sorted(custom(conn))}}


def palette(conn: sqlite3.Connection, key: str) -> dict[str, str] | None:
    """The colours of a theme; None for Texign's own, which needs no change to the document."""
    if key in ("", PLAIN):
        return None
    found = custom(conn).get(key)
    if found is None:
        raise ThemeError(f"There is no theme {key}")
    return {k: found[k] for k in TOKENS if k in found}


LOOK_KEYS = ("style", "font", "density")  # what a look of the user's sets beside its colours


def look_of(conn: sqlite3.Connection, key: str) -> dict[str, str]:
    """The built-in look, font and spacing a theme of the user's was made from; Texign's own for an older theme that names none."""
    found = custom(conn).get(key) or {}
    saved = found.get("look") if isinstance(found.get("look"), dict) else {}
    return {"style": str(saved.get("style") or "texign"), "font": str(saved.get("font") or "texign"), "density": str(saved.get("density") or "")}


def set_look(conn: sqlite3.Connection, key: str, changes: dict, allowed: dict[str, list[str]]) -> dict[str, str]:
    """Changes the built-in look, font or spacing of a theme of the user's; `allowed` holds each one's keys (from designer)."""
    stored = custom(conn)
    if key not in stored:
        raise ThemeError(f"There is no theme of yours called {key}")
    look = look_of(conn, key)
    for k, v in changes.items():
        if k not in LOOK_KEYS:
            raise ThemeError(f"A look sets {', '.join(LOOK_KEYS)}, not {k}")
        if v not in allowed[k]:
            raise ThemeError(f"{v} is not a {k}")
        look[k] = v
    stored[key] = {**stored[key], "look": look}
    db.set_app_meta(conn, STORE, json.dumps(stored))
    return look


def listing(conn: sqlite3.Connection) -> list[dict]:
    return [{"key": k, "name": n, "built_in": k == PLAIN, "colors": palette(conn, k) or BORDO} for k, n in names(conn).items()]


def save(conn: sqlite3.Connection, name: str, colors: dict, base: str = PLAIN, start_colors: dict | None = None, look: dict | None = None) -> dict[str, str]:
    """Adds or changes a theme of the user's. Colours left out come from the theme itself, or for a new one from `start_colors`
    (a built-in look's paper colours) or the theme `base`. `look` names what a new look is made from (LOOK_KEYS)."""
    if not NAME.match(name or ""):
        raise ThemeError("A theme name has lowercase letters, digits and hyphens, at most 32")
    if name == PLAIN:
        raise ThemeError("Texign's own theme cannot be changed; save a copy under another name")
    stored = custom(conn)
    start = palette(conn, name) if name in stored else (start_colors or palette(conn, base) or BORDO)
    unknown = set(colors) - set(TOKENS)
    if unknown:
        raise ThemeError(f"Unknown colour {sorted(unknown)[0]}; the colours are {', '.join(TOKENS)}")
    result = {}
    for token in TOKENS:
        value = "#" + str(colors.get(token) or start[token]).lstrip("#").lower()
        if not re.match(r"^#[0-9a-f]{6}$", value):
            raise ThemeError(f"{token} must be a colour such as #963a45")
        if token in FLOORS and token in colors and readability.contrast(value, PAPER) < FLOORS[token]:
            raise ThemeError(f"{token} is too light to read on white; it needs a contrast of {FLOORS[token]}:1")
        result[token] = value
    kept = stored.get(name, {}).get("look") if isinstance(stored.get(name), dict) else None
    stored[name] = {**result, **({"look": look} if look else {"look": kept} if kept else {})}
    db.set_app_meta(conn, STORE, json.dumps(stored))
    return result


def delete(conn: sqlite3.Connection, name: str) -> None:
    stored = custom(conn)
    if name not in stored:
        raise ThemeError(f"There is no theme of yours called {name}")
    del stored[name]
    db.set_app_meta(conn, STORE, json.dumps(stored))
