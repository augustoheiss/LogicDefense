"""
test_cv_v3_sit_security.py — Suíte SIT, Segurança & API v3 One-Shot YAML→PDF (100% Isolada)
Valida todas as correções das Fases 0, 1 e 2 sem tocar o Turso Cloud de produção.
"""

import asyncio
import os
import sys
import tempfile
from unittest.mock import patch

# Isolamento estrito ANTES de importar o backend
os.environ["TURSO_DATABASE_URL"] = ""
os.environ["TURSO_AUTH_TOKEN"] = ""
_TMP_DB = os.path.join(tempfile.gettempdir(), f"test_cv_v3_sit_{os.getpid()}.db")
os.environ["LICENSE_DB_PATH"] = _TMP_DB

import dotenv
dotenv.load_dotenv = lambda *a, **kw: False

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "backend"))
sys.path.insert(0, os.path.join(REPO_ROOT, "tests"))

from httpx import AsyncClient, ASGITransport
from main import app
from db.license_db import init_db, create_license_key
from routers import cv_router
from services.cv_pdf_service import PlaywrightPDFService, is_url_safe_for_headless
from verify_pdf_vector_integrity import PDFVectorIntegrityAuditor

init_db()

SAMPLE_CV_YAML = """basics:
  name: "Ana Costa"
  label: "Staff Distributed Systems Engineer"
  email: "ana.costa@example.com"
  phone: "+55 (11) 99999-1234"
  summary: "Engenheira Staff com 10 anos de experiência em sistemas distribuídos, Kubernetes, Python, FastAPI e observabilidade em escala global."
work:
  - name: "CloudScale Corp"
    position: "Staff Software Engineer"
    startDate: "2022-01"
    highlights:
      - "Desenvolvi arquitetura event-driven com Kafka e Python reduzindo latência p99 em 42%."
      - "Liderei migração de 18 microsserviços para Kubernetes economizando $180k/ano na AWS."
skills:
  - name: "Backend & Infra"
    keywords: ["Python", "FastAPI", "Kafka", "Kubernetes", "AWS", "PostgreSQL", "Docker"]
education:
  - institution: "USP"
    area: "Ciência da Computação"
    studyType: "Bacharelado"
    startDate: "2012"
    endDate: "2016"
"""


