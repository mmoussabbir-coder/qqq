import {
  EntityKind,
  LevelAbilities,
  LevelData,
  PlacedEntity,
  Rotation,
  TileType,
  ValidationIssue,
  WireType,
  ZoneId,
} from './types';

export const MIN_COLS = 20;
export const MAX_COLS = 96;
export const MIN_ROWS = 10;
export const MAX_ROWS = 36;

let entitySeq = 1;
export function nextEntityId(prefix = 'ent'): string {
  return `${prefix}_${Date.now().toString(36)}_${entitySeq++}`;
}

export function createEmptyLevel(
  name = 'Untitled Sector',
  zone: ZoneId = 4,
  cols = 34,
  rows = 14
): LevelData {
  const tiles: number[][] = [];
  const wires: number[][] = [];
  const rotations: number[][] = [];
  for (let r = 0; r < rows; r++) {
    const tRow: number[] = [];
    const wRow: number[] = [];
    const rRow: number[] = [];
    for (let c = 0; c < cols; c++) {
      const border = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
      tRow.push(border ? TileType.SOLID : TileType.AIR);
      wRow.push(WireType.NONE);
      rRow.push(0);
    }
    tiles.push(tRow);
    wires.push(wRow);
    rotations.push(rRow);
  }

  // Starter floor beneath spawn & exit so the room is immediately playable
  const floorRow = rows - 2;
  for (let c = 1; c < 6; c++) tiles[floorRow][c] = TileType.SOLID;
  for (let c = cols - 6; c < cols - 1; c++) tiles[floorRow][c] = TileType.SOLID;

  return {
    id: `custom_${Date.now().toString(36)}`,
    name,
    zone,
    cols,
    rows,
    abilities: {
      gravityFlip: true,
      dash: true,
      freeze: true,
      slowTime: true,
      magnet: true,
      doubleJump: true,
      hacking: true,
    },
    hint: 'Custom sector — F: Gravity, Shift: Dash, H: Neural Hack, Q: Slow Time, X/V: Magnet, E: Freeze, C: Switch / Rotate Tube.',
    tiles,
    wires,
    rotations,
    entities: [
      { id: nextEntityId('spawn'), kind: 'spawn', col: 2, row: floorRow - 1 },
      { id: nextEntityId('exit'), kind: 'exit', col: cols - 3, row: floorRow - 1 },
      { id: nextEntityId('shard'), kind: 'shard', col: Math.floor(cols / 2), row: Math.floor(rows / 2) },
    ],
    updatedAt: Date.now(),
  };
}

export function ensureRotationsGrid(level: LevelData): number[][] {
  if (
    Array.isArray(level.rotations) &&
    level.rotations.length === level.rows &&
    level.rotations.every((row) => Array.isArray(row) && row.length === level.cols)
  ) {
    return level.rotations.map((row) => row.map((v) => ((Number(v) || 0) % 4 + 4) % 4));
  }
  return Array.from({ length: level.rows }, () => Array(level.cols).fill(0));
}

export function cloneLevel(level: LevelData): LevelData {
  return {
    ...level,
    abilities: {
      gravityFlip: level.abilities.gravityFlip,
      dash: level.abilities.dash,
      freeze: level.abilities.freeze,
      slowTime: Boolean(level.abilities.slowTime),
      magnet: Boolean(level.abilities.magnet),
      doubleJump: Boolean(level.abilities.doubleJump),
      hacking: Boolean(level.abilities.hacking),
    },
    tiles: level.tiles.map((row) => row.slice()),
    wires: level.wires.map((row) => row.slice()),
    rotations: ensureRotationsGrid(level),
    entities: level.entities.map((e) => ({ ...e })),
  };
}

