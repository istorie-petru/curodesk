"""Curocast's own database: `plugins/curocast/curocast.sqlite` beside Curo's, with its own migration series from 1 (plugin_db).

It holds Curocast's feeds, their articles and the saved links. Every connection Curo opens attaches it as the schema `curocast`, so the
SQL in feeds.py finds these tables without naming a schema, and may still join them with Curo's own. Curo's database gave them up at
the first start of this version (plugin_db.move_waiting); a schema change from now on is a new migration here, never one of Curo's or a
module's.
"""

from __future__ import annotations

import sqlite3

from ... import plugin_db

TABLES = ("feed_sources", "feed_items", "feed_links")

# The tables as they were when they left Curo's database.
TABLES_SQL = """
CREATE TABLE IF NOT EXISTS feed_sources (
            uid TEXT PRIMARY KEY,
            url TEXT NOT NULL,
            site_url TEXT NOT NULL DEFAULT '',
            title TEXT NOT NULL DEFAULT '',
            keyword TEXT NOT NULL DEFAULT '',
            importance TEXT NOT NULL DEFAULT 'medium',
            keep_limit INTEGER NOT NULL DEFAULT 200,
            etag TEXT NOT NULL DEFAULT '',
            last_modified TEXT NOT NULL DEFAULT '',
            last_fetch TEXT NOT NULL DEFAULT '',
            next_fetch TEXT NOT NULL DEFAULT '',
            interval_min INTEGER NOT NULL DEFAULT 60,
            failures INTEGER NOT NULL DEFAULT 0,
            last_error TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            deleted_at TEXT NOT NULL DEFAULT ''
        );
CREATE TABLE IF NOT EXISTS feed_items (
            uid TEXT PRIMARY KEY,
            source_uid TEXT NOT NULL,
            guid TEXT NOT NULL,
            title TEXT NOT NULL DEFAULT '',
            link TEXT NOT NULL DEFAULT '',
            author TEXT NOT NULL DEFAULT '',
            published TEXT NOT NULL DEFAULT '',
            summary TEXT NOT NULL DEFAULT '',
            is_read INTEGER NOT NULL DEFAULT 0,
            starred INTEGER NOT NULL DEFAULT 0,
            fetched_at TEXT NOT NULL,
            UNIQUE (source_uid, guid)
        );
CREATE TABLE IF NOT EXISTS feed_links (
            uid TEXT PRIMARY KEY,
            url TEXT NOT NULL,
            title TEXT NOT NULL DEFAULT '',
            keywords TEXT NOT NULL DEFAULT '',
            note TEXT NOT NULL DEFAULT '',
            summary TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT NOT NULL DEFAULT '',
            cover TEXT NOT NULL DEFAULT '',
            position INTEGER NOT NULL DEFAULT 0,
            origin_uid TEXT NOT NULL DEFAULT ''
        );
CREATE INDEX IF NOT EXISTS idx_feed_items_time ON feed_items(published DESC);
CREATE INDEX IF NOT EXISTS idx_feed_items_source ON feed_items(source_uid, is_read);
"""


_PODCAST_COLUMNS = {
    "feed_sources": (("kind", "TEXT NOT NULL DEFAULT 'articles'"), ("image_url", "TEXT NOT NULL DEFAULT ''"), ("author", "TEXT NOT NULL DEFAULT ''"),
                     ("about", "TEXT NOT NULL DEFAULT ''"), ("track_uid", "TEXT NOT NULL DEFAULT ''")),
    "feed_items": (("audio_url", "TEXT NOT NULL DEFAULT ''"), ("audio_type", "TEXT NOT NULL DEFAULT ''"), ("audio_bytes", "INTEGER NOT NULL DEFAULT 0"),
                   ("duration", "INTEGER NOT NULL DEFAULT 0"), ("position", "INTEGER NOT NULL DEFAULT 0"), ("played", "INTEGER NOT NULL DEFAULT 0"),
                   ("heard_at", "TEXT NOT NULL DEFAULT ''"),
                   # Opened or played: it no longer calls for attention, yet it is not read (István 2026-12-26, Curocast's one rule).
                   ("seen", "INTEGER NOT NULL DEFAULT 0"),
                   # Curocast's migration 6 (István 2026-12-31, webtoons in the feed): an article keeps its pictures (a JSON list of
                   # addresses, a webcomic episode's pages) and whether reading it already counted a chapter in Tracker (comics.py).
                   ("images", "TEXT NOT NULL DEFAULT '[]'"), ("counted", "INTEGER NOT NULL DEFAULT 0"),
                   ("place", "REAL NOT NULL DEFAULT 0"),  # how far down the episode the reader was left, 0 to 1
                   # Curocast's migration 7 (István 2026-12-31, each feed kind shown its own way): an article's whole text as a safe tree
                   # (fulltext.py), from the feed or from its page, and where it came from.
                   ("content", "TEXT NOT NULL DEFAULT ''"), ("content_from", "TEXT NOT NULL DEFAULT ''")),
}
_PODCAST_COLUMNS["feed_sources"] += (
    # Migration 7 too: a source's shape, guessed (kinds.shape_of) and picked in its Details (kinds.py).
    ("shape", "TEXT NOT NULL DEFAULT ''"), ("shape_pick", "TEXT NOT NULL DEFAULT ''"),
    # migration 5's pin (collections.own_columns), here too so Curo's migration 195 makes the same table before it moves
    ("pinned", "INTEGER NOT NULL DEFAULT 0"),
    # Curocast's migration 8 (István 2026-12-31): a picture of its own picked in its Details (podcasts.set_picture), and how often it is
    # fetched when picked there (minutes; 0 = by itself, feed_parse.interval_minutes).
    ("own_picture", "INTEGER NOT NULL DEFAULT 0"), ("every_pick", "INTEGER NOT NULL DEFAULT 0"),
    # Curocast's migration 10 (István 2027-01-02): what the reader keeps of a feed's text (fulltext.TIDY: "" usual, strict, pictures) and
    # whether its links stay links; a webcomic's whole archive fetched (episodes.py) and the rule that makes its episodes chapters
    # ("" none, "auto", or a pattern of the reader's own).
    ("tidy", "TEXT NOT NULL DEFAULT ''"), ("links", "INTEGER NOT NULL DEFAULT 1"),
    ("archive", "INTEGER NOT NULL DEFAULT 0"), ("archive_note", "TEXT NOT NULL DEFAULT ''"), ("chapters", "TEXT NOT NULL DEFAULT ''"))
