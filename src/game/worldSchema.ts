import {
  cloneLevel,
  createEmptyLevel,
  nextEntityId,
  parseLevelJson,
  resizeLevel,
  serializeLevelJson,
  validateLevel,
} from './levelSchema';
import {
  AbilityKey,
  CompiledContinuousWorld,
  ContinuousRoomRegion,
  CutsceneSequence,
  CutsceneSpeakerId,
  CutsceneStep,
  EdgeDirection,
  EdgeNeighborRoom,
  LevelAbilities,
  LevelData,
  MetroidvaniaSaveState,
  PlacedEntity,
  TILE_SIZE,
  TileType,
  WireType,
  WorldData,
  WorldRoom,
  WorldValidationIssue,
  ZoneId,
  ZONES,
} from './types';
import { computeWiringPower } from './wiring';

export interface SeamlessConnectionSpan {
  key: string;
  roomAId: string;
  roomBId: string;
  sideOnA: EdgeDirection;
  globalCol0: number;
  globalRow0: number;
  globalCol1: number;
  globalRow1: number;
  openCount: number;
  oneSidedCount: number;
}

export function cloneCutscene(seq: CutsceneSequence): CutsceneSequence {
  return {
    id: seq.id,
    title: seq.title,
    steps: seq.steps.map((s) => ({ ...s })),
  };
}

export function cloneAbilities(a: LevelAbilities): LevelAbilities {
  return {
    gravityFlip: Boolean(a.gravityFlip),
    dash: Boolean(a.dash),
    freeze: Boolean(a.freeze),
    slowTime: Boolean(a.slowTime),
    magnet: Boolean(a.magnet),
    doubleJump: Boolean(a.doubleJump),
    hacking: Boolean(a.hacking),
  };
}

export function cloneWorld(world: WorldData): WorldData {
  return {
    id: world.id,
    name: world.name,
    startRoomId: world.startRoomId,
    startAbilities: cloneAbilities(world.startAbilities),
    rooms: world.rooms.map((r) => ({
      level: cloneLevel(r.level),
      worldCol: r.worldCol,
      worldRow: r.worldRow,
    })),
    cutscenes: (world.cutscenes ?? []).map(cloneCutscene),
    isBuiltIn: world.isBuiltIn,
    updatedAt: world.updatedAt ?? Date.now(),
  };
}

export function isBorderTileOpen(t: number): boolean {
  return (
    t === TileType.AIR ||
    t === TileType.ANTIGRAV ||
    t === TileType.ONEWAY ||
    t === TileType.BRIDGE_DECK ||
    t === TileType.WATER
  );
}

/** Creates a blank Metroidvania zone room with perimeter walls and a bottom floor ledge. */
export function createWorldRoomLevel(
  id: string,
  name: string,
  zone: ZoneId = 0,
  cols = 40,
  rows = 14
): LevelData {
  const lvl = createEmptyLevel(name, zone, cols, rows);
  lvl.id = id;
  lvl.entities = lvl.entities.filter((e) => e.kind !== 'exit' && e.kind !== 'shard');
  lvl.hint = '';
  const floorRow = rows - 2;
  for (let c = 1; c < cols - 1; c++) {
    lvl.tiles[floorRow][c] = TileType.SOLID;
  }
  return lvl;
}

/** Returns true if two rooms' rectangles overlap on the continuous world-tile grid. */
export function roomsOverlap(
  a: { worldCol: number; worldRow: number; level: { cols: number; rows: number } },
  b: { worldCol: number; worldRow: number; level: { cols: number; rows: number } }
): boolean {
  return (
    a.worldCol < b.worldCol + b.level.cols &&
    a.worldCol + a.level.cols > b.worldCol &&
    a.worldRow < b.worldRow + b.level.rows &&
    a.worldRow + a.level.rows > b.worldRow
  );
}

/** Collects neighbor rooms physically touching any border of roomId for ghost preview & seamless runtime transitions. */
export function getRoomEdgeNeighbors(world: WorldData, roomId: string): EdgeNeighborRoom[] {
  const cur = world.rooms.find((r) => r.level.id === roomId);
  if (!cur) return [];
  const out: EdgeNeighborRoom[] = [];
  for (const r of world.rooms) {
    if (r.level.id === roomId) continue;
    const touchesRight = cur.worldCol + cur.level.cols === r.worldCol && cur.worldRow < r.worldRow + r.level.rows && cur.worldRow + cur.level.rows > r.worldRow;
    const touchesLeft = r.worldCol + r.level.cols === cur.worldCol && cur.worldRow < r.worldRow + r.level.rows && cur.worldRow + cur.level.rows > r.worldRow;
    const touchesBottom = cur.worldRow + cur.level.rows === r.worldRow && cur.worldCol < r.worldCol + r.level.cols && cur.worldCol + cur.level.cols > r.worldCol;
    const touchesTop = r.worldRow + r.level.rows === cur.worldRow && cur.worldCol < r.worldCol + r.level.cols && cur.worldCol + cur.level.cols > r.worldCol;
    if (touchesRight || touchesLeft || touchesBottom || touchesTop) {
      out.push({
        roomId: r.level.id,
        roomName: r.level.name,
        zone: r.level.zone,
        worldCol: r.worldCol,
        worldRow: r.worldRow,
        cols: r.level.cols,
        rows: r.level.rows,
        tiles: r.level.tiles,
        rotations: r.level.rotations,
        entities: r.level.entities,
      });
    }
  }
  return out;
}

/** Resolves an exact continuous border crossing from activeRoom across exitEdge at global pixel (globalX, globalY). */
export function findSeamlessTargetAtEdge(
  neighbors: EdgeNeighborRoom[],
  exitEdge: EdgeDirection,
  globalX: number,
  globalY: number
): EdgeNeighborRoom | null {
  const probeX = exitEdge === 'right' ? globalX + TILE_SIZE * 0.65 : exitEdge === 'left' ? globalX - TILE_SIZE * 0.65 : globalX;
  const probeY = exitEdge === 'bottom' ? globalY + TILE_SIZE * 0.65 : exitEdge === 'top' ? globalY - TILE_SIZE * 0.65 : globalY;

  for (const nb of neighbors) {
    const leftPx = nb.worldCol * TILE_SIZE;
    const rightPx = (nb.worldCol + nb.cols) * TILE_SIZE;
    const topPx = nb.worldRow * TILE_SIZE;
    const botPx = (nb.worldRow + nb.rows) * TILE_SIZE;
    if (probeX < leftPx || probeX >= rightPx || probeY < topPx || probeY >= botPx) continue;

    // Verify entry border cell in neighbor is actually open/passable!
    const localCol =
      exitEdge === 'right'
        ? 0
        : exitEdge === 'left'
        ? nb.cols - 1
        : Math.max(1, Math.min(nb.cols - 2, Math.floor((globalX - leftPx) / TILE_SIZE)));
    const localRow =
      exitEdge === 'bottom'
        ? 0
        : exitEdge === 'top'
        ? nb.rows - 1
        : Math.max(1, Math.min(nb.rows - 2, Math.floor((globalY - topPx) / TILE_SIZE)));
    const entryTile = nb.tiles[localRow]?.[localCol] ?? TileType.SOLID;
    if (isBorderTileOpen(entryTile)) {
      return nb;
    }
  }
  return null;
}

/** Computes all shared seamless openings & one-sided wall mismatches across the continuous Atlas. */
export function computeWorldConnections(world: WorldData): SeamlessConnectionSpan[] {
  const spans: SeamlessConnectionSpan[] = [];
  for (let i = 0; i < world.rooms.length; i++) {
    const a = world.rooms[i];
    for (let j = i + 1; j < world.rooms.length; j++) {
      const b = world.rooms[j];
      // Horizontal seam (A left of B or B left of A)
      if (a.worldCol + a.level.cols === b.worldCol || b.worldCol + b.level.cols === a.worldCol) {
        const leftR = a.worldCol + a.level.cols === b.worldCol ? a : b;
        const rightR = leftR === a ? b : a;
        const gRowStart = Math.max(leftR.worldRow + 1, rightR.worldRow + 1);
        const gRowEnd = Math.min(leftR.worldRow + leftR.level.rows - 2, rightR.worldRow + rightR.level.rows - 2);
        if (gRowStart <= gRowEnd) {
          let openCount = 0;
          let oneSidedCount = 0;
          let firstOpenRow = gRowStart;
          for (let gr = gRowStart; gr <= gRowEnd; gr++) {
            const oL = isBorderTileOpen(leftR.level.tiles[gr - leftR.worldRow][leftR.level.cols - 1]);
            const oR = isBorderTileOpen(rightR.level.tiles[gr - rightR.worldRow][0]);
            if (oL && oR) {
              if (openCount === 0) firstOpenRow = gr;
              openCount++;
            } else if (oL !== oR) {
              oneSidedCount++;
            }
          }
          if (openCount > 0 || oneSidedCount > 0) {
            spans.push({
              key: `${leftR.level.id}_${rightR.level.id}_h`,
              roomAId: leftR.level.id,
              roomBId: rightR.level.id,
              sideOnA: 'right',
              globalCol0: leftR.worldCol + leftR.level.cols,
              globalRow0: firstOpenRow,
              globalCol1: leftR.worldCol + leftR.level.cols,
              globalRow1: firstOpenRow + Math.max(0, openCount - 1),
              openCount,
              oneSidedCount,
            });
          }
        }
      }

      // Vertical seam (A above B or B above A)
      if (a.worldRow + a.level.rows === b.worldRow || b.worldRow + b.level.rows === a.worldRow) {
        const topR = a.worldRow + a.level.rows === b.worldRow ? a : b;
        const botR = topR === a ? b : a;
        const gColStart = Math.max(topR.worldCol + 1, botR.worldCol + 1);
        const gColEnd = Math.min(topR.worldCol + topR.level.cols - 2, botR.worldCol + botR.level.cols - 2);
        if (gColStart <= gColEnd) {
          let openCount = 0;
          let oneSidedCount = 0;
          let firstOpenCol = gColStart;
          for (let gc = gColStart; gc <= gColEnd; gc++) {
            const oT = isBorderTileOpen(topR.level.tiles[topR.level.rows - 1][gc - topR.worldCol]);
            const oB = isBorderTileOpen(botR.level.tiles[0][gc - botR.worldCol]);
            if (oT && oB) {
              if (openCount === 0) firstOpenCol = gc;
              openCount++;
            } else if (oT !== oB) {
              oneSidedCount++;
            }
          }
          if (openCount > 0 || oneSidedCount > 0) {
            spans.push({
              key: `${topR.level.id}_${botR.level.id}_v`,
              roomAId: topR.level.id,
              roomBId: botR.level.id,
              sideOnA: 'bottom',
              globalCol0: firstOpenCol,
              globalRow0: topR.worldRow + topR.level.rows,
              globalCol1: firstOpenCol + Math.max(0, openCount - 1),
              globalRow1: topR.worldRow + topR.level.rows,
              openCount,
              oneSidedCount,
            });
          }
        }
      }
    }
  }
  return spans;
}

/** Mirrors border tile edits automatically across touching neighbor seams so walls carve open cleanly on both rooms! */
export function syncCellAcrossTouchingBorder(
  world: WorldData,
  sourceRoomId: string,
  col: number,
  row: number
): WorldData {
  const next = cloneWorld(world);
  const src = next.rooms.find((r) => r.level.id === sourceRoomId);
  if (!src) return world;

  const isOnLeft = col === 0;
  const isOnRight = col === src.level.cols - 1;
  const isOnTop = row === 0;
  const isOnBottom = row === src.level.rows - 1;
  if (!isOnLeft && !isOnRight && !isOnTop && !isOnBottom) return world;

  const t = src.level.tiles[row]?.[col] ?? TileType.SOLID;
  const gCol = src.worldCol + col;
  const gRow = src.worldRow + row;
  let changed = false;

  for (const nb of next.rooms) {
    if (nb.level.id === sourceRoomId) continue;
    if (isOnRight && nb.worldCol === src.worldCol + src.level.cols && gRow > nb.worldRow && gRow < nb.worldRow + nb.level.rows - 1) {
      nb.level.tiles[gRow - nb.worldRow][0] = t;
      changed = true;
    } else if (isOnLeft && nb.worldCol + nb.level.cols === src.worldCol && gRow > nb.worldRow && gRow < nb.worldRow + nb.level.rows - 1) {
      nb.level.tiles[gRow - nb.worldRow][nb.level.cols - 1] = t;
      changed = true;
    } else if (isOnBottom && nb.worldRow === src.worldRow + src.level.rows && gCol > nb.worldCol && gCol < nb.worldCol + nb.level.cols - 1) {
      nb.level.tiles[0][gCol - nb.worldCol] = t;
      changed = true;
    } else if (isOnTop && nb.worldRow + nb.level.rows === src.worldRow && gCol > nb.worldCol && gCol < nb.worldCol + nb.level.cols - 1) {
      nb.level.tiles[nb.level.rows - 1][gCol - nb.worldCol] = t;
      changed = true;
    }
  }

  if (changed) next.updatedAt = Date.now();
  return changed ? next : world;
}

/**
 * Resizes a room inside World Studio WITHOUT sealing carved border openings,
 * shifting connected East/South rooms by (dCols, dRows) so seams stay flush & open.
 */
export function resizeWorldRoom(
  world: WorldData,
  roomId: string,
  newCols: number,
  newRows: number
): WorldData {
  const next = cloneWorld(world);
  const idx = next.rooms.findIndex((r) => r.level.id === roomId);
  if (idx < 0) return world;

  const target = next.rooms[idx];
  const prevCols = target.level.cols;
  const prevRows = target.level.rows;
  const prevRight = target.worldCol + prevCols;
  const prevBottom = target.worldRow + prevRows;

  const resized = resizeLevel(target.level, newCols, newRows, {
    preserveOpenBorders: true,
    worldMode: true,
  });
  const dCols = resized.cols - prevCols;
  const dRows = resized.rows - prevRows;
  target.level = resized;

  if (dCols !== 0) {
    for (let i = 0; i < next.rooms.length; i++) {
      if (i === idx) continue;
      const r = next.rooms[i];
      if (r.worldCol >= prevRight) {
        r.worldCol += dCols;
      }
    }
  }
  if (dRows !== 0) {
    for (let i = 0; i < next.rooms.length; i++) {
      if (i === idx) continue;
      const r = next.rooms[i];
      if (r.worldRow >= prevBottom) {
        r.worldRow += dRows;
      }
    }
  }

  next.updatedAt = Date.now();
  return autoAlignNeighborBorders(next, roomId);
}

/**
 * Smart 1-click Hollow Knight Room Expander: appends a room flush against `side` of `sourceRoomId`
 * and carves a matching open walkable corridor/shaft right through both touching walls.
 */
