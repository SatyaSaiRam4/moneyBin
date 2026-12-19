import logging
import os
from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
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
from app.security import install_security
from app.services.portability import run_startup_purge
from connections import get_db

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(_app):
    run_startup_purge()  # deletion grace period passed + expired receipts/voice notes (idempotent)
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


@app.get("/")
def root():
    return {"message": "moneyBin backend is running"}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/db-check")
def db_check(db: Session = Depends(get_db)):
    try:
        version = db.execute(text("select version()")).scalar()
        return {"database": "connected", "version": version}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"database error: {exc}")


v1 = APIRouter(prefix="/v1")
for module in (auth, basic, transactions, events, persons, obligations, imports, insights, exports, groups,
               planning):
    v1.include_router(module.router)
for module in (accuracy, privacy, devices, money, notifications, person_profile, questions):
    v1.include_router(module.router)
v1.include_router(reports_v3.router)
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

# Smart Cart: scan, track & save (carts are estimates, never expenses)
from app.routers import carts as carts_router  # noqa: E402

v1_cart = APIRouter(prefix="/v1")
v1_cart.include_router(carts_router.router)
v1_cart.include_router(carts_router.products_router)
app.include_router(v1_cart)

# Maya: voice-first assistant (warmup ping needs no login so a cold Render instance wakes early)
from app.routers import maya as maya_router  # noqa: E402

v1_maya = APIRouter(prefix="/v1")
v1_maya.include_router(maya_router.public)
v1_maya.include_router(maya_router.router)
app.include_router(v1_maya)
