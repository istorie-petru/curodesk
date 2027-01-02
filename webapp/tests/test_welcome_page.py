"""The first-run guide: a window over Home, opened once on an empty install; /welcome typed or followed opens it there too, and the
demo set can be loaded and removed from it."""

from fastapi.testclient import TestClient

from src import db
from src.deps import get_db
from src.main import app


def test_guide_page_and_demo_buttons(tmp_path):
    with db.connect(tmp_path / "c.sqlite") as c:
        app.dependency_overrides[get_db] = lambda: c
        try:
            client = TestClient(app)
            first = client.get("/", headers={"accept": "text/html"}, follow_redirects=False)
            assert first.status_code == 303 and first.headers["location"] == "/?open=/welcome"
            window = client.get("/welcome").text
            assert "Choose what Curodesk shows" in window and 'id="modal-target"' in window and "/settings/plugins/curodemic" not in window
            assert 'action="/settings/plugins/academic"' in window  # the plugins' own switches, as in Settings, Plugins
            # HO-1 (audit 2): rows with switches, not checkbox tiles; no start links or how-to line in the body; not Set up's title
            assert 'id="welcome-academic-switch"' in window and "welcome-tile" not in window and "welcome-start" not in window
            assert "Switch off anything" not in window and "Welcome to Curodesk" not in window
            typed = client.get("/welcome", headers={"sec-fetch-mode": "navigate"}, follow_redirects=False)
            assert typed.status_code == 303 and typed.headers["location"] == "/?open=/welcome"
            assert client.get("/", headers={"accept": "text/html"}, follow_redirects=False).status_code == 200
            client.post("/welcome/demo", follow_redirects=False)
            assert "Remove the demo" in client.get("/welcome").text
            client.post("/welcome/demo/remove", follow_redirects=False)
            assert "Load the demo" in client.get("/welcome").text
        finally:
            app.dependency_overrides.clear()


def test_welcome_leaves_the_avatar_menu_once_the_install_is_set_up(monkeypatch, tmp_path):
    """István 2027-01-02: on a set-up install (a space or tag of the user's own) the avatar menu has no Welcome; /welcome still opens."""
    from src import tags

    monkeypatch.setenv("CC_DB_PATH", str(tmp_path / "c.sqlite"))
    monkeypatch.setenv("CC_SKIP_AUTH", "1")
    from src.main import create_app

    def menu(client) -> str:
        page = client.get("/settings").text
        start = page.index('<cd-menu class="header-profile"')
        return page[start:page.index("</cd-menu>", start)]

    with TestClient(create_app()) as client:
        assert 'href="/welcome"' in menu(client)
        with db.connect(tmp_path / "c.sqlite") as c:
            tags.add_tag(c, "History", "School")
        assert 'href="/welcome"' not in menu(client) and 'href="/settings/backups"' in menu(client)
        assert client.get("/welcome").status_code == 200
