import logging
import os
import threading
from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.gzip import DEFAULT_EXCLUDED_CONTENT_TYPES, GZipMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.errors import install_error_handlers
from app.routers import auth, basic, events, exports, imports, insights, obligations, persons, transactions
from app.routers import groups
from app.routers import planning


from app.routers import accuracy, privacy
from app.routers import devices
from app.routers import money, notifications, person_profile, questions
from app.routers import reports_v3
from app.routers import banks as banks_router
from app.security import install_security
from app.services import maintenance
from app.services.portability import run_startup_purge
from connections import get_db

logging.basicConfig(level=logging.INFO)


def refuse_dev_auth_in_production() -> None:
    """ALLOW_DEV_AUTH=true accepts any ``X-Dev-User`` header as a login: never on a hosted server (Render sets RENDER)."""
    if os.getenv("ALLOW_DEV_AUTH", "").strip().lower() == "true" and os.getenv("RENDER", "").strip():
        raise RuntimeError("ALLOW_DEV_AUTH=true is not allowed on a hosted server; remove it from the environment")


@asynccontextmanager
async def lifespan(_app):
    refuse_dev_auth_in_production()
    # deletion grace period passed + expired receipts/voice notes (idempotent). In a background thread so a
    # waking Render instance answers /health (and the app's first request) without waiting for the database.
    threading.Thread(target=run_startup_purge, name="startup-purge", daemon=True).start()
    maintenance.maybe_run_on_startup()  # MAINTENANCE_ON_STARTUP=true only
    yield


app = FastAPI(title="moneyBin API", version="1.0.0", lifespan=lifespan)

_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()] or ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_credentials=_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
install_error_handlers(app)
install_security(app)
# Outermost: JSON/CSV/HTML answers of 1 KB or more go out gzipped (lists shrink ~5-10x on the slow free tier).
# Photos, audio (already compressed) and PDFs are never re-compressed.
app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=5,
                   exclude_content_types=DEFAULT_EXCLUDED_CONTENT_TYPES + ("application/pdf",))


# GET and HEAD: uptime monitors (UptimeRobot's free plan only sends HEAD) must be able to use these.
@app.api_route("/", methods=["GET", "HEAD"])
def root():
    return {"message": "moneyBin backend is running"}


@app.api_route("/health", methods=["GET", "HEAD"])
def health():
    return {"status": "ok"}


@app.api_route("/db-check", methods=["GET", "HEAD"])
def db_check(db: Session = Depends(get_db)):
    # Public endpoint: says only whether the database answers (no version, no error text).
    try:
        db.execute(text("select 1")).scalar()
        return {"database": "connected"}
    except Exception:
        logging.getLogger("moneybin.health").warning("db-check failed", exc_info=True)
        return JSONResponse(status_code=503, content={"database": "unavailable"})


v1 = APIRouter(prefix="/v1")
for module in (auth, basic, transactions, events, persons, obligations, imports, insights, exports, groups,
               planning):
    v1.include_router(module.router)
for module in (accuracy, privacy, devices, money, notifications, person_profile, questions):
    v1.include_router(module.router)
v1.include_router(reports_v3.router)
v1.include_router(banks_router.router)
v1.include_router(reports_v3.public)
app.include_router(v1)

# AI assistant (F12 / C08)
from app.routers import ai as ai_router  # noqa: E402

v1_ai = APIRouter(prefix="/v1")
v1_ai.include_router(ai_router.router)
app.include_router(v1_ai)

# Receipts & voice notes (A16 / C06 / F14)
from app.routers import attachments as attachments_router  # noqa: E402

v1_media = APIRouter(prefix="/v1")
v1_media.include_router(attachments_router.router)
v1_media.include_router(attachments_router.tx_router)
app.include_router(v1_media)


app.include_router(groups.public_router)  # /j/{token}: HTTPS fallback page for invite links


app.include_router(privacy.public)  # /s/{token} settlement pages (no login)

from app.routers import legal  # noqa: E402

app.include_router(legal.public)  # /privacy, /terms, /delete-account (Play Store listing URLs, no login)


# Maya: voice-first assistant (warmup ping needs no login so a cold Render instance wakes early)
from app.routers import maya as maya_router  # noqa: E402

v1_maya = APIRouter(prefix="/v1")
v1_maya.include_router(maya_router.public)
v1_maya.include_router(maya_router.router)
app.include_router(v1_maya)
