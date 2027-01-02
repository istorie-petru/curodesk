"""Picture feeds and webcomics in Curocast (István 2026-12-31: "webtoons are not finished, so they belong in the feed").

A feed's article keeps its pictures (feed_parse.images): a webcomic or webtoon episode sent whole carries its pages, an art feed
one picture each. This module adds what reading them needs:

- The pictures come through Curo (`picture`): the page allows pictures from Curo only, the site never sees the browser, and the
  site's address is sent as the Referer, since comic hosts refuse a picture asked without one. Every address, redirects
  included, must be public. Opening an episode fetches its pages ahead in the background into plugins/curocast/pages/<article>/,
  so they come at once and a second read costs the site nothing; the newest KEEP_EPISODES episodes opened are kept there.
- `episode` is what the vertical-scroll reader shows: the item, how many pages, and the episodes before and after it.
- A feed can be listed in Tracker (`track`) as a Manga or Comic entry, as podcasts are (D8): the episodes stay here; reading one
  (marked read, by hand or at the end of the reader) moves the entry on by one chapter, once per episode. Marking all read never
  counts, since that is catching up, not reading.
"""

from __future__ import annotations

import shutil
import sqlite3
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx

from . import feeds
from ... import link_preview
from ...log import get_logger

logger = get_logger(__name__)
PICTURE_BYTES = 20 * 1024 * 1024
KINDS = ("manga", "comic")  # what a picture feed may be listed in Tracker as (a webtoon is a Manga entry)
KEEP_EPISODES = 40
FOLDER = ("plugins", "curocast", "pages")
TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif"}
_busy: set[str] = set()
_lock = threading.Lock()
HEADERS = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Curo-Feeds/1.0", "Accept": "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8"}


class Picture:
    def __init__(self, body: bytes, kind: str):
        self.body, self.kind = body, kind


def _row(conn: sqlite3.Connection, uid: str) -> sqlite3.Row:
    row = conn.execute("SELECT i.*, s.kind, s.shape, s.shape_pick, s.title AS source_title, s.keyword AS keyword, s.importance AS importance, s.site_url AS site_url, s.track_uid AS track_uid, "
                       "s.kind AS source_kind FROM feed_items i JOIN feed_sources s ON s.uid = i.source_uid WHERE i.uid = ?", (uid,)).fetchone()
    if row is None:
        raise feeds.FeedsError("not_found", f"No article with uid {uid}")
    return row


def fetch(url: str, referer: str) -> tuple[int, bytes, str]:
    """(status, body, content type) of one picture; FeedsError for an address that is not public or a body past PICTURE_BYTES."""
    with httpx.Client(timeout=httpx.Timeout(20.0, connect=6.0), follow_redirects=False) as client:
        for _ in range(5):
            if not link_preview.public(url):
                raise feeds.FeedsError("invalid", "That address is not a public web address")
            headers = {**HEADERS, **({"Referer": referer} if referer else {})}
            with client.stream("GET", url, headers=headers) as response:
                if response.is_redirect:
                    url = urljoin(url, response.headers.get("location", ""))
                    continue
                body = b""
                if response.status_code == 200:
                    for chunk in response.iter_bytes():
                        body += chunk
                        if len(body) > PICTURE_BYTES:
                            raise feeds.FeedsError("invalid", "That picture is too large")
                return response.status_code, body, response.headers.get("content-type", "").split(";")[0].strip().lower()
    raise feeds.FeedsError("invalid", "Too many redirects")


def _folder(conn: sqlite3.Connection) -> Path:
    from . import podcasts

    return podcasts._folder(conn).parent.joinpath(FOLDER[-1])


def _kept(folder: Path, n: int) -> Picture | None:
    for kind, ext in TYPES.items():
        path = folder / f"{n}.{ext}"
        if path.is_file():
            return Picture(path.read_bytes(), kind)
    return None


def _keep(folder: Path, n: int, got: Picture) -> None:
    if got.kind not in TYPES:
        return  # a rarer kind is passed on, not kept
    try:
        folder.mkdir(parents=True, exist_ok=True)
        part = folder / f".{n}.part"
        part.write_bytes(got.body)
        part.replace(folder / f"{n}.{TYPES[got.kind]}")
    except OSError as exc:
        logger.warning("A page could not be kept in %s: %s", folder, type(exc).__name__)


def picture(conn: sqlite3.Connection, uid: str, n: int, get=None) -> Picture:
    """The nth picture (from 0) of an article: the one kept, else fetched now (and kept); FeedsError not_found when it has none
    such or the site gave none."""
    row = _row(conn, uid)
    found = feeds.pictures_of(row)
    if not 0 <= n < len(found):
        raise feeds.FeedsError("not_found", "That article has no such picture")
    folder = _folder(conn) / uid
    kept = _kept(folder, n)
    if kept:
        return kept
    got = _fetched(row, found[n], get)
    _keep(folder, n, got)
    return got


