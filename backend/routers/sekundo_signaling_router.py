"""
Sekundo — WebRTC Signaling & Zero-Knowledge Multi-Peer (1:N) Encrypted Relay Router

Lightweight, stateless signaling and E2EE ciphertext relay for Sekundo collaborative rooms
and v3 Capability Blobs (`/signal/share/blob/{blob_id}`).
Mounted at `/signal` on the LogicDefense Unified Gateway so cross-device collaboration works
out-of-the-box in production (`/signal/room/...` and `/signal/share/blob/...`).

Hardening (SEC-08 / Red-Team Wave 0+1):
- C-01: Create-once immutable blobs by default (409 on overwrite); mutable blobs require
        SHA-256 `write_token_hash` at creation and constant-time `X-Sekundo-Write-Token`
        verification (403 on mismatch), preventing Read-Only -> Write escalation.
- H-03: Rate limiting anchored on trusted `request.client.host` (no client-spoofable
        X-Forwarded-For), stale bucket eviction, global 64 MB byte budget (503), SDP/ICE/peer
        bounds, hard room max lifetime (3600s), and read rate limiting on `sync-pull`.
- M-01: 128-bit CSPRNG `room_id`, `host_token` on room creation, and write-once SDP
        offer/answer guard (409) preventing unauthenticated WebRTC MITM hijack.
"""

import asyncio
import hashlib
import hmac
import os
import re
import secrets
import time
from typing import Optional

from fastapi import APIRouter, Header, HTTPException, Request, WebSocket, WebSocketDisconnect
from pydantic import BaseModel

router = APIRouter()

ROOM_TTL = 300
MAX_ROOM_LIFETIME_SECONDS = 3600               # 1 hour hard ceiling even with active polling
DEFAULT_BLOB_TTL_SECONDS = 7 * 24 * 3600       # 7 days default
MAX_BLOB_TTL_SECONDS = 30 * 24 * 3600          # 30 days max
MAX_ENCRYPTED_PACKETS_PER_ROOM = 500
MAX_CIPHER_PACKET_CHARS = 262_144              # 256 KB
MAX_SDP_CHARS = 16_384                         # 16 KB
MAX_ICE_CANDIDATE_CHARS = 1_024                # 1 KB
MAX_ICE_CANDIDATES_PER_ROLE = 32
MAX_PEERS_PER_ROOM = 64
MAX_PEER_ID_CHARS = 64
ACTIVE_PEER_WINDOW_SECONDS = 45

MAX_TOTAL_ROOMS = 1000
MAX_TOTAL_BLOBS = 2000
MAX_TOTAL_RELAY_BYTES = 64 * 1024 * 1024       # 64 MB global memory ceiling (OOMKill guard)
MAX_GAME_ROOMS = 100                           # SEC-05: Strict isolation from Sekundo _rooms
MAX_GAME_WS_PEERS_PER_ROOM = 4
MAX_TOTAL_GAME_EVENT_BYTES = 8 * 1024 * 1024   # 8 MB global ceiling for 1v1 game events
GAME_EVENT_RATE_MAX_WRITES = 120               # per minute per IP (HTTP fallback)
GAME_EVENT_RATE_MAX_READS = 240                # per minute per IP (HTTP fallback)
RATE_LIMIT_WINDOW_SECONDS = 60
RATE_LIMIT_MAX_WRITES_PER_WINDOW = 30
RATE_LIMIT_MAX_READS_PER_WINDOW = 180

SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,64}$")
SHA256_HEX_RE = re.compile(r"^[0-9a-f]{64}$")

_rooms: dict[str, dict] = {}
_blobs: dict[str, dict] = {}
_game_rooms: dict[str, dict] = {}
_game_room_codes: dict[str, dict] = {}
_game_ws_clients: dict[str, dict[str, WebSocket]] = {}
_game_events: dict[str, list[dict]] = {}
_rate_buckets: dict[str, list[float]] = {}
_read_rate_buckets: dict[str, list[float]] = {}
_game_write_buckets: dict[str, list[float]] = {}
_game_read_buckets: dict[str, list[float]] = {}

GAME_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
GAME_CODE_RE = re.compile(r"^[A-Z0-9-]{4,16}$")


def _is_allowed_game_ws_origin(websocket: WebSocket) -> bool:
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


def _current_game_event_bytes() -> int:
    total = 0
    for bucket in _game_events.values():
        for evt in bucket:
            total += len(evt.get("packet_json") or "")
    return total