export function resizeLevel(
  level: LevelData,
  newCols: number,
  newRows: number,
  opts?: { preserveOpenBorders?: boolean; worldMode?: boolean }
): LevelData {
  const cols = Math.max(MIN_COLS, Math.min(MAX_COLS, Math.round(newCols)));
  const rows = Math.max(MIN_ROWS, Math.min(MAX_ROWS, Math.round(newRows)));
  const srcRot = ensureRotationsGrid(level);
  const tiles: number[][] = [];
  const wires: number[][] = [];
  const rotations: number[][] = [];
  const preserveBorders = Boolean(opts?.preserveOpenBorders);

  for (let r = 0; r < rows; r++) {
    const tRow: number[] = [];
    const wRow: number[] = [];
    const rRow: number[] = [];
    for (let c = 0; c < cols; c++) {
      const isCorner = (r === 0 || r === rows - 1) && (c === 0 || c === cols - 1);
      const isNewBorder = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
      if (isNewBorder) {
        let keptTile: number = TileType.SOLID;
        let keptWire: number = WireType.NONE;
        let keptRot = 0;
        if (preserveBorders && !isCorner) {
          let srcR = -1;
          let srcC = -1;
          if (c === 0 && r > 0 && r < level.rows - 1) {
            srcC = 0;
            srcR = r;
          } else if (c === cols - 1 && r > 0 && r < level.rows - 1) {
            srcC = level.cols - 1;
            srcR = r;
          } else if (r === 0 && c > 0 && c < level.cols - 1) {
            srcC = c;
            srcR = 0;
          } else if (r === rows - 1 && c > 0 && c < level.cols - 1) {
            srcC = c;
            srcR = level.rows - 1;
          }
          if (srcR >= 0 && srcC >= 0 && isPassableBorderTile(level.tiles[srcR][srcC])) {
            keptTile = level.tiles[srcR][srcC];
            keptWire = level.wires[srcR][srcC];
            keptRot = srcRot[srcR][srcC];
          }
        }
        tRow.push(keptTile);
        wRow.push(keptWire);
        rRow.push(keptRot);
      } else if (r < level.rows - 1 && c < level.cols - 1 && r > 0 && c > 0) {
        tRow.push(level.tiles[r][c]);
        wRow.push(level.wires[r][c]);
        rRow.push(srcRot[r][c]);
      } else {
        tRow.push(TileType.AIR);
        wRow.push(WireType.NONE);
        rRow.push(0);
      }
    }
    tiles.push(tRow);
    wires.push(wRow);
    rotations.push(rRow);
  }

  const entities = level.entities
    .filter((e) => e.col >= 1 && e.col <= cols - 2 && e.row >= 1 && e.row <= rows - 2)
    .map((e) => ({ ...e }));

  // Keep Spawn and (in standalone mode) Exit inside bounds if they were clipped
  if (!entities.some((e) => e.kind === 'spawn')) {
    entities.push({ id: nextEntityId('spawn'), kind: 'spawn', col: 2, row: Math.max(1, rows - 3) });
  }
  if (!opts?.worldMode && !entities.some((e) => e.kind === 'exit')) {
    entities.push({ id: nextEntityId('exit'), kind: 'exit', col: Math.max(1, cols - 3), row: Math.max(1, rows - 3) });
  }

  return {
    ...level,
    cols,
    rows,
    tiles,
    wires,
    rotations,
    entities,
    updatedAt: Date.now(),
  };
}

function isPassableBorderTile(t: number): boolean {
  return (
    t === TileType.AIR ||
    t === TileType.ANTIGRAV ||
    t === TileType.ONEWAY ||
    t === TileType.BRIDGE_DECK ||
    t === TileType.WATER ||
    t === TileType.CRACK ||
    t === TileType.E_GATE ||
    t === TileType.KEY_DOOR
  );
}

export function hasOpenBorderPassage(level: LevelData): boolean {
  for (let r = 1; r < level.rows - 1; r++) {
    if (isPassableBorderTile(level.tiles[r][0]) || isPassableBorderTile(level.tiles[r][level.cols - 1])) {
      return true;
    }
  }
  for (let c = 1; c < level.cols - 1; c++) {
    if (isPassableBorderTile(level.tiles[0][c]) || isPassableBorderTile(level.tiles[level.rows - 1][c])) {
      return true;
    }
  }
  return false;
}

