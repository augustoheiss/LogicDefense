"""Extrai texto bruto por coluna e renderiza paginas HD (PNG) das secoes de Matematica das provas locais.

Uso (Onda 1 piloto):
  .\\venv\\Scripts\\python.exe scripts\\questoes\\02_extrair_provas.py --exame enem --anos 2019 2018

Grava:
  scripts/questoes/.staging/paginas_hd/enem_{ano}/p{NN}.png
  scripts/questoes/.staging/bruto/enem_{ano}.json
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

import fitz

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ / "scripts"))
extrair_enem = __import__("extrair-figuras-enem")
extrair_se = __import__("extrair-figuras-senai-etec")

STAGING = RAIZ / "scripts" / "questoes" / ".staging"
INVENTARIO_PATH = STAGING / "inventario.json"
INDICE_JOGO_PATH = RAIZ / "public" / "questoes" / "indice.json"
GABARITO_ENEM_TS = RAIZ / "src" / "games" / "LogicBattle" / "ilha" / "estudo" / "bancos" / "gabaritosMatematicaEnem.ts"
GABARITO_SENAI_TS = RAIZ / "src" / "games" / "LogicBattle" / "ilha" / "estudo" / "bancos" / "gabaritosMatematicaSenai.ts"
GABARITO_ETEC_TS = RAIZ / "src" / "games" / "LogicBattle" / "ilha" / "estudo" / "bancos" / "gabaritosMatematicaEtec.ts"
FIGURAS_ENEM_MANIFEST = RAIZ / "src" / "games" / "LogicBattle" / "ilha" / "estudo" / "bancos" / "figurasEnem.manifest.ts"
FIGURAS_SENAI_MANIFEST = RAIZ / "src" / "games" / "LogicBattle" / "ilha" / "estudo" / "bancos" / "figurasSenai.manifest.ts"
FIGURAS_ETEC_MANIFEST = RAIZ / "src" / "games" / "LogicBattle" / "ilha" / "estudo" / "bancos" / "figurasEtec.manifest.ts"
ZOOM_PAGINA = 2.2


def carregar_gabaritos_enem() -> dict[tuple[int, int], str]:
    texto = GABARITO_ENEM_TS.read_text(encoding="utf-8")
    mapa: dict[tuple[int, int], str] = {}
    for m in re.finditer(r"ano:\s*(\d+),\s*questao:\s*(\d+),\s*letra:\s*'([^']+)'", texto):
        mapa[(int(m.group(1)), int(m.group(2)))] = m.group(3)
    return mapa


def carregar_gabaritos_senai() -> dict[tuple[str, int], str]:
    if not GABARITO_SENAI_TS.exists():
        return {}
    texto = GABARITO_SENAI_TS.read_text(encoding="utf-8")
    mapa: dict[tuple[str, int], str] = {}
    for m in re.finditer(
        r"provaCodigo:\s*'([^']+)',\s*ano:\s*\d+,\s*cge:\s*\d+,\s*questao:\s*(\d+),\s*letra:\s*'([^']+)'",
        texto,
    ):
        mapa[(m.group(1), int(m.group(2)))] = m.group(3)
    return mapa


def carregar_figuras_existentes_enem() -> dict[tuple[int, int], list[dict[str, object]]]:
    texto = FIGURAS_ENEM_MANIFEST.read_text(encoding="utf-8")
    mapa: dict[tuple[int, int], list[dict[str, object]]] = {}
    blocos = re.finditer(r"'(\d{4}):(\d+)':\s*\[(.*?)\]", texto, re.S)
    for b in blocos:
        ano = int(b.group(1))
        q = int(b.group(2))
        itens: list[dict[str, object]] = []
        for entry in re.finditer(r"\{([^}]+)\}", b.group(3)):
            corpo = entry.group(1)
            src_m = re.search(r"src:\s*'([^']+)'", corpo)
            alt_m = re.search(r"alt:\s*'([^']+)'", corpo)
            w_m = re.search(r"largura:\s*(\d+)", corpo)
            h_m = re.search(r"altura:\s*(\d+)", corpo)
            tv_m = re.search(r"tipoVisual:\s*'([^']+)'", corpo)
            if src_m and w_m and h_m:
                item: dict[str, object] = {
                    "src": src_m.group(1),
                    "alt": alt_m.group(1) if alt_m else f"Figura da questao {q} do ENEM {ano}",
                    "largura": int(w_m.group(1)),
                    "altura": int(h_m.group(1)),
                    "papel": "enunciado",
                }
                if tv_m:
                    item["tipoVisual"] = tv_m.group(1)
                itens.append(item)
        if itens:
            mapa[(ano, q)] = itens
    return mapa


def carregar_figuras_existentes_senai() -> dict[tuple[str, int], list[dict[str, object]]]:
    if not FIGURAS_SENAI_MANIFEST.exists():
        return {}
    texto = FIGURAS_SENAI_MANIFEST.read_text(encoding="utf-8")
    mapa: dict[tuple[str, int], list[dict[str, object]]] = {}
    blocos = re.finditer(r"'senai:(\d{4}):(\d+):(\d+)':\s*\[(.*?)\]", texto, re.S)
    for b in blocos:
        prova_codigo = f"{b.group(1)}-{b.group(2)}"
        q = int(b.group(3))
        itens: list[dict[str, object]] = []
        for entry in re.finditer(r"\{([^}]+)\}", b.group(4)):
            corpo = entry.group(1)
            src_m = re.search(r"src:\s*'([^']+)'", corpo)
            alt_m = re.search(r"alt:\s*'([^']+)'", corpo)
            w_m = re.search(r"largura:\s*(\d+)", corpo)
            h_m = re.search(r"altura:\s*(\d+)", corpo)
            papel_m = re.search(r"papel:\s*'([^']+)'", corpo)
            letra_m = re.search(r"letra:\s*'([^']+)'", corpo)
            tv_m = re.search(r"tipoVisual:\s*'([^']+)'", corpo)
            if src_m and w_m and h_m:
                item: dict[str, object] = {
                    "src": src_m.group(1),
                    "alt": alt_m.group(1) if alt_m else f"Figura da questao {q} do SENAI {prova_codigo}",
                    "largura": int(w_m.group(1)),
                    "altura": int(h_m.group(1)),
                    "papel": papel_m.group(1) if papel_m else "enunciado",
                }
                if letra_m:
                    item["letra"] = letra_m.group(1)
                if tv_m:
                    item["tipoVisual"] = tv_m.group(1)
                itens.append(item)
        if itens:
            mapa[(prova_codigo, q)] = itens
    return mapa


def carregar_gabaritos_etec() -> dict[tuple[str, int], str]:
    if not GABARITO_ETEC_TS.exists():
        return {}
    texto = GABARITO_ETEC_TS.read_text(encoding="utf-8")
    mapa: dict[tuple[str, int], str] = {}
    for m in re.finditer(
        r"provaCodigo:\s*'([^']+)',\s*ano:\s*\d+,\s*semestre:\s*[12],\s*questao:\s*(\d+),\s*letra:\s*'([^']+)'",
        texto,
    ):
        mapa[(m.group(1), int(m.group(2)))] = m.group(3)
    return mapa


def carregar_figuras_existentes_etec() -> dict[tuple[str, int], list[dict[str, object]]]:
    if not FIGURAS_ETEC_MANIFEST.exists():
        return {}
    texto = FIGURAS_ETEC_MANIFEST.read_text(encoding="utf-8")
    mapa: dict[tuple[str, int], list[dict[str, object]]] = {}
    blocos = re.finditer(r"'etec:(\d{4}):(\d+):(\d+)':\s*\[(.*?)\]", texto, re.S)
    for b in blocos:
        prova_codigo = f"{b.group(1)}-{b.group(2)}"
        q = int(b.group(3))
        itens: list[dict[str, object]] = []
        for entry in re.finditer(r"\{([^}]+)\}", b.group(4)):
            corpo = entry.group(1)
            src_m = re.search(r"src:\s*'([^']+)'", corpo)
            alt_m = re.search(r"alt:\s*'([^']+)'", corpo)
            w_m = re.search(r"largura:\s*(\d+)", corpo)
            h_m = re.search(r"altura:\s*(\d+)", corpo)
            papel_m = re.search(r"papel:\s*'([^']+)'", corpo)
            letra_m = re.search(r"letra:\s*'([^']+)'", corpo)
            tv_m = re.search(r"tipoVisual:\s*'([^']+)'", corpo)
            if src_m and w_m and h_m:
                item: dict[str, object] = {
                    "src": src_m.group(1),
                    "alt": alt_m.group(1) if alt_m else f"Figura da questao {q} da ETEC {prova_codigo}",
                    "largura": int(w_m.group(1)),
                    "altura": int(h_m.group(1)),
                    "papel": papel_m.group(1) if papel_m else "enunciado",
                }
                if letra_m:
                    item["letra"] = letra_m.group(1)
                if tv_m:
                    item["tipoVisual"] = tv_m.group(1)
                itens.append(item)
        if itens:
            mapa[(prova_codigo, q)] = itens
    return mapa


def carregar_ja_no_jogo(origem: str) -> set[tuple[int, int]]:
    if not INDICE_JOGO_PATH.exists():
        return set()
    idx = json.loads(INDICE_JOGO_PATH.read_text(encoding="utf-8"))
    return {(int(e["ano"]), int(e["questao"])) for e in idx.get("entradas", []) if e.get("origem") == origem}


def carregar_ja_no_jogo_por_prova(origem: str) -> set[tuple[str, int]]:
    if not INDICE_JOGO_PATH.exists():
        return set()
    idx = json.loads(INDICE_JOGO_PATH.read_text(encoding="utf-8"))
    return {(str(e["provaCodigo"]), int(e["questao"])) for e in idx.get("entradas", []) if e.get("origem") == origem}


def texto_coluna_entre_ys(pagina: fitz.Page, x0: float, x1: float, y0: float, y1: float) -> str:
    palavras = [
        p for p in pagina.get_text("words")
        if (x0 - 8) <= p[0] and p[2] <= (x1 + 8) and (y0 - 2) <= p[1] < (y1 - 2)
    ]
    palavras.sort(key=lambda p: (round(p[1] / 3.5), p[0]))
    linhas: list[str] = []
    if not palavras:
        return ""
    atual = [palavras[0]]
    y_ref = palavras[0][1]
    for p in palavras[1:]:
        if abs(p[1] - y_ref) < 4.5:
            atual.append(p)
        else:
            atual.sort(key=lambda w: w[0])
            linhas.append(" ".join(w[4] for w in atual))
            atual = [p]
            y_ref = p[1]
    atual.sort(key=lambda w: w[0])
    linhas.append(" ".join(w[4] for w in atual))
    return "\n".join(linhas)


def extrair_enem_ano(ano: int, entry_inv: dict[str, object], gabaritos: dict[tuple[int, int], str], figuras_mapa: dict[tuple[int, int], list[dict[str, object]]], ja_no_jogo: set[tuple[int, int]]) -> dict[str, object]:
    pdf_path = entry_inv.get("pdfProva")
    if not pdf_path:
        raise FileNotFoundError(f"Sem pdfProva para ENEM {ano} no inventario")
    pdf = Path(str(pdf_path))
    dir_hd = STAGING / "paginas_hd" / f"enem_{ano}"
    dir_hd.mkdir(parents=True, exist_ok=True)
    dir_bruto = STAGING / "bruto"
    dir_bruto.mkdir(parents=True, exist_ok=True)

    ocorrencias_por_q: dict[int, list[dict[str, object]]] = {}
    paginas_matematica: set[int] = set()

    with fitz.open(pdf) as doc:
        inicio_mt_idx = None
        for p_idx in range(len(doc)):
            if any(q == 136 for q, _, _ in extrair_enem.questoes_na_pagina(doc[p_idx])):
                inicio_mt_idx = p_idx
                break
        if inicio_mt_idx is None:
            inicio_mt_idx = 0
            for p_idx in range(2, len(doc)):
                txt_norm = extrair_enem.sem_acento(doc[p_idx].get_text("text"))
                if "MATEMATICA E SUAS TECNOLOGIAS" in txt_norm or "QUESTOES DE 136 A 180" in txt_norm:
                    inicio_mt_idx = p_idx
                    break

        ultima_q_pagina_ant: int | None = None
        for p_idx in range(inicio_mt_idx, len(doc)):
            pagina = doc[p_idx]
            achadas = extrair_enem.questoes_na_pagina(pagina)
            if not achadas:
                continue
            paginas_matematica.add(p_idx + 1)
            duas = extrair_enem.e_duas_colunas(achadas, pagina)
            mid_x = pagina.rect.width / 2.0
            words_pag = pagina.get_text("words")
            # Organiza por coluna para determinar y_fim ate a proxima questao da mesma coluna
            por_col: dict[str, list[tuple[int, float, float, float, float]]] = {"esq": [], "dir": []}
            for num, xt, yt in achadas:
                x0, x1 = extrair_enem.limites_da_coluna(pagina, xt, duas)
                col_key = "esq" if x0 < mid_x - 20 else "dir"
                por_col[col_key].append((num, xt, yt, x0, x1))

            for k in ("esq", "dir"):
                por_col[k].sort(key=lambda t: t[2])

            if not por_col["dir"] and por_col["esq"]:
                tem_largura_total = any(
                    w[0] < mid_x - 10 and w[2] > mid_x + 15 and w[1] > 60 and w[3] < pagina.rect.height - 35
                    for w in words_pag
                ) or any(w[0] > mid_x + 30 and w[1] > 60 and w[3] < pagina.rect.height - 35 for w in words_pag)
                if tem_largura_total:
                    por_col["esq"] = [
                        (num, xt, yt, 24.0, pagina.rect.width - 24.0)
                        for (num, xt, yt, _x0, _x1) in por_col["esq"]
                    ]

            if por_col["esq"] and por_col["esq"][0][2] > 95 and ultima_q_pagina_ant is not None:
                x0_e, x1_e = por_col["esq"][0][3], por_col["esq"][0][4]
                txt_cont = texto_coluna_entre_ys(pagina, x0_e, x1_e, 66.0, por_col["esq"][0][2])
                if txt_cont.strip():
                    ocorrencias_por_q.setdefault(ultima_q_pagina_ant, []).append({
                        "pagina": p_idx + 1,
                        "paginaPng": str((dir_hd / f"p{p_idx + 1:02d}.png").relative_to(RAIZ)),
                        "coluna": "esquerda",
                        "texto": txt_cont,
                    })

            for i, (num, _xt, yt, x0, x1) in enumerate(por_col["esq"]):
                y_fim = por_col["esq"][i + 1][2] if i + 1 < len(por_col["esq"]) else pagina.rect.height - 32
                texto = texto_coluna_entre_ys(pagina, x0, x1, yt, y_fim)
                ocorrencias_por_q.setdefault(num, []).append({
                    "pagina": p_idx + 1,
                    "paginaPng": str((dir_hd / f"p{p_idx + 1:02d}.png").relative_to(RAIZ)),
                    "coluna": "esquerda",
                    "texto": texto,
                })

            if por_col["dir"] and por_col["dir"][0][2] > 95 and por_col["esq"]:
                last_esq_q = por_col["esq"][-1][0]
                x0_d, x1_d = por_col["dir"][0][3], por_col["dir"][0][4]
                txt_cont_d = texto_coluna_entre_ys(pagina, x0_d, x1_d, 66.0, por_col["dir"][0][2])
                if txt_cont_d.strip():
                    ocorrencias_por_q.setdefault(last_esq_q, []).append({
                        "pagina": p_idx + 1,
                        "paginaPng": str((dir_hd / f"p{p_idx + 1:02d}.png").relative_to(RAIZ)),
                        "coluna": "direita",
                        "texto": txt_cont_d,
                    })

            for i, (num, _xt, yt, x0, x1) in enumerate(por_col["dir"]):
                y_fim = por_col["dir"][i + 1][2] if i + 1 < len(por_col["dir"]) else pagina.rect.height - 32
                texto = texto_coluna_entre_ys(pagina, x0, x1, yt, y_fim)
                ocorrencias_por_q.setdefault(num, []).append({
                    "pagina": p_idx + 1,
                    "paginaPng": str((dir_hd / f"p{p_idx + 1:02d}.png").relative_to(RAIZ)),
                    "coluna": "direita",
                    "texto": texto,
                })

            if por_col["dir"]:
                ultima_q_pagina_ant = por_col["dir"][-1][0]
            elif por_col["esq"]:
                ultima_q_pagina_ant = por_col["esq"][-1][0]

        # Garante tambem renderizar eventuais paginas intermediarias dentro da faixa matematica
        if paginas_matematica:
            p_min, p_max = min(paginas_matematica), max(paginas_matematica)
            for p_num in range(p_min, p_max + 1):
                destino_png = dir_hd / f"p{p_num:02d}.png"
                if not destino_png.exists():
                    pix = doc[p_num - 1].get_pixmap(matrix=fitz.Matrix(ZOOM_PAGINA, ZOOM_PAGINA), alpha=False)
                    pix.save(str(destino_png))

    questoes_faltantes: list[dict[str, object]] = []
    anuladas: list[int] = []
    ja_existentes: list[int] = []
    sem_gabarito: list[int] = []

    for q in range(136, 181):
        gab = gabaritos.get((ano, q))
        if gab == "anulada":
            anuladas.append(q)
            continue
        if (ano, q) in ja_no_jogo:
            ja_existentes.append(q)
            continue
        if not gab:
            sem_gabarito.append(q)
            continue
        occs = ocorrencias_por_q.get(q, [])
        questoes_faltantes.append({
            "ano": ano,
            "questao": q,
            "gabaritoOficial": gab,
            "paginas": sorted({o["pagina"] for o in occs}),
            "paginasPng": sorted({o["paginaPng"] for o in occs}),
            "figurasExistentes": figuras_mapa.get((ano, q), []),
            "ocorrencias": occs,
        })

    payload = {
        "origem": "enem_oficial",
        "ano": ano,
        "modoExtracaoInventario": entry_inv.get("modo_extracao"),
        "paginasMatematica": sorted(paginas_matematica),
        "jaNoJogo": ja_existentes,
        "anuladas": anuladas,
        "semGabarito": sem_gabarito,
        "faltantesCount": len(questoes_faltantes),
        "questoes": questoes_faltantes,
    }
    destino_json = dir_bruto / f"enem_{ano}.json"
    destino_json.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return {
        "ano": ano,
        "modo": entry_inv.get("modo_extracao"),
        "paginas": f"{min(paginas_matematica)}..{max(paginas_matematica)}" if paginas_matematica else "none",
        "ja_no_jogo": len(ja_existentes),
        "anuladas": anuladas,
        "sem_gabarito": sem_gabarito,
        "faltantes": len(questoes_faltantes),
        "nao_localizadas_no_texto": [q["questao"] for q in questoes_faltantes if not q["ocorrencias"]],
        "arquivo": str(destino_json.relative_to(RAIZ)),
    }


def _candidatos_senai_na_pagina(pagina: fitz.Page) -> tuple[list[tuple[int, float, float]], float | None]:
    words = sorted(pagina.get_text("words"), key=lambda w: (w[1], w[0]))
    achados: list[tuple[int, float, float]] = []
    y_fim_mat: float | None = None
    for w in words:
        txt_norm = re.sub(r"[^A-Z]", "", extrair_enem.sem_acento(w[4]))
        if txt_norm in {"CIENCIAS", "NATUREZA"}:
            mesma_linha = [
                re.sub(r"[^A-Z]", "", extrair_enem.sem_acento(o[4]))
                for o in words
                if abs(o[1] - w[1]) < 6
            ]
            junto = "".join(mesma_linha)
            if junto in {"CIENCIAS", "CIENCIASDANATUREZA"}:
                y_fim_mat = w[1] if y_fim_mat is None else min(y_fim_mat, w[1])

        tok = w[4].strip()
        m = re.fullmatch(r"(\d{1,2})\.", tok)
        if not m:
            continue
        val = int(m.group(1))
        if w[0] > 115 or w[1] < 45:
            continue
        tem_esquerda = any(
            abs(outra[1] - w[1]) < 6 and outra[0] < w[0] - 2
            for outra in words
        )
        if tem_esquerda:
            continue
        if val == 41:
            y_fim_mat = w[1] if y_fim_mat is None else min(y_fim_mat, w[1])
        elif 21 <= val <= 40:
            achados.append((val, w[0], w[1]))
    achados.sort(key=lambda t: (t[2], t[1]))
    return achados, y_fim_mat


def _localizar_inicio_mat_senai(doc: fitz.Document) -> int:
    for p_idx in range(len(doc)):
        txt = doc[p_idx].get_text("text")
        for linha in txt.splitlines():
            compacta = re.sub(r"[^A-Z]", "", extrair_enem.sem_acento(linha))
            if compacta == "MATEMATICA":
                return p_idx
    for p_idx in range(len(doc)):
        cands, _ = _candidatos_senai_na_pagina(doc[p_idx])
        if any(q == 21 for q, _, _ in cands):
            return p_idx
    return 0


def extrair_senai_prova(
    prova_codigo: str,
    entry_inv: dict[str, object],
    gabaritos: dict[tuple[str, int], str],
    figuras_mapa: dict[tuple[str, int], list[dict[str, object]]],
    ja_no_jogo: set[tuple[str, int]],
) -> dict[str, object]:
    pdf_path = entry_inv.get("pdfProva")
    if not pdf_path:
        raise FileNotFoundError(f"Sem pdfProva para SENAI {prova_codigo} no inventario")
    pdf = Path(str(pdf_path))
    ano = int(entry_inv["ano"])
    cge = int(entry_inv["cge"])
    dir_hd = STAGING / "paginas_hd" / f"senai_{prova_codigo}"
    dir_hd.mkdir(parents=True, exist_ok=True)
    dir_bruto = STAGING / "bruto"
    dir_bruto.mkdir(parents=True, exist_ok=True)

    ocorrencias_por_q: dict[int, list[dict[str, object]]] = {}
    paginas_matematica: set[int] = set()

    with fitz.open(pdf) as doc:
        inicio_idx = _localizar_inicio_mat_senai(doc)
        todos_cands: list[tuple[int, float, float, int]] = []
        limites_por_pagina: dict[int, float] = {}
        fim_idx = len(doc) - 1

        for p_idx in range(inicio_idx, len(doc)):
            pagina = doc[p_idx]
            cands, y_fim_mat = _candidatos_senai_na_pagina(pagina)
            if y_fim_mat is not None:
                limites_por_pagina[p_idx] = y_fim_mat
                for val, xt, yt in cands:
                    if yt < y_fim_mat:
                        todos_cands.append((p_idx, yt, xt, val))
                fim_idx = p_idx
                break
            for val, xt, yt in cands:
                todos_cands.append((p_idx, yt, xt, val))

        marcadores: list[tuple[int, int, float]] = []
        cursor_idx = -1
        for alvo in range(21, 41):
            for idx_c in range(cursor_idx + 1, len(todos_cands)):
                p_idx, yt, _xt, val = todos_cands[idx_c]
                if val == alvo:
                    marcadores.append((alvo, p_idx, yt))
                    cursor_idx = idx_c
                    break

        if marcadores:
            p_min = marcadores[0][1]
            p_max = max(marcadores[-1][1], fim_idx if fim_idx >= p_min and fim_idx in limites_por_pagina else marcadores[-1][1])
            for p_idx in range(p_min, p_max + 1):
                paginas_matematica.add(p_idx + 1)
                destino_png = dir_hd / f"p{p_idx + 1:02d}.png"
                pix = doc[p_idx].get_pixmap(matrix=fitz.Matrix(ZOOM_PAGINA, ZOOM_PAGINA), alpha=False)
                pix.save(str(destino_png))

        for i, (num, p_ini, y_ini) in enumerate(marcadores):
            if i + 1 < len(marcadores):
                _, p_fim, y_fim = marcadores[i + 1]
            else:
                p_fim = fim_idx if fim_idx in limites_por_pagina else len(doc) - 1
                y_fim = limites_por_pagina.get(p_fim, doc[p_fim].rect.height - 32.0)

            for p_idx in range(p_ini, p_fim + 1):
                pagina = doc[p_idx]
                y0_pag = y_ini if p_idx == p_ini else 52.0
                y1_pag = y_fim if p_idx == p_fim else limites_por_pagina.get(p_idx, pagina.rect.height - 32.0)
                if y1_pag <= y0_pag + 2:
                    continue
                texto = texto_coluna_entre_ys(pagina, 20.0, pagina.rect.width - 20.0, y0_pag, y1_pag)
                if texto.strip():
                    ocorrencias_por_q.setdefault(num, []).append({
                        "pagina": p_idx + 1,
                        "paginaPng": str((dir_hd / f"p{p_idx + 1:02d}.png").relative_to(RAIZ)),
                        "coluna": "unica",
                        "texto": texto,
                    })

    questoes_faltantes: list[dict[str, object]] = []
    anuladas: list[int] = []
    ja_existentes: list[int] = []
    sem_gabarito: list[int] = []

    for q in range(21, 41):
        gab = gabaritos.get((prova_codigo, q))
        if gab == "anulada":
            anuladas.append(q)
            continue
        if (prova_codigo, q) in ja_no_jogo:
            ja_existentes.append(q)
            continue
        if not gab:
            sem_gabarito.append(q)
            continue
        occs = ocorrencias_por_q.get(q, [])
        questoes_faltantes.append({
            "ano": ano,
            "cge": cge,
            "provaCodigo": prova_codigo,
            "questao": q,
            "gabaritoOficial": gab,
            "paginas": sorted({o["pagina"] for o in occs}),
            "paginasPng": sorted({o["paginaPng"] for o in occs}),
            "figurasExistentes": figuras_mapa.get((prova_codigo, q), []),
            "ocorrencias": occs,
        })

    payload = {
        "origem": "senai_oficial",
        "provaCodigo": prova_codigo,
        "ano": ano,
        "cge": cge,
        "modoExtracaoInventario": entry_inv.get("modo_extracao"),
        "paginasMatematica": sorted(paginas_matematica),
        "jaNoJogo": ja_existentes,
        "anuladas": anuladas,
        "semGabarito": sem_gabarito,
        "faltantesCount": len(questoes_faltantes),
        "questoes": questoes_faltantes,
    }
    destino_json = dir_bruto / f"senai_{prova_codigo}.json"
    destino_json.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return {
        "provaCodigo": prova_codigo,
        "ano": ano,
        "cge": cge,
        "modo": entry_inv.get("modo_extracao"),
        "paginas": f"{min(paginas_matematica)}..{max(paginas_matematica)}" if paginas_matematica else "none",
        "ja_no_jogo": len(ja_existentes),
        "anuladas": anuladas,
        "sem_gabarito": sem_gabarito,
        "faltantes": len(questoes_faltantes),
        "nao_localizadas_no_texto": [q["questao"] for q in questoes_faltantes if not q["ocorrencias"]],
        "arquivo": str(destino_json.relative_to(RAIZ)),
    }


def extrair_etec_prova(
    prova_codigo: str,
    entry_inv: dict[str, object],
    gabaritos: dict[tuple[str, int], str],
    figuras_mapa: dict[tuple[str, int], list[dict[str, object]]],
    ja_no_jogo: set[tuple[str, int]],
) -> dict[str, object]:
    pdf_path = entry_inv.get("pdfProva")
    if not pdf_path:
        raise FileNotFoundError(f"Sem pdfProva para ETEC {prova_codigo} no inventario")
    pdf = Path(str(pdf_path))
    ano = int(entry_inv["ano"])
    semestre = int(entry_inv["semestre"])
    dir_hd = STAGING / "paginas_hd" / f"etec_{prova_codigo}"
    dir_hd.mkdir(parents=True, exist_ok=True)
    dir_bruto = STAGING / "bruto"
    dir_bruto.mkdir(parents=True, exist_ok=True)

    questoes_alvo = sorted(q for (pc, q) in gabaritos if pc == prova_codigo)
    questoes_alvo_set = set(questoes_alvo)
    pendentes_set = {
        q
        for q in questoes_alvo
        if gabaritos[(prova_codigo, q)] != "anulada" and (prova_codigo, q) not in ja_no_jogo
    }

    ocorrencias_por_q: dict[int, list[dict[str, object]]] = {}
    paginas_alvo: set[int] = set()
    paginas_render: set[int] = set()

    with fitz.open(pdf) as doc:
        for p_idx in range(len(doc)):
            pagina = doc[p_idx]
            qs = extrair_se.questoes_etec(pagina)
            if not qs:
                continue
            duas = extrair_se.e_duas_colunas(qs)
            mid_x = pagina.rect.width / 2.0
            min_y = min(q[2] for q in qs)
            texto_topo = (
                texto_coluna_entre_ys(pagina, 20.0, pagina.rect.width - 20.0, 45.0, min_y).strip()
                if min_y > 90
                else ""
            )

            for num, xt, yt in qs:
                if num not in questoes_alvo_set:
                    continue
                x0, x1 = extrair_se.limites_da_coluna(pagina, xt, duas)
                abaixo = [
                    q[2]
                    for q in qs
                    if q[2] > yt + 8 and (not duas or (q[1] < mid_x) == (xt < mid_x))
                ]
                y1 = min(abaixo) if abaixo else pagina.rect.height - 32.0
                texto = texto_coluna_entre_ys(pagina, x0, x1, yt, y1)
                col_nome = (
                    ("esquerda" if xt < mid_x else "direita")
                    if duas
                    else "unica"
                )
                occ: dict[str, object] = {
                    "pagina": p_idx + 1,
                    "paginaPng": str((dir_hd / f"p{p_idx + 1:02d}.png").relative_to(RAIZ)),
                    "coluna": col_nome,
                    "texto": texto,
                }
                if texto_topo:
                    occ["textoTopoPagina"] = texto_topo
                ocorrencias_por_q.setdefault(num, []).append(occ)

                if num in pendentes_set:
                    p_num = p_idx + 1
                    paginas_alvo.add(p_num)
                    paginas_render.add(p_num)
                    if p_num - 1 >= 2:
                        paginas_render.add(p_num - 1)
                    if y1 >= pagina.rect.height - 80 and p_num + 1 <= len(doc):
                        paginas_render.add(p_num + 1)

        for p_num in sorted(paginas_render):
            destino_png = dir_hd / f"p{p_num:02d}.png"
            pix = doc[p_num - 1].get_pixmap(matrix=fitz.Matrix(ZOOM_PAGINA, ZOOM_PAGINA), alpha=False)
            pix.save(str(destino_png))

    questoes_faltantes: list[dict[str, object]] = []
    anuladas: list[int] = []
    ja_existentes: list[int] = []
    sem_gabarito: list[int] = []

    for q in questoes_alvo:
        gab = gabaritos.get((prova_codigo, q))
        if gab == "anulada":
            anuladas.append(q)
            continue
        if (prova_codigo, q) in ja_no_jogo:
            ja_existentes.append(q)
            continue
        if not gab:
            sem_gabarito.append(q)
            continue
        occs = ocorrencias_por_q.get(q, [])
        questoes_faltantes.append({
            "ano": ano,
            "semestre": semestre,
            "provaCodigo": prova_codigo,
            "questao": q,
            "gabaritoOficial": gab,
            "paginas": sorted({o["pagina"] for o in occs}),
            "paginasPng": sorted({o["paginaPng"] for o in occs}),
            "figurasExistentes": figuras_mapa.get((prova_codigo, q), []),
            "ocorrencias": occs,
        })

    payload = {
        "origem": "etec_oficial",
        "provaCodigo": prova_codigo,
        "ano": ano,
        "semestre": semestre,
        "modoExtracaoInventario": entry_inv.get("modo_extracao"),
        "paginasMatematica": sorted(paginas_alvo),
        "paginasRenderizadas": sorted(paginas_render),
        "jaNoJogo": ja_existentes,
        "anuladas": anuladas,
        "semGabarito": sem_gabarito,
        "faltantesCount": len(questoes_faltantes),
        "questoes": questoes_faltantes,
    }
    destino_json = dir_bruto / f"etec_{prova_codigo}.json"
    destino_json.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return {
        "provaCodigo": prova_codigo,
        "ano": ano,
        "semestre": semestre,
        "modo": entry_inv.get("modo_extracao"),
        "paginas": sorted(paginas_alvo),
        "paginas_hd": sorted(paginas_render),
        "ja_no_jogo": len(ja_existentes),
        "anuladas": anuladas,
        "sem_gabarito": sem_gabarito,
        "faltantes": len(questoes_faltantes),
        "nao_localizadas_no_texto": [q["questao"] for q in questoes_faltantes if not q["ocorrencias"]],
        "arquivo": str(destino_json.relative_to(RAIZ)),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Extrator bruto + PNG HD para curadoria das provas")
    parser.add_argument("--exame", choices=("enem", "senai", "etec"), required=True)
    parser.add_argument("--anos", type=int, nargs="+")
    parser.add_argument("--provas", nargs="+")
    args = parser.parse_args()

    inv = json.loads(INVENTARIO_PATH.read_text(encoding="utf-8"))
    relatorio = []

    if args.exame == "enem":
        if not args.anos:
            parser.error("--anos e obrigatorio para --exame enem")
        gabaritos = carregar_gabaritos_enem()
        figuras_mapa = carregar_figuras_existentes_enem()
        ja_no_jogo = carregar_ja_no_jogo("enem_oficial")
        por_ano = {int(e["ano"]): e for e in inv.get("enem", [])}
        for ano in args.anos:
            if ano not in por_ano:
                raise KeyError(f"ENEM {ano} nao encontrado em inventario.json")
            relatorio.append(extrair_enem_ano(ano, por_ano[ano], gabaritos, figuras_mapa, ja_no_jogo))
    elif args.exame == "senai":
        gabaritos_senai = carregar_gabaritos_senai()
        figuras_senai = carregar_figuras_existentes_senai()
        ja_senai = carregar_ja_no_jogo_por_prova("senai_oficial")
        por_codigo = {str(e["provaCodigo"]): e for e in inv.get("senai", [])}
        codigos = args.provas or (
            [str(e["provaCodigo"]) for e in inv.get("senai", []) if int(e["ano"]) in args.anos]
            if args.anos
            else []
        )
        if not codigos:
            parser.error("Informe --provas ou --anos para --exame senai")
        for codigo in codigos:
            if codigo not in por_codigo:
                raise KeyError(f"SENAI {codigo} nao encontrado em inventario.json")
            relatorio.append(extrair_senai_prova(codigo, por_codigo[codigo], gabaritos_senai, figuras_senai, ja_senai))
    else:
        gabaritos_etec = carregar_gabaritos_etec()
        figuras_etec = carregar_figuras_existentes_etec()
        ja_etec = carregar_ja_no_jogo_por_prova("etec_oficial")
        por_codigo = {str(e["provaCodigo"]): e for e in inv.get("etec", [])}
        codigos = args.provas or (
            [str(e["provaCodigo"]) for e in inv.get("etec", []) if int(e["ano"]) in args.anos]
            if args.anos
            else []
        )
        if not codigos:
            parser.error("Informe --provas ou --anos para --exame etec")
        for codigo in codigos:
            if codigo not in por_codigo:
                raise KeyError(f"ETEC {codigo} nao encontrado em inventario.json")
            relatorio.append(extrair_etec_prova(codigo, por_codigo[codigo], gabaritos_etec, figuras_etec, ja_etec))

    print(json.dumps(relatorio, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
