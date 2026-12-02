import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Compass, Sparkles, Skull, Hammer, ZoomIn, ZoomOut, Maximize2, Zap } from 'lucide-react';
import { ABILITY_LABELS } from '../game/simulation';
import { AbilityKey, MetroidvaniaSaveState, TileType, WorldData, ZONES } from '../game/types';
import { getRoomEdgeNeighbors } from '../game/worldSchema';

export interface WorldCheckpointPin {
  id: string;
  roomId: string;
  globalCol: number;
  globalRow: number;
  label: string;
  activated: boolean;
}

function isCheckpointActivatedInSave(save: MetroidvaniaSaveState, roomId: string, cpId: string): boolean {
  const act = save.activatedCheckpoints ?? [];
  const composite = `${roomId}__${cpId}`;
  return act.some((id) => id === cpId || id === composite || id.endsWith(`__${cpId}`));
}

function computeVisibleRoomIds(world: WorldData, visitedIds: Set<string>): Set<string> {
  const visible = new Set(visitedIds);
  for (const r of world.rooms) {
    if (!visitedIds.has(r.level.id)) continue;
    for (const nb of getRoomEdgeNeighbors(world, r.level.id)) {
      visible.add(nb.roomId);
    }
  }
  return visible;
}

function isStructuralRock(t: TileType): boolean {
  return t === TileType.SOLID || t === TileType.ICE || t === TileType.STICKY;
}

interface BakedCartoCache {
  key: string;
  canvas: HTMLCanvasElement;
  minCol: number;
  minRow: number;
  maxCol: number;
  maxRow: number;
  tilePx: number;
  dpr: number;
}

const bakedCartoRegistry = new Map<string, BakedCartoCache>();

function buildSaveCartoKey(
  world: WorldData,
  save: MetroidvaniaSaveState,
  mode: 'minimap' | 'atlas',
  tilePx: number
): string {
  const deltaSig = world.rooms
    .map((r) => {
      const d = save.roomDeltas[r.level.id];
      return `${d?.brokenCrackCells?.length ?? 0}:${d?.collectedEntityIds?.length ?? 0}:${d?.defeatedBoss ? 1 : 0}`;
    })
    .join(';');
  return `${mode}|${tilePx}|${world.id}|${world.updatedAt ?? 0}|${save.currentRoomId}|${save.visitedRoomIds.join(',')}|${(save.activatedCheckpoints ?? []).join(',')}|${deltaSig}`;
}

