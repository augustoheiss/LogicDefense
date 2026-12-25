"""
Regression Guard: Strict BYOK-Only AI & Disabled Stripe/RevenueCat Webhooks
===========================================================================
Guarantees that even if GEMINI_API_KEY were ever accidentally present in the
server environment, NO endpoint across Assistente Moeda, Sekundo, CV Maker, or
Ocorrencias ever consumes a server-owned Gemini API key, and payment webhooks
(/webhooks/stripe and /webhooks/revenuecat) remain unmounted (404).
"""

import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

# Isolated SQLite DB + synthetic server GEMINI_API_KEY to prove it is NEVER read
_TMP_DIR = tempfile.mkdtemp(prefix="byok_guard_")
os.environ["TURSO_DATABASE_URL"] = ""
os.environ["TURSO_AUTH_TOKEN"] = ""
os.environ["LICENSE_DB_PATH"] = str(Path(_TMP_DIR) / "byok_guard.db")
os.environ["GEMINI_API_KEY"] = "AIza" + "SySyntheticServerKeyTestOnly"

import dotenv
dotenv.load_dotenv = lambda *a, **kw: False

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi.testclient import TestClient
from main import app
from db.license_db import init_db, create_license_key
from services.cv_generator_service import _resolve_genai_client

init_db()
client = TestClient(app)


def test_01_payment_webhooks_are_unmounted():
    """Stripe and RevenueCat webhooks must be disabled (404)."""
    res_stripe = client.post("/webhooks/stripe", json={"id": "evt_test"})
    assert res_stripe.status_code == 404, f"Expected 404 for /webhooks/stripe, got {res_stripe.status_code}"

    res_rc = client.post("/webhooks/revenuecat", json={"event": {"type": "INITIAL_PURCHASE"}})
    assert res_rc.status_code == 404, f"Expected 404 for /webhooks/revenuecat, got {res_rc.status_code}"


def test_02_coin_ai_analyst_blocks_without_byok():
    """Assistente Moeda / Sekundo AI endpoint must reject requests without X-Gemini-API-Key."""
    health = client.get("/api/coin/ai-analyst/health")
    assert health.status_code == 200
    health_data = health.json()
    assert health_data["status"] == "byok_only"
    assert health_data["server_key_enabled"] is False

    res = client.post(
        "/api/coin/ai-analyst",
        json={"message": "Qual meu saldo?", "tables": [], "transactions": []},
    )
    assert res.status_code == 403, f"Expected 403 without BYOK, got {res.status_code}: {res.text}"
    assert "BYOK" in res.json()["detail"]


def test_03_public_ai_analyst_blocks_without_byok():
    """Public API /ai-analyst must reject requests with valid X-Spreadsheet-Key but no X-Gemini-API-Key."""
    gen = client.post(
        "/api/v1/api-keys/generate",
        json={"table_id": "tbl_byok_guard", "permissions": "read:write", "ttl_days": 1},
    )
    assert gen.status_code == 200
    sheet_key = gen.json()["apiKey"]

    res = client.post(
        "/api/v1/public/ai-analyst",
        headers={"X-Spreadsheet-Key": sheet_key},
        json={"userPrompt": "Analise minhas financas"},
    )
    assert res.status_code == 403, f"Expected 403 without BYOK, got {res.status_code}: {res.text}"
    assert "X-Gemini-API-Key" in res.json()["detail"]


def test_04_cv_maker_ai_endpoints_block_even_with_pro_key():
    """CV Maker AI endpoints must reject Pro license keys without BYOK and never use server GEMINI_API_KEY."""
    raw_pro, _ = create_license_key(email="legacy-pro@example.com", tier="pro", initial_tokens=1_000_000)

    # Direct service-level guard: allow_server_fallback=True must still raise RuntimeError
    try:
        _resolve_genai_client(None, allow_server_fallback=True)
        raise AssertionError("_resolve_genai_client MUST fail when custom_api_key is None!")
    except RuntimeError as exc:
        assert "BYOK" in str(exc)

    headers_pro_no_byok = {"Authorization": f"Bearer {raw_pro}"}

    res_gen = client.post(
        "/api/v1/cv/generate",
        headers=headers_pro_no_byok,
        json={"raw_text": "Engenheiro de software senior com 10 anos de experiencia em sistemas distribuidos."},
    )
    assert res_gen.status_code == 403, f"/generate expected 403, got {res_gen.status_code}: {res_gen.text}"

    res_tailor = client.post(
        "/api/v1/cv/tailor",
        headers=headers_pro_no_byok,
        json={"base_yaml": "basics:\n  name: Ana\n", "job_description": "Staff Python"},
    )
    assert res_tailor.status_code == 403, f"/tailor expected 403, got {res_tailor.status_code}: {res_tailor.text}"

    res_cl = client.post(
        "/api/v1/cv/generate-cover-letter",
        headers=headers_pro_no_byok,
        json={"cv_data": {"basics": {"name": "Ana"}}, "job_description": "Staff Python"},
    )
    assert res_cl.status_code == 403, f"/generate-cover-letter expected 403, got {res_cl.status_code}: {res_cl.text}"

    res_synth = client.post(
        "/api/v1/cv/synthesize",
        headers=headers_pro_no_byok,
        json={"professional": "basics:\n  name: Ana\n"},
    )
    assert res_synth.status_code == 403, f"/synthesize expected 403, got {res_synth.status_code}: {res_synth.text}"

    # With explicit client BYOK header, request is allowed through to generator with allow_server_fallback=False
    with patch("routers.cv_router.generate_single_archetype") as mock_gen:
        mock_gen.return_value = ("basics:\n  name: Ana BYOK\n", 42)
        sample_byok = "AIza" + "SyClientOwnedKeyTestOnly"
        res_byok = client.post(
            "/api/v1/cv/tailor",
            headers={"X-Gemini-API-Key": sample_byok},
            json={"base_yaml": "basics:\n  name: Ana\n", "job_description": "Staff Python"},
        )
        assert res_byok.status_code == 200, f"BYOK failed: {res_byok.status_code} {res_byok.text}"
        _, kwargs = mock_gen.call_args
        assert kwargs.get("custom_api_key") == sample_byok
        assert kwargs.get("allow_server_fallback") is False


def test_05_ocorrencias_formalizer_never_reads_server_gemini_key():
    """Ocorrencias formalizer must use deterministic local fallback when client does not send X-Gemini-API-Key."""
    res = client.post(
        "/api/ocorrencias/formalizar",
        json={"texto": "O aluno mexendo no celular nao quis fazer a tarefa.", "nome_aluno": "Carlos"},
    )
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["provider"] == "local-institutional", f"Expected local-institutional, got {data['provider']}"
    assert "Carlos" in data["texto_formalizado"]


if __name__ == "__main__":
    tests = [
        test_01_payment_webhooks_are_unmounted,
        test_02_coin_ai_analyst_blocks_without_byok,
        test_03_public_ai_analyst_blocks_without_byok,
        test_04_cv_maker_ai_endpoints_block_even_with_pro_key,
        test_05_ocorrencias_formalizer_never_reads_server_gemini_key,
    ]
    for fn in tests:
        fn()
        print(f"  [PASS] {fn.__name__}")
    print("ALL 5 BYOK-ONLY & NO-PAYWALL GUARD TESTS PASSED!")
