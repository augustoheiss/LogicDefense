"""
board_pdf_router.py — Stateless YAML -> Smart Hybrid Notice Board PDF API (Sekundo Backend)
===========================================================================================
Endpoints (100% stateless, zero database, zero external network):
- `GET  /api/v1/boards/templates` — Catalog of all 6 templates & physical sheet formats (A3/A4/A5/...)
- `POST /api/v1/boards/pdf`       — Compile YAML or JSON -> Smart Hybrid PDF (binary or json_bundle + PNG audit)
- `POST /api/v1/boards/inspect`   — Extract lossless `.sdoc.yaml` & board JSON from ANY Sekundo Smart PDF or YAML
- `POST /api/v1/boards/patch`     — Patch an existing Smart PDF or YAML (restyle/resize/edit slots) -> updated Smart PDF
"""

import base64
import logging
import re
import threading
import time
from typing import Any, Dict, List, Literal, Optional, Union

from fastapi import APIRouter, HTTPException, Request, Response, status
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

logger = logging.getLogger("sekundo.board_pdf")
router = APIRouter(prefix="/api/v1/boards", tags=["Smart Notice Board PDF Engine"])

# CRIT-01: Per-IP rate limiting and concurrency semaphore to prevent PDF CPU/RAM exhaustion
BOARD_RATE_WINDOW_SECONDS = 60
BOARD_MAX_POSTS_PER_IP = 30
BOARD_MAX_RATE_BUCKETS = 10_000
_board_rate_buckets: Dict[str, List[float]] = {}
_board_render_semaphore = threading.BoundedSemaphore(3)

_SWATCH_HEADER_OVERRIDES: Dict[str, str] = {
    "swiss_grid": "#09090B",
    "blueprint_cad": "#0A2540",
}


def _check_board_rate_limit(request: Optional[Request]) -> None:
    now = time.time()
    ip = request.client.host if (request and request.client and request.client.host) else "unknown"
    if ip not in _board_rate_buckets and len(_board_rate_buckets) >= BOARD_MAX_RATE_BUCKETS:
        cutoff = now - BOARD_RATE_WINDOW_SECONDS
        stale = [k for k, v in _board_rate_buckets.items() if not v or v[-1] <= cutoff]
        for k in stale:
            _board_rate_buckets.pop(k, None)
        if len(_board_rate_buckets) >= BOARD_MAX_RATE_BUCKETS:
            raise HTTPException(status_code=503, detail="Board PDF rate-limit capacity reached.")
    cutoff = now - BOARD_RATE_WINDOW_SECONDS
    ts = [t for t in _board_rate_buckets.get(ip, []) if t > cutoff]
    if len(ts) >= BOARD_MAX_POSTS_PER_IP:
        _board_rate_buckets[ip] = ts
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded for board PDF operations. Please retry in a minute.",
        )
    ts.append(now)
    _board_rate_buckets[ip] = ts


def _sanitize_filename(raw: Optional[str], default: str = "quadro_designacoes.pdf") -> str:
    clean = re.sub(r"[^A-Za-z0-9._-]+", "_", (raw or "").strip())
    if not clean:
        clean = default
    if not clean.lower().endswith(".pdf"):
        clean += ".pdf"
    return clean[:100]


class BoardCompileRequest(BaseModel):
    yaml_content: Optional[str] = Field(default=None, validation_alias="yaml", max_length=256_000)
    title: Optional[str] = Field(default=None, max_length=240)
    subtitle: Optional[str] = Field(default=None, max_length=320)
    periodLabel: Optional[str] = Field(default=None, max_length=160)
    footerNote: Optional[str] = Field(default=None, max_length=320)
    template: Optional[str] = Field(default=None, max_length=64, description="editorial_slate | swiss_grid | imperial_gold | botanical_sage | blueprint_cad | high_contrast_mural")
    pageFormat: Optional[str] = Field(default=None, max_length=32, description="a4 | a3 | a5 | letter | legal | tabloid | executive | custom")
    widthMm: Optional[float] = Field(default=None, ge=50, le=600)
    heightMm: Optional[float] = Field(default=None, ge=50, le=900)
    orientation: Optional[Literal["portrait", "landscape"]] = None
    columns: Optional[Union[Literal["auto"], int]] = None
    accentColor: Optional[str] = Field(default=None, max_length=16)
    fontScale: Optional[float] = Field(default=None, ge=0.65, le=1.5)
    assignments: Optional[List[Dict[str, Any]]] = Field(default=None, max_length=150)
    editable: bool = Field(default=False, description="When true, emits native interactive AcroForm fields")
    embedSource: bool = Field(default=True, description="When true, embeds lossless sekundo-source.sdoc.yaml + sekundo-board.json")
    returnFormat: Literal["pdf", "json_bundle"] = Field(default="pdf", validation_alias="return_format")
    includePngs: bool = Field(default=False, validation_alias="include_pngs")
    filename: Optional[str] = Field(default="quadro_designacoes.pdf", max_length=120)

    model_config = {"populate_by_name": True}


