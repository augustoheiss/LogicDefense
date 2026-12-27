"""
test_board_pdf_api.py — End-to-End Tests for Sekundo Stateless YAML -> Smart Hybrid PDF API
"""

import base64
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_list_board_templates_and_formats():
    res = client.get("/api/v1/boards/templates")
    assert res.status_code == 200
    data = res.json()
    assert data["supportsSmartHybridPdf"] is True
    assert len(data["templates"]) == 6
    assert {t["id"] for t in data["templates"]} == {
        "editorial_slate",
        "swiss_grid",
        "imperial_gold",
        "botanical_sage",
        "blueprint_cad",
        "high_contrast_mural",
    }
    fmt_ids = {f["id"] for f in data["pageFormats"]}
    assert {"a3", "a4", "a5", "letter", "legal", "tabloid", "executive"}.issubset(fmt_ids)


def test_compile_yaml_to_smart_pdf_and_inspect_and_patch_roundtrip():
    yaml_payload = """
title: QUADRO MENSAL A3
subtitle: Unidade Central — Mural
periodLabel: Outubro 2026
template: swiss_grid
pageFormat: a3
orientation: portrait
assignments:
  - sectionLabel: BLOCO 1 — ABERTURA
    partTitle: 1. Coordenação
    assignee: Participante 01
    date: 09/10/2026
    room: Auditório Principal
  - sectionLabel: BLOCO 2 — PRÁTICA
    partTitle: 2. Simulação
    assignee: Participante 02
    assistant: Participante 03
    date: 09/10/2026
    room: Auditório Principal
"""
    # 1. Compile YAML -> JSON bundle with Visual Audit + PNG preview
    res = client.post(
        "/api/v1/boards/pdf",
        json={"yaml": yaml_payload, "return_format": "json_bundle", "include_pngs": True},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["meta"]["template"] == "swiss_grid"
    assert body["meta"]["pageFormat"] == "a3"
    assert body["meta"]["smartEmbedded"] is True
    assert body["visualAudit"]["pageCount"] == 1
    assert body["visualAudit"]["type3Fonts"] == 0
    assert body["visualAudit"]["isSmartHybridPdf"] is True
    assert body["visualAudit"]["visualScore"] == 100
    assert len(body["visualAudit"]["pagePngsBase64"]) == 1

    # 2. Inspect directly from Smart PDF base64 (lossless extraction!)
    insp = client.post(
        "/api/v1/boards/inspect",
        json={"pdfBase64": body["pdfBase64"]},
    )
    assert insp.status_code == 200
    insp_data = insp.json()
    assert insp_data["found"] is True
    assert insp_data["sourceKind"] == "smart_pdf_embedded"
    assert insp_data["title"] == "QUADRO MENSAL A3"
    assert insp_data["template"] == "swiss_grid"
    assert len(insp_data["assignments"]) == 2

    # 3. Patch Smart PDF directly (switch to botanical_sage + A5 + reassign slot 1) in 1 HTTP call!
    patched = client.post(
        "/api/v1/boards/patch",
        json={
            "pdfBase64": body["pdfBase64"],
            "editable": True,
            "return_format": "json_bundle",
            "patch": {
                "title": "QUADRO EDITADO A5",
                "template": "botanical_sage",
                "pageFormat": "a5",
                "updates": [{"index": 1, "assignee": "Participante 15"}],
                "add": [{"partTitle": "3. Síntese", "assignee": "Participante 08", "date": "09/10/2026"}],
            },
        },
    )
    assert patched.status_code == 200
    p_data = patched.json()
    assert p_data["meta"]["template"] == "botanical_sage"
    assert p_data["meta"]["pageFormat"] == "a5"
    assert p_data["meta"]["editable"] is True
    assert p_data["meta"]["itemCount"] == 3
    assert p_data["state"]["assignments"][0]["assignee"] == "Participante 15"
    assert p_data["visualAudit"]["acroFormFields"] >= 10
    assert p_data["visualAudit"]["pages"][0]["widthMm"] == 148.0
    assert p_data["visualAudit"]["pages"][0]["heightMm"] == 210.0

    # 4. Also test binary application/pdf response mode
    bin_res = client.post(
        "/api/v1/boards/pdf",
        json={"yaml": yaml_payload, "template": "imperial_gold", "pageFormat": "a4", "return_format": "pdf"},
    )
    assert bin_res.status_code == 200
    assert bin_res.headers["content-type"] == "application/pdf"
    assert bin_res.headers["x-sekundo-board-template"] == "imperial_gold"
    assert bin_res.headers["x-sekundo-smart-embedded"] == "true"
    assert bin_res.content[:5] == b"%PDF-"
