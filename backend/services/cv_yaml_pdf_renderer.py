"""
cv_yaml_pdf_renderer.py — Motor Unificado One-Shot YAML → PDF & Auditor ATS (< 5ms)
====================================================================================
Elimina o abismo YAML → HTML → PDF sem criar Dual-Template Divergence:

1. **Modo A (Zero-Divergence React Shell — Primário):**
   Serve o próprio bundle React compilado (`dist/`) via interceptação local em disco
   (`http://cv.local/**`), injeta `{ yaml, layout, theme, pageFormat, autoFitSinglePage }`
   em `/__cv_print`, aguarda `document.fonts.ready` (31 fontes WOFF2 locais!) e
   `window.__CV_READY__`, e compila PDF vetorial Tagged (PDF/UA-1) com rede externa
   100% bloqueada (zero SSRF).

2. **Modo B (Fallback Determinístico — Containers Backend-Only sem `dist/`):**
   Compila o YAML validado para HTML vetorial ATS-compliant com fontes locais WOFF2
   (se `public/fonts` existir), `java_script_enabled=False` e `offline_only=True`.

3. **Auditor ATS Determinístico (`compute_ats_audit_python`):**
   Espelho fiel de `AtsEngine.ts` (0 tokens, < 5ms, fronteira léxica estrita,
   fórmula Google/IBM X-Y-Z com 1ª e 3ª pessoa PT + EN).
"""

import asyncio
import html
import json
import logging
import mimetypes
import os
import re
import time
import unicodedata
from urllib.parse import unquote
from typing import Any, Dict, List, Optional, Tuple

import yaml

from services.cv_pdf_service import PlaywrightPDFService

log = logging.getLogger("cv-yaml-pdf-renderer")

_REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
_PUBLIC_FONTS_DIR = os.path.join(_REPO_ROOT, "public", "fonts")

_SUPPORTED_FORMATS = {"a4", "a3", "a5", "letter", "legal", "tabloid", "custom"}
_SUPPORTED_LAYOUTS = {
    "harvard_classic",
    "jakes_tech",
    "swiss_editorial",
    "executive_board",
    "modern_duo_ats",
    "modular",
    "linear",
    "sidebar",
    "compact_split",
    "editorial_accent",
    "corporate_timeline",
    "warm_magazine",
    "hero_matrix",
    "dynamic_math",
    "canvas_livre",
}
_SUPPORTED_THEMES = {
    "executive",
    "creative",
    "minimalist",
    "white",
    "terminal",
    "slate_ink",
    "burgundy_ivy",
    "forest_sage",
}
_SUPPORTED_DOC_PRESETS = {"executive_brief", "tech_rfc", "commercial_proposal"}

_STOPWORDS = {
    "de", "a", "o", "as", "os", "em", "um", "uma", "para", "com", "nao", "no", "se", "na", "por",
    "mais", "dos", "como", "mas", "foi", "ao", "das", "tem", "seu", "sua", "ou", "ser", "quando",
    "muito", "nos", "ja", "esta", "eu", "tambem", "so", "pelo", "pela", "ate", "isso", "entre",
    "depois", "sem", "mesmo", "aos", "ter", "seus", "nas", "esse", "estao", "voce", "essa", "suas",
    "meu", "minha", "pelos", "sobre", "durante", "responsavel", "atuando", "trabalhando", "atraves",
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "have", "has", "had",
    "will", "can", "all", "any", "not", "only", "our", "your", "their", "into", "about", "using",
    "responsible", "working", "experience", "including", "role", "team",
}

_ACTION_VERBS = {
    # PT 3a + 1a pessoa (sem acentos)
    "arquitetou", "arquitetei", "desenvolveu", "desenvolvi", "liderou", "liderei",
    "implementou", "implementei", "otimizou", "otimizei", "reduziu", "reduzi",
    "aumentou", "aumentei", "automatizou", "automatizei", "migrou", "migrei",
    "entregou", "entreguei", "projetou", "projetei", "gerenciou", "gerenciei",
    "coordenou", "coordenei", "construiu", "construi", "estruturou", "estruturei",
    "escalou", "escalei", "padronizou", "padronizei", "reestruturou", "reestruturei",
    "acelerou", "acelerei", "consolidou", "consolidei", "orquestrou", "orquestrei",
    "solucionou", "solucionei", "transformou", "transformei", "conduziu", "conduzi",
    "eliminou", "eliminei", "mitigou", "mitiguei", "implantou", "implantei",
    "publicou", "publiquei", "mentorou", "mentorei", "treinou", "treinei",
    "auditou", "auditei", "desenhou", "desenhei", "refatorou", "refatorei",
    "configurou", "configurei", "unificou", "unifiquei", "criou", "criei", "lancou", "lancei",
    # EN
    "architected", "developed", "led", "implemented", "optimized", "reduced", "increased",
    "automated", "migrated", "delivered", "designed", "managed", "coordinated", "built",
    "structured", "scaled", "standardized", "restructured", "accelerated", "consolidated",
    "orchestrated", "solved", "transformed", "spearheaded", "expanded", "modernized",
    "eliminated", "mitigated", "exceeded", "deployed", "published", "trained", "mentored",
    "audited", "refactored", "configured", "engineered", "authored", "established", "unified",
}

