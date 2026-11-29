#!/usr/bin/env python3
"""Build a clean hand-in archive of the project.

The archive deliberately leaves out runtime state (SQLite/WAL, DevTools and
Playwright caches, machine-specific settings). `npm start` recreates the demo
database on first run, so a reviewer always gets the same seed data.

Usage:
    python scripts/package_submission.py
"""

from __future__ import annotations

import datetime as dt
import os
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"

# Files at the repository root that belong in the archive.
ROOT_FILES = [
    ".gitignore",
    "README.md",
    "package.json",
    "project.config.json",
]

# Directories copied recursively.
DIRS = ["docs", "miniprogram", "scripts", "server", "tests"]

# Excluded by directory name or suffix. Runtime state and local tool caches
# must never ship: they are either machine-specific or can contain personal
# demo data.
EXCLUDED_DIRS = {
    "__pycache__",
    "node_modules",
    ".playwright-mcp",
    "dist",
}
EXCLUDED_SUFFIXES = {".pyc", ".log", ".db", ".db-wal", ".db-shm"}
EXCLUDED_NAMES = {
    ".DS_Store",
    "project.private.config.json",
    "Thumbs.db",
}
# `data/` holds the SQLite database; never include it even though it sits at
# the root and is not covered by DIRS.
EXCLUDED_ROOT_DIRS = {"data"}


def iter_files() -> list[Path]:
    files: list[Path] = []
    for name in ROOT_FILES:
        path = ROOT / name
        if path.is_file():
            files.append(path)
    for dirname in DIRS:
        base = ROOT / dirname
        for current, dirnames, filenames in os.walk(base):
            dirnames[:] = sorted(d for d in dirnames if d not in EXCLUDED_DIRS)
            for filename in sorted(filenames):
                path = Path(current) / filename
                if filename in EXCLUDED_NAMES or path.suffix in EXCLUDED_SUFFIXES:
                    continue
                if any(part in EXCLUDED_ROOT_DIRS for part in path.relative_to(ROOT).parts):
                    continue
                files.append(path)
    return files


def main() -> None:
    DIST.mkdir(exist_ok=True)
    stamp = dt.date.today().strftime("%Y%m%d")
    archive = DIST / f"chayun-shanlin-submission-{stamp}.zip"

    files = iter_files()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        manifest = ["chayun-shanlin submission", f"built: {dt.datetime.now():%Y-%m-%d %H:%M}", ""]
        for path in files:
            rel = path.relative_to(ROOT).as_posix()
            zf.write(path, rel)
            manifest.append(rel)
        zf.writestr("MANIFEST.txt", "\n".join(manifest) + "\n")

    size_mb = archive.stat().st_size / 1024 / 1024
    print(f"archive : {archive}")
    print(f"files   : {len(files)} (+ MANIFEST.txt)")
    print(f"size    : {size_mb:.2f} MB")


if __name__ == "__main__":
    main()
