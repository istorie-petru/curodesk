"""The settings pages of the PDF engine (Documents) and of Feeds (Settings > Core); Captures moved to Settings > Web apps. The values come from
settings_apps.py; the choices of a new document are saved by texign.settings, the ones of a new feed by feeds.new_defaults."""

from __future__ import annotations

from urllib.parse import quote

from fastapi import APIRouter, Depends, Form, HTTPException, Request, UploadFile
from fastapi.responses import RedirectResponse, Response

from ..plugins.curocast import feeds
from ..deps import get_db, templates
from ..plugins.documents.texign import page as texign_page, settings as texign_settings

PDF = "/settings/pdf-engine"
pdf_router = APIRouter(prefix=PDF, tags=["settings"])  # the page and its builds: open while Documents is on
documents_router = APIRouter(prefix=PDF, tags=["settings"])  # what only Texign saves
moved_router = APIRouter(tags=["settings"])  # the old Settings > Documents addresses
feeds_router = APIRouter(prefix="/settings/feeds", tags=["settings"])

_CRUMBS = [{"url": "/settings", "name": "Settings"}]


def _page(request: Request, template: str, tab: str, title: str, **values):
    return templates.TemplateResponse(template, {"request": request, "active_tab": tab, "crumbs": _CRUMBS, "title": title, **values})


def _back(url: str, note: str = "", error: str = "") -> RedirectResponse:
    query = f"?error={quote(error)}" if error else (f"?note={quote(note)}" if note else "")
    return RedirectResponse(url + query, status_code=303)


def _engine_on() -> None:
    from .. import modules

    if not modules.is_enabled("texign"):
        raise HTTPException(404, "Not found")


@pdf_router.get("")
def pdf_engine_page(request: Request, kind: str = "", conn=Depends(get_db)):
    """Settings > TeX engine, its Start view (István 2027-01-02): what each kind of new document starts as, your templates and
    what a note made into a PDF takes. Looks and My details are served by the plugin (texign/page.py)."""
    _engine_on()
    return texign_page.settings_page(request, conn, "start", kind=kind)


@pdf_router.get("/builds")
def pdf_builds_page(request: Request, conn=Depends(get_db)):
    """TeX Live, then every PDF printed, newest first, with what went wrong, and the saved recipes."""
    _engine_on()
    return texign_page.settings_page(request, conn, "builds")


@documents_router.get("/documents")
def pdf_documents_page():
    return RedirectResponse(PDF + "#new", status_code=303)  # Documents became Start (2027-01-02)


MOVED = {"themes": "/looks", "cover": "/details", "recipes": "/builds#recipes", "builds": "/builds"}


@moved_router.get("/settings/documents")
def moved_page(request: Request):
    return RedirectResponse(PDF, status_code=303)


@moved_router.get("/settings/documents/{view}")
def moved_view(view: str):
    return RedirectResponse(PDF + MOVED.get(view, ""), status_code=303)


@documents_router.post("/documents")
async def save_documents(request: Request, conn=Depends(get_db)):
    form = await request.form()
    try:
        texign_settings.update(conn, {k: str(form.get(k)) for k in texign_settings.DEFAULTS if form.get(k)})
    except ValueError as exc:
        return _back(PDF, error=str(exc))
    return _back(PDF)


@documents_router.post("/kind")
async def save_kind_default(request: Request, conn=Depends(get_db)):
    """What a kind starts as (Settings > TeX engine > Start): its look (Texign's own or one of yours), spacing, paper or screen and
    font, one row at a time; or back to Texign's own for it."""
    from ..plugins.documents.texign import designer

    form = await request.form()
    kind = str(form.get("kind") or "")
    if kind not in designer.NEW_KINDS:
        return _back(PDF, error="Unknown kind")
    back = f"{PDF}?kind={kind}"
    if form.get("reset"):
        designer.reset_default_look(conn, kind)
        return _back(back)
    look_key = str(form.get("look") or form.get("style") or "")
    if look_key:
        try:
            designer.start_kind_as(conn, kind, look_key)
        except designer.DocumentError as exc:
            return _back(back, error=str(exc))
    look = designer.kind_default(conn, kind)
    density, face, font = str(form.get("density") or ""), str(form.get("face") or ""), str(form.get("font") or "")
    if density in designer.DENSITY:
        look["density"] = density
    if face in designer.LOOK_CHOICES["face"]:
        look["face"] = face
    if font in designer.FONTS:
        look["font"] = font
    if density or face or font:
        designer.save_default_look(conn, look, kind)
    return _back(back)


FEEDS_SETTINGS = "/settings/web-apps/curocast"  # Feeds' settings sit in Curocast's


@feeds_router.get("")
def feeds_page():
    return RedirectResponse(FEEDS_SETTINGS + "#feeds", status_code=301)


@feeds_router.post("/new")
def save_feed_defaults(keep_limit: str = Form(""), importance: str = Form(""), conn=Depends(get_db)):
    fields: dict = {}
    if keep_limit:
        fields["keep_limit"] = int(keep_limit) if keep_limit.isdigit() else keep_limit
    if importance:
        fields["importance"] = importance
    try:
        feeds.set_new_defaults(conn, fields)
    except feeds.FeedsError as exc:
        return _back(FEEDS_SETTINGS, error=str(exc))
    return _back(FEEDS_SETTINGS)


@feeds_router.get("/import")
def import_window(request: Request):
    return templates.TemplateResponse("settings_feeds_import_modal.html", {"request": request, "active_tab": "settings_web_apps"})


@feeds_router.post("/import")
async def import_opml(file: UploadFile, conn=Depends(get_db)):
    data = await file.read()
    if not data:
        return _back(FEEDS_SETTINGS, error="Choose an OPML file first")
    try:
        done = feeds.import_opml(conn, data)
    except feeds.FeedsError as exc:
        return _back(FEEDS_SETTINGS, error=str(exc))
    skipped = len(done["skipped"])
    note = f"{done['added']} feed{'s' if done['added'] != 1 else ''} added" + (f", {skipped} skipped" if skipped else "")
    return _back(FEEDS_SETTINGS, note=note)


@feeds_router.get("/export.opml")
def export_opml(conn=Depends(get_db)):
    return Response(feeds.export_opml(conn), media_type="text/x-opml", headers={"Content-Disposition": 'attachment; filename="curo-feeds.opml"'})
