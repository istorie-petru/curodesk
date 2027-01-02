"""Feed sources, their articles and saved links; the fetcher that keeps them current.

Feature document: docs/canon.md (11. Feeds)

A source belongs to the Feeds collection of the explorer as a `.rss` file; a saved address is a `.link` file. The server keeps only
the title and the first lines of an article; the Android app opens the full page itself. Every address fetched, redirects
included, must be public (link_preview.public). A feed whose items carry audio is a podcast (kind "podcast"): its items are
episodes, kept apart from the articles; podcasts.py plays them, remembers how far each was heard and lists the show in Curotrack.
"""

from __future__ import annotations

import json
import re
import sqlite3
import threading
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Callable
from urllib.parse import urljoin, urlparse

import httpx

from . import feed_parse, fulltext, kinds
from ... import link_preview
from ...log import get_logger

logger = get_logger(__name__)
IMPORTANCE = ("high", "medium", "low")
MAX_BYTES = 4 * 1024 * 1024
HEADERS = {"User-Agent": "Curo-Feeds/1.0 (+self-hosted reader)", "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.5"}


class FeedsError(ValueError):
    """A change that cannot be made; `code` is invalid, not_found or conflict."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0, tzinfo=None)


def _stamp(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%dT%H:%M:%S")


# ---- Fetching ----

Getter = Callable[[str, dict[str, str]], "tuple[int, bytes, dict[str, str], str]"]


def http_get(url: str, headers: dict[str, str]) -> tuple[int, bytes, dict[str, str], str]:
    """(status, body, response headers, final address); the body is cut at MAX_BYTES. Raises FeedsError for a non-public address."""
    went = []  # where the redirects led, said in the error so a feed that fails this way can be looked into
    with httpx.Client(timeout=httpx.Timeout(15.0, connect=6.0), follow_redirects=False) as client:
        for _ in range(5):
            if not link_preview.public(url):
                raise FeedsError("invalid", "That address is not a public web address")
            with client.stream("GET", url, headers={**HEADERS, **headers}) as response:
                if response.is_redirect:
                    url = urljoin(url, response.headers.get("location", ""))
                    went.append(f"{response.status_code} {urlparse(url).netloc}{urlparse(url).path[:40]}")
                    continue
                body = b""
                if response.status_code == 200:
                    for chunk in response.iter_bytes():
                        body += chunk
                        if len(body) > MAX_BYTES:
                            break
                return response.status_code, body, {k.lower(): v for k, v in response.headers.items()}, url
    raise FeedsError("invalid", "Too many redirects (" + " → ".join(went[-3:]) + ")")


def find_feed(url: str, get: Getter | None = None) -> tuple[str, feed_parse.Feed]:
    """The feed address for what the user typed: the address itself when it is a feed, else the feed its page points to, else a usual place."""
    get = get or http_get
    url = url.strip()
    if not urlparse(url).scheme:
        url = "https://" + url
    if urlparse(url).scheme not in ("http", "https"):
        raise FeedsError("invalid", "A feed address starts with http or https")
    try:
        status, body, _, final = get(url, {})
    except httpx.HTTPError as exc:
        logger.warning("No answer from %s while adding a feed: %s", urlparse(url).hostname, type(exc).__name__)
        raise FeedsError("invalid", "The address did not answer") from None
    if status != 200:
        raise FeedsError("invalid", f"The address answered {status}")
    try:
        return final, feed_parse.parse(body, final)
    except feed_parse.FeedError:
        pass
    page = body.decode("utf-8", "replace")
    for candidate in feed_parse.discover(page, final) + feed_parse.guesses(final):
        try:
            code, data, _, where = get(candidate, {})
            if code == 200:
                return where, feed_parse.parse(data, where)
        except (FeedsError, feed_parse.FeedError, httpx.HTTPError):
            continue
    raise FeedsError("not_a_feed", "No feed was found at that address")


# ---- Sources ----

def _source(row: sqlite3.Row, unread: int = 0, pictured: tuple[int, int] = (0, 0)) -> dict[str, Any]:
    # `shape`: how its page shows it (kinds.py: articles, pictures, episodes, videos, posts; a podcast is "podcast"), `shape_pick` the one
    # picked in its Details ("" = guessed). `pictures`: its page shows cards (a picture feed, or episodes that carry their pages).
    shape = kinds.shape(row)
    cards = shape == "pictures" or (shape == "episodes" and bool(pictured[1]) and pictured[1] * 2 >= pictured[0])
    return {"shape": shape, "shape_pick": row["shape_pick"], "pictures": cards, "uid": row["uid"], "url": row["url"], "site_url": row["site_url"], "title": row["title"], "keyword": row["keyword"], "importance": row["importance"],
            "keep_limit": row["keep_limit"], "last_fetch": row["last_fetch"], "failures": row["failures"], "last_error": row["last_error"], "unread": unread,
            "kind": row["kind"], "author": row["author"], "about": row["about"], "track_uid": row["track_uid"], "has_image": bool(row["image_url"] or row["own_picture"]),
            "own_picture": bool(row["own_picture"]), "every_pick": row["every_pick"], "interval_min": row["interval_min"], "pinned": bool(row["pinned"]),
            "tidy": row["tidy"], "links": bool(row["links"]), "archive": bool(row["archive"]), "archive_note": row["archive_note"], "chapters": row["chapters"]}


# What a source tells beyond /api/v1's FeedSource (the phones' typed model): left out there until the phone apps play podcasts.
PODCAST_KEYS = ("kind", "author", "about", "track_uid", "has_image", "pictures", "own_picture", "interval_min",
                "tidy", "links", "archive", "archive_note", "chapters")  # the web's reading choices (migration 10)


def for_api(source: dict[str, Any]) -> dict[str, Any]:
    """A source as /api/v1's FeedSource has it: its shape, pin and pace (feeds.kinds, feeds.pins), `has_picture` for feedPicture."""
    return {**{k: v for k, v in source.items() if k not in PODCAST_KEYS}, "has_picture": bool(source.get("has_image"))}


