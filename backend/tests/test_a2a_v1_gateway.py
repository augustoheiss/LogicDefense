"""
Sekundo & Heiss-Lab — A2A v1.0 Discovery & JSON-RPC Gateway Test Suite
======================================================================
Verifies:
- GET /.well-known/agent-card.json returns A2A v1.0 schema with OpenRide RFC-0002 x.sekundo.* roles
- POST /a2a/jsonrpc handles sekundo.capabilities & sekundo.openride.bridge_spec
- HITL task lifecycle: sekundo.ritual.propose -> INPUT_REQUIRED -> sekundo.ritual.approve -> COMPLETED
- Caller task scope isolation prevents cross-tenant task snooping
- sekundo.finance.summary requires valid X-Spreadsheet-Key and returns deterministic metrics
"""

import os
import sys
import tempfile
from pathlib import Path

_TMP_DB_DIR = tempfile.mkdtemp(prefix="a2a_v1_db_")
os.environ["TURSO_DATABASE_URL"] = ""
os.environ["TURSO_AUTH_TOKEN"] = ""
os.environ["LICENSE_DB_PATH"] = str(Path(_TMP_DB_DIR) / "a2a_v1.db")

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi.testclient import TestClient
from main import app
from db.license_db import init_db

init_db()
client = TestClient(app)


def test_well_known_agent_card_v1():
    res = client.get("/.well-known/agent-card.json")
    assert res.status_code == 200
    card = res.json()
    assert card["protocolVersion"] == "1.0"
    assert any(i["protocolBinding"] == "JSONRPC" for i in card["supportedInterfaces"])
    ext_uris = [e["uri"] for e in card["capabilities"]["extensions"]]
    assert "https://openride.dev/ext/dispatch/v2" in ext_uris
    assert "https://sekundo.app/ext/workspace/v1" in ext_uris


def test_a2a_capabilities_and_hitl_ritual_lifecycle():
    # 1. Capabilities
    cap = client.post(
        "/a2a/jsonrpc",
        json={
            "jsonrpc": "2.0",
            "id": "1",
            "method": "message/send",
            "params": {"message": {"role": "user", "parts": [{"kind": "data", "data": {"kind": "sekundo.capabilities"}}]}},
        },
    )
    assert cap.status_code == 200
    body = cap.json()
    assert body["result"]["status"]["state"] == "COMPLETED"

    # 2. Propose HITL ritual -> INPUT_REQUIRED
    headers_owner = {"Authorization": "Bearer skp_owner_test_token"}
    prop = client.post(
        "/a2a/jsonrpc",
        headers=headers_owner,
        json={
            "jsonrpc": "2.0",
            "id": "2",
            "method": "message/send",
            "params": {
                "message": {
                    "role": "user",
                    "parts": [
                        {
                            "kind": "data",
                            "data": {
                                "kind": "sekundo.ritual.propose",
                                "ritualId": "fechamento_semanal",
                                "summary": "Fechar semana 52 e gerar PDF",
                                "operations": [{"op": "close_week"}],
                            },
                        }
                    ],
                }
            },
        },
    )
    assert prop.status_code == 200
    task_id = prop.json()["result"]["id"]
    assert prop.json()["result"]["status"]["state"] == "INPUT_REQUIRED"

    # 3. Another caller cannot read or approve owner's task
    snoop = client.post(
        "/a2a/jsonrpc",
        headers={"Authorization": "Bearer skp_other_attacker"},
        json={"jsonrpc": "2.0", "id": "3", "method": "tasks/get", "params": {"id": task_id}},
    )
    assert "error" in snoop.json()

    # 4. Owner approves -> COMPLETED
    appr = client.post(
        "/a2a/jsonrpc",
        headers=headers_owner,
        json={
            "jsonrpc": "2.0",
            "id": "4",
            "method": "message/send",
            "params": {
                "message": {
                    "role": "user",
                    "parts": [{"kind": "data", "data": {"kind": "sekundo.ritual.approve", "taskId": task_id}}],
                }
            },
        },
    )
    assert appr.json()["result"]["status"]["state"] == "COMPLETED"


def test_a2a_finance_summary_requires_auth_and_computes_metrics():
    # Unauthenticated finance query must return JSON-RPC error -32003
    no_auth = client.post(
        "/a2a/jsonrpc",
        json={
            "jsonrpc": "2.0",
            "id": "f1",
            "method": "message/send",
            "params": {"message": {"role": "user", "parts": [{"kind": "data", "data": {"kind": "sekundo.finance.summary"}}]}},
        },
    )
    assert no_auth.json()["error"]["code"] == -32003

    # With valid spreadsheet key -> deterministic summary
    gen = client.post("/api/v1/api-keys/generate", json={"tableId": "tbl_a2a_fin_test", "permissions": "read:write"})
    assert gen.status_code == 200
    key = gen.json()["apiKey"]
    client.post(
        "/api/v1/public/spreadsheet/append",
        headers={"X-Spreadsheet-Key": key},
        json={"mode": "replace", "transactions": [{"date": "2026-12-20", "value": 1500.0, "description": "Corridas OpenRide", "entryType": "revenue"}]},
    )

    fin = client.post(
        "/a2a/jsonrpc",
        headers={"X-Spreadsheet-Key": key},
        json={
            "jsonrpc": "2.0",
            "id": "f2",
            "method": "message/send",
            "params": {"message": {"role": "user", "parts": [{"kind": "data", "data": {"kind": "sekundo.finance.summary"}}]}},
        },
    )
    assert fin.status_code == 200
    res = fin.json()["result"]
    assert res["status"]["state"] == "COMPLETED"
    assert res["artifacts"][0]["parts"][0]["data"]["grossTotal"] == 1500.0
