"""Curocast's collections (István 2026-12-26): one stream from several sources, articles and episodes together, newest first.

A collection is a name and the sources it gathers; a source may sit in several (a news podcast in "Morning news" and in "Romania").
They took the place of the keyword folders: Curocast migration 4 made one collection for each keyword in use, and an OPML import
files the feeds it adds by their folder the same way. The keyword itself stays on the source (the API and the OPML export carry it).

A collection may also carry keywords (István 2026-12-31): every feed or podcast filed under one of them joins it by itself, now and
when followed later, beside the ones picked by hand. Its icon is any Lucide icon, picked as Curotrack's collections pick theirs.
It may also gather kinds (István 2027-01-02): "Videos" brings every video feed (YouTube), "Episodes" every webcomic, with no page
of their own; a collection of one kind is drawn as that kind's page.

The rows keep Curocast's one rule: opening only quiets (seen), read is set by hand or, for an episode, by hearing past three quarters.
"""

from __future__ import annotations

import re
import sqlite3
import uuid
from typing import Any

from . import feeds, kinds as feed_kinds, podcasts

TABLES_SQL = """
CREATE TABLE IF NOT EXISTS feed_collections (
    uid TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS feed_collection_sources (
    collection_uid TEXT NOT NULL,
    source_uid TEXT NOT NULL,
    PRIMARY KEY (collection_uid, source_uid)
);
CREATE INDEX IF NOT EXISTS idx_feed_collection_sources_source ON feed_collection_sources(source_uid);
"""

STATES = ("unread", "all")
NAME_MAX = 80
KEYWORDS_MAX = 20
KEYWORD_MAX = 40
ICON_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")  # a Lucide icon's name


def own_columns(conn: sqlite3.Connection) -> None:
    """Curocast migration 5: a collection's icon and the keywords that fill it by themselves, and a feed or podcast pinned to the
    sidebar (István 2026-12-31: with ~50 sources only the favourites stay there). Idempotent."""
    have = {r[1] for r in conn.execute("PRAGMA table_info(feed_collections)")}
    for name in ("icon", "keywords"):
        if name not in have:
            conn.execute(f"ALTER TABLE feed_collections ADD COLUMN {name} TEXT NOT NULL DEFAULT ''")  # noqa: S608 (this module's own names)
    if "pinned" not in {r[1] for r in conn.execute("PRAGMA table_info(feed_sources)")}:
        conn.execute("ALTER TABLE feed_sources ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0")


def kind_column(conn: sqlite3.Connection) -> None:
    """Curocast migration 9: the kinds a collection gathers by themselves. Idempotent."""
    if "kinds" not in {r[1] for r in conn.execute("PRAGMA table_info(feed_collections)")}:
        conn.execute("ALTER TABLE feed_collections ADD COLUMN kinds TEXT NOT NULL DEFAULT ''")


def tables(conn: sqlite3.Connection) -> None:
    """Curocast migration 4: the tables, then a collection for each keyword the feeds are filed under."""
    conn.executescript(TABLES_SQL)
    from_keywords(conn)


def _name(keyword: str) -> str:
    keyword = keyword.strip()
    return keyword[:1].upper() + keyword[1:]


def from_keywords(conn: sqlite3.Connection, since: str = "") -> int:
    """Files the sources by their keyword: a collection of that name (made when missing) gathers them. `since` keeps the sources
    followed from then on (an OPML import), so a source taken out of a collection by hand is not put back. Safe to run twice."""
    where, args = ["deleted_at = ''", "TRIM(keyword) != ''"], []
    if since:
        where.append("created_at >= ?"); args.append(since)
    rows = conn.execute(f"SELECT uid, keyword FROM feed_sources WHERE {' AND '.join(where)}", args).fetchall()  # noqa: S608 (this function's own)
    filed = 0
    for row in rows:
        uid = _by_name(conn, _name(row["keyword"])) or _make(conn, _name(row["keyword"]))
        filed += conn.execute("INSERT OR IGNORE INTO feed_collection_sources (collection_uid, source_uid) VALUES (?, ?)", (uid, row["uid"])).rowcount
    conn.commit()
    return filed