def list_sources(conn: sqlite3.Connection, kind: str = "") -> list[dict[str, Any]]:
    """The feeds followed; `kind` ("articles" or "podcast") keeps one kind, empty keeps both."""
    counts = dict(conn.execute("SELECT source_uid, COUNT(*) FROM feed_items WHERE is_read = 0 AND seen = 0 GROUP BY source_uid").fetchall())
    where, args = "deleted_at = ''", ()
    if kind:
        where, args = "deleted_at = '' AND kind = ?", (kind,)
    rows = conn.execute(f"SELECT * FROM feed_sources WHERE {where} ORDER BY LOWER(keyword), LOWER(title)", args).fetchall()  # noqa: S608 (this function's own)
    pictured = {r[0]: (r[1], r[2]) for r in conn.execute("SELECT source_uid, COUNT(*), COALESCE(SUM(images != '[]'), 0) FROM feed_items GROUP BY source_uid")}
    return [_source(r, counts.get(r["uid"], 0), pictured.get(r["uid"], (0, 0))) for r in rows]


def get_source(conn: sqlite3.Connection, uid: str) -> dict[str, Any]:
    row = conn.execute("SELECT * FROM feed_sources WHERE uid = ? AND deleted_at = ''", (uid,)).fetchone()
    if row is None:
        raise FeedsError("not_found", f"No feed with uid {uid}")
    pictured = conn.execute("SELECT COUNT(*), COALESCE(SUM(images != '[]'), 0) FROM feed_items WHERE source_uid = ?", (uid,)).fetchone()
    return _source(row, conn.execute("SELECT COUNT(*) FROM feed_items WHERE source_uid = ? AND is_read = 0 AND seen = 0", (uid,)).fetchone()[0], tuple(pictured))


def _options(fields: dict[str, Any], current: dict[str, Any]) -> dict[str, Any]:
    out = dict(current)
    for key in ("title", "keyword"):
        if key in fields:
            if not isinstance(fields[key], str):
                raise FeedsError("invalid", f"{key} must be text")
            out[key] = fields[key].strip()
    if "importance" in fields:
        if fields["importance"] not in IMPORTANCE:
            raise FeedsError("invalid", "importance is high, medium or low")
        out["importance"] = fields["importance"]
    if "pinned" in fields:
        if not isinstance(fields["pinned"], bool):
            raise FeedsError("invalid", "pinned is true or false")
        out["pinned"] = fields["pinned"]
    if "shape_pick" in fields:
        if fields["shape_pick"] not in ("", *kinds.SHAPES):
            raise FeedsError("invalid", "shape_pick is empty (guessed) or one of " + ", ".join(kinds.SHAPES))
        out["shape_pick"] = fields["shape_pick"]
    if "every_pick" in fields:
        if fields["every_pick"] not in EVERY or isinstance(fields["every_pick"], bool):
            raise FeedsError("invalid", "every_pick is one of " + ", ".join(map(str, EVERY)) + " minutes (0 = by itself)")
        out["every_pick"] = fields["every_pick"]
    if "tidy" in fields:
        if fields["tidy"] not in fulltext.TIDY:
            raise FeedsError("invalid", "tidy is empty (the usual), strict or pictures")
        out["tidy"] = fields["tidy"]
    for key in ("links", "archive"):
        if key in fields:
            if not isinstance(fields[key], bool):
                raise FeedsError("invalid", f"{key} is true or false")
            out[key] = fields[key]
    if "chapters" in fields:
        from . import episodes

        out["chapters"] = episodes.check_rule(fields["chapters"])
    if "keep_limit" in fields:
        limit = fields["keep_limit"]
        if not isinstance(limit, int) or isinstance(limit, bool) or not 10 <= limit <= 5000:
            raise FeedsError("invalid", "keep_limit is a whole number from 10 to 5000")
        out["keep_limit"] = limit
    return out


EVERY = (0, 15, 60, 180, 720, 1440)  # how often a feed may be fetched when picked in its Details, minutes; 0 = by itself
NEW_KEY = "feeds_new_defaults"  # app_meta: what a newly followed feed starts with (Settings > Core > Feeds)
NEW_DEFAULTS = {"importance": "medium", "keep_limit": 200}
KEEP_CHOICES = (50, 100, 200, 500, 1000)


def new_defaults(conn: sqlite3.Connection) -> dict[str, Any]:
    """The importance and the number of articles kept that a newly followed feed starts with."""
    try:
        row = conn.execute("SELECT value FROM app_meta WHERE key = ?", (NEW_KEY,)).fetchone()
        stored = json.loads(row[0]) if row and row[0] else {}
    except (sqlite3.OperationalError, ValueError):  # a database with only the feed tables, or a broken value
        stored = {}
    try:
        return _options({k: v for k, v in stored.items() if k in NEW_DEFAULTS}, dict(NEW_DEFAULTS))
    except FeedsError:
        return dict(NEW_DEFAULTS)


