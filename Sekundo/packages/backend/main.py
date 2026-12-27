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

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

from routers import signaling_router, health_router, board_pdf_router

APP_VERSION = "0.2.0"
MAX_HTTP_BODY_BYTES = 384 * 1024  # 384 KB hard ceiling to block multi-MB OOM payloads before Pydantic parsing


class _BodyTooLargeError(Exception):
    pass


class StreamingBodySizeAndSecurityMiddleware:
    """Pure ASGI middleware enforcing hard HTTP body byte ceiling (even under Transfer-Encoding: chunked)
    and injecting defense-in-depth security response headers."""

    def __init__(self, app, max_body_bytes: int = MAX_HTTP_BODY_BYTES):
        self.app = app
        self.max_body_bytes = max_body_bytes

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = {k.lower(): v for k, v in scope.get("headers", [])}
        raw_cl = headers.get(b"content-length")
        if raw_cl is not None:
            try:
                if int(raw_cl.decode("ascii")) > self.max_body_bytes:
                    resp = JSONResponse(
                        status_code=413,
                        content={"detail": "Request payload exceeds maximum allowed size (384 KB)."},
                    )
                    await self._send_with_security_headers(resp, scope, receive, send)
                    return
            except ValueError:
                resp = JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header."})
                await self._send_with_security_headers(resp, scope, receive, send)
                return

        # Pre-read request body up to max_body_bytes + 1 BEFORE dispatching to FastAPI
        # so Transfer-Encoding: chunked payloads > 384 KB deterministically return HTTP 413
        method = str(scope.get("method") or "GET").upper()
        replay_receive = receive
        if method in ("POST", "PUT", "PATCH"):
            chunks = []
            bytes_received = 0
            more_body = True
            while more_body:
                message = await receive()
                msg_type = message.get("type")
                if msg_type == "http.disconnect":
                    return
                if msg_type == "http.request":
                    chunk = message.get("body") or b""
                    bytes_received += len(chunk)
                    if bytes_received > self.max_body_bytes:
                        resp = JSONResponse(
                            status_code=413,
                            content={"detail": "Request payload exceeds maximum allowed size (384 KB)."},
                        )
                        await self._send_with_security_headers(resp, scope, receive, send)
                        return
                    if chunk:
                        chunks.append(chunk)
                    more_body = bool(message.get("more_body", False))
                else:
                    more_body = False

            buffered_body = b"".join(chunks)
            body_sent = False

            async def buffered_receive():
                nonlocal body_sent
                if not body_sent:
                    body_sent = True
                    return {"type": "http.request", "body": buffered_body, "more_body": False}
                return {"type": "http.request", "body": b"", "more_body": False}

            replay_receive = buffered_receive

        async def send_with_headers(message):
            if message.get("type") == "http.response.start":
                raw_headers = list(message.get("headers") or [])
                existing_keys = {k.lower() for k, _ in raw_headers}
                defaults = [
                    (b"cache-control", b"no-store"),
                    (b"x-content-type-options", b"nosniff"),
                    (b"referrer-policy", b"no-referrer"),
                    (b"x-frame-options", b"DENY"),
                    (b"content-security-policy", b"default-src 'none'"),
                    (b"strict-transport-security", b"max-age=31536000; includeSubDomains"),
                ]
                for hk, hv in defaults:
                    if hk not in existing_keys:
                        raw_headers.append((hk, hv))
                message = {**message, "headers": raw_headers}
            await send(message)

        await self.app(scope, replay_receive, send_with_headers)

    async def _send_with_security_headers(self, resp: JSONResponse, scope, receive, send):
        resp.headers.setdefault("Cache-Control", "no-store")
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("Referrer-Policy", "no-referrer")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Content-Security-Policy", "default-src 'none'")
        resp.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        await resp(scope, receive, send)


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

docs_enabled = os.getenv("SEKUNDO_ENABLE_DOCS", "0") == "1"

app = FastAPI(
    title="Sekundo API",
    description="Stateless microservice for ephemeral WebRTC signaling (zero data storage).",
    version=APP_VERSION,
    lifespan=lifespan,
    docs_url="/docs" if docs_enabled else None,
    redoc_url="/redoc" if docs_enabled else None,
    openapi_url="/openapi.json" if docs_enabled else None,
)

# Optional TrustedHostMiddleware driven by explicit env config
allowed_hosts_raw = os.getenv("SEKUNDO_ALLOWED_HOSTS", "").strip()
if allowed_hosts_raw:
    allowed_hosts = [h.strip() for h in allowed_hosts_raw.split(",") if h.strip()]
    if allowed_hosts:
        app.add_middleware(TrustedHostMiddleware, allowed_hosts=allowed_hosts)

# CORS — reads allowed origins from env, defaults to localhost dev ports
cors_origins_raw = os.getenv("SEKUNDO_CORS_ORIGINS", "http://localhost:8081,http://localhost:19006")
cors_origins = [origin.strip() for origin in cors_origins_raw.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=False,  # No cookies, no sessions — stateless
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["Content-Type", "X-Sekundo-Write-Token", "X-Room-Host-Token"],
)

app.add_middleware(StreamingBodySizeAndSecurityMiddleware, max_body_bytes=MAX_HTTP_BODY_BYTES)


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
