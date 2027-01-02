"""Numbered, idempotent schema migrations (rules/backend-conventions.md, rule 3).

Each migration runs once, in order, on startup, and is safe to run twice. A migration that drops or reshapes data
is marked destructive: the database file is copied next to itself first. Released migrations are never edited;
a change is a new migration.

Curodav's own migrations, 1 to 189, are folded into baseline.sql (decisions D38): a new database starts from it with them
recorded as applied, and a database that lacks any of them is older than Curodav 5.9.0 and is refused.
"""

from __future__ import annotations

import gzip
import shutil
import sqlite3
import sys
import threading
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path



@dataclass(frozen=True)
class Migration:
    number: int
    name: str
    apply: Callable[[sqlite3.Connection], None]
    destructive: bool = False
    prepare: Callable[[sqlite3.Connection], None] | None = None  # runs before the migration's transaction (an ATTACH cannot run inside one)


def _columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}


DRY_RUN = False  # set while `dry_run` migrates a copy: a migration that moves files leaves the real ones alone
# Set by `run` for the run in progress: the database had migrations applied before it, so it is not new. Kept per thread, since a
# run is one thread: a restore rehearsal migrating a copy in the background must not make a fresh database look old.
_run = threading.local()


def _pineart_on(conn: sqlite3.Connection) -> None:
    """Pineart became a module of its own and Feeds moved into it (István 2026-12-24). An installation that already existed keeps
    Pineart, and with it its feeds and saved links, on."""
    if not getattr(_run, "existing_install", False):
        return
    row = conn.execute("SELECT value FROM app_meta WHERE key = 'modules_enabled'").fetchone()
    keys = {k for k in ((row[0] if row else "") or "").split(",") if k} | {"pineart"}
    conn.execute("INSERT INTO app_meta (key, value) VALUES ('modules_enabled', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (",".join(sorted(keys)),))


def _links_and_feed(conn: sqlite3.Connection) -> None:
    """The links registry and the changes feed for the apps beside the hub (SP-6): two new tables and the triggers that fill the
    feed. Nothing that exists is changed."""
    from . import change_feed, hub_links

    conn.executescript(hub_links.TABLE)
    change_feed.install(conn)


def _activity_described(conn: sqlite3.Connection) -> None:
    """Rows logged before calls had a "where" kept their raw action ("tool get_note", "GET /api/v1/notes"); they are written as
    what and where once, so the activity page no longer translates them on every read (CQ-4)."""
    if not conn.execute("SELECT 1 FROM pragma_table_list WHERE schema = 'main' AND type = 'table' AND name = 'api_activity'").fetchone():
        return
    from . import api_activity

    for row in conn.execute("SELECT id, action, target FROM api_activity WHERE action LIKE 'tool %' OR action LIKE '% /api/v1%'").fetchall():
        action = row[1] or ""
        if action.startswith("tool "):
            what, where = api_activity.WHAT.get(action[5:], action[5:]), row[2] or ""
        else:
            method, _, path = action.partition(" ")
            if not path.startswith("/api/v1"):
                continue
            what, where = api_activity.describe_request(conn, method, path)
            where = row[2] or where
        conn.execute("UPDATE api_activity SET action = ?, target = ? WHERE id = ?", (what[:200], where[:200], row[0]))


def _lessons(conn: sqlite3.Connection) -> None:
    """A course can be one you teach (István 2026-12-23, Teaching joins Academic): each of its classes keeps the lesson plans (note uids),
    the worksheet (a document uid) and a note of that lesson, and a syllabus topic may carry hours. Only adds; nothing existing changes."""
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS university_lessons (
            event_uid TEXT PRIMARY KEY,
            semester_uid TEXT NOT NULL,
            discipline_tag TEXT NOT NULL,
            plans TEXT NOT NULL DEFAULT '[]',
            worksheet TEXT NOT NULL DEFAULT '',
            note TEXT NOT NULL DEFAULT ''
        )
        """)
    conn.execute("CREATE INDEX IF NOT EXISTS idx_university_lessons_discipline ON university_lessons(semester_uid, discipline_tag)")
    if "hours" not in {r[1] for r in conn.execute("PRAGMA table_info(university_topics)")}:
        conn.execute("ALTER TABLE university_topics ADD COLUMN hours REAL")
    conn.commit()


_PLAYER_OF = {"manga": "read", "comic": "read", "anime": "finn", "film": "finn", "tv": "finn"}  # games are Curotrack's (D35)
_PLAYER_OF_VIEW = {"books": "read", "comics": "read", "shows": "finn"}
_NOT_BOOKS = {"article-journal", "conference-paper", "report", "thesis", "webpage"}  # Curotrack's Articles


def _plack_collection_parts(conn: sqlite3.Connection) -> None:
    """A collection belongs to Curotrack ("") or to one player (read, finn, game; István 2026-12-26: the players' collections are
    their own). One made before moves to the player all its entries belong to (a smart one: the player its Kind rule names); a mixed
    or empty one stays Curotrack's. Run again, it leaves the parts already set alone."""
    import json

    if "part" not in _columns(conn, "plack_collections"):
        conn.execute("ALTER TABLE plack_collections ADD COLUMN part TEXT NOT NULL DEFAULT ''")
    has_citations = conn.execute("SELECT 1 FROM pragma_table_list WHERE schema = 'main' AND type = 'table' AND name = 'citations'").fetchone() is not None
    for uid, rules in conn.execute("SELECT uid, rules_json FROM plack_collections WHERE part = ''").fetchall():
        if rules:
            try:
                part = _PLAYER_OF_VIEW.get(json.loads(rules).get("view") or "", "")
            except (ValueError, AttributeError):
                part = ""
        elif has_citations:
            types = [r[0] or "" for r in conn.execute("SELECT c.type FROM plack_collection_entries e JOIN citations c ON c.uid = e.citation_uid "
                                                          "WHERE e.collection_uid = ?", (uid,))]
            parts = {_PLAYER_OF.get(t, "" if t in _NOT_BOOKS else "read") for t in types}
            part = parts.pop() if len(parts) == 1 else ""
        else:
            part = ""
        if part:
            conn.execute("UPDATE plack_collections SET part = ? WHERE uid = ?", (part, uid))
    conn.commit()


def _organisation_parents(conn: sqlite3.Connection) -> None:
    if "parent_uid" not in _columns(conn, "contacts"):
        conn.execute("ALTER TABLE contacts ADD COLUMN parent_uid TEXT")
    conn.execute("CREATE INDEX IF NOT EXISTS contacts_parent_uid ON contacts (parent_uid)")
    conn.commit()


def _podcast_columns(conn: sqlite3.Connection) -> None:
    from .plugins.curocast import db as curocast_db

    curocast_db.podcast_columns(conn)


CUROTRACK_MOVED = 194


def _curotrack_moves_out(conn: sqlite3.Connection) -> None:
    from .plugins.curotrack import move as curotrack_move

    curotrack_move.move(conn)


def _open_curotrack(conn: sqlite3.Connection) -> None:
    from .plugins.curotrack import db as curotrack_db

    curotrack_db.attach(conn, _database_file(conn))


# The phone apps' tokens keep the name they were made under; the apps were renamed (5bb30120), so a token made before still said
# "Curoread" and showed under Tools as a script of its own instead of under Connections, Phone apps.
_OLD_APP_NAMES = {"Curoread": "Library", "Curofinn": "Movies", "Curosound": "Music", "Pineart": "Art", "Purse": "Money", "Curocast": "Feeds"}


def _phone_tokens_renamed(conn: sqlite3.Connection) -> None:
    if not conn.execute("SELECT 1 FROM pragma_table_list WHERE schema = 'main' AND type = 'table' AND name = 'api_tokens'").fetchone():
        return
    for old, new in _OLD_APP_NAMES.items():
        conn.execute("UPDATE api_tokens SET name = ? WHERE kind = 'personal' AND name = ?", (new, old))


MIGRATIONS: list[Migration] = [
    Migration(190, "Apps beside the hub keep links to their items, and a changes feed tells them what changed", _links_and_feed),
    Migration(191, "Academic courses you teach keep each lesson's plans, worksheet and note, and syllabus topics may carry hours", _lessons),
    Migration(192, "Pineart is a module of its own and holds Feeds; an existing installation keeps it on", _pineart_on),
    Migration(193, "Curotrack collections belong to Curotrack or to one of its players; old ones go to the player that holds all their entries", _plack_collection_parts),
    Migration(CUROTRACK_MOVED, "Curotrack's tables move into its own database, plugins/curotrack/curotrack.sqlite; the old ones leave Curo's", _curotrack_moves_out,
              destructive=True, prepare=_open_curotrack),
    Migration(195, "Curocast follows podcasts: a feed knows it is one, an episode keeps its audio and how far it was heard", _podcast_columns),
    Migration(196, "API activity logged before calls said what they did is written the way it is shown now", _activity_described),
    Migration(197, "An organisation can be part of another one: a parent company, or a federation it belongs to", _organisation_parents),
    Migration(198, "Phone app connections made before the apps were renamed take the apps' new names, so they list with their app", _phone_tokens_renamed),
]


# Curodav's migrations, folded into baseline.sql. Their numbers stay known, so a database that has them is not taken for one a newer
# release migrated.
RETIRED = frozenset(n for a, b in ((1, 36), (40, 42), (60, 69), (73, 74), (78, 90), (93, 101), (140, 140), (170, 189)) for n in range(a, b + 1))
BASELINE = Path(__file__).with_name("baseline.sql")


def is_new(conn: sqlite3.Connection) -> bool:
    return conn.execute("SELECT 1 FROM pragma_table_list WHERE schema = 'main' AND type = 'table' AND name NOT LIKE 'sqlite_%'").fetchone() is None


def start_new(conn: sqlite3.Connection) -> None:
    """A database with no tables yet starts as Curodav 5.9.0 left one, with its migrations recorded as applied; `run` then treats
    it as new, so nothing an older installation kept on is turned on."""
    conn.executescript(BASELINE.read_text(encoding="utf-8"))
    pending(conn)
    stamp = datetime.now(timezone.utc).isoformat()
    conn.executemany("INSERT OR IGNORE INTO schema_migrations (number, name, applied_at) VALUES (?, 'Curodav 5.9.0 (baseline)', ?)",
                     [(n, stamp) for n in sorted(RETIRED)])
    conn.commit()
    _run.started_new = True
    from . import files_tree

    root = files_tree.root_for(conn)
    if root is not None and not DRY_RUN:
        (root / files_tree.ALPHA).mkdir(parents=True, exist_ok=True)  # α, the volume notes live in, is always there


def _database_file(conn: sqlite3.Connection) -> Path | None:
    row = conn.execute("PRAGMA database_list").fetchone()
    return Path(row[2]) if row and row[2] else None


class MigrationError(RuntimeError):
    """A migration could not be applied, or the database is ahead of this version."""


def _backup(conn: sqlite3.Connection, number: int) -> Path | None:
    """A consistent copy of the database next to it, through SQLite's own backup so pages still in the WAL are included."""
    source = _database_file(conn)
    if source is None or not source.exists():
        return None
    conn.commit()
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    target = source.with_name(f"{source.name}.before-migration-{number:04d}-{stamp}")
    copy = sqlite3.connect(target)
    try:
        conn.backup(copy)
    finally:
        copy.close()
    target.chmod(0o600)
    compress_old_backups(source)
    _backup_attached(conn, number, stamp)
    return target


def _backup_attached(conn: sqlite3.Connection, number: int, stamp: str) -> None:
    """The plugins' own databases (Curotrack's) are copied beside theirs too, so going back has both halves."""
    for schema, path in _attached_files(conn).items():
        if not path.exists():
            continue
        target = path.with_name(f"{path.name}.before-migration-{number:04d}-{stamp}")
        copy = sqlite3.connect(target)
        try:
            conn.backup(copy, name=schema)
        finally:
            copy.close()
        target.chmod(0o600)
        compress_old_backups(path)


def _attached_files(conn: sqlite3.Connection) -> dict[str, Path]:
    return {r[1]: Path(r[2]) for r in conn.execute("PRAGMA database_list") if r[1] not in ("main", "temp") and r[2]}


def known_numbers() -> set[int]:
    return {m.number for m in MIGRATIONS} | RETIRED


def applied_numbers(conn: sqlite3.Connection) -> set[int]:
    if not conn.execute("SELECT 1 FROM pragma_table_list WHERE schema = 'main' AND type = 'table' AND name = 'schema_migrations'").fetchone():
        return set()
    return {row[0] for row in conn.execute("SELECT number FROM schema_migrations")}


def ahead_of_this_version(conn: sqlite3.Connection) -> list[int]:
    """Migrations the database has that this code does not know: it was upgraded by a newer release."""
    return sorted(applied_numbers(conn) - known_numbers())


KEEP_UNCOMPRESSED_BACKUPS = 3


def compress_old_backups(source: Path, keep: int = KEEP_UNCOMPRESSED_BACKUPS) -> list[Path]:
    """Gzips all but the newest `keep` pre-migration copies; nothing is deleted."""
    copies = sorted(source.parent.glob(f"{source.name}.before-migration-*"), key=lambda p: p.stat().st_mtime, reverse=True)
    packed = []
    for old in [c for c in copies if c.suffix != ".gz"][keep:]:
        target = old.with_name(old.name + ".gz")
        with old.open("rb") as src, gzip.open(target, "wb") as dst:
            shutil.copyfileobj(src, dst)
        target.chmod(0o600)
        old.unlink()
        packed.append(target)
    return packed


def pending(conn: sqlite3.Connection) -> list[Migration]:
    conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations (number INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)")
    done = applied_numbers(conn)
    return sorted((m for m in MIGRATIONS if m.number not in done), key=lambda m: m.number)


def run(conn: sqlite3.Connection) -> list[int]:
    """Applies every pending migration in number order and returns the numbers applied.

    A database that a newer release has migrated is refused before anything is changed, since older code on a newer schema
    corrupts data quietly. One backup is taken before the first destructive migration of a run. A migration that fails rolls its
    own changes back, is not recorded, and stops the run with the backup's name in the message; those already applied stay recorded.
    """
    ahead = ahead_of_this_version(conn)
    if ahead:
        raise MigrationError(f"This database was migrated by a newer release (migrations {', '.join(map(str, ahead))}). "
                             f"Restore the backup taken before that update, or run the newer release: 'curo-ctl revert' does the first.")
    done = applied_numbers(conn)
    missing = RETIRED - done
    if missing:
        raise MigrationError(f"This database is older than Curodav 5.9.0 (it lacks migrations {', '.join(map(str, sorted(missing)[:5]))}...). "
                             f"Update it with Curodav 5.9.0 first, then import it into Curo.")
    _run.existing_install = bool(done) and not getattr(_run, "started_new", False)
    _run.started_new = False
    todo = pending(conn)
    backup: Path | None = None
    applied = []
    for migration in todo:
        if migration.destructive and backup is None and _run.existing_install and _has_data(conn):  # a fresh install has nothing to keep (QA-3)
            backup = _backup(conn, migration.number)
        try:
            if migration.prepare:
                conn.commit()
                migration.prepare(conn)
            if not conn.in_transaction:
                conn.execute("BEGIN IMMEDIATE")  # DDL is transactional in SQLite; Python only opens a transaction for DML on its own
            migration.apply(conn)
            conn.execute("INSERT INTO schema_migrations (number, name, applied_at) VALUES (?, ?, ?)",
                         (migration.number, migration.name, datetime.now(timezone.utc).isoformat()))
            conn.commit()
        except Exception as exc:
            conn.rollback()
            hint = f" The database as it was before is in {backup.name}." if backup else ""
            raise MigrationError(f"Migration {migration.number} ({migration.name}) failed: {exc}.{hint}") from exc
        applied.append(migration.number)
    return applied


def new_install() -> bool:
    """True while the start that runs in this thread made the database (start_new): there is nothing yet to copy before a change."""
    return getattr(_run, "existing_install", None) is False


SAFETY_COPY_DAYS = 90  # how long the copies taken before a migration, a plugin move or a revert are kept (QA-3)
SAFETY_COPIES = (".before-migration-", ".before-plugin-move-", "-revert-")


def prune_safety_copies(folder: Path, now: float | None = None, days: int = SAFETY_COPY_DAYS) -> list[Path]:
    """Removes the safety copies beside the databases (in `folder` and its plugins/<key>/ folders) older than `days`; the
    newest copy of each database always stays. Returns what went."""
    import time

    now = time.time() if now is None else now
    found: dict[str, list[Path]] = {}
    for path in [*folder.glob("*"), *folder.glob("plugins/*/*")]:
        name = path.name
        if ".before-" in name and any(m in name for m in SAFETY_COPIES) and path.is_file():
            found.setdefault(str(path.parent / name.partition(".before-")[0]), []).append(path)
    gone = []
    for copies in found.values():
        copies.sort(key=lambda p: p.stat().st_mtime, reverse=True)
        for old in copies[1:]:
            if now - old.stat().st_mtime > days * 86400:
                old.unlink()
                gone.append(old)
    return gone


def _has_data(conn: sqlite3.Connection) -> bool:
    return conn.execute("SELECT 1 FROM pragma_table_list WHERE schema = 'main' AND type = 'table' AND name = 'tasks'").fetchone() is not None


def _copy_read_only(path: Path, copy: Path) -> None:
    copy.parent.mkdir(parents=True, exist_ok=True)
    source = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    target = sqlite3.connect(copy)
    try:
        source.backup(target)
    finally:
        source.close()
        target.close()


def dry_run(db_path: Path) -> list[int]:
    """Runs the pending migrations on a throw-away copy of the database, through the same start-up path the app uses, and
    returns their numbers. The real database is never touched; raises MigrationError when a migration would fail."""
    import tempfile

    from . import db

    with tempfile.TemporaryDirectory() as tmp:
        copy = Path(tmp) / db_path.name
        _copy_read_only(db_path, copy)
        from . import plugin_db

        plugin_db.copy_beside(db_path, copy)  # the plugins' own databases go along, in the same places beside the copy
        before = sqlite3.connect(copy)
        try:
            ahead = ahead_of_this_version(before)
            have = applied_numbers(before)
        finally:
            before.close()
        if ahead:
            raise MigrationError(f"The database is ahead of this version (migrations {', '.join(map(str, ahead))}).")
        global DRY_RUN
        DRY_RUN = True
        try:
            with db.connect(copy):
                pass
        except MigrationError:
            raise
        except Exception as exc:
            raise MigrationError(f"Start-up on a copy of the database failed: {exc}") from exc
        finally:
            DRY_RUN = False
        after = sqlite3.connect(copy)
        try:
            return sorted(applied_numbers(after) - have)
        finally:
            after.close()


def main(argv: list[str]) -> int:
    """`python -m src.migrations check <database>`: what an update would migrate, tried on a copy. Exit 0 when it works."""
    if len(argv) != 2 or argv[0] != "check":
        sys.stderr.write("usage: python -m src.migrations check <database file>\n")
        return 2
    path = Path(argv[1])
    if not path.exists():
        sys.stdout.write("No database yet: nothing to migrate.\n")
        return 0
    try:
        numbers = dry_run(path)
    except MigrationError as exc:
        sys.stderr.write(f"Migration check failed: {exc}\n")
        return 1
    sys.stdout.write(f"Migration check passed: {', '.join(map(str, numbers)) if numbers else 'nothing pending'}.\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
