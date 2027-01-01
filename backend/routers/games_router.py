"""
Heiss-Lab Arcade Platform — Unified Games API Router (`/api/v1/games/*`)
========================================================================
Provides persistent SQLite / Turso leaderboards, Daily Deterministic Seeds,
Chrono-Ghosts, Oracle-Certified Shareable Challenges (`?raid=`), Classroom
rankings (`TURMA-*`), and the Global Weekly World Boss endpoint.
"""

from __future__ import annotations

import base64
import json
import secrets
import time
import uuid
from typing import Any, Optional

from fastapi import APIRouter, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field

from db.games_db import get_games_connection, init_games_db
from services.games_anticheat import (
    SEED_RE,
    VALID_GAME_SLUGS,
    VALID_MODES,
    compute_daily_seed,
    current_iso_week_id,
    generate_short_code,
    hash_token,
    now_utc_iso,
    sanitize_classroom_code,
    sanitize_nickname,
    sanitize_title,
    validate_score_plausibility,
)

router = APIRouter(prefix="/api/v1/games", tags=["Heiss-Lab Arcade Games"])

# Simple in-memory IP rate buckets (anchored to request.client.host)
_write_buckets: dict[str, list[float]] = {}
_boss_hit_buckets: dict[str, list[float]] = {}
RATE_WINDOW_SEC = 60
RATE_MAX_WRITES = 45
BOSS_HIT_MAX_PER_MIN = 10
MAX_GHOST_JSON_BYTES = 8_192
MAX_CHALLENGE_PAYLOAD_BYTES = 32_768
CHALLENGE_TTL_DAYS = 90
WORLD_BOSS_TOTAL_VOXELS = 3_000
WORLD_BOSS_BYTE_LEN = (WORLD_BOSS_TOTAL_VOXELS + 7) // 8


def _client_ip(request: Optional[Request]) -> str:
    if request and request.client and request.client.host:
        return request.client.host
    return "local"


def _enforce_rate_limit(request: Optional[Request]) -> None:
    now = time.time()
    ip = _client_ip(request)
    cutoff = now - RATE_WINDOW_SEC
    ts = [t for t in _write_buckets.get(ip, []) if t > cutoff]
    if len(ts) >= RATE_MAX_WRITES:
        _write_buckets[ip] = ts
        raise HTTPException(status_code=429, detail="Muitas requisições em sequência. Aguarde um instante.")
    ts.append(now)
    _write_buckets[ip] = ts
    # Opportunistic cleanup to keep RAM bounded
    if len(_write_buckets) > 2000:
        stale = [k for k, v in _write_buckets.items() if not v or v[-1] <= cutoff]
        for k in stale:
            del _write_buckets[k]


def _validate_slug(slug: str) -> str:
    clean = (slug or "").strip().lower()
    if clean not in VALID_GAME_SLUGS:
        raise HTTPException(status_code=404, detail=f"Jogo desconhecido: '{slug}'.")
    return clean


def _resolve_or_create_player(
    conn,
    token: Optional[str],
    nickname: Optional[str] = None,
    classroom_code: Optional[str] = None,
    avatar_sigil: Optional[str] = None,
) -> tuple[dict[str, Any], Optional[str]]:
    """
    Resolves player by X-Arcade-Token or issues a brand-new anonymous passport.
    Returns `(player_row, newly_issued_raw_token_or_None)`.
    """
    cur = conn.cursor()
    now = now_utc_iso()

    if token and token.strip():
        th = hash_token(token.strip())
        cur.execute("SELECT * FROM arcade_players WHERE token_hash = ?", (th,))
        existing = cur.fetchone()
        if existing:
            return (existing, None)

    raw_token = secrets.token_urlsafe(32)
    pid = str(uuid.uuid4())
    safe_nick = sanitize_nickname(nickname)
    safe_class = sanitize_classroom_code(classroom_code)
    sigil = (avatar_sigil or "archer").strip()[:24] or "archer"

    cur.execute(
        """
        INSERT INTO arcade_players (
            player_id, token_hash, nickname, avatar_sigil, classroom_code,
            total_math_solved, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 0, ?, ?)
        """,
        (pid, hash_token(raw_token), safe_nick, sigil, safe_class, now, now),
    )
    conn.commit()
    return (
        {
            "player_id": pid,
            "nickname": safe_nick,
            "avatar_sigil": sigil,
            "classroom_code": safe_class,
            "total_math_solved": 0,
        },
        raw_token,
    )


