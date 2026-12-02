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
// CHAPTER IV — RÉSEAU TESLA (12 Écrans Courts · Plateforme Précision Celeste)
// ============================================================================
// Pure Celeste-style minimalist precision design:
// - Compact, single-screen rooms (24×16 horizontal / 22×20 vertical) with an
//   instant-retry Checkpoint right at every room entrance.
// - ZERO Gravity Inversion, ZERO enemies, ZERO block clutter.
// - ONLY 2 signature original Gravity Protocol mechanics pushed to their limit:
//     1) Conducteur Tesla (TESLA_NODE + CONDUIT + SWITCH -> E_GATE)
//     2) Bloc Mémoire Cinétique (KINETIC_MEM vector record & replay)
// - Pure athletic kit: Jump, Wall-Jump, Double Jump & 8-Dir Phase Dash [Shift].
// - 4-Act Kishōtenketsu progression:
//     Act 1 (R01-R03): Conducteur Tesla mastery (straight, 90° L-turn, jump-cancel)
//     Act 2 (R04-R06): Mémoire Cinétique mastery (horizontal, diagonal ↗, vertical ↑)
//     Act 3 (R07-R09): Synergy twists (Tesla->Kinetic capture, Switch->E_GATE, T-fork)
//     Act 4 (R10-R12): High-skill compact climax gauntlet -> Victory Portal!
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

function wireLine(lvl: LevelData, c0: number, r0: number, c1: number, r1: number): void {
  if (!lvl.wires) return;
  const dc = Math.sign(c1 - c0);
  const dr = Math.sign(r1 - r0);
  let c = c0;
  let r = r0;
  let guard = 0;
  while (guard++ < 64) {
    if (r >= 0 && r < lvl.rows && c >= 0 && c < lvl.cols) {
      if (lvl.wires[r][c] === WireType.NONE) {
        lvl.wires[r][c] = WireType.CONDUIT;
      }
    }
    if (c === c1 && r === r1) break;
    if (c !== c1) c += dc;
    else if (r !== r1) r += dr;
  }
}

function openWestDoor(lvl: LevelData, r0: number, r1: number, floorRow: number, padRight = 4): void {
  fillTiles(lvl, 0, r0, 0, r1, TileType.AIR);
  fillTiles(lvl, 0, floorRow, padRight, floorRow, TileType.SOLID);
  if (floorRow + 1 < lvl.rows) {
    fillTiles(lvl, 0, floorRow + 1, padRight, lvl.rows - 1, TileType.SOLID);
  }
}

function openEastDoor(lvl: LevelData, r0: number, r1: number, floorRow: number, padLeft = 4): void {
  const cMax = lvl.cols - 1;
  fillTiles(lvl, cMax, r0, cMax, r1, TileType.AIR);
  fillTiles(lvl, cMax - padLeft, floorRow, cMax, floorRow, TileType.SOLID);
  if (floorRow + 1 < lvl.rows) {
    fillTiles(lvl, cMax - padLeft, floorRow + 1, cMax, lvl.rows - 1, TileType.SOLID);
  }
}

function addEnt(lvl: LevelData, ent: PlacedEntity): void {
  lvl.entities.push(ent);
}

