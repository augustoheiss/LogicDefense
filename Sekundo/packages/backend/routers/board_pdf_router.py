"""
board_pdf_router.py — Stateless YAML -> Smart Hybrid Notice Board PDF API (Sekundo Backend)
===========================================================================================
Endpoints (100% stateless, zero database, zero external network):
- `GET  /api/v1/boards/templates` — Catalog of all 6 templates & physical sheet formats (A3/A4/A5/...)
- `POST /api/v1/boards/pdf`       — Compile YAML or JSON -> Smart Hybrid PDF (binary or json_bundle + PNG audit)
- `POST /api/v1/boards/inspect`   — Extract lossless `.sdoc.yaml` & board JSON from ANY Sekundo Smart PDF or YAML
- `POST /api/v1/boards/patch`     — Patch an existing Smart PDF or YAML (restyle/resize/edit slots) -> updated Smart PDF
"""

from __future__ import annotations

import base64
import re
from typing import Any, Dict, List, Literal, Optional, Union

from fastapi import APIRouter, HTTPException, Response, status
from pydantic import BaseModel, Field

from services.board_pdf_service import (
    BOARD_PAGE_FORMATS,
    BOARD_TEMPLATES,
    apply_board_patch,
    audit_board_pdf_visual_geometry,
    inspect_board_sdoc_yaml,
    inspect_smart_board_pdf,
    parse_board_yaml_input,
    render_board_to_smart_pdf,
)

router = APIRouter(prefix="/api/v1/boards", tags=["Smart Notice Board PDF Engine"])


def _sanitize_filename(raw: Optional[str], default: str = "quadro_designacoes.pdf") -> str:
    clean = re.sub(r"[^A-Za-z0-9._-]+", "_", (raw or "").strip())
    if not clean:
        clean = default
    if not clean.lower().endswith(".pdf"):
        clean += ".pdf"
    return clean[:100]


class BoardCompileRequest(BaseModel):
    yaml_content: Optional[str] = Field(default=None, alias="yaml", max_length=256_000)
    title: Optional[str] = None
    subtitle: Optional[str] = None
    periodLabel: Optional[str] = None
    footerNote: Optional[str] = None
    template: Optional[str] = Field(default=None, description="editorial_slate | swiss_grid | imperial_gold | botanical_sage | blueprint_cad | high_contrast_mural")
    pageFormat: Optional[str] = Field(default=None, description="a4 | a3 | a5 | letter | legal | tabloid | executive | custom")
    widthMm: Optional[float] = None
    heightMm: Optional[float] = None
    orientation: Optional[Literal["portrait", "landscape"]] = None
    columns: Optional[Union[Literal["auto"], int]] = None
    accentColor: Optional[str] = None
    fontScale: Optional[float] = None
    assignments: Optional[List[Dict[str, Any]]] = None
    editable: bool = Field(default=False, description="When true, emits native interactive AcroForm fields")
    embedSource: bool = Field(default=True, description="When true, embeds lossless sekundo-source.sdoc.yaml + sekundo-board.json")
    returnFormat: Literal["pdf", "json_bundle"] = Field(default="pdf", alias="return_format")
    includePngs: bool = Field(default=False, alias="include_pngs")
    filename: Optional[str] = Field(default="quadro_designacoes.pdf")

    model_config = {"populate_by_name": True}


class BoardInspectRequest(BaseModel):
    pdfBase64: Optional[str] = Field(default=None, alias="pdf_base64", max_length=350_000)
    yaml_content: Optional[str] = Field(default=None, alias="yaml", max_length=256_000)
    includeVisualAudit: bool = Field(default=True, alias="include_visual_audit")
    includePngs: bool = Field(default=False, alias="include_pngs")

    model_config = {"populate_by_name": True}


class BoardPatchRequest(BaseModel):
    pdfBase64: Optional[str] = Field(default=None, alias="pdf_base64", max_length=350_000)
    yaml_content: Optional[str] = Field(default=None, alias="yaml", max_length=256_000)
    patch: Dict[str, Any] = Field(default_factory=dict)
    editable: bool = False
    embedSource: bool = True
    returnFormat: Literal["pdf", "json_bundle"] = Field(default="json_bundle", alias="return_format")
    includePngs: bool = Field(default=False, alias="include_pngs")
    filename: Optional[str] = Field(default="quadro_editado.pdf")

    model_config = {"populate_by_name": True}


@router.get("/templates", summary="Catálogo dos 6 templates de Quadro de Anúncios e formatos físicos (A3/A4/A5)")
async def list_board_templates():
    return {
        "engine": "Sekundo Smart Notice Board Engine v2",
        "supportsSmartHybridPdf": True,
        "embeddedAttachments": ["sekundo-source.sdoc.yaml", "sekundo-board.json"],
        "templates": [
            {
                "id": t["id"],
                "name": t["name"],
                "tagline": t["tagline"],
                "idealFormats": t["idealFormats"],
                "swatches": {
                    "bg": t["pageBg"],
                    "header": t["headerBg"],
                    "accent": t["accent"],
                    "group": t["groupBg"],
                    "text": t["titleColor"],
                },
            }
            for t in BOARD_TEMPLATES.values()
        ],
        "pageFormats": list(BOARD_PAGE_FORMATS.values()),
        "exampleYaml": (
            "title: QUADRO DE DESIGNACOES\n"
            "subtitle: Unidade Central — Folha Unica\n"
            "periodLabel: 09/10/2026\n"
            "template: imperial_gold\n"
            "pageFormat: a3\n"
            "orientation: portrait\n"
            "assignments:\n"
            "  - sectionLabel: BLOCO 1 — ABERTURA\n"
            "    partTitle: 1. Coordenação da Sessão\n"
            "    assignee: Participante 01\n"
            "    date: 09/10/2026\n"
            "    room: Auditório Principal\n"
        ),
    }


