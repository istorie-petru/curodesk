"""Feeds' reader keeps what a feed's Details ask of its text, and a webcomic brings its whole run in chapters (István 2027-01-02:
"filter out junk", "a click shouldn't mean a read", webtoons from the original to present, merged into chapters, saved in Tracker)."""

from __future__ import annotations

import json
import zipfile

import pytest

from src import db
from src.plugins.curocast import comics, episodes, feeds, fulltext
from tests.test_feeds import db as memory_db, fake
from tests.test_music import client  # noqa: F401

ORIGIN = {"Origin": "http://testserver"}

PAGE_JUNK = """<ul><li><a href="https://lp.example/despre">Despre</a></li><li><a href="https://lp.example/arhiva">Arhiva</a></li></ul>
<a href="https://lp.example/"><img src="https://lp.example/logo.png"></a>
<p>The poem itself, a long line of real words that a reader came for, and <a href="https://else.example">one link</a> in it.</p>
<h3>Mai puteţi citi:</h3><ul><li><a href="https://lp.example/a">A</a></li><li><a href="https://lp.example/b">B</a></li></ul>
<p>Tags: <a href="https://lp.example/t/1">Adela Rachi</a>, <a href="https://lp.example/t/2">an nou</a>, <a href="https://lp.example/t/3">Transatlantic</a></p>
<p><a href="https://lp.example/interviu"><img src="https://lp.example/promo.jpg" width="300" height="200"></a></p>
<p>The post <a href="https://lp.example/p">The poem</a> appeared first on <a href="https://lp.example">LaPunkt</a>.</p>"""


def _tree():
    return fulltext.clean(PAGE_JUNK, "https://lp.example/p", [])


def test_every_feed_loses_menus_link_lists_tags_the_logo_and_the_signature():
    kept = fulltext.flat(fulltext.tidy(_tree()))
    assert "The poem itself" in kept and "one link" in kept
    for junk in ("Despre", "Arhiva", "Mai pute", "Tags", "Adela", "appeared first"):
        assert junk not in kept, junk
    assert fulltext.picture_count(fulltext.tidy(_tree())) == 1, "the logo goes; a picture that leads to an article stays unless Strict"


def test_strict_only_pictures_and_links_as_words():
    strict = fulltext.tidy(_tree(), "strict")
    assert fulltext.picture_count(strict) == 0, "Strict drops a picture that leads to another page (a promo)"
    assert [n[0] for n in fulltext.tidy(_tree(), "pictures")] == ["img"], "only the pictures, the logo gone first"
    plain = json.dumps(fulltext.tidy(_tree(), "", links=False))
    assert '"a"' not in plain and "one link" in plain, "a link shows as its words"
    sized = fulltext.clean('<img src="https://x.example/a.jpg" width="800" height="1280.0">', "https://x.example/", [])
    assert sized[0][2][0][1] == {"n": 0, "w": 800, "h": 1280} or sized[0][1] == {"n": 0, "w": 800, "h": 1280}, "its size keeps its room"


def _source(conn, url="https://lp.example/feed/", shape="articles", **extra):
    conn.execute("INSERT INTO feed_sources (uid, url, site_url, title, created_at, shape) VALUES ('s1', ?, ?, 'Feed', '2027-01-01', ?)", (url, url, shape))
    for k, v in extra.items():
        conn.execute(f"UPDATE feed_sources SET {k} = ? WHERE uid = 's1'", (v,))  # noqa: S608 (test columns)
    conn.commit()


def _item(conn, uid, title, published, link="", content="", images="[]", summary=""):
    conn.execute("INSERT INTO feed_items (uid, source_uid, guid, title, link, published, fetched_at, content, content_from, images, summary) "
                 "VALUES (?, 's1', ?, ?, ?, ?, '2027-01-01', ?, ?, ?, ?)", (uid, uid, title, link or f"https://lp.example/{uid}", published, content, "feed" if content else "", images, summary))
    conn.commit()


