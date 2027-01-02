"""Right click opens a menu only for the thing under the pointer (István 2026-12-22): an event, a task, a file, a track, a
picture, a row. The header, the side bars, a window and its rows, and empty places keep the browser's own menu.

Every place that adds a right-click menu is listed here with what it is for. A new one must be added to ALLOWED on purpose,
after checking that it answers only on its own items. Read statically: no browser.
"""

from __future__ import annotations

import re
from pathlib import Path

from joined_parts import is_part

STATIC = Path(__file__).resolve().parents[2] / "src" / "static"
GENERATED = re.compile(r"(^|/)(bundle_[^/]*\.js|ui/kit\.js|vendor/|editor-bundle/)")

# file -> number of cd.contextMenu(...) calls, each for named items only
ALLOWED = {
    "app.js": 1,  # an event or a task link on a page (calendar, Home): its window's ⋯ menu
    "habit_actions.js": 1,  # a habit row on Habits: Open, its day (done, one more or a relapse), Archive (SM-4)
    "explorer.js": 1,  # a file or folder in the list; the folder's own menu anywhere else on its space (New folder, New file, Upload, Paste)
    "explorer_tables.js": 1,  # a cell, row number or column letter of the table editor (.csv): insert, move, sort, delete rows and columns
    "care/table.js": 1,  # a row of Library care (Sound and Plack)
    "pineart/pineart.js": 6,  # a board card (the Links cards went, MG-11), a version, the picture shown, a picture card, a collection in the sidebar, a row of Settings' Collections and Groups tables
    "sound/sound.js": 1,  # a track card
    "sound/menus.js": 1,  # a song line, a queued song, the playing song, a playlist, album or artist link
    "sound/extras.js": 1,  # a song line
    "plack/plack.js": 3,  # an item ([data-uid]) or a collection link; a set rule in the collection window (Remove this rule); a Library care proposal (Review one by one, Apply, Skip)
    "sound/care.js": 1,  # a Library care proposal (Review one by one, Apply, Skip): no buttons in the body (István 2027-01-02)
    "curocast/curocast.js": 3,  # an article ([data-uid]), a feed line ([data-feed]) or an episode ([data-episode]); a show in the sidebar ([data-show]); a collection in the sidebar ([data-collection])
}


def _sources() -> dict[str, str]:
    out = {}
    for path in STATIC.rglob("*.js"):
        rel = path.relative_to(STATIC).as_posix()
        if not GENERATED.search(rel) and rel != "ui/kit/context.js" and not is_part(rel):
            out[rel] = path.read_text(encoding="utf-8")
    return out


def test_every_right_click_menu_is_listed():
    found = {rel: text.count("cd.contextMenu(") for rel, text in _sources().items() if "cd.contextMenu(" in text}
    assert found == ALLOWED, "a right-click menu was added or removed: list it in ALLOWED with what it is for"


def test_no_page_listens_to_contextmenu_itself():
    own = [rel for rel, text in _sources().items() if re.search(r"""addEventListener\(\s*["']contextmenu|oncontextmenu""", text)]
    assert own == [], "right click goes through cd.contextMenu (ui/kit/context.js), never a listener of its own"


def test_the_kit_stops_at_containers_and_skips_page_menus():
    kit = (STATIC / "ui" / "kit" / "context.js").read_text(encoding="utf-8")
    for container in (".modal-body", "#modal-overlay", "nav", "aside", "[class*=sidebar]", ".settings-field-row", "cd-header-bar", "header", "form", ".vi-rows"):
        assert container in kit, f"a right click inside {container} must not climb to a menu around it"
    for page_menu in (".header-profile", ".vf-add-detail"):
        assert page_menu in kit, f"{page_menu} is a page's menu, never a row's"