# ── Pydantic Models ──────────────────────────────────────────────────────────

class PassportRequest(BaseModel):
    nickname: Optional[str] = Field(default=None, max_length=32)
    classroom_code: Optional[str] = Field(default=None, max_length=24)
    avatar_sigil: Optional[str] = Field(default="archer", max_length=24)


class RunStartRequest(BaseModel):
    mode: str = Field(default="classic", max_length=24)
    seed: Optional[str] = Field(default=None, max_length=64)


class ScoreSubmitRequest(BaseModel):
    run_id: Optional[str] = Field(default=None, max_length=64)
    mode: str = Field(default="classic", max_length=24)
    seed: str = Field(default="free", max_length=64)
    score: int = Field(..., ge=0)
    wave_or_floor: int = Field(default=1, ge=1, le=500)
    math_correct: int = Field(default=0, ge=0)
    math_total: int = Field(default=0, ge=0)
    best_streak: int = Field(default=0, ge=0)
    duration_ms: int = Field(default=0, ge=0)
    nickname: Optional[str] = Field(default=None, max_length=32)
    classroom_code: Optional[str] = Field(default=None, max_length=24)
    meta: dict[str, Any] = Field(default_factory=dict)
    ghost_timeline: Optional[list[Any]] = Field(default=None)


class CreateChallengeRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=48)
    payload: dict[str, Any]
    par_score: int = Field(default=0, ge=0)
    par_duration_ms: int = Field(default=0, ge=0)
    nickname: Optional[str] = Field(default=None, max_length=32)


class WorldBossHitRequest(BaseModel):
    destroyed_indices: list[int] = Field(..., min_length=1, max_length=40)
    math_kills: int = Field(default=1, ge=0, le=40)


# ── Endpoints ────────────────────────────────────────────────────────────────

@router.get("/health")
async def games_health():
    backend = init_games_db()
    return {
        "module": "heiss-lab-games-arcade",
        "status": "online",
        "db_backend": backend,
        "games": sorted(VALID_GAME_SLUGS),
    }


@router.post("/passport")
async def upsert_passport(
    body: PassportRequest,
    request: Request,
    x_arcade_token: Optional[str] = Header(default=None, alias="X-Arcade-Token"),
):
    _enforce_rate_limit(request)
    init_games_db()

    try:
        safe_nick = sanitize_nickname(body.nickname) if body.nickname is not None else None
        safe_class = sanitize_classroom_code(body.classroom_code) if body.classroom_code is not None else None
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    with get_games_connection() as conn:
        player, new_token = _resolve_or_create_player(
            conn,
            x_arcade_token,
            nickname=safe_nick,
            classroom_code=safe_class,
            avatar_sigil=body.avatar_sigil,
        )
        if new_token is None:
            # Update existing passport profile
            next_nick = safe_nick or player["nickname"]
            next_class = safe_class if body.classroom_code is not None else player.get("classroom_code")
            next_sigil = (body.avatar_sigil or player.get("avatar_sigil") or "archer").strip()[:24]
            now = now_utc_iso()
            cur = conn.cursor()
            cur.execute(
                """
                UPDATE arcade_players
                SET nickname = ?, classroom_code = ?, avatar_sigil = ?, updated_at = ?
                WHERE player_id = ?
                """,
                (next_nick, next_class, next_sigil, now, player["player_id"]),
            )
            conn.commit()
            player["nickname"] = next_nick
            player["classroom_code"] = next_class
            player["avatar_sigil"] = next_sigil

        return {
            "player_id": player["player_id"],
            "nickname": player["nickname"],
            "classroom_code": player.get("classroom_code"),
            "avatar_sigil": player.get("avatar_sigil", "archer"),
            "total_math_solved": player.get("total_math_solved", 0),
            "player_token": new_token or x_arcade_token,
        }


