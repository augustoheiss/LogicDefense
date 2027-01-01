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
import os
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
MAX_ACTIVE_ROOMS_PER_IP = 4
RESERVED_PRIVATE_SLOTS = 2
RATE_LIMIT_WINDOW_SEC = 60
RATE_LIMIT_MAX_CREATES = 6
RATE_LIMIT_MAX_RESOLVES = 30

SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,64}$")
CODE_RE = re.compile(r"^[A-Z0-9-]{4,16}$")

_pvp_rooms: dict[str, PvPRoomInstance] = {}
_pvp_codes: dict[str, str] = {}
_create_buckets: dict[str, list[float]] = {}
_resolve_buckets: dict[str, list[float]] = {}


def _is_allowed_ws_origin(websocket: WebSocket) -> bool:
    """In production, block cross-site WebSocket abuse from unauthorized third-party origins."""
    env = (os.getenv("ENVIRONMENT") or "").strip().lower()
    if env != "production":
        return True
    origin = (websocket.headers.get("origin") or "").strip().rstrip("/")
    if not origin:
        return True
    raw = (os.getenv("CORS_ALLOWED_ORIGINS") or "").strip()
    if raw and raw != "*":
        allowed = {o.strip().rstrip("/") for o in raw.split(",") if o.strip()}
    else:
        allowed = {
            "https://heisslab.com.br",
            "https://www.heisslab.com.br",
            "https://sekundo.heisslab.com.br",
            "https://api.heisslab.com.br",
        }
    return origin in allowed


def _evict_stale_buckets(bucket_map: dict[str, list[float]], cutoff: float) -> None:
    if len(bucket_map) > 1000:
        stale = [k for k, v in bucket_map.items() if not v or v[-1] <= cutoff]
        for k in stale:
            bucket_map.pop(k, None)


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


def _enforce_create_rate(request: Optional[Request]) -> str:
    now = time.time()
    ip = _client_ip(request)
    cutoff = now - RATE_LIMIT_WINDOW_SEC
    _evict_stale_buckets(_create_buckets, cutoff)
    hits = [t for t in _create_buckets.get(ip, []) if t > cutoff]
    if len(hits) >= RATE_LIMIT_MAX_CREATES:
        _create_buckets[ip] = hits
        raise HTTPException(status_code=429, detail="Muitas salas PvP criadas em sequência. Aguarde um minuto.")
    active_by_ip = sum(1 for r in _pvp_rooms.values() if not r._closed and r.creator_ip == ip)
    if active_by_ip >= MAX_ACTIVE_ROOMS_PER_IP:
        raise HTTPException(status_code=429, detail="Limite de salas PvP simultâneas por rede atingido.")
    hits.append(now)
    _create_buckets[ip] = hits
    return ip


def _enforce_resolve_rate(request: Optional[Request]) -> None:
    now = time.time()
    ip = _client_ip(request)
    cutoff = now - RATE_LIMIT_WINDOW_SEC
    _evict_stale_buckets(_resolve_buckets, cutoff)
    hits = [t for t in _resolve_buckets.get(ip, []) if t > cutoff]
    if len(hits) >= RATE_LIMIT_MAX_RESOLVES:
        _resolve_buckets[ip] = hits
        raise HTTPException(status_code=429, detail="Muitas consultas de código de sala. Aguarde um minuto.")
    hits.append(now)
    _resolve_buckets[ip] = hits


class CreatePvPRoomRequest(BaseModel):
    host_nickname: Optional[str] = Field(default="Arqueiro", max_length=24)
    preset: str = Field(default="5v5", max_length=24)
    fill_bots: bool = Field(default=True)
    is_private: bool = Field(default=True)
    duration_sec: int = Field(default=int(DEFAULT_MATCH_DURATION_SEC), ge=60, le=360)


class QuickPlayRequest(BaseModel):
    nickname: Optional[str] = Field(default="Arqueiro", max_length=24)
    fill_bots: bool = Field(default=True)
    preset: str = Field(default="5v5", max_length=24)


def _allocate_short_code(length: int = 4) -> str:
    for _ in range(16):
        suffix = "".join(secrets.choice(SHORT_CODE_ALPHABET) for _ in range(length))
        cand = f"HEISS-{suffix}"
        if cand not in _pvp_codes:
            return cand
    raise HTTPException(status_code=503, detail="Não foi possível alocar código de sala.")


@router.post("/rooms")
async def create_pvp_room(payload: CreatePvPRoomRequest, request: Request):
    """Creates a new authoritative Logic Ascension PvP room (private or public)."""
    _cleanup_closed_rooms()
    creator_ip = _enforce_create_rate(request)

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
    # SEC-06: Private classroom rooms receive 6-char high-entropy codes (~887M combinations)
    short_code = _allocate_short_code(6 if payload.is_private else 4)
    room_id = f"pvp_{secrets.token_urlsafe(12)}"
    host_token = secrets.token_urlsafe(20)
    room = PvPRoomInstance(
        room_id=room_id,
        short_code=short_code,
        host_token=host_token,
        host_nickname=clean_nick,
        preset=preset,
        fill_bots=payload.fill_bots,
        is_private=payload.is_private,
        is_quickplay=False,
        duration_sec=float(payload.duration_sec),
        creator_ip=creator_ip,
        on_reap=_reap_room,
    )
    _pvp_rooms[room_id] = room
    _pvp_codes[short_code] = room_id
    room.ensure_loop_running()

    return {
        **room.summary(),
        "host_token": host_token,
    }


