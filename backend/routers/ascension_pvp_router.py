"""
Logic Ascension PvP — FastAPI Room Lobby & Authoritative WebSocket Router
=========================================================================
Mounted under `/signal/ascension-pvp` so existing `Caddyfile.web` (`/signal/*`
with `flush_interval -1`) reverse-proxies WSS automatically in production & staging.

VPS Protection (SEC-08 / openride coexistence):
  - Hard ceiling `MAX_PVP_ROOMS = 12` (HTTP 503 beyond ceiling)
  - Hard player cap per room (`<= 30` for 15v15 Classroom Mode)
  - IP-anchored write rate limiting + nickname sanitization via `games_anticheat.py`
  - Auto-reaping of empty / idle / finished rooms with zero orphan asyncio tasks
"""

from __future__ import annotations

import json
import re
import secrets
import time
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from services.ascension_pvp_engine import (
    DEFAULT_MATCH_DURATION_SEC,
    PRESET_TEAM_SIZE,
    PvPRoomInstance,
)
from services.games_anticheat import SHORT_CODE_ALPHABET, sanitize_nickname

router = APIRouter(tags=["Logic Ascension PvP"])

MAX_PVP_ROOMS = 12
RATE_LIMIT_WINDOW_SEC = 60
RATE_LIMIT_MAX_CREATES = 12

SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,64}$")
CODE_RE = re.compile(r"^[A-Z0-9-]{4,16}$")

_pvp_rooms: dict[str, PvPRoomInstance] = {}
_pvp_codes: dict[str, str] = {}
_create_buckets: dict[str, list[float]] = {}


def _reap_room(room_id: str) -> None:
    room = _pvp_rooms.pop(room_id, None)
    if room:
        _pvp_codes.pop(room.short_code, None)


def _cleanup_closed_rooms() -> None:
    for rid in [k for k, r in _pvp_rooms.items() if r._closed]:
        _reap_room(rid)


def _client_ip(request: Optional[Request]) -> str:
    if request and request.client and request.client.host:
        return request.client.host
    return "local"


def _enforce_create_rate(request: Optional[Request]) -> None:
    now = time.time()
    ip = _client_ip(request)
    cutoff = now - RATE_LIMIT_WINDOW_SEC
    hits = [t for t in _create_buckets.get(ip, []) if t > cutoff]
    if len(hits) >= RATE_LIMIT_MAX_CREATES:
        _create_buckets[ip] = hits
        raise HTTPException(status_code=429, detail="Muitas salas PvP criadas em sequência. Aguarde um minuto.")
    hits.append(now)
    _create_buckets[ip] = hits


class CreatePvPRoomRequest(BaseModel):
    host_nickname: Optional[str] = Field(default="Arqueiro", max_length=24)
    preset: str = Field(default="5v5", max_length=24)
    fill_bots: bool = Field(default=True)
    duration_sec: int = Field(default=int(DEFAULT_MATCH_DURATION_SEC), ge=60, le=360)


@router.post("/rooms")
async def create_pvp_room(payload: CreatePvPRoomRequest, request: Request):
    """Creates a new authoritative Logic Ascension PvP room with short code `HEISS-XXXX`."""
    _cleanup_closed_rooms()
    _enforce_create_rate(request)

    if len(_pvp_rooms) >= MAX_PVP_ROOMS:
        raise HTTPException(
            status_code=503,
            detail="Servidor PvP com lotação máxima de salas simultâneas. Tente novamente em instantes.",
        )

    try:
        clean_nick = sanitize_nickname(payload.host_nickname)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    preset = payload.preset if payload.preset in PRESET_TEAM_SIZE else "5v5"

    short_code = ""
    for _ in range(16):
        suffix = "".join(secrets.choice(SHORT_CODE_ALPHABET) for _ in range(4))
        cand = f"HEISS-{suffix}"
        if cand not in _pvp_codes:
            short_code = cand
            break
    if not short_code:
        raise HTTPException(status_code=503, detail="Não foi possível alocar código de sala.")

    room_id = f"pvp_{secrets.token_urlsafe(12)}"
    host_token = secrets.token_urlsafe(20)
    room = PvPRoomInstance(
        room_id=room_id,
        short_code=short_code,
        host_token=host_token,
        host_nickname=clean_nick,
        preset=preset,
        fill_bots=payload.fill_bots,
        duration_sec=float(payload.duration_sec),
        on_reap=_reap_room,
    )
    _pvp_rooms[room_id] = room
    _pvp_codes[short_code] = room_id
    room.ensure_loop_running()

    return {
        **room.summary(),
        "host_token": host_token,
    }


@router.get("/rooms")
async def list_open_pvp_rooms():
    """Lists active lobby / joinable PvP rooms for quick join."""
    _cleanup_closed_rooms()
    out = [
        r.summary()
        for r in _pvp_rooms.values()
        if not r._closed and r.state in ("lobby", "loading", "playing") and r.human_count() < r.max_players()
    ]
    return {"rooms": out, "active_rooms": len(_pvp_rooms), "max_rooms": MAX_PVP_ROOMS}


@router.get("/rooms/{short_code}")
async def resolve_pvp_room(short_code: str):
    """Resolves a short code (`HEISS-XXXX` or `XXXX`) to an active PvP room."""
    _cleanup_closed_rooms()
    raw = (short_code or "").strip().upper()
    if len(raw) == 4 and CODE_RE.match(raw):
        raw = f"HEISS-{raw}"
    if not CODE_RE.match(raw):
        raise HTTPException(status_code=400, detail="Código de sala PvP inválido.")
    rid = _pvp_codes.get(raw)
    room = _pvp_rooms.get(rid) if rid else None
    if not room or room._closed:
        raise HTTPException(status_code=404, detail="Sala PvP não encontrada ou já encerrada.")
    return room.summary()


@router.websocket("/ws/{room_id}/{peer_id}")
async def pvp_room_websocket(
    websocket: WebSocket,
    room_id: str,
    peer_id: str,
    nick: str = Query(default="Arqueiro"),
    team: str = Query(default="auto"),
):
    """Authoritative 15 Hz real-time WebSocket endpoint for Logic Ascension PvP."""
    _cleanup_closed_rooms()
    clean_rid = (room_id or "").strip()
    clean_pid = (peer_id or "").strip()[:48]
    if not SAFE_ID_RE.match(clean_rid) or not SAFE_ID_RE.match(clean_pid):
        await websocket.close(code=4400)
        return

    room = _pvp_rooms.get(clean_rid)
    if not room or room._closed:
        await websocket.close(code=4404)
        return

    if clean_pid not in room.players and room.human_count() >= room.max_players():
        await websocket.close(code=4403)
        return

    try:
        clean_nick = sanitize_nickname(nick)
    except ValueError:
        clean_nick = "Viajante"

    await websocket.accept()
    await room.add_human(
        peer_id=clean_pid,
        nickname=clean_nick,
        send_fn=websocket.send_text,
        preferred_team=team if team in ("auto", "solar", "obsidian") else "auto",
    )

    try:
        while True:
            raw = await websocket.receive_text()
            if len(raw) > 4096:
                continue
            if room._closed:
                break
            await room.handle_client_message(clean_pid, raw)
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        await room.remove_human(clean_pid)
