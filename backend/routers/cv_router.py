"""
cv_router.py — Roteador de Endpoints para o CV Maker 2.0 (Agent-Native / YAML-Only)

Arquitetura refatorada (Set/2026):
  O backend retorna exclusivamente YAML/JSON. A renderização visual (HTML/PDF)
  é responsabilidade do frontend React (standaloneHtmlService.ts + Blueprints).
  Endpoints de IA (generate/tailor/synthesize) suportam BYOK e Agent-Native.
"""

import base64
import logging
import io
import os
import re
import time
import zipfile
from collections import defaultdict, deque
import yaml
from typing import Optional, Dict, Any, List, Union
from fastapi import APIRouter, File, Form, HTTPException, Header, Query, Request, UploadFile, status
from fastapi.responses import Response
from pydantic import BaseModel, Field

from services.cv_generator_service import generate_all_archetypes, generate_single_archetype, dict_to_yaml
from prompts.cv_prompts import PERSONA_INSTRUCTIONS
from routers.auth_helpers import extract_auth_key

log = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/cv", tags=["CV Maker 2.0 Engine"])

# Sliding-window rate limiter em memória para endpoints pesados de renderização PDF (anti-DoS)
_PDF_RATE_WINDOW_SEC = 60.0
_PDF_RATE_LIMIT_ANON = int(os.getenv("CV_PDF_RATE_LIMIT_ANON", "12"))
_PDF_RATE_LIMIT_AUTH = int(os.getenv("CV_PDF_RATE_LIMIT_AUTH", "60"))
_PDF_RATE_BUCKETS: Dict[str, deque] = defaultdict(deque)


def _check_pdf_rate_limit(request: Request, auth_key: Optional[str]) -> None:
    """
    Aplica rate-limiting deslizante (60s) por cliente (IP confiável ou hash da chave).
    Ancorado estritamente em `request.client.host` (nunca `X-Forwarded-For` forjável)
    com eviction automática de buckets expirados para evitar vazamento de RAM.
    """
    now = time.monotonic()
    client_ip = request.client.host if (request and request.client and request.client.host) else "unknown"
    if auth_key and auth_key.strip():
        bucket_id = f"key:{hash_key(auth_key.strip())[:16]}"
        limit = _PDF_RATE_LIMIT_AUTH
    else:
        bucket_id = f"ip:{client_ip}"
        limit = _PDF_RATE_LIMIT_ANON

    cutoff = now - _PDF_RATE_WINDOW_SEC
    if len(_PDF_RATE_BUCKETS) > 1000:
        stale_keys = [k for k, q in _PDF_RATE_BUCKETS.items() if not q or q[-1] < cutoff]
        for k in stale_keys:
            _PDF_RATE_BUCKETS.pop(k, None)

    bucket = _PDF_RATE_BUCKETS[bucket_id]
    while bucket and bucket[0] < cutoff:
        bucket.popleft()

    if len(bucket) >= limit:
        retry_after = max(1, int(_PDF_RATE_WINDOW_SEC - (now - bucket[0])))
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Limite de requisições PDF excedido ({limit} req/min). Tente novamente em {retry_after}s ou informe uma chave de API.",
            headers={"Retry-After": str(retry_after)},
        )

    bucket.append(now)


def _sanitize_pdf_filename(raw_filename: Optional[str], default: str = "curriculo.pdf") -> str:
    """Sanitiza nome de arquivo PDF bloqueando path traversal (`..`), CRLF e caracteres inseguros."""
    raw_name = (raw_filename or default).strip()
    # Remove separadores de diretório e sequências de traversal
    raw_name = os.path.basename(raw_name.replace("\\", "/"))
    raw_name = re.sub(r"\.{2,}", "", raw_name)
    safe = re.sub(r"[^a-zA-Z0-9_.-]", "-", raw_name)
    safe = re.sub(r"-+", "-", safe).strip("-.")
    if not safe:
        safe = "curriculo"
    if not safe.lower().endswith(".pdf"):
        safe += ".pdf"
    return safe[:120]


class CVGenerateRequest(BaseModel):
    raw_text: str = Field(..., min_length=40, description="Texto bruto do currículo, anotações ou LinkedIn.")
    job_description: Optional[str] = Field(default=None, description="Descrição da vaga para tailoring ATS.")


class CVGenerateResponse(BaseModel):
    official_master: Optional[str] = Field(default=None, description="YAML arquétipo Síntese Magna / Versão Oficial Definitiva")
    professional: str = Field(..., description="YAML arquétipo Executivo / IBM Senior Lead")
    architect: Optional[str] = Field(default=None, description="YAML arquétipo AI Solutions Architect")
    historian: str = Field(..., description="YAML arquétipo Biográfico / Narrativo")
    didactic: str = Field(..., description="YAML arquétipo Didático / Learning Speed")
    alien: str = Field(..., description="YAML arquétipo Observador Extraterrestre")
    html_dashboard: Optional[str] = Field(default=None, deprecated=True, description="[DEPRECATED] Renderização HTML foi migrada para o frontend React. Este campo retorna None.")


class CVSynthesizeRequest(BaseModel):
    professional: Optional[str] = Field(default="", description="YAML do arquétipo Executivo / IBM Senior Lead")
    architect: Optional[str] = Field(default="", description="YAML do arquétipo AI Solutions Architect")
    historian: Optional[str] = Field(default="", description="YAML do arquétipo Biográfico / Narrativo")
    didactic: Optional[str] = Field(default="", description="YAML do arquétipo Didático / Learning Velocity")
    alien: Optional[str] = Field(default="", description="YAML do arquétipo Observador Extraterrestre")
    job_description: Optional[str] = Field(default=None, description="Descrição da vaga para tailoring ATS da síntese")
    lang: Optional[str] = Field(default="auto", description="Idioma de saída: auto, pt, en, es")


class CVSynthesizeResponse(BaseModel):
    official_master: str = Field(..., description="YAML da Síntese Magna (6ª Versão Oficial Definitiva)")
    tokens_used: int = Field(default=0, description="Tokens consumidos na síntese")


class CVTailorRequest(BaseModel):
    base_yaml: str = Field(..., description="YAML base do currículo")
    job_description: str = Field(..., description="Descrição completa da vaga alvo")
    persona: Optional[str] = Field(default="professional", description="Persona desejada: professional, architect, historian, didactic")


class CVCoverLetterRequest(BaseModel):
    cv_data: Dict[str, Any] = Field(..., description="Dados estruturados do currículo JSON Resume")
    job_description: Optional[str] = Field(default=None, description="Descrição da vaga ou requisitos")
    target_company: Optional[str] = Field(default=None, description="Nome da empresa contratante")
    recipient_name: Optional[str] = Field(default=None, description="Nome do recrutador ou gestor")
    tone: Optional[str] = Field(default="professional", description="Tom de voz: professional, enthusiastic, direct")
    language: Optional[str] = Field(default="pt", description="Idioma: pt ou en")


class CVRenderRequest(BaseModel):
    yaml_content: Optional[str] = Field(default=None, alias="raw_text", description="Conteúdo do currículo em YAML ou texto")
    theme: Optional[str] = Field(default="executive", description="Tema visual: executive, creative, minimalist, white, terminal")
    layout: Optional[str] = Field(default="dynamic_math", description="Modelo A4 de Layout: modular, linear, sidebar, compact_split, editorial_accent, corporate_timeline, warm_magazine, hero_matrix, dynamic_math, canvas_livre")
    view_mode: Optional[str] = Field(default="cv", description="Modo de visualização: cv, cover_letter, both")
    format: Optional[str] = Field(default="html", description="Formato de saída: html, yaml, zip, json")
    filename: Optional[str] = Field(default="curriculo", description="Nome base para download do arquivo")
    background_pattern: Optional[str] = Field(default=None, alias="texture", description="Textura de fundo IA: bg-grid-tech, bg-luxury-minimal, bg-geometric-line, bg-corporate-waves, bg-stationery-clean, bg-technical-blueprint, none ou URL direta")
    design_config: Optional[Dict[str, Any]] = Field(default=None, description="Configurações personalizadas de tipografia, cores e textura de fundo")

    model_config = {"populate_by_name": True}


class CVCompileBundleRequest(BaseModel):
    official_master: Optional[str] = Field(default="", description="YAML da Síntese Magna / Versão Oficial Definitiva")
    professional: Optional[str] = Field(default="", description="YAML do arquétipo Executivo / IBM Senior Lead")
    architect: Optional[str] = Field(default="", description="YAML do arquétipo AI Solutions Architect")
    historian: Optional[str] = Field(default="", description="YAML do arquétipo Biográfico / Narrativo")
    didactic: Optional[str] = Field(default="", description="YAML do arquétipo Didático / Learning Velocity")
    alien: Optional[str] = Field(default="", description="YAML do arquétipo Observador Extraterrestre")
    default_theme: Optional[str] = Field(default="executive", description="Tema visual inicial: executive, creative, minimalist, white, terminal")
    default_layout: Optional[str] = Field(default="dynamic_math", description="Modelo A4 inicial: modular, linear, sidebar, compact_split, editorial_accent, corporate_timeline, warm_magazine, hero_matrix, dynamic_math, canvas_livre")
    background_pattern: Optional[str] = Field(default=None, alias="texture", description="Textura de fundo IA inicial")
    design_config: Optional[Dict[str, Any]] = Field(default=None, description="Configurações personalizadas de tipografia, cores e textura de fundo")
    format: Optional[str] = Field(default="html", description="Formato de saída: html, zip, json")
    filename: Optional[str] = Field(default="curriculos_6_versoes", description="Nome base para download do arquivo")

    model_config = {"populate_by_name": True}


