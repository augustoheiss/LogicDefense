"""
Heiss-Lab Arcade Platform — Isolated SQLite / Turso (libSQL) Persistence Layer
==============================================================================
Completely decoupled from `license_db.py` (Zero Blast Radius on licenses/CV Maker).
Supports two interchangeable adapters controlled by environment variables:
  - Local SQLite 3 (dev, worktrees, pytest, and Hostinger `games-stage`)
  - Turso libSQL HTTP v2 Pipeline (production on Hostinger VPS, zero C/Rust build deps)
"""

from __future__ import annotations

import logging
import os
import sqlite3
from typing import Any

import httpx

logger = logging.getLogger("heiss-arcade-db")


def _clean_env(name: str) -> str:
    return (os.getenv(name) or "").strip(' "\'\t\r\n')


def _get_turso_credentials() -> tuple[str, str]:
    """
    Strict DB isolation (SEC-02): games NEVER silently share the license/API-keys Turso DB.
    Turso is activated for games ONLY when dedicated `GAMES_TURSO_DATABASE_URL` and
    `GAMES_TURSO_AUTH_TOKEN` are explicitly configured; otherwise isolated local SQLite is used.
    """
    backend = _clean_env("GAMES_DB_BACKEND").lower()
    if backend == "sqlite":
        return ("", "")

    url = _clean_env("GAMES_TURSO_DATABASE_URL")
    token = _clean_env("GAMES_TURSO_AUTH_TOKEN")
    if url and token and backend in ("", "turso"):
        return (url, token)
    return ("", "")


def is_games_turso_configured() -> bool:
    url, token = _get_turso_credentials()
    return bool(url and token)


def _to_turso_pipeline_url(raw_url: str) -> str:
    clean = raw_url.strip(' "\'\t\r\n[').rstrip("/")
    if clean.startswith("libsql://"):
        clean = clean.replace("libsql://", "https://", 1)
    elif not clean.startswith("http"):
        clean = f"https://{clean}"
    return clean.rstrip("/") + "/v2/pipeline"


class GamesTursoCursor:
    """Minimal sqlite3-compatible cursor over Turso HTTP v2 pipeline."""

    def __init__(self, http_url: str, auth_token: str):
        self.http_url = http_url
        self.auth_token = auth_token
        self._rows: list[dict[str, Any]] = []
        self._rowcount: int = 0
        self._lastrowid: int | None = None

    def execute(self, sql: str, params: tuple[Any, ...] | list[Any] = ()):
        args = []
        for p in params:
            if p is None:
                args.append({"type": "null"})
            elif isinstance(p, bool):
                args.append({"type": "integer", "value": "1" if p else "0"})
            elif isinstance(p, int):
                args.append({"type": "integer", "value": str(p)})
            elif isinstance(p, float):
                args.append({"type": "float", "value": p})
            else:
                args.append({"type": "text", "value": str(p)})

        payload = {
            "requests": [
                {"type": "execute", "stmt": {"sql": sql, "args": args}},
                {"type": "close"},
            ]
        }
        headers = {
            "Authorization": f"Bearer {self.auth_token}",
            "Content-Type": "application/json",
        }
        with httpx.Client(timeout=10.0) as client:
            res = client.post(self.http_url, headers=headers, json=payload)
            if res.status_code not in (200, 201):
                logger.error("Turso games query failed (%s): %s", res.status_code, res.text[:300])
                raise RuntimeError(f"Turso games query failed ({res.status_code})")

            data = res.json()
            results = data.get("results", [])
            if not results:
                self._rows = []
                self._rowcount = 0
                return self

            first_res = results[0]
            if first_res.get("type") == "error":
                err_msg = first_res.get("error", {}).get("message", "Unknown Turso SQL error")
                raise RuntimeError(f"Turso SQL error: {err_msg}")

            exec_res = first_res.get("response", {}).get("result", {})
            cols = [c.get("name") for c in exec_res.get("cols", [])]
            raw_rows = exec_res.get("rows", [])
            self._rowcount = int(exec_res.get("affected_row_count", 0) or 0)
            raw_lrid = exec_res.get("last_insert_rowid")
            self._lastrowid = int(raw_lrid) if raw_lrid is not None else None

            mapped: list[dict[str, Any]] = []
            for row in raw_rows:
                item: dict[str, Any] = {}
                for idx, col_name in enumerate(cols):
                    cell = row[idx]
                    val = cell.get("value")
                    ctype = cell.get("type")
                    if ctype == "null" or val is None:
                        item[col_name] = None
                    elif ctype == "integer":
                        item[col_name] = int(val)
                    elif ctype == "float":
                        item[col_name] = float(val)
                    else:
                        item[col_name] = str(val)
                mapped.append(item)
            self._rows = mapped
            return self

    def fetchone(self) -> dict[str, Any] | None:
        return self._rows[0] if self._rows else None

    def fetchall(self) -> list[dict[str, Any]]:
        return self._rows

    @property
    def rowcount(self) -> int:
        return self._rowcount

    @property
    def lastrowid(self) -> int | None:
        return self._lastrowid


class GamesTursoConnection:
    def __init__(self, http_url: str, auth_token: str):
        self.http_url = http_url
        self.auth_token = auth_token

    def cursor(self) -> GamesTursoCursor:
        return GamesTursoCursor(self.http_url, self.auth_token)

    def commit(self) -> None:
        pass

    def close(self) -> None:
        pass

    def __enter__(self) -> "GamesTursoConnection":
        return self

    def __exit__(self, _exc_type, _exc_val, _exc_tb) -> None:
        self.close()


