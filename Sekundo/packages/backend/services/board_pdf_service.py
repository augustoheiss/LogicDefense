"""
board_pdf_service.py — Stateless YAML -> Smart Hybrid Notice Board PDF Engine (Sekundo Backend)
================================================================================================
Mirrors `@sekundo/core/doc/templates/assignmentBoardTemplate.ts` and `@heisslab/sekundo-mcp`
using PyMuPDF (`fitz`) + PyYAML (`yaml.safe_load`) so AI Agents can compile, inspect, patch,
restyle (6 editorial templates), and resize (A3 / A4 / A5 / Letter / Legal / Tabloid / Custom)
any Notice Board via HTTP REST without recreating documents from scratch.

Key Features (inspired by HeissLab CV-Maker v4 Smart PDF):
- 100% Stateless, Zero Database, Zero External Network Calls.
- Smart Hybrid PDF (`/EmbeddedFiles` ZUGFeRD pattern): embeds `sekundo-source.sdoc.yaml` and
  `sekundo-board.json` inside every generated PDF (< 256 KB guard).
- Optional native AcroForm interactive fields (`editable=True`).
- Deterministic PyMuPDF Visual Geometry Audit (0 Type3 fonts, real page dimensions, fill ratio,
  optional base64 PNG page previews for vision-enabled agents).
"""

from __future__ import annotations

import base64
import json
import math
import re
import time
from typing import Any, Dict, List, Optional, Tuple

import fitz  # PyMuPDF
import yaml

PT_PER_MM = 72.0 / 25.4
MAX_EMBEDDED_BYTES = 256 * 1024
SEKUNDO_SDOC_ATTACHMENT = "sekundo-source.sdoc.yaml"
SEKUNDO_MANIFEST_ATTACHMENT = "sekundo-board.json"
HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")

BOARD_PAGE_FORMATS: Dict[str, Dict[str, Any]] = {
    "a4": {"id": "a4", "name": "A4", "label": "A4 (210 x 297 mm)", "widthMm": 210.0, "heightMm": 297.0},
    "a3": {"id": "a3", "name": "A3", "label": "A3 (297 x 420 mm)", "widthMm": 297.0, "heightMm": 420.0},
    "a5": {"id": "a5", "name": "A5", "label": "A5 (148 x 210 mm)", "widthMm": 148.0, "heightMm": 210.0},
    "letter": {"id": "letter", "name": "Letter", "label": "US Letter (215.9 x 279.4 mm)", "widthMm": 215.9, "heightMm": 279.4},
    "legal": {"id": "legal", "name": "Legal", "label": "US Legal (215.9 x 355.6 mm)", "widthMm": 215.9, "heightMm": 355.6},
    "tabloid": {"id": "tabloid", "name": "Tabloid", "label": "Tabloid (279.4 x 431.8 mm)", "widthMm": 279.4, "heightMm": 431.8},
    "executive": {"id": "executive", "name": "Executive", "label": "Executive (184.15 x 266.7 mm)", "widthMm": 184.15, "heightMm": 266.7},
}

BOARD_TEMPLATES: Dict[str, Dict[str, Any]] = {
    "editorial_slate": {
        "id": "editorial_slate",
        "name": "Editorial Executivo",
        "tagline": "Arquitetura limpa para murais A4 & Carta",
        "idealFormats": ["a4", "letter", "a3"],
        "fontBoost": 1.0,
        "pageBg": "#FFFFFF",
        "outerFrame": None,
        "headerStyle": "pillar",
        "headerBg": "#F1F5F9",
        "headerStroke": "#CBD5E1",
        "accent": "#1D4ED8",
        "accentSecondary": "#0F172A",
        "titleColor": "#0F172A",
        "subtitleColor": "#334155",
        "periodBg": "#EFF6FF",
        "periodBorder": "#BFDBFE",
        "periodColor": "#1D4ED8",
        "tableHeaderBg": "#0F172A",
        "tableHeaderText": "#F8FAFC",
        "tableHeaderMetaText": "#CBD5E1",
        "groupBg": "#E2E8F0",
        "groupBorder": "#CBD5E1",
        "groupMarkerColor": "#1D4ED8",
        "groupTextColor": "#0F172A",
        "groupStyle": "left_bar",
        "rowBgEven": "#FFFFFF",
        "rowBgOdd": "#F8FAFC",
        "rowBorder": "#CBD5E1",
        "rowVerticalDivider": "#E2E8F0",
        "partTextColor": "#1E293B",
        "assigneeTextColor": "#0F172A",
        "metaTextColor": "#475569",
        "footerLineColor": "#CBD5E1",
        "footerTextColor": "#475569",
    },
    "swiss_grid": {
        "id": "swiss_grid",
        "name": "Suíço Internacional",
        "tagline": "Tipografia brutalista & grade vermelha (A3 / A4)",
        "idealFormats": ["a3", "a4", "tabloid"],
        "fontBoost": 1.04,
        "pageBg": "#FFFFFF",
        "outerFrame": None,
        "headerStyle": "swiss_rule",
        "headerBg": "#FFFFFF",
        "headerStroke": "#18181B",
        "accent": "#DC2626",
        "accentSecondary": "#09090B",
        "titleColor": "#09090B",
        "subtitleColor": "#52525B",
        "periodBg": "#FEF2F2",
        "periodBorder": "#DC2626",
        "periodColor": "#B91C1C",
        "tableHeaderBg": "#09090B",
        "tableHeaderText": "#FFFFFF",
        "tableHeaderMetaText": "#E4E4E7",
        "groupBg": "#F4F4F5",
        "groupBorder": "#18181B",
        "groupMarkerColor": "#DC2626",
        "groupTextColor": "#09090B",
        "groupStyle": "swiss_square",
        "rowBgEven": "#FFFFFF",
        "rowBgOdd": "#FFFFFF",
        "rowBorder": "#D4D4D8",
        "rowVerticalDivider": None,
        "partTextColor": "#18181B",
        "assigneeTextColor": "#09090B",
        "metaTextColor": "#52525B",
        "footerLineColor": "#18181B",
        "footerTextColor": "#52525B",
    },
    "imperial_gold": {
        "id": "imperial_gold",
        "name": "Cerimonial Marinho & Ouro",
        "tagline": "Moldura dupla em papel marfim para auditórios",
        "idealFormats": ["a4", "a3", "letter"],
        "fontBoost": 1.0,
        "pageBg": "#FDFBF7",
        "outerFrame": {"color": "#B4832C", "widthMm": 0.55, "innerColor": "#D6C7A9", "innerInsetMm": 1.3},
        "headerStyle": "imperial_crest",
        "headerBg": "#0B1F3A",
        "headerStroke": "#B4832C",
        "accent": "#B4832C",
        "accentSecondary": "#D4A34A",
        "titleColor": "#FFFFFF",
        "subtitleColor": "#E5D3B3",
        "periodBg": "#132C50",
        "periodBorder": "#D4A34A",
        "periodColor": "#F3D078",
        "tableHeaderBg": "#1C2E4A",
        "tableHeaderText": "#FDFBF7",
        "tableHeaderMetaText": "#E5D3B3",
        "groupBg": "#F3EBDC",
        "groupBorder": "#D6C7A9",
        "groupMarkerColor": "#B4832C",
        "groupTextColor": "#0B1F3A",
        "groupStyle": "champagne_rule",
        "rowBgEven": "#FDFBF7",
        "rowBgOdd": "#F8F4EC",
        "rowBorder": "#E4DAC4",
        "rowVerticalDivider": "#E4DAC4",
        "partTextColor": "#1C2536",
        "assigneeTextColor": "#0B1F3A",
        "metaTextColor": "#5C5342",
        "footerLineColor": "#B4832C",
        "footerTextColor": "#5C5342",
    },
    "botanical_sage": {
        "id": "botanical_sage",
        "name": "Botânico Sálvia & Linho",
        "tagline": "Harmonia natural para quadros de madeira/cortiça",
        "idealFormats": ["a4", "a5", "letter"],
        "fontBoost": 1.0,
        "pageBg": "#F7FAF8",
        "outerFrame": None,
        "headerStyle": "botanical_split",
        "headerBg": "#14362B",
        "headerStroke": "#1F7A5C",
        "accent": "#1F7A5C",
        "accentSecondary": "#14362B",
        "titleColor": "#F8FAFC",
        "subtitleColor": "#B7DFC9",
        "periodBg": "#E2EFE8",
        "periodBorder": "#1F7A5C",
        "periodColor": "#14362B",
        "tableHeaderBg": "#1D4D3E",
        "tableHeaderText": "#F8FAFC",
        "tableHeaderMetaText": "#CFE7DB",
        "groupBg": "#E4EFE9",
        "groupBorder": "#B7D4C5",
        "groupMarkerColor": "#1F7A5C",
        "groupTextColor": "#14362B",
        "groupStyle": "sage_pill",
        "rowBgEven": "#FFFFFF",
        "rowBgOdd": "#F2F7F4",
        "rowBorder": "#C7DCD1",
        "rowVerticalDivider": "#D7E7DF",
        "partTextColor": "#1C2B25",
        "assigneeTextColor": "#0F2A21",
        "metaTextColor": "#486357",
        "footerLineColor": "#1F7A5C",
        "footerTextColor": "#486357",
    },
    "blueprint_cad": {
        "id": "blueprint_cad",
        "name": "Blueprint Técnico CAD",
        "tagline": "Prancha de engenharia com marcas de corte (A3 / Paisagem)",
        "idealFormats": ["a3", "tabloid", "a4"],
        "fontBoost": 0.98,
        "pageBg": "#F4F8FC",
        "outerFrame": {"color": "#0284C7", "widthMm": 0.45, "cornerTicksColor": "#0A2540"},
        "headerStyle": "cad_cartouche",
        "headerBg": "#FFFFFF",
        "headerStroke": "#0A2540",
        "accent": "#0284C7",
        "accentSecondary": "#0A2540",
        "titleColor": "#0A2540",
        "subtitleColor": "#334155",
        "periodBg": "#E0F2FE",
        "periodBorder": "#0284C7",
        "periodColor": "#0369A1",
        "tableHeaderBg": "#0A2540",
        "tableHeaderText": "#F0F9FF",
        "tableHeaderMetaText": "#BAE6FD",
        "groupBg": "#DBEAFE",
        "groupBorder": "#93C5FD",
        "groupMarkerColor": "#0284C7",
        "groupTextColor": "#0A2540",
        "groupStyle": "cad_tag",
        "rowBgEven": "#FFFFFF",
        "rowBgOdd": "#F0F7FF",
        "rowBorder": "#BAE6FD",
        "rowVerticalDivider": "#BAE6FD",
        "partTextColor": "#0C1E33",
        "assigneeTextColor": "#0A2540",
        "metaTextColor": "#0369A1",
        "footerLineColor": "#0284C7",
        "footerTextColor": "#0C4A6E",
    },
    "high_contrast_mural": {
        "id": "high_contrast_mural",
        "name": "Alto Contraste Mural",
        "tagline": "Leitura a 2–3 metros & impressão laser P&B (A3 / A5)",
        "idealFormats": ["a3", "a4", "a5"],
        "fontBoost": 1.16,
        "pageBg": "#FFFFFF",
        "outerFrame": {"color": "#000000", "widthMm": 0.75},
        "headerStyle": "mural_bold",
        "headerBg": "#000000",
        "headerStroke": "#000000",
        "accent": "#D97706",
        "accentSecondary": "#000000",
        "titleColor": "#FFFFFF",
        "subtitleColor": "#E5E7EB",
        "periodBg": "#18181B",
        "periodBorder": "#F59E0B",
        "periodColor": "#FDE68A",
        "tableHeaderBg": "#111827",
        "tableHeaderText": "#FFFFFF",
        "tableHeaderMetaText": "#FDE68A",
        "groupBg": "#E5E7EB",
        "groupBorder": "#000000",
        "groupMarkerColor": "#000000",
        "groupTextColor": "#000000",
        "groupStyle": "heavy_anchor",
        "rowBgEven": "#FFFFFF",
        "rowBgOdd": "#F3F4F6",
        "rowBorder": "#6B7280",
        "rowVerticalDivider": "#9CA3AF",
        "partTextColor": "#111827",
        "assigneeTextColor": "#000000",
        "metaTextColor": "#374151",
        "footerLineColor": "#000000",
        "footerTextColor": "#111827",
    },
}