# Caminho do CV de demonstração extraído para arquivo externo (eliminando 110 linhas inline)
_DEFAULT_CV_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "default_cv.yaml")


def get_default_yaml_content() -> str:
    """Carrega o YAML de currículo padrão do repositório ou do arquivo de demo."""
    possible_paths = [
        os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "cv-yaml", "cv-ptbr.yaml")),
        os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "cv-yaml", "cv-ptbr.yaml")),
        os.path.abspath("cv-yaml/cv-ptbr.yaml"),
        os.path.abspath(_DEFAULT_CV_PATH),
    ]
    for p in possible_paths:
        if os.path.exists(p):
            try:
                with open(p, "r", encoding="utf-8") as f:
                    return f.read()
            except Exception:
                pass
    return "basics:\n  name: Demo\n  label: Software Engineer\n"


from db.license_db import get_license_by_raw_key, deduct_license_tokens, is_godmode_key, get_spreadsheet_api_key, hash_key

# Multiplicador de Queima de Tokens para cobrir Raciocínio Pesado (Gemini 3.7 Thinking) e Margem Operacional
AI_TOKEN_BURN_MULTIPLIER = 3.0


async def verify_cv_license_and_quota(raw_key: Optional[str], estimated_text: str, num_calls: int = 1, x_gemini_key: Optional[str] = None) -> dict:
    """
    Validação estrita BYOK (Bring-Your-Own-Key) para rotas de IA do CV Maker.
    O servidor NUNCA consome GEMINI_API_KEY própria: apenas chaves Google Gemini
    fornecidas diretamente pelo cliente em `X-Gemini-API-Key` (ou Bearer AIzaSy...).
    Todas as rotas determinísticas (/pdf, /render, /prompts, /ats-audit, /patch) permanecem 100% gratuitas.
    """
    _ = (estimated_text, num_calls)
    if x_gemini_key and x_gemini_key.strip():
        return {"tier": "byok_gemini", "token_balance": 999999999, "key_hash": "byok_gemini", "gemini_key": x_gemini_key.strip()}

    if raw_key:
        clean_k = raw_key.strip()
        if clean_k.startswith("Bearer "):
            clean_k = clean_k.replace("Bearer ", "").strip()
        if clean_k.startswith("AIzaSy"):
            return {"tier": "byok_gemini", "token_balance": 999999999, "key_hash": "byok_gemini", "gemini_key": clean_k}

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=(
            "As rotas de IA do CV Maker operam exclusivamente em modo BYOK (Bring-Your-Own-Key) & Agent-Native. "
            "Informe sua própria chave Google Gemini no header 'X-Gemini-API-Key' ou use as rotas determinísticas "
            "100% gratuitas (/api/v1/cv/pdf, /api/v1/cv/prompts, /api/v1/cv/render, /api/v1/cv/ats-audit) com seu agente/MCP."
        ),
    )


@router.get("/prompts")
async def get_all_prompts_endpoint(
    lang: Optional[str] = Query("pt", description="Idioma dos prompts: pt, en ou es")
):
    """
    Retorna todos os System Prompts e schemas abertos do CV Maker 2.0.
    Permite que agentes autônomos externos (ChatGPT, Claude, Cursor, n8n, Python)
    leiam as instruções e guardrails antes de gerar JSON Resume, Síntese Magna (Nível 2) ou Cover Letters.
    """
    from prompts.cv_prompts import (
        BASE_INSTRUCTION,
        BASE_INSTRUCTION_EN,
        BASE_INSTRUCTION_ES,
        PERSONA_INSTRUCTIONS,
        PERSONA_INSTRUCTIONS_EN,
        PERSONA_INSTRUCTIONS_ES,
        MASTER_SYNTHESIS_INSTRUCTION,
        MASTER_SYNTHESIS_INSTRUCTION_EN,
        MASTER_SYNTHESIS_INSTRUCTION_ES,
        COVER_LETTER_GENERATION_PROMPT,
        COVER_LETTER_GENERATION_PROMPT_EN,
        COVER_LETTER_GENERATION_PROMPT_ES,
    )

    if lang == "en":
        base_inst = BASE_INSTRUCTION_EN
        personas = PERSONA_INSTRUCTIONS_EN
        master_synth = MASTER_SYNTHESIS_INSTRUCTION_EN
        cover_prompt = COVER_LETTER_GENERATION_PROMPT_EN
    elif lang == "es":
        base_inst = BASE_INSTRUCTION_ES
        personas = PERSONA_INSTRUCTIONS_ES
        master_synth = MASTER_SYNTHESIS_INSTRUCTION_ES
        cover_prompt = COVER_LETTER_GENERATION_PROMPT_ES
    else:
        base_inst = BASE_INSTRUCTION
        personas = PERSONA_INSTRUCTIONS
        master_synth = MASTER_SYNTHESIS_INSTRUCTION
        cover_prompt = COVER_LETTER_GENERATION_PROMPT

    return {
        "service": "CV Maker 2.0 Open Prompts Engine",
        "description": "Engenharia de Prompts Padrão Enterprise para geração de currículos, síntese magna (Nível 2) e cover letters.",
        "usage_guide": "Para gerar um currículo compatível, envie o prompt 'base' concatenado com a persona desejada como System Prompt no seu LLM.",
        "prompts": {
            "base": {
                "title": "Instrução Base & Schema JSON Resume Completo",
                "content": base_inst.strip(),
            },
            "master_synthesis": {
                "title": "🏆 Síntese Magna Oficial (Nível 2 - Multi-Agent Synthesis)",
                "content": master_synth.strip(),
            },
            "cover_letter": {
                "title": "Gerador de Cover Letter & Schema Persuasivo (Skill: agency-resume-tailor)",
                "content": cover_prompt.strip(),
            },
            "personas": {
                k: {
                    "archetype": k,
                    "content": v.strip(),
                }
                for k, v in personas.items()
            },
        },
    }


@router.get("/layouts")
async def get_all_layouts_endpoint():
    """
    Retorna o catálogo de todos os Blueprints A4 declarativos disponíveis no motor de documentos.
    Permite que agentes e automações (n8n, Python) descubram os modelos disponíveis.
    """
    return {
        "service": "CV Maker 4.0 Declarative Layout Blueprints",
        "count": 15,
        "layouts": [
            {
                "id": "harvard_classic",
                "name": "Global 01 - Harvard Classic (ATS Gold)",
                "icon": "🏛️",
                "description": "Padrão ouro Harvard OCS / Consultoria: 1 coluna serifada (Lora), filetes 0.75pt e zero caixas.",
                "grid": "1fr",
                "supports_photo": False,
                "supports_cover_letter": True,
                "tier": "global_editorial",
            },
            {
                "id": "jakes_tech",
                "name": "Global 02 - Jake's Tech (Big Tech ATS)",
                "icon": "⚡",
                "description": "Inspirado no Jake's Resume / RenderCV: alta densidade limpa, datas alinhadas à direita e skills inline compactas.",
                "grid": "1fr",
                "supports_photo": False,
                "supports_cover_letter": True,
                "tier": "global_editorial",
            },
            {
                "id": "swiss_editorial",
                "name": "Global 03 - Swiss Editorial (Grid 21/79)",
                "icon": "✦",
                "description": "Tipografia suíça com rail lateral de rótulos, fios 0.5pt, Plus Jakarta Sans + Inter e ordem DOM 100% ATS.",
                "grid": "34mm 1fr",
                "supports_photo": False,
                "supports_cover_letter": True,
                "tier": "global_editorial",
            },
            {
                "id": "executive_board",
                "name": "Global 04 - Executive Board (C-Level KPI)",
                "icon": "👔",
                "description": "Masthead executivo Lora + Inter com faixa de KPIs quantificados literais e respiração de diretoria.",
                "grid": "1fr",
                "supports_photo": False,
                "supports_cover_letter": True,
                "tier": "global_editorial",
            },
            {
                "id": "modern_duo_ats",
                "name": "Global 05 - Modern Duo (2 Colunas ATS-First)",
                "icon": "◫",
                "description": "2 colunas equilibradas (30/70) com ordem DOM ATS-first garantida no binário do PDF e zero clipping.",
                "grid": "54mm 1fr",
                "supports_photo": False,
                "supports_cover_letter": True,
                "tier": "global_editorial",
            },
            {
                "id": "modular",
                "name": "Modelo A4 01 - Modular Cards",
                "icon": "📐",
                "description": "Header dinâmico com avatar, badges em pílula e blocos modulares em caixas suaves.",
                "grid": "1fr",
                "supports_photo": True,
                "supports_cover_letter": True,
            },
            {
                "id": "linear",
                "name": "Modelo A4 02 - Linear Clássico ATS",
                "icon": "📄",
                "description": "Linha contínua compacta estilo clássico/ATS com divisores finos e alta densidade.",
                "grid": "1fr",
                "supports_photo": False,
                "supports_cover_letter": True,
            },
            {
                "id": "sidebar",
                "name": "Modelo A4 03 - Executive Sidebar",
                "icon": "📑",
                "description": "2 Colunas com barra lateral dedicada para perfil, contatos, competências e idiomas.",
                "grid": "230px 1fr",
                "supports_photo": True,
                "supports_cover_letter": True,
            },
            {
                "id": "compact_split",
                "name": "Modelo A4 04 - Split Duo (Victoria Wotton)",
                "icon": "🏛️",
                "description": "Coluna esquerda com bio, barras de expertise e hobbies circulares; coluna direita com timeline e referências.",
                "grid": "240px 1fr",
                "supports_photo": True,
                "supports_cover_letter": True,
            },
            {
                "id": "editorial_accent",
                "name": "Modelo A4 05 - Brand Accent Block (Basil Hailward)",
                "icon": "🏷️",
                "description": "Bloco de topo marcante ('hello, i am'), foto vertical, badges de ano sólidos e marcadores em seta.",
                "grid": "220px 1fr",
                "supports_photo": True,
                "supports_cover_letter": True,
            },
            {
                "id": "corporate_timeline",
                "name": "Modelo A4 06 - Navy Solid Timeline (Wilkins Micawber)",
                "icon": "⏱️",
                "description": "Sidebar sólida em Dark Navy, timeline com nós conectados, dados civis/CNH e barras de nível.",
                "grid": "250px 1fr",
                "supports_photo": True,
                "supports_cover_letter": True,
            },
            {
                "id": "warm_magazine",
                "name": "Modelo A4 07 - Warm Editorial & Stamp (Editorial Cream)",
                "icon": "📰",
                "description": "Fundo bege editorial elegante, tipografia imponente, selo circular sobre o avatar e medidores visuais.",
                "grid": "230px 1fr",
                "supports_photo": True,
                "supports_cover_letter": True,
            },
            {
                "id": "hero_matrix",
                "name": "Modelo A4 08 - Hero Banner Matrix (Mary Smith)",
                "icon": "🖼️",
                "description": "Barra superior de contatos, hero header com foto à direita, grid duplo e matriz inferior de habilidades.",
                "grid": "1fr",
                "supports_photo": True,
                "supports_cover_letter": True,
            },
            {
                "id": "dynamic_math",
                "name": "Modelo A4 09 - Dynamic Grid Math (Augusto Heiss / Mathematical Balance)",
                "icon": "🧮",
                "description": "Grid matemático dinâmico balanceado (3x2, 2x2, 3x3) com caixas em acento, divisor colorido e densidade editorial.",
                "grid": "dynamic-math",
                "supports_photo": True,
                "supports_cover_letter": True,
            },
            {
                "id": "canvas_livre",
                "name": "Modo Livre (Block Canvas A4 Builder)",
                "icon": "🎨",
                "description": "Editor modular visual livre em grid de 12 colunas, reordenação de blocos, foto com 8 molduras geométricas e texturas de fundo IA.",
                "grid": "12-column-canvas",
                "supports_photo": True,
                "supports_cover_letter": True,
            },
        ],
    }


