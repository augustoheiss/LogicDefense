"""
Pytest Suite — Heiss-Lab Arcade Platform (SQLite/Turso, Anti-Cheat, Ghosts, Raids, World Boss & Game Rooms)
"""

from __future__ import annotations

import os
import sys
import tempfile
import time

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)


@pytest.fixture()
def arcade_client(monkeypatch):
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = os.path.join(tmpdir, "test_games_arcade.db")
        monkeypatch.setenv("GAMES_DB_BACKEND", "sqlite")
        monkeypatch.setenv("GAMES_SQLITE_PATH", db_path)
        monkeypatch.delenv("TURSO_DATABASE_URL", raising=False)
        monkeypatch.delenv("TURSO_AUTH_TOKEN", raising=False)

        import db.games_db as games_db
        import routers.games_router as games_router
        import routers.sekundo_signaling_router as sig_router

        games_router._write_buckets.clear()
        sig_router._rooms.clear()
        sig_router._game_room_codes.clear()
        sig_router._rate_buckets.clear()
        sig_router._read_rate_buckets.clear()
        games_db.init_games_db(force=True)

        from main_games_stage import app
        with TestClient(app) as client:
            yield client


def test_passport_daily_seed_and_leaderboard_flow(arcade_client: TestClient):
    # 1. Create anonymous passport with classroom code
    r_pass = arcade_client.post(
        "/api/v1/games/passport",
        json={"nickname": "Augusto", "classroom_code": "turma-7a", "avatar_sigil": "archer"},
    )
    assert r_pass.status_code == 200
    pdata = r_pass.json()
    token = pdata["player_token"]
    assert pdata["nickname"] == "Augusto"
    assert pdata["classroom_code"] == "TURMA-7A"

    # 2. Fetch daily seed
    r_seed = arcade_client.get("/api/v1/games/logic-ascension/daily-seed")
    assert r_seed.status_code == 200
    seed_data = r_seed.json()
    assert seed_data["seed"].startswith("daily-")

    # 3. Start run session
    r_start = arcade_client.post(
        "/api/v1/games/logic-ascension/runs/start",
        headers={"X-Arcade-Token": token},
        json={"mode": "daily"},
    )
    assert r_start.status_code == 200
    run_id = r_start.json()["run_id"]
    run_seed = r_start.json()["seed"]
    assert run_seed == seed_data["seed"]

    # 4. Submit plausible score + compact Chrono-Ghost timeline
    ghost = [[0, 7, 1, 10], [2200, 7, 2, 20], [5000, 5, 3, 40], [9500, 7, 3, 380]]
    r_score = arcade_client.post(
        "/api/v1/games/logic-ascension/scores",
        headers={"X-Arcade-Token": token},
        json={
            "run_id": run_id,
            "mode": "daily",
            "seed": run_seed,
            "score": 380,
            "wave_or_floor": 1,
            "math_correct": 6,
            "math_total": 7,
            "best_streak": 4,
            "duration_ms": 14500,
            "meta": {"oracleEfficiency": 0.96},
            "ghost_timeline": ghost,
        },
    )
    assert r_score.status_code == 200
    sdata = r_score.json()
    assert sdata["rank"] == 1
    assert sdata["ghost_saved"] is True

    # 5. Replay same run_id must fail with 409 Conflict (idempotent anti-cheat)
    r_dup = arcade_client.post(
        "/api/v1/games/logic-ascension/scores",
        headers={"X-Arcade-Token": token},
        json={
            "run_id": run_id,
            "mode": "daily",
            "seed": run_seed,
            "score": 380,
            "wave_or_floor": 1,
            "math_correct": 6,
            "math_total": 7,
            "best_streak": 4,
            "duration_ms": 14500,
        },
    )
    assert r_dup.status_code == 409

    # 6. Leaderboard query + classroom filter + ghost hydration
    r_lb = arcade_client.get(
        "/api/v1/games/logic-ascension/leaderboard",
        params={"mode": "daily", "classroom_code": "TURMA-7A"},
    )
    assert r_lb.status_code == 200
    entries = r_lb.json()["entries"]
    assert len(entries) == 1
    assert entries[0]["nickname"] == "Augusto"
    assert entries[0]["score"] == 380
    assert entries[0]["meta"]["oracleEfficiency"] == 0.96

    r_seed2 = arcade_client.get("/api/v1/games/logic-ascension/daily-seed", params={"classroom_code": "TURMA-7A"})
    assert len(r_seed2.json()["ghosts"]) == 1
    assert r_seed2.json()["ghosts"][0]["timeline"] == ghost


