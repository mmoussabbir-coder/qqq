import { createEmptyLevel } from './levelSchema';
import {
  CutsceneSequence,
  LevelData,
  PlacedEntity,
  Rotation,
  TileType,
  WireType,
  WorldData,
  ZoneId,
} from './types';

function makeRoom(id: string, name: string, zone: ZoneId, cols: number, rows: number): LevelData {
  const lvl = createEmptyLevel(name, zone, cols, rows);
  lvl.id = id;
  lvl.isBuiltIn = true;
  lvl.entities = [];
  lvl.hint = '';
  const floorRow = rows - 2;
  for (let c = 1; c < cols - 1; c++) {
    lvl.tiles[floorRow][c] = TileType.SOLID;
  }
  return lvl;
}

function fillTiles(
  lvl: LevelData,
  c0: number,
  r0: number,
  c1: number,
  r1: number,
  tile: TileType,
  rot: Rotation = 0
): void {
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      lvl.tiles[r][c] = tile;
      if (lvl.rotations) lvl.rotations[r][c] = rot;
    }
  }
}

function hOneway(lvl: LevelData, c0: number, c1: number, row: number): void {
  fillTiles(lvl, c0, row, c1, row, TileType.ONEWAY, 0);
}

function hBridgeDeck(lvl: LevelData, c0: number, c1: number, row: number): void {
  fillTiles(lvl, c0, row, c1, row, TileType.BRIDGE_DECK, 0);
}

function openWestDoor(lvl: LevelData, rTop: number, rBot: number, floorRow: number): void {
  for (let r = rTop; r <= rBot; r++) lvl.tiles[r][0] = TileType.AIR;
  lvl.tiles[floorRow][0] = TileType.SOLID;
}

function openEastDoor(lvl: LevelData, rTop: number, rBot: number, floorRow: number): void {
  const last = lvl.cols - 1;
  for (let r = rTop; r <= rBot; r++) lvl.tiles[r][last] = TileType.AIR;
  lvl.tiles[floorRow][last] = TileType.SOLID;
}

function openTopShaft(lvl: LevelData, c0: number, c1: number): void {
  for (let c = c0; c <= c1; c++) lvl.tiles[0][c] = TileType.AIR;
}

function openBottomShaft(lvl: LevelData, c0: number, c1: number): void {
  const last = lvl.rows - 1;
  for (let c = c0; c <= c1; c++) lvl.tiles[last][c] = TileType.AIR;
}

function wireH(lvl: LevelData, c0: number, c1: number, row: number, wt: WireType = WireType.CONDUIT): void {
  const step = c0 <= c1 ? 1 : -1;
  for (let c = c0; step > 0 ? c <= c1 : c >= c1; c += step) {
    lvl.wires[row][c] = wt;
  }
}

function wireV(lvl: LevelData, col: number, r0: number, r1: number, wt: WireType = WireType.CONDUIT): void {
  const step = r0 <= r1 ? 1 : -1;
  for (let r = r0; step > 0 ? r <= r1 : r >= r1; r += step) {
    lvl.wires[r][col] = wt;
  }
}

function addEnt(lvl: LevelData, ent: PlacedEntity): void {
  lvl.entities.push(ent);
}

/**
 * Builds the non-linear 16-room, 6-biome continuous Metroidvania world ("Orbital Citadel"):
 * - Non-linear Hub & Multi-directional Loops (Left, Right, Up, Down) with ZERO room overlaps.
 * - Starts with pure platforming (`gravityFlip: false`) so Act I platforming & puzzles cannot be ceiling-cheesed;
 *   `[F] Gravity Flip` unlocks mid-game inside Gravity Lab R12, inverting exploration across earlier sectors!
 * - 3 consecutive rooms per biome (`THE FALL`, `FROZEN SECTOR`, `MAGNETIC CORE`, `GRAVITY LAB`, `ZERO POINT`) + Finale.
 */