@router.get("/{slug}/daily-seed")
async def get_daily_seed(
    slug: str,
    classroom_code: Optional[str] = Query(default=None, max_length=24),
):
    game_slug = _validate_slug(slug)
    init_games_db()
    seed, day = compute_daily_seed(game_slug)

    safe_class = None
    if classroom_code:
        try:
            safe_class = sanitize_classroom_code(classroom_code)
        except ValueError:
            safe_class = None

    with get_games_connection() as conn:
        cur = conn.cursor()
        cur.execute(
            """
            SELECT ghost_id, player_id, nickname, final_score, timeline_json, created_at
            FROM arcade_ghosts
            WHERE game_slug = ? AND seed = ?
            ORDER BY final_score DESC
            LIMIT 3
            """,
            (game_slug, seed),
        )
        ghost_rows = cur.fetchall()

        cur.execute(
            """
            SELECT COUNT(*) AS cnt, MAX(score) AS top_score
            FROM arcade_scores
            WHERE game_slug = ? AND mode = 'daily' AND seed = ?
            """,
            (game_slug, seed),
        )
        stats = cur.fetchone() or {"cnt": 0, "top_score": 0}

        classroom_ghosts = []
        if safe_class:
            cur.execute(
                """
                SELECT g.ghost_id, g.player_id, g.nickname, g.final_score, g.timeline_json, g.created_at
                FROM arcade_ghosts g
                JOIN arcade_scores s ON s.id = g.score_id
                WHERE g.game_slug = ? AND g.seed = ? AND s.classroom_code = ?
                ORDER BY g.final_score DESC
                LIMIT 2
                """,
                (game_slug, seed, safe_class),
            )
            classroom_ghosts = cur.fetchall()

    def _hydrate_ghost(row: dict[str, Any]) -> dict[str, Any]:
        try:
            tl = json.loads(row["timeline_json"])
        except Exception:
            tl = []
        return {
            "ghost_id": row["ghost_id"],
            "nickname": row["nickname"],
            "final_score": row["final_score"],
            "timeline": tl,
        }

    return {
        "game_slug": game_slug,
        "date_brt": day,
        "seed": seed,
        "daily_runs_count": int(stats.get("cnt") or 0),
        "daily_top_score": int(stats.get("top_score") or 0),
        "ghosts": [_hydrate_ghost(r) for r in ghost_rows],
        "classroom_ghosts": [_hydrate_ghost(r) for r in classroom_ghosts],
    }


