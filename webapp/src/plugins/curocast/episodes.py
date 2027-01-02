"""A webcomic's whole run in Feeds (István 2027-01-02): every episode from the first, each one whole, gathered into chapters, and
saved as one comic in Tracker.

A feed sends only its newest episodes, and a Webtoons feed sends of each only the first two pictures (its preview). When a feed's
Details turn on "Every episode, kept in Tracker" (`feed_sources.archive`, this reverses the "no reading of the comic sites" pick of
2026-12-31 for the feeds where it is turned on):

- `fetch_archive` brings every earlier episode: from Webtoons' own episode list (oldest first, page by page), from any other feed
  by asking it for its older pages (WordPress `?paged=2`, an Atom `rel="next"`). They arrive quiet (seen, not read), so the
  counts do not jump; none is ever trimmed away while the option is on.
- `whole_pages` reads a Webtoons episode's own page once, when it is opened or saved, for the list of all its pictures.
- `chapters` gathers the episodes by a rule: "auto" reads the usual titles ("13 | 703-704" is chapter 13, "Chapter 4", "(S2)
  Episode 55" is season 2); a pattern of the reader's own takes its first group (or the group named chapter, and one named
  volume). An episode before the first chapter (a cover) joins it; one between chapters joins the one before.
- `to_tracker` writes each chapter as a comic file and joins them into the one .cbz of a Manga entry in Tracker (1 entry = 1
  file), the entry the feed is listed under, in the background with its progress in the bell. Saving again adds only the new
  chapters.

A whole webcomic's home is Tracker (István 2027-01-02, "Tracker is its home"): when the archive has come, `fetch_archive` lists the
feed in Tracker and makes the comic file; each refresh that brings new episodes grows it (`keep_up`). The archived episodes
(`feed_items.archived`) stay out of the Feeds lists and out of Mark all read; Tracker's entry opens the first unread one, oldest first.
"""

from __future__ import annotations

import html
import json
import re
import shutil
import sqlite3
import tempfile
import threading
import time
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urljoin, urlparse

import httpx

from . import feed_parse, feeds
from ...log import get_logger

logger = get_logger(__name__)
AUTO = "auto"
RULE_MOST = 200
MOST_PAGES = 400  # pages of a list asked at most in one archive run (Webtoons gives 30 episodes a page: 12,000 episodes)
PAUSE = 1.0  # seconds between two asks to the same site: the archive is read slowly, as a person would page through it
MOST_EPISODES = 5000
_CHAPTER_AUTO = (
    re.compile(r"^\s*(?:\(?\s*S(?:eason)?\s*\d+\s*\)?\s*)?#?\s*(\d{1,4}(?:\.\d+)?)\s*[|:/]"),  # "13 | 703-704", "(S2) 04: The sea"
    re.compile(r"\b(?:chapter|chap|ch|capitolul|capitol|cap|kapitel)\s*\.?\s*(\d{1,4}(?:\.\d+)?)\b", re.IGNORECASE),
)
_VOLUME_AUTO = re.compile(r"\((?:S|season\s*)(\d{1,3})\)|\b(?:volume|vol|season|sezonul|book)\s*\.?\s*(\d{1,3})\b", re.IGNORECASE)
_EPISODE_NO = re.compile(r"episode_no=(\d+)")
_IMAGES = re.compile(r"<img\b[^>]*\bclass=[\"'][^\"']*\b_images\b[^>]*>", re.IGNORECASE)
_ATTR = re.compile(r"([\w-]+)\s*=\s*(?:\"([^\"]*)\"|'([^']*)')")
_NEXT = re.compile(r"<(?:atom:)?link\b[^>]*\brel=[\"']next[\"'][^>]*>", re.IGNORECASE)
_busy: set[str] = set()
_lock = threading.Lock()


# ---- the rule ----

def check_rule(value: Any) -> str:
    """The chapters rule as stored: "" (each episode its own chapter), "auto", or a pattern with a group; FeedsError otherwise."""
    if not isinstance(value, str):
        raise feeds.FeedsError("invalid", "chapters is text")
    value = value.strip()
    if value in ("", AUTO):
        return value
    if len(value) > RULE_MOST:
        raise feeds.FeedsError("invalid", f"A chapters pattern is at most {RULE_MOST} characters")
    try:
        pattern = re.compile(value, re.IGNORECASE)
    except re.error as exc:
        raise feeds.FeedsError("invalid", f"That pattern cannot be read: {exc}") from None
    if not pattern.groups:
        raise feeds.FeedsError("invalid", "The pattern needs a group, in brackets, around the chapter's number")
    return value