def test_anticheat_and_profanity_guards(arcade_client: TestClient):
    # Profanity rejected
    r_bad_nick = arcade_client.post("/api/v1/games/passport", json={"nickname": "http://spam.com"})
    assert r_bad_nick.status_code == 400

    # Impossible speed/score rejected (422)
    r_start = arcade_client.post("/api/v1/games/logic-ascension/runs/start", json={"mode": "classic"})
    run_id = r_start.json()["run_id"]
    token = r_start.json()["player_token"]
    r_spoof = arcade_client.post(
        "/api/v1/games/logic-ascension/scores",
        headers={"X-Arcade-Token": token},
        json={
            "run_id": run_id,
            "mode": "classic",
            "seed": "free",
            "score": 999_999_999,
            "wave_or_floor": 1,
            "math_correct": 50,
            "math_total": 50,
            "best_streak": 50,
            "duration_ms": 500,
        },
    )
    assert r_spoof.status_code == 422


def test_shared_challenges_world_boss_and_game_room(arcade_client: TestClient):
    # Shared Forge-a-Citadel challenge
    r_ch = arcade_client.post(
        "/api/v1/games/logic-ascension/challenges",
        json={
            "title": "Cidadela do Desafio",
            "payload": {"seed": "custom-42", "biome": 2, "buffMult": 2, "sacMult": 0.5},
            "par_score": 420,
            "par_duration_ms": 45000,
            "nickname": "Mestre",
        },
    )
    assert r_ch.status_code == 200
    code = r_ch.json()["short_code"]
    assert len(code) == 6

    r_get = arcade_client.get(f"/api/v1/games/logic-ascension/challenges/{code}")
    assert r_get.status_code == 200
    assert r_get.json()["payload"]["seed"] == "custom-42"
    assert r_get.json()["plays_count"] == 1

    # World Boss bitwise OR idempotency
    r_wb1 = arcade_client.post(
        "/api/v1/games/logic-invaders/world-boss/hit",
        json={"destroyed_indices": [0, 1, 2, 10], "math_kills": 2},
    )
    assert r_wb1.status_code == 200
    assert r_wb1.json()["newly_destroyed"] == 4
    r_wb2 = arcade_client.post(
        "/api/v1/games/logic-invaders/world-boss/hit",
        json={"destroyed_indices": [2, 10, 11], "math_kills": 1},
    )
    assert r_wb2.status_code == 200
    assert r_wb2.json()["newly_destroyed"] == 1
    assert r_wb2.json()["remaining_voxels"] == 3000 - 5

    # Short-code WebRTC/Relay Game Room
    r_room = arcade_client.post(
        "/signal/game-room",
        json={"game_slug": "logic-ascension", "seed": "duel-abc", "host_nickname": "Augusto"},
    )
    assert r_room.status_code == 200
    short_code = r_room.json()["short_code"]
    room_id = r_room.json()["room_id"]
    assert short_code.startswith("HEISS-")

    # Resolve full code AND 4-char suffix
    r_res = arcade_client.get(f"/signal/game-room/{short_code}")
    assert r_res.status_code == 200
    assert r_res.json()["room_id"] == room_id
    r_res_short = arcade_client.get(f"/signal/game-room/{short_code.split('-')[1]}")
    assert r_res_short.status_code == 200
    assert r_res_short.json()["room_id"] == room_id

    # HTTP fallback game events relay
    r_push = arcade_client.post(
        f"/signal/game-room/{room_id}/events",
        json={"peer_id": "p_host", "packet_json": '{"type":"HELLO","row":7,"col":1,"power":10}'},
    )
    assert r_push.status_code == 200
    r_pull = arcade_client.get(f"/signal/game-room/{room_id}/events", params={"since_seq": 0})
    assert r_pull.status_code == 200
    assert len(r_pull.json()["events"]) == 1

    # Real-time WebSocket 1v1 sync between Host and Guest
    with arcade_client.websocket_connect(f"/signal/game-ws/{room_id}/p_host") as ws_host:
        with arcade_client.websocket_connect(f"/signal/game-ws/{room_id}/p_guest") as ws_guest:
            # Guest receives replayed HELLO from host ring buffer
            replayed = ws_guest.receive_text()
            assert '"HELLO"' in replayed
            # Guest broadcasts move -> Host receives instantaneously!
            ws_guest.send_text('{"type":"POS","senderId":"p_guest","nickname":"Rival","row":7,"col":2,"power":20}')
            live_msg = ws_host.receive_text()
            assert '"power":20' in live_msg