@router.post("/pdf", summary="Compila YAML ou JSON de Quadro de Anúncios em Smart Hybrid PDF")
async def compile_board_pdf(payload: BoardCompileRequest):
    try:
        base_data: Dict[str, Any] = {}
        if payload.yaml_content:
            base_data = parse_board_yaml_input(payload.yaml_content)

        overrides = {
            "title": payload.title,
            "subtitle": payload.subtitle,
            "periodLabel": payload.periodLabel,
            "footerNote": payload.footerNote,
            "template": payload.template,
            "pageFormat": payload.pageFormat,
            "widthMm": payload.widthMm,
            "heightMm": payload.heightMm,
            "orientation": payload.orientation,
            "columns": payload.columns,
            "accentColor": payload.accentColor,
            "fontScale": payload.fontScale,
            "assignments": payload.assignments,
        }
        merged = {**base_data, **{k: v for k, v in overrides.items() if v is not None}}

        pdf_bytes, meta = render_board_to_smart_pdf(
            merged,
            editable=payload.editable,
            embed_source=payload.embedSource,
        )
        safe_name = _sanitize_filename(payload.filename)

        if payload.returnFormat == "json_bundle":
            visual = audit_board_pdf_visual_geometry(pdf_bytes, include_pngs=payload.includePngs)
            return {
                "filename": safe_name,
                "pdfBase64": base64.b64encode(pdf_bytes).decode("ascii"),
                "pdfBytes": len(pdf_bytes),
                "meta": {k: v for k, v in meta.items() if k not in ("sdocYaml", "state")},
                "sdocYaml": meta["sdocYaml"],
                "visualAudit": visual,
            }

        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="{safe_name}"',
                "X-Sekundo-Board-Template": str(meta["template"]),
                "X-Sekundo-Page-Format": str(meta["pageFormat"]),
                "X-Sekundo-Page-Count": str(meta["pageCount"]),
                "X-Sekundo-Smart-Embedded": "true" if meta["smartEmbedded"] else "false",
                "X-Sekundo-Render-Ms": str(meta["renderMs"]),
                "Access-Control-Expose-Headers": "Content-Disposition, X-Sekundo-Board-Template, X-Sekundo-Page-Format, X-Sekundo-Page-Count, X-Sekundo-Smart-Embedded, X-Sekundo-Render-Ms",
            },
        )
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Falha ao gerar PDF do quadro: {exc}")


@router.post("/inspect", summary="Inspeciona um Smart PDF ou .sdoc.yaml existente sem recriar do zero")
async def inspect_board(payload: BoardInspectRequest):
    if not payload.pdfBase64 and not payload.yaml_content:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Envie 'pdfBase64' (Smart PDF) ou 'yaml' (.sdoc.yaml).",
        )
    try:
        if payload.pdfBase64:
            pdf_bytes = base64.b64decode(payload.pdfBase64)
            inspected = inspect_smart_board_pdf(pdf_bytes)
            if payload.includeVisualAudit:
                inspected["visualAudit"] = audit_board_pdf_visual_geometry(
                    pdf_bytes, include_pngs=payload.includePngs
                )
            return inspected

        return {"found": True, **inspect_board_sdoc_yaml(payload.yaml_content or "")}
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Falha ao inspecionar quadro: {exc}")


@router.post("/patch", summary="Edita (patch) um Smart PDF ou YAML existente e recompila em 1 chamada")
async def patch_board(payload: BoardPatchRequest):
    if not payload.pdfBase64 and not payload.yaml_content:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Envie 'pdfBase64' (Smart PDF) ou 'yaml' (.sdoc.yaml) para aplicar patch.",
        )
    try:
        if payload.pdfBase64:
            pdf_bytes = base64.b64decode(payload.pdfBase64)
            current = inspect_smart_board_pdf(pdf_bytes)
            if not current.get("found"):
                raise ValueError("PDF enviado não contém fonte embutida Sekundo Smart PDF nem AcroForm compatível.")
        else:
            current = parse_board_yaml_input(payload.yaml_content or "")

        updated_state = apply_board_patch(current, payload.patch or {})
        out_pdf, meta = render_board_to_smart_pdf(
            updated_state,
            editable=payload.editable,
            embed_source=payload.embedSource,
        )
        safe_name = _sanitize_filename(payload.filename)

        if payload.returnFormat == "pdf":
            return Response(
                content=out_pdf,
                media_type="application/pdf",
                headers={
                    "Content-Disposition": f'attachment; filename="{safe_name}"',
                    "X-Sekundo-Board-Template": str(meta["template"]),
                    "X-Sekundo-Page-Format": str(meta["pageFormat"]),
                    "X-Sekundo-Smart-Embedded": "true" if meta["smartEmbedded"] else "false",
                },
            )

        visual = audit_board_pdf_visual_geometry(out_pdf, include_pngs=payload.includePngs)
        return {
            "filename": safe_name,
            "pdfBase64": base64.b64encode(out_pdf).decode("ascii"),
            "pdfBytes": len(out_pdf),
            "meta": {k: v for k, v in meta.items() if k not in ("sdocYaml", "state")},
            "state": meta["state"],
            "sdocYaml": meta["sdocYaml"],
            "visualAudit": visual,
        }
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Falha ao aplicar patch no quadro: {exc}")