def _number(text: str) -> str:
    text = (text or "").strip()
    try:
        value = float(text)
    except ValueError:
        return text
    return str(int(value)) if value == int(value) else str(value)


def key_of(title: str, rule: str) -> tuple[str, str]:
    """(chapter, volume) an episode's title names under the rule; ("", "") when it names none."""
    title = title or ""
    if not rule:
        return "", ""
    if rule == AUTO:
        chapter = ""
        for pattern in _CHAPTER_AUTO:
            found = pattern.search(title)
            if found:
                chapter = _number(found.group(1))
                break
        vol = _VOLUME_AUTO.search(title)
        return chapter, _number(next((g for g in vol.groups() if g), "")) if vol else ""
    try:
        found = re.search(rule, title, re.IGNORECASE)
    except re.error:
        return "", ""
    if not found:
        return "", ""
    named = found.groupdict()
    chapter = named.get("chapter") if "chapter" in named else found.group(1)
    return _number(chapter or ""), _number(named.get("volume") or "")


def chapters(conn: sqlite3.Connection, source_uid: str, rule: str | None = None) -> list[dict[str, Any]]:
    """The feed's episodes gathered into chapters, oldest first: [{"number", "volume", "title", "episodes": [uid...], "read"}]."""
    source = feeds.get_source(conn, source_uid)
    rule = source["chapters"] if rule is None else rule
    rows = conn.execute("SELECT uid, title, is_read FROM feed_items WHERE source_uid = ? ORDER BY published, uid", (source_uid,)).fetchall()
    out: list[dict[str, Any]] = []
    waiting: list[sqlite3.Row] = []  # episodes before the first chapter (a cover, a prologue) join it
    for n, row in enumerate(rows, 1):
        chapter, volume = key_of(row["title"], rule)
        if not rule:
            chapter = str(n)
        if not chapter:
            if out:
                out[-1]["episodes"].append(row["uid"])
                out[-1]["read"] = out[-1]["read"] and bool(row["is_read"])
            else:
                waiting.append(row)
            continue
        if out and out[-1]["number"] == chapter and (out[-1]["volume"] == volume or not volume):
            out[-1]["episodes"].append(row["uid"])
            out[-1]["read"] = out[-1]["read"] and bool(row["is_read"])
            continue
        title = row["title"] if not rule else ""
        out.append({"number": chapter, "volume": volume or (out[-1]["volume"] if out and rule == AUTO else ""), "title": title,
                    "episodes": [w["uid"] for w in waiting] + [row["uid"]], "read": all(w["is_read"] for w in waiting) and bool(row["is_read"])})
        waiting = []
    if waiting:  # no episode named a chapter: they are one
        out.append({"number": "1", "volume": "", "title": "", "episodes": [w["uid"] for w in waiting], "read": all(w["is_read"] for w in waiting)})
    return out


# ---- Webtoons ----

def webtoon_of(url: str) -> tuple[str, str] | None:
    """("webtoon" or "canvas", title number) of a Webtoons address; None for any other."""
    parts = urlparse(url or "")
    if not (parts.hostname or "").endswith("webtoons.com"):
        return None
    number = (parse_qs(html.unescape(parts.query)).get("title_no") or [""])[0]
    if not number.isdigit():
        return None
    return ("canvas" if "/canvas/" in parts.path or "/challenge/" in parts.path else "webtoon"), number


def episode_number(link: str) -> str:
    found = _EPISODE_NO.search(link or "")
    return found.group(1) if found else ""


def known_numbers(conn: sqlite3.Connection, source_uid: str, url: str) -> set[str] | None:
    """The Webtoons episode numbers a feed holds already (an episode comes once, from its feed or from the archive); None for any other feed."""
    if not webtoon_of(url):
        return None
    return {episode_number(r[0]) for r in conn.execute("SELECT link FROM feed_items WHERE source_uid = ?", (source_uid,))} - {""}


def _json(url: str, get) -> dict[str, Any]:
    status, body, _, _ = get(url, {"Accept": "application/json", "Referer": "https://m.webtoons.com/"})
    if status != 200:
        raise feeds.FeedsError("invalid", f"Webtoons answered {status}")
    try:
        data = json.loads(body)
    except ValueError:
        raise feeds.FeedsError("invalid", "Webtoons sent no episode list") from None
    return data if isinstance(data, dict) else {}


