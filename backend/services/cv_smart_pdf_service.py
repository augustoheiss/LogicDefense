"""
cv_smart_pdf_service.py — Smart Hybrid PDF (ZUGFeRD/Factur-X Pattern), PyMuPDF Visual Linter & Contact Sheet
=============================================================================================================
Responsabilidades (100% deterministico, sem LLM, ~20-60ms por operacao via PyMuPDF + Pillow):

1. `embed_source_bundle`:
   Embute `heisslab-source.yaml` e `heisslab-design.json` em `/EmbeddedFiles` do PDF vetorial Tagged
   (PDF/UA-1) sem alterar o layout visual, tornando qualquer PDF gerado 100% editavel lossless.
2. `inspect_pdf_document`:
   Extrai o YAML e design tokens lossless de Smart PDFs (com teto de seguranca de 256 KB contra
   YAML bombs), ou realiza extracao estruturada heuristica de PDFs externos (Word, Canva, LinkedIn).
3. `audit_pdf_visual_geometry`:
   "Olhos deterministicos" para agentes de IA: mede paginas reais, taxa de preenchimento por pagina,
   deteccao de pagina-cauda (< 25%), menor/maior fonte real em pt, margem fisica minima em mm,
   contagem de fontes Type3 (deve ser 0!), validacao de ordem de leitura ATS real no binario do PDF,
   score visual 0-100, recomendacoes acionaveis e PNGs opcionais por pagina.
4. `compose_contact_sheet_png`:
   Gera Contact Sheet visual comparativo (grade 2x2 PNG) com placar ATS + Visual para selecao rapida.
"""

import base64
import io
import json
import re
from typing import Any, Dict, List, Optional, Tuple

import fitz  # PyMuPDF
import yaml
from PIL import Image, ImageDraw, ImageFont

SOURCE_YAML_ATTACHMENT = "heisslab-source.yaml"
DESIGN_JSON_ATTACHMENT = "heisslab-design.json"
MAX_EMBEDDED_BYTES = 256 * 1024  # 256 KB guard contra YAML/ZIP bomb
PT_PER_MM = 72.0 / 25.4
HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")


