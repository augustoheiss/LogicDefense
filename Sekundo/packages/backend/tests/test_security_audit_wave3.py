"""
Sekundo Backend — Wave 3 Defensive Security & Board PDF SIT Regression Suite

Verifies fixes for CRIT-01, CRIT-02, HIGH-01, and MED-08/MED-09:
- YAML alias bomb rejection on /api/v1/boards/pdf (HTTP 422)
- Custom sheet dimension & assignment count bounds on /api/v1/boards/pdf (HTTP 422)
- Aligned template swatches on /api/v1/boards/templates
- Streaming ASGI 384 KB body limit enforcement even without Content-Length (chunked) + CSP/HSTS headers
- Per-IP capability blob byte quota enforced on blob updates (UTF-8 delta)
- Initial SDP offer requires X-Room-Host-Token (HTTP 403 without token)
- Invalid patch removeIndices returns clean HTTP 422 without raw exception leakage
"""

import hashlib
import os
import sys

from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from main import app
from routers import board_pdf_router, signaling_router

client = TestClient(app)


def setup_function():
    signaling_router._rooms.clear()
    signaling_router._blobs.clear()
    signaling_router._rate_buckets.clear()
    signaling_router._read_rate_buckets.clear()
    board_pdf_router._board_rate_buckets.clear()


def test_crit01_blocks_yaml_alias_bomb_and_oversized_custom_dimensions():
    bomb_yaml = (
        "a: &a [x, x, x, x, x]\n"
        "b: &b [*a, *a, *a, *a, *a]\n"
        "title: QUADRO\n"
    )
    res_bomb = client.post("/api/v1/boards/pdf", json={"yaml": bomb_yaml})
    assert res_bomb.status_code == 422
    assert "aliases" in res_bomb.json()["detail"].lower() or "anchors" in res_bomb.json()["detail"].lower()

    res_huge_dim = client.post(
        "/api/v1/boards/pdf",
        json={"pageFormat": "custom", "widthMm": 2000, "heightMm": 2000},
    )
    assert res_huge_dim.status_code == 422

    res_too_many = client.post(
        "/api/v1/boards/pdf",
        json={"assignments": [{"partTitle": f"Item {i}", "assignee": "Op"} for i in range(160)]},
    )
    assert res_too_many.status_code == 422


def test_board_templates_swatch_parity_with_core():
    res = client.get("/api/v1/boards/templates")
    assert res.status_code == 200
    by_id = {t["id"]: t for t in res.json()["templates"]}
    assert by_id["swiss_grid"]["swatches"]["header"] == "#09090B"
    assert by_id["blueprint_cad"]["swatches"]["header"] == "#0A2540"


def test_crit02_streaming_body_limit_blocks_chunked_oversized_and_sets_csp_hsts():
    def oversized_chunks():
        chunk = b"A" * (64 * 1024)
        for _ in range(7):  # 448 KB > 384 KB limit without Content-Length
            yield chunk

    res = client.post(
        "/api/v1/boards/pdf",
        content=oversized_chunks(),
        headers={"Content-Type": "application/json"},
    )
    assert res.status_code == 413
    assert res.headers.get("content-security-policy") == "default-src 'none'"
    assert "max-age=" in (res.headers.get("strict-transport-security") or "")


def test_crit02_per_ip_blob_byte_quota_enforced_on_updates():
    write_token = "wave3_secret_write_token"
    write_hash = hashlib.sha256(write_token.encode("utf-8")).hexdigest()
    small = "SEKUNDO_CAP_v3:iv.ok"
    big = "SEKUNDO_CAP_v3:" + ("x" * 240_000)

    # Temporarily raise write rate limit for this test so we hit the 4 MB per-IP byte quota cleanly
    old_max = signaling_router.RATE_LIMIT_MAX_WRITES_PER_WINDOW
    signaling_router.RATE_LIMIT_MAX_WRITES_PER_WINDOW = 200
    try:
        # Create 20 small mutable blobs
        for i in range(20):
            r = client.put(
                f"/signal/share/blob/upd_quota_{i:02d}",
                json={"cipher_blob": small, "write_token_hash": write_hash},
            )
            assert r.status_code == 200

        # Updating them to 240 KB each MUST hit the 4 MB per-IP cap (~17 blobs) with HTTP 503
        hit_503 = False
        for i in range(20):
            r = client.put(
                f"/signal/share/blob/upd_quota_{i:02d}",
                headers={"X-Sekundo-Write-Token": write_token},
                json={"cipher_blob": big},
            )
            if r.status_code == 503:
                hit_503 = True
                break
            assert r.status_code == 200
        assert hit_503 is True
    finally:
        signaling_router.RATE_LIMIT_MAX_WRITES_PER_WINDOW = old_max


def test_med08_patch_rejects_invalid_remove_indices_cleanly():
    res = client.post(
        "/api/v1/boards/patch",
        json={
            "yaml": "title: QUADRO\nassignments:\n  - partTitle: P1\n    assignee: A\n",
            "patch": {"removeIndices": ["not_a_number"]},
        },
    )
    assert res.status_code == 422
    assert "removeIndices" in res.json()["detail"]


def test_med01_host_ice_candidates_require_valid_host_token():
    room_res = client.post("/signal/room")
    assert room_res.status_code == 200
    room_id = room_res.json()["room_id"]
    host_token = room_res.json()["host_token"]

    cand_body = {"candidate": "candidate:1 1 UDP 2122252543 192.0.2.1 54400 typ host", "sdpMid": "0", "sdpMLineIndex": 0}

    # Missing X-Room-Host-Token -> 403
    unauth = client.post(f"/signal/room/{room_id}/candidates/offer", json=cand_body)
    assert unauth.status_code == 403

    # Wrong X-Room-Host-Token -> 403
    wrong = client.post(
        f"/signal/room/{room_id}/candidates/offer",
        headers={"X-Room-Host-Token": "forged_token_invalid"},
        json=cand_body,
    )
    assert wrong.status_code == 403

    # Valid X-Room-Host-Token -> 200
    valid = client.post(
        f"/signal/room/{room_id}/candidates/offer",
        headers={"X-Room-Host-Token": host_token},
        json=cand_body,
    )
    assert valid.status_code == 200

    # Guest 'answer' candidate continues working without host token -> 200
    guest = client.post(f"/signal/room/{room_id}/candidates/answer", json=cand_body)
    assert guest.status_code == 200


def test_sec_med01_create_room_enforces_per_ip_quota():
    old_max = signaling_router.RATE_LIMIT_MAX_WRITES_PER_WINDOW
    signaling_router.RATE_LIMIT_MAX_WRITES_PER_WINDOW = 100
    try:
        for _ in range(signaling_router.MAX_ROOMS_PER_IP):
            res = client.post("/signal/room")
            assert res.status_code == 200
        # Next room from same IP MUST be blocked with HTTP 429 so 1 IP cannot exhaust MAX_TOTAL_ROOMS
        blocked = client.post("/signal/room")
        assert blocked.status_code == 429
    finally:
        signaling_router.RATE_LIMIT_MAX_WRITES_PER_WINDOW = old_max