class BoardInspectRequest(BaseModel):
    pdfBase64: Optional[str] = Field(default=None, validation_alias="pdf_base64", max_length=350_000)
    yaml_content: Optional[str] = Field(default=None, validation_alias="yaml", max_length=256_000)
    includeVisualAudit: bool = Field(default=True, validation_alias="include_visual_audit")
    includePngs: bool = Field(default=False, validation_alias="include_pngs")

    model_config = {"populate_by_name": True}


class BoardPatchRequest(BaseModel):
    pdfBase64: Optional[str] = Field(default=None, validation_alias="pdf_base64", max_length=350_000)
    yaml_content: Optional[str] = Field(default=None, validation_alias="yaml", max_length=256_000)
    patch: Dict[str, Any] = Field(default_factory=dict)
    editable: bool = False
    embedSource: bool = True
    returnFormat: Literal["pdf", "json_bundle"] = Field(default="json_bundle", validation_alias="return_format")
    includePngs: bool = Field(default=False, validation_alias="include_pngs")
    filename: Optional[str] = Field(default="quadro_editado.pdf", max_length=120)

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
                    "header": _SWATCH_HEADER_OVERRIDES.get(t["id"], t["headerBg"]),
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
async def compile_board_pdf(payload: BoardCompileRequest, request: Request):
    _check_board_rate_limit(request)
    if not _board_render_semaphore.acquire(blocking=False):
        raise HTTPException(status_code=503, detail="Servidor ocupado renderizando PDFs. Tente novamente em instantes.")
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
    except HTTPException:
        raise
    except Exception:
        logger.exception("Board PDF compile failure")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha interna ao gerar PDF do quadro.",
        )
    finally:
        _board_render_semaphore.release()


@router.post("/inspect", summary="Inspeciona um Smart PDF ou .sdoc.yaml existente sem recriar do zero")
async def inspect_board(payload: BoardInspectRequest, request: Request):
    _check_board_rate_limit(request)
    if not payload.pdfBase64 and not payload.yaml_content:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Envie 'pdfBase64' (Smart PDF) ou 'yaml' (.sdoc.yaml).",
        )
    if not _board_render_semaphore.acquire(blocking=False):
        raise HTTPException(status_code=503, detail="Servidor ocupado inspecionando PDFs. Tente novamente em instantes.")
    try:
        if payload.pdfBase64:
            pdf_bytes = base64.b64decode(payload.pdfBase64, validate=True)
            inspected = inspect_smart_board_pdf(pdf_bytes)
            if payload.includeVisualAudit:
                inspected["visualAudit"] = audit_board_pdf_visual_geometry(
                    pdf_bytes, include_pngs=payload.includePngs
                )
            return inspected

        return {"found": True, **inspect_board_sdoc_yaml(payload.yaml_content or "")}
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(ve))
    except HTTPException:
        raise
    except Exception:
        logger.exception("Board inspect failure")
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Não foi possível inspecionar o PDF ou YAML enviado.",
        )
    finally:
        _board_render_semaphore.release()


@router.post("/patch", summary="Edita (patch) um Smart PDF ou YAML existente e recompila em 1 chamada")
async def patch_board(payload: BoardPatchRequest, request: Request):
    _check_board_rate_limit(request)
    if not payload.pdfBase64 and not payload.yaml_content:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Envie 'pdfBase64' (Smart PDF) ou 'yaml' (.sdoc.yaml) para aplicar patch.",
        )
    if not _board_render_semaphore.acquire(blocking=False):
        raise HTTPException(status_code=503, detail="Servidor ocupado compilando PDFs. Tente novamente em instantes.")
    try:
        if payload.pdfBase64:
            pdf_bytes = base64.b64decode(payload.pdfBase64, validate=True)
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
    except HTTPException:
        raise
    except Exception:
        logger.exception("Board patch failure")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha interna ao aplicar patch no quadro.",
        )
    finally:
        _board_render_semaphore.release()