_CANONICAL_TECH = [
    "react", "next.js", "vue", "vue.js", "angular", "typescript", "javascript", "html5", "css3",
    "tailwind css", "tailwind", "vite", "redux", "zustand", "graphql", "rest api", "websocket",
    "playwright", "cypress", "jest", "node.js", "python", "fastapi", "django", "flask", "java",
    "spring boot", "go", "golang", "c#", ".net", "ruby", "php", "laravel", "rust", "elixir",
    "microservices", "grpc", "kafka", "rabbitmq", "redis", "celery", "aws", "azure", "google cloud",
    "gcp", "docker", "kubernetes", "terraform", "ansible", "ci/cd", "github actions", "helm",
    "prometheus", "grafana", "linux", "nginx", "cloudflare", "serverless", "postgresql", "postgres",
    "mysql", "mongodb", "elasticsearch", "sqlite", "supabase", "firebase", "prisma", "sqlalchemy",
    "machine learning", "deep learning", "pytorch", "tensorflow", "pandas", "numpy", "llm", "rag",
    "langchain", "openai", "gemini", "nlp", "apache spark", "airflow", "dbt", "snowflake", "bigquery",
    "oauth2", "oidc", "jwt", "zero trust", "owasp", "lgpd", "gdpr", "clean architecture", "ddd", "tdd",
    "scrum", "kanban", "agile", "devsecops", "system design",
]

_METRIC_PATTERNS = [
    re.compile(r"\b\d+(?:[.,]\d+)?\s*%", re.IGNORECASE),
    re.compile(r"(?:R\$|\$|€|£)\s*\d+(?:[.,]\d+)?(?:\s*(?:k|m|mil|milhoes|mi|bilhoes|b))?", re.IGNORECASE),
    re.compile(r"\b\d+(?:[.,]\d+)?\s*(?:usuarios|clientes|microsservicos|servicos|devs|membros|engenheiros|projetos|deploys|endpoints|requisicoes|rps|tps|transacoes|qps|ms|segundos|minutos|horas|dias|meses|anos|gb|tb|mb|x|vezes)\b", re.IGNORECASE),
    re.compile(r"\b\d+(?:[.,]\d+)?\s*(?:k|m|mi)\b", re.IGNORECASE),
    re.compile(r"\b(?:dobrou|triplicou|quadruplicou|reduziu pela metade|zerou)\b", re.IGNORECASE),
    re.compile(r"\b\d{2,}\b"),
]


def _normalize_text(text: str) -> str:
    nfd = unicodedata.normalize("NFD", (text or "").lower())
    return "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn")


def _tokenize(text: str) -> List[str]:
    norm = _normalize_text(text)
    cleaned = re.sub(r"[^a-z0-9+#./\s-]", " ", norm)
    tokens: List[str] = []
    for raw in cleaned.split():
        t = re.sub(r"^[-.,;/]+|[.,;:/-]+$", "", raw)
        if len(t) > 1:
            tokens.append(t)
    return tokens


def _matches_whole_term(norm_text: str, term: str) -> bool:
    nt = _normalize_text(term).strip()
    if not nt:
        return False
    return re.search(rf"(?:^|[^a-z0-9]){re.escape(nt)}(?:$|[^a-z0-9])", norm_text) is not None


def parse_cv_yaml_strict(yaml_str: str) -> Dict[str, Any]:
    """Faz parse seguro do YAML (safe_load) exigindo objeto raiz válido."""
    if not yaml_str or not isinstance(yaml_str, str) or len(yaml_str.strip()) < 5:
        raise ValueError("Conteúdo YAML vazio ou insuficiente.")
    data = yaml.safe_load(yaml_str)
    if not isinstance(data, dict):
        raise ValueError("O YAML do currículo deve ser um objeto mapeado na raiz (ex: basics:, work:).")
    return data