export function validateLevel(level: LevelData): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (level.cols < MIN_COLS || level.cols > MAX_COLS || level.rows < MIN_ROWS || level.rows > MAX_ROWS) {
    issues.push({
      severity: 'error',
      message: `Grid dimensions must be ${MIN_COLS}-${MAX_COLS} × ${MIN_ROWS}-${MAX_ROWS}.`,
    });
  }

  const spawns = level.entities.filter((e) => e.kind === 'spawn');
  if (spawns.length === 0) {
    issues.push({ severity: 'error', message: 'Missing Player Spawn point.' });
  } else if (spawns.length > 1) {
    issues.push({ severity: 'error', message: 'Level must have exactly one Player Spawn.' });
  }

  const roomDoors = level.entities.filter((e) => e.kind === 'room_door');
  const exits = level.entities.filter((e) => e.kind === 'exit');
  if (exits.length === 0 && roomDoors.length === 0 && !hasOpenBorderPassage(level)) {
    issues.push({ severity: 'error', message: 'Missing Exit Portal or open border passage.' });
  } else if (exits.length > 1) {
    issues.push({ severity: 'error', message: 'Level must have at most one Exit Portal.' });
  }

  // Check if spawn is trapped inside a solid block
  for (const s of spawns) {
    const t = level.tiles[s.row]?.[s.col];
    if (t === TileType.SOLID || t === TileType.CRACK || t === TileType.PLASMA || t === TileType.SPIKE) {
      issues.push({ severity: 'error', message: 'Player Spawn is overlapping a solid or lethal tile.' });
    }
  }

  // Warnings for disconnected puzzles
  let hasKeyDoor = false;
  let hasEGateOrBridge = false;
  let hasPowerSource = false;
  let hasLaser = false;
  let hasWater = false;
  let portalCount = 0;
  let hasSwitchBlocks = false;
  let hasSwitchTrig = false;
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      const t = level.tiles[r][c];
      const w = level.wires[r][c];
      if (t === TileType.KEY_DOOR) hasKeyDoor = true;
      if (t === TileType.E_GATE || t === TileType.BRIDGE) hasEGateOrBridge = true;
      if (t === TileType.LASER_GATE) hasLaser = true;
      if (t === TileType.WATER) hasWater = true;
      if (t === TileType.PORTAL_A || t === TileType.PORTAL_B) portalCount++;
      if (t === TileType.SWITCH_A || t === TileType.SWITCH_B) hasSwitchBlocks = true;
      if (t === TileType.SWITCH_TRIG) hasSwitchTrig = true;
      if (w === WireType.SOURCE) hasPowerSource = true;
    }
  }
  const hasKey = level.entities.some((e) => e.kind === 'key');
  const hasPlate = level.entities.some((e) => e.kind === 'plate');

  if (hasKeyDoor && !hasKey) {
    issues.push({ severity: 'warning', message: 'Key Door placed without any Security Key in the level.' });
  }
  if (hasEGateOrBridge && !hasPowerSource && !hasPlate) {
    issues.push({ severity: 'warning', message: 'Electric Gate or Energy Bridge has no Power Source or Plate.' });
  }
  if (hasLaser && !hasPlate) {
    issues.push({ severity: 'warning', message: 'Laser Gate placed without a Pressure Plate to disable it.' });
  }
  if (hasWater && !level.abilities.freeze) {
    issues.push({ severity: 'warning', message: 'Deep Water placed while Cryo Freeze [E] ability is disabled.' });
  }
  if (portalCount === 1) {
    issues.push({ severity: 'warning', message: 'Single Portal placed — add a second Portal (A or B) to link warps.' });
  }
  if (hasSwitchBlocks && !hasSwitchTrig) {
    issues.push({ severity: 'warning', message: 'Switch Blocks placed without an ON/OFF Switch trigger.' });
  }

  return issues;
}

export function serializeLevelJson(level: LevelData): string {
  return JSON.stringify(
    {
      version: 2,
      id: level.id,
      name: level.name,
      zone: level.zone,
      cols: level.cols,
      rows: level.rows,
      abilities: level.abilities,
      hint: level.hint,
      tiles: level.tiles,
      wires: level.wires,
      rotations: ensureRotationsGrid(level),
      entities: level.entities,
    },
    null,
    2
  );
}

