import { ABILITY_LABELS, EnemyEntity, GameSimulation, MAX_PARTICLES } from './simulation';
import {
  drawAlarmA10,
  drawBlinkerB07,
  drawCoilW15,
  drawCutterC13,
  drawDroneD02,
  drawJumperJ04,
  drawLensL14,
  drawMagnetM11,
  drawMantaH12,
  drawParasiteP06,
  drawSentinelPrimeBoss,
  drawSentinelS04,
  drawShieldSH05,
  drawTurretT03,
} from './enemyRenderer';
import {
  drawHorizonZ22,
  drawLatticeF21,
  drawTetherX16,
} from './enemyRendererNew';
import {
  drawDredgeD30,
  drawGlaiveR29,
  drawPendulumV18,
  drawShooterR08,
} from './enemyRendererWave2';
import {
  AbilityKey,
  EdgeNeighborRoom,
  EditorTool,
  LevelData,
  PaletteItem,
  RenderPipelineFlags,
  Rotation,
  TILE_SIZE,
  TileType,
  WireType,
  ZONES,
  ZoneId,
  ZoneTheme,
} from './types';
import {
  computeWiringPower,
  getCellPortMask,
  isElectricTube,
  PORT_D,
  PORT_L,
  PORT_R,
  PORT_U,
} from './wiring';

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const coordHash = (c: number, r: number) => ((c * 73856093) ^ (r * 19349663)) >>> 0;

interface LightPoint {
  x: number;
  y: number;
  radius: number;
  color: string;
  intensity: number;
}

export interface EditorRenderOverlay {
  level: LevelData;
  cacheKey: string;
  camX: number;
  camY: number;
  zoom: number;
  showGrid: boolean;
  showWiring: boolean;
  showLighting: boolean;
  hoverCol: number;
  hoverRow: number;
  selectedItem: PaletteItem | null;
  brushRotation: Rotation;
  activeTool: EditorTool;
  rectDrag: { c0: number; r0: number; c1: number; r1: number } | null;
  selectedCell?: { col: number; row: number } | null;
  allowBorderEdit?: boolean;
  worldCol?: number;
  worldRow?: number;
  edgeNeighbors?: EdgeNeighborRoom[];
}

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  glyph: string;
  size: number;
  alpha: number;
  phase: number;
}

/** Computes a fast structural content signature for caching Atlas room previews without re-rendering on pan/drag/rename */
export function computeRoomPreviewSignature(level: LevelData): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const mix = (n: number) => {
    h1 = Math.imul(h1 ^ n, 0x01000193) >>> 0;
    h2 = Math.imul(h2 + (n ^ (h1 >>> 16)), 0x85ebca6b) >>> 0;
  };
  for (let r = 0; r < level.rows; r++) {
    const rowT = level.tiles[r];
    const rowW = level.wires[r];
    const rowR = level.rotations?.[r];
    for (let c = 0; c < level.cols; c++) {
      const t = rowT?.[c] ?? 0;
      const w = rowW?.[c] ?? 0;
      const rot = rowR?.[c] ?? 0;
      if (t !== 0 || w !== 0 || rot !== 0) {
        mix((r << 12) | (c << 4) | (rot & 3));
        mix((t << 8) | w);
      }
    }
  }
  for (let i = 0; i < level.entities.length; i++) {
    const e = level.entities[i];
    mix((e.col << 16) ^ (e.row << 4) ^ ((e.rotation ?? 0) & 3));
    const k = e.kind;
    for (let j = 0; j < k.length; j++) mix(k.charCodeAt(j));
    if (e.abilityKey) {
      for (let j = 0; j < e.abilityKey.length; j++) mix(e.abilityKey.charCodeAt(j) + 257);
    }
    if (e.targetRoomId) {
      for (let j = 0; j < e.targetRoomId.length; j++) mix(e.targetRoomId.charCodeAt(j) + 521);
    }
  }
  return `${level.id}|${level.zone}|${level.cols}x${level.rows}|${level.entities.length}|${h1.toString(36)}-${h2.toString(36)}`;
}

export class GravityRenderer {
  private zoneBuilt: ZoneId | null = null;
  private zoneBackdrops = new Map<ZoneId, { far: HTMLCanvasElement; mid: HTMLCanvasElement; near: HTMLCanvasElement }>();
  private farCanvas = document.createElement('canvas');
  private midCanvas = document.createElement('canvas');
  private nearCanvas = document.createElement('canvas');
  private vignetteCanvas = document.createElement('canvas');
  private vigW = 0;
  private vigH = 0;
  private brushedPattern: CanvasPattern | null = null;

  private tileCache = document.createElement('canvas');
  private tileCacheCtx: CanvasRenderingContext2D;
  private tileCacheKey = '';
  private previewCache = new Map<string, { canvas: HTMLCanvasElement; sig: string; tilePx: number }>();
  private roomTileCaches = new Map<string, { canvas: HTMLCanvasElement; key: string }>();
  private worldChunkCaches = new Map<string, { canvas: HTMLCanvasElement; key: string }>();

  private lightCanvas = document.createElement('canvas');
  private lightCtx: CanvasRenderingContext2D;
  private lightSprites = new Map<string, HTMLCanvasElement>();

  // Dual-downscale bilinear Selective Emissive Bloom (zero ctx.filter!)
  private bloomQuarter = document.createElement('canvas');
  private bloomQuarterCtx: CanvasRenderingContext2D;
  private bloomEighth = document.createElement('canvas');
  private bloomEighthCtx: CanvasRenderingContext2D;

  // Reusable light array (zero GC pressure)
  private lightPool: LightPoint[] = [];
  private lightCount = 0;

  private bgParticles: AmbientParticle[] = [];
  private fgParticles: AmbientParticle[] = [];

  // Reusable editor preview buffer
  private editorWireBuf = new Uint8Array(0);
  private editorWireKey = '';
  private editorCapsCache = new Map<number, number>();
  private editorSwitchCache = new Set<number>();
  private tileSnap = new Uint8Array(0);
  private tileSnapCols = 0;
  private tileSnapRows = 0;
  private tileSnapMeta = '';
  private editorTilePopMap = new Map<number, number>();
  private prevEditorSnap = new Uint8Array(0);
  private prevEditorSnapMeta = '';

  constructor() {
    this.tileCacheCtx = this.tileCache.getContext('2d')!;
    this.lightCtx = this.lightCanvas.getContext('2d')!;
    this.bloomQuarterCtx = this.bloomQuarter.getContext('2d')!;
    this.bloomEighthCtx = this.bloomEighth.getContext('2d')!;

    for (let i = 0; i < 120; i++) {
      this.lightPool.push({ x: 0, y: 0, radius: 100, color: '#8affc8', intensity: 0 });
    }

    this.brushedPattern = this.buildBrushedMetal();
    this.initAmbientParticles();
  }

  private pushLight(x: number, y: number, radius: number, color: string, intensity: number): void {
    if (this.lightCount >= this.lightPool.length) return;
    const slot = this.lightPool[this.lightCount++];
    slot.x = x;
    slot.y = y;
    slot.radius = radius;
    slot.color = color;
    slot.intensity = intensity;
  }

  private initAmbientParticles(): void {
    const glyphs = ['0', '1', '01', 'A4', 'F0', '7C', '□', '▪'];
    for (let i = 0; i < 40; i++) {
      this.bgParticles.push({
        x: Math.random() * 3200,
        y: Math.random() * 1200,
        vx: -4 + Math.random() * 8,
        vy: -10 - Math.random() * 14,
        glyph: glyphs[i % glyphs.length],
        size: 9 + (i % 3) * 2,
        alpha: 0.16 + Math.random() * 0.22,
        phase: Math.random() * 6.28,
      });
    }
    for (let i = 0; i < 14; i++) {
      this.fgParticles.push({
        x: Math.random() * 3200,
        y: Math.random() * 1200,
        vx: -10 + Math.random() * 20,
        vy: -20 - Math.random() * 20,
        glyph: glyphs[(i * 3) % glyphs.length],
        size: 13 + (i % 3) * 3,
        alpha: 0.14 + Math.random() * 0.16,
        phase: Math.random() * 6.28,
      });
    }
  }

  private buildBrushedMetal(): CanvasPattern | null {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d');
    if (!g) return null;
    let seed = 2049;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let y = 0; y < 128; y += 2) {
      const v = Math.floor(180 + rnd() * 75);
      g.fillStyle = `rgba(${v},${v},${Math.min(255, v + 12)},0.32)`;
      g.fillRect(0, y, 128, 1);
    }
    for (let i = 0; i < 400; i++) {
      const x = (rnd() * 128) | 0;
      const y = (rnd() * 128) | 0;
      g.fillStyle = rnd() > 0.5 ? 'rgba(210,235,255,0.22)' : 'rgba(8,12,28,0.28)';
      g.fillRect(x, y, 2, 1);
    }
    return this.tileCacheCtx.createPattern(c, 'repeat');
  }

  public prewarmZoneBackdrop(zoneId: ZoneId): void {
    this.ensureZoneBackdrop(zoneId);
  }

  private ensureZoneBackdrop(zoneId: ZoneId): void {
    if (this.zoneBuilt === zoneId) return;
    const cached = this.zoneBackdrops.get(zoneId);
    if (cached) {
      this.farCanvas = cached.far;
      this.midCanvas = cached.mid;
      this.nearCanvas = cached.near;
      this.zoneBuilt = zoneId;
      return;
    }
    this.farCanvas = document.createElement('canvas');
    this.midCanvas = document.createElement('canvas');
    this.nearCanvas = document.createElement('canvas');
    this.zoneBuilt = zoneId;
    const theme = ZONES[zoneId];

    // FAR (1600x900) — includes baked deep void gradient + atmospheric veil
    this.farCanvas.width = 1600;
    this.farCanvas.height = 900;
    const fg = this.farCanvas.getContext('2d')!;
    const sky = fg.createLinearGradient(0, 0, 0, 900);
    sky.addColorStop(0, theme.voidDeep);
    sky.addColorStop(1, theme.tint);
    fg.fillStyle = sky;
    fg.fillRect(0, 0, 1600, 900);

    let seed = 9021 + zoneId * 1337;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 180; i++) {
      const x = rnd() * 1600;
      const y = rnd() * 900;
      const r = 0.6 + rnd() * 1.4;
      const a = 0.22 + rnd() * 0.55;
      fg.fillStyle = i % 7 === 0 ? theme.accent : '#d8e6ff';
      fg.globalAlpha = a;
      fg.beginPath();
      fg.arc(x, y, r, 0, Math.PI * 2);
      fg.fill();
    }
    fg.globalAlpha = 1;

    // Distant celestial / cavern silhouette monument
    fg.save();
    fg.translate(1080, 290);
    const pg = fg.createRadialGradient(-45, -45, 18, 0, 0, 145);
    pg.addColorStop(0, theme.wallEdge);
    pg.addColorStop(0.55, theme.wall);
    pg.addColorStop(1, theme.voidDeep);
    fg.fillStyle = pg;
    fg.beginPath();
    fg.arc(0, 0, 136, 0, Math.PI * 2);
    fg.fill();
    fg.rotate(-0.24);
    fg.strokeStyle = theme.accent;
    fg.globalAlpha = 0.22;
    fg.lineWidth = 12;
    fg.beginPath();
    fg.ellipse(0, 0, 240, 42, 0, 0, Math.PI * 2);
    fg.stroke();
    fg.restore();

    fg.save();
    fg.translate(360, 460);
    fg.strokeStyle = theme.wallEdge;
    fg.globalAlpha = 0.3;
    fg.lineWidth = 10;
    fg.beginPath();
    fg.ellipse(0, 0, 200, 58, 0.18, 0, Math.PI * 2);
    fg.stroke();
    fg.restore();

    // Bake soft atmospheric fog veil directly into far layer
    fg.fillStyle = theme.tint;
    fg.globalAlpha = 0.18;
    fg.fillRect(0, 0, 1600, 900);
    fg.globalAlpha = 1;

    // MID (1600x900)
    this.midCanvas.width = 1600;
    this.midCanvas.height = 900;
    const mg = this.midCanvas.getContext('2d')!;
    mg.clearRect(0, 0, 1600, 900);
    mg.globalAlpha = 0.72;
    for (let i = 0; i < 4; i++) {
      const x = i * 400 + 40;
      mg.fillStyle = theme.wallCore;
      mg.fillRect(x, 0, 38, 900);
      mg.fillStyle = theme.wall;
      mg.fillRect(x + 34, 0, 4, 900);

      const sy = 150 + (i % 2) * 160;
      mg.fillStyle = theme.voidDeep;
      mg.strokeStyle = theme.wallEdge;
      mg.lineWidth = 2;
      mg.fillRect(x + 48, sy, 220, 120);
      mg.strokeRect(x + 48, sy, 220, 120);

      mg.strokeStyle = theme.accent;
      mg.globalAlpha = 0.1;
      mg.lineWidth = 1;
      for (let gx = x + 76; gx < x + 268; gx += 28) {
        mg.beginPath();
        mg.moveTo(gx, sy);
        mg.lineTo(gx, sy + 120);
        mg.stroke();
      }
      mg.globalAlpha = 0.72;
    }
    for (const ty of [260, 620]) {
      mg.fillStyle = theme.wallCore;
      mg.fillRect(0, ty, 1600, 16);
      mg.strokeStyle = theme.wall;
      mg.lineWidth = 2.5;
      for (let tx = 0; tx < 1600; tx += 40) {
        mg.beginPath();
        mg.moveTo(tx, ty);
        mg.lineTo(tx + 40, ty + 16);
        mg.moveTo(tx + 40, ty);
        mg.lineTo(tx, ty + 16);
        mg.stroke();
      }
    }
    mg.globalAlpha = 1;

    // NEAR (1600x900)
    this.nearCanvas.width = 1600;
    this.nearCanvas.height = 900;
    const ng = this.nearCanvas.getContext('2d')!;
    ng.clearRect(0, 0, 1600, 900);
    ng.globalAlpha = 0.78;
    for (let i = 0; i < 5; i++) {
      const x = i * 320 + 20;
      ng.fillStyle = theme.voidDeep;
      ng.fillRect(x, 0, 28, 900);
      ng.fillStyle = theme.wallCore;
      ng.fillRect(x + 24, 0, 4, 900);
      ng.strokeStyle = theme.wall;
      ng.lineWidth = 5;
      ng.strokeRect(x + 62, 230, 195, 290);
      ng.strokeStyle = theme.fgDark;
      ng.lineWidth = 3.5;
      ng.beginPath();
      ng.moveTo(x + 28, 120);
      ng.quadraticCurveTo(x + 160, 190, x + 320, 120);
      ng.stroke();
    }
    ng.globalAlpha = 1;
    this.zoneBackdrops.set(zoneId, {
      far: this.farCanvas,
      mid: this.midCanvas,
      near: this.nearCanvas,
    });
  }

  private ensureVignette(w: number, h: number): void {
    const iw = Math.max(1, Math.floor(w));
    const ih = Math.max(1, Math.floor(h));
    if (this.vigW === iw && this.vigH === ih) return;
    this.vigW = iw;
    this.vigH = ih;
    this.vignetteCanvas.width = iw;
    this.vignetteCanvas.height = ih;
    const g = this.vignetteCanvas.getContext('2d')!;
    const cx = iw * 0.5;
    const cy = ih * 0.5;
    const r = Math.hypot(cx, cy);
    const grad = g.createRadialGradient(cx, cy, r * 0.48, cx, cy, r);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(5, 8, 20, 0.42)');
    g.fillStyle = grad;
    g.fillRect(0, 0, iw, ih);
  }

  private getLightSprite(hex: string): HTMLCanvasElement {
    let sp = this.lightSprites.get(hex);
    if (sp) return sp;
    const sz = 128;
    const half = 64;
    const c = document.createElement('canvas');
    c.width = sz;
    c.height = sz;
    const g = c.getContext('2d')!;
    const clean = hex.replace('#', '');
    const n = parseInt(clean, 16);
    const r = (n >> 16) & 255;
    const gr = (n >> 8) & 255;
    const b = n & 255;
    const rad = g.createRadialGradient(half, half, 0, half, half, half);
    rad.addColorStop(0, `rgba(${r},${gr},${b},1)`);
    rad.addColorStop(0.32, `rgba(${r},${gr},${b},0.6)`);
    rad.addColorStop(0.68, `rgba(${r},${gr},${b},0.17)`);
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rad;
    g.fillRect(0, 0, sz, sz);
    this.lightSprites.set(hex, c);
    return c;
  }

  private traceChamfer(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    tl: number,
    tr: number,
    br: number,
    bl: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + w - tr, y);
    if (tr) ctx.lineTo(x + w, y + tr);
    ctx.lineTo(x + w, y + h - br);
    if (br) ctx.lineTo(x + w - br, y + h);
    ctx.lineTo(x + bl, y + h);
    if (bl) ctx.lineTo(x, y + h - bl);
    ctx.lineTo(x, y + tl);
    ctx.closePath();
  }

  private isStructuralSolid(tiles: number[][], cols: number, rows: number, c: number, r: number): boolean {
    if (c < 0 || c >= cols || r < 0 || r >= rows) return true;
    const t = tiles[r][c];
    return t === TileType.SOLID || t === TileType.ICE || t === TileType.STICKY;
  }

  public rebuildTileCache(
    tiles: number[][],
    cols: number,
    rows: number,
    theme: ZoneTheme,
    polished: boolean,
    forceKey?: string,
    rotations?: number[][]
  ): void {
    const key = forceKey ?? `${theme.id}_${cols}x${rows}_${polished ? 1 : 0}`;
    const snapMeta = `${theme.id}_${cols}x${rows}_${polished ? 1 : 0}`;
    const worldW = cols * TILE_SIZE;
    const worldH = rows * TILE_SIZE;
    if (this.tileCache.width === worldW && this.tileCache.height === worldH && this.tileCacheKey === key && forceKey !== undefined) {
      return;
    }

    // Fast incremental dirty-cell patching for large grids (e.g., 96x36 editor painting)
    if (
      forceKey !== undefined &&
      this.tileCache.width === worldW &&
      this.tileCache.height === worldH &&
      this.tileSnapCols === cols &&
      this.tileSnapRows === rows &&
      this.tileSnapMeta === snapMeta &&
      this.tileSnap.length === cols * rows
    ) {
      const diffs: Array<[number, number]> = [];
      let tooMany = false;
      for (let r = 0; r < rows && !tooMany; r++) {
        const rowArr = tiles[r];
        const base = r * cols;
        for (let c = 0; c < cols; c++) {
          const val = (rowArr[c] ?? 0) & 0xff;
          if (this.tileSnap[base + c] !== val) {
            diffs.push([c, r]);
            if (diffs.length > 160) {
              tooMany = true;
              break;
            }
          }
        }
      }

      if (!tooMany) {
        if (diffs.length > 0) {
          const dirty = new Uint8Array(cols * rows);
          let minC = cols;
          let maxC = -1;
          let minR = rows;
          let maxR = -1;
          for (const [dc, dr] of diffs) {
            this.tileSnap[dr * cols + dc] = (tiles[dr][dc] ?? 0) & 0xff;
            for (let oy = -1; oy <= 1; oy++) {
              const nr = dr + oy;
              if (nr < 0 || nr >= rows) continue;
              for (let ox = -1; ox <= 1; ox++) {
                const nc = dc + ox;
                if (nc < 0 || nc >= cols) continue;
                if (Math.abs(ox) + Math.abs(oy) > 1) continue;
                dirty[nr * cols + nc] = 1;
                if (nc < minC) minC = nc;
                if (nc > maxC) maxC = nc;
                if (nr < minR) minR = nr;
                if (nr > maxR) maxR = nr;
              }
            }
          }
          for (let r = minR; r <= maxR; r++) {
            for (let c = minC; c <= maxC; c++) {
              if (dirty[r * cols + c]) {
                this.tileCacheCtx.clearRect(c * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, TILE_SIZE);
              }
            }
          }
          for (let r = minR; r <= maxR; r++) {
            for (let c = minC; c <= maxC; c++) {
              if (dirty[r * cols + c]) {
                this.drawTileCellToContext(
                  this.tileCacheCtx,
                  tiles,
                  cols,
                  rows,
                  c,
                  r,
                  c * TILE_SIZE,
                  r * TILE_SIZE,
                  theme,
                  polished
                );
              }
            }
          }
        }
        this.tileCacheKey = key;
        return;
      }
    }

    this.tileCacheKey = key;
    this.drawAutoTiledGridToCanvas(this.tileCache, this.tileCacheCtx, tiles, cols, rows, theme, polished, rotations);
    if (this.tileSnap.length !== cols * rows) this.tileSnap = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      const rowArr = tiles[r];
      const base = r * cols;
      for (let c = 0; c < cols; c++) {
        this.tileSnap[base + c] = (rowArr[c] ?? 0) & 0xff;
      }
    }
    this.tileSnapCols = cols;
    this.tileSnapRows = rows;
    this.tileSnapMeta = snapMeta;
  }

  private drawTileCellToContext(
    ctx: CanvasRenderingContext2D,
    tiles: number[][],
    cols: number,
    rows: number,
    c: number,
    r: number,
    x: number,
    y: number,
    theme: ZoneTheme,
    polished: boolean
  ): void {
    const t = tiles[r][c];
    if (t !== TileType.SOLID && t !== TileType.ICE && t !== TileType.STICKY) return;
    const isIce = t === TileType.ICE;
    const isSticky = t === TileType.STICKY;

    if (!polished) {
      if (isSticky) {
        ctx.fillStyle = '#0e281f';
        ctx.fillRect(x, y, TILE_SIZE, 16);
        ctx.fillStyle = '#8affc8';
        ctx.fillRect(x, y, TILE_SIZE, 3);
        return;
      }
      ctx.fillStyle = isIce ? '#3fa9d4' : theme.wall;
      ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
      ctx.strokeStyle = isIce ? '#9befff' : theme.wallEdge;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      return;
    }

    const n = this.isStructuralSolid(tiles, cols, rows, c, r - 1);
    const e = this.isStructuralSolid(tiles, cols, rows, c + 1, r);
    const s = this.isStructuralSolid(tiles, cols, rows, c, r + 1);
    const w = this.isStructuralSolid(tiles, cols, rows, c - 1, r);

    if (isSticky) {
      const leftNonStickyFloor =
        c > 0 && (tiles[r][c - 1] === TileType.SOLID || tiles[r][c - 1] === TileType.ICE);
      const rightNonStickyFloor =
        c < cols - 1 && (tiles[r][c + 1] === TileType.SOLID || tiles[r][c + 1] === TileType.ICE);
      const topSolidFloor =
        r > 0 && (tiles[r - 1][c] === TileType.SOLID || tiles[r - 1][c] === TileType.ICE);
      const botSolidFloor =
        r < rows - 1 && (tiles[r + 1][c] === TileType.SOLID || tiles[r + 1][c] === TileType.ICE);
      const embeddedInFloor = leftNonStickyFloor || rightNonStickyFloor || topSolidFloor || botSolidFloor;
      const stickyL = c > 0 && tiles[r][c - 1] === TileType.STICKY;
      const stickyR = c < cols - 1 && tiles[r][c + 1] === TileType.STICKY;

      if (embeddedInFloor) {
        // Blend body seamlessly into surrounding architectural floor/wall so only the grip surface layer shows!
        const ch = 8;
        const tl = !n && !w ? ch : 0;
        const tr = !n && !e ? ch : 0;
        const br = !s && !e ? ch : 0;
        const bl = !s && !w ? ch : 0;
        ctx.save();
        this.traceChamfer(ctx, x, y, TILE_SIZE, TILE_SIZE, tl, tr, br, bl);
        ctx.clip();
        const bodyG = ctx.createLinearGradient(x, y, x, y + TILE_SIZE);
        bodyG.addColorStop(0, theme.wallEdge);
        bodyG.addColorStop(0.24, theme.wall);
        bodyG.addColorStop(1, theme.wallCore);
        ctx.fillStyle = bodyG;
        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        if (this.brushedPattern) {
          ctx.globalAlpha = 0.1;
          ctx.fillStyle = this.brushedPattern;
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.globalAlpha = 1;
        }
        ctx.restore();
      }

      // Draw ONLY a sleek razor-clean Mag-Grip surface trim wrapping exposed top/bottom/outer corner edges!
      const drawStrip = (sy: number, stripH: number, onBottomFace: boolean) => {
        ctx.save();
        const padL = stickyL || embeddedInFloor ? 0 : 1;
        const padR = stickyR || embeddedInFloor ? 0 : 1;
        const sw = TILE_SIZE - padL - padR;
        const g = ctx.createLinearGradient(x, sy, x, sy + stripH);
        g.addColorStop(0, onBottomFace ? '#228b22' : '#74f24b');
        g.addColorStop(0.55, '#46c93a');
        g.addColorStop(1, onBottomFace ? '#74f24b' : '#185e24');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(x + padL, sy, sw, stripH, stickyL || embeddedInFloor ? 0 : 3);
        ctx.fill();

        // Crisp neon top highlight line
        ctx.fillStyle = '#c8ff96';
        ctx.fillRect(x + padL + 1, onBottomFace ? sy + stripH - 2 : sy, sw - 2, 2);

        // Micro magnetic grip studs sticking slightly along traction surface
        ctx.fillStyle = '#eaffd6';
        const studY = onBottomFace ? sy + stripH : sy - 2;
        for (let gx = x + 6; gx < x + TILE_SIZE - 5; gx += 12) {
          ctx.fillRect(gx, studY, 4, 2);
        }
        ctx.restore();
      };

      if (!embeddedInFloor) {
        drawStrip(y, 9, false);
      } else {
        if (!n) drawStrip(y, 7, false);
        if (!s) drawStrip(y + TILE_SIZE - 7, 7, true);
        // Cleanly wrap outer exposed vertical corners (matches reference screenshot!)
        if (!w) {
          ctx.fillStyle = '#4ad13e';
          ctx.fillRect(x, y, 6, TILE_SIZE);
          ctx.fillStyle = '#c8ff96';
          ctx.fillRect(x, y, 2, TILE_SIZE);
        }
        if (!e) {
          ctx.fillStyle = '#4ad13e';
          ctx.fillRect(x + TILE_SIZE - 6, y, 6, TILE_SIZE);
          ctx.fillStyle = '#c8ff96';
          ctx.fillRect(x + TILE_SIZE - 2, y, 2, TILE_SIZE);
        }
      }
      return;
    }

    const ch = 8;
    const tl = !n && !w ? ch : 0;
    const tr = !n && !e ? ch : 0;
    const br = !s && !e ? ch : 0;
    const bl = !s && !w ? ch : 0;

    ctx.save();
    this.traceChamfer(ctx, x, y, TILE_SIZE, TILE_SIZE, tl, tr, br, bl);
    ctx.clip();

    const isCore = n && e && s && w;
    const grad = ctx.createLinearGradient(x, y, x, y + TILE_SIZE);
    if (isIce) {
      grad.addColorStop(0, '#78f0ff');
      grad.addColorStop(0.45, '#2b8db8');
      grad.addColorStop(1, '#124663');
    } else if (isCore) {
      grad.addColorStop(0, theme.wallCore);
      grad.addColorStop(1, theme.voidDeep);
    } else {
      grad.addColorStop(0, theme.wallEdge);
      grad.addColorStop(0.22, theme.wall);
      grad.addColorStop(1, theme.wallCore);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

    if (this.brushedPattern && !isIce) {
      ctx.globalAlpha = 0.1;
      ctx.fillStyle = this.brushedPattern;
      ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
      ctx.globalAlpha = 1;
    }

    const h = coordHash(c, r);
    const variant = h & 3;
    ctx.strokeStyle = 'rgba(10, 14, 34, 0.5)';
    ctx.lineWidth = 1.5;

    if (isIce) {
      // Crystalline sapphire prism sheen & frost fracture facets
      ctx.fillStyle = 'rgba(225, 254, 255, 0.16)';
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 4);
      ctx.lineTo(x + 34, y + 4);
      ctx.lineTo(x + 12, y + 42);
      ctx.lineTo(x + 4, y + 26);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(228, 254, 255, 0.56)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + 10, y + 18);
      ctx.lineTo(x + 28, y + 7);
      ctx.moveTo(x + 26, y + 50);
      ctx.lineTo(x + 56, y + 22);
      ctx.moveTo(x + 18, y + 36);
      ctx.lineTo(x + 38, y + 28);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.65;
      ctx.fillRect(x + 14 + (variant * 9), y + 12, 2.5, 2.5);
      ctx.fillRect(x + 44, y + 38 - (variant * 4), 2, 2);
      ctx.globalAlpha = 1;
    } else if (variant === 0) {
      ctx.strokeRect(x + 7, y + 7, TILE_SIZE - 14, TILE_SIZE - 14);
      ctx.fillStyle = 'rgba(180, 200, 255, 0.24)';
      for (const [rx, ry] of [[12, 12], [52, 12], [12, 52], [52, 52]]) {
        ctx.beginPath();
        ctx.arc(x + rx, y + ry, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (variant === 1) {
      ctx.fillStyle = 'rgba(11, 15, 34, 0.52)';
      ctx.fillRect(x + 12, y + 16, TILE_SIZE - 24, 32);
      ctx.fillStyle = 'rgba(160, 185, 255, 0.2)';
      for (let sy = 20; sy <= 42; sy += 7) {
        ctx.fillRect(x + 15, y + sy, TILE_SIZE - 30, 2);
      }
    } else if (variant === 2) {
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 32);
      ctx.lineTo(x + TILE_SIZE - 4, y + 32);
      ctx.stroke();
      ctx.fillStyle = theme.accent;
      ctx.globalAlpha = 0.22;
      ctx.fillRect(x + 43, y + 13, 8, 4);
      ctx.globalAlpha = 1;
    } else {
      ctx.strokeRect(x + 9, y + 9, 25, TILE_SIZE - 18);
      ctx.beginPath();
      ctx.moveTo(x + 44, y + 16);
      ctx.lineTo(x + 52, y + 16);
      ctx.lineTo(x + 52, y + 48);
      ctx.stroke();
    }

    if (n) {
      const ao = ctx.createLinearGradient(x, y, x, y + 10);
      ao.addColorStop(0, 'rgba(7, 10, 24, 0.48)');
      ao.addColorStop(1, 'rgba(7, 10, 24, 0)');
      ctx.fillStyle = ao;
      ctx.fillRect(x, y, TILE_SIZE, 10);
    }
    if (s) {
      const ao = ctx.createLinearGradient(x, y + TILE_SIZE, x, y + TILE_SIZE - 10);
      ao.addColorStop(0, 'rgba(7, 10, 24, 0.52)');
      ao.addColorStop(1, 'rgba(7, 10, 24, 0)');
      ctx.fillStyle = ao;
      ctx.fillRect(x, y + TILE_SIZE - 10, TILE_SIZE, 10);
    }

    const edgeCol = isIce ? '#9df5ff' : isSticky ? '#a8ff60' : theme.wallEdge;
    const lipCol = isIce ? '#e4feff' : isSticky ? '#d9ffaa' : theme.wallLip;
    if (!n) {
      ctx.fillStyle = edgeCol;
      ctx.fillRect(x, y, TILE_SIZE, 7);
      ctx.fillStyle = lipCol;
      ctx.fillRect(x, y, TILE_SIZE, 2.2);
    }
    if (!s) {
      ctx.fillStyle = theme.wallCore;
      ctx.fillRect(x, y + TILE_SIZE - 6, TILE_SIZE, 6);
      ctx.fillStyle = edgeCol;
      ctx.fillRect(x, y + TILE_SIZE - 2, TILE_SIZE, 2);
    }
    if (!w) {
      ctx.fillStyle = edgeCol;
      ctx.fillRect(x, y, 3, TILE_SIZE);
    }
    if (!e) {
      ctx.fillStyle = edgeCol;
      ctx.fillRect(x + TILE_SIZE - 3, y, 3, TILE_SIZE);
    }
    ctx.restore();

    if (polished && t === TileType.SOLID && r > 0 && r < rows - 1 && c > 0 && c < cols - 1) {
      if (tiles[r - 1][c] !== TileType.SOLID && h % 3 === 0) {
        ctx.fillStyle = theme.wallEdge;
        ctx.fillRect(x + 12, y - 3, TILE_SIZE - 24, 3);
      }
      if (tiles[r + 1][c] !== TileType.SOLID && h % 4 === 1) {
        ctx.strokeStyle = theme.voidDeep;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(x + 10, y + TILE_SIZE);
        ctx.quadraticCurveTo(x + 32, y + TILE_SIZE + 11, x + 54, y + TILE_SIZE);
        ctx.stroke();
      }
    }
  }

  private drawAutoTiledGridToCanvas(
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    tiles: number[][],
    cols: number,
    rows: number,
    theme: ZoneTheme,
    polished: boolean,
    _rotations?: number[][]
  ): void {
    const worldW = cols * TILE_SIZE;
    const worldH = rows * TILE_SIZE;
    if (canvas.width !== worldW || canvas.height !== worldH) {
      canvas.width = worldW;
      canvas.height = worldH;
    }
    ctx.clearRect(0, 0, worldW, worldH);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        this.drawTileCellToContext(ctx, tiles, cols, rows, c, r, c * TILE_SIZE, r * TILE_SIZE, theme, polished);
      }
    }
  }

  private drawTiledBackdrop(
    ctx: CanvasRenderingContext2D,
    img: HTMLCanvasElement,
    camX: number,
    camY: number,
    viewW: number,
    speed: number
  ): void {
    const w = img.width;
    const ox = -(((camX * speed) % w) + w) % w;
    const oy = Math.min(0, -camY * (speed * 0.42));
    ctx.drawImage(img, ox, oy);
    if (ox + w < viewW) ctx.drawImage(img, ox + w, oy);
  }

  private renderPass1Backdrop(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    viewW: number,
    viewH: number,
    theme: ZoneTheme,
    timeSec: number,
    enabled: boolean
  ): void {
    ctx.fillStyle = theme.voidDeep;
    ctx.fillRect(0, 0, viewW, viewH);
    if (!enabled) return;

    this.ensureZoneBackdrop(theme.id);
    this.drawTiledBackdrop(ctx, this.farCanvas, camX, camY, viewW, 0.15);
    this.drawTiledBackdrop(ctx, this.midCanvas, camX, camY, viewW, 0.35);
    this.drawTiledBackdrop(ctx, this.nearCanvas, camX, camY, viewW, 0.65);

    // Atmospheric background particles
    ctx.save();
    for (const d of this.bgParticles) {
      const px = (((d.x + timeSec * d.vx - camX * 0.85) % (viewW + 80)) + (viewW + 80)) % (viewW + 80) - 40;
      const py = (((d.y + timeSec * d.vy - camY * 0.85) % (viewH + 80)) + (viewH + 80)) % (viewH + 80) - 40;
      ctx.globalAlpha = d.alpha;
      if (theme.particleStyle === 'data') {
        ctx.font = `700 ${d.size}px monospace`;
        ctx.fillStyle = theme.accent;
        ctx.fillText(d.glyph, px, py);
      } else {
        ctx.fillStyle = theme.particleStyle === 'snow' ? '#e0faff' : theme.accent;
        ctx.beginPath();
        ctx.arc(px, py, theme.particleStyle === 'snow' ? 2.2 : 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private renderPass4Lightmap(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    viewW: number,
    viewH: number,
    ambientHex: string,
    zoom = 1
  ): void {
    const scale = 0.25;
    const bw = Math.max(1, Math.ceil(viewW * scale));
    const bh = Math.max(1, Math.ceil(viewH * scale));
    if (this.lightCanvas.width !== bw || this.lightCanvas.height !== bh) {
      this.lightCanvas.width = bw;
      this.lightCanvas.height = bh;
    }

    const lctx = this.lightCtx;
    lctx.globalCompositeOperation = 'source-over';
    lctx.globalAlpha = 1;
    lctx.fillStyle = ambientHex;
    lctx.fillRect(0, 0, bw, bh);

    lctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.lightCount; i++) {
      const lt = this.lightPool[i];
      const sx = (lt.x - camX) * zoom;
      const sy = (lt.y - camY) * zoom;
      const r = lt.radius * zoom;
      if (sx + r < 0 || sx - r > viewW || sy + r < 0 || sy - r > viewH) continue;
      if (lt.intensity <= 0.01) continue;
      const sp = this.getLightSprite(lt.color);
      lctx.globalAlpha = Math.min(1, lt.intensity);
      lctx.drawImage(sp, (sx - r) * scale, (sy - r) * scale, r * 2 * scale, r * 2 * scale);
    }

    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.lightCanvas, 0, 0, viewW, viewH);
    ctx.restore();
  }

  /** Zero-filter bilinear dual-downscale Emissive Bloom (fast & portable 60 FPS everywhere!) */
  private renderPass5Bloom(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    viewW: number,
    viewH: number,
    drawEmissive: (c: CanvasRenderingContext2D) => void
  ): void {
    const qW = Math.max(1, Math.ceil(viewW * 0.25));
    const qH = Math.max(1, Math.ceil(viewH * 0.25));
    const eW = Math.max(1, Math.ceil(viewW * 0.125));
    const eH = Math.max(1, Math.ceil(viewH * 0.125));

    if (this.bloomQuarter.width !== qW || this.bloomQuarter.height !== qH) {
      this.bloomQuarter.width = qW;
      this.bloomQuarter.height = qH;
      this.bloomEighth.width = eW;
      this.bloomEighth.height = eH;
    }

    const qCtx = this.bloomQuarterCtx;
    qCtx.setTransform(1, 0, 0, 1, 0, 0);
    qCtx.clearRect(0, 0, qW, qH);
    qCtx.save();
    qCtx.scale(0.25, 0.25);
    qCtx.translate(-camX, -camY);
    drawEmissive(qCtx);
    qCtx.restore();

    // Downsample 1/4 -> 1/8 for smooth hardware-free Gaussian-like bloom halo
    const eCtx = this.bloomEighthCtx;
    eCtx.clearRect(0, 0, eW, eH);
    eCtx.imageSmoothingEnabled = true;
    eCtx.drawImage(this.bloomQuarter, 0, 0, eW, eH);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = 0.42;
    ctx.drawImage(this.bloomEighth, 0, 0, viewW, viewH);
    ctx.globalAlpha = 0.24;
    ctx.drawImage(this.bloomQuarter, 0, 0, viewW, viewH);
    ctx.restore();
  }

  private renderPass6Foreground(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    viewW: number,
    viewH: number,
    theme: ZoneTheme,
    timeSec: number,
    enabled: boolean,
    lowHpRatio: number,
    slowRatio = 0
  ): void {
    if (!enabled) return;

    // 1. Zone-specific overlay (spaceStrobe / lampFlicker / crystal shimmer)
    const cycle = (timeSec * 0.18) % 1;
    const pulse = Math.pow(Math.max(0, Math.sin(timeSec * 1.15)), 4);
    if (theme.overlayStyle === 'spaceStrobe' || theme.overlayStyle === 'neonFanSign') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 2; i++) {
        const p = (cycle + i * 0.5) % 1;
        const bx = -280 + p * (viewW + 680);
        const alpha = (0.04 + pulse * 0.04) * Math.sin(p * Math.PI);
        if (alpha <= 0.004) continue;
        const grad = ctx.createLinearGradient(bx, 0, bx + 220, viewH);
        grad.addColorStop(0, theme.accent);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = alpha;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx + 120, 0);
        ctx.lineTo(bx + 360, viewH);
        ctx.lineTo(bx + 185, viewH);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Foreground floating data/dust
    ctx.save();
    for (const d of this.fgParticles) {
      const px = (((d.x + timeSec * d.vx - camX * 1.24) % (viewW + 100)) + (viewW + 100)) % (viewW + 100) - 50;
      const py = (((d.y + timeSec * d.vy - camY * 1.08) % (viewH + 100)) + (viewH + 100)) % (viewH + 100) - 50;
      ctx.globalAlpha = d.alpha;
      ctx.fillStyle = theme.accent;
      if (theme.particleStyle === 'data') {
        ctx.font = `800 ${d.size}px monospace`;
        ctx.fillText(d.glyph, px, py);
      } else {
        ctx.beginPath();
        ctx.arc(px, py, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 4. Radial vignette
    this.ensureVignette(viewW, viewH);
    ctx.drawImage(this.vignetteCanvas, 0, 0, viewW, viewH);

    // 5. Critical low-HP subtle peripheral pulse
    if (lowHpRatio > 0) {
      ctx.save();
      const g = ctx.createRadialGradient(viewW * 0.5, viewH * 0.5, viewW * 0.25, viewW * 0.5, viewH * 0.5, viewW * 0.65);
      g.addColorStop(0, 'rgba(255,40,80,0)');
      g.addColorStop(1, `rgba(255,40,80,${0.25 * lowHpRatio * (0.6 + 0.4 * Math.sin(timeSec * 8))})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.restore();
    }

    // 6. Chrono Dilation (Slow Time) soft peripheral rim aura & subtle scanline grid
    if (slowRatio > 0) {
      ctx.save();
      const cg = ctx.createRadialGradient(viewW * 0.5, viewH * 0.5, viewW * 0.3, viewW * 0.5, viewH * 0.5, viewW * 0.68);
      cg.addColorStop(0, 'rgba(139, 92, 246, 0)');
      cg.addColorStop(1, `rgba(139, 92, 246, ${0.24 * slowRatio})`);
      ctx.fillStyle = cg;
      ctx.fillRect(0, 0, viewW, viewH);

      ctx.strokeStyle = `rgba(167, 139, 250, ${0.065 * slowRatio})`;
      ctx.lineWidth = 1;
      const offset = (timeSec * 24) % 18;
      ctx.beginPath();
      for (let sy = offset; sy < viewH; sy += 18) {
        ctx.moveTo(0, sy);
        ctx.lineTo(viewW, sy);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  /* =========================================================================
     GAMEPLAY RENDER ENTRYPOINT (ALL 6 PASSES)
     ========================================================================= */
  public renderSimulation(
    ctx: CanvasRenderingContext2D,
    sim: GameSimulation,
    viewW: number,
    viewH: number,
    flags: RenderPipelineFlags
  ): void {
    const theme = ZONES[sim.level.zone];
    const shakeAmp = sim.trauma * sim.trauma * 10;
    const sx = shakeAmp > 0.1 ? (Math.random() - 0.5) * 2 * shakeAmp : 0;
    const sy = shakeAmp > 0.1 ? (Math.random() - 0.5) * 2 * shakeAmp : 0;
    const rawCamX = Math.round(sim.camera.x + sx);
    const rawCamY = Math.round(sim.camera.y + sy);
    const z = clamp(sim.cameraZoom || 1, 0.65, 2.0);
    const effViewW = viewW / z;
    const effViewH = viewH / z;
    const camX = z === 1 ? rawCamX : rawCamX + (viewW - effViewW) * 0.5;
    const camY = z === 1 ? rawCamY : rawCamY + (viewH - effViewH) * 0.5;
    const bgCamX = sim.worldMode ? sim.worldCol * TILE_SIZE + camX : camX;
    const bgCamY = sim.worldMode ? sim.worldRow * TILE_SIZE + camY : camY;
    const worldW = sim.level.cols * TILE_SIZE;
    const worldH = sim.level.rows * TILE_SIZE;

    // Pass 1: Continuous World-Space Parallax + Fog + Background Ambient Particles
    this.renderPass1Backdrop(ctx, bgCamX, bgCamY, viewW, viewH, theme, sim.worldTime, flags.parallax);

    // Smooth zone-theme color transition across biome boundaries
    if (sim.zoneBlendTimer > 0 && sim.zoneBlendFrom !== null && sim.zoneBlendFrom !== sim.level.zone) {
      const prevTheme = ZONES[sim.zoneBlendFrom];
      ctx.save();
      ctx.globalAlpha = clamp(sim.zoneBlendTimer / 0.55, 0, 1) * 0.28;
      ctx.fillStyle = prevTheme.tint;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.restore();
    }

    ctx.save();
    if (z !== 1) {
      ctx.scale(z, z);
    }

    // Pass 2: Terrain (Chunked Multi-Biome Streaming for Continuous Open Worlds!)
    if (sim.continuousRegions.length > 0) {
      this.drawContinuousWorldChunks(ctx, sim, camX, camY, effViewW, effViewH, flags.autoTile);
      sim.autoTileDirty = false;
    } else {
      if (sim.worldMode && sim.edgeNeighbors.length > 0) {
        this.drawNeighborRoomsLive(ctx, sim, camX, camY, effViewW, effViewH, flags.autoTile);
      }

      let activeTileCanvas: HTMLCanvasElement;
      if (sim.worldMode) {
        activeTileCanvas = this.getOrBuildRoomTileCanvas(
          sim.level.id,
          sim.tiles,
          sim.level.cols,
          sim.level.rows,
          theme,
          flags.autoTile,
          sim.rotations
        );
        sim.autoTileDirty = false;
      } else {
        if (sim.autoTileDirty || this.tileCacheKey !== `${theme.id}_${sim.level.cols}x${sim.level.rows}_${flags.autoTile ? 1 : 0}`) {
          this.rebuildTileCache(sim.tiles, sim.level.cols, sim.level.rows, theme, flags.autoTile, undefined, sim.rotations);
          sim.autoTileDirty = false;
        }
        activeTileCanvas = this.tileCache;
      }
      const csx = Math.max(0, Math.floor(camX));
      const csy = Math.max(0, Math.floor(camY));
      const csw = Math.min(worldW - csx, Math.ceil(effViewW) + 2);
      const csh = Math.min(worldH - csy, Math.ceil(effViewH) + 2);
      if (csw > 0 && csh > 0) {
        ctx.drawImage(activeTileCanvas, csx, csy, csw, csh, csx - camX, csy - camY, csw, csh);
      }
    }

    // Pass 3: World Entities, Wiring, Hazards, Enemies, 7-Part Robot & Particles
    ctx.save();
    ctx.translate(-camX, -camY);
    this.drawWorldPass3(ctx, sim, theme, camX, effViewW, camY, effViewH);
    ctx.restore();
    ctx.restore();

    // Pass 4: 2D Lightmap (1/4 res multiply, viewport-culled across continuous worlds!)
    if (flags.lightmap) {
      this.collectSimLights(sim, theme, camX, effViewW, camY, effViewH);
      ctx.save();
      if (z !== 1) ctx.scale(z, z);
      this.renderPass4Lightmap(ctx, camX, camY, effViewW, effViewH, theme.ambientLight, 1);
      ctx.restore();
    }

    // Pass 5: Selective Emissive Bloom (viewport-culled!)
    if (flags.emissive) {
      ctx.save();
      if (z !== 1) ctx.scale(z, z);
      this.renderPass5Bloom(ctx, camX, camY, effViewW, effViewH, (ec) =>
        this.drawSimEmissive(ec, sim, theme, camX, effViewW, camY, effViewH)
      );
      ctx.restore();
    }

    // Pass 6: Foreground FX, Zone Overlay, Vignette, Low-HP & Chrono Pulse
    const lowHpRatio = sim.player.hp <= 2 ? (3 - sim.player.hp) / 2 : 0;
    const slowRatio = sim.player.slowTimer > 0 ? Math.min(1, sim.player.slowTimer / 0.8) : 0;
    this.renderPass6Foreground(ctx, bgCamX, bgCamY, viewW, viewH, theme, sim.worldTime, flags.foreground, lowHpRatio, slowRatio);

    // Pass 6b: Screen-space Neural Hack Link Framing & Off-Screen Body Alert Arrow
    if (sim.hackedEnemyId !== null && sim.outcome === 'none') {
      this.drawNeuralHackScreenHUD(ctx, sim, camX, camY, effViewW, effViewH);
    }

    // Pass 6c: Directional Crimson Damage Vignette, RGB Chromatic Impact Flash & Slow-End Snap
    if (sim.damageVignetteAlpha > 0.01) {
      const a = clamp(sim.damageVignetteAlpha, 0, 1);
      const cx = viewW * (0.5 - clamp(sim.damageVignetteDirX, -1, 1) * 0.2);
      const cy = viewH * (0.5 - clamp(sim.damageVignetteDirY, -1, 1) * 0.2);
      ctx.save();
      const vg = ctx.createRadialGradient(cx, cy, Math.min(viewW, viewH) * 0.24, viewW * 0.5, viewH * 0.5, Math.max(viewW, viewH) * 0.72);
      vg.addColorStop(0, 'rgba(255, 30, 80, 0)');
      vg.addColorStop(0.68, `rgba(255, 30, 80, ${(0.22 * a).toFixed(3)})`);
      vg.addColorStop(1, `rgba(255, 20, 68, ${(0.58 * a).toFixed(3)})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.restore();
    }

    if (sim.chromaticFlash > 0.01) {
      const ca = clamp(sim.chromaticFlash, 0, 1);
      const split = 6 + ca * 14;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255, 42, 133, ${(0.14 * ca).toFixed(3)})`;
      ctx.fillRect(0, 0, split, viewH);
      ctx.fillStyle = `rgba(56, 249, 215, ${(0.14 * ca).toFixed(3)})`;
      ctx.fillRect(viewW - split, 0, split, viewH);
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.18 * ca).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(2, 2, viewW - 4, viewH - 4);
      ctx.restore();
    }

    if (sim.slowEndFlash > 0.01) {
      const sf = clamp(sim.slowEndFlash / 0.55, 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(196, 181, 253, ${(0.55 * sf).toFixed(3)})`;
      ctx.lineWidth = 4 + sf * 6;
      ctx.strokeRect(4, 4, viewW - 8, viewH - 8);
      ctx.restore();
    }

    // Pass 6d: Metroidvania Region Entry Slide-In Title Banner
    if (sim.sectorBanner) {
      const sb = sim.sectorBanner;
      const elapsed = sb.maxTimer - sb.timer;
      const enter = clamp(elapsed / 0.35, 0, 1);
      const exit = clamp(sb.timer / 0.45, 0, 1);
      const alpha = Math.min(enter, exit);
      const slideY = (1 - (1 - Math.pow(1 - enter, 3))) * -18;
      if (alpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(viewW * 0.5, 96 + slideY);
        ctx.fillStyle = 'rgba(7, 11, 26, 0.84)';
        ctx.beginPath();
        ctx.roundRect(-190, -24, 380, 52, 8);
        ctx.fill();
        ctx.strokeStyle = sb.color;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = sb.color;
        ctx.fillRect(-130 * enter, 25, 260 * enter, 2.5);

        ctx.fillStyle = '#ffffff';
        ctx.font = '700 17px "Chakra Petch", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sb.title.toUpperCase(), 0, -5);

        ctx.fillStyle = '#9db4e2';
        ctx.font = '600 10.5px "JetBrains Mono", monospace';
        ctx.fillText(sb.subtitle, 0, 13);
        ctx.restore();
      }
    }

    // Pass 7: Celeste-style snappy diagonal screen wipe during hazard/death reassembly
    if (sim.celesteRespawn) {
      const cr = sim.celesteRespawn;
      const frac = clamp(cr.timer / Math.max(0.01, cr.duration), 0, 1);
      // Cover sweeps cleanly in at end of burst (0.35 -> 1.0) and sweeps away at start of reform (0.0 -> 0.85)
      const cov =
        cr.phase === 'burst'
          ? clamp((frac - 0.35) / 0.65, 0, 1)
          : clamp(1 - frac / 0.85, 0, 1);
      if (cov > 0.01) {
        const skew = viewH * 0.22 * cr.wipeDir;
        const wCov = (viewW + Math.abs(skew) + 40) * cov;
        ctx.save();
        ctx.fillStyle = '#04060f';
        ctx.beginPath();
        if (cr.phase === 'burst') {
          const xStart = cr.wipeDir > 0 ? -Math.abs(skew) - 20 : viewW + Math.abs(skew) + 20;
          const xEdge = xStart + cr.wipeDir * wCov;
          ctx.moveTo(xStart, 0);
          ctx.lineTo(xEdge, 0);
          ctx.lineTo(xEdge - skew, viewH);
          ctx.lineTo(xStart - skew, viewH);
        } else {
          const xEnd = cr.wipeDir > 0 ? viewW + Math.abs(skew) + 20 : -Math.abs(skew) - 20;
          const xEdge = xEnd - cr.wipeDir * wCov;
          ctx.moveTo(xEdge, 0);
          ctx.lineTo(xEnd, 0);
          ctx.lineTo(xEnd + skew, viewH);
          ctx.lineTo(xEdge + skew, viewH);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  public invalidateWorldCaches(): void {
    this.roomTileCaches.clear();
    this.worldChunkCaches.clear();
    this.previewCache.clear();
    this.tileSnapMeta = '';
    this.editorWireKey = '';
  }

  private getOrBuildWorldChunkCanvas(
    sim: GameSimulation,
    chunkCol: number,
    chunkRow: number,
    polished: boolean
  ): HTMLCanvasElement {
    const CHUNK_TILES = 16;
    const id = `${chunkCol}_${chunkRow}`;
    const key = `${sim.level.id}_${sim.level.updatedAt ?? 0}_${id}_${polished ? 1 : 0}`;
    const existing = this.worldChunkCaches.get(id);
    if (existing && existing.key === key) {
      return existing.canvas;
    }

    const c0 = chunkCol * CHUNK_TILES;
    const r0 = chunkRow * CHUNK_TILES;
    const c1 = Math.min(sim.level.cols, c0 + CHUNK_TILES);
    const r1 = Math.min(sim.level.rows, r0 + CHUNK_TILES);
    const cw = Math.max(1, (c1 - c0) * TILE_SIZE);
    const ch = Math.max(1, (r1 - r0) * TILE_SIZE);

    const off = document.createElement('canvas');
    off.width = cw;
    off.height = ch;
    const octx = off.getContext('2d')!;
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) {
        const cellTheme = ZONES[sim.getZoneAtCell(c, r)];
        this.drawTileCellToContext(
          octx,
          sim.tiles,
          sim.level.cols,
          sim.level.rows,
          c,
          r,
          (c - c0) * TILE_SIZE,
          (r - r0) * TILE_SIZE,
          cellTheme,
          polished
        );
      }
    }
    this.worldChunkCaches.set(id, { canvas: off, key });
    return off;
  }

  private drawContinuousWorldChunks(
    ctx: CanvasRenderingContext2D,
    sim: GameSimulation,
    camX: number,
    camY: number,
    viewW: number,
    viewH: number,
    polished: boolean
  ): void {
    const CHUNK_TILES = 16;
    const CHUNK_PX = CHUNK_TILES * TILE_SIZE;
    const maxChunkC = Math.max(0, Math.ceil(sim.level.cols / CHUNK_TILES) - 1);
    const maxChunkR = Math.max(0, Math.ceil(sim.level.rows / CHUNK_TILES) - 1);
    const cc0 = Math.max(0, Math.floor(camX / CHUNK_PX));
    const cc1 = Math.min(maxChunkC, Math.floor((camX + viewW) / CHUNK_PX));
    const cr0 = Math.max(0, Math.floor(camY / CHUNK_PX));
    const cr1 = Math.min(maxChunkR, Math.floor((camY + viewH) / CHUNK_PX));

    for (let cr = cr0; cr <= cr1; cr++) {
      for (let cc = cc0; cc <= cc1; cc++) {
        const chunkCanvas = this.getOrBuildWorldChunkCanvas(sim, cc, cr, polished);
        const wx = cc * CHUNK_PX;
        const wy = cr * CHUNK_PX;
        ctx.drawImage(chunkCanvas, wx - camX, wy - camY);
      }
    }

    // Lookahead prewarm: silently prepare 1 off-screen neighboring chunk per frame ahead of Nova!
    let prewarmed = 0;
    const lookC0 = Math.max(0, cc0 - 1);
    const lookC1 = Math.min(maxChunkC, cc1 + 1);
    const lookR0 = Math.max(0, cr0 - 1);
    const lookR1 = Math.min(maxChunkR, cr1 + 1);
    for (let cr = lookR0; cr <= lookR1 && prewarmed < 1; cr++) {
      for (let cc = lookC0; cc <= lookC1 && prewarmed < 1; cc++) {
        const id = `${cc}_${cr}`;
        const key = `${sim.level.id}_${sim.level.updatedAt ?? 0}_${id}_${polished ? 1 : 0}`;
        const cached = this.worldChunkCaches.get(id);
        if (!cached || cached.key !== key) {
          this.getOrBuildWorldChunkCanvas(sim, cc, cr, polished);
          prewarmed++;
        }
      }
    }
  }

  public prewarmWorldRoom(roomId: string, level: LevelData, polished: boolean): void {
    const theme = ZONES[level.zone];
    this.ensureZoneBackdrop(level.zone);
    this.getOrBuildRoomTileCanvas(roomId, level.tiles, level.cols, level.rows, theme, polished, level.rotations);
  }

  private getOrBuildRoomTileCanvas(
    roomId: string,
    tiles: number[][],
    cols: number,
    rows: number,
    theme: ZoneTheme,
    polished: boolean,
    rotations?: number[][]
  ): HTMLCanvasElement {
    const cacheKey = `${roomId}_${theme.id}_${cols}x${rows}_${polished ? 1 : 0}`;
    const existing = this.roomTileCaches.get(roomId);
    if (existing && existing.key === cacheKey) {
      return existing.canvas;
    }
    const off = document.createElement('canvas');
    const offCtx = off.getContext('2d')!;
    this.drawAutoTiledGridToCanvas(off, offCtx, tiles, cols, rows, theme, polished, rotations);
    this.roomTileCaches.set(roomId, { canvas: off, key: cacheKey });
    return off;
  }

  private drawNeighborRoomsLive(
    ctx: CanvasRenderingContext2D,
    sim: GameSimulation,
    camX: number,
    camY: number,
    viewW: number,
    viewH: number,
    polished: boolean
  ): void {
    const waterFrozen = sim.isWaterFrozen();
    for (const nb of sim.edgeNeighbors) {
      const ox = (nb.worldCol - sim.worldCol) * TILE_SIZE;
      const oy = (nb.worldRow - sim.worldRow) * TILE_SIZE;
      const nw = nb.cols * TILE_SIZE;
      const nh = nb.rows * TILE_SIZE;
      if (ox + nw < camX - 32 || ox > camX + viewW + 32 || oy + nh < camY - 32 || oy > camY + viewH + 32) {
        continue;
      }

      const nbTheme = ZONES[nb.zone];
      const delta = sim.neighborDeltas[nb.roomId];
      const brokenSet = new Set(delta?.brokenCrackCells ?? []);
      const collectedSet = new Set(delta?.collectedEntityIds ?? []);
      const nbCanvas = this.getOrBuildRoomTileCanvas(
        nb.roomId,
        nb.tiles,
        nb.cols,
        nb.rows,
        nbTheme,
        polished,
        nb.rotations
      );

      // Draw neighbor cached structural terrain clipped nicely into view
      const visLeft = Math.max(0, Math.floor(camX - ox));
      const visTop = Math.max(0, Math.floor(camY - oy));
      const visRight = Math.min(nw, Math.ceil(camX + viewW - ox));
      const visBot = Math.min(nh, Math.ceil(camY + viewH - oy));
      if (visRight > visLeft && visBot > visTop) {
        ctx.drawImage(
          nbCanvas,
          visLeft,
          visTop,
          visRight - visLeft,
          visBot - visTop,
          ox + visLeft - camX,
          oy + visTop - camY,
          visRight - visLeft,
          visBot - visTop
        );
      }

      // Draw neighbor dynamic tiles & props in exact screen offset
      const minC = Math.max(0, Math.floor((camX - ox) / TILE_SIZE) - 1);
      const maxC = Math.min(nb.cols - 1, Math.ceil((camX + viewW - ox) / TILE_SIZE) + 1);
      const minR = Math.max(0, Math.floor((camY - oy) / TILE_SIZE) - 1);
      const maxR = Math.min(nb.rows - 1, Math.ceil((camY + viewH - oy) / TILE_SIZE) + 1);

      ctx.save();
      ctx.translate(ox - camX, oy - camY);
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          const t = nb.tiles[r]?.[c] ?? TileType.AIR;
          const idx = r * nb.cols + c;
          const x = c * TILE_SIZE;
          const y = r * TILE_SIZE;
          const rot = ((nb.rotations?.[r]?.[c] ?? 0) & 3) as Rotation;
          if (t === TileType.CRACK && !brokenSet.has(idx)) {
            this.drawCrackedWallTile(ctx, x, y, c, r, nb.tiles, nbTheme, sim.worldTime);
          } else if (t === TileType.ONEWAY) {
            this.drawOneWayTile(ctx, x, y, rot, nbTheme, sim.worldTime);
          } else if (t === TileType.THIN_SOLID) {
            this.drawThinSolidTile(ctx, x, y, c, r, nb.tiles, nb.rotations, rot, nbTheme);
          } else if (t === TileType.BRIDGE_DECK) {
            this.drawBridgeDeckTile(ctx, x, y, c, r, rot, nb.tiles, nbTheme, 0, sim.worldTime);
          } else if (t === TileType.BOUNCE) {
            this.drawBouncePadTile(ctx, x, y, rot, sim.worldTime, 0);
          } else if (t === TileType.CONVEY_L || t === TileType.CONVEY_R) {
            this.drawConveyorTile(ctx, x, y, c, r, nb.tiles, t === TileType.CONVEY_R ? 1 : -1, sim.worldTime);
          } else if (t === TileType.LASER_GATE) {
            this.drawLaserGateTile(ctx, x, y, c, r, nb.tiles, rot, sim.laserActive, nbTheme, sim.worldTime, sim.laserActive ? 1 : 0, waterFrozen);
          } else if (t === TileType.KEY_DOOR) {
            this.drawKeyDoorTile(ctx, x, y, c, r, nb.tiles, rot, undefined, sim.worldTime);
          } else if (t === TileType.E_GATE) {
            this.drawEGateTile(ctx, x, y, c, r, nb.tiles, rot, 0, false, nbTheme, sim.worldTime);
          } else if (t === TileType.BRIDGE) {
            this.drawBridgeBeamTile(ctx, x, y, c, r, nb.tiles, 0.8, nbTheme, sim.worldTime);
          } else if (t === TileType.FALL) {
            this.drawFallTile(ctx, x, y, 1, false, false, sim.worldTime, c);
          } else if (t === TileType.ANTIGRAV) {
            ctx.fillStyle = 'rgba(138, 255, 200, 0.065)';
            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          } else if (t === TileType.WATER) {
            ctx.fillStyle = waterFrozen ? 'rgba(130, 240, 255, 0.85)' : 'rgba(42, 165, 232, 0.42)';
            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          } else if (t === TileType.PLASMA) {
            ctx.fillStyle = 'rgba(255, 62, 127, 0.88)';
            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          } else if (t === TileType.SPIKE) {
            ctx.fillStyle = nbTheme.danger;
            ctx.fillRect(x + 8, y + TILE_SIZE - 16, TILE_SIZE - 16, 16);
          } else if (t === TileType.DREAM) {
            this.drawDreamBlockTile(ctx, x, y, sim.worldTime, false);
          } else if (t === TileType.WIND) {
            this.drawWindTurbineTile(ctx, x, y, rot, sim.worldTime, waterFrozen);
          } else if (t === TileType.BEAT_A || t === TileType.BEAT_B) {
            const isA = t === TileType.BEAT_A;
            const solid = isA ? sim.beatPhaseOn : !sim.beatPhaseOn;
            this.drawBeatBlockTile(ctx, x, y, isA, solid, false, sim.worldTime, sim.beatTimer, sim.beatPeriod);
          } else if (t === TileType.BUMPER) {
            this.drawTurboBumperTile(ctx, x, y, rot, sim.worldTime, 0);
          } else if (t === TileType.GLASS) {
            this.drawCryoGlassTile(ctx, x, y, 'solid', 0, waterFrozen, sim.worldTime);
          } else if (t === TileType.ELECTRO_WALL) {
            this.drawElectroWallTile(ctx, x, y, c, r, nb.tiles, sim.worldTime);
          } else if (t === TileType.TESLA_NODE) {
            this.drawTeslaNodeTile(ctx, x, y, sim.worldTime, false);
          } else if (t === TileType.CRYO_PISTON) {
            this.drawCryoPistonTile(ctx, x, y, rot, waterFrozen ? 1 : 0, 3, sim.worldTime, false);
          } else if (t === TileType.KINETIC_MEM) {
            this.drawKineticMemTile(ctx, x, y, sim.worldTime, null);
          }
        }
      }

      if (nb.entities) {
        for (const ent of nb.entities) {
          if (collectedSet.has(ent.id)) continue;
          const ex = (ent.col + 0.5) * TILE_SIZE;
          const ey = (ent.row + 0.5) * TILE_SIZE;
          if (ent.kind === 'checkpoint') {
            this.drawCheckpointVisual(ctx, ex, (ent.row + 1) * TILE_SIZE, false, sim.worldTime, nbTheme);
          } else if (ent.kind === 'ability_pickup' && ent.abilityKey) {
            this.drawAbilityCapsule(ctx, ex, ey + Math.sin(sim.worldTime * 3.2) * 5, ent.abilityKey, sim.worldTime);
          } else if (ent.kind === 'shard' || ent.kind === 'mega_shard') {
            const sc = ent.kind === 'mega_shard' ? 1.55 : 1;
            ctx.save();
            ctx.translate(ex, ey);
            ctx.scale(sc, sc);
            ctx.fillStyle = ent.kind === 'mega_shard' ? '#fff275' : nbTheme.accent;
            ctx.beginPath();
            ctx.moveTo(0, -13); ctx.lineTo(9, 0); ctx.lineTo(0, 13); ctx.lineTo(-9, 0); ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
        }
      }
      ctx.restore();
    }
  }

  /* =========================================================================
     HIGH-CRAFT PROCEDURAL TILE RENDERERS (Shared by Playtest & Level Editor)
     ========================================================================= */

  /** Minimalist Stylish Grav-Repulsor Bounce Pad (neon blue energy bar + animated shock-ring recoil) */
  private drawBouncePadTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    rot: Rotation,
    time: number,
    animTimer: number
  ): void {
    const tNorm = animTimer > 0 ? clamp(animTimer / 0.36, 0, 1) : 0;
    // Snappy squash then high launch rebound when triggered
    const recoilLift = tNorm > 0.72 ? -3 * Math.sin(((1 - tNorm) / 0.28) * Math.PI) : Math.sin(tNorm * Math.PI) * 10;
    const idleFloat = Math.sin(time * 4.8) * 1.1;
    const barY = 50 - recoilLift + idleFloat;

    c.save();
    c.translate(x + TILE_SIZE * 0.5, y + TILE_SIZE * 0.5);
    c.rotate(rot * Math.PI * 0.5);
    c.translate(-TILE_SIZE * 0.5, -TILE_SIZE * 0.5);

    // 1. Slim Low-Profile Base Housing sitting flush on the floor (44x6px)
    c.fillStyle = '#0d1930';
    c.strokeStyle = '#2d74b8';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(10, TILE_SIZE);
    c.lineTo(14, TILE_SIZE - 6.5);
    c.lineTo(TILE_SIZE - 14, TILE_SIZE - 6.5);
    c.lineTo(TILE_SIZE - 10, TILE_SIZE);
    c.closePath();
    c.fill();
    c.stroke();

    // Twin sleek corner micro-LEDs
    c.fillStyle = tNorm > 0 ? '#ffffff' : '#00d9ff';
    c.fillRect(16, TILE_SIZE - 4, 5, 2);
    c.fillRect(TILE_SIZE - 21, TILE_SIZE - 4, 5, 2);

    // 2. Soft Magnetic Levitation Energy Glow Cushion between base & floating bar
    const gapTop = barY + 4.5;
    const gapBot = TILE_SIZE - 6.5;
    if (gapBot > gapTop) {
      const cushionG = c.createLinearGradient(0, gapTop, 0, gapBot);
      cushionG.addColorStop(0, tNorm > 0 ? 'rgba(180, 246, 255, 0.92)' : 'rgba(0, 212, 255, 0.52)');
      cushionG.addColorStop(1, 'rgba(30, 144, 255, 0.16)');
      c.fillStyle = cushionG;
      c.fillRect(19, gapTop, TILE_SIZE - 38, gapBot - gapTop);
    }

    // Subtle crisp neon-blue outer aura hug around launch bar
    c.save();
    c.strokeStyle = tNorm > 0.2 ? 'rgba(160, 245, 255, 0.75)' : 'rgba(0, 212, 255, 0.45)';
    c.lineWidth = 3.2;
    c.beginPath();
    c.moveTo(14.5, barY + 2.2);
    c.lineTo(TILE_SIZE - 14.5, barY + 2.2);
    c.stroke();
    c.restore();

    // 3. Clean Flat Chamfered Neon-Blue Energy Launch Bar (38x4.5px)
    c.beginPath();
    c.moveTo(14, barY + 4.5);
    c.lineTo(13, barY + 1.5);
    c.lineTo(15.5, barY);
    c.lineTo(TILE_SIZE - 15.5, barY);
    c.lineTo(TILE_SIZE - 13, barY + 1.5);
    c.lineTo(TILE_SIZE - 14, barY + 4.5);
    c.closePath();
    c.fillStyle = tNorm > 0.25 ? '#e6fbff' : '#00d4ff';
    c.fill();
    c.strokeStyle = '#9ef0ff';
    c.lineWidth = 1.1;
    c.stroke();

    // Razor bright highlight strip on top face
    c.fillStyle = '#ffffff';
    c.fillRect(19, barY + 0.6, TILE_SIZE - 38, 1.5);

    // 4. Clean Rising Energy Wave + Active Expanding Launch Shock Ring
    const wavePhase = (time * 1.9) % 1;
    const waveY = barY - 3 - wavePhase * 12;
    const waveW = 14 - wavePhase * 4;
    c.strokeStyle = `rgba(92, 232, 255, ${((1 - wavePhase) * 0.78).toFixed(3)})`;
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(32 - waveW, waveY);
    c.lineTo(32, waveY - 3);
    c.lineTo(32 + waveW, waveY);
    c.stroke();

    if (tNorm > 0) {
      const ringProgress = 1 - tNorm;
      const rx = 14 + ringProgress * 15;
      const ry = 2.5 + ringProgress * 3;
      const ryPos = barY - 4 - ringProgress * 18;
      c.strokeStyle = `rgba(186, 248, 255, ${(tNorm * 0.94).toFixed(3)})`;
      c.lineWidth = 2.2;
      c.beginPath();
      c.ellipse(32, ryPos, rx, ry, 0, 0, Math.PI * 2);
      c.stroke();
    }

    c.restore();
  }

  /** Helper: renders crisp Voronoi faceted basalt shards with animated magma/amber crack veins */
  private drawVoronoiShards(
    c: CanvasRenderingContext2D,
    shards: Array<Array<[number, number]>>,
    fractureColor: string,
    veinCoreColor: string,
    glowAlpha: number,
    shardFillBase = '#1d2337',
    shardFillLight = '#28314d',
    shardFillDark = '#131726',
    jitterOffset?: (i: number) => [number, number]
  ): void {
    for (let i = 0; i < shards.length; i++) {
      const poly = shards[i];
      const [ox, oy] = jitterOffset ? jitterOffset(i) : [0, 0];
      c.save();
      if (ox !== 0 || oy !== 0) c.translate(ox, oy);

      c.beginPath();
      c.moveTo(poly[0][0], poly[0][1]);
      for (let k = 1; k < poly.length; k++) c.lineTo(poly[k][0], poly[k][1]);
      c.closePath();

      c.fillStyle = i % 3 === 0 ? shardFillLight : i % 3 === 1 ? shardFillBase : shardFillDark;
      c.fill();

      // Subtle inner facet rim tint
      c.strokeStyle = 'rgba(130, 148, 196, 0.16)';
      c.lineWidth = 0.8;
      c.stroke();

      // Glowing amber-copper crystalline fracture outline
      c.strokeStyle = fractureColor;
      c.globalAlpha = glowAlpha;
      c.lineWidth = 1.45;
      c.stroke();

      // Razor inner incandescent glint along the crack
      c.strokeStyle = veinCoreColor;
      c.globalAlpha = glowAlpha * 0.45;
      c.lineWidth = 0.7;
      c.stroke();
      c.restore();
    }
  }

  /** Reworked Voronoi Crystalline Fractured Rock Pillar (smaller than full block, autotiled, animated magma veins) */
  private drawCrackedWallTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    col: number,
    row: number,
    tiles: number[][],
    _theme: ZoneTheme,
    time: number
  ): void {
    const h = coordHash(col, row);
    const pulse = 0.72 + 0.28 * Math.sin(time * 4.2 + row * 0.9 + col * 0.7);
    const hasN = row > 0 && tiles[row - 1]?.[col] === TileType.CRACK;
    const hasS = row < tiles.length - 1 && tiles[row + 1]?.[col] === TileType.CRACK;
    const hasW = col > 0 && tiles[row]?.[col - 1] === TileType.CRACK;
    const hasE = col < (tiles[0]?.length ?? 0) - 1 && tiles[row]?.[col + 1] === TileType.CRACK;

    const L = hasW ? 0 : 8;
    const R = hasE ? 64 : 56;
    const T = hasN ? 0 : 6;
    const B = hasS ? 64 : 58;
    const mX = 32 + ((h & 3) - 1.5) * 2;
    const mY = 32 + (((h >> 2) & 3) - 1.5) * 2;

    c.save();
    c.translate(x, y);

    // Build tight interlocking Voronoi polygon mesh inside the autotiled rock bounds
    const shards: Array<Array<[number, number]>> = [
      [[L + (hasW ? 0 : 2), T + (hasN ? 0 : 2)], [30, T], [mX, 20], [L, 26]],
      [[30, T], [R - (hasE ? 0 : 1), T + (hasN ? 0 : 3)], [R, 24], [mX, 20]],
      [[L, 26], [mX, 20], [24, mY + 4], [L + (hasW ? 0 : 1), 43]],
      [[mX, 20], [R, 24], [R - (hasE ? 0 : 2), 41], [40, mY + 2], [24, mY + 4]],
      [[L + (hasW ? 0 : 1), 43], [24, mY + 4], [31, B], [L + (hasW ? 0 : 3), B - (hasS ? 0 : 1)]],
      [[24, mY + 4], [40, mY + 2], [44, B], [31, B]],
      [[40, mY + 2], [R - (hasE ? 0 : 2), 41], [R - (hasE ? 0 : 1), B - (hasS ? 0 : 2)], [44, B]],
    ];

    this.drawVoronoiShards(
      c,
      shards,
      '#e29362',
      '#ffd8b4',
      pulse,
      '#1d2336',
      '#283049',
      '#141826',
      (i) => [Math.sin(time * 3 + i) * 0.15, Math.cos(time * 2.5 + i) * 0.15]
    );

    // Subtle animated ember shimmer sweeping cleanly across fracture nodes
    const flare = Math.max(0, Math.sin(time * 3.1 - (col + row) * 0.8));
    if (flare > 0.25) {
      c.fillStyle = `rgba(255, 212, 160, ${(flare * 0.45).toFixed(3)})`;
      c.beginPath();
      c.arc(mX, 20, 2.2, 0, Math.PI * 2);
      c.arc(24, mY + 4, 2.0, 0, Math.PI * 2);
      c.fill();
    }

    c.restore();
  }

  /** 4-Way Directional One-Way Barrier (rot 0=Up, 1=Right, 2=Down, 3=Left) */
  private drawOneWayTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    rot: Rotation,
    theme: ZoneTheme,
    time: number
  ): void {
    c.save();
    c.translate(x + TILE_SIZE * 0.5, y + TILE_SIZE * 0.5);
    c.rotate(rot * Math.PI * 0.5);
    c.translate(-TILE_SIZE * 0.5, -TILE_SIZE * 0.5);

    // 1. Animated translucent pass-through chevron wave pointing in the allowed direction (local UP)
    const drift = (time * 22) % 14;
    c.strokeStyle = 'rgba(87, 210, 255, 0.34)';
    c.lineWidth = 2;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (let i = 0; i < 3; i++) {
      const cx = 14 + i * 18;
      const cy = 28 - drift * 0.65;
      const a = 0.2 + 0.45 * (1 - drift / 14);
      c.strokeStyle = `rgba(87, 210, 255, ${a.toFixed(3)})`;
      c.beginPath();
      c.moveTo(cx - 5, cy + 4);
      c.lineTo(cx, cy - 2);
      c.lineTo(cx + 5, cy + 4);
      c.stroke();
    }

    // 2. Slim titanium-carbon directional barrier deck aligned strictly to blocking edge (y=0)
    c.fillStyle = '#0e162e';
    c.fillRect(0, 3, TILE_SIZE, 11);

    // Diagonal truss ribbing inside the barrier deck
    c.strokeStyle = 'rgba(126, 152, 224, 0.38)';
    c.lineWidth = 1.4;
    for (let gx = 6; gx < TILE_SIZE - 4; gx += 11) {
      c.beginPath();
      c.moveTo(gx, 4);
      c.lineTo(gx + 6, 13);
      c.stroke();
    }

    // Solid metallic blocking rim & bright cyan hard-light lip
    c.fillStyle = theme.wallEdge;
    c.fillRect(0, 0, TILE_SIZE, 4.5);
    c.fillStyle = '#57d2ff';
    c.fillRect(2, 0, TILE_SIZE - 4, 2.2);
    c.fillStyle = '#d8f6ff';
    c.fillRect(10, 0.4, TILE_SIZE - 20, 1);

    // Side anchor emitter caps
    c.fillStyle = '#243159';
    c.fillRect(0, 0, 7, 15);
    c.fillRect(TILE_SIZE - 7, 0, 7, 15);
    c.fillStyle = '#57d2ff';
    c.fillRect(2, 6, 3, 5);
    c.fillRect(TILE_SIZE - 5, 6, 3, 5);

    c.restore();
  }

  /** 4-Edge Orientable 18px Armored Thin Solid Beam (rot 0=Top, 1=Right, 2=Bottom, 3=Left) */
  private drawThinSolidTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    col: number,
    row: number,
    tiles: number[][],
    rotations: number[][] | undefined,
    rot: Rotation,
    theme: ZoneTheme,
    alpha = 1
  ): void {
    const rNorm = (rot & 3) as Rotation;
    const isSameThin = (cc: number, rr: number): boolean => {
      if (rr < 0 || rr >= tiles.length || cc < 0 || cc >= (tiles[0]?.length ?? 0)) return false;
      if (tiles[rr][cc] !== TileType.THIN_SOLID) return false;
      const nr = ((rotations?.[rr]?.[cc] ?? 0) & 3) as Rotation;
      return nr === rNorm;
    };
    const prevLink = rNorm % 2 === 0 ? isSameThin(col - 1, row) : isSameThin(col, row - 1);
    const nextLink = rNorm % 2 === 0 ? isSameThin(col + 1, row) : isSameThin(col, row + 1);
    const padL = prevLink ? 0 : 2;
    const padR = nextLink ? 0 : 2;
    const spanW = TILE_SIZE - padL - padR;

    c.save();
    if (alpha < 1) c.globalAlpha *= alpha;
    c.translate(x + TILE_SIZE * 0.5, y + TILE_SIZE * 0.5);
    c.rotate(rNorm * Math.PI * 0.5);
    c.translate(-TILE_SIZE * 0.5, -TILE_SIZE * 0.5);

    // 1. Sleek 18px Armored Structural Beam Slab along local top (y = 0..18)
    const bg = c.createLinearGradient(0, 0, 0, 18);
    bg.addColorStop(0, '#364675');
    bg.addColorStop(0.32, theme.wall);
    bg.addColorStop(1, '#10162c');
    c.fillStyle = bg;
    c.beginPath();
    c.roundRect(padL, 0, spanW, 18, [prevLink ? 0 : 3, nextLink ? 0 : 3, nextLink ? 0 : 3, prevLink ? 0 : 3]);
    c.fill();

    // Recessed inner girder panel & subtle diagonal ribbing
    c.fillStyle = theme.wallCore;
    c.fillRect(padL + (prevLink ? 0 : 4), 4, spanW - (prevLink ? 0 : 4) - (nextLink ? 0 : 4), 10);
    c.strokeStyle = 'rgba(121, 140, 224, 0.28)';
    c.lineWidth = 1.2;
    for (let gx = 10; gx < TILE_SIZE - 8; gx += 14) {
      c.beginPath();
      c.moveTo(gx, 4.5);
      c.lineTo(gx + 5, 13.5);
      c.stroke();
    }

    // Crisp outer armor borders & alloy highlight lip
    c.fillStyle = theme.wallEdge;
    c.fillRect(padL, 0, spanW, 3);
    c.fillStyle = '#798ce0';
    c.fillRect(padL + (prevLink ? 0 : 2), 1, spanW - (prevLink ? 0 : 2) - (nextLink ? 0 : 2), 1.4);
    c.fillStyle = 'rgba(20, 28, 52, 0.9)';
    c.fillRect(padL, 15.5, spanW, 2.5);
    c.fillStyle = 'rgba(121, 140, 224, 0.5)';
    c.fillRect(padL, 15.5, spanW, 1);

    // Corner clamp brackets & titanium rivets on open ends
    if (!prevLink) {
      c.fillStyle = '#26345c';
      c.fillRect(padL, 1, 6, 16);
      c.fillStyle = '#c5d6ff';
      c.fillRect(padL + 2, 7.5, 2.2, 3);
    }
    if (!nextLink) {
      c.fillStyle = '#26345c';
      c.fillRect(TILE_SIZE - padR - 6, 1, 6, 16);
      c.fillStyle = '#c5d6ff';
      c.fillRect(TILE_SIZE - padR - 4.2, 7.5, 2.2, 3);
    }

    c.restore();
  }

  /** Industrial Sci-Fi Suspension Bridge Deck (auto-connecting catwalk with live physics sag) */
  private drawBridgeDeckTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    col: number,
    row: number,
    rot: Rotation,
    tiles: number[][],
    theme: ZoneTheme,
    sag: number,
    time: number
  ): void {
    const inverted = rot === 2;
    const leftSame = col > 0 && tiles[row]?.[col - 1] === TileType.BRIDGE_DECK;
    const rightSame = col < (tiles[0]?.length ?? 0) - 1 && tiles[row]?.[col + 1] === TileType.BRIDGE_DECK;

    c.save();
    if (inverted) {
      c.translate(x, y + TILE_SIZE);
      c.scale(1, -1);
    } else {
      c.translate(x, y);
    }

    const deckY = Math.min(5, sag);

    // 1. Subtle suspension cables draping underneath / alongside the catwalk
    c.strokeStyle = 'rgba(116, 152, 224, 0.55)';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(0, 13 + deckY * 0.5);
    c.quadraticCurveTo(TILE_SIZE * 0.5, 22 + deckY * 1.15, TILE_SIZE, 13 + deckY * 0.5);
    c.stroke();

    // Vertical suspension hanger rods
    c.strokeStyle = 'rgba(138, 255, 200, 0.32)';
    c.lineWidth = 1.2;
    for (const hx of [16, 32, 48]) {
      c.beginPath();
      c.moveTo(hx, 11 + deckY);
      c.lineTo(hx, 17 + deckY * 0.9);
      c.stroke();
    }

    // 2. Segmented titanium deck planks (3 interlocked slats per tile)
    const plankW = (TILE_SIZE - 6) / 3;
    for (let i = 0; i < 3; i++) {
      const px = 1 + i * (plankW + 2);
      const localSag = i === 1 ? deckY : deckY * 0.65;
      const pg = c.createLinearGradient(px, localSag, px, 13 + localSag);
      pg.addColorStop(0, '#3a4c7a');
      pg.addColorStop(0.5, '#1d2745');
      pg.addColorStop(1, '#101629');
      c.fillStyle = pg;
      c.fillRect(px, localSag, plankW, 12);

      // Luminous cyan-mint catwalk edge strip
      c.fillStyle = '#38f9d7';
      c.fillRect(px + 1, localSag, plankW - 2, 2.2);
      c.fillStyle = 'rgba(220, 255, 246, 0.8)';
      c.fillRect(px + 4, localSag + 0.4, plankW - 8, 1);

      // Bolt heads
      c.fillStyle = theme.wallLip;
      c.fillRect(px + 3, 6 + localSag, 2, 2);
      c.fillRect(px + plankW - 5, 6 + localSag, 2, 2);
    }

    // 3. Heavy anchor pylons on unlinked outer bridge ends
    const ledPulse = 0.55 + 0.45 * Math.sin(time * 4.2 + col);
    if (!leftSame) {
      c.fillStyle = '#28365e';
      c.fillRect(0, -4, 7, 22);
      c.fillStyle = `rgba(56, 249, 215, ${ledPulse.toFixed(3)})`;
      c.fillRect(2, -2, 3, 4);
    }
    if (!rightSame) {
      c.fillStyle = '#28365e';
      c.fillRect(TILE_SIZE - 7, -4, 7, 22);
      c.fillStyle = `rgba(56, 249, 215, ${ledPulse.toFixed(3)})`;
      c.fillRect(TILE_SIZE - 5, -2, 3, 4);
    }

    c.restore();
  }

  /** Linked Quantum Warp Portal (Portal A = Cyan, Portal B = Magenta, supports 4-way exit rotation) */
  private drawPortalTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    isCyan: boolean,
    rot: Rotation,
    time: number,
    flashTimer: number
  ): void {
    const primary = isCyan ? '#38f9d7' : '#e040fb';
    const secondary = isCyan ? '#57d2ff' : '#ff4ecd';
    const deep = isCyan ? '#052a30' : '#2a0630';
    const flash = flashTimer > 0 ? Math.min(1, flashTimer / 0.44) : 0;

    c.save();
    c.translate(x + TILE_SIZE * 0.5, y + TILE_SIZE * 0.5);

    // 1. Directional anchor housing & exit arrow (rotated to match exit normal)
    c.save();
    c.rotate(rot * Math.PI * 0.5);
    // Emitter base clamp on the opposite side of exit normal
    c.fillStyle = '#141c33';
    c.strokeStyle = '#3c4e82';
    c.lineWidth = 1.6;
    c.beginPath();
    c.roundRect(-22, 18, 44, 10, 3);
    c.fill();
    c.stroke();
    c.fillStyle = primary;
    c.fillRect(-12, 21, 24, 3);

    // Directional exit indicator chevron (shows exact launch direction when rotated!)
    const exitPulse = 0.55 + 0.45 * Math.sin(time * 6.5);
    c.strokeStyle = primary;
    c.globalAlpha = 0.45 + 0.45 * exitPulse;
    c.lineWidth = 2;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(-6, -24);
    c.lineTo(0, -30);
    c.lineTo(6, -24);
    c.stroke();
    c.restore();

    // 2. Swirling Quantum Event Horizon Vortex
    const outerR = 23 + flash * 4;
    const vg = c.createRadialGradient(0, 0, 2, 0, 0, outerR);
    vg.addColorStop(0, flash > 0.2 ? '#ffffff' : '#e8ffff');
    vg.addColorStop(0.28, primary);
    vg.addColorStop(0.68, deep);
    vg.addColorStop(1, 'rgba(6, 10, 24, 0)');
    c.fillStyle = vg;
    c.beginPath();
    c.arc(0, 0, outerR, 0, Math.PI * 2);
    c.fill();

    // Counter-rotating segmented containment rings
    c.save();
    c.rotate(time * (isCyan ? 2.4 : -2.4));
    c.strokeStyle = primary;
    c.lineWidth = 2.6;
    for (let i = 0; i < 3; i++) {
      const a0 = (i * Math.PI * 2) / 3;
      c.beginPath();
      c.arc(0, 0, 20, a0, a0 + 1.35);
      c.stroke();
    }
    c.restore();

    c.save();
    c.rotate(-time * (isCyan ? 3.8 : -3.8));
    c.strokeStyle = secondary;
    c.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const a0 = (i * Math.PI) / 2;
      c.beginPath();
      c.arc(0, 0, 13.5, a0, a0 + 0.9);
      c.stroke();
    }
    c.restore();

    // Inner bright singularity rim + channel tag dot
    c.fillStyle = '#070c1a';
    c.beginPath();
    c.arc(0, 0, 6.5, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 1.4;
    c.stroke();

    // Orbiting motes
    for (let i = 0; i < 3; i++) {
      const a = time * 4.2 + i * 2.1;
      const mx = Math.cos(a) * 16.5;
      const my = Math.sin(a) * 16.5;
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(mx, my, 1.7, 0, Math.PI * 2);
      c.fill();
    }

    c.restore();
  }

  /** ON/OFF Switch Trigger Block (toggles Switch Blocks A <-> B on contact) */
  private drawSwitchTriggerTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    isOn: boolean,
    time: number,
    flashTimer: number
  ): void {
    const col = isOn ? '#38f9d7' : '#e040fb';
    const dim = isOn ? '#0d2e33' : '#2e0d36';
    const flash = flashTimer > 0 ? Math.min(1, flashTimer / 0.42) : 0;
    const pulse = 0.72 + 0.28 * Math.sin(time * 5.0);

    c.save();
    c.translate(x, y);

    // Armored dark breaker chassis
    const bg = c.createLinearGradient(0, 0, TILE_SIZE, TILE_SIZE);
    bg.addColorStop(0, '#263357');
    bg.addColorStop(0.5, '#151d36');
    bg.addColorStop(1, '#0c1122');
    c.fillStyle = bg;
    c.beginPath();
    c.roundRect(2, 2, TILE_SIZE - 4, TILE_SIZE - 4, 6);
    c.fill();

    // Luminous bumper rails on all 4 sides (invites player to bump/hit from any side!)
    c.strokeStyle = flash > 0.15 ? '#ffffff' : col;
    c.lineWidth = 2.6;
    c.stroke();

    // Corner armored rivets
    c.fillStyle = '#8fa4d9';
    for (const [rx, ry] of [[9, 9], [55, 9], [9, 55], [55, 55]]) {
      c.beginPath();
      c.arc(rx, ry, 2.2, 0, Math.PI * 2);
      c.fill();
    }

    // Recessed screen bezel
    c.fillStyle = dim;
    c.beginPath();
    c.roundRect(10, 12, TILE_SIZE - 20, TILE_SIZE - 24, 4);
    c.fill();
    c.strokeStyle = `rgba(255,255,255,${(0.2 + flash * 0.5).toFixed(2)})`;
    c.lineWidth = 1;
    c.stroke();

    // Crisp ON / OFF status readout
    c.fillStyle = flash > 0.25 ? '#ffffff' : col;
    c.globalAlpha = Math.min(1, pulse + flash * 0.5);
    c.font = '800 14px ui-monospace, SFMono-Regular, Menlo, monospace';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(isOn ? 'ON' : 'OFF', TILE_SIZE * 0.5, TILE_SIZE * 0.5 - 3);

    // Dual indicator pill bar beneath text
    c.globalAlpha = 1;
    c.fillStyle = isOn ? '#38f9d7' : 'rgba(56, 249, 215, 0.22)';
    c.fillRect(16, 42, 14, 4);
    c.fillStyle = !isOn ? '#e040fb' : 'rgba(224, 64, 251, 0.22)';
    c.fillRect(34, 42, 14, 4);

    c.restore();
  }

  /** Switch Block A (Cyan, solid when ON) & Switch Block B (Magenta, solid when OFF) */
  private drawSwitchBlockTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    isA: boolean,
    solid: boolean,
    ghostOverlap: boolean,
    time: number,
    flashTimer = 0,
    morphProg = 1
  ): void {
    const col = isA ? '#38f9d7' : '#e040fb';
    const fillTop = isA ? '#14444f' : '#421450';
    const fillBot = isA ? '#091f28' : '#1f0928';
    const glyph = isA ? 'A' : 'B';
    const flash = flashTimer > 0 ? clamp(flashTimer / 0.42, 0, 1) : 0;
    const scalePulse = flash > 0 ? 1 + Math.sin(flash * Math.PI) * (solid ? 0.065 : -0.04) : 1;

    c.save();
    c.translate(x + TILE_SIZE * 0.5, y + TILE_SIZE * 0.5);
    if (scalePulse !== 1) c.scale(scalePulse, scalePulse);
    c.translate(-TILE_SIZE * 0.5, -TILE_SIZE * 0.5);

    if (solid && !ghostOverlap) {
      // Solid materialized hard-light alloy block
      const bg = c.createLinearGradient(0, 0, TILE_SIZE, TILE_SIZE);
      bg.addColorStop(0, fillTop);
      bg.addColorStop(1, fillBot);
      c.fillStyle = bg;
      c.fillRect(2, 2, TILE_SIZE - 4, TILE_SIZE - 4);

      // Diagonal recessed armor cross-bracing
      c.strokeStyle = isA ? 'rgba(56, 249, 215, 0.22)' : 'rgba(224, 64, 251, 0.22)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(8, 8);
      c.lineTo(TILE_SIZE - 8, TILE_SIZE - 8);
      c.moveTo(TILE_SIZE - 8, 8);
      c.lineTo(8, TILE_SIZE - 8);
      c.stroke();

      // Inner structural square frame
      c.strokeStyle = col;
      c.lineWidth = 2.4;
      c.strokeRect(2.5, 2.5, TILE_SIZE - 5, TILE_SIZE - 5);

      // Bright top specular lip
      c.fillStyle = '#ffffff';
      c.globalAlpha = 0.65;
      c.fillRect(5, 3, TILE_SIZE - 10, 1.8);
      c.globalAlpha = 1;

      // Central geometric diamond badge with A / B channel marker
      c.fillStyle = '#090e1c';
      c.beginPath();
      c.moveTo(32, 16);
      c.lineTo(48, 32);
      c.lineTo(32, 48);
      c.lineTo(16, 32);
      c.closePath();
      c.fill();
      c.strokeStyle = col;
      c.lineWidth = 1.6;
      c.stroke();

      c.fillStyle = '#ffffff';
      c.font = '800 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(glyph, 32, 32.5);
    } else {
      // Intangible holographic ghost blueprint (or anti-crush ghosted until player steps clear)
      const shimmer = 0.35 + 0.15 * Math.sin(time * 4.5);
      c.fillStyle = isA ? 'rgba(56, 249, 215, 0.08)' : 'rgba(224, 64, 251, 0.08)';
      c.fillRect(4, 4, TILE_SIZE - 8, TILE_SIZE - 8);

      // Dashed holographic perimeter
      c.strokeStyle = col;
      c.globalAlpha = ghostOverlap ? 0.72 : shimmer;
      c.lineWidth = 1.8;
      c.setLineDash([7, 5]);
      c.strokeRect(4, 4, TILE_SIZE - 8, TILE_SIZE - 8);
      c.setLineDash([]);

      // Crisp corner brackets
      c.globalAlpha = ghostOverlap ? 0.9 : 0.62;
      c.lineWidth = 2.2;
      const b = 10;
      c.beginPath();
      c.moveTo(4, 4 + b); c.lineTo(4, 4); c.lineTo(4 + b, 4);
      c.moveTo(TILE_SIZE - 4 - b, 4); c.lineTo(TILE_SIZE - 4, 4); c.lineTo(TILE_SIZE - 4, 4 + b);
      c.moveTo(4, TILE_SIZE - 4 - b); c.lineTo(4, TILE_SIZE - 4); c.lineTo(4 + b, TILE_SIZE - 4);
      c.moveTo(TILE_SIZE - 4 - b, TILE_SIZE - 4); c.lineTo(TILE_SIZE - 4, TILE_SIZE - 4); c.lineTo(TILE_SIZE - 4, TILE_SIZE - 4 - b);
      c.stroke();

      // Subtle center channel letter
      c.globalAlpha = 0.45;
      c.fillStyle = col;
      c.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(glyph, 32, 32.5);
    }

    // Crisp horizontal scanline morph sweep during A <-> B transition
    if (morphProg < 0.99) {
      const scanY = 4 + clamp(morphProg, 0, 1) * (TILE_SIZE - 8);
      c.globalAlpha = (1 - morphProg) * 0.9;
      c.fillStyle = '#ffffff';
      c.fillRect(3, scanY - 2, TILE_SIZE - 6, 4);
      c.fillStyle = col;
      c.fillRect(2, scanY - 5, TILE_SIZE - 4, 10);
    }

    c.restore();
  }

  private drawDreamBlockTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    time: number,
    isInside: boolean
  ): void {
    c.save();
    c.translate(x, y);
    // Deep cosmic indigo-void fill
    c.fillStyle = isInside ? '#121038' : '#09071a';
    c.fillRect(1, 1, TILE_SIZE - 2, TILE_SIZE - 2);

    // Subtle cosmic nebula wash
    const g = c.createLinearGradient(0, 0, TILE_SIZE, TILE_SIZE);
    g.addColorStop(0, isInside ? 'rgba(56, 249, 215, 0.24)' : 'rgba(139, 92, 246, 0.16)');
    g.addColorStop(1, 'rgba(232, 121, 249, 0.14)');
    c.fillStyle = g;
    c.fillRect(2, 2, TILE_SIZE - 4, TILE_SIZE - 4);

    // Deterministic twinkling starfield seeded by tile coords
    const seedBase = ((x * 73856093) ^ (y * 19349663)) >>> 0;
    const starCols = ['#38f9d7', '#e879f9', '#fef08a', '#93c5fd', '#ffffff'];
    for (let i = 0; i < 8; i++) {
      const h = (seedBase + i * 2654435761) >>> 0;
      const sx = 7 + (h % (TILE_SIZE - 14));
      const sy = 7 + ((h >>> 8) % (TILE_SIZE - 14));
      const tw = 0.45 + 0.55 * Math.sin(time * (3.2 + (i % 3) * 1.4) + i * 1.7);
      const sz = i % 3 === 0 ? 2.4 : 1.5;
      c.fillStyle = starCols[i % starCols.length];
      c.globalAlpha = tw * (isInside ? 1 : 0.85);
      c.fillRect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
    }

    // Crisp luminous phase border
    c.globalAlpha = 1;
    c.strokeStyle = isInside ? '#38f9d7' : '#c084fc';
    c.lineWidth = isInside ? 2.6 : 2;
    c.strokeRect(2, 2, TILE_SIZE - 4, TILE_SIZE - 4);

    // Inner cyan corner accents
    c.strokeStyle = '#38f9d7';
    c.globalAlpha = 0.72;
    c.lineWidth = 1.6;
    const cl = 8;
    c.beginPath();
    c.moveTo(4, 4 + cl); c.lineTo(4, 4); c.lineTo(4 + cl, 4);
    c.moveTo(TILE_SIZE - 4 - cl, 4); c.lineTo(TILE_SIZE - 4, 4); c.lineTo(TILE_SIZE - 4, 4 + cl);
    c.moveTo(4, TILE_SIZE - 4 - cl); c.lineTo(4, TILE_SIZE - 4); c.lineTo(4 + cl, TILE_SIZE - 4);
    c.moveTo(TILE_SIZE - 4 - cl, TILE_SIZE - 4); c.lineTo(TILE_SIZE - 4, TILE_SIZE - 4); c.lineTo(TILE_SIZE - 4, TILE_SIZE - 4 - cl);
    c.stroke();
    c.restore();
  }

  private drawWindTurbineTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    rot: Rotation,
    time: number,
    frozen: boolean
  ): void {
    const cx = x + TILE_SIZE * 0.5;
    const cy = y + TILE_SIZE * 0.5;
    const dirX = rot === 1 ? 1 : rot === 3 ? -1 : 0;
    const dirY = rot === 0 ? -1 : rot === 2 ? 1 : 0;

    // 1. Directional airflow stream extending 4.5 tiles out when active (not frozen)
    if (!frozen) {
      c.save();
      const streamLen = TILE_SIZE * 4.5;
      const perpX = -dirY;
      const perpY = dirX;
      // Soft translucent wind tunnel haze
      const gx1 = cx + dirX * (TILE_SIZE * 0.45);
      const gy1 = cy + dirY * (TILE_SIZE * 0.45);
      const gx2 = cx + dirX * (TILE_SIZE * 0.5 + streamLen);
      const gy2 = cy + dirY * (TILE_SIZE * 0.5 + streamLen);
      const wg = c.createLinearGradient(gx1, gy1, gx2, gy2);
      wg.addColorStop(0, 'rgba(125, 249, 255, 0.22)');
      wg.addColorStop(0.65, 'rgba(125, 249, 255, 0.08)');
      wg.addColorStop(1, 'rgba(125, 249, 255, 0)');
      c.fillStyle = wg;
      c.beginPath();
      c.moveTo(gx1 - perpX * 26, gy1 - perpY * 26);
      c.lineTo(gx1 + perpX * 26, gy1 + perpY * 26);
      c.lineTo(gx2 + perpX * 30, gy2 + perpY * 30);
      c.lineTo(gx2 - perpX * 30, gy2 - perpY * 30);
      c.closePath();
      c.fill();

      // Animated wind streak filaments
      c.strokeStyle = '#9ff7ff';
      c.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const lane = ((i % 3) - 1) * 16 + Math.sin(time * 3 + i) * 3;
        const prog = ((time * 1.9 + i * 0.17) % 1);
        const startDist = TILE_SIZE * 0.45 + prog * (streamLen - 34);
        const segLen = 24 + (i % 2) * 14;
        const alpha = Math.sin(prog * Math.PI) * 0.62;
        c.globalAlpha = alpha;
        c.lineWidth = i % 2 === 0 ? 2 : 1.4;
        c.beginPath();
        c.moveTo(cx + dirX * startDist + perpX * lane, cy + dirY * startDist + perpY * lane);
        c.lineTo(
          cx + dirX * (startDist + segLen) + perpX * lane,
          cy + dirY * (startDist + segLen) + perpY * lane
        );
        c.stroke();
      }
      c.restore();
    }

    // 2. Turbine Housing & Rotor Blades
    c.save();
    c.translate(cx, cy);
    c.rotate(rot * Math.PI * 0.5);

    c.fillStyle = frozen ? '#142d47' : '#131b36';
    c.strokeStyle = frozen ? '#7ff0ff' : '#57d2ff';
    c.lineWidth = 2.2;
    c.beginPath();
    c.roundRect(-28, -28, 56, 56, 8);
    c.fill();
    c.stroke();

    // Exhaust grille lip on top edge (rot=0 blows UP)
    c.fillStyle = frozen ? '#9ff7ff' : '#38f9d7';
    c.fillRect(-20, -29, 40, 4);

    // Spinning rotor blades
    c.save();
    const spin = frozen ? 0.4 : time * 11;
    c.rotate(spin);
    for (let b = 0; b < 4; b++) {
      c.rotate(Math.PI * 0.5);
      c.fillStyle = frozen ? '#b6f6ff' : '#74e8ff';
      c.beginPath();
      c.moveTo(0, -3);
      c.lineTo(18, -7);
      c.lineTo(20, 2);
      c.lineTo(0, 3);
      c.closePath();
      c.fill();
    }
    c.restore();

    // Central turbine hub
    c.fillStyle = '#0a1024';
    c.strokeStyle = frozen ? '#e0faff' : '#38f9d7';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, 7, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    // Direction chevron hint on grille
    c.fillStyle = frozen ? '#c8f8ff' : '#ffffff';
    c.beginPath();
    c.moveTo(0, -24);
    c.lineTo(6, -16);
    c.lineTo(-6, -16);
    c.closePath();
    c.fill();

    // Cryo Frost crystal overlay when frozen
    if (frozen) {
      c.strokeStyle = '#d9fcff';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(-22, -16); c.lineTo(20, 18);
      c.moveTo(22, -14); c.lineTo(-18, 20);
      c.stroke();
    }
    c.restore();
  }

  private drawBeatBlockTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    isA: boolean,
    solid: boolean,
    ghostOverlap: boolean,
    time: number,
    beatTimer: number,
    beatPeriod: number
  ): void {
    const col = isA ? '#38f9d7' : '#ffb703';
    const darkBg = isA ? '#0c2633' : '#2e1d08';
    const num = isA ? '1' : '2';
    const timeToFlip = Math.max(0, beatPeriod - beatTimer);
    const telegraph = timeToFlip < 0.36 ? 1 - timeToFlip / 0.36 : 0;

    c.save();
    c.translate(x, y);
    if (solid && !ghostOverlap) {
      c.fillStyle = darkBg;
      c.beginPath();
      c.roundRect(2, 2, TILE_SIZE - 4, TILE_SIZE - 4, 7);
      c.fill();

      c.strokeStyle = telegraph > 0 && Math.floor(time * 22) % 2 === 0 ? '#ffffff' : col;
      c.lineWidth = 2.6 + telegraph * 1.4;
      c.beginPath();
      c.roundRect(3, 3, TILE_SIZE - 6, TILE_SIZE - 6, 6);
      c.stroke();

      // Top highlight bar
      c.fillStyle = col;
      c.globalAlpha = 0.25 + telegraph * 0.35;
      c.fillRect(6, 6, TILE_SIZE - 12, 10);
      c.globalAlpha = 1;

      // Center beat indicator circle + number
      c.fillStyle = '#090e1c';
      c.beginPath();
      c.arc(32, 33, 13, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = col;
      c.lineWidth = 1.8;
      c.stroke();

      c.fillStyle = '#ffffff';
      c.font = '800 14px ui-monospace, SFMono-Regular, Menlo, monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(num, 32, 33.5);
    } else {
      c.fillStyle = isA ? 'rgba(56, 249, 215, 0.06)' : 'rgba(255, 183, 3, 0.06)';
      c.fillRect(4, 4, TILE_SIZE - 8, TILE_SIZE - 8);
      c.strokeStyle = col;
      c.globalAlpha = ghostOverlap ? 0.78 : 0.34 + telegraph * 0.5;
      c.lineWidth = 1.8 + telegraph * 1.2;
      c.setLineDash([6, 5]);
      c.strokeRect(4, 4, TILE_SIZE - 8, TILE_SIZE - 8);
      c.setLineDash([]);
      c.globalAlpha = 0.48 + telegraph * 0.4;
      c.fillStyle = col;
      c.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(num, 32, 33);
    }
    c.restore();
  }

  private drawTurboBumperTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    rot: Rotation,
    time: number,
    flashAmt: number
  ): void {
    const cx = x + TILE_SIZE * 0.5;
    const cy = y + TILE_SIZE * 0.5;
    // rot: 0 = ↗ (-45°), 1 = ↘ (+45°), 2 = ↙ (+135°), 3 = ↖ (-135°)
    const diagAngles = [-Math.PI * 0.25, Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.75];
    const ang = diagAngles[rot & 3];
    const pulse = 1 + Math.sin(time * 8) * 0.04 + flashAmt * 0.18;

    c.save();
    c.translate(cx, cy);
    c.scale(pulse, pulse);

    // Trigger flash shockwave ring
    if (flashAmt > 0.02) {
      c.strokeStyle = '#ffd166';
      c.globalAlpha = flashAmt * 0.85;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(0, 0, 26 + (1 - flashAmt) * 20, 0, Math.PI * 2);
      c.stroke();
      c.globalAlpha = 1;
    }

    // Octagonal armored casing
    c.fillStyle = flashAmt > 0.2 ? '#432508' : '#181429';
    c.strokeStyle = flashAmt > 0.2 ? '#ffffff' : '#ffb703';
    c.lineWidth = 2.4;
    const r = 24;
    const cut = 9;
    c.beginPath();
    c.moveTo(-r + cut, -r); c.lineTo(r - cut, -r); c.lineTo(r, -r + cut); c.lineTo(r, r - cut);
    c.lineTo(r - cut, r); c.lineTo(-r + cut, r); c.lineTo(-r, r - cut); c.lineTo(-r, -r + cut);
    c.closePath();
    c.fill();
    c.stroke();

    // Animated diagonal double chevrons pointing in launch direction
    c.rotate(ang);
    const shift = ((time * 28) % 10) - 5;
    for (let k = -1; k <= 0; k++) {
      const ox = k * 10 + shift * 0.55;
      c.strokeStyle = k === 0 ? '#ffffff' : '#ffb703';
      c.lineWidth = 3.2;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(ox - 5, -9);
      c.lineTo(ox + 6, 0);
      c.lineTo(ox - 5, 9);
      c.stroke();
    }
    c.restore();
  }

  private drawCryoGlassTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    state: 'solid' | 'cracking' | 'shattered',
    crackProg: number,
    frozen: boolean,
    time: number
  ): void {
    c.save();
    const jitterX = state === 'cracking' ? Math.sin(time * 95) * 2.2 : 0;
    const jitterY = state === 'cracking' ? Math.cos(time * 88) * 1.4 : 0;
    c.translate(x + jitterX, y + jitterY);

    if (state === 'shattered') {
      c.strokeStyle = 'rgba(147, 234, 255, 0.34)';
      c.lineWidth = 1.4;
      c.setLineDash([4, 5]);
      c.strokeRect(4, 4, TILE_SIZE - 8, TILE_SIZE - 8);
      c.setLineDash([]);
      c.restore();
      return;
    }

    // Translucent crystal ice-glass fill
    const g = c.createLinearGradient(0, 0, TILE_SIZE, TILE_SIZE);
    g.addColorStop(0, frozen ? 'rgba(180, 248, 255, 0.78)' : 'rgba(128, 232, 255, 0.36)');
    g.addColorStop(0.5, frozen ? 'rgba(92, 225, 255, 0.62)' : 'rgba(186, 242, 255, 0.24)');
    g.addColorStop(1, frozen ? 'rgba(56, 189, 248, 0.72)' : 'rgba(56, 189, 248, 0.42)');
    c.fillStyle = g;
    c.beginPath();
    c.roundRect(2, 2, TILE_SIZE - 4, TILE_SIZE - 4, 4);
    c.fill();

    // Diagonal specular glass sheen
    c.fillStyle = 'rgba(255, 255, 255, 0.34)';
    c.beginPath();
    c.moveTo(8, 3); c.lineTo(24, 3); c.lineTo(3, 24); c.lineTo(3, 8);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(36, 3); c.lineTo(44, 3); c.lineTo(3, 44); c.lineTo(3, 36);
    c.closePath();
    c.fill();

    // Border (thick frosted shield if Cryo Freeze active!)
    c.strokeStyle = state === 'cracking' ? '#ffd166' : frozen ? '#ffffff' : '#9beeff';
    c.lineWidth = frozen ? 2.8 : 2;
    c.strokeRect(2.5, 2.5, TILE_SIZE - 5, TILE_SIZE - 5);

    // Spiderweb fracture lines while cracking
    if (state === 'cracking') {
      c.strokeStyle = '#ffffff';
      c.lineWidth = 1.8;
      c.beginPath();
      c.moveTo(32, 32); c.lineTo(8, 12);
      c.moveTo(32, 32); c.lineTo(56, 16);
      c.moveTo(32, 32); c.lineTo(52, 54);
      c.moveTo(32, 32); c.lineTo(14, 52);
      if (crackProg > 0.4) {
        c.moveTo(20, 22); c.lineTo(42, 20);
        c.moveTo(42, 42); c.lineTo(22, 46);
      }
      c.stroke();
    }
    c.restore();
  }

  private drawElectroWallTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    col: number,
    r: number,
    tiles: TileType[][],
    time: number
  ): void {
    c.save();
    c.translate(x, y);
    // Dark insulated armored chassis
    c.fillStyle = '#181024';
    c.fillRect(0, 0, TILE_SIZE, TILE_SIZE);

    // Hazard diagonal stripes inside
    c.fillStyle = 'rgba(255, 62, 127, 0.14)';
    for (let i = -1; i < 4; i++) {
      c.beginPath();
      c.moveTo(i * 22, TILE_SIZE);
      c.lineTo(i * 22 + 10, TILE_SIZE);
      c.lineTo(i * 22 + 28, 0);
      c.lineTo(i * 22 + 18, 0);
      c.closePath();
      c.fill();
    }

    // Inner bolt / insulator core
    c.strokeStyle = '#3b1e48';
    c.lineWidth = 1.5;
    c.strokeRect(6, 6, TILE_SIZE - 12, TILE_SIZE - 12);

    // Crackling rose-amber voltage rails along every exposed side
    const isSame = (dc: number, dr: number) => tiles[r + dr]?.[col + dc] === TileType.ELECTRO_WALL;
    const drawEdgeArc = (x1: number, y1: number, x2: number, y2: number, seed: number) => {
      c.strokeStyle = '#ff3e7f';
      c.lineWidth = 3.2;
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();

      c.strokeStyle = '#ffd166';
      c.lineWidth = 1.6;
      c.beginPath();
      const segs = 4;
      for (let i = 0; i <= segs; i++) {
        const f = i / segs;
        const bx = x1 + (x2 - x1) * f;
        const by = y1 + (y2 - y1) * f;
        const jit = i === 0 || i === segs ? 0 : Math.sin(time * 28 + seed + i * 2.1) * 3.2;
        const nx = y1 === y2 ? 0 : jit;
        const ny = x1 === x2 ? 0 : jit;
        if (i === 0) c.moveTo(bx + nx, by + ny);
        else c.lineTo(bx + nx, by + ny);
      }
      c.stroke();
    };

    if (!isSame(0, -1)) drawEdgeArc(2, 2, TILE_SIZE - 2, 2, col * 3 + r);
    if (!isSame(0, 1)) drawEdgeArc(2, TILE_SIZE - 2, TILE_SIZE - 2, TILE_SIZE - 2, col * 5 + r);
    if (!isSame(-1, 0)) drawEdgeArc(2, 2, 2, TILE_SIZE - 2, col * 7 + r);
    if (!isSame(1, 0)) drawEdgeArc(TILE_SIZE - 2, 2, TILE_SIZE - 2, TILE_SIZE - 2, col * 11 + r);

    c.restore();
  }

  /** Conducteur Tesla: dual copper-cyan plasma coil ring that converts Dash into wire surfing */
  private drawTeslaNodeTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    time: number,
    energized: boolean
  ): void {
    const cx = x + 32;
    const cy = y + 32;
    const pulse = 0.65 + 0.35 * Math.sin(time * 9);
    c.save();
    c.translate(cx, cy);

    // Subtle electric aura
    const g = c.createRadialGradient(0, 0, 4, 0, 0, 30);
    g.addColorStop(0, energized ? 'rgba(56, 249, 215, 0.58)' : 'rgba(56, 249, 215, 0.28)');
    g.addColorStop(1, 'rgba(56, 249, 215, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, 30, 0, Math.PI * 2);
    c.fill();

    // 4 cardinal conduit lugs
    c.fillStyle = '#d97706';
    c.strokeStyle = '#fef08a';
    c.lineWidth = 1.2;
    for (let i = 0; i < 4; i++) {
      c.save();
      c.rotate(i * Math.PI * 0.5);
      c.fillRect(-5, -28, 10, 8);
      c.strokeRect(-5, -28, 10, 8);
      c.restore();
    }

    // Outer metallic Tesla coil ring
    c.fillStyle = '#0c1b2e';
    c.strokeStyle = energized ? '#ffffff' : '#38f9d7';
    c.lineWidth = 2.6;
    c.beginPath();
    c.arc(0, 0, 21, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    // Rotating dashed copper-cyan inductor ring
    c.save();
    c.rotate(time * (energized ? 8 : 2.6));
    c.strokeStyle = '#fbbf24';
    c.lineWidth = 2.2;
    c.setLineDash([7, 5]);
    c.beginPath();
    c.arc(0, 0, 14, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    c.restore();

    // Crackling lightning bolt core
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#38f9d7';
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(2, -10);
    c.lineTo(-6, 1);
    c.lineTo(0, 1);
    c.lineTo(-3, 10);
    c.lineTo(6, -1);
    c.lineTo(0, -1);
    c.closePath();
    c.fill();
    c.stroke();

    // Mini spark dots
    c.fillStyle = `rgba(186, 230, 253, ${(0.55 + 0.45 * pulse).toFixed(2)})`;
    for (let i = 0; i < 3; i++) {
      const a = time * 5.2 + i * (Math.PI * 2) / 3;
      c.beginPath();
      c.arc(Math.cos(a) * 18, Math.sin(a) * 18, 2, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  /** Piston Cryo-Dilatant: solid emitter housing + 3x crystalline ice shaft when Cryo Freeze [E] is active */
  private drawCryoPistonTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    rot: Rotation,
    extProg: number,
    maxCells: number,
    time: number,
    editorPreview = false
  ): void {
    const cx = x + 32;
    const cy = y + 32;
    c.save();
    c.translate(cx, cy);
    c.rotate((rot & 3) * Math.PI * 0.5);

    // Editor 3-tile expansion preview outline
    if (editorPreview) {
      c.strokeStyle = 'rgba(125, 211, 252, 0.45)';
      c.fillStyle = 'rgba(56, 189, 248, 0.08)';
      c.lineWidth = 1.6;
      c.setLineDash([6, 5]);
      c.beginPath();
      c.roundRect(-24, -32 - 3 * TILE_SIZE + 4, 48, 3 * TILE_SIZE - 6, 8);
      c.fill();
      c.stroke();
      c.setLineDash([]);
    }

    // Armored base housing (1x1)
    c.fillStyle = '#0e1e36';
    c.strokeStyle = extProg > 0.05 ? '#7dd3fc' : '#38bdf8';
    c.lineWidth = 2.4;
    c.beginPath();
    c.roundRect(-29, -29, 58, 58, 7);
    c.fill();
    c.stroke();

    // Cryo nozzle lip on top face (rot=0 expands UP)
    c.fillStyle = extProg > 0.05 ? '#e0faff' : '#38bdf8';
    c.fillRect(-22, -30, 44, 6);

    // Snowflake / Cryo core emblem
    const glow = 0.6 + 0.4 * Math.sin(time * 6);
    c.strokeStyle = extProg > 0.05 ? '#ffffff' : `rgba(125, 211, 252, ${glow.toFixed(2)})`;
    c.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      c.beginPath();
      c.moveTo(Math.cos(a) * -13, Math.sin(a) * -13 + 3);
      c.lineTo(Math.cos(a) * 13, Math.sin(a) * 13 + 3);
      c.stroke();
    }

    // Upward expansion chevron
    c.fillStyle = '#bae6fd';
    c.beginPath();
    c.moveTo(0, -22);
    c.lineTo(8, -12);
    c.lineTo(-8, -12);
    c.closePath();
    c.fill();

    // 3x indicator dots at bottom
    for (let i = -1; i <= 1; i++) {
      c.fillStyle = extProg > 0.05 ? '#7dd3fc' : '#1e3a5f';
      c.beginPath();
      c.arc(i * 11, 21, 3, 0, Math.PI * 2);
      c.fill();
    }

    c.restore();
  }

  /** Draws the extended solid crystal-ice shaft of an active Cryo-Dilating Piston cleanly on top of air tiles */
  private drawCryoPistonShaft(
    c: CanvasRenderingContext2D,
    col: number,
    row: number,
    rot: Rotation,
    extProg: number,
    maxCells: number,
    time: number
  ): void {
    if (extProg <= 0.02 || maxCells <= 0) return;
    const len = extProg * maxCells * TILE_SIZE;
    const cx = (col + 0.5) * TILE_SIZE;
    const cy = (row + 0.5) * TILE_SIZE;
    c.save();
    c.translate(cx, cy);
    c.rotate((rot & 3) * Math.PI * 0.5);

    const topY = -32 - len;
    const grad = c.createLinearGradient(-28, 0, 28, 0);
    grad.addColorStop(0, '#0284c7');
    grad.addColorStop(0.28, '#7dd3fc');
    grad.addColorStop(0.55, '#e0faff');
    grad.addColorStop(0.82, '#38bdf8');
    grad.addColorStop(1, '#0369a1');

    c.fillStyle = grad;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2.2;
    c.beginPath();
    c.roundRect(-27, topY, 54, len + 2, 7);
    c.fill();
    c.stroke();

    // Faceted ice crystal ribs every 32px
    c.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    c.lineWidth = 1.6;
    for (let y = -38; y > topY + 12; y -= 32) {
      c.beginPath();
      c.moveTo(-22, y);
      c.lineTo(0, y - 9);
      c.lineTo(22, y);
      c.stroke();
    }

    // Frost shimmer tip cap
    const shimmer = 0.7 + 0.3 * Math.sin(time * 12);
    c.fillStyle = `rgba(255, 255, 255, ${shimmer.toFixed(2)})`;
    c.fillRect(-21, topY + 3, 42, 5);
    c.restore();
  }

  /** Bloc Mémoire Cinétique: hexagonal kinetic capacitor that records and replays Nova's velocity vector */
  private drawKineticMemTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    time: number,
    wave: { vx: number; vy: number; timer: number; maxTimer: number } | null
  ): void {
    const cx = x + 32;
    const cy = y + 32;
    const charged = wave !== null;
    const accent = charged ? '#38f9d7' : '#fbbf24';
    const pulse = 0.65 + 0.35 * Math.sin(time * (charged ? 10 : 4.5));

    c.save();
    c.translate(cx, cy);

    // Outer translucent hex field
    c.fillStyle = charged ? 'rgba(12, 46, 54, 0.72)' : 'rgba(40, 28, 10, 0.55)';
    c.strokeStyle = accent;
    c.lineWidth = charged ? 2.6 : 1.8;
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 6;
      const hx = Math.cos(a) * 26;
      const hy = Math.sin(a) * 26;
      if (i === 0) c.moveTo(hx, hy);
      else c.lineTo(hx, hy);
    }
    c.closePath();
    c.fill();
    c.stroke();

    if (charged && wave) {
      // Countdown progress ring
      const frac = clamp(wave.timer / Math.max(0.1, wave.maxTimer), 0, 1);
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2.4;
      c.beginPath();
      c.arc(0, 0, 20, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac);
      c.stroke();

      // Recorded velocity vector arrow!
      const ang = Math.atan2(wave.vy, wave.vx);
      c.save();
      c.rotate(ang);
      c.fillStyle = '#ffffff';
      c.strokeStyle = '#38f9d7';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(15, 0);
      c.lineTo(-2, -10);
      c.lineTo(-2, -4);
      c.lineTo(-14, -4);
      c.lineTo(-14, 4);
      c.lineTo(-2, 4);
      c.lineTo(-2, 10);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    } else {
      // Hollow REC reticle waiting for Nova's velocity vector
      c.strokeStyle = `rgba(251, 191, 36, ${pulse.toFixed(2)})`;
      c.lineWidth = 1.8;
      c.setLineDash([5, 4]);
      c.beginPath();
      c.arc(0, 0, 14, time * 1.4, time * 1.4 + Math.PI * 2);
      c.stroke();
      c.setLineDash([]);

      c.fillStyle = '#fbbf24';
      c.beginPath();
      c.arc(0, 0, 4.5, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  private drawDashCrystalVisual(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    active: boolean,
    rechargeProg: number,
    time: number
  ): void {
    const bob = active ? Math.sin(time * 4.5 + cx * 0.03) * 4.5 : 0;
    c.save();
    c.translate(cx, cy + bob);

    if (active) {
      // Soft emerald-cyan energy aura
      const g = c.createRadialGradient(0, 0, 2, 0, 0, 26);
      g.addColorStop(0, 'rgba(56, 249, 215, 0.55)');
      g.addColorStop(1, 'rgba(56, 249, 215, 0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, 26, 0, Math.PI * 2);
      c.fill();

      // Faceted diamond gem
      c.fillStyle = '#38f9d7';
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(0, -17);
      c.lineTo(13, 0);
      c.lineTo(0, 17);
      c.lineTo(-13, 0);
      c.closePath();
      c.fill();
      c.stroke();

      // Inner crystal core glint
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.moveTo(0, -8);
      c.lineTo(6, 0);
      c.lineTo(0, 8);
      c.lineTo(-6, 0);
      c.closePath();
      c.fill();

      // Orbiting energy pip
      const oa = time * 3.6;
      c.fillStyle = '#a7ffeb';
      c.beginPath();
      c.arc(Math.cos(oa) * 18, Math.sin(oa) * 9, 2.4, 0, Math.PI * 2);
      c.fill();
    } else {
      // Faint wireframe silhouette + circular recharge arc
      c.strokeStyle = 'rgba(56, 249, 215, 0.35)';
      c.lineWidth = 1.6;
      c.setLineDash([4, 3]);
      c.beginPath();
      c.moveTo(0, -15);
      c.lineTo(11, 0);
      c.lineTo(0, 15);
      c.lineTo(-11, 0);
      c.closePath();
      c.stroke();
      c.setLineDash([]);

      c.strokeStyle = '#38f9d7';
      c.lineWidth = 2.4;
      c.beginPath();
      c.arc(0, 0, 18, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * clamp(rechargeProg, 0, 1));
      c.stroke();
    }
    c.restore();
  }

  private drawZipTrackVisual(
    c: CanvasRenderingContext2D,
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    curX: number,
    curY: number,
    w: number,
    h: number,
    rot: Rotation,
    state: 'idle' | 'zip' | 'pause' | 'return',
    time: number
  ): void {
    c.save();
    // 1. Industrial steel guide rail between start & end
    c.strokeStyle = 'rgba(138, 165, 224, 0.35)';
    c.lineWidth = 8;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(startX, startY);
    c.lineTo(endX, endY);
    c.stroke();

    c.strokeStyle = state === 'zip' ? '#ffd166' : '#57d2ff';
    c.lineWidth = 2.2;
    c.setLineDash([8, 6]);
    c.lineDashOffset = state === 'zip' ? -time * 180 : 0;
    c.beginPath();
    c.moveTo(startX, startY);
    c.lineTo(endX, endY);
    c.stroke();
    c.setLineDash([]);

    // End-stop anchor hubs
    for (const [ax, ay, isEnd] of [
      [startX, startY, false],
      [endX, endY, true],
    ] as const) {
      c.fillStyle = '#0d1428';
      c.strokeStyle = isEnd ? '#ffb703' : '#57d2ff';
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(ax, ay, isEnd ? 8 : 6, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }

    // 2. Motorized Zip-Block carriage
    c.translate(curX, curY);
    const activeCol = state === 'zip' ? '#ffd166' : state === 'pause' ? '#ff6b9d' : '#38f9d7';

    // Thruster flare behind carriage while zipping
    if (state === 'zip') {
      c.save();
      c.rotate(rot * Math.PI * 0.5);
      c.fillStyle = '#ffb703';
      c.beginPath();
      c.moveTo(-w * 0.5, -12);
      c.lineTo(-w * 0.5 - 24 - Math.sin(time * 60) * 6, 0);
      c.lineTo(-w * 0.5, 12);
      c.closePath();
      c.fill();
      c.restore();
    }

    c.fillStyle = '#141d38';
    c.strokeStyle = activeCol;
    c.lineWidth = 2.6;
    c.beginPath();
    c.roundRect(-w * 0.5, -h * 0.5, w, h, 8);
    c.fill();
    c.stroke();

    // Top traction grip strip
    c.fillStyle = activeCol;
    c.fillRect(-w * 0.5 + 8, -h * 0.5, w - 16, 4);

    // Directional chevron in center (0=►, 1=▼, 2=◄, 3=▲)
    c.save();
    c.rotate(rot * Math.PI * 0.5);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2.8;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(-6, -8);
    c.lineTo(7, 0);
    c.lineTo(-6, 8);
    c.stroke();
    c.restore();

    c.restore();
  }

  private drawGrappleNodeVisual(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    time: number,
    active: boolean,
    inRange: boolean
  ): void {
    const col = active ? '#38f9d7' : inRange ? '#8affc8' : '#ffd166';
    c.save();
    c.translate(cx, cy);

    // Subtle range indicator halo when Nova is in tether reach
    if (inRange || active) {
      c.strokeStyle = col;
      c.globalAlpha = active ? 0.65 : 0.32 + Math.sin(time * 8) * 0.12;
      c.lineWidth = active ? 2.4 : 1.6;
      c.beginPath();
      c.arc(0, 0, 26 + Math.sin(time * 7) * 2.5, 0, Math.PI * 2);
      c.stroke();
      c.globalAlpha = 1;
    }

    // Counter-rotating magnetic lock brackets
    c.save();
    c.rotate(time * (active ? 4.5 : 1.6));
    c.strokeStyle = col;
    c.lineWidth = 2.4;
    for (let k = 0; k < 4; k++) {
      c.rotate(Math.PI * 0.5);
      c.beginPath();
      c.arc(0, 0, 17, -0.35, 0.35);
      c.stroke();
    }
    c.restore();

    // Inner magnetic anchor ring + core
    c.fillStyle = '#0e1630';
    c.strokeStyle = col;
    c.lineWidth = 2.2;
    c.beginPath();
    c.arc(0, 0, 11, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(0, 0, active ? 5 : 3.6, 0, Math.PI * 2);
    c.fill();

    c.restore();
  }

  private drawWorldPass3(
    c: CanvasRenderingContext2D,
    sim: GameSimulation,
    theme: ZoneTheme,
    camX: number,
    viewW: number,
    camY = 0,
    viewH = sim.level.rows * TILE_SIZE
  ): void {
    const { cols, rows } = sim.level;
    const minC = Math.max(0, Math.floor(camX / TILE_SIZE) - 1);
    const maxC = Math.min(cols - 1, Math.ceil((camX + viewW) / TILE_SIZE) + 1);
    const minR = Math.max(0, Math.floor(camY / TILE_SIZE) - 1);
    const maxR = Math.min(rows - 1, Math.ceil((camY + viewH) / TILE_SIZE) + 1);
    const waterFrozen = sim.isWaterFrozen();

    // 1. ANTIGRAV Zero-G fields
    for (let r = Math.max(0, minR); r <= Math.min(rows - 1, maxR); r++) {
      for (let col = Math.max(0, minC); col <= Math.min(cols - 1, maxC); col++) {
        if (sim.tiles[r][col] !== TileType.ANTIGRAV) continue;
        const x = col * TILE_SIZE;
        const y = r * TILE_SIZE;
        c.fillStyle = 'rgba(138, 255, 200, 0.08)';
        c.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        c.strokeStyle = 'rgba(138, 255, 200, 0.14)';
        c.lineWidth = 1;
        const driftY = (sim.worldTime * 18) % TILE_SIZE;
        c.beginPath();
        c.moveTo(x, y + driftY);
        c.lineTo(x + TILE_SIZE, y + driftY);
        c.stroke();

        c.fillStyle = 'rgba(138, 255, 200, 0.42)';
        const topT = sim.tiles[r - 1]?.[col];
        const botT = sim.tiles[r + 1]?.[col];
        const leftT = sim.tiles[r]?.[col - 1];
        const rightT = sim.tiles[r]?.[col + 1];
        if (topT !== TileType.ANTIGRAV && topT !== TileType.SOLID) c.fillRect(x, y, TILE_SIZE, 2);
        if (botT !== TileType.ANTIGRAV && botT !== TileType.SOLID) c.fillRect(x, y + TILE_SIZE - 2, TILE_SIZE, 2);
        if (leftT !== TileType.ANTIGRAV && leftT !== TileType.SOLID) c.fillRect(x, y, 2, TILE_SIZE);
        if (rightT !== TileType.ANTIGRAV && rightT !== TileType.SOLID) c.fillRect(x + TILE_SIZE - 2, y, 2, TILE_SIZE);
      }
    }

    // 2. Wiring conduits & Conductive Electric Tubes (viewport-culled & directional port-aware!)
    this.drawWiringLayer(
      c,
      sim.tiles,
      sim.wires,
      sim.rotations,
      cols,
      rows,
      sim.powered,
      sim.activeSwitches,
      sim.capacitorCharges,
      sim.worldTime,
      theme,
      sim.player.nearSwitchIdx,
      sim.player.nearSwitchIdx === null ? sim.player.nearTubeIdx : null,
      minC,
      maxC,
      minR,
      maxR,
      sim.leverAnimMap,
      sim.tubeRotateAnimMap
    );
    const vx0 = camX - 260;
    const vx1 = camX + viewW + 260;
    const vy0 = camY - 260;
    const vy1 = camY + viewH + 260;

    // 3. Dynamic Tiles (Bounce, Conveyors, Crack, Fall, Spike, Plasma, Water, Laser, E-Gate, Bridge, Key Door)
    for (let r = minR; r <= maxR; r++) {
      for (let col = minC; col <= maxC; col++) {
        const t = sim.tiles[r][col];
        const rot = ((sim.rotations[r]?.[col] ?? 0) & 3) as Rotation;
        const x = col * TILE_SIZE;
        const y = r * TILE_SIZE;
        const idx = r * cols + col;

        if (t === TileType.ONEWAY) {
          this.drawOneWayTile(c, x, y, rot, theme, sim.worldTime);
        } else if (t === TileType.THIN_SOLID) {
          this.drawThinSolidTile(c, x, y, col, r, sim.tiles, sim.rotations, rot, theme);
        } else if (t === TileType.BRIDGE_DECK) {
          this.drawBridgeDeckTile(
            c,
            x,
            y,
            col,
            r,
            rot,
            sim.tiles,
            theme,
            sim.bridgeSagMap.get(idx) ?? 0,
            sim.worldTime
          );
        } else if (t === TileType.BOUNCE) {
          this.drawBouncePadTile(c, x, y, rot, sim.worldTime, sim.bounceAnimMap.get(idx) ?? 0);
        } else if (t === TileType.CONVEY_L || t === TileType.CONVEY_R) {
          this.drawConveyorTile(c, x, y, col, r, sim.tiles, t === TileType.CONVEY_R ? 1 : -1, sim.worldTime);
        } else if (t === TileType.CRACK) {
          this.drawCrackedWallTile(c, x, y, col, r, sim.tiles, theme, sim.worldTime);
        } else if (t === TileType.PORTAL_A || t === TileType.PORTAL_B) {
          this.drawPortalTile(
            c,
            x,
            y,
            t === TileType.PORTAL_A,
            rot,
            sim.worldTime,
            sim.portalFlashMap.get(idx) ?? 0
          );
        } else if (t === TileType.SWITCH_TRIG) {
          this.drawSwitchTriggerTile(c, x, y, sim.switchBlockOn, sim.worldTime, sim.switchFlashTimer);
        } else if (t === TileType.SWITCH_A || t === TileType.SWITCH_B) {
          const isA = t === TileType.SWITCH_A;
          const solid = isA ? sim.switchBlockOn : !sim.switchBlockOn;
          this.drawSwitchBlockTile(c, x, y, isA, solid, sim.switchGhostSet.has(idx), sim.worldTime, sim.switchFlashTimer, sim.switchMorphProg);
        } else if (t === TileType.FALL) {
          const cr = sim.crumbles.find((b) => b.col === col && b.row === r);
          const respProg = sim.crumbleRespawnMap.get(idx);
          if (cr && cr.state === 'fallen') {
            this.drawFallTile(c, x, y, 0.22, false, true, sim.worldTime, col);
            if (cr.offsetY <= 180) {
              const alpha = Math.max(0, 1 - cr.offsetY / 180);
              this.drawFallTile(c, x, y + cr.offsetY, alpha, false, false, sim.worldTime, col);
            }
          } else if (respProg !== undefined && respProg < 1) {
            const ease = 1 - Math.pow(1 - respProg, 3);
            const sc = 0.52 + 0.48 * ease;
            c.save();
            c.translate(x + TILE_SIZE * 0.5, y + 10);
            c.scale(sc, sc);
            c.translate(-(x + TILE_SIZE * 0.5), -(y + 10));
            this.drawFallTile(c, x, y, 0.35 + 0.65 * ease, false, false, sim.worldTime, col);
            c.strokeStyle = '#ffd166';
            c.globalAlpha = 1 - ease;
            c.lineWidth = 2;
            c.strokeRect(x + 2, y, TILE_SIZE - 4, 18);
            c.restore();
          } else {
            const isShaking = cr?.state === 'shaking';
            const shakeX = isShaking ? (Math.random() - 0.5) * 4 : 0;
            this.drawFallTile(c, x + shakeX, y + (cr ? cr.offsetY : 0), 1, Boolean(isShaking), false, sim.worldTime, col);
          }
        } else if (t === TileType.SPIKE) {
          this.drawSpikeTile(c, x, y, rot, theme, sim.worldTime);
        } else if (t === TileType.PLASMA) {
          this.drawLiquidTile(c, x, y, sim.tiles, col, r, true, false, sim.worldTime, 0, 0);
        } else if (t === TileType.WATER) {
          this.drawLiquidTile(c, x, y, sim.tiles, col, r, false, waterFrozen, sim.worldTime, sim.waterFreezeWave, sim.player.freezeTimer);
        } else if (t === TileType.LASER_GATE) {
          const laserInt = sim.laserAnimMap.get(idx) ?? (sim.laserActive ? 1 : 0);
          this.drawLaserGateTile(c, x, y, col, r, sim.tiles, rot, sim.laserActive, theme, sim.worldTime, laserInt, waterFrozen);
        } else if (t === TileType.E_GATE) {
          this.drawEGateTile(c, x, y, col, r, sim.tiles, rot, sim.gateOpenMap.get(idx) ?? 0, Boolean(sim.powered[idx]), theme, sim.worldTime);
        } else if (t === TileType.BRIDGE) {
          this.drawBridgeBeamTile(c, x, y, col, r, sim.tiles, sim.bridgeChargeMap.get(idx) ?? 0, theme, sim.worldTime);
        } else if (t === TileType.KEY_DOOR) {
          const doorOpenProg = sim.keyDoorAnimMap.get(idx) ?? (sim.unlockedKeyDoors.has(idx) ? 1 : 0);
          if (doorOpenProg < 0.98) {
            this.drawKeyDoorTile(
              c,
              x,
              y,
              col,
              r,
              sim.tiles,
              rot,
              doorOpenProg > 0 ? undefined : sim.unlockedKeyDoors,
              sim.worldTime,
              doorOpenProg
            );
          }
        } else if (t === TileType.DREAM) {
          const pCol = Math.floor(sim.player.x / TILE_SIZE);
          const pRow = Math.floor(sim.player.y / TILE_SIZE);
          const inside = sim.player.inDreamBlock && Math.abs(pCol - col) <= 1 && Math.abs(pRow - r) <= 1;
          this.drawDreamBlockTile(c, x, y, sim.worldTime, inside);
        } else if (t === TileType.WIND) {
          this.drawWindTurbineTile(c, x, y, rot, sim.worldTime, waterFrozen);
        } else if (t === TileType.BEAT_A || t === TileType.BEAT_B) {
          const isA = t === TileType.BEAT_A;
          const solid = isA ? sim.beatPhaseOn : !sim.beatPhaseOn;
          this.drawBeatBlockTile(
            c,
            x,
            y,
            isA,
            solid,
            sim.beatGhostSet.has(idx),
            sim.worldTime,
            sim.beatTimer,
            sim.beatPeriod
          );
        } else if (t === TileType.BUMPER) {
          this.drawTurboBumperTile(c, x, y, rot, sim.worldTime, sim.bumperAnimMap.get(idx) ?? 0);
        } else if (t === TileType.GLASS) {
          const gb = sim.glassBlocks.find((g) => g.col === col && g.row === r);
          const state = gb ? gb.state : 'solid';
          const crackProg = gb && gb.state === 'cracking' ? clamp(1 - gb.timer / 0.14, 0, 1) : 0;
          this.drawCryoGlassTile(c, x, y, state, crackProg, waterFrozen, sim.worldTime);
        } else if (t === TileType.ELECTRO_WALL) {
          this.drawElectroWallTile(c, x, y, col, r, sim.tiles, sim.worldTime);
        } else if (t === TileType.TESLA_NODE) {
          const energized = Boolean(sim.teslaSurf) || Boolean(sim.powered[idx]);
          this.drawTeslaNodeTile(c, x, y, sim.worldTime, energized);
        } else if (t === TileType.CRYO_PISTON) {
          const cp = sim.cryoPistons.find((p2) => p2.col === col && p2.row === r);
          this.drawCryoPistonTile(c, x, y, rot, cp ? cp.extProg : 0, cp ? cp.maxCells : 3, sim.worldTime, false);
        } else if (t === TileType.KINETIC_MEM) {
          this.drawKineticMemTile(c, x, y, sim.worldTime, sim.kineticWave);
        }
      }
    }

    // 3b. Extended Cryo-Dilating Piston crystal-ice shafts (rendered above air tiles so they never clip)
    for (const cp of sim.cryoPistons) {
      if (cp.extProg <= 0.02 || cp.maxCells <= 0) continue;
      const cpx = cp.col * TILE_SIZE;
      const cpy = cp.row * TILE_SIZE;
      if (cpx < vx0 - 220 || cpx > vx1 + 220 || cpy < vy0 - 220 || cpy > vy1 + 220) continue;
      this.drawCryoPistonShaft(c, cp.col, cp.row, cp.rot, cp.extProg, cp.maxCells, sim.worldTime);
    }

    // 4. Pressure Plates (viewport-culled, floor or ceiling-mounted when rotated 180°)
    for (const pl of sim.plates) {
      const px = pl.col * TILE_SIZE;
      const py = pl.rotation === 2 ? pl.row * TILE_SIZE : (pl.row + 1) * TILE_SIZE;
      if (px < vx0 || px > vx1 || py < vy0 || py > vy1) continue;
      const depAmt = sim.plateDepressMap.get(pl.id) ?? (pl.pressed || pl.latchedByCrate ? 1 : 0);
      this.drawPlateVisual(c, px, py, pl.rotation, depAmt, theme, sim.worldTime);
    }

    // 5. Moving Platforms (viewport-culled)
    for (const mp of sim.platforms) {
      if (mp.axis === 'arc') {
        const r = mp.arcRadiusPx ?? 140;
        const cAng = mp.arcCenterAngle ?? Math.PI * 0.5;
        const halfRad = mp.arcHalfRad ?? Math.PI * 0.4;
        if (
          mp.baseX + r >= vx0 &&
          mp.baseX - r <= vx1 &&
          mp.baseY + r >= vy0 &&
          mp.baseY - r <= vy1
        ) {
          c.save();
          // Faint orbital rail & energy tether from pivot hub to platform
          c.strokeStyle = 'rgba(56, 249, 215, 0.28)';
          c.lineWidth = 2;
          c.setLineDash([7, 7]);
          c.beginPath();
          if (mp.arcFullCircle) {
            c.arc(mp.baseX, mp.baseY, r, 0, Math.PI * 2);
          } else {
            c.arc(mp.baseX, mp.baseY, r, cAng - halfRad, cAng + halfRad);
          }
          c.stroke();
          c.setLineDash([]);

          c.strokeStyle = 'rgba(121, 140, 224, 0.32)';
          c.lineWidth = 1.6;
          c.beginPath();
          c.moveTo(mp.baseX, mp.baseY);
          c.lineTo(mp.x, mp.y);
          c.stroke();

          // Pivot anchor hub
          c.fillStyle = '#121b38';
          c.strokeStyle = theme.accent;
          c.lineWidth = 2;
          c.beginPath();
          c.arc(mp.baseX, mp.baseY, 7, 0, Math.PI * 2);
          c.fill();
          c.stroke();
          c.fillStyle = '#38f9d7';
          c.beginPath();
          c.arc(mp.baseX, mp.baseY, 2.5, 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
      }
      if (mp.x < vx0 || mp.x > vx1 || mp.y < vy0 || mp.y > vy1) continue;
      this.drawPlatformVisual(c, mp.x, mp.y, mp.w, mp.h, sim.worldTime, theme);
    }

    // 5b. Zip-Tracks, Dash Crystals & Grapple Anchors
    for (const zt of sim.zipTracks) {
      const minX = Math.min(zt.startX, zt.endX) - 64;
      const maxX = Math.max(zt.startX, zt.endX) + 64;
      const minY = Math.min(zt.startY, zt.endY) - 64;
      const maxY = Math.max(zt.startY, zt.endY) + 64;
      if (maxX < vx0 || minX > vx1 || maxY < vy0 || minY > vy1) continue;
      this.drawZipTrackVisual(
        c,
        zt.startX,
        zt.startY,
        zt.endX,
        zt.endY,
        zt.x,
        zt.y,
        zt.w,
        zt.h,
        zt.rotation,
        zt.state,
        sim.worldTime
      );
    }
    for (const dc of sim.dashCrystals) {
      if (dc.x < vx0 || dc.x > vx1 || dc.y < vy0 || dc.y > vy1) continue;
      const prog = dc.active ? 1 : clamp(1 - dc.respawnTimer / 2.4, 0, 1);
      this.drawDashCrystalVisual(c, dc.x, dc.y, dc.active, prog, sim.worldTime);
    }
    for (const gn of sim.grappleNodes) {
      if (gn.x < vx0 || gn.x > vx1 || gn.y < vy0 || gn.y > vy1) continue;
      const isAct = sim.grappleActive?.nodeId === gn.id;
      const inRange = Math.hypot(sim.player.x - gn.x, sim.player.y - gn.y) <= 290;
      this.drawGrappleNodeVisual(c, gn.x, gn.y, sim.worldTime, isAct, inRange);
    }

    // 6. Crates & Float Crates (viewport-culled)
    for (const cr of sim.crates) {
      if (cr.x < vx0 || cr.x > vx1 || cr.y < vy0 || cr.y > vy1) continue;
      this.drawCrateVisual(c, cr.x, cr.y, cr.floating, Boolean(cr.dockedPlateId), cr.bobPhase, sim.worldTime, theme);
    }

    // 7. Enemies (viewport-culled! Only render enemies on or near screen)
    for (const e of sim.enemies) {
      if (!e.alive && e.koTimer <= 0) continue;
      if (e.x < vx0 || e.x > vx1 || e.y < vy0 || e.y > vy1) continue;
      const alpha = e.alive ? 1 : clamp(e.koTimer / (e.kind === 'boss' ? 0.85 : 0.36), 0, 1);
      c.save();
      c.globalAlpha = alpha;
      this.drawEnemyEntity(c, e, sim.worldTime, false, alpha);
      if (e.alive && e.id !== sim.hackedEnemyId) {
        // Cryo Frost crystal rim when slowed by Cryo Freeze
        if (sim.player.freezeTimer > 0) {
          c.strokeStyle = '#7ff0ff';
          c.globalAlpha = 0.55;
          c.lineWidth = 1.8;
          c.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3 + sim.worldTime * 0.8;
            const rOut = e.radius + 7;
            const px = e.x + Math.cos(a) * rOut;
            const py = e.y + Math.sin(a) * rOut;
            if (k === 0) c.moveTo(px, py);
            else c.lineTo(px, py);
          }
          c.closePath();
          c.stroke();
        }
        // Slow-Time violet chrono dilation halo
        if (sim.player.slowTimer > 0) {
          c.strokeStyle = '#a78bfa';
          c.globalAlpha = 0.62;
          c.lineWidth = 2;
          c.setLineDash([6, 5]);
          c.beginPath();
          c.arc(e.x, e.y, e.radius + 11, -sim.worldTime * 2.2, -sim.worldTime * 2.2 + Math.PI * 2);
          c.stroke();
          c.setLineDash([]);
        }
        // Alerted optic ping burst when spotting Nova or alerted by A-10
        if (e.alertFlashTimer > 0) {
          const af = clamp(e.alertFlashTimer / 0.42, 0, 1);
          c.strokeStyle = '#ff2a78';
          c.globalAlpha = af * 0.85;
          c.lineWidth = 2.4;
          c.beginPath();
          c.arc(e.x, e.y, e.radius + 8 + (1 - af) * 28, 0, Math.PI * 2);
          c.stroke();
        }
      }
      c.restore();
    }

    // 7b. Live Tactical Telemetry Overlays: Alarm A-10 Radar Relay Beams, Alerted Unit Reticles & Magnet M-11 Pull Arcs
    for (const e of sim.enemies) {
      if (!e.alive) continue;
      if (e.x < vx0 - 260 || e.x > vx1 + 260 || e.y < vy0 - 260 || e.y > vy1 + 260) continue;

      // Unit A-10 Alarm -> Crimson radar broadcast beams to alerted allies
      if (e.kind === 'alarm' && e.alarmRelayTargets.length > 0) {
        c.save();
        const a = clamp(e.shellOpen, 0.35, 1);
        for (const rt of e.alarmRelayTargets) {
          c.strokeStyle = '#ff2a78';
          c.globalAlpha = 0.58 * a;
          c.lineWidth = 2.2;
          c.setLineDash([8, 6]);
          c.lineDashOffset = -sim.worldTime * 95;
          c.beginPath();
          c.moveTo(e.x, e.y);
          c.lineTo(rt.x, rt.y);
          c.stroke();

          // Traveling radar packet pip along relay link
          const prog = (sim.worldTime * 1.8) % 1;
          const px = e.x + (rt.x - e.x) * prog;
          const py = e.y + (rt.y - e.y) * prog;
          c.setLineDash([]);
          c.fillStyle = '#ffffff';
          c.globalAlpha = 0.9 * a;
          c.beginPath();
          c.arc(px, py, 3.2, 0, Math.PI * 2);
          c.fill();
        }
        c.restore();
      }

      // Alerted unit badge (! crimson diamond) when receiving A-10 position broadcast
      if (e.alertedTimer > 0 && e.kind !== 'alarm') {
        const fade = clamp(e.alertedTimer / 0.8, 0, 1);
        const pulse = 1 + Math.sin(sim.worldTime * 14) * 0.14;
        const bx = e.x;
        const by = e.y - (e.kind === 'boss' ? 92 : e.kind === 'horizon' ? 58 : 42);
        c.save();
        c.translate(bx, by);
        c.scale(pulse, pulse);
        c.globalAlpha = 0.92 * fade;
        c.fillStyle = '#1b0714';
        c.strokeStyle = '#ff2a78';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(0, -11);
        c.lineTo(10, 0);
        c.lineTo(0, 11);
        c.lineTo(-10, 0);
        c.closePath();
        c.fill();
        c.stroke();
        c.fillStyle = '#ffffff';
        c.font = 'bold 12px "JetBrains Mono", monospace';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('!', 0, 0.5);
        c.restore();
      }

      // Unit M-11 Magnet -> Live curved magenta tractor arcs pulling player & metal crates (520px vortex!)
      if (e.kind === 'magnet' && e.state === 'attract') {
        const pdx = sim.player.x - e.x;
        const pdy = sim.player.y - e.y;
        const pdist = Math.hypot(pdx, pdy);
        if (pdist > 20 && pdist < 520) {
          const strength = clamp(1 - pdist / 520, 0.3, 1);
          const nx = -pdy / pdist;
          const ny = pdx / pdist;
          const mx = (e.x + sim.player.x) * 0.5;
          const my = (e.y + sim.player.y) * 0.5;
          c.save();
          c.lineCap = 'round';
          for (let strand = -1; strand <= 1; strand += 2) {
            const bend = strand * (26 + Math.sin(sim.worldTime * 15 + strand) * 12);
            c.strokeStyle = '#ff2a85';
            c.globalAlpha = 0.5 + strength * 0.42;
            c.lineWidth = 2.8 + strength * 1.8;
            c.setLineDash([12, 7]);
            c.lineDashOffset = sim.worldTime * 230;
            c.beginPath();
            c.moveTo(sim.player.x, sim.player.y);
            c.quadraticCurveTo(mx + nx * bend, my + ny * bend, e.x, e.y);
            c.stroke();
          }
          c.setLineDash([]);
          c.strokeStyle = '#ffd1e8';
          c.globalAlpha = 0.65 * strength;
          c.lineWidth = 1.5;
          c.beginPath();
          c.moveTo(sim.player.x, sim.player.y);
          c.lineTo(e.x, e.y);
          c.stroke();
          c.restore();
        }
        for (const cr of sim.crates) {
          const cdx = cr.x - e.x;
          const cdy = cr.y - e.y;
          const cdist = Math.hypot(cdx, cdy);
          if (cdist > 28 && cdist < 480) {
            c.save();
            c.strokeStyle = '#f472b6';
            c.globalAlpha = 0.5 * (1 - cdist / 480);
            c.lineWidth = 2.2;
            c.setLineDash([7, 6]);
            c.lineDashOffset = sim.worldTime * 170;
            c.beginPath();
            c.moveTo(cr.x, cr.y);
            c.lineTo(e.x, e.y);
            c.stroke();
            c.restore();
          }
        }
      }
    }

    // Hyper-Fronde Balistique Cyan Bézier Ribbon (when launched through Z-22 Slingshot Gate)
    if (sim.player.slingshotTrail.length >= 2) {
      const pts = sim.player.slingshotTrail;
      c.save();
      c.lineCap = 'round';
      for (let i = 0; i < pts.length - 1; i++) {
        const frac = 1 - i / (pts.length - 1);
        c.strokeStyle = '#38f9d7';
        c.globalAlpha = 0.72 * frac;
        c.lineWidth = Math.max(1.5, 13 * frac);
        c.beginPath();
        c.moveTo(pts[i].x, pts[i].y);
        c.lineTo(pts[i + 1].x, pts[i + 1].y);
        c.stroke();
        c.strokeStyle = '#ffffff';
        c.globalAlpha = 0.88 * frac;
        c.lineWidth = Math.max(0.8, 4.5 * frac);
        c.stroke();
      }
      c.restore();
    }

    // 8. Projectiles, Friendly Hack Bolts & Enemy Acoustic / Magnetic / Boss Gravity Waves
    for (const pr of sim.projectiles) {
      const spd = Math.hypot(pr.vx, pr.vy);
      if (spd > 20) {
        const nx = pr.vx / spd;
        const ny = pr.vy / spd;
        const tailLen = Math.min(28, spd * 0.055);
        c.save();
        const tg = c.createLinearGradient(pr.x, pr.y, pr.x - nx * tailLen, pr.y - ny * tailLen);
        tg.addColorStop(0, theme.danger);
        tg.addColorStop(1, 'rgba(255, 62, 127, 0)');
        c.strokeStyle = tg;
        c.lineWidth = pr.radius * 1.45;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(pr.x, pr.y);
        c.lineTo(pr.x - nx * tailLen, pr.y - ny * tailLen);
        c.stroke();
        c.restore();
      }
      c.fillStyle = theme.danger;
      c.beginPath();
      c.arc(pr.x, pr.y, pr.radius, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(pr.x, pr.y, pr.radius * 0.45, 0, Math.PI * 2);
      c.fill();
    }

    for (const hb of sim.hackBolts) {
      c.save();
      if (hb.trail.length >= 2) {
        c.lineCap = 'round';
        for (let i = 0; i < hb.trail.length - 1; i++) {
          const frac = 1 - i / (hb.trail.length - 1);
          c.strokeStyle = '#38f9d7';
          c.globalAlpha = 0.72 * frac;
          c.lineWidth = Math.max(1.5, 9 * frac);
          c.beginPath();
          c.moveTo(hb.trail[i].x, hb.trail[i].y);
          c.lineTo(hb.trail[i + 1].x, hb.trail[i + 1].y);
          c.stroke();
        }
      }
      const ang = Math.atan2(hb.vy, hb.vx);
      c.translate(hb.x, hb.y);
      c.rotate(ang);
      c.globalAlpha = 1;
      c.fillStyle = '#38f9d7';
      c.beginPath();
      c.ellipse(0, 0, 14, 5.2, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.ellipse(2, 0, 8.5, 2.5, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    for (const w of sim.enemyWaves) {
      c.save();
      c.globalAlpha = clamp(w.alpha, 0, 1);
      if (w.floorOnly) {
        const dir = w.dirX ?? 1;
        // 1:1 synced with simulation hitbox at w.x (w.x already advances by dir * speed * dt!)
        const wx = w.x;
        const wy = w.y;
        c.strokeStyle = w.color;
        c.lineWidth = 4.2;
        c.beginPath();
        c.moveTo(wx - dir * 24, wy);
        c.quadraticCurveTo(wx - dir * 6, wy - 40, wx + dir * 10, wy);
        c.stroke();
        c.strokeStyle = '#ffffff';
        c.lineWidth = 1.8;
        c.beginPath();
        c.moveTo(wx - dir * 16, wy - 2);
        c.quadraticCurveTo(wx - dir * 3, wy - 30, wx + dir * 6, wy - 2);
        c.stroke();
      } else {
        c.strokeStyle = w.color;
        c.lineWidth = 2.8;
        c.beginPath();
        c.arc(w.x, w.y, w.r, 0, Math.PI * 2);
        c.stroke();
        if (w.r > 18) {
          c.globalAlpha = clamp(w.alpha * 0.45, 0, 1);
          c.lineWidth = 1.4;
          c.setLineDash([8, 6]);
          c.beginPath();
          c.arc(w.x, w.y, w.r - 10, 0, Math.PI * 2);
          c.stroke();
          c.setLineDash([]);
        }
      }
      c.restore();
    }

    // 9. Checkpoints (BotW Sheikah Fast-Travel Balises), Collectibles & Exit Portal (viewport-culled)
    for (const cp of sim.checkpoints) {
      if (cp.x < vx0 || cp.x > vx1 || cp.y < vy0 || cp.y > vy1) continue;
      const cpDeploy = sim.checkpointDeployMap.get(cp.id) ?? (cp.active ? 1 : 0);
      this.drawCheckpointVisual(c, cp.x, cp.y, cp.active, sim.worldTime, theme, cpDeploy);
      const isAct = cp.active;
      if (isAct && sim.worldMode && Math.hypot(sim.player.x - cp.x, sim.player.y - (cp.y - 30)) < 85) {
        c.save();
        c.fillStyle = 'rgba(7, 16, 32, 0.92)';
        c.strokeStyle = '#38f9d7';
        c.lineWidth = 1.3;
        c.beginPath();
        c.roundRect(cp.x - 42, cp.y - 88, 84, 17, 5);
        c.fill();
        c.stroke();
        c.fillStyle = '#e6fffb';
        c.font = 'bold 9.5px "JetBrains Mono", monospace';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('[TAB] WARP', cp.x, cp.y - 79.5);
        c.restore();
      }
    }

    for (const col of sim.collectibles) {
      if (col.collected) continue;
      if (col.x < vx0 || col.x > vx1 || col.y < vy0 || col.y > vy1) continue;
      const isCarried = col.carriedByEnemyId !== null;
      const isDelivering = col.deliveringToPlayer;
      const sy =
        isCarried || isDelivering
          ? col.y
          : col.y + Math.sin(sim.worldTime * 3.8 + col.phase) * 5;

      // Choice B: Glowing cyan transport tether & delivery arc
      if (isCarried) {
        const carrier = sim.enemies.find((en) => en.id === col.carriedByEnemyId && en.alive);
        if (carrier) {
          c.save();
          c.strokeStyle = '#38f9d7';
          c.globalAlpha = 0.45;
          c.lineWidth = 1.6;
          c.setLineDash([4, 4]);
          c.lineDashOffset = -sim.worldTime * 42;
          c.beginPath();
          c.moveTo(carrier.x, carrier.y);
          c.lineTo(col.x, sy);
          c.stroke();
          c.setLineDash([]);
          c.globalAlpha = 0.7;
          c.lineWidth = 1.4;
          c.beginPath();
          c.arc(col.x, sy, 15 + Math.sin(sim.worldTime * 7 + col.phase) * 1.5, 0, Math.PI * 2);
          c.stroke();
          c.restore();
        }
      } else if (isDelivering) {
        c.save();
        c.strokeStyle = '#57d2ff';
        c.globalAlpha = 0.78;
        c.lineWidth = 2.4;
        c.beginPath();
        c.moveTo(col.x, sy);
        c.lineTo(sim.player.x, sim.player.y);
        c.stroke();
        c.fillStyle = 'rgba(56, 249, 215, 0.35)';
        c.beginPath();
        c.arc(col.x, sy, 17, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }

      this.drawShardOrKeyVisual(c, col.x, sy, col.kind, sim.worldTime, col.phase, theme);
    }

    // Metroidvania Room Doors & Ability Capsules
    for (const door of sim.roomDoors) {
      const prox = clamp(1 - Math.hypot(sim.player.x - door.x, sim.player.y - door.y) / 145, 0, 1);
      this.drawRoomDoorPortal(c, door.x, door.y, door.rotation, Boolean(door.targetRoomId), sim.worldTime, undefined, prox);
    }

    for (const ap of sim.abilityPickups) {
      if (ap.collected) continue;
      const bobY = ap.y + Math.sin(sim.worldTime * 3.2 + ap.phase) * 5;
      this.drawAbilityCapsule(c, ap.x, bobY, ap.abilityKey, sim.worldTime);
    }

    // Exit Portal (only drawn if this level/room explicitly has an Exit Portal!)
    if (sim.hasExit) {
      this.drawExitPortal(c, sim.exitPoint.x, sim.exitPoint.y, sim.worldTime, theme, true);
    }

    // 9b. Continuous Interaction FX: 3-Phase Key Unlock (Fly -> Insert into Keyhole -> Turn Lock) + Pickup Swoops
    for (const kf of sim.keyFlights) {
      const u = clamp(kf.t / kf.dur, 0, 1);
      c.save();
      if (u < 0.38) {
        const uFly = u / 0.38;
        const destX = kf.targetX;
        const destY = kf.targetY - 14;
        c.strokeStyle = `rgba(255, 209, 102, ${(0.55 * (1 - uFly * 0.45)).toFixed(3)})`;
        c.lineWidth = 2.6;
        c.beginPath();
        c.moveTo(kf.startX, kf.startY);
        c.quadraticCurveTo((kf.startX + destX) * 0.5, Math.min(kf.startY, destY) - 48, kf.curX, kf.curY);
        c.stroke();

        // Faint keyhole target beacon while flying toward it
        c.strokeStyle = `rgba(255, 209, 102, ${(0.22 + uFly * 0.35).toFixed(3)})`;
        c.lineWidth = 1.6;
        c.beginPath();
        c.arc(kf.targetX, kf.targetY, 15 - uFly * 3, 0, Math.PI * 2);
        c.stroke();

        c.translate(kf.curX, kf.curY);
        const targetAlignRot = Math.PI * 0.5;
        const flySpin = uFly < 0.72 ? uFly * Math.PI * 2.2 : targetAlignRot;
        const rotNow = uFly < 0.72 ? flySpin : flySpin + (targetAlignRot - flySpin) * ((uFly - 0.72) / 0.28);
        c.rotate(uFly < 0.72 ? uFly * Math.PI * 2.2 : rotNow);
        const sc = 1.15 - uFly * 0.14;
        c.scale(sc, sc);
        c.fillStyle = 'rgba(255, 209, 102, 0.26)';
        c.beginPath();
        c.arc(0, 0, 17, 0, Math.PI * 2);
        c.fill();
        this.drawShardOrKeyVisual(c, 0, 0, 'key', sim.worldTime * 2, 0, theme);
      } else if (u < 0.58) {
        const uIns = (u - 0.38) / 0.2;
        const ease = uIns * uIns * (3 - 2 * uIns);
        // Keyhole alignment halo narrowing onto lock
        c.strokeStyle = `rgba(255, 224, 128, ${(0.45 + ease * 0.45).toFixed(3)})`;
        c.lineWidth = 2;
        c.beginPath();
        c.arc(kf.targetX, kf.targetY, 15 - ease * 3, 0, Math.PI * 2);
        c.stroke();

        c.translate(kf.curX, kf.curY);
        c.rotate(Math.PI * 0.5); // Key teeth aligned downward into keyhole
        const sinkScale = 1 - ease * 0.15;
        c.scale(sinkScale, sinkScale);
        c.fillStyle = 'rgba(255, 209, 102, 0.32)';
        c.beginPath();
        c.arc(0, 0, 14, 0, Math.PI * 2);
        c.fill();
        this.drawShardOrKeyVisual(c, 0, 0, 'key', sim.worldTime * 2, 0, theme);
      } else {
        const uTurn = (u - 0.58) / 0.42;
        // Smooth lock turn with subtle tumbler click pause around mid-turn
        const turnEase = 0.5 - 0.5 * Math.cos(clamp(uTurn / 0.86, 0, 1) * Math.PI);
        const ringAlpha = uTurn < 0.85 ? 0.55 + turnEase * 0.4 : 1 - (uTurn - 0.85) / 0.15;

        c.strokeStyle = `rgba(255, 232, 140, ${clamp(ringAlpha, 0, 1).toFixed(3)})`;
        c.lineWidth = 2.4;
        c.beginPath();
        c.arc(kf.targetX, kf.targetY, 12 + turnEase * 11, 0, Math.PI * 2);
        c.stroke();

        c.translate(kf.targetX, kf.targetY);
        // Visibly rotate key inside lock + perspective squeeze as bow turns sideways
        const twistAngle = Math.PI * 0.5 + turnEase * Math.PI;
        const bowForeshorten = 0.48 + 0.52 * Math.abs(Math.cos(turnEase * Math.PI));
        c.rotate(twistAngle);
        c.scale(0.86, 0.86 * bowForeshorten);
        c.fillStyle = `rgba(255, 224, 128, ${(0.25 + turnEase * 0.4).toFixed(3)})`;
        c.beginPath();
        c.arc(0, 0, 16, 0, Math.PI * 2);
        c.fill();
        this.drawShardOrKeyVisual(c, 0, 0, 'key', sim.worldTime * 2, 0, theme);
      }
      c.restore();
    }

    for (const pb of sim.pickupBurstAnims) {
      const u = clamp(pb.t / pb.dur, 0, 1);
      const fade = 1 - Math.pow(u, 1.5);
      c.save();
      c.globalAlpha = fade;
      c.strokeStyle = pb.color;
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(pb.startX, pb.startY, 10 + u * 26, 0, Math.PI * 2);
      c.stroke();

      c.translate(pb.x, pb.y);
      const sc = Math.max(0.25, 1.1 - u * 0.78);
      c.scale(sc, sc);
      c.rotate(u * Math.PI * 2.2);
      c.fillStyle = pb.color;
      c.beginPath();
      if (pb.kind === 'key') {
        c.arc(0, -5, 6, 0, Math.PI * 2);
        c.fillRect(-2, 0, 4, 12);
      } else {
        c.moveTo(0, -14);
        c.lineTo(10, 0);
        c.lineTo(0, 14);
        c.lineTo(-10, 0);
        c.closePath();
      }
      c.fill();
      c.restore();
    }

    // 10. Player Grounding Shadow / Zero-G Ring + Afterimages + 7-Part Articulated Robot
    const p = sim.player;
    if (p.shadowBlend > 0.05) {
      const sh = this.castShadow(sim, p.x, p.y, p.h * 0.5, p.gravDir);
      if (sh) {
        const f = clamp(1 - sh.dist / 200, 0.15, 1) * p.shadowBlend;
        c.fillStyle = `rgba(6, 9, 22, ${0.62 * f})`;
        c.beginPath();
        c.ellipse(p.x, sh.y - p.gravDir * 2, 21 * f, 5 * f, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
    if (p.shadowBlend < 0.95) {
      const ringA = (1 - p.shadowBlend) * 0.6;
      c.save();
      c.translate(p.x, p.y + 18);
      c.strokeStyle = theme.accent;
      c.globalAlpha = ringA;
      c.lineWidth = 1.8;
      c.beginPath();
      c.ellipse(0, 0, 22 + Math.sin(sim.worldTime * 6) * 2, 6, 0, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
    if (p.freezeTimer > 0) {
      c.save();
      c.strokeStyle = '#7ff0ff';
      c.globalAlpha = 0.48;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(p.x, p.y, 32 + Math.sin(sim.worldTime * 8) * 2, 0, Math.PI * 2);
      c.stroke();
      for (let i = 0; i < 4; i++) {
        const ang = sim.worldTime * 2.6 + (i * Math.PI) / 2;
        const fx = p.x + Math.cos(ang) * 32;
        const fy = p.y + Math.sin(ang) * 32;
        c.fillStyle = '#e0faff';
        c.beginPath();
        c.moveTo(fx, fy - 4.5);
        c.lineTo(fx + 3.2, fy);
        c.lineTo(fx, fy + 4.5);
        c.lineTo(fx - 3.2, fy);
        c.closePath();
        c.fill();
      }
      c.restore();
    }
    if (p.inZeroG) {
      c.save();
      c.strokeStyle = '#8affc8';
      c.globalAlpha = 0.25 + 0.12 * Math.sin(sim.worldTime * 5);
      c.lineWidth = 1.4;
      c.setLineDash([4, 6]);
      c.beginPath();
      c.arc(p.x, p.y, 28, sim.worldTime * 1.4, sim.worldTime * 1.4 + Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      c.restore();
    }
    if (p.slowTimer > 0) {
      c.save();
      c.strokeStyle = '#a78bfa';
      c.globalAlpha = 0.52;
      c.lineWidth = 2;
      c.setLineDash([8, 5]);
      c.beginPath();
      c.arc(p.x, p.y, 38 + Math.sin(sim.worldTime * 10) * 2, sim.worldTime * 2, sim.worldTime * 2 + Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      c.restore();
    }
    // Live Grapple Magnetic Tether Beam
    if (sim.grappleActive) {
      const gx = sim.grappleActive.x;
      const gy = sim.grappleActive.y;
      c.save();
      c.strokeStyle = 'rgba(56, 249, 215, 0.34)';
      c.lineWidth = 10;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(gx, gy);
      c.stroke();

      c.strokeStyle = '#ffd166';
      c.lineWidth = 3;
      c.setLineDash([12, 6]);
      c.lineDashOffset = -sim.worldTime * 220;
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(gx, gy);
      c.stroke();
      c.setLineDash([]);

      c.strokeStyle = '#ffffff';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(gx, gy);
      c.stroke();
      c.restore();
    }
    // Live Chrono-Snap Holographic Anchor & Tether [T]
    if (sim.chronoAnchor) {
      const ca = sim.chronoAnchor;
      const frac = clamp(ca.timer / Math.max(0.1, ca.maxTimer), 0, 1);
      c.save();
      // Dashed violet temporal tether connecting Anchor to Nova
      c.strokeStyle = 'rgba(192, 132, 252, 0.42)';
      c.lineWidth = 2;
      c.setLineDash([7, 7]);
      c.lineDashOffset = sim.worldTime * 90;
      c.beginPath();
      c.moveTo(ca.x, ca.y);
      c.lineTo(p.x, p.y);
      c.stroke();
      c.setLineDash([]);

      // Translucent holographic Nova echo
      c.translate(ca.x, ca.y);
      const aura = c.createRadialGradient(0, 0, 4, 0, 0, 34);
      aura.addColorStop(0, 'rgba(192, 132, 252, 0.55)');
      aura.addColorStop(1, 'rgba(192, 132, 252, 0)');
      c.fillStyle = aura;
      c.beginPath();
      c.arc(0, 0, 34, 0, Math.PI * 2);
      c.fill();

      // Silhouette body + visor
      c.fillStyle = 'rgba(216, 180, 254, 0.48)';
      c.strokeStyle = '#e879f9';
      c.lineWidth = 2;
      c.beginPath();
      c.roundRect(-12, -18, 24, 36, 9);
      c.fill();
      c.stroke();
      c.fillStyle = '#ffffff';
      c.fillRect(ca.facing > 0 ? 1 : -9, -11, 8, 5);

      // Circular temporal countdown ring
      c.strokeStyle = '#e879f9';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(0, 0, 28, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac);
      c.stroke();
      c.restore();
    }
    // Live Tesla Conduit Plasma Orb & Jagged Electric Trail
    if (sim.teslaSurf) {
      const ts = sim.teslaSurf;
      c.save();
      if (ts.trail.length >= 2) {
        c.strokeStyle = 'rgba(56, 249, 215, 0.48)';
        c.lineWidth = 12;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.beginPath();
        c.moveTo(ts.trail[0].x, ts.trail[0].y);
        for (let i = 1; i < ts.trail.length; i++) {
          c.lineTo(ts.trail[i].x, ts.trail[i].y);
        }
        c.stroke();

        c.strokeStyle = '#ffffff';
        c.lineWidth = 3.2;
        c.beginPath();
        c.moveTo(ts.trail[0].x, ts.trail[0].y);
        for (let i = 1; i < ts.trail.length; i++) {
          const jit = Math.sin(sim.worldTime * 42 + i * 2.5) * 4.2;
          c.lineTo(ts.trail[i].x + jit, ts.trail[i].y - jit * 0.6);
        }
        c.stroke();
      }
      const orbG = c.createRadialGradient(p.x, p.y, 2, p.x, p.y, 32);
      orbG.addColorStop(0, '#ffffff');
      orbG.addColorStop(0.4, 'rgba(56, 249, 215, 0.92)');
      orbG.addColorStop(1, 'rgba(56, 249, 215, 0)');
      c.fillStyle = orbG;
      c.beginPath();
      c.arc(p.x, p.y, 32, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    // Cryo Laser Grind frost spark arc beneath Nova's boots
    if (p.laserGrindTimer > 0) {
      c.save();
      c.strokeStyle = '#7dd3fc';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(p.x, p.y + 18, 22, Math.PI * 0.12, Math.PI * 0.88);
      c.stroke();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(p.x, p.y + 18, 17, Math.PI * 0.18, Math.PI * 0.82);
      c.stroke();
      c.restore();
    }
    // Pogo downward crescent blade arc
    if (p.pogoAnimTimer > 0) {
      const prog = clamp(1 - p.pogoAnimTimer / 0.22, 0, 1);
      const alpha = 1 - prog;
      c.save();
      c.translate(p.x, p.y + p.gravDir * (p.h * 0.55 + prog * 8));
      if (p.gravDir === -1) c.scale(1, -1);
      c.strokeStyle = '#38f9d7';
      c.globalAlpha = alpha * 0.92;
      c.lineWidth = 6 * (1 - prog * 0.5);
      c.lineCap = 'round';
      c.beginPath();
      c.arc(0, -14, 30 + prog * 8, Math.PI * 0.18, Math.PI * 0.82);
      c.stroke();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2.4 * (1 - prog * 0.4);
      c.beginPath();
      c.arc(0, -14, 30 + prog * 8, Math.PI * 0.25, Math.PI * 0.75);
      c.stroke();
      c.restore();
    }
    // Plongée / Slam high-energy downward impact cone
    if (p.slamming) {
      c.save();
      c.translate(p.x, p.y + p.gravDir * 10);
      if (p.gravDir === -1) c.scale(1, -1);
      const sg = c.createLinearGradient(0, -16, 0, 34);
      sg.addColorStop(0, 'rgba(255, 183, 3, 0)');
      sg.addColorStop(0.6, 'rgba(255, 183, 3, 0.55)');
      sg.addColorStop(1, 'rgba(255, 255, 255, 0.92)');
      c.fillStyle = sg;
      c.beginPath();
      c.moveTo(-24, -14);
      c.lineTo(24, -14);
      c.lineTo(0, 34);
      c.closePath();
      c.fill();
      c.restore();
    }
    // Wall-Slide contact friction glow
    if (p.wallSlideDir !== 0) {
      c.save();
      const wx = p.x + p.wallSlideDir * (p.w * 0.5 + 1);
      c.strokeStyle = '#8affc8';
      c.globalAlpha = 0.72;
      c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(wx, p.y - 16);
      c.lineTo(wx, p.y + 16);
      c.stroke();
      c.restore();
    }
    if (p.magnetMode !== 'off') {
      const attract = p.magnetMode === 'attract';
      const magCol = attract ? '#57d2ff' : '#f472b6';
      c.save();
      if (p.magnetTarget) {
        const tx = p.magnetTarget.x;
        const ty = p.magnetTarget.y;
        const ang = Math.atan2(ty - p.y, tx - p.x);
        const dist = Math.hypot(tx - p.x, ty - p.y);

        // Outer translucent tractor cone
        c.strokeStyle = magCol;
        c.globalAlpha = 0.25;
        c.lineWidth = 14;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(p.x, p.y);
        c.lineTo(tx, ty);
        c.stroke();

        // Crisp dashed energy filament
        c.globalAlpha = 0.85;
        c.lineWidth = 2.4;
        c.setLineDash([10, 6]);
        c.lineDashOffset = (attract ? 1 : -1) * sim.worldTime * 95;
        c.beginPath();
        c.moveTo(p.x, p.y);
        c.lineTo(tx, ty);
        c.stroke();
        c.setLineDash([]);

        // 4 animated magnetic flux rings traveling along beam
        for (let i = 0; i < 4; i++) {
          const phase = ((sim.worldTime * 1.9 + i * 0.25) % 1);
          const frac = attract ? 1 - phase : phase;
          const rx = p.x + (tx - p.x) * frac;
          const ry = p.y + (ty - p.y) * frac;
          c.save();
          c.translate(rx, ry);
          c.rotate(ang);
          c.globalAlpha = 0.8 * Math.sin(frac * Math.PI);
          c.strokeStyle = '#ffffff';
          c.lineWidth = 1.8;
          c.beginPath();
          c.ellipse(0, 0, 4, 8 + frac * 7, 0, 0, Math.PI * 2);
          c.stroke();
          c.restore();
        }
        if (dist > 10) {
          c.globalAlpha = 0.55;
          c.strokeStyle = magCol;
          c.lineWidth = 2;
          c.beginPath();
          c.arc(tx, ty, 30 + Math.sin(sim.worldTime * 12) * 3, 0, Math.PI * 2);
          c.stroke();
        }
      } else {
        // Subtle idle magnet pulse ring around player when holding X/V
        const r = attract
          ? 44 - ((sim.worldTime * 48) % 24)
          : 22 + ((sim.worldTime * 48) % 24);
        c.strokeStyle = magCol;
        c.globalAlpha = 0.45;
        c.lineWidth = 2;
        c.beginPath();
        c.arc(p.x, p.y, r, 0, Math.PI * 2);
        c.stroke();
      }
      c.restore();
    }

    for (const ai of sim.afterimages) {
      this.drawRobot7Parts(c, sim, theme, ai.x, ai.y, ai.facing, ai.flip, ai.tilt, true, ai.alpha, ai.tint);
    }
    if (sim.victoryAscension) {
      const va = sim.victoryAscension;
      const u = clamp(va.timer / Math.max(0.01, va.dur), 0, 1);
      const px = sim.exitPoint.x;
      const py = sim.exitPoint.y - 52;
      c.save();
      c.strokeStyle = theme.accent;
      c.globalAlpha = 0.85 * (1 - u * 0.4);
      c.lineWidth = 2.6;
      c.beginPath();
      c.arc(px, py, 36 * (1 - u * 0.7), u * 8, u * 8 + Math.PI * 1.5);
      c.stroke();
      c.translate(p.x, p.y);
      const sc = Math.max(0.15, 1 - u * 0.82);
      c.scale(sc, sc);
      c.rotate(u * Math.PI * 3.5);
      c.translate(-p.x, -p.y);
      this.drawRobot7Parts(c, sim, theme, p.x, p.y, p.facing, p.visualFlip, p.tiltAngle, false, 1 - u * 0.3);
      c.restore();
    } else if (!sim.celesteRespawn) {
      this.drawRobot7Parts(c, sim, theme, p.x, p.y, p.facing, p.visualFlip, p.tiltAngle, false, 1);
    } else {
      // Signature Celeste 8-Orb Radial Scatter (burst) -> Implosion Reassembly (reform)
      const cr = sim.celesteRespawn;
      const frac = clamp(cr.timer / Math.max(0.01, cr.duration), 0, 1);
      const easeOut = 1 - (1 - frac) * (1 - frac);
      const ox = cr.phase === 'burst' ? cr.deathX : cr.targetX;
      const oy = cr.phase === 'burst' ? cr.deathY : cr.targetY;
      const rad = cr.phase === 'burst' ? 6 + easeOut * 118 : 108 * (1 - easeOut);
      const orbColor = cr.phase === 'burst' ? '#ff5ca8' : '#38f9d7';

      c.save();
      if (cr.phase === 'reform' && frac > 0.55) {
        c.globalAlpha = (frac - 0.55) / 0.45;
        this.drawRobot7Parts(c, sim, theme, ox, oy, p.facing, cr.targetGravDir, 0, false, c.globalAlpha);
      }
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4 + (cr.phase === 'burst' ? frac * 1.15 : (1 - frac) * 1.85);
        const bx = ox + Math.cos(ang) * rad;
        const by = oy + Math.sin(ang) * rad;
        const sz = cr.phase === 'burst' ? 11 * (1 - frac * 0.45) : 5 + easeOut * 5.5;
        c.globalAlpha = cr.phase === 'burst' ? 0.92 * (1 - frac * 0.35) : 0.95;
        c.fillStyle = orbColor;
        c.beginPath();
        c.arc(bx, by, sz, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#ffffff';
        c.beginPath();
        c.arc(bx, by, sz * 0.48, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

    // BotW Fast-Travel Arrival Cyan/Gold Sheikah Pillar
    if (sim.botwWarpTimer > 0) {
      const wf = clamp(sim.botwWarpTimer / 0.65, 0, 1);
      c.save();
      const wg = c.createLinearGradient(0, p.y - 180, 0, p.y + 32);
      wg.addColorStop(0, 'rgba(56, 249, 215, 0)');
      wg.addColorStop(0.6, `rgba(56, 249, 215, ${(0.35 * wf).toFixed(3)})`);
      wg.addColorStop(1, `rgba(255, 224, 130, ${(0.45 * wf).toFixed(3)})`);
      c.fillStyle = wg;
      c.fillRect(p.x - 24 * wf, p.y - 180, 48 * wf, 212);
      c.strokeStyle = '#38f9d7';
      c.globalAlpha = wf * 0.8;
      c.lineWidth = 2;
      c.beginPath();
      c.ellipse(p.x, p.y + 18 - (1 - wf) * 60, 26, 7, 0, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }

    // 10b. Magnetic Conduit Carry Cradle & Holographic Grid-Snap Ghost
    if (p.carriedTube) {
      this.drawCarriedTubeAndGhost(c, sim, theme);
    }

    // 10c. Neural Hack [H] World Overlays (Cyan Windows, [H] HACK Target Lock, Tether, Battery Arc, Stun Sparks)
    this.drawNeuralHackWorldFX(c, sim);

    // 11. Shockwaves, Water Splashes, Switch Link Pulses, Portal Warp, Tumbling Debris, Multi-Shape Particles & Floating Text
    for (const sw of sim.shockwaves) {
      c.save();
      c.globalAlpha = sw.alpha;
      c.strokeStyle = sw.color;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
    for (const ws of sim.waterSplashes) {
      c.save();
      c.globalAlpha = ws.alpha;
      c.strokeStyle = ws.color;
      c.lineWidth = 2.4;
      c.beginPath();
      c.ellipse(ws.x, ws.y, ws.r, ws.r * 0.34, 0, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
    for (const lp of sim.switchLinkPulses) {
      const u = clamp(lp.t / Math.max(0.01, lp.dur), 0, 1);
      const fade = 1 - u;
      const lx = lp.x0 + (lp.x1 - lp.x0) * u;
      const ly = lp.y0 + (lp.y1 - lp.y0) * u;
      c.save();
      c.strokeStyle = lp.color;
      c.globalAlpha = 0.55 * fade;
      c.lineWidth = 2;
      c.setLineDash([7, 5]);
      c.beginPath();
      c.moveTo(lp.x0, lp.y0);
      c.lineTo(lp.x1, lp.y1);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = '#ffffff';
      c.globalAlpha = 0.95 * fade;
      c.beginPath();
      c.arc(lx, ly, 4.5, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    if (sim.portalWarpAnim) {
      const pw = sim.portalWarpAnim;
      const u = clamp(pw.timer / Math.max(0.01, pw.dur), 0, 1);
      const rad = pw.kind === 'in' ? 34 * (1 - u) : 8 + u * 34;
      c.save();
      c.strokeStyle = pw.color;
      c.globalAlpha = 1 - u * 0.85;
      c.lineWidth = 3.2;
      c.beginPath();
      c.arc(pw.x, pw.y, rad, 0, Math.PI * 2);
      c.stroke();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(pw.x, pw.y, Math.max(2, rad * 0.62), 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
    for (const db of sim.enemyDebris) {
      const alpha = clamp(db.life / Math.max(0.01, db.maxLife), 0, 1);
      c.save();
      c.globalAlpha = alpha;
      c.translate(db.x, db.y);
      c.rotate(db.rot);
      c.fillStyle = db.color;
      c.strokeStyle = '#090e1c';
      c.lineWidth = 1.1;
      c.fillRect(-db.w * 0.5, -db.h * 0.5, db.w, db.h);
      c.strokeRect(-db.w * 0.5, -db.h * 0.5, db.w, db.h);
      c.restore();
    }
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const pt = sim.particles[i];
      if (!pt.active) continue;
      const ratio = clamp(pt.life / pt.maxLife, 0, 1);
      c.save();
      c.globalAlpha = ratio;
      if (pt.kind === 'spark') {
        const ang = Math.atan2(pt.vy, pt.vx);
        const len = Math.max(pt.size * 1.4, Math.min(20, Math.hypot(pt.vx, pt.vy) * 0.045));
        c.translate(pt.x, pt.y);
        c.rotate(ang);
        c.strokeStyle = pt.color;
        c.lineWidth = Math.max(1.2, pt.size * 0.65);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(-len * 0.6, 0);
        c.lineTo(len * 0.6, 0);
        c.stroke();
        c.strokeStyle = '#ffffff';
        c.lineWidth = Math.max(0.7, pt.size * 0.25);
        c.stroke();
      } else if (pt.kind === 'circle') {
        c.fillStyle = pt.color;
        c.beginPath();
        c.arc(pt.x, pt.y, pt.size * (0.5 + 0.5 * ratio), 0, Math.PI * 2);
        c.fill();
      } else if (pt.kind === 'bubble') {
        const br = pt.size * (0.7 + 0.35 * (1 - ratio));
        c.strokeStyle = pt.color;
        c.lineWidth = 1.3;
        c.beginPath();
        c.arc(pt.x, pt.y, br, 0, Math.PI * 2);
        c.stroke();
        c.fillStyle = '#ffffff';
        c.beginPath();
        c.arc(pt.x - br * 0.32, pt.y - br * 0.32, Math.max(0.7, br * 0.28), 0, Math.PI * 2);
        c.fill();
      } else if (pt.kind === 'smoke') {
        const sr = pt.size * (0.85 + 0.9 * (1 - ratio));
        c.globalAlpha = ratio * 0.55;
        c.fillStyle = pt.color;
        c.beginPath();
        c.arc(pt.x, pt.y, sr, 0, Math.PI * 2);
        c.fill();
      } else if (pt.kind === 'shard') {
        c.translate(pt.x, pt.y);
        c.rotate(pt.rot);
        c.fillStyle = pt.color;
        const s = pt.size * 0.85;
        c.beginPath();
        c.moveTo(0, -s);
        c.lineTo(s * 0.75, 0);
        c.lineTo(0, s);
        c.lineTo(-s * 0.75, 0);
        c.closePath();
        c.fill();
      } else if (pt.kind === 'droplet') {
        const ang = Math.atan2(pt.vy, pt.vx) - Math.PI * 0.5;
        c.translate(pt.x, pt.y);
        c.rotate(ang);
        c.fillStyle = pt.color;
        c.beginPath();
        c.ellipse(0, 0, pt.size * 0.48, pt.size * 0.95, 0, 0, Math.PI * 2);
        c.fill();
      } else {
        c.fillStyle = pt.color;
        c.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
      }
      c.restore();
    }
    for (const cb of sim.crackBreakAnims) {
      const alpha = clamp(cb.life / cb.maxLife, 0, 1);
      c.save();
      c.globalAlpha = alpha;
      c.translate(cb.x, cb.y);
      c.rotate(cb.rot);
      c.fillStyle = cb.color;
      c.strokeStyle = '#18223d';
      c.lineWidth = 1.2;
      const hs = cb.size * 0.5;
      c.fillRect(-hs, -hs * 0.75, cb.size, cb.size * 0.75);
      c.strokeRect(-hs, -hs * 0.75, cb.size, cb.size * 0.75);
      c.restore();
    }
    for (const ft of sim.floatingTexts) {
      const ratio = clamp(ft.life / Math.max(0.01, ft.maxLife), 0, 1);
      const pop = ft.life > ft.maxLife * 0.78 ? 1 + (1 - (ft.maxLife - ft.life) / (ft.maxLife * 0.22)) * 0.24 : 1;
      c.save();
      c.globalAlpha = Math.min(1, ratio * 1.45);
      c.translate(ft.x, ft.y);
      c.scale(ft.scale * pop, ft.scale * pop);
      c.font = '800 12.5px "JetBrains Mono", monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 3.2;
      c.strokeStyle = 'rgba(4, 7, 18, 0.92)';
      c.strokeText(ft.text, 0, 0);
      c.fillStyle = ft.color;
      c.fillText(ft.text, 0, 0);
      c.restore();
    }
    c.globalAlpha = 1;
  }

  private drawNeuralHackWorldFX(c: CanvasRenderingContext2D, sim: GameSimulation): void {
    const p = sim.player;
    const t = sim.worldTime;

    // 0. Hacked Parasite P-06 temporary injected power nodes (glowing cyan conduit surge ring)
    if (sim.hackPowerNodes.size > 0) {
      for (const [idx, rem] of sim.hackPowerNodes.entries()) {
        const col = idx % sim.level.cols;
        const row = (idx - col) / sim.level.cols;
        const cx = (col + 0.5) * TILE_SIZE;
        const cy = (row + 0.5) * TILE_SIZE;
        const frac = clamp(rem / 6.5, 0, 1);
        c.save();
        c.translate(cx, cy);
        c.strokeStyle = '#38f9d7';
        c.globalAlpha = 0.55 + 0.3 * Math.sin(t * 11 + idx);
        c.lineWidth = 2.4;
        c.beginPath();
        c.arc(0, 0, 18, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac);
        c.stroke();
        c.globalAlpha = 0.16;
        c.fillStyle = '#38f9d7';
        c.beginPath();
        c.arc(0, 0, 15, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    }

    // 0b. Hacked Lens L-14 Refracted Cyan Prism Beams (multi-bounce laser with bright white-cyan core)
    for (const beam of sim.hackBeams) {
      const alpha = clamp(beam.life / Math.max(0.01, beam.maxLife), 0, 1);
      c.save();
      c.lineCap = 'round';
      for (const seg of beam.segments) {
        // Outer cyan aura
        c.strokeStyle = '#38f9d7';
        c.globalAlpha = alpha * 0.42;
        c.lineWidth = 14 * alpha + 3;
        c.beginPath();
        c.moveTo(seg.x1, seg.y1);
        c.lineTo(seg.x2, seg.y2);
        c.stroke();
        // Crisp inner core
        c.strokeStyle = '#e8fffb';
        c.globalAlpha = alpha * 0.96;
        c.lineWidth = 4.2 * alpha + 1.2;
        c.beginPath();
        c.moveTo(seg.x1, seg.y1);
        c.lineTo(seg.x2, seg.y2);
        c.stroke();
        // Bounce refraction diamond spark at endpoint
        c.fillStyle = '#38f9d7';
        c.globalAlpha = alpha * 0.9;
        c.beginPath();
        c.arc(seg.x2, seg.y2, 6 * alpha + 2, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

    // 1. Deployed SH-05 Aegis Bulwarks, Stunned enemies & Cyan Sync Window Pulse on hackable units
    for (const e of sim.enemies) {
      if (!e.alive) continue;

      // Deployed Friendly Shield SH-05 Aegis Bulwark (14s persistent cover + mirror wall + armored top deck!)
      if (e.kind === 'shield' && e.shieldBulwarkTimer > 0 && sim.hackedEnemyId !== e.id) {
        const frac = clamp(e.shieldBulwarkTimer / 14.0, 0, 1);
        const pulse = 0.72 + 0.25 * Math.sin(t * 7);
        c.save();
        c.translate(e.x, e.y);
        // Armored cyan top-deck platform bar (shows Nova can stand & jump on it!)
        c.fillStyle = 'rgba(10, 34, 48, 0.92)';
        c.fillRect(-29, -27, 58, 6);
        c.strokeStyle = '#38f9d7';
        c.globalAlpha = 0.95;
        c.lineWidth = 2;
        c.strokeRect(-29, -27, 58, 6);
        // Bright cyan Holographic Aegis Mirror Barrier wall in front
        const wx = e.facing * 24;
        c.strokeStyle = '#38f9d7';
        c.globalAlpha = 0.36 * pulse;
        c.lineWidth = 10;
        c.beginPath();
        c.moveTo(wx, -26);
        c.lineTo(wx, 22);
        c.stroke();
        c.strokeStyle = '#e8fffb';
        c.globalAlpha = 0.92;
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(wx, -26);
        c.lineTo(wx, 22);
        c.stroke();
        // Radial 14s bulwark timer ring & crisp AEGIS tag
        c.strokeStyle = frac < 0.2 ? '#ffb703' : '#38f9d7';
        c.globalAlpha = 0.8;
        c.lineWidth = 2.2;
        c.beginPath();
        c.arc(0, 0, 34, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac);
        c.stroke();
        c.fillStyle = 'rgba(6, 20, 34, 0.92)';
        c.fillRect(-24, -46, 48, 14);
        c.strokeStyle = '#38f9d7';
        c.lineWidth = 1.2;
        c.strokeRect(-24, -46, 48, 14);
        c.fillStyle = '#8affef';
        c.font = 'bold 9px "JetBrains Mono", monospace';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('AEGIS', 0, -39);
        c.restore();
        continue;
      }

      if (e.hackStunTimer > 0) {
        const frac = clamp(e.hackStunTimer / 2.5, 0, 1);
        c.save();
        c.translate(e.x, e.y);
        // Subtle overload stun arc
        c.strokeStyle = '#ffd166';
        c.globalAlpha = 0.85;
        c.lineWidth = 2.6;
        c.beginPath();
        c.arc(0, 0, 32, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac);
        c.stroke();
        // 3 orbiting cyan-amber static sparks
        for (let i = 0; i < 3; i++) {
          const a = t * 6.5 + (i * Math.PI * 2) / 3;
          const sx = Math.cos(a) * 24;
          const sy = -22 + Math.sin(a * 1.4) * 5;
          c.fillStyle = i % 2 === 0 ? '#38f9d7' : '#ffd166';
          c.beginPath();
          c.arc(sx, sy, 2.8, 0, Math.PI * 2);
          c.fill();
        }
        c.fillStyle = '#091024';
        c.fillRect(-20, -45, 40, 14);
        c.strokeStyle = '#ffd166';
        c.lineWidth = 1.2;
        c.strokeRect(-20, -45, 40, 14);
        c.fillStyle = '#ffd166';
        c.font = 'bold 9px "JetBrains Mono", monospace';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('STUN', 0, -38);
        c.restore();
        continue;
      }

      // Periodic / active Cyan Sync Window ring on basic hackable units when Hacking is enabled
      if (
        sim.level.abilities.hacking &&
        sim.hackedEnemyId !== e.id &&
        sim.isEnemyHackable(e)
      ) {
        const pulse = 0.55 + 0.35 * Math.sin(t * 9);
        c.save();
        c.translate(e.x, e.y);
        c.strokeStyle = '#38f9d7';
        c.globalAlpha = pulse * 0.65;
        c.lineWidth = 2;
        c.setLineDash([7, 5]);
        c.beginPath();
        c.arc(0, 0, e.radius + 10 + Math.sin(t * 7) * 2, t * 2.2, t * 2.2 + Math.PI * 2);
        c.stroke();
        c.setLineDash([]);
        c.restore();
      }
    }

    // 2. Diegetic [H] HACK Target Lock Bracket + faint sync line on nearest hackable candidate
    if (sim.hackedEnemyId === null && sim.hackCandidateId !== null) {
      const cand = sim.enemies.find((en) => en.id === sim.hackCandidateId && en.alive);
      if (cand) {
        const pulse = Math.sin(t * 10) * 2.5;
        const r = cand.radius + 16 + pulse;
        const arm = 9;
        c.save();
        // Faint dashed sync-preview filament from Nova to target
        c.strokeStyle = '#38f9d7';
        c.globalAlpha = 0.32;
        c.lineWidth = 1.6;
        c.setLineDash([6, 6]);
        c.lineDashOffset = -t * 70;
        c.beginPath();
        c.moveTo(p.x, p.y - 6);
        c.lineTo(cand.x, cand.y);
        c.stroke();
        c.setLineDash([]);

        // 4 crisp corner target brackets
        c.translate(cand.x, cand.y);
        c.globalAlpha = 0.95;
        c.strokeStyle = '#38f9d7';
        c.lineWidth = 2.4;
        const corners: Array<[number, number]> = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ];
        for (const [cx, cy] of corners) {
          c.beginPath();
          c.moveTo(cx * r, cy * (r - arm));
          c.lineTo(cx * r, cy * r);
          c.lineTo(cx * (r - arm), cy * r);
          c.stroke();
        }

        // Diegetic [H] HACK tag above target
        const tagY = -r - 18;
        c.fillStyle = 'rgba(7, 16, 32, 0.92)';
        c.fillRect(-31, tagY - 8, 62, 16);
        c.strokeStyle = '#38f9d7';
        c.lineWidth = 1.4;
        c.strokeRect(-31, tagY - 8, 62, 16);
        c.fillStyle = '#e6fffb';
        c.font = 'bold 10px "JetBrains Mono", monospace';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('[H] HACK', 0, tagY + 0.5);
        c.restore();
      }
    }

    // 3. Active Neural Link: Nova Trance Halo, Curved Cyan Tether, & Controlled Unit Circular Battery Arc
    if (sim.hackedEnemyId !== null) {
      const controlled = sim.enemies.find((en) => en.id === sim.hackedEnemyId && en.alive);
      if (controlled) {
        const danger = sim.hackBodyDanger;
        const linkColor = danger ? (Math.sin(t * 22) > 0 ? '#ff3e7f' : '#ffb703') : '#38f9d7';
        const batRatio = clamp(sim.hackBattery / Math.max(0.01, sim.hackMaxBattery), 0, 1);
        const batColor = batRatio < 0.18 ? '#ff3e7f' : batRatio < 0.35 ? '#ffb703' : '#38f9d7';

        // 3a. Nova's Neural Trance Halo (around idle vulnerable body)
        c.save();
        c.translate(p.x, p.y);
        c.strokeStyle = danger ? '#ff3e7f' : '#38f9d7';
        c.globalAlpha = danger ? 0.9 : 0.72;
        c.lineWidth = 2.2;
        c.setLineDash([8, 5]);
        c.beginPath();
        c.arc(0, 0, 31, t * 2.4, t * 2.4 + Math.PI * 2);
        c.stroke();
        c.setLineDash([]);
        c.globalAlpha = 0.22;
        c.fillStyle = danger ? '#ff3e7f' : '#38f9d7';
        c.beginPath();
        c.arc(0, 0, 26, 0, Math.PI * 2);
        c.fill();
        // Clear body tag above Nova
        c.globalAlpha = 0.95;
        const bTagW = danger ? 72 : 52;
        c.fillStyle = danger ? 'rgba(48, 8, 22, 0.94)' : 'rgba(8, 16, 34, 0.9)';
        c.fillRect(-bTagW * 0.5, -49, bTagW, 15);
        c.strokeStyle = danger ? '#ff3e7f' : '#38f9d7';
        c.lineWidth = 1.3;
        c.strokeRect(-bTagW * 0.5, -49, bTagW, 15);
        c.fillStyle = danger ? '#ffd4e4' : '#8affc8';
        c.font = 'bold 9px "JetBrains Mono", monospace';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(danger ? '! DANGER !' : 'BODY', 0, -41.5);
        c.restore();

        // 3a-extra. Live cyan aim sightline for hacked Turret T-03, Drone D-02, Coil W-15, Magnet M-11 vortex & Lens L-14 2-bounce preview
        if (controlled.kind === 'turret' || controlled.kind === 'drone' || controlled.kind === 'coil') {
          const ang = controlled.kind === 'coil' ? controlled.strikeAngle : controlled.aimAngle;
          const len = controlled.kind === 'turret' ? 320 : 190;
          const aimX = controlled.x + Math.cos(ang) * len;
          const aimY = controlled.y + Math.sin(ang) * len;
          c.save();
          c.strokeStyle = '#38f9d7';
          c.globalAlpha = 0.48;
          c.lineWidth = 1.8;
          c.setLineDash([8, 6]);
          c.lineDashOffset = -t * 90;
          c.beginPath();
          c.moveTo(controlled.x + Math.cos(ang) * 24, controlled.y + Math.sin(ang) * 24);
          c.lineTo(aimX, aimY);
          c.stroke();
          c.setLineDash([]);
          c.restore();
        } else if (controlled.kind === 'lens' && controlled.state !== 'fire') {
          const prevSegs = sim.previewPrismBeam(controlled.x, controlled.y, controlled.aimAngle);
          c.save();
          c.strokeStyle = '#38f9d7';
          c.globalAlpha = 0.44;
          c.lineWidth = 1.8;
          c.setLineDash([7, 6]);
          c.lineDashOffset = -t * 85;
          for (const seg of prevSegs) {
            c.beginPath();
            c.moveTo(seg.x1, seg.y1);
            c.lineTo(seg.x2, seg.y2);
            c.stroke();
          }
          c.setLineDash([]);
          c.restore();
        } else if (controlled.kind === 'magnet' && (Math.abs(controlled.shellOpen) > 1.5 || controlled.timer > 0)) {
          const pulling = controlled.shellOpen < 0;
          c.save();
          c.strokeStyle = '#38f9d7';
          c.lineWidth = 2;
          for (let ri = 0; ri < 2; ri++) {
            const phase = (t * 2.4 + ri * 0.5) % 1;
            const rad = pulling ? 180 * (1 - phase) + 22 : 24 + 180 * phase;
            c.globalAlpha = 0.55 * Math.sin(phase * Math.PI);
            c.beginPath();
            c.arc(controlled.x, controlled.y, rad, 0, Math.PI * 2);
            c.stroke();
          }
          c.restore();
        } else if (controlled.kind === 'shield' && controlled.shieldParryTimer > 0) {
          // Bright cyan Aegis Mirror Parry arc showing active projectile reflection window
          const pa = clamp(controlled.shieldParryTimer / 0.5, 0, 1);
          c.save();
          c.translate(controlled.x + controlled.facing * 20, controlled.y);
          c.strokeStyle = '#e8fffb';
          c.globalAlpha = 0.85 * pa;
          c.lineWidth = 4;
          c.beginPath();
          c.arc(0, 0, 32, controlled.facing > 0 ? -1.1 : Math.PI - 1.1, controlled.facing > 0 ? 1.1 : Math.PI + 1.1);
          c.stroke();
          c.strokeStyle = '#38f9d7';
          c.globalAlpha = 0.45 * pa;
          c.lineWidth = 10;
          c.stroke();
          c.restore();
        } else if (controlled.kind === 'glaive' && controlled.glaiveCharge > 0) {
          // Live curved cyan distance-preview arc while holding [Shift] to charge boomerang range!
          const ch = clamp(controlled.glaiveCharge, 0, 1);
          const dist = 155 + ch * 405;
          const curveSign = controlled.surface > 0 ? -1 : 1;
          const worldW = sim.level.cols * TILE_SIZE;
          const worldH = sim.level.rows * TILE_SIZE;
          const apexX = clamp(controlled.x + controlled.facing * dist, TILE_SIZE + 36, worldW - TILE_SIZE - 36);
          const apexY = clamp(controlled.y + curveSign * 26, TILE_SIZE + 36, worldH - TILE_SIZE - 36);
          const ctrlX = (controlled.x + apexX) * 0.52;
          const ctrlY = clamp((controlled.y + apexY) * 0.5 + curveSign * (82 + ch * 54), TILE_SIZE + 30, worldH - TILE_SIZE - 30);
          c.save();
          c.strokeStyle = '#38f9d7';
          c.globalAlpha = 0.65;
          c.lineWidth = 2.2;
          c.setLineDash([7, 6]);
          c.lineDashOffset = -t * 95;
          c.beginPath();
          c.moveTo(controlled.x, controlled.y);
          c.quadraticCurveTo(ctrlX, ctrlY, apexX, apexY);
          c.stroke();
          c.setLineDash([]);
          // Apex distance marker diamond
          c.translate(apexX, apexY);
          c.fillStyle = '#38f9d7';
          c.globalAlpha = 0.85;
          c.beginPath();
          c.moveTo(0, -7);
          c.lineTo(7, 0);
          c.lineTo(0, 7);
          c.lineTo(-7, 0);
          c.closePath();
          c.fill();
          c.restore();
          // Compact charge gauge under Glaive
          c.save();
          c.fillStyle = 'rgba(7, 18, 32, 0.9)';
          c.fillRect(controlled.x - 24, controlled.y + 28, 48, 6);
          c.fillStyle = ch > 0.8 ? '#8affef' : '#38f9d7';
          c.fillRect(controlled.x - 23, controlled.y + 29, 46 * ch, 4);
          c.restore();
        }

        // 3b. Brief 0.85s connection tether flash on hijack (or red alert if Nova's body is in danger), then clean screen!
        const ex = controlled.x;
        const ey = controlled.y;
        const tetherAlpha = danger ? 0.9 : clamp(sim.hackLinkVisualTimer / 0.85, 0, 1);
        if (tetherAlpha > 0.02) {
          const sx = p.x;
          const sy = p.y - 6;
          const dx = ex - sx;
          const dy = ey - sy;
          const dist = Math.max(1, Math.hypot(dx, dy));
          const nx = -dy / dist;
          const ny = dx / dist;
          const mx = (sx + ex) * 0.5;
          const my = (sy + ey) * 0.5;
          const sway = Math.sin(t * 5.2) * Math.min(28, dist * 0.12);

          c.save();
          c.lineCap = 'round';
          // Soft wide glow strand
          c.strokeStyle = linkColor;
          c.globalAlpha = 0.22 * tetherAlpha;
          c.lineWidth = 10;
          c.beginPath();
          c.moveTo(sx, sy);
          c.quadraticCurveTo(mx + nx * sway, my + ny * sway, ex, ey);
          c.stroke();

          // Primary dashed neural filament
          c.globalAlpha = 0.88 * tetherAlpha;
          c.lineWidth = 2.4;
          c.setLineDash([12, 7]);
          c.lineDashOffset = -t * 140;
          c.beginPath();
          c.moveTo(sx, sy);
          c.quadraticCurveTo(mx + nx * sway, my + ny * sway, ex, ey);
          c.stroke();
          c.setLineDash([]);

          // 5 streaming white-cyan data packets along quadratic Bezier curve
          for (let i = 0; i < 5; i++) {
            const u = (t * 1.15 + i * 0.2) % 1;
            const inv = 1 - u;
            const qx = inv * inv * sx + 2 * inv * u * (mx + nx * sway) + u * u * ex;
            const qy = inv * inv * sy + 2 * inv * u * (my + ny * sway) + u * u * ey;
            c.globalAlpha = 0.9 * tetherAlpha * Math.sin(u * Math.PI);
            c.fillStyle = '#ffffff';
            c.beginPath();
            c.arc(qx, qy, 3.1, 0, Math.PI * 2);
            c.fill();
          }
          c.restore();
        }

        // 3c. Controlled Enemy Friendly Cyan Aura & Circular Battery Depletion Arc
        c.save();
        c.translate(ex, ey);
        const ringR = controlled.radius + 17;
        // Background track
        c.strokeStyle = 'rgba(10, 22, 42, 0.72)';
        c.lineWidth = 5;
        c.beginPath();
        c.arc(0, 0, ringR, 0, Math.PI * 2);
        c.stroke();
        // Remaining battery arc
        c.strokeStyle = batColor;
        c.lineWidth = 3.4;
        c.lineCap = 'round';
        c.beginPath();
        c.arc(0, 0, ringR, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * batRatio);
        c.stroke();
        // Subtle inner friendly ring
        c.strokeStyle = '#38f9d7';
        c.globalAlpha = 0.45;
        c.lineWidth = 1.4;
        c.beginPath();
        c.arc(0, 0, ringR - 6, 0, Math.PI * 2);
        c.stroke();
        c.restore();
      }
    }
  }

  private drawNeuralHackScreenHUD(
    c: CanvasRenderingContext2D,
    sim: GameSimulation,
    camX: number,
    camY: number,
    viewW: number,
    viewH: number
  ): void {
    const t = sim.worldTime;
    const danger = sim.hackBodyDanger;
    const frameCol = danger ? '#ff3e7f' : '#38f9d7';

    // Subtle viewport corner framing (signals neural remote perspective)
    c.save();
    c.strokeStyle = frameCol;
    c.globalAlpha = danger ? 0.45 + 0.35 * Math.abs(Math.sin(t * 14)) : 0.32;
    c.lineWidth = danger ? 3.5 : 2.2;
    const pad = 12;
    const len = 28;
    const corners: Array<[number, number, number, number]> = [
      [pad, pad, 1, 1],
      [viewW - pad, pad, -1, 1],
      [viewW - pad, viewH - pad, -1, -1],
      [pad, viewH - pad, 1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      c.beginPath();
      c.moveTo(cx, cy + dy * len);
      c.lineTo(cx, cy);
      c.lineTo(cx + dx * len, cy);
      c.stroke();
    }

    // Off-screen (or Danger) Directional Indicator pointing back to Nova's vulnerable body!
    const bx = sim.player.x - camX;
    const by = sim.player.y - camY;
    const offScreen = bx < 36 || bx > viewW - 36 || by < 36 || by > viewH - 36;
    if (offScreen || danger) {
      const margin = 52;
      const clampedX = clamp(bx, margin, viewW - margin);
      const clampedY = clamp(by, margin + 44, viewH - margin - 44);
      const ang = Math.atan2(by - clampedY, bx - clampedX);
      const badgeCol = danger ? '#ff3e7f' : '#38f9d7';

      c.translate(clampedX, clampedY);
      c.globalAlpha = 0.96;
      // Directional chevron arrow
      if (offScreen) {
        c.save();
        c.rotate(ang);
        c.fillStyle = badgeCol;
        c.beginPath();
        c.moveTo(22, 0);
        c.lineTo(9, -8);
        c.lineTo(12, 0);
        c.lineTo(9, 8);
        c.closePath();
        c.fill();
        c.restore();
      }
      // Crisp text label (non-hue-only affordance)
      const label = danger ? 'BODY ALERT!' : 'NOVA BODY';
      const w = danger ? 86 : 74;
      c.fillStyle = danger ? 'rgba(42, 7, 20, 0.92)' : 'rgba(8, 16, 34, 0.9)';
      c.fillRect(-w * 0.5, -12, w, 24);
      c.strokeStyle = badgeCol;
      c.lineWidth = 1.8;
      c.strokeRect(-w * 0.5, -12, w, 24);
      c.fillStyle = danger ? '#ffe0ec' : '#e6fffb';
      c.font = 'bold 10px "JetBrains Mono", monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(label, 0, 0.5);
    }
    c.restore();
  }

  private drawElectricTubeCell(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    wt: WireType,
    rot: Rotation,
    powered: boolean,
    worldTime: number,
    theme: ZoneTheme,
    showRotatePrompt: boolean
  ): void {
    const mask =
      wt === WireType.TUBE_STRAIGHT
        ? rot % 2 === 0
          ? PORT_L | PORT_R
          : PORT_U | PORT_D
        : wt === WireType.TUBE_ELBOW
        ? rot === 0
          ? PORT_U | PORT_R
          : rot === 1
          ? PORT_R | PORT_D
          : rot === 2
          ? PORT_D | PORT_L
          : PORT_L | PORT_U
        : rot === 0
        ? PORT_L | PORT_U | PORT_R
        : rot === 1
        ? PORT_U | PORT_R | PORT_D
        : rot === 2
        ? PORT_R | PORT_D | PORT_L
        : PORT_D | PORT_L | PORT_U;

    const dirs: Array<[number, number, number]> = [
      [0, -1, PORT_U],
      [1, 0, PORT_R],
      [0, 1, PORT_D],
      [-1, 0, PORT_L],
    ];
    const openDirs = dirs.filter(([, , bit]) => (mask & bit) !== 0);

    const traceTubePath = () => {
      c.beginPath();
      if (wt === WireType.TUBE_STRAIGHT) {
        if (rot % 2 === 0) {
          c.moveTo(cx - 32, cy);
          c.lineTo(cx + 32, cy);
        } else {
          c.moveTo(cx, cy - 32);
          c.lineTo(cx, cy + 32);
        }
      } else if (wt === WireType.TUBE_ELBOW && openDirs.length === 2) {
        const [dx0, dy0] = openDirs[0];
        const [dx1, dy1] = openDirs[1];
        c.moveTo(cx + dx0 * 32, cy + dy0 * 32);
        c.quadraticCurveTo(cx, cy, cx + dx1 * 32, cy + dy1 * 32);
      } else {
        for (const [dx, dy] of openDirs) {
          c.moveTo(cx, cy);
          c.lineTo(cx + dx * 32, cy + dy * 32);
        }
      }
    };

    c.save();
    c.lineCap = 'butt';
    c.lineJoin = 'round';

    // 1. Heavy anodized outer steel jacket
    c.strokeStyle = '#111830';
    c.lineWidth = 20;
    traceTubePath();
    c.stroke();

    // 2. Metallic rim bevel
    c.strokeStyle = '#334473';
    c.lineWidth = 16.5;
    traceTubePath();
    c.stroke();

    // 3. Translucent borosilicate glass chamber
    c.strokeStyle = powered ? 'rgba(18, 44, 58, 0.96)' : '#0c1328';
    c.lineWidth = 12.5;
    traceTubePath();
    c.stroke();

    // 4. Inner electric core (glowing animated plasma vs dim copper filament)
    if (powered) {
      c.strokeStyle = theme.accent;
      c.globalAlpha = 0.42;
      c.lineWidth = 9.5;
      traceTubePath();
      c.stroke();

      c.globalAlpha = 0.95;
      c.strokeStyle = theme.accent;
      c.lineWidth = 4.6;
      traceTubePath();
      c.stroke();

      // White-hot high-voltage plasma filament
      c.strokeStyle = '#f0fffc';
      c.lineWidth = 1.9;
      c.setLineDash([7, 5]);
      c.lineDashOffset = -worldTime * 48;
      traceTubePath();
      c.stroke();
      c.setLineDash([]);
    } else {
      c.strokeStyle = '#364575';
      c.lineWidth = 2.6;
      c.setLineDash([4, 4]);
      traceTubePath();
      c.stroke();
      c.setLineDash([]);
    }

    // 5. Subtle glass specular highlight
    c.save();
    c.translate(-1.5, -2);
    c.strokeStyle = 'rgba(215, 240, 255, 0.24)';
    c.lineWidth = 1.8;
    traceTubePath();
    c.stroke();
    c.restore();

    // 6. Central rotary coupling collar (signals rotatable mechanical junction!)
    c.fillStyle = '#192242';
    c.strokeStyle = powered ? theme.accent : '#4a5c91';
    c.lineWidth = 1.8;
    c.beginPath();
    c.arc(cx, cy, wt === WireType.TUBE_TEE ? 9.5 : 8, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = powered ? '#ffffff' : '#4a5c91';
    c.beginPath();
    c.arc(cx, cy, powered ? 3.2 : 2.2, 0, Math.PI * 2);
    c.fill();

    // 7. Heavy flanged connector cuffs at every open port edge
    for (const [dx, dy] of openDirs) {
      c.save();
      c.translate(cx + dx * 28, cy + dy * 28);
      if (dy !== 0) c.rotate(Math.PI * 0.5);
      c.fillStyle = '#243059';
      c.strokeStyle = powered ? theme.accent : '#51649c';
      c.lineWidth = 1.3;
      c.beginPath();
      c.roundRect(-4, -12, 8, 24, 2);
      c.fill();
      c.stroke();
      // Port status LED pin
      c.fillStyle = powered ? theme.accent : '#ff3e7f';
      c.fillRect(-1.5, -6, 3, 3);
      c.fillRect(-1.5, 3, 3, 3);
      c.restore();

      // Traveling electric orb along powered arm
      if (powered) {
        const orbT = (worldTime * 2.4 + (cx + cy) * 0.01) % 1;
        c.fillStyle = '#ffffff';
        c.beginPath();
        c.arc(cx + dx * 28 * orbT, cy + dy * 28 * orbT, 2.7, 0, Math.PI * 2);
        c.fill();
      }
    }

    // 8. Interactive diegetic [C] ROTATE · [G] MOVE badge when player stands next to tube
    if (showRotatePrompt) {
      const fy = cy - 42 + Math.sin(worldTime * 5) * 2.5;
      c.fillStyle = 'rgba(10, 15, 34, 0.94)';
      c.strokeStyle = '#57d2ff';
      c.lineWidth = 1.5;
      c.beginPath();
      c.roundRect(cx - 72, fy - 11, 144, 22, 6);
      c.fill();
      c.stroke();
      c.fillStyle = '#e6f9ff';
      c.font = '700 10px monospace';
      c.textAlign = 'center';
      c.fillText('[C] ROTATE · [G] MOVE', cx, fy + 3.5);
    }

    c.restore();
  }

  private drawWiringLayer(
    c: CanvasRenderingContext2D,
    tiles: number[][],
    wires: number[][],
    rotations: number[][] | undefined,
    cols: number,
    rows: number,
    powered: Uint8Array,
    activeSwitches: ReadonlySet<number>,
    capacitorCharges: ReadonlyMap<number, number>,
    worldTime: number,
    theme: ZoneTheme,
    nearSwitchIdx: number | null,
    nearTubeIdx: number | null,
    cMin = 0,
    cMax = cols - 1,
    rMin = 0,
    rMax = rows - 1,
    leverAnimMap?: ReadonlyMap<number, number>,
    tubeRotateAnimMap?: ReadonlyMap<number, number>
  ): void {
    const portDirs: Array<[number, number, number, number]> = [
      [1, 0, PORT_R, PORT_L],
      [-1, 0, PORT_L, PORT_R],
      [0, 1, PORT_D, PORT_U],
      [0, -1, PORT_U, PORT_D],
    ];

    const startR = Math.max(0, rMin);
    const endR = Math.min(rows - 1, rMax);
    const startC = Math.max(0, cMin);
    const endC = Math.min(cols - 1, cMax);

    for (let r = startR; r <= endR; r++) {
      for (let col = startC; col <= endC; col++) {
        const wt = wires[r][col];
        if (wt === WireType.NONE || wt === WireType.BRIDGE_NODE) continue;
        const cx = (col + 0.5) * TILE_SIZE;
        const cy = (r + 0.5) * TILE_SIZE;
        const idx = r * cols + col;
        const pow = powered[idx] === 1;

        if (isElectricTube(wt)) {
          const rot = ((rotations?.[r]?.[col] ?? 0) & 3) as Rotation;
          const animAng = tubeRotateAnimMap?.get(idx);
          if (animAng !== undefined) {
            const delta = animAng - rot * Math.PI * 0.5;
            c.save();
            c.translate(cx, cy);
            c.rotate(delta);
            this.drawElectricTubeCell(c, 0, 0, wt, rot, pow, worldTime, theme, nearTubeIdx === idx);
            c.restore();
          } else {
            this.drawElectricTubeCell(
              c,
              cx,
              cy,
              wt,
              rot,
              pow,
              worldTime,
              theme,
              nearTubeIdx === idx
            );
          }
          continue;
        }

        const myMask = getCellPortMask(tiles, wires, rotations, col, r);
        for (const [dx, dy, outBit, inBit] of portDirs) {
          if ((myMask & outBit) === 0) continue;
          const nc = col + dx;
          const nr = r + dy;
          if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
          const nbMask = getCellPortMask(tiles, wires, rotations, nc, nr);
          if ((nbMask & inBit) === 0) continue;

          const tx = cx + dx * 32;
          const ty = cy + dy * 32;
          c.strokeStyle = '#121830';
          c.lineWidth = 10;
          c.beginPath();
          c.moveTo(cx, cy);
          c.lineTo(tx, ty);
          c.stroke();

          c.strokeStyle = pow ? theme.accent : '#323c6e';
          c.lineWidth = pow ? 3.5 : 2;
          c.beginPath();
          c.moveTo(cx, cy);
          c.lineTo(tx, ty);
          c.stroke();

          if (pow) {
            const t = (worldTime * 2.2 + (col + r) * 0.25) % 1;
            c.fillStyle = '#ffffff';
            c.beginPath();
            c.arc(cx + (tx - cx) * t, cy + (ty - cy) * t, 2.5, 0, Math.PI * 2);
            c.fill();
          }
        }

        if (wt === WireType.SOURCE) {
          c.save();
          c.translate(cx, cy);
          c.fillStyle = theme.wallCore;
          c.strokeStyle = theme.wallEdge;
          c.lineWidth = 3;
          c.beginPath();
          c.arc(0, 0, 20, 0, Math.PI * 2);
          c.fill();
          c.stroke();
          c.rotate(worldTime * 2.1);
          c.strokeStyle = theme.accent;
          c.lineWidth = 2.8;
          for (let i = 0; i < 3; i++) {
            c.beginPath();
            c.arc(0, 0, 13, i * 2.09, i * 2.09 + 1.1);
            c.stroke();
          }
          c.fillStyle = '#ffffff';
          c.beginPath();
          c.arc(0, 0, 5.5, 0, Math.PI * 2);
          c.fill();
          c.restore();
        } else if (wt === WireType.CAPACITOR) {
          const charge = capacitorCharges.get(idx) ?? 0;
          const activeSup = charge > 0.01;
          const lowWarn = charge > 0.01 && charge < 0.25 && Math.sin(worldTime * 14) > 0;
          c.save();
          c.translate(cx, cy);
          c.fillStyle = theme.wallCore;
          c.strokeStyle = lowWarn ? '#ffb703' : activeSup ? '#38f9d7' : theme.wallEdge;
          c.lineWidth = activeSup ? 2.8 : 2.2;
          c.beginPath();
          c.roundRect(-20, -22, 40, 44, 6);
          c.fill();
          c.stroke();
          if (activeSup) {
            c.strokeStyle = lowWarn
              ? 'rgba(255, 183, 3, 0.72)'
              : `rgba(56, 249, 215, ${(0.35 + 0.25 * Math.sin(worldTime * 6)).toFixed(2)})`;
            c.lineWidth = 1.4;
            c.beginPath();
            c.roundRect(-24, -26, 48, 52, 8);
            c.stroke();
          }
          const fillH = 34 * clamp(charge, 0, 1);
          c.fillStyle = lowWarn ? '#ffb703' : activeSup ? '#38f9d7' : theme.accent;
          c.fillRect(-12, 17 - fillH, 24, fillH);
          // Rising charge bubbles inside charged fluid
          if (fillH > 6) {
            for (let b = 0; b < 3; b++) {
              const bp = (worldTime * 1.4 + b * 0.33 + idx * 0.1) % 1;
              const bx = -7 + b * 7 + Math.sin(worldTime * 5 + b) * 1.8;
              const by = 15 - bp * Math.max(4, fillH - 3);
              c.fillStyle = 'rgba(255, 255, 255, 0.65)';
              c.beginPath();
              c.arc(bx, by, 1.5, 0, Math.PI * 2);
              c.fill();
            }
          }
          // Subtle inner charge ticks
          c.strokeStyle = 'rgba(8, 14, 30, 0.55)';
          c.lineWidth = 1.2;
          for (const ty of [-6, 4]) {
            c.beginPath();
            c.moveTo(-12, ty);
            c.lineTo(12, ty);
            c.stroke();
          }
          if (nearTubeIdx === idx) {
            const fy = -42 + Math.sin(worldTime * 5) * 2.5;
            c.fillStyle = 'rgba(10, 15, 34, 0.94)';
            c.strokeStyle = '#38f9d7';
            c.lineWidth = 1.5;
            c.beginPath();
            c.roundRect(-48, fy - 11, 96, 22, 6);
            c.fill();
            c.stroke();
            c.fillStyle = '#e6fffb';
            c.font = '700 10px monospace';
            c.textAlign = 'center';
            c.fillText('[G] MOVE', 0, fy + 3.5);
          }
          c.restore();
        } else if (wt === WireType.SWITCH) {
          const isOn = activeSwitches.has(idx);
          const leverLerp = leverAnimMap?.get(idx) ?? (isOn ? 1 : 0);
          const swy = (r + 1) * TILE_SIZE;
          c.save();
          c.translate(cx, swy);
          c.fillStyle = theme.wallCore;
          c.strokeStyle = theme.wallEdge;
          c.lineWidth = 2;
          c.beginPath();
          c.roundRect(-18, -12, 36, 12, 3);
          c.fill();
          c.stroke();
          c.save();
          c.translate(0, -10);
          c.rotate(-0.45 + leverLerp * 0.9);
          c.strokeStyle = '#b4c4f5';
          c.lineWidth = 4;
          c.beginPath();
          c.moveTo(0, 0);
          c.lineTo(0, -24);
          c.stroke();
          c.fillStyle = isOn ? theme.accent : theme.danger;
          c.beginPath();
          c.arc(0, -26, 6, 0, Math.PI * 2);
          c.fill();
          c.restore();

          if (nearSwitchIdx === idx) {
            const fy = -58 + Math.sin(worldTime * 5) * 3;
            c.fillStyle = 'rgba(10, 15, 34, 0.92)';
            c.strokeStyle = theme.accent;
            c.lineWidth = 1.5;
            c.beginPath();
            c.roundRect(-52, fy - 12, 104, 24, 6);
            c.fill();
            c.stroke();
            c.fillStyle = '#effff8';
            c.font = '700 11px monospace';
            c.textAlign = 'center';
            c.fillText(isOn ? '[C] CUT POWER' : '[C] ENERGIZE', 0, fy + 4);
          }
          c.restore();
        }
      }
    }
  }

  /* =========================================================================
     UNIFIED STUDIO ENEMY DISPATCHER (PASS 3 SOLID & PASS 5 EMISSIVE BLOOM)
     Delegates 1-to-1 to enemyRenderer.ts with exact emissiveOnly parity
     ========================================================================= */
  private drawEnemyEntity(
    c: CanvasRenderingContext2D,
    e: EnemyEntity,
    worldTime: number,
    emissiveOnly: boolean,
    alpha = 1
  ): void {
    if (e.kind === 'blinker') {
      if (!emissiveOnly && e.alive && e.state === 'telegraph') {
        const nxt = e.anchors[e.nextAnchorIdx];
        c.save();
        c.strokeStyle = '#e879f9';
        c.globalAlpha = 0.65;
        c.lineWidth = 1.6;
        c.setLineDash([7, 6]);
        c.lineDashOffset = -worldTime * 64;
        c.beginPath();
        c.moveTo(e.x, e.y);
        c.lineTo(nxt.x, nxt.y);
        c.stroke();
        c.setLineDash([]);
        c.restore();
        drawBlinkerB07(c, nxt.x, nxt.y, worldTime, 0, 0.72, true, 0, false);
      }
      drawBlinkerB07(c, e.x, e.y, worldTime, e.vulnTimer, alpha, false, e.hitFlash, emissiveOnly);
    } else if (e.kind === 'shooter') {
      drawShooterR08(
        c,
        {
          x: e.x,
          floorY: e.floorY,
          facing: e.facing,
          alive: e.alive,
          state: e.state,
          hoverY: e.shooterHoverY,
          bodyPitch: e.shooterBodyPitch,
          aimPitch: e.shooterAimPitch,
          shellSplit: e.shooterShellSplit,
          railRecoil: e.shooterRailRecoil,
          railSpread: e.shooterRailSpread,
          railEnergy: e.shooterRailEnergy,
          railFlash: e.shooterRailFlash,
          coolingTimer: e.shooterCoolingTimer,
          coolingMix: e.shooterCoolingMix,
          gazeX: e.shooterGazeX,
          gazeY: e.shooterGazeY,
          slitNarrow: e.shooterSlitNarrow,
          eyeFlare: e.shooterEyeFlare,
          blinkTimer: e.shooterBlinkTimer,
          hitFlash: e.hitFlash,
          chromaticTimer: e.shooterChromaticTimer,
          cushionMagenta: e.shooterCushionMagenta,
          laserStart: e.shooterLaserStart,
          laserEnd: e.shooterLaserEnd,
          hp: e.hp,
          maxHp: e.maxHp,
          bolts: e.shooterBolts,
          muzzleRings: e.shooterRings,
          coolMist: e.shooterMist,
        },
        worldTime,
        emissiveOnly
      );
    } else if (e.kind === 'parasite') {
      drawParasiteP06(c, e.x, e.y, worldTime, e.hitFlash, e.alive, emissiveOnly);
    } else if (e.kind === 'sentinel') {
      drawSentinelS04(c, e.x, e.y, e.facing, worldTime, e.hitFlash, emissiveOnly);
    } else if (e.kind === 'drone') {
      drawDroneD02(c, e.x, e.y, e.facing, worldTime, e.hitFlash, e.alive, emissiveOnly);
    } else if (e.kind === 'turret') {
      drawTurretT03(
        c,
        e.x,
        e.y,
        e.aimAngle,
        worldTime,
        e.hp,
        e.alive && e.state === 'telegraph',
        e.chargeAmt,
        e.recoil,
        e.hitFlash,
        e.rotation,
        emissiveOnly
      );
    } else if (e.kind === 'jumper') {
      drawJumperJ04(
        c,
        e.x,
        e.y,
        e.facing,
        worldTime,
        e.scaleX,
        e.scaleY,
        e.chargeAmt,
        e.launchRibbonAlpha,
        e.hitFlash,
        emissiveOnly
      );
    } else if (e.kind === 'shield') {
      drawShieldSH05(
        c,
        e.x,
        e.y,
        e.facing,
        worldTime,
        e.aegisPower,
        e.blockRipple,
        e.blockFlash,
        e.hitFlash,
        emissiveOnly
      );
    } else if (e.kind === 'alarm') {
      drawAlarmA10(
        c,
        e.x,
        e.y,
        e.aimAngle,
        worldTime,
        e.shellOpen,
        e.rotorAngle,
        e.state,
        e.hitFlash,
        emissiveOnly
      );
    } else if (e.kind === 'magnet') {
      drawMagnetM11(
        c,
        e.x,
        e.y,
        worldTime,
        e.shellOpen,
        e.rotorAngle,
        e.ringAngle2,
        e.state,
        e.hitFlash,
        emissiveOnly
      );
    } else if (e.kind === 'manta') {
      drawMantaH12(
        c,
        e.x,
        e.y,
        e.facing,
        worldTime,
        e.wingSpread,
        e.state,
        e.spine,
        e.breachTarget,
        e.hitFlash,
        emissiveOnly
      );
    } else if (e.kind === 'cutter') {
      drawCutterC13(
        c,
        e.x,
        e.y,
        e.surface,
        worldTime,
        e.state,
        e.bladeAngle,
        e.bladeSpread,
        e.shellOpen,
        e.ribbon,
        e.slashTarget,
        e.hitFlash,
        emissiveOnly
      );
    } else if (e.kind === 'lens') {
      drawLensL14(
        c,
        e.x,
        e.y,
        worldTime,
        e.state,
        e.shellOpen,
        e.mirrors,
        e.beamSegments,
        e.hitFlash,
        emissiveOnly,
        e.aimLocked
      );
    } else if (e.kind === 'coil') {
      drawCoilW15(
        c,
        e.coilSegs,
        worldTime,
        e.state,
        e.ribbon,
        e.strikeTarget,
        e.hitFlash,
        emissiveOnly,
        e.aimLocked
      );
    } else if (e.kind === 'tether') {
      drawTetherX16(
        c,
        {
          nodes: e.tetherNodes,
          cordActive: e.tetherCordActive,
          tension: e.tetherTension,
          state: e.state,
          hp: e.hp,
          maxHp: e.maxHp,
          hitFlash: e.hitFlash,
          whips: e.tetherWhips,
          sweepRibbon: e.tetherSweepRibbon,
          cutStartA: e.tetherCutStartA,
          cutStartB: e.tetherCutStartB,
          cutEndA: e.tetherCutEndA,
          cutEndB: e.tetherCutEndB,
          waveProg: e.tetherWaveProg,
          waveFrom: e.tetherWaveFrom,
        },
        worldTime,
        emissiveOnly
      );
    } else if (e.kind === 'lattice') {
      drawLatticeF21(
        c,
        {
          shards: e.latticeShards,
          relayIdx: e.latticeRelayIdx,
          relayJump: e.latticeJump,
          formation: e.latticeFormation,
          phase: e.latticePhase,
          tethers: e.latticeTethers,
          hitFlash: e.hitFlash,
        },
        worldTime,
        emissiveOnly
      );
    } else if (e.kind === 'horizon') {
      drawHorizonZ22(
        c,
        {
          x: e.x,
          y: e.y,
          hp: e.hp,
          maxHp: e.maxHp,
          state: e.state,
          fieldR: e.horizonFieldR,
          gateAngle: e.horizonGateAngle,
          gateHalfSpan: e.horizonGateHalfSpan,
          outerRot: e.horizonOuterRot,
          innerRot: e.horizonInnerRot,
          ringExpand: e.horizonRingExpand,
          invertedTimer: e.horizonInvertedTimer,
          telegraphProg: e.horizonTelegraphProg,
          slingshotFlash: e.horizonSlingshotFlash,
          gateLocked: e.state === 'telegraph' || e.horizonGateLockedTimer > 0,
          hitFlash: e.hitFlash,
          blades: e.horizonBlades,
        },
        worldTime,
        emissiveOnly
      );
    } else if (e.kind === 'pendulum') {
      drawPendulumV18(
        c,
        {
          x: e.x,
          pivotY: e.pendPivotY,
          ceilY: e.pendCeilY,
          floorY: e.floorY,
          railMinX: e.pendRailMinX,
          railMaxX: e.pendRailMaxX,
          baseArmLen: e.pendBaseArmLen,
          armStretch: e.pendArmStretch,
          theta: e.pendTheta,
          torsionBend: e.pendTorsionBend,
          sweepDir: e.pendSweepDir,
          state: e.state,
          zenithProgress: e.pendZenithDur > 0 ? clamp(1 - e.timer / e.pendZenithDur, 0, 1) : 0,
          cowlLift: e.pendCowlLift,
          clutchDrop: e.pendClutchDrop,
          coreExposure: e.pendCoreExposure,
          opticTrack: e.pendOpticTrack,
          opticTight: e.pendOpticTight,
          pivotOx: e.pendPivotOx,
          pivotOy: e.pendPivotOy,
          pivotRipple: e.pendPivotRipple,
          bobRipple: e.pendBobRipple,
          bobVib: e.pendBobVib,
          perturbTimer: e.pendPerturbTimer,
          chromaticTimer: e.pendChromaticTimer,
          shiver: e.pendShiver,
          hitFlash: e.hitFlash,
          hp: e.hp,
          maxHp: e.maxHp,
          sweepVeil: e.pendSweepVeil,
          shockwaves: e.pendShockwaves,
          steamWisps: e.pendSteamWisps,
        },
        worldTime,
        emissiveOnly
      );
    } else if (e.kind === 'glaive') {
      drawGlaiveR29(
        c,
        {
          x: e.x,
          y: e.y,
          facing: e.facing,
          gDir: e.surface,
          armed: e.glaiveArmed,
          cradleSpread: e.glaiveCradleSpread,
          lean: e.glaiveLean,
          lookY: e.glaiveLookY,
          charge: e.glaiveCharge,
          critFlash: e.glaiveCritFlash,
          hitFlash: e.hitFlash,
          hp: e.hp,
          maxHp: e.maxHp,
          boomerangs: e.glaiveBoomerangs,
          darts: e.glaiveDarts,
        },
        worldTime,
        emissiveOnly
      );
    } else if (e.kind === 'dredge') {
      drawDredgeD30(
        c,
        {
          x: e.x,
          y: e.y,
          angle: e.dredgeAngle,
          flipY: e.dredgeFlipY,
          surface: e.surface,
          surfaceY: e.dredgeSurfaceY,
          state: e.state,
          tailWag: e.dredgeTailWag,
          finFlare: e.dredgeFinFlare,
          telegraphX: e.dredgeTelegraphX,
          telegraphProgress: e.dredgeTelegraphMax > 0 ? clamp(1 - e.timer / e.dredgeTelegraphMax, 0, 1) : 0,
          freezeTimer: e.dredgeFreezeTimer,
          freezeMax: e.dredgeFreezeMax,
          critFlash: e.dredgeCritFlash,
          hitFlash: e.hitFlash,
          hp: e.hp,
          maxHp: e.maxHp,
          trailPts: e.dredgeTrail,
          mines: e.dredgeMines,
          splashWaves: e.dredgeSplashWaves,
          crossBlasts: e.dredgeCrossBlasts,
        },
        worldTime,
        emissiveOnly
      );
    } else if (e.kind === 'boss') {
      drawSentinelPrimeBoss(
        c,
        e.x,
        e.y,
        e.floorY,
        worldTime,
        e.shellOpen,
        e.rotorAngle,
        e.pylonSpread,
        e.overdrive,
        e.state,
        e.beamAngle,
        e.beamTelegraph,
        e.beamActive,
        e.hitFlash,
        emissiveOnly,
        e.bossPylonTargets
      );
    }
  }

  private drawCarriedTubeAndGhost(
    c: CanvasRenderingContext2D,
    sim: GameSimulation,
    theme: ZoneTheme
  ): void {
    const p = sim.player;
    const carried = p.carriedTube;
    if (!carried) return;
    const ghost = p.tubeGhost;

    const hackedActor =
      sim.hackedEnemyId !== null
        ? sim.enemies.find((en) => en.id === sim.hackedEnemyId && en.alive) ?? null
        : null;
    const anchorX = hackedActor ? hackedActor.x : p.x;
    const anchorY = hackedActor ? hackedActor.y : p.y;
    const anchorFacing = hackedActor ? hackedActor.facing || 1 : p.facing;
    const anchorFlip = hackedActor ? (hackedActor.surface === -1 ? -1 : 1) : p.visualFlip;

    // 1. Floating Magnetic Cradle beside Nova or the actively piloted hacked enemy
    const cradleX = anchorX + anchorFacing * 32;
    const cradleY = anchorY - 16 * anchorFlip + Math.sin(sim.worldTime * 6.5) * 3.5;

    c.save();
    // Subtle magnetic tether beam from active actor to cradle
    c.strokeStyle = '#57d2ff';
    c.globalAlpha = 0.52;
    c.lineWidth = 1.8;
    c.setLineDash([5, 4]);
    c.lineDashOffset = -sim.worldTime * 48;
    c.beginPath();
    c.moveTo(anchorX + anchorFacing * 8, anchorY - 2 * anchorFlip);
    c.lineTo(cradleX, cradleY);
    c.stroke();
    c.setLineDash([]);

    // Cradle magnetic halo
    c.globalAlpha = 0.72;
    c.strokeStyle = '#38f9d7';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(cradleX, cradleY, 17 + Math.sin(sim.worldTime * 8) * 1.4, 0, Math.PI * 2);
    c.stroke();

    // Compact preview of carried tube or Capacitor inside the magnetic cradle
    c.save();
    c.translate(cradleX, cradleY);
    c.scale(0.42, 0.42);
    c.globalAlpha = 0.95;
    if (carried.wireType === WireType.CAPACITOR) {
      const ch = clamp(carried.charge ?? 0, 0, 1);
      c.fillStyle = theme.wallCore;
      c.strokeStyle = ch > 0.01 ? '#38f9d7' : theme.wallEdge;
      c.lineWidth = 3;
      c.beginPath();
      c.roundRect(-20, -22, 40, 44, 6);
      c.fill();
      c.stroke();
      const fh = 34 * ch;
      c.fillStyle = '#38f9d7';
      c.fillRect(-12, 17 - fh, 24, fh);
    } else {
      this.drawElectricTubeCell(
        c,
        0,
        0,
        carried.wireType,
        carried.rotation,
        true,
        sim.worldTime,
        theme,
        false
      );
    }
    c.restore();
    c.restore();

    // 2. Holographic Grid-Snap Ghost at target cell
    if (!ghost) return;
    const gx = ghost.col * TILE_SIZE;
    const gy = ghost.row * TILE_SIZE;
    const gcx = gx + TILE_SIZE * 0.5;
    const gcy = gy + TILE_SIZE * 0.5;
    const ghostCol = !ghost.valid ? '#ff3e7f' : ghost.wouldEnergize ? '#38f9d7' : '#57d2ff';

    c.save();
    // Tether from cradle to holographic target cell
    c.strokeStyle = ghostCol;
    c.globalAlpha = ghost.valid ? 0.34 : 0.22;
    c.lineWidth = 1.6;
    c.setLineDash([7, 5]);
    c.lineDashOffset = -sim.worldTime * 60;
    c.beginPath();
    c.moveTo(cradleX, cradleY);
    c.lineTo(gcx, gcy);
    c.stroke();
    c.setLineDash([]);

    // Translucent target tile fill
    c.fillStyle = !ghost.valid
      ? 'rgba(255, 62, 127, 0.14)'
      : ghost.wouldEnergize
      ? 'rgba(56, 249, 215, 0.16)'
      : 'rgba(87, 210, 255, 0.13)';
    c.fillRect(gx + 2, gy + 2, TILE_SIZE - 4, TILE_SIZE - 4);

    // Corner magnetic lock brackets
    const bLen = 12;
    const pad = 3;
    c.strokeStyle = ghostCol;
    c.globalAlpha = 0.92;
    c.lineWidth = 2.2;
    c.beginPath();
    // Top-left
    c.moveTo(gx + pad, gy + pad + bLen);
    c.lineTo(gx + pad, gy + pad);
    c.lineTo(gx + pad + bLen, gy + pad);
    // Top-right
    c.moveTo(gx + TILE_SIZE - pad - bLen, gy + pad);
    c.lineTo(gx + TILE_SIZE - pad, gy + pad);
    c.lineTo(gx + TILE_SIZE - pad, gy + pad + bLen);
    // Bottom-right
    c.moveTo(gx + TILE_SIZE - pad, gy + TILE_SIZE - pad - bLen);
    c.lineTo(gx + TILE_SIZE - pad, gy + TILE_SIZE - pad);
    c.lineTo(gx + TILE_SIZE - pad - bLen, gy + TILE_SIZE - pad);
    // Bottom-left
    c.moveTo(gx + pad + bLen, gy + TILE_SIZE - pad);
    c.lineTo(gx + pad, gy + TILE_SIZE - pad);
    c.lineTo(gx + pad, gy + TILE_SIZE - pad - bLen);
    c.stroke();

    // Holographic preview inside target cell
    c.save();
    c.globalAlpha = ghost.valid ? 0.8 : 0.4;
    if (carried.wireType === WireType.CAPACITOR) {
      const ch = clamp(carried.charge ?? 0, 0, 1);
      c.save();
      c.translate(gcx, gcy);
      c.fillStyle = theme.wallCore;
      c.strokeStyle = ch > 0.01 ? '#38f9d7' : theme.wallEdge;
      c.lineWidth = 2.6;
      c.beginPath();
      c.roundRect(-20, -22, 40, 44, 6);
      c.fill();
      c.stroke();
      const fh = 34 * ch;
      c.fillStyle = '#38f9d7';
      c.fillRect(-12, 17 - fh, 24, fh);
      c.restore();
    } else {
      this.drawElectricTubeCell(
        c,
        gcx,
        gcy,
        carried.wireType,
        carried.rotation,
        ghost.valid && ghost.wouldEnergize,
        sim.worldTime,
        theme,
        false
      );
    }
    c.restore();

    // Glowing port-alignment snap indicators on each aligned socket border
    if (ghost.valid && ghost.alignedMask) {
      const snapDirs: Array<[number, number, number]> = [
        [PORT_U, 0, -TILE_SIZE * 0.5],
        [PORT_R, TILE_SIZE * 0.5, 0],
        [PORT_D, 0, TILE_SIZE * 0.5],
        [PORT_L, -TILE_SIZE * 0.5, 0],
      ];
      for (const [bit, dx, dy] of snapDirs) {
        if ((ghost.alignedMask & bit) === 0) continue;
        const sx = gcx + dx;
        const sy = gcy + dy;
        c.fillStyle = ghost.wouldEnergize ? '#38f9d7' : '#80eaff';
        c.beginPath();
        c.arc(sx, sy, 5.2 + Math.sin(sim.worldTime * 11) * 1.1, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#ffffff';
        c.beginPath();
        c.arc(sx, sy, 2.2, 0, Math.PI * 2);
        c.fill();
      }
    }

    // Crisp action pill above the ghost cell
    const isCap = carried.wireType === WireType.CAPACITOR;
    const pct = Math.round((carried.charge ?? 0) * 100);
    const label = !ghost.valid
      ? 'BLOCKED'
      : isCap
      ? carried.viaMouse
        ? ghost.wouldEnergize
          ? `DROP · LINK (${pct}%)`
          : `DROP · ${pct}%`
        : ghost.wouldEnergize
        ? `[G] SNAP · ${pct}%`
        : `[G] PLACE · ${pct}%`
      : carried.viaMouse
      ? ghost.wouldEnergize
        ? 'DROP · LINK READY'
        : 'DROP · [R-CLICK] ROT'
      : ghost.wouldEnergize
      ? '[G] SNAP LINK · [C] ROT'
      : '[G] PLACE · [C] ROTATE';
    const pillW = Math.max(110, label.length * 6.8 + 18);
    const fy = gy - 14 + Math.sin(sim.worldTime * 6) * 2;
    c.fillStyle = 'rgba(8, 13, 30, 0.94)';
    c.strokeStyle = ghostCol;
    c.lineWidth = 1.5;
    c.beginPath();
    c.roundRect(gcx - pillW * 0.5, fy - 11, pillW, 21, 6);
    c.fill();
    c.stroke();
    c.fillStyle = ghost.valid ? '#eafffb' : '#ffd1e2';
    c.font = '700 10px monospace';
    c.textAlign = 'center';
    c.fillText(label, gcx, fy + 3);

    c.restore();
  }

  private drawExitPortal(
    c: CanvasRenderingContext2D,
    x: number,
    floorY: number,
    worldTime: number,
    theme: ZoneTheme,
    live: boolean
  ): void {
    c.save();
    c.translate(x, floorY - 52);
    c.fillStyle = theme.wallCore;
    c.strokeStyle = theme.wallLip;
    c.lineWidth = 2.5;
    c.beginPath();
    c.roundRect(-34, 40, 68, 12, 4);
    c.fill();
    c.stroke();

    c.save();
    c.rotate(worldTime * 1.4);
    c.strokeStyle = live ? theme.accent : '#434f8a';
    c.lineWidth = 6;
    c.setLineDash([18, 10]);
    c.beginPath();
    c.arc(0, 0, 35, 0, Math.PI * 2);
    c.stroke();
    c.restore();

    const vg = c.createRadialGradient(0, 0, 3, 0, 0, 28);
    vg.addColorStop(0, '#ffffff');
    vg.addColorStop(0.5, live ? theme.accent : 'rgba(75, 89, 165, 0.45)');
    vg.addColorStop(1, 'rgba(19, 24, 48, 0.1)');
    c.fillStyle = vg;
    c.beginPath();
    c.arc(0, 0, 27 + Math.sin(worldTime * 4) * 2, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  private castShadow(sim: GameSimulation, cx: number, cy: number, halfH: number, gDir: number) {
    const col = Math.floor(cx / TILE_SIZE);
    if (col < 0 || col >= sim.level.cols) return null;
    const startY = cy + gDir * halfH;
    for (let d = 0; d < 210; d += 8) {
      const py = startY + gDir * d;
      const r = Math.floor(py / TILE_SIZE);
      if (r < 0 || r >= sim.level.rows) break;
      if (sim.isTileSolid(col, r, false) || (sim.tiles[r][col] === TileType.ONEWAY && gDir === 1)) {
        const sy = gDir === 1 ? r * TILE_SIZE : (r + 1) * TILE_SIZE;
        return { y: sy, dist: Math.abs(sy - startY) };
      }
    }
    return null;
  }

  private drawRobot7Parts(
    c: CanvasRenderingContext2D,
    sim: GameSimulation,
    theme: ZoneTheme,
    x: number,
    y: number,
    facing: number,
    vFlip: number,
    tilt: number,
    isGhost: boolean,
    ghostAlpha: number,
    tint?: string
  ): void {
    const p = sim.player;
    const isJumpingAnim = !isGhost && p.jumpAnimTimer > 0 && p.dashTimer <= 0;
    const isDblJumpAnim = !isGhost && p.doubleJumpAnimTimer > 0 && p.dashTimer <= 0;
    const jumpProg = isJumpingAnim ? clamp(1 - p.jumpAnimTimer / 0.30, 0, 1) : 0;
    const dblProg = isDblJumpAnim ? clamp(1 - p.doubleJumpAnimTimer / 0.44, 0, 1) : 0;
    const dblEase = isDblJumpAnim ? 1 - Math.pow(1 - dblProg, 2.2) : 0;
    const extraRot = isDblJumpAnim
      ? dblEase * Math.PI * 2
      : isJumpingAnim
      ? -0.11 * (1 - jumpProg)
      : p.pushingCrate
      ? 0.14
      : p.skidding
      ? -0.16
      : p.state === 'jump'
      ? -0.05
      : p.state === 'fall'
      ? 0.04
      : 0;

    c.save();
    c.translate(x, y);
    c.scale(facing * (isGhost ? 1 : p.sx), vFlip * (isGhost ? 1 : p.sy));
    c.rotate(tilt + extraRot);

    if (isGhost) c.globalAlpha = ghostAlpha;
    else if (p.invuln > 0 && Math.floor(sim.worldTime * 18) % 2 === 0) c.globalAlpha = 0.45;

    // Double-Jump holographic boost halo & thruster arc behind Nova
    if (isDblJumpAnim) {
      const fade = 1 - dblProg;
      const haloR = 20 + dblProg * 15;
      c.save();
      c.globalAlpha = 0.78 * fade;
      c.strokeStyle = '#57d2ff';
      c.lineWidth = 2.6 * (0.4 + 0.6 * fade);
      c.beginPath();
      c.arc(0, 0, haloR, -0.4, Math.PI * 1.25);
      c.stroke();
      c.strokeStyle = '#8affc8';
      c.lineWidth = 1.6 * fade;
      c.beginPath();
      c.arc(0, 0, haloR - 4, Math.PI * 0.4, Math.PI * 1.85);
      c.stroke();
      c.restore();
    }

    const runSin = p.state === 'run' ? Math.sin(p.runCycle) : 0;
    const runCos = p.state === 'run' ? Math.cos(p.runCycle) : 0;
    const bob =
      p.state === 'idle'
        ? Math.sin(sim.worldTime * 3.8) * 1.4
        : p.state === 'zerog'
        ? Math.sin(sim.worldTime * 2.8) * 2.5
        : 0;

    const hullCol = isGhost ? (tint ?? theme.accent) : p.hitFlash > 0 ? '#ffffff' : '#e6f2ff';
    const shadeCol = isGhost ? (tint ?? '#4be3b2') : '#899bc9';
    const darkCol = isGhost ? (tint ?? '#2a8f7a') : '#1d2448';
    const accent = isGhost && tint ? tint : p.freezeTimer > 0 ? '#7ff0ff' : p.slowTimer > 0 ? '#c4b5fd' : theme.accent;
    const bootFlame = isDblJumpAnim
      ? (1 - dblProg) * (11 + Math.sin(sim.worldTime * 55) * 3)
      : isJumpingAnim
      ? (1 - jumpProg) * (9.5 + Math.sin(sim.worldTime * 52) * 2.5)
      : 0;

    const drawLimb = (ox: number, oy: number, a1: number, a2: number, l1: number, l2: number, w: number, withFlame = false) => {
      c.save();
      c.translate(ox, oy);
      c.rotate(a1);
      c.fillStyle = darkCol;
      c.beginPath();
      c.roundRect(-w * 0.5, -2, w, l1 + 3, 3);
      c.fill();
      c.translate(0, l1);
      c.rotate(a2);
      c.fillStyle = shadeCol;
      c.beginPath();
      c.roundRect(-w * 0.5 - 0.5, -2, w + 1, l2 + 3, 3);
      c.fill();
      if (withFlame && bootFlame > 0.8) {
        c.fillStyle = isDblJumpAnim ? '#57d2ff' : accent;
        c.beginPath();
        c.moveTo(-2.8, l2 + 1);
        c.lineTo(2.8, l2 + 1);
        c.lineTo(0, l2 + 2 + bootFlame);
        c.closePath();
        c.fill();
        c.fillStyle = '#ffffff';
        c.beginPath();
        c.moveTo(-1.3, l2 + 1);
        c.lineTo(1.3, l2 + 1);
        c.lineTo(0, l2 + 1.5 + bootFlame * 0.52);
        c.closePath();
        c.fill();
      }
      c.restore();
    };

    // Jetpack
    c.fillStyle = darkCol;
    c.beginPath();
    c.roundRect(-14, -5 + bob, 6, 14, 2);
    c.fill();
    if (!isGhost && (p.thrusterOn || isJumpingAnim || isDblJumpAnim)) {
      const fl = p.thrusterOn
        ? 9 + Math.sin(sim.worldTime * 42) * 4
        : isDblJumpAnim
        ? (1 - dblProg) * (13 + Math.sin(sim.worldTime * 60) * 3)
        : (1 - jumpProg) * (8 + Math.sin(sim.worldTime * 48) * 2.5);
      if (fl > 0.8) {
        c.fillStyle = isDblJumpAnim ? '#57d2ff' : accent;
        c.beginPath();
        c.moveTo(-14, 7 + bob);
        c.lineTo(-9, 7 + bob);
        c.lineTo(-11.5, 9 + fl + bob);
        c.closePath();
        c.fill();
      }
    }

    // Dynamic posture angles across idle, run, push, skid, jump, double-jump flip, fall, dash, zero-G
    const dblTuck = isDblJumpAnim ? Math.sin(dblProg * Math.PI) : 0;
    const jumpArc = isJumpingAnim ? Math.sin(jumpProg * Math.PI) : 0;
    const jumpRise = isJumpingAnim ? 1 - jumpProg : 0;

    let bArm = 0.14;
    let fArm = -0.1;
    let bLeg = 0.05;
    let bKnee = 0;
    let fLeg = -0.05;
    let fKnee = 0;

    if (p.state === 'zerog') {
      bArm = -0.45;
      fArm = 0.32;
      bLeg = 0.35;
      bKnee = 0.48;
      fLeg = -0.18;
      fKnee = 0.35;
    } else if (isDblJumpAnim) {
      bArm = -0.35 - dblTuck * 0.92;
      fArm = -0.25 - dblTuck * 0.85;
      bLeg = 0.25 + dblTuck * 0.55;
      bKnee = 0.45 + dblTuck * 0.85;
      fLeg = -0.15 + dblTuck * 0.50;
      fKnee = 0.45 + dblTuck * 0.85;
    } else if (isJumpingAnim) {
      bArm = 0.58 * (0.4 + 0.6 * jumpRise);
      fArm = -0.84 * (0.4 + 0.6 * jumpRise);
      bLeg = 0.22 + 0.42 * jumpRise;
      bKnee = 0.28 + jumpArc * 0.34;
      fLeg = -0.60 * (0.45 + 0.55 * jumpArc);
      fKnee = 0.92 * (0.5 + 0.5 * jumpArc);
    } else if (p.pushingCrate) {
      bArm = -1.25;
      fArm = -1.18;
      bLeg = runSin * 0.65 + 0.35;
      bKnee = 0.32;
      fLeg = -runSin * 0.65 - 0.15;
      fKnee = 0.42;
    } else if (p.skidding) {
      bArm = 0.52;
      fArm = -0.42;
      bLeg = -0.48;
      bKnee = 0.45;
      fLeg = 0.28;
      fKnee = 0.25;
    } else if (p.state === 'run') {
      bArm = -runSin * 0.72;
      fArm = runSin * 0.75;
      bLeg = runSin * 0.85;
      bKnee = Math.max(0, -runCos * 0.7);
      fLeg = -runSin * 0.85;
      fKnee = Math.max(0, runCos * 0.7);
    } else if (p.state === 'dash') {
      bArm = 0.65;
      fArm = -1.1;
      bLeg = 0.52;
      bKnee = 0.25;
      fLeg = -0.35;
      fKnee = 0.55;
    } else if (p.state === 'jump') {
      bArm = 0.44;
      fArm = -0.62;
      bLeg = 0.26;
      bKnee = 0.36;
      fLeg = -0.38;
      fKnee = 0.72;
    } else if (p.state === 'fall') {
      bArm = -0.52;
      fArm = -0.45;
      bLeg = 0.18;
      bKnee = 0.22;
      fLeg = -0.18;
      fKnee = 0.28;
    }

    drawLimb(-5, -2 + bob, bArm, p.pushingCrate ? -0.15 : -0.35, 8, 8, 5);
    drawLimb(-4, 9 + bob * 0.5, bLeg, bKnee, 8, 8, 6, true);

    // Torso
    c.fillStyle = hullCol;
    c.beginPath();
    c.roundRect(-10, -6 + bob, 20, 17, 6);
    c.fill();
    c.fillStyle = darkCol;
    c.beginPath();
    c.roundRect(-6, -2 + bob, 13, 9, 3);
    c.fill();
    if (!isGhost) {
      c.fillStyle = isDblJumpAnim ? '#57d2ff' : accent;
      c.beginPath();
      c.arc(1, 2.5 + bob, isDblJumpAnim ? 3.1 : 2.7, 0, Math.PI * 2);
      c.fill();
    }

    drawLimb(4, 9 + bob * 0.5, fLeg, fKnee, 8, 8, 6, true);

    // Head + Crisp High-Contrast Smoked-Glass Visor (NEVER blown out by bloom!)
    c.save();
    c.translate(1, -15 + bob * 1.1);
    if (!isGhost) {
      const hg = c.createLinearGradient(-13, -11, 13, 9);
      hg.addColorStop(0, p.hitFlash > 0 ? '#ffffff' : '#eef5ff');
      hg.addColorStop(1, p.hitFlash > 0 ? '#ffffff' : '#b7c9e8');
      c.fillStyle = hg;
    } else {
      c.fillStyle = hullCol;
    }
    c.beginPath();
    c.roundRect(-13, -11, 26, 20, 9);
    c.fill();
    if (!isGhost) {
      c.strokeStyle = '#28365e';
      c.lineWidth = 1.2;
      c.stroke();
    }
    // Deep obsidian smoked-glass visor recess
    c.fillStyle = '#040710';
    c.beginPath();
    c.roundRect(-4.5, -7.5, 16.5, 12.5, 5);
    c.fill();
    if (!isGhost) {
      c.strokeStyle = '#1d2d52';
      c.lineWidth = 1;
      c.stroke();

      const isHurtFace = p.hitFlash > 0 || p.invuln > 0.72;
      const isDashFace = p.dashTimer > 0;
      if (isHurtFace) {
        // Wincing hurt > < visor eyes
        c.strokeStyle = '#ff5ca8';
        c.lineWidth = 1.8;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(0, -3.5); c.lineTo(3.5, -1.2); c.lineTo(0, 1.1);
        c.moveTo(9.8, -3.5); c.lineTo(6.3, -1.2); c.lineTo(9.8, 1.1);
        c.stroke();
      } else if (isDashFace) {
        // Focused slanted speed eyes
        c.fillStyle = '#38f9d7';
        c.beginPath();
        c.roundRect(-0.5, -2.5, 4.6, 2.8, 1.2);
        c.roundRect(6.2, -2.5, 4.6, 2.8, 1.2);
        c.fill();
      } else {
        const blink = Math.sin(sim.worldTime * 0.9) > 0.992;
        const eh = blink ? 1.2 : 5.4;
        const ey = -3.8 + (5.4 - eh) * 0.5;
        c.fillStyle = accent;
        c.beginPath();
        c.roundRect(-0.5, ey, 4.2, eh, 2);
        c.roundRect(6.2, ey, 4.2, eh, 2);
        c.fill();
        if (!blink) {
          c.fillStyle = '#ffffff';
          c.fillRect(0.6, ey + 0.9, 1.8, 1.8);
          c.fillRect(7.3, ey + 0.9, 1.8, 1.8);
        }
      }
    }
    // Ear-cup module
    c.fillStyle = darkCol;
    c.beginPath();
    c.arc(-8.5, -1, 4.2, 0, Math.PI * 2);
    c.fill();
    if (!isGhost) {
      c.fillStyle = '#4c5f94';
      c.beginPath();
      c.arc(-8.5, -1, 1.8, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();

    drawLimb(5, -2 + bob, fArm, p.pushingCrate ? -0.15 : -0.35, 8, 8, 5);
    c.restore();

    // Verlet Antenna
    if (!isGhost && p.antenna.length === 4) {
      c.save();
      c.strokeStyle = '#8ea3db';
      c.lineWidth = 2.2;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(p.antenna[0].x, p.antenna[0].y);
      for (let i = 1; i < 4; i++) c.lineTo(p.antenna[i].x, p.antenna[i].y);
      c.stroke();
      const tip = p.antenna[3];
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(tip.x, tip.y, 3, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = accent;
      c.lineWidth = 1.6;
      c.stroke();
      c.restore();
    }
  }

  private collectSimLights(
    sim: GameSimulation,
    theme: ZoneTheme,
    camX: number,
    viewW: number,
    camY: number,
    viewH: number
  ): void {
    this.lightCount = 0;
    const p = sim.player;
    // Balanced torso-centered fill light so the player's helmet & face stay crisp without glare
    this.pushLight(p.x, p.y, 220, p.freezeTimer > 0 ? '#7ff0ff' : theme.accent, 0.56);

    const { cols, rows } = sim.level;
    const minC = Math.max(0, Math.floor(camX / TILE_SIZE) - 2);
    const maxC = Math.min(cols - 1, Math.ceil((camX + viewW) / TILE_SIZE) + 2);
    const minR = Math.max(0, Math.floor(camY / TILE_SIZE) - 2);
    const maxR = Math.min(rows - 1, Math.ceil((camY + viewH) / TILE_SIZE) + 2);
    const vx0 = camX - 340;
    const vx1 = camX + viewW + 340;
    const vy0 = camY - 340;
    const vy1 = camY + viewH + 340;

    // Ceiling ambient lamps spaced evenly across visible camera window
    const lampStartC = Math.max(3, Math.floor(minC / 8) * 8 + 3);
    const lampRowY = sim.continuousRegions.length > 0 ? Math.max(1.8, minR + 1.8) * TILE_SIZE : 1.8 * TILE_SIZE;
    for (let c = lampStartC; c <= Math.min(cols - 3, maxC); c += 8) {
      this.pushLight(c * TILE_SIZE, lampRowY, 330, '#b5d4ff', 0.58);
    }

    // Viewport-culled powered wiring & terrain lights
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const idx = r * cols + c;
        if (sim.powered[idx] && ((c + r) % 2 === 0 || sim.wires[r][c] === WireType.SOURCE || sim.wires[r][c] === WireType.CAPACITOR)) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 165, theme.accent, 0.42);
        }
        const t = sim.tiles[r][c];
        if (t === TileType.PLASMA && c % 3 === 0) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 185, theme.danger, 0.62);
        } else if (t === TileType.LASER_GATE && sim.laserActive && r % 2 === 0) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 180, theme.danger, 0.65);
        } else if (t === TileType.BOUNCE) {
          const boosted = (sim.bounceAnimMap.get(idx) ?? 0) > 0;
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, boosted ? 175 : 135, '#00d4ff', boosted ? 0.72 : 0.52);
        } else if (t === TileType.PORTAL_A || t === TileType.PORTAL_B) {
          const pCol = t === TileType.PORTAL_A ? '#38f9d7' : '#e040fb';
          const flash = (sim.portalFlashMap.get(idx) ?? 0) > 0;
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, flash ? 210 : 165, pCol, flash ? 0.78 : 0.62);
        } else if (t === TileType.SWITCH_TRIG) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 155, sim.switchBlockOn ? '#38f9d7' : '#e040fb', 0.62);
        } else if (t === TileType.SWITCH_A && sim.switchBlockOn) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 105, '#38f9d7', 0.34);
        } else if (t === TileType.SWITCH_B && !sim.switchBlockOn) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 105, '#e040fb', 0.34);
        } else if (t === TileType.CRACK) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 95, '#ff8a5c', 0.28);
        } else if (t === TileType.DREAM) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 130, '#c084fc', 0.36);
        } else if (t === TileType.BEAT_A && sim.beatPhaseOn) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 110, '#38f9d7', 0.36);
        } else if (t === TileType.BEAT_B && !sim.beatPhaseOn) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 110, '#ffb703', 0.36);
        } else if (t === TileType.BUMPER) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 145, '#ffb703', 0.5);
        } else if (t === TileType.ELECTRO_WALL && (c + r) % 2 === 0) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 115, '#ff3e7f', 0.34);
        } else if (t === TileType.TESLA_NODE) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 145, '#38f9d7', 0.55);
        } else if (t === TileType.CRYO_PISTON) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 130, '#7dd3fc', sim.isWaterFrozen() ? 0.62 : 0.34);
        } else if (t === TileType.KINETIC_MEM) {
          this.pushLight((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 135, sim.kineticWave ? '#38f9d7' : '#fbbf24', sim.kineticWave ? 0.58 : 0.36);
        }
      }
    }
    if (sim.chronoAnchor) {
      this.pushLight(sim.chronoAnchor.x, sim.chronoAnchor.y, 165, '#c084fc', 0.65);
    }
    if (sim.teslaSurf) {
      this.pushLight(sim.player.x, sim.player.y, 195, '#38f9d7', 0.82);
    }
    for (const dc of sim.dashCrystals) {
      if (!dc.active || dc.x < vx0 || dc.x > vx1 || dc.y < vy0 || dc.y > vy1) continue;
      this.pushLight(dc.x, dc.y, 130, '#38f9d7', 0.52);
    }
    for (const gn of sim.grappleNodes) {
      if (gn.x < vx0 || gn.x > vx1 || gn.y < vy0 || gn.y > vy1) continue;
      this.pushLight(gn.x, gn.y, 135, '#ffd166', 0.48);
    }

    for (const e of sim.enemies) {
      if (!e.alive) continue;
      if (e.x < vx0 || e.x > vx1 || e.y < vy0 || e.y > vy1) continue;
      if (e.kind === 'boss') {
        const col = e.state === 'overheat' ? '#38f9d7' : e.overdrive ? '#ff2a78' : '#e879f9';
        this.pushLight(e.x, e.y, 260, col, 0.78);
        continue;
      }
      if (e.kind === 'lens') {
        const col = e.state === 'overheat' ? '#38f9d7' : e.state === 'fire' ? '#ff2e97' : '#67f2e8';
        this.pushLight(e.x, e.y, 155, col, e.state === 'fire' ? 0.7 : 0.52);
        for (const m of e.mirrors) {
          this.pushLight(m.x, m.y, 82, '#67f2e8', e.state === 'fire' ? 0.55 : 0.34);
        }
        continue;
      }
      if (e.kind === 'tether') {
        const col = e.state === 'rupture' ? '#38f9d7' : e.state === 'guillotine' ? '#ff2a85' : '#e040fb';
        this.pushLight(e.x, e.y, 165, col, e.state === 'rupture' ? 0.62 : 0.54);
        for (const nd of e.tetherNodes) {
          this.pushLight(nd.x, nd.y, 92, col, e.state === 'rupture' ? 0.58 : 0.42);
        }
        continue;
      }
      if (e.kind === 'lattice') {
        const relay = e.latticeShards[e.latticeRelayIdx];
        if (relay?.alive) {
          this.pushLight(relay.x, relay.y, 150, '#38f9d7', 0.66);
        }
        this.pushLight(e.x, e.y, 130, e.latticePhase === 'strike' ? '#ff2a85' : '#e040fb', 0.44);
        continue;
      }
      if (e.kind === 'horizon') {
        const inv = e.horizonInvertedTimer > 0;
        const gateLocked = e.state === 'telegraph' || e.horizonGateLockedTimer > 0;
        this.pushLight(e.x, e.y, e.horizonFieldR * 1.35, inv ? '#ff2a85' : '#e040fb', inv ? 0.62 : 0.48);
        const gx = e.x + Math.cos(e.horizonGateAngle) * e.horizonFieldR;
        const gy = e.y + Math.sin(e.horizonGateAngle) * e.horizonFieldR;
        this.pushLight(gx, gy, 115, gateLocked ? '#ff2a85' : '#38f9d7', 0.64);
        continue;
      }
      if (e.kind === 'shooter') {
        const isCool = e.shooterCoolingMix > 0.3;
        const isHot = e.state === 'lock' || (e.state === 'burst' && e.shooterCoolingTimer <= 0);
        this.pushLight(
          e.x,
          e.y,
          isCool ? 165 : isHot ? 170 : 135,
          isCool ? '#38f6d2' : isHot ? '#e879f9' : '#8b5cf6',
          isCool || isHot ? 0.62 : 0.44
        );
        for (const b of e.shooterBolts) {
          this.pushLight(b.x, b.y, 82, '#e879f9', 0.46);
        }
        continue;
      }
      const col =
        e.kind === 'shield' ||
        (e.kind === 'blinker' && e.vulnTimer > 0) ||
        (e.kind === 'alarm' && e.state === 'alarm') ||
        (e.kind === 'magnet' && e.state === 'repulse') ||
        (e.kind === 'manta' && e.state === 'cooling') ||
        (e.kind === 'cutter' && e.state === 'overheat') ||
        (e.kind === 'coil' && e.state === 'anchored')
          ? '#38f9d7'
          : (e.kind === 'turret' && e.hp <= 1) ||
            (e.kind === 'alarm' && e.state === 'lock') ||
            (e.kind === 'magnet' && e.state === 'attract') ||
            (e.kind === 'cutter' && (e.state === 'arm' || e.state === 'slash')) ||
            (e.kind === 'coil' && (e.state === 'coil' || e.state === 'strike'))
          ? '#ff2e97'
          : '#e879f9';
      this.pushLight(e.x, e.y, 145, col, 0.54);
    }

    if (sim.player.tubeGhost && sim.player.tubeGhost.valid) {
      this.pushLight(
        (sim.player.tubeGhost.col + 0.5) * TILE_SIZE,
        (sim.player.tubeGhost.row + 0.5) * TILE_SIZE,
        145,
        sim.player.tubeGhost.wouldEnergize ? '#38f9d7' : '#57d2ff',
        0.55
      );
    }

    for (const col of sim.collectibles) {
      if (!col.collected) {
        if (col.x < vx0 || col.x > vx1 || col.y < vy0 || col.y > vy1) continue;
        const cHex = col.kind === 'mega_shard' ? '#fff275' : col.kind === 'key' ? '#ffd166' : theme.accent;
        this.pushLight(col.x, col.y, col.kind === 'mega_shard' ? 150 : 100, cHex, 0.52);
      }
    }

    for (const cp of sim.checkpoints) {
      if (cp.active && cp.x >= vx0 && cp.x <= vx1 && cp.y >= vy0 && cp.y <= vy1) {
        this.pushLight(cp.x, cp.y - 50, 145, theme.accent, 0.6);
      }
    }

    for (const pl of sim.plates) {
      const px = (pl.col + 0.5) * TILE_SIZE;
      const py = pl.rotation === 2 ? pl.row * TILE_SIZE + 10 : (pl.row + 1) * TILE_SIZE - 10;
      if (px < vx0 || px > vx1 || py < vy0 || py > vy1) continue;
      const active = pl.pressed || pl.latchedByCrate;
      this.pushLight(px, py, active ? 135 : 120, active ? '#38f9d7' : '#ff3870', active ? 0.56 : 0.46);
    }

    for (const door of sim.roomDoors) {
      if (door.x < vx0 || door.x > vx1 || door.y < vy0 || door.y > vy1) continue;
      this.pushLight(door.x, door.y, 175, door.targetRoomId ? '#38f9d7' : '#ffd166', 0.65);
    }

    for (const ap of sim.abilityPickups) {
      if (ap.collected) continue;
      if (ap.x < vx0 || ap.x > vx1 || ap.y < vy0 || ap.y > vy1) continue;
      this.pushLight(ap.x, ap.y, 185, ABILITY_LABELS[ap.abilityKey].color, 0.72);
    }

    if (sim.worldMode && sim.edgeNeighbors.length > 0) {
      for (const nb of sim.edgeNeighbors) {
        if (!nb.entities) continue;
        const ox = (nb.worldCol - sim.worldCol) * TILE_SIZE;
        const oy = (nb.worldRow - sim.worldRow) * TILE_SIZE;
        const nbTheme = ZONES[nb.zone];
        const colSet = new Set(sim.neighborDeltas[nb.roomId]?.collectedEntityIds ?? []);
        for (const ent of nb.entities) {
          if (colSet.has(ent.id)) continue;
          const lx = ox + (ent.col + 0.5) * TILE_SIZE;
          const ly = oy + (ent.row + 0.5) * TILE_SIZE;
          if (ent.kind === 'ability_pickup' && ent.abilityKey) {
            this.pushLight(lx, ly, 185, ABILITY_LABELS[ent.abilityKey].color, 0.68);
          } else if (ent.kind === 'checkpoint') {
            this.pushLight(lx, ly - 18, 130, nbTheme.accent, 0.48);
          } else if (ent.kind === 'shard' || ent.kind === 'mega_shard') {
            this.pushLight(lx, ly, ent.kind === 'mega_shard' ? 140 : 95, ent.kind === 'mega_shard' ? '#fff275' : nbTheme.accent, 0.45);
          }
        }
      }
    }

    if (sim.hasExit) {
      this.pushLight(sim.exitPoint.x, sim.exitPoint.y - 52, 270, theme.accent, 0.78);
    }
  }

  private drawSimEmissive(
    c: CanvasRenderingContext2D,
    sim: GameSimulation,
    theme: ZoneTheme,
    camX: number,
    viewW: number,
    camY: number,
    viewH: number
  ): void {
    const p = sim.player;
    const pAccent = p.freezeTimer > 0 ? '#7ff0ff' : theme.accent;

    // Player emissives: ONLY antenna tip + thruster flame + tiny chest core (NEVER over the face/visor!)
    if (p.antenna.length === 4) {
      const tip = p.antenna[3];
      c.fillStyle = pAccent;
      c.beginPath();
      c.arc(tip.x, tip.y, 3.6, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = pAccent;
    c.beginPath();
    c.arc(p.x + p.facing * 1, p.y + 2 * p.visualFlip, 2.8, 0, Math.PI * 2);
    c.fill();
    if (p.thrusterOn) {
      c.beginPath();
      c.arc(p.x - p.facing * 11, p.y + 12 * p.visualFlip, 6.5, 0, Math.PI * 2);
      c.fill();
    }
    if (p.slingshotTrail.length >= 2) {
      c.strokeStyle = '#38f9d7';
      c.lineWidth = 7;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(p.slingshotTrail[0].x, p.slingshotTrail[0].y);
      for (let i = 1; i < p.slingshotTrail.length; i++) {
        c.lineTo(p.slingshotTrail[i].x, p.slingshotTrail[i].y);
      }
      c.stroke();
    }

    const { cols, rows } = sim.level;
    const minC = Math.max(0, Math.floor(camX / TILE_SIZE) - 2);
    const maxC = Math.min(cols - 1, Math.ceil((camX + viewW) / TILE_SIZE) + 2);
    const minR = Math.max(0, Math.floor(camY / TILE_SIZE) - 2);
    const maxR = Math.min(rows - 1, Math.ceil((camY + viewH) / TILE_SIZE) + 2);
    const vx0 = camX - 240;
    const vx1 = camX + viewW + 240;
    const vy0 = camY - 240;
    const vy1 = camY + viewH + 240;

    for (let r = minR; r <= maxR; r++) {
      for (let col = minC; col <= maxC; col++) {
        const idx = r * cols + col;
        const t = sim.tiles[r][col];
        const wt = sim.wires[r][col];
        const rot = ((sim.rotations[r]?.[col] ?? 0) & 3) as Rotation;
        if (sim.powered[idx]) {
          const cx = (col + 0.5) * TILE_SIZE;
          const cy = (r + 0.5) * TILE_SIZE;
          if (isElectricTube(wt)) {
            const mask = getCellPortMask(sim.tiles, sim.wires, sim.rotations, col, r);
            c.strokeStyle = theme.accent;
            c.lineWidth = 6;
            c.beginPath();
            if (mask & PORT_U) { c.moveTo(cx, cy); c.lineTo(cx, cy - 30); }
            if (mask & PORT_R) { c.moveTo(cx, cy); c.lineTo(cx + 30, cy); }
            if (mask & PORT_D) { c.moveTo(cx, cy); c.lineTo(cx, cy + 30); }
            if (mask & PORT_L) { c.moveTo(cx, cy); c.lineTo(cx - 30, cy); }
            c.stroke();
          } else {
            c.fillStyle = theme.accent;
            const rad = wt === WireType.SOURCE || wt === WireType.CAPACITOR ? 7 : 3.2;
            c.beginPath();
            c.arc(cx, cy, rad, 0, Math.PI * 2);
            c.fill();
          }
        }
        if (t === TileType.LASER_GATE && sim.laserActive) {
          c.fillStyle = theme.danger;
          if (rot % 2 === 1) c.fillRect(col * TILE_SIZE, r * TILE_SIZE + 28, TILE_SIZE, 8);
          else c.fillRect(col * TILE_SIZE + 28, r * TILE_SIZE, 8, TILE_SIZE);
        } else if (t === TileType.PLASMA) {
          c.fillStyle = theme.danger;
          c.fillRect(col * TILE_SIZE, r * TILE_SIZE + 8, TILE_SIZE, 10);
        } else if (t === TileType.BRIDGE && (sim.bridgeChargeMap.get(idx) ?? 0) > 0.1) {
          c.fillStyle = theme.accent;
          c.fillRect(col * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, 7);
        } else if (t === TileType.PORTAL_A || t === TileType.PORTAL_B) {
          c.strokeStyle = t === TileType.PORTAL_A ? '#38f9d7' : '#e040fb';
          c.lineWidth = 4.5;
          c.beginPath();
          c.arc((col + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 19, 0, Math.PI * 2);
          c.stroke();
        } else if (t === TileType.SWITCH_TRIG) {
          c.strokeStyle = sim.switchBlockOn ? '#38f9d7' : '#e040fb';
          c.lineWidth = 3.2;
          c.strokeRect(col * TILE_SIZE + 4, r * TILE_SIZE + 4, TILE_SIZE - 8, TILE_SIZE - 8);
        } else if ((t === TileType.SWITCH_A && sim.switchBlockOn) || (t === TileType.SWITCH_B && !sim.switchBlockOn)) {
          c.strokeStyle = t === TileType.SWITCH_A ? '#38f9d7' : '#e040fb';
          c.lineWidth = 2.6;
          c.strokeRect(col * TILE_SIZE + 3, r * TILE_SIZE + 3, TILE_SIZE - 6, TILE_SIZE - 6);
        } else if (t === TileType.ONEWAY) {
          const ox = col * TILE_SIZE;
          const oy = r * TILE_SIZE;
          c.save();
          c.translate(ox + TILE_SIZE * 0.5, oy + TILE_SIZE * 0.5);
          c.rotate(rot * Math.PI * 0.5);
          c.fillStyle = 'rgba(87, 210, 255, 0.85)';
          c.fillRect(-28, -32, 56, 3.2);
          c.restore();
        } else if (t === TileType.BRIDGE_DECK) {
          const sag = Math.min(5, sim.bridgeSagMap.get(idx) ?? 0);
          const by = rot === 2 ? (r + 1) * TILE_SIZE - 3 - sag : r * TILE_SIZE + sag;
          c.fillStyle = 'rgba(56, 249, 215, 0.75)';
          c.fillRect(col * TILE_SIZE + 2, by, TILE_SIZE - 4, 2.8);
        } else if (t === TileType.CRACK) {
          c.strokeStyle = 'rgba(255, 138, 92, 0.55)';
          c.lineWidth = 2;
          c.beginPath();
          c.moveTo(col * TILE_SIZE + 32, r * TILE_SIZE + 14);
          c.lineTo(col * TILE_SIZE + 22, r * TILE_SIZE + 32);
          c.lineTo(col * TILE_SIZE + 46, r * TILE_SIZE + 36);
          c.stroke();
        }
      }
    }

    // Enemy emissives: viewport-culled 1-to-1 selective bloom parity
    for (const e of sim.enemies) {
      if (!e.alive) continue;
      if (e.x < vx0 || e.x > vx1 || e.y < vy0 || e.y > vy1) continue;
      c.save();
      this.drawEnemyEntity(c, e, sim.worldTime, true, 1);
      c.restore();
    }

    for (const w of sim.enemyWaves) {
      c.save();
      c.globalAlpha = clamp(w.alpha * 0.75, 0, 1);
      c.strokeStyle = w.color;
      c.lineWidth = 3;
      if (w.floorOnly) {
        c.beginPath();
        c.arc(w.x, w.y - 14, 13, 0, Math.PI * 2);
        c.stroke();
      } else {
        c.beginPath();
        c.arc(w.x, w.y, w.r, 0, Math.PI * 2);
        c.stroke();
      }
      c.restore();
    }

    if (sim.player.tubeGhost && sim.player.tubeGhost.valid) {
      c.strokeStyle = sim.player.tubeGhost.wouldEnergize ? '#38f9d7' : '#57d2ff';
      c.lineWidth = 3;
      c.strokeRect(
        sim.player.tubeGhost.col * TILE_SIZE + 4,
        sim.player.tubeGhost.row * TILE_SIZE + 4,
        TILE_SIZE - 8,
        TILE_SIZE - 8
      );
    }

    for (const pr of sim.projectiles) {
      c.fillStyle = '#ff3e7f';
      c.beginPath();
      c.arc(pr.x, pr.y, 7, 0, Math.PI * 2);
      c.fill();
    }

    for (const hb of sim.hackBolts) {
      c.fillStyle = '#38f9d7';
      c.beginPath();
      c.arc(hb.x, hb.y, 11, 0, Math.PI * 2);
      c.fill();
    }

    for (const beam of sim.hackBeams) {
      c.strokeStyle = '#38f9d7';
      c.lineWidth = 10;
      for (const seg of beam.segments) {
        c.beginPath();
        c.moveTo(seg.x1, seg.y1);
        c.lineTo(seg.x2, seg.y2);
        c.stroke();
      }
    }

    if (sim.hackedEnemyId !== null) {
      const controlled = sim.enemies.find((en) => en.id === sim.hackedEnemyId && en.alive);
      if (controlled) {
        c.strokeStyle = sim.hackBodyDanger ? '#ff3e7f' : '#38f9d7';
        c.lineWidth = 4;
        if (sim.hackLinkVisualTimer > 0.02 || sim.hackBodyDanger) {
          c.beginPath();
          c.moveTo(sim.player.x, sim.player.y - 6);
          c.lineTo(controlled.x, controlled.y);
          c.stroke();
        }
        c.beginPath();
        c.arc(controlled.x, controlled.y, controlled.radius + 17, 0, Math.PI * 2);
        c.stroke();
      }
    }

    for (const col of sim.collectibles) {
      if (col.collected) continue;
      if (col.x < vx0 || col.x > vx1 || col.y < vy0 || col.y > vy1) continue;
      c.fillStyle = col.kind === 'mega_shard' ? '#fff275' : col.kind === 'key' ? '#ffd166' : theme.accent;
      c.beginPath();
      c.arc(col.x, col.y, col.kind === 'mega_shard' ? 12 : 7.5, 0, Math.PI * 2);
      c.fill();
    }

    for (const door of sim.roomDoors) {
      if (door.x < vx0 || door.x > vx1 || door.y < vy0 || door.y > vy1) continue;
      c.fillStyle = door.targetRoomId ? '#38f9d7' : '#ffd166';
      c.beginPath();
      c.arc(door.x, door.y, 16, 0, Math.PI * 2);
      c.fill();
    }

    for (const ap of sim.abilityPickups) {
      if (ap.collected) continue;
      if (ap.x < vx0 || ap.x > vx1 || ap.y < vy0 || ap.y > vy1) continue;
      c.fillStyle = ABILITY_LABELS[ap.abilityKey].color;
      c.beginPath();
      c.arc(ap.x, ap.y, 14, 0, Math.PI * 2);
      c.fill();
    }

    if (sim.hasExit) {
      c.fillStyle = theme.accent;
      c.beginPath();
      c.arc(sim.exitPoint.x, sim.exitPoint.y - 52, 24, 0, Math.PI * 2);
      c.fill();
    }
  }

  private drawRoomDoorPortal(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rot: Rotation,
    linked: boolean,
    timeSec: number,
    label?: string,
    prox = 0
  ): void {
    const col = linked ? '#38f9d7' : '#ffd166';
    const pulse = 0.55 + Math.sin(timeSec * 4.2) * 0.2 + prox * 0.25;
    const expand = prox * 3.5;
    c.save();
    c.translate(cx, cy);
    c.fillStyle = linked ? `rgba(56, 249, 215, ${0.18 + pulse * 0.14})` : `rgba(255, 209, 102, ${0.16 + prox * 0.14})`;
    c.strokeStyle = col;
    c.lineWidth = 2.4 + prox * 0.8;
    c.beginPath();
    c.roundRect(-24 - expand * 0.4, -26 - expand * 0.4, 48 + expand * 0.8, 52 + expand * 0.8, 8);
    c.fill();
    c.stroke();

    c.strokeStyle = '#ffffff';
    c.globalAlpha = 0.65 + prox * 0.3;
    c.lineWidth = 1.5;
    c.beginPath();
    c.roundRect(-17 + expand * 0.5, -19 + expand * 0.5, 34 - expand, 38 - expand, 5);
    c.stroke();

    // Directional chevron matching rotation (0=Up, 1=Right, 2=Down, 3=Left)
    c.save();
    c.rotate((rot - 1) * (Math.PI * 0.5));
    c.translate(prox * 3 * Math.sin(timeSec * 6), 0);
    c.globalAlpha = 0.95;
    c.strokeStyle = col;
    c.lineWidth = 2.8;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(-6, -8);
    c.lineTo(5, 0);
    c.lineTo(-6, 8);
    c.stroke();
    c.restore();

    if (label) {
      c.globalAlpha = 0.92;
      c.fillStyle = col;
      c.font = '700 9px monospace';
      c.textAlign = 'center';
      c.fillText(label.slice(0, 12), 0, -30);
    }
    c.restore();
  }

  /** Distinct bespoke sci-fi power module designs per ability so every pickup reads instantly */
  private drawAbilityCapsule(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    abilityKey: AbilityKey,
    timeSec: number
  ): void {
    const color = ABILITY_LABELS[abilityKey]?.color ?? '#8affc8';
    const pulse = 0.72 + 0.28 * Math.sin(timeSec * 5.0);
    c.save();
    c.translate(cx, cy);

    // Subtle soft ambient field aura behind module
    const auraG = c.createRadialGradient(0, 0, 2, 0, 0, 25);
    auraG.addColorStop(0, `${color}40`);
    auraG.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = auraG;
    c.beginPath();
    c.arc(0, 0, 25, 0, Math.PI * 2);
    c.fill();

    c.lineCap = 'round';
    c.lineJoin = 'round';

    if (abilityKey === 'dash') {
      // Phase Dash (#38f9d7): Sleek delta warp-thruster diamond with swept wing fins & triple speed chevrons
      c.rotate(Math.sin(timeSec * 2.4) * 0.05);
      // Orbit trail arcs
      c.strokeStyle = color;
      c.globalAlpha = 0.45 * pulse;
      c.lineWidth = 1.4;
      c.beginPath();
      c.arc(0, 0, 21, -0.7, 0.7);
      c.moveTo(-21, -7);
      c.lineTo(-14, -7);
      c.moveTo(-23, 0);
      c.lineTo(-15, 0);
      c.moveTo(-21, 7);
      c.lineTo(-14, 7);
      c.stroke();

      c.globalAlpha = 1;
      c.fillStyle = '#091b24';
      c.strokeStyle = color;
      c.lineWidth = 2.2;
      c.beginPath();
      c.moveTo(20, 0);
      c.lineTo(2, -14);
      c.lineTo(-16, -9);
      c.lineTo(-11, 0);
      c.lineTo(-16, 9);
      c.lineTo(2, 14);
      c.closePath();
      c.fill();
      c.stroke();

      // Triple bright propulsion chevrons inside
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2.1;
      for (const ox of [-5, 1, 7]) {
        c.beginPath();
        c.moveTo(ox - 3.5, -5);
        c.lineTo(ox + 2.5, 0);
        c.lineTo(ox - 3.5, 5);
        c.stroke();
      }
    } else if (abilityKey === 'gravityFlip') {
      // Gravity Flip (#ff4fd8): Dual counter-rotating gyroscopic rings + opposing up/down polarity spears
      c.save();
      c.rotate(timeSec * 1.4);
      c.strokeStyle = 'rgba(255, 79, 216, 0.55)';
      c.lineWidth = 1.5;
      c.setLineDash([7, 5]);
      c.beginPath();
      c.ellipse(0, 0, 21, 13, 0.35, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      c.restore();

      c.fillStyle = '#1b0c29';
      c.strokeStyle = color;
      c.lineWidth = 2.3;
      c.beginPath();
      c.arc(0, 0, 15.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      // Split up/down magnetic polarity arrows
      c.fillStyle = '#ff9ef0';
      c.beginPath();
      c.moveTo(0, -11);
      c.lineTo(5.5, -2.5);
      c.lineTo(-5.5, -2.5);
      c.closePath();
      c.fill();

      c.fillStyle = '#57d2ff';
      c.beginPath();
      c.moveTo(0, 11);
      c.lineTo(5.5, 2.5);
      c.lineTo(-5.5, 2.5);
      c.closePath();
      c.fill();

      c.fillStyle = '#ffffff';
      c.fillRect(-7, -0.8, 14, 1.6);
    } else if (abilityKey === 'doubleJump') {
      // Air Boost (#a8ff60): Winged vertical jump-jet core with twin thruster feathers & stacked uplift arrows
      const lift = Math.sin(timeSec * 4.5) * 2;
      c.translate(0, lift * 0.4);
      // Swept thruster wings on left & right
      c.fillStyle = '#152b11';
      c.strokeStyle = color;
      c.lineWidth = 1.8;
      for (const s of [-1, 1]) {
        c.beginPath();
        c.moveTo(s * 10, -2);
        c.lineTo(s * 22, -11);
        c.lineTo(s * 18, 2);
        c.lineTo(s * 11, 7);
        c.closePath();
        c.fill();
        c.stroke();
      }
      // Tall octagon jet chassis
      c.fillStyle = '#0e1d0b';
      c.lineWidth = 2.2;
      c.beginPath();
      c.moveTo(0, -17);
      c.lineTo(12, -9);
      c.lineTo(12, 9);
      c.lineTo(0, 17);
      c.lineTo(-12, 9);
      c.lineTo(-12, -9);
      c.closePath();
      c.fill();
      c.stroke();

      // Double uplift chevrons
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2.2;
      for (const oy of [-3, 5]) {
        c.beginPath();
        c.moveTo(-5.5, oy + 2.5);
        c.lineTo(0, oy - 3);
        c.lineTo(5.5, oy + 2.5);
        c.stroke();
      }
    } else if (abilityKey === 'freeze') {
      // Cryo Freeze (#74e8ff): 6-pointed crystalline ice shard prism + precision snowflake star
      c.rotate(Math.sin(timeSec * 1.8) * 0.1);
      c.fillStyle = '#0a2236';
      c.strokeStyle = color;
      c.lineWidth = 2.1;
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 - Math.PI / 2;
        const rOut = i % 2 === 0 ? 19 : 16;
        const px = Math.cos(a) * rOut;
        const py = Math.sin(a) * rOut;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
      c.fill();
      c.stroke();

      // Symmetric 6-branch crystalline snowflake lattice inside
      c.strokeStyle = '#e6fbff';
      c.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        const dx = Math.cos(a) * 10.5;
        const dy = Math.sin(a) * 10.5;
        c.beginPath();
        c.moveTo(-dx, -dy);
        c.lineTo(dx, dy);
        c.stroke();
      }
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(0, 0, 3, 0, Math.PI * 2);
      c.fill();
    } else if (abilityKey === 'slowTime') {
      // Slow Time (#b388ff): Chrono Astrolabe bezel with ticking dial markers + illuminated hourglass core
      c.strokeStyle = 'rgba(179, 136, 255, 0.55)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(0, 0, 21, 0, Math.PI * 2);
      c.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + timeSec * 0.4;
        c.beginPath();
        c.moveTo(Math.cos(a) * 18, Math.sin(a) * 18);
        c.lineTo(Math.cos(a) * 21.5, Math.sin(a) * 21.5);
        c.stroke();
      }

      c.fillStyle = '#140f2c';
      c.strokeStyle = color;
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(0, 0, 15, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      // Glowing Chrono Hourglass silhouette
      c.strokeStyle = '#ffffff';
      c.fillStyle = 'rgba(218, 198, 255, 0.45)';
      c.lineWidth = 1.7;
      c.beginPath();
      c.moveTo(-6, -8);
      c.lineTo(6, -8);
      c.lineTo(0, 0);
      c.lineTo(6, 8);
      c.lineTo(-6, 8);
      c.lineTo(0, 0);
      c.closePath();
      c.fill();
      c.stroke();
    } else if (abilityKey === 'magnet') {
      // Magnet Beam (#ffb703): Squared heavy inductor housing + dual-pole U-magnet with electric arc sparks
      c.rotate(Math.sin(timeSec * 2.2) * 0.06);
      c.fillStyle = '#241807';
      c.strokeStyle = color;
      c.lineWidth = 2.2;
      c.beginPath();
      c.roundRect(-15, -15, 30, 30, 7);
      c.fill();
      c.stroke();

      // Horseshoe U-magnet core
      c.strokeStyle = '#ffb703';
      c.lineWidth = 4.2;
      c.beginPath();
      c.arc(0, 1, 7.2, 0, Math.PI, false);
      c.moveTo(-7.2, 1);
      c.lineTo(-7.2, -6);
      c.moveTo(7.2, 1);
      c.lineTo(7.2, -6);
      c.stroke();

      // Red N / Cyan S pole tips
      c.fillStyle = '#ff4d6d';
      c.fillRect(-9.5, -8.5, 4.6, 4);
      c.fillStyle = '#38f9d7';
      c.fillRect(4.9, -8.5, 4.6, 4);
    } else {
      // Neural Hack (#50fa7b): Cyber diamond node with branching circuit traces & broadcast signal arcs
      c.fillStyle = '#082114';
      c.strokeStyle = color;
      c.lineWidth = 2.2;
      c.beginPath();
      c.moveTo(0, -18);
      c.lineTo(18, 0);
      c.lineTo(0, 18);
      c.lineTo(-18, 0);
      c.closePath();
      c.fill();
      c.stroke();

      // Neural circuit pins
      c.fillStyle = color;
      for (const [nx, ny] of [[-7, -4], [7, -4], [0, 7]]) {
        c.beginPath();
        c.arc(nx, ny, 2.3, 0, Math.PI * 2);
        c.fill();
      }
      c.strokeStyle = '#ffffff';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(-7, -4);
      c.lineTo(0, 1);
      c.lineTo(7, -4);
      c.moveTo(0, 1);
      c.lineTo(0, 7);
      c.stroke();

      // Pulsing hack signal arc above
      c.strokeStyle = `rgba(80, 250, 123, ${(0.55 + 0.4 * Math.sin(timeSec * 7)).toFixed(3)})`;
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(0, -14, 7, Math.PI * 1.2, Math.PI * 1.8);
      c.stroke();
    }

    c.restore();
  }

  /* =========================================================================
     LEVEL EDITOR LIVE VIEWPORT RENDERER
     ========================================================================= */
  public renderEditor(
    ctx: CanvasRenderingContext2D,
    overlay: EditorRenderOverlay,
    viewW: number,
    viewH: number,
    timeSec: number
  ): void {
    const {
      level,
      camX,
      camY,
      zoom,
      showGrid,
      showWiring,
      showLighting,
      hoverCol,
      hoverRow,
      selectedItem,
      brushRotation,
      activeTool,
      rectDrag,
    } = overlay;
    const theme = ZONES[level.zone];
    const worldW = level.cols * TILE_SIZE;
    const worldH = level.rows * TILE_SIZE;

    // Pass 1: Zone Backdrop
    this.renderPass1Backdrop(ctx, camX, camY, viewW, viewH, theme, timeSec, true);

    // Keep tile cache synced only when edits/zone/size/rotations change
    this.rebuildTileCache(level.tiles, level.cols, level.rows, theme, true, overlay.cacheKey, level.rotations);

    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(-camX, -camY);

    // Subtle world bounds backdrop
    ctx.fillStyle = 'rgba(8, 12, 26, 0.35)';
    ctx.fillRect(0, 0, worldW, worldH);

    // Pass 2: Cached Auto-Tiles (clipped to visible camera bounds)
    const csx = Math.max(0, Math.floor(camX));
    const csy = Math.max(0, Math.floor(camY));
    const csw = Math.min(worldW - csx, Math.ceil(viewW / zoom) + 2);
    const csh = Math.min(worldH - csy, Math.ceil(viewH / zoom) + 2);
    if (csw > 0 && csh > 0) {
      ctx.drawImage(this.tileCache, csx, csy, csw, csh, csx, csy, csw, csh);
    }

    // Ghost Neighbor Preview Strips outside borders in Continuous World Studio
    if (overlay.edgeNeighbors && overlay.edgeNeighbors.length > 0 && overlay.worldCol !== undefined && overlay.worldRow !== undefined) {
      const myWC = overlay.worldCol;
      const myWR = overlay.worldRow;
      ctx.save();
      for (const nb of overlay.edgeNeighbors) {
        const nbTheme = ZONES[nb.zone];
        const ox = (nb.worldCol - myWC) * TILE_SIZE;
        const oy = (nb.worldRow - myWR) * TILE_SIZE;
        ctx.globalAlpha = 0.42;
        for (let nr = 0; nr < nb.rows; nr++) {
          for (let nc = 0; nc < nb.cols; nc++) {
            const gx = ox + nc * TILE_SIZE;
            const gy = oy + nr * TILE_SIZE;
            if (gx + TILE_SIZE < -TILE_SIZE * 4 || gx > worldW + TILE_SIZE * 4) continue;
            if (gy + TILE_SIZE < -TILE_SIZE * 4 || gy > worldH + TILE_SIZE * 4) continue;
            const nt = nb.tiles[nr]?.[nc] ?? TileType.AIR;
            if (nt === TileType.AIR) continue;
            ctx.fillStyle =
              nt === TileType.CRACK
                ? '#ff8a5c'
                : nt === TileType.WATER
                ? '#38bdf8'
                : nt === TileType.ONEWAY || nt === TileType.BRIDGE_DECK
                ? nbTheme.accent
                : nbTheme.wall;
            ctx.fillRect(gx, gy, TILE_SIZE, TILE_SIZE);
          }
        }
        ctx.globalAlpha = 0.72;
        ctx.strokeStyle = nbTheme.accent;
        ctx.lineWidth = 2 / zoom;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(ox, oy, nb.cols * TILE_SIZE, nb.rows * TILE_SIZE);
        ctx.setLineDash([]);
        ctx.fillStyle = nbTheme.accent;
        ctx.font = `700 ${Math.round(13 / Math.max(0.5, zoom))}px monospace`;
        ctx.textAlign = 'left';
        const labelX = Math.max(-TILE_SIZE * 3.5, Math.min(worldW + 10, ox + 12));
        const labelY = Math.max(-12, Math.min(worldH + 22, oy + 20));
        ctx.fillText(`→ ${nb.roomName}`, labelX, labelY);
      }
      ctx.restore();
    }

    // Pass 3: Special tiles preview (camera-culled for 60 FPS even at 96x36 max grid!)
    const visC0 = Math.max(0, Math.floor(camX / TILE_SIZE) - 1);
    const visC1 = Math.min(level.cols - 1, Math.ceil((camX + viewW / zoom) / TILE_SIZE) + 1);
    const visR0 = Math.max(0, Math.floor(camY / TILE_SIZE) - 1);
    const visR1 = Math.min(level.rows - 1, Math.ceil((camY + viewH / zoom) / TILE_SIZE) + 1);

    this.drawSpecialTilesRange(ctx, level, theme, timeSec, visC0, visC1, visR0, visR1);

    // Live BFS wiring & Electric Tube preview in editor (cached on cacheKey + viewport-culled!)
    if (showWiring) {
      this.drawWiringPreviewRange(ctx, level, overlay.cacheKey, theme, timeSec, visC0, visC1, visR0, visR1);
    }

    // Placed Entities in editor (viewport-culled & respecting entity.rotation!)
    this.drawStaticEntitiesRange(ctx, level, theme, timeSec, visC0, visC1, visR0, visR1);

    // Editor Grid Overlay (viewport-culled)
    if (showGrid) {
      const gX0 = visC0 * TILE_SIZE;
      const gX1 = Math.min(level.cols, visC1 + 1) * TILE_SIZE;
      const gY0 = visR0 * TILE_SIZE;
      const gY1 = Math.min(level.rows, visR1 + 1) * TILE_SIZE;
      ctx.strokeStyle = 'rgba(180, 205, 255, 0.14)';
      ctx.lineWidth = 1 / zoom;
      ctx.beginPath();
      for (let c = visC0; c <= Math.min(level.cols, visC1 + 1); c++) {
        ctx.moveTo(c * TILE_SIZE, gY0);
        ctx.lineTo(c * TILE_SIZE, gY1);
      }
      for (let r = visR0; r <= Math.min(level.rows, visR1 + 1); r++) {
        ctx.moveTo(gX0, r * TILE_SIZE);
        ctx.lineTo(gX1, r * TILE_SIZE);
      }
      ctx.stroke();

      // World border highlight
      ctx.strokeStyle = theme.accent;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 2 / zoom;
      ctx.strokeRect(0, 0, worldW, worldH);
      ctx.globalAlpha = 1;
    }

    // Rectangle drag marquee
    if (rectDrag) {
      const minC = Math.min(rectDrag.c0, rectDrag.c1);
      const maxC = Math.max(rectDrag.c0, rectDrag.c1);
      const minR = Math.min(rectDrag.r0, rectDrag.r1);
      const maxR = Math.max(rectDrag.r0, rectDrag.r1);
      ctx.fillStyle = 'rgba(138, 255, 200, 0.18)';
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 2 / zoom;
      ctx.fillRect(minC * TILE_SIZE, minR * TILE_SIZE, (maxC - minC + 1) * TILE_SIZE, (maxR - minR + 1) * TILE_SIZE);
      ctx.strokeRect(minC * TILE_SIZE, minR * TILE_SIZE, (maxC - minC + 1) * TILE_SIZE, (maxR - minR + 1) * TILE_SIZE);
    }

    // Track & animate tile placement pop ring in Editor
    const snapMeta = `${level.id}_${level.cols}x${level.rows}`;
    const totalCells = level.cols * level.rows;
    if (this.prevEditorSnapMeta !== snapMeta || this.prevEditorSnap.length !== totalCells) {
      this.prevEditorSnap = new Uint8Array(totalCells);
      for (let r = 0; r < level.rows; r++) {
        for (let c = 0; c < level.cols; c++) {
          this.prevEditorSnap[r * level.cols + c] = ((level.tiles[r]?.[c] ?? 0) ^ ((level.wires[r]?.[c] ?? 0) << 4)) & 0xff;
        }
      }
      this.prevEditorSnapMeta = snapMeta;
      this.editorTilePopMap.clear();
    } else {
      for (let r = 0; r < level.rows; r++) {
        for (let c = 0; c < level.cols; c++) {
          const idx = r * level.cols + c;
          const v = ((level.tiles[r]?.[c] ?? 0) ^ ((level.wires[r]?.[c] ?? 0) << 4)) & 0xff;
          if (this.prevEditorSnap[idx] !== v) {
            this.prevEditorSnap[idx] = v;
            this.editorTilePopMap.set(idx, timeSec);
          }
        }
      }
    }
    for (const [idx, t0] of this.editorTilePopMap.entries()) {
      const age = timeSec - t0;
      if (age < 0 || age > 0.26) {
        this.editorTilePopMap.delete(idx);
        continue;
      }
      const pFrac = age / 0.26;
      const pc = idx % level.cols;
      const pr = (idx - pc) / level.cols;
      const px = pc * TILE_SIZE;
      const py = pr * TILE_SIZE;
      const grow = pFrac * 8;
      ctx.save();
      ctx.globalAlpha = (1 - pFrac) * 0.85;
      ctx.strokeStyle = '#8affc8';
      ctx.lineWidth = 2.4 / zoom;
      ctx.strokeRect(px - grow * 0.5, py - grow * 0.5, TILE_SIZE + grow, TILE_SIZE + grow);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      ctx.restore();
    }

    // Animated dashed signal preview links in Editor (Portals A<->A, B<->B, SwitchTrig->A/B, Plate->Laser)
    if (showWiring) {
      const pA: Array<{ x: number; y: number }> = [];
      const pB: Array<{ x: number; y: number }> = [];
      const sTrig: Array<{ x: number; y: number }> = [];
      const sBlocks: Array<{ x: number; y: number }> = [];
      const lasers: Array<{ x: number; y: number }> = [];
      for (let r = 0; r < level.rows; r++) {
        for (let c = 0; c < level.cols; c++) {
          const t = level.tiles[r]?.[c];
          const cx = (c + 0.5) * TILE_SIZE;
          const cy = (r + 0.5) * TILE_SIZE;
          if (t === TileType.PORTAL_A) pA.push({ x: cx, y: cy });
          else if (t === TileType.PORTAL_B) pB.push({ x: cx, y: cy });
          else if (t === TileType.SWITCH_TRIG) sTrig.push({ x: cx, y: cy });
          else if (t === TileType.SWITCH_A || t === TileType.SWITCH_B) sBlocks.push({ x: cx, y: cy });
          else if (t === TileType.LASER_GATE) lasers.push({ x: cx, y: cy });
        }
      }
      ctx.save();
      ctx.lineCap = 'round';
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -timeSec * 45;
      const drawPairs = (pts: Array<{ x: number; y: number }>, col: string) => {
        if (pts.length < 2) return;
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 2 / zoom;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo((a.x + b.x) * 0.5, Math.min(a.y, b.y) - 42, b.x, b.y);
          ctx.stroke();
        }
      };
      drawPairs(pA, '#38f9d7');
      drawPairs(pB, '#e040fb');
      if (sTrig.length > 0 && sBlocks.length > 0) {
        ctx.strokeStyle = '#a78bfa';
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 1.6 / zoom;
        for (const tr of sTrig) {
          for (const sb of sBlocks) {
            ctx.beginPath();
            ctx.moveTo(tr.x, tr.y);
            ctx.lineTo(sb.x, sb.y);
            ctx.stroke();
          }
        }
      }
      const plates = level.entities.filter((e) => e.kind === 'plate');
      if (plates.length > 0 && lasers.length > 0) {
        ctx.strokeStyle = '#ff6a98';
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 1.6 / zoom;
        for (const pl of plates) {
          const px = (pl.col + 0.5) * TILE_SIZE;
          const py = (pl.row + 0.5) * TILE_SIZE;
          for (const ls of lasers) {
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(ls.x, ls.y);
            ctx.stroke();
          }
        }
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Active Selected / Inspected Cell highlight in Editor
    if (overlay.selectedCell && overlay.selectedCell.col >= 0 && overlay.selectedCell.row >= 0) {
      const sx = overlay.selectedCell.col * TILE_SIZE;
      const sy = overlay.selectedCell.row * TILE_SIZE;
      ctx.save();
      ctx.strokeStyle = '#38f9d7';
      ctx.fillStyle = 'rgba(56, 249, 215, 0.14)';
      ctx.lineWidth = 2.8 / zoom;
      ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
      ctx.strokeRect(sx + 1, sy + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      ctx.restore();
    }

    // Hover tile cursor + Live Rotated Ghost Preview
    if (hoverCol >= 0 && hoverCol < level.cols && hoverRow >= 0 && hoverRow < level.rows) {
      const hx = hoverCol * TILE_SIZE;
      const hy = hoverRow * TILE_SIZE;
      const hcx = hx + TILE_SIZE * 0.5;
      const hcy = hy + TILE_SIZE * 0.5;
      const isCorner = (hoverCol === 0 || hoverCol === level.cols - 1) && (hoverRow === 0 || hoverRow === level.rows - 1);
      const isBorder = overlay.allowBorderEdit
        ? isCorner
        : hoverCol === 0 || hoverCol === level.cols - 1 || hoverRow === 0 || hoverRow === level.rows - 1;

      if (activeTool === 'select') {
        ctx.save();
        ctx.strokeStyle = '#8affc8';
        ctx.fillStyle = 'rgba(138, 255, 200, 0.10)';
        ctx.lineWidth = 2.2 / zoom;
        ctx.fillRect(hx, hy, TILE_SIZE, TILE_SIZE);
        const clen = 12;
        ctx.beginPath();
        ctx.moveTo(hx + 2, hy + 2 + clen); ctx.lineTo(hx + 2, hy + 2); ctx.lineTo(hx + 2 + clen, hy + 2);
        ctx.moveTo(hx + TILE_SIZE - 2 - clen, hy + 2); ctx.lineTo(hx + TILE_SIZE - 2, hy + 2); ctx.lineTo(hx + TILE_SIZE - 2, hy + 2 + clen);
        ctx.moveTo(hx + TILE_SIZE - 2, hy + TILE_SIZE - 2 - clen); ctx.lineTo(hx + TILE_SIZE - 2, hy + TILE_SIZE - 2); ctx.lineTo(hx + TILE_SIZE - 2 - clen, hy + TILE_SIZE - 2);
        ctx.moveTo(hx + 2 + clen, hy + TILE_SIZE - 2); ctx.lineTo(hx + 2, hy + TILE_SIZE - 2); ctx.lineTo(hx + 2, hy + TILE_SIZE - 2 - clen);
        ctx.stroke();
        ctx.restore();
      } else if (activeTool === 'rotate') {
        ctx.strokeStyle = '#57d2ff';
        ctx.lineWidth = 2.5 / zoom;
        ctx.strokeRect(hx + 2, hy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.fillStyle = 'rgba(87, 210, 255, 0.14)';
        ctx.fillRect(hx, hy, TILE_SIZE, TILE_SIZE);
        ctx.beginPath();
        ctx.arc(hcx, hcy, 15, -Math.PI * 0.65, Math.PI * 0.85);
        ctx.stroke();
      } else {
        ctx.strokeStyle = isBorder ? '#ff3e7f' : selectedItem ? selectedItem.accentColor : theme.accent;
        ctx.lineWidth = 2.5 / zoom;
        ctx.strokeRect(hx + 1, hy + 1, TILE_SIZE - 2, TILE_SIZE - 2);
        ctx.fillStyle = isBorder ? 'rgba(255, 62, 127, 0.14)' : 'rgba(138, 255, 200, 0.12)';
        ctx.fillRect(hx, hy, TILE_SIZE, TILE_SIZE);

        // Live ghost preview for rotatable items, Thin Beam & Electric Tubes
        if (!isBorder && selectedItem && (activeTool === 'brush' || activeTool === 'rect')) {
          if (selectedItem.layer === 'wire' && selectedItem.wireType && isElectricTube(selectedItem.wireType)) {
            ctx.save();
            ctx.globalAlpha = 0.72;
            this.drawElectricTubeCell(ctx, hcx, hcy, selectedItem.wireType, brushRotation, true, timeSec, theme, false);
            ctx.restore();
          } else if (selectedItem.tileType === TileType.THIN_SOLID) {
            this.drawThinSolidTile(
              ctx,
              hx,
              hy,
              hoverCol,
              hoverRow,
              level.tiles,
              level.rotations,
              brushRotation,
              theme,
              0.72
            );
          } else if (selectedItem.rotatable) {
            ctx.save();
            ctx.translate(hcx, hcy);
            ctx.rotate(brushRotation * Math.PI * 0.5);
            ctx.strokeStyle = selectedItem.accentColor;
            ctx.fillStyle = selectedItem.accentColor;
            ctx.globalAlpha = 0.72;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(0, -18);
            ctx.lineTo(9, -6);
            ctx.lineTo(-9, -6);
            ctx.closePath();
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(0, -6);
            ctx.lineTo(0, 14);
            ctx.stroke();
            ctx.restore();
          }
          if (selectedItem.rotatable) {
            const deg = brushRotation * 90;
            ctx.fillStyle = 'rgba(10, 15, 34, 0.88)';
            ctx.fillRect(hx + 2, hy + 2, 28, 13);
            ctx.fillStyle = '#8affc8';
            ctx.font = '700 9.5px monospace';
            ctx.textAlign = 'left';
            ctx.fillText(`${deg}°`, hx + 5, hy + 11.5);
          }
        }
      }
    }

    ctx.restore();

    // Optional Lightmap preview in Editor
    if (showLighting) {
      this.lightCount = 0;
      for (let c = 3; c < level.cols - 2; c += 7) {
        this.pushLight(c * TILE_SIZE, 2 * TILE_SIZE, 340, '#b5d6ff', 0.72);
      }
      for (const e of level.entities) {
        this.pushLight((e.col + 0.5) * TILE_SIZE, (e.row + 0.5) * TILE_SIZE, 170, theme.accent, 0.65);
      }
      this.renderPass4Lightmap(ctx, camX, camY, viewW, viewH, theme.ambientLight, zoom);
    }
  }

  /** Slim Autotiled Belt Track Conveyor (20px sleek belt profile, seamless horizontal linking, no giant empty box) */
  private drawConveyorTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    col: number,
    row: number,
    tiles: number[][],
    dir: 1 | -1,
    timeSec: number
  ): void {
    const t = tiles[row]?.[col];
    const leftSame = col > 0 && tiles[row]?.[col - 1] === t;
    const rightSame = col < (tiles[0]?.length ?? 0) - 1 && tiles[row]?.[col + 1] === t;
    const belowSolid = this.isStructuralSolid(tiles, tiles[0]?.length ?? 0, tiles.length, col, row + 1);

    c.save();
    c.translate(x, y);

    // Subtle mounting brackets ONLY if resting on a solid floor beneath
    if (belowSolid) {
      c.fillStyle = '#182038';
      c.fillRect(10, 19, 8, 6);
      c.fillRect(TILE_SIZE - 18, 19, 8, 6);
    }

    // 1. Slim Vulcanized Drive Belt Shell (0..20px), flat flush on connected sides, rounded 8px at outer ends
    const padL = leftSame ? 0 : 1;
    const padR = rightSame ? 0 : 1;
    const radL = leftSame ? 0 : 8;
    const radR = rightSame ? 0 : 8;
    const beltW = TILE_SIZE - padL - padR;

    const beltG = c.createLinearGradient(0, 0, 0, 20);
    beltG.addColorStop(0, '#161b2d');
    beltG.addColorStop(0.55, '#0c0f1b');
    beltG.addColorStop(1, '#1a2238');
    c.fillStyle = beltG;
    c.beginPath();
    c.roundRect(padL, 0, beltW, 20, [radL, radR, radR, radL]);
    c.fill();

    // Top/Bottom glowing amber drive trim rails (no internal vertical seams between linked tiles!)
    c.fillStyle = '#ff9f43';
    c.fillRect(padL + (leftSame ? 0 : 6), 0, beltW - (leftSame ? 0 : 6) - (rightSame ? 0 : 6), 2);
    c.fillRect(padL + (leftSame ? 0 : 6), 18, beltW - (leftSame ? 0 : 6) - (rightSame ? 0 : 6), 1.8);
    if (!leftSame) {
      c.strokeStyle = '#ff9f43';
      c.lineWidth = 1.6;
      c.beginPath();
      c.arc(10, 10, 9.2, Math.PI * 0.5, Math.PI * 1.5);
      c.stroke();
    }
    if (!rightSame) {
      c.strokeStyle = '#ff9f43';
      c.lineWidth = 1.6;
      c.beginPath();
      c.arc(TILE_SIZE - 10, 10, 9.2, -Math.PI * 0.5, Math.PI * 0.5);
      c.stroke();
    }

    // 2. Seamlessly scrolling energy chevrons synced to world X phase
    c.save();
    c.beginPath();
    c.roundRect(padL + (leftSame ? 0 : 4), 2.5, beltW - (leftSame ? 0 : 4) - (rightSame ? 0 : 4), 15, 5);
    c.clip();
    const off = ((timeSec * 84 * dir) % 16 + 16) % 16;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (let cx = -16 + off; cx < TILE_SIZE + 16; cx += 16) {
      c.strokeStyle = '#ff9f43';
      c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(cx, 5);
      c.lineTo(cx + dir * 5.5, 10);
      c.lineTo(cx, 15);
      c.stroke();

      c.strokeStyle = 'rgba(255, 240, 210, 0.65)';
      c.lineWidth = 1;
      c.stroke();
    }
    c.restore();

    // 3. Spinning Rotor Roller Drums ONLY at outer terminal ends (or tiny idler pin mid-belt)
    const spinAng = timeSec * 7.5 * dir;
    const drawRoller = (rx: number, radius: number) => {
      c.fillStyle = '#252f4d';
      c.beginPath();
      c.arc(rx, 10, radius, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#9bb2e6';
      c.lineWidth = 1.2;
      c.stroke();

      c.strokeStyle = '#ffd166';
      c.lineWidth = 1.4;
      for (let s = 0; s < 2; s++) {
        const a = spinAng + s * (Math.PI * 0.5);
        c.beginPath();
        c.moveTo(rx - Math.cos(a) * (radius * 0.65), 10 - Math.sin(a) * (radius * 0.65));
        c.lineTo(rx + Math.cos(a) * (radius * 0.65), 10 + Math.sin(a) * (radius * 0.65));
        c.stroke();
      }
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(rx, 10, 1.4, 0, Math.PI * 2);
      c.fill();
    };
    if (!leftSame) drawRoller(9.5, 6.2);
    if (!rightSame) drawRoller(TILE_SIZE - 9.5, 6.2);
    if (leftSame && rightSame) drawRoller(TILE_SIZE * 0.5, 3.2);

    c.restore();
  }

  /** Reworked Voronoi Crystalline Crumble Bridge (jagged faceted basalt deck + animated tremor/shatter) */
  private drawFallTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    alpha = 1,
    shaking = false,
    ghostOnly = false,
    timeSec = 0,
    col = 0
  ): void {
    // Interlocking jagged Voronoi stalactite stone polygons (flat top deck y=0, jagged stone underside y=15..25)
    const shards: Array<Array<[number, number]>> = [
      [[0, 0], [18, 0], [12, 13], [4, 15], [0, 9]],
      [[18, 0], [34, 0], [27, 14], [12, 13]],
      [[34, 0], [50, 0], [45, 11], [27, 14]],
      [[50, 0], [64, 0], [64, 12], [56, 20], [45, 11]],
      [[4, 15], [12, 13], [27, 14], [21, 24], [10, 21]],
      [[27, 14], [45, 11], [56, 20], [40, 23], [21, 24]],
    ];

    c.save();
    c.translate(x, y);

    if (ghostOnly) {
      c.globalAlpha = 0.25;
      c.strokeStyle = '#e29362';
      c.lineWidth = 1.2;
      c.setLineDash([4, 4]);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(64, 0);
      c.lineTo(56, 20);
      c.lineTo(40, 22);
      c.lineTo(21, 23);
      c.lineTo(4, 15);
      c.closePath();
      c.stroke();
      c.setLineDash([]);
      c.restore();
      return;
    }

    c.globalAlpha = alpha;
    const pulse = shaking
      ? 0.92 + 0.08 * Math.sin(timeSec * 32)
      : 0.65 + 0.35 * Math.sin(timeSec * 3.8 + col * 0.8);
    const falling = alpha < 0.99;

    this.drawVoronoiShards(
      c,
      shards,
      shaking ? '#ffb703' : '#df9060',
      shaking ? '#fff2c2' : '#ffd8b4',
      pulse,
      '#1e2438',
      '#29314b',
      '#131826',
      (i) => {
        if (shaking) {
          return [Math.sin(timeSec * 44 + i * 2.1) * 1.3, (i >= 4 ? 1.8 : 0.6) + Math.cos(timeSec * 38 + i) * 1.1];
        }
        if (falling) {
          const spread = (i - 2.5) * (1 - alpha) * 9;
          return [spread, (1 - alpha) * (i % 2 === 0 ? 12 : 4)];
        }
        return [0, 0];
      }
    );

    // Crisp straight illuminated top bridge deck lip
    c.fillStyle = shaking ? '#ffd166' : '#edb08a';
    c.fillRect(0, 0, TILE_SIZE, 1.8);

    c.restore();
  }

  private drawSpikeTile(c: CanvasRenderingContext2D, x: number, y: number, rot: Rotation, theme: ZoneTheme, timeSec = 0): void {
    const glintPhase = (timeSec * 0.65 + (x + y) * 0.004) % 2.4;
    c.save();
    c.translate(x + TILE_SIZE * 0.5, y + TILE_SIZE * 0.5);
    c.rotate(rot * Math.PI * 0.5);
    c.translate(-TILE_SIZE * 0.5, -TILE_SIZE * 0.5);
    c.fillStyle = '#27172a';
    c.fillRect(0, TILE_SIZE - 8, TILE_SIZE, 8);
    for (let i = 0; i < 4; i++) {
      const sx = i * 16;
      c.fillStyle = theme.danger;
      c.beginPath();
      c.moveTo(sx + 1, TILE_SIZE - 8);
      c.lineTo(sx + 8, 22);
      c.lineTo(sx + 15, TILE_SIZE - 8);
      c.closePath();
      c.fill();
      c.fillStyle = '#ffd4e4';
      c.beginPath();
      c.moveTo(sx + 6, TILE_SIZE - 8);
      c.lineTo(sx + 8, 24);
      c.lineTo(sx + 10, TILE_SIZE - 8);
      c.closePath();
      c.fill();
      if (glintPhase < 0.6) {
        const gAlpha = Math.sin((glintPhase / 0.6) * Math.PI) * 0.85;
        c.fillStyle = `rgba(255, 255, 255, ${gAlpha.toFixed(2)})`;
        c.beginPath();
        c.arc(sx + 8, 25, 2.2, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  }

  private drawLiquidTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    tiles: number[][],
    col: number,
    r: number,
    isPlasma: boolean,
    waterFrozen: boolean,
    timeSec: number,
    freezeWave = 0,
    freezeTimer = 0
  ): void {
    const kind = isPlasma ? TileType.PLASMA : TileType.WATER;
    const isTop = r === 0 || tiles[r - 1]?.[col] !== kind;
    if (!isPlasma && waterFrozen) {
      const thawing = freezeTimer > 0 && freezeTimer < 1.5;
      const thawWarn = thawing ? 0.65 + 0.35 * Math.sin(timeSec * 22) : 1;
      const wg = c.createLinearGradient(x, y, x + TILE_SIZE, y + TILE_SIZE);
      wg.addColorStop(0, thawing ? 'rgba(182, 248, 255, 0.72)' : 'rgba(182, 248, 255, 0.92)');
      wg.addColorStop(0.5, 'rgba(92, 208, 245, 0.88)');
      wg.addColorStop(1, 'rgba(42, 134, 182, 0.92)');
      c.fillStyle = wg;
      c.fillRect(x, y, TILE_SIZE, TILE_SIZE);
      c.fillStyle = 'rgba(255, 255, 255, 0.22)';
      c.beginPath();
      c.moveTo(x + 2, y + 2);
      c.lineTo(x + 38, y + 2);
      c.lineTo(x + 14, y + 40);
      c.closePath();
      c.fill();
      c.strokeStyle = `rgba(240, 253, 255, ${(0.82 * thawWarn).toFixed(2)})`;
      c.lineWidth = 2;
      c.strokeRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      c.strokeStyle = thawing ? `rgba(255, 255, 255, ${(0.95 * thawWarn).toFixed(2)})` : 'rgba(255, 255, 255, 0.72)';
      c.lineWidth = thawing ? 2.2 : 1.6;
      c.beginPath();
      c.moveTo(x + 12, y + 20);
      c.lineTo(x + 30, y + 9);
      c.moveTo(x + 30, y + 48);
      c.lineTo(x + 54, y + 26);
      if (thawing) {
        c.moveTo(x + 18, y + 42);
        c.lineTo(x + 42, y + 16);
      }
      c.stroke();
      if (freezeWave > 0.02) {
        c.fillStyle = `rgba(224, 252, 255, ${(freezeWave * 0.52).toFixed(2)})`;
        c.fillRect(x, y, TILE_SIZE, TILE_SIZE);
      }
      return;
    }
    const grad = c.createLinearGradient(x, y, x, y + TILE_SIZE);
    if (isPlasma) {
      grad.addColorStop(0, 'rgba(255, 62, 127, 0.92)');
      grad.addColorStop(1, 'rgba(85, 14, 48, 1)');
    } else {
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.72)');
      grad.addColorStop(1, 'rgba(12, 74, 110, 0.92)');
    }
    c.fillStyle = grad;
    c.fillRect(x, isTop ? y + 8 : y, TILE_SIZE, isTop ? TILE_SIZE - 8 : TILE_SIZE);
    if (isTop) {
      c.strokeStyle = isPlasma ? '#ffd6e6' : '#bae6fd';
      c.lineWidth = isPlasma ? 3 : 2.5;
      c.beginPath();
      const speed = isPlasma ? 8 : 5;
      const freq = isPlasma ? 0.08 : 0.09;
      for (let px = 0; px <= TILE_SIZE; px += 8) {
        const wave = Math.sin(timeSec * speed + (x + px) * freq) * 3;
        if (px === 0) c.moveTo(x + px, y + 10 + wave);
        else c.lineTo(x + px, y + 10 + wave);
      }
      c.stroke();
      if (isPlasma) {
        const rPhase = (timeSec * 1.4 + col * 0.37) % 1;
        c.fillStyle = `rgba(255, 224, 178, ${(0.55 * Math.sin(rPhase * Math.PI)).toFixed(2)})`;
        c.beginPath();
        c.arc(x + 16 + ((col * 19) % 32), y + 12 - rPhase * 5, 2.2, 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  /** Helper computing longitudinal autotile connectivity along local tile Y axis (vertical when rot even, horizontal when rot odd) */
  private getAxisRunInfo(
    tiles: number[][],
    col: number,
    row: number,
    tileType: TileType,
    rot: Rotation,
    skipSet?: Set<number>
  ): { hasTop: boolean; hasBot: boolean; runIndex: number; runLen: number } {
    const rows = tiles.length;
    const cols = tiles[0]?.length ?? 0;
    const stepC = rot % 2 === 1 ? -1 : 0;
    const stepR = rot % 2 === 1 ? 0 : 1;
    // Wait: after +90deg rotation (rot odd), local TOP (y=0 -> -y) faces +X (col+1) and local BOT (+y) faces -X (col-1)
    const matches = (cc: number, rr: number): boolean => {
      if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) return false;
      if (tiles[rr]?.[cc] !== tileType) return false;
      if (skipSet && skipSet.has(rr * cols + cc)) return false;
      return true;
    };
    let prevSteps = 0;
    while (prevSteps < 12 && matches(col - stepC * (prevSteps + 1), row - stepR * (prevSteps + 1))) {
      prevSteps++;
    }
    let nextSteps = 0;
    while (nextSteps < 12 && matches(col + stepC * (nextSteps + 1), row + stepR * (nextSteps + 1))) {
      nextSteps++;
    }
    return {
      hasTop: prevSteps > 0,
      hasBot: nextSteps > 0,
      runIndex: prevSteps,
      runLen: prevSteps + 1 + nextSteps,
    };
  }

  /** Autotiled Laser Gate: emitter pylons only on outer caps + seamless streaming plasma beam across stack */
  private drawLaserGateTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    col: number,
    row: number,
    tiles: number[][],
    rot: Rotation,
    active: boolean,
    theme: ZoneTheme,
    timeSec = 0,
    intensity = active ? 1 : 0,
    cryoFrozen = false
  ): void {
    const { hasTop, hasBot, runIndex } = this.getAxisRunInfo(tiles, col, row, TileType.LASER_GATE, rot);
    const yStart = hasTop ? 0 : 5;
    const yEnd = hasBot ? TILE_SIZE : TILE_SIZE - 5;
    const beamH = yEnd - yStart;

    c.save();
    c.translate(x + TILE_SIZE * 0.5, y + TILE_SIZE * 0.5);
    if (rot % 2 === 1) c.rotate(Math.PI * 0.5);
    c.translate(-TILE_SIZE * 0.5, -TILE_SIZE * 0.5);
    const lx = 32;
    const beamAlpha = clamp(intensity, 0, 1);

    if (beamAlpha > 0.02) {
      const pulse = 0.78 + 0.22 * Math.sin(timeSec * 15);
      // Outer glow sheath: crystalline ice-cyan grind rail when Cryo Freeze [E] is active, red plasma otherwise!
      c.fillStyle = cryoFrozen
        ? `rgba(56, 189, 248, ${(0.42 * pulse * beamAlpha).toFixed(3)})`
        : `rgba(255, 42, 120, ${(0.28 * pulse * beamAlpha).toFixed(3)})`;
      c.fillRect(lx - (cryoFrozen ? 13 : 11) * beamAlpha, yStart, (cryoFrozen ? 26 : 22) * beamAlpha, beamH);
      c.globalAlpha *= beamAlpha;
      c.fillStyle = cryoFrozen ? '#38bdf8' : theme.danger;
      c.fillRect(lx - (cryoFrozen ? 5.5 : 4), yStart, cryoFrozen ? 11 : 8, beamH);
      c.fillStyle = cryoFrozen ? '#e0faff' : '#fff0f6';
      c.fillRect(lx - (cryoFrozen ? 2.4 : 1.5), yStart, cryoFrozen ? 4.8 : 3, beamH);

      // Photonic interference beads racing seamlessly across adjacent stacked laser tiles
      const streamOffset = runIndex * TILE_SIZE;
      const spacing = 44;
      const travel = (timeSec * (cryoFrozen ? 185 : 135)) % spacing;
      for (let py = yStart - 16; py < yEnd + 16; py += spacing) {
        const localPy = py + ((travel - (streamOffset % spacing) + spacing) % spacing);
        if (localPy >= yStart + 2 && localPy <= yEnd - 2) {
          c.fillStyle = cryoFrozen ? '#ffffff' : '#ffffff';
          c.beginPath();
          if (cryoFrozen) {
            c.moveTo(lx, localPy - 5);
            c.lineTo(lx + 5, localPy);
            c.lineTo(lx, localPy + 5);
            c.lineTo(lx - 5, localPy);
            c.closePath();
          } else {
            c.ellipse(lx, localPy, 4.2, 2.2, 0, 0, Math.PI * 2);
          }
          c.fill();
        }
      }
      c.globalAlpha = 1;
    } else {
      // Safe disarmed alignment trace
      c.strokeStyle = 'rgba(56, 249, 215, 0.32)';
      c.lineWidth = 1.4;
      c.setLineDash([4, 5]);
      c.beginPath();
      c.moveTo(lx, hasTop ? 0 : 7);
      c.lineTo(lx, hasBot ? TILE_SIZE : TILE_SIZE - 7);
      c.stroke();
      c.setLineDash([]);
    }

    // Precision emitter pylons ONLY on outer open ends!
    if (!hasTop) {
      c.fillStyle = '#141c33';
      c.strokeStyle = theme.wallEdge;
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(lx - 16, 0);
      c.lineTo(lx + 16, 0);
      c.lineTo(lx + 10, 8);
      c.lineTo(lx - 10, 8);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = active ? '#ff2a78' : '#38f9d7';
      c.fillRect(lx - 6, 4, 12, 3.2);
    }
    if (!hasBot) {
      c.save();
      c.translate(0, TILE_SIZE);
      c.scale(1, -1);
      c.fillStyle = '#141c33';
      c.strokeStyle = theme.wallEdge;
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(lx - 16, 0);
      c.lineTo(lx + 16, 0);
      c.lineTo(lx + 10, 8);
      c.lineTo(lx - 10, 8);
      c.closePath();
      c.fill();
      c.stroke();
      c.fillStyle = active ? '#ff2a78' : '#38f9d7';
      c.fillRect(lx - 6, 4, 12, 3.2);
      c.restore();
    }
    c.restore();
  }

  /** Autotiled Electric Conduit Gate: twin vertical frame rails, glowing animated circuit veins, inward chevrons & smooth retraction */
  private drawEGateTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    col: number,
    row: number,
    tiles: number[][],
    rot: Rotation,
    open: number,
    powered: boolean,
    theme: ZoneTheme,
    timeSec = 0
  ): void {
    const { hasTop, hasBot, runIndex, runLen } = this.getAxisRunInfo(tiles, col, row, TileType.E_GATE, rot);
    const pulse = 0.65 + 0.35 * Math.sin(timeSec * 5.2);
    const closedFrac = 1 - clamp(open, 0, 1);

    c.save();
    c.translate(x + TILE_SIZE * 0.5, y + TILE_SIZE * 0.5);
    if (rot % 2 === 1) c.rotate(Math.PI * 0.5);
    c.translate(-TILE_SIZE * 0.5, -TILE_SIZE * 0.5);

    // 1. Sleek Top & Bottom Emitter Caps ONLY at outer ends
    if (!hasTop) {
      c.fillStyle = '#18213d';
      c.strokeStyle = theme.wallEdge;
      c.lineWidth = 1.3;
      c.beginPath();
      c.roundRect(14, 0, 36, 7, 2);
      c.fill();
      c.stroke();
      c.fillStyle = powered ? theme.accent : '#ff3e7f';
      c.fillRect(19, 3, 26, 2);
    }
    if (!hasBot) {
      c.fillStyle = '#18213d';
      c.strokeStyle = theme.wallEdge;
      c.lineWidth = 1.3;
      c.beginPath();
      c.roundRect(14, TILE_SIZE - 7, 36, 7, 2);
      c.fill();
      c.stroke();
      c.fillStyle = powered ? theme.accent : '#ff3e7f';
      c.fillRect(19, TILE_SIZE - 5, 26, 2);
    }

    // 2. Twin Vertical Guide Rails & Conduit Barrier Core (retracting smoothly when opened)
    const yStart = hasTop ? 0 : 7;
    const yEnd = (hasBot ? TILE_SIZE : TILE_SIZE - 7);
    const span = yEnd - yStart;
    const h = span * closedFrac;
    if (h > 3) {
      // Dark metallic twin side rails with inner channel
      c.fillStyle = '#0c1122';
      c.fillRect(19, yStart, 26, h);
      c.fillStyle = '#1f2947';
      c.fillRect(19, yStart, 4, h);
      c.fillRect(41, yStart, 4, h);

      // Subtle horizontal micro-lattice rungs inside barrier channel
      c.fillStyle = 'rgba(130, 154, 214, 0.2)';
      for (let ry = yStart + 6; ry < yStart + h - 4; ry += 10) {
        c.fillRect(24, ry, 16, 1.5);
      }

      // Glowing outer neon conduit veins along left/right pillars
      const veinColor = powered ? theme.accent : '#ff2e7a';
      c.strokeStyle = veinColor;
      c.globalAlpha = pulse;
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(19, yStart);
      c.lineTo(19, yStart + h);
      c.moveTo(45, yStart);
      c.lineTo(45, yStart + h);
      c.stroke();

      // Traveling energy spark gliding along conduit rails
      const sparkPos = yStart + (((timeSec * 65 + runIndex * 18) % Math.max(8, h)) + Math.max(8, h)) % Math.max(8, h);
      c.fillStyle = '#ffffff';
      c.fillRect(18, sparkPos, 2.2, 4);
      c.fillRect(44, yStart + h - (sparkPos - yStart), 2.2, 4);

      // Centered Lock Chevrons (< >) at middle tile when closed
      c.globalAlpha = 1;
      const isMid = runIndex === Math.floor(runLen * 0.5);
      if (isMid && h > 24) {
        const my = yStart + h * 0.5;
        c.strokeStyle = veinColor;
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(27, my - 5);
        c.lineTo(23, my);
        c.lineTo(27, my + 5);
        c.moveTo(37, my - 5);
        c.lineTo(41, my);
        c.lineTo(37, my + 5);
        c.stroke();
      }
    }
    c.restore();
  }

  /** Autotiled Holographic Hard-Light Energy Bridge (crisp cyan top beam + V-truss lattice + traveling photon pulse) */
  private drawBridgeBeamTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    col: number,
    row: number,
    tiles: number[][],
    charge: number,
    theme: ZoneTheme,
    timeSec = 0
  ): void {
    const leftSame = col > 0 && tiles[row]?.[col - 1] === TileType.BRIDGE;
    const rightSame = col < (tiles[0]?.length ?? 0) - 1 && tiles[row]?.[col + 1] === TileType.BRIDGE;
    const padL = leftSame ? 0 : 7;
    const padR = rightSame ? 0 : 7;
    const spanW = TILE_SIZE - padL - padR;

    c.save();
    c.translate(x, y);

    if (charge > 0.05) {
      const shimmer = 0.78 + 0.22 * Math.sin(timeSec * 6.5 + col * 0.9);
      c.globalAlpha = charge;

      // Soft downward cyan hard-light hologram aura
      const auraG = c.createLinearGradient(0, 0, 0, 20);
      auraG.addColorStop(0, 'rgba(138, 255, 224, 0.36)');
      auraG.addColorStop(1, 'rgba(56, 249, 215, 0)');
      c.fillStyle = auraG;
      c.fillRect(padL, 2, spanW, 18);

      // Razor crisp hard-light truss lattice (chevron V ribs underneath deck!)
      c.strokeStyle = `rgba(116, 245, 255, ${(0.72 * shimmer).toFixed(3)})`;
      c.lineWidth = 1.4;
      c.beginPath();
      const step = 16;
      for (let lx = padL; lx < TILE_SIZE - padR - 4; lx += step) {
        const wSeg = Math.min(step, TILE_SIZE - padR - lx);
        c.moveTo(lx, 3);
        c.lineTo(lx + wSeg * 0.5, 11);
        c.lineTo(lx + wSeg, 3);
      }
      c.stroke();

      // Solid top neon edge & crisp white core deck
      c.fillStyle = theme.accent;
      c.fillRect(padL, 0, spanW, 4);
      c.fillStyle = '#ffffff';
      c.fillRect(padL, 0.8, spanW, 1.8);

      // Animated traveling cyan light packet gliding seamlessly along the bridge
      const pulsePos = (((timeSec * 120 - col * TILE_SIZE) % (TILE_SIZE * 4)) + TILE_SIZE * 4) % (TILE_SIZE * 4);
      if (pulsePos >= padL && pulsePos <= TILE_SIZE - padR) {
        c.fillStyle = '#ffffff';
        c.fillRect(pulsePos - 6, 0, 12, 4.2);
      }
    } else {
      // Disarmed: faint guide laser line + subtle recessed brackets
      c.strokeStyle = 'rgba(116, 245, 255, 0.25)';
      c.lineWidth = 1.2;
      c.setLineDash([4, 5]);
      c.beginPath();
      c.moveTo(padL, 2);
      c.lineTo(TILE_SIZE - padR, 2);
      c.stroke();
      c.setLineDash([]);
    }

    // Outer Sleek Emitter End Caps ONLY at left/right tips
    c.globalAlpha = 1;
    if (!leftSame) {
      c.fillStyle = '#18233f';
      c.strokeStyle = '#74f5ff';
      c.lineWidth = 1.2;
      c.beginPath();
      c.roundRect(0, -1, 8, 13, 2);
      c.fill();
      c.stroke();
    }
    if (!rightSame) {
      c.fillStyle = '#18233f';
      c.strokeStyle = '#74f5ff';
      c.lineWidth = 1.2;
      c.beginPath();
      c.roundRect(TILE_SIZE - 8, -1, 8, 13, 2);
      c.fill();
      c.stroke();
    }

    c.restore();
  }

  /** Reworked Sleek Louvered Gold Vault Key Door (autotiled pillar + horizontal slats + sweeping lock shimmer + smooth retract opening) */
  private drawKeyDoorTile(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    col: number,
    row: number,
    tiles: number[][],
    rot: Rotation,
    unlockedDoors?: Set<number>,
    timeSec = 0,
    openProg = 0
  ): void {
    const { hasTop, hasBot, runIndex, runLen } = this.getAxisRunInfo(
      tiles,
      col,
      row,
      TileType.KEY_DOOR,
      rot,
      unlockedDoors
    );
    const yStart = hasTop ? 0 : 4;
    const yEnd = hasBot ? TILE_SIZE : TILE_SIZE - 4;
    const slabH = yEnd - yStart;
    const ease = clamp(1 - Math.pow(1 - clamp(openProg, 0, 1), 2), 0, 1);
    const pulse = 0.72 + 0.28 * Math.sin(timeSec * 3.8);

    c.save();
    c.translate(x + TILE_SIZE * 0.5, y + TILE_SIZE * 0.5);
    if (rot % 2 === 1) c.rotate(Math.PI * 0.5);
    c.translate(-TILE_SIZE * 0.5, -TILE_SIZE * 0.5);

    if (ease > 0.01) {
      // Glowing cyan/gold energy seam as the vault panels part open
      c.fillStyle = `rgba(255, 224, 128, ${((1 - ease) * 0.55).toFixed(3)})`;
      c.fillRect(28 - ease * 6, yStart, 8 + ease * 12, slabH);
    }

    const panelW = Math.max(0, 14 * (1 - ease));
    if (panelW > 0.4) {
      // 1. Sleek Narrow Bronze/Espresso Louvered Vault Pillar parting left & right from center seam
      const dg = c.createLinearGradient(18, 0, 46, 0);
      dg.addColorStop(0, '#1f1708');
      dg.addColorStop(0.5, '#3b2b10');
      dg.addColorStop(1, '#181105');
      c.fillStyle = dg;
      c.fillRect(18, yStart, panelW, slabH);
      c.fillRect(46 - panelW, yStart, panelW, slabH);

      // Repeating horizontal metallic louver slats
      c.fillStyle = 'rgba(0, 0, 0, 0.36)';
      for (let sy = yStart + 4; sy < yEnd - 2; sy += 8) {
        c.fillRect(19, sy, Math.max(0, panelW - 1), 2);
        c.fillRect(46 - panelW, sy, Math.max(0, panelW - 1), 2);
        c.fillStyle = 'rgba(255, 209, 102, 0.14)';
        c.fillRect(19, sy + 2, Math.max(0, panelW - 1), 1);
        c.fillRect(46 - panelW, sy + 2, Math.max(0, panelW - 1), 1);
        c.fillStyle = 'rgba(0, 0, 0, 0.36)';
      }

      // Crisp continuous golden outer trim rails
      c.strokeStyle = '#ffd166';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(18, yStart);
      c.lineTo(18, yEnd);
      c.moveTo(46, yStart);
      c.lineTo(46, yEnd);
      c.stroke();

      // Animated subtle vertical golden security scan shimmer gliding down the louvers
      if (ease < 0.15) {
        const scanPeriod = Math.max(1, runLen) * TILE_SIZE;
        const scanLocal = ((timeSec * 72) % scanPeriod) - runIndex * TILE_SIZE;
        if (scanLocal >= yStart - 10 && scanLocal <= yEnd + 10) {
          const sg = c.createLinearGradient(0, scanLocal - 10, 0, scanLocal + 10);
          sg.addColorStop(0, 'rgba(255, 224, 128, 0)');
          sg.addColorStop(0.5, 'rgba(255, 224, 128, 0.22)');
          sg.addColorStop(1, 'rgba(255, 224, 128, 0)');
          c.fillStyle = sg;
          c.fillRect(19, Math.max(yStart, scanLocal - 10), 26, 20);
        }
      }
    }

    // Top & Bottom flat armored pedestal end-caps ONLY on outer ends!
    const capAlpha = clamp(1 - ease * 0.85, 0.15, 1);
    c.globalAlpha *= capAlpha;
    if (!hasTop) {
      c.fillStyle = '#18213d';
      c.strokeStyle = '#ffd166';
      c.lineWidth = 1.4;
      c.beginPath();
      c.roundRect(13, 0, 38, 6, 2);
      c.fill();
      c.stroke();
      c.fillStyle = '#ffd166';
      c.fillRect(19, 2, 26, 2);
    }
    if (!hasBot) {
      c.fillStyle = '#18213d';
      c.strokeStyle = '#ffd166';
      c.lineWidth = 1.4;
      c.beginPath();
      c.roundRect(13, TILE_SIZE - 6, 38, 6, 2);
      c.fill();
      c.stroke();
      c.fillStyle = '#ffd166';
      c.fillRect(19, TILE_SIZE - 4, 26, 2);
    }

    // 2. Centered Octagonal Gold Biometric Keyhole Medallion (once per door stack!)
    const drawMedallionAtY = runLen % 2 === 1 ? (runIndex === (runLen - 1) >> 1 ? 32 : null) : runIndex === runLen >> 1 ? 0 : null;
    const medAlpha = clamp(1 - ease * 2.2, 0, 1);
    if (drawMedallionAtY !== null && medAlpha > 0.02) {
      c.globalAlpha = medAlpha;
      // Soft pulsing lock aura
      c.fillStyle = `rgba(255, 209, 102, ${(0.22 * pulse).toFixed(3)})`;
      c.beginPath();
      c.arc(32, drawMedallionAtY, 15 + ease * 10, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = '#1a1206';
      c.strokeStyle = '#ffd166';
      c.lineWidth = 2;
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + Math.PI / 8;
        const ox = 32 + Math.cos(a) * 11.5 * (1 + ease * 0.3);
        const oy = drawMedallionAtY + Math.sin(a) * 11.5 * (1 + ease * 0.3);
        if (i === 0) c.moveTo(ox, oy);
        else c.lineTo(ox, oy);
      }
      c.closePath();
      c.fill();
      c.stroke();

      c.fillStyle = '#ffe599';
      c.beginPath();
      c.arc(32, drawMedallionAtY - 2.2, 3.6, 0, Math.PI * 2);
      c.fill();
      c.fillRect(30.2, drawMedallionAtY - 0.8, 3.6, 6.2);
    }

    c.restore();
  }

  /** Energy Recharge & Save Station Pod (charging gantry arch, battery charge cells, energy pad) */
  private drawCheckpointVisual(
    c: CanvasRenderingContext2D,
    cx: number,
    floorY: number,
    isAct: boolean,
    timeSec: number,
    theme: ZoneTheme,
    deployProg?: number
  ): void {
    const pulse = 0.7 + 0.3 * Math.sin(timeSec * 4.6);
    const dp = clamp(deployProg ?? (isAct ? 1 : 0), 0, 1);
    const showActive = isAct || dp > 0.04;
    c.save();

    // 1. Wide Stepped Alloy Charging Pad Base (54px wide on the floor)
    c.fillStyle = '#10172b';
    c.strokeStyle = showActive ? '#38f9d7' : theme.wallEdge;
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(cx - 27, floorY);
    c.lineTo(cx - 21, floorY - 9);
    c.lineTo(cx + 21, floorY - 9);
    c.lineTo(cx + 27, floorY);
    c.closePath();
    c.fill();
    c.stroke();

    // Glowing floor energy strip where player stands to recharge
    c.fillStyle = showActive ? '#38f9d7' : '#3d507d';
    c.fillRect(cx - 16, floorY - 8.5, 32, 3);

    // 2. Curved Rear Energy Gantry Arch & Overhead Inductor Canopy
    c.fillStyle = '#17223d';
    c.strokeStyle = showActive ? '#38f9d7' : '#53679e';
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(cx - 21, floorY - 9);
    c.lineTo(cx - 22, floorY - 56);
    c.lineTo(cx - 10, floorY - 68);
    c.lineTo(cx + 18, floorY - 68);
    c.lineTo(cx + 22, floorY - 61);
    c.lineTo(cx + 11, floorY - 61);
    c.lineTo(cx - 13, floorY - 52);
    c.lineTo(cx - 13, floorY - 9);
    c.closePath();
    c.fill();
    c.stroke();

    // Twin overhead emitter prongs pointing onto charging pad
    c.fillStyle = '#24355e';
    c.fillRect(cx - 5, floorY - 61, 4, 6);
    c.fillRect(cx + 7, floorY - 61, 4, 6);
    c.fillStyle = showActive ? '#8affc8' : '#7a8fc7';
    c.fillRect(cx - 4.5, floorY - 55, 3, 2);
    c.fillRect(cx + 7.5, floorY - 55, 3, 2);

    // 3. 4-Segment Vertical Energy Battery Meter along the Left Gantry Spine
    const barCount = 4;
    for (let i = 0; i < barCount; i++) {
      const by = floorY - 19 - i * 8;
      const barLit = dp * barCount >= i + 0.3;
      c.fillStyle = barLit ? (i >= 2 ? '#8affc8' : '#38f9d7') : i === 0 ? `rgba(255, 195, 77, ${(0.5 + 0.35 * pulse).toFixed(2)})` : '#1d2846';
      c.fillRect(cx - 19.5, by, 4.5, 5);
      if (barLit || i === 0) {
        c.fillStyle = '#ffffff';
        c.globalAlpha = barLit ? 0.55 : 0.25;
        c.fillRect(cx - 19.5, by, 4.5, 1.5);
        c.globalAlpha = 1;
      }
    }

    // 4. Active Plasma Energy Charging Column & Rising Charge Motes (smoothly rises with deployProg)
    if (showActive) {
      const beamH = 47 * dp;
      const beamTop = floorY - 9 - beamH;
      const colG = c.createLinearGradient(0, beamTop, 0, floorY - 9);
      colG.addColorStop(0, `rgba(56, 249, 215, ${(0.34 * dp).toFixed(3)})`);
      colG.addColorStop(0.5, `rgba(138, 255, 200, ${(0.16 * dp).toFixed(3)})`);
      colG.addColorStop(1, `rgba(56, 249, 215, ${(0.42 * dp).toFixed(3)})`);
      c.fillStyle = colG;
      c.fillRect(cx - 12, beamTop, 28, beamH);

      // Ascending harmonic energy rings charging Nova inside bay
      for (let i = 0; i < 2; i++) {
        const p = (timeSec * 1.15 + i * 0.5) % 1;
        const ry = floorY - 12 - p * Math.max(8, 42 * dp);
        c.strokeStyle = `rgba(138, 255, 200, ${((1 - p) * 0.85 * dp).toFixed(3)})`;
        c.lineWidth = 1.6;
        c.beginPath();
        c.ellipse(cx + 2, ry, 12, 3.2, 0, 0, Math.PI * 2);
        c.stroke();
      }
    } else {
      // Soft standby charging pulse ring above floor pad
      c.strokeStyle = `rgba(116, 152, 224, ${(0.35 + 0.25 * pulse).toFixed(3)})`;
      c.lineWidth = 1.3;
      c.beginPath();
      c.ellipse(cx + 2, floorY - 14, 11, 3, 0, 0, Math.PI * 2);
      c.stroke();
    }

    // Overhead station status crystal indicator
    c.fillStyle = showActive ? '#38f9d7' : '#ffb703';
    c.beginPath();
    c.arc(cx + 3, floorY - 64.5, 2.8, 0, Math.PI * 2);
    c.fill();

    c.restore();
  }

  /** High-Visibility Pressure Plate Button (side beacon pylons + spring-smoothed glowing trigger cap + holographic guide chevron) */
  private drawPlateVisual(
    c: CanvasRenderingContext2D,
    px: number,
    py: number,
    rot: Rotation | undefined,
    depressedAmt: number | boolean,
    theme: ZoneTheme,
    timeSec = 0
  ): void {
    const amt = typeof depressedAmt === 'boolean' ? (depressedAmt ? 1 : 0) : clamp(depressedAmt, 0, 1);
    const depressed = amt > 0.45;
    const dep = amt * 4.5;
    const pulse = 0.68 + 0.32 * Math.sin(timeSec * 4.5);
    const capCol = depressed ? '#38f9d7' : '#ff3870';
    const rimCol = depressed ? '#c4fff4' : '#ffa6c1';
    c.save();
    c.translate(px, py);
    if (rot === 2) c.scale(1, -1);

    // 1. Soft Vertical Signal Beam Cone rising directly from the pad so plates read clearly in dark sectors
    const beamG = c.createLinearGradient(0, -34, 0, -4);
    beamG.addColorStop(0, depressed ? 'rgba(56, 249, 215, 0)' : 'rgba(255, 56, 112, 0)');
    beamG.addColorStop(1, depressed ? `rgba(56, 249, 215, ${(0.28 * pulse).toFixed(3)})` : `rgba(255, 56, 112, ${(0.28 * pulse).toFixed(3)})`);
    c.fillStyle = beamG;
    c.beginPath();
    c.moveTo(15, -6);
    c.lineTo(19, -34);
    c.lineTo(TILE_SIZE - 19, -34);
    c.lineTo(TILE_SIZE - 15, -6);
    c.closePath();
    c.fill();

    // 2. Wide High-Contrast Gunmetal Pedestal Housing (52px wide x 7px tall)
    c.fillStyle = '#1b2747';
    c.strokeStyle = depressed ? '#5ae8d2' : '#7b93cc';
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(6, 0);
    c.lineTo(10, -7);
    c.lineTo(TILE_SIZE - 10, -7);
    c.lineTo(TILE_SIZE - 6, 0);
    c.closePath();
    c.fill();
    c.stroke();

    // 3. Twin Side Indicator Pylons with Bright Pulsing Beacons (make silhouette unmistakable)
    for (const bx of [8.5, TILE_SIZE - 13.5]) {
      c.fillStyle = '#24345c';
      c.strokeStyle = '#6f8ad1';
      c.lineWidth = 1;
      c.fillRect(bx, -11, 5, 11);
      c.strokeRect(bx, -11, 5, 11);
      c.fillStyle = capCol;
      c.globalAlpha = 0.72 + 0.28 * pulse;
      c.fillRect(bx + 0.8, -10.2, 3.4, 3.6);
      c.globalAlpha = 1;
    }

    // 4. Bold Beveled Trigger Cap (36px wide, smoothly depresses downward when active)
    c.fillStyle = capCol;
    c.strokeStyle = rimCol;
    c.lineWidth = 1.25;
    c.beginPath();
    c.moveTo(14, -7);
    c.lineTo(16.5, -13 + dep);
    c.lineTo(TILE_SIZE - 16.5, -13 + dep);
    c.lineTo(TILE_SIZE - 14, -7);
    c.closePath();
    c.fill();
    c.stroke();

    // Crisp bright top specular strip
    c.fillStyle = '#ffffff';
    c.globalAlpha = 0.9;
    c.fillRect(19, -12.3 + dep, TILE_SIZE - 38, 1.8);
    c.globalAlpha = 1;

    // 5. Floating Holographic Guide Indicator above plate (bobbing downward chevron when unpressed, steady glow line when active)
    if (!depressed) {
      const bob = Math.sin(timeSec * 3.8) * 2.2;
      const cy = -21 + bob;
      c.strokeStyle = `rgba(255, 130, 168, ${(0.72 + 0.28 * pulse).toFixed(3)})`;
      c.lineWidth = 2;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(26, cy - 3);
      c.lineTo(32, cy + 2.5);
      c.lineTo(38, cy - 3);
      c.stroke();
    } else {
      c.strokeStyle = 'rgba(130, 255, 232, 0.88)';
      c.lineWidth = 2;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(24, -15);
      c.lineTo(40, -15);
      c.stroke();
    }

    c.restore();
  }

  private drawPlatformVisual(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    timeSec: number,
    theme: ZoneTheme,
    dirHint?: string
  ): void {
    c.save();
    c.translate(x, y);

    // Thruster Plasma Plumes underneath with soft radial hover glow
    const flicker = 0.72 + 0.28 * Math.sin(timeSec * 24);
    const plumeH = 6 + Math.sin(timeSec * 18) * 2.4;
    for (const tx of [-w * 0.3, w * 0.3]) {
      const pg = c.createLinearGradient(0, h * 0.5, 0, h * 0.5 + plumeH + 6);
      pg.addColorStop(0, '#ffffff');
      pg.addColorStop(0.35, theme.accent);
      pg.addColorStop(1, 'rgba(56, 249, 215, 0)');
      c.fillStyle = pg;
      c.globalAlpha = flicker;
      c.beginPath();
      c.moveTo(tx - 10, h * 0.5);
      c.lineTo(tx + 10, h * 0.5);
      c.lineTo(tx + 5, h * 0.5 + plumeH + 5);
      c.lineTo(tx - 5, h * 0.5 + plumeH + 5);
      c.closePath();
      c.fill();
    }
    c.globalAlpha = 1;

    // Tapered Aero-Hover Skiff Chassis
    const deckG = c.createLinearGradient(0, -h * 0.5, 0, h * 0.5);
    deckG.addColorStop(0, '#3a4b7d');
    deckG.addColorStop(0.45, theme.wall);
    deckG.addColorStop(1, '#10162b');
    c.fillStyle = deckG;
    c.strokeStyle = theme.accent;
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(-w * 0.5 + 8, -h * 0.5);
    c.lineTo(w * 0.5 - 8, -h * 0.5);
    c.lineTo(w * 0.5, 0);
    c.lineTo(w * 0.5 - 6, h * 0.5);
    c.lineTo(-w * 0.5 + 6, h * 0.5);
    c.lineTo(-w * 0.5, 0);
    c.closePath();
    c.fill();
    c.stroke();

    // Top luminous grip strip + wing status lights
    c.fillStyle = '#e8f9ff';
    c.globalAlpha = 0.72;
    c.fillRect(-w * 0.38, -h * 0.5 + 1.5, w * 0.76, 2);
    c.globalAlpha = 1;
    c.fillStyle = theme.accent;
    c.fillRect(-w * 0.44, -2, 6, 4);
    c.fillRect(w * 0.44 - 6, -2, 6, 4);

    if (dirHint) {
      c.fillStyle = '#ffffff';
      c.font = '700 10px monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(dirHint, 0, 1);
    }
    c.restore();
  }

  private drawCrateVisual(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    floating: boolean,
    docked: boolean,
    bobPhase: number,
    timeSec: number,
    theme: ZoneTheme
  ): void {
    const bob = floating && !docked ? Math.sin(bobPhase) * 3 : 0;
    c.save();
    c.translate(x, y + bob);
    if (floating && !docked) {
      c.strokeStyle = '#57d2ff';
      c.globalAlpha = 0.55;
      c.lineWidth = 1.6;
      c.setLineDash([6, 4]);
      c.beginPath();
      c.arc(0, 0, 31, timeSec * 1.4, timeSec * 1.4 + Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      c.globalAlpha = 1;
    }

    // Armored Cargo Chassis
    const fg = c.createLinearGradient(-22, -22, 22, 22);
    if (floating) {
      fg.addColorStop(0, '#36567d');
      fg.addColorStop(0.5, '#1d304d');
      fg.addColorStop(1, '#101a2e');
    } else {
      fg.addColorStop(0, '#6e4d2d');
      fg.addColorStop(0.55, '#47301b');
      fg.addColorStop(1, '#26180d');
    }
    c.fillStyle = fg;
    c.beginPath();
    c.roundRect(-22, -22, 44, 44, 6);
    c.fill();
    c.strokeStyle = docked ? '#38f9d7' : floating ? '#57d2ff' : '#ffb03a';
    c.lineWidth = 2;
    c.stroke();

    // Recessed structural X-trusses
    c.strokeStyle = floating ? 'rgba(87, 210, 255, 0.3)' : 'rgba(255, 176, 58, 0.28)';
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(-15, -15);
    c.lineTo(15, 15);
    c.moveTo(15, -15);
    c.lineTo(-15, 15);
    c.stroke();

    // Corner bumper guards / micro-thrusters
    c.fillStyle = docked ? '#38f9d7' : floating ? '#9ce7ff' : '#ffd166';
    for (const [bx, by] of [[-17, -17], [13, -17], [-17, 13], [13, 13]]) {
      c.fillRect(bx, by, 4, 4);
    }

    // Center Mass Core / Levitation Diamond
    c.fillStyle = '#090e1c';
    c.beginPath();
    c.arc(0, 0, 10, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = docked ? '#38f9d7' : floating ? '#57d2ff' : '#ffb03a';
    c.lineWidth = 1.6;
    c.stroke();

    c.fillStyle = docked ? '#38f9d7' : floating ? '#57d2ff' : '#ffd166';
    if (floating) {
      c.beginPath();
      c.moveTo(0, -6);
      c.lineTo(6, 0);
      c.lineTo(0, 6);
      c.lineTo(-6, 0);
      c.closePath();
      c.fill();
    } else {
      c.beginPath();
      c.arc(0, 0, 4.5, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  private drawShardOrKeyVisual(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    kind: 'shard' | 'mega_shard' | 'key',
    timeSec: number,
    phase: number,
    theme: ZoneTheme
  ): void {
    c.save();
    c.translate(cx, cy);
    if (kind === 'key') {
      c.strokeStyle = '#ffd166';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(-7, 0, 7, 0, Math.PI * 2);
      c.stroke();
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(15, 0);
      c.moveTo(10, 0);
      c.lineTo(10, 6);
      c.moveTo(15, 0);
      c.lineTo(15, 6);
      c.stroke();
    } else {
      const sc = kind === 'mega_shard' ? 1.55 : 1;
      c.scale(sc, sc);
      c.rotate(Math.sin(timeSec * 2.2 + phase) * 0.2);
      c.fillStyle = kind === 'mega_shard' ? '#fff275' : theme.accent;
      c.beginPath();
      c.moveTo(0, -13);
      c.lineTo(9, 0);
      c.lineTo(0, 13);
      c.lineTo(-9, 0);
      c.closePath();
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.moveTo(0, -7);
      c.lineTo(4, 0);
      c.lineTo(0, 7);
      c.lineTo(-4, 0);
      c.closePath();
      c.fill();
    }
    c.restore();
  }

  private drawSpecialTilesRange(
    ctx: CanvasRenderingContext2D,
    level: LevelData,
    theme: ZoneTheme,
    timeSec: number,
    visC0: number,
    visC1: number,
    visR0: number,
    visR1: number
  ): void {
    const startR = Math.max(0, visR0);
    const endR = Math.min(level.rows - 1, visR1);
    const startC = Math.max(0, visC0);
    const endC = Math.min(level.cols - 1, visC1);

    for (let r = startR; r <= endR; r++) {
      for (let col = startC; col <= endC; col++) {
        const t = level.tiles[r][col];
        const rot = ((level.rotations?.[r]?.[col] ?? 0) & 3) as Rotation;
        const x = col * TILE_SIZE;
        const y = r * TILE_SIZE;
        if (t === TileType.ANTIGRAV) {
          ctx.fillStyle = 'rgba(138, 255, 200, 0.11)';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = 'rgba(138, 255, 200, 0.18)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, y + 20);
          ctx.lineTo(x + TILE_SIZE, y + 20);
          ctx.moveTo(x, y + 46);
          ctx.lineTo(x + TILE_SIZE, y + 46);
          ctx.stroke();
          ctx.fillStyle = 'rgba(138, 255, 200, 0.48)';
          const topT = level.tiles[r - 1]?.[col];
          const botT = level.tiles[r + 1]?.[col];
          const leftT = level.tiles[r]?.[col - 1];
          const rightT = level.tiles[r]?.[col + 1];
          if (topT !== TileType.ANTIGRAV && topT !== TileType.SOLID) ctx.fillRect(x, y, TILE_SIZE, 2.5);
          if (botT !== TileType.ANTIGRAV && botT !== TileType.SOLID) ctx.fillRect(x, y + TILE_SIZE - 2.5, TILE_SIZE, 2.5);
          if (leftT !== TileType.ANTIGRAV && leftT !== TileType.SOLID) ctx.fillRect(x, y, 2.5, TILE_SIZE);
          if (rightT !== TileType.ANTIGRAV && rightT !== TileType.SOLID) ctx.fillRect(x + TILE_SIZE - 2.5, y, 2.5, TILE_SIZE);
        } else if (t === TileType.ONEWAY) {
          this.drawOneWayTile(ctx, x, y, rot, theme, timeSec);
        } else if (t === TileType.THIN_SOLID) {
          this.drawThinSolidTile(ctx, x, y, col, r, level.tiles, level.rotations, rot, theme);
        } else if (t === TileType.BRIDGE_DECK) {
          this.drawBridgeDeckTile(ctx, x, y, col, r, rot, level.tiles, theme, 0, timeSec);
        } else if (t === TileType.BOUNCE) {
          this.drawBouncePadTile(ctx, x, y, rot, timeSec, 0);
        } else if (t === TileType.CONVEY_L || t === TileType.CONVEY_R) {
          this.drawConveyorTile(ctx, x, y, col, r, level.tiles, t === TileType.CONVEY_R ? 1 : -1, timeSec);
        } else if (t === TileType.CRACK) {
          this.drawCrackedWallTile(ctx, x, y, col, r, level.tiles, theme, timeSec);
        } else if (t === TileType.PORTAL_A || t === TileType.PORTAL_B) {
          this.drawPortalTile(ctx, x, y, t === TileType.PORTAL_A, rot, timeSec, 0);
        } else if (t === TileType.SWITCH_TRIG) {
          this.drawSwitchTriggerTile(ctx, x, y, true, timeSec, 0);
        } else if (t === TileType.SWITCH_A || t === TileType.SWITCH_B) {
          const isA = t === TileType.SWITCH_A;
          this.drawSwitchBlockTile(ctx, x, y, isA, isA, false, timeSec);
        } else if (t === TileType.FALL) {
          this.drawFallTile(ctx, x, y, 1, false, false, timeSec, col);
        } else if (t === TileType.SPIKE) {
          this.drawSpikeTile(ctx, x, y, rot, theme);
        } else if (t === TileType.PLASMA) {
          this.drawLiquidTile(ctx, x, y, level.tiles, col, r, true, false, timeSec);
        } else if (t === TileType.WATER) {
          this.drawLiquidTile(ctx, x, y, level.tiles, col, r, false, false, timeSec);
        } else if (t === TileType.LASER_GATE) {
          this.drawLaserGateTile(ctx, x, y, col, r, level.tiles, rot, true, theme, timeSec);
        } else if (t === TileType.E_GATE) {
          this.drawEGateTile(ctx, x, y, col, r, level.tiles, rot, 0, true, theme, timeSec);
        } else if (t === TileType.BRIDGE) {
          this.drawBridgeBeamTile(ctx, x, y, col, r, level.tiles, 1, theme, timeSec);
        } else if (t === TileType.KEY_DOOR) {
          this.drawKeyDoorTile(ctx, x, y, col, r, level.tiles, rot, undefined, timeSec);
        } else if (t === TileType.DREAM) {
          this.drawDreamBlockTile(ctx, x, y, timeSec, false);
        } else if (t === TileType.WIND) {
          this.drawWindTurbineTile(ctx, x, y, rot, timeSec, false);
        } else if (t === TileType.BEAT_A || t === TileType.BEAT_B) {
          const isA = t === TileType.BEAT_A;
          this.drawBeatBlockTile(ctx, x, y, isA, isA, false, timeSec, 0, 1.6);
        } else if (t === TileType.BUMPER) {
          this.drawTurboBumperTile(ctx, x, y, rot, timeSec, 0);
        } else if (t === TileType.GLASS) {
          this.drawCryoGlassTile(ctx, x, y, 'solid', 0, false, timeSec);
        } else if (t === TileType.ELECTRO_WALL) {
          this.drawElectroWallTile(ctx, x, y, col, r, level.tiles, timeSec);
        } else if (t === TileType.TESLA_NODE) {
          this.drawTeslaNodeTile(ctx, x, y, timeSec, false);
        } else if (t === TileType.CRYO_PISTON) {
          this.drawCryoPistonTile(ctx, x, y, rot, 0, 3, timeSec, true);
        } else if (t === TileType.KINETIC_MEM) {
          this.drawKineticMemTile(ctx, x, y, timeSec, null);
        }
      }
    }
  }

  private drawWiringPreviewRange(
    ctx: CanvasRenderingContext2D,
    level: LevelData,
    cacheKey: string,
    theme: ZoneTheme,
    timeSec: number,
    visC0: number,
    visC1: number,
    visR0: number,
    visR1: number
  ): void {
    const total = level.cols * level.rows;
    if (this.editorWireBuf.length !== total) this.editorWireBuf = new Uint8Array(total);
    if (this.editorWireKey !== cacheKey) {
      this.editorWireKey = cacheKey;
      this.editorCapsCache.clear();
      this.editorSwitchCache.clear();
      for (let r = 0; r < level.rows; r++) {
        for (let c = 0; c < level.cols; c++) {
          const wt = level.wires[r][c];
          if (wt === WireType.CAPACITOR) this.editorCapsCache.set(r * level.cols + c, 1);
          else if (wt === WireType.SWITCH) this.editorSwitchCache.add(r * level.cols + c);
        }
      }
      computeWiringPower({
        cols: level.cols,
        rows: level.rows,
        tiles: level.tiles,
        wires: level.wires,
        rotations: level.rotations,
        activeSwitches: this.editorSwitchCache,
        activePlates: [],
        aliveParasites: [],
        capacitorCharges: this.editorCapsCache,
        outPowered: this.editorWireBuf,
      });
    }
    this.drawWiringLayer(
      ctx,
      level.tiles,
      level.wires,
      level.rotations,
      level.cols,
      level.rows,
      this.editorWireBuf,
      this.editorSwitchCache,
      this.editorCapsCache,
      timeSec,
      theme,
      null,
      null,
      visC0,
      visC1,
      visR0,
      visR1
    );
  }

  private drawStaticEntitiesRange(
    ctx: CanvasRenderingContext2D,
    level: LevelData,
    theme: ZoneTheme,
    timeSec: number,
    visC0: number,
    visC1: number,
    visR0: number,
    visR1: number
  ): void {
    for (const e of level.entities) {
      const cullPad =
        e.kind === 'plat_h' || e.kind === 'plat_v' || e.kind === 'plat_arc' || e.kind === 'zip_track' ? 15 : 2;
      if (
        e.col < visC0 - cullPad ||
        e.col > visC1 + cullPad ||
        e.row < visR0 - cullPad ||
        e.row > visR1 + cullPad
      ) {
        continue;
      }
      const cx = (e.col + 0.5) * TILE_SIZE;
      const cy = (e.row + 0.5) * TILE_SIZE;
      const floorY = (e.row + 1) * TILE_SIZE;
      const rot = ((e.rotation ?? 0) & 3) as Rotation;

      if (e.kind === 'spawn') {
        ctx.fillStyle = 'rgba(138, 255, 200, 0.16)';
        ctx.fillRect(e.col * TILE_SIZE + 4, e.row * TILE_SIZE + 4, TILE_SIZE - 8, TILE_SIZE - 8);
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = 2;
        ctx.strokeRect(e.col * TILE_SIZE + 4, e.row * TILE_SIZE + 4, TILE_SIZE - 8, TILE_SIZE - 8);
        ctx.fillStyle = '#e6f2ff';
        ctx.beginPath();
        ctx.roundRect(cx - 12, cy - 14, 24, 28, 7);
        ctx.fill();
        ctx.fillStyle = theme.accent;
        ctx.fillRect(cx - 4, cy - 9, 12, 6);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('SPAWN', cx, e.row * TILE_SIZE + 14);
      } else if (e.kind === 'exit') {
        this.drawExitPortal(ctx, cx, floorY, timeSec, theme, true);
      } else if (e.kind === 'room_door') {
        this.drawRoomDoorPortal(
          ctx,
          cx,
          cy,
          rot,
          Boolean(e.targetRoomId),
          timeSec,
          e.doorLabel || (e.targetRoomId ? 'LINKED' : 'UNLINKED')
        );
      } else if (e.kind === 'ability_pickup') {
        this.drawAbilityCapsule(ctx, cx, cy, e.abilityKey ?? 'dash', timeSec);
      } else if (e.kind === 'story_trigger') {
        ctx.save();
        ctx.strokeStyle = '#c08bff';
        ctx.fillStyle = 'rgba(192, 139, 255, 0.14)';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.8;
        ctx.fillRect(e.col * TILE_SIZE + 6, e.row * TILE_SIZE + 6, TILE_SIZE - 12, TILE_SIZE - 12);
        ctx.strokeRect(e.col * TILE_SIZE + 6, e.row * TILE_SIZE + 6, TILE_SIZE - 12, TILE_SIZE - 12);
        ctx.setLineDash([]);
        ctx.fillStyle = '#e7d1ff';
        ctx.font = '700 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('STORY', cx, cy + 3);
        ctx.restore();
      } else if (e.kind === 'checkpoint') {
        this.drawCheckpointVisual(ctx, cx, floorY, false, timeSec, theme);
      } else if (e.kind === 'plate') {
        const py = rot === 2 ? e.row * TILE_SIZE : floorY;
        this.drawPlateVisual(ctx, e.col * TILE_SIZE, py, rot, false, theme, timeSec);
      } else if (e.kind === 'crate' || e.kind === 'float_crate') {
        this.drawCrateVisual(ctx, cx, cy, e.kind === 'float_crate', false, timeSec * 2.4, timeSec, theme);
      } else if (e.kind === 'plat_h' || e.kind === 'plat_v') {
        const isH = e.kind === 'plat_h';
        const distPx = clamp(Number(e.moveDist ?? (isH ? 1.3 : 1.85)), 0.2, 12) * TILE_SIZE;
        const spd = clamp(Number(e.moveSpeed ?? (isH ? 1.15 : 1.05)), 0.1, 6);
        const phase = isH ? e.col * 0.4 : 1.2 + e.row * 0.4;
        const baseY = isH ? cy + 16 : cy;
        const offset = Math.sin(timeSec * spd + phase) * distPx;
        const px = isH ? cx + offset : cx;
        const py = isH ? baseY : baseY + offset;

        ctx.save();
        ctx.strokeStyle = 'rgba(121, 140, 224, 0.48)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        if (isH) {
          ctx.moveTo(cx - distPx, baseY);
          ctx.lineTo(cx + distPx, baseY);
        } else {
          ctx.moveTo(cx, baseY - distPx);
          ctx.lineTo(cx, baseY + distPx);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(121, 140, 224, 0.75)';
        if (isH) {
          ctx.beginPath();
          ctx.arc(cx - distPx, baseY, 3.5, 0, Math.PI * 2);
          ctx.arc(cx + distPx, baseY, 3.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(cx, baseY - distPx, 3.5, 0, Math.PI * 2);
          ctx.arc(cx, baseY + distPx, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
        // Subtle anchor origin pip
        ctx.fillStyle = 'rgba(138, 255, 200, 0.72)';
        ctx.beginPath();
        ctx.arc(cx, baseY, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        this.drawPlatformVisual(ctx, px, py, isH ? 128 : 118, 18, timeSec, theme, isH ? '◄ ►' : '▲ ▼');
      } else if (e.kind === 'plat_arc') {
        const radiusPx = (e.arcRadius ?? 2.2) * TILE_SIZE;
        const deg = e.arcDeg ?? 150;
        const spd = e.moveSpeed ?? 1.2;
        const cAng = rot === 0 ? Math.PI * 0.5 : rot === 1 ? Math.PI : rot === 2 ? -Math.PI * 0.5 : 0;
        const fullCircle = deg >= 359.5;
        const halfRad = (deg * Math.PI) / 360;
        const previewAng = fullCircle
          ? cAng + timeSec * spd
          : cAng + Math.sin(timeSec * spd) * halfRad;
        const px = cx + Math.cos(previewAng) * radiusPx;
        const py = cy + Math.sin(previewAng) * radiusPx;
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 249, 215, 0.5)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        if (fullCircle) {
          ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
        } else {
          ctx.arc(cx, cy, radiusPx, cAng - halfRad, cAng + halfRad);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(121, 140, 224, 0.42)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.fillStyle = '#121b38';
        ctx.strokeStyle = '#38f9d7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        this.drawPlatformVisual(ctx, px, py, 108, 18, timeSec, theme, fullCircle ? '↻' : '◠');
      } else if (e.kind === 'shard' || e.kind === 'mega_shard') {
        this.drawShardOrKeyVisual(ctx, cx, cy, e.kind, timeSec, e.col * 0.5 + e.row, theme);
      } else if (e.kind === 'key') {
        this.drawShardOrKeyVisual(ctx, cx, cy, 'key', timeSec, 0, theme);
      } else if (e.kind === 'dash_crystal') {
        this.drawDashCrystalVisual(ctx, cx, cy, true, 1, timeSec);
      } else if (e.kind === 'grapple_node') {
        this.drawGrappleNodeVisual(ctx, cx, cy, timeSec, false, false);
      } else if (e.kind === 'zip_track') {
        const distPx = clamp(Number(e.moveDist ?? 5), 1, 14) * TILE_SIZE;
        const dx = rot === 0 ? distPx : rot === 2 ? -distPx : 0;
        const dy = rot === 1 ? distPx : rot === 3 ? -distPx : 0;
        this.drawZipTrackVisual(ctx, cx, cy, cx + dx, cy + dy, cx, cy, 60, 40, rot, 'idle', timeSec);
      } else if (e.kind === 'blinker') {
        drawBlinkerB07(ctx, cx, cy, timeSec, 0, 1, false, 0, false);
      } else if (e.kind === 'shooter') {
        const sDir: 1 | -1 = rot % 2 === 1 ? -1 : 1;
        drawShooterR08(
          ctx,
          {
            x: cx,
            floorY,
            facing: sDir,
            alive: true,
            state: 'idle',
            hoverY: 8.0 + Math.sin(timeSec * 2.4) * 1.3,
            bodyPitch: 0,
            aimPitch: 0,
            shellSplit: 0,
            railRecoil: [0, 0, 0],
            railSpread: 0.25,
            railEnergy: 0.4,
            railFlash: [0, 0, 0],
            coolingTimer: 0,
            coolingMix: 0,
            gazeX: 0.5,
            gazeY: 0,
            slitNarrow: 0.2,
            eyeFlare: 0,
            blinkTimer: 0,
            hitFlash: 0,
            chromaticTimer: 0,
            cushionMagenta: 0.15,
            laserStart: null,
            laserEnd: null,
            hp: 2,
            maxHp: 2,
            bolts: [],
            muzzleRings: [],
            coolMist: [],
          },
          timeSec,
          false
        );
      } else if (e.kind === 'parasite') {
        drawParasiteP06(ctx, cx, cy, timeSec, 0, true, false);
      } else if (e.kind === 'sentinel') {
        drawSentinelS04(ctx, cx, floorY - 18, rot % 2 === 1 ? -1 : 1, timeSec, 0, false);
      } else if (e.kind === 'drone') {
        drawDroneD02(ctx, cx, cy, 1, timeSec, 0, false, false);
      } else if (e.kind === 'turret') {
        const tx = rot === 1 ? e.col * TILE_SIZE + 22 : rot === 3 ? (e.col + 1) * TILE_SIZE - 22 : cx;
        const ty = rot === 0 ? e.row * TILE_SIZE + 22 : rot === 2 ? (e.row + 1) * TILE_SIZE - 22 : cy;
        const aim = rot === 0 ? Math.PI * 0.5 : rot === 1 ? 0 : rot === 2 ? -Math.PI * 0.5 : Math.PI;
        drawTurretT03(ctx, tx, ty, aim, timeSec, 2, false, 0, 0, 0, rot, false);
      } else if (e.kind === 'jumper') {
        drawJumperJ04(ctx, cx, floorY - 22, 1, timeSec, 1, 1, 0, 0, 0, false);
      } else if (e.kind === 'shield') {
        drawShieldSH05(ctx, cx, floorY - 27, rot % 2 === 1 ? 1 : -1, timeSec, 1, 0, 0, 0, false);
      } else if (e.kind === 'alarm') {
        drawAlarmA10(ctx, cx, cy, Math.PI * 0.5, timeSec, 0.12, timeSec * 4, 'active', 0, false);
      } else if (e.kind === 'magnet') {
        drawMagnetM11(ctx, cx, cy, timeSec, 0.25, timeSec * 2.2, -timeSec * 3, 'active', 0, false);
      } else if (e.kind === 'manta') {
        const fakeSpine = [
          { x: cx, y: cy },
          { x: cx - 10, y: cy + 2 },
          { x: cx - 20, y: cy - 1 },
          { x: cx - 30, y: cy + 2 },
        ];
        drawMantaH12(ctx, cx, cy, 1, timeSec, 0.15, 'swim', fakeSpine, null, 0, false);
      } else if (e.kind === 'cutter') {
        const surf: 1 | -1 = rot === 2 || rot === 3 ? -1 : 1;
        const cySurf = surf === 1 ? floorY - 24 : e.row * TILE_SIZE + 24;
        drawCutterC13(ctx, cx, cySurf, surf, timeSec, 'active', timeSec * 4.2, 0, 0, [], null, 0, false);
      } else if (e.kind === 'lens') {
        const previewMirrors = [
          { x: cx - 38, y: cy - 16, tx: cx - 38, ty: cy - 16, rot: 0.45, glow: 0.6, locked: false },
          { x: cx + 38, y: cy + 16, tx: cx + 38, ty: cy + 16, rot: -0.45, glow: 0.6, locked: false },
        ];
        drawLensL14(ctx, cx, cy, timeSec, 'active', 0, previewMirrors, [], 0, false);
      } else if (e.kind === 'coil') {
        const previewSegs = [
          { x: cx + 18, y: cy, ang: 0 },
          { x: cx + 2, y: cy - 4, ang: 0.2 },
          { x: cx - 14, y: cy + 3, ang: -0.3 },
          { x: cx - 30, y: cy - 2, ang: 0.2 },
          { x: cx - 44, y: cy + 2, ang: -0.15 },
        ];
        drawCoilW15(ctx, previewSegs, timeSec, 'active', [], null, 0, false);
      } else if (e.kind === 'tether') {
        const previewNodes = [
          { x: cx, y: cy - 44, tx: cx, ty: cy - 44, vx: 0, vy: 0, mirror: 1 as const, ang: 0, open: 0, openVel: 0, recoil: 0 },
          { x: cx, y: cy + 44, tx: cx, ty: cy + 44, vx: 0, vy: 0, mirror: -1 as const, ang: 0, open: 0, openVel: 0, recoil: 0 },
        ];
        drawTetherX16(
          ctx,
          {
            nodes: previewNodes,
            cordActive: true,
            tension: 0.35,
            state: 'sweep',
            hp: 3,
            maxHp: 3,
            hitFlash: 0,
            whips: [],
            sweepRibbon: null,
            cutStartA: null,
            cutStartB: null,
            cutEndA: null,
            cutEndB: null,
            waveProg: 0,
            waveFrom: 0,
          },
          timeSec,
          false
        );
      } else if (e.kind === 'lattice') {
        const rPrev = 38;
        const previewShards = [0, 1, 2, 3].map((k) => {
          const a = timeSec * 1.1 + (k * Math.PI) / 2;
          return {
            x: cx + Math.cos(a) * rPrev,
            y: cy + Math.sin(a) * rPrev,
            vx: 0,
            vy: 0,
            tx: cx,
            ty: cy,
            ang: a + Math.PI * 0.5,
            finOffset: 2.2,
            finVel: 0,
            alive: true,
            hitFlash: 0,
            trail: [],
          };
        });
        drawLatticeF21(
          ctx,
          {
            shards: previewShards,
            relayIdx: 1,
            relayJump: null,
            formation: 'DIAMOND',
            phase: 'orbit',
            tethers: [
              { a: 0, b: 2, lethal: false },
              { a: 2, b: 3, lethal: false },
              { a: 3, b: 0, lethal: false },
            ],
            hitFlash: 0,
          },
          timeSec,
          false
        );
      } else if (e.kind === 'horizon') {
        drawHorizonZ22(
          ctx,
          {
            x: cx,
            y: cy,
            hp: 3,
            maxHp: 3,
            state: 'active',
            fieldR: 78,
            gateAngle: -Math.PI * 0.75 + timeSec * 0.45,
            gateHalfSpan: 0.44,
            outerRot: timeSec * 1.15,
            innerRot: -timeSec * 1.75,
            ringExpand: 0,
            invertedTimer: 0,
            telegraphProg: 0,
            slingshotFlash: 0,
            gateLocked: false,
            hitFlash: 0,
            blades: [],
          },
          timeSec,
          false
        );
      } else if (e.kind === 'pendulum') {
        const theta = Math.sin(timeSec * 2.2) * 0.52;
        const ceilY = e.row * TILE_SIZE;
        drawPendulumV18(
          ctx,
          {
            x: cx,
            pivotY: ceilY + 8,
            ceilY,
            floorY: ceilY + 148,
            railMinX: cx - 72,
            railMaxX: cx + 72,
            baseArmLen: 112,
            armStretch: 0,
            theta,
            torsionBend: -Math.cos(timeSec * 2.2) * 5,
            sweepDir: 1,
            state: 'oscillate',
            zenithProgress: 0,
            cowlLift: 0,
            clutchDrop: 0,
            coreExposure: 0,
            opticTrack: Math.sin(timeSec * 2.2) * 0.7,
            opticTight: 0.15,
            pivotOx: 0,
            pivotOy: 0,
            pivotRipple: 0,
            bobRipple: 0,
            bobVib: 0,
            perturbTimer: 0,
            chromaticTimer: 0,
            shiver: 0,
            hitFlash: 0,
            hp: 4,
            maxHp: 4,
            sweepVeil: [],
            shockwaves: [],
            steamWisps: [],
          },
          timeSec,
          false
        );
      } else if (e.kind === 'glaive') {
        const surf: 1 | -1 = e.rotation === 2 ? -1 : 1;
        drawGlaiveR29(
          ctx,
          {
            x: cx,
            y: surf > 0 ? floorY - 20 : e.row * TILE_SIZE + 20,
            facing: -1,
            gDir: surf,
            armed: true,
            cradleSpread: Math.sin(timeSec * 3) * 1.1,
            lean: 0,
            lookY: Math.sin(timeSec * 1.5) * 0.3,
            charge: 0.25,
            critFlash: 0,
            hitFlash: 0,
            hp: 4,
            maxHp: 4,
            boomerangs: [],
            darts: [],
          },
          timeSec,
          false
        );
      } else if (e.kind === 'dredge') {
        const surf: 1 | -1 = e.rotation === 2 ? -1 : 1;
        const sY = surf > 0 ? floorY : e.row * TILE_SIZE;
        drawDredgeD30(
          ctx,
          {
            x: cx,
            y: sY + surf * 8,
            angle: Math.PI,
            flipY: surf > 0 ? -1 : 1,
            surface: surf,
            surfaceY: sY,
            state: 'swim',
            tailWag: Math.sin(timeSec * 7) * 4,
            finFlare: 0,
            telegraphX: cx,
            telegraphProgress: 0.35,
            freezeTimer: 0,
            freezeMax: 2.6,
            critFlash: 0,
            hitFlash: 0,
            hp: 4,
            maxHp: 4,
            trailPts: [],
            mines: [],
            splashWaves: [],
            crossBlasts: [],
          },
          timeSec,
          false
        );
      } else if (e.kind === 'boss') {
        drawSentinelPrimeBoss(
          ctx,
          cx,
          cy - 18,
          floorY + 32,
          timeSec,
          0.1,
          timeSec * 1.4,
          0.2,
          false,
          'active',
          Math.PI * 0.5,
          false,
          false,
          0,
          false
        );
      }
    }
  }

  public computeEffectivePreviewTilePx(level: LevelData, requestedTilePx = 24): number {
    const maxDim = Math.max(1, level.cols, level.rows);
    return Math.max(10, Math.min(requestedTilePx, Math.floor(1536 / maxDim)));
  }

  public hasCachedRoomPreview(level: LevelData, sig: string, requestedTilePx = 24): boolean {
    const effTilePx = this.computeEffectivePreviewTilePx(level, requestedTilePx);
    const cached = this.previewCache.get(level.id);
    return Boolean(cached && cached.sig === sig && cached.tilePx === effTilePx);
  }

  /**
   * Renders a cached real-game snapshot of a room using the exact in-game auto-tiled walls,
   * special blocks, BFS wiring/tubes, moving platforms, and all 20 vector enemies + boss for World Atlas.
   */
  public renderRoomPreviewToCanvas(
    canvas: HTMLCanvasElement,
    level: LevelData,
    tilePx = 24,
    precomputedSig?: string
  ): void {
    const effTilePx = this.computeEffectivePreviewTilePx(level, tilePx);
    const outW = Math.max(1, level.cols * effTilePx);
    const outH = Math.max(1, level.rows * effTilePx);
    if (canvas.width !== outW || canvas.height !== outH) {
      canvas.width = outW;
      canvas.height = outH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sig = precomputedSig ?? computeRoomPreviewSignature(level);
    let cached = this.previewCache.get(level.id);

    if (!cached || cached.sig !== sig || cached.tilePx !== effTilePx) {
      const theme = ZONES[level.zone];
      const off = cached?.canvas ?? document.createElement('canvas');
      if (off.width !== outW || off.height !== outH) {
        off.width = outW;
        off.height = outH;
      }
      const octx = off.getContext('2d');
      if (octx) {
        const grad = octx.createLinearGradient(0, 0, 0, outH);
        grad.addColorStop(0, theme.voidDeep);
        grad.addColorStop(1, theme.tint);
        octx.fillStyle = grad;
        octx.fillRect(0, 0, outW, outH);

        // Subtle interior ambient ribs
        octx.fillStyle = theme.wallCore;
        octx.globalAlpha = 0.22;
        for (let x = effTilePx * 4; x < outW; x += effTilePx * 10) {
          octx.fillRect(x, 0, effTilePx * 0.7, outH);
        }
        octx.globalAlpha = 1;

        // Render directly at target scale into real world tile coordinates (TILE_SIZE = 64)
        const scale = effTilePx / TILE_SIZE;
        const previewTime = 0.85;
        octx.save();
        octx.scale(scale, scale);

        for (let r = 0; r < level.rows; r++) {
          for (let c = 0; c < level.cols; c++) {
            this.drawTileCellToContext(
              octx,
              level.tiles,
              level.cols,
              level.rows,
              c,
              r,
              c * TILE_SIZE,
              r * TILE_SIZE,
              theme,
              true
            );
          }
        }

        this.drawSpecialTilesRange(octx, level, theme, previewTime, 0, level.cols - 1, 0, level.rows - 1);
        this.drawWiringPreviewRange(octx, level, sig, theme, previewTime, 0, level.cols - 1, 0, level.rows - 1);
        this.drawStaticEntitiesRange(octx, level, theme, previewTime, 0, level.cols - 1, 0, level.rows - 1);
        octx.restore();
      }

      if (cached) this.previewCache.delete(level.id);
      cached = { canvas: off, sig, tilePx: effTilePx };
      this.previewCache.set(level.id, cached);

      while (this.previewCache.size > 48) {
        const oldestKey = this.previewCache.keys().next().value;
        if (oldestKey === undefined) break;
        this.previewCache.delete(oldestKey);
      }
    } else {
      // Refresh LRU order on cache hit
      this.previewCache.delete(level.id);
      this.previewCache.set(level.id, cached);
    }

    ctx.clearRect(0, 0, outW, outH);
    ctx.drawImage(cached.canvas, 0, 0, outW, outH);
  }
}
