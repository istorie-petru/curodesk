"""Documents, Texign as an app (features/texign.md). /documents lists the documents made in the designer (designer.py) and opens one in
it; the builds with what their checks found, the saved recipes, the document themes and the cover details live in Settings > Documents
(Settings > PDF engine, /settings/pdf-engine/<view>, István 2026-12-12). The Export window stays the way to start a build from notes."""

from __future__ import annotations

import contextlib
from urllib.parse import quote

from fastapi import APIRouter, Body, Depends, Form, Header, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response

from .... import i18n, modules
from ...curodemic import teaching_docs
from ...curonotes import export as notebook_export, page as notebook_page
from ....deps import get_db, respond, templates
from . import cover_rules, designer, hyphens, jobs, library, notes_copy, settings, starts, themes
from . import spec as specs

router = APIRouter(prefix="/documents", tags=["texign"])
settings_router = APIRouter(prefix="/settings/pdf-engine", tags=["texign"])
SETTINGS = "/settings/pdf-engine"

VIEWS = {"recipes": (i18n.N_("Recipes"), "file-json"), "themes": (i18n.N_("Themes"), "palette"), "cover": (i18n.N_("Cover details"), "book-image"),
         "me": (i18n.N_("My details"), "user")}
FRONT_LABELS = {"author": i18n.N_("Author"), "organization": i18n.N_("Organization"), "department": i18n.N_("Department"), "role": i18n.N_("Role"), "contact": i18n.N_("Contact"),
                "version": i18n.N_("Version"), "status": i18n.N_("Status"), "location": i18n.N_("Place"), "copyright": i18n.N_("Copyright year"), "docid": i18n.N_("Document ID"),
                "address": i18n.N_("Address"), "phone": i18n.N_("Phone"), "email": i18n.N_("E-mail"), "logo": i18n.N_("Logo"), "signature": i18n.N_("Signature picture")}
ME_LABELS = {"author": i18n.N_("Name"), "organization": i18n.N_("School or organisation"), "location": i18n.N_("Town")}  # the same details, named for letters
COLOUR_LABELS = {"ink": "Text", "muted": "Labels and secondary text", "rule": "Lines", "accent": "Accent", "example": "Examples",
                 "remark": "Notes", "warning": "Warnings", "source": "Primary sources"}
STATES = {"queued": ("Waiting", "gray"), "running": ("Building", "blue"), "done": ("Done", "green"), "failed": ("Failed", "red")}


def _sources(spec: dict) -> str:
    names = [s.partition(":")[2] or s for s in spec.get("sources") or []]
    return ", ".join(names[:3]) + (f" and {len(names) - 3} more" if len(names) > 3 else "")


def _build_row(job: dict) -> dict:
    spec = job["spec"]
    found = (job.get("checks") or {}).get("problems") or []
    label, colour = STATES.get(job["state"], (job["state"], "gray"))
    length = job.get("checks") or {}
    return {"id": job["id"], "title": spec.get("title") or (job["file"].rsplit("/", 1)[-1] if job["file"] else _sources(spec)),
            "sub": " · ".join(p for p in (spec.get("doc_class", "").capitalize(), _sources(spec),
                                          f"{length['words']} words" if length.get("words") else "") if p),
            "state": label, "colour": colour, "problems": found, "error": job["error"], "file": job["file"], "when": job["finished_at"] or job["created_at"]}


def _has(q: str, *texts: str) -> bool:
    """Every word of the header's search in the texts (case and marks ignored)."""
    import unicodedata

    fold = lambda t: "".join(c for c in unicodedata.normalize("NFKD", str(t or "")) if not unicodedata.combining(c)).casefold()
    hay = " ".join(fold(t) for t in texts)
    return all(w in hay for w in fold(q).split())


def build_rows(conn) -> list[dict]:
    """Settings > PDF engine > Builds, its documents half."""
    return [_build_row(j) for j in jobs.recent(conn, 50)]