function makeCompactRoom(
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
    freeze: false,
    slowTime: false,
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

export function createChapterFourWorld(): WorldData {
  // =========================================================================
  // ACTE I — CONDUCTEUR TESLA (R01–R03 · Zone 3 Electric Core)
  // =========================================================================

  // R01 (0, 40) 24×16 : Impulsion Tesla — Intro droite dans un conducteur sous arche de pics
  const r01 = makeCompactRoom('c4_r01_tesla_spark', 'TESLA 01 — Impulsion', 3, 24, 16);
  openEastDoor(r01, 10, 13, 14, 4);
  fillTiles(r01, 1, 14, 4, 14, TileType.SOLID);
  fillTiles(r01, 5, 14, 18, 14, TileType.PLASMA);
  // Spiked overhang forcing a clean horizontal Tesla thread underneath!
  fillTiles(r01, 8, 1, 10, 7, TileType.SOLID);
  fillTiles(r01, 8, 8, 10, 8, TileType.SPIKE, 2);
  // Cable 1: (5, 11) -> (11, 11)
  r01.tiles[11][5] = TileType.TESLA_NODE;
  wireLine(r01, 5, 11, 11, 11);
  r01.tiles[11][11] = TileType.TESLA_NODE;
  // Tiny mid breather pillar
  fillTiles(r01, 12, 13, 13, 13, TileType.SOLID);
  // Cable 2: (14, 11) -> (18, 11) right onto East exit ledge!
  r01.tiles[11][14] = TileType.TESLA_NODE;
  wireLine(r01, 14, 11, 18, 11);
  r01.tiles[11][18] = TileType.TESLA_NODE;

  addEnt(r01, { id: 'c4_01_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(r01, { id: 'c4_01_st', kind: 'story_trigger', col: 2, row: 13, cutsceneId: 'c4_cs_intro' });
  addEnt(r01, { id: 'c4_01_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(r01, { id: 'c4_01_sh1', kind: 'shard', col: 12, row: 11 });
  addEnt(r01, { id: 'c4_01_msh', kind: 'mega_shard', col: 12, row: 5 });
  r01.hint = 'Tesla 01 : fais un Phase Dash [Shift] dans le Conducteur Tesla pour surfer les câbles à haute vitesse !';

  // R02 (24, 40) 24×16 : Virage 90° — L-turn vertical launch over central spiked wall + descending return cable
  const r02 = makeCompactRoom('c4_r02_right_angle', 'TESLA 02 — Virage 90°', 3, 24, 16);
  openWestDoor(r02, 10, 13, 14, 4);
  openEastDoor(r02, 10, 13, 14, 4);
  fillTiles(r02, 5, 14, 18, 14, TileType.PLASMA);
  // Central spiked monolith separating West & East halves
  fillTiles(r02, 11, 6, 12, 14, TileType.SOLID);
  fillTiles(r02, 11, 5, 12, 5, TileType.SPIKE, 0);
  // Cable 1: 90° L-turn UP! (5, 12) -> (9, 12) -> (9, 6) shoots Nova vertically over monolith!
  r02.tiles[12][5] = TileType.TESLA_NODE;
  wireLine(r02, 5, 12, 9, 12);
  wireLine(r02, 9, 12, 9, 6);
  r02.tiles[6][9] = TileType.TESLA_NODE;
  // High narrow perch right of monolith
  fillTiles(r02, 13, 8, 14, 8, TileType.SOLID);
  // Cable 2: 90° descending hook (15, 7) -> (15, 11) -> (18, 11) launching straight to East exit!
  r02.tiles[7][15] = TileType.TESLA_NODE;
  wireLine(r02, 15, 7, 15, 11);
  wireLine(r02, 15, 11, 18, 11);
  r02.tiles[11][18] = TileType.TESLA_NODE;

  addEnt(r02, { id: 'c4_02_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(r02, { id: 'c4_02_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(r02, { id: 'c4_02_sh1', kind: 'shard', col: 11, row: 3 });
  addEnt(r02, { id: 'c4_02_msh', kind: 'mega_shard', col: 17, row: 4 });
  r02.hint = 'Tesla 02 : les câbles prennent les virages à 90° et t’éjectent dans leur axe final en rechargeant ton Dash !';

  // R03 (48, 40) 24×16 : Éjection en Vol — Mid-surf Jump-Cancel over spiked barrier!
  const r03 = makeCompactRoom('c4_r03_jump_cancel', 'TESLA 03 — Éjection en Vol', 3, 24, 16);
  openWestDoor(r03, 10, 13, 14, 4);
  openEastDoor(r03, 10, 13, 14, 4);
  fillTiles(r03, 5, 14, 18, 14, TileType.PLASMA);
  // Long horizontal rail (5, 11) -> (16, 11) running toward a wall with spikes!
  r03.tiles[11][5] = TileType.TESLA_NODE;
  wireLine(r03, 5, 11, 16, 11);
  r03.tiles[11][16] = TileType.TESLA_NODE;
  // Mid wall blocking the lower path at col 17 (rows 9..14) with spikes on left & top
  fillTiles(r03, 17, 10, 17, 14, TileType.SOLID);
  r03.tiles[9][17] = TileType.SPIKE;
  r03.rotations![9][17] = 0;
  // Upper safe sky-deck reachable by pressing JUMP mid-surf around cols 10..13!
  fillTiles(r03, 12, 7, 15, 7, TileType.ONEWAY);
  // Low ceiling spike tooth at (8..9, 1..5) so you must time your Jump-Cancel past col 10!
  fillTiles(r03, 8, 1, 9, 5, TileType.SOLID);
  fillTiles(r03, 8, 6, 9, 6, TileType.SPIKE, 2);

  addEnt(r03, { id: 'c4_03_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(r03, { id: 'c4_03_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(r03, { id: 'c4_03_sh1', kind: 'shard', col: 14, row: 5 });
  addEnt(r03, { id: 'c4_03_msh', kind: 'mega_shard', col: 18, row: 5 });
  r03.hint = 'Tesla 03 : appuie sur Saut [Espace] PENDANT le surf pour t’éjecter tôt avec tout ton élan par-dessus le mur !';

  // =========================================================================
  // ACTE II — MÉMOIRE CINÉTIQUE (R04–R06 · Zone 4 Core Vault)
  // =========================================================================

  // R04 (72, 40) 24×16 : Écho Cinétique — Record horizontal Dash & chain-replay across chasm
  const r04 = makeCompactRoom('c4_r04_kinetic_echo', 'TESLA 04 — Écho Cinétique', 4, 24, 16);
  openWestDoor(r04, 10, 13, 14, 4);
  openEastDoor(r04, 10, 13, 14, 4);
  fillTiles(r04, 5, 14, 18, 14, TileType.PLASMA);
  // Ceiling spike arch forcing a flat horizontal trajectory across the whole room
  fillTiles(r04, 8, 1, 16, 7, TileType.SOLID);
  fillTiles(r04, 8, 8, 16, 8, TileType.SPIKE, 2);
  // Kinetic Memory chain: Record horizontal Dash at (5, 12) -> Relay 1 at (10, 12) -> Relay 2 at (15, 12)!
  r04.tiles[12][5] = TileType.KINETIC_MEM;
  fillTiles(r04, 8, 13, 9, 13, TileType.SOLID);
  r04.tiles[12][10] = TileType.KINETIC_MEM;
  r04.tiles[12][15] = TileType.KINETIC_MEM;

  addEnt(r04, { id: 'c4_04_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(r04, { id: 'c4_04_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(r04, { id: 'c4_04_sh1', kind: 'shard', col: 12, row: 11 });
  addEnt(r04, { id: 'c4_04_msh', kind: 'mega_shard', col: 17, row: 10 });
  r04.hint = 'Tesla 04 : Dash horizontal dans le 1er Bloc Mémoire Cinétique — les suivants rejouent exactement ce vecteur !';

  // R05 (96, 40) 24×16 : Vecteur Diagonal — Program an Up-Right (↗) diagonal Dash to vault rising spike spires!
  const r05 = makeCompactRoom('c4_r05_diagonal_vector', 'TESLA 05 — Vecteur Diagonal', 4, 24, 16);
  openWestDoor(r05, 10, 13, 14, 4);
  openEastDoor(r05, 10, 13, 14, 4);
  fillTiles(r05, 5, 14, 18, 14, TileType.PLASMA);
  // Block 1 right above start ledge — Dash Up-Right (↗) to stamp a rising diagonal vector!
  r05.tiles[12][5] = TileType.KINETIC_MEM;
  // Rising spike spires forcing diagonal arcs!
  fillTiles(r05, 8, 11, 8, 14, TileType.SOLID);
  r05.tiles[10][8] = TileType.SPIKE;
  r05.rotations![10][8] = 0;
  // Relay 2 mid-air
  r05.tiles[9][10] = TileType.KINETIC_MEM;
  // Spire 2
  fillTiles(r05, 13, 9, 13, 14, TileType.SOLID);
  r05.tiles[8][13] = TileType.SPIKE;
  r05.rotations![8][13] = 0;
  // Relay 3 mid-air
  r05.tiles[7][15] = TileType.KINETIC_MEM;
  // High exit guard spire
  fillTiles(r05, 17, 10, 17, 14, TileType.SOLID);
  r05.tiles[9][17] = TileType.SPIKE;
  r05.rotations![9][17] = 0;

  addEnt(r05, { id: 'c4_05_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(r05, { id: 'c4_05_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(r05, { id: 'c4_05_sh1', kind: 'shard', col: 11, row: 6 });
  addEnt(r05, { id: 'c4_05_msh', kind: 'mega_shard', col: 16, row: 3 });
  r05.hint = 'Tesla 05 : programme un Dash diagonal ↗ dans le 1er bloc pour survoler toute la rangée de flèches !';

  // R06 (120, 36) 22×20 : Cheminée Cinétique — Compact Vertical Ascent (West floor 18 -> East top floor 8)
  const r06 = makeCompactRoom('c4_r06_kinetic_chimney', 'TESLA 06 — Cheminée Cinétique', 4, 22, 20);
  openWestDoor(r06, 14, 17, 18, 4);
  openEastDoor(r06, 4, 7, 8, 4);
  fillTiles(r06, 5, 18, 20, 18, TileType.PLASMA);
  // Starting pedestal & vertical Kinetic Memory column + Wall-Jump ribs!
  fillTiles(r06, 5, 17, 7, 17, TileType.SOLID);
  r06.tiles[15][6] = TileType.KINETIC_MEM; // Dash UP (↑) here!
  // Wall-jump central spine + alternating spike teeth
  fillTiles(r06, 10, 12, 10, 16, TileType.SOLID);
  r06.tiles[11][10] = TileType.SPIKE;
  r06.rotations![11][10] = 0;
  r06.tiles[12][7] = TileType.KINETIC_MEM;
  // Mid left ledge + upper right chimney
  fillTiles(r06, 3, 10, 5, 10, TileType.SOLID);
  r06.tiles[8][7] = TileType.KINETIC_MEM;
  fillTiles(r06, 12, 5, 12, 9, TileType.SOLID);
  r06.tiles[10][12] = TileType.SPIKE;
  r06.rotations![10][12] = 2;
  r06.tiles[7][14] = TileType.KINETIC_MEM;
  fillTiles(r06, 14, 9, 16, 9, TileType.ONEWAY);

  addEnt(r06, { id: 'c4_06_sp', kind: 'spawn', col: 2, row: 17 });
  addEnt(r06, { id: 'c4_06_cp', kind: 'checkpoint', col: 3, row: 17 });
  addEnt(r06, { id: 'c4_06_sh1', kind: 'shard', col: 4, row: 8 });
  addEnt(r06, { id: 'c4_06_msh', kind: 'mega_shard', col: 9, row: 4 });
  r06.hint = 'Tesla 06 : ascension verticale ! Enregistre un Dash vers le haut ↑ et rebondis de relais en relais.';

  // =========================================================================
  // ACTE III — SYNERGIES TESLA × CINÉTIQUE (R07–R09 · Zone 3 & Zone 5)
  // =========================================================================

  // R07 (142, 30) 24×16 : Transfert de Flux — Tesla Eruption (760px/s) captured straight into Kinetic Memory!
  const r07 = makeCompactRoom('c4_r07_flux_transfer', 'TESLA 07 — Transfert de Flux', 3, 24, 16);
  openWestDoor(r07, 10, 13, 14, 4);
  openEastDoor(r07, 10, 13, 14, 4);
  fillTiles(r07, 5, 14, 18, 14, TileType.PLASMA);
  // Short Tesla accelerator (5, 12) -> (8, 12) erupts straight into KINETIC_MEM (9, 12)!
  r07.tiles[12][5] = TileType.TESLA_NODE;
  wireLine(r07, 5, 12, 8, 12);
  r07.tiles[12][8] = TileType.TESLA_NODE;
  r07.tiles[12][9] = TileType.KINETIC_MEM; // Captures blazing 760px/s Tesla exit speed!
  // Razor-low spike tunnel across cols 11..17
  fillTiles(r07, 11, 1, 17, 8, TileType.SOLID);
  fillTiles(r07, 11, 9, 17, 9, TileType.SPIKE, 2);
  fillTiles(r07, 11, 13, 12, 13, TileType.SOLID);
  // Downstream Kinetic relays replaying the captured Tesla surge!
  r07.tiles[12][13] = TileType.KINETIC_MEM;
  r07.tiles[12][16] = TileType.KINETIC_MEM;

  addEnt(r07, { id: 'c4_07_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(r07, { id: 'c4_07_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(r07, { id: 'c4_07_sh1', kind: 'shard', col: 14, row: 11 });
  addEnt(r07, { id: 'c4_07_msh', kind: 'mega_shard', col: 9, row: 6 });
  r07.hint = 'Tesla 07 : la sortie du câble Tesla charge automatiquement la Mémoire Cinétique à pleine vitesse !';

  // R08 (166, 30) 24×16 : Court-Circuit — Tesla Surf flips WireType.SWITCH mid-flight to open E_GATE ahead!
  const r08 = makeCompactRoom('c4_r08_short_circuit', 'TESLA 08 — Court-Circuit', 3, 24, 16);
  openWestDoor(r08, 10, 13, 14, 4);
  openEastDoor(r08, 10, 13, 14, 4);
  fillTiles(r08, 5, 14, 18, 14, TileType.PLASMA);
  // Sealed Electric Gate guarding the East exit at col 19 (rows 10..13)!
  fillTiles(r08, 19, 1, 19, 9, TileType.SOLID);
  fillTiles(r08, 19, 10, 19, 13, TileType.E_GATE);
  // Spiked central island blocking any normal floor hop
  fillTiles(r08, 10, 10, 14, 14, TileType.SOLID);
  fillTiles(r08, 10, 9, 14, 9, TileType.SPIKE, 0);
  // Overhead Tesla inverted-U circuit:
  // (6, 11) TESLA_NODE -> UP (6, 6) -> RIGHT through WireType.SWITCH (10, 6) -> RIGHT (17, 6) -> DOWN (17, 11) -> (18, 11) TESLA_NODE touching E_GATE!
  r08.tiles[11][6] = TileType.TESLA_NODE;
  wireLine(r08, 6, 11, 6, 6);
  wireLine(r08, 6, 6, 17, 6);
  wireLine(r08, 17, 6, 17, 11);
  wireLine(r08, 17, 11, 18, 11);
  r08.tiles[11][18] = TileType.TESLA_NODE;
  // Power Source stub directly above Switch (10, 6): straight-ahead priority keeps Nova surfing cleanly East!
  r08.wires![5][10] = WireType.SOURCE;
  r08.wires![6][10] = WireType.SWITCH;

  addEnt(r08, { id: 'c4_08_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(r08, { id: 'c4_08_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(r08, { id: 'c4_08_sh1', kind: 'shard', col: 14, row: 6 });
  addEnt(r08, { id: 'c4_08_msh', kind: 'mega_shard', col: 12, row: 4 });
  r08.hint = 'Tesla 08 : surfe le câble pour basculer l’interrupteur en plein vol — la Porte Électrique s’ouvre devant toi !';

  // R09 (190, 30) 24×16 : Bifurcation — Tesla T-Junction Steering (Up = Mega-Éclat high road, Right = fast low road)!
  const r09 = makeCompactRoom('c4_r09_tesla_fork', 'TESLA 09 — Bifurcation', 5, 24, 16);
  openWestDoor(r09, 10, 13, 14, 4);
  openEastDoor(r09, 10, 13, 14, 4);
  fillTiles(r09, 5, 14, 18, 14, TileType.PLASMA);
  // T-Junction at (10, 11):
  // Entry (5, 11) -> (10, 11)
  //   Branch A (straight Right): (11..14, 11) -> TESLA_NODE (14, 11) -> KINETIC_MEM (16, 11)
  //   Branch B (hold UP at col 10): (10, 10..6) -> TESLA_NODE (10, 6) -> Mega-Éclat + KINETIC_MEM (14, 6)
  r09.tiles[11][5] = TileType.TESLA_NODE;
  wireLine(r09, 5, 11, 14, 11);
  r09.tiles[11][14] = TileType.TESLA_NODE;
  wireLine(r09, 10, 10, 10, 6);
  r09.tiles[6][10] = TileType.TESLA_NODE;
  // Divider floating spike block between upper and lower routes
  fillTiles(r09, 12, 8, 15, 9, TileType.SOLID);
  fillTiles(r09, 12, 7, 15, 7, TileType.SPIKE, 0);
  // Kinetic relays on both exits launching safely onto East landing!
  r09.tiles[11][16] = TileType.KINETIC_MEM;
  r09.tiles[6][14] = TileType.KINETIC_MEM;
  r09.tiles[10][18] = TileType.KINETIC_MEM;

  addEnt(r09, { id: 'c4_09_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(r09, { id: 'c4_09_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(r09, { id: 'c4_09_sh1', kind: 'shard', col: 17, row: 8 });
  addEnt(r09, { id: 'c4_09_msh', kind: 'mega_shard', col: 10, row: 4 });
  r09.hint = 'Tesla 09 : maintiens Haut à l’intersection du câble T pour bifurquer vers le Mega-Éclat, ou file tout droit !';

  // =========================================================================
  // ACTE IV — MAÎTRISE & SURTENSION (R10–R12 · Zone 5 The Collapse)
  // =========================================================================

  // R10 (214, 30) 24×16 : Double Relais — Tesla 90° UP -> Kinetic Capture -> Wall-Jump -> Kinetic Replay -> Tesla 2!
  const r10 = makeCompactRoom('c4_r10_double_relay', 'TESLA 10 — Double Relais', 5, 24, 16);
  openWestDoor(r10, 10, 13, 14, 4);
  openEastDoor(r10, 10, 13, 14, 4);
  fillTiles(r10, 5, 14, 18, 14, TileType.PLASMA);
  // Tesla 1: (5, 12) -> (8, 12) -> UP (8, 9) erupts vertically into KINETIC_MEM (8, 7)!
  r10.tiles[12][5] = TileType.TESLA_NODE;
  wireLine(r10, 5, 12, 8, 12);
  wireLine(r10, 8, 12, 8, 9);
  r10.tiles[9][8] = TileType.TESLA_NODE;
  r10.tiles[7][8] = TileType.KINETIC_MEM;
  // Climbable central pillar + spike needle
  fillTiles(r10, 10, 7, 10, 12, TileType.SOLID);
  r10.tiles[6][10] = TileType.SPIKE;
  r10.rotations![6][10] = 0;
  // Kinetic Replay 2 at (12, 10) vaults over spike spire (14, 10..14) right into Tesla 2!
  r10.tiles[10][12] = TileType.KINETIC_MEM;
  fillTiles(r10, 14, 11, 14, 14, TileType.SOLID);
  r10.tiles[10][14] = TileType.SPIKE;
  r10.rotations![10][14] = 0;
  // Tesla 2: (15, 8) -> (18, 8) -> DOWN (18, 11) right onto East exit!
  r10.tiles[8][15] = TileType.TESLA_NODE;
  wireLine(r10, 15, 8, 18, 8);
  wireLine(r10, 18, 8, 18, 11);
  r10.tiles[11][18] = TileType.TESLA_NODE;

  addEnt(r10, { id: 'c4_10_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(r10, { id: 'c4_10_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(r10, { id: 'c4_10_sh1', kind: 'shard', col: 12, row: 6 });
  addEnt(r10, { id: 'c4_10_msh', kind: 'mega_shard', col: 16, row: 5 });
  r10.hint = 'Tesla 10 : Tesla 90° → capture Mémoire Cinétique → Wall-Jump → second câble Tesla sans toucher le sol !';

  // R11 (238, 26) 22×20 : Tour Haute Tension — Vertical Climax (West floor 18 -> East top floor 8)
  const r11 = makeCompactRoom('c4_r11_high_voltage_tower', 'TESLA 11 — Tour Haute Tension', 5, 22, 20);
  openWestDoor(r11, 14, 17, 18, 4);
  openEastDoor(r11, 4, 7, 8, 4);
  fillTiles(r11, 5, 18, 20, 18, TileType.PLASMA);
  // Top-East E_GATE guarding the summit exit at col 17 (rows 4..7)!
  fillTiles(r11, 17, 1, 17, 3, TileType.SOLID);
  fillTiles(r11, 17, 4, 17, 7, TileType.E_GATE);
  // Lower Tesla L-wire: (5, 16) -> (9, 16) -> UP (9, 12) shoots into KINETIC_MEM (9, 10)!
  r11.tiles[16][5] = TileType.TESLA_NODE;
  wireLine(r11, 5, 16, 9, 16);
  wireLine(r11, 9, 16, 9, 12);
  r11.tiles[12][9] = TileType.TESLA_NODE;
  r11.tiles[10][9] = TileType.KINETIC_MEM;
  // Mid right island + Kinetic elevator up to upper Tesla node
  fillTiles(r11, 12, 12, 14, 12, TileType.SOLID);
  r11.tiles[9][13] = TileType.KINETIC_MEM;
  // Mid spike tooth
  fillTiles(r11, 10, 9, 10, 9, TileType.SOLID);
  r11.tiles[8][10] = TileType.SPIKE;
  r11.rotations![8][10] = 0;
  // Upper Switch-Tesla rail: (7, 8) -> UP (7, 5) -> RIGHT through SWITCH (11, 5) -> (16, 5) TESLA_NODE touching E_GATE (17, 5)!
  r11.tiles[8][7] = TileType.TESLA_NODE;
  wireLine(r11, 7, 8, 7, 5);
  wireLine(r11, 7, 5, 16, 5);
  r11.tiles[5][16] = TileType.TESLA_NODE;
  r11.wires![4][11] = WireType.SOURCE;
  r11.wires![5][11] = WireType.SWITCH;
  // Helpful perch beneath upper Tesla entry
  fillTiles(r11, 5, 10, 7, 10, TileType.ONEWAY);

  addEnt(r11, { id: 'c4_11_sp', kind: 'spawn', col: 2, row: 17 });
  addEnt(r11, { id: 'c4_11_cp', kind: 'checkpoint', col: 3, row: 17 });
  addEnt(r11, { id: 'c4_11_sh1', kind: 'shard', col: 13, row: 10 });
  addEnt(r11, { id: 'c4_11_msh', kind: 'mega_shard', col: 5, row: 4 });
  r11.hint = 'Tesla 11 : enchaîne Tesla vertical, relais Cinétique et rail-interrupteur au sommet pour ouvrir la porte !';

  // R12 (260, 20) 26×16 : Surtension Finale — Compact 6-Second Ultimate Finale -> Victory Portal!
  const r12 = makeCompactRoom('c4_r12_overload_finale', 'TESLA 12 — Surtension Finale', 5, 26, 16);
  openWestDoor(r12, 10, 13, 14, 4);
  fillTiles(r12, 5, 14, 20, 14, TileType.PLASMA);
  fillTiles(r12, 21, 14, 24, 14, TileType.SOLID);
  // Final E_GATE at col 21 (rows 10..13) guarding the Victory Exit Portal!
  fillTiles(r12, 21, 1, 21, 9, TileType.SOLID);
  fillTiles(r12, 21, 10, 21, 13, TileType.E_GATE);

  // Beat 1: Tesla 90° UP (5, 12) -> (8, 12) -> (8, 9) -> captures upward surge in KINETIC_MEM (8, 7)!
  r12.tiles[12][5] = TileType.TESLA_NODE;
  wireLine(r12, 5, 12, 8, 12);
  wireLine(r12, 8, 12, 8, 9);
  r12.tiles[9][8] = TileType.TESLA_NODE;
  r12.tiles[7][8] = TileType.KINETIC_MEM;

  // Beat 2: Spiked central canyon with climbable wall-jump pillar + Kinetic Replay (12, 10)
  fillTiles(r12, 10, 9, 10, 14, TileType.SOLID);
  r12.tiles[8][10] = TileType.SPIKE;
  r12.rotations![8][10] = 0;
  r12.tiles[10][12] = TileType.KINETIC_MEM;
  fillTiles(r12, 14, 11, 15, 14, TileType.SOLID);
  fillTiles(r12, 14, 10, 15, 10, TileType.SPIKE, 0);

  // Beat 3: High-voltage finale Switch-Tesla circuit:
  // (14, 7) TESLA_NODE -> RIGHT through SWITCH (17, 7) -> (19, 7) -> DOWN (19, 11) -> (20, 11) TESLA_NODE opening E_GATE (21, 10..13)!
  r12.tiles[7][14] = TileType.TESLA_NODE;
  wireLine(r12, 14, 7, 19, 7);
  wireLine(r12, 19, 7, 19, 11);
  wireLine(r12, 19, 11, 20, 11);
  r12.tiles[11][20] = TileType.TESLA_NODE;
  r12.wires![6][17] = WireType.SOURCE;
  r12.wires![7][17] = WireType.SWITCH;

  addEnt(r12, { id: 'c4_12_sp', kind: 'spawn', col: 2, row: 13 });
  addEnt(r12, { id: 'c4_12_cp', kind: 'checkpoint', col: 3, row: 13 });
  addEnt(r12, { id: 'c4_12_sh1', kind: 'shard', col: 12, row: 6 });
  addEnt(r12, { id: 'c4_12_msh', kind: 'mega_shard', col: 18, row: 4 });
  addEnt(r12, { id: 'c4_12_exit', kind: 'exit', col: 23, row: 13 });
  r12.hint = 'Surtension Finale : Tesla 90° → Mémoire Cinétique → Circuit Interrupteur → Portail de Victoire !';

  const cutscenes: CutsceneSequence[] = [
    {
      id: 'c4_cs_intro',
      title: 'Chapitre IV · Réseau Tesla',
      steps: [
        {
          id: 'c4_i1',
          type: 'title_card',
          kicker: 'CHAPITRE IV · 12 ÉCRANS COURTS · PRÉCISION PURE',
          title: 'RÉSEAU TESLA',
          subtitle: 'Deux Mécaniques · Douze Écrans · Zéro Répit',
          zone: 3,
          durationSec: 2.0,
        },
        {
          id: 'c4_i2',
          type: 'dialogue',
          speaker: 'ai',
          name: 'STATION AI · HELIOS',
          mood: 'alert',
          text: 'Séquence Haute Précision engagée : uniquement des Conducteurs Tesla et des Blocs Mémoire Cinétique. Chaque salle est courte, nerveuse et possède son propre point de reprise.',
        },
        {
          id: 'c4_i3',
          type: 'dialogue',
          speaker: 'nova',
          name: 'NOVA-09',
          mood: 'calm',
          text: 'Deux blocs poussés à l’extrême, zéro gravité inversée. C’est parti.',
        },
      ],
    },
  ];

  return {
    id: 'world_starter_chapter4_tesla',
    name: 'Chapitre IV — Réseau Tesla (12 Écrans)',
    startRoomId: r01.id,
    startAbilities: {
      gravityFlip: false,
      dash: true,
      freeze: false,
      slowTime: false,
      magnet: false,
      doubleJump: true,
      hacking: false,
    },
    rooms: [
      // Acte I — Conducteur Tesla
      { level: r01, worldCol: 0, worldRow: 40 },
      { level: r02, worldCol: 24, worldRow: 40 },
      { level: r03, worldCol: 48, worldRow: 40 },
      // Acte II — Mémoire Cinétique
      { level: r04, worldCol: 72, worldRow: 40 },
      { level: r05, worldCol: 96, worldRow: 40 },
      { level: r06, worldCol: 120, worldRow: 36 },
      // Acte III — Synergies Tesla × Cinétique
      { level: r07, worldCol: 142, worldRow: 30 },
      { level: r08, worldCol: 166, worldRow: 30 },
      { level: r09, worldCol: 190, worldRow: 30 },
      // Acte IV — Maîtrise & Surtension
      { level: r10, worldCol: 214, worldRow: 30 },
      { level: r11, worldCol: 238, worldRow: 26 },
      { level: r12, worldCol: 260, worldRow: 20 },
    ],
    cutscenes,
    isBuiltIn: true,
  };
}
