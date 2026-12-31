"""
Heiss-Lab Arcade Platform — Deterministic Seeds, Sanitization & Anti-Cheat Plausibility
=======================================================================================
"""

from __future__ import annotations

import hashlib
import re
import secrets
import unicodedata
from datetime import datetime, timezone, timedelta

VALID_GAME_SLUGS: frozenset[str] = frozenset({
    "logic-ascension",
    "logic-defense",
    "logic-friction",
    "logic-invaders",
    "logic-tetris",
    "logic-battle",
})

VALID_MODES: frozenset[str] = frozenset({
    "classic",
    "daily",
    "raid",
    "coop",
    "duel",
    "pvp",
})

# Unambiguous uppercase characters (excludes 0/O, 1/I/L)
SHORT_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

NICKNAME_RE = re.compile(r"^[A-Za-zÀ-ÿ0-9 _.-]{2,20}$")
CLASSROOM_RE = re.compile(r"^[A-Z0-9_-]{3,20}$")
SEED_RE = re.compile(r"^[A-Za-z0-9_.:-]{3,64}$")

# Minimal classroom-safe profanity blocklist (normalized lowercase tokens)
_BLOCKED_TERMS: tuple[str, ...] = (
    "porra", "caralho", "puta", "buceta", "cuzao", "foda", "fdp", "merda",
    "viado", "bicha", "arrombado", "desgraca", "fuck", "shit", "bitch",
    "nigger", "nazi", "hitler", "http://", "https://", "www.",
)

BRT_TZ = timezone(timedelta(hours=-3))


def now_utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def today_brt_date_str() -> str:
    return datetime.now(BRT_TZ).strftime("%Y-%m-%d")


def current_iso_week_id() -> str:
    dt = datetime.now(BRT_TZ)
    iso = dt.isocalendar()
    return f"{iso.year}-W{iso.week:02d}"


def compute_daily_seed(game_slug: str, date_str: str | None = None) -> tuple[str, str]:
    """Deterministic daily seed anchored to America/Sao_Paulo calendar day."""
    day = date_str or today_brt_date_str()
    digest = hashlib.sha256(f"heiss-lab-daily::{game_slug}::{day}".encode("utf-8")).hexdigest()[:12]
    return (f"daily-{day}-{digest}", day)


def generate_short_code(length: int = 6) -> str:
    return "".join(secrets.choice(SHORT_CODE_ALPHABET) for _ in range(length))


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _strip_accents_lower(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch)).lower()


def sanitize_nickname(raw: str | None) -> str:
    text = unicodedata.normalize("NFKC", (raw or "").strip())
    text = re.sub(r"\s+", " ", text)
    if not text:
        return "Viajante"
    raw_normalized = _strip_accents_lower(text)
    for bad in _BLOCKED_TERMS:
        if bad in raw_normalized:
            raise ValueError("Apelido não permitido no ambiente educacional.")
    text = text[:20]
    if not NICKNAME_RE.match(text):
        cleaned = re.sub(r"[^A-Za-zÀ-ÿ0-9 _.-]", "", text).strip()
        text = cleaned[:20] if len(cleaned) >= 2 else "Viajante"
    normalized = _strip_accents_lower(text)
    for bad in _BLOCKED_TERMS:
        if bad in normalized:
            raise ValueError("Apelido não permitido no ambiente educacional.")
    return text


def sanitize_classroom_code(raw: str | None) -> str | None:
    if not raw or not raw.strip():
        return None
    code = unicodedata.normalize("NFKC", raw.strip()).upper()
    code = re.sub(r"\s+", "-", code)
    if not CLASSROOM_RE.match(code):
        raise ValueError("Código de turma inválido (use 3–20 letras, números, '-' ou '_').")
    return code


def sanitize_title(raw: str | None, fallback: str = "Cidadela do Oráculo") -> str:
    text = unicodedata.normalize("NFKC", (raw or "").strip())
    text = re.sub(r"\s+", " ", text)[:48]
    if len(text) < 2:
        return fallback
    normalized = _strip_accents_lower(text)
    for bad in _BLOCKED_TERMS:
        if bad in normalized:
            raise ValueError("Título não permitido no ambiente educacional.")
    return text


def validate_score_plausibility(
    *,
    game_slug: str,
    score: int,
    wave_or_floor: int,
    math_correct: int,
    math_total: int,
    best_streak: int,
    duration_ms: int,
    elapsed_since_issue_ms: int,
) -> tuple[bool, str]:
    """
    Deterministic server-side plausibility gate preventing trivial DevTools/curl spoofing.
    """
    if score < 0 or score > 2_000_000_000:
        return (False, "Pontuação fora dos limites físicos permitidos.")
    if wave_or_floor < 1 or wave_or_floor > 500:
        return (False, "Nível/onda fora dos limites válidos.")
    if math_correct < 0 or math_total < 0 or math_correct > math_total:
        return (False, "Contagem de questões matemáticas inconsistente.")
    if best_streak < 0 or best_streak > max(math_correct, 1) + 5:
        return (False, "Sequência (streak) inconsistente com acertos.")
    if duration_ms < 0:
        return (False, "Duração negativa inválida.")

    # Anti-speedhack: cannot solve > 2.5 questions per second over a sustained run
    effective_ms = max(duration_ms, elapsed_since_issue_ms, 1000)
    if math_correct >= 12 and (math_correct / (effective_ms / 1000.0)) > 2.5:
        return (False, "Velocidade de resolução acima do limite humano plausível.")

    # Cannot submit massive score in < 2 seconds of server wall-clock time
    if score > 500 and elapsed_since_issue_ms < 2000:
        return (False, "Sessão concluída rápido demais para a pontuação informada.")

    # Per-game upper sanity ceiling
    if game_slug == "logic-ascension":
        # New Game+ scales geometrically across floors, but bounded per floor
        max_plausible = min(2_000_000_000, int(250 * (12 ** min(wave_or_floor, 8))))
        if score > max_plausible:
            return (False, "Poder excede o teto matemático teórico para este nível.")
    elif game_slug in ("logic-defense", "logic-friction"):
        if score > 50_000_000:
            return (False, "Pontuação excede o limite plausível da arena.")

    return (True, "ok")