@router.get("/themes")
async def get_all_themes_endpoint():
    """
    Retorna a lista de temas visuais e texturas de fundo com seus estilos e paletas de cores.
    """
    return {
        "service": "CV Maker 4.0 Visual Themes & Backgrounds",
        "themes": [
            {"id": "slate_ink", "name": "✒️ Slate Ink (Editorial)", "description": "Tinta grafite + ardósia com 1 acento cobalto discreto (Plus Jakarta Sans + Inter)."},
            {"id": "executive", "name": "👔 Executivo", "description": "Tipografia serifada clássica (Lora), tons neutros sóbrios e elegância corporativa."},
            {"id": "burgundy_ivy", "name": "🍷 Burgundy Ivy", "description": "Paleta acadêmica/consultoria em vinho profundo com Lora + Inter."},
            {"id": "forest_sage", "name": "🌲 Forest Sage", "description": "Verde floresta institucional de alto contraste para sustentabilidade, finanças e liderança."},
            {"id": "creative", "name": "🎨 Criativo", "description": "Acentos modernos em azul/índigo com contraste limpo."},
            {"id": "minimalist", "name": "🔹 Minimalista", "description": "Linhas puras, contraste limpo, foco total em legibilidade técnica (Inter)."},
            {"id": "white", "name": "📄 White", "description": "Fundo ultra-clean, máxima economia de tinta e contraste nítido."},
            {"id": "terminal", "name": ">_ Terminal", "description": "Estilo dark mode hacker/developer com fonte monoespaçada e fundo #090d16 real."},
        ],
        "background_textures": [
            {"id": "none", "name": "Branco Puro ATS", "description": "Fundo clássico 100% limpo para sistemas ATS e máxima economia de impressão.", "url": "none"},
            {"id": "bg-grid-tech", "name": "Grade Técnica & Engenharia", "description": "Grid sutil com acentos técnicos perfeito para Devs, Arquitetos de Software e Engenheiros.", "url": "https://www.heisslab.com.br/cv-backgrounds/bg-grid-tech.jpg"},
            {"id": "bg-luxury-minimal", "name": "Minimalista Luxo Dourado", "description": "Textura refinada com suaves veios dourados e elegância executiva discreta.", "url": "https://www.heisslab.com.br/cv-backgrounds/bg-luxury-minimal.jpg"},
            {"id": "bg-geometric-line", "name": "Geométrico Poligonal Suave", "description": "Linhas poligonais finas e modernas que trazem sofisticação visual sem poluição.", "url": "https://www.heisslab.com.br/cv-backgrounds/bg-geometric-line.jpg"},
            {"id": "bg-corporate-waves", "name": "Corporativo Ondas Executivas", "description": "Curvas dinâmicas e fluidas em gradiente suave corporativo para cargos de liderança.", "url": "https://www.heisslab.com.br/cv-backgrounds/bg-corporate-waves.jpg"},
            {"id": "bg-stationery-clean", "name": "Papelaria Editorial Cream", "description": "Textura de papel nobre e encorpado com tom acolhedor tipo revista de negócios.", "url": "https://www.heisslab.com.br/cv-backgrounds/bg-stationery-clean.jpg"},
            {"id": "bg-technical-blueprint", "name": "Blueprint Arquitetura", "description": "Estilo blueprint técnico em tom cyan suave para projetos de infraestrutura e engenharia.", "url": "https://www.heisslab.com.br/cv-backgrounds/bg-technical-blueprint.jpg"},
        ]
    }


@router.get("/prompts/{prompt_key}")
async def get_single_prompt_endpoint(
    prompt_key: str,
    lang: Optional[str] = Query("pt", description="Idioma do prompt: pt, en ou es")
):
    """
    Retorna um prompt específico (base, cover_letter, professional, architect, historian, didactic, alien).
    """
    from prompts.cv_prompts import (
        BASE_INSTRUCTION,
        BASE_INSTRUCTION_EN,
        BASE_INSTRUCTION_ES,
        PERSONA_INSTRUCTIONS,
        PERSONA_INSTRUCTIONS_EN,
        PERSONA_INSTRUCTIONS_ES,
        COVER_LETTER_GENERATION_PROMPT,
        COVER_LETTER_GENERATION_PROMPT_EN,
        COVER_LETTER_GENERATION_PROMPT_ES,
    )

    if lang == "en":
        base_inst = BASE_INSTRUCTION_EN
        personas = PERSONA_INSTRUCTIONS_EN
        cover_prompt = COVER_LETTER_GENERATION_PROMPT_EN
    elif lang == "es":
        base_inst = BASE_INSTRUCTION_ES
        personas = PERSONA_INSTRUCTIONS_ES
        cover_prompt = COVER_LETTER_GENERATION_PROMPT_ES
    else:
        base_inst = BASE_INSTRUCTION
        personas = PERSONA_INSTRUCTIONS
        cover_prompt = COVER_LETTER_GENERATION_PROMPT

    key = prompt_key.lower().strip()
    if key == "base":
        return {"prompt_key": "base", "content": base_inst.strip()}
    elif key in ("cover_letter", "coverletter", "carta"):
        return {"prompt_key": "cover_letter", "content": cover_prompt.strip()}
    elif key in personas:
        return {
            "prompt_key": key,
            "system_instruction": base_inst.strip(),
            "archetype_instruction": personas[key].strip(),
            "combined_prompt": f"{base_inst.strip()}\n\n========================================\n{personas[key].strip()}",
        }
    else:
        raise HTTPException(
            status_code=404,
            detail=f"Prompt '{prompt_key}' não encontrado. Chaves disponíveis: base, cover_letter, {', '.join(personas.keys())}",
        )