def test_a_short_poem_sent_whole_is_read_from_the_feed_not_from_its_page():
    conn = memory_db()
    _source(conn)
    poem = json.dumps(fulltext.clean("<p>A short poem, whole.</p><p>Articolul <a href='https://lp.example/p'>Poem</a> apare prima dată în "
                                     "<a href='https://lp.example'>LaPunkt</a>.</p>", "https://lp.example/p", []))
    _item(conn, "i1", "Poem", "2027-01-01", content=poem)
    get = fake({})
    got = feeds.article_text(conn, "i1", get)
    assert get.calls == [], "the feed signed it whole: its page (menus and all) is never fetched"
    assert fulltext.flat(got["blocks"]).strip() == "A short poem, whole.", "the signature line goes too"
    conn.execute("UPDATE feed_sources SET tidy = 'pictures'")
    assert feeds.article_text(conn, "i1", get)["blocks"] == [], "Only the pictures: a feed of words shows nothing, not its summary"


def test_the_details_keep_the_reading_choices_and_refuse_a_bad_pattern():
    conn = memory_db()
    _source(conn)
    changed = feeds.change_source(conn, "s1", {"tidy": "strict", "links": False, "chapters": r"Part (\d+)"})
    assert (changed["tidy"], changed["links"], changed["chapters"], changed["archive"]) == ("strict", False, r"Part (\d+)", False)
    for bad in ({"tidy": "loud"}, {"links": "no"}, {"chapters": "Part \\d+"}, {"chapters": "(unclosed"}):
        with pytest.raises(feeds.FeedsError):
            feeds.change_source(conn, "s1", bad)
    assert "tidy" not in feeds.for_api(changed), "/api/v1's FeedSource stays as the phones know it"


GG = ["COVER", "01 | 1-8", "01 | 9-12", "02 | 13-15", "02 | 16-20", "Bonus art", "13 | 703-704//"]


def test_episodes_gather_into_chapters_by_the_titles_or_a_pattern():
    conn = memory_db()
    _source(conn, shape="episodes")
    for n, title in enumerate(GG):
        _item(conn, f"e{n}", title, f"2020-01-{n + 1:02}")
    auto = episodes.chapters(conn, "s1", "auto")
    assert [(c["number"], c["episodes"]) for c in auto] == [("1", ["e0", "e1", "e2"]), ("2", ["e3", "e4", "e5"]), ("13", ["e6"])], \
        "a cover joins the first chapter, an episode with no number the one before"
    assert len(episodes.chapters(conn, "s1", "")) == len(GG), "no rule: each episode its own chapter"
    assert episodes.key_of("(S2) Episode 55", "auto") == ("", "2") and episodes.key_of("Vol. 3 Chapter 17", "auto") == ("17", "3")
    assert episodes.key_of("Part 4 - The sea", r"Part (?P<chapter>\d+)") == ("4", "")


def _api_page(first: int, count: int, cursor: str) -> bytes:
    rows = [{"episodeNo": n, "episodeTitle": f"Episode {n}", "thumbnail": f"/2020_{n}/thumb.jpg", "exposureDateMillis": 1500000000000 + n * 86400000,
             "viewerLink": f"/en/canvas/night/ep-{n}/viewer?title_no=77&amp;episode_no={n}"} for n in range(first, first + count)]
    return json.dumps({"result": {"episodeList": rows, "nextCursor": cursor}, "success": True}).encode()


def test_a_webtoon_brings_every_episode_once_and_each_one_whole(monkeypatch):
    monkeypatch.setattr(episodes, "PAUSE", 0)
    conn = memory_db()
    feed_url = "https://www.webtoons.com/en/challenge/night/rss?title_no=77"
    _source(conn, url=feed_url, shape="episodes", archive=1, keep_limit=10)
    _item(conn, "new", "Episode 31", "2027-01-01", link="https://www.webtoons.com/en/canvas/night/ep-31/viewer?title_no=77&amp;episode_no=31",
          images=json.dumps(["https://swebtoon-phinf.pstatic.net/a.jpg", "https://swebtoon-phinf.pstatic.net/b.jpg"]))
    api = "https://m.webtoons.com/api/v1/canvas/77/episodes?pageSize=30"
    get = fake({api: _api_page(1, 30, "30"), api + "&cursor=30": _api_page(31, 1, "")})
    assert episodes.fetch_archive(conn, "s1", get, wait=True)
    rows = conn.execute("SELECT title, is_read, seen FROM feed_items ORDER BY published").fetchall()
    assert len(rows) == 31, "30 earlier episodes, and episode 31 not twice (the feed brought it already)"
    assert all(r["seen"] and not r["is_read"] for r in rows[:30]), "earlier episodes come quiet, not read"
    feeds._trim(conn, "s1")
    assert conn.execute("SELECT COUNT(*) FROM feed_items").fetchone()[0] == 31, "nothing is trimmed while the whole run is asked"
    assert "30 earlier episodes" in feeds.get_source(conn, "s1")["archive_note"]

    viewer = ('<div id="_imageList">' + "".join(f'<img src="https://webtoons-static.pstatic.net/image/bg_transparency.png" class="_images" '
                                                f'data-url="https://webtoon-phinf.pstatic.net/p{n}.jpg?type=q90" width="800">' for n in range(12)) + "</div>")
    pages = fake({"https://www.webtoons.com/en/canvas/night/ep-31/viewer?title_no=77&episode_no=31": viewer.encode()})
    assert episodes.whole_pages(conn, "new", pages) == 12, "all twelve pages, not the feed's two"
    assert episodes.whole_pages(conn, "new", pages) == 12 and len(pages.calls) == 1, "the episode's page is read once"