export function createAdjacentConnectedRoom(
  world: WorldData,
  sourceRoomId: string,
  side: EdgeDirection,
  opts?: { cols?: number; rows?: number; zone?: ZoneId; name?: string }
): { world: WorldData; newRoomId: string } {
  const next = cloneWorld(world);
  const src = next.rooms.find((r) => r.level.id === sourceRoomId);
  if (!src) return { world, newRoomId: '' };

  const zone = opts?.zone ?? src.level.zone;
  const cols = opts?.cols ?? 38;
  const rows = opts?.rows ?? (side === 'top' || side === 'bottom' ? 18 : src.level.rows);

  let newWorldCol = src.worldCol;
  let newWorldRow = src.worldRow;
  if (side === 'right') {
    newWorldCol = src.worldCol + src.level.cols;
    newWorldRow = src.worldRow + src.level.rows - rows;
  } else if (side === 'left') {
    newWorldCol = src.worldCol - cols;
    newWorldRow = src.worldRow + src.level.rows - rows;
  } else if (side === 'bottom') {
    newWorldCol = src.worldCol + Math.floor((src.level.cols - cols) / 2);
    newWorldRow = src.worldRow + src.level.rows;
  } else {
    newWorldCol = src.worldCol + Math.floor((src.level.cols - cols) / 2);
    newWorldRow = src.worldRow - rows;
  }

  const count = next.rooms.length + 1;
  const newRoomId = nextEntityId('room');
  const name = (opts?.name || `${ZONES[zone].name} — Zone ${String(count).padStart(2, '0')}`).slice(0, 42);
  const newLevel = createWorldRoomLevel(newRoomId, name, zone, cols, rows);

  // Carve matching 4-tile opening along the shared wall & align walkable floor / platform!
  if (side === 'right' || side === 'left') {
    const srcCol = side === 'right' ? src.level.cols - 1 : 0;
    const newCol = side === 'right' ? 0 : cols - 1;
    const gFloorRow = src.worldRow + src.level.rows - 2;
    for (let gr = gFloorRow - 4; gr <= gFloorRow - 1; gr++) {
      const lrSrc = gr - src.worldRow;
      const lrNew = gr - newWorldRow;
      if (lrSrc > 0 && lrSrc < src.level.rows - 1 && lrNew > 0 && lrNew < rows - 1) {
        src.level.tiles[lrSrc][srcCol] = TileType.AIR;
        newLevel.tiles[lrNew][newCol] = TileType.AIR;
      }
    }
    const lrNewFloor = gFloorRow - newWorldRow;
    if (lrNewFloor > 0 && lrNewFloor < rows - 1) {
      for (let c = 0; c < Math.min(cols - 1, 8); c++) {
        const fc = side === 'right' ? c : cols - 1 - c;
        if (fc > 0 && fc < cols - 1) newLevel.tiles[lrNewFloor][fc] = TileType.SOLID;
      }
      newLevel.tiles[lrNewFloor][newCol] = TileType.SOLID;
    }
  } else {
    // Vertical shaft opening (bottom or top)
    const srcRow = side === 'bottom' ? src.level.rows - 1 : 0;
    const newRow = side === 'bottom' ? 0 : rows - 1;
    const midGlobalCol = Math.max(src.worldCol + 2, newWorldCol + 2) + 3;
    for (let gc = midGlobalCol - 1; gc <= midGlobalCol + 2; gc++) {
      const lcSrc = gc - src.worldCol;
      const lcNew = gc - newWorldCol;
      if (lcSrc > 0 && lcSrc < src.level.cols - 1 && lcNew > 0 && lcNew < cols - 1) {
        src.level.tiles[srcRow][lcSrc] = TileType.AIR;
        if (srcRow - 1 >= 1 && src.level.tiles[srcRow - 1][lcSrc] === TileType.SOLID) {
          src.level.tiles[srcRow - 1][lcSrc] = TileType.AIR;
        }
        newLevel.tiles[newRow][lcNew] = TileType.AIR;
      }
    }
  }

  // Fallback Spawn inside new room (used only when Playtesting starting from this room)
  const sp = newLevel.entities.find((e) => e.kind === 'spawn');
  if (sp) {
    sp.col = Math.floor(cols / 2);
    sp.row = rows - 3;
  }

  next.rooms.push({ level: newLevel, worldCol: newWorldCol, worldRow: newWorldRow });
  next.updatedAt = Date.now();
  return { world: next, newRoomId };
}

export interface BorderSyncReport {
  world: WorldData;
  syncedCells: number;
  carvedSeams: number;
  closedOrphans: number;
  touchingSeams: number;
}

/** Checks if a global border cell at `dir` of `room` touches another room's interior/opposite border cell. */
function hasNeighborAtBorderCell(
  rooms: WorldRoom[],
  room: WorldRoom,
  dir: EdgeDirection,
  localCol: number,
  localRow: number
): boolean {
  const gCol = room.worldCol + localCol;
  const gRow = room.worldRow + localRow;
  for (const nb of rooms) {
    if (nb.level.id === room.level.id) continue;
    if (dir === 'right' && nb.worldCol === room.worldCol + room.level.cols && gRow > nb.worldRow && gRow < nb.worldRow + nb.level.rows - 1) {
      return true;
    }
    if (dir === 'left' && nb.worldCol + nb.level.cols === room.worldCol && gRow > nb.worldRow && gRow < nb.worldRow + nb.level.rows - 1) {
      return true;
    }
    if (dir === 'bottom' && nb.worldRow === room.worldRow + room.level.rows && gCol > nb.worldCol && gCol < nb.worldCol + nb.level.cols - 1) {
      return true;
    }
    if (dir === 'top' && nb.worldRow + nb.level.rows === room.worldRow && gCol > nb.worldCol && gCol < nb.worldCol + nb.level.cols - 1) {
      return true;
    }
  }
  return false;
}

/**
 * Seals any open outer border tiles (AIR, ONEWAY, etc.) that no longer touch any neighboring room,
 * preventing holes into the void when a neighbor room is moved away or deleted.
 */
export function closeOrphanedBorders(world: WorldData): { world: WorldData; closedOrphans: number } {
  const next = cloneWorld(world);
  let closedOrphans = 0;

  for (const r of next.rooms) {
    const cols = r.level.cols;
    const rows = r.level.rows;
    // Left & Right borders (excluding corners)
    for (let row = 1; row < rows - 1; row++) {
      if (isBorderTileOpen(r.level.tiles[row][0]) && !hasNeighborAtBorderCell(next.rooms, r, 'left', 0, row)) {
        r.level.tiles[row][0] = TileType.SOLID;
        closedOrphans++;
      }
      if (isBorderTileOpen(r.level.tiles[row][cols - 1]) && !hasNeighborAtBorderCell(next.rooms, r, 'right', cols - 1, row)) {
        r.level.tiles[row][cols - 1] = TileType.SOLID;
        closedOrphans++;
      }
    }
    // Top & Bottom borders (excluding corners)
    for (let col = 1; col < cols - 1; col++) {
      if (isBorderTileOpen(r.level.tiles[0][col]) && !hasNeighborAtBorderCell(next.rooms, r, 'top', col, 0)) {
        r.level.tiles[0][col] = TileType.SOLID;
        closedOrphans++;
      }
      if (isBorderTileOpen(r.level.tiles[rows - 1][col]) && !hasNeighborAtBorderCell(next.rooms, r, 'bottom', col, rows - 1)) {
        r.level.tiles[rows - 1][col] = TileType.SOLID;
        closedOrphans++;
      }
    }
  }

  if (closedOrphans > 0) next.updatedAt = Date.now();
  return { world: closedOrphans > 0 ? next : world, closedOrphans };
}

/** Ensures a 1-tile inner floor/wall right behind an opened border cell does not block passage into open AIR. */
function clearThinInnerWallAt(room: WorldRoom, dir: EdgeDirection, localCoord: number): number {
  let cleared = 0;
  const cols = room.level.cols;
  const rows = room.level.rows;
  if (dir === 'right' && cols >= 4) {
    if (room.level.tiles[localCoord][cols - 2] === TileType.SOLID && isBorderTileOpen(room.level.tiles[localCoord][cols - 3])) {
      room.level.tiles[localCoord][cols - 2] = TileType.AIR;
      cleared++;
    }
  } else if (dir === 'left' && cols >= 4) {
    if (room.level.tiles[localCoord][1] === TileType.SOLID && isBorderTileOpen(room.level.tiles[localCoord][2])) {
      room.level.tiles[localCoord][1] = TileType.AIR;
      cleared++;
    }
  } else if (dir === 'bottom' && rows >= 4) {
    if (room.level.tiles[rows - 2][localCoord] === TileType.SOLID && isBorderTileOpen(room.level.tiles[rows - 3][localCoord])) {
      room.level.tiles[rows - 2][localCoord] = TileType.AIR;
      cleared++;
    }
  } else if (dir === 'top' && rows >= 4) {
    if (room.level.tiles[1][localCoord] === TileType.SOLID && isBorderTileOpen(room.level.tiles[2][localCoord])) {
      room.level.tiles[1][localCoord] = TileType.AIR;
      cleared++;
    }
  }
  return cleared;
}

/**
 * Explicitly carves or seals a 4-tile walkable passage between two touching rooms `roomAId` and `roomBId`.
 */
export function toggleSeamPassageBetweenRooms(
  world: WorldData,
  roomAId: string,
  roomBId: string,
  action: 'open' | 'close'
): { world: WorldData; changedCells: number } {
  const next = cloneWorld(world);
  const a = next.rooms.find((r) => r.level.id === roomAId);
  const b = next.rooms.find((r) => r.level.id === roomBId);
  if (!a || !b) return { world, changedCells: 0 };
  let changedCells = 0;

  if (a.worldCol + a.level.cols === b.worldCol || b.worldCol + b.level.cols === a.worldCol) {
    const leftR = a.worldCol + a.level.cols === b.worldCol ? a : b;
    const rightR = leftR === a ? b : a;
    const gRowStart = Math.max(leftR.worldRow + 1, rightR.worldRow + 1);
    const gRowEnd = Math.min(leftR.worldRow + leftR.level.rows - 2, rightR.worldRow + rightR.level.rows - 2);
    if (gRowStart <= gRowEnd) {
      if (action === 'close') {
        for (let gr = gRowStart; gr <= gRowEnd; gr++) {
          const lrL = gr - leftR.worldRow;
          const lrR = gr - rightR.worldRow;
          if (isBorderTileOpen(leftR.level.tiles[lrL][leftR.level.cols - 1])) {
            leftR.level.tiles[lrL][leftR.level.cols - 1] = TileType.SOLID;
            changedCells++;
          }
          if (isBorderTileOpen(rightR.level.tiles[lrR][0])) {
            rightR.level.tiles[lrR][0] = TileType.SOLID;
            changedCells++;
          }
        }
      } else {
        const openH = Math.min(4, Math.max(2, gRowEnd - gRowStart + 1));
        const openBottom = gRowEnd;
        const openTop = Math.max(gRowStart, openBottom - openH + 1);
        for (let gr = openTop; gr <= openBottom; gr++) {
          const lrL = gr - leftR.worldRow;
          const lrR = gr - rightR.worldRow;
          leftR.level.tiles[lrL][leftR.level.cols - 1] = TileType.AIR;
          rightR.level.tiles[lrR][0] = TileType.AIR;
          changedCells += 2;
          changedCells += clearThinInnerWallAt(leftR, 'right', lrL);
          changedCells += clearThinInnerWallAt(rightR, 'left', lrR);
        }
        const floorGr = openBottom + 1;
        if (floorGr < leftR.worldRow + leftR.level.rows) {
          leftR.level.tiles[floorGr - leftR.worldRow][leftR.level.cols - 1] = TileType.SOLID;
        }
        if (floorGr < rightR.worldRow + rightR.level.rows) {
          rightR.level.tiles[floorGr - rightR.worldRow][0] = TileType.SOLID;
        }
      }
    }
  } else if (a.worldRow + a.level.rows === b.worldRow || b.worldRow + b.level.rows === a.worldRow) {
    const topR = a.worldRow + a.level.rows === b.worldRow ? a : b;
    const botR = topR === a ? b : a;
    const gColStart = Math.max(topR.worldCol + 1, botR.worldCol + 1);
    const gColEnd = Math.min(topR.worldCol + topR.level.cols - 2, botR.worldCol + botR.level.cols - 2);
    if (gColStart <= gColEnd) {
      if (action === 'close') {
        for (let gc = gColStart; gc <= gColEnd; gc++) {
          const lcT = gc - topR.worldCol;
          const lcB = gc - botR.worldCol;
          if (isBorderTileOpen(topR.level.tiles[topR.level.rows - 1][lcT])) {
            topR.level.tiles[topR.level.rows - 1][lcT] = TileType.SOLID;
            changedCells++;
          }
          if (isBorderTileOpen(botR.level.tiles[0][lcB])) {
            botR.level.tiles[0][lcB] = TileType.SOLID;
            changedCells++;
          }
        }
      } else {
        const span = gColEnd - gColStart + 1;
        const openW = Math.min(4, Math.max(2, span));
        const openLeft = gColStart + Math.floor((span - openW) / 2);
        for (let gc = openLeft; gc < openLeft + openW; gc++) {
          const lcT = gc - topR.worldCol;
          const lcB = gc - botR.worldCol;
          topR.level.tiles[topR.level.rows - 1][lcT] = TileType.AIR;
          botR.level.tiles[0][lcB] = TileType.AIR;
          changedCells += 2;
          changedCells += clearThinInnerWallAt(topR, 'bottom', lcT);
          changedCells += clearThinInnerWallAt(botR, 'top', lcB);
        }
      }
    }
  }

  if (changedCells > 0) next.updatedAt = Date.now();
  return { world: changedCells > 0 ? next : world, changedCells };
}

/**
 * Synchronizes all touching seams for `focusRoomId` (or ALL rooms if `focusRoomId` is omitted):
 * 1. First seals any orphaned border openings whose neighbor room moved away or was deleted.
 * 2. Matches any one-sided open border onto the facing wall AND clears thin 1-tile inner walls right behind it.
 * 3. When `carveIfAllClosed` is true, only carves a new 4-tile passage on touching rooms that currently have
 *    ZERO existing world connections (so connected multi-tier rooms like Gravity Lab above Magnetic Core never get unwanted holes).
 */