# The kinds' icons in the Documents list and the New window (István 2026-12-18: a list like Notes, the kind's icon instead of a picture).
KIND_ICONS = {"worksheet": "pencil", "exam": "graduation-cap", "article": "file-text", "book": "book", "letter": "mail", "form": "clipboard",
              "poster": "megaphone", "plan": "calendar", "cv": "id-card", "slides": "monitor"}
RECENT = 20  # Recent shows the documents changed last, as the Notebook's Recent does


def _list_href(**values: str) -> str:
    pairs = {k: v for k, v in values.items() if v}
    return "/documents" + ("?" + "&".join(f"{k}={quote(v)}" for k, v in pairs.items()) if pairs else "")


def _list_context(conn, view: str = "", kind: str = "", q: str = "") -> dict:
    """The Documents tab is a list like Notes (István 2026-12-18): one row per document, the right sidebar narrows it to Recent or a
    kind and holds your templates; a row opens the designer."""
    from datetime import datetime, timezone

    q = (q or "").strip()
    teaching_docs.migrate(conn)
    docs = designer.listing(conn)
    kinds: dict[str, dict] = {}
    for d in docs:
        k = d["kind"]
        kinds.setdefault(k["key"], {"key": k["key"], "label": k["label"], "count": 0})["count"] += 1
    view = view if view == "recent" else ""
    kind = kind if kind in kinds else ""
    shown = docs[:RECENT] if view == "recent" else [d for d in docs if d["kind"]["key"] == kind] if kind else docs
    rows = [{**d, "icon": KIND_ICONS.get(d["kind"]["key"], "file-text"), "href": "/documents/edit?path=" + quote(d["path"]),
             "updated": datetime.fromtimestamp(d["changed"], timezone.utc).date().isoformat()}
            for d in shown if _has(q, d["title"], d["subtitle"])]
    order = list(KIND_ICONS)
    side_kinds = [{**k, "icon": KIND_ICONS.get(k["key"], "file-text"), "href": _list_href(kind=k["key"]), "on": k["key"] == kind}
                  for k in sorted(kinds.values(), key=lambda k: (order.index(k["key"]) if k["key"] in order else 99, k["label"]))]
    title = i18n.N_("Recent") if view == "recent" else next((k["label"] for k in side_kinds if k["on"]), i18n.N_("All documents"))
    return {"rows": rows, "q": q, "view": view, "kind": kind, "title": title, "kinds": side_kinds,
            "views": [{"key": "", "name": i18n.N_("All documents"), "icon": "file-text", "count": len(docs), "href": "/documents", "on": not view and not kind},
                      {"key": "recent", "name": i18n.N_("Recent"), "icon": "clock", "count": min(RECENT, len(docs)), "href": _list_href(view="recent"), "on": view == "recent"}],
            "my_templates": [{**t, "href": "/documents/new?start=" + quote("template:" + t["path"])} for t in starts.my_templates(conn)],
            "nb_tabs": notebook_page.app_tabs(conn, "documents"), "ready": notebook_export.texign_ready(conn)}


@router.get("")
def documents_page(request: Request, view: str = "", kind: str = "", q: str = "", conn=Depends(get_db)):
    """The Documents tab (István 2026-12-18): the list, no longer the designer on the last document."""
    return templates.TemplateResponse("documents_list.html", {"request": request, "active_tab": "documents", **_list_context(conn, view, kind, q)})


@router.get("/open")
def open_window():
    """The Open a document window is gone (István 2026-12-18): the Documents list is where one is picked."""
    return RedirectResponse("/documents", status_code=303)


@router.get("/all")
def documents_list(q: str = ""):
    """The list moved to /documents itself."""
    return RedirectResponse(_list_href(q=(q or "").strip()), status_code=303)


# What each kind is for, on its card in the New window (István 2026-12-20, "friendly and simple")
KIND_ABOUT = {"worksheet": i18n.N_("Questions, answers"), "article": i18n.N_("Text, sources"),
              "book": i18n.N_("Chapters, cover"), "plan": i18n.N_("Wide tables"),
              "slides": i18n.N_("For a screen")}
