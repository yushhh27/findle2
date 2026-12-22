"""Build the downloadable source ZIP (used by the admin endpoint and scripts/export_source.py)."""

import hashlib
import io
import os
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent  # project root (contains backend/, frontend/)
INCLUDE_DIRS = ["backend", "frontend", "tests", "scripts", "docs", "data"]
INCLUDE_FILES = ["README.md", "DEPLOY.md", ".env.example", ".dockerignore", ".gitignore", "docker-compose.yml", "memory/SPEC.md", "design_guidelines.json"]
EXCLUDE_DIRS = {"node_modules", "__pycache__", ".pytest_cache", "dist", "build", ".venv", "venv", ".git",
                "test-results", "playwright-report", ".emergent", ".screenshots", "exports"}
EXCLUDE_FILES = {".env", ".env.local", ".env.production", "test_credentials.md"}


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _wanted(path: Path) -> bool:
    if any(part in EXCLUDE_DIRS for part in path.parts):
        return False
    if path.name in EXCLUDE_FILES or (path.name.startswith(".env") and path.name != ".env.example"):
        return False
    return path.suffix not in {".pyc", ".log"}


def build_source_zip() -> tuple[bytes, int]:
    buf = io.BytesIO()
    count = 0
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for d in INCLUDE_DIRS:
            base = ROOT / d
            if not base.exists():
                continue
            for dirpath, dirnames, filenames in os.walk(base):
                dirnames[:] = [n for n in dirnames if n not in EXCLUDE_DIRS]
                for name in filenames:
                    p = Path(dirpath) / name
                    rel = p.relative_to(ROOT)
                    if _wanted(rel):
                        zf.write(p, Path("findle") / rel)
                        count += 1
        for f in INCLUDE_FILES:
            p = ROOT / f
            if p.exists():
                zf.write(p, Path("findle") / f)
                count += 1
    return buf.getvalue(), count