export function syncWorldBordersDetailed(
  world: WorldData,
  focusRoomId?: string,
  carveIfAllClosed = false
): BorderSyncReport {
  const orphanPass = closeOrphanedBorders(world);
  const next = orphanPass.world === world ? cloneWorld(world) : orphanPass.world;
  const closedOrphans = orphanPass.closedOrphans;
  let syncedCells = 0;
  let carvedSeams = 0;
  let touchingSeams = 0;

  // Track which rooms already have at least one open passage BEFORE carving new ones
  const existingConns = computeWorldConnections(next);
  const connectedRoomIds = new Set<string>();
  for (const c of existingConns) {
    if (c.openCount > 0) {
      connectedRoomIds.add(c.roomAId);
      connectedRoomIds.add(c.roomBId);
    }
  }

  for (let i = 0; i < next.rooms.length; i++) {
    const a = next.rooms[i];
    for (let j = i + 1; j < next.rooms.length; j++) {
      const b = next.rooms[j];
      if (focusRoomId && a.level.id !== focusRoomId && b.level.id !== focusRoomId) continue;

      // Horizontal seam (leftR right border touches rightR left border)
      if (a.worldCol + a.level.cols === b.worldCol || b.worldCol + b.level.cols === a.worldCol) {
        const leftR = a.worldCol + a.level.cols === b.worldCol ? a : b;
        const rightR = leftR === a ? b : a;
        const gRowStart = Math.max(leftR.worldRow + 1, rightR.worldRow + 1);
        const gRowEnd = Math.min(leftR.worldRow + leftR.level.rows - 2, rightR.worldRow + rightR.level.rows - 2);
        if (gRowStart <= gRowEnd) {
          touchingSeams++;
          let hasAnyOpen = false;
          for (let gr = gRowStart; gr <= gRowEnd; gr++) {
            const lrL = gr - leftR.worldRow;
            const lrR = gr - rightR.worldRow;
            const tL = leftR.level.tiles[lrL][leftR.level.cols - 1];
            const tR = rightR.level.tiles[lrR][0];
            const oL = isBorderTileOpen(tL);
            const oR = isBorderTileOpen(tR);
            if (oL || oR) hasAnyOpen = true;
            if (oL && !oR) {
              rightR.level.tiles[lrR][0] = tL;
              syncedCells++;
            } else if (oR && !oL) {
              leftR.level.tiles[lrL][leftR.level.cols - 1] = tR;
              syncedCells++;
            }
            if (oL || oR) {
              syncedCells += clearThinInnerWallAt(leftR, 'right', lrL);
              syncedCells += clearThinInnerWallAt(rightR, 'left', lrR);
            }
          }
          const shouldAutoCarve =
            !hasAnyOpen &&
            carveIfAllClosed &&
            (!connectedRoomIds.has(leftR.level.id) || !connectedRoomIds.has(rightR.level.id));
          if (shouldAutoCarve) {
            const openH = Math.min(4, Math.max(2, gRowEnd - gRowStart + 1));
            const openBottom = gRowEnd;
            const openTop = Math.max(gRowStart, openBottom - openH + 1);
            for (let gr = openTop; gr <= openBottom; gr++) {
              const lrL = gr - leftR.worldRow;
              const lrR = gr - rightR.worldRow;
              leftR.level.tiles[lrL][leftR.level.cols - 1] = TileType.AIR;
              rightR.level.tiles[lrR][0] = TileType.AIR;
              clearThinInnerWallAt(leftR, 'right', lrL);
              clearThinInnerWallAt(rightR, 'left', lrR);
            }
            const floorGr = openBottom + 1;
            if (floorGr < leftR.worldRow + leftR.level.rows) {
              leftR.level.tiles[floorGr - leftR.worldRow][leftR.level.cols - 1] = TileType.SOLID;
            }
            if (floorGr < rightR.worldRow + rightR.level.rows) {
              rightR.level.tiles[floorGr - rightR.worldRow][0] = TileType.SOLID;
            }
            connectedRoomIds.add(leftR.level.id);
            connectedRoomIds.add(rightR.level.id);
            carvedSeams++;
          }
        }
      }

      // Vertical seam (topR bottom border touches botR top border)
      if (a.worldRow + a.level.rows === b.worldRow || b.worldRow + b.level.rows === a.worldRow) {
        const topR = a.worldRow + a.level.rows === b.worldRow ? a : b;
        const botR = topR === a ? b : a;
        const gColStart = Math.max(topR.worldCol + 1, botR.worldCol + 1);
        const gColEnd = Math.min(topR.worldCol + topR.level.cols - 2, botR.worldCol + botR.level.cols - 2);
        if (gColStart <= gColEnd) {
          touchingSeams++;
          let hasAnyOpen = false;
          for (let gc = gColStart; gc <= gColEnd; gc++) {
            const lcT = gc - topR.worldCol;
            const lcB = gc - botR.worldCol;
            const tT = topR.level.tiles[topR.level.rows - 1][lcT];
            const tB = botR.level.tiles[0][lcB];
            const oT = isBorderTileOpen(tT);
            const oB = isBorderTileOpen(tB);
            if (oT || oB) hasAnyOpen = true;
            if (oT && !oB) {
              botR.level.tiles[0][lcB] = tT;
              syncedCells++;
            } else if (oB && !oT) {
              topR.level.tiles[topR.level.rows - 1][lcT] = tB;
              syncedCells++;
            }
            if (oT || oB) {
              syncedCells += clearThinInnerWallAt(topR, 'bottom', lcT);
              syncedCells += clearThinInnerWallAt(botR, 'top', lcB);
            }
          }
          const shouldAutoCarve =
            !hasAnyOpen &&
            carveIfAllClosed &&
            (!connectedRoomIds.has(topR.level.id) || !connectedRoomIds.has(botR.level.id));
          if (shouldAutoCarve) {
            const span = gColEnd - gColStart + 1;
            const openW = Math.min(4, Math.max(2, span));
            const openLeft = gColStart + Math.floor((span - openW) / 2);
            for (let gc = openLeft; gc < openLeft + openW; gc++) {
              const lcT = gc - topR.worldCol;
              const lcB = gc - botR.worldCol;
              topR.level.tiles[topR.level.rows - 1][lcT] = TileType.AIR;
              botR.level.tiles[0][lcB] = TileType.AIR;
              clearThinInnerWallAt(topR, 'bottom', lcT);
              clearThinInnerWallAt(botR, 'top', lcB);
            }
            connectedRoomIds.add(topR.level.id);
            connectedRoomIds.add(botR.level.id);
            carvedSeams++;
          }
        }
      }
    }
  }

  const changed = syncedCells > 0 || carvedSeams > 0 || closedOrphans > 0;
  if (changed) next.updatedAt = Date.now();
  return {
    world: changed ? next : world,
    syncedCells,
    carvedSeams,
    closedOrphans,
    touchingSeams,
  };
}

/** Opens/syncs all overlapping border tiles between sourceRoomId and its neighbor rooms if one side is open. */
export function autoAlignNeighborBorders(world: WorldData, roomId: string): WorldData {
  return syncWorldBordersDetailed(world, roomId, false).world;
}

/** Imports an existing standalone or custom LevelData onto the continuous World Atlas right of existing rooms. */
export function importLevelIntoWorld(
  world: WorldData,
  level: LevelData,
  preferredCol?: number,
  preferredRow?: number
): { world: WorldData; roomId: string } {
  const next = cloneWorld(world);
  const copy = cloneLevel(level);
  const roomId = nextEntityId('room');
  copy.id = roomId;
  copy.isBuiltIn = false;

  let worldCol = preferredCol ?? next.rooms.reduce((m, r) => Math.max(m, r.worldCol + r.level.cols), 0);
  const worldRow = preferredRow ?? 0;
  while (next.rooms.some((r) => roomsOverlap(r, { worldCol, worldRow, level: copy }))) {
    worldCol += 4;
  }

  next.rooms.push({ level: copy, worldCol, worldRow });
  next.updatedAt = Date.now();
  return { world: next, roomId };
}

/** Validates continuous room connectivity, border mismatches, cutscenes, and ability availability across the world. */
export function validateWorld(world: WorldData): WorldValidationIssue[] {
  const issues: WorldValidationIssue[] = [];
  if (world.rooms.length === 0) {
    issues.push({ severity: 'error', message: 'World must contain at least one room.' });
    return issues;
  }

  const roomMap = new Map(world.rooms.map((r) => [r.level.id, r]));
  const startRoom = roomMap.get(world.startRoomId);
  if (!startRoom) {
    issues.push({ severity: 'error', message: 'Start room is missing from the world.' });
  } else if (!startRoom.level.entities.some((e) => e.kind === 'spawn')) {
    issues.push({ severity: 'error', roomId: startRoom.level.id, message: `Start room "${startRoom.level.name}" has no Player Spawn.` });
  }

  const placedPickups = new Set<AbilityKey>();
  let saveStationCount = 0;
  let bossOrExitCount = 0;
  let needsDash = false;
  let needsFreeze = false;
  const cutsceneIds = new Set((world.cutscenes ?? []).map((c) => c.id));

  for (const r of world.rooms) {
    const roomIssues = validateLevel(r.level);
    for (const ri of roomIssues) {
      issues.push({ severity: ri.severity, roomId: r.level.id, message: `[${r.level.name}] ${ri.message}` });
    }
    for (let row = 0; row < r.level.rows; row++) {
      for (let col = 0; col < r.level.cols; col++) {
        if (r.level.tiles[row][col] === TileType.CRACK) needsDash = true;
        if (r.level.tiles[row][col] === TileType.WATER) needsFreeze = true;
      }
    }
    for (const ent of r.level.entities) {
      if (ent.kind === 'checkpoint') saveStationCount++;
      if (ent.kind === 'boss' || ent.kind === 'exit') bossOrExitCount++;
      if (ent.kind === 'ability_pickup' && ent.abilityKey) placedPickups.add(ent.abilityKey);
      if (ent.kind === 'story_trigger' && ent.cutsceneId && !cutsceneIds.has(ent.cutsceneId)) {
        issues.push({
          severity: 'warning',
          roomId: r.level.id,
          message: `[${r.level.name}] Story Trigger points to missing cutscene "${ent.cutsceneId}".`,
        });
      }
    }
  }

  const spans = computeWorldConnections(world);
  for (const sp of spans) {
    if (sp.openCount === 0 && sp.oneSidedCount > 0) {
      const rA = roomMap.get(sp.roomAId);
      const rB = roomMap.get(sp.roomBId);
      issues.push({
        severity: 'warning',
        message: `Blocked wall seam between "${rA?.level.name}" & "${rB?.level.name}" — open both sides or click Sync Borders.`,
      });
    }
  }

  if (needsDash && !world.startAbilities.dash && !placedPickups.has('dash')) {
    issues.push({ severity: 'warning', message: 'World has Cracked Walls (CRACK), but Phase Dash module is not placed.' });
  }
  if (needsFreeze && !world.startAbilities.freeze && !placedPickups.has('freeze')) {
    issues.push({ severity: 'warning', message: 'World has Deep Water, but Cryo Freeze module is not placed.' });
  }
  if (saveStationCount === 0) {
    issues.push({ severity: 'warning', message: 'Tip: Place at least one Checkpoint as a Save Station.' });
  }
  if (bossOrExitCount === 0) {
    issues.push({ severity: 'warning', message: 'Tip: Place a Boss or Exit Portal in one region as a finale.' });
  }

  return issues;
}

/**
 * Builds a seamless Hollow Knight-style 3-zone continuous starter world:
 * - Room 1: Waking Bay — Hangar (40×14 at world 0,0) with open East corridor
 * - Room 2: Waking Bay — Deep Shaft (28×22 at world 40,-4) tall vertical chamber synced at global rows 8..11
 * - Room 3: Gravity Lab — Dash Vault (38×16 at world 68,-4) synced on East seam with Phase Dash capsule
 */
