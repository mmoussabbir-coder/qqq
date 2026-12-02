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
// CHAPTER III — L'ASCENSION DE TITANE (16 Salles · Plateforme Difficile Linéaire)
// ============================================================================
// Pure high-skill linear precision platforming gauntlet — ZERO Gravity Inversion!
// Full movement kit from Room 1 (Double Jump, Phase Dash, Cryo Freeze, Slow Time).
// Every room opens with a dedicated instant-retry Checkpoint and tests a signature
// platforming block combination calibrated to exact GameSimulation physics.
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

function hOneway(lvl: LevelData, c0: number, c1: number, row: number): void {
  fillTiles(lvl, c0, row, c1, row, TileType.ONEWAY, 0);
}

function hBridgeDeck(lvl: LevelData, c0: number, c1: number, row: number): void {
  fillTiles(lvl, c0, row, c1, row, TileType.BRIDGE_DECK, 0);
}

function hThin(lvl: LevelData, c0: number, c1: number, row: number, rot = 0): void {
  fillTiles(lvl, c0, row, c1, row, TileType.THIN_SOLID, rot);
}

function openWestDoor(lvl: LevelData, r0: number, r1: number, floorRow: number): void {
  fillTiles(lvl, 0, r0, 0, r1, TileType.AIR);
  fillTiles(lvl, 0, floorRow, 4, floorRow, TileType.SOLID);
  if (floorRow + 1 < lvl.rows) {
    fillTiles(lvl, 0, floorRow + 1, 4, lvl.rows - 1, TileType.SOLID);
  }
}

function openEastDoor(lvl: LevelData, r0: number, r1: number, floorRow: number): void {
  const cMax = lvl.cols - 1;
  fillTiles(lvl, cMax, r0, cMax, r1, TileType.AIR);
  fillTiles(lvl, cMax - 4, floorRow, cMax, floorRow, TileType.SOLID);
  if (floorRow + 1 < lvl.rows) {
    fillTiles(lvl, cMax - 4, floorRow + 1, cMax, lvl.rows - 1, TileType.SOLID);
  }
}

function addEnt(lvl: LevelData, ent: PlacedEntity): void {
  lvl.entities.push(ent);
}

function makeRoom(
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
    gravityFlip: false, // STRICT RULE: ZERO Gravity Inversion in Chapter III!
    dash: true,
    freeze: true,
    slowTime: true,
    magnet: false,
    doubleJump: true,
    hacking: false,
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      lvl.tiles[r][c] = r === 0 || r === rows - 1 || c === 0 || c === cols - 1 ? TileType.SOLID : TileType.AIR;
      if (lvl.wires) lvl.wires[r][c] = WireType.NONE;
      if (lvl.rotations) lvl.rotations[r][c] = 0;
    }
  }
  return lvl;
}