def test_a_feed_without_the_option_never_reads_the_site():
    conn = memory_db()
    _source(conn, url="https://www.webtoons.com/en/challenge/night/rss?title_no=77", shape="episodes")
    _item(conn, "e", "Episode 1", "2027-01-01", link="https://www.webtoons.com/x/viewer?title_no=77&episode_no=1", images='["https://a/b.jpg"]')
    get = fake({})
    assert episodes.whole_pages(conn, "e", get) == 1 and get.calls == []


def test_a_wordpress_feed_gives_its_older_pages(monkeypatch):
    monkeypatch.setattr(episodes, "PAUSE", 0)
    conn = memory_db()
    _source(conn, url="https://comic.example/feed/", shape="episodes", archive=1)

    def page(n):
        return (f'<rss version="2.0"><channel><title>C</title><item><guid>p{n}</guid><title>Page {n}</title><link>https://comic.example/{n}</link>'
                f"<pubDate>Sat, 0{n} Jan 2022 10:00:00 +0000</pubDate></item></channel></rss>").encode()
    get = fake({"https://comic.example/feed/": page(9), "https://comic.example/feed/?paged=2": page(3), "https://comic.example/feed/?paged=3": page(2)})
    episodes.fetch_archive(conn, "s1", get, wait=True)
    assert sorted(r[0] for r in conn.execute("SELECT title FROM feed_items")) == ["Page 2", "Page 3"]


def test_opening_is_not_reading():
    conn = memory_db()
    _source(conn)
    _item(conn, "i1", "An article", "2027-01-01")
    opened = feeds.mark_item(conn, "i1", {"seen": True})
    assert (opened["seen"], opened["read"]) == (True, False)


PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 40


def test_the_episodes_are_saved_in_tracker_as_one_comic_in_chapters(client, monkeypatch, tmp_path):  # noqa: F811
    rss = ("""<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>Night</title>
    <link>https://toons.example/night</link>""" + "".join(
        f"""<item><title>{title}</title><guid>g{n}</guid><link>https://toons.example/night/{n}</link><pubDate>Sat, 0{n + 1} Jan 2022 10:00:00 +0000</pubDate>
        <content:encoded><![CDATA[<img src="https://cdn.toons.example/{n}/1.png"><img src="https://cdn.toons.example/{n}/2.png">]]></content:encoded></item>"""
        for n, title in enumerate(["01 | 1-2", "01 | 3-4", "02 | 5-6"])) + "</channel></rss>").encode()
    monkeypatch.setattr(feeds, "http_get", fake({"https://toons.example/rss": rss}))
    monkeypatch.setattr(comics, "fetch", lambda url, referer: (200, PNG, "image/png"))
    monkeypatch.setattr(episodes, "to_tracker", _waiting(episodes.to_tracker))
    feed = client.post("/curocast/data/add", json={"url": "https://toons.example/rss"}, headers=ORIGIN).json()["feed"]
    assert client.patch(f"/curocast/data/feeds/{feed['uid']}", json={"chapters": "auto"}, headers=ORIGIN).json()["chapters"] == "auto"
    got = client.get(f"/curocast/data/feeds/{feed['uid']}/chapters").json()["chapters"]
    assert [(c["number"], len(c["episodes"])) for c in got] == [("1", 2), ("2", 1)]
    assert client.get(f"/curocast/data/feeds/{feed['uid']}/chapters?rule=nope").status_code == 400
    made = client.post(f"/curocast/data/feeds/{feed['uid']}/to-tracker", headers=ORIGIN).json()
    assert made["started"] and made["track_uid"]
    with db.connect(tmp_path / "c.sqlite") as conn:
        from src.plugins.curotrack import interface, manga_folder, media_books

        assert interface.comic_chapters(conn, made["track_uid"]) == ["1", "2"]
        edition = db.list_editions(conn, made["track_uid"])[0]["uid"]
        path = media_books.file_for(conn, edition, "cbz")[0]
        with zipfile.ZipFile(path) as z:
            pages = [n for n in z.namelist() if n.endswith(".png")]
        assert len(pages) == 6, "chapter 1 holds both its episodes' pages, four; chapter 2 two"
        assert [c["number"] for c in manga_folder.contents(path)["chapters"]] == ["1", "2"]