function getOrBakeCartography(
  world: WorldData,
  save: MetroidvaniaSaveState,
  tilePx: number,
  mode: 'minimap' | 'atlas'
): BakedCartoCache {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const key = buildSaveCartoKey(world, save, mode, tilePx);
  const cached = bakedCartoRegistry.get(mode);
  if (cached && cached.key === key && cached.dpr === dpr) {
    return cached;
  }

  const visitedSet = new Set(save.visitedRoomIds);
  const visibleSet = computeVisibleRoomIds(world, visitedSet);
  const visibleRooms = world.rooms.filter((r) => visibleSet.has(r.level.id));
  const frameRooms = visibleRooms.length > 0 ? visibleRooms : world.rooms;
  const minCol = Math.min(...frameRooms.map((r) => r.worldCol)) - 2;
  const maxCol = Math.max(...frameRooms.map((r) => r.worldCol + r.level.cols)) + 2;
  const minRow = Math.min(...frameRooms.map((r) => r.worldRow)) - 3;
  const maxRow = Math.max(...frameRooms.map((r) => r.worldRow + r.level.rows)) + 2;

  const logicalW = Math.max(64, Math.ceil((maxCol - minCol) * tilePx));
  const logicalH = Math.max(64, Math.ceil((maxRow - minRow) * tilePx));
  const off = document.createElement('canvas');
  off.width = Math.round(logicalW * dpr);
  off.height = Math.round(logicalH * dpr);
  const ctx = off.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const grid = new Map<string, { tile: TileType }>();
  for (const r of visibleRooms) {
    const broken = new Set(save.roomDeltas[r.level.id]?.brokenCrackCells ?? []);
    for (let row = 0; row < r.level.rows; row++) {
      for (let col = 0; col < r.level.cols; col++) {
        let tile = (r.level.tiles[row]?.[col] ?? TileType.SOLID) as TileType;
        if (tile === TileType.CRACK && broken.has(row * r.level.cols + col)) tile = TileType.AIR;
        grid.set(`${r.worldCol + col},${r.worldRow + row}`, { tile });
      }
    }
  }

  // Faint outline hints for adjacent unvisited chambers
  for (const r of visibleRooms) {
    if (visitedSet.has(r.level.id)) continue;
    const rx = (r.worldCol - minCol) * tilePx;
    const ry = (r.worldRow - minRow) * tilePx;
    const rw = r.level.cols * tilePx;
    const rh = r.level.rows * tilePx;
    ctx.save();
    ctx.fillStyle = 'rgba(20, 29, 58, 0.22)';
    ctx.fillRect(rx + tilePx, ry + tilePx, Math.max(0, rw - tilePx * 2), Math.max(0, rh - tilePx * 2));
    ctx.strokeStyle = 'rgba(115, 138, 198, 0.35)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(rx + tilePx * 0.5, ry + tilePx * 0.5, Math.max(0, rw - tilePx), Math.max(0, rh - tilePx));
    ctx.setLineDash([]);
    if (mode === 'atlas' && rw > 60) {
      ctx.fillStyle = 'rgba(130, 152, 206, 0.6)';
      ctx.font = '600 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('???', rx + rw * 0.5, ry + rh * 0.5 + 3);
    }
    ctx.restore();
  }

  // Carved walkable interiors + contour walls only along solid boundaries
  for (const r of visibleRooms) {
    if (!visitedSet.has(r.level.id)) continue;
    const theme = ZONES[r.level.zone];
    const isCurrent = r.level.id === save.currentRoomId;
    const broken = new Set(save.roomDeltas[r.level.id]?.brokenCrackCells ?? []);

    for (let row = 0; row < r.level.rows; row++) {
      for (let col = 0; col < r.level.cols; col++) {
        let tile = (r.level.tiles[row]?.[col] ?? TileType.SOLID) as TileType;
        if (tile === TileType.CRACK && broken.has(row * r.level.cols + col)) tile = TileType.AIR;
        if (isStructuralRock(tile)) continue;

        const gx = (r.worldCol + col - minCol) * tilePx;
        const gy = (r.worldRow + row - minRow) * tilePx;

        ctx.fillStyle = isCurrent ? `${theme.wall}cc` : `${theme.wallCore}dd`;
        ctx.fillRect(gx, gy, tilePx + 0.35, tilePx + 0.35);

        if (tile === TileType.WATER) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.58)';
          ctx.fillRect(gx, gy, tilePx + 0.25, tilePx + 0.25);
        } else if (tile === TileType.ANTIGRAV) {
          ctx.fillStyle = 'rgba(138, 255, 200, 0.17)';
          ctx.fillRect(gx, gy, tilePx, tilePx);
        } else if (tile === TileType.PLASMA || tile === TileType.SPIKE || tile === TileType.LASER_GATE) {
          ctx.fillStyle = 'rgba(255, 62, 127, 0.72)';
          ctx.fillRect(gx, gy + tilePx * 0.45, tilePx, Math.max(1.5, tilePx * 0.55));
        } else if (tile === TileType.CRACK) {
          ctx.fillStyle = '#ff8a5c';
          ctx.fillRect(gx + 0.5, gy + 0.5, tilePx - 1, tilePx - 1);
        } else if (tile === TileType.E_GATE || tile === TileType.KEY_DOOR) {
          ctx.fillStyle = '#ffd166';
          ctx.fillRect(gx + tilePx * 0.2, gy, Math.max(1.5, tilePx * 0.6), tilePx);
        } else if (tile === TileType.ONEWAY || tile === TileType.BRIDGE_DECK || tile === TileType.THIN_SOLID) {
          ctx.fillStyle = tile === TileType.BRIDGE_DECK ? '#38f9d7' : tile === TileType.THIN_SOLID ? '#798ce0' : theme.accent;
          const rot = (r.level.rotations?.[row]?.[col] ?? 0) & 3;
          if (tile === TileType.THIN_SOLID && rot === 1) {
            ctx.fillRect(gx + tilePx * 0.72, gy, Math.max(1.3, tilePx * 0.28), tilePx + 0.2);
          } else if (tile === TileType.THIN_SOLID && rot === 2) {
            ctx.fillRect(gx, gy + tilePx * 0.72, tilePx + 0.2, Math.max(1.3, tilePx * 0.28));
          } else if (tile === TileType.THIN_SOLID && rot === 3) {
            ctx.fillRect(gx, gy, Math.max(1.3, tilePx * 0.28), tilePx + 0.2);
          } else {
            ctx.fillRect(gx, tile === TileType.THIN_SOLID ? gy : gy + tilePx * 0.15, tilePx + 0.2, Math.max(1.3, tilePx * 0.26));
          }
        }
      }
    }

    ctx.strokeStyle = isCurrent ? '#eef7ff' : theme.accent;
    ctx.lineWidth = mode === 'minimap' ? (isCurrent ? 1.45 : 1.0) : isCurrent ? 2.1 : 1.45;
    ctx.beginPath();
    for (let row = 0; row < r.level.rows; row++) {
      for (let col = 0; col < r.level.cols; col++) {
        let tile = (r.level.tiles[row]?.[col] ?? TileType.SOLID) as TileType;
        if (tile === TileType.CRACK && broken.has(row * r.level.cols + col)) tile = TileType.AIR;
        if (isStructuralRock(tile)) continue;

        const gCol = r.worldCol + col;
        const gRow = r.worldRow + row;
        const x = (gCol - minCol) * tilePx;
        const y = (gRow - minRow) * tilePx;

        const up = grid.get(`${gCol},${gRow - 1}`);
        const down = grid.get(`${gCol},${gRow + 1}`);
        const left = grid.get(`${gCol - 1},${gRow}`);
        const right = grid.get(`${gCol + 1},${gRow}`);

        if (!up || isStructuralRock(up.tile)) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + tilePx, y);
        }
        if (!down || isStructuralRock(down.tile)) {
          ctx.moveTo(x, y + tilePx);
          ctx.lineTo(x + tilePx, y + tilePx);
        }
        if (!left || isStructuralRock(left.tile)) {
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + tilePx);
        }
        if (!right || isStructuralRock(right.tile)) {
          ctx.moveTo(x + tilePx, y);
          ctx.lineTo(x + tilePx, y + tilePx);
        }
      }
    }
    ctx.stroke();

    const delta = save.roomDeltas[r.level.id];
    const collectedSet = new Set(delta?.collectedEntityIds ?? []);
    for (const ent of r.level.entities) {
      const ex = (r.worldCol + ent.col + 0.5 - minCol) * tilePx;
      const ey = (r.worldRow + ent.row + 0.5 - minRow) * tilePx;
      if (ent.kind === 'checkpoint') {
        const isAct = isCheckpointActivatedInSave(save, r.level.id, ent.id);
        if (isAct) {
          ctx.fillStyle = 'rgba(56, 249, 215, 0.28)';
          ctx.beginPath();
          ctx.arc(ex, ey, mode === 'minimap' ? 4.2 : 7.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = isAct ? '#38f9d7' : '#556499';
        ctx.beginPath();
        ctx.moveTo(ex, ey - 4.5);
        ctx.lineTo(ex + 4.5, ey);
        ctx.lineTo(ex, ey + 4.5);
        ctx.lineTo(ex - 4.5, ey);
        ctx.closePath();
        ctx.fill();
        if (isAct) {
          ctx.fillStyle = '#e8fffb';
          ctx.beginPath();
          ctx.arc(ex, ey, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (
        ent.kind === 'ability_pickup' &&
        !collectedSet.has(ent.id) &&
        (!ent.abilityKey || !save.unlockedAbilities[ent.abilityKey])
      ) {
        ctx.fillStyle = '#57d2ff';
        ctx.beginPath();
        ctx.arc(ex, ey, mode === 'minimap' ? 2.5 : 4.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'boss' && !delta?.defeatedBoss) {
        ctx.fillStyle = '#ff3e7f';
        ctx.beginPath();
        ctx.arc(ex, ey, mode === 'minimap' ? 2.8 : 4.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (mode === 'atlas') {
      const cx = (r.worldCol + r.level.cols * 0.5 - minCol) * tilePx;
      const rw = r.level.cols * tilePx;
      const topY = (r.worldRow - minRow) * tilePx - 6;
      const rawTitle = r.level.name.includes('—') ? r.level.name.split('—').slice(1).join('—').trim() : r.level.name;
      const maxChars = Math.max(8, Math.floor((rw + 18) / 6.3));
      const shortTitle = rawTitle.length > maxChars ? `${rawTitle.slice(0, maxChars - 1)}…` : rawTitle;
      ctx.fillStyle = isCurrent ? '#ffffff' : '#b8c9f0';
      ctx.font = '700 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(shortTitle, cx, Math.max(13, topY));
    }
  }

  const entry: BakedCartoCache = { key, canvas: off, minCol, minRow, maxCol, maxRow, tilePx, dpr };
  bakedCartoRegistry.set(mode, entry);
  return entry;
}

/** Smooth 60 FPS zero-allocation minimap blit centered on Nova's continuous global coordinate */
export function drawLiveMinimap(
  canvas: HTMLCanvasElement,
  world: WorldData,
  save: MetroidvaniaSaveState,
  globalCol: number,
  globalRow: number
): void {
  const widthPx = 176;
  const heightPx = 92;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.round(widthPx * dpr);
  const ph = Math.round(heightPx * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const baked = getOrBakeCartography(world, save, 2.8, 'minimap');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#060a18';
  ctx.fillRect(0, 0, widthPx, heightPx);

  const playerOnBakedX = (globalCol - baked.minCol) * baked.tilePx;
  const playerOnBakedY = (globalRow - baked.minRow) * baked.tilePx;
  const dx = widthPx * 0.5 - playerOnBakedX;
  const dy = heightPx * 0.5 - playerOnBakedY;

  ctx.drawImage(
    baked.canvas,
    0,
    0,
    baked.canvas.width,
    baked.canvas.height,
    dx,
    dy,
    baked.canvas.width / baked.dpr,
    baked.canvas.height / baked.dpr
  );

  // Smooth glowing Nova reticle locked at center
  const cx = widthPx * 0.5;
  const cy = heightPx * 0.5;
  ctx.fillStyle = 'rgba(255, 242, 117, 0.28)';
  ctx.beginPath();
  ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff275';
  ctx.strokeStyle = '#060a18';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, 3.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

export const WorldMinimap: React.FC<{
  world: WorldData;
  save: MetroidvaniaSaveState;
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
  playerPos?: { globalCol: number; globalRow: number };
  onOpenFullMap: () => void;
}> = ({ world, save, canvasRef, playerPos, onOpenFullMap }) => {
  const internalRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = canvasRef ?? internalRef;
  const curRoom = world.rooms.find((r) => r.level.id === save.currentRoomId) ?? world.rooms[0];

  useEffect(() => {
    if (!activeRef.current || !curRoom) return;
    const gCol = playerPos?.globalCol ?? curRoom.worldCol + curRoom.level.cols * 0.5;
    const gRow = playerPos?.globalRow ?? curRoom.worldRow + curRoom.level.rows * 0.5;
    drawLiveMinimap(activeRef.current, world, save, gCol, gRow);
  }, [activeRef, world, save, curRoom, playerPos?.globalCol, playerPos?.globalRow]);

  if (!curRoom) return null;

  return (
    <button
      type="button"
      onClick={onOpenFullMap}
      title="Ouvrir la Carte [Tab]"
      className="pointer-events-auto flex flex-col items-end gap-1 p-2 rounded-lg bg-[#0b1024]/92 border border-[#3a4780] hover:border-[#8affc8] hover:-translate-y-0.5 shadow-[0_6px_20px_rgba(3,5,14,0.75)] cursor-pointer transition-all duration-150"
    >
      <canvas ref={activeRef} className="w-[176px] h-[92px] rounded border border-[#1f2952]" />
      <div className="w-full flex items-center justify-between text-[10px] font-mono-tabular text-[#9eb2de] px-0.5">
        <span className="truncate max-w-[112px]">
          {(curRoom.level.name.includes('—') ? curRoom.level.name.split('—').slice(1).join('—').trim() : curRoom.level.name)}
        </span>
        <span className="text-[#8affc8]">[Tab] Carte</span>
      </div>
    </button>
  );
};

export const WorldMapModal: React.FC<{
  world: WorldData;
  save: MetroidvaniaSaveState;
  playerPos?: { globalCol: number; globalRow: number };
  onTeleportCheckpoint?: (cp: WorldCheckpointPin) => void;
  onClose: () => void;
}> = ({ world, save, playerPos, onTeleportCheckpoint, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visitedSet = new Set(save.visitedRoomIds);
  const explorationPct = Math.round((visitedSet.size / Math.max(1, world.rooms.length)) * 100);
  const curRoom = world.rooms.find((r) => r.level.id === save.currentRoomId);
  const resolvedPos = playerPos ?? {
    globalCol: (curRoom?.worldCol ?? 0) + (curRoom?.level.cols ?? 20) * 0.5,
    globalRow: (curRoom?.worldRow ?? 0) + (curRoom?.level.rows ?? 14) * 0.5,
  };
  const abilityOrder: AbilityKey[] = ['gravityFlip', 'dash', 'doubleJump', 'magnet', 'freeze', 'slowTime', 'hacking'];

  const [mapZoomMul, setMapZoomMul] = useState(1.0);
  const [mapPan, setMapPan] = useState({ x: 0, y: 0 });
  const [hoveredPinId, setHoveredPinId] = useState<string | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);
  const screenPinsRef = useRef<Array<{ pin: WorldCheckpointPin; x: number; y: number }>>([]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      setMapZoomMul((z) => Number(Math.max(0.6, Math.min(3.5, z * factor)).toFixed(2)));
    };
    cv.addEventListener('wheel', onWheelNative, { passive: false });
    return () => cv.removeEventListener('wheel', onWheelNative);
  }, []);

  const checkpointPins = useMemo<WorldCheckpointPin[]>(() => {
    const out: WorldCheckpointPin[] = [];
    for (const r of world.rooms) {
      if (!save.visitedRoomIds.includes(r.level.id)) continue;
      for (const ent of r.level.entities) {
        if (ent.kind !== 'checkpoint') continue;
        const activated = isCheckpointActivatedInSave(save, r.level.id, ent.id);
        out.push({
          id: `${r.level.id}__${ent.id}`,
          roomId: r.level.id,
          globalCol: r.worldCol + ent.col,
          globalRow: r.worldRow + ent.row,
          label: r.level.name.includes('—') ? r.level.name.split('—')[1].trim() : r.level.name,
          activated,
        });
      }
    }
    return out;
  }, [world, save]);

  const activatedPins = checkpointPins.filter((p) => p.activated);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const widthPx = 860;
    const heightPx = 460;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(widthPx * dpr);
    const ph = Math.round(heightPx * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const baked = getOrBakeCartography(world, save, 6.2, 'atlas');
    const bakedW = baked.canvas.width / baked.dpr;
    const bakedH = baked.canvas.height / baked.dpr;

    // Auto-fit entire explored station inside the modal regardless of how wide/tall the world grows!
    const fitScale = Math.min(1.4, Math.min((widthPx - 36) / Math.max(1, bakedW), (heightPx - 32) / Math.max(1, bakedH)));
    const effScale = fitScale * mapZoomMul;
    const drawW = bakedW * effScale;
    const drawH = bakedH * effScale;
    const originX = (widthPx - drawW) * 0.5 + mapPan.x;
    const originY = (heightPx - drawH) * 0.5 + mapPan.y;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#070b18';
    ctx.fillRect(0, 0, widthPx, heightPx);

    // Subtle cartography grid scaled with zoom
    ctx.strokeStyle = 'rgba(42, 56, 102, 0.22)';
    ctx.lineWidth = 1;
    const gridStep = Math.max(10, baked.tilePx * effScale * 4);
    for (let x = ((originX % gridStep) + gridStep) % gridStep; x < widthPx; x += gridStep) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, heightPx);
      ctx.stroke();
    }
    for (let y = ((originY % gridStep) + gridStep) % gridStep; y < heightPx; y += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(widthPx, y);
      ctx.stroke();
    }

    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(baked.canvas, 0, 0, baked.canvas.width, baked.canvas.height, originX, originY, drawW, drawH);

    // Track screen coordinates of BotW checkpoint beacons & highlight hoverable warp shrines
    const nextScreenPins: Array<{ pin: WorldCheckpointPin; x: number; y: number }> = [];
    for (const pin of checkpointPins) {
      const sx = originX + (pin.globalCol + 0.5 - baked.minCol) * baked.tilePx * effScale;
      const sy = originY + (pin.globalRow + 0.5 - baked.minRow) * baked.tilePx * effScale;
      if (pin.activated) {
        nextScreenPins.push({ pin, x: sx, y: sy });
        const isHov = hoveredPinId === pin.id;
        ctx.save();
        ctx.strokeStyle = isHov ? '#ffffff' : '#38f9d7';
        ctx.lineWidth = isHov ? 2.4 : 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, isHov ? 11.5 : 8.5, 0, Math.PI * 2);
        ctx.stroke();
        if (isHov) {
          const tip = `⚡ ${pin.label}`;
          const tw = Math.max(96, tip.length * 6.8 + 14);
          ctx.fillStyle = 'rgba(6, 14, 30, 0.94)';
          ctx.fillRect(sx - tw * 0.5, sy - 29, tw, 17);
          ctx.strokeStyle = '#38f9d7';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(sx - tw * 0.5, sy - 29, tw, 17);
          ctx.fillStyle = '#e8fffb';
          ctx.font = 'bold 10px ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(tip, sx, sy - 17);
        }
        ctx.restore();
      }
    }
    screenPinsRef.current = nextScreenPins;

    // Crisp player marker aligned cleanly at current zoom & pan
    const px = originX + (resolvedPos.globalCol - baked.minCol) * baked.tilePx * effScale;
    const py = originY + (resolvedPos.globalRow - baked.minRow) * baked.tilePx * effScale;
    ctx.fillStyle = 'rgba(255, 242, 117, 0.28)';
    ctx.beginPath();
    ctx.arc(px, py, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff275';
    ctx.strokeStyle = '#070b18';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(px, py, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }, [world, save, resolvedPos.globalCol, resolvedPos.globalRow, mapZoomMul, mapPan.x, mapPan.y, checkpointPins, hoveredPinId]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050814]/88 p-4 pointer-events-auto animate-gp-backdrop-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Carte de la Station"
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-xl bg-[#0d132b] border border-[#4b59a5] shadow-[0_24px_70px_rgba(2,4,14,0.92)] overflow-hidden animate-gp-modal-in"
      >
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-[#25305c] gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Compass className="w-5 h-5 text-[#8affc8] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-white tracking-wide truncate">
                {world.name} — Carte
              </h2>
              <p className="text-xs font-mono-tabular text-[#95a8d4] truncate">
                Zone actuelle : <span className="text-[#8affc8]">{curRoom?.level.name ?? save.currentRoomId}</span> · Exploration : {explorationPct}% ({visitedSet.size}/{world.rooms.length})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-0.5 bg-[#080d1f] p-0.5 rounded-lg border border-[#2c386e]">
              <button
                type="button"
                aria-label="Dézoomer"
                title="Dézoomer"
                onClick={() => setMapZoomMul((z) => Number(Math.max(0.6, z / 1.25).toFixed(2)))}
                className="w-7 h-7 flex items-center justify-center rounded text-[#c5d4f5] hover:bg-[#19244a] hover:text-white cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 text-[10.5px] font-mono-tabular text-[#b8c8ee] min-w-[40px] text-center">
                {Math.round(mapZoomMul * 100)}%
              </span>
              <button
                type="button"
                aria-label="Zoomer"
                title="Zoomer"
                onClick={() => setMapZoomMul((z) => Number(Math.min(3.5, z * 1.25).toFixed(2)))}
                className="w-7 h-7 flex items-center justify-center rounded text-[#c5d4f5] hover:bg-[#19244a] hover:text-white cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Réinitialiser la vue"
                title="Tout afficher (Réinitialiser la vue)"
                onClick={() => {
                  setMapZoomMul(1.0);
                  setMapPan({ x: 0, y: 0 });
                }}
                className="w-7 h-7 flex items-center justify-center rounded text-[#8affc8] hover:bg-[#19244a] cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="button"
              aria-label="Fermer la carte"
              title="Fermer [Tab / Esc]"
              onClick={onClose}
              className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#161e40] border border-[#34427a] text-[#c5d4f5] hover:border-[#8affc8] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-hidden p-3 flex flex-col items-center justify-center bg-[#070b18] gap-1.5">
          <canvas
            ref={canvasRef}
            data-testid="station-atlas-canvas"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              dragRef.current = { startX: e.clientX, startY: e.clientY, origX: mapPan.x, origY: mapPan.y, moved: false };
            }}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const cx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 860;
              const cy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 460;
              if (dragRef.current) {
                const dx = e.clientX - dragRef.current.startX;
                const dy = e.clientY - dragRef.current.startY;
                if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
                setMapPan({
                  x: Math.round(dragRef.current.origX + dx),
                  y: Math.round(dragRef.current.origY + dy),
                });
                return;
              }
              const hit = screenPinsRef.current.find((p) => Math.hypot(p.x - cx, p.y - cy) <= 18);
              setHoveredPinId(hit ? hit.pin.id : null);
            }}
            onPointerUp={(e) => {
              const wasClick = dragRef.current && !dragRef.current.moved;
              dragRef.current = null;
              if (wasClick && onTeleportCheckpoint) {
                const rect = e.currentTarget.getBoundingClientRect();
                const cx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 860;
                const cy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 460;
                const hit = screenPinsRef.current.find((p) => Math.hypot(p.x - cx, p.y - cy) <= 18);
                if (hit) onTeleportCheckpoint(hit.pin);
              }
            }}
            className={`w-full max-w-[860px] h-auto rounded-lg border border-[#1d274d] ${
              hoveredPinId ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
            }`}
          />
          <div className="w-full max-w-[860px] flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono-tabular text-[#6f82b0]">
            <span>Molette : Zoomer · Glisser : Déplacer · Cliquer une Balise cyan pour Téléporter · [Tab] Fermer</span>
            {onTeleportCheckpoint && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[#8affc8] inline-flex items-center gap-1">
                  <Zap className="w-3 h-3" /> Balises :
                </span>
                {activatedPins.length === 0 ? (
                  <span className="text-[#5e6e99]">Aucune balise synchronisée</span>
                ) : (
                  activatedPins.map((pin) => (
                    <button
                      key={pin.id}
                      type="button"
                      onClick={() => onTeleportCheckpoint(pin)}
                      className="px-2 py-0.5 rounded bg-[#0c2334] border border-[#38f9d7]/65 text-[#38f9d7] hover:bg-[#14374f] hover:text-white cursor-pointer transition-colors"
                    >
                      ⚡ {pin.label}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[#25305c] bg-[#0b1024] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono-tabular">
            {abilityOrder.map((key) => {
              const unlocked = Boolean(save.unlockedAbilities[key]);
              const meta = ABILITY_LABELS[key];
              return (
                <span
                  key={key}
                  className={`px-1.5 py-0.5 rounded border whitespace-nowrap ${
                    unlocked
                      ? 'bg-[#12203f] border-[#4b59a5] text-white'
                      : 'bg-[#090d1c] border-[#25315e] text-[#8396cc]'
                  }`}
                  style={unlocked ? { borderColor: meta.color, color: meta.color } : undefined}
                >
                  {meta.title}
                </span>
              );
            })}
          </div>
          <div className="flex items-center gap-3 text-[10px] font-mono-tabular text-[#95a8d4]">
            <span className="inline-flex items-center gap-1"><Zap className="w-3 h-3 text-[#38f9d7]" /> Balise</span>
            <span className="inline-flex items-center gap-1"><Sparkles className="w-3 h-3 text-[#57d2ff]" /> Module</span>
            <span className="inline-flex items-center gap-1"><Hammer className="w-3 h-3 text-[#ff8a5c]" /> Fissuré</span>
            <span className="inline-flex items-center gap-1"><Skull className="w-3 h-3 text-[#ff3e7f]" /> Boss</span>
          </div>
        </div>
      </div>
    </div>
  );
};