DEFAULT_DEMO_ASSIGNMENTS: List[Dict[str, Any]] = [
    {"id": "item_1", "sectionLabel": "BLOCO 1 — ABERTURA E FUNDAMENTOS", "partTitle": "1. Coordenação da Sessão", "assignee": "Participante 12", "date": "09/10/2026", "room": "Auditório Principal"},
    {"id": "item_2", "sectionLabel": "BLOCO 1 — ABERTURA E FUNDAMENTOS", "partTitle": "2. Diretrizes e Fundamentos do Ciclo (10m)", "assignee": "Participante 01", "date": "09/10/2026", "room": "Auditório Principal"},
    {"id": "item_3", "sectionLabel": "BLOCO 1 — ABERTURA E FUNDAMENTOS", "partTitle": "3. Análise de Indicadores e Metas (10m)", "assignee": "Participante 07", "date": "09/10/2026", "room": "Auditório Principal"},
    {"id": "item_4", "sectionLabel": "BLOCO 2 — PRÁTICA E COMUNICAÇÃO", "partTitle": "4. Simulação de Atendimento Inicial (3m)", "assignee": "Participante 13", "assistant": "Participante 05", "date": "09/10/2026", "room": "Auditório Principal"},
    {"id": "item_5", "sectionLabel": "BLOCO 2 — PRÁTICA E COMUNICAÇÃO", "partTitle": "5. Prática de Acompanhamento Operacional (4m)", "assignee": "Participante 08", "assistant": "Participante 02", "date": "09/10/2026", "room": "Auditório Principal"},
    {"id": "item_6", "sectionLabel": "BLOCO 2 — PRÁTICA E COMUNICAÇÃO", "partTitle": "6. Apresentação de Caso Prático (5m)", "assignee": "Participante 16", "date": "09/10/2026", "room": "Auditório Principal"},
    {"id": "item_7", "sectionLabel": "BLOCO 3 — APLICAÇÃO E SÍNTESE", "partTitle": "7. Análise Operacional da Unidade (15m)", "assignee": "Participante 03", "date": "09/10/2026", "room": "Auditório Principal"},
    {"id": "item_8", "sectionLabel": "BLOCO 3 — APLICAÇÃO E SÍNTESE", "partTitle": "8. Revisão de Procedimentos em Equipe (30m)", "assignee": "Participante 12", "assistant": "Participante 09", "date": "09/10/2026", "room": "Auditório Principal"},
]


def _mm_to_pt(mm: float) -> float:
    return round(mm * PT_PER_MM, 3)


def _round2(val: float) -> float:
    return round(float(val), 2)


def _hex_to_rgb01(hex_str: Optional[str]) -> Tuple[float, float, float]:
    s = (hex_str or "#0F172A").strip().lstrip("#")
    if len(s) == 6:
        try:
            return (int(s[0:2], 16) / 255.0, int(s[2:4], 16) / 255.0, int(s[4:6], 16) / 255.0)
        except ValueError:
            pass
    return (0.06, 0.09, 0.16)


def _yaml_safe(value: Any) -> str:
    return str(value or "").replace("\r", " ").replace("\n", " ").replace("\\", "\\\\").replace('"', '\\"').strip()


def _sanitize_text(text: Any) -> str:
    s = str(text or "")
    s = s.replace("\u2018", "'").replace("\u2019", "'").replace("\u201c", '"').replace("\u201d", '"')
    s = s.replace("\u2013", "-").replace("\u2014", "-").replace("\u2022", "-").replace("\u00b7", " - ")
    s = re.sub(r"[\r\n]+", " ", s)
    return "".join(ch for ch in s if (32 <= ord(ch) <= 126) or (160 <= ord(ch) <= 255)).strip()


def resolve_board_dimensions(
    page_format: str = "a4",
    orientation: str = "portrait",
    width_mm: Optional[float] = None,
    height_mm: Optional[float] = None,
) -> Tuple[str, str, float, float]:
    fmt = (page_format or "a4").strip().lower()
    if fmt == "custom" and width_mm and height_mm and width_mm > 0 and height_mm > 0:
        # CRIT-01: Cap custom sheet dimensions to 600x900 mm to block oversized raster pixmap OOM
        base_w = max(50.0, min(600.0, float(width_mm)))
        base_h = max(50.0, min(900.0, float(height_mm)))
        res_fmt = "custom"
    elif fmt in BOARD_PAGE_FORMATS:
        base_w = float(BOARD_PAGE_FORMATS[fmt]["widthMm"])
        base_h = float(BOARD_PAGE_FORMATS[fmt]["heightMm"])
        res_fmt = fmt
    else:
        base_w, base_h, res_fmt = 210.0, 297.0, "a4"
    ori = "landscape" if orientation == "landscape" else "portrait"
    pw = max(base_w, base_h) if ori == "landscape" else min(base_w, base_h)
    ph = min(base_w, base_h) if ori == "landscape" else max(base_w, base_h)
    return res_fmt, ori, pw, ph


def inspect_board_sdoc_yaml(sdoc_yaml: str) -> Dict[str, Any]:
    src = str(sdoc_yaml or "")
    ori_m = re.search(r"^\s*orientation:\s*(portrait|landscape)\s*$", src, re.M)
    fmt_m = re.search(r"^\s*format:\s*(a4|a3|a5|letter|legal|tabloid|executive|custom)\s*$", src, re.M)
    field_re = re.compile(
        r'^\s*-\s*\{\s*id:\s*([A-Za-z0-9_]+)\s*,.*?defaultValue:\s*"((?:[^"\\]|\\.)*)"\s*\}\s*$',
        re.M,
    )
    fmap: Dict[str, str] = {}
    for m in field_re.finditer(src):
        fmap[m.group(1)] = m.group(2).replace('\\"', '"').replace("\\\\", "\\")

    meta: Dict[str, Any] = {}
    meta_m = re.search(r"^#\s*sekundo-board-meta:\s*([A-Za-z0-9+/=]+)\s*$", src, re.M)
    if meta_m:
        try:
            decoded = base64.b64decode(meta_m.group(1)).decode("utf-8")
            parsed = json.loads(decoded)
            if isinstance(parsed, dict):
                meta = parsed
        except Exception:
            pass

    slot_nums = sorted({int(sm.group(1)) for k in fmap for sm in [re.match(r"^slot_(\d+)_(part|assignee|meta)$", k)] if sm})
    meta_rows = meta.get("rows") if isinstance(meta.get("rows"), list) else []
    assignments: List[Dict[str, Any]] = []
    for idx, num in enumerate(slot_nums):
        raw_who = fmap.get(f"slot_{num}_assignee", "")
        parts_who = [s.strip() for s in raw_who.split("/") if s.strip()]
        assignee = parts_who[0] if parts_who else (raw_who or "A designar")
        assistant = " / ".join(parts_who[1:]) if len(parts_who) > 1 else None
        raw_meta = fmap.get(f"slot_{num}_meta", "")
        m_parts = [s.strip() for s in raw_meta.split("·") if s.strip()]
        saved = meta_rows[num - 1] if num - 1 < len(meta_rows) else (meta_rows[idx] if idx < len(meta_rows) else {})
        assignments.append(
            {
                "index": num,
                "id": saved.get("id") or f"item_{num}",
                "sessionLabel": saved.get("sessionLabel"),
                "sectionLabel": saved.get("sectionLabel"),
                "partTitle": fmap.get(f"slot_{num}_part") or f"Designação {num}",
                "assignee": assignee,
                "assistant": assistant,
                "date": m_parts[0] if len(m_parts) > 0 else saved.get("date", ""),
                "room": m_parts[1] if len(m_parts) > 1 else saved.get("room", "Auditório Principal"),
            }
        )

    return {
        "title": fmap.get("board_title", "QUADRO DE DESIGNACOES"),
        "subtitle": fmap.get("board_subtitle", ""),
        "periodLabel": fmap.get("board_period", ""),
        "footerNote": fmap.get("board_footer", ""),
        "template": meta.get("template") if meta.get("template") in BOARD_TEMPLATES else "editorial_slate",
        "pageFormat": meta.get("pageFormat") or (fmt_m.group(1) if fmt_m else "a4"),
        "widthMm": meta.get("widthMm"),
        "heightMm": meta.get("heightMm"),
        "orientation": ori_m.group(1) if ori_m else "portrait",
        "columns": meta.get("columns", "auto"),
        "accentColor": meta.get("accentColor"),
        "fontScale": meta.get("fontScale", 1.0),
        "fieldCount": len(fmap),
        "assignments": assignments,
        "sourceKind": "sdoc_yaml",
        "sdocYaml": src,
    }


