import { TileType, WireType } from './types';

export const PORT_U = 1;
export const PORT_R = 2;
export const PORT_D = 4;
export const PORT_L = 8;

export interface WiringEvalInput {
  cols: number;
  rows: number;
  tiles: number[][];
  wires: number[][];
  /** Optional per-cell rotation grid (0..3 clockwise quarter turns) used by directional Electric Conduit Tubes */
  rotations?: number[][];
  /** Positions of switches that are currently turned ON (encoded as row * cols + col) */
  activeSwitches: ReadonlySet<number>;
  /** Positions of pressure plates that are currently depressed */
  activePlates: ReadonlyArray<{ col: number; row: number }>;
  /** Alive parasite positions (in tile coordinates) blocking BFS conduction */
  aliveParasites: ReadonlyArray<{ col: number; row: number }>;
  /** Current capacitor charge level per cell index (0..1) */
  capacitorCharges: ReadonlyMap<number, number>;
  /** Optional temporary power injection cells (e.g. from hacked Parasite P-06 Power Surge) */
  extraPowerSources?: ReadonlyArray<{ col: number; row: number }>;
  /** Reusable output buffer (length = cols * rows). Created if omitted. */
  outPowered?: Uint8Array;
  /** Optional reusable BFS queue buffer (length = cols * rows). */
  outQueue?: Int32Array;
  /** Optional pre-indexed SOURCE cells so large continuous worlds don't scan cols * rows each frame. */
  precomputedSources?: ReadonlyArray<{ col: number; row: number }>;
  /** When true (runtime simulation), any charged CAPACITOR (>0.01) also seeds power like a battery supply! */
  seedChargedCapacitors?: boolean;
}

export interface WiringEvalResult {
  powered: Uint8Array;
  fedCapacitors: number[];
}

const DIRS: ReadonlyArray<readonly [number, number, number, number]> = [
  // [dx, dy, outPortBit, inPortBit]
  [1, 0, PORT_R, PORT_L],
  [-1, 0, PORT_L, PORT_R],
  [0, 1, PORT_D, PORT_U],
  [0, -1, PORT_U, PORT_D],
];

export function isElectricTube(w: number): boolean {
  return w === WireType.TUBE_STRAIGHT || w === WireType.TUBE_ELBOW || w === WireType.TUBE_TEE;
}

export function isCarryableWire(w: number): boolean {
  return isElectricTube(w) || w === WireType.CAPACITOR;
}

/**
 * Returns the 4-bit open-port bitmask (PORT_U | PORT_R | PORT_D | PORT_L) for a conductive cell.
 * Standard conduits, sources, switches, capacitors, gates, and bridges connect on all 4 sides (15).
 * Directional Electric Conduit Tubes connect ONLY along their rotated pipe ports!
 */
export function getCellPortMask(
  tiles: number[][],
  wires: number[][],
  rotations: number[][] | undefined,
  col: number,
  row: number
): number {
  const w = wires[row][col];
  const rot = ((rotations?.[row]?.[col] ?? 0) % 4 + 4) % 4;

  if (w === WireType.TUBE_STRAIGHT) {
    return rot % 2 === 0 ? PORT_L | PORT_R : PORT_U | PORT_D;
  }
  if (w === WireType.TUBE_ELBOW) {
    if (rot === 0) return PORT_U | PORT_R;
    if (rot === 1) return PORT_R | PORT_D;
    if (rot === 2) return PORT_D | PORT_L;
    return PORT_L | PORT_U;
  }
  if (w === WireType.TUBE_TEE) {
    if (rot === 0) return PORT_L | PORT_U | PORT_R;
    if (rot === 1) return PORT_U | PORT_R | PORT_D;
    if (rot === 2) return PORT_R | PORT_D | PORT_L;
    return PORT_D | PORT_L | PORT_U;
  }
  if (w !== WireType.NONE) return 15;
  const t = tiles[row][col];
  return t === TileType.E_GATE || t === TileType.BRIDGE ? 15 : 0;
}

/**
 * Checks whether a cell carries or receives electrical power.
 */
export function isConductiveCell(
  tiles: number[][],
  wires: number[][],
  col: number,
  row: number
): boolean {
  const w = wires[row][col];
  if (w !== WireType.NONE) return true;
  const t = tiles[row][col];
  return t === TileType.E_GATE || t === TileType.BRIDGE;
}

/**
 * Zero-GC BFS electrical propagation with directional Electric Conduit Tube port routing.
 * - Starts from all WireType.SOURCE cells, depressed Pressure Plates, and temporary extraPowerSources.
 * - Stops at WireType.SWITCH unless activeSwitches contains that cell.
 * - Stops at WireType.CAPACITOR unless its charge >= 0.15 (still marks capacitor as fed!).
 * - Respects exact rotated port connections for TUBE_STRAIGHT, TUBE_ELBOW, and TUBE_TEE.
 * - Blocked on any cell occupied by an alive Parasite (in all 4 directions).
 */
