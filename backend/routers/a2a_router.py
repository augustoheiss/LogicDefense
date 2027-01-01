"""
Sekundo & Heiss-Lab — A2A v1.0 Discovery (`/.well-known/agent-card.json`) & JSON-RPC 2.0 Gateway
=================================================================================================
Exposes a real A2A v1.0 interface interoperable with OpenRide (`@a2a-js/sdk`, RFC-0002 `x.sekundo.*`)
and external AI agent runtimes (Claude, Antigravity, Cursor, Python `a2a-sdk`):

- `GET  /.well-known/agent-card.json` — Official A2A v1.0 AgentCard (Sekundo + Heiss-Lab PDF Studio)
- `GET  /a2a/health`                  — A2A gateway readiness & supported skills
- `POST /a2a/jsonrpc`                 — A2A v1.0 JSON-RPC 2.0 (`message/send`, `tasks/get`, `tasks/cancel`)
  Supports deterministic 0-token actions (`Part.data` JSON):
    * `sekundo.capabilities`         — Machine-readable capability & OpenRide bridge contract
    * `sekundo.openride.bridge_spec` — Exact OpenRide RFC-0002 / `/api/v1/finance` integration contract
    * `sekundo.finance.summary`      — Live financial summary (requires `X-Spreadsheet-Key`)
    * `sekundo.finance.context`      — Live Markdown DRE context (requires `X-Spreadsheet-Key`)
    * `sekundo.ritual.propose`       — Creates an HITL task in `INPUT_REQUIRED` state awaiting human sign-off
    * `sekundo.ritual.approve`       — Transitions an `INPUT_REQUIRED` ritual task to `COMPLETED`
"""

import secrets
import time
from collections import OrderedDict
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Header, Request
from fastapi.responses import JSONResponse

router = APIRouter(tags=["A2A v1.0 Agent Gateway"])

MAX_TASKS = 500
TASK_TTL_SECONDS = 3600
_tasks: OrderedDict[str, dict[str, Any]] = OrderedDict()


def _prune_tasks() -> None:
    now = time.time()
    expired = [tid for tid, t in _tasks.items() if now - t["_created_ts"] > TASK_TTL_SECONDS]
    for tid in expired:
        _tasks.pop(tid, None)
    while len(_tasks) > MAX_TASKS:
        _tasks.popitem(last=False)


def _public_task_view(task: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in task.items() if not k.startswith("_")}


