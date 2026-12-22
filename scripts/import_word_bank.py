"""Import the approved word bank directly into MongoDB (no running server needed).

Usage:  cd backend && python ../scripts/import_word_bank.py ../data/FINDLE_word_bank.csv [--dry-run]
Accepts .csv or .json (array, or {"words": [...]} / {"puzzles": [...]}). day/type columns are ignored;
daily words are drawn at random when the tournament starts. Same rules as Admin > Word Bank > Import:
answers 4-7 letters A-Z, text stored verbatim, exact duplicate rows skipped, max two entries per word.
"""
import asyncio
import csv
import io
import json
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from pydantic import ValidationError  # noqa: E402

from lib.db import db, ensure_indexes  # noqa: E402
from models.schemas import WordEntryIn  # noqa: E402

FIELDS = ["answer", "category", "difficulty", "hint", "definition", "example", "fact"]


def read_rows(path: Path) -> list[dict]:
    text = path.read_text(encoding="utf-8-sig")
    if path.suffix.lower() == ".json":
        data = json.loads(text)
        return data if isinstance(data, list) else (data.get("words") or data.get("puzzles") or [])
    return [{(k or "").strip().lower(): v for k, v in r.items()} for r in csv.DictReader(io.StringIO(text))]


async def import_file(path: Path, dry: bool) -> int:
    """Validate and import one file; exits with the row errors (importing nothing) if any row is invalid."""
    await ensure_indexes()
    existing = await db.word_bank.find({}, {"_id": 0, "answer": 1, "definition": 1}).to_list(None)
    seen = {(e["answer"], e["definition"].strip()) for e in existing}
    counts: dict[str, int] = {}
    for e in existing:
        counts[e["answer"]] = counts.get(e["answer"], 0) + 1
    docs, errors, skipped = [], [], 0
    for i, raw in enumerate(read_rows(path), start=1):
        try:
            data = WordEntryIn(**{k: raw.get(k) for k in FIELDS if raw.get(k) is not None}).model_dump()
        except ValidationError as exc:
            errors.append(f"row {i}: " + "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors()))
            continue
        data["answer"] = data["answer"].strip().upper()
        key = (data["answer"], data["definition"].strip())
        if key in seen:
            skipped += 1
            continue
        if counts.get(data["answer"], 0) >= 2:
            errors.append(f"row {i}: {data['answer']} already appears twice")
            continue
        seen.add(key)
        counts[data["answer"]] = counts.get(data["answer"], 0) + 1
        docs.append({"id": str(uuid.uuid4()), **data, "source_row": i, "created_at": datetime.now(timezone.utc)})
    if errors:
        print("Nothing imported. Fix these rows:\n  " + "\n  ".join(errors))
        sys.exit(1)
    if not dry and docs:
        await db.word_bank.insert_many(docs)
    print(f"{'Validated' if dry else 'Imported'} {len(docs)} words ({skipped} exact duplicates skipped). "
          f"Word bank now has {await db.word_bank.count_documents({})} entries.")
    return len(docs)


async def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    await import_file(Path(sys.argv[1]), "--dry-run" in sys.argv)


if __name__ == "__main__":
    asyncio.run(main())