def _webtoon_archive(conn: sqlite3.Connection, source: dict[str, Any], get, step) -> int:
    kind, number = webtoon_of(source["url"]) or webtoon_of(source["site_url"]) or ("", "")
    known = known_numbers(conn, source["uid"], source["url"] or source["site_url"]) or set()
    added, cursor, seen_cursors = 0, "", set()
    for page in range(MOST_PAGES):
        step(page)
        query = f"https://m.webtoons.com/api/v1/{kind}/{number}/episodes?pageSize=30" + (f"&cursor={cursor}" if cursor else "")
        result = (_json(query, get).get("result") or {})
        rows = [e for e in result.get("episodeList") or [] if isinstance(e, dict)]
        for e in rows:
            no = str(e.get("episodeNo") or "")
            if not no.isdigit() or no in known:
                continue
            link = urljoin("https://www.webtoons.com/", html.unescape(str(e.get("viewerLink") or "")))
            if not link.startswith("https://www.webtoons.com/"):
                continue
            millis = e.get("exposureDateMillis")
            when = datetime.fromtimestamp(millis / 1000, timezone.utc).replace(tzinfo=None).isoformat(timespec="seconds") if isinstance(millis, (int, float)) else ""
            thumb = str(e.get("thumbnail") or "")
            pictures = [urljoin("https://webtoon-phinf.pstatic.net/", thumb)] if thumb.startswith("/") else []
            _insert(conn, source["uid"], link, feed_parse.plain(str(e.get("episodeTitle") or ""), 300) or f"Episode {no}", when, pictures)
            known.add(no)
            added += 1
        conn.commit()
        nxt = str(result.get("nextCursor") or "")
        if not rows or not nxt or nxt in seen_cursors or len(known) >= MOST_EPISODES:
            break
        seen_cursors.add(nxt)
        cursor = nxt
        time.sleep(PAUSE)
    return added


def _insert(conn: sqlite3.Connection, source_uid: str, link: str, title: str, published: str, pictures: list[str]) -> bool:
    now = datetime.now(timezone.utc).replace(tzinfo=None).isoformat(timespec="seconds")
    done = conn.execute("INSERT OR IGNORE INTO feed_items (uid, source_uid, guid, title, link, published, is_read, seen, archived, fetched_at, images) "
                        "VALUES (?, ?, ?, ?, ?, ?, 0, 1, 1, ?, ?)", (str(uuid.uuid4()), source_uid, link, title, link, published or now, now, json.dumps(pictures)))
    return bool(done.rowcount)


def whole_pages(conn: sqlite3.Connection, uid: str, get=None) -> int:
    """A Webtoons episode's pictures, all of them, from its own page (the feed sends two); read once, when the feed's archive option is
    on. Returns how many it has now; the ones it had stay when the page cannot be read."""
    row = conn.execute("SELECT i.uid, i.link, i.images, i.content_from, s.archive FROM feed_items i JOIN feed_sources s ON s.uid = i.source_uid WHERE i.uid = ?",
                       (uid,)).fetchone()
    if row is None:
        raise feeds.FeedsError("not_found", f"No article with uid {uid}")
    have = feeds.pictures_of(row)
    if not row["archive"] or row["content_from"] == "viewer" or not webtoon_of(row["link"]):
        return len(have)
    link = html.unescape(row["link"])
    try:
        status, body, _, final = (get or feeds.http_get)(link, {"Accept": "text/html", "Referer": "https://www.webtoons.com/"})
    except (feeds.FeedsError, httpx.HTTPError) as exc:
        logger.info("A Webtoons episode page did not answer: %s", type(exc).__name__)
        return len(have)
    if status != 200:
        return len(have)
    page = body.decode("utf-8", "replace")
    found: list[str] = []
    for tag in _IMAGES.finditer(page):
        attrs = {m.group(1).lower(): m.group(2) if m.group(2) is not None else m.group(3) for m in _ATTR.finditer(tag.group(0))}
        src = html.unescape((attrs.get("data-url") or attrs.get("src") or "").strip())
        url = urljoin(final, src)
        if url.startswith("https://") and "bg_transparency" not in url and url not in found:
            found.append(url)
    if not found:
        return len(have)
    conn.execute("UPDATE feed_items SET images = ?, content_from = 'viewer' WHERE uid = ?", (json.dumps(found[:feed_parse.MOST_IMAGES * 4]), uid))
    conn.commit()
    from . import comics

    shutil.rmtree(comics._folder(conn) / uid, ignore_errors=True)  # the two preview pages kept before are numbered as the old list
    return len(found)


# ---- any other feed: its older pages ----