def _check_game_rate_limit(request: Optional[Request], bucket_map: dict[str, list[float]], max_per_min: int) -> None:
    now = time.time()
    ip = _extract_client_ip(request)
    cutoff = now - RATE_LIMIT_WINDOW_SECONDS
    timestamps = [t for t in bucket_map.get(ip, []) if t > cutoff]
    if len(timestamps) >= max_per_min:
        bucket_map[ip] = timestamps
        raise HTTPException(status_code=429, detail="Rate limit exceeded for game room relay.")
    timestamps.append(now)
    bucket_map[ip] = timestamps


def _extract_client_ip(request: Optional[Request]) -> str:
    """
    Use `request.client.host` directly (resolved by Uvicorn `--proxy-headers` from
    trusted private reverse-proxy CIDRs only). Never trust the leftmost client-controlled
    `X-Forwarded-For` value for rate limiting.
    """
    if request is None:
        return "local"
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _validate_safe_id(raw_id: str, field_name: str = "id") -> str:
    clean = (raw_id or "").strip()
    if not SAFE_ID_RE.match(clean):
        raise HTTPException(status_code=400, detail=f"Invalid {field_name}.")
    return clean


def _current_relay_bytes() -> int:
    total = 0
    for blob in _blobs.values():
        total += len(blob.get("cipher_blob") or "")
    for room in _rooms.values():
        if room.get("offer"):
            total += len(room["offer"].get("sdp") or "")
        if room.get("answer"):
            total += len(room["answer"].get("sdp") or "")
        for p in room.get("encrypted_packets", []):
            total += len(p.get("cipher_packet") or "")
    return total


def _check_write_rate_limit(request: Optional[Request]) -> None:
    now = time.time()
    ip = _extract_client_ip(request)
    cutoff = now - RATE_LIMIT_WINDOW_SECONDS
    timestamps = [t for t in _rate_buckets.get(ip, []) if t > cutoff]
    if len(timestamps) >= RATE_LIMIT_MAX_WRITES_PER_WINDOW:
        _rate_buckets[ip] = timestamps
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded for relay write operations. Please retry in a minute.",
        )
    timestamps.append(now)
    _rate_buckets[ip] = timestamps


def _check_read_rate_limit(request: Optional[Request]) -> None:
    now = time.time()
    ip = _extract_client_ip(request)
    cutoff = now - RATE_LIMIT_WINDOW_SECONDS
    timestamps = [t for t in _read_rate_buckets.get(ip, []) if t > cutoff]
    if len(timestamps) >= RATE_LIMIT_MAX_READS_PER_WINDOW:
        _read_rate_buckets[ip] = timestamps
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded for relay read operations. Please slow down polling.",
        )
    timestamps.append(now)
    _read_rate_buckets[ip] = timestamps


def _cleanup_expired() -> None:
    """Remove expired rooms, capability blobs, and stale rate-limit buckets."""
    now = time.time()
    expired_rooms = [
        rid
        for rid, room in _rooms.items()
        if (now - room.get("last_active_at", room["created_at"]) > ROOM_TTL)
        or (now - room["created_at"] > MAX_ROOM_LIFETIME_SECONDS)
    ]
    for rid in expired_rooms:
        del _rooms[rid]

    expired_game_rooms = [
        rid
        for rid, room in _game_rooms.items()
        if (now - room.get("last_active_at", room["created_at"]) > ROOM_TTL)
        or (now - room["created_at"] > MAX_ROOM_LIFETIME_SECONDS)
    ]
    for rid in expired_game_rooms:
        _game_rooms.pop(rid, None)

    stale_codes = [code for code, meta in _game_room_codes.items() if meta["room_id"] not in _game_rooms]
    for code in stale_codes:
        del _game_room_codes[code]
    stale_ev = [rid for rid in _game_events if rid not in _game_rooms]
    for rid in stale_ev:
        del _game_events[rid]

    expired_blobs = [bid for bid, blob in _blobs.items() if now >= blob["expires_at"]]
    for bid in expired_blobs:
        del _blobs[bid]

    # Evict idle rate-limit buckets so spoofed/churning IPs never leak RAM
    cutoff = now - RATE_LIMIT_WINDOW_SECONDS
    for bucket_map in (_rate_buckets, _read_rate_buckets, _game_write_buckets, _game_read_buckets):
        stale_ips = [ip for ip, ts in bucket_map.items() if not ts or ts[-1] <= cutoff]
        for ip in stale_ips:
            del bucket_map[ip]