export function parseLevelJson(raw: string): { ok: true; level: LevelData } | { ok: false; error: string } {
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return { ok: false, error: 'JSON root must be an object.' };
    if (typeof obj.name !== 'string' || !obj.name.trim()) return { ok: false, error: 'Missing valid level name.' };
    const cols = Number(obj.cols);
    const rows = Number(obj.rows);
    if (!Number.isInteger(cols) || cols < MIN_COLS || cols > MAX_COLS) {
      return { ok: false, error: `Invalid width (${cols}). Must be ${MIN_COLS}..${MAX_COLS}.` };
    }
    if (!Number.isInteger(rows) || rows < MIN_ROWS || rows > MAX_ROWS) {
      return { ok: false, error: `Invalid height (${rows}). Must be ${MIN_ROWS}..${MAX_ROWS}.` };
    }
    if (!Array.isArray(obj.tiles) || obj.tiles.length !== rows) {
      return { ok: false, error: 'Tiles matrix height does not match rows.' };
    }
    if (!Array.isArray(obj.wires) || obj.wires.length !== rows) {
      return { ok: false, error: 'Wires matrix height does not match rows.' };
    }
    for (let r = 0; r < rows; r++) {
      if (!Array.isArray(obj.tiles[r]) || obj.tiles[r].length !== cols) {
        return { ok: false, error: `Tiles row ${r} does not match width ${cols}.` };
      }
      if (!Array.isArray(obj.wires[r]) || obj.wires[r].length !== cols) {
        return { ok: false, error: `Wires row ${r} does not match width ${cols}.` };
      }
    }
    const zoneNum = Number(obj.zone);
    const zone: ZoneId = zoneNum >= 0 && zoneNum <= 5 ? (zoneNum as ZoneId) : 4;
    const validEntityKinds = new Set<EntityKind>([
      'spawn',
      'exit',
      'checkpoint',
      'plate',
      'crate',
      'float_crate',
      'plat_h',
      'plat_v',
      'plat_arc',
      'zip_track',
      'dash_crystal',
      'grapple_node',
      'shard',
      'mega_shard',
      'key',
      'sentinel',
      'drone',
      'turret',
      'jumper',
      'shield',
      'blinker',
      'shooter',
      'parasite',
      'alarm',
      'magnet',
      'manta',
      'cutter',
      'lens',
      'coil',
      'tether',
      'lattice',
      'horizon',
      'pendulum',
      'glaive',
      'dredge',
      'boss',
      'room_door',
      'ability_pickup',
      'story_trigger',
    ]);
    const validAbilityKeys = new Set(['gravityFlip', 'dash', 'freeze', 'slowTime', 'magnet', 'doubleJump', 'hacking']);
    const entities: PlacedEntity[] = Array.isArray(obj.entities)
      ? obj.entities
          .filter(
            (e: unknown): e is Record<string, unknown> =>
              Boolean(e && typeof e === 'object' && validEntityKinds.has((e as Record<string, unknown>).kind as EntityKind))
          )
          .map((e: Record<string, unknown>) => {
            const parsed: PlacedEntity = {
              id: typeof e.id === 'string' ? e.id : nextEntityId('imp'),
              kind: e.kind as EntityKind,
              col: Math.max(0, Math.min(cols - 1, Math.round(Number(e.col) || 0))),
              row: Math.max(0, Math.min(rows - 1, Math.round(Number(e.row) || 0))),
              rotation: ((((Number(e.rotation) || 0) % 4) + 4) % 4) as Rotation,
            };
            if (typeof e.targetRoomId === 'string' && e.targetRoomId) parsed.targetRoomId = e.targetRoomId;
            if (typeof e.targetDoorId === 'string' && e.targetDoorId) parsed.targetDoorId = e.targetDoorId;
            if (typeof e.doorLabel === 'string' && e.doorLabel) parsed.doorLabel = e.doorLabel.slice(0, 40);
            if (typeof e.abilityKey === 'string' && validAbilityKeys.has(e.abilityKey)) {
              parsed.abilityKey = e.abilityKey as PlacedEntity['abilityKey'];
            }
            if (typeof e.cutsceneId === 'string' && e.cutsceneId) parsed.cutsceneId = e.cutsceneId;
            if (typeof e.moveDist === 'number' && Number.isFinite(e.moveDist)) {
              parsed.moveDist = Math.max(0.2, Math.min(12, e.moveDist));
            }
            if (typeof e.moveSpeed === 'number' && Number.isFinite(e.moveSpeed)) {
              parsed.moveSpeed = Math.max(0.1, Math.min(6, e.moveSpeed));
            }
            if (typeof e.arcDeg === 'number' && Number.isFinite(e.arcDeg)) {
              parsed.arcDeg = Math.max(15, Math.min(360, e.arcDeg));
            }
            if (typeof e.arcRadius === 'number' && Number.isFinite(e.arcRadius)) {
              parsed.arcRadius = Math.max(0.4, Math.min(10, e.arcRadius));
            }
            return parsed;
          })
      : [];

    const rotations: number[][] =
      Array.isArray(obj.rotations) && obj.rotations.length === rows
        ? obj.rotations.map((row: unknown) =>
            Array.isArray(row) && row.length === cols
              ? row.map((v: unknown) => ((((Number(v) || 0) % 4) + 4) % 4))
              : Array(cols).fill(0)
          )
        : Array.from({ length: rows }, () => Array(cols).fill(0));

    const level: LevelData = {
      id: typeof obj.id === 'string' && !obj.id.startsWith('builtin_') ? obj.id : `custom_${Date.now().toString(36)}`,
      name: obj.name.trim().slice(0, 42),
      zone,
      cols,
      rows,
      abilities: {
        gravityFlip: obj.abilities?.gravityFlip !== false,
        dash: obj.abilities?.dash !== false,
        freeze: obj.abilities?.freeze !== false,
        slowTime: Boolean(obj.abilities?.slowTime),
        magnet: Boolean(obj.abilities?.magnet),
        doubleJump: Boolean(obj.abilities?.doubleJump),
        hacking: Boolean(obj.abilities?.hacking),
      },
      hint: typeof obj.hint === 'string' ? obj.hint.slice(0, 180) : '',
      tiles: obj.tiles.map((row: number[]) => row.map((v) => Number(v) || 0)),
      wires: obj.wires.map((row: number[]) => row.map((v) => Number(v) || 0)),
      rotations,
      entities,
      isBuiltIn: false,
      updatedAt: Date.now(),
    };
    return { ok: true, level };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON syntax.' };
  }
}

/* =========================================================================
   ASCII BUILDER HELPER FOR BUILT-IN HANDCRAFTED CAMPAIGN SECTORS
   ========================================================================= */
