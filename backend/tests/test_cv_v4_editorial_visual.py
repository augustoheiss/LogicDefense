#!/usr/bin/env python3
"""
test_cv_v4_editorial_visual.py — Bateria Deterministica CV Maker 4.0 (Gates 1, 2, 3 e 4)
========================================================================================
Valida 100% em memoria (isolado do Turso Cloud):
  1. Pureza Tipografica: 0 fontes Type3 em todos os 5 presets globais + legados + documentos universais.
  2. Visual Geometry Linter: visualQualityScore >= 90, minFontPt >= 8.4, minMarginMm >= 10,
     atsReadingOrderOk == True (inclusive em 2 colunas modern_duo_ats e swiss_editorial),
     sem GoRedisOpenSource e sem duplicacao de competencias.
  3. Smart Hybrid PDF Lossless Roundtrip: sha256(yaml_in) == sha256(inspect_pdf(pdf_out)).
  4. Importacao de PDF externo sintetico (ReportLab -> YAML estruturado).
  5. Edicao Cirurgica Semantica (POST /api/v1/cv/patch) + bloqueio Anti-Hallucination Fact Gate.
  6. Seguranca RT-01: anexo > 256 KB rejeitado com HTTP 422.
  7. Contact Sheet A/B 2x2 PNG (POST /api/v1/cv/pdf/compare).
  8. Motor Universal de Documentos (POST /api/v1/documents/pdf: executive_brief, tech_rfc, commercial_proposal).
"""

import asyncio
import base64
import hashlib
import io
import os
import sys
import tempfile

_TMP_DB = tempfile.NamedTemporaryFile(prefix="cv_v4_test_", suffix=".db", delete=False)
_TMP_DB.close()
os.environ["TURSO_DATABASE_URL"] = ""
os.environ["TURSO_AUTH_TOKEN"] = ""
os.environ["LICENSE_DB_PATH"] = _TMP_DB.name

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "backend"))

import fitz
import httpx
from reportlab.pdfgen import canvas as rl_canvas

from main import app
from services.cv_pdf_service import PlaywrightPDFService

SAMPLE_CV_YAML = """basics:
  name: Alexandre Silva
  label: Staff Software Architect & Distributed Systems Lead
  email: alexandre.silva@example.com
  phone: "+55 (11) 99999-0000"
  url: https://alexandresilva.dev
  location:
    city: Sao Paulo
    region: SP
    countryCode: BR
  summary: >-
    Arquiteto de Software Staff com 10+ anos desenhando sistemas distribuidos de baixa latencia,
    plataformas cloud-native em Kubernetes/AWS e pipelines de IA atendendo 15M+ usuarios ativos.
  profiles:
    - network: GitHub
      username: alexandresilva
      url: https://github.com/alexandresilva
    - network: LinkedIn
      username: alexandresilva
      url: https://linkedin.com/in/alexandresilva
work:
  - name: Nubank Ecosystem Tech
    position: Staff Software Architect
    startDate: "2022-03"
    endDate: null
    summary: Lideranca tecnica de plataforma de pagamentos instantaneos e governanca cloud.
    highlights:
      - Arquitetou malha de microsservicos em Go e Kafka processando 18k TPS com p99 abaixo de 38ms e 99.99% SLA.
      - Reduziu custos de infraestrutura AWS em US$ 420k/ano via rightsizing Kubernetes, Karpenter e caching Redis.
      - Liderou 14 engenheiros em 3 squads na migracao zero-downtime de 240M de contas para PostgreSQL particionado.
  - name: FinTech Cloud Systems
    position: Senior Backend Engineer
    startDate: "2019-01"
    endDate: "2022-02"
    highlights:
      - Desenvolveu gateway FastAPI e gRPC com OAuth2/OIDC reduzindo tempo de onboarding em 62%.
      - Implementou pipeline CI/CD com GitHub Actions e Terraform elevando deploys para 35x/semana.
  - name: DataPulse Analytics
    position: Full-Stack Software Engineer
    startDate: "2016-06"
    endDate: "2018-12"
    highlights:
      - Construiu painel analitico em React e TypeScript usado diariamente por 1.800 analistas financeiros.
      - Otimizou consultas SQL em PostgreSQL cortando tempo de relatorios de 48s para 1.9s.
skills:
  - name: Arquitetura & Backend
    keywords: [Go, Python, FastAPI, Node.js, TypeScript, gRPC, Kafka, Microservices]
  - name: Cloud, DevOps & Dados
    keywords: [AWS, Kubernetes, Docker, Terraform, PostgreSQL, Redis, CI/CD]
  - name: IA & Engenharia
    keywords: [LLM, RAG, Gemini, OpenAI, Playwright, System Design]
projects:
  - name: Distributed Rate-Limiter Mesh
    description: Engine open-source de rate limiting em Go + Redis Cluster com latencia sub-milissegundo.
    keywords: [Go, Redis, OpenSource]
    url: https://github.com/alexandresilva/rate-limiter
  - name: Zero-Trust API Gateway
    description: Gateway declarativo com mTLS, OIDC e auditoria em tempo real.
    keywords: [Kubernetes, OAuth2, Zero Trust]
education:
  - institution: Universidade de Sao Paulo (USP)
    area: Ciencia da Computacao
    studyType: Bacharelado
    startDate: "2012-02"
    endDate: "2016-12"
certificates:
  - name: AWS Certified Solutions Architect - Professional
    issuer: Amazon Web Services
    date: "2023-05"
  - name: Certified Kubernetes Administrator (CKA)
    issuer: CNCF
    date: "2022-08"
languages:
  - language: Portugues
    fluency: Nativo
  - language: Ingles
    fluency: Fluente (C2)
"""