export function createChapterThreeWorld(): WorldData {
  // =========================================================================
  // STAGE 1 — ACIER & ÉLAN (S01–S04 · Zones 0 & 1)
  // =========================================================================

  // S01 (0, 60) 44×18 : Départ de Titane — Precision Crumble, Bounce & Thin-Beam Sprint
  const s01 = makeRoom('c3_s01_titanium_start', 'TITANE 01 — Départ de Titane', 0, 44, 18);
  openEastDoor(s01, 12, 15, 16);
  fillTiles(s01, 1, 16, 7, 16, TileType.SOLID);
  fillTiles(s01, 8, 16, 38, 16, TileType.PLASMA);
  fillTiles(s01, 8, 17, 38, 17, TileType.SOLID);
  // Crisp escalating rhythm: Thin beams -> Crumble sprint -> Bounce vault over Spike wall -> Dash landing
  hThin(s01, 10, 12, 14, 0);
  fillTiles(s01, 15, 13, 17, 13, TileType.FALL);
  fillTiles(s01, 20, 14, 22, 14, TileType.SOLID);
  s01.tiles[14][21] = TileType.BOUNCE;
  s01.rotations![14][21] = 0;
  // Mid-air Spike pillar to vault over with Bounce + Double Jump!
  fillTiles(s01, 24, 11, 25, 15, TileType.SOLID);
  fillTiles(s01, 24, 10, 25, 10, TileType.SPIKE, 0);
  fillTiles(s01, 28, 11, 30, 11, TileType.FALL);
  hThin(s01, 33, 35, 13, 0);
  fillTiles(s01, 37, 15, 38, 15, TileType.FALL);

  addEnt(s01, { id: 'c3_01_sp', kind: 'spawn', col: 3, row: 15 });
  addEnt(s01, { id: 'c3_01_st', kind: 'story_trigger', col: 3, row: 15, cutsceneId: 'c3_cs_intro' });
  addEnt(s01, { id: 'c3_01_cp', kind: 'checkpoint', col: 6, row: 15 });
  addEnt(s01, { id: 'c3_01_sh1', kind: 'shard', col: 16, row: 11 });
  addEnt(s01, { id: 'c3_01_sh2', kind: 'shard', col: 25, row: 7 });
  addEnt(s01, { id: 'c3_01_msh', kind: 'mega_shard', col: 34, row: 10 });
  s01.hint = 'Titane 01 : parcours linéaire pur sans gravité inversée ! Double Saut, Phase Dash [Shift], Cryo [E] et Slow Time [Q] sont actifs dès le départ.';

  // S02 (44, 60) 44×18 : Canyon des Rebonds — Floor & Wall 4-Way Bounce Chain
  const s02 = makeRoom('c3_s02_bounce_gauntlet', 'TITANE 02 — Canyon des Rebonds', 0, 44, 18);
  openWestDoor(s02, 12, 15, 16);
  openEastDoor(s02, 12, 15, 16);
  fillTiles(s02, 5, 16, 38, 16, TileType.PLASMA);
  fillTiles(s02, 5, 17, 38, 17, TileType.SOLID);
  // Bounce chain with low Spike rafters & wall-mounted side bounce kicker!
  s02.tiles[16][6] = TileType.BOUNCE;
  s02.rotations![16][6] = 0;
  fillTiles(s02, 10, 12, 12, 12, TileType.SOLID);
  s02.tiles[12][12] = TileType.BOUNCE;
  s02.rotations![12][12] = 0;
  // Ceiling spike arch forcing controlled arc
  fillTiles(s02, 14, 1, 16, 6, TileType.SOLID);
  fillTiles(s02, 14, 7, 16, 7, TileType.SPIKE, 2);
  fillTiles(s02, 17, 13, 19, 13, TileType.FALL);
  // Wall kicker pillar facing RIGHT (rot 1) after hitting floor bounce at (22, 15)
  fillTiles(s02, 22, 15, 23, 15, TileType.SOLID);
  s02.tiles[15][22] = TileType.BOUNCE;
  s02.rotations![15][22] = 0;
  fillTiles(s02, 20, 7, 21, 10, TileType.SOLID);
  s02.tiles[9][21] = TileType.BOUNCE;
  s02.rotations![9][21] = 1; // Launches RIGHT across chasm!
  fillTiles(s02, 27, 11, 29, 11, TileType.FALL);
  // Mémoire Cinétique pair (records Bounce/Dash vector at block 1, replays mid-air at block 2!) + Diagonal Turbo Bumper
  s02.tiles[13][22] = TileType.KINETIC_MEM;
  s02.tiles[10][25] = TileType.KINETIC_MEM;
  s02.tiles[13][32] = TileType.BUMPER;
  s02.rotations![13][32] = 0;
  hThin(s02, 36, 38, 12, 0);

  addEnt(s02, { id: 'c3_02_sp', kind: 'spawn', col: 2, row: 15 });
  addEnt(s02, { id: 'c3_02_cp', kind: 'checkpoint', col: 3, row: 15 });
  addEnt(s02, { id: 'c3_02_sh1', kind: 'shard', col: 15, row: 10 });
  addEnt(s02, { id: 'c3_02_sh2', kind: 'shard', col: 24, row: 8 });
  addEnt(s02, { id: 'c3_02_msh', kind: 'mega_shard', col: 28, row: 7 });
  s02.hint = 'Titane 02 : enregistre ta vitesse dans le Bloc Mémoire Cinétique, puis rejoue ton vecteur vers la Flèche Turbo !';

  // S03 (88, 60) 44×18 : Chute d'Ébène — Crumble Stairways, Conveyors & Needle Beams
  const s03 = makeRoom('c3_s03_crumble_sprint', 'TITANE 03 — Chute d’Ébène', 1, 44, 18);
  openWestDoor(s03, 12, 15, 16);
  openEastDoor(s03, 12, 15, 16);
  fillTiles(s03, 5, 16, 38, 16, TileType.SPIKE, 0);
  fillTiles(s03, 5, 17, 38, 17, TileType.SOLID);
  // Sprint conveyor into rapid FALL stepping stones
  fillTiles(s03, 6, 14, 10, 14, TileType.CONVEY_R);
  fillTiles(s03, 13, 13, 14, 13, TileType.FALL);
  fillTiles(s03, 17, 11, 18, 11, TileType.FALL);
  fillTiles(s03, 21, 9, 24, 9, TileType.CONVEY_L); // Counter-conveyor forces Dash/Double Jump!
  // Spike ceiling hazard above counter-conveyor
  fillTiles(s03, 21, 1, 24, 5, TileType.SOLID);
  fillTiles(s03, 21, 6, 24, 6, TileType.SPIKE, 2);
  hThin(s03, 27, 29, 10, 0);
  fillTiles(s03, 32, 12, 33, 12, TileType.FALL);
  fillTiles(s03, 36, 14, 37, 14, TileType.FALL);

  addEnt(s03, { id: 'c3_03_sp', kind: 'spawn', col: 2, row: 15 });
  addEnt(s03, { id: 'c3_03_cp', kind: 'checkpoint', col: 3, row: 15 });
  addEnt(s03, { id: 'c3_03_sh1', kind: 'shard', col: 18, row: 9 });
  addEnt(s03, { id: 'c3_03_sh2', kind: 'shard', col: 28, row: 8 });
  addEnt(s03, { id: 'c3_03_msh', kind: 'mega_shard', col: 33, row: 8 });
  s03.hint = 'Titane 03 : ne t’arrête jamais sur les dalles fragiles et contre le tapis inversé par un Phase Dash !';

  // S04 (132, 48) 26×30 : Parois Magnétiques — Vertical Sticky Wall-Jump & Bounce Shaft!
  // West entry rows 24..27 (floor 28) -> East top exit rows 6..9 (floor 10)
  const s04 = makeRoom('c3_s04_sticky_spire', 'TITANE 04 — Parois Magnétiques', 1, 26, 30);
  openWestDoor(s04, 24, 27, 28);
  openEastDoor(s04, 6, 9, 10);
  fillTiles(s04, 5, 28, 24, 28, TileType.SOLID);
  fillTiles(s04, 10, 28, 24, 28, TileType.PLASMA);
  fillTiles(s04, 10, 29, 24, 29, TileType.SOLID);
  // Ascending zig-zag of Sticky walls, Bounce pads & Thin Beams (<= 3.5 tiles per jump!)
  s04.tiles[28][8] = TileType.BOUNCE;
  s04.rotations![28][8] = 0;
  fillTiles(s04, 12, 24, 15, 24, TileType.SOLID);
  fillTiles(s04, 18, 20, 18, 24, TileType.STICKY); // Sticky climb wall!
  hOneway(s04, 12, 16, 21);
  fillTiles(s04, 7, 17, 7, 21, TileType.STICKY);
  hThin(s04, 8, 12, 18, 0);
  fillTiles(s04, 15, 16, 18, 16, TileType.SOLID);
  s04.tiles[16][17] = TileType.BOUNCE;
  s04.rotations![16][17] = 0;
  // Wind Turbine updraft on right shaft + Electro-Wall trim (no wall-slide!) on left overhang
  s04.tiles[25][21] = TileType.WIND;
  s04.rotations![25][21] = 0;
  // Piston Cryo-Dilatant (rot 0 = UP 3x crystal shaft under Cryo Freeze [E]!) + Electro overhang
  s04.tiles[16][15] = TileType.CRYO_PISTON;
  s04.rotations![16][15] = 0;
  fillTiles(s04, 1, 13, 5, 14, TileType.SOLID);
  fillTiles(s04, 6, 13, 6, 14, TileType.ELECTRO_WALL);
  fillTiles(s04, 10, 12, 13, 12, TileType.FALL);
  fillTiles(s04, 16, 10, 21, 10, TileType.SOLID);

  addEnt(s04, { id: 'c3_04_sp', kind: 'spawn', col: 2, row: 27 });
  addEnt(s04, { id: 'c3_04_cp', kind: 'checkpoint', col: 4, row: 27 });
  addEnt(s04, { id: 'c3_04_sh1', kind: 'shard', col: 14, row: 19 });
  addEnt(s04, { id: 'c3_04_sh2', kind: 'shard', col: 10, row: 15 });
  addEnt(s04, { id: 'c3_04_msh', kind: 'mega_shard', col: 11, row: 8 });
  s04.hint = 'Titane 04 : déclenche Cryo Freeze [E] sur le Piston Cryo (3×) pour te catapulter au-dessus de la Paroi Électrifiée !';

  // =========================================================================
  // STAGE 2 — GLACE & IMPULSION (S05–S08 · Zone 2 Frozen Sector)
  // =========================================================================

  // S05 (158, 42) 44×18 : Patinoire Orbitale — High-Speed Ice Launches & Sticky Brakes
  const s05 = makeRoom('c3_s05_ice_momentum', 'TITANE 05 — Patinoire Orbitale', 2, 44, 18);
  openWestDoor(s05, 12, 15, 16);
  openEastDoor(s05, 12, 15, 16);
  fillTiles(s05, 5, 16, 38, 16, TileType.PLASMA);
  fillTiles(s05, 5, 17, 38, 17, TileType.SOLID);
  fillTiles(s05, 6, 15, 12, 15, TileType.ICE);
  fillTiles(s05, 16, 13, 20, 13, TileType.ICE);
  s05.tiles[13][20] = TileType.STICKY; // Precision brake tile right before Spike pillar!
  fillTiles(s05, 22, 10, 23, 15, TileType.SOLID);
  fillTiles(s05, 22, 9, 23, 9, TileType.SPIKE, 0);
  fillTiles(s05, 26, 11, 30, 11, TileType.ICE);
  fillTiles(s05, 33, 13, 35, 13, TileType.FALL);
  fillTiles(s05, 37, 15, 38, 15, TileType.ICE);

  addEnt(s05, { id: 'c3_05_sp', kind: 'spawn', col: 2, row: 15 });
  addEnt(s05, { id: 'c3_05_cp', kind: 'checkpoint', col: 3, row: 15 });
  addEnt(s05, { id: 'c3_05_sh1', kind: 'shard', col: 18, row: 11 });
  addEnt(s05, { id: 'c3_05_sh2', kind: 'shard', col: 28, row: 9 });
  addEnt(s05, { id: 'c3_05_msh', kind: 'mega_shard', col: 23, row: 6 });
  s05.hint = 'Titane 05 : contrôle ton inertie sur la glace et utilise la dalle adhérente pour freiner avant les pics !';

  // S06 (202, 42) 44×18 : Traversée Cryo — Mid-Run Cryo Freeze [E] Over Deep Water
  const s06 = makeRoom('c3_s06_cryo_crossing', 'TITANE 06 — Traversée Cryo', 2, 44, 18);
  openWestDoor(s06, 12, 15, 16);
  openEastDoor(s06, 12, 15, 16);
  fillTiles(s06, 5, 16, 38, 16, TileType.WATER);
  fillTiles(s06, 5, 17, 38, 17, TileType.SOLID);
  // Floating Cryo Glass bridges + low spike ceilings forcing Dash / full speed / Cryo Freeze [E]!
  fillTiles(s06, 10, 13, 14, 13, TileType.GLASS);
  fillTiles(s06, 17, 1, 20, 10, TileType.SOLID);
  fillTiles(s06, 17, 11, 20, 11, TileType.SPIKE, 2); // Must drop low and Freeze water to cross underneath!
  fillTiles(s06, 23, 14, 25, 14, TileType.SOLID);
  s06.tiles[14][24] = TileType.BOUNCE;
  s06.rotations![14][24] = 0;
  fillTiles(s06, 28, 10, 31, 10, TileType.GLASS);
  fillTiles(s06, 33, 13, 35, 13, TileType.ICE);

  addEnt(s06, { id: 'c3_06_sp', kind: 'spawn', col: 2, row: 15 });
  addEnt(s06, { id: 'c3_06_cp', kind: 'checkpoint', col: 3, row: 15 });
  addEnt(s06, { id: 'c3_06_sh1', kind: 'shard', col: 18, row: 14 });
  addEnt(s06, { id: 'c3_06_sh2', kind: 'shard', col: 29, row: 8 });
  addEnt(s06, { id: 'c3_06_msh', kind: 'mega_shard', col: 24, row: 7 });
  s06.hint = 'Titane 06 : traverse le Verre Cryo à pleine vitesse ou fige-le avec Cryo Freeze [E] comme l’eau glacée !';

  // S07 (246, 42) 44×18 : Tapis Inversés — High-Velocity Conveyor & Low-Ceiling Precision
  const s07 = makeRoom('c3_s07_conveyor_razor', 'TITANE 07 — Tapis Inversés', 2, 44, 18);
  openWestDoor(s07, 12, 15, 16);
  openEastDoor(s07, 12, 15, 16);
  fillTiles(s07, 5, 16, 38, 16, TileType.PLASMA);
  fillTiles(s07, 5, 17, 38, 17, TileType.SOLID);
  // Alternating CONVEY_R / CONVEY_L decks with tight spike arches
  fillTiles(s07, 6, 14, 11, 14, TileType.CONVEY_R);
  fillTiles(s07, 11, 1, 13, 9, TileType.SOLID);
  fillTiles(s07, 11, 10, 13, 10, TileType.SPIKE, 2);
  fillTiles(s07, 14, 13, 19, 13, TileType.CONVEY_L);
  fillTiles(s07, 22, 11, 26, 11, TileType.CONVEY_R);
  fillTiles(s07, 26, 1, 28, 6, TileType.SOLID);
  fillTiles(s07, 26, 7, 28, 7, TileType.SPIKE, 2);
  fillTiles(s07, 29, 13, 31, 13, TileType.FALL);
  fillTiles(s07, 34, 14, 37, 14, TileType.CONVEY_L);

  addEnt(s07, { id: 'c3_07_sp', kind: 'spawn', col: 2, row: 15 });
  addEnt(s07, { id: 'c3_07_cp', kind: 'checkpoint', col: 3, row: 15 });
  addEnt(s07, { id: 'c3_07_sh1', kind: 'shard', col: 16, row: 11 });
  addEnt(s07, { id: 'c3_07_sh2', kind: 'shard', col: 24, row: 9 });
  addEnt(s07, { id: 'c3_07_msh', kind: 'mega_shard', col: 30, row: 9 });
  s07.hint = 'Titane 07 : dose tes sauts sous les arches de pics entre tapis accélérateurs et tapis inversés !';

  // S08 (290, 30) 26×30 : Puits de Cristal — Vertical Ice, Bounce & Mid-Air Crack Ascent!
  // West rows 24..27 (floor 28) -> East top rows 6..9 (floor 10)
  const s08 = makeRoom('c3_s08_crystal_well', 'TITANE 08 — Puits de Cristal', 2, 26, 30);
  openWestDoor(s08, 24, 27, 28);
  openEastDoor(s08, 6, 9, 10);
  fillTiles(s08, 5, 28, 24, 28, TileType.WATER);
  fillTiles(s08, 5, 29, 24, 29, TileType.SOLID);
  fillTiles(s08, 7, 26, 11, 26, TileType.ICE);
  s08.tiles[26][11] = TileType.BOUNCE;
  s08.rotations![26][11] = 0;
  fillTiles(s08, 15, 22, 19, 22, TileType.ICE);
  fillTiles(s08, 19, 18, 19, 21, TileType.STICKY);
  // Horizontal CRACK barrier blocking row 18 — Dash [Shift] through mid-air!
  fillTiles(s08, 11, 18, 14, 18, TileType.SOLID);
  fillTiles(s08, 15, 16, 15, 19, TileType.CRACK);
  fillTiles(s08, 7, 15, 10, 15, TileType.FALL);
  fillTiles(s08, 5, 11, 5, 15, TileType.STICKY);
  fillTiles(s08, 10, 12, 13, 12, TileType.SOLID);
  s08.tiles[12][12] = TileType.BOUNCE;
  s08.rotations![12][12] = 0;
  fillTiles(s08, 16, 10, 21, 10, TileType.ICE);

  addEnt(s08, { id: 'c3_08_sp', kind: 'spawn', col: 2, row: 27 });
  addEnt(s08, { id: 'c3_08_cp', kind: 'checkpoint', col: 3, row: 27 });
  addEnt(s08, { id: 'c3_08_sh1', kind: 'shard', col: 17, row: 20 });
  addEnt(s08, { id: 'c3_08_sh2', kind: 'shard', col: 8, row: 13 });
  addEnt(s08, { id: 'c3_08_msh', kind: 'mega_shard', col: 12, row: 8 });
  s08.hint = 'Titane 08 : brise la paroi fissurée en plein vol avec Phase Dash [Shift] pendant ton ascension !';

  // =========================================================================
  // STAGE 3 — RYTHME & PHASE (S09–S12 · Zones 3 & 4)
  // =========================================================================

  // S09 (316, 24) 44×18 : Pulsation ON/OFF — Rapid Mid-Air Switch-A / Switch-B Platforming!
  const s09 = makeRoom('c3_s09_switch_pulse', 'TITANE 09 — Pulsation ON/OFF', 3, 44, 18);
  openWestDoor(s09, 12, 15, 16);
  openEastDoor(s09, 12, 15, 16);
  fillTiles(s09, 5, 16, 38, 16, TileType.PLASMA);
  fillTiles(s09, 5, 17, 38, 17, TileType.SOLID);
  // Auto-pulsing Beat Blocks 1-2 (Cyan/Amber every 1.6s) + Conducteur Tesla cable surf over central chasm!
  fillTiles(s09, 7, 14, 10, 14, TileType.BEAT_A);
  fillTiles(s09, 13, 13, 16, 13, TileType.BEAT_B);
  fillTiles(s09, 19, 11, 22, 11, TileType.BEAT_A);
  // Tesla Conduit bridge from (21, 9) -> wires -> (26, 9)
  s09.tiles[9][21] = TileType.TESLA_NODE;
  for (let wc = 21; wc <= 26; wc++) s09.wires![9][wc] = WireType.CONDUIT;
  s09.tiles[9][26] = TileType.TESLA_NODE;
  fillTiles(s09, 25, 12, 28, 12, TileType.BEAT_B);
  fillTiles(s09, 31, 13, 34, 13, TileType.BEAT_A);
  fillTiles(s09, 36, 15, 38, 15, TileType.FALL);

  addEnt(s09, { id: 'c3_09_sp', kind: 'spawn', col: 2, row: 15 });
  addEnt(s09, { id: 'c3_09_cp', kind: 'checkpoint', col: 3, row: 15 });
  addEnt(s09, { id: 'c3_09_sh1', kind: 'shard', col: 15, row: 11 });
  addEnt(s09, { id: 'c3_09_sh2', kind: 'shard', col: 27, row: 10 });
  addEnt(s09, { id: 'c3_09_msh', kind: 'mega_shard', col: 23, row: 7 });
  s09.hint = 'Titane 09 : synchronise tes sauts sur les Blocs Rythmiques 1-2 et Dash [Shift] dans le Conducteur Tesla !';

  // S10 (360, 24) 44×18 : Circuits Tesla — Dual 90° Tesla Wire Surfing Circuits & CRACK Wall Chain!
  const s10 = makeRoom('c3_s10_breach_corridor', 'TITANE 10 — Circuits Tesla', 3, 44, 18);
  openWestDoor(s10, 12, 15, 16);
  openEastDoor(s10, 12, 15, 16);
  fillTiles(s10, 5, 16, 38, 16, TileType.PLASMA);
  fillTiles(s10, 5, 17, 38, 17, TileType.SOLID);
  // Circuit Tesla 1: 90° elbow cable zipping Nova over the chasm onto the FALL deck!
  fillTiles(s10, 7, 14, 9, 14, TileType.SOLID);
  s10.tiles[12][10] = TileType.TESLA_NODE;
  for (let wc = 10; wc <= 13; wc++) s10.wires![12][wc] = WireType.CONDUIT;
  s10.wires![11][13] = WireType.CONDUIT;
  s10.wires![11][14] = WireType.CONDUIT;
  s10.tiles[11][14] = TileType.TESLA_NODE;
  fillTiles(s10, 15, 13, 17, 13, TileType.FALL);
  fillTiles(s10, 19, 14, 20, 14, TileType.SOLID);
  s10.tiles[14][20] = TileType.BOUNCE;
  s10.rotations![14][20] = 0;
  fillTiles(s10, 23, 1, 23, 7, TileType.SOLID);
  fillTiles(s10, 23, 8, 23, 11, TileType.CRACK);
  fillTiles(s10, 23, 12, 23, 15, TileType.SOLID);
  hThin(s10, 26, 28, 11, 0);
  // Circuit Tesla 2: high-speed overhead conduit bypass straight to the exit landing!
  s10.tiles[10][29] = TileType.TESLA_NODE;
  for (let wc = 29; wc <= 34; wc++) s10.wires![10][wc] = WireType.CONDUIT;
  s10.tiles[10][34] = TileType.TESLA_NODE;
  fillTiles(s10, 34, 13, 37, 13, TileType.FALL);

  addEnt(s10, { id: 'c3_10_sp', kind: 'spawn', col: 2, row: 15 });
  addEnt(s10, { id: 'c3_10_cp', kind: 'checkpoint', col: 3, row: 15 });
  addEnt(s10, { id: 'c3_10_sh1', kind: 'shard', col: 15, row: 11 });
  addEnt(s10, { id: 'c3_10_sh2', kind: 'shard', col: 27, row: 9 });
  addEnt(s10, { id: 'c3_10_msh', kind: 'mega_shard', col: 32, row: 8 });
  s10.hint = 'Titane 10 : Dash [Shift] dans les Conducteurs Tesla pour surfer les câbles à 90° et ressortir plein gaz !';

  // S11 (404, 24) 44×18 : Élan des Portails — Dual Portal A & B + Mémoire Cinétique + Grapple Anchor!
  const s11 = makeRoom('c3_s11_portal_slingshot', 'TITANE 11 — Élan des Portails', 4, 44, 18);
  openWestDoor(s11, 12, 15, 16);
  openEastDoor(s11, 12, 15, 16);
  fillTiles(s11, 5, 16, 38, 16, TileType.PLASMA);
  fillTiles(s11, 5, 17, 38, 17, TileType.SOLID);
  // Divider wall 1 at col 15 -> enter PORTAL_A (11, 13) -> shoots RIGHT out of PORTAL_A (17, 9, rot 1) into Kinetic Memory!
  fillTiles(s11, 15, 1, 15, 15, TileType.SOLID);
  fillTiles(s11, 7, 14, 12, 14, TileType.SOLID);
  s11.tiles[13][11] = TileType.PORTAL_A;
  s11.rotations![13][11] = 0;
  s11.tiles[9][17] = TileType.PORTAL_A;
  s11.rotations![9][17] = 1; // Launch RIGHT!
  fillTiles(s11, 17, 10, 18, 10, TileType.FALL);
  s11.tiles[10][20] = TileType.KINETIC_MEM; // Captures Portal A exit momentum!
  fillTiles(s11, 21, 12, 24, 12, TileType.FALL);
  s11.tiles[10][24] = TileType.KINETIC_MEM; // Replays momentum right toward Portal B!
  // Divider wall 2 at col 29 -> enter PORTAL_B (27, 13) -> shoots RIGHT out of PORTAL_B (31, 8, rot 1) -> Grapple Anchor!
  fillTiles(s11, 29, 1, 29, 15, TileType.SOLID);
  fillTiles(s11, 26, 14, 28, 14, TileType.SOLID);
  s11.tiles[13][27] = TileType.PORTAL_B;
  s11.rotations![13][27] = 0;
  s11.tiles[8][31] = TileType.PORTAL_B;
  s11.rotations![8][31] = 1; // Launch RIGHT!
  fillTiles(s11, 31, 9, 32, 9, TileType.FALL);
  hThin(s11, 35, 37, 12, 0);

  addEnt(s11, { id: 'c3_11_sp', kind: 'spawn', col: 2, row: 15 });
  addEnt(s11, { id: 'c3_11_cp', kind: 'checkpoint', col: 3, row: 15 });
  addEnt(s11, { id: 'c3_11_gr1', kind: 'grapple_node', col: 34, row: 9 });
  addEnt(s11, { id: 'c3_11_sh1', kind: 'shard', col: 22, row: 9 });
  addEnt(s11, { id: 'c3_11_sh2', kind: 'shard', col: 34, row: 11 });
  addEnt(s11, { id: 'c3_11_msh', kind: 'mega_shard', col: 36, row: 7 });
  s11.hint = 'Titane 11 : capture ton élan de Portail dans la Mémoire Cinétique, puis accroche l’Ancre Grappin [C] !';

  // S12 (448, 12) 26×30 : Horloge Laser — Vertical Slow-Time [Q] Laser Gate & Moving Platform Tower!
  // West rows 24..27 (floor 28) -> East top rows 6..9 (floor 10)
  const s12 = makeRoom('c3_s12_laser_clockwork', 'TITANE 12 — Horloge Laser', 4, 26, 30);
  openWestDoor(s12, 24, 27, 28);
  openEastDoor(s12, 6, 9, 10);
  fillTiles(s12, 5, 28, 24, 28, TileType.PLASMA);
  fillTiles(s12, 5, 29, 24, 29, TileType.SOLID);
  // Tiered ascent with timed LASER_GATE curtains & moving platforms
  fillTiles(s12, 7, 26, 10, 26, TileType.SOLID);
  fillTiles(s12, 12, 22, 12, 25, TileType.LASER_GATE);
  fillTiles(s12, 15, 24, 19, 24, TileType.SOLID);
  s12.tiles[24][18] = TileType.BOUNCE;
  s12.rotations![24][18] = 0;
  fillTiles(s12, 11, 20, 15, 20, TileType.FALL);
  fillTiles(s12, 6, 18, 9, 18, TileType.SOLID);
  s12.tiles[18][7] = TileType.BOUNCE;
  s12.rotations![18][7] = 0;
  fillTiles(s12, 11, 14, 15, 14, TileType.SOLID);
  fillTiles(s12, 16, 11, 16, 14, TileType.LASER_GATE);
  fillTiles(s12, 18, 12, 21, 12, TileType.FALL);
  hOneway(s12, 17, 21, 10);

  addEnt(s12, { id: 'c3_12_sp', kind: 'spawn', col: 2, row: 27 });
  addEnt(s12, { id: 'c3_12_cp', kind: 'checkpoint', col: 3, row: 27 });
  addEnt(s12, { id: 'c3_12_plh', kind: 'plat_h', col: 13, row: 17, moveDist: 3.0, moveSpeed: 1.8 });
  addEnt(s12, { id: 'c3_12_sh1', kind: 'shard', col: 17, row: 22 });
  addEnt(s12, { id: 'c3_12_sh2', kind: 'shard', col: 13, row: 12 });
  addEnt(s12, { id: 'c3_12_msh', kind: 'mega_shard', col: 7, row: 13 });
  s12.hint = 'Titane 12 : cristallise les lasers avec Cryo [E] pour surfer dessus ! Pose un Ancrage Temporel [T] pour le Mega-Éclat.';

  // =========================================================================
  // STAGE 4 — SOMMET DE TITANE (S13–S16 · Zone 5 The Collapse)
  // =========================================================================

  // S13 (474, 6) 44×18 : Pendules d'Obsidienne — Swinging Pendulum V-18 Gauntlet!
  const s13 = makeRoom('c3_s13_pendulum_bridge', 'TITANE 13 — Pendules d’Obsidienne', 5, 44, 18);
  openWestDoor(s13, 12, 15, 16);
  openEastDoor(s13, 12, 15, 16);
  fillTiles(s13, 5, 16, 38, 16, TileType.PLASMA);
  fillTiles(s13, 5, 17, 38, 17, TileType.SOLID);
  hThin(s13, 7, 10, 14, 0);
  fillTiles(s13, 13, 13, 16, 13, TileType.FALL);
  fillTiles(s13, 19, 14, 22, 14, TileType.SOLID);
  s13.tiles[14][21] = TileType.BOUNCE;
  s13.rotations![14][21] = 0;
  fillTiles(s13, 25, 11, 28, 11, TileType.FALL);
  hThin(s13, 31, 34, 13, 0);
  fillTiles(s13, 36, 15, 38, 15, TileType.FALL);

  addEnt(s13, { id: 'c3_13_sp', kind: 'spawn', col: 2, row: 15 });
  addEnt(s13, { id: 'c3_13_cp', kind: 'checkpoint', col: 3, row: 15 });
  addEnt(s13, { id: 'c3_13_p1', kind: 'pendulum', col: 14, row: 2 });
  addEnt(s13, { id: 'c3_13_p2', kind: 'pendulum', col: 27, row: 2 });
  addEnt(s13, { id: 'c3_13_sh1', kind: 'shard', col: 14, row: 11 });
  addEnt(s13, { id: 'c3_13_sh2', kind: 'shard', col: 27, row: 9 });
  addEnt(s13, { id: 'c3_13_msh', kind: 'mega_shard', col: 32, row: 9 });
  s13.hint = 'Titane 13 : synchronise tes sauts et Slow Time [Q] entre les deux pendules d’obsidienne !';

  // S14 (518, 6) 44×18 : Synthèse Cinétique — Ice + Water Cryo + Crack + Switch ON/OFF + Bounce!
  const s14 = makeRoom('c3_s14_kinetic_synthesis', 'TITANE 14 — Synthèse Cinétique', 5, 44, 18);
  openWestDoor(s14, 12, 15, 16);
  openEastDoor(s14, 12, 15, 16);
  fillTiles(s14, 5, 16, 19, 16, TileType.WATER);
  fillTiles(s14, 20, 16, 38, 16, TileType.PLASMA);
  fillTiles(s14, 5, 17, 38, 17, TileType.SOLID);
  // Ice run -> Cryo Freeze water hop -> Bounce -> Mid-air CRACK dash -> Switch TRIG -> Switch B landing!
  fillTiles(s14, 6, 14, 10, 14, TileType.ICE);
  fillTiles(s14, 15, 14, 17, 14, TileType.SOLID);
  s14.tiles[14][16] = TileType.BOUNCE;
  s14.rotations![14][16] = 0;
  fillTiles(s14, 20, 1, 20, 8, TileType.SOLID);
  fillTiles(s14, 20, 9, 20, 12, TileType.CRACK);
  fillTiles(s14, 20, 13, 20, 15, TileType.SOLID);
  fillTiles(s14, 22, 12, 25, 12, TileType.SWITCH_A);
  s14.tiles[10][26] = TileType.SWITCH_TRIG;
  fillTiles(s14, 28, 11, 31, 11, TileType.SWITCH_B);
  fillTiles(s14, 34, 13, 36, 13, TileType.FALL);

  addEnt(s14, { id: 'c3_14_sp', kind: 'spawn', col: 2, row: 15 });
  addEnt(s14, { id: 'c3_14_cp', kind: 'checkpoint', col: 3, row: 15 });
  addEnt(s14, { id: 'c3_14_sh1', kind: 'shard', col: 13, row: 12 });
  addEnt(s14, { id: 'c3_14_sh2', kind: 'shard', col: 29, row: 9 });
  addEnt(s14, { id: 'c3_14_msh', kind: 'mega_shard', col: 35, row: 9 });
  s14.hint = 'Titane 14 : glace, Cryo [E], rebond, Phase Dash [Shift] dans la brèche et Switch ON/OFF en un seul souffle !';

  // S15 (562, -6) 26×30 : La Flèche Finale — Ultimate Vertical Spire (All Platforming Blocks!)
  // West rows 24..27 (floor 28) -> East top rows 6..9 (floor 10)
  const s15 = makeRoom('c3_s15_final_spire', 'TITANE 15 — La Flèche Finale', 5, 26, 30);
  openWestDoor(s15, 24, 27, 28);
  openEastDoor(s15, 6, 9, 10);
  fillTiles(s15, 5, 28, 24, 28, TileType.PLASMA);
  fillTiles(s15, 5, 29, 24, 29, TileType.SOLID);
  // Multi-tier climb: Bounce -> FALL -> Sticky wall -> Switch B -> Crack window -> Laser Gate -> Top deck!
  fillTiles(s15, 7, 26, 9, 26, TileType.SOLID);
  s15.tiles[26][8] = TileType.BOUNCE;
  s15.rotations![26][8] = 0;
  fillTiles(s15, 13, 23, 16, 23, TileType.FALL);
  fillTiles(s15, 20, 19, 20, 23, TileType.STICKY);
  s15.tiles[19][17] = TileType.SWITCH_TRIG;
  fillTiles(s15, 11, 19, 15, 19, TileType.SWITCH_B);
  fillTiles(s15, 6, 16, 9, 16, TileType.ICE);
  s15.tiles[16][7] = TileType.BOUNCE;
  s15.rotations![16][7] = 0;
  s15.tiles[16][9] = TileType.CRYO_PISTON;
  s15.rotations![16][9] = 0; // 3x Cryo boost straight up!
  s15.tiles[13][10] = TileType.KINETIC_MEM;
  fillTiles(s15, 12, 12, 12, 14, TileType.CRACK);
  hThin(s15, 13, 16, 13, 0);
  fillTiles(s15, 18, 9, 18, 12, TileType.LASER_GATE);
  hBridgeDeck(s15, 19, 21, 10);

  addEnt(s15, { id: 'c3_15_sp', kind: 'spawn', col: 2, row: 27 });
  addEnt(s15, { id: 'c3_15_cp', kind: 'checkpoint', col: 3, row: 27 });
  addEnt(s15, { id: 'c3_15_arc', kind: 'plat_arc', col: 14, row: 16, arcDeg: 360, arcRadius: 2.0, moveSpeed: 1.6 });
  addEnt(s15, { id: 'c3_15_gr1', kind: 'grapple_node', col: 17, row: 15 });
  addEnt(s15, { id: 'c3_15_sh1', kind: 'shard', col: 14, row: 21 });
  addEnt(s15, { id: 'c3_15_sh2', kind: 'shard', col: 14, row: 11 });
  addEnt(s15, { id: 'c3_15_msh', kind: 'mega_shard', col: 7, row: 11 });
  s15.hint = 'Titane 15 : Piston Cryo [E], Mémoire Cinétique, Surf sur Laser Cryo et Grappin [C] jusqu’au sommet !';

  // S16 (588, -12) 48×18 : Couronne de Titane — Blistering Finale Sprint -> Victory Exit Portal!
  const s16 = makeRoom('c3_s16_titanium_crown', 'TITANE 16 — Couronne de Titane', 5, 48, 18);
  openWestDoor(s16, 12, 15, 16);
  fillTiles(s16, 5, 16, 39, 16, TileType.PLASMA);
  fillTiles(s16, 5, 17, 39, 17, TileType.SOLID);
  fillTiles(s16, 40, 16, 46, 16, TileType.SOLID);
  // Final crescendo: Conveyor -> Turbo Bumper -> Cryo Glass -> Portal A -> Kinetic Memory -> Beat Block -> Tesla Surf -> Grapple Finale!
  fillTiles(s16, 6, 14, 9, 14, TileType.CONVEY_R);
  s16.tiles[13][10] = TileType.BUMPER;
  s16.rotations![13][10] = 0; // Diagonal ↗ turbo launch!
  fillTiles(s16, 13, 11, 15, 11, TileType.GLASS);
  fillTiles(s16, 18, 12, 20, 12, TileType.SOLID);
  s16.tiles[11][19] = TileType.PORTAL_A;
  s16.rotations![11][19] = 0;
  fillTiles(s16, 22, 1, 22, 15, TileType.SOLID); // Solid monolith bypassed by Portal A!
  s16.tiles[8][24] = TileType.PORTAL_A;
  s16.rotations![8][24] = 1; // Launches RIGHT into Kinetic Memory!
  fillTiles(s16, 24, 9, 25, 9, TileType.FALL);
  s16.tiles[9][26] = TileType.KINETIC_MEM;
  fillTiles(s16, 28, 11, 30, 11, TileType.BEAT_A);
  // Final Conducteur Tesla wire burst straight over the plasma pit to the Grapple & Exit!
  s16.tiles[10][31] = TileType.TESLA_NODE;
  for (let wc = 31; wc <= 35; wc++) s16.wires![10][wc] = WireType.CONDUIT;
  s16.tiles[10][35] = TileType.TESLA_NODE;
  hThin(s16, 35, 38, 13, 0);

  addEnt(s16, { id: 'c3_16_sp', kind: 'spawn', col: 2, row: 15 });
  addEnt(s16, { id: 'c3_16_cp', kind: 'checkpoint', col: 3, row: 15 });
  addEnt(s16, { id: 'c3_16_gr1', kind: 'grapple_node', col: 38, row: 10 });
  addEnt(s16, { id: 'c3_16_pen', kind: 'pendulum', col: 36, row: 2 });
  addEnt(s16, { id: 'c3_16_sh1', kind: 'shard', col: 14, row: 9 });
  addEnt(s16, { id: 'c3_16_sh2', kind: 'shard', col: 29, row: 9 });
  addEnt(s16, { id: 'c3_16_msh', kind: 'mega_shard', col: 37, row: 7 });
  addEnt(s16, { id: 'c3_16_exit', kind: 'exit', col: 44, row: 15 });
  s16.hint = 'Couronne de Titane : Bumper Turbo, Verre Cryo, Mémoire Cinétique, Surf Tesla et Grappin [C] vers la Victoire !';

  const cutscenes: CutsceneSequence[] = [
    {
      id: 'c3_cs_intro',
      title: 'Chapitre III · L’Ascension de Titane',
      steps: [
        {
          id: 'c3_i1',
          type: 'title_card',
          kicker: 'CHAPITRE III · 16 SALLES · PLATEFORME LINÉAIRE PURE',
          title: 'L’ASCENSION DE TITANE',
          subtitle: 'Parcours d’Adresse Extrême · Sans Gravité Inversée',
          zone: 0,
          durationSec: 2.2,
        },
        {
          id: 'c3_i2',
          type: 'dialogue',
          speaker: 'ai',
          name: 'STATION AI · HELIOS',
          mood: 'alert',
          text: 'Protocole Titane engagé : aucune énigme de câblage, aucune inversion de gravité. Seuls votre Double Saut, Phase Dash [Shift], Cryo [E] et Slow Time [Q] vous mèneront au sommet.',
        },
        {
          id: 'c3_i3',
          type: 'dialogue',
          speaker: 'nova',
          name: 'NOVA-09',
          mood: 'calm',
          text: 'Seize épreuves d’adresse pure, un point de sauvegarde à chaque salle. En avant.',
        },
      ],
    },
  ];

  return {
    id: 'world_starter_chapter3_titanium',
    name: 'Chapitre III — L’Ascension de Titane (16 Salles)',
    startRoomId: s01.id,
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
      // Stage 1 — Acier & Élan
      { level: s01, worldCol: 0, worldRow: 60 },
      { level: s02, worldCol: 44, worldRow: 60 },
      { level: s03, worldCol: 88, worldRow: 60 },
      { level: s04, worldCol: 132, worldRow: 48 },
      // Stage 2 — Glace & Impulsion
      { level: s05, worldCol: 158, worldRow: 42 },
      { level: s06, worldCol: 202, worldRow: 42 },
      { level: s07, worldCol: 246, worldRow: 42 },
      { level: s08, worldCol: 290, worldRow: 30 },
      // Stage 3 — Rythme & Phase
      { level: s09, worldCol: 316, worldRow: 24 },
      { level: s10, worldCol: 360, worldRow: 24 },
      { level: s11, worldCol: 404, worldRow: 24 },
      { level: s12, worldCol: 448, worldRow: 12 },
      // Stage 4 — Sommet de Titane
      { level: s13, worldCol: 474, worldRow: 6 },
      { level: s14, worldCol: 518, worldRow: 6 },
      { level: s15, worldCol: 562, worldRow: -6 },
      { level: s16, worldCol: 588, worldRow: -12 },
    ],
    cutscenes,
    isBuiltIn: true,
  };
}
