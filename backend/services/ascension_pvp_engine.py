"""
Logic Ascension PvP — Server-Authoritative Real-Time Arena Engine ("Guerra da Ascensão")
=========================================================================================
Runs a lightweight `asyncio` simulation loop at 15 Hz per active room inside FastAPI:
  - Single shared 25×43 mirrored arena (Team Solar ☀️ [0] vs Team Obsidian 🔮 [1])
  - World NEVER pauses when any player touches a math rune, sacrifice altar, or Oracle event
  - All 4 difficulty tiers coexist on the same map (Walk & Solve T1/T2, Channeling T3/T4)
  - Contested Altar Races (multiple players receive the exact same question; fastest wins!)
  - Sacrifice Altars (×½ immediately -> ×3 if solved alive within 12s while marked!)
  - Neutral monsters + Shielded Guardians + Summonable Allied Void Guardian Boss
  - Anti-Snowball Golden Super Arrows, Bounty Crowns 👑, and smart fill-in Bots (`PvPBotBrain`)
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
import hashlib
import hmac
import json
import math
import random
import secrets
import time
from typing import Any, Callable, Coroutine, Optional

from services.ascension_pvp_map import (
    ALTAR_SPECS,
    BUFF_SPECS,
    CORE_POSITIONS,
    MONSTER_CAMP_SPECS,
    PVP_GRID_COLS,
    PVP_GRID_ROWS,
    SPAWN_POINTS,
    STATIC_PVP_GRID,
    TILE_WALL,
    is_in_team_base,
    is_walkable_point,
    serialize_static_map,
)
from services.ascension_pvp_math import RoomMathDeck, ServerQuestion

# ── Simulation & Balance Constants ────────────────────────────────────────────
TICK_HZ = 15.0
TICK_DT = 1.0 / TICK_HZ
DEFAULT_MATCH_DURATION_SEC = 240.0
MAX_ROOM_UPTIME_SEC = 420.0
EMPTY_ROOM_REAP_SEC = 20.0
POST_MATCH_REAP_SEC = 90.0

HERO_SPEED = 5.6
DASH_SPEED = 14.5
DASH_DURATION = 0.18
DASH_COOLDOWN = 0.85
HERO_RADIUS = 0.24
MONSTER_RADIUS = 0.34

MAX_QUIVER = 12
QUIVER_REGEN_SEC = 1.15
SHOT_COOLDOWN_NORMAL = 0.16
SHOT_COOLDOWN_GOLDEN = 0.11
ARROW_SPEED_NORMAL = 15.5
ARROW_SPEED_GOLDEN = 21.5
ARROW_TTL = 1.05
NOVA_RADIUS = 5.2

CORE_MAX_HP = 1200
RESPAWN_DELAY_SEC = 5.0
SPAWN_SHIELD_SEC = 2.0
MIN_HUMAN_ANSWER_SEC = 0.45
WRONG_ALTAR_LOCKOUT_SEC = 4.0
CURSE_DURATION_SEC = 8.0
SACRIFICE_WINDOW_SEC = 12.0
ALTAR_TOUCH_RADIUS = 1.55
CHANNEL_ANCHOR_MAX_DRIFT = 2.15
BUFF_PICKUP_RADIUS = 0.85
ORACLE_SHIELD_STRIP_SEC = 30.0
FINAL_ASCENSION_SEC = 60.0
LOADING_BARRIER_TIMEOUT_SEC = 20.0
LOADING_GO_COUNTDOWN_SEC = 2.4
LOADING_BROADCAST_INTERVAL_SEC = 0.25
QUICKPLAY_AUTOSTART_SEC = 8.0
QUICKPLAY_MIN_REM_SEC = 45.0
QUICKPLAY_MIN_CORE_HP = 200
DROPIN_SPAWN_SHIELD_SEC = 2.5
DISCONNECTED_GRACE_SEC = 15.0

PRESET_TEAM_SIZE: dict[str, int] = {
    "3v3": 3,
    "5v5": 5,
    "classroom_15v15": 15,
}

BOT_NAMES_SOLAR = (
    "Helios", "Aurelia", "Solari", "Lumen", "Apolo",
    "Vega", "Orfeu", "Clarim", "Raio", "Prisma",
    "Alvor", "Faisca", "Zefiro", "Aurora", "Cintila",
)
BOT_NAMES_OBSIDIAN = (
    "Nyx", "Umbra", "Vesper", "Kael", "Sombra",
    "Erebo", "Lira", "Draco", "Corvo", "Vortex",
    "Noctis", "Ruin", "Basalto", "Ametista", "Eclipse",
)

SendFn = Callable[[str], Coroutine[Any, Any, None]]


@dataclass
class PvPPlayer:
    peer_id: str
    nickname: str
    team: int  # 0 = Solar, 1 = Obsidian
    is_bot: bool = False
    connected: bool = True
    disconnected_at: float = 0.0
    row: float = 12.0
    col: float = 2.0
    aim_row: float = 12.0
    aim_col: float = 21.0
    power: int = 10
    peak_recent_power: int = 10
    quiver: int = MAX_QUIVER
    quiver_accum: float = 0.0
    nova_charges: int = 0
    alive: bool = True
    respawn_at: float = 0.0
    # Input state
    move_r: float = 0.0
    move_c: float = 0.0
    firing: bool = False
    last_input_seq: int = 0
    # Status timers (monotonic timestamps)
    dash_until: float = 0.0
    dash_cd_until: float = 0.0
    dash_dir_r: float = 0.0
    dash_dir_c: float = 1.0
    last_shot_at: float = 0.0
    aura_until: float = 0.0
    speed_until: float = 0.0
    invuln_until: float = 0.0
    curse_until: float = 0.0
    stun_until: float = 0.0
    # Live Math Channeling state
    channel_altar_id: Optional[str] = None
    channel_qid: Optional[str] = None
    channel_tier: int = 0
    channel_opened_at: float = 0.0
    channel_heavy_hits: int = 0
    sacrifice_until: float = 0.0
    altar_lockouts: dict[str, float] = field(default_factory=dict)
    # Damage attribution for assists
    recent_attackers: dict[str, float] = field(default_factory=dict)
    # Stats
    kills: int = 0
    deaths: int = 0
    assists: int = 0
    math_correct: int = 0
    math_total: int = 0
    core_damage: int = 0
    recap: list[dict[str, Any]] = field(default_factory=list)
    # Bot AI memory
    bot_target_r: float = 12.0
    bot_target_c: float = 21.0
    bot_think_at: float = 0.0
    bot_solve_at: float = 0.0
    bot_will_correct: bool = True
    # Input rate limiting & session ownership (SEC-04)
    msg_window_start: float = 0.0
    msg_window_count: int = 0
    session_secret: str = ""

    def is_channeling(self) -> bool:
        return self.channel_altar_id is not None and self.channel_qid is not None

    def clear_channel(self) -> None:
        self.channel_altar_id = None
        self.channel_qid = None
        self.channel_tier = 0
        self.channel_opened_at = 0.0
        self.channel_heavy_hits = 0


@dataclass
class PvPAltar:
    id: str
    row: int
    col: int
    tier: int
    kind: str  # 'rune' | 'sacrifice' | 'oracle'
    respawn_sec: float
    ready_at: float = 0.0
    active_question: Optional[ServerQuestion] = None
    contestants: set[str] = field(default_factory=set)
    opened_at: float = 0.0


@dataclass
class PvPBuff:
    id: str
    row: int
    col: int
    multiplier: float
    label: str
    respawn_sec: float
    ready_at: float = 0.0


@dataclass
class PvPMonster:
    id: str
    camp_id: str
    row: float
    col: float
    vx: float
    vz: float
    level: int
    hp: int
    max_hp: int
    shielded: bool
    is_boss: bool
    team: int  # -1 = neutral, 0 = Solar ally Boss, 1 = Obsidian ally Boss
    r_min: int
    r_max: int
    c_min: int
    c_max: int
    respawn_sec: float
    alive: bool = True
    respawn_at: float = 0.0
    shoot_cd: float = 1.5
    wander_cd: float = 0.8


@dataclass
class PvPProjectile:
    id: int
    owner_id: str
    team: int
    row: float
    col: float
    vr: float
    vc: float
    is_golden: bool
    pierce_left: int
    hit_ids: set[str]
    ttl: float
    attacker_power: int


@dataclass
class PvPEnemyOrb:
    id: int
    team: int  # -1 = neutral monster, 0/1 = allied boss
    row: float
    col: float
    vr: float
    vc: float
    damage: int
    ttl: float


class PvPRoomInstance:
    """Authoritative server room orchestrating a live single-screen PvP match."""

    def __init__(
        self,
        *,
        room_id: str,
        short_code: str,
        host_token: str,
        host_nickname: str,
        preset: str = "5v5",
        fill_bots: bool = True,
        is_private: bool = False,
        is_quickplay: bool = False,
        duration_sec: float = DEFAULT_MATCH_DURATION_SEC,
        seed: Optional[str] = None,
        creator_ip: str = "local",
        on_reap: Optional[Callable[[str], None]] = None,
    ):
        self.room_id = room_id
        self.short_code = short_code
        self.host_token = host_token
        self.host_token_hash = hashlib.sha256(host_token.encode("utf-8")).hexdigest() if host_token else ""
        self.host_claimed_with_token = False
        self.creator_ip = creator_ip
        self.host_nickname = host_nickname
        self.preset = preset if preset in PRESET_TEAM_SIZE else "5v5"
        self.team_size = PRESET_TEAM_SIZE[self.preset]
        self.fill_bots = bool(fill_bots)
        self.is_private = bool(is_private)
        self.is_quickplay = bool(is_quickplay)
        self.duration_sec = max(60.0, min(360.0, float(duration_sec)))
        self.seed = seed or f"pvp-{secrets.token_hex(4)}"
        self._on_reap = on_reap

        self.grid = STATIC_PVP_GRID
        self.rng = random.Random(self.seed)
        self.math_deck = RoomMathDeck(seed=self.seed)

        self.state: str = "lobby"  # 'lobby' | 'loading' | 'playing' | 'ended'
        self.created_at: float = time.monotonic()
        self.last_human_seen_at: float = self.created_at
        self.auto_start_at: float = 0.0
        self.auto_start_sec: float = QUICKPLAY_AUTOSTART_SEC
        self.lobby_last_broadcast_at: float = 0.0
        self.loading_started_at: float = 0.0
        self.loading_countdown_until: float = 0.0
        self.loading_countdown_sec: float = LOADING_GO_COUNTDOWN_SEC
        self.loading_last_broadcast_at: float = 0.0
        self.loaded_peers: set[str] = set()
        self.match_started_at: float = 0.0
        self.match_ended_at: float = 0.0
        self.tick_num: int = 0
        self.host_peer_id: Optional[str] = None

        self.players: dict[str, PvPPlayer] = {}
        self.peer_secrets: dict[str, str] = {}
        self.sockets: dict[str, SendFn] = {}
        self.altars: dict[str, PvPAltar] = {}
        self.buffs: dict[str, PvPBuff] = {}
        self.monsters: dict[str, PvPMonster] = {}
        self.projectiles: list[PvPProjectile] = []
        self.enemy_orbs: list[PvPEnemyOrb] = []
        self.pending_fx: list[list[Any]] = []
        self.pending_events: list[tuple[Optional[str], dict[str, Any]]] = []

        self.cores_hp: list[int] = [CORE_MAX_HP, CORE_MAX_HP]
        self.core_shield_stripped_until: list[float] = [0.0, 0.0]
        self.oracle_warned_for_ready_at: float = -1.0
        self.winner_team: Optional[int] = None
        self.win_reason: str = ""

        self._proj_seq = 1
        self._bot_seq = 1
        self._loop_task: Optional[asyncio.Task[Any]] = None
        self._closed = False

    # ── Metadata & Lobby ──────────────────────────────────────────────────────

    def human_count(self) -> int:
        return sum(1 for p in self.players.values() if not p.is_bot and p.connected)

    def bot_count(self) -> int:
        return sum(1 for p in self.players.values() if p.is_bot)

    def max_players(self) -> int:
        return self.team_size * 2

    def remaining_sec(self, now: Optional[float] = None) -> float:
        now = time.monotonic() if now is None else now
        if self.state == "playing":
            return max(0.0, self.duration_sec - (now - self.match_started_at))
        if self.state in ("lobby", "loading"):
            return self.duration_sec
        return 0.0

    def can_accept_quickplay(
        self,
        *,
        fill_bots: bool,
        now: Optional[float] = None,
    ) -> tuple[bool, tuple[int, int, float]]:
        """
        Determines whether this room is eligible for random Quick Play matchmaking and returns
        a priority tuple (higher = better):
          - Tier 2: Public lobby/loading with human slots -> groups real players together!
          - Tier 1: Live public match with free slot or replaceable bot, >= 45s remaining, cores > 200 HP!
        """
        now = time.monotonic() if now is None else now
        if self._closed or self.is_private:
            return (False, (0, 0, 0.0))
        if self.preset == "classroom_15v15":
            return (False, (0, 0, 0.0))
        if self.fill_bots != fill_bots:
            return (False, (0, 0, 0.0))
        humans = self.human_count()
        if humans >= self.max_players():
            return (False, (0, 0, 0.0))

        if self.state in ("lobby", "loading"):
            return (True, (2, humans, self.duration_sec))

        if self.state == "playing":
            rem = self.remaining_sec(now)
            if rem < QUICKPLAY_MIN_REM_SEC:
                return (False, (0, 0, 0.0))
            if self.cores_hp[0] < QUICKPLAY_MIN_CORE_HP or self.cores_hp[1] < QUICKPLAY_MIN_CORE_HP:
                return (False, (0, 0, 0.0))
            return (True, (1, humans, rem))

        return (False, (0, 0, 0.0))

    def _maybe_arm_quickplay_autostart(self, now: float) -> None:
        if self.state != "lobby" or not self.is_quickplay or self.auto_start_at > 0.0:
            return
        min_humans = 1 if self.fill_bots else 2
        if self.human_count() >= min_humans:
            self.auto_start_at = now + max(0.0, self.auto_start_sec)
            self.lobby_last_broadcast_at = now

    def summary(self, now: Optional[float] = None) -> dict[str, Any]:
        now = time.monotonic() if now is None else now
        auto_rem = max(0.0, round(self.auto_start_at - now, 1)) if (self.state == "lobby" and self.auto_start_at > 0.0) else 0.0
        return {
            "room_id": self.room_id,
            "short_code": self.short_code,
            "host_nickname": self.host_nickname,
            "preset": self.preset,
            "team_size": self.team_size,
            "max_players": self.max_players(),
            "fill_bots": self.fill_bots,
            "is_private": self.is_private,
            "is_quickplay": self.is_quickplay,
            "duration_sec": int(self.duration_sec),
            "state": self.state,
            "human_count": self.human_count(),
            "bot_count": self.bot_count(),
            "players_count": len(self.players),
            "rem_sec": int(round(self.remaining_sec(now))),
            "auto_start_rem_sec": auto_rem,
        }

    def lobby_payload(self, now: Optional[float] = None) -> dict[str, Any]:
        now = time.monotonic() if now is None else now
        roster = [
            {
                "id": p.peer_id,
                "nick": p.nickname,
                "team": p.team,
                "isBot": p.is_bot,
                "isHost": p.peer_id == self.host_peer_id,
            }
            for p in self.players.values()
        ]
        return {
            "t": "lobby",
            "room": self.summary(now),
            "hostPeerId": self.host_peer_id,
            "roster": roster,
        }

    def _pick_balanced_team(self, preferred: str) -> int:
        solar_h = sum(1 for p in self.players.values() if not p.is_bot and p.connected and p.team == 0)
        obs_h = sum(1 for p in self.players.values() if not p.is_bot and p.connected and p.team == 1)
        if preferred == "solar" and solar_h < self.team_size:
            return 0
        if preferred == "obsidian" and obs_h < self.team_size:
            return 1
        return 0 if solar_h <= obs_h else 1

    def _spawn_coords(self, team: int, index_hint: int = 0) -> tuple[float, float]:
        pts = SPAWN_POINTS[team]
        return pts[index_hint % len(pts)]

    def _team_avg_power(self, team: int) -> float:
        vals = [p.power for p in self.players.values() if p.team == team and p.power > 0]
        return (sum(vals) / len(vals)) if vals else 10.0

    def _global_avg_power(self) -> float:
        vals = [p.power for p in self.players.values() if p.power > 0]
        return (sum(vals) / len(vals)) if vals else 10.0

    def _bounty_threshold(self) -> int:
        return max(38, int(round(self._global_avg_power() * 2.2)))

    def _underdog_multiplier(self, team: int) -> float:
        """If fill_bots is off and a team has fewer players, grant +15% power gain per missing player."""
        if self.fill_bots:
            return 1.0
        c0 = sum(1 for p in self.players.values() if p.team == 0 and (p.is_bot or p.connected))
        c1 = sum(1 for p in self.players.values() if p.team == 1 and (p.is_bot or p.connected))
        mine = c0 if team == 0 else c1
        other = c1 if team == 0 else c0
        if mine < other:
            return min(1.6, 1.0 + 0.15 * (other - mine))
        return 1.0

    def verify_host_token(self, candidate: Optional[str]) -> bool:
        if not candidate or not self.host_token_hash:
            return False
        cand_hash = hashlib.sha256(candidate.strip().encode("utf-8")).hexdigest()
        return hmac.compare_digest(cand_hash, self.host_token_hash)

    async def add_human(
        self,
        peer_id: str,
        nickname: str,
        send_fn: SendFn,
        preferred_team: str = "auto",
        peer_secret: Optional[str] = None,
        host_token: Optional[str] = None,
        require_secret: bool = False,
    ) -> PvPPlayer:
        now = time.monotonic()
        self.last_human_seen_at = now
        is_valid_host_tok = self.verify_host_token(host_token)

        existing = self.players.get(peer_id)
        known_secret = (existing.session_secret if existing and not existing.is_bot else "") or self.peer_secrets.get(peer_id, "")
        if known_secret and ((existing and existing.connected) or require_secret):
            if not peer_secret or not hmac.compare_digest(peer_secret.strip(), known_secret):
                raise PermissionError("Invalid peer session secret (impersonation blocked).")

        if existing and not existing.is_bot:
            self.sockets[peer_id] = send_fn
            existing.connected = True
            existing.disconnected_at = 0.0
            existing.nickname = nickname
            if is_valid_host_tok:
                self.host_peer_id = peer_id
                self.host_claimed_with_token = True
            await self._send_welcome(peer_id)
            if self.state == "lobby":
                await self.broadcast(self.lobby_payload(now))
            elif self.state == "loading":
                await self.send_to(peer_id, self.build_snapshot(now=now))
                await self.broadcast(self.loading_payload(now))
            elif self.state == "playing":
                await self.send_to(peer_id, self.build_snapshot(now=now))
            return existing

        self.sockets[peer_id] = send_fn
        team = self._pick_balanced_team(preferred_team)

        # If match is already loading/playing and a bot occupies a slot on this team, hot-swap it cleanly!
        replaced_bot_nick: Optional[str] = None
        replaced_bot_power = 0
        if self.state in ("loading", "playing"):
            bot_to_replace = next(
                (p for p in self.players.values() if p.is_bot and p.team == team),
                None,
            )
            if bot_to_replace:
                replaced_bot_nick = bot_to_replace.nickname
                replaced_bot_power = bot_to_replace.power
                self._remove_player_from_altars(bot_to_replace.peer_id)
                del self.players[bot_to_replace.peer_id]

        spawn_r, spawn_c = self._spawn_coords(team, len(self.players))
        if self.state == "playing":
            fair_team_power = int(round(self._team_avg_power(team) * 0.85))
            start_power = max(10, replaced_bot_power, fair_team_power)
            spawn_shield = DROPIN_SPAWN_SHIELD_SEC
        else:
            start_power = 10
            spawn_shield = SPAWN_SHIELD_SEC

        assigned_secret = known_secret or secrets.token_urlsafe(18)
        if len(self.peer_secrets) < self.max_players() * 8:
            self.peer_secrets[peer_id] = assigned_secret

        player = PvPPlayer(
            peer_id=peer_id,
            nickname=nickname,
            team=team,
            is_bot=False,
            connected=True,
            row=spawn_r,
            col=spawn_c,
            aim_row=spawn_r,
            aim_col=21.0,
            power=start_power,
            peak_recent_power=start_power,
            invuln_until=now + spawn_shield,
            session_secret=assigned_secret,
        )
        self.players[peer_id] = player
        if is_valid_host_tok:
            self.host_peer_id = peer_id
            self.host_claimed_with_token = True
        elif self.host_peer_id is None and not self.host_claimed_with_token:
            self.host_peer_id = peer_id

        if self.state == "lobby":
            self._maybe_arm_quickplay_autostart(now)

        await self._send_welcome(peer_id)
        if self.state == "lobby":
            await self.broadcast(self.lobby_payload(now))
        elif self.state == "loading":
            await self.send_to(peer_id, self.build_snapshot(now=now))
            await self.broadcast(self.loading_payload(now))
        else:
            await self.send_to(peer_id, self.build_snapshot(now=now))
            team_label = "Solar ☀️" if team == 0 else "Obsidiana 🔮"
            swap_txt = f" substituindo {replaced_bot_nick}" if replaced_bot_nick else ""
            await self.broadcast({
                "t": "ev",
                "ev": "feed",
                "msg": f"⚡ {nickname} entrou no Time {team_label}{swap_txt}!",
                "color": "#38bdf8" if team == 0 else "#c084fc",
            })
        self.ensure_loop_running()
        return player

    async def remove_human(self, peer_id: str) -> None:
        self.sockets.pop(peer_id, None)
        self.loaded_peers.discard(peer_id)
        player = self.players.get(peer_id)
        if not player:
            return
        self._remove_player_from_altars(peer_id)
        player.clear_channel()

        if self.state == "lobby":
            self.players.pop(peer_id, None)
            if self.host_peer_id == peer_id:
                next_host = next((p.peer_id for p in self.players.values() if not p.is_bot), None)
                self.host_peer_id = next_host
            min_humans = 1 if self.fill_bots else 2
            if self.human_count() < min_humans:
                self.auto_start_at = 0.0
            await self.broadcast(self.lobby_payload())
        else:
            player.connected = False
            player.disconnected_at = time.monotonic()
            player.move_r = 0.0
            player.move_c = 0.0
            player.firing = False
            if self.fill_bots and self.state in ("loading", "playing"):
                # Convert departed slot into a Bot so team sizes stay balanced!
                player.is_bot = True
                player.nickname = f"Bot {player.nickname[:10]}"
                player.connected = True
                player.disconnected_at = 0.0
            if self.state == "loading":
                now = time.monotonic()
                self._check_loading_barrier(now)
                await self.broadcast(self.loading_payload(now))

        if self.human_count() > 0:
            self.last_human_seen_at = time.monotonic()

    async def _send_welcome(self, peer_id: str) -> None:
        player = self.players.get(peer_id)
        if not player:
            return
        payload: dict[str, Any] = {
            "t": "welcome",
            "peerId": peer_id,
            "peerSecret": player.session_secret,
            "team": player.team,
            "isHost": peer_id == self.host_peer_id,
            "room": self.summary(),
            "map": serialize_static_map(),
        }
        if self.state == "loading":
            payload["loading"] = self.loading_payload(time.monotonic())
        await self.send_to(peer_id, payload)

    async def update_lobby_config(self, peer_id: str, data: dict[str, Any]) -> None:
        if self.state != "lobby":
            return
        player = self.players.get(peer_id)
        if not player:
            return

        # Any player may switch their own team if space permits
        req_team = data.get("team")
        if req_team in ("solar", "obsidian", 0, 1):
            t_idx = 0 if req_team in ("solar", 0) else 1
            count_target = sum(1 for p in self.players.values() if not p.is_bot and p.team == t_idx and p.peer_id != peer_id)
            if count_target < self.team_size:
                player.team = t_idx

        # Host-only room settings (verified via host_peer_id OR explicit host_token)
        is_authorized_host = (peer_id == self.host_peer_id) or self.verify_host_token(
            str(data.get("hostToken") or "")
        )
        if is_authorized_host:
            preset = data.get("preset")
            if isinstance(preset, str) and preset in PRESET_TEAM_SIZE:
                self.preset = preset
                self.team_size = PRESET_TEAM_SIZE[preset]
            if "fillBots" in data:
                self.fill_bots = bool(data["fillBots"])
            if "durationSec" in data:
                try:
                    self.duration_sec = max(60.0, min(360.0, float(data["durationSec"])))
                except (TypeError, ValueError):
                    pass

        await self.broadcast(self.lobby_payload())

    def loading_payload(self, now: Optional[float] = None) -> dict[str, Any]:
        now = time.monotonic() if now is None else now
        connected_humans = [p for p in self.players.values() if not p.is_bot and p.connected]
        total_humans = len(connected_humans)
        loaded_humans = sum(1 for p in connected_humans if p.peer_id in self.loaded_peers)
        timeout_rem = max(0.0, round(LOADING_BARRIER_TIMEOUT_SEC - (now - self.loading_started_at), 1))
        countdown_rem = max(0.0, round(self.loading_countdown_until - now, 2)) if self.loading_countdown_until > 0.0 else 0.0
        return {
            "t": "loading_status",
            "room": self.summary(),
            "loadedHumans": loaded_humans,
            "totalHumans": total_humans,
            "allLoaded": total_humans > 0 and loaded_humans >= total_humans,
            "timeoutRemSec": timeout_rem,
            "countdownSec": countdown_rem,
            "players": [
                {
                    "id": p.peer_id,
                    "nick": p.nickname,
                    "team": p.team,
                    "isBot": p.is_bot,
                    "loaded": True if p.is_bot else (p.peer_id in self.loaded_peers),
                }
                for p in self.players.values()
                if p.is_bot or p.connected
            ],
        }

    def _check_loading_barrier(self, now: float) -> bool:
        if self.state != "loading" or self.loading_countdown_until > 0.0:
            return False
        connected_humans = [p.peer_id for p in self.players.values() if not p.is_bot and p.connected]
        all_ready = bool(connected_humans) and all(pid in self.loaded_peers for pid in connected_humans)
        timed_out = (now - self.loading_started_at) >= LOADING_BARRIER_TIMEOUT_SEC
        if all_ready or timed_out:
            self.loading_countdown_until = now + max(0.0, self.loading_countdown_sec)
            self.loading_last_broadcast_at = now
            return True
        return False

    async def mark_human_loaded(self, peer_id: str) -> None:
        if self.state != "loading":
            return
        player = self.players.get(peer_id)
        if not player or player.is_bot or not player.connected:
            return
        now = time.monotonic()
        self.loaded_peers.add(peer_id)
        self._check_loading_barrier(now)
        if self.loading_countdown_until > 0.0 and now >= self.loading_countdown_until:
            await self._activate_match_now(now)
            return
        self.loading_last_broadcast_at = now
        await self.broadcast(self.loading_payload(now))

    async def _activate_match_now(self, now: float) -> None:
        """Releases the LoL-style loading barrier so EVERY player & bot begins at the exact same millisecond."""
        self.state = "playing"
        self.match_started_at = now
        self.loading_countdown_until = 0.0
        self.tick_num = 0

        for p in self.players.values():
            p.invuln_until = now + SPAWN_SHIELD_SEC
            if p.is_bot:
                p.bot_think_at = now + self.rng.uniform(0.3, 1.1)

        altar_delays = {spec.id: spec.initial_delay_sec for spec in ALTAR_SPECS}
        for aid, altar in self.altars.items():
            altar.ready_at = now + altar_delays.get(aid, 0.0)
        for buff in self.buffs.values():
            buff.ready_at = now + 6.0

        await self.broadcast({
            "t": "match_start",
            "room": self.summary(),
            "durationSec": int(self.duration_sec),
        })
        await self.broadcast(self.build_snapshot(now=now))

    async def start_match(
        self,
        requester_peer_id: Optional[str] = None,
        *,
        wait_for_load: bool = True,
    ) -> bool:
        if self.state in ("loading", "playing"):
            return False
        if requester_peer_id is not None and self.host_peer_id and requester_peer_id != self.host_peer_id:
            return False

        now = time.monotonic()
        self.auto_start_at = 0.0
        self.match_started_at = now
        self.match_ended_at = 0.0
        self.tick_num = 0
        self.winner_team = None
        self.win_reason = ""
        self.cores_hp = [CORE_MAX_HP, CORE_MAX_HP]
        self.core_shield_stripped_until = [0.0, 0.0]
        self.oracle_warned_for_ready_at = -1.0
        self.projectiles.clear()
        self.enemy_orbs.clear()
        self.pending_fx.clear()
        self.pending_events.clear()
        self.loaded_peers.clear()
        self.loading_countdown_until = 0.0

        # Remove leftover bots from previous match if rematching
        for pid in [k for k, v in self.players.items() if v.is_bot]:
            del self.players[pid]

        # Reset human players at symmetric team spawns
        team_counts = [0, 0]
        for p in self.players.values():
            sr, sc = self._spawn_coords(p.team, team_counts[p.team])
            team_counts[p.team] += 1
            p.row, p.col = sr, sc
            p.aim_row, p.aim_col = sr, 21.0
            p.move_r = 0.0
            p.move_c = 0.0
            p.firing = False
            p.dash_until = 0.0
            p.dash_cd_until = 0.0
            p.power = 10
            p.peak_recent_power = 10
            p.quiver = MAX_QUIVER
            p.quiver_accum = 0.0
            p.nova_charges = 0
            p.alive = True
            p.respawn_at = 0.0
            p.aura_until = 0.0
            p.speed_until = 0.0
            p.invuln_until = now + SPAWN_SHIELD_SEC
            p.curse_until = 0.0
            p.stun_until = 0.0
            p.sacrifice_until = 0.0
            p.clear_channel()
            p.altar_lockouts.clear()
            p.recent_attackers.clear()
            p.kills = 0
            p.deaths = 0
            p.assists = 0
            p.math_correct = 0
            p.math_total = 0
            p.core_damage = 0
            p.recap.clear()

        # Fill vacant team slots with AI Bots if enabled (for Classroom 15v15, cap bots at 5v5 so map stays clean)
        if self.fill_bots:
            bot_target_per_team = min(self.team_size, 5)
            for team in (0, 1):
                names = BOT_NAMES_SOLAR if team == 0 else BOT_NAMES_OBSIDIAN
                while team_counts[team] < bot_target_per_team:
                    idx = team_counts[team]
                    bid = f"bot_{team}_{self._bot_seq}"
                    self._bot_seq += 1
                    sr, sc = self._spawn_coords(team, idx)
                    bot_name = f"🤖 {names[(self._bot_seq + idx) % len(names)]}"
                    self.players[bid] = PvPPlayer(
                        peer_id=bid,
                        nickname=bot_name,
                        team=team,
                        is_bot=True,
                        connected=True,
                        row=sr,
                        col=sc,
                        aim_row=sr,
                        aim_col=21.0,
                        power=10,
                        peak_recent_power=10,
                        invuln_until=now + SPAWN_SHIELD_SEC,
                        bot_think_at=now + self.rng.uniform(0.3, 1.2),
                    )
                    team_counts[team] += 1

        # Initialize Math Altars, Buff Relics & Neutral Monster Camps
        self.altars = {
            spec.id: PvPAltar(
                id=spec.id,
                row=spec.row,
                col=spec.col,
                tier=spec.tier,
                kind=spec.kind,
                respawn_sec=spec.respawn_sec,
                ready_at=now + spec.initial_delay_sec,
            )
            for spec in ALTAR_SPECS
        }
        self.buffs = {
            spec.id: PvPBuff(
                id=spec.id,
                row=spec.row,
                col=spec.col,
                multiplier=spec.multiplier,
                label=spec.label,
                respawn_sec=spec.respawn_sec,
                ready_at=now + 6.0,
            )
            for spec in BUFF_SPECS
        }
        self.monsters = {
            spec.id: PvPMonster(
                id=spec.id,
                camp_id=spec.id,
                row=float(spec.row),
                col=float(spec.col),
                vx=0.0,
                vz=0.0,
                level=spec.base_level,
                hp=spec.max_hp,
                max_hp=spec.max_hp,
                shielded=spec.shielded,
                is_boss=False,
                team=-1,
                r_min=spec.r_min,
                r_max=spec.r_max,
                c_min=spec.c_min,
                c_max=spec.c_max,
                respawn_sec=spec.respawn_sec,
                alive=True,
                shoot_cd=1.8 + self.rng.uniform(0.0, 1.2),
                wander_cd=0.6 + self.rng.uniform(0.0, 0.8),
            )
            for spec in MONSTER_CAMP_SPECS
        }

        if wait_for_load and self.human_count() > 0:
            # League-of-Legends-style loading barrier: freeze ALL bots, monsters & match clock
            # until EVERY connected human client confirms Frame 1 rendered (op: "scene_ready")!
            self.state = "loading"
            self.loading_started_at = now
            self.loading_last_broadcast_at = now
            await self.broadcast({
                "t": "match_loading",
                "room": self.summary(),
                "durationSec": int(self.duration_sec),
                "loading": self.loading_payload(now),
            })
            # Send initial frozen world snapshot so all clients render heroes/bots posed in base!
            await self.broadcast(self.build_snapshot(now=now))
        else:
            await self._activate_match_now(now)

        self.ensure_loop_running()
        return True

    # ── Client Message Handling ───────────────────────────────────────────────

    async def handle_client_message(self, peer_id: str, raw: str) -> None:
        player = self.players.get(peer_id)
        if not player or player.is_bot:
            return
        now = time.monotonic()
        self.last_human_seen_at = now

        # Per-peer message rate limit (60 msg/s ceiling to allow instant keydown/keyup + 15Hz heartbeat)
        if now - player.msg_window_start >= 1.0:
            player.msg_window_start = now
            player.msg_window_count = 0
        player.msg_window_count += 1
        if player.msg_window_count > 60:
            return

        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            return
        if not isinstance(data, dict):
            return

        op = data.get("op")
        if op == "lobby_cfg":
            await self.update_lobby_config(peer_id, data)
        elif op == "start_match":
            await self.start_match(requester_peer_id=peer_id)
        elif op == "scene_ready" and self.state == "loading":
            await self.mark_human_loaded(peer_id)
        elif op == "in" and self.state == "playing":
            self._handle_input(player, data, now)
        elif op == "altar" and self.state == "playing":
            altar_id = str(data.get("id") or "")
            self._try_open_altar(player, altar_id, now)
        elif op == "ans" and self.state == "playing":
            qid = str(data.get("qid") or "")
            try:
                choice_idx = int(data.get("i", -1))
            except (TypeError, ValueError):
                choice_idx = -1
            self._handle_math_answer(player, qid, choice_idx, now)
        elif op == "cancel_math" and self.state == "playing":
            self._cancel_player_channel(player, reason="cancelled")
        elif op == "ping" and self.state == "playing":
            await self._handle_tactical_ping(player, str(data.get("kind") or "help"))

    def _handle_input(self, p: PvPPlayer, data: dict[str, Any], now: float) -> None:
        if not p.alive:
            return
        try:
            raw_mr = float(data.get("mr", 0.0))
            raw_mc = float(data.get("mc", 0.0))
            raw_ar = float(data.get("ar", p.aim_row))
            raw_ac = float(data.get("ac", p.aim_col))
            if not (math.isfinite(raw_mr) and math.isfinite(raw_mc) and math.isfinite(raw_ar) and math.isfinite(raw_ac)):
                return
            mr = max(-1.0, min(1.0, raw_mr))
            mc = max(-1.0, min(1.0, raw_mc))
            ar = max(0.0, min(float(PVP_GRID_ROWS), raw_ar))
            ac = max(0.0, min(float(PVP_GRID_COLS), raw_ac))
            seq_val = int(data.get("seq", p.last_input_seq))
        except (TypeError, ValueError, OverflowError):
            return
        p.move_r = mr
        p.move_c = mc
        p.aim_row = ar
        p.aim_col = ac
        p.firing = bool(data.get("fire", 0))
        p.last_input_seq = seq_val

        if data.get("dash"):
            self._trigger_dash(p, now)
        if data.get("nova"):
            self._trigger_nova(p, now)

    def _trigger_dash(self, p: PvPPlayer, now: float) -> None:
        if not p.alive or now < p.dash_cd_until or now < p.stun_until:
            return
        # Dashing instantly cancels any active math channeling for clean escape!
        if p.is_channeling():
            self._cancel_player_channel(p, reason="dash")
        dr, dc = p.move_r, p.move_c
        if abs(dr) < 0.05 and abs(dc) < 0.05:
            dr = p.aim_row - p.row
            dc = p.aim_col - p.col
        length = math.hypot(dr, dc) or 1.0
        p.dash_dir_r = dr / length
        p.dash_dir_c = dc / length
        p.dash_until = now + DASH_DURATION
        p.dash_cd_until = now + DASH_COOLDOWN
        self.pending_fx.append(["burst", round(p.row, 2), round(p.col, 2), "#38bdf8" if p.team == 0 else "#c084fc"])

    def _trigger_nova(self, p: PvPPlayer, now: float) -> None:
        if not p.alive or p.nova_charges <= 0 or p.is_channeling() or now < p.stun_until:
            return
        p.nova_charges -= 1
        self.pending_fx.append(["nova", round(p.row, 2), round(p.col, 2), NOVA_RADIUS])
        # 8-way Golden Piercing Arrow ring
        for i in range(8):
            ang = (math.tau * i) / 8.0
            self._spawn_arrow(p, math.sin(ang), math.cos(ang), is_golden=True, ttl=0.62)
        # Immediate shockwave damage to enemies & monsters in NOVA_RADIUS
        for target in self.players.values():
            if not target.alive or target.team == p.team:
                continue
            if math.hypot(target.row - p.row, target.col - p.col) <= NOVA_RADIUS:
                self._damage_player(target, p, max(6, int(round(target.power * 0.24))), is_golden=True, now=now)
        for m in self.monsters.values():
            if not m.alive or m.team == p.team:
                continue
            if math.hypot(m.row - p.row, m.col - p.col) <= NOVA_RADIUS:
                self._damage_monster(m, p, dmg_hp=3, is_golden=True, now=now)
        # Can also hit enemy Citadel Core!
        enemy_team = 1 - p.team
        cr, cc = CORE_POSITIONS[enemy_team]
        if math.hypot(cr - p.row, cc - p.col) <= NOVA_RADIUS + 0.8:
            self._damage_core(enemy_team, p, 95, is_golden=True, now=now)

    def _spawn_arrow(
        self,
        p: PvPPlayer,
        ur: float,
        uc: float,
        *,
        is_golden: bool,
        ttl: float = ARROW_TTL,
    ) -> None:
        if len(self.projectiles) >= 110:
            self.projectiles.pop(0)
        speed = ARROW_SPEED_GOLDEN if is_golden else ARROW_SPEED_NORMAL
        proj = PvPProjectile(
            id=self._proj_seq,
            owner_id=p.peer_id,
            team=p.team,
            row=p.row + ur * 0.45,
            col=p.col + uc * 0.45,
            vr=ur * speed,
            vc=uc * speed,
            is_golden=is_golden,
            pierce_left=3 if is_golden else 1,
            hit_ids=set(),
            ttl=ttl,
            attacker_power=self._effective_power(p, time.monotonic()),
        )
        self._proj_seq += 1
        self.projectiles.append(proj)

    def _effective_power(self, p: PvPPlayer, now: float) -> int:
        if now < p.curse_until:
            return max(2, int(round(p.power * 0.85)))
        return max(1, p.power)

    # ── Live Non-Blocking Math Altars, Contested Races & Sacrifices ───────────

    def _remove_player_from_altars(self, peer_id: str) -> None:
        for altar in self.altars.values():
            if peer_id in altar.contestants:
                altar.contestants.discard(peer_id)
                if not altar.contestants:
                    altar.active_question = None

    def _cancel_player_channel(self, p: PvPPlayer, reason: str) -> None:
        if not p.is_channeling():
            return
        aid = p.channel_altar_id
        if aid and aid in self.altars:
            altar = self.altars[aid]
            altar.contestants.discard(p.peer_id)
            if not altar.contestants:
                altar.active_question = None
        p.clear_channel()
        if not p.is_bot:
            self.pending_events.append((p.peer_id, {"t": "ev", "ev": "math_closed", "reason": reason}))

    def _try_open_altar(self, p: PvPPlayer, altar_id: str, now: float) -> bool:
        if not p.alive or now < p.stun_until:
            return False
        altar = self.altars.get(altar_id)
        if not altar or now < altar.ready_at:
            return False
        if p.altar_lockouts.get(altar_id, 0.0) > now:
            return False
        if math.hypot(p.row - altar.row, p.col - altar.col) > ALTAR_TOUCH_RADIUS:
            return False
        if p.channel_altar_id == altar_id and p.channel_qid is not None:
            return False

        # Cancel any previous altar channel
        if p.is_channeling():
            self._cancel_player_channel(p, reason="switched")

        # Sacrifice Altar rule: halves power IMMEDIATELY and marks player on map!
        if altar.kind == "sacrifice":
            if p.power < 6:
                if not p.is_bot:
                    self.pending_events.append((
                        p.peer_id,
                        {"t": "ev", "ev": "toast", "msg": "⚠️ Precisa de Poder ≥ 6 para o Sacrifício!", "color": "#fb7185"},
                    ))
                return False
            p.power = max(3, int(round(p.power * 0.5)))
            p.sacrifice_until = now + SACRIFICE_WINDOW_SEC
            self.pending_fx.append(["burst", altar.row, altar.col, "#fb7185"])
            self.pending_events.append((
                None,
                {
                    "t": "ev",
                    "ev": "feed",
                    "msg": f"💀 {p.nickname} iniciou um SACRIFÍCIO (×½ → ×3)! Cacem-no!",
                    "color": "#fb7185",
                },
            ))

        # Generate or share the active question for a Contested Altar Race!
        elapsed_ratio = (now - self.match_started_at) / max(1.0, self.duration_sec)
        cycle = 1 if elapsed_ratio > 0.55 else 0
        if altar.active_question is None:
            q_tier = 4 if (altar.kind == "sacrifice" and elapsed_ratio > 0.65) else altar.tier
            altar.active_question = self.math_deck.next_question(tier=q_tier, cycle=cycle)
            altar.opened_at = now

        question = altar.active_question
        already_has_rival = any(
            cid != p.peer_id and self.players.get(cid) is not None
            for cid in altar.contestants
        )
        altar.contestants.add(p.peer_id)

        p.channel_altar_id = altar.id
        p.channel_qid = question.qid
        p.channel_tier = question.tier
        p.channel_opened_at = now
        p.channel_heavy_hits = 0

        if p.is_bot:
            # Realistic human solve latency by tier
            base_delay = {1: 2.1, 2: 3.1, 3: 4.5, 4: 5.8}.get(question.tier, 3.5)
            p.bot_solve_at = now + base_delay + self.rng.uniform(0.0, 2.2)
            p.bot_will_correct = self.rng.random() < (0.80 - 0.08 * (question.tier - 1))
        else:
            payload = question.to_client_payload()
            payload.update({
                "t": "ev",
                "ev": "math_open",
                "altarId": altar.id,
                "altarKind": altar.kind,
                "contested": already_has_rival,
                "anchored": question.tier >= 3 or altar.kind in ("sacrifice", "oracle"),
                "timeoutMs": int(SACRIFICE_WINDOW_SEC * 1000) if altar.kind == "sacrifice" else 18_000,
            })
            self.pending_events.append((p.peer_id, payload))

        # Notify existing contestants that the altar is now CONTESTED!
        if already_has_rival:
            for cid in altar.contestants:
                if cid == p.peer_id:
                    continue
                other = self.players.get(cid)
                if other and not other.is_bot:
                    self.pending_events.append((
                        cid,
                        {
                            "t": "ev",
                            "ev": "math_contested",
                            "altarId": altar.id,
                            "rival": p.nickname,
                        },
                    ))
        return True

    def _handle_math_answer(self, p: PvPPlayer, qid: str, choice_idx: int, now: float) -> None:
        if not p.alive or not p.is_channeling() or p.channel_qid != qid:
            return
        altar_id = p.channel_altar_id
        if not altar_id or altar_id not in self.altars:
            p.clear_channel()
            return
        altar = self.altars[altar_id]
        question = altar.active_question
        if question is None or question.qid != qid:
            p.clear_channel()
            return

        # Anti-macro minimum human read time (skip for bots)
        if not p.is_bot and (now - p.channel_opened_at) < MIN_HUMAN_ANSWER_SEC:
            return

        p.math_total += 1
        chosen_label = question.choices[choice_idx] if 0 <= choice_idx < 4 else None
        is_correct = choice_idx == question.correct_idx
        p.recap.append(question.to_recap_entry(is_correct=is_correct, chosen_label=chosen_label))
        if len(p.recap) > 40:
            p.recap.pop(0)

        if not is_correct:
            # Backfire penalty (prevents blind 1-2-3-4 spamming!)
            altar.contestants.discard(p.peer_id)
            if not altar.contestants:
                altar.active_question = None
            p.clear_channel()
            p.altar_lockouts[altar.id] = now + WRONG_ALTAR_LOCKOUT_SEC
            p.curse_until = now + CURSE_DURATION_SEC
            p.sacrifice_until = 0.0
            self.pending_fx.append(["burst", round(p.row, 2), round(p.col, 2), "#ef4444"])
            if not p.is_bot:
                self.pending_events.append((
                    p.peer_id,
                    {
                        "t": "ev",
                        "ev": "math_result",
                        "ok": False,
                        "altarId": altar.id,
                        "correctLabel": question.correct_label,
                        "msg": f"❌ Resposta certa: {question.correct_label} · Maldição ×0.85 (8s)",
                    },
                ))
            return

        # ── CORRECT ANSWER! Atomic win of the altar ──────────────────────────
        p.math_correct += 1
        # Solving any question cleanses an active curse!
        p.curse_until = 0.0
        underdog = self._underdog_multiplier(p.team)
        power_before = p.power
        reward_tag = f"TIER {question.tier}"

        if altar.kind == "sacrifice" and now <= p.sacrifice_until:
            p.power = max(12, int(round(p.power * 3.0 * underdog)))
            p.sacrifice_until = 0.0
            p.aura_until = max(p.aura_until, now) + 12.0
            p.quiver = MAX_QUIVER
            p.nova_charges = min(4, p.nova_charges + 3)
            reward_tag = "💀 SACRIFÍCIO ×3 + OVERDRIVE!"
            self.pending_events.append((
                None,
                {
                    "t": "ev",
                    "ev": "feed",
                    "msg": f"🔥 {p.nickname} completou o SACRIFÍCIO ×3! (Poder {p.power})",
                    "color": "#fde047",
                },
            ))
        elif altar.kind == "oracle":
            gain = max(30, int(round(p.power * 0.65 * underdog)))
            p.power += gain
            p.quiver = MAX_QUIVER
            p.nova_charges = min(4, p.nova_charges + 3)
            # Whole team receives Golden Overdrive + 25% Power Surge!
            for ally in self.players.values():
                if ally.team == p.team and ally.alive:
                    ally.aura_until = max(ally.aura_until, now) + 12.0
                    if ally.peer_id != p.peer_id:
                        ally.power += max(8, int(round(ally.power * 0.25 * underdog)))
                        ally.peak_recent_power = max(ally.peak_recent_power, ally.power)
            # Strip Enemy Core Shield for 30s + Summon Allied Void Guardian Boss!
            enemy_team = 1 - p.team
            self.core_shield_stripped_until[enemy_team] = max(
                self.core_shield_stripped_until[enemy_team],
                now + ORACLE_SHIELD_STRIP_SEC,
            )
            self._spawn_oracle_boss(p.team, now)
            reward_tag = "👑 ORÁCULO CONQUISTADO · GUARDIÃO INVOCADO!"
            self.pending_events.append((
                None,
                {
                    "t": "ev",
                    "ev": "oracle_event",
                    "winnerTeam": p.team,
                    "winnerNick": p.nickname,
                    "msg": f"👑 {p.nickname} venceu o ORÁCULO CENTRAL! Guardião marchando contra {'Obsidiana 🔮' if enemy_team == 1 else 'Solar ☀️'}!",
                },
            ))
        elif question.tier == 1:
            gain = max(6, int(round(p.power * 0.22 * underdog)))
            p.power += gain
            p.quiver = min(MAX_QUIVER, p.quiver + 4)
            reward_tag = f"🟢 +{gain} PODER · +4 FLECHAS"
        elif question.tier == 2:
            gain = max(12, int(round(p.power * 0.36 * underdog)))
            p.power += gain
            p.quiver = MAX_QUIVER
            p.speed_until = max(p.speed_until, now) + 6.0
            reward_tag = f"🔵 +{gain} PODER · VELOCIDADE!"
        else:
            gain = max(22, int(round(p.power * 0.55 * underdog)))
            p.power += gain
            p.quiver = MAX_QUIVER
            p.aura_until = max(p.aura_until, now) + 10.0
            p.nova_charges = min(4, p.nova_charges + 2)
            reward_tag = f"🟣 +{gain} PODER · SUPER FLECHAS 10s!"

        p.peak_recent_power = max(p.peak_recent_power, p.power)
        power_delta = p.power - power_before
        self.pending_fx.append([
            "burst",
            altar.row,
            altar.col,
            "#fde047" if question.tier >= 3 else "#34d399",
        ])

        # Knockback & notify any rivals who lost the Contested Altar Race!
        losers = [cid for cid in list(altar.contestants) if cid != p.peer_id]
        altar.contestants.clear()
        altar.active_question = None
        altar.ready_at = now + altar.respawn_sec
        p.clear_channel()

        for lid in losers:
            rival = self.players.get(lid)
            if not rival:
                continue
            rival.clear_channel()
            dr = rival.row - altar.row
            dc = rival.col - altar.col
            dist = math.hypot(dr, dc) or 1.0
            nr = rival.row + (dr / dist) * 1.4
            nc = rival.col + (dc / dist) * 1.4
            if is_walkable_point(self.grid, nr, nc, HERO_RADIUS):
                rival.row, rival.col = nr, nc
            rival.stun_until = now + 1.1
            if not rival.is_bot:
                self.pending_events.append((
                    lid,
                    {
                        "t": "ev",
                        "ev": "math_stolen",
                        "altarId": altar.id,
                        "winner": p.nickname,
                        "msg": f"⚡ {p.nickname} resolveu antes e roubou o altar!",
                    },
                ))

        if not p.is_bot:
            self.pending_events.append((
                p.peer_id,
                {
                    "t": "ev",
                    "ev": "math_result",
                    "ok": True,
                    "altarId": altar.id,
                    "powerDelta": power_delta,
                    "msg": reward_tag,
                },
            ))

    def _spawn_oracle_boss(self, team: int, now: float) -> None:
        boss_id = f"boss_{team}_{int(now * 10)}"
        # Remove previous boss of same team if any
        for mid in [k for k, m in self.monsters.items() if m.is_boss and m.team == team]:
            del self.monsters[mid]
        avg_p = max(18, int(round(self._global_avg_power() * 1.35)))
        self.monsters[boss_id] = PvPMonster(
            id=boss_id,
            camp_id="oracle_boss",
            row=12.0,
            col=21.0,
            vx=0.0,
            vz=1.0 if team == 0 else -1.0,
            level=avg_p,
            hp=18,
            max_hp=18,
            shielded=False,
            is_boss=True,
            team=team,
            r_min=8,
            r_max=16,
            c_min=2,
            c_max=40,
            respawn_sec=9999.0,
            alive=True,
            shoot_cd=1.2,
            wander_cd=0.5,
        )
        self.pending_fx.append(["nova", 12.0, 21.0, 6.5])

    async def _handle_tactical_ping(self, p: PvPPlayer, kind: str) -> None:
        labels = {
            "protect": "🛡️ Me protege! Vou canalizar!",
            "center": "🟡 Todos pro Centro (Oráculo)!",
            "sacrifice": "💀 Vou tentar o Sacrifício!",
            "core": "⚔️ Ataquem o Núcleo inimigo!",
            "help": "🆘 Preciso de ajuda aqui!",
            "gg": "⚡ Boa jogada!",
        }
        msg = labels.get(kind, "📍 Atenção aqui!")
        # Team-only tactical ping
        for ally in self.players.values():
            if not ally.is_bot and ally.team == p.team:
                await self.send_to(
                    ally.peer_id,
                    {
                        "t": "ev",
                        "ev": "ping",
                        "from": p.nickname,
                        "kind": kind,
                        "msg": f"[{p.nickname}] {msg}",
                        "row": round(p.row, 1),
                        "col": round(p.col, 1),
                    },
                )

    # ── Combat Resolution (Players, Monsters, Cores) ──────────────────────────

    def _damage_player(
        self,
        target: PvPPlayer,
        attacker: Optional[PvPPlayer],
        damage: int,
        *,
        is_golden: bool,
        now: float,
    ) -> None:
        if not target.alive:
            return
        if now < target.invuln_until or now < target.dash_until:
            return
        # Golden Aura blocks normal enemy monster orbs and cuts normal player arrow dmg in half!
        if now < target.aura_until and not is_golden:
            if attacker is None:
                return
            damage = max(1, int(round(damage * 0.55)))

        if attacker is not None:
            target.recent_attackers[attacker.peer_id] = now

        # Heavy channeling interruption check
        if target.is_channeling() and target.channel_tier >= 3:
            target.channel_heavy_hits += 2 if is_golden else 1
            if target.channel_heavy_hits >= 2:
                self._cancel_player_channel(target, reason="interrupted")
                if not target.is_bot:
                    self.pending_events.append((
                        target.peer_id,
                        {"t": "ev", "ev": "toast", "msg": "💥 Canalização interrompida por ataque!", "color": "#f87171"},
                    ))

        target.power -= max(1, damage)
        self.pending_fx.append(["burst", round(target.row, 2), round(target.col, 2), "#ef4444"])

        if target.power > 0:
            return

        # ── Player Eliminated! Apply Bounty Transfer + 5s Respawn ────────────
        target.alive = False
        target.power = 0
        target.deaths += 1
        target.respawn_at = now + RESPAWN_DELAY_SEC
        target.sacrifice_until = 0.0
        target.aura_until = 0.0
        self._cancel_player_channel(target, reason="died")

        is_bounty = target.peak_recent_power >= self._bounty_threshold()
        bounty_pct = 0.35 if is_bounty else 0.25
        stolen = max(15 if is_bounty else 8, int(round(target.peak_recent_power * bounty_pct)))

        if attacker is not None:
            attacker.kills += 1
            attacker.power += stolen
            attacker.peak_recent_power = max(attacker.peak_recent_power, attacker.power)
            attacker.quiver = min(MAX_QUIVER, attacker.quiver + 4)
            # Credit assists within last 8 seconds
            for aid, ts in list(target.recent_attackers.items()):
                if aid != attacker.peer_id and (now - ts) <= 8.0:
                    assister = self.players.get(aid)
                    if assister and assister.team == attacker.team:
                        assister.assists += 1
                        assister.power += max(3, int(round(stolen * 0.35)))
                        assister.peak_recent_power = max(assister.peak_recent_power, assister.power)

            prefix = "👑 BOUNTY! " if is_bounty else "⚔️ "
            self.pending_events.append((
                None,
                {
                    "t": "ev",
                    "ev": "feed",
                    "msg": f"{prefix}{attacker.nickname} abateu {target.nickname} (+{stolen} Poder)!",
                    "color": "#fde047" if is_bounty else ("#38bdf8" if attacker.team == 0 else "#f472b6"),
                },
            ))
        else:
            self.pending_events.append((
                None,
                {
                    "t": "ev",
                    "ev": "feed",
                    "msg": f"👹 {target.nickname} caiu para os guardiões da arena!",
                    "color": "#fb923c",
                },
            ))
        target.recent_attackers.clear()

    def _damage_monster(
        self,
        m: PvPMonster,
        attacker: PvPPlayer,
        *,
        dmg_hp: int,
        is_golden: bool,
        now: float,
    ) -> None:
        if not m.alive:
            return
        if m.shielded and not is_golden:
            # Shielded Guardians take chip damage (1) only if attacker has higher power; Golden breaks right through!
            if attacker.power < m.level:
                self.pending_fx.append(["burst", round(m.row, 2), round(m.col, 2), "#fde047"])
                return
            dmg_hp = 1
        m.hp -= dmg_hp
        self.pending_fx.append(["burst", round(m.row, 2), round(m.col, 2), "#fde047" if is_golden else "#34d399"])

        if m.hp > 0:
            return

        m.alive = False
        m.respawn_at = now + m.respawn_sec
        gain = max(6, int(round(m.level * (0.85 if m.shielded or m.is_boss else 0.65) * self._underdog_multiplier(attacker.team))))
        attacker.power += gain
        attacker.peak_recent_power = max(attacker.peak_recent_power, attacker.power)
        attacker.quiver = min(MAX_QUIVER, attacker.quiver + 4)
        self.pending_fx.append(["burst", round(m.row, 2), round(m.col, 2), "#ec4899" if m.is_boss else "#34d399"])
        if m.is_boss:
            self.pending_events.append((
                None,
                {
                    "t": "ev",
                    "ev": "feed",
                    "msg": f"🛡️ {attacker.nickname} derrubou o Guardião do Vazio (+{gain} Poder)!",
                    "color": "#34d399",
                },
            ))

    def _is_core_shielded(self, team: int, now: float) -> bool:
        remaining = max(0.0, self.duration_sec - (now - self.match_started_at))
        if remaining <= FINAL_ASCENSION_SEC:
            return False
        if now < self.core_shield_stripped_until[team]:
            return False
        return True

    def _damage_core(
        self,
        target_team: int,
        attacker: Optional[PvPPlayer],
        raw_damage: int,
        *,
        is_golden: bool,
        now: float,
    ) -> None:
        if self.state != "playing":
            return
        shielded = self._is_core_shielded(target_team, now)
        if shielded and not is_golden:
            # Primordial Shield blocks normal arrows until Oracle Boss / Golden Arrows / Final 60s
            return
        dmg = raw_damage if not shielded else max(18, int(round(raw_damage * 0.65)))
        self.cores_hp[target_team] = max(0, self.cores_hp[target_team] - dmg)
        if attacker is not None:
            attacker.core_damage += dmg
        cr, cc = CORE_POSITIONS[target_team]
        self.pending_fx.append(["burst", cr, cc, "#fde047" if target_team == 0 else "#c084fc"])
        if self.cores_hp[target_team] <= 0:
            self._finish_match(
                winner_team=1 - target_team,
                reason=f"💥 Núcleo {'Solar ☀️' if target_team == 0 else 'Obsidiana 🔮'} destruído!",
                now=now,
            )

    # ── AI Bots (`PvPBotBrain`) — Zero Empty Lobbies! ─────────────────────────

    def _step_bot_ai(self, b: PvPPlayer, now: float) -> None:
        if not b.alive or now < b.stun_until:
            b.move_r = 0.0
            b.move_c = 0.0
            b.firing = False
            return

        # If bot is currently channeling a math question, wait until simulated solve time
        if b.is_channeling():
            b.firing = False
            if b.channel_tier >= 3:
                b.move_r = 0.0
                b.move_c = 0.0
            if now >= b.bot_solve_at and b.channel_altar_id in self.altars:
                altar = self.altars[b.channel_altar_id]
                q = altar.active_question
                if q and q.qid == b.channel_qid:
                    idx = q.correct_idx if b.bot_will_correct else ((q.correct_idx + 1) % 4)
                    self._handle_math_answer(b, q.qid, idx, now)
            return

        # Look for nearby enemies to shoot while moving
        nearest_enemy: Optional[PvPPlayer] = None
        best_e_dist = 9.5
        for other in self.players.values():
            if not other.alive or other.team == b.team:
                continue
            d = math.hypot(other.row - b.row, other.col - b.col)
            if d < best_e_dist:
                best_e_dist = d
                nearest_enemy = other

        if nearest_enemy:
            b.aim_row = nearest_enemy.row
            b.aim_col = nearest_enemy.col
            b.firing = b.quiver > 1 or now < b.aura_until
            if b.nova_charges > 0 and best_e_dist <= 4.4:
                self._trigger_nova(b, now)
        else:
            # Check enemy Core or neutral monster
            enemy_team = 1 - b.team
            cr, cc = CORE_POSITIONS[enemy_team]
            can_hit_core = (not self._is_core_shielded(enemy_team, now)) or (now < b.aura_until)
            if can_hit_core and math.hypot(cr - b.row, cc - b.col) <= 8.5:
                b.aim_row, b.aim_col = cr, cc
                b.firing = True
            else:
                nearest_m = next(
                    (
                        m for m in self.monsters.values()
                        if m.alive and m.team != b.team and math.hypot(m.row - b.row, m.col - b.col) <= 7.5
                    ),
                    None,
                )
                if nearest_m:
                    b.aim_row, b.aim_col = nearest_m.row, nearest_m.col
                    b.firing = True
                else:
                    b.firing = False

        # Re-evaluate strategic waypoint every 1.2s
        if now >= b.bot_think_at:
            b.bot_think_at = now + self.rng.uniform(0.9, 1.6)
            enemy_team = 1 - b.team
            cr, cc = CORE_POSITIONS[enemy_team]
            # 1. If enemy Core is vulnerable and bot has Golden Aura or good power, push Core!
            if (not self._is_core_shielded(enemy_team, now)) and b.power >= 22 and self.rng.random() < 0.55:
                b.bot_target_r, b.bot_target_c = cr, cc + (3.0 if enemy_team == 0 else -3.0)
            # 2. If a human teammate is channeling a Tier 3/4 altar, move to escort them!
            elif (escort := next(
                (
                    ally for ally in self.players.values()
                    if not ally.is_bot and ally.team == b.team and ally.alive and ally.is_channeling() and ally.channel_tier >= 3
                ),
                None,
            )) is not None:
                b.bot_target_r = escort.row + self.rng.uniform(-1.8, 1.8)
                b.bot_target_c = escort.col + (1.8 if b.team == 0 else -1.8)
            else:
                # 3. Pick nearest ready altar (prefer Tier 1-2 early, Tier 3-4/Oracle later!)
                ready_altars = [
                    a for a in self.altars.values()
                    if now >= a.ready_at and b.altar_lockouts.get(a.id, 0.0) <= now and a.kind != "sacrifice"
                ]
                if ready_altars:
                    ready_altars.sort(key=lambda a: math.hypot(a.row - b.row, a.col - b.col) - (6.0 if a.kind == "oracle" else 0.0))
                    pick = ready_altars[0] if self.rng.random() < 0.72 else self.rng.choice(ready_altars[:min(4, len(ready_altars))])
                    b.bot_target_r, b.bot_target_c = float(pick.row), float(pick.col)
                else:
                    b.bot_target_r = 12.0 + self.rng.uniform(-7.0, 7.0)
                    b.bot_target_c = 21.0 + self.rng.uniform(-6.0, 6.0)

        # Steer toward waypoint
        dr = b.bot_target_r - b.row
        dc = b.bot_target_c - b.col
        dist = math.hypot(dr, dc)
        if dist > 0.6:
            b.move_r = dr / dist
            b.move_c = dc / dist
            # Simple wall-slide nudge if stuck
            nr = b.row + b.move_r * 0.45
            nc = b.col + b.move_c * 0.45
            if not is_walkable_point(self.grid, nr, nc, HERO_RADIUS):
                b.move_r, b.move_c = -b.move_c, b.move_r
        else:
            b.move_r = 0.0
            b.move_c = 0.0

        # Auto-touch any ready altar we walked onto
        for altar in self.altars.values():
            if now >= altar.ready_at and altar.kind != "sacrifice":
                if math.hypot(b.row - altar.row, b.col - altar.col) <= ALTAR_TOUCH_RADIUS - 0.15:
                    if self._try_open_altar(b, altar.id, now):
                        break

    # ── Core Authoritative 15 Hz Simulation Step ──────────────────────────────

    def step_simulation(self, dt: float, now: Optional[float] = None) -> None:
        if self.state != "playing":
            return
        now = time.monotonic() if now is None else now
        dt = max(0.02, min(0.12, dt))
        self.tick_num += 1

        elapsed = now - self.match_started_at
        remaining = max(0.0, self.duration_sec - elapsed)

        # Check time expiration
        if remaining <= 0.0:
            s0, s1 = self.team_scores()
            if s0 > s1:
                self._finish_match(0, "⏱️ Tempo esgotado — Vitória Solar por Poder!", now)
            elif s1 > s0:
                self._finish_match(1, "⏱️ Tempo esgotado — Vitória Obsidiana por Poder!", now)
            else:
                winner = 0 if self.cores_hp[0] >= self.cores_hp[1] else 1
                self._finish_match(winner, "⏱️ Empate em Poder — Desempate por HP do Núcleo!", now)
            return

        # Oracle Central 10-second spawn warning banner
        oracle = self.altars.get("oracle_c")
        if oracle and oracle.ready_at > now and (oracle.ready_at - now) <= 10.0:
            if abs(self.oracle_warned_for_ready_at - oracle.ready_at) > 0.5:
                self.oracle_warned_for_ready_at = oracle.ready_at
                self.pending_events.append((
                    None,
                    {
                        "t": "ev",
                        "ev": "feed",
                        "msg": "🟡 ORÁCULO CENTRAL (Tier 4) desperta em 10 segundos!",
                        "color": "#fde047",
                    },
                ))

        # 1. Step Players (Bots AI + Respawns + Movement + Shooting + Safe-Base Heal + Altar Drift)
        for p in list(self.players.values()):
            # Hide & reap disconnected humans (no-bots mode) so no frozen zombie ghost lingers on the arena!
            if not p.is_bot and not p.connected:
                if p.disconnected_at > 0.0 and (now - p.disconnected_at) >= DISCONNECTED_GRACE_SEC:
                    self._remove_player_from_altars(p.peer_id)
                    self.players.pop(p.peer_id, None)
                continue

            if not p.alive:
                if now >= p.respawn_at:
                    p.alive = True
                    sr, sc = self._spawn_coords(p.team, self.tick_num)
                    p.row, p.col = sr, sc
                    p.power = max(10, int(round(self._team_avg_power(p.team) * 0.45)))
                    p.peak_recent_power = p.power
                    p.quiver = MAX_QUIVER
                    p.invuln_until = now + SPAWN_SHIELD_SEC
                    p.curse_until = 0.0
                    p.stun_until = 0.0
                continue

            if p.is_bot:
                self._step_bot_ai(p, now)

            # Sacrifice timeout check
            if p.sacrifice_until > 0.0 and now > p.sacrifice_until:
                p.sacrifice_until = 0.0
                if p.channel_altar_id and p.channel_altar_id.startswith("sac_"):
                    self._cancel_player_channel(p, reason="timeout")

            # Channel question timeout (18s)
            if p.is_channeling() and (now - p.channel_opened_at) > 18.0:
                self._cancel_player_channel(p, reason="timeout")

            # Quiver regeneration
            in_base = is_in_team_base(p.team, p.row, p.col)
            regen_rate = 2.2 if in_base else 1.0
            if p.quiver < MAX_QUIVER:
                p.quiver_accum += dt * regen_rate
                if p.quiver_accum >= QUIVER_REGEN_SEC:
                    p.quiver_accum -= QUIVER_REGEN_SEC
                    p.quiver = min(MAX_QUIVER, p.quiver + 1)

            # Gentle base recovery if below floor
            if in_base and self.tick_num % 15 == 0:
                floor_cap = max(12, int(round(self._team_avg_power(p.team) * 0.65)))
                if p.power < floor_cap:
                    p.power += 2

            # Continuous Movement with Hybrid Channeling Mobility Rules
            if now < p.stun_until:
                mr, mc, spd = 0.0, 0.0, 0.0
            elif now < p.dash_until:
                mr, mc, spd = p.dash_dir_r, p.dash_dir_c, DASH_SPEED
            else:
                mr, mc = p.move_r, p.move_c
                mag = math.hypot(mr, mc)
                if mag > 1.0:
                    mr /= mag
                    mc /= mag
                spd = HERO_SPEED * (1.28 if now < p.speed_until else 1.0)
                if p.is_channeling():
                    if p.channel_tier == 1:
                        spd *= 0.55  # Walk & Solve Tier 1
                    elif p.channel_tier == 2:
                        spd *= 0.40  # Walk & Solve Tier 2
                    else:
                        # Heavy Tier 3 / 4 / Sacrifice: anchored! Trying to walk away cancels? No, keep anchored so accidental WASD nudge doesn't cancel; use Shift/ESC to flee!
                        spd = 0.0

            if spd > 0.0 and (abs(mr) > 0.01 or abs(mc) > 0.01):
                nc = p.col + mc * spd * dt
                if is_walkable_point(self.grid, p.row, nc, HERO_RADIUS):
                    p.col = nc
                nr = p.row + mr * spd * dt
                if is_walkable_point(self.grid, nr, p.col, HERO_RADIUS):
                    p.row = nr

            # Keep anchored channeler within range if knocked back
            if p.is_channeling() and p.channel_tier >= 3 and p.channel_altar_id in self.altars:
                alt = self.altars[p.channel_altar_id]
                if math.hypot(p.row - alt.row, p.col - alt.col) > CHANNEL_ANCHOR_MAX_DRIFT:
                    self._cancel_player_channel(p, reason="drift")

            # Buff Relic Pickups (Contested!)
            for buff in self.buffs.values():
                if now < buff.ready_at:
                    continue
                if math.hypot(p.row - buff.row, p.col - buff.col) <= BUFF_PICKUP_RADIUS:
                    buff.ready_at = now + buff.respawn_sec
                    old_p = p.power
                    p.power = max(p.power + 6, int(round(p.power * buff.multiplier)))
                    p.peak_recent_power = max(p.peak_recent_power, p.power)
                    p.speed_until = max(p.speed_until, now) + 5.0
                    self.pending_fx.append(["burst", buff.row, buff.col, "#fde047"])
                    self.pending_events.append((
                        None,
                        {
                            "t": "ev",
                            "ev": "feed",
                            "msg": f"💎 {p.nickname} capturou Relíquia {buff.label} ({old_p} → {p.power})!",
                            "color": "#fde047",
                        },
                    ))

            # Free-Aim Bow Shooting (blocked only while actively solving a math question or stunned)
            if p.firing and not p.is_channeling() and now >= p.stun_until:
                aura_on = now < p.aura_until
                cd = SHOT_COOLDOWN_GOLDEN if aura_on else SHOT_COOLDOWN_NORMAL
                if (now - p.last_shot_at) >= cd and (aura_on or p.quiver > 0):
                    dr = p.aim_row - p.row
                    dc = p.aim_col - p.col
                    dist = math.hypot(dr, dc)
                    if dist < 0.08:
                        dr, dc, dist = 0.0, (1.0 if p.team == 0 else -1.0), 1.0
                    p.last_shot_at = now
                    if not aura_on:
                        p.quiver = max(0, p.quiver - 1)
                    self._spawn_arrow(p, dr / dist, dc / dist, is_golden=aura_on)

        # 2. Step Neutral Monsters & Allied Void Guardian Bosses
        for m in list(self.monsters.values()):
            if not m.alive:
                if not m.is_boss and now >= m.respawn_at:
                    m.alive = True
                    m.hp = m.max_hp
                    # Scale neutral monster level gently with match progression
                    m.level = max(m.level, int(round(self._global_avg_power() * (0.75 if m.shielded else 0.5))))
                continue

            if m.is_boss:
                # March down center corridor toward enemy Core!
                enemy_team = 1 - m.team
                cr, cc = CORE_POSITIONS[enemy_team]
                dr, dc = cr - m.row, cc - m.col
                dist_core = math.hypot(dr, dc) or 1.0
                if dist_core > 2.2:
                    spd = 2.05
                    nc = m.col + (dc / dist_core) * spd * dt
                    nr = m.row + (dr / dist_core) * spd * dt
                    if is_walkable_point(self.grid, m.row, nc, MONSTER_RADIUS):
                        m.col = nc
                    if is_walkable_point(self.grid, nr, m.col, MONSTER_RADIUS):
                        m.row = nr
                m.shoot_cd -= dt
                if m.shoot_cd <= 0.0:
                    m.shoot_cd = 1.25
                    if dist_core <= 5.5:
                        self._damage_core(enemy_team, None, 75, is_golden=True, now=now)
                    # Also fire 3-way plasma fan at nearest enemy player
                    target = self._nearest_player_to(m.row, m.col, exclude_team=m.team, max_dist=10.5)
                    if target:
                        base_ang = math.atan2(target.row - m.row, target.col - m.col)
                        for off in (-0.24, 0.0, 0.24):
                            ang = base_ang + off
                            self._spawn_enemy_orb(m.team, m.row, m.col, math.sin(ang) * 7.5, math.cos(ang) * 7.5, max(5, int(m.level * 0.22)))
                continue

            # Neutral jungle monster patrol + plasma shots
            m.wander_cd -= dt
            if m.wander_cd <= 0.0:
                m.wander_cd = self.rng.uniform(0.9, 1.8)
                ang = self.rng.uniform(0.0, math.tau)
                m.vx, m.vz = math.sin(ang), math.cos(ang)

            spd = 1.65 if m.shielded else 1.4
            nc = m.col + m.vz * spd * dt
            if m.c_min + 0.3 <= nc <= m.c_max - 0.3 and is_walkable_point(self.grid, m.row, nc, MONSTER_RADIUS):
                m.col = nc
            else:
                m.vz = -m.vz
            nr = m.row + m.vx * spd * dt
            if m.r_min + 0.3 <= nr <= m.r_max - 0.3 and is_walkable_point(self.grid, nr, m.col, MONSTER_RADIUS):
                m.row = nr
            else:
                m.vx = -m.vx

            m.shoot_cd -= dt
            if m.shoot_cd <= 0.0:
                target = self._nearest_player_to(m.row, m.col, exclude_team=-2, max_dist=8.5)
                if target:
                    m.shoot_cd = 2.0 if m.shielded else 2.5
                    ang = math.atan2(target.row - m.row, target.col - m.col)
                    orb_spd = 6.6 if m.shielded else 5.6
                    dmg = max(2, int(round(target.power * (0.11 if m.shielded else 0.08))))
                    self._spawn_enemy_orb(-1, m.row, m.col, math.sin(ang) * orb_spd, math.cos(ang) * orb_spd, dmg)
                else:
                    m.shoot_cd = 0.7

        # 3. Step Player Arrows (2 sub-steps for crisp hit detection at 15 Hz)
        survivors: list[PvPProjectile] = []
        sub_dt = dt * 0.5
        for proj in self.projectiles:
            proj.ttl -= dt
            if proj.ttl <= 0.0:
                continue
            destroyed = False
            owner = self.players.get(proj.owner_id)
            for _ in range(2):
                if destroyed:
                    break
                proj.row += proj.vr * sub_dt
                proj.col += proj.vc * sub_dt
                gr, gc = round(proj.row), round(proj.col)
                if gr < 0 or gr >= PVP_GRID_ROWS or gc < 0 or gc >= PVP_GRID_COLS or self.grid[gr][gc] == TILE_WALL:
                    destroyed = True
                    break

                # Hit enemy Citadel Core?
                enemy_team = 1 - proj.team
                cr, cc = CORE_POSITIONS[enemy_team]
                if f"core_{enemy_team}" not in proj.hit_ids and math.hypot(proj.row - cr, proj.col - cc) <= 1.15:
                    proj.hit_ids.add(f"core_{enemy_team}")
                    core_dmg = max(22, int(round(20 + proj.attacker_power * 0.45))) if proj.is_golden else max(14, int(round(12 + proj.attacker_power * 0.28)))
                    self._damage_core(enemy_team, owner, core_dmg, is_golden=proj.is_golden, now=now)
                    destroyed = True
                    break

                # Hit enemy Players?
                for target in self.players.values():
                    if not target.alive or (not target.is_bot and not target.connected) or target.team == proj.team or target.peer_id in proj.hit_ids:
                        continue
                    if math.hypot(proj.row - target.row, proj.col - target.col) <= 0.58:
                        proj.hit_ids.add(target.peer_id)
                        t_eff = self._effective_power(target, now)
                        if proj.is_golden:
                            dmg = max(4, int(round(t_eff * 0.22)))
                        else:
                            ratio = max(0.55, min(2.1, proj.attacker_power / max(1, t_eff)))
                            dmg = max(2, int(round(max(4.0, t_eff * 0.14) * ratio)))
                        self._damage_player(target, owner, dmg, is_golden=proj.is_golden, now=now)
                        proj.pierce_left -= 1
                        if proj.pierce_left <= 0:
                            destroyed = True
                            break
                if destroyed:
                    break

                # Hit Neutral Monsters / Enemy Boss?
                for m in self.monsters.values():
                    if not m.alive or m.team == proj.team or m.id in proj.hit_ids:
                        continue
                    hit_rad = 0.95 if m.is_boss else 0.65
                    if math.hypot(proj.row - m.row, proj.col - m.col) <= hit_rad:
                        proj.hit_ids.add(m.id)
                        if owner is not None:
                            self._damage_monster(m, owner, dmg_hp=2 if proj.is_golden else 1, is_golden=proj.is_golden, now=now)
                        proj.pierce_left -= 1
                        if proj.pierce_left <= 0:
                            destroyed = True
                            break
            if not destroyed:
                survivors.append(proj)
        self.projectiles = survivors

        # 4. Step Neutral/Boss Plasma Orbs
        next_orbs: list[PvPEnemyOrb] = []
        for orb in self.enemy_orbs:
            orb.ttl -= dt
            if orb.ttl <= 0.0:
                continue
            orb.row += orb.vr * dt
            orb.col += orb.vc * dt
            gr, gc = round(orb.row), round(orb.col)
            if gr < 0 or gr >= PVP_GRID_ROWS or gc < 0 or gc >= PVP_GRID_COLS or self.grid[gr][gc] == TILE_WALL:
                continue
            hit_any = False
            for p in self.players.values():
                if not p.alive or (not p.is_bot and not p.connected) or p.team == orb.team:
                    continue
                if math.hypot(orb.row - p.row, orb.col - p.col) <= 0.52:
                    self._damage_player(p, None, orb.damage, is_golden=False, now=now)
                    hit_any = True
                    break
            if not hit_any:
                next_orbs.append(orb)
        self.enemy_orbs = next_orbs

    def _nearest_player_to(
        self,
        row: float,
        col: float,
        *,
        exclude_team: int,
        max_dist: float,
    ) -> Optional[PvPPlayer]:
        best: Optional[PvPPlayer] = None
        best_d = max_dist
        for p in self.players.values():
            if not p.alive or (not p.is_bot and not p.connected) or p.team == exclude_team:
                continue
            d = math.hypot(p.row - row, p.col - col)
            if d < best_d:
                best_d = d
                best = p
        return best

    def _spawn_enemy_orb(
        self,
        team: int,
        row: float,
        col: float,
        vr: float,
        vc: float,
        damage: int,
    ) -> None:
        if len(self.enemy_orbs) >= 50:
            self.enemy_orbs.pop(0)
        self.enemy_orbs.append(
            PvPEnemyOrb(
                id=self._proj_seq,
                team=team,
                row=row,
                col=col,
                vr=vr,
                vc=vc,
                damage=damage,
                ttl=2.2,
            )
        )
        self._proj_seq += 1

    def team_scores(self) -> tuple[int, int]:
        p0 = sum(p.power for p in self.players.values() if p.team == 0 and (p.is_bot or p.connected)) + int(round(self.cores_hp[0] * 0.25))
        p1 = sum(p.power for p in self.players.values() if p.team == 1 and (p.is_bot or p.connected)) + int(round(self.cores_hp[1] * 0.25))
        return (p0, p1)

    def _finish_match(self, winner_team: int, reason: str, now: float) -> None:
        if self.state == "ended":
            return
        self.state = "ended"
        self.winner_team = winner_team
        self.win_reason = reason
        self.match_ended_at = now
        s0, s1 = self.team_scores()

        board = [
            {
                "id": p.peer_id,
                "nick": p.nickname,
                "team": p.team,
                "isBot": p.is_bot,
                "power": p.power,
                "kills": p.kills,
                "deaths": p.deaths,
                "assists": p.assists,
                "mathCorrect": p.math_correct,
                "mathTotal": p.math_total,
                "coreDamage": p.core_damage,
            }
            for p in sorted(self.players.values(), key=lambda x: (x.power + x.kills * 20 + x.math_correct * 12), reverse=True)
        ]

        for pid, p in self.players.items():
            if p.is_bot:
                continue
            self.pending_events.append((
                pid,
                {
                    "t": "match_over",
                    "winnerTeam": winner_team,
                    "reason": reason,
                    "scores": [s0, s1],
                    "coresHp": list(self.cores_hp),
                    "durationMs": int((now - self.match_started_at) * 1000),
                    "scoreboard": board,
                    "recap": p.recap,
                },
            ))

    # ── Compact 15 Hz Snapshot Serialization ──────────────────────────────────

    def build_snapshot(self, now: Optional[float] = None) -> dict[str, Any]:
        now = time.monotonic() if now is None else now
        if self.state == "loading":
            rem = int(round(self.duration_sec))
        elif self.state == "playing":
            rem = max(0, int(round(self.duration_sec - (now - self.match_started_at))))
        else:
            rem = 0
        s0, s1 = self.team_scores()
        bounty_thr = self._bounty_threshold()

        # Player tuple:
        # [id, nick, team, row, col, power, quiver, nova, flags, chanTier, respawnSec]
        # flags bitmask: 1=alive, 2=aura, 4=speed, 8=curse, 16=sacrificeMark, 32=bounty, 64=channeling, 128=isBot
        pl_out: list[list[Any]] = []
        for p in self.players.values():
            if not p.is_bot and not p.connected:
                continue
            flags = 0
            if p.alive:
                flags |= 1
            if now < p.aura_until:
                flags |= 2
            if now < p.speed_until:
                flags |= 4
            if now < p.curse_until:
                flags |= 8
            if now < p.sacrifice_until:
                flags |= 16
            if p.alive and p.power >= bounty_thr:
                flags |= 32
            if p.is_channeling():
                flags |= 64
            if p.is_bot:
                flags |= 128
            resp_rem = max(0.0, round(p.respawn_at - now, 1)) if not p.alive else 0.0
            pl_out.append([
                p.peer_id,
                p.nickname,
                p.team,
                round(p.row, 2),
                round(p.col, 2),
                p.power,
                p.quiver,
                p.nova_charges,
                flags,
                p.channel_tier if p.is_channeling() else 0,
                resp_rem,
            ])

        # Monster tuple: [id, row, col, level, hp, maxHp, flags, team]
        # flags: 1=shielded, 2=isBoss
        mn_out = [
            [
                m.id,
                round(m.row, 2),
                round(m.col, 2),
                m.level,
                m.hp,
                m.max_hp,
                (1 if m.shielded else 0) | (2 if m.is_boss else 0),
                m.team,
            ]
            for m in self.monsters.values()
            if m.alive
        ]

        # Altar tuple: [id, row, col, tier, kindCode, cdSec, contestantCount]
        # kindCode: 0=rune, 1=sacrifice, 2=oracle
        kind_map = {"rune": 0, "sacrifice": 1, "oracle": 2}
        al_out = [
            [
                a.id,
                a.row,
                a.col,
                a.tier,
                kind_map.get(a.kind, 0),
                max(0, int(math.ceil(a.ready_at - now))),
                len(a.contestants),
            ]
            for a in self.altars.values()
        ]

        # Buff tuple: [id, row, col, label, cdSec]
        bf_out = [
            [b.id, b.row, b.col, b.label, max(0, int(math.ceil(b.ready_at - now)))]
            for b in self.buffs.values()
        ]

        # Projectile tuple: [id, row, col, vr, vc, team, isGolden]
        pr_out = [
            [pr.id, round(pr.row, 2), round(pr.col, 2), round(pr.vr, 1), round(pr.vc, 1), pr.team, 1 if pr.is_golden else 0]
            for pr in self.projectiles
        ]

        # Enemy orb tuple: [id, row, col, vr, vc, team]
        ep_out = [
            [o.id, round(o.row, 2), round(o.col, 2), round(o.vr, 1), round(o.vc, 1), o.team]
            for o in self.enemy_orbs
        ]

        fx_out = self.pending_fx[:18]
        self.pending_fx.clear()

        return {
            "t": "snap",
            "tick": self.tick_num,
            "rem": rem,
            "sc": [s0, s1],
            "cores": [
                [self.cores_hp[0], 1 if self._is_core_shielded(0, now) else 0],
                [self.cores_hp[1], 1 if self._is_core_shielded(1, now) else 0],
            ],
            "pl": pl_out,
            "mn": mn_out,
            "al": al_out,
            "bf": bf_out,
            "pr": pr_out,
            "ep": ep_out,
            "fx": fx_out,
        }

    # ── Async Loop & Broadcasting ─────────────────────────────────────────────

    def ensure_loop_running(self) -> None:
        if self._closed:
            return
        if self._loop_task is None or self._loop_task.done():
            self._loop_task = asyncio.create_task(self._run_loop())

    async def _run_loop(self) -> None:
        last_ts = time.monotonic()
        try:
            while not self._closed:
                loop_start = time.monotonic()
                dt = loop_start - last_ts
                last_ts = loop_start

                # Auto-reaper guards (zero orphan tasks / zero RAM leak on VPS!)
                if loop_start - self.created_at >= MAX_ROOM_UPTIME_SEC:
                    break
                if self.human_count() == 0 and (loop_start - self.last_human_seen_at) >= EMPTY_ROOM_REAP_SEC:
                    break
                if self.state == "ended" and self.match_ended_at > 0 and (loop_start - self.match_ended_at) >= POST_MATCH_REAP_SEC:
                    break

                if self.state == "lobby":
                    # Option A Quick Play mini-lobby: group players for ~8s, then launch synchronized loading barrier!
                    if self.auto_start_at > 0.0:
                        if loop_start >= self.auto_start_at or self.human_count() >= self.max_players():
                            self.auto_start_at = 0.0
                            await self.start_match(requester_peer_id=None, wait_for_load=True)
                        elif (loop_start - self.lobby_last_broadcast_at) >= 0.5:
                            self.lobby_last_broadcast_at = loop_start
                            await self.broadcast(self.lobby_payload(loop_start))
                elif self.state == "loading":
                    # Synchronized LoL-style loading barrier: NO bot or monster moves until everyone loads!
                    changed = self._check_loading_barrier(loop_start)
                    if self.loading_countdown_until > 0.0 and loop_start >= self.loading_countdown_until:
                        await self._activate_match_now(loop_start)
                    elif changed or (loop_start - self.loading_last_broadcast_at) >= LOADING_BROADCAST_INTERVAL_SEC:
                        self.loading_last_broadcast_at = loop_start
                        await self.broadcast(self.loading_payload(loop_start))
                elif self.state == "playing":
                    self.step_simulation(dt, now=loop_start)
                    snap = self.build_snapshot(now=loop_start)
                    await self.broadcast(snap)

                # Flush queued targeted / global events
                if self.pending_events:
                    events = self.pending_events[:]
                    self.pending_events.clear()
                    for target_pid, payload in events:
                        if target_pid is None:
                            await self.broadcast(payload)
                        else:
                            await self.send_to(target_pid, payload)

                sleep_for = max(0.005, TICK_DT - (time.monotonic() - loop_start))
                await asyncio.sleep(sleep_for)
        finally:
            self._closed = True
            if self._on_reap:
                self._on_reap(self.room_id)

    async def send_to(self, peer_id: str, payload: dict[str, Any]) -> None:
        fn = self.sockets.get(peer_id)
        if not fn:
            return
        try:
            await asyncio.wait_for(fn(json.dumps(payload, separators=(",", ":"))), timeout=0.35)
        except Exception:
            self.sockets.pop(peer_id, None)

    async def broadcast(self, payload: dict[str, Any]) -> None:
        if not self.sockets:
            return
        serialized = json.dumps(payload, separators=(",", ":"))
        items = list(self.sockets.items())

        async def _safe_send(pid: str, fn: SendFn) -> Optional[str]:
            try:
                await asyncio.wait_for(fn(serialized), timeout=0.35)
                return None
            except Exception:
                return pid

        results = await asyncio.gather(*(_safe_send(pid, fn) for pid, fn in items), return_exceptions=True)
        for res in results:
            if isinstance(res, str):
                self.sockets.pop(res, None)

    def close(self) -> None:
        self._closed = True
        if self._loop_task and not self._loop_task.done():
            self._loop_task.cancel()
