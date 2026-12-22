"""Private, expiring download links for the source package (issued with scripts/create_download_link.py).

The link carries a long random token; only its SHA-256 hash is stored. Unknown or expired -> 404.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, Response

from lib.db import db
from lib.export import ROOT, build_source_zip, hash_token

router = APIRouter(tags=["downloads"])
ZIP_PATH = ROOT / "exports" / "findle-source.zip"


@router.get("/download/{token}")
async def download(token: str):
    link = await db.download_links.find_one({"token_hash": hash_token(token)}, {"_id": 0})
    if not link or link["expires_at"] <= datetime.now(timezone.utc):
        raise HTTPException(status_code=404, detail="This download link is invalid or has expired.")
    await db.download_links.update_one({"token_hash": link["token_hash"]}, {"$inc": {"downloads": 1}})
    headers = {"Content-Disposition": 'attachment; filename="findle-source.zip"', "Cache-Control": "no-store"}
    if ZIP_PATH.exists():  # the exact archive that was published (same files as the GitHub copy)
        return FileResponse(ZIP_PATH, media_type="application/zip", headers=headers)
    data, _ = build_source_zip()
    return Response(data, media_type="application/zip", headers=headers)