def build_gateway_agent_card() -> dict[str, Any]:
    return {
        "protocolVersion": "1.0",
        "name": "Heiss-Lab & Sekundo Sovereign Agent Hub",
        "description": (
            "Portal Educacional Heiss-Lab (Busca determinística em Diário de Bordo, 18 Aulas LaTeX/PDF, "
            "1.452 Questões Oficiais ENEM/SENAI/ETEC e 6 Jogos Matemáticos) + Sekundo Local-First Sovereign "
            "Workspace (10 Universal Law Engines, Coin-Engine Finance Ledger, GIS/CAD Territories, Privilege "
            "Schedules, SDOC PDF Studio) + CV Maker 4.0 Universal PDF Compiler. 90/10 deterministic (0 LLM tokens), "
            "BYOK-only, Zero-PII, and interoperable with OpenRide A2A v1.0 (did:key + RFC-0002 x.sekundo.*)."
        ),
        "version": "4.2.0",
        "url": "https://heisslab.com.br",
        "supportedInterfaces": [
            {
                "url": "https://api.heisslab.com.br/a2a/jsonrpc",
                "protocolBinding": "JSONRPC",
                "protocolVersion": "1.0",
            },
            {
                "url": "https://heisslab.com.br/a2a/jsonrpc",
                "protocolBinding": "JSONRPC",
                "protocolVersion": "1.0",
            },
        ],
        "provider": {
            "organization": "Heiss-Lab / LogicDefense / Sekundo",
            "url": "https://heisslab.com.br",
        },
        "capabilities": {
            "streaming": False,
            "pushNotifications": False,
            "stateTransitionHistory": True,
            "extensions": [
                {
                    "uri": "https://openride.dev/ext/dispatch/v2",
                    "description": "OpenRide RFC-0002 Interoperability Profile (did:key + x.sekundo.* roles)",
                    "required": False,
                    "params": {
                        "protocolVersion": "0.2.0",
                        "primaryRole": "x.sekundo.workspace_hub",
                        "serviceRoles": [
                            "x.sekundo.workspace_hub",
                            "x.sekundo.finance_copilot",
                            "x.sekundo.territory_ops",
                            "x.sekundo.schedule_ops",
                            "x.sekundo.doc_studio",
                        ],
                        "openRideFinanceBridge": {
                            "supportedFormats": ["sekundo_omni", "moeda_v3"],
                            "acceptedKeyPrefixes": ["am_sheet_live_", "orfk_", "orp_"],
                        },
                        "languages": ["pt-BR", "en"],
                    },
                },
                {
                    "uri": "https://sekundo.app/ext/workspace/v1",
                    "description": "Sekundo Local-First Workspace, HITL Ritual Governance & MCP/OpenAPI Discovery",
                    "required": False,
                    "params": {
                        "protocolVersion": "1.0.0",
                        "hitlConfirmationRequired": True,
                        "zeroKnowledgeRelay": True,
                        "byokOnly": True,
                        "openapi": "https://api.heisslab.com.br/api/v1/openapi.json",
                        "mcpPackages": [
                            {
                                "name": "@heisslab/sekundo-mcp",
                                "command": "npx -y @heisslab/sekundo-mcp",
                                "transports": ["stdio"],
                                "toolCount": 14,
                            },
                            {
                                "name": "@heisslab/cv-maker-mcp",
                                "command": "npx -y @heisslab/cv-maker-mcp",
                                "transports": ["stdio"],
                                "toolCount": 12,
                            },
                        ],
                    },
                },
            ],
        },
        "securitySchemes": {
            "spreadsheetApiKey": {
                "type": "apiKey",
                "in": "header",
                "name": "X-Spreadsheet-Key",
                "description": "Revocable scoped ledger key (`am_sheet_live_*` or OpenRide `orfk_*`).",
            },
            "bearerAuth": {
                "type": "http",
                "scheme": "bearer",
                "description": "Personal revocable A2A token (`skp_*` or OpenRide `orp_*`).",
            },
            "byokGemini": {
                "type": "apiKey",
                "in": "header",
                "name": "X-Gemini-API-Key",
                "description": "Optional client-supplied BYOK key for AI synthesis endpoints (never stored server-side).",
            },
        },
        "defaultInputModes": ["application/json", "text/plain"],
        "defaultOutputModes": ["application/json", "text/markdown", "application/pdf"],
        "endpoints": {
            "a2aJsonRpc": "https://api.heisslab.com.br/a2a/jsonrpc",
            "openapi": "https://heisslab.com.br/api/v1/openapi.json",
            "knowledgeCatalog": "https://heisslab.com.br/api/v1/knowledge/catalog",
            "knowledgeSearch": "https://heisslab.com.br/api/v1/knowledge/search",
            "knowledgeItem": "https://heisslab.com.br/api/v1/knowledge/item/{type}/{id}",
            "llmsTxt": "https://heisslab.com.br/llms.txt",
            "llmsFullTxt": "https://heisslab.com.br/llms-full.txt",
            "markdownRoot": "https://heisslab.com.br/md/index.md",
            "questionsMarkdownIndex": "https://heisslab.com.br/md/questoes/index.md",
            "sitemapIndex": "https://heisslab.com.br/sitemap-index.xml",
            "sekundoApp": "https://heisslab.com.br/laboratorio/sekundo",
            "sekundoCoin": "https://heisslab.com.br/laboratorio/sekundo/coin",
            "sekundoAgentHub": "https://heisslab.com.br/laboratorio/sekundo/agent-hub",
            "portableSkill": "https://heisslab.com.br/skills/heisslab-pdf-studio/SKILL.md",
            "yamlToPdf": "https://heisslab.com.br/api/v1/cv/pdf",
            "universalDocumentPdf": "https://heisslab.com.br/api/v1/documents/pdf",
        },
        "skills": [
            {
                "id": "heisslab.knowledge.search",
                "name": "Heiss-Lab Full-Text Knowledge & Exam Search (0 Tokens)",
                "description": "Deterministic <15ms full-text search across Diário de Bordo, 18 LaTeX/PDF math lessons, 1,452 ENEM/SENAI/ETEC official questions, 6 games (including Logic Ascension 3D/PvP), and lab tools.",
                "tags": ["search", "knowledge", "education", "enem", "senai", "etec", "deterministic"],
            },
            {
                "id": "heisslab.knowledge.read",
                "name": "Heiss-Lab Full Document & Solved Question Reader (0 Tokens)",
                "description": "Returns the complete Markdown and structured JSON for any Diário article, math lesson, game, tool, or official ENEM/SENAI/ETEC question (including full pedagogical solution).",
                "tags": ["read", "markdown", "knowledge", "education", "enem"],
            },
            {
                "id": "sekundo.capabilities",
                "name": "Sekundo Capability & Ecosystem Discovery",
                "description": "Returns machine-readable contracts for Sekundo engines, OpenRide A2A interop, and MCP tools.",
                "tags": ["discovery", "a2a", "openride", "mcp"],
            },
            {
                "id": "sekundo.finance.ledger",
                "name": "Coin-Engine Financial Ledger & OpenRide Wallet Bridge",
                "description": "Deterministic DRE summary, Markdown analysis context, batch sync, and lossless sekundo_omni / moeda_v3 export.",
                "tags": ["finance", "ledger", "openride", "deterministic"],
            },
            {
                "id": "sekundo.ritual.propose",
                "name": "HITL Governed Ritual Proposals (sekundo.app.yaml)",
                "description": "Proposes workspace mutations entering TaskState INPUT_REQUIRED until explicit human confirmation.",
                "tags": ["hitl", "rituals", "governance"],
            },
            {
                "id": "sekundo.territory.dispatch",
                "name": "Territory GIS/CAD & Walking Sequence Operations",
                "description": "Offline-first territory coverage, GeoJSON/KML/XLSX interoperability, and tactical cards.",
                "tags": ["gis", "cad", "territories"],
            },
            {
                "id": "sekundo.schedule.assign",
                "name": "Privilege Rotation & Conflict-Free Scheduling",
                "description": "Fair 26-capability rotation matrix with SwapLedger state machine and WhatsApp/ICS outputs.",
                "tags": ["schedule", "roster", "rotation"],
            },
            {
                "id": "sekundo.doc.compile",
                "name": "SDOC Vector PDF Studio & Universal Document Compiler",
                "description": "Compiles structured YAML into publication-grade Smart PDFs (0 Type3) with lossless embedded source.",
                "tags": ["pdf", "sdoc", "cv-maker", "documents"],
            },
        ],
    }


