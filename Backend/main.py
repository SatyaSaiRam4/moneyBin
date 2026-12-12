import logging
import os

from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.errors import install_error_handlers
from app.routers import auth, basic, events, exports, imports, insights, obligations, persons, transactions
from app.routers import groups
from app.routers import planning
from connections import get_db

logging.basicConfig(level=logging.INFO)

app = FastAPI(title="moneyBin API", version="1.0.0")

_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()] or ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_credentials=_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
install_error_handlers(app)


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
app.include_router(v1)

# AI assistant (F12 / C08)
from app.routers import ai as ai_router  # noqa: E402

v1_ai = APIRouter(prefix="/v1")
v1_ai.include_router(ai_router.router)
app.include_router(v1_ai)


app.include_router(groups.public_router)  # /j/{token}: HTTPS fallback page for invite links