def set_new_defaults(conn: sqlite3.Connection, fields: dict[str, Any]) -> dict[str, Any]:
    """Stores what new feeds start with; FeedsError when a value is not allowed. Feeds already followed keep their own."""
    chosen = {k: v for k, v in _options({k: v for k, v in fields.items() if k in NEW_DEFAULTS}, new_defaults(conn)).items() if k in NEW_DEFAULTS}
    conn.execute("INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (NEW_KEY, json.dumps(chosen)))
    conn.commit()
    return chosen


def add_source(conn: sqlite3.Connection, url: str, fields: dict[str, Any], get: Getter | None = None) -> dict[str, Any]:
    address, feed = find_feed(kinds.shortcut(url), get)
    if conn.execute("SELECT 1 FROM feed_sources WHERE url = ? AND deleted_at = ''", (address,)).fetchone():
        raise FeedsError("conflict", "That feed is already followed")
    options = _options(fields, {"title": feed.title or urlparse(address).hostname or address, "keyword": "", **new_defaults(conn)})
    uid = str(uuid.uuid4())
    conn.execute("INSERT INTO feed_sources (uid, url, site_url, title, keyword, importance, keep_limit, created_at, kind, image_url, author, about, "
                 "shape) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                 (uid, address, feed.site_url, options["title"], options["keyword"], options["importance"], options["keep_limit"], _stamp(_now()),
                  "podcast" if feed.podcast else "articles", feed.image, feed.author, feed.about, kinds.shape_of(address, feed.site_url, feed.items)))
    conn.commit()
    _store(conn, uid, feed, quiet=True)
    if feed.podcast:
        from . import podcasts

        podcasts.followed(conn, uid, get)
    return get_source(conn, uid)


def change_source(conn: sqlite3.Connection, uid: str, fields: dict[str, Any]) -> dict[str, Any]:
    current = get_source(conn, uid)
    new = _options(fields, current)
    conn.execute("UPDATE feed_sources SET title = ?, keyword = ?, importance = ?, keep_limit = ?, pinned = ?, shape_pick = ?, every_pick = ?, tidy = ?, links = ?, "
                 "archive = ?, chapters = ? WHERE uid = ?",
                 (new["title"], new["keyword"], new["importance"], new["keep_limit"], int(new["pinned"]), new["shape_pick"], new["every_pick"], new["tidy"],
                  int(new["links"]), int(new["archive"]), new["chapters"], uid))
    if new["every_pick"] and new["every_pick"] != current["every_pick"]:  # a new pace starts from the last fetch, not from the old wait
        since = datetime.fromisoformat(current["last_fetch"]) if current["last_fetch"] else _now()
        conn.execute("UPDATE feed_sources SET next_fetch = ? WHERE uid = ?", (_stamp(since + timedelta(minutes=new["every_pick"])), uid))
    conn.commit()
    _trim(conn, uid)
    return get_source(conn, uid)


def delete_source(conn: sqlite3.Connection, uid: str) -> dict[str, Any]:
    source = get_source(conn, uid)
    conn.execute("UPDATE feed_sources SET deleted_at = ? WHERE uid = ?", (_stamp(_now()), uid))
    conn.execute("DELETE FROM feed_items WHERE source_uid = ? AND starred = 0", (uid,))
    conn.commit()
    if source["kind"] == "podcast":
        from . import podcasts

        podcasts.unfollowed(conn, source)
    return {"deleted": uid}


# ---- Articles ----

def _store(conn: sqlite3.Connection, uid: str, feed: feed_parse.Feed, quiet: bool = False) -> int:
    """Keeps what is new. The first read of a feed arrives as already read apart from the newest few, so a new feed does not flood the list
    (a podcast brings its newest three episodes as new). An episode already kept takes the audio address the feed gives now, since
    podcast hosts change them."""
    now = _stamp(_now())
    base = conn.execute("SELECT url FROM feed_sources WHERE uid = ?", (uid,)).fetchone()
    base = base[0] if base else ""
    first = conn.execute("SELECT COUNT(*) FROM feed_items WHERE source_uid = ?", (uid,)).fetchone()[0] == 0
    newest = {i.guid for i in sorted(feed.items, key=lambda i: i.published, reverse=True)[:3 if feed.podcast else 5]}
    from . import episodes

    held = episodes.known_numbers(conn, uid, base)  # a Webtoons episode the archive brought already comes once (episodes.py)
    added = 0
    for item in feed.items:
        if not item.guid:
            continue
        if held and episodes.episode_number(item.link) in held and not conn.execute(
                "SELECT 1 FROM feed_items WHERE source_uid = ? AND guid = ?", (uid, item.guid)).fetchone():
            continue
        found = list(item.images)
        text = _text_of(item, base, found)
        if text:  # the list's lines come from the cleaned text (a subreddit's "submitted by" line is gone there too)
            item.summary = feed_parse.plain(fulltext.flat(json.loads(text)), feed_parse.SUMMARY) or item.summary
        pictures = json.dumps(found)
        done = conn.execute("INSERT OR IGNORE INTO feed_items (uid, source_uid, guid, title, link, author, published, summary, is_read, fetched_at, "
                            "audio_url, audio_type, audio_bytes, duration, images, content, content_from) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                            (str(uuid.uuid4()), uid, item.guid, item.title, item.link, item.author, item.published or now, item.summary,
                             1 if first and item.guid not in newest else 0, now, item.audio_url, item.audio_type, item.audio_bytes, item.duration, pictures,
                             text, "feed" if text else ""))
        if not done.rowcount and item.images:  # an episode whose pages came later (or a feed fetched before migration 6)
            conn.execute("UPDATE feed_items SET images = ? WHERE source_uid = ? AND guid = ? AND images != ?", (pictures, uid, item.guid, pictures))
        if not done.rowcount and item.audio_url:
            conn.execute("UPDATE feed_items SET audio_url = ?, audio_type = ?, audio_bytes = ?, duration = CASE WHEN ? > 0 THEN ? ELSE duration END "
                         "WHERE source_uid = ? AND guid = ?", (item.audio_url, item.audio_type, item.audio_bytes, item.duration, item.duration, uid, item.guid))
        added += done.rowcount
    conn.commit()
    _trim(conn, uid)
    return added