@router.post("/generate")
async def generate_cv_endpoint(
    payload: CVGenerateRequest,
    format: Optional[str] = Query("json", description="Formato de retorno: json, zip"),
    theme: Optional[str] = Query("executive", description="Tema visual inicial: executive, creative, minimalist, white, terminal"),
    authorization: Optional[str] = Header(None),
    x_license_key: Optional[str] = Header(None, alias="X-License-Key"),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    x_gemini_api_key: Optional[str] = Header(None, alias="X-Gemini-API-Key"),
    x_cv_key: Optional[str] = Header(None, alias="X-CV-Key"),
    x_spreadsheet_key: Optional[str] = Header(None, alias="X-Spreadsheet-Key"),
):
    """
    Gera todos os 5 arquétipos em paralelo usando o Gemini 3.7 Flash (High Thinking).
    Retorna exclusivamente YAML/JSON. Renderização HTML foi migrada para o frontend.

    Formatos:
    - format=json -> Objeto JSON com os 5 YAMLs (padrão)
    - format=zip  -> Pacote .ZIP com os 5/6 arquivos .YAML separados
    - format=html -> [DEPRECATED] Retorna JSON com aviso de deprecação
    """
    raw_key = extract_auth_key(authorization, x_api_key, x_license_key, x_cv_key, x_spreadsheet_key)
    license_rec = await verify_cv_license_and_quota(raw_key, payload.raw_text, num_calls=5, x_gemini_key=x_gemini_api_key)

    custom_gemini = license_rec.get("gemini_key") or x_gemini_api_key

    # Proteção Estrita de Custo: Chaves de automação gratuitas (am_sheet_...) exigem chave própria (BYOK)
    if license_rec.get("tier") == "sheet_api" and not custom_gemini:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "A API opera no modelo BYOK (Bring-Your-Own-Key) para chamadas de IA. "
                "Informe sua chave própria do Google Gemini no header 'X-Gemini-API-Key' para gerar os arquétipos, "
                "ou envie o YAML pronto diretamente para '/api/v1/cv/render' (renderização e compilação de PDFs 100% gratuita)."
            ),
        )

    log.info("[CV Router] service='cv' action='generate' format='%s' tier='%s' byok=%s chars=%d", format, license_rec.get("tier"), bool(custom_gemini), len(payload.raw_text))

    try:
        allow_server = False
        results, total_tokens = await generate_all_archetypes(
            raw_text=payload.raw_text,
            job_description=payload.job_description,
            custom_api_key=custom_gemini,
            allow_server_fallback=allow_server,
        )

        # Debita os tokens consumidos da chave do usuário com multiplicador de queima 3x
        if total_tokens > 0 and license_rec.get("key_hash") not in ("godmode", "sheet_api", "byok_gemini"):
            charged_tokens = int(total_tokens * AI_TOKEN_BURN_MULTIPLIER)
            try:
                deduct_license_tokens(license_rec["key_hash"], charged_tokens, endpoint="/api/v1/cv/generate")
                log.info("[CV Router] Tokens debitados: %d (brutos: %d, multiplicador: %.1fx)", charged_tokens, total_tokens, AI_TOKEN_BURN_MULTIPLIER)
            except Exception as d_err:
                log.warning("[CV Router] Falha ao debitar tokens: %s", d_err)

        target_format = (format or "json").strip().lower()

        # [DEPRECATED] Soft deprecation para format=html — retorna JSON com aviso
        if target_format == "html":
            log.info("[CV Router] format=html deprecado em /generate. Retornando JSON com aviso.")
            return {
                "status": "deprecated",
                "format": "html",
                "message": "A renderização de HTML no backend foi descontinuada em favor do compilador visual no frontend (standaloneHtmlService.ts / React). Use format='json'.",
                "official_master": results.get("official_master", None),
                "professional": results.get("professional", ""),
                "architect": results.get("architect", results.get("professional", "")),
                "historian": results.get("historian", ""),
                "didactic": results.get("didactic", ""),
                "alien": results.get("alien", ""),
            }

        # ZIP com apenas os YAMLs (sem HTML dashboard)
        if target_format == "zip":
            zip_buffer = io.BytesIO()
            with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zip_file:
                if results.get("official_master"):
                    zip_file.writestr("curriculo_oficial_master.yaml", results.get("official_master", ""))
                zip_file.writestr("curriculo_executivo_ibm.yaml", results.get("professional", ""))
                zip_file.writestr("curriculo_arquiteto_ia.yaml", results.get("architect", ""))
                zip_file.writestr("curriculo_biografo.yaml", results.get("historian", ""))
                zip_file.writestr("curriculo_didatico.yaml", results.get("didactic", ""))
                zip_file.writestr("curriculo_alien.yaml", results.get("alien", ""))

            zip_name = "curriculos_completo_6_versoes.zip" if results.get("official_master") else "curriculos_completo_5_versoes.zip"
            return Response(
                content=zip_buffer.getvalue(),
                media_type="application/zip",
                headers={"Content-Disposition": f'attachment; filename="{zip_name}"'}
            )

        # JSON Estruturado (padrão) — html_dashboard retorna None (deprecated)
        return CVGenerateResponse(
            official_master=results.get("official_master", None),
            professional=results.get("professional", ""),
            architect=results.get("architect", results.get("professional", "")),
            historian=results.get("historian", ""),
            didactic=results.get("didactic", ""),
            alien=results.get("alien", ""),
            html_dashboard=None,
        )
    except Exception as e:
        log.error("[CV Router] service='cv' Generation error: %s", e, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Erro ao processar currículo com a IA: {str(e)}",
        )


@router.post("/tailor")
async def tailor_cv_endpoint(
    payload: CVTailorRequest,
    authorization: Optional[str] = Header(None),
    x_license_key: Optional[str] = Header(None, alias="X-License-Key"),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    x_gemini_api_key: Optional[str] = Header(None, alias="X-Gemini-API-Key"),
):
    """
    Endpoint para alfaiataria (tailoring) do currículo contra uma Job Description específica.
    Verifica a licença Pro ou aceita chave Gemini própria (BYOK) e debita os tokens se for servidor.
    """
    raw_key = extract_auth_key(authorization, x_api_key, x_license_key)
    full_text = payload.base_yaml + "\n" + payload.job_description
    license_rec = await verify_cv_license_and_quota(raw_key, full_text, num_calls=1, x_gemini_key=x_gemini_api_key)

    custom_gemini = license_rec.get("gemini_key") or x_gemini_api_key

    # Proteção Estrita de Custo: Chaves de automação gratuitas (am_sheet_...) exigem chave própria (BYOK)
    if license_rec.get("tier") == "sheet_api" and not custom_gemini:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "A rota de alfaiataria via API opera no modelo BYOK. "
                "Informe sua chave do Google Gemini no header 'X-Gemini-API-Key' para executar o tailoring."
            ),
        )

    persona_key = payload.persona if payload.persona in PERSONA_INSTRUCTIONS else "professional"
    persona_inst = PERSONA_INSTRUCTIONS[persona_key]

    log.info("[CV Router] service='cv' action='tailor' persona='%s' tier='%s' byok=%s", persona_key, license_rec.get("tier"), bool(custom_gemini))

    try:
        allow_server = False
        tailored_yaml, total_tokens = await generate_single_archetype(
            archetype=persona_key,
            persona_instruction=persona_inst,
            raw_text=payload.base_yaml,
            job_description=payload.job_description,
            index=0,
            custom_api_key=custom_gemini,
            allow_server_fallback=allow_server,
        )

        if total_tokens > 0 and license_rec.get("key_hash") not in ("godmode", "sheet_api", "byok_gemini"):
            charged_tokens = int(total_tokens * AI_TOKEN_BURN_MULTIPLIER)
            try:
                deduct_license_tokens(license_rec["key_hash"], charged_tokens, endpoint="/api/v1/cv/tailor")
                log.info("[CV Router] Tokens debitados (tailor): %d (brutos: %d, multiplicador: %.1fx)", charged_tokens, total_tokens, AI_TOKEN_BURN_MULTIPLIER)
            except Exception as d_err:
                log.warning("[CV Router] Falha ao debitar tokens: %s", d_err)

        return {"persona": persona_key, "tailored_yaml": tailored_yaml, "tokens_used": total_tokens}
    except Exception as e:
        log.error("[CV Router] service='cv' Tailoring error: %s", e)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Erro na alfaiataria de currículo: {str(e)}",
        )


@router.post("/generate-cover-letter")
async def generate_cover_letter_endpoint(
    payload: CVCoverLetterRequest,
    authorization: Optional[str] = Header(None),
    x_license_key: Optional[str] = Header(None, alias="X-License-Key"),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    x_gemini_api_key: Optional[str] = Header(None, alias="X-Gemini-API-Key"),
):
    """
    Endpoint dedicado sob demanda para geração de Carta de Apresentação (Cover Letter) com IA.
    Recebe o CV atual + dados da vaga e retorna apenas o nó estruturado coverLetter,
    sem alterar as experiências, educação ou competências já customizadas no currículo.
    """
    from services.cv_generator_service import generate_standalone_cover_letter

    raw_key = extract_auth_key(authorization, x_api_key, x_license_key)
    full_text = yaml.dump(payload.cv_data, allow_unicode=True) + "\n" + (payload.job_description or "")
    license_rec = await verify_cv_license_and_quota(raw_key, full_text, num_calls=1, x_gemini_key=x_gemini_api_key)
    custom_gemini = license_rec.get("gemini_key") or x_gemini_api_key

    if license_rec.get("tier") == "sheet_api" and not custom_gemini:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "A rota de Cover Letter via API opera no modelo BYOK. "
                "Informe sua chave do Google Gemini no header 'X-Gemini-API-Key' para executar a geração."
            ),
        )

    log.info("[CV Router] service='cv' action='generate_cover_letter' tier='%s' byok=%s", license_rec.get("tier"), bool(custom_gemini))

    try:
        allow_server = False
        cover_letter_data, total_tokens = await generate_standalone_cover_letter(
            cv_data=payload.cv_data,
            job_description=payload.job_description,
            target_company=payload.target_company,
            recipient_name=payload.recipient_name,
            tone=payload.tone or "professional",
            language=payload.language or "pt",
            custom_api_key=custom_gemini,
            allow_server_fallback=allow_server,
        )

        if total_tokens > 0 and license_rec.get("key_hash") not in ("godmode", "sheet_api", "byok_gemini"):
            charged_tokens = int(total_tokens * AI_TOKEN_BURN_MULTIPLIER)
            try:
                deduct_license_tokens(license_rec["key_hash"], charged_tokens, endpoint="/api/v1/cv/generate-cover-letter")
                log.info("[CV Router] Tokens debitados (cover_letter): %d (brutos: %d, multiplicador: %.1fx)", charged_tokens, total_tokens, AI_TOKEN_BURN_MULTIPLIER)
            except Exception as d_err:
                log.warning("[CV Router] Falha ao debitar tokens: %s", d_err)

        return cover_letter_data
    except Exception as e:
        log.error("[CV Router] service='cv' Cover Letter error: %s", e)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Erro na geração de carta de apresentação: {str(e)}",
        )


