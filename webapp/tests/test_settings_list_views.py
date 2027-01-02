"""Settings lists that hold objects: each item's view is its form, and a save from it answers where the item now lives."""

import pytest
from fastapi.testclient import TestClient

from src import modules

FETCH = {"X-Requested-With": "fetch"}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("CC_DB_PATH", str(tmp_path / "t.db"))
    monkeypatch.setenv("CC_SKIP_AUTH", "1")
    monkeypatch.setattr(modules, "is_enabled", lambda key: True)
    from src.main import create_app

    with TestClient(create_app(), base_url="http://localhost", client=("127.0.0.1", 50000)) as c:
        yield c


def _made(client, url, data, view_marker="data-view-form"):
    resp = client.post(url, data=data, headers=FETCH)
    assert resp.status_code in (200, 201), resp.text
    body = resp.json()
    view = client.get(body["view_url"])
    assert view.status_code == 200 and view_marker in view.text
    return body


def test_holiday_is_made_and_saved_from_its_view(client):
    body = _made(client, "/settings/holidays", {"label": "Winter break", "date_from": "2026-12-22", "date_to": "2026-12-31"})
    again = client.post(body["save_url"], data={"label": "Winter", "date_from": "2026-12-22", "date_to": "2027-01-06"}, headers=FETCH)
    assert again.json()["uid"] == body["uid"]
    assert "Winter" in client.get(body["view_url"]).text


def test_time_block_refuses_an_end_before_its_start(client):
    assert client.post("/settings/time-blocks", data={"kind": "sleep", "start_time": "08:00", "end_time": "07:00"}, headers=FETCH).status_code == 400
    _made(client, "/settings/time-blocks", {"kind": "sleep", "start_time": "00:00", "end_time": "07:00", "days": ["Mon"]})


def test_notebook_field_needs_a_display_tag(client):
    assert client.post("/settings/notebook", data={"label": " ", "type": "text"}, headers=FETCH).status_code == 422
    _made(client, "/settings/notebook", {"label": "Mood", "type": "text"})


def test_entry_type_rename_carries_its_key_into_the_form(client):
    first = _made(client, "/settings/notebook/entry-kinds", {"original": "", "name": "Place", "field_new": ["Country"]})
    renamed = _made(client, "/settings/notebook/entry-kinds", {"original": "Place", "name": "Places", "field_new": ["Country"]})
    assert first["form_values"] == {"original": "Place"} and renamed["form_values"] == {"original": "Places"}
    page = client.get("/settings/notebook?view=entry-types").text
    assert "name=Places" in page and "name=Place\"" not in page


def test_a_subject_answers_its_key(client):
    assert _made(client, "/settings/notebook/entry-subjects", {"original": "", "name": "History"})["form_values"] == {"original": "History"}


def test_entry_types_are_deleted_several_at_once_and_the_default_stays(client):
    for name in ("Place", "Person"):
        _made(client, "/settings/notebook/entry-kinds", {"original": "", "name": name})
    page = client.get("/settings/notebook?view=entry-types").text
    assert '<cd-bulk-bar prefix="notebook-list"' in page and 'data-uid="Place"' in page
    answer = client.post("/settings/notebook/entry-kinds/bulk-delete", json={"uids": ["Place", "Person", "Term"]}).json()
    assert answer["count"] == 2 and len(answer["skipped"]) == 1 and answer["skipped"][0].startswith("Term:")
    page = client.get("/settings/notebook?view=entry-types").text
    assert 'data-uid="Place"' not in page and 'data-uid="Term"' in page


def test_subjects_and_fields_are_deleted_several_at_once(client):
    for name in ("History", "Latin"):
        _made(client, "/settings/notebook/entry-subjects", {"original": "", "name": name})
    assert client.post("/settings/notebook/entry-subjects/bulk-delete", json={"uids": ["History", "Latin"]}).json()["count"] == 2
    uid = _made(client, "/settings/notebook", {"label": "Mood", "type": "text"})["uid"]
    assert client.post("/settings/notebook/fields/bulk-delete", json={"uids": [uid]}).json()["count"] == 1
    assert client.post("/settings/notebook/fields/bulk-delete", json={"uids": []}).status_code == 400


def test_semester_asks_before_its_class_end_removes_classes(client, monkeypatch):
    from src.plugins.curodemic import university_plan as up

    body = _made(client, "/settings/academic/semester", {"name": "Autumn", "uid": "", "start_date": "2026-10-01", "end_date": "2027-01-31",
                                                         "class_end_date": "2027-01-20"})
    monkeypatch.setattr(up, "plan_class_end", lambda conn, uid, end: {"removed": 3, "removed_with_text": 1, "added": 0})
    data = {"name": "Autumn", "uid": body["uid"], "start_date": "2026-10-01", "end_date": "2027-01-31", "class_end_date": "2027-01-10"}
    ask = client.post("/settings/academic/semester", data=data, headers=FETCH)
    assert ask.status_code == 409 and ask.json()["confirm_field"] == "confirm_class_end"
    assert client.post("/settings/academic/semester", data={**data, "confirm_class_end": "1"}, headers=FETCH).status_code == 200