class CreateRoomResponse(BaseModel):
    room_id: str
    ttl_seconds: int
    host_token: str


class SDPPayload(BaseModel):
    sdp: str
    type: str


class ICECandidate(BaseModel):
    candidate: str
    sdpMLineIndex: Optional[int] = None
    sdpMid: Optional[str] = None


class EncryptedSyncPushPayload(BaseModel):
    peer_id: str
    packet_kind: str = "DELTA_MUTATION"
    cipher_packet: str


class EncryptedCapabilityBlobPayload(BaseModel):
    cipher_blob: str
    ttl_seconds: Optional[int] = DEFAULT_BLOB_TTL_SECONDS
    write_token_hash: Optional[str] = None
    write_token: Optional[str] = None


@router.post("/room", response_model=CreateRoomResponse)
async def create_room(request: Request):
    """Create an ephemeral signaling room (128-bit ID + host_token). Auto-expires after TTL."""
    _cleanup_expired()
    _check_write_rate_limit(request)

    if len(_rooms) >= MAX_TOTAL_ROOMS:
        raise HTTPException(status_code=503, detail="Relay room capacity reached.")

    room_id = secrets.token_urlsafe(16)
    host_token = secrets.token_urlsafe(24)
    now = time.time()
    _rooms[room_id] = {
        "offer": None,
        "answer": None,
        "host_token_hash": hashlib.sha256(host_token.encode("utf-8")).hexdigest(),
        "candidates_offer": [],
        "candidates_answer": [],
        "encrypted_packets": [],
        "next_seq": 1,
        "peers": {},
        "created_at": now,
        "last_active_at": now,
    }

    return CreateRoomResponse(room_id=room_id, ttl_seconds=ROOM_TTL, host_token=host_token)


@router.post("/room/{room_id}/offer")
async def post_offer(
    room_id: str,
    payload: SDPPayload,
    request: Request,
    x_room_host_token: Optional[str] = Header(None, alias="X-Room-Host-Token"),
):
    _cleanup_expired()
    _check_write_rate_limit(request)
    clean_room_id = _validate_safe_id(room_id, "room_id")
    if clean_room_id not in _rooms:
        raise HTTPException(status_code=404, detail="Room not found or expired.")
    if len(payload.sdp or "") > MAX_SDP_CHARS:
        raise HTTPException(status_code=413, detail="SDP payload exceeds 16 KB limit.")

    room = _rooms[clean_room_id]
    # Write-once guard against unauthenticated SDP MITM overwrite (M-01)
    if room.get("offer") is not None:
        expected_hash = room.get("host_token_hash")
        provided_hash = (
            hashlib.sha256(x_room_host_token.strip().encode("utf-8")).hexdigest()
            if x_room_host_token and x_room_host_token.strip()
            else ""
        )
        if not expected_hash or not hmac.compare_digest(provided_hash, expected_hash):
            raise HTTPException(
                status_code=409,
                detail="SDP offer already registered for this room.",
            )

    room["offer"] = {"sdp": payload.sdp, "type": payload.type}
    room["last_active_at"] = time.time()
    return {"status": "offer_stored"}


@router.get("/room/{room_id}/offer")
async def get_offer(room_id: str, request: Request):
    _cleanup_expired()
    _check_read_rate_limit(request)
    clean_room_id = _validate_safe_id(room_id, "room_id")
    if clean_room_id not in _rooms:
        raise HTTPException(status_code=404, detail="Room not found or expired.")
    offer = _rooms[clean_room_id].get("offer")
    if not offer:
        raise HTTPException(status_code=204, detail="No offer yet.")
    return offer


@router.post("/room/{room_id}/answer")
async def post_answer(room_id: str, payload: SDPPayload, request: Request):
    _cleanup_expired()
    _check_write_rate_limit(request)
    clean_room_id = _validate_safe_id(room_id, "room_id")
    if clean_room_id not in _rooms:
        raise HTTPException(status_code=404, detail="Room not found or expired.")
    if len(payload.sdp or "") > MAX_SDP_CHARS:
        raise HTTPException(status_code=413, detail="SDP payload exceeds 16 KB limit.")

    room = _rooms[clean_room_id]
    if room.get("answer") is not None:
        raise HTTPException(status_code=409, detail="SDP answer already registered for this room.")

    room["answer"] = {"sdp": payload.sdp, "type": payload.type}
    room["last_active_at"] = time.time()
    return {"status": "answer_stored"}


