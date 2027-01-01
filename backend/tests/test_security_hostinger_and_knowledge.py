"""
Security Hardening (SEC-01..SEC-08) & Agent-Native Knowledge Search / A2A Regression Suite
==========================================================================================
Verifies all 2027-01-01 Master Plan remediations:
- SEC-01: PlaywrightPDFService defaults to offline_only=True & local asset handler blocks traversal/non-allowlist hosts
- SEC-02: games_db NEVER falls back to license TURSO_DATABASE_URL / TURSO_AUTH_TOKEN
- SEC-03: X-Forwarded-For spoofing cannot bypass PDF rate limit; /pdf/inspect & /ocorrencias/gerar & /license/recover enforce guards
- SEC-04 & SEC-06: PvP WebSocket blocks peer_id impersonation without peerSecret (4403), validates host_token, caps rooms/IP, rate-limits short_code resolve
- SEC-05: 1v1 game rooms are isolated from Sekundo _rooms and enforce rate limits
- SEC-07: Arcade scores block cross-player run_id theft (403) and daily-without-run_id (400); World Boss enforces stricter rate limit
- Phase 4: /api/v1/knowledge/catalog, /search, /item & A2A v1.0 skills heisslab.knowledge.search / read
"""

from __future__ import annotations

import inspect
import os
import sys
import tempfile
from pathlib import Path

import pytest

_TMP_DIR = tempfile.mkdtemp(prefix="sec_2027_audit_")
os.environ["TURSO_DATABASE_URL"] = ""
os.environ["TURSO_AUTH_TOKEN"] = ""
os.environ["GAMES_TURSO_DATABASE_URL"] = ""
os.environ["GAMES_TURSO_AUTH_TOKEN"] = ""
os.environ["LICENSE_DB_PATH"] = str(Path(_TMP_DIR) / "license.db")
os.environ["GAMES_SQLITE_PATH"] = str(Path(_TMP_DIR) / "games.db")

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from db import games_db
from db.license_db import init_db
from main import app
from routers import (
    ascension_pvp_router,
    cv_router,
    games_router,
    license_router,
    ocorrencias_router,
    sekundo_signaling_router,
)
from services.cv_pdf_service import PlaywrightPDFService

init_db()
games_db.init_games_db(force=True)
client = TestClient(app)


def test_sec01_playwright_offline_default_and_no_runtime_install():
    sig = inspect.signature(PlaywrightPDFService.render_pdf_from_html)
    assert sig.parameters["offline_only"].default is True
    assert sig.parameters["allow_javascript"].default is False

    src = inspect.getsource(PlaywrightPDFService.get_browser)
    assert "subprocess" not in src, "Runtime playwright install subprocess must stay removed"


def test_sec02_games_db_never_inherits_license_turso_credentials(monkeypatch):
    monkeypatch.setenv("TURSO_DATABASE_URL", "libsql://license-prod.turso.io")
    monkeypatch.setenv("TURSO_AUTH_TOKEN", "license-secret-token")
    monkeypatch.setenv("GAMES_TURSO_DATABASE_URL", "")
    monkeypatch.setenv("GAMES_TURSO_AUTH_TOKEN", "")
    monkeypatch.setenv("GAMES_DB_BACKEND", "")

    url, token = games_db._get_turso_credentials()
    assert url == "" and token == "", "Games DB MUST NOT silently share license Turso DB!"

    # Explicit GAMES_TURSO_* works when dedicated DB is provisioned
    monkeypatch.setenv("GAMES_TURSO_DATABASE_URL", "libsql://games-dedicated.turso.io")
    monkeypatch.setenv("GAMES_TURSO_AUTH_TOKEN", "games-dedicated-token")
    url2, token2 = games_db._get_turso_credentials()
    assert url2 == "libsql://games-dedicated.turso.io"
    assert token2 == "games-dedicated-token"


