from fastapi import Depends, FastAPI, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from connections import get_db

app = FastAPI(title="moneyBin API")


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
