"""Podcasts in Curocast (gap 4 of the Curo 6 pitch, István 2026-12-26): a feed with audio is a podcast, its episodes stay in
Curocast apart from the articles, the player's place is kept and the audio comes through Curo, and Curotrack lists the shows."""

from __future__ import annotations

import io

import httpx
import pytest
from PIL import Image

from src import db
from src.plugins.curotrack import plack_web
from src.plugins.curocast import feed_parse, feeds, podcasts
from tests.test_feeds import RSS, fake
from tests.test_music import client  # noqa: F401

ORIGIN = {"Origin": "http://testserver"}
SHOW = "https://pod.example/feed.xml"
POD = b"""<?xml version="1.0"?><rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel>
<title>History Hour</title><link>https://pod.example/</link><itunes:author>Ana Pop</itunes:author><description>Stories from the past.</description>
<itunes:image href="https://pod.example/art.png"/>
<item><title>Ep 3: Rome</title><guid>e3</guid><pubDate>Sat, 05 Dec 2026 10:00:00 +0000</pubDate><itunes:duration>1:02:05</itunes:duration>
<enclosure url="https://cdn.example/e3.mp3" length="5000" type="audio/mpeg"/><description>About Rome.</description></item>
<item><title>Ep 2: Dacia</title><guid>e2</guid><pubDate>Fri, 04 Dec 2026 10:00:00 +0000</pubDate><itunes:duration>45:00</itunes:duration>
<enclosure url="https://cdn.example/e2.mp3" length="4000" type="audio/mpeg"/></item>
<item><title>Ep 1: Troy</title><guid>e1</guid><pubDate>Thu, 03 Dec 2026 10:00:00 +0000</pubDate><itunes:duration>600</itunes:duration>
<enclosure url="https://cdn.example/e1.mp3" type="audio/mpeg"/></item>
<item><title>Ep 0: Notes</title><guid>e0</guid><pubDate>Wed, 02 Dec 2026 10:00:00 +0000</pubDate></item>
</channel></rss>"""


def _png() -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (40, 40), (200, 80, 10)).save(out, "PNG")
    return out.getvalue()


ROUTES = {SHOW: POD, "https://pod.example/art.png": _png(), "https://tech.example/feed.xml": RSS}


def test_a_feed_with_audio_is_a_podcast_with_episodes_lengths_and_a_picture():
    feed = feed_parse.parse(POD, SHOW)
    assert feed.podcast and (feed.title, feed.author, feed.image) == ("History Hour", "Ana Pop", "https://pod.example/art.png")
    assert feed.about == "Stories from the past."
    rome = feed.items[0]
    assert (rome.audio_url, rome.audio_type, rome.audio_bytes, rome.duration) == ("https://cdn.example/e3.mp3", "audio/mpeg", 5000, 3725)
    assert feed.items[3].audio_url == "" and not feed_parse.parse(RSS).podcast
    assert [feed_parse.duration(x) for x in ("62:05", "90", "", "x:1", "1:2:3:4")] == [3725, 90, 0, 0, 0]
    atom = b"""<feed xmlns="http://www.w3.org/2005/Atom"><title>A</title><entry><id>1</id><title>T</title>
    <link rel="enclosure" href="https://cdn.example/a.m4a" type="audio/x-m4a"/></entry></feed>"""
    assert feed_parse.parse(atom).items[0].audio_url == "https://cdn.example/a.m4a"
    untyped = POD.replace(b' type="audio/mpeg"', b"")
    assert feed_parse.parse(untyped, SHOW).items[0].audio_url.endswith("e3.mp3"), "an .mp3 without a type is still audio"


def test_a_curocast_database_made_without_the_podcast_columns_gets_them(tmp_path):
    import sqlite3

    from src.plugins.curocast import db as curocast_db
    from src import plugin_db

    path = tmp_path / "curocast.sqlite"
    conn = sqlite3.connect(path)
    conn.executescript(curocast_db.TABLES_SQL)
    plugin_db.applied(curocast_db.DB, conn)
    conn.execute(f"INSERT INTO {curocast_db.DB.series_table} VALUES (1, 'tables', '2026-12-26')")
    conn.commit()
    conn.close()
    assert plugin_db.migrate(curocast_db.DB, path) == [2, 3, 4, 5, 6, 7, 8, 9, 10]
    conn = sqlite3.connect(path)
    assert {"kind", "track_uid"} <= {r[1] for r in conn.execute("PRAGMA table_info(feed_sources)")}
    assert {"audio_url", "position", "played", "seen"} <= {r[1] for r in conn.execute("PRAGMA table_info(feed_items)")}
    conn.close()


@pytest.fixture
def web(client, monkeypatch, tmp_path):  # noqa: F811
    monkeypatch.setattr(feeds, "http_get", fake(ROUTES))
    return client