def _fetched(row: sqlite3.Row, url: str, get=None) -> Picture:
    link = row["link"] or row["site_url"] or ""
    referer = f"{urlparse(link).scheme}://{urlparse(link).netloc}/" if urlparse(link).netloc else ""
    try:
        status, body, kind = (get or fetch)(url, referer)
    except httpx.HTTPError as exc:
        logger.warning("No picture from %s for article %s: %s", urlparse(url).hostname, row["uid"], type(exc).__name__)
        raise feeds.FeedsError("not_found", "The site did not send the picture") from None
    if status != 200 or not body:
        raise feeds.FeedsError("not_found", f"The site answered {status}")
    if not kind.startswith("image/") or kind == "image/svg+xml":  # an SVG can carry script; a page instead of a picture is no picture
        raise feeds.FeedsError("not_found", "The site sent no picture")
    return Picture(body, kind)


def fetch_ahead(conn: sqlite3.Connection, uid: str, get=None, wait: bool = False) -> None:
    """Fetches an episode's pages not kept yet, four at a time, in the background (`wait` for tests); then the oldest episodes
    opened beyond KEEP_EPISODES, and those no longer kept in the feed, leave the folder."""
    row = _row(conn, uid)
    found, base = feeds.pictures_of(row), _folder(conn)
    with _lock:
        if uid in _busy or not found:
            return
        _busy.add(uid)
    alive = {r[0] for r in conn.execute("SELECT uid FROM feed_items")}

    def run() -> None:
        try:
            folder = base / uid
            folder.mkdir(parents=True, exist_ok=True)
            folder.touch()

            def one(n: int) -> None:
                if _kept(folder, n) is None:
                    try:
                        _keep(folder, n, _fetched(row, found[n], get))
                    except feeds.FeedsError:
                        pass  # the reader asks again for that page, and says so if it still does not come
            with ThreadPoolExecutor(max_workers=4) as pool:
                list(pool.map(one, range(len(found))))
            episodes = sorted((p for p in base.iterdir() if p.is_dir()), key=lambda p: p.stat().st_mtime, reverse=True)
            for old in [p for p in episodes[KEEP_EPISODES:]] + [p for p in episodes[:KEEP_EPISODES] if p.name not in alive]:
                shutil.rmtree(old, ignore_errors=True)
        except Exception:  # fetching ahead is a courtesy: the reader fetches what is missing itself
            logger.exception("The pages of %s could not be fetched ahead", uid)
        finally:
            with _lock:
                _busy.discard(uid)
    if wait:
        run()
    else:
        threading.Thread(target=run, name="curocast-pages", daemon=True).start()


def episode(conn: sqlite3.Connection, uid: str) -> dict[str, Any]:
    """What the reader shows: the article, its pages, the episodes before and after it in its feed, and the Tracker entry."""
    from . import episodes

    episodes.whole_pages(conn, uid)  # a Webtoons episode, when its feed brings episodes whole: all its pages, not the feed's two
    row = _row(conn, uid)
    out = feeds.item_of(row)
    order = "i.published {0}, i.uid {0}"
    before = conn.execute("SELECT uid FROM feed_items i WHERE source_uid = ? AND (published < ? OR (published = ? AND uid < ?)) "
                          f"ORDER BY {order.format('DESC')} LIMIT 1", (row["source_uid"], row["published"], row["published"], uid)).fetchone()
    after = conn.execute("SELECT uid FROM feed_items i WHERE source_uid = ? AND (published > ? OR (published = ? AND uid > ?)) "
                         f"ORDER BY {order.format('ASC')} LIMIT 1", (row["source_uid"], row["published"], row["published"], uid)).fetchone()
    from ..curotrack import interface

    out.update({"previous": before[0] if before else "", "next": after[0] if after else "", "track_uid": _tracked(conn, row["track_uid"]),
                "place": row["place"] or 0.0, "reader": interface.reader_settings(conn)})
    return out


def set_place(conn: sqlite3.Connection, uid: str, fraction: Any) -> dict[str, float]:
    """Where the reader was left in an episode, as the share scrolled (0 to 1), as the Library's reader keeps a book's place."""
    _row(conn, uid)
    if isinstance(fraction, bool) or not isinstance(fraction, (int, float)) or not 0 <= fraction <= 1:
        raise feeds.FeedsError("invalid", "fraction is a number from 0 to 1")
    conn.execute("UPDATE feed_items SET place = ? WHERE uid = ?", (round(float(fraction), 4), uid))
    conn.commit()
    return {"place": round(float(fraction), 4)}