@router.get("/room/{room_id}/answer")
async def get_answer(room_id: str, request: Request):
    _cleanup_expired()
    _check_read_rate_limit(request)
    clean_room_id = _validate_safe_id(room_id, "room_id")
    if clean_room_id not in _rooms:
        raise HTTPException(status_code=404, detail="Room not found or expired.")
    answer = _rooms[clean_room_id].get("answer")
    if not answer:
        raise HTTPException(status_code=204, detail="No answer yet.")
    return answer


@router.post("/room/{room_id}/candidate/{role}")
@router.post("/room/{room_id}/candidates/{role}")
async def post_candidate(
    room_id: str,
    role: str,
    candidate: ICECandidate,
    request: Request,
    x_room_host_token: Optional[str] = Header(None, alias="X-Room-Host-Token"),
):
    _cleanup_expired()
    _check_write_rate_limit(request)
    clean_room_id = _validate_safe_id(room_id, "room_id")
    if clean_room_id not in _rooms:
        raise HTTPException(status_code=404, detail="Room not found or expired.")
    if role not in ("offer", "answer"):
        raise HTTPException(status_code=400, detail="Role must be 'offer' or 'answer'.")
    if len(candidate.candidate or "") > MAX_ICE_CANDIDATE_CHARS:
        raise HTTPException(status_code=413, detail="ICE candidate exceeds 1 KB limit.")

    room = _rooms[clean_room_id]
    # MED-01 Fix: Host ICE candidates (role='offer') require a valid X-Room-Host-Token
    # to prevent unauthenticated ICE slot exhaustion (DoS) or candidate injection.
    if role == "offer":
        expected_hash = room.get("host_token_hash")
        provided_hash = (
            hashlib.sha256(x_room_host_token.strip().encode("utf-8")).hexdigest()
            if x_room_host_token and x_room_host_token.strip()
            else ""
        )
        if not expected_hash or not provided_hash or not hmac.compare_digest(provided_hash, expected_hash):
            raise HTTPException(
                status_code=403,
                detail="Host token required to register offer ICE candidates.",
            )

    bucket = room[f"candidates_{role}"]
    if len(bucket) >= MAX_ICE_CANDIDATES_PER_ROLE:
        raise HTTPException(status_code=429, detail="Maximum ICE candidates reached for this room.")

    bucket.append(candidate.model_dump())
    room["last_active_at"] = time.time()
    return {"status": "candidate_stored"}


@router.get("/room/{room_id}/candidates/{role}")
async def get_candidates(room_id: str, role: str, request: Request):
    _cleanup_expired()
    _check_read_rate_limit(request)
    clean_room_id = _validate_safe_id(room_id, "room_id")
    if clean_room_id not in _rooms:
        raise HTTPException(status_code=404, detail="Room not found or expired.")
    if role not in ("offer", "answer"):
        raise HTTPException(status_code=400, detail="Role must be 'offer' or 'answer'.")
    return {"candidates": _rooms[clean_room_id].get(f"candidates_{role}", [])}