def _follow(web) -> dict:
    made = web.post("/curocast/data/add", json={"url": SHOW}, headers=ORIGIN).json()
    assert made["kind"] == "feed" and made["feed"]["kind"] == "podcast"
    return made["feed"]


def test_following_a_podcast_keeps_it_apart_from_the_articles(web):
    show = _follow(web)
    web.post("/curocast/data/add", json={"url": "https://tech.example/feed.xml"}, headers=ORIGIN)
    side = web.get("/curocast/data/side").json()
    assert (side["unread"], side["podcasts"]) == (2, 3), "the newest three episodes arrive new, apart from the articles"
    assert [f["title"] for f in side["feeds"]] == ["Tech Daily"], "the sidebar's feeds are the article feeds"
    assert all(i["source_title"] == "Tech Daily" for i in web.get("/curocast/data/items?state=all").json()["items"])
    home = web.get("/curocast/data/podcasts").json()
    assert [s["title"] for s in home["shows"]] == ["History Hour"] and home["resume"] is None
    assert (home["shows"][0]["episodes"], home["shows"][0]["new"], home["shows"][0]["author"]) == (4, 3, "Ana Pop")
    new = web.get("/curocast/data/episodes?state=new").json()["items"]
    assert [e["title"] for e in new] == ["Ep 3: Rome", "Ep 2: Dacia", "Ep 1: Troy"]
    assert new[0]["duration"] == 3725 and "audio_url" not in new[0], "the host's address stays on the server"
    assert web.get(f"/curocast/data/podcasts/{show['uid']}/cover").headers["content-type"] == "image/webp"
    # Marking every article read leaves the episodes new.
    web.post("/curocast/data/read-all", json={}, headers=ORIGIN)
    assert web.get("/curocast/data/side").json()["podcasts"] == 3
    assert web.post("/curocast/data/podcasts/all/seen", headers=ORIGIN).json() == {"marked": 3}


def test_the_place_is_kept_and_an_episode_is_heard_near_its_end(web):
    _follow(web)
    rome = web.get("/curocast/data/episodes?state=new").json()["items"][0]
    placed = web.post(f"/curocast/data/episodes/{rome['uid']}/place", json={"position": 600, "duration": 3700}, headers=ORIGIN).json()
    assert (placed["position"], placed["duration"], placed["played"], placed["new"]) == (600, 3700, False, False)
    assert web.get("/curocast/data/podcasts").json()["resume"]["uid"] == rome["uid"]
    assert [e["uid"] for e in web.get("/curocast/data/episodes?state=progress").json()["items"]] == [rome["uid"]]
    assert (placed["read"], web.get("/curocast/data/side").json()["podcasts"]) == (False, 2), "played: quiet, not counted, not read"
    assert rome["uid"] in [e["uid"] for e in web.get("/curocast/data/episodes?state=new").json()["items"]], "still unread, listed"
    almost = web.post(f"/curocast/data/episodes/{rome['uid']}/place", json={"position": 2700}, headers=ORIGIN).json()
    assert (almost["played"], almost["read"]) == (False, False), "under three quarters"
    heard = web.post(f"/curocast/data/episodes/{rome['uid']}/place", json={"position": 2800}, headers=ORIGIN).json()
    assert (heard["played"], heard["read"], heard["position"]) == (True, True, 2800), "past three quarters: heard and read, the place kept"
    assert web.post(f"/curocast/data/episodes/{rome['uid']}/place", json={"position": 3700, "ended": True}, headers=ORIGIN).json()["position"] == 0
    assert web.get("/curocast/data/podcasts").json()["resume"] is None
    dacia = web.get("/curocast/data/episodes?state=new").json()["items"][0]
    assert web.post(f"/curocast/data/episodes/{dacia['uid']}/place", json={"position": 10, "ended": True}, headers=ORIGIN).json()["played"]
    assert web.post(f"/curocast/data/episodes/{dacia['uid']}", json={"played": False, "starred": True}, headers=ORIGIN).json()["played"] is False
    assert [e["uid"] for e in web.get("/curocast/data/episodes?state=saved").json()["items"]] == [dacia["uid"]]
    quiet = web.post(f"/curocast/data/episodes/{dacia['uid']}", json={"new": False}, headers=ORIGIN).json()
    assert (quiet["new"], quiet["read"]) == (False, False), "not new is quiet, not heard"
    assert web.post(f"/curocast/data/episodes/{dacia['uid']}", json={"new": True}, headers=ORIGIN).json()["new"] is True
    for bad in ({"position": -1}, {"position": "x"}, {"position": True}):
        assert web.post(f"/curocast/data/episodes/{dacia['uid']}/place", json=bad, headers=ORIGIN).status_code == 400
    assert web.get("/curocast/data/episodes?state=whatever").status_code == 400
    assert web.get("/curocast/data/episodes/nope").status_code == 404


