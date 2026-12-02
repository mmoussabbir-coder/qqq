import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFromAscii,
  CAMPAIGN_LEVELS,
  createEmptyLevel,
  ensureRotationsGrid,
  parseLevelJson,
  resizeLevel,
  serializeLevelJson,
  validateLevel,
} from './levelSchema';
import { computeWiringPower } from './wiring';
import {
  applyBrushAt,
  applyBrushInPlace,
  applyFloodFill,
  applyRectFill,
  createHistory,
  eraseCellAt,
  eraseCellInPlace,
  pickPaletteIdAt,
  pushHistory,
  redoHistory,
  rotateCellAt,
  undoHistory,
} from './editorLogic';
import { GameSimulation, InputState } from './simulation';
import { computeDialogueCharAudio, getBiomeMusicProfile, getCutsceneVoiceProfile } from './audio';
import { evaluateGamepadSnapshot, mergeControlInputs, resolveKeyboardAction } from './controls';
import { computeRoomPreviewSignature } from './renderer';
import { PALETTE_ITEMS, TILE_SIZE, TileType, WireType } from './types';
import {
  autoAlignNeighborBorders,
  cloneWorld,
  closeOrphanedBorders,
  compileWorldToContinuousPlayfield,
  computeWorldConnections,
  computeWorldOptimalPath,
  createAdjacentConnectedRoom,
  createChapterFiveWorld,
  createChapterFourWorld,
  createChapterThreeWorld,
  createChapterTwoWorld,
  createGrandWorld,
  createStarterWorld,
  createWorldRoomLevel,
  getRoomEdgeNeighbors,
  importLevelIntoWorld,
  parseWorldJson,
  resizeWorldRoom,
  roomsOverlap,
  serializeWorldJson,
  syncCellAcrossTouchingBorder,
  syncWorldBordersDetailed,
  toggleSeamPassageBetweenRooms,
  validateWorld,
} from './worldSchema';

const idleInput: InputState = { left: false, right: false, up: false, down: false, jumpHeld: false };

test('built-in campaign levels all pass schema validation with zero errors', () => {
  assert.equal(CAMPAIGN_LEVELS.length, 5);
  for (const lvl of CAMPAIGN_LEVELS) {
    const issues = validateLevel(lvl);
    const errors = issues.filter((i) => i.severity === 'error');
    assert.equal(errors.length, 0, `Level ${lvl.name} had validation errors: ${JSON.stringify(errors)}`);
  }
});

test('level JSON serialization round-trip preserves tiles, wires, and entities', () => {
  const original = CAMPAIGN_LEVELS[0];
  const raw = serializeLevelJson(original);
  const parsed = parseLevelJson(raw);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.level.cols, original.cols);
    assert.equal(parsed.level.rows, original.rows);
    assert.equal(parsed.level.entities.length, original.entities.length);
    assert.equal(parsed.level.tiles[10][41], original.tiles[10][41]);
  }
});

test('resizeLevel preserves outer borders and guarantees spawn + exit remain in bounds', () => {
  const lvl = createEmptyLevel('Resize Test', 4, 30, 12);
  const shrunk = resizeLevel(lvl, 22, 10);
  assert.equal(shrunk.cols, 22);
  assert.equal(shrunk.rows, 10);
  assert.equal(shrunk.tiles[0][0], TileType.SOLID);
  assert.equal(shrunk.tiles[9][21], TileType.SOLID);
  const errors = validateLevel(shrunk).filter((i) => i.severity === 'error');
  assert.equal(errors.length, 0);
});

test('BFS wiring propagation respects switches, parasites, and capacitor charge threshold', () => {
  const cols = 10;
  const rows = 3;
  const tiles = Array.from({ length: rows }, () => Array(cols).fill(TileType.AIR));
  const wires = Array.from({ length: rows }, () => Array(cols).fill(WireType.NONE));

  // Row 1: SOURCE(1) -> SWITCH(2) -> CONDUIT(3,4,5) -> CAPACITOR(6) -> CONDUIT(7) -> E_GATE(8)
  wires[1][1] = WireType.SOURCE;
  wires[1][2] = WireType.SWITCH;
  wires[1][3] = WireType.CONDUIT;
  wires[1][4] = WireType.CONDUIT;
  wires[1][5] = WireType.CONDUIT;
  wires[1][6] = WireType.CAPACITOR;
  wires[1][7] = WireType.CONDUIT;
  tiles[1][8] = TileType.E_GATE;
  wires[1][8] = WireType.GATE_NODE;

  const switchIdx = 1 * cols + 2;
  const capIdx = 1 * cols + 6;
  const gateIdx = 1 * cols + 8;

  // 1. Switch OFF -> gate unpowered
  let res = computeWiringPower({
    cols,
    rows,
    tiles,
    wires,
    activeSwitches: new Set(),
    activePlates: [],
    aliveParasites: [],
    capacitorCharges: new Map([[capIdx, 1]]),
  });
  assert.equal(res.powered[gateIdx], 0);

  // 2. Switch ON, Parasite alive at (4,1) -> blocked before capacitor & gate
  res = computeWiringPower({
    cols,
    rows,
    tiles,
    wires,
    activeSwitches: new Set([switchIdx]),
    activePlates: [],
    aliveParasites: [{ col: 4, row: 1 }],
    capacitorCharges: new Map([[capIdx, 1]]),
  });
  assert.equal(res.powered[capIdx], 0);
  assert.equal(res.powered[gateIdx], 0);

  // 3. Switch ON, Parasite cleared, Capacitor uncharged -> capacitor is fed, gate still unpowered
  res = computeWiringPower({
    cols,
    rows,
    tiles,
    wires,
    activeSwitches: new Set([switchIdx]),
    activePlates: [],
    aliveParasites: [],
    capacitorCharges: new Map([[capIdx, 0]]),
  });
  assert.equal(res.powered[capIdx], 1);
  assert.ok(res.fedCapacitors.includes(capIdx));
  assert.equal(res.powered[gateIdx], 0);

  // 4. Switch ON, Parasite cleared, Capacitor charged >= 0.15 -> gate energized!
  res = computeWiringPower({
    cols,
    rows,
    tiles,
    wires,
    activeSwitches: new Set([switchIdx]),
    activePlates: [],
    aliveParasites: [],
    capacitorCharges: new Map([[capIdx, 0.5]]),
  });
  assert.equal(res.powered[gateIdx], 1);
});

test('editor brush, rect fill, flood fill, eyedropper, and undo/redo work deterministically', () => {
  const base = createEmptyLevel('Editor Test', 4, 24, 12);
  let hist = createHistory(base);

  const solidItem = PALETTE_ITEMS.find((p) => p.id === 'tile_solid')!;
  const bounceItem = PALETTE_ITEMS.find((p) => p.id === 'tile_bounce')!;
  const spawnItem = PALETTE_ITEMS.find((p) => p.id === 'ent_spawn')!;

  // Brush bounce at (5,5)
  hist = pushHistory(hist, applyBrushAt(hist.present, 5, 5, bounceItem));
  assert.equal(hist.present.tiles[5][5], TileType.BOUNCE);
  assert.equal(pickPaletteIdAt(hist.present, 5, 5, PALETTE_ITEMS), 'tile_bounce');

  // Rect fill solids at (8..10, 4..5)
  hist = pushHistory(hist, applyRectFill(hist.present, 8, 4, 10, 5, solidItem));
  assert.equal(hist.present.tiles[4][8], TileType.SOLID);
  assert.equal(hist.present.tiles[5][10], TileType.SOLID);

  // Placing a second Spawn moves the unique spawn instead of duplicating
  hist = pushHistory(hist, applyBrushAt(hist.present, 6, 8, spawnItem));
  const spawns = hist.present.entities.filter((e) => e.kind === 'spawn');
  assert.equal(spawns.length, 1);
  assert.equal(spawns[0].col, 6);

  // Undo restores previous spawn & removes rect
  hist = undoHistory(hist);
  assert.equal(hist.present.entities.find((e) => e.kind === 'spawn')?.col, 2);

  // Redo brings spawn back to col 6
  hist = redoHistory(hist);
  assert.equal(hist.present.entities.find((e) => e.kind === 'spawn')?.col, 6);

  // Erase clears tile
  const erased = eraseCellAt(hist.present, 5, 5);
  assert.equal(erased.tiles[5][5], TileType.AIR);

  // Flood fill enclosed region
  const walled = applyRectFill(createEmptyLevel('Fill', 0, 20, 10), 4, 3, 8, 7, solidItem);
  const hollowed = applyRectFill(walled, 5, 4, 7, 6, PALETTE_ITEMS.find((p) => p.id === 'tile_antigrav')!);
  const flooded = applyFloodFill(hollowed, 5, 4, bounceItem);
  assert.equal(flooded.tiles[5][6], TileType.BOUNCE);
  assert.equal(flooded.tiles[2][2], TileType.AIR);
});

test('simulation survives idle start, flips gravity, dashes, freezes water, and smartRespawn restores crates', () => {
  const sim = new GameSimulation(CAMPAIGN_LEVELS[0]); // Sector 04 Orbital Dock

  // Survives 2 seconds without input
  for (let i = 0; i < 120; i++) {
    sim.step(1 / 60, idleInput);
  }
  assert.equal(sim.outcome, 'none');
  assert.equal(sim.player.hp, 5);

  // Gravity flip inverts gravDir
  assert.equal(sim.player.gravDir, 1);
  sim.triggerFlip();
  assert.equal(sim.player.gravDir, -1);

  // Dash moves player rapidly right
  const startX = sim.player.x;
  sim.triggerDash({ left: false, right: true, up: false, down: false, jumpHeld: false });
  for (let i = 0; i < 10; i++) {
    sim.step(1 / 60, idleInput);
  }
  assert.ok(sim.player.x > startX + 60, 'Dash should advance player horizontally');

  // Smart respawn restores undocked float crate back to starting coordinates
  assert.ok(sim.crates.length > 0);
  const crate = sim.crates[0];
  crate.x += 120;
  sim.smartRespawn();
  assert.equal(crate.x, crate.startX);

  // Freeze ability freezes water on Sector 02
  const cryoSim = new GameSimulation(CAMPAIGN_LEVELS[2]); // Sector 02 Cryo Cascade
  assert.equal(cryoSim.isWaterFrozen(), false);
  cryoSim.triggerFreeze();
  assert.equal(cryoSim.isWaterFrozen(), true);
});

test('Shield SH-05 blocks front Dash with bounce and shatters on rear Dash into cyan core', () => {
  const lvl = createEmptyLevel('Shield Combat Arena', 4, 24, 12);
  // Solid floor across row 10
  for (let c = 1; c < 23; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.entities.push({ id: 'sh_1', kind: 'shield', col: 10, row: 9 });

  const sim = new GameSimulation(lvl);
  const sh = sim.enemies.find((e) => e.kind === 'shield')!;
  assert.ok(sh);
  sh.facing = -1; // Shield facing LEFT
  sh.aegisPower = 1;

  // 1. Player dashes into FRONT of shield (from left, facing right) -> BLOCKED!
  sim.player.x = sh.x - 24;
  sim.player.y = sh.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashDirY = 0;
  sim.step(1 / 60, idleInput);

  assert.equal(sh.alive, true, 'Front Dash must be blocked by SH-05 Aegis');
  assert.ok(sh.blockFlash > 0, 'Aegis blockFlash should trigger on front block');
  assert.equal(sim.player.dashTimer, 0, 'Front block cancels player dash');
  assert.ok(sim.player.vx < 0, 'Player should bounce backward from front Aegis');

  // 2. Player flanks BEHIND shield (from right, dashing left into mint-cyan rear core) -> GUARD BREAK KO!
  sim.hitstop = 0;
  sim.player.x = sh.x + 24;
  sim.player.y = sh.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = -1;
  sim.player.dashDirY = 0;
  sim.step(1 / 60, idleInput);

  assert.equal(sh.alive, false, 'Rear Dash into mint-cyan core must destroy SH-05');
  assert.ok(sim.score >= 400, 'Guard break KO awards +400 score');
});

test('Turret T-03 takes 2 Dashes (Damaged 1-HP state) and Jumper J-04 charges and leaps parabolically', () => {
  const lvl = createEmptyLevel('Turret & Jumper Test', 0, 24, 12);
  for (let c = 1; c < 23; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.entities.push(
    { id: 't_1', kind: 'turret', col: 8, row: 1 },
    { id: 'j_1', kind: 'jumper', col: 15, row: 9 }
  );

  const sim = new GameSimulation(lvl);
  const turret = sim.enemies.find((e) => e.kind === 'turret')!;
  const jumper = sim.enemies.find((e) => e.kind === 'jumper')!;
  assert.equal(turret.hp, 2);

  // First Dash drops T-03 to 1 HP (damaged state, still alive)
  sim.player.x = turret.x - 16;
  sim.player.y = turret.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashDirY = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(turret.alive, true);
  assert.equal(turret.hp, 1);

  // After invuln expires, second Dash destroys T-03
  turret.invulnTimer = 0;
  sim.hitstop = 0;
  sim.player.x = turret.x - 16;
  sim.player.y = turret.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashDirY = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(turret.alive, false);

  // Move player within Jumper range & step 1.8s -> Jumper charges & leaps into the air!
  sim.hitstop = 0;
  sim.player.x = jumper.x - 200;
  sim.player.y = jumper.y;
  let sawCharge = false;
  let sawAir = false;
  for (let i = 0; i < 120; i++) {
    sim.step(1 / 60, idleInput);
    if (jumper.state === 'charge') sawCharge = true;
    if (jumper.state === 'air') sawAir = true;
  }
  assert.equal(sawCharge, true, 'Jumper J-04 should enter charge state');
  assert.equal(sawAir, true, 'Jumper J-04 should launch into parabolic air arc');
});

test('Level Editor places Jumper J-04 & Shield SH-05 and preserves all 7 enemies across JSON round-trip', () => {
  let lvl = createEmptyLevel('All 7 Enemies Sector', 4, 26, 12);
  const jumperItem = PALETTE_ITEMS.find((p) => p.id === 'ent_jumper')!;
  const shieldItem = PALETTE_ITEMS.find((p) => p.id === 'ent_shield')!;
  assert.ok(jumperItem && shieldItem);

  lvl = applyBrushAt(lvl, 8, 9, jumperItem);
  lvl = applyBrushAt(lvl, 12, 9, shieldItem);
  assert.equal(pickPaletteIdAt(lvl, 8, 9, PALETTE_ITEMS), 'ent_jumper');
  assert.equal(pickPaletteIdAt(lvl, 12, 9, PALETTE_ITEMS), 'ent_shield');

  const parsed = parseLevelJson(serializeLevelJson(lvl));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.ok(parsed.level.entities.some((e) => e.kind === 'jumper'));
    assert.ok(parsed.level.entities.some((e) => e.kind === 'shield'));
  }
});

test('Wire Parasite blocks BFS conduction in all 4 directions (right-to-left & vertical)', () => {
  const cols = 7;
  const rows = 5;
  const tiles = Array.from({ length: rows }, () => Array(cols).fill(TileType.AIR));
  const wires = Array.from({ length: rows }, () => Array(cols).fill(WireType.NONE));

  // Right-to-left circuit on row 1: SOURCE(5,1) -> CONDUIT(4,1) -> CONDUIT(3,1) -> CONDUIT(2,1) -> GATE(1,1)
  wires[1][5] = WireType.SOURCE;
  wires[1][4] = WireType.CONDUIT;
  wires[1][3] = WireType.CONDUIT;
  wires[1][2] = WireType.CONDUIT;
  tiles[1][1] = TileType.E_GATE;
  wires[1][1] = WireType.GATE_NODE;

  // Vertical branch down from (5,1): CONDUIT(5,2) -> GATE(5,3)
  wires[2][5] = WireType.CONDUIT;
  tiles[3][5] = TileType.E_GATE;
  wires[3][5] = WireType.GATE_NODE;

  const leftGateIdx = 1 * cols + 1;
  const botGateIdx = 3 * cols + 5;

  // Parasites at (3,1) and (5,2) must block BOTH the leftward branch and downward branch
  let res = computeWiringPower({
    cols,
    rows,
    tiles,
    wires,
    activeSwitches: new Set(),
    activePlates: [],
    aliveParasites: [
      { col: 3, row: 1 },
      { col: 5, row: 2 },
    ],
    capacitorCharges: new Map(),
  });
  assert.equal(res.powered[leftGateIdx], 0, 'Parasite must block right-to-left wire flow');
  assert.equal(res.powered[botGateIdx], 0, 'Parasite must block vertical wire flow');

  // Clearing parasites restores both branches
  res = computeWiringPower({
    cols,
    rows,
    tiles,
    wires,
    activeSwitches: new Set(),
    activePlates: [],
    aliveParasites: [],
    capacitorCharges: new Map(),
  });
  assert.equal(res.powered[leftGateIdx], 1);
  assert.equal(res.powered[botGateIdx], 1);
});

test('Sub-stepped collision prevents high-speed Dash tunneling and breaks horizontal CRACK in Zero-G vertical Dash', () => {
  const lvl = createEmptyLevel('Dash Physics Test', 4, 24, 12);
  for (let c = 1; c < 23; c++) lvl.tiles[10][c] = TileType.SOLID;
  // Thin 1-tile solid wall at col 8
  for (let r = 1; r <= 9; r++) lvl.tiles[r][8] = TileType.SOLID;

  const sim = new GameSimulation(lvl);
  sim.player.x = 7.4 * 64;
  sim.player.y = 9.5 * 64;
  sim.player.dashTimer = 0.17;
  sim.player.dashDirX = 1;
  sim.player.dashDirY = 0;

  // Large dt (0.05s = 41px dash displacement) must NOT tunnel past col 8 solid wall
  for (let i = 0; i < 6; i++) {
    sim.step(0.05, idleInput);
  }
  assert.ok(sim.player.x < 8 * 64, `Player tunneled through solid wall! x=${sim.player.x}`);

  // Zero-G vertical Dash breaks horizontal CRACK floor
  const zgLvl = createEmptyLevel('Vertical Crack Test', 4, 20, 12);
  for (let r = 2; r <= 9; r++) {
    for (let c = 4; c <= 10; c++) zgLvl.tiles[r][c] = TileType.ANTIGRAV;
  }
  zgLvl.tiles[6][6] = TileType.CRACK;
  zgLvl.tiles[6][7] = TileType.CRACK;

  const zgSim = new GameSimulation(zgLvl);
  zgSim.player.x = 6.5 * 64;
  zgSim.player.y = 5.2 * 64;
  zgSim.player.inZeroG = true;
  zgSim.player.dashTimer = 0.17;
  zgSim.player.dashDirX = 0;
  zgSim.player.dashDirY = 1;
  for (let i = 0; i < 6; i++) {
    zgSim.step(1 / 60, idleInput);
  }
  assert.equal(zgSim.tiles[6][6], TileType.ANTIGRAV, 'Vertical Zero-G Dash must shatter touched CRACK tile');
  assert.equal(zgSim.tiles[6][7], TileType.CRACK, 'Adjacent untouched CRACK tile must NOT shatter automatically');
});

test('One-Way platform blocks Down drop-through whereas suspension Bridge Deck drops through cleanly', () => {
  const lvl = createEmptyLevel('OneWay vs Bridge Drop Test', 0, 24, 12);
  for (let c = 1; c < 23; c++) lvl.tiles[10][c] = TileType.SOLID;
  for (let c = 4; c <= 8; c++) lvl.tiles[7][c] = TileType.ONEWAY;
  for (let c = 13; c <= 17; c++) lvl.tiles[7][c] = TileType.BRIDGE_DECK;

  const sim = new GameSimulation(lvl);
  sim.player.x = 6.5 * 64;
  sim.player.y = 6.5 * 64;
  sim.player.vy = 0;

  // 1. Land on ONEWAY platform at row 7 (top = 448)
  for (let i = 0; i < 30; i++) {
    sim.step(1 / 60, idleInput);
  }
  assert.equal(sim.player.grounded, true, 'Player should land on ONEWAY platform');
  assert.ok(Math.abs(sim.player.y + sim.player.h * 0.5 - 7 * 64) < 1.5);

  // Hold Down -> must stay solidly on ONEWAY (never drop through!)
  for (let i = 0; i < 35; i++) {
    sim.step(1 / 60, { ...idleInput, down: true });
  }
  assert.equal(sim.player.grounded, true, 'Holding Down must NOT drop through ONEWAY');
  assert.ok(sim.player.y + sim.player.h * 0.5 <= 7 * 64 + 1.5, `ONEWAY held firm, y=${sim.player.y}`);

  // 2. Stand on BRIDGE_DECK at row 7, col 15 -> holding Down drops cleanly through to row 10!
  sim.player.x = 15.5 * 64;
  sim.player.y = 7 * 64 - sim.player.h * 0.5;
  sim.player.vy = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.grounded, true, 'Player should stand on BRIDGE_DECK');

  for (let i = 0; i < 35; i++) {
    sim.step(1 / 60, { ...idleInput, down: true });
  }
  assert.ok(sim.player.y > 7.5 * 64, `Player should drop through BRIDGE_DECK when holding Down, y=${sim.player.y}`);
});

test('Player can stand on Crate and Conveyor belt never clips player or crate into solid walls', () => {
  const lvl = createEmptyLevel('Crate & Conveyor Test', 0, 20, 12);
  for (let c = 1; c < 19; c++) lvl.tiles[10][c] = TileType.SOLID;
  // Conveyor pushing right directly into solid wall at col 14
  for (let c = 8; c <= 13; c++) lvl.tiles[10][c] = TileType.CONVEY_R;
  lvl.tiles[9][14] = TileType.SOLID;
  lvl.tiles[8][14] = TileType.SOLID;
  lvl.entities.push({ id: 'cr_1', kind: 'crate', col: 5, row: 9 });

  const sim = new GameSimulation(lvl);
  const crate = sim.crates[0];
  // Settle crate onto floor
  for (let i = 0; i < 30; i++) sim.step(1 / 60, idleInput);

  // Drop player directly onto top of crate
  sim.player.x = crate.x;
  sim.player.y = crate.y - (crate.h + sim.player.h) * 0.5 - 12;
  sim.player.vy = 0;
  for (let i = 0; i < 20; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.player.grounded, true, 'Player standing on Crate must be grounded so they can jump');

  // Place player on right-pushing conveyor next to solid wall at col 14 -> must clamp at col 14 wall
  sim.player.x = 13.4 * 64;
  sim.player.y = 9.5 * 64;
  for (let i = 0; i < 60; i++) sim.step(1 / 60, idleInput);
  assert.ok(
    sim.player.x + sim.player.w * 0.5 <= 14 * 64 + 0.5,
    `Conveyor pushed player inside wall! right edge=${sim.player.x + sim.player.w * 0.5}`
  );
});

test('Inverted-gravity moving platform riding and exact Spike/Laser AABB hurtboxes work accurately', () => {
  const lvl = createEmptyLevel('Platform & Hazard AABB Test', 4, 24, 12);
  for (let c = 1; c < 23; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.tiles[9][12] = TileType.SPIKE;
  lvl.tiles[9][16] = TileType.LASER_GATE;
  lvl.entities.push({ id: 'mp_1', kind: 'plat_h', col: 6, row: 6 });

  const sim = new GameSimulation(lvl);
  const mp = sim.platforms[0];

  // 1. Cling to underside of moving platform in inverted gravity
  sim.player.gravDir = -1;
  sim.player.x = mp.x;
  sim.player.y = mp.y + mp.h * 0.5 + sim.player.h * 0.5 + 4;
  sim.player.vy = -80;
  for (let i = 0; i < 15; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.player.grounded, true, 'Player should cling to moving platform underside in inverted gravity');

  // 2. Hovering in upper empty air of SPIKE tile (row 9: y=576..640, spike blades start at y=600) must NOT hurt player
  sim.player.gravDir = 1;
  sim.player.inZeroG = true;
  sim.tiles[9][12] = TileType.SPIKE;
  sim.player.hp = 5;
  sim.player.x = 12.5 * 64;
  sim.player.y = 9 * 64 + 4; // py1 = 597 < 600 (above spike tips!)
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.hp, 5, 'Empty air above spike blades should NOT kill player');

  // 3. Touching actual spike blades (y = 610 -> py1 = 627 > 600) MUST damage player
  sim.player.x = 12.5 * 64;
  sim.player.y = 9 * 64 + 34;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.hp, 4, 'Touching actual spike blades must damage player');
});

test('Sector 01 crate drops cleanly from conveyor and can be pushed to Pressure Plate without softlock', () => {
  const sector01 = CAMPAIGN_LEVELS.find((l) => l.id === 'builtin_sector_01')!;
  assert.ok(sector01);
  const sim = new GameSimulation(sector01);

  // Let conveyor carry crate onto solid floor (col 8, row 9)
  for (let i = 0; i < 120; i++) {
    sim.step(1 / 60, idleInput);
  }
  const crate = sim.crates[0];
  assert.ok(crate.y < 10 * 64, 'Crate must land on solid row 9 floor, never fall into spikes');

  // Position player directly behind crate and walk right to push it onto Pressure Plate at col 14
  sim.player.x = crate.x - 44;
  sim.player.y = crate.y;
  for (let i = 0; i < 240; i++) {
    sim.step(1 / 60, { ...idleInput, right: true });
    if (sim.plates[0].latchedByCrate) break;
  }
  assert.equal(sim.plates[0].latchedByCrate, true, 'Sector 01 crate should dock cleanly onto Pressure Plate');
  assert.equal(sim.laserActive, false, 'Docking crate on Sector 01 plate should disable Laser Gate');
});

test('Conductive Electric Tubes enforce directional port matching and rotate in-game via [C]', () => {
  const lvl = createEmptyLevel('Electric Tube Circuit', 4, 16, 10);
  const rots = ensureRotationsGrid(lvl);
  lvl.rotations = rots;

  // Horizontal circuit on row 5: SOURCE(3,5) -> TUBE_STRAIGHT(4,5) -> TUBE_ELBOW(5,5) -> E_GATE(5,6)
  lvl.wires[5][3] = WireType.SOURCE;
  lvl.wires[5][4] = WireType.TUBE_STRAIGHT;
  rots[5][4] = 1; // Vertical (U+D) — MISALIGNED with left source!
  lvl.wires[5][5] = WireType.TUBE_ELBOW;
  rots[5][5] = 2; // D+L — aligned with left (4,5) and down (5,6)
  lvl.tiles[6][5] = TileType.E_GATE;
  lvl.wires[6][5] = WireType.GATE_NODE;

  const gateIdx = 6 * lvl.cols + 5;

  // 1. Misaligned straight tube blocks conduction
  let res = computeWiringPower({
    cols: lvl.cols,
    rows: lvl.rows,
    tiles: lvl.tiles,
    wires: lvl.wires,
    rotations: rots,
    activeSwitches: new Set(),
    activePlates: [],
    aliveParasites: [],
    capacitorCharges: new Map(),
  });
  assert.equal(res.powered[gateIdx], 0, 'Misaligned vertical straight tube must block horizontal current');

  // 2. In-game simulation: stand near (4,5) and press [C] to rotate tube 90° -> horizontal (L+R)
  const sim = new GameSimulation(lvl);
  sim.player.inZeroG = true;
  sim.player.x = 4.5 * 64;
  sim.player.y = 5.5 * 64;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.powered[gateIdx], 0);

  sim.triggerInteract();
  sim.step(1 / 60, idleInput);

  assert.equal(sim.rotations[5][4] & 1, 0, 'Interacting [C] rotates straight tube into horizontal orientation');
  assert.equal(sim.powered[gateIdx], 1, 'Aligned straight + elbow electric tubes must energize E_GATE');
});

test('4-way rotated SPIKE, BOUNCE, LASER_GATE, and Turret physics match orientation', () => {
  const lvl = createEmptyLevel('Rotation Physics Arena', 4, 24, 12);
  const rots = ensureRotationsGrid(lvl);
  lvl.rotations = rots;
  for (let c = 1; c < 23; c++) lvl.tiles[10][c] = TileType.SOLID;

  // Ceiling-mounted SPIKE (rot=2) at (6, 4)
  lvl.tiles[4][6] = TileType.SPIKE;
  rots[4][6] = 2;

  // Right-facing BOUNCE pad (rot=1) at (10, 8)
  lvl.tiles[8][10] = TileType.BOUNCE;
  rots[8][10] = 1;

  // Horizontal LASER_GATE (rot=1) at (16, 6)
  lvl.tiles[6][16] = TileType.LASER_GATE;
  rots[6][16] = 1;

  // Wall-mounted Turret (rot=1) at (19, 5)
  lvl.entities.push({ id: 't_rot', kind: 'turret', col: 19, row: 5, rotation: 1 });

  const sim = new GameSimulation(lvl);

  // 1. Ceiling SPIKE (rot=2): safe below blade tips (ty+40), deadly when touching upper blades
  sim.player.inZeroG = true;
  sim.player.hp = 5;
  sim.player.x = 6.5 * 64;
  sim.player.y = 4 * 64 + 60; // py0 = ty + 43 > ty + 40 (below ceiling spike tips!)
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.hp, 5, 'Lower empty space beneath ceiling spike must be safe');

  sim.player.x = 6.5 * 64;
  sim.player.y = 4 * 64 + 14; // upper blades -> hit!
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.hp, 4, 'Ceiling spike blades at top of tile must damage player');

  // 2. Horizontal LASER_GATE (rot=1): hurts across horizontal center band y = 6*64 + 32
  sim.hitstop = 0;
  sim.player.invuln = 0;
  sim.player.hp = 5;
  sim.player.x = 16.5 * 64;
  sim.player.y = 6 * 64 + 32;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.hp, 4, 'Horizontal laser gate beam must damage player');

  // 3. Right-facing BOUNCE pad (rot=1) launches player rightward when bumped from right
  sim.hitstop = 0;
  sim.player.inZeroG = false;
  sim.player.invuln = 0;
  sim.player.x = 11 * 64 + 20;
  sim.player.y = 8.5 * 64;
  sim.player.vx = -200;
  sim.player.vy = 0;
  for (let i = 0; i < 6; i++) {
    sim.step(1 / 60, { ...idleInput, left: true });
    if (sim.player.vx > 400) break;
  }
  assert.ok(sim.player.vx > 400, `Right-facing bounce pad should launch player rightward, vx=${sim.player.vx}`);

  // 4. Wall-mounted Turret preserves rotation=1
  const turret = sim.enemies.find((e) => e.id === 't_rot')!;
  assert.equal(turret.rotation, 1);
});

test('Slow Time [Q], Magnet Beam [X/V], and Air Boost Double Jump work deterministically', () => {
  const lvl = createEmptyLevel('Abilities Showcase', 4, 26, 12);
  lvl.abilities = {
    gravityFlip: true,
    dash: true,
    freeze: true,
    slowTime: true,
    magnet: true,
    doubleJump: true,
  };
  for (let c = 1; c < 25; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.entities.push(
    { id: 'c_mag', kind: 'crate', col: 10, row: 9 },
    { id: 'en_slow', kind: 'sentinel', col: 18, row: 9 }
  );

  // Measure normal sentinel displacement over 20 frames
  const normalSim = new GameSimulation(lvl);
  const normEnemy = normalSim.enemies[0];
  const normStartX = normEnemy.x;
  for (let i = 0; i < 20; i++) normalSim.step(1 / 60, idleInput);
  const normalDisp = Math.abs(normEnemy.x - normStartX);

  // Measure Slow Time sentinel displacement over 20 frames
  const slowSim = new GameSimulation(lvl);
  slowSim.triggerSlowTime();
  assert.ok(slowSim.player.slowTimer > 4.0, 'Slow Time should activate chrono timer');
  const slowEnemy = slowSim.enemies[0];
  const slowStartX = slowEnemy.x;
  for (let i = 0; i < 20; i++) slowSim.step(1 / 60, idleInput);
  const slowDisp = Math.abs(slowEnemy.x - slowStartX);
  assert.ok(slowDisp < normalDisp * 0.5, `Slow Time must slow enemies: slow=${slowDisp}, normal=${normalDisp}`);

  // Air-Thruster Double Jump works mid-air once and resets on landing
  slowSim.player.x = 4 * 64;
  slowSim.player.y = 9.5 * 64;
  for (let i = 0; i < 10; i++) slowSim.step(1 / 60, idleInput);
  assert.equal(slowSim.player.grounded, true);
  assert.equal(slowSim.player.airJumpsLeft, 1);

  slowSim.triggerJump(); // Ground jump
  for (let i = 0; i < 10; i++) slowSim.step(1 / 60, { ...idleInput, jumpHeld: true });
  assert.equal(slowSim.player.grounded, false);
  slowSim.triggerJump(); // Mid-air double jump!
  slowSim.step(1 / 60, { ...idleInput, jumpHeld: true });
  assert.equal(slowSim.player.airJumpsLeft, 0, 'Mid-air jump should consume 1 Air Boost charge');
  assert.ok(slowSim.player.vy < -400, 'Mid-air double jump should apply upward impulse');

  // Magnet Attract [X] pulls crate closer; Repel [V] pushes crate away & deflects projectile
  const crate = slowSim.crates[0];
  slowSim.player.x = crate.x - 180;
  slowSim.player.y = crate.y;
  const startDist = Math.abs(crate.x - slowSim.player.x);
  for (let i = 0; i < 20; i++) {
    slowSim.step(1 / 60, { ...idleInput, magnetAttract: true });
  }
  const afterAttractDist = Math.abs(crate.x - slowSim.player.x);
  assert.ok(afterAttractDist < startDist - 10, `Magnet Attract should pull crate closer: ${startDist} -> ${afterAttractDist}`);

  for (let i = 0; i < 25; i++) {
    slowSim.step(1 / 60, { ...idleInput, magnetRepel: true });
  }
  const afterRepelDist = Math.abs(crate.x - slowSim.player.x);
  assert.ok(afterRepelDist > afterAttractDist + 10, `Magnet Repel should push crate away: ${afterAttractDist} -> ${afterRepelDist}`);
});

test('Editor rotateCellAt rotates tiles, electric tubes, entities and persists through v2 JSON round-trip', () => {
  let lvl = createEmptyLevel('Rotation Editor Roundtrip', 4, 24, 12);
  const elbowItem = PALETTE_ITEMS.find((p) => p.id === 'wire_tube_elbow')!;
  const bounceItem = PALETTE_ITEMS.find((p) => p.id === 'tile_bounce')!;
  const turretItem = PALETTE_ITEMS.find((p) => p.id === 'ent_turret')!;
  const conveyLItem = PALETTE_ITEMS.find((p) => p.id === 'tile_convey_l')!;

  lvl = applyBrushAt(lvl, 6, 6, elbowItem, 1);
  lvl = applyBrushAt(lvl, 8, 8, bounceItem, 2);
  lvl = applyBrushAt(lvl, 12, 4, turretItem, 3);
  lvl = applyBrushAt(lvl, 14, 9, conveyLItem, 0);

  assert.equal(lvl.rotations?.[6][6], 1);
  assert.equal(lvl.rotations?.[8][8], 2);
  assert.equal(lvl.entities.find((e) => e.kind === 'turret')?.rotation, 3);

  // Rotate in place with Rotate tool
  const r1 = rotateCellAt(lvl, 6, 6);
  assert.equal(r1.rotated, true);
  assert.equal(r1.level.rotations?.[6][6], 2);

  const r2 = rotateCellAt(r1.level, 12, 4);
  assert.equal(r2.rotated, true);
  assert.equal(r2.level.entities.find((e) => e.kind === 'turret')?.rotation, 0);

  // Conveyor L flips to Conveyor R on rotate
  const r3 = rotateCellAt(r2.level, 14, 9);
  assert.equal(r3.rotated, true);
  assert.equal(r3.level.tiles[9][14], TileType.CONVEY_R);

  // v2 JSON serialization round-trip preserves rotations & entity rotation & abilities
  r3.level.abilities.slowTime = true;
  r3.level.abilities.magnet = true;
  r3.level.abilities.doubleJump = true;
  const parsed = parseLevelJson(serializeLevelJson(r3.level));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.level.rotations?.[6][6], 2);
    assert.equal(parsed.level.rotations?.[8][8], 2);
    assert.equal(parsed.level.entities.find((e) => e.kind === 'turret')?.rotation, 0);
    assert.equal(parsed.level.abilities.slowTime, true);
    assert.equal(parsed.level.abilities.magnet, true);
    assert.equal(parsed.level.abilities.doubleJump, true);
  }
});

test('Magnetic Conduit Carry & Snap [G]/[C] and Mouse Drag-and-Drop relocate Electric Tubes and energize circuits', () => {
  const sector05 = CAMPAIGN_LEVELS.find((l) => l.id === 'builtin_sector_05')!;
  assert.ok(sector05, 'Sector 05 Sovereign Core must exist in CAMPAIGN_LEVELS');

  const sim = new GameSimulation(sector05);
  const bridgeIdx = 10 * sim.level.cols + 11;

  // Before moving spare tube from (5,9) into gap (8,9), Energy Bridge at (11,10) is unpowered
  sim.step(1 / 60, idleInput);
  assert.equal(sim.powered[bridgeIdx], 0, 'Energy Bridge must start unpowered before tube relocation');
  assert.equal(sim.wires[9][5], WireType.TUBE_STRAIGHT);

  // 1. Walk next to spare tube at (5,9) and press [G] -> magnetically detaches into cradle
  sim.player.x = 5.5 * 64;
  sim.player.y = 9.5 * 64;
  sim.step(1 / 60, idleInput);
  const grabbed = sim.triggerGrabOrPlaceTube();
  assert.equal(grabbed, true, '[G] near tube must pick it up');
  assert.ok(sim.player.carriedTube !== null);
  assert.equal(sim.wires[9][5], WireType.NONE, 'Original cell becomes empty while tube is carried');

  // 2. Press [C] while carrying -> rotates carried tube 90 degrees live
  const rotBefore = sim.player.carriedTube!.rotation;
  sim.triggerInteract();
  assert.equal(sim.player.carriedTube!.rotation, (rotBefore + 1) % 4);
  // Rotate back to horizontal (rot 0 or 2) so it bridges (7,9) <-> (9,9)
  if (sim.player.carriedTube!.rotation % 2 !== 0) sim.triggerInteract();

  // 3. Move next to socket gap (8,9) facing right -> smart magnetic snap-ghost locks onto (8,9)
  sim.player.x = 7.4 * 64;
  sim.player.y = 9.5 * 64;
  sim.player.facing = 1;
  sim.step(1 / 60, idleInput);
  assert.ok(sim.player.tubeGhost !== null && sim.player.tubeGhost.valid);
  assert.equal(sim.player.tubeGhost!.col, 8, 'Smart socket assist should snap ghost onto gap (8,9)');
  assert.equal(sim.player.tubeGhost!.row, 9);
  assert.equal(sim.player.tubeGhost!.wouldEnergize, true, 'Ghost preview should detect circuit completion');

  // 4. Press [G] -> snaps tube into (8,9) and immediately energizes Energy Bridge!
  const placed = sim.triggerGrabOrPlaceTube();
  assert.equal(placed, true);
  assert.equal(sim.player.carriedTube, null);
  assert.equal(sim.wires[9][8], WireType.TUBE_STRAIGHT);
  sim.step(1 / 60, idleInput);
  assert.equal(sim.powered[bridgeIdx], 1, 'Placing tube into gap (8,9) must energize Energy Bridge');

  // 5. Direct Mouse Drag-and-Drop picks up (8,9) and drops it into empty cell (5,9), then Smart Respawn returns carried tube safely
  const dragStarted = sim.startMouseTubeDrag(8, 9);
  assert.equal(dragStarted, true, 'Mouse drag should pick up reachable tube at (8,9)');
  assert.equal(sim.wires[9][8], WireType.NONE);
  sim.updateMouseTubeDrag(5, 9);
  assert.equal(sim.player.tubeGhost?.col, 5);
  const dropped = sim.endMouseTubeDrag(5, 9);
  assert.equal(dropped, true, 'Dropping on valid reachable cell (5,9) snaps tube in place');
  assert.equal(sim.wires[9][5], WireType.TUBE_STRAIGHT);

  // Pick up again and trigger smartRespawn -> safely returns tube to its origin cell (5,9)
  sim.startMouseTubeDrag(5, 9);
  assert.equal(sim.wires[9][5], WireType.NONE);
  sim.smartRespawn();
  assert.equal(sim.player.carriedTube, null);
  assert.equal(sim.wires[9][5], WireType.TUBE_STRAIGHT, 'Smart respawn must restore carried tube to origin');
});

test('Alarm A-10, Magnet M-11, and Manta H-12 execute distinct AI, armor/vulnerability windows, and KO mechanics', () => {
  const lvl = createEmptyLevel('New Faction Units Arena', 4, 28, 12);
  for (let c = 1; c < 27; c++) lvl.tiles[10][c] = TileType.SOLID;
  // Water basin for Manta H-12 at cols 18..24, rows 8..9
  for (let c = 18; c <= 24; c++) {
    lvl.tiles[8][c] = TileType.WATER;
    lvl.tiles[9][c] = TileType.WATER;
  }
  lvl.entities.push(
    { id: 'al_1', kind: 'alarm', col: 6, row: 7 },
    { id: 'mg_1', kind: 'magnet', col: 13, row: 7 },
    { id: 'mn_1', kind: 'manta', col: 21, row: 8 }
  );

  const sim = new GameSimulation(lvl);
  const alarm = sim.enemies.find((e) => e.kind === 'alarm')!;
  const magnet = sim.enemies.find((e) => e.kind === 'magnet')!;
  const manta = sim.enemies.find((e) => e.kind === 'manta')!;
  assert.ok(alarm && magnet && manta);

  // 1. Alarm A-10: enters alarm state and emits acoustic waves; Dash silences it with critical bonus
  alarm.state = 'alarm';
  alarm.shellOpen = 1;
  alarm.waveTimer = 0.01;
  sim.player.x = alarm.x - 160;
  sim.player.y = alarm.y;
  sim.step(0.05, idleInput);
  assert.ok(sim.enemyWaves.length > 0, 'Alarm A-10 in alarm state should emit acoustic shockwaves');

  sim.player.x = alarm.x - 10;
  sim.player.y = alarm.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashDirY = 0;
  const scoreBeforeAlarm = sim.score;
  sim.step(1 / 60, idleInput);
  assert.equal(alarm.alive, false, 'Dash must destroy Alarm A-10');
  assert.ok(sim.score >= scoreBeforeAlarm + 450, 'Silencing active Alarm A-10 awards critical silence bonus');

  // 2. Magnet M-11: closed shell during attract deflects Dash (BLINDÉ); open cyan core during repulse allows KO!
  sim.hitstop = 0;
  magnet.state = 'attract';
  magnet.shellOpen = 0;
  sim.player.x = magnet.x - 16;
  sim.player.y = magnet.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashDirY = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(magnet.alive, true, 'Closed Magnet M-11 shell must deflect Dash');
  assert.equal(sim.player.dashTimer, 0, 'Deflecting off armored Magnet cancels player Dash');

  sim.hitstop = 0;
  magnet.state = 'repulse';
  magnet.shellOpen = 1;
  sim.player.x = magnet.x - 16;
  sim.player.y = magnet.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashDirY = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(magnet.alive, false, 'Open cyan core during Magnet repulse must be destroyed by Dash');

  // 3. Manta H-12: vulnerable during cooling window (skimming above water meniscus)
  sim.hitstop = 0;
  manta.state = 'cooling';
  manta.timer = 1.2;
  sim.player.x = manta.x - 16;
  sim.player.y = manta.waterSurfaceY - 18;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashDirY = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(manta.alive, false, 'Manta H-12 during cooling window must be destroyed by Dash');
});

test('Boss Sentinel Prime Ω-01 deflects closed armor, enters Phase 2 Overdrive at <= 3 HP, and unlocks exit on defeat', () => {
  const sector05 = CAMPAIGN_LEVELS.find((l) => l.id === 'builtin_sector_05')!;
  const sim = new GameSimulation(sector05);
  const boss = sim.enemies.find((e) => e.kind === 'boss')!;
  assert.ok(boss, 'Sector 05 must contain Sentinel Prime Ω-01 boss');
  assert.equal(boss.hp, 6);
  assert.equal(boss.overdrive, false);

  const hudStart = sim.getHudSnapshot();
  assert.ok(hudStart.boss !== null);
  assert.equal(hudStart.boss!.hp, 6);
  assert.equal(hudStart.boss!.maxHp, 6);

  // 1. Armored state deflects Dash without losing HP
  boss.state = 'active';
  boss.shellOpen = 0;
  sim.player.inZeroG = true;
  sim.player.x = boss.x - 24;
  sim.player.y = boss.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashDirY = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(boss.hp, 6, 'Armored Sentinel Prime pauldrons must deflect Dash');

  // 2. Strike exposed cyan Singularity Core 3 times -> enters Phase 2 Overdrive at 3 HP
  for (let hit = 0; hit < 3; hit++) {
    sim.hitstop = 0;
    boss.invulnTimer = 0;
    boss.state = 'overheat';
    boss.shellOpen = 1;
    sim.player.x = boss.x - 20;
    sim.player.y = boss.y;
    sim.player.dashTimer = 0.14;
    sim.player.dashDirX = 1;
    sim.player.dashDirY = 0;
    sim.step(1 / 60, idleInput);
  }
  assert.equal(boss.hp, 3, 'Three overheat core strikes should drop Sentinel Prime to 3 HP');
  assert.equal(boss.overdrive, true, 'Sentinel Prime must enter Phase 2 Overdrive at <= 3 HP');

  // 3. Final 3 core strikes defeat Sentinel Prime -> +2000 score bonus and energizes exit gate switches!
  const scoreBeforeKill = sim.score;
  for (let hit = 0; hit < 3; hit++) {
    sim.hitstop = 0;
    boss.invulnTimer = 0;
    boss.state = 'overheat';
    boss.shellOpen = 1;
    sim.player.x = boss.x - 20;
    sim.player.y = boss.y;
    sim.player.dashTimer = 0.14;
    sim.player.dashDirX = 1;
    sim.player.dashDirY = 0;
    sim.step(1 / 60, idleInput);
  }
  assert.equal(boss.alive, false, 'Sentinel Prime must be defeated at 0 HP');
  assert.ok(sim.score >= scoreBeforeKill + 2000, 'Defeating Sentinel Prime awards >= +2000 score');
  assert.equal(sim.getHudSnapshot().boss, null, 'Boss HUD bar clears once Sentinel Prime is defeated');
});

test('Level Editor places Alarm, Magnet, Manta, and unique Boss Sentinel Prime across JSON round-trip', () => {
  let lvl = createEmptyLevel('Boss & Faction Editor Test', 4, 28, 12);
  const alarmItem = PALETTE_ITEMS.find((p) => p.id === 'ent_alarm')!;
  const magnetItem = PALETTE_ITEMS.find((p) => p.id === 'ent_magnet')!;
  const mantaItem = PALETTE_ITEMS.find((p) => p.id === 'ent_manta')!;
  const bossItem = PALETTE_ITEMS.find((p) => p.id === 'ent_boss')!;
  assert.ok(alarmItem && magnetItem && mantaItem && bossItem);

  lvl = applyBrushAt(lvl, 6, 5, alarmItem);
  lvl = applyBrushAt(lvl, 10, 5, magnetItem);
  lvl = applyBrushAt(lvl, 14, 8, mantaItem);
  lvl = applyBrushAt(lvl, 18, 5, bossItem);
  // Placing a second boss moves the unique boss instead of duplicating
  lvl = applyBrushAt(lvl, 20, 5, bossItem);

  const bosses = lvl.entities.filter((e) => e.kind === 'boss');
  assert.equal(bosses.length, 1, 'Boss Sentinel Prime must be unique per level');
  assert.equal(bosses[0].col, 20);

  const parsed = parseLevelJson(serializeLevelJson(lvl));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.ok(parsed.level.entities.some((e) => e.kind === 'alarm'));
    assert.ok(parsed.level.entities.some((e) => e.kind === 'magnet'));
    assert.ok(parsed.level.entities.some((e) => e.kind === 'manta'));
    assert.ok(parsed.level.entities.some((e) => e.kind === 'boss'));
  }
});

test('Unit C-13 Cutter cycles patrol -> arm -> slash -> overheat, parries while armed, and KOs in cyan overheat', () => {
  const lvl = createEmptyLevel('Cutter C-13 Test', 4, 24, 12);
  for (let c = 1; c < 23; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.entities.push({ id: 'cut_1', kind: 'cutter', col: 12, row: 9, rotation: 0 });

  const sim = new GameSimulation(lvl);
  const cutter = sim.enemies.find((e) => e.kind === 'cutter')!;
  assert.ok(cutter);
  assert.equal(cutter.surface, 1);

  // 1. Armored deflection while active/patrolling
  sim.player.x = cutter.x - 10;
  sim.player.y = cutter.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.step(1 / 60, idleInput);
  assert.equal(cutter.alive, true, 'Cutter C-13 must deflect Dash when not overheating');

  // 2. Approach within range -> transitions patrol -> arm -> slash -> overheat
  sim.hitstop = 0;
  sim.player.dashTimer = 0;
  sim.player.invuln = 5;
  sim.player.x = cutter.x + 140;
  sim.player.y = cutter.y;
  cutter.timer = 0;
  const seenStates = new Set<string>([cutter.state]);
  for (let i = 0; i < 120; i++) {
    sim.step(1 / 60, idleInput);
    seenStates.add(cutter.state);
    if (seenStates.has('overheat')) break;
  }
  assert.ok(seenStates.has('arm'), 'Cutter should enter arm state');
  assert.ok(seenStates.has('slash'), 'Cutter should enter slash state');
  assert.ok(seenStates.has('overheat'), 'Cutter should enter cyan overheat state');

  // 3. Dash during cyan overheat -> KO!
  cutter.state = 'overheat';
  sim.player.x = cutter.x - 10;
  sim.player.y = cutter.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.step(1 / 60, idleInput);
  assert.equal(cutter.alive, false, 'Dashing C-13 Cutter during cyan overheat must KO it');
});

test('Unit L-14 Lens aligns 2 mirror-shards, fires 3-segment bounce laser, parries when closed, and KOs in cyan overheat', () => {
  const lvl = createEmptyLevel('Lens L-14 Test', 4, 24, 12);
  for (let c = 1; c < 23; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.entities.push({ id: 'lens_1', kind: 'lens', col: 12, row: 5 });

  const sim = new GameSimulation(lvl);
  const lens = sim.enemies.find((e) => e.kind === 'lens')!;
  assert.ok(lens);
  assert.equal(lens.mirrors.length, 2, 'Lens L-14 must spawn with 2 mirror-shards');

  // 1. Armored deflection while closed
  sim.player.inZeroG = true;
  sim.player.x = lens.x - 10;
  sim.player.y = lens.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.step(1 / 60, idleInput);
  assert.equal(lens.alive, true, 'Closed Lens L-14 must deflect Dash');

  // 2. Cycle active -> align -> fire (3 beam segments) -> overheat
  sim.hitstop = 0;
  sim.player.dashTimer = 0;
  sim.player.invuln = 5;
  sim.player.x = lens.x + 150;
  sim.player.y = lens.y + 40;
  lens.timer = 0;
  let maxSegments = 0;
  const seenStates = new Set<string>();
  for (let i = 0; i < 160; i++) {
    sim.step(1 / 60, idleInput);
    seenStates.add(lens.state);
    maxSegments = Math.max(maxSegments, lens.beamSegments.length);
    if (seenStates.has('overheat')) break;
  }
  assert.ok(seenStates.has('align'), 'Lens should enter align state');
  assert.ok(seenStates.has('fire'), 'Lens should enter fire state');
  assert.equal(maxSegments, 3, 'Lens fire beam must have 3 refracted segments across 2 mirror-shards');
  assert.ok(seenStates.has('overheat'), 'Lens should enter cyan overheat state');

  // 3. Dash during cyan overheat -> KO!
  lens.state = 'overheat';
  sim.player.x = lens.x - 10;
  sim.player.y = lens.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.step(1 / 60, idleInput);
  assert.equal(lens.alive, false, 'Dashing L-14 Lens during cyan overheat must KO it');
});

test('Unit W-15 Coil uses 5-segment chain, parries prow mid-flight, KOs on cyan tail hit or while anchored', () => {
  const lvl = createEmptyLevel('Coil W-15 Test', 4, 24, 12);
  for (let c = 1; c < 23; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.entities.push({ id: 'coil_1', kind: 'coil', col: 12, row: 5 });

  const sim = new GameSimulation(lvl);
  const coil = sim.enemies.find((e) => e.kind === 'coil')!;
  assert.ok(coil);
  assert.equal(coil.coilSegs.length, 5, 'Coil W-15 must spawn with 5 kinematic segments');

  // 1. Dashing into armored prow mid-flight -> BLINDÉ parry!
  sim.player.inZeroG = true;
  sim.player.x = coil.coilSegs[0].x;
  sim.player.y = coil.coilSegs[0].y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.step(1 / 60, idleInput);
  assert.equal(coil.alive, true, 'W-15 Coil armored prow must deflect Dash while mid-flight');

  // 2. Cycle active -> coil -> strike -> dodge aside so Coil slams into solid floor -> anchored
  sim.hitstop = 0;
  sim.player.dashTimer = 0;
  sim.player.invuln = 5;
  sim.player.x = coil.x + 150;
  sim.player.y = coil.y + 80;
  coil.timer = 0;
  const seenStates = new Set<string>();
  for (let i = 0; i < 140; i++) {
    sim.step(1 / 60, idleInput);
    seenStates.add(coil.state);
    if (coil.state === 'strike') {
      // Dodge out of the harpoon trajectory so Coil embeds into the solid floor!
      sim.player.x = coil.baseX - 180;
      sim.player.y = coil.baseY - 120;
    }
    if (seenStates.has('anchored')) break;
  }
  assert.ok(seenStates.has('coil'), 'Coil should enter coil spring state');
  assert.ok(seenStates.has('strike'), 'Coil should enter strike harpoon state');
  assert.ok(seenStates.has('anchored'), 'Coil should enter anchored cyan state after hitting solid floor');

  // 3. Dash while anchored -> KO!
  coil.state = 'anchored';
  sim.player.x = coil.coilSegs[0].x;
  sim.player.y = coil.coilSegs[0].y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.step(1 / 60, idleInput);
  assert.equal(coil.alive, false, 'Dashing W-15 Coil while anchored must KO it');

  // 4. Tail critical KO mid-flight (seg 4) on a fresh Coil!
  const sim2 = new GameSimulation(lvl);
  const coil2 = sim2.enemies.find((e) => e.kind === 'coil')!;
  sim2.player.inZeroG = true;
  sim2.player.x = coil2.coilSegs[4].x;
  sim2.player.y = coil2.coilSegs[4].y;
  sim2.player.dashTimer = 0.14;
  sim2.player.dashDirX = 1;
  sim2.step(1 / 60, idleInput);
  assert.equal(coil2.alive, false, 'Dashing W-15 Coil cyan tail segment (seg 4) mid-flight must score Critical KO');
});

test('Level Editor places Cutter C-13, Lens L-14, and Coil W-15 across JSON v2 round-trip and all campaign sectors validate', () => {
  let lvl = createEmptyLevel('C13-L14-W15 Editor Test', 4, 28, 12);
  const cutterItem = PALETTE_ITEMS.find((p) => p.id === 'ent_cutter')!;
  const lensItem = PALETTE_ITEMS.find((p) => p.id === 'ent_lens')!;
  const coilItem = PALETTE_ITEMS.find((p) => p.id === 'ent_coil')!;
  assert.ok(cutterItem && lensItem && coilItem);

  lvl = applyBrushAt(lvl, 6, 1, cutterItem, 2);
  lvl = applyBrushAt(lvl, 12, 5, lensItem);
  lvl = applyBrushAt(lvl, 18, 5, coilItem);

  const parsed = parseLevelJson(serializeLevelJson(lvl));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    const cut = parsed.level.entities.find((e) => e.kind === 'cutter');
    assert.ok(cut);
    assert.equal(cut.rotation, 2, 'Ceiling Cutter rotation must persist across JSON v2 round-trip');
    assert.ok(parsed.level.entities.some((e) => e.kind === 'lens'));
    assert.ok(parsed.level.entities.some((e) => e.kind === 'coil'));
  }

  for (const camp of CAMPAIGN_LEVELS) {
    const errs = validateLevel(camp).filter((i) => i.severity === 'error');
    assert.equal(errs.length, 0, `Campaign level ${camp.name} must validate with 0 errors`);
  }
});

test('Unit X-16 Tether: intact node dash is BLINDÉ, cord dash triggers COUPURE -> rupture, and open cyan node deals critical damage', () => {
  const lvl = createEmptyLevel('Tether X-16 Arena', 4, 24, 14);
  for (let r = 1; r < 13; r++) {
    for (let c = 1; c < 23; c++) lvl.tiles[r][c] = TileType.ANTIGRAV;
  }
  lvl.entities.push({ id: 'x16_1', kind: 'tether', col: 12, row: 7 });

  const sim = new GameSimulation(lvl);
  const tether = sim.enemies.find((e) => e.kind === 'tether')!;
  assert.ok(tether);
  assert.equal(tether.hp, 3);
  assert.equal(tether.tetherNodes.length, 2);
  assert.equal(tether.tetherCordActive, true);

  // 1. Dashing into Alpha node while cord is intact -> BLINDÉ deflection + traveling wave!
  sim.player.x = tether.tetherNodes[0].x;
  sim.player.y = tether.tetherNodes[0].y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashDirY = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(tether.hp, 3, 'Armored X-16 node must deflect dash while plasma cord is intact');
  assert.ok(tether.tetherWaveProg > 0, 'BLINDÉ hit must send shockwave bead along plasma cord');

  // 2. Dashing across the plasma cord midpoint -> COUPURE! enters rupture + spawns 2 whips
  sim.hitstop = 0;
  sim.player.invuln = 0;
  sim.player.x = tether.x - 16;
  sim.player.y = tether.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashDirY = 0;
  for (let i = 0; i < 6; i++) {
    sim.step(1 / 60, idleInput);
    if (tether.state === 'rupture') break;
  }
  assert.equal(tether.state, 'rupture', 'Dashing across X-16 plasma cord must sever it into rupture state');
  assert.equal(tether.tetherCordActive, false);
  assert.equal(tether.tetherWhips.length, 2, 'Severing plasma cord must spawn 2 retracting whips');

  // Let damped jaw spring open
  sim.hitstop = 0;
  for (let i = 0; i < 12; i++) sim.step(1 / 60, idleInput);
  assert.ok(tether.tetherNodes[0].open > 1.5, 'Rupture must open wing-sled jaws exposing cyan capacitors');

  // 3. Dash an open node during rupture -> CRITIQUE (-1 HP)
  sim.player.x = tether.tetherNodes[0].x;
  sim.player.y = tether.tetherNodes[0].y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.step(1 / 60, idleInput);
  assert.equal(tether.hp, 2, 'Dashing open X-16 node during rupture must deal 1 critical damage');
});

test('Unit F-21 Lattice: armored shard deflects dash, cyan Relay Shard shatters with instant Dash reset and relay jump', () => {
  const lvl = createEmptyLevel('Lattice F-21 Arena', 4, 24, 14);
  for (let r = 1; r < 13; r++) {
    for (let c = 1; c < 23; c++) lvl.tiles[r][c] = TileType.ANTIGRAV;
  }
  lvl.entities.push({ id: 'f21_1', kind: 'lattice', col: 12, row: 7 });

  const sim = new GameSimulation(lvl);
  const lat = sim.enemies.find((e) => e.kind === 'lattice')!;
  assert.ok(lat);
  assert.equal(lat.hp, 4);
  assert.equal(lat.latticeShards.length, 4);

  // 1. Dash an armored magenta shard -> BLINDÉ (still 4 HP)
  const armoredIdx = lat.latticeRelayIdx === 0 ? 1 : 0;
  sim.player.x = lat.latticeShards[armoredIdx].x;
  sim.player.y = lat.latticeShards[armoredIdx].y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.step(1 / 60, idleInput);
  assert.equal(lat.hp, 4, 'Armored F-21 shard must deflect dash');
  assert.equal(lat.latticeShards[armoredIdx].alive, true);

  // 2. Dash the Cyan Relay Shard -> shatters shard, resets dashCd to 0, hops relay core!
  sim.hitstop = 0;
  const relayIdx = lat.latticeRelayIdx;
  sim.player.dashCd = 0.55;
  sim.player.x = lat.latticeShards[relayIdx].x;
  sim.player.y = lat.latticeShards[relayIdx].y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.step(1 / 60, idleInput);
  assert.equal(lat.latticeShards[relayIdx].alive, false, 'Dashing Cyan Relay Shard must shatter it');
  assert.equal(lat.hp, 3, 'Lattice HP must equal remaining living shards');
  assert.equal(sim.player.dashCd, 0, 'Shattering F-21 Relay Shard must immediately reset player Dash cooldown');
  assert.notEqual(lat.latticeRelayIdx, relayIdx, 'Relay Core must jump to a surviving shard');
  assert.ok(lat.latticeJump !== null, 'Relay Core jump arc must animate to next shard');
});

test('Unit Z-22 Horizon: Null-Zone activates Zero-G, normal dash is BLINDÉ, and Cyan Slingshot Gate launches Hyper-Fronde crit', () => {
  const lvl = createEmptyLevel('Horizon Z-22 Arena', 4, 24, 14);
  lvl.entities.push({ id: 'z22_1', kind: 'horizon', col: 12, row: 7 });

  const sim = new GameSimulation(lvl);
  const hor = sim.enemies.find((e) => e.kind === 'horizon')!;
  assert.ok(hor);
  assert.equal(hor.hp, 3);

  // 1. Standing inside Horizon Null-Zone activates Zero-G even on AIR tiles!
  sim.player.x = hor.x + 70;
  sim.player.y = hor.y;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.inZeroG, true, 'Z-22 Null-Zone must place player in Zero-G');
  assert.equal(sim.player.inHorizonZeroG, true);

  // 2. Normal dash into Spire without Slingshot -> BLINDÉ!
  sim.player.x = hor.x - 16;
  sim.player.y = hor.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashDirY = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(hor.hp, 3, 'Normal dash without Hyper-Fronde must bounce off Z-22 Spire');

  // 3. Dash through the rotating Cyan Slingshot Gate Arc -> launches Hyper-Fronde -> pierces Z-22 Spire!
  sim.hitstop = 0;
  sim.player.invuln = 0;
  sim.player.dashCd = 0.55;
  const gAng = hor.horizonGateAngle;
  sim.player.x = hor.x + Math.cos(gAng) * (hor.horizonFieldR + 10);
  sim.player.y = hor.y + Math.sin(gAng) * (hor.horizonFieldR + 10);
  sim.player.dashTimer = 0.16;
  sim.player.dashDirX = -Math.cos(gAng);
  sim.player.dashDirY = -Math.sin(gAng);

  let launched = false;
  for (let i = 0; i < 30; i++) {
    sim.hitstop = 0;
    sim.step(1 / 60, idleInput);
    if (sim.player.slingshotTimer > 0) launched = true;
    if (hor.hp < 3) break;
  }
  assert.equal(launched, true, 'Dashing across Cyan Slingshot Gate Arc must launch Hyper-Fronde');
  assert.equal(hor.hp, 2, 'Hyper-Fronde impact must pierce Z-22 Spire for 1 critical damage');
  assert.equal(sim.player.dashCd, 0, 'Hyper-Fronde critical impact must immediately reset player Dash cooldown');
});

test('Level Editor places X-16 Tether, F-21 Lattice, and Z-22 Horizon across JSON v2 round-trip', () => {
  let lvl = createEmptyLevel('X16-F21-Z22 Editor Test', 4, 28, 12);
  const tetherItem = PALETTE_ITEMS.find((p) => p.id === 'ent_tether')!;
  const latticeItem = PALETTE_ITEMS.find((p) => p.id === 'ent_lattice')!;
  const horizonItem = PALETTE_ITEMS.find((p) => p.id === 'ent_horizon')!;
  assert.ok(tetherItem && latticeItem && horizonItem);

  lvl = applyBrushAt(lvl, 8, 5, tetherItem);
  lvl = applyBrushAt(lvl, 14, 5, latticeItem);
  lvl = applyBrushAt(lvl, 20, 5, horizonItem);

  const parsed = parseLevelJson(serializeLevelJson(lvl));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.ok(parsed.level.entities.some((e) => e.kind === 'tether'));
    assert.ok(parsed.level.entities.some((e) => e.kind === 'lattice'));
    assert.ok(parsed.level.entities.some((e) => e.kind === 'horizon'));
  }
});

test('Unit A-10 Alarm broadcasts player position to nearby allies, populating relay beams and accelerating Sentinel/Drone pursuit', () => {
  const lvl = createEmptyLevel('Alarm Broadcast Arena', 4, 28, 12);
  for (let c = 1; c < 27; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.entities.push(
    { id: 'al_b1', kind: 'alarm', col: 10, row: 7 },
    { id: 'sn_b1', kind: 'sentinel', col: 16, row: 9 },
    { id: 'dr_b1', kind: 'drone', col: 18, row: 6 }
  );

  const sim = new GameSimulation(lvl);
  const alarm = sim.enemies.find((e) => e.kind === 'alarm')!;
  const sentinel = sim.enemies.find((e) => e.kind === 'sentinel')!;
  const drone = sim.enemies.find((e) => e.kind === 'drone')!;
  assert.ok(alarm && sentinel && drone);

  // Place player inside A-10 proximity/searchlight zone while sentinel faces away (right)
  sentinel.facing = 1;
  sim.player.x = alarm.x - 70;
  sim.player.y = alarm.y + 40;
  alarm.state = 'lock';
  alarm.timer = 0.02;

  sim.step(0.05, idleInput);
  assert.equal(alarm.state, 'alarm', 'Alarm A-10 should transition from lock to alarm');
  assert.ok(sentinel.alertedTimer > 4.5, 'Alarm broadcast must alert nearby Sentinel');
  assert.ok(drone.alertedTimer > 4.5, 'Alarm broadcast must alert nearby Drone');
  assert.ok(alarm.alarmRelayTargets.length >= 2, 'Alarm must populate radar relay links to alerted allies');

  // Alerted Sentinel immediately turns toward the player and sprints 1.65x faster than normal patrol speed
  const sentinelStartX = sentinel.x;
  sim.step(0.05, idleInput);
  assert.equal(sentinel.facing, -1, 'Alerted Sentinel must turn toward broadcasted player position');
  const sentinelDelta = sentinelStartX - sentinel.x;
  assert.ok(sentinelDelta > 6.5, `Alerted Sentinel must sprint toward player at 1.65x speed (moved ${sentinelDelta.toFixed(2)}px in 50ms)`);
});

test('Unit M-11 Magnet pulls grounded player across floor friction during attract and blasts player away on repulse', () => {
  const lvl = createEmptyLevel('Magnet Physics Arena', 4, 26, 12);
  for (let c = 1; c < 25; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.entities.push({ id: 'mg_phys', kind: 'magnet', col: 14, row: 9 });

  const sim = new GameSimulation(lvl);
  const magnet = sim.enemies.find((e) => e.kind === 'magnet')!;
  assert.ok(magnet);

  // Place player grounded 200px to the left of Magnet M-11 with zero input
  sim.player.x = magnet.x - 200;
  sim.player.y = 9.5 * 64;
  sim.player.grounded = true;
  sim.player.vx = 0;
  magnet.state = 'attract';
  magnet.timer = 2.5;
  const startX = sim.player.x;

  for (let i = 0; i < 18; i++) {
    sim.step(1 / 60, idleInput);
  }
  assert.ok(
    sim.player.x > startX + 35,
    `Magnet attract must visibly pull grounded player toward M-11 (start=${startX.toFixed(1)}, end=${sim.player.x.toFixed(1)})`
  );
  assert.ok(sim.player.vx > 80, `Player should accumulate strong magnetic pull velocity (vx=${sim.player.vx.toFixed(1)})`);

  // Transition attract -> repulse: must blast player radially away and lift off ground
  sim.player.x = magnet.x - 95;
  sim.player.y = magnet.y;
  sim.player.vx = 0;
  sim.player.grounded = true;
  magnet.state = 'attract';
  magnet.timer = 0.01;
  sim.step(0.03, idleInput);
  assert.equal(magnet.state, 'repulse');
  assert.ok(sim.player.vx < -180, `Magnet repulse transition must blast player away (vx=${sim.player.vx.toFixed(1)})`);
  assert.equal(sim.player.grounded, false, 'Magnet repulse wave must knock player airborne');
});

test('Unit Z-22 Horizon challenge: seals Slingshot Gate during telegraph/surge, reverses spin & repositions on crit, fires 5 blades in Phase 2', () => {
  const lvl = createEmptyLevel('Horizon Challenge Arena', 4, 28, 16);
  lvl.entities.push({ id: 'z22_ch', kind: 'horizon', col: 14, row: 8 });

  const sim = new GameSimulation(lvl);
  const hor = sim.enemies.find((e) => e.kind === 'horizon')!;
  assert.ok(hor);
  assert.ok(hor.horizonGateHalfSpan <= 0.35, 'Slingshot Gate aperture should be tighter for skilled aiming');

  // 1. While gate is sealed during Tide Telegraph, dashing across the gate arc must NOT trigger Hyper-Fronde
  hor.state = 'telegraph';
  hor.timer = 0.6;
  const lockedAng = hor.horizonGateAngle;
  sim.player.x = hor.x + Math.cos(lockedAng) * (hor.horizonFieldR + 4);
  sim.player.y = hor.y + Math.sin(lockedAng) * (hor.horizonFieldR + 4);
  sim.player.dashTimer = 0.16;
  sim.player.dashDirX = -Math.cos(lockedAng);
  sim.player.dashDirY = -Math.sin(lockedAng);
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.slingshotTimer, 0, 'Sealed magenta Slingshot Gate must block Hyper-Fronde during telegraph');

  // 2. When gate re-opens, inward Hyper-Fronde deals crit -> reverses gate spin, repositions target, and unleashes Phase 2 (5 blades on next surge)
  hor.state = 'active';
  hor.horizonGateLockedTimer = 0;
  hor.timer = 2.0;
  const dirBefore = hor.horizonGateDir;
  const openAng = hor.horizonGateAngle;
  sim.hitstop = 0;
  sim.player.invuln = 0;
  sim.player.x = hor.x + Math.cos(openAng) * (hor.horizonFieldR + 8);
  sim.player.y = hor.y + Math.sin(openAng) * (hor.horizonFieldR + 8);
  sim.player.dashTimer = 0.16;
  sim.player.dashDirX = -Math.cos(openAng);
  sim.player.dashDirY = -Math.sin(openAng);

  for (let i = 0; i < 30; i++) {
    sim.hitstop = 0;
    sim.step(1 / 60, idleInput);
    if (hor.hp < 3) break;
  }
  assert.equal(hor.hp, 2);
  assert.equal(hor.horizonGateDir, -dirBefore, 'Taking a crit must reverse Z-22 Slingshot Gate rotation direction');
  assert.ok(hor.horizonInvertedTimer > 0, 'Phase 2 crit must trigger inverted polarity hazard');

  // Trigger Tide Surge in Phase 2 (player outside immediate core radius) -> must spawn 5 spiral blades
  sim.hitstop = 0;
  sim.player.x = hor.x - 170;
  sim.player.y = hor.y;
  hor.state = 'telegraph';
  hor.timer = 0.01;
  hor.horizonBlades = [];
  sim.step(0.03, idleInput);
  assert.equal(hor.horizonBlades.length, 5, 'Phase 2 Tide Surge must fire 5 spiral blades');
});

test('Unit C-13 Cutter detects player at extended 440px range and executes high-speed >= 750px/s slash', () => {
  const lvl = createEmptyLevel('Cutter Speed & Range Arena', 4, 28, 12);
  for (let c = 1; c < 27; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.entities.push({ id: 'cut_fast', kind: 'cutter', col: 18, row: 9, rotation: 0 });

  const sim = new GameSimulation(lvl);
  const cutter = sim.enemies.find((e) => e.kind === 'cutter')!;
  assert.ok(cutter);

  // Place player 440px away (well beyond old 320px limit)
  sim.player.x = cutter.x - 440;
  sim.player.y = cutter.y;
  cutter.state = 'active';
  cutter.timer = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(cutter.state, 'arm', 'Cutter C-13 must detect player at 440px and immediately arm its slash');
  assert.ok(cutter.timer <= 0.4, `Cutter C-13 arming telegraph must be crisp and fast (got ${cutter.timer.toFixed(2)}s)`);

  // Step through arming telegraph until slash starts and verify high slash velocity
  let peakSlashSpeed = 0;
  for (let i = 0; i < 35; i++) {
    sim.step(1 / 60, idleInput);
    if (cutter.state === 'slash') {
      peakSlashSpeed = Math.max(peakSlashSpeed, Math.abs(cutter.vx));
      break;
    }
  }
  assert.ok(peakSlashSpeed >= 750, `Cutter C-13 slash speed must be >= 750 px/s (got ${peakSlashSpeed.toFixed(1)})`);
});

test('Unit M-11 Magnet v2 (nerfed): 440px counterable pull, resets on contact, and 1.25s fair cyan repulse window', () => {
  const lvl = createEmptyLevel('Magnet V2 Arena', 4, 28, 12);
  for (let c = 1; c < 27; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.entities.push({ id: 'mg_v2', kind: 'magnet', col: 16, row: 9 });

  const sim = new GameSimulation(lvl);
  const mag = sim.enemies.find((e) => e.kind === 'magnet')!;
  assert.ok(mag);

  // 1. Pulls idle player from 340px away at a balanced, escapable pace
  sim.player.x = mag.x - 340;
  sim.player.y = 9.5 * 64;
  sim.player.grounded = true;
  sim.player.vx = 0;
  mag.state = 'attract';
  mag.timer = 1.75;
  const startX = sim.player.x;
  for (let i = 0; i < 35; i++) sim.step(1 / 60, idleInput);
  assert.ok(sim.player.x - startX > 35 && sim.player.x - startX < 140, `Magnet vortex pull should be noticeable but nerfed (moved ${(sim.player.x - startX).toFixed(1)}px)`);

  // Holding Left fights out of the pull cleanly!
  const resistStart = sim.player.x;
  for (let i = 0; i < 30; i++) sim.step(1 / 60, { ...idleInput, left: true });
  assert.ok(sim.player.x < resistStart - 20, 'Player holding opposite direction must be able to walk away from M-11 Magnet pull');

  // 2. If player gets pulled into Magnet contact during attract -> takes damage & Magnet resets to armored 'active'
  const hpBefore = sim.player.hp;
  sim.player.invuln = 0;
  sim.player.x = mag.x - 10;
  sim.player.y = mag.y;
  mag.state = 'attract';
  mag.timer = 0.5;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.hp, hpBefore - 1, 'Being pulled into Magnet core must damage player');
  assert.equal(mag.state, 'active', 'Catching player during attract must reset Magnet to armored active');

  // 3. Surviving attract triggers balanced repulse blast & fairer >= 1.15s cyan window
  sim.hitstop = 0;
  sim.player.invuln = 0;
  sim.player.x = mag.x - 120;
  sim.player.y = mag.y;
  sim.player.vx = 0;
  sim.player.grounded = true;
  mag.state = 'attract';
  mag.timer = 0.01;
  sim.step(0.02, idleInput);
  assert.equal(mag.state, 'repulse');
  assert.ok(mag.timer >= 1.15, `Magnet repulse attack window should be fairer (>= 1.15s, got ${mag.timer.toFixed(2)}s)`);
  assert.ok(sim.player.vx < -220 && sim.player.vx > -550, `Magnet repulse blast should push player moderately (vx=${sim.player.vx.toFixed(1)})`);
});

test('Unit W-15 Coil v2: 2x detection (620px), 2x strike speed (1160px/s), never stops mid-air, and grants NO anchored window if it hits player', () => {
  const lvl = createEmptyLevel('Coil V2 Long Arena', 4, 34, 14);
  for (let c = 1; c < 33; c++) lvl.tiles[12][c] = TileType.SOLID;
  lvl.entities.push({ id: 'coil_v2', kind: 'coil', col: 6, row: 6 });

  const sim = new GameSimulation(lvl);
  const coil = sim.enemies.find((e) => e.kind === 'coil')!;
  assert.ok(coil);

  // 1. Detects player at 620px (well beyond old 350px range)
  sim.player.x = coil.x + 620;
  sim.player.y = coil.y;
  coil.state = 'active';
  coil.timer = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(coil.state, 'coil', 'Coil W-15 must detect player at 620px (2x range)');

  // 2. Fires at >= 1100 px/s and flies across > 550px open air WITHOUT stopping until it hits the far solid wall!
  coil.timer = 0.01;
  sim.step(0.02, idleInput);
  assert.equal(coil.state, 'strike');
  const strikeSpd = Math.hypot(coil.vx, coil.vy);
  assert.ok(strikeSpd >= 1100, `Coil strike speed must be ~1160 px/s (got ${strikeSpd.toFixed(1)})`);

  // Move player out of the way so Coil flies the entire empty corridor to the far right wall
  sim.player.x = coil.x;
  sim.player.y = coil.y + 220;
  const startStrikeX = coil.x;
  let anchoredDist = 0;
  for (let i = 0; i < 160; i++) {
    sim.step(1 / 60, idleInput);
    if (coil.state === 'anchored') {
      anchoredDist = coil.x - startStrikeX;
      break;
    }
  }
  assert.equal(coil.state, 'anchored', 'Dodged Coil must embed into solid wall');
  assert.ok(anchoredDist > 900, `Coil must never stop mid-air and travel all the way to the solid wall (traveled ${anchoredDist.toFixed(0)}px)`);

  // 3. If Coil hits the player mid-strike -> damages player and immediately aborts back to armored 'active' (NO anchored window!)
  const sim2 = new GameSimulation(lvl);
  const coil2 = sim2.enemies.find((e) => e.kind === 'coil')!;
  coil2.state = 'strike';
  coil2.strikeAngle = 0;
  coil2.vx = 1160;
  coil2.vy = 0;
  sim2.player.x = coil2.x + 48;
  sim2.player.y = coil2.y;
  sim2.player.invuln = 0;
  sim2.player.dashTimer = 0;
  const hp2Before = sim2.player.hp;
  for (let i = 0; i < 10; i++) {
    sim2.step(1 / 60, idleInput);
    if (coil2.state !== 'strike') break;
  }
  assert.equal(sim2.player.hp, hp2Before - 1, 'Coil mid-strike hit must damage player');
  assert.equal(coil2.state, 'active', 'Hitting player must abort Coil back to armored active without granting anchored window');
});

test('Unit A-10 Alarm dispatches alerted Drone and Sentinel physically to the broadcasted player coordinates', () => {
  const lvl = createEmptyLevel('Alarm Dispatch Arena', 4, 30, 12);
  for (let c = 1; c < 29; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.entities.push(
    { id: 'al_d1', kind: 'alarm', col: 8, row: 7 },
    { id: 'dr_d1', kind: 'drone', col: 18, row: 5 }
  );

  const sim = new GameSimulation(lvl);
  const alarm = sim.enemies.find((e) => e.kind === 'alarm')!;
  const drone = sim.enemies.find((e) => e.kind === 'drone')!;
  assert.ok(alarm && drone);

  sim.player.x = alarm.x - 40;
  sim.player.y = alarm.y + 40;
  alarm.state = 'lock';
  alarm.timer = 0.01;
  const droneStartX = drone.x;

  sim.step(0.03, idleInput);
  assert.equal(alarm.state, 'alarm');
  assert.equal(drone.alertTargetX, sim.player.x, 'Alarm must store exact player X on alerted allies');

  // Step 1 second: Drone must actively fly leftward from col 18 toward player's announced position near col 8!
  for (let i = 0; i < 60; i++) sim.step(1 / 60, idleInput);
  assert.ok(
    drone.x < droneStartX - 120,
    `Alerted Drone must fly toward Alarm-broadcasted position (start=${droneStartX.toFixed(0)}, now=${drone.x.toFixed(0)})`
  );
});

test('Boss Sentinel Prime floor shockwave hitbox aligns 1:1 with w.x (clean jump dodge above crest, no delayed phantom hit)', () => {
  const lvl = createEmptyLevel('Boss Wave Sync Arena', 4, 28, 12);
  for (let c = 1; c < 27; c++) lvl.tiles[10][c] = TileType.SOLID;
  const sim = new GameSimulation(lvl);

  const floorY = 10 * 64;
  sim.enemyWaves.push({
    x: 500,
    y: floorY - 12,
    r: 18,
    maxR: 380,
    color: '#ff2a78',
    speed: 300,
    alpha: 0.95,
    pushForce: 260,
    lethal: true,
    floorOnly: true,
    dirX: 1,
  });

  // 1. Player jumping cleanly above the crest at x=505, y=floorY-85 -> ZERO damage as wave passes right underneath!
  sim.player.inZeroG = true;
  sim.player.x = 505;
  sim.player.y = floorY - 85;
  sim.player.invuln = 0;
  const hpStart = sim.player.hp;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.hp, hpStart, 'Jumping above floor shockwave crest must cleanly dodge with 0 damage');

  // 2. Player standing on the floor right where w.x is drawn -> takes exact synchronized hit!
  const w = sim.enemyWaves[0];
  sim.player.x = w.x + 5;
  sim.player.y = floorY - sim.player.h * 0.5;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.hp, hpStart - 1, 'Standing directly inside the visible crest at w.x must hit accurately');
});

test('Unit X-16 Tether tracks and aims guillotine sweeps at player regardless of vertical height difference', () => {
  const lvl = createEmptyLevel('Tether Elevation Arena', 4, 26, 16);
  lvl.entities.push({ id: 'x16_elev', kind: 'tether', col: 12, row: 4 });

  const sim = new GameSimulation(lvl);
  const tether = sim.enemies.find((e) => e.kind === 'tether')!;
  assert.ok(tether);

  // Place player 190px BELOW Tether's spawn baseY
  sim.player.inZeroG = true;
  sim.player.x = tether.baseX + 80;
  sim.player.y = tether.baseY + 190;
  tether.state = 'sweep';
  tether.timer = 0.01;

  sim.step(0.03, idleInput);
  assert.equal(tether.state, 'scissor', 'Tether must acquire and lock onto player even 190px below its base height');
  assert.ok(tether.tetherCutStartA && tether.tetherCutStartB && tether.tetherCutEndA && tether.tetherCutEndB);
  const cutMidY = (tether.tetherCutEndA!.y + tether.tetherCutEndB!.y) * 0.5;
  assert.ok(
    Math.abs(cutMidY - sim.player.y) < 95,
    `Tether scissor attack must aim at player elevation (playerY=${sim.player.y}, cutMidY=${cutMidY.toFixed(1)})`
  );
});

test('Unit W-15 Coil readable combat balance: tracks for 0.40s then HARD LOCKS strikeAngle for final 0.36s before 1160px/s launch', () => {
  const lvl = createEmptyLevel('Coil Aim Lock Arena', 4, 30, 14);
  for (let c = 1; c < 29; c++) lvl.tiles[12][c] = TileType.SOLID;
  lvl.entities.push({ id: 'coil_lock', kind: 'coil', col: 10, row: 6 });

  const sim = new GameSimulation(lvl);
  const coil = sim.enemies.find((e) => e.kind === 'coil')!;
  assert.ok(coil);

  // Trigger coil telegraph with player directly to the right
  sim.player.inZeroG = true;
  sim.player.x = coil.x + 260;
  sim.player.y = coil.y;
  coil.state = 'active';
  coil.timer = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(coil.state, 'coil');
  assert.ok(coil.timer > 0.7, `Coil telegraph must be ~0.76s (got ${coil.timer.toFixed(2)}s)`);
  assert.equal(coil.aimLocked, false, 'Coil should still be tracking during first 0.40s');

  // Advance into the final 0.36s hard-lock beat
  for (let i = 0; i < 28; i++) sim.step(1 / 60, idleInput);
  assert.equal(coil.state, 'coil');
  assert.equal(coil.aimLocked, true, 'Coil must engage hard aim lock for the final 0.36s');
  const lockedAngle = coil.strikeAngle;

  // Player dodges far below during the lock beat -> strikeAngle MUST stay frozen!
  sim.player.x = coil.x + 40;
  sim.player.y = coil.y + 240;
  for (let i = 0; i < 12; i++) sim.step(1 / 60, idleInput);
  assert.equal(coil.strikeAngle, lockedAngle, 'Coil strikeAngle must stay frozen after hard lock engages');

  // Finish lock beat -> launches at 1160px/s along the locked angle (not the new player position!)
  for (let i = 0; i < 20; i++) {
    sim.step(1 / 60, idleInput);
    if (coil.state === 'strike') break;
  }
  assert.equal(coil.state, 'strike');
  assert.ok(Math.hypot(coil.vx, coil.vy) >= 1100, 'Coil keeps its full 1160px/s harpoon launch speed');
  assert.ok(Math.abs(Math.atan2(coil.vy, coil.vx) - lockedAngle) < 0.02, 'Coil must launch along its locked telegraph line');
});

test('Unit L-14 Lens readable combat balance: locks exit angle 0.40s before firing and sweeps smoothly without homing onto moving player', () => {
  const lvl = createEmptyLevel('Lens Aim Lock Arena', 4, 28, 14);
  for (let c = 1; c < 27; c++) lvl.tiles[12][c] = TileType.SOLID;
  lvl.entities.push({ id: 'lens_lock', kind: 'lens', col: 10, row: 6 });

  const sim = new GameSimulation(lvl);
  const lens = sim.enemies.find((e) => e.kind === 'lens')!;
  assert.ok(lens);

  sim.player.inZeroG = true;
  sim.player.x = lens.x + 220;
  sim.player.y = lens.y;
  lens.state = 'active';
  lens.timer = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(lens.state, 'align');
  assert.ok(lens.timer > 0.64 && lens.timer <= 0.7, `Lens align telegraph must be snappy ~0.68s (got ${lens.timer.toFixed(2)}s)`);

  // Advance past the 0.40s tracking phase into the 0.28s HARD LOCK beat
  for (let i = 0; i < 26; i++) sim.step(1 / 60, idleInput);
  assert.equal(lens.state, 'align');
  assert.equal(lens.aimLocked, true, 'Lens must enter hard aim lock 0.28s before firing');
  const lockedExitAngle = lens.strikeAngle;

  // Player moves far away during hard lock -> Lens strikeAngle MUST NOT move!
  sim.player.x = lens.x - 240;
  sim.player.y = lens.y + 180;
  for (let i = 0; i < 10; i++) sim.step(1 / 60, idleInput);
  assert.equal(lens.strikeAngle, lockedExitAngle, 'Lens exit angle must stay frozen during final 0.28s lock');

  // Advance into fire state -> verify brisk 0.72 rad/s non-homing sweep (480px beam reach)
  for (let i = 0; i < 15; i++) {
    sim.step(1 / 60, idleInput);
    if (lens.state === 'fire') break;
  }
  assert.equal(lens.state, 'fire');
  const fireStartAngle = Math.atan2(
    lens.beamSegments[2].y2 - lens.beamSegments[2].y1,
    lens.beamSegments[2].x2 - lens.beamSegments[2].x1
  );
  // Teleport player to opposite side mid-fire -> beam must sweep smoothly (~0.072 rad in 0.1s) without snapping onto player!
  sim.player.x = lens.x + 260;
  sim.player.y = lens.y - 200;
  for (let i = 0; i < 6; i++) sim.step(1 / 60, idleInput);
  const fireAfterAngle = Math.atan2(
    lens.beamSegments[2].y2 - lens.beamSegments[2].y1,
    lens.beamSegments[2].x2 - lens.beamSegments[2].x1
  );
  const deltaAng = Math.abs(Math.atan2(Math.sin(fireAfterAngle - fireStartAngle), Math.cos(fireAfterAngle - fireStartAngle)));
  assert.ok(
    deltaAng >= 0.05 && deltaAng <= 0.12,
    `Lens laser must sweep briskly at ~0.72 rad/s without homing onto moving player (delta=${deltaAng.toFixed(3)} rad in 0.1s)`
  );
});

test('Unit X-16 Tether readable combat balance: 0.85s scissor anticipation and smooth ease-in-out guillotine sweep over 0.56s', () => {
  const lvl = createEmptyLevel('Tether Smooth Sweep Arena', 4, 28, 14);
  for (let r = 1; r < 13; r++) {
    for (let c = 1; c < 27; c++) lvl.tiles[r][c] = TileType.ANTIGRAV;
  }
  lvl.entities.push({ id: 'x16_smooth', kind: 'tether', col: 14, row: 7 });

  const sim = new GameSimulation(lvl);
  const tether = sim.enemies.find((e) => e.kind === 'tether')!;
  assert.ok(tether);

  sim.player.x = tether.x + 120;
  sim.player.y = tether.y;
  tether.state = 'sweep';
  tether.timer = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(tether.state, 'scissor');
  assert.ok(tether.timer >= 0.8, `Tether scissor anticipation must be ~0.85s (got ${tether.timer.toFixed(2)}s)`);

  // Step through scissor until guillotine starts
  for (let i = 0; i < 60; i++) {
    sim.step(1 / 60, idleInput);
    if (tether.state === 'guillotine') break;
  }
  assert.equal(tether.state, 'guillotine');
  assert.ok(tether.tetherCutStartA && tether.tetherCutEndA);
  const startX = tether.tetherCutStartA!.x;
  const endX = tether.tetherCutEndA!.x;
  const totalDist = Math.abs(endX - startX);
  assert.ok(totalDist > 60, 'Tether guillotine must have meaningful sweep travel');

  // After 0.08s into the 0.56s ease-in-out sweep, nodes should still be accelerating smoothly (< 15% of cut distance, NOT 80%!)
  for (let i = 0; i < 5; i++) sim.step(1 / 60, idleInput);
  const fracEarly = Math.abs(tether.tetherNodes[0].x - startX) / totalDist;
  assert.ok(
    fracEarly < 0.16,
    `Tether guillotine must ease-in smoothly rather than snapping instantly (moved ${(fracEarly * 100).toFixed(1)}% in 83ms)`
  );
});

test('Unit F-21 Lattice readable combat balance: 0.88s telegraph stages shards with non-lethal warning fence and 0.14s strike ignition grace', () => {
  const lvl = createEmptyLevel('Lattice Balance Arena', 4, 28, 14);
  for (let r = 1; r < 13; r++) {
    for (let c = 1; c < 27; c++) lvl.tiles[r][c] = TileType.ANTIGRAV;
  }
  lvl.entities.push({ id: 'f21_bal', kind: 'lattice', col: 14, row: 7 });

  const sim = new GameSimulation(lvl);
  const lat = sim.enemies.find((e) => e.kind === 'lattice')!;
  assert.ok(lat);

  sim.player.x = lat.x + 120;
  sim.player.y = lat.y;
  lat.latticePhase = 'orbit';
  lat.timer = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(lat.latticePhase, 'telegraph');
  assert.ok(lat.timer >= 0.84, `Lattice telegraph must be ~0.88s (got ${lat.timer.toFixed(2)}s)`);
  assert.ok(lat.latticeTethers.length > 0, 'Lattice telegraph must populate warning fence tethers immediately');
  assert.equal(
    lat.latticeTethers.every((t) => t.lethal === false),
    true,
    'Lattice telegraph warning tethers must be non-lethal'
  );

  // Shards must visibly glide toward their starting staging formation during telegraph (not freeze!)
  const shard0StartX = lat.latticeShards[0].x;
  for (let i = 0; i < 20; i++) sim.step(1 / 60, idleInput);
  assert.ok(
    Math.abs(lat.latticeShards[0].x - shard0StartX) > 15,
    'Lattice shards must glide into their WALL/PINCER staging positions during telegraph'
  );

  // Advance until strike begins
  for (let i = 0; i < 45; i++) {
    sim.step(1 / 60, idleInput);
    if (lat.latticePhase === 'strike') break;
  }
  assert.equal(lat.latticePhase, 'strike');

  // Keep player clear of direct shard contact hitstop while measuring pure tether ignition timing
  sim.hitstop = 0;
  sim.player.x = lat.baseX - 240;
  sim.player.y = lat.baseY - 220;

  // During the first ~0.07s of strike (< 0.14s grace delay), plasma tethers must STILL be non-lethal!
  for (let i = 0; i < 4; i++) sim.step(1 / 60, idleInput);
  assert.equal(
    lat.latticeTethers.every((t) => t.lethal === false),
    true,
    'Lattice strike tethers must remain non-lethal during the 0.14s ignition grace delay'
  );

  // After ~0.20s of strike (> 0.14s grace delay), plasma tethers ignite lethal!
  for (let i = 0; i < 8; i++) sim.step(1 / 60, idleInput);
  assert.equal(
    lat.latticeTethers.some((t) => t.lethal === true),
    true,
    'Lattice strike tethers must ignite lethal after the 0.14s activation grace delay'
  );
});

test('Anti-snap safe staging: Tether scissor and Lattice telegraph cap setup velocity and deal 0 passive setup contact damage', () => {
  const lvl = createEmptyLevel('Safe Staging Arena', 4, 30, 14);
  for (let r = 1; r < 13; r++) {
    for (let c = 1; c < 29; c++) lvl.tiles[r][c] = TileType.ANTIGRAV;
  }
  lvl.entities.push(
    { id: 'x16_safe', kind: 'tether', col: 8, row: 7 },
    { id: 'f21_safe', kind: 'lattice', col: 20, row: 7 }
  );

  const sim = new GameSimulation(lvl);
  const tether = sim.enemies.find((e) => e.kind === 'tether')!;
  const lat = sim.enemies.find((e) => e.kind === 'lattice')!;
  assert.ok(tether && lat);

  // 1. Tether scissor: speed capped <= 360 px/s AND overlapping node/cord during scissor deals 0 passive damage
  tether.state = 'scissor';
  tether.timer = 0.8;
  tether.tetherCutStartA = { x: tether.tetherNodes[0].x + 300, y: tether.tetherNodes[0].y };
  tether.tetherCutStartB = { x: tether.tetherNodes[1].x + 300, y: tether.tetherNodes[1].y };
  const n0BeforeX = tether.tetherNodes[0].x;
  sim.player.x = tether.tetherNodes[0].x;
  sim.player.y = tether.tetherNodes[0].y;
  sim.player.invuln = 0;
  const hpStart = sim.player.hp;
  sim.step(1 / 60, idleInput);
  const tetherStepDist = Math.hypot(tether.tetherNodes[0].x - n0BeforeX, 0);
  assert.ok(
    tetherStepDist <= 360 / 60 + 0.5,
    `Tether scissor node velocity must be capped <= 360 px/s (moved ${(tetherStepDist * 60).toFixed(1)} px/s)`
  );
  assert.equal(sim.player.hp, hpStart, 'Tether positioning during scissor must NOT deal passive setup contact damage');

  // 2. Lattice telegraph: speed capped <= 340 px/s AND overlapping shard during telegraph deals 0 passive damage
  lat.latticePhase = 'telegraph';
  lat.timer = 0.85;
  lat.latticeShards[0].stageX = lat.latticeShards[0].x - 320;
  lat.latticeShards[0].stageY = lat.latticeShards[0].y;
  const s0BeforeX = lat.latticeShards[0].x;
  sim.player.x = lat.latticeShards[0].x;
  sim.player.y = lat.latticeShards[0].y;
  sim.step(1 / 60, idleInput);
  const latStepDist = Math.abs(lat.latticeShards[0].x - s0BeforeX);
  assert.ok(
    latStepDist <= 340 / 60 + 0.5,
    `Lattice telegraph shard velocity must be capped <= 340 px/s (moved ${(latStepDist * 60).toFixed(1)} px/s)`
  );
  assert.equal(sim.player.hp, hpStart, 'Lattice positioning during telegraph must NOT deal passive setup contact damage');
});

test('Boss Sentinel Prime Ω-01 aimed 820px Sovereign Laser tracks player across arena and bounces mid-sweep in Phase 2', () => {
  const sector05 = CAMPAIGN_LEVELS.find((l) => l.id === 'builtin_sector_05')!;
  const sim = new GameSimulation(sector05);
  const boss = sim.enemies.find((e) => e.kind === 'boss')!;
  assert.ok(boss);

  // Place player far across the open arena (-580px, beyond old 540px reach) and trigger Sovereign Laser (attackToggle 0 -> 1)
  sim.player.x = boss.x - 580;
  sim.player.y = boss.y + 40;
  sim.player.invuln = 0;
  sim.player.dashTimer = 0;
  boss.state = 'active';
  boss.attackToggle = 0;
  boss.timer = 0.01;

  sim.step(0.02, idleInput);
  assert.equal(boss.state, 'beam_tele', 'Boss should enter beam_tele on attackToggle 1');

  // Step through telegraph + beam sweep -> laser MUST sweep directly across player at -580px and hit!
  const hpBefore = sim.player.hp;
  let hitByLaser = false;
  for (let i = 0; i < 110; i++) {
    sim.step(1 / 60, idleInput);
    if (sim.player.hp < hpBefore) {
      hitByLaser = true;
      break;
    }
  }
  assert.equal(hitByLaser, true, 'Sentinel Prime 820px aimed laser must actually sweep across and threaten player at 580px');

  // Phase 2 Overdrive (<= 3 HP): beam reverses direction mid-sweep (bossBeamBounce)!
  boss.hp = 3;
  boss.overdrive = true;
  boss.state = 'beam';
  boss.timer = 1.28;
  boss.bossBeamBounce = false;
  const dirInitial = boss.beamSweepDir;
  sim.player.invuln = 5;
  for (let i = 0; i < 50; i++) {
    sim.step(1 / 60, idleInput);
    if (boss.bossBeamBounce) break;
  }
  assert.equal(boss.bossBeamBounce, true, 'Phase 2 Sentinel Prime laser must trigger mid-sweep bounce reversal');
  assert.equal(boss.beamSweepDir, -dirInitial, 'Phase 2 laser bounce must reverse sweep direction');
});

test('Boss Sentinel Prime Ω-01 executes Twin Pylon Cross-Fire Barrage, chains multi-attack combos before overheat, and repositions on crit', () => {
  const sector05 = CAMPAIGN_LEVELS.find((l) => l.id === 'builtin_sector_05')!;
  const sim = new GameSimulation(sector05);
  const boss = sim.enemies.find((e) => e.kind === 'boss')!;
  assert.ok(boss);

  // 1. Attack 2: Twin Pylon Cross-Fire Barrage locks sightlines then fires projectiles
  sim.player.inZeroG = true;
  sim.player.x = boss.x - 180;
  sim.player.y = boss.y + 80;
  sim.player.invuln = 5;
  boss.state = 'active';
  boss.attackToggle = 1; // next -> 2 (pylon_tele)
  boss.bossComboLeft = 2; // 2 attacks in Phase 1 before overheat!
  boss.timer = 0.01;
  sim.projectiles = [];

  sim.step(0.02, idleInput);
  assert.equal(boss.state, 'pylon_tele', 'Boss should enter pylon_tele for 3rd attack');
  assert.equal(boss.bossPylonTargets.length, 2, 'Boss must deploy 2 flanking pylon targets');

  let enteredBarrage = false;
  let firedProjs = 0;
  for (let i = 0; i < 95; i++) {
    sim.step(1 / 60, idleInput);
    if (boss.state === 'pylon_barrage') enteredBarrage = true;
    firedProjs = Math.max(firedProjs, sim.projectiles.length);
    if (enteredBarrage && boss.state !== 'pylon_barrage') break;
  }
  assert.equal(enteredBarrage, true, 'Boss must transition pylon_tele -> pylon_barrage');
  assert.ok(firedProjs >= 4, `Twin Pylon Cross-Fire Barrage must fire synchronized multi-projectile volleys (got ${firedProjs})`);
  assert.equal(boss.state, 'active', 'After 1st attack of a 2-attack combo, Boss must chain back to active instead of free overheat');
  assert.equal(boss.bossComboLeft, 1);

  // 2. Critical strike in overheat shifts bossAnchorX away from player!
  const anchorBefore = boss.bossAnchorX;
  boss.state = 'overheat';
  boss.invulnTimer = 0;
  sim.hitstop = 0;
  sim.player.x = boss.baseX + 120;
  sim.player.y = boss.y;
  boss.x = sim.player.x - 12;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.step(1 / 60, idleInput);
  assert.notEqual(boss.bossAnchorX, anchorBefore, 'Boss must reposition bossAnchorX away from player after taking a crit');
});

test('Level Editor places Pendulum V-18, Glaive R-29, and Dredge D-30 with rotation and JSON round-trip, and Campaign includes all 3 cleanly', () => {
  // Verify palette entries exist
  for (const id of ['ent_pendulum', 'ent_glaive', 'ent_dredge']) {
    assert.ok(PALETTE_ITEMS.some((p) => p.id === id), `Palette must include ${id}`);
  }

  const itemPend = PALETTE_ITEMS.find((p) => p.id === 'ent_pendulum')!;
  const itemGlaive = PALETTE_ITEMS.find((p) => p.id === 'ent_glaive')!;
  const itemDredge = PALETTE_ITEMS.find((p) => p.id === 'ent_dredge')!;

  let lvl = createEmptyLevel('Wave 2 Test', 1, 24, 12);
  lvl = applyBrushAt(lvl, 6, 2, itemPend, 0);
  lvl = applyBrushAt(lvl, 11, 9, itemGlaive, 2); // ceiling-mounted
  lvl = applyBrushAt(lvl, 16, 9, itemDredge, 0); // floor-mounted

  assert.equal(pickPaletteIdAt(lvl, 6, 2, PALETTE_ITEMS), 'ent_pendulum');
  assert.equal(pickPaletteIdAt(lvl, 11, 9, PALETTE_ITEMS), 'ent_glaive');
  assert.equal(pickPaletteIdAt(lvl, 16, 9, PALETTE_ITEMS), 'ent_dredge');

  // Rotate dredge
  const rotRes = rotateCellAt(lvl, 16, 9);
  assert.equal(rotRes.rotated, true);
  lvl = rotRes.level;
  const dredgeEnt = lvl.entities.find((e) => e.kind === 'dredge');
  assert.ok(dredgeEnt);
  assert.equal(dredgeEnt.rotation, 1);

  // Round-trip JSON v2
  const raw = serializeLevelJson(lvl);
  const parsed = parseLevelJson(raw);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.ok(parsed.level.entities.some((e) => e.kind === 'pendulum'));
    assert.ok(parsed.level.entities.some((e) => e.kind === 'glaive' && e.rotation === 2));
    assert.ok(parsed.level.entities.some((e) => e.kind === 'dredge' && e.rotation === 1));
  }

  // Campaign levels must validate with 0 errors and include all 3 Wave 2 enemies
  const allKinds = new Set<string>();
  for (const cl of CAMPAIGN_LEVELS) {
    const errors = validateLevel(cl).filter((i) => i.severity === 'error');
    assert.equal(errors.length, 0, `Campaign ${cl.name} validation errors: ${JSON.stringify(errors)}`);
    for (const ent of cl.entities) allKinds.add(ent.kind);
  }
  assert.ok(allKinds.has('pendulum'), 'Campaign must feature Pendulum V-18');
  assert.ok(allKinds.has('glaive'), 'Campaign must feature Glaive R-29');
  assert.ok(allKinds.has('dredge'), 'Campaign must feature Dredge D-30');
});

test('Pendulum V-18 adapts arm radius to room height and player position, reacts to Gravity Flip, deflects bob dash with torque, and takes crit on open clutch', () => {
  // 1. Low-ceiling room (5 rows total -> 3 open rows = 120px clearance) clamps arm safely above floor
  const lowLvl = createEmptyLevel('Low Ceiling Pendulum', 1, 20, 5);
  lowLvl.entities.push({ id: 'p_low', kind: 'pendulum', col: 10, row: 1 });
  const lowSim = new GameSimulation(lowLvl);
  const lowPend = lowSim.enemies.find((e) => e.kind === 'pendulum')!;
  assert.ok(lowPend);
  lowSim.player.x = lowPend.x + 120;
  lowSim.player.y = lowPend.floorY - 16;
  for (let i = 0; i < 45; i++) lowSim.step(1 / 60, idleInput);
  assert.ok(
    lowPend.pendPivotY + lowPend.pendBaseArmLen <= lowPend.floorY + 2,
    `Low-ceiling pendulum arm (${lowPend.pendBaseArmLen}) must not clip past floor`,
  );

  // 2. Tall room (8 rows -> 6 open rows = 240px clearance): arm retracts for close/elevated player & extends to skim floor for deep player
  const tallLvl = createEmptyLevel('Tall Room Pendulum', 1, 24, 8);
  tallLvl.abilities.gravityFlip = true;
  // Place an upper Zero-G pocket near the ceiling so the player stays elevated during the retracted test
  for (let r = 1; r <= 3; r++) {
    for (let c = 10; c <= 16; c++) {
      tallLvl.tiles[r][c] = TileType.ANTIGRAV;
    }
  }
  tallLvl.entities.push({ id: 'p_tall', kind: 'pendulum', col: 12, row: 1 });
  const sim = new GameSimulation(tallLvl);
  const pend = sim.enemies.find((e) => e.kind === 'pendulum')!;
  assert.ok(pend);
  sim.player.invuln = 10;

  // Move player high & close to pivot inside upper Zero-G pocket -> arm retracts
  sim.player.x = pend.x + 65;
  sim.player.y = pend.pendPivotY + 78;
  sim.player.vx = 0;
  sim.player.vy = 0;
  pend.state = 'oscillate';
  pend.pendAttackCd = 5; // stay in oscillate while measuring adaptation
  for (let i = 0; i < 75; i++) sim.step(1 / 60, idleInput);
  const retractedLen = pend.pendBaseArmLen;

  // Move player deep down near floor -> arm extends significantly
  sim.player.x = pend.x + 20;
  sim.player.y = pend.floorY - 20;
  sim.player.vx = 0;
  sim.player.vy = 0;
  for (let i = 0; i < 90; i++) sim.step(1 / 60, idleInput);
  const extendedLen = pend.pendBaseArmLen;
  assert.ok(
    extendedLen > retractedLen + 45,
    `Pendulum arm must dynamically extend for deep player (retracted=${retractedLen.toFixed(1)}, extended=${extendedLen.toFixed(1)})`,
  );

  // 3. Sweep down near floor spawns nadir shockwaves & Gravity Flip perturbs sweep
  pend.pendBaseArmLen = Math.min(460, pend.floorY - pend.pendPivotY - 26);
  pend.pendTargetArmLen = pend.pendBaseArmLen;
  pend.state = 'sweep';
  pend.pendTheta = -1.2;
  pend.pendOmega = 6.5;
  pend.pendSweepDir = 1;
  pend.pendNadirTriggered = false;
  pend.pendShockwaves = [];
  sim.player.x = pend.x + 90;
  sim.player.y = pend.floorY - 24;
  sim.player.flipCd = 0;

  const omegaBeforeFlip = pend.pendOmega;
  sim.triggerFlip();
  assert.ok(pend.pendPerturbTimer > 0, 'Gravity Flip during Pendulum sweep must set pendPerturbTimer');
  assert.ok(Math.abs(pend.pendOmega) < Math.abs(omegaBeforeFlip), 'Gravity Flip perturbation must dampen sweep omega');

  // Continue stepping sweep across nadir (theta = 0) -> spawns nadir shockwaves
  let spawnedWave = false;
  for (let i = 0; i < 45; i++) {
    sim.step(1 / 60, idleInput);
    if (pend.pendShockwaves.length > 0) {
      spawnedWave = true;
      break;
    }
  }
  assert.equal(spawnedWave, true, 'Pendulum floor-skimming sweep must emit nadir shockwaves');

  // 4. Dashing armored Crescent Bob deflects with 0 HP damage AND imparts real torque
  pend.state = 'oscillate';
  pend.pendTheta = 0.05;
  pend.pendOmega = 0.1;
  pend.hp = 4;
  const armNow = pend.pendBaseArmLen + pend.pendArmStretch;
  const bobX = pend.x + Math.sin(pend.pendTheta) * armNow;
  const bobY = pend.pendPivotY + Math.cos(pend.pendTheta) * armNow;
  sim.player.x = bobX - 8;
  sim.player.y = bobY;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashDirY = 0;
  sim.hitstop = 0;
  const omegaPreBob = pend.pendOmega;
  sim.step(1 / 60, idleInput);
  assert.equal(pend.hp, 4, 'Dashing Pendulum armored crescent bob must not reduce HP');
  assert.ok(Math.abs(pend.pendOmega - omegaPreBob) > 1.0, 'Dashing Pendulum bob must impart angular torque impulse');

  // 5. Dashing open Cyan Clutch Core during stall deals critical damage and resets dashCd
  pend.state = 'stall';
  pend.timer = 1.6;
  pend.pendClutchDrop = 1;
  pend.invulnTimer = 0;
  sim.player.x = pend.x - 4;
  sim.player.y = pend.pendPivotY + 26;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashDirY = 0;
  sim.player.dashCd = 0.5;
  sim.hitstop = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(pend.hp, 3, 'Dashing Pendulum open cyan clutch during stall must deal 1 crit HP');
  assert.ok(pend.pendChromaticTimer > 0, 'Pendulum crit must trigger chromatic impact timer');
  assert.equal(sim.player.dashCd, 0, 'Pendulum crit must reset player dash cooldown');
});

test('Glaive R-29 throws boomerang, Cryo Freeze stalls blade and shatters darts, body resists dash, and Magnet deflects cyan blade to crit R-29', () => {
  const lvl = createEmptyLevel('Glaive Arena', 1, 28, 10);
  lvl.abilities.freeze = true;
  lvl.abilities.magnet = true;
  lvl.entities.push({ id: 'g_1', kind: 'glaive', col: 18, row: 8, rotation: 0 });
  const sim = new GameSimulation(lvl);
  const gl = sim.enemies.find((e) => e.kind === 'glaive')!;
  assert.ok(gl);
  sim.player.invuln = 10;

  // Position player within sight range -> transitions ready -> windup -> guiding & spawns boomerang
  sim.player.x = gl.x - 240;
  sim.player.y = gl.floorY - 22;
  gl.timer = 0.05;
  let spawnedBoomerang = false;
  for (let i = 0; i < 90; i++) {
    sim.step(1 / 60, idleInput);
    if (gl.glaiveBoomerangs.length > 0) {
      spawnedBoomerang = true;
      break;
    }
  }
  assert.equal(spawnedBoomerang, true, 'Glaive R-29 must throw a boomerang when engaging player');
  assert.equal(gl.state, 'guiding');

  // Seed a hostile feather dart near player + test [E] Cryo Freeze
  const bm = gl.glaiveBoomerangs[0];
  bm.x = sim.player.x + 80;
  bm.y = sim.player.y - 10;
  bm.state = 'OUTBOUND';
  gl.glaiveDarts.push({
    x: sim.player.x + 50,
    y: sim.player.y - 5,
    vx: -400,
    vy: 0,
    life: 1.5,
    trail: [],
  });
  sim.player.freezeCd = 0;
  sim.triggerFreeze();
  assert.equal(bm.state, 'FROZEN', 'Cryo Freeze [E] must lock Glaive boomerang into FROZEN cyan stasis');
  assert.ok(bm.freezeTimer > 2.0, 'Frozen boomerang must have stasis duration');
  assert.equal(gl.glaiveDarts.length, 0, 'Cryo Freeze [E] must shatter nearby Glaive feather darts');

  // Dashing directly into R-29 armored torso must deal 0 HP damage
  gl.hp = 4;
  gl.invulnTimer = 0;
  sim.player.x = gl.x - 6;
  sim.player.y = gl.y - 4;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.hitstop = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(gl.hp, 4, 'Glaive R-29 armored torso must deflect direct player dash');

  // Magnet [X/V] catapults FROZEN boomerang as DEFLECTED strike -> slices R-29 (-1 HP)
  sim.hitstop = 0;
  sim.player.dashTimer = 0;
  sim.player.x = gl.x - 210;
  sim.player.y = gl.floorY - 22;
  bm.x = sim.player.x + 70;
  bm.y = sim.player.y - 8;
  bm.state = 'FROZEN';
  bm.freezeTimer = 2.5;
  sim.step(1 / 60, { ...idleInput, magnetAttract: true });
  assert.equal(bm.state, 'DEFLECTED', 'Magnet [X/V] must launch frozen boomerang into DEFLECTED return strike');

  let struckGlaive = false;
  for (let i = 0; i < 60; i++) {
    sim.step(1 / 60, idleInput);
    if (gl.hp < 4) {
      struckGlaive = true;
      break;
    }
  }
  assert.equal(struckGlaive, true, 'Deflected cyan boomerang must slice R-29 for critical damage');
  assert.equal(gl.hp, 3);
});

test('Dredge D-30 breaches with splash waves, Cryo Freeze stalls air breach and mines, Magnet slams frozen breach and launches frozen mine to expel submerged Dredge, and Dash intercepts breach', () => {
  const lvl = createEmptyLevel('Dredge Arena', 1, 28, 10);
  lvl.abilities.freeze = true;
  lvl.abilities.magnet = true;
  lvl.entities.push({ id: 'd_1', kind: 'dredge', col: 14, row: 8, rotation: 0 });
  const sim = new GameSimulation(lvl);
  const dr = sim.enemies.find((e) => e.kind === 'dredge')!;
  assert.ok(dr);
  sim.player.invuln = 10;

  // 1. Starts submerged in swim -> telegraph -> breach spawning splash waves
  assert.equal(dr.state, 'swim');
  sim.player.x = dr.x + 60;
  sim.player.y = dr.floorY - 24;
  dr.timer = 0.05;
  let breached = false;
  for (let i = 0; i < 120; i++) {
    sim.step(1 / 60, idleInput);
    if ((dr.state as string) === 'breach') {
      breached = true;
      break;
    }
  }
  assert.equal(breached, true, 'Dredge D-30 must telegraph and erupt into ballistic breach');
  assert.ok(dr.dredgeSplashWaves.length >= 2, 'Dredge breach must spawn opposing splash waves');

  // 2. [E] Cryo Freeze during breach freezes D-30 into frozen_air AND freezes hostile Depth Mines
  dr.x = sim.player.x + 70;
  dr.y = sim.player.y - 25;
  dr.dredgeMines.push({
    x: sim.player.x + 55,
    y: sim.player.y - 10,
    vx: 0,
    vy: 0,
    rot: 0,
    state: 'HOSTILE',
    timer: 4,
    maxTimer: 4,
    freezeTimer: 0,
    freezeMax: 2.9,
    life: 5,
    trail: [],
  });
  sim.player.freezeCd = 0;
  sim.triggerFreeze();
  assert.equal(dr.state, 'frozen_air', 'Cryo Freeze [E] mid-breach must stall Dredge in frozen_air stasis');
  assert.equal(dr.dredgeMines[0].state, 'FROZEN', 'Cryo Freeze [E] must freeze nearby Dredge Depth Mines');

  // 3. [X/V] Magnet on frozen_air Dredge triggers magnet_slam -> slams into surface -> -1 HP
  dr.hp = 4;
  dr.invulnTimer = 0;
  dr.y = dr.floorY - 110; // suspended high in mid-breach arc
  dr.dredgeMines = [];
  sim.hitstop = 0;
  sim.step(1 / 60, { ...idleInput, magnetAttract: true });
  assert.equal(dr.state, 'magnet_slam', 'Magnet [X/V] on frozen_air Dredge must trigger vertical magnet_slam');

  let slammed = false;
  for (let i = 0; i < 60; i++) {
    sim.step(1 / 60, idleInput);
    if (dr.hp === 3) {
      slammed = true;
      break;
    }
  }
  assert.equal(slammed, true, 'Magnet slam into surface must deal critical damage to Dredge D-30');

  // 4. [X/V] Magnet on FROZEN Depth Mine launches MAGNETIZED torpedo -> expels submerged Dredge into frozen_air
  sim.hitstop = 0;
  dr.state = 'swim';
  dr.timer = 5;
  dr.y = dr.floorY + 8;
  dr.x = sim.player.x + 150;
  dr.dredgeMines = [{
    x: sim.player.x + 50,
    y: sim.player.y - 12,
    vx: 0,
    vy: 0,
    rot: 0,
    state: 'FROZEN',
    timer: 4,
    maxTimer: 4,
    freezeTimer: 2.8,
    freezeMax: 2.9,
    life: 5,
    trail: [],
  }];
  sim.step(1 / 60, { ...idleInput, magnetAttract: true });
  assert.equal(dr.dredgeMines[0].state, 'MAGNETIZED', 'Magnet [X/V] must launch FROZEN Depth Mine as MAGNETIZED homing torpedo');

  let expelled = false;
  for (let i = 0; i < 45; i++) {
    sim.step(1 / 60, idleInput);
    if ((dr.state as string) === 'frozen_air') {
      expelled = true;
      break;
    }
  }
  assert.equal(expelled, true, 'Magnetized cyan Depth Mine must blast submerged Dredge out into frozen_air stasis');

  // 5. Direct Dash [Shift] intercept during breach deals critical damage & resets dashCd
  dr.state = 'breach';
  dr.hp = 3;
  dr.invulnTimer = 0;
  dr.x = sim.player.x + 8;
  dr.y = sim.player.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashCd = 0.5;
  sim.hitstop = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(dr.hp, 2, 'Direct Dash [Shift] intercept during Dredge breach must deal 1 crit HP');
  assert.equal(sim.player.dashCd, 0, 'Dredge breach intercept must reset player dash cooldown');
});

test('Bounce Pad auto-launches instantly without Jump timing and supports all 4 rotations', () => {
  const lvl = createEmptyLevel('Bounce 4-Way Test', 0, 24, 14);
  for (let c = 1; c < 23; c++) lvl.tiles[12][c] = TileType.SOLID;
  // Floor bounce pad (rot 0 = UP)
  lvl.tiles[11][6] = TileType.BOUNCE;
  lvl.rotations![11][6] = 0;
  // Wall bounce pad facing LEFT (rot 3)
  lvl.tiles[10][12] = TileType.BOUNCE;
  lvl.rotations![10][12] = 3;
  // Wall bounce pad facing RIGHT (rot 1)
  lvl.tiles[10][4] = TileType.BOUNCE;
  lvl.rotations![10][4] = 1;
  // Ceiling bounce pad facing DOWN (rot 2)
  lvl.tiles[3][16] = TileType.BOUNCE;
  lvl.rotations![3][16] = 2;

  const sim = new GameSimulation(lvl);
  // 1. Land on floor Bounce Pad WITHOUT holding jump -> instant full-height launch (no jump cut!)
  sim.player.x = 6.5 * 64;
  sim.player.y = 10.4 * 64;
  sim.player.vy = 180;
  let peakY = sim.player.y;
  for (let i = 0; i < 36; i++) {
    sim.step(1 / 60, idleInput); // jumpHeld = false the entire time!
    if (sim.player.y < peakY) peakY = sim.player.y;
  }
  assert.ok(
    11 * 64 - peakY > 210,
    `Bounce pad must launch >210px without pressing Jump; rose only ${(11 * 64 - peakY).toFixed(1)}px`
  );

  // 2. Touch LEFT-facing wall bounce pad (rot 3) while moving right -> launches LEFT
  sim.player.x = 11.4 * 64;
  sim.player.y = 10.5 * 64;
  sim.player.vx = 280;
  sim.player.vy = 0;
  sim.player.bounceLockTimer = 0;
  for (let i = 0; i < 6; i++) {
    sim.step(1 / 60, { ...idleInput, right: true });
    if (sim.player.vx < -500) break;
  }
  assert.ok(sim.player.vx <= -650, `Left-facing bounce pad must launch left; vx=${sim.player.vx}`);

  // 3. Touch RIGHT-facing wall bounce pad (rot 1) while moving left -> launches RIGHT
  sim.player.x = 5.6 * 64;
  sim.player.y = 10.5 * 64;
  sim.player.vx = -280;
  sim.player.vy = 0;
  sim.player.bounceLockTimer = 0;
  for (let i = 0; i < 6; i++) {
    sim.step(1 / 60, { ...idleInput, left: true });
    if (sim.player.vx > 500) break;
  }
  assert.ok(sim.player.vx >= 650, `Right-facing bounce pad must launch right; vx=${sim.player.vx}`);

  // 4. Hit ceiling DOWN-facing bounce pad (rot 2) while moving up -> launches DOWN
  sim.player.x = 16.5 * 64;
  sim.player.y = 4.6 * 64;
  sim.player.vx = 0;
  sim.player.vy = -420;
  sim.player.bounceLockTimer = 0;
  for (let i = 0; i < 6; i++) {
    sim.step(1 / 60, idleInput);
    if (sim.player.vy > 700) break;
  }
  assert.ok(sim.player.vy >= 800, `Ceiling bounce pad must launch downward; vy=${sim.player.vy}`);
});

test('Surgical Cracked Wall breaks ONLY the touched tile along dash axis and never shatters floor or untouched cluster neighbors', () => {
  const lvl = createEmptyLevel('Surgical Crack Test', 0, 24, 12);
  for (let c = 1; c < 23; c++) lvl.tiles[10][c] = TileType.SOLID;
  // Cracked floor directly underneath player's horizontal dash path
  lvl.tiles[10][5] = TileType.CRACK;
  lvl.tiles[10][6] = TileType.CRACK;
  // 2x2 Cracked wall ahead at cols 8..9, rows 8..9
  lvl.tiles[9][8] = TileType.CRACK;
  lvl.tiles[8][8] = TileType.CRACK;
  lvl.tiles[9][9] = TileType.CRACK;
  lvl.tiles[8][9] = TileType.CRACK;

  const sim = new GameSimulation(lvl);
  sim.player.x = 6.5 * 64;
  sim.player.y = 10 * 64 - sim.player.h * 0.5;
  sim.player.grounded = true;
  sim.player.facing = 1;
  sim.triggerDash(idleInput);

  for (let i = 0; i < 20; i++) {
    sim.hitstop = 0;
    sim.step(1 / 60, idleInput);
  }

  assert.equal(sim.tiles[10][5], TileType.CRACK, 'Horizontal dash must NEVER shatter CRACK floor under feet');
  assert.equal(sim.tiles[10][6], TileType.CRACK, 'Horizontal dash must NEVER shatter CRACK floor ahead under feet');
  assert.equal(sim.tiles[9][8], TileType.AIR, 'Struck CRACK tile (8,9) must shatter');
  assert.equal(sim.tiles[8][8], TileType.CRACK, 'Untouched upper CRACK neighbor (8,8) must stay intact');
  assert.equal(sim.tiles[9][9], TileType.CRACK, 'Untouched second-layer CRACK wall (9,9) must stay intact');
  assert.equal(sim.tiles[8][9], TileType.CRACK, 'Untouched diagonal CRACK wall (9,8) must stay intact');
});

test('One-Way barriers work cleanly in all 4 directions (Up, Right, Down, Left)', () => {
  const lvl = createEmptyLevel('OneWay 4-Way Test', 0, 24, 14);
  for (let c = 1; c < 23; c++) lvl.tiles[12][c] = TileType.SOLID;

  // rot 1 (Right ->): allows moving right, blocks moving left
  lvl.tiles[11][8] = TileType.ONEWAY;
  lvl.rotations![11][8] = 1;
  // rot 3 (Left <-): allows moving left, blocks moving right
  lvl.tiles[11][14] = TileType.ONEWAY;
  lvl.rotations![11][14] = 3;
  // rot 2 (Down v): allows falling down, blocks jumping up
  lvl.tiles[8][6] = TileType.ONEWAY;
  lvl.rotations![8][6] = 2;

  const sim = new GameSimulation(lvl);

  // 1. Pass RIGHT through rot=1 barrier
  sim.player.x = 7.4 * 64;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  sim.player.grounded = true;
  for (let i = 0; i < 35; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.ok(sim.player.x > 9.1 * 64, `Player must pass RIGHT through rot=1 One-Way; x=${sim.player.x}`);

  // 2. Blocked moving LEFT back through rot=1 barrier
  for (let i = 0; i < 35; i++) sim.step(1 / 60, { ...idleInput, left: true });
  assert.ok(sim.player.x >= 9 * 64, `rot=1 One-Way must block moving LEFT; x=${sim.player.x}`);

  // 3. Blocked moving RIGHT into rot=3 barrier
  sim.player.x = 13.4 * 64;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  for (let i = 0; i < 30; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.ok(sim.player.x <= 14 * 64, `rot=3 One-Way must block moving RIGHT; x=${sim.player.x}`);

  // 4. Pass LEFT through rot=3 barrier
  sim.player.x = 15.4 * 64;
  for (let i = 0; i < 35; i++) sim.step(1 / 60, { ...idleInput, left: true });
  assert.ok(sim.player.x < 13.8 * 64, `Player must pass LEFT through rot=3 One-Way; x=${sim.player.x}`);

  // 5. rot=2 (Down) blocks jumping UP in normal gravity, but allows falling DOWN from above
  sim.player.x = 6.5 * 64;
  sim.player.y = 9.5 * 64;
  sim.player.vx = 0;
  sim.player.vy = -520;
  for (let i = 0; i < 12; i++) sim.step(1 / 60, idleInput);
  assert.ok(sim.player.y >= 9 * 64 + sim.player.h * 0.5 - 2, `rot=2 One-Way must block upward jump; y=${sim.player.y}`);

  sim.player.x = 6.5 * 64;
  sim.player.y = 7.4 * 64;
  sim.player.vy = 200;
  for (let i = 0; i < 25; i++) sim.step(1 / 60, idleInput);
  assert.ok(sim.player.y > 9.2 * 64, `rot=2 One-Way must allow falling downward; y=${sim.player.y}`);
});

test('Suspension Bridge Deck supports player with sag, allows drop-through, and supports inverted ceiling bridge', () => {
  const lvl = createEmptyLevel('Bridge Deck Test', 0, 20, 12);
  for (let c = 1; c < 19; c++) lvl.tiles[10][c] = TileType.SOLID;
  for (let c = 5; c <= 8; c++) lvl.tiles[7][c] = TileType.BRIDGE_DECK;
  // Inverted ceiling bridge
  lvl.tiles[4][12] = TileType.BRIDGE_DECK;
  lvl.rotations![4][12] = 2;

  const sim = new GameSimulation(lvl);
  sim.player.x = 6.5 * 64;
  sim.player.y = 6.4 * 64;
  sim.player.vy = 0;
  for (let i = 0; i < 20; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.player.grounded, true, 'Player must stand stably on BRIDGE_DECK');
  assert.ok((sim.bridgeSagMap.get(7 * 20 + 6) ?? 0) > 0, 'Standing on BRIDGE_DECK must trigger deck sag animation');

  // Drop through with Down
  for (let i = 0; i < 20; i++) sim.step(1 / 60, { ...idleInput, down: true });
  assert.ok(sim.player.y > 7.5 * 64, `Pressing Down must drop player through BRIDGE_DECK; y=${sim.player.y}`);

  // Inverted gravity walking on rot=2 ceiling bridge
  sim.player.dropThroughTimer = 0;
  sim.player.x = 12.5 * 64;
  sim.player.y = 5.5 * 64;
  sim.player.gravDir = -1;
  sim.player.vy = -100;
  for (let i = 0; i < 20; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.player.grounded, true, 'Inverted player must land on rot=2 ceiling BRIDGE_DECK');
});

test('Linked Portals warp player & crates across A<->B and A<->A, redirect exit momentum, and respect cooldown', () => {
  const lvl = createEmptyLevel('Portal Test', 0, 24, 12);
  for (let c = 1; c < 23; c++) lvl.tiles[10][c] = TileType.SOLID;
  // Portal A at (5, 9) facing UP (rot 0), Portal B at (16, 6) facing RIGHT (rot 1)
  lvl.tiles[9][5] = TileType.PORTAL_A;
  lvl.rotations![9][5] = 0;
  lvl.tiles[6][16] = TileType.PORTAL_B;
  lvl.rotations![6][16] = 1;
  lvl.entities.push({ id: 'cr1', kind: 'crate', col: 5, row: 7 });

  const sim = new GameSimulation(lvl);
  sim.player.x = 5.5 * 64;
  sim.player.y = 9.5 * 64;
  sim.player.vx = 200;
  sim.player.vy = 0;
  sim.step(1 / 60, idleInput);

  assert.ok(Math.abs(sim.player.x - 16.5 * 64) < 32, `Player should warp to Portal B col 16; x=${sim.player.x}`);
  assert.ok(Math.abs(sim.player.y - 6.5 * 64) < 32, `Player should warp to Portal B row 6; y=${sim.player.y}`);
  assert.ok(sim.player.vx >= 300, `Rotated Portal B (rot=1 Right) must launch player rightward; vx=${sim.player.vx}`);
  assert.ok(sim.player.portalCd > 0.25, 'Warp must apply portal cooldown to prevent ping-pong loop');

  // Crate falling into Portal A must also warp to Portal B
  const crate = sim.crates[0];
  crate.x = 5.5 * 64;
  crate.y = 9.5 * 64;
  crate.portalCd = 0;
  sim.step(1 / 60, idleInput);
  assert.ok(Math.abs(crate.x - 16.5 * 64) < 40, `Crate must warp through Portal A -> B; x=${crate.x}`);
});

test('Switch Blocks flip ON/OFF on Switch contact with anti-crush ghosting, and Editor places/rotates/serializes all new blocks', () => {
  let lvl = createEmptyLevel('Switch & Editor Test', 0, 24, 12);
  for (let c = 1; c < 23; c++) lvl.tiles[10][c] = TileType.SOLID;

  // Use Editor logic to place and rotate all new blocks
  const getItem = (id: string) => PALETTE_ITEMS.find((p) => p.id === id)!;
  lvl = applyBrushAt(lvl, 6, 9, getItem('tile_switch_trig'), 0);
  lvl = applyBrushAt(lvl, 9, 9, getItem('tile_switch_a'), 0);
  lvl = applyBrushAt(lvl, 12, 9, getItem('tile_switch_b'), 0);
  lvl = applyBrushAt(lvl, 15, 9, getItem('tile_portal_a'), 1);
  lvl = applyBrushAt(lvl, 18, 9, getItem('tile_portal_b'), 3);
  lvl = applyBrushAt(lvl, 11, 7, getItem('tile_bridge_deck'), 0);
  lvl = applyBrushAt(lvl, 13, 7, getItem('tile_oneway'), 1);
  lvl = applyBrushAt(lvl, 14, 9, getItem('tile_bounce'), 3);

  assert.equal(pickPaletteIdAt(lvl, 6, 9, PALETTE_ITEMS), 'tile_switch_trig');
  assert.equal(pickPaletteIdAt(lvl, 15, 9, PALETTE_ITEMS), 'tile_portal_a');
  const rotRes = rotateCellAt(lvl, 13, 7);
  assert.equal(rotRes.rotated, true, 'One-Way tile must rotate in Editor');
  assert.equal(rotRes.level.rotations![7][13], 2);

  // JSON v2 round-trip preserves all new TileTypes & rotations
  const parsed = parseLevelJson(serializeLevelJson(rotRes.level));
  assert.equal(parsed.ok, true, 'New block level must round-trip cleanly via JSON v2');
  if (!parsed.ok) return;
  assert.equal(parsed.level.tiles[9][6], TileType.SWITCH_TRIG);
  assert.equal(parsed.level.tiles[9][9], TileType.SWITCH_A);
  assert.equal(parsed.level.tiles[9][12], TileType.SWITCH_B);
  assert.equal(parsed.level.tiles[9][15], TileType.PORTAL_A);
  assert.equal(parsed.level.rotations![9][15], 1);
  assert.equal(parsed.level.tiles[7][11], TileType.BRIDGE_DECK);

  // Gameplay: Initially ON -> Switch Block A solid, Switch Block B intangible
  const sim = new GameSimulation(parsed.level);
  assert.equal(sim.switchBlockOn, true);
  assert.equal(sim.isTileSolid(9, 9), true, 'Switch Block A must be solid when ON');
  assert.equal(sim.isTileSolid(12, 9), false, 'Switch Block B must be intangible when ON');

  // Bump ON/OFF Switch trigger at (6, 9) from left
  sim.player.x = 5.4 * 64;
  sim.player.y = 10 * 64 - sim.player.h * 0.5;
  sim.player.grounded = true;
  for (let i = 0; i < 12; i++) {
    sim.step(1 / 60, { ...idleInput, right: true });
    if (!sim.switchBlockOn) break;
  }
  assert.equal(sim.switchBlockOn, false, 'Touching ON/OFF Switch must toggle switchBlockOn to false');
  assert.equal(sim.isTileSolid(9, 9), false, 'Switch Block A must become intangible when OFF');
  assert.equal(sim.isTileSolid(12, 9), true, 'Switch Block B must become solid when OFF');

  // Anti-crush safety: if player stands inside intangible A (9,9) when switching back ON, A stays ghosted until player exits
  sim.switchToggleCd = 0;
  // Place a second switch right next to A at (8,9) to trigger while overlapping (9,9)
  sim.tiles[9][8] = TileType.SWITCH_TRIG;
  sim.player.x = 9.05 * 64;
  sim.player.y = 10 * 64 - sim.player.h * 0.5;
  sim.step(1 / 60, { ...idleInput, left: true });
  assert.equal(sim.switchBlockOn, true, 'Switch must flip back ON');
  assert.equal(sim.switchGhostSet.has(9 * 24 + 9), true, 'Overlapping Switch Block A must enter anti-crush ghost set');
  assert.equal(sim.isTileSolid(9, 9), false, 'Ghosted Switch Block A must stay passable while player overlaps it');

  // Step completely out of (9,9) -> ghost clears and A solidifies!
  sim.player.x = 11.2 * 64;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.switchGhostSet.has(9 * 24 + 9), false, 'Anti-crush ghost must clear once player exits');
  assert.equal(sim.isTileSolid(9, 9), true, 'Switch Block A must solidify once player steps clear');
});

test('Unit R-08 THE SHOOTER: Editor placement/rotation/JSON, Lock->Tri-Rail Burst->Cooling cycle, normal hit elastic split, and Cooling CRIT instant KO', () => {
  let lvl = createEmptyLevel('R-08 Shooter Arena', 0, 26, 12);
  for (let c = 1; c < 25; c++) lvl.tiles[10][c] = TileType.SOLID;

  // 1. Editor placement, rotation [R], eyedropper & JSON v2 round-trip
  const shooterItem = PALETTE_ITEMS.find((p) => p.id === 'ent_shooter');
  assert.ok(shooterItem, 'ent_shooter must exist in PALETTE_ITEMS');
  lvl = applyBrushAt(lvl, 12, 9, shooterItem!, 0);
  assert.equal(pickPaletteIdAt(lvl, 12, 9, PALETTE_ITEMS), 'ent_shooter');
  const rotRes = rotateCellAt(lvl, 12, 9);
  assert.equal(rotRes.rotated, true, 'Shooter R-08 must be rotatable in Editor');
  const parsed = parseLevelJson(serializeLevelJson(rotRes.level));
  assert.equal(parsed.ok, true, 'Level with Unit R-08 must round-trip via JSON v2');
  if (!parsed.ok) return;
  const savedEnt = parsed.level.entities.find((ent) => ent.kind === 'shooter');
  assert.ok(savedEnt && savedEnt.rotation === 1, 'Rotated Shooter R-08 must preserve rotation=1');

  // 2. Spawn & Lock -> Tri-Rail Burst (3 staggered shots) -> 0.85s Mint-Cyan Cooling cycle
  const sim = new GameSimulation(parsed.level);
  const shooter = sim.enemies.find((en) => en.kind === 'shooter');
  assert.ok(shooter, 'GameSimulation must spawn Unit R-08 Shooter');
  assert.equal(shooter!.facing, -1, 'rotation=1 must spawn R-08 facing left (-1)');
  assert.equal(shooter!.hp, 2);

  // Place player 220px to the left of R-08 so it locks on and fires a full 3-shot salvo
  sim.player.x = shooter!.x - 220;
  sim.player.y = 10 * 64 - sim.player.h * 0.5;
  sim.player.grounded = true;
  sim.player.invuln = 5.0; // Keep player stationary while inspecting full AI cycle

  let sawLock = false;
  let sawLaser = false;
  let sawBurst = false;
  let maxBolts = 0;
  let maxRailRecoil = 0;
  let sawCooling = false;
  let sawMist = false;

  for (let i = 0; i < 150; i++) {
    sim.step(1 / 60, idleInput);
    if (shooter!.state === 'lock') {
      sawLock = true;
      if (shooter!.shooterLaserStart && shooter!.shooterLaserEnd) sawLaser = true;
    }
    if (shooter!.state === 'burst') sawBurst = true;
    if (shooter!.shooterBolts.length > maxBolts) maxBolts = shooter!.shooterBolts.length;
    const rec = Math.max(...shooter!.shooterRailRecoil);
    if (rec > maxRailRecoil) maxRailRecoil = rec;
    if (shooter!.shooterCoolingTimer > 0.2) {
      sawCooling = true;
      if (shooter!.shooterMist.length > 0) sawMist = true;
      break;
    }
  }

  assert.equal(sawLock, true, 'R-08 must enter VISÉE (lock) when player enters range');
  assert.equal(sawLaser, true, 'R-08 must project a raycast-clipped targeting laser during VISÉE');
  assert.equal(sawBurst, true, 'R-08 must transition from VISÉE into SALVE (burst)');
  assert.ok(maxBolts >= 2, `R-08 must fire sequential tri-rail plasma bolts; maxBolts=${maxBolts}`);
  assert.ok(maxRailRecoil > 2, `Independent rail spring recoil must kick back on fire; maxRailRecoil=${maxRailRecoil}`);
  assert.equal(sawCooling, true, 'R-08 must enter 0.85s mint-cyan cooling window after 3rd rail fires');

  // Step a few frames in cooling to confirm rising mint-cyan mist wisps
  for (let i = 0; i < 12 && !sawMist; i++) {
    sim.step(1 / 60, idleInput);
    if (shooter!.shooterMist.length > 0) sawMist = true;
  }
  assert.equal(sawMist, true, 'R-08 must emit rising mint-cyan cooling mist during cooling window');

  // 3. Normal Dash hit (outside cooling) deals 1/2 HP + triggers elastic cowl split & chromatic glitch
  const sim2 = new GameSimulation(parsed.level);
  const s2 = sim2.enemies.find((en) => en.kind === 'shooter')!;
  s2.state = 'lock';
  s2.shooterCoolingTimer = 0;
  sim2.player.x = s2.x - 10;
  sim2.player.y = s2.y;
  sim2.player.dashTimer = 0.14;
  sim2.player.dashDirX = 1;
  sim2.step(1 / 60, idleInput);
  assert.equal(s2.alive, true, 'Normal Dash on full-HP R-08 outside cooling must leave 1 HP');
  assert.equal(s2.hp, 1);
  assert.ok(s2.shooterChromaticTimer > 0.05, 'Normal hit must trigger 160ms chromatic cyan/magenta ghost split');
  assert.ok(s2.shooterShellSplitVel > 10 || s2.shooterShellSplit > 0.1, 'Normal hit must elastically split cowl shells');

  // 4. Dash during Mint-Cyan Cooling Window deals 2-HP CRIT instant KO & resets player dashCd!
  const sim3 = new GameSimulation(parsed.level);
  const s3 = sim3.enemies.find((en) => en.kind === 'shooter')!;
  s3.state = 'burst';
  s3.shooterCoolingTimer = 0.6;
  sim3.player.x = s3.x - 10;
  sim3.player.y = s3.y;
  sim3.player.dashTimer = 0.14;
  sim3.player.dashDirX = 1;
  sim3.player.dashCd = 0.9;
  const scoreBefore = sim3.score;
  sim3.step(1 / 60, idleInput);
  assert.equal(s3.alive, false, 'Dash during R-08 Mint-Cyan Cooling must instant-KO full 2-HP Shooter');
  assert.equal(sim3.player.dashCd, 0, 'Cooling Window CRIT KO must immediately reset player dashCd');
  assert.equal(sim3.score - scoreBefore, 450, 'Cooling Window CRIT KO must award +450 pts');
});

test('Neural Hack [H]: cyan-window gate, body left in place, Drone flight, R-08 friendly rail, Blinker wall-phase, battery stun & body-hit sever', () => {
  const lvl = createEmptyLevel('Neural Hack Arena', 4, 28, 14);
  for (let c = 1; c < 27; c++) lvl.tiles[12][c] = TileType.SOLID;
  // Solid wall dividing room at col 16 for Blinker phase test, plus a Cracked Wall at (10,11) & ON/OFF Switch at (12,11)
  for (let r = 1; r < 12; r++) lvl.tiles[r][16] = TileType.SOLID;
  lvl.tiles[11][10] = TileType.CRACK;
  lvl.tiles[11][12] = TileType.SWITCH_TRIG;
  lvl.abilities.hacking = true;
  lvl.abilities.slowTime = true;
  lvl.entities = [
    { id: 'sp', kind: 'spawn', col: 3, row: 11 },
    { id: 'ex', kind: 'exit', col: 25, row: 11 },
    { id: 'sh1', kind: 'shooter', col: 6, row: 11, rotation: 0 },
    { id: 'sn1', kind: 'sentinel', col: 11, row: 11, rotation: 0 },
    { id: 'dr1', kind: 'drone', col: 4, row: 8 },
    { id: 'bl1', kind: 'blinker', col: 15, row: 7 },
  ];

  // 1. JSON v2 round-trip preserves abilities.hacking
  const parsed = parseLevelJson(serializeLevelJson(lvl));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.level.abilities.hacking, true, 'abilities.hacking must round-trip through JSON v2');

  const sim = new GameSimulation(parsed.level);
  const shooter = sim.enemies.find((e) => e.kind === 'shooter')!;
  const sentinel = sim.enemies.find((e) => e.kind === 'sentinel')!;
  const drone = sim.enemies.find((e) => e.kind === 'drone')!;
  const blinker = sim.enemies.find((e) => e.kind === 'blinker')!;

  // 2. Cannot hack Shooter outside its cyan cooling window (and without Slow/Freeze)
  sim.player.x = shooter.x - 100;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  sim.player.grounded = true;
  shooter.shooterCoolingTimer = 0;
  drone.hackCyanWindowTimer = 0;
  sentinel.hackCyanWindowTimer = 0;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, null, 'Must NOT hack enemy when cyan window is closed');

  // 3. Open Shooter cyan cooling window -> [H] connects! Nova body stays in place!
  shooter.shooterCoolingTimer = 0.7;
  const bodyStartX = sim.player.x;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, shooter.id, 'Must connect to Shooter R-08 during cyan cooling window');
  assert.ok(sim.hackBattery >= 8.9, 'Hack battery must initialize to 9.0s');

  // Walk Shooter slightly right & fire friendly cyan Tri-Rail bolt -> breaks CRACK wall (10,11) & KOs Sentinel!
  shooter.facing = 1;
  shooter.shooterAimPitch = 0;
  for (let i = 0; i < 12; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.ok(Math.abs(sim.player.x - bodyStartX) < 1.5, 'Nova body must stay physically in place while hacking');

  sim.triggerDash({ ...idleInput, right: true }); // Shot 1 -> shatters Cracked Wall at (10,11)
  for (let i = 0; i < 30; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.tiles[11][10], TileType.AIR, 'Hacked R-08 friendly bolt must shatter Cracked Wall');

  sim.hackActionCd = 0;
  sim.triggerDash({ ...idleInput, right: true }); // Shot 2 -> KOs Sentinel at col 11
  for (let i = 0; i < 40; i++) sim.step(1 / 60, idleInput);
  assert.equal(sentinel.alive, false, 'Hacked R-08 friendly bolt must neutralize hostile Sentinel');

  // 4. Manual eject [H] puts Shooter into 2.5s Metroidvania stun (alive, not killed!)
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, null, 'Pressing [H] again must eject back to Nova');
  assert.equal(shooter.alive, true, 'Ejecting must NOT permanently kill the enemy (Metroidvania retry friendly)');
  assert.ok(shooter.hackStunTimer >= 2.4, `Ejected unit must be stunned 2.5s; got ${shooter.hackStunTimer}`);

  // 5. Slow Time [Q] exposes Drone immediately -> 360° free flight!
  sim.hackCooldown = 0;
  sim.player.x = drone.x;
  sim.player.y = drone.y + 80;
  sim.triggerSlowTime();
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, drone.id, 'Slow Time [Q] must open cyan hack window on Drone immediately');
  const droneStartY = drone.y;
  for (let i = 0; i < 20; i++) sim.step(1 / 60, { ...idleInput, up: true });
  assert.ok(drone.y < droneStartY - 35, `Hacked Drone must fly freely upward; dy=${droneStartY - drone.y}`);

  // 6. Battery depletion auto-ejects & stuns unit
  sim.hackBattery = 0.05;
  for (let i = 0; i < 6; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.hackedEnemyId, null, 'Depleted battery must automatically eject back to Nova');
  assert.ok(drone.hackStunTimer > 2.0, 'Auto-ejected Drone must enter 2.5s overload stun');

  // 7. Blinker B-07 Phase Blink phases right through solid wall at col 16!
  sim.hackCooldown = 0;
  sim.player.x = blinker.x - 40;
  sim.player.y = blinker.y;
  blinker.vulnTimer = 0.6;
  blinker.hackStunTimer = 0;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, blinker.id);
  sim.hackActionCd = 0;
  sim.triggerDash({ ...idleInput, right: true });
  assert.ok(blinker.x > 17 * 64, `Hacked Blinker must phase through solid wall at col 16; x=${blinker.x}`);

  // 8. Damaging Nova's vulnerable body while hacking IMMEDIATELY severs Neural Link!
  sim.player.invuln = 0;
  sim.projectiles.push({ x: sim.player.x, y: sim.player.y, vx: 0, vy: 0, life: 1, radius: 10 });
  sim.step(1 / 60, idleInput);
  assert.equal(sim.hackedEnemyId, null, 'Damaging Nova body while hacking must immediately sever Neural Link');
  assert.ok(blinker.hackStunTimer > 2.0, 'Severed unit must enter 2.5s stun');
});

test('Neural Hack [H] Wave 2: Parasite P-06 conduit surge, Manta H-12 hydro swim/breach, Dredge D-30 cyan mine & Alarm A-10 sonic decoy lure', () => {
  const lvl = createEmptyLevel('Neural Hack Wave 2 Arena', 4, 34, 14);
  for (let c = 1; c < 33; c++) lvl.tiles[12][c] = TileType.SOLID;
  // Unpowered conduit + Electric Gate at col 8 (NO WireType.SOURCE -> only Parasite P-06 Power Surge can power it!)
  lvl.wires[11][6] = WireType.CONDUIT;
  lvl.wires[11][7] = WireType.CONDUIT;
  lvl.wires[11][8] = WireType.GATE_NODE;
  lvl.tiles[11][8] = TileType.E_GATE;
  // Deep Water basin for Manta H-12 at cols 12..16, rows 10..11 + Cracked Wall at (15, 9)
  for (let c = 12; c <= 16; c++) {
    lvl.tiles[10][c] = TileType.WATER;
    lvl.tiles[11][c] = TileType.WATER;
  }
  lvl.tiles[9][15] = TileType.CRACK;
  // Cracked Wall near Dredge D-30 at (21, 11)
  lvl.tiles[11][21] = TileType.CRACK;
  lvl.abilities.hacking = true;
  lvl.entities = [
    { id: 'sp', kind: 'spawn', col: 3, row: 11 },
    { id: 'ex', kind: 'exit', col: 31, row: 11 },
    { id: 'p06', kind: 'parasite', col: 6, row: 11 },
    { id: 'h12', kind: 'manta', col: 14, row: 11 },
    { id: 'd30', kind: 'dredge', col: 20, row: 11, rotation: 0 },
    { id: 'a10', kind: 'alarm', col: 26, row: 7 },
    { id: 'sn_hostile', kind: 'sentinel', col: 29, row: 11, rotation: 1 },
  ];

  const sim = new GameSimulation(lvl);
  const parasite = sim.enemies.find((e) => e.kind === 'parasite')!;
  const manta = sim.enemies.find((e) => e.kind === 'manta')!;
  const dredge = sim.enemies.find((e) => e.kind === 'dredge')!;
  const alarm = sim.enemies.find((e) => e.kind === 'alarm')!;
  const sentinel = sim.enemies.find((e) => e.kind === 'sentinel')!;
  assert.ok(parasite && manta && dredge && alarm && sentinel);

  // 1. Parasite P-06 Power Surge energizes an unpowered conduit + Electric Gate for 6.5s!
  const gateIdx = 11 * lvl.cols + 8;
  assert.equal(sim.powered[gateIdx], 0, 'Unpowered Electric Gate must start unpowered');
  sim.player.x = parasite.x - 90;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  parasite.hackCyanWindowTimer = 1.0;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, parasite.id, 'Must hack Parasite P-06 during cyan window');
  sim.hackActionCd = 0;
  sim.triggerDash(idleInput); // Power Surge!
  assert.equal(sim.powered[gateIdx], 1, 'Hacked Parasite P-06 Power Surge must energize connected E-Gate');
  for (let i = 0; i < 30; i++) sim.step(1 / 60, idleInput);
  assert.ok((sim.gateOpenMap.get(gateIdx) ?? 0) > 0.72, 'Energized Electric Gate must slide open');
  sim.triggerHack(idleInput); // Eject

  // 2. Manta H-12 swims freely inside unfrozen Deep Water & Hydro Breaches to shatter Cracked Wall!
  sim.hackCooldown = 0;
  sim.player.x = 11.4 * 64;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.grounded = true;
  manta.state = 'cooling';
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, manta.id, 'Must hack Manta H-12 during cooling window');
  const mantaStartX = manta.x;
  for (let i = 0; i < 12; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.ok(manta.x > mantaStartX + 20, 'Hacked Manta must swim smoothly inside Deep Water');
  // Position beneath Cracked Wall at (15, 9) and Hydro Breach upward!
  manta.x = 15.5 * 64;
  manta.y = 10.2 * 64;
  sim.hackActionCd = 0;
  sim.triggerDash({ ...idleInput, up: true });
  for (let i = 0; i < 15; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.tiles[9][15], TileType.AIR, 'Hacked Manta Hydro Breach must shatter Cracked Wall');
  sim.triggerHack(idleInput); // Eject

  // 3. Dredge D-30 glides sub-surface and fires Sub-Breach & Cyan Depth Mine shattering CRACK wall!
  sim.hackCooldown = 0;
  sim.player.x = dredge.x - 120;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  dredge.state = 'breach';
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, dredge.id, 'Must hack Dredge D-30 during breach cyan window');
  dredge.x = 20.6 * 64;
  sim.hackActionCd = 0;
  sim.triggerDash({ ...idleInput, right: true });
  assert.equal(dredge.state, 'breach', 'Dredge action must trigger Sub-Breach');
  assert.equal(sim.tiles[11][21], TileType.AIR, 'Dredge Cyan Depth Mine must shatter nearby Cracked Wall');
  sim.triggerHack(idleInput); // Eject

  // 4. Alarm A-10 flies 360° and emits Sonic Decoy Lure pulling hostile Sentinel toward Alarm (away from Nova)!
  sim.hackCooldown = 0;
  sim.player.x = alarm.x - 60;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  alarm.hackCyanWindowTimer = 1.0;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, alarm.id, 'Must hack Alarm A-10 during cyan window');
  const alarmStartY = alarm.y;
  for (let i = 0; i < 14; i++) sim.step(1 / 60, { ...idleInput, up: true });
  assert.ok(alarm.y < alarmStartY - 25, 'Hacked Alarm A-10 must fly freely upward');
  sim.hackActionCd = 0;
  sim.triggerDash(idleInput); // Sonic Decoy Lure!
  assert.ok(sentinel.alertedTimer >= 4.5, 'Alarm Sonic Decoy must alert nearby Sentinel');
  assert.ok(
    Math.abs(sentinel.alertTargetX - alarm.x) < 1,
    `Alarm Sonic Decoy must lure Sentinel toward Alarm X (${alarm.x}), not Nova X (${sim.player.x}); got ${sentinel.alertTargetX}`
  );
});

test('Neural Hack [H] Wave 3: Turret T-03 siege shot, Magnet M-11 pull/repulse body rescue, Lens L-14 2-bounce prism beam, Glaive R-29 cyan boomerang, and Cutter C-13 saw slash', () => {
  const lvl = createEmptyLevel('Neural Hack Wave 3 Arena', 4, 38, 14);
  for (let c = 1; c < 37; c++) lvl.tiles[12][c] = TileType.SOLID;
  // Ceiling for Lens L-14 bounce shot
  for (let c = 1; c < 37; c++) lvl.tiles[2][c] = TileType.SOLID;
  // Cracked walls for Turret (9,10), Magnet (14,11), Lens bounce (20,7), Glaive (25,11), Cutter (34,11)
  lvl.tiles[10][9] = TileType.CRACK;
  lvl.tiles[11][14] = TileType.CRACK;
  lvl.tiles[7][20] = TileType.CRACK;
  lvl.tiles[11][25] = TileType.CRACK;
  lvl.tiles[11][34] = TileType.CRACK;
  lvl.abilities.hacking = true;
  lvl.entities = [
    { id: 'sp', kind: 'spawn', col: 2, row: 11 },
    { id: 'ex', kind: 'exit', col: 36, row: 11 },
    { id: 't1', kind: 'turret', col: 5, row: 10, rotation: 1 },
    { id: 'm1', kind: 'magnet', col: 13, row: 10 },
    { id: 'cr1', kind: 'crate', col: 11, row: 11 },
    { id: 'l1', kind: 'lens', col: 17, row: 8 },
    { id: 'g1', kind: 'glaive', col: 23, row: 11, rotation: 0 },
    { id: 'c1', kind: 'cutter', col: 32, row: 11, rotation: 0 },
    { id: 'sn1', kind: 'sentinel', col: 33, row: 11 },
  ];

  const sim = new GameSimulation(lvl);
  const turret = sim.enemies.find((e) => e.kind === 'turret')!;
  const magnet = sim.enemies.find((e) => e.kind === 'magnet')!;
  const lens = sim.enemies.find((e) => e.kind === 'lens')!;
  const glaive = sim.enemies.find((e) => e.kind === 'glaive')!;
  const cutter = sim.enemies.find((e) => e.kind === 'cutter')!;
  const sentinel = sim.enemies.find((e) => e.kind === 'sentinel')!;
  const crate = sim.crates[0];

  // 1. Turret T-03: manual aim + Heavy Siege Plasma Shot shatters distant Cracked Wall at (9,10)
  sim.player.x = turret.x - 90;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  turret.state = 'cooldown';
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, turret.id, 'Must hack Turret T-03 during cooldown window');
  turret.aimAngle = 0; // Aim right straight at (9,10)
  sim.hackActionCd = 0;
  sim.triggerDash(idleInput);
  for (let i = 0; i < 30; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.tiles[10][9], TileType.AIR, 'Hacked Turret T-03 Siege Shot must shatter distant Cracked Wall');
  sim.triggerHack(idleInput); // Eject

  // 2. Magnet M-11: [Space] Pull pulls Crate & Nova's idle body toward Magnet; [Shift] Repulse shatters CRACK wall at (14,11)
  sim.hackCooldown = 0;
  sim.player.x = magnet.x - 170;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  magnet.state = 'repulse';
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, magnet.id, 'Must hack Magnet M-11 during repulse cyan window');
  const bodyXBefore = sim.player.x;
  const crateXBefore = crate.x;
  sim.hackActionCd = 0;
  sim.triggerJump(idleInput); // Dipole Pull!
  for (let i = 0; i < 6; i++) sim.step(1 / 60, idleInput);
  assert.ok(sim.player.x > bodyXBefore + 30, 'Magnet M-11 [Space] Pull must pull Nova body closer to Magnet');
  assert.ok(crate.x > crateXBefore + 8, 'Magnet M-11 [Space] Pull must pull nearby Gravity Crate');
  sim.hackActionCd = 0;
  sim.triggerDash(idleInput); // Dipole Repulse Blast!
  assert.equal(sim.tiles[11][14], TileType.AIR, 'Magnet M-11 [Shift] Repulse Blast must shatter nearby Cracked Wall');
  sim.triggerHack(idleInput); // Eject

  // 3. Lens L-14: 2-bounce Refracted Cyan Prism Laser reflects off solid ceiling to shatter Cracked Wall at (20,7)
  sim.hackCooldown = 0;
  sim.player.x = lens.x - 100;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  lens.hackStunTimer = 0;
  lens.state = 'overheat';
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, lens.id, 'Must hack Lens L-14 during overheat cyan window');
  // Aim up-right so ray bounces off ceiling row 2 and reflects down-right through (20,7)!
  lens.aimAngle = -Math.atan2(4.2, 1.5);
  sim.hackActionCd = 0;
  sim.triggerDash(idleInput);
  assert.ok(sim.hackBeams.length > 0 && sim.hackBeams[0].segments.length >= 2, 'Lens L-14 must fire a multi-bounce prism beam');
  assert.equal(sim.tiles[7][20], TileType.AIR, 'Lens L-14 bounced Cyan Prism Laser must shatter Cracked Wall after ceiling reflection');
  sim.triggerHack(idleInput); // Eject

  // 4. Glaive R-29: Friendly Cyan Boomerang curves along arc to shatter Cracked Wall at (25,11) & returns cleanly
  sim.hackCooldown = 0;
  sim.player.x = glaive.x - 100;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  glaive.state = 'stun';
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, glaive.id, 'Must hack Glaive R-29 during stun cyan window');
  glaive.facing = 1;
  sim.hackActionCd = 0;
  sim.triggerDash({ ...idleInput, right: true });
  assert.equal(glaive.glaiveBoomerangs.length, 1, 'Hacked Glaive R-29 must launch a friendly cyan boomerang');
  assert.equal(glaive.glaiveBoomerangs[0].isCyan, true, 'Hacked Glaive boomerang must be cyan');
  for (let i = 0; i < 85; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.tiles[11][25], TileType.AIR, 'Hacked Glaive Cyan Boomerang must shatter Cracked Wall along its arc');
  assert.equal(glaive.glaiveBoomerangs.length, 0, 'Hacked Glaive Cyan Boomerang must return cleanly to R-29');
  sim.triggerHack(idleInput); // Eject

  // 5. Cutter C-13: Cyan Saw Slash slices Cracked Wall at (34,11) & damages hostile Sentinel!
  sim.hackCooldown = 0;
  sim.player.x = cutter.x - 110;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  cutter.hackStunTimer = 0;
  cutter.state = 'overheat';
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, cutter.id, 'Must hack Cutter C-13 during overheat cyan window');
  cutter.x = 32.5 * 64;
  cutter.facing = 1;
  sentinel.x = cutter.x + 70;
  sentinel.y = cutter.y;
  sentinel.vx = 0;
  sim.hackActionCd = 0;
  sim.triggerDash({ ...idleInput, right: true });
  for (let i = 0; i < 24; i++) sim.step(1 / 60, idleInput);
  assert.equal(sentinel.alive, false, 'Hacked Cutter C-13 Cyan Saw Slash must neutralize hostile Sentinel');
  assert.equal(sim.tiles[11][34], TileType.AIR, 'Hacked Cutter C-13 Cyan Saw Slash must slice through Cracked Wall');
});

test('Neural Hack [H] Wave 4: 22s battery, brief link flash, Drone D-02 cyan cannon, Lens L-14 steerable photovoltaic laser powering gates, Coil W-15 Hyper Harpoon, and Horizon Z-22 Gravity Lift & Surge', () => {
  const lvl = createEmptyLevel('Neural Hack Wave 4 Arena', 4, 42, 14);
  for (let c = 1; c < 41; c++) lvl.tiles[12][c] = TileType.SOLID;
  for (let c = 1; c < 41; c++) lvl.tiles[2][c] = TileType.SOLID;
  // Cracked wall for Drone D-02 cannon at (9,8)
  lvl.tiles[8][9] = TileType.CRACK;
  // Unpowered Electric Gate at (17,7) to be remotely energized by Lens L-14 photovoltaic laser
  lvl.tiles[7][17] = TileType.E_GATE;
  // Cracked wall for Coil W-15 Hyper Harpoon at (25,9)
  lvl.tiles[9][25] = TileType.CRACK;
  // Cracked wall for Horizon Z-22 Singularity Surge at (36,11)
  lvl.tiles[11][36] = TileType.CRACK;
  lvl.abilities.hacking = true;
  lvl.entities = [
    { id: 'sp', kind: 'spawn', col: 2, row: 11 },
    { id: 'ex', kind: 'exit', col: 40, row: 11 },
    { id: 'd1', kind: 'drone', col: 5, row: 8 },
    { id: 'l1', kind: 'lens', col: 14, row: 8 },
    { id: 'w1', kind: 'coil', col: 22, row: 9 },
    { id: 'sn1', kind: 'sentinel', col: 26, row: 9 },
    { id: 'z1', kind: 'horizon', col: 34, row: 10 },
    { id: 'cr1', kind: 'crate', col: 33, row: 11 },
    { id: 'sn2', kind: 'sentinel', col: 35, row: 11 },
  ];

  const sim = new GameSimulation(lvl);
  const drone = sim.enemies.find((e) => e.kind === 'drone')!;
  const lens = sim.enemies.find((e) => e.kind === 'lens')!;
  const coil = sim.enemies.find((e) => e.kind === 'coil')!;
  const horizon = sim.enemies.find((e) => e.kind === 'horizon')!;
  const sentinels = sim.enemies.filter((e) => e.kind === 'sentinel');
  const snCoil = sentinels[0];
  const snHorizon = sentinels[1];
  const crate = sim.crates[0];

  // 1. 22s battery + brief link visual flash (0.85s -> 0) + Drone D-02 Cyan Plasma Cannon
  assert.equal(sim.hackMaxBattery, 22.0, 'Neural Hack battery duration must be upgraded to 22s');
  sim.player.x = drone.x - 70;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  drone.hackCyanWindowTimer = 1.0;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, drone.id, 'Must hack Drone D-02 during cyan window');
  assert.ok(sim.hackLinkVisualTimer >= 0.8, 'Link visual flash must trigger briefly on hijack');
  assert.equal(sim.hackBattery, 22.0, 'Initial hack battery must start at 22s');
  // Fire Drone D-02 Cyan Plasma Shot straight right toward CRACK wall at (9,8)
  drone.aimAngle = 0;
  drone.facing = 1;
  sim.hackActionCd = 0;
  sim.triggerDash({ ...idleInput, right: true });
  assert.ok(
    sim.hackBolts.some((b) => b.label === 'D-02 CYAN CANNON'),
    'Drone D-02 must fire a real D-02 CYAN CANNON projectile'
  );
  // Step 1.0s: bolt shatters distant CRACK wall AND link visual flash finishes fading to 0
  for (let i = 0; i < 60; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.tiles[8][9], TileType.AIR, 'Drone D-02 Cyan Plasma Cannon must shatter distant Cracked Wall');
  assert.equal(sim.hackLinkVisualTimer, 0, 'Link visual flash must completely disappear after ~0.85s');
  sim.triggerHack(idleInput); // Eject

  // 2. Lens L-14: sustained 1.6s steerable photovoltaic prism beam sweeps with WASD and powers Electric Gate at (17,7)
  sim.hackCooldown = 0;
  sim.player.x = lens.x - 90;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  lens.hackStunTimer = 0;
  lens.state = 'overheat';
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, lens.id, 'Must hack Lens L-14 during overheat cyan window');
  const gateIdx = 7 * sim.level.cols + 17;
  assert.equal(sim.powered[gateIdx], 0, 'Electric Gate at (17,7) must start unpowered');
  // Aim up-right directly across (17,7)
  lens.aimAngle = Math.atan2(7.5 * 64 - lens.y, 17.5 * 64 - lens.x);
  const angleBeforeSteer = lens.aimAngle;
  sim.hackActionCd = 0;
  sim.triggerDash(idleInput); // Ignite sustained photovoltaic beam
  assert.equal(lens.state, 'fire', 'Lens L-14 must enter sustained fire state');
  assert.ok(lens.timer >= 1.5, 'Lens L-14 sustained photovoltaic beam must last ~1.6s');
  assert.equal(sim.powered[gateIdx], 1, 'Lens L-14 photovoltaic beam must remotely energize touched Electric Gate');
  // While firing, holding down steers aimAngle in real time while Lens anchors in place (vx === 0)
  sim.step(1 / 60, { ...idleInput, down: true });
  assert.equal(lens.vx, 0, 'Lens L-14 must anchor in place while steering live beam');
  assert.ok(lens.aimAngle > angleBeforeSteer, 'WASD must smoothly steer Lens L-14 live beam angle');
  sim.triggerHack(idleInput); // Eject

  // 3. Coil W-15: Hyper Harpoon pierces Cracked Wall at (25,9) and neutralizes hostile Sentinel
  sim.hackCooldown = 0;
  sim.player.x = coil.x - 90;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  coil.state = 'anchored';
  coil.hackStunTimer = 0;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, coil.id, 'Must hack Coil W-15 during anchored cyan window');
  coil.strikeAngle = 0; // Aim right through (25,9) and snCoil
  snCoil.x = 26.5 * 64;
  snCoil.y = coil.y;
  snCoil.vx = 0;
  snCoil.vy = 0;
  sim.hackActionCd = 0;
  sim.triggerDash({ ...idleInput, right: true });
  assert.equal(coil.state, 'strike', 'Coil W-15 must launch into Hyper Harpoon strike state');
  for (let i = 0; i < 30; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.tiles[9][25], TileType.AIR, 'Coil W-15 Hyper Harpoon must pierce and shatter Cracked Wall');
  assert.equal(snCoil.alive, false, 'Coil W-15 Hyper Harpoon must neutralize hostile Sentinel in its path');
  sim.triggerHack(idleInput); // Eject

  // 4. Horizon Z-22: [Space] Gravity Lift floats Nova body & Crate; [Shift] Singularity Surge shatters CRACK wall & damages Sentinel
  sim.hackCooldown = 0;
  sim.player.x = horizon.x - 100;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  snHorizon.x = horizon.x + 220;
  snHorizon.hackCyanWindowTimer = 0;
  horizon.state = 'active';
  horizon.horizonGateLockedTimer = 0;
  horizon.hackStunTimer = 0;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, horizon.id, 'Must hack Horizon Z-22 when its Cyan Slingshot Gate is open');
  const novaYBefore = sim.player.y;
  const crateYBefore = crate.y;
  sim.hackActionCd = 0;
  sim.triggerJump(idleInput); // [Space] Gravity Lift!
  for (let i = 0; i < 8; i++) sim.step(1 / 60, idleInput);
  assert.ok(sim.player.y < novaYBefore - 10, 'Horizon Z-22 [Space] Gravity Lift must lift Nova body upward');
  assert.ok(crate.y < crateYBefore - 8, 'Horizon Z-22 [Space] Gravity Lift must float nearby Gravity Crate');
  // Position snHorizon near Horizon and trigger [Shift] Singularity Surge
  snHorizon.x = horizon.x + 70;
  snHorizon.y = horizon.y;
  snHorizon.vx = 0;
  sim.hackActionCd = 0;
  sim.triggerDash(idleInput); // [Shift] Singularity Surge!
  assert.equal(sim.tiles[11][36], TileType.AIR, 'Horizon Z-22 [Shift] Singularity Surge must shatter nearby Cracked Wall');
  assert.equal(snHorizon.alive, false, 'Horizon Z-22 [Shift] Singularity Surge must neutralize nearby hostile Sentinel');
  sim.triggerHack(idleInput); // Eject
});

test('Neural Hack [H] Wave 5: Shield SH-05 Aegis Bulwark/Mirror/Anti-Spike Platform, Jumper J-04 hop-move & extra leap, Glaive R-29 jump & hold-charge distance, and Dredge D-30 ceiling breach', () => {
  const lvl = createEmptyLevel('Neural Hack Wave 5 Arena', 4, 42, 14);
  for (let c = 1; c < 41; c++) {
    lvl.tiles[12][c] = TileType.SOLID;
    lvl.tiles[3][c] = TileType.SOLID;
  }
  // Bed of spikes at (6,11) under Shield SH-05 platform test
  lvl.tiles[11][6] = TileType.SPIKE;
  lvl.abilities.hacking = true;
  lvl.entities = [
    { id: 'sp', kind: 'spawn', col: 3, row: 11 },
    { id: 'ex', kind: 'exit', col: 40, row: 11 },
    { id: 'sh1', kind: 'shield', col: 6, row: 11 },
    { id: 'j1', kind: 'jumper', col: 14, row: 11 },
    { id: 'g1', kind: 'glaive', col: 22, row: 11, rotation: 0 },
    { id: 'dr1', kind: 'dredge', col: 34, row: 11, rotation: 0 },
  ];

  const sim = new GameSimulation(lvl);
  const shield = sim.enemies.find((e) => e.kind === 'shield')!;
  const jumper = sim.enemies.find((e) => e.kind === 'jumper')!;
  const glaive = sim.enemies.find((e) => e.kind === 'glaive')!;
  const dredge = sim.enemies.find((e) => e.kind === 'dredge')!;

  // 1. Shield SH-05: Deploy 14s Aegis Bulwark over spikes -> Nova stands safely on top + reflects hostile shot!
  sim.player.x = shield.x - 80;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  shield.hackCyanWindowTimer = 1.0;
  shield.facing = 1;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, shield.id, 'Must hack Shield SH-05');
  // Park Shield right over the spike tile at col 6 and eject [H] to deploy 14s Aegis Bulwark!
  shield.x = 6.5 * 64;
  shield.y = 12 * 64 - 22;
  sim.triggerHack(idleInput); // Eject -> deploys 14s Aegis Bulwark!
  assert.ok(shield.shieldBulwarkTimer >= 13.9, 'Ejecting Shield SH-05 must deploy 14s Aegis Bulwark');
  assert.equal(shield.hackStunTimer, 0, 'Deployed Shield SH-05 must stay active in Bulwark mode, not stunned');

  // Place Nova right above Shield's armored deck over the spikes -> Nova lands safely & takes 0 spike damage!
  const hpBefore = sim.player.hp;
  sim.player.x = shield.x;
  sim.player.y = shield.y - 24 - sim.player.h * 0.5 - 2;
  sim.player.vy = 20;
  for (let i = 0; i < 8; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.player.grounded, true, 'Nova must stand solidly on Deployed Shield SH-05 armored top deck');
  assert.equal(sim.player.hp, hpBefore, 'Nova standing on Deployed Shield SH-05 over floor spikes must take 0 spike damage');

  // Fire a hostile projectile straight toward Deployed Shield -> Shield reflects it into a friendly Cyan Mirror Bolt!
  sim.projectiles.push({
    x: shield.x + 36,
    y: shield.y,
    vx: -480,
    vy: 0,
    life: 2.0,
    radius: 7,
  });
  sim.step(1 / 60, idleInput);
  assert.equal(sim.projectiles.length, 0, 'Deployed Shield SH-05 must intercept incoming hostile projectile');
  assert.ok(
    sim.hackBolts.some((b) => b.label === 'SH-05 AEGIS MIRROR' && b.vx > 500),
    'Deployed Shield SH-05 must reflect hostile projectile back as friendly SH-05 AEGIS MIRROR cyan bolt'
  );

  // 2. Jumper J-04: Hop-to-move on A/D + Extra-High Hyper Spring Leap on ability
  sim.hackCooldown = 0;
  sim.player.x = jumper.x - 90;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  jumper.y = 12 * 64 - 22;
  jumper.vy = 0;
  jumper.timer = 0;
  jumper.hackCyanWindowTimer = 1.0;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, jumper.id, 'Must hack Jumper J-04');
  // Holding right on ground automatically triggers a rhythmic movement hop!
  sim.step(1 / 60, { ...idleInput, right: true });
  assert.ok(jumper.vy < -250 && jumper.vy > -450, `Jumper J-04 must hop when moving with A/D (got vy=${jumper.vy})`);
  // Pressing its ability launches an EXTRA-HIGH Hyper Spring Leap!
  sim.hackActionCd = 0;
  sim.triggerDash({ ...idleInput, right: true });
  assert.ok(jumper.vy <= -800, `Jumper J-04 ability must launch Extra-High Hyper Leap (got vy=${jumper.vy})`);
  sim.triggerHack(idleInput); // Eject

  // 3. Glaive R-29: [Space] Jump + Hold [Shift] to charge boomerang distance + W/S live curve steering
  sim.hackCooldown = 0;
  sim.player.x = glaive.x - 90;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  glaive.y = 12 * 64 - 20;
  glaive.vy = 0;
  glaive.facing = 1;
  glaive.state = 'stun';
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, glaive.id, 'Must hack Glaive R-29');
  // [Space] Jump!
  sim.triggerJump(idleInput);
  assert.ok(glaive.vy <= -500, `Glaive R-29 [Space] must jump upward (got vy=${glaive.vy})`);
  // Short hold [Shift] -> short boomerang throw
  sim.hackActionCd = 0;
  sim.triggerDash({ ...idleInput, dashHeld: true });
  sim.step(1 / 60, { ...idleInput, dashHeld: true });
  sim.step(1 / 60, { ...idleInput, dashHeld: false }); // Release quickly!
  assert.equal(glaive.glaiveBoomerangs.length, 1, 'Releasing [Shift] must throw charged boomerang');
  const shortDist = Math.abs(glaive.glaiveBoomerangs[0].apexX - glaive.glaiveBoomerangs[0].startX);
  // Steer live mid-flight with up: true
  const apexYBeforeSteer = glaive.glaiveBoomerangs[0].apexY;
  sim.step(1 / 60, { ...idleInput, up: true });
  assert.ok(
    glaive.glaiveBoomerangs[0].apexY < apexYBeforeSteer,
    'Holding W/Up mid-flight must steer Glaive boomerang trajectory upward'
  );
  // Full hold [Shift] -> long boomerang throw (much farther than short tap!)
  glaive.glaiveBoomerangs = [];
  sim.hackActionCd = 0;
  sim.triggerDash({ ...idleInput, dashHeld: true });
  for (let i = 0; i < 55; i++) sim.step(1 / 60, { ...idleInput, dashHeld: true });
  assert.ok(glaive.glaiveCharge >= 0.95, 'Holding [Shift] must charge Glaive boomerang to near 100%');
  sim.step(1 / 60, { ...idleInput, dashHeld: false }); // Release at full charge!
  assert.equal(glaive.glaiveBoomerangs.length, 1, 'Releasing full-charge [Shift] must throw long boomerang');
  const longDist = Math.abs(glaive.glaiveBoomerangs[0].apexX - glaive.glaiveBoomerangs[0].startX);
  assert.ok(
    longDist > shortDist + 240,
    `Full-charge Glaive boomerang (${longDist.toFixed(0)}px) must fly much farther than quick tap (${shortDist.toFixed(0)}px)`
  );
  sim.triggerHack(idleInput); // Eject

  // 4. Dredge D-30: Breach up into the ceiling (surface 1 -> -1), swim upside-down, then breach back down to floor!
  sim.hackCooldown = 0;
  sim.player.x = dredge.x - 90;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  dredge.surface = 1;
  dredge.dredgeSurfaceY = 12 * 64;
  dredge.y = dredge.dredgeSurfaceY + 8;
  dredge.hackCyanWindowTimer = 1.0;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, dredge.id, 'Must hack Dredge D-30');
  // Press W (up) on floor -> breaches upward straight into the solid ceiling at row 3!
  sim.step(1 / 60, { ...idleInput, up: true });
  assert.equal(dredge.state, 'breach', 'Pressing W on floor must launch Dredge D-30 upward toward ceiling');
  for (let i = 0; i < 80; i++) sim.step(1 / 60, idleInput);
  assert.equal(dredge.surface, -1, 'Dredge D-30 must plunge into solid ceiling (surface === -1)');
  assert.equal(dredge.state, 'swim', 'Dredge D-30 must transition to upside-down ceiling swim');
  assert.equal(dredge.dredgeSurfaceY, 4 * 64, 'Dredge D-30 ceiling surface Y must lock onto row 3 underside');
  // Press S (down) on ceiling -> breaches back down into the floor!
  sim.step(1 / 60, { ...idleInput, down: true });
  for (let i = 0; i < 80; i++) sim.step(1 / 60, idleInput);
  assert.equal(dredge.surface, 1, 'Pressing S in ceiling must breach Dredge D-30 back down into the floor');
  sim.triggerHack(idleInput); // Eject
});

test('Neural Hack [H] Wave 6: Choice B collectible orbit/relay/delivery/anti-loss, hacked [C] switches & [G] electric tubes, deployed Shield pressure plate, and asymmetric heavy vs light crate pushing', () => {
  const lvl = createEmptyLevel('Neural Hack Wave 6 World Interaction Arena', 4, 36, 14);
  for (let c = 1; c < 35; c++) {
    lvl.tiles[12][c] = TileType.SOLID;
  }
  lvl.abilities.hacking = true;
  // Power Switch at (10, 11) and Electric Tube (straight) at (13, 11)
  lvl.wires[11][10] = WireType.SWITCH;
  lvl.wires[11][13] = WireType.TUBE_STRAIGHT;
  lvl.entities = [
    { id: 'sp', kind: 'spawn', col: 3, row: 11 },
    { id: 'ex', kind: 'exit', col: 34, row: 11 },
    { id: 'd1', kind: 'drone', col: 6, row: 10 },
    { id: 'k1', kind: 'key', col: 8, row: 10 },
    { id: 's1', kind: 'shard', col: 9, row: 10 },
    { id: 's2', kind: 'shard', col: 16, row: 10 },
    { id: 'sh1', kind: 'shield', col: 20, row: 11 },
    { id: 'p1', kind: 'plate', col: 21, row: 11 },
    { id: 'c1', kind: 'crate', col: 27, row: 11 },
  ];

  const sim = new GameSimulation(lvl);
  const drone = sim.enemies.find((e) => e.kind === 'drone')!;
  const shield = sim.enemies.find((e) => e.kind === 'shield')!;
  const keyItem = sim.collectibles.find((c) => c.kind === 'key')!;
  const shard1 = sim.collectibles.find((c) => c.kind === 'shard' && c.originX < 12 * 64)!;
  const shard2 = sim.collectibles.find((c) => c.kind === 'shard' && c.originX > 12 * 64)!;
  const plate = sim.plates[0];
  const crate = sim.crates[0];

  // 1. Choice B Collectible Orbit, Relay Drop on [H], Auto-Delivery near Nova, & Anti-Loss Safety
  sim.player.x = 3.5 * 64;
  sim.player.y = 12 * 64 - sim.player.h * 0.5;
  drone.x = 5.5 * 64;
  drone.y = 10.5 * 64;
  drone.hackCyanWindowTimer = 1.0;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, drone.id, 'Must hack Drone D-02');

  // Fly Drone right over key & shard1 (far from Nova at col 3.5)
  drone.x = keyItem.x;
  drone.y = keyItem.y;
  sim.step(1 / 60, idleInput);
  assert.equal(keyItem.carriedByEnemyId, drone.id, 'Hacked Drone must pick up Key into cyan trailing orbit');
  assert.equal(sim.keysHeld, 0, 'Choice B: Key must NOT credit Nova until delivered');

  drone.x = shard1.x;
  drone.y = shard1.y;
  sim.step(1 / 60, idleInput);
  assert.equal(shard1.carriedByEnemyId, drone.id, 'Hacked Drone must also carry Shard in orbit chain');

  // Eject [H] far from Nova -> relay drop neatly in place!
  const dropX = drone.x;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, null, 'Ejecting must return control to Nova');
  assert.equal(keyItem.carriedByEnemyId, null, 'Relay drop must release Key cleanly in place');
  assert.equal(keyItem.collected, false, 'Relay-dropped Key must remain uncollected on the field');
  assert.ok(Math.abs(keyItem.x - dropX) < 80, 'Relay-dropped Key must stay near Drone drop spot');

  // Re-hack Drone, scoop Key & Shard1 back up, and bring them within <= 94px of Nova for auto-delivery!
  sim.hackCooldown = 0;
  sim.player.x = drone.x - 160;
  drone.hackStunTimer = 0;
  drone.hackCyanWindowTimer = 1.0;
  sim.triggerHack(idleInput);
  drone.x = keyItem.x;
  drone.y = keyItem.y;
  sim.step(1 / 60, idleInput);
  drone.x = shard1.x;
  drone.y = shard1.y;
  sim.step(1 / 60, idleInput);
  assert.equal(keyItem.carriedByEnemyId, drone.id, 'Re-hacked Drone must scoop relay-dropped Key');

  // Approach Nova within 94px -> auto-delivery arc into Nova!
  drone.x = sim.player.x + 60;
  drone.y = sim.player.y - 10;
  for (let i = 0; i < 40; i++) sim.step(1 / 60, idleInput);
  assert.equal(keyItem.collected, true, 'Approaching Nova must auto-deliver carried Key');
  assert.equal(shard1.collected, true, 'Approaching Nova must auto-deliver carried Shard');
  assert.equal(sim.keysHeld, 1, 'Nova must receive the delivered Key');
  assert.equal(sim.getHudSnapshot().shardsCollected, 1, 'Nova must receive the delivered Shard');

  // 2. Hacked [C] Power Switch Toggle + [G] Electric Tube Grab, [C] Rotate, [G] Snap-Place
  const swIdx = 11 * sim.level.cols + 10;
  drone.x = 10.5 * 64;
  drone.y = 11.5 * 64;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.nearSwitchIdx, swIdx, 'Hacked Drone must detect nearby Power Switch');
  sim.triggerInteract();
  assert.equal(sim.activeSwitches.has(swIdx), true, 'Hacked Drone [C] must toggle Power Switch ON');

  // Grab Electric Tube at (13, 11), rotate it with [C], and snap-place it!
  drone.x = 13.5 * 64;
  drone.y = 11.5 * 64;
  drone.facing = 1;
  sim.step(1 / 60, idleInput);
  const grabbed = sim.triggerGrabOrPlaceTube();
  assert.equal(grabbed, true, 'Hacked Drone [G] must grab nearby Electric Tube');
  assert.equal(sim.wires[11][13], WireType.NONE, 'Grabbed Electric Tube cell must become empty');
  assert.ok(sim.player.carriedTube !== null, 'Carried Electric Tube must attach to active hacked Drone');
  const rotBefore = sim.player.carriedTube!.rotation;
  sim.triggerInteract(); // [C] Rotate carried tube!
  assert.equal(sim.player.carriedTube!.rotation, (rotBefore + 1) % 4, 'Hacked Drone [C] must rotate carried Electric Tube');
  // Move to (14, 11) and place at ghost cell
  drone.x = 14.5 * 64;
  drone.y = 11.5 * 64;
  sim.step(1 / 60, idleInput);
  assert.ok(sim.player.tubeGhost?.valid, 'Hacked Drone must project a valid snap ghost cell');
  const targetRow = sim.player.tubeGhost!.row;
  const targetCol = sim.player.tubeGhost!.col;
  const placed = sim.triggerGrabOrPlaceTube();
  assert.equal(placed, true, 'Hacked Drone [G] must snap-place carried Electric Tube');
  assert.equal(sim.wires[targetRow][targetCol], WireType.TUBE_STRAIGHT, 'Placed Electric Tube must appear at target cell');

  // Anti-loss check: Drone picks up shard2, moves away, and gets destroyed -> shard2 returns to origin!
  drone.x = shard2.x;
  drone.y = shard2.y;
  sim.step(1 / 60, idleInput);
  assert.equal(shard2.carriedByEnemyId, drone.id, 'Drone must carry shard2');
  drone.x = shard2.originX + 180;
  sim.step(1 / 60, idleInput);
  drone.alive = false;
  sim.step(1 / 60, idleInput);
  assert.equal(shard2.carriedByEnemyId, null, 'Anti-loss: dead carrier must release carried item');
  assert.equal(shard2.x, shard2.originX, 'Anti-loss: lost carrier item must return to originX');
  assert.equal(shard2.y, shard2.originY, 'Anti-loss: lost carrier item must return to originY');

  // 3. Asymmetric Heavy vs Light Crate Push (Light Drone cannot push heavy crate; Heavy Shield pushes it!)
  const crateXStart = crate.x;
  drone.alive = true;
  drone.hp = drone.maxHp;
  drone.hackStunTimer = 0;
  drone.hackCyanWindowTimer = 1.0;
  sim.hackCooldown = 0;
  sim.player.x = crate.x - 160;
  drone.x = crate.x - crate.w * 0.5 - 12;
  drone.y = crate.y;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, drone.id, 'Must re-hack Drone for light-vs-heavy crate test');
  for (let i = 0; i < 15; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.ok(
    Math.abs(crate.x - crateXStart) < 2,
    `Light Drone D-02 must NOT push heavy crate (moved ${(crate.x - crateXStart).toFixed(1)}px)`
  );
  sim.triggerHack(idleInput); // Eject Drone

  // Now hack Heavy Shield SH-05 and push the same crate!
  sim.hackCooldown = 0;
  shield.x = crate.x - crate.w * 0.5 - 24;
  shield.y = 12 * 64 - 22;
  shield.vx = 0;
  shield.vy = 0;
  shield.state = 'active';
  sim.player.x = shield.x - 90;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, shield.id, 'Must hack Heavy Shield SH-05');
  for (let i = 0; i < 20; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.ok(
    crate.x > crateXStart + 8,
    `Heavy Shield SH-05 must push heavy crate rightward (moved ${(crate.x - crateXStart).toFixed(1)}px)`
  );

  // 4. Deployed Shield SH-05 holding down a Pressure Plate even after ejecting [H]!
  const plateX = (plate.col + 0.5) * 64;
  const plateY = (plate.row + 1) * 64;
  shield.x = plateX;
  shield.y = plateY - 22;
  sim.player.x = plateX - 180;
  sim.triggerHack(idleInput); // Eject -> deploys 14s Aegis Bulwark right on the pressure plate!
  assert.ok(shield.shieldBulwarkTimer > 12, 'Ejecting Shield SH-05 must deploy 14s Aegis Bulwark');
  sim.step(1 / 60, idleInput);
  assert.equal(plate.pressed, true, 'Deployed Shield SH-05 Aegis Bulwark must hold Pressure Plate pressed');
});

test('Neural Hack [H] Wave 6 follow-up: mouse tube drag/rotate around hacked Drone, turret/alarm restriction, and grounded hacked units on ONEWAY & BRIDGE_DECK', () => {
  const lvl = createEmptyLevel('Hacked Mouse Tube & Semi-Solid Platforms', 4, 30, 14);
  for (let c = 1; c < 29; c++) {
    lvl.tiles[12][c] = TileType.SOLID;
  }
  lvl.rotations ??= Array.from({ length: lvl.rows }, () => Array(lvl.cols).fill(0));
  lvl.tiles[9][18] = TileType.ONEWAY;
  lvl.rotations[9][18] = 0;
  lvl.tiles[9][19] = TileType.BRIDGE_DECK;
  lvl.rotations[9][19] = 0;
  lvl.wires[9][22] = WireType.TUBE_STRAIGHT;
  lvl.abilities.hacking = true;
  lvl.entities = [
    { id: 'sp', kind: 'spawn', col: 2, row: 11 },
    { id: 'ex', kind: 'exit', col: 28, row: 11 },
    { id: 'dr', kind: 'drone', col: 22, row: 9 },
    { id: 'tu', kind: 'turret', col: 4, row: 11 },
    { id: 'sh', kind: 'shield', col: 18, row: 8 },
    { id: 'gl', kind: 'glaive', col: 19, row: 8 },
  ];

  const sim = new GameSimulation(lvl);
  const drone = sim.enemies.find((e) => e.kind === 'drone')!;
  const turret = sim.enemies.find((e) => e.kind === 'turret')!;
  const shield = sim.enemies.find((e) => e.kind === 'shield')!;
  const glaive = sim.enemies.find((e) => e.kind === 'glaive')!;

  // Grounded hacked units (Shield & Glaive) must land on ONEWAY and BRIDGE_DECK instead of falling through
  shield.x = 18.5 * 64;
  shield.y = 8.4 * 64;
  shield.vx = 0;
  shield.vy = 0;
  shield.state = 'active';
  shield.hackCyanWindowTimer = 1.0;
  sim.player.x = shield.x - 40;
  sim.player.y = shield.y;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, shield.id);
  for (let i = 0; i < 30; i++) sim.step(1 / 60, idleInput);
  assert.ok(
    Math.abs(shield.y - (9 * 64 - 22)) < 2,
    `Hacked Shield must stand cleanly on ONEWAY platform (y=${shield.y.toFixed(1)}, expected=${9 * 64 - 22})`
  );
  sim.triggerHack(idleInput);

  sim.hackCooldown = 0;
  glaive.x = 19.5 * 64;
  glaive.y = 8.4 * 64;
  glaive.vy = 0;
  glaive.hackCyanWindowTimer = 1.0;
  sim.player.x = glaive.x + 24;
  sim.player.y = glaive.y;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, glaive.id);
  for (let i = 0; i < 30; i++) sim.step(1 / 60, idleInput);
  assert.ok(
    Math.abs(glaive.y - (9 * 64 - 20)) < 2,
    `Hacked Glaive must stand cleanly on BRIDGE_DECK platform (y=${glaive.y.toFixed(1)}, expected=${9 * 64 - 20})`
  );
  sim.triggerHack(idleInput);

  // Stationary Turret cannot grab Electric Tubes by key or mouse
  sim.hackCooldown = 0;
  turret.hackCyanWindowTimer = 1.0;
  sim.player.x = turret.x - 40;
  sim.player.y = turret.y;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, turret.id);
  assert.equal(sim.triggerGrabOrPlaceTube(), false);
  sim.wires[11][4] = WireType.TUBE_STRAIGHT;
  assert.equal(sim.startMouseTubeDrag(4, 11), false, 'Turret must not mouse-drag Electric Tubes');
  sim.wires[11][4] = WireType.NONE;
  sim.triggerHack(idleInput);

  // Hacked Drone far from Nova (> 1000px away!) can mouse-rotate & mouse-drag an Electric Tube around itself
  sim.hackCooldown = 0;
  drone.x = 22.5 * 64;
  drone.y = 9.5 * 64;
  drone.hackCyanWindowTimer = 1.0;
  sim.player.x = drone.x - 90;
  sim.player.y = drone.y;
  sim.triggerHack(idleInput);
  assert.equal(sim.hackedEnemyId, drone.id);
  sim.player.x = 2.5 * 64;
  sim.player.y = 11.5 * 64;
  assert.equal(sim.rotateTubeAtWorldCell(22, 9), true, 'Right-click must rotate tube within hacked Drone reach even far from Nova');
  assert.equal(sim.startMouseTubeDrag(22, 9), true, 'Mouse drag must start on tube within hacked Drone reach');
  sim.updateMouseTubeDrag(23, 9);
  assert.ok(sim.player.tubeGhost?.valid, 'Mouse drag ghost must evaluate distance from hacked Drone, not Nova');
  assert.equal(sim.endMouseTubeDrag(23, 9), true, 'Mouse drag drop must place tube near hacked Drone');
  assert.equal(sim.wires[9][23], WireType.TUBE_STRAIGHT);
});

test('Metroidvania Continuous World Studio: starter world validates, border carving auto-syncs, createAdjacentConnectedRoom & World JSON round-trip', () => {
  const starter = createStarterWorld();
  const starterErrors = validateWorld(starter).filter((i) => i.severity === 'error');
  assert.equal(starterErrors.length, 0, `Starter world must have zero validation errors: ${JSON.stringify(starterErrors)}`);
  assert.equal(starter.rooms.length, 3);
  assert.ok(starter.cutscenes.length >= 2);

  // Open passages exist between Room 1 <-> Room 2 and Room 2 <-> Room 3 without any door entities!
  const spans = computeWorldConnections(starter);
  assert.equal(spans.length, 2, 'Starter world must have 2 continuous border openings');
  assert.ok(spans.every((s) => s.openCount >= 4 && s.oneSidedCount === 0));
  assert.equal(starter.rooms.some((r) => r.level.entities.some((e) => e.kind === 'room_door')), false);

  // Brush + Eyedropper support for ability_pickup + border-carve editing
  const freezeModItem = PALETTE_ITEMS.find((p) => p.id === 'ent_mod_freeze')!;
  let edited = applyBrushAt(starter.rooms[0].level, 10, 10, freezeModItem, 0, true);
  assert.equal(pickPaletteIdAt(edited, 10, 10, PALETTE_ITEMS), 'ent_mod_freeze');

  // Erasing a shared border cell in Room 1 mirrors cleanly across to Room 2 via syncCellAcrossTouchingBorder!
  edited = eraseCellAt(edited, 39, 7, true);
  assert.equal(edited.tiles[7][39], TileType.AIR);
  let syncedWorld = {
    ...starter,
    rooms: starter.rooms.map((r, i) => (i === 0 ? { ...r, level: edited } : r)),
  };
  syncedWorld = syncCellAcrossTouchingBorder(syncedWorld, starter.rooms[0].level.id, 39, 7);
  // Global row 7 corresponds to local row 11 in Room 2 (worldRow -4 + 11 = 7)
  assert.equal(syncedWorld.rooms[1].level.tiles[11][0], TileType.AIR, 'Erasing East border tile must auto-open matching West tile on touching neighbor');

  // Add a vertical shaft chamber connected seamlessly to bottom of Room 2!
  const shaft = createAdjacentConnectedRoom(syncedWorld, syncedWorld.rooms[1].level.id, 'bottom', {
    cols: 28,
    rows: 20,
    name: 'Lower Cryo Cavern',
  });
  assert.equal(shaft.world.rooms.length, 4);
  const shaftConns = computeWorldConnections(shaft.world);
  assert.ok(shaftConns.some((c) => c.sideOnA === 'bottom' && c.openCount >= 3), 'Must carve open vertical floor/ceiling shaft');
  const alignedWorld = autoAlignNeighborBorders(shaft.world, shaft.newRoomId);

  // Import existing Campaign Sector as zone & verify World JSON round-trip preserves worldCol/worldRow + media/camera cutscenes
  const withMediaScene = {
    ...alignedWorld,
    cutscenes: [
      ...alignedWorld.cutscenes,
      {
        id: 'cs_media_test',
        title: 'Cinema Vidéo Test',
        steps: [
          { id: 'ms_1', type: 'title_card' as const, title: 'CHAPITRE II', subtitle: 'Orbital', zone: 1 as const, durationSec: 2.0 },
          { id: 'ms_2', type: 'media_video' as const, title: 'Intro MP4', url: '/cutscenes/intro.mp4', caption: 'Station Orbital' },
        ],
      },
    ],
  };
  const imported = importLevelIntoWorld(withMediaScene, CAMPAIGN_LEVELS[1]);
  assert.equal(imported.world.rooms.length, 5);
  const json = serializeWorldJson(imported.world);
  const parsed = parseWorldJson(json);
  assert.equal(parsed.ok, true, parsed.ok ? '' : parsed.error);
  if (parsed.ok) {
    assert.equal(parsed.world.rooms.length, 5);
    assert.equal(parsed.world.rooms[1].worldCol, 40);
    assert.equal(parsed.world.rooms[1].worldRow, -4);
    assert.equal(parsed.world.cutscenes.length, imported.world.cutscenes.length);
    const ms = parsed.world.cutscenes.find((c) => c.id === 'cs_media_test');
    assert.equal(ms?.steps[1].type, 'media_video');
  }
});

test('Metroidvania Continuous Runtime: seamless Hollow Knight border crossings (horizontal + vertical drop), global Y alignment, ability unlock, persistent CRACK & cutscene deltas', () => {
  const baseWorld = createStarterWorld();
  const shaftAdd = createAdjacentConnectedRoom(baseWorld, baseWorld.rooms[1].level.id, 'bottom', {
    cols: 28,
    rows: 18,
    zone: 2,
    name: 'Cryo Sub-Shaft',
  });
  const world = shaftAdd.world;
  const r1 = world.rooms[0];
  const r2 = world.rooms[1];
  const r3 = world.rooms[2];
  const r4 = world.rooms[3];

  // Start in Room 1 with only Gravity Flip enabled (dash disabled initially)
  const sim = new GameSimulation(r1.level, undefined, {
    worldMode: true,
    worldCol: r1.worldCol,
    worldRow: r1.worldRow,
    edgeNeighbors: getRoomEdgeNeighbors(world, r1.level.id),
    unlockedAbilities: { ...world.startAbilities },
    playedCutscenes: [],
  });
  assert.equal(sim.hasExit, false);
  assert.equal(sim.level.abilities.dash, false);

  // Continuous cross-seam tile solidity: col = 40 in Room 1 reads Room 2 local col 0 (floor row 12 solid, passage rows 8..11 air!)
  assert.equal(sim.isTileSolid(r1.level.cols, 12, false), true, 'Neighbor floor across seam must be solid');
  assert.equal(sim.isTileSolid(r1.level.cols, 10, false), false, 'Neighbor carved opening across seam must be passable');

  // Story Trigger fires intro cutscene once, and real in-engine choreography smoothly pans + zooms + walks Nova
  const introSt = sim.storyTriggers.find((s) => s.cutsceneId === 'cs_waking_intro')!;
  sim.player.x = introSt.x;
  sim.player.y = introSt.y;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.pendingCutsceneTrigger, 'cs_waking_intro');

  const preWalkX = sim.player.x;
  sim.setCutsceneMode(true, {
    col: 12,
    row: 9,
    zoom: 1.32,
    actorCmd: { action: 'walk', targetCol: 10, facing: 1, durationSec: 0.6 },
  });
  for (let i = 0; i < 20; i++) sim.step(1 / 60, idleInput);
  assert.ok(sim.cameraZoom > 1.15, `Cutscene camera must zoom smoothly (got ${sim.cameraZoom})`);
  assert.ok(sim.player.x > preWalkX + 20, `Cutscene actor command must walk Nova smoothly (from ${preWalkX} to ${sim.player.x})`);
  sim.setCutsceneMode(false);
  sim.cameraZoom = 1;

  // Run straight out through Room 1's open East corridor past worldW + 2 -> zero-jump zero-snap boundary crossing!
  sim.player.x = r1.level.cols * 64 - 4;
  sim.player.y = 11.5 * 64;
  sim.player.vx = 300;
  for (let i = 0; i < 4 && !sim.pendingTransition; i++) {
    sim.step(1 / 60, { ...idleInput, right: true });
  }
  assert.ok(sim.pendingTransition !== null, 'Running across open right seam must trigger seamless transition');
  assert.equal(sim.pendingTransition!.exitEdge, 'right');
  assert.equal(sim.pendingTransition!.targetRoomId, r2.level.id);

  // Load Room 2 preserving continuous global position + exact global camera (0px visual jump!)
  const tr1 = sim.pendingTransition!;
  sim.loadLevel(r2.level, false, {
    worldMode: true,
    worldCol: r2.worldCol,
    worldRow: r2.worldRow,
    edgeNeighbors: getRoomEdgeNeighbors(world, r2.level.id),
    unlockedAbilities: { ...world.startAbilities },
    playedCutscenes: ['cs_waking_intro'],
    entryEdge: 'left',
    entryGlobalX: tr1.globalX,
    entryGlobalY: tr1.globalY,
    entryCameraGlobalX: tr1.cameraGlobalX,
    entryCameraGlobalY: tr1.cameraGlobalY,
    carryOver: { hp: 5, keysHeld: 0, score: 0, vx: tr1.enterVx, vy: tr1.enterVy, gravDir: 1, facing: 1 },
  });
  assert.ok(
    Math.abs(r2.worldCol * 64 + sim.camera.x - tr1.cameraGlobalX) < 1,
    'Continuous camera must NOT snap discontinuously across room boundary'
  );
  assert.ok(
    Math.abs(r2.worldCol * 64 + sim.player.x - tr1.globalX) < 1,
    'Nova must NOT teleport horizontally across seamless room boundary'
  );
  assert.ok(
    Math.abs(sim.player.y - 15.5 * 64) < 8,
    `Global height continuity must place Nova at exact floor row in tall shaft (y=${sim.player.y}, expected=${15.5 * 64})`
  );
  for (let i = 0; i < 30; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.pendingTransition, null, 'Entry border suppression must prevent bouncing back into Room 1');

  // Also test seamless vertical drop through open bottom floor seam of Room 2 into Room 4!
  const vConn = computeWorldConnections(world).find((c) => c.roomAId === r2.level.id && c.roomBId === r4.level.id && c.sideOnA === 'bottom')!;
  sim.doorTransitionCd = 0;
  sim.player.x = (vConn.globalCol0 - r2.worldCol + 0.5) * 64;
  sim.player.y = r2.level.rows * 64 - 4;
  sim.player.vy = 420;
  for (let i = 0; i < 4 && !sim.pendingTransition; i++) {
    sim.step(1 / 60, { ...idleInput, down: true });
  }
  const tr2 = sim.pendingTransition as typeof tr1 | null;
  assert.ok(tr2 !== null, 'Falling out open floor shaft must transition seamlessly downward');
  assert.equal(tr2.exitEdge, 'bottom');
  assert.equal(tr2.targetRoomId, r4.level.id);

  // Claim Phase Dash in Room 3, return to Room 1 & shatter CRACK wall at (24, 9) permanently!
  sim.loadLevel(r3.level, false, {
    worldMode: true,
    worldCol: r3.worldCol,
    worldRow: r3.worldRow,
    edgeNeighbors: getRoomEdgeNeighbors(world, r3.level.id),
    unlockedAbilities: { ...world.startAbilities },
    playedCutscenes: ['cs_waking_intro'],
  });
  const dashMod = sim.abilityPickups.find((a) => a.abilityKey === 'dash')!;
  sim.player.x = dashMod.x;
  sim.player.y = dashMod.y;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.pendingAbilityUnlock, 'dash');

  sim.loadLevel(r1.level, false, {
    worldMode: true,
    worldCol: r1.worldCol,
    worldRow: r1.worldRow,
    edgeNeighbors: getRoomEdgeNeighbors(world, r1.level.id),
    unlockedAbilities: { ...world.startAbilities, dash: true },
    playedCutscenes: ['cs_waking_intro'],
  });
  sim.player.x = introSt.x;
  sim.player.y = introSt.y;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.pendingCutsceneTrigger, null, 'Played cutscene must not replay');

  assert.equal(sim.tiles[9][24], TileType.CRACK);
  sim.player.x = 23.3 * 64;
  sim.player.y = 9.5 * 64;
  sim.player.dashCd = 0;
  sim.triggerDash({ ...idleInput, right: true });
  for (let i = 0; i < 8; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.notEqual(sim.tiles[9][24], TileType.CRACK);

  const delta1 = sim.exportRoomDelta();
  sim.loadLevel(r1.level, false, {
    worldMode: true,
    worldCol: r1.worldCol,
    worldRow: r1.worldRow,
    edgeNeighbors: getRoomEdgeNeighbors(world, r1.level.id),
    unlockedAbilities: { ...world.startAbilities, dash: true },
    roomDelta: delta1,
    playedCutscenes: ['cs_waking_intro'],
  });
  assert.notEqual(sim.tiles[9][24], TileType.CRACK, 'Broken CRACK shortcut stays open persistently');
});

test('resizeWorldRoom keeps open passages unsealed and shifts touching neighbor rooms flush', () => {
  const world = createStarterWorld();
  const r1Before = world.rooms[0];
  const r2Before = world.rooms[1];
  const r3Before = world.rooms[2];
  const origCols = r1Before.level.cols;
  const origRows = r1Before.level.rows;

  // Widen Room 1 by +6 cols and taller by +4 rows cleanly
  const resizedWorld = resizeWorldRoom(world, r1Before.level.id, origCols + 6, origRows + 4);
  const r1After = resizedWorld.rooms.find((r) => r.level.id === r1Before.level.id)!;
  const r2After = resizedWorld.rooms.find((r) => r.level.id === r2Before.level.id)!;
  const r3After = resizedWorld.rooms.find((r) => r.level.id === r3Before.level.id)!;

  assert.equal(r1After.level.cols, origCols + 6);
  assert.equal(r1After.level.rows, origRows + 4);
  assert.equal(
    r1After.level.entities.some((e) => e.kind === 'exit'),
    false,
    'Resizing a World room must never inject an unwanted Exit portal'
  );
  // Open East passage in Room 1 (rows 8..11) must stay AIR on the new right border
  for (let row = 8; row <= 11; row++) {
    assert.equal(
      r1After.level.tiles[row][r1After.level.cols - 1],
      TileType.AIR,
      `East doorway row ${row} must remain AIR after resize (not sealed with SOLID)`
    );
  }
  // Downstream East rooms (Room 2 & Room 3) must shift flush by +6 columns with still-connected seam
  assert.equal(r2After.worldCol, r2Before.worldCol + 6);
  assert.equal(r3After.worldCol, r3Before.worldCol + 6);
  const conns = computeWorldConnections(resizedWorld);
  assert.ok(
    conns.some((c) => c.roomAId === r1After.level.id && c.roomBId === r2After.level.id && c.openCount > 0),
    'Room 1 <-> Room 2 open passage must stay aligned & open after resizing Room 1'
  );
});

test('compileWorldToContinuousPlayfield runs entire world in one real-time simulation with zero room reloads', () => {
  const world = createStarterWorld();
  const r1 = world.rooms[0];
  const r2 = world.rooms[1];
  const r3 = world.rooms[2];
  const compiled = compileWorldToContinuousPlayfield(world);

  assert.equal(compiled.regions.length, 3);
  assert.equal(compiled.startRegionId, r1.level.id);

  const sim = new GameSimulation(compiled.level, undefined, {
    worldMode: true,
    continuousWorld: compiled,
    unlockedAbilities: { ...world.startAbilities },
    playedCutscenes: [],
  });

  // Entire world shares ONE exact continuous grid: stepping right of Room 1's old edge directly enters Room 2 live!
  const reg1 = compiled.regions.find((r) => r.id === r1.level.id)!;
  const reg2 = compiled.regions.find((r) => r.id === r2.level.id)!;
  const reg3 = compiled.regions.find((r) => r.id === r3.level.id)!;

  assert.equal(sim.currentRegionId, reg1.id);
  assert.equal(sim.pendingTransition, null, 'Continuous open world never requests room reload transition');

  // Step across Room 1 -> Room 2 open corridor (global col 39 -> 41, row 11) cleanly inside ONE simulation
  sim.player.x = (reg1.localCol0 + reg1.cols - 0.5) * 64;
  sim.player.y = (reg1.localRow0 + 11.5) * 64;
  sim.player.vx = 280;
  for (let i = 0; i < 16; i++) sim.step(1 / 60, { ...idleInput, right: true });

  assert.equal(sim.pendingTransition, null, 'No loadLevel transition fires when crossing live doorway');
  assert.equal(sim.currentRegionId, reg2.id, 'Region updates seamlessly to Waking Bay — Shaft in real time');
  assert.equal(sim.level.name, r2.level.name);
  assert.equal(sim.pendingRoomChange, r2.level.id);
  assert.equal(sim.visitedRegionIds.has(reg2.id), true);

  // Enemies in Room 2 run live inside the active streaming bubble as Nova approaches!
  const r2Enemy = sim.enemies.find((e) => compiled.entityOriginRoom[e.id] === r2.level.id);
  assert.ok(r2Enemy, 'Room 2 enemies must already exist live in the single world simulation');
  assert.equal(sim.getZoneAtCell(reg3.localCol0 + 5, reg3.localRow0 + 5), r3.level.zone, 'Room 3 biome zone lookup must match Room 3');

  // Verify delta export maps broken CRACK walls back to Room 1 local cell coordinates accurately
  sim.level.abilities.dash = true;
  sim.player.x = (reg1.localCol0 + 23.3) * 64;
  sim.player.y = (reg1.localRow0 + 9.5) * 64;
  sim.player.dashCd = 0;
  sim.triggerDash({ ...idleInput, right: true });
  for (let i = 0; i < 8; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.notEqual(sim.tiles[reg1.localRow0 + 9][reg1.localCol0 + 24], TileType.CRACK);

  const exportedDeltas = sim.exportContinuousWorldDeltas();
  assert.ok(
    exportedDeltas[r1.level.id]?.brokenCrackCells.includes(9 * r1.level.cols + 24),
    'Broken CRACK cell in continuous world must map back to Room 1 local delta index'
  );

  // Re-compiling world from exported deltas keeps Room 1 CRACK shortcut open persistently
  const recompiled = compileWorldToContinuousPlayfield(world, {
    worldId: world.id,
    currentRoomId: r2.level.id,
    saveRoomId: r1.level.id,
    saveSpawnX: 160,
    saveSpawnY: 640,
    unlockedAbilities: { ...world.startAbilities, dash: true },
    hp: 5,
    maxHp: 5,
    keysHeld: 0,
    score: 0,
    elapsedTime: 10,
    visitedRoomIds: [r1.level.id, r2.level.id],
    playedCutscenes: ['cs_waking_intro'],
    roomDeltas: exportedDeltas,
    updatedAt: Date.now(),
  });
  assert.equal(recompiled.level.tiles[reg1.localRow0 + 9][reg1.localCol0 + 24], TileType.AIR);
});

test('createGrandWorld forms a complete 16-room 6-biome non-linear Citadel with zero overlaps or validation issues', () => {
  const grand = createGrandWorld();
  assert.equal(grand.rooms.length, 16);
  assert.equal(grand.startAbilities.gravityFlip, false, 'Gravity Flip [F] must be locked at start for Act I pure platforming');
  assert.equal(validateWorld(grand).length, 0, 'Grand world must have 0 errors AND 0 warnings');

  // Verify 3 consecutive rooms per biome before Final Boss
  const expectedZones = [0, 0, 0, 2, 2, 2, 3, 3, 3, 1, 1, 1, 4, 4, 4, 5];
  assert.deepEqual(
    grand.rooms.map((r) => r.level.zone),
    expectedZones,
    'Each biome keeps 3 consecutive rooms for smooth color & music continuity'
  );

  // Assert zero bounding-box overlap between all 16 rooms
  for (let i = 0; i < grand.rooms.length; i++) {
    const a = grand.rooms[i];
    for (let j = i + 1; j < grand.rooms.length; j++) {
      const b = grand.rooms[j];
      const overlaps =
        a.worldCol < b.worldCol + b.level.cols &&
        a.worldCol + a.level.cols > b.worldCol &&
        a.worldRow < b.worldRow + b.level.rows &&
        a.worldRow + a.level.rows > b.worldRow;
      assert.equal(overlaps, false, `Rooms "${a.level.name}" and "${b.level.name}" must not overlap`);
    }
  }

  // Verify all intentional touching doorways have >= 4 open seam cells & zero one-sided blocked mismatches
  const conns = computeWorldConnections(grand);
  assert.ok(conns.length >= 16, `Expected interconnected Hub+Loop doorways, got ${conns.length}`);
  for (const c of conns) {
    assert.ok(c.openCount >= 4 && c.oneSidedCount === 0, `Connection ${c.key} must be open symmetrically (open=${c.openCount}, oneSided=${c.oneSidedCount})`);
  }

  // Verify NO progression/collectible entity in any of the 16 rooms overlaps a solid or lethal tile
  const blockingOrLethal = new Set([TileType.SOLID, TileType.SPIKE, TileType.PLASMA, TileType.E_GATE, TileType.KEY_DOOR]);
  for (const wr of grand.rooms) {
    for (const ent of wr.level.entities) {
      if (['spawn', 'checkpoint', 'ability_pickup', 'key', 'shard', 'mega_shard', 'exit'].includes(ent.kind)) {
        const t = wr.level.tiles[ent.row]?.[ent.col];
        assert.equal(
          blockingOrLethal.has(t),
          false,
          `Entity ${ent.kind}(${ent.id}) in "${wr.level.name}" at (${ent.col},${ent.row}) overlaps blocking/lethal tile ${t}`
        );
      }
    }
  }

  // Compile and verify live continuous simulation, Boss HUD, and Exit gate
  const compiled = compileWorldToContinuousPlayfield(grand);
  assert.equal(compiled.regions.length, 16);
  const sim = new GameSimulation(compiled.level, undefined, {
    worldMode: true,
    continuousWorld: compiled,
    unlockedAbilities: { ...grand.startAbilities },
    playedCutscenes: [],
  });
  assert.equal(sim.hasExit, true, 'Grand world Boss Cathedral must preserve Exit portal');
  assert.ok(sim.enemies.some((e) => e.kind === 'boss'), 'Grand world must spawn Sentinel Prime Boss');
  assert.equal(sim.getHudSnapshot().boss, null, 'Boss HUD bar stays hidden while Nova is away from Boss Cathedral');

  // Verify [F] Gravity Flip is blocked at start
  sim.triggerFlip();
  assert.equal(sim.player.gravDir, 1, 'Gravity Flip [F] must not activate before Room 12 pickup');

  const bossEnt = sim.enemies.find((e) => e.kind === 'boss')!;
  sim.player.x = bossEnt.x + 200;
  sim.player.y = bossEnt.y;
  sim.step(1 / 60, idleInput);
  assert.ok(sim.getHudSnapshot().boss !== null, 'Boss HUD bar appears upon entering Sovereign Cathedral');
});

test('Orbital Citadel 16-room feasibility & anti-cheat verification across key gates, puzzles, and boss lock', () => {
  const grand = createGrandWorld();
  const compiled = compileWorldToContinuousPlayfield(grand);
  const regionOf = (id: string) => compiled.regions.find((r) => r.id === id)!;

  // 1. Check R3 North Hub climb CANNOT be jumped with single jump, but IS reachable with Double Jump
  {
    const r3 = regionOf('grand_r03_crossroads');
    const sim = new GameSimulation(compiled.level, undefined, {
      worldMode: true,
      continuousWorld: compiled,
      unlockedAbilities: { ...grand.startAbilities },
    });
    // Place Nova standing on row 20 platform inside R3; target ONEWAY row 17 is 3 tiles up (192px)
    const plat20X = (r3.localCol0 + 17.5) * TILE_SIZE;
    const plat20Y = (r3.localRow0 + 20) * TILE_SIZE - sim.player.h * 0.5;
    sim.player.x = plat20X;
    sim.player.y = plat20Y;
    sim.player.grounded = true;
    let minY = sim.player.y;
    sim.triggerJump();
    for (let f = 0; f < 45; f++) {
      sim.step(1 / 60, { ...idleInput, left: true, jumpHeld: true });
      minY = Math.min(minY, sim.player.y + sim.player.h * 0.5);
    }
    const targetTopY = (r3.localRow0 + 17) * TILE_SIZE;
    assert.ok(minY > targetTopY, `Single jump must NOT reach 3-tile Double Jump ledge (minFootY=${minY} vs ${targetTopY})`);

    // Now enable doubleJump and verify 2-step jump clears row 17 comfortably
    sim.level.abilities.doubleJump = true;
    sim.player.x = plat20X;
    sim.player.y = plat20Y;
    sim.player.vx = 0;
    sim.player.vy = 0;
    sim.player.grounded = true;
    minY = sim.player.y + sim.player.h * 0.5;
    sim.triggerJump();
    for (let f = 0; f < 65; f++) {
      if (f === 26) sim.triggerJump();
      sim.step(1 / 60, { ...idleInput, left: true, jumpHeld: true });
      minY = Math.min(minY, sim.player.y + sim.player.h * 0.5);
    }
    assert.ok(minY <= targetTopY, `Double Jump must clear 3-tile ledge (minFootY=${minY} <= ${targetTopY})`);
  }

  // 2. Check R6 Parasite + Tube + E_GATE & Escape Switch circuit
  {
    const r6 = regionOf('grand_r06_observatory');
    const sim = new GameSimulation(compiled.level, undefined, {
      worldMode: true,
      continuousWorld: compiled,
      unlockedAbilities: { ...grand.startAbilities, freeze: true, doubleJump: true },
    });
    const gateC = r6.localCol0 + 6;
    const gateR = r6.localRow0 + 30;
    assert.equal(sim.isTileSolid(gateC, gateR, false), true, 'R6 lower E_GATE must start locked');

    // Kill Wire Parasite in R6 and align rotated straight tube at (12, 31)
    for (const en of sim.enemies) {
      if (en.kind === 'parasite') en.alive = false;
    }
    sim.player.x = (r6.localCol0 + 12.5) * TILE_SIZE;
    sim.player.y = (r6.localRow0 + 31) * TILE_SIZE;
    sim.step(1 / 60, idleInput);
    sim.triggerInteract(); // rotates tube 90 deg horizontal!
    for (let f = 0; f < 75; f++) sim.step(1 / 60, idleInput);
    assert.equal(sim.isTileSolid(gateC, gateR, false), false, 'R6 E_GATE must open once Parasite cleared and Tube aligned');
  }

  // 3. Check R3 & R8 Magnet Float Crate ranges (< 360px) and E_GATE opening
  {
    const r3 = regionOf('grand_r03_crossroads');
    const simR3 = new GameSimulation(compiled.level, undefined, {
      worldMode: true,
      continuousWorld: compiled,
      unlockedAbilities: { ...grand.startAbilities, doubleJump: true, magnet: true },
    });
    const r3GateC = r3.localCol0 + 12;
    const r3GateR = r3.localRow0 + 6;
    assert.equal(simR3.isTileSolid(r3GateC, r3GateR, false), true, 'R3 North Chimney horizontal E_GATE must start locked');
    simR3.player.x = (r3.localCol0 + 9.2) * TILE_SIZE;
    simR3.player.y = (r3.localRow0 + 10) * TILE_SIZE;
    const r3Crate = simR3.crates.find(
      (c) => Math.abs(c.x - (r3.localCol0 + 5.5) * TILE_SIZE) < TILE_SIZE
    )!;
    assert.ok(r3Crate, 'R3 Float Crate must exist');
    assert.ok(Math.hypot(r3Crate.x - simR3.player.x, r3Crate.y - simR3.player.y) < 360, 'R3 Float Crate must be inside 360px Magnet Beam range');
    for (let f = 0; f < 160; f++) {
      simR3.step(1 / 60, { ...idleInput, magnetAttract: true });
      if (f > 40) simR3.player.x = (r3.localCol0 + 15.6) * TILE_SIZE;
    }
    assert.equal(simR3.isTileSolid(r3GateC, r3GateR, false), false, 'Docking R3 Float Crate on Plate (15,10) must open North Chimney E_GATE');

    const r8 = regionOf('grand_r08_foundry');
    const sim = new GameSimulation(compiled.level, undefined, {
      worldMode: true,
      continuousWorld: compiled,
      unlockedAbilities: { ...grand.startAbilities, magnet: true },
    });
    // Nova stands on R8 perch (col 13, row 20)
    sim.player.x = (r8.localCol0 + 13.4) * TILE_SIZE;
    sim.player.y = (r8.localRow0 + 20) * TILE_SIZE;
    const crate = sim.crates.find(
      (c) => Math.abs(c.x - (r8.localCol0 + 17.5) * TILE_SIZE) < TILE_SIZE
    )!;
    assert.ok(crate, 'R8 Float Crate must exist');
    assert.ok(Math.hypot(crate.x - sim.player.x, crate.y - sim.player.y) < 360, 'R8 Float Crate must be inside 360px Magnet Beam range');

    // Attract crate out past col 12 and verify plate dock opens Key Vault E_GATE (col 16, row 24)
    const keyGateC = r8.localCol0 + 16;
    const keyGateR = r8.localRow0 + 24;
    assert.equal(sim.isTileSolid(keyGateC, keyGateR, false), true, 'R8 Key Vault E_GATE must start locked');
    for (let f = 0; f < 140; f++) {
      sim.step(1 / 60, { ...idleInput, magnetAttract: true });
      if (f > 40) sim.player.x = (r8.localCol0 + 11.4) * TILE_SIZE;
    }
    assert.equal(sim.isTileSolid(keyGateC, keyGateR, false), false, 'Docking R8 Float Crate on Plate must unlock Key Vault E_GATE');
  }

  // 4. Check R13 Dual Switch + Portal A teleport into enclosed Slow Time chamber
  {
    const r13 = regionOf('grand_r13_portals');
    const sim = new GameSimulation(compiled.level, undefined, {
      worldMode: true,
      continuousWorld: compiled,
      unlockedAbilities: { ...grand.startAbilities, gravityFlip: true, dash: true, doubleJump: true },
    });
    // Trigger SWITCH_TRIG (13, 10) -> opens SWITCH_A (col 16), locks SWITCH_B (col 33)
    const swAC = r13.localCol0 + 16;
    const swAR = r13.localRow0 + 9;
    const swBC = r13.localCol0 + 33;
    const swBR = r13.localRow0 + 6;
    assert.equal(sim.isTileSolid(swAC, swAR, false), true, 'R13 SWITCH_A initially blocks portal');
    sim.player.x = (r13.localCol0 + 13.5) * TILE_SIZE;
    sim.player.y = (r13.localRow0 + 10) * TILE_SIZE;
    sim.triggerInteract();
    assert.equal(sim.isTileSolid(swAC, swAR, false), false, 'Hitting first switch opens SWITCH_A');
    assert.equal(sim.isTileSolid(swBC, swBR, false), true, 'Hitting first switch seals SWITCH_B exit');

    // Step into PORTAL_A #1 (18, 10) -> warps to PORTAL_A #2 (23, 3) inside enclosed chamber
    sim.player.x = (r13.localCol0 + 18.5) * TILE_SIZE;
    sim.player.y = (r13.localRow0 + 10.5) * TILE_SIZE;
    sim.step(1 / 60, idleInput);
    assert.ok(
      sim.player.x > (r13.localCol0 + 21) * TILE_SIZE && sim.player.x < (r13.localCol0 + 26) * TILE_SIZE,
      `PORTAL_A must warp Nova inside enclosed Slow Time chamber (x=${sim.player.x})`
    );
  }

  // 5. Check R14 Sealed Server Room Neural Hack [H] opens Express Shaft E_GATE
  {
    const r14 = regionOf('grand_r14_neural');
    const sim = new GameSimulation(compiled.level, undefined, {
      worldMode: true,
      continuousWorld: compiled,
      unlockedAbilities: { ...grand.startAbilities, gravityFlip: true, dash: true, freeze: true, doubleJump: true, hacking: true },
    });
    const shaftGateC = r14.localCol0 + 28;
    const shaftGateR = r14.localRow0 + 30;
    assert.equal(sim.isTileSolid(shaftGateC, shaftGateR, false), true, 'Express Shaft E_GATE must start locked');

    // Nova stands on observation perch (20.5, 20) and uses Cryo Freeze to expose Drone at (24, 20)
    sim.player.x = (r14.localCol0 + 20.5) * TILE_SIZE;
    sim.player.y = (r14.localRow0 + 20) * TILE_SIZE;
    sim.triggerFreeze();
    sim.step(1 / 60, idleInput);
    sim.triggerHack();
    assert.ok(sim.hackedEnemyId !== null, 'Nova must lock Neural Hack [H] onto R14 Server Drone through col 22 wall');

    // Pilot Drone right to SWITCH (col 26, row 20) and flip it
    const hackedDrone = sim.enemies.find((e) => e.id === sim.hackedEnemyId)!;
    hackedDrone.x = (r14.localCol0 + 26.5) * TILE_SIZE;
    hackedDrone.y = (r14.localRow0 + 20.5) * TILE_SIZE;
    sim.step(1 / 60, idleInput);
    sim.triggerInteract();
    for (let f = 0; f < 45; f++) sim.step(1 / 60, idleInput);
    assert.equal(sim.isTileSolid(shaftGateC, shaftGateR, false), false, 'Hacked Server Drone toggling SWITCH must open Express Shaft E_GATE');
  }

  // 6. Check R16 Boss Exit Chamber cannot be entered until Sentinel Prime Ω-01 is defeated
  {
    const r16 = regionOf('grand_r16_boss');
    const sim = new GameSimulation(compiled.level, undefined, {
      worldMode: true,
      continuousWorld: compiled,
      unlockedAbilities: { gravityFlip: true, dash: true, freeze: true, slowTime: true, magnet: true, doubleJump: true, hacking: true },
    });
    const exitGateC = r16.localCol0 + 6;
    const exitGateR = r16.localRow0 + 21;
    assert.equal(sim.isTileSolid(exitGateC, exitGateR, false), true, 'Boss Exit E_GATE must stay locked while Sentinel Prime lives');

    // Simulate defeating Sentinel Prime (1HP + final cyan dash strike)
    const boss = sim.enemies.find((e) => e.kind === 'boss')!;
    boss.hp = 1;
    boss.state = 'overheat';
    sim.player.x = boss.x - 40;
    sim.player.y = boss.y;
    sim.triggerDash({ ...idleInput, right: true });
    for (let f = 0; f < 45; f++) sim.step(1 / 60, { ...idleInput, right: true });
    assert.equal(boss.alive, false, 'Sentinel Prime must die from final recover strike');
    assert.equal(sim.isTileSolid(exitGateC, exitGateR, false), false, 'Defeating Sentinel Prime must open Exit E_GATE');
  }
});

test('applyBrushInPlace and eraseCellInPlace paint efficiently on max-dimension 96x36 grids', () => {
  const maxLvl = createEmptyLevel('Max Grid Test', 0, 96, 36);
  const solidItem = PALETTE_ITEMS.find((p) => p.id === 'tile_solid')!;
  for (let c = 10; c < 80; c++) {
    applyBrushInPlace(maxLvl, c, 20, solidItem, 0, false);
    assert.equal(maxLvl.tiles[20][c], TileType.SOLID);
  }
  eraseCellInPlace(maxLvl, 25, 20, false);
  assert.equal(maxLvl.tiles[20][25], TileType.AIR);
});

test('syncWorldBordersDetailed opens both one-sided walls and sealed touching seams so players never hit a wall', () => {
  const left = createWorldRoomLevel('room_left', 'Left', 0, 30, 14);
  const right = createWorldRoomLevel('room_right', 'Right', 0, 30, 14);
  // Initially BOTH rooms have solid walls on their touching edge -> sealed seam!
  const world = {
    id: 'w_sync_test',
    name: 'Sync Test',
    startRoomId: left.id,
    startAbilities: { gravityFlip: true, dash: false, freeze: false, slowTime: false, magnet: false, doubleJump: false, hacking: false },
    rooms: [
      { level: left, worldCol: 0, worldRow: 0 },
      { level: right, worldCol: 30, worldRow: 0 },
    ],
    cutscenes: [],
    updatedAt: Date.now(),
  };

  const report = syncWorldBordersDetailed(world, undefined, true);
  assert.equal(report.touchingSeams, 1);
  assert.equal(report.carvedSeams, 1, 'Sync Bordures must carve a walkable passage between two touching sealed rooms');
  const conns = computeWorldConnections(report.world);
  assert.equal(conns.length, 1);
  assert.ok(conns[0].openCount >= 4 && conns[0].oneSidedCount === 0);

  // Compile and verify continuous playfield has open AIR cells straight across col 29 -> 30
  const compiled = compileWorldToContinuousPlayfield(report.world);
  assert.equal(compiled.level.tiles[10][29], TileType.AIR);
  assert.equal(compiled.level.tiles[10][30], TileType.AIR);

  // If the right room moves away or is deleted, closeOrphanedBorders must seal the abandoned border in left room!
  const separated = {
    ...report.world,
    rooms: [
      report.world.rooms[0],
      { ...report.world.rooms[1], worldCol: 40, worldRow: 0 },
    ],
  };
  const orphanClosed = closeOrphanedBorders(separated);
  assert.ok(orphanClosed.closedOrphans >= 4, 'Orphaned openings into empty void must seal back to SOLID');
  assert.equal(orphanClosed.world.rooms[0].level.tiles[10][29], TileType.SOLID);
  assert.equal(orphanClosed.world.rooms[1].level.tiles[10][0], TileType.SOLID);

  // Explicit seam carving clears thin 1-tile inner floors/walls behind borders (never trapped behind an interior wall)
  const topR = createWorldRoomLevel('top_r', 'Top', 1, 30, 18);
  const botR = createWorldRoomLevel('bot_r', 'Bottom', 3, 30, 12);
  for (let c = 1; c < 29; c++) topR.tiles[16][c] = TileType.SOLID; // inner floor at rows-2
  const stacked = {
    id: 'w_stack',
    name: 'Stack',
    startRoomId: topR.id,
    startAbilities: world.startAbilities,
    rooms: [
      { level: topR, worldCol: 0, worldRow: 0 },
      { level: botR, worldCol: 0, worldRow: 18 },
    ],
    cutscenes: [],
    updatedAt: Date.now(),
  };
  const toggled = toggleSeamPassageBetweenRooms(stacked, topR.id, botR.id, 'open');
  assert.ok(toggled.changedCells > 0);
  // Both border row 17 AND thin inner floor row 16 must be open across the passage!
  const openCol = 14;
  assert.equal(toggled.world.rooms[0].level.tiles[17][openCol], TileType.AIR);
  assert.equal(toggled.world.rooms[0].level.tiles[16][openCol], TileType.AIR, 'Thin inner floor row must open with seam!');
  assert.equal(toggled.world.rooms[1].level.tiles[0][openCol], TileType.AIR);
});

test('Atlas room preview signature ignores metadata updates but detects tile, wire, rotation, and entity edits', () => {
  const base = createWorldRoomLevel('sig_test', 'Sig Room', 1, 24, 14);
  const sig0 = computeRoomPreviewSignature(base);

  const cloned = { ...base, name: 'Renamed Room', updatedAt: (base.updatedAt ?? 0) + 5000 };
  assert.equal(computeRoomPreviewSignature(cloned), sig0, 'Pan/drag/rename metadata must reuse cached bitmap');

  const tileEdited = { ...base, tiles: base.tiles.map((row) => [...row]) };
  tileEdited.tiles[6][10] = TileType.FALL;
  assert.notEqual(computeRoomPreviewSignature(tileEdited), sig0, 'FALL tile change must invalidate preview cache');

  const rotEdited = { ...base, rotations: ensureRotationsGrid(base).map((r) => [...r]) };
  rotEdited.rotations[6][10] = 2;
  assert.notEqual(computeRoomPreviewSignature(rotEdited), sig0, 'Tile rotation change must invalidate preview cache');

  const wireEdited = { ...base, wires: base.wires.map((r) => [...r]) };
  wireEdited.wires[6][10] = WireType.TUBE_STRAIGHT;
  assert.notEqual(computeRoomPreviewSignature(wireEdited), sig0, 'Wire edit must invalidate preview cache');

  const entEdited = {
    ...base,
    entities: [...base.entities, { id: 'e_new', kind: 'plat_h' as const, col: 8, row: 7 }],
  };
  assert.notEqual(computeRoomPreviewSignature(entEdited), sig0, 'Entity addition must invalidate preview cache');
});

test('Celeste-style cutscene voice profiles distinguish speakers, moods, whitespace breath, and punctuation pauses', () => {
  const nova = getCutsceneVoiceProfile('nova', 'calm');
  const ai = getCutsceneVoiceProfile('ai', 'calm');
  const sentinel = getCutsceneVoiceProfile('sentinel', 'alert');
  const sys = getCutsceneVoiceProfile('system', 'corrupted');

  assert.ok(ai.baseHz > nova.baseHz && nova.baseHz > sentinel.baseHz, 'Speakers span distinct pitch registers');
  assert.equal(sentinel.wave, 'sawtooth');
  assert.ok(sentinel.moodPitchMult > 1.0, 'Alert mood sharpens speaker pitch');
  assert.ok(sys.glitchNoise > 0, 'Corrupted mood injects telemetry glitch texture');

  const spaceAudio = computeDialogueCharAudio(' ', 4, 'nova', 'calm');
  assert.equal(spaceAudio.silent, true, 'Spaces stay silent for natural voice phrasing');

  const commaAudio = computeDialogueCharAudio(',', 5, 'nova', 'calm');
  assert.equal(commaAudio.isSoftPunct, true);
  assert.ok(commaAudio.pauseMs > 40);

  const bangAudio = computeDialogueCharAudio('!', 6, 'nova', 'calm');
  const questionAudio = computeDialogueCharAudio('?', 6, 'nova', 'calm');
  const periodAudio = computeDialogueCharAudio('.', 6, 'nova', 'calm');
  const letterAudio = computeDialogueCharAudio('a', 6, 'nova', 'calm');
  assert.ok(bangAudio.pauseMs > letterAudio.pauseMs, 'Sentence endings pause longer than regular letters');
  assert.ok(questionAudio.freqHz > bangAudio.freqHz && bangAudio.freqHz > periodAudio.freqHz, 'Punctuation pitch contour differentiates ?, !, and .');
});

test('computeWorldOptimalPath finds ability-gated optimal path for 16-room Citadel and detects blocked routes', () => {
  const grand = createGrandWorld();
  const optimal = computeWorldOptimalPath(grand);
  assert.equal(optimal.reachable, true, `Grand world optimal path must resolve cleanly: ${optimal.reason ?? ''}`);
  assert.ok(optimal.steps.length >= 10, `Expected multi-room progression, got ${optimal.steps.length}`);
  assert.ok(optimal.waypoints.length >= 25, 'Waypoints should trace room traversal and seams');
  assert.equal(optimal.steps[0].roomId, grand.startRoomId);
  assert.equal(optimal.steps[optimal.steps.length - 1].action, 'exit');

  // Verify mandatory abilities are collected BEFORE the rooms/acts that depend on them
  const unlockIdx = (k: string) => optimal.requiredAbilities.indexOf(k as never);
  assert.ok(unlockIdx('doubleJump') >= 0, 'Must collect Double Jump');
  assert.ok(unlockIdx('magnet') >= 0, 'Must collect Magnet Beam');
  assert.ok(unlockIdx('dash') >= 0, 'Must collect Phase Dash');
  assert.ok(unlockIdx('gravityFlip') >= 0, 'Must collect Gravity Flip');
  assert.ok(unlockIdx('hacking') >= 0, 'Must collect Neural Hack');
  assert.ok(unlockIdx('dash') < unlockIdx('gravityFlip'), 'Dash unlocks before Gravity Flip');
  assert.ok(unlockIdx('gravityFlip') < unlockIdx('hacking'), 'Gravity Flip unlocks before Hacking');

  // Breaking a mandatory passage (e.g. R11 -> R12 ceiling exit) must render exit unreachable
  const broken = cloneWorld(grand);
  const r12 = broken.rooms.find((r) => r.level.id === 'grand_r12_sanctuaire')!;
  for (let r = 0; r < r12.level.rows; r++) r12.level.tiles[r][0] = TileType.SOLID;
  const blocked = computeWorldOptimalPath(broken);
  assert.equal(blocked.reachable, false, 'Sealing mandatory Gravity Lab bridge must report unreachable exit');
});

test('computeWorldOptimalPath rejects wire circuits blocked by a parasite without Dash and R6 lower E_GATE opens without Dash', () => {
  const grand = createGrandWorld();

  // Putting a parasite directly on R6's mandatory row-31 wire BEFORE Dash is obtained must fail route solver
  const parasited = cloneWorld(grand);
  const r6Blocked = parasited.rooms.find((r) => r.level.id === 'grand_r06_observatory')!;
  r6Blocked.level.entities.push({ id: 'test_par', kind: 'parasite', col: 9, row: 31 });
  const parRoute = computeWorldOptimalPath(parasited);
  assert.equal(parRoute.reachable, false, 'Route solver must not route through parasite-blocked R6 circuit before Dash');

  // With Dash already granted in startAbilities, the exact same parasite-blocked room becomes solvable
  parasited.startAbilities.dash = true;
  const parRouteWithDash = computeWorldOptimalPath(parasited);
  assert.equal(parRouteWithDash.reachable, true, 'With Dash unlocked, parasite on R6 wire can be cleared');

  // Verify the live R6 room in createGrandWorld opens E_GATE purely via pressing [C] (no Dash required)
  const r6Real = grand.rooms.find((r) => r.level.id === 'grand_r06_observatory')!;
  const sim = new GameSimulation(r6Real.level);
  const gateIdx = 31 * r6Real.level.cols + 6;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.powered[gateIdx], 0, 'R6 lower E_GATE starts closed until tube at (12,31) is rotated');
  sim.player.x = 12.5 * 64;
  sim.player.y = 31.5 * 64;
  sim.step(1 / 60, idleInput); // Refresh nearTubeIdx prompt at (12,31)
  sim.triggerInteract(); // Player presses [C] near TUBE_STRAIGHT(12,31)
  for (let i = 0; i < 60; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.powered[gateIdx], 1, 'Rotating R6 lower tube without Dash charges CAPACITOR and energizes E_GATE');
});

test('Celeste-style hazard respawn returns to last safe ledge instead of far checkpoint, and BotW fastTravel warps to activated balises', () => {
  const lvl = createEmptyLevel('Celeste + BotW Arena', 2, 32, 12);
  for (let c = 1; c < 31; c++) lvl.tiles[10][c] = TileType.SOLID;
  // Distant checkpoint at col 3, safe ledge around cols 16..18, plasma pool sitting on row 9 at cols 20..22
  lvl.tiles[9][20] = TileType.PLASMA;
  lvl.tiles[9][21] = TileType.PLASMA;
  lvl.entities.push(
    { id: 'cp_far', kind: 'checkpoint', col: 3, row: 9 },
    { id: 'cp_east', kind: 'checkpoint', col: 27, row: 9 }
  );

  const sim = new GameSimulation(lvl);
  // Step onto far checkpoint so it activates as a BotW warp balise
  sim.player.x = 3.5 * 64;
  sim.player.y = 9.5 * 64;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.activatedCheckpointIds.has('cp_far'), true, 'Touching checkpoint unlocks fast-travel balise');

  // Stand safely on ledge at col 17 (far from cp_far at col 3) to record Celeste safeRespawnPoint
  for (let i = 0; i < 15; i++) {
    sim.player.x = 17.5 * 64;
    sim.player.y = 10 * 64 - 23;
    sim.player.vy = 0;
    sim.step(1 / 60, idleInput);
  }
  assert.ok(Math.abs(sim.safeRespawnPoint.x - 17.5 * 64) < 20, 'Safe foothold right before plasma must be recorded');

  // Step into PLASMA -> must trigger Celeste burst/reform cleanly onto col 17 (NOT back to cp_far at col 3!)
  sim.player.x = 20.5 * 64;
  sim.player.y = 9.5 * 64;
  sim.step(1 / 60, idleInput);
  assert.ok(sim.celesteRespawn !== null, 'Hazard contact must initiate Celeste death/reassembly transition');

  // Advance ~0.55s through burst -> reform
  for (let i = 0; i < 36; i++) {
    sim.step(1 / 60, idleInput);
  }
  assert.equal(sim.celesteRespawn, null, 'Celeste respawn sequence completes promptly');
  assert.ok(
    Math.abs(sim.player.x - 17.5 * 64) < 24,
    `Nova must reform on last safe foothold (~col 17), not far checkpoint (col 3), got x=${sim.player.x}`
  );

  // BotW Fast-Travel warp directly to far checkpoint balise heals and warps Nova cleanly
  sim.player.hp = 2;
  sim.fastTravelToPoint(3.5 * 64, 9.5 * 64, 'Station Ouest');
  assert.ok(Math.abs(sim.player.x - 3.5 * 64) < 2, 'Fast travel moves Nova directly to checkpoint balise');
  assert.equal(sim.player.hp, sim.player.maxHp, 'BotW fast travel restores full vitality');
  assert.ok(sim.botwWarpTimer > 0, 'BotW arrival warp aura activates');
});

test('enemies cannot detect, traverse, or damage Nova through solid walls', () => {
  const lvl = createEmptyLevel('Wall Occlusion Arena', 4, 24, 14);
  for (let c = 1; c < 23; c++) lvl.tiles[11][c] = TileType.SOLID;
  // Solid dividing wall down col 10 separating Nova (left side, col 8) from enemies (right side, col 11..15)
  for (let r = 1; r <= 11; r++) lvl.tiles[r][10] = TileType.SOLID;

  lvl.entities.push(
    { id: 'sp', kind: 'spawn', col: 8, row: 10 },
    { id: 'w_shoot', kind: 'shooter', col: 12, row: 10, rotation: 3 },
    { id: 'w_turret', kind: 'turret', col: 12, row: 9, rotation: 3 },
    { id: 'w_alarm', kind: 'alarm', col: 11, row: 8 },
    { id: 'w_drone', kind: 'drone', col: 11, row: 7 },
    { id: 'w_magnet', kind: 'magnet', col: 12, row: 10 },
    { id: 'w_horizon', kind: 'horizon', col: 11, row: 10 },
    { id: 'w_boss', kind: 'boss', col: 11, row: 9 }
  );

  const sim = new GameSimulation(lvl);
  // Park Nova pressed right against the left side of wall col 10
  sim.player.x = 9.65 * TILE_SIZE;
  sim.player.y = 10 * TILE_SIZE;
  sim.player.hp = 5;

  for (let i = 0; i < 150; i++) {
    sim.step(1 / 60, idleInput);
  }

  // 1. Zero detection / lock / alert across the wall
  const shooter = sim.enemies.find((e) => e.id === 'w_shoot')!;
  const turret = sim.enemies.find((e) => e.id === 'w_turret')!;
  const alarm = sim.enemies.find((e) => e.id === 'w_alarm')!;
  const magnet = sim.enemies.find((e) => e.id === 'w_magnet')!;
  assert.equal(shooter.state, 'idle', 'Shooter R-08 must stay idle behind solid wall');
  assert.equal(turret.state, 'cooldown', 'Turret T-03 must not telegraph through solid wall');
  assert.equal(alarm.state, 'active', 'Alarm A-10 must not lock or broadcast through solid wall');
  assert.equal(magnet.state, 'active', 'Magnet M-11 must not trigger attract pull through solid wall');
  assert.equal(sim.player.inHorizonZeroG, false, 'Horizon Z-22 Zero-G field must not cross solid wall');

  // 2. Zero wall traversal: flying/patrolling units stay strictly on the right side (> col 11 left boundary)
  const drone = sim.enemies.find((e) => e.id === 'w_drone')!;
  assert.ok(drone.x >= 11 * TILE_SIZE, `Drone must not enter solid wall col 10, got x=${drone.x}`);
  assert.ok(alarm.x >= 11 * TILE_SIZE, `Alarm must not enter solid wall col 10, got x=${alarm.x}`);

  // 3. Zero through-wall damage or shockwave push even from 48px-radius Boss Sentinel Prime adjacent to col 10
  assert.equal(sim.player.hp, 5, 'Nova must take zero damage from enemies or shockwaves behind solid walls');

  // Also verify Sentinel Prime beam at (x, y) is occluded by wall col 10 even if forced into 'beam' facing left!
  const boss = sim.enemies.find((e) => e.id === 'w_boss')!;
  boss.state = 'beam';
  boss.beamAngle = Math.PI; // Aim directly left through col 10 at Nova
  boss.timer = 0.5;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.hp, 5, 'Boss Sovereign Laser must stop on solid wall col 10 without hurting Nova');
});

test('controls resolve both AZERTY (ZQSD + A Slow) and QWERTY layouts plus W3C Gamepad sticks, triggers, and edges', () => {
  // 1. AZERTY mapping: handles physical scan-codes AND logical key characters cleanly
  assert.equal(resolveKeyboardAction('KeyW', 'z', 'azerty'), 'up', 'Physical Z on AZERTY maps to up');
  assert.equal(resolveKeyboardAction('KeyA', 'q', 'azerty'), 'left', 'Physical Q on AZERTY maps to left');
  assert.equal(resolveKeyboardAction('KeyS', 's', 'azerty'), 'down', 'Physical S on AZERTY maps to down');
  assert.equal(resolveKeyboardAction('KeyD', 'd', 'azerty'), 'right', 'Physical D on AZERTY maps to right');
  assert.equal(resolveKeyboardAction('KeyQ', 'a', 'azerty'), 'slowTime', 'Physical A on AZERTY maps to slowTime');
  assert.equal(resolveKeyboardAction('KeyZ', 'z', 'azerty'), 'up', 'Logical z key also maps cleanly to up in AZERTY');
  assert.equal(resolveKeyboardAction('KeyQ', 'q', 'azerty'), 'left', 'Logical q key maps cleanly to left in AZERTY');
  assert.equal(resolveKeyboardAction('KeyA', 'a', 'azerty'), 'slowTime', 'Logical a key maps cleanly to slowTime in AZERTY');

  // 2. QWERTY layout preserves WASD + Q Slow
  assert.equal(resolveKeyboardAction('KeyW', 'w', 'qwerty'), 'up');
  assert.equal(resolveKeyboardAction('KeyA', 'a', 'qwerty'), 'left');
  assert.equal(resolveKeyboardAction('KeyQ', 'q', 'qwerty'), 'slowTime');

  // 3. Gamepad sticks, analog triggers, rising-edge buttons, and input merge
  const mkBtns = (active: Record<number, number> = {}) =>
    Array.from({ length: 16 }, (_, i) => ({
      pressed: (active[i] ?? 0) > 0.5,
      value: active[i] ?? 0,
    }));

  const frame1 = evaluateGamepadSnapshot(
    {
      connected: true,
      id: 'Xbox Wireless Controller',
      axes: [-0.8, 0, 0.75, 0],
      buttons: mkBtns({ 0: 1, 7: 0.9, 6: 0.8 }),
    },
    []
  );
  assert.equal(frame1.connectedName, 'Xbox Wireless Controller');
  assert.equal(frame1.held.left, true, 'Left stick X < -0.24 moves left');
  assert.equal(frame1.held.jumpHeld, true, 'Button A holds jump');
  assert.equal(frame1.held.dashHeld, true, 'RT trigger holds dash');
  assert.equal(frame1.held.magnetRepel, true, 'Right stick right activates magnetRepel');
  assert.equal(frame1.edges.jump, true, 'A just pressed fires jump edge');
  assert.equal(frame1.edges.dash, true, 'RT just pulled fires dash edge');
  assert.equal(frame1.edges.hack, true, 'LT just pulled fires hack edge');

  // Holding the exact same buttons on frame 2 must NOT re-fire rising edges
  const frame2 = evaluateGamepadSnapshot(
    {
      connected: true,
      id: 'Xbox Wireless Controller',
      axes: [-0.8, 0, -0.7, 0],
      buttons: mkBtns({ 0: 1, 7: 0.9, 5: 1 }),
    },
    frame1.nextButtons
  );
  assert.equal(frame2.edges.jump, false, 'Held A button does not re-trigger jump edge');
  assert.equal(frame2.edges.dash, false, 'Held RT trigger does not re-trigger dash edge');
  assert.equal(frame2.edges.slowTime, true, 'RB newly pressed fires slowTime edge');
  assert.equal(frame2.held.magnetAttract, true, 'Right stick left activates magnetAttract');

  const merged = mergeControlInputs(
    { left: false, right: true, up: false, down: false, jumpHeld: false },
    frame2.held
  );
  assert.equal(merged.right, true);
  assert.equal(merged.left, true);
  assert.equal(merged.jumpHeld, true);
});

test('audio engine defines 6 distinct 16-step biome soundtracks plus intensified Boss Overdrive profile', () => {
  const seenLabels = new Set<string>();
  const seenBassSigs = new Set<string>();
  for (let z = 0; z <= 5; z++) {
    const prof = getBiomeMusicProfile(z as 0 | 1 | 2 | 3 | 4 | 5);
    assert.equal(prof.bassOffsets.length, 16);
    assert.equal(prof.arpOffsets.length, 16);
    assert.equal(prof.leadOffsets.length, 16);
    assert.ok(prof.stepMs >= 110 && prof.stepMs <= 200);
    assert.equal(prof.padChords.length, 8, `Zone ${z} should evolve across 8 bars`);
    assert.equal(prof.leadPhrases?.length, 8, `Zone ${z} should define 8 evolving lead bars`);
    assert.equal(prof.arpPhrases?.length, 8, `Zone ${z} should define 8 evolving arp bars`);
    seenLabels.add(prof.label);
    seenBassSigs.add(JSON.stringify(prof.bassOffsets));
  }
  assert.equal(seenLabels.size, 6, 'All 6 biomes have unique soundtrack titles');
  assert.equal(seenBassSigs.size, 6, 'All 6 biomes compose unique 16-step bass patterns');

  const bossP1 = getBiomeMusicProfile(5, true, false);
  const bossP2 = getBiomeMusicProfile(5, true, true);
  assert.ok(bossP2.stepMs < bossP1.stepMs, 'Boss Phase 2 Overdrive accelerates tempo');
  assert.ok(bossP2.bassCutoff > bossP1.bassCutoff, 'Boss Phase 2 Overdrive opens filter cutoff');
  assert.equal(bossP1.barBassRoots?.length, 4);
});

test('Grand World R1 triggers intro immediately with zero spawn ambush and enemies avoid patrolling into spikes', () => {
  const world = createGrandWorld();
  const r1 = world.rooms.find((r) => r.level.id === 'grand_r01_awakening')!.level;
  const r1Sim = new GameSimulation(r1);
  r1Sim.step(1 / 60, idleInput);
  assert.equal(r1Sim.pendingCutsceneTrigger, 'cs_citadel_intro', 'Opening cutscene triggers cleanly on R1 spawn');
  for (let i = 0; i < 300; i++) {
    r1Sim.step(1 / 60, idleInput);
  }
  assert.equal(r1Sim.player.hp, 5, 'Idle player at R1 spawn suffers zero unavoidable patrol hits');

  // Sentinel patrolling toward floor spikes stops cleanly before overlapping lethal spike cells
  const arena = createEmptyLevel('Hazard Patrol Guard', 2, 16, 10);
  for (let c = 1; c < 15; c++) arena.tiles[8][c] = TileType.SOLID;
  arena.tiles[7][5] = TileType.SPIKE;
  arena.entities.push({ id: 'sp', kind: 'spawn', col: 2, row: 7 });
  arena.entities.push({ id: 'sen', kind: 'sentinel', col: 9, row: 7, rotation: 3 });
  const patrolSim = new GameSimulation(arena);
  const sen = patrolSim.enemies.find((e) => e.kind === 'sentinel')!;
  for (let i = 0; i < 240; i++) {
    patrolSim.step(1 / 60, idleInput);
    assert.ok(sen.x >= 6 * TILE_SIZE - 8, `Sentinel crossed into spikes at col 5 (x=${sen.x})`);
  }
});

test('Hollow Knight camera deadzone prevents jarring camera whip on quick turns while smoothly leading active runs', () => {
  const lvl = createEmptyLevel('Camera Test Corridor', 0, 48, 14);
  for (let c = 1; c < 47; c++) lvl.tiles[12][c] = TileType.SOLID;
  lvl.entities.push({ id: 'sp', kind: 'spawn', col: 22, row: 11 });
  const sim = new GameSimulation(lvl);
  sim.camera.w = 800;
  sim.camera.h = 600;
  sim.snapCamera();

  const startCamX = sim.camera.x;
  // Quick left/right micro-taps inside deadzone must keep camera nearly rock-solid (< 8px shift, not 180px whip!)
  sim.step(1 / 60, { ...idleInput, left: true });
  for (let i = 0; i < 12; i++) sim.step(1 / 60, idleInput);
  sim.step(1 / 60, { ...idleInput, right: true });
  for (let i = 0; i < 12; i++) sim.step(1 / 60, idleInput);
  assert.ok(
    Math.abs(sim.camera.x - startCamX) < 12,
    `Quick turns shifted camera too much (${startCamX} -> ${sim.camera.x})`
  );

  // Sustained rightward sprint exits deadzone and smoothly engages forward look-ahead
  for (let i = 0; i < 45; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.ok(sim.camera.x > startCamX + 80, `Sustained run should pan camera ahead (got ${sim.camera.x})`);
});

test('Zero-heart depletion returns Nova to last Checkpoint Balise with full HP while single-hit spikes keep local safe-ledge respawn', () => {
  const lvl = createEmptyLevel('Hollow Knight Respawn Test', 0, 26, 12);
  for (let c = 1; c < 25; c++) lvl.tiles[10][c] = TileType.SOLID;
  // Checkpoint station back at col 3
  lvl.entities.push({ id: 'cp1', kind: 'checkpoint', col: 3, row: 9 });
  lvl.entities.push({ id: 'sp', kind: 'spawn', col: 3, row: 9 });
  // Safe ledge at col 16..18, spikes sitting on row 10 floor at row 9 cols 19..20
  lvl.tiles[9][19] = TileType.SPIKE;
  lvl.tiles[9][20] = TileType.SPIKE;

  const sim = new GameSimulation(lvl);
  // Step once at checkpoint col 3 so cp1 activates and seeds lastCheckpointAnchor
  for (let i = 0; i < 4; i++) sim.step(1 / 60, idleInput);
  assert.ok(sim.lastCheckpointAnchor !== null, 'Checkpoint activation should record lastCheckpointAnchor');

  // Walk / move to safe ledge at col 17 then step onto spikes with hp = 3 -> local safe-ledge respawn!
  sim.player.x = 17.5 * TILE_SIZE;
  sim.player.y = 10 * TILE_SIZE - sim.player.h * 0.5;
  sim.safeRespawnPoint = { x: 17.5 * TILE_SIZE, y: 10 * TILE_SIZE - sim.player.h * 0.5, gravDir: 1 };
  sim.player.hp = 3;
  sim.player.invuln = 0;

  sim.player.x = 19.5 * TILE_SIZE;
  sim.player.y = 9.65 * TILE_SIZE;
  sim.step(1 / 60, idleInput);
  assert.ok(sim.celesteRespawn !== null, 'Spike hit initiates Celeste reassembly');
  assert.equal(sim.celesteRespawn!.returnToCheckpoint, false, 'Non-lethal hazard must NOT warp to checkpoint');
  for (let i = 0; i < 40; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.player.hp, 2, 'Player should have 2 HP remaining after local spike respawn');
  assert.ok(Math.abs(sim.player.x - 17.5 * TILE_SIZE) < 32, `Should reform locally at col 17, got x=${sim.player.x}`);

  // Now deplete last heart (hp = 1) -> MUST return to Checkpoint Balise at col 3 with 5/5 HP!
  sim.player.hp = 1;
  sim.player.invuln = 0;
  sim.player.x = 19.5 * TILE_SIZE;
  sim.player.y = 9.65 * TILE_SIZE;
  sim.step(1 / 60, idleInput);
  assert.ok(sim.celesteRespawn !== null, 'Lethal hit starts death/respawn transition');
  assert.equal(sim.celesteRespawn!.returnToCheckpoint, true, '0 HP must trigger full Checkpoint Balise return');
  for (let i = 0; i < 55; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.celesteRespawn, null, 'Checkpoint return transition should complete');
  assert.equal(sim.player.hp, sim.player.maxHp, 'Hearts must refill to 5/5 at checkpoint');
  assert.ok(
    Math.abs(sim.player.x - 3.5 * TILE_SIZE) < 24,
    `0 HP should return Nova to Checkpoint Balise (~col 3 = 224), got x=${sim.player.x}`
  );
});

test('Crumble Bridge (TileType.FALL) is a slim 20px deck: passable underneath, solid on top, crumbles & reforms', () => {
  const lvl = createEmptyLevel('Crumble Bridge Dimension Test', 0, 18, 12);
  for (let c = 1; c < 17; c++) lvl.tiles[10][c] = TileType.SOLID;
  // Place crumbling bridge at row 8 (top at y=512, bottom of 20px deck at y=532; floor below is row 10 top at y=640)
  for (let c = 6; c <= 10; c++) lvl.tiles[8][c] = TileType.FALL;
  lvl.entities.push({ id: 'sp', kind: 'spawn', col: 3, row: 9 });

  const sim = new GameSimulation(lvl);
  // 1. Walk underneath row 8 along row 9 height (532..596 gap — a solid 64px block at row 8 ends at 576, whereas our 20px deck ends at 532)
  sim.player.x = 5.2 * TILE_SIZE;
  sim.player.y = 9.0 * TILE_SIZE;
  sim.player.vy = 0;
  for (let i = 0; i < 30; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.ok(sim.player.x > 7.0 * TILE_SIZE, `Slim 20px crumbling bridge must allow passing underneath, x=${sim.player.x}`);

  // 2. Stand on top of the crumbling bridge at row 8 -> supports standing, then shakes and drops through
  sim.player.x = 8.5 * TILE_SIZE;
  sim.player.y = 8 * TILE_SIZE - sim.player.h * 0.5;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.grounded, true, 'Nova must stand solidly on top of slim TileType.FALL deck');

  // Even holding Down must NOT prematurely drop through a crumbling bridge (only BRIDGE_DECK drops on Down)
  for (let i = 0; i < 10; i++) sim.step(1 / 60, { ...idleInput, down: true });
  assert.equal(sim.player.grounded, true, 'Crumble bridge should support Nova while shaking before collapsing');

  // After ~0.65s (past 0.52s crumble delay), bridge breaks and Nova falls down to row 10
  for (let i = 0; i < 55; i++) sim.step(1 / 60, idleInput);
  assert.ok(sim.player.y > 8.8 * TILE_SIZE, `Bridge must crumble and drop Nova below row 8, got y=${sim.player.y}`);

  // After ~4.3s, crumbled slab reforms back to solid state
  for (let i = 0; i < 270; i++) sim.step(1 / 60, idleInput);
  const reformed = sim.crumbles.find((b) => b.col === 8 && b.row === 8);
  assert.equal(reformed?.state, 'solid', 'Crumble bridge slab should reform back to solid after ~4.2s');
});

test('Conveyor belt physically carries ground enemies and hacked units while clamping against walls', () => {
  const lvl = createEmptyLevel('Enemy Conveyor Test', 0, 22, 12);
  for (let c = 1; c < 21; c++) lvl.tiles[10][c] = TileType.SOLID;
  // Rightward conveyor deck cols 5..14
  for (let c = 5; c <= 14; c++) lvl.tiles[10][c] = TileType.CONVEY_R;
  // Wall at col 16
  lvl.tiles[9][16] = TileType.SOLID;
  lvl.entities.push(
    { id: 'sp', kind: 'spawn', col: 2, row: 9 },
    { id: 'sh_conv', kind: 'shield', col: 6, row: 9 },
    { id: 'sen_stun', kind: 'sentinel', col: 8, row: 9 }
  );

  const sim = new GameSimulation(lvl);
  const shield = sim.enemies.find((e) => e.id === 'sh_conv')!;
  const sentinel = sim.enemies.find((e) => e.id === 'sen_stun')!;
  // Stun sentinel so its own patrol velocity is damped -> pure conveyor carry
  sentinel.hackStunTimer = 2.0;
  shield.vx = 0;
  const startShieldX = shield.x;
  const startSentinelX = sentinel.x;

  for (let i = 0; i < 45; i++) sim.step(1 / 60, idleInput);
  assert.ok(sentinel.x > startSentinelX + 60, `Stunned Sentinel on CONVEY_R must be carried right (${startSentinelX} -> ${sentinel.x})`);
  assert.ok(shield.x > startShieldX + 35, `Shield on CONVEY_R must be carried right (${startShieldX} -> ${shield.x})`);
});

test('Thin Beam (TileType.THIN_SOLID) supports 4-edge rotation, 18px all-side solid collision, and open 46px gap', () => {
  // Verify '=' ASCII token parses to TileType.THIN_SOLID
  const asciiBuilt = buildFromAscii({
    id: 'thin_ascii',
    name: 'ThinAscii',
    zone: 0,
    abilities: { dash: true, gravityFlip: true, freeze: true, slowTime: true, magnet: true, doubleJump: true, hacking: true },
    hint: '',
    ascii: [
      '############',
      '#..........#',
      '#....==....#',
      '#..........#',
      '############',
    ],
    entities: [{ kind: 'spawn', col: 3, row: 3 }],
  });
  assert.equal(asciiBuilt.tiles[2][5], TileType.THIN_SOLID);
  assert.ok(PALETTE_ITEMS.some((p) => p.tileType === TileType.THIN_SOLID && p.rotatable));

  const lvl = createEmptyLevel('Thin Solid 4-Edge Test', 0, 20, 14);
  const rots = ensureRotationsGrid(lvl);
  for (let c = 1; c < 19; c++) lvl.tiles[12][c] = TileType.SOLID;
  // Horizontal top-edge beam (rot=0) at row 9, cols 5..7 (y=[576, 594]) -> lower 46px [594, 640] is open air
  lvl.tiles[9][5] = TileType.THIN_SOLID;
  lvl.tiles[9][6] = TileType.THIN_SOLID;
  lvl.tiles[9][7] = TileType.THIN_SOLID;
  rots[9][5] = 0;
  rots[9][6] = 0;
  rots[9][7] = 0;

  // Vertical right-edge beam (rot=1) at col 12, row 11 (x=[814, 832]) -> left 46px [768, 814] is open air
  lvl.tiles[11][12] = TileType.THIN_SOLID;
  rots[11][12] = 1;
  lvl.rotations = rots;

  lvl.entities.push({ id: 'sp', kind: 'spawn', col: 2, row: 11 });

  const sim = new GameSimulation(lvl);

  // 1. Standing on top of rot=0 Thin Beam works solidly
  sim.player.x = 6.5 * TILE_SIZE;
  sim.player.y = 9 * TILE_SIZE - sim.player.h * 0.5 - 4;
  sim.player.vx = 0;
  sim.player.vy = 40;
  for (let i = 0; i < 12; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.player.grounded, true, 'Nova must stand solidly on top of Thin Beam (rot=0)');
  assert.ok(Math.abs(sim.player.y + sim.player.h * 0.5 - 9 * TILE_SIZE) < 1.5);

  // 2. Underside of Thin Beam is solid (NOT one-way): jumping up from below hits y = 9*64 + 18
  sim.player.x = 6.5 * TILE_SIZE;
  sim.player.y = 9 * TILE_SIZE + 18 + sim.player.h * 0.5 + 10;
  sim.player.vy = -420;
  for (let i = 0; i < 8; i++) sim.step(1 / 60, idleInput);
  assert.ok(sim.player.y - sim.player.h * 0.5 >= 9 * TILE_SIZE + 17.5, 'Underside of Thin Beam must block upward jump');

  // 3. Bottom 46px of the rot=0 cell is open air: Nova can walk smoothly through row 10 beneath the 18px slab
  sim.player.x = 4.5 * TILE_SIZE;
  sim.player.y = 12 * TILE_SIZE - sim.player.h * 0.5;
  sim.player.vx = 0;
  sim.player.vy = 0;
  for (let i = 0; i < 40; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.ok(sim.player.x > 6.5 * TILE_SIZE, 'Nova must pass freely through the 46px open gap under rot=0 Thin Beam');

  // 4. Vertical right-edge beam (rot=1) blocks Nova at x = 12*64 + 46 (leaving x < 12*64 + 46 open)
  sim.player.x = 12 * TILE_SIZE + 16;
  sim.player.y = 12 * TILE_SIZE - sim.player.h * 0.5;
  sim.player.vx = 0;
  sim.player.vy = 0;
  for (let i = 0; i < 20; i++) sim.step(1 / 60, { ...idleInput, right: true });
  const r1Rect = sim.getThinSolidRect(12, 11, 1);
  assert.ok(sim.player.x + sim.player.w * 0.5 <= r1Rect.x0 + 0.5, 'Vertical Thin Beam (rot=1) must block at its 18px slab face');
  assert.ok(sim.player.x > 12 * TILE_SIZE + 16, 'Open 46px section of rot=1 cell must remain passable');
});

test('Hover Platforms and Crates block enemy LOS, targeting lasers, and hostile projectiles', () => {
  const lvl = createEmptyLevel('Cover Blocking Test', 0, 22, 12);
  for (let c = 1; c < 21; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.entities.push(
    { id: 'sp', kind: 'spawn', col: 14, row: 9 },
    { id: 'sh1', kind: 'shooter', col: 4, row: 9 },
    { id: 'hov', kind: 'plat_h', col: 9, row: 9 }
  );

  const sim = new GameSimulation(lvl);
  // Park Hover Platform squarely at x=9.5*TILE_SIZE, y=9.25*TILE_SIZE (AmpX=0 to stay stationary in test)
  const plat = sim.platforms[0];
  plat.ampX = 0;
  plat.ampY = 0;
  plat.baseX = 9.5 * TILE_SIZE;
  plat.baseY = 9.25 * TILE_SIZE;
  plat.x = plat.baseX;
  plat.y = plat.baseY;
  plat.prevX = plat.baseX;
  plat.prevY = plat.baseY;

  const shooter = sim.enemies.find((e) => e.id === 'sh1')!;
  sim.player.x = 14.5 * TILE_SIZE;
  sim.player.y = 9.25 * TILE_SIZE;
  assert.equal(sim.hasLineOfSight(shooter.x, shooter.y, sim.player.x, sim.player.y), false, 'Hover Platform must block enemy line-of-sight');

  // Fire a hostile projectile + shooter bolt toward Nova across the stationary Hover Platform
  const startHp = sim.player.hp;
  sim.projectiles.push({
    x: shooter.x + 20,
    y: plat.y,
    vx: 650,
    vy: 0,
    radius: 6,
    life: 2.0,
  });
  shooter.shooterBolts.push({
    x: shooter.x + 20,
    y: plat.y,
    vx: 720,
    vy: 0,
    ang: 0,
    life: 2.0,
    trail: [],
  });
  for (let i = 0; i < 45; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.player.hp, startHp, 'Hover Platform must intercept hostile projectiles before reaching Nova');
  assert.equal(sim.projectiles.length, 0, 'Projectile hitting Hover Platform must be consumed');
  assert.equal(shooter.shooterBolts.length, 0, 'Shooter bolt hitting Hover Platform must be consumed');

  // Verify Crate also blocks LOS and projectiles
  plat.x = -999;
  plat.baseX = -999;
  sim.crates.push({
    id: 'cr_blk',
    floating: false,
    startX: 9.5 * TILE_SIZE,
    startY: 9.25 * TILE_SIZE,
    x: 9.5 * TILE_SIZE,
    y: 9.25 * TILE_SIZE,
    w: 44,
    h: 44,
    vx: 0,
    vy: 0,
    dockedPlateId: null,
    bobPhase: 0,
    portalCd: 0,
  });
  assert.equal(sim.hasLineOfSight(shooter.x, shooter.y, sim.player.x, sim.player.y), false, 'Crate must block enemy line-of-sight');
  sim.projectiles.push({
    x: shooter.x + 20,
    y: 9.25 * TILE_SIZE,
    vx: 650,
    vy: 0,
    radius: 6,
    life: 2.0,
  });
  for (let i = 0; i < 35; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.player.hp, startHp, 'Crate must block hostile projectiles before reaching Nova');
});

test('Material underfoot tracking and continuous animations (key flight, key door open, checkpoint, plate, pickup bursts, crack debris)', () => {
  const lvl = createEmptyLevel('FX & Footstep Material Test', 0, 20, 12);
  for (let c = 1; c < 19; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.tiles[10][6] = TileType.ICE;
  lvl.tiles[10][7] = TileType.STICKY;
  lvl.tiles[9][10] = TileType.KEY_DOOR;
  lvl.tiles[8][10] = TileType.KEY_DOOR;
  lvl.tiles[9][14] = TileType.CRACK;

  lvl.entities.push(
    { id: 'sp', kind: 'spawn', col: 2, row: 9 },
    { id: 'sh_1', kind: 'shard', col: 3, row: 9 },
    { id: 'k_1', kind: 'key', col: 4, row: 9 },
    { id: 'cp_1', kind: 'checkpoint', col: 5, row: 9 },
    { id: 'pl_1', kind: 'plate', col: 8, row: 9 },
    { id: 'hov_1', kind: 'plat_h', col: 12, row: 9 }
  );

  const sim = new GameSimulation(lvl);
  sim.platforms[0].ampX = 0;

  // Walk onto shard -> spawns pickupBurstAnim
  sim.player.x = 3.5 * TILE_SIZE;
  sim.player.y = 9.5 * TILE_SIZE;
  sim.step(1 / 60, idleInput);
  assert.ok(sim.pickupBurstAnims.length >= 1, 'Collecting shard must trigger pickup swoop animation');

  // Collect key and check Ice & Sticky underfoot materials
  sim.player.x = 4.5 * TILE_SIZE;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.keysHeld, 1);

  sim.player.x = 6.5 * TILE_SIZE;
  sim.player.y = 10 * TILE_SIZE - sim.player.h * 0.5;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.underfootMaterial, 'ice');

  sim.player.x = 7.5 * TILE_SIZE;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.underfootMaterial, 'sticky');

  // Step onto plate -> plateDepressMap advances smoothly toward 1
  sim.player.x = 8.5 * TILE_SIZE;
  for (let i = 0; i < 6; i++) sim.step(1 / 60, idleInput);
  const plDep = sim.plateDepressMap.get('pl_1') ?? 0;
  assert.ok(plDep > 0.3 && plDep <= 1, `Pressure plate should animate smoothly (dep=${plDep})`);

  // Approach Key Door within ~92px -> launches curved keyFlight, then unlocks & animates keyDoorAnimMap
  sim.player.x = 9.4 * TILE_SIZE;
  sim.player.y = 9.2 * TILE_SIZE;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.keyFlights.length, 1, 'Proximity to Key Door must launch animated flying key');
  assert.equal(sim.keysHeld, 0);

  for (let i = 0; i < 45; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.keyFlights.length, 1, 'Key should still be inserting/turning in lock before 1.2s completes');
  assert.equal(sim.keyFlights[0].lockTurnPlayed, true, 'Key should trigger lock-turn phase inside keyhole');
  for (let i = 0; i < 40; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.keyFlights.length, 0, 'Key flight should finish unlocking door after insert + turn');
  const doorIdx = 9 * lvl.cols + 10;
  assert.equal(sim.unlockedKeyDoors.has(doorIdx), true, 'Key door column must unlock once key finishes turning');
  assert.ok((sim.keyDoorAnimMap.get(doorIdx) ?? 0) > 0.15, 'Key door must animate smoothly open');

  // Activate checkpoint -> checkpointDeployMap ramps smoothly
  sim.player.x = 5.5 * TILE_SIZE;
  sim.player.y = 9.5 * TILE_SIZE;
  for (let i = 0; i < 6; i++) sim.step(1 / 60, idleInput);
  const cpProg = sim.checkpointDeployMap.get('cp_1') ?? 0;
  assert.ok(cpProg > 0.2, `Checkpoint activation should animate smoothly (cpProg=${cpProg})`);

  // Dash into CRACK wall -> spawns tumbling debris chunks
  sim.player.x = 13.5 * TILE_SIZE;
  sim.player.y = 9.5 * TILE_SIZE;
  sim.player.vx = 600;
  sim.player.dashTimer = 0.2;
  sim.player.dashDirX = 1;
  for (let i = 0; i < 4; i++) sim.step(1 / 60, idleInput);
  assert.ok(sim.crackBreakAnims.length >= 4, 'Shattering CRACK wall must spawn animated debris chunks');

  // Standing on Hover platform tracks 'hover' material
  const hov = sim.platforms[0];
  sim.player.dashTimer = 0;
  sim.player.vx = 0;
  sim.player.x = hov.x;
  sim.player.y = hov.y - hov.h * 0.5 - sim.player.h * 0.5;
  sim.player.vy = 20;
  for (let i = 0; i < 8; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.player.underfootMaterial, 'hover');
});

test('Portable Battery Capacitor supplies downstream gates when Switch is OFF, retains charge while idle or carried, and powers remote circuits for >4.5s', () => {
  const lvl = createEmptyLevel('Portable Capacitor Circuit', 0, 22, 12);
  for (let c = 1; c < 21; c++) lvl.tiles[10][c] = TileType.SOLID;
  // Circuit A (cols 3..8): SOURCE(3) - CONDUIT(4) - SWITCH(5) - CONDUIT(6) - CAPACITOR(7) - CONDUIT(8) - E_GATE(9)
  lvl.wires[9][3] = WireType.SOURCE;
  lvl.wires[9][4] = WireType.CONDUIT;
  lvl.wires[9][5] = WireType.SWITCH;
  lvl.wires[9][6] = WireType.CONDUIT;
  lvl.wires[9][7] = WireType.CAPACITOR;
  lvl.wires[9][8] = WireType.CONDUIT;
  lvl.tiles[9][9] = TileType.E_GATE;
  lvl.wires[9][9] = WireType.GATE_NODE;

  // Circuit B (isolated remote gate, cols 14..16): [empty slot at 14] - CONDUIT(15) - E_GATE(16)
  lvl.wires[9][15] = WireType.CONDUIT;
  lvl.tiles[9][16] = TileType.E_GATE;
  lvl.wires[9][16] = WireType.GATE_NODE;

  lvl.entities.push({ id: 'sp', kind: 'spawn', col: 5, row: 9 });

  const sim = new GameSimulation(lvl);
  const capIdx = 9 * lvl.cols + 7;
  const swIdx = 9 * lvl.cols + 5;
  const gateAIdx = 9 * lvl.cols + 9;
  const gateBIdx = 9 * lvl.cols + 16;

  // 1. Toggle switch ON via [C] triggerInteract -> Capacitor charges to 100% and Gate A opens
  sim.player.x = 5.5 * TILE_SIZE;
  sim.player.y = 9.5 * TILE_SIZE;
  sim.triggerInteract();
  assert.equal(sim.activeSwitches.has(swIdx), true, 'Nova must toggle switch ON with [C]');
  for (let i = 0; i < 45; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.capacitorCharges.get(capIdx), 1);
  assert.equal(sim.powered[gateAIdx], 1, 'Gate A should be powered when switch is ON');

  // 2. Toggle switch OFF via [C] triggerInteract -> Capacitor acts as independent power supplier, keeping Gate A open!
  sim.triggerInteract();
  assert.equal(sim.activeSwitches.has(swIdx), false, 'Nova must toggle switch OFF with [C]');
  sim.step(1 / 60, idleInput);
  assert.equal(sim.powered[gateAIdx], 1, 'Charged Capacitor must keep downstream E_GATE open even when upstream Switch is OFF');

  // 3. Pick up Capacitor with [G] while standing next to col 7 -> Gate A closes, charge is preserved in carriedTube
  sim.player.x = 7.5 * TILE_SIZE;
  sim.player.y = 9.5 * TILE_SIZE;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.triggerGrabOrPlaceTube(), true, 'Nova must be able to grab Capacitor with [G]');
  assert.equal(sim.player.carriedTube?.wireType, WireType.CAPACITOR);
  const carriedCharge = sim.player.carriedTube?.charge ?? 0;
  assert.ok(carriedCharge > 0.95, `Carried Capacitor must keep stored charge (got ${carriedCharge})`);
  assert.equal(sim.powered[gateAIdx], 0, 'Removing Capacitor must unpower Gate A');

  // Walk around for 2.5 seconds while carrying -> Capacitor must NOT discharge while carried!
  for (let i = 0; i < 150; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.player.carriedTube?.charge, carriedCharge, 'Carried Capacitor must not lose charge while carried');

  // 4. Place Capacitor into an isolated empty wire slot (col 12, not connected to any gate/bridge) and wait 2.5s -> must NOT drain!
  sim.player.x = 12.2 * TILE_SIZE;
  sim.player.y = 9.5 * TILE_SIZE;
  assert.equal(sim.startMouseTubeDrag(12, 9), false);
  sim.player.tubeGhost = { col: 12, row: 9, valid: true, alignedMask: 15, wouldEnergize: false };
  assert.equal(sim.triggerGrabOrPlaceTube(), true, 'Nova must place carried Capacitor onto empty cell');
  const idleCapIdx = 9 * lvl.cols + 12;
  const chargePlacedIdle = sim.capacitorCharges.get(idleCapIdx) ?? 0;
  assert.ok(chargePlacedIdle > 0.95);
  for (let i = 0; i < 150; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.capacitorCharges.get(idleCapIdx), chargePlacedIdle, 'Idle disconnected Capacitor must retain 100% charge');

  // 5. Pick up idle Capacitor and plug it into Circuit B (col 14, next to CONDUIT(15) -> E_GATE(16))
  sim.player.x = 12.5 * TILE_SIZE;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.triggerGrabOrPlaceTube(), true);
  sim.player.x = 14.2 * TILE_SIZE;
  sim.player.tubeGhost = { col: 14, row: 9, valid: true, alignedMask: 15, wouldEnergize: true };
  assert.equal(sim.triggerGrabOrPlaceTube(), true, 'Must plug Capacitor into remote Circuit B');
  assert.equal(sim.powered[gateBIdx], 1, 'Remote E_GATE B must open once charged Capacitor is plugged in');

  // 6. Verify boosted discharge duration (> 4.5s while supplying an active gate)
  for (let i = 0; i < 240; i++) sim.step(1 / 60, idleInput); // 4.0 seconds
  assert.equal(sim.powered[gateBIdx], 1, 'Capacitor should still power remote E_GATE after 4.0s');
  for (let i = 0; i < 120; i++) sim.step(1 / 60, idleInput); // +2.0s => 6.0s total (> ~5.55s capacity)
  assert.equal(sim.powered[gateBIdx], 0, 'Capacitor should finish discharging after ~5.55s of active load');
});

test('Hover platforms support custom distance/speed for H/V, Arc & 360° Orbit motion with player riding, and JSON round-trip', () => {
  const lvl = createEmptyLevel('Hover Params & Arc Test', 1, 26, 14);
  for (let c = 1; c < 25; c++) lvl.tiles[12][c] = TileType.SOLID;
  lvl.entities.push(
    { id: 'sp', kind: 'spawn', col: 2, row: 11 },
    { id: 'ph_custom', kind: 'plat_h', col: 6, row: 9, moveDist: 4.0, moveSpeed: 2.5 },
    { id: 'pv_custom', kind: 'plat_v', col: 11, row: 7, moveDist: 3.0, moveSpeed: 2.0 },
    { id: 'pa_arc', kind: 'plat_arc', col: 16, row: 5, rotation: 0, arcDeg: 180, arcRadius: 2.5, moveSpeed: 2.2 },
    { id: 'pa_orbit', kind: 'plat_arc', col: 21, row: 6, rotation: 3, arcDeg: 360, arcRadius: 2.0, moveSpeed: 3.0 }
  );

  // 1. JSON serialization round-trip preserves all custom Hover fields
  const parsed = parseLevelJson(serializeLevelJson(lvl));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    const hEnt = parsed.level.entities.find((e) => e.id === 'ph_custom')!;
    const aEnt = parsed.level.entities.find((e) => e.id === 'pa_arc')!;
    const oEnt = parsed.level.entities.find((e) => e.id === 'pa_orbit')!;
    assert.equal(hEnt.moveDist, 4.0);
    assert.equal(hEnt.moveSpeed, 2.5);
    assert.equal(aEnt.kind, 'plat_arc');
    assert.equal(aEnt.arcDeg, 180);
    assert.equal(aEnt.arcRadius, 2.5);
    assert.equal(oEnt.arcDeg, 360);
  }

  // 2. Simulation honors custom amplitudes, speeds, arc radius & 360° orbit
  const sim = new GameSimulation(lvl);
  const ph = sim.platforms.find((p) => p.id === 'ph_custom')!;
  const pv = sim.platforms.find((p) => p.id === 'pv_custom')!;
  const pa = sim.platforms.find((p) => p.id === 'pa_arc')!;
  const po = sim.platforms.find((p) => p.id === 'pa_orbit')!;
  assert.ok(ph && pv && pa && po);
  assert.equal(ph.ampX, 4.0 * TILE_SIZE);
  assert.equal(ph.speed, 2.5);
  assert.equal(pv.ampY, 3.0 * TILE_SIZE);
  assert.equal(pv.speed, 2.0);
  assert.equal(pa.arcRadiusPx, 2.5 * TILE_SIZE);
  assert.equal(pa.arcFullCircle, false);
  assert.equal(po.arcFullCircle, true);

  // Stand Nova on the Arc Hover platform and step -> Nova rides smoothly along the curved arc!
  sim.player.x = pa.x;
  sim.player.y = pa.y - pa.h * 0.5 - sim.player.h * 0.5;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.grounded = true;
  const startPaX = pa.x;
  for (let i = 0; i < 30; i++) sim.step(1 / 60, idleInput);
  assert.ok(Math.abs(pa.x - startPaX) > 25, 'Arc Hover platform must swing horizontally along its arc');
  assert.ok(Math.abs(sim.player.x - pa.x) < 4, 'Nova must ride along with the moving Arc Hover platform');
  // Orbit platform stays at exact configured radius from its pivot
  const distFromPivot = Math.hypot(po.x - po.baseX, po.y - po.baseY);
  assert.ok(Math.abs(distFromPivot - 2.0 * TILE_SIZE) < 0.5, '360° Orbit Hover platform must maintain exact radius');
});

test('Nova inherits horizontal and vertical momentum when jumping off a fast-moving Hover platform', () => {
  const lvl = createEmptyLevel('Hover Jump Momentum', 1, 24, 14);
  for (let c = 1; c < 23; c++) lvl.tiles[12][c] = TileType.SOLID;
  lvl.entities.push(
    { id: 'sp', kind: 'spawn', col: 2, row: 11 },
    { id: 'ph_fast', kind: 'plat_h', col: 9, row: 9, moveDist: 5.0, moveSpeed: 2.2 },
    { id: 'pv_fast', kind: 'plat_v', col: 17, row: 8, moveDist: 3.5, moveSpeed: 2.4 }
  );

  const sim = new GameSimulation(lvl);
  const ph = sim.platforms.find((p) => p.id === 'ph_fast')!;
  const pv = sim.platforms.find((p) => p.id === 'pv_fast')!;
  assert.ok(ph && pv);

  // Step 1 frame so platforms are at their real animated t>0 position before landing Nova on ph
  sim.step(1 / 60, idleInput);

  // Place Nova on fast horizontal Hover near phase 3.6 (high speed)
  sim.player.x = ph.x;
  sim.player.y = ph.y - ph.h * 0.5 - sim.player.h * 0.5;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.grounded = true;
  for (let i = 0; i < 6; i++) sim.step(1 / 60, idleInput);

  assert.ok(Math.abs(sim.player.ridingPlatVx) > 280, `Should track fast platform Vx (${sim.player.ridingPlatVx})`);
  const jumpLaunchX = sim.player.x;
  const expectedDir = Math.sign(sim.player.ridingPlatVx);

  // Trigger jump with ZERO directional input — Nova must inherit platform velocity and travel with it!
  sim.triggerJump();
  sim.step(1 / 60, { ...idleInput, jumpHeld: true });
  assert.ok(
    Math.sign(sim.player.vx) === expectedDir && Math.abs(sim.player.vx) > 280,
    `Jumping off fast Hover must preserve horizontal momentum (vx=${sim.player.vx})`
  );
  assert.ok(sim.player.airMomentumTimer > 0.5);

  for (let i = 0; i < 20; i++) sim.step(1 / 60, { ...idleInput, jumpHeld: true });
  assert.ok(
    (sim.player.x - jumpLaunchX) * expectedDir > 95,
    `Nova must carry forward horizontally in mid-air without being left behind (dx=${sim.player.x - jumpLaunchX})`
  );

  // Advance until pv is moving cleanly upward (vy < -220)
  for (let i = 0; i < 120; i++) {
    sim.step(1 / 60, idleInput);
    const curVy = (pv.y - pv.prevY) * 60;
    if (curVy < -220) break;
  }
  sim.player.x = pv.x;
  sim.player.y = pv.y - pv.h * 0.5 - sim.player.h * 0.5;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.grounded = true;
  for (let i = 0; i < 3; i++) sim.step(1 / 60, idleInput);
  assert.ok(sim.player.ridingPlatVy < -150, `Should track rising platform Vy (${sim.player.ridingPlatVy})`);
  sim.triggerJump();
  sim.step(1 / 60, { ...idleInput, jumpHeld: true });
  // Base upward jump is -650; rising platform adds boost so initial vy is faster upward than -720
  assert.ok(sim.player.vy < -720, `Jumping on rising Hover must boost jump velocity (vy=${sim.player.vy})`);
});

test('Editor applyBrushAt stamps brush entityOverrides onto Hover H/V/Arc entities on placement', () => {
  const lvl = createEmptyLevel('Brush Overrides', 0, 16, 12);
  const platHItem = PALETTE_ITEMS.find((p) => p.id === 'ent_plat_h')!;
  const platArcItem = PALETTE_ITEMS.find((p) => p.id === 'ent_plat_arc')!;
  let edited = applyBrushAt(lvl, 5, 6, platHItem, 0, false, { moveDist: 5.5, moveSpeed: 3.1 });
  edited = applyBrushAt(edited, 10, 5, platArcItem, 2, false, { arcDeg: 360, arcRadius: 4.2, moveSpeed: 2.8 });

  const placedH = edited.entities.find((e) => e.col === 5 && e.row === 6 && e.kind === 'plat_h');
  const placedArc = edited.entities.find((e) => e.col === 10 && e.row === 5 && e.kind === 'plat_arc');
  assert.ok(placedH && placedArc);
  assert.equal(placedH.moveDist, 5.5);
  assert.equal(placedH.moveSpeed, 3.1);
  assert.equal(placedArc.rotation, 2);
  assert.equal(placedArc.arcDeg, 360);
  assert.equal(placedArc.arcRadius, 4.2);
  assert.equal(placedArc.moveSpeed, 2.8);
});

test('Post-attack enemy return speed is smoothly capped with non-lethal returnGraceTimer', () => {
  const lvl = createEmptyLevel('Smooth Return Arena', 4, 34, 14);
  for (let c = 1; c < 33; c++) lvl.tiles[12][c] = TileType.SOLID;
  lvl.entities.push({ id: 'coil_ret', kind: 'coil', col: 6, row: 6 });

  const sim = new GameSimulation(lvl);
  const coil = sim.enemies.find((e) => e.kind === 'coil')!;
  assert.ok(coil);

  // Place Coil 750px away from baseX finishing anchored state -> must glide back <= 190 px/s and grant returnGraceTimer
  coil.state = 'anchored';
  coil.timer = 0.01;
  coil.x = coil.baseX + 750;
  coil.y = coil.baseY;
  sim.player.x = coil.x;
  sim.player.y = coil.y;
  sim.player.invuln = 0;
  const hpBefore = sim.player.hp;
  const prevX = coil.x;

  sim.step(1 / 60, idleInput);
  assert.equal(coil.state, 'active');
  assert.ok(coil.returnGraceTimer > 0.5, 'Post-attack return should activate returnGraceTimer');

  sim.step(1 / 60, idleInput);
  const stepDist = Math.hypot(coil.x - prevX, coil.y - coil.baseY);
  const speed = stepDist * 60;
  assert.ok(speed <= 195, `Post-attack Coil return must be capped <= 195 px/s instead of snapping (got ${speed.toFixed(1)} px/s)`);
  assert.equal(sim.player.hp, hpBefore, 'Enemy gliding back under returnGraceTimer must not deal passive contact damage');
});

test('Nova Jump and Double Jump trigger distinct animation timers', () => {
  const lvl = createEmptyLevel('Jump Anim Arena', 0, 20, 12);
  for (let c = 1; c < 19; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.abilities.doubleJump = true;

  const sim = new GameSimulation(lvl);
  sim.player.x = 5 * 64;
  sim.player.y = 10 * 64 - sim.player.h * 0.5;
  sim.player.grounded = true;
  sim.step(1 / 60, idleInput);

  // Ground jump triggers jumpAnimTimer
  sim.triggerJump();
  sim.step(1 / 60, { ...idleInput, jumpHeld: true });
  assert.ok(sim.player.jumpAnimTimer > 0.24, `Ground jump must trigger jumpAnimTimer (${sim.player.jumpAnimTimer})`);
  assert.equal(sim.player.doubleJumpAnimTimer, 0);

  // Advance a few frames in air, then trigger double jump -> activates doubleJumpAnimTimer spin
  for (let i = 0; i < 6; i++) sim.step(1 / 60, idleInput);
  sim.triggerJump();
  sim.step(1 / 60, { ...idleInput, jumpHeld: true });
  assert.ok(sim.player.doubleJumpAnimTimer > 0.38, `Double jump must trigger doubleJumpAnimTimer (${sim.player.doubleJumpAnimTimer})`);
  assert.equal(sim.player.jumpAnimTimer, 0);
});

test('Unit X-16 Tether QoL: cord cut resets Dash cooldown and keeps 3.0s rupture open across hits', () => {
  const lvl = createEmptyLevel('Tether QoL Arena', 4, 24, 14);
  for (let r = 1; r < 13; r++) {
    for (let c = 1; c < 23; c++) lvl.tiles[r][c] = TileType.ANTIGRAV;
  }
  lvl.entities.push({ id: 'x16_qol', kind: 'tether', col: 12, row: 7 });

  const sim = new GameSimulation(lvl);
  const tether = sim.enemies.find((e) => e.kind === 'tether')!;
  assert.ok(tether);

  // Dash across plasma cord while dashCd is non-zero -> COUPURE resets dashCd = 0 and opens 3.0s rupture!
  sim.player.x = tether.x - 16;
  sim.player.y = tether.y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashCd = 0.45;
  for (let i = 0; i < 6; i++) {
    sim.step(1 / 60, idleInput);
    if (tether.state === 'rupture') break;
  }
  assert.equal(tether.state, 'rupture');
  assert.equal(sim.player.dashCd, 0, 'Severing X-16 cord must reset Dash cooldown for immediate follow-up');
  assert.ok(tether.timer >= 2.8, `Rupture window must be generous >= 2.8s (got ${tether.timer.toFixed(2)}s)`);

  // Advance 10 frames (> 0.12s post-cut grace) then chain follow-up Dash into open node -> deals damage, keeps rupture open >= 1.2s, resets dashCd = 0
  sim.hitstop = 0;
  for (let i = 0; i < 10; i++) sim.step(1 / 60, idleInput);
  sim.player.x = tether.tetherNodes[0].x;
  sim.player.y = tether.tetherNodes[0].y;
  sim.player.dashTimer = 0.14;
  sim.player.dashDirX = 1;
  sim.player.dashCd = 0.45;
  sim.step(1 / 60, idleInput);
  assert.equal(tether.hp, 2);
  assert.equal(tether.state, 'rupture');
  assert.ok(tether.timer >= 1.2, 'Rupture must remain open >= 1.2s after hitting node');
  assert.equal(sim.player.dashCd, 0, 'Hitting X-16 node must reset Dash cooldown to chain hits');
});

test('Unit SH-05 Shield actively follows Nova, deals contact damage, and pushes Nova back simultaneously', () => {
  const lvl = createEmptyLevel('Shield Pursuit Arena', 0, 26, 12);
  for (let c = 1; c < 25; c++) lvl.tiles[10][c] = TileType.SOLID;
  lvl.entities.push({ id: 'sh_pursue', kind: 'shield', col: 8, row: 9 });

  const sim = new GameSimulation(lvl);
  const sh = sim.enemies.find((e) => e.kind === 'shield')!;
  assert.ok(sh);
  sh.facing = 1;

  // 1. Place Nova 280px to the right -> Shield must actively pursue right toward Nova
  sim.player.x = sh.x + 280;
  sim.player.y = 10 * 64 - sim.player.h * 0.5;
  sim.player.grounded = true;
  const startShX = sh.x;
  for (let i = 0; i < 45; i++) sim.step(1 / 60, idleInput);
  assert.equal(sh.state, 'guard');
  assert.ok(sh.x > startShX + 45, `Shield SH-05 must actively follow Nova (${startShX.toFixed(1)} -> ${sh.x.toFixed(1)})`);

  // 2. Direct non-dash contact with Shield -> damages Nova AND forcefully shoves Nova away & upward!
  sim.hitstop = 0;
  sim.player.invuln = 0;
  sim.player.dashTimer = 0;
  sim.player.x = sh.x + 18;
  sim.player.y = sh.y;
  sim.player.vx = 0;
  sim.player.grounded = true;
  const hpBefore = sim.player.hp;
  sim.step(1 / 60, idleInput);

  assert.equal(sim.player.hp, hpBefore - 1, 'Shield contact must damage Nova');
  assert.ok(sim.player.vx >= 380, `Shield must forcefully push Nova outward (vx=${sim.player.vx.toFixed(1)})`);
  assert.ok(sim.player.vy < -200, `Shield push must knock Nova upward off the ground (vy=${sim.player.vy.toFixed(1)})`);
  assert.equal(sim.player.grounded, false);
});

test('Chapter II Obsidian Labyrinth has 36 non-overlapping rooms, 6 biomes, zero gravityFlip, clean seams, and valid JSON round-trip', () => {
  const ch2 = createChapterTwoWorld();
  assert.equal(ch2.rooms.length, 36, 'Chapter II must contain 36 interconnected rooms');

  const zones = new Set(ch2.rooms.map((r) => r.level.zone));
  assert.equal(zones.size, 6, `Chapter II must span all 6 biomes (got ${zones.size})`);

  // Zero gravityFlip anywhere in Chapter II
  assert.equal(ch2.startAbilities.gravityFlip, false, 'Chapter II startAbilities.gravityFlip must be false');
  for (const r of ch2.rooms) {
    assert.equal(r.level.abilities.gravityFlip, false, `Room ${r.level.id} must have abilities.gravityFlip=false`);
    for (const e of r.level.entities) {
      if (e.kind === 'ability_pickup') {
        assert.notEqual(e.abilityKey, 'gravityFlip', `Room ${r.level.id} must not grant gravityFlip pickup`);
      }
    }
  }

  // Zero overlapping rooms
  for (let i = 0; i < ch2.rooms.length; i++) {
    for (let j = i + 1; j < ch2.rooms.length; j++) {
      assert.equal(
        roomsOverlap(ch2.rooms[i], ch2.rooms[j]),
        false,
        `Rooms ${ch2.rooms[i].level.id} and ${ch2.rooms[j].level.id} must not overlap`,
      );
    }
  }

  // Schema validation (zero errors)
  const errs = validateWorld(ch2).filter((issue) => issue.severity === 'error');
  assert.deepEqual(errs, [], `Chapter II must pass validateWorld with zero errors: ${errs.map((e) => e.message).join('; ')}`);

  // Border alignment / seams
  const conns = computeWorldConnections(ch2);
  assert.ok(conns.length >= 38, `Chapter II should have >= 38 room connections (got ${conns.length})`);
  const syncCheck = syncWorldBordersDetailed(cloneWorld(ch2));
  assert.equal(syncCheck.syncedCells, 0, `Chapter II should have 0 misaligned seam cells (got ${syncCheck.syncedCells})`);
  assert.equal(syncCheck.carvedSeams, 0, `Chapter II should have 0 uncarved seams (got ${syncCheck.carvedSeams})`);
  assert.equal(syncCheck.closedOrphans, 0, `Chapter II should have 0 orphaned border openings (got ${syncCheck.closedOrphans})`);

  // JSON round-trip
  const json = serializeWorldJson(ch2);
  const parsed = parseWorldJson(json);
  assert.equal(parsed.ok, true, `Chapter II JSON round-trip failed: ${parsed.ok ? '' : parsed.error}`);
  if (parsed.ok) {
    assert.equal(parsed.world.rooms.length, 36);
  }
});

test('Chapter II optimal path solver completes the full 36-room labyrinth without gravityFlip', () => {
  const ch2 = createChapterTwoWorld();
  const route = computeWorldOptimalPath(ch2);
  assert.equal(
    route.reachable,
    true,
    `Chapter II must be fully solvable (got reason: ${route.reason})`,
  );

  // Must unlock progression abilities without ever unlocking gravityFlip
  const req = new Set(route.requiredAbilities);
  assert.equal(req.has('gravityFlip'), false, 'Route must never unlock gravityFlip');
  for (const ab of ['doubleJump', 'magnet', 'dash', 'slowTime', 'hacking'] as const) {
    assert.ok(req.has(ab), `Route should require ${ab} (got: ${[...req].join(', ')})`);
  }

  // Must traverse all 4 acts including the new Inner Sanctum (R33–R36), defeat the boss, and reach the exit
  assert.ok(route.roomsVisited.length >= 30, `Route should span >= 30 rooms (got ${route.roomsVisited.length})`);
  for (const requiredId of [
    'c2_r33_basalt_clock',
    'c2_r34_precipice_gallery',
    'c2_r35_magnetic_echo',
    'c2_r36_neural_bastion',
    'c2_r32_architect_cathedral',
  ]) {
    assert.ok(
      route.roomsVisited.includes(requiredId),
      `Route must traverse ${requiredId}`,
    );
  }
  assert.ok(
    route.steps.some((s) => s.action === 'boss'),
    'Route must include defeating the final boss',
  );
  assert.ok(
    route.steps.some((s) => s.action === 'exit'),
    'Route must include reaching the exit portal',
  );
});

test('Chapter II live simulation enforces no gravityFlip, room-scoped portals, and live physics puzzles (R03, R33, R35, R36)', () => {
  const ch2 = createChapterTwoWorld();
  const compiled = compileWorldToContinuousPlayfield(ch2);
  const sim = new GameSimulation(compiled.level);
  sim.loadLevel(compiled.level, true, { worldMode: true, continuousWorld: compiled });

  const startHp = sim.player.hp;
  for (let i = 0; i < 60; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.pendingCutsceneTrigger, 'c2_cs_intro', 'Chapter II intro cutscene must trigger at spawn');
  assert.equal(sim.player.hp, startHp, 'Nova must survive 60 idle frames at Chapter II spawn');
  assert.equal(sim.outcome, 'none');

  // Gravity inversion must be blocked
  assert.equal(sim.level.abilities.gravityFlip, false, 'gravityFlip ability must be false in Chapter II');
  sim.triggerFlip();
  assert.equal(sim.player.gravDir, 1, 'Gravity direction must remain +1 after triggerFlip()');

  // Room-scoped PORTAL_A linking inside R08 (Portal Drop Bunker)
  const r08 = compiled.regions.find((r) => r.id === 'c2_r08_portal_drop');
  assert.ok(r08, 'c2_r08_portal_drop region must exist in compiled Chapter II playfield');
  const portalsInR08: Array<{ col: number; row: number }> = [];
  for (let r = r08.localRow0; r < r08.localRow0 + r08.rows; r++) {
    for (let c = r08.localCol0; c < r08.localCol0 + r08.cols; c++) {
      if (compiled.level.tiles[r][c] === TileType.PORTAL_A) {
        portalsInR08.push({ col: c, row: r });
      }
    }
  }
  assert.equal(portalsInR08.length, 2, 'R08 must contain exactly 2 PORTAL_A tiles');
  const entry = portalsInR08[0];
  const exit = portalsInR08[1];

  sim.player.portalCd = 0;
  sim.player.x = (entry.col + 0.5) * TILE_SIZE;
  sim.player.y = (entry.row + 0.5) * TILE_SIZE;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.step(1 / 60, idleInput);

  const destCol = Math.floor(sim.player.x / TILE_SIZE);
  const destRow = Math.floor(sim.player.y / TILE_SIZE);
  assert.ok(
    destCol >= r08.localCol0 &&
      destCol < r08.localCol0 + r08.cols &&
      destRow >= r08.localRow0 &&
      destRow < r08.localRow0 + r08.rows,
    `PORTAL_A in R08 must teleport within R08 (got col=${destCol}, row=${destRow})`,
  );
  assert.ok(
    Math.abs(destCol - exit.col) <= 1 && Math.abs(destRow - exit.row) <= 1,
    `PORTAL_A in R08 must teleport to sibling PORTAL_A (${exit.col},${exit.row}), got (${destCol},${destRow})`,
  );

  // Live physics regression 1: R03 crate pushed LEFT off (13, 10) lands squarely on plate (10, 13) -> opens E_GATE (9, 13)
  const r03Lvl = structuredClone(ch2.rooms.find((r) => r.level.id === 'c2_r03_trilock_relay')!.level);
  const r03Sim = new GameSimulation(r03Lvl);
  r03Sim.player.x = 13.95 * TILE_SIZE;
  r03Sim.player.y = 11 * TILE_SIZE - r03Sim.player.h * 0.5;
  r03Sim.player.grounded = true;
  r03Sim.player.invuln = 10;
  for (let i = 0; i < 200; i++) r03Sim.step(1 / 60, { ...idleInput, left: i < 65 });
  assert.equal(r03Sim.powered[13 * r03Lvl.cols + 9], 1, 'R03 crate push LEFT must power West E_GATE');

  // Live physics regression 2: R33 conveyor -> PORTAL_A -> SWITCH_A trapdoor -> plate -> West E_GATE
  const r33Lvl = structuredClone(ch2.rooms.find((r) => r.level.id === 'c2_r33_basalt_clock')!.level);
  const r33Sim = new GameSimulation(r33Lvl);
  r33Sim.player.x = 28.0 * TILE_SIZE;
  r33Sim.player.y = 9 * TILE_SIZE - r33Sim.player.h * 0.5;
  r33Sim.player.grounded = true;
  r33Sim.player.invuln = 10;
  for (let i = 0; i < 220; i++) r33Sim.step(1 / 60, { ...idleInput, right: i < 85 });
  r33Sim.switchBlockOn = false;
  for (let i = 0; i < 180; i++) r33Sim.step(1 / 60, idleInput);
  assert.equal(r33Sim.powered[16 * r33Lvl.cols + 5], 1, 'R33 portal-trapdoor crate drop must open West E_GATE');

  // Live physics regression 3: R36 roof-perch Parasite P-06 hack + Power Surge opens South Hatch E_GATE
  const r36Lvl = structuredClone(ch2.rooms.find((r) => r.level.id === 'c2_r36_neural_bastion')!.level);
  r36Lvl.abilities.slowTime = true;
  r36Lvl.abilities.hacking = true;
  const r36Sim = new GameSimulation(r36Lvl);
  r36Sim.player.x = 20.5 * TILE_SIZE;
  r36Sim.player.y = 11 * TILE_SIZE - r36Sim.player.h * 0.5;
  r36Sim.player.grounded = true;
  r36Sim.player.invuln = 10;
  r36Sim.step(1 / 60, idleInput);
  const r36Par = r36Sim.enemies.find((e) => e.kind === 'parasite')!;
  r36Sim.triggerSlowTime();
  r36Sim.triggerHack(idleInput);
  assert.equal(r36Sim.hackedEnemyId, r36Par.id, 'R36 Parasite P-06 must be hackable from the roof perch');
  r36Sim.hackActionCd = 0;
  r36Sim.triggerDash(idleInput);
  for (let i = 0; i < 40; i++) r36Sim.step(1 / 60, idleInput);
  assert.equal(r36Sim.powered[20 * r36Lvl.cols + 20], 1, 'R36 Parasite Power Surge must energize South Hatch E_GATE');
});

test('Chapter III Titanium Ascent has 16 linear non-overlapping platforming rooms, 6 biomes, zero gravityFlip, clean seams, and valid JSON round-trip', () => {
  const ch3 = createChapterThreeWorld();
  assert.equal(ch3.rooms.length, 16, 'Chapter III must contain 16 linear platforming rooms');

  const zones = new Set(ch3.rooms.map((r) => r.level.zone));
  assert.equal(zones.size, 6, `Chapter III must span all 6 biomes (got ${zones.size})`);

  // Zero gravityFlip anywhere, full platforming kit active, checkpoint in every room
  assert.equal(ch3.startAbilities.gravityFlip, false, 'Chapter III must disable gravityFlip');
  assert.equal(ch3.startAbilities.doubleJump, true, 'Chapter III must enable doubleJump from Room 1');
  assert.equal(ch3.startAbilities.dash, true, 'Chapter III must enable dash from Room 1');
  assert.equal(ch3.startAbilities.freeze, true, 'Chapter III must enable freeze from Room 1');
  assert.equal(ch3.startAbilities.slowTime, true, 'Chapter III must enable slowTime from Room 1');
  for (const r of ch3.rooms) {
    assert.equal(r.level.abilities.gravityFlip, false, `Room ${r.level.id} must have gravityFlip=false`);
    assert.ok(
      r.level.entities.some((e) => e.kind === 'checkpoint'),
      `Room ${r.level.id} must include an instant-retry checkpoint`,
    );
  }

  for (let i = 0; i < ch3.rooms.length; i++) {
    for (let j = i + 1; j < ch3.rooms.length; j++) {
      assert.equal(
        roomsOverlap(ch3.rooms[i], ch3.rooms[j]),
        false,
        `Rooms ${ch3.rooms[i].level.id} and ${ch3.rooms[j].level.id} must not overlap`,
      );
    }
  }

  const errs = validateWorld(ch3).filter((issue) => issue.severity === 'error');
  assert.deepEqual(errs, [], `Chapter III must pass validateWorld with zero errors: ${errs.map((e) => e.message).join('; ')}`);

  const conns = computeWorldConnections(ch3);
  assert.equal(conns.length, 15, `Chapter III linear chain must have exactly 15 connections (got ${conns.length})`);
  const syncCheck = syncWorldBordersDetailed(cloneWorld(ch3));
  assert.equal(syncCheck.syncedCells, 0);
  assert.equal(syncCheck.carvedSeams, 0);
  assert.equal(syncCheck.closedOrphans, 0);

  const parsed = parseWorldJson(serializeWorldJson(ch3));
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.equal(parsed.world.rooms.length, 16);
});

test('Chapter III optimal path solver completes all 16 linear platforming rooms without gravityFlip', () => {
  const ch3 = createChapterThreeWorld();
  const route = computeWorldOptimalPath(ch3);
  assert.equal(route.reachable, true, `Chapter III must be 100% solvable (got reason: ${route.reason})`);
  assert.equal(route.roomsVisited.length, 16, `Chapter III linear path must visit all 16 rooms (got ${route.roomsVisited.length})`);
  assert.ok(route.roomsVisited.includes('c3_s16_titanium_crown'), 'Chapter III route must reach S16 Titanium Crown');
  assert.equal(route.requiredAbilities.includes('gravityFlip'), false, 'Chapter III must never require gravityFlip');
  assert.ok(route.steps.some((s) => s.action === 'exit'), 'Chapter III route must reach the final exit');
});

test('Chapter III live simulation spawns safely, blocks gravityFlip, and fires room-scoped portal momentum in S11', () => {
  const ch3 = createChapterThreeWorld();
  const compiled = compileWorldToContinuousPlayfield(ch3);
  const sim = new GameSimulation(compiled.level);
  sim.loadLevel(compiled.level, true, { worldMode: true, continuousWorld: compiled });

  const startHp = sim.player.hp;
  for (let i = 0; i < 60; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.pendingCutsceneTrigger, 'c3_cs_intro', 'Chapter III intro cutscene must trigger at spawn');
  assert.equal(sim.player.hp, startHp, 'Nova must survive 60 idle frames at Chapter III spawn');
  assert.equal(sim.outcome, 'none');

  sim.triggerFlip();
  assert.equal(sim.player.gravDir, 1, 'Gravity Flip must remain blocked in Chapter III');

  // Verify S11 PORTAL_A momentum warp stays room-scoped
  const s11 = compiled.regions.find((r) => r.id === 'c3_s11_portal_slingshot')!;
  assert.ok(s11);
  const portalsA: Array<{ col: number; row: number }> = [];
  for (let r = s11.localRow0; r < s11.localRow0 + s11.rows; r++) {
    for (let c = s11.localCol0; c < s11.localCol0 + s11.cols; c++) {
      if (compiled.level.tiles[r][c] === TileType.PORTAL_A) portalsA.push({ col: c, row: r });
    }
  }
  assert.equal(portalsA.length, 2, 'S11 must contain exactly 2 PORTAL_A tiles');
  // Enter via the lower-left entry portal (higher row) -> exits at upper-right rot=1 portal launching rightward!
  const entryA = portalsA[0].row > portalsA[1].row ? portalsA[0] : portalsA[1];
  const exitA = entryA === portalsA[0] ? portalsA[1] : portalsA[0];
  sim.player.portalCd = 0;
  sim.player.x = (entryA.col + 0.5) * TILE_SIZE;
  sim.player.y = (entryA.row + 0.5) * TILE_SIZE;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.step(1 / 60, idleInput);
  const dCol = Math.floor(sim.player.x / TILE_SIZE);
  const dRow = Math.floor(sim.player.y / TILE_SIZE);
  assert.ok(
    Math.abs(dCol - exitA.col) <= 1 && Math.abs(dRow - exitA.row) <= 1,
    `PORTAL_A in S11 must warp to sibling (${exitA.col},${exitA.row}), got (${dCol},${dRow})`,
  );
  assert.ok(sim.player.vx >= 250, `S11 Portal A exit (rot=1) must launch Nova rightward (vx=${sim.player.vx})`);
});

test('Dash maintains full 820px/s speed while holding movement, holds flat elevation mid-air, buffers input, nudges ledge corners, and cancels on solid wall impact', () => {
  const lvl = createEmptyLevel('Dash Physics Lab', 0, 30, 14);
  lvl.abilities.dash = true;
  lvl.abilities.doubleJump = true;
  for (let c = 1; c < 29; c++) lvl.tiles[12][c] = TileType.SOLID;
  // Ledge at col 14, row 10 (top at y = 640) for corner-nudge test, and solid wall at col 22
  lvl.tiles[10][14] = TileType.SOLID;
  lvl.tiles[9][22] = TileType.SOLID;
  lvl.tiles[10][22] = TileType.SOLID;
  lvl.tiles[11][22] = TileType.SOLID;

  const sim = new GameSimulation(lvl);
  // 1. Mid-air horizontal Dash while holding Right -> full 820px/s (not clamped to 325) & ZERO gravity drop!
  sim.player.x = 4 * TILE_SIZE;
  sim.player.y = 7 * TILE_SIZE;
  sim.player.vx = 0;
  sim.player.vy = 240; // falling mid-air
  sim.player.grounded = false;
  const startX = sim.player.x;
  const startY = sim.player.y;

  sim.triggerDash({ ...idleInput, right: true });
  for (let i = 0; i < 9; i++) {
    sim.step(1 / 60, { ...idleInput, right: true });
    assert.equal(sim.player.vx, 820, `Frame ${i}: Dash vx must stay at 820 even while holding Right`);
    assert.equal(sim.player.vy, 0, `Frame ${i}: Horizontal air-Dash must cancel gravity (vy=0)`);
  }
  assert.ok(
    sim.player.x - startX >= 115,
    `9 frames of 820px/s Dash must cover >=115px (covered ${(sim.player.x - startX).toFixed(1)}px)`,
  );
  assert.ok(
    Math.abs(sim.player.y - startY) < 0.01,
    `Horizontal air-Dash must maintain exact flat elevation (dy=${(sim.player.y - startY).toFixed(2)})`,
  );

  // 2. Dash input buffer: pressing Dash with 0.05s cooldown left fires automatically once dashCd hits 0
  sim.player.dashTimer = 0;
  sim.player.dashCd = 0.05;
  sim.player.x = 6 * TILE_SIZE;
  sim.player.y = 7 * TILE_SIZE;
  sim.triggerDash({ ...idleInput, right: true });
  assert.equal(sim.player.dashTimer, 0, 'Dash must not fire prematurely while dashCd > 0');
  assert.ok(sim.player.dashBuf > 0, 'Dash must buffer input during cooldown');
  for (let i = 0; i < 5; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.ok(sim.player.dashTimer > 0, 'Buffered Dash must auto-fire as soon as dashCd expires');

  // 3. Celeste-style 10px vertical corner nudge: feet grazing top of solid tile (14,10) by 6px glides over it
  sim.player.dashTimer = 0;
  sim.player.dashCd = 0;
  sim.player.dashBuf = 0;
  sim.player.x = 13.4 * TILE_SIZE;
  sim.player.y = 10 * TILE_SIZE - sim.player.h * 0.5 + 6; // feet 6px below top lip of (14,10)
  sim.player.grounded = false;
  sim.triggerDash({ ...idleInput, right: true });
  for (let i = 0; i < 8; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.ok(
    sim.player.x > 14.5 * TILE_SIZE,
    `Dash grazing ledge lip by 6px must smoothly nudge up and clear col 14 (got x=${(sim.player.x / TILE_SIZE).toFixed(2)})`,
  );

  // 4. Slamming squarely into solid wall at col 22 cancels dashTimer immediately
  sim.player.dashTimer = 0;
  sim.player.dashCd = 0;
  sim.player.dashBuf = 0;
  sim.player.x = 21.3 * TILE_SIZE;
  sim.player.y = 10.5 * TILE_SIZE;
  sim.triggerDash({ ...idleInput, right: true });
  for (let i = 0; i < 4; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.equal(sim.player.dashTimer, 0, 'Slamming squarely into a solid wall must cancel dashTimer cleanly');
});

test('All 7 new platforming tiles (DREAM, WIND, BEAT_A/B, BUMPER, GLASS, ELECTRO_WALL) behave accurately', () => {
  const lvl = createEmptyLevel('New Tiles Lab', 3, 40, 16);
  lvl.abilities = { gravityFlip: false, dash: true, freeze: true, slowTime: true, magnet: true, doubleJump: true, hacking: false };
  for (let c = 1; c < 39; c++) lvl.tiles[13][c] = TileType.SOLID;

  // 1. DREAM block wall at cols 7..8, rows 10..12
  for (let r = 10; r <= 12; r++) {
    lvl.tiles[r][7] = TileType.DREAM;
    lvl.tiles[r][8] = TileType.DREAM;
  }
  // 2. WIND turbine blowing UP at (12, 12) rot=0
  lvl.tiles[12][12] = TileType.WIND;
  lvl.rotations![12][12] = 0;
  // 3. BEAT_A at (16, 11) and BEAT_B at (18, 11)
  lvl.tiles[11][16] = TileType.BEAT_A;
  lvl.tiles[11][18] = TileType.BEAT_B;
  // 4. BUMPER diagonal ↗ (rot=0) at (22, 11)
  lvl.tiles[11][22] = TileType.BUMPER;
  lvl.rotations![11][22] = 0;
  // 5. Cryo GLASS bridge at (26..27, 11)
  lvl.tiles[11][26] = TileType.GLASS;
  lvl.tiles[11][27] = TileType.GLASS;
  // 6. ELECTRO_WALL vertical pillar at col 32, rows 7..12
  for (let r = 7; r <= 12; r++) lvl.tiles[r][32] = TileType.ELECTRO_WALL;

  const sim = new GameSimulation(lvl);

  // DREAM: solid while walking, passable during Dash + resets dashCd & airJumpsLeft on exit!
  assert.equal(sim.isTileSolid(7, 11, false), true, 'DREAM block must be solid when not dashing');
  sim.player.x = 6.2 * TILE_SIZE;
  sim.player.y = 11.5 * TILE_SIZE;
  sim.player.grounded = false;
  sim.player.airJumpsLeft = 0;
  sim.triggerDash({ ...idleInput, right: true });
  for (let i = 0; i < 20; i++) sim.step(1 / 60, { ...idleInput, right: true });
  assert.ok(sim.player.x > 9.0 * TILE_SIZE, `Nova must phase cleanly through DREAM block (x=${(sim.player.x / TILE_SIZE).toFixed(2)})`);
  assert.equal(sim.player.dashCd, 0, 'Exiting DREAM block must reset dashCd');
  assert.ok(sim.player.airJumpsLeft >= 1, 'Exiting DREAM block must refill airJumpsLeft');

  // WIND: pushes Nova upward when active, stops completely when Cryo Freeze [E] is active!
  sim.player.x = 12.5 * TILE_SIZE;
  sim.player.y = 10.5 * TILE_SIZE;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.grounded = false;
  sim.player.dashTimer = 0;
  for (let i = 0; i < 15; i++) sim.step(1 / 60, idleInput);
  assert.ok(sim.player.vy < -60, `Upward WIND turbine must lift Nova (vy=${sim.player.vy.toFixed(1)})`);

  // Freeze turbine -> Nova falls under normal gravity
  sim.player.freezeTimer = 2.0;
  sim.player.x = 12.5 * TILE_SIZE;
  sim.player.y = 10.5 * TILE_SIZE;
  sim.player.vy = 0;
  for (let i = 0; i < 15; i++) sim.step(1 / 60, idleInput);
  assert.ok(sim.player.vy > 150, `Frozen WIND turbine must stop airflow so Nova falls normally (vy=${sim.player.vy.toFixed(1)})`);
  sim.player.freezeTimer = 0;

  // BEAT_A / BEAT_B: alternates every 1.6s, dilated to 0.35x during Slow Time!
  const initPhase = sim.beatPhaseOn;
  assert.equal(sim.isTileSolid(16, 11), initPhase, 'BEAT_A solidity matches beatPhaseOn');
  assert.equal(sim.isTileSolid(18, 11), !initPhase, 'BEAT_B solidity is opposite of beatPhaseOn');
  sim.beatTimer = 0;
  sim.player.slowTimer = 2.0;
  for (let i = 0; i < 60; i++) sim.step(1 / 60, idleInput); // 1.0s real -> 0.35s beat time
  assert.equal(sim.beatPhaseOn, initPhase, 'Slow Time must dilate Beat Block tempo');
  sim.player.slowTimer = 0;
  for (let i = 0; i < 100; i++) sim.step(1 / 60, idleInput); // > 1.6s -> toggles!
  assert.equal(sim.beatPhaseOn, !initPhase, 'Beat Blocks must alternate phase after 1.6s');

  // BUMPER: diagonal ↗ supersonic launch + resets dashCd & airJumpsLeft
  sim.player.x = 22.5 * TILE_SIZE;
  sim.player.y = 11.5 * TILE_SIZE;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.dashCd = 0.5;
  sim.player.airJumpsLeft = 0;
  sim.player.bumperCd = 0;
  sim.step(1 / 60, idleInput);
  assert.ok(sim.player.vx > 480 && sim.player.vy < -480, `Diagonal ↗ BUMPER must launch Nova (vx=${sim.player.vx.toFixed(1)}, vy=${sim.player.vy.toFixed(1)})`);
  assert.equal(sim.player.dashCd, 0, 'BUMPER must reset dashCd');
  assert.ok(sim.player.airJumpsLeft >= 1, 'BUMPER must refill airJumpsLeft');

  // GLASS: shatters when Nova stands still, survives when Cryo Freeze [E] is active!
  sim.player.freezeTimer = 2.0;
  sim.player.x = 26.5 * TILE_SIZE;
  sim.player.y = 11 * TILE_SIZE - sim.player.h * 0.5;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.grounded = true;
  for (let i = 0; i < 20; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.isTileSolid(26, 11), true, 'Cryo GLASS must stay intact while Cryo Freeze [E] is active');

  sim.player.freezeTimer = 0;
  for (let i = 0; i < 20; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.isTileSolid(26, 11), false, 'Cryo GLASS must shatter when Nova stops on it without Cryo Freeze');

  // ELECTRO_WALL: solid wall that blocks Wall-Slide & Wall-Jump
  sim.player.x = 32 * TILE_SIZE - sim.player.w * 0.5 - 1;
  sim.player.y = 9.5 * TILE_SIZE;
  sim.player.vx = 0;
  sim.player.vy = 260;
  sim.player.grounded = false;
  sim.step(1 / 60, { ...idleInput, right: true });
  assert.equal(sim.player.wallSlideDir, 0, 'ELECTRO_WALL must prevent Wall-Slide');
});

test('All 3 new platforming entities (dash_crystal, zip_track, grapple_node) and JSON serialization work cleanly', () => {
  const lvl = createEmptyLevel('New Entities Lab', 1, 36, 16);
  lvl.abilities = { gravityFlip: false, dash: true, freeze: true, slowTime: true, magnet: true, doubleJump: true, hacking: false };
  for (let c = 1; c < 35; c++) lvl.tiles[13][c] = TileType.SOLID;
  lvl.entities.push(
    { id: 'sp', kind: 'spawn', col: 2, row: 12 },
    { id: 'dc1', kind: 'dash_crystal', col: 8, row: 10 },
    { id: 'zt1', kind: 'zip_track', col: 14, row: 11, rotation: 0, moveDist: 5 },
    { id: 'gn1', kind: 'grapple_node', col: 26, row: 8 },
  );

  // JSON round-trip preserves all 3 new entity kinds & moveDist
  const raw = serializeLevelJson(lvl);
  const parsedRes = parseLevelJson(raw);
  assert.equal(parsedRes.ok, true, 'JSON with new platforming entities must parse cleanly');
  if (!parsedRes.ok) return;
  const parsed = parsedRes.level;
  assert.equal(parsed.entities.some((e) => e.kind === 'dash_crystal'), true, 'dash_crystal survives JSON round-trip');
  assert.equal(parsed.entities.some((e) => e.kind === 'zip_track' && e.moveDist === 5), true, 'zip_track survives JSON round-trip');
  assert.equal(parsed.entities.some((e) => e.kind === 'grapple_node'), true, 'grapple_node survives JSON round-trip');

  const sim = new GameSimulation(parsed);

  // 1. Dash Crystal refills dashCd & airJumpsLeft and enters regen timer
  sim.player.x = 8.5 * TILE_SIZE;
  sim.player.y = 10.5 * TILE_SIZE;
  sim.player.dashCd = 0.6;
  sim.player.airJumpsLeft = 0;
  sim.step(1 / 60, idleInput);
  assert.equal(sim.player.dashCd, 0, 'Dash Crystal must reset dashCd to 0');
  assert.ok(sim.player.airJumpsLeft >= 1, 'Dash Crystal must refill airJumpsLeft');
  assert.equal(sim.dashCrystals[0].active, false, 'Consumed Dash Crystal enters cooldown');
  assert.ok(sim.dashCrystals[0].respawnTimer > 2.0, 'Dash Crystal sets ~2.4s regen timer');

  // 2. Zip-Track launches at high speed when stepped on & imparts huge horizontal jump momentum!
  const zt = sim.zipTracks[0];
  sim.player.x = zt.x;
  sim.player.y = zt.y - zt.h * 0.5 - sim.player.h * 0.5;
  sim.player.vx = 0;
  sim.player.vy = 20;
  sim.player.grounded = true;
  for (let i = 0; i < 12; i++) sim.step(1 / 60, idleInput);
  assert.equal(zt.state, 'zip', 'Zip-Track must launch into zip state when ridden');
  assert.ok(zt.x > zt.startX + 40, `Zip-Track must race along its rail (dx=${(zt.x - zt.startX).toFixed(1)})`);
  sim.triggerJump();
  sim.step(1 / 60, { ...idleInput, jumpHeld: true });
  assert.ok(sim.player.vx > 340, `Jumping off active Zip-Track must inherit kinetic momentum (vx=${sim.player.vx.toFixed(1)})`);

  // 3. Grapple Node snaps tether within 290px & pulls Nova toward anchor!
  const gn = sim.grappleNodes[0];
  sim.player.x = gn.x - 190;
  sim.player.y = gn.y + 80;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.grounded = false;
  const snapped = sim.tryGrappleSnap();
  assert.equal(snapped, true, 'tryGrappleSnap must lock onto Grapple Node within 290px');
  assert.ok(sim.grappleActive !== null, 'grappleActive must be engaged');
  for (let i = 0; i < 12; i++) sim.step(1 / 60, idleInput);
  assert.ok(sim.player.x > gn.x - 100, 'Grapple tether must zip Nova swiftly toward anchor');
});

test('All 6 new movement mechanics (Wall-Jump, 8-Dir Dash, Wavedash, Pogo, Slam, Bunny-Hop) work cleanly', () => {
  const lvl = createEmptyLevel('Movement Mechanics Lab', 0, 38, 16);
  lvl.abilities = { gravityFlip: false, dash: true, freeze: true, slowTime: true, magnet: false, doubleJump: true, hacking: false };
  for (let c = 1; c < 37; c++) lvl.tiles[13][c] = TileType.SOLID;
  // Climbable solid wall at col 8, rows 6..12
  for (let r = 6; r <= 12; r++) lvl.tiles[r][8] = TileType.SOLID;
  // Floor spikes at col 14, row 12 for Pogo test
  lvl.tiles[12][14] = TileType.SPIKE;
  lvl.rotations![12][14] = 0;
  // CRACK floor at col 20, row 13 for Slam shatter test
  lvl.tiles[13][20] = TileType.CRACK;
  // BOUNCE pad at col 24, row 13 for Slam Super-Bounce test
  lvl.tiles[13][24] = TileType.BOUNCE;
  lvl.rotations![13][24] = 0;

  const sim = new GameSimulation(lvl);

  // 1. Wall-Slide & Wall-Jump on solid wall col 8
  sim.player.x = 8 * TILE_SIZE - sim.player.w * 0.5 - 1;
  sim.player.y = 9 * TILE_SIZE;
  sim.player.vx = 0;
  sim.player.vy = 420;
  sim.player.grounded = false;
  sim.player.airJumpsLeft = 1;
  sim.step(1 / 60, { ...idleInput, right: true });
  assert.equal(sim.player.wallSlideDir, 1, 'Holding toward solid wall mid-air must engage Wall-Slide');
  assert.ok(sim.player.vy <= 165, `Wall-Slide must cap fall speed near 155px/s (vy=${sim.player.vy.toFixed(1)})`);
  sim.triggerJump();
  sim.step(1 / 60, { ...idleInput, jumpHeld: true });
  assert.ok(sim.player.vx < -300 && sim.player.vy < -500, `Wall-Jump must kick away & upward (vx=${sim.player.vx.toFixed(1)}, vy=${sim.player.vy.toFixed(1)})`);
  assert.equal(sim.player.airJumpsLeft, 1, 'Wall-Jump must preserve Double Jump');

  // 2. 8-Direction Dash outside Zero-G (Up-Right diagonal)
  sim.player.x = 4 * TILE_SIZE;
  sim.player.y = 10 * TILE_SIZE;
  sim.player.dashCd = 0;
  sim.player.dashTimer = 0;
  sim.player.grounded = false;
  sim.triggerDash({ ...idleInput, right: true, up: true });
  assert.ok(sim.player.vx > 500 && sim.player.vy < -500, `8-Dir Dash must launch diagonally Up-Right (vx=${sim.player.vx.toFixed(1)}, vy=${sim.player.vy.toFixed(1)})`);

  // 3. Wavedash / Hyperdash: Jump on ground during Down-Right Dash -> huge vx + dashCd reset!
  sim.player.x = 3 * TILE_SIZE;
  sim.player.y = 13 * TILE_SIZE - sim.player.h * 0.5;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.grounded = true;
  sim.player.dashCd = 0;
  sim.player.dashTimer = 0;
  sim.triggerDash({ ...idleInput, right: true, down: true });
  sim.triggerJump();
  sim.step(1 / 60, { ...idleInput, right: true, jumpHeld: true });
  assert.ok(sim.player.vx >= 500 && sim.player.vy <= -450, `Wavedash must fire hyper-launch (vx=${sim.player.vx.toFixed(1)}, vy=${sim.player.vy.toFixed(1)})`);
  assert.equal(sim.player.dashCd, 0, 'Down-diagonal Wavedash must immediately reset dashCd');

  // 4. Pogo (Down + Jump mid-air over SPIKE at col 14, row 12) -> upward bounce + dash reset + zero damage!
  sim.player.x = 14.5 * TILE_SIZE;
  sim.player.y = 11.4 * TILE_SIZE;
  sim.player.vx = 0;
  sim.player.vy = 200;
  sim.player.grounded = false;
  sim.player.dashTimer = 0;
  sim.player.dashCd = 0.5;
  sim.player.airJumpsLeft = 0;
  sim.player.hp = 5;
  sim.triggerJump();
  sim.step(1 / 60, { ...idleInput, down: true, jumpHeld: true });
  assert.ok(sim.player.vy < -550, `Pogo on spikes must launch Nova upward (vy=${sim.player.vy.toFixed(1)})`);
  assert.equal(sim.player.dashCd, 0, 'Pogo hit must reset dashCd');
  assert.ok(sim.player.pogoGraceTimer > 0, 'Pogo hit grants brief spike grace');
  assert.equal(sim.player.hp, 5, 'Pogo strike must not hurt Nova');

  // 5. Plongée / Slam (Pure Down + Dash mid-air): shatters CRACK floor & super-bounces BOUNCE pad!
  sim.player.x = 20.5 * TILE_SIZE;
  sim.player.y = 11.5 * TILE_SIZE;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.grounded = false;
  sim.player.dashCd = 0;
  sim.player.dashTimer = 0;
  sim.triggerDash({ ...idleInput, down: true });
  assert.equal(sim.player.slamming, true, 'Pure Down + Dash mid-air must initiate Plongée / Slam');
  for (let i = 0; i < 12; i++) sim.step(1 / 60, idleInput);
  assert.equal(sim.tiles[13][20], TileType.AIR, 'Plongée / Slam must shatter CRACK floor beneath Nova');

  // Slam Super-Bounce on BOUNCE pad at (24, 13)
  sim.player.x = 24.5 * TILE_SIZE;
  sim.player.y = 11.8 * TILE_SIZE;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.grounded = false;
  sim.player.dashCd = 0;
  sim.player.dashTimer = 0;
  sim.triggerDash({ ...idleInput, down: true });
  let minVy = 0;
  for (let i = 0; i < 12; i++) {
    sim.step(1 / 60, idleInput);
    if (sim.player.vy < minVy) minVy = sim.player.vy;
  }
  assert.ok(minVy <= -1100, `Slam onto BOUNCE pad must trigger Super-Bounce ~-1200px/s (minVy=${minVy.toFixed(1)})`);

  // 6. Momentum Conservation (Bunny-Hop): landing at high speed & jumping within 0.13s preserves >420px/s!
  sim.player.x = 28 * TILE_SIZE;
  sim.player.y = 13 * TILE_SIZE - sim.player.h * 0.5 - 4;
  sim.player.vx = 520;
  sim.player.vy = 280;
  sim.player.grounded = false;
  sim.player.slamming = false;
  sim.player.dashTimer = 0;
  sim.player.airMomentumTimer = 0.5;
  sim.step(1 / 60, { ...idleInput, right: true }); // lands -> opens bunnyHopTimer!
  assert.ok(sim.player.bunnyHopTimer > 0, 'High-speed landing must open Bunny-Hop conservation window');
  sim.triggerJump();
  sim.step(1 / 60, { ...idleInput, right: true, jumpHeld: true });
  assert.ok(sim.player.vx >= 440, `Bunny-Hop jump must preserve horizontal momentum (vx=${sim.player.vx.toFixed(1)})`);
});

test('108. Top 4 Original Gravity Protocol Mechanics: Tesla Wire Surf, Cryo Piston 3x + Laser Grind, Kinetic Memory & Chrono Snap', () => {
  const lvl = createEmptyLevel('Original Signature Lab', 3, 40, 18);
  lvl.abilities = {
    gravityFlip: false,
    dash: true,
    freeze: true,
    slowTime: true,
    magnet: true,
    doubleJump: true,
    hacking: false,
  };
  for (let c = 1; c < 39; c++) lvl.tiles[14][c] = TileType.SOLID;

  // 1. Conducteur Tesla 90° circuit with a WireType.SWITCH along the path:
  //    (6, 10) TESLA_NODE -> wires (7..9, 10) -> SWITCH at (9, 9) -> TESLA_NODE at (9, 8)
  lvl.tiles[10][6] = TileType.TESLA_NODE;
  lvl.wires![10][6] = WireType.CONDUIT;
  lvl.wires![10][7] = WireType.CONDUIT;
  lvl.wires![10][8] = WireType.CONDUIT;
  lvl.wires![10][9] = WireType.CONDUIT;
  lvl.wires![9][9] = WireType.SWITCH;
  lvl.wires![8][9] = WireType.CONDUIT;
  lvl.tiles[8][9] = TileType.TESLA_NODE;

  // 2. Piston Cryo-Dilatant at (16, 14) pointing UP (rot 0) -> extends into rows 13, 12, 11 under Cryo Freeze [E]
  lvl.tiles[14][16] = TileType.CRYO_PISTON;
  lvl.rotations![14][16] = 0;

  // 3. Horizontal LASER_GATE grind rail across cols 21..24 at row 12 (rot 1 = horizontal)
  for (let c = 21; c <= 24; c++) {
    lvl.tiles[12][c] = TileType.LASER_GATE;
    lvl.rotations![12][c] = 1;
  }

  // 4. Pair of Kinetic Memory Blocks at (28, 12) and (32, 11)
  lvl.tiles[12][28] = TileType.KINETIC_MEM;
  lvl.tiles[11][32] = TileType.KINETIC_MEM;

  // 5. Collectible shard at (35, 13) for Chrono-Snap persistence check
  lvl.entities.push({ id: 'sig_sh1', kind: 'shard', col: 35, row: 13 });

  const sim = new GameSimulation(lvl);

  // --- Check 1: Conducteur Tesla 90° Wire Surf + Switch Toggle + Exit Boost ---
  sim.player.x = 5.6 * TILE_SIZE;
  sim.player.y = 10.5 * TILE_SIZE;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.grounded = false;
  sim.player.dashCd = 0;
  sim.triggerDash({ ...idleInput, right: true });
  let enteredTesla = false;
  let reachedEndAndLaunched = false;
  for (let i = 0; i < 45; i++) {
    sim.step(1 / 60, { ...idleInput, right: true });
    if (sim.teslaSurf) enteredTesla = true;
    if (enteredTesla && !sim.teslaSurf) {
      reachedEndAndLaunched = true;
      break;
    }
  }
  assert.equal(enteredTesla, true, 'Dashing into TESLA_NODE must start Tesla wire surfing');
  assert.equal(reachedEndAndLaunched, true, 'Tesla surf must round 90° corner and erupt at terminal TESLA_NODE');
  assert.equal(sim.activeSwitches.has(9 * lvl.cols + 9), true, 'Tesla surf must toggle WireType.SWITCH cells en route');
  assert.equal(sim.player.dashCd, 0, 'Tesla surf exit must refill Dash cooldown');
  assert.ok(sim.player.vy < -500, `Upward terminal Tesla surf must erupt upward (vy=${sim.player.vy.toFixed(1)})`);

  // --- Check 2: Piston Cryo-Dilatant (3x Solid Crystal Expansion + Catapult) ---
  assert.equal(sim.isTileSolid(16, 14, false), true, 'CRYO_PISTON housing is always solid');
  assert.equal(sim.isTileSolid(16, 13, false), false, 'Retracted piston shaft above housing is air when unfrozen');
  sim.player.x = 16.5 * TILE_SIZE;
  sim.player.y = 14 * TILE_SIZE - sim.player.h * 0.5;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.grounded = true;
  sim.player.freezeCd = 0;
  sim.triggerFreeze();
  let pistonCatapultVy = 0;
  for (let i = 0; i < 16; i++) {
    sim.step(1 / 60, idleInput);
    if (sim.player.vy < pistonCatapultVy) pistonCatapultVy = sim.player.vy;
  }
  assert.equal(sim.isTileSolid(16, 13, false), true, 'Cryo Piston cell 1 must solidify when frozen');
  assert.equal(sim.isTileSolid(16, 12, false), true, 'Cryo Piston cell 2 must solidify when frozen');
  assert.equal(sim.isTileSolid(16, 11, false), true, 'Cryo Piston cell 3 must solidify when frozen');
  assert.ok(pistonCatapultVy <= -650, `Expanding Cryo Piston must catapult Nova upward (minVy=${pistonCatapultVy.toFixed(1)})`);

  // --- Check 3: Surf sur Laser Cryo (Cryo Laser Grind vs lethal unfrozen beam) ---
  sim.player.freezeTimer = 0; // unfrozen
  sim.player.hp = 5;
  sim.player.invuln = 0;
  sim.player.x = 22.5 * TILE_SIZE;
  sim.player.y = 12.5 * TILE_SIZE;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.step(1 / 60, idleInput);
  assert.ok(sim.player.hp < 5, 'Unfrozen active LASER_GATE must still damage Nova');

  // Now freeze and grind across the crystallized laser beam with ZERO damage + boosted jump!
  sim.player.hp = 5;
  sim.player.invuln = 0;
  sim.player.freezeCd = 0;
  sim.triggerFreeze();
  sim.player.x = 21.5 * TILE_SIZE;
  sim.player.y = 12.5 * TILE_SIZE;
  sim.player.vx = 200;
  sim.player.vy = 0;
  sim.player.dashCd = 0.6;
  for (let i = 0; i < 6; i++) {
    sim.step(1 / 60, { ...idleInput, right: true });
  }
  assert.equal(sim.player.hp, 5, 'Cryo Freeze [E] must make LASER_GATE completely safe to grind');
  assert.ok(sim.player.laserGrindTimer > 0, 'Touching frozen LASER_GATE must engage Cryo Laser Grind');
  assert.ok(sim.player.vx >= 500, `Cryo Laser Grind must propel Nova smoothly (vx=${sim.player.vx.toFixed(1)})`);
  assert.equal(sim.player.dashCd, 0, 'Cryo Laser Grind must refresh Dash cooldown');
  sim.triggerJump();
  sim.step(1 / 60, { ...idleInput, right: true, jumpHeld: true });
  assert.ok(sim.player.vy <= -580, `Jumping off crystallized laser beam must launch Nova upward (vy=${sim.player.vy.toFixed(1)})`);

  // --- Check 4: Bloc Mémoire Cinétique (Record Pass 1 -> Replay Pass 2 on downstream block) ---
  sim.player.freezeTimer = 0;
  sim.kineticWave = null;
  sim.player.x = 28.5 * TILE_SIZE;
  sim.player.y = 12.5 * TILE_SIZE;
  sim.player.vx = 520;
  sim.player.vy = -420;
  sim.step(1 / 60, idleInput);
  const kw = sim.kineticWave as { vx: number; vy: number } | null;
  assert.ok(kw !== null, 'First high-speed pass through KINETIC_MEM must record velocity vector');
  assert.ok(kw!.vx > 300 && kw!.vy < -200, 'Recorded vector must preserve diagonal direction');

  // Touch second downstream KINETIC_MEM at (32, 11) from low speed -> instant replay & Dash reset!
  sim.player.x = 32.5 * TILE_SIZE;
  sim.player.y = 11.5 * TILE_SIZE;
  sim.player.vx = 20;
  sim.player.vy = 120;
  sim.player.dashCd = 0.7;
  sim.step(1 / 60, idleInput);
  assert.ok(sim.player.vx > 380 && sim.player.vy < -280, `Downstream KINETIC_MEM must replay recorded vector (vx=${sim.player.vx.toFixed(1)}, vy=${sim.player.vy.toFixed(1)})`);
  assert.equal(sim.player.dashCd, 0, 'Kinetic Memory replay must reset Dash cooldown');

  // --- Check 5: Ancrage Temporel [T] (Chrono-Snap preserves collected shard while snapping back!) ---
  sim.player.x = 31.5 * TILE_SIZE;
  sim.player.y = 13.5 * TILE_SIZE;
  sim.player.vx = 0;
  sim.player.vy = 0;
  sim.player.chronoSnapCd = 0;
  sim.player.dashCd = 0.7;
  const anchorX = sim.player.x;
  const anchorY = sim.player.y;
  assert.equal(sim.triggerChronoSnap(), true, 'First Chrono-Snap press must drop temporal anchor');
  assert.ok(sim.chronoAnchor !== null, 'chronoAnchor must be active for 3s');

  // Dive right to grab shard at (35, 13)
  sim.hitstop = 0;
  sim.player.x = 35.5 * TILE_SIZE;
  sim.player.y = 13.5 * TILE_SIZE;
  sim.step(1 / 60, idleInput);
  const shardEnt = sim.collectibles.find((c) => c.id === 'sig_sh1')!;
  assert.equal(shardEnt.collected, true, 'Nova must collect the shard before snapping back');

  // Press 2: Snap back to anchor while keeping shard & refilling Dash!
  assert.equal(sim.triggerChronoSnap(), true, 'Second Chrono-Snap press must rewind Nova to anchor');
  assert.equal(sim.chronoAnchor, null, 'chronoAnchor clears after snap');
  assert.ok(Math.hypot(sim.player.x - anchorX, sim.player.y - anchorY) < 2, 'Nova must snap precisely back to anchor coords');
  assert.equal(shardEnt.collected, true, 'Chrono-Snap must preserve collected shards & world progress');
  assert.equal(sim.player.dashCd, 0, 'Chrono-Snap rewind must reset Dash cooldown');

  // --- Check 6: Original Editor Palette & Chapter III zero-Celeste integrity ---
  const ids = PALETTE_ITEMS.map((p) => p.id);
  assert.ok(ids.includes('tile_tesla_node') && ids.includes('tile_cryo_piston') && ids.includes('tile_kinetic_mem'), 'Palette must expose all 3 original signature blocks');
  assert.equal(ids.includes('tile_dream'), false, 'Palette must not include Celeste-style Dream Block');
  assert.equal(ids.includes('ent_dash_crystal'), false, 'Palette must not include Celeste-style Dash Crystal');
  assert.equal(ids.includes('ent_zip_track'), false, 'Palette must not include Celeste-style Zip-Track');

  const c3 = createChapterThreeWorld();
  let teslaCount = 0;
  let pistonCount = 0;
  let kineticCount = 0;
  for (const r of c3.rooms) {
    assert.equal(r.level.abilities.gravityFlip, false, `Chapter III room ${r.level.id} must keep gravityFlip disabled`);
    for (const row of r.level.tiles) {
      for (const t of row) {
        assert.notEqual(t, TileType.DREAM, `Chapter III room ${r.level.id} must not use Dream Blocks`);
        if (t === TileType.TESLA_NODE) teslaCount++;
        if (t === TileType.CRYO_PISTON) pistonCount++;
        if (t === TileType.KINETIC_MEM) kineticCount++;
      }
    }
    for (const ent of r.level.entities) {
      assert.notEqual(ent.kind, 'dash_crystal', `Chapter III room ${r.level.id} must not use dash_crystal`);
      assert.notEqual(ent.kind, 'zip_track', `Chapter III room ${r.level.id} must not use zip_track`);
    }
  }
  assert.ok(teslaCount >= 4 && pistonCount >= 2 && kineticCount >= 4, `Chapter III must showcase all original mechanics (tesla=${teslaCount}, piston=${pistonCount}, kinetic=${kineticCount})`);
});

test('Chapter IV (Réseau Tesla): 12 compact screens, strict 2-block purity (Tesla + Kinetic Memory), 0 overlaps, 11 symmetric seams, JSON round-trip', () => {
  const c4 = createChapterFourWorld();
  assert.equal(c4.id, 'world_starter_chapter4_tesla');
  assert.equal(c4.rooms.length, 12, 'Chapter IV must contain exactly 12 compact precision screens');
  assert.equal(c4.startAbilities.gravityFlip, false, 'Chapter IV must keep gravityFlip disabled');
  assert.equal(c4.startAbilities.dash, true, 'Chapter IV must enable Dash');
  assert.equal(c4.startAbilities.doubleJump, true, 'Chapter IV must enable Double Jump');
  assert.equal(c4.startAbilities.freeze, false, 'Chapter IV must keep pure athletic kit (no Cryo Freeze)');
  assert.equal(c4.startAbilities.slowTime, false, 'Chapter IV must keep pure athletic kit (no Slow Time)');
  assert.equal(c4.startAbilities.hacking, false, 'Chapter IV must keep pure athletic kit (no Hacking)');

  const validationErrors = validateWorld(c4).filter((i) => i.severity === 'error');
  assert.equal(validationErrors.length, 0, `Chapter IV must have zero validation errors: ${JSON.stringify(validationErrors)}`);

  const conns = computeWorldConnections(c4);
  assert.equal(conns.length, 11, 'Chapter IV must have 11 contiguous border openings chaining R01..R12');
  assert.ok(
    conns.every((c) => c.openCount === 4 && c.oneSidedCount === 0),
    `Every Chapter IV seam must be a clean 4-tile symmetric doorway: ${JSON.stringify(conns.filter((c) => c.openCount !== 4 || c.oneSidedCount !== 0))}`
  );

  // Strict 2-mechanic purity: ONLY TESLA_NODE, KINETIC_MEM, E_GATE + basic architecture (AIR, SOLID, SPIKE, PLASMA, ONEWAY)
  const allowedTiles = new Set<TileType>([
    TileType.AIR,
    TileType.SOLID,
    TileType.SPIKE,
    TileType.PLASMA,
    TileType.ONEWAY,
    TileType.TESLA_NODE,
    TileType.KINETIC_MEM,
    TileType.E_GATE,
  ]);
  const enemyKinds = new Set(['drone', 'turret', 'crawler', 'shield', 'glaive', 'boss_core']);
  let teslaNodes = 0;
  let kineticBlocks = 0;
  let eGates = 0;
  let exitCount = 0;

  for (const r of c4.rooms) {
    assert.ok(r.level.cols <= 26 && r.level.rows <= 20, `Room ${r.level.id} must stay compact (${r.level.cols}x${r.level.rows})`);
    assert.equal(r.level.abilities.gravityFlip, false, `Room ${r.level.id} must disable gravityFlip`);
    for (let row = 0; row < r.level.rows; row++) {
      for (let col = 0; col < r.level.cols; col++) {
        const t = r.level.tiles[row][col];
        assert.ok(
          allowedTiles.has(t),
          `Chapter IV room ${r.level.id} (${col},${row}) uses forbidden non-signature tile ${TileType[t]} (${t})`
        );
        if (t === TileType.TESLA_NODE) teslaNodes++;
        if (t === TileType.KINETIC_MEM) kineticBlocks++;
        if (t === TileType.E_GATE) eGates++;
      }
    }
    for (const ent of r.level.entities) {
      assert.equal(enemyKinds.has(ent.kind), false, `Chapter IV room ${r.level.id} must have zero enemies (found ${ent.kind})`);
      assert.notEqual(ent.kind, 'dash_crystal');
      assert.notEqual(ent.kind, 'zip_track');
      if (ent.kind === 'exit') exitCount++;
    }
  }

  assert.ok(teslaNodes >= 12, `Chapter IV must deeply utilize Tesla Nodes (got ${teslaNodes})`);
  assert.ok(kineticBlocks >= 14, `Chapter IV must deeply utilize Kinetic Memory Blocks (got ${kineticBlocks})`);
  assert.ok(eGates >= 8, `Chapter IV must integrate Electric Gate circuits (got ${eGates})`);
  assert.equal(exitCount, 1, 'Chapter IV must end with exactly 1 Victory Exit Portal in R12');

  // JSON round-trip integrity
  const parsed = parseWorldJson(serializeWorldJson(c4));
  assert.equal(parsed.ok, true, parsed.ok ? '' : parsed.error);
  if (parsed.ok) {
    assert.equal(parsed.world.rooms.length, 12);
    assert.equal(parsed.world.id, c4.id);
  }
});

test('Chapter IV (Réseau Tesla): optimal path solver completes all 12 rooms from R01 Spawn to R12 Victory Portal without gravityFlip', () => {
  const c4 = createChapterFourWorld();
  const route = computeWorldOptimalPath(c4);
  assert.equal(
    route.reachable,
    true,
    `Chapter IV must be 100% solvable from R01 Spawn to R12 Exit without gravityFlip! reason=${route.reason} visited=${route.roomsVisited.length}/12 (${route.roomsVisited.join(', ')})`
  );
  assert.equal(route.roomsVisited.length, 12, `Optimal path must traverse all 12 rooms (got ${route.roomsVisited.length})`);
  assert.ok(route.roomsVisited.includes('c4_r12_overload_finale'), 'Chapter IV route must reach R12 Surtension');
  assert.equal(route.requiredAbilities.includes('gravityFlip'), false, 'Chapter IV must never require gravityFlip');
  assert.ok(route.steps.some((s) => s.action === 'exit'), 'Chapter IV route must reach the final Victory Exit Portal');
});

test('Chapter IV (Réseau Tesla): live physics verify R07 Tesla-to-Kinetic capture and R08 mid-flight Switch opening E_GATE', () => {
  const c4 = createChapterFourWorld();

  // --- R07 (Transfert de Flux): Dash into TESLA_NODE (5, 12) -> erupt into KINETIC_MEM (9, 12) ---
  const r07 = c4.rooms.find((r) => r.level.id === 'c4_r07_flux_transfer')!.level;
  const sim7 = new GameSimulation(r07);
  sim7.player.x = 4.6 * TILE_SIZE;
  sim7.player.y = 12.5 * TILE_SIZE;
  sim7.player.vx = 0;
  sim7.player.vy = 0;
  sim7.player.grounded = false;
  sim7.player.dashCd = 0;
  sim7.triggerDash({ ...idleInput, right: true });
  let r07Surfed = false;
  let r07CapturedKinetic = false;
  for (let i = 0; i < 45; i++) {
    sim7.step(1 / 60, { ...idleInput, right: true });
    if (sim7.teslaSurf) r07Surfed = true;
    if (sim7.kineticWave && sim7.kineticWave.vx > 300) {
      r07CapturedKinetic = true;
      break;
    }
  }
  assert.equal(r07Surfed, true, 'R07: Dashing into TESLA_NODE (5,12) must initiate Tesla surf');
  assert.equal(r07CapturedKinetic, true, 'R07: Tesla eruption must auto-charge KINETIC_MEM (9,12) with high eastward momentum');

  // --- R08 (Court-Circuit): Dash into TESLA_NODE (6, 11) -> flip SWITCH (10, 6) -> open E_GATE (19, 10..13) ---
  const r08 = c4.rooms.find((r) => r.level.id === 'c4_r08_short_circuit')!.level;
  const sim8 = new GameSimulation(r08);
  assert.equal(sim8.isTileSolid(19, 11, false), true, 'R08: E_GATE at col 19 must start sealed before switch flip');
  sim8.player.x = 5.5 * TILE_SIZE;
  sim8.player.y = 11.5 * TILE_SIZE;
  sim8.player.vx = 0;
  sim8.player.vy = 0;
  sim8.player.grounded = false;
  sim8.player.dashCd = 0;
  sim8.triggerDash({ ...idleInput, right: true });
  let r08Surfed = false;
  let r08Exited = false;
  for (let i = 0; i < 130; i++) {
    sim8.step(1 / 60, { ...idleInput, right: true });
    if (sim8.teslaSurf) r08Surfed = true;
    if (r08Surfed && !sim8.teslaSurf && !r08Exited) {
      r08Exited = true;
    }
  }
  assert.equal(r08Surfed, true, 'R08: Dashing into TESLA_NODE (6,11) must initiate inverted-U Tesla surf');
  assert.equal(r08Exited, true, 'R08: Nova must complete full overhead Tesla circuit and exit at terminal node (18,11)');
  assert.equal(sim8.activeSwitches.has(6 * r08.cols + 10), true, 'R08: Tesla surf must toggle WireType.SWITCH at (10,6) mid-flight');
  assert.equal(sim8.isTileSolid(19, 11, false), false, 'R08: Powered E_GATE at (19,11) must be fully open when Nova arrives!');
});

test('Chapter V (Zéro Absolu): 24 rooms across 3-tier switchback mountain, 0 overlaps, 23 symmetric 4-tile seams, distinct Cryo x Chrono kit, JSON round-trip', () => {
  const c5 = createChapterFiveWorld();
  assert.equal(c5.id, 'world_starter_chapter5_cryo');
  assert.equal(c5.rooms.length, 24, 'Chapter V must contain 24 handcrafted rooms');
  assert.equal(c5.startAbilities.gravityFlip, false, 'Chapter V must disable gravityFlip');
  assert.equal(c5.startAbilities.dash, true);
  assert.equal(c5.startAbilities.doubleJump, true);
  assert.equal(c5.startAbilities.freeze, true, 'Chapter V must enable Cryo-Freeze [E]');
  assert.equal(c5.startAbilities.slowTime, true, 'Chapter V must enable Chrono-Snap [T] / Slow Time');
  assert.equal(c5.startAbilities.hacking, false);

  const errors = validateWorld(c5).filter((i) => i.severity === 'error');
  assert.equal(errors.length, 0, `Chapter V must have zero validation errors: ${JSON.stringify(errors)}`);

  const conns = computeWorldConnections(c5);
  assert.equal(conns.length, 23, `Chapter V must have 23 symmetric border passages chaining C01..C24 (got ${conns.length})`);
  assert.ok(
    conns.every((c) => c.openCount === 4 && c.oneSidedCount === 0),
    `All 23 Chapter V seams must be symmetric 4-tile openings: ${JSON.stringify(conns.filter((c) => c.openCount !== 4 || c.oneSidedCount !== 0))}`
  );

  const enemyKinds = new Set(['drone', 'turret', 'crawler', 'shield', 'glaive', 'boss_core']);
  let cryoPistons = 0;
  let laserGates = 0;
  let waterTiles = 0;
  let fallTiles = 0;
  let exitCount = 0;
  const pistonRots = new Set<number>();

  for (const r of c5.rooms) {
    assert.equal(r.level.abilities.gravityFlip, false, `Room ${r.level.id} must disable gravityFlip`);
    for (let row = 0; row < r.level.rows; row++) {
      for (let col = 0; col < r.level.cols; col++) {
        const t = r.level.tiles[row][col];
        assert.notEqual(t, TileType.TESLA_NODE, `Chapter V room ${r.level.id} must stay distinct from Chapter IV (no TESLA_NODE)`);
        assert.notEqual(t, TileType.KINETIC_MEM, `Chapter V room ${r.level.id} must stay distinct from Chapter IV (no KINETIC_MEM)`);
        if (t === TileType.CRYO_PISTON) {
          cryoPistons++;
          pistonRots.add((r.level.rotations?.[row]?.[col] ?? 0) & 3);
        }
        if (t === TileType.LASER_GATE) laserGates++;
        if (t === TileType.WATER) waterTiles++;
        if (t === TileType.FALL) fallTiles++;
      }
    }
    for (const ent of r.level.entities) {
      assert.equal(enemyKinds.has(ent.kind), false, `Chapter V room ${r.level.id} must have zero enemies (found ${ent.kind})`);
      if (ent.kind === 'exit') exitCount++;
    }
  }

  assert.ok(cryoPistons >= 18, `Chapter V must deeply use Cryo Pistons (got ${cryoPistons})`);
  assert.equal(pistonRots.size, 4, `Chapter V must showcase all 4 Cryo Piston orientations (got ${Array.from(pistonRots).join(',')})`);
  assert.ok(laserGates >= 60, `Chapter V must deeply use Cryo Laser Grind rails (got ${laserGates})`);
  assert.ok(waterTiles >= 40, `Chapter V must deeply use Cryo Water basins (got ${waterTiles})`);
  assert.ok(fallTiles >= 12, `Chapter V must integrate Crumble Bridges (got ${fallTiles})`);
  assert.equal(exitCount, 1, 'Chapter V must end with exactly 1 Victory Exit Portal in C24');

  const parsed = parseWorldJson(serializeWorldJson(c5));
  assert.equal(parsed.ok, true, parsed.ok ? '' : parsed.error);
  if (parsed.ok) assert.equal(parsed.world.rooms.length, 24);
});

test('Chapter V (Zéro Absolu): optimal path solver traverses all 24 rooms across 3 switchback tiers without gravityFlip', () => {
  const c5 = createChapterFiveWorld();
  const route = computeWorldOptimalPath(c5);
  assert.equal(
    route.reachable,
    true,
    `Chapter V must be 100% solvable from C01 Spawn to C24 Crown Exit without gravityFlip! reason=${route.reason} visited=${route.roomsVisited.length}/24 (${route.roomsVisited.join(', ')})`
  );
  assert.equal(route.roomsVisited.length, 24, `Optimal path must traverse all 24 rooms (got ${route.roomsVisited.length})`);
  assert.ok(route.roomsVisited.includes('c5_c24_absolute_zero_crown'), 'Route must reach C24 Crown Victory Portal');
  assert.equal(route.requiredAbilities.includes('gravityFlip'), false, 'Chapter V must never require gravityFlip');
  assert.ok(route.steps.some((s) => s.action === 'exit'), 'Route must reach the final Victory Exit Portal');
});

test('Chapter V (Zéro Absolu): live physics verify C02 Cryo Piston catapult, C05 Cryo Laser Grind, and C11 Chrono-Snap Key vault', () => {
  const c5 = createChapterFiveWorld();

  // --- C02: Upward CRYO_PISTON at (6, 13) catapults Nova upward when Cryo Freeze [E] triggers ---
  const c02 = c5.rooms.find((r) => r.level.id === 'c5_c02_piston_catapult')!.level;
  const sim2 = new GameSimulation(c02);
  sim2.player.x = 6.5 * TILE_SIZE;
  sim2.player.y = 13 * TILE_SIZE - sim2.player.h * 0.5;
  sim2.player.vx = 0;
  sim2.player.vy = 0;
  sim2.player.grounded = true;
  sim2.player.freezeCd = 0;
  sim2.triggerFreeze();
  let minVy = 0;
  for (let i = 0; i < 16; i++) {
    sim2.step(1 / 60, idleInput);
    if (sim2.player.vy < minVy) minVy = sim2.player.vy;
  }
  assert.ok(minVy <= -650, `C02: Cryo Piston (6,13) must catapult Nova upward (minVy=${minVy.toFixed(1)})`);

  // --- C05: Frozen horizontal LASER_GATE at (6..12, 12) grinds Nova at high speed with 0 damage ---
  const c05 = c5.rooms.find((r) => r.level.id === 'c5_c05_light_rail')!.level;
  const sim5 = new GameSimulation(c05);
  sim5.player.hp = 5;
  sim5.player.invuln = 0;
  sim5.player.freezeCd = 0;
  sim5.triggerFreeze();
  sim5.player.x = 6.5 * TILE_SIZE;
  sim5.player.y = 12.5 * TILE_SIZE;
  sim5.player.vx = 200;
  sim5.player.vy = 0;
  for (let i = 0; i < 8; i++) sim5.step(1 / 60, { ...idleInput, right: true });
  assert.equal(sim5.player.hp, 5, 'C05: Frozen LASER_GATE rail must deal 0 damage');
  assert.ok(sim5.player.laserGrindTimer > 0 && sim5.player.vx >= 500, `C05: Frozen laser rail must grind Nova (vx=${sim5.player.vx.toFixed(1)})`);

  // --- C11: Chrono-Snap [T] drops anchor on safe high ledge (14, 7), dives to grab Key (14, 12), snaps back keeping Key ---
  const c11 = c5.rooms.find((r) => r.level.id === 'c5_c11_abyss_key')!.level;
  const sim11 = new GameSimulation(c11);
  sim11.player.x = 14.5 * TILE_SIZE;
  sim11.player.y = 7.5 * TILE_SIZE;
  sim11.player.vx = 0;
  sim11.player.vy = 0;
  sim11.player.chronoSnapCd = 0;
  const ax = sim11.player.x;
  const ay = sim11.player.y;
  assert.equal(sim11.triggerChronoSnap(), true, 'C11: First [T] press must place Chrono Anchor on safe ledge');
  sim11.player.x = 14.5 * TILE_SIZE;
  sim11.player.y = 12.5 * TILE_SIZE;
  sim11.step(1 / 60, idleInput);
  assert.equal(sim11.keysHeld, 1, 'C11: Diving into trench must collect the Key at (14, 12)');
  assert.equal(sim11.triggerChronoSnap(), true, 'C11: Second [T] press must snap Nova back to anchor');
  assert.ok(Math.hypot(sim11.player.x - ax, sim11.player.y - ay) < 2, 'C11: Nova must warp cleanly back to high ledge');
  assert.equal(sim11.keysHeld, 1, 'C11: Chrono-Snap must preserve the collected Key to unlock KEY_DOOR');
});