KIND_ICONS = {"worksheet": "pencil", "article": "file-text", "book": "book", "plan": "calendar", "slides": "monitor"}


def _starts(conn) -> list[dict]:
    """Start from, in the New document window: the blank kinds, your templates, the examples (István 2026-12-18)."""
    out = [{"uid": "kind:" + k, "name": i18n.gettext(designer.KINDS[k]), "group": i18n.N_("Blank"), "kind": k,
            "about": i18n.gettext(KIND_ABOUT.get(k, "")), "icon": KIND_ICONS.get(k, "file-text")} for k in designer.NEW_KINDS]
    out += [{"uid": "template:" + t["path"], "name": t["name"], "group": i18n.N_("Your templates"), "icon": "copy"} for t in starts.my_templates(conn)]
    kinds = {k: i18n.gettext(v) for k, v in designer.KINDS.items()}
    out += [{"uid": "example:" + x["key"], "name": x["name"], "group": i18n.N_("Examples"), "icon": KIND_ICONS.get(x["kind"], "file-text"),
             "about": kinds.get(x["kind"], x["kind"])} for x in starts.examples()]
    return out


@router.get("/new")
def new_document_window(request: Request, start: str = "", conn=Depends(get_db)):
    """New asks first (István 2026-12-18): a title and where it starts from; Create opens it in the designer, Cancel leaves nothing.
    The blank kinds are cards with a small page each; templates and examples fold under them (István 2026-12-20)."""
    items = _starts(conn)
    chosen = start if any(i["uid"] == start for i in items) else "kind:worksheet"
    return templates.TemplateResponse("documents_new_modal.html", {"request": request, "active_tab": "documents", "starts": items, "start": chosen,
                                                                   "kinds": [i for i in items if i.get("kind")], "others": [i for i in items if not i.get("kind")]})