@router.get("/download")
@router.get("/render")
@router.post("/render")
async def render_cv_endpoint(
    request: Request,
    payload: Optional[CVRenderRequest] = None,
    format: Optional[str] = Query(None, description="Formato de saída: yaml, json (html deprecated)"),
    theme: Optional[str] = Query(None, description="Tema visual: executive, creative, minimalist, white, terminal"),
    layout: Optional[str] = Query(None, description="Modelo A4 de Layout: modular, linear, sidebar, compact_split, editorial_accent, corporate_timeline, warm_magazine, hero_matrix, dynamic_math, canvas_livre"),
    texture: Optional[str] = Query(None, alias="background_pattern", description="Textura de fundo IA: bg-grid-tech, bg-luxury-minimal, bg-geometric-line, bg-corporate-waves, bg-stationery-clean, bg-technical-blueprint, none"),
    view_mode: Optional[str] = Query(None, description="Modo de visualização: cv, cover_letter, both"),
    lang: Optional[str] = Query(None, description="Idioma forçado: pt, en ou auto"),
    filename: Optional[str] = Query(None, description="Nome base para download do arquivo (sem extensão)"),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    authorization: Optional[str] = Header(None),
):
    """
    Renderiza ou baixa o currículo em múltiplos formatos (refatorado para YAML-Only):
    - format=yaml -> Retorna o arquivo .yaml estruturado puro
    - format=json -> Retorna JSON {"yaml": ..., "theme": ..., "layout": ...}
    - format=zip  -> Retorna pacote .zip com curriculo.yaml
    - format=html -> [DEPRECATED] Retorna JSON com aviso de deprecação e o YAML incluso
    """
    q_format = format if isinstance(format, str) else None
    q_theme = theme if isinstance(theme, str) else None
    q_layout = layout if isinstance(layout, str) else None
    q_texture = texture if isinstance(texture, str) else None
    q_view_mode = view_mode if isinstance(view_mode, str) else None
    q_lang = lang if isinstance(lang, str) else None
    q_filename = filename if isinstance(filename, str) else None

    yaml_text = (payload.yaml_content if payload and payload.yaml_content else None) or get_default_yaml_content()
    theme_name = q_theme or (payload.theme if payload and payload.theme else None) or "executive"
    layout_name = q_layout or (payload.layout if payload and payload.layout else None) or "dynamic_math"
    view_mode_name = q_view_mode or (payload.view_mode if payload and payload.view_mode else None) or "cv"
    target_format = (q_format or (payload.format if payload and payload.format else None) or "yaml").strip().lower()
    base_filename = (q_filename or (payload.filename if payload and payload.filename else None) or "curriculo").strip()
    target_lang = q_lang or "auto"
    bg_pattern = q_texture or (payload.background_pattern if payload else None)
    d_config = payload.design_config if payload else None

    # 1. YAML Puro (padrão)
    if target_format in ("yaml", "yml"):
        return Response(
            content=yaml_text,
            media_type="text/yaml; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{base_filename}.yaml"'}
        )

    # 2. Pacote ZIP (apenas YAML — sem HTML)
    if target_format == "zip":
        zip_buffer = io.BytesIO()
        with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zip_file:
            zip_file.writestr(f"{base_filename}.yaml", yaml_text)

        return Response(
            content=zip_buffer.getvalue(),
            media_type="application/zip",
            headers={"Content-Disposition": f'attachment; filename="{base_filename}_completo.zip"'}
        )

    # 3. JSON Estruturado para integrações (sem HTML)
    if target_format == "json":
        return {
            "yaml": yaml_text,
            "theme": theme_name,
            "layout": layout_name,
            "view_mode": view_mode_name,
            "background_pattern": bg_pattern,
            "design_config": d_config,
            "filename": base_filename,
            "lang": target_lang,
        }

    # 4. PDF Vetorial One-Shot (delega ao motor YAML -> PDF v3, protegido por rate limit)
    if target_format == "pdf":
        raw_key = extract_auth_key(authorization, x_api_key)
        _check_pdf_rate_limit(request, raw_key)
        from services.cv_yaml_pdf_renderer import render_yaml_to_pdf
        pdf_bytes, meta = await render_yaml_to_pdf(
            yaml_str=yaml_text,
            layout=layout_name,
            theme=theme_name,
            view_mode=view_mode_name,
            page_format="a4",
            background_pattern=bg_pattern,
        )
        safe_fn = _sanitize_pdf_filename(f"{base_filename}.pdf")
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="{safe_fn}"',
                "X-CV-Render-Engine": str(meta.get("engine", "unknown")),
                "X-CV-ATS-Score": str(meta.get("ats_score", 0)),
                "X-CV-Render-Ms": str(meta.get("render_ms", 0)),
                "Access-Control-Expose-Headers": "Content-Disposition, X-CV-Render-Engine, X-CV-ATS-Score, X-CV-Render-Ms",
            },
        )

    # 5. [DEPRECATED] HTML — Soft deprecation: retorna JSON com aviso e o YAML
    if target_format == "html":
        log.info("[CV Router] format=html deprecado em /render. Retornando JSON com aviso de migração.")
        return {
            "status": "deprecated",
            "format": "html",
            "message": (
                "A renderização de HTML no backend foi descontinuada em favor do compilador visual "
                "no frontend (standaloneHtmlService.ts / React). Use format='yaml' ou format='json'."
            ),
            "yaml": yaml_text,
            "theme": theme_name,
            "layout": layout_name,
        }

    # Fallback: retorna YAML puro se formato desconhecido
    return Response(
        content=yaml_text,
        media_type="text/yaml; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{base_filename}.yaml"'}
    )


@router.post("/synthesize")
async def synthesize_cv_endpoint(
    payload: CVSynthesizeRequest,
    authorization: Optional[str] = Header(None),
    x_license_key: Optional[str] = Header(None, alias="X-License-Key"),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    x_gemini_api_key: Optional[str] = Header(None, alias="X-Gemini-API-Key"),
):
    """
    NÍVEL 2 — Endpoint de Síntese Magna.
    Recebe os 5 arquétipos em YAML gerados pelo agente e executa a síntese do
    6º perfil oficial definitivo (Master Opus) selecionando as melhores métricas e ROI.
    """
    from services.cv_generator_service import generate_master_synthesis

    raw_key = extract_auth_key(authorization, x_api_key, x_license_key)
    combined_text = (
        (payload.professional or "") + "\n" +
        (payload.architect or "") + "\n" +
        (payload.historian or "") + "\n" +
        (payload.didactic or "") + "\n" +
        (payload.alien or "") + "\n" +
        (payload.job_description or "")
    )
    license_rec = await verify_cv_license_and_quota(raw_key, combined_text, num_calls=1, x_gemini_key=x_gemini_api_key)
    custom_gemini = license_rec.get("gemini_key") or x_gemini_api_key

    if license_rec.get("tier") == "sheet_api" and not custom_gemini:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "A rota de síntese Nível 2 via API opera no modelo BYOK. "
                "Informe sua chave do Google Gemini no header 'X-Gemini-API-Key' para executar a síntese."
            ),
        )

    archetypes_map = {
        "professional": payload.professional or "",
        "architect": payload.architect or payload.professional or "",
        "historian": payload.historian or "",
        "didactic": payload.didactic or "",
        "alien": payload.alien or "",
    }

    log.info("[CV Router] service='cv' action='synthesize_level2' tier='%s' byok=%s", license_rec.get("tier"), bool(custom_gemini))

    try:
        allow_server = False
        master_yaml, total_tokens = await generate_master_synthesis(
            archetypes=archetypes_map,
            job_description=payload.job_description,
            lang=payload.lang or "auto",
            custom_api_key=custom_gemini,
            allow_server_fallback=allow_server,
        )

        if total_tokens > 0 and license_rec.get("key_hash") not in ("godmode", "sheet_api", "byok_gemini"):
            charged_tokens = int(total_tokens * AI_TOKEN_BURN_MULTIPLIER)
            try:
                deduct_license_tokens(license_rec["key_hash"], charged_tokens, endpoint="/api/v1/cv/synthesize")
                log.info("[CV Router] Tokens debitados (synthesize): %d (brutos: %d, multiplicador: %.1fx)", charged_tokens, total_tokens, AI_TOKEN_BURN_MULTIPLIER)
            except Exception as d_err:
                log.warning("[CV Router] Falha ao debitar tokens: %s", d_err)

        return {"official_master": master_yaml, "tokens_used": total_tokens}
    except Exception as e:
        log.error("[CV Router] service='cv' Synthesis error: %s", e)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Erro na síntese de currículo Nível 2: {str(e)}",
        )