export function buildFromAscii(cfg: {
  id: string;
  name: string;
  zone: ZoneId;
  abilities: LevelAbilities;
  hint: string;
  ascii: string[];
  wires?: Array<{ col: number; row: number; type: WireType; rotation?: Rotation }>;
  tileRotations?: Array<{ col: number; row: number; rotation: Rotation }>;
  entities: Array<{ kind: EntityKind; col: number; row: number; rotation?: Rotation }>;
}): LevelData {
  const rows = cfg.ascii.length;
  const cols = cfg.ascii[0].length;
  const tiles: number[][] = [];
  const wires: number[][] = [];
  const rotations: number[][] = [];

  for (let r = 0; r < rows; r++) {
    const tRow: number[] = [];
    const wRow: number[] = [];
    const line = cfg.ascii[r];
    for (let c = 0; c < cols; c++) {
      const ch = line[c] ?? '.';
      let t = TileType.AIR;
      switch (ch) {
        case '#': t = TileType.SOLID; break;
        case '=': t = TileType.THIN_SOLID; break;
        case '-': t = TileType.ONEWAY; break;
        case 'I': t = TileType.ICE; break;
        case 'S': t = TileType.STICKY; break;
        case 'B': t = TileType.BOUNCE; break;
        case '<': t = TileType.CONVEY_L; break;
        case '>': t = TileType.CONVEY_R; break;
        case '%': t = TileType.CRACK; break;
        case 'F': t = TileType.FALL; break;
        case 'J': t = TileType.ANTIGRAV; break;
        case '^': t = TileType.SPIKE; break;
        case '~': t = TileType.PLASMA; break;
        case 'w': t = TileType.WATER; break;
        case 'L': t = TileType.LASER_GATE; break;
        case 'G': t = TileType.E_GATE; break;
        case 'b': t = TileType.BRIDGE; break;
        case 'q': t = TileType.KEY_DOOR; break;
        default: t = TileType.AIR; break;
      }
      tRow.push(t);
      wRow.push(WireType.NONE);
    }
    tiles.push(tRow);
    wires.push(wRow);
    rotations.push(Array(cols).fill(0));
  }

  if (cfg.wires) {
    for (const w of cfg.wires) {
      if (w.row >= 0 && w.row < rows && w.col >= 0 && w.col < cols) {
        wires[w.row][w.col] = w.type;
        if (w.rotation !== undefined) rotations[w.row][w.col] = w.rotation;
      }
    }
  }
  if (cfg.tileRotations) {
    for (const tr of cfg.tileRotations) {
      if (tr.row >= 0 && tr.row < rows && tr.col >= 0 && tr.col < cols) {
        rotations[tr.row][tr.col] = tr.rotation;
      }
    }
  }

  return {
    id: cfg.id,
    name: cfg.name,
    zone: cfg.zone,
    cols,
    rows,
    abilities: cfg.abilities,
    hint: cfg.hint,
    tiles,
    wires,
    rotations,
    entities: cfg.entities.map((e, i) => ({
      id: `${cfg.id}_e${i}`,
      kind: e.kind,
      col: e.col,
      row: e.row,
      rotation: e.rotation ?? 0,
    })),
    isBuiltIn: true,
  };
}

/* =========================================================================
   4 HANDCRAFTED CAMPAIGN SECTORS (SECTOR 04 = FULL UPGRADED ORBITAL DOCK)
   ========================================================================= */

/** SECTOR 01 — WAKING BAY (Zone 0: The Fall) */
const SECTOR_01 = buildFromAscii({
  id: 'builtin_sector_01',
  name: 'Sector 01 — Waking Bay',
  zone: 0,
  abilities: { gravityFlip: true, dash: true, freeze: false, slowTime: false, magnet: true, doubleJump: true, hacking: true },
  hint: 'Push or Magnet-pull [X/V] the Crate onto the Plate, bounce up for the Key, or press [H] to Neural Hack enemies during their cyan window!',
  ascii: [
    '######################################',
    '#....................................#',
    '#......................---...........#',
    '#....................................#',
    '#.............-----..................#',
    '#....................................#',
    '#.........................-----......#',
    '#................L................q..#',
    '#................L................q..#',
    '#................L......B.........q..#',
    '#####>>>>>########..###B##############',
    '##################^^##################',
    '######################################',
  ],
  entities: [
    { kind: 'spawn', col: 2, row: 9 },
    { kind: 'crate', col: 5, row: 9 },
    { kind: 'plate', col: 14, row: 9 },
    { kind: 'shard', col: 7, row: 8 },
    { kind: 'shard', col: 15, row: 3 },
    { kind: 'checkpoint', col: 20, row: 9 },
    { kind: 'sentinel', col: 21, row: 9 },
    { kind: 'key', col: 24, row: 1 },
    { kind: 'jumper', col: 27, row: 9 },
    { kind: 'shard', col: 28, row: 5 },
    { kind: 'drone', col: 30, row: 5 },
    { kind: 'shield', col: 31, row: 9 },
    { kind: 'mega_shard', col: 32, row: 2 },
    { kind: 'exit', col: 36, row: 9 },
  ],
});

