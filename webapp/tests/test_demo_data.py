"""Demo data loads once, is tagged, and leaves with nothing else touched; the first-run guide shows once."""

from __future__ import annotations


from src import db, demo_data
from src.routers import welcome


def test_demo_loads_once_and_removes_only_its_own(tmp_path):
    with db.connect(tmp_path / "c.sqlite") as c:
        db.upsert_notebook_document(c, {"uid": "mine", "title": "Mine", "blocks": [], "document_type": "full",
                                        "note_type": "", "created_at": "2026-10-01T10:00:00+00:00", "updated_at": "2026-10-01T10:00:00+00:00"})
        assert demo_data.load(c) is True
        assert demo_data.load(c) is False
        assert demo_data.loaded(c)
        titles = {d["title"] for d in db.list_notebook_documents(c)}
        assert {"Mine", "Welcome to the demo", "A study note with a source", "Week plan"} <= titles
        assert demo_data.remove(c) is True
        assert {d["title"] for d in db.list_notebook_documents(c)} == {"Mine"}
        assert not demo_data.loaded(c)
        assert demo_data.remove(c) is False


def test_the_guide_shows_on_the_first_visit_to_an_empty_install_only(tmp_path):
    with db.connect(tmp_path / "c.sqlite") as c:
        assert welcome.first_visit(c) is True
        assert welcome.first_visit(c) is False
    with db.connect(tmp_path / "d.sqlite") as c:
        demo_data.load(c)
        assert welcome.first_visit(c) is False


def test_the_install_is_set_up_once_a_space_or_tag_of_the_users_own_exists(tmp_path):
    """István 2027-01-02: Welcome leaves the avatar menu once Curo is set up. The demo's own tag and space do not count, and while the
    demo is loaded the guide stays, so it can be removed from there."""
    from src import tags

    with db.connect(tmp_path / "c.sqlite") as c:
        assert demo_data.set_up(c) is False
        demo_data.load(c)
        assert demo_data.set_up(c) is False
        demo_data.remove(c)
        assert demo_data.set_up(c) is False  # the Demo tag and the space it made stay behind, and still do not count
        tags.add_tag(c, "History", "School")
        assert demo_data.set_up(c) is True
    with db.connect(tmp_path / "d.sqlite") as c:
        c.execute("INSERT INTO label_groups (name, color, created_at) VALUES ('Work', 'gray', datetime('now'))")
        assert demo_data.set_up(c) is True  # a space with no tags yet is enough


def test_every_page_reads_the_demo_mark_with_its_other_settings():
    from src import deps

    assert demo_data.META in deps._PAGE_META_KEYS