@router.get("/.well-known/agent-card.json")
async def get_well_known_agent_card():
    return JSONResponse(
        content=build_gateway_agent_card(),
        headers={"Cache-Control": "no-cache"},
    )


@router.get("/a2a/health")
async def a2a_health():
    _prune_tasks()
    return {
        "status": "online",
        "protocol": "a2a-v1.0",
        "active_tasks": len(_tasks),
        "agent_card_url": "/.well-known/agent-card.json",
    }


def _jsonrpc_ok(req_id: Any, result: Any) -> JSONResponse:
    return JSONResponse(content={"jsonrpc": "2.0", "id": req_id, "result": result})


def _jsonrpc_err(req_id: Any, code: int, message: str, data: Any = None, http_status: int = 200) -> JSONResponse:
    err: dict[str, Any] = {"code": code, "message": message}
    if data is not None:
        err["data"] = data
    return JSONResponse(
        status_code=http_status,
        content={"jsonrpc": "2.0", "id": req_id, "error": err},
    )


def _extract_action_from_message(params: dict[str, Any]) -> dict[str, Any]:
    msg = params.get("message") or {}
    parts = msg.get("parts") or []
    for part in parts:
        if isinstance(part, dict):
            if isinstance(part.get("data"), dict):
                return part["data"]
            if part.get("kind") == "data" and isinstance(part.get("data"), dict):
                return part["data"]
    if isinstance(params.get("action"), dict):
        return params["action"]
    return {"kind": "sekundo.capabilities"}