SAMPLE_RFC_YAML = """kicker: Architecture Decision Record — ADR-042
title: Smart Hybrid PDF Engine & Closed-Loop Visual Verification
subtitle: Zero-Type3 Editorial Typography & Lossless Source Embedding for AI Agents
author: HeissLab Architecture Team
organization: LogicDefense / HeissLab
date: 2026-12-24
version: 4.0.0
status: Approved
executive_summary: >-
  Esta especificacao define a arquitetura de compilacao PDF editorial deterministica para agentes de IA,
  eliminando fontes Type3 via instancias estaticas TrueType WOFF2 e embutindo o codigo-fonte YAML
  de forma lossless dentro do container PDF/UA-1.
kpis:
  - value: "0"
    label: Fontes Type3 por documento (100% TrueType)
  - value: "-84%"
    label: Reducao media de tamanho do binario PDF
  - value: "< 5ms"
    label: Latencia da auditoria ATS e Fact Gate
sections:
  - title: Arquitetura de Isolamento & Seguranca
    body: Toda compilacao headless executa em contexto efemero offline sem acesso a rede externa ou banco de dados.
    bullets:
      - Interceptacao local em disco com validacao strict realpath + commonpath contra traversal.
      - Anexos embutidos limitados a 256 KB com validacao Pydantic de design tokens.
    code: |
      POST https://heisslab.com.br/api/v1/documents/pdf
      {"preset": "tech_rfc", "theme": "slate_ink", "embed_source": true}
  - title: Benchmarks de Qualidade
    table:
      headers: [Metrica, Antes (v3), Depois (v4)]
      rows:
        - [Fontes Type3, 17-28 por pagina, 0 (TrueType puro)]
        - [Tamanho PDF A4, 563 KB, 55-110 KB]
        - [Convergencia 1 Pagina, Falha IACVT, Bissecacao real >= 9.2pt]
"""

DUMP_DIR = os.getenv("CV_V4_VISUAL_DUMP_DIR", "").strip()


def _maybe_save(name: str, data: bytes) -> None:
    if DUMP_DIR:
        os.makedirs(DUMP_DIR, exist_ok=True)
        with open(os.path.join(DUMP_DIR, name), "wb") as fh:
            fh.write(data)


