"""
Heiss-Lab Public Knowledge Search API (`/api/v1/knowledge/*`)
=============================================================
Deterministic (0 LLM tokens, < 15 ms), read-only search & retrieval layer over the
entire Heiss-Lab educational ecosystem for AI Agents, A2A v1.0 callers, MCP clients,
and search integrations:
  - Diário de Bordo (full articles)
  - 18 LaTeX/PDF Lessons (full text + PDF URL)
  - 6 Cognitive Games (including Logic Ascension 3D & PvP Guerra da Ascensão)
  - 4 Sovereign Local-First Lab Tools
  - 1,452 Official Exam Questions (ENEM 2009-2026, SENAI CGE, ETEC) + full lessons
"""

from __future__ import annotations

import html as html_lib
import json
import os
import re
import time
import unicodedata
from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import Response

router = APIRouter(prefix="/api/v1/knowledge", tags=["Heiss-Lab Knowledge Search (Agent-Native)"])

SITE_ORIGIN = "https://heisslab.com.br"
_VALID_TYPES = {"all", "pagina", "diario", "aula", "questao", "jogo", "ferramenta", "video"}
_VALID_EXAMS = {"enem", "senai", "etec"}
_EXAM_SHARD_FILES: dict[str, str] = {
    "enem": "busca-enem.json",
    "senai": "busca-senai.json",
    "etec": "busca-etec.json",
}
_EXAM_SUBDIRS: dict[str, str] = {
    "enem": "enem",
    "senai": "senai",
    "etec": "etec",
}
_SAFE_SEGMENT_RE = re.compile(r"^[A-Za-z0-9_-]{1,120}$")
_EXAM_OG = {
    "enem": ("ENEM", "/og/repositorio-enem.png", "/icons/icon-repositorio-enem.png", "#38bdf8"),
    "senai": ("SENAI", "/og/repositorio-senai.png", "/icons/icon-repositorio-senai.png", "#f59e0b"),
    "etec": ("ETEC", "/og/repositorio-etec.png", "/icons/icon-repositorio-etec.png", "#10b981"),
}

_RATE_WINDOW_SEC = 60.0
_RATE_MAX_READS = 180
_read_buckets: dict[str, list[float]] = {}

_cached_root: Optional[str] = None
_cached_catalog: Optional[dict[str, Any]] = None
_cached_exam_shards: dict[str, list[dict[str, Any]]] = {}
_cached_lesson_search: dict[str, dict[str, str]] = {}
_cached_exam_file_maps: dict[tuple[str, str], dict[str, str]] = {}
_cached_html_template: Optional[str] = None


def _enforce_read_rate(request: Optional[Request]) -> None:
    now = time.monotonic()
    ip = request.client.host if (request and request.client and request.client.host) else "local"
    cutoff = now - _RATE_WINDOW_SEC
    if len(_read_buckets) > 1000:
        stale = [k for k, v in _read_buckets.items() if not v or v[-1] < cutoff]
        for k in stale:
            _read_buckets.pop(k, None)
    hits = [t for t in _read_buckets.get(ip, []) if t > cutoff]
    if len(hits) >= _RATE_MAX_READS:
        _read_buckets[ip] = hits
        raise HTTPException(status_code=429, detail="Limite de consultas de conhecimento excedido. Aguarde um minuto.")
    hits.append(now)
    _read_buckets[ip] = hits


def _norm(text: str) -> str:
    nfd = unicodedata.normalize("NFD", (text or "").lower())
    no_acc = "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", no_acc).strip()