/** SECTOR 02 — CRYO CASCADE (Zone 2: Frozen Sector) */
const SECTOR_02 = buildFromAscii({
  id: 'builtin_sector_02',
  name: 'Sector 02 — Cryo Cascade',
  zone: 2,
  abilities: { gravityFlip: true, dash: true, freeze: true, slowTime: true, magnet: false, doubleJump: true, hacking: true },
  hint: 'Press [E] near Deep Water to freeze it, [Q] for Slow Time, or Neural Hack [H] Manta H-12 & Dredge D-30 during cyan windows!',
  ascii: [
    '##########################################',
    '#........................................#',
    '#..................####..................#',
    '#........................................#',
    '#..........---..............---..........#',
    '#........................................#',
    '#...........................%............#',
    '#...........................%............#',
    '#....IIIII.....FF....IIIII..#............#',
    '#...........................#............#',
    '#####wwwww###########wwwww####....B..#####',
    '#####wwwww###########wwwww####~~~~~~~#####',
    '##########################################',
  ],
  entities: [
    { kind: 'spawn', col: 2, row: 9 },
    { kind: 'shard', col: 7, row: 7 },
    { kind: 'manta', col: 7, row: 10 },
    { kind: 'turret', col: 19, row: 3 },
    { kind: 'checkpoint', col: 13, row: 9 },
    { kind: 'shard', col: 17, row: 7 },
    { kind: 'shield', col: 18, row: 9 },
    { kind: 'dredge', col: 15, row: 9, rotation: 0 },
    { kind: 'manta', col: 23, row: 10 },
    { kind: 'mega_shard', col: 30, row: 6 },
    { kind: 'shard', col: 23, row: 7 },
    { kind: 'drone', col: 33, row: 4 },
    { kind: 'exit', col: 39, row: 9 },
  ],
});

/** SECTOR 03 — GRAVITY CONDUIT (Zone 1: Gravity Lab) */
const SECTOR_03 = buildFromAscii({
  id: 'builtin_sector_03',
  name: 'Sector 03 — Gravity Conduit',
  zone: 1,
  abilities: { gravityFlip: true, dash: true, freeze: false, slowTime: true, magnet: true, doubleJump: true, hacking: true },
  hint: 'Flip gravity [F], use Slow Time [Q] past Blinkers, and energize [C] the Electric Conduit Tubes to power the core bridge.',
  ascii: [
    '############################################',
    '#...........SSSSS..........................#',
    '#..........................................#',
    '#..................%.......................#',
    '#..................%.......................#',
    '#..........#####...#.......-----...........#',
    '#..........................................#',
    '#................................G.........#',
    '#................................G.........#',
    '#................................G.........#',
    '######~~~##########....##########bbb########',
    '######~~~##########~~~~##########~~~########',
    '############################################',
  ],
  wires: [
    { col: 24, row: 8, type: WireType.SOURCE },
    { col: 24, row: 9, type: WireType.TUBE_ELBOW, rotation: 0 },
    { col: 25, row: 9, type: WireType.SWITCH },
    { col: 26, row: 9, type: WireType.TUBE_STRAIGHT, rotation: 0 },
    { col: 27, row: 9, type: WireType.TUBE_STRAIGHT, rotation: 0 },
    { col: 28, row: 9, type: WireType.TUBE_STRAIGHT, rotation: 0 },
    { col: 29, row: 9, type: WireType.TUBE_STRAIGHT, rotation: 0 },
    { col: 30, row: 9, type: WireType.TUBE_STRAIGHT, rotation: 0 },
    { col: 31, row: 9, type: WireType.TUBE_STRAIGHT, rotation: 0 },
    { col: 32, row: 9, type: WireType.CAPACITOR },
    { col: 33, row: 9, type: WireType.GATE_NODE },
    { col: 33, row: 10, type: WireType.TUBE_ELBOW, rotation: 0 },
    { col: 33, row: 8, type: WireType.GATE_NODE },
    { col: 33, row: 7, type: WireType.GATE_NODE },
    { col: 34, row: 10, type: WireType.BRIDGE_NODE },
    { col: 35, row: 10, type: WireType.BRIDGE_NODE },
    { col: 36, row: 10, type: WireType.BRIDGE_NODE },
  ],
  entities: [
    { kind: 'spawn', col: 2, row: 9 },
    { kind: 'shard', col: 13, row: 2 },
    { kind: 'alarm', col: 10, row: 4 },
    { kind: 'blinker', col: 15, row: 7 },
    { kind: 'mega_shard', col: 14, row: 4 },
    { kind: 'checkpoint', col: 17, row: 9 },
    { kind: 'plat_h', col: 21, row: 9 },
    { kind: 'pendulum', col: 22, row: 2 },
    { kind: 'magnet', col: 25, row: 5 },
    { kind: 'jumper', col: 27, row: 9 },
    { kind: 'parasite', col: 29, row: 9 },
    { kind: 'shard', col: 29, row: 4 },
    { kind: 'shard', col: 35, row: 8 },
    { kind: 'shield', col: 38, row: 9 },
    { kind: 'exit', col: 41, row: 9 },
  ],
});