def _older_pages(conn: sqlite3.Connection, source: dict[str, Any], get, step) -> int:
    """Asks a feed for its older pages, as WordPress (?paged=2) and an Atom rel="next" give them, until one brings nothing new."""
    base, added, url = source["url"], 0, ""
    status, body, _, _ = get(base, {})
    for page in range(2, MOST_PAGES + 2):
        step(page)
        nxt = _next_link(body if status == 200 else b"", base)
        url = nxt or (base + ("&" if "?" in base else "?") + f"paged={page}")
        time.sleep(PAUSE)
        try:
            status, body, _, _ = get(url, {})
        except (feeds.FeedsError, httpx.HTTPError):
            break
        if status != 200:
            break
        try:
            feed = feed_parse.parse(body, url)
        except feed_parse.FeedError:
            break
        before = {r[0] for r in conn.execute("SELECT uid FROM feed_items WHERE source_uid = ?", (source["uid"],))}
        new = feeds._store(conn, source["uid"], feed, quiet=True)
        if not new:
            break
        fresh = [r[0] for r in conn.execute("SELECT uid FROM feed_items WHERE source_uid = ?", (source["uid"],)) if r[0] not in before]
        conn.executemany("UPDATE feed_items SET seen = 1, archived = 1 WHERE uid = ?", [(u,) for u in fresh])  # older episodes come quiet
        conn.commit()
        added += new
        if added >= MOST_EPISODES:
            break
    return added


def _next_link(body: bytes, base: str) -> str:
    found = _NEXT.search(body[:200_000].decode("utf-8", "replace"))
    if not found:
        return ""
    attrs = {m.group(1).lower(): m.group(2) if m.group(2) is not None else m.group(3) for m in _ATTR.finditer(found.group(0))}
    href = urljoin(base, html.unescape(attrs.get("href") or ""))
    return href if href.startswith(("http://", "https://")) else ""


def fetch_archive(conn: sqlite3.Connection, source_uid: str, get=None, wait: bool = False) -> bool:
    """Brings a feed's earlier episodes, in the background (`wait` for tests), its progress in the bell; False when a run of it is
    going already."""
    from ... import notifications

    source = feeds.get_source(conn, source_uid)
    with _lock:
        if ("archive", source_uid) in _busy:
            return False
        _busy.add(("archive", source_uid))
    db_path = Path(conn.execute("PRAGMA database_list").fetchone()[2])
    ref = f"feeds:archive:{source_uid}"
    name = source["title"] or urlparse(source["url"]).hostname or "a feed"

    def run(c: sqlite3.Connection) -> None:
        title = f"Every episode of {name}"
        try:
            with notifications.stoppable(ref):
                def step(page: int) -> None:
                    notifications.check(ref)
                    notifications.report(c, ref, title, done=page, note=f"page {page + 1}", url="/curocast#/feed/" + source_uid)
                added = (_webtoon_archive if webtoon_of(source["url"]) or webtoon_of(source["site_url"]) else _older_pages)(c, source, get or feeds.http_get, step)
            note = f"{added} earlier episodes, in Tracker" if added else "Nothing earlier was found"
            c.execute("UPDATE feed_sources SET archive_note = ? WHERE uid = ?", (f"{note} · {datetime.now().strftime('%Y-%m-%d')}", source_uid))
            c.commit()
            notifications.report(c, ref, title, "done", message=note)
            whole.append(True)
        except notifications.Stopped:
            notifications.report(c, ref, title, "stopped")
        except (feeds.FeedsError, httpx.HTTPError) as exc:
            c.execute("UPDATE feed_sources SET archive_note = ? WHERE uid = ?", (f"Stopped: {exc}", source_uid))
            c.commit()
            notifications.report(c, ref, title, "failed", message=str(exc))
        except Exception:
            logger.exception("The archive of %s could not be read", source_uid)
            notifications.report(c, ref, title, "failed", message="Something went wrong; the log has it")
        finally:
            with _lock:
                _busy.discard(("archive", source_uid))
        if whole:  # a whole webcomic lives in Tracker (István 2027-01-02): listed there, its comic file made
            try:
                to_tracker(c, source_uid, wait=True)  # `get` reads feeds; the comic's pictures come by comics.fetch
            except (ValueError, KeyError, LookupError, feeds.FeedsError, sqlite3.Error):
                logger.exception("%s could not be listed in Tracker", source_uid)
    whole: list[bool] = []
    if wait:
        run(conn)
    else:
        threading.Thread(target=_own_connection, args=(db_path, run), name="feeds-archive", daemon=True).start()
    return True


def _own_connection(db_path: Path, run) -> None:
    from ... import db

    with db.connect(db_path, reuse_schema=True) as conn:
        run(conn)


# ---- one comic in Tracker ----

