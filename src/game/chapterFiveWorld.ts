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
import { createEmptyLevel } from './levelSchema';

// ============================================================================
// CHAPTER V — ZÉRO ABSOLU (24 Écrans · Ascension 3-Niveaux · Cryo × Chrono)
// ============================================================================
// A full-scale, 24-room precision platforming odyssey arranged as a dramatic
// 3-tier switchback mountain (Tier 1 East -> East Spire Up -> Tier 2 West ->
// West Spire Up -> Tier 3 Summit East -> Crown Victory Portal).
//
// Focused Original Mechanics (completely distinct from Chapter IV's Tesla/Kinetic):
//   1) Cryo-Freeze [E] driving THREE interlocking environmental systems:
//      - Piston Cryo-Dilatant 3× (TileType.CRYO_PISTON: Up catapult, Left/Right
//        bridges & horizontal cannons, Down ceiling crystal wall-jump pillars)
//      - Surf sur Laser Cryo (TileType.LASER_GATE: horizontal high-speed grind
//        rails rot=1 & vertical crystal elevator beams rot=0)
//      - Eau Cryo (TileType.WATER: solid skating bridges when frozen) + Crumble
//        Bridges (TileType.FALL: paused mid-collapse when frozen)
//   2) Ancrage Temporel / Chrono-Snap [T] (powered by slowTime: true):
//      - Drop a 3s violet echo anchor -> dive into lethal Switch / Key vaults ->
//        snap back instantly while preserving switches, keys, shards & refilling Dash!
//
// Strict Discipline:
//   - ZERO Gravity Inversion (gravityFlip: false)
//   - ZERO enemies
//   - ZERO Chapter IV blocks (no TESLA_NODE, no KINETIC_MEM)
//   - Every room has a dedicated instant-retry Checkpoint Balise near entry.
// ============================================================================

function fillTiles(
  lvl: LevelData,
  c0: number,
  r0: number,
  c1: number,
  r1: number,
  tile: TileType,
  rot = 0,
): void {
  const minC = Math.max(0, Math.min(c0, c1));
  const maxC = Math.min(lvl.cols - 1, Math.max(c0, c1));
  const minR = Math.max(0, Math.min(r0, r1));
  const maxR = Math.min(lvl.rows - 1, Math.max(r0, r1));
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      lvl.tiles[r][c] = tile;
      if (lvl.rotations) lvl.rotations[r][c] = (rot & 3) as Rotation;
    }
  }
}

function setTile(lvl: LevelData, c: number, r: number, tile: TileType, rot = 0): void {
  if (r < 0 || r >= lvl.rows || c < 0 || c >= lvl.cols) return;
  lvl.tiles[r][c] = tile;
  if (lvl.rotations) lvl.rotations[r][c] = (rot & 3) as Rotation;
}

function openWestDoor(
  lvl: LevelData,
  r0: number,
  r1: number,
  floorRow: number,
  padRight = 4,
  fillBelow = true,
): void {
  fillTiles(lvl, 0, r0, 0, r1, TileType.AIR);
  fillTiles(lvl, 0, floorRow, padRight, floorRow, TileType.SOLID);
  if (fillBelow && floorRow + 1 < lvl.rows) {
    fillTiles(lvl, 0, floorRow + 1, padRight, lvl.rows - 1, TileType.SOLID);
  }
}

function openEastDoor(
  lvl: LevelData,
  r0: number,
  r1: number,
  floorRow: number,
  padLeft = 4,
  fillBelow = true,
): void {
  const cMax = lvl.cols - 1;
  fillTiles(lvl, cMax, r0, cMax, r1, TileType.AIR);
  fillTiles(lvl, cMax - padLeft, floorRow, cMax, floorRow, TileType.SOLID);
  if (fillBelow && floorRow + 1 < lvl.rows) {
    fillTiles(lvl, cMax - padLeft, floorRow + 1, cMax, lvl.rows - 1, TileType.SOLID);
  }
}

function addEnt(lvl: LevelData, ent: PlacedEntity): void {
  lvl.entities.push(ent);
}

function makeCryoRoom(
  id: string,
  name: string,
  zone: ZoneId,
  cols: number,
  rows: number,
): LevelData {
  const lvl = createEmptyLevel(name, zone, cols, rows);
  lvl.id = id;
  lvl.entities = [];
  lvl.abilities = {
    gravityFlip: false, // STRICT RULE: ZERO Gravity Inversion!
    dash: true,
    freeze: true,       // Signature Superpower 1: Cryo-Freeze [E]
    slowTime: true,     // Signature Superpower 2: Chrono-Snap [T] + Chrono-Slow [A/Q]
    magnet: false,
    doubleJump: true,
    hacking: false,
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      lvl.tiles[r][c] =
        r === 0 || r === rows - 1 || c === 0 || c === cols - 1 ? TileType.SOLID : TileType.AIR;
      if (lvl.wires) lvl.wires[r][c] = WireType.NONE;
      if (lvl.rotations) lvl.rotations[r][c] = 0;
    }
  }
  return lvl;
}

