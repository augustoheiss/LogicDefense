#!/usr/bin/env python3
"""
verify_static_fonts.py — Guardiao de Pureza Tipografica (Zero Type3 no Chromium PDF)
====================================================================================
O backend Skia/PDF do Chromium converte Variable Fonts (tabela `fvar`) em dezenas de
fontes `Type3` no PDF, inflando o arquivo em 10x e degradando parsers ATS legados.

Este script garante que 100% dos arquivos em `public/fonts/*.woff2` sejam instancias
estaticas puras (sem tabela `fvar`). Use `--fix` para instanciar automaticamente cada
peso a partir do sufixo do arquivo (`-400.woff2`, `-500.woff2`, `-600.woff2`, `-700.woff2`).
"""

import argparse
import glob
import os
import re
import sys

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer


WEIGHT_RE = re.compile(r"-(\d{3})\.woff2$", re.IGNORECASE)


def pin_variable_font(path: str) -> tuple[int, int]:
    before_size = os.path.getsize(path)
    match = WEIGHT_RE.search(os.path.basename(path))
    target_weight = float(match.group(1)) if match else 400.0

    font = TTFont(path)
    if "fvar" not in font:
        font.close()
        return before_size, before_size

    axis_limits = {}
    for axis in font["fvar"].axes:
        if axis.axisTag == "wght":
            clamped = max(axis.minValue, min(axis.maxValue, target_weight))
            axis_limits["wght"] = clamped
        else:
            axis_limits[axis.axisTag] = axis.defaultValue

    static_font = instancer.instantiateVariableFont(font, axis_limits, inplace=False)
    # Atualiza OS/2 usWeightClass para bater com o peso instanciado
    if "OS/2" in static_font:
        static_font["OS/2"].usWeightClass = int(round(axis_limits.get("wght", target_weight)))

    static_font.flavor = "woff2"
    tmp_path = path + ".static.tmp"
    static_font.save(tmp_path)
    static_font.close()
    font.close()
    os.replace(tmp_path, path)
    return before_size, os.path.getsize(path)


def main() -> int:
    parser = argparse.ArgumentParser(description="Verifica ou instancia fontes estaticas WOFF2.")
    parser.add_argument("--fix", action="store_true", help="Converte variable fonts em instancias estaticas.")
    parser.add_argument("--fonts-dir", default=os.path.join("public", "fonts"))
    args = parser.parse_args()

    font_paths = sorted(glob.glob(os.path.join(args.fonts_dir, "*.woff2")))
    if not font_paths:
        print(f"ERRO: Nenhuma fonte encontrada em {args.fonts_dir}")
        return 1

    variable_found = []
    for path in font_paths:
        f = TTFont(path)
        is_var = "fvar" in f
        f.close()
        if is_var:
            if args.fix:
                before, after = pin_variable_font(path)
                print(f"[FIXED] {os.path.basename(path):30s} {before:6d} B -> {after:6d} B (static)")
            else:
                variable_found.append(os.path.basename(path))

    if args.fix:
        # Re-check deterministico apos conversao
        for path in font_paths:
            f = TTFont(path)
            if "fvar" in f:
                variable_found.append(os.path.basename(path))
            f.close()

    if variable_found:
        print(f"FALHA: Variable fonts encontradas (causam Type3 em PDF): {', '.join(variable_found)}")
        return 1

    print(f"OK: {len(font_paths)}/{len(font_paths)} fontes WOFF2 sao 100% estaticas (0 tabela fvar).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