def _by_name(conn: sqlite3.Connection, name: str) -> str:
    row = conn.execute("SELECT uid FROM feed_collections WHERE LOWER(name) = LOWER(?)", (name,)).fetchone()
    return row["uid"] if row else ""


def _make(conn: sqlite3.Connection, name: str) -> str:
    uid = str(uuid.uuid4())
    position = conn.execute("SELECT COALESCE(MAX(position), 0) + 1 FROM feed_collections").fetchone()[0]
    conn.execute("INSERT INTO feed_collections (uid, name, position, created_at) VALUES (?, ?, ?, ?)", (uid, name, position, feeds._stamp(feeds._now())))
    return uid


def _clean_name(value: Any) -> str:
    name = " ".join(str(value or "").split())[:NAME_MAX]
    if not name:
        raise feeds.FeedsError("invalid", "Give the collection a name")
    return name


def _clean_icon(value: Any) -> str:
    glyph = str(value or "").strip().lower()
    if glyph and (len(glyph) > 40 or not ICON_RE.match(glyph)):
        raise feeds.FeedsError("invalid", "icon is the name of a Lucide icon, like newspaper")
    return glyph


def _clean_keywords(value: Any) -> str:
    """The keywords as stored: lower case, each once, joined by commas. A list of words, or one text with commas."""
    if isinstance(value, str):
        value = value.split(",")
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        raise feeds.FeedsError("invalid", "keywords is a list of words")
    words = [w for w in dict.fromkeys(" ".join(v.split()).lower()[:KEYWORD_MAX] for v in value) if w]
    if len(words) > KEYWORDS_MAX:
        raise feeds.FeedsError("invalid", f"A collection has at most {KEYWORDS_MAX} keywords")
    return ",".join(words)


KINDS = (*feed_kinds.SHAPES, "podcast")


def _clean_kinds(value: Any) -> str:
    """The kinds as stored: each once, joined by commas, among KINDS."""
    if isinstance(value, str):
        value = value.split(",")
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        raise feeds.FeedsError("invalid", "kinds is a list of kinds")
    picked = [k for k in dict.fromkeys(v.strip().lower() for v in value) if k]
    if any(k not in KINDS for k in picked):
        raise feeds.FeedsError("invalid", "kinds are among " + ", ".join(KINDS))
    return ",".join(picked)


def _words(stored: str) -> list[str]:
    return [w for w in (stored or "").split(",") if w]


def _sources(conn: sqlite3.Connection, value: Any) -> list[str]:
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        raise feeds.FeedsError("invalid", "sources is a list of feed uids")
    known = {r[0] for r in conn.execute("SELECT uid FROM feed_sources WHERE deleted_at = ''")}
    return [v for v in dict.fromkeys(value) if v in known]


def _followed(conn: sqlite3.Connection) -> list[sqlite3.Row]:
    return conn.execute("SELECT uid, LOWER(TRIM(keyword)) AS keyword, kind, shape, shape_pick FROM feed_sources WHERE deleted_at = '' ORDER BY LOWER(title)").fetchall()


