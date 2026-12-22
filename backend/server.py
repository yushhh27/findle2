import asyncio
import logging
import os
import uuid
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from urllib.parse import urlparse

from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

from lib.db import client, db, ensure_indexes  # noqa: E402
from lib.game_logic import dictionary  # noqa: E402
from lib.security import hash_password, load_fallback_secret  # noqa: E402
from lib.tournament import get_raw  # noqa: E402
from routers import admin, auth, downloads, game, player, public  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)


async def bootstrap() -> None:
    """Seed the first administrator from ADMIN_EMAIL / ADMIN_PASSWORD (never overwrites an existing account)."""
    email = os.environ.get("ADMIN_EMAIL", "").strip().lower()
    password = os.environ.get("ADMIN_PASSWORD", "")
    if email and password:
        existing = await db.users.find_one({"email": email}, {"_id": 0, "id": 1, "role": 1})
        if not existing:
            await db.users.insert_one({
                "id": str(uuid.uuid4()), "email": email, "name": os.environ.get("ADMIN_NAME", "Administrator"),
                "college": "", "password_hash": hash_password(password), "role": "admin", "status": "active",
                "created_at": datetime.now(timezone.utc),
            })
            logger.info("Bootstrapped administrator account %s", email)
    else:
        logger.warning("ADMIN_EMAIL/ADMIN_PASSWORD not configured; no administrator was seeded")
    await load_fallback_secret()
    await get_raw()  # ensures the single tournament document exists (NOT_STARTED)
    dictionary()


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.index_task = asyncio.create_task(ensure_indexes())
    try:
        await bootstrap()
    except Exception as exc:  # never block boot
        logger.error("bootstrap failed: %s", exc)
    yield
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()


app = FastAPI(lifespan=lifespan, title="FINDLE API")

FRIENDLY = {
    "email": "Please enter a valid email address.",
    "password": "Password must be between 8 and 128 characters.",
    "name": "Name must be between 2 and 60 characters.",
    "college": "College / institution must be between 2 and 120 characters.",
}


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    """Turn Pydantic errors into one readable sentence (keeps the raw list in `errors`)."""
    errors = exc.errors()
    message = "Please check the form and try again."
    if errors:
        e = errors[0]
        field = str(e["loc"][-1]) if e.get("loc") else ""
        if e.get("type") == "extra_forbidden":
            message = f"Unexpected field: {field}."
        elif field in FRIENDLY:
            message = FRIENDLY[field]
        elif e.get("type") == "missing":
            message = f"{field.replace('_', ' ').capitalize()} is required."
        else:
            message = f"{field.replace('_', ' ').capitalize()}: {e.get('msg', 'invalid value')}"
    return JSONResponse(status_code=422, content={"detail": message, "errors": [
        {"loc": list(map(str, e.get("loc", []))), "msg": e.get("msg"), "type": e.get("type")} for e in errors]})


@app.middleware("http")
async def origin_guard(request: Request, call_next):
    """CSRF guard for the SameSite=None session cookie: state-changing API calls must come from
    this app's own origin (or an origin listed in CORS_ORIGINS)."""
    if request.method in ("POST", "PUT", "PATCH", "DELETE") and request.url.path.startswith("/api/"):
        origin = request.headers.get("origin") or request.headers.get("referer")
        if origin:
            # Hostnames only: dev/nginx proxies rewrite or drop the port (localhost:3000 -> localhost:8001).
            o_host = (urlparse(origin).hostname or "").lower()
            raw_host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
            host = (urlparse(f"//{raw_host}").hostname or "").lower()
            allowed = {(urlparse(x.strip()).hostname or "").lower() for x in os.environ.get("CORS_ORIGINS", "").split(",") if x.strip() not in ("", "*")}
            if o_host != host and o_host not in allowed:
                return JSONResponse(status_code=403, content={"detail": "Request blocked: cross-site origin."})
    return await call_next(request)

api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"message": "FINDLE API", "version": "v1"}


v1 = APIRouter(prefix="/v1")
for r in (auth.router, public.router, game.router, player.router, admin.router, downloads.router):
    v1.include_router(r)
api_router.include_router(v1)

# The frontend calls /api on its own origin, so CORS is only for extra, explicitly listed origins.
# Credentials are never allowed with a wildcard (that would let any site read a signed-in user's data).
_origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_credentials="*" not in _origins,
    allow_origins=_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)