@router.post("/compile")
async def compile_cv_bundle_endpoint(
    payload: CVCompileBundleRequest,
    format: Optional[str] = Query(None, description="Formato de saída: json, zip (html deprecated)"),
    theme: Optional[str] = Query(None, description="Tema visual: executive, creative, minimalist, white, terminal"),
    layout: Optional[str] = Query(None, description="Modelo A4 de Layout: modular, linear, sidebar, compact_split, editorial_accent, corporate_timeline, warm_magazine, hero_matrix, dynamic_math, canvas_livre"),
    texture: Optional[str] = Query(None, alias="background_pattern", description="Textura de fundo inicial"),
    authorization: Optional[str] = Header(None),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
):
    """
    Endpoint 100% Agent-Native (Zero Custo de Tokens de LLM no Servidor).
    Recebe os 5 ou 6 YAMLs gerados pelo Agente de IA do próprio usuário
    e retorna os dados estruturados para renderização no frontend.

    Formatos:
    - format=json -> JSON com archetypes, theme, layout (padrão)
    - format=zip  -> Pacote .ZIP com os 6 arquivos .YAML separados
    - format=html -> [DEPRECATED] Retorna JSON com aviso de deprecação
    """
    target_theme = theme or payload.default_theme or "executive"
    target_layout = layout or payload.default_layout or "dynamic_math"
    target_texture = texture or payload.background_pattern or None
    target_format = (format or payload.format or "json").strip().lower()
    base_filename = (payload.filename or "curriculos_6_versoes").strip()

    archetypes_map = {
        "official_master": payload.official_master or "",
        "professional": payload.professional or "",
        "architect": payload.architect or payload.professional or "",
        "historian": payload.historian or "",
        "didactic": payload.didactic or "",
        "alien": payload.alien or "",
    }

    # ZIP com apenas os YAMLs (sem HTML dashboard)
    if target_format == "zip":
        zip_buffer = io.BytesIO()
        with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zip_file:
            if payload.official_master:
                zip_file.writestr("curriculo_oficial_master.yaml", payload.official_master)
            zip_file.writestr("curriculo_executivo_ibm.yaml", archetypes_map.get("professional", ""))
            zip_file.writestr("curriculo_arquiteto_ia.yaml", archetypes_map.get("architect", ""))
            zip_file.writestr("curriculo_biografo.yaml", archetypes_map.get("historian", ""))
            zip_file.writestr("curriculo_didatico.yaml", archetypes_map.get("didactic", ""))
            zip_file.writestr("curriculo_alien.yaml", archetypes_map.get("alien", ""))

        return Response(
            content=zip_buffer.getvalue(),
            media_type="application/zip",
            headers={"Content-Disposition": f'attachment; filename="{base_filename}.zip"'}
        )

    # [DEPRECATED] Soft deprecation para format=html
    if target_format == "html":
        log.info("[CV Router] format=html deprecado em /compile. Retornando JSON com aviso.")
        return {
            "status": "deprecated",
            "format": "html",
            "message": (
                "A renderização de HTML no backend foi descontinuada em favor do compilador visual "
                "no frontend (standaloneHtmlService.ts / React). Use format='json' ou format='zip'."
            ),
            "archetypes": archetypes_map,
            "theme": target_theme,
            "layout": target_layout,
        }

    # JSON Estruturado (padrão)
    return {
        "archetypes": archetypes_map,
        "theme": target_theme,
        "layout": target_layout,
        "background_pattern": target_texture,
        "design_config": payload.design_config,
    }


class CVExportPDFRequest(BaseModel):
    html: str = Field(..., min_length=20, max_length=2_000_000, description="Snapshot HTML completo e autocontido gerado pelo cliente (DOMSnapshotSerializer, máx. 2 MB)")
    filename: Optional[str] = Field(default="documento.pdf", description="Nome do arquivo PDF para download")
    format: Optional[str] = Field(default=None, description="Formato padrão opcional: a4, a3, a5, letter, legal, tabloid")
    width: Optional[str] = Field(default=None, description="Largura euclidiana customizada (ex: '210mm')")
    height: Optional[str] = Field(default=None, description="Altura euclidiana customizada (ex: '297mm')")


@router.post("/export-pdf-headless", summary="Exportar PDF vetorial direto via Playwright Headless")
async def export_pdf_headless(
    payload: CVExportPDFRequest,
    request: Request,
    authorization: Optional[str] = Header(None),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    x_license_key: Optional[str] = Header(None, alias="X-License-Key"),
):
    """
    Compila o snapshot HTML fornecido pelo cliente em um documento PDF de alta fidelidade
    utilizando Playwright Chromium Headless com geometria euclidiana arbitrária e Tagged PDF para ATS.
    Segurança: JavaScript desativado no HTML externo, guarda SSRF com resolução DNS/IP global,
    rate-limiting por IP/chave e detecção de desconexão do cliente.
    """
    raw_key = extract_auth_key(authorization, x_api_key, x_license_key)
    _check_pdf_rate_limit(request, raw_key)

    if payload.format and payload.format.lower() not in ("a4", "a3", "a5", "letter", "legal", "tabloid", "custom"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Formato de página inválido: '{payload.format}'. Use: a4, a3, a5, letter, legal, tabloid ou custom.",
        )

    if await request.is_disconnected():
        log.warning("[CV Router] Cliente desconectado antes de iniciar renderização do PDF.")
        raise HTTPException(status_code=499, detail="Client Closed Request")

    try:
        import asyncio
        from services.cv_pdf_service import PlaywrightPDFService

        t0 = time.perf_counter()
        render_task = asyncio.create_task(
            PlaywrightPDFService.render_pdf_from_html(
                html_content=payload.html,
                page_format=payload.format,
                page_width=payload.width,
                page_height=payload.height,
                allow_javascript=False,
                offline_only=True,
                custom_route_handler=PlaywrightPDFService.build_local_static_route_handler(),
            )
        )

        while not render_task.done():
            if await request.is_disconnected():
                log.warning("[CV Router] Cliente desconectou durante renderização. Cancelando tarefa Playwright...")
                render_task.cancel()
                raise HTTPException(status_code=499, detail="Client Closed Request")
            await asyncio.sleep(0.25)

        pdf_bytes = await render_task
        elapsed_ms = int((time.perf_counter() - t0) * 1000)
        safe_filename = _sanitize_pdf_filename(payload.filename, default="curriculo.pdf")

        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="{safe_filename}"',
                "Content-Type": "application/pdf",
                "X-CV-Render-Ms": str(elapsed_ms),
                "Access-Control-Expose-Headers": "Content-Disposition, X-CV-Render-Ms"
            }
        )
    except TimeoutError as te:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(te),
            headers={"Retry-After": "5"},
        )
    except asyncio.CancelledError:
        log.info("[CV Router] Tarefa Playwright cancelada por desconexão do cliente.")
        raise HTTPException(status_code=499, detail="Client Closed Request")
    except HTTPException:
        raise
    except Exception as e:
        log.error(f"[CV Router] Falha na exportação de PDF headless: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Erro ao compilar PDF headless: {str(e)}"
        )


class CVYamlToPDFRequest(BaseModel):
    yaml_content: str = Field(..., alias="yaml", min_length=20, max_length=512_000, description="Conteúdo YAML canônico do currículo (JSON Resume v1.0.0)")
    layout: Optional[str] = Field(default="jakes_tech", description="Layout A4: harvard_classic, jakes_tech, swiss_editorial, executive_board, modern_duo_ats, modular, linear, sidebar, compact_split, editorial_accent, corporate_timeline, warm_magazine, hero_matrix, dynamic_math, canvas_livre")
    theme: Optional[str] = Field(default="slate_ink", description="Tema visual: slate_ink, executive, burgundy_ivy, forest_sage, creative, minimalist, white, terminal")
    view_mode: Optional[str] = Field(default="cv", description="Modo: cv, cover_letter, both")
    page_format: Optional[str] = Field(default="a4", description="Formato de página: a4, a3, a5, letter, legal, tabloid, custom")
    custom_width_mm: Optional[float] = Field(default=None, ge=50, le=1000)
    custom_height_mm: Optional[float] = Field(default=None, ge=50, le=1500)
    auto_fit_single_page: bool = Field(default=True, description="Ajuste automático de densidade para encaixar em 1 folha (piso legível >= 9.2pt)")
    target_pages: Optional[Union[int, str]] = Field(default=None, description="Meta explícita de páginas: 1, 2 ou 'auto'")
    background_pattern: Optional[str] = Field(default="none", description="Textura de fundo (ou 'none')")
    design_tokens: Optional[Dict[str, Any]] = Field(default=None, description="Overrides seguros de design (colorPrimary, colorAccent, fontHeading, fontBody, density, marginMm, fontScale)")
    job_description: Optional[str] = Field(default=None, description="Opcional: calcula X-CV-ATS-Score determinístico no header")
    embed_source: bool = Field(default=True, description="Smart Hybrid PDF: embute heisslab-source.yaml e design.json em /EmbeddedFiles (lossless editable)")
    return_format: Optional[str] = Field(default="pdf", description="'pdf' (binário application/pdf) ou 'json_bundle' (PDF base64 + visualAudit + atsAudit + opcional PNGs)")
    include_pngs: bool = Field(default=False, description="Quando return_format='json_bundle', retorna PNG base64 de cada página para inspeção visual do agente")
    filename: Optional[str] = Field(default="curriculo.pdf", description="Nome do arquivo PDF")

    model_config = {"populate_by_name": True}


