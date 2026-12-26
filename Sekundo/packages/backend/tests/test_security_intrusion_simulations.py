"""
Sekundo Backend — Security Intrusion Simulation Suite (Wave 2)

Simulates real adversarial attacks against the FastAPI stateless relay:
- ATK-BE-01 (HIGH-04): Unbounded SDPPayload.type & ICECandidate.sdpMid OOM bypass
- ATK-BE-02 (HIGH-05): Read-only GET /sync-pull peer-slot exhaustion DoS against POST /sync-push
- ATK-BE-03 (HIGH-05): Single-IP 30-day capability blob storage exhaustion attack
- ATK-BE-04 (LOW-06): Missing security headers & multi-MB Content-Length OOM payload
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient
from main import app
from routers import signaling_router

client = TestClient(app)


def setup_function():
    signaling_router._rooms.clear()
    signaling_router._blobs.clear()
    signaling_router._rate_buckets.clear()
    signaling_router._read_rate_buckets.clear()


def test_atk_be_01_blocks_oversized_sdp_type_and_ice_sdp_mid():
    r = client.post("/signal/room")
    assert r.status_code == 200
    rid = r.json()["room_id"]

    # Oversized / arbitrary SDP type (OOM vector before HIGH-04 fix) -> rejected 422
    bad_sdp = client.post(
        f"/signal/room/{rid}/offer",
        json={"sdp": "v=0", "type": "A" * 5000},
    )
    assert bad_sdp.status_code == 422

    # Oversized ICE sdpMid (> 64 chars) -> rejected 422
    bad_ice = client.post(
        f"/signal/room/{rid}/candidate/offer",
        json={"candidate": "candidate:1 1 udp 1 127.0.0.1 1234 typ host", "sdpMid": "M" * 500},
    )
    assert bad_ice.status_code == 422


def test_atk_be_02_get_sync_pull_cannot_exhaust_post_sync_push_peer_slots():
    r = client.post("/signal/room")
    assert r.status_code == 200
    rid = r.json()["room_id"]

    # Attacker floods 70 distinct peer_ids via read-only GET /sync-pull
    for i in range(70):
        res = client.get(f"/signal/room/{rid}/sync-pull?since_seq=0&peer_id=attacker_{i}")
        assert res.status_code == 200

    # Legitimate writer MUST still be able to POST /sync-push (room["peers"] stays clean!)
    push_res = client.post(
        f"/signal/room/{rid}/sync-push",
        json={
            "peer_id": "legit_admin_writer",
            "packet_kind": "DELTA_MUTATION",
            "cipher_packet": "SEKUNDO_COLLAB_v2:v2.salt.iv.cipher",
        },
    )
    assert push_res.status_code == 200
    assert push_res.json()["status"] == "packet_relayed"


def test_atk_be_03_single_ip_cannot_exhaust_global_blob_memory_budget():
    # Each blob is 250 KB; per-IP cap is 4 MB (16 blobs) well below 64 MB global cap
    chunk = "SEKUNDO_CAP_v3:" + ("B" * 245_000)
    got_429 = False
    for i in range(20):
        # Reset write rate bucket so we specifically test the per-IP storage quota
        signaling_router._rate_buckets.clear()
        res = client.put(
            f"/signal/share/blob/flood_blob_{i}",
            json={"cipher_blob": chunk, "ttl_seconds": 86400 * 30},
        )
        if res.status_code == 429:
            got_429 = True
            break
    assert got_429 is True
    assert signaling_router._current_relay_bytes() <= signaling_router.MAX_BLOB_BYTES_PER_IP


def test_atk_be_04_security_response_headers_and_body_size_middleware():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.headers.get("cache-control") == "no-store"
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert res.headers.get("referrer-policy") == "no-referrer"
    assert res.headers.get("x-frame-options") == "DENY"

    # Simulated 2 MB Content-Length OOM request blocked immediately with 413
    big = client.post(
        "/signal/room",
        headers={"Content-Length": str(2 * 1024 * 1024)},
        content=b"{}",
    )
    assert big.status_code == 413
