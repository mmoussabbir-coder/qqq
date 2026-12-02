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
  // Chapter II strictly disables Gravity Flip across every single room!
  lvl.abilities = {
    gravityFlip: false,
    dash: false,
    freeze: false,
    slowTime: false,
    magnet: false,
    doubleJump: false,
    hacking: false,
  };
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

function hThin(lvl: LevelData, c0: number, c1: number, row: number, rot: Rotation = 0): void {
  fillTiles(lvl, c0, row, c1, row, TileType.THIN_SOLID, rot);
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

function setTube(lvl: LevelData, col: number, row: number, wt: WireType, rot: Rotation = 0): void {
  lvl.wires[row][col] = wt;
  if (lvl.rotations) lvl.rotations[row][col] = rot;
}

function addEnt(lvl: LevelData, ent: PlacedEntity): void {
  lvl.entities.push(ent);
}

/**
 * CHAPITRE II — LE LABYRINTHE D'OBSIDIENNE (32 Salles · 6 Biomes · ~2h de jeu · ZÉRO GRAVITY FLIP)
 *
 * Conception haut niveau :
 * - Aucun module Gravity Flip [F] (ni au départ, ni en ramassage dans aucune des 32 salles).
 * - Énigmes multi-étapes exigeant réflexion, séquençage et gestion de composants :
 *   • Rareté de Tubes & Re-routage [G]+[C] (démonter un circuit pour en alimenter un second)
 *   • Relais de Condensateurs Portables [G] (charger, transporter à travers du platforming, brancher à distance)
 *   • Portails A/B + Caisses + Tapis Roulants + Magnet Beam (téléportation d'objets vers des plaques scellées)
 *   • Trappes Switch Block A/B (lâcher de caisse synchronisé & parkour rythmique alterné)
 *   • Synthèse Cryo Freeze [E] + Slow Time [A/Q] + Piratage Neural [H] (Parasite Power Surge, Drone livreur de tubes, Manta brise-cloison)
 * - Platforming exigeant exploitant tout l'arsenal : Thin Beams, Bounce 4 directions, Orbiting plat_arc,
 *   Crumble Bridges, Ice/Sticky momentum, Conveyors, Switch A/B beat-blocks, Phase Dash CRACK chains.
 */
export function createChapterTwoWorld(): WorldData {
  // =========================================================================
  // ACTE I — VESTIBULE & AILE OUEST (R01–R06 · Zones 0 & 1 · Débloque Double Jump)
  // =========================================================================

  // R01 (90, 52) 30×16 : Hall de l'Architecte — Hub Central 4 Voies (Save #1)
  // West -> R02 (10..13, floor 14), East -> R07 (10..13, floor 14)
  // South -> R12 (cols 12..16, gated by E_GATE requiring Magnet + Float Crate over Plasma)
  // North -> R21 (cols 12..16, gated by 3-tile Double Jump climb + CRACK seal requiring Phase Dash)
  const r01 = makeRoom('c2_r01_architect_hub', 'Chap. II · Hall de l’Architecte', 0, 30, 16);
  openWestDoor(r01, 10, 13, 14);
  openEastDoor(r01, 10, 13, 14);
  openBottomShaft(r01, 12, 16);
  openTopShaft(r01, 12, 16);

  // South Hatch (cols 12..16, row 14): Sealed horizontally by E_GATE powered by Magnet Float-Crate puzzle!
  fillTiles(r01, 12, 14, 16, 14, TileType.E_GATE, 1);
  hOneway(r01, 12, 16, 12); // Always lets Nova cross West<->East even after South Hatch opens
  // Central catwalks & upper Magnet Chamber (left balcony cols 2..9, row 9; plasma moat cols 6..8, row 9)
  hOneway(r01, 2, 5, 12);
  hOneway(r01, 24, 27, 12);
  fillTiles(r01, 1, 9, 10, 9, TileType.SOLID);
  fillTiles(r01, 6, 8, 8, 8, TileType.PLASMA); // Prevents walking crate across; Magnet Beam pulls Float Crate cleanly!
  fillTiles(r01, 6, 4, 8, 5, TileType.SOLID); // 2-tile clearance (rows 6..7) over plasma moat for smooth Magnet pull
  hOneway(r01, 11, 18, 10);
  // Plate at (10, 8) wired down col 10 -> row 13 -> E_GATE (12, 14)
  wireV(r01, 10, 8, 14, WireType.CONDUIT);
  wireH(r01, 10, 12, 14, WireType.CONDUIT);

  // Upper North Ascent (requires Double Jump 10 -> 7 -> 4 + Phase Dash CRACK wall at row 3!)
  hOneway(r01, 19, 25, 9);
  hOneway(r01, 12, 17, 7); // 10 -> 7 (3 tiles = Double Jump!)
  hOneway(r01, 18, 23, 5);
  fillTiles(r01, 10, 1, 11, 5, TileType.SOLID);
  fillTiles(r01, 17, 1, 18, 5, TileType.SOLID);
  fillTiles(r01, 12, 3, 16, 3, TileType.CRACK); // Dash [Shift] required to breach North to Act III!
  hBridgeDeck(r01, 12, 16, 4);
  hBridgeDeck(r01, 12, 16, 1);
  hBridgeDeck(r01, 12, 16, 0);

  // Decorative sticky pads & shards
  r01.tiles[14][8] = TileType.STICKY;
  r01.tiles[14][21] = TileType.STICKY;
  addEnt(r01, { id: 'c2_01_sp', kind: 'spawn', col: 19, row: 13 });
  addEnt(r01, { id: 'c2_01_cp', kind: 'checkpoint', col: 21, row: 13 });
  addEnt(r01, { id: 'c2_01_st', kind: 'story_trigger', col: 19, row: 13, cutsceneId: 'c2_cs_intro' });
  addEnt(r01, { id: 'c2_01_plate', kind: 'plate', col: 10, row: 8, rotation: 0 });
  addEnt(r01, { id: 'c2_01_fcrate', kind: 'float_crate', col: 4, row: 7 });
  addEnt(r01, { id: 'c2_01_sh1', kind: 'shard', col: 4, row: 11 });
  addEnt(r01, { id: 'c2_01_sh2', kind: 'shard', col: 25, row: 8 });
  addEnt(r01, { id: 'c2_01_msh', kind: 'mega_shard', col: 22, row: 3 });
  r01.hint = 'Hall de l’Architecte (Sans Gravité Inversée) : explorez l’OUEST (Élan) et l’EST (Forge) avant de forcer le SUD et le NORD.';

  // R02 (46, 52) 44×16 : Canyon des Rebonds — Pure High-Craft Platforming (Bounce 4-way, Thin Beams, Crumble, Conveyors)
  // East -> R01 (10..13, floor 14), West -> R03 (10..13, floor 14), Top -> R06 (cols 8..12)
  const r02 = makeRoom('c2_r02_bounce_canyon', 'THE FALL — Canyon des Rebonds', 0, 44, 16);
  openEastDoor(r02, 10, 13, 14);
  openWestDoor(r02, 10, 13, 14);
  openTopShaft(r02, 8, 12);

  // Sculpted plasma floor canyon across cols 11..35 (traversable right-to-left & left-to-right via bounce/crumble/thin-beam!)
  fillTiles(r02, 13, 14, 34, 14, TileType.PLASMA);
  fillTiles(r02, 13, 15, 34, 15, TileType.SOLID);
  // East approach (moving left from col 42): Conveyor speed ramp -> Bounce Pad -> Crumble Deck -> Thin Beam needles!
  fillTiles(r02, 36, 14, 40, 14, TileType.CONVEY_L);
  r02.tiles[14][35] = TileType.BOUNCE;
  r02.rotations![14][35] = 0;
  fillTiles(r02, 30, 11, 32, 11, TileType.FALL); // 3 tiles above Bounce (35,14) — clean pre-Double-Jump launch!
  hThin(r02, 26, 28, 11, 0); // Thin horizontal precision beam
  fillTiles(r02, 21, 11, 24, 12, TileType.SOLID); // Mid-canyon island with Sticky brake + upward Bounce!
  r02.tiles[11][22] = TileType.STICKY;
  r02.tiles[11][21] = TileType.BOUNCE;
  r02.rotations![11][21] = 0;
  // Upper optional bonus Mega Shard line via wall-mounted Side Bounce (col 24, row 6 facing Left)
  fillTiles(r02, 24, 5, 25, 7, TileType.SOLID);
  r02.tiles[6][24] = TileType.BOUNCE;
  r02.rotations![6][24] = 3;
  hThin(r02, 17, 20, 7, 0);
  // West canyon leg: Crumble + Conveyor + Ice catch landing
  fillTiles(r02, 16, 10, 18, 10, TileType.FALL);
  fillTiles(r02, 13, 11, 15, 11, TileType.CONVEY_L);
  fillTiles(r02, 6, 14, 12, 14, TileType.ICE);
  r02.tiles[14][5] = TileType.STICKY;
  // Return loop chute from R06 (top cols 8..12) with safe drop-through bridges
  hBridgeDeck(r02, 8, 12, 3);
  hBridgeDeck(r02, 8, 12, 7);
  hBridgeDeck(r02, 8, 12, 11);

  addEnt(r02, { id: 'c2_02_sp', kind: 'spawn', col: 41, row: 13 });
  addEnt(r02, { id: 'c2_02_plh', kind: 'plat_h', col: 28, row: 8, moveDist: 2.2, moveSpeed: 1.4 });
  addEnt(r02, { id: 'c2_02_sen', kind: 'sentinel', col: 8, row: 13, rotation: 1 });
  addEnt(r02, { id: 'c2_02_dro', kind: 'drone', col: 23, row: 8 });
  addEnt(r02, { id: 'c2_02_sh1', kind: 'shard', col: 31, row: 9 });
  addEnt(r02, { id: 'c2_02_sh2', kind: 'shard', col: 17, row: 9 });
  addEnt(r02, { id: 'c2_02_msh', kind: 'mega_shard', col: 18, row: 5 });
  r02.hint = 'Canyon des Rebonds : enchaîne tapis d’élan, propulseurs, poutres fines et dalles fragiles au-dessus du plasma.';

  // R03 (8, 52) 38×16 : Salle du Relais Tri-Verrou — HIGH-LEVEL PUZZLE #1 (Tube Scarcity & Re-routing!)
  // East -> R02 (10..13, floor 14), Top -> R04 (cols 8..12)
  // Puzzle: ONE Source at (20, 13) with TWO sockets:
  //   Socket A (19, 13) powers Energy Bridge (cols 14..18, row 11) leading to Gravity Crate on upper-left ledge!
  //   Socket B (21, 13) powers Lower Vault E_GATE (col 27, rows 10..13) holding a Portable Capacitor!
  //   You ONLY have 1 TUBE_STRAIGHT (at 24, 13) + 1 TUBE_ELBOW (at 18, 13)!
  //   Step 1: Plug TUBE_ELBOW/STRAIGHT to bridge Socket A -> energize Bridge -> push Crate onto Pressure Plate (13, 13) -> opens West Climb E_GATE (col 10, rows 10..13)!
  //   Step 2: Retrieve your Tube [G] from Socket A, plug into Socket B to grab Capacitor / Mega Shard, then climb West Bounce Shaft -> Top R04!
  const r03 = makeRoom('c2_r03_trilock_relay', 'THE FALL — Relais Tri-Verrou', 0, 38, 16);
  openEastDoor(r03, 10, 13, 14);
  openTopShaft(r03, 8, 12);

  // Entry & Central Wiring Deck (floor 14)
  fillTiles(r03, 14, 14, 18, 14, TileType.PLASMA); // Chasm under Energy Bridge A!
  fillTiles(r03, 14, 15, 18, 15, TileType.SOLID);
  fillTiles(r03, 14, 11, 18, 11, TileType.BRIDGE); // Powered by Socket A!
  hOneway(r03, 19, 23, 12);
  // Stage 1: Power Bridge (cols 14..18, row 11) via Socket A (20, 13 -> 19, 13 -> 18, 13 -> up to 18, 11).
  //          Cross Bridge to left platform (cols 12..13, row 11) where Gravity Crate sits at (13, 10).
  //          Push Crate LEFT off col 12 ledge -> drops straight onto Pressure Plate (11, 13) -> opens E_GATE at col 9!
  // Stage 2: Unplug Tube [G] from Socket A, plug into Socket B (22, 13) -> opens Vault E_GATE (col 29),
  //          charge Portable CAPACITOR at (33, 13), carry live Capacitor [G] up West Bounce Shaft,
  //          and plug it into socket (6, 4) to open North Exit E_GATE (cols 8..12, row 3) to R04!
  fillTiles(r03, 12, 11, 13, 11, TileType.SOLID);
  fillTiles(r03, 10, 14, 13, 14, TileType.SOLID);
  // Vertical E_GATE at col 9 (rows 10..13) sealed above by SOLID (col 9, rows 1..9)
  fillTiles(r03, 9, 1, 9, 9, TileType.SOLID);
  fillTiles(r03, 9, 10, 9, 13, TileType.E_GATE, 0);
  // Plate (10, 13) flush against E_GATE (9, 13) so crate pushed LEFT off (12, 11) can never overshoot!
  wireH(r03, 9, 10, 13, WireType.CONDUIT);

  // Central Source (21, 13) with TWO empty 1-tile sockets: Left gap at (20, 13), Right gap at (22, 13)
  r03.wires[13][21] = WireType.SOURCE;
  // Left Bus (Socket A): (19, 13) -> (18, 13) -> up to Bridge (18, 11)
  r03.wires[13][19] = WireType.CONDUIT;
  wireV(r03, 18, 11, 13, WireType.CONDUIT);
  // Right Bus (Socket B): (23, 13) -> (28, 13) -> E_GATE (29, 13)
  wireH(r03, 23, 29, 13, WireType.CONDUIT);
  // Loose spare TUBE_STRAIGHT waiting on upper shelf (25, 10) — only ONE tube for BOTH sockets!
  hOneway(r03, 23, 27, 11);
  setTube(r03, 25, 10, WireType.TUBE_STRAIGHT, 1); // Starts vertical -> grab [G], rotate [C], place in (20,13) or (22,13)!

  // East Capacitor Vault (cols 29..36, rows 9..13) sealed by E_GATE at col 29!
  fillTiles(r03, 29, 9, 36, 9, TileType.SOLID);
  fillTiles(r03, 29, 10, 29, 13, TileType.E_GATE, 0);
  r03.wires[13][34] = WireType.SOURCE;
  r03.wires[13][33] = WireType.CAPACITOR; // Portable battery! Charges at (33,13), grab [G] and carry to upper West socket!

  // West Ascent Shaft (cols 1..8, rows 1..14) up to Top Exit (cols 8..12? Wait: Top Shaft is cols 8..12!)
  // Let's make col 13 wall above row 9 so Top Shaft (cols 8..12) is cleanly inside the West Ascent Tower!
  fillTiles(r03, 9, 1, 9, 9, TileType.AIR); // Move divider wall to col 13 above row 9!
  fillTiles(r03, 13, 1, 13, 9, TileType.SOLID);
  fillTiles(r03, 9, 9, 12, 9, TileType.SOLID);
  // Bounce pad at (5, 14) -> 3-tile launch to row 11 -> 2-tile base steps 11 -> 9 -> 7 -> 5 -> 4 -> 2 -> 0!
  r03.tiles[14][5] = TileType.BOUNCE;
  r03.rotations![14][5] = 0;
  hOneway(r03, 2, 7, 11);
  hOneway(r03, 5, 8, 9);
  hOneway(r03, 7, 12, 7);
  hOneway(r03, 6, 12, 5);
  // Upper Horizontal E_GATE sealing Top Shaft (cols 8..12, row 3) — powered by isolated remote conduit socket at (6, 4)!
  fillTiles(r03, 7, 1, 7, 3, TileType.SOLID);
  fillTiles(r03, 8, 3, 12, 3, TileType.E_GATE, 1);
  r03.wires[4][7] = WireType.CONDUIT;
  r03.wires[3][8] = WireType.CONDUIT;
  r03.wires[4][8] = WireType.CONDUIT; // Plug charged Capacitor at (6, 4) to power (7,4)->(8,4)->(8,3) E_GATE!
  hBridgeDeck(r03, 8, 12, 4);
  hBridgeDeck(r03, 8, 12, 2);
  hBridgeDeck(r03, 8, 12, 0);

  addEnt(r03, { id: 'c2_03_sp', kind: 'spawn', col: 26, row: 13 });
  addEnt(r03, { id: 'c2_03_crate', kind: 'crate', col: 13, row: 10 });
  addEnt(r03, { id: 'c2_03_plate', kind: 'plate', col: 10, row: 13, rotation: 0 });
  addEnt(r03, { id: 'c2_03_sh1', kind: 'shard', col: 16, row: 9 });
  addEnt(r03, { id: 'c2_03_sh2', kind: 'shard', col: 4, row: 9 });
  addEnt(r03, { id: 'c2_03_msh', kind: 'mega_shard', col: 35, row: 12 });
  r03.hint = 'Relais Tri-Verrou : 1 seul Tube [G]/[C] pour 2 bus ! Alimente le Pont pour pousser la caisse, récupère le Tube pour ouvrir le Condensateur, et porte la batterie en haut !';

  // R04 (8, 28) 34×24 : Tour de la Batterie Froide — Save #2 + Portable Capacitor Platforming Ascent (Zone 1)
  // Bottom -> R03 (cols 8..12), East -> R05 (rows 4..7, floor 8)
  const r04 = makeRoom('c2_r04_cold_battery', 'GRAVITY LAB — Tour de la Batterie', 1, 34, 24);
  openBottomShaft(r04, 8, 12);
  openEastDoor(r04, 4, 7, 8);
  fillTiles(r04, 8, 22, 12, 22, TileType.AIR);
  hBridgeDeck(r04, 8, 12, 22);

  // Ground charging bay (row 22): SOURCE (18, 21) + SWITCH (17, 21) + CAPACITOR (16, 21)
  r04.wires[21][18] = WireType.SOURCE;
  r04.wires[21][17] = WireType.SWITCH;
  r04.wires[21][16] = WireType.CAPACITOR;
  // Climb path (2-tile base jumps + 3-tile Bounce pads!) carrying the charged Capacitor up 14 rows!
  r04.tiles[22][24] = TileType.BOUNCE;
  r04.rotations![22][24] = 0;
  fillTiles(r04, 25, 19, 31, 19, TileType.CONVEY_L); // 3 tiles above Bounce (24,22)
  r04.tiles[19][25] = TileType.STICKY;
  hThin(r04, 18, 22, 17, 0); // 2 tiles up
  fillTiles(r04, 11, 15, 15, 15, TileType.FALL); // 2 tiles up
  fillTiles(r04, 3, 15, 8, 15, TileType.ICE);
  r04.tiles[15][4] = TileType.BOUNCE;
  r04.rotations![15][4] = 0;
  hOneway(r04, 6, 12, 12); // 3 tiles above Bounce (4,15)
  fillTiles(r04, 14, 10, 19, 10, TileType.FALL); // 2 tiles up
  hThin(r04, 21, 24, 9, 0); // 1 tile up
  // Top East Lock Deck (row 8, cols 25..33): E_GATE at col 29 (rows 4..7) with isolated Conduit (27..29, row 7)!
  fillTiles(r04, 25, 8, 33, 8, TileType.SOLID);
  fillTiles(r04, 29, 1, 29, 3, TileType.SOLID);
  fillTiles(r04, 29, 4, 29, 7, TileType.E_GATE, 0);
  wireH(r04, 27, 29, 7, WireType.CONDUIT); // Plug carried Capacitor at (26, 7) to unlock East exit to R05!

  addEnt(r04, { id: 'c2_04_sp', kind: 'spawn', col: 10, row: 21 });
  addEnt(r04, { id: 'c2_04_cp', kind: 'checkpoint', col: 14, row: 21 });
  addEnt(r04, { id: 'c2_04_tur', kind: 'turret', col: 32, row: 14, rotation: 3 });
  addEnt(r04, { id: 'c2_04_plh', kind: 'plat_h', col: 16, row: 13, moveDist: 2.0, moveSpeed: 1.3 });
  addEnt(r04, { id: 'c2_04_sen', kind: 'sentinel', col: 9, row: 11, rotation: 1 });
  addEnt(r04, { id: 'c2_04_sh1', kind: 'shard', col: 28, row: 18 });
  addEnt(r04, { id: 'c2_04_sh2', kind: 'shard', col: 6, row: 14 });
  addEnt(r04, { id: 'c2_04_msh', kind: 'mega_shard', col: 3, row: 6 });
  hOneway(r04, 2, 5, 8);
  r04.hint = 'Tour de la Batterie : active le Switch [C], charge le Condensateur, prends-le [G] et escalade la tour pour alimenter la porte Est !';

  // R05 (42, 20) 44×20 : Sanctuaire de l'Élan — Alternating Switch Block A/B Tower -> UNLOCK DOUBLE JUMP!
  // West -> R04 (rows 12..15, floor 16), Bottom -> R06 (cols 12..16)
  const r05 = makeRoom('c2_r05_momentum_shrine', 'GRAVITY LAB — Sanctuaire de l’Élan', 1, 44, 20);
  openWestDoor(r05, 12, 15, 16);
  openBottomShaft(r05, 12, 16);
  fillTiles(r05, 1, 18, 42, 18, TileType.PLASMA); // Full plasma pit below the alternating A/B parkour!
  fillTiles(r05, 12, 18, 16, 18, TileType.AIR); // Clean drop shaft to R06!
  // Entry ledge (cols 1..7, row 16)
  fillTiles(r05, 1, 16, 7, 16, TileType.SOLID);
  // Alternating SWITCH_A (cyan) / SWITCH_B (magenta) parkour course across the vault!
  fillTiles(r05, 9, 15, 11, 15, TileType.SWITCH_A);
  r05.tiles[13][11] = TileType.SWITCH_TRIG; // Hit in mid-air/landing -> turns SWITCH_B solid!
  fillTiles(r05, 14, 14, 17, 14, TileType.SWITCH_B);
  r05.tiles[12][17] = TileType.SWITCH_TRIG; // Back to A!
  fillTiles(r05, 20, 13, 23, 13, TileType.SWITCH_A);
  fillTiles(r05, 25, 12, 27, 12, TileType.FALL);
  fillTiles(r05, 29, 11, 33, 11, TileType.SOLID); // Safe mid-point platform with Bounce Pad!
  r05.tiles[11][32] = TileType.BOUNCE;
  r05.rotations![11][32] = 0;
  // Upper return gallery (row 8 -> 7 -> 6) holding Mod: Air Boost (DOUBLE JUMP!) — 3 tiles above Bounce (32,11)!
  fillTiles(r05, 34, 8, 41, 8, TileType.SOLID);
  r05.tiles[6][34] = TileType.SWITCH_TRIG;
  fillTiles(r05, 27, 7, 30, 7, TileType.SWITCH_B);
  fillTiles(r05, 20, 6, 23, 6, TileType.SOLID); // Double Jump Altar!
  // Exit chute back to Bottom Shaft (cols 12..16) gated by 3-tile Double Jump leap from col 20 -> col 14!
  fillTiles(r05, 12, 11, 16, 11, TileType.BRIDGE_DECK);
  fillTiles(r05, 12, 16, 16, 16, TileType.BRIDGE_DECK);
  // Bonus far-left high shelf (cols 3..8, row 5) reachable once Double Jump is unlocked!
  hThin(r05, 3, 8, 5, 0);
  hOneway(r05, 11, 16, 7);

  addEnt(r05, { id: 'c2_05_sp', kind: 'spawn', col: 3, row: 15 });
  addEnt(r05, { id: 'c2_05_st', kind: 'story_trigger', col: 5, row: 15, cutsceneId: 'c2_cs_wing_west' });
  addEnt(r05, { id: 'c2_05_dj', kind: 'ability_pickup', col: 21, row: 5, abilityKey: 'doubleJump' });
  addEnt(r05, { id: 'c2_05_dro', kind: 'drone', col: 26, row: 9 });
  addEnt(r05, { id: 'c2_05_jmp', kind: 'jumper', col: 37, row: 7 });
  addEnt(r05, { id: 'c2_05_sh1', kind: 'shard', col: 15, row: 13 });
  addEnt(r05, { id: 'c2_05_sh2', kind: 'shard', col: 38, row: 6 });
  addEnt(r05, { id: 'c2_05_msh', kind: 'mega_shard', col: 5, row: 4 });
  r05.hint = 'Alterne les blocs ON/OFF (Cyan/Magenta) en plein saut jusqu’au module DOUBLE SAUT, puis redescends vers la Matrice !';

  // R06 (46, 40) 32×12 : Matrice d'Aiguillage — HIGH-LEVEL PUZZLE #2 (2-Bus Switchboard + Tee/Elbow Routing + Loop to R02)
  // Top -> R05 (cols 8..12), Bottom -> R02 (cols 8..12)
  const r06 = makeRoom('c2_r06_switchboard', 'GRAVITY LAB — Matrice d’Aiguillage', 1, 32, 12);
  openTopShaft(r06, 8, 12);
  openBottomShaft(r06, 8, 12);
  fillTiles(r06, 8, 10, 12, 10, TileType.E_GATE, 1); // Horizontal Floor Exit Gate down to R02!
  hBridgeDeck(r06, 8, 12, 2);
  hOneway(r06, 8, 12, 5); // Safe landing shelf above floor!

  // 2-Bus Puzzle: SOURCE at (28, 9) -> SWITCH #1 at (26, 9) -> Bus splits through 3 directional Tubes (Tee + Elbow + Straight)
  // Upper branch powers BRIDGE (cols 18..22, row 6) leading to Security Key (28, 4)!
  // Lower branch powers FLOOR E_GATE (cols 8..12, row 10) AND KEY_DOOR (col 15, rows 6..9)!
  fillTiles(r06, 15, 1, 15, 5, TileType.SOLID);
  fillTiles(r06, 15, 6, 15, 9, TileType.KEY_DOOR, 0); // Must solve Upper Bus first for Key, then re-route Lower Bus to open Exit!
  fillTiles(r06, 18, 6, 22, 6, TileType.BRIDGE);
  fillTiles(r06, 23, 6, 30, 6, TileType.SOLID);
  hOneway(r06, 13, 17, 7);
  // Wiring Matrix on right (cols 16..29, rows 6..9):
  r06.wires[9][29] = WireType.SOURCE;
  r06.wires[9][28] = WireType.SWITCH;
  wireH(r06, 25, 27, 9, WireType.CONDUIT);
  setTube(r06, 24, 9, WireType.TUBE_TEE, 1); // Rotate [C] to split UP (to Bridge) & LEFT (to E_GATE)!
  wireV(r06, 24, 7, 8, WireType.CONDUIT);
  setTube(r06, 24, 6, WireType.TUBE_ELBOW, 0); // Starts UP+RIGHT -> rotate to DOWN+LEFT (rot=2) to feed Bridge at (22..23, 6)!
  r06.wires[6][23] = WireType.CONDUIT;
  wireH(r06, 19, 23, 9, WireType.CONDUIT);
  setTube(r06, 18, 9, WireType.TUBE_STRAIGHT, 1); // Starts vertical -> rotate to horizontal!
  wireH(r06, 12, 17, 9, WireType.CONDUIT);
  r06.wires[10][12] = WireType.CONDUIT;

  addEnt(r06, { id: 'c2_06_sp', kind: 'spawn', col: 10, row: 4 });
  addEnt(r06, { id: 'c2_06_key', kind: 'key', col: 28, row: 5 });
  addEnt(r06, { id: 'c2_06_sen', kind: 'sentinel', col: 21, row: 9, rotation: 3 });
  addEnt(r06, { id: 'c2_06_sh1', kind: 'shard', col: 20, row: 5 });
  addEnt(r06, { id: 'c2_06_msh', kind: 'mega_shard', col: 3, row: 8 });
  hOneway(r06, 2, 5, 9);
  r06.hint = 'Matrice d’Aiguillage : configure le Té [T], le Coude [L] et le Tube [I] pour alimenter le pont vers la Clé ET la trappe de sortie !';

  // =========================================================================
  // ACTE I — AILE EST · MAGNETIC CORE (R07–R11 · Zone 3 · Débloque Magnet Beam)
  // =========================================================================

  // R07 (120, 52) 44×16 : Forge des Tapis — Conveyor + Sticky + Thin Beam + Pendulum Platforming
  // West -> R01 (10..13, floor 14), East -> R08 (10..13, floor 14), Bottom -> R11 (cols 12..16)
  const r07 = makeRoom('c2_r07_conveyor_forge', 'MAGNETIC CORE — Forge des Tapis', 3, 44, 16);
  openWestDoor(r07, 10, 13, 14);
  openEastDoor(r07, 10, 13, 14);
  openBottomShaft(r07, 12, 16);
  hBridgeDeck(r07, 12, 16, 14);

  // Plasma furnace across cols 17..38
  fillTiles(r07, 17, 14, 38, 14, TileType.PLASMA);
  fillTiles(r07, 17, 15, 38, 15, TileType.SOLID);
  // Multi-speed conveyor tracks & sticky anchors
  fillTiles(r07, 7, 14, 11, 14, TileType.CONVEY_R);
  fillTiles(r07, 18, 12, 22, 12, TileType.CONVEY_R);
  r07.tiles[12][22] = TileType.STICKY;
  hThin(r07, 24, 26, 10, 0);
  fillTiles(r07, 28, 11, 32, 11, TileType.CONVEY_L); // Fighting backward conveyor!
  r07.tiles[11][32] = TileType.BOUNCE;
  r07.rotations![11][32] = 0;
  fillTiles(r07, 34, 9, 37, 9, TileType.FALL);
  // Upper optional bonus deck with Thin Beams
  hThin(r07, 19, 25, 6, 0);
  hOneway(r07, 28, 32, 6);

  addEnt(r07, { id: 'c2_07_sp', kind: 'spawn', col: 3, row: 13 });
  addEnt(r07, { id: 'c2_07_st', kind: 'story_trigger', col: 5, row: 13, cutsceneId: 'c2_cs_wing_east' });
  addEnt(r07, { id: 'c2_07_pen', kind: 'pendulum', col: 25, row: 2 });
  addEnt(r07, { id: 'c2_07_tur', kind: 'turret', col: 39, row: 6, rotation: 3 });
  addEnt(r07, { id: 'c2_07_coil', kind: 'coil', col: 41, row: 13 });
  addEnt(r07, { id: 'c2_07_sh1', kind: 'shard', col: 20, row: 10 });
  addEnt(r07, { id: 'c2_07_sh2', kind: 'shard', col: 35, row: 8 });
  addEnt(r07, { id: 'c2_07_msh', kind: 'mega_shard', col: 22, row: 5 });
  r07.hint = 'Forge des Tapis : utilise les freins Mag-Grip [Vert] et les propulseurs pour vaincre les tapis inversés et le Pendulum !';

  // R08 (164, 52) 40×18 : Chambre de Chute Portale — HIGH-LEVEL PUZZLE #3 (Portal A + Conveyor Crate Teleport onto Sealed Plate!)
  // West -> R07 (rows 10..13, floor 14), Bottom -> R09 (cols 18..22)
  // Puzzle: Bottom shaft (cols 18..22, row 16) is sealed by E_GATE!
  //   The ONLY Pressure Plate (32, 15) sits inside a 100%-sealed stone bunker (cols 29..36, rows 10..16)!
  //   Inside the bunker ceiling hangs PORTAL_A #2 (col 32, row 11, rot=2 facing DOWN)!
  //   On the upper-left gallery (cols 5..14, row 8) sits a Gravity Crate (col 7, row 7) next to CONVEY_R -> PORTAL_A #1 (col 14, row 7, rot=0)!
  //   Push the Crate onto the conveyor into PORTAL_A #1 -> it warps out of PORTAL_A #2 and drops straight onto Plate (32, 15) -> opens Bottom E_GATE!
  const r08 = makeRoom('c2_r08_portal_drop', 'MAGNETIC CORE — Chambre de Chute Portale', 3, 40, 18);
  openWestDoor(r08, 10, 13, 14);
  openBottomShaft(r08, 18, 22);
  fillTiles(r08, 1, 14, 17, 14, TileType.SOLID);
  fillTiles(r08, 18, 16, 22, 16, TileType.E_GATE, 1); // Sealed bottom chute!
  fillTiles(r08, 23, 16, 38, 16, TileType.SOLID);
  hBridgeDeck(r08, 18, 22, 14);

  // Climb steps on left up to Upper Portal Gallery (row 8): 14 -> 12 -> 10 -> 8
  hOneway(r08, 2, 6, 12);
  hOneway(r08, 8, 12, 10);
  fillTiles(r08, 4, 8, 16, 8, TileType.SOLID);
  fillTiles(r08, 9, 8, 13, 8, TileType.CONVEY_R); // Carries pushed crate straight into PORTAL_A #1!
  r08.tiles[7][14] = TileType.PORTAL_A;
  r08.rotations![7][14] = 0;

  // Sealed Bunker on right (cols 28..37, rows 10..16): 100% walled off!
  fillTiles(r08, 28, 10, 37, 10, TileType.SOLID);
  fillTiles(r08, 28, 10, 28, 16, TileType.SOLID);
  fillTiles(r08, 37, 10, 37, 16, TileType.SOLID);
  r08.tiles[11][32] = TileType.PORTAL_A; // Ceiling exit portal drops crate directly onto Plate (32, 15)!
  r08.rotations![11][32] = 2;
  // Wire from Plate (32, 15) left to Bottom E_GATE (22, 16)
  wireH(r08, 22, 32, 15, WireType.CONDUIT);
  r08.wires[16][22] = WireType.CONDUIT;
  // Optional upper-right platform with Mega Shard
  hOneway(r08, 20, 25, 8);
  hOneway(r08, 28, 35, 6);

  addEnt(r08, { id: 'c2_08_sp', kind: 'spawn', col: 3, row: 13 });
  addEnt(r08, { id: 'c2_08_crate', kind: 'crate', col: 6, row: 7 });
  addEnt(r08, { id: 'c2_08_plate', kind: 'plate', col: 32, row: 15, rotation: 0 });
  addEnt(r08, { id: 'c2_08_shd', kind: 'shield', col: 24, row: 13, rotation: 3 });
  addEnt(r08, { id: 'c2_08_sh1', kind: 'shard', col: 11, row: 6 });
  addEnt(r08, { id: 'c2_08_sh2', kind: 'shard', col: 22, row: 7 });
  addEnt(r08, { id: 'c2_08_msh', kind: 'mega_shard', col: 32, row: 5 });
  r08.hint = 'Énigme Portale : la plaque est dans un bunker scellé ! Pousse la caisse sur le tapis vers le Portail Cyan pour la téléporter dessus.';

  // R09 (164, 70) 51×24 : Creuset Magnétique — Save #3 + HIGH-LEVEL PUZZLE #4 (Switch-Block Trapdoor Crate Drop -> UNLOCK MAGNET BEAM!)
  // Top -> R08 (cols 18..22), West -> R10 (rows 18..21, floor 22), East -> R20 shortcut (rows 16..19, floor 20)
  const r09 = makeRoom('c2_r09_magnet_crucible', 'MAGNETIC CORE — Creuset Magnétique', 3, 51, 24);
  openTopShaft(r09, 18, 22);
  openWestDoor(r09, 18, 21, 22);
  openEastDoor(r09, 16, 19, 20);
  // East shortcut from R20 sealed by CRACK wall until Phase Dash return, with climb-up hatch above col 44..46!
  fillTiles(r09, 43, 15, 43, 21, TileType.SOLID); // Clean back wall of Magnet Vault
  fillTiles(r09, 44, 15, 50, 15, TileType.SOLID);
  hBridgeDeck(r09, 44, 46, 15); // Climb UP out of East shortcut straight into R09 main atrium!
  hOneway(r09, 44, 46, 18); // Stepping platform (20 -> 18 -> 15) inside shortcut!
  fillTiles(r09, 44, 20, 50, 20, TileType.SOLID);
  fillTiles(r09, 47, 16, 47, 19, TileType.CRACK);

  // Descent decks from Top Shaft
  hBridgeDeck(r09, 18, 22, 3);
  hBridgeDeck(r09, 18, 22, 7);
  fillTiles(r09, 10, 10, 32, 10, TileType.SOLID);
  // TRAPDOOR CRATE RIDDLE:
  //   On row 10, cols 26..28 are SWITCH_A (solid initially!). Gravity Crate sits at col 22 row 9.
  //   Directly beneath cols 26..28 at row 16 sits Pressure Plate (27, 16) inside a lower walled chamber (cols 24..30)!
  //   Step 1: Push Crate from (22, 9) onto SWITCH_A trapdoor (27, 10).
  //   Step 2: Jump to upper shelf and hit SWITCH_TRIG (14, 8) -> turns SWITCH_A intangible -> Crate falls onto Plate (27, 16)!
  //   Step 3: Plate (27, 16) opens Vault E_GATE (col 34, rows 17..21) holding Mod: MAGNET BEAM [X/V]!
  fillTiles(r09, 26, 10, 28, 10, TileType.SWITCH_A);
  r09.tiles[8][14] = TileType.SWITCH_TRIG;
  fillTiles(r09, 24, 11, 24, 17, TileType.SOLID);
  fillTiles(r09, 30, 11, 30, 17, TileType.SOLID);
  fillTiles(r09, 24, 17, 30, 17, TileType.SOLID);
  // Vault holding Magnet Beam (cols 34..42, rows 16..21) sealed by E_GATE at col 34!
  fillTiles(r09, 34, 15, 43, 15, TileType.SOLID);
  fillTiles(r09, 34, 16, 34, 21, TileType.E_GATE, 0);
  wireH(r09, 27, 34, 16, WireType.CONDUIT);
  // Left descent stairs down to West Exit floor (row 22)
  hOneway(r09, 5, 9, 12);
  hOneway(r09, 8, 14, 15);
  hOneway(r09, 4, 10, 18);
  hOneway(r09, 13, 19, 20);
  // West Exit Gate (col 6, rows 18..21) requires Float Crate pulled with newly unlocked Magnet Beam!
  fillTiles(r09, 6, 14, 6, 17, TileType.SOLID);
  fillTiles(r09, 6, 18, 6, 21, TileType.E_GATE, 0);
  fillTiles(r09, 11, 22, 15, 22, TileType.PLASMA); // Moat separating Float Crate (col 16) from Plate (col 9)!
  wireH(r09, 6, 9, 21, WireType.CONDUIT);

  addEnt(r09, { id: 'c2_09_sp', kind: 'spawn', col: 20, row: 2 });
  addEnt(r09, { id: 'c2_09_cp', kind: 'checkpoint', col: 12, row: 9 });
  addEnt(r09, { id: 'c2_09_crate', kind: 'crate', col: 22, row: 9 });
  addEnt(r09, { id: 'c2_09_plate1', kind: 'plate', col: 27, row: 16, rotation: 0 });
  addEnt(r09, { id: 'c2_09_mag_pickup', kind: 'ability_pickup', col: 39, row: 20, abilityKey: 'magnet' });
  addEnt(r09, { id: 'c2_09_plate2', kind: 'plate', col: 9, row: 21, rotation: 0 });
  addEnt(r09, { id: 'c2_09_fcrate', kind: 'float_crate', col: 17, row: 19 });
  addEnt(r09, { id: 'c2_09_mag_en', kind: 'magnet', col: 36, row: 10 });
  addEnt(r09, { id: 'c2_09_sh1', kind: 'shard', col: 16, row: 14 });
  addEnt(r09, { id: 'c2_09_sh2', kind: 'shard', col: 41, row: 13 });
  addEnt(r09, { id: 'c2_09_msh', kind: 'mega_shard', col: 47, row: 18 });
  r09.hint = 'Énigme Trappe : pousse la caisse sur la trappe Cyan, puis active le Switch ON/OFF pour la larguer sur la plaque et libérer Magnet Beam [X/V] !';

  // R10 (124, 78) 40×16 : Fronde Magnétique — HIGH-LEVEL PUZZLE #5 (Magnet Float Crate + Thin-Beam Slit + Portal B Slingshot!)
  // East -> R09 (rows 10..13, floor 14), Top -> R11 (cols 8..12)
  const r10 = makeRoom('c2_r10_magnet_slingshot', 'MAGNETIC CORE — Fronde Magnétique', 3, 40, 16);
  openEastDoor(r10, 10, 13, 14);
  openTopShaft(r10, 8, 12);

  // Central Plasma chasm (cols 14..28) spanned by Energy Bridge (row 12) powered by Portal-B crate drop!
  fillTiles(r10, 14, 14, 28, 14, TileType.PLASMA);
  fillTiles(r10, 14, 15, 28, 15, TileType.SOLID);
  fillTiles(r10, 14, 12, 28, 12, TileType.BRIDGE);
  // Zero-G magnetic cage (cols 26..33, rows 5..9) behind Thin Beam slit — pull Float Crate into PORTAL_B #1 (32, 7)!
  fillTiles(r10, 26, 5, 33, 9, TileType.ANTIGRAV);
  hThin(r10, 26, 33, 4, 0);
  r10.tiles[7][32] = TileType.PORTAL_B;
  r10.rotations![7][32] = 0;
  // PORTAL_B #2 at (35, 11, rot=2 facing DOWN) drops Float Crate straight onto Plate (35, 13) -> powers BRIDGE!
  fillTiles(r10, 34, 10, 37, 10, TileType.SOLID);
  r10.tiles[11][35] = TileType.PORTAL_B;
  r10.rotations![11][35] = 2;
  wireH(r10, 28, 35, 13, WireType.CONDUIT);
  r10.wires[12][28] = WireType.CONDUIT;
  // Climb up West Bounce Tower to Top Exit (cols 8..12) — 3-tile Bounce + 2-tile steps (works even pre-Double-Jump!)
  r10.tiles[14][6] = TileType.BOUNCE;
  r10.rotations![14][6] = 0;
  hOneway(r10, 7, 12, 11);
  hOneway(r10, 5, 10, 9);
  hOneway(r10, 8, 12, 7);
  hOneway(r10, 8, 12, 5);
  hBridgeDeck(r10, 8, 12, 3);
  hBridgeDeck(r10, 8, 12, 1);
  hBridgeDeck(r10, 8, 12, 0);

  addEnt(r10, { id: 'c2_10_sp', kind: 'spawn', col: 37, row: 13 });
  addEnt(r10, { id: 'c2_10_fcrate', kind: 'float_crate', col: 28, row: 7 });
  addEnt(r10, { id: 'c2_10_plate', kind: 'plate', col: 35, row: 13, rotation: 0 });
  addEnt(r10, { id: 'c2_10_cut', kind: 'cutter', col: 20, row: 11, rotation: 0 });
  addEnt(r10, { id: 'c2_10_glv', kind: 'glaive', col: 15, row: 7, rotation: 1 });
  addEnt(r10, { id: 'c2_10_sh1', kind: 'shard', col: 21, row: 10 });
  addEnt(r10, { id: 'c2_10_sh2', kind: 'shard', col: 8, row: 10 });
  addEnt(r10, { id: 'c2_10_msh', kind: 'mega_shard', col: 3, row: 5 });
  hOneway(r10, 2, 4, 6);
  r10.hint = 'Fronde Magnétique : guide la caisse flottante [X/V] dans le Portail Magenta pour alimenter le pont, puis remonte au Nord !';

  // R11 (124, 68) 38×10 : Viaduc d'Induction — Return Climb Loop up into R07 (with 2-tile base steps + Hover Ferry)
  // Bottom -> R10 (cols 8..12), Top -> R07 (cols 8..12)
  const r11 = makeRoom('c2_r11_induction_viaduct', 'MAGNETIC CORE — Viaduc d’Induction', 3, 38, 10);
  openBottomShaft(r11, 8, 12);
  openTopShaft(r11, 8, 12);
  fillTiles(r11, 8, 8, 12, 8, TileType.AIR);
  hBridgeDeck(r11, 8, 12, 8);
  hBridgeDeck(r11, 8, 12, 6);
  hBridgeDeck(r11, 8, 12, 4);
  hBridgeDeck(r11, 8, 12, 2);
  hBridgeDeck(r11, 8, 12, 0);
  // Side challenge wing (cols 14..35): Moving Orbit Platform + Conveyor Treasure Cache!
  fillTiles(r11, 15, 8, 33, 8, TileType.PLASMA);
  fillTiles(r11, 15, 9, 33, 9, TileType.SOLID);
  hThin(r11, 18, 21, 5, 0);
  hThin(r11, 26, 29, 5, 0);
  fillTiles(r11, 34, 6, 36, 8, TileType.SOLID);

  addEnt(r11, { id: 'c2_11_sp', kind: 'spawn', col: 10, row: 7 });
  addEnt(r11, { id: 'c2_11_plh', kind: 'plat_h', col: 23, row: 6, moveDist: 3.0, moveSpeed: 1.5 });
  addEnt(r11, { id: 'c2_11_dro', kind: 'drone', col: 25, row: 3 });
  addEnt(r11, { id: 'c2_11_sh1', kind: 'shard', col: 19, row: 4 });
  addEnt(r11, { id: 'c2_11_msh', kind: 'mega_shard', col: 35, row: 5 });
  r11.hint = 'Viaduc d’Induction : remonte vers la Forge des Tapis pour revenir au Hall Central avec Magnet Beam !';

  // =========================================================================
  // ACTE II — PROFONDEURS CRYO & HORLOGERIE (R12–R20 · Zones 2, 3, 1 · Cryo Freeze + Phase Dash)
  // =========================================================================

  // R12 (88, 68) 34×24 : Puits des Deux Bus — HIGH-LEVEL PUZZLE #6 (Parallel Conduit Bus + Portal A Tube Carry!)
  // Top -> R01 (cols 14..18), West -> R13 (rows 18..21, floor 22), Bottom -> R17 (cols 14..18, Water Basin!)
  const r12 = makeRoom('c2_r12_dual_bus_well', 'FROZEN SECTOR — Puits des Deux Bus', 2, 34, 24);
  openTopShaft(r12, 14, 18);
  openWestDoor(r12, 18, 21, 22);
  openBottomShaft(r12, 14, 18);

  hBridgeDeck(r12, 14, 18, 3);
  hBridgeDeck(r12, 14, 18, 7);
  fillTiles(r12, 1, 10, 32, 10, TileType.SOLID);
  hBridgeDeck(r12, 14, 18, 10);
  // Sealed Upper-Right Switch Chamber reachable ONLY via PORTAL_A!
  // PORTAL_A #1 at (5, 9) <-> PORTAL_A #2 at (26, 6) inside sealed upper-right vault (cols 23..32, rows 1..9)!
  fillTiles(r12, 22, 1, 22, 9, TileType.SOLID);
  r12.tiles[9][5] = TileType.PORTAL_A;
  r12.rotations![9][5] = 0;
  r12.tiles[6][26] = TileType.PORTAL_A;
  r12.rotations![6][26] = 2;
  // Carry TUBE_ELBOW from (10, 9) through PORTAL_A into sealed vault (23..32), plug into socket (29, 9) to connect SOURCE (30, 9) -> CONDUIT down col 29 -> West E_GATE (col 7, rows 18..21)!
  setTube(r12, 10, 9, WireType.TUBE_ELBOW, 0);
  r12.wires[9][30] = WireType.SOURCE;
  // Empty socket at (29, 9): plug TUBE_ELBOW (rot=1 RIGHT+DOWN) to feed col 29 down to row 21!
  wireV(r12, 29, 10, 21, WireType.CONDUIT);
  wireH(r12, 7, 29, 21, WireType.CONDUIT);
  fillTiles(r12, 7, 15, 7, 17, TileType.SOLID);
  fillTiles(r12, 7, 18, 7, 21, TileType.E_GATE, 0);
  // Descent stairs (rows 10 -> 22)
  hOneway(r12, 9, 14, 13);
  hOneway(r12, 18, 24, 16);
  hOneway(r12, 10, 15, 19);
  // Bottom Deep Water Pool covering cols 14..18, row 22 (blocks premature drop to R17 until Cryo Freeze!)
  fillTiles(r12, 14, 22, 18, 22, TileType.WATER);

  addEnt(r12, { id: 'c2_12_sp', kind: 'spawn', col: 16, row: 2 });
  addEnt(r12, { id: 'c2_12_st', kind: 'story_trigger', col: 16, row: 9, cutsceneId: 'c2_cs_cryo_depths' });
  addEnt(r12, { id: 'c2_12_lens', kind: 'lens', col: 21, row: 15 });
  addEnt(r12, { id: 'c2_12_sen', kind: 'sentinel', col: 19, row: 21, rotation: 3 });
  addEnt(r12, { id: 'c2_12_sh1', kind: 'shard', col: 27, row: 8 });
  addEnt(r12, { id: 'c2_12_sh2', kind: 'shard', col: 12, row: 18 });
  addEnt(r12, { id: 'c2_12_msh', kind: 'mega_shard', col: 3, row: 5 });
  hOneway(r12, 2, 5, 6);
  r12.hint = 'Puits des Deux Bus : prends le Coude [G], traverse le Portail Cyan pour le brancher à la Source de la salle scellée et ouvrir la porte Ouest !';

  // R13 (46, 74) 42×18 : Bassin de la Pile Sub-Zéro — Save #4 + Ice Momentum & Thin Beam Platforming + Magnet Bridge
  // East -> R12 (rows 12..15, floor 16), West -> R14 (rows 12..15, floor 16)
  const r13 = makeRoom('c2_r13_subzero_basin', 'FROZEN SECTOR — Bassin Sub-Zéro', 2, 42, 18);
  openEastDoor(r13, 12, 15, 16);
  openWestDoor(r13, 12, 15, 16);

  // Icy precision platforming over lethal Deep Water (cols 10..33)
  fillTiles(r13, 10, 16, 33, 16, TileType.WATER);
  fillTiles(r13, 10, 17, 33, 17, TileType.SOLID);
  fillTiles(r13, 34, 16, 40, 16, TileType.ICE);
  fillTiles(r13, 2, 16, 9, 16, TileType.ICE);
  // Stepping platforms above water (Bounce + Thin Beams + Ice + Crumble + Magnet Float-Crate Bridge!)
  fillTiles(r13, 30, 13, 33, 13, TileType.ICE);
  r13.tiles[13][30] = TileType.BOUNCE;
  r13.rotations![13][30] = 0;
  hThin(r13, 25, 28, 9, 0);
  fillTiles(r13, 19, 10, 22, 10, TileType.FALL);
  fillTiles(r13, 13, 11, 16, 11, TileType.ICE);
  r13.tiles[11][13] = TileType.STICKY;
  // West E_GATE (col 6, rows 12..15) powered by Float Crate pulled via Magnet Beam onto Plate (9, 15)!
  fillTiles(r13, 6, 8, 6, 11, TileType.SOLID);
  fillTiles(r13, 6, 12, 6, 15, TileType.E_GATE, 0);
  wireH(r13, 6, 9, 15, WireType.CONDUIT);
  // Zero-G Float Crate alcove above water (cols 10..14, rows 5..8)
  fillTiles(r13, 10, 5, 14, 8, TileType.ANTIGRAV);

  addEnt(r13, { id: 'c2_13_sp', kind: 'spawn', col: 39, row: 15 });
  addEnt(r13, { id: 'c2_13_cp', kind: 'checkpoint', col: 37, row: 15 });
  addEnt(r13, { id: 'c2_13_plate', kind: 'plate', col: 9, row: 15, rotation: 0 });
  addEnt(r13, { id: 'c2_13_fcrate', kind: 'float_crate', col: 12, row: 7 });
  addEnt(r13, { id: 'c2_13_manta', kind: 'manta', col: 22, row: 15 });
  addEnt(r13, { id: 'c2_13_tur', kind: 'turret', col: 21, row: 1, rotation: 2 });
  addEnt(r13, { id: 'c2_13_sh1', kind: 'shard', col: 26, row: 8 });
  addEnt(r13, { id: 'c2_13_sh2', kind: 'shard', col: 15, row: 10 });
  addEnt(r13, { id: 'c2_13_msh', kind: 'mega_shard', col: 20, row: 6 });
  r13.hint = 'Bassin Sub-Zéro : enchaîne les poutres fines au-dessus des eaux glacées et attire la caisse Zero-G [X/V] sur la plaque Ouest !';

  // R14 (4, 74) 42×20 : Crypte Cryogénique — HIGH-LEVEL PUZZLE #7 (Ice-Slide Crate + Tube/Switch Relay -> UNLOCK CRYO FREEZE!)
  // East -> R13 (rows 12..15, floor 16), Bottom -> R15 (cols 14..18, Deep Water Hatch requiring newly unlocked Freeze!)
  const r14 = makeRoom('c2_r14_cryo_crypt', 'FROZEN SECTOR — Crypte Cryogénique', 2, 42, 20);
  openEastDoor(r14, 12, 15, 16);
  openBottomShaft(r14, 14, 18);
  // Floor row 18: Deep Water across cols 10..26! Above it sits the Cryo Freeze Altar!
  fillTiles(r14, 10, 18, 26, 18, TileType.WATER);
  fillTiles(r14, 10, 19, 13, 19, TileType.SOLID);
  fillTiles(r14, 19, 19, 26, 19, TileType.SOLID);
  // Right entry floor (row 16, cols 27..40)
  fillTiles(r14, 27, 16, 40, 16, TileType.ICE);
  // Climbing shelves to Upper Ice-Slide Puzzle (row 9, cols 14..38):
  hOneway(r14, 34, 39, 13);
  hOneway(r14, 36, 39, 11);
  hOneway(r14, 27, 32, 10);
  fillTiles(r14, 12, 9, 36, 9, TileType.ICE);
  // Sliding Gravity Crate Puzzle: Crate at (33, 8) slides across ICE onto Plate (16, 8) past a SWITCH_A gate at col 24!
  // First toggle SWITCH_TRIG (30, 6) to drop SWITCH_A gate at col 24, then push/magnet Crate onto Plate (16, 8) -> opens Cryo Shrine E_GATE (col 11, rows 5..8)!
  fillTiles(r14, 24, 1, 24, 4, TileType.SOLID);
  fillTiles(r14, 24, 5, 24, 8, TileType.SWITCH_A);
  r14.tiles[6][30] = TileType.SWITCH_TRIG;
  fillTiles(r14, 11, 1, 11, 4, TileType.SOLID);
  fillTiles(r14, 11, 5, 11, 8, TileType.E_GATE, 0);
  fillTiles(r14, 2, 9, 11, 9, TileType.SOLID);
  wireH(r14, 11, 16, 8, WireType.CONDUIT);
  // After grabbing Cryo Freeze [E] at (6, 8), freeze the Deep Water at cols 19..26, row 18 to walk to SWITCH (24, 17) -> opens Floor E_GATE (14..18, 18)!
  fillTiles(r14, 14, 18, 18, 18, TileType.E_GATE, 1);
  fillTiles(r14, 19, 18, 26, 18, TileType.WATER); // Must Freeze [E] to walk to SWITCH (24, 17) -> opens Floor E_GATE (14..18, 18)!
  r14.wires[17][25] = WireType.SOURCE;
  r14.wires[17][24] = WireType.SWITCH;
  wireH(r14, 18, 23, 17, WireType.CONDUIT);
  wireH(r14, 14, 18, 18, WireType.CONDUIT);
  fillTiles(r14, 2, 18, 13, 18, TileType.SOLID);

  addEnt(r14, { id: 'c2_14_sp', kind: 'spawn', col: 38, row: 15 });
  addEnt(r14, { id: 'c2_14_crate', kind: 'crate', col: 33, row: 8 });
  addEnt(r14, { id: 'c2_14_plate', kind: 'plate', col: 16, row: 8, rotation: 0 });
  addEnt(r14, { id: 'c2_14_freeze', kind: 'ability_pickup', col: 6, row: 8, abilityKey: 'freeze' });
  addEnt(r14, { id: 'c2_14_sho', kind: 'shooter', col: 20, row: 8, rotation: 1 });
  addEnt(r14, { id: 'c2_14_manta', kind: 'manta', col: 22, row: 17 });
  addEnt(r14, { id: 'c2_14_sh1', kind: 'shard', col: 28, row: 8 });
  addEnt(r14, { id: 'c2_14_sh2', kind: 'shard', col: 5, row: 17 });
  addEnt(r14, { id: 'c2_14_msh', kind: 'mega_shard', col: 4, row: 3 });
  hOneway(r14, 3, 7, 5);
  r14.hint = 'Crypte Cryogénique : abaisse le bloc Cyan, fais glisser la caisse sur la glace pour obtenir Cryo Freeze [E], puis gèle le bassin pour ouvrir la trappe Sud !';

  // R15 (4, 94) 46×18 : Cascade Double-Condensateur — HIGH-LEVEL PUZZLE #8 (Dual Portable Capacitors across Frozen Lake!)
  // Top -> R14 (cols 14..18), East -> R16 (rows 12..15, floor 16)
  const r15 = makeRoom('c2_r15_dual_capacitor', 'FROZEN SECTOR — Cascade Double-Condensateur', 2, 46, 18);
  openTopShaft(r15, 14, 18);
  openEastDoor(r15, 12, 15, 16);
  hBridgeDeck(r15, 14, 18, 3);
  hBridgeDeck(r15, 14, 18, 7);
  hBridgeDeck(r15, 14, 18, 11);

  // Wide Deep Water Lake (cols 20..36, rows 15..16) + Mid Island (cols 27..29, row 15)
  fillTiles(r15, 20, 15, 36, 16, TileType.WATER);
  fillTiles(r15, 20, 17, 36, 17, TileType.SOLID);
  fillTiles(r15, 27, 15, 29, 16, TileType.SOLID); // Mid-lake Capacitor Relay Island!
  // Charging Station on West Shore (cols 5..12, row 16): SOURCE (8, 15) + CAPACITOR #1 (9, 15)
  r15.wires[15][8] = WireType.SOURCE;
  r15.wires[15][9] = WireType.CAPACITOR;
  // Mid-Lake Relay Conduit at (28, 14) -> powers Upper Energy Bridge (cols 28..35, row 10) holding CAPACITOR #2!
  fillTiles(r15, 29, 10, 35, 10, TileType.BRIDGE);
  wireV(r15, 29, 10, 14, WireType.CONDUIT);
  // Step-up platforms above mid-island to reach Upper Bridge (rows 15 -> 12 -> 10)
  hOneway(r15, 25, 29, 12);
  fillTiles(r15, 36, 10, 41, 10, TileType.SOLID);
  r15.wires[9][39] = WireType.SOURCE;
  r15.wires[9][38] = WireType.CAPACITOR; // Capacitor #2 up high!
  // East Exit Gate (col 41, rows 12..15) wired to isolated socket (39, 15) — bring either live Capacitor across frozen lake!
  fillTiles(r15, 41, 10, 41, 11, TileType.SOLID);
  fillTiles(r15, 41, 12, 41, 15, TileType.E_GATE, 0);
  wireH(r15, 39, 41, 15, WireType.CONDUIT);

  addEnt(r15, { id: 'c2_15_sp', kind: 'spawn', col: 16, row: 2 });
  addEnt(r15, { id: 'c2_15_manta1', kind: 'manta', col: 24, row: 15 });
  addEnt(r15, { id: 'c2_15_manta2', kind: 'manta', col: 33, row: 15 });
  addEnt(r15, { id: 'c2_15_dro', kind: 'drone', col: 31, row: 7 });
  addEnt(r15, { id: 'c2_15_sh1', kind: 'shard', col: 28, row: 11 });
  addEnt(r15, { id: 'c2_15_sh2', kind: 'shard', col: 33, row: 9 });
  addEnt(r15, { id: 'c2_15_msh', kind: 'mega_shard', col: 4, row: 9 });
  hOneway(r15, 2, 6, 10);
  hOneway(r15, 8, 12, 13);
  r15.hint = 'Cascade Double-Condensateur : gèle le lac [E], transporte le Condensateur chargé [G] vers l’îlot central ou la porte Est avant dégel !';

  // R16 (50, 94) 38×18 : Lac des Portails Engloutis — HIGH-LEVEL PUZZLE #9 (Freeze Water Runway + Crate into Portal A + Lens Lasers!)
  // West -> R15 (rows 12..15, floor 16), East -> R17 (rows 12..15, floor 16)
  const r16 = makeRoom('c2_r16_sunken_portals', 'FROZEN SECTOR — Lac des Portails Engloutis', 2, 38, 18);
  openWestDoor(r16, 12, 15, 16);
  openEastDoor(r16, 12, 15, 16);

  // Sunken Water Runway (cols 10..26, row 16) with PORTAL_A #1 right above water at (25, 15)!
  fillTiles(r16, 10, 16, 26, 16, TileType.WATER);
  fillTiles(r16, 10, 17, 26, 17, TileType.SOLID);
  fillTiles(r16, 2, 16, 9, 16, TileType.ICE);
  r16.tiles[15][25] = TileType.PORTAL_A;
  r16.rotations![15][25] = 0;
  // Upper Sealed Plate Alcove (cols 15..23, rows 5..9): PORTAL_A #2 at (19, 6, rot=2) drops Crate directly onto Plate (19, 8)!
  fillTiles(r16, 15, 9, 23, 9, TileType.SOLID);
  fillTiles(r16, 15, 5, 15, 9, TileType.SOLID);
  fillTiles(r16, 23, 5, 23, 9, TileType.SOLID);
  fillTiles(r16, 15, 5, 23, 5, TileType.SOLID);
  r16.tiles[6][19] = TileType.PORTAL_A;
  r16.rotations![6][19] = 2;
  // Plate (19, 8) wired across right ceiling down to East E_GATE (col 33, rows 12..15)!
  wireH(r16, 19, 33, 8, WireType.CONDUIT);
  wireV(r16, 33, 8, 12, WireType.CONDUIT);
  fillTiles(r16, 33, 9, 33, 11, TileType.SOLID);
  fillTiles(r16, 33, 12, 33, 15, TileType.E_GATE, 0);
  // Upper Lens platforming gallery for optional Shards
  hThin(r16, 7, 12, 11, 0);
  hThin(r16, 26, 31, 11, 0);

  addEnt(r16, { id: 'c2_16_sp', kind: 'spawn', col: 3, row: 15 });
  addEnt(r16, { id: 'c2_16_crate', kind: 'crate', col: 7, row: 15 });
  addEnt(r16, { id: 'c2_16_plate', kind: 'plate', col: 19, row: 8, rotation: 0 });
  addEnt(r16, { id: 'c2_16_lens1', kind: 'lens', col: 11, row: 10 });
  addEnt(r16, { id: 'c2_16_lens2', kind: 'lens', col: 28, row: 10 });
  addEnt(r16, { id: 'c2_16_sh1', kind: 'shard', col: 9, row: 10 });
  addEnt(r16, { id: 'c2_16_sh2', kind: 'shard', col: 29, row: 10 });
  addEnt(r16, { id: 'c2_16_msh', kind: 'mega_shard', col: 19, row: 3 });
  hOneway(r16, 16, 22, 4);
  r16.hint = 'Gèle le lac [E] pour faire glisser la caisse jusqu’au Portail Cyan : elle se téléportera sur la plaque scellée en hauteur !';

  // R17 (88, 92) 35×20 : Carrefour Bi-Portal — Save #5 + HIGH-LEVEL PUZZLE #10 (Dual-Channel Portal A & Portal B + Switch A/B!)
  // Top -> R12 (cols 14..18), West -> R16 (rows 14..17, floor 18), East -> R18 (rows 14..17, floor 18)
  const r17 = makeRoom('c2_r17_biportal_nexus', 'FROZEN SECTOR — Carrefour Bi-Portal', 2, 35, 20);
  openTopShaft(r17, 14, 18);
  openWestDoor(r17, 14, 17, 18);
  openEastDoor(r17, 14, 17, 18);

  hBridgeDeck(r17, 14, 18, 2);
  hBridgeDeck(r17, 14, 18, 6);
  hBridgeDeck(r17, 14, 18, 10);
  hBridgeDeck(r17, 14, 18, 14);
  // Central Sealed Divider Wall (col 22, rows 1..17) with ONLY Dual-Channel Portal crossing!
  //   Channel A (Cyan): (10, 17) <-> (26, 7) (lands on SWITCH_A platform cols 24..28, row 9 — if SWITCH_A is OFF, you fall into spikes? No, into lower chamber!)
  //   Upper East Chamber (cols 23..33, row 9): holds SWITCH_TRIG (29, 7) + PORTAL_B #1 (31, 8)!
  //   Channel B (Magenta): (31, 8) <-> (26, 17) right in front of East Exit (cols 23..34, floor 18) behind SWITCH_B barrier (col 29, rows 14..17)!
  fillTiles(r17, 22, 1, 22, 18, TileType.SOLID);
  fillTiles(r17, 23, 9, 33, 9, TileType.SOLID);
  fillTiles(r17, 24, 9, 27, 9, TileType.SWITCH_A); // Catch pad for PORTAL_A!
  r17.tiles[17][10] = TileType.PORTAL_A;
  r17.rotations![17][10] = 0;
  r17.tiles[7][26] = TileType.PORTAL_A;
  r17.rotations![7][26] = 2;
  r17.tiles[7][29] = TileType.SWITCH_TRIG; // Flipping turns SWITCH_B barrier OFF at col 29!
  r17.tiles[8][31] = TileType.PORTAL_B;
  r17.rotations![8][31] = 0;
  r17.tiles[17][25] = TileType.PORTAL_B;
  r17.rotations![17][25] = 0;
  fillTiles(r17, 29, 10, 29, 13, TileType.SOLID);
  fillTiles(r17, 29, 14, 29, 17, TileType.SWITCH_B); // Starts intangible? Wait: SWITCH_B is solid when OFF (initially switchBlockOn=true, so SWITCH_A solid, SWITCH_B intangible! Flipping makes SWITCH_B solid and SWITCH_A intangible!).
  // Let's make col 29 SWITCH_A so initially it's SOLID, and hitting SWITCH_TRIG (29, 7) opens col 29 AND opens the drop directly onto floor 18!
  fillTiles(r17, 29, 14, 29, 17, TileType.SWITCH_A);
  // Plus a return SWITCH_TRIG at (24, 16) so backtracking from East -> West works cleanly!
  r17.tiles[16][24] = TileType.SWITCH_TRIG;

  addEnt(r17, { id: 'c2_17_sp', kind: 'spawn', col: 4, row: 17 });
  addEnt(r17, { id: 'c2_17_cp', kind: 'checkpoint', col: 6, row: 17 });
  addEnt(r17, { id: 'c2_17_blk', kind: 'blinker', col: 17, row: 16 });
  addEnt(r17, { id: 'c2_17_sh1', kind: 'shard', col: 28, row: 8 });
  addEnt(r17, { id: 'c2_17_sh2', kind: 'shard', col: 16, row: 8 });
  addEnt(r17, { id: 'c2_17_msh', kind: 'mega_shard', col: 3, row: 7 });
  hOneway(r17, 2, 6, 8);
  hOneway(r17, 8, 12, 12);
  r17.hint = 'Carrefour Bi-Portal : emprunte le Portail Cyan vers la chambre haute, bascule le Switch pour ouvrir le verrou Est, puis passe le Portail Magenta !';

  // R18 (123, 95) 48×18 : Horlogerie Orbitale — Precision Platforming (360° plat_arc Orbits + plat_h/v + Thin Beams + Pendulums)
  // West -> R17 (rows 11..14, floor 15), East -> R19 (rows 11..14, floor 15)
  const r18 = makeRoom('c2_r18_orbital_clockwork', 'MAGNETIC CORE — Horlogerie Orbitale', 3, 48, 18);
  openWestDoor(r18, 11, 14, 15);
  openEastDoor(r18, 11, 14, 15);
  fillTiles(r18, 1, 16, 46, 16, TileType.PLASMA); // Full plasma abyss beneath the clockwork gears!
  fillTiles(r18, 1, 15, 6, 15, TileType.SOLID);
  fillTiles(r18, 41, 15, 46, 15, TileType.SOLID);

  // Clockwork Platforming Sequence across cols 7..40 (3 orbiting wheels + thin-beam perches + crumble bridges + sticky islands!)
  hThin(r18, 13, 15, 12, 0);
  fillTiles(r18, 21, 12, 24, 12, TileType.SOLID);
  r18.tiles[12][22] = TileType.STICKY;
  r18.tiles[12][24] = TileType.BOUNCE;
  r18.rotations![12][24] = 0;
  fillTiles(r18, 27, 8, 30, 8, TileType.FALL);
  hThin(r18, 34, 36, 11, 0);
  // Decorative spike pillars framing the orbits
  r18.tiles[6][22] = TileType.SPIKE;
  r18.rotations![6][22] = 2;

  addEnt(r18, { id: 'c2_18_sp', kind: 'spawn', col: 3, row: 14 });
  addEnt(r18, { id: 'c2_18_arc1', kind: 'plat_arc', col: 10, row: 12, arcDeg: 360, arcRadius: 2.2, moveSpeed: 1.1 });
  addEnt(r18, { id: 'c2_18_arc2', kind: 'plat_arc', col: 18, row: 11, arcDeg: 360, arcRadius: 2.3, moveSpeed: 1.25 });
  addEnt(r18, { id: 'c2_18_arc3', kind: 'plat_arc', col: 31, row: 11, arcDeg: 360, arcRadius: 2.4, moveSpeed: 1.2 });
  addEnt(r18, { id: 'c2_18_plh', kind: 'plat_h', col: 38, row: 13, moveDist: 2.2, moveSpeed: 1.3 });
  addEnt(r18, { id: 'c2_18_pen1', kind: 'pendulum', col: 14, row: 2 });
  addEnt(r18, { id: 'c2_18_pen2', kind: 'pendulum', col: 35, row: 2 });
  addEnt(r18, { id: 'c2_18_sh1', kind: 'shard', col: 10, row: 9 });
  addEnt(r18, { id: 'c2_18_sh2', kind: 'shard', col: 28, row: 7 });
  addEnt(r18, { id: 'c2_18_msh', kind: 'mega_shard', col: 18, row: 6 });
  r18.hint = 'Horlogerie Orbitale : synchronise tes doubles sauts sur les roues orbitales 360° et esquive les faux Pendulum !';

  // R19 (171, 95) 44×20 : Bastion de la Brèche — HIGH-LEVEL PUZZLE #11 (3-Tube + Magnet + Water Key Vault -> UNLOCK PHASE DASH!)
  // West -> R18 (rows 11..14, floor 15), East -> R20 (rows 11..14, floor 15)
  const r19 = makeRoom('c2_r19_breach_bastion', 'GRAVITY LAB — Bastion de la Brèche', 1, 44, 20);
  openWestDoor(r19, 11, 14, 15);
  openEastDoor(r19, 11, 14, 15);
  fillTiles(r19, 1, 15, 10, 15, TileType.SOLID);
  fillTiles(r19, 32, 15, 42, 15, TileType.SOLID);
  // Central Deep Water moat (cols 11..31, row 18) with frozen crossing needed to reach Lower Tube & Key!
  fillTiles(r19, 11, 18, 31, 18, TileType.WATER);
  fillTiles(r19, 1, 18, 10, 18, TileType.SOLID);
  fillTiles(r19, 32, 18, 42, 18, TileType.SOLID);
  hOneway(r19, 12, 16, 15);
  hOneway(r19, 24, 29, 15);

  // Upper Phase Dash Sanctum (cols 14..28, row 9): Sealed by E_GATE (col 14, rows 5..8) + CRACK wall guarding East Exit (col 36, rows 11..14)!
  fillTiles(r19, 14, 9, 28, 9, TileType.SOLID);
  fillTiles(r19, 14, 1, 14, 4, TileType.SOLID);
  fillTiles(r19, 14, 5, 14, 8, TileType.E_GATE, 0);
  fillTiles(r19, 28, 1, 28, 8, TileType.SOLID);
  // 3-Stage Circuit powering Sanctum E_GATE (14, 8):
  //   SOURCE (8, 17) -> CONDUIT (9..10, 17) -> gap (11, 17) -> CAPACITOR (12, 17) -> up col 12 -> TUBE_ELBOW (12, 8) -> CONDUIT (13, 8) -> E_GATE (14, 8)!
  //   Missing TUBE_STRAIGHT sits across the frozen water at (28, 17)! Freeze water [E], fetch TUBE_STRAIGHT [G], plug at (11, 17), rotate TUBE_ELBOW (12, 8) [C]!
  r19.wires[17][8] = WireType.SOURCE;
  wireH(r19, 9, 10, 17, WireType.CONDUIT);
  r19.wires[17][12] = WireType.CAPACITOR;
  wireV(r19, 12, 9, 16, WireType.CONDUIT);
  setTube(r19, 12, 8, WireType.TUBE_ELBOW, 3); // Rotate [C] to rot=1 (RIGHT+DOWN) to feed E_GATE!
  r19.wires[8][13] = WireType.CONDUIT;
  setTube(r19, 28, 17, WireType.TUBE_STRAIGHT, 1); // Fetch across frozen water!
  // Climb up to Sanctum (cols 5..12)
  hOneway(r19, 4, 9, 12);
  hOneway(r19, 7, 12, 9);
  // East Exit sealed by CRACK wall (col 36, rows 11..14) -> MUST use newly acquired Phase Dash [Shift]!
  fillTiles(r19, 36, 1, 36, 10, TileType.SOLID);
  fillTiles(r19, 36, 11, 36, 14, TileType.CRACK);

  addEnt(r19, { id: 'c2_19_sp', kind: 'spawn', col: 3, row: 14 });
  addEnt(r19, { id: 'c2_19_st', kind: 'story_trigger', col: 6, row: 14, cutsceneId: 'c2_cs_dash_bastion' });
  addEnt(r19, { id: 'c2_19_dash', kind: 'ability_pickup', col: 21, row: 8, abilityKey: 'dash' });
  addEnt(r19, { id: 'c2_19_teth', kind: 'tether', col: 20, row: 14 });
  addEnt(r19, { id: 'c2_19_shd', kind: 'shield', col: 33, row: 14, rotation: 3 });
  addEnt(r19, { id: 'c2_19_sh1', kind: 'shard', col: 20, row: 17 });
  addEnt(r19, { id: 'c2_19_sh2', kind: 'shard', col: 25, row: 8 });
  addEnt(r19, { id: 'c2_19_msh', kind: 'mega_shard', col: 39, row: 7 });
  hOneway(r19, 37, 41, 8);
  r19.hint = 'Gèle l’eau [E] pour récupérer le Tube [G], complète le circuit vers le Sanctuaire pour débloquer Phase Dash [Shift] et pulvérise le mur Est !';

  // R20 (215, 80) 34×35 : Flèche des Éclats — High-Intensity Phase Dash Ascent (Chained CRACK + Bounce + Crumble -> Loop to R09!)
  // West-Bottom -> R19 (rows 26..29, floor 30), West-Top -> R09 (rows 6..9, floor 10)
  const r20 = makeRoom('c2_r20_shatter_spire', 'GRAVITY LAB — Flèche des Éclats', 1, 34, 35);
  openWestDoor(r20, 26, 29, 30);
  openWestDoor(r20, 6, 9, 10);
  fillTiles(r20, 1, 33, 32, 33, TileType.PLASMA);
  fillTiles(r20, 1, 30, 8, 30, TileType.SOLID);

  // Vertical Phase-Dash Tower Climb (rows 30 -> 10) with chained CRACK barriers & Bounce Pads!
  r20.tiles[30][7] = TileType.BOUNCE;
  r20.rotations![30][7] = 0;
  fillTiles(r20, 12, 26, 17, 26, TileType.SOLID);
  fillTiles(r20, 17, 22, 17, 25, TileType.CRACK); // Dash RIGHT through CRACK!
  fillTiles(r20, 18, 26, 25, 26, TileType.CONVEY_R);
  r20.tiles[26][25] = TileType.BOUNCE;
  r20.rotations![26][25] = 0;
  fillTiles(r20, 26, 22, 31, 22, TileType.FALL);
  hThin(r20, 19, 23, 19, 0);
  fillTiles(r20, 10, 19, 15, 19, TileType.SOLID);
  fillTiles(r20, 10, 15, 10, 18, TileType.CRACK); // Dash LEFT through CRACK!
  fillTiles(r20, 3, 19, 9, 19, TileType.ICE);
  r20.tiles[19][4] = TileType.BOUNCE;
  r20.rotations![19][4] = 0;
  hOneway(r20, 7, 13, 14);
  fillTiles(r20, 16, 13, 21, 13, TileType.FALL);
  fillTiles(r20, 24, 12, 29, 12, TileType.SOLID);
  r20.tiles[12][28] = TileType.BOUNCE;
  r20.rotations![12][28] = 0;
  hThin(r20, 18, 22, 9, 0);
  fillTiles(r20, 1, 10, 14, 10, TileType.SOLID);
  fillTiles(r20, 12, 6, 12, 9, TileType.CRACK); // Final Dash breach into R09 shortcut!

  addEnt(r20, { id: 'c2_20_sp', kind: 'spawn', col: 3, row: 29 });
  addEnt(r20, { id: 'c2_20_lat', kind: 'lattice', col: 22, row: 24 });
  addEnt(r20, { id: 'c2_20_jmp', kind: 'jumper', col: 14, row: 18 });
  addEnt(r20, { id: 'c2_20_glv', kind: 'glaive', col: 20, row: 11, rotation: 3 });
  addEnt(r20, { id: 'c2_20_sh1', kind: 'shard', col: 21, row: 25 });
  addEnt(r20, { id: 'c2_20_sh2', kind: 'shard', col: 6, row: 18 });
  addEnt(r20, { id: 'c2_20_msh', kind: 'mega_shard', col: 29, row: 6 });
  hOneway(r20, 26, 31, 7);
  r20.hint = 'Flèche des Éclats : enchaîne rebonds et Phase Dash [Shift] à travers les cloisons fissurées pour boucler vers le Hall Central et ouvrir le Nord !';

  // =========================================================================
  // ACTE III — FLÈCHE CHRONO & CITADELLE NEURALE (R21–R28 · Zone 4 · Slow Time + Neural Hack)
  // =========================================================================

  // R21 (90, 28) 30×24 : Escalier des Failles — Save #6 + Phase Dash & Thin-Beam Ascent
  // Bottom -> R01 (cols 12..16), East -> R22 (rows 4..7, floor 8), Top -> R28 (cols 12..16, return loop!)
  const r21 = makeRoom('c2_r21_rift_stair', 'ZERO POINT — Escalier des Failles', 4, 30, 24);
  openBottomShaft(r21, 12, 16);
  openEastDoor(r21, 4, 7, 8);
  openTopShaft(r21, 12, 16);
  fillTiles(r21, 12, 22, 16, 22, TileType.AIR);
  hBridgeDeck(r21, 12, 16, 22);
  hBridgeDeck(r21, 12, 16, 19);

  // Precision climb (rows 22 -> 8) using Bounce + Thin Beams + CRACK wall
  fillTiles(r21, 4, 19, 10, 19, TileType.SOLID);
  r21.tiles[19][5] = TileType.BOUNCE;
  r21.rotations![19][5] = 0;
  hThin(r21, 8, 12, 14, 0);
  fillTiles(r21, 15, 13, 22, 13, TileType.SOLID);
  fillTiles(r21, 19, 9, 19, 12, TileType.CRACK);
  r21.tiles[13][22] = TileType.BOUNCE;
  r21.rotations![13][22] = 0;
  fillTiles(r21, 20, 8, 29, 8, TileType.SOLID);
  hOneway(r21, 21, 24, 8); // Pass-through hatch directly above Bounce (22, 13) to reach East Door!
  // Upper return chute from R28 (cols 12..16) sealed by horizontal E_GATE at row 2 until unlocked from R28!
  hBridgeDeck(r21, 12, 16, 5);
  hBridgeDeck(r21, 12, 16, 1);
  hBridgeDeck(r21, 12, 16, 0);
  hOneway(r21, 15, 19, 8);

  addEnt(r21, { id: 'c2_21_sp', kind: 'spawn', col: 14, row: 18 });
  addEnt(r21, { id: 'c2_21_cp', kind: 'checkpoint', col: 7, row: 18 });
  addEnt(r21, { id: 'c2_21_st', kind: 'story_trigger', col: 14, row: 18, cutsceneId: 'c2_cs_act3_spire' });
  addEnt(r21, { id: 'c2_21_hor', kind: 'horizon', col: 14, row: 10 });
  addEnt(r21, { id: 'c2_21_sh1', kind: 'shard', col: 10, row: 13 });
  addEnt(r21, { id: 'c2_21_sh2', kind: 'shard', col: 25, row: 7 });
  addEnt(r21, { id: 'c2_21_msh', kind: 'mega_shard', col: 4, row: 7 });
  hOneway(r21, 2, 6, 8);
  r21.hint = 'Escalier des Failles (Acte III) : grimpe vers l’Est pour entrer dans le Labyrinthe de Phase !';

  // R22 (120, 28) 44×20 : Labyrinthe de Phase — HIGH-LEVEL PUZZLE #12 (Switch A/B + CRACK Walls + Portal A Momentum!)
  // West -> R21 (rows 4..7, floor 8), East -> R23 (rows 14..17, floor 18)
  const r22 = makeRoom('c2_r22_phase_labyrinth', 'ZERO POINT — Labyrinthe de Phase', 4, 44, 20);
  openWestDoor(r22, 4, 7, 8);
  openEastDoor(r22, 14, 17, 18);
  fillTiles(r22, 1, 8, 12, 8, TileType.SOLID);

  // Two-tier Switch A/B + Portal Momentum Labyrinth!
  //   Upper tier (row 8): Hit SWITCH_TRIG (10, 6) -> opens SWITCH_A barrier (col 13, rows 4..7) AND solidifies SWITCH_B bridge (cols 15..20, row 8)!
  //   Dash through CRACK wall (col 22, rows 4..7) into Portal A #1 (25, 7, rot=1 facing RIGHT) -> launches OUT of Portal A #2 (30, 12, rot=0 UP) onto Upper-Right Key Balcony (cols 32..40, row 9)!
  //   Grab Security Key (38, 8), drop to floor 18, hit lower SWITCH_TRIG (28, 16) to open SWITCH_B gate (col 34, rows 14..17) & unlock KEY_DOOR (col 38, rows 14..17)!
  r22.tiles[6][10] = TileType.SWITCH_TRIG;
  fillTiles(r22, 13, 1, 13, 3, TileType.SOLID);
  fillTiles(r22, 13, 4, 13, 7, TileType.SWITCH_A);
  fillTiles(r22, 15, 8, 20, 8, TileType.SWITCH_B);
  fillTiles(r22, 21, 8, 27, 8, TileType.SOLID);
  fillTiles(r22, 22, 1, 22, 3, TileType.SOLID);
  fillTiles(r22, 22, 4, 22, 7, TileType.CRACK);
  r22.tiles[7][25] = TileType.PORTAL_A;
  r22.rotations![7][25] = 1;
  fillTiles(r22, 27, 8, 27, 17, TileType.SOLID); // Divider forcing portal use!
  r22.tiles[13][30] = TileType.PORTAL_A;
  r22.rotations![13][30] = 0; // Launches UP onto Key Balcony!
  fillTiles(r22, 32, 9, 41, 9, TileType.SOLID);
  hOneway(r22, 28, 31, 14);
  r22.tiles[16][29] = TileType.SWITCH_TRIG;
  fillTiles(r22, 34, 10, 34, 13, TileType.SOLID);
  fillTiles(r22, 34, 14, 34, 17, TileType.SWITCH_B);
  fillTiles(r22, 38, 10, 38, 13, TileType.SOLID);
  fillTiles(r22, 38, 14, 38, 17, TileType.KEY_DOOR, 0);
  // Lower-left bonus Mega Shard pocket behind CRACK floor
  fillTiles(r22, 1, 18, 26, 18, TileType.SOLID);
  fillTiles(r22, 5, 13, 12, 13, TileType.ONEWAY);

  addEnt(r22, { id: 'c2_22_sp', kind: 'spawn', col: 3, row: 7 });
  addEnt(r22, { id: 'c2_22_key', kind: 'key', col: 38, row: 8 });
  addEnt(r22, { id: 'c2_22_blk', kind: 'blinker', col: 35, row: 8 });
  addEnt(r22, { id: 'c2_22_cut', kind: 'cutter', col: 18, row: 17, rotation: 0 });
  addEnt(r22, { id: 'c2_22_sh1', kind: 'shard', col: 18, row: 7 });
  addEnt(r22, { id: 'c2_22_sh2', kind: 'shard', col: 30, row: 11 });
  addEnt(r22, { id: 'c2_22_msh', kind: 'mega_shard', col: 4, row: 17 });
  r22.hint = 'Labyrinthe de Phase : alterne les blocs A/B, brise la faille [Shift] vers le Portail Cyan pour te catapulter vers la Clé !';

  // R23 (164, 30) 44×18 : Galerie des Lames — High-Speed Precision Platforming (Crumble + Conveyors + Cutters + Glaives + 4-Way Bounce!)
  // West -> R22 (rows 12..15, floor 16), East -> R24 (rows 12..15, floor 16)
  const r23 = makeRoom('c2_r23_blade_gallery', 'ZERO POINT — Galerie des Lames', 4, 44, 18);
  openWestDoor(r23, 12, 15, 16);
  openEastDoor(r23, 12, 15, 16);
  fillTiles(r23, 8, 16, 36, 16, TileType.PLASMA);
  fillTiles(r23, 8, 17, 36, 17, TileType.SOLID);

  fillTiles(r23, 8, 13, 11, 13, TileType.FALL);
  fillTiles(r23, 13, 12, 16, 12, TileType.CONVEY_R);
  r23.tiles[12][16] = TileType.BOUNCE;
  r23.rotations![12][16] = 0;
  hThin(r23, 19, 22, 8, 0);
  fillTiles(r23, 24, 9, 27, 9, TileType.FALL);
  fillTiles(r23, 29, 11, 33, 11, TileType.CONVEY_L);
  r23.tiles[11][33] = TileType.STICKY;
  hThin(r23, 34, 36, 13, 0);
  // Lower alternate dash route with CRACK wall + Bounce
  fillTiles(r23, 19, 14, 26, 14, TileType.ICE);
  fillTiles(r23, 22, 10, 22, 13, TileType.CRACK);

  addEnt(r23, { id: 'c2_23_sp', kind: 'spawn', col: 3, row: 15 });
  addEnt(r23, { id: 'c2_23_cut1', kind: 'cutter', col: 15, row: 11, rotation: 0 });
  addEnt(r23, { id: 'c2_23_glv1', kind: 'glaive', col: 26, row: 7, rotation: 3 });
  addEnt(r23, { id: 'c2_23_pen', kind: 'pendulum', col: 31, row: 2 });
  addEnt(r23, { id: 'c2_23_sh1', kind: 'shard', col: 20, row: 7 });
  addEnt(r23, { id: 'c2_23_sh2', kind: 'shard', col: 31, row: 10 });
  addEnt(r23, { id: 'c2_23_msh', kind: 'mega_shard', col: 24, row: 13 });
  r23.hint = 'Galerie des Lames : maîtrise les dalles fragiles, tapis et lames Cutter/Glaive jusqu’à la Tour du Sablier !';

  // R24 (208, 22) 38×26 : Tour du Sablier — Save #7 + HIGH-LEVEL PUZZLE #13 (Multi-Switch + Tube + Float Crate -> UNLOCK SLOW TIME!)
  // West -> R23 (rows 20..23, floor 24), Top -> R25 (cols 14..18)
  const r24 = makeRoom('c2_r24_hourglass_tower', 'ZERO POINT — Tour du Sablier', 4, 38, 26);
  openWestDoor(r24, 20, 23, 24);
  openTopShaft(r24, 14, 18);

  // Lower atrium (row 24) + Tier 2 (row 16) + Tier 3 Slow Time Vault (row 8)
  fillTiles(r24, 1, 16, 36, 16, TileType.SOLID);
  hBridgeDeck(r24, 28, 33, 16); // Climb shaft up right side directly aligned!
  hOneway(r24, 28, 33, 22);
  hOneway(r24, 28, 33, 19);
  // Tier 2 Puzzle (row 16):
  //   Float Crate inside Zero-G cage (cols 4..9, rows 11..14) behind CRACK wall (col 10, rows 12..15)!
  //   Dash CRACK wall -> Magnet pull Float Crate onto Plate (16, 15) -> powers Conduit to Tier 3 BRIDGE (cols 14..22, row 10)!
  fillTiles(r24, 4, 11, 9, 14, TileType.ANTIGRAV);
  fillTiles(r24, 10, 11, 10, 15, TileType.CRACK);
  fillTiles(r24, 14, 10, 22, 10, TileType.BRIDGE);
  wireV(r24, 16, 10, 15, WireType.CONDUIT);
  // Tier 3 (row 8..10): Climb via Hover Platform (col 25) onto powered BRIDGE (cols 14..22, row 10) -> grab SLOW TIME [A/Q] at (18, 9)!
  // Top Shaft (cols 14..18) sealed by Horizontal E_GATE at row 4 powered by Tube Tee + Switch at (27, 9)!
  fillTiles(r24, 24, 10, 35, 10, TileType.SOLID);
  hBridgeDeck(r24, 24, 27, 10); // Pass-through deck above vertical Hover elevator (col 25)!
  fillTiles(r24, 14, 4, 18, 4, TileType.E_GATE, 1);
  fillTiles(r24, 13, 1, 13, 5, TileType.SOLID);
  fillTiles(r24, 19, 1, 19, 5, TileType.SOLID);
  hBridgeDeck(r24, 14, 18, 6);
  hBridgeDeck(r24, 14, 18, 2);
  hBridgeDeck(r24, 14, 18, 0);
  // Wiring on Tier 3 (row 9 -> row 4): SOURCE (33, 9) -> SWITCH (31, 9) -> TUBE_STRAIGHT (29, 9) -> CONDUIT (20..28, 9) -> up col 20 -> TUBE_ELBOW (20, 4) -> E_GATE (18, 4)!
  r24.wires[9][33] = WireType.SOURCE;
  r24.wires[9][32] = WireType.CONDUIT;
  r24.wires[9][31] = WireType.SWITCH;
  r24.wires[9][30] = WireType.CONDUIT;
  setTube(r24, 29, 9, WireType.TUBE_STRAIGHT, 1);
  wireH(r24, 20, 28, 9, WireType.CONDUIT);
  wireV(r24, 20, 5, 8, WireType.CONDUIT);
  setTube(r24, 20, 4, WireType.TUBE_ELBOW, 0); // Rotate to DOWN+LEFT (rot=2)!
  r24.wires[4][19] = WireType.CONDUIT;
  hOneway(r24, 20, 24, 6); // Reachable step to rotate TUBE_ELBOW (20, 4) and enter Top Shaft!

  addEnt(r24, { id: 'c2_24_sp', kind: 'spawn', col: 4, row: 23 });
  addEnt(r24, { id: 'c2_24_cp', kind: 'checkpoint', col: 8, row: 23 });
  addEnt(r24, { id: 'c2_24_fcrate', kind: 'float_crate', col: 6, row: 13 });
  addEnt(r24, { id: 'c2_24_plate', kind: 'plate', col: 16, row: 15, rotation: 0 });
  addEnt(r24, { id: 'c2_24_slow', kind: 'ability_pickup', col: 18, row: 9, abilityKey: 'slowTime' });
  addEnt(r24, { id: 'c2_24_plv', kind: 'plat_v', col: 25, row: 13, moveDist: 2.5, moveSpeed: 1.4 });
  addEnt(r24, { id: 'c2_24_sho', kind: 'shooter', col: 33, row: 23, rotation: 3 });
  addEnt(r24, { id: 'c2_24_sh1', kind: 'shard', col: 12, row: 15 });
  addEnt(r24, { id: 'c2_24_sh2', kind: 'shard', col: 27, row: 8 });
  addEnt(r24, { id: 'c2_24_msh', kind: 'mega_shard', col: 5, row: 6 });
  hOneway(r24, 3, 8, 7);
  r24.hint = 'Tour du Sablier : brise la cage Zero-G, place la caisse sur la plaque, prends Slow Time [A/Q] et complète le circuit vers le sommet !';

  // R25 (196, 4) 50×18 : Relais Chrono-Batterie — HIGH-LEVEL PUZZLE #14 (Slow Time + Portable Capacitor Race over Orbiting plat_arc & FALL!)
  // Bottom -> R24 (cols 26..30), West -> R26 (rows 12..15, floor 16)
  const r25 = makeRoom('c2_r25_chrono_battery', 'ZERO POINT — Relais Chrono-Batterie', 4, 50, 18);
  openBottomShaft(r25, 26, 30);
  openWestDoor(r25, 12, 15, 16);
  fillTiles(r25, 26, 16, 30, 16, TileType.AIR);
  hBridgeDeck(r25, 26, 30, 16);
  hBridgeDeck(r25, 26, 30, 13);

  // Charging Bay on far East (cols 36..47, row 16): SOURCE (45, 15) + CAPACITOR (44, 15)
  r25.wires[15][45] = WireType.SOURCE;
  r25.wires[15][44] = WireType.CAPACITOR;
  // Fast Chrono Gauntlet moving WEST across Plasma (cols 10..25): Fast plat_arc + Crumble FALL + Laser Turrets!
  // Activate Slow Time [A/Q] while carrying charged Capacitor [G] -> plug into West Socket (8, 15) -> opens West E_GATE (col 5, rows 12..15)!
  fillTiles(r25, 11, 16, 25, 16, TileType.PLASMA);
  fillTiles(r25, 11, 17, 25, 17, TileType.SOLID);
  fillTiles(r25, 22, 12, 24, 12, TileType.FALL);
  hThin(r25, 16, 18, 11, 0);
  fillTiles(r25, 11, 12, 13, 12, TileType.FALL);
  fillTiles(r25, 5, 1, 5, 11, TileType.SOLID);
  fillTiles(r25, 5, 12, 5, 15, TileType.E_GATE, 0);
  wireH(r25, 5, 8, 15, WireType.CONDUIT); // Plug carried Capacitor at (9, 15) to open E_GATE!
  // High speed Bounce Pad shortcut on East charging wing
  r25.tiles[16][34] = TileType.BOUNCE;
  r25.rotations![16][34] = 0;
  hOneway(r25, 36, 44, 11);

  addEnt(r25, { id: 'c2_25_sp', kind: 'spawn', col: 28, row: 12 });
  addEnt(r25, { id: 'c2_25_arc1', kind: 'plat_arc', col: 20, row: 12, arcDeg: 360, arcRadius: 2.1, moveSpeed: 1.8 });
  addEnt(r25, { id: 'c2_25_arc2', kind: 'plat_arc', col: 14, row: 12, arcDeg: 360, arcRadius: 2.1, moveSpeed: 1.8 });
  addEnt(r25, { id: 'c2_25_tur1', kind: 'turret', col: 17, row: 1, rotation: 2 });
  addEnt(r25, { id: 'c2_25_blk', kind: 'blinker', col: 39, row: 15 });
  addEnt(r25, { id: 'c2_25_sh1', kind: 'shard', col: 20, row: 9 });
  addEnt(r25, { id: 'c2_25_sh2', kind: 'shard', col: 14, row: 9 });
  addEnt(r25, { id: 'c2_25_msh', kind: 'mega_shard', col: 42, row: 9 });
  r25.hint = 'Relais Chrono-Batterie : charge le Condensateur à l’Est [G], déclenche Slow Time [A/Q] et traverse les roues orbitales rapides pour ouvrir l’Ouest !';

  // R26 (152, 4) 44×18 : Horloge des Lasers — Precision Platforming (Slow Time + Alternating Switch A/B Beat-Blocks + Blinkers + Turrets)
  // East -> R25 (rows 12..15, floor 16), West -> R27 (rows 12..15, floor 16)
  const r26 = makeRoom('c2_r26_laser_clock', 'ZERO POINT — Horloge des Lasers', 4, 44, 18);
  openEastDoor(r26, 12, 15, 16);
  openWestDoor(r26, 12, 15, 16);
  fillTiles(r26, 7, 16, 37, 16, TileType.PLASMA);
  fillTiles(r26, 7, 17, 37, 17, TileType.SOLID);

  // Moving East -> West through alternating SWITCH_A/B platforms & Turret fire!
  fillTiles(r26, 34, 13, 37, 13, TileType.SWITCH_A);
  r26.tiles[11][34] = TileType.SWITCH_TRIG;
  fillTiles(r26, 28, 12, 31, 12, TileType.SWITCH_B);
  fillTiles(r26, 23, 11, 25, 11, TileType.FALL);
  r26.tiles[9][23] = TileType.SWITCH_TRIG;
  fillTiles(r26, 17, 11, 20, 11, TileType.SWITCH_A);
  r26.tiles[11][17] = TileType.BOUNCE;
  r26.rotations![11][17] = 0;
  hThin(r26, 11, 14, 8, 0);
  r26.tiles[6][11] = TileType.SWITCH_TRIG;
  fillTiles(r26, 7, 11, 10, 11, TileType.SWITCH_B);

  addEnt(r26, { id: 'c2_26_sp', kind: 'spawn', col: 41, row: 15 });
  addEnt(r26, { id: 'c2_26_tur1', kind: 'turret', col: 30, row: 1, rotation: 2 });
  addEnt(r26, { id: 'c2_26_tur2', kind: 'turret', col: 19, row: 1, rotation: 2 });
  addEnt(r26, { id: 'c2_26_glv', kind: 'glaive', col: 25, row: 7, rotation: 1 });
  addEnt(r26, { id: 'c2_26_blk', kind: 'blinker', col: 12, row: 7 });
  addEnt(r26, { id: 'c2_26_sh1', kind: 'shard', col: 29, row: 11 });
  addEnt(r26, { id: 'c2_26_sh2', kind: 'shard', col: 13, row: 7 });
  addEnt(r26, { id: 'c2_26_msh', kind: 'mega_shard', col: 24, row: 5 });
  hOneway(r26, 22, 26, 6);
  r26.hint = 'Horloge des Lasers : ralentis le temps [A/Q] pour synchroniser les blocs ON/OFF sous le feu des tourelles !';

  // R27 (120, 4) 32×22 : Paradoxe du Parasite — Save #8 + HIGH-LEVEL PUZZLE #15 (UNLOCK NEURAL HACK -> Hack Parasite Power Surge!)
  // East -> R26 (rows 12..15, floor 16), West -> R28 (rows 16..19, floor 20)
  // Puzzle: West E_GATE (col 5, rows 16..19) has NO POWER SOURCE!
  //   Only a disconnected Conduit + Capacitor inside a sealed glass/wall conduit duct (cols 7..13, rows 10..14) with a live PARASITE (P-06) inside!
  //   Step 1: Climb East shelves to take Mod: NEURAL HACK [H] at (22, 6)!
  //   Step 2: Stand at Observation Perch (col 15, row 13), activate Slow Time/Cryo + Neural Hack [H] on the Parasite inside the sealed duct!
  //   Step 3: Trigger P-06 Power Surge -> charges Capacitor (9, 13) & energizes Conduit down to West E_GATE (col 5, rows 16..19)!
  const r27 = makeRoom('c2_r27_parasite_paradox', 'ZERO POINT — Paradoxe du Parasite', 4, 32, 22);
  openEastDoor(r27, 12, 15, 16);
  openWestDoor(r27, 16, 19, 20);

  fillTiles(r27, 18, 16, 30, 16, TileType.SOLID);
  hOneway(r27, 15, 18, 18);
  // Climbing path up to Neural Hack Shrine (row 7, cols 18..26)
  hOneway(r27, 25, 29, 13);
  hOneway(r27, 19, 24, 10);
  fillTiles(r27, 18, 7, 27, 7, TileType.SOLID);
  // Sealed Conduit Duct (cols 6..13, rows 10..15) holding Parasite P-06 + Capacitor + dead Conduit -> E_GATE!
  fillTiles(r27, 6, 10, 13, 10, TileType.SOLID);
  fillTiles(r27, 6, 10, 6, 15, TileType.SOLID);
  fillTiles(r27, 13, 10, 13, 15, TileType.SOLID);
  fillTiles(r27, 6, 15, 13, 15, TileType.SOLID);
  // Observation Perch right next to duct (< 180px from Parasite!)
  hOneway(r27, 14, 17, 14);
  // Dead circuit (NO WireType.SOURCE!) — ONLY Parasite Power Surge can charge Capacitor (9, 13) and open West E_GATE!
  r27.wires[13][9] = WireType.CAPACITOR;
  wireH(r27, 5, 8, 13, WireType.CONDUIT);
  wireV(r27, 5, 13, 16, WireType.CONDUIT);
  // West E_GATE (col 5, rows 16..19)
  fillTiles(r27, 5, 1, 5, 15, TileType.SOLID);
  fillTiles(r27, 5, 16, 5, 19, TileType.E_GATE, 0);

  addEnt(r27, { id: 'c2_27_sp', kind: 'spawn', col: 28, row: 15 });
  addEnt(r27, { id: 'c2_27_cp', kind: 'checkpoint', col: 25, row: 15 });
  addEnt(r27, { id: 'c2_27_st', kind: 'story_trigger', col: 22, row: 15, cutsceneId: 'c2_cs_neural_paradox' });
  addEnt(r27, { id: 'c2_27_hack', kind: 'ability_pickup', col: 22, row: 6, abilityKey: 'hacking' });
  addEnt(r27, { id: 'c2_27_par', kind: 'parasite', col: 10, row: 13 });
  addEnt(r27, { id: 'c2_27_ala', kind: 'alarm', col: 27, row: 11 });
  addEnt(r27, { id: 'c2_27_sh1', kind: 'shard', col: 20, row: 9 });
  addEnt(r27, { id: 'c2_27_sh2', kind: 'shard', col: 12, row: 19 });
  addEnt(r27, { id: 'c2_27_msh', kind: 'mega_shard', col: 9, row: 6 });
  hOneway(r27, 7, 12, 7);
  r27.hint = 'Paradoxe du Parasite : aucune source ! Prends Neural Hack [H], pirate le Parasite P-06 dans la gaine scellée et déclenche sa Surcharge pour charger le circuit !';

  // R28 (88, 6) 32×22 : Casse des Serveurs — HIGH-LEVEL PUZZLE #16 (Master Drone Heist: Hack Drone -> Carry Tube [G] + Shoot CRACK + Flip Switch!)
  // East -> R27 (rows 14..17, floor 18), Bottom -> R21 (cols 14..18), West -> R29 (rows 8..11, floor 12)
  const r28 = makeRoom('c2_r28_server_heist', 'ZERO POINT — Casse des Serveurs', 4, 32, 22);
  openEastDoor(r28, 14, 17, 18);
  openBottomShaft(r28, 14, 18);
  openWestDoor(r28, 8, 11, 12);
  fillTiles(r28, 14, 20, 18, 20, TileType.AIR);
  hBridgeDeck(r28, 14, 18, 20);
  hBridgeDeck(r28, 14, 18, 18);

  // Entry deck (East floor 18) & West Act IV Gate Deck (row 12, cols 1..12)
  fillTiles(r28, 19, 18, 30, 18, TileType.SOLID);
  fillTiles(r28, 1, 12, 13, 12, TileType.SOLID);
  hBridgeDeck(r28, 8, 11, 12); // Climb-up hatch onto West perch beside Server Vault wall!
  hOneway(r28, 8, 18, 15);
  // Sealed Multi-Chamber Server Vault (cols 14..29, rows 2..11):
  //   Nova stands on Perch (col 12, row 11) right beside col 13 wall (< 180px from Drone at col 16, row 8)!
  //   Hack Drone [H] -> fly Drone inside Vault:
  //     1) Grab TUBE_STRAIGHT at (18, 9) with [G], carry it to socket (24, 9)!
  //     2) Shoot CRACK partition (col 22, rows 6..9) to reach SWITCH (26, 9)!
  //     3) Flip SWITCH (26, 9) -> SOURCE (27, 9) powers through SWITCH -> TUBE (24, 9) -> CONDUIT left to West E_GATE (col 5, rows 8..11)!
  fillTiles(r28, 13, 2, 13, 12, TileType.SOLID);
  fillTiles(r28, 13, 2, 29, 2, TileType.SOLID);
  fillTiles(r28, 29, 2, 29, 12, TileType.SOLID);
  fillTiles(r28, 13, 11, 29, 11, TileType.SOLID);
  fillTiles(r28, 22, 3, 22, 5, TileType.SOLID);
  fillTiles(r28, 22, 6, 22, 10, TileType.CRACK); // Drone cyan laser shatters CRACK partition!
  // Server Wiring (row 9 -> col 5 West E_GATE):
  r28.wires[9][27] = WireType.SOURCE;
  r28.wires[9][26] = WireType.SWITCH;
  r28.wires[9][25] = WireType.CONDUIT;
  // Gap at (24, 9) for carried TUBE_STRAIGHT (starts loose at 17, 7 inside Drone server room)!
  wireH(r28, 5, 23, 9, WireType.CONDUIT);
  setTube(r28, 17, 7, WireType.TUBE_STRAIGHT, 1);
  // West E_GATE (col 5, rows 8..11) guarding entry into Act IV!
  fillTiles(r28, 5, 1, 5, 7, TileType.SOLID);
  fillTiles(r28, 5, 8, 5, 11, TileType.E_GATE, 0);

  addEnt(r28, { id: 'c2_28_sp', kind: 'spawn', col: 28, row: 17 });
  addEnt(r28, { id: 'c2_28_dro', kind: 'drone', col: 15, row: 10 }); // Within 285px Hack range from West perch (12, 11)!
  addEnt(r28, { id: 'c2_28_sho', kind: 'shooter', col: 26, row: 17, rotation: 3 });
  addEnt(r28, { id: 'c2_28_sh1', kind: 'shard', col: 16, row: 14 });
  addEnt(r28, { id: 'c2_28_sh2', kind: 'shard', col: 25, row: 6 });
  addEnt(r28, { id: 'c2_28_msh', kind: 'mega_shard', col: 27, row: 5 });
  r28.hint = 'Casse des Serveurs : pirate le Drone [H] dans la salle scellée, brise la cloison, branche le Tube [G] dans la prise et active le Switch !';

  // =========================================================================
  // ACTE IV — LA GRANDE SYNTHÈSE & CATHÉDRALE DE L'ARCHITECTE (R29–R32 · Zones 2 & 5)
  // =========================================================================

  // R29 (46, 0) 42×20 : Écluse de la Manta — HIGH-LEVEL PUZZLE #17 (Submerged Manta Hack + Cryo Freeze + Portal A Crate Drop!)
  // East -> R28 (rows 14..17, floor 18), West -> R30 (rows 14..17, floor 18)
  const r29 = makeRoom('c2_r29_manta_lock', 'FROZEN SECTOR — Écluse de la Manta', 2, 42, 20);
  openEastDoor(r29, 14, 17, 18);
  openWestDoor(r29, 14, 17, 18);

  // Lower Submerged Manta Cavern (cols 14..32, rows 13..18) sealed beneath solid floor deck (row 12)!
  //   Nova walks across upper dry deck (row 12), hacks MANTA (H-12) inside the flooded lower basin,
  //   uses Hydro Breach to smash submerged CRACK barrier (col 22, rows 14..17) & hit submerged SWITCH_TRIG (17, 16)
  //   -> toggles SWITCH_A wall (col 10, rows 14..17) AND unlocks Portal A crate drop!
  fillTiles(r29, 14, 14, 32, 18, TileType.WATER);
  fillTiles(r29, 13, 12, 33, 12, TileType.SOLID);
  fillTiles(r29, 13, 12, 13, 18, TileType.SOLID);
  fillTiles(r29, 33, 12, 33, 18, TileType.SOLID);
  fillTiles(r29, 22, 13, 22, 18, TileType.CRACK); // Manta Hydro Breach shatters this underwater!
  r29.tiles[16][17] = TileType.SWITCH_TRIG; // Manta hits this to drop SWITCH_A gate at col 10!
  // Upper dry platforming & Portal Crate Drop (cols 14..32, rows 5..11):
  hOneway(r29, 35, 39, 15);
  hOneway(r29, 32, 36, 12);
  fillTiles(r29, 24, 9, 31, 9, TileType.ICE);
  r29.tiles[8][24] = TileType.PORTAL_A;
  r29.rotations![8][24] = 0;
  // Portal A #2 drops crate onto Plate (16, 11) -> powers West E_GATE (col 6, rows 14..17)!
  r29.tiles[5][16] = TileType.PORTAL_A;
  r29.rotations![5][16] = 2;
  wireH(r29, 6, 16, 11, WireType.CONDUIT);
  wireV(r29, 6, 11, 14, WireType.CONDUIT);
  fillTiles(r29, 10, 1, 10, 13, TileType.SOLID);
  fillTiles(r29, 10, 14, 10, 17, TileType.SWITCH_A);
  fillTiles(r29, 6, 1, 6, 13, TileType.SOLID);
  fillTiles(r29, 6, 14, 6, 17, TileType.E_GATE, 0);
  hOneway(r29, 11, 13, 14);

  addEnt(r29, { id: 'c2_29_sp', kind: 'spawn', col: 39, row: 17 });
  addEnt(r29, { id: 'c2_29_st', kind: 'story_trigger', col: 36, row: 17, cutsceneId: 'c2_cs_act4_synthesis' });
  addEnt(r29, { id: 'c2_29_manta', kind: 'manta', col: 28, row: 14 }); // Within 285px Hack range from upper dry deck (row 11)!
  addEnt(r29, { id: 'c2_29_crate', kind: 'crate', col: 29, row: 8 });
  addEnt(r29, { id: 'c2_29_plate', kind: 'plate', col: 16, row: 11, rotation: 0 });
  addEnt(r29, { id: 'c2_29_dredge', kind: 'dredge', col: 20, row: 11, rotation: 0 });
  addEnt(r29, { id: 'c2_29_sh1', kind: 'shard', col: 26, row: 7 });
  addEnt(r29, { id: 'c2_29_sh2', kind: 'shard', col: 19, row: 16 });
  addEnt(r29, { id: 'c2_29_msh', kind: 'mega_shard', col: 8, row: 8 });
  r29.hint = 'Écluse de la Manta : pirate la Manta [H] dans le bassin scellé pour fracasser la cloison et basculer le Switch, puis envoie la caisse dans le Portail !';

  // R30 (4, 0) 42×20 : Le Grand Creuset — Save #9 + MASTER SYNTHESIS PUZZLE #18 (Tube + Capacitor + Magnet + Switch A/B + Slow Time!)
  // East -> R29 (rows 14..17, floor 18), West -> R31 (rows 14..17, floor 18)
  const r30 = makeRoom('c2_r30_grand_crucible', 'THE COLLAPSE — Le Grand Creuset', 5, 42, 20);
  openEastDoor(r30, 14, 17, 18);
  openWestDoor(r30, 14, 17, 18);

  // Master 3-Lock Vault guarding West Gate (col 5, rows 14..17) + KEY_DOOR (col 8, rows 14..17)!
  //   Lock 1 (Magnet + Float Crate): Pull Float Crate from Zero-G vault (cols 27..33, rows 5..9) onto Plate (24, 11) -> powers Upper Energy Bridge (cols 14..22, row 11)!
  //   Lock 2 (Switch A/B + Security Key): Cross powered Energy Bridge to grab Key (12, 10) behind SWITCH_A barrier (col 15, rows 7..10) toggled by SWITCH_TRIG (20, 9)!
  //   Lock 3 (Portable Capacitor): Charge Capacitor at East SOURCE (34, 17), carry [G] across Plasma Crumble + Slow Time track (cols 14..26, row 15) to West Socket (6, 17) -> opens E_GATE (col 5)!
  fillTiles(r30, 14, 18, 28, 18, TileType.PLASMA);
  fillTiles(r30, 14, 19, 28, 19, TileType.SOLID);
  fillTiles(r30, 16, 15, 19, 15, TileType.FALL);
  fillTiles(r30, 22, 15, 25, 15, TileType.FALL);
  hOneway(r30, 32, 37, 15);
  hOneway(r30, 27, 32, 12);
  fillTiles(r30, 27, 5, 33, 9, TileType.ANTIGRAV);
  fillTiles(r30, 23, 11, 26, 11, TileType.SOLID);
  fillTiles(r30, 14, 11, 22, 11, TileType.BRIDGE);
  fillTiles(r30, 10, 11, 13, 11, TileType.SOLID);
  wireH(r30, 22, 24, 11, WireType.CONDUIT);
  r30.tiles[9][20] = TileType.SWITCH_TRIG;
  fillTiles(r30, 15, 1, 15, 6, TileType.SOLID);
  fillTiles(r30, 15, 7, 15, 10, TileType.SWITCH_A);

  // Portable Capacitor bay on East (34, 17) + Isolated West Socket (6, 17) -> E_GATE (5, 14..17)
  r30.wires[17][35] = WireType.SOURCE;
  r30.wires[17][34] = WireType.CAPACITOR;
  fillTiles(r30, 8, 1, 8, 13, TileType.SOLID);
  fillTiles(r30, 8, 14, 8, 17, TileType.KEY_DOOR, 0);
  fillTiles(r30, 5, 1, 5, 13, TileType.SOLID);
  fillTiles(r30, 5, 14, 5, 17, TileType.E_GATE, 0);
  wireH(r30, 5, 6, 17, WireType.CONDUIT);

  addEnt(r30, { id: 'c2_30_sp', kind: 'spawn', col: 39, row: 17 });
  addEnt(r30, { id: 'c2_30_cp', kind: 'checkpoint', col: 37, row: 17 });
  addEnt(r30, { id: 'c2_30_fcrate', kind: 'float_crate', col: 30, row: 7 });
  addEnt(r30, { id: 'c2_30_plate', kind: 'plate', col: 24, row: 10, rotation: 0 });
  addEnt(r30, { id: 'c2_30_key', kind: 'key', col: 11, row: 10 });
  addEnt(r30, { id: 'c2_30_arc', kind: 'plat_arc', col: 20, row: 15, arcDeg: 360, arcRadius: 2.0, moveSpeed: 1.5 });
  addEnt(r30, { id: 'c2_30_teth', kind: 'tether', col: 31, row: 17 });
  addEnt(r30, { id: 'c2_30_sh1', kind: 'shard', col: 18, row: 10 });
  addEnt(r30, { id: 'c2_30_sh2', kind: 'shard', col: 20, row: 13 });
  addEnt(r30, { id: 'c2_30_msh', kind: 'mega_shard', col: 12, row: 5 });
  hOneway(r30, 10, 14, 6);
  r30.hint = 'Le Grand Creuset : combine Magnet Beam, Switch ON/OFF pour la Clé, puis transporte le Condensateur chargé [G] avec Slow Time pour forcer le sas !';

  // R31 (-42, 2) 46×22 : Voie de l'Obsidienne — Save #10 + Ultimate Precision Platforming Gauntlet (NO Gravity Flip!)
  // East -> R30 (rows 12..15, floor 16), Bottom -> R32 (cols 18..22)
  const r31 = makeRoom('c2_r31_obsidian_gauntlet', 'THE COLLAPSE — Voie de l’Obsidienne', 5, 46, 22);
  openEastDoor(r31, 12, 15, 16);
  openBottomShaft(r31, 18, 22);
  fillTiles(r31, 1, 20, 44, 20, TileType.PLASMA);
  fillTiles(r31, 18, 20, 22, 20, TileType.AIR); // Safe drop chute to R32 Boss!
  fillTiles(r31, 40, 16, 44, 16, TileType.SOLID);

  // Epic East -> West -> Center Final Platforming Gauntlet:
  //   Bounce -> Thin Beams -> CRACK mid-air shatter -> 360° Orbit Wheel -> Crumble + Switch A/B -> Pre-Boss Sanctuary (cols 16..24, row 18)!
  r31.tiles[16][40] = TileType.BOUNCE;
  r31.rotations![16][40] = 0;
  fillTiles(r31, 34, 12, 37, 12, TileType.FALL);
  fillTiles(r31, 32, 8, 32, 11, TileType.CRACK); // Mid-air Dash shatter!
  hThin(r31, 28, 31, 11, 0);
  fillTiles(r31, 22, 10, 24, 10, TileType.CONVEY_L);
  r31.tiles[8][22] = TileType.SWITCH_TRIG;
  fillTiles(r31, 15, 10, 18, 10, TileType.SWITCH_B);
  fillTiles(r31, 8, 11, 11, 11, TileType.ICE);
  r31.tiles[11][8] = TileType.STICKY;
  // Drop down West bounce -> safe Pre-Boss Sanctuary Deck (cols 14..26, row 18) with Checkpoint #10!
  hOneway(r31, 8, 12, 15);
  fillTiles(r31, 13, 18, 17, 18, TileType.SOLID);
  hBridgeDeck(r31, 18, 22, 18);
  fillTiles(r31, 23, 20, 27, 18, TileType.AIR); // clean
  fillTiles(r31, 23, 18, 27, 18, TileType.SOLID);

  addEnt(r31, { id: 'c2_31_sp', kind: 'spawn', col: 43, row: 15 });
  addEnt(r31, { id: 'c2_31_cp', kind: 'checkpoint', col: 15, row: 17 });
  addEnt(r31, { id: 'c2_31_arc', kind: 'plat_arc', col: 25, row: 12, arcDeg: 360, arcRadius: 2.3, moveSpeed: 1.5 });
  addEnt(r31, { id: 'c2_31_pen', kind: 'pendulum', col: 29, row: 2 });
  addEnt(r31, { id: 'c2_31_glv', kind: 'glaive', col: 14, row: 7, rotation: 1 });
  addEnt(r31, { id: 'c2_31_hor', kind: 'horizon', col: 6, row: 9 });
  addEnt(r31, { id: 'c2_31_sh1', kind: 'shard', col: 35, row: 11 });
  addEnt(r31, { id: 'c2_31_sh2', kind: 'shard', col: 16, row: 9 });
  addEnt(r31, { id: 'c2_31_msh', kind: 'mega_shard', col: 4, row: 6 });
  hOneway(r31, 3, 6, 7);
  r31.hint = 'Voie de l’Obsidienne : parcours d’adresse majeur (Sauvegarde #10 avant le Sanctuaire Intérieur au Sud !)';

  // =========================================================================
  // ACT IV EXTENSION — SANCTUAIRE INTÉRIEUR D'OBSIDIENNE (R33–R36, 4 Salles)
  // =========================================================================

  // R33 (-42, 24) 46×20 : Horloge de Basalte — HIGH-LEVEL PUZZLE #18 (Conveyor -> Portal Drop -> Switch-A Trapdoor Vault!)
  // Top -> R31 (cols 18..22), West -> R34 (rows 14..17, floor 18)
  const r33 = makeRoom('c2_r33_basalt_clock', 'THE COLLAPSE — Horloge de Basalte', 5, 46, 20);
  openTopShaft(r33, 18, 22);
  openWestDoor(r33, 14, 17, 18);
  hBridgeDeck(r33, 18, 22, 3);
  hBridgeDeck(r33, 18, 22, 7);
  hBridgeDeck(r33, 18, 22, 11);

  // Upper Conveyor -> PORTAL_A (36, 8) -> teleports to PORTAL_A (12, 4) above SWITCH_A trapdoor (11..13, 9)!
  // Toggle SWITCH_TRIG (26, 7) to drop crate from trapdoor straight onto Plate (12, 17) inside sealed bunker -> opens West E_GATE (5, 14..17)!
  fillTiles(r33, 27, 9, 31, 9, TileType.SOLID);
  fillTiles(r33, 32, 9, 35, 9, TileType.CONVEY_R);
  fillTiles(r33, 36, 9, 38, 9, TileType.SOLID);
  r33.tiles[8][36] = TileType.PORTAL_A;
  r33.rotations![8][36] = 0;
  // Climb shelves from floor 18 up to row 9 (2-3 tile steps)
  hOneway(r33, 24, 30, 15);
  hOneway(r33, 27, 33, 12);
  r33.tiles[7][26] = TileType.SWITCH_TRIG;

  // Sealed Trapdoor Bunker (cols 10..14, rows 9..17): PORTAL_A exit at (12, 4), SWITCH_A trapdoor at (11..13, 9), Plate at (12, 17)
  fillTiles(r33, 10, 9, 10, 17, TileType.SOLID);
  fillTiles(r33, 14, 9, 14, 17, TileType.SOLID);
  fillTiles(r33, 11, 9, 13, 9, TileType.SWITCH_A);
  r33.tiles[4][12] = TileType.PORTAL_A;
  r33.rotations![4][12] = 2; // Downward drop onto SWITCH_A trapdoor!

  // West E_GATE (col 5, rows 14..17) powered by Bunker Plate (12, 17)
  fillTiles(r33, 5, 1, 5, 13, TileType.SOLID);
  fillTiles(r33, 5, 14, 5, 17, TileType.E_GATE, 0);
  wireH(r33, 5, 12, 17, WireType.CONDUIT);

  addEnt(r33, { id: 'c2_33_sp', kind: 'spawn', col: 20, row: 17 });
  addEnt(r33, { id: 'c2_33_crate', kind: 'crate', col: 29, row: 8 });
  addEnt(r33, { id: 'c2_33_plate', kind: 'plate', col: 12, row: 17, rotation: 0 });
  addEnt(r33, { id: 'c2_33_sho', kind: 'shooter', col: 38, row: 17, rotation: 1 });
  addEnt(r33, { id: 'c2_33_sh1', kind: 'shard', col: 34, row: 7 });
  addEnt(r33, { id: 'c2_33_sh2', kind: 'shard', col: 16, row: 14 });
  addEnt(r33, { id: 'c2_33_msh', kind: 'mega_shard', col: 41, row: 6 });
  hOneway(r33, 39, 43, 8);
  r33.hint = 'Horloge de Basalte : envoie la caisse sur le tapis vers le Portail A, puis bascule l’interrupteur ON/OFF pour ouvrir la trappe du bunker !';

  // R34 (-88, 24) 46×20 : Galerie des Précipices — Save #11 + Pure Hard Precision Platforming (NO Gravity Flip!)
  // East -> R33 (rows 14..17, floor 18), Bottom -> R35 (cols 8..12)
  const r34 = makeRoom('c2_r34_precipice_gallery', 'THE COLLAPSE — Galerie des Précipices', 5, 46, 20);
  openEastDoor(r34, 14, 17, 18);
  openBottomShaft(r34, 8, 12);
  fillTiles(r34, 13, 18, 38, 18, TileType.PLASMA);
  fillTiles(r34, 13, 19, 38, 19, TileType.SOLID);
  fillTiles(r34, 39, 18, 44, 18, TileType.SOLID);
  fillTiles(r34, 1, 18, 7, 18, TileType.SOLID);
  hBridgeDeck(r34, 8, 12, 18);

  // High-craft East -> West precision gauntlet: Bounce -> FALL -> Ice + CRACK mid-air shatter -> SWITCH_B -> Laser Gate thread -> West safe deck!
  r34.tiles[18][39] = TileType.BOUNCE;
  r34.rotations![18][39] = 0;
  fillTiles(r34, 34, 14, 36, 14, TileType.FALL);
  fillTiles(r34, 28, 13, 31, 13, TileType.ICE);
  fillTiles(r34, 26, 9, 26, 12, TileType.CRACK); // Dash shatter mid-jump!
  fillTiles(r34, 22, 12, 24, 12, TileType.FALL);
  r34.tiles[10][23] = TileType.SWITCH_TRIG;
  fillTiles(r34, 16, 11, 19, 11, TileType.SWITCH_B);
  fillTiles(r34, 14, 8, 14, 10, TileType.LASER_GATE); // Thread with Slow Time!
  hThin(r34, 10, 13, 12, 0);
  hOneway(r34, 4, 9, 15);

  addEnt(r34, { id: 'c2_34_sp', kind: 'spawn', col: 43, row: 17 });
  addEnt(r34, { id: 'c2_34_cp', kind: 'checkpoint', col: 42, row: 17 });
  addEnt(r34, { id: 'c2_34_pen', kind: 'pendulum', col: 30, row: 2 });
  addEnt(r34, { id: 'c2_34_dro', kind: 'drone', col: 18, row: 8 });
  addEnt(r34, { id: 'c2_34_sh1', kind: 'shard', col: 35, row: 12 });
  addEnt(r34, { id: 'c2_34_sh2', kind: 'shard', col: 17, row: 9 });
  addEnt(r34, { id: 'c2_34_msh', kind: 'mega_shard', col: 6, row: 13 });
  r34.hint = 'Galerie des Précipices : enchaîne rebond, glace, Phase Dash dans la brèche, Switch ON/OFF et Slow Time devant les lasers !';

  // R35 (-88, 44) 46×22 : Coffre de l'Écho Magnétique — HIGH-LEVEL PUZZLE #19 (Magnet Float-Crate Bridge + Portable Capacitor Relay!)
  // Top -> R34 (cols 8..12), East -> R36 (rows 16..19, floor 20)
  const r35 = makeRoom('c2_r35_magnetic_echo', 'THE COLLAPSE — Coffre de l’Écho Magnétique', 5, 46, 22);
  openTopShaft(r35, 8, 12);
  openEastDoor(r35, 16, 19, 20);
  hBridgeDeck(r35, 8, 12, 3);
  hBridgeDeck(r35, 8, 12, 7);
  hBridgeDeck(r35, 8, 12, 11);
  hBridgeDeck(r35, 8, 12, 15);

  // West charging bay (floor 20): SOURCE (13, 19) + CAPACITOR (14, 19)
  r35.wires[19][13] = WireType.SOURCE;
  r35.wires[19][14] = WireType.CAPACITOR;
  // Plasma pit across cols 18..35, row 20 -> must cross via Upper Powered E_BRIDGE (cols 29..36, row 15)!
  fillTiles(r35, 18, 20, 35, 20, TileType.PLASMA);
  fillTiles(r35, 18, 21, 35, 21, TileType.SOLID);
  // Step platforms up to Mid Deck (cols 23..28, row 15) holding Plate (26, 15)
  hOneway(r35, 14, 18, 17);
  fillTiles(r35, 21, 15, 28, 15, TileType.SOLID);
  // Elevated Zero-G chamber (cols 18..23, rows 9..12) holding float_crate at (20, 11) -> Magnet pull onto Plate (26, 14)!
  fillTiles(r35, 18, 9, 23, 12, TileType.ANTIGRAV);
  // E_BRIDGE (cols 29..36, row 15) powered by Plate (26, 14)!
  fillTiles(r35, 29, 15, 36, 15, TileType.BRIDGE);
  wireH(r35, 26, 29, 14, WireType.CONDUIT);
  r35.wires[15][29] = WireType.CONDUIT;
  // East landing shelf (row 15, cols 37..39) -> drop down to East Socket (38, 19) -> opens East E_GATE (40, 16..19)!
  hOneway(r35, 37, 39, 16);
  fillTiles(r35, 40, 1, 40, 15, TileType.SOLID);
  fillTiles(r35, 40, 16, 40, 19, TileType.E_GATE, 0);
  wireH(r35, 38, 40, 19, WireType.CONDUIT); // Plug charged Capacitor from (14,19) into (37,19) or (38,19)!

  addEnt(r35, { id: 'c2_35_sp', kind: 'spawn', col: 10, row: 19 });
  addEnt(r35, { id: 'c2_35_fcrate', kind: 'float_crate', col: 20, row: 11 });
  addEnt(r35, { id: 'c2_35_plate', kind: 'plate', col: 26, row: 14, rotation: 0 });
  addEnt(r35, { id: 'c2_35_glv', kind: 'glaive', col: 32, row: 12, rotation: 1 });
  addEnt(r35, { id: 'c2_35_sh1', kind: 'shard', col: 21, row: 8 });
  addEnt(r35, { id: 'c2_35_sh2', kind: 'shard', col: 33, row: 13 });
  addEnt(r35, { id: 'c2_35_msh', kind: 'mega_shard', col: 38, row: 9 });
  hOneway(r35, 36, 39, 11);
  r35.hint = 'Coffre de l’Écho Magnétique : attire la caisse Zero-G [X/V] sur la plaque pour activer le pont, puis porte le Condensateur chargé [G] jusqu’à la porte Est !';

  // R36 (-42, 44) 46×22 : Bastion du Piratage Final — HIGH-LEVEL PUZZLE #20 (Parasite P-06 Surge Hatch + Save #12 before Boss!)
  // West -> R35 (rows 16..19, floor 20), Bottom -> R32 Boss Cathedral (cols 18..22 = world -24..-20)
  const r36 = makeRoom('c2_r36_neural_bastion', 'THE COLLAPSE — Bastion du Piratage Final', 5, 46, 22);
  openWestDoor(r36, 16, 19, 20);
  openBottomShaft(r36, 18, 22);

  // South Hatch E_GATE (cols 18..22, row 20) — UNPOWERED! Only the sealed Parasite P-06 at (20, 14) can surge it!
  fillTiles(r36, 18, 20, 22, 20, TileType.E_GATE, 1);
  // Sealed Parasite Core Chamber (cols 17..23, rows 12..16) with floor at row 16, ceiling deck at row 11!
  // Nova stands on row 11 (y = 11*64 - 22 = 682), Parasite is at (20, 14) (y = 14.5*64 = 928) -> dist = 246px <= 285px!
  fillTiles(r36, 17, 11, 23, 11, TileType.SOLID);
  fillTiles(r36, 17, 12, 17, 16, TileType.SOLID);
  fillTiles(r36, 23, 12, 23, 16, TileType.SOLID);
  fillTiles(r36, 17, 16, 23, 16, TileType.SOLID);
  // Wire from Parasite floor (20, 15) straight down to South Hatch E_GATE (18..22, 20)!
  wireV(r36, 20, 14, 20, WireType.CONDUIT);
  wireH(r36, 18, 22, 20, WireType.CONDUIT);
  // Ascent path on West side up to Perch (cols 17..23, row 11)
  r36.tiles[20][10] = TileType.BOUNCE;
  r36.rotations![20][10] = 0;
  hOneway(r36, 8, 14, 16);
  hOneway(r36, 11, 16, 13);
  // East tactical bonus alcove with Mega Shard + Sentinel guard
  fillTiles(r36, 27, 14, 38, 14, TileType.SOLID);
  hOneway(r36, 25, 29, 17);

  addEnt(r36, { id: 'c2_36_sp', kind: 'spawn', col: 3, row: 19 });
  addEnt(r36, { id: 'c2_36_cp', kind: 'checkpoint', col: 14, row: 19 });
  addEnt(r36, { id: 'c2_36_par', kind: 'parasite', col: 20, row: 14 });
  addEnt(r36, { id: 'c2_36_sen', kind: 'sentinel', col: 32, row: 13, rotation: 1 });
  addEnt(r36, { id: 'c2_36_tur', kind: 'turret', col: 36, row: 1, rotation: 2 });
  addEnt(r36, { id: 'c2_36_sh1', kind: 'shard', col: 12, row: 11 });
  addEnt(r36, { id: 'c2_36_sh2', kind: 'shard', col: 30, row: 12 });
  addEnt(r36, { id: 'c2_36_msh', kind: 'mega_shard', col: 36, row: 12 });
  r36.hint = 'Bastion du Piratage Final : monte sur le toit de la cuve, pirate le Parasite P-06 [H] et déclenche sa Surcharge pour ouvrir la trappe vers le Boss !';

  // R32 (-48, 66) 52×26 : Cathédrale de l'Architecte — Final Boss (Sentinel Prime Ω-01) + Non-Gravity-Flip Arena + Sealed Exit Core
  // Top -> R36 (cols 24..28 = world -24..-20)
  const r32 = makeRoom('c2_r32_architect_cathedral', 'THE COLLAPSE — Cathédrale de l’Architecte', 5, 52, 26);
  openTopShaft(r32, 24, 28);
  hBridgeDeck(r32, 24, 28, 3);
  hBridgeDeck(r32, 24, 28, 7);
  hBridgeDeck(r32, 24, 28, 11);

  // Sculpted Obsidian Cathedral Pillars & Multi-Tier Tactical Arena (100% playable without Gravity Flip!)
  fillTiles(r32, 1, 1, 6, 5, TileType.SOLID);
  fillTiles(r32, 45, 1, 50, 5, TileType.SOLID);
  fillTiles(r32, 15, 1, 17, 3, TileType.SOLID);
  fillTiles(r32, 34, 1, 36, 3, TileType.SOLID);
  // Tactical Bounce Pads on Arena Floor (row 24) + Thin Beams & Suspension Decks for aerial evasions!
  r32.tiles[24][11] = TileType.BOUNCE;
  r32.rotations![24][11] = 0;
  r32.tiles[24][40] = TileType.BOUNCE;
  r32.rotations![24][40] = 0;
  r32.tiles[24][20] = TileType.STICKY;
  r32.tiles[24][31] = TileType.STICKY;
  hBridgeDeck(r32, 12, 19, 19);
  hBridgeDeck(r32, 32, 39, 19);
  hThin(r32, 22, 29, 15, 0);
  hOneway(r32, 9, 14, 13);
  hOneway(r32, 37, 42, 13);

  // Sealed Exit Core Chamber on Far West (cols 1..6, rows 19..23): E_GATE at col 6, WireType.SWITCH locked inside at col 2!
  // Defeating Sentinel Prime Ω-01 automatically flips WireType.SWITCH -> opens E_GATE -> Chapter II Victory Exit!
  fillTiles(r32, 1, 18, 6, 18, TileType.SOLID);
  fillTiles(r32, 6, 19, 6, 23, TileType.E_GATE, 0);
  r32.wires[20][1] = WireType.SOURCE;
  r32.wires[20][2] = WireType.SWITCH;
  wireH(r32, 3, 6, 20, WireType.CONDUIT);

  addEnt(r32, { id: 'c2_32_sp', kind: 'spawn', col: 26, row: 2 });
  addEnt(r32, { id: 'c2_32_st', kind: 'story_trigger', col: 26, row: 10, cutsceneId: 'c2_cs_boss' });
  addEnt(r32, { id: 'c2_32_boss', kind: 'boss', col: 25, row: 23 });
  addEnt(r32, { id: 'c2_32_arc1', kind: 'plat_arc', col: 15, row: 14, arcDeg: 360, arcRadius: 1.8, moveSpeed: 1.0 });
  addEnt(r32, { id: 'c2_32_arc2', kind: 'plat_arc', col: 36, row: 14, arcDeg: 360, arcRadius: 1.8, moveSpeed: 1.0 });
  addEnt(r32, { id: 'c2_32_sh1', kind: 'shard', col: 11, row: 12 });
  addEnt(r32, { id: 'c2_32_sh2', kind: 'shard', col: 40, row: 12 });
  addEnt(r32, { id: 'c2_32_exit', kind: 'exit', col: 3, row: 23 });
  r32.hint = 'Cathédrale de l’Architecte : terrasse Sentinel Prime Ω-01 sans inversion de gravité pour libérer le Portail Final !';

  // =========================================================================
  // CUTSCENES DU CHAPITRE II (Narration complète sur les 4 Actes)
  // =========================================================================
  const cutscenes: CutsceneSequence[] = [
    {
      id: 'c2_cs_intro',
      title: 'Chapitre II · L’Architecte d’Obsidienne',
      steps: [
        {
          id: 'c2_i1',
          type: 'title_card',
          kicker: 'CHAPITRE II · 36 SALLES · SANS GRAVITÉ INVERSÉE',
          title: 'LABYRINTHE D’OBSIDIENNE',
          subtitle: 'Énigmes de Haut Niveau · Parcours d’Adresse · 4 Actes',
          zone: 0,
          durationSec: 2.3,
        },
        {
          id: 'c2_i2',
          type: 'dialogue',
          speaker: 'ai',
          name: 'STATION AI · HELIOS',
          mood: 'alert',
          text: 'Alerte critique, NOVA-09 : votre noyau Gravity Flip [F] a été irrémédiablement détruit lors de la chute de la Citadelle. La gravité restera verrouillée vers le bas.',
        },
        {
          id: 'c2_i3',
          type: 'dialogue',
          speaker: 'nova',
          name: 'NOVA-09',
          mood: 'calm',
          text: 'Alors il faudra vaincre l’Architecte par la logique pure, les circuits mobiles, les portails et la précision. Cap sur les ailes Ouest et Est !',
        },
      ],
    },
    {
      id: 'c2_cs_wing_west',
      title: 'Aile Ouest · Sanctuaire de l’Élan',
      steps: [
        {
          id: 'c2_w1',
          type: 'title_card',
          kicker: 'ACTE I · AILE OUEST',
          title: 'SANCTUAIRE DE L’ÉLAN',
          subtitle: 'Blocs Alternés ON/OFF & Relais Électriques',
          zone: 1,
          durationSec: 1.8,
        },
        {
          id: 'c2_w2',
          type: 'dialogue',
          speaker: 'ai',
          name: 'STATION AI · HELIOS',
          mood: 'calm',
          text: 'Les plateformes Cyan et Magenta alternent à chaque impulsion. Maîtrisez le rythme pour restaurer votre module Double Saut.',
        },
      ],
    },
    {
      id: 'c2_cs_wing_east',
      title: 'Aile Est · Forge Magnétique',
      steps: [
        {
          id: 'c2_e1',
          type: 'title_card',
          kicker: 'ACTE I · AILE EST',
          title: 'FORGE DES TAPIS',
          subtitle: 'Portails Cinétiques & Trappes Logiques',
          zone: 3,
          durationSec: 1.8,
        },
        {
          id: 'c2_e2',
          type: 'dialogue',
          speaker: 'nova',
          name: 'NOVA-09',
          mood: 'calm',
          text: 'Des bunkers scellés, des portails et des trappes… Les caisses peuvent aussi franchir les portails. Voyons où mène cette forge.',
        },
      ],
    },
    {
      id: 'c2_cs_cryo_depths',
      title: 'Acte II · Profondeurs Cryogéniques',
      steps: [
        {
          id: 'c2_c1',
          type: 'title_card',
          kicker: 'ACTE II · FROZEN SECTOR',
          title: 'PROFONDEURS CRYO',
          subtitle: 'Bus Parallèles, Cascades de Batteries & Portails Engloutis',
          zone: 2,
          durationSec: 1.9,
        },
        {
          id: 'c2_c2',
          type: 'dialogue',
          speaker: 'ai',
          name: 'STATION AI · HELIOS',
          mood: 'calm',
          text: 'Double Saut et Magnet Beam opérationnels. Les profondeurs abritent Cryo Freeze [E] et le passage vers l’Horlogerie Orbitale.',
        },
      ],
    },
    {
      id: 'c2_cs_dash_bastion',
      title: 'Acte II · Bastion de la Brèche',
      steps: [
        {
          id: 'c2_d1',
          type: 'dialogue',
          speaker: 'system',
          name: 'ANALYSE TACTIQUE',
          mood: 'alert',
          text: 'Module Phase Dash [Shift] détecté dans la chambre blindée. Assemblez le circuit cryogénique pour briser la Flèche des Éclats.',
        },
      ],
    },
    {
      id: 'c2_cs_act3_spire',
      title: 'Acte III · Flèche Chrono',
      steps: [
        {
          id: 'c2_s1',
          type: 'title_card',
          kicker: 'ACTE III · ZERO POINT',
          title: 'FLÈCHE CHRONO',
          subtitle: 'Labyrinthes de Phase, Relais Chrono & Piratage Neural',
          zone: 4,
          durationSec: 2.0,
        },
        {
          id: 'c2_s2',
          type: 'dialogue',
          speaker: 'nova',
          name: 'NOVA-09',
          mood: 'alert',
          text: 'Le sceau Nord a cédé. Au sommet de cette flèche m’attendent Slow Time et Neural Hack — les clés du cœur de l’Architecte.',
        },
      ],
    },
    {
      id: 'c2_cs_neural_paradox',
      title: 'Acte III · Le Paradoxe du Parasite',
      steps: [
        {
          id: 'c2_p1',
          type: 'dialogue',
          speaker: 'ai',
          name: 'STATION AI · HELIOS',
          mood: 'alert',
          text: 'Étrange… cette porte Ouest n’est reliée à aucune source d’énergie. Seul un Parasite P-06 vit dans la gaine scellée. Ne le détruisez pas : piratez-le avec [H] !',
        },
      ],
    },
    {
      id: 'c2_cs_act4_synthesis',
      title: 'Acte IV · La Grande Synthèse',
      steps: [
        {
          id: 'c2_a4',
          type: 'title_card',
          kicker: 'ACTE IV · THE COLLAPSE',
          title: 'LA GRANDE SYNTHÈSE',
          subtitle: 'Tous les Pouvoirs Réunis · Ultime Traversée d’Obsidienne',
          zone: 5,
          durationSec: 2.0,
        },
        {
          id: 'c2_a4b',
          type: 'dialogue',
          speaker: 'nova',
          name: 'NOVA-09',
          mood: 'calm',
          text: 'Six modules restaurés, aucune inversion de gravité. Il ne reste plus qu’à franchir l’Écluse, le Grand Creuset et la Voie de l’Obsidienne.',
        },
      ],
    },
    {
      id: 'c2_cs_boss',
      title: 'Finale Chapitre II · Cathédrale de l’Architecte',
      steps: [
        {
          id: 'c2_b1',
          type: 'title_card',
          kicker: 'FINALE CHAPITRE II · THE COLLAPSE',
          title: 'SENTINEL PRIME Ω-01',
          subtitle: 'Gardien du Labyrinthe d’Obsidienne',
          zone: 5,
          durationSec: 2.1,
        },
        {
          id: 'c2_b2',
          type: 'dialogue',
          speaker: 'sentinel',
          name: 'SENTINEL PRIME Ω-01',
          mood: 'corrupted',
          text: 'UNITÉ NOVA-09 : ANOMALIE LOGIQUE DÉTECTÉE. TRENTE-SIX CHAMBRES FRANCHIES SANS INVERSION GRAVITATIONNELLE. PROTOCOLE D’ÉRADICATION ACTIVÉ.',
        },
      ],
    },
  ];

  return {
    id: 'world_starter_chapter2_obsidian',
    name: 'Chapitre II — Labyrinthe d’Obsidienne (36 Salles)',
    startRoomId: r01.id,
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
      // Act I — Central Hub & West Wing (Double Jump)
      { level: r01, worldCol: 90, worldRow: 52 },
      { level: r02, worldCol: 46, worldRow: 52 },
      { level: r03, worldCol: 8, worldRow: 52 },
      { level: r04, worldCol: 8, worldRow: 28 },
      { level: r05, worldCol: 42, worldRow: 20 },
      { level: r06, worldCol: 46, worldRow: 40 },
      // Act I — East Wing (Magnet Beam)
      { level: r07, worldCol: 120, worldRow: 52 },
      { level: r08, worldCol: 164, worldRow: 52 },
      { level: r09, worldCol: 164, worldRow: 70 },
      { level: r10, worldCol: 124, worldRow: 78 },
      { level: r11, worldCol: 124, worldRow: 68 },
      // Act II — Cryogenic Depths & Clockwork (Cryo Freeze + Phase Dash)
      { level: r12, worldCol: 88, worldRow: 68 },
      { level: r13, worldCol: 46, worldRow: 74 },
      { level: r14, worldCol: 4, worldRow: 74 },
      { level: r15, worldCol: 4, worldRow: 94 },
      { level: r16, worldCol: 50, worldRow: 94 },
      { level: r17, worldCol: 88, worldRow: 92 },
      { level: r18, worldCol: 123, worldRow: 95 },
      { level: r19, worldCol: 171, worldRow: 95 },
      { level: r20, worldCol: 215, worldRow: 80 },
      // Act III — Chrono Spire & Neural Citadel (Slow Time + Neural Hack)
      { level: r21, worldCol: 90, worldRow: 28 },
      { level: r22, worldCol: 120, worldRow: 28 },
      { level: r23, worldCol: 164, worldRow: 30 },
      { level: r24, worldCol: 208, worldRow: 22 },
      { level: r25, worldCol: 196, worldRow: 4 },
      { level: r26, worldCol: 152, worldRow: 4 },
      { level: r27, worldCol: 120, worldRow: 4 },
      { level: r28, worldCol: 88, worldRow: 6 },
      // Act IV — Grand Synthesis, Obsidian Inner Sanctum & Architect's Cathedral Finale
      { level: r29, worldCol: 46, worldRow: 0 },
      { level: r30, worldCol: 4, worldRow: 0 },
      { level: r31, worldCol: -42, worldRow: 2 },
      { level: r33, worldCol: -42, worldRow: 24 },
      { level: r34, worldCol: -88, worldRow: 24 },
      { level: r35, worldCol: -88, worldRow: 44 },
      { level: r36, worldCol: -42, worldRow: 44 },
      { level: r32, worldCol: -48, worldRow: 66 },
    ],
    cutscenes,
    isBuiltIn: true,
    updatedAt: Date.now(),
  };
}