class CVAtsAuditRequest(BaseModel):
    yaml_content: str = Field(..., alias="yaml", min_length=10, max_length=512_000, description="Conteúdo YAML do currículo")
    job_description: Optional[str] = Field(default=None, description="Descrição da vaga alvo para cálculo de aderência ATS")

    model_config = {"populate_by_name": True}


class CVPdfInspectRequest(BaseModel):
    pdf_base64: str = Field(..., min_length=40, max_length=7_000_000, description="Conteúdo binário do PDF em Base64 (máx. ~5 MB)")
    job_description: Optional[str] = Field(default=None, description="Opcional: audita ATS contra a vaga alvo")
    include_pngs: bool = Field(default=False, description="Inclui páginas rasterizadas em PNG Base64")


class CVPdfVisualAuditRequest(BaseModel):
    pdf_base64: str = Field(..., min_length=40, max_length=7_000_000, description="PDF em Base64 (máx. ~5 MB)")
    expected_name: Optional[str] = Field(default=None, description="Nome esperado no topo do stream de texto (valida ordem ATS)")
    target_pages: Optional[int] = Field(default=None, ge=1, le=20)
    include_pngs: bool = Field(default=True, description="Retorna PNG Base64 de cada página para inspeção multimodal")
    dpi: int = Field(default=120, ge=72, le=180)


class CVSemanticPatchRequest(BaseModel):
    yaml_content: Optional[str] = Field(default=None, alias="yaml", max_length=512_000, description="YAML base (ou envie pdf_base64 de um Smart PDF)")
    pdf_base64: Optional[str] = Field(default=None, max_length=7_000_000, description="Alternativa ao YAML: Smart PDF de entrada para edição lossless")
    ops: List[Dict[str, Any]] = Field(..., min_length=1, max_length=50, description="Lista de operações cirúrgicas: {op, path, value}")
    design_tokens: Optional[Dict[str, Any]] = Field(default=None)
    job_description: Optional[str] = Field(default=None)
    master_vault_yaml: Optional[str] = Field(default=None, max_length=512_000)
    strict_fact_gate: bool = Field(default=False, description="Bloqueia empresas, anos ou métricas ausentes no Master Vault/YAML base")
    return_pdf: bool = Field(default=False, description="Se true, já recompila e devolve o novo Smart PDF em pdfBase64 + visualAudit")
    layout: Optional[str] = Field(default=None)
    theme: Optional[str] = Field(default=None)
    page_format: Optional[str] = Field(default="a4")

    model_config = {"populate_by_name": True}


class CVPdfCompareRequest(BaseModel):
    yaml_content: str = Field(..., alias="yaml", min_length=20, max_length=512_000)
    presets: Optional[List[str]] = Field(
        default=None,
        description="Até 4 presets para comparar (padrão: jakes_tech, harvard_classic, swiss_editorial, executive_board)",
    )
    theme: Optional[str] = Field(default="slate_ink")
    page_format: Optional[str] = Field(default="a4")
    job_description: Optional[str] = Field(default=None)
    include_contact_sheet_png: bool = Field(default=True)

    model_config = {"populate_by_name": True}


_COMPARE_RATE_BUCKETS: Dict[str, deque] = defaultdict(deque)


def _check_compare_rate_limit(request: Request, auth_key: Optional[str]) -> None:
    now = time.monotonic()
    client_ip = request.client.host if (request and request.client and request.client.host) else "unknown"
    is_auth = bool(auth_key and len(auth_key.strip()) >= 8)
    bucket_key = f"cmp:auth:{hash_key(auth_key.strip())[:16]}" if is_auth else f"cmp:ip:{client_ip}"
    limit = int(os.getenv("CV_COMPARE_RATE_LIMIT_AUTH", "10")) if is_auth else int(os.getenv("CV_COMPARE_RATE_LIMIT_ANON", "3"))
    cutoff = now - 60.0
    if len(_COMPARE_RATE_BUCKETS) > 1000:
        stale_keys = [k for k, v in _COMPARE_RATE_BUCKETS.items() if not v or v[-1] < cutoff]
        for k in stale_keys:
            _COMPARE_RATE_BUCKETS.pop(k, None)
    q = _COMPARE_RATE_BUCKETS[bucket_key]
    while q and q[0] < cutoff:
        q.popleft()
    if len(q) >= limit:
        retry_after = max(1, int(60.0 - (now - q[0])))
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Rate limit de comparação excedido ({limit} req/min). Aguarde {retry_after}s.",
            headers={"Retry-After": str(retry_after)},
        )
    q.append(now)


def _decode_pdf_b64_strict(b64_str: str) -> bytes:
    try:
        raw = base64.b64decode(b64_str, validate=True)
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="pdf_base64 inválido.")
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="PDF excede o limite de 5 MB.")
    if not raw.startswith(b"%PDF"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Arquivo enviado não é um PDF válido (%PDF ausente).")
    return raw


@router.post("/pdf", summary="One-Shot YAML → Smart Hybrid PDF Vetorial A4/Letter (Agent-Native v4)")
async def render_yaml_to_pdf_endpoint(
    payload: CVYamlToPDFRequest,
    request: Request,
    authorization: Optional[str] = Header(None),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    x_license_key: Optional[str] = Header(None, alias="X-License-Key"),
):
    """
    Endpoint público v4 para terceiros e agentes autônomos (MCP / CLI / n8n / cURL).
    Recebe apenas o YAML canônico (JSON Resume v1.0.0) e devolve diretamente um Smart Hybrid PDF
    vetorial Tagged (`PDF/UA-1`, 0 fontes Type3, `/EmbeddedFiles` lossless) com headers de telemetria
    visual e ATS — ou `return_format="json_bundle"` com PNGs por página para auto-crítica multimodal.
    """
    raw_key = extract_auth_key(authorization, x_api_key, x_license_key)
    _check_pdf_rate_limit(request, raw_key)

    try:
        from services.cv_smart_pdf_service import audit_pdf_visual_geometry
        from services.cv_yaml_pdf_renderer import compute_ats_audit_python, render_yaml_to_pdf

        pdf_bytes, meta = await render_yaml_to_pdf(
            yaml_str=payload.yaml_content,
            layout=payload.layout or "jakes_tech",
            theme=payload.theme or "slate_ink",
            view_mode=payload.view_mode or "cv",
            page_format=payload.page_format or "a4",
            custom_width_mm=payload.custom_width_mm,
            custom_height_mm=payload.custom_height_mm,
            auto_fit_single_page=payload.auto_fit_single_page,
            target_pages=payload.target_pages,
            background_pattern=payload.background_pattern,
            design_tokens=payload.design_tokens,
            job_description=payload.job_description,
            embed_source=payload.embed_source,
        )
        safe_filename = _sanitize_pdf_filename(payload.filename, default="curriculo.pdf")

        if (payload.return_format or "pdf").lower() == "json_bundle":
            visual = audit_pdf_visual_geometry(
                pdf_bytes=pdf_bytes,
                target_pages=payload.target_pages if isinstance(payload.target_pages, int) else (1 if payload.auto_fit_single_page else None),
                include_pngs=payload.include_pngs,
            )
            ats = compute_ats_audit_python(payload.yaml_content, payload.job_description)
            return {
                "filename": safe_filename,
                "pdfBase64": base64.b64encode(pdf_bytes).decode("ascii"),
                "pdfBytes": len(pdf_bytes),
                "engine": meta.get("engine"),
                "converged": meta.get("converged"),
                "appliedFontScale": meta.get("applied_font_scale"),
                "excessHeightMm": meta.get("excess_height_mm", 0),
                "smartEmbedded": meta.get("smart_embedded"),
                "renderMs": meta.get("render_ms"),
                "atsAudit": ats,
                "visualAudit": visual,
            }

        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="{safe_filename}"',
                "Content-Type": "application/pdf",
                "X-CV-Render-Engine": str(meta.get("engine", "unknown")),
                "X-CV-ATS-Score": str(meta.get("ats_score", 0)),
                "X-CV-Visual-Score": str(meta.get("visual_score", 100)),
                "X-CV-Type3-Fonts": str(meta.get("type3_fonts", 0)),
                "X-CV-Smart-Embedded": "true" if meta.get("smart_embedded") else "false",
                "X-CV-Fit-Scale": str(meta.get("applied_font_scale", meta.get("fit_scale", 1.0))),
                "X-CV-Page-Count": str(meta.get("page_estimate", 1)),
                "X-CV-Fonts-Loaded": str(meta.get("fonts_loaded", 0)),
                "X-CV-Render-Ms": str(meta.get("render_ms", 0)),
                "Access-Control-Expose-Headers": "Content-Disposition, X-CV-Render-Engine, X-CV-ATS-Score, X-CV-Visual-Score, X-CV-Type3-Fonts, X-CV-Smart-Embedded, X-CV-Fit-Scale, X-CV-Page-Count, X-CV-Fonts-Loaded, X-CV-Render-Ms",
            },
        )
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(ve))
    except TimeoutError as te:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(te), headers={"Retry-After": "5"})
    except Exception as e:
        log.error(f"[CV Router] Falha em POST /api/v1/cv/pdf: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Erro ao gerar PDF a partir do YAML: {str(e)}")