@router.post("/room/{room_id}/sync-push")
async def post_encrypted_sync_packet(
    room_id: str,
    payload: EncryptedSyncPushPayload,
    request: Request,
):
    """
    Zero-Knowledge Multi-Peer (1:N) Encrypted Relay Push.
    Accepts ONLY AES-256-GCM encrypted packets (`SEKUNDO_COLLAB_v2:`, `SEKUNDO_ENC_DELTA_v2:`, `SEKUNDO_CAP_v3:`).
    """
    _cleanup_expired()
    _check_write_rate_limit(request)
    clean_room_id = _validate_safe_id(room_id, "room_id")

    clean_peer_id = (payload.peer_id or "").strip()[:MAX_PEER_ID_CHARS]
    if not clean_peer_id:
        raise HTTPException(status_code=400, detail="Invalid peer_id.")

    cipher = (payload.cipher_packet or "").strip()
    if len(cipher) > MAX_CIPHER_PACKET_CHARS:
        raise HTTPException(
            status_code=413,
            detail="Encrypted packet exceeds maximum allowed relay size (256 KB).",
        )
    if not (
        cipher.startswith("SEKUNDO_COLLAB_v2:")
        or cipher.startswith("SEKUNDO_ENC_DELTA_v2:")
        or cipher.startswith("SEKUNDO_CAP_v3:")
        or cipher.startswith("v2.")
    ):
        raise HTTPException(
            status_code=400,
            detail="Zero-Knowledge violation: only AES-256-GCM encrypted packets are accepted.",
        )

    if _current_relay_bytes() + len(cipher) > MAX_TOTAL_RELAY_BYTES:
        raise HTTPException(status_code=503, detail="Global relay memory ceiling reached.")

    now = time.time()
    if clean_room_id not in _rooms:
        if len(_rooms) >= MAX_TOTAL_ROOMS:
            raise HTTPException(status_code=503, detail="Relay room capacity reached.")
        _rooms[clean_room_id] = {
            "offer": None,
            "answer": None,
            "host_token_hash": None,
            "candidates_offer": [],
            "candidates_answer": [],
            "encrypted_packets": [],
            "next_seq": 1,
            "peers": {},
            "created_at": now,
            "last_active_at": now,
        }

    room = _rooms[clean_room_id]
    room["last_active_at"] = now

    # Bound peer map and evict stale peers
    room["peers"] = {
        pid: ts for pid, ts in room["peers"].items() if now - ts <= ACTIVE_PEER_WINDOW_SECONDS * 2
    }
    if clean_peer_id not in room["peers"] and len(room["peers"]) >= MAX_PEERS_PER_ROOM:
        raise HTTPException(status_code=429, detail="Maximum peer capacity reached for this room.")
    room["peers"][clean_peer_id] = now

    seq = room["next_seq"]
    room["next_seq"] = seq + 1

    entry = {
        "seq": seq,
        "peer_id": clean_peer_id,
        "packet_kind": (payload.packet_kind or "DELTA_MUTATION")[:32],
        "cipher_packet": cipher,
        "received_at": now,
    }
    room["encrypted_packets"].append(entry)
    if len(room["encrypted_packets"]) > MAX_ENCRYPTED_PACKETS_PER_ROOM:
        room["encrypted_packets"] = room["encrypted_packets"][-MAX_ENCRYPTED_PACKETS_PER_ROOM:]

    active_peers = [
        pid for pid, last_ts in room["peers"].items() if now - last_ts <= ACTIVE_PEER_WINDOW_SECONDS
    ]
    return {
        "status": "packet_relayed",
        "seq": seq,
        "active_peer_count": len(active_peers),
    }


@router.get("/room/{room_id}/sync-pull")
async def get_encrypted_sync_packets(
    room_id: str,
    request: Request,
    since_seq: int = 0,
    peer_id: Optional[str] = None,
):
    """
    Zero-Knowledge Multi-Peer (1:N) Encrypted Relay Pull.
    """
    _cleanup_expired()
    _check_read_rate_limit(request)
    clean_room_id = _validate_safe_id(room_id, "room_id")

    if clean_room_id not in _rooms:
        return {
            "packets": [],
            "latest_seq": 0,
            "active_peer_count": 0,
        }

    now = time.time()
    room = _rooms[clean_room_id]
    room["last_active_at"] = now
    if peer_id:
        clean_peer = peer_id.strip()[:MAX_PEER_ID_CHARS]
        if clean_peer and (clean_peer in room["peers"] or len(room["peers"]) < MAX_PEERS_PER_ROOM):
            room["peers"][clean_peer] = now

    packets = [p for p in room.get("encrypted_packets", []) if p["seq"] > since_seq]
    latest_seq = (room.get("next_seq", 1) - 1) if room.get("encrypted_packets") else 0
    active_peers = [
        pid for pid, last_ts in room.get("peers", {}).items() if now - last_ts <= ACTIVE_PEER_WINDOW_SECONDS
    ]

    return {
        "packets": packets,
        "latest_seq": latest_seq,
        "active_peer_count": len(active_peers),
    }