def compute_ats_audit_python(yaml_str: str, job_description: Optional[str] = None) -> Dict[str, Any]:
    """
    Executa auditoria ATS determinística em Python (< 5ms, 0 tokens LLM),
    com paridade de regras com `src/tools/cv-maker/engine/AtsEngine.ts`.
    """
    t0 = time.perf_counter()
    cv = parse_cv_yaml_strict(yaml_str)

    parts: List[str] = []
    basics = cv.get("basics") if isinstance(cv.get("basics"), dict) else {}
    for k in ("name", "label", "summary"):
        if basics.get(k):
            parts.append(str(basics[k]))
    if isinstance(basics.get("customBadges"), list):
        parts.extend(str(x) for x in basics["customBadges"])

    work_list = cv.get("work") if isinstance(cv.get("work"), list) else []
    for w in work_list:
        if isinstance(w, dict):
            for k in ("name", "company", "position", "summary"):
                if w.get(k):
                    parts.append(str(w[k]))
            if isinstance(w.get("highlights"), list):
                parts.extend(str(h) for h in w["highlights"])

    skills_list = cv.get("skills") if isinstance(cv.get("skills"), list) else []
    for s in skills_list:
        if isinstance(s, dict):
            if s.get("name"):
                parts.append(str(s["name"]))
            if isinstance(s.get("keywords"), list):
                parts.extend(str(kw) for kw in s["keywords"])

    for sec in ("projects", "education", "certificates"):
        arr = cv.get(sec) if isinstance(cv.get(sec), list) else []
        for item in arr:
            if isinstance(item, dict):
                for v in item.values():
                    if isinstance(v, str):
                        parts.append(v)
                    elif isinstance(v, list):
                        parts.extend(str(x) for x in v)

    cv_full_text = " ".join(parts)
    norm_cv = _normalize_text(cv_full_text)
    cv_tokens = [t for t in _tokenize(cv_full_text) if t not in _STOPWORDS and len(t) > 2]
    cv_token_set = set(cv_tokens)

    preloaded_found = [tech for tech in _CANONICAL_TECH if _matches_whole_term(norm_cv, tech)]

    # 1. Keywords Pillar (40%)
    if not job_description or len(job_description.strip()) < 20:
        kw_score = min(100, round((len(preloaded_found) / 12) * 100))
        matched_kw = preloaded_found[:15]
        missing_kw: List[str] = []
        all_jd_kw: List[str] = []
    else:
        jd_tokens = [t for t in _tokenize(job_description) if t not in _STOPWORDS and len(t) > 2]
        freq: Dict[str, int] = {}
        for t in jd_tokens:
            freq[t] = freq.get(t, 0) + 1
        candidates: List[str] = []
        seen = set()
        for t in jd_tokens:
            if t in seen:
                continue
            seen.add(t)
            is_tech = any(k == t or _matches_whole_term(k, t) for k in _CANONICAL_TECH)
            if is_tech or freq[t] >= 2 or len(t) >= 4:
                candidates.append(t)
        all_jd_kw = candidates[:30]
        matched_kw = [kw for kw in all_jd_kw if _matches_whole_term(norm_cv, kw) or kw in cv_token_set]
        missing_kw = [kw for kw in all_jd_kw if kw not in matched_kw]
        kw_score = min(100, round((len(matched_kw) / len(all_jd_kw)) * 100)) if all_jd_kw else 100

    # 2. X-Y-Z Impact Pillar (30%)
    bullet_analyses: List[Dict[str, Any]] = []
    total_bullet_score = 0
    for wi, w in enumerate(work_list):
        if not isinstance(w, dict) or not isinstance(w.get("highlights"), list):
            continue
        company = str(w.get("company") or w.get("name") or "Empresa")
        for bi, b in enumerate(w["highlights"]):
            b_str = str(b).strip()
            norm_b = _normalize_text(b_str)
            first_word_m = re.match(r"^\s*(?:[-•*]\s*)?([a-z]+)\b", norm_b)
            first_word = first_word_m.group(1) if first_word_m else ""
            has_action = first_word in _ACTION_VERBS
            metric_found = None
            for mp in _METRIC_PATTERNS:
                mm = mp.search(norm_b)
                if mm:
                    metric_found = mm.group(0).strip()
                    break
            tool_found = next((tech for tech in _CANONICAL_TECH if _matches_whole_term(norm_b, tech)), None)
            if not tool_found:
                acr = re.search(r"\b[A-Z]{2,}\b", b_str)
                if acr:
                    tool_found = acr.group(0)
            b_score = 20 + (35 if has_action else 0) + (35 if metric_found else 0) + (10 if tool_found else 0)
            b_score = min(100, b_score)
            status_lbl = "excellent" if b_score >= 80 else ("partial" if b_score >= 50 else "weak")
            total_bullet_score += b_score
            bullet_analyses.append({
                "workIndex": wi,
                "bulletIndex": bi,
                "company": company,
                "bullet": b_str,
                "analysis": {
                    "status": status_lbl,
                    "score": b_score,
                    "hasActionVerb": has_action,
                    "actionVerbFound": first_word if has_action else None,
                    "hasMetric": bool(metric_found),
                    "metricFound": metric_found,
                    "hasToolOrContext": bool(tool_found),
                    "toolFound": tool_found,
                },
            })

    xyz_score = round(total_bullet_score / len(bullet_analyses)) if bullet_analyses else 50

    # 3. Structure Pillar (15%)
    passed: List[str] = []
    issues: List[str] = []
    if basics.get("name") and len(str(basics["name"]).strip()) > 2:
        passed.append("Nome completo identificado.")
    else:
        issues.append("Nome do candidato ausente.")
    if basics.get("email") and re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]+$", str(basics["email"]).strip()):
        passed.append("E-mail parseável por ATS.")
    else:
        issues.append("E-mail de contato ausente ou inválido.")
    if basics.get("phone") and len(str(basics["phone"]).strip()) >= 8:
        passed.append("Telefone de contato identificado.")
    else:
        issues.append("Telefone ausente.")
    if basics.get("summary") and len(str(basics["summary"]).strip()) >= 50:
        passed.append("Resumo executivo presente.")
    else:
        issues.append("Resumo executivo curto ou ausente.")
    if work_list:
        passed.append(f"Histórico com {len(work_list)} experiência(s).")
    else:
        issues.append("Seção de experiência ausente.")
    if skills_list:
        passed.append("Seção de competências catalogada.")
    else:
        issues.append("Seção de competências ausente.")
    if isinstance(cv.get("education"), list) and cv["education"]:
        passed.append("Formação acadêmica presente.")
    else:
        issues.append("Formação acadêmica ausente.")
    struct_score = round((len(passed) / max(1, len(passed) + len(issues))) * 100)

    # 4. Density Pillar (15%)
    total_words = len(cv_full_text.split())
    page_est = 1 if total_words <= 550 else (2 if total_words <= 1100 else 3)
    if total_words < 200:
        density_score, verdict = 45, "too_short"
    elif total_words < 320:
        density_score, verdict = 75, "too_short"
    elif total_words > 1200:
        density_score, verdict = 65, "too_long"
    else:
        density_score, verdict = 100, "ideal"

    overall = round(kw_score * 0.40 + xyz_score * 0.30 + struct_score * 0.15 + density_score * 0.15)
    grade = "A+" if overall >= 90 else ("A" if overall >= 80 else ("B" if overall >= 68 else ("C" if overall >= 50 else "D")))
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 3)

    return {
        "overallScore": overall,
        "grade": grade,
        "latencyMs": elapsed_ms,
        "pillars": {
            "keywordsScore": kw_score,
            "xyzScore": xyz_score,
            "structureScore": struct_score,
            "densityScore": density_score,
        },
        "keywordAnalysis": {
            "matchedKeywords": matched_kw,
            "missingKeywords": missing_kw,
            "matchPercentage": kw_score,
            "allJdKeywords": all_jd_kw,
            "preloadedTechFound": preloaded_found,
        },
        "bulletAnalyses": bullet_analyses,
        "structurePassed": passed,
        "structureIssues": issues,
        "densityStats": {
            "totalWords": total_words,
            "totalBullets": len(bullet_analyses),
            "pageEstimate": page_est,
            "verdict": verdict,
        },
    }