@router.post("/quickplay")
async def quickplay_matchmaking(payload: QuickPlayRequest, request: Request):
    """
    Random Online Matchmaking ("Partida Rápida"):
      1. Finds the best open public room (`is_private=False`) matching `fill_bots`:
         - Priority 1: Lobby/Loading with real humans waiting (groups humans together!)
         - Priority 2: Live `playing` arena with free human slot or replaceable Bot (`rem >= 45s`, cores >= 200 HP)
      2. If none exists, creates a new public Quick Play room (`auto_start` 8s mini-lobby)!
    """
    _cleanup_closed_rooms()
    try:
        clean_nick = sanitize_nickname(payload.nickname)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    now = time.monotonic()
    best_room: Optional[PvPRoomInstance] = None
    best_score: tuple[int, int, float] = (-1, -1, -1.0)

    for candidate in _pvp_rooms.values():
        ok, score = candidate.can_accept_quickplay(fill_bots=payload.fill_bots, now=now)
        if ok and score > best_score:
            best_score = score
            best_room = candidate

    if best_room is not None:
        action = "joined_live" if best_room.state == "playing" else "joined_lobby"
        return {
            **best_room.summary(now),
            "action": action,
        }

    # No eligible public room -> create a fresh public Quick Play room (reserving private slots for classrooms!)
    creator_ip = _enforce_create_rate(request)
    public_count = sum(1 for r in _pvp_rooms.values() if not r.is_private and not r._closed)
    if len(_pvp_rooms) >= MAX_PVP_ROOMS or public_count >= max(1, MAX_PVP_ROOMS - RESERVED_PRIVATE_SLOTS):
        raise HTTPException(
            status_code=503,
            detail="Todas as arenas públicas estão lotadas no momento. Tente novamente em instantes.",
        )

    preset = payload.preset if payload.preset in ("3v3", "5v5") else "5v5"
    short_code = _allocate_short_code(4)
    room_id = f"pvp_{secrets.token_urlsafe(12)}"
    host_token = secrets.token_urlsafe(20)
    room = PvPRoomInstance(
        room_id=room_id,
        short_code=short_code,
        host_token=host_token,
        host_nickname=clean_nick,
        preset=preset,
        fill_bots=payload.fill_bots,
        is_private=False,
        is_quickplay=True,
        duration_sec=float(DEFAULT_MATCH_DURATION_SEC),
        creator_ip=creator_ip,
        on_reap=_reap_room,
    )
    _pvp_rooms[room_id] = room
    _pvp_codes[short_code] = room_id
    room.ensure_loop_running()

    return {
        **room.summary(now),
        "action": "created_new",
    }


@router.get("/rooms")
async def list_open_pvp_rooms():
    """Lists active PUBLIC joinable PvP rooms (private rooms are hidden from public browsing)."""
    _cleanup_closed_rooms()
    out = [
        r.summary()
        for r in _pvp_rooms.values()
        if not r._closed
        and not r.is_private
        and r.state in ("lobby", "loading", "playing")
        and r.human_count() < r.max_players()
    ]
    public_humans = sum(r.human_count() for r in _pvp_rooms.values() if not r._closed and not r.is_private)
    return {
        "rooms": out,
        "active_rooms": len(_pvp_rooms),
        "public_humans_online": public_humans,
        "max_rooms": MAX_PVP_ROOMS,
    }


@router.get("/rooms/{short_code}")
async def resolve_pvp_room(short_code: str, request: Request):
    """Resolves a short code (`HEISS-XXXX` / `HEISS-XXXXXX` or suffix) to an active PvP room."""
    _cleanup_closed_rooms()
    _enforce_resolve_rate(request)
    raw = (short_code or "").strip().upper()
    if len(raw) in (4, 6) and "-" not in raw and CODE_RE.match(raw):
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
    secret: str = Query(default=""),
    host_token: str = Query(default=""),
):
    """Authoritative 15 Hz real-time WebSocket endpoint for Logic Ascension PvP."""
    _cleanup_closed_rooms()
    if not _is_allowed_ws_origin(websocket):
        await websocket.close(code=4403)
        return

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
    joined = False
    try:
        await room.add_human(
            peer_id=clean_pid,
            nickname=clean_nick,
            send_fn=websocket.send_text,
            preferred_team=team if team in ("auto", "solar", "obsidian") else "auto",
            peer_secret=secret or None,
            host_token=host_token or None,
            require_secret=True,
        )
        joined = True
    except PermissionError:
        await websocket.close(code=4403)
        return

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
        if joined:
            await room.remove_human(clean_pid)
