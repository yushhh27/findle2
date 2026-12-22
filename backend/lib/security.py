"""Password hashing (PBKDF2-SHA256), JWT session cookie, and auth dependencies."""

import os
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, Request, Response
from passlib.hash import pbkdf2_sha256

from lib.db import db

COOKIE_NAME = "finword_session"
SESSION_DAYS = 30
JWT_ALG = "HS256"


_FALLBACK_SECRET: str | None = None


def _secret() -> str:
    secret = os.environ.get("JWT_SECRET") or _FALLBACK_SECRET
    if not secret:
        raise RuntimeError("JWT_SECRET is not configured")
    return secret


async def load_fallback_secret() -> None:
    """Portability guard: if JWT_SECRET is missing on a new host, generate one once and keep it
    in Mongo so sessions survive restarts instead of every login failing with a 500."""
    global _FALLBACK_SECRET
    if os.environ.get("JWT_SECRET"):
        return
    import secrets as _s
    doc = await db.app_config.find_one({"id": "jwt_secret"})
    if not doc:
        await db.app_config.update_one({"id": "jwt_secret"}, {"$setOnInsert": {"value": _s.token_urlsafe(48)}}, upsert=True)
        doc = await db.app_config.find_one({"id": "jwt_secret"})
    _FALLBACK_SECRET = doc["value"]


def cookie_secure() -> bool:
    return os.environ.get("COOKIE_SECURE", "true").lower() == "true"


def hash_password(password: str) -> str:
    return pbkdf2_sha256.using(rounds=310000).hash(password)


def verify_password(password: str, hashed: str) -> bool:
    try:
        return pbkdf2_sha256.verify(password, hashed)
    except (ValueError, TypeError):
        return False


def create_token(user_id: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": user_id, "iat": now, "exp": now + timedelta(days=SESSION_DAYS)}
    return jwt.encode(payload, _secret(), algorithm=JWT_ALG)


def _cookie_header(value: str, max_age: int) -> str:
    # HTTPS (preview/production): SameSite=None; Secure; Partitioned so the session also works when the
    # app is embedded in the Emergent preview iframe. CSRF is blocked by the Origin check in server.py.
    # Plain-HTTP local dev (COOKIE_SECURE=false): SameSite=Lax. Built by hand because Starlette only
    # supports `partitioned` on Python 3.14+.
    parts = [f"{COOKIE_NAME}={value}", "Path=/", f"Max-Age={max_age}", "HttpOnly"]
    if max_age == 0:
        parts.append("Expires=Thu, 01 Jan 1970 00:00:00 GMT")
    parts += ["Secure", "SameSite=None", "Partitioned"] if cookie_secure() else ["SameSite=Lax"]
    return "; ".join(parts)


def set_session_cookie(response: Response, user_id: str) -> None:
    response.headers.append("set-cookie", _cookie_header(create_token(user_id), SESSION_DAYS * 24 * 3600))


def clear_session_cookie(response: Response) -> None:
    response.headers.append("set-cookie", _cookie_header("", 0))


async def get_current_user(request: Request) -> dict:
    """Role and status are read from the database on every request — never from the token."""
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, _secret(), algorithms=[JWT_ALG])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Session expired or invalid")
    user = await db.users.find_one({"id": payload.get("sub")}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="Account not found")
    if user.get("status") != "active":
        raise HTTPException(status_code=403, detail="Your account has been suspended")
    return user


async def require_player(user: dict = Depends(get_current_user)) -> dict:
    if user["role"] != "player":
        raise HTTPException(status_code=403, detail="Only players can perform this action")
    return user


async def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required")
    return user
