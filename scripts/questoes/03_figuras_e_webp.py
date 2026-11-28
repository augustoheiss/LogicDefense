"""Converte figuras recortadas das provas para WebP otimizado e atualiza os manifestos TS.

Uso principal (Onda 0):
  .\\venv\\Scripts\\python.exe scripts\\questoes\\03_figuras_e_webp.py --converter-existentes

Regras:
  - Testa lossless WebP e lossy quality=88 (method=6) mantendo canal alfa ou RGB limpo;
  - Escolhe o menor WebP desde que reabra sem erro e preserve exatamente (largura, altura);
  - Remove o PNG antigo somente apos validar o .webp salvo em disco;
  - Atualiza as referencias `.png` -> `.webp` apenas para os arquivos efetivamente convertidos em:
      src/games/LogicBattle/ilha/estudo/bancos/figurasEnem.manifest.ts
      src/games/LogicBattle/ilha/estudo/bancos/figurasSenai.manifest.ts
      src/games/LogicBattle/ilha/estudo/bancos/figurasEtec.manifest.ts
"""
from __future__ import annotations

import argparse
import io
import json
from pathlib import Path

from PIL import Image, ImageChops

RAIZ = Path(__file__).resolve().parents[2]
ENEM_PDF_2019 = Path(r"C:\Users\Usuario\Desktop\AHeiss_GoogleDrive\SERVICO-SECULAR\ESCOLA\ENEM\2019-2019_PV_impresso_D2_CD5.pdf")
ENEM_PDF_2018 = Path(r"C:\Users\Usuario\Desktop\AHeiss_GoogleDrive\SERVICO-SECULAR\ESCOLA\ENEM\2018-2DIA_05_AMARELO_BAIXA.pdf")
PASTAS_FIGURAS = (
    RAIZ / "public" / "enem" / "figuras",
    RAIZ / "public" / "senai" / "figuras",
    RAIZ / "public" / "etec" / "figuras",
)
MANIFESTOS = (
    RAIZ / "src" / "games" / "LogicBattle" / "ilha" / "estudo" / "bancos" / "figurasEnem.manifest.ts",
    RAIZ / "src" / "games" / "LogicBattle" / "ilha" / "estudo" / "bancos" / "figurasSenai.manifest.ts",
    RAIZ / "src" / "games" / "LogicBattle" / "ilha" / "estudo" / "bancos" / "figurasEtec.manifest.ts",
)


def codificar_melhor_webp(img: Image.Image, qualidade: int = 88) -> bytes:
    """Compara lossless vs lossy e retorna o menor buffer WebP valido."""
    candidato_base = img if img.mode in ("RGB", "RGBA") else img.convert("RGB")

    buf_lossless = io.BytesIO()
    candidato_base.save(buf_lossless, format="WEBP", lossless=True, method=6)
    bytes_lossless = buf_lossless.getvalue()

    buf_lossy = io.BytesIO()
    candidato_base.save(buf_lossy, format="WEBP", quality=qualidade, method=6)
    bytes_lossy = buf_lossy.getvalue()

    # Se lossy reduzir significativamente em relacao ao lossless (> 12%), adota lossy;
    # caso contrario preserva lossless exato para diagramas/tabelas com texto miudo.
    if len(bytes_lossy) < len(bytes_lossless) * 0.88:
        return bytes_lossy
    return bytes_lossless


def converter_png_para_webp(caminho_png: Path, qualidade: int = 88) -> tuple[bool, int, int, Path]:
    bytes_orig = caminho_png.stat().st_size
    caminho_webp = caminho_png.with_suffix(".webp")
    with Image.open(caminho_png) as img:
        largura, altura = img.size
        dados_webp = codificar_melhor_webp(img, qualidade=qualidade)

    if len(dados_webp) >= bytes_orig and caminho_png.exists():
        # Ainda converte para padronizar extensao caso seja quase igual? So se ficar menor ou <= 105%,
        # mas se lossless/lossy passar muito, mantem png (fallback raro).
        if len(dados_webp) > bytes_orig:
            return False, bytes_orig, bytes_orig, caminho_png

    caminho_webp.write_bytes(dados_webp)
    with Image.open(caminho_webp) as verif:
        verif.load()
        if verif.size != (largura, altura):
            caminho_webp.unlink(missing_ok=True)
            raise RuntimeError(f"Dimensao divergente em {caminho_webp}: {verif.size} != {(largura, altura)}")

    caminho_png.unlink()
    return True, bytes_orig, len(dados_webp), caminho_webp


def converter_existentes(qualidade: int = 88) -> dict[str, object]:
    total_arquivos = 0
    convertidos = 0
    pulados = 0
    bytes_antes = 0
    bytes_depois = 0
    mapa_url_png_para_webp: dict[str, str] = {}

    for pasta in PASTAS_FIGURAS:
        if not pasta.exists():
            continue
        for arquivo in sorted(pasta.rglob("*.png")):
            total_arquivos += 1
            rel_png = "/" + arquivo.relative_to(RAIZ / "public").as_posix()
            ok, b_ant, b_dep, destino = converter_png_para_webp(arquivo, qualidade=qualidade)
            bytes_antes += b_ant
            bytes_depois += b_dep
            if ok:
                convertidos += 1
                rel_webp = "/" + destino.relative_to(RAIZ / "public").as_posix()
                mapa_url_png_para_webp[rel_png] = rel_webp
            else:
                pulados += 1

    # Mede também arquivos já em .webp ou .png restantes em public/{enem,senai,etec}
    total_em_disco = 0
    for sub in ("enem", "senai", "etec"):
        raiz_sub = RAIZ / "public" / sub
        if raiz_sub.exists():
            total_em_disco += sum(p.stat().st_size for p in raiz_sub.rglob("*") if p.is_file())

    manifestos_atualizados: list[str] = []
    for man in MANIFESTOS:
        if not man.exists():
            continue
        texto = man.read_text(encoding="utf-8")
        novo = texto
        for png_url, webp_url in mapa_url_png_para_webp.items():
            novo = novo.replace(png_url, webp_url)
        if novo != texto:
            man.write_text(novo, encoding="utf-8")
            manifestos_atualizados.append(man.relative_to(RAIZ).as_posix())

    economia_pct = round((1 - bytes_depois / bytes_antes) * 100, 2) if bytes_antes else 0.0
    return {
        "pngs_encontrados": total_arquivos,
        "convertidos_para_webp": convertidos,
        "mantidos_png": pulados,
        "mb_pngs_antes": round(bytes_antes / (1024 * 1024), 2),
        "mb_apos_conversao": round(bytes_depois / (1024 * 1024), 2),
        "economia_pct": economia_pct,
        "mb_total_public_figuras": round(total_em_disco / (1024 * 1024), 2),
        "manifestos_atualizados": manifestos_atualizados,
    }


def aparar_e_salvar_webp(img: Image.Image, destino: Path, margem: int = 12, qualidade: int = 88) -> dict[str, int | str]:
    rgb = img.convert("RGB")
    fundo = Image.new("RGB", rgb.size, (255, 255, 255))
    diff = ImageChops.difference(rgb, fundo).convert("L")
    diff = diff.point(lambda p: 255 if p > 12 else 0)
    bbox = diff.getbbox()
    if bbox:
        l, t, r, b = bbox
        l = max(0, l - margem)
        t = max(0, t - margem)
        r = min(rgb.width, r + margem)
        b = min(rgb.height, b + margem)
        rgb = rgb.crop((l, t, r, b))
    dados = codificar_melhor_webp(rgb, qualidade=qualidade)
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_bytes(dados)
    return {"src": "/" + destino.relative_to(RAIZ / "public").as_posix(), "largura": rgb.width, "altura": rgb.height}


def recortar_regioes_alt(pdf_path: Path, page_index: int, regioes: dict[str, tuple[float, float, float, float]], pasta_out: Path, prefixo: str, tipo_visual: str, alt_template: str) -> list[dict[str, object]]:
    import fitz

    saida: list[dict[str, object]] = []
    mat = fitz.Matrix(3.0, 3.0)
    with fitz.open(pdf_path) as doc:
        pg = doc[page_index]
        for letra, (x0, y0, x1, y1) in regioes.items():
            clip = fitz.Rect(x0, y0, x1, y1)
            pix = pg.get_pixmap(matrix=mat, clip=clip, alpha=False)
            im = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            dest = pasta_out / f"{prefixo}-alt-{letra.lower()}.webp"
            meta = aparar_e_salvar_webp(im, dest)
            saida.append({
                "src": meta["src"],
                "alt": alt_template.format(letra=letra),
                "largura": meta["largura"],
                "altura": meta["altura"],
                "papel": "alternativa",
                "letra": letra,
                "tipoVisual": tipo_visual,
            })
    return saida


def recortar_alternativas_piloto() -> dict[str, list[dict[str, object]]]:
    resultado: dict[str, list[dict[str, object]]] = {}
    # 1. ENEM 2019 Q139 (pag 18, idx 17): A..E empilhadas na coluna esquerda
    resultado["2019:139"] = recortar_regioes_alt(
        ENEM_PDF_2019,
        17,
        {
            "A": (46.0, 411.0, 272.0, 476.0),
            "B": (46.0, 476.5, 272.0, 540.5),
            "C": (46.0, 541.0, 272.0, 605.0),
            "D": (46.0, 605.5, 272.0, 669.5),
            "E": (46.0, 670.0, 272.0, 738.0),
        },
        RAIZ / "public" / "enem" / "figuras" / "2019",
        "q139",
        "ilustracao",
        "Sombra projetada da alternativa {letra} (ENEM 2019 Q139)",
    )
    # 2. ENEM 2019 Q163 (pag 25, idx 24): graficos PxV A,B,C esquerda e D,E direita
    resultado["2019:163"] = recortar_regioes_alt(
        ENEM_PDF_2019,
        24,
        {
            "A": (44.0, 224.0, 256.0, 389.0),
            "B": (44.0, 395.0, 256.0, 560.0),
            "C": (44.0, 566.0, 256.0, 734.0),
            "D": (287.0, 224.0, 501.0, 389.0),
            "E": (287.0, 395.0, 501.0, 560.0),
        },
        RAIZ / "public" / "enem" / "figuras" / "2019",
        "q163",
        "grafico",
        "Gráfico PxV da alternativa {letra} (ENEM 2019 Q163)",
    )
    # 3. ENEM 2018 Q146 (pag 19, idx 18): pecas 3D A,B,C esquerda e D,E direita (bbox exato das imagens + margem)
    resultado["2018:146"] = recortar_regioes_alt(
        ENEM_PDF_2018,
        18,
        {
            "A": (75.0, 498.0, 219.0, 582.0),
            "B": (75.0, 583.0, 219.0, 666.0),
            "C": (75.0, 667.0, 219.0, 752.0),
            "D": (321.0, 498.0, 466.0, 582.0),
            "E": (321.0, 583.0, 466.0, 666.0),
        },
        RAIZ / "public" / "enem" / "figuras" / "2018",
        "q146",
        "geometria",
        "Peça 3D complementar da alternativa {letra} (ENEM 2018 Q146)",
    )
    # 4. ENEM 2018 Q174 (pag 28, idx 27): graficos A,B,C esquerda e D,E direita
    resultado["2018:174"] = recortar_regioes_alt(
        ENEM_PDF_2018,
        27,
        {
            "A": (77.0, 398.0, 286.0, 521.0),
            "B": (77.0, 517.0, 286.0, 640.0),
            "C": (77.0, 636.0, 286.0, 761.0),
            "D": (323.0, 398.0, 536.0, 521.0),
            "E": (323.0, 517.0, 536.0, 640.0),
        },
        RAIZ / "public" / "enem" / "figuras" / "2018",
        "q174",
        "grafico",
        "Gráfico Distância x Tempo da alternativa {letra} (ENEM 2018 Q174)",
    )
    # 5. Re-recorte limpo da figura do radar de ENEM 2019 Q175 (pag 29, idx 28) com legenda completa
    import fitz as _fitz
    with _fitz.open(ENEM_PDF_2019) as _doc29:
        _pix = _doc29[28].get_pixmap(matrix=_fitz.Matrix(3.0, 3.0), clip=_fitz.Rect(30.0, 134.0, 535.0, 450.0), alpha=False)
        _im = Image.frombytes("RGB", [_pix.width, _pix.height], _pix.samples)
        _meta175 = aparar_e_salvar_webp(_im, RAIZ / "public" / "enem" / "figuras" / "2019" / "q175.webp")
    resultado["2019:175_enunciado"] = [{
        "src": _meta175["src"],
        "alt": "Gráfico radar de vendas da semana (ENEM 2019 Q175)",
        "largura": _meta175["largura"],
        "altura": _meta175["altura"],
        "papel": "enunciado",
        "tipoVisual": "grafico",
    }]
    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_piloto.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_enunciado_regiao(
    pdf_path: Path,
    pagina_idx: int,
    rect_tuple: tuple[float, float, float, float],
    destino_webp: Path,
    alt_texto: str,
    tipo_visual: str,
) -> list[dict[str, object]]:
    import fitz as _fitz

    with _fitz.open(pdf_path) as doc:
        pix = doc[pagina_idx].get_pixmap(matrix=_fitz.Matrix(3.0, 3.0), clip=_fitz.Rect(*rect_tuple), alpha=False)
        im = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        meta = aparar_e_salvar_webp(im, destino_webp)
    return [{
        "src": meta["src"],
        "alt": alt_texto,
        "largura": meta["largura"],
        "altura": meta["altura"],
        "papel": "enunciado",
        "tipoVisual": tipo_visual,
    }]


