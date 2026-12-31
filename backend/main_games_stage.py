"""
LogicDefense (Heiss-Lab) — Lightweight Games Stage API Entrypoint (NO Playwright)
Used exclusively by deploy/Dockerfile.games-stage (~65 MB RAM) on Hostinger VPS.
"""

import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from routers.ascension_pvp_router import router as ascension_pvp_router
from routers.games_router import router as games_router
from routers.sekundo_signaling_router import router as sekundo_signaling_router


def _parse_origins() -> list[str]:
    raw = (os.getenv("CORS_ALLOWED_ORIGINS") or "").strip()
    if raw and raw != "*":
        return [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    return ["*"]


app = FastAPI(
    title="Heiss-Lab Games Stage API",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_origins(),
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(games_router)
app.include_router(sekundo_signaling_router, prefix="/signal", tags=["Game Signaling"])
app.include_router(ascension_pvp_router, prefix="/signal/ascension-pvp", tags=["Logic Ascension PvP"])


@app.get("/health")
@app.get("/api/health")
async def health():
    return {"service": "Heiss-Lab Games Stage API", "status": "online", "modules": ["games-arcade", "game-signaling", "ascension-pvp"]}
