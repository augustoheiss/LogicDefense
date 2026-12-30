"""
Sekundo — WebRTC Signaling & Zero-Knowledge Multi-Peer (1:N) Encrypted Relay Router

Lightweight, stateless signaling and E2EE ciphertext relay for Sekundo collaborative rooms
and v3 Capability Blobs (`/signal/share/blob/{blob_id}`).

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

import hashlib
import hmac
import re
import secrets
import time
from typing import Literal, Optional

from fastapi import APIRouter, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field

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
MAX_BLOBS_PER_IP = 64                          # Per-IP cap so 1 IP cannot exhaust global 30-day blob budget (HIGH-05)
MAX_BLOB_BYTES_PER_IP = 4 * 1024 * 1024        # 4 MB per IP
MAX_ROOMS_PER_IP = 16                          # Per-IP cap on sync rooms created (CRIT-02)
MAX_ROOM_BYTES_PER_IP = 2 * 1024 * 1024        # 2 MB per IP across sync rooms (CRIT-02)
MAX_RATE_BUCKETS = 10_000
RATE_LIMIT_WINDOW_SECONDS = 60
RATE_LIMIT_MAX_WRITES_PER_WINDOW = 30
RATE_LIMIT_MAX_READS_PER_WINDOW = 180

SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,64}$")
SHA256_HEX_RE = re.compile(r"^[0-9a-f]{64}$")

_rooms: dict[str, dict] = {}
_blobs: dict[str, dict] = {}
_rate_buckets: dict[str, list[float]] = {}
_read_rate_buckets: dict[str, list[float]] = {}


def _extract_client_ip(request: Optional[Request]) -> str:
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


def _utf8_len(val: Optional[str]) -> int:
    return len((val or "").encode("utf-8"))


def _current_relay_bytes() -> int:
    total = 0
    for blob in _blobs.values():
        total += _utf8_len(blob.get("cipher_blob"))
    for room in _rooms.values():
        if room.get("offer"):
            total += _utf8_len(room["offer"].get("sdp")) + _utf8_len(room["offer"].get("type"))
        if room.get("answer"):
            total += _utf8_len(room["answer"].get("sdp")) + _utf8_len(room["answer"].get("type"))
        for role_key in ("candidates_offer", "candidates_answer"):
            for cand in room.get(role_key, []):
                total += _utf8_len(cand.get("candidate")) + _utf8_len(cand.get("sdpMid"))
        for p in room.get("encrypted_packets", []):
            total += _utf8_len(p.get("cipher_packet"))
    return total


def _check_write_rate_limit(request: Optional[Request]) -> None:
    now = time.time()
    ip = _extract_client_ip(request)
    if ip not in _rate_buckets and len(_rate_buckets) >= MAX_RATE_BUCKETS:
        raise HTTPException(status_code=503, detail="Rate-limit tracker capacity reached.")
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
    if ip not in _read_rate_buckets and len(_read_rate_buckets) >= MAX_RATE_BUCKETS:
        raise HTTPException(status_code=503, detail="Rate-limit tracker capacity reached.")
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
    now = time.time()
    expired_rooms = [
        rid
        for rid, room in _rooms.items()
        if (now - room.get("last_active_at", room["created_at"]) > ROOM_TTL)
        or (now - room["created_at"] > MAX_ROOM_LIFETIME_SECONDS)
    ]
    for rid in expired_rooms:
        del _rooms[rid]

    expired_blobs = [bid for bid, blob in _blobs.items() if now >= blob["expires_at"]]
    for bid in expired_blobs:
        del _blobs[bid]

    cutoff = now - RATE_LIMIT_WINDOW_SECONDS
    for bucket_map in (_rate_buckets, _read_rate_buckets):
        stale_ips = [ip for ip, ts in bucket_map.items() if not ts or ts[-1] <= cutoff]
        for ip in stale_ips:
            del bucket_map[ip]


class CreateRoomResponse(BaseModel):
    room_id: str
    ttl_seconds: int
    host_token: str


class SDPPayload(BaseModel):
    sdp: str
    type: Literal["offer", "answer", "pranswer", "rollback"]


class ICECandidate(BaseModel):
    candidate: str
    sdpMLineIndex: Optional[int] = Field(default=None, ge=0, le=1024)
    sdpMid: Optional[str] = Field(default=None, max_length=64)


class EncryptedSyncPushPayload(BaseModel):
    peer_id: str = Field(max_length=128)
    packet_kind: str = Field(default="DELTA_MUTATION", max_length=64)
    cipher_packet: str


class EncryptedCapabilityBlobPayload(BaseModel):
    cipher_blob: str
    ttl_seconds: Optional[int] = DEFAULT_BLOB_TTL_SECONDS
    write_token_hash: Optional[str] = Field(default=None, max_length=128)
    write_token: Optional[str] = Field(default=None, max_length=256)


@router.post("/room", response_model=CreateRoomResponse)
async def create_room(request: Request):
    _cleanup_expired()
    _check_write_rate_limit(request)

    if len(_rooms) >= MAX_TOTAL_ROOMS:
        raise HTTPException(status_code=503, detail="Relay room capacity reached.")

    client_ip = _extract_client_ip(request)
    ip_rooms_count = sum(1 for r in _rooms.values() if r.get("owner_ip") == client_ip)
    if ip_rooms_count >= MAX_ROOMS_PER_IP:
        raise HTTPException(status_code=429, detail="Maximum signaling rooms per IP reached.")

    room_id = secrets.token_urlsafe(16)
    host_token = secrets.token_urlsafe(24)
    now = time.time()
    _rooms[room_id] = {
        "offer": None,
        "answer": None,
        "host_token_hash": hashlib.sha256(host_token.encode("utf-8")).hexdigest(),
        "owner_ip": client_ip,
        "candidates_offer": [],
        "candidates_answer": [],
        "encrypted_packets": [],
        "next_seq": 1,
        "peers": {},
        "poll_peers": {},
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
    expected_hash = room.get("host_token_hash")
    if expected_hash:
        provided_hash = (
            hashlib.sha256(x_room_host_token.strip().encode("utf-8")).hexdigest()
            if x_room_host_token and x_room_host_token.strip()
            else ""
        )
        if not hmac.compare_digest(provided_hash, expected_hash):
            status_code = 409 if room.get("offer") is not None else 403
            detail = (
                "SDP offer already registered for this room."
                if room.get("offer") is not None
                else "Valid X-Room-Host-Token is required to publish an SDP offer for this room."
            )
            raise HTTPException(status_code=status_code, detail=detail)
    elif room.get("offer") is not None:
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
        return Response(status_code=204)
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
        return Response(status_code=204)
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
    # MED-01 Fix: Require valid X-Room-Host-Token when posting Host ('offer') ICE candidates
    if role == "offer":
        expected_hash = room.get("host_token_hash")
        if expected_hash:
            provided_hash = (
                hashlib.sha256(x_room_host_token.strip().encode("utf-8")).hexdigest()
                if x_room_host_token and x_room_host_token.strip()
                else ""
            )
            if not hmac.compare_digest(provided_hash, expected_hash):
                raise HTTPException(
                    status_code=403,
                    detail="Valid X-Room-Host-Token is required to publish Host ICE candidates.",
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

    cipher_utf8_bytes = _utf8_len(cipher)
    if _current_relay_bytes() + cipher_utf8_bytes > MAX_TOTAL_RELAY_BYTES:
        raise HTTPException(status_code=503, detail="Global relay memory ceiling reached.")

    client_ip = _extract_client_ip(request)
    ip_room_bytes = sum(
        _utf8_len(p.get("cipher_packet"))
        for r in _rooms.values()
        if r.get("owner_ip") == client_ip
        for p in r.get("encrypted_packets", [])
    )
    if ip_room_bytes + cipher_utf8_bytes > MAX_ROOM_BYTES_PER_IP:
        raise HTTPException(status_code=503, detail="Per-IP sync relay memory budget reached.")

    now = time.time()
    if clean_room_id not in _rooms:
        if len(_rooms) >= MAX_TOTAL_ROOMS:
            raise HTTPException(status_code=503, detail="Relay room capacity reached.")
        ip_rooms_count = sum(1 for r in _rooms.values() if r.get("owner_ip") == client_ip)
        if ip_rooms_count >= MAX_ROOMS_PER_IP:
            raise HTTPException(status_code=429, detail="Maximum sync rooms per IP reached.")
        _rooms[clean_room_id] = {
            "offer": None,
            "answer": None,
            "host_token_hash": None,
            "owner_ip": client_ip,
            "candidates_offer": [],
            "candidates_answer": [],
            "encrypted_packets": [],
            "next_seq": 1,
            "peers": {},
            "poll_peers": {},
            "created_at": now,
            "last_active_at": now,
        }

    room = _rooms[clean_room_id]
    room["last_active_at"] = now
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
    poll_peers = room.setdefault("poll_peers", {})
    poll_peers = {
        pid: ts for pid, ts in poll_peers.items() if now - ts <= ACTIVE_PEER_WINDOW_SECONDS * 2
    }
    room["poll_peers"] = poll_peers
    # HIGH-05 Fix: Read-only GET /sync-pull tracks pollers separately so GET cannot exhaust POST /sync-push peer slots
    if peer_id:
        clean_peer = peer_id.strip()[:MAX_PEER_ID_CHARS]
        if clean_peer and (clean_peer in poll_peers or len(poll_peers) < MAX_PEERS_PER_ROOM):
            poll_peers[clean_peer] = now

    packets = [p for p in room.get("encrypted_packets", []) if p["seq"] > since_seq]
    latest_seq = (room.get("next_seq", 1) - 1) if room.get("encrypted_packets") else 0
    active_write_peers = {
        pid for pid, last_ts in room.get("peers", {}).items() if now - last_ts <= ACTIVE_PEER_WINDOW_SECONDS
    }
    active_poll_peers = {
        pid for pid, last_ts in poll_peers.items() if now - last_ts <= ACTIVE_PEER_WINDOW_SECONDS
    }

    return {
        "packets": packets,
        "latest_seq": latest_seq,
        "active_peer_count": len(active_write_peers | active_poll_peers),
    }


@router.put("/share/blob/{blob_id}")
async def put_capability_blob(
    blob_id: str,
    payload: EncryptedCapabilityBlobPayload,
    request: Request,
    x_sekundo_write_token: Optional[str] = Header(None, alias="X-Sekundo-Write-Token"),
):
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

        delta_bytes = _utf8_len(cipher) - _utf8_len(existing.get("cipher_blob") or "")
        if delta_bytes > 0:
            if _current_relay_bytes() + delta_bytes > MAX_TOTAL_RELAY_BYTES:
                raise HTTPException(status_code=503, detail="Global relay memory ceiling reached.")
            owner_ip = existing.get("owner_ip") or _extract_client_ip(request)
            ip_bytes = sum(
                _utf8_len(b.get("cipher_blob"))
                for b in _blobs.values()
                if b.get("owner_ip") == owner_ip
            )
            if ip_bytes + delta_bytes > MAX_BLOB_BYTES_PER_IP:
                raise HTTPException(
                    status_code=503,
                    detail="Per-IP capability blob storage budget reached.",
                )

        existing["cipher_blob"] = cipher
        existing["updated_at"] = now
        return {
            "status": "blob_updated",
            "blob_id": clean_id,
            "expires_at": existing["expires_at"],
            "ttl_seconds": max(1, int(existing["expires_at"] - now)),
        }

    if len(_blobs) >= MAX_TOTAL_BLOBS:
        raise HTTPException(status_code=503, detail="Relay blob storage ceiling reached.")
    cipher_utf8_bytes = _utf8_len(cipher)
    if _current_relay_bytes() + cipher_utf8_bytes > MAX_TOTAL_RELAY_BYTES:
        raise HTTPException(status_code=503, detail="Global relay memory ceiling reached.")

    # HIGH-05 Fix: Enforce per-IP blob count and byte quotas so one client cannot exhaust global relay storage
    client_ip = _extract_client_ip(request)
    ip_blobs = [b for b in _blobs.values() if b.get("owner_ip") == client_ip]
    ip_bytes = sum(_utf8_len(b.get("cipher_blob")) for b in ip_blobs)
    if len(ip_blobs) >= MAX_BLOBS_PER_IP or (ip_bytes + cipher_utf8_bytes) > MAX_BLOB_BYTES_PER_IP:
        raise HTTPException(
            status_code=429,
            detail="Per-IP capability blob storage quota reached. Wait for existing blobs to expire.",
        )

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
        "owner_ip": client_ip,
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