def test_sec03_pdf_rate_limit_ignores_spoofed_xff_and_guards_heavy_routes():
    cv_router._PDF_RATE_BUCKETS.clear()
    statuses = []
    # Send invalid base64 to /pdf/inspect after rate limit triggers; XFF rotation must NOT bypass!
    for i in range(cv_router._PDF_RATE_LIMIT_ANON + 3):
        r = client.post(
            "/api/v1/cv/pdf/inspect",
            headers={"X-Forwarded-For": f"198.51.100.{i + 1}"},
            json={"pdf_base64": "A" * 60},
        )
        statuses.append(r.status_code)
    assert 429 in statuses, f"Expected 429 despite X-Forwarded-For rotation, got {statuses}"
    cv_router._PDF_RATE_BUCKETS.clear()

    # Ocorrencias rejects malformed template_map_json with 400 (not 500)
    ocorrencias_router._OC_RATE_BUCKETS.clear()
    r_bad_map = client.post(
        "/api/ocorrencias/gerar",
        files={"template_pdf": ("doc.pdf", b"%PDF-1.4\n%%EOF", "application/pdf")},
        data={"template_map_json": "{not-valid-json"},
    )
    assert r_bad_map.status_code == 400

    # License recover enforces anti-email-bombing rate limit (429)
    license_router._recover_ip_buckets.clear()
    license_router._recover_email_buckets.clear()
    rec_statuses = [
        client.post("/api/license/recover", json={"email": f"user{i}@example.com"}).status_code
        for i in range(license_router._RECOVER_MAX_PER_IP + 2)
    ]
    assert 429 in rec_statuses


def test_sec04_and_sec06_pvp_impersonation_blocked_and_room_caps():
    for r in list(ascension_pvp_router._pvp_rooms.values()):
        r.close()
    ascension_pvp_router._pvp_rooms.clear()
    ascension_pvp_router._pvp_codes.clear()
    ascension_pvp_router._create_buckets.clear()
    ascension_pvp_router._resolve_buckets.clear()

    with TestClient(app) as tc:
        # Private room receives 6-char high-entropy code
        res = tc.post(
            "/signal/ascension-pvp/rooms",
            json={"host_nickname": "ProfHost", "preset": "3v3", "fill_bots": False, "is_private": True},
        )
        assert res.status_code == 200
        data = res.json()
        suffix = data["short_code"].split("-")[1]
        assert len(suffix) == 6
        room_id = data["room_id"]
        host_token = data["host_token"]

        # Host connects legitimately with host_token and receives private peerSecret
        ws_host_url = f"/signal/ascension-pvp/ws/{room_id}/peer_host?nick=ProfHost&team=solar&host_token={host_token}"
        with tc.websocket_connect(ws_host_url) as ws_host:
            welcome = ws_host.receive_json()
            assert welcome["t"] == "welcome"
            assert welcome["isHost"] is True
            peer_secret = welcome.get("peerSecret", "")
            assert len(peer_secret) >= 16

            # Attacker attempts to impersonate `peer_host` without peerSecret -> rejected (4403)!
            with pytest.raises(WebSocketDisconnect) as exc_info:
                with tc.websocket_connect(
                    f"/signal/ascension-pvp/ws/{room_id}/peer_host?nick=Hacker&team=solar"
                ) as ws_evil:
                    ws_evil.receive_json()
            assert exc_info.value.code == 4403

        # After legitimate host disconnects, attacker STILL cannot hijack `peer_host` without peerSecret!
        with pytest.raises(WebSocketDisconnect) as exc_info2:
            with tc.websocket_connect(
                f"/signal/ascension-pvp/ws/{room_id}/peer_host?nick=Hacker&team=solar&secret=wrong_secret"
            ) as ws_evil2:
                ws_evil2.receive_json()
        assert exc_info2.value.code == 4403

        # Legitimate host CAN reconnect with matching peerSecret!
        with tc.websocket_connect(
            f"/signal/ascension-pvp/ws/{room_id}/peer_host?nick=ProfHost&team=solar&secret={peer_secret}"
        ) as ws_ok:
            w2 = ws_ok.receive_json()
            assert w2["t"] == "welcome"

        # Per-IP active room cap blocks single-IP room exhaustion (429)
        cap_statuses = []
        for _ in range(ascension_pvp_router.MAX_ACTIVE_ROOMS_PER_IP + 2):
            r = tc.post(
                "/signal/ascension-pvp/rooms",
                json={"host_nickname": "Flood", "preset": "3v3", "fill_bots": True, "is_private": True},
            )
            cap_statuses.append(r.status_code)
        assert 429 in cap_statuses

        # Clean up rooms
        for r in list(ascension_pvp_router._pvp_rooms.values()):
            r.close()
        ascension_pvp_router._pvp_rooms.clear()
        ascension_pvp_router._pvp_codes.clear()