export function createStarterWorld(): WorldData {
  const room1 = createWorldRoomLevel('room_waking_west', 'Waking Bay — Hangar', 0, 40, 14);
  const room2 = createWorldRoomLevel('room_waking_shaft', 'Waking Bay — Shaft', 0, 28, 22);
  const room3 = createWorldRoomLevel('room_gravity_lab', 'Gravity Lab — Dash Vault', 1, 38, 18);

  // --- ROOM 1 (0, 0), 40x14 : Carved Station Hangar + Secret Upper Vault behind CRACK ---
  const r1Spawn = room1.entities.find((e) => e.kind === 'spawn')!;
  r1Spawn.col = 3;
  r1Spawn.row = 11;
  // Architectural ceiling bulkheads so the station has carved silhouettes (not a plain rectangle)
  for (let r = 1; r <= 4; r++) {
    for (let c = 1; c <= 4; c++) room1.tiles[r][c] = TileType.SOLID;
  }
  for (let r = 1; r <= 6; r++) {
    for (let c = 24; c <= 35; c++) room1.tiles[r][c] = TileType.SOLID;
  }
  // Secret upper chamber carved behind col 24 CRACK gate (rows 7..9, cols 25..34)
  for (let r = 7; r <= 9; r++) {
    for (let c = 25; c <= 34; c++) room1.tiles[r][c] = TileType.AIR;
  }
  for (let c = 24; c <= 35; c++) room1.tiles[10][c] = TileType.SOLID;
  room1.tiles[7][24] = TileType.SOLID;
  room1.tiles[8][24] = TileType.CRACK;
  room1.tiles[9][24] = TileType.CRACK;
  room1.tiles[8][35] = TileType.ONEWAY;
  room1.rotations![8][35] = 0;

  for (let c = 12; c <= 19; c++) {
    room1.tiles[8][c] = TileType.ONEWAY;
    room1.rotations![8][c] = 0;
  }
  // Open East border corridor (rows 8..11) seamlessly leading out into Room 2!
  for (let r = 8; r <= 11; r++) {
    room1.tiles[r][39] = TileType.AIR;
  }
  room1.tiles[12][39] = TileType.SOLID;
  room1.entities.push(
    { id: 'st_intro', kind: 'story_trigger', col: 6, row: 11, cutsceneId: 'cs_waking_intro' },
    { id: 'sh_r1_1', kind: 'shard', col: 15, row: 7 },
    { id: 'sh_r1_secret', kind: 'mega_shard', col: 30, row: 8 }
  );
  room1.hint = 'F: Gravity Flip · Cours vers la brèche Est pour traverser sans coupure.';

  // --- ROOM 2 (40, -4), 28x22 : Multi-tier Central Shaft + Cryo Basin + Save Deck ---
  // Global rows 8..11 correspond to local rows 12..15 in Room 2 (because -4 + 12 = 8)!
  room2.entities = [
    { id: 'sp_r2', kind: 'spawn', col: 14, row: 15 },
    { id: 'cp_r2', kind: 'checkpoint', col: 14, row: 15 },
    { id: 'dr_r2', kind: 'drone', col: 14, row: 7 },
    { id: 'sh_r2_top', kind: 'mega_shard', col: 14, row: 3 },
  ];
  // Sculpted upper buttresses & side alcoves
  for (let r = 1; r <= 4; r++) {
    for (let c = 1; c <= 5; c++) room2.tiles[r][c] = TileType.SOLID;
    for (let c = 22; c <= 26; c++) room2.tiles[r][c] = TileType.SOLID;
  }
  for (let c = 1; c < 27; c++) room2.tiles[20][c] = TileType.SOLID;
  // Shallow Cryo Water Basin underneath the central suspension bridge!
  for (let r = 18; r <= 19; r++) {
    for (let c = 10; c <= 17; c++) room2.tiles[r][c] = TileType.WATER;
  }
  for (let c = 0; c <= 27; c++) {
    if (c < 10 || c > 17) room2.tiles[16][c] = TileType.SOLID;
    else {
      room2.tiles[16][c] = TileType.BRIDGE_DECK;
      room2.rotations![16][c] = 0;
    }
  }
  for (let c = 8; c <= 20; c++) {
    room2.tiles[10][c] = TileType.ONEWAY;
    room2.rotations![10][c] = 0;
    room2.tiles[5][c] = TileType.ONEWAY;
    room2.rotations![5][c] = 0;
  }
  // Open West border (rows 12..15) <-> Room 1 East border & Open East border (rows 12..15) <-> Room 3!
  for (let r = 12; r <= 15; r++) {
    room2.tiles[r][0] = TileType.AIR;
    room2.tiles[r][27] = TileType.AIR;
  }
  room2.tiles[16][0] = TileType.SOLID;
  room2.tiles[16][27] = TileType.SOLID;
  room2.hint = 'Station de Sauvegarde centrale — file à l’Est vers Gravity Lab pour Phase Dash [Shift] !';

  // --- ROOM 3 (68, -4), 38x18 : Gravity Lab Vault ---
  // Global rows 8..11 correspond to local rows 12..15 because worldRow is -4!
  for (let c = 1; c < 37; c++) room3.tiles[16][c] = TileType.SOLID;
  for (let r = 12; r <= 15; r++) {
    room3.tiles[r][0] = TileType.AIR;
  }
  room3.tiles[16][0] = TileType.SOLID;
  // Sculpted ceiling cavern pillars & Dash pedestal alcove
  for (let r = 1; r <= 5; r++) {
    for (let c = 1; c <= 7; c++) room3.tiles[r][c] = TileType.SOLID;
    for (let c = 31; c <= 36; c++) room3.tiles[r][c] = TileType.SOLID;
  }
  for (let c = 22; c <= 32; c++) {
    room3.tiles[10][c] = TileType.ONEWAY;
    room3.rotations![10][c] = 0;
  }
  room3.tiles[14][21] = TileType.SOLID;
  room3.tiles[15][21] = TileType.SOLID;
  room3.tiles[14][34] = TileType.SOLID;
  room3.tiles[15][34] = TileType.SOLID;
  room3.entities = [
    { id: 'sp_r3', kind: 'spawn', col: 5, row: 15 },
    { id: 'sent_r3', kind: 'sentinel', col: 15, row: 15, rotation: 1 },
    { id: 'mod_dash_r3', kind: 'ability_pickup', col: 27, row: 9, abilityKey: 'dash' },
    { id: 'st_dash', kind: 'story_trigger', col: 23, row: 15, cutsceneId: 'cs_dash_acquired_hint' },
  ];
  room3.hint = 'Inverse la gravité [F] pour grimper sur le pont et récupérer Mod: Phase Dash [Shift] !';

  const introCutscene: CutsceneSequence = {
    id: 'cs_waking_intro',
    title: '01 — Réveil dans Waking Bay',
    steps: [
      {
        id: 'step_tc',
        type: 'title_card',
        kicker: 'PROLOGUE · ORBITAL STATION',
        title: 'WAKING BAY',
        subtitle: 'Noyaux de gravité désynchronisés — Réactivation d’urgence',
        zone: 0,
        durationSec: 2.0,
      },
      {
        id: 'step_cam1',
        type: 'camera',
        col: 8,
        row: 10,
        zoom: 1.24,
        durationSec: 0.75,
        holdSec: 0.2,
      },
      {
        id: 'step_act1',
        type: 'actor',
        action: 'walk',
        targetCol: 9,
        facing: 1,
        durationSec: 0.8,
      },
      {
        id: 'step_1',
        type: 'dialogue',
        speaker: 'ai',
        name: 'STATION AI · HELIOS',
        mood: 'alert',
        text: 'Alerte critique : noyaux de gravité désynchronisés. Unité NOVA-09 réactivée avec protocole [F] Gravity Flip uniquement.',
      },
      {
        id: 'step_2',
        type: 'camera',
        col: 25,
        row: 8,
        zoom: 1.32,
        durationSec: 1.0,
        holdSec: 0.4,
      },
      {
        id: 'step_3',
        type: 'dialogue',
        speaker: 'nova',
        name: 'NOVA-09',
        mood: 'calm',
        text: 'Cette cloison fissurée scelle la chambre secrète. Traverser par l’Est vers le grand puits me mènera au module Phase Dash.',
      },
    ],
  };

  const dashHintCutscene: CutsceneSequence = {
    id: 'cs_dash_acquired_hint',
    title: '02 — Voûte Phase Dash',
    steps: [
      {
        id: 'step_d1',
        type: 'camera',
        col: 27,
        row: 9,
        zoom: 1.35,
        durationSec: 0.9,
        holdSec: 0.35,
      },
      {
        id: 'step_d2',
        type: 'dialogue',
        speaker: 'system',
        name: 'ORBITAL SCAN',
        mood: 'calm',
        text: 'Module PHASE DASH détecté en hauteur. Récupère-le puis reviens briser la cloison fissurée dans Waking Bay !',
      },
    ],
  };

  return {
    id: 'world_starter_orbital',
    name: 'Orbital Station — Continuous World',
    startRoomId: room1.id,
    startAbilities: {
      gravityFlip: true,
      dash: false,
      freeze: false,
      slowTime: false,
      magnet: false,
      doubleJump: false,
      hacking: false,
    },
    rooms: [
      { level: room1, worldCol: 0, worldRow: 0 },
      { level: room2, worldCol: 40, worldRow: -4 },
      { level: room3, worldCol: 68, worldRow: -4 },
    ],
    cutscenes: [introCutscene, dashHintCutscene],
    isBuiltIn: true,
    updatedAt: Date.now(),
  };
}

export { createGrandWorld } from './grandWorld';
export { createChapterTwoWorld } from './chapterTwoWorld';
export { createChapterThreeWorld } from './chapterThreeWorld';
export { createChapterFourWorld } from './chapterFourWorld';
export { createChapterFiveWorld } from './chapterFiveWorld';

export function serializeWorldJson(world: WorldData): string {
  return JSON.stringify(
    {
      version: 2,
      id: world.id,
      name: world.name,
      startRoomId: world.startRoomId,
      startAbilities: cloneAbilities(world.startAbilities),
      rooms: world.rooms.map((r) => ({
        worldCol: r.worldCol,
        worldRow: r.worldRow,
        level: JSON.parse(serializeLevelJson(r.level)),
      })),
      cutscenes: (world.cutscenes ?? []).map(cloneCutscene),
    },
    null,
    2
  );
}

const VALID_SPEAKERS = new Set(['nova', 'ai', 'sentinel', 'system']);

function sanitizeStep(raw: unknown, idx: number): CutsceneStep | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id ? obj.id : `step_${idx + 1}`;
  if (obj.type === 'dialogue' && typeof obj.text === 'string') {
    const sp = typeof obj.speaker === 'string' && VALID_SPEAKERS.has(obj.speaker) ? obj.speaker : 'ai';
    const mood = obj.mood === 'alert' || obj.mood === 'corrupted' ? obj.mood : 'calm';
    return {
      id,
      type: 'dialogue',
      speaker: sp as CutsceneSpeakerId,
      name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 36) : 'TRANSMISSION',
      text: obj.text.slice(0, 320),
      mood,
      ...(typeof obj.accent === 'string' ? { accent: obj.accent } : {}),
    };
  }
  if (obj.type === 'camera') {
    return {
      id,
      type: 'camera',
      col: Number(obj.col) || 1,
      row: Number(obj.row) || 1,
      zoom: obj.zoom !== undefined ? Math.max(0.65, Math.min(2.0, Number(obj.zoom) || 1)) : undefined,
      durationSec: Math.max(0.2, Math.min(6, Number(obj.durationSec) || 0.9)),
      holdSec: obj.holdSec !== undefined ? Math.max(0, Math.min(4, Number(obj.holdSec) || 0)) : undefined,
    };
  }
  if (obj.type === 'wait') {
    return {
      id,
      type: 'wait',
      durationSec: Math.max(0.1, Math.min(6, Number(obj.durationSec) || 0.8)),
    };
  }
  if (obj.type === 'fx') {
    const eff =
      obj.effect === 'shockwave' || obj.effect === 'flash' || obj.effect === 'slowmo' ? obj.effect : 'shake';
    return {
      id,
      type: 'fx',
      effect: eff,
      col: obj.col !== undefined ? Number(obj.col) : undefined,
      row: obj.row !== undefined ? Number(obj.row) : undefined,
      color: typeof obj.color === 'string' ? obj.color : undefined,
      durationSec: obj.durationSec !== undefined ? Math.max(0.1, Math.min(4, Number(obj.durationSec) || 0.5)) : undefined,
    };
  }
  if (obj.type === 'actor') {
    const action =
      obj.action === 'walk' ||
      obj.action === 'run' ||
      obj.action === 'dash' ||
      obj.action === 'flip_gravity' ||
      obj.action === 'pose'
        ? obj.action
        : 'walk';
    return {
      id,
      type: 'actor',
      action,
      targetCol: obj.targetCol !== undefined ? Number(obj.targetCol) : undefined,
      facing: obj.facing === -1 ? -1 : obj.facing === 1 ? 1 : undefined,
      moveDx: obj.moveDx !== undefined ? Number(obj.moveDx) : undefined,
      durationSec: obj.durationSec !== undefined ? Number(obj.durationSec) : 0.7,
    };
  }
  if (obj.type === 'title_card') {
    return {
      id,
      type: 'title_card',
      kicker: typeof obj.kicker === 'string' ? obj.kicker.slice(0, 48) : undefined,
      title: typeof obj.title === 'string' ? obj.title.slice(0, 64) : 'GRAVITY PROTOCOL',
      subtitle: typeof obj.subtitle === 'string' ? obj.subtitle.slice(0, 180) : undefined,
      zone: typeof obj.zone === 'number' ? (Math.max(0, Math.min(5, obj.zone)) as ZoneId) : undefined,
      durationSec: obj.durationSec !== undefined ? Number(obj.durationSec) : 2.2,
    };
  }
  if (obj.type === 'cg_card') {
    return {
      id,
      type: 'cg_card',
      title: typeof obj.title === 'string' ? obj.title.slice(0, 64) : 'GRAVITY PROTOCOL',
      subtitle: typeof obj.subtitle === 'string' ? obj.subtitle.slice(0, 220) : '',
      zone: typeof obj.zone === 'number' ? (Math.max(0, Math.min(5, obj.zone)) as ZoneId) : undefined,
      durationSec: obj.durationSec !== undefined ? Number(obj.durationSec) : 2.6,
    };
  }
  if (obj.type === 'media_video') {
    return {
      id,
      type: 'media_video',
      title: typeof obj.title === 'string' ? obj.title.slice(0, 64) : undefined,
      mediaId: typeof obj.mediaId === 'string' ? obj.mediaId : undefined,
      url: typeof obj.url === 'string' ? obj.url.slice(0, 500) : undefined,
      caption: typeof obj.caption === 'string' ? obj.caption.slice(0, 220) : undefined,
      muted: Boolean(obj.muted),
    };
  }
  if (obj.type === 'media_image') {
    const pan =
      obj.pan === 'zoom_in' || obj.pan === 'zoom_out' || obj.pan === 'pan_right' ? obj.pan : 'none';
    return {
      id,
      type: 'media_image',
      title: typeof obj.title === 'string' ? obj.title.slice(0, 64) : undefined,
      mediaId: typeof obj.mediaId === 'string' ? obj.mediaId : undefined,
      url: typeof obj.url === 'string' ? obj.url.slice(0, 500) : undefined,
      audioMediaId: typeof obj.audioMediaId === 'string' ? obj.audioMediaId : undefined,
      durationSec: obj.durationSec !== undefined ? Math.max(0.5, Math.min(30, Number(obj.durationSec) || 3.5)) : 3.5,
      caption: typeof obj.caption === 'string' ? obj.caption.slice(0, 220) : undefined,
      pan,
    };
  }
  return null;
}