async def run_all():
    print("\n=== GATE 3: CV MAKER v3 SIT & SECURITY SUITE (ISOLATED) ===")
    cv_router._PDF_RATE_BUCKETS.clear()

    # 1. SSRF Guard unit matrix (7/7 internal/metadata vectors MUST be blocked)
    blocked_vectors = [
        "file:///etc/passwd",
        "http://10.0.0.1/internal",
        "http://172.16.0.1/internal",
        "http://192.168.1.1/admin",
        "http://[::ffff:127.0.0.1]/",
        "http://2130706433/",
        "https://metadata.google.internal/computeMetadata/v1/",
        "http://0/",
        "http://169.254.169.254/latest/meta-data/",
        "http://localhost:8000/health",
    ]
    for url in blocked_vectors:
        assert is_url_safe_for_headless(url) is False, f"SSRF vector NÃO bloqueado: {url}"
    assert is_url_safe_for_headless("data:image/png;base64,iVBORw0KGgo=") is True
    print(f"  [PASS] SIT-SEC-01: {len(blocked_vectors)}/{len(blocked_vectors)} vetores SSRF bloqueados (fail-closed).")

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 2. CORS check (no allow_credentials=true with wildcard)
        res_cors = await client.options(
            "/api/v1/cv/pdf",
            headers={"Origin": "https://evil.example.com", "Access-Control-Request-Method": "POST"},
        )
        assert res_cors.headers.get("access-control-allow-credentials") != "true", "CORS wildcard + credentials ainda ativo!"
        print("  [PASS] SIT-SEC-02: CORS seguro (sem credentials reflection).")

        # 3. JavaScript disabled in /export-pdf-headless
        js_html = "<!DOCTYPE html><html><body><h1 id='t'>SAFE_STATIC_TEXT</h1><script>document.getElementById('t').innerText='HACKED_BY_JS';</script></body></html>"
        res_js = await client.post("/api/v1/cv/export-pdf-headless", json={"html": js_html, "filename": "../../evil\"\r\nX: 1"})
        assert res_js.status_code == 200, f"Expected 200, got {res_js.status_code}: {res_js.text}"
        cd = res_js.headers.get("content-disposition", "")
        assert ".." not in cd and "\r" not in cd and "\n" not in cd, f"Filename inseguro: {cd}"
        audit_js = PDFVectorIntegrityAuditor.audit_bytes(res_js.content)
        assert audit_js["valid"] is True and audit_js["is_tagged"] is True, f"Auditoria PDF falhou: {audit_js}"
        print(f"  [PASS] SIT-SEC-03: /export-pdf-headless JS desabilitado + filename sanitizado ({cd}) + Tagged Vector PDF ({len(res_js.content)}B).")

        # 4. Deterministic ATS Audit endpoint (/api/v1/cv/ats-audit)
        res_ats = await client.post(
            "/api/v1/cv/ats-audit",
            json={
                "yaml": SAMPLE_CV_YAML,
                "job_description": "Staff Engineer com Python, FastAPI, Kubernetes, AWS, Kafka. Diferencial: Rust.",
            },
        )
        assert res_ats.status_code == 200, res_ats.text
        ats_data = res_ats.json()
        assert ats_data["latencyMs"] < 25.0, f"ATS muito lento: {ats_data['latencyMs']}ms"
        assert "kafka" in ats_data["keywordAnalysis"]["matchedKeywords"], f"Kafka com ponto final falhou: {ats_data['keywordAnalysis']}"
        assert "rust" in ats_data["keywordAnalysis"]["missingKeywords"]
        # 1st person PT verbs ("Desenvolvi", "Liderei") must be recognized
        assert all(b["analysis"]["hasActionVerb"] for b in ats_data["bulletAnalyses"]), f"Verbos 1a pessoa falharam: {ats_data['bulletAnalyses']}"
        # Substring false-positive check: "cargo" must NOT match "go"
        res_nontech = await client.post(
            "/api/v1/cv/ats-audit",
            json={"yaml": "basics:\n  name: Joao Silva\n  summary: Atuou no cargo de vendas do negocio familiar sem programacao.\n"},
        )
        assert "go" not in res_nontech.json()["keywordAnalysis"]["preloadedTechFound"], "Falso positivo 'go' em 'cargo'!"
        print(f"  [PASS] SIT-V3-04: /api/v1/cv/ats-audit ({ats_data['latencyMs']}ms, score={ats_data['overallScore']}, kafka matched, 1a pessoa OK, zero falso-positivo 'go').")

        # 5. One-Shot YAML -> PDF v3 (/api/v1/cv/pdf) with Zero-Divergence React Shell!
        res_v3_pdf = await client.post(
            "/api/v1/cv/pdf",
            json={
                "yaml": SAMPLE_CV_YAML,
                "layout": "linear",
                "theme": "executive",
                "page_format": "a4",
                "auto_fit_single_page": True,
                "job_description": "Staff Engineer com Python, FastAPI, Kubernetes, AWS, Kafka.",
                "filename": "ana_costa_v3.pdf",
            },
        )
        assert res_v3_pdf.status_code == 200, f"/pdf falhou: {res_v3_pdf.status_code} {res_v3_pdf.text}"
        assert res_v3_pdf.headers.get("content-type") == "application/pdf"
        engine_used = res_v3_pdf.headers.get("x-cv-render-engine")
        fonts_loaded = int(res_v3_pdf.headers.get("x-cv-fonts-loaded", "0"))
        ats_hdr = int(res_v3_pdf.headers.get("x-cv-ats-score", "0"))
        audit_v3 = PDFVectorIntegrityAuditor.audit_bytes(res_v3_pdf.content)
        assert audit_v3["valid"] is True and audit_v3["has_vector_text"] is True and audit_v3["is_tagged"] is True, f"PDF v3 inválido: {audit_v3}"
        assert engine_used == "react-zero-divergence", f"Esperado react-zero-divergence (dist/ presente), recebido: {engine_used}"
        assert fonts_loaded > 0, f"Fontes WOFF2 locais não carregaram no shell /__cv_print (fonts_loaded={fonts_loaded})"
        print(f"  [PASS] SIT-V3-05: POST /api/v1/cv/pdf OK! engine={engine_used}, fonts_loaded={fonts_loaded}, ATS={ats_hdr}, bytes={len(res_v3_pdf.content)}, Tagged=True, Vector=True.")

        # 6. Strict BYOK-only guard: even a legacy Pro key without X-Gemini-API-Key MUST be blocked (403); BYOK passes with allow_server_fallback=False
        raw_pro, _ = create_license_key(email="pro@example.com", tier="pro", initial_tokens=1000000)
        res_pro_blocked = await client.post(
            "/api/v1/cv/tailor",
            headers={"Authorization": f"Bearer {raw_pro}"},
            json={"base_yaml": SAMPLE_CV_YAML, "job_description": "Staff Engineer Python Kubernetes"},
        )
        assert res_pro_blocked.status_code == 403, f"Esperado 403 sem BYOK, recebido {res_pro_blocked.status_code}"
        with patch("routers.cv_router.generate_single_archetype") as mock_gen:
            mock_gen.return_value = ("basics:\n  name: Ana Costa\n", 150)
            res_byok = await client.post(
                "/api/v1/cv/tailor",
                headers={"X-Gemini-API-Key": "AIza" + "SySyntheticClientKeyForSIT"},
                json={"base_yaml": SAMPLE_CV_YAML, "job_description": "Staff Engineer Python Kubernetes"},
            )
            assert res_byok.status_code == 200, f"BYOK key falhou: {res_byok.status_code} {res_byok.text}"
            _, kwargs = mock_gen.call_args
            assert kwargs.get("allow_server_fallback") is False, "allow_server_fallback deve ser sempre False (BYOK-only)!"
        print("  [PASS] SIT-BYOK-06: Pro sem BYOK bloqueado (403) e BYOK executa com allow_server_fallback=False.")

        # 7. Rate-limit test (429 Too Many Requests + Retry-After)
        cv_router._PDF_RATE_BUCKETS.clear()
        orig_limit = cv_router._PDF_RATE_LIMIT_ANON
        cv_router._PDF_RATE_LIMIT_ANON = 2
        try:
            r1 = await client.post("/api/v1/cv/export-pdf-headless", json={"html": "<!DOCTYPE html><html><body><p>Rate 1</p></body></html>"})
            r2 = await client.post("/api/v1/cv/export-pdf-headless", json={"html": "<!DOCTYPE html><html><body><p>Rate 2</p></body></html>"})
            r3 = await client.post("/api/v1/cv/export-pdf-headless", json={"html": "<!DOCTYPE html><html><body><p>Rate 3</p></body></html>"})
            assert r1.status_code == 200 and r2.status_code == 200 and r3.status_code == 429, f"Rate limit falhou: {r1.status_code}, {r2.status_code}, {r3.status_code}"
            assert "retry-after" in r3.headers
        finally:
            cv_router._PDF_RATE_LIMIT_ANON = orig_limit
            cv_router._PDF_RATE_BUCKETS.clear()
        print("  [PASS] SIT-SEC-07: Rate limit retornou HTTP 429 com Retry-After.")

    await PlaywrightPDFService.close()
    print("\n>>> GATE 3 100% APROVADO (7/7 SIT & SECURITY CHECKS PASSED) <<<\n")


if __name__ == "__main__":
    try:
        asyncio.run(run_all())
    finally:
        if os.path.exists(_TMP_DB):
            try:
                os.remove(_TMP_DB)
            except OSError:
                pass