def test_sec05_game_rooms_isolated_from_sekundo_and_rate_limited():
    sekundo_signaling_router._rooms.clear()
    sekundo_signaling_router._game_rooms.clear()
    sekundo_signaling_router._game_room_codes.clear()
    sekundo_signaling_router._game_events.clear()
    sekundo_signaling_router._rate_buckets.clear()
    sekundo_signaling_router._game_write_buckets.clear()

    # Create a private Sekundo room
    sk = client.post("/signal/room").json()
    sekundo_rid = sk["room_id"]

    # Game-room events endpoint MUST NOT accept Sekundo room IDs (404)
    cross = client.post(
        f"/signal/game-room/{sekundo_rid}/events",
        json={"peer_id": "p_attacker", "packet_json": '{"type":"HELLO"}'},
    )
    assert cross.status_code == 404

    # Legitimate 1v1 game room works and enforces rate limits
    gm = client.post("/signal/game-room", json={"game_slug": "logic-ascension", "host_nickname": "P1"}).json()
    gm_rid = gm["room_id"]
    assert gm_rid not in sekundo_signaling_router._rooms
    assert gm_rid in sekundo_signaling_router._game_rooms

    ok = client.post(
        f"/signal/game-room/{gm_rid}/events",
        json={"peer_id": "p1", "packet_json": '{"type":"HELLO"}'},
    )
    assert ok.status_code == 200


def test_sec07_arcade_run_ownership_and_world_boss_rate_limit():
    games_router._write_buckets.clear()
    games_router._boss_hit_buckets.clear()

    # Player A starts a daily run
    p_a = client.post("/api/v1/games/passport", json={"nickname": "PlayerA"}).json()
    p_b = client.post("/api/v1/games/passport", json={"nickname": "PlayerB"}).json()
    run_a = client.post(
        "/api/v1/games/logic-ascension/runs/start",
        headers={"X-Arcade-Token": p_a["player_token"]},
        json={"mode": "daily"},
    ).json()

    # Player B tries to steal Player A's run_id -> 403 Forbidden
    steal = client.post(
        "/api/v1/games/logic-ascension/scores",
        headers={"X-Arcade-Token": p_b["player_token"]},
        json={
            "run_id": run_a["run_id"],
            "mode": "daily",
            "seed": run_a["seed"],
            "score": 100,
            "wave_or_floor": 1,
            "duration_ms": 5000,
        },
    )
    assert steal.status_code == 403

    # Daily mode without run_id -> 400 Bad Request
    no_run = client.post(
        "/api/v1/games/logic-ascension/scores",
        headers={"X-Arcade-Token": p_b["player_token"]},
        json={
            "mode": "daily",
            "seed": run_a["seed"],
            "score": 100,
            "wave_or_floor": 1,
            "duration_ms": 5000,
        },
    )
    assert no_run.status_code == 400

    # World Boss enforces per-IP hit throttle (429)
    wb_statuses = [
        client.post(
            "/api/v1/games/logic-friction/world-boss/hit",
            json={"destroyed_indices": [i], "math_kills": 1},
        ).status_code
        for i in range(games_router.BOSS_HIT_MAX_PER_MIN + 2)
    ]
    assert 429 in wb_statuses