_YAML_ANCHOR_RE = re.compile(r"(?:^|[\s,\[\{:])&[A-Za-z0-9_-]+", re.M)
_YAML_ALIAS_RE = re.compile(r"(?:^|[\s,\[\{:])\*[A-Za-z0-9_-]+", re.M)
_YAML_MERGE_ALIAS_RE = re.compile(r"<<\s*:\s*\*")


def _reject_yaml_alias_bombs(yaml_str: str) -> None:
    """Block YAML anchor/alias bombs (Billion Laughs) prior to `yaml.safe_load`."""
    if _YAML_MERGE_ALIAS_RE.search(yaml_str) or (
        _YAML_ANCHOR_RE.search(yaml_str) and _YAML_ALIAS_RE.search(yaml_str)
    ):
        raise ValueError("YAML aliases/anchors não são permitidos em especificações de quadro.")


def parse_board_yaml_input(yaml_str: str) -> Dict[str, Any]:
    """
    Accepts EITHER a canonical Sekundo `.sdoc.yaml` OR a simple human/agent YAML spec:
      title: QUADRO DA SEMANA
      template: imperial_gold
      pageFormat: a3
      assignments:
        - partTitle: 1. Abertura
          assignee: Participante 01
    """
    if not yaml_str or not isinstance(yaml_str, str) or len(yaml_str.strip()) < 5:
        raise ValueError("Conteúdo YAML vazio ou inválido.")
    if len(yaml_str) > 256_000:
        raise ValueError("Conteúdo YAML excede o limite de 256 KB.")
    _reject_yaml_alias_bombs(yaml_str)
    if re.search(r"^\s*sdoc:\s*1\b", yaml_str, re.M):
        return inspect_board_sdoc_yaml(yaml_str)
    parsed = yaml.safe_load(yaml_str)
    if not isinstance(parsed, dict):
        raise ValueError("O YAML do quadro de anúncios deve ser um mapeamento chave-valor na raiz.")
    return parsed


def normalize_board_state(raw: Dict[str, Any]) -> Dict[str, Any]:
    raw_items = raw.get("assignments")
    if not isinstance(raw_items, list) or len(raw_items) == 0:
        raw_items = DEFAULT_DEMO_ASSIGNMENTS

    assignments: List[Dict[str, Any]] = []
    for idx, it in enumerate(raw_items):
        if not isinstance(it, dict):
            continue
        assignments.append(
            {
                "id": str(it.get("id") or f"item_{idx + 1}").strip(),
                "sessionLabel": str(it["sessionLabel"]).strip() if it.get("sessionLabel") else None,
                "sectionLabel": str(it["sectionLabel"]).strip() if it.get("sectionLabel") else None,
                "partTitle": str(it.get("partTitle") or it.get("part") or it.get("label") or f"Designação {idx + 1}").strip(),
                "assignee": str(it.get("assignee") or it.get("studentName") or it.get("responsible") or "A designar").strip(),
                "assistant": str(it["assistant"]).strip() if it.get("assistant") else None,
                "date": str(it.get("date") or "").strip(),
                "room": str(it.get("room") or "Auditório Principal").strip(),
            }
        )

    dates = list(dict.fromkeys(a["date"] for a in assignments if a.get("date")))
    auto_period = dates[0] if len(dates) == 1 else (f"{dates[0]} a {dates[-1]}" if len(dates) > 1 else "Semana Atual")

    page_fmt, ori, pw, ph = resolve_board_dimensions(
        str(raw.get("pageFormat") or raw.get("page_format") or raw.get("format") or "a4"),
        str(raw.get("orientation") or "portrait"),
        raw.get("widthMm") or raw.get("width_mm"),
        raw.get("heightMm") or raw.get("height_mm"),
    )
    fmt_name = f"{round(pw)}x{round(ph)}mm" if page_fmt == "custom" else BOARD_PAGE_FORMATS[page_fmt]["name"]

    tpl_id = str(raw.get("template") or "editorial_slate")
    if tpl_id not in BOARD_TEMPLATES:
        tpl_id = "editorial_slate"

    raw_cols = raw.get("columns", "auto")
    cols = raw_cols if raw_cols in (1, 2, 3) else "auto"

    accent_raw = raw.get("accentColor") or raw.get("accent_color")
    accent_color = accent_raw.strip() if isinstance(accent_raw, str) and HEX_COLOR_RE.match(accent_raw.strip()) else None

    try:
        font_scale = max(0.75, min(1.35, float(raw.get("fontScale") or raw.get("font_scale") or 1.0)))
    except Exception:
        font_scale = 1.0

    return {
        "title": str(raw.get("title") or "QUADRO DE DESIGNACOES").strip(),
        "subtitle": str(raw.get("subtitle") or f"Unidade Operacional — Folha Unica {fmt_name} para Quadro de Avisos").strip(),
        "periodLabel": str(raw.get("periodLabel") or raw.get("period_label") or raw.get("period") or auto_period).strip(),
        "footerNote": str(raw.get("footerNote") or raw.get("footer_note") or raw.get("footer") or f"Quadro Geral ({len(assignments)} designacoes · {fmt_name}) — Smart PDF Editavel via Sekundo API & MCP").strip(),
        "template": tpl_id,
        "pageFormat": page_fmt,
        "widthMm": pw if page_fmt == "custom" else None,
        "heightMm": ph if page_fmt == "custom" else None,
        "orientation": ori,
        "columns": cols,
        "accentColor": accent_color,
        "fontScale": font_scale,
        "assignments": assignments,
    }


def _split_rows(rows: List[Dict[str, Any]], col_count: int) -> List[List[Dict[str, Any]]]:
    if col_count == 1:
        return [rows]
    total_units = sum(0.78 if r["kind"] == "group" else 1.0 for r in rows)
    slices: List[List[Dict[str, Any]]] = []
    cursor = 0
    for c in range(col_count):
        if c == col_count - 1:
            slices.append(rows[cursor:])
            break
        target = total_units / col_count
        acc = 0.0
        split = cursor
        for i in range(cursor, len(rows)):
            acc += 0.78 if rows[i]["kind"] == "group" else 1.0
            split = i + 1
            if acc >= target:
                break
        if split > cursor + 1 and rows[split - 1]["kind"] == "group":
            split -= 1
        slices.append(rows[cursor:split])
        cursor = split
    return slices