async def run_suite() -> None:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Catalogos v4 (15 layouts + 8 temas + 3 doc presets)
        r_lay = await client.get("/api/v1/cv/layouts")
        assert r_lay.status_code == 200 and r_lay.json()["count"] == 15, f"Layouts inesperado: {r_lay.text}"
        r_thm = await client.get("/api/v1/cv/themes")
        assert r_thm.status_code == 200 and len(r_thm.json()["themes"]) == 8
        r_docp = await client.get("/api/v1/documents/presets")
        assert r_docp.status_code == 200 and len(r_docp.json()["presets"]) == 3
        print("  [PASS] V4-01: Catalogos atualizados (15 layouts, 8 temas, 3 document presets).")

        # 2. Todos os 5 Presets Globais: 0 Type3, Visual >= 90, 1 pagina, ATS order OK, Smart Embedded
        global_presets = [
            ("jakes_tech", "slate_ink"),
            ("harvard_classic", "executive"),
            ("swiss_editorial", "slate_ink"),
            ("executive_board", "burgundy_ivy"),
            ("modern_duo_ats", "forest_sage"),
        ]
        saved_jakes_pdf = b""
        for preset, theme in global_presets:
            r = await client.post(
                "/api/v1/cv/pdf",
                json={
                    "yaml": SAMPLE_CV_YAML,
                    "layout": preset,
                    "theme": theme,
                    "page_format": "a4",
                    "auto_fit_single_page": True,
                    "target_pages": 1,
                    "embed_source": True,
                    "return_format": "json_bundle",
                    "include_pngs": bool(DUMP_DIR),
                    "job_description": "Staff Engineer Go Kubernetes Kafka AWS PostgreSQL Redis",
                },
            )
            assert r.status_code == 200, f"{preset} falhou: {r.status_code} {r.text}"
            body = r.json()
            va = body["visualAudit"]
            pdf_bytes = base64.b64decode(body["pdfBase64"])
            if preset == "jakes_tech":
                saved_jakes_pdf = pdf_bytes
            _maybe_save(f"{preset}.pdf", pdf_bytes)
            if DUMP_DIR and va.get("pagesPngBase64"):
                for pi, pb64 in enumerate(va["pagesPngBase64"]):
                    _maybe_save(f"{preset}_p{pi+1}.png", base64.b64decode(pb64))

            assert va["type3FontCount"] == 0, f"{preset} teve Type3={va['type3FontCount']}"
            assert va["isTagged"] is True, f"{preset} nao e Tagged PDF/UA-1"
            assert va["hasEmbeddedSource"] is True, f"{preset} nao embutiu Smart Source"
            assert va["atsReadingOrderOk"] is True, f"{preset} inverteu ordem ATS: {va['pages'][0]['textPreview']}"
            assert va["pageCount"] == 1, f"{preset} gerou {va['pageCount']} paginas (fill={va['fillRatioPerPage']}, excess={body.get('excessHeightMm')}mm)"
            assert va["minFontPt"] >= 8.4, f"{preset} fonte minima {va['minFontPt']}pt < 8.4pt"
            assert va["minMarginMm"] >= 10.0, f"{preset} margem minima {va['minMarginMm']}mm < 10mm"
            assert va["visualQualityScore"] >= 90, f"{preset} visualScore={va['visualQualityScore']} warnings={va['warnings']}"
            assert len(pdf_bytes) < 160_000, f"{preset} PDF muito grande ({len(pdf_bytes)}B)"
            print(
                f"  [PASS] V4-02 ({preset}/{theme}): 1p, Visual={va['visualQualityScore']}/100, "
                f"ATS={body['atsAudit']['overallScore']}, Type3=0, {len(pdf_bytes)//1024}KB, "
                f"minFont={va['minFontPt']}pt, minMargin={va['minMarginMm']}mm, fill={va['fillRatioPerPage'][0]}%."
            )

        # 3. Cura dos Layouts Legados (linear + sidebar + terminal): 0 Type3, sem GoRedisOpenSource, sem duplicacao
        for leg_layout, leg_theme in [("linear", "executive"), ("sidebar", "minimalist"), ("linear", "terminal")]:
            r_leg = await client.post(
                "/api/v1/cv/pdf",
                json={
                    "yaml": SAMPLE_CV_YAML,
                    "layout": leg_layout,
                    "theme": leg_theme,
                    "page_format": "a4",
                    "auto_fit_single_page": True,
                    "return_format": "json_bundle",
                    "include_pngs": bool(DUMP_DIR),
                },
            )
            assert r_leg.status_code == 200
            b_leg = r_leg.json()
            va_leg = b_leg["visualAudit"]
            pdf_leg = base64.b64decode(b_leg["pdfBase64"])
            _maybe_save(f"legacy_{leg_layout}_{leg_theme}.pdf", pdf_leg)
            if DUMP_DIR and va_leg.get("pagesPngBase64"):
                for pi, pb64 in enumerate(va_leg["pagesPngBase64"]):
                    _maybe_save(f"legacy_{leg_layout}_{leg_theme}_p{pi+1}.png", base64.b64decode(pb64))

            doc_leg = fitz.open(stream=pdf_leg, filetype="pdf")
            full_txt = "\n".join(p.get_text("text") for p in doc_leg)
            doc_leg.close()

            assert va_leg["type3FontCount"] == 0, f"Legado {leg_layout}/{leg_theme} teve Type3!"
            assert "GoRedisOpenSource" not in full_txt, f"Tags coladas ainda presentes em {leg_layout}!"
            assert full_txt.count("Arquitetura & Backend") == 1, f"Competencias ainda duplicadas em {leg_layout}!"
            assert va_leg["minMarginMm"] >= 7.5, f"Margem perigosa em {leg_layout}: {va_leg['minMarginMm']}mm"
            print(
                f"  [PASS] V4-03 (legacy {leg_layout}/{leg_theme}): Type3=0, 0 skills duplicadas, "
                f"0 tags coladas, {len(pdf_leg)//1024}KB, minMargin={va_leg['minMarginMm']}mm."
            )

        # 4. Smart Hybrid PDF Lossless Roundtrip (SHA-256 exato!)
        r_ins = await client.post(
            "/api/v1/cv/pdf/inspect",
            json={"pdf_base64": base64.b64encode(saved_jakes_pdf).decode("ascii"), "job_description": "Go Kubernetes Kafka"},
        )
        assert r_ins.status_code == 200, f"inspect falhou: {r_ins.text}"
        ins = r_ins.json()
        assert ins["sourceMode"] == "embedded_lossless" and ins["lossless"] is True
        h_in = hashlib.sha256(SAMPLE_CV_YAML.encode("utf-8")).hexdigest()
        h_out = hashlib.sha256(ins["yaml"].encode("utf-8")).hexdigest()
        assert h_in == h_out, "Roundtrip Smart PDF nao preservou SHA-256 exato do YAML!"
        assert ins["design"].get("layout") == "jakes_tech"
        print(f"  [PASS] V4-04: Smart PDF Lossless Roundtrip 100% verificado (SHA-256={h_in[:12]}...).")

        # 5. Importacao de PDF Externo (ReportLab sintetico)
        buf = io.BytesIO()
        c = rl_canvas.Canvas(buf)
        c.drawString(50, 780, "Maria Oliveira")
        c.drawString(50, 760, "Principal Data Engineer")
        c.drawString(50, 740, "maria.oliveira@example.com | +55 11 98888-7777")
        c.drawString(50, 710, "Experiencia")
        c.drawString(50, 690, "CloudData Corp 2021 - Atual")
        c.drawString(60, 670, "- Construiu pipelines Apache Spark e dbt reduzindo custos em 38%.")
        c.drawString(50, 640, "Competencias")
        c.drawString(50, 620, "Python, Apache Spark, dbt, BigQuery, Terraform")
        c.save()
        ext_pdf = buf.getvalue()
        r_ext = await client.post(
            "/api/v1/cv/pdf/inspect",
            json={"pdf_base64": base64.b64encode(ext_pdf).decode("ascii")},
        )
        assert r_ext.status_code == 200
        ext_j = r_ext.json()
        assert ext_j["sourceMode"] == "extracted_external" and ext_j["lossless"] is False
        assert "Maria Oliveira" in ext_j["yaml"] and "maria.oliveira@example.com" in ext_j["yaml"]
        print("  [PASS] V4-05: PDF externo (ReportLab) importado para YAML JSON Resume.")

        # 6. Patch Cirurgico Semantico direto no Smart PDF + Fact Gate anti-alucinacao
        r_pat = await client.post(
            "/api/v1/cv/patch",
            json={
                "pdf_base64": base64.b64encode(saved_jakes_pdf).decode("ascii"),
                "ops": [
                    {"op": "set", "path": "/basics/label", "value": "Principal Distributed Systems Architect"},
                    {"op": "set", "path": "/design/colorAccent", "value": "#15803d"},
                ],
                "strict_fact_gate": True,
                "return_pdf": True,
            },
        )
        assert r_pat.status_code == 200, f"patch falhou: {r_pat.text}"
        pat = r_pat.json()
        assert "Principal Distributed Systems Architect" in pat["updatedYaml"]
        assert pat["updatedDesign"]["colorAccent"] == "#15803d"
        assert pat["factGate"]["passed"] is True
        assert pat.get("pdfBase64") and pat["visualAudit"]["type3FontCount"] == 0

        # Tenta injetar metrica inventada com strict_fact_gate=True -> deve bloquear 422!
        r_bad = await client.post(
            "/api/v1/cv/patch",
            json={
                "yaml": SAMPLE_CV_YAML,
                "ops": [
                    {
                        "op": "replace_bullet",
                        "path": "/work/[name='Nubank']/highlights/0",
                        "value": "Aumentou receita global em US$ 99M com 500% de ganho.",
                    }
                ],
                "strict_fact_gate": True,
            },
        )
        assert r_bad.status_code == 422 and "Fact Gate" in r_bad.text
        print("  [PASS] V4-06: Patch cirurgico direto em Smart PDF + Fact Gate bloqueou alucinacao (422).")

        # 7. Seguranca RT-01: Anexo YAML > 256 KB rejeitado
        doc_bomb = fitz.open(stream=ext_pdf, filetype="pdf")
        doc_bomb.embfile_add("heisslab-source.yaml", b"a: " + (b"x" * (300 * 1024)), filename="heisslab-source.yaml")
        bomb_bytes = doc_bomb.tobytes()
        doc_bomb.close()
        r_bomb = await client.post(
            "/api/v1/cv/pdf/inspect",
            json={"pdf_base64": base64.b64encode(bomb_bytes).decode("ascii")},
        )
        assert r_bomb.status_code == 422, f"Anexo > 256KB deveria falhar 422, veio {r_bomb.status_code}"
        print("  [PASS] V4-07: Seguranca RT-01 bloqueou anexo > 256 KB (HTTP 422).")

        # 8. Contact Sheet A/B 2x2 PNG (POST /api/v1/cv/pdf/compare)
        r_cmp = await client.post(
            "/api/v1/cv/pdf/compare",
            json={
                "yaml": SAMPLE_CV_YAML,
                "presets": ["jakes_tech", "harvard_classic", "swiss_editorial", "executive_board"],
                "theme": "slate_ink",
                "job_description": "Go Kubernetes Kafka AWS PostgreSQL",
                "include_contact_sheet_png": True,
            },
        )
        assert r_cmp.status_code == 200, f"compare falhou: {r_cmp.text}"
        cmp_j = r_cmp.json()
        assert len(cmp_j["comparisons"]) == 4
        sheet_png = base64.b64decode(cmp_j["contactSheetPngBase64"])
        assert sheet_png.startswith(b"\x89PNG"), "Contact Sheet nao e PNG valido!"
        _maybe_save("contact_sheet_2x2.png", sheet_png)
        print(f"  [PASS] V4-08: Contact Sheet 2x2 gerado ({len(sheet_png)//1024}KB), recomendado={cmp_j['recommendedPreset']}.")

        # 9. Motor Universal de Documentos (POST /api/v1/documents/pdf)
        r_doc = await client.post(
            "/api/v1/documents/pdf",
            json={
                "yaml": SAMPLE_RFC_YAML,
                "preset": "tech_rfc",
                "theme": "slate_ink",
                "return_format": "json_bundle",
                "include_pngs": bool(DUMP_DIR),
                "filename": "adr-042.pdf",
            },
        )
        assert r_doc.status_code == 200, f"documents/pdf falhou: {r_doc.text}"
        dj = r_doc.json()
        dva = dj["visualAudit"]
        assert dva["type3FontCount"] == 0 and dva["isTagged"] is True and dva["hasEmbeddedSource"] is True
        assert dva["visualQualityScore"] >= 90
        if DUMP_DIR and dva.get("pagesPngBase64"):
            _maybe_save("universal_tech_rfc_p1.png", base64.b64decode(dva["pagesPngBase64"][0]))
        print(
            f"  [PASS] V4-09: Motor Universal /api/v1/documents/pdf (tech_rfc) OK! "
            f"Visual={dva['visualQualityScore']}/100, Type3=0, SmartEmbedded=True, {dj['pdfBytes']//1024}KB."
        )

    await PlaywrightPDFService.close()
    print("\n>>> TODOS OS 9 TESTES CV MAKER 4.0 EDITORIAL & SMART PDF APROVADOS <<<")


if __name__ == "__main__":
    asyncio.run(run_suite())