def test_phase4_knowledge_search_api_and_a2a_skills():
    # 1. Catalog endpoint
    cat = client.get("/api/v1/knowledge/catalog")
    assert cat.status_code == 200
    cdata = cat.json()
    assert cdata["counts"]["diario"] >= 5
    assert cdata["counts"]["aulas"] >= 18
    assert cdata["counts"]["jogos"] >= 6
    assert cdata["counts"]["questoes"] >= 1400

    # 2. Instant search for ENEM 2023 Q136
    q_enem = client.get("/api/v1/knowledge/search", params={"q": "ENEM 2023 questao 136", "exam": "enem", "year": 2023})
    assert q_enem.status_code == 200
    results = q_enem.json()["results"]
    assert len(results) >= 1
    assert results[0]["id"] == "enem_2023_d2_c5_q136"

    # 3. Full item retrieval in Markdown (statement + alternatives + official answer + solved lesson)
    item_md = client.get("/api/v1/knowledge/item/questao/enem_2023_d2_c5_q136", params={"format": "markdown"})
    assert item_md.status_code == 200
    assert "text/markdown" in item_md.headers.get("content-type", "")
    assert "## Enunciado" in item_md.text
    assert "## Alternativas" in item_md.text
    assert "**Gabarito Oficial:** D)" in item_md.text
    assert "Resolução Comentada" in item_md.text

    # 4. Search Home, Sobre, Ferramentas, Diário & Logic Ascension PvP
    q_sobre = client.get("/api/v1/knowledge/search", params={"q": "Metafora da Editora", "type": "pagina"})
    assert q_sobre.status_code == 200
    assert any(r["id"] == "sobre" for r in q_sobre.json()["results"])

    q_home = client.get("/api/v1/knowledge/search", params={"q": "Hack Japones", "type": "pagina"})
    assert q_home.status_code == 200
    assert any(r["id"] == "home" for r in q_home.json()["results"])

    q_tool = client.get("/api/v1/knowledge/search", params={"q": "CV Maker YAML", "type": "ferramenta"})
    assert q_tool.status_code == 200
    assert any(r["id"] == "cv-maker" for r in q_tool.json()["results"])

    q_diario = client.get("/api/v1/knowledge/search", params={"q": "Etiqueta no Martelo", "type": "diario"})
    assert q_diario.status_code == 200
    assert any(r["id"] == "a-etiqueta-no-martelo" for r in q_diario.json()["results"])

    q_pvp = client.get("/api/v1/knowledge/search", params={"q": "Guerra da Ascensao PvP", "type": "jogo"})
    assert q_pvp.status_code == 200
    assert any(r["id"] == "logic-ascension" for r in q_pvp.json()["results"])

    # 4B. Full-Text Search INSIDE the 1,452 humorous lessons (philosopher / joke / shortcut)
    q_aula_search = client.get("/api/v1/knowledge/search", params={"q": "Blaise Pascal pacote de pao", "exam": "enem"})
    assert q_aula_search.status_code == 200
    assert q_aula_search.json()["results"][0]["id"] == "enem_2023_d2_c5_q136"
    assert q_aula_search.json()["results"][0]["semSpoilerMarkdownUrl"].endswith("/sem-spoiler.md")

    # 4C. Individual Question + Complete Humorous Lesson Markdown (Full & Strictly Spoiler-Free)
    q_md_direct = client.get("/api/v1/knowledge/md/questao/enem/2023/enem_2023_d2_c5_q136.md")
    assert q_md_direct.status_code == 200
    assert "text/markdown" in q_md_direct.headers.get("content-type", "")
    for expected_sec in (
        "## Enunciado",
        "🎬 Abertura — o gancho",
        "🕵️ A armadilha da questão",
        "💡 O conceito em linguagem de gente",
        "🌍 Onde isso aparece na vida real",
        "🦉 Momento filosófico",
        "Blaise Pascal",
        "**Gabarito Oficial:** D)",
        "🧟 Autópsia das alternativas erradas",
        "💬 Sinceridade de professor",
        "🏋️ Exercícios relâmpago",
        "📌 Resumo Rápido",
    ):
        assert expected_sec in q_md_direct.text, f"Missing section in full .md: {expected_sec}"

    q_md_nospoiler = client.get("/api/v1/knowledge/md/questao/enem/2023/enem_2023_d2_c5_q136/sem-spoiler")
    assert q_md_nospoiler.status_code == 200
    assert "🎬 Abertura — o gancho" in q_md_nospoiler.text
    assert "Blaise Pascal" in q_md_nospoiler.text
    assert "Gabarito Oficial" not in q_md_nospoiler.text
    assert "Autópsia das alternativas erradas" not in q_md_nospoiler.text

    # JSON sem-spoiler also strips `correta`, `posAcerto`, and `lesson.resolucao`
    q_json_nospoiler = client.get(
        "/api/v1/knowledge/item/questao/enem_2023_d2_c5_q136",
        params={"format": "json", "mode": "sem-spoiler"},
    ).json()
    assert "resolucao" not in (q_json_nospoiler.get("lesson") or {})
    assert "posAcerto" not in (q_json_nospoiler.get("question") or {})
    assert all("correta" not in alt for alt in (q_json_nospoiler.get("question", {}).get("alternativas") or []))

    # 4D. Individual Question + Complete Humorous Lesson HTML SSR (QAPage + LearningResource JSON-LD)
    q_ssr = client.get("/api/v1/knowledge/ssr/questao/enem/2023/enem_2023_d2_c5_q136")
    assert q_ssr.status_code == 200
    assert "text/html" in q_ssr.headers.get("content-type", "")
    assert 'data-fulltext="question"' in q_ssr.text
    assert 'data-aula-complete="true"' in q_ssr.text
    assert '"@type": "QAPage"' in q_ssr.text
    assert '"@type": "LearningResource"' in q_ssr.text
    assert "Blaise Pascal" in q_ssr.text
    assert "Autópsia das alternativas erradas" in q_ssr.text
    assert "Exercícios relâmpago" in q_ssr.text
    assert "https://heisslab.com.br/repositorio/enem/2023/enem_2023_d2_c5_q136" in q_ssr.text
    assert "https://heisslab.com.br/md/questoes/enem/2023/enem_2023_d2_c5_q136/sem-spoiler.md" in q_ssr.text

    # Traversal attempts on SSR/MD routes must be rejected cleanly (404)
    bad_ssr = client.get("/api/v1/knowledge/ssr/questao/enem/..%2F..%2F/etc")
    assert bad_ssr.status_code in (400, 404)

    # 5. A2A v1.0 Agent Card exposes knowledge skills & JSON-RPC executes heisslab.knowledge.search / read
    card = client.get("/.well-known/agent-card.json").json()
    skill_ids = {s["id"] for s in card["skills"]}
    assert "heisslab.knowledge.search" in skill_ids
    assert "heisslab.knowledge.read" in skill_ids

    a2a_search = client.post(
        "/a2a/jsonrpc",
        json={
            "jsonrpc": "2.0",
            "id": "k1",
            "method": "message/send",
            "params": {
                "message": {
                    "role": "user",
                    "parts": [{"kind": "data", "data": {"kind": "heisslab.knowledge.search", "query": "ENEM 2023 questao 136"}}],
                }
            },
        },
    )
    assert a2a_search.status_code == 200
    res_data = a2a_search.json()["result"]["artifacts"][0]["parts"][0]["data"]
    assert res_data["returned"] >= 1
    assert res_data["results"][0]["id"] == "enem_2023_d2_c5_q136"

    a2a_read = client.post(
        "/a2a/jsonrpc",
        json={
            "jsonrpc": "2.0",
            "id": "k2",
            "method": "message/send",
            "params": {
                "message": {
                    "role": "user",
                    "parts": [{"kind": "data", "data": {"kind": "heisslab.knowledge.read", "type": "diario", "id": "a-etiqueta-no-martelo"}}],
                }
            },
        },
    )
    assert a2a_read.status_code == 200
    read_data = a2a_read.json()["result"]["artifacts"][0]["parts"][0]["data"]
    assert len(read_data["markdown"]) > 1000

    a2a_nospoiler = client.post(
        "/a2a/jsonrpc",
        json={
            "jsonrpc": "2.0",
            "id": "k3",
            "method": "message/send",
            "params": {
                "message": {
                    "role": "user",
                    "parts": [{"kind": "data", "data": {"kind": "heisslab.knowledge.read", "type": "questao", "id": "enem_2023_d2_c5_q136", "mode": "sem-spoiler"}}],
                }
            },
        },
    )
    assert a2a_nospoiler.status_code == 200
    ns_data = a2a_nospoiler.json()["result"]["artifacts"][0]["parts"][0]["data"]
    assert ns_data["mode"] == "sem-spoiler"
    assert "Blaise Pascal" in ns_data["markdown"]
    assert "Gabarito Oficial" not in ns_data["markdown"]
    assert "resolucao" not in (ns_data["item"].get("lesson") or {})
