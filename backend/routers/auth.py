import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pymongo.errors import DuplicateKeyError

from lib.db import db
from lib.security import (
    clear_session_cookie,
    get_current_user,
    hash_password,
    set_session_cookie,
    verify_password,
)
from models.schemas import LoginIn, OkOut, RegisterIn, SessionOut, UserOut

router = APIRouter(prefix="/auth", tags=["auth"])


def to_user_out(u: dict) -> UserOut:
    return UserOut(**{k: u.get(k) for k in UserOut.model_fields if k in u})


@router.post("/register", response_model=UserOut, status_code=201)
async def register(body: RegisterIn, response: Response):
    email = body.email.lower().strip()
    user = {
        "id": str(uuid.uuid4()),
        "email": email,
        "name": body.name.strip(),
        "college": body.college.strip(),
        "password_hash": hash_password(body.password),
        "role": "player",  # public registration always creates players
        "status": "active",
        "created_at": datetime.now(timezone.utc),
    }
    try:
        await db.users.insert_one(user)
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    set_session_cookie(response, user["id"])
    return to_user_out(user)


@router.post("/login", response_model=UserOut)
async def login(body: LoginIn, response: Response):
    user = await db.users.find_one({"email": body.email.lower().strip()}, {"_id": 0})
    if not user or not verify_password(body.password, user.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if user.get("status") != "active":
        raise HTTPException(status_code=403, detail="Your account has been suspended")
    set_session_cookie(response, user["id"])
    return to_user_out(user)


@router.post("/logout", response_model=OkOut)
async def logout(response: Response):
    clear_session_cookie(response)
    return OkOut(message="Logged out")


@router.get("/me", response_model=UserOut)
async def me(user: dict = Depends(get_current_user)):
    return to_user_out(user)


@router.get("/session", response_model=SessionOut)
async def session(request: Request):
    """Anonymous-safe probe: 200 with user=null when signed out; 403 when the account is suspended."""
    try:
        user = await get_current_user(request)
    except HTTPException as exc:
        if exc.status_code == 401:
            return SessionOut(user=None)
        raise
    return SessionOut(user=to_user_out(user))
