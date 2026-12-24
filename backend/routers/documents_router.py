"""
documents_router.py — Motor Universal de Documentos PDF para Agentes de IA (HeissLab PDF Studio)
=================================================================================================
Reutiliza a arquitetura editorial v4 (Static TrueType 0 Type3, Smart Hybrid PDF /EmbeddedFiles,
PyMuPDF Visual Quality Linter e Chromium offline) para compilar QUALQUER documento estruturado
em YAML (Executive Brief, Technical RFC / ADR, Commercial Proposal & SOW) com 1 chamada HTTP.
"""

import base64
import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, Header, HTTPException, Request, Response, status
from pydantic import BaseModel, Field

from routers.cv_router import _check_pdf_rate_limit, _sanitize_pdf_filename, extract_auth_key
from services.cv_smart_pdf_service import audit_pdf_visual_geometry
from services.cv_yaml_pdf_renderer import render_yaml_to_pdf

log = logging.getLogger("documents-router")

router = APIRouter(prefix="/api/v1/documents", tags=["Universal Document PDF Engine"])


class UniversalDocumentPDFRequest(BaseModel):
    yaml_content: str = Field(..., alias="yaml", min_length=15, max_length=512_000, description="Conteudo YAML estruturado do documento")
    preset: Optional[str] = Field(default="executive_brief", description="Preset editorial: executive_brief, tech_rfc, commercial_proposal")
    theme: Optional[str] = Field(default="slate_ink", description="Tema visual: slate_ink, executive, minimalist, creative, burgundy_ivy, forest_sage, terminal")
    page_format: Optional[str] = Field(default="a4", description="Formato fisico: a4, letter, legal, a3, a5")
    design_tokens: Optional[Dict[str, Any]] = Field(default=None, description="Overrides seguros de design (colorPrimary, colorAccent, marginMm, fontScale, density)")
    embed_source: bool = Field(default=True, description="Embute heisslab-source.yaml e design.json em /EmbeddedFiles (Smart PDF editavel)")
    return_format: Optional[str] = Field(default="pdf", description="'pdf' (binario application/pdf) ou 'json_bundle' (PDF base64 + visual_audit + opcional PNGs)")
    include_pngs: bool = Field(default=False, description="Quando return_format='json_bundle', inclui PNG base64 de cada pagina para inspecao visual do agente")
    filename: Optional[str] = Field(default="documento.pdf", description="Nome do arquivo PDF")

    model_config = {"populate_by_name": True}


@router.get("/presets", summary="Catalogo de presets universais de documentos para Agentes de IA")
async def list_document_presets():
    return {
        "engine": "HeissLab Universal PDF Studio v4",
        "presets": [
            {
                "id": "executive_brief",
                "name": "Executive Brief / One-Pager",
                "ideal_for": "Resumos executivos, board memos, relatorios gerenciais com KPIs e tabelas",
                "schema_keys": ["kicker", "title", "subtitle", "author", "organization", "date", "executive_summary", "kpis", "sections"],
            },
            {
                "id": "tech_rfc",
                "name": "Technical Architecture RFC / ADR",
                "ideal_for": "Especificacoes tecnicas, ADRs, auditorias de seguranca, blueprints de engenharia com blocos de codigo e tabelas",
                "schema_keys": ["kicker", "title", "subtitle", "author", "version", "status", "summary", "sections[{title, body, callout, bullets, code, table}]"],
            },
            {
                "id": "commercial_proposal",
                "name": "Commercial Proposal & Statement of Work",
                "ideal_for": "Propostas comerciais, escopos de projeto, cronogramas e tabelas de investimento",
                "schema_keys": ["kicker", "title", "subtitle", "organization", "date", "summary", "kpis", "sections[{title, body, bullets, table}]"],
            },
        ],
    }


@router.post("/pdf", summary="Compila YAML estruturado generico em Smart PDF Vetorial (0 Type3 + Visual Audit)")
async def compile_universal_document_pdf(
    payload: UniversalDocumentPDFRequest,
    request: Request,
    authorization: Optional[str] = Header(None),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    x_license_key: Optional[str] = Header(None, alias="X-License-Key"),
):
    raw_key = extract_auth_key(authorization, x_api_key, x_license_key)
    _check_pdf_rate_limit(request, raw_key)

    try:
        pdf_bytes, meta = await render_yaml_to_pdf(
            yaml_str=payload.yaml_content,
            layout="jakes_tech",
            theme=payload.theme or "slate_ink",
            page_format=payload.page_format or "a4",
            auto_fit_single_page=False,
            design_tokens=payload.design_tokens,
            embed_source=payload.embed_source,
            document_mode="universal",
            document_preset=payload.preset or "executive_brief",
        )
        safe_filename = _sanitize_pdf_filename(payload.filename, default="documento.pdf")

        if (payload.return_format or "pdf").lower() == "json_bundle":
            visual = audit_pdf_visual_geometry(
                pdf_bytes=pdf_bytes,
                include_pngs=payload.include_pngs,
            )
            return {
                "filename": safe_filename,
                "pdfBase64": base64.b64encode(pdf_bytes).decode("ascii"),
                "pdfBytes": len(pdf_bytes),
                "engine": meta.get("engine"),
                "smartEmbedded": meta.get("smart_embedded"),
                "renderMs": meta.get("render_ms"),
                "visualAudit": visual,
            }

        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="{safe_filename}"',
                "Content-Type": "application/pdf",
                "X-CV-Render-Engine": str(meta.get("engine", "unknown")),
                "X-CV-Page-Count": str(meta.get("page_estimate", 1)),
                "X-CV-Visual-Score": str(meta.get("visual_score", 100)),
                "X-CV-Type3-Fonts": str(meta.get("type3_fonts", 0)),
                "X-CV-Smart-Embedded": "true" if meta.get("smart_embedded") else "false",
                "X-CV-Fonts-Loaded": str(meta.get("fonts_loaded", 0)),
                "X-CV-Render-Ms": str(meta.get("render_ms", 0)),
                "Access-Control-Expose-Headers": "Content-Disposition, X-CV-Render-Engine, X-CV-Page-Count, X-CV-Visual-Score, X-CV-Type3-Fonts, X-CV-Smart-Embedded, X-CV-Fonts-Loaded, X-CV-Render-Ms",
            },
        )
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(ve))
    except TimeoutError as te:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(te), headers={"Retry-After": "5"})
    except Exception as e:
        log.error(f"[Documents Router] Falha em POST /api/v1/documents/pdf: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Erro ao compilar documento PDF: {str(e)}")
