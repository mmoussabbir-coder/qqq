import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Play,
  Wrench,
  Trash2,
  FileJson,
  Save,
  Film,
  MapPin,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Flag,
  AlertTriangle,
  CheckCircle2,
  Download,
  Copy,
  Upload,
  X,
  FolderPlus,
  Sparkles,
  ChevronDown,
  Video,
  Image as ImageIcon,
  Eye,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  ClipboardCopy,
  ClipboardPaste,
  Route,
} from 'lucide-react';
import { ABILITY_LABELS } from '../game/simulation';
import {
  CutsceneMediaMeta,
  deleteCutsceneMedia,
  listCutsceneMedia,
  saveCutsceneMediaFile,
} from '../game/cutsceneMedia';
import { computeRoomPreviewSignature, GravityRenderer } from '../game/renderer';
import { CAMPAIGN_LEVELS, cloneLevel, nextEntityId } from '../game/levelSchema';
import {
  cloneWorld,
  closeOrphanedBorders,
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
  importLevelIntoWorld,
  parseWorldJson,
  serializeWorldJson,
  syncWorldBordersDetailed,
  toggleSeamPassageBetweenRooms,
  validateWorld,
} from '../game/worldSchema';
import {
  CutsceneMood,
  CutsceneSequence,
  CutsceneSpeakerId,
  CutsceneStep,
  EdgeDirection,
  LevelData,
  TileType,
  WorldData,
  WorldRoom,
  ZONES,
  ZONE_LIST,
  ZoneId,
} from '../game/types';
import { CutsceneOverlay } from './CutsceneOverlay';

interface WorldAtlasPanelProps {
  world: WorldData;
  currentRoomId: string;
  customLevels: LevelData[];
  onChangeWorld: (next: WorldData) => void;
  onSelectRoom: (roomId: string, openRoomEditor?: boolean) => void;
  onSaveWorld: () => void;
  onPlayWorldFrom: (roomId: string) => void;
}

const ROOM_SHAPE_PRESETS = [
  { id: 'corridor', label: 'Couloir (42×14)', cols: 42, rows: 14 },
  { id: 'shaft', label: 'Puits Vertical (26×26)', cols: 26, rows: 26 },
  { id: 'cavern', label: 'Grande Salle (56×22)', cols: 56, rows: 22 },
] as const;

function isRock(t: number): boolean {
  return t === TileType.SOLID || t === TileType.ICE || t === TileType.STICKY;
}

/** Draws carved walkable interior chambers instead of opaque rectangular blocks */
const RoomCarvedBlueprint = React.memo<{ level: LevelData; selected: boolean; sig: string }>(
  ({ level, selected }) => {
    const theme = ZONES[level.zone];
    const interiorRects: Array<{ x: number; y: number; color: string; opacity: number }> = [];
    for (let r = 0; r < level.rows; r++) {
      for (let c = 0; c < level.cols; c++) {
        const t = level.tiles[r]?.[c] ?? TileType.SOLID;
        if (isRock(t)) continue;
        let color = selected ? '#1d2d57' : theme.wallCore;
        let opacity = 0.92;
        if (t === TileType.WATER) color = '#38bdf8';
        else if (t === TileType.CRACK) color = '#ff8a5c';
        else if (t === TileType.PLASMA || t === TileType.SPIKE || t === TileType.LASER_GATE) color = '#ff3e7f';
        else if (t === TileType.ANTIGRAV) {
          color = '#38f9d7';
          opacity = 0.25;
        } else if (t === TileType.ONEWAY || t === TileType.BRIDGE_DECK || t === TileType.THIN_SOLID) {
          interiorRects.push({ x: c, y: r, color: selected ? '#1d2d57' : theme.wallCore, opacity: 0.9 });
          color = t === TileType.THIN_SOLID ? '#798ce0' : theme.accent;
          opacity = 0.95;
        }
        interiorRects.push({ x: c, y: r, color, opacity });
      }
    }
    return (
      <svg viewBox={`0 0 ${level.cols} ${level.rows}`} className="w-full h-full block" preserveAspectRatio="none">
        {interiorRects.map((pt, i) => (
          <rect key={i} x={pt.x} y={pt.y} width={1.03} height={1.03} fill={pt.color} opacity={pt.opacity} />
        ))}
      </svg>
    );
  },
  (prev, next) => prev.sig === next.sig && prev.selected === next.selected
);

// Budgeted per-frame queue so rendering 16+ large rooms on Atlas open never stalls the main UI thread
interface PreviewJob {
  sig: string;
  priority: boolean;
  run: () => void;
}
const previewJobQueue: PreviewJob[] = [];
let previewPumpRaf: number | null = null;

function scheduleAtlasPreviewJob(sig: string, priority: boolean, run: () => void): () => void {
  const job: PreviewJob = { sig, priority, run };
  if (priority) previewJobQueue.unshift(job);
  else previewJobQueue.push(job);

  const pump = () => {
    previewPumpRaf = null;
    const maxJobsPerFrame = 2;
    let processed = 0;
    while (previewJobQueue.length > 0 && processed < maxJobsPerFrame) {
      const nextJob = previewJobQueue.shift();
      if (!nextJob) break;
      nextJob.run();
      processed++;
    }
    if (previewJobQueue.length > 0 && typeof window !== 'undefined') {
      previewPumpRaf = window.requestAnimationFrame(pump);
    }
  };

  if (previewPumpRaf === null && typeof window !== 'undefined') {
    previewPumpRaf = window.requestAnimationFrame(pump);
  }

  return () => {
    const idx = previewJobQueue.indexOf(job);
    if (idx !== -1) previewJobQueue.splice(idx, 1);
  };
}

/** Renders the true in-game auto-tiled blocks, wires/tubes, platforms & all enemies for an Atlas room with offscreen caching */
const RoomLiveGamePreview = React.memo<{
  renderer: GravityRenderer;
  level: LevelData;
  sig: string;
  priority?: boolean;
}>(
  ({ renderer, level, sig, priority = false }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    useEffect(() => {
      const cv = canvasRef.current;
      if (!cv) return;
      if (renderer.hasCachedRoomPreview(level, sig, 24)) {
        renderer.renderRoomPreviewToCanvas(cv, level, 24, sig);
        return;
      }
      return scheduleAtlasPreviewJob(sig, priority, () => {
        const target = canvasRef.current;
        if (!target) return;
        renderer.renderRoomPreviewToCanvas(target, level, 24, sig);
      });
    }, [renderer, level, sig, priority]);

    return <canvas ref={canvasRef} className="w-full h-full block" />;
  },
  (prev, next) => prev.renderer === next.renderer && prev.sig === next.sig
);

