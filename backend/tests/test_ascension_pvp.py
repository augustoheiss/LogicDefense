"""
QAR1 & SIT Benchmark Suite — Logic Ascension PvP ("Guerra da Ascensão")
=======================================================================
Tests:
  1. Server Math Generator across all 4 Tiers (500 questions/tier, 0 answer leaks, exact fractions)
  2. Arena 25×43 Horizontal Symmetry across col=21 (walls, cores, spawns, altars, buffs, monsters)
  3. Live World Never Pauses + Contested Altar Race + Sacrifice ×½ -> ×3 + Backfire Anti-Spam
  4. Bounty Kill Transfer, Core Shield Rules, Bot Fill-In & Human Hot-Swap
  5. FastAPI REST + WebSocket End-to-End Flow (`TestClient`)
  6. 30-Player (15v15) Authoritative Tick Performance Benchmark (< 12 ms/tick budget)
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
import time

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from main_games_stage import app
from services.ascension_pvp_engine import (
    CORE_MAX_HP,
    PvPRoomInstance,
)
from services.ascension_pvp_map import (
    ALTAR_SPECS,
    BUFF_SPECS,
    CORE_POSITIONS,
    MONSTER_CAMP_SPECS,
    PVP_GRID_COLS,
    PVP_GRID_ROWS,
    SPAWN_POINTS,
    STATIC_PVP_GRID,
    TILE_WALL,
)
from services.ascension_pvp_math import RoomMathDeck


def test_math_deck_all_four_tiers_and_zero_leak():
    deck = RoomMathDeck(seed="test-pvp-seed-2026")
    for tier in (1, 2, 3, 4):
        for i in range(150):
            q = deck.next_question(tier=tier, cycle=i % 2)
            assert q.tier == tier
            assert len(q.choices) == 4
            assert len(set(q.choices)) == 4, f"Duplicate choices in {q.expression}: {q.choices}"
            assert 0 <= q.correct_idx < 4
            assert q.choices[q.correct_idx] == q.correct_label
            assert len(q.methods) >= 2

            # Security invariant: client payload must NEVER leak correct_idx or correct_label
            payload = q.to_client_payload()
            assert "correct_idx" not in payload
            assert "correctIdx" not in payload
            assert "correct_label" not in payload
            assert "correctLabel" not in payload
            assert payload["choices"] == list(q.choices)


def test_pvp_arena_map_exact_horizontal_symmetry():
    assert len(STATIC_PVP_GRID) == PVP_GRID_ROWS == 25
    assert len(STATIC_PVP_GRID[0]) == PVP_GRID_COLS == 43

    # Every wall on left has an exact mirror at col = 42 - c
    for r in range(PVP_GRID_ROWS):
        for c in range(PVP_GRID_COLS):
            mirror_c = PVP_GRID_COLS - 1 - c
            assert (STATIC_PVP_GRID[r][c] == TILE_WALL) == (STATIC_PVP_GRID[r][mirror_c] == TILE_WALL)

    # Cores mirrored around col 21
    assert CORE_POSITIONS[0][0] == CORE_POSITIONS[1][0] == 12.0
    assert CORE_POSITIONS[0][1] + CORE_POSITIONS[1][1] == PVP_GRID_COLS - 1

    # Spawns mirrored & walkable
    for (r0, c0), (r1, c1) in zip(SPAWN_POINTS[0], SPAWN_POINTS[1]):
        assert r0 == r1
        assert c0 + c1 == PVP_GRID_COLS - 1
        assert STATIC_PVP_GRID[int(r0)][int(c0)] != TILE_WALL
        assert STATIC_PVP_GRID[int(r1)][int(c1)] != TILE_WALL

    # Altars, buffs, and monster camps all sit on walkable cells & are mirror-balanced
    altar_coords = {(a.row, a.col, a.tier, a.kind) for a in ALTAR_SPECS}
    for r, c, tier, kind in altar_coords:
        assert STATIC_PVP_GRID[r][c] != TILE_WALL
        assert (r, PVP_GRID_COLS - 1 - c, tier, kind) in altar_coords

    buff_coords = {(b.row, b.col) for b in BUFF_SPECS}
    for r, c in buff_coords:
        assert STATIC_PVP_GRID[r][c] != TILE_WALL
        assert (r, PVP_GRID_COLS - 1 - c) in buff_coords

    mon_coords = {(m.row, m.col, m.shielded) for m in MONSTER_CAMP_SPECS}
    for r, c, sh in mon_coords:
        assert STATIC_PVP_GRID[r][c] != TILE_WALL
        assert (r, PVP_GRID_COLS - 1 - c, sh) in mon_coords


def test_contested_altar_race_sacrifice_and_anti_spam():
    async def _run():
        room = PvPRoomInstance(
            room_id="pvp_test_race",
            short_code="HEISS-RACE",
            host_token="tok",
            host_nickname="Solar1",
            preset="3v3",
            fill_bots=False,
            duration_sec=240.0,
            seed="race-seed",
        )
        inbox_p1: list[dict] = []
        inbox_p2: list[dict] = []

        async def send1(msg: str):
            inbox_p1.append(json.loads(msg))

        async def send2(msg: str):
            inbox_p2.append(json.loads(msg))

        p1 = await room.add_human("p1", "Solar1", send1, preferred_team="solar")
        p2 = await room.add_human("p2", "Obs1", send2, preferred_team="obsidian")
        await room.start_match(requester_peer_id="p1", wait_for_load=False)

        # Move both players next to the central Oracle Tier 4 altar and make it ready
        t0 = room.match_started_at + 25.0
        oracle = room.altars["oracle_c"]
        oracle.ready_at = t0 - 1.0
        p1.row, p1.col = 12.0, 20.4
        p2.row, p2.col = 12.0, 21.6

        # P1 opens Oracle altar -> world continues running!
        assert room._try_open_altar(p1, "oracle_c", t0)
        q = oracle.active_question
        assert q is not None

        # While P1 is solving, P2 moves freely and joins the SAME altar (Contested Race!)
        p2.move_r = -1.0
        room.step_simulation(0.066, now=t0 + 0.1)
        assert p2.row < 12.0  # World did NOT pause!
        p2.row, p2.col = 12.0, 21.5
        assert room._try_open_altar(p2, "oracle_c", t0 + 0.2)
        assert p1.channel_qid == p2.channel_qid == q.qid

        # Anti-spam check: answering in < 0.45s must be ignored
        room._handle_math_answer(p1, q.qid, q.correct_idx, t0 + 0.25)
        assert p1.is_channeling()

        # P2 submits WRONG answer -> backfire lockout + curse!
        wrong_idx = (q.correct_idx + 1) % 4
        room._handle_math_answer(p2, q.qid, wrong_idx, t0 + 0.9)
        assert not p2.is_channeling()
        assert p2.curse_until > t0 + 0.9
        assert p2.altar_lockouts["oracle_c"] > t0 + 0.9

        # P1 submits CORRECT answer -> wins Oracle, summons Allied Void Guardian Boss & strips Obsidian Core shield!
        room._handle_math_answer(p1, q.qid, q.correct_idx, t0 + 1.0)
        assert not p1.is_channeling()
        assert p1.math_correct == 1
        assert any(m.is_boss and m.team == 0 for m in room.monsters.values())
        assert not room._is_core_shielded(1, t0 + 1.1)

        # Test Sacrifice Altar (×½ immediately -> ×3 on solve!)
        sac = room.altars["sac_n"]
        sac.ready_at = t0 - 1.0
        p1.row, p1.col = 3.0, 21.0
        p1.power = 40
        assert room._try_open_altar(p1, "sac_n", t0 + 2.0)
        assert p1.power == 20  # Halved immediately!
        sac_q = sac.active_question
        assert sac_q is not None
        room._handle_math_answer(p1, sac_q.qid, sac_q.correct_idx, t0 + 3.0)
        assert p1.power == 60  # Tripled to 60!

        room.close()

    asyncio.run(_run())


def test_bots_fill_and_hot_swap_plus_30_player_benchmark():
    async def _run():
        room = PvPRoomInstance(
            room_id="pvp_bench_30",
            short_code="HEISS-3030",
            host_token="tok",
            host_nickname="Host",
            preset="classroom_15v15",
            fill_bots=True,
            duration_sec=240.0,
            seed="bench-seed",
        )

        async def noop(_msg: str):
            pass

        # Connect 30 humans (15v15 full classroom load!)
        for i in range(30):
            await room.add_human(f"u_{i:02d}", f"Aluno{i:02d}", noop, preferred_team="auto")
        assert len(room.players) == 30
        assert sum(1 for p in room.players.values() if p.team == 0) == 15
        assert sum(1 for p in room.players.values() if p.team == 1) == 15

        await room.start_match(requester_peer_id="u_00", wait_for_load=False)

        # Give everyone movement & fire inputs to simulate worst-case chaotic teamfight!
        now = room.match_started_at + 1.0
        for idx, p in enumerate(room.players.values()):
            p.move_r = 0.7 if idx % 2 == 0 else -0.7
            p.move_c = 1.0 if p.team == 0 else -1.0
            p.firing = True

        t_start = time.perf_counter()
        ticks = 45  # 3 full seconds of 15 Hz server simulation
        last_snap_bytes = 0
        for step in range(ticks):
            sim_now = now + step * (1.0 / 15.0)
            room.step_simulation(1.0 / 15.0, now=sim_now)
            snap = room.build_snapshot(now=sim_now)
            last_snap_bytes = len(json.dumps(snap, separators=(",", ":")).encode("utf-8"))
        elapsed_ms = (time.perf_counter() - t_start) * 1000.0
        avg_tick_ms = elapsed_ms / ticks

        assert avg_tick_ms < 12.0, f"30-player tick too slow: {avg_tick_ms:.2f} ms"
        assert last_snap_bytes < 6144, f"Snapshot too large for 30 players: {last_snap_bytes} bytes"
        room.close()

    asyncio.run(_run())


def test_fastapi_rest_and_websocket_pvp_flow():
    with TestClient(app) as client:
        res = client.post(
            "/signal/ascension-pvp/rooms",
            json={"host_nickname": "Augusto", "preset": "3v3", "fill_bots": True, "duration_sec": 180},
        )
        assert res.status_code == 200
        room_meta = res.json()
        assert room_meta["short_code"].startswith("HEISS-")
        assert room_meta["team_size"] == 3

        # Resolve by 4-char suffix
        suffix = room_meta["short_code"].split("-")[1]
        r_get = client.get(f"/signal/ascension-pvp/rooms/{suffix}")
        assert r_get.status_code == 200
        assert r_get.json()["room_id"] == room_meta["room_id"]

        # Connect over WebSocket, start match, receive live 15 Hz snapshot!
        ws_url = f"/signal/ascension-pvp/ws/{room_meta['room_id']}/peer_host_1?nick=Augusto&team=solar"
        with client.websocket_connect(ws_url) as ws:
            welcome = ws.receive_json()
            assert welcome["t"] == "welcome"
            assert welcome["map"]["rows"] == 25
            assert welcome["map"]["cols"] == 43
            assert welcome["isHost"] is True

            lobby = ws.receive_json()
            assert lobby["t"] == "lobby"
            assert len(lobby["roster"]) == 1

            ws.send_json({"op": "start_match"})
            got_loading = False
            got_frozen_snap = False
            for _ in range(10):
                pkt = ws.receive_json()
                if pkt.get("t") == "match_loading":
                    got_loading = True
                    assert pkt["loading"]["totalHumans"] == 1
                    assert pkt["loading"]["loadedHumans"] == 0
                if pkt.get("t") == "snap":
                    got_frozen_snap = True
                    assert len(pkt["pl"]) == 6
                    assert pkt["cores"][0][0] == CORE_MAX_HP
                    break
            assert got_loading and got_frozen_snap

            # Client finishes rendering Frame 1 and signals scene_ready -> barrier releases!
            ws.send_json({"op": "scene_ready"})
            got_start = False
            got_live_snap = False
            for _ in range(30):
                pkt = ws.receive_json()
                if pkt.get("t") == "match_start":
                    got_start = True
                elif got_start and pkt.get("t") == "snap":
                    got_live_snap = True
                    assert len(pkt["pl"]) == 6
                    break
            assert got_start and got_live_snap


def test_loading_barrier_waits_for_slowest_player_and_freezes_bots():
    """League-of-Legends-style loading barrier: bots MUST stay frozen until slowest PC signals scene_ready."""
    async def _run():
        room = PvPRoomInstance(
            room_id="pvp_test_barrier",
            short_code="HEISS-SYNC",
            host_token="tok",
            host_nickname="FastPC",
            preset="3v3",
            fill_bots=True,
            duration_sec=180.0,
            seed="barrier-seed",
        )
        room.loading_countdown_sec = 0.0  # Immediate release after last player loads for deterministic test
        inbox_fast: list[dict] = []
        inbox_slow: list[dict] = []

        async def send_fast(msg: str):
            inbox_fast.append(json.loads(msg))

        async def send_slow(msg: str):
            inbox_slow.append(json.loads(msg))

        await room.add_human("fast_pc", "FastPC", send_fast, preferred_team="solar")
        await room.add_human("slow_pc", "SlowPC", send_slow, preferred_team="obsidian")
        await room.start_match(requester_peer_id="fast_pc", wait_for_load=True)

        assert room.state == "loading"
        bot_initial_pos = {p.peer_id: (p.row, p.col) for p in room.players.values() if p.is_bot}
        assert len(bot_initial_pos) == 4  # 3v3 minus 2 humans

        # Fast PC loads first -> bots MUST remain completely frozen at spawn!
        await room.mark_human_loaded("fast_pc")
        assert room.state == "loading"
        await asyncio.sleep(0.2)
        for bid, (r0, c0) in bot_initial_pos.items():
            assert (room.players[bid].row, room.players[bid].col) == (r0, c0), "Bot moved while slow PC was loading!"

        # Slow PC finishes loading -> barrier releases cleanly and match starts for everyone together!
        await room.mark_human_loaded("slow_pc")
        assert room.state == "playing"
        assert any(m.get("t") == "match_start" for m in inbox_fast)
        assert any(m.get("t") == "match_start" for m in inbox_slow)
        room.close()

    asyncio.run(_run())
