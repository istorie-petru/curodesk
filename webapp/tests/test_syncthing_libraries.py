"""Settings, Libraries: Curodav's own Syncthing, pairing the user's computer and two-way folders where Curodav reads them."""

import pytest
from fastapi.testclient import TestClient

from src import db, main
from src.plugins.curotrack import media_books
from src.plugins.curosound import music, scan_job
from src import syncthing_service as st


class FakeSyncthing:
    """Answers the few REST calls Curodav makes, like a Syncthing with one computer waiting and one folder offered."""
    def __init__(self):
        self.devices, self.folders, self.calls = [{"deviceID": "SERVER"}], [], []
        self.sequence = 5

    def __call__(self, conn, method, path, body=None):
        self.calls.append((method, path, body))
        if path == "/rest/system/status":
            return {"myID": "SERVER"}
        if path == "/rest/system/connections":
            return {"connections": {"PC": {"connected": True}}}
        if path == "/rest/config/devices" and method == "GET":
            return self.devices
        if path.startswith("/rest/config/devices/") and method == "PUT":
            self.devices.append(body)
            return None
        if path == "/rest/cluster/pending/devices":
            return {} if any(d["deviceID"] == "PC" for d in self.devices) else {"PC": {"name": "laptop", "address": "10.0.0.2:22000"}}
        if path == "/rest/cluster/pending/folders":
            return {} if self.folders else {"pc-music": {"offeredBy": {"PC": {"label": "My Music"}}}}
        if path == "/rest/config/folders" and method == "GET":
            return self.folders
        if path.startswith("/rest/config/folders/") and method == "PUT":
            self.folders.append(body)
            return None
        if path.startswith("/rest/config/folders/") and method in ("GET", "PATCH"):
            from urllib.parse import unquote

            folder = next((f for f in self.folders if f["id"] == unquote(path.rsplit("/", 1)[1])), None)
            if folder is not None and method == "PATCH":
                folder.update(body)
            return folder
        if path.startswith("/rest/db/status"):
            return {"state": "idle", "globalBytes": 10, "needBytes": 0, "localFiles": 1, "sequence": self.sequence}
        return None


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("CC_DB_PATH", str(tmp_path / "c.sqlite"))
    monkeypatch.setenv("CC_BACKUP_DIR", str(tmp_path / "bk"))
    monkeypatch.setenv("CC_SKIP_AUTH", "1")
    monkeypatch.setenv("CC_MODULES", "notebook,library,pineart")
    monkeypatch.delenv("CC_MUSIC_DIR", raising=False)
    fake = FakeSyncthing()
    monkeypatch.setattr(st, "_call", fake)
    monkeypatch.setattr(st, "binary", lambda: "syncthing")  # the page needs it installed; nothing is run
    monkeypatch.setattr(st, "running", lambda conn=None: True)
    with TestClient(main.create_app()) as c:
        c.fake = fake
        yield c


def test_pairing_and_a_receive_only_music_folder_where_curodav_reads_it(client, tmp_path, monkeypatch):
    page = client.get("/settings/libraries/sync").text
    # Computers pair through Secretary (István 2027-01-02): no server device ID to copy, no Accept step in the window.
    assert "SERVER" not in page and "Accept" not in page and "Secretary" in page and "Get a code" in page
    client.post("/settings/libraries/device", data={"device": "PC", "name": "laptop"})
    page = client.get("/settings/libraries/sync").text
    assert "laptop" in page and "Connected now" in page and "Paired by hand" in page and "My Music" in page
    client.post("/settings/libraries/folder", data={"folder": "pc-music", "device": "PC", "kind": "music"})
    folder = client.fake.folders[0]
    assert folder["versioning"]["type"] == "trashcan" and folder["type"] == "sendreceive" and folder["path"] == str(tmp_path / "plugins" / "curosound" / "files") and folder["devices"] == [{"deviceID": "PC"}]
    assert music.folder() == (tmp_path / "plugins" / "curosound" / "files").resolve()

    scans = []
    monkeypatch.setattr(scan_job, "start", lambda conn: scans.append("music") or True)  # Music's own scan (MG-10)
    with db.connect(tmp_path / "c.sqlite") as conn:
        assert st.after_sync(conn, str(tmp_path / "c.sqlite")) == ["pc-music"]
        assert st.after_sync(conn, str(tmp_path / "c.sqlite")) == []  # nothing new since the last rescan
        client.fake.sequence = 6
        assert st.after_sync(conn, str(tmp_path / "c.sqlite")) == ["pc-music"]
    assert scans == ["music", "music"]


