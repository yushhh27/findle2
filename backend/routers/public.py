from fastapi import APIRouter

from lib.db import db
from lib.tournament import get_state
from models.schemas import AnnouncementOut, TournamentOut

router = APIRouter(tags=["public"])


@router.get("/tournament", response_model=TournamentOut)
async def tournament():
    return TournamentOut(**await get_state())


@router.get("/announcements", response_model=list[AnnouncementOut])
async def announcements():
    docs = await db.announcements.find({}, {"_id": 0}).sort("created_at", -1).to_list(20)
    return [AnnouncementOut(**d) for d in docs]