/** SECTOR 04 — ZERO POINT : ORBITAL DOCK (Zone 4: Zero Point — Gemini Neon Showcase, Upgraded!) */
const SECTOR_04 = buildFromAscii({
  id: 'builtin_sector_04',
  name: 'Sector 04 — Zero Point (Orbital Dock)',
  zone: 4,
  abilities: { gravityFlip: true, dash: true, freeze: false, slowTime: true, magnet: true, doubleJump: true, hacking: true },
  hint: 'Act 1: Magnet [X/V] Float Crate onto Plate. Act 2: Slow Time [Q] & Neural Hack [H] Blinkers or Shooter R-08 during cyan windows! Act 3: Energize [C] Tubes.',
  ascii: [
    '################################################',
    '#..............#........%JJJ#...........#......#',
    '#.........JJJJJ#.....JJJ%JJJ#JJ..JJJJJJJ#......#',
    '#.........JJJJJ#.....JJJ#####JJ..JJJJJJJ#......#',
    '#.........JJJJJ#.....JJJJJJJJJJ..JJJJJJJ#......#',
    '#.........JJJJJ#.....JJJJJJJJJJ..JJJJJJJ#......#',
    '#.........JJJJJ#.....JJJJJJJJJJ..JJJJJJJ#......#',
    '#.........JJJJJL.....JJJJJJJJJJ..JJJJJJJ#......#',
    '#.........JJJJJL.....JJJJJJJJJJ.....--..G......#',
    '#.........JJJJJL.....JJJJJJJJJJ.........G......#',
    '#####...##JJJJJ###...JJJJJJJJJJ##########bbb####',
    '#####...##JJ##J###.............##########~~~####',
    '#####~~~##########~~~~~~~~~~~~~##########~~~####',
    '################################################',
  ],
  wires: [
    { col: 33, row: 8, type: WireType.SOURCE },
    { col: 33, row: 9, type: WireType.TUBE_ELBOW, rotation: 0 },
    { col: 34, row: 9, type: WireType.SWITCH },
    { col: 35, row: 9, type: WireType.TUBE_ELBOW, rotation: 3 },
    { col: 35, row: 8, type: WireType.TUBE_STRAIGHT, rotation: 1 },
    { col: 35, row: 7, type: WireType.TUBE_STRAIGHT, rotation: 1 },
    { col: 35, row: 6, type: WireType.TUBE_STRAIGHT, rotation: 1 },
    { col: 35, row: 5, type: WireType.TUBE_ELBOW, rotation: 1 },
    { col: 36, row: 5, type: WireType.TUBE_STRAIGHT, rotation: 0 },
    { col: 37, row: 5, type: WireType.TUBE_STRAIGHT, rotation: 0 },
    { col: 38, row: 5, type: WireType.TUBE_STRAIGHT, rotation: 0 },
    { col: 39, row: 5, type: WireType.TUBE_STRAIGHT, rotation: 0 },
    { col: 40, row: 5, type: WireType.TUBE_ELBOW, rotation: 2 },
    { col: 40, row: 6, type: WireType.CAPACITOR },
    { col: 40, row: 7, type: WireType.TUBE_STRAIGHT, rotation: 1 },
    { col: 40, row: 8, type: WireType.GATE_NODE },
    { col: 40, row: 9, type: WireType.GATE_NODE },
    { col: 40, row: 10, type: WireType.TUBE_ELBOW, rotation: 0 },
    { col: 41, row: 10, type: WireType.BRIDGE_NODE },
    { col: 42, row: 10, type: WireType.BRIDGE_NODE },
    { col: 43, row: 10, type: WireType.BRIDGE_NODE },
  ],
  entities: [
    { kind: 'spawn', col: 2, row: 9 },
    { kind: 'shard', col: 4, row: 8 },
    { kind: 'shard', col: 6, row: 2 },
    { kind: 'cutter', col: 7, row: 1, rotation: 2 },
    { kind: 'shard', col: 11, row: 3 },
    { kind: 'float_crate', col: 11, row: 6 },
    { kind: 'plate', col: 13, row: 10 },
    { kind: 'checkpoint', col: 16, row: 9 },
    { kind: 'tether', col: 18, row: 5 },
    { kind: 'plat_h', col: 19, row: 9 },
    { kind: 'blinker', col: 22, row: 4 },
    { kind: 'shard', col: 22, row: 5 },
    { kind: 'plat_v', col: 26, row: 7 },
    { kind: 'mega_shard', col: 26, row: 2 },
    { kind: 'lens', col: 28, row: 4 },
    { kind: 'checkpoint', col: 31, row: 9 },
    { kind: 'lattice', col: 33, row: 4 },
    { kind: 'coil', col: 36, row: 3 },
    { kind: 'shard', col: 35, row: 3 },
    { kind: 'shield', col: 37, row: 9 },
    { kind: 'shooter', col: 36, row: 9, rotation: 1 },
    { kind: 'glaive', col: 35, row: 9, rotation: 0 },
    { kind: 'parasite', col: 38, row: 5 },
    { kind: 'shard', col: 42, row: 8 },
    { kind: 'exit', col: 45, row: 9 },
  ],
});