def test_curotrack_lists_the_show_and_counts_the_episodes_heard(web, tmp_path):
    show = _follow(web)
    with db.connect(tmp_path / "c.sqlite") as conn:
        track = conn.execute("SELECT track_uid FROM feed_sources WHERE uid = ?", (show["uid"],)).fetchone()[0]
        entry = db.get_citation_raw(conn, track)
    assert (entry["type"], entry["title"], entry["status"], entry["progress_total"]) == ("podcast", "History Hour", "current", 4)
    assert entry["cover_fetched"], "the show's picture is the entry's cover"
    first = web.get("/curocast/data/episodes?state=all").json()["items"][0]
    web.post(f"/curocast/data/episodes/{first['uid']}", json={"played": True}, headers=ORIGIN)
    with db.connect(tmp_path / "c.sqlite") as conn:
        assert db.get_citation_raw(conn, track)["progress"] == 1
        listed = next(i for i in plack_web.library(conn)["items"] if i["uid"] == track)
        assert (listed["progress"], listed["progress_total"], listed["unit"]) == (1, 4, "episodes"), "Tracker shows what Feeds counts"
    web.delete(f"/curocast/data/feeds/{show['uid']}", headers=ORIGIN)
    with db.connect(tmp_path / "c.sqlite") as conn:
        assert db.get_citation_raw(conn, track)["status"] == "dropped", "unfollowed, it stays in Tracker as dropped"
    assert web.get("/curocast/data/podcasts").json()["shows"] == []
    again = _follow(web)
    with db.connect(tmp_path / "c.sqlite") as conn:
        row = conn.execute("SELECT track_uid FROM feed_sources WHERE uid = ?", (again["uid"],)).fetchone()[0]
        assert row == track and db.get_citation_raw(conn, track)["status"] == "current", "followed again, the same entry comes back"
        assert conn.execute("SELECT COUNT(*) FROM citations WHERE type = 'podcast'").fetchone()[0] == 1


class _Host(httpx.BaseTransport):
    """A podcast host: a tracker hop, then the file, answering a Range with 206."""

    def __init__(self):
        self.seen: list[tuple[str, str]] = []

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        self.seen.append((str(request.url), request.headers.get("range", "")))
        if request.url.host == "track.example":
            return httpx.Response(302, headers={"location": "https://cdn.example/real.mp3"})
        if request.url.host == "cdn.example":
            if request.headers.get("range") == "bytes=2-5":
                return httpx.Response(206, content=b"2345", headers={"content-range": "bytes 2-5/10", "content-type": "application/octet-stream"})
            return httpx.Response(200, content=b"0123456789", headers={"content-type": "audio/mpeg", "accept-ranges": "bytes"})
        return httpx.Response(404)


def test_the_audio_comes_through_curo_with_ranges_and_private_hosts_refused(web, tmp_path, monkeypatch):
    _follow(web)
    host = _Host()
    real = httpx.Client
    monkeypatch.setattr(podcasts.httpx, "Client", lambda **kw: real(transport=host, **{k: v for k, v in kw.items() if k != "transport"}))
    monkeypatch.setattr(podcasts.link_preview, "public", lambda url: "127.0.0.1" not in url)
    uid = web.get("/curocast/data/episodes?state=new").json()["items"][0]["uid"]
    with db.connect(tmp_path / "c.sqlite") as conn:
        conn.execute("UPDATE feed_items SET audio_url = 'https://track.example/e3.mp3' WHERE uid = ?", (uid,))
        conn.commit()
    whole = web.get(f"/curocast/data/episodes/{uid}/audio")
    assert whole.status_code == 200 and whole.content == b"0123456789" and whole.headers["content-type"] == "audio/mpeg"
    part = web.get(f"/curocast/data/episodes/{uid}/audio", headers={"Range": "bytes=2-5"})
    assert part.status_code == 206 and part.content == b"2345" and part.headers["content-range"] == "bytes 2-5/10"
    assert part.headers["content-type"] == "audio/mpeg", "an untyped file plays as the feed's type"
    assert host.seen[-1] == ("https://cdn.example/real.mp3", "bytes=2-5")
    with db.connect(tmp_path / "c.sqlite") as conn:
        conn.execute("UPDATE feed_items SET audio_url = 'http://127.0.0.1/secret.mp3' WHERE uid = ?", (uid,))
        conn.commit()
    assert web.get(f"/curocast/data/episodes/{uid}/audio").status_code == 400


def test_the_page_offers_podcasts_and_the_player(web):
    page = web.get("/curocast").text
    assert 'href="#/"' in page and 'data-count="home"' in page and 'href="#/feeds"' in page and "later" not in page, "new episodes live on Home (István 2026-12-31)"