# Migration 10 too: an episode the archive brought (episodes.py). Its home is the comic in Tracker, so the Feeds lists leave it out
# (István 2027-01-02 picked "Tracker is its home": Feeds shows what is new).
_PODCAST_COLUMNS["feed_items"] += (("archived", "INTEGER NOT NULL DEFAULT 0"),)


def podcast_columns(conn: sqlite3.Connection) -> None:
    """Curo's migration 195 and Curocast's migration 1: podcasts in Curocast (sources know their kind, episodes their audio and place); Curocast's migration 3 adds
    `seen` the same way. Idempotent."""
    for table, columns in _PODCAST_COLUMNS.items():
        have = {r[1] for r in conn.execute(f"PRAGMA table_info({table})")}  # noqa: S608 (this module's own table names)
        for name, kind in columns:
            if name not in have:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN {name} {kind}")  # noqa: S608
    conn.execute("CREATE INDEX IF NOT EXISTS idx_feed_items_heard ON feed_items(heard_at) WHERE heard_at != ''")


def _tables(conn: sqlite3.Connection) -> None:
    """The tables, then what Curo's migration 195 gave them for podcasts (that one runs on Curo's database before the move)."""
    conn.executescript(TABLES_SQL)
    podcast_columns(conn)


def _podcasts(conn: sqlite3.Connection) -> None:
    """A curocast.sqlite made before migration 1 added the podcast columns (a dev build of 26 December 2026) gets them now."""
    podcast_columns(conn)


def _collections(conn: sqlite3.Connection) -> None:
    from .collections import tables

    tables(conn)


def _collection_looks(conn: sqlite3.Connection) -> None:
    from .collections import own_columns

    own_columns(conn)


def _collection_kinds(conn: sqlite3.Connection) -> None:
    from .collections import kind_column

    kind_column(conn)


def _shapes(conn: sqlite3.Connection) -> None:
    """Curocast's migration 7: the columns above, then each feed followed before gets the shape its address tells; the rest are guessed
    again at their next fetch (feeds.refresh_source)."""
    podcast_columns(conn)
    from .kinds import by_address

    for uid, url, site in conn.execute("SELECT uid, url, site_url FROM feed_sources WHERE shape = ''").fetchall():
        conn.execute("UPDATE feed_sources SET shape = ? WHERE uid = ?", (by_address(url) or by_address(site), uid))


DB = plugin_db.register(plugin_db.PluginDB("curocast", "Feeds", TABLES, (
    (1, "Curocast's tables, as they were when they left Curo's database", _tables),
    (2, "Feeds and episodes gain the podcast columns where migration 1 left them out", _podcasts),
    (3, "An article or episode opened is seen: quiet, yet not read", _podcasts),
    (4, "Collections: one stream from several sources; each keyword in use becomes one", _collections),
    (5, "A collection has an icon of its own and keywords that bring their feeds and podcasts by themselves; a source can be pinned", _collection_looks),
    (6, "An article keeps its pictures, and a feed listed in Tracker counts each episode read once", _podcasts),
    (7, "A feed is shown as what it is (articles, pictures, episodes, videos or posts), and an article keeps its whole text", _shapes),
    (8, "A feed or podcast can have a picture of its own and a fetch time picked by hand", _podcasts),
    (9, "A collection can gather kinds by themselves (every video feed, every webcomic)", _collection_kinds),
    (10, "A feed keeps as much of its text as picked (links, pictures), and a webcomic can bring its whole archive in chapters", _podcasts),
)))