def _text_of(item: feed_parse.Item, base: str, pictures: list[str]) -> str:
    """The item's whole text as fulltext's safe tree (JSON), "" when it sends none. A subreddit's posts lose Reddit's own
    "submitted by ... [link] [comments]" line."""
    markup = item.body
    if not markup:
        return ""
    if kinds.by_address(base) == "posts" and "reddit.com" in fulltext.host(base):
        markup = re.split(r"(?:&#32;|\s)*submitted by", markup, maxsplit=1)[0]
    tree = fulltext.clean(markup, item.link or base, pictures)
    return json.dumps(tree, ensure_ascii=False, separators=(",", ":")) if tree else ""


def _trim(conn: sqlite3.Connection, uid: str) -> None:
    """Keeps a source's newest articles up to its limit; a starred one stays, and so does an episode heard halfway."""
    limit = conn.execute("SELECT keep_limit, archive FROM feed_sources WHERE uid = ?", (uid,)).fetchone()
    if limit is None or limit["archive"]:  # a feed whose whole archive was asked for keeps every episode (episodes.py)
        return
    conn.execute("DELETE FROM feed_items WHERE source_uid = ? AND starred = 0 AND NOT (position > 0 AND played = 0) AND uid NOT IN "
                 "(SELECT uid FROM feed_items WHERE source_uid = ? ORDER BY published DESC, fetched_at DESC LIMIT ?)", (uid, uid, limit[0]))
    conn.commit()


def refresh_source(conn: sqlite3.Connection, uid: str, get: Getter | None = None) -> int:
    """Fetches one source now (conditional on its etag); returns how many articles are new."""
    get = get or http_get
    row = conn.execute("SELECT * FROM feed_sources WHERE uid = ? AND deleted_at = ''", (uid,)).fetchone()
    if row is None:
        raise FeedsError("not_found", f"No feed with uid {uid}")
    headers = {k: v for k, v in (("If-None-Match", row["etag"]), ("If-Modified-Since", row["last_modified"])) if v}
    now = _now()
    added = 0
    try:
        status, body, response, _ = get(row["url"], headers)
        if status == 304:
            error, etag, modified = "", row["etag"], row["last_modified"]
        elif status == 200:
            feed = feed_parse.parse(body, row["url"])
            if feed.podcast and row["kind"] != "podcast":
                conn.execute("UPDATE feed_sources SET kind = 'podcast' WHERE uid = ?", (uid,))
            if feed.podcast or row["kind"] == "podcast":
                conn.execute("UPDATE feed_sources SET image_url = ?, author = ?, about = ? WHERE uid = ?",
                             (feed.image or row["image_url"], feed.author or row["author"], feed.about or row["about"], uid))
            conn.execute("UPDATE feed_sources SET shape = ? WHERE uid = ?", (kinds.shape_of(row["url"], feed.site_url or row["site_url"], feed.items), uid))
            added = _store(conn, uid, feed)
            error, etag, modified = "", response.get("etag", ""), response.get("last-modified", "")
        else:
            raise FeedsError("invalid", f"The site answered {status}")
        failures = 0
    except (FeedsError, feed_parse.FeedError, httpx.HTTPError) as exc:
        error, etag, modified, failures = str(exc) or exc.__class__.__name__, row["etag"], row["last_modified"], row["failures"] + 1
    recent = [r[0] for r in conn.execute("SELECT published FROM feed_items WHERE source_uid = ? ORDER BY published DESC LIMIT 12", (uid,))]
    wait = feed_parse.interval_minutes(recent, failures, now)
    if row["every_pick"]:  # picked in its Details; a feed that fails still waits longer each time
        wait = min(row["every_pick"] * 2 ** min(failures, 6), 2880)
    conn.execute("UPDATE feed_sources SET last_fetch = ?, next_fetch = ?, interval_min = ?, failures = ?, last_error = ?, etag = ?, last_modified = ? WHERE uid = ?",
                 (_stamp(now), _stamp(now + timedelta(minutes=wait)), wait, failures, error, etag, modified, uid))
    conn.commit()
    if not failures and conn.execute("SELECT kind FROM feed_sources WHERE uid = ?", (uid,)).fetchone()[0] == "podcast":
        from . import podcasts

        podcasts.followed(conn, uid, get)
    if added and row["archive"]:
        from . import episodes

        episodes.keep_up(conn, uid, added)
    return added


def refresh_due(conn: sqlite3.Connection, get: Getter | None = None) -> int:
    due = conn.execute("SELECT uid FROM feed_sources WHERE deleted_at = '' AND next_fetch <= ? ORDER BY next_fetch LIMIT 40", (_stamp(_now()),)).fetchall()
    return sum(refresh_source(conn, r[0], get) for r in due)


