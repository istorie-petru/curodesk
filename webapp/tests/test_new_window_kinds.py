"""UP-1 (István 2026-12-31): + opens a window at once, never a menu; the kinds it makes are tabs along the top of that window
(_kind_tabs.html), each swapping in its sibling's own New window."""

import re

import pytest


@pytest.fixture()
def app_client(monkeypatch, tmp_path):
    from fastapi.testclient import TestClient

    from src import main
    for name, value in {"CC_DB_PATH": str(tmp_path / "c.sqlite"), "CC_BACKUP_DIR": str(tmp_path / "bk"), "CC_SKIP_AUTH": "1",
                        "CC_FILES_DIR": str(tmp_path / "files"), "CC_MODULES": "finance"}.items():
        monkeypatch.setenv(name, value)
    with TestClient(main.create_app()) as c:
        yield c


def _tabs(html: str) -> list[tuple[str, bool]]:
    block = re.search(r'<div class="qa-kinds kind-tabs".*?</div>', html, re.S)
    assert block, "no kind tabs"
    return [(href, "is-active" in cls) for cls, href in re.findall(r'<a class="(qa-kind[^"]*)" href="([^"]+)" data-modal data-modal-swap', block.group(0))]


def test_money_plus_opens_its_window_with_three_kinds(app_client):
    page = app_client.get("/finance/transactions").text
    head = page[page.index("<cd-header-bar"):page.index("</cd-header-bar>")]
    assert '<cd-menu slot="add"' not in head and 'href="/finance/transactions/new"' in head
    tabs = _tabs(app_client.get("/finance/transactions/new").text)
    assert [h for h, _ in tabs] == ["/finance/transactions/new", "/finance/transactions/new?type=transfer", "/finance/limits/new"]
    assert [on for _, on in tabs] == [True, False, False]
    assert [on for _, on in _tabs(app_client.get("/finance/transactions/new?type=transfer").text)] == [False, True, False]
    assert [on for _, on in _tabs(app_client.get("/finance/limits/new").text)] == [False, False, True]


def test_habits_plus_opens_new_habit_at_once(app_client):
    page = app_client.get("/habits").text
    head = page[page.index("<cd-header-bar"):page.index("</cd-header-bar>")]
    assert '<cd-menu slot="add"' not in head and 'href="/habits/new"' in head


def test_explorer_plus_opens_the_folder_window_with_its_kinds(app_client):
    """A file folder's + opens New folder; Note, File and Upload are its tabs, and the File window picks the kind or template."""
    page = app_client.get("/explorer?folder=files:Collections/Notes").text
    head = page[page.index("<cd-header-bar"):page.index("</cd-header-bar>")]
    assert '<cd-menu slot="add"' not in head and 'href="/explorer/files/new-folder?path=Collections%2FNotes"' in head
    tabs = _tabs(app_client.get("/explorer/files/new-folder?path=Collections/Notes").text)
    assert [h.split("?")[0] for h, _ in tabs] == ["/explorer/files/new-folder", "/notebook/new", "/explorer/files/new", "/explorer/files/upload"]
    assert [on for _, on in tabs] == [True, False, False, False]
    assert [on for _, on in _tabs(app_client.get("/notebook/new?folder=Collections/Notes").text)] == [False, True, False, False]
    assert [on for _, on in _tabs(app_client.get("/explorer/files/upload?path=Collections/Notes").text)] == [False, False, False, True]
    file_window = app_client.get("/explorer/files/new?path=Collections/Notes&kind=csv").text
    assert [on for _, on in _tabs(file_window)] == [False, False, True, False]
    picks = re.findall(r'<cd-option value="[^"]+"[^>]*>', file_window.replace("&amp;", "&"))
    assert len(picks) >= 2 and [re.search(r'value="([^"]+)"', t).group(1) for t in picks if " checked" in t] == ["/explorer/files/new?path=Collections%2FNotes&kind=csv"]
    assert "kind-tabs" not in app_client.get("/notebook/new").text  # the Notebook's own New note stays one window



