"""
Logic Ascension PvP — Server-Authoritative 4-Tier Mental Math Generator
=======================================================================
Faithful Python port of `src/games/LogicAscension/mathEngine.ts` (Tiers 1–4,
20 distinct cognitive lenses, exact reduced fractions via `fractions.Fraction`).

Security invariant:
  `to_client_payload()` NEVER emits `correct_idx` or `correct_label`.
  Answer validation happens 100% server-side inside `PvPRoomInstance`.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from fractions import Fraction
import random
import secrets
from typing import Any, Optional


@dataclass(frozen=True)
class SolutionMethod:
    badge: str
    summary: str

    def to_dict(self) -> dict[str, str]:
        return {"badge": self.badge, "summary": self.summary}


@dataclass(frozen=True)
class ServerQuestion:
    qid: str
    tier: int
    expression: str
    lens_title: str
    hint: str
    choices: tuple[str, str, str, str]
    correct_idx: int
    correct_label: str
    methods: tuple[SolutionMethod, ...]
    real_life_tip: str
    trap_note: Optional[str] = None

    def to_client_payload(self) -> dict[str, Any]:
        """Safe payload sent over WebSocket — NEVER exposes correct_idx."""
        return {
            "qid": self.qid,
            "tier": self.tier,
            "lensTitle": self.lens_title,
            "expression": self.expression,
            "hint": self.hint,
            "choices": list(self.choices),
        }

    def to_recap_entry(
        self,
        *,
        is_correct: bool,
        chosen_label: Optional[str],
    ) -> dict[str, Any]:
        return {
            "qid": self.qid,
            "tier": self.tier,
            "expression": self.expression,
            "lensTitle": self.lens_title,
            "correctLabel": self.correct_label,
            "chosenLabel": chosen_label,
            "isCorrect": is_correct,
            "methods": [m.to_dict() for m in self.methods],
            "realLifeTip": self.real_life_tip,
            "trapNote": self.trap_note,
        }


def _fmt_frac(f: Fraction) -> str:
    return f"{f.numerator}" if f.denominator == 1 else f"{f.numerator}/{f.denominator}"


def _unique_int_wrongs(correct: int, candidates: list[int]) -> list[int]:
    seen = {correct}
    out: list[int] = []
    for cand in candidates:
        if cand not in seen:
            seen.add(cand)
            out.append(cand)
        if len(out) == 3:
            break
    delta = 1
    while len(out) < 3:
        for sign in (1, -1):
            val = correct + sign * delta
            if val not in seen:
                seen.add(val)
                out.append(val)
                if len(out) == 3:
                    break
        delta += 1
    return out[:3]


def _unique_frac_wrongs(correct: Fraction, candidates: list[Fraction]) -> list[Fraction]:
    seen = {correct}
    out: list[Fraction] = []
    for cand in candidates:
        if cand not in seen:
            seen.add(cand)
            out.append(cand)
        if len(out) == 3:
            break
    step = 1
    while len(out) < 3:
        cand = correct + Fraction(step, max(2, correct.denominator))
        if cand not in seen:
            seen.add(cand)
            out.append(cand)
        step += 1
    return out[:3]


def _finalize_question(
    *,
    rng: random.Random,
    tier: int,
    expression: str,
    lens_title: str,
    hint: str,
    correct_label: str,
    wrong_labels: list[str],
    methods: list[SolutionMethod],
    real_life_tip: str,
    trap_note: Optional[str] = None,
) -> ServerQuestion:
    # Ensure strictly 4 unique labels
    labels = [correct_label]
    seen = {correct_label}
    for w in wrong_labels:
        if w not in seen:
            seen.add(w)
            labels.append(w)
    pad = 1
    while len(labels) < 4:
        fallback = f"{pad + 17}"
        if fallback not in seen:
            seen.add(fallback)
            labels.append(fallback)
        pad += 1

    indexed = [(lbl, idx == 0) for idx, lbl in enumerate(labels[:4])]
    rng.shuffle(indexed)
    choices = tuple(lbl for lbl, _ in indexed)
    correct_idx = next(i for i, (_, is_ok) in enumerate(indexed) if is_ok)

    return ServerQuestion(
        qid=f"q_{secrets.token_hex(5)}",
        tier=tier,
        expression=expression,
        lens_title=lens_title,
        hint=hint,
        choices=(choices[0], choices[1], choices[2], choices[3]),
        correct_idx=correct_idx,
        correct_label=correct_label,
        methods=tuple(methods),
        real_life_tip=real_life_tip,
        trap_note=trap_note,
    )


# ── Tier 1 — Soma & Subtração Inteligente ────────────────────────────────────

def _gen_tier1(rng: random.Random, cycle: int) -> ServerQuestion:
    sub = rng.randint(0, 4)

    if sub == 0:
        tens_a = rng.randint(1 + cycle, 7 + cycle * 2) * 10
        unit_a = rng.choice([6, 7, 8, 9])
        a = tens_a + unit_a
        shift = 10 - unit_a
        b = rng.randint(11 + cycle * 4, 38 + cycle * 8)
        rounded_a = a + shift
        adj_b = b - shift
        ans = a + b
        da, db = (a // 10) * 10, (b // 10) * 10
        ua, ub = a % 10, b % 10
        wrongs = _unique_int_wrongs(ans, [ans - 10, ans + shift, rounded_a + b])
        return _finalize_question(
            rng=rng,
            tier=1,
            expression=f"{a} + {b}",
            lens_title="A Massinha da Soma",
            hint=f"Arredonde o {a} para {rounded_a} passando +{shift} do {b}",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip=f"Somar preços quebrados (R$ {a} + R$ {b}) arredondando para R$ {rounded_a}.",
            trap_note=f"{rounded_a + b} — arredondou {a} para {rounded_a} mas esqueceu de tirar {shift} do {b}",
            methods=[
                SolutionMethod("⚡ Massinha (Compensação)", f"Tire {shift} do {b} e dê ao {a}: {rounded_a} + {adj_b} = {ans}!"),
                SolutionMethod("🧱 Dezenas + Unidades", f"({da}+{db}={da + db}) + ({ua}+{ub}={ua + ub}) = {ans}!"),
                SolutionMethod("🎯 Redondo e Desconta", f"{rounded_a} + {b} = {rounded_a + b}; descontando {shift} dá {ans}!"),
            ],
        )

    if sub == 1:
        tens_b = rng.randint(1 + cycle, 5 + cycle * 2) * 10
        unit_b = rng.choice([6, 7, 8, 9])
        b = tens_b + unit_b
        shift = 10 - unit_b
        diff = rng.randint(12 + cycle * 4, 48 + cycle * 8)
        a = b + diff
        if a % 10 >= unit_b:
            a = (a // 10) * 10 + rng.randint(0, unit_b - 1)
            if a <= b + 5:
                a += 10
        new_a, new_b = a + shift, b + shift
        ans = a - b
        wrongs = _unique_int_wrongs(ans, [a - new_b, ans + 10, ans - shift])
        return _finalize_question(
            rng=rng,
            tier=1,
            expression=f"{a} − {b}",
            lens_title="Hack Japonês (Sem Emprestar)",
            hint=f"Some +{shift} nos DOIS números → {new_a} − {new_b}",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip="Calcular troco mantendo a mesma distância na reta numérica.",
            trap_note=f"{a - new_b} — somou +{shift} no {b} mas esqueceu de somar no {a}",
            methods=[
                SolutionMethod("⚡ Hack Japonês", f"Some +{shift} nos dois: {new_a} − {new_b} = {ans}!"),
                SolutionMethod("🌉 A Ponte", f"De {b} até {new_b} faltam +{shift}; até {a} faltam +{a - new_b} → {ans}!"),
                SolutionMethod("🧱 Tira Redondo e Devolve", f"{a} − {new_b} = {a - new_b}, devolve +{shift} = {ans}!"),
            ],
        )

    if sub == 2:
        target_round = rng.choice([30, 40, 50, 60, 70, 80, 90, 100]) + cycle * 20
        u_a = rng.choice([3, 4, 6, 7, 8, 9])
        a = rng.randint(1, max(1, (target_round // 10) - 2)) * 10 + u_a
        c = target_round - a
        b = rng.randint(11 + cycle * 3, 39 + cycle * 6)
        ans = target_round + b
        wrongs = _unique_int_wrongs(ans, [ans - 10, ans + 10, a + b])
        return _finalize_question(
            rng=rng,
            tier=1,
            expression=f"{a} + {b} + {c}",
            lens_title="Caça-Dezenas (Ordem Livre)",
            hint=f"Junte os extremos primeiro: {a} + {c} = {target_round}",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip="Somar 3 valores juntando antes os dois que fecham dezena redonda.",
            methods=[
                SolutionMethod("⚡ Caça-Dezenas", f"({a} + {c}) = {target_round}; depois {target_round} + {b} = {ans}!"),
                SolutionMethod("🧱 Esquerda → Direita", f"{a} + {b} = {a + b}; {a + b} + {c} = {ans}!"),
            ],
        )

    if sub == 3:
        hundred_base = rng.choice([100, 200, 300])
        b_tens = rng.randint(1, 8)
        b_unit = rng.randint(1, 9)
        b = b_tens * 10 + b_unit
        ans = hundred_base - b
        wrongs = _unique_int_wrongs(ans, [ans + 10, ans - 10, hundred_base - b_tens * 10 + b_unit])
        return _finalize_question(
            rng=rng,
            tier=1,
            expression=f"{hundred_base} − {b}",
            lens_title="Hack dos Nove (Troco de Centena)",
            hint=f"Complete 9 na dezena (9−{b_tens}={9 - b_tens}) e 10 na unidade (10−{b_unit}={10 - b_unit})!",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip="Dar o troco de R$ 100 em 1 segundo sem emprestar de zero em zero.",
            trap_note=f"{ans + 10} — completou a dezena para 10 em vez de 9",
            methods=[
                SolutionMethod("⚡ Regra 9 e 10", f"Dezena fecha 9 ({9 - b_tens}) e unidade fecha 10 ({10 - b_unit}) → {ans}!"),
                SolutionMethod("🧱 Hack −1 nos Dois", f"{hundred_base - 1} − {b - 1} = {ans} sem empréstimo!"),
            ],
        )

    base = rng.randint(22 + cycle * 10, 75 + cycle * 15)
    delta = rng.randint(2, 12)
    b = rng.randint(15 + cycle * 4, 38 + cycle * 6)
    c = b - delta
    ans = base + delta
    wrongs = _unique_int_wrongs(ans, [base - delta, base + b, ans + 10])
    return _finalize_question(
        rng=rng,
        tier=1,
        expression=f"{base} + {b} − {c}",
        lens_title="Saldo Líquido (Atalho Lógico)",
        hint=f"Simplifique o final: +{b} − {c} = +{delta}!",
        correct_label=str(ans),
        wrong_labels=[str(w) for w in wrongs],
        real_life_tip=f"Entraram R$ {b} e saíram R$ {c}: o saldo subiu só R$ {delta}.",
        methods=[
            SolutionMethod("⚡ Saldo Líquido", f"({b} − {c}) = +{delta}. Logo {base} + {delta} = {ans}!"),
            SolutionMethod("🧱 Passo a Passo", f"{base} + {b} = {base + b}; {base + b} − {c} = {ans}!"),
        ],
    )


# ── Tier 2 — Multiplicação & Divisão Mental ──────────────────────────────────

def _gen_tier2(rng: random.Random, cycle: int) -> ServerQuestion:
    sub = rng.randint(0, 4)

    if sub == 0:
        b_pool = [5, 12, 15, 25, 35] if cycle == 0 else [12, 14, 15, 16, 18, 25, 35, 45]
        b = rng.choice(b_pool)
        half_a = rng.randint(2, 8 if b >= 25 else 12)
        a = half_a * 2
        double_b = b * 2
        ans = a * b
        wrongs = _unique_int_wrongs(ans, [ans - b, ans + b, half_a * b])
        return _finalize_question(
            rng=rng,
            tier=2,
            expression=f"{a} × {b}",
            lens_title="Dobra e Metade",
            hint=f"Metade de {a} ({half_a}) × dobro de {b} ({double_b})",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip=f"{a} pacotes de {b} = {half_a} pacotes duplos de {double_b}.",
            trap_note=f"{half_a * b} — cortou o {a} pela metade mas esqueceu de dobrar o {b}",
            methods=[
                SolutionMethod("⚡ Dobra e Metade", f"{half_a} × {double_b} = {ans}!"),
                SolutionMethod("🧱 Distributiva", f"Separe {b} em dezenas e unidades e multiplique por {a} = {ans}!"),
            ],
        )

    if sub == 1:
        nine_factor = rng.choice([9, 19] if cycle == 0 else [9, 19, 29, 99])
        round_f = nine_factor + 1
        b = rng.randint(2, 9) if nine_factor == 99 else rng.randint(4 + cycle * 2, 16 + cycle * 4)
        round_prod = round_f * b
        ans = nine_factor * b
        wrongs = _unique_int_wrongs(ans, [round_prod - 1, ans + b, ans - 10])
        return _finalize_question(
            rng=rng,
            tier=2,
            expression=f"{nine_factor} × {b}",
            lens_title=f"O Truque do {nine_factor} (Base {round_f})",
            hint=f"Faça {round_f} × {b} = {round_prod} e tire um grupo de {b}",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip=f"{b} itens de R$ {nine_factor}: pague R$ {round_prod} e pegue R$ {b} de troco.",
            trap_note=f"{round_prod - 1} — tirou 1 unidade em vez de tirar 1 grupo inteiro de {b}",
            methods=[
                SolutionMethod(f"⚡ Visão pelo Topo ({round_f} − 1)", f"{round_f} × {b} = {round_prod}; {round_prod} − {b} = {ans}!"),
                SolutionMethod("🧱 Blocos Menores", f"({nine_factor - 4}×{b}) + (4×{b}) = {ans}!"),
            ],
        )

    if sub == 2:
        divisor = rng.choice([4, 6, 8, 12, 14, 16])
        ans = rng.randint(9 + cycle * 3, 28 + cycle * 8)
        dividend = divisor * ans
        half_div, half_d = dividend // 2, divisor // 2
        wrongs = _unique_int_wrongs(ans, [ans + 2, ans - 2, half_div])
        return _finalize_question(
            rng=rng,
            tier=2,
            expression=f"{dividend} ÷ {divisor}",
            lens_title="Corta no Meio (Simplificação)",
            hint=f"Ambos são pares! Corte pela metade: {half_div} ÷ {half_d}",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip=f"Dividir R$ {dividend} entre {divisor} pessoas simplificando por 2.",
            methods=[
                SolutionMethod("⚡ Corta no Meio", f"{dividend} ÷ {divisor} = {half_div} ÷ {half_d} = {ans}!"),
                SolutionMethod("🪞 Espelho da Tabuada", f"{divisor} × {ans} = {dividend}!"),
            ],
        )

    if sub == 3:
        b = rng.randint(12 + cycle * 3, 34 + cycle * 6)
        ten_b = b * 10
        ans = 11 * b
        wrongs = _unique_int_wrongs(ans, [ten_b + 1, ans - 10, ans + 11])
        return _finalize_question(
            rng=rng,
            tier=2,
            expression=f"11 × {b}",
            lens_title="O Segredo do 11 (10 + 1)",
            hint=f"10 × {b} ({ten_b}) + 1 × {b}!",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip="11 parcelas = 10 parcelas + 1 parcela extra.",
            trap_note=f"{ten_b + 1} — somou 1 unidade em vez de 1 grupo de {b}",
            methods=[
                SolutionMethod("⚡ Dezena + 1 Grupo", f"{ten_b} + {b} = {ans}!"),
                SolutionMethod("🪄 Soma no Meio", f"Abra os dígitos de {b} e coloque a soma deles no meio = {ans}!"),
            ],
        )

    even_n = rng.randint(6 + cycle * 4, 28 + cycle * 8) * 2
    ten_times = even_n * 10
    ans = even_n * 5
    wrongs = _unique_int_wrongs(ans, [ans + 10, ans - 5, even_n * 4])
    return _finalize_question(
        rng=rng,
        tier=2,
        expression=f"{even_n} × 5",
        lens_title="O Truque do 5 (Metade de ×10)",
        hint=f"Multiplique por 10 ({ten_times}) e corte na metade!",
        correct_label=str(ans),
        wrong_labels=[str(w) for w in wrongs],
        real_life_tip="Multiplicar por 5 é sempre a metade de multiplicar por 10.",
        methods=[
            SolutionMethod("⚡ ×10 e Metade", f"{even_n} × 10 = {ten_times}; metade = {ans}!"),
            SolutionMethod("🧱 Metade e Zero", f"Metade de {even_n} é {even_n // 2}; coloque um zero → {ans}!"),
        ],
    )


# ── Tier 3 — PEMDAS, Fator Comum & Diferença de Quadrados ────────────────────

def _gen_tier3(rng: random.Random, cycle: int) -> ServerQuestion:
    sub = rng.randint(0, 4)

    if sub == 0:
        sum_target = rng.choice([10, 20])
        a = rng.randint(2, sum_target - 2)
        b = sum_target - a
        c = rng.randint(4 + cycle * 2, 18 + cycle * 4)
        ans = sum_target * c
        trap = (a * c + b) * c
        wrongs = _unique_int_wrongs(ans, [trap, a * c + b, ans - c])
        return _finalize_question(
            rng=rng,
            tier=3,
            expression=f"{a} × {c} + {b} × {c}",
            lens_title="Fator Comum (Juntar Pacotes)",
            hint=f"({a} + {b}) pacotes de {c} = {sum_target} × {c}!",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip=f"{a} caixas de {c} + {b} caixas de {c} = {sum_target} caixas de {c}.",
            trap_note=f"{trap} — somou da esquerda para a direita sem isolar produtos",
            methods=[
                SolutionMethod("⚡ Distributiva", f"({a} + {b}) × {c} = {sum_target} × {c} = {ans}!"),
                SolutionMethod("🧱 PEMDAS Direto", f"{a * c} + {b * c} = {ans}!"),
            ],
        )

    if sub == 1:
        a = rng.randint(10 + cycle * 3, 38 + cycle * 6)
        b = rng.randint(3 + cycle, 9 + cycle * 2)
        c = rng.choice([4, 5, 6, 7, 8, 9, 10, 12])
        prod = b * c
        ans = a + prod
        trap = (a + b) * c
        wrongs = _unique_int_wrongs(ans, [trap, a + b + c, a * b + c])
        return _finalize_question(
            rng=rng,
            tier=3,
            expression=f"{a} + {b} × {c}",
            lens_title="Hierarquia PEMDAS (Pacotes Primeiro)",
            hint=f"Resolva {b} × {c} = {prod} antes de somar {a}",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip=f"R$ {a} na carteira + {b} notas de R$ {c} (+R$ {prod}).",
            trap_note=f"({a}+{b})×{c} = {trap} — somou antes de multiplicar",
            methods=[
                SolutionMethod("⚡ PEMDAS", f"{b} × {c} = {prod}; {a} + {prod} = {ans}!"),
                SolutionMethod("🧱 Caixas", f"{a} soltas + {b} caixas de {c} ({prod}) = {ans}!"),
            ],
        )

    if sub == 2:
        b = rng.randint(3 + cycle, 9 + cycle * 2)
        c = rng.choice([4, 5, 6, 7, 8, 9])
        prod = b * c
        a = prod + rng.randint(8 + cycle * 3, 36 + cycle * 6)
        ans = a - prod
        trap = (a - b) * c
        wrongs = _unique_int_wrongs(ans, [trap, a - b - c, a + prod])
        return _finalize_question(
            rng=rng,
            tier=3,
            expression=f"{a} − {b} × {c}",
            lens_title="PEMDAS na Subtração",
            hint=f"Calcule o produto {b} × {c} = {prod} antes de descontar de {a}",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip=f"Pagar {b} ingressos de R$ {c} (R$ {prod}) com saldo de R$ {a}.",
            trap_note=f"({a}−{b})×{c} = {trap} — subtraiu antes de multiplicar",
            methods=[
                SolutionMethod("⚡ Multiplica e Desconta", f"{b} × {c} = {prod}; {a} − {prod} = {ans}!"),
                SolutionMethod("🌉 A Ponte", f"Quanto falta de {prod} até {a}? {ans}!"),
            ],
        )

    if sub == 3:
        sum_round = rng.choice([20, 30, 40, 50])
        half = sum_round // 2
        delta = rng.randint(1, min(6, half - 2))
        a, b = half + delta, half - delta
        diff = a - b
        ans = diff * sum_round
        trap = diff * diff
        wrongs = _unique_int_wrongs(ans, [trap, ans - sum_round, ans + sum_round])
        return _finalize_question(
            rng=rng,
            tier=3,
            expression=f"{a}² − {b}²",
            lens_title="Diferença de Quadrados",
            hint=f"(A − B) × (A + B) = {diff} × {sum_round}!",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip=f"Comparar áreas de quadrados ({a}×{a} vs {b}×{b}) em 2 segundos!",
            trap_note=f"{trap} — fez ({a}−{b})² em vez de ({a}−{b})×({a}+{b})",
            methods=[
                SolutionMethod("⚡ Soma × Diferença", f"({a} − {b}) × ({a} + {b}) = {diff} × {sum_round} = {ans}!"),
                SolutionMethod("🧱 Quadrados Diretos", f"{a * a} − {b * b} = {ans}!"),
            ],
        )

    b = rng.choice([3, 4, 5, 6, 7, 8, 9])
    m = rng.randint(4 + cycle, 14 + cycle * 2)
    a = b * m
    c = rng.randint(10 + cycle * 3, 35 + cycle * 6)
    ans = m + c
    wrongs = _unique_int_wrongs(ans, [m * c, a + c, abs(m - c)])
    return _finalize_question(
        rng=rng,
        tier=3,
        expression=f"{a} ÷ {b} + {c}",
        lens_title="Divisão Antes da Soma",
        hint=f"Divida {a} ÷ {b} = {m} primeiro, depois some +{c}",
        correct_label=str(ans),
        wrong_labels=[str(w) for w in wrongs],
        real_life_tip=f"Repartir R$ {a} por {b} (R$ {m}) e somar R$ {c}.",
        methods=[
            SolutionMethod("⚡ PEMDAS Direto", f"{a} ÷ {b} = {m}; {m} + {c} = {ans}!"),
            SolutionMethod("🪞 Espelho", f"{b} × {m} = {a}, logo {m} + {c} = {ans}!"),
        ],
    )


# ── Tier 4 — Frações Exatas, Sinais & Equações Inversas ──────────────────────

def _gen_tier4(rng: random.Random, cycle: int) -> ServerQuestion:
    sub = rng.randint(0, 4)

    if sub == 0:
        d_pool = [2, 3, 4, 5, 6, 8, 10] if cycle == 0 else [3, 4, 5, 6, 8, 9, 10, 12]
        d = rng.choice(d_pool)
        k = rng.randint(2 + cycle, 12 + cycle * 3)
        n = d * k
        a = rng.randint(1, d - 1)
        ans = a * k
        trap = a * n
        wrongs = _unique_int_wrongs(ans, [trap, k, ans + k])
        return _finalize_question(
            rng=rng,
            tier=4,
            expression=f"({a}/{d}) × {n}",
            lens_title="Fração de um Total",
            hint=f"1/{d} de {n} é {n} ÷ {d} = {k}; pegue {a} partes!",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip=f"Calcular {a}/{d} de um total de {n}: cada parte vale {k}.",
            trap_note=f"{trap} — multiplicou {a} × {n} mas esqueceu de dividir por {d}",
            methods=[
                SolutionMethod("⚡ Divide Primeiro", f"{n} ÷ {d} = {k}; {a} × {k} = {ans}!"),
                SolutionMethod("🍕 Complemento", f"O todo é {n}; faltam {d - a} partes ({(d - a) * k}) → {ans}!"),
            ],
        )

    if sub == 1:
        pairs = [
            (2, 4, 2), (2, 6, 3), (2, 8, 4), (2, 10, 5),
            (3, 6, 2), (3, 9, 3), (3, 12, 4),
            (4, 8, 2), (4, 12, 3), (5, 10, 2), (6, 12, 2),
        ]
        d1, d2, factor = rng.choice(pairs)
        a = rng.randint(1, max(1, d1 - 1))
        b = rng.randint(1, max(1, d2 - 1))
        ans_f = Fraction(a, d1) + Fraction(b, d2)
        trap_f = Fraction(a + b, d1 + d2)
        d1_f = Fraction(factor * a, d2)
        d2_f = ans_f + Fraction(1, d2)
        wrongs_f = _unique_frac_wrongs(ans_f, [trap_f, d1_f, d2_f])
        return _finalize_question(
            rng=rng,
            tier=4,
            expression=f"({a}/{d1}) + ({b}/{d2})",
            lens_title="Fatias do Mesmo Tamanho (Frações)",
            hint=f"Transforme {a}/{d1} em {factor * a}/{d2} (×{factor} em cima e embaixo)",
            correct_label=_fmt_frac(ans_f),
            wrong_labels=[_fmt_frac(w) for w in wrongs_f],
            real_life_tip=f"Juntar {a}/{d1} com {b}/{d2}: iguale o tamanho da fatia antes de somar!",
            trap_note=f"{_fmt_frac(trap_f)} — somou os denominadores ({d1}+{d2})",
            methods=[
                SolutionMethod("⚡ Mesmo Denominador", f"{factor * a}/{d2} + {b}/{d2} = {factor * a + b}/{d2} = {_fmt_frac(ans_f)}!"),
                SolutionMethod("🍕 Fatias", f"Cada 1/{d1} vale {factor} fatias de 1/{d2} → {_fmt_frac(ans_f)}!"),
            ],
        )

    if sub == 2:
        a = rng.randint(11 + cycle * 5, 42 + cycle * 8)
        b = rng.randint(2 + cycle, 8 + cycle)
        c = rng.randint(2, 8)
        prod = b * c
        ans = a + prod
        trap = a - prod
        wrongs = _unique_int_wrongs(ans, [trap, -(a + prod), a + b + c])
        return _finalize_question(
            rng=rng,
            tier=4,
            expression=f"{a} − (−{b} × {c})",
            lens_title="Duplo Negativo (Cancelar Dívida)",
            hint=f"Tirar uma dívida de −{prod} equivale a GANHAR +{prod}!",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip=f"Perdoar (−) uma cobrança de −R$ {prod} aumenta o saldo em +R$ {prod}.",
            trap_note=f"{trap} — ignorou o sinal de menos antes do parêntese",
            methods=[
                SolutionMethod("⚡ Menos com Menos dá Mais", f"−({-prod}) = +{prod}; {a} + {prod} = {ans}!"),
                SolutionMethod("🌍 Lógica Financeira", f"Retirar prejuízo de {prod} soma +{prod} ao poder = {ans}!"),
            ],
        )

    if sub == 3:
        k = rng.randint(2, 7)
        ans = rng.randint(3, 15 + cycle * 3)
        b = rng.randint(4, 25)
        is_plus = rng.random() < 0.6
        mid = k * ans
        c = mid + b if is_plus else mid - b
        trap = c - b if is_plus else c + b
        wrongs = _unique_int_wrongs(ans, [trap, ans + k, max(1, ans - 2)])
        expr = f"{k} × [ ? ] + {b} = {c}" if is_plus else f"{k} × [ ? ] − {b} = {c}"
        return _finalize_question(
            rng=rng,
            tier=4,
            expression=expr,
            lens_title="Máquina do Tempo (Equação Inversa)",
            hint=f"Desfaça {'+' if is_plus else '−'}{b} ({mid}) e depois divida por {k}!",
            correct_label=str(ans),
            wrong_labels=[str(w) for w in wrongs],
            real_life_tip=f"Descobrir o preço unitário de {k} itens sabendo o total com ajuste de R$ {b}.",
            trap_note=f"{trap} — desfez soma/subtração mas esqueceu de dividir por {k}",
            methods=[
                SolutionMethod("⚡ Rebobinar o Filme", f"Chegue em {mid} e divida por {k}: {mid} ÷ {k} = {ans}!"),
                SolutionMethod("🪞 Prova Real", f"{k} × {ans} = {mid}, fechando {c}!"),
            ],
        )

    div_pairs = [
        (2, 4, 2), (2, 6, 3), (2, 8, 4), (2, 10, 5), (2, 12, 6),
        (3, 6, 2), (3, 9, 3), (3, 12, 4), (4, 8, 2), (4, 12, 3),
        (5, 10, 2), (6, 12, 2),
    ]
    d1, d2, correct_int = rng.choice(div_pairs)
    a = rng.randint(1, max(1, d1 - 1))
    lhs, rhs = Fraction(a, d1), Fraction(a, d2)
    ans_f = Fraction(correct_int, 1)
    trap_f = Fraction(d1, d2)
    wrongs_f = _unique_frac_wrongs(ans_f, [trap_f, Fraction(correct_int + 1, 1), Fraction(correct_int + 2, 1)])
    return _finalize_question(
        rng=rng,
        tier=4,
        expression=f"({_fmt_frac(lhs)}) ÷ ({_fmt_frac(rhs)})",
        lens_title="Quantos Cabem? (Divisão de Frações)",
        hint=f"Quantas fatias de {_fmt_frac(rhs)} cabem em {_fmt_frac(lhs)}?",
        correct_label=_fmt_frac(ans_f),
        wrong_labels=[_fmt_frac(w) for w in wrongs_f],
        real_life_tip=f"Quantos copos de 1/{d2} L enchem 1/{d1} L? Exatamente {correct_int}!",
        trap_note=f"{_fmt_frac(trap_f)} — inverteu a primeira fração em vez da segunda",
        methods=[
            SolutionMethod("⚡ Quantos Cabem?", f"Como {d2} é {correct_int}× maior que {d1}, cabem exatamente {correct_int}!"),
            SolutionMethod("🔄 Multiplica pelo Inverso", f"({a}/{d1}) × ({d2}/{a}) = {d2} ÷ {d1} = {correct_int}!"),
        ],
    )


class RoomMathDeck:
    """Per-room anti-repetition deck across all 4 difficulty tiers."""

    def __init__(self, seed: Optional[str] = None):
        self._rng = random.Random(seed) if seed else random.Random()
        self._seen: set[str] = set()
        self._queue: list[str] = []
        self._recent_lenses: list[str] = []
        self._max_seen = 400

    def next_question(self, tier: int, cycle: int = 0) -> ServerQuestion:
        clamped_tier = max(1, min(4, int(tier)))
        clamped_cycle = max(0, min(3, int(cycle)))

        def _make() -> ServerQuestion:
            if clamped_tier == 1:
                return _gen_tier1(self._rng, clamped_cycle)
            if clamped_tier == 2:
                return _gen_tier2(self._rng, clamped_cycle)
            if clamped_tier == 3:
                return _gen_tier3(self._rng, clamped_cycle)
            return _gen_tier4(self._rng, clamped_cycle)

        fallback: Optional[ServerQuestion] = None
        for attempt in range(40):
            q = _make()
            fallback = q
            sig = f"{q.expression}={q.correct_label}"
            recent_lens = attempt < 14 and q.lens_title in self._recent_lenses[-2:]
            if sig not in self._seen and not recent_lens:
                self._record(q, sig)
                return q

        chosen = fallback or _make()
        self._record(chosen, f"{chosen.expression}={chosen.correct_label}")
        return chosen

    def _record(self, q: ServerQuestion, sig: str) -> None:
        if sig not in self._seen:
            self._seen.add(sig)
            self._queue.append(sig)
            if len(self._queue) > self._max_seen:
                oldest = self._queue.pop(0)
                self._seen.discard(oldest)
        self._recent_lenses.append(q.lens_title)
        if len(self._recent_lenses) > 6:
            self._recent_lenses.pop(0)