class GamesSQLiteCursor:
    """Normalizes sqlite3.Row outputs to plain dicts so callers behave identically to Turso."""

    def __init__(self, inner: sqlite3.Cursor):
        self._inner = inner

    def execute(self, sql: str, params: tuple[Any, ...] | list[Any] = ()):
        self._inner.execute(sql, params)
        return self

    def fetchone(self) -> dict[str, Any] | None:
        row = self._inner.fetchone()
        return dict(row) if row is not None else None

    def fetchall(self) -> list[dict[str, Any]]:
        return [dict(r) for r in self._inner.fetchall()]

    @property
    def rowcount(self) -> int:
        return self._inner.rowcount

    @property
    def lastrowid(self) -> int | None:
        return self._inner.lastrowid


class GamesSQLiteConnection:
    def __init__(self, db_path: str):
        parent = os.path.dirname(os.path.abspath(db_path))
        if parent and db_path != ":memory:":
            os.makedirs(parent, exist_ok=True)
        self._conn = sqlite3.connect(db_path, check_same_thread=False, timeout=10.0)
        self._conn.row_factory = sqlite3.Row
        if db_path != ":memory:":
            self._conn.execute("PRAGMA journal_mode=WAL;")
            self._conn.execute("PRAGMA synchronous=NORMAL;")

    def cursor(self) -> GamesSQLiteCursor:
        return GamesSQLiteCursor(self._conn.cursor())

    def commit(self) -> None:
        self._conn.commit()

    def close(self) -> None:
        self._conn.close()

    def __enter__(self) -> "GamesSQLiteConnection":
        return self

    def __exit__(self, exc_type, _exc_val, _exc_tb) -> None:
        if exc_type is None:
            self._conn.commit()
        else:
            self._conn.rollback()
        self.close()


def get_games_db_path() -> str:
    return _clean_env("GAMES_SQLITE_PATH") or os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "games_arcade.db",
    )


def get_games_connection():
    url, token = _get_turso_credentials()
    if url and token:
        return GamesTursoConnection(_to_turso_pipeline_url(url), token)
    return GamesSQLiteConnection(get_games_db_path())


SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS arcade_players (
        player_id TEXT PRIMARY KEY,
        token_hash TEXT UNIQUE NOT NULL,
        nickname TEXT NOT NULL DEFAULT 'Viajante',
        avatar_sigil TEXT NOT NULL DEFAULT 'archer',
        classroom_code TEXT,
        total_math_solved INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS arcade_run_sessions (
        run_id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL,
        game_slug TEXT NOT NULL,
        mode TEXT NOT NULL,
        seed TEXT NOT NULL,
        issued_at_ms INTEGER NOT NULL,
        consumed INTEGER NOT NULL DEFAULT 0
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS arcade_scores (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT UNIQUE NOT NULL,
        player_id TEXT NOT NULL,
        nickname TEXT NOT NULL,
        classroom_code TEXT,
        game_slug TEXT NOT NULL,
        mode TEXT NOT NULL,
        seed TEXT NOT NULL,
        score INTEGER NOT NULL,
        wave_or_floor INTEGER NOT NULL DEFAULT 1,
        math_correct INTEGER NOT NULL DEFAULT 0,
        math_total INTEGER NOT NULL DEFAULT 0,
        best_streak INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        meta_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
    )
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_arcade_scores_board
        ON arcade_scores(game_slug, mode, seed, score DESC, duration_ms ASC)
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_arcade_scores_classroom
        ON arcade_scores(game_slug, classroom_code, score DESC)
    """,
    """
    CREATE TABLE IF NOT EXISTS arcade_ghosts (
        ghost_id TEXT PRIMARY KEY,
        score_id INTEGER NOT NULL,
        game_slug TEXT NOT NULL,
        seed TEXT NOT NULL,
        player_id TEXT NOT NULL,
        nickname TEXT NOT NULL,
        final_score INTEGER NOT NULL,
        timeline_json TEXT NOT NULL,
        created_at TEXT NOT NULL
    )
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_arcade_ghosts_seed
        ON arcade_ghosts(game_slug, seed, final_score DESC)
    """,
    """
    CREATE TABLE IF NOT EXISTS arcade_shared_challenges (
        short_code TEXT PRIMARY KEY,
        game_slug TEXT NOT NULL,
        author_id TEXT NOT NULL,
        author_nickname TEXT NOT NULL,
        title TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        par_score INTEGER NOT NULL DEFAULT 0,
        par_duration_ms INTEGER NOT NULL DEFAULT 0,
        plays_count INTEGER NOT NULL DEFAULT 0,
        clears_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        expires_at TEXT
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS arcade_world_boss (
        boss_week_id TEXT PRIMARY KEY,
        game_slug TEXT NOT NULL,
        boss_name TEXT NOT NULL,
        total_voxels INTEGER NOT NULL,
        remaining_voxels INTEGER NOT NULL,
        voxel_bitset_b64 TEXT NOT NULL,
        contributors_count INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
    )
    """,
)


_initialized_key: str | None = None


def init_games_db(force: bool = False) -> str:
    """Idempotently initializes all arcade_* tables. Returns active backend name ('turso' | 'sqlite')."""
    global _initialized_key
    backend_key = f"turso:{_get_turso_credentials()[0]}" if is_games_turso_configured() else f"sqlite:{get_games_db_path()}"
    if not force and _initialized_key == backend_key:
        return "turso" if is_games_turso_configured() else "sqlite"

    with get_games_connection() as conn:
        cur = conn.cursor()
        for stmt in SCHEMA_STATEMENTS:
            cur.execute(stmt)
        conn.commit()
    _initialized_key = backend_key
    return "turso" if is_games_turso_configured() else "sqlite"