export function createChapterFiveWorld(): WorldData {
  // =========================================================================
  // ACTE I — ÉVEIL CRYOGÉNIQUE (C01–C04 · Zone 2 Cryo Lab · Tier 1 East)
  // =========================================================================

  // C01 (0, 60) 28×16 : Miroir de Glace — Cryo Freeze [E] over water basins + spike arches
  const c01 = makeCryoRoom('c5_c01_ice_mirror', 'CRYO 01 — Miroir de Glace', 2, 28, 16);
  openEastDoor(c01, 10, 13, 14, 4);
  fillTiles(c01, 1, 14, 4, 14, TileType.SOLID);
  // Two wide cryo-water basins separated by a narrow solid pillar
  fillTiles(c01, 5, 14, 13, 14, TileType.WATER);
  fillTiles(c01, 14, 13, 15, 14, TileType.SOLID);
  fillTiles(c01, 16, 14, 22, 14, TileType.WATER);
  // Low spiked ice-arches forcing clean sprint & dash timings on frozen water
  fillTiles(c01, 8, 1, 10, 9, TileType.SOLID);
  fillTiles(c01, 8, 10, 10, 10, TileType.SPIKE, 2);
  fillTiles(c01, 18, 1, 20, 8, TileType.SOLID);
  fillTiles(c01, 18, 9, 20, 9, TileType.SPIKE, 2);
  // Upper optional Mega-Éclat ledge
  fillTiles(c01, 13, 6, 16, 6, TileType.ONEWAY);

  addEnt(c01, { id: 'c5_01_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(c01, { id: 'c5_01_st', kind: 'story_trigger', col: 2, row: 13, cutsceneId: 'c5_cs_intro' });
  addEnt(c01, { id: 'c5_01_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(c01, { id: 'c5_01_sh1', kind: 'shard', col: 9, row: 12 });
  addEnt(c01, { id: 'c5_01_msh', kind: 'mega_shard', col: 14, row: 4 });
  c01.hint = 'Cryo 01 : appuie sur [E] pour geler les bassins d’eau cryogénique et sprinter sur la glace !';

  // C02 (28, 60) 28×16 : Piston Catapulte — Upward Cryo-Dilating Pistons (rot=0) over monoliths
  const c02 = makeCryoRoom('c5_c02_piston_catapult', 'CRYO 02 — Piston Catapulte', 2, 28, 16);
  openWestDoor(c02, 10, 13, 14, 4);
  openEastDoor(c02, 10, 13, 14, 4);
  fillTiles(c02, 5, 14, 22, 14, TileType.PLASMA);
  // Piston 1 at (6, 13) launches Nova over towering monolith 1 (9..10, 8..14)
  fillTiles(c02, 5, 14, 7, 14, TileType.SOLID);
  setTile(c02, 6, 13, TileType.CRYO_PISTON, 0);
  fillTiles(c02, 9, 8, 10, 14, TileType.SOLID);
  fillTiles(c02, 9, 7, 10, 7, TileType.SPIKE, 0);
  // Mid perch + Piston 2 at (14, 13) launching over monolith 2 (17..18, 7..14)
  fillTiles(c02, 12, 14, 15, 14, TileType.SOLID);
  setTile(c02, 14, 13, TileType.CRYO_PISTON, 0);
  fillTiles(c02, 17, 7, 18, 14, TileType.SOLID);
  fillTiles(c02, 17, 6, 18, 6, TileType.SPIKE, 0);
  // Safe landing step before East exit
  fillTiles(c02, 20, 12, 21, 12, TileType.ONEWAY);

  addEnt(c02, { id: 'c5_02_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(c02, { id: 'c5_02_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(c02, { id: 'c5_02_sh1', kind: 'shard', col: 10, row: 4 });
  addEnt(c02, { id: 'c5_02_msh', kind: 'mega_shard', col: 18, row: 3 });
  c02.hint = 'Cryo 02 : monte sur un Piston Cryo-Dilatant et déclenche [E] pour t’éjecter en flèche par-dessus les murs !';

  // C03 (56, 60) 28×16 : Ponts & Canons — Horizontal Cryo Pistons (rot=1 & rot=3) as 3-tile bridges & cannons
  const c03 = makeCryoRoom('c5_c03_cryo_bridges', 'CRYO 03 — Ponts & Canons', 2, 28, 16);
  openWestDoor(c03, 10, 13, 14, 4);
  openEastDoor(c03, 10, 13, 14, 4);
  fillTiles(c03, 5, 14, 22, 14, TileType.PLASMA);
  // Horizontal Piston 1 (rot=1 RIGHT) at (4, 13) extends crystal bridge across cols 5..7!
  setTile(c03, 4, 13, TileType.CRYO_PISTON, 1);
  // Island 1 (9..10, 13) + Piston 2 (rot=1 RIGHT) at (10, 12) extends cols 11..13 + cannon push!
  fillTiles(c03, 9, 13, 10, 14, TileType.SOLID);
  setTile(c03, 10, 12, TileType.CRYO_PISTON, 1);
  // Spike stalagmite in gap at col 14
  fillTiles(c03, 14, 13, 14, 14, TileType.SOLID);
  setTile(c03, 14, 12, TileType.SPIKE, 0);
  // Island 2 (16..17, 12) with Left-facing Piston (rot=3) & Right-facing Piston (rot=1)
  fillTiles(c03, 16, 12, 17, 14, TileType.SOLID);
  setTile(c03, 17, 11, TileType.CRYO_PISTON, 1); // extends cols 18..20 toward East ledge!
  // Overhead spike arch above col 19
  fillTiles(c03, 19, 1, 20, 6, TileType.SOLID);
  fillTiles(c03, 19, 7, 20, 7, TileType.SPIKE, 2);

  addEnt(c03, { id: 'c5_03_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(c03, { id: 'c5_03_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(c03, { id: 'c5_03_sh1', kind: 'shard', col: 14, row: 9 });
  addEnt(c03, { id: 'c5_03_msh', kind: 'mega_shard', col: 14, row: 4 });
  c03.hint = 'Cryo 03 : les Pistons horizontaux déploient des ponts de cristal de 3 blocs — et te propulsent si tu es devant !';

  // C04 (84, 56) 24×20 : Stalactites de Cristal — Downward Ceiling Pistons (rot=2) for vertical Wall-Jump climb!
  // West door 14..17 (global 70..73) -> East door 4..7 (global 60..63)
  const c04 = makeCryoRoom('c5_c04_crystal_stalactites', 'CRYO 04 — Stalactites de Cristal', 2, 24, 20);
  openWestDoor(c04, 14, 17, 18, 4);
  openEastDoor(c04, 4, 7, 8, 4, false);
  fillTiles(c04, 5, 18, 22, 18, TileType.PLASMA);
  // Upward starter Piston at (6, 17)
  fillTiles(c04, 5, 18, 7, 18, TileType.SOLID);
  setTile(c04, 6, 17, TileType.CRYO_PISTON, 0);
  // Mid left ledge (8..10, 14) + downward ceiling Piston 1 at (12, 10) extending rows 11..13!
  fillTiles(c04, 8, 14, 10, 14, TileType.SOLID);
  fillTiles(c04, 12, 9, 12, 9, TileType.SOLID);
  setTile(c04, 12, 10, TileType.CRYO_PISTON, 2);
  // Mid right ledge (14..16, 12) + upward Piston at (15, 11)
  fillTiles(c04, 14, 12, 16, 12, TileType.SOLID);
  setTile(c04, 15, 11, TileType.CRYO_PISTON, 0);
  // Upper ceiling Piston 2 at (12, 4) extending rows 5..7 + upper perch (8..10, 9)
  fillTiles(c04, 8, 9, 10, 9, TileType.ONEWAY);
  setTile(c04, 12, 4, TileType.CRYO_PISTON, 2);
  // Horizontal Piston bridge at (15, 8) extending right toward East exit (19, 8)
  fillTiles(c04, 14, 8, 15, 8, TileType.SOLID);
  setTile(c04, 15, 8, TileType.CRYO_PISTON, 1);

  addEnt(c04, { id: 'c5_04_sp', kind: 'spawn', col: 2, row: 17 });
  addEnt(c04, { id: 'c5_04_cp', kind: 'checkpoint', col: 3, row: 17 });
  addEnt(c04, { id: 'c5_04_sh1', kind: 'shard', col: 9, row: 7 });
  addEnt(c04, { id: 'c5_04_msh', kind: 'mega_shard', col: 15, row: 3 });
  c04.hint = 'Cryo 04 : gèle les Pistons inversés du plafond pour créer des piliers de Wall-Jump en plein vide !';

  // =========================================================================
  // ACTE II — SURF SUR LASER CRYO (C05–C08 · Zone 2 & 4 · Tier 1 East)
  // =========================================================================

  // C05 (108, 50) 28×16 : Rail de Lumière — Intro horizontal Cryo Laser Grind (LASER_GATE rot=1)
  const c05 = makeCryoRoom('c5_c05_light_rail', 'CRYO 05 — Rail de Lumière', 2, 28, 16);
  openWestDoor(c05, 10, 13, 14, 4);
  openEastDoor(c05, 10, 13, 14, 4);
  fillTiles(c05, 5, 14, 22, 14, TileType.PLASMA);
  // Two sleek horizontal Laser Grind rails separated by a narrow breather island
  fillTiles(c05, 6, 12, 12, 12, TileType.LASER_GATE, 1);
  fillTiles(c05, 13, 13, 14, 14, TileType.SOLID);
  fillTiles(c05, 15, 11, 21, 11, TileType.LASER_GATE, 1);
  // Low ceiling spikes above Rail 2 so Nova stays locked cleanly on the crystal beam
  fillTiles(c05, 16, 1, 20, 7, TileType.SOLID);
  fillTiles(c05, 16, 8, 20, 8, TileType.SPIKE, 2);

  addEnt(c05, { id: 'c5_05_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(c05, { id: 'c5_05_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(c05, { id: 'c5_05_sh1', kind: 'shard', col: 9, row: 10 });
  addEnt(c05, { id: 'c5_05_msh', kind: 'mega_shard', col: 13, row: 5 });
  c05.hint = 'Cryo 05 : gèle les lasers rouges avec [E] pour les cristalliser en rails de grind ultra-rapides (recharge le Dash) !';

  // C06 (136, 50) 28×16 : Sauts de Faisceau — Staggered Laser Rails + Jump-Cancel over spike teeth
  const c06 = makeCryoRoom('c5_c06_beam_hops', 'CRYO 06 — Sauts de Faisceau', 4, 28, 16);
  openWestDoor(c06, 10, 13, 14, 4);
  openEastDoor(c06, 10, 13, 14, 4);
  fillTiles(c06, 5, 14, 22, 14, TileType.PLASMA);
  // Rail 1 low (5..9, 12) -> spike tooth (10, 11) -> Rail 2 high (11..15, 9) -> spike tooth (16, 9) -> Rail 3 mid (17..22, 11)
  fillTiles(c06, 5, 12, 9, 12, TileType.LASER_GATE, 1);
  fillTiles(c06, 10, 12, 10, 14, TileType.SOLID);
  setTile(c06, 10, 11, TileType.SPIKE, 0);
  fillTiles(c06, 11, 9, 15, 9, TileType.LASER_GATE, 1);
  fillTiles(c06, 16, 10, 16, 14, TileType.SOLID);
  setTile(c06, 16, 9, TileType.SPIKE, 0);
  fillTiles(c06, 17, 11, 22, 11, TileType.LASER_GATE, 1);

  addEnt(c06, { id: 'c5_06_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(c06, { id: 'c5_06_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(c06, { id: 'c5_06_sh1', kind: 'shard', col: 13, row: 7 });
  addEnt(c06, { id: 'c5_06_msh', kind: 'mega_shard', col: 16, row: 4 });
  c06.hint = 'Cryo 06 : saute en plein grind sur un laser gelé pour t’envoler par-dessus les pics vers le faisceau suivant !';

  // C07 (164, 42) 24×24 : Ascenseur Laser — Vertical LASER_GATE (rot=0) crystal elevators!
  // West 18..21 (global 60..63) -> East 4..7 (global 46..49)
  const c07 = makeCryoRoom('c5_c07_laser_elevator', 'CRYO 07 — Ascenseur Laser', 4, 24, 24);
  openWestDoor(c07, 18, 21, 22, 4);
  openEastDoor(c07, 4, 7, 8, 4, false);
  fillTiles(c07, 5, 22, 22, 22, TileType.PLASMA);
  // Vertical Laser Lift 1 at col 7 (rows 14..20)
  fillTiles(c07, 7, 14, 7, 20, TileType.LASER_GATE, 0);
  // Mid ledge (9..12, 14) with spike guard on left edge
  fillTiles(c07, 9, 14, 12, 14, TileType.SOLID);
  // Horizontal rail across middle (13..16, 13) -> Vertical Laser Lift 2 at col 17 (rows 6..12)
  fillTiles(c07, 13, 13, 16, 13, TileType.LASER_GATE, 1);
  fillTiles(c07, 17, 6, 17, 12, TileType.LASER_GATE, 0);
  // Upper breather perch (12..14, 8) + top rail/ledge to East exit
  fillTiles(c07, 12, 8, 14, 8, TileType.ONEWAY);

  addEnt(c07, { id: 'c5_07_sp', kind: 'spawn', col: 2, row: 21 });
  addEnt(c07, { id: 'c5_07_cp', kind: 'checkpoint', col: 3, row: 21 });
  addEnt(c07, { id: 'c5_07_sh1', kind: 'shard', col: 10, row: 12 });
  addEnt(c07, { id: 'c5_07_msh', kind: 'mega_shard', col: 7, row: 9 });
  c07.hint = 'Cryo 07 : les lasers verticaux gelés [E] deviennent des ascenseurs cristallins à grande vitesse !';

  // C08 (188, 36) 28×16 : L’Aiguillage Cryo — Act II Climax (Cryo Piston + H/V Laser Grind + Water)
  const c08 = makeCryoRoom('c5_c08_cryo_junction', 'CRYO 08 — L’Aiguillage Cryo', 4, 28, 16);
  openWestDoor(c08, 10, 13, 14, 4);
  openEastDoor(c08, 10, 13, 14, 4);
  fillTiles(c08, 5, 14, 22, 14, TileType.PLASMA);
  // Water pool 1 (5..8, 14) -> Upward Piston (9, 13) -> High Horizontal Laser (11..15, 8)
  fillTiles(c08, 5, 14, 8, 14, TileType.WATER);
  fillTiles(c08, 9, 14, 10, 14, TileType.SOLID);
  setTile(c08, 9, 13, TileType.CRYO_PISTON, 0);
  fillTiles(c08, 11, 8, 15, 8, TileType.LASER_GATE, 1);
  // Spiked barrier beneath Laser 1
  fillTiles(c08, 13, 11, 14, 14, TileType.SOLID);
  fillTiles(c08, 13, 10, 14, 10, TileType.SPIKE, 0);
  // Mid island (17, 12) + Ceiling Stalactite Piston (18, 5) + Final Rail (19..22, 11)
  fillTiles(c08, 16, 12, 17, 14, TileType.SOLID);
  setTile(c08, 18, 5, TileType.CRYO_PISTON, 2);
  fillTiles(c08, 19, 11, 22, 11, TileType.LASER_GATE, 1);

  addEnt(c08, { id: 'c5_08_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(c08, { id: 'c5_08_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(c08, { id: 'c5_08_sh1', kind: 'shard', col: 13, row: 6 });
  addEnt(c08, { id: 'c5_08_msh', kind: 'mega_shard', col: 18, row: 3 });
  c08.hint = 'Cryo 08 : un seul Cryo-Freeze [E] active à la fois l’eau, les pistons et les rails laser !';

  // =========================================================================
  // EAST SWITCHBACK TOWER (C09 · Zone 6 Zero-G Void · Climbs to Tier 2 West!)
  // =========================================================================

  // C09 (216, 20) 24×32 : Tour du Pendule — Huge Switchback Spire (West-Low 26..29 -> West-High 4..7)
  const c09 = makeCryoRoom('c5_c09_pendulum_spire', 'CRYO 09 — Tour du Pendule', 1, 24, 32);
  openWestDoor(c09, 26, 29, 30, 4, true);   // Global 46..49 (from C08)
  openWestDoor(c09, 4, 7, 8, 4, false);     // Global 24..27 (to C10!)
  fillTiles(c09, 5, 30, 22, 30, TileType.PLASMA);
  // Floor 1 -> Vertical Laser Lift 1 (col 8, rows 22..28) -> Right perch (10..15, 22)
  fillTiles(c09, 8, 22, 8, 28, TileType.LASER_GATE, 0);
  fillTiles(c09, 10, 22, 15, 22, TileType.SOLID);
  // Upward Cryo Piston at (14, 21) -> High right ledge (17..20, 17)
  setTile(c09, 14, 21, TileType.CRYO_PISTON, 0);
  fillTiles(c09, 17, 17, 20, 17, TileType.SOLID);
  // Vertical Laser Lift 2 (col 19, rows 10..15) -> Upper right perch (14..17, 10)
  fillTiles(c09, 19, 10, 19, 15, TileType.LASER_GATE, 0);
  fillTiles(c09, 14, 10, 17, 10, TileType.SOLID);
  // Horizontal Laser Rail heading WEST (6..12, 9) straight to West-High exit ledge (0..4, 8)!
  fillTiles(c09, 6, 9, 12, 9, TileType.LASER_GATE, 1);
  // Switch-A gate on upper exit (col 5, rows 4..7) + Switch Trigger on mid-left alcove (6, 16)
  fillTiles(c09, 5, 1, 5, 3, TileType.SOLID);
  fillTiles(c09, 5, 4, 5, 7, TileType.SWITCH_A);
  fillTiles(c09, 5, 17, 8, 17, TileType.SOLID);
  setTile(c09, 6, 16, TileType.SWITCH_TRIG);
  // Connecting horizontal rail between right perch (10,22) and mid-left alcove (8,17) via Upward Piston (11,21)
  setTile(c09, 11, 21, TileType.CRYO_PISTON, 0);
  fillTiles(c09, 9, 17, 11, 17, TileType.ONEWAY);

  addEnt(c09, { id: 'c5_09_sp', kind: 'spawn', col: 2, row: 29 });
  addEnt(c09, { id: 'c5_09_cp', kind: 'checkpoint', col: 3, row: 29 });
  addEnt(c09, { id: 'c5_09_sh1', kind: 'shard', col: 18, row: 15 });
  addEnt(c09, { id: 'c5_09_msh', kind: 'mega_shard', col: 10, row: 5 });
  c09.hint = 'Cryo 09 : active l’interrupteur à mi-hauteur pour ouvrir le verrou du sommet — ou pose un Ancrage Temporel [T] !';

  // =========================================================================
  // ACTE III — ANCRAGE TEMPOREL [T] (C10–C12 · Zone 6 · Tier 2 Going WEST!)
  // =========================================================================

  // C10 (188, 14) 28×16 : Écho Sécurisé — Intro Chrono-Snap [T] Switch Dive-Rewind (East -> West)
  const c10 = makeCryoRoom('c5_c10_safe_echo', 'CRYO 10 — Écho Sécurisé', 1, 28, 16);
  openEastDoor(c10, 10, 13, 14, 4);
  openWestDoor(c10, 10, 13, 14, 4);
  // Upper safe walkway (5..22, 8) with a central shaft dropping into a Switch-A vault at (14, 13)!
  fillTiles(c10, 5, 14, 22, 14, TileType.PLASMA);
  fillTiles(c10, 18, 10, 22, 10, TileType.ONEWAY);
  fillTiles(c10, 15, 8, 20, 8, TileType.SOLID);
  fillTiles(c10, 8, 8, 12, 8, TileType.SOLID);
  // Sealed SWITCH_A gate on the West side (col 6, rows 10..13)
  fillTiles(c10, 6, 1, 6, 9, TileType.SOLID);
  fillTiles(c10, 6, 10, 6, 13, TileType.SWITCH_A);
  // Deep Switch Vault at (12..15, 13) with a Cryo Piston recovery backup at (15, 13) so players never softlock!
  fillTiles(c10, 12, 14, 15, 14, TileType.SOLID);
  setTile(c10, 13, 13, TileType.SWITCH_TRIG);
  setTile(c10, 15, 13, TileType.CRYO_PISTON, 0);
  // Spikes lining the shaft walls
  setTile(c10, 11, 10, TileType.SPIKE, 1);
  setTile(c10, 16, 10, TileType.SPIKE, 3);
  // West descent ledges
  fillTiles(c10, 7, 11, 9, 11, TileType.ONEWAY);

  addEnt(c10, { id: 'c5_10_sp', kind: 'spawn', col: 25, row: 13 });
  addEnt(c10, { id: 'c5_10_cp', kind: 'checkpoint', col: 24, row: 13 });
  addEnt(c10, { id: 'c5_10_sh1', kind: 'shard', col: 14, row: 11 });
  addEnt(c10, { id: 'c5_10_msh', kind: 'mega_shard', col: 14, row: 5 });
  c10.hint = 'Chrono 10 : pose un Ancrage Temporel [T] en haut, plonge activer l’interrupteur, puis rappuie sur [T] pour remonter !';

  // C11 (160, 14) 28×16 : Clé du Gouffre — Key Dive-Rewind with Chrono-Snap [T] (East -> West)
  const c11 = makeCryoRoom('c5_c11_abyss_key', 'CRYO 11 — Clé du Gouffre', 1, 28, 16);
  openEastDoor(c11, 10, 13, 14, 4);
  openWestDoor(c11, 10, 13, 14, 4);
  fillTiles(c11, 5, 14, 22, 14, TileType.PLASMA);
  // KEY_DOOR blocking West exit at col 6 (rows 10..13)
  fillTiles(c11, 6, 1, 6, 9, TileType.SOLID);
  fillTiles(c11, 6, 10, 6, 13, TileType.KEY_DOOR);
  // High stepping ledges across the room (East -> West)
  fillTiles(c11, 18, 11, 21, 11, TileType.SOLID);
  fillTiles(c11, 12, 8, 16, 8, TileType.SOLID);
  fillTiles(c11, 8, 11, 10, 11, TileType.SOLID);
  // Key suspended deep in the plasma trench at (14, 12) above a small frozen water patch + Vertical Laser escape!
  fillTiles(c11, 13, 14, 15, 14, TileType.WATER);
  fillTiles(c11, 16, 9, 16, 13, TileType.LASER_GATE, 0);
  // Spikes guarding the dive slot
  setTile(c11, 12, 11, TileType.SPIKE, 1);

  addEnt(c11, { id: 'c5_11_sp', kind: 'spawn', col: 25, row: 13 });
  addEnt(c11, { id: 'c5_11_cp', kind: 'checkpoint', col: 24, row: 13 });
  addEnt(c11, { id: 'c5_11_key', kind: 'key', col: 14, row: 12 });
  addEnt(c11, { id: 'c5_11_sh1', kind: 'shard', col: 14, row: 6 });
  addEnt(c11, { id: 'c5_11_msh', kind: 'mega_shard', col: 9, row: 5 });
  c11.hint = 'Chrono 11 : ancre-toi [T] en sécurité, plonge saisir la Clé dans le gouffre et rembobine [T] — tu gardes la Clé !';

  // C12 (132, 14) 28×16 : Ponts Éphémères — Crumble Bridges (FALL) frozen by [E] + Dual Switch-A/B (East -> West)
  const c12 = makeCryoRoom('c5_c12_ephemeral_bridges', 'CRYO 12 — Ponts Éphémères', 1, 28, 16);
  openEastDoor(c12, 10, 13, 14, 4);
  openWestDoor(c12, 10, 13, 14, 4);
  fillTiles(c12, 5, 14, 22, 14, TileType.PLASMA);
  // Dual Switch Gates guarding West exit: SWITCH_A at col 7, SWITCH_B at col 5
  fillTiles(c12, 7, 1, 7, 9, TileType.SOLID);
  fillTiles(c12, 7, 10, 7, 13, TileType.SWITCH_A);
  fillTiles(c12, 5, 1, 5, 9, TileType.SOLID);
  fillTiles(c12, 5, 10, 5, 13, TileType.SWITCH_B);
  // Crumble bridge run (FALL tiles) spanning the chasm at row 12
  fillTiles(c12, 19, 12, 21, 12, TileType.FALL);
  fillTiles(c12, 14, 11, 17, 11, TileType.FALL);
  fillTiles(c12, 9, 12, 12, 12, TileType.FALL);
  // Switch Trigger 1 on upper-right alcove (19, 7), Switch Trigger 2 on upper-left alcove (10, 7)
  fillTiles(c12, 18, 8, 20, 8, TileType.SOLID);
  setTile(c12, 19, 7, TileType.SWITCH_TRIG);
  fillTiles(c12, 9, 8, 11, 8, TileType.SOLID);
  setTile(c12, 10, 7, TileType.SWITCH_TRIG);
  // Upward Cryo Piston at mid perch (15, 13) to reach upper switches cleanly
  fillTiles(c12, 14, 14, 16, 14, TileType.SOLID);
  setTile(c12, 15, 13, TileType.CRYO_PISTON, 0);

  addEnt(c12, { id: 'c5_12_sp', kind: 'spawn', col: 25, row: 13 });
  addEnt(c12, { id: 'c5_12_cp', kind: 'checkpoint', col: 24, row: 13 });
  addEnt(c12, { id: 'c5_12_sh1', kind: 'shard', col: 15, row: 7 });
  addEnt(c12, { id: 'c5_12_msh', kind: 'mega_shard', col: 15, row: 3 });
  c12.hint = 'Chrono 12 : [E] fige les ponts friables en plein effondrement — active les deux interrupteurs pour déverrouiller la sortie !';

  // =========================================================================
  // ACTE IV — SYNERGIES CRYO × CHRONO (C13–C16 · Zone 4 · Tier 2 West -> Spire)
  // =========================================================================

  // C13 (104, 14) 28×16 : Répit de Glace — Frozen Water Switch Sprint + Laser Rail Return (East -> West)
  const c13 = makeCryoRoom('c5_c13_frost_reprieve', 'CRYO 13 — Répit de Glace', 4, 28, 16);
  openEastDoor(c13, 10, 13, 14, 4);
  openWestDoor(c13, 10, 13, 14, 4);
  // Long cryo-water floor across cols 5..22
  fillTiles(c13, 5, 14, 22, 14, TileType.WATER);
  // SWITCH_A barrier at col 6 (rows 10..13)
  fillTiles(c13, 6, 1, 6, 9, TileType.SOLID);
  fillTiles(c13, 6, 10, 6, 13, TileType.SWITCH_A);
  // High Switch Trigger on central-east spire (18, 6), reached via Vertical Laser (21, 7..12)
  fillTiles(c13, 21, 7, 21, 12, TileType.LASER_GATE, 0);
  fillTiles(c13, 17, 7, 19, 7, TileType.SOLID);
  setTile(c13, 18, 6, TileType.SWITCH_TRIG);
  // High Horizontal Laser Rail flying WEST across spike towers (9..15, 9)!
  fillTiles(c13, 9, 9, 15, 9, TileType.LASER_GATE, 1);
  fillTiles(c13, 12, 12, 13, 13, TileType.SOLID);
  fillTiles(c13, 12, 11, 13, 11, TileType.SPIKE, 0);

  addEnt(c13, { id: 'c5_13_sp', kind: 'spawn', col: 25, row: 13 });
  addEnt(c13, { id: 'c5_13_cp', kind: 'checkpoint', col: 24, row: 13 });
  addEnt(c13, { id: 'c5_13_sh1', kind: 'shard', col: 12, row: 7 });
  addEnt(c13, { id: 'c5_13_msh', kind: 'mega_shard', col: 10, row: 4 });
  c13.hint = 'Cryo 13 : monte par l’ascenseur laser, active le verrou, puis enchaîne le rail horizontal vers l’ouest !';

  // C14 (76, 14) 28×16 : Double Catapulte — Leftward Cryo Piston Cannons + Laser Grind Chain (East -> West)
  const c14 = makeCryoRoom('c5_c14_twin_catapult', 'CRYO 14 — Double Catapulte', 4, 28, 16);
  openEastDoor(c14, 10, 13, 14, 4);
  openWestDoor(c14, 10, 13, 14, 4);
  fillTiles(c14, 5, 14, 22, 14, TileType.PLASMA);
  // Left-facing Piston Cannon 1 at (23, 12, rot=3) extends cols 20..22
  setTile(c14, 23, 12, TileType.CRYO_PISTON, 3);
  // Mid-east island (17..18, 13) + Upward Piston (17, 12) launching over spike spire (14, 9..14)
  fillTiles(c14, 17, 13, 18, 14, TileType.SOLID);
  setTile(c14, 17, 12, TileType.CRYO_PISTON, 0);
  fillTiles(c14, 14, 9, 14, 14, TileType.SOLID);
  setTile(c14, 14, 8, TileType.SPIKE, 0);
  // Horizontal Laser Rail (8..12, 9) -> Left-facing Piston Cannon 2 (11, 13, rot=3) & safe step (6..7, 12)
  fillTiles(c14, 8, 9, 12, 9, TileType.LASER_GATE, 1);
  fillTiles(c14, 6, 12, 7, 12, TileType.ONEWAY);

  addEnt(c14, { id: 'c5_14_sp', kind: 'spawn', col: 25, row: 13 });
  addEnt(c14, { id: 'c5_14_cp', kind: 'checkpoint', col: 24, row: 13 });
  addEnt(c14, { id: 'c5_14_sh1', kind: 'shard', col: 14, row: 5 });
  addEnt(c14, { id: 'c5_14_msh', kind: 'mega_shard', col: 10, row: 4 });
  c14.hint = 'Cryo 14 : enchaîne les canons Cryo vers la gauche avec le rail laser supérieur !';

  // C15 (48, 14) 28×16 : Coffre Laser — Key sealed inside a Laser Cage -> Freeze [E] + Chrono-Snap [T]! (East -> West)
  const c15 = makeCryoRoom('c5_c15_laser_vault', 'CRYO 15 — Coffre Laser', 4, 28, 16);
  openEastDoor(c15, 10, 13, 14, 4);
  openWestDoor(c15, 10, 13, 14, 4);
  fillTiles(c15, 5, 14, 22, 14, TileType.PLASMA);
  // KEY_DOOR on West exit (col 6, rows 10..13)
  fillTiles(c15, 6, 1, 6, 9, TileType.SOLID);
  fillTiles(c15, 6, 10, 6, 13, TileType.KEY_DOOR);
  // Central Laser Vault: floor (12..17, 12), vertical laser walls at cols 12 & 17 (rows 8..11), Key inside at (14, 10)!
  fillTiles(c15, 12, 12, 17, 14, TileType.SOLID);
  fillTiles(c15, 12, 8, 12, 11, TileType.LASER_GATE, 0);
  fillTiles(c15, 17, 8, 17, 11, TileType.LASER_GATE, 0);
  fillTiles(c15, 12, 7, 17, 7, TileType.SOLID);
  // Approaches on East & West via horizontal laser rails
  fillTiles(c15, 19, 12, 22, 12, TileType.LASER_GATE, 1);
  fillTiles(c15, 8, 12, 11, 12, TileType.LASER_GATE, 1);

  addEnt(c15, { id: 'c5_15_sp', kind: 'spawn', col: 25, row: 13 });
  addEnt(c15, { id: 'c5_15_cp', kind: 'checkpoint', col: 24, row: 13 });
  addEnt(c15, { id: 'c5_15_key', kind: 'key', col: 14, row: 10 });
  addEnt(c15, { id: 'c5_15_sh1', kind: 'shard', col: 15, row: 10 });
  addEnt(c15, { id: 'c5_15_msh', kind: 'mega_shard', col: 14, row: 4 });
  c15.hint = 'Cryo 15 : gèle la cage laser [E], pose un ancrage [T], rafle la Clé à l’intérieur et rembobine !';

  // =========================================================================
  // WEST SWITCHBACK TOWER (C16 · Zone 6 · Climbs to Tier 3 Summit East!)
  // =========================================================================

  // C16 (24, -2) 24×32 : Flèche Boréale — Grand West Spire (East-Low 26..29 -> East-High 4..7)
  const c16 = makeCryoRoom('c5_c16_boreal_spire', 'CRYO 16 — Flèche Boréale', 4, 24, 32);
  openEastDoor(c16, 26, 29, 30, 4, true);   // Global 24..27 (from C15)
  openEastDoor(c16, 4, 7, 8, 4, false);     // Global 2..5 (to C17!)
  fillTiles(c16, 1, 30, 18, 30, TileType.PLASMA);
  // Beat 1: Frozen water pad (14..17, 30) -> Upward Piston (13, 29) -> Left perch (7..10, 24)
  fillTiles(c16, 14, 30, 17, 30, TileType.WATER);
  fillTiles(c16, 12, 30, 13, 30, TileType.SOLID);
  setTile(c16, 13, 29, TileType.CRYO_PISTON, 0);
  fillTiles(c16, 7, 24, 10, 24, TileType.SOLID);
  // Beat 2: Vertical Laser Elevator 1 (col 5, rows 16..22) -> High left ledge (7..11, 16)
  fillTiles(c16, 5, 16, 5, 22, TileType.LASER_GATE, 0);
  fillTiles(c16, 7, 16, 11, 16, TileType.SOLID);
  // Beat 3: Horizontal Laser Rail East (12..16, 15) -> Right perch (17..19, 15) + Upward Piston (18, 14)
  fillTiles(c16, 12, 15, 16, 15, TileType.LASER_GATE, 1);
  fillTiles(c16, 17, 15, 19, 15, TileType.SOLID);
  setTile(c16, 18, 14, TileType.CRYO_PISTON, 0);
  // Beat 4: Ceiling Stalactite Piston (14, 7, rot=2) + Crumble Bridge (10..12, 10) + Vertical Laser 2 (col 8, rows 5..9) -> Summit East rail (10..17, 7)!
  setTile(c16, 14, 7, TileType.CRYO_PISTON, 2);
  fillTiles(c16, 10, 10, 12, 10, TileType.FALL);
  fillTiles(c16, 8, 5, 8, 9, TileType.LASER_GATE, 0);
  fillTiles(c16, 10, 7, 17, 7, TileType.LASER_GATE, 1);

  addEnt(c16, { id: 'c5_16_sp', kind: 'spawn', col: 21, row: 29 });
  addEnt(c16, { id: 'c5_16_cp', kind: 'checkpoint', col: 20, row: 29 });
  addEnt(c16, { id: 'c5_16_sh1', kind: 'shard', col: 9, row: 14 });
  addEnt(c16, { id: 'c5_16_msh', kind: 'mega_shard', col: 4, row: 5 });
  c16.hint = 'Cryo 16 : ascension vers le sommet ! Alterne Pistons Cryo, ascenseurs laser et ponts gelés.';

  // =========================================================================
  // ACTE V — HAUTE PRÉCISION (C17–C20 · Zone 6 · Tier 3 Summit Going EAST!)
  // =========================================================================

  // C17 (48, -8) 28×16 : Cascade Gelée — High-speed Frozen Water + Crumble Bridges under spike ceilings
  const c17 = makeCryoRoom('c5_c17_frozen_cascade', 'CRYO 17 — Cascade Gelée', 4, 28, 16);
  openWestDoor(c17, 10, 13, 14, 4);
  openEastDoor(c17, 10, 13, 14, 4);
  fillTiles(c17, 5, 14, 22, 14, TileType.PLASMA);
  // Stepping cryo-water basins + floating crumble decks at alternating elevations
  fillTiles(c17, 5, 14, 8, 14, TileType.WATER);
  fillTiles(c17, 10, 12, 12, 12, TileType.FALL);
  fillTiles(c17, 14, 14, 17, 14, TileType.WATER);
  fillTiles(c17, 19, 12, 21, 12, TileType.FALL);
  // Low spiked ceiling teeth forcing crisp low-arc jumps
  fillTiles(c17, 9, 1, 13, 8, TileType.SOLID);
  fillTiles(c17, 9, 9, 13, 9, TileType.SPIKE, 2);
  fillTiles(c17, 18, 1, 21, 8, TileType.SOLID);
  fillTiles(c17, 18, 9, 21, 9, TileType.SPIKE, 2);

  addEnt(c17, { id: 'c5_17_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(c17, { id: 'c5_17_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(c17, { id: 'c5_17_sh1', kind: 'shard', col: 15, row: 11 });
  addEnt(c17, { id: 'c5_17_msh', kind: 'mega_shard', col: 15, row: 4 });
  c17.hint = 'Cryo 17 : maintiens ton rythme de gel [E] pour enchaîner bassins gelés et ponts friables sans perdre ton élan !';

  // C18 (76, -8) 28×16 : Slalom de Cristaux — Ceiling Stalactite Pistons (rot=2) + Laser Rails weave
  const c18 = makeCryoRoom('c5_c18_crystal_slalom', 'CRYO 18 — Slalom de Cristaux', 4, 28, 16);
  openWestDoor(c18, 10, 13, 14, 4);
  openEastDoor(c18, 10, 13, 14, 4);
  fillTiles(c18, 5, 14, 22, 14, TileType.PLASMA);
  // Horizontal Laser 1 (5..9, 11) -> Ceiling Piston 1 (11, 6, rot=2 -> 7..9) -> Mid Rail 2 (13..16, 10) -> Ceiling Piston 2 (18, 6, rot=2 -> 7..9) -> Final Rail 3 (20..22, 11)
  fillTiles(c18, 5, 11, 9, 11, TileType.LASER_GATE, 1);
  setTile(c18, 11, 6, TileType.CRYO_PISTON, 2);
  fillTiles(c18, 11, 13, 11, 14, TileType.SOLID);
  setTile(c18, 11, 12, TileType.SPIKE, 0);
  fillTiles(c18, 13, 10, 16, 10, TileType.LASER_GATE, 1);
  setTile(c18, 18, 6, TileType.CRYO_PISTON, 2);
  fillTiles(c18, 18, 13, 18, 14, TileType.SOLID);
  setTile(c18, 18, 12, TileType.SPIKE, 0);
  fillTiles(c18, 20, 11, 22, 11, TileType.LASER_GATE, 1);

  addEnt(c18, { id: 'c5_18_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(c18, { id: 'c5_18_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(c18, { id: 'c5_18_sh1', kind: 'shard', col: 14, row: 8 });
  addEnt(c18, { id: 'c5_18_msh', kind: 'mega_shard', col: 14, row: 4 });
  c18.hint = 'Cryo 18 : saute du rail laser vers les stalactites gelées pour rebondir d’un mur de cristal à l’autre !';

  // C19 (104, -8) 28×16 : L’Écluse Duale — Twin Switch-A/B Cryo + Chrono-Snap Puzzle
  const c19 = makeCryoRoom('c5_c19_dual_lock', 'CRYO 19 — L’Écluse Duale', 4, 28, 16);
  openWestDoor(c19, 10, 13, 14, 4);
  openEastDoor(c19, 10, 13, 14, 4);
  fillTiles(c19, 5, 14, 22, 14, TileType.WATER);
  // Twin gates on East side: SWITCH_A col 20, SWITCH_B col 22
  fillTiles(c19, 20, 1, 20, 9, TileType.SOLID);
  fillTiles(c19, 20, 10, 20, 13, TileType.SWITCH_A);
  fillTiles(c19, 22, 1, 22, 9, TileType.SOLID);
  fillTiles(c19, 22, 10, 22, 13, TileType.SWITCH_B);
  // Switch 1 in lower-center alcove (10, 13) protected by low spike arch
  fillTiles(c19, 9, 14, 11, 14, TileType.SOLID);
  setTile(c19, 10, 13, TileType.SWITCH_TRIG);
  fillTiles(c19, 9, 9, 11, 9, TileType.SOLID);
  fillTiles(c19, 9, 10, 11, 10, TileType.SPIKE, 2);
  // Vertical Laser Lift at col 14 (rows 6..12) climbing up to Switch 2 at (16, 6)!
  fillTiles(c19, 14, 6, 14, 12, TileType.LASER_GATE, 0);
  fillTiles(c19, 15, 7, 17, 7, TileType.SOLID);
  setTile(c19, 16, 6, TileType.SWITCH_TRIG);
  // Safe mid perch at (17..18, 12)
  fillTiles(c19, 17, 12, 18, 12, TileType.ONEWAY);

  addEnt(c19, { id: 'c5_19_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(c19, { id: 'c5_19_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(c19, { id: 'c5_19_sh1', kind: 'shard', col: 14, row: 4 });
  addEnt(c19, { id: 'c5_19_msh', kind: 'mega_shard', col: 10, row: 5 });
  c19.hint = 'Cryo 19 : active les deux verrous (bassin inférieur + ascenseur laser supérieur) pour ouvrir la double écluse !';

  // C20 (132, -8) 28×16 : Canon en Chaîne — Horizontal Cryo Cannons straight onto Laser Grind Rails!
  const c20 = makeCryoRoom('c5_c20_cannon_chain', 'CRYO 20 — Canon en Chaîne', 4, 28, 16);
  openWestDoor(c20, 10, 13, 14, 4);
  openEastDoor(c20, 10, 13, 14, 4);
  fillTiles(c20, 5, 14, 22, 14, TileType.PLASMA);
  // Piston Cannon 1 (4, 12, rot=1) -> Laser Rail 1 (8..11, 11) -> Island (12, 12) with Cannon 2 (12, 11, rot=1) -> Laser Rail 2 (16..20, 10) -> East Exit!
  setTile(c20, 4, 12, TileType.CRYO_PISTON, 1);
  fillTiles(c20, 8, 11, 11, 11, TileType.LASER_GATE, 1);
  fillTiles(c20, 12, 12, 13, 14, TileType.SOLID);
  setTile(c20, 13, 11, TileType.CRYO_PISTON, 1);
  fillTiles(c20, 16, 10, 20, 10, TileType.LASER_GATE, 1);
  // Spikes below Rail 2 and hanging overhead to keep flight lane sharp
  fillTiles(c20, 17, 1, 19, 5, TileType.SOLID);
  fillTiles(c20, 17, 6, 19, 6, TileType.SPIKE, 2);

  addEnt(c20, { id: 'c5_20_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(c20, { id: 'c5_20_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(c20, { id: 'c5_20_sh1', kind: 'shard', col: 10, row: 9 });
  addEnt(c20, { id: 'c5_20_msh', kind: 'mega_shard', col: 15, row: 4 });
  c20.hint = 'Cryo 20 : laisse-toi propulser par les canons Cryo directement sur les rails laser gelés !';

  // =========================================================================
  // ACTE VI — LE ZÉRO ABSOLU (C21–C24 · Zone 5 The Collapse · Grand Finale!)
  // =========================================================================

  // C21 (160, -8) 28×16 : Brèche Thermique — Vertical Laser Weaving + Crumble Breathers over Spike Teeth
  const c21 = makeCryoRoom('c5_c21_thermal_breach', 'CRYO 21 — Brèche Thermique', 5, 28, 16);
  openWestDoor(c21, 10, 13, 14, 4);
  openEastDoor(c21, 10, 13, 14, 4);
  fillTiles(c21, 5, 14, 22, 14, TileType.PLASMA);
  // Vertical Laser 1 (7, 8..13) -> Spike wall 1 (10, 8..14) -> Crumble deck (12..13, 11) -> Vertical Laser 2 (15, 7..12) -> Spike wall 2 (18, 8..14) -> Laser Rail out (20..22, 11)
  fillTiles(c21, 7, 8, 7, 13, TileType.LASER_GATE, 0);
  fillTiles(c21, 10, 9, 10, 14, TileType.SOLID);
  setTile(c21, 10, 8, TileType.SPIKE, 0);
  fillTiles(c21, 12, 11, 13, 11, TileType.FALL);
  fillTiles(c21, 15, 7, 15, 12, TileType.LASER_GATE, 0);
  fillTiles(c21, 18, 9, 18, 14, TileType.SOLID);
  setTile(c21, 18, 8, TileType.SPIKE, 0);
  fillTiles(c21, 20, 11, 22, 11, TileType.LASER_GATE, 1);

  addEnt(c21, { id: 'c5_21_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(c21, { id: 'c5_21_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(c21, { id: 'c5_21_sh1', kind: 'shard', col: 10, row: 5 });
  addEnt(c21, { id: 'c5_21_msh', kind: 'mega_shard', col: 18, row: 4 });
  c21.hint = 'Cryo 21 : surfe les ascenseurs laser verticaux pour franchir les flèches de lave sans perdre de rythme !';

  // C22 (188, -8) 28×16 : Voûte des Clés — Chrono-Snap [T] Key Vault + Upward Piston Catapult
  const c22 = makeCryoRoom('c5_c22_key_vault', 'CRYO 22 — Voûte des Clés', 5, 28, 16);
  openWestDoor(c22, 10, 13, 14, 4);
  openEastDoor(c22, 10, 13, 14, 4);
  fillTiles(c22, 5, 14, 22, 14, TileType.PLASMA);
  // KEY_DOOR on East exit (col 21, rows 10..13)
  fillTiles(c22, 21, 1, 21, 9, TileType.SOLID);
  fillTiles(c22, 21, 10, 21, 13, TileType.KEY_DOOR);
  // Upper bridge (6..19, 7) with central drop slot to Key at (13, 12) over frozen water + Cryo Piston recovery!
  fillTiles(c22, 6, 12, 8, 12, TileType.ONEWAY);
  fillTiles(c22, 6, 8, 11, 8, TileType.SOLID);
  fillTiles(c22, 15, 8, 19, 8, TileType.SOLID);
  fillTiles(c22, 12, 14, 14, 14, TileType.WATER);
  fillTiles(c22, 14, 13, 14, 13, TileType.SOLID);
  setTile(c22, 14, 12, TileType.CRYO_PISTON, 0);
  // Horizontal Laser guarding upper vault entry
  fillTiles(c22, 12, 9, 14, 9, TileType.LASER_GATE, 1);
  // Step down to East door
  fillTiles(c22, 18, 11, 20, 11, TileType.ONEWAY);

  addEnt(c22, { id: 'c5_22_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(c22, { id: 'c5_22_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(c22, { id: 'c5_22_key', kind: 'key', col: 13, row: 12 });
  addEnt(c22, { id: 'c5_22_sh1', kind: 'shard', col: 13, row: 6 });
  addEnt(c22, { id: 'c5_22_msh', kind: 'mega_shard', col: 17, row: 4 });
  c22.hint = 'Chrono 22 : ancre-toi [T] sur la passerelle haute, plonge saisir la Clé sous le laser gelé et rembobine [T] !';

  // C23 (216, -8) 28×16 : Avant-Dernier Souffle — Continuous Cryo Flow Gauntlet!
  const c23 = makeCryoRoom('c5_c23_penultimate_breath', 'CRYO 23 — Avant-Dernier Souffle', 5, 28, 16);
  openWestDoor(c23, 10, 13, 14, 4);
  openEastDoor(c23, 10, 13, 14, 4);
  fillTiles(c23, 5, 14, 22, 14, TileType.PLASMA);
  // Beat 1: Frozen Water (5..7, 14) -> Upward Piston (8, 13)
  fillTiles(c23, 5, 14, 7, 14, TileType.WATER);
  fillTiles(c23, 8, 14, 9, 14, TileType.SOLID);
  setTile(c23, 8, 13, TileType.CRYO_PISTON, 0);
  // Beat 2: High Laser Rail (10..14, 8) over spike pillar (12, 11..14)
  fillTiles(c23, 10, 8, 14, 8, TileType.LASER_GATE, 1);
  fillTiles(c23, 12, 11, 12, 14, TileType.SOLID);
  setTile(c23, 12, 10, TileType.SPIKE, 0);
  // Beat 3: Ceiling Stalactite Piston (16, 5, rot=2) + Crumble Step (16..17, 12) + Vertical Laser (19, 8..12) -> Rail out (20..22, 10)
  setTile(c23, 16, 5, TileType.CRYO_PISTON, 2);
  fillTiles(c23, 16, 12, 17, 12, TileType.FALL);
  fillTiles(c23, 19, 8, 19, 12, TileType.LASER_GATE, 0);
  fillTiles(c23, 20, 10, 22, 10, TileType.LASER_GATE, 1);

  addEnt(c23, { id: 'c5_23_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(c23, { id: 'c5_23_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(c23, { id: 'c5_23_sh1', kind: 'shard', col: 12, row: 6 });
  addEnt(c23, { id: 'c5_23_msh', kind: 'mega_shard', col: 19, row: 4 });
  c23.hint = 'Cryo 23 : eau gelée → piston catapulte → rail laser → stalactite → ascenseur laser sans relâcher la pression !';

  // C24 (244, -8) 32×16 : Couronne du Zéro Absolu — Grand 4-Beat Finale -> Victory Exit Portal!
  const c24 = makeCryoRoom('c5_c24_absolute_zero_crown', 'CRYO 24 — Couronne du Zéro Absolu', 5, 32, 16);
  openWestDoor(c24, 10, 13, 14, 4);
  fillTiles(c24, 5, 14, 25, 14, TileType.PLASMA);
  fillTiles(c24, 26, 14, 30, 14, TileType.SOLID);
  // Final SWITCH_A Gate guarding the Crown Victory Portal at col 26 (rows 10..13)!
  fillTiles(c24, 26, 1, 26, 9, TileType.SOLID);
  fillTiles(c24, 26, 10, 26, 13, TileType.SWITCH_A);

  // Beat 1: Frozen Water sprint (5..7, 14) -> Upward Piston (8, 13)
  fillTiles(c24, 5, 14, 7, 14, TileType.WATER);
  fillTiles(c24, 8, 14, 9, 14, TileType.SOLID);
  setTile(c24, 8, 13, TileType.CRYO_PISTON, 0);

  // Beat 2: High Laser Grind (10..14, 8) -> Mid perch (15..16, 10) + Downward Switch Trigger Dive (16, 13) with [T] Chrono-Snap or Piston backup!
  fillTiles(c24, 10, 8, 14, 8, TileType.LASER_GATE, 1);
  fillTiles(c24, 15, 10, 16, 10, TileType.ONEWAY);
  fillTiles(c24, 15, 14, 17, 14, TileType.SOLID);
  setTile(c24, 16, 13, TileType.SWITCH_TRIG);
  setTile(c24, 17, 13, TileType.CRYO_PISTON, 0);

  // Beat 3: Final Horizontal Laser Rail (19..24, 10) under spike overhang (20..23, 1..6) straight through open SWITCH_A!
  fillTiles(c24, 19, 10, 24, 10, TileType.LASER_GATE, 1);
  fillTiles(c24, 20, 1, 23, 5, TileType.SOLID);
  fillTiles(c24, 20, 6, 23, 6, TileType.SPIKE, 2);

  addEnt(c24, { id: 'c5_24_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(c24, { id: 'c5_24_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(c24, { id: 'c5_24_sh1', kind: 'shard', col: 12, row: 6 });
  addEnt(c24, { id: 'c5_24_msh', kind: 'mega_shard', col: 22, row: 8 });
  addEnt(c24, { id: 'c5_24_exit', kind: 'exit', col: 29, row: 13 });
  c24.hint = 'Couronne du Zéro Absolu : Eau gelée → Piston → Rail Laser → Verrou Chrono-Snap [T] → Portail de Victoire !';

  const cutscenes: CutsceneSequence[] = [
    {
      id: 'c5_cs_intro',
      title: 'Chapitre V · Zéro Absolu',
      steps: [
        {
          id: 'c5_i1',
          type: 'title_card',
          kicker: 'CHAPITRE V · 24 ÉCRANS · ASCENSION CRYO × CHRONO',
          title: 'ZÉRO ABSOLU',
          subtitle: 'Gèle le Monde [E] · Rembobine le Temps [T] · Gravis les 3 Niveaux',
          zone: 2,
          durationSec: 2.2,
        },
        {
          id: 'c5_i2',
          type: 'dialogue',
          speaker: 'ai',
          name: 'STATION AI · HELIOS',
          mood: 'alert',
          text: 'Température critique dans la Flèche Cryogénique : 24 secteurs répartis sur 3 étages en lacet. Utilise le Cryo-Freeze [E] pour dilater les pistons et surfer les lasers, et l’Ancrage Temporel [T] pour piller les coffres sans retour.',
        },
        {
          id: 'c5_i3',
          type: 'dialogue',
          speaker: 'nova',
          name: 'NOVA-09',
          mood: 'calm',
          text: 'Glace vive, lasers cristallisés et échos temporels — cap vers la Couronne du Zéro Absolu.',
        },
      ],
    },
  ];

  return {
    id: 'world_starter_chapter5_cryo',
    name: 'Chapitre V — Zéro Absolu (24 Écrans)',
    startRoomId: c01.id,
    startAbilities: {
      gravityFlip: false,
      dash: true,
      freeze: true,
      slowTime: true,
      magnet: false,
      doubleJump: true,
      hacking: false,
    },
    rooms: [
      // TIER 1 — Eastward (Acte I & Acte II)
      { level: c01, worldCol: 0, worldRow: 60 },
      { level: c02, worldCol: 28, worldRow: 60 },
      { level: c03, worldCol: 56, worldRow: 60 },
      { level: c04, worldCol: 84, worldRow: 56 },
      { level: c05, worldCol: 108, worldRow: 50 },
      { level: c06, worldCol: 136, worldRow: 50 },
      { level: c07, worldCol: 164, worldRow: 42 },
      { level: c08, worldCol: 188, worldRow: 36 },
      // EAST SWITCHBACK TOWER
      { level: c09, worldCol: 216, worldRow: 20 },
      // TIER 2 — Westward (Acte III & Acte IV)
      { level: c10, worldCol: 188, worldRow: 14 },
      { level: c11, worldCol: 160, worldRow: 14 },
      { level: c12, worldCol: 132, worldRow: 14 },
      { level: c13, worldCol: 104, worldRow: 14 },
      { level: c14, worldCol: 76, worldRow: 14 },
      { level: c15, worldCol: 48, worldRow: 14 },
      // WEST SWITCHBACK TOWER
      { level: c16, worldCol: 24, worldRow: -2 },
      // TIER 3 — Summit Eastward (Acte V & Acte VI)
      { level: c17, worldCol: 48, worldRow: -8 },
      { level: c18, worldCol: 76, worldRow: -8 },
      { level: c19, worldCol: 104, worldRow: -8 },
      { level: c20, worldCol: 132, worldRow: -8 },
      { level: c21, worldCol: 160, worldRow: -8 },
      { level: c22, worldCol: 188, worldRow: -8 },
      { level: c23, worldCol: 216, worldRow: -8 },
      { level: c24, worldCol: 244, worldRow: -8 },
    ],
    cutscenes,
    isBuiltIn: true,
  };
}