def pictures_of(row: sqlite3.Row) -> list[str]:
    try:
        found = json.loads(row["images"] or "[]")
    except (ValueError, IndexError, KeyError):
        return []
    return [u for u in found if isinstance(u, str)] if isinstance(found, list) else []


def _item(row: sqlite3.Row) -> dict[str, Any]:
    # `pictures` counts them; the browser asks each through Curo (comics.picture), as the page allows pictures from Curo only.
    return {"pictures": len(pictures_of(row)), "uid": row["uid"], "source": row["source_uid"], "source_title": row["source_title"], "keyword": row["keyword"], "importance": row["importance"],
            "title": row["title"], "link": row["link"], "author": row["author"], "published": row["published"], "summary": row["summary"],
            "read": bool(row["is_read"]), "seen": bool(row["seen"]), "starred": bool(row["starred"]),
            # the source's shape (kinds.py), so a mixed list (Home, a collection, a keyword) shows each item as what it is
            "shape": kinds.shape(row) if "shape_pick" in row.keys() else "articles", "has_text": bool(row["content"]), **_post_text(row)}


def _post_text(row: sqlite3.Row) -> dict[str, Any]:
    """A post (kinds.py) comes with its whole text, as a timeline shows it whole; a long one is left to the reader."""
    if "shape_pick" not in row.keys() or kinds.shape(row) != "posts" or not row["content"] or len(row["content"]) > 12_000:
        return {}
    try:
        return {"blocks": json.loads(row["content"])}
    except ValueError:
        return {}


item_of = _item

PAGE_WANTED = 1500  # an article whose feed text is shorter than this is an excerpt: its page is fetched for the reader
_EXCERPT_MARK = re.compile(r"\[(?:…|\.\.\.)\]|read more|continue reading|keep reading|citește mai mult|citeste mai mult", re.IGNORECASE)
_EXCERPT_END = re.compile(r"(?:…|\.\.\.|\[…\]|\[\.\.\.\]|read more|continue reading|keep reading|read the full|citește mai mult)\W*$", re.IGNORECASE)


def article_text(conn: sqlite3.Connection, uid: str, get: Getter | None = None) -> dict[str, Any]:
    """The whole text of an article for the quiet reader, as fulltext's safe tree: the feed's own when it sends the whole text; the page,
    fetched once and kept, when the feed sends only an excerpt (an article or a text episode, never a post or a video). `from` says
    which ("feed", "page"; "" when there is only the summary)."""
    row = conn.execute("SELECT i.*, s.kind, s.shape, s.shape_pick, s.url AS source_url, s.tidy, s.links FROM feed_items i JOIN feed_sources s ON s.uid = i.source_uid "
                       "WHERE i.uid = ?", (uid,)).fetchone()
    if row is None:
        raise FeedsError("not_found", f"No article with uid {uid}")
    shape = kinds.shape(row)
    try:
        tree = json.loads(row["content"]) if row["content"] else []
    except ValueError:
        tree = []
    origin = row["content_from"] if tree else ""
    whole_text = fulltext.flat(tree)
    # A feed that sends the article whole says so: WordPress signs it ("The post ... appeared first on ...") and no "[…]" or
    # "Read more" cuts it. A short poem sent whole is read from the feed, never from its page's menus (István 2027-01-02, LaPunkt).
    signed = any(isinstance(n, list) and n[0] == "p" and fulltext.SIGNATURE.match(fulltext.flat(n[2])) for n in tree) and not _EXCERPT_MARK.search(whole_text)
    short = not signed and (fulltext.text_length(tree) < PAGE_WANTED or bool(_EXCERPT_END.search(feed_parse.plain(row["summary"], 100_000))))
    if shape in ("articles", "episodes") and short and row["content_from"] in ("", "feed") and row["link"].startswith(("http://", "https://")):
        pictures = pictures_of(row)
        page = _page_text(row["link"], pictures, get)
        if page and fulltext.text_length(fulltext.tidy(page)) > max(fulltext.text_length(fulltext.tidy(tree)) * 1.3, 300):  # menus and link lists weigh nothing
            tree, origin = page, "page"
            conn.execute("UPDATE feed_items SET content = ?, content_from = 'page', images = ? WHERE uid = ?",
                         (json.dumps(tree, ensure_ascii=False, separators=(",", ":")), json.dumps(pictures), uid))
        else:  # the page gave no more: the feed's text is what there is, and the page is not asked again
            conn.execute("UPDATE feed_items SET content_from = 'kept' WHERE uid = ?", (uid,))
        conn.commit()
    tree = fulltext.tidy(tree, row["tidy"], bool(row["links"]))  # the feed's own choice, picked in its Details; what is kept stays whole
    if not tree and row["summary"] and row["tidy"] != "pictures":
        tree = [["p", {}, [row["summary"]]]]
    return {"uid": uid, "shape": shape, "from": "feed" if origin == "kept" else origin, "blocks": tree, "words": _words(tree)}


def _words(tree: list[Any]) -> int:
    total = 0
    for n in tree:
        total += len(n.split()) if isinstance(n, str) else _words(n[2])
    return total


