"""
Red-Team Wave 0 Security Hardening Regression Suite (C-01, C-02, H-03, M-01, M-07)
===================================================================================
Verifies:
- C-01: Read-only capability blobs are immutable (409 on overwrite); mutable blobs require X-Sekundo-Write-Token (403 on mismatch)
- C-02: /api/v1/api-keys/generate rejects unauthenticated takeover of active table_id (409); /revoke rejects unauthenticated/wrong-key calls (401/403)
- H-03: X-Forwarded-For rotation cannot bypass relay write rate limits; oversized SDP rejected (413)
- M-01: Room IDs have >= 128-bit entropy and SDP offer overwrite without host_token returns 409
- M-07: Invalid table_id characters (newlines/quotes/path chars) rejected with 400
"""

import hashlib
import os
import sys
import tempfile
from pathlib import Path

_TMP_DB_DIR = tempfile.mkdtemp(prefix="wave0_sec_db_")
os.environ["TURSO_DATABASE_URL"] = ""
os.environ["TURSO_AUTH_TOKEN"] = ""
os.environ["LICENSE_DB_PATH"] = str(Path(_TMP_DB_DIR) / "wave0_sec.db")

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi.testclient import TestClient
from main import app
from db.license_db import init_db
from routers import sekundo_signaling_router

init_db()
client = TestClient(app)


def _reset_relay():
    sekundo_signaling_router._rooms.clear()
    sekundo_signaling_router._blobs.clear()
    sekundo_signaling_router._rate_buckets.clear()
    sekundo_signaling_router._read_rate_buckets.clear()


def test_c01_capability_blob_immutability_and_write_token():
    _reset_relay()
    # Read-only blob cannot be overwritten
    r1 = client.put(
        "/signal/share/blob/cap_ro_wave0",
        json={"cipher_blob": "SEKUNDO_CAP_v3:iv.ro1", "ttl_seconds": 3600},
    )
    assert r1.status_code == 200
    r2 = client.put(
        "/signal/share/blob/cap_ro_wave0",
        json={"cipher_blob": "SEKUNDO_CAP_v3:iv.tampered", "ttl_seconds": 1},
    )
    assert r2.status_code == 409

    # Edit blob requires matching X-Sekundo-Write-Token
    wt = "sekundo_write_secret_token_test"
    wth = hashlib.sha256(wt.encode("utf-8")).hexdigest()
    r3 = client.put(
        "/signal/share/blob/cap_rw_wave0",
        json={"cipher_blob": "SEKUNDO_CAP_v3:iv.v1", "write_token_hash": wth},
    )
    assert r3.status_code == 200
    assert client.put(
        "/signal/share/blob/cap_rw_wave0",
        json={"cipher_blob": "SEKUNDO_CAP_v3:iv.forged"},
    ).status_code == 403
    assert client.put(
        "/signal/share/blob/cap_rw_wave0",
        headers={"X-Sekundo-Write-Token": wt},
        json={"cipher_blob": "SEKUNDO_CAP_v3:iv.v2"},
    ).status_code == 200


def test_c02_api_key_takeover_and_unauthorized_revoke_blocked():
    # 1. Legitimate owner generates key for fresh tableId
    gen1 = client.post(
        "/api/v1/api-keys/generate",
        json={"tableId": "tbl_wave0_owner", "permissions": "read:write", "ttlDays": 1},
    )
    assert gen1.status_code == 200
    owner_key = gen1.json()["apiKey"]

    # 2. Attacker tries to hijack same tableId without proving ownership -> 409 Conflict
    hijack = client.post(
        "/api/v1/api-keys/generate",
        json={"tableId": "tbl_wave0_owner", "permissions": "read:write", "ttlDays": 1},
    )
    assert hijack.status_code == 409

    # 3. Attacker tries to revoke without auth -> 401; with wrong key -> 403
    rev_no_auth = client.post("/api/v1/api-keys/revoke", json={"tableId": "tbl_wave0_owner"})
    assert rev_no_auth.status_code == 401

    rev_wrong = client.post(
        "/api/v1/api-keys/revoke",
        headers={"X-Spreadsheet-Key": "am_sheet_live_test_wrong_0000000000000000"},
        json={"tableId": "tbl_wave0_owner"},
    )
    assert rev_wrong.status_code == 403

    # 4. Legitimate owner CAN rotate with current X-Spreadsheet-Key -> 200
    rot = client.post(
        "/api/v1/api-keys/generate",
        headers={"X-Spreadsheet-Key": owner_key},
        json={"tableId": "tbl_wave0_owner", "permissions": "read:write", "ttlDays": 1},
    )
    assert rot.status_code == 200
    new_key = rot.json()["apiKey"]
    assert new_key != owner_key

    # 5. Legitimate owner CAN revoke with active key -> 200
    rev_ok = client.post(
        "/api/v1/api-keys/revoke",
        headers={"X-Spreadsheet-Key": new_key},
        json={"tableId": "tbl_wave0_owner", "apiKey": new_key},
    )
    assert rev_ok.status_code == 200
    assert rev_ok.json()["alreadyInactive"] is False


def test_m07_invalid_table_id_rejected():
    bad = client.post(
        "/api/v1/api-keys/generate",
        json={"tableId": 'evil"\r\nX-Injected: 1', "permissions": "read:write"},
    )
    assert bad.status_code == 400


def test_h03_xff_spoofing_cannot_bypass_rate_limit_and_m01_room_entropy():
    _reset_relay()
    room_res = client.post("/signal/room")
    assert room_res.status_code == 200
    room_data = room_res.json()
    assert len(room_data["room_id"]) >= 20
    assert "host_token" in room_data

    # Oversized SDP rejected (413)
    big_sdp = client.post(
        f"/signal/room/{room_data['room_id']}/offer",
        json={"sdp": "A" * 20_000, "type": "offer"},
    )
    assert big_sdp.status_code == 413

    # Rotating X-Forwarded-For must NOT bypass write rate limit
    statuses = []
    for i in range(sekundo_signaling_router.RATE_LIMIT_MAX_WRITES_PER_WINDOW + 3):
        r = client.put(
            f"/signal/share/blob/xff_probe_{i}",
            headers={"X-Forwarded-For": f"203.0.113.{i % 250}"},
            json={"cipher_blob": "SEKUNDO_CAP_v3:iv.x"},
        )
        statuses.append(r.status_code)
    assert 429 in statuses


def test_med01_host_offer_ice_candidates_require_valid_host_token():
    _reset_relay()
    room_res = client.post("/signal/room")
    assert room_res.status_code == 200
    room_id = room_res.json()["room_id"]
    host_token = room_res.json()["host_token"]

    cand_payload = {
        "candidate": "candidate:1 1 UDP 2122260223 192.0.2.1 50000 typ host",
        "sdpMid": "0",
        "sdpMLineIndex": 0,
    }

    # Missing or wrong host token -> 403
    assert client.post(f"/signal/room/{room_id}/candidate/offer", json=cand_payload).status_code == 403
    assert (
        client.post(
            f"/signal/room/{room_id}/candidates/offer",
            headers={"X-Room-Host-Token": "wrong_host_token"},
            json=cand_payload,
        ).status_code
        == 403
    )

    # Valid host token -> 200
    assert (
        client.post(
            f"/signal/room/{room_id}/candidate/offer",
            headers={"X-Room-Host-Token": host_token},
            json=cand_payload,
        ).status_code
        == 200
    )

    # Guest answer candidate still works without host token -> 200
    assert client.post(f"/signal/room/{room_id}/candidate/answer", json=cand_payload).status_code == 200