def compute_board_geometry(state: Dict[str, Any]) -> Dict[str, Any]:
    base_tpl = BOARD_TEMPLATES[state["template"]]
    tpl = dict(base_tpl)
    if state.get("accentColor"):
        tpl["accent"] = state["accentColor"]
        tpl["periodBorder"] = state["accentColor"]
        if tpl["id"] != "high_contrast_mural":
            tpl["groupMarkerColor"] = state["accentColor"]

    page_fmt, ori, page_w, page_h = resolve_board_dimensions(
        state["pageFormat"], state["orientation"], state.get("widthMm"), state.get("heightMm")
    )
    is_landscape = page_w > page_h
    sheet_scale = max(0.7, min(1.42, math.sqrt((page_w * page_h) / (210.0 * 297.0))))
    base_margin = _round2(max(5.5, min(14.0, 8.2 * sheet_scale)))
    frame_inset = _round2(max(2.2, 3.2 * sheet_scale)) if tpl.get("outerFrame") else 0.0
    margin = _round2(base_margin + frame_inset)
    usable_w = _round2(page_w - margin * 2)

    header_top_y = margin
    header_h = _round2(max(13.0, min(28.0, (16.5 if is_landscape else 19.0) * sheet_scale)))
    header_gap = _round2(max(2.0, 2.8 * sheet_scale))
    table_header_h = _round2(max(5.2, min(9.2, 6.4 * sheet_scale)))
    footer_h = _round2(max(5.5, min(10.0, 7.2 * sheet_scale)))
    body_top_y = _round2(header_top_y + header_h + header_gap + table_header_h)
    body_bottom_y = _round2(page_h - margin - footer_h - 1.5)
    avail_h = max(35.0, body_bottom_y - body_top_y)

    assignments = state["assignments"]
    unique_sessions = list(dict.fromkeys(a["sessionLabel"] for a in assignments if a.get("sessionLabel")))
    multi_session = len(unique_sessions) > 1
    rows: List[Dict[str, Any]] = []
    last_grp = ""
    for idx, item in enumerate(assignments):
        grp = (item.get("sessionLabel") or "Programação") if multi_session else (item.get("sectionLabel") or "")
        if grp and grp != last_grp:
            last_grp = grp
            rows.append({"kind": "group", "groupTitle": grp})
        rows.append({"kind": "item", "item": item, "itemIndex": idx})

    total_units = sum(0.78 if r["kind"] == "group" else 1.0 for r in rows)
    if state["columns"] in (1, 2, 3):
        col_count = int(state["columns"])
    elif page_w >= 290 and total_units > 48:
        col_count = 3
    elif page_w >= 260:
        col_count = 2 if total_units > 16 else 1
    elif page_w <= 165:
        col_count = 2 if total_units > 22 else 1
    elif is_landscape:
        col_count = 2 if total_units > 16 else 1
    else:
        col_count = 2 if total_units > 26 else 1

    col_gap = 0.0 if col_count == 1 else _round2(max(3.0, (3.5 if col_count == 3 else 4.2) * sheet_scale))
    col_w = _round2((usable_w - col_gap * (col_count - 1)) / col_count)
    col_slices = _split_rows(rows, col_count)

    max_col_units = max(1.0, *(sum(0.78 if r["kind"] == "group" else 1.0 for r in sl) for sl in col_slices))
    min_row_h = _round2(max(3.8, 4.3 * sheet_scale))
    max_row_h = _round2((13.8 if col_count == 1 else (9.4 if col_count == 2 else 7.6)) * sheet_scale)
    row_h = _round2(max(min_row_h, min(max_row_h, avail_h / max_col_units)))
    group_row_h = _round2(max(min_row_h * 0.85, min(max_row_h * 0.72, row_h * 0.74)))

    combined_scale = float(tpl["fontBoost"]) * float(state["fontScale"])
    raw_body_pt = min((10.4 if col_count == 1 else (8.4 if col_count == 2 else 7.2)) * sheet_scale * combined_scale, row_h * 0.96 * combined_scale)
    font_size_pt = round(max(5.2, min(14.5, raw_body_pt)), 1)
    group_font_pt = round(max(5.2, min(13.0, font_size_pt * 0.92)), 1)
    title_size_pt = round(max(8.5, min(20.0, 12.2 * sheet_scale * combined_scale)), 1)
    subtitle_size_pt = round(max(6.0, min(12.5, 7.6 * sheet_scale * float(state["fontScale"]))), 1)
    period_size_pt = round(max(6.8, min(14.0, 8.8 * sheet_scale * combined_scale)), 1)
    th_font_pt = round(max(5.2, min(10.5, 6.6 * sheet_scale * combined_scale)), 1)

    rects: List[Dict[str, Any]] = []
    lines: List[Dict[str, Any]] = []
    texts: List[Dict[str, Any]] = []
    fields: List[Dict[str, Any]] = []

    outer = tpl.get("outerFrame")
    if outer:
        fm = base_margin
        fw = _round2(page_w - fm * 2)
        fh = _round2(page_h - fm * 2)
        rects.append({"id": "board_outer_frame", "x": fm, "y": fm, "w": fw, "h": fh, "fill": "none", "stroke": outer["color"], "strokeWidth": outer["widthMm"]})
        if outer.get("innerColor") and outer.get("innerInsetMm"):
            ins = float(outer["innerInsetMm"])
            rects.append({"id": "board_inner_frame", "x": _round2(fm + ins), "y": _round2(fm + ins), "w": _round2(fw - ins * 2), "h": _round2(fh - ins * 2), "fill": "none", "stroke": outer["innerColor"], "strokeWidth": 0.25})
        if outer.get("cornerTicksColor"):
            tick = _round2(max(3.5, 5.2 * sheet_scale))
            cc = outer["cornerTicksColor"]
            xl, xr, yt, yb = fm, _round2(fm + fw), fm, _round2(fm + fh)
            lines.extend([
                {"id": "cad_tl_h", "x1": xl, "y1": yt, "x2": _round2(xl + tick), "y2": yt, "stroke": cc, "strokeWidth": 0.85},
                {"id": "cad_tl_v", "x1": xl, "y1": yt, "x2": xl, "y2": _round2(yt + tick), "stroke": cc, "strokeWidth": 0.85},
                {"id": "cad_tr_h", "x1": _round2(xr - tick), "y1": yt, "x2": xr, "y2": yt, "stroke": cc, "strokeWidth": 0.85},
                {"id": "cad_tr_v", "x1": xr, "y1": yt, "x2": xr, "y2": _round2(yt + tick), "stroke": cc, "strokeWidth": 0.85},
                {"id": "cad_bl_h", "x1": xl, "y1": yb, "x2": _round2(xl + tick), "y2": yb, "stroke": cc, "strokeWidth": 0.85},
                {"id": "cad_bl_v", "x1": xl, "y1": _round2(yb - tick), "x2": xl, "y2": yb, "stroke": cc, "strokeWidth": 0.85},
                {"id": "cad_br_h", "x1": _round2(xr - tick), "y1": yb, "x2": xr, "y2": yb, "stroke": cc, "strokeWidth": 0.85},
                {"id": "cad_br_v", "x1": xr, "y1": _round2(yb - tick), "x2": xr, "y2": yb, "stroke": cc, "strokeWidth": 0.85},
            ])

    period_w = _round2(max(36.0 * sheet_scale, usable_w * 0.27))
    period_x = _round2(margin + usable_w - period_w)
    hstyle = tpl["headerStyle"]

    if hstyle == "swiss_rule":
        top_band = _round2(max(1.8, 2.5 * sheet_scale))
        rects.append({"id": "swiss_top_bar", "x": margin, "y": header_top_y, "w": usable_w, "h": top_band, "fill": tpl["accent"], "stroke": tpl["accent"], "strokeWidth": 0.1})
        lines.append({"id": "swiss_hdr_bottom", "x1": margin, "y1": _round2(header_top_y + header_h), "x2": _round2(margin + usable_w), "y2": _round2(header_top_y + header_h), "stroke": tpl["accentSecondary"], "strokeWidth": 0.75})
        ppad = _round2(top_band + 1.8)
        pbox_h = _round2(header_h - ppad - 2.0)
        rects.append({"id": "swiss_period_stamp", "x": period_x, "y": _round2(header_top_y + ppad), "w": period_w, "h": pbox_h, "fill": tpl["periodBg"], "stroke": tpl["periodBorder"], "strokeWidth": 0.65})
        fields.extend([
            {"key": "board_title", "value": state["title"], "x": margin, "y": _round2(header_top_y + top_band + 1.6), "w": _round2(usable_w - period_w - 4), "h": _round2(header_h * 0.44), "size": round(title_size_pt * 1.08, 1), "weight": "bold", "align": "left", "color": tpl["titleColor"]},
            {"key": "board_subtitle", "value": state["subtitle"], "x": margin, "y": _round2(header_top_y + top_band + header_h * 0.48), "w": _round2(usable_w - period_w - 4), "h": _round2(header_h * 0.28), "size": subtitle_size_pt, "weight": "normal", "align": "left", "color": tpl["subtitleColor"]},
            {"key": "board_period", "value": state["periodLabel"], "x": _round2(period_x + 2), "y": _round2(header_top_y + ppad + max(0.6, (pbox_h - 6.5 * sheet_scale) / 2)), "w": _round2(period_w - 4), "h": _round2(min(pbox_h - 1, 7.2 * sheet_scale)), "size": period_size_pt, "weight": "bold", "align": "center", "color": tpl["periodColor"]},
        ])
    elif hstyle == "imperial_crest":
        rects.append({"id": "imperial_hdr_bg", "x": margin, "y": header_top_y, "w": usable_w, "h": header_h, "fill": tpl["headerBg"], "stroke": tpl["accent"], "strokeWidth": 0.45})
        lines.extend([
            {"id": "imperial_gold_top", "x1": margin, "y1": _round2(header_top_y + 1.1), "x2": _round2(margin + usable_w), "y2": _round2(header_top_y + 1.1), "stroke": tpl["accentSecondary"], "strokeWidth": 0.45},
            {"id": "imperial_gold_bottom", "x1": margin, "y1": _round2(header_top_y + header_h), "x2": _round2(margin + usable_w), "y2": _round2(header_top_y + header_h), "stroke": tpl["accent"], "strokeWidth": 1.0},
        ])
        bh = _round2(header_h * 0.56)
        by = _round2(header_top_y + (header_h - bh) / 2)
        rects.append({"id": "imperial_period_badge", "x": _round2(period_x - 2.5), "y": by, "w": period_w, "h": bh, "fill": tpl["periodBg"], "stroke": tpl["periodBorder"], "strokeWidth": 0.4})
        fields.extend([
            {"key": "board_title", "value": state["title"], "x": _round2(margin + 4.5), "y": _round2(header_top_y + header_h * 0.17), "w": _round2(usable_w - period_w - 10), "h": _round2(header_h * 0.42), "size": title_size_pt, "weight": "bold", "align": "left", "color": tpl["titleColor"]},
            {"key": "board_subtitle", "value": state["subtitle"], "x": _round2(margin + 4.5), "y": _round2(header_top_y + header_h * 0.6), "w": _round2(usable_w - period_w - 10), "h": _round2(header_h * 0.28), "size": subtitle_size_pt, "weight": "normal", "align": "left", "color": tpl["subtitleColor"]},
            {"key": "board_period", "value": state["periodLabel"], "x": _round2(period_x - 0.5), "y": _round2(by + max(0.6, (bh - 6.2 * sheet_scale) / 2)), "w": _round2(period_w - 4), "h": _round2(min(bh - 1, 6.8 * sheet_scale)), "size": period_size_pt, "weight": "bold", "align": "center", "color": tpl["periodColor"]},
        ])
    elif hstyle == "botanical_split":
        gap = _round2(2.6 * sheet_scale)
        lw = _round2(usable_w - period_w - gap)
        rects.extend([
            {"id": "botanical_left_card", "x": margin, "y": header_top_y, "w": lw, "h": header_h, "fill": tpl["headerBg"], "stroke": tpl["headerBg"], "strokeWidth": 0.2},
            {"id": "botanical_right_plaque", "x": _round2(margin + lw + gap), "y": header_top_y, "w": period_w, "h": header_h, "fill": tpl["periodBg"], "stroke": tpl["periodBorder"], "strokeWidth": 0.45},
            {"id": "botanical_right_accent", "x": _round2(margin + lw + gap), "y": header_top_y, "w": 1.8, "h": header_h, "fill": tpl["accent"], "stroke": tpl["accent"], "strokeWidth": 0.1},
        ])
        texts.append({"id": "botanical_period_kicker", "x": _round2(margin + lw + gap + 3.5), "y": _round2(header_top_y + 2.0 * sheet_scale), "w": _round2(period_w - 5.5), "text": "PERIODO", "size": round(max(5.2, 5.8 * sheet_scale), 1), "weight": "bold", "align": "left", "color": tpl["accent"]})
        fields.extend([
            {"key": "board_title", "value": state["title"], "x": _round2(margin + 4.2), "y": _round2(header_top_y + header_h * 0.15), "w": _round2(lw - 7), "h": _round2(header_h * 0.42), "size": title_size_pt, "weight": "bold", "align": "left", "color": tpl["titleColor"]},
            {"key": "board_subtitle", "value": state["subtitle"], "x": _round2(margin + 4.2), "y": _round2(header_top_y + header_h * 0.59), "w": _round2(lw - 7), "h": _round2(header_h * 0.3), "size": subtitle_size_pt, "weight": "normal", "align": "left", "color": tpl["subtitleColor"]},
            {"key": "board_period", "value": state["periodLabel"], "x": _round2(margin + lw + gap + 3.5), "y": _round2(header_top_y + header_h * 0.44), "w": _round2(period_w - 5.5), "h": _round2(header_h * 0.42), "size": period_size_pt, "weight": "bold", "align": "left", "color": tpl["periodColor"]},
        ])
    elif hstyle == "cad_cartouche":
        lw = _round2(usable_w - period_w)
        top_strip = _round2(3.6 * sheet_scale)
        rects.extend([
            {"id": "cad_hdr_main", "x": margin, "y": header_top_y, "w": lw, "h": header_h, "fill": tpl["headerBg"], "stroke": tpl["headerStroke"], "strokeWidth": 0.45},
            {"id": "cad_hdr_period", "x": _round2(margin + lw), "y": header_top_y, "w": period_w, "h": header_h, "fill": tpl["periodBg"], "stroke": tpl["headerStroke"], "strokeWidth": 0.45},
            {"id": "cad_hdr_top_strip", "x": margin, "y": header_top_y, "w": usable_w, "h": top_strip, "fill": tpl["accentSecondary"], "stroke": tpl["accentSecondary"], "strokeWidth": 0.1},
        ])
        fmt_tag = f"{round(page_w)}x{round(page_h)}mm" if page_fmt == "custom" else BOARD_PAGE_FORMATS[page_fmt]["name"]
        texts.extend([
            {"id": "cad_spec_left", "x": _round2(margin + 2.5), "y": _round2(header_top_y + 1.15 * sheet_scale), "w": _round2(lw - 5), "text": f"SEKUNDO CAD SPEC // FOLHA {fmt_tag.upper()} {'PAISAGEM' if is_landscape else 'RETRATO'}", "size": round(max(4.8, 5.4 * sheet_scale), 1), "weight": "bold", "align": "left", "color": "#BAE6FD"},
            {"id": "cad_spec_right", "x": _round2(margin + lw + 2), "y": _round2(header_top_y + 1.15 * sheet_scale), "w": _round2(period_w - 4), "text": "PERIODO / CICLO", "size": round(max(4.8, 5.4 * sheet_scale), 1), "weight": "bold", "align": "right", "color": "#7DD3FC"},
        ])
        inner_top = _round2(header_top_y + top_strip)
        inner_h = _round2(header_h - top_strip)
        fields.extend([
            {"key": "board_title", "value": state["title"], "x": _round2(margin + 3.2), "y": _round2(inner_top + inner_h * 0.1), "w": _round2(lw - 6), "h": _round2(inner_h * 0.48), "size": title_size_pt, "weight": "bold", "align": "left", "color": tpl["titleColor"]},
            {"key": "board_subtitle", "value": state["subtitle"], "x": _round2(margin + 3.2), "y": _round2(inner_top + inner_h * 0.58), "w": _round2(lw - 6), "h": _round2(inner_h * 0.34), "size": subtitle_size_pt, "weight": "normal", "align": "left", "color": tpl["subtitleColor"]},
            {"key": "board_period", "value": state["periodLabel"], "x": _round2(margin + lw + 2.5), "y": _round2(inner_top + max(0.8, (inner_h - 7 * sheet_scale) / 2)), "w": _round2(period_w - 5), "h": _round2(min(inner_h - 1.5, 7.5 * sheet_scale)), "size": period_size_pt, "weight": "bold", "align": "center", "color": tpl["periodColor"]},
        ])
    elif hstyle == "mural_bold":
        stripe_h = _round2(max(1.8, 2.3 * sheet_scale))
        rects.extend([
            {"id": "mural_hdr_bg", "x": margin, "y": header_top_y, "w": usable_w, "h": _round2(header_h - stripe_h), "fill": tpl["headerBg"], "stroke": tpl["headerBg"], "strokeWidth": 0.2},
            {"id": "mural_hdr_stripe", "x": margin, "y": _round2(header_top_y + header_h - stripe_h), "w": usable_w, "h": stripe_h, "fill": tpl["accent"], "stroke": tpl["accent"], "strokeWidth": 0.1},
        ])
        bh = _round2((header_h - stripe_h) * 0.62)
        by = _round2(header_top_y + (header_h - stripe_h - bh) / 2)
        rects.append({"id": "mural_period_box", "x": _round2(period_x - 2), "y": by, "w": period_w, "h": bh, "fill": tpl["periodBg"], "stroke": tpl["periodBorder"], "strokeWidth": 0.6})
        fields.extend([
            {"key": "board_title", "value": state["title"], "x": _round2(margin + 4), "y": _round2(header_top_y + (header_h - stripe_h) * 0.12), "w": _round2(usable_w - period_w - 8), "h": _round2((header_h - stripe_h) * 0.48), "size": title_size_pt, "weight": "bold", "align": "left", "color": tpl["titleColor"]},
            {"key": "board_subtitle", "value": state["subtitle"], "x": _round2(margin + 4), "y": _round2(header_top_y + (header_h - stripe_h) * 0.62), "w": _round2(usable_w - period_w - 8), "h": _round2((header_h - stripe_h) * 0.3), "size": subtitle_size_pt, "weight": "normal", "align": "left", "color": tpl["subtitleColor"]},
            {"key": "board_period", "value": state["periodLabel"], "x": period_x, "y": _round2(by + max(0.6, (bh - 7 * sheet_scale) / 2)), "w": _round2(period_w - 4), "h": _round2(min(bh - 1, 7.5 * sheet_scale)), "size": period_size_pt, "weight": "bold", "align": "center", "color": tpl["periodColor"]},
        ])
    else:
        rects.extend([
            {"id": "board_hdr_bg", "x": margin, "y": header_top_y, "w": usable_w, "h": header_h, "fill": tpl["headerBg"], "stroke": tpl["headerStroke"], "strokeWidth": 0.35},
            {"id": "board_hdr_left_bar", "x": margin, "y": header_top_y, "w": _round2(max(2.0, 2.4 * sheet_scale)), "h": header_h, "fill": tpl["accentSecondary"], "stroke": tpl["accentSecondary"], "strokeWidth": 0.1},
        ])
        lines.append({"id": "board_hdr_accent", "x1": margin, "y1": _round2(header_top_y + header_h), "x2": _round2(margin + usable_w), "y2": _round2(header_top_y + header_h), "stroke": tpl["accent"], "strokeWidth": 0.9})
        bh = _round2(header_h * 0.54)
        by = _round2(header_top_y + (header_h - bh) / 2)
        rects.append({"id": "board_period_pill", "x": _round2(period_x - 2.2), "y": by, "w": period_w, "h": bh, "fill": tpl["periodBg"], "stroke": tpl["periodBorder"], "strokeWidth": 0.35})
        fields.extend([
            {"key": "board_title", "value": state["title"], "x": _round2(margin + 4.8 * sheet_scale), "y": _round2(header_top_y + header_h * 0.14), "w": _round2(usable_w - period_w - 9 * sheet_scale), "h": _round2(header_h * 0.42), "size": title_size_pt, "weight": "bold", "align": "left", "color": tpl["titleColor"]},
            {"key": "board_subtitle", "value": state["subtitle"], "x": _round2(margin + 4.8 * sheet_scale), "y": _round2(header_top_y + header_h * 0.58), "w": _round2(usable_w - period_w - 9 * sheet_scale), "h": _round2(header_h * 0.3), "size": subtitle_size_pt, "weight": "normal", "align": "left", "color": tpl["subtitleColor"]},
            {"key": "board_period", "value": state["periodLabel"], "x": _round2(period_x - 0.5), "y": _round2(by + max(0.5, (bh - 6.2 * sheet_scale) / 2)), "w": _round2(period_w - 3.4), "h": _round2(min(bh - 1, 6.8 * sheet_scale)), "size": period_size_pt, "weight": "bold", "align": "center", "color": tpl["periodColor"]},
        ])

    show_room = col_count == 1 or (col_count == 2 and col_w >= 180)
    part_ratio = 0.43 if show_room else 0.52
    who_ratio = 0.33 if show_room else 0.48
    room_ratio = 0.24 if show_room else 0.0

    rendered_items = 0
    omitted_items = 0

    for col_idx in range(col_count):
        col_x = _round2(margin + col_idx * (col_w + col_gap))
        th_y = _round2(header_top_y + header_h + header_gap)
        part_w = _round2(col_w * part_ratio)
        who_w = _round2(col_w * who_ratio)
        room_w = _round2(col_w * room_ratio)

        rects.append({"id": f"tbl_hdr_bg_c{col_idx}", "x": col_x, "y": th_y, "w": col_w, "h": table_header_h, "fill": tpl["tableHeaderBg"], "stroke": tpl["tableHeaderBg"], "strokeWidth": 0.2})
        if hstyle == "cad_cartouche":
            lines.append({"id": f"tbl_hdr_cad_line_c{col_idx}", "x1": col_x, "y1": _round2(th_y + table_header_h), "x2": _round2(col_x + col_w), "y2": _round2(th_y + table_header_h), "stroke": tpl["accent"], "strokeWidth": 0.6})
        th_ty = _round2(th_y + max(0.8, (table_header_h - (th_font_pt * 0.9) / PT_PER_MM) / 2))
        texts.extend([
            {"id": f"tbl_hdr_part_c{col_idx}", "x": _round2(col_x + 1.8), "y": th_ty, "w": _round2(part_w - 2.5), "text": "DESIGNACAO / ATIVIDADE", "size": th_font_pt, "weight": "bold", "align": "left", "color": tpl["tableHeaderText"]},
            {"id": f"tbl_hdr_who_c{col_idx}", "x": _round2(col_x + part_w + 1.5), "y": th_ty, "w": _round2(who_w - 2.5), "text": "RESPONSAVEL / APOIO", "size": th_font_pt, "weight": "bold", "align": "left", "color": tpl["tableHeaderText"]},
        ])
        if show_room:
            texts.append({"id": f"tbl_hdr_room_c{col_idx}", "x": _round2(col_x + part_w + who_w + 1.5), "y": th_ty, "w": _round2(room_w - 2.5), "text": "DATA / AMBIENTE", "size": th_font_pt, "weight": "bold", "align": "right", "color": tpl["tableHeaderMetaText"]})

        cur_y = body_top_y
        zebra = 0
        for r_idx, row in enumerate(col_slices[col_idx]):
            h = group_row_h if row["kind"] == "group" else row_h
            if cur_y + h > body_bottom_y + 0.5:
                if row["kind"] == "item":
                    omitted_items += 1
                continue
            if row["kind"] == "group":
                gy = _round2(cur_y)
                mc = tpl["groupMarkerColor"]
                gstyle = tpl["groupStyle"]
                rects.append({"id": f"grp_bg_c{col_idx}_r{r_idx}", "x": col_x, "y": gy, "w": col_w, "h": group_row_h, "fill": tpl["groupBg"], "stroke": tpl["groupBorder"], "strokeWidth": 0.35 if gstyle in ("swiss_square", "heavy_anchor") else 0.2})
                inset = 3.2
                if gstyle == "swiss_square":
                    sq = _round2(min(group_row_h - 1.6, 2.8 * sheet_scale))
                    rects.append({"id": f"grp_sq_c{col_idx}_r{r_idx}", "x": _round2(col_x + 1.8), "y": _round2(gy + (group_row_h - sq) / 2), "w": sq, "h": sq, "fill": mc, "stroke": mc, "strokeWidth": 0.1})
                    inset = _round2(3.2 + sq)
                elif gstyle == "champagne_rule":
                    rects.append({"id": f"grp_bar_c{col_idx}_r{r_idx}", "x": col_x, "y": gy, "w": 2.2, "h": group_row_h, "fill": mc, "stroke": mc, "strokeWidth": 0.1})
                    lines.append({"id": f"grp_gold_line_c{col_idx}_r{r_idx}", "x1": col_x, "y1": _round2(gy + group_row_h), "x2": _round2(col_x + col_w), "y2": _round2(gy + group_row_h), "stroke": mc, "strokeWidth": 0.4})
                    inset = 3.8
                elif gstyle == "heavy_anchor":
                    rects.append({"id": f"grp_bar_c{col_idx}_r{r_idx}", "x": col_x, "y": gy, "w": 3.0, "h": group_row_h, "fill": mc, "stroke": mc, "strokeWidth": 0.1})
                    lines.append({"id": f"grp_btm_c{col_idx}_r{r_idx}", "x1": col_x, "y1": _round2(gy + group_row_h), "x2": _round2(col_x + col_w), "y2": _round2(gy + group_row_h), "stroke": "#000000", "strokeWidth": 0.55})
                    inset = 4.5
                else:
                    rects.append({"id": f"grp_bar_c{col_idx}_r{r_idx}", "x": col_x, "y": gy, "w": 2.4 if gstyle == "cad_tag" else 1.8, "h": group_row_h, "fill": mc, "stroke": mc, "strokeWidth": 0.1})
                    inset = 3.4
                texts.append({"id": f"grp_txt_c{col_idx}_r{r_idx}", "x": _round2(col_x + inset), "y": _round2(gy + max(0.5, (group_row_h - group_font_pt * 0.36) / 2)), "w": _round2(col_w - inset - 1.5), "text": row["groupTitle"], "size": group_font_pt, "weight": "bold", "align": "left", "color": tpl["groupTextColor"]})
                zebra = 0
            else:
                it = row["item"]
                seq = row["itemIndex"] + 1
                ry = _round2(cur_y)
                rfill = tpl["rowBgEven"] if zebra % 2 == 0 else tpl["rowBgOdd"]
                zebra += 1
                rendered_items += 1
                if tpl["rowVerticalDivider"] is None:
                    if rfill != tpl["pageBg"]:
                        rects.append({"id": f"row_bg_{seq}", "x": col_x, "y": ry, "w": col_w, "h": row_h, "fill": rfill, "stroke": "none", "strokeWidth": 0})
                    lines.append({"id": f"row_rule_{seq}", "x1": col_x, "y1": _round2(ry + row_h), "x2": _round2(col_x + col_w), "y2": _round2(ry + row_h), "stroke": tpl["rowBorder"], "strokeWidth": 0.25})
                else:
                    rects.append({"id": f"row_bg_{seq}", "x": col_x, "y": ry, "w": col_w, "h": row_h, "fill": rfill, "stroke": tpl["rowBorder"], "strokeWidth": 0.35 if tpl["id"] == "high_contrast_mural" else 0.2})
                    lines.append({"id": f"row_div1_{seq}", "x1": _round2(col_x + part_w), "y1": ry, "x2": _round2(col_x + part_w), "y2": _round2(ry + row_h), "stroke": tpl["rowVerticalDivider"], "strokeWidth": 0.22})
                    if show_room:
                        lines.append({"id": f"row_div2_{seq}", "x1": _round2(col_x + part_w + who_w), "y1": ry, "x2": _round2(col_x + part_w + who_w), "y2": _round2(ry + row_h), "stroke": tpl["rowVerticalDivider"], "strokeWidth": 0.22})
                who_txt = f"{it['assignee']} / {it['assistant']}" if it.get("assistant") else it["assignee"]
                fields.extend([
                    {"key": f"slot_{seq}_part", "value": it["partTitle"], "x": _round2(col_x + 1.4), "y": _round2(ry + 0.3), "w": _round2(part_w - 2.4), "h": _round2(row_h - 0.6), "size": font_size_pt, "weight": "normal", "align": "left", "color": tpl["partTextColor"]},
                    {"key": f"slot_{seq}_assignee", "value": who_txt, "x": _round2(col_x + part_w + 1.4), "y": _round2(ry + 0.3), "w": _round2(who_w - 2.4), "h": _round2(row_h - 0.6), "size": font_size_pt, "weight": "bold", "align": "left", "color": tpl["assigneeTextColor"]},
                ])
                if show_room:
                    meta_right = " · ".join(x for x in (it.get("date"), it.get("room")) if x)
                    fields.append({"key": f"slot_{seq}_meta", "value": meta_right, "x": _round2(col_x + part_w + who_w + 1.0), "y": _round2(ry + 0.3), "w": _round2(room_w - 2.0), "h": _round2(row_h - 0.6), "size": round(max(5.0, font_size_pt - 0.6), 1), "weight": "normal", "align": "right", "color": tpl["metaTextColor"]})
            cur_y = _round2(cur_y + h)

    footer_y = _round2(page_h - margin - footer_h + 1.0)
    lines.append({"id": "board_footer_div", "x1": margin, "y1": _round2(footer_y - 1.2), "x2": _round2(margin + usable_w), "y2": _round2(footer_y - 1.2), "stroke": tpl["footerLineColor"], "strokeWidth": 0.55 if tpl["id"] in ("swiss_grid", "high_contrast_mural") else 0.3})
    eff_footer = f"{state['footerNote']} (+{omitted_items} excedentes)" if omitted_items > 0 else state["footerNote"]
    fields.append({"key": "board_footer", "value": eff_footer, "x": margin, "y": footer_y, "w": usable_w, "h": _round2(max(4.5, 5.5 * sheet_scale)), "size": round(max(5.5, min(9.5, 6.8 * sheet_scale * float(state["fontScale"]))), 1), "weight": "normal", "align": "left", "color": tpl["footerTextColor"]})

    return {
        "pageW": page_w,
        "pageH": page_h,
        "pageFormat": page_fmt,
        "pageBg": tpl["pageBg"],
        "colCount": col_count,
        "rects": rects,
        "lines": lines,
        "texts": texts,
        "fields": fields,
        "renderedItems": rendered_items,
        "omittedItems": omitted_items,
    }


