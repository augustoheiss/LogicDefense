"""
Logic Ascension PvP — Canonical Symmetric 25×43 Arena Map
=========================================================
Exact horizontal symmetry across `col = 21` (`(r, c) <-> (r, 42 - c)`):
  - Team 0 (Solar ☀️ — Left): Base & Core at (12, 3), Tier 1 farm courtyard
  - Team 1 (Obsidian 🔮 — Right): Base & Core at (12, 39), Tier 1 farm courtyard
  - North & South Jungles: Tier 2 runes, Neutral Monster camps, Buff Relics (×1.5)
  - Contested Flanks: Tier 3 runes, Shielded Guardians, Sacrifice Altars (×½ -> ×3)
  - Central Oracle Sanctum (12, 21): Tier 4 Legendary Oracle Event Altar!
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

PVP_GRID_ROWS = 25
PVP_GRID_COLS = 43
MID_ROW = 12
MID_COL = 21

# Numeric tile codes for compact wire transfer:
# 0 = WALL, 1 = FLOOR, 2 = SOLAR_BASE, 3 = OBSIDIAN_BASE, 4 = ORACLE_SANCTUM
TILE_WALL = 0
TILE_FLOOR = 1
TILE_SOLAR_BASE = 2
TILE_OBSIDIAN_BASE = 3
TILE_ORACLE_SANCTUM = 4


@dataclass(frozen=True)
class AltarSpec:
    id: str
    row: int
    col: int
    tier: int          # 1, 2, 3, 4
    kind: str          # 'rune' | 'sacrifice' | 'oracle'
    respawn_sec: float
    initial_delay_sec: float = 0.0


@dataclass(frozen=True)
class BuffSpec:
    id: str
    row: int
    col: int
    multiplier: float
    label: str
    respawn_sec: float


@dataclass(frozen=True)
class MonsterCampSpec:
    id: str
    row: int
    col: int
    base_level: int
    max_hp: int
    shielded: bool
    r_min: int
    r_max: int
    c_min: int
    c_max: int
    respawn_sec: float


CORE_POSITIONS: dict[int, tuple[float, float]] = {
    0: (12.0, 3.0),   # Solar Core
    1: (12.0, 39.0),  # Obsidian Core
}

SPAWN_POINTS: dict[int, tuple[tuple[float, float], ...]] = {
    0: ((12.0, 2.0), (10.0, 2.0), (14.0, 2.0), (9.0, 4.0), (15.0, 4.0)),
    1: ((12.0, 40.0), (10.0, 40.0), (14.0, 40.0), (9.0, 38.0), (15.0, 38.0)),
}

# Symmetric tactical cover walls (left half col <= 20; mirrored automatically to 42 - c)
_LEFT_WALLS: tuple[tuple[int, int], ...] = (
    # Base courtyard protective gates (wide 3-row openings North, Center, South)
    (7, 5), (7, 6), (8, 7),
    (17, 5), (17, 6), (16, 7),
    # Lane dividers between North / Mid / South lanes with wide 3-col archways
    (8, 12), (8, 13), (8, 14),
    (16, 12), (16, 13), (16, 14),
    # Cover pillars inside North & South combat arenas
    (4, 9), (4, 15),
    (20, 9), (20, 15),
    # Sanctum outer framing pillars (keeps wide 5-row approach into center!)
    (8, 18), (8, 19),
    (16, 18), (16, 19),
    # Mid lane edge cover blocks (keeps rows 10..14 wide-open runways from spawn!)
    (9, 12), (15, 12),
)


def build_pvp_grid() -> list[list[int]]:
    grid = [[TILE_FLOOR for _ in range(PVP_GRID_COLS)] for _ in range(PVP_GRID_ROWS)]

    # Outer fortress walls
    for r in range(PVP_GRID_ROWS):
        grid[r][0] = TILE_WALL
        grid[r][PVP_GRID_COLS - 1] = TILE_WALL
    for c in range(PVP_GRID_COLS):
        grid[0][c] = TILE_WALL
        grid[PVP_GRID_ROWS - 1][c] = TILE_WALL

    # Zone floor tints (Bases + Central Sanctum)
    for r in range(8, 17):
        for c in range(1, 7):
            grid[r][c] = TILE_SOLAR_BASE
            grid[r][PVP_GRID_COLS - 1 - c] = TILE_OBSIDIAN_BASE

    for r in range(9, 16):
        for c in range(18, 25):
            grid[r][c] = TILE_ORACLE_SANCTUM

    # Place symmetric walls & tactical cover pillars
    for r, c in _LEFT_WALLS:
        grid[r][c] = TILE_WALL
        grid[r][PVP_GRID_COLS - 1 - c] = TILE_WALL

    return grid


ALTAR_SPECS: tuple[AltarSpec, ...] = (
    # 🟢 Tier 1 — Base Safe Farming (fast 10s respawn)
    AltarSpec("t1_s_n", 9, 6, 1, "rune", 10.0),
    AltarSpec("t1_s_m", 12, 7, 1, "rune", 10.0),
    AltarSpec("t1_s_s", 15, 6, 1, "rune", 10.0),
    AltarSpec("t1_o_n", 9, 36, 1, "rune", 10.0),
    AltarSpec("t1_o_m", 12, 35, 1, "rune", 10.0),
    AltarSpec("t1_o_s", 15, 36, 1, "rune", 10.0),
    # 🔵 Tier 2 — Lanes & Jungle (15s respawn)
    AltarSpec("t2_s_n", 3, 11, 2, "rune", 15.0),
    AltarSpec("t2_s_m", 12, 13, 2, "rune", 15.0),
    AltarSpec("t2_s_s", 21, 11, 2, "rune", 15.0),
    AltarSpec("t2_o_n", 3, 31, 2, "rune", 15.0),
    AltarSpec("t2_o_m", 12, 29, 2, "rune", 15.0),
    AltarSpec("t2_o_s", 21, 31, 2, "rune", 15.0),
    # 🟣 Tier 3 — Contested Flanks (22s respawn)
    AltarSpec("t3_s_n", 5, 17, 3, "rune", 22.0),
    AltarSpec("t3_s_s", 19, 17, 3, "rune", 22.0),
    AltarSpec("t3_o_n", 5, 25, 3, "rune", 22.0),
    AltarSpec("t3_o_s", 19, 25, 3, "rune", 22.0),
    # 💀 Sacrifice Altars on exact centerline (×½ now -> ×3 on solve!, 32s respawn)
    AltarSpec("sac_n", 3, 21, 3, "sacrifice", 32.0, initial_delay_sec=8.0),
    AltarSpec("sac_s", 21, 21, 3, "sacrifice", 32.0, initial_delay_sec=8.0),
    # 🟡 Central Oracle Legendary Altar (Tier 4, 42s respawn, first unlock at 20s)
    AltarSpec("oracle_c", 12, 21, 4, "oracle", 42.0, initial_delay_sec=20.0),
)

BUFF_SPECS: tuple[BuffSpec, ...] = (
    BuffSpec("buff_s_n", 6, 11, 1.5, "×1.5", 35.0),
    BuffSpec("buff_s_s", 18, 11, 1.5, "×1.5", 35.0),
    BuffSpec("buff_o_n", 6, 31, 1.5, "×1.5", 35.0),
    BuffSpec("buff_o_s", 18, 31, 1.5, "×1.5", 35.0),
)

MONSTER_CAMP_SPECS: tuple[MonsterCampSpec, ...] = (
    # North & South unshielded jungle camps (fast farm + plasma skirmish)
    MonsterCampSpec("mon_s_n", 3, 14, 14, 4, False, 1, 7, 10, 18, 24.0),
    MonsterCampSpec("mon_o_n", 3, 28, 14, 4, False, 1, 7, 24, 32, 24.0),
    MonsterCampSpec("mon_s_s", 21, 14, 14, 4, False, 17, 23, 10, 18, 24.0),
    MonsterCampSpec("mon_o_s", 21, 28, 14, 4, False, 17, 23, 24, 32, 24.0),
    # Mid-flank Shielded Guardians guarding approaches to the Oracle Sanctum
    MonsterCampSpec("mon_s_mid", 12, 16, 28, 6, True, 9, 15, 13, 19, 30.0),
    MonsterCampSpec("mon_o_mid", 12, 26, 28, 6, True, 9, 15, 23, 29, 30.0),
)

STATIC_PVP_GRID: list[list[int]] = build_pvp_grid()


def is_walkable_point(grid: list[list[int]], row: float, col: float, radius: float = 0.24) -> bool:
    for dr in (-radius, radius):
        for dc in (-radius, radius):
            gr = round(row + dr)
            gc = round(col + dc)
            if gr < 0 or gr >= PVP_GRID_ROWS or gc < 0 or gc >= PVP_GRID_COLS:
                return False
            if grid[gr][gc] == TILE_WALL:
                return False
    return True


def is_in_team_base(team: int, row: float, col: float) -> bool:
    if not (8.0 <= row <= 16.0):
        return False
    return col <= 5.5 if team == 0 else col >= 36.5


def serialize_static_map() -> dict[str, Any]:
    return {
        "rows": PVP_GRID_ROWS,
        "cols": PVP_GRID_COLS,
        "grid": STATIC_PVP_GRID,
        "cores": [
            {"team": 0, "row": CORE_POSITIONS[0][0], "col": CORE_POSITIONS[0][1]},
            {"team": 1, "row": CORE_POSITIONS[1][0], "col": CORE_POSITIONS[1][1]},
        ],
    }