@router.post("/pdf/inspect", summary="Inspeciona Smart PDF (lossless YAML) ou importa PDF externo (Word/Canva)")
async def inspect_pdf_endpoint(
    payload: CVPdfInspectRequest,
    request: Request,
    authorization: Optional[str] = Header(None),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    x_license_key: Optional[str] = Header(None, alias="X-License-Key"),
):
    raw_key = extract_auth_key(authorization, x_api_key, x_license_key)
    _check_pdf_rate_limit(request, raw_key)
    pdf_bytes = _decode_pdf_b64_strict(payload.pdf_base64)
    try:
        from services.cv_smart_pdf_service import inspect_pdf_document
        return inspect_pdf_document(
            pdf_bytes=pdf_bytes,
            job_description=payload.job_description,
            include_pngs=payload.include_pngs,
        )
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(ve))
    except Exception as e:
        log.error(f"[CV Router] Falha em /pdf/inspect: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Erro ao inspecionar PDF: {str(e)}")


@router.post("/pdf/inspect-upload", summary="Upload multipart de arquivo .pdf para extração lossless ou importação")
async def inspect_pdf_upload_endpoint(
    request: Request,
    file: UploadFile = File(...),
    job_description: Optional[str] = Form(default=None),
    include_pngs: bool = Form(default=False),
    authorization: Optional[str] = Header(None),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    x_license_key: Optional[str] = Header(None, alias="X-License-Key"),
):
    raw_key = extract_auth_key(authorization, x_api_key, x_license_key)
    _check_pdf_rate_limit(request, raw_key)
    raw = await file.read(5 * 1024 * 1024 + 1)
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="PDF excede o limite de 5 MB.")
    if not raw.startswith(b"%PDF"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Arquivo enviado não é um PDF válido.")
    try:
        from services.cv_smart_pdf_service import inspect_pdf_document
        return inspect_pdf_document(pdf_bytes=raw, job_description=job_description, include_pngs=include_pngs)
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(ve))
    except Exception as e:
        log.error(f"[CV Router] Falha em /pdf/inspect-upload: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Erro ao inspecionar PDF: {str(e)}")


@router.post("/pdf/audit-visual", summary="PyMuPDF Visual Quality Linter + PNGs por página ('Olhos do Agente')")
async def audit_pdf_visual_endpoint(
    payload: CVPdfVisualAuditRequest,
    request: Request,
    authorization: Optional[str] = Header(None),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    x_license_key: Optional[str] = Header(None, alias="X-License-Key"),
):
    raw_key = extract_auth_key(authorization, x_api_key, x_license_key)
    _check_pdf_rate_limit(request, raw_key)
    pdf_bytes = _decode_pdf_b64_strict(payload.pdf_base64)
    try:
        from services.cv_smart_pdf_service import audit_pdf_visual_geometry
        return audit_pdf_visual_geometry(
            pdf_bytes=pdf_bytes,
            expected_name=payload.expected_name,
            target_pages=payload.target_pages,
            include_pngs=payload.include_pngs,
            dpi=payload.dpi,
        )
    except Exception as e:
        log.error(f"[CV Router] Falha em /pdf/audit-visual: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Erro na auditoria visual do PDF: {str(e)}")


@router.post("/patch", summary="Edição cirúrgica semântica em YAML ou Smart PDF (+ recompilação opcional)")
async def patch_cv_endpoint(
    payload: CVSemanticPatchRequest,
    request: Request,
    authorization: Optional[str] = Header(None),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    x_license_key: Optional[str] = Header(None, alias="X-License-Key"),
):
    from services.cv_patch_service import apply_semantic_patches
    from services.cv_smart_pdf_service import inspect_pdf_document

    base_yaml = payload.yaml_content
    base_design: Dict[str, Any] = dict(payload.design_tokens or {})

    if not base_yaml and payload.pdf_base64:
        pdf_bytes = _decode_pdf_b64_strict(payload.pdf_base64)
        inspected = inspect_pdf_document(pdf_bytes)
        base_yaml = inspected.get("yaml")
        base_design = {**(inspected.get("design") or {}), **base_design}

    if not base_yaml:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Informe 'yaml' ou 'pdf_base64' para aplicar o patch.")

    try:
        result = apply_semantic_patches(
            yaml_str=base_yaml,
            operations=payload.ops,
            current_design=base_design,
            job_description=payload.job_description,
            master_vault_yaml=payload.master_vault_yaml,
            strict_fact_gate=payload.strict_fact_gate,
        )

        if payload.return_pdf:
            raw_key = extract_auth_key(authorization, x_api_key, x_license_key)
            _check_pdf_rate_limit(request, raw_key)
            from services.cv_yaml_pdf_renderer import render_yaml_to_pdf

            target_layout = payload.layout or result["updatedDesign"].get("layout") or "jakes_tech"
            target_theme = payload.theme or result["updatedDesign"].get("theme") or "slate_ink"
            pdf_bytes, meta = await render_yaml_to_pdf(
                yaml_str=result["updatedYaml"],
                layout=target_layout,
                theme=target_theme,
                page_format=payload.page_format or result["updatedDesign"].get("page_format") or "a4",
                design_tokens=result["updatedDesign"],
                job_description=payload.job_description,
                embed_source=True,
            )
            result["pdfBase64"] = base64.b64encode(pdf_bytes).decode("ascii")
            result["pdfBytes"] = len(pdf_bytes)
            result["visualAudit"] = meta.get("visual_audit")
        return result
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(ve))
    except HTTPException:
        raise
    except Exception as e:
        log.error(f"[CV Router] Falha em POST /api/v1/cv/patch: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Erro ao aplicar patch semântico: {str(e)}")


@router.post("/pdf/compare", summary="Contact Sheet A/B (até 4 presets globais + placar Visual & ATS)")
async def compare_cv_presets_endpoint(
    payload: CVPdfCompareRequest,
    request: Request,
    authorization: Optional[str] = Header(None),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
    x_license_key: Optional[str] = Header(None, alias="X-License-Key"),
):
    raw_key = extract_auth_key(authorization, x_api_key, x_license_key)
    _check_compare_rate_limit(request, raw_key)

    presets = (payload.presets or ["jakes_tech", "harvard_classic", "swiss_editorial", "executive_board"])[:4]
    if not presets:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Informe ao menos 1 preset em 'presets'.")

    try:
        from services.cv_smart_pdf_service import compose_contact_sheet_png
        from services.cv_yaml_pdf_renderer import render_yaml_to_pdf

        comparisons: List[Dict[str, Any]] = []
        sheet_inputs = []
        for preset in presets:
            pdf_bytes, meta = await render_yaml_to_pdf(
                yaml_str=payload.yaml_content,
                layout=preset,
                theme=payload.theme or "slate_ink",
                page_format=payload.page_format or "a4",
                auto_fit_single_page=True,
                job_description=payload.job_description,
                embed_source=True,
            )
            stats = {
                "preset": preset,
                "atsScore": meta.get("ats_score", 0),
                "visualQualityScore": meta.get("visual_score", 0),
                "pageCount": meta.get("page_estimate", 1),
                "type3FontCount": meta.get("type3_fonts", 0),
                "minFontPt": meta.get("min_font_pt", 0),
                "minMarginMm": meta.get("min_margin_mm", 0),
                "atsReadingOrderOk": meta.get("ats_reading_order_ok", True),
                "pdfBytes": len(pdf_bytes),
                "renderMs": meta.get("render_ms", 0),
            }
            comparisons.append(stats)
            sheet_inputs.append((preset, pdf_bytes, stats))

        ranked = sorted(
            comparisons,
            key=lambda x: (x["visualQualityScore"], -x["pageCount"], x["atsScore"]),
            reverse=True,
        )
        out: Dict[str, Any] = {
            "recommendedPreset": ranked[0]["preset"],
            "comparisons": comparisons,
            "ranking": [r["preset"] for r in ranked],
        }
        if payload.include_contact_sheet_png:
            png_bytes = compose_contact_sheet_png(sheet_inputs)
            out["contactSheetPngBase64"] = base64.b64encode(png_bytes).decode("ascii")
        return out
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(ve))
    except TimeoutError as te:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(te), headers={"Retry-After": "5"})
    except Exception as e:
        log.error(f"[CV Router] Falha em /pdf/compare: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Erro ao comparar presets: {str(e)}")


@router.post("/ats-audit", summary="Auditoria ATS Determinística (< 5ms, 0 Tokens LLM)")
async def ats_audit_endpoint(payload: CVAtsAuditRequest):
    """
    Audita instantaneamente um currículo YAML contra uma Job Description usando
    fronteira léxica estrita e fórmula Google/IBM X-Y-Z. Zero tokens, zero custo, < 5ms.
    """
    try:
        from services.cv_yaml_pdf_renderer import compute_ats_audit_python
        return compute_ats_audit_python(payload.yaml_content, payload.job_description)
    except ValueError as ve:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(ve))
    except Exception as e:
        log.error(f"[CV Router] Falha em POST /api/v1/cv/ats-audit: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Erro na auditoria ATS: {str(e)}")