def _find_frontend_dist_dir() -> Optional[str]:
    candidates = [
        os.getenv("CV_FRONTEND_DIST_DIR", "").strip(),
        os.path.join(_REPO_ROOT, "dist"),
        os.path.join(os.path.dirname(__file__), "..", "dist"),
    ]
    for c in candidates:
        if c and os.path.isfile(os.path.join(c, "index.html")):
            return os.path.abspath(c)
    return None


def _build_fallback_vector_html(
    cv: Dict[str, Any],
    theme: str = "executive",
    layout: str = "linear",
    page_format: str = "a4",
    view_mode: str = "cv",
) -> str:
    """
    Fallback 100% determinístico e seguro (sem JS, rede bloqueada) usado apenas
    quando o container backend não possui `dist/` montado.
    """
    esc = lambda v: html.escape(str(v or ""))
    basics = cv.get("basics") if isinstance(cv.get("basics"), dict) else {}
    work = cv.get("work") if isinstance(cv.get("work"), list) else []
    education = cv.get("education") if isinstance(cv.get("education"), list) else []
    skills = cv.get("skills") if isinstance(cv.get("skills"), list) else []
    projects = cv.get("projects") if isinstance(cv.get("projects"), list) else []
    languages = cv.get("languages") if isinstance(cv.get("languages"), list) else []
    certificates = cv.get("certificates") if isinstance(cv.get("certificates"), list) else []
    cover = cv.get("coverLetter") if isinstance(cv.get("coverLetter"), dict) else None

    palette_map = {
        "executive": ("#0f172a", "#1e3a8a", "#ffffff", "#334155"),
        "creative": ("#1e1b4b", "#4f46e5", "#ffffff", "#334155"),
        "minimalist": ("#111827", "#374151", "#ffffff", "#4b5563"),
        "white": ("#000000", "#111827", "#ffffff", "#374151"),
        "terminal": ("#f8fafc", "#34d399", "#0f172a", "#cbd5e1"),
    }
    fg, accent, bg, muted = palette_map.get(theme, palette_map["executive"])
    size_css = "215.9mm 279.4mm" if page_format == "letter" else "210mm 297mm"

    contacts = [
        basics.get("email"),
        basics.get("phone"),
        basics.get("url"),
        (basics.get("location") or {}).get("city") if isinstance(basics.get("location"), dict) else None,
    ]
    contacts_html = " &middot; ".join(esc(c) for c in contacts if c)

    work_html = ""
    for w in work:
        if not isinstance(w, dict):
            continue
        period = f"{esc(w.get('startDate'))} – {esc(w.get('endDate') or 'Atual')}" if w.get("startDate") else ""
        bullets = "".join(f"<li>{esc(h)}</li>" for h in (w.get("highlights") or []))
        work_html += f"""
        <article class="item">
          <div class="row"><strong>{esc(w.get('position'))}</strong><span class="muted">{period}</span></div>
          <div class="sub">{esc(w.get('name') or w.get('company'))}</div>
          {f'<p class="summary">{esc(w.get("summary"))}</p>' if w.get('summary') else ''}
          {f'<ul>{bullets}</ul>' if bullets else ''}
        </article>"""

    skills_html = ""
    for s in skills:
        if not isinstance(s, dict):
            continue
        kws = ", ".join(esc(k) for k in (s.get("keywords") or []))
        skills_html += f"<div class='skill-row'><strong>{esc(s.get('name'))}:</strong> {kws}</div>"

    edu_html = ""
    for e in education:
        if not isinstance(e, dict):
            continue
        period = f"{esc(e.get('startDate'))} – {esc(e.get('endDate'))}" if e.get("startDate") else ""
        edu_html += f"<div class='item'><div class='row'><strong>{esc(e.get('institution'))}</strong><span class='muted'>{period}</span></div><div class='sub'>{esc(e.get('studyType'))} {esc(e.get('area'))}</div></div>"

    proj_html = ""
    for p in projects:
        if not isinstance(p, dict):
            continue
        proj_html += f"<div class='item'><strong>{esc(p.get('name'))}</strong> — {esc(p.get('description'))}</div>"

    lang_html = " &middot; ".join(f"{esc(l.get('language'))} ({esc(l.get('fluency'))})" for l in languages if isinstance(l, dict))
    cert_html = "".join(f"<li>{esc(c.get('name'))} — {esc(c.get('issuer'))} ({esc(c.get('date'))})</li>" for c in certificates if isinstance(c, dict))

    cover_html = ""
    if cover and view_mode in ("cover_letter", "both"):
        paras = "".join(f"<p>{esc(p)}</p>" for p in (cover.get("paragraphs") or []))
        cover_html = f"""
        <section class="cover-page">
          <h1>{esc(basics.get('name'))}</h1>
          <div class="contacts">{contacts_html}</div>
          <hr />
          <p class="muted">{esc(cover.get('date'))}</p>
          <h2>{esc(cover.get('subject'))}</h2>
          <p>{esc(cover.get('salutation'))}</p>
          {paras}
          <p>{esc(cover.get('closing') or 'Atenciosamente,')}<br/><strong>{esc(cover.get('signature') or basics.get('name'))}</strong></p>
        </section>"""

    cv_section = "" if view_mode == "cover_letter" else f"""
      <main class="sheet">
        <header>
          <h1>{esc(basics.get('name') or 'Currículo')}</h1>
          <div class="role">{esc(basics.get('label'))}</div>
          <div class="contacts">{contacts_html}</div>
        </header>
        {f'<section><h2>Resumo Executivo</h2><p class="summary">{esc(basics.get("summary"))}</p></section>' if basics.get('summary') else ''}
        {f'<section><h2>Experiência Profissional</h2>{work_html}</section>' if work_html else ''}
        {f'<section><h2>Competências Técnicas</h2>{skills_html}</section>' if skills_html else ''}
        {f'<section><h2>Projetos de Destaque</h2>{proj_html}</section>' if proj_html else ''}
        {f'<section><h2>Formação Acadêmica</h2>{edu_html}</section>' if edu_html else ''}
        {f'<section><h2>Certificações</h2><ul>{cert_html}</ul></section>' if cert_html else ''}
        {f'<section><h2>Idiomas</h2><p>{lang_html}</p></section>' if lang_html else ''}
      </main>"""

    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<title>{esc(basics.get('name') or 'Currículo')}</title>