export function computeWiringPower(input: WiringEvalInput): WiringEvalResult {
  const { cols, rows, tiles, wires, rotations, activeSwitches, activePlates, aliveParasites, capacitorCharges, extraPowerSources } = input;
  const total = cols * rows;
  const powered = input.outPowered && input.outPowered.length === total
    ? input.outPowered
    : new Uint8Array(total);
  powered.fill(0);

  const fedCapacitors: number[] = [];
  const queue = input.outQueue && input.outQueue.length === total
    ? input.outQueue
    : new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isBlockedByParasite = (c: number, r: number): boolean => {
    for (let i = 0; i < aliveParasites.length; i++) {
      const p = aliveParasites[i];
      if (c === p.col && r === p.row) return true;
    }
    return false;
  };

  const enqueue = (c: number, r: number) => {
    const idx = r * cols + c;
    if (powered[idx]) return;
    powered[idx] = 1;
    queue[tail++] = idx;
  };

  // Seed all Power Sources (O(sources) when precomputed, else grid scan)
  if (input.precomputedSources) {
    for (let i = 0; i < input.precomputedSources.length; i++) {
      const s = input.precomputedSources[i];
      enqueue(s.col, s.row);
    }
  } else {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (wires[r][c] === WireType.SOURCE) {
          enqueue(c, r);
        }
      }
    }
  }

  // Seed temporary injected power sources (e.g., hacked Parasite P-06 Power Surge)
  if (extraPowerSources) {
    for (let i = 0; i < extraPowerSources.length; i++) {
      const sp = extraPowerSources[i];
      if (sp.col >= 0 && sp.col < cols && sp.row >= 0 && sp.row < rows) {
        if (isConductiveCell(tiles, wires, sp.col, sp.row) && !isBlockedByParasite(sp.col, sp.row)) {
          enqueue(sp.col, sp.row);
        }
      }
    }
  }

  // Seed active Pressure Plates (energize matching connected ports on or adjacent to them)
  for (let i = 0; i < activePlates.length; i++) {
    const pl = activePlates[i];
    if (pl.col >= 0 && pl.col < cols && pl.row >= 0 && pl.row < rows) {
      if (isConductiveCell(tiles, wires, pl.col, pl.row) && !isBlockedByParasite(pl.col, pl.row)) {
        enqueue(pl.col, pl.row);
      }
      for (let d = 0; d < 4; d++) {
        const [dx, dy, , inBit] = DIRS[d];
        const nc = pl.col + dx;
        const nr = pl.row + dy;
        if (nc >= 0 && nc < cols && nr >= 0 && nr < rows) {
          const nMask = getCellPortMask(tiles, wires, rotations, nc, nr);
          if ((nMask & inBit) !== 0 && !isBlockedByParasite(nc, nr)) {
            enqueue(nc, nr);
          }
        }
      }
    }
  }

  // Phase A: External BFS from SOURCE, extraPowerSources, and activePlates.
  // Records fedCapacitors (capacitors currently receiving external recharge power).
  let seedingFromCapacitors = false;
  while (head < tail) {
    const idx = queue[head++];
    const cx = idx % cols;
    const cy = (idx - cx) / cols;
    const w = wires[cy][cx];

    if (w === WireType.SWITCH && !activeSwitches.has(idx)) {
      continue;
    }
    if (w === WireType.CAPACITOR) {
      if (!seedingFromCapacitors) {
        fedCapacitors.push(idx);
      }
      const charge = capacitorCharges.get(idx) ?? 0;
      const minThreshold = seedingFromCapacitors ? 0.01 : 0.15;
      if (charge < minThreshold) continue;
    }

    const curMask = getCellPortMask(tiles, wires, rotations, cx, cy);
    for (let d = 0; d < 4; d++) {
      const [dx, dy, outBit, inBit] = DIRS[d];
      if ((curMask & outBit) === 0) continue;
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const nextMask = getCellPortMask(tiles, wires, rotations, nx, ny);
      if ((nextMask & inBit) === 0) continue;
      if (isBlockedByParasite(nx, ny)) continue;
      enqueue(nx, ny);
    }
  }

  // Phase B (Runtime): Charged Capacitors act as portable power suppliers even if upstream switch is OFF or moved!
  if (input.seedChargedCapacitors && capacitorCharges.size > 0) {
    seedingFromCapacitors = true;
    for (const [idx, charge] of capacitorCharges.entries()) {
      if (charge <= 0.01) continue;
      if (idx < 0 || idx >= total) continue;
      const cx = idx % cols;
      const cy = (idx - cx) / cols;
      if (wires[cy]?.[cx] !== WireType.CAPACITOR) continue;
      if (isBlockedByParasite(cx, cy)) continue;
      enqueue(cx, cy);
    }
    while (head < tail) {
      const idx = queue[head++];
      const cx = idx % cols;
      const cy = (idx - cx) / cols;
      const w = wires[cy][cx];

      if (w === WireType.SWITCH && !activeSwitches.has(idx)) {
        continue;
      }
      if (w === WireType.CAPACITOR) {
        const charge = capacitorCharges.get(idx) ?? 0;
        if (charge <= 0.01) continue;
      }

      const curMask = getCellPortMask(tiles, wires, rotations, cx, cy);
      for (let d = 0; d < 4; d++) {
        const [dx, dy, outBit, inBit] = DIRS[d];
        if ((curMask & outBit) === 0) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        const nextMask = getCellPortMask(tiles, wires, rotations, nx, ny);
        if ((nextMask & inBit) === 0) continue;
        if (isBlockedByParasite(nx, ny)) continue;
        enqueue(nx, ny);
      }
    }
  }

  return { powered, fedCapacitors };
}