@router.put("/share/blob/{blob_id}")
async def put_capability_blob(
    blob_id: str,
    payload: EncryptedCapabilityBlobPayload,
    request: Request,
    x_sekundo_write_token: Optional[str] = Header(None, alias="X-Sekundo-Write-Token"),
):
    """
    Stores an opaque AES-256-GCM encrypted capability blob (`SEKUNDO_CAP_v3:...`).
    The server never sees the decryption key (`#r`) or signing seed (`&w`).

    Security (C-01):
    - Creating a blob without `write_token_hash` marks it **create-once immutable**
      (subsequent PUTs fail with 409 Conflict — Read-Only holders cannot tamper or expire it).
    - Creating a mutable (`edit`) blob binds a SHA-256 `write_token_hash` derived from `#w`;
      subsequent PUTs MUST prove possession via `X-Sekundo-Write-Token` (or `payload.write_token`)
      verified with `hmac.compare_digest` (403 Forbidden otherwise).
    """
    _cleanup_expired()
    _check_write_rate_limit(request)
    clean_id = _validate_safe_id(blob_id, "blob_id")

    cipher = (payload.cipher_blob or "").strip()
    if len(cipher) > MAX_CIPHER_PACKET_CHARS:
        raise HTTPException(
            status_code=413,
            detail="Encrypted capability blob exceeds maximum allowed size (256 KB).",
        )
    if not (cipher.startswith("SEKUNDO_CAP_v3:") or cipher.startswith("v2.")):
        raise HTTPException(
            status_code=400,
            detail="Zero-Knowledge violation: capability blob must be encrypted (SEKUNDO_CAP_v3:).",
        )

    existing = _blobs.get(clean_id)
    now = time.time()

    if existing is not None:
        # C-01 enforcement: never allow unauthenticated overwrite of an existing capability blob
        expected_hash = existing.get("write_token_hash")
        if not expected_hash:
            raise HTTPException(
                status_code=409,
                detail="Capability blob is immutable (read-only); overwrite rejected.",
            )
        provided_token = (x_sekundo_write_token or payload.write_token or "").strip()
        if not provided_token:
            raise HTTPException(
                status_code=403,
                detail="Missing X-Sekundo-Write-Token required to update this capability blob.",
            )
        provided_hash = hashlib.sha256(provided_token.encode("utf-8")).hexdigest()
        if not hmac.compare_digest(provided_hash, expected_hash):
            raise HTTPException(
                status_code=403,
                detail="Invalid X-Sekundo-Write-Token for this capability blob.",
            )

        delta_bytes = len(cipher) - len(existing.get("cipher_blob") or "")
        if delta_bytes > 0 and _current_relay_bytes() + delta_bytes > MAX_TOTAL_RELAY_BYTES:
            raise HTTPException(status_code=503, detail="Global relay memory ceiling reached.")

        existing["cipher_blob"] = cipher
        existing["updated_at"] = now
        return {
            "status": "blob_updated",
            "blob_id": clean_id,
            "expires_at": existing["expires_at"],
            "ttl_seconds": max(1, int(existing["expires_at"] - now)),
        }

    # New blob creation
    if len(_blobs) >= MAX_TOTAL_BLOBS:
        raise HTTPException(status_code=503, detail="Relay blob storage ceiling reached.")
    if _current_relay_bytes() + len(cipher) > MAX_TOTAL_RELAY_BYTES:
        raise HTTPException(status_code=503, detail="Global relay memory ceiling reached.")

    raw_ttl = payload.ttl_seconds if payload.ttl_seconds is not None else DEFAULT_BLOB_TTL_SECONDS
    if raw_ttl <= 0:
        raise HTTPException(status_code=400, detail="ttl_seconds must be positive.")
    ttl = min(int(raw_ttl), MAX_BLOB_TTL_SECONDS)

    write_hash: Optional[str] = None
    if payload.write_token_hash:
        cand_hash = payload.write_token_hash.strip().lower()
        if not SHA256_HEX_RE.match(cand_hash):
            raise HTTPException(status_code=400, detail="Invalid write_token_hash (expected 64-char SHA-256 hex).")
        write_hash = cand_hash

    expires_at = now + ttl
    _blobs[clean_id] = {
        "blob_id": clean_id,
        "cipher_blob": cipher,
        "write_token_hash": write_hash,
        "created_at": now,
        "expires_at": expires_at,
    }

    return {
        "status": "blob_stored",
        "blob_id": clean_id,
        "expires_at": expires_at,
        "ttl_seconds": ttl,
        "mutable": bool(write_hash),
    }


@router.get("/share/blob/{blob_id}")
async def get_capability_blob(blob_id: str, request: Request):
    """
    Retrieves an opaque encrypted capability blob if it exists and has not expired.
    Never exposes internal `write_token_hash` metadata.
    """
    _cleanup_expired()
    _check_read_rate_limit(request)
    clean_id = _validate_safe_id(blob_id, "blob_id")
    blob = _blobs.get(clean_id)
    if not blob:
        raise HTTPException(status_code=404, detail="Capability blob not found or expired.")
    return {
        "blob_id": blob["blob_id"],
        "cipher_blob": blob["cipher_blob"],
        "created_at": blob["created_at"],
        "expires_at": blob["expires_at"],
    }


class CreateGameRoomRequest(BaseModel):
    game_slug: str = "logic-ascension"
    seed: Optional[str] = None
    host_nickname: Optional[str] = "Anfitrião"