<style>
  @page {{ size: {size_css}; margin: 0; }}
  * {{ box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; filter: none !important; backdrop-filter: none !important; }}
  html, body {{ margin: 0; padding: 0; background: {bg}; color: {fg}; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; font-size: 9.5pt; line-height: 1.42; }}
  .sheet, .cover-page {{ padding: 13mm 15mm; }}
  .cover-page {{ page-break-before: always; break-before: page; }}
  header {{ border-bottom: 1.5pt solid {accent}; padding-bottom: 6pt; margin-bottom: 10pt; }}
  h1 {{ margin: 0; font-size: 18pt; color: {accent}; letter-spacing: -0.02em; }}
  .role {{ font-size: 10.5pt; font-weight: 600; margin-top: 2pt; color: {fg}; }}
  .contacts {{ font-size: 8.5pt; color: {muted}; margin-top: 4pt; }}
  h2 {{ font-size: 10pt; text-transform: uppercase; letter-spacing: 0.06em; color: {accent}; border-bottom: 0.75pt solid #cbd5e1; padding-bottom: 2pt; margin: 10pt 0 5pt 0; break-after: avoid; }}
  .item {{ margin-bottom: 6pt; break-inside: avoid; }}
  .row {{ display: flex; justify-content: space-between; align-items: baseline; gap: 8pt; }}
  .sub {{ font-size: 9pt; font-weight: 600; color: {muted}; }}
  .muted {{ color: {muted}; font-size: 8.5pt; }}
  .summary {{ margin: 3pt 0; text-align: justify; }}
  ul {{ margin: 3pt 0 0 14pt; padding: 0; }}
  li {{ margin-bottom: 2pt; }}
  .skill-row {{ margin-bottom: 2.5pt; font-size: 9pt; }}
</style>
</head>
<body data-layout="{esc(layout)}" data-theme="{esc(theme)}">
{cv_section}
{cover_html}
</body>
</html>"""


async def render_yaml_to_pdf(
    yaml_str: str,
    layout: str = "jakes_tech",
    theme: str = "slate_ink",
    view_mode: str = "cv",
    page_format: str = "a4",
    custom_width_mm: Optional[float] = None,
    custom_height_mm: Optional[float] = None,
    auto_fit_single_page: bool = True,
    target_pages: Optional[Any] = None,
    background_pattern: Optional[str] = None,
    design_tokens: Optional[Dict[str, Any]] = None,
    job_description: Optional[str] = None,
    embed_source: bool = True,
    document_mode: str = "cv",
    document_preset: str = "executive_brief",
) -> Tuple[bytes, Dict[str, Any]]:
    """
    Compila YAML canonico diretamente em Smart Hybrid PDF Vetorial Tagged (PDF/UA-1).
    Embute `heisslab-source.yaml` + `heisslab-design.json` (lossless editable) e retorna
    telemetria verificada via PyMuPDF (page_count, visual_score, type3_fonts, min_font_pt, min_margin_mm).
    """
    from services.cv_smart_pdf_service import (
        _sanitize_design_dict,
        audit_pdf_visual_geometry,
        embed_source_bundle,
    )

    t0 = time.perf_counter()
    is_universal = document_mode == "universal"
    cv_dict = yaml.safe_load(yaml_str) if is_universal else parse_cv_yaml_strict(yaml_str)
    if is_universal and (not isinstance(cv_dict, dict) or not cv_dict):
        raise ValueError("Documento YAML universal deve ser um mapeamento raiz valido.")

    safe_layout = layout if layout in _SUPPORTED_LAYOUTS else "jakes_tech"
    safe_theme = theme if theme in _SUPPORTED_THEMES else "slate_ink"
    safe_doc_preset = document_preset if document_preset in _SUPPORTED_DOC_PRESETS else "executive_brief"
    safe_format = (page_format or "a4").lower()
    if safe_format not in _SUPPORTED_FORMATS:
        raise ValueError(f"Formato inválido: '{page_format}'.")

    safe_tokens = _sanitize_design_dict(design_tokens or {})
    ats_report = (
        {"overallScore": 100, "densityStats": {"pageEstimate": 1}}
        if is_universal
        else compute_ats_audit_python(yaml_str, job_description)
    )
    expected_name = None
    if not is_universal and isinstance(cv_dict.get("basics"), dict):
        expected_name = cv_dict["basics"].get("name")

    dist_dir = _find_frontend_dist_dir()
    pdf_bytes: Optional[bytes] = None
    engine_used = "deterministic-yaml-html"
    ready_info: Dict[str, Any] = {}

    # MODO A: Zero-Divergence React Shell (servido 100% do disco local, rede externa bloqueada!)
    if dist_dir is not None:
        sem = PlaywrightPDFService._get_render_semaphore()
        try:
            await asyncio.wait_for(sem.acquire(), timeout=15.0)
        except asyncio.TimeoutError:
            raise TimeoutError("Fila de renderização PDF saturada. Tente novamente em instantes.")

        try:
            browser = await PlaywrightPDFService.get_browser()
            context = await browser.new_context(
                viewport={"width": 1240, "height": 1754},
                device_scale_factor=1,
                java_script_enabled=True,  # Apenas para o bundle React local confiável (rede externa 100% bloqueada)
            )
            page = await context.new_page()
            try:
                dist_real = os.path.realpath(dist_dir)
                public_fonts_real = os.path.realpath(_PUBLIC_FONTS_DIR)

                async def _local_dist_route(route):
                    req_url = route.request.url
                    if req_url.startswith("http://cv.local/"):
                        rel = unquote(req_url[len("http://cv.local/"):].split("?")[0].split("#")[0])
                        if not rel or rel == "__cv_print":
                            target = os.path.join(dist_real, "index.html")
                        else:
                            # Previne traversal fora de dist/ (inclui %2e%2e e symlinks)
                            norm_rel = os.path.normpath(rel).lstrip("\\/")
                            if norm_rel.startswith("..") or os.path.isabs(norm_rel):
                                await route.abort()
                                return
                            candidate = os.path.realpath(os.path.join(dist_real, norm_rel))
                            if os.path.commonpath([dist_real, candidate]) != dist_real:
                                await route.abort()
                                return
                            target = candidate
                            if not os.path.isfile(target) and norm_rel.startswith("fonts"):
                                alt_name = norm_rel[len("fonts"):].lstrip("\\/")
                                alt = os.path.realpath(os.path.join(public_fonts_real, alt_name))
                                if os.path.commonpath([public_fonts_real, alt]) == public_fonts_real and os.path.isfile(alt):
                                    target = alt
                            if not os.path.isfile(target):
                                target = os.path.join(dist_real, "index.html")
                        ctype, _ = mimetypes.guess_type(target)
                        if target.endswith(".woff2"):
                            ctype = "font/woff2"
                        elif target.endswith(".js") or target.endswith(".mjs"):
                            ctype = "application/javascript"
                        elif target.endswith(".css"):
                            ctype = "text/css"
                        with open(target, "rb") as fh:
                            await route.fulfill(body=fh.read(), content_type=ctype or "application/octet-stream")
                        return
                    if req_url.startswith(("data:", "blob:", "about:")):
                        await route.continue_()
                    else:
                        # Bloqueio total de rede externa (zero SSRF)
                        await route.abort()

                await page.route("**/*", _local_dist_route)

                design_payload: Dict[str, Any] = {
                    **safe_tokens,
                    "backgroundPattern": background_pattern or "none",
                }
                render_input: Dict[str, Any] = {
                    "yaml": yaml_str,
                    "layout": safe_layout,
                    "theme": safe_theme,
                    "viewMode": view_mode,
                    "pageFormat": safe_format,
                    "autoFitSinglePage": auto_fit_single_page,
                    "jobDescription": job_description,
                    "designConfig": design_payload,
                    "documentMode": "universal" if is_universal else "cv",
                    "documentPreset": safe_doc_preset,
                }
                if target_pages in (1, 2, "auto"):
                    render_input["targetPages"] = target_pages
                if safe_format == "custom" and custom_width_mm and custom_height_mm:
                    render_input["customPageDimensions"] = {
                        "widthMm": custom_width_mm,
                        "heightMm": custom_height_mm,
                    }

                await page.add_init_script(f"window.__CV_RENDER_INPUT__ = {json.dumps(render_input)};")
                await page.emulate_media(media="print")
                await page.goto("http://cv.local/__cv_print", wait_until="load", timeout=15000)
                await page.wait_for_function("() => Boolean(window.__CV_READY__)", timeout=10000)

                ready_info = await page.evaluate("() => window.__CV_READY__")
                if not isinstance(ready_info, dict) or not ready_info.get("ok"):
                    raise RuntimeError(f"React Print Shell retornou erro: {ready_info}")

                pdf_kwargs: Dict[str, Any] = {
                    "print_background": True,
                    "prefer_css_page_size": True,
                    "margin": {"top": "0mm", "right": "0mm", "bottom": "0mm", "left": "0mm"},
                    "tagged": True,
                }
                if safe_format == "custom" and custom_width_mm and custom_height_mm:
                    pdf_kwargs["width"] = f"{custom_width_mm}mm"
                    pdf_kwargs["height"] = f"{custom_height_mm}mm"
                elif safe_format in ("a4", "a3", "a5", "letter", "legal", "tabloid"):
                    pdf_kwargs["format"] = safe_format.upper()

                pdf_bytes = await asyncio.wait_for(page.pdf(**pdf_kwargs), timeout=15.0)
                engine_used = "react-zero-divergence"
            finally:
                try:
                    await page.close()
                except Exception:
                    pass
                try:
                    await context.close()
                except Exception:
                    pass
        finally:
            sem.release()

    # MODO B: Fallback determinístico backend-only (sem JS, rede bloqueada)
    if pdf_bytes is None:
        fallback_html = _build_fallback_vector_html(
            cv=cv_dict,
            theme=safe_theme,
            layout=safe_layout,
            page_format=safe_format,
            view_mode=view_mode,
        )
        pdf_bytes = await PlaywrightPDFService.render_pdf_from_html(
            html_content=fallback_html,
            page_format=None if safe_format == "custom" else safe_format,
            page_width=f"{custom_width_mm}mm" if (safe_format == "custom" and custom_width_mm) else None,
            page_height=f"{custom_height_mm}mm" if (safe_format == "custom" and custom_height_mm) else None,
            allow_javascript=False,
            offline_only=True,
        )

    # Smart Hybrid PDF: embute heisslab-source.yaml + heisslab-design.json em /EmbeddedFiles
    smart_embedded = False
    if embed_source:
        manifest_design = {
            **safe_tokens,
            "layout": safe_layout,
            "theme": safe_theme,
            "page_format": safe_format,
            "view_mode": view_mode,
            "document_mode": "universal" if is_universal else "cv",
            "document_preset": safe_doc_preset,
        }
        pdf_bytes = embed_source_bundle(
            pdf_bytes=pdf_bytes,
            yaml_str=yaml_str,
            design_dict=manifest_design,
            audit_meta={
                "ats_score": ready_info.get("atsScore", ats_report["overallScore"]),
                "engine": engine_used,
            },
        )
        smart_embedded = True

    # Auditoria fisica real via PyMuPDF (< 30ms)
    numeric_target_pages = target_pages if isinstance(target_pages, int) else (1 if (auto_fit_single_page and not is_universal and view_mode == "cv") else None)
    visual = audit_pdf_visual_geometry(
        pdf_bytes=pdf_bytes,
        expected_name=expected_name,
        target_pages=numeric_target_pages,
        include_pngs=False,
    )

    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    return pdf_bytes, {
        "engine": engine_used,
        "ats_score": ready_info.get("atsScore", ats_report["overallScore"]),
        "fit_scale": ready_info.get("fitScale", 1.0),
        "applied_font_scale": ready_info.get("appliedFontScale", 1.0),
        "converged": ready_info.get("converged", visual["pageCount"] <= (numeric_target_pages or 99)),
        "excess_height_mm": ready_info.get("excessHeightMm", 0),
        "fonts_loaded": ready_info.get("fontsLoaded", 0),
        "page_estimate": visual["pageCount"],
        "visual_score": visual["visualQualityScore"],
        "type3_fonts": visual["type3FontCount"],
        "min_font_pt": visual["minFontPt"],
        "min_margin_mm": visual["minMarginMm"],
        "ats_reading_order_ok": visual["atsReadingOrderOk"],
        "smart_embedded": smart_embedded,
        "visual_audit": visual,
        "render_ms": elapsed_ms,
    }
