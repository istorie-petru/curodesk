"""Q5 Nothing leaves unasked (QA-6): every outside host the server may contact on its own, and for which job.

Curo contacts an outside host only for a job the user switched on or asked for: a lookup of details, covers, lyrics or a
definition, the Search shelves, or Syncthing's relays when sync is set to reach from anywhere. Each lookup source can be
switched off in its app's settings (media_metadata.SOURCES). Addresses the user gives (a feed, a podcast, a link, a picture
pasted by address, their phone's push service) are contacted because they were asked for, and are not listed here.

tests/test_outside_hosts.py fails when the code names a host that is in neither list below.
"""

from __future__ import annotations

# host: the job it is contacted for
CONTACTED = {
    "openlibrary.org": "Tracker: book details (Open Library)",
    "covers.openlibrary.org": "Tracker: book covers (Open Library)",
    "www.googleapis.com": "Tracker: book details (Google Books)",
    "books.google.com": "Tracker: book covers (Google Books)",
    "api.crossref.org": "Tracker and Scholar: article details from a DOI (Crossref)",
    "www.wikidata.org": "Tracker: details and pictures of authors (Wikidata)",
    "commons.wikimedia.org": "Tracker: pictures of authors (Wikimedia Commons)",
    "upload.wikimedia.org": "Tracker: pictures of authors (Wikimedia Commons)",
    "graphql.anilist.co": "Tracker: anime and manga details and Search shelves (AniList)",
    "s4.anilist.co": "Tracker: anime and manga covers (AniList)",
    "api.mangadex.org": "Tracker: manga chapters of a manga folder (MangaDex)",
    "api.tvmaze.com": "Tracker: series details and Search shelves (TVmaze)",
    "static.tvmaze.com": "Tracker: series covers (TVmaze)",
    "api.themoviedb.org": "Tracker: film details, with the user's own key (TMDB)",
    "image.tmdb.org": "Tracker: film covers (TMDB)",
    "itunes.apple.com": "Tracker and Feeds: film and podcast details (iTunes)",
    ".mzstatic.com": "Tracker and Feeds: covers from iTunes",
    "comicvine.gamespot.com": "Tracker: comic details and covers, with the user's own key (Comic Vine)",
    "store.steampowered.com": "Tracker: game details and Search shelves (Steam)",
    ".steamstatic.com": "Tracker: game covers (Steam)",
    "musicbrainz.org": "Music: song, album and artist details (MusicBrainz)",
    "coverartarchive.org": "Music: album covers (Cover Art Archive)",
    "api.acoustid.org": "Music: naming a song by its sound, with the user's own key (AcoustID)",
    "lrclib.net": "Music: synced lyrics (lrclib)",
    "api.dictionaryapi.dev": "Reader: the meaning of a word",
    "en.wiktionary.org": "Reader: the meaning of a word (Wiktionary)",
    "m.webtoons.com": "Feeds: a Webtoons series' whole episode list, only for a feed whose Details ask for every episode",
    "www.webtoons.com": "Feeds: a Webtoons episode's page for all its pictures, only for a feed whose Details ask for every episode",
    "webtoon-phinf.pstatic.net": "Feeds: the pictures of a Webtoons episode, only for a feed whose Details ask for every episode",
    "relays.syncthing.net": "Sync: Syncthing's relays, only when sync reaches from anywhere",
}

# Named in the code but never contacted by the server: links the user may open, XML names, examples.
NAMED_ONLY = {
    "www.themoviedb.org", "en.wikipedia.org", "www.merriam-webster.com", "dictionary.cambridge.org", "dexonline.ro", "doi.org",
    "github.com",  # the wiki link, and the push contact the browser's push service is told
    "www.youtube.com", "www.reddit.com", "bsky.app",  # a feed address the user gave, written in its feed form
    "opds-spec.org", "www.idpf.org", "purl.org", "www.w3.org", "a9.com",  # XML names
    "art.example.org",  # an example in a comment
}


def job(host: str) -> str:
    """What the host is contacted for, or "" when it is not one of Curo's own."""
    host = host.lower()
    return CONTACTED.get(host) or next((j for h, j in CONTACTED.items() if h.startswith(".") and host.endswith(h)), "")