def build_board_sdoc_yaml(state: Dict[str, Any], geom: Dict[str, Any]) -> str:
    fmt_name = f"{round(geom['pageW'])}x{round(geom['pageH'])}mm" if geom["pageFormat"] == "custom" else BOARD_PAGE_FORMATS[geom["pageFormat"]]["name"]
    meta_payload = {
        "template": state["template"],
        "pageFormat": state["pageFormat"],
        **({"widthMm": state["widthMm"]} if state.get("widthMm") else {}),
        **({"heightMm": state["heightMm"]} if state.get("heightMm") else {}),
        "columns": state["columns"],
        **({"accentColor": state["accentColor"]} if state.get("accentColor") else {}),
        "fontScale": state["fontScale"],
        "rows": [
            {
                "id": a["id"],
                **({"sessionLabel": a["sessionLabel"]} if a.get("sessionLabel") else {}),
                **({"sectionLabel": a["sectionLabel"]} if a.get("sectionLabel") else {}),
                "date": a.get("date", ""),
                "room": a.get("room", "Auditório Principal"),
            }
            for a in state["assignments"]
        ],
    }
    encoded_meta = base64.b64encode(json.dumps(meta_payload, ensure_ascii=False).encode("utf-8")).decode("ascii")
    out = [
        f"# quadro-designacoes.sdoc.yaml — Quadro Geral de Designações ({fmt_name} · {BOARD_TEMPLATES[state['template']]['name']})",
        "# Editável pelo Sekundo App (/pdf-forms & /studio), Backend API (/api/v1/boards/*) ou MCP (@heisslab/sekundo-mcp).",
        f"# sekundo-board-meta: {encoded_meta}",
        "sdoc: 1",
        f'name: "{_yaml_safe(state["title"])} ({fmt_name})"',
        "page:",
        f"  format: {state['pageFormat']}",
        f"  orientation: {state['orientation']}",
        "  unit: mm",
    ]
    if state["pageFormat"] == "custom":
        out.extend([f"  widthMm: {geom['pageW']}", f"  heightMm: {geom['pageH']}"])
    if geom["pageBg"] and geom["pageBg"] != "#FFFFFF":
        out.append(f'  background: "{geom["pageBg"]}"')
    out.extend(["fonts:", "  body:", "    family: Helvetica", "fields:"])
    for f in geom["fields"]:
        out.append(
            f'  - {{ id: {f["key"]}, from: grid, name: {f["key"]}, page: 1, rect: [{f["x"]}, {f["y"]}, {f["w"]}, {f["h"]}], bind: "input.{f["key"]}", size: {f["size"]}, weight: {f["weight"]}, align: {f["align"]}, color: "{f["color"]}", fieldType: text, defaultValue: "{_yaml_safe(f["value"])}" }}'
        )
    out.extend([
        "layers:",
        "  - id: estrutura_quadro",
        f"    name: Estrutura Visual ({BOARD_TEMPLATES[state['template']]['name']} · {fmt_name})",
        "    locked: true",
        "    items:",
    ])
    for r in geom["rects"]:
        out.append(
            f'      - {{ id: {r["id"]}, type: rect, x: {r["x"]}, y: {r["y"]}, w: {r["w"]}, h: {r["h"]}, fill: "{r.get("fill") or "none"}", stroke: "{r.get("stroke") or "none"}", stroke_width: {r.get("strokeWidth", 0.25)} }}'
        )
    for l in geom["lines"]:
        out.append(
            f'      - {{ id: {l["id"]}, type: line, x1: {l["x1"]}, y1: {l["y1"]}, x2: {l["x2"]}, y2: {l["y2"]}, stroke: "{l["stroke"]}", stroke_width: {l["strokeWidth"]} }}'
        )
    out.extend(["  - id: cabecalhos_quadro", "    name: Cabecalhos e Grupos", "    items:"])
    for t in geom["texts"]:
        out.append(
            f'      - {{ id: {t["id"]}, type: text, x: {t["x"]}, y: {t["y"]}, w: {t["w"]}, text: "{_yaml_safe(t["text"])}", size: {t["size"]}, weight: {t["weight"]}, align: {t["align"]}, color: "{t["color"]}", max_lines: 1 }}'
        )
    out.append("")
    return "\n".join(out)