@router.post("/{slug}/runs/start")
async def start_run(
    slug: str,
    body: RunStartRequest,
    request: Request,
    x_arcade_token: Optional[str] = Header(default=None, alias="X-Arcade-Token"),
):
    _enforce_rate_limit(request)
    game_slug = _validate_slug(slug)
    mode = (body.mode or "classic").strip().lower()
    if mode not in VALID_MODES:
        raise HTTPException(status_code=400, detail=f"Modo inválido: '{mode}'.")

    init_games_db()
    if mode == "daily":
        seed, _ = compute_daily_seed(game_slug)
    else:
        raw_seed = (body.seed or f"run-{secrets.token_hex(6)}").strip()
        if not SEED_RE.match(raw_seed):
            raise HTTPException(status_code=400, detail="Formato de seed inválido.")
        seed = raw_seed

    run_id = f"run_{secrets.token_urlsafe(12)}"
    issued_at_ms = int(time.time() * 1000)

    with get_games_connection() as conn:
        player, new_token = _resolve_or_create_player(conn, x_arcade_token)
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO arcade_run_sessions (
                run_id, player_id, game_slug, mode, seed, issued_at_ms, consumed
            ) VALUES (?, ?, ?, ?, ?, ?, 0)
            """,
            (run_id, player["player_id"], game_slug, mode, seed, issued_at_ms),
        )
        conn.commit()

    return {
        "run_id": run_id,
        "game_slug": game_slug,
        "mode": mode,
        "seed": seed,
        "issued_at_ms": issued_at_ms,
        "player_token": new_token or x_arcade_token,
    }


@router.post("/{slug}/scores")
async def submit_score(
    slug: str,
    body: ScoreSubmitRequest,
    request: Request,
    x_arcade_token: Optional[str] = Header(default=None, alias="X-Arcade-Token"),
):
    _enforce_rate_limit(request)
    game_slug = _validate_slug(slug)
    mode = (body.mode or "classic").strip().lower()
    if mode not in VALID_MODES:
        raise HTTPException(status_code=400, detail=f"Modo inválido: '{mode}'.")

    init_games_db()
    try:
        safe_nick = sanitize_nickname(body.nickname) if body.nickname else None
        safe_class = sanitize_classroom_code(body.classroom_code) if body.classroom_code else None
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    now_ms = int(time.time() * 1000)
    now_iso = now_utc_iso()

    with get_games_connection() as conn:
        player, new_token = _resolve_or_create_player(
            conn, x_arcade_token, nickname=safe_nick, classroom_code=safe_class
        )
        cur = conn.cursor()

        run_id = (body.run_id or "").strip()
        elapsed_ms = body.duration_ms
        seed = body.seed

        if run_id:
            cur.execute("SELECT * FROM arcade_run_sessions WHERE run_id = ?", (run_id,))
            session = cur.fetchone()
            if not session:
                raise HTTPException(status_code=404, detail="Sessão de partida (run_id) não encontrada.")
            if session["player_id"] != player["player_id"]:
                raise HTTPException(status_code=403, detail="Sessão de partida pertence a outro jogador.")
            if int(session["consumed"]) != 0:
                raise HTTPException(status_code=409, detail="Esta partida já foi registrada no placar.")
            if session["game_slug"] != game_slug:
                raise HTTPException(status_code=400, detail="run_id pertence a outro jogo.")
            elapsed_ms = max(0, now_ms - int(session["issued_at_ms"]))
            seed = session["seed"]
            mode = session["mode"]
        else:
            # SEC-07: Official daily leaderboards require a server-issued run_id
            if mode == "daily":
                raise HTTPException(
                    status_code=400,
                    detail="Modo diário exige run_id emitido pelo servidor (/runs/start).",
                )
            # Offline-sync fallback: generate synthetic unique run_id bound by stricter cap
            if mode != "pvp" and body.score > 250_000:
                raise HTTPException(
                    status_code=422,
                    detail="Pontuações elevadas exigem sessão verificada pelo servidor (run_id).",
                )
            run_id = f"sync_{secrets.token_urlsafe(12)}"
            elapsed_ms = max(body.duration_ms, 2500)

        ok, reason = validate_score_plausibility(
            game_slug=game_slug,
            score=body.score,
            wave_or_floor=body.wave_or_floor,
            math_correct=body.math_correct,
            math_total=body.math_total,
            best_streak=body.best_streak,
            duration_ms=body.duration_ms,
            elapsed_since_issue_ms=elapsed_ms,
        )
        if not ok:
            raise HTTPException(status_code=422, detail=reason)

        final_nick = safe_nick or player["nickname"]
        final_class = safe_class if safe_class is not None else player.get("classroom_code")
        meta_str = json.dumps(body.meta or {}, separators=(",", ":"))
        if len(meta_str.encode("utf-8")) > 4096:
            raise HTTPException(status_code=413, detail="Metadados da partida excedem 4 KB.")

        if body.run_id:
            cur.execute("UPDATE arcade_run_sessions SET consumed = 1 WHERE run_id = ?", (run_id,))

        cur.execute(
            """
            INSERT INTO arcade_scores (
                run_id, player_id, nickname, classroom_code, game_slug, mode, seed,
                score, wave_or_floor, math_correct, math_total, best_streak,
                duration_ms, meta_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                run_id,
                player["player_id"],
                final_nick,
                final_class,
                game_slug,
                mode,
                seed,
                body.score,
                body.wave_or_floor,
                body.math_correct,
                body.math_total,
                body.best_streak,
                body.duration_ms,
                meta_str,
                now_iso,
            ),
        )
        score_id = cur.lastrowid or 0

        # Update player aggregate math mastery & nickname
        cur.execute(
            """
            UPDATE arcade_players
            SET nickname = ?, classroom_code = ?, total_math_solved = total_math_solved + ?, updated_at = ?
            WHERE player_id = ?
            """,
            (final_nick, final_class, body.math_correct, now_iso, player["player_id"]),
        )

        # Optionally save Chrono-Ghost replay (<= 8 KB)
        ghost_saved = False
        if body.ghost_timeline:
            tl_str = json.dumps(body.ghost_timeline, separators=(",", ":"))
            if len(tl_str.encode("utf-8")) <= MAX_GHOST_JSON_BYTES:
                ghost_id = f"gh_{secrets.token_urlsafe(9)}"
                cur.execute(
                    """
                    INSERT INTO arcade_ghosts (
                        ghost_id, score_id, game_slug, seed, player_id, nickname,
                        final_score, timeline_json, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        ghost_id,
                        score_id,
                        game_slug,
                        seed,
                        player["player_id"],
                        final_nick,
                        body.score,
                        tl_str,
                        now_iso,
                    ),
                )
                ghost_saved = True

        # Compute rank within this board
        cur.execute(
            """
            SELECT COUNT(*) AS higher
            FROM arcade_scores
            WHERE game_slug = ? AND mode = ? AND (mode != 'daily' OR seed = ?)
              AND (score > ? OR (score = ? AND duration_ms < ?))
            """,
            (game_slug, mode, seed, body.score, body.score, body.duration_ms),
        )
        rank_row = cur.fetchone() or {"higher": 0}
        rank = int(rank_row["higher"]) + 1
        conn.commit()

    return {
        "status": "saved",
        "score_id": score_id,
        "rank": rank,
        "ghost_saved": ghost_saved,
        "seed": seed,
        "mode": mode,
        "player_token": new_token or x_arcade_token,
    }


@router.get("/{slug}/leaderboard")
async def get_leaderboard(
    slug: str,
    mode: str = Query(default="classic", max_length=24),
    seed: Optional[str] = Query(default=None, max_length=64),
    classroom_code: Optional[str] = Query(default=None, max_length=24),
    limit: int = Query(default=25, ge=1, le=50),
):
    game_slug = _validate_slug(slug)
    clean_mode = (mode or "classic").strip().lower()
    if clean_mode not in VALID_MODES and clean_mode != "all":
        raise HTTPException(status_code=400, detail=f"Modo inválido: '{mode}'.")

    init_games_db()
    safe_class = None
    if classroom_code:
        try:
            safe_class = sanitize_classroom_code(classroom_code)
        except ValueError:
            raise HTTPException(status_code=400, detail="Código de turma inválido.")

    target_seed = seed
    if clean_mode == "daily" and not target_seed:
        target_seed, _ = compute_daily_seed(game_slug)

    where_clauses = ["game_slug = ?"]
    params: list[Any] = [game_slug]
    if clean_mode != "all":
        where_clauses.append("mode = ?")
        params.append(clean_mode)
    if target_seed:
        where_clauses.append("seed = ?")
        params.append(target_seed)
    if safe_class:
        where_clauses.append("classroom_code = ?")
        params.append(safe_class)

    params.append(limit)
    sql = f"""
        SELECT id, nickname, classroom_code, mode, seed, score, wave_or_floor,
               math_correct, math_total, best_streak, duration_ms, meta_json, created_at
        FROM arcade_scores
        WHERE {' AND '.join(where_clauses)}
        ORDER BY score DESC, duration_ms ASC, id ASC
        LIMIT ?
    """
    with get_games_connection() as conn:
        cur = conn.cursor()
        cur.execute(sql, params)
        rows = cur.fetchall()

    entries = []
    for idx, r in enumerate(rows, start=1):
        try:
            meta = json.loads(r.get("meta_json") or "{}")
        except Exception:
            meta = {}
        entries.append({
            "rank": idx,
            "id": r["id"],
            "nickname": r["nickname"],
            "classroom_code": r.get("classroom_code"),
            "mode": r["mode"],
            "seed": r["seed"],
            "score": r["score"],
            "wave_or_floor": r["wave_or_floor"],
            "math_correct": r["math_correct"],
            "math_total": r["math_total"],
            "best_streak": r["best_streak"],
            "duration_ms": r["duration_ms"],
            "meta": meta,
            "created_at": r["created_at"],
        })

    return {
        "game_slug": game_slug,
        "mode": clean_mode,
        "seed": target_seed,
        "classroom_code": safe_class,
        "entries": entries,
    }


@router.post("/{slug}/challenges")
async def create_shared_challenge(
    slug: str,
    body: CreateChallengeRequest,
    request: Request,
    x_arcade_token: Optional[str] = Header(default=None, alias="X-Arcade-Token"),
):
    _enforce_rate_limit(request)
    game_slug = _validate_slug(slug)
    init_games_db()

    try:
        safe_title = sanitize_title(body.title)
        safe_nick = sanitize_nickname(body.nickname) if body.nickname else None
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    payload_str = json.dumps(body.payload, separators=(",", ":"))
    if len(payload_str.encode("utf-8")) > MAX_CHALLENGE_PAYLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Payload do desafio excede 32 KB.")

    from datetime import datetime, timedelta, timezone
    now_iso = now_utc_iso()
    expires_iso = (datetime.now(timezone.utc) + timedelta(days=CHALLENGE_TTL_DAYS)).isoformat()
    with get_games_connection() as conn:
        player, new_token = _resolve_or_create_player(conn, x_arcade_token, nickname=safe_nick)
        cur = conn.cursor()
        # Opportunistic cleanup of expired shared challenges
        cur.execute(
            "DELETE FROM arcade_shared_challenges WHERE expires_at IS NOT NULL AND expires_at < ?",
            (now_iso,),
        )

        short_code = ""
        for _ in range(10):
            candidate = generate_short_code(6)
            cur.execute("SELECT short_code FROM arcade_shared_challenges WHERE short_code = ?", (candidate,))
            if not cur.fetchone():
                short_code = candidate
                break
        if not short_code:
            raise HTTPException(status_code=503, detail="Não foi possível alocar código único.")

        cur.execute(
            """
            INSERT INTO arcade_shared_challenges (
                short_code, game_slug, author_id, author_nickname, title,
                payload_json, par_score, par_duration_ms, plays_count, clears_count, created_at, expires_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
            """,
            (
                short_code,
                game_slug,
                player["player_id"],
                safe_nick or player["nickname"],
                safe_title,
                payload_str,
                body.par_score,
                body.par_duration_ms,
                now_iso,
                expires_iso,
            ),
        )
        conn.commit()

    return {
        "short_code": short_code,
        "game_slug": game_slug,
        "title": safe_title,
        "author_nickname": safe_nick or player["nickname"],
        "share_url": f"/jogos/{game_slug}?raid={short_code}",
        "player_token": new_token or x_arcade_token,
    }


@router.get("/{slug}/challenges/{short_code}")
async def get_shared_challenge(slug: str, short_code: str):
    game_slug = _validate_slug(slug)
    clean_code = (short_code or "").strip().upper()
    if not clean_code or len(clean_code) > 12:
        raise HTTPException(status_code=400, detail="Código de desafio inválido.")

    init_games_db()
    with get_games_connection() as conn:
        cur = conn.cursor()
        cur.execute(
            """
            SELECT short_code, game_slug, author_nickname, title, payload_json,
                   par_score, par_duration_ms, plays_count, clears_count, created_at
            FROM arcade_shared_challenges
            WHERE short_code = ? AND game_slug = ?
            """,
            (clean_code, game_slug),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Desafio não encontrado.")

        cur.execute(
            "UPDATE arcade_shared_challenges SET plays_count = plays_count + 1 WHERE short_code = ?",
            (clean_code,),
        )
        conn.commit()

    return {
        "short_code": row["short_code"],
        "game_slug": row["game_slug"],
        "author_nickname": row["author_nickname"],
        "title": row["title"],
        "payload": json.loads(row["payload_json"]),
        "par_score": row["par_score"],
        "par_duration_ms": row["par_duration_ms"],
        "plays_count": int(row["plays_count"]) + 1,
        "clears_count": int(row["clears_count"]),
        "created_at": row["created_at"],
    }


def _ensure_weekly_world_boss(conn, game_slug: str) -> dict[str, Any]:
    week_id = f"{game_slug}:{current_iso_week_id()}"
    cur = conn.cursor()
    cur.execute("SELECT * FROM arcade_world_boss WHERE boss_week_id = ?", (week_id,))
    row = cur.fetchone()
    if row:
        return row

    empty_mask = base64.b64encode(bytes(WORLD_BOSS_BYTE_LEN)).decode("ascii")
    now_iso = now_utc_iso()
    boss_name = "LEVIATÃ VOXEL 142857"
    cur.execute(
        """
        INSERT INTO arcade_world_boss (
            boss_week_id, game_slug, boss_name, total_voxels, remaining_voxels,
            voxel_bitset_b64, contributors_count, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?)
        """,
        (week_id, game_slug, boss_name, WORLD_BOSS_TOTAL_VOXELS, WORLD_BOSS_TOTAL_VOXELS, empty_mask, now_iso),
    )
    conn.commit()
    return {
        "boss_week_id": week_id,
        "game_slug": game_slug,
        "boss_name": boss_name,
        "total_voxels": WORLD_BOSS_TOTAL_VOXELS,
        "remaining_voxels": WORLD_BOSS_TOTAL_VOXELS,
        "voxel_bitset_b64": empty_mask,
        "contributors_count": 0,
        "updated_at": now_iso,
    }


@router.get("/{slug}/world-boss")
async def get_world_boss(slug: str):
    game_slug = _validate_slug(slug)
    init_games_db()
    with get_games_connection() as conn:
        return _ensure_weekly_world_boss(conn, game_slug)


@router.post("/{slug}/world-boss/hit")
async def hit_world_boss(
    slug: str,
    body: WorldBossHitRequest,
    request: Request,
    x_arcade_token: Optional[str] = Header(default=None, alias="X-Arcade-Token"),
):
    _enforce_rate_limit(request)
    # SEC-07: Stricter per-IP throttle for World Boss hits (prevents single-script wipe)
    now_t = time.time()
    ip = _client_ip(request)
    cutoff = now_t - RATE_WINDOW_SEC
    if len(_boss_hit_buckets) > 2000:
        for k in [k for k, v in _boss_hit_buckets.items() if not v or v[-1] <= cutoff]:
            _boss_hit_buckets.pop(k, None)
    bhits = [t for t in _boss_hit_buckets.get(ip, []) if t > cutoff]
    if len(bhits) >= BOSS_HIT_MAX_PER_MIN:
        _boss_hit_buckets[ip] = bhits
        raise HTTPException(status_code=429, detail="Muitos ataques ao World Boss em sequência. Aguarde um instante.")
    bhits.append(now_t)
    _boss_hit_buckets[ip] = bhits

    game_slug = _validate_slug(slug)
    init_games_db()

    with get_games_connection() as conn:
        if x_arcade_token:
            _resolve_or_create_player(conn, x_arcade_token)
        boss = _ensure_weekly_world_boss(conn, game_slug)
        raw_bytes = bytearray(base64.b64decode(boss["voxel_bitset_b64"]))
        if len(raw_bytes) < WORLD_BOSS_BYTE_LEN:
            raw_bytes.extend(bytes(WORLD_BOSS_BYTE_LEN - len(raw_bytes)))

        newly_destroyed = 0
        for idx in body.destroyed_indices:
            if 0 <= idx < WORLD_BOSS_TOTAL_VOXELS:
                byte_idx = idx // 8
                bit_mask = 1 << (idx % 8)
                if not (raw_bytes[byte_idx] & bit_mask):
                    raw_bytes[byte_idx] |= bit_mask
                    newly_destroyed += 1

        total_destroyed = sum(bin(b).count("1") for b in raw_bytes)
        remaining = max(0, WORLD_BOSS_TOTAL_VOXELS - total_destroyed)
        new_b64 = base64.b64encode(bytes(raw_bytes)).decode("ascii")
        now_iso = now_utc_iso()

        cur = conn.cursor()
        cur.execute(
            """
            UPDATE arcade_world_boss
            SET remaining_voxels = ?, voxel_bitset_b64 = ?,
                contributors_count = contributors_count + 1, updated_at = ?
            WHERE boss_week_id = ?
            """,
            (remaining, new_b64, now_iso, boss["boss_week_id"]),
        )
        conn.commit()

    return {
        "boss_week_id": boss["boss_week_id"],
        "newly_destroyed": newly_destroyed,
        "remaining_voxels": remaining,
        "total_voxels": WORLD_BOSS_TOTAL_VOXELS,
        "contributors_count": int(boss["contributors_count"]) + 1,
    }