def _page_text(url: str, pictures: list[str], get: Getter | None = None) -> list[Any]:
    """The article on its page, or [] when the page cannot be read."""
    try:
        status, body, headers, final = (get or http_get)(url, {"Accept": "text/html,application/xhtml+xml"})
    except (FeedsError, httpx.HTTPError) as exc:
        logger.info("The page of an article did not answer (%s): %s", urlparse(url).hostname, type(exc).__name__)
        return []
    if status != 200 or "html" not in (headers.get("content-type") or "text/html"):
        return []
    charset = re.search(r"charset=([\w-]+)", headers.get("content-type") or "")
    try:
        page = body.decode(charset.group(1) if charset else "utf-8", "replace")
    except LookupError:
        page = body.decode("utf-8", "replace")
    return fulltext.extract(page, final, pictures)[1]


def list_items(conn: sqlite3.Connection, *, source: str = "", state: str = "all", q: str = "", before: str = "", importance: str = "", keyword: str = "", limit: int = 50,
               kind: str = "articles") -> dict[str, Any]:
    """Newest first; `before` is the `published|uid` of the last item of the previous page; `keyword` keeps the feeds filed under it.
    Only articles unless `kind` says otherwise: a podcast's episodes are listed by podcasts.episodes."""
    where, args = ["s.deleted_at = ''", "i.archived = 0"], []  # an archived episode's home is Tracker (episodes.py)
    if kind:
        where.append("s.kind = ?"); args.append(kind)
    if source:
        where.append("i.source_uid = ?"); args.append(source)
    if keyword:
        where.append("LOWER(s.keyword) = ?"); args.append(keyword.strip().lower())
    if state == "unread":
        where.append("i.is_read = 0")
    elif state == "starred":
        where.append("i.starred = 1")
    elif state != "all":
        raise FeedsError("invalid", "state is all, unread or starred")
    if importance:
        where.append("s.importance = ?"); args.append(importance)
    for word in q.lower().split():
        where.append("(LOWER(i.title) LIKE ? OR LOWER(i.summary) LIKE ? OR LOWER(s.keyword) LIKE ?)"); args += [f"%{word}%"] * 3
    if before:
        moment, _, last = before.partition("|")
        where.append("(i.published < ? OR (i.published = ? AND i.uid < ?))"); args += [moment, moment, last]
    rows = conn.execute(
        "SELECT i.*, s.title AS source_title, s.keyword AS keyword, s.importance AS importance, s.kind, s.shape, s.shape_pick FROM feed_items i "
        f"JOIN feed_sources s ON s.uid = i.source_uid WHERE {' AND '.join(where)} ORDER BY i.published DESC, i.uid DESC LIMIT ?", (*args, limit + 1)).fetchall()
    page = rows[:limit]
    return {"items": [_item(r) for r in page], "next": f"{page[-1]['published']}|{page[-1]['uid']}" if len(rows) > limit else ""}


def counts(conn: sqlite3.Connection) -> dict[str, int]:
    """What Curocast's sidebar counts: the unread articles not yet opened and the saved ones, the new episodes of the podcasts (not
    opened or played either), and the saved links it shows. One rule (István 2026-12-26): opening is not reading; it only quiets."""
    unread, saved, episodes = conn.execute(
        "SELECT COALESCE(SUM(i.is_read = 0 AND i.seen = 0 AND s.kind = 'articles'), 0), COALESCE(SUM(i.starred = 1 AND s.kind = 'articles'), 0), "
        "COALESCE(SUM(i.is_read = 0 AND i.seen = 0 AND s.kind = 'podcast'), 0) FROM feed_items i JOIN feed_sources s ON s.uid = i.source_uid WHERE s.deleted_at = ''").fetchone()
    return {"unread": unread, "saved": saved, "podcasts": episodes, "links": len(list_links(conn, sensitive=False))}


def home_stats(conn: sqlite3.Connection, now: datetime | None = None) -> dict[str, Any]:
    """The figures on Curocast's Home (István 2026-12-31, "rather add some statistics"): articles that came in each of the last seven
    days, the listening still waiting and done this week, and the feed that wrote most this week. `now` is given by tests."""
    now = now or _now()
    today = now.replace(hour=0, minute=0, second=0)
    days = [today - timedelta(days=n) for n in range(6, -1, -1)]
    week_ago = _stamp(days[0])
    live = "FROM feed_items i JOIN feed_sources s ON s.uid = i.source_uid WHERE s.deleted_at = ''"
    came = dict(conn.execute(f"SELECT substr(i.fetched_at, 1, 10), COUNT(*) {live} AND s.kind = 'articles' AND i.fetched_at >= ? GROUP BY 1", (week_ago,)).fetchall())  # noqa: S608
    waiting, left = conn.execute(f"SELECT COUNT(*), COALESCE(SUM(MAX(i.duration - i.position, 0)), 0) {live} AND s.kind = 'podcast' AND i.played = 0 AND i.is_read = 0 AND i.audio_url != ''").fetchone()  # noqa: S608
    heard = conn.execute(f"SELECT COALESCE(SUM(CASE WHEN i.played = 1 THEN i.duration ELSE i.position END), 0) {live} AND s.kind = 'podcast' AND i.heard_at >= ?", (week_ago,)).fetchone()[0]  # noqa: S608
    busiest = conn.execute(f"SELECT s.uid, s.title, s.url, COUNT(*) AS n {live} AND s.kind = 'articles' AND i.fetched_at >= ? GROUP BY s.uid ORDER BY n DESC, s.title LIMIT 1", (week_ago,)).fetchone()  # noqa: S608
    return {"days": [{"day": d.strftime("%Y-%m-%d"), "articles": came.get(d.strftime("%Y-%m-%d"), 0)} for d in days],
            "today": came.get(today.strftime("%Y-%m-%d"), 0), "week": sum(came.values()),
            "episodes_waiting": waiting, "seconds_left": left, "seconds_heard_week": heard,
            "busiest": {"uid": busiest["uid"], "title": busiest["title"] or busiest["url"], "articles": busiest["n"]} if busiest else None}