def _fit_text_for_box(text: str, font_name: str, font_size: float, max_width_pt: float) -> Tuple[str, float]:
    safe = _sanitize_text(text)
    if not safe or max_width_pt <= 4:
        return safe, font_size
    usable = max(4.0, max_width_pt - 1.5)
    size = float(font_size)
    if fitz.get_text_length(safe, fontname=font_name, fontsize=size) <= usable:
        return safe, size
    min_size = round(max(4.8, size * 0.78), 1)
    while size > min_size and fitz.get_text_length(safe, fontname=font_name, fontsize=size) > usable:
        size = round(max(min_size, size - 0.3), 1)
    if fitz.get_text_length(safe, fontname=font_name, fontsize=size) <= usable:
        return safe, size
    lo, hi = 0, len(safe)
    while lo < hi:
        mid = (lo + hi + 1) // 2
        cand = safe[:mid].rstrip() + "..."
        if fitz.get_text_length(cand, fontname=font_name, fontsize=size) <= usable:
            lo = mid
        else:
            hi = mid - 1
    return (safe[:lo].rstrip() + "..." if lo > 0 else safe[:1]), size


def render_board_to_smart_pdf(
    raw_input: Dict[str, Any],
    editable: bool = False,
    embed_source: bool = True,
) -> Tuple[bytes, Dict[str, Any]]:
    t0 = time.perf_counter()
    state = normalize_board_state(raw_input)
    geom = compute_board_geometry(state)
    sdoc_yaml = build_board_sdoc_yaml(state, geom)

    page_w_pt = _mm_to_pt(geom["pageW"])
    page_h_pt = _mm_to_pt(geom["pageH"])

    doc = fitz.open()
    try:
        page = doc.new_page(width=page_w_pt, height=page_h_pt)
        shape = page.new_shape()

        if geom["pageBg"] and geom["pageBg"] != "#FFFFFF":
            shape.draw_rect(fitz.Rect(0, 0, page_w_pt, page_h_pt))
            shape.finish(fill=_hex_to_rgb01(geom["pageBg"]), color=None, width=0)

        for r in geom["rects"]:
            has_fill = r.get("fill") and r["fill"] != "none"
            has_stroke = r.get("stroke") and r["stroke"] != "none"
            if not has_fill and not has_stroke:
                continue
            rect = fitz.Rect(
                _mm_to_pt(r["x"]),
                _mm_to_pt(r["y"]),
                _mm_to_pt(r["x"] + r["w"]),
                _mm_to_pt(r["y"] + r["h"]),
            )
            shape.draw_rect(rect)
            shape.finish(
                fill=_hex_to_rgb01(r["fill"]) if has_fill else None,
                color=_hex_to_rgb01(r["stroke"]) if has_stroke else None,
                width=_mm_to_pt(float(r.get("strokeWidth", 0.25))) if has_stroke else 0,
            )

        for l in geom["lines"]:
            shape.draw_line(
                fitz.Point(_mm_to_pt(l["x1"]), _mm_to_pt(l["y1"])),
                fitz.Point(_mm_to_pt(l["x2"]), _mm_to_pt(l["y2"])),
            )
            shape.finish(color=_hex_to_rgb01(l["stroke"]), width=_mm_to_pt(float(l.get("strokeWidth", 0.25))))

        shape.commit()

        def draw_single_line_text(x_mm: float, y_mm: float, w_mm: float, h_mm: Optional[float], text: str, size: float, weight: str, align: str, color: str, vcenter: bool = False):
            fname = "hebo" if weight == "bold" else "helv"
            box_w_pt = _mm_to_pt(w_mm)
            fitted, fsize = _fit_text_for_box(text, fname, size, box_w_pt)
            if not fitted:
                return
            txt_w = fitz.get_text_length(fitted, fontname=fname, fontsize=fsize)
            x_pt = _mm_to_pt(x_mm)
            if align == "right":
                x_pt = max(x_pt, x_pt + box_w_pt - txt_w)
            elif align == "center":
                x_pt = x_pt + max(0.0, (box_w_pt - txt_w) / 2.0)

            if vcenter and h_mm:
                h_pt = _mm_to_pt(h_mm)
                baseline_pt = _mm_to_pt(y_mm) + (h_pt + fsize * 0.72) / 2.0
            else:
                baseline_pt = _mm_to_pt(y_mm) + fsize * 0.85

            page.insert_text(
                fitz.Point(x_pt, baseline_pt),
                fitted,
                fontsize=fsize,
                fontname=fname,
                color=_hex_to_rgb01(color),
            )

        for t in geom["texts"]:
            draw_single_line_text(
                t["x"], t["y"], t["w"], None, t["text"], float(t["size"]), t["weight"], t["align"], t["color"], vcenter=False
            )

        if editable:
            for f in geom["fields"]:
                widget = fitz.Widget()
                widget.field_name = f["key"]
                widget.field_type = fitz.PDF_WIDGET_TYPE_TEXT
                widget.field_value = _sanitize_text(f["value"])
                widget.rect = fitz.Rect(
                    _mm_to_pt(f["x"]),
                    _mm_to_pt(f["y"]),
                    _mm_to_pt(f["x"] + f["w"]),
                    _mm_to_pt(f["y"] + f["h"]),
                )
                widget.text_font = "HeBo" if f["weight"] == "bold" else "Helv"
                widget.text_fontsize = max(5.2, min(18.0, float(f["size"])))
                widget.text_color = list(_hex_to_rgb01(f["color"]))
                widget.border_width = 0
                widget.fill_color = None
                page.add_widget(widget)
        else:
            for f in geom["fields"]:
                draw_single_line_text(
                    f["x"], f["y"], f["w"], f["h"], f["value"], float(f["size"]), f["weight"], f["align"], f["color"], vcenter=True
                )

        smart_embedded = False
        if embed_source:
            yaml_bytes = sdoc_yaml.encode("utf-8")
            manifest_bytes = json.dumps({"schemaVersion": "sekundo-board-v2", **state}, ensure_ascii=False, indent=2).encode("utf-8")
            if len(yaml_bytes) <= MAX_EMBEDDED_BYTES and len(manifest_bytes) <= MAX_EMBEDDED_BYTES:
                doc.embfile_add(
                    SEKUNDO_SDOC_ATTACHMENT,
                    yaml_bytes,
                    filename=SEKUNDO_SDOC_ATTACHMENT,
                    ufilename=SEKUNDO_SDOC_ATTACHMENT,
                    desc="Sekundo Canonical SDOC YAML Source (Lossless Editable)",
                )
                doc.embfile_add(
                    SEKUNDO_MANIFEST_ATTACHMENT,
                    manifest_bytes,
                    filename=SEKUNDO_MANIFEST_ATTACHMENT,
                    ufilename=SEKUNDO_MANIFEST_ATTACHMENT,
                    desc="Sekundo Structured Board Manifest (Lossless Agent Editing)",
                )
                smart_embedded = True

        doc.set_metadata(
            {
                "title": state["title"],
                "creator": "Sekundo Smart Notice Board API",
                "producer": "Sekundo PyMuPDF Smart Hybrid Engine v2",
                "keywords": f"sekundo:smart-pdf=v2; template={state['template']}; format={geom['pageFormat']}",
            }
        )
        pdf_bytes = doc.tobytes(deflate=True, garbage=3)
    finally:
        doc.close()

    render_ms = round((time.perf_counter() - t0) * 1000, 1)
    return pdf_bytes, {
        "pageCount": 1,
        "template": state["template"],
        "pageFormat": geom["pageFormat"],
        "pageWidthMm": geom["pageW"],
        "pageHeightMm": geom["pageH"],
        "orientation": state["orientation"],
        "columnCount": geom["colCount"],
        "itemCount": len(state["assignments"]),
        "renderedItems": geom["renderedItems"],
        "editable": editable,
        "editableFieldCount": len(geom["fields"]),
        "smartEmbedded": smart_embedded,
        "renderMs": render_ms,
        "sdocYaml": sdoc_yaml,
        "state": state,
    }


