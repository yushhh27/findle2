"""Write the complete project ZIP to exports/findle-source.zip (same content as Admin > Downloads).

Usage:  cd backend && python ../scripts/export_source.py
"""
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from lib.export import build_source_zip  # noqa: E402

data, count = build_source_zip()
out = ROOT / "exports" / "findle-source.zip"
out.parent.mkdir(exist_ok=True)
out.write_bytes(data)
with zipfile.ZipFile(out) as zf:
    bad = zf.testzip()
    names = zf.namelist()
leaks = [n for n in names if n.endswith("/.env") or n.endswith("test_credentials.md")]
print(f"Wrote {out} ({len(data) // 1024} KB, {count} files). Integrity: {'OK' if bad is None else 'CORRUPT ' + bad}. "
      f"Secret files included: {leaks or 'none'}")