export function createGrandWorld(): WorldData {
  // =========================================================================
  // ACT I · THE FALL (Zone 0 — 3 rooms · Bleu nuit)
  // =========================================================================

  // R1 (44, 52) 24x14 : Sas d'Éveil — Central start with Left (Hangar) & Right (Grand Carrefour) choices
  const r1 = makeRoom('grand_r01_awakening', 'Sas d’Éveil — Station Centrale', 0, 24, 14);
  openWestDoor(r1, 8, 11, 12);
  openEastDoor(r1, 8, 11, 12);
  // Carved bulkheads, structural ribs & mid-height catwalks (max 2-tile jump per step)
  fillTiles(r1, 1, 1, 3, 4, TileType.SOLID);
  fillTiles(r1, 20, 1, 22, 4, TileType.SOLID);
  hOneway(r1, 2, 7, 10);
  hOneway(r1, 16, 21, 10);
  hOneway(r1, 9, 14, 8);
  // High ceiling [F] Gravity Flip vault (rows 1..4, open 2-tile entry cols 8..9 at row 4..5)
  fillTiles(r1, 10, 5, 16, 5, TileType.SOLID);
  fillTiles(r1, 16, 1, 16, 5, TileType.SOLID);
  fillTiles(r1, 8, 1, 8, 3, TileType.SOLID);
  // Decorative floor recess under central spawn catwalk with STICKY pad + Shard
  r1.tiles[12][6] = TileType.STICKY;
  r1.tiles[12][17] = TileType.STICKY;
  r1.tiles[11][12] = TileType.AIR; // clean start tile
  addEnt(r1, { id: 'g01_sp', kind: 'spawn', col: 11, row: 11 });
  addEnt(r1, { id: 'g01_st', kind: 'story_trigger', col: 11, row: 11, cutsceneId: 'cs_citadel_intro' });
  addEnt(r1, { id: 'g01_plh', kind: 'plat_h', col: 10, row: 9 });
  addEnt(r1, { id: 'g01_sen', kind: 'sentinel', col: 19, row: 11, rotation: 0 });
  addEnt(r1, { id: 'g01_sh1', kind: 'shard', col: 4, row: 9 });
  addEnt(r1, { id: 'g01_sh2', kind: 'shard', col: 12, row: 7 });
  addEnt(r1, { id: 'g01_sh3', kind: 'shard', col: 19, row: 9 });
  addEnt(r1, { id: 'g01_msh', kind: 'mega_shard', col: 12, row: 2 });
  r1.hint = 'Q/D ou Flèches : Courir · Espace : Sauter. Explorez à GAUCHE vers le Hangar ou à DROITE vers le Grand Carrefour !';

  // R2 (0, 48) 44x18 : Hangar Ouest — Early Bounce, Crates, Conveyor, Hover Plats, CRACK secret & Pendulum ceiling vault
  const r2 = makeRoom('grand_r02_hangar', 'THE FALL — Hangar Ouest', 0, 44, 18);
  openEastDoor(r2, 12, 15, 16);
  // Bottom-Left loop opening from R6 (cols 8..11): BRIDGE_DECK drop-through walkable at R2 floor 16 + row 17 seam step!
  hBridgeDeck(r2, 8, 11, 16);
  openBottomShaft(r2, 8, 11);
  hBridgeDeck(r2, 8, 11, 17);
  // Top-Right drop shortcut from R11 (cols 30..33): sealed inside R11 until Phase Dash
  openTopShaft(r2, 30, 33);
  // Right half crane yard: Bounce pad (col 35, row 16) -> 4-tile launch onto crane deck row 12
  r2.tiles[16][35] = TileType.BOUNCE;
  r2.rotations![16][35] = 0;
  fillTiles(r2, 26, 12, 33, 12, TileType.CONVEY_R);
  hOneway(r2, 36, 41, 14);
  hOneway(r2, 36, 40, 10);
  fillTiles(r2, 27, 1, 29, 7, TileType.SOLID);
  fillTiles(r2, 35, 1, 42, 4, TileType.SOLID);
  fillTiles(r2, 1, 1, 5, 4, TileType.SOLID);
  // Center cargo bay: Pushable crate + 2-tile steps + moving Hover Platform
  hBridgeDeck(r2, 20, 25, 16);
  fillTiles(r2, 13, 14, 15, 15, TileType.SOLID); // 2-tile step from floor 16
  hOneway(r2, 12, 19, 12); // 2-tile step from row 14
  fillTiles(r2, 16, 16, 18, 16, TileType.CONVEY_L);
  // High Gravity Flip ceiling vault (cols 15..25, rows 1..5) unreachable without [F]
  fillTiles(r2, 15, 6, 24, 6, TileType.SOLID);
  fillTiles(r2, 14, 1, 14, 5, TileType.SOLID);
  r2.tiles[5][18] = TileType.SPIKE;
  r2.rotations![5][18] = 0;
  // Far-left CRACK vault (cols 1..6) for Phase Dash revisit + upper crane shelf
  fillTiles(r2, 6, 10, 6, 11, TileType.SOLID);
  fillTiles(r2, 6, 12, 6, 15, TileType.CRACK);
  fillTiles(r2, 1, 10, 5, 10, TileType.SOLID);
  hOneway(r2, 8, 12, 14);
  hOneway(r2, 7, 10, 8);

  addEnt(r2, { id: 'g02_sp', kind: 'spawn', col: 39, row: 15 });
  addEnt(r2, { id: 'g02_crate', kind: 'crate', col: 23, row: 15 });
  addEnt(r2, { id: 'g02_plh', kind: 'plat_h', col: 10, row: 10 });
  addEnt(r2, { id: 'g02_tur', kind: 'turret', col: 27, row: 11, rotation: 1 });
  addEnt(r2, { id: 'g02_sen', kind: 'sentinel', col: 17, row: 11, rotation: 1 });
  addEnt(r2, { id: 'g02_ala', kind: 'alarm', col: 18, row: 14 });
  addEnt(r2, { id: 'g02_sh1', kind: 'shard', col: 29, row: 11 });
  addEnt(r2, { id: 'g02_sh2', kind: 'shard', col: 16, row: 11 });
  addEnt(r2, { id: 'g02_sh3', kind: 'shard', col: 38, row: 9 });
  addEnt(r2, { id: 'g02_msh1', kind: 'mega_shard', col: 3, row: 14 });
  addEnt(r2, { id: 'g02_msh2', kind: 'mega_shard', col: 21, row: 2 });
  r2.hint = 'Propulseurs et caisses du Hangar Ouest — des brèches cachées attendent Phase Dash [Shift] et Gravity Flip [F].';

  // R3 (68, 40) 26x36 : GRAND CARREFOUR — Central 4-Way Hub (Save #1)
  // Floors & Doors:
  //   West (to R1): global 60..63 => local rows 20..23, floor row 24
  //   East (to R7): global 66..69 => local rows 26..29, floor row 30
  //   South (to R4): row 35, cols 10..14
  //   North (to R10): row 0, cols 10..14 (Gated by Double Jump 3-tile jump + Magnet Beam Plate->E_GATE!)
  const r3 = makeRoom('grand_r03_crossroads', 'THE FALL — Grand Carrefour', 0, 26, 36);
  // Clear default bottom floor and sculpt multi-tier hub
  fillTiles(r3, 1, 34, 24, 34, TileType.AIR);
  openWestDoor(r3, 20, 23, 24);
  openEastDoor(r3, 26, 29, 30);
  openBottomShaft(r3, 10, 14);
  openTopShaft(r3, 10, 14);

  // Main Save Deck at row 24 with suspension bridge over central drop shaft
  fillTiles(r3, 1, 24, 8, 24, TileType.SOLID);
  hBridgeDeck(r3, 9, 16, 24);
  fillTiles(r3, 17, 24, 24, 24, TileType.SOLID);
  // Lower East corridor ledge leading cleanly to Magnetic Core (row 30) & South Frozen descent (row 34)
  // Step row 26 lets players climb back up 28 -> 26 -> 24 with single jump (no early softlock!)
  hOneway(r3, 17, 21, 26);
  hOneway(r3, 10, 15, 28);
  fillTiles(r3, 16, 30, 25, 30, TileType.SOLID);
  fillTiles(r3, 1, 34, 9, 34, TileType.SOLID);
  fillTiles(r3, 15, 34, 24, 34, TileType.SOLID);
  hOneway(r3, 9, 15, 32);

  // Upper Hub Ascent (REQUIRES Double Jump! Smooth 3-tile vertical climbs with generous horizontal overlap)
  hOneway(r3, 4, 8, 22);
  hOneway(r3, 8, 16, 20);
  hOneway(r3, 6, 12, 17); // 20 - 17 = 3 tiles (needs Double Jump)
  hOneway(r3, 12, 19, 14); // 17 - 14 = 3 tiles (needs Double Jump)
  hOneway(r3, 8, 9, 11);
  // Upper North Security Deck (row 10..11) — Magnet Beam Crate-over-Plasma Puzzle opening E_GATE to Gravity Lab!
  fillTiles(r3, 1, 11, 24, 11, TileType.SOLID);
  hBridgeDeck(r3, 10, 12, 11);
  // Plasma moat separating Float Crate alcove (col 4..5) from Plate (col 15, row 10):
  // Low SOLID ceiling across cols 6..8 at row 8 + 3-tile PLASMA floor (cols 6..8, row 10) gives ZERO jump headroom (anti-cheat!),
  // while Magnet Beam [X/V] from col 9 (< 260px) effortlessly floats Float Crate through row 9 onto Plate (15, 10)!
  fillTiles(r3, 6, 10, 8, 10, TileType.PLASMA);
  fillTiles(r3, 1, 6, 5, 6, TileType.SOLID); // Alcove roof (open at col 1..2 up? No, col 1..5 row 6 SOLID, open at cols 7..8 for [F]?)
  fillTiles(r3, 6, 6, 8, 8, TileType.SOLID); // Low ceiling forcing crate magnet pull through row 9
  // North Chimney (cols 10..15, rows 1..10): walls at col 9 & col 16 (rows 1..8) + HORIZONTAL E_GATE sealing row 6 (cols 10..15)!
  fillTiles(r3, 16, 1, 16, 8, TileType.SOLID);
  fillTiles(r3, 9, 1, 9, 8, TileType.SOLID);
  fillTiles(r3, 10, 6, 15, 6, TileType.E_GATE, 1);
  hBridgeDeck(r3, 10, 14, 8);
  hBridgeDeck(r3, 10, 14, 5);
  hBridgeDeck(r3, 10, 14, 2);
  hBridgeDeck(r3, 10, 14, 0); // clean 2-tile seam step up into R10 (and drop back down)!
  // Wire Plate (15, 10) straight up col 15 -> Horizontal E_GATE (15, 6)
  wireV(r3, 15, 10, 6, WireType.CONDUIT);
  // Secret upper-left Gravity Flip alcove above row 6 roof: reachable via [F] through col 17..18 -> over row 5?
  // Open 2-tile vertical chimney at col 1..2? Wait: at col 8, row 6..8 was solid; make col 4..5 row 6..8 AIR and col 2..3 row 10 ONEWAY?
  // Even cleaner: open cols 17..18 secret ceiling path or open col 1..2 at row 6 (unreachable without [F] since floor is row 11, 6 rows below!)
  fillTiles(r3, 1, 1, 8, 5, TileType.AIR);
  r3.tiles[6][2] = TileType.AIR; // Ceiling secret opening 5 tiles above row 11 floor -> needs [F] Gravity Flip!
  r3.tiles[6][3] = TileType.AIR;
  r3.tiles[5][2] = TileType.SPIKE;

  addEnt(r3, { id: 'g03_sp', kind: 'spawn', col: 3, row: 23 });
  addEnt(r3, { id: 'g03_cp', kind: 'checkpoint', col: 5, row: 23 });
  addEnt(r3, { id: 'g03_st', kind: 'story_trigger', col: 7, row: 23, cutsceneId: 'cs_crossroads_hub' });
  addEnt(r3, { id: 'g03_plv', kind: 'plat_v', col: 22, row: 22 });
  addEnt(r3, { id: 'g03_dro', kind: 'drone', col: 13, row: 19 });
  addEnt(r3, { id: 'g03_tur', kind: 'turret', col: 23, row: 28, rotation: 3 });
  addEnt(r3, { id: 'g03_shd', kind: 'shield', col: 19, row: 29, rotation: 3 });
  addEnt(r3, { id: 'g03_plate', kind: 'plate', col: 15, row: 10, rotation: 0 });
  addEnt(r3, { id: 'g03_fcrate', kind: 'float_crate', col: 5, row: 9 });
  addEnt(r3, { id: 'g03_sh1', kind: 'shard', col: 18, row: 29 });
  addEnt(r3, { id: 'g03_sh2', kind: 'shard', col: 6, row: 16 });
  addEnt(r3, { id: 'g03_sh3', kind: 'shard', col: 17, row: 13 });
  addEnt(r3, { id: 'g03_msh', kind: 'mega_shard', col: 4, row: 3 });
  r3.hint = 'Carrefour Central : descendez au SUD (Frozen) ou filez à l’EST (Magnetic) — ou montez au NORD avec Double Jump + Magnet !';

  // =========================================================================
  // ACT I · BRANCHE A — FROZEN SECTOR (Zone 2 — 3 rooms · Bas -> Gauche -> Haut Loop)
  // =========================================================================

  // R4 (68, 76) 26x24 : Puits Glaciaire — Vertical Cryo Cavern + CRACK Ice Cache + Wall Spikes + Elevator
  // Connections: Top from R3 (cols 10..14), West to R5 (rows 18..21, floor 22), East from R9 (rows 18..21, floor 22)
  const r4 = makeRoom('grand_r04_puits', 'FROZEN SECTOR — Puits Glaciaire', 2, 26, 24);
  openTopShaft(r4, 10, 14);
  openWestDoor(r4, 18, 21, 22);
  openEastDoor(r4, 18, 21, 22);
  // Top bulkhead arch
  fillTiles(r4, 1, 1, 8, 4, TileType.SOLID);
  fillTiles(r4, 16, 1, 24, 4, TileType.SOLID);
  // Descending icy shelves (BRIDGE_DECK in vertical entry chute so dropping down works cleanly!)
  hBridgeDeck(r4, 9, 15, 3);
  hBridgeDeck(r4, 10, 15, 6);
  fillTiles(r4, 4, 9, 9, 9, TileType.ICE);
  fillTiles(r4, 16, 12, 22, 12, TileType.ICE);
  hOneway(r4, 10, 14, 14);
  fillTiles(r4, 4, 16, 9, 16, TileType.ICE);
  hOneway(r4, 13, 18, 18);
  hOneway(r4, 8, 12, 20);
  // Hidden Phase Dash CRACK Ice Alcove on left wall (cols 1..4, rows 11..15)
  fillTiles(r4, 1, 11, 4, 11, TileType.SOLID);
  fillTiles(r4, 4, 12, 4, 15, TileType.CRACK);
  // Wall spikes accenting mid ice shaft
  r4.tiles[8][1] = TileType.SPIKE;
  r4.rotations![8][1] = 1;
  r4.tiles[14][24] = TileType.SPIKE;
  r4.rotations![14][24] = 3;
  // Icy floor spikes in center pit (2 tiles only, hop cleanly across via row 20 platform)
  fillTiles(r4, 10, 21, 14, 21, TileType.SPIKE);
  // Secret upper-right [F] pocket
  fillTiles(r4, 19, 6, 24, 6, TileType.ONEWAY);

  addEnt(r4, { id: 'g04_sp', kind: 'spawn', col: 12, row: 2 });
  addEnt(r4, { id: 'g04_st', kind: 'story_trigger', col: 12, row: 2, cutsceneId: 'cs_frozen_arrival' });
  addEnt(r4, { id: 'g04_plv', kind: 'plat_v', col: 15, row: 9 });
  addEnt(r4, { id: 'g04_lens', kind: 'lens', col: 19, row: 11 });
  addEnt(r4, { id: 'g04_tur', kind: 'turret', col: 1, row: 16, rotation: 1 });
  addEnt(r4, { id: 'g04_sen', kind: 'sentinel', col: 21, row: 21, rotation: 3 });
  addEnt(r4, { id: 'g04_sh1', kind: 'shard', col: 6, row: 8 });
  addEnt(r4, { id: 'g04_sh2', kind: 'shard', col: 16, row: 17 });
  addEnt(r4, { id: 'g04_msh', kind: 'mega_shard', col: 22, row: 5 });
  addEnt(r4, { id: 'g04_msh2', kind: 'mega_shard', col: 2, row: 14 });
  r4.hint = 'Puits Glaciaire : attention à la glace glissante. À gauche : Bassin Englouti ; à droite : retour depuis Magnetic Core.';

  // R5 (22, 82) 46x18 : Bassin Englouti — Cryo Freeze [E] + 22-tile Frozen Lake + Ceiling Spikes (Anti-Cheat!)
  // Connections: East (cols 45, rows 12..15, floor 16), West (col 0, rows 12..15, floor 16)
  const r5 = makeRoom('grand_r05_basin', 'FROZEN SECTOR — Bassin Englouti', 2, 46, 18);
  openEastDoor(r5, 12, 15, 16);
  openWestDoor(r5, 12, 15, 16);
  // Huge Deep Water Basin across center (cols 8..28, rows 14..16)
  fillTiles(r5, 8, 14, 28, 16, TileType.WATER);
  fillTiles(r5, 8, 17, 28, 17, TileType.SOLID);
  // Anti-cheat downward ceiling spikes above water lake so later Gravity Flip can't cheese across empty water
  for (let c = 9; c <= 27; c += 2) {
    r5.tiles[1][c] = TileType.SPIKE;
    r5.rotations![1][c] = 2;
  }
  // Ice shores
  fillTiles(r5, 1, 14, 7, 16, TileType.ICE);
  fillTiles(r5, 29, 14, 34, 16, TileType.ICE);
  fillTiles(r5, 35, 16, 44, 16, TileType.SOLID);
  // Right-side Cryo Climbing Gallery (each step 2 tiles: 16 -> 14 -> 12 -> 10 -> 8)
  fillTiles(r5, 39, 14, 43, 14, TileType.ICE);
  hOneway(r5, 33, 37, 12);
  fillTiles(r5, 38, 10, 43, 10, TileType.ICE);
  // Upper Cryo Catwalk cantilevering out over the lake to Mod: Cryo Freeze [E]
  hOneway(r5, 19, 36, 8);
  fillTiles(r5, 19, 8, 23, 8, TileType.ICE);
  // Anti-cheat cryogenic baffle wall (cols 11..16, rows 1..11): forces walking across frozen WATER (row 14) on rows 12..13!
  // Zero gap above baffle, so jumping/gliding from the upper catwalk across the lake without Cryo Freeze [E] is impossible!
  fillTiles(r5, 11, 1, 16, 11, TileType.SOLID);
  fillTiles(r5, 17, 1, 19, 6, TileType.SOLID);
  // Right-side secret CRACK vault (rows 4..9, cols 40..44) for Phase Dash revisit
  fillTiles(r5, 40, 4, 44, 4, TileType.SOLID);
  r5.tiles[5][40] = TileType.SOLID;
  fillTiles(r5, 40, 6, 40, 9, TileType.CRACK);
  // Safe icy Shard perch on right edge of frozen lake (accessible once frozen)
  fillTiles(r5, 22, 12, 24, 12, TileType.ICE);

  addEnt(r5, { id: 'g05_sp', kind: 'spawn', col: 42, row: 15 });
  addEnt(r5, { id: 'g05_freeze', kind: 'ability_pickup', col: 21, row: 7, abilityKey: 'freeze' });
  addEnt(r5, { id: 'g05_manta', kind: 'manta', col: 15, row: 15 });
  addEnt(r5, { id: 'g05_manta2', kind: 'manta', col: 25, row: 15 });
  addEnt(r5, { id: 'g05_plh', kind: 'plat_h', col: 28, row: 11 });
  addEnt(r5, { id: 'g05_sen', kind: 'sentinel', col: 37, row: 15, rotation: 3 });
  addEnt(r5, { id: 'g05_tur', kind: 'turret', col: 39, row: 1, rotation: 2 });
  addEnt(r5, { id: 'g05_sh1', kind: 'shard', col: 23, row: 11 });
  addEnt(r5, { id: 'g05_sh2', kind: 'shard', col: 4, row: 13 });
  addEnt(r5, { id: 'g05_sh3', kind: 'shard', col: 35, row: 7 });
  addEnt(r5, { id: 'g05_msh', kind: 'mega_shard', col: 43, row: 8 });
  r5.hint = 'Escalade la galerie Est pour prendre Cryo Freeze [E], puis gèle l’eau et file à GAUCHE vers l’Observatoire !';

  // R6 (0, 66) 22x34 : Observatoire Câblé — Save #2 + Tube Circuit + Mid Bridge Circuit + Double Jump + Loop Up
  // Connections: East (col 21, rows 28..31, floor row 32), Top (cols 8..11 -> R2 bottom loop!)
  const r6 = makeRoom('grand_r06_observatory', 'FROZEN SECTOR — Observatoire Câblé', 2, 22, 34);
  openEastDoor(r6, 28, 31, 32);
  openTopShaft(r6, 8, 11);

  // Lower atrium (floor row 32)
  fillTiles(r6, 1, 27, 20, 27, TileType.SOLID);
  fillTiles(r6, 1, 27, 5, 27, TileType.AIR); // Elevator shaft on far left cols 1..5
  // Vertical E_GATE at col 6 sealing the left elevator!
  fillTiles(r6, 6, 28, 6, 31, TileType.E_GATE, 0);
  // Electric Circuit Puzzle across floor row 31: SOURCE(14) -> CONDUIT(13) -> TUBE_STRAIGHT(12) -> CONDUIT(11) -> CAPACITOR(10) -> CONDUIT(9..7) -> E_GATE(6)
  r6.wires[31][14] = WireType.SOURCE;
  r6.wires[31][13] = WireType.CONDUIT;
  r6.wires[31][12] = WireType.TUBE_STRAIGHT;
  r6.rotations![31][12] = 1; // vertical -> rotate 1x with [C] / Right-Click to connect horizontally!
  r6.wires[31][11] = WireType.CONDUIT;
  r6.wires[31][10] = WireType.CAPACITOR;
  wireH(r6, 7, 9, 31, WireType.CONDUIT);

  // Left Elevator Climb behind E_GATE: Bounce pad (col 3, row 32) -> 4-tile jump to row 28, then 2-tile climb to row 14
  r6.tiles[32][3] = TileType.BOUNCE;
  r6.rotations![32][3] = 0;
  hOneway(r6, 2, 5, 28);
  hOneway(r6, 1, 4, 26);
  fillTiles(r6, 6, 24, 11, 24, TileType.ICE);
  hOneway(r6, 13, 19, 22);
  fillTiles(r6, 7, 20, 12, 20, TileType.SOLID);
  // Bonus Mid-Tower Elbow Tube (90-degree turn!) -> Energy Bridge secret at cols 2..6, row 20 (holding Mega Shard!)
  fillTiles(r6, 2, 20, 6, 20, TileType.BRIDGE);
  r6.wires[18][9] = WireType.SOURCE;
  r6.wires[19][9] = WireType.TUBE_ELBOW;
  r6.rotations![19][9] = 0; // starts UP+RIGHT -> rotate to rot=3 (LEFT+UP) via [C] to power left to BRIDGE!
  wireH(r6, 6, 8, 19, WireType.CONDUIT);
  r6.wires[20][6] = WireType.CONDUIT;
  hOneway(r6, 2, 6, 18);
  fillTiles(r6, 8, 16, 14, 16, TileType.ICE);
  // Double Jump Shrine Deck (row 14, cols 13..20): passable ONEWAY cols 12..14 so climbing from row 16 never bumps!
  hOneway(r6, 12, 14, 14);
  fillTiles(r6, 15, 14, 20, 14, TileType.SOLID);

  // Upper Chimney (REQUIRES Double Jump! 14->11 = 3 tiles, 11->8 = 3 tiles, 8->5 = 3 tiles, 5->3 = 2 tiles!)
  hOneway(r6, 5, 10, 11);
  hOneway(r6, 12, 17, 8);
  hOneway(r6, 4, 9, 5);
  hOneway(r6, 12, 17, 3);
  hBridgeDeck(r6, 8, 11, 0); // clean top landing seam step into R2 Hangar Ouest!
  fillTiles(r6, 1, 1, 7, 1, TileType.SOLID);
  fillTiles(r6, 17, 1, 20, 1, TileType.SOLID);
  // Top Escape Hatch E_GATE (cols 8..11, row 1) wired from local SOURCE -> SWITCH on upper shelf (col 14, row 2)
  fillTiles(r6, 8, 1, 11, 1, TileType.E_GATE, 1);
  r6.wires[2][15] = WireType.SOURCE;
  r6.wires[2][14] = WireType.SWITCH;
  wireH(r6, 12, 13, 2, WireType.CONDUIT);
  r6.wires[1][12] = WireType.CONDUIT;

  addEnt(r6, { id: 'g06_sp', kind: 'spawn', col: 19, row: 31 });
  addEnt(r6, { id: 'g06_cp', kind: 'checkpoint', col: 17, row: 31 });
  addEnt(r6, { id: 'g06_sho', kind: 'shooter', col: 18, row: 21, rotation: 3 });
  addEnt(r6, { id: 'g06_dro', kind: 'drone', col: 9, row: 18 });
  addEnt(r6, { id: 'g06_plv', kind: 'plat_v', col: 15, row: 18 });
  addEnt(r6, { id: 'g06_dj', kind: 'ability_pickup', col: 16, row: 13, abilityKey: 'doubleJump' });
  addEnt(r6, { id: 'g06_sh1', kind: 'shard', col: 9, row: 23 });
  addEnt(r6, { id: 'g06_sh2', kind: 'shard', col: 14, row: 7 });
  addEnt(r6, { id: 'g06_sh3', kind: 'shard', col: 7, row: 10 });
  addEnt(r6, { id: 'g06_msh', kind: 'mega_shard', col: 3, row: 19 });
  addEnt(r6, { id: 'g06_msh2', kind: 'mega_shard', col: 3, row: 25 });
  r6.hint = 'Pivote le Tube [C], alimente la porte, prends Double Jump [Space] et ouvre le sas Nord !';

  // =========================================================================
  // ACT I · BRANCHE B — MAGNETIC CORE (Zone 3 — 3 rooms · Droite -> Bas -> Gauche Loop)
  // =========================================================================

  // R7 (94, 58) 58x14 : Couloir d'Induction
  // Connections: West (col 0, rows 8..11, floor 12 <- R3), Bottom chute (cols 36..40 -> R8), Right Express Shaft (cols 53..56)
  const r7 = makeRoom('grand_r07_induction', 'MAGNETIC CORE — Couloir d’Induction', 3, 58, 14);
  openWestDoor(r7, 8, 11, 12);
  openBottomShaft(r7, 36, 40);
  // Isolated Express Shaft on far right (cols 53..56) partitioned by thick solid wall (cols 50..52)
  fillTiles(r7, 50, 1, 52, 12, TileType.SOLID);
  openTopShaft(r7, 53, 56);
  openBottomShaft(r7, 53, 56);
  fillTiles(r7, 53, 12, 56, 12, TileType.AIR);
  fillTiles(r7, 54, 1, 55, 12, TileType.ANTIGRAV);

  // Act I Induction Track (cols 1..49)
  fillTiles(r7, 1, 1, 6, 4, TileType.SOLID);
  // Plasma basin 1 with Conveyor & Crumble bridge
  fillTiles(r7, 8, 12, 18, 12, TileType.PLASMA);
  fillTiles(r7, 8, 13, 18, 13, TileType.SOLID);
  fillTiles(r7, 9, 10, 12, 10, TileType.CONVEY_R);
  fillTiles(r7, 14, 10, 16, 10, TileType.FALL);
  // Central induction forge platform + Sticky Brake Pad + upper Bounce Pad resting on forge deck
  fillTiles(r7, 19, 11, 24, 12, TileType.SOLID);
  r7.tiles[11][20] = TileType.STICKY;
  r7.tiles[10][21] = TileType.BOUNCE;
  r7.rotations![10][21] = 0;
  hOneway(r7, 16, 23, 6);
  fillTiles(r7, 17, 1, 22, 2, TileType.SOLID);
  // Plasma basin 2 with Reverse Conveyor + Crumble stones + Moving Hover Ferry
  fillTiles(r7, 25, 12, 35, 12, TileType.PLASMA);
  fillTiles(r7, 25, 13, 35, 13, TileType.SOLID);
  fillTiles(r7, 26, 10, 28, 10, TileType.FALL);
  fillTiles(r7, 30, 10, 33, 10, TileType.CONVEY_L);
  // Drop chute deck (cols 36..40 open down into R8; side ledge cols 41..49 with Tube/Bridge Treasure)
  fillTiles(r7, 36, 12, 40, 12, TileType.AIR);
  hOneway(r7, 36, 40, 10);
  fillTiles(r7, 41, 11, 49, 12, TileType.SOLID);
  r7.tiles[11][41] = TileType.STICKY;
  hOneway(r7, 43, 48, 7);

  addEnt(r7, { id: 'g07_sp', kind: 'spawn', col: 3, row: 11 });
  addEnt(r7, { id: 'g07_st', kind: 'story_trigger', col: 5, row: 11, cutsceneId: 'cs_magnetic_core' });
  addEnt(r7, { id: 'g07_plh', kind: 'plat_h', col: 15, row: 8 });
  addEnt(r7, { id: 'g07_tur', kind: 'turret', col: 18, row: 3, rotation: 2 });
  addEnt(r7, { id: 'g07_jmp', kind: 'jumper', col: 23, row: 10 });
  addEnt(r7, { id: 'g07_coil', kind: 'coil', col: 47, row: 10 });
  addEnt(r7, { id: 'g07_pen', kind: 'pendulum', col: 44, row: 2 });
  addEnt(r7, { id: 'g07_sh1', kind: 'shard', col: 11, row: 9 });
  addEnt(r7, { id: 'g07_sh2', kind: 'shard', col: 46, row: 6 });
  addEnt(r7, { id: 'g07_sh3', kind: 'shard', col: 31, row: 9 });
  addEnt(r7, { id: 'g07_msh', kind: 'mega_shard', col: 20, row: 5 });
  r7.hint = 'Couloir d’Induction : maîtrisez les tapis et dalles fragiles, puis plongez dans la Fonderie Magnet !';

  // R8 (122, 72) 34x28 : Fonderie Magnet — Magnet Beam [X/V] + Crate-Plate-E_Gate Key Vault + Key Door to R9
  // Connections: Top (cols 8..12 <- R7), West (col 0, rows 22..25, floor 26 -> R9), Right Express Shaft (cols 25..28)
  const r8 = makeRoom('grand_r08_foundry', 'MAGNETIC CORE — Fonderie Magnet', 3, 34, 28);
  openTopShaft(r8, 8, 12);
  openWestDoor(r8, 22, 25, 26);
  // Isolated Express Shaft on right (cols 25..28) behind wall cols 23..24
  fillTiles(r8, 23, 1, 24, 26, TileType.SOLID);
  openTopShaft(r8, 25, 28);
  openBottomShaft(r8, 25, 28);
  fillTiles(r8, 25, 26, 28, 26, TileType.AIR);
  fillTiles(r8, 26, 1, 27, 26, TileType.ANTIGRAV);

  // Staggered descent in Main Foundry (cols 1..22)
  hBridgeDeck(r8, 7, 13, 3);
  fillTiles(r8, 1, 6, 9, 6, TileType.SOLID);
  fillTiles(r8, 14, 7, 22, 7, TileType.CONVEY_L);
  r8.tiles[7][14] = TileType.STICKY;
  hOneway(r8, 8, 13, 10);
  fillTiles(r8, 2, 13, 10, 13, TileType.SOLID);
  // Secret upper-left Gravity Flip furnace loft (cols 1..5, rows 1..4)
  hOneway(r8, 2, 5, 4);
  // Middle-right altar holding Mod: Magnet Beam [X/V]
  fillTiles(r8, 15, 14, 22, 14, TileType.SOLID);
  hOneway(r8, 11, 14, 16);

  // Lower Magnet Puzzle Floor (row 26, cols 1..22):
  //   ALL climbable with single jump (2-tile steps: 26->24->22->20->18->16->14!) so no softlock before Double Jump!
  //   Key Vault on right (cols 16..22, rows 22..25) sealed by E_GATE at col 16!
  //   Float Crate chamber directly above vault (cols 15..22, rows 18..20) over PLASMA trough (cols 14..15, row 20)
  //   with a reachable perch at col 13 row 21 (< 280px reach for Magnet Beam [X/V]) to pull Float Crate onto Plate (col 11, row 25)!
  fillTiles(r8, 13, 21, 22, 21, TileType.SOLID);
  fillTiles(r8, 14, 20, 15, 20, TileType.PLASMA); // Kills Nova if jumping inside chute; crates ignore plasma!
  fillTiles(r8, 15, 17, 22, 17, TileType.SOLID);
  // 2-tile climbing steps up/down on left & center while leaving col 11 vertically clear above Plate (11, 25):
  hOneway(r8, 5, 9, 24);
  hOneway(r8, 7, 10, 22);
  hOneway(r8, 13, 14, 19);
  hOneway(r8, 14, 16, 14);
  fillTiles(r8, 16, 22, 16, 25, TileType.E_GATE, 0);
  // Pressure Plate (11, 25) wired via CONDUIT right along floor row 25 -> E_GATE (16, 25)
  wireH(r8, 11, 16, 25, WireType.CONDUIT);
  // Key Door guarding West Exit (col 3, rows 22..25) so player earns Security Key via Magnet Beam first!
  fillTiles(r8, 3, 18, 3, 21, TileType.SOLID);
  fillTiles(r8, 3, 22, 3, 25, TileType.KEY_DOOR, 0);
  fillTiles(r8, 1, 18, 12, 18, TileType.SOLID);

  addEnt(r8, { id: 'g08_sp', kind: 'spawn', col: 10, row: 2 });
  addEnt(r8, { id: 'g08_beam', kind: 'ability_pickup', col: 19, row: 13, abilityKey: 'magnet' });
  addEnt(r8, { id: 'g08_plv', kind: 'plat_v', col: 14, row: 11 });
  addEnt(r8, { id: 'g08_mag', kind: 'magnet', col: 6, row: 12 });
  addEnt(r8, { id: 'g08_cut', kind: 'cutter', col: 18, row: 6, rotation: 0 });
  addEnt(r8, { id: 'g08_tur', kind: 'turret', col: 1, row: 11, rotation: 1 });
  addEnt(r8, { id: 'g08_plate', kind: 'plate', col: 11, row: 25, rotation: 0 });
  addEnt(r8, { id: 'g08_fcrate', kind: 'float_crate', col: 17, row: 19 });
  addEnt(r8, { id: 'g08_key', kind: 'key', col: 20, row: 25 });
  addEnt(r8, { id: 'g08_sh1', kind: 'shard', col: 4, row: 5 });
  addEnt(r8, { id: 'g08_sh2', kind: 'shard', col: 8, row: 23 });
  addEnt(r8, { id: 'g08_msh', kind: 'mega_shard', col: 5, row: 12 });
  addEnt(r8, { id: 'g08_msh2', kind: 'mega_shard', col: 3, row: 2 });
  r8.hint = 'Récupère Magnet Beam [X/V], attire la caisse flottante sur la plaque pour libérer la Clé, puis file à l’Ouest !';

  // R9 (94, 82) 28x18 : Galerie des Conduits — Magnet Beam + Bridge Chasm back to R4 Puits Glaciaire
  // Connections: East (col 27, rows 12..15, floor 16 <- R8), West (col 0, rows 12..15, floor 16 -> R4)
  const r9 = makeRoom('grand_r09_conduits', 'MAGNETIC CORE — Galerie des Conduits', 3, 28, 18);
  openEastDoor(r9, 12, 15, 16);
  openWestDoor(r9, 12, 15, 16);
  // Central Plasma chasm (cols 8..19) with raised deck (rows 14..15, cols 4..7 and cols 20..23)
  // leaving cols 1..3 and 24..26 flush at floor row 16 so East/West doorways enter cleanly!
  fillTiles(r9, 4, 14, 7, 15, TileType.SOLID);
  fillTiles(r9, 20, 14, 23, 15, TileType.SOLID);
  r9.tiles[14][7] = TileType.STICKY;
  r9.tiles[14][20] = TileType.STICKY;
  fillTiles(r9, 8, 16, 19, 16, TileType.PLASMA);
  fillTiles(r9, 8, 14, 19, 14, TileType.BRIDGE);
  hOneway(r9, 2, 4, 14); // clean 2-tile step up from West entry floor 16
  hOneway(r9, 23, 25, 14); // clean 2-tile step up from East entry floor 16

  // Zero-G magnetic pocket above plasma (cols 14..19, rows 6..11) holding Float Crate well inside 360px reach!
  fillTiles(r9, 14, 6, 19, 11, TileType.ANTIGRAV);
  fillTiles(r9, 9, 1, 19, 4, TileType.SOLID);
  // Plate at (col 22, row 13) wired to Bridge (cols 19..8, row 14)
  wireH(r9, 22, 19, 13, WireType.CONDUIT);
  r9.wires[14][19] = WireType.CONDUIT;
  // Upper optional Gravity Flip ceiling shard perch
  fillTiles(r9, 2, 5, 6, 5, TileType.ONEWAY);

  addEnt(r9, { id: 'g09_sp', kind: 'spawn', col: 25, row: 15 });
  addEnt(r9, { id: 'g09_plate', kind: 'plate', col: 22, row: 13, rotation: 0 });
  addEnt(r9, { id: 'g09_fcrate', kind: 'float_crate', col: 18, row: 10 });
  addEnt(r9, { id: 'g09_glv', kind: 'glaive', col: 14, row: 10, rotation: 3 });
  addEnt(r9, { id: 'g09_coil', kind: 'coil', col: 5, row: 13 });
  addEnt(r9, { id: 'g09_blk', kind: 'blinker', col: 24, row: 10 });
  addEnt(r9, { id: 'g09_sh1', kind: 'shard', col: 14, row: 12 });
  addEnt(r9, { id: 'g09_sh2', kind: 'shard', col: 24, row: 5 });
  addEnt(r9, { id: 'g09_msh', kind: 'mega_shard', col: 4, row: 4 });
  r9.hint = 'Attire la caisse du champ Zero-G sur la plaque [X] pour activer le pont et boucler vers le Puits Glaciaire !';

  // =========================================================================
  // ACT II · GRAVITY LAB (Zone 1 — 3 rooms · Nord -> Ouest -> Nord -> Est · Unlocks [F]!)
  // =========================================================================

  // R10 (46, 26) 48x14 : Galerie des Sauts — Double Jump Chasms + Phase Dash [Shift] + CRACK Gate
  // Connections: Bottom-Right (cols 32..36 <- R3), West (col 0, rows 8..11, floor 12 -> R11)
  const r10 = makeRoom('grand_r10_galerie', 'GRAVITY LAB — Galerie des Sauts', 1, 48, 14);
  openBottomShaft(r10, 32, 36);
  openWestDoor(r10, 8, 11, 12);

  // Clear bottom floor around shaft & plasma pits; add row 12 seam step so R3->R10 is <= 2 tiles per step!
  fillTiles(r10, 32, 12, 36, 12, TileType.AIR);
  hBridgeDeck(r10, 32, 36, 12);
  hBridgeDeck(r10, 32, 36, 10);
  // Right wing (cols 37..46): bonus Jumper + Sticky combat platform & CRACK treasure niche
  fillTiles(r10, 38, 12, 46, 12, TileType.SOLID);
  hOneway(r10, 40, 44, 8);
  fillTiles(r10, 43, 1, 46, 4, TileType.SOLID);
  fillTiles(r10, 43, 5, 43, 7, TileType.CRACK);
  fillTiles(r10, 43, 8, 46, 8, TileType.SOLID);
  // Mid-Right Double Jump Crumble Gauntlet (moving LEFT! cols 24..31)
  fillTiles(r10, 26, 12, 31, 12, TileType.PLASMA);
  fillTiles(r10, 27, 9, 29, 9, TileType.FALL);
  // Central Shrine Deck holding Mod: Phase Dash [Shift] (cols 18..25)
  fillTiles(r10, 18, 10, 25, 12, TileType.SOLID);
  hOneway(r10, 19, 24, 6);
  fillTiles(r10, 24, 8, 25, 8, TileType.ONEWAY);
  // Left Mandatory Phase Dash Chasm (8 tiles plasma cols 10..17, requires Double Jump + Dash [Shift]!)
  fillTiles(r10, 10, 12, 17, 12, TileType.PLASMA);
  // West Landing & full-height CRACK Wall (col 7, rows 7..11) — MUST dash [Shift] to reach R11!
  fillTiles(r10, 1, 12, 9, 12, TileType.SOLID);
  r10.tiles[12][9] = TileType.STICKY;
  fillTiles(r10, 1, 1, 14, 6, TileType.SOLID);
  fillTiles(r10, 7, 7, 7, 11, TileType.CRACK);

  addEnt(r10, { id: 'g10_sp', kind: 'spawn', col: 34, row: 9 });
  addEnt(r10, { id: 'g10_st', kind: 'story_trigger', col: 31, row: 9, cutsceneId: 'cs_dash_wing' });
  addEnt(r10, { id: 'g10_plh', kind: 'plat_h', col: 14, row: 9 });
  addEnt(r10, { id: 'g10_jmp', kind: 'jumper', col: 41, row: 11 });
  addEnt(r10, { id: 'g10_shd', kind: 'shield', col: 21, row: 9, rotation: 1 });
  addEnt(r10, { id: 'g10_dash', kind: 'ability_pickup', col: 22, row: 5, abilityKey: 'dash' });
  addEnt(r10, { id: 'g10_sen', kind: 'sentinel', col: 4, row: 11, rotation: 1 });
  addEnt(r10, { id: 'g10_sh1', kind: 'shard', col: 28, row: 8 });
  addEnt(r10, { id: 'g10_sh2', kind: 'shard', col: 45, row: 6 });
  addEnt(r10, { id: 'g10_msh', kind: 'mega_shard', col: 41, row: 7 });
  r10.hint = 'Saute vers l’Ouest, prends Phase Dash [Shift] et pulvérise la cloison fissurée vers la Tour Anti-G !';

  // R11 (22, 12) 24x36 : Tour Anti-G — Vertical Zero-G Ascent + Shortcut Hatch down to R2 Hangar Ouest
  // Connections: East-Mid (col 23, rows 22..25, floor 26 <- R10), Bottom (cols 8..11 -> R2), East-Top (col 23, rows 6..9, floor 10 -> R12)
  const r11 = makeRoom('grand_r11_tour', 'GRAVITY LAB — Tour Anti-G', 1, 24, 36);
  fillTiles(r11, 1, 34, 22, 34, TileType.AIR);
  openEastDoor(r11, 22, 25, 26);
  openEastDoor(r11, 6, 9, 10);
  openBottomShaft(r11, 8, 11);

  // Entry balcony (floor row 26): SOLID left/mid, ONEWAY drop on Right (cols 17..20) into Lower Shortcut Chamber!
  fillTiles(r11, 1, 26, 16, 26, TileType.SOLID);
  hOneway(r11, 17, 20, 26);
  fillTiles(r11, 21, 26, 23, 26, TileType.SOLID);
  // Lower Shortcut Side Chamber (rows 27..34) descending to Hangar Ouest R2:
  // Drop on RIGHT (cols 17..20), Phase Dash LEFT through CRACK wall (col 14), flip SWITCH (12, 33) -> opens E_GATE!
  fillTiles(r11, 1, 34, 7, 34, TileType.SOLID);
  fillTiles(r11, 12, 34, 22, 34, TileType.SOLID);
  fillTiles(r11, 14, 27, 14, 29, TileType.SOLID);
  fillTiles(r11, 14, 30, 14, 33, TileType.CRACK);
  fillTiles(r11, 8, 34, 11, 34, TileType.E_GATE, 1); // Opened by SWITCH inside at (12, 33)
  r11.wires[33][13] = WireType.SOURCE;
  r11.wires[33][12] = WireType.SWITCH;
  r11.wires[34][12] = WireType.CONDUIT;
  hOneway(r11, 16, 20, 32);
  hOneway(r11, 16, 20, 30);
  hOneway(r11, 16, 20, 28);

  // Main Vertical Zero-G Tower Climb (rows 25 -> 10!):
  // Full sealed divider at row 18 + vertical 1-tile-thick CRACK gate (col 12, rows 14..17) inside full Zero-G!
  fillTiles(r11, 4, 10, 19, 23, TileType.ANTIGRAV);
  fillTiles(r11, 1, 18, 9, 18, TileType.SOLID);
  fillTiles(r11, 12, 18, 22, 18, TileType.SOLID); // Opening up from lower bay is cols 10..11!
  fillTiles(r11, 12, 10, 12, 13, TileType.SOLID);
  fillTiles(r11, 12, 14, 12, 17, TileType.CRACK); // Dash RIGHT [Shift] in Zero-G to enter upper East chamber!
  fillTiles(r11, 1, 10, 11, 10, TileType.SOLID);
  r11.tiles[14][4] = TileType.BOUNCE;
  r11.rotations![14][4] = 0;
  fillTiles(r11, 14, 10, 23, 10, TileType.SOLID); // Top East exit deck to R12!
  r11.tiles[10][13] = TileType.ONEWAY;
  r11.rotations![10][13] = 0;
  hOneway(r11, 13, 18, 12);
  hOneway(r11, 11, 14, 24); // easy climb back up from row 26 -> Zero-G!

  addEnt(r11, { id: 'g11_sp', kind: 'spawn', col: 20, row: 25 });
  addEnt(r11, { id: 'g11_hor', kind: 'horizon', col: 14, row: 11 });
  addEnt(r11, { id: 'g11_blk', kind: 'blinker', col: 17, row: 9 });
  addEnt(r11, { id: 'g11_shd', kind: 'shield', col: 17, row: 25, rotation: 3 });
  addEnt(r11, { id: 'g11_sh1', kind: 'shard', col: 6, row: 21 });
  addEnt(r11, { id: 'g11_sh2', kind: 'shard', col: 4, row: 9 });
  addEnt(r11, { id: 'g11_msh', kind: 'mega_shard', col: 3, row: 33 });
  r11.hint = 'Tour Anti-G : traverse les poches Zero-G en brisant les cloisons [Shift] jusqu’au Sanctuaire au sommet !';

  // R12 (46, 6) 42x18 : Sanctuaire de Gravité — CLIMAX ACTE II : UNLOCK [F] GRAVITY FLIP!
  // Connections: West (col 0, rows 12..15, floor 16 <- R11), East CEILING Exit (col 41, rows 2..5, ceiling deck row 1 -> R13)
  const r12 = makeRoom('grand_r12_sanctuaire', 'GRAVITY LAB — Sanctuaire de Gravité', 1, 42, 18);
  openWestDoor(r12, 12, 15, 16);
  // East exit is AT THE CEILING (rows 1..5 open flush with row 0 ceiling hull!): cols 25..29 remain OPEN chimney up to row 1,
  // while cols 30..41 form the upper inverted tunnel floor (row 6) above the lower SPIKE pit!
  openEastDoor(r12, 1, 5, 6);
  fillTiles(r12, 30, 6, 41, 6, TileType.SOLID);
  // Central Gravity Shrine Pedestal (cols 17..23)
  fillTiles(r12, 17, 15, 23, 15, TileType.SOLID);
  hOneway(r12, 8, 13, 12);
  // Spike trench across right lower floor (cols 26..40) — must flip [F] at cols 25..29 onto ceiling!
  fillTiles(r12, 26, 15, 40, 15, TileType.SPIKE);
  // Ceiling architecture stops at col 24 so cols 25..41 ceiling runway (row 1) is wide open!
  fillTiles(r12, 1, 1, 24, 3, TileType.SOLID);
  hBridgeDeck(r12, 31, 35, 4); // Optional ceiling-walk platform on inverted path

  addEnt(r12, { id: 'g12_sp', kind: 'spawn', col: 4, row: 15 });
  addEnt(r12, { id: 'g12_st', kind: 'story_trigger', col: 15, row: 15, cutsceneId: 'cs_gravity_unlocked' });
  addEnt(r12, { id: 'g12_grav', kind: 'ability_pickup', col: 20, row: 14, abilityKey: 'gravityFlip' });
  addEnt(r12, { id: 'g12_tet', kind: 'tether', col: 11, row: 14 });
  addEnt(r12, { id: 'g12_lat', kind: 'lattice', col: 29, row: 10 });
  addEnt(r12, { id: 'g12_tur', kind: 'turret', col: 36, row: 5, rotation: 0 });
  addEnt(r12, { id: 'g12_sh1', kind: 'shard', col: 10, row: 11 });
  addEnt(r12, { id: 'g12_msh', kind: 'mega_shard', col: 32, row: 2 });
  r12.hint = 'DÉBLOCAGE [F] GRAVITY FLIP ! Inverse la gravité pour marcher au plafond et sortir par l’Est !';

  // =========================================================================
  // ACT III · ZERO POINT (Zone 4 — 3 rooms · Est -> Bas -> Boss Abyssal)
  // =========================================================================

  // R13 (88, 6) 52x18 : Quai des Portails — [F] Gravity Flip + Portals A1<->A2 + Switch A/B + Slow Time [Q]
  // Connections: West Ceiling Entrance (col 0, rows 2..5, floor 6 <- R12), Bottom-Right Shaft (cols 38..42 -> R14)
  const r13 = makeRoom('grand_r13_portals', 'ZERO POINT — Quai des Portails', 4, 52, 18);
  openWestDoor(r13, 1, 5, 6);
  openBottomShaft(r13, 38, 42);
  fillTiles(r13, 38, 16, 42, 16, TileType.AIR);

  // Entry shelf & inverted spike hazard forcing gravity toggle back DOWN
  fillTiles(r13, 1, 6, 6, 6, TileType.SOLID);
  for (let c = 10; c <= 16; c += 2) {
    r13.tiles[1][c] = TileType.SPIKE;
    r13.rotations![1][c] = 2;
  }
  // Lower deck (cols 7..20, row 11) with Switch Trigger + sealed SWITCH_A gate (rows 1..6 SOLID above!) protecting PORTAL_A #1
  fillTiles(r13, 7, 11, 20, 11, TileType.SOLID);
  fillTiles(r13, 1, 15, 6, 15, TileType.SPIKE);
  r13.tiles[10][13] = TileType.SWITCH_TRIG; // Step/hit to toggle SWITCH_A off!
  fillTiles(r13, 16, 1, 16, 6, TileType.SOLID);
  fillTiles(r13, 16, 7, 16, 10, TileType.SWITCH_A);
  r13.tiles[10][18] = TileType.PORTAL_A;
  r13.rotations![10][18] = 0;

  // Enclosed Slow Time Chamber (cols 22..33, rows 2..8): col 21 sealed floor-to-ceiling so PORTAL_A warp is mandatory!
  fillTiles(r13, 21, 1, 21, 16, TileType.SOLID);
  fillTiles(r13, 22, 8, 34, 8, TileType.SOLID);
  r13.tiles[3][23] = TileType.PORTAL_A; // Ceiling warp arrival!
  r13.rotations![3][23] = 2;
  r13.tiles[7][30] = TileType.SWITCH_TRIG;
  // Door out of chamber (col 33, rows 4..7) blocked by SWITCH_B until SWITCH_TRIG turns ON!
  fillTiles(r13, 33, 1, 33, 3, TileType.SOLID);
  fillTiles(r13, 33, 4, 33, 7, TileType.SWITCH_B);

  // Right Chrono Gauntlet (cols 34..50): Slow Time [Q] across Cutter, Blinker, Glaive & Crumble Bridge over Plasma!
  fillTiles(r13, 34, 11, 35, 11, TileType.SOLID); // safe landing outside SWITCH_B
  fillTiles(r13, 35, 13, 38, 13, TileType.PLASMA);
  fillTiles(r13, 35, 14, 38, 14, TileType.SOLID);
  fillTiles(r13, 35, 10, 38, 10, TileType.FALL);
  fillTiles(r13, 40, 10, 44, 10, TileType.FALL);
  fillTiles(r13, 45, 11, 50, 16, TileType.SOLID);
  hBridgeDeck(r13, 39, 44, 14); // Clean drop-through chute into R14 (no plasma in shaft cols 39..42!)
  // Optional inverted Mega Shard ceiling bay above right deck (cols 43..50) + PORTAL_B Warps!
  // PORTAL_B #1 at (47, 10) <-> PORTAL_B #2 at (38, 2) ceiling vault!
  fillTiles(r13, 36, 5, 45, 5, TileType.SOLID);
  fillTiles(r13, 46, 1, 50, 5, TileType.AIR);
  r13.tiles[10][48] = TileType.PORTAL_B;
  r13.rotations![10][48] = 0;
  r13.tiles[3][38] = TileType.PORTAL_B;
  r13.rotations![3][38] = 2;
  hBridgeDeck(r13, 43, 48, 4);

  addEnt(r13, { id: 'g13_sp', kind: 'spawn', col: 3, row: 4 });
  addEnt(r13, { id: 'g13_slow', kind: 'ability_pickup', col: 27, row: 6, abilityKey: 'slowTime' });
  addEnt(r13, { id: 'g13_plh', kind: 'plat_h', col: 39, row: 11 });
  addEnt(r13, { id: 'g13_cut', kind: 'cutter', col: 10, row: 10, rotation: 0 });
  addEnt(r13, { id: 'g13_blk', kind: 'blinker', col: 37, row: 9 });
  addEnt(r13, { id: 'g13_glv', kind: 'glaive', col: 44, row: 6, rotation: 3 });
  addEnt(r13, { id: 'g13_hor', kind: 'horizon', col: 42, row: 2 });
  addEnt(r13, { id: 'g13_sh1', kind: 'shard', col: 19, row: 15 });
  addEnt(r13, { id: 'g13_sh2', kind: 'shard', col: 41, row: 3 });
  addEnt(r13, { id: 'g13_msh', kind: 'mega_shard', col: 48, row: 2 });
  r13.hint = 'Bascule le Switch [C], traverse le Portail A pour prendre Slow Time [A/Q], puis descends vers le Réseau Neural !';

  // R14 (118, 24) 36x34 : Réseau Neural — Neural Hack [H] Sealed Server Room opening Express Shaft E_GATE!
  // Connections: Top (cols 8..12 <- R13), Bottom-Right Express Shaft (cols 29..32 -> R7 -> R8 -> R15)
  const r14 = makeRoom('grand_r14_neural', 'ZERO POINT — Réseau Neural', 4, 36, 34);
  openTopShaft(r14, 8, 12);
  openBottomShaft(r14, 29, 32);

  // Upper descent decks + Neural Hack Dais
  hBridgeDeck(r14, 7, 13, 3);
  fillTiles(r14, 1, 7, 10, 7, TileType.SOLID);
  fillTiles(r14, 12, 10, 20, 10, TileType.SOLID); // Neural Hack Dais (col 16, row 9)
  hOneway(r14, 3, 9, 13);
  fillTiles(r14, 1, 18, 16, 18, TileType.SOLID);
  hOneway(r14, 18, 21, 21); // Hacking observation perch flush against col 22 wall (< 200px from Drone!)
  hOneway(r14, 14, 17, 23);
  hOneway(r14, 14, 17, 25); // 2-tile climb steps up to Hacking perch!
  fillTiles(r14, 1, 26, 17, 26, TileType.SOLID);
  r14.tiles[26][5] = TileType.BOUNCE;
  r14.rotations![26][5] = 0;

  // Sealed Server Chamber (cols 23..34, rows 12..25): 100% walled off from Nova by SOLID col 22 & floor row 26!
  // Nova stands near col 20..21 (< 285px range!), presses [H] to pilot Drone D-02 inside!
  fillTiles(r14, 22, 12, 22, 27, TileType.SOLID);
  fillTiles(r14, 23, 12, 34, 12, TileType.SOLID);
  fillTiles(r14, 23, 26, 34, 26, TileType.SOLID);
  // Bonus hidden CRACK cache inside Server Room (col 28, rows 13..18) smashable by Drone Cyan Shot!
  fillTiles(r14, 28, 13, 28, 15, TileType.SOLID);
  fillTiles(r14, 28, 16, 28, 19, TileType.CRACK);
  fillTiles(r14, 28, 20, 28, 25, TileType.SOLID);

  // Express Shaft Seal: VERTICAL E_GATE at col 28 (rows 28..31) blocking shaft entry (cols 29..32)!
  fillTiles(r14, 23, 27, 34, 27, TileType.SOLID);
  fillTiles(r14, 33, 28, 33, 32, TileType.SOLID);
  fillTiles(r14, 28, 28, 28, 31, TileType.E_GATE, 0);
  fillTiles(r14, 29, 32, 32, 32, TileType.AIR);
  fillTiles(r14, 1, 32, 28, 32, TileType.SOLID);
  // Server Wiring: SOURCE(26, 19) -> SWITCH(26, 20) -> CONDUIT -> CAPACITOR(26, 23) -> CONDUIT down to E_GATE!
  r14.wires[19][26] = WireType.SOURCE;
  r14.wires[20][26] = WireType.SWITCH;
  wireV(r14, 26, 21, 29, WireType.CONDUIT);
  r14.wires[23][26] = WireType.CAPACITOR;
  wireH(r14, 26, 28, 29, WireType.CONDUIT);

  addEnt(r14, { id: 'g14_sp', kind: 'spawn', col: 10, row: 2 });
  addEnt(r14, { id: 'g14_st', kind: 'story_trigger', col: 14, row: 9, cutsceneId: 'cs_neural_vault' });
  addEnt(r14, { id: 'g14_hack', kind: 'ability_pickup', col: 16, row: 9, abilityKey: 'hacking' });
  addEnt(r14, { id: 'g14_plv', kind: 'plat_v', col: 11, row: 15 });
  addEnt(r14, { id: 'g14_ala', kind: 'alarm', col: 19, row: 6 });
  addEnt(r14, { id: 'g14_dro', kind: 'drone', col: 24, row: 20 });
  addEnt(r14, { id: 'g14_sho', kind: 'shooter', col: 25, row: 25, rotation: 1 });
  addEnt(r14, { id: 'g14_tet', kind: 'tether', col: 8, row: 25 });
  addEnt(r14, { id: 'g14_shd', kind: 'shield', col: 10, row: 25, rotation: 3 });
  addEnt(r14, { id: 'g14_drg', kind: 'dredge', col: 19, row: 31, rotation: 0 });
  addEnt(r14, { id: 'g14_sh1', kind: 'shard', col: 6, row: 12 });
  addEnt(r14, { id: 'g14_sh2', kind: 'shard', col: 5, row: 22 });
  addEnt(r14, { id: 'g14_msh', kind: 'mega_shard', col: 32, row: 18 });
  r14.hint = 'Prends Neural Hack [H], approche la salle serveurs, pirate le Drone (ou presse [E]/[A/Q]) et active le Switch [C] / tir !';

  // R15 (136, 100) 20x14 : Sanctuaire Avant-Boss — Save #3 + Express Shaft Landing
  // Connections: Top Express Shaft (cols 11..14 <- R8), West (col 0, rows 8..11, floor 12 -> R16)
  const r15 = makeRoom('grand_r15_sanctuary', 'ZERO POINT — Sanctuaire du Noyau', 4, 20, 14);
  openTopShaft(r15, 11, 14);
  openWestDoor(r15, 8, 11, 12);
  // Gentle Zero-G cushion pad breaking Express Shaft fall (also lets Nova fly up with [F] anytime!)
  fillTiles(r15, 11, 3, 14, 10, TileType.ANTIGRAV);
  hOneway(r15, 5, 10, 8);
  // Secret inverted ceiling shard alcove on top-left
  fillTiles(r15, 2, 1, 7, 4, TileType.AIR);
  fillTiles(r15, 8, 1, 10, 5, TileType.SOLID);

  addEnt(r15, { id: 'g15_sp', kind: 'spawn', col: 12, row: 11 });
  addEnt(r15, { id: 'g15_cp', kind: 'checkpoint', col: 7, row: 11 });
  addEnt(r15, { id: 'g15_sh1', kind: 'shard', col: 4, row: 11 });
  addEnt(r15, { id: 'g15_sh2', kind: 'shard', col: 7, row: 7 });
  addEnt(r15, { id: 'g15_msh', kind: 'mega_shard', col: 4, row: 2 });
  r15.hint = 'Dernier Sanctuaire (Sauvegarde #3) : préparez-vous avant d’entrer à GAUCHE dans la Cathédrale Souveraine !';

  // =========================================================================
  // FINALE · THE COLLAPSE (Zone 5 — 1 Boss Cathedral)
  // =========================================================================

  // R16 (86, 100) 50x26 : Cathédrale Souveraine — Sentinel Prime Ω-01 + Anti-Cheat Sealed Exit Gate
  // Connections: East Balcony (col 49, rows 8..11, balcony floor 12 <- R15); Top (y=100) 100% sealed!
  const r16 = makeRoom('grand_r16_boss', 'THE COLLAPSE — Cathédrale Souveraine', 5, 50, 26);
  openEastDoor(r16, 8, 11, 12);
  // Balcony entry (cols 40..48, row 12) + 3-tile step down/up to main arena floor (row 24)
  fillTiles(r16, 40, 12, 49, 12, TileType.SOLID);
  hOneway(r16, 36, 39, 15);
  hOneway(r16, 39, 43, 18);
  hOneway(r16, 36, 39, 21);
  // Sculpted cathedral corner pillars + Gothic upper crystal ribs
  fillTiles(r16, 1, 1, 6, 5, TileType.SOLID);
  fillTiles(r16, 43, 1, 48, 5, TileType.SOLID);
  fillTiles(r16, 14, 1, 16, 3, TileType.SOLID);
  fillTiles(r16, 32, 1, 34, 3, TileType.SOLID);
  // Elevated tactical combat decks (bridges & high central [F] perch + corner sticky anchors)
  hBridgeDeck(r16, 12, 18, 18);
  hBridgeDeck(r16, 29, 35, 18);
  hOneway(r16, 19, 28, 11);
  hOneway(r16, 9, 13, 13);
  hOneway(r16, 34, 38, 13);
  r16.tiles[24][11] = TileType.STICKY;
  r16.tiles[24][36] = TileType.STICKY;
  // Sealed Exit Core Chamber (cols 1..6, rows 19..23): E_GATE at col 6, WireType.SWITCH locked inside at col 2!
  // Defeating Sentinel Prime Ω-01 automatically flips WireType.SWITCH -> opens E_GATE -> victory Exit!
  fillTiles(r16, 1, 18, 6, 18, TileType.SOLID);
  fillTiles(r16, 6, 19, 6, 23, TileType.E_GATE, 0);
  r16.wires[20][1] = WireType.SOURCE;
  r16.wires[20][2] = WireType.SWITCH;
  wireH(r16, 3, 6, 20, WireType.CONDUIT);

  addEnt(r16, { id: 'g16_sp', kind: 'spawn', col: 46, row: 11 });
  addEnt(r16, { id: 'g16_st', kind: 'story_trigger', col: 41, row: 11, cutsceneId: 'cs_boss_awakening' });
  addEnt(r16, { id: 'g16_boss', kind: 'boss', col: 21, row: 23 });
  addEnt(r16, { id: 'g16_sh1', kind: 'shard', col: 11, row: 12 });
  addEnt(r16, { id: 'g16_sh2', kind: 'shard', col: 36, row: 12 });
  addEnt(r16, { id: 'g16_exit', kind: 'exit', col: 3, row: 23 });
  r16.hint = 'Affrontement Final : terrasse Sentinel Prime Ω-01 pour désactiver le sceau du Portail de Sortie à l’Ouest !';

  // =========================================================================
  // CUTSCENES (Global coordinates in continuous space; room1 minCol=0, minRow=6)
  // Remember camera steps use level-relative cols/rows ONLY if authored globally,
  // or better: we avoid hardcoded wrong global coords and center smoothly!
  // =========================================================================
  const cutscenes: CutsceneSequence[] = [
    {
      id: 'cs_citadel_intro',
      title: '01 — Éveil dans la Citadelle',
      steps: [
        {
          id: 'c1_1',
          type: 'title_card',
          kicker: 'ACTE I · THE FALL',
          title: 'ORBITAL CITADEL',
          subtitle: '16 Salles interconnectées — Systèmes gravitationnels hors ligne',
          zone: 0,
          durationSec: 2.2,
        },
        {
          id: 'c1_2',
          type: 'actor',
          action: 'walk',
          targetCol: 58,
          facing: 1,
          durationSec: 0.7,
        },
        {
          id: 'c1_3',
          type: 'dialogue',
          speaker: 'ai',
          name: 'STATION AI · HELIOS',
          mood: 'alert',
          text: 'Réveil d’urgence, NOVA-09. Tous vos modules sont hors ligne — vous n’avez que vos propulseurs de course et de saut.',
        },
        {
          id: 'c1_4',
          type: 'dialogue',
          speaker: 'nova',
          name: 'NOVA-09',
          mood: 'calm',
          text: 'À l’Ouest se trouve le Hangar, à l’Est le Grand Carrefour et deux ailes profondes. Direction le cœur de la station !',
        },
      ],
    },
    {
      id: 'cs_crossroads_hub',
      title: '02 — Le Grand Carrefour',
      steps: [
        {
          id: 'c2_1',
          type: 'dialogue',
          speaker: 'system',
          name: 'CARTOGRAPHIE CENTRALE',
          mood: 'calm',
          text: 'Jonction multi-niveaux détectée. Explorez librement le Bassin Cryo (Sud) et la Fonderie Magnet (Est) dans l’ordre de votre choix !',
        },
        {
          id: 'c2_2',
          type: 'dialogue',
          speaker: 'nova',
          name: 'NOVA-09',
          mood: 'calm',
          text: 'L’accès Nord vers le Gravity Lab exige Double Jump et Magnet Beam. Allons récupérer les deux ailes !',
        },
      ],
    },
    {
      id: 'cs_frozen_arrival',
      title: '02B — Aile Cryogénique',
      steps: [
        {
          id: 'cfa_1',
          type: 'title_card',
          kicker: 'AILE SUD-OUEST · FROZEN SECTOR',
          title: 'FROZEN SECTOR',
          subtitle: 'Conduits Cryogéniques & Bassin Englouti',
          zone: 2,
          durationSec: 1.8,
        },
        {
          id: 'cfa_2',
          type: 'dialogue',
          speaker: 'ai',
          name: 'STATION AI · HELIOS',
          mood: 'calm',
          text: 'Température sous zéro. Cherchez Cryo Freeze [E] au-dessus du grand bassin pour figer les flots mortels.',
        },
      ],
    },
    {
      id: 'cs_magnetic_core',
      title: '02C — Cœur Magnétique',
      steps: [
        {
          id: 'cmc_1',
          type: 'title_card',
          kicker: 'AILE EST · MAGNETIC CORE',
          title: 'MAGNETIC CORE',
          subtitle: 'Anneau d’Induction & Fonderie Thermique',
          zone: 3,
          durationSec: 1.8,
        },
        {
          id: 'cmc_2',
          type: 'dialogue',
          speaker: 'ai',
          name: 'STATION AI · HELIOS',
          mood: 'alert',
          text: 'Attention aux tapis d’induction et dalles instables. Le module Magnet Beam [X/V] vous attend au fond de la Fonderie.',
        },
      ],
    },
    {
      id: 'cs_dash_wing',
      title: '03 — Acte II : Gravity Lab',
      steps: [
        {
          id: 'c3_1',
          type: 'title_card',
          kicker: 'ACTE II · GRAVITY LAB',
          title: 'AILES SUPÉRIEURES',
          subtitle: 'Modules Cinétiques & Anomalies Zero-G',
          zone: 1,
          durationSec: 1.9,
        },
        {
          id: 'c3_2',
          type: 'dialogue',
          speaker: 'ai',
          name: 'STATION AI · HELIOS',
          mood: 'calm',
          text: 'Bravo pour votre ascension. Localisez Phase Dash [Shift] dans cette galerie pour forcer la Tour Anti-G et son Sanctuaire !',
        },
      ],
    },
    {
      id: 'cs_gravity_unlocked',
      title: '04 — Sanctuaire de Gravité',
      steps: [
        {
          id: 'c4_1',
          type: 'title_card',
          kicker: 'POINT DE BASCULE',
          title: 'GRAVITY FLIP [F]',
          subtitle: 'Le plafond devient votre nouveau sol',
          zone: 1,
          durationSec: 2.0,
        },
        {
          id: 'c4_2',
          type: 'dialogue',
          speaker: 'nova',
          name: 'NOVA-09',
          mood: 'alert',
          text: 'Module [F] Gravity Flip restauré ! Ce passage bloqué mène au plafond vers Zero Point… et toutes les voûtes du début me sont enfin ouvertes !',
        },
      ],
    },
    {
      id: 'cs_neural_vault',
      title: '05 — Acte III : Réseau Neural',
      steps: [
        {
          id: 'c5_1',
          type: 'title_card',
          kicker: 'ACTE III · ZERO POINT',
          title: 'RÉSEAU NEURAL',
          subtitle: 'Salle Serveurs Isolée · Puits Express du Noyau',
          zone: 4,
          durationSec: 1.8,
        },
        {
          id: 'c5_2',
          type: 'dialogue',
          speaker: 'ai',
          name: 'STATION AI · HELIOS',
          mood: 'alert',
          text: 'Le Puits Express vers le Boss est scellé depuis l’intérieur de la salle serveurs. Prenez Neural Hack [H] et prenez le contrôle du Drone !',
        },
      ],
    },
    {
      id: 'cs_boss_awakening',
      title: '06 — Finale : Sentinel Prime Ω-01',
      steps: [
        {
          id: 'c6_1',
          type: 'title_card',
          kicker: 'THE COLLAPSE · AFFRONTEMENT FINAL',
          title: 'SENTINEL PRIME Ω-01',
          subtitle: 'Gardien Souverain de la Citadelle',
          zone: 5,
          durationSec: 2.0,
        },
        {
          id: 'c6_2',
          type: 'dialogue',
          speaker: 'sentinel',
          name: 'SENTINEL PRIME Ω-01',
          mood: 'corrupted',
          text: 'UNITÉ NOVA-09 DÉTECTÉE AU NOYAU ABYSSAL. VERROUILLAGE DU PORTAIL DE SORTIE. ÉLIMINATION IMMINENTE.',
        },
      ],
    },
  ];

  return {
    id: 'world_starter_citadel',
    name: 'Orbital Citadel — Grand World',
    startRoomId: r1.id,
    startAbilities: {
      gravityFlip: false,
      dash: false,
      freeze: false,
      slowTime: false,
      magnet: false,
      doubleJump: false,
      hacking: false,
    },
    rooms: [
      { level: r1, worldCol: 44, worldRow: 52 },
      { level: r2, worldCol: 0, worldRow: 48 },
      { level: r3, worldCol: 68, worldRow: 40 },
      { level: r4, worldCol: 68, worldRow: 76 },
      { level: r5, worldCol: 22, worldRow: 82 },
      { level: r6, worldCol: 0, worldRow: 66 },
      { level: r7, worldCol: 94, worldRow: 58 },
      { level: r8, worldCol: 122, worldRow: 72 },
      { level: r9, worldCol: 94, worldRow: 82 },
      { level: r10, worldCol: 46, worldRow: 26 },
      { level: r11, worldCol: 22, worldRow: 12 },
      { level: r12, worldCol: 46, worldRow: 6 },
      { level: r13, worldCol: 88, worldRow: 6 },
      { level: r14, worldCol: 118, worldRow: 24 },
      { level: r15, worldCol: 136, worldRow: 100 },
      { level: r16, worldCol: 86, worldRow: 100 },
    ],
    cutscenes,
    isBuiltIn: true,
    updatedAt: Date.now(),
  };
}