MAX_AUDIT_PAGES = 5
MAX_AUDIT_RASTER_PIXELS = 12_000_000  # ~36 MB raw RGB ceiling per page
MAX_EMBEDDED_ATTACHMENTS = 8


def audit_board_pdf_visual_geometry(pdf_bytes: bytes, include_pngs: bool = False, dpi: int = 144) -> Dict[str, Any]:
    """
    Deterministic PyMuPDF Visual Quality Linter for AI Agents (0 LLM tokens):
    Measures real page size in mm, Type3 font count (must be 0), embedded Smart PDF attachments,
    AcroForm field count, fill ratio, and optional base64 PNG previews.
    """
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        if len(doc) > MAX_AUDIT_PAGES:
            raise ValueError(f"PDF excede o limite máximo de {MAX_AUDIT_PAGES} páginas para inspeção.")
        pages_info = []
        type3_fonts = 0
        total_widgets = 0
        page_pngs: List[str] = []

        safe_dpi = min(200, max(72, dpi))
        for idx, page in enumerate(doc):
            rect = page.rect
            w_mm = round(rect.width / PT_PER_MM, 1)
            h_mm = round(rect.height / PT_PER_MM, 1)
            fonts = page.get_fonts(full=True) or []
            for f in fonts:
                if len(f) > 2 and str(f[2]).lower() == "type3":
                    type3_fonts += 1
            widgets = list(page.widgets() or [])
            total_widgets += len(widgets)
            pages_info.append(
                {
                    "page": idx + 1,
                    "widthMm": w_mm,
                    "heightMm": h_mm,
                    "fontCount": len(fonts),
                    "widgetCount": len(widgets),
                }
            )
            if include_pngs:
                est_w = (rect.width / 72.0) * safe_dpi
                est_h = (rect.height / 72.0) * safe_dpi
                if est_w * est_h > MAX_AUDIT_RASTER_PIXELS:
                    scale = (MAX_AUDIT_RASTER_PIXELS / max(1.0, est_w * est_h)) ** 0.5
                    page_dpi = max(48, int(safe_dpi * scale))
                else:
                    page_dpi = safe_dpi
                pix = page.get_pixmap(dpi=page_dpi, alpha=False)
                page_pngs.append(base64.b64encode(pix.tobytes("png")).decode("ascii"))

        emb_names = list(doc.embfile_names())[:MAX_EMBEDDED_ATTACHMENTS]
        has_smart_yaml = SEKUNDO_SDOC_ATTACHMENT in emb_names or any(n.endswith(".sdoc.yaml") for n in emb_names)
        score = 100
        if type3_fonts > 0:
            score -= 30
        if len(doc) != 1:
            score -= 15

        result: Dict[str, Any] = {
            "pageCount": len(doc),
            "type3Fonts": type3_fonts,
            "acroFormFields": total_widgets,
            "embeddedAttachments": emb_names,
            "isSmartHybridPdf": has_smart_yaml,
            "visualScore": max(0, score),
            "pages": pages_info,
        }
        if include_pngs:
            result["pagePngsBase64"] = page_pngs
        return result
    finally:
        doc.close()