@router.post("/game-room")
async def create_game_room(payload: CreateGameRoomRequest, request: Request):
    """
    Creates an ephemeral 1v1 game room addressable by a human-friendly short code
    (e.g. `HEISS-7K2M`) strictly isolated from Sekundo's encrypted `_rooms` store (SEC-05).
    """
    _cleanup_expired()
    _check_write_rate_limit(request)

    if len(_game_rooms) >= MAX_GAME_ROOMS:
        raise HTTPException(status_code=503, detail="Game room capacity reached.")

    room_id = f"gm_{secrets.token_urlsafe(14)}"
    host_token = secrets.token_urlsafe(24)
    now = time.time()

    short_code = ""
    for _ in range(12):
        suffix = "".join(secrets.choice(GAME_CODE_ALPHABET) for _ in range(4))
        candidate = f"HEISS-{suffix}"
        if candidate not in _game_room_codes:
            short_code = candidate
            break
    if not short_code:
        raise HTTPException(status_code=503, detail="Could not allocate unique game room code.")

    clean_slug = re.sub(r"[^a-z0-9-]", "", (payload.game_slug or "logic-ascension").lower())[:32] or "logic-ascension"
    clean_seed = re.sub(r"[^A-Za-z0-9_.:-]", "", (payload.seed or f"duel-{secrets.token_hex(4)}")[:64])
    clean_nick = (payload.host_nickname or "Anfitrião").strip()[:20] or "Anfitrião"

    _game_rooms[room_id] = {
        "host_token_hash": hashlib.sha256(host_token.encode("utf-8")).hexdigest(),
        "next_seq": 1,
        "created_at": now,
        "last_active_at": now,
    }
    _game_room_codes[short_code] = {
        "room_id": room_id,
        "game_slug": clean_slug,
        "seed": clean_seed,
        "host_nickname": clean_nick,
        "created_at": now,
    }

    return {
        "short_code": short_code,
        "room_id": room_id,
        "host_token": host_token,
        "game_slug": clean_slug,
        "seed": clean_seed,
        "ttl_seconds": ROOM_TTL,
    }


@router.get("/game-room/{short_code}")
async def resolve_game_room(short_code: str, request: Request):
    """Resolves a human-friendly room code (`HEISS-XXXX` or `XXXX`) to its active room metadata."""
    _cleanup_expired()
    _check_read_rate_limit(request)

    raw = (short_code or "").strip().upper()
    if len(raw) == 4 and GAME_CODE_RE.match(raw):
        raw = f"HEISS-{raw}"
    if not GAME_CODE_RE.match(raw):
        raise HTTPException(status_code=400, detail="Código de sala inválido.")

    meta = _game_room_codes.get(raw)
    if not meta or meta["room_id"] not in _game_rooms:
        raise HTTPException(status_code=404, detail="Sala de jogo não encontrada ou expirada.")

    _game_rooms[meta["room_id"]]["last_active_at"] = time.time()
    return {
        "short_code": raw,
        "room_id": meta["room_id"],
        "game_slug": meta["game_slug"],
        "seed": meta["seed"],
        "host_nickname": meta["host_nickname"],
    }


class GameEventPushPayload(BaseModel):
    peer_id: str
    packet_json: str


@router.post("/game-room/{room_id}/events")
async def push_game_event(room_id: str, payload: GameEventPushPayload, request: Request):
    """
    Lightweight HTTP fallback relay specifically for Heiss-Lab Arcade game rooms
    (strictly isolated from Sekundo `_rooms`, rate-limited, and memory-bounded — SEC-05).
    """
    _cleanup_expired()
    _check_game_rate_limit(request, _game_write_buckets, GAME_EVENT_RATE_MAX_WRITES)
    clean_room_id = _validate_safe_id(room_id, "room_id")
    if clean_room_id not in _game_rooms:
        raise HTTPException(status_code=404, detail="Sala de jogo não encontrada ou expirada.")
    if len(payload.packet_json or "") > 16_384:
        raise HTTPException(status_code=413, detail="Pacote de jogo excede 16 KB.")
    if _current_game_event_bytes() + len(payload.packet_json or "") > MAX_TOTAL_GAME_EVENT_BYTES:
        raise HTTPException(status_code=503, detail="Global game event relay memory ceiling reached.")

    room = _game_rooms[clean_room_id]
    room["last_active_at"] = time.time()
    bucket = _game_events.setdefault(clean_room_id, [])
    seq = room["next_seq"]
    room["next_seq"] = seq + 1
    evt = {
        "seq": seq,
        "peer_id": (payload.peer_id or "")[:64],
        "packet_json": payload.packet_json,
    }
    bucket.append(evt)
    if len(bucket) > 120:
        del bucket[:-120]

    # Fan out to connected WebSocket peers with bounded timeout
    ws_map = _game_ws_clients.get(clean_room_id, {})
    for pid, ws in list(ws_map.items()):
        if pid == evt["peer_id"]:
            continue
        try:
            await asyncio.wait_for(ws.send_text(payload.packet_json), timeout=0.35)
        except Exception:
            ws_map.pop(pid, None)

    return {"status": "ok", "seq": seq}