CHOOSE = r"""
const fs = require("fs");
const made = [];
const h = (tag, props, ...kids) => ({ tag, props: props || {}, kids });
const cd = (name, attrs) => ({ make: () => { const box = { name, attrs, input: { ccFiles: null, focus() {} } }; made.push(box); return box; } });
Object.assign(cd, { h, icon: (n) => n, tr: (s) => s, id: (s) => s, define() {}, Element: class {}, chooseFiles: async () => [] });
const opened = [];
cd.window = (o) => { const w = { o, closed: null, close(force) { this.closed = force; } }; opened.push(w); return w; };
const window = { fetch: {} }, document = {}, requestAnimationFrame = (f) => f();
new Function("cd", "window", "document", "requestAnimationFrame", fs.readFileSync(process.argv[2], "utf8"))(cd, window, document, requestAnimationFrame);
const got = [];
const kinds = [{ label: "Upload", active: true }, { label: "Without a file" }];
cd.window.choose({ title: "Add to Tracker", label: "Drop", accept: ".epub", folders: true, kinds, swapped: true, onFiles: (f, left) => got.push([f, left]) });
const w = opened[0], box = made[0];
const out = { kind: w.o.kind, tabs: w.o.kinds.length, swapped: w.o.swapped, body: w.o.body.filter(Boolean).length, folderInFooter: w.o.footer.filter(Boolean).some((b) => b.props && /upload-folder/.test(b.props.class || "")), large: box.attrs.large };
box.onFiles([], 0);
out.openAfterNothing = w.closed === null;
box.onFiles([{ name: "a.epub" }, { name: "b.epub" }], 1);
out.closed = w.closed; out.sent = got.map(([f, left]) => [f.map((x) => x.name), left]);
console.log(JSON.stringify(out));
"""


def test_the_upload_tab_closes_its_window_and_sends_the_chosen_files(tmp_path):
    """cd.window.choose (ui/kit/upload.js), the Upload tab of Tracker's and Music's + windows: a drop zone as its only body (no buttons in the body, István 2027-01-02) and Choose a folder in the footer;
    choosing files closes the window and hands them on to be sent in the background. Drawn in node with stand-ins for the browser."""
    import json
    import shutil
    import subprocess
    from pathlib import Path

    node = shutil.which("node")
    if not node:
        pytest.skip("node is not installed")
    script = tmp_path / "harness.js"
    script.write_text(CHOOSE)
    upload = Path(__file__).resolve().parents[1] / "src" / "static" / "ui" / "kit" / "upload.js"
    done = subprocess.run([node, str(script), str(upload)], capture_output=True, text=True, timeout=30)
    assert done.returncode == 0, done.stderr
    got = json.loads(done.stdout)
    assert got["kind"] == "upload" and got["tabs"] == 2 and got["swapped"] is True and got["body"] == 1 and got["folderInFooter"] is True and got["large"] is True
    assert got["openAfterNothing"] is True
    assert got["closed"] is True and got["sent"] == [[["a.epub", "b.epub"], 1]]



def test_every_right_sidebar_has_its_button_in_the_header_bar(app_client):
    """István 2027-01-02: "All right sides / sidebars should have a button in the header to easily change their view state". Every page
    with a right sidebar carries the one shared button (_rsb_button.html) in the bar, never folded into Filters (data-header-fold) or a
    menu; this reverses FR-3's fold for that button."""
    for page, key in (("/notebook", "notebook"), ("/notebook/documents", "notebook"), ("/calendar/week", "calendar"),
                      ("/calendar/plan", "calendar"), ("/calendar/fourweek", "calendar"),
                      ("/explorer?folder=files:Collections/Notes", "explorer")):
        toggles = re.findall(r'<button[^>]*data-rsb-toggle[^>]*>', app_client.get(page).text)
        assert toggles, page
        assert all("header-rsb-btn" in b and "data-header-fold" not in b and f'data-rsb-toggle="{key}"' in b for b in toggles), page
    explorer = app_client.get("/explorer?folder=files:Collections/Notes").text
    menu = re.search(r'id="explorer-view-panel".*?<div class="explorer-view-row"><span class="explorer-view-label">Size', explorer, re.S)
    assert menu and "data-rsb-toggle" not in menu.group(0)