def mark_item(conn: sqlite3.Connection, uid: str, fields: dict[str, Any]) -> dict[str, Any]:
    was = conn.execute("SELECT is_read FROM feed_items WHERE uid = ?", (uid,)).fetchone()
    if was is None:
        raise FeedsError("not_found", f"No article with uid {uid}")
    for key, column in (("read", "is_read"), ("seen", "seen"), ("starred", "starred")):
        if key in fields:
            if not isinstance(fields[key], bool):
                raise FeedsError("invalid", f"{key} is true or false")
            conn.execute(f"UPDATE feed_items SET {column} = ? WHERE uid = ?", (int(fields[key]), uid))
    if fields.get("read") is False:  # marked unread by hand: it calls for attention again
        conn.execute("UPDATE feed_items SET seen = 0 WHERE uid = ?", (uid,))
    conn.commit()
    if fields.get("read") is True and not was["is_read"]:  # a webcomic episode read moves its Tracker entry on (comics.py)
        from . import comics

        comics.read(conn, uid)
    row = conn.execute("SELECT i.*, s.title AS source_title, s.keyword AS keyword, s.importance AS importance, s.kind, s.shape, s.shape_pick FROM feed_items i JOIN feed_sources s ON s.uid = i.source_uid WHERE i.uid = ?", (uid,)).fetchone()
    return _item(row)


def mark_all_read(conn: sqlite3.Connection, source: str = "", before: str = "", kind: str = "articles") -> dict[str, int]:
    """Marks every unread article read, optionally of one source and published up to `before`. Without a source only the feeds of
    `kind` count (articles: a podcast's new episodes stay new)."""
    where, args = ["is_read = 0", "archived = 0"], []  # the archive is not in the list, so it is not marked with it (episodes.py)
    if source:
        where.append("source_uid = ?"); args.append(source)
    elif kind:
        where.append("source_uid IN (SELECT uid FROM feed_sources WHERE kind = ?)"); args.append(kind)
    if before:
        where.append("published <= ?"); args.append(before)
    done = conn.execute(f"UPDATE feed_items SET is_read = 1 WHERE {' AND '.join(where)}", args)
    conn.commit()
    return {"marked": done.rowcount}


# ---- Saved links ----

def _link(row: sqlite3.Row) -> dict[str, Any]:
    return {"uid": row["uid"], "url": row["url"], "title": row["title"], "keywords": [k for k in row["keywords"].split(",") if k], "note": row["note"],
            "summary": row["summary"], "created_at": row["created_at"], "updated_at": row["updated_at"], "cover": row["cover"], "position": row["position"]}


def sensitive_keywords(conn: sqlite3.Connection) -> set[str]:
    """The keywords that make a link NSFW, lower case: NSFW itself and every Pineart keyword marked sensitive."""
    from ..pineart import art

    return {"nsfw"} | {name.lower() for name in art.sensitive_tag_names(conn)}


def link_cover(conn: sqlite3.Connection, link_uid: str) -> str:
    """The Pineart picture a saved link shows as its cover; empty when it has none or the link is gone."""
    row = conn.execute("SELECT cover FROM feed_links WHERE uid = ? AND deleted_at = ''", (link_uid,)).fetchone()
    return row["cover"] if row and row["cover"] else ""


def picture_gone(conn: sqlite3.Connection, picture_uid: str) -> None:
    """A Pineart picture deleted for good stops being a link's cover."""
    conn.execute("UPDATE feed_links SET cover = '' WHERE cover = ?", (picture_uid,))


def list_links(conn: sqlite3.Connection, q: str = "", keyword: str = "", by_position: bool = False, sensitive: bool = True) -> list[dict[str, Any]]:
    """The saved links, newest first (or by `position` then title); `keyword` keeps those that have it, whatever its case.
    `sensitive=False` leaves out NSFW links, even when the search names their keyword: they show only in Pineart's NSFW mode."""
    order = "position, title COLLATE NOCASE" if by_position else "created_at DESC"
    rows = conn.execute(f"SELECT * FROM feed_links WHERE deleted_at = '' ORDER BY {order}").fetchall()  # noqa: S608 (the two orders are this function's own)
    words = q.lower().split()
    wanted = keyword.strip().lower()
    hidden = set() if sensitive else sensitive_keywords(conn)
    out = []
    for r in rows:
        mine = [k.lower() for k in r["keywords"].split(",")]
        if (not wanted or wanted in mine) and not hidden.intersection(mine) \
                and all(w in " ".join((r["title"], r["url"], r["keywords"], r["note"], r["summary"])).lower() for w in words):
            out.append(_link(r))
    return out


def _keywords(value: Any) -> str:
    if isinstance(value, str):
        value = value.split(",")
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        raise FeedsError("invalid", "keywords is a list of words")
    seen: list[str] = []
    for word in (v.strip().replace(",", " ") for v in value):
        if word and word.lower() not in (s.lower() for s in seen):
            seen.append(word)
    return ",".join(seen)