export function parseWorldJson(raw: string): { ok: true; world: WorldData } | { ok: false; error: string } {
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return { ok: false, error: 'World JSON must be an object.' };
    if (typeof obj.name !== 'string' || !obj.name.trim()) return { ok: false, error: 'Missing world name.' };
    if (!Array.isArray(obj.rooms) || obj.rooms.length === 0) {
      return { ok: false, error: 'World JSON must include at least one room.' };
    }

    const rooms: WorldRoom[] = [];
    for (let i = 0; i < obj.rooms.length; i++) {
      const r = obj.rooms[i];
      if (!r || typeof r !== 'object' || !r.level) {
        return { ok: false, error: `Room ${i + 1} is invalid.` };
      }
      const checked = parseLevelJson(JSON.stringify(r.level));
      if (!checked.ok) {
        return { ok: false, error: `Room ${i + 1}: ${checked.error}` };
      }
      const rawId = typeof r.level.id === 'string' && r.level.id ? r.level.id : checked.level.id;
      checked.level.id = rawId;
      // Support both new continuous (worldCol, worldRow) and legacy (mapX, mapY)
      const worldCol =
        typeof r.worldCol === 'number'
          ? Math.round(r.worldCol)
          : Math.round(Number(r.mapX) || 0) * checked.level.cols;
      const worldRow =
        typeof r.worldRow === 'number'
          ? Math.round(r.worldRow)
          : Math.round(Number(r.mapY) || 0) * checked.level.rows;

      rooms.push({
        level: checked.level,
        worldCol,
        worldRow,
      });
    }

    const startRoomId =
      typeof obj.startRoomId === 'string' && rooms.some((r) => r.level.id === obj.startRoomId)
        ? obj.startRoomId
        : rooms[0].level.id;

    const sa = obj.startAbilities && typeof obj.startAbilities === 'object' ? obj.startAbilities : {};
    const startAbilities: LevelAbilities = {
      gravityFlip: sa.gravityFlip !== false,
      dash: Boolean(sa.dash),
      freeze: Boolean(sa.freeze),
      slowTime: Boolean(sa.slowTime),
      magnet: Boolean(sa.magnet),
      doubleJump: Boolean(sa.doubleJump),
      hacking: Boolean(sa.hacking),
    };

    const cutscenes: CutsceneSequence[] = Array.isArray(obj.cutscenes)
      ? obj.cutscenes
          .filter((c: unknown): c is Record<string, unknown> => Boolean(c && typeof c === 'object' && typeof (c as Record<string, unknown>).id === 'string'))
          .map((c: Record<string, unknown>, ci: number) => ({
            id: c.id as string,
            title: typeof c.title === 'string' && c.title.trim() ? c.title.trim().slice(0, 48) : `Scene ${ci + 1}`,
            steps: Array.isArray(c.steps)
              ? c.steps.map((s, si) => sanitizeStep(s, si)).filter((s): s is CutsceneStep => s !== null)
              : [],
          }))
      : [];

    return {
      ok: true,
      world: {
        id: typeof obj.id === 'string' && obj.id ? obj.id : `world_${Date.now().toString(36)}`,
        name: obj.name.trim().slice(0, 48),
        startRoomId,
        startAbilities,
        rooms,
        cutscenes,
        isBuiltIn: false,
        updatedAt: Date.now(),
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid World JSON syntax.' };
  }
}

/**
 * Compiles ALL interconnected WorldRooms into ONE real-time continuous open-world playfield.
 * Eliminates room-loading freezes, entity pop-in, and visual seam mismatches completely:
 * enemies, wiring, water, lights & tiles ahead of Nova run live in real time across the station.
 */
export function compileWorldToContinuousPlayfield(
  world: WorldData,
  saveState?: MetroidvaniaSaveState | null,
  overrideStartRoomId?: string
): CompiledContinuousWorld {
  const rooms = world.rooms;
  const minCol = Math.min(...rooms.map((r) => r.worldCol));
  const maxCol = Math.max(...rooms.map((r) => r.worldCol + r.level.cols));
  const minRow = Math.min(...rooms.map((r) => r.worldRow));
  const maxRow = Math.max(...rooms.map((r) => r.worldRow + r.level.rows));
  const totalCols = Math.max(12, maxCol - minCol);
  const totalRows = Math.max(10, maxRow - minRow);

  const tiles: number[][] = Array.from({ length: totalRows }, () => Array(totalCols).fill(TileType.SOLID));
  const wires: number[][] = Array.from({ length: totalRows }, () => Array(totalCols).fill(WireType.NONE));
  const rotations: number[][] = Array.from({ length: totalRows }, () => Array(totalCols).fill(0));
  const roomIndexGrid = new Int16Array(totalCols * totalRows);
  roomIndexGrid.fill(-1);

  const regions: ContinuousRoomRegion[] = [];
  const entities: PlacedEntity[] = [];
  const entityOriginRoom: Record<string, string> = {};
  const seenIds = new Set<string>();

  const targetStartRoomId =
    overrideStartRoomId && rooms.some((r) => r.level.id === overrideStartRoomId)
      ? overrideStartRoomId
      : saveState?.currentRoomId && rooms.some((r) => r.level.id === saveState.currentRoomId)
      ? saveState.currentRoomId
      : world.startRoomId;

  let startRegion = rooms[0];
  let spawnCol = 3;
  let spawnRow = 10;

  for (let ri = 0; ri < rooms.length; ri++) {
    const wr = rooms[ri];
    const lvl = wr.level;
    const c0 = wr.worldCol - minCol;
    const r0 = wr.worldRow - minRow;
    const rotSrc = lvl.rotations;
    const delta = saveState?.roomDeltas?.[lvl.id];
    const brokenCrackSet = new Set(delta?.brokenCrackCells ?? []);

    regions.push({
      id: lvl.id,
      name: lvl.name,
      hint: lvl.hint,
      zone: lvl.zone,
      localCol0: c0,
      localRow0: r0,
      cols: lvl.cols,
      rows: lvl.rows,
    });

    if (lvl.id === targetStartRoomId) {
      startRegion = wr;
      const sp = lvl.entities.find((e) => e.kind === 'spawn');
      spawnCol = c0 + (sp ? sp.col : 2);
      spawnRow = r0 + (sp ? sp.row : Math.max(1, lvl.rows - 3));
    }

    for (let lr = 0; lr < lvl.rows; lr++) {
      for (let lc = 0; lc < lvl.cols; lc++) {
        const gr = r0 + lr;
        const gc = c0 + lc;
        const idxLocal = lr * lvl.cols + lc;
        let t = lvl.tiles[lr]?.[lc] ?? TileType.SOLID;
        if (t === TileType.CRACK && brokenCrackSet.has(idxLocal)) {
          t = TileType.AIR;
        }
        const cellOffset = gr * totalCols + gc;
        // Preserve already-carved open passages if two rooms slightly overlap on a border
        if (roomIndexGrid[cellOffset] >= 0 && isBorderTileOpen(tiles[gr][gc]) && t === TileType.SOLID) {
          continue;
        }
        tiles[gr][gc] = t;
        wires[gr][gc] = lvl.wires[lr]?.[lc] ?? WireType.NONE;
        rotations[gr][gc] = rotSrc?.[lr]?.[lc] ?? 0;
        roomIndexGrid[cellOffset] = ri;
      }
    }

    const collectedSet = new Set(delta?.collectedEntityIds ?? []);
    for (const e of lvl.entities) {
      if (e.kind === 'spawn' || e.kind === 'room_door') continue;
      if (e.kind === 'boss' && delta?.defeatedBoss) continue;
      if (collectedSet.has(e.id)) continue;

      let eid = e.id;
      if (seenIds.has(eid)) {
        eid = `${lvl.id}__${e.id}`;
      }
      seenIds.add(eid);
      entityOriginRoom[eid] = lvl.id;
      entities.push({
        ...e,
        id: eid,
        col: c0 + e.col,
        row: r0 + e.row,
      });
    }
  }

  entities.unshift({
    id: 'continuous_world_spawn',
    kind: 'spawn',
    col: spawnCol,
    row: spawnRow,
  });

  // Restore exact saved Save-Station pixel position when resuming an existing run cleanly
  let saveSpawnPx: { x: number; y: number } | undefined;
  if (saveState && !overrideStartRoomId) {
    const sr = rooms.find((r) => r.level.id === saveState.saveRoomId);
    if (sr && Number.isFinite(saveState.saveSpawnX) && Number.isFinite(saveState.saveSpawnY)) {
      saveSpawnPx = {
        x: (sr.worldCol - minCol) * TILE_SIZE + saveState.saveSpawnX,
        y: (sr.worldRow - minRow) * TILE_SIZE + saveState.saveSpawnY,
      };
    }
  }

  const abilities = saveState ? cloneAbilities(saveState.unlockedAbilities) : cloneAbilities(world.startAbilities);
  const level: LevelData = {
    id: `continuous_${world.id}`,
    name: startRegion.level.name,
    zone: startRegion.level.zone,
    cols: totalCols,
    rows: totalRows,
    abilities,
    hint: startRegion.level.hint,
    tiles,
    wires,
    rotations,
    entities,
    isBuiltIn: world.isBuiltIn,
    updatedAt: world.updatedAt,
  };

  return {
    level,
    minCol,
    minRow,
    regions,
    roomIndexGrid,
    entityOriginRoom,
    startRegionId: startRegion.level.id,
    playedCutscenes: saveState ? [...saveState.playedCutscenes] : [],
    saveSpawnPx,
  };
}

export interface OptimalPathStep {
  order: number;
  roomId: string;
  roomName: string;
  zone: ZoneId;
  action: 'start' | 'traverse' | 'pickup' | 'key' | 'boss' | 'exit';
  abilityKey?: AbilityKey;
  globalCol: number;
  globalRow: number;
}

export interface WorldOptimalPathResult {
  reachable: boolean;
  reason?: string;
  totalSteps: number;
  totalTiles: number;
  roomsVisited: string[];
  requiredAbilities: AbilityKey[];
  steps: OptimalPathStep[];
  waypoints: Array<{ globalCol: number; globalRow: number; roomId: string }>;
}

const ABIL_BITS: Record<AbilityKey, number> = {
  dash: 1 << 0,
  doubleJump: 1 << 1,
  freeze: 1 << 2,
  magnet: 1 << 3,
  gravityFlip: 1 << 4,
  slowTime: 1 << 5,
  hacking: 1 << 6,
};

const ABIL_LIST: AbilityKey[] = ['dash', 'doubleJump', 'freeze', 'magnet', 'gravityFlip', 'slowTime', 'hacking'];

function encodeAbilityBits(a: LevelAbilities): number {
  let mask = 0;
  for (const k of ABIL_LIST) {
    if (a[k]) mask |= ABIL_BITS[k];
  }
  return mask;
}

function decodeAbilityBits(mask: number): AbilityKey[] {
  return ABIL_LIST.filter((k) => (mask & ABIL_BITS[k]) !== 0);
}

interface SolverNode {
  id: number;
  roomIdx: number;
  localCol: number;
  localRow: number;
  globalCol: number;
  globalRow: number;
  kind: 'start' | 'door' | 'pickup' | 'key' | 'boss' | 'exit';
  abilityKey?: AbilityKey;
  seamPeerNodeId?: number;
}

/**
 * Computes the shortest valid ability-gated route from `startRoomId` (`spawn`) to `exit` (or `boss`)
 * across any continuous world, respecting jump heights, Double Jump, Phase Dash cracks/gaps,
 * Cryo Freeze water crossings, Magnet Beam crate/plate puzzles, Gravity Flip ceilings,
 * Portals, Switches, Keys, and Neural Hack chambers.
 */
export function computeWorldOptimalPath(world: WorldData): WorldOptimalPathResult {
  if (world.rooms.length === 0) {
    return {
      reachable: false,
      reason: 'Aucune zone dans ce monde.',
      totalSteps: 0,
      totalTiles: 0,
      roomsVisited: [],
      requiredAbilities: [],
      steps: [],
      waypoints: [],
    };
  }

  const startRoomIdx = Math.max(
    0,
    world.rooms.findIndex((r) => r.level.id === world.startRoomId)
  );
  const startRoom = world.rooms[startRoomIdx];
  const sp = startRoom.level.entities.find((e) => e.kind === 'spawn');
  const startLocalC = sp ? sp.col : 2;
  const startLocalR = sp ? sp.row : Math.max(1, startRoom.level.rows - 3);

  const nodes: SolverNode[] = [];
  const roomNodeIds: number[][] = world.rooms.map(() => []);
  const roomIdxById = new Map<string, number>();
  world.rooms.forEach((r, idx) => roomIdxById.set(r.level.id, idx));

  const addNode = (n: Omit<SolverNode, 'id'>): number => {
    const id = nodes.length;
    nodes.push({ ...n, id });
    roomNodeIds[n.roomIdx].push(id);
    return id;
  };

  const startNodeId = addNode({
    roomIdx: startRoomIdx,
    localCol: startLocalC,
    localRow: startLocalR,
    globalCol: startRoom.worldCol + startLocalC,
    globalRow: startRoom.worldRow + startLocalR,
    kind: 'start',
  });

  // Add entity milestone nodes (ability pickups, keys, boss, exit)
  let exitNodeId = -1;
  let bossNodeId = -1;
  for (let ri = 0; ri < world.rooms.length; ri++) {
    const wr = world.rooms[ri];
    for (const e of wr.level.entities) {
      if (e.kind === 'ability_pickup' && e.abilityKey) {
        addNode({
          roomIdx: ri,
          localCol: e.col,
          localRow: e.row,
          globalCol: wr.worldCol + e.col,
          globalRow: wr.worldRow + e.row,
          kind: 'pickup',
          abilityKey: e.abilityKey,
        });
      } else if (e.kind === 'key') {
        addNode({
          roomIdx: ri,
          localCol: e.col,
          localRow: e.row,
          globalCol: wr.worldCol + e.col,
          globalRow: wr.worldRow + e.row,
          kind: 'key',
        });
      } else if (e.kind === 'boss') {
        bossNodeId = addNode({
          roomIdx: ri,
          localCol: e.col,
          localRow: e.row,
          globalCol: wr.worldCol + e.col,
          globalRow: wr.worldRow + e.row,
          kind: 'boss',
        });
      } else if (e.kind === 'exit') {
        exitNodeId = addNode({
          roomIdx: ri,
          localCol: e.col,
          localRow: e.row,
          globalCol: wr.worldCol + e.col,
          globalRow: wr.worldRow + e.row,
          kind: 'exit',
        });
      }
    }
  }

  const goalNodeId = exitNodeId >= 0 ? exitNodeId : bossNodeId;
  if (goalNodeId < 0) {
    return {
      reachable: false,
      reason: 'Aucun portail Exit ou Boss trouvé dans ce monde.',
      totalSteps: 0,
      totalTiles: 0,
      roomsVisited: [],
      requiredAbilities: [],
      steps: [],
      waypoints: [],
    };
  }

  // Add doorway nodes for EVERY contiguous open run along touching borders (handles multi-shaft rooms like R7<->R8!)
  for (let i = 0; i < world.rooms.length; i++) {
    const a = world.rooms[i];
    for (let j = i + 1; j < world.rooms.length; j++) {
      const b = world.rooms[j];
      // Horizontal seam (A left of B or B left of A)
      if (a.worldCol + a.level.cols === b.worldCol || b.worldCol + b.level.cols === a.worldCol) {
        const riL = a.worldCol + a.level.cols === b.worldCol ? i : j;
        const riR = riL === i ? j : i;
        const leftR = world.rooms[riL];
        const rightR = world.rooms[riR];
        const gRowStart = Math.max(leftR.worldRow + 1, rightR.worldRow + 1);
        const gRowEnd = Math.min(leftR.worldRow + leftR.level.rows - 2, rightR.worldRow + rightR.level.rows - 2);
        let runStart = -1;
        for (let gr = gRowStart; gr <= gRowEnd + 1; gr++) {
          const open =
            gr <= gRowEnd &&
            isBorderTileOpen(leftR.level.tiles[gr - leftR.worldRow][leftR.level.cols - 1]) &&
            isBorderTileOpen(rightR.level.tiles[gr - rightR.worldRow][0]);
          if (open && runStart === -1) runStart = gr;
          else if (!open && runStart !== -1) {
            const midR = Math.round((runStart + gr - 1) * 0.5);
            const idL = addNode({
              roomIdx: riL,
              localCol: leftR.level.cols - 1,
              localRow: midR - leftR.worldRow,
              globalCol: leftR.worldCol + leftR.level.cols - 0.5,
              globalRow: midR,
              kind: 'door',
            });
            const idR = addNode({
              roomIdx: riR,
              localCol: 0,
              localRow: midR - rightR.worldRow,
              globalCol: rightR.worldCol + 0.5,
              globalRow: midR,
              kind: 'door',
            });
            nodes[idL].seamPeerNodeId = idR;
            nodes[idR].seamPeerNodeId = idL;
            runStart = -1;
          }
        }
      }

      // Vertical seam (A above B or B above A)
      if (a.worldRow + a.level.rows === b.worldRow || b.worldRow + b.level.rows === a.worldRow) {
        const riT = a.worldRow + a.level.rows === b.worldRow ? i : j;
        const riB = riT === i ? j : i;
        const topR = world.rooms[riT];
        const botR = world.rooms[riB];
        const gColStart = Math.max(topR.worldCol + 1, botR.worldCol + 1);
        const gColEnd = Math.min(topR.worldCol + topR.level.cols - 2, botR.worldCol + botR.level.cols - 2);
        let runStart = -1;
        for (let gc = gColStart; gc <= gColEnd + 1; gc++) {
          const open =
            gc <= gColEnd &&
            isBorderTileOpen(topR.level.tiles[topR.level.rows - 1][gc - topR.worldCol]) &&
            isBorderTileOpen(botR.level.tiles[0][gc - botR.worldCol]);
          if (open && runStart === -1) runStart = gc;
          else if (!open && runStart !== -1) {
            const midC = Math.round((runStart + gc - 1) * 0.5);
            const idT = addNode({
              roomIdx: riT,
              localCol: midC - topR.worldCol,
              localRow: topR.level.rows - 1,
              globalCol: midC,
              globalRow: topR.worldRow + topR.level.rows - 0.5,
              kind: 'door',
            });
            const idB = addNode({
              roomIdx: riB,
              localCol: midC - botR.worldCol,
              localRow: 0,
              globalCol: midC,
              globalRow: botR.worldRow + 0.5,
              kind: 'door',
            });
            nodes[idT].seamPeerNodeId = idB;
            nodes[idB].seamPeerNodeId = idT;
            runStart = -1;
          }
        }
      }
    }
  }

  // Room-door portal links (optional warp doors between disconnected wings)
  for (let ri = 0; ri < world.rooms.length; ri++) {
    const wr = world.rooms[ri];
    for (const e of wr.level.entities) {
      if (e.kind !== 'room_door' || !e.targetRoomId) continue;
      const targetRi = roomIdxById.get(e.targetRoomId);
      if (targetRi === undefined) continue;
      const targetWr = world.rooms[targetRi];
      const targetSpawn = targetWr.level.entities.find((te) => te.kind === 'spawn');
      const tc = targetSpawn ? targetSpawn.col : Math.floor(targetWr.level.cols * 0.5);
      const tr = targetSpawn ? targetSpawn.row : Math.max(1, targetWr.level.rows - 3);
      const idA = addNode({
        roomIdx: ri,
        localCol: e.col,
        localRow: e.row,
        globalCol: wr.worldCol + e.col,
        globalRow: wr.worldRow + e.row,
        kind: 'door',
      });
      const idB = addNode({
        roomIdx: targetRi,
        localCol: tc,
        localRow: tr,
        globalCol: targetWr.worldCol + tc,
        globalRow: targetWr.worldRow + tr,
        kind: 'door',
      });
      nodes[idA].seamPeerNodeId = idB;
    }
  }

  interface RoomReachEdge {
    toNodeId: number;
    cost: number;
    trail: Array<{ c: number; r: number }>;
    openedGate: boolean;
  }

  const roomEdgeCache = new Map<string, RoomReachEdge[]>();

  // Fast physics-aware intra-room reachability flood with fixpoint unlocking for switches/plates/hacking
  const solveFromNodeInRoom = (
    fromNodeId: number,
    abilMask: number,
    hasKey: boolean,
    bossDefeated: boolean,
    initialGateOpen: boolean
  ): RoomReachEdge[] => {
    const fn = nodes[fromNodeId];
    const cacheKey = `${fromNodeId}:${abilMask}:${hasKey ? 1 : 0}:${bossDefeated ? 1 : 0}:${initialGateOpen ? 1 : 0}`;
    const cached = roomEdgeCache.get(cacheKey);
    if (cached) return cached;

    const wr = world.rooms[fn.roomIdx];
    const lvl = wr.level;
    const cols = lvl.cols;
    const rows = lvl.rows;
    const hasDash = (abilMask & ABIL_BITS.dash) !== 0;
    const hasDJ = (abilMask & ABIL_BITS.doubleJump) !== 0;
    const hasFreeze = (abilMask & ABIL_BITS.freeze) !== 0;
    const hasMagnet = (abilMask & ABIL_BITS.magnet) !== 0;
    const hasGrav = (abilMask & ABIL_BITS.gravityFlip) !== 0;
    const hasHack = (abilMask & ABIL_BITS.hacking) !== 0;

    const hasDroneOrShooter = lvl.entities.some((e) => e.kind === 'drone' || e.kind === 'shooter');
    const hasManta = lvl.entities.some((e) => e.kind === 'manta');
    const canBreakCrack = hasDash || (hasHack && (hasDroneOrShooter || hasManta));
    const hasBoss = lvl.entities.some((e) => e.kind === 'boss');
    const hasPlate = lvl.entities.some((e) => e.kind === 'plate');
    const hasCrate = lvl.entities.some((e) => e.kind === 'crate' || e.kind === 'float_crate');
    const hasPlasma = lvl.tiles.some((row) => row.some((t) => t === TileType.PLASMA));
    const hasFloatCrate = lvl.entities.some((e) => e.kind === 'float_crate');

    // Collect portal positions, gate/bridge targets & switch/tube coordinates in room
    const portalACells: Array<{ c: number; r: number }> = [];
    const portalBCells: Array<{ c: number; r: number }> = [];
    const switchTrigCells: Array<{ c: number; r: number }> = [];
    const wireSwitchCells: Array<{ c: number; r: number }> = [];
    const wireTubeCells: Array<{ c: number; r: number }> = [];
    const wireCapCells: Array<{ c: number; r: number }> = [];
    const wireTargetCells: Array<{ c: number; r: number }> = [];
    const wireSourceCells: Array<{ col: number; row: number }> = [];
    const capacitorCharges = new Map<number, number>();
    const movingPlatCells: Array<{ c: number; r: number; kind: 'h' | 'v' | 'arc'; rad?: number }> = [];
    const roomParasites: Array<{ col: number; row: number }> = [];
    const plateEntities: PlacedEntity[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const t = lvl.tiles[r][c];
        if (t === TileType.PORTAL_A) portalACells.push({ c, r });
        else if (t === TileType.PORTAL_B) portalBCells.push({ c, r });
        else if (t === TileType.SWITCH_TRIG) switchTrigCells.push({ c, r });
        else if (t === TileType.E_GATE || t === TileType.BRIDGE) wireTargetCells.push({ c, r });
        const wt = lvl.wires[r]?.[c] ?? WireType.NONE;
        if (wt === WireType.SOURCE) wireSourceCells.push({ col: c, row: r });
        else if (wt === WireType.SWITCH) wireSwitchCells.push({ c, r });
        else if (wt === WireType.CAPACITOR) {
          capacitorCharges.set(r * cols + c, 1);
          wireCapCells.push({ c, r });
        } else if (wt === WireType.TUBE_STRAIGHT || wt === WireType.TUBE_ELBOW || wt === WireType.TUBE_TEE) {
          wireTubeCells.push({ c, r });
        }
      }
    }
    const zipTrackCells: Array<{ c: number; r: number; dx: number; dy: number; dist: number }> = [];
    const boostNodeCells: Array<{ c: number; r: number }> = [];
    for (const e of lvl.entities) {
      if (e.kind === 'plat_h') movingPlatCells.push({ c: e.col, r: e.row, kind: 'h' });
      else if (e.kind === 'plat_v') movingPlatCells.push({ c: e.col, r: e.row, kind: 'v' });
      else if (e.kind === 'plat_arc') movingPlatCells.push({ c: e.col, r: e.row, kind: 'arc', rad: Math.ceil(e.arcRadius ?? 2.2) + 1 });
      else if (e.kind === 'zip_track') {
        const rot = (e.rotation ?? 0) & 3;
        const dist = Math.max(1, Math.round(e.moveDist ?? 5));
        const dx = rot === 0 ? 1 : rot === 2 ? -1 : 0;
        const dy = rot === 1 ? 1 : rot === 3 ? -1 : 0;
        zipTrackCells.push({ c: e.col, r: e.row, dx, dy, dist });
      } else if (e.kind === 'dash_crystal' || e.kind === 'grapple_node') {
        boostNodeCells.push({ c: e.col, r: e.row });
      } else if (e.kind === 'parasite') roomParasites.push({ col: e.col, row: e.row });
      else if (e.kind === 'plate') plateEntities.push(e);
    }

    let switchAOpen = false;
    let switchBOpen = false;
    let gateOpen = initialGateOpen;
    const total = cols * rows;
    const dist = new Int32Array(total);
    const parent = new Int32Array(total);

    const isSolidBlock = (t: number, sAOpen: boolean, sBOpen: boolean, gOpen: boolean): boolean => {
      if (
        t === TileType.SOLID ||
        t === TileType.ICE ||
        t === TileType.STICKY ||
        t === TileType.BOUNCE ||
        t === TileType.CONVEY_L ||
        t === TileType.CONVEY_R ||
        t === TileType.FALL ||
        t === TileType.GLASS ||
        t === TileType.ELECTRO_WALL ||
        t === TileType.CRYO_PISTON
      ) {
        return true;
      }
      if (t === TileType.LASER_GATE) return !hasFreeze;
      if (t === TileType.DREAM) return !hasDash;
      if (t === TileType.CRACK) return !canBreakCrack;
      if (t === TileType.KEY_DOOR) return !hasKey;
      if (t === TileType.E_GATE) return !gOpen;
      if (t === TileType.SWITCH_A) return !sAOpen;
      if (t === TileType.SWITCH_B) return !sBOpen;
      return false;
    };

    const isPassable = (c: number, r: number, sAOpen: boolean, sBOpen: boolean, gOpen: boolean): boolean => {
      if (c < 0 || c >= cols || r < 0 || r >= rows) return false;
      const t = lvl.tiles[r][c];
      if (t === TileType.SPIKE || t === TileType.PLASMA) return false;
      return !isSolidBlock(t, sAOpen, sBOpen, gOpen);
    };

    const cryoPistonFloorSet = new Set<number>();
    if (hasFreeze) {
      const pDirs: ReadonlyArray<[number, number]> = [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ];
      for (let pr = 0; pr < rows; pr++) {
        for (let pc = 0; pc < cols; pc++) {
          if (lvl.tiles[pr][pc] !== TileType.CRYO_PISTON) continue;
          const [dx, dy] = pDirs[(lvl.rotations?.[pr]?.[pc] ?? 0) & 3];
          for (let s = 1; s <= 3; s++) {
            const nc = pc + dx * s;
            const nr = pr + dy * s;
            if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) break;
            const nt = lvl.tiles[nr][nc];
            if (nt === TileType.SOLID || nt === TileType.ICE || nt === TileType.CRYO_PISTON) break;
            cryoPistonFloorSet.add(nr * cols + nc);
          }
        }
      }
    }

    const isStandableFloor = (c: number, r: number, sAOpen: boolean, sBOpen: boolean, gOpen: boolean): boolean => {
      if (c < 0 || c >= cols || r < 0 || r >= rows) return false;
      const t = lvl.tiles[r][c];
      if (
        t === TileType.SOLID ||
        t === TileType.THIN_SOLID ||
        t === TileType.ICE ||
        t === TileType.STICKY ||
        t === TileType.CONVEY_L ||
        t === TileType.CONVEY_R ||
        t === TileType.FALL ||
        t === TileType.GLASS ||
        t === TileType.ELECTRO_WALL ||
        t === TileType.CRYO_PISTON ||
        t === TileType.DREAM ||
        t === TileType.BEAT_A ||
        t === TileType.BEAT_B ||
        t === TileType.ONEWAY ||
        t === TileType.BRIDGE_DECK ||
        t === TileType.BOUNCE
      ) {
        return true;
      }
      if (cryoPistonFloorSet.has(r * cols + c)) return true;
      if (t === TileType.WATER || t === TileType.LASER_GATE) return hasFreeze;
      if (t === TileType.BRIDGE) return gOpen;
      if (t === TileType.CRACK && !canBreakCrack) return true;
      if (t === TileType.KEY_DOOR && !hasKey) return true;
      if (t === TileType.E_GATE && !gOpen) return true;
      if (t === TileType.SWITCH_A && (!sAOpen || switchTrigCells.length > 0)) return true;
      if (t === TileType.SWITCH_B && (!sBOpen || (switchTrigCells.length > 0 && sAOpen))) return true;
      return false;
    };

    const isMidAirRelay = (t: TileType): boolean =>
      t === TileType.KINETIC_MEM ||
      (hasDash && t === TileType.TESLA_NODE) ||
      t === TileType.BUMPER ||
      t === TileType.DREAM ||
      t === TileType.WIND ||
      t === TileType.ANTIGRAV ||
      (hasFreeze && t === TileType.LASER_GATE);

    const hasSafeLandingBelow = (tc: number, startR: number, sAOpen: boolean, sBOpen: boolean, gOpen: boolean): boolean => {
      if (isMidAirRelay(lvl.tiles[startR][tc])) return true;
      for (let nr = startR + 1; nr < rows; nr++) {
        if (isMidAirRelay(lvl.tiles[nr][tc])) return true;
        if (isStandableFloor(tc, nr, sAOpen, sBOpen, gOpen)) return true;
        if (!isPassable(tc, nr, sAOpen, sBOpen, gOpen)) return false;
        if (nr === rows - 1) return true; // Safe drop into an open bottom room seam
      }
      return false;
    };

    const runFlood = (sAOpen: boolean, sBOpen: boolean, gOpen: boolean) => {
      dist.fill(-1);
      parent.fill(-1);
      const queue: number[] = [];

      // Seed starting cell (or closest passable cell around border/entity node)
      const seedC = Math.max(0, Math.min(cols - 1, fn.localCol));
      const seedR = Math.max(0, Math.min(rows - 1, fn.localRow));
      if (isPassable(seedC, seedR, sAOpen, sBOpen, gOpen)) {
        const sIdx = seedR * cols + seedC;
        dist[sIdx] = 0;
        queue.push(sIdx);
      }

      let head = 0;
      const pushCell = (nc: number, nr: number, nextCost: number, fromIdx: number) => {
        if (!isPassable(nc, nr, sAOpen, sBOpen, gOpen)) return;
        const ni = nr * cols + nc;
        if (dist[ni] === -1 || nextCost < dist[ni]) {
          dist[ni] = nextCost;
          parent[ni] = fromIdx;
          queue.push(ni);
        }
      };

      while (head < queue.length) {
        const idx = queue[head++];
        const d = dist[idx];
        const c = idx % cols;
        const r = (idx / cols) | 0;
        const tHere = lvl.tiles[r][c];

        // 1. Always allow falling downward through passable cells (drops, shafts)
        if (isPassable(c, r + 1, sAOpen, sBOpen, gOpen)) {
          pushCell(c, r + 1, d + 1, idx);
        }

        // 2. Determine if supported (on floor, inside ANTIGRAV, bottom-seam climb momentum, on moving plat, or on ceiling via Gravity Flip)
        const onFloor =
          (r + 1 < rows && isStandableFloor(c, r + 1, sAOpen, sBOpen, gOpen)) ||
          (r === rows - 1 && fn.kind === 'door' && fn.localRow === rows - 1);
        const onCeil =
          hasGrav && r - 1 >= 0 && isStandableFloor(c, r - 1, sAOpen, sBOpen, gOpen) && lvl.tiles[r - 1][c] !== TileType.SPIKE;
        const inAntiG = tHere === TileType.ANTIGRAV;
        const nearHPlat = movingPlatCells.some(
          (p) =>
            (p.kind === 'h' && Math.abs(p.c - c) <= 3 && Math.abs(p.r - r) <= 1) ||
            (p.kind === 'arc' && Math.abs(p.c - c) <= (p.rad ?? 4) && Math.abs(p.r - r) <= (p.rad ?? 4))
        );
        const nearVPlat = movingPlatCells.some(
          (p) =>
            (p.kind === 'v' && Math.abs(p.c - c) <= 2 && Math.abs(p.r - r) <= 3) ||
            (p.kind === 'arc' && Math.abs(p.c - c) <= (p.rad ?? 4) && Math.abs(p.r - r) <= (p.rad ?? 4))
        );

        // Moving horizontal/vertical platforms grant clean ferry reach across nearby obstacles
        if (nearHPlat) {
          for (const dir of [-1, 1]) {
            for (let s = 1; s <= 5; s++) {
              const nc = c + dir * s;
              if (!isPassable(nc, r, sAOpen, sBOpen, gOpen)) break;
              pushCell(nc, r, d + s, idx);
            }
          }
        }
        if (nearVPlat) {
          for (const dir of [-1, 1]) {
            for (let s = 1; s <= 5; s++) {
              const nr = r + dir * s;
              if (!isPassable(c, nr, sAOpen, sBOpen, gOpen)) break;
              pushCell(c, nr, d + s, idx);
            }
          }
        }

        // Portal warps
        if (tHere === TileType.PORTAL_A && portalACells.length > 1) {
          for (const p of portalACells) {
            if (p.c !== c || p.r !== r) pushCell(p.c, p.r, d + 2, idx);
          }
        }
        if (tHere === TileType.PORTAL_B && portalBCells.length > 1) {
          for (const p of portalBCells) {
            if (p.c !== c || p.r !== r) pushCell(p.c, p.r, d + 2, idx);
          }
        }

        // Anti-gravity chamber allows free 4-way movement + stepping up onto rim ledges
        if (inAntiG) {
          pushCell(c - 1, r, d + 1, idx);
          pushCell(c + 1, r, d + 1, idx);
          pushCell(c, r - 1, d + 1, idx);
          pushCell(c - 1, r - 1, d + 2, idx);
          pushCell(c + 1, r - 1, d + 2, idx);
        }

        // Full column flip when Gravity Flip [F] is unlocked
        if (hasGrav && (onFloor || onCeil || inAntiG)) {
          for (let nr = r - 1; nr >= 0; nr--) {
            if (!isPassable(c, nr, sAOpen, sBOpen, gOpen)) break;
            pushCell(c, nr, d + Math.max(1, ((r - nr) / 2) | 0), idx);
          }
          for (let nr = r + 1; nr < rows; nr++) {
            if (!isPassable(c, nr, sAOpen, sBOpen, gOpen)) break;
            pushCell(c, nr, d + Math.max(1, ((nr - r) / 2) | 0), idx);
          }
        }

        // Wind Turbine updraft, Turbo Bumper launch, Dream Block boost, Zip-Track ride & Dash Crystal/Grapple mid-air support
        const inWindUpdraft =
          (tHere === TileType.WIND && ((lvl.rotations?.[r]?.[c] ?? 0) & 3) === 0) ||
          (r + 1 < rows && lvl.tiles[r + 1][c] === TileType.WIND && ((lvl.rotations?.[r + 1]?.[c] ?? 0) & 3) === 0) ||
          (r + 2 < rows && lvl.tiles[r + 2][c] === TileType.WIND && ((lvl.rotations?.[r + 2]?.[c] ?? 0) & 3) === 0) ||
          (r + 3 < rows && lvl.tiles[r + 3][c] === TileType.WIND && ((lvl.rotations?.[r + 3]?.[c] ?? 0) & 3) === 0);
        if (inWindUpdraft && r - 1 >= 0 && isPassable(c, r - 1, sAOpen, sBOpen, gOpen)) {
          pushCell(c, r - 1, d + 1, idx);
        }
        if (tHere === TileType.BUMPER || tHere === TileType.DREAM || tHere === TileType.KINETIC_MEM) {
          for (const [dc, dr] of [
            [1, -1],
            [-1, -1],
            [1, 0],
            [-1, 0],
            [0, -1],
            [2, -2],
            [-2, -2],
            [2, 0],
            [-2, 0],
          ]) {
            pushCell(c + dc, r + dr, d + 2, idx);
          }
        }
        // Conducteur Tesla: Dash into TESLA_NODE surfs across all connected wires & Tesla nodes!
        if (hasDash && tHere === TileType.TESLA_NODE) {
          const tVisited = new Set<number>([idx]);
          const tQueue: number[] = [idx];
          for (let ti = 0; ti < tQueue.length; ti++) {
            const cur = tQueue[ti];
            const tc = cur % cols;
            const tr = (cur / cols) | 0;
            for (const [dc, dr] of [
              [1, 0],
              [-1, 0],
              [0, -1],
              [0, 1],
            ]) {
              const nc = tc + dc;
              const nr = tr + dr;
              if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
              const ni = nr * cols + nc;
              if (tVisited.has(ni)) continue;
              const isCond = lvl.tiles[nr][nc] === TileType.TESLA_NODE || (lvl.wires?.[nr]?.[nc] ?? WireType.NONE) !== WireType.NONE;
              if (isCond) {
                tVisited.add(ni);
                tQueue.push(ni);
                pushCell(nc, nr, d + 1, idx);
                // Launch exit cells past terminal wire end
                pushCell(nc + dc, nr + dr, d + 2, idx);
                pushCell(nc + dc, nr - 1, d + 2, idx);
              }
            }
          }
        }
        // Cryo Laser Grind: when Cryo Freeze is unlocked, grinding along frozen LASER_GATE beams propels Nova!
        if (hasFreeze && tHere === TileType.LASER_GATE) {
          pushCell(c - 1, r, d + 1, idx);
          pushCell(c + 1, r, d + 1, idx);
          pushCell(c, r - 1, d + 1, idx);
        }
        for (const zt of zipTrackCells) {
          if (Math.abs(zt.c - c) <= 1 && Math.abs(zt.r - r) <= 1) {
            for (let s = 1; s <= zt.dist + 2; s++) {
              const nc = zt.c + zt.dx * s;
              const nr = zt.r + zt.dy * s;
              if (!isPassable(nc, nr, sAOpen, sBOpen, gOpen)) break;
              pushCell(nc, nr, d + s, idx);
            }
          }
        }
        const nearBoostNode = boostNodeCells.some((b) => Math.abs(b.c - c) <= 2 && Math.abs(b.r - r) <= 2);

        if (
          !onFloor &&
          !onCeil &&
          !nearHPlat &&
          !nearVPlat &&
          !inWindUpdraft &&
          !nearBoostNode &&
          tHere !== TileType.BUMPER &&
          tHere !== TileType.KINETIC_MEM &&
          tHere !== TileType.TESLA_NODE &&
          !(hasFreeze && tHere === TileType.LASER_GATE)
        ) {
          continue;
        }

        // Horizontal walking along floor/ceiling
        pushCell(c - 1, r, d + 1, idx);
        pushCell(c + 1, r, d + 1, idx);

        // Air drops diagonally 1 cell (stepping off a ledge safely!)
        if (isPassable(c - 1, r, sAOpen, sBOpen, gOpen) && isPassable(c - 1, r + 1, sAOpen, sBOpen, gOpen)) {
          pushCell(c - 1, r + 1, d + 2, idx);
        }
        if (isPassable(c + 1, r, sAOpen, sBOpen, gOpen) && isPassable(c + 1, r + 1, sAOpen, sBOpen, gOpen)) {
          pushCell(c + 1, r + 1, d + 2, idx);
        }

        // Vertical jump / Bounce Pad / Bumper / Cryo Piston / Kinetic Memory / Boost Node climb
        const standingBounce = r + 1 < rows && lvl.tiles[r + 1][c] === TileType.BOUNCE;
        const standingCryoPiston = hasFreeze && r + 1 < rows && (lvl.tiles[r + 1][c] === TileType.CRYO_PISTON || cryoPistonFloorSet.has((r + 1) * cols + c));
        const maxJump =
          standingBounce || standingCryoPiston || tHere === TileType.BUMPER || tHere === TileType.KINETIC_MEM
            ? 5
            : hasDJ || nearBoostNode
            ? 4
            : 2;
        const maxGap = hasDash ? 10 : hasDJ ? 7 : 5;
        if (
          onFloor ||
          nearVPlat ||
          nearHPlat ||
          inWindUpdraft ||
          nearBoostNode ||
          tHere === TileType.BUMPER ||
          tHere === TileType.KINETIC_MEM ||
          tHere === TileType.TESLA_NODE ||
          (hasFreeze && tHere === TileType.LASER_GATE)
        ) {
          for (let h = 0; h <= maxJump; h++) {
            const jr = r - h;
            if (jr < 0 || !isPassable(c, jr, sAOpen, sBOpen, gOpen)) break;
            if (h > 0) pushCell(c, jr, d + h, idx);
            for (const dir of [-1, 1]) {
              for (let dx = 1; dx <= maxGap; dx++) {
                const tc = c + dir * dx;
                if (tc < 0 || tc >= cols) break;
                if (!isPassable(tc, jr, sAOpen, sBOpen, gOpen)) break;
                const supportedOrDrop =
                  dx === 1 ||
                  hasSafeLandingBelow(tc, jr, sAOpen, sBOpen, gOpen) ||
                  tc === 0 ||
                  tc === cols - 1;
                if (supportedOrDrop) {
                  pushCell(tc, jr, d + h + dx, idx);
                }
              }
            }
          }
        } else if (onCeil) {
          const maxCeilDrop = hasDJ ? 4 : 2;
          for (let h = 0; h <= maxCeilDrop; h++) {
            const jr = r + h;
            if (jr >= rows || !isPassable(c, jr, sAOpen, sBOpen, gOpen)) break;
            if (h > 0) pushCell(c, jr, d + h, idx);
            for (const dir of [-1, 1]) {
              for (let dx = 1; dx <= maxGap; dx++) {
                const tc = c + dir * dx;
                if (tc < 0 || tc >= cols || !isPassable(tc, jr, sAOpen, sBOpen, gOpen)) break;
                const ceilSupport =
                  dx === 1 ||
                  isStandableFloor(tc, jr - 1, sAOpen, sBOpen, gOpen) ||
                  isStandableFloor(tc, jr + 1, sAOpen, sBOpen, gOpen) ||
                  tc === 0 ||
                  tc === cols - 1;
                if (ceilSupport) pushCell(tc, jr, d + h + dx, idx);
              }
            }
          }
        }
      }
    };

    // Up to 4 passes to discover sequential Switch triggers (A -> B) / Tubes / Plates / Sealed Hack switches -> E_GATE/BRIDGE unlocks
    for (let pass = 0; pass < 4; pass++) {
      runFlood(switchAOpen, switchBOpen, gateOpen);
      let unlockedNew = false;

      const reachedTrigs =
        switchTrigCells.filter((st) => dist[st.r * cols + st.c] >= 0).length +
        (hasHack && hasManta && switchTrigCells.length > 0 ? 1 : 0);
      if (!switchAOpen && reachedTrigs >= 1) {
        switchAOpen = true;
        unlockedNew = true;
      }
      if (!switchBOpen && reachedTrigs >= 2) {
        switchBOpen = true;
        unlockedNew = true;
      }

      if (!gateOpen) {
        const isCellNearReached = (cell: { c: number; r: number }) => {
          for (const [dc, dr] of [
            [0, 0],
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
          ]) {
            const nc = cell.c + dc;
            const nr = cell.r + dr;
            if (nc >= 0 && nc < cols && nr >= 0 && nr < rows && dist[nr * cols + nc] >= 0) return true;
          }
          return false;
        };

        const hasRegularCrate = lvl.entities.some((e) => e.kind === 'crate');
        const hasWaterInRoom = lvl.tiles.some((row) => row.some((t) => t === TileType.WATER));
        const hasPortalOrTrapdoor =
          portalACells.length >= 2 || portalBCells.length >= 2 || switchTrigCells.length > 0;
        const canTriggerPlates =
          hasMagnet ||
          (!hasPlasma && !hasFloatCrate && hasRegularCrate && (!hasWaterInRoom || hasFreeze)) ||
          (hasRegularCrate && hasPortalOrTrapdoor);
        const activePlates = canTriggerPlates
          ? plateEntities
              .filter(
                (e) =>
                  dist[e.row * cols + e.col] >= 0 ||
                  (hasPortalOrTrapdoor &&
                    lvl.entities.some((cr) => (cr.kind === 'crate' || cr.kind === 'float_crate') && dist[cr.row * cols + cr.col] >= 0))
              )
              .map((e) => ({ col: e.col, row: e.row }))
          : [];
        const sealedHackUnlocked = hasHack && hasDroneOrShooter && wireSwitchCells.length > 0;
        const parasiteSurgeUnlocked = hasHack && roomParasites.length > 0 && wireSourceCells.length === 0;
        const bossGateUnlocked = hasBoss && bossDefeated;

        let circuitPowered = bossGateUnlocked || parasiteSurgeUnlocked;
        if (!circuitPowered && wireTargetCells.length > 0) {
          const activeSwitches = new Set<number>();
          for (const sw of wireSwitchCells) {
            if (sealedHackUnlocked || isCellNearReached(sw)) {
              activeSwitches.add(sw.r * cols + sw.c);
            }
          }
          // Parasites sitting on wire conduits block conduction unless the player has Phase Dash [Shift] to eliminate them
          const aliveParasites = hasDash ? [] : roomParasites;
          const reachableTubes = wireTubeCells.filter((t) => sealedHackUnlocked || isCellNearReached(t));

          const powersTarget = (wiresGrid: number[][], rotGrid: number[][] | undefined): boolean => {
            const res = computeWiringPower({
              cols,
              rows,
              tiles: lvl.tiles,
              wires: wiresGrid,
              rotations: rotGrid,
              activeSwitches,
              activePlates,
              aliveParasites,
              capacitorCharges,
              precomputedSources: wireSourceCells,
            });
            return wireTargetCells.some((tgt) => res.powered[tgt.r * cols + tgt.c] === 1);
          };

          if (powersTarget(lvl.wires, lvl.rotations)) {
            circuitPowered = true;
          } else if (reachableTubes.length > 0 && reachableTubes.length <= 3) {
            const testRots = Array.from({ length: rows }, (_, r) =>
              lvl.rotations?.[r] ? [...lvl.rotations[r]] : new Array<number>(cols).fill(0)
            );
            const tryTubes = (idx: number): boolean => {
              if (idx >= reachableTubes.length) return powersTarget(lvl.wires, testRots);
              const tCell = reachableTubes[idx];
              const maxRot = lvl.wires[tCell.r][tCell.c] === WireType.TUBE_STRAIGHT ? 2 : 4;
              for (let rot = 0; rot < maxRot; rot++) {
                testRots[tCell.r][tCell.c] = rot;
                if (tryTubes(idx + 1)) return true;
              }
              return false;
            };
            circuitPowered = tryTubes(0);
          } else if (reachableTubes.length > 3) {
            const simWires = lvl.wires.map((r) => [...r]);
            for (const tCell of reachableTubes) simWires[tCell.r][tCell.c] = WireType.CONDUIT;
            circuitPowered = powersTarget(simWires, lvl.rotations);
          }

          // Portable Capacitor carry [G]: if player can reach a SOURCE-fed CAPACITOR AND reach any socket adjacent to a target/conduit, circuit can be powered remotely!
          if (!circuitPowered && wireCapCells.length > 0 && wireSourceCells.length > 0 && aliveParasites.length === 0) {
            const canChargeCap =
              wireCapCells.some((cap) => isCellNearReached(cap)) &&
              wireSourceCells.some((src) => isCellNearReached({ c: src.col, r: src.row }));
            if (canChargeCap) {
              const simWires = lvl.wires.map((r) => [...r]);
              const simSources = [...wireSourceCells];
              for (let rr = 0; rr < rows; rr++) {
                for (let cc = 0; cc < cols; cc++) {
                  if (simWires[rr][cc] === WireType.CONDUIT && isCellNearReached({ c: cc, r: rr })) {
                    simSources.push({ col: cc, row: rr });
                  }
                }
              }
              const res = computeWiringPower({
                cols,
                rows,
                tiles: lvl.tiles,
                wires: simWires,
                rotations: lvl.rotations,
                activeSwitches,
                activePlates,
                aliveParasites,
                capacitorCharges,
                precomputedSources: simSources,
              });
              if (wireTargetCells.some((tgt) => res.powered[tgt.r * cols + tgt.c] === 1)) {
                circuitPowered = true;
              }
            }
          }

          // Portable Tube carry [G]: if player (or hacked Drone) can reach a loose TUBE_* and reach a 1-tile gap between conduits/sources, bridge the gap!
          if (!circuitPowered && reachableTubes.length > 0 && aliveParasites.length === 0) {
            const simWires = lvl.wires.map((r) => [...r]);
            for (let rr = 1; rr < rows - 1; rr++) {
              for (let cc = 1; cc < cols - 1; cc++) {
                if (simWires[rr][cc] !== WireType.NONE) continue;
                if (!sealedHackUnlocked && !isCellNearReached({ c: cc, r: rr })) continue;
                const adjWires =
                  (simWires[rr][cc - 1] !== WireType.NONE ? 1 : 0) +
                  (simWires[rr][cc + 1] !== WireType.NONE ? 1 : 0) +
                  (simWires[rr - 1][cc] !== WireType.NONE ? 1 : 0) +
                  (simWires[rr + 1][cc] !== WireType.NONE ? 1 : 0);
                if (adjWires >= 2) simWires[rr][cc] = WireType.CONDUIT;
              }
            }
            for (const tCell of reachableTubes) simWires[tCell.r][tCell.c] = WireType.CONDUIT;
            if (powersTarget(simWires, lvl.rotations)) {
              circuitPowered = true;
            }
          }
        }

        if (circuitPowered) {
          gateOpen = true;
          unlockedNew = true;
        }
      }

      if (!unlockedNew) break;
    }

    const reachedEdges: RoomReachEdge[] = [];
    for (const targetId of roomNodeIds[fn.roomIdx]) {
      if (targetId === fromNodeId) continue;
      const tn = nodes[targetId];
      // Find closest reached cell around target node (handles multi-tile doorways smoothly)
      let bestCellIdx = -1;
      let bestCost = Infinity;
      const cRad = tn.kind === 'door' ? 1 : 1;
      const rRad = tn.kind === 'door' ? 2 : 1;
      for (let dr = -rRad; dr <= rRad; dr++) {
        for (let dc = -cRad; dc <= cRad; dc++) {
          const nc = tn.localCol + dc;
          const nr = tn.localRow + dr;
          if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
          const dVal = dist[nr * cols + nc];
          if (dVal >= 0 && dVal < bestCost) {
            bestCost = dVal;
            bestCellIdx = nr * cols + nc;
          }
        }
      }
      if (bestCellIdx >= 0) {
        const trail: Array<{ c: number; r: number }> = [];
        let cur = bestCellIdx;
        while (cur !== -1 && trail.length < total) {
          trail.push({ c: cur % cols, r: (cur / cols) | 0 });
          cur = parent[cur];
        }
        trail.reverse();
        reachedEdges.push({ toNodeId: targetId, cost: Math.max(1, bestCost), trail, openedGate: gateOpen });
      }
    }

    roomEdgeCache.set(cacheKey, reachedEdges);
    return reachedEdges;
  };

  // Global Progression-State Dijkstra: state = (nodeId, abilMask, keyCollectedMask, bossFlag, inRoomGateOpen)
  interface StateRec {
    cost: number;
    nodeId: number;
    abilMask: number;
    keyCollected: number;
    bossDone: number;
    inRoomGateOpen: number;
    prevKey: string | null;
    trail?: Array<{ c: number; r: number }>;
  }

  const initAbil = encodeAbilityBits(world.startAbilities);
  const startKey = `${startNodeId}:${initAbil}:0:0`;
  const bestCostByState = new Map<string, number>();
  const stateRecords = new Map<string, StateRec>();
  const pq: Array<{ key: string; cost: number }> = [];
  const heapPush = (item: { key: string; cost: number }) => {
    pq.push(item);
    let idx = pq.length - 1;
    while (idx > 0) {
      const parentIdx = (idx - 1) >> 1;
      if (pq[parentIdx].cost <= pq[idx].cost) break;
      const tmp = pq[parentIdx];
      pq[parentIdx] = pq[idx];
      pq[idx] = tmp;
      idx = parentIdx;
    }
  };
  const heapPop = (): { key: string; cost: number } => {
    const top = pq[0];
    const last = pq.pop()!;
    if (pq.length > 0) {
      pq[0] = last;
      let idx = 0;
      const len = pq.length;
      while (true) {
        const left = (idx << 1) + 1;
        const right = left + 1;
        let smallest = idx;
        if (left < len && pq[left].cost < pq[smallest].cost) smallest = left;
        if (right < len && pq[right].cost < pq[smallest].cost) smallest = right;
        if (smallest === idx) break;
        const tmp = pq[idx];
        pq[idx] = pq[smallest];
        pq[smallest] = tmp;
        idx = smallest;
      }
    }
    return top;
  };

  const pushState = (rec: StateRec) => {
    const k = `${rec.nodeId}:${rec.abilMask}:${rec.keyCollected}:${rec.bossDone}:${rec.inRoomGateOpen}`;
    const prev = bestCostByState.get(k);
    if (prev !== undefined && prev <= rec.cost) return;
    bestCostByState.set(k, rec.cost);
    stateRecords.set(k, rec);
    heapPush({ key: k, cost: rec.cost });
  };

  pushState({
    cost: 0,
    nodeId: startNodeId,
    abilMask: initAbil,
    keyCollected: 0,
    bossDone: 0,
    inRoomGateOpen: 0,
    prevKey: null,
  });

  let goalKey: string | null = null;
  let guard = 0;

  while (pq.length > 0 && guard < 250000) {
    const curItem = heapPop();

    const best = bestCostByState.get(curItem.key);
    if (best === undefined || curItem.cost > best) continue;
    guard++;
    const rec = stateRecords.get(curItem.key)!;

    if (rec.nodeId === goalNodeId) {
      goalKey = curItem.key;
      break;
    }

    const curNode = nodes[rec.nodeId];

    // Cross border seam or portal door into adjacent room (free 1-tile seam transition)
    if (curNode.seamPeerNodeId !== undefined) {
      pushState({
        cost: rec.cost + 1,
        nodeId: curNode.seamPeerNodeId,
        abilMask: rec.abilMask,
        keyCollected: rec.keyCollected,
        bossDone: rec.bossDone,
        inRoomGateOpen: 0,
        prevKey: curItem.key,
      });
    }

    // Traverse inside current room to reachable doorways, abilities, keys, boss, or exit
    const edges = solveFromNodeInRoom(
      rec.nodeId,
      rec.abilMask,
      rec.keyCollected > 0,
      rec.bossDone > 0,
      rec.inRoomGateOpen > 0
    );

    for (const ed of edges) {
      const target = nodes[ed.toNodeId];
      let nextAbil = rec.abilMask;
      let nextKeys = rec.keyCollected;
      let nextBoss = rec.bossDone;

      if (target.kind === 'pickup' && target.abilityKey) {
        nextAbil |= ABIL_BITS[target.abilityKey];
      } else if (target.kind === 'key') {
        nextKeys = 1;
      } else if (target.kind === 'boss') {
        nextBoss = 1;
      }

      const nextInRoomGate =
        (target.kind === 'pickup' || target.kind === 'key' || target.kind === 'boss') && ed.openedGate ? 1 : 0;

      pushState({
        cost: rec.cost + ed.cost,
        nodeId: ed.toNodeId,
        abilMask: nextAbil,
        keyCollected: nextKeys,
        bossDone: nextBoss,
        inRoomGateOpen: nextInRoomGate,
        prevKey: curItem.key,
        trail: ed.trail,
      });
    }
  }

  if (!goalKey) {
    return {
      reachable: false,
      reason: 'Sortie inaccessible avec la topologie et les pouvoirs actuels.',
      totalSteps: 0,
      totalTiles: 0,
      roomsVisited: [],
      requiredAbilities: [],
      steps: [],
      waypoints: [],
    };
  }

  // Reconstruct ordered progression chain
  const chain: StateRec[] = [];
  let cursor: string | null = goalKey;
  while (cursor) {
    const rec = stateRecords.get(cursor);
    if (!rec) break;
    chain.push(rec);
    cursor = rec.prevKey;
  }
  chain.reverse();

  const waypoints: Array<{ globalCol: number; globalRow: number; roomId: string }> = [];
  const steps: OptimalPathStep[] = [];
  const roomsVisited: string[] = [];
  const unlockedOrder: AbilityKey[] = [];
  const seenUnlock = new Set<AbilityKey>(decodeAbilityBits(initAbil));
  let stepOrder = 1;

  for (let i = 0; i < chain.length; i++) {
    const rec = chain[i];
    const nd = nodes[rec.nodeId];
    const wr = world.rooms[nd.roomIdx];

    if (rec.trail && rec.trail.length > 0) {
      // Sample smooth polyline points along intra-room path (keeping turns + endpoints)
      for (let t = 0; t < rec.trail.length; t++) {
        const pt = rec.trail[t];
        const isEnd = t === 0 || t === rec.trail.length - 1;
        const prev = rec.trail[t - 1];
        const next = rec.trail[t + 1];
        const isTurn = prev && next && (pt.c - prev.c !== next.c - pt.c || pt.r - prev.r !== next.r - pt.r);
        if (isEnd || isTurn) {
          waypoints.push({
            globalCol: wr.worldCol + pt.c + 0.5,
            globalRow: wr.worldRow + pt.r + 0.5,
            roomId: wr.level.id,
          });
        }
      }
    } else {
      waypoints.push({
        globalCol: nd.globalCol + 0.5,
        globalRow: nd.globalRow + 0.5,
        roomId: wr.level.id,
      });
    }

    if (roomsVisited[roomsVisited.length - 1] !== wr.level.id) {
      roomsVisited.push(wr.level.id);
    }

    const isMilestone =
      nd.kind === 'start' ||
      nd.kind === 'pickup' ||
      nd.kind === 'key' ||
      nd.kind === 'boss' ||
      nd.kind === 'exit' ||
      (i > 0 && nodes[chain[i - 1].nodeId].roomIdx !== nd.roomIdx);

    if (isMilestone) {
      const action: OptimalPathStep['action'] =
        nd.kind === 'start'
          ? 'start'
          : nd.kind === 'pickup'
          ? 'pickup'
          : nd.kind === 'key'
          ? 'key'
          : nd.kind === 'boss'
          ? 'boss'
          : nd.kind === 'exit'
          ? 'exit'
          : 'traverse';
      // Collapse consecutive traverse + pickup in same room cleanly only on pickup
      const prevStep = steps[steps.length - 1];
      if (prevStep && prevStep.roomId === wr.level.id && prevStep.action === 'traverse' && action !== 'traverse') {
        prevStep.action = action;
        prevStep.abilityKey = nd.abilityKey;
        prevStep.globalCol = nd.globalCol + 0.5;
        prevStep.globalRow = nd.globalRow + 0.5;
      } else if (!(prevStep && prevStep.roomId === wr.level.id && prevStep.action === action && action === 'traverse')) {
        steps.push({
          order: stepOrder++,
          roomId: wr.level.id,
          roomName: wr.level.name,
          zone: wr.level.zone,
          action,
          abilityKey: nd.abilityKey,
          globalCol: nd.globalCol + 0.5,
          globalRow: nd.globalRow + 0.5,
        });
      }
    }

    if (nd.kind === 'pickup' && nd.abilityKey && !seenUnlock.has(nd.abilityKey)) {
      seenUnlock.add(nd.abilityKey);
      unlockedOrder.push(nd.abilityKey);
    }
  }

  return {
    reachable: true,
    totalSteps: steps.length,
    totalTiles: stateRecords.get(goalKey)?.cost ?? 0,
    roomsVisited,
    requiredAbilities: unlockedOrder,
    steps,
    waypoints,
  };
}