def _tokenize(text: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", _norm(text)) if len(t) >= 2 or t.isdigit()]


def _resolve_static_root() -> Optional[str]:
    global _cached_root
    if _cached_root and os.path.isdir(_cached_root):
        return _cached_root

    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    candidates = [
        os.getenv("CV_FRONTEND_DIST_DIR", "").strip(),
        os.path.join(repo_root, "dist"),
        os.path.join(repo_root, "public"),
        os.path.join(os.path.dirname(__file__), "..", "dist"),
    ]
    for cand in candidates:
        if not cand or not os.path.isdir(cand):
            continue
        if os.path.isfile(os.path.join(cand, "knowledge-catalog.json")) or os.path.isdir(
            os.path.join(cand, "questoes")
        ):
            _cached_root = os.path.realpath(cand)
            return _cached_root
    return None


def _load_catalog() -> dict[str, Any]:
    global _cached_catalog
    if _cached_catalog is not None:
        return _cached_catalog

    root = _resolve_static_root()
    if not root:
        return {"diario": [], "aulas": [], "jogos": [], "ferramentas": []}

    cat_path = os.path.join(root, "knowledge-catalog.json")
    if os.path.isfile(cat_path):
        try:
            with open(cat_path, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            if isinstance(data, dict):
                _cached_catalog = data
                return data
        except Exception:
            pass
    return {"diario": [], "aulas": [], "jogos": [], "ferramentas": []}


def _load_exam_shard(exame: str) -> list[dict[str, Any]]:
    subdir = _EXAM_SUBDIRS.get(exame)
    shard_filename = _EXAM_SHARD_FILES.get(exame)
    if not subdir or not shard_filename:
        return []
    if subdir in _cached_exam_shards:
        return _cached_exam_shards[subdir]
    root = _resolve_static_root()
    if not root:
        return []
    shard_path = os.path.join(root, "questoes", shard_filename)
    if not os.path.isfile(shard_path):
        return []
    try:
        with open(shard_path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        rows = data.get("registros") if isinstance(data, dict) else []
        if isinstance(rows, list):
            _cached_exam_shards[subdir] = rows
            return rows
    except Exception:
        pass
    return []


def _get_exam_json_map(kind: str, exame: str) -> dict[str, str]:
    """Enumerates existing static JSON files from disk once, so user input never enters filesystem paths."""
    if kind not in ("questoes", "aulas"):
        return {}
    subdir = _EXAM_SUBDIRS.get(exame)
    if not subdir:
        return {}
    cache_key = (kind, subdir)
    if cache_key in _cached_exam_file_maps:
        return _cached_exam_file_maps[cache_key]
    root = _resolve_static_root()
    mapping: dict[str, str] = {}
    if root:
        base_dir = os.path.join(root, kind, subdir)
        if os.path.isdir(base_dir):
            try:
                for fname in os.listdir(base_dir):
                    if not fname.endswith(".json"):
                        continue
                    stem = fname[:-5]
                    full_path = os.path.realpath(os.path.join(base_dir, fname))
                    if os.path.commonpath([os.path.realpath(base_dir), full_path]) == os.path.realpath(base_dir) and os.path.isfile(full_path):
                        mapping[stem] = full_path
            except Exception:
                pass
    _cached_exam_file_maps[cache_key] = mapping
    return mapping


def _load_exam_lessons_search_index(exame: str) -> dict[str, str]:
    """Lazily indexes all humorous pedagogical lessons (`public/aulas/{exame}/*.json`) for full-text search."""
    subdir = _EXAM_SUBDIRS.get(exame)
    if not subdir:
        return {}
    if subdir in _cached_lesson_search:
        return _cached_lesson_search[subdir]
    out: dict[str, str] = {}
    lesson_files = _get_exam_json_map("aulas", subdir)
    try:
        for fpath in lesson_files.values():
            with open(fpath, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            itens = data.get("itens") if isinstance(data, dict) else None
            if not isinstance(itens, dict):
                continue
            for qid, aula in itens.items():
                if not isinstance(aula, dict):
                    continue
                conc = aula.get("conceito") if isinstance(aula.get("conceito"), dict) else {}
                res = aula.get("resolucao") if isinstance(aula.get("resolucao"), dict) else {}
                parts = [
                    str(aula.get("objetivoPt") or ""),
                    str(aula.get("erroMaisDerrubaPt") or ""),
                    str(conc.get("pensadorTitulo") or ""),
                    str(conc.get("aberturaMd") or ""),
                    str(conc.get("armadilhaMd") or ""),
                    str(conc.get("conceitoMd") or ""),
                    str(conc.get("vidaRealMd") or ""),
                    str(conc.get("filosofiaMd") or ""),
                    str(res.get("resolucaoMd") or ""),
                    str(res.get("autopsiaMd") or ""),
                    str(res.get("sinceridadeMd") or ""),
                    str(res.get("recapMd") or ""),
                ]
                out[str(qid)] = _norm(" ".join(parts))
    except Exception:
        pass
    _cached_lesson_search[subdir] = out
    return out


def _extract_snippet(body: str, tokens: list[str], max_len: int = 280) -> str:
    clean = re.sub(r"\s+", " ", (body or "")).strip()
    if len(clean) <= max_len:
        return clean
    norm_body = _norm(clean)
    best_pos = 0
    for tok in tokens:
        idx = norm_body.find(tok)
        if idx != -1:
            best_pos = max(0, idx - 60)
            break
    chunk = clean[best_pos : best_pos + max_len].strip()
    prefix = "…" if best_pos > 0 else ""
    suffix = "…" if best_pos + max_len < len(clean) else ""
    return f"{prefix}{chunk}{suffix}"


def _score_text(title_norm: str, body_norm: str, query_norm: str, tokens: list[str]) -> float:
    if not query_norm:
        return 1.0
    score = 0.0
    if query_norm in title_norm:
        score += 12.0
    if query_norm in body_norm:
        score += 7.0
    matched = 0
    for tok in tokens:
        in_t = tok in title_norm
        in_b = tok in body_norm
        if in_t:
            score += 3.5
            matched += 1
        elif in_b:
            score += 1.5
            matched += 1
    if tokens and matched == len(tokens):
        score += 4.0
    return score


def search_knowledge_records(
    *,
    q: str = "",
    item_type: str = "all",
    exam: Optional[str] = None,
    year: Optional[int] = None,
    limit: int = 10,
) -> dict[str, Any]:
    clean_type = (item_type or "all").strip().lower()
    if clean_type not in _VALID_TYPES:
        clean_type = "all"
    clean_exam = (exam or "").strip().lower() or None
    if clean_exam and clean_exam not in _VALID_EXAMS:
        clean_exam = None

    query_norm = _norm(q)
    tokens = _tokenize(q)
    # Detect explicit exam/year/question hints like "enem 2023 questao 136"
    qnum_match = re.search(r"\b(?:q|questao|pergunta)\s*\.?\s*(\d{1,3})\b", query_norm)
    hint_qnum = int(qnum_match.group(1)) if qnum_match else None
    year_match = re.search(r"\b(20\d{2})\b", query_norm)
    hint_year = year or (int(year_match.group(1)) if year_match else None)
    hint_exam = clean_exam
    if not hint_exam:
        for ex in _VALID_EXAMS:
            if re.search(rf"\b{ex}\b", query_norm):
                hint_exam = ex
                break

    catalog = _load_catalog()
    scored: list[tuple[float, dict[str, Any]]] = []

    def _add_catalog_items(kind: str, items: list[dict[str, Any]]) -> None:
        for it in items:
            title = str(it.get("title") or "")
            body = str(it.get("body") or it.get("description") or "")
            extra = " ".join(it.get("highlights") or []) + " " + str(it.get("subtitle") or "") + " " + str(it.get("keywords") or "")
            sc = _score_text(_norm(title), _norm(body + " " + extra), query_norm, tokens)
            if query_norm and sc <= 0.0:
                continue
            scored.append((
                sc,
                {
                    "type": kind,
                    "id": it.get("id") or it.get("slug"),
                    "title": title,
                    "url": it.get("url"),
                    "markdownUrl": it.get("markdownUrl"),
                    "snippet": _extract_snippet(it.get("subtitle") or body, tokens),
                    "date": it.get("date"),
                    "score": round(sc, 2),
                },
            ))

    if clean_type in ("all", "pagina") and not clean_exam:
        _add_catalog_items("pagina", catalog.get("paginas") or [])
    if clean_type in ("all", "diario") and not clean_exam:
        _add_catalog_items("diario", catalog.get("diario") or [])
    if clean_type in ("all", "aula") and not clean_exam:
        _add_catalog_items("aula", catalog.get("aulas") or [])
    if clean_type in ("all", "jogo") and not clean_exam:
        _add_catalog_items("jogo", catalog.get("jogos") or [])
    if clean_type in ("all", "ferramenta") and not clean_exam:
        _add_catalog_items("ferramenta", catalog.get("ferramentas") or [])
    if clean_type in ("all", "video") and not clean_exam:
        _add_catalog_items("video", catalog.get("videos") or [])

    if clean_type in ("all", "questao"):
        exams_to_scan = [clean_exam] if clean_exam else (
            [hint_exam] if hint_exam else list(_VALID_EXAMS)
        )
        for ex in exams_to_scan:
            lesson_index = _load_exam_lessons_search_index(ex) if query_norm else {}
            for reg in _load_exam_shard(ex):
                if year and int(reg.get("ano") or 0) != year:
                    continue
                qid = str(reg.get("id") or "")
                cit = str(reg.get("citacaoCurta") or qid)
                enunc = str(reg.get("textoEnunciadoNorm") or "")
                alts = str(reg.get("textoAlternativasNorm") or "")
                tema = str(reg.get("temaId") or "").replace("_", " ")
                aula_norm = lesson_index.get(qid, "")
                sc = _score_text(_norm(cit + " " + tema), f"{enunc} {alts} {aula_norm}", query_norm, tokens)
                if hint_year and int(reg.get("ano") or 0) == hint_year:
                    sc += 4.0
                if hint_qnum and int(reg.get("questao") or 0) == hint_qnum:
                    sc += 10.0
                if query_norm and sc <= 0.0:
                    continue
                prova = str(reg.get("provaCodigo") or reg.get("ano") or "")
                scored.append((
                    sc,
                    {
                        "type": "questao",
                        "id": qid,
                        "exam": ex,
                        "year": reg.get("ano"),
                        "prova": prova,
                        "questionNumber": reg.get("questao"),
                        "title": cit,
                        "url": f"{SITE_ORIGIN}/repositorio/{ex}/{prova}/{qid}",
                        "aulaUrl": f"{SITE_ORIGIN}/repositorio/{ex}/{prova}/{qid}/aula",
                        "markdownUrl": f"{SITE_ORIGIN}/md/questoes/{ex}/{prova}/{qid}.md",
                        "semSpoilerMarkdownUrl": f"{SITE_ORIGIN}/md/questoes/{ex}/{prova}/{qid}/sem-spoiler.md",
                        "apiItemUrl": f"{SITE_ORIGIN}/api/v1/knowledge/item/questao/{qid}",
                        "snippet": str(reg.get("snippet") or "")[:280],
                        "score": round(sc, 2),
                    },
                ))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    clamped_limit = max(1, min(30, int(limit)))
    results = [item for _, item in scored[:clamped_limit]]
    return {
        "query": q,
        "type": clean_type,
        "exam": clean_exam,
        "year": year,
        "totalMatches": len(scored),
        "returned": len(results),
        "results": results,
    }


def _load_json_dict(filepath: Optional[str]) -> Optional[dict[str, Any]]:
    if not filepath:
        return None
    try:
        with open(filepath, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def get_knowledge_item_record(item_type: str, item_id: str) -> Optional[dict[str, Any]]:
    clean_type = (item_type or "").strip().lower()
    clean_id = (item_id or "").strip()
    if not clean_id or len(clean_id) > 120 or not re.match(r"^[A-Za-z0-9_-]+$", clean_id):
        return None

    catalog = _load_catalog()
    key_map = {
        "pagina": "paginas",
        "diario": "diario",
        "aula": "aulas",
        "jogo": "jogos",
        "ferramenta": "ferramentas",
        "video": "videos",
    }
    if clean_type in key_map:
        for entry in catalog.get(key_map[clean_type]) or []:
            if entry.get("id") == clean_id or entry.get("slug") == clean_id:
                return {"type": clean_type, **entry}
        return None

    if clean_type == "questao":
        root = _resolve_static_root()
        if not root:
            return None
        for ex in _VALID_EXAMS:
            for reg in _load_exam_shard(ex):
                if reg.get("id") != clean_id:
                    continue
                prova = str(reg.get("provaCodigo") or reg.get("ano") or "")
                return get_question_record_by_path(ex, prova, clean_id, reg_hint=reg)
    return None


def get_question_record_by_path(
    exame: str,
    prova: str,
    item_id: str,
    *,
    reg_hint: Optional[dict[str, Any]] = None,
) -> Optional[dict[str, Any]]:
    ex = _EXAM_SUBDIRS.get((exame or "").strip().lower())
    clean_prova = (prova or "").strip()
    clean_id = (item_id or "").strip()
    if clean_id.endswith(".md"):
        clean_id = clean_id[:-3]
    if not ex or not _SAFE_SEGMENT_RE.match(clean_prova) or not _SAFE_SEGMENT_RE.match(clean_id):
        return None

    q_path = _get_exam_json_map("questoes", ex).get(clean_prova)
    q_chunk = _load_json_dict(q_path)
    if not q_chunk:
        return None

    full_q: Optional[dict[str, Any]] = None
    for cand in q_chunk.get("questoes") or q_chunk.get("itens") or []:
        if isinstance(cand, dict) and cand.get("id") == clean_id:
            full_q = cand
            break
    if not full_q:
        return None

    a_path = _get_exam_json_map("aulas", ex).get(clean_prova)
    a_chunk = _load_json_dict(a_path)
    aula_item = None
    if a_chunk and isinstance(a_chunk.get("itens"), dict):
        aula_item = a_chunk["itens"].get(clean_id)

    ref = full_q.get("referenciaOficial") if isinstance(full_q.get("referenciaOficial"), dict) else {}
    title = (reg_hint or {}).get("citacaoCurta") or ref.get("citacaoCurta") or f"{ex.upper()} {clean_prova} · {clean_id}"
    return {
        "type": "questao",
        "id": clean_id,
        "exam": ex,
        "year": (reg_hint or {}).get("ano") or ref.get("ano"),
        "prova": clean_prova,
        "questionNumber": (reg_hint or {}).get("questao") or ref.get("questao"),
        "title": title,
        "url": f"{SITE_ORIGIN}/repositorio/{ex}/{clean_prova}/{clean_id}",
        "aulaUrl": f"{SITE_ORIGIN}/repositorio/{ex}/{clean_prova}/{clean_id}/aula",
        "markdownUrl": f"{SITE_ORIGIN}/md/questoes/{ex}/{clean_prova}/{clean_id}.md",
        "semSpoilerMarkdownUrl": f"{SITE_ORIGIN}/md/questoes/{ex}/{clean_prova}/{clean_id}/sem-spoiler.md",
        "aulaMarkdownUrl": f"{SITE_ORIGIN}/md/questoes/{ex}/{clean_prova}/{clean_id}/aula.md",
        "editionUrl": f"{SITE_ORIGIN}/repositorio/{ex}/{clean_prova}",
        "editionMarkdownUrl": f"{SITE_ORIGIN}/md/questoes/{ex}/{clean_prova}.md",
        "question": full_q,
        "lesson": aula_item,
    }


def _is_no_spoiler_mode(mode: Optional[str]) -> bool:
    clean = (mode or "completo").strip().lower().replace("_", "-")
    return clean in ("sem-spoiler", "no-spoiler", "spoiler-free", "conceito")


def strip_spoiler_from_item(item: dict[str, Any]) -> dict[str, Any]:
    """Returns a deep-safe spoiler-free copy of a question+lesson item for tutoring agents."""
    if item.get("type") != "questao":
        return item
    out = dict(item)
    q = item.get("question")
    if isinstance(q, dict):
        q_clean = {k: v for k, v in q.items() if k not in ("gabarito", "posAcerto")}
        if isinstance(q.get("alternativas"), list):
            q_clean["alternativas"] = [
                {k: v for k, v in a.items() if k not in ("correta", "diagnosticoPt")}
                if isinstance(a, dict)
                else a
                for a in q["alternativas"]
            ]
        out["question"] = q_clean
    lesson = item.get("lesson")
    if isinstance(lesson, dict):
        out["lesson"] = {k: v for k, v in lesson.items() if k != "resolucao"}
    out["mode"] = "sem-spoiler"
    return out


def format_search_markdown(payload: dict[str, Any]) -> str:
    lines = [
        f"# Heiss-Lab Knowledge Search — \"{payload.get('query', '')}\"",
        f"> {payload.get('returned', 0)} de {payload.get('totalMatches', 0)} resultados",
        "",
    ]
    for idx, r in enumerate(payload.get("results") or [], start=1):
        lines.append(f"## {idx}. [{r.get('type')}] {r.get('title')}")
        if r.get("url"):
            lines.append(f"- URL: {r['url']}")
        if r.get("aulaUrl"):
            lines.append(f"- Aula Web: {r['aulaUrl']}")
        if r.get("markdownUrl"):
            lines.append(f"- Markdown Completo: {r['markdownUrl']}")
        if r.get("semSpoilerMarkdownUrl"):
            lines.append(f"- Markdown Sem Spoiler: {r['semSpoilerMarkdownUrl']}")
        if r.get("apiItemUrl"):
            lines.append(f"- Item API: {r['apiItemUrl']}")
        if r.get("snippet"):
            lines.append(f"\n{r['snippet']}\n")
    return "\n".join(lines).strip() + "\n"


def format_item_markdown(item: dict[str, Any], *, mode: str = "completo") -> str:
    t = item.get("type")
    no_spoiler = _is_no_spoiler_mode(mode)
    mode_badge = "Modo Sem Spoiler 🛡️" if no_spoiler else "Aula Completa (Sem Spoiler + Com Spoiler) 🎓"
    lines = [
        f"# {item.get('title') or item.get('id')}",
        f"> Tipo: {t} · {mode_badge} · URL: {item.get('url', SITE_ORIGIN)}",
    ]
    if t == "questao":
        if item.get("aulaUrl"):
            lines.append(f"> Abrir direto na Aula: {item['aulaUrl']}")
        if item.get("semSpoilerMarkdownUrl") and not no_spoiler:
            lines.append(f"> Versão Estritamente Sem Spoiler (.md): {item['semSpoilerMarkdownUrl']}")
        if item.get("markdownUrl") and no_spoiler:
            lines.append(f"> Versão Completa com Gabarito e Resolução (.md): {item['markdownUrl']}")
        lines.append("")

        q = item.get("question") or {}
        lesson = item.get("lesson") if isinstance(item.get("lesson"), dict) else {}
        conceito = lesson.get("conceito") if isinstance(lesson.get("conceito"), dict) else {}
        resolucao = lesson.get("resolucao") if isinstance(lesson.get("resolucao"), dict) else {}
        pos_acerto = q.get("posAcerto") if isinstance(q.get("posAcerto"), dict) else {}

        if q.get("temaTituloPt"):
            lines.append(f"**Tema:** {q['temaTituloPt']}")
        if lesson.get("duracaoMin"):
            lines.append(f"**Duração estimada da aula:** {lesson['duracaoMin']} min")
        lines.append("")

        # ── PARTE 1: ENUNCIADO & ALTERNATIVAS ──
        enunciado = q.get("enunciadoMarkdown") or q.get("enunciado")
        if enunciado:
            lines.extend(["## Enunciado", "", str(enunciado).strip(), ""])
        alts = q.get("alternativas")
        derived_gabarito = q.get("gabarito")
        if isinstance(alts, list) and alts:
            lines.append("## Alternativas")
            lines.append("")
            for a in alts:
                if isinstance(a, dict):
                    letra = a.get("letra", "")
                    texto = a.get("rotulo") or a.get("texto") or ""
                    lines.append(f"- **{letra})** {texto}")
                    if not derived_gabarito and a.get("correta") is True:
                        derived_gabarito = f"{letra}) {texto}".strip()
                else:
                    lines.append(f"- {a}")
            lines.append("")

        # ── PARTE 2: AULA COMENTADA (MODO SEM SPOILER) ──
        lines.extend(["## 🎓 Aula Comentada — Parte 1 (Modo Sem Spoiler)", ""])
        if lesson.get("objetivoPt"):
            lines.append(f"**Objetivo da aula:** {lesson['objetivoPt']}\n")
        if lesson.get("erroMaisDerrubaPt"):
            lines.append(f"**Erro que mais derruba:** {lesson['erroMaisDerrubaPt']}\n")
        if conceito.get("aberturaMd"):
            lines.extend(["### 🎬 Abertura — o gancho", "", str(conceito["aberturaMd"]).strip(), ""])
        if conceito.get("armadilhaMd"):
            lines.extend(["### 🕵️ A armadilha da questão", "", str(conceito["armadilhaMd"]).strip(), ""])
        if conceito.get("conceitoMd"):
            lines.extend(["### 💡 O conceito em linguagem de gente", "", str(conceito["conceitoMd"]).strip(), ""])
        if conceito.get("vidaRealMd"):
            lines.extend(["### 🌍 Onde isso aparece na vida real", "", str(conceito["vidaRealMd"]).strip(), ""])
        if conceito.get("filosofiaMd"):
            pensador = f" — {conceito['pensadorTitulo']}" if conceito.get("pensadorTitulo") else ""
            lines.extend([f"### 🦉 Momento filosófico{pensador}", "", str(conceito["filosofiaMd"]).strip(), ""])

        dicas = q.get("dicas")
        if isinstance(dicas, list) and dicas:
            lines.extend(["### Dicas Progressivas (Sem Spoiler)", ""])
            for d in dicas:
                if isinstance(d, dict):
                    lines.append(f"- **Nível {d.get('nivel', '')} ({d.get('titulo', 'Dica')}):** {d.get('textoPt', '')}")
            lines.append("")

        # ── PARTE 3: RESOLUÇÃO COMPLETA & GABARITO (COM SPOILER) ──
        if no_spoiler:
            lines.extend([
                "---",
                "🛡️ **Modo Sem Spoiler ativo:** gabarito oficial, resolução passo a passo, autópsia das alternativas erradas e exercícios relâmpago foram omitidos de propósito.",
                f"Quando quiser liberar a resolução completa, acesse: {item.get('markdownUrl') or item.get('url')}",
                "",
            ])
        else:
            lines.extend(["## 🔓 Resolução Completa & Gabarito — Parte 2 (Com Spoiler)", ""])
            if derived_gabarito:
                lines.append(f"**Gabarito Oficial:** {derived_gabarito}\n")
            res_md = resolucao.get("resolucaoMd") or pos_acerto.get("solucaoCompletaPt")
            if res_md:
                lines.extend(["### 🧭 Resolução Comentada (Passo a Passo)", "", str(res_md).strip(), ""])
            if resolucao.get("autopsiaMd"):
                lines.extend(["### 🧟 Autópsia das alternativas erradas", "", str(resolucao["autopsiaMd"]).strip(), ""])
            if resolucao.get("sinceridadeMd"):
                lines.extend(["### 💬 Sinceridade de professor", "", str(resolucao["sinceridadeMd"]).strip(), ""])
            exs = resolucao.get("exerciciosRelampago")
            if isinstance(exs, list) and exs:
                lines.extend(["### 🏋️ Exercícios relâmpago", ""])
                for idx, ex_item in enumerate(exs, start=1):
                    if isinstance(ex_item, dict):
                        lines.append(f"{idx}. {ex_item.get('perguntaMd', '')}")
                        if ex_item.get("respostaMd"):
                            lines.append(f"   - **Resposta:** {ex_item['respostaMd']}")
                lines.append("")
            recap = resolucao.get("recapMd") or lesson.get("recapMd")
            if recap:
                lines.extend(["### 📌 Resumo Rápido", "", str(recap).strip(), ""])
            elif pos_acerto.get("dicaVidaRealPt"):
                lines.extend(["### Dica Prática", "", str(pos_acerto["dicaVidaRealPt"]).strip(), ""])
    else:
        lines.append("")
        if item.get("subtitle"):
            lines.extend([str(item["subtitle"]), ""])
        if item.get("body"):
            lines.append(str(item["body"]))
        elif item.get("description"):
            lines.append(str(item["description"]))
        if item.get("highlights"):
            lines.extend(["", "## Destaques", *[f"- {h}" for h in item["highlights"]]])
    return "\n".join(lines).strip() + "\n"


@router.get("/catalog", summary="Catálogo completo do portal Heiss-Lab para Agentes de IA")
async def get_knowledge_catalog(request: Request):
    _enforce_read_rate(request)
    catalog = _load_catalog()
    exam_counts = {ex: len(_load_exam_shard(ex)) for ex in sorted(_VALID_EXAMS)}
    return {
        "service": "Heiss-Lab Agent-Native Knowledge API",
        "origin": SITE_ORIGIN,
        "discovery": {
            "llmsTxt": f"{SITE_ORIGIN}/llms.txt",
            "llmsFullTxt": f"{SITE_ORIGIN}/llms-full.txt",
            "markdownRoot": f"{SITE_ORIGIN}/md/index.md",
            "questionsMarkdownIndex": f"{SITE_ORIGIN}/md/questoes/index.md",
            "sitemapIndex": f"{SITE_ORIGIN}/sitemap-index.xml",
            "agentCardA2A": f"{SITE_ORIGIN}/.well-known/agent-card.json",
            "openapi": f"{SITE_ORIGIN}/api/v1/openapi.json",
        },
        "counts": {
            "paginas": len(catalog.get("paginas") or []),
            "diario": len(catalog.get("diario") or []),
            "aulas": len(catalog.get("aulas") or []),
            "jogos": len(catalog.get("jogos") or []),
            "ferramentas": len(catalog.get("ferramentas") or []),
            "videos": len(catalog.get("videos") or []),
            "provas": len(catalog.get("provas") or []),
            "questoes": sum(exam_counts.values()),
            "questoesPorExame": exam_counts,
        },
        "paginas": [{"id": p["id"], "title": p["title"], "url": p.get("url"), "markdownUrl": p.get("markdownUrl")} for p in (catalog.get("paginas") or [])],
        "diario": [{"id": d["id"], "title": d["title"], "date": d.get("date"), "url": d.get("url"), "markdownUrl": d.get("markdownUrl")} for d in (catalog.get("diario") or [])],
        "aulas": [{"id": a["id"], "title": a["title"], "url": a.get("url"), "markdownUrl": a.get("markdownUrl"), "pdfUrl": a.get("pdfUrl")} for a in (catalog.get("aulas") or [])],
        "jogos": [{"id": g["id"], "title": g["title"], "url": g.get("url"), "markdownUrl": g.get("markdownUrl")} for g in (catalog.get("jogos") or [])],
        "ferramentas": [{"id": f["id"], "title": f["title"], "url": f.get("url"), "markdownUrl": f.get("markdownUrl")} for f in (catalog.get("ferramentas") or [])],
        "provas": catalog.get("provas") or [],
    }


def _load_vite_html_template() -> str:
    global _cached_html_template
    if _cached_html_template is not None:
        return _cached_html_template
    root = _resolve_static_root()
    if root:
        idx = os.path.join(root, "index.html")
        if os.path.isfile(idx):
            try:
                with open(idx, "r", encoding="utf-8") as fh:
                    _cached_html_template = fh.read()
                    return _cached_html_template
            except Exception:
                pass
    _cached_html_template = (
        "<!doctype html><html lang=\"pt-BR\"><head><meta charset=\"UTF-8\" />"
        "<!-- __HEISSLAB_SEO_HEAD_START__ --><!-- __HEISSLAB_SEO_HEAD_END__ -->"
        "</head><body><div id=\"root\"></div></body></html>"
    )
    return _cached_html_template


def _paragraphs_html(text: str) -> str:
    return "".join(
        f"<p>{html_lib.escape(p.strip())}</p>" for p in (text or "").replace("\r\n", "\n").split("\n\n") if p.strip()
    )


def _render_question_ssr_html(
    item: dict[str, Any],
    *,
    mode: str = "completo",
    view: str = "questao",
) -> str:
    ex = str(item.get("exam") or "enem")
    prova = str(item.get("prova") or "")
    qid = str(item.get("id") or "")
    ex_label, og_rel, icon_rel, accent = _EXAM_OG.get(ex, _EXAM_OG["enem"])
    no_spoiler = _is_no_spoiler_mode(mode)
    is_aula_view = (view or "questao").strip().lower() == "aula"

    q = item.get("question") or {}
    lesson = item.get("lesson") if isinstance(item.get("lesson"), dict) else {}
    conceito = lesson.get("conceito") if isinstance(lesson.get("conceito"), dict) else {}
    resolucao = lesson.get("resolucao") if isinstance(lesson.get("resolucao"), dict) else {}
    pos_acerto = q.get("posAcerto") if isinstance(q.get("posAcerto"), dict) else {}

    enunciado = str(q.get("enunciadoMarkdown") or q.get("enunciado") or "").strip()
    tema = str(q.get("temaTituloPt") or "Matemática").strip()
    alts = q.get("alternativas") if isinstance(q.get("alternativas"), list) else []
    derived_gabarito = str(q.get("gabarito") or "").strip()
    alts_li: list[str] = []
    for a in alts:
        if isinstance(a, dict):
            letra = str(a.get("letra") or "")
            texto = str(a.get("rotulo") or a.get("texto") or "")
            alts_li.append(f"<li><strong>{html_lib.escape(letra)})</strong> {html_lib.escape(texto)}</li>")
            if not derived_gabarito and a.get("correta") is True:
                derived_gabarito = f"{letra}) {texto}".strip()

    objetivo = str(lesson.get("objetivoPt") or "").strip()
    erro_derruba = str(lesson.get("erroMaisDerrubaPt") or "").strip()
    duracao_min = int(lesson.get("duracaoMin") or 15)
    abertura = str(conceito.get("aberturaMd") or "").strip()
    armadilha_md = str(conceito.get("armadilhaMd") or "").strip()
    conceito_md = str(conceito.get("conceitoMd") or "").strip()
    vida_real_md = str(conceito.get("vidaRealMd") or "").strip()
    filosofia_md = str(conceito.get("filosofiaMd") or "").strip()
    pensador = str(conceito.get("pensadorTitulo") or "").strip()

    raw_res = str(resolucao.get("resolucaoMd") or pos_acerto.get("solucaoCompletaPt") or "").strip()
    autopsia_md = str(resolucao.get("autopsiaMd") or "").strip()
    sinceridade_md = str(resolucao.get("sinceridadeMd") or "").strip()
    recap = str(resolucao.get("recapMd") or lesson.get("recapMd") or "").strip()
    exercicios = resolucao.get("exerciciosRelampago") if isinstance(resolucao.get("exerciciosRelampago"), list) else []
    dicas = q.get("dicas") if isinstance(q.get("dicas"), list) else []

    title_base = str(item.get("title") or f"{ex_label} {prova} · {qid}")
    title_suffix = "Aula Comentada Completa, Enunciado e Gabarito" if is_aula_view else "Enunciado, Aula Comentada, Gabarito e Resolução"
    page_title = f"{title_base} — {title_suffix} | Heiss-Lab"
    desc_clean = re.sub(r"\s+", " ", objetivo or enunciado)[:145].strip()
    page_desc = f"{title_base} ({tema}). {desc_clean}… Aula comentada bem-humorada (modo sem spoiler e resolução passo a passo), autópsia das erradas e gabarito."
    canonical = str(item.get("url") or f"{SITE_ORIGIN}/repositorio/{ex}/{prova}/{qid}")
    aula_url = str(item.get("aulaUrl") or f"{canonical}/aula")
    md_url = str(item.get("markdownUrl") or f"{SITE_ORIGIN}/md/questoes/{ex}/{prova}/{qid}.md")
    sem_spoiler_md_url = str(item.get("semSpoilerMarkdownUrl") or f"{SITE_ORIGIN}/md/questoes/{ex}/{prova}/{qid}/sem-spoiler.md")
    og_img = f"{SITE_ORIGIN}{og_rel}"

    graph: list[dict[str, Any]] = [
        {
            "@type": "QAPage",
            "@id": f"{canonical}#qapage",
            "url": canonical,
            "name": page_title,
            "inLanguage": "pt-BR",
            "mainEntity": {
                "@type": "Question",
                "name": title_base,
                "text": enunciado[:2000],
                "answerCount": 1,
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": (
                        f"Modo sem spoiler ativo. Objetivo: {objetivo}"
                        if no_spoiler
                        else f"Gabarito Oficial: {derived_gabarito}. {(recap or raw_res)[:1800]}".strip()
                    ),
                    "url": canonical,
                },
            },
        },
        {
            "@type": "LearningResource",
            "@id": f"{canonical}#aula",
            "name": f"Aula Comentada · {title_base}",
            "description": objetivo or page_desc,
            "url": aula_url,
            "inLanguage": "pt-BR",
            "learningResourceType": "Lesson Plan, Worked Example",
            "timeRequired": f"PT{duracao_min}M",
            "isAccessibleForFree": True,
            "about": tema,
            "author": {"@type": "Person", "name": "Augusto Heiss", "url": f"{SITE_ORIGIN}/sobre"},
        },
        {
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "Heiss-Lab", "item": f"{SITE_ORIGIN}/"},
                {"@type": "ListItem", "position": 2, "name": f"Repositório {ex_label}", "item": f"{SITE_ORIGIN}/repositorio/{ex}"},
                {"@type": "ListItem", "position": 3, "name": f"{ex_label} {prova}", "item": f"{SITE_ORIGIN}/repositorio/{ex}/{prova}"},
                {"@type": "ListItem", "position": 4, "name": title_base, "item": canonical},
            ],
        },
    ]
    jsonld_safe = json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False).replace("</", "<\\/")

    head_block = f"""<!-- __HEISSLAB_SEO_HEAD_START__ -->
  <link rel="icon" type="image/png" href="{html_lib.escape(icon_rel)}" />
  <link rel="canonical" href="{html_lib.escape(canonical)}" />
  <link rel="alternate" type="text/markdown" href="{html_lib.escape(md_url)}" title="{html_lib.escape(title_base)} (Markdown Completo)" />
  <link rel="alternate" type="text/markdown" href="{html_lib.escape(sem_spoiler_md_url)}" title="{html_lib.escape(title_base)} (Markdown Sem Spoiler)" />
  <link rel="alternate" type="text/markdown" href="{SITE_ORIGIN}/llms.txt" title="Heiss-Lab LLMs Index" />
  <title>{html_lib.escape(page_title)}</title>
  <meta name="description" content="{html_lib.escape(page_desc)}" />
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
  <meta property="og:type" content="article" />
  <meta property="og:url" content="{html_lib.escape(canonical)}" />
  <meta property="og:site_name" content="Heiss-Lab · Matemática Soberana &amp; IA" />
  <meta property="og:locale" content="pt_BR" />
  <meta property="og:title" content="{html_lib.escape(page_title)}" />
  <meta property="og:description" content="{html_lib.escape(page_desc)}" />
  <meta property="og:image" content="{html_lib.escape(og_img)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="{html_lib.escape(page_title)}" />
  <meta name="twitter:description" content="{html_lib.escape(page_desc)}" />
  <meta name="twitter:image" content="{html_lib.escape(og_img)}" />
  <script id="route-schema-jsonld" type="application/ld+json">{jsonld_safe}</script>
  <!-- __HEISSLAB_SEO_HEAD_END__ -->"""

    dicas_html = "".join(
        f"<li><strong>{html_lib.escape(str(d.get('titulo') or 'Dica'))}:</strong> {html_lib.escape(str(d.get('textoPt') or ''))}</li>"
        for d in dicas
        if isinstance(d, dict)
    )
    exs_html = "".join(
        f"<li><p>{html_lib.escape(str(e.get('perguntaMd') or ''))}</p>"
        + (f"<p><strong>Resposta:</strong> {html_lib.escape(str(e['respostaMd']))}</p>" if e.get("respostaMd") else "")
        + "</li>"
        for e in exercicios
        if isinstance(e, dict)
    )
    phil_heading = f"🦉 Momento filosófico — {html_lib.escape(pensador)}" if pensador else "🦉 Momento filosófico"

    spoiler_section = ""
    if not no_spoiler:
        spoiler_section = f"""
    <section data-aula-layer="com-spoiler">
      <h2>🔓 Parte 2 da Aula — Resolução Completa &amp; Gabarito (Com Spoiler)</h2>
      {f"<p><strong>Gabarito Oficial:</strong> {html_lib.escape(derived_gabarito)}</p>" if derived_gabarito else ""}
      {f"<h3>🧭 Resolução passo a passo</h3>{_paragraphs_html(raw_res)}" if raw_res else ""}
      {f"<h3>🧟 Autópsia das alternativas erradas</h3>{_paragraphs_html(autopsia_md)}" if autopsia_md else ""}
      {f"<h3>💬 Sinceridade de professor</h3>{_paragraphs_html(sinceridade_md)}" if sinceridade_md else ""}
      {f"<h3>🏋️ Exercícios relâmpago</h3><ol>{exs_html}</ol>" if exs_html else ""}
      {f"<h3>📌 Resumo rápido</h3>{_paragraphs_html(recap)}" if recap else ""}
    </section>"""
    else:
        spoiler_section = f"""
    <section data-aula-layer="spoiler-hidden">
      <h2>🛡️ Modo Sem Spoiler Ativo</h2>
      <p>Gabarito oficial, resolução passo a passo e autópsia das erradas ocultados de propósito. <a href="{html_lib.escape(canonical)}">Abrir versão completa com gabarito</a>.</p>
    </section>"""

    body_html = f"""<article data-seo-prerender="true" data-fulltext="question" data-aula-complete="true" style="max-width:920px;margin:0 auto;padding:40px 20px;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif">
    <header>
      <p style="color:{html_lib.escape(accent)};font-size:12px;font-weight:700;text-transform:uppercase">{html_lib.escape(ex_label)} {html_lib.escape(prova)} · {html_lib.escape(tema)} · ⏱️ {duracao_min} min</p>
      <h1>{html_lib.escape(title_base)}</h1>
      <p><a href="/repositorio/{html_lib.escape(ex)}/{html_lib.escape(prova)}">← Todas as questões de {html_lib.escape(ex_label)} {html_lib.escape(prova)}</a> · <a href="{html_lib.escape(aula_url)}">Abrir na aba da Aula</a> · <a href="{html_lib.escape(md_url)}">Markdown Completo (.md)</a> · <a href="{html_lib.escape(sem_spoiler_md_url)}">Markdown Sem Spoiler (.md)</a></p>
    </header>
    <section><h2>Enunciado</h2>{_paragraphs_html(enunciado)}</section>
    {f"<section><h2>Alternativas</h2><ul>{''.join(alts_li)}</ul></section>" if alts_li else ""}
    <section data-aula-layer="sem-spoiler">
      <h2>🎓 Parte 1 da Aula — Explicação Bem-Humorada (Modo Sem Spoiler)</h2>
      {f"<p><strong>Objetivo da aula:</strong> {html_lib.escape(objetivo)}</p>" if objetivo else ""}
      {f"<p><strong>Erro que mais derruba:</strong> {html_lib.escape(erro_derruba)}</p>" if erro_derruba else ""}
      {f"<h3>🎬 Abertura — o gancho</h3>{_paragraphs_html(abertura)}" if abertura else ""}
      {f"<h3>🕵️ A armadilha da questão</h3>{_paragraphs_html(armadilha_md)}" if armadilha_md else ""}
      {f"<h3>💡 O conceito em linguagem de gente</h3>{_paragraphs_html(conceito_md)}" if conceito_md else ""}
      {f"<h3>🌍 Onde isso aparece na vida real</h3>{_paragraphs_html(vida_real_md)}" if vida_real_md else ""}
      {f"<h3>{phil_heading}</h3>{_paragraphs_html(filosofia_md)}" if filosofia_md else ""}
      {f"<h3>Dicas Progressivas (Sem Spoiler)</h3><ul>{dicas_html}</ul>" if dicas_html else ""}
    </section>{spoiler_section}
  </article>"""

    tpl = _load_vite_html_template()
    tpl = re.sub(
        r"<!-- __HEISSLAB_SEO_HEAD_START__ -->[\s\S]*?<!-- __HEISSLAB_SEO_HEAD_END__ -->",
        lambda _: head_block,
        tpl,
        count=1,
    )
    tpl = re.sub(
        r"<div id=\"root\">[\s\S]*?</div>(\s*(?:<script|</body>))",
        lambda m: f'<div id="root">{body_html}</div>{m.group(1)}',
        tpl,
        count=1,
    )
    if body_html not in tpl:
        tpl = tpl.replace('<div id="root"></div>', f'<div id="root">{body_html}</div>', 1)
    return tpl