@router.get("/game-room/{room_id}/events")
async def pull_game_events(room_id: str, request: Request, since_seq: int = 0):
    """HTTP fallback poll for game room events when WebSocket is blocked by firewall."""
    _cleanup_expired()
    _check_game_rate_limit(request, _game_read_buckets, GAME_EVENT_RATE_MAX_READS)
    clean_room_id = _validate_safe_id(room_id, "room_id")
    if clean_room_id not in _game_rooms:
        return {"events": [], "latest_seq": 0}
    _game_rooms[clean_room_id]["last_active_at"] = time.time()
    bucket = _game_events.get(clean_room_id, [])
    out = [e for e in bucket if e["seq"] > since_seq]
    latest = bucket[-1]["seq"] if bucket else since_seq
    return {"events": out, "latest_seq": latest}


@router.websocket("/game-ws/{room_id}/{peer_id}")
async def game_room_websocket(websocket: WebSocket, room_id: str, peer_id: str):
    """
    Sub-20ms real-time WebSocket relay for 1v1 N64 Split-Screen Duels & Co-op.
    Hardened (SEC-05): isolated to `_game_rooms`, Origin check, max peers per room,
    per-peer message rate limit, global byte ceiling, and bounded send timeouts.
    """
    if not _is_allowed_game_ws_origin(websocket):
        await websocket.close(code=4403)
        return

    clean_room_id = (room_id or "").strip()
    clean_peer_id = (peer_id or "").strip()[:64]
    if not SAFE_ID_RE.match(clean_room_id) or clean_room_id not in _game_rooms or not clean_peer_id:
        await websocket.close(code=4404)
        return

    ws_map = _game_ws_clients.setdefault(clean_room_id, {})
    if clean_peer_id not in ws_map and len(ws_map) >= MAX_GAME_WS_PEERS_PER_ROOM:
        await websocket.close(code=4403)
        return

    await websocket.accept()
    ws_map[clean_peer_id] = websocket

    # Replay last 12 events from other peers so newly joined guest/host syncs immediately
    for evt in _game_events.get(clean_room_id, [])[-12:]:
        if evt["peer_id"] != clean_peer_id:
            try:
                await asyncio.wait_for(websocket.send_text(evt["packet_json"]), timeout=0.35)
            except Exception:
                break

    msg_win_start = time.monotonic()
    msg_win_count = 0
    try:
        while True:
            text = await websocket.receive_text()
            if len(text) > 16_384:
                continue
            now_m = time.monotonic()
            if now_m - msg_win_start >= 1.0:
                msg_win_start = now_m
                msg_win_count = 0
            msg_win_count += 1
            if msg_win_count > 40:
                continue

            room = _game_rooms.get(clean_room_id)
            if not room:
                break
            room["last_active_at"] = time.time()

            # Store in ring buffer only within global game memory budget
            if _current_game_event_bytes() + len(text) <= MAX_TOTAL_GAME_EVENT_BYTES:
                bucket = _game_events.setdefault(clean_room_id, [])
                seq = room["next_seq"]
                room["next_seq"] = seq + 1
                bucket.append({"seq": seq, "peer_id": clean_peer_id, "packet_json": text})
                if len(bucket) > 120:
                    del bucket[:-120]

            # Broadcast instantly to other peers in the room with bounded timeout
            for other_id, other_ws in list(ws_map.items()):
                if other_id == clean_peer_id:
                    continue
                try:
                    await asyncio.wait_for(other_ws.send_text(text), timeout=0.35)
                except Exception:
                    ws_map.pop(other_id, None)
    except WebSocketDisconnect:
        pass
    finally:
        if ws_map.get(clean_peer_id) is websocket:
            ws_map.pop(clean_peer_id, None)
        if not ws_map:
            _game_ws_clients.pop(clean_room_id, None)
