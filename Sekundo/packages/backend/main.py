"""
Sekundo Backend — Stateless Microservice
=========================================

🚨 ISOLATION NOTICE:
    This backend is COMPLETELY INDEPENDENT from Assistente-Moeda.
    - No shared database connections
    - No shared environment variables
    - No shared middleware (no X-Spreadsheet-Key, no financial auth)
    - Deployed as its own Render service: https://sekundo-api.onrender.com

Purpose:
    1. PDF Processing   — Extract form fields, map coordinates, fill PDFs
    2. Email Dispatch    — Send encrypted event links via Resend/SendGrid
    3. WebRTC Signaling  — Lightweight relay for P2P chat initial handshake

All endpoints are stateless. No database. No user sessions.
"""

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from routers import signaling_router, health_router, board_pdf_router

MAX_HTTP_BODY_BYTES = 384 * 1024  # 384 KB hard ceiling to block multi-MB OOM payloads before Pydantic parsing


# ---------------------------------------------------------------------------
# Lifespan
# ---------------------------------------------------------------------------

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup / shutdown hooks."""
    print("🟢 Sekundo API starting — stateless, isolated, sovereign.")
    yield
    print("🔴 Sekundo API shutting down.")


# ---------------------------------------------------------------------------
# App Factory
# ---------------------------------------------------------------------------

app = FastAPI(
    title="Sekundo API",
    description="Stateless microservice for ephemeral WebRTC signaling (zero data storage).",
    version="0.2.0",
    lifespan=lifespan,
)

# CORS — reads allowed origins from env, defaults to localhost dev ports
cors_origins_raw = os.getenv("SEKUNDO_CORS_ORIGINS", "http://localhost:8081,http://localhost:19006")
cors_origins = [origin.strip() for origin in cors_origins_raw.split(",")]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=False,  # No cookies, no sessions — stateless
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["Content-Type", "X-Sekundo-Admin-Key", "X-Sekundo-Write-Token", "X-Room-Host-Token"],
)


@app.middleware("http")
async def security_and_size_guard_middleware(request: Request, call_next):
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > MAX_HTTP_BODY_BYTES:
                return JSONResponse(
                    status_code=413,
                    content={"detail": "Request payload exceeds maximum allowed size (384 KB)."},
                )
        except ValueError:
            return JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header."})
    response = await call_next(request)
    response.headers.setdefault("Cache-Control", "no-store")
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("X-Frame-Options", "DENY")
    return response


# ---------------------------------------------------------------------------
# Routers
# ---------------------------------------------------------------------------

app.include_router(health_router.router, tags=["Health"])
app.include_router(signaling_router.router, prefix="/signal", tags=["WebRTC Signaling"])
app.include_router(board_pdf_router.router)


# ---------------------------------------------------------------------------
# Entry Point (local dev)
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8001"))
    reload_enabled = os.getenv("SEKUNDO_RELOAD", "0") == "1"
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=reload_enabled)