def page_title(url: str, get: Getter | None = None) -> tuple[str, str]:
    """The title and the first lines of a page, for a link saved without them; empty when the page cannot be read."""
    import re
    get = get or http_get
    try:
        status, body, _, _ = get(url, {})
    except (FeedsError, httpx.HTTPError):
        return "", ""
    if status != 200:
        return "", ""
    text = body[:512 * 1024].decode("utf-8", "replace")
    title = re.search(r"<title[^>]*>(.*?)</title>", text, re.IGNORECASE | re.DOTALL)
    meta = re.search(r'<meta[^>]+name=["\']description["\'][^>]*content=["\']([^"\']*)', text, re.IGNORECASE)
    return feed_parse.plain(title.group(1) if title else "", 200), feed_parse.plain(meta.group(1) if meta else "")


def save_link(conn: sqlite3.Connection, *, uid: str = "", fields: dict[str, Any], get: Getter | None = None, trusted: bool = False) -> dict[str, Any]:
    """Saves a link. `trusted` (the server's own callers, never a request body) also lets `cover` (an Art picture), `position` and `origin_uid` be set."""
    existing = conn.execute("SELECT * FROM feed_links WHERE uid = ? AND deleted_at = ''", (uid,)).fetchone() if uid else None
    if uid and existing is None:
        raise FeedsError("not_found", f"No link with uid {uid}")
    url = fields.get("url", existing["url"] if existing else "")
    if not isinstance(url, str) or urlparse(url.strip()).scheme not in ("http", "https") or not urlparse(url.strip()).hostname:
        raise FeedsError("invalid", "url is a web address starting with http or https")
    url = url.strip()
    title = fields.get("title", existing["title"] if existing else "")
    summary = existing["summary"] if existing else ""
    if (not existing or url != existing["url"]) and not title:
        title, summary = page_title(url, get)
    if not isinstance(title, str) or not isinstance(fields.get("note", ""), str):
        raise FeedsError("invalid", "title and note are text")
    keywords = _keywords(fields["keywords"]) if "keywords" in fields else (existing["keywords"] if existing else "")
    note = fields.get("note", existing["note"] if existing else "").strip()
    now = _stamp(_now())
    if existing:
        conn.execute("UPDATE feed_links SET url = ?, title = ?, keywords = ?, note = ?, summary = ?, updated_at = ? WHERE uid = ?", (url, title.strip(), keywords, note, summary, now, uid))
    else:
        uid = str(uuid.uuid4())
        conn.execute("INSERT INTO feed_links (uid, url, title, keywords, note, summary, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", (uid, url, title.strip(), keywords, note, summary, now, now))
    if trusted:
        for column in ("cover", "position", "origin_uid"):
            if column in fields:
                conn.execute(f"UPDATE feed_links SET {column} = ? WHERE uid = ?", (fields[column], uid))  # noqa: S608 (the three names are this function's own)
    conn.commit()
    return _link(conn.execute("SELECT * FROM feed_links WHERE uid = ?", (uid,)).fetchone())


def delete_link(conn: sqlite3.Connection, uid: str) -> dict[str, Any]:
    if not conn.execute("SELECT 1 FROM feed_links WHERE uid = ? AND deleted_at = ''", (uid,)).fetchone():
        raise FeedsError("not_found", f"No link with uid {uid}")
    conn.execute("UPDATE feed_links SET deleted_at = ? WHERE uid = ?", (_stamp(_now()), uid))
    conn.commit()
    return {"deleted": uid}


def follow_or_save(conn: sqlite3.Connection, url: str, get: Getter | None = None) -> dict[str, Any]:
    """Curocast's one + : a feed (or a site that has one) is followed; any other page is kept as a saved link."""
    address = kinds.shortcut(url.strip())
    if address and not urlparse(address).scheme:
        address = "https://" + address
    try:
        return {"kind": "feed", "feed": add_source(conn, address, {}, get)}
    except FeedsError as exc:
        if exc.code != "not_a_feed":
            raise
    return {"kind": "link", "link": save_link(conn, fields={"url": address}, get=get)}


# ---- OPML ----

def import_opml(conn: sqlite3.Connection, data: bytes, get: Getter | None = None) -> dict[str, Any]:
    try:
        wanted = feed_parse.opml_read(data)
    except feed_parse.FeedError as exc:
        raise FeedsError("invalid", str(exc)) from None
    added, skipped = 0, []
    for entry in wanted[:300]:
        try:
            add_source(conn, entry["url"], {"title": entry["title"], "keyword": entry["keyword"]}, get)
            added += 1
        except FeedsError as exc:
            skipped.append(f"{entry['title'] or entry['url']}: {exc}")
    return {"added": added, "skipped": skipped}


def export_opml(conn: sqlite3.Connection) -> bytes:
    return feed_parse.opml_write(list_sources(conn))


# ---- Background ----

def start_scheduler(db_path) -> "threading.Event":
    """Fetches the sources that are due, every five minutes, the first pass a minute after start."""
    from ... import db

    stop = threading.Event()

    def loop() -> None:
        if stop.wait(60):
            return
        from ... import heartbeat

        while True:
            heartbeat.beat("feeds", 600)  # up to 40 slow sources a pass
            try:
                with db.connect(db_path, reuse_schema=True) as conn:
                    refresh_due(conn)
            except Exception:
                logger.exception("Feed fetching failed")
            if stop.wait(300):
                heartbeat.forget("feeds")
                return

    threading.Thread(target=loop, daemon=True, name="feeds").start()
    return stop
