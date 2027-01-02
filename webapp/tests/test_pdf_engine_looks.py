"""Settings > TeX engine rebuilt around your defaults and looks (István 2027-01-02): Start, Looks, My details, Builds. A look of
yours is one of Texign's own with your colours, font and spacing; a kind can start as it; a document picks it from its Look tiles."""

from src import db
from src.plugins.documents.texign import designer, settings_view, themes
from tests.test_documents_designer import docs  # noqa: F401
from tests.test_notebook_export import client  # noqa: F401


def _conn(client):
    return db.connect(client.app.state.settings.db_path)


def test_a_copy_of_ceremony_starts_with_its_paper_colours_and_keeps_its_look(docs):
    made = docs.post("/documents/looks/new", data={"name": "Diploma", "style": "ceremony"}, follow_redirects=False)
    assert made.headers["location"] == "/settings/pdf-engine/looks?look=diploma#look"
    with _conn(docs) as conn:
        assert themes.palette(conn, "diploma") == {k: v.lower() for k, v in designer.FACES["ceremony"]["print"].items()}
        assert themes.look_of(conn, "diploma") == {"style": "ceremony", "font": "texign", "density": ""}
    again = docs.post("/documents/looks/new", data={"name": "diploma", "style": "ceremony"}, headers={"X-Requested-With": "fetch"})
    assert again.status_code == 422
    assert docs.post("/documents/looks/new", data={"name": "academic"}, headers={"X-Requested-With": "fetch"}).status_code == 422  # a built-in's name
    for row in ({"font": "garamond"}, {"density": "loose"}, {"style": "academic"}):
        assert docs.post("/documents/themes/diploma/look", data=row, follow_redirects=False).status_code == 303
    assert docs.post("/documents/themes/diploma/look", data={"font": "comic"}, headers={"X-Requested-With": "fetch"}).status_code == 422
    assert docs.post("/documents/themes/diploma", data={"accent": "#1e3a8a"}, follow_redirects=False).status_code == 303
    with _conn(docs) as conn:
        assert themes.look_of(conn, "diploma") == {"style": "academic", "font": "garamond", "density": "loose"}
        assert themes.palette(conn, "diploma")["accent"] == "#1e3a8a" and set(themes.palette(conn, "diploma")) == set(themes.TOKENS)
        mine = designer.my_looks(conn)
    assert mine == [{"uid": "diploma", "name": "diploma", "style": "academic", "font": "garamond", "density": "loose", "accent": "#1e3a8a"}]
    page = docs.get("/settings/pdf-engine/looks?look=diploma").text
    assert "diploma · yours" in page and "#1e3a8a" in page and 'action="/documents/themes/diploma/look"' in page
    assert docs.get("/documents/doc/choices").json()["my_looks"][0]["uid"] == "diploma"


def test_an_older_theme_is_a_look_based_on_texign(docs):
    with _conn(docs) as conn:
        themes.save(conn, "seminar", {"accent": "#284b8c"})
        assert themes.look_of(conn, "seminar") == {"style": "texign", "font": "texign", "density": ""}
        themes.save(conn, "seminar", {"ink": "#111111"})  # changing a colour keeps what the look was made from
        themes.set_look(conn, "seminar", {"font": "inter"}, {"style": ["texign"], "font": ["inter"], "density": [""]})
        themes.save(conn, "seminar", {"accent": "#284b8d"})
        assert themes.look_of(conn, "seminar")["font"] == "inter"


def test_a_kind_starts_as_a_look_of_yours_with_its_colours_font_and_spacing(docs):
    with _conn(docs) as conn:
        themes.save(conn, "liceu", {"accent": "#8a2433"}, look={"style": "classroom", "font": "inter", "density": "loose"})
    assert docs.post("/settings/pdf-engine/kind", data={"kind": "worksheet", "look": "liceu"}, follow_redirects=False).headers["location"] == "/settings/pdf-engine?kind=worksheet"
    assert docs.post("/settings/pdf-engine/kind", data={"kind": "worksheet", "face": "screen"}, follow_redirects=False).status_code == 303
    with _conn(docs) as conn:
        doc = designer.blank(conn, "Test", "blank", "worksheet")
        assert doc["design"]["theme"] == "liceu"
        assert (doc["look"]["style"], doc["look"]["font"], doc["look"]["density"], doc["look"]["face"]) == ("classroom", "inter", "loose", "screen")
        assert designer.blank(conn, "Other", "blank", "article")["design"]["theme"] == "texign"  # other kinds keep the colours of Settings
        kinds = {k["key"]: k for k in settings_view.start(conn, "worksheet")["kinds"]}
        assert kinds["worksheet"]["look"] == "liceu" and kinds["worksheet"]["sub"].startswith("liceu")
    page = docs.get("/settings/pdf-engine?kind=worksheet").text
    assert "Worksheet starts as" in page and "Back to Texign" in page
    assert "error=" in docs.post("/settings/pdf-engine/kind", data={"kind": "worksheet", "look": "nowhere"}, follow_redirects=False).headers["location"]
    docs.post("/settings/pdf-engine/kind", data={"kind": "worksheet", "reset": "1"}, follow_redirects=False)
    with _conn(docs) as conn:
        assert designer.kind_colours(conn, "worksheet") == ""
        assert designer.blank(conn, "Again", "blank", "worksheet")["look"]["style"] == "classroom"


def test_on_paper_your_colours_win_over_the_look_s_own(docs):
    with _conn(docs) as conn:
        themes.save(conn, "rosu", {"accent": "#1e3a8a"}, look={"style": "bold"})
        doc = designer.blank(conn, "Poster", "blank", "article")
        doc["look"]["style"], doc["design"]["theme"] = "bold", "rosu"
        tex, _ = designer.latex(conn, designer.normalize(conn, doc))
        assert r"\definecolor{accent}{HTML}{1E3A8A}" in tex and "D7263D" not in tex  # Bold's own red stays out
        doc["design"]["theme"] = "texign"
        tex, _ = designer.latex(conn, designer.normalize(conn, doc))
        assert "D7263D" in tex  # Bold with Texign's colours prints in Bold's own
        doc["look"]["face"], doc["design"]["theme"] = "screen", "rosu"
        assert designer.face_over(designer.normalize(conn, doc), themes.palette(conn, "rosu"))["paper"] == "#111111"  # a screen keeps its page


def test_my_details_are_one_page_and_builds_show_tex_live_first(docs):
    page = docs.get("/settings/pdf-engine/details").text
    assert page.index("You") < page.index("On covers and last pages") < page.index("Pictures")
    assert 'name="department"' in page and 'id="doc-front-author"' not in page  # a detail shows once
    builds = docs.get("/settings/pdf-engine/builds").text
    assert builds.index("TeX Live") < builds.index("Documents and notes")