def list_all(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    """Every collection in the sidebar's order: its sources picked by hand (`sources`), those its keywords or kinds bring (`by_keyword`,
    not already picked), its icon, keywords and kinds, and what in it still calls (unread, not yet opened or played)."""
    followed = _followed(conn)
    picked: dict[str, list[str]] = {}
    for row in conn.execute("SELECT cs.collection_uid, cs.source_uid FROM feed_collection_sources cs JOIN feed_sources s ON s.uid = cs.source_uid "
                            "WHERE s.deleted_at = '' ORDER BY LOWER(s.title)"):
        picked.setdefault(row[0], []).append(row[1])
    calls = dict(conn.execute("SELECT source_uid, COUNT(*) FROM feed_items WHERE is_read = 0 AND seen = 0 GROUP BY source_uid").fetchall())
    out = []
    for r in conn.execute("SELECT * FROM feed_collections ORDER BY position, LOWER(name)"):
        mine, words, gathers = picked.get(r["uid"], []), _words(r["keywords"]), _words(r["kinds"])
        brought = [f["uid"] for f in followed if f["uid"] not in mine
                   and ((f["keyword"] and f["keyword"] in words) or (gathers and feed_kinds.shape(f) in gathers))]
        out.append({"uid": r["uid"], "name": r["name"], "icon": r["icon"], "keywords": words, "kinds": gathers, "sources": mine, "by_keyword": brought,
                    "new": sum(calls.get(u, 0) for u in mine + brought)})
    return out


def get(conn: sqlite3.Connection, uid: str) -> dict[str, Any]:
    found = next((c for c in list_all(conn) if c["uid"] == uid), None)
    if found is None:
        raise feeds.FeedsError("not_found", f"No collection with uid {uid}")
    return found


def members(conn: sqlite3.Connection, uid: str) -> list[str]:
    """Every source the collection gathers: picked by hand or brought by a keyword or a kind."""
    found = get(conn, uid)
    return found["sources"] + found["by_keyword"]


def create(conn: sqlite3.Connection, fields: dict[str, Any]) -> dict[str, Any]:
    name = _clean_name(fields.get("name"))
    if _by_name(conn, name):
        raise feeds.FeedsError("exists", f"A collection named {name} exists already")
    sources = _sources(conn, fields.get("sources", []))
    icon, keywords = _clean_icon(fields.get("icon")), _clean_keywords(fields.get("keywords", []))
    gathers = _clean_kinds(fields.get("kinds", []))
    uid = _make(conn, name)
    conn.execute("UPDATE feed_collections SET icon = ?, keywords = ?, kinds = ? WHERE uid = ?", (icon, keywords, gathers, uid))
    conn.executemany("INSERT OR IGNORE INTO feed_collection_sources (collection_uid, source_uid) VALUES (?, ?)", [(uid, s) for s in sources])
    conn.commit()
    return get(conn, uid)


def change(conn: sqlite3.Connection, uid: str, fields: dict[str, Any]) -> dict[str, Any]:
    """Changes what `fields` names: name, icon, keywords, kinds, sources (all the hand-picked ones), or add / leave (some sources in or out)."""
    get(conn, uid)
    if "name" in fields:
        name = _clean_name(fields["name"])
        other = _by_name(conn, name)
        if other and other != uid:
            raise feeds.FeedsError("exists", f"A collection named {name} exists already")
        conn.execute("UPDATE feed_collections SET name = ? WHERE uid = ?", (name, uid))
    if "icon" in fields:
        conn.execute("UPDATE feed_collections SET icon = ? WHERE uid = ?", (_clean_icon(fields["icon"]), uid))
    if "keywords" in fields:
        conn.execute("UPDATE feed_collections SET keywords = ? WHERE uid = ?", (_clean_keywords(fields["keywords"]), uid))
    if "kinds" in fields:
        conn.execute("UPDATE feed_collections SET kinds = ? WHERE uid = ?", (_clean_kinds(fields["kinds"]), uid))
    if "sources" in fields:
        sources = _sources(conn, fields["sources"])
        conn.execute("DELETE FROM feed_collection_sources WHERE collection_uid = ?", (uid,))
        conn.executemany("INSERT INTO feed_collection_sources (collection_uid, source_uid) VALUES (?, ?)", [(uid, s) for s in sources])
    if "add" in fields:
        conn.executemany("INSERT OR IGNORE INTO feed_collection_sources (collection_uid, source_uid) VALUES (?, ?)", [(uid, s) for s in _sources(conn, fields["add"])])
    if "leave" in fields:
        conn.executemany("DELETE FROM feed_collection_sources WHERE collection_uid = ? AND source_uid = ?", [(uid, s) for s in _sources(conn, fields["leave"])])
    conn.commit()
    return get(conn, uid)


def delete(conn: sqlite3.Connection, uid: str) -> dict[str, Any]:
    """Only the collection goes; its sources stay followed."""
    get(conn, uid)
    conn.execute("DELETE FROM feed_collection_sources WHERE collection_uid = ?", (uid,))
    conn.execute("DELETE FROM feed_collections WHERE uid = ?", (uid,))
    conn.commit()
    return {"deleted": uid}


def of_source(conn: sqlite3.Connection, source: str) -> list[str]:
    return [r[0] for r in conn.execute("SELECT collection_uid FROM feed_collection_sources WHERE source_uid = ?", (source,))]


def file_source(conn: sqlite3.Connection, source: str, collections: Any) -> list[str]:
    """Puts one source in exactly these collections (the feed's or show's own window)."""
    feeds.get_source(conn, source)
    if not isinstance(collections, list) or not all(isinstance(v, str) for v in collections):
        raise feeds.FeedsError("invalid", "collections is a list of collection uids")
    known = {r[0] for r in conn.execute("SELECT uid FROM feed_collections")}
    conn.execute("DELETE FROM feed_collection_sources WHERE source_uid = ?", (source,))
    conn.executemany("INSERT INTO feed_collection_sources (collection_uid, source_uid) VALUES (?, ?)", [(c, source) for c in dict.fromkeys(collections) if c in known])
    conn.commit()
    return of_source(conn, source)


def _row(row: sqlite3.Row) -> dict[str, Any]:
    if row["source_kind"] == "podcast":
        return {"kind": "episode", **podcasts._episode(row)}
    return {"kind": "article", **feeds._item(row)}


def stream(conn: sqlite3.Connection, uid: str, *, state: str = "unread", only: str = "", q: str = "", before: str = "", limit: int = 40) -> dict[str, Any]:
    """The collection's articles and episodes, newest first. `state`: unread (not read, opened or not) or all. `only` "episodes"
    keeps the episodes not heard, oldest first and in one page: what Play the new episodes plays in turn."""
    sources = members(conn, uid)
    if state not in STATES:
        raise feeds.FeedsError("invalid", "state is unread or all")
    where = ["s.deleted_at = ''", f"i.source_uid IN ({','.join('?' * len(sources)) or 'NULL'})"]
    args: list[Any] = list(sources)
    if state == "unread":
        where.append("i.is_read = 0")
    for word in q.lower().split():
        where.append("(LOWER(i.title) LIKE ? OR LOWER(i.summary) LIKE ? OR LOWER(s.title) LIKE ?)"); args += [f"%{word}%"] * 3
    order = "i.published DESC, i.uid DESC"
    if only == "episodes":
        where += ["s.kind = 'podcast'", "i.played = 0", "i.audio_url != ''"]
        order, before, limit = "i.published ASC, i.uid ASC", "", 200
    elif before:
        moment, _, last = before.partition("|")
        where.append("(i.published < ? OR (i.published = ? AND i.uid < ?))"); args += [moment, moment, last]
    rows = conn.execute(
        "SELECT i.*, s.title AS source_title, s.title AS show_title, s.keyword AS keyword, s.importance AS importance, s.kind AS source_kind, s.kind, s.shape, s.shape_pick "
        f"FROM feed_items i JOIN feed_sources s ON s.uid = i.source_uid WHERE {' AND '.join(where)} ORDER BY {order} LIMIT ?",  # noqa: S608 (this module's own clauses)
        (*args, limit + 1)).fetchall()
    page = rows[:limit]
    more = len(rows) > limit and only != "episodes"
    return {"items": [_row(r) for r in page], "next": f"{page[-1]['published']}|{page[-1]['uid']}" if more else ""}


def mark_all_read(conn: sqlite3.Connection, uid: str) -> dict[str, int]:
    """Mark all read in a collection: its articles are read; its episodes stop being new (seen) yet stay to be heard, since an
    episode is read only by hearing it or by Mark heard."""
    sources = members(conn, uid)
    within = f"source_uid IN ({','.join('?' * len(sources)) or 'NULL'})"
    articles = conn.execute(f"UPDATE feed_items SET is_read = 1 WHERE is_read = 0 AND {within} "  # noqa: S608
                            "AND source_uid IN (SELECT uid FROM feed_sources WHERE kind != 'podcast')", sources).rowcount
    episodes = conn.execute(f"UPDATE feed_items SET seen = 1 WHERE is_read = 0 AND seen = 0 AND {within} "  # noqa: S608
                            "AND source_uid IN (SELECT uid FROM feed_sources WHERE kind = 'podcast')", sources).rowcount
    conn.commit()
    return {"marked": articles + episodes}