/** SECTOR 05 — SOVEREIGN CORE (Zone 5: The Collapse — Final Boss Sentinel Prime Ω-01 + Movable Electric Tube Bridge!) */
const SECTOR_05 = buildFromAscii({
  id: 'builtin_sector_05',
  name: 'Sector 05 — Sovereign Core',
  zone: 5,
  abilities: { gravityFlip: true, dash: true, freeze: true, slowTime: true, magnet: true, doubleJump: true, hacking: true },
  hint: 'Grab [G] & place the spare Electric Tube to energize the Conduit Bridge (or Drag & Drop it), then strike Sentinel Prime Ω-01 when its cyan Singularity Core opens!',
  ascii: [
    '##############################################',
    '#............................................#',
    '#............................................#',
    '#..............----..............----........#',
    '#............................................#',
    '#............................................#',
    '#.......---..............................---.#',
    '#............................................#',
    '#......................................G.....#',
    '#......................................G.....#',
    '###########bbb########bbb#####################',
    '###########~~~########~~~#####################',
    '##############################################',
  ],
  wires: [
    // Entry Conduit Puzzle: spare straight tube at (5,9) can be grabbed with [G] (or dragged) and snapped into (8,9) to power the bridge!
    { col: 5, row: 9, type: WireType.TUBE_STRAIGHT, rotation: 1 },
    { col: 6, row: 9, type: WireType.SOURCE },
    { col: 7, row: 9, type: WireType.TUBE_STRAIGHT, rotation: 0 },
    // Missing gap at (8,9) -> player snaps tube here or rotates it!
    { col: 9, row: 9, type: WireType.TUBE_ELBOW, rotation: 2 },
    { col: 9, row: 10, type: WireType.CONDUIT },
    { col: 10, row: 10, type: WireType.CONDUIT },
    { col: 11, row: 10, type: WireType.BRIDGE_NODE },
    { col: 12, row: 10, type: WireType.BRIDGE_NODE },
    { col: 13, row: 10, type: WireType.BRIDGE_NODE },
    // Arena bridge energized automatically from source at (21,10)
    { col: 21, row: 10, type: WireType.SOURCE },
    { col: 22, row: 10, type: WireType.BRIDGE_NODE },
    { col: 23, row: 10, type: WireType.BRIDGE_NODE },
    { col: 24, row: 10, type: WireType.BRIDGE_NODE },
    // Exit gate powered when Sentinel Prime Ω-01 falls (or via switch at 37,9)
    { col: 36, row: 9, type: WireType.SOURCE },
    { col: 37, row: 9, type: WireType.SWITCH },
    { col: 38, row: 9, type: WireType.TUBE_STRAIGHT, rotation: 0 },
    { col: 39, row: 9, type: WireType.GATE_NODE },
    { col: 39, row: 8, type: WireType.GATE_NODE },
  ],
  entities: [
    { kind: 'spawn', col: 2, row: 9 },
    { kind: 'shard', col: 12, row: 8 },
    { kind: 'alarm', col: 16, row: 4 },
    { kind: 'cutter', col: 16, row: 9, rotation: 0 },
    { kind: 'checkpoint', col: 19, row: 9 },
    { kind: 'magnet', col: 23, row: 4 },
    { kind: 'horizon', col: 25, row: 5 },
    { kind: 'boss', col: 31, row: 6 },
    { kind: 'mega_shard', col: 31, row: 2 },
    { kind: 'exit', col: 43, row: 9 },
  ],
});

export const CAMPAIGN_LEVELS: LevelData[] = [
  SECTOR_04, // Default flagship showcase first so the user sees their upgraded Zero Point demo immediately!
  SECTOR_01,
  SECTOR_02,
  SECTOR_03,
  SECTOR_05, // Final Boss Sentinel Prime Ω-01 + Movable Electric Tube Bridge!
];