def _waiting(run):
    def wrapped(conn, uid, get=None, wait=False):
        return run(conn, uid, get, wait=True)
    return wrapped


def test_a_webtoon_kept_whole_lives_in_tracker_and_feeds_shows_only_new_episodes(client, monkeypatch, tmp_path):  # noqa: F811
    """István 2027-01-02 picked "Tracker is its home": Every episode lists the comic in Tracker, its file grows with each new episode,
    reading starts at the first episode, and Feeds lists only what is new."""
    monkeypatch.setattr(episodes, "PAUSE", 0)
    feed_url = "https://www.webtoons.com/en/challenge/night/rss?title_no=77"

    def rss(last):
        return ("""<?xml version="1.0"?><rss version="2.0"><channel><title>Night</title><link>https://www.webtoons.com/en/canvas/night/list?title_no=77</link>"""
                + "".join(f"<item><title>Episode {n}</title><link>https://www.webtoons.com/en/canvas/night/ep-{n}/viewer?title_no=77&amp;episode_no={n}</link>"
                          f"<guid>https://www.webtoons.com/en/canvas/night/ep-{n}/viewer?title_no=77&amp;episode_no={n}</guid>"
                          f"<pubDate>Sat, {n:02d} Jan 2022 10:00:00 +0000</pubDate></item>" for n in range(last - 1, last + 1)) + "</channel></rss>").encode()

    def viewer(n):
        return ('<div id="_imageList">' + "".join(f'<img class="_images" data-url="https://webtoon-phinf.pstatic.net/{n}/p{k}.jpg" width="800">'
                                                  for k in range(3)) + "</div>").encode()
    api = "https://m.webtoons.com/api/v1/canvas/77/episodes?pageSize=30"
    pages = {f"https://www.webtoons.com/en/canvas/night/ep-{n}/viewer?title_no=77&episode_no={n}": viewer(n) for n in range(1, 6)}
    routes = {feed_url: rss(3), api: _api_page(1, 3, ""), **pages}
    get = fake(routes)
    monkeypatch.setattr(feeds, "http_get", get)
    monkeypatch.setattr(comics, "fetch", lambda url, referer: (200, PNG, "image/png"))
    monkeypatch.setattr(episodes, "fetch_archive", _waiting(episodes.fetch_archive))
    monkeypatch.setattr(episodes, "to_tracker", _waiting(episodes.to_tracker))
    uid = client.post("/curocast/data/add", json={"url": feed_url}, headers=ORIGIN).json()["feed"]["uid"]
    assert client.patch(f"/curocast/data/feeds/{uid}", json={"archive": True}, headers=ORIGIN).json()["archive"]
    with db.connect(tmp_path / "c.sqlite") as conn:
        from src.plugins.curotrack import interface

        source = feeds.get_source(conn, uid)
        assert source["track_uid"], "turning Every episode on lists the comic in Tracker"
        assert "in Tracker" in source["archive_note"]
        assert interface.comic_chapters(conn, source["track_uid"]) == ["1", "2", "3"], "one chapter per episode when no rule gathers them"
        listed = [i["title"] for i in feeds.list_items(conn, source=uid)["items"]]
        assert listed == ["Episode 3", "Episode 2"], "Feeds lists what the feed sends, not the archive"
        assert comics.tracked(conn, source["track_uid"])["next"]["title"] == "Episode 1", "reading starts at the first episode"

        routes[feed_url] = rss(5)
        assert feeds.refresh_source(conn, uid) == 2
        assert interface.comic_chapters(conn, source["track_uid"]) == ["1", "2", "3", "4", "5"], "a new episode joins the comic in Tracker"
        assert [i["title"] for i in feeds.list_items(conn, source=uid)["items"]][:2] == ["Episode 5", "Episode 4"]
