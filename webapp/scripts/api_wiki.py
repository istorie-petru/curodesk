"""Writes the API reference as a wiki page: `python scripts/api_wiki.py <wiki folder>` (a clone of curodesk.wiki.git) writes
API-Reference.md there. The page is drawn from the OpenAPI document (src/api_reference.py), so run it after an API change and push
the wiki. The app itself shows no reference any more, only a link to this page (Settings, Tools; István 2027-01-02)."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src import api_reference  # noqa: E402


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        sys.stderr.write("usage: python scripts/api_wiki.py <wiki folder>\n")
        return 2
    target = Path(argv[0]) / "API-Reference.md"
    target.write_text(api_reference.markdown() + "\n", encoding="utf-8")
    sys.stdout.write(f"Wrote {target}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