def recortar_figuras_2021() -> dict[str, list[dict[str, object]]]:
    pdf_2021 = ENEM_PDF_2019.parent / "2021-2021_PV_impresso_D2_CD5.pdf"
    dir_2021 = RAIZ / "public" / "enem" / "figuras" / "2021"
    resultado: dict[str, list[dict[str, object]]] = {}

    # Alternativas graficas A-E
    resultado["2021:154"] = recortar_regioes_alt(
        pdf_2021,
        20,
        {
            "A": (49.0, 194.0, 224.0, 356.0),
            "B": (49.0, 428.0, 224.0, 530.0),
            "C": (49.0, 598.0, 224.0, 700.0),
            "D": (303.0, 194.0, 480.0, 356.0),
            "E": (303.0, 428.0, 480.0, 530.0),
        },
        dir_2021,
        "q154",
        "grafico",
        "Gráfico Imposto x Preço da alternativa {letra} (ENEM 2021 Q154)",
    )
    resultado["2021:155"] = recortar_regioes_alt(
        pdf_2021,
        21,
        {
            "A": (44.0, 175.0, 274.0, 332.0),
            "B": (44.0, 367.0, 286.0, 524.0),
            "C": (44.0, 551.0, 280.0, 706.0),
            "D": (292.0, 175.0, 540.0, 332.0),
            "E": (292.0, 367.0, 540.0, 524.0),
        },
        dir_2021,
        "q155",
        "grafico",
        "Gráfico Arrecadação x Desconto da alternativa {letra} (ENEM 2021 Q155)",
    )
    # Mascara em branco o canto superior direito de q155-alt-b onde o badge circular 'E' encosta acima de 'Desconto'
    import fitz as _fitz_b
    with _fitz_b.open(pdf_2021) as _doc22:
        _pix_b = _doc22[21].get_pixmap(matrix=_fitz_b.Matrix(3.0, 3.0), clip=_fitz_b.Rect(44.0, 367.0, 286.0, 524.0), alpha=False)
        _im_b = Image.frombytes("RGB", [_pix_b.width, _pix_b.height], _pix_b.samples)
        from PIL import ImageDraw as _ImageDraw
        _draw_b = _ImageDraw.Draw(_im_b)
        _draw_b.rectangle([int((276.0 - 44.0) * 3.0), 0, _pix_b.width, int((386.0 - 367.0) * 3.0)], fill=(255, 255, 255))
        _meta_b = aparar_e_salvar_webp(_im_b, dir_2021 / "q155-alt-b.webp")
        for _entry in resultado["2021:155"]:
            if _entry["letra"] == "B":
                _entry["largura"] = _meta_b["largura"]
                _entry["altura"] = _meta_b["altura"]
    resultado["2021:180_alt"] = recortar_regioes_alt(
        pdf_2021,
        30,
        {
            "A": (310.0, 419.0, 391.0, 513.0),
            "B": (310.0, 534.0, 391.0, 613.0),
            "C": (310.0, 653.0, 391.0, 710.0),
            "D": (443.0, 437.0, 524.0, 495.0),
            "E": (443.0, 529.0, 524.0, 618.0),
        },
        dir_2021,
        "q180",
        "geometria",
        "Projeção ortogonal do trajeto da alternativa {letra} (ENEM 2021 Q180)",
    )

    # Figuras de enunciado limpas e completas
    enunciados_especs = [
        (144, 17, (308.0, 441.0, 515.0, 623.0), "q144.webp", "Estrutura de hastes em cubos concêntricos (ENEM 2021 Q144)", "geometria"),
        (145, 18, (42.0, 145.0, 268.0, 246.0), "q145.webp", "Octaedro regular e planificação numerada (ENEM 2021 Q145)", "geometria"),
        (146, 18, (48.0, 416.0, 274.0, 520.0), "q146.webp", "Triângulo instrumento musical e altura h = 8 cm (ENEM 2021 Q146)", "geometria"),
        (147, 18, (338.0, 113.0, 515.0, 248.0), "q147.webp", "Caneca em tronco de cone com diâmetros D, d e altura h (ENEM 2021 Q147)", "geometria"),
        (161, 23, (38.0, 416.0, 534.0, 636.0), "q161.webp", "Sistema massa-mola e gráfico posição x tempo (ENEM 2021 Q161)", "grafico"),
        (165, 25, (40.0, 183.0, 274.0, 391.0), "q165.webp", "Gráfico de receitas e despesas de janeiro a maio (ENEM 2021 Q165)", "grafico"),
        (166, 25, (31.0, 578.0, 281.0, 728.5), "q166.webp", "Evolução do volume de vendas de 2005 a 2009 (ENEM 2021 Q166)", "grafico"),
        (167, 25, (290.0, 418.0, 535.0, 612.0), "q167.webp", "Histograma de distribuição dos preços dos imóveis (ENEM 2021 Q167)", "grafico"),
        (168, 26, (92.0, 213.0, 478.0, 440.0), "q168.webp", "Gráfico de frequência das letras A a Z em O guarani (ENEM 2021 Q168)", "grafico"),
        (170, 27, (33.0, 128.0, 276.0, 346.0), "q170.webp", "Nível de ocupação e capacidade dos reservatórios I a V (ENEM 2021 Q170)", "grafico"),
        (171, 27, (88.0, 509.0, 232.0, 648.0), "q171.webp", "Gráfico de frequência de ocorrência das idades (ENEM 2021 Q171)", "grafico"),
        (180, 30, (288.0, 123.0, 537.0, 373.0), "q180.webp", "Fotografia do monumento Atomium em Bruxelas (ENEM 2021 Q180)", "ilustracao"),
    ]
    for qnum, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[f"2021:{qnum}_enunciado"] = recortar_enunciado_regiao(
            pdf_2021, p_idx, rect_t, dir_2021 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2021.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2025() -> dict[str, object]:
    """Recorta alternativas graficas A-E (Q144, Q167) e limpa/extrai figuras de enunciado do ENEM 2025."""
    pdf_2025 = ENEM_PDF_2019.parent / "2025-2025_PV_impresso_D2_CD5.pdf"
    dir_2025 = RAIZ / "public" / "enem" / "figuras" / "2025"
    resultado: dict[str, object] = {}

    resultado["2025:144_alt"] = recortar_regioes_alt(
        pdf_2025,
        17,
        {
            "A": (41.0, 333.0, 203.0, 466.0),
            "B": (41.0, 465.0, 203.0, 598.0),
            "C": (41.0, 596.0, 203.0, 729.0),
            "D": (301.0, 333.0, 463.5, 466.0),
            "E": (301.0, 464.0, 463.5, 597.0),
        },
        dir_2025,
        "q144",
        "geometria",
        "Projeções ortogonais da alternativa {letra} (ENEM 2025 Q144)",
    )
    resultado["2025:167_alt"] = recortar_regioes_alt(
        pdf_2025,
        26,
        {
            "A": (34.0, 215.5, 239.0, 385.0),
            "B": (34.0, 389.0, 239.0, 558.5),
            "C": (34.0, 561.5, 239.0, 731.0),
            "D": (294.0, 215.5, 499.0, 385.0),
            "E": (294.0, 389.0, 499.0, 558.5),
        },
        dir_2025,
        "q167",
        "grafico",
        "Gráfico de linhas da alternativa {letra} (ENEM 2025 Q167)",
    )

    enunciados_especs = [
        (140, 16, (21.0, 153.0, 276.0, 342.0), "q140.webp", "Rótulos nutricionais dos cinco alimentos (ENEM 2025 Q140)", "ilustracao"),
        (142, 16, (293.0, 231.0, 530.0, 397.0), "q142.webp", "Gráfico frequência respiratória x tempo (ENEM 2025 Q142)", "grafico"),
        (150, 20, (29.5, 498.0, 530.5, 586.5), "q150.webp", "Telas de deslocamento I a V e suas escalas (ENEM 2025 Q150)", "ilustracao"),
        (158, 23, (39.0, 445.0, 535.0, 581.0), "q158.webp", "Esquema de tempos acumulados e por trecho de 1 km (ENEM 2025 Q158)", "grafico"),
        (160, 24, (294.5, 219.0, 529.0, 391.0), "q160.webp", "Planta dos quarteirões com pontos A, P, Q, R, S, T e bússola (ENEM 2025 Q160)", "ilustracao"),
        (168, 27, (28.0, 140.0, 283.0, 253.5), "q168.webp", "Projeto da medalha circular com quadrado inscrito ABCD e espessura 3 mm (ENEM 2025 Q168)", "geometria"),
    ]
    for qnum, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[f"2025:{qnum}_enunciado"] = recortar_enunciado_regiao(
            pdf_2025, p_idx, rect_t, dir_2025 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2025.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2026() -> dict[str, object]:
    """Recorta alternativas graficas A-E (Q168, Q175) e figuras de enunciado do ENEM 2026."""
    pdf_2026 = ENEM_PDF_2019.parent / "2026-2026_PV_impresso_D2_CD5.pdf"
    dir_2026 = RAIZ / "public" / "enem" / "figuras" / "2026"
    dir_2026.mkdir(parents=True, exist_ok=True)
    resultado: dict[str, object] = {}

    resultado["2026:168_alt"] = recortar_regioes_alt(
        pdf_2026,
        24,
        {
            "A": (34.0, 431.5, 88.0, 518.5),
            "B": (34.0, 540.0, 88.0, 627.5),
            "C": (34.0, 648.0, 88.0, 735.5),
            "D": (162.5, 431.5, 233.0, 518.5),
            "E": (162.5, 539.0, 216.5, 626.5),
        },
        dir_2026,
        "q168",
        "geometria",
        "Projeção ortogonal da alternativa {letra} sobre o plano alfa (ENEM 2026 Q168)",
    )
    resultado["2026:175_alt"] = recortar_regioes_alt(
        pdf_2026,
        28,
        {
            "A": (34.0, 278.0, 105.0, 418.0),
            "B": (34.0, 440.0, 105.0, 579.5),
            "C": (34.0, 600.5, 105.0, 740.0),
            "D": (294.0, 278.0, 365.0, 418.0),
            "E": (294.0, 440.0, 365.0, 579.5),
        },
        dir_2026,
        "q175",
        "grafico",
        "Gráfico comprimento OT x tempo da alternativa {letra} (ENEM 2026 Q175)",
    )

    enunciados_especs = [
        ("2026:136_enunciado", 15, (32.0, 157.0, 279.0, 286.0), "q136.webp", "Escala do violão entre rastilho e pestana medindo 22 3/4 polegadas (ENEM 2026 Q136)", "geometria"),
        ("2026:138_enunciado", 15, (322.0, 121.0, 515.0, 311.5), "q138.webp", "Cupom fiscal com valores e alíquotas de imposto dos três produtos (ENEM 2026 Q138)", "ilustracao"),
        ("2026:143_enunciado", 16, (298.0, 402.5, 525.5, 615.0), "q143.webp", "Quadrado ABCD no plano cartesiano com vértices D(5;7) e C(7;3) (ENEM 2026 Q143)", "geometria"),
        ("2026:145_enunciado", 17, (36.0, 418.0, 275.0, 520.0), "q145.webp", "Bancada de 60 cm por 200 cm com faixa sombreada de 5 cm entre fogão e pia (ENEM 2026 Q145)", "geometria"),
        ("2026:146_enunciado", 17, (293.5, 134.0, 544.0, 323.0), "q146.webp", "Gráfico de temperaturas máxima e mínima nos primeiros 15 dias (ENEM 2026 Q146)", "grafico"),
        ("2026:148_enunciado", 18, (42.0, 159.0, 255.0, 314.0), "q148.webp", "Tabuleiro formado por quatro círculos tangentes de raio 10 cm e disco de raio r (ENEM 2026 Q148)", "geometria"),
        ("2026:152_enunciado", 19, (34.0, 199.0, 277.0, 435.5), "q152.webp", "Trajetória parabólica do projétil com parâmetros D1, D2 e k (ENEM 2026 Q152)", "grafico"),
        ("2026:158_enunciado", 20, (291.0, 216.5, 532.0, 408.0), "q158.webp", "Matriz de notas atribuídas pelos diretores D1 a D5 aos candidatos C1 a C5 (ENEM 2026 Q158)", "ilustracao"),
        ("2026:160_enunciado", 21, (40.0, 145.0, 271.0, 364.5), "q160.webp", "Canteiros retangulares I, II e III delimitando triângulo retângulo central (ENEM 2026 Q160)", "geometria"),
        ("2026:162_enunciado", 21, (296.0, 289.0, 541.0, 585.0), "q162.webp", "Gráfico da Carga Tributária Bruta para t = 0, 1 e 2 (ENEM 2026 Q162)", "grafico"),
        ("2026:164_enunciado", 22, (25.0, 396.5, 272.0, 641.5), "q164.webp", "Mesa quadrada de bilhar com lado 206 cm e trajetória poligonal da bola branca (ENEM 2026 Q164)", "geometria"),
        ("2026:165_enunciado", 22, (289.0, 170.0, 534.0, 420.5), "q165.webp", "Modelo cilíndrico de foguete envolto por manta protetora (ENEM 2026 Q165)", "geometria"),
        ("2026:166_enunciado", 23, (123.5, 122.0, 450.5, 300.5), "q166.webp", "Planta baixa da escola em malha quadriculada 10 cm x 10 cm na escala 1:80 (ENEM 2026 Q166)", "geometria"),
        ("2026:168_enunciado", 24, (40.0, 158.0, 257.0, 396.0), "q168.webp", "Empilhamento de blocos retangulares frente aos planos alfa e beta (ENEM 2026 Q168)", "geometria"),
        ("2026:169_g1", 24, (291.0, 304.0, 533.0, 495.5), "q169.webp", "Gráfico 1 — Porcentagens de escolhas de alternativas na questão 1 por grupo (ENEM 2026 Q169)", "grafico"),
        ("2026:169_g2", 24, (305.0, 524.0, 535.0, 648.0), "q169-2.webp", "Gráfico 2 — Distribuição dos candidatos por grupo N0 a N5 (ENEM 2026 Q169)", "grafico"),
        ("2026:170_enunciado", 25, (35.5, 308.5, 538.5, 646.5), "q170.webp", "Gráficos de frequência relativa das notas de atratividade dos usuários 1 a 5 (ENEM 2026 Q170)", "grafico"),
        ("2026:171_enunciado", 26, (59.0, 146.0, 237.5, 316.5), "q171.webp", "Tampo da mesa obtido pela intersecção de três círculos centrados em A, B e C (ENEM 2026 Q171)", "geometria"),
        ("2026:174_enunciado", 27, (43.0, 177.0, 531.0, 455.5), "q174.webp", "Gráfico de unidades vendidas em jan/fev e estimativa no segundo semestre (ENEM 2026 Q174)", "grafico"),
        ("2026:175_enunciado", 28, (65.0, 143.0, 495.0, 228.0), "q175.webp", "Esquemas de deslocamento da câmera P nos instantes 0s, 10s e 15s (ENEM 2026 Q175)", "geometria"),
        ("2026:176_f1", 29, (53.5, 136.5, 257.5, 329.5), "q176-1.webp", "Figura 1 — Vista superior do mobiliário de cozinha 3,5 m x 3,5 m (ENEM 2026 Q176)", "geometria"),
        ("2026:176_f2", 29, (29.5, 374.5, 279.5, 567.5), "q176-2.webp", "Figura 2 — Planta baixa original para reforma (ENEM 2026 Q176)", "geometria"),
        ("2026:177_enunciado", 29, (355.0, 134.0, 482.0, 274.0), "q177.webp", "Quadro Abaporu com dimensões indicadas de 85 cm x 73 cm (ENEM 2026 Q177)", "ilustracao"),
    ]
    for chave, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[chave] = recortar_enunciado_regiao(
            pdf_2026, p_idx, rect_t, dir_2026 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2026.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2024() -> dict[str, object]:
    """Recorta alternativas graficas A-E (Q146, Q153, Q162) e limpa figuras de enunciado do ENEM 2024."""
    pdf_2024 = ENEM_PDF_2019.parent / "2024-2024_PV_impresso_D2_CD5.pdf"
    dir_2024 = RAIZ / "public" / "enem" / "figuras" / "2024"
    dir_2024.mkdir(parents=True, exist_ok=True)
    resultado: dict[str, object] = {}

    resultado["2024:146_alt"] = recortar_regioes_alt(
        pdf_2024,
        18,
        {
            "A": (44.5, 191.0, 282.0, 340.5),
            "B": (44.5, 384.0, 282.0, 534.5),
            "C": (44.5, 578.0, 280.0, 728.5),
            "D": (299.8, 191.0, 535.0, 340.5),
            "E": (299.8, 384.0, 538.5, 534.5),
        },
        dir_2024,
        "q146",
        "grafico",
        "Gráfico oscilatório da alternativa {letra} (ENEM 2024 Q146)",
    )
    resultado["2024:153_alt"] = recortar_regioes_alt(
        pdf_2024,
        22,
        {
            "A": (44.5, 306.0, 225.0, 448.0),
            "B": (44.5, 448.0, 225.0, 587.5),
            "C": (44.5, 588.0, 225.0, 729.5),
            "D": (299.8, 306.0, 480.0, 448.0),
            "E": (299.8, 448.0, 480.0, 587.5),
        },
        dir_2024,
        "q153",
        "grafico",
        "Gráfico maior altura x tempo da alternativa {letra} (ENEM 2024 Q153)",
    )
    resultado["2024:162_alt"] = recortar_regioes_alt(
        pdf_2024,
        25,
        {
            "A": (302.8, 456.0, 391.5, 546.0),
            "B": (302.8, 550.5, 391.5, 640.5),
            "C": (302.8, 645.5, 391.5, 735.5),
            "D": (429.0, 456.0, 517.5, 545.5),
            "E": (429.0, 550.5, 517.5, 640.5),
        },
        dir_2024,
        "q162",
        "geometria",
        "Projeção ortogonal da trajetória ABCDEF na alternativa {letra} (ENEM 2024 Q162)",
    )

    enunciados_especs = [
        ("2024:142_enunciado", 16, (310.0, 200.0, 517.0, 413.8), "q142.webp", "Comparação visual das telas de 3 1/2 polegadas e 4 5/6 polegadas (ENEM 2024 Q142)", "geometria"),
        ("2024:162_enunciado", 25, (296.0, 165.0, 531.0, 426.0), "q162.webp", "Trajetória retilínea ABCDEF entre paredes ortogonais (ENEM 2024 Q162)", "geometria"),
        ("2024:163_enunciado", 26, (62.0, 260.0, 249.0, 481.0), "q163.webp", "Microscópio óptico indicando lente ocular e lentes objetivas (ENEM 2024 Q163)", "ilustracao"),
        ("2024:168_enunciado", 27, (296.0, 133.0, 531.0, 591.0), "q168.webp", "Gráficos relacionando as grandezas I e II e as grandezas II e III (ENEM 2024 Q168)", "grafico"),
        ("2024:169_enunciado", 28, (33.5, 122.0, 278.5, 264.8), "q169.webp", "Quadro de etapas de inserção e cópia de carinhas no visor (ENEM 2024 Q169)", "ilustracao"),
        ("2024:171_enunciado", 28, (362.0, 230.5, 465.0, 388.0), "q171.webp", "Trapézio retângulo PQRS afixado pelo lado PS na vareta de rotação (ENEM 2024 Q171)", "geometria"),
        ("2024:175_enunciado", 29, (290.0, 149.0, 537.0, 354.5), "q175.webp", "Gráfico de exportações e importações entre junho de 2009 e junho de 2010 (ENEM 2024 Q175)", "grafico"),
        ("2024:179_enunciado", 30, (293.0, 152.0, 534.0, 348.5), "q179.webp", "Gráfico da temperatura da caneca ao longo do tempo em minuto (ENEM 2024 Q179)", "grafico"),
    ]
    for chave, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[chave] = recortar_enunciado_regiao(
            pdf_2024, p_idx, rect_t, dir_2024 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2024.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2023() -> dict[str, list[dict[str, object]]]:
    """Recorta alternativas graficas A-E (Q153, Q167, Q172) e figuras de enunciado do ENEM 2023."""
    pdf_2023 = ENEM_PDF_2019.parent / "2023-2023_PV_impresso_D2_CD5.pdf"
    dir_2023 = RAIZ / "public" / "enem" / "figuras" / "2023"
    dir_2023.mkdir(parents=True, exist_ok=True)
    resultado: dict[str, object] = {}

    resultado["2023:153_alt"] = recortar_regioes_alt(
        pdf_2023,
        21,
        {
            "A": (305.0, 128.0, 524.0, 210.0),
            "B": (305.0, 227.0, 524.0, 309.0),
            "C": (305.0, 321.0, 524.0, 403.0),
            "D": (305.0, 415.0, 524.0, 497.0),
            "E": (305.0, 509.0, 524.0, 591.0),
        },
        dir_2023,
        "q153",
        "grafico",
        "Gráfico Altura x Tempo da alternativa {letra} (ENEM 2023 Q153)",
    )
    resultado["2023:167_alt"] = recortar_regioes_alt(
        pdf_2023,
        26,
        {
            "A": (47.0, 263.0, 226.0, 357.8),
            "B": (47.0, 358.6, 226.0, 451.8),
            "C": (47.0, 452.6, 226.0, 544.5),
            "D": (47.0, 545.2, 226.0, 636.4),
            "E": (47.0, 637.1, 226.0, 731.0),
        },
        dir_2023,
        "q167",
        "grafico",
        "Gráfico Volume de água x Tempo da alternativa {letra} (ENEM 2023 Q167)",
    )
    resultado["2023:172_alt"] = recortar_regioes_alt(
        pdf_2023,
        27,
        {
            "A": (309.5, 302.0, 362.0, 358.0),
            "B": (309.5, 366.0, 362.0, 422.0),
            "C": (309.5, 428.0, 362.0, 476.0),
            "D": (309.5, 484.0, 412.0, 540.0),
            "E": (309.5, 546.0, 402.0, 603.0),
        },
        dir_2023,
        "q172",
        "geometria",
        "Vista superior da trajetória do vigilante na alternativa {letra} (ENEM 2023 Q172)",
    )

    enunciados_especs = [
        ("2023:138_enunciado", 15, (288.5, 411.5, 536.5, 503.0), "q138.webp", "Tela do instrumento de controle de voo mostrando altitude em função da distância (ENEM 2023 Q138)", "grafico"),
        ("2023:146_enunciado", 19, (30.5, 279.0, 278.5, 445.0), "q146.webp", "Foto da construção da cisterna cilíndrica (ENEM 2023 Q146)", "ilustracao"),
        ("2023:147_enunciado", 19, (292.0, 72.0, 536.0, 200.0), "q147.webp", "Campo com jogadores Q1 a Q6, trave AB e ângulo alfa (ENEM 2023 Q147)", "geometria"),
        ("2023:152_enunciado", 21, (40.0, 150.0, 268.0, 338.8), "q152.webp", "Seis primeiros números figurados pentagonais: 1, 5, 12, 22, 35 e 51 (ENEM 2023 Q152)", "geometria"),
        ("2023:154_enunciado", 22, (31.5, 180.5, 278.0, 316.0), "q154.webp", "Gráfico de dispersão de massa corporal (kg) e altura (m) de dez estudantes (ENEM 2023 Q154)", "grafico"),
        ("2023:162_enunciado", 24, (33.0, 392.0, 275.0, 593.6), "q162.webp", "Gráfico comparando valores das criptomoedas A e B ao longo do tempo (ENEM 2023 Q162)", "grafico"),
        ("2023:172_enunciado", 27, (288.0, 62.0, 536.0, 256.0), "q172.webp", "Gráfico da distância do vigilante à base em função do tempo (ENEM 2023 Q172)", "grafico"),
    ]
    for chave, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[chave] = recortar_enunciado_regiao(
            pdf_2023, p_idx, rect_t, dir_2023 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2023.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2022() -> dict[str, object]:
    """Recorta alternativas graficas A-E (Q158, Q163, Q165, Q178) e limpa figuras de enunciado do ENEM 2022."""
    pdf_2022 = ENEM_PDF_2019.parent / "2022-2022_PV_impresso_D2_CD5.pdf"
    dir_2022 = RAIZ / "public" / "enem" / "figuras" / "2022"
    dir_2022.mkdir(parents=True, exist_ok=True)
    resultado: dict[str, object] = {}

    resultado["2022:158_alt"] = recortar_regioes_alt(
        pdf_2022,
        22,
        {
            "A": (308.0, 93.0, 389.5, 155.5),
            "B": (308.0, 158.0, 389.5, 220.5),
            "C": (308.0, 223.0, 389.5, 285.5),
            "D": (308.0, 288.5, 389.5, 351.0),
            "E": (308.0, 353.5, 389.5, 416.0),
        },
        dir_2022,
        "q158",
        "geometria",
        "Planificação do cubo na alternativa {letra} (ENEM 2022 Q158)",
    )
    resultado["2022:163_alt"] = recortar_regioes_alt(
        pdf_2022,
        24,
        {
            "A": (49.5, 484.5, 158.0, 593.0),
            "B": (220.5, 484.5, 329.0, 593.0),
            "C": (389.5, 484.5, 498.5, 593.0),
            "D": (49.5, 613.5, 158.0, 722.0),
            "E": (220.5, 613.5, 329.0, 722.0),
        },
        dir_2022,
        "q163",
        "geometria",
        "Figura plana desdobrada da alternativa {letra} (ENEM 2022 Q163)",
    )
    resultado["2022:165_alt"] = recortar_regioes_alt(
        pdf_2022,
        25,
        {
            "A": (306.5, 379.5, 365.5, 438.5),
            "B": (306.5, 451.0, 365.5, 509.5),
            "C": (306.5, 522.0, 365.5, 581.0),
            "D": (306.5, 593.5, 365.5, 652.0),
            "E": (306.5, 665.0, 365.5, 723.5),
        },
        dir_2022,
        "q165",
        "geometria",
        "Vista superior da projeção ortogonal na alternativa {letra} (ENEM 2022 Q165)",
    )
    resultado["2022:178_alt"] = recortar_regioes_alt(
        pdf_2022,
        30,
        {
            "A": (46.0, 437.0, 200.0, 472.0),
            "B": (46.0, 499.0, 200.0, 534.0),
            "C": (46.0, 560.5, 200.0, 596.0),
            "D": (46.0, 621.5, 200.0, 657.0),
            "E": (46.0, 681.5, 200.0, 717.0),
        },
        dir_2022,
        "q178",
        "geometria",
        "Projeção ortogonal do trajeto do robô na alternativa {letra} (ENEM 2022 Q178)",
    )

    enunciados_especs = [
        ("2022:158_f1", 22, (91.0, 394.0, 218.0, 510.5), "q158.webp", "Figura 1 — Planificação modelo do cubo sem faces pintadas (ENEM 2022 Q158)", "geometria"),
        ("2022:162_f1", 23, (296.0, 227.5, 527.0, 330.0), "q162.webp", "Figura 1 — Exemplos de preenchimento em linha, coluna e diagonal no bingo (ENEM 2022 Q162)", "ilustracao"),
        ("2022:162_f2", 23, (367.0, 431.0, 450.0, 526.2), "q162-2.webp", "Figura 2 — Cartela de Pedro com 03, 48, 27 e 07 assinalados (ENEM 2022 Q162)", "ilustracao"),
        ("2022:163_f1", 24, (57.0, 132.0, 507.0, 250.5), "q163.webp", "Figuras 1, 2 e 3 — Sequência de duas dobras do quadrado ao redor do ponto O (ENEM 2022 Q163)", "geometria"),
        ("2022:163_f2", 24, (169.0, 331.0, 402.0, 454.5), "q163-2.webp", "Figuras 4 e 5 — Arco de centro R e raio OM/2 recortado no papel dobrado (ENEM 2022 Q163)", "geometria"),
        ("2022:165_enunciado", 25, (293.0, 161.0, 530.0, 338.0), "q165.webp", "Globo terrestre com Meridianos 1 e 2, Linha do Equador e plano alfa (ENEM 2022 Q165)", "geometria"),
        ("2022:171_f2", 27, (294.0, 419.0, 521.0, 596.0), "q171-2.webp", "Detalhe do espaçamento de 1 metro entre os encostos das fileiras (ENEM 2022 Q171)", "geometria"),
        ("2022:179_enunciado", 30, (288.0, 151.5, 535.0, 336.5), "q179.webp", "Planta baixa com varanda em L e medidas 16 cm, 5 cm, 18,4 cm e 4 cm na escala 1:50 (ENEM 2022 Q179)", "geometria"),
        ("2022:180_enunciado", 30, (287.5, 518.0, 537.0, 653.0), "q180.webp", "Gráfico linear das vendas dos setores Adulto e Infantil entre os dias 10 e 30 (ENEM 2022 Q180)", "grafico"),
    ]
    for chave, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[chave] = recortar_enunciado_regiao(
            pdf_2022, p_idx, rect_t, dir_2022 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2022.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2020() -> dict[str, object]:
    """Recorta alternativas graficas A-E (Q136, Q137, Q159, Q173) e limpa/adiciona figuras de enunciado do ENEM 2020."""
    pdf_2020 = ENEM_PDF_2019.parent / "2020-2020_PV_impresso_D2_CD5.pdf"
    dir_2020 = RAIZ / "public" / "enem" / "figuras" / "2020"
    dir_2020.mkdir(parents=True, exist_ok=True)
    resultado: dict[str, object] = {}

    resultado["2020:136_alt"] = recortar_regioes_alt(
        pdf_2020,
        15,
        {
            "A": (51.0, 313.0, 228.5, 442.0),
            "B": (53.5, 451.0, 231.0, 580.0),
            "C": (55.5, 594.0, 230.5, 724.0),
            "D": (307.0, 314.5, 482.0, 444.5),
            "E": (306.5, 448.5, 481.5, 584.0),
        },
        dir_2020,
        "q136",
        "grafico",
        "Gráfico do lucro em função da quantidade de itens produzidos na alternativa {letra} (ENEM 2020 Q136)",
    )
    resultado["2020:137_alt"] = recortar_regioes_alt(
        pdf_2020,
        16,
        {
            "A": (55.5, 326.5, 187.0, 458.5),
            "B": (55.5, 462.5, 187.0, 594.5),
            "C": (55.5, 598.5, 187.0, 730.0),
            "D": (306.0, 326.5, 438.0, 458.5),
            "E": (306.0, 462.5, 438.0, 594.5),
        },
        dir_2020,
        "q137",
        "geometria",
        "Projeções ortogonais do sólido de quatro cubos nos três planos na alternativa {letra} (ENEM 2020 Q137)",
    )
    resultado["2020:159_alt"] = recortar_regioes_alt(
        pdf_2020,
        24,
        {
            "A": (52.5, 283.0, 133.5, 343.0),
            "B": (52.5, 348.0, 133.5, 408.0),
            "C": (52.5, 413.0, 133.0, 473.0),
            "D": (176.5, 283.0, 256.5, 341.8),
            "E": (176.5, 345.0, 256.5, 400.0),
        },
        dir_2020,
        "q159",
        "geometria",
        "Planta do telhado de três caídas de água na alternativa {letra} (ENEM 2020 Q159)",
    )
    resultado["2020:173_alt"] = recortar_regioes_alt(
        pdf_2020,
        28,
        {
            "A": (311.0, 113.0, 412.5, 194.0),
            "B": (310.5, 196.5, 412.5, 277.5),
            "C": (311.0, 279.5, 412.5, 360.8),
            "D": (311.5, 363.5, 412.5, 443.0),
            "E": (311.0, 447.0, 410.5, 524.5),
        },
        dir_2020,
        "q173",
        "grafico",
        "Gráfico da altura do líquido em função do tempo na alternativa {letra} (ENEM 2020 Q173)",
    )

    enunciados_especs = [
        ("2020:136_enunciado", 15, (183.5, 137.0, 376.0, 278.8), "q136.webp", "Gráfico de receita e custo de produção em função da quantidade de itens produzidos (ENEM 2020 Q136)", "grafico"),
        ("2020:142_enunciado", 18, (100.0, 494.5, 209.0, 582.8), "q142.webp", "Malha quadriculada 5 por 5 representando as ruas do condomínio e os pontos A, C e B (ENEM 2020 Q142)", "geometria"),
        ("2020:149_enunciado", 20, (287.0, 251.5, 538.0, 355.5), "q149.webp", "Mapa dos 42 assentos do ônibus destacando em escuro os 16 já vendidos (ENEM 2020 Q149)", "ilustracao"),
        ("2020:151_enunciado", 21, (28.5, 399.5, 279.0, 621.0), "q151.webp", "Gráficos de barras de peças produzidas e horas trabalhadas do Dia 1 ao Dia 5 (ENEM 2020 Q151)", "grafico"),
        ("2020:155_enunciado", 23, (35.5, 158.0, 268.5, 275.5), "q155.webp", "Gráfico de colunas sobre jovens em atividade entre 15 e 29 anos em percentual (ENEM 2020 Q155)", "grafico"),
        ("2020:159_enunciado", 24, (31.5, 158.0, 273.5, 232.0), "q159.webp", "Figura 1 com casa e planta de telhado de duas águas e Figura 2 com casa de telhado de três caídas (ENEM 2020 Q159)", "geometria"),
        ("2020:167_f1", 26, (293.5, 172.0, 532.0, 350.0), "q167.webp", "Gráfico de colunas com o preço unitário em real dos perfumes I a V (ENEM 2020 Q167)", "grafico"),
        ("2020:167_f2", 26, (297.5, 366.0, 525.5, 550.0), "q167-2.webp", "Gráfico de setores com a porcentagem da quantidade vendida de cada perfume (ENEM 2020 Q167)", "grafico"),
        ("2020:180_enunciado", 30, (290.0, 170.5, 535.5, 359.0), "q180.webp", "Esquema tridimensional do pergolado com vãos de 30 cm entre vigas paralelas e detalhe ampliado (ENEM 2020 Q180)", "geometria"),
    ]
    for chave, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[chave] = recortar_enunciado_regiao(
            pdf_2020, p_idx, rect_t, dir_2020 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2020.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2017() -> dict[str, object]:
    """Recorta alternativas graficas A-E (Q156) e limpa/adiciona figuras de enunciado do ENEM 2017."""
    pdf_2017 = ENEM_PDF_2019.parent / "2017-2017_PV_impresso_D2_CD5.pdf"
    dir_2017 = RAIZ / "public" / "enem" / "figuras" / "2017"
    dir_2017.mkdir(parents=True, exist_ok=True)
    resultado: dict[str, object] = {}

    resultado["2017:156_alt"] = recortar_regioes_alt(
        pdf_2017,
        21,
        {
            "A": (65.3, 253.6, 225.5, 387.6),
            "B": (65.1, 386.0, 223.4, 518.5),
            "C": (65.1, 521.6, 223.1, 653.8),
            "D": (319.0, 253.7, 479.2, 387.8),
            "E": (319.0, 386.0, 479.2, 520.1),
        },
        dir_2017,
        "q156",
        "grafico",
        "Gráfico do tempo de funcionamento da bomba até encher o reservatório na alternativa {letra} (ENEM 2017 Q156)",
    )

    enunciados_especs: list[tuple[str, int, tuple[float, float, float, float], str, str, str]] = [
        ("2017:158_enunciado", 22, (292.8, 201.0, 545.5, 367.5), "q158.webp", "Mapa do bairro com quadras numeradas de 1 a 16, pontos de ônibus de 1 a 5, localização X da padaria e rosa dos ventos (ENEM 2017 Q158)", "geometria"),
        ("2017:173_enunciado", 27, (35.8, 124.5, 543.4, 495.6), "q173.webp", "Gráfico da quantidade de água armazenada ao longo das horas do dia nos reservatórios A e B com eixos verticais distintos (ENEM 2017 Q173)", "grafico"),
        ("2017:176_enunciado", 29, (88.5, 133.5, 492.6, 276.0), "q176.webp", "Figura 1 com a capela da Lagoa da Pampulha e Figura 2 com a vista frontal da abóbada parabólica de altura H e base 5 m (ENEM 2017 Q176)", "geometria"),
        ("2017:177_f1", 29, (106.0, 500.0, 281.0, 646.0), "q177.webp", "Gráfico de setores com a distribuição percentual dos clientes por tempo de acesso na sexta-feira (ENEM 2017 Q177)", "grafico"),
        ("2017:177_f2", 29, (307.0, 500.0, 473.0, 646.0), "q177-2.webp", "Gráfico de setores com a distribuição percentual dos clientes por tempo de acesso no sábado (ENEM 2017 Q177)", "grafico"),
        ("2017:178_f1", 30, (42.0, 134.0, 270.0, 327.5), "q178.webp", "Gráfico 1 de colunas completo com eixo vertical de 0% a 70% para os candidatos A e B (ENEM 2017 Q178)", "grafico"),
        ("2017:178_f2", 30, (42.0, 360.0, 270.0, 531.5), "q178-2.webp", "Gráfico 2 de colunas truncado com eixo vertical de 20% a 70% para os candidatos A e B (ENEM 2017 Q178)", "grafico"),
        ("2017:180_enunciado", 30, (293.6, 461.6, 545.6, 606.8), "q180.webp", "Esquema da seção circular do melão esférico de centro O, raio r e calota inferior de altura h a ser cortada (ENEM 2017 Q180)", "geometria"),
    ]
    for chave, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[chave] = recortar_enunciado_regiao(
            pdf_2017, p_idx, rect_t, dir_2017 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2017.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2016() -> dict[str, object]:
    """Recorta alternativas graficas A-E (Q172, Q178) e limpa figuras de enunciado (Q159, Q171) do ENEM 2016."""
    pdf_2016 = ENEM_PDF_2019.parent / "2016-2016_PV_impresso_D2_CD5.pdf"
    dir_2016 = RAIZ / "public" / "enem" / "figuras" / "2016"
    dir_2016.mkdir(parents=True, exist_ok=True)
    resultado: dict[str, object] = {}

    resultado["2016:172_alt"] = recortar_regioes_alt(
        pdf_2016,
        28,
        {
            "A": (78.0, 419.0, 175.0, 509.0),
            "B": (78.0, 534.0, 175.0, 594.0),
            "C": (78.0, 622.0, 175.0, 645.0),
            "D": (78.0, 670.0, 175.0, 692.0),
            "E": (78.0, 720.0, 175.0, 752.0),
        },
        dir_2016,
        "q172",
        "geometria",
        "Projeção ortogonal no plano alfa do caminho ABC traçado no globo terrestre na alternativa {letra} (ENEM 2016 Q172)",
    )
    resultado["2016:178_alt"] = recortar_regioes_alt(
        pdf_2016,
        30,
        {
            "A": (74.0, 322.0, 112.0, 373.0),
            "B": (74.0, 412.0, 112.0, 463.0),
            "C": (74.0, 503.0, 112.0, 573.0),
            "D": (74.0, 592.0, 112.0, 666.0),
            "E": (74.0, 684.0, 112.0, 759.0),
        },
        dir_2016,
        "q178",
        "geometria",
        "Esboço da vista lateral da cadeira dobrável fechada na alternativa {letra} (ENEM 2016 Q178)",
    )

    enunciados_especs: list[tuple[str, int, tuple[float, float, float, float], str, str, str]] = [
        ("2016:159_enunciado", 24, (115.0, 322.2, 255.0, 446.0), "q159.webp", "Bloco de madeira com perfurações quadrada Q, retangular R, triangular equilátera T e circular pontilhada C (ENEM 2016 Q159)", "geometria"),
        ("2016:171_enunciado", 27, (345.0, 435.5, 535.0, 588.8), "q171.webp", "Sistema cartesiano xOy mostrando os pontos F(-1, 1) e B(1, -1) ligados por segmento retilíneo e semicircunferência (ENEM 2016 Q171)", "geometria"),
    ]
    for chave, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[chave] = recortar_enunciado_regiao(
            pdf_2016, p_idx, rect_t, dir_2016 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2016.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2015() -> dict[str, object]:
    """Recorta alternativas graficas A-E (Q138, Q148) e limpa/re-recorta figuras (Q142, Q143, Q147, Q148, Q150) do ENEM 2015."""
    pdf_2015 = ENEM_PDF_2019.parent / "2015-2015_PV_impresso_D2_CD5.pdf"
    dir_2015 = RAIZ / "public" / "enem" / "figuras" / "2015"
    dir_2015.mkdir(parents=True, exist_ok=True)
    resultado: dict[str, object] = {}

    resultado["2015:138_alt"] = recortar_regioes_alt(
        pdf_2015,
        18,
        {
            "A": (322.0, 214.0, 496.0, 317.0),
            "B": (322.0, 322.0, 496.0, 425.0),
            "C": (322.0, 430.0, 496.0, 533.0),
            "D": (322.0, 536.0, 496.0, 639.0),
            "E": (322.0, 643.5, 496.0, 745.2),
        },
        dir_2015,
        "q138",
        "grafico",
        "Gráfico do valor mensal pago em reais pelo número de ligações na alternativa {letra} (ENEM 2015 Q138)",
    )
    resultado["2015:148_alt"] = recortar_regioes_alt(
        pdf_2015,
        22,
        {
            "A": (55.0, 382.0, 114.0, 436.0),
            "B": (55.0, 453.0, 114.0, 507.0),
            "C": (55.0, 524.0, 114.0, 578.0),
            "D": (55.0, 595.0, 114.0, 651.0),
            "E": (55.0, 668.0, 114.0, 722.0),
        },
        dir_2015,
        "q148",
        "geometria",
        "Formato da bandeirinha após desdobrar a folha cortada na alternativa {letra} (ENEM 2015 Q148)",
    )

    enunciados_especs: list[tuple[str, int, tuple[float, float, float, float], str, str, str]] = [
        ("2015:142_enunciado", 20, (34.0, 212.0, 288.0, 384.0), "q142.webp", "Tabela completa de notas das escolas de samba I a V nos quesitos 1 a 4 e Total (ENEM 2015 Q142)", "tabela"),
        ("2015:143_enunciado", 20, (296.0, 145.0, 558.0, 353.0), "q143.webp", "Contêiner modelo de dimensões 6,4 m por 2,5 m por 2,5 m (Figura 1) (ENEM 2015 Q143)", "ilustracao"),
        ("2015:147_enunciado", 21, (356.0, 506.0, 484.0, 572.5), "q147.webp", "Imagem da caneta aplicadora de insulina com refil (ENEM 2015 Q147)", "ilustracao"),
        ("2015:148_enunciado", 22, (73.0, 213.0, 246.0, 325.0), "q148.webp", "Figura 1 (folha quadrada ABCD) e Figura 2 (folha dobrada com pontos médios O, N, ponto M e linhas pontilhadas de corte) (ENEM 2015 Q148)", "geometria"),
        ("2015:150_enunciado", 22, (294.0, 374.0, 547.0, 538.5), "q150.webp", "Gráficos de setores PET RECICLADO 2010: Usos Finais e subdivisão de Usos Finais Têxteis (ENEM 2015 Q150)", "grafico"),
    ]
    for chave, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[chave] = recortar_enunciado_regiao(
            pdf_2015, p_idx, rect_t, dir_2015 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2015.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2014() -> dict[str, object]:
    """Recorta alternativas graficas A-E (Q139, Q140, Q153, Q154) e limpa figuras de enunciado (Q136-2, Q141, Q148-2, Q153, Q154, Q157, Q172) do ENEM 2014."""
    pdf_2014 = ENEM_PDF_2019.parent / "2014-2014_PV_impresso_D2_CD5.pdf"
    dir_2014 = RAIZ / "public" / "enem" / "figuras" / "2014"
    dir_2014.mkdir(parents=True, exist_ok=True)
    resultado: dict[str, object] = {}

    resultado["2014:139_alt"] = recortar_regioes_alt(
        pdf_2014,
        19,
        {
            "A": (54.0, 300.0, 144.0, 370.0),
            "B": (54.0, 390.0, 144.0, 460.0),
            "C": (54.0, 480.0, 144.0, 550.0),
            "D": (54.0, 569.0, 144.0, 638.0),
            "E": (54.0, 657.5, 144.0, 727.0),
        },
        dir_2014,
        "q139",
        "grafico",
        "Gráfico da altura h da água em função do tempo t na alternativa {letra} (ENEM 2014 Q139)",
    )
    resultado["2014:140_alt"] = recortar_regioes_alt(
        pdf_2014,
        19,
        {
            "A": (314.0, 202.0, 422.0, 280.0),
            "B": (314.0, 326.0, 422.0, 383.0),
            "C": (314.0, 432.0, 422.0, 523.0),
            "D": (314.0, 541.5, 422.0, 630.5),
            "E": (314.0, 656.0, 422.0, 732.5),
        },
        dir_2014,
        "q140",
        "geometria",
        "Forma do adesivo planificado para o cone na alternativa {letra} (ENEM 2014 Q140)",
    )
    resultado["2014:153_alt"] = recortar_regioes_alt(
        pdf_2014,
        23,
        {
            "A": (312.0, 504.0, 360.0, 550.0),
            "B": (312.0, 552.0, 360.0, 598.0),
            "C": (312.0, 599.5, 360.0, 646.0),
            "D": (312.0, 647.5, 360.0, 694.0),
            "E": (312.0, 695.5, 360.0, 742.0),
        },
        dir_2014,
        "q153",
        "ilustracao",
        "Placa de sinalização com limite de velocidade na alternativa {letra} (ENEM 2014 Q153)",
    )
    resultado["2014:154_alt"] = recortar_regioes_alt(
        pdf_2014,
        24,
        {
            "A": (50.0, 343.0, 134.0, 411.0),
            "B": (50.0, 430.0, 134.0, 492.0),
            "C": (50.0, 499.0, 134.0, 579.0),
            "D": (50.0, 587.0, 134.0, 656.0),
            "E": (50.0, 670.0, 134.0, 735.0),
        },
        dir_2014,
        "q154",
        "geometria",
        "Projeção ortogonal sobre o piso na alternativa {letra} (ENEM 2014 Q154)",
    )

    enunciados_especs: list[tuple[str, int, tuple[float, float, float, float], str, str, str]] = [
        ("2014:136_2_enunciado", 18, (36.0, 371.0, 281.0, 608.6), "q136-2.webp", "Figura 2: Folha de papel 42 cm x 30 cm com margens proibidas de 3 cm e região disponível (ENEM 2014 Q136)", "geometria"),
        ("2014:141_enunciado", 20, (35.5, 134.0, 286.0, 250.5), "q141.webp", "Gráfico completo de taxas de desemprego aberto, oculto e total de Jan. a Dez. (ENEM 2014 Q141)", "grafico"),
        ("2014:148_2_enunciado", 22, (35.5, 413.0, 286.0, 623.0), "q148-2.webp", "Gráfico 2: Número de funcionários por grau de instrução em 2013 e 2014 (ENEM 2014 Q148)", "grafico"),
        ("2014:153_enunciado", 23, (302.0, 122.2, 536.0, 313.8), "q153.webp", "Ilustração do sistema de dois radares separados por 2,1 km para medição de velocidade média (ENEM 2014 Q153)", "ilustracao"),
        ("2014:154_enunciado", 24, (93.0, 162.5, 229.0, 295.6), "q154.webp", "Escada circular com pilar central P e pontos A, B, C, D e E (ENEM 2014 Q154)", "geometria"),
        ("2014:157_enunciado", 25, (62.0, 154.5, 258.0, 380.0), "q157.webp", "Gráfico de valor mensal em reais pelo tempo mensal em minutos dos planos A a E (ENEM 2014 Q157)", "grafico"),
        ("2014:172_enunciado", 29, (33.5, 151.0, 286.0, 317.0), "q172.webp", "Gráfico das bactérias das espécies I e II de Seg. a Dom. (ENEM 2014 Q172)", "grafico"),
    ]
    for chave, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[chave] = recortar_enunciado_regiao(
            pdf_2014, p_idx, rect_t, dir_2014 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2014.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2013() -> dict[str, object]:
    """Recorta alternativas graficas A-E (Q138, Q142, Q160, Q173) e limpa/adiciona figuras de enunciado (Q136, Q138, Q139, Q145, Q150, Q169, Q171, Q172, Q178) do ENEM 2013."""
    pdf_2013 = ENEM_PDF_2019.parent / "2013-dia2_caderno5_amarelo.pdf"
    dir_2013 = RAIZ / "public" / "enem" / "figuras" / "2013"
    dir_2013.mkdir(parents=True, exist_ok=True)
    resultado: dict[str, object] = {}

    resultado["2013:138_alt"] = recortar_regioes_alt(
        pdf_2013,
        18,
        {
            "A": (310.0, 353.0, 395.0, 504.0),
            "B": (310.0, 510.0, 390.0, 651.0),
            "C": (310.0, 659.0, 396.0, 738.0),
            "D": (460.0, 392.0, 542.0, 468.0),
            "E": (460.0, 540.0, 542.0, 616.0),
        },
        dir_2013,
        "q138",
        "grafico",
        "Gráfico Força x Tempo dos cinco satélites na alternativa {letra} (ENEM 2013 Q138)",
    )
    resultado["2013:142_alt"] = recortar_regioes_alt(
        pdf_2013,
        20,
        {
            "A": (66.0, 250.0, 212.0, 395.0),
            "B": (66.0, 424.0, 212.0, 569.0),
            "C": (66.0, 586.0, 212.0, 725.0),
            "D": (328.0, 250.0, 472.0, 394.0),
            "E": (328.0, 421.0, 472.0, 565.0),
        },
        dir_2013,
        "q142",
        "grafico",
        "Representação dos cinco conjuntos no plano cartesiano na alternativa {letra} (ENEM 2013 Q142)",
    )
    resultado["2013:160_alt"] = recortar_regioes_alt(
        pdf_2013,
        25,
        {
            "A": (50.0, 254.0, 162.0, 324.0),
            "B": (50.0, 335.0, 162.0, 406.0),
            "C": (50.0, 417.0, 162.0, 488.0),
            "D": (50.0, 501.0, 162.0, 611.0),
            "E": (50.0, 622.0, 162.0, 734.0),
        },
        dir_2013,
        "q160",
        "geometria",
        "Nova figura obtida por simetria em relação ao ponto O na alternativa {letra} (ENEM 2013 Q160)",
    )
    resultado["2013:173_alt"] = recortar_regioes_alt(
        pdf_2013,
        28,
        {
            "A": (335.0, 456.0, 428.0, 488.0),
            "B": (335.0, 492.0, 428.0, 528.0),
            "C": (335.0, 538.0, 428.0, 610.0),
            "D": (335.0, 614.0, 428.0, 680.0),
            "E": (335.0, 685.0, 428.0, 742.0),
        },
        dir_2013,
        "q173",
        "geometria",
        "Projeção ortogonal no chão das trajetórias A e B na alternativa {letra} (ENEM 2013 Q173)",
    )

    enunciados_especs: list[tuple[str, int, tuple[float, float, float, float], str, str, str]] = [
        ("2013:136_enunciado", 18, (98.0, 139.0, 226.0, 292.0), "q136.webp", "Interior parabólico da taça com vértice V no eixo x e altura C do líquido (ENEM 2013 Q136)", "geometria"),
        ("2013:138_enunciado", 18, (358.0, 205.5, 483.0, 324.2), "q138.webp", "Esquema das trajetórias circulares dos satélites A, B, C, D e E em torno da Terra (ENEM 2013 Q138)", "geometria"),
        ("2013:139_enunciado", 19, (36.0, 144.0, 282.0, 311.5), "q139.webp", "Gráfico Crescimento - Indústria: Brasil, São Paulo (Estado), São Paulo (Capital) e Guarulhos (ENEM 2013 Q139)", "grafico"),
        ("2013:145_enunciado", 21, (358.0, 58.0, 482.0, 176.2), "q145.webp", "Planta circular da piscina de raio R com ilha de lazer concêntrica de raio r (ENEM 2013 Q145)", "geometria"),
        ("2013:150_enunciado", 22, (325.0, 166.0, 490.0, 296.8), "q150.webp", "Gráfico de setores dos 200 hotéis por valor da diária A, B, C e D (ENEM 2013 Q150)", "grafico"),
        ("2013:169_enunciado", 27, (364.0, 108.0, 477.0, 196.2), "q169.webp", "Forma de bolo composta por dois troncos de cone concêntricos (ENEM 2013 Q169)", "geometria"),
        ("2013:171_enunciado", 28, (115.0, 128.0, 202.0, 278.0), "q171.webp", "Taça com raios AC na borda superior e BD na base circular (ENEM 2013 Q171)", "geometria"),
        ("2013:172_enunciado", 28, (62.0, 657.0, 255.0, 738.0), "q172.webp", "Dois postes AC=4 m e BD=6 m ligados por cabos AD e BC com haste central EF (ENEM 2013 Q172)", "geometria"),
        ("2013:178_enunciado", 30, (106.0, 414.0, 216.0, 520.4), "q178.webp", "Três canos de raio 30 cm soldados dentro de um cano de raio R com folga de 10 cm (ENEM 2013 Q178)", "geometria"),
    ]
    for chave, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[chave] = recortar_enunciado_regiao(
            pdf_2013, p_idx, rect_t, dir_2013 / fname, alt, tv
        )

    # Mascara em branco o canto superior esquerdo de q178.webp onde o final "a:" de "conforme a figura:" vaza acima do arco
    import fitz as _fitz_178
    with _fitz_178.open(pdf_2013) as _doc178:
        _pix178 = _doc178[30].get_pixmap(matrix=_fitz_178.Matrix(3.0, 3.0), clip=_fitz_178.Rect(106.0, 414.0, 216.0, 520.4), alpha=False)
        _im178 = Image.frombytes("RGB", [_pix178.width, _pix178.height], _pix178.samples)
        from PIL import ImageDraw as _ImageDraw178
        _ImageDraw178.Draw(_im178).rectangle([0, 0, int((120.0 - 106.0) * 3.0), int((424.0 - 414.0) * 3.0)], fill=(255, 255, 255))
        _meta178 = aparar_e_salvar_webp(_im178, dir_2013 / "q178.webp")
        resultado["2013:178_enunciado"][0]["largura"] = _meta178["largura"]
        resultado["2013:178_enunciado"][0]["altura"] = _meta178["altura"]

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2013.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2012() -> dict[str, object]:
    """Recorta alternativas graficas A-E (Q145, Q154, Q166, Q179) e limpa/adiciona figuras de enunciado (Q137, Q140, Q143, Q148, Q151, Q158, Q164, Q175) do ENEM 2012."""
    pdf_2012 = ENEM_PDF_2019.parent / "2012-dia2_caderno5_amarelo.pdf"
    dir_2012 = RAIZ / "public" / "enem" / "figuras" / "2012"
    dir_2012.mkdir(parents=True, exist_ok=True)
    resultado: dict[str, object] = {}

    resultado["2012:145_alt"] = recortar_regioes_alt(
        pdf_2012,
        21,
        {
            "A": (325.0, 94.0, 537.0, 216.0),
            "B": (325.0, 224.0, 539.0, 347.0),
            "C": (325.0, 355.0, 537.0, 477.0),
            "D": (325.0, 485.0, 537.0, 608.0),
            "E": (325.0, 615.0, 538.0, 739.0),
        },
        dir_2012,
        "q145",
        "grafico",
        "Gráfico Salário x Produtos vendidos na alternativa {letra} (ENEM 2012 Q145)",
    )
    resultado["2012:154_alt"] = recortar_regioes_alt(
        pdf_2012,
        24,
        {
            "A": (50.0, 344.0, 149.0, 444.0),
            "B": (50.0, 482.5, 149.5, 583.0),
            "C": (50.0, 621.0, 150.0, 723.0),
            "D": (187.0, 344.0, 286.5, 444.0),
            "E": (187.0, 482.5, 286.5, 583.0),
        },
        dir_2012,
        "q154",
        "geometria",
        "Projeção ortogonal do deslocamento sobre a base ABCD na alternativa {letra} (ENEM 2012 Q154)",
    )
    resultado["2012:166_alt"] = recortar_regioes_alt(
        pdf_2012,
        27,
        {
            "A": (320.0, 86.5, 392.0, 158.0),
            "B": (320.0, 159.0, 361.0, 229.5),
            "C": (320.0, 232.0, 360.0, 303.5),
            "D": (456.0, 105.0, 492.0, 139.0),
            "E": (456.0, 159.0, 472.0, 230.0),
        },
        dir_2012,
        "q166",
        "geometria",
        "Projeção no plano do chão na alternativa {letra} (ENEM 2012 Q166)",
    )
    resultado["2012:179_alt"] = recortar_regioes_alt(
        pdf_2012,
        30,
        {
            "A": (308.0, 213.5, 406.0, 313.5),
            "B": (308.0, 315.0, 406.0, 415.0),
            "C": (308.0, 416.5, 406.0, 516.5),
            "D": (435.5, 213.5, 534.0, 313.5),
            "E": (435.5, 315.0, 534.0, 415.0),
        },
        dir_2012,
        "q179",
        "grafico",
        "Gráfico Energia elétrica (E) x Corrente (i) na alternativa {letra} (ENEM 2012 Q179)",
    )

    enunciados_especs: list[tuple[str, int, tuple[float, float, float, float], str, str, str]] = [
        ("2012:137_enunciado", 19, (40.5, 426.0, 281.0, 529.0), "q137.webp", "Cinco árvores I a V desenhadas em malha quadriculada com escalas 1:100, 2:100, 2:300, 1:300 e 2:300 (ENEM 2012 Q137)", "geometria"),
        ("2012:140_enunciado", 20, (35.0, 120.0, 285.0, 198.0), "q140.webp", "Gráfico completo da evolução mensal de vendas (R$) de Jan a Dez de 2011 (ENEM 2012 Q140)", "grafico"),
        ("2012:143_enunciado", 20, (294.0, 452.0, 545.0, 610.0), "q143.webp", "Gráfico completo da extensão média de gelo marítimo de Junho a Setembro (1995 a 2007) (ENEM 2012 Q143)", "grafico"),
        ("2012:148_enunciado", 22, (317.0, 51.5, 540.0, 246.0), "q148.webp", "Planta dos ambientes I, II, III e IV do salão de beleza com dimensões em metros (ENEM 2012 Q148)", "geometria"),
        ("2012:151_enunciado", 23, (47.0, 539.5, 277.0, 640.8), "q151.webp", "Forro retangular de dimensões 5 por 3 com regiões de encolhimento x e y (ENEM 2012 Q151)", "geometria"),
        ("2012:158_enunciado", 25, (34.0, 330.0, 275.0, 461.5), "q158.webp", "Gráfico Valor da Ação (em reais) x Tempo (em horas) das 10 h às 17 h (ENEM 2012 Q158)", "grafico"),
        ("2012:164_enunciado", 26, (295.0, 419.0, 545.5, 589.0), "q164.webp", "Gráfico Contos de Halloween — opinião dos visitantes (Divertido 52%, Assustador 15%, Chato 12%, Não opinaram 21%) (ENEM 2012 Q164)", "grafico"),
        ("2012:175_enunciado", 29, (292.0, 102.5, 545.0, 211.0), "q175.webp", "Gráfico BRASIL - Comportamento do Emprego Formal de jan. a out. de 2010 - CAGED (ENEM 2012 Q175)", "grafico"),
    ]
    for chave, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[chave] = recortar_enunciado_regiao(
            pdf_2012, p_idx, rect_t, dir_2012 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2012.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2011() -> dict[str, object]:
    """Recorta alternativas graficas A-E (Q151, Q180) e limpa/adiciona figuras de enunciado (Q153, Q158, Q159) do ENEM 2011."""
    pdf_2011 = ENEM_PDF_2019.parent / "2011-dia2_caderno5_amarelo.pdf"
    dir_2011 = RAIZ / "public" / "enem" / "figuras" / "2011"
    dir_2011.mkdir(parents=True, exist_ok=True)
    resultado: dict[str, object] = {}

    resultado["2011:151_alt"] = recortar_regioes_alt(
        pdf_2011,
        23,
        {
            "A": (312.0, 187.5, 434.0, 283.0),
            "B": (312.0, 297.5, 434.0, 392.0),
            "C": (312.0, 406.5, 434.0, 501.0),
            "D": (312.0, 515.5, 434.0, 610.0),
            "E": (312.0, 624.5, 434.0, 720.0),
        },
        dir_2011,
        "q151",
        "grafico",
        "Gráfico preço pago m x quantidade n na alternativa {letra} (ENEM 2011 Q151)",
    )
    resultado["2011:180_alt"] = recortar_regioes_alt(
        pdf_2011,
        30,
        {
            "A": (307.0, 413.0, 410.0, 507.0),
            "B": (307.0, 513.5, 410.0, 608.0),
            "C": (307.0, 613.0, 410.0, 707.0),
            "D": (433.5, 418.0, 536.0, 512.5),
            "E": (433.5, 514.5, 536.0, 607.5),
        },
        dir_2011,
        "q180",
        "grafico",
        "Gráfico valor pago (R$) x minutos nos planos K e Z na alternativa {letra} (ENEM 2011 Q180)",
    )

    enunciados_especs: list[tuple[str, int, tuple[float, float, float, float], str, str, str]] = [
        ("2011:153_enunciado", 24, (294.0, 86.0, 545.0, 257.5), "q153.webp", "Comparativo entre O velho IMC e O novo IAC com silhuetas e fórmulas de cálculo corporal (ENEM 2011 Q153)", "ilustracao"),
        ("2011:158_enunciado", 25, (298.0, 423.0, 543.0, 502.0), "q158.webp", "Triângulo ABP com ângulos visuais α e 2α em A e B na trajetória do barco (ENEM 2011 Q158)", "geometria"),
        ("2011:159_enunciado", 26, (36.5, 179.0, 286.0, 328.5), "q159.webp", "Gráfico PERFIL DA ILHA DE CALOR URBANA comparando temperaturas em graus Celsius e Fahrenheit (ENEM 2011 Q159)", "grafico"),
    ]
    for chave, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[chave] = recortar_enunciado_regiao(
            pdf_2011, p_idx, rect_t, dir_2011 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2011.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2010() -> dict[str, object]:
    """Recorta alternativas graficas A-E (Q136, Q137, Q142) e limpa/adiciona figuras de enunciado do ENEM 2010."""
    pdf_2010 = ENEM_PDF_2019.parent / "2010-dia2_caderno5_amarelo.pdf"
    dir_2010 = RAIZ / "public" / "enem" / "figuras" / "2010"
    dir_2010.mkdir(parents=True, exist_ok=True)
    resultado: dict[str, object] = {}

    resultado["2010:136_alt"] = recortar_regioes_alt(
        pdf_2010,
        20,
        {
            "A": (83.0, 275.0, 256.0, 315.0),
            "B": (83.0, 315.0, 256.0, 356.0),
            "C": (83.0, 356.0, 256.0, 397.0),
            "D": (83.0, 397.0, 256.0, 438.0),
            "E": (83.0, 438.0, 256.0, 478.0),
        },
        dir_2010,
        "q136",
        "ilustracao",
        "Lousa com preenchimento fracionário representada na alternativa {letra} (ENEM 2010 Q136)",
    )
    resultado["2010:137_alt"] = recortar_regioes_alt(
        pdf_2010,
        20,
        {
            "A": (340.0, 137.0, 440.0, 219.0),
            "B": (340.0, 225.0, 452.0, 291.0),
            "C": (338.0, 297.0, 458.0, 368.0),
            "D": (478.0, 125.0, 542.0, 226.5),
            "E": (478.0, 230.0, 567.0, 348.0),
        },
        dir_2010,
        "q137",
        "geometria",
        "Planificação de bebedouro proposta na alternativa {letra} (ENEM 2010 Q137)",
    )
    resultado["2010:142_alt"] = recortar_regioes_alt(
        pdf_2010,
        21,
        {
            "A": (356.0, 217.5, 525.0, 337.5),
            "B": (356.0, 337.5, 525.0, 449.8),
            "C": (356.0, 449.8, 525.0, 562.7),
            "D": (356.0, 562.7, 525.0, 670.8),
            "E": (356.0, 670.8, 525.0, 773.0),
        },
        dir_2010,
        "q142",
        "grafico",
        "Gráfico Altura (cm) x Idade (anos) na alternativa {letra} (ENEM 2010 Q142)",
    )

    enunciados_especs: list[tuple[str, int, tuple[float, float, float, float], str, str, str]] = [
        ("2010:136_enunciado", 20, (82.0, 163.5, 258.0, 200.5), "q136.webp", "Lousa dividida em quatro partes iguais com 3 partes preenchidas (75%) (ENEM 2010 Q136)", "ilustracao"),
        ("2010:137_enunciado", 20, (77.0, 608.0, 282.0, 761.0), "q137.webp", "Três bebedouros: troncos de cone (1 e 2) e semicilindro (3) com dimensões em cm (ENEM 2010 Q137)", "geometria"),
        ("2010:140_enunciado", 21, (47.0, 137.0, 294.5, 306.5), "q140.webp", "Gráfico Ranking do Desmatamento em km² na Amazônia Legal por estado em 2004 (ENEM 2010 Q140)", "grafico"),
        ("2010:141_enunciado", 21, (47.0, 488.0, 294.5, 652.0), "q141.webp", "Gráfico de barras de estudantes com telefone móvel celular por região brasileira (ENEM 2010 Q141)", "grafico"),
        ("2010:144_enunciado", 22, (46.0, 658.5, 295.0, 767.0), "q144.webp", "Diagrama comparando fios condutores de comprimento l e 2l, secção A e 2A e resistências R, 2R e R/2 (ENEM 2010 Q144)", "ilustracao"),
        ("2010:146_enunciado", 23, (100.0, 168.0, 270.0, 249.5), "q146.webp", "Paralelepípedo retangular Metal Nobre com medidas 2,5 m, 0,5 m e 1,3 m (ENEM 2010 Q146)", "geometria"),
        ("2010:147_enunciado", 23, (45.0, 456.0, 294.0, 603.0), "q147.webp", "Mapa de curvas de nível em longitude (20,0 a 21,2) e latitude (60,0 a 70,0) com escala de altitudes em metros e rosa dos ventos (ENEM 2010 Q147)", "ilustracao"),
        ("2010:148_enunciado", 23, (317.0, 124.5, 569.5, 250.2), "q148.webp", "Gráfico do gasto militar dos EUA de 1988 a 2006 em bilhões de dólares destacando 417,4 no início da guerra do Iraque (ENEM 2010 Q148)", "grafico"),
        ("2010:149_enunciado", 23, (355.0, 433.5, 530.0, 468.0), "q149.webp", "Sequência de quadrados feitos com canudos: Figura I (1 quadrado), Figura II (2 quadrados) e Figura III (3 quadrados) (ENEM 2010 Q149)", "geometria"),
        ("2010:151_enunciado", 24, (118.0, 157.0, 252.0, 238.0), "q151.webp", "Leiteira cilíndrica de 8 cm de diâmetro por 20 cm de altura e copinho cilíndrico de 4 cm por 4 cm (ENEM 2010 Q151)", "geometria"),
        ("2010:153_enunciado", 24, (342.0, 136.0, 552.0, 398.0), "q153.webp", "Página de 260 mm por 400 mm com retângulo superior esquerdo de 26 mm por x mm indicando 4% e 96% (ENEM 2010 Q153)", "geometria"),
        ("2010:156_enunciado", 25, (60.0, 476.0, 286.0, 594.0), "q156.webp", "Grafo de caminhos Figura I (E1 a E6 ligando A, C, D, B) e probabilidades de engarrafamento na Figura II (ENEM 2010 Q156)", "geometria"),
        ("2010:158_enunciado", 25, (317.5, 412.0, 569.5, 532.0), "q158.webp", "Ilustração da medição do rodo da árvore a 1,30 m e quadro com a fórmula V = rodo² × altura × 0,06 (ENEM 2010 Q158)", "ilustracao"),
        ("2010:160_enunciado", 26, (52.0, 523.5, 288.0, 622.0), "q160.webp", "Triângulo retângulo com o balão no vértice superior avistado de A sob 60° (a 1,8 km) e de B sob 30° (3,7 km além de A) (ENEM 2010 Q160)", "geometria"),
        ("2010:162_enunciado", 26, (325.0, 468.0, 562.0, 518.0), "q162.webp", "Três tanques cilíndricos horizontais: I (4 m × 6 m), II (4 m × 8 m) e III (6 m × 8 m) (ENEM 2010 Q162)", "geometria"),
        ("2010:164_enunciado", 27, (93.0, 561.0, 251.0, 685.0), "q164.webp", "Prisma reto triangular com base de lados 6 cm, 8 cm e 10 cm e cilindro circular inscrito tangente às faces (ENEM 2010 Q164)", "geometria"),
        ("2010:166_enunciado", 27, (352.0, 461.0, 538.0, 613.0), "q166.webp", "Gráfico de número de favelas no Rio de Janeiro: 372 (1980), 573 (1992) e 750 (2004) (ENEM 2010 Q166)", "grafico"),
        ("2010:167_enunciado", 28, (45.0, 140.0, 296.5, 311.5), "q167.webp", "Gráfico de dispersão Quantidades de Gols dos Artilheiros das Copas do Mundo de 1930 a 2006 (ENEM 2010 Q167)", "grafico"),
        ("2010:174_enunciado", 29, (388.0, 211.0, 526.0, 340.0), "q174.webp", "Grafo completo ponderado entre as cidades A, B, C, D, E e F com os custos das rotas (ENEM 2010 Q174)", "geometria"),
        ("2010:179_enunciado", 30, (406.0, 154.0, 490.0, 227.5), "q179.webp", "Cubo externo oco contendo um cubo interno concêntrico representando o porta-lápis (ENEM 2010 Q179)", "geometria"),
        ("2010:180_enunciado", 30, (362.0, 420.0, 526.0, 663.6), "q180.webp", "Gráfico PRODUÇÃO RECORDE de ovos de Páscoa de 2005 a 2009: 90, 94, 99, 107 e 113 milhões (ENEM 2010 Q180)", "grafico"),
    ]
    for chave, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[chave] = recortar_enunciado_regiao(
            pdf_2010, p_idx, rect_t, dir_2010 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2010.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_2009() -> dict[str, object]:
    """Recorta alternativas graficas A-E (Q149) e limpa/adiciona figuras de enunciado do ENEM 2009."""
    pdf_2009 = ENEM_PDF_2019.parent / "2009-dia2_caderno5_amarelo.pdf"
    dir_2009 = RAIZ / "public" / "enem" / "figuras" / "2009"
    dir_2009.mkdir(parents=True, exist_ok=True)
    resultado: dict[str, object] = {}

    resultado["2009:149_alt"] = recortar_regioes_alt(
        pdf_2009,
        23,
        {
            "A": (43.0, 335.0, 100.5, 392.0),
            "B": (43.0, 396.5, 96.0, 449.5),
            "C": (43.0, 454.0, 95.0, 508.5),
            "D": (178.5, 338.0, 234.0, 389.0),
            "E": (178.5, 394.5, 237.5, 451.5),
        },
        dir_2009,
        "q149",
        "ilustracao",
        "Esboço dos anéis entrelaçados proposto na alternativa {letra} (ENEM 2009 Q149)",
    )

    enunciados_especs: list[tuple[str, int, tuple[float, float, float, float], str, str, str]] = [
        ("2009:136_enunciado", 19, (165.0, 84.5, 272.5, 195.0), "q136.webp", "Mapa quadriculado 4x4 com setas de mão única e pontos X e Y nas esquinas (ENEM 2009 Q136)", "geometria"),
        ("2009:137_enunciado", 19, (66.0, 410.0, 227.5, 548.0), "q137.webp", "Gráfico da ONU de população com 60 anos ou mais (milhões e faixa percentual) entre países desenvolvidos e em desenvolvimento de 1950 a 2050 (ENEM 2009 Q137 e Q138)", "grafico"),
        ("2009:142_enunciado", 20, (293.0, 145.5, 549.0, 251.5), "q142.webp", "Gráfico Casos de câncer pulmonar dado o número de cigarros consumidos diariamente (0 a 25) (ENEM 2009 Q142)", "grafico"),
        ("2009:144_enunciado", 21, (72.0, 90.0, 222.0, 317.5), "q144.webp", "Quadro de duração das figuras musicais: Semibreve (1) até Semifusa (1/64) (ENEM 2009 Q144)", "ilustracao"),
        ("2009:145_enunciado", 21, (294.0, 140.0, 526.0, 608.0), "q145.webp", "Quebra-cabeças com Figura A (posição alvo indicada pela seta) e Figura B destacando Peça 1 e Peça 2 (ENEM 2009 Q145)", "ilustracao"),
        ("2009:148_enunciado", 22, (314.0, 184.0, 527.0, 301.5), "q148.webp", "Gráfico valor da diária em função do tempo (dias 1 a 8) iniciando em R$ 150 (ENEM 2009 Q148)", "grafico"),
        ("2009:149_enunciado", 23, (66.5, 131.0, 227.0, 286.0), "q149.webp", "Fotografia dos anéis de Borromeo no portão da Igreja de Santa Croce em Florença (ENEM 2009 Q149)", "ilustracao"),
        ("2009:155_enunciado", 24, (311.0, 110.0, 530.0, 257.5), "q155.webp", "Planta de aeronave com cotas reais de 28,5 metros de envergadura por 36 metros de comprimento (ENEM 2009 Q155)", "geometria"),
        ("2009:165_enunciado", 26, (321.0, 132.0, 520.0, 319.5), "q165.webp", "Mapa do Brasil e algumas Capitais numeradas de 1 a 18 com rota traçada entre DF e 4 (Belém) (ENEM 2009 Q165)", "ilustracao"),
        ("2009:169_enunciado", 27, (308.0, 211.0, 533.0, 391.5), "q169.webp", "Cortes verticais em trapézio isósceles da canaleta antes (Figura I: 30 m, 20 m, 2,5 m) e depois da reforma (Figura II: 49 m, 41 m, 2,0 m) (ENEM 2009 Q169)", "geometria"),
        ("2009:170_enunciado", 27, (472.5, 501.5, 550.5, 602.0), "q170.webp", "Vela piramidal quadrangular regular dividida em 4 blocos espaçados com base 6 cm por 6 cm (ENEM 2009 Q170)", "geometria"),
        ("2009:174_enunciado", 28, (369.8, 528.0, 473.0, 621.5), "q174.webp", "Circunferência de raio r no plano cartesiano com ponto P e sua projeção ortogonal Q sobre o eixo x (ENEM 2009 Q174)", "geometria"),
    ]
    for chave, p_idx, rect_t, fname, alt, tv in enunciados_especs:
        resultado[chave] = recortar_enunciado_regiao(
            pdf_2009, p_idx, rect_t, dir_2009 / fname, alt, tv
        )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_2009.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_senai_3a() -> dict[str, list[dict[str, object]]]:
    inv_path = RAIZ / "scripts" / "questoes" / ".staging" / "inventario.json"
    inv = json.loads(inv_path.read_text(encoding="utf-8"))
    por_codigo = {str(e["provaCodigo"]): e for e in inv.get("senai", [])}
    pdf_2016 = Path(str(por_codigo["2016-2125"]["pdfProva"]))
    dir_2016 = RAIZ / "public" / "senai" / "figuras" / "2016-2125"
    resultado: dict[str, list[dict[str, object]]] = {}

    specs = [
        (
            "senai:2016:2125:22",
            pdf_2016,
            12,
            (170.0, 158.0, 397.0, 290.5),
            dir_2016 / "q22.webp",
            "Fotografia de tomada de três pinos e diagrama do hexágono regular de lado 20 mm com três orifícios circulares (SENAI 2016 CGE 2125 Q22)",
            "geometria",
        ),
        (
            "senai:2016:2125:25",
            pdf_2016,
            13,
            (160.0, 144.0, 409.0, 283.5),
            dir_2016 / "q25.webp",
            "Diagrama retangular de campo de futebol com faixa externa rotulada Avanço nos quatro lados (SENAI 2016 CGE 2125 Q25)",
            "geometria",
        ),
    ]
    for chave, pdf_p, p_idx, rect_t, dest, alt, tv in specs:
        resultado[chave] = recortar_enunciado_regiao(pdf_p, p_idx, rect_t, dest, alt, tv)

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_senai_3a.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_senai_3b() -> dict[str, list[dict[str, object]]]:
    inv_path = RAIZ / "scripts" / "questoes" / ".staging" / "inventario.json"
    inv = json.loads(inv_path.read_text(encoding="utf-8"))
    por_codigo = {str(e["provaCodigo"]): e for e in inv.get("senai", [])}
    resultado: dict[str, list[dict[str, object]]] = {}

    specs = [
        (
            "senai:2015:2094:33",
            Path(str(por_codigo["2015-2094"]["pdfProva"])),
            15,
            (180.0, 219.0, 390.0, 310.0),
            RAIZ / "public" / "senai" / "figuras" / "2015-2094" / "q33.webp",
            "Retângulo com área indicada por 24x^2 - 12x - 12 e comprimento indicado por 3x - 3 (SENAI 2015 CGE 2094 Q33)",
            "geometria",
        ),
        (
            "senai:2015:2096:37",
            Path(str(por_codigo["2015-2096"]["pdfProva"])),
            15,
            (164.0, 534.0, 389.0, 675.0),
            RAIZ / "public" / "senai" / "figuras" / "2015-2096" / "q37.webp",
            "Planta de parte de um andar comercial com duas salas quadradas idênticas e corredor de 1 m de largura (SENAI 2015 CGE 2096 Q37)",
            "geometria",
        ),
        (
            "senai:2015:2097:32",
            Path(str(por_codigo["2015-2097"]["pdfProva"])),
            14,
            (242.0, 332.5, 395.0, 415.0),
            RAIZ / "public" / "senai" / "figuras" / "2015-2097" / "q32.webp",
            "Desenvolvimento na chave da divisão entre os polinômios x^3 + 3x^2 - 4x + 1 e x^2 - x + 1 (SENAI 2015 CGE 2097 Q32)",
            "ilustracao",
        ),
        (
            "senai:2015:2097:37",
            Path(str(por_codigo["2015-2097"]["pdfProva"])),
            15,
            (166.0, 424.0, 310.0, 530.0),
            RAIZ / "public" / "senai" / "figuras" / "2015-2097" / "q37.webp",
            "Disquete quadrado fora de escala com medida lateral de 3 1/2 pol (SENAI 2015 CGE 2097 Q37)",
            "geometria",
        ),
    ]
    for chave, pdf_p, p_idx, rect_t, dest, alt, tv in specs:
        resultado[chave] = recortar_enunciado_regiao(pdf_p, p_idx, rect_t, dest, alt, tv)

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_senai_3b.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_senai_3c() -> dict[str, list[dict[str, object]]]:
    inv_path = RAIZ / "scripts" / "questoes" / ".staging" / "inventario.json"
    inv = json.loads(inv_path.read_text(encoding="utf-8"))
    por_codigo = {str(e["provaCodigo"]): e for e in inv.get("senai", [])}
    resultado: dict[str, list[dict[str, object]]] = {}

    specs = [
        (
            "senai:2014:2079:23",
            Path(str(por_codigo["2014-2079"]["pdfProva"])),
            12,
            (212.0, 330.0, 443.0, 435.0),
            RAIZ / "public" / "senai" / "figuras" / "2014-2079" / "q23.webp",
            "Caixa retangular com comprimento 0,4 m, largura 0,3 m e altura 50 mm (SENAI 2014 CGE 2079 Q23)",
            "geometria",
        ),
        (
            "senai:2014:2080:22",
            Path(str(por_codigo["2014-2080"]["pdfProva"])),
            11,
            (170.0, 390.0, 400.0, 507.0),
            RAIZ / "public" / "senai" / "figuras" / "2014-2080" / "q22.webp",
            "Planta retangular de prédio com dimensões 80 m por 54 m (SENAI 2014 CGE 2080 Q22)",
            "geometria",
        ),
    ]
    for chave, pdf_p, p_idx, rect_t, dest, alt, tv in specs:
        resultado[chave] = recortar_enunciado_regiao(pdf_p, p_idx, rect_t, dest, alt, tv)

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_senai_3c.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_senai_3d() -> dict[str, list[dict[str, object]]]:
    inv_path = RAIZ / "scripts" / "questoes" / ".staging" / "inventario.json"
    inv = json.loads(inv_path.read_text(encoding="utf-8"))
    por_codigo = {str(e["provaCodigo"]): e for e in inv.get("senai", [])}
    resultado: dict[str, list[dict[str, object]]] = {}

    specs = [
        (
            "senai:2014:2086:28",
            Path(str(por_codigo["2014-2086"]["pdfProva"])),
            13,
            (226.0, 282.5, 344.0, 400.0),
            RAIZ / "public" / "senai" / "figuras" / "2014-2086" / "q28.webp",
            "Relógio analógico marcando 3 horas com diâmetro de 8 cm (SENAI 2014 CGE 2086 Q28)",
            "geometria",
        ),
        (
            "senai:2014:2089:26",
            Path(str(por_codigo["2014-2089"]["pdfProva"])),
            13,
            (195.5, 101.0, 357.0, 214.0),
            RAIZ / "public" / "senai" / "figuras" / "2014-2089" / "q26.webp",
            "Triângulo apoiado sobre a reta s cortado pela reta paralela r com segmentos x, 4, 12, 6 e bases 16 e y (SENAI 2014 CGE 2089 Q26)",
            "geometria",
        ),
        (
            "senai:2014:2089:34",
            Path(str(por_codigo["2014-2089"]["pdfProva"])),
            15,
            (177.0, 87.5, 376.0, 280.5),
            RAIZ / "public" / "senai" / "figuras" / "2014-2089" / "q34.webp",
            "Retas paralelas r e s cortadas pela transversal t indicando os ângulos 2x, y e z (SENAI 2014 CGE 2089 Q34)",
            "geometria",
        ),
    ]
    for chave, pdf_p, p_idx, rect_t, dest, alt, tv in specs:
        resultado[chave] = recortar_enunciado_regiao(pdf_p, p_idx, rect_t, dest, alt, tv)

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_senai_3d.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_senai_3e() -> dict[str, list[dict[str, object]]]:
    inv_path = RAIZ / "scripts" / "questoes" / ".staging" / "inventario.json"
    inv = json.loads(inv_path.read_text(encoding="utf-8"))
    por_codigo = {str(e["provaCodigo"]): e for e in inv.get("senai", [])}
    resultado: dict[str, list[dict[str, object]]] = {}

    specs = [
        (
            "senai:2013:2059:34",
            Path(str(por_codigo["2013-2059"]["pdfProva"])),
            14,
            (202.0, 84.5, 451.0, 219.5),
            RAIZ / "public" / "senai" / "figuras" / "2013-2059" / "q34.webp",
            "Dois triângulos semelhantes em tamanhos diferentes com razão de semelhança k (SENAI 2013 CGE 2059 Q34)",
            "geometria",
        ),
        (
            "senai:2013:2061:26",
            Path(str(por_codigo["2013-2061"]["pdfProva"])),
            11,
            (158.0, 437.2, 412.0, 598.0),
            RAIZ / "public" / "senai" / "figuras" / "2013-2061" / "q26.webp",
            "Estrela observada pelas astrônomas Galiléia e Képlia sob ângulos de 80° e 78° com a horizontal (SENAI 2013 CGE 2061 Q26)",
            "geometria",
        ),
        (
            "senai:2013:2062:22",
            Path(str(por_codigo["2013-2062"]["pdfProva"])),
            12,
            (117.0, 88.5, 527.0, 293.0),
            RAIZ / "public" / "senai" / "figuras" / "2013-2062" / "q22.webp",
            "Diagrama de conjuntos dos quadriláteros: Paralelogramos, Retângulos, Losangos, Quadrados e Trapézios (SENAI 2013 CGE 2062 Q22)",
            "ilustracao",
        ),
        (
            "senai:2013:2062:35",
            Path(str(por_codigo["2013-2062"]["pdfProva"])),
            16,
            (190.0, 71.2, 463.0, 260.0),
            RAIZ / "public" / "senai" / "figuras" / "2013-2062" / "q35.webp",
            "Duas pistas paralelas cruzadas por transversais com segmentos 6, 2, 4x+1 e 3 entre os pontos A e D (SENAI 2013 CGE 2062 Q35)",
            "geometria",
        ),
    ]
    for chave, pdf_p, p_idx, rect_t, dest, alt, tv in specs:
        resultado[chave] = recortar_enunciado_regiao(pdf_p, p_idx, rect_t, dest, alt, tv)

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_senai_3e.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_senai_3g() -> dict[str, list[dict[str, object]]]:
    inv_path = RAIZ / "scripts" / "questoes" / ".staging" / "inventario.json"
    inv = json.loads(inv_path.read_text(encoding="utf-8"))
    por_codigo = {str(e["provaCodigo"]): e for e in inv.get("senai", [])}
    resultado: dict[str, list[dict[str, object]]] = {}

    resultado["senai:2012:2055:27"] = recortar_enunciado_regiao(
        Path(str(por_codigo["2012-2055"]["pdfProva"])),
        12,
        (174.0, 318.0, 480.0, 574.0),
        RAIZ / "public" / "senai" / "figuras" / "2012-2055" / "q27.webp",
        "Retas paralelas r, s, t e u cortadas pelas transversais a, b e c com medidas 2, y, 5, x, 6, 12,5, z, 10 e 7,5 (SENAI 2012 CGE 2055 Q27)",
        "geometria",
    )

    pdf_2055 = Path(str(por_codigo["2012-2055"]["pdfProva"]))
    fig_q38_1 = recortar_enunciado_regiao(
        pdf_2055,
        15,
        (188.0, 87.0, 382.0, 185.0),
        RAIZ / "public" / "senai" / "figuras" / "2012-2055" / "q38_1.webp",
        "Exemplo de peça retangular do Algeplan com lados X e Y identificada como Peça xy (SENAI 2012 CGE 2055 Q38)",
        "geometria",
    )
    fig_q38_2 = recortar_enunciado_regiao(
        pdf_2055,
        15,
        (70.0, 204.0, 517.0, 295.0),
        RAIZ / "public" / "senai" / "figuras" / "2012-2055" / "q38_2.webp",
        "Conjunto de peças do Algeplan: dois quadrados x por x, um quadrado y por y, dois retângulos y por x, uma barra 1 por x e três quadradinhos 1 por 1 (SENAI 2012 CGE 2055 Q38)",
        "geometria",
    )
    resultado["senai:2012:2055:38"] = [*fig_q38_1, *fig_q38_2]

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_senai_3g.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_senai_3h() -> dict[str, list[dict[str, object]]]:
    inv_path = RAIZ / "scripts" / "questoes" / ".staging" / "inventario.json"
    inv = json.loads(inv_path.read_text(encoding="utf-8"))
    por_codigo = {str(e["provaCodigo"]): e for e in inv.get("senai", [])}
    resultado: dict[str, list[dict[str, object]]] = {}

    pdf_2131 = Path(str(por_codigo["2017-2131"]["pdfProva"]))
    resultado["senai:2017:2131:24"] = recortar_enunciado_regiao(
        pdf_2131,
        11,
        (92.0, 103.0, 461.0, 163.0),
        RAIZ / "public" / "senai" / "figuras" / "2017-2131" / "q24.webp",
        "Rampa retilínea de acessibilidade vencendo desnível vertical de 1,20 m com inclinação de 9 graus (SENAI 2017 CGE 2131 Q24)",
        "geometria",
    )
    resultado["senai:2017:2131:39"] = recortar_enunciado_regiao(
        pdf_2131,
        14,
        (165.0, 529.5, 472.0, 668.0),
        RAIZ / "public" / "senai" / "figuras" / "2017-2131" / "q39.webp",
        "Planificação I de uma pirâmide hexagonal regular e planificação II de um prisma pentagonal (SENAI 2017 CGE 2131 Q39)",
        "geometria",
    )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_senai_3h.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_senai_3i() -> dict[str, list[dict[str, object]]]:
    inv_path = RAIZ / "scripts" / "questoes" / ".staging" / "inventario.json"
    inv = json.loads(inv_path.read_text(encoding="utf-8"))
    por_codigo = {str(e["provaCodigo"]): e for e in inv.get("senai", [])}
    resultado: dict[str, list[dict[str, object]]] = {}

    pdf_2136 = Path(str(por_codigo["2017-2136"]["pdfProva"]))
    pdf_2137 = Path(str(por_codigo["2017-2137"]["pdfProva"]))

    resultado["senai:2017:2136:32"] = recortar_enunciado_regiao(
        pdf_2136,
        16,
        (116.0, 315.5, 337.0, 416.5),
        RAIZ / "public" / "senai" / "figuras" / "2017-2136" / "q32.webp",
        "Solado de calçado com marcação de tamanho 43 (SENAI 2017 CGE 2136 Q32)",
        "ilustracao",
    )
    resultado["senai:2017:2136:37"] = recortar_enunciado_regiao(
        pdf_2136,
        18,
        (207.0, 102.5, 336.0, 242.5),
        RAIZ / "public" / "senai" / "figuras" / "2017-2136" / "q37.webp",
        "Roda dianteira de veículo 4x4 formando ângulo de ataque A entre o solo AD e a rampa AC de altura CD (SENAI 2017 CGE 2136 Q37)",
        "geometria",
    )
    resultado["senai:2017:2137:23"] = recortar_enunciado_regiao(
        pdf_2137,
        13,
        (113.0, 90.0, 440.0, 288.5),
        RAIZ / "public" / "senai" / "figuras" / "2017-2137" / "q23.webp",
        "Cinco cartões dos Alunos 1 a 5 apresentando expressões com (-5ab)² · (2ab³) e diferentes resultados (SENAI 2017 CGE 2137 Q23)",
        "ilustracao",
    )
    fig_39_1 = recortar_enunciado_regiao(
        pdf_2137,
        17,
        (174.0, 74.0, 396.0, 167.5),
        RAIZ / "public" / "senai" / "figuras" / "2017-2137" / "q39_1.webp",
        "Quadro decorativo geométrico formado por retângulo subdividido em triângulos (SENAI 2017 CGE 2137 Q39)",
        "ilustracao",
    )
    fig_39_2 = recortar_enunciado_regiao(
        pdf_2137,
        17,
        (155.0, 202.5, 415.0, 319.5),
        RAIZ / "public" / "senai" / "figuras" / "2017-2137" / "q39_2.webp",
        "Retângulo ABCD com lados BC = 24 cm e CD = 10 cm, diagonal AC e alturas BE e DF formando triângulos retângulos (SENAI 2017 CGE 2137 Q39)",
        "geometria",
    )
    resultado["senai:2017:2137:39"] = [*fig_39_1, *fig_39_2]
    resultado["senai:2017:2137:40"] = recortar_enunciado_regiao(
        pdf_2137,
        17,
        (151.0, 511.5, 418.5, 667.5),
        RAIZ / "public" / "senai" / "figuras" / "2017-2137" / "q40.webp",
        "Triângulo retângulo ABC com ângulo reto em A e segmento AD perpendicular à hipotenusa BC (SENAI 2017 CGE 2137 Q40)",
        "geometria",
    )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_senai_3i.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_senai_3k() -> dict[str, list[dict[str, object]]]:
    inv_path = RAIZ / "scripts" / "questoes" / ".staging" / "inventario.json"
    inv = json.loads(inv_path.read_text(encoding="utf-8"))
    por_codigo = {str(e["provaCodigo"]): e for e in inv.get("senai", [])}

    pdf_2143 = Path(str(por_codigo["2018-2143"]["pdfProva"]))
    resultado: dict[str, list[dict[str, object]]] = {}
    resultado["senai:2018:2143:36"] = recortar_enunciado_regiao(
        pdf_2143,
        15,
        (71.0, 541.0, 358.0, 678.5),
        RAIZ / "public" / "senai" / "figuras" / "2018-2143" / "q36.webp",
        "Esquema de uma árvore sustentada pelos cabos de aço A e B inclinados a 30° e 60°, distantes 2 m entre si, e distância horizontal y até o tronco (SENAI 2018 CGE 2143 Q36)",
        "geometria",
    )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_senai_3k.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_senai_3l() -> dict[str, list[dict[str, object]]]:
    inv_path = RAIZ / "scripts" / "questoes" / ".staging" / "inventario.json"
    inv = json.loads(inv_path.read_text(encoding="utf-8"))
    por_codigo = {str(e["provaCodigo"]): e for e in inv.get("senai", [])}

    pdf_2155 = Path(str(por_codigo["2018-2155"]["pdfProva"]))
    pdf_2144 = Path(str(por_codigo["2018-2144"]["pdfProva"]))
    resultado: dict[str, list[dict[str, object]]] = {}
    resultado["senai:2018:2155:21"] = recortar_enunciado_regiao(
        pdf_2155,
        14,
        (185.0, 157.0, 470.0, 274.0),
        RAIZ / "public" / "senai" / "figuras" / "2018-2155" / "q21.webp",
        "Terreno dividido em três canteiros retangulares de flores: tulipas com 9,0 m², girassóis e roseiras de largura x (SENAI 2018 CGE 2155 Q21)",
        "geometria",
    )
    resultado["senai:2018:2155:26"] = recortar_enunciado_regiao(
        pdf_2155,
        15,
        (180.0, 401.0, 389.0, 541.0),
        RAIZ / "public" / "senai" / "figuras" / "2018-2155" / "q26.webp",
        "Três retas paralelas r, s e t cortadas por transversais formando os ângulos x e y (SENAI 2018 CGE 2155 Q26)",
        "geometria",
    )
    resultado["senai:2018:2155:28"] = recortar_enunciado_regiao(
        pdf_2155,
        16,
        (202.0, 106.0, 453.0, 212.0),
        RAIZ / "public" / "senai" / "figuras" / "2018-2155" / "q28.webp",
        "Caminhão-tanque com compartimento dividido em duas seções iguais (SENAI 2018 CGE 2155 Q28)",
        "ilustracao",
    )
    resultado["senai:2018:2144:31"] = recortar_enunciado_regiao(
        pdf_2144,
        17,
        (216.0, 86.0, 485.0, 177.0),
        RAIZ / "public" / "senai" / "figuras" / "2018-2144" / "q31_castelos.webp",
        "Sequência de três castelos formados por cartões de papelão (Figuras I, II e III) (SENAI 2018 CGE 2144 Q31)",
        "ilustracao",
    )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_senai_3l.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_etec_4a() -> dict[str, list[dict[str, object]]]:
    inv_path = RAIZ / "scripts" / "questoes" / ".staging" / "inventario.json"
    inv = json.loads(inv_path.read_text(encoding="utf-8"))
    por_codigo = {str(e["provaCodigo"]): e for e in inv.get("etec", [])}

    pdf_2016_1 = Path(str(por_codigo["2016-1"]["pdfProva"]))
    pdf_2016_2 = Path(str(por_codigo["2016-2"]["pdfProva"]))
    pdf_2017_1 = Path(str(por_codigo["2017-1"]["pdfProva"]))
    resultado: dict[str, list[dict[str, object]]] = {}

    resultado["etec:2016:1:11"] = recortar_enunciado_regiao(
        pdf_2016_1,
        4,
        (77.0, 103.5, 512.0, 377.0),
        RAIZ / "public" / "etec" / "figuras" / "2016-1" / "q11.webp",
        "Gráfico do valor médio da terra agrícola em Andradina (SP) de 2004 a 2014 em reais por hectare (ETEC 2016 1º Sem Q11)",
        "grafico",
    )
    resultado["etec:2016:1:31"] = recortar_enunciado_regiao(
        pdf_2016_1,
        11,
        (327.0, 341.0, 539.0, 448.0),
        RAIZ / "public" / "etec" / "figuras" / "2016-1" / "q31.webp",
        "Esquema geométrico da fenda de erosão com triângulos semelhantes AFC e EFD e pontos B, D, E (ETEC 2016 1º Sem Q31)",
        "geometria",
    )
    resultado["etec:2016:1:41"] = recortar_enunciado_regiao(
        pdf_2016_1,
        17,
        (72.0, 187.5, 270.0, 292.0),
        RAIZ / "public" / "etec" / "figuras" / "2016-1" / "q41.webp",
        "Esquema da inclinação do terreno formando ângulo alfa com o plano horizontal (ETEC 2016 1º Sem Q41)",
        "geometria",
    )
    resultado["etec:2016:2:12"] = recortar_enunciado_regiao(
        pdf_2016_2,
        5,
        (98.0, 277.0, 502.0, 557.0),
        RAIZ / "public" / "etec" / "figuras" / "2016-2" / "q12.webp",
        "Gráfico de evolução da capacidade de atendimento e demanda máxima instantânea em MW entre 2005 e 2015 (ETEC 2016 2º Sem Q12)",
        "grafico",
    )
    resultado["etec:2016:2:47"] = recortar_enunciado_regiao(
        pdf_2016_2,
        20,
        (43.0, 199.5, 285.0, 375.0),
        RAIZ / "public" / "etec" / "figuras" / "2016-2" / "q47.webp",
        "Esquema geométrico entre o parque eólico marítimo A, estação elétrica B e pontos auxiliares C, D e E (ETEC 2016 2º Sem Q47)",
        "geometria",
    )
    resultado["etec:2017:1:37"] = recortar_enunciado_regiao(
        pdf_2017_1,
        16,
        (109.5, 143.0, 483.8, 257.2),
        RAIZ / "public" / "etec" / "figuras" / "2017-1" / "q37.webp",
        "Ilustração de rampa de acessibilidade ao lado de escada em local público (ETEC 2017 1º Sem Q37)",
        "ilustracao",
    )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_etec_4a.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_etec_4b() -> dict[str, list[dict[str, object]]]:
    inv_path = RAIZ / "scripts" / "questoes" / ".staging" / "inventario.json"
    inv = json.loads(inv_path.read_text(encoding="utf-8"))
    por_codigo = {str(e["provaCodigo"]): e for e in inv.get("etec", [])}

    pdf_2017_2 = Path(str(por_codigo["2017-2"]["pdfProva"]))
    pdf_2018_1 = Path(str(por_codigo["2018-1"]["pdfProva"]))
    pdf_2018_2 = Path(str(por_codigo["2018-2"]["pdfProva"]))
    resultado: dict[str, list[dict[str, object]]] = {}

    resultado["etec:2017:2:9"] = recortar_enunciado_regiao(
        pdf_2017_2,
        4,
        (41.0, 435.5, 306.5, 704.5),
        RAIZ / "public" / "etec" / "figuras" / "2017-2" / "q09.webp",
        "Tabela com nome da figura rítmica, símbolo musical e tempo de duração relativo (ETEC 2017 2º Sem Q09)",
        "ilustracao",
    )
    resultado["etec:2017:2:20"] = recortar_enunciado_regiao(
        pdf_2017_2,
        8,
        (304.0, 151.0, 543.5, 240.0),
        RAIZ / "public" / "etec" / "figuras" / "2017-2" / "q20.webp",
        "Quadrado mágico 3 por 3 preenchido com números de 1 a 9 somando 15 em linhas, colunas e diagonais (ETEC 2017 2º Sem Q20)",
        "ilustracao",
    )
    resultado["etec:2017:2:27"] = recortar_enunciado_regiao(
        pdf_2017_2,
        12,
        (71.5, 238.5, 259.0, 425.5),
        RAIZ / "public" / "etec" / "figuras" / "2017-2" / "q27.webp",
        "Tabuleiro de xadrez 8 por 8 com 64 casas alternadamente escuras e claras (ETEC 2017 2º Sem Q27)",
        "ilustracao",
    )
    fig44_1 = recortar_enunciado_regiao(
        pdf_2017_2,
        19,
        (52.5, 205.5, 288.5, 334.5),
        RAIZ / "public" / "etec" / "figuras" / "2017-2" / "q44_1.webp",
        "Desenho 1 — Prisma triangular equilátero de 60 graus do caleidoscópio (ETEC 2017 2º Sem Q44)",
        "geometria",
    )
    fig44_2 = recortar_enunciado_regiao(
        pdf_2017_2,
        19,
        (52.5, 400.5, 288.5, 595.5),
        RAIZ / "public" / "etec" / "figuras" / "2017-2" / "q44_2.webp",
        "Desenho 2 — Planificação do caleidoscópio com espelhos retangulares e abas de colagem (ETEC 2017 2º Sem Q44)",
        "geometria",
    )
    resultado["etec:2017:2:44"] = [*fig44_1, *fig44_2]

    resultado["etec:2018:1:8"] = recortar_enunciado_regiao(
        pdf_2018_1,
        3,
        (335.0, 469.0, 525.0, 535.5),
        RAIZ / "public" / "etec" / "figuras" / "2018-1" / "q08.webp",
        "Equação KCl mais HNO3 produzindo KNO3 mais HCl com massas 745 g, 630 g, x g e 365 g (ETEC 2018 1º Sem Q08)",
        "ilustracao",
    )
    fig36_shared = recortar_enunciado_regiao(
        pdf_2018_1,
        15,
        (167.0, 86.0, 285.0, 157.0),
        RAIZ / "public" / "etec" / "figuras" / "2018-1" / "q36.webp",
        "Trapézio retângulo ABCD com ângulo reto em A representando a superfície do reservatório de água (ETEC 2018 1º Sem Q36/Q37)",
        "geometria",
    )
    resultado["etec:2018:1:36"] = fig36_shared
    resultado["etec:2018:1:37"] = fig36_shared
    resultado["etec:2018:1:41"] = recortar_enunciado_regiao(
        pdf_2018_1,
        16,
        (319.0, 353.0, 530.5, 527.0),
        RAIZ / "public" / "etec" / "figuras" / "2018-1" / "q41.webp",
        "Triângulo ABC no plano cartesiano representando as três ilhas do levantamento hidrográfico (ETEC 2018 1º Sem Q41)",
        "geometria",
    )
    resultado["etec:2018:1:42"] = recortar_enunciado_regiao(
        pdf_2018_1,
        17,
        (152.5, 360.5, 434.5, 594.5),
        RAIZ / "public" / "etec" / "figuras" / "2018-1" / "q42.webp",
        "Esquema do objeto diante do espelho plano deslocado de 0,5 m mais 0,4 m indicando a distância y até a imagem (ETEC 2018 1º Sem Q42)",
        "ilustracao",
    )
    resultado["etec:2018:1:46"] = recortar_enunciado_regiao(
        pdf_2018_1,
        19,
        (156.5, 463.0, 451.5, 567.0),
        RAIZ / "public" / "etec" / "figuras" / "2018-1" / "q46.webp",
        "Esquema com Caio empurrando a caixa para a direita com força F1 e João para a esquerda com força F2 (ETEC 2018 1º Sem Q46)",
        "ilustracao",
    )
    resultado["etec:2018:2:27"] = recortar_enunciado_regiao(
        pdf_2018_2,
        12,
        (175.0, 442.0, 412.5, 566.0),
        RAIZ / "public" / "etec" / "figuras" / "2018-2" / "q27.webp",
        "Gráfico de velocidade em km/h versus tempo em minutos da bicicleta elétrica mantendo 20 km/h até 45 min (ETEC 2018 2º Sem Q27)",
        "grafico",
    )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_etec_4b.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_etec_4c() -> dict[str, list[dict[str, object]]]:
    inv_path = RAIZ / "scripts" / "questoes" / ".staging" / "inventario.json"
    inv = json.loads(inv_path.read_text(encoding="utf-8"))
    por_codigo = {str(e["provaCodigo"]): e for e in inv.get("etec", [])}

    pdf_2019_1 = Path(str(por_codigo["2019-1"]["pdfProva"]))
    pdf_2019_2 = Path(str(por_codigo["2019-2"]["pdfProva"]))
    pdf_2020_1 = Path(str(por_codigo["2020-1"]["pdfProva"]))
    resultado: dict[str, list[dict[str, object]]] = {}

    resultado["etec:2019:1:5"] = recortar_enunciado_regiao(
        pdf_2019_1,
        2,
        (302.0, 477.0, 546.0, 697.0),
        RAIZ / "public" / "etec" / "figuras" / "2019-1" / "q05.webp",
        "Cartum humorístico com parábolas matemáticas nos balões de pensamento e diálogo sobre falar por parábolas (ETEC 2019 1º Sem Q05)",
        "ilustracao",
    )
    resultado["etec:2019:1:12"] = recortar_enunciado_regiao(
        pdf_2019_1,
        5,
        (399.0, 408.0, 553.0, 590.0),
        RAIZ / "public" / "etec" / "figuras" / "2019-1" / "q12.webp",
        "Triângulo retângulo ABC com ângulo reto em B, hipotenusa AC de 1,7 × 10^10 km e cateto BC de 8,0 × 10^9 km (ETEC 2019 1º Sem Q12)",
        "geometria",
    )
    resultado["etec:2019:1:27"] = recortar_enunciado_regiao(
        pdf_2019_1,
        12,
        (304.0, 187.0, 545.0, 381.0),
        RAIZ / "public" / "etec" / "figuras" / "2019-1" / "q27.webp",
        "Gráfico em degraus da Força em newtons versus Deslocamento em metros de 0 a 8 m (ETEC 2019 1º Sem Q27)",
        "grafico",
    )
    resultado["etec:2019:1:44"] = recortar_enunciado_regiao(
        pdf_2019_1,
        20,
        (79.0, 160.0, 273.0, 338.0),
        RAIZ / "public" / "etec" / "figuras" / "2019-1" / "q44.webp",
        "Esquema de raios de sol paralelos projetando sombra de 0,4 m do muro vertical e sombra de 1,6 m do desnível d do terreno (ETEC 2019 1º Sem Q44)",
        "geometria",
    )
    resultado["etec:2019:2:20"] = recortar_enunciado_regiao(
        pdf_2019_2,
        10,
        (127.0, 217.0, 504.0, 259.0),
        RAIZ / "public" / "etec" / "figuras" / "2019-2" / "q20.webp",
        "Reta numérica graduada de 0 a 20 com pontos P, Q, T, X e Y marcados respectivamente antes de 1, em 4,5, em 10, em 12,5 e perto de 18 (ETEC 2019 2º Sem Q20)",
        "grafico",
    )
    resultado["etec:2019:2:40"] = recortar_enunciado_regiao(
        pdf_2019_2,
        18,
        (392.0, 128.0, 547.0, 287.0),
        RAIZ / "public" / "etec" / "figuras" / "2019-2" / "q40.webp",
        "Triângulos retângulos semelhantes ABC e DEF sobrepostos mostrando ampliação da área de propagação (ETEC 2019 2º Sem Q40)",
        "geometria",
    )
    resultado["etec:2020:1:1"] = recortar_enunciado_regiao(
        pdf_2020_1,
        1,
        (124.0, 228.0, 463.0, 592.0),
        RAIZ / "public" / "etec" / "figuras" / "2020-1" / "q01.webp",
        "Tirinha Encontro Anual de Primos apresentando números primos como 2, 23, 37, 73, 61, 137 e 6056529316217 (ETEC 2020 1º Sem Q01)",
        "ilustracao",
    )
    resultado["etec:2020:1:43"] = recortar_enunciado_regiao(
        pdf_2020_1,
        19,
        (281.0, 495.0, 559.0, 670.0),
        RAIZ / "public" / "etec" / "figuras" / "2020-1" / "q43.webp",
        "Diagrama esquemático com rosa dos ventos mostrando o trajeto da Casa da avó até o Prédio indo para Leste e depois para o Norte (ETEC 2020 1º Sem Q43)",
        "geometria",
    )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_etec_4c.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def recortar_figuras_etec_4d() -> dict[str, list[dict[str, object]]]:
    inv_path = RAIZ / "scripts" / "questoes" / ".staging" / "inventario.json"
    inv = json.loads(inv_path.read_text(encoding="utf-8"))
    por_codigo = {str(e["provaCodigo"]): e for e in inv.get("etec", [])}

    pdf_2022_2 = Path(str(por_codigo["2022-2"]["pdfProva"]))
    pdf_2023_2 = Path(str(por_codigo["2023-2"]["pdfProva"]))
    resultado: dict[str, list[dict[str, object]]] = {}

    resultado["etec:2022:2:30"] = recortar_enunciado_regiao(
        pdf_2022_2,
        13,
        (352.0, 408.0, 563.0, 561.0),
        RAIZ / "public" / "etec" / "figuras" / "2022-2" / "q30.webp",
        "Painel retangular decorativo de largura 3x e altura y composto por espelhos retangulares em fileiras horizontais de 4 espelhos na base (ETEC 2022 2º Sem Q30)",
        "geometria",
    )
    resultado["etec:2022:2:44"] = recortar_enunciado_regiao(
        pdf_2022_2,
        19,
        (42.0, 565.8, 486.0, 712.0),
        RAIZ / "public" / "etec" / "figuras" / "2022-2" / "q44.webp",
        "Cinco gráficos de setores rotulados de (A) a (E) comparando N.I.E.M.S cursados e não cursados em diferentes frações do círculo (ETEC 2022 2º Sem Q44)",
        "grafico",
    )
    resultado["etec:2023:2:38"] = recortar_enunciado_regiao(
        pdf_2023_2,
        16,
        (198.0, 138.0, 539.0, 451.0),
        RAIZ / "public" / "etec" / "figuras" / "2023-2" / "q38.webp",
        "Mapa do Triângulo Histórico de São Paulo com polígono demarcado por linhas pretas destacando Largo São Francisco, Largo São Bento e Pateo do Collegio (ETEC 2023 2º Sem Q38)",
        "diagrama",
    )

    out_json = RAIZ / "scripts" / "questoes" / ".staging" / "alt_figuras_etec_4d.json"
    out_json.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    return resultado


def main() -> None:
    parser = argparse.ArgumentParser(description="Otimizador e conversor WebP de figuras de provas")
    parser.add_argument("--converter-existentes", action="store_true", help="Converte PNGs existentes para WebP")
    parser.add_argument("--recortar-alt-piloto", action="store_true", help="Recorta alternativas graficas A-E do piloto 2018/2019")
    parser.add_argument("--recortar-alt-2021", action="store_true", help="Recorta alternativas graficas e limpa figuras de enunciado do ENEM 2021")
    parser.add_argument("--recortar-alt-2025", action="store_true", help="Recorta alternativas graficas e limpa figuras de enunciado do ENEM 2025")
    parser.add_argument("--recortar-alt-2026", action="store_true", help="Recorta alternativas graficas e limpa figuras de enunciado do ENEM 2026")
    parser.add_argument("--recortar-alt-2024", action="store_true", help="Recorta alternativas graficas e limpa figuras de enunciado do ENEM 2024")
    parser.add_argument("--recortar-alt-2023", action="store_true", help="Recorta alternativas graficas e limpa figuras de enunciado do ENEM 2023")
    parser.add_argument("--recortar-alt-2022", action="store_true", help="Recorta alternativas graficas e limpa figuras de enunciado do ENEM 2022")
    parser.add_argument("--recortar-alt-2020", action="store_true", help="Recorta alternativas graficas e limpa/adiciona figuras de enunciado do ENEM 2020")
    parser.add_argument("--recortar-alt-2017", action="store_true", help="Recorta alternativas graficas e limpa/adiciona figuras de enunciado do ENEM 2017")
    parser.add_argument("--recortar-alt-2016", action="store_true", help="Recorta alternativas graficas e limpa figuras de enunciado do ENEM 2016")
    parser.add_argument("--recortar-alt-2015", action="store_true", help="Recorta alternativas graficas e limpa figuras de enunciado do ENEM 2015")
    parser.add_argument("--recortar-alt-2014", action="store_true", help="Recorta alternativas graficas e limpa figuras de enunciado do ENEM 2014")
    parser.add_argument("--recortar-alt-2013", action="store_true", help="Recorta alternativas graficas e limpa figuras de enunciado do ENEM 2013")
    parser.add_argument("--recortar-alt-2012", action="store_true", help="Recorta alternativas graficas e limpa/adiciona figuras de enunciado do ENEM 2012")
    parser.add_argument("--recortar-alt-2011", action="store_true", help="Recorta alternativas graficas e limpa/adiciona figuras de enunciado do ENEM 2011")
    parser.add_argument("--recortar-alt-2010", action="store_true", help="Recorta alternativas graficas e limpa/adiciona figuras de enunciado do ENEM 2010")
    parser.add_argument("--recortar-alt-2009", action="store_true", help="Recorta alternativas graficas e limpa/adiciona figuras de enunciado do ENEM 2009")
    parser.add_argument("--recortar-alt-senai-3a", action="store_true", help="Recorta figuras faltantes do SENAI 2016-2125 (Onda 3A)")
    parser.add_argument("--recortar-alt-senai-3b", action="store_true", help="Recorta figuras faltantes/corrigidas do SENAI 2015 (Onda 3B)")
    parser.add_argument("--recortar-alt-senai-3c", action="store_true", help="Recorta figuras faltantes do SENAI 2014 Parte 1 (Onda 3C)")
    parser.add_argument("--recortar-alt-senai-3d", action="store_true", help="Recorta figuras faltantes/corrigidas do SENAI 2014 Parte 2 (Onda 3D)")
    parser.add_argument("--recortar-alt-senai-3e", action="store_true", help="Recorta figuras faltantes/corrigidas do SENAI 2013 Parte 1 (Onda 3E)")
    parser.add_argument("--recortar-alt-senai-3g", action="store_true", help="Recorta figuras corrigidas do SENAI 2012 (Onda 3G)")
    parser.add_argument("--recortar-alt-senai-3h", action="store_true", help="Recorta figuras faltantes do SENAI 2017 Parte 1 (Onda 3H)")
    parser.add_argument("--recortar-alt-senai-3i", action="store_true", help="Recorta/re-recorta figuras do SENAI 2017 Parte 2 (Onda 3I)")
    parser.add_argument("--recortar-alt-senai-3k", action="store_true", help="Recorta figuras faltantes do SENAI 2018 Parte 2 (Onda 3K)")
    parser.add_argument("--recortar-alt-senai-3l", action="store_true", help="Recorta figuras faltantes/corrigidas do SENAI 2018 Parte 3 (Onda 3L)")
    parser.add_argument("--recortar-alt-etec-4a", action="store_true", help="Recorta figuras de ETEC 2016-1, 2016-2 e 2017-1 (Onda 4A)")
    parser.add_argument("--recortar-alt-etec-4b", action="store_true", help="Recorta figuras de ETEC 2017-2, 2018-1 e 2018-2 (Onda 4B)")
    parser.add_argument("--recortar-alt-etec-4c", action="store_true", help="Recorta figuras de ETEC 2019-1, 2019-2 e 2020-1 (Onda 4C)")
    parser.add_argument("--recortar-alt-etec-4d", action="store_true", help="Recorta figuras de ETEC 2022-2 e 2023-2 (Onda 4D)")
    parser.add_argument("--qualidade", type=int, default=88, help="Qualidade WebP lossy (padrao 88)")
    args = parser.parse_args()

    if args.recortar_alt_piloto:
        res = recortar_alternativas_piloto()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2021:
        res = recortar_figuras_2021()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2025:
        res = recortar_figuras_2025()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2026:
        res = recortar_figuras_2026()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2024:
        res = recortar_figuras_2024()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2023:
        res = recortar_figuras_2023()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2022:
        res = recortar_figuras_2022()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2020:
        res = recortar_figuras_2020()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2017:
        res = recortar_figuras_2017()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2016:
        res = recortar_figuras_2016()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2015:
        res = recortar_figuras_2015()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2014:
        res = recortar_figuras_2014()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2013:
        res = recortar_figuras_2013()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2012:
        res = recortar_figuras_2012()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2011:
        res = recortar_figuras_2011()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2010:
        res = recortar_figuras_2010()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_2009:
        res = recortar_figuras_2009()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_senai_3a:
        res = recortar_figuras_senai_3a()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_senai_3b:
        res = recortar_figuras_senai_3b()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_senai_3c:
        res = recortar_figuras_senai_3c()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_senai_3d:
        res = recortar_figuras_senai_3d()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_senai_3e:
        res = recortar_figuras_senai_3e()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_senai_3g:
        res = recortar_figuras_senai_3g()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_senai_3h:
        res = recortar_figuras_senai_3h()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_senai_3i:
        res = recortar_figuras_senai_3i()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_senai_3k:
        res = recortar_figuras_senai_3k()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_senai_3l:
        res = recortar_figuras_senai_3l()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_etec_4a:
        res = recortar_figuras_etec_4a()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_etec_4b:
        res = recortar_figuras_etec_4b()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_etec_4c:
        res = recortar_figuras_etec_4c()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if args.recortar_alt_etec_4d:
        res = recortar_figuras_etec_4d()
        print(json.dumps({k: len(v) for k, v in res.items()}, ensure_ascii=False, indent=2))
        return

    if not args.converter_existentes:
        parser.print_help()
        return

    resumo = converter_existentes(qualidade=args.qualidade)
    print(json.dumps(resumo, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