def _sanitize_design_dict(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        return {}
    allowed_keys = {
        "layout",
        "theme",
        "page_format",
        "view_mode",
        "document_mode",
        "document_preset",
        "fontHeading",
        "fontBody",
        "fontScale",
        "colorPrimary",
        "colorSecondary",
        "colorText",
        "colorTextMuted",
        "colorBg",
        "colorSurface",
        "colorBorder",
        "colorAccent",
        "colorSidebar",
        "density",
        "marginMm",
    }
    clean: Dict[str, Any] = {}
    for k, v in raw.items():
        if k not in allowed_keys or v is None:
            continue
        if k.startswith("color") and isinstance(v, str):
            if HEX_COLOR_RE.match(v.strip()):
                clean[k] = v.strip()
        elif k == "marginMm":
            try:
                mv = float(v)
                if 8.0 <= mv <= 30.0:
                    clean[k] = mv
            except Exception:
                pass
        elif k == "fontScale":
            try:
                fv = float(v)
                if 0.80 <= fv <= 1.25:
                    clean[k] = fv
            except Exception:
                pass
        elif isinstance(v, (str, int, float, bool)):
            s = str(v)
            if len(s) <= 120 and "http://" not in s.lower() and "https://" not in s.lower() and "javascript:" not in s.lower():
                clean[k] = v
    return clean


def embed_source_bundle(
    pdf_bytes: bytes,
    yaml_str: str,
    design_dict: Optional[Dict[str, Any]] = None,
    audit_meta: Optional[Dict[str, Any]] = None,
) -> bytes:
    """
    Embute `heisslab-source.yaml` e `heisslab-design.json` em `/EmbeddedFiles` preservando PDF/UA-1.
    """
    yaml_bytes = (yaml_str or "").encode("utf-8")
    if len(yaml_bytes) > MAX_EMBEDDED_BYTES:
        return pdf_bytes

    safe_design = _sanitize_design_dict(design_dict or {})
    design_payload = {
        "schema_version": "4.0.0",
        "design": safe_design,
        "audit": {
            "ats_score": (audit_meta or {}).get("ats_score"),
            "engine": (audit_meta or {}).get("engine"),
        },
    }
    design_bytes = json.dumps(design_payload, ensure_ascii=False, indent=2).encode("utf-8")

    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        # Remove versoes anteriores caso seja uma recompilacao
        for existing in list(doc.embfile_names()):
            if existing in (SOURCE_YAML_ATTACHMENT, DESIGN_JSON_ATTACHMENT):
                doc.embfile_del(existing)

        doc.embfile_add(
            SOURCE_YAML_ATTACHMENT,
            yaml_bytes,
            filename=SOURCE_YAML_ATTACHMENT,
            ufilename=SOURCE_YAML_ATTACHMENT,
            desc="HeissLab CV Maker 4.0 Canonical YAML Source (Lossless Editable)",
        )
        doc.embfile_add(
            DESIGN_JSON_ATTACHMENT,
            design_bytes,
            filename=DESIGN_JSON_ATTACHMENT,
            ufilename=DESIGN_JSON_ATTACHMENT,
            desc="HeissLab CV Maker 4.0 Design Tokens & Render Manifest",
        )

        meta = doc.metadata or {}
        meta["creator"] = "HeissLab CV Maker 4.0 Smart PDF Engine"
        meta["producer"] = "HeissLab Chromium Skia + PyMuPDF Hybrid PDF/UA-1"
        kw_parts = [
            "heisslab:smart-pdf=v4",
            f"preset={safe_design.get('layout') or safe_design.get('document_preset') or 'custom'}",
            f"theme={safe_design.get('theme') or 'executive'}",
        ]
        if audit_meta and audit_meta.get("ats_score") is not None:
            kw_parts.append(f"ats_score={audit_meta['ats_score']}")
        meta["keywords"] = "; ".join(kw_parts)
        doc.set_metadata(meta)

        out = doc.tobytes(deflate=True, garbage=3)
        return out
    finally:
        doc.close()


def _extract_external_pdf_to_yaml(doc: fitz.Document) -> Tuple[str, Dict[str, Any]]:
    """
    Conversor heuristico deterministico (0 tokens LLM) para importar PDFs externos
    (Word, Canva, LinkedIn, Google Docs) em YAML canonico JSON Resume v1.0.0.
    """
    full_lines: List[str] = []
    for page in doc:
        text = page.get_text("text") or ""
        for raw_line in text.splitlines():
            clean = " ".join(raw_line.split()).strip()
            if clean:
                full_lines.append(clean)

    full_text = "\n".join(full_lines)
    email_m = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", full_text)
    phone_m = re.search(r"(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,3}\)?[\s.-]?)?\d{4,5}[\s.-]?\d{4}", full_text)
    url_m = re.search(r"https?://[^\s,;]+", full_text)

    candidate_name = full_lines[0][:90] if full_lines else "Candidato Importado"
    candidate_label = ""
    if len(full_lines) > 1 and "@" not in full_lines[1] and not re.search(r"\d{4,}", full_lines[1]):
        candidate_label = full_lines[1][:120]

    # Segmentacao por cabecalhos tipicos PT/EN
    section_patterns = {
        "summary": re.compile(r"^(?:resumo|sobre mim|perfil|summary|about|objective|profile)\b", re.I),
        "work": re.compile(r"^(?:experi[eê]ncia|experience|hist[oó]rico profissional|work history|employment)\b", re.I),
        "education": re.compile(r"^(?:forma[cç][aã]o|educa[cç][aã]o|education|academic)\b", re.I),
        "skills": re.compile(r"^(?:compet[eê]ncias|habilidades|skills|tecnologias|stack|technical skills)\b", re.I),
        "projects": re.compile(r"^(?:projetos|projects|portf[oó]lio)\b", re.I),
        "certificates": re.compile(r"^(?:certifica[cç][oõ]es|licen[cç]as|certifications|certificates)\b", re.I),
        "languages": re.compile(r"^(?:idiomas|languages)\b", re.I),
    }

    buckets: Dict[str, List[str]] = {k: [] for k in section_patterns}
    current_sec: Optional[str] = None
    for line in full_lines[2:]:
        matched_sec = None
        if len(line) <= 55:
            for sec_key, pat in section_patterns.items():
                if pat.match(line):
                    matched_sec = sec_key
                    break
        if matched_sec:
            current_sec = matched_sec
            continue
        if current_sec:
            buckets[current_sec].append(line)

    summary_text = " ".join(buckets["summary"][:4]).strip()
    if not summary_text:
        summary_text = " ".join(full_lines[2:5]).strip()[:360]

    date_range_re = re.compile(r"((?:19|20)\d{2}(?:-\d{2})?)\s*(?:[-–—a]|ate|to)\s*((?:19|20)\d{2}(?:-\d{2})?|atual|presente|present|current)", re.I)

    work_entries: List[Dict[str, Any]] = []
    current_work: Optional[Dict[str, Any]] = None
    for ln in buckets["work"]:
        dm = date_range_re.search(ln)
        if dm and len(ln) <= 140:
            if current_work:
                work_entries.append(current_work)
            title_part = date_range_re.sub("", ln).strip(" -–—|·•")
            end_raw = dm.group(2)
            end_val = None if re.match(r"^(?:atual|presente|present|current)$", end_raw, re.I) else end_raw
            current_work = {
                "name": title_part or "Empresa Importada",
                "position": title_part or "Cargo",
                "startDate": dm.group(1),
                "endDate": end_val,
                "highlights": [],
            }
        elif current_work is not None:
            clean_bullet = ln.lstrip("•-–*▸▪ ").strip()
            if clean_bullet:
                current_work["highlights"].append(clean_bullet)
        else:
            current_work = {
                "name": ln[:80],
                "position": "Experiência Profissional",
                "startDate": "",
                "endDate": None,
                "highlights": [],
            }
    if current_work:
        work_entries.append(current_work)

    if not work_entries:
        work_entries = [
            {
                "name": "Experiência Extraída do PDF",
                "position": candidate_label or "Profissional",
                "startDate": "",
                "endDate": None,
                "highlights": [l.lstrip("•-* ").strip() for l in full_lines[3:9] if len(l) > 25][:4],
            }
        ]

    skills_entries: List[Dict[str, Any]] = []
    if buckets["skills"]:
        raw_skill_tokens: List[str] = []
        for ln in buckets["skills"]:
            for tok in re.split(r"[,·|•;/]+", ln):
                t = tok.strip()
                if 1 < len(t) <= 32:
                    raw_skill_tokens.append(t)
        if raw_skill_tokens:
            skills_entries.append({"name": "Competências Extraídas", "keywords": list(dict.fromkeys(raw_skill_tokens))[:24]})

    edu_entries: List[Dict[str, Any]] = []
    for ln in buckets["education"][:4]:
        dm = date_range_re.search(ln)
        edu_entries.append({
            "institution": date_range_re.sub("", ln).strip(" -–—|·")[:100] or "Instituição",
            "studyType": "Formação",
            "area": "",
            "startDate": dm.group(1) if dm else "",
            "endDate": dm.group(2) if dm else "",
        })

    cv_obj: Dict[str, Any] = {
        "basics": {
            "name": candidate_name,
            "label": candidate_label,
            "email": email_m.group(0) if email_m else "",
            "phone": phone_m.group(0).strip() if phone_m else "",
            "url": url_m.group(0) if url_m else "",
            "summary": summary_text,
        },
        "work": work_entries,
    }
    if skills_entries:
        cv_obj["skills"] = skills_entries
    if edu_entries:
        cv_obj["education"] = edu_entries

    yaml_out = yaml.safe_dump(cv_obj, allow_unicode=True, sort_keys=False, width=100)
    return yaml_out, cv_obj


def audit_pdf_visual_geometry(
    pdf_bytes: bytes,
    expected_name: Optional[str] = None,
    target_pages: Optional[int] = None,
    include_pngs: bool = False,
    dpi: int = 120,
) -> Dict[str, Any]:
    """
    Auditoria fisica deterministica de qualidade visual e tipografica do PDF via PyMuPDF.
    """
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        pages_info: List[Dict[str, Any]] = []
        pngs_b64: List[str] = []
        all_named_fonts = set()
        type3_count = 0
        global_min_font = 999.0
        global_max_font = 0.0
        global_min_margin_mm = 999.0
        full_first_page_text = ""

        for idx, page in enumerate(doc):
            pw, ph = float(page.rect.width), float(page.rect.height)
            page_fonts = doc.get_page_fonts(idx, full=True)
            page_type3 = 0
            page_named = set()
            for f in page_fonts:
                ftype = str(f[2] or "")
                fname = str(f[3] or "")
                if ftype.lower() == "type3":
                    page_type3 += 1
                elif fname:
                    # Strip subset prefix (e.g. "BAAAAA+Inter-Regular" -> "Inter-Regular")
                    clean_name = fname.split("+", 1)[-1]
                    page_named.add(clean_name)
                    all_named_fonts.add(clean_name)
            type3_count += page_type3

            d = page.get_text("dict")
            blocks = [b for b in d.get("blocks", []) if b.get("type") == 0]
            min_x, min_y, max_x, max_y = pw, ph, 0.0, 0.0
            sizes: List[float] = []
            for b in blocks:
                x0, y0, x1, y1 = b["bbox"]
                has_visible_text = False
                for ln in b.get("lines", []):
                    for sp in ln.get("spans", []):
                        txt = (sp.get("text") or "").strip()
                        if txt:
                            has_visible_text = True
                            sz = round(float(sp.get("size", 0.0)), 2)
                            if sz > 0:
                                sizes.append(sz)
                if has_visible_text:
                    min_x = min(min_x, x0)
                    min_y = min(min_y, y0)
                    max_x = max(max_x, x1)
                    max_y = max(max_y, y1)

            if sizes:
                global_min_font = min(global_min_font, min(sizes))
                global_max_font = max(global_max_font, max(sizes))

            left_mm = round(min_x / PT_PER_MM, 1) if max_x > 0 else 0.0
            top_mm = round(min_y / PT_PER_MM, 1) if max_y > 0 else 0.0
            right_mm = round((pw - max_x) / PT_PER_MM, 1) if max_x > 0 else 0.0
            if max_y > 0:
                global_min_margin_mm = min(global_min_margin_mm, left_mm, top_mm, max(0.0, right_mm))

            fill_pct = round((max_y / ph) * 100.0, 1) if max_y > 0 and ph > 0 else 0.0
            page_text = " ".join((page.get_text("text") or "").split())
            if idx == 0:
                full_first_page_text = page_text

            pages_info.append({
                "page": idx + 1,
                "widthMm": round(pw / PT_PER_MM, 1),
                "heightMm": round(ph / PT_PER_MM, 1),
                "textBlocks": len(blocks),
                "minFontPt": min(sizes) if sizes else 0.0,
                "maxFontPt": max(sizes) if sizes else 0.0,
                "marginsMm": {"left": left_mm, "top": top_mm, "right": right_mm},
                "verticalFillPct": fill_pct,
                "type3Fonts": page_type3,
                "namedFonts": sorted(page_named),
                "textPreview": page_text[:140],
            })

            if include_pngs:
                clamped_dpi = max(72, min(180, int(dpi)))
                pix = page.get_pixmap(dpi=clamped_dpi)
                pngs_b64.append(base64.b64encode(pix.tobytes("png")).decode("ascii"))

        page_count = len(pages_info)
        is_tagged = doc.xref_get_key(doc.pdf_catalog(), "StructTreeRoot")[1] != "null"
        embedded_names = list(doc.embfile_names())
        has_embedded = SOURCE_YAML_ATTACHMENT in embedded_names

        if global_min_font == 999.0:
            global_min_font = 0.0
        if global_min_margin_mm == 999.0:
            global_min_margin_mm = 0.0

        has_tail_spillover = page_count > 1 and pages_info[-1]["verticalFillPct"] < 26.0

        ats_reading_order_ok = True
        if expected_name and expected_name.strip():
            first_chunk = full_first_page_text[:220].lower()
            name_tokens = [t for t in expected_name.strip().lower().split() if len(t) > 1]
            if name_tokens and not all(tok in first_chunk for tok in name_tokens[:2]):
                ats_reading_order_ok = False

        # Rubrica deterministica Visual Quality Score (0-100)
        score = 100
        warnings: List[str] = []
        actionable_fixes: List[str] = []

        if type3_count > 0:
            score -= 30
            warnings.append(f"Detectadas {type3_count} fontes Type3 (risco de degradacao ATS e PDF inchado).")
            actionable_fixes.append("Usar fontes WOFF2 estaticas (rodar scripts/verify_static_fonts.py --fix).")

        if has_tail_spillover:
            score -= 22
            warnings.append(
                f"Overflow de cauda na pagina {page_count} (apenas {pages_info[-1]['verticalFillPct']}% preenchida)."
            )
            actionable_fixes.append(
                "Ativar density='compact' ou reduzir 1-2 bullets secundarios via POST /api/v1/cv/patch para fechar em 1 folha."
            )

        if target_pages and page_count > target_pages:
            score -= 15
            warnings.append(f"Documento gerou {page_count} paginas, acima da meta de {target_pages}.")
            actionable_fixes.append(
                f"Usar preset compacto (jakes_tech) ou density='compact' para convergir em {target_pages} pagina(s)."
            )

        if 0 < global_min_font < 8.4:
            score -= 15
            warnings.append(f"Fonte minima muito pequena ({global_min_font}pt < piso legivel de 8.4pt).")
            actionable_fixes.append("Aumentar fontScale >= 0.88 ou reduzir excesso de texto em badges.")

        if 0 < global_min_margin_mm < 8.0:
            score -= 15
            warnings.append(f"Margem fisica perigosa ({global_min_margin_mm}mm < 8mm — risco de corte em impressao).")
            actionable_fixes.append("Aumentar design_tokens.marginMm para 12-15mm.")

        if not ats_reading_order_ok:
            score -= 15
            warnings.append("Ordem de leitura ATS invertida: o nome do candidato nao aparece no topo do stream de texto.")
            actionable_fixes.append("Trocar para um preset ATS-First (jakes_tech, harvard_classic, swiss_editorial, executive_board ou modern_duo_ats).")

        if not is_tagged:
            score -= 10
            warnings.append("PDF sem arvore semantica PDF/UA-1 (StructTreeRoot ausente).")
            actionable_fixes.append("Compilar via POST /api/v1/cv/pdf com tagged=True.")

        score = max(0, min(100, score))
        grade = "A+" if score >= 95 else ("A" if score >= 88 else ("B" if score >= 75 else ("C" if score >= 60 else "D")))

        result: Dict[str, Any] = {
            "visualQualityScore": score,
            "grade": grade,
            "pageCount": page_count,
            "pdfBytes": len(pdf_bytes),
            "isTagged": is_tagged,
            "hasEmbeddedSource": has_embedded,
            "embeddedFiles": embedded_names,
            "type3FontCount": type3_count,
            "namedFonts": sorted(all_named_fonts),
            "minFontPt": round(global_min_font, 2),
            "maxFontPt": round(global_max_font, 2),
            "minMarginMm": round(global_min_margin_mm, 1),
            "fillRatioPerPage": [p["verticalFillPct"] for p in pages_info],
            "hasTailSpillover": has_tail_spillover,
            "atsReadingOrderOk": ats_reading_order_ok,
            "warnings": warnings,
            "actionableFixes": actionable_fixes,
            "pages": pages_info,
        }
        if include_pngs:
            result["pagesPngBase64"] = pngs_b64
        return result
    finally:
        doc.close()


def inspect_pdf_document(
    pdf_bytes: bytes,
    job_description: Optional[str] = None,
    include_pngs: bool = False,
) -> Dict[str, Any]:
    """
    Inspeciona qualquer PDF:
    - Se for Smart Hybrid PDF do CV Maker 4.0: extrai YAML + design tokens 100% lossless.
    - Se for PDF externo (Word/Canva/LinkedIn): converte heuristicamente para YAML JSON Resume.
    Retorna YAML, design, auditoria visual PyMuPDF e auditoria ATS.
    """
    from services.cv_yaml_pdf_renderer import compute_ats_audit_python

    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        names = list(doc.embfile_names())
        source_mode = "extracted_external"
        yaml_str = ""
        design_tokens: Dict[str, Any] = {}
        expected_name: Optional[str] = None

        if SOURCE_YAML_ATTACHMENT in names:
            raw_yaml_bytes = doc.embfile_get(SOURCE_YAML_ATTACHMENT)
            if len(raw_yaml_bytes) > MAX_EMBEDDED_BYTES:
                raise ValueError("Anexo YAML embutido excede o limite de seguranca de 256 KB.")
            yaml_str = raw_yaml_bytes.decode("utf-8")
            # Valida seguranca YAML (rejeita payloads malformados)
            parsed = yaml.safe_load(yaml_str)
            if isinstance(parsed, dict):
                basics = parsed.get("basics")
                if isinstance(basics, dict) and basics.get("name"):
                    expected_name = str(basics["name"])
            source_mode = "embedded_lossless"

            if DESIGN_JSON_ATTACHMENT in names:
                raw_design_bytes = doc.embfile_get(DESIGN_JSON_ATTACHMENT)
                if len(raw_design_bytes) <= 64 * 1024:
                    try:
                        d_obj = json.loads(raw_design_bytes.decode("utf-8"))
                        design_tokens = _sanitize_design_dict(d_obj.get("design") if isinstance(d_obj, dict) else {})
                    except Exception:
                        design_tokens = {}
        else:
            yaml_str, extracted_obj = _extract_external_pdf_to_yaml(doc)
            expected_name = (extracted_obj.get("basics") or {}).get("name")
    finally:
        doc.close()

    visual_audit = audit_pdf_visual_geometry(
        pdf_bytes=pdf_bytes,
        expected_name=expected_name,
        include_pngs=include_pngs,
    )

    ats_audit = None
    try:
        ats_audit = compute_ats_audit_python(yaml_str, job_description)
    except Exception:
        ats_audit = None

    return {
        "sourceMode": source_mode,
        "lossless": source_mode == "embedded_lossless",
        "yaml": yaml_str,
        "design": design_tokens,
        "visualAudit": visual_audit,
        "atsAudit": ats_audit,
    }


def compose_contact_sheet_png(
    entries: List[Tuple[str, bytes, Dict[str, Any]]],
    dpi: int = 110,
) -> bytes:
    """
    Compoe uma grade visual comparativa (Contact Sheet PNG 2x2 ou 1xN) dos presets renderizados,
    exibindo nome do preset, Visual Score, ATS Score e contagem de paginas em cada cartao.
    """
    if not entries:
        raise ValueError("Nenhuma pagina para compor o Contact Sheet.")

    thumbs: List[Tuple[str, Image.Image, Dict[str, Any]]] = []
    for label, pdf_bytes, stats in entries[:4]:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        try:
            page = doc[0]
            pix = page.get_pixmap(dpi=dpi)
            img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            thumbs.append((label, img, stats))
        finally:
            doc.close()

    n = len(thumbs)
    cols = 2 if n > 1 else 1
    rows = (n + cols - 1) // cols

    card_w = min(560, max(t[1].width for t in thumbs))
    aspect = thumbs[0][1].height / max(1, thumbs[0][1].width)
    card_h = int(card_w * aspect)
    header_h = 44
    pad = 24

    sheet_w = cols * card_w + (cols + 1) * pad
    sheet_h = rows * (card_h + header_h) + (rows + 1) * pad

    canvas = Image.new("RGB", (sheet_w, sheet_h), (15, 23, 42))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default()

    for idx, (label, img, stats) in enumerate(thumbs):
        r = idx // cols
        c = idx % cols
        x = pad + c * (card_w + pad)
        y = pad + r * (card_h + header_h + pad)

        # Cabecalho do cartao
        draw.rectangle([x, y, x + card_w, y + header_h], fill=(30, 41, 59))
        v_score = stats.get("visualQualityScore", "-")
        ats = stats.get("atsScore", "-")
        pgs = stats.get("pageCount", "-")
        t3 = stats.get("type3FontCount", 0)
        caption = f"{label.upper()}  |  Visual: {v_score}/100  |  ATS: {ats}/100  |  {pgs}p  |  Type3: {t3}"
        draw.text((x + 12, y + 15), caption, fill=(248, 250, 252), font=font)

        resized = img.resize((card_w, card_h), Image.Resampling.LANCZOS)
        canvas.paste(resized, (x, y + header_h))
        draw.rectangle([x, y, x + card_w, y + header_h + card_h], outline=(56, 189, 248), width=2)

    buf = io.BytesIO()
    canvas.save(buf, format="PNG", optimize=True)
    return buf.getvalue()