def _make_task(
    state: str,
    result_data: dict[str, Any],
    summary_text: str,
    context_id: Optional[str] = None,
    owner_scope: Optional[str] = None,
) -> dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    task_id = f"tsk_sk_{secrets.token_hex(12)}"
    task = {
        "id": task_id,
        "contextId": context_id or f"ctx_sk_{secrets.token_hex(8)}",
        "status": {
            "state": state,
            "timestamp": now_iso,
            "message": {
                "role": "agent",
                "parts": [
                    {"kind": "text", "text": summary_text},
                    {"kind": "data", "data": result_data},
                ],
            },
        },
        "artifacts": [
            {
                "artifactId": f"art_{secrets.token_hex(6)}",
                "name": result_data.get("kind", "sekundo.result"),
                "parts": [{"kind": "data", "data": result_data}],
            }
        ],
        "_created_ts": time.time(),
        "_owner_scope": owner_scope or "public",
    }
    _tasks[task_id] = task
    return task


@router.post("/a2a/jsonrpc")
async def a2a_jsonrpc_endpoint(
    request: Request,
    x_spreadsheet_key: Optional[str] = Header(None, alias="X-Spreadsheet-Key"),
    authorization: Optional[str] = Header(None, alias="Authorization"),
):
    """
    A2A v1.0 JSON-RPC 2.0 Dispatcher (`message/send`, `tasks/get`, `tasks/cancel`).
    """
    _prune_tasks()
    try:
        body = await request.json()
    except Exception:
        return _jsonrpc_err(None, -32700, "Parse error: invalid JSON body.")

    if not isinstance(body, dict) or body.get("jsonrpc") != "2.0" or not body.get("method"):
        return _jsonrpc_err(body.get("id") if isinstance(body, dict) else None, -32600, "Invalid Request")

    req_id = body.get("id")
    method = str(body.get("method"))
    params = body.get("params") if isinstance(body.get("params"), dict) else {}

    # Derive caller scope hash for task isolation (never leak tasks across callers)
    raw_cred = (x_spreadsheet_key or authorization or "").strip()
    owner_scope = "public"
    if raw_cred:
        import hashlib
        owner_scope = hashlib.sha256(raw_cred.encode("utf-8")).hexdigest()[:16]

    if method in ("agent/authenticatedExtendedCard", "agent/card"):
        return _jsonrpc_ok(req_id, build_gateway_agent_card())

    if method == "tasks/get":
        tid = str(params.get("id") or "").strip()
        task = _tasks.get(tid)
        if not task or task.get("_owner_scope") != owner_scope:
            return _jsonrpc_err(req_id, -32001, "Task not found or not accessible in caller scope.")
        return _jsonrpc_ok(req_id, _public_task_view(task))

    if method == "tasks/cancel":
        tid = str(params.get("id") or "").strip()
        task = _tasks.get(tid)
        if not task or task.get("_owner_scope") != owner_scope:
            return _jsonrpc_err(req_id, -32001, "Task not found or not accessible in caller scope.")
        task["status"]["state"] = "CANCELED"
        task["status"]["timestamp"] = datetime.now(timezone.utc).isoformat()
        return _jsonrpc_ok(req_id, _public_task_view(task))

    if method not in ("message/send", "tasks/send"):
        return _jsonrpc_err(req_id, -32601, f"Method not found: {method}")

    action = _extract_action_from_message(params)
    kind = str(action.get("kind") or "sekundo.capabilities").strip()
    context_id = params.get("contextId")

    if kind == "heisslab.knowledge.search":
        from routers.knowledge_router import format_search_markdown, search_knowledge_records

        query_str = str(action.get("query") or action.get("q") or "").strip()[:200]
        item_type = str(action.get("type") or "all").strip()
        exam_val = str(action.get("exam") or "").strip() or None
        raw_year = action.get("year")
        year_val = int(raw_year) if isinstance(raw_year, int) or (isinstance(raw_year, str) and raw_year.isdigit()) else None
        raw_limit = action.get("limit", 10)
        limit_val = int(raw_limit) if isinstance(raw_limit, int) or (isinstance(raw_limit, str) and raw_limit.isdigit()) else 10

        search_res = search_knowledge_records(
            q=query_str,
            item_type=item_type,
            exam=exam_val,
            year=year_val,
            limit=limit_val,
        )
        data = {
            "kind": "heisslab.knowledge.search.response",
            **search_res,
            "markdown": format_search_markdown(search_res),
        }
        task = _make_task(
            "COMPLETED",
            data,
            f"Encontrados {search_res['totalMatches']} resultado(s) no acervo Heiss-Lab (retornando {search_res['returned']}).",
            context_id,
            owner_scope,
        )
        return _jsonrpc_ok(req_id, _public_task_view(task))

    if kind == "heisslab.knowledge.read":
        from routers.knowledge_router import (
            _is_no_spoiler_mode,
            format_item_markdown,
            get_knowledge_item_record,
            strip_spoiler_from_item,
        )

        item_type = str(action.get("type") or "").strip()
        item_id = str(action.get("id") or action.get("slug") or "").strip()
        mode = str(action.get("mode") or "completo").strip()
        item = get_knowledge_item_record(item_type, item_id)
        if not item:
            return _jsonrpc_err(req_id, -32001, f"Knowledge item not found: {item_type}/{item_id}")
        out_item = strip_spoiler_from_item(item) if _is_no_spoiler_mode(mode) else item
        data = {
            "kind": "heisslab.knowledge.read.response",
            "mode": "sem-spoiler" if _is_no_spoiler_mode(mode) else "completo",
            "item": out_item,
            "markdown": format_item_markdown(item, mode=mode),
        }
        task = _make_task(
            "COMPLETED",
            data,
            f"Conteúdo carregado ({data['mode']}): {item.get('title') or item_id}.",
            context_id,
            owner_scope,
        )
        return _jsonrpc_ok(req_id, _public_task_view(task))

    if kind == "sekundo.capabilities":
        data = {
            "kind": "sekundo.capabilities.response",
            "protocolVersion": "1.0",
            "deterministicZeroTokens": True,
            "byokOnly": True,
            "skills": [s["id"] for s in build_gateway_agent_card()["skills"]],
            "mcp": {"package": "@heisslab/sekundo-mcp", "command": "npx -y @heisslab/sekundo-mcp"},
            "openapi": "https://api.heisslab.com.br/api/v1/openapi.json",
            "openrideInterop": {
                "didMethod": "did:key (Ed25519 0xed01)",
                "cardSignature": "openride-card+jws (RFC 8785 JCS)",
                "serviceRoles": ["x.sekundo.workspace_hub", "x.sekundo.finance_copilot", "x.sekundo.territory_ops"],
            },
        }
        task = _make_task("COMPLETED", data, "Sekundo A2A v1.0 capabilities ready.", context_id, owner_scope)
        return _jsonrpc_ok(req_id, _public_task_view(task))

    if kind == "sekundo.openride.bridge_spec":
        data = {
            "kind": "sekundo.openride.bridge_spec.response",
            "openrideDirectoryDiscover": "https://openride.network/api/directory/discover",
            "openrideFinanceEndpoints": {
                "summary": "https://openride.network/api/v1/finance/summary",
                "export": "https://openride.network/api/v1/finance/export",
                "batchSync": "https://openride.network/api/v1/finance/transactions/batch-sync",
            },
            "sharedLedgerFormats": ["sekundo_omni", "moeda_v3"],
            "acceptedHeaders": ["X-Spreadsheet-Key", "X-OpenRide-Finance-Key", "Authorization"],
        }
        task = _make_task("COMPLETED", data, "OpenRide <-> Sekundo interoperability spec.", context_id, owner_scope)
        return _jsonrpc_ok(req_id, _public_task_view(task))

    if kind == "sekundo.ritual.propose":
        ritual_id = str(action.get("ritualId") or "unnamed_ritual").strip()[:64]
        summary = str(action.get("summary") or f"Proposta de ritual '{ritual_id}'").strip()[:280]
        operations = action.get("operations") if isinstance(action.get("operations"), list) else []
        data = {
            "kind": "sekundo.ritual.proposal",
            "ritualId": ritual_id,
            "summary": summary,
            "operationsCount": len(operations),
            "requiresHumanConfirmation": True,
            "nextAction": "sekundo.ritual.approve",
        }
        task = _make_task(
            "INPUT_REQUIRED",
            data,
            f"Ritual '{ritual_id}' aguarda confirmação humana (HITL confirmar:true).",
            context_id,
            owner_scope,
        )
        return _jsonrpc_ok(req_id, _public_task_view(task))

    if kind == "sekundo.ritual.approve":
        target_tid = str(action.get("taskId") or "").strip()
        target = _tasks.get(target_tid)
        if not target or target.get("_owner_scope") != owner_scope:
            return _jsonrpc_err(req_id, -32001, "Proposed ritual task not found in caller scope.")
        if target["status"]["state"] != "INPUT_REQUIRED":
            return _jsonrpc_err(req_id, -32002, f"Task is in state {target['status']['state']}, expected INPUT_REQUIRED.")
        target["status"]["state"] = "COMPLETED"
        target["status"]["timestamp"] = datetime.now(timezone.utc).isoformat()
        target["status"]["message"]["parts"][0]["text"] = "Ritual aprovado pelo humano (HITL) e concluído."
        return _jsonrpc_ok(req_id, _public_task_view(target))

    if kind in ("sekundo.finance.summary", "sekundo.finance.context"):
        if not x_spreadsheet_key or not x_spreadsheet_key.strip().startswith("am_sheet_live_"):
            return _jsonrpc_err(
                req_id,
                -32003,
                "Authentication required: supply valid X-Spreadsheet-Key header for financial ledger actions.",
            )
        from db.license_db import get_spreadsheet_api_key, hash_key
        from routers.public_api_router import TABLE_IN_MEMORY_STORAGE
        from services.coin_metrics_engine import compute_metrics
        from services.context_builder import build_financial_context
        from models.coin_models import AIAnalystPayload, EntryType, TableGoals, TableRow

        rec = get_spreadsheet_api_key(hash_key(x_spreadsheet_key.strip()))
        if not rec or rec.get("is_expired"):
            return _jsonrpc_err(req_id, -32003, "Invalid or expired X-Spreadsheet-Key.")

        table_id = rec["table_id"]
        stored_data = TABLE_IN_MEMORY_STORAGE.get(table_id, {})
        raw_items = stored_data.get("items", []) if isinstance(stored_data, dict) else []
        goals = stored_data.get("goals", TableGoals()) if isinstance(stored_data, dict) else TableGoals()

        valid_entry_types = {e.value for e in EntryType}
        rows: list[TableRow] = []
        for idx, it in enumerate(raw_items):
            if isinstance(it, TableRow):
                rows.append(it)
                continue
            tx_id = getattr(it, "external_id", None) or f"tx_{idx + 1}"
            val = float(getattr(it, "value", 0.0) or 0.0)
            raw_et = getattr(it, "entry_type", None) or ("expense" if val < 0 else "revenue")
            entry_tp = EntryType(raw_et) if raw_et in valid_entry_types else EntryType.EXPENSE
            rows.append(
                TableRow(
                    id=tx_id,
                    date=getattr(it, "date", datetime.now(timezone.utc).date().isoformat()),
                    value=abs(val),
                    description=getattr(it, "description", None) or "Transação API",
                    entry_type=entry_tp,
                    period_start=getattr(it, "period_start", None),
                    period_end=getattr(it, "period_end", None),
                    monthly_value=getattr(it, "monthly_value", None),
                    month_count=getattr(it, "month_count", None),
                )
            )

        ref_date = action.get("asOfDate") if isinstance(action.get("asOfDate"), str) else datetime.now(timezone.utc).date().isoformat()
        metrics = compute_metrics(rows=rows, goals=goals, as_of_date=ref_date)
        data: dict[str, Any] = {
            "kind": f"{kind}.response",
            "tableId": table_id,
            "rowsCount": len(rows),
            "grossTotal": metrics.gross_total,
            "totalExpenses": metrics.total_expenses,
            "netBalance": metrics.net_balance,
            "survivalMonthly": metrics.survival_monthly,
        }
        if kind == "sekundo.finance.context":
            ai_payload = AIAnalystPayload(
                message="",
                rows=rows,
                goals=goals,
                tableName="Planilha Principal",
                totalWaiverCredits=metrics.total_waiver_credit,
                asOfDate=ref_date,
            )
            data["contextMarkdown"] = build_financial_context(ai_payload, metrics)
        task = _make_task(
            "COMPLETED",
            data,
            f"Resumo financeiro determinístico ({len(rows)} registros, saldo líquido R$ {metrics.net_balance:.2f}).",
            context_id,
            owner_scope,
        )
        return _jsonrpc_ok(req_id, _public_task_view(task))

    return _jsonrpc_err(req_id, -32602, f"Unsupported A2A action kind: {kind}")