def inspect_smart_board_pdf(pdf_bytes: bytes) -> Dict[str, Any]:
    """
    Extracts lossless `sekundo-source.sdoc.yaml` and `sekundo-board.json` from ANY Sekundo
    Smart PDF (generated by App `pdf-lib`, MCP `boardPdfEngine.mjs`, or Backend `PyMuPDF`),
    with AcroForm fallback for legacy PDFs.
    """
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        if len(doc) > MAX_AUDIT_PAGES:
            raise ValueError(f"PDF excede o limite máximo de {MAX_AUDIT_PAGES} páginas para inspeção.")
        sdoc_yaml: Optional[str] = None
        manifest: Optional[Dict[str, Any]] = None
        emb_names = list(doc.embfile_names())[:MAX_EMBEDDED_ATTACHMENTS]
        for name in emb_names:
            if name != SEKUNDO_SDOC_ATTACHMENT and name != SEKUNDO_MANIFEST_ATTACHMENT and not name.endswith(".sdoc.yaml"):
                continue
            try:
                info = doc.embfile_info(name) or {}
                declared_size = int(info.get("size") or 0)
                declared_len = int(info.get("length") or 0)
                if declared_size > MAX_EMBEDDED_BYTES or declared_len > MAX_EMBEDDED_BYTES:
                    continue
            except Exception:
                continue
            raw = doc.embfile_get(name)
            if len(raw) > MAX_EMBEDDED_BYTES:
                continue
            if name == SEKUNDO_SDOC_ATTACHMENT or (sdoc_yaml is None and name.endswith(".sdoc.yaml")):
                sdoc_yaml = raw.decode("utf-8", errors="replace")
            elif name == SEKUNDO_MANIFEST_ATTACHMENT:
                try:
                    parsed = json.loads(raw.decode("utf-8", errors="replace"))
                    if isinstance(parsed, dict):
                        manifest = parsed
                except Exception:
                    pass

        if manifest and isinstance(manifest.get("assignments"), list):
            state = normalize_board_state(manifest)
            return {
                "found": True,
                "sourceKind": "smart_pdf_embedded",
                "embeddedAttachments": emb_names,
                "sdocYaml": sdoc_yaml or build_board_sdoc_yaml(state, compute_board_geometry(state)),
                **state,
            }

        if sdoc_yaml:
            inspected = inspect_board_sdoc_yaml(sdoc_yaml)
            inspected["found"] = True
            inspected["sourceKind"] = "smart_pdf_embedded"
            inspected["embeddedAttachments"] = emb_names
            return inspected

        # AcroForm fallback
        fmap: Dict[str, str] = {}
        for page in doc:
            for w in (page.widgets() or []):
                if w.field_name:
                    fmap[str(w.field_name)] = str(w.field_value or "")
        if fmap:
            slot_nums = sorted({int(sm.group(1)) for k in fmap for sm in [re.match(r"^slot_(\d+)_(part|assignee|meta)$", k)] if sm})
            assignments = []
            for num in slot_nums:
                raw_who = fmap.get(f"slot_{num}_assignee", "")
                parts_who = [s.strip() for s in raw_who.split("/") if s.strip()]
                raw_meta = fmap.get(f"slot_{num}_meta", "")
                m_parts = [s.strip() for s in raw_meta.split("·") if s.strip()]
                assignments.append(
                    {
                        "id": f"item_{num}",
                        "partTitle": fmap.get(f"slot_{num}_part") or f"Designação {num}",
                        "assignee": parts_who[0] if parts_who else (raw_who or "A designar"),
                        "assistant": " / ".join(parts_who[1:]) if len(parts_who) > 1 else None,
                        "date": m_parts[0] if len(m_parts) > 0 else "",
                        "room": m_parts[1] if len(m_parts) > 1 else "Auditório Principal",
                    }
                )
            state = normalize_board_state(
                {
                    "title": fmap.get("board_title", "QUADRO DE DESIGNACOES"),
                    "subtitle": fmap.get("board_subtitle", ""),
                    "periodLabel": fmap.get("board_period", ""),
                    "footerNote": fmap.get("board_footer", ""),
                    "assignments": assignments,
                }
            )
            return {
                "found": True,
                "sourceKind": "acroform_fallback",
                "embeddedAttachments": emb_names,
                "sdocYaml": build_board_sdoc_yaml(state, compute_board_geometry(state)),
                **state,
            }

        return {"found": False, "sourceKind": "none", "embeddedAttachments": emb_names}
    finally:
        doc.close()


def apply_board_patch(current_state: Dict[str, Any], patch: Dict[str, Any]) -> Dict[str, Any]:
    next_state = normalize_board_state(current_state)
    for k_src, k_dst in (
        ("title", "title"),
        ("subtitle", "subtitle"),
        ("periodLabel", "periodLabel"),
        ("footerNote", "footerNote"),
        ("template", "template"),
        ("pageFormat", "pageFormat"),
        ("widthMm", "widthMm"),
        ("heightMm", "heightMm"),
        ("orientation", "orientation"),
        ("columns", "columns"),
        ("accentColor", "accentColor"),
        ("fontScale", "fontScale"),
    ):
        if patch.get(k_src) is not None:
            next_state[k_dst] = patch[k_src]

    items = [dict(a) for a in next_state["assignments"]]

    if isinstance(patch.get("updates"), list):
        for upd in patch["updates"]:
            if not isinstance(upd, dict):
                continue
            target_idx = -1
            if isinstance(upd.get("index"), int) and 1 <= upd["index"] <= len(items):
                target_idx = upd["index"] - 1
            elif upd.get("id"):
                for i, x in enumerate(items):
                    if x.get("id") == str(upd["id"]):
                        target_idx = i
                        break
            if target_idx >= 0:
                for field in ("partTitle", "assignee", "assistant", "date", "room", "sectionLabel", "sessionLabel"):
                    if field in upd:
                        items[target_idx][field] = str(upd[field]).strip() if upd[field] else None

    if isinstance(patch.get("removeIndices"), list) and patch["removeIndices"]:
        rem = set()
        for x in patch["removeIndices"]:
            if isinstance(x, bool):
                raise ValueError("removeIndices deve conter apenas números inteiros positivos.")
            try:
                idx_val = int(x)
            except (TypeError, ValueError):
                raise ValueError("removeIndices deve conter apenas números inteiros positivos.")
            if idx_val >= 1:
                rem.add(idx_val)
        items = [it for idx, it in enumerate(items) if (idx + 1) not in rem]

    if isinstance(patch.get("removeIds"), list) and patch["removeIds"]:
        rem_ids = {str(x) for x in patch["removeIds"]}
        items = [it for it in items if str(it.get("id")) not in rem_ids]

    if isinstance(patch.get("add"), list):
        for item in patch["add"]:
            if not isinstance(item, dict):
                continue
            items.append(
                {
                    "id": str(item.get("id") or f"item_{len(items) + 1}"),
                    "sessionLabel": item.get("sessionLabel"),
                    "sectionLabel": item.get("sectionLabel"),
                    "partTitle": str(item.get("partTitle") or f"Designação {len(items) + 1}").strip(),
                    "assignee": str(item.get("assignee") or "A designar").strip(),
                    "assistant": str(item["assistant"]).strip() if item.get("assistant") else None,
                    "date": str(item.get("date") or "").strip(),
                    "room": str(item.get("room") or "Auditório Principal").strip(),
                }
            )

    next_state["assignments"] = items
    return normalize_board_state(next_state)