def test_a_calibre_folder_becomes_the_library_when_none_is_set(client, tmp_path):
    client.post("/settings/libraries/device", data={"device": "PC", "name": "laptop"})
    client.post("/settings/libraries/folder", data={"folder": "pc-music", "device": "PC", "kind": "calibre"})
    with db.connect(tmp_path / "c.sqlite") as conn:
        assert media_books.library_path(conn) == tmp_path / "plugins" / "curoread" / "files"  # MG-6: the books are Curoread's
        assert media_books.library(conn) is None  # nothing is made there before the user's database arrives
    refused = client.post("/settings/libraries/folder", data={"folder": "other", "device": "PC", "kind": "calibre"}, follow_redirects=False)
    assert "error" in refused.headers["location"]


def test_the_page_says_when_syncthing_is_missing(client, monkeypatch):
    monkeypatch.setattr(st, "binary", lambda: None)
    monkeypatch.setattr(st, "running", lambda conn=None: False)
    assert "The sync engine is not installed on the server" in client.get("/settings/libraries/sync").text
    assert "error" in client.post("/settings/libraries/syncthing", data={"on": "1"}, follow_redirects=False).headers["location"]


@pytest.mark.parametrize("help_text, expected", [
    ("--no-port-probing   Don't try to find free ports", ["--no-port-probing"]),
    ("--skip-port-probing   Don't try to find free ports", ["--skip-port-probing"]),
    ("--no-default-folder   Don't create a default folder", []),
])
def test_setup_only_passes_a_port_probing_flag_this_syncthing_knows(monkeypatch, help_text, expected):
    monkeypatch.setattr(st.subprocess, "run", lambda *a, **k: st.subprocess.CompletedProcess(a, 0, help_text.encode(), b""))
    assert st._no_probing("syncthing") == expected