def _tracked(conn: sqlite3.Connection, track_uid: str) -> str:
    from ... import db

    return track_uid if track_uid and db.get_citation_raw(conn, track_uid) is not None else ""


def track(conn: sqlite3.Connection, source_uid: str, kind: str = "manga", title: str = "") -> dict[str, Any]:
    """Lists an article feed in Tracker: the entry it had, else a Manga or Comic entry of the same name (an AniList import finds its
    webtoon this way), else a new one. The entry is In progress from now on unless it was already further."""
    from ... import api_library, db

    source = feeds.get_source(conn, source_uid)
    if source["kind"] == "podcast":
        raise feeds.FeedsError("invalid", "A podcast is listed in Tracker by itself")
    if kind not in KINDS:
        raise feeds.FeedsError("invalid", "kind is manga or comic")
    uid = _tracked(conn, source["track_uid"])
    if not uid:
        row = {"type": kind, "title": (title or "").strip() or source["title"], "authors": []}
        twin = db.find_duplicate(conn, row)
        if twin and (db.get_citation_raw(conn, twin["uid"]) or {}).get("type") in KINDS:
            uid = twin["uid"]
        else:
            uid = api_library.save_entry(conn, entry={**row, "url": source["site_url"] or source["url"]}, allow_duplicate=True)["uid"]
        conn.execute("UPDATE feed_sources SET track_uid = ? WHERE uid = ?", (uid, source_uid))
        conn.commit()
    entry = db.get_citation_raw(conn, uid) or {}
    if entry.get("status") in ("", None, "planned", "paused"):
        api_library.set_tracking(conn, uid=uid, status="current")
    return {**feeds.get_source(conn, source_uid), "track_title": (db.get_citation_raw(conn, uid) or {}).get("title", "")}


def untrack(conn: sqlite3.Connection, source_uid: str) -> dict[str, Any]:
    """The feed is no longer listed in Tracker; the entry stays as it is (data is never taken away)."""
    feeds.get_source(conn, source_uid)
    conn.execute("UPDATE feed_sources SET track_uid = '' WHERE uid = ? AND kind != 'podcast'", (source_uid,))
    conn.commit()
    return feeds.get_source(conn, source_uid)


def read(conn: sqlite3.Connection, uid: str) -> None:
    """An article was just marked read: if its feed is listed in Tracker and this episode never counted, the entry moves on one
    chapter (In progress when it was not, Finished when it reaches the total). Never fails the mark: what goes wrong is logged."""
    from ... import api_library, db

    row = conn.execute("SELECT i.counted, s.track_uid, s.kind FROM feed_items i JOIN feed_sources s ON s.uid = i.source_uid WHERE i.uid = ?", (uid,)).fetchone()
    if row is None or row["counted"] or row["kind"] == "podcast" or not row["track_uid"]:
        return
    entry = db.get_citation_raw(conn, row["track_uid"])
    if entry is None:
        return
    conn.execute("UPDATE feed_items SET counted = 1 WHERE uid = ?", (uid,))
    conn.commit()
    total, now = entry.get("progress_total") or 0, entry.get("progress") or 0
    progress = min(now + 1, total) if total else now + 1
    status = entry.get("status") or ""
    if status in ("", "planned", "paused", "dropped"):
        status = "current"
    if total and progress >= total and status != "finished":
        status = "finished"
    try:
        api_library.set_tracking(conn, uid=entry["uid"], progress=progress, status=status if status != entry.get("status") else None)
    except Exception:  # Tracker's count is a courtesy; the article stays read
        logger.exception("Episode %s could not be counted in Tracker", uid)


def tracked(conn: sqlite3.Connection, track_uid: str) -> dict[str, Any]:
    """For Tracker's entry page: the feed listed under this entry, the first episode not read yet (oldest first) and the newest."""
    source = conn.execute("SELECT uid, title FROM feed_sources WHERE track_uid = ? AND deleted_at = '' AND kind != 'podcast' ORDER BY created_at LIMIT 1",
                          (track_uid,)).fetchone()
    if source is None:
        raise feeds.FeedsError("not_found", "No feed is listed under that entry")
    first = conn.execute("SELECT uid, title FROM feed_items WHERE source_uid = ? AND is_read = 0 ORDER BY published, uid LIMIT 1", (source["uid"],)).fetchone()
    newest = conn.execute("SELECT uid, title FROM feed_items WHERE source_uid = ? ORDER BY published DESC, uid DESC LIMIT 1", (source["uid"],)).fetchone()
    unread = conn.execute("SELECT COUNT(*) FROM feed_items WHERE source_uid = ? AND is_read = 0", (source["uid"],)).fetchone()[0]
    return {"source": source["uid"], "title": source["title"], "unread": unread,
            "next": dict(first) if first else None, "newest": dict(newest) if newest else None}