def keep_up(conn: sqlite3.Connection, source_uid: str, added: int) -> bool:
    """After a refresh brought `added` new episodes: a feed kept whole has its comic in Tracker grow by them (in the background)."""
    row = conn.execute("SELECT archive, track_uid FROM feed_sources WHERE uid = ?", (source_uid,)).fetchone()
    if not added or row is None or not row["archive"] or not row["track_uid"]:
        return False
    return to_tracker(conn, source_uid)


def _comic_info(number: str, volume: str, title: str, series: str) -> str:
    esc = html.escape
    return ("<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<ComicInfo>" + f"<Series>{esc(series)}</Series><Number>{esc(number)}</Number>"
            + (f"<Volume>{esc(volume)}</Volume>" if volume else "") + (f"<Title>{esc(title)}</Title>" if title else "") + "</ComicInfo>")


def _chapter_file(conn: sqlite3.Connection, folder: Path, chapter: dict[str, Any], series: str, get=None) -> Path | None:
    """One chapter's pages, every episode's in order, as a .cbz in `folder`; None when no page came."""
    from . import comics

    out = folder / f"Chapter {chapter['number']}.cbz"
    count = 0
    with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as z:
        for uid in chapter["episodes"]:
            whole_pages(conn, uid)  # `get` here fetches pictures (comics.fetch), not pages
            row = comics._row(conn, uid)
            kept = comics._folder(conn) / uid
            for n, url in enumerate(feeds.pictures_of(row)):
                got = comics._kept(kept, n)
                if got is None:
                    try:
                        got = comics._fetched(row, url, get)
                    except feeds.FeedsError:
                        continue
                if got.kind not in comics.TYPES:
                    continue
                count += 1
                z.writestr(f"{count:04d}.{comics.TYPES[got.kind]}", got.body)
        z.writestr("ComicInfo.xml", _comic_info(chapter["number"], chapter["volume"], chapter.get("title") or "", series))
    if not count:
        out.unlink(missing_ok=True)
        return None
    return out


def to_tracker(conn: sqlite3.Connection, source_uid: str, get=None, wait: bool = False) -> bool:
    """Saves the feed's episodes, chapter by chapter, as the one comic file of its Manga entry in Tracker, in the background (`wait` for
    tests); False when a save of it is going already. The feed is listed in Tracker under that entry (comics.track)."""
    from ... import notifications
    from ..curotrack import interface
    from . import comics

    source = feeds.get_source(conn, source_uid)
    listed = comics.track(conn, source_uid, "manga")
    entry = feeds.get_source(conn, source_uid)["track_uid"]
    with _lock:
        if ("tracker", source_uid) in _busy:
            return False
        _busy.add(("tracker", source_uid))
    db_path = Path(conn.execute("PRAGMA database_list").fetchone()[2])
    ref = f"feeds:tracker:{source_uid}"
    series = listed.get("track_title") or source["title"]

    def run(c: sqlite3.Connection) -> None:
        title = f"Saving {series} in Tracker"
        room = Path(tempfile.mkdtemp(prefix="curo-webcomic-"))
        try:
            with notifications.stoppable(ref):
                parts = chapters(c, source_uid)
                have = set(interface.comic_chapters(c, entry))
                files = []
                for n, chapter in enumerate(parts):
                    notifications.check(ref)
                    notifications.report(c, ref, title, done=n, total=len(parts), note=f"chapter {chapter['number']}", url="/curotrack#/item/" + entry)
                    if chapter["number"] in have and chapter is not parts[-1]:
                        continue  # saved before; the last one may have grown
                    made = _chapter_file(c, room, chapter, series, get)
                    if made:
                        files.append((made, made.name, [f"Volume {chapter['volume']}"] if chapter["volume"] else []))
                counts = interface.add_comic_chapters(c, entry, files, series) if files else {"added": 0}
            message = f"{counts.get('added', 0)} chapters saved" if files else "Every chapter was saved before"
            notifications.report(c, ref, title, "done", done=len(parts), total=len(parts), message=message, url="/curotrack#/item/" + entry)
        except notifications.Stopped:
            notifications.report(c, ref, title, "stopped")
        except (ValueError, KeyError, feeds.FeedsError) as exc:
            notifications.report(c, ref, title, "failed", message=str(exc))
        except Exception:
            logger.exception("The episodes of %s could not be saved in Tracker", source_uid)
            notifications.report(c, ref, title, "failed", message="Something went wrong; the log has it")
        finally:
            shutil.rmtree(room, ignore_errors=True)
            with _lock:
                _busy.discard(("tracker", source_uid))
    if wait:
        run(conn)
    else:
        threading.Thread(target=_own_connection, args=(db_path, run), name="feeds-to-tracker", daemon=True).start()
    return True