@router.get("/md/questao/{exame}/{prova}/{item_id}/sem-spoiler", summary="Espelho Markdown (.md) ESTRITAMENTE SEM SPOILER de qualquer questão + aula")
async def get_question_markdown_sem_spoiler(exame: str, prova: str, item_id: str, request: Request):
    _enforce_read_rate(request)
    item = get_question_record_by_path(exame, prova, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Questão não encontrada no acervo.")
    return Response(
        content=format_item_markdown(item, mode="sem-spoiler"),
        media_type="text/markdown; charset=utf-8",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@router.get("/md/questao/{exame}/{prova}/{item_id}/aula", summary="Espelho Markdown (.md) da aula comentada completa de qualquer questão")
async def get_question_markdown_aula(
    exame: str,
    prova: str,
    item_id: str,
    request: Request,
    mode: str = Query(default="completo", description="Modo: completo ou sem-spoiler"),
):
    _enforce_read_rate(request)
    item = get_question_record_by_path(exame, prova, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Questão não encontrada no acervo.")
    return Response(
        content=format_item_markdown(item, mode=mode),
        media_type="text/markdown; charset=utf-8",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@router.get("/md/questao/{exame}/{prova}/{item_id:path}", summary="Espelho Markdown (.md) completo de qualquer uma das 1.452 questões + aula humorada")
async def get_question_markdown_mirror(
    exame: str,
    prova: str,
    item_id: str,
    request: Request,
    mode: str = Query(default="completo", description="Modo: completo ou sem-spoiler"),
):
    _enforce_read_rate(request)
    raw_tail = (item_id or "").strip().strip("/")
    resolved_mode = mode
    clean_id = raw_tail
    if raw_tail.endswith("/sem-spoiler.md") or raw_tail.endswith("/sem-spoiler"):
        clean_id = raw_tail.rsplit("/", 1)[0]
        resolved_mode = "sem-spoiler"
    elif raw_tail.endswith("/aula.md") or raw_tail.endswith("/aula"):
        clean_id = raw_tail.rsplit("/", 1)[0]
    item = get_question_record_by_path(exame, prova, clean_id)
    if not item:
        raise HTTPException(status_code=404, detail="Questão não encontrada no acervo.")
    return Response(
        content=format_item_markdown(item, mode=resolved_mode),
        media_type="text/markdown; charset=utf-8",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@router.get("/ssr/questao/{exame}/{prova}/{item_id}", summary="HTML Full-Text SSR (QAPage + LearningResource JSON-LD + Aula Humorada Completa)")
async def get_question_ssr_page(
    exame: str,
    prova: str,
    item_id: str,
    request: Request,
    view: str = Query(default="questao", description="Visualização inicial: questao ou aula"),
    mode: str = Query(default="completo", description="Modo: completo ou sem-spoiler"),
):
    _enforce_read_rate(request)
    item = get_question_record_by_path(exame, prova, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Questão não encontrada no acervo.")
    return Response(
        content=_render_question_ssr_html(item, mode=mode, view=view),
        media_type="text/html; charset=utf-8",
        headers={
            "Cache-Control": "public, max-age=3600",
            "Link": f'<{item["markdownUrl"]}>; rel="alternate"; type="text/markdown", <{item["semSpoilerMarkdownUrl"]}>; rel="alternate"; type="text/markdown"',
        },
    )


@router.get("/search", summary="Busca full-text determinística (<15ms, 0 tokens) em todo o Heiss-Lab e nas 1.452 aulas")
async def search_knowledge_endpoint(
    request: Request,
    q: str = Query(default="", max_length=200, description="Palavras-chave, frase, pensador ou referência (ex: 'ENEM 2023 questao 136', 'Blaise Pascal', 'Guerra da Ascensao')"),
    type: str = Query(default="all", description="Filtro de tipo: all, pagina, diario, aula, questao, jogo, ferramenta, video"),
    exam: Optional[str] = Query(default=None, description="Filtro de exame para questões: enem, senai, etec"),
    year: Optional[int] = Query(default=None, ge=2000, le=2035, description="Ano opcional do exame"),
    limit: int = Query(default=10, ge=1, le=30),
    format: str = Query(default="json", description="Formato: json ou markdown"),
):
    _enforce_read_rate(request)
    res = search_knowledge_records(q=q, item_type=type, exam=exam, year=year, limit=limit)
    if (format or "json").strip().lower() in ("md", "markdown", "text"):
        return Response(content=format_search_markdown(res), media_type="text/markdown; charset=utf-8")
    return res


@router.get("/item/{item_type}/{item_id}", summary="Leitura integral (JSON ou Markdown) com suporte a mode=completo|sem-spoiler")
async def get_knowledge_item_endpoint(
    item_type: str,
    item_id: str,
    request: Request,
    format: str = Query(default="json", description="Formato: json ou markdown"),
    mode: str = Query(default="completo", description="Para questões: completo (sem spoiler + com spoiler) ou sem-spoiler"),
):
    _enforce_read_rate(request)
    item = get_knowledge_item_record(item_type, item_id)
    if not item:
        raise HTTPException(status_code=404, detail=f"Item '{item_type}/{item_id}' não encontrado no acervo.")
    if (format or "json").strip().lower() in ("md", "markdown", "text"):
        return Response(content=format_item_markdown(item, mode=mode), media_type="text/markdown; charset=utf-8")
    if _is_no_spoiler_mode(mode):
        return strip_spoiler_from_item(item)
    return item