def test_a_shared_folder_becomes_a_volume_in_the_explorer_and_is_managed_from_settings(client, tmp_path, monkeypatch):
    fake = client.fake
    fake.devices.append({"deviceID": "PC", "name": "laptop"})
    fake.devices.append({"deviceID": "TAB", "name": "tablet"})
    pending = {"pc-docs": {"offeredBy": {"PC": {"label": "Documents"}}}}
    original = FakeSyncthing.__call__

    def call(self, conn, method, path, body=None):
        if path == "/rest/cluster/pending/folders":
            return pending
        if method == "PATCH" and path.startswith("/rest/config/folders/"):
            folder = next(f for f in self.folders if f["id"] == path.rsplit("/", 1)[1])
            folder.update(body)
            return None
        if method == "PATCH" and path.startswith("/rest/config/devices/"):
            device = next(d for d in self.devices if d["deviceID"] == path.rsplit("/", 1)[1])
            device.update(body)
            return None
        if method == "DELETE" and path.startswith("/rest/config/folders/"):
            self.folders[:] = [f for f in self.folders if f["id"] != path.rsplit("/", 1)[1]]
            return None
        return original(self, conn, method, path, body)

    monkeypatch.setattr(FakeSyncthing, "__call__", call)
    page = client.get("/settings/libraries/sync").text
    assert "Documents" in page and "New volume" in page and "Offered by laptop" in page
    assert 'value="Documents"' in client.get("/settings/libraries/volume", params={"folder": "pc-docs", "device": "PC"}).text
    client.post("/settings/libraries/volume", data={"folder": "pc-docs", "device": "PC", "name": "Laptop documents"})
    folder = fake.folders[0]
    assert folder["type"] == "sendreceive" and folder["path"] == str(tmp_path / "libraries" / "Volumes" / "pc-docs")
    (tmp_path / "libraries" / "Volumes" / "pc-docs" / "thesis.txt").write_text("draft")
    pending.clear()
    with db.connect(tmp_path / "c.sqlite") as conn:
        from src import files_tree
        files_tree.sync(conn)
    root = client.get("/explorer?folder=files").text
    assert "folder=files%3AVolumes%2FLaptop+documents" in root and ('"name": "β Laptop documents"' in root or '\\u03b2 Laptop documents' in root)  # a volume of its own at the root, after α
    inside = client.get("/explorer", params={"folder": "files:Volumes/Laptop documents"}).text
    assert "thesis.txt" in inside and "Upload files" in inside
    assert client.post("/explorer/files/new-folder", data={"path": "Volumes/Laptop documents", "name": "Drafts"}, follow_redirects=False).status_code == 303
    assert (tmp_path / "libraries" / "Volumes" / "pc-docs" / "Drafts").is_dir()
    assert client.post("/explorer/delete", json={"items": [{"type": "file", "uid": "Volumes/Laptop documents"}]}).json()["deleted"] == 0  # the volume itself stays

    page = client.get("/settings/libraries/sync").text
    assert "Laptop documents" in page and "Share with tablet" in page and "Both ways" in page
    client.post("/settings/libraries/volume", data={"folder": "pc-docs", "action": "rename", "name": "Thesis"})
    client.post("/settings/libraries/volume", data={"folder": "pc-docs", "action": "receive"})
    client.post("/settings/libraries/volume", data={"folder": "pc-docs", "device": "TAB", "action": "share"})
    assert folder["label"] == "Laptop documents" and folder["type"] == "receiveonly" and {"deviceID": "TAB"} in folder["devices"]  # the device keeps its name
    with db.connect(tmp_path / "c.sqlite") as conn:
        assert st.volumes(conn) == {"pc-docs": {"name": "Thesis"}}
        files_tree.sync(conn)
        assert (files_tree.root_for(conn) / "Volumes" / "Thesis" / "thesis.txt").is_file()
    stopped = client.post("/settings/libraries/volume", data={"folder": "pc-docs", "action": "stop"}, follow_redirects=False)
    assert "Collections/Notes/Thesis" in stopped.headers["location"].replace("%2F", "/")
    with db.connect(tmp_path / "c.sqlite") as conn:
        files_tree.sync(conn)
        root_dir = files_tree.root_for(conn)
        assert (root_dir / "Collections" / "Notes" / "Thesis" / "thesis.txt").read_text() == "draft" and not (root_dir / "Volumes").exists()
    assert fake.folders == []


def test_an_offer_can_be_ignored(client, monkeypatch):
    client.fake.devices.append({"deviceID": "PC", "name": "laptop"})
    client.post("/settings/libraries/volume", data={"folder": "pc-music", "device": "PC", "name": "My Music", "action": "ignore"})
    patch = next(c for c in client.fake.calls if c[0] == "PATCH" and c[1] == "/rest/config/devices/PC")
    assert patch[2]["ignoredFolders"][0]["id"] == "pc-music"


def test_the_api_key_never_shows_on_the_command_line(tmp_path, monkeypatch):
    """István 2026-12-27: `ps` in the container showed Syncthing's API key to every user; it goes in the environment now."""
    import subprocess

    seen = {}

    class FakeProcess:
        def poll(self):
            return None

    def fake_popen(args, **kw):
        seen["args"], seen["env"] = args, kw.get("env") or {}
        return FakeProcess()

    (tmp_path / "syncthing").mkdir()
    (tmp_path / "syncthing" / "config.xml").write_text("<configuration/>")
    monkeypatch.setattr(st, "binary", lambda: "/usr/bin/syncthing")
    monkeypatch.setattr(st, "_process", None)
    monkeypatch.setattr(st, "running", lambda conn=None: False)
    monkeypatch.setattr(st, "_call", lambda *a, **k: [])
    monkeypatch.setattr(subprocess, "Popen", fake_popen)
    with db.connect(tmp_path / "c.sqlite") as conn:
        st.start(conn, tmp_path / "c.sqlite")
        key = st._key(conn)
    assert not any(key in a for a in seen["args"]) and not any("apikey" in a for a in seen["args"])
    assert seen["env"]["STGUIAPIKEY"] == key and "PATH" in seen["env"]