@router.post("/new")
def new_document(title: str = Form(""), start: str = Form(""), template: str = Form("blank"), kind: str = Form(""), open_it: str = Form("", alias="open"),
                 x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    """A new document: from the New window's Start from (`kind:…`, `template:…` or `example:…`), or a blank of a kind."""
    title = (title or "").strip()
    how, _, what = (start or "").partition(":")
    try:
        if how == "template":
            path = starts.from_template(conn, what, title)
        elif how == "example":
            path = starts.from_example(conn, what, title)
        else:
            kind = what if how == "kind" else kind
            if kind and kind not in designer.NEW_KINDS:
                raise designer.DocumentError(i18n.gettext("New documents are worksheets, articles, books, plans or slides"))
            path = designer.create(conn, title or i18n.gettext("Untitled"), template, kind or ("worksheet" if template == "blank" else ""))
    except (designer.DocumentError, PermissionError) as exc:
        return _fail(x_requested_with, "/documents", str(exc))
    href = "/documents/edit?path=" + quote(path)
    if open_it:  # the New window follows the redirect into the designer, which opens ready to type (István 2026-12-20)
        return RedirectResponse(href + "&new=1", status_code=303)
    return respond(x_requested_with, href, path=path)


@router.post("/new/template")
def new_from_template(path: str = Form(...), x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    """New > one of your templates (files in Templates/Documents)."""
    try:
        new = starts.from_template(conn, path)
    except (designer.DocumentError, PermissionError) as exc:
        return _fail(x_requested_with, "/documents", str(exc))
    return respond(x_requested_with, "/documents/edit?path=" + quote(new), path=new)


@router.post("/new/example")
def new_from_example(key: str = Form(...), x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    """New > Start from an example (texign/examples)."""
    try:
        new = starts.from_example(conn, key)
    except (designer.DocumentError, PermissionError) as exc:
        return _fail(x_requested_with, "/documents", str(exc))
    return respond(x_requested_with, "/documents/edit?path=" + quote(new), path=new)


@router.post("/doc/template")
def save_as_template(data: dict = Body(...), conn=Depends(get_db)):
    """⋯ > Save as template: the document as it is now, kept in Templates/Documents for New."""
    try:
        path = starts.save_template(conn, data.get("doc") or {})
    except (designer.DocumentError, PermissionError, ValueError) as exc:
        return _doc_error(exc)
    return {"path": path, "templates": starts.my_templates(conn)}


@router.get("/doc/note")
def note_text(src: str, conn=Depends(get_db)):
    """A note's text to copy into a Text part (Add a part > From a note): notes are copied in, never linked (István 2026-12-17)."""
    from ...curonotes import markdown_names as notebook_markdown_names

    got = notes_copy.note_text(conn, src, notebook_markdown_names.from_db(conn))
    if not got or not any(n["body"] for n in got):
        return JSONResponse({"error": i18n.gettext("That note has no text to copy")}, status_code=422)
    return {"notes": [{"title": n["title"], "body": n["body"]} for n in got[:40]]}


@router.get("/edit")
def edit_document(request: Request, path: str = "", question: str = "", conn=Depends(get_db)):
    try:
        doc = designer.load(conn, path)
    except designer.DocumentError as exc:
        raise HTTPException(404, str(exc)) from exc
    return templates.TemplateResponse("documents_designer.html", {"request": request, "active_tab": "documents", "path": path, "doc": doc,
                                                                  "nb_tabs": notebook_page.app_tabs(conn, "documents"),
                                                                  "ready": notebook_export.texign_ready(conn), "options": settings.allowed(conn),
                                                                  "labels": {"doc_class": notebook_latex_labels()["doc_class"]}, "question": question,
                                                                  "teaching": designer.bank_on()})


def notebook_latex_labels() -> dict:
    from ...curonotes import latex as notebook_latex

    return {"doc_class": notebook_latex.CLASSES, "lang": notebook_latex.LANGS, "notes": notebook_latex.NOTES, "citations": notebook_latex.CITATIONS,
            "cover": settings.COVERS, "sides": {"two": "Two-sided", "one": "One-sided"}}


def _doc_error(exc: Exception) -> JSONResponse:
    return JSONResponse({"error": str(exc)}, status_code=422)


@router.get("/doc")
def document_json(path: str, conn=Depends(get_db)):
    try:
        return {"doc": designer.load(conn, path), "path": path}
    except designer.DocumentError as exc:
        return _doc_error(exc)


@router.post("/doc")
def document_save(data: dict = Body(...), conn=Depends(get_db)):
    try:
        mine = {k: v for k, v in (data.get("doc") or {}).items() if k != "ai"}  # saved in the editor: István's own now
        return {"doc": designer.save(conn, str(data.get("path") or ""), mine)}
    except (designer.DocumentError, PermissionError, ValueError) as exc:
        return _doc_error(exc)


@router.get("/doc/choices")
def document_choices(conn=Depends(get_db)):
    out = designer.choices(conn)
    labels = notebook_latex_labels()
    out["design"] = {k: [{"uid": v, "name": i18n.gettext(labels[k].get(v, v)) if k in labels else v} for v in values]
                     for k, values in settings.allowed(conn).items() if k in designer.DESIGN}
    out["details"] = [{"key": k, "label": FRONT_LABELS[k]} for k in settings.COVER]
    out["templates"] = starts.my_templates(conn)
    out["examples"] = starts.examples()
    out["front"] = settings.front(conn)
    out["look"] = {k: [{"uid": v, "name": i18n.gettext(n)} for v, n in values.items()] for k, values in designer.LOOK_CHOICES.items()}
    out["modules"] = [{**m, "label": i18n.gettext(m["label"]), "about": i18n.gettext(m["about"])} for m in out["modules"]]
    out.update(cover_rules.options(conn))
    return out


@router.post("/doc/look-default")
def document_look_default(data: dict = Body(...), conn=Depends(get_db)):
    """Use this look for new documents of its kind (the Document panel's ⋯ menu), or go back to Texign's own for a kind."""
    kind = str(data.get("kind") or "")
    if data.get("reset") and kind in designer.KINDS:
        designer.reset_default_look(conn, kind)
    else:
        designer.save_default_look(conn, data.get("look") or {}, kind)
    starts = {k: {"style": v["style"], "density": v["density"]} for k, v in ((k, designer.default_look(conn, k)) for k in designer.KINDS)}
    return {"ok": True, "defaults": designer.defaults_table(conn), "starts": starts}


@router.post("/doc/preview")
def document_preview(request: Request, data: dict = Body(...), conn=Depends(get_db)):
    try:
        doc = designer.normalize(conn, data.get("doc") or {})
        view = designer.preview(conn, doc, bool(data.get("answers")), int(data.get("variant") or 0))
    except designer.DocumentError as exc:
        return _doc_error(exc)
    # the paper speaks the document's language (Nume, Clasă, Adevărat...), as the print does, whatever the interface's
    lang = doc["design"].get("lang")
    with i18n.using(lang) if lang in i18n.LANGS else contextlib.nullcontext():
        page = templates.get_template("_document_preview.html").render({"request": request, **view})
    # on the editor's paper its words break where TeX may break them, so its lines end where the printed ones do (hyphens.py);
    # other readers (tools, the assistant) get the words whole
    return HTMLResponse(hyphens.soften(page, lang or "ro") if data.get("hyphens") else page)


@router.post("/doc/build")
def document_build(data: dict = Body(...), conn=Depends(get_db)):
    try:
        mine = {k: v for k, v in data["doc"].items() if k != "ai"} if isinstance(data.get("doc"), dict) and data["doc"] else None
        doc = designer.mark_printed(conn, str(data.get("path") or ""), mine)
        spec = {"document": str(data.get("path")), "title": doc["title"], "doc_class": doc["design"]["doc_class"]}
        if data.get("what") == "answers":
            spec["variant"] = "answers"
        elif data.get("what") == "exam":
            spec["exam"] = "1"
        job = jobs.add(conn, spec)
    except (designer.DocumentError, PermissionError, ValueError) as exc:
        return _doc_error(exc)
    return {"job": job["id"], "printed": doc["printed"]}


@router.get("/doc/export")
def document_export(path: str, format: str = "tex", conn=Depends(get_db)):
    try:
        doc = designer.load(conn, path)
        if format == "md":
            body, ext, media = designer.markdown(conn, doc).encode(), "md", "text/markdown; charset=utf-8"
        elif format == "docx":
            body, ext, media = starts.docx(conn, doc), "docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        else:
            body, ext, media = designer.tex_zip(conn, doc), "zip", "application/zip"
    except designer.DocumentError as exc:
        raise HTTPException(422, str(exc)) from exc
    name = quote(f"{designer.file_name(doc)}.{ext}")
    return Response(body, media_type=media, headers={"Content-Disposition": f"attachment; filename*=UTF-8''{name}"})


@router.post("/doc/duplicate")
def document_duplicate(path: str = Form(...), x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    try:
        new = designer.duplicate(conn, path)
    except (designer.DocumentError, PermissionError) as exc:
        return _fail(x_requested_with, "/documents", str(exc))
    return respond(x_requested_with, "/documents/edit?path=" + quote(new), path=new)


@router.post("/doc/delete")
def document_delete(path: str = Form(...), x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    try:
        designer.remove(conn, path)
    except designer.DocumentError as exc:
        return _fail(x_requested_with, "/documents", str(exc))
    return respond(x_requested_with, "/documents")


@router.get("/{view}")
def old_view(view: str):
    """Builds, recipes, themes and cover details moved to Settings > TeX engine."""
    if view not in VIEWS and view != "builds":
        raise HTTPException(404, "Not found")
    return RedirectResponse(view_url(view), status_code=303)


def view_url(view: str, look: str = "") -> str:
    """Where each part of Settings > TeX engine lives since 2027-01-02: Start, Looks, My details and Builds."""
    if view == "themes":
        return f"{SETTINGS}/looks" + (f"?look={quote(look)}#look" if look else "")
    if view in ("me", "cover"):
        return f"{SETTINGS}/details"
    return f"{SETTINGS}/builds" + ("#recipes" if view == "recipes" else "")


@settings_router.get("/looks")
def looks_page(request: Request, look: str = "", conn=Depends(get_db)):
    return settings_page(request, conn, "looks", look=look)


@settings_router.get("/details")
def details_page(request: Request, conn=Depends(get_db)):
    return settings_page(request, conn, "details")


@settings_router.get("/themes")
def themes_page(theme: str = ""):
    return RedirectResponse(view_url("themes", theme), status_code=303)


@settings_router.get("/documents/{view}")
def page(view: str):
    if view not in VIEWS or view == "themes":
        raise HTTPException(404, "Not found")
    return RedirectResponse(view_url(view), status_code=303)


SETTINGS_TITLES = {"start": i18n.N_("Start"), "looks": i18n.N_("Looks"), "details": i18n.N_("My details"), "builds": i18n.N_("Builds")}


def settings_page(request: Request, conn, view: str, **picked):
    """One view of Settings > TeX engine, its values from settings_view.py."""
    from .... import settings_apps
    from . import settings_view

    values: dict = {}
    if view == "start":
        values = {"start": settings_view.start(conn, picked.get("kind", "")), "documents": settings_apps.documents(conn)}
    elif view == "looks":
        values = {"looks": settings_view.looks(conn, picked.get("look", ""))}
    elif view == "details":
        values = {"details": settings_view.details(conn)}
    else:
        values = {"builds": settings_view.builds(conn, notebook_export.texign_ready(conn), settings_apps.TEXIGN_INSTALL)}
    return templates.TemplateResponse("settings_pdf_engine.html", {"request": request, "active_tab": "settings_pdf_engine",
                                                                   "crumbs": [{"url": "/settings", "name": "Settings"}],
                                                                   "view": view, "title": SETTINGS_TITLES[view], **values})


def _fail(x_requested_with, back: str, message: str):
    if x_requested_with:
        from fastapi.responses import JSONResponse

        return JSONResponse({"error": message}, status_code=422)
    raise HTTPException(422, message)


@router.post("/jobs/{job_id}/again")
def build_again(job_id: str, x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    job = jobs.get(conn, job_id)
    if job is None:
        raise HTTPException(404, "No such build")
    try:
        queued = jobs.add(conn, job["spec"] if job["spec"].get("document") else specs.normalize(conn, job["spec"]))
    except specs.SpecError as exc:
        return _fail(x_requested_with, view_url("builds"), str(exc))
    return respond(x_requested_with, view_url("builds"), job=queued["id"])


@router.post("/recipes/{name}/build")
def build_recipe(name: str, x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    try:
        queued = jobs.add(conn, specs.normalize(conn, library.recipe(conn, name)["spec"]))
    except specs.SpecError as exc:
        return _fail(x_requested_with, view_url("recipes"), str(exc))
    return respond(x_requested_with, view_url("builds"), job=queued["id"])


@router.post("/recipes/{name}/delete")
def delete_recipe(name: str, x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    try:
        library.delete_recipe(conn, name)
    except specs.SpecError as exc:
        return _fail(x_requested_with, view_url("recipes"), str(exc))
    return respond(x_requested_with, view_url("recipes"))


@router.post("/themes/new")
def new_theme(name: str = Form(...), base: str = Form(themes.PLAIN), x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    name = name.strip().lower().replace(" ", "-")
    if name in themes.custom(conn) or name == themes.PLAIN:
        return _fail(x_requested_with, view_url("themes"), f"There is already a look called {name}")
    try:
        themes.save(conn, name, {}, base)
    except themes.ThemeError as exc:
        return _fail(x_requested_with, view_url("themes"), str(exc))
    return respond(x_requested_with, view_url("themes", name))


@router.post("/looks/new")
def new_look(name: str = Form(...), style: str = Form("texign"), x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    """Looks > Make a copy to change: a look of the user's from one of Texign's own, with its paper colours (István 2027-01-02)."""
    name = name.strip().lower().replace(" ", "-")
    style = style if style in designer.STYLES and not designer.STYLES[style].get("print") else "texign"
    if name in themes.custom(conn) or name == themes.PLAIN or name in designer.STYLES:
        return _fail(x_requested_with, view_url("themes", style), f"There is already a look called {name}")
    try:
        themes.save(conn, name, {}, start_colors=designer.FACES[style]["print"], look={"style": style, "font": "texign", "density": ""})
    except themes.ThemeError as exc:
        return _fail(x_requested_with, view_url("themes", style), str(exc))
    return respond(x_requested_with, view_url("themes", name))


@router.post("/themes/{name}/look")
async def save_look(name: str, request: Request, x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    """A look of the user's: the built-in look it is based on, its font or its spacing, one row at a time."""
    form = await request.form()
    allowed = {"style": [k for k, v in designer.STYLES.items() if not v.get("print")], "font": list(designer.FONTS), "density": ["", *designer.DENSITY]}
    try:
        themes.set_look(conn, name, {k: str(form.get(k) or "") for k in themes.LOOK_KEYS if k in form}, allowed)
    except themes.ThemeError as exc:
        return _fail(x_requested_with, view_url("themes", name), str(exc))
    return respond(x_requested_with, view_url("themes", name))


@router.post("/themes/{name}")
async def save_theme(name: str, request: Request, x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    form = await request.form()
    colours = {k: str(form.get(k)) for k in themes.TOKENS if form.get(k)}
    try:
        themes.save(conn, name, colours)
    except themes.ThemeError as exc:
        return _fail(x_requested_with, view_url("themes", name), str(exc))
    return respond(x_requested_with, view_url("themes", name))


@router.post("/themes/{name}/default")
def default_theme(name: str, x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    try:
        settings.update(conn, {"theme": name})
    except ValueError as exc:
        return _fail(x_requested_with, view_url("themes"), str(exc))
    return respond(x_requested_with, view_url("themes", name))


@router.post("/themes/{name}/delete")
def delete_theme(name: str, x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    try:
        themes.delete(conn, name)
        if settings.get(conn)["theme"] == name:
            settings.update(conn, {"theme": themes.PLAIN})
    except themes.ThemeError as exc:
        return _fail(x_requested_with, view_url("themes"), str(exc))
    return respond(x_requested_with, view_url("themes"))


@router.post("/me")
async def save_me(request: Request, x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    """Settings > PDF engine > Documents > My details: each row saves itself."""
    form = await request.form()
    try:
        settings.update_front(conn, {k: str(form.get(k) or "") for k in settings.ME if k in form})
    except ValueError as exc:
        return _fail(x_requested_with, view_url("me"), str(exc))
    return respond(x_requested_with, view_url("me"))


@router.post("/cover")
async def save_cover(request: Request, x_requested_with: str | None = Header(default=None), conn=Depends(get_db)):
    form = await request.form()
    try:
        settings.update_front(conn, {k: str(form.get(k) or "") for k in settings.FRONT if k in form})
    except ValueError as exc:
        return _fail(x_requested_with, view_url("cover"), str(exc))
    return respond(x_requested_with, view_url("cover"))


def _find_documents(conn, q: str, limit: int) -> list[dict]:
    """The search page's Documents section (FR-4): documents whose title or subtitle holds the words, as the list finds them."""
    rows = [d for d in designer.listing(conn) if _has(q, d["title"], d["subtitle"])][:limit]
    return [{"title": d["title"], "url": "/documents/edit?path=" + quote(d["path"]), "subtitle": d["kind"]["label"],
             "icon": KIND_ICONS.get(d["kind"]["key"], "file-text")} for d in rows]


modules.search_section("document", i18n.N_("Documents"), "texign", _find_documents)