export const WorldAtlasPanel: React.FC<WorldAtlasPanelProps> = ({
  world,
  currentRoomId,
  customLevels,
  onChangeWorld,
  onSelectRoom,
  onSaveWorld,
  onPlayWorldFrom,
}) => {
  const [rightTab, setRightTab] = useState<'room' | 'story'>('room');
  const [atlasViewMode, setAtlasViewMode] = useState<'game' | 'blueprint'>('game');
  const [showRoomNames, setShowRoomNames] = useState(true);
  const [showSeamLinks, setShowSeamLinks] = useState(true);
  const [showOptimalRoute, setShowOptimalRoute] = useState(false);
  const [hasSelection, setHasSelection] = useState(true);
  const previewRendererRef = useRef<GravityRenderer | null>(null);
  if (!previewRendererRef.current && typeof document !== 'undefined') {
    previewRendererRef.current = new GravityRenderer();
  }
  const [shapePreset, setShapePreset] = useState<string>('corridor');
  const [importChoice, setImportChoice] = useState<string>(CAMPAIGN_LEVELS[0].id);
  const [selectedCutsceneId, setSelectedCutsceneId] = useState<string>(world.cutscenes[0]?.id ?? '');
  const [previewCutscene, setPreviewCutscene] = useState<CutsceneSequence | null>(null);
  const [mediaItems, setMediaItems] = useState<CutsceneMediaMeta[]>([]);
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Camera pan & zoom state + Undo/Redo + Clipboard for World Atlas
  const BASE_PX_PER_TILE = 5.0;
  const [atlasZoom, setAtlasZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 36, y: 54 });
  const [spacePanHeld, setSpacePanHeld] = useState(false);
  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 });
  const [hasClipboard, setHasClipboard] = useState(false);

  const [viewportSize, setViewportSize] = useState({ w: 0, h: 0 });
  const viewportElRef = useRef<HTMLDivElement | null>(null);
  const pastRef = useRef<WorldData[]>([]);
  const futureRef = useRef<WorldData[]>([]);
  const copiedRoomRef = useRef<WorldRoom | null>(null);
  const worldRef = useRef(world);
  worldRef.current = world;
  const atlasZoomRef = useRef(atlasZoom);
  atlasZoomRef.current = atlasZoom;
  const panRef = useRef(pan);
  panRef.current = pan;
  const selectedIdRef = useRef(currentRoomId);
  selectedIdRef.current = currentRoomId;

  const dragRoomRef = useRef<{
    roomId: string;
    startClientX: number;
    startClientY: number;
    origCol: number;
    origRow: number;
    startWorldSnap: WorldData;
    moved: boolean;
  } | null>(null);

  const panDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    origPanX: number;
    origPanY: number;
    button: number;
    movedPan: boolean;
  } | null>(null);

  const commitWorldChange = (nextWorld: WorldData) => {
    pastRef.current.push(cloneWorld(worldRef.current));
    if (pastRef.current.length > 40) pastRef.current.shift();
    futureRef.current = [];
    setHistoryCounts({ past: pastRef.current.length, future: 0 });
    onChangeWorld(nextWorld);
  };

  const handleAtlasUndo = () => {
    const prev = pastRef.current.pop();
    if (!prev) return;
    futureRef.current.push(cloneWorld(worldRef.current));
    setHistoryCounts({ past: pastRef.current.length, future: futureRef.current.length });
    onChangeWorld(prev);
    if (!prev.rooms.some((r) => r.level.id === selectedIdRef.current) && prev.rooms[0]) {
      onSelectRoom(prev.rooms[0].level.id, false);
    }
    flash('Annulé (Ctrl+Z)');
  };

  const handleAtlasRedo = () => {
    const next = futureRef.current.pop();
    if (!next) return;
    pastRef.current.push(cloneWorld(worldRef.current));
    setHistoryCounts({ past: pastRef.current.length, future: futureRef.current.length });
    onChangeWorld(next);
    if (!next.rooms.some((r) => r.level.id === selectedIdRef.current) && next.rooms[0]) {
      onSelectRoom(next.rooms[0].level.id, false);
    }
    flash('Rétabli (Ctrl+Y)');
  };

  useEffect(() => {
    void listCutsceneMedia().then(setMediaItems);
  }, []);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 2800);
  };

  const issues = useMemo(() => validateWorld(world), [world]);
  const hasErrors = issues.some((i) => i.severity === 'error');
  const connections = useMemo(() => computeWorldConnections(world), [world]);
  const optimalPath = useMemo(() => (showOptimalRoute ? computeWorldOptimalPath(world) : null), [showOptimalRoute, world]);
  const selectedRoom = hasSelection ? (world.rooms.find((r) => r.level.id === currentRoomId) ?? world.rooms[0]) : null;

  const pxPerTile = BASE_PX_PER_TILE * atlasZoom;
  const { minWorldCol, maxWorldCol, minWorldRow, maxWorldRow } = useMemo(
    () => ({
      minWorldCol: Math.min(...world.rooms.map((r) => r.worldCol)),
      maxWorldCol: Math.max(...world.rooms.map((r) => r.worldCol + r.level.cols)),
      minWorldRow: Math.min(...world.rooms.map((r) => r.worldRow)),
      maxWorldRow: Math.max(...world.rooms.map((r) => r.worldRow + r.level.rows)),
    }),
    [world.rooms]
  );
  const roomSignatures = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of world.rooms) {
      map.set(r.level.id, computeRoomPreviewSignature(r.level));
    }
    return map;
  }, [world.rooms]);

  useEffect(() => {
    const el = viewportElRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => setViewportSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitAtlasView = () => {
    const el = viewportElRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spanCols = Math.max(20, maxWorldCol - minWorldCol);
    const spanRows = Math.max(12, maxWorldRow - minWorldRow);
    const padX = 84;
    const padY = 72;
    const fitZ = Math.max(
      0.35,
      Math.min(
        1.65,
        Math.min((rect.width - padX) / (spanCols * BASE_PX_PER_TILE), (rect.height - padY) / (spanRows * BASE_PX_PER_TILE))
      )
    );
    const roundedZ = Number(fitZ.toFixed(2));
    const ppt = BASE_PX_PER_TILE * roundedZ;
    const contentW = spanCols * ppt;
    const contentH = spanRows * ppt;
    setAtlasZoom(roundedZ);
    setPan({
      x: Math.round((rect.width - contentW) * 0.5 - minWorldCol * ppt),
      y: Math.round((rect.height - contentH) * 0.5 - minWorldRow * ppt),
    });
  };

  useEffect(() => {
    const id = window.requestAnimationFrame(() => fitAtlasView());
    return () => window.cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoomAtPoint = (factor: number, clientX?: number, clientY?: number) => {
    const el = viewportElRef.current;
    const prevZ = atlasZoomRef.current;
    const nextZ = Number(Math.max(0.25, Math.min(8.0, prevZ * factor)).toFixed(2));
    if (nextZ === prevZ) return;
    if (el && clientX !== undefined && clientY !== undefined) {
      const rect = el.getBoundingClientRect();
      const vx = clientX - rect.left;
      const vy = clientY - rect.top;
      const ratio = nextZ / prevZ;
      setPan({
        x: Math.round(vx - (vx - panRef.current.x) * ratio),
        y: Math.round(vy - (vy - panRef.current.y) * ratio),
      });
    } else if (el) {
      const rect = el.getBoundingClientRect();
      const vx = rect.width * 0.5;
      const vy = rect.height * 0.5;
      const ratio = nextZ / prevZ;
      setPan({
        x: Math.round(vx - (vx - panRef.current.x) * ratio),
        y: Math.round(vy - (vy - panRef.current.y) * ratio),
      });
    }
    setAtlasZoom(nextZ);
  };

  const zoomAtPointRef = useRef(zoomAtPoint);
  zoomAtPointRef.current = zoomAtPoint;

  useEffect(() => {
    const el = viewportElRef.current;
    if (!el) return;
    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
      zoomAtPointRef.current(factor, e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheelNative, { passive: false });
    return () => el.removeEventListener('wheel', onWheelNative);
  }, []);

  const toCanvasX = (wCol: number) => pan.x + wCol * pxPerTile;
  const toCanvasY = (wRow: number) => pan.y + wRow * pxPerTile;

  const snapDraggedCoords = (room: WorldRoom, candCol: number, candRow: number): { col: number; row: number } => {
    let bestCol = Math.round(candCol);
    let bestRow = Math.round(candRow);
    const snapDist = 3;
    for (const other of worldRef.current.rooms) {
      if (other.level.id === room.level.id) continue;
      const flushRight = other.worldCol + other.level.cols;
      const flushLeft = other.worldCol - room.level.cols;
      if (Math.abs(bestCol - flushRight) <= snapDist) bestCol = flushRight;
      else if (Math.abs(bestCol - flushLeft) <= snapDist) bestCol = flushLeft;
      const flushTop = other.worldRow;
      const flushBottomAlign = other.worldRow + other.level.rows - room.level.rows;
      const flushBelow = other.worldRow + other.level.rows;
      const flushAbove = other.worldRow - room.level.rows;
      if (Math.abs(bestRow - flushTop) <= snapDist) bestRow = flushTop;
      else if (Math.abs(bestRow - flushBottomAlign) <= snapDist) bestRow = flushBottomAlign;
      else if (Math.abs(bestRow - flushBelow) <= snapDist) bestRow = flushBelow;
      else if (Math.abs(bestRow - flushAbove) <= snapDist) bestRow = flushAbove;
    }
    return { col: bestCol, row: bestRow };
  };

  const handleQuickAddAdjacent = (dir: EdgeDirection) => {
    if (!selectedRoom) return;
    const preset = ROOM_SHAPE_PRESETS.find((p) => p.id === shapePreset) ?? ROOM_SHAPE_PRESETS[0];
    const res = createAdjacentConnectedRoom(world, selectedRoom.level.id, dir, {
      cols: dir === 'top' || dir === 'bottom' ? 28 : preset.cols,
      rows: dir === 'top' || dir === 'bottom' ? 22 : preset.rows,
    });
    if (!res.newRoomId) return;
    commitWorldChange(res.world);
    onSelectRoom(res.newRoomId, false);
    flash(`Nouvelle salle connectée (${dir.toUpperCase()})`);
  };

  const handleNudgeRoom = (dx: number, dy: number) => {
    const cur = worldRef.current;
    const sel = cur.rooms.find((r) => r.level.id === selectedIdRef.current) ?? cur.rooms[0];
    if (!sel) return;
    const moved = {
      ...cur,
      rooms: cur.rooms.map((r) =>
        r.level.id === sel.level.id ? { ...r, worldCol: r.worldCol + dx, worldRow: r.worldRow + dy } : r
      ),
      updatedAt: Date.now(),
    };
    const closed = closeOrphanedBorders(moved);
    setHasSelection(true);
    commitWorldChange(closed.world);
  };

  const handleCopyRoom = () => {
    const cur = worldRef.current;
    const sel = cur.rooms.find((r) => r.level.id === selectedIdRef.current) ?? cur.rooms[0];
    if (!sel) return;
    copiedRoomRef.current = {
      worldCol: sel.worldCol,
      worldRow: sel.worldRow,
      level: cloneLevel(sel.level),
    };
    setHasClipboard(true);
    flash(`Copié "${sel.level.name}" (Ctrl+V pour coller)`);
  };

  const pasteRoomFrom = (sourceRoom: WorldRoom, isDuplicate = false) => {
    const cur = worldRef.current;
    const sel = cur.rooms.find((r) => r.level.id === selectedIdRef.current) ?? sourceRoom;
    const newId = nextEntityId('room');
    const copyLvl = cloneLevel(sourceRoom.level);
    copyLvl.id = newId;
    copyLvl.name = `${sourceRoom.level.name.slice(0, 32)} (Copie)`;
    copyLvl.isBuiltIn = false;
    copyLvl.entities = copyLvl.entities.map((e) => ({ ...e, id: nextEntityId(e.kind) }));

    // Place cleanly right next to selected room without overlapping existing rooms
    let candCol = sel.worldCol + sel.level.cols;
    const candRow = sel.worldRow;
    const overlapsAt = (c: number, r: number) =>
      cur.rooms.some(
        (other) =>
          c < other.worldCol + other.level.cols &&
          c + copyLvl.cols > other.worldCol &&
          r < other.worldRow + other.level.rows &&
          r + copyLvl.rows > other.worldRow
      );
    while (overlapsAt(candCol, candRow)) {
      candCol += 6;
    }

    commitWorldChange({
      ...cur,
      rooms: [...cur.rooms, { level: copyLvl, worldCol: candCol, worldRow: candRow }],
      updatedAt: Date.now(),
    });
    setHasSelection(true);
    onSelectRoom(newId, false);
    flash(isDuplicate ? `Dupliqué → "${copyLvl.name}"` : `Collé → "${copyLvl.name}"`);
  };

  const handlePasteRoom = () => {
    if (!copiedRoomRef.current) {
      flash('Copie d’abord une salle avec Ctrl+C');
      return;
    }
    pasteRoomFrom(copiedRoomRef.current, false);
  };

  const handleDuplicateRoom = () => {
    const cur = worldRef.current;
    const sel = cur.rooms.find((r) => r.level.id === selectedIdRef.current) ?? cur.rooms[0];
    if (!sel) return;
    pasteRoomFrom(sel, true);
  };

  const handleSyncBorders = () => {
    // 1. Seal orphaned openings into the void, 2. align partial borders & thin inner walls,
    // 3. carve passages cleanly for unconnected touching rooms
    const report = syncWorldBordersDetailed(worldRef.current, selectedRoom?.level.id, true);
    if (report.syncedCells === 0 && report.carvedSeams === 0 && report.closedOrphans === 0) {
      flash(
        report.touchingSeams === 0
          ? 'Aucune bordure à modifier (approche deux salles dans l’Atlas)'
          : `Bordures déjà propres (${report.touchingSeams} jonction(s))`
      );
      return;
    }
    commitWorldChange(report.world);
    const parts: string[] = [];
    if (report.syncedCells > 0) parts.push(`${report.syncedCells} alignée(s)`);
    if (report.carvedSeams > 0) parts.push(`${report.carvedSeams} passage(s) percé(s)`);
    if (report.closedOrphans > 0) parts.push(`${report.closedOrphans} bord(s) orphelin(s) refermé(s)`);
    flash(`Sync OK : ${parts.join(' · ')}`);
  };

  const handleDeleteRoom = (roomId: string) => {
    const cur = worldRef.current;
    if (cur.rooms.length <= 1) {
      flash('Impossible de supprimer la dernière zone');
      return;
    }
    const remaining = cur.rooms.filter((r) => r.level.id !== roomId);
    const nextStart = cur.startRoomId === roomId ? remaining[0].level.id : cur.startRoomId;
    const closed = closeOrphanedBorders({ ...cur, startRoomId: nextStart, rooms: remaining, updatedAt: Date.now() });
    commitWorldChange(closed.world);
    onSelectRoom(nextStart, false);
    flash(
      closed.closedOrphans > 0
        ? `Zone supprimée · ${closed.closedOrphans} bord(s) voisin(s) refermé(s)`
        : 'Zone supprimée (Ctrl+Z pour annuler)'
    );
  };

  const handleImportSector = () => {
    const allPool = [...CAMPAIGN_LEVELS, ...customLevels];
    const src = allPool.find((l) => l.id === importChoice);
    if (!src) return;
    const res = importLevelIntoWorld(world, src);
    commitWorldChange(res.world);
    setHasSelection(true);
    onSelectRoom(res.roomId, false);
    flash(`Importé "${src.name}" — glisse-le contre un voisin !`);
  };

  const handleCreateIsolatedRoom = () => {
    const id = nextEntityId('room');
    const maxRight = world.rooms.reduce((m, r) => Math.max(m, r.worldCol + r.level.cols), 0);
    const preset = ROOM_SHAPE_PRESETS.find((p) => p.id === shapePreset) ?? ROOM_SHAPE_PRESETS[0];
    const room = createWorldRoomLevel(id, `Zone ${world.rooms.length + 1}`, selectedRoom?.level.zone ?? 0, preset.cols, preset.rows);
    commitWorldChange({
      ...world,
      rooms: [...world.rooms, { level: room, worldCol: maxRight + 6, worldRow: 0 }],
      updatedAt: Date.now(),
    });
    setHasSelection(true);
    onSelectRoom(id, false);
    flash('Nouvelle zone créée sur l’Atlas');
  };

  // Atlas Keyboard Shortcuts: Ctrl+C, Ctrl+V, Ctrl+D, Ctrl+Z, Ctrl+Y, Delete, Arrow keys, +/- Zoom, 0 Fit, Space Pan
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (jsonModalOpen || previewCutscene) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePanHeld(true);
        return;
      }

      const key = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (key === 'z') {
          e.preventDefault();
          if (e.shiftKey) handleAtlasRedo();
          else handleAtlasUndo();
        } else if (key === 'y') {
          e.preventDefault();
          handleAtlasRedo();
        } else if (key === 'c') {
          e.preventDefault();
          handleCopyRoom();
        } else if (key === 'v') {
          e.preventDefault();
          handlePasteRoom();
        } else if (key === 'd') {
          e.preventDefault();
          handleDuplicateRoom();
        }
        return;
      }

      const step = e.shiftKey ? 4 : 1;
      if (e.key === 'ArrowLeft') { e.preventDefault(); handleNudgeRoom(-step, 0); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); handleNudgeRoom(step, 0); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); handleNudgeRoom(0, -step); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); handleNudgeRoom(0, step); }
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (selectedIdRef.current) handleDeleteRoom(selectedIdRef.current);
      } else if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        zoomAtPoint(1.18);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        zoomAtPoint(1 / 1.18);
      } else if (e.key === '0') {
        e.preventDefault();
        fitAtlasView();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePanHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jsonModalOpen, previewCutscene]);

  const handleUploadMedia = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      for (const f of Array.from(files)) {
        await saveCutsceneMediaFile(f);
      }
      const next = await listCutsceneMedia();
      setMediaItems(next);
      flash(`${files.length} média(s) importé(s) dans la bibliothèque`);
    } catch {
      flash('Impossible de sauvegarder ce fichier média');
    }
  };

  const cutscenes = world.cutscenes ?? [];
  const activeCutscene = cutscenes.find((c) => c.id === selectedCutsceneId) ?? cutscenes[0] ?? null;

  const updateCutscene = (updated: CutsceneSequence) => {
    onChangeWorld({
      ...world,
      cutscenes: cutscenes.map((c) => (c.id === updated.id ? updated : c)),
      updatedAt: Date.now(),
    });
  };

  const handleAddCutscene = (preset: 'cinema' | 'video' | 'storyboard' = 'cinema') => {
    const id = `cs_${Date.now().toString(36)}`;
    let seq: CutsceneSequence;
    if (preset === 'video') {
      const firstVid = mediaItems.find((m) => m.kind === 'video');
      seq = {
        id,
        title: `Cinématique Vidéo ${cutscenes.length + 1}`,
        steps: [
          {
            id: nextEntityId('step'),
            type: 'media_video',
            title: 'Cinématique',
            mediaId: firstVid?.id,
            caption: '',
          },
        ],
      };
    } else if (preset === 'storyboard') {
      const firstImg = mediaItems.find((m) => m.kind === 'image');
      seq = {
        id,
        title: `Storyboard ${cutscenes.length + 1}`,
        steps: [
          {
            id: nextEntityId('step'),
            type: 'media_image',
            title: 'Plan 01',
            mediaId: firstImg?.id,
            durationSec: 4.0,
            pan: 'zoom_in',
            caption: 'Illustration narrative...',
          },
        ],
      };
    } else {
      seq = {
        id,
        title: `Scène ${cutscenes.length + 1}`,
        steps: [
          {
            id: nextEntityId('step'),
            type: 'title_card',
            kicker: 'CHAPITRE',
            title: selectedRoom?.level.name ?? 'NOUVELLE ZONE',
            zone: selectedRoom?.level.zone ?? 0,
            durationSec: 1.8,
          },
          {
            id: nextEntityId('step'),
            type: 'camera',
            col: Math.round((selectedRoom?.level.cols ?? 30) * 0.5),
            row: Math.round((selectedRoom?.level.rows ?? 14) * 0.5),
            zoom: 1.25,
            durationSec: 0.9,
            holdSec: 0.3,
          },
          {
            id: nextEntityId('step'),
            type: 'actor',
            action: 'walk',
            targetCol: 8,
            facing: 1,
            durationSec: 0.8,
          },
          {
            id: nextEntityId('step'),
            type: 'dialogue',
            speaker: 'ai',
            name: 'STATION AI',
            mood: 'calm',
            text: 'Nouvelle séquence cinématique prête.',
          },
        ],
      };
    }
    onChangeWorld({ ...world, cutscenes: [...cutscenes, seq], updatedAt: Date.now() });
    setSelectedCutsceneId(id);
  };

  const handleAddStep = (type: CutsceneStep['type']) => {
    if (!activeCutscene) return;
    const id = nextEntityId('step');
    let step: CutsceneStep;
    if (type === 'dialogue') {
      step = { id, type: 'dialogue', speaker: 'nova', name: 'NOVA-09', mood: 'calm', text: 'Réplique...' };
    } else if (type === 'camera') {
      step = { id, type: 'camera', col: 16, row: 7, zoom: 1.25, durationSec: 0.9, holdSec: 0.25 };
    } else if (type === 'actor') {
      step = { id, type: 'actor', action: 'walk', targetCol: 10, facing: 1, durationSec: 0.8 };
    } else if (type === 'title_card') {
      step = { id, type: 'title_card', kicker: 'ZONE', title: selectedRoom?.level.name ?? 'SECTEUR', zone: selectedRoom?.level.zone ?? 0, durationSec: 2.0 };
    } else if (type === 'media_video') {
      const firstVid = mediaItems.find((m) => m.kind === 'video');
      step = { id, type: 'media_video', title: 'Séquence Vidéo', mediaId: firstVid?.id, caption: '' };
    } else if (type === 'media_image') {
      const firstImg = mediaItems.find((m) => m.kind === 'image');
      step = { id, type: 'media_image', title: 'Illustration CG', mediaId: firstImg?.id, durationSec: 3.5, pan: 'zoom_in', caption: '' };
    } else if (type === 'fx') {
      step = { id, type: 'fx', effect: 'shake', durationSec: 0.35 };
    } else {
      step = { id, type: 'wait', durationSec: 0.7 };
    }
    updateCutscene({ ...activeCutscene, steps: [...activeCutscene.steps, step] });
  };

  const updateStepAt = (idx: number, nextStep: CutsceneStep) => {
    if (!activeCutscene) return;
    updateCutscene({
      ...activeCutscene,
      steps: activeCutscene.steps.map((s, i) => (i === idx ? nextStep : s)),
    });
  };

  return (
    <div className="flex-1 flex min-h-0 bg-[#070b18] relative">
      {/* MAIN CONTINUOUS ARCHITECT CANVAS */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="min-h-11 px-2.5 py-1.5 bg-[#0b1024] border-b border-[#25305c] flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="text-[10.5px] font-mono-tabular uppercase tracking-wider text-[#8affc8] shrink-0">Monde :</span>
            <input
              type="text"
              value={world.name}
              maxLength={44}
              onChange={(e) => onChangeWorld({ ...world, name: e.target.value })}
              className="min-w-[110px] w-32 h-7 px-2 rounded bg-[#070b18] border border-[#2d3869] text-xs font-display font-bold text-white focus:outline-none focus:border-[#8affc8]"
            />
            <div className="flex items-center gap-0.5 bg-[#080d1f] p-0.5 rounded border border-[#25305c]">
              <button
                type="button"
                title="Annuler (Ctrl+Z)"
                disabled={historyCounts.past === 0}
                onClick={handleAtlasUndo}
                className="w-6 h-6 flex items-center justify-center rounded text-[#c9d8f8] hover:bg-[#19244a] hover:text-white disabled:opacity-30 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Rétablir (Ctrl+Y)"
                disabled={historyCounts.future === 0}
                onClick={handleAtlasRedo}
                className="w-6 h-6 flex items-center justify-center rounded text-[#c9d8f8] hover:bg-[#19244a] hover:text-white disabled:opacity-30 cursor-pointer"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <span className="w-px h-4 bg-[#25305c] mx-0.5" />
              <button
                type="button"
                title="Copier la salle (Ctrl+C)"
                onClick={handleCopyRoom}
                className="w-6 h-6 flex items-center justify-center rounded text-[#c9d8f8] hover:bg-[#19244a] hover:text-[#8affc8] cursor-pointer"
              >
                <ClipboardCopy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Coller la salle (Ctrl+V)"
                disabled={!hasClipboard}
                onClick={handlePasteRoom}
                className="w-6 h-6 flex items-center justify-center rounded text-[#c9d8f8] hover:bg-[#19244a] hover:text-[#8affc8] disabled:opacity-30 cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Dupliquer la salle (Ctrl+D)"
                onClick={handleDuplicateRoom}
                className="w-6 h-6 flex items-center justify-center rounded text-[#c9d8f8] hover:bg-[#19244a] hover:text-[#8affc8] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-0.5 bg-[#080d1f] p-0.5 rounded border border-[#25305c]">
              <button
                type="button"
                title="Dézoomer (-)"
                onClick={() => zoomAtPoint(1 / 1.18)}
                className="w-6 h-6 flex items-center justify-center rounded text-[#c9d8f8] hover:bg-[#19244a] hover:text-white cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-1 text-[10px] font-mono-tabular text-[#b8c8ee] min-w-[36px] text-center">
                {Math.round(atlasZoom * 100)}%
              </span>
              <button
                type="button"
                title="Zoomer (+)"
                onClick={() => zoomAtPoint(1.18)}
                className="w-6 h-6 flex items-center justify-center rounded text-[#c9d8f8] hover:bg-[#19244a] hover:text-white cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Tout cadrer (0)"
                onClick={fitAtlasView}
                className="w-6 h-6 flex items-center justify-center rounded text-[#8affc8] hover:bg-[#19244a] cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-0.5 bg-[#080d1f] p-0.5 rounded border border-[#25305c]">
              <button
                type="button"
                title="Afficher les vrais blocs et entités du jeu dans l’Atlas"
                onClick={() => setAtlasViewMode('game')}
                className={`h-6 px-1.5 rounded text-[10px] font-mono-tabular cursor-pointer ${
                  atlasViewMode === 'game' ? 'bg-[#8affc8] text-[#07131e] font-bold' : 'text-[#9bb0dc] hover:text-white'
                }`}
              >
                Vue Jeu
              </button>
              <button
                type="button"
                title="Afficher le schéma simplifié (plan)"
                onClick={() => setAtlasViewMode('blueprint')}
                className={`h-6 px-1.5 rounded text-[10px] font-mono-tabular cursor-pointer ${
                  atlasViewMode === 'blueprint' ? 'bg-[#8affc8] text-[#07131e] font-bold' : 'text-[#9bb0dc] hover:text-white'
                }`}
              >
                Plan
              </button>
            </div>

            <div className="flex items-center gap-0.5 bg-[#080d1f] p-0.5 rounded border border-[#25305c]">
              <button
                type="button"
                title="Afficher / masquer les noms des zones"
                onClick={() => setShowRoomNames((v) => !v)}
                className={`h-6 px-1.5 rounded text-[10px] font-mono-tabular cursor-pointer ${
                  showRoomNames ? 'bg-[#193052] text-[#8affc8] font-bold border border-[#38f9d7]/40' : 'text-[#7384b0] hover:text-white'
                }`}
              >
                Noms
              </button>
              <button
                type="button"
                title="Afficher / masquer les traits verts de jonction entre zones"
                onClick={() => setShowSeamLinks((v) => !v)}
                className={`h-6 px-1.5 rounded text-[10px] font-mono-tabular cursor-pointer ${
                  showSeamLinks ? 'bg-[#193052] text-[#38f9d7] font-bold border border-[#38f9d7]/40' : 'text-[#7384b0] hover:text-white'
                }`}
              >
                Liens
              </button>
              <button
                type="button"
                title="Calculer et tracer le chemin optimal (pouvoirs + clés + boss → sortie)"
                onClick={() => setShowOptimalRoute((v) => !v)}
                className={`inline-flex items-center gap-1 h-6 px-1.5 rounded text-[10px] font-mono-tabular cursor-pointer ${
                  showOptimalRoute ? 'bg-[#2f230e] text-[#ffd166] font-bold border border-[#ffd166]/60' : 'text-[#7384b0] hover:text-white'
                }`}
              >
                <Route className="w-3 h-3" />
                Route
              </button>
            </div>

            <button
              type="button"
              onClick={handleCreateIsolatedRoom}
              className="inline-flex items-center gap-1 h-7 px-2 rounded bg-[#141f42] border border-[#384785] text-[11px] font-display font-semibold text-[#d7e6ff] hover:border-[#8affc8] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Zone
            </button>
            <button
              type="button"
              title="Charger le Chapitre I (16 salles, 6 biomes, boss & énigmes)"
              onClick={() => {
                const preset = createGrandWorld();
                commitWorldChange(preset);
                onSelectRoom(preset.startRoomId, false);
                flash('Chapitre I "Orbital Citadel (16 Zones)" chargé !');
                window.requestAnimationFrame(() => fitAtlasView());
              }}
              className="inline-flex items-center gap-1 h-7 px-2 rounded bg-[#13293f] border border-[#38f9d7]/60 text-[11px] font-display font-semibold text-[#8affc8] hover:border-[#8affc8] hover:bg-[#193654] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3 h-3" />
              Chap. 1 (16)
            </button>
            <button
              type="button"
              title="Charger le Chapitre II : Labyrinthe d’Obsidienne (36 salles · énigmes haut niveau · sans gravité inversée)"
              onClick={() => {
                const preset = createChapterTwoWorld();
                commitWorldChange(preset);
                onSelectRoom(preset.startRoomId, false);
                flash('Chapitre II "Labyrinthe d’Obsidienne (36 Zones · Sans Gravité [F])" chargé !');
                window.requestAnimationFrame(() => fitAtlasView());
              }}
              className="inline-flex items-center gap-1 h-7 px-2 rounded bg-[#27183d] border border-[#c08bff]/70 text-[11px] font-display font-bold text-[#e2c6ff] hover:border-[#e2c6ff] hover:bg-[#352052] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3 h-3 text-[#ffd166]" />
              Chap. 2 (36)
            </button>
            <button
              type="button"
              title="Charger le Chapitre III : L’Ascension de Titane (16 salles · plateforme difficile linéaire · sans gravité inversée)"
              onClick={() => {
                const preset = createChapterThreeWorld();
                commitWorldChange(preset);
                onSelectRoom(preset.startRoomId, false);
                flash('Chapitre III "L’Ascension de Titane (16 Zones · Plateforme Pure · Sans Gravité [F])" chargé !');
                window.requestAnimationFrame(() => fitAtlasView());
              }}
              className="inline-flex items-center gap-1 h-7 px-2 rounded bg-[#382112] border border-[#ff9f43]/70 text-[11px] font-display font-bold text-[#ffd166] hover:border-[#ffd166] hover:bg-[#4a2b17] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3 h-3 text-[#ff9f43]" />
              Chap. 3 (16)
            </button>
            <button
              type="button"
              title="Charger le Chapitre IV : Réseau Tesla (12 écrans compacts haute précision · Conducteur Tesla + Mémoire Cinétique uniquement)"
              onClick={() => {
                const preset = createChapterFourWorld();
                commitWorldChange(preset);
                onSelectRoom(preset.startRoomId, false);
                flash('Chapitre IV "Réseau Tesla (12 Écrans Compacts · Tesla + Mémoire Cinétique)" chargé !');
                window.requestAnimationFrame(() => fitAtlasView());
              }}
              className="inline-flex items-center gap-1 h-7 px-2 rounded bg-[#0b2d3c] border border-[#38f9d7]/75 text-[11px] font-display font-bold text-[#5cebff] hover:border-[#8affc8] hover:bg-[#103d52] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3 h-3 text-[#38f9d7]" />
              Chap. 4 (12)
            </button>
            <button
              type="button"
              title="Charger le Chapitre V : Zéro Absolu (24 écrans sur 3 niveaux · Pistons Cryo + Surf Laser Cryo + Ancrage Temporel [T])"
              onClick={() => {
                const preset = createChapterFiveWorld();
                commitWorldChange(preset);
                onSelectRoom(preset.startRoomId, false);
                flash('Chapitre V "Zéro Absolu (24 Écrans · Cryo × Chrono)" chargé !');
                window.requestAnimationFrame(() => fitAtlasView());
              }}
              className="inline-flex items-center gap-1 h-7 px-2 rounded bg-[#102446] border border-[#60a5fa]/80 text-[11px] font-display font-bold text-[#93c5fd] hover:border-[#bae6fd] hover:bg-[#173363] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3 h-3 text-[#7dd3fc]" />
              Chap. 5 (24)
            </button>
            <button
              type="button"
              title="Charger le petit monde de départ (3 salles)"
              onClick={() => {
                const starter = createStarterWorld();
                commitWorldChange(starter);
                onSelectRoom(starter.startRoomId, false);
                flash('Modèle "Starter (3 Zones)" chargé');
                window.requestAnimationFrame(() => fitAtlasView());
              }}
              className="inline-flex items-center gap-1 h-7 px-1.5 rounded bg-[#111936] border border-[#2f3d73] text-[10px] font-mono-tabular text-[#a9bce8] hover:border-[#8affc8] hover:text-white cursor-pointer whitespace-nowrap shrink-0"
            >
              Starter (3)
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setJsonText(serializeWorldJson(world));
                setJsonError(null);
                setJsonModalOpen(true);
              }}
              className="inline-flex items-center gap-1 h-7 px-2 rounded bg-[#131b3a] border border-[#324078] text-[11px] font-mono-tabular text-[#c9d8f8] hover:border-[#8affc8] cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5" />
              JSON
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveWorld();
                flash('Monde sauvegardé dans la bibliothèque');
              }}
              className="inline-flex items-center gap-1 h-7 px-2 rounded bg-[#16254a] border border-[#4b59a5] text-[11px] font-display font-bold text-white hover:border-[#8affc8] cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Sauvegarder
            </button>
            <button
              type="button"
              onClick={() => onPlayWorldFrom(world.startRoomId)}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-[#8affc8] text-[#07131e] text-[11px] font-display font-bold uppercase tracking-wider hover:bg-[#a6ffd6] cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Play World
            </button>
          </div>
        </div>

        {/* Interactive Free-Pan & Zoom Carved Silhouette Map */}
        <div
          ref={viewportElRef}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            // Left click on empty background, Middle click, Right click, or Space+Click => Camera Pan (or deselect on clean left click!)
            if (e.button === 0 || e.button === 1 || e.button === 2) {
              panDragRef.current = {
                startClientX: e.clientX,
                startClientY: e.clientY,
                origPanX: panRef.current.x,
                origPanY: panRef.current.y,
                button: e.button,
                movedPan: false,
              };
            }
          }}
          onPointerMove={(e) => {
            const pDrag = panDragRef.current;
            if (pDrag) {
              const dx = e.clientX - pDrag.startClientX;
              const dy = e.clientY - pDrag.startClientY;
              if (Math.hypot(dx, dy) > 4) pDrag.movedPan = true;
              setPan({
                x: Math.round(pDrag.origPanX + dx),
                y: Math.round(pDrag.origPanY + dy),
              });
              return;
            }
            const drag = dragRoomRef.current;
            if (!drag) return;
            const room = world.rooms.find((r) => r.level.id === drag.roomId);
            if (!room) return;
            const dCol = (e.clientX - drag.startClientX) / pxPerTile;
            const dRow = (e.clientY - drag.startClientY) / pxPerTile;
            const snapped = snapDraggedCoords(room, drag.origCol + dCol, drag.origRow + dRow);
            if (snapped.col !== room.worldCol || snapped.row !== room.worldRow) {
              drag.moved = true;
              onChangeWorld({
                ...world,
                rooms: world.rooms.map((r) =>
                  r.level.id === drag.roomId ? { ...r, worldCol: snapped.col, worldRow: snapped.row } : r
                ),
                updatedAt: Date.now(),
              });
            }
          }}
          onPointerUp={() => {
            const pDrag = panDragRef.current;
            panDragRef.current = null;
            if (pDrag && !pDrag.movedPan && pDrag.button === 0) {
              setHasSelection(false);
            }
            const drag = dragRoomRef.current;
            if (drag && drag.moved) {
              pastRef.current.push(drag.startWorldSnap);
              if (pastRef.current.length > 40) pastRef.current.shift();
              futureRef.current = [];
              setHistoryCounts({ past: pastRef.current.length, future: 0 });
              // Automatically seal any borders that became orphaned into empty void after moving the room
              const closed = closeOrphanedBorders(worldRef.current);
              if (closed.closedOrphans > 0) {
                onChangeWorld(closed.world);
                flash(`${closed.closedOrphans} bord(s) orphelin(s) refermé(s)`);
              }
            }
            dragRoomRef.current = null;
          }}
          style={{
            backgroundImage: `radial-gradient(circle_at_30%_30%,#101936_0%,#060916_75%), linear-gradient(to right, rgba(75,89,165,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(75,89,165,0.08) 1px, transparent 1px)`,
            backgroundSize: `100% 100%, ${Math.max(12, 10 * pxPerTile)}px ${Math.max(12, 10 * pxPerTile)}px, ${Math.max(12, 10 * pxPerTile)}px ${Math.max(12, 10 * pxPerTile)}px`,
            backgroundPosition: `0 0, ${pan.x}px ${pan.y}px, ${pan.x}px ${pan.y}px`,
          }}
          className={`flex-1 overflow-hidden relative bg-[#060916] ${spacePanHeld ? 'cursor-grab' : 'cursor-default'}`}
        >
          {/* Shared Seamless Opening Seam Glows & Blocked Seam Warnings */}
          {showSeamLinks && (
          <svg className="absolute inset-0 pointer-events-none z-20 w-full h-full overflow-visible">
            {connections.map((sp) => {
              const x = toCanvasX(sp.globalCol0);
              const y = toCanvasY(sp.globalRow0);
              const blocksOnly = sp.openCount === 0 && sp.oneSidedCount > 0;
              if (blocksOnly) {
                if (sp.sideOnA === 'right') {
                  return (
                    <line
                      key={sp.key}
                      x1={x}
                      y1={y}
                      x2={x}
                      y2={y + sp.oneSidedCount * pxPerTile}
                      stroke="#ff4b6e"
                      strokeWidth={3.5}
                      strokeDasharray="5 3"
                    />
                  );
                }
                return (
                  <line
                    key={sp.key}
                    x1={x}
                    y1={y}
                    x2={x + sp.oneSidedCount * pxPerTile}
                    y2={y}
                    stroke="#ff4b6e"
                    strokeWidth={3.5}
                    strokeDasharray="5 3"
                  />
                );
              }
              if (sp.openCount === 0) return null;
              if (sp.sideOnA === 'right') {
                return <rect key={sp.key} x={x - 3} y={y} width={6} height={sp.openCount * pxPerTile} rx={2} fill="#38f9d7" />;
              }
              return <rect key={sp.key} x={x} y={y - 3} width={sp.openCount * pxPerTile} height={6} rx={2} fill="#38f9d7" />;
            })}
          </svg>
          )}

          {world.rooms.map((room) => {
            const rx = toCanvasX(room.worldCol);
            const ry = toCanvasY(room.worldRow);
            const rw = room.level.cols * pxPerTile;
            const rh = room.level.rows * pxPerTile;
            const isSelected = selectedRoom?.level.id === room.level.id;
            const isStart = world.startRoomId === room.level.id;
            const theme = ZONES[room.level.zone];
            const sig = roomSignatures.get(room.level.id) ?? room.level.id;
            const inView =
              viewportSize.w === 0 ||
              (rx + rw >= -220 && rx <= viewportSize.w + 220 && ry + rh >= -220 && ry <= viewportSize.h + 220);

            return (
              <div
                key={room.level.id}
                style={{ left: rx, top: ry, width: rw, height: rh, backgroundColor: theme.voidDeep }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  // Right click, Middle click, or Space+Click on room pans camera cleanly!
                  if (e.button === 1 || e.button === 2 || spacePanHeld) {
                    panDragRef.current = {
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origPanX: panRef.current.x,
                      origPanY: panRef.current.y,
                      button: e.button,
                      movedPan: true,
                    };
                    return;
                  }
                  setHasSelection(true);
                  onSelectRoom(room.level.id, false);
                  dragRoomRef.current = {
                    roomId: room.level.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origCol: room.worldCol,
                    origRow: room.worldRow,
                    startWorldSnap: cloneWorld(worldRef.current),
                    moved: false,
                  };
                }}
                onDoubleClick={() => onSelectRoom(room.level.id, true)}
                className={`absolute rounded-sm border cursor-grab active:cursor-grabbing select-none overflow-visible ${
                  isSelected ? 'border-[#8affc8] ring-2 ring-[#8affc8]/40 z-10' : 'border-[#27335e] hover:border-[#6276c9]'
                }`}
              >
                {inView ? (
                  atlasViewMode === 'game' && previewRendererRef.current ? (
                    <RoomLiveGamePreview
                      renderer={previewRendererRef.current}
                      level={room.level}
                      sig={sig}
                      priority={isSelected || isStart}
                    />
                  ) : (
                    <RoomCarvedBlueprint level={room.level} selected={isSelected} sig={sig} />
                  )
                ) : null}

                {showRoomNames && (
                <div className="absolute -top-6 left-0 right-0 flex items-center justify-between gap-1 pointer-events-none">
                  <span
                    className="px-1.5 py-0.5 rounded bg-[#070b18]/92 text-[9.5px] font-mono-tabular font-bold text-white truncate max-w-[82%]"
                    style={{ borderLeft: `3px solid ${theme.accent}` }}
                  >
                    {room.level.name}
                  </span>
                  {isStart && (
                    <span className="px-1 py-0.5 rounded bg-[#8affc8] text-[#07131e] text-[8px] font-mono-tabular font-bold">
                      START
                    </span>
                  )}
                </div>
                )}

                {isSelected && (
                  <>
                    <button
                      type="button"
                      title="Ajouter salle connectée au Nord"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => handleQuickAddAdjacent('top')}
                      className="absolute -top-4 left-1/2 -translate-x-1/2 px-2 h-5 rounded-full bg-[#132944] border border-[#38f9d7] text-[10px] font-mono-tabular text-[#38f9d7] hover:bg-[#38f9d7] hover:text-[#07131e] cursor-pointer shadow z-30"
                    >
                      +N
                    </button>
                    <button
                      type="button"
                      title="Ajouter salle connectée au Sud"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => handleQuickAddAdjacent('bottom')}
                      className="absolute -bottom-4 left-1/2 -translate-x-1/2 px-2 h-5 rounded-full bg-[#132944] border border-[#38f9d7] text-[10px] font-mono-tabular text-[#38f9d7] hover:bg-[#38f9d7] hover:text-[#07131e] cursor-pointer shadow z-30"
                    >
                      +S
                    </button>
                    <button
                      type="button"
                      title="Ajouter salle connectée à l’Ouest"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => handleQuickAddAdjacent('left')}
                      className="absolute top-1/2 -left-4 -translate-y-1/2 w-7 h-6 rounded-full bg-[#132944] border border-[#38f9d7] text-[10px] font-mono-tabular text-[#38f9d7] hover:bg-[#38f9d7] hover:text-[#07131e] cursor-pointer shadow z-30"
                    >
                      +W
                    </button>
                    <button
                      type="button"
                      title="Ajouter salle connectée à l’Est"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => handleQuickAddAdjacent('right')}
                      className="absolute top-1/2 -right-4 -translate-y-1/2 w-7 h-6 rounded-full bg-[#132944] border border-[#38f9d7] text-[10px] font-mono-tabular text-[#38f9d7] hover:bg-[#38f9d7] hover:text-[#07131e] cursor-pointer shadow z-30"
                    >
                      +E
                    </button>
                  </>
                )}
              </div>
            );
          })}

          {/* Optimal Route Progression Overlay */}
          {showOptimalRoute && optimalPath && optimalPath.reachable && optimalPath.waypoints.length > 1 && (
            <svg className="absolute inset-0 pointer-events-none z-[25] w-full h-full overflow-visible">
              <defs>
                <linearGradient id="atlasOptimalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#8affc8" />
                  <stop offset="50%" stopColor="#ffd166" />
                  <stop offset="100%" stopColor="#ff4b6e" />
                </linearGradient>
                <marker
                  id="atlasOptimalArrow"
                  viewBox="0 0 10 10"
                  refX="7"
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#ffd166" />
                </marker>
              </defs>
              {/* Soft glow backdrop path */}
              <polyline
                fill="none"
                stroke="rgba(255, 209, 102, 0.28)"
                strokeWidth={Math.max(5, pxPerTile * 1.15)}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={optimalPath.waypoints
                  .map((p) => `${toCanvasX(p.globalCol).toFixed(1)},${toCanvasY(p.globalRow).toFixed(1)}`)
                  .join(' ')}
              />
              {/* Crisp optimal path trajectory */}
              <polyline
                fill="none"
                stroke="url(#atlasOptimalGrad)"
                strokeWidth={Math.max(2.2, pxPerTile * 0.45)}
                strokeDasharray="7 4"
                strokeLinecap="round"
                strokeLinejoin="round"
                markerEnd="url(#atlasOptimalArrow)"
                points={optimalPath.waypoints
                  .map((p) => `${toCanvasX(p.globalCol).toFixed(1)},${toCanvasY(p.globalRow).toFixed(1)}`)
                  .join(' ')}
              />
              {/* Step order badges & ability unlock tags */}
              {optimalPath.steps.map((st) => {
                const sx = toCanvasX(st.globalCol);
                const sy = toCanvasY(st.globalRow);
                const badgeFill =
                  st.action === 'start'
                    ? '#8affc8'
                    : st.action === 'pickup'
                    ? '#c08bff'
                    : st.action === 'key'
                    ? '#ffd166'
                    : st.action === 'boss' || st.action === 'exit'
                    ? '#ff3e7f'
                    : '#ffd166';
                const badgeText = st.action === 'start' || st.action === 'traverse' || st.action === 'key' ? '#07131e' : '#ffffff';
                const shortAbility = st.abilityKey ? ABILITY_LABELS[st.abilityKey].title : null;
                const tagText =
                  st.action === 'start'
                    ? 'DÉPART'
                    : st.action === 'pickup' && shortAbility
                    ? `+ ${shortAbility}`
                    : st.action === 'key'
                    ? '+ Clé'
                    : st.action === 'boss'
                    ? 'BOSS'
                    : st.action === 'exit'
                    ? 'SORTIE'
                    : null;
                return (
                  <g key={`${st.order}_${st.roomId}`}>
                    <circle
                      cx={sx}
                      cy={sy}
                      r={9}
                      fill={badgeFill}
                      stroke="#070b18"
                      strokeWidth={2}
                    />
                    <text
                      x={sx}
                      y={sy + 3.2}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="800"
                      fontFamily="monospace"
                      fill={badgeText}
                    >
                      {st.order}
                    </text>
                    {tagText && (
                      <g transform={`translate(${sx}, ${sy + 18})`}>
                        <rect
                          x={-(tagText.length * 3.1 + 6)}
                          y={-7}
                          width={tagText.length * 6.2 + 12}
                          height={13}
                          rx={3}
                          fill="rgba(7, 11, 24, 0.94)"
                          stroke={badgeFill}
                          strokeWidth={1}
                        />
                        <text
                          x={0}
                          y={2.5}
                          textAnchor="middle"
                          fontSize="8"
                          fontWeight="700"
                          fontFamily="monospace"
                          fill={badgeFill}
                        >
                          {tagText}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
          )}

          {/* Optimal Route Summary & Clickable Step Navigator */}
          {showOptimalRoute && optimalPath && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-3 left-3 right-3 z-30 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#080d1f]/95 border border-[#ffd166]/60 shadow-xl overflow-x-auto"
            >
              {optimalPath.reachable ? (
                <>
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono-tabular font-bold text-[#ffd166] shrink-0">
                    <Route className="w-3.5 h-3.5" />
                    OPTIMAL ({optimalPath.steps.length} étapes · ~{optimalPath.totalTiles} tuiles) :
                  </span>
                  <div className="flex items-center gap-1">
                    {optimalPath.steps.map((st, idx) => (
                      <React.Fragment key={`${st.order}_${st.roomId}`}>
                        {idx > 0 && <span className="text-[#5e6fa3] text-[10px]">→</span>}
                        <button
                          type="button"
                          onClick={() => {
                            setHasSelection(true);
                            onSelectRoom(st.roomId, false);
                            const el = viewportElRef.current;
                            if (el) {
                              const rect = el.getBoundingClientRect();
                              setPan({
                                x: Math.round(rect.width * 0.5 - st.globalCol * pxPerTile),
                                y: Math.round(rect.height * 0.5 - st.globalRow * pxPerTile),
                              });
                            }
                          }}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular whitespace-nowrap cursor-pointer border transition-colors ${
                            currentRoomId === st.roomId
                              ? 'bg-[#ffd166] text-[#07131e] border-[#ffd166] font-bold'
                              : 'bg-[#121c3c] text-[#dce8ff] border-[#2d3b6f] hover:border-[#ffd166]'
                          }`}
                        >
                          {st.order}. {st.roomName.replace(/^[^—]+—\s*/, '')}
                          {st.abilityKey ? ` [${ABILITY_LABELS[st.abilityKey].title}]` : st.action === 'key' ? ' [Clé]' : st.action === 'boss' ? ' [Boss]' : st.action === 'exit' ? ' [Exit]' : ''}
                        </button>
                      </React.Fragment>
                    ))}
                  </div>
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-tabular text-[#ff6a98]">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {optimalPath.reason || 'Sortie actuellement inaccessible'}
                </span>
              )}
            </div>
          )}

          {notice && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-md bg-[#0b1024]/95 border border-[#8affc8] text-xs font-mono-tabular text-[#effff8] shadow-lg pointer-events-none z-30">
              {notice}
            </div>
          )}
        </div>

        {/* Bottom Validation & Controls Hint Strip */}
        <div className="h-8 px-3 bg-[#0b1024] border-t border-[#25305c] flex items-center justify-between gap-3 text-[11px] font-mono-tabular">
          <span className="text-[#8d9ec9] truncate">
            {selectedRoom ? `(${selectedRoom.worldCol}, ${selectedRoom.worldRow}) · ` : ''}
            Glisser fond/Clic droit: Caméra · Molette: Zoom · Flèches: Déplacer · Ctrl+C/V/D/Z/Y · Suppr · Double-clic: Éditer
          </span>
          {issues.length === 0 ? (
            <span className="inline-flex items-center gap-1 text-[#8affc8] shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Monde continu ({world.rooms.length} zones)
            </span>
          ) : (
            <span className={`inline-flex items-center gap-1 shrink-0 ${hasErrors ? 'text-[#ff6a98]' : 'text-[#ffd166]'}`}>
              <AlertTriangle className="w-3.5 h-3.5" />
              {issues[0].message}
            </span>
          )}
        </div>
      </div>

      {/* RIGHT STUDIO INSPECTOR */}
      <aside className="w-80 shrink-0 bg-[#0b1024] border-l border-[#25305c] flex flex-col min-h-0">
        <div className="p-2.5 border-b border-[#222c56] grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setRightTab('room')}
            className={`h-8 flex items-center justify-center gap-1.5 rounded-md text-xs font-display font-bold uppercase cursor-pointer ${
              rightTab === 'room' ? 'bg-[#1b2752] text-[#8affc8] border border-[#4b59a5]' : 'text-[#8e9fca] hover:text-white'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            Zone &amp; Carte
          </button>
          <button
            type="button"
            onClick={() => setRightTab('story')}
            className={`h-8 flex items-center justify-center gap-1.5 rounded-md text-xs font-display font-bold uppercase cursor-pointer ${
              rightTab === 'story' ? 'bg-[#1b2752] text-[#c08bff] border border-[#4b59a5]' : 'text-[#8e9fca] hover:text-white'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            Cinématiques ({cutscenes.length})
          </button>
        </div>

        {rightTab === 'room' && selectedRoom && (() => {
          const rLvl = selectedRoom.level;
          const rTheme = ZONES[rLvl.zone];
          const roomTriggers = rLvl.entities.filter((e) => e.kind === 'story_trigger');
          const enemyCount = rLvl.entities.filter(
            (e) =>
              e.kind !== 'spawn' &&
              e.kind !== 'exit' &&
              e.kind !== 'checkpoint' &&
              e.kind !== 'plate' &&
              e.kind !== 'crate' &&
              e.kind !== 'float_crate' &&
              e.kind !== 'plat_h' &&
              e.kind !== 'plat_v' &&
              e.kind !== 'plat_arc' &&
              e.kind !== 'shard' &&
              e.kind !== 'mega_shard' &&
              e.kind !== 'key' &&
              e.kind !== 'room_door' &&
              e.kind !== 'ability_pickup' &&
              e.kind !== 'story_trigger'
          ).length;
          const shardCount = rLvl.entities.filter((e) => e.kind === 'shard' || e.kind === 'mega_shard').length;
          const pickupList = rLvl.entities.filter((e) => e.kind === 'ability_pickup' && e.abilityKey);

          const updateSelectedRoomLevel = (updater: (lvl: LevelData) => LevelData, recordHistory = false) => {
            const nextWorld: WorldData = {
              ...world,
              rooms: world.rooms.map((r) => (r.level.id === rLvl.id ? { ...r, level: updater(r.level) } : r)),
              updatedAt: Date.now(),
            };
            if (recordHistory) commitWorldChange(nextWorld);
            else onChangeWorld(nextWorld);
          };

          const handleCreateCutsceneForRoom = () => {
            const csId = `cs_${Date.now().toString(36)}`;
            const sp = rLvl.entities.find((e) => e.kind === 'spawn');
            const trigCol = Math.max(1, Math.min(rLvl.cols - 2, sp ? sp.col + 2 : Math.floor(rLvl.cols * 0.25)));
            const trigRow = Math.max(1, Math.min(rLvl.rows - 2, sp ? sp.row : Math.floor(rLvl.rows * 0.6)));
            const newSeq: CutsceneSequence = {
              id: csId,
              title: `${rLvl.name.slice(0, 26)} — Scène`,
              steps: [
                {
                  id: nextEntityId('step'),
                  type: 'title_card',
                  kicker: rTheme.name,
                  title: rLvl.name,
                  subtitle: rTheme.subtitle,
                  zone: rLvl.zone,
                  durationSec: 1.9,
                },
                {
                  id: nextEntityId('step'),
                  type: 'camera',
                  col: Math.round(rLvl.cols * 0.5),
                  row: Math.round(rLvl.rows * 0.5),
                  zoom: 1.25,
                  durationSec: 0.9,
                  holdSec: 0.25,
                },
                {
                  id: nextEntityId('step'),
                  type: 'dialogue',
                  speaker: 'nova',
                  name: 'NOVA-09',
                  mood: 'calm',
                  text: `Entrée dans ${rLvl.name}...`,
                },
              ],
            };
            const nextRooms = world.rooms.map((r) =>
              r.level.id === rLvl.id
                ? {
                    ...r,
                    level: {
                      ...r.level,
                      entities: [
                        ...r.level.entities,
                        { id: nextEntityId('st'), kind: 'story_trigger' as const, col: trigCol, row: trigRow, cutsceneId: csId },
                      ],
                      updatedAt: Date.now(),
                    },
                  }
                : r
            );
            commitWorldChange({
              ...world,
              rooms: nextRooms,
              cutscenes: [...cutscenes, newSeq],
              updatedAt: Date.now(),
            });
            setSelectedCutsceneId(csId);
            setRightTab('story');
            flash(`Cinématique créée & placée dans "${rLvl.name}" (${trigCol},${trigRow})`);
          };

          const handleAttachExistingCutscene = (csId: string) => {
            if (!csId) return;
            const sp = rLvl.entities.find((e) => e.kind === 'spawn');
            const trigCol = Math.max(1, Math.min(rLvl.cols - 2, sp ? sp.col + 2 : Math.floor(rLvl.cols * 0.3)));
            const trigRow = Math.max(1, Math.min(rLvl.rows - 2, sp ? sp.row : Math.floor(rLvl.rows * 0.6)));
            updateSelectedRoomLevel(
              (lvl) => ({
                ...lvl,
                entities: [
                  ...lvl.entities,
                  { id: nextEntityId('st'), kind: 'story_trigger', col: trigCol, row: trigRow, cutsceneId: csId },
                ],
                updatedAt: Date.now(),
              }),
              true
            );
            flash(`Déclencheur lié (${trigCol},${trigRow})`);
          };

          return (
            <div className="flex-1 overflow-y-auto gp-scroll p-3.5 space-y-3.5">
              {/* ZONE PROFILE HEADER */}
              <div className="p-2.5 rounded-lg bg-[#080d1e] border border-[#253162] space-y-2">
                <div className="flex items-center justify-between text-[10px] font-mono-tabular uppercase tracking-wider text-[#90a3d1]">
                  <span>Profil de la Zone</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#121c3a] text-[#8affc8]">{rLvl.cols}×{rLvl.rows}</span>
                </div>

                <input
                  type="text"
                  value={rLvl.name}
                  maxLength={40}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateSelectedRoomLevel((lvl) => ({ ...lvl, name: val, updatedAt: Date.now() }));
                  }}
                  className="w-full h-8 px-2.5 rounded bg-[#060914] border border-[#2d3869] text-xs font-display font-bold text-white focus:outline-none focus:border-[#8affc8]"
                />

                <div className="grid grid-cols-1 gap-1.5">
                  <select
                    aria-label="Biome de la zone"
                    value={rLvl.zone}
                    onChange={(e) => {
                      const z = Number(e.target.value) as ZoneId;
                      updateSelectedRoomLevel((lvl) => ({ ...lvl, zone: z, updatedAt: Date.now() }), true);
                    }}
                    style={{ borderLeft: `4px solid ${rTheme.accent}` }}
                    className="w-full h-8 px-2 rounded bg-[#060914] border border-[#2d3869] text-xs text-white"
                  >
                    {ZONE_LIST.map((zt) => (
                      <option key={zt.id} value={zt.id}>{zt.name} — {zt.subtitle}</option>
                    ))}
                  </select>
                  <textarea
                    rows={2}
                    placeholder="Indice HUD de cette zone..."
                    value={rLvl.hint}
                    maxLength={140}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateSelectedRoomLevel((lvl) => ({ ...lvl, hint: val, updatedAt: Date.now() }));
                    }}
                    className="w-full p-1.5 rounded bg-[#060914] border border-[#2d3869] text-[10.5px] text-[#cfe0ff] focus:outline-none focus:border-[#8affc8]"
                  />
                </div>

                {/* Room Stats Chips */}
                <div className="flex flex-wrap gap-1 pt-0.5 text-[9.5px] font-mono-tabular">
                  <span className="px-1.5 py-0.5 rounded bg-[#101836] text-[#9bb0dc]">{enemyCount} Ennemi{enemyCount > 1 ? 's' : ''}</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#101836] text-[#57d2ff]">{shardCount} Shard{shardCount > 1 ? 's' : ''}</span>
                  {pickupList.map((ap) => (
                    <span key={ap.id} className="px-1.5 py-0.5 rounded bg-[#11292d] text-[#8affc8] border border-[#38f9d7]/40">
                      Mod: {ap.abilityKey}
                    </span>
                  ))}
                </div>
              </div>

              {/* PRIMARY ROOM ACTIONS */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectRoom(rLvl.id, true)}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md bg-[#8affc8] text-[#07131e] text-xs font-display font-bold uppercase cursor-pointer hover:bg-[#a6ffd6]"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    Éditer
                  </button>
                  <button
                    type="button"
                    onClick={() => onPlayWorldFrom(rLvl.id)}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md bg-[#162349] border border-[#38f9d7]/60 text-[#38f9d7] text-xs font-display font-bold uppercase cursor-pointer hover:bg-[#1e3163]"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Jouer ici
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSyncBorders}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-[#112636] border border-[#38f9d7]/60 text-[11px] font-mono-tabular text-[#38f9d7] hover:bg-[#183850] cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    Sync Bordures
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      commitWorldChange({ ...world, startRoomId: rLvl.id, updatedAt: Date.now() });
                      flash(`Départ défini : "${rLvl.name}"`);
                    }}
                    disabled={world.startRoomId === rLvl.id}
                    className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-[#131b38] border border-[#2d3869] text-[11px] font-mono-tabular text-[#d5e3ff] hover:border-[#8affc8] disabled:opacity-45 cursor-pointer"
                  >
                    <Flag className="w-3 h-3 text-[#8affc8]" />
                    Départ
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteRoom(rLvl.id)}
                    title="Supprimer cette zone"
                    className="p-1.5 rounded bg-[#2a1222] border border-[#ff3e7f]/40 text-[#ff8ab0] hover:border-[#ff3e7f] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* TOUCHING NEIGHBORS & PASSAGE CONTROL */}
              {(() => {
                const touchingNeighbors: Array<{ room: WorldRoom; side: string; openCount: number }> = [];
                for (const other of world.rooms) {
                  if (other.level.id === rLvl.id) continue;
                  const touchesRight = selectedRoom.worldCol + rLvl.cols === other.worldCol && Math.max(selectedRoom.worldRow + 1, other.worldRow + 1) <= Math.min(selectedRoom.worldRow + rLvl.rows - 2, other.worldRow + other.level.rows - 2);
                  const touchesLeft = other.worldCol + other.level.cols === selectedRoom.worldCol && Math.max(selectedRoom.worldRow + 1, other.worldRow + 1) <= Math.min(selectedRoom.worldRow + rLvl.rows - 2, other.worldRow + other.level.rows - 2);
                  const touchesBottom = selectedRoom.worldRow + rLvl.rows === other.worldRow && Math.max(selectedRoom.worldCol + 1, other.worldCol + 1) <= Math.min(selectedRoom.worldCol + rLvl.cols - 2, other.worldCol + other.level.cols - 2);
                  const touchesTop = other.worldRow + other.level.rows === selectedRoom.worldRow && Math.max(selectedRoom.worldCol + 1, other.worldCol + 1) <= Math.min(selectedRoom.worldCol + rLvl.cols - 2, other.worldCol + other.level.cols - 2);
                  if (!touchesRight && !touchesLeft && !touchesBottom && !touchesTop) continue;
                  const side = touchesRight ? 'Est' : touchesLeft ? 'Ouest' : touchesBottom ? 'Sud' : 'Nord';
                  const conn = connections.find(
                    (c) => (c.roomAId === rLvl.id && c.roomBId === other.level.id) || (c.roomBId === rLvl.id && c.roomAId === other.level.id)
                  );
                  touchingNeighbors.push({ room: other, side, openCount: conn?.openCount ?? 0 });
                }
                if (touchingNeighbors.length === 0) return null;
                return (
                  <div className="pt-3 border-t border-[#222c56] space-y-1.5">
                    <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#38f9d7]">
                      Jonctions Voisines ({touchingNeighbors.length})
                    </div>
                    {touchingNeighbors.map(({ room: nb, side, openCount }) => (
                      <div key={nb.level.id} className="p-2 rounded bg-[#080d1e] border border-[#253162] flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-white truncate">{nb.level.name}</div>
                          <div className="text-[9.5px] font-mono-tabular text-[#8d9ec9]">
                            {side} · {openCount > 0 ? <span className="text-[#8affc8]">Ouvert ({openCount}c)</span> : <span className="text-[#ff6a98]">Mur fermé</span>}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const action = openCount > 0 ? 'close' : 'open';
                            const res = toggleSeamPassageBetweenRooms(worldRef.current, rLvl.id, nb.level.id, action);
                            if (res.changedCells > 0) {
                              commitWorldChange(res.world);
                              flash(action === 'open' ? `Passage ouvert ↔ "${nb.level.name}"` : `Passage fermé ↔ "${nb.level.name}"`);
                            }
                          }}
                          className={`px-2 py-1 rounded text-[10px] font-mono-tabular font-bold cursor-pointer shrink-0 ${
                            openCount > 0
                              ? 'bg-[#2a1222] border border-[#ff4b6e]/50 text-[#ff8ab0] hover:border-[#ff4b6e]'
                              : 'bg-[#112a36] border border-[#38f9d7]/60 text-[#38f9d7] hover:bg-[#193d4d]'
                          }`}
                        >
                          {openCount > 0 ? 'Fermer' : 'Ouvrir'}
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {/* ZONE-SPECIFIC CUTSCENES & TRIGGERS */}
              <div className="pt-3 border-t border-[#222c56] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#c08bff] truncate">
                    Cinématiques ({roomTriggers.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleCreateCutsceneForRoom}
                    className="px-2 py-0.5 rounded bg-[#231942] border border-[#c08bff] text-[10px] font-display font-bold text-[#e7d1ff] hover:bg-[#32225e] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    + Créer ici
                  </button>
                </div>

                {roomTriggers.length === 0 ? (
                  <div className="p-2 rounded bg-[#080d1e] border border-dashed border-[#2d3869] text-[10.5px] text-[#8d9ec9]">
                    Aucune cinématique liée à cette zone. Clique <strong>+ Créer ici</strong> ou lie une scène existante.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {roomTriggers.map((tr) => {
                      const cs = cutscenes.find((c) => c.id === tr.cutsceneId);
                      return (
                        <div key={tr.id} className="p-2 rounded bg-[#080d1e] border border-[#2c3769] flex items-center justify-between gap-1.5">
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-white truncate">
                              {cs ? cs.title : tr.cutsceneId || 'Scène manquante'}
                            </div>
                            <div className="text-[9.5px] font-mono-tabular text-[#90a3d1]">
                              Trigger ({tr.col}, {tr.row}) · {cs ? `${cs.steps.length} plans` : 'non liée'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {cs && (
                              <>
                                <button
                                  type="button"
                                  title="Tester cette cinématique"
                                  onClick={() => setPreviewCutscene(cs)}
                                  className="p-1 rounded bg-[#142a30] border border-[#38f9d7]/50 text-[#8affc8] hover:bg-[#1c3d45] cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedCutsceneId(cs.id);
                                    setRightTab('story');
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-[#1d1940] border border-[#c08bff]/60 text-[10px] font-mono-tabular text-[#e7d1ff] hover:bg-[#2d2561] cursor-pointer"
                                >
                                  Éditer
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              title="Retirer ce déclencheur de la zone"
                              onClick={() =>
                                updateSelectedRoomLevel(
                                  (lvl) => ({
                                    ...lvl,
                                    entities: lvl.entities.filter((e) => e.id !== tr.id),
                                    updatedAt: Date.now(),
                                  }),
                                  true
                                )
                              }
                              className="p-1 rounded text-[#ff6a98] hover:text-white cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {cutscenes.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => handleAttachExistingCutscene(e.target.value)}
                    className="w-full h-7 px-2 rounded bg-[#070b18] border border-[#2d3869] text-[10.5px] text-[#b8c7ea]"
                  >
                    <option value="">+ Lier une cinématique existante à cette zone...</option>
                    {cutscenes.map((cs) => (
                      <option key={cs.id} value={cs.id}>{cs.title}</option>
                    ))}
                  </select>
                )}
              </div>

              {/* WORLD START ABILITIES (COLLAPSIBLE) */}
              <details className="pt-3 border-t border-[#222c56] group">
                <summary className="flex items-center justify-between text-[11px] font-mono-tabular uppercase tracking-wider text-[#90a3d1] cursor-pointer select-none">
                  <span>Pouvoirs Initiaux du Monde</span>
                  <ChevronDown className="w-3.5 h-3.5 group-open:rotate-180 transition-transform" />
                </summary>
                <div className="mt-2 space-y-1.5">
                  {(
                    [
                      ['gravityFlip', 'Gravity Flip [F]'],
                      ['dash', 'Phase Dash [Shift]'],
                      ['doubleJump', 'Air Boost [Space]'],
                      ['magnet', 'Magnet Beam [X/V]'],
                      ['freeze', 'Cryo Freeze [E]'],
                      ['slowTime', 'Slow Time [Q]'],
                      ['hacking', 'Neural Hack [H]'],
                    ] as const
                  ).map(([k, label]) => (
                    <label key={k} className="flex items-center gap-2 text-xs text-[#d2dffb] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(world.startAbilities[k])}
                        onChange={(e) =>
                          commitWorldChange({
                            ...world,
                            startAbilities: { ...world.startAbilities, [k]: e.target.checked },
                            updatedAt: Date.now(),
                          })
                        }
                        className="accent-[#8affc8]"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </details>

              {/* POSITIONNEMENT, FORMAT & IMPORT AVANCÉ (COLLAPSIBLE) */}
              <details className="pt-3 border-t border-[#222c56] group">
                <summary className="flex items-center justify-between text-[11px] font-mono-tabular uppercase tracking-wider text-[#8d9ec9] cursor-pointer select-none">
                  <span>Format, Position &amp; Import</span>
                  <ChevronDown className="w-3.5 h-3.5 group-open:rotate-180 transition-transform" />
                </summary>
                <div className="mt-3 space-y-3">
                  <div>
                    <div className="text-[10px] font-mono-tabular uppercase text-[#8d9ec9] mb-1">
                      Format des nouvelles salles (+N/+S/+E/+W)
                    </div>
                    <select
                      value={shapePreset}
                      onChange={(e) => setShapePreset(e.target.value)}
                      className="w-full h-8 px-2 rounded bg-[#070b18] border border-[#2d3869] text-xs text-white"
                    >
                      {ROOM_SHAPE_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="text-[10px] font-mono-tabular text-[#8d9ec9] mb-1">
                      Décalage fin ({selectedRoom.worldCol}, {selectedRoom.worldRow})
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => handleNudgeRoom(-1, 0)} className="flex-1 py-1 rounded bg-[#121936] border border-[#2c3769] hover:border-[#8affc8] flex justify-center cursor-pointer"><ArrowLeft className="w-3.5 h-3.5" /></button>
                      <button type="button" onClick={() => handleNudgeRoom(0, -1)} className="flex-1 py-1 rounded bg-[#121936] border border-[#2c3769] hover:border-[#8affc8] flex justify-center cursor-pointer"><ArrowUp className="w-3.5 h-3.5" /></button>
                      <button type="button" onClick={() => handleNudgeRoom(0, 1)} className="flex-1 py-1 rounded bg-[#121936] border border-[#2c3769] hover:border-[#8affc8] flex justify-center cursor-pointer"><ArrowDown className="w-3.5 h-3.5" /></button>
                      <button type="button" onClick={() => handleNudgeRoom(1, 0)} className="flex-1 py-1 rounded bg-[#121936] border border-[#2c3769] hover:border-[#8affc8] flex justify-center cursor-pointer"><ArrowRight className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono-tabular text-[#57d2ff]">Importer un Secteur</div>
                    <select
                      value={importChoice}
                      onChange={(e) => setImportChoice(e.target.value)}
                      className="w-full h-8 px-2 rounded bg-[#070b18] border border-[#2d3869] text-xs text-white"
                    >
                      {CAMPAIGN_LEVELS.map((cl) => (
                        <option key={cl.id} value={cl.id}>Campagne : {cl.name}</option>
                      ))}
                      {customLevels.map((cl) => (
                        <option key={cl.id} value={cl.id}>Custom : {cl.name}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleImportSector}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded bg-[#142542] border border-[#57d2ff]/60 text-xs font-display font-semibold text-[#57d2ff] hover:bg-[#1b335c] cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      Ajouter à l’Atlas
                    </button>
                  </div>
                </div>
              </details>
            </div>
          );
        })()}

        {rightTab === 'room' && !selectedRoom && (
          <div className="flex-1 overflow-y-auto gp-scroll p-3.5 space-y-4">
            <div className="p-3 rounded-lg bg-[#080d1e] border border-dashed border-[#2d3869] space-y-2 text-xs text-[#9bb0dc]">
              <div className="font-display font-bold text-white">Aucune zone sélectionnée</div>
              <p className="text-[11px] leading-relaxed text-[#8d9ec9]">
                Clique sur une salle dans l’Atlas pour afficher son profil, ses cinématiques, ou l’éditer.
              </p>
              <button
                type="button"
                onClick={handleSyncBorders}
                className="w-full inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-[#112636] border border-[#38f9d7]/60 text-[11px] font-mono-tabular text-[#38f9d7] hover:bg-[#183850] cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                Nettoyer / Sync Bordures du Monde
              </button>
            </div>
          </div>
        )}

        {/* REAL CUTSCENE DIRECTOR TAB */}
        {rightTab === 'story' && (
          <div className="flex-1 overflow-y-auto gp-scroll p-3.5 space-y-3">
            {/* Quick Scene Creation & Presets */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#c08bff]">
                  Studio Cinématiques
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleAddCutscene('cinema')}
                    className="px-2 py-1 rounded bg-[#231942] border border-[#c08bff] text-[10px] font-display font-bold text-[#e7d1ff] hover:bg-[#32225e] cursor-pointer"
                  >
                    + Moteur
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddCutscene('video')}
                    className="px-2 py-1 rounded bg-[#142542] border border-[#38f9d7]/60 text-[10px] font-display font-bold text-[#8affc8] hover:bg-[#1b335c] cursor-pointer"
                  >
                    + Vidéo
                  </button>
                </div>
              </div>

              {cutscenes.length > 0 && (
                <select
                  value={activeCutscene?.id ?? ''}
                  onChange={(e) => setSelectedCutsceneId(e.target.value)}
                  className="w-full h-8 px-2 rounded bg-[#070b18] border border-[#2d3869] text-xs text-white"
                >
                  {cutscenes.map((cs) => (
                    <option key={cs.id} value={cs.id}>{cs.title} ({cs.steps.length} plans)</option>
                  ))}
                </select>
              )}
            </div>

            {/* Imported Video / Image / Audio Library */}
            <div className="p-2.5 rounded-lg bg-[#080d1e] border border-[#253162] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono-tabular uppercase text-[#8affc8]">
                  Médias Cinéma (.mp4 / .webm / .png / .mp3)
                </span>
                <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#14263b] border border-[#38f9d7]/60 text-[10px] text-[#8affc8] cursor-pointer hover:bg-[#1b3654]">
                  <Upload className="w-3 h-3" />
                  Importer
                  <input
                    type="file"
                    accept="video/*,image/*,audio/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      void handleUploadMedia(e.target.files);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
              </div>
              {mediaItems.length === 0 ? (
                <div className="text-[10px] text-[#7c8eb8]">
                  Aucun fichier importé. Importe une vraie vidéo .mp4/.webm ou illustration PNG pour tes cutscenes !
                </div>
              ) : (
                <div className="max-h-24 overflow-y-auto gp-scroll space-y-1">
                  {mediaItems.map((m) => (
                    <div key={m.id} className="flex items-center justify-between text-[10px] px-2 py-1 rounded bg-[#0f1630] text-[#cfe0ff]">
                      <span className="truncate flex items-center gap-1.5">
                        {m.kind === 'video' ? <Video className="w-3 h-3 text-[#38f9d7]" /> : <ImageIcon className="w-3 h-3 text-[#c08bff]" />}
                        {m.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void deleteCutsceneMedia(m.id).then(() => listCutsceneMedia().then(setMediaItems));
                        }}
                        className="text-[#ff6a98] hover:text-white ml-2 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {activeCutscene && (
              <div className="space-y-3 pt-2 border-t border-[#222c56]">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={activeCutscene.title}
                    maxLength={48}
                    onChange={(e) => updateCutscene({ ...activeCutscene, title: e.target.value })}
                    className="flex-1 h-8 px-2.5 rounded bg-[#070b18] border border-[#2d3869] text-xs font-semibold text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setPreviewCutscene(activeCutscene)}
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded bg-[#8affc8] text-[#07131e] text-[10px] font-display font-bold uppercase cursor-pointer hover:bg-[#a8ffda]"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Tester
                  </button>
                </div>

                {/* Add Step Palette */}
                <div className="grid grid-cols-3 gap-1">
                  <button type="button" onClick={() => handleAddStep('title_card')} className="px-1.5 py-1 rounded bg-[#182040] border border-[#8affc8]/50 text-[10px] font-mono-tabular text-[#8affc8] cursor-pointer">+ Titre</button>
                  <button type="button" onClick={() => handleAddStep('camera')} className="px-1.5 py-1 rounded bg-[#141f42] border border-[#57d2ff]/50 text-[10px] font-mono-tabular text-[#57d2ff] cursor-pointer">+ Caméra</button>
                  <button type="button" onClick={() => handleAddStep('actor')} className="px-1.5 py-1 rounded bg-[#162740] border border-[#38f9d7]/50 text-[10px] font-mono-tabular text-[#38f9d7] cursor-pointer">+ Acteur</button>
                  <button type="button" onClick={() => handleAddStep('dialogue')} className="px-1.5 py-1 rounded bg-[#141f42] border border-[#8affc8]/50 text-[10px] font-mono-tabular text-[#8affc8] cursor-pointer">+ Dialogue</button>
                  <button type="button" onClick={() => handleAddStep('media_video')} className="px-1.5 py-1 rounded bg-[#102b36] border border-[#38f9d7]/70 text-[10px] font-mono-tabular text-[#38f9d7] cursor-pointer">+ Vidéo</button>
                  <button type="button" onClick={() => handleAddStep('media_image')} className="px-1.5 py-1 rounded bg-[#22193d] border border-[#c08bff]/60 text-[10px] font-mono-tabular text-[#c08bff] cursor-pointer">+ Image</button>
                </div>

                {/* Steps List */}
                <div className="space-y-2">
                  {activeCutscene.steps.map((st, idx) => (
                    <div key={st.id} className="p-2.5 rounded-lg bg-[#090e20] border border-[#263262] space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[#90a3d1]">
                        <span className="uppercase font-bold text-[#8affc8]">#{idx + 1} · {st.type}</span>
                        <button
                          type="button"
                          onClick={() => updateCutscene({ ...activeCutscene, steps: activeCutscene.steps.filter((_, i) => i !== idx) })}
                          className="text-[#ff6a98] hover:text-white cursor-pointer"
                        >
                          Suppr.
                        </button>
                      </div>

                      {st.type === 'dialogue' && (
                        <>
                          <div className="grid grid-cols-3 gap-1">
                            <select
                              value={st.speaker}
                              onChange={(e) => updateStepAt(idx, { ...st, speaker: e.target.value as CutsceneSpeakerId })}
                              className="h-7 px-1 rounded bg-[#060914] border border-[#2d3869] text-[10px] text-white"
                            >
                              <option value="nova">Nova</option>
                              <option value="ai">Station AI</option>
                              <option value="sentinel">Sentinel</option>
                              <option value="system">System</option>
                            </select>
                            <input
                              type="text"
                              value={st.name}
                              onChange={(e) => updateStepAt(idx, { ...st, name: e.target.value })}
                              className="h-7 px-1.5 rounded bg-[#060914] border border-[#2d3869] text-[10px] text-white"
                            />
                            <select
                              value={st.mood ?? 'calm'}
                              onChange={(e) => updateStepAt(idx, { ...st, mood: e.target.value as CutsceneMood })}
                              className="h-7 px-1 rounded bg-[#060914] border border-[#2d3869] text-[10px] text-white"
                            >
                              <option value="calm">Calme</option>
                              <option value="alert">Alerte</option>
                              <option value="corrupted">Corrompu</option>
                            </select>
                          </div>
                          <textarea
                            rows={2}
                            value={st.text}
                            onChange={(e) => updateStepAt(idx, { ...st, text: e.target.value })}
                            className="w-full p-1.5 rounded bg-[#060914] border border-[#2d3869] text-[11px] text-white"
                          />
                        </>
                      )}

                      {st.type === 'camera' && (
                        <div className="grid grid-cols-4 gap-1">
                          <label className="text-[9px] text-[#8d9ec9]">Col<input type="number" value={st.col} onChange={(e) => updateStepAt(idx, { ...st, col: Number(e.target.value) })} className="w-full h-7 px-1 rounded bg-[#060914] border border-[#2d3869] text-white" /></label>
                          <label className="text-[9px] text-[#8d9ec9]">Row<input type="number" value={st.row} onChange={(e) => updateStepAt(idx, { ...st, row: Number(e.target.value) })} className="w-full h-7 px-1 rounded bg-[#060914] border border-[#2d3869] text-white" /></label>
                          <label className="text-[9px] text-[#8d9ec9]">Zoom<input type="number" step="0.05" min="0.7" max="1.9" value={st.zoom ?? 1.2} onChange={(e) => updateStepAt(idx, { ...st, zoom: Number(e.target.value) })} className="w-full h-7 px-1 rounded bg-[#060914] border border-[#2d3869] text-white" /></label>
                          <label className="text-[9px] text-[#8d9ec9]">Sec<input type="number" step="0.1" value={st.durationSec ?? 0.9} onChange={(e) => updateStepAt(idx, { ...st, durationSec: Number(e.target.value) })} className="w-full h-7 px-1 rounded bg-[#060914] border border-[#2d3869] text-white" /></label>
                        </div>
                      )}

                      {st.type === 'actor' && (
                        <div className="grid grid-cols-3 gap-1">
                          <select
                            value={st.action ?? 'walk'}
                            onChange={(e) => updateStepAt(idx, { ...st, action: e.target.value as 'walk' | 'run' | 'dash' | 'flip_gravity' | 'pose' })}
                            className="h-7 px-1 rounded bg-[#060914] border border-[#2d3869] text-[10px] text-white"
                          >
                            <option value="walk">Marcher</option>
                            <option value="run">Courir</option>
                            <option value="dash">Dash</option>
                            <option value="flip_gravity">Flip Gravité</option>
                            <option value="pose">Pose</option>
                          </select>
                          <label className="text-[9px] text-[#8d9ec9]">Cible Col<input type="number" value={st.targetCol ?? 8} onChange={(e) => updateStepAt(idx, { ...st, targetCol: Number(e.target.value) })} className="w-full h-7 px-1 rounded bg-[#060914] border border-[#2d3869] text-white" /></label>
                          <label className="text-[9px] text-[#8d9ec9]">Durée<input type="number" step="0.1" value={st.durationSec ?? 0.8} onChange={(e) => updateStepAt(idx, { ...st, durationSec: Number(e.target.value) })} className="w-full h-7 px-1 rounded bg-[#060914] border border-[#2d3869] text-white" /></label>
                        </div>
                      )}

                      {(st.type === 'title_card' || st.type === 'cg_card') && (
                        <div className="space-y-1">
                          <input type="text" value={st.title} placeholder="Grand Titre" onChange={(e) => updateStepAt(idx, { ...st, title: e.target.value })} className="w-full h-7 px-2 rounded bg-[#060914] border border-[#2d3869] text-[11px] text-white" />
                          <input type="text" value={st.subtitle ?? ''} placeholder="Sous-titre" onChange={(e) => updateStepAt(idx, { ...st, subtitle: e.target.value })} className="w-full h-7 px-2 rounded bg-[#060914] border border-[#2d3869] text-[11px] text-white" />
                        </div>
                      )}

                      {st.type === 'media_video' && (
                        <div className="space-y-1.5">
                          <select
                            value={st.mediaId ?? ''}
                            onChange={(e) => updateStepAt(idx, { ...st, mediaId: e.target.value || undefined })}
                            className="w-full h-7 px-1.5 rounded bg-[#060914] border border-[#2d3869] text-[10px] text-white"
                          >
                            <option value="">-- Vidéo importée (IndexedDB) --</option>
                            {mediaItems.filter((m) => m.kind === 'video').map((m) => (
                              <option key={m.id} value={m.id}>{m.name}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={st.url ?? ''}
                            placeholder="Ou URL / chemin (ex: /cutscenes/intro.mp4)"
                            onChange={(e) => updateStepAt(idx, { ...st, url: e.target.value || undefined })}
                            className="w-full h-7 px-2 rounded bg-[#060914] border border-[#2d3869] text-[10px] text-white"
                          />
                          <input
                            type="text"
                            value={st.caption ?? ''}
                            placeholder="Sous-titre optionnel..."
                            onChange={(e) => updateStepAt(idx, { ...st, caption: e.target.value })}
                            className="w-full h-7 px-2 rounded bg-[#060914] border border-[#2d3869] text-[10px] text-white"
                          />
                        </div>
                      )}

                      {st.type === 'media_image' && (
                        <div className="space-y-1.5">
                          <select
                            value={st.mediaId ?? ''}
                            onChange={(e) => updateStepAt(idx, { ...st, mediaId: e.target.value || undefined })}
                            className="w-full h-7 px-1.5 rounded bg-[#060914] border border-[#2d3869] text-[10px] text-white"
                          >
                            <option value="">-- Image importée (.png/.gif) --</option>
                            {mediaItems.filter((m) => m.kind === 'image').map((m) => (
                              <option key={m.id} value={m.id}>{m.name}</option>
                            ))}
                          </select>
                          <div className="grid grid-cols-2 gap-1">
                            <select
                              value={st.pan ?? 'zoom_in'}
                              onChange={(e) => updateStepAt(idx, { ...st, pan: e.target.value as 'none' | 'zoom_in' | 'zoom_out' | 'pan_right' })}
                              className="h-7 px-1 rounded bg-[#060914] border border-[#2d3869] text-[10px] text-white"
                            >
                              <option value="zoom_in">Effet Zoom In</option>
                              <option value="zoom_out">Effet Zoom Out</option>
                              <option value="pan_right">Travelling Droite</option>
                              <option value="none">Fixe</option>
                            </select>
                            <input
                              type="number"
                              step="0.5"
                              value={st.durationSec ?? 3.5}
                              onChange={(e) => updateStepAt(idx, { ...st, durationSec: Number(e.target.value) })}
                              className="h-7 px-1.5 rounded bg-[#060914] border border-[#2d3869] text-[10px] text-white"
                            />
                          </div>
                          <input
                            type="text"
                            value={st.caption ?? ''}
                            placeholder="Légende / voix..."
                            onChange={(e) => updateStepAt(idx, { ...st, caption: e.target.value })}
                            className="w-full h-7 px-2 rounded bg-[#060914] border border-[#2d3869] text-[10px] text-white"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </aside>

      {/* LIVE STUDIO CUTSCENE PREVIEW */}
      {previewCutscene && (
        <CutsceneOverlay
          sequence={previewCutscene}
          sim={null}
          onComplete={() => setPreviewCutscene(null)}
        />
      )}

      {/* WORLD JSON MODAL */}
      {jsonModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060916]/86 p-4">
          <div role="dialog" aria-modal="true" aria-label="World JSON Export and Import" className="w-full max-w-2xl rounded-xl bg-[#0e142d] border border-[#4b59a5] p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-lg font-bold text-white">Export &amp; Import World JSON</h2>
              <button type="button" onClick={() => setJsonModalOpen(false)} className="w-8 h-8 flex items-center justify-center rounded-md bg-[#161e40] border border-[#34427a] text-[#c5d4f5] hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              value={jsonText}
              onChange={(e) => { setJsonText(e.target.value); setJsonError(null); }}
              rows={12}
              className="w-full p-3 rounded-lg bg-[#070b1a] border border-[#2d3869] text-xs font-mono-tabular text-[#d9e8ff] focus:outline-none focus:border-[#8affc8]"
            />
            {jsonError && <div className="mt-2 text-xs text-[#ff6a98] font-mono-tabular">Erreur import : {jsonError}</div>}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try { await navigator.clipboard.writeText(serializeWorldJson(world)); flash('World JSON copié'); } catch { /* ignore */ }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#162044] border border-[#3d4c8a] text-xs font-display font-semibold uppercase text-white hover:border-[#8affc8] cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copier JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([serializeWorldJson(world)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${world.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'world'}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#162044] border border-[#3d4c8a] text-xs font-display font-semibold uppercase text-white hover:border-[#8affc8] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Télécharger .json
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const res = parseWorldJson(jsonText);
                  if (!res.ok) { setJsonError(res.error); return; }
                  onChangeWorld(res.world);
                  onSelectRoom(res.world.startRoomId, false);
                  setJsonModalOpen(false);
                  flash(`Monde "${res.world.name}" importé`);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#8affc8] text-[#07131e] text-xs font-display font-bold uppercase hover:bg-[#a6ffd6] cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Importer JSON
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