def test_alpha_and_volumes_pass_no_songs_or_films_also_those_shared_before(client, tmp_path):
    """D33: α and the volumes sync both ways and hold plain files; Music, Books and Films go one way by rsync. A new volume gets
    the patterns at once; at start the old ones get them added to their own; Music keeps none."""
    from src import db

    ignores = {}
    real = client.fake

    def fake(conn, method, path, body=None):
        if path.startswith("/rest/db/ignores"):
            folder = path.split("folder=", 1)[1]
            if method == "POST":
                ignores[folder] = body["ignore"]
            return {"ignore": ignores.get(folder, [])}
        return real(conn, method, path, body)

    st._call = fake
    with db.connect(tmp_path / "c.sqlite") as conn:
        st.accept_volume(conn, tmp_path / "c.sqlite", "pc-vol", "PC", "Papers")
        assert {"(?i)*.mp3", "(?i)*.mp4", "(?i)*.flac", "(?i)*.mkv"} <= set(ignores["pc-vol"]) and "(?d)*.tmp" in ignores["pc-vol"]
        real.folders.append({"id": "old-vol", "path": str(tmp_path / "libraries" / "Volumes" / "old-vol"), "label": "Old"})
        real.folders.append({"id": "music", "path": str(tmp_path / "plugins" / "curosound" / "files"), "label": "Music"})
        shared = st.volumes(conn)
        shared["old-vol"] = {"name": "Old"}
        st._save_volumes(conn, shared)
        ignores["old-vol"] = ["mine/*.bak"]
        st._plain_folders(conn)
        assert ignores["old-vol"][0] == "mine/*.bak" and "(?i)*.mp4" in ignores["old-vol"] and "music" not in ignores
        before = len(ignores["old-vol"])
        st._plain_folders(conn)
        assert len(ignores["old-vol"]) == before  # once is enough


def test_the_sync_engine_settings_save_and_reach_the_engine(client, tmp_path):
    """Settings > Connections > Sync engine settings (István 2026-12-27): each choice is kept and laid on the engine at once."""
    page = client.get("/settings/connections").text
    assert "Sync engine settings" in page and "Who can reach the server" in page and "Syncthing" not in page.split("<main", 1)[1]
    client.post("/settings/libraries/sync-engine", data={"key": "reach", "value": "home"}, headers={"Origin": "http://testserver"})
    client.post("/settings/libraries/sync-engine", data={"key": "upload", "value": "5120"}, headers={"Origin": "http://testserver"})
    options = [b for m, p, b in client.fake.calls if p == "/rest/config/options"][-1]
    assert options["globalAnnounceEnabled"] is False and options["relaysEnabled"] is False and options["maxSendKbps"] == 5120
    assert not any("relays" in a for a in options["listenAddresses"])
    from src import sync_engine
    with db.connect(tmp_path / "c.sqlite") as conn:
        assert sync_engine.prefs(conn) == {**sync_engine.DEFAULTS, "reach": "home", "upload": "5120"}
    assert "error=" in client.post("/settings/libraries/sync-engine", data={"key": "reach", "value": "moon"}, headers={"Origin": "http://testserver"}, follow_redirects=False).headers["location"]
    client.post("/settings/libraries/sync-engine/do", data={"action": "scan"}, headers={"Origin": "http://testserver"})
    assert ("POST", "/rest/db/scan", None) in client.fake.calls
