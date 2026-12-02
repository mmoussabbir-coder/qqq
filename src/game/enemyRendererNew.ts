/* ============================================================================
   GRAVITY PROTOCOL — STUDIO ENEMY RENDERER EXTENSION (X-16, F-21, Z-22)
   1-to-1 Canvas 2D studio fidelity matching the user's exact HTML blueprints:
     - Unit X-16 · THE TETHER  (Dyade de Coupure — Mirrored Wing-Sleds + Cord)
     - Unit F-21 · LATTICE     (Grappe Fractale — 4 Chevron Shards + Relay Core)
     - Unit Z-22 · HORIZON     (Anomalie Zéro-G — Spire + Rings + Slingshot Gate)
   Strict Dual-Pass Selective Bloom parity (`emissiveOnly: boolean`).
   ZERO thick black outlines · ZERO round cyclops eyes · ZERO circle-stack trails.
   ============================================================================ */

export interface TetherNodeState {
  x: number;
  y: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  mirror: 1 | -1;
  ang: number;
  open: number;
  openVel: number;
  recoil: number;
}

export interface TetherWhipState {
  ax: number;
  ay: number;
  tipX: number;
  tipY: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  phase: number;
}

export interface TetherRibbonState {
  ax0: number;
  ay0: number;
  bx0: number;
  by0: number;
  ax1: number;
  ay1: number;
  bx1: number;
  by1: number;
  life: number;
  maxLife: number;
}

export interface TetherRenderData {
  nodes: TetherNodeState[];
  cordActive: boolean;
  tension: number;
  state: string;
  hp: number;
  maxHp: number;
  hitFlash: number;
  whips: TetherWhipState[];
  sweepRibbon: TetherRibbonState | null;
  cutStartA: { x: number; y: number } | null;
  cutStartB: { x: number; y: number } | null;
  cutEndA: { x: number; y: number } | null;
  cutEndB: { x: number; y: number } | null;
  waveProg: number;
  waveFrom: number;
}

export interface LatticeShardState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  stageX?: number;
  stageY?: number;
  ang: number;
  finOffset: number;
  finVel: number;
  alive: boolean;
  hitFlash: number;
  trail: Array<{ x: number; y: number }>;
}

export interface LatticeRelayJumpState {
  fromX: number;
  fromY: number;
  toIdx: number;
  t: number;
  dur: number;
}

export interface LatticeTetherLink {
  a: number;
  b: number;
  lethal: boolean;
}

export interface LatticeRenderData {
  shards: LatticeShardState[];
  relayIdx: number;
  relayJump: LatticeRelayJumpState | null;
  formation: 'DIAMOND' | 'WALL' | 'PINCER' | 'APEX';
  phase: 'orbit' | 'telegraph' | 'strike';
  tethers: LatticeTetherLink[];
  hitFlash: number;
}

export interface HorizonTideBladeState {
  x: number;
  y: number;
  angle: number;
  dist: number;
  speed: number;
  spin: number;
  life: number;
  maxLife: number;
  trail: Array<{ x: number; y: number }>;
}

export interface HorizonRenderData {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  state: string;
  fieldR: number;
  gateAngle: number;
  gateHalfSpan: number;
  outerRot: number;
  innerRot: number;
  ringExpand: number;
  invertedTimer: number;
  telegraphProg: number;
  slingshotFlash: number;
  gateLocked?: boolean;
  hitFlash: number;
  blades: HorizonTideBladeState[];
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function drawTaperedBezierRibbon(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number }>,
  baseWidth: number,
  color: string,
  maxAlpha: number
): void {
  const n = pts.length;
  if (n < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const frac = 1 - i / (n - 1);
    const mx = (p0.x + p1.x) * 0.5;
    const my = (p0.y + p1.y) * 0.5;
    ctx.strokeStyle = color;
    ctx.globalAlpha = maxAlpha * frac * frac;
    ctx.lineWidth = Math.max(0.8, baseWidth * frac);
    ctx.beginPath();
    if (i === 0) {
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(mx, my);
    } else {
      const prev = pts[i - 1];
      ctx.moveTo((prev.x + p0.x) * 0.5, (prev.y + p0.y) * 0.5);
      ctx.quadraticCurveTo(p0.x, p0.y, mx, my);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/* ============================================================================
   1) UNIT X-16 · THE TETHER (DYADE DE COUPURE)
   ============================================================================ */
export function getTetherAnchors(nodes: TetherNodeState[]): {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  nx: number;
  ny: number;
  dist: number;
} | null {
  if (nodes.length < 2) return null;
  const a = nodes[0];
  const b = nodes[1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const nx = dx / dist;
  const ny = dy / dist;
  const off = 6.5;
  return {
    ax: a.x + nx * off,
    ay: a.y + ny * off,
    bx: b.x - nx * off,
    by: b.y - ny * off,
    nx,
    ny,
    dist,
  };
}

function drawTetherWingNode(
  ctx: CanvasRenderingContext2D,
  node: TetherNodeState,
  time: number,
  isRupture: boolean,
  isSlicing: boolean,
  hitFlash: number,
  emissiveOnly: boolean
): void {
  const open = clamp(node.open, 0, 8);
  const mirror = node.mirror;
  const slitCol = isRupture ? '#38f9d7' : isSlicing ? '#ff2a85' : '#e040fb';
  const pulse = 0.78 + 0.22 * Math.sin(time * (isRupture ? 13 : 6.5) + mirror);

  ctx.save();
  ctx.translate(node.x, node.y);
  ctx.rotate(node.ang);
  ctx.scale(1, mirror);

  // 1. Hidden Mint-Cyan Capacitor Core Chamber (exposed when jaws split open in RUPTURE)
  if (open > 0.35) {
    const expo = clamp(open / 6, 0, 1);
    ctx.save();
    // Glowing cyan aura inside split chamber
    const cg = ctx.createRadialGradient(0, 1, 1, 0, 1, 16 * expo + 6);
    cg.addColorStop(0, `rgba(255,255,255,${0.88 * expo})`);
    cg.addColorStop(0.45, `rgba(56,249,215,${0.72 * expo})`);
    cg.addColorStop(1, 'rgba(56,249,215,0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 1, 16 * expo + 6, 0, Math.PI * 2);
    ctx.fill();

    // Twin capacitor core bars
    ctx.fillStyle = '#38f9d7';
    ctx.globalAlpha = 0.92 * expo;
    ctx.beginPath();
    ctx.roundRect(-10.5, -1.6 - open * 0.15, 21, 3.2 + open * 0.25, 1.6);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.85 * expo * pulse;
    ctx.beginPath();
    ctx.roundRect(-7.5, -0.8, 15, 1.8, 0.9);
    ctx.fill();

    // Rising thermal cyan mist wisps
    if (!emissiveOnly) {
      for (let i = 0; i < 3; i++) {
        const wPhase = (time * 2.2 + i * 0.37) % 1;
        const wx = -6 + i * 6 + Math.sin(time * 5 + i * 2) * 2;
        const wy = -2 - wPhase * 11;
        ctx.fillStyle = `rgba(56,249,215,${(1 - wPhase) * 0.42 * expo})`;
        ctx.beginPath();
        ctx.ellipse(wx, wy, 2.2 + wPhase * 2, 1.1 + wPhase * 1.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 2. Inner Jaw Emitter Plate (shifts inward/downward by +open * 0.45)
  const jawShift = open * 0.45;
  if (!emissiveOnly) {
    ctx.save();
    ctx.translate(0, jawShift);
    const jg = ctx.createLinearGradient(0, 0, 0, 8);
    jg.addColorStop(0, hitFlash > 0 ? '#8da7da' : '#212942');
    jg.addColorStop(0.55, hitFlash > 0 ? '#5b72a8' : '#14192a');
    jg.addColorStop(1, '#0b0e18');
    ctx.fillStyle = jg;
    ctx.beginPath();
    ctx.moveTo(-14.5, 1.2);
    ctx.lineTo(14.2, 1.2);
    ctx.lineTo(8.8, 5.8);
    ctx.lineTo(0, 7.2);
    ctx.lineTo(-8.8, 5.8);
    ctx.closePath();
    ctx.fill();

    // Crisp rim highlight on emitter tip
    ctx.strokeStyle = isRupture ? 'rgba(56,249,215,0.65)' : 'rgba(149,173,219,0.42)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-8.6, 5.7);
    ctx.lineTo(0, 7.1);
    ctx.lineTo(8.6, 5.7);
    ctx.stroke();
    ctx.restore();
  }

  // Emitter focal spark on jaw tip
  ctx.save();
  ctx.translate(0, jawShift);
  ctx.fillStyle = slitCol;
  ctx.globalAlpha = isRupture ? 0.4 : 0.9 * pulse;
  ctx.beginPath();
  ctx.ellipse(0, 6.7, 3.6, 1.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = isRupture ? 0.3 : 0.85 * pulse;
  ctx.beginPath();
  ctx.ellipse(0, 6.7, 1.8, 0.75, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 3. Dorsal Swept Anodized Titanium Wedge (shifts outward/upward by -open * 0.65)
  const dorsalShift = -open * 0.65;
  ctx.save();
  ctx.translate(0, dorsalShift);

  if (!emissiveOnly) {
    const dg = ctx.createLinearGradient(-16, -9, 14, 3);
    if (hitFlash > 0) {
      dg.addColorStop(0, '#c8f8ff');
      dg.addColorStop(0.5, '#6886c4');
      dg.addColorStop(1, '#263252');
    } else {
      dg.addColorStop(0, '#2a3450');
      dg.addColorStop(0.45, '#1f263d');
      dg.addColorStop(0.8, '#15192a');
      dg.addColorStop(1, '#0d101c');
    }
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.moveTo(19.5, 1.4);
    ctx.bezierCurveTo(15.5, -5.8, 6.5, -8.6, -6.2, -7.4);
    ctx.lineTo(-19.0, -4.2);
    ctx.lineTo(-14.2, 1.6);
    ctx.closePath();
    ctx.fill();

    // Subtle cool titanium rim-light along dorsal crest
    ctx.strokeStyle = isRupture ? '#7efce5' : '#95addb';
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(18.6, 0.7);
    ctx.bezierCurveTo(14.8, -5.3, 6.2, -8.1, -6.0, -7.0);
    ctx.lineTo(-18.2, -4.0);
    ctx.stroke();

    // Recessed micro-panel seam
    ctx.strokeStyle = 'rgba(7, 10, 20, 0.72)';
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-6.2, -6.8);
    ctx.lineTo(-9.5, 1.2);
    ctx.stroke();

    // Recessed oblique smoked-glass optic housing
    ctx.save();
    ctx.translate(4.8, -2.4);
    ctx.rotate(0.24);
    ctx.fillStyle = '#04060e';
    ctx.beginPath();
    ctx.roundRect(-5.8, -1.65, 11.6, 3.3, 1.65);
    ctx.fill();
    ctx.strokeStyle = 'rgba(149,173,219,0.28)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.restore();
  }

  // Oblique smoked-glass optic slit emissive filament (Pass 3 + Pass 5 bloom)
  ctx.save();
  ctx.translate(4.8, -2.4);
  ctx.rotate(0.24);
  ctx.fillStyle = slitCol;
  ctx.globalAlpha = 0.94 * pulse;
  ctx.beginPath();
  ctx.roundRect(-4.6, -0.95, 9.2, 1.9, 0.95);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.88 * pulse;
  ctx.beginPath();
  ctx.roundRect(-2.8, -0.42, 5.6, 0.84, 0.42);
  ctx.fill();
  ctx.restore();

  ctx.restore(); // end dorsalShift
  ctx.restore(); // end node transform
}

export function drawTetherX16(
  ctx: CanvasRenderingContext2D,
  data: TetherRenderData,
  time: number,
  emissiveOnly: boolean
): void {
  if (data.nodes.length < 2) return;
  const isRupture = data.state === 'rupture';
  const isScissor = data.state === 'scissor';
  const isSlicing = data.state === 'guillotine';
  const anchors = getTetherAnchors(data.nodes);

  // 1. Scissor Lock Telegraph Corridor (Pass 3 only)
  if (!emissiveOnly && isScissor && data.cutStartA && data.cutStartB && data.cutEndA && data.cutEndB) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 24);
    ctx.save();
    ctx.fillStyle = `rgba(224, 64, 251, ${0.055 + pulse * 0.05})`;
    ctx.beginPath();
    ctx.moveTo(data.cutStartA.x, data.cutStartA.y);
    ctx.lineTo(data.cutEndA.x, data.cutEndA.y);
    ctx.lineTo(data.cutEndB.x, data.cutEndB.y);
    ctx.lineTo(data.cutStartB.x, data.cutStartB.y);
    ctx.closePath();
    ctx.fill();

    // Dashed magenta rails
    ctx.strokeStyle = `rgba(255, 42, 133, ${0.42 + pulse * 0.34})`;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -time * 72;
    ctx.beginPath();
    ctx.moveTo(data.cutStartA.x, data.cutStartA.y);
    ctx.lineTo(data.cutEndA.x, data.cutEndA.y);
    ctx.moveTo(data.cutStartB.x, data.cutStartB.y);
    ctx.lineTo(data.cutEndB.x, data.cutEndB.y);
    ctx.stroke();

    // Ghost target cut-line
    ctx.strokeStyle = `rgba(255, 42, 133, ${0.28 + pulse * 0.3})`;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(data.cutEndA.x, data.cutEndA.y);
    ctx.lineTo(data.cutEndB.x, data.cutEndB.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // End target brackets
    for (const pt of [data.cutEndA, data.cutEndB]) {
      ctx.strokeStyle = '#ff2a85';
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Guillotine Sweep Veil (tapered Bézier plasma curtain left behind snap cut)
  if (data.sweepRibbon && data.sweepRibbon.life > 0) {
    const r = data.sweepRibbon;
    const f = clamp(r.life / Math.max(0.01, r.maxLife), 0, 1);
    ctx.save();
    if (!emissiveOnly) {
      const vg = ctx.createLinearGradient(
        (r.ax0 + r.bx0) * 0.5,
        (r.ay0 + r.by0) * 0.5,
        (r.ax1 + r.bx1) * 0.5,
        (r.ay1 + r.by1) * 0.5
      );
      vg.addColorStop(0, 'rgba(224, 64, 251, 0)');
      vg.addColorStop(0.65, `rgba(224, 64, 251, ${0.24 * f})`);
      vg.addColorStop(1, `rgba(255, 42, 133, ${0.52 * f})`);
      ctx.fillStyle = vg;
      ctx.beginPath();
      ctx.moveTo(r.ax0, r.ay0);
      ctx.lineTo(r.ax1, r.ay1);
      ctx.lineTo(r.bx1, r.by1);
      ctx.lineTo(r.bx0, r.by0);
      ctx.closePath();
      ctx.fill();
    }
    // Bright leading edge
    ctx.strokeStyle = `rgba(255, 42, 133, ${0.75 * f})`;
    ctx.lineWidth = 3.2 * f + 1;
    ctx.beginPath();
    ctx.moveTo(r.ax1, r.ay1);
    ctx.lineTo(r.bx1, r.by1);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Vibrating Plasma Cutting Filament (when intact)
  if (data.cordActive && anchors) {
    const { ax, ay, bx, by, nx, ny } = anchors;
    const px = -ny;
    const py = nx;
    const amp = (1.6 + data.tension * 5.2) * (isSlicing ? 1.8 : isScissor ? 1.35 : 1.0);
    const w1 = Math.sin(time * 28) * amp;
    const w2 = Math.cos(time * 34 + 1.4) * amp;
    const cp1x = ax + (bx - ax) * 0.33 + px * w1;
    const cp1y = ay + (by - ay) * 0.33 + py * w1;
    const cp2x = ax + (bx - ax) * 0.67 - px * w2;
    const cp2y = ay + (by - ay) * 0.67 - py * w2;

    ctx.save();
    ctx.lineCap = 'round';
    if (isScissor) {
      // Non-lethal positioning/charging state: translucent pulsing dashed plasma arc
      const chargePulse = 0.55 + 0.45 * Math.sin(time * 28);
      ctx.strokeStyle = `rgba(255, 42, 133, ${0.28 + chargePulse * 0.25})`;
      ctx.lineWidth = 6.5;
      ctx.setLineDash([10, 7]);
      ctx.lineDashOffset = -time * 90;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, bx, by);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${0.45 + chargePulse * 0.35})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // Layer 1: Wide outer magenta/hot-pink halo
      ctx.strokeStyle = isSlicing ? 'rgba(255, 42, 133, 0.42)' : 'rgba(217, 70, 239, 0.34)';
      ctx.lineWidth = isSlicing ? 13 : 9.5;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, bx, by);
      ctx.stroke();

      // Layer 2: Mid plasma sheath
      ctx.strokeStyle = isSlicing ? '#ff2a85' : '#e040fb';
      ctx.lineWidth = isSlicing ? 4.8 : 3.2;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, bx, by);
      ctx.stroke();

      // Layer 3: Incandescent white core
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.94;
      ctx.lineWidth = isSlicing ? 1.9 : 1.35;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, bx, by);
      ctx.stroke();

      // Counter-phase violet overtone harmonic
      const o1x = ax + (bx - ax) * 0.33 - px * w2 * 1.15;
      const o1y = ay + (by - ay) * 0.33 - py * w2 * 1.15;
      const o2x = ax + (bx - ax) * 0.67 + px * w1 * 1.15;
      const o2y = ay + (by - ay) * 0.67 + py * w1 * 1.15;
      ctx.strokeStyle = '#c06cff';
      ctx.globalAlpha = 0.58;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.bezierCurveTo(o1x, o1y, o2x, o2y, bx, by);
      ctx.stroke();
    }

    // Crackling micro-arcs at both emitter anchors
    for (let end = 0; end < 2; end++) {
      const ex = end === 0 ? ax : bx;
      const ey = end === 0 ? ay : by;
      const dir = end === 0 ? 1 : -1;
      const jitter = Math.sin(time * 47 + end * 3.1) * 5.5;
      ctx.strokeStyle = '#ff72c0';
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex + nx * dir * 7 + px * jitter, ey + ny * dir * 7 + py * jitter);
      ctx.lineTo(ex + nx * dir * 13 - px * jitter * 0.5, ey + ny * dir * 13 - py * jitter * 0.5);
      ctx.stroke();
    }

    // Traveling Cyan Shockwave Bead on BLINDÉ deflection
    if (data.waveProg > 0 && data.waveProg < 1) {
      const u = data.waveFrom === 0 ? data.waveProg : 1 - data.waveProg;
      const inv = 1 - u;
      const bxU = inv * inv * inv * ax + 3 * inv * inv * u * cp1x + 3 * inv * u * u * cp2x + u * u * u * bx;
      const byU = inv * inv * inv * ay + 3 * inv * inv * u * cp1y + 3 * inv * u * u * cp2y + u * u * u * by;
      const bg = ctx.createRadialGradient(bxU, byU, 1, bxU, byU, 14);
      bg.addColorStop(0, '#ffffff');
      bg.addColorStop(0.45, 'rgba(56,249,215,0.85)');
      bg.addColorStop(1, 'rgba(56,249,215,0)');
      ctx.fillStyle = bg;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(bxU, byU, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. Retracting Plasma Whips (after cord is severed by Dash!)
  if (data.whips.length > 0) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const w of data.whips) {
      const f = clamp(w.life / Math.max(0.01, w.maxLife), 0, 1);
      const midX = (w.ax + w.tipX) * 0.5 + Math.sin(time * 36 + w.phase) * 10 * f;
      const midY = (w.ay + w.tipY) * 0.5 + Math.cos(time * 32 + w.phase) * 10 * f;
      ctx.strokeStyle = f > 0.5 ? '#38f9d7' : '#e040fb';
      ctx.globalAlpha = f * 0.85;
      ctx.lineWidth = 4.5 * f + 0.8;
      ctx.beginPath();
      ctx.moveTo(w.ax, w.ay);
      ctx.quadraticCurveTo(midX, midY, w.tipX, w.tipY);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = f * 0.9;
      ctx.lineWidth = 1.6 * f + 0.5;
      ctx.beginPath();
      ctx.moveTo(w.ax, w.ay);
      ctx.quadraticCurveTo(midX, midY, w.tipX, w.tipY);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5. Render Both Asymmetric Mirrored Wing-Sled Nodes (Alpha & Beta)
  for (const node of data.nodes) {
    drawTetherWingNode(ctx, node, time, isRupture, isSlicing, data.hitFlash, emissiveOnly);
    if (isRupture) {
      const pulse = 0.65 + 0.35 * Math.sin(time * 12 + node.mirror);
      const r = 24 + Math.sin(time * 9) * 2.5;
      ctx.save();
      ctx.translate(node.x, node.y);
      ctx.strokeStyle = '#38f9d7';
      ctx.globalAlpha = 0.85 * pulse;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -time * 48;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (!emissiveOnly) {
        // 4 crisp corner target ticks
        ctx.strokeStyle = '#e8fffb';
        ctx.globalAlpha = 0.9 * pulse;
        ctx.lineWidth = 1.8;
        for (let q = 0; q < 4; q++) {
          const ang = (q * Math.PI) / 2 + Math.PI / 4;
          const ix = Math.cos(ang) * (r - 3);
          const iy = Math.sin(ang) * (r - 3);
          const ox = Math.cos(ang) * (r + 5);
          const oy = Math.sin(ang) * (r + 5);
          ctx.beginPath();
          ctx.moveTo(ix, iy);
          ctx.lineTo(ox, oy);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }
}

/* ============================================================================
   2) UNIT F-21 · LATTICE (GRAPPE FRACTALE)
   ============================================================================ */
function drawLatticeShard(
  ctx: CanvasRenderingContext2D,
  shard: LatticeShardState,
  isRelay: boolean,
  isStriking: boolean,
  time: number,
  emissiveOnly: boolean
): void {
  const pulse = 0.78 + 0.22 * Math.sin(time * (isRelay ? 12 : 6.5));
  const coreCol = isRelay ? '#38f9d7' : isStriking ? '#ff2a85' : '#e040fb';

  ctx.save();
  ctx.translate(shard.x, shard.y);
  ctx.rotate(shard.ang);

  // 1. Floating Rear Counter-Fin on independent damped spring
  ctx.save();
  ctx.translate(-15 - clamp(shard.finOffset, -6, 12), 0);
  if (!emissiveOnly) {
    const fg = ctx.createLinearGradient(-6, -5, 4, 5);
    fg.addColorStop(0, '#2a3450');
    fg.addColorStop(1, '#0f1322');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(4.5, 0);
    ctx.lineTo(-4.8, -4.6);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-4.2, 4.1);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = isRelay ? '#7efce5' : '#95addb';
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(4.0, -0.3);
    ctx.lineTo(-4.4, -4.2);
    ctx.stroke();
  }
  ctx.fillStyle = coreCol;
  ctx.globalAlpha = 0.78 * pulse;
  ctx.beginPath();
  ctx.arc(0.8, 0, 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Asymmetric Tapered Chevron-Shard Hull
  if (!emissiveOnly) {
    const hg = ctx.createLinearGradient(-10, -8, 16, 6);
    if (shard.hitFlash > 0) {
      hg.addColorStop(0, '#ffffff');
      hg.addColorStop(0.5, '#7efce5');
      hg.addColorStop(1, '#2a3450');
    } else {
      hg.addColorStop(0, '#28314b');
      hg.addColorStop(0.45, '#1c2338');
      hg.addColorStop(1, '#101422');
    }
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.moveTo(18.5, 0);
    ctx.lineTo(1, -7.8);
    ctx.lineTo(-10.5, -5.2);
    ctx.lineTo(-7.5, 0);
    ctx.lineTo(-9.5, 4.4);
    ctx.lineTo(3.5, 6.2);
    ctx.closePath();
    ctx.fill();

    // Shadowed bottom facet for 3D bevel depth
    ctx.fillStyle = 'rgba(7, 10, 20, 0.45)';
    ctx.beginPath();
    ctx.moveTo(18.5, 0);
    ctx.lineTo(-7.5, 0);
    ctx.lineTo(-9.5, 4.4);
    ctx.lineTo(3.5, 6.2);
    ctx.closePath();
    ctx.fill();

    // Cool top titanium rim-light
    ctx.strokeStyle = isRelay ? '#7efce5' : '#95addb';
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-10.2, -5.0);
    ctx.lineTo(1.0, -7.6);
    ctx.lineTo(18.0, -0.2);
    ctx.stroke();

    // Smoked-glass resonance slit housing
    ctx.fillStyle = '#050812';
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(11.0, -0.2);
    ctx.lineTo(-1.5, -3.5);
    ctx.lineTo(-6.2, 0);
    ctx.lineTo(-1.0, 2.7);
    ctx.closePath();
    ctx.fill();
  }

  // Glowing leading edge bevel
  ctx.strokeStyle = coreCol;
  ctx.globalAlpha = (isRelay ? 0.92 : 0.65) * pulse;
  ctx.lineWidth = isRelay ? 1.8 : 1.3;
  ctx.beginPath();
  ctx.moveTo(18.5, 0);
  ctx.lineTo(10.5, -3.8);
  ctx.moveTo(18.5, 0);
  ctx.lineTo(11.5, 3.0);
  ctx.stroke();

  // Pulsing inner resonance core inside smoked-glass slit
  ctx.fillStyle = coreCol;
  ctx.globalAlpha = 0.95 * pulse;
  ctx.beginPath();
  ctx.moveTo(9.4, -0.15);
  ctx.lineTo(-1.2, -2.2);
  ctx.lineTo(-4.6, 0);
  ctx.lineTo(-0.8, 1.8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.9 * pulse;
  ctx.beginPath();
  ctx.moveTo(6.5, -0.1);
  ctx.lineTo(-0.6, -1.0);
  ctx.lineTo(-2.8, 0);
  ctx.lineTo(-0.4, 0.85);
  ctx.closePath();
  ctx.fill();

  // 3. Mint-Cyan Relay Core Aura + Locking Chevron (Vulnerable Target Beacon!)
  if (isRelay) {
    const auraR = 23 + Math.sin(time * 9) * 2.5;
    const ag = ctx.createRadialGradient(2, 0, 2, 2, 0, auraR);
    ag.addColorStop(0, 'rgba(56, 249, 215, 0.38)');
    ag.addColorStop(0.6, 'rgba(56, 249, 215, 0.12)');
    ag.addColorStop(1, 'rgba(56, 249, 215, 0)');
    ctx.fillStyle = ag;
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(2, 0, auraR, 0, Math.PI * 2);
    ctx.fill();

    // Unrotated outer locking chevrons for instant combat readability
    ctx.rotate(-shard.ang);
    const lockRot = time * 2.4;
    ctx.strokeStyle = '#38f9d7';
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.85 * pulse;
    for (let k = 0; k < 2; k++) {
      const a0 = lockRot + k * Math.PI - 0.42;
      const a1 = lockRot + k * Math.PI + 0.42;
      ctx.beginPath();
      ctx.arc(0, 0, 22, a0, a1);
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function drawLatticeF21(
  ctx: CanvasRenderingContext2D,
  data: LatticeRenderData,
  time: number,
  emissiveOnly: boolean
): void {
  const isStriking = data.phase === 'strike';
  const isTelegraph = data.phase === 'telegraph';

  // 1. Tactical Vector Telegraphs (WALL / PINCER lock lines, Pass 3 only)
  if (!emissiveOnly && isTelegraph) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 22);
    ctx.save();
    for (let i = 0; i < data.shards.length; i++) {
      const s = data.shards[i];
      if (!s.alive) continue;
      const isRelay = i === data.relayIdx;
      ctx.strokeStyle = isRelay
        ? `rgba(56, 249, 215, ${0.38 + pulse * 0.35})`
        : `rgba(255, 42, 133, ${0.42 + pulse * 0.34})`;
      ctx.lineWidth = isRelay ? 1.5 : 1.7;
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -time * 68;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.tx, s.ty);
      ctx.stroke();
      ctx.setLineDash([]);

      // Target diamond pip
      ctx.strokeStyle = isRelay ? '#38f9d7' : '#ff2a85';
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.moveTo(s.tx, s.ty - 5);
      ctx.lineTo(s.tx + 5, s.ty);
      ctx.lineTo(s.tx, s.ty + 5);
      ctx.lineTo(s.tx - 5, s.ty);
      ctx.closePath();
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  // 2. Harmonic Plasma Tether Filaments between Armored Shards
  if (data.tethers.length > 0) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const link of data.tethers) {
      const a = data.shards[link.a];
      const b = data.shards[link.b];
      if (!a || !b || !a.alive || !b.alive) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const px = -dy / dist;
      const py = dx / dist;
      const wave = Math.sin(time * 24 + link.a * 1.7) * (link.lethal ? 5.5 : 2.2);
      const cx = (a.x + b.x) * 0.5 + px * wave;
      const cy = (a.y + b.y) * 0.5 + py * wave;

      if (link.lethal) {
        ctx.strokeStyle = 'rgba(255, 42, 133, 0.36)';
        ctx.lineWidth = 9.5;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(cx, cy, b.x, b.y);
        ctx.stroke();

        ctx.strokeStyle = '#ff2a85';
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(cx, cy, b.x, b.y);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(cx, cy, b.x, b.y);
        ctx.stroke();
      } else if (!emissiveOnly) {
        if (isTelegraph || isStriking) {
          // Crisp pulsing magenta warning line previewing the imminent lethal plasma fence
          const warnPulse = 0.55 + 0.45 * Math.sin(time * 28);
          ctx.strokeStyle = `rgba(255, 42, 133, ${0.48 + warnPulse * 0.42})`;
          ctx.lineWidth = 2.2;
          ctx.setLineDash([7, 5]);
          ctx.lineDashOffset = -time * 84;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(cx, cy, b.x, b.y);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          // Subtle geometric resonance link in DIAMOND orbit
          ctx.strokeStyle = 'rgba(224, 64, 251, 0.22)';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 6]);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(cx, cy, b.x, b.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
    ctx.restore();
  }

  // 3. Curved Cyan Bézier Relay Jump Arc
  if (data.relayJump) {
    const j = data.relayJump;
    const dst = data.shards[j.toIdx];
    if (dst && dst.alive) {
      const u = clamp(j.t / Math.max(0.01, j.dur), 0, 1);
      const dx = dst.x - j.fromX;
      const dy = dst.y - j.fromY;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const cx = (j.fromX + dst.x) * 0.5 - (dy / dist) * Math.min(38, dist * 0.28);
      const cy = (j.fromY + dst.y) * 0.5 + (dx / dist) * Math.min(38, dist * 0.28);

      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(56, 249, 215, 0.35)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(j.fromX, j.fromY);
      ctx.quadraticCurveTo(cx, cy, dst.x, dst.y);
      ctx.stroke();

      ctx.strokeStyle = '#38f9d7';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(j.fromX, j.fromY);
      ctx.quadraticCurveTo(cx, cy, dst.x, dst.y);
      ctx.stroke();

      // Traveling incandescent relay orb
      const inv = 1 - u;
      const ox = inv * inv * j.fromX + 2 * inv * u * cx + u * u * dst.x;
      const oy = inv * inv * j.fromY + 2 * inv * u * cy + u * u * dst.y;
      const og = ctx.createRadialGradient(ox, oy, 1, ox, oy, 12);
      og.addColorStop(0, '#ffffff');
      og.addColorStop(0.45, '#38f9d7');
      og.addColorStop(1, 'rgba(56,249,215,0)');
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.arc(ox, oy, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 4. Tapered Bézier Trails + Living Chevron-Shards
  for (let i = 0; i < data.shards.length; i++) {
    const s = data.shards[i];
    if (!s.alive) continue;
    const isRelay = i === data.relayIdx;
    if (s.trail.length >= 2) {
      drawTaperedBezierRibbon(
        ctx,
        s.trail,
        isRelay ? 6.5 : 5.2,
        isRelay ? '#38f9d7' : isStriking ? '#ff2a85' : '#e040fb',
        emissiveOnly ? 0.5 : 0.42
      );
    }
    drawLatticeShard(ctx, s, isRelay, isStriking, time, emissiveOnly);
  }
}

/* ============================================================================
   3) UNIT Z-22 · HORIZON (ANOMALIE ZÉRO-G)
   ============================================================================ */
function drawTitaniumArcBlade(
  ctx: CanvasRenderingContext2D,
  rInner: number,
  rOuter: number,
  aStart: number,
  aEnd: number,
  tipColor: string,
  emissiveOnly: boolean
): void {
  if (!emissiveOnly) {
    const g = ctx.createLinearGradient(
      Math.cos(aStart) * rOuter,
      Math.sin(aStart) * rOuter,
      Math.cos(aEnd) * rOuter,
      Math.sin(aEnd) * rOuter
    );
    g.addColorStop(0, '#2c3756');
    g.addColorStop(0.5, '#1a2135');
    g.addColorStop(1, '#0e121f');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rOuter, aStart, aEnd);
    ctx.arc(0, 0, rInner, aEnd, aStart, true);
    ctx.closePath();
    ctx.fill();

    // Cool outer rim-light bevel
    ctx.strokeStyle = '#95addb';
    ctx.globalAlpha = 0.68;
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.arc(0, 0, rOuter - 0.4, aStart + 0.04, aEnd - 0.04);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Emissive leading blade tip
  ctx.strokeStyle = tipColor;
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, (rInner + rOuter) * 0.5, aEnd - 0.28, aEnd);
  ctx.stroke();
}

export function drawHorizonZ22(
  ctx: CanvasRenderingContext2D,
  data: HorizonRenderData,
  time: number,
  emissiveOnly: boolean
): void {
  const { x, y, fieldR, gateAngle, gateHalfSpan } = data;
  const isInverted = data.invertedTimer > 0;
  const pulse = 0.78 + 0.22 * Math.sin(time * 6.8);

  // 1. Null-Zone Zero-G Field Bubble + Perimeter + Floating Motes / Inversion Streaks
  ctx.save();
  ctx.translate(x, y);

  if (!emissiveOnly) {
    const bg = ctx.createRadialGradient(0, 0, 12, 0, 0, fieldR);
    if (isInverted) {
      bg.addColorStop(0, 'rgba(255, 42, 133, 0.14)');
      bg.addColorStop(0.7, 'rgba(224, 64, 251, 0.08)');
      bg.addColorStop(1, 'rgba(255, 42, 133, 0.02)');
    } else {
      bg.addColorStop(0, 'rgba(56, 249, 215, 0.09)');
      bg.addColorStop(0.7, 'rgba(87, 210, 255, 0.045)');
      bg.addColorStop(1, 'rgba(56, 249, 215, 0.01)');
    }
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(0, 0, fieldR, 0, Math.PI * 2);
    ctx.fill();

    // Floating Zero-G motes or rising hot-pink polarity inversion streaks
    if (isInverted) {
      ctx.strokeStyle = 'rgba(255, 42, 133, 0.42)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 8; i++) {
        const ang = i * 0.8 + 0.3;
        const rx = Math.cos(ang) * fieldR * 0.68;
        const prog = ((time * 1.4 + i * 0.19) % 1) * 2 - 1;
        const ry = -prog * fieldR * 0.58;
        if (Math.hypot(rx, ry) < fieldR - 14) {
          ctx.beginPath();
          ctx.moveTo(rx, ry + 10);
          ctx.lineTo(rx, ry - 10);
          ctx.stroke();
        }
      }
    } else {
      ctx.fillStyle = 'rgba(56, 249, 215, 0.36)';
      for (let i = 0; i < 10; i++) {
        const a = time * 0.35 + i * 0.628;
        const rad = fieldR * (0.42 + 0.44 * Math.sin(time * 0.7 + i * 1.9));
        const mx = Math.cos(a) * rad;
        const my = Math.sin(a) * rad;
        ctx.beginPath();
        ctx.arc(mx, my, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Subtle Null-Zone perimeter ring
    ctx.strokeStyle = isInverted ? 'rgba(255, 42, 133, 0.34)' : 'rgba(56, 249, 215, 0.24)';
    ctx.lineWidth = 1.3;
    ctx.setLineDash([6, 7]);
    ctx.lineDashOffset = time * (isInverted ? -28 : 16);
    ctx.beginPath();
    ctx.arc(0, 0, fieldR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 2. Rotating Slingshot Gate Arc (Mint-Cyan when open for FRONDE, Hot-Magenta dashed when locked during Tide Surge!)
  const gStart = gateAngle - gateHalfSpan;
  const gEnd = gateAngle + gateHalfSpan;
  const gateFlash = 1 + data.slingshotFlash * 1.4;
  const gateLocked = Boolean(data.gateLocked);
  const gateMainCol = gateLocked ? '#ff2a85' : '#38f9d7';
  const gateHaloCol = gateLocked ? `rgba(255, 42, 133, ${0.28 * pulse})` : `rgba(56, 249, 215, ${0.36 * pulse})`;

  // Dashed cyan aiming vector from Gate Arc into Z-22 Spire core (only when open!)
  if (!emissiveOnly && !gateLocked) {
    const gx = Math.cos(gateAngle) * fieldR;
    const gy = Math.sin(gateAngle) * fieldR;
    ctx.strokeStyle = 'rgba(56, 249, 215, 0.44)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 6]);
    ctx.lineDashOffset = time * 42;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(Math.cos(gateAngle) * 28, Math.sin(gateAngle) * 28);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 3-layer glowing Slingshot Gate Arc
  ctx.lineCap = 'round';
  if (gateLocked) ctx.setLineDash([8, 6]);
  ctx.strokeStyle = gateHaloCol;
  ctx.lineWidth = (gateLocked ? 8 : 11) * gateFlash;
  ctx.beginPath();
  ctx.arc(0, 0, fieldR, gStart, gEnd);
  ctx.stroke();

  ctx.strokeStyle = gateMainCol;
  ctx.lineWidth = (gateLocked ? 2.6 : 3.8) * gateFlash;
  ctx.beginPath();
  ctx.arc(0, 0, fieldR, gStart, gEnd);
  ctx.stroke();
  ctx.setLineDash([]);

  if (!gateLocked) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, fieldR, gStart + 0.06, gEnd - 0.06);
    ctx.stroke();
  }

  // Outer tactical callout arc + inward pointing chevron (or X lock pip when sealed)
  ctx.strokeStyle = gateLocked ? 'rgba(255, 42, 133, 0.5)' : 'rgba(56, 249, 215, 0.62)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, fieldR + 7.5, gStart + 0.08, gEnd - 0.08);
  ctx.stroke();

  ctx.save();
  ctx.rotate(gateAngle);
  if (gateLocked) {
    const lx = fieldR - 10;
    ctx.strokeStyle = '#ff2a85';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(lx - 4, -4);
    ctx.lineTo(lx + 4, 4);
    ctx.moveTo(lx + 4, -4);
    ctx.lineTo(lx - 4, 4);
    ctx.stroke();
  } else {
    const chevX = fieldR - 11 + Math.sin(time * 9) * 2.5;
    ctx.strokeStyle = '#38f9d7';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(chevX + 6, -5.5);
    ctx.lineTo(chevX, 0);
    ctx.lineTo(chevX + 6, 5.5);
    ctx.stroke();
  }
  ctx.restore();

  // 3. Contracting Magenta Tide Telegraph
  if (data.state === 'telegraph' && data.telegraphProg > 0) {
    const tr = fieldR * (1 - data.telegraphProg * 0.72);
    ctx.strokeStyle = `rgba(255, 42, 133, ${0.4 + data.telegraphProg * 0.5})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(24, tr), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore(); // end field translation

  // 4. Spiral Magenta Tide Blades (world space)
  for (const blade of data.blades) {
    if (blade.trail.length >= 2) {
      drawTaperedBezierRibbon(ctx, blade.trail, 8.5, '#ff2a85', emissiveOnly ? 0.72 : 0.55);
      drawTaperedBezierRibbon(ctx, blade.trail.slice(0, Math.min(4, blade.trail.length)), 3.2, '#ffffff', 0.85);
    }
    ctx.save();
    ctx.translate(blade.x, blade.y);
    ctx.rotate(blade.angle + Math.PI * 0.5);
    ctx.strokeStyle = '#ff2a85';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 10, -0.9, 0.9);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(0, 0, 10, -0.55, 0.55);
    ctx.stroke();
    ctx.restore();
  }

  // 5. Spire Core, Twin Orbital Tidal Ribbons & Counter-Rotating Crescent Rings
  ctx.save();
  ctx.translate(x, y);

  const expand = clamp(data.ringExpand, -3, 14);
  const spireCol = data.slingshotFlash > 0.15 ? '#38f9d7' : isInverted ? '#ff2a85' : '#e040fb';

  // Twin orbital Bézier tidal plasma ribbons
  ctx.save();
  ctx.lineCap = 'round';
  for (let k = 0; k < 2; k++) {
    const a = time * (1.8 + k * 0.6) + k * Math.PI;
    const rx = 28 + expand * 0.6;
    const ry = 13 + expand * 0.25;
    const x0 = Math.cos(a) * rx;
    const y0 = Math.sin(a) * ry;
    const x1 = Math.cos(a + 1.1) * rx;
    const y1 = Math.sin(a + 1.1) * ry;
    const cpx = Math.cos(a + 0.55) * (rx + 9);
    const cpy = Math.sin(a + 0.55) * (ry + 6);
    ctx.strokeStyle = k === 0 ? spireCol : '#38f9d7';
    ctx.globalAlpha = emissiveOnly ? 0.65 : 0.48;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cpx, cpy, x1, y1);
    ctx.stroke();
  }
  ctx.restore();

  // Inner tilted elliptical crescent-blade ring
  ctx.save();
  ctx.scale(1, 0.56);
  ctx.rotate(data.innerRot);
  drawTitaniumArcBlade(ctx, 13.5 + expand * 0.45, 17.8 + expand * 0.45, 0.15, 2.35, '#38f9d7', emissiveOnly);
  drawTitaniumArcBlade(ctx, 13.5 + expand * 0.45, 17.8 + expand * 0.45, Math.PI + 0.15, Math.PI + 2.35, spireCol, emissiveOnly);
  ctx.restore();

  // Outer broken counter-rotating titanium crescent-blade ring
  ctx.save();
  ctx.rotate(data.outerRot);
  drawTitaniumArcBlade(ctx, 20.5 + expand, 26.2 + expand, 0.22, 1.95, spireCol, emissiveOnly);
  drawTitaniumArcBlade(ctx, 20.5 + expand, 26.2 + expand, 2.35, 4.08, '#38f9d7', emissiveOnly);
  drawTitaniumArcBlade(ctx, 20.5 + expand, 26.2 + expand, 4.48, 6.08, spireCol, emissiveOnly);
  ctx.restore();

  // Vertical Asymmetric Titanium Spire
  if (!emissiveOnly) {
    const sg = ctx.createLinearGradient(-9, -24, 9, 22);
    if (data.hitFlash > 0) {
      sg.addColorStop(0, '#ffffff');
      sg.addColorStop(0.5, '#7efce5');
      sg.addColorStop(1, '#263252');
    } else {
      sg.addColorStop(0, '#2a3554');
      sg.addColorStop(0.45, '#1d243b');
      sg.addColorStop(0.8, '#131727');
      sg.addColorStop(1, '#0b0e19');
    }
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(0, -25.5);
    ctx.lineTo(7.8, -6.5);
    ctx.lineTo(5.4, 9.5);
    ctx.lineTo(0, 23.5);
    ctx.lineTo(-6.5, 7.5);
    ctx.lineTo(-8.6, -4.5);
    ctx.closePath();
    ctx.fill();

    // Right shadowed facet
    ctx.fillStyle = 'rgba(6, 9, 18, 0.42)';
    ctx.beginPath();
    ctx.moveTo(0, -25.5);
    ctx.lineTo(7.8, -6.5);
    ctx.lineTo(5.4, 9.5);
    ctx.lineTo(0, 23.5);
    ctx.closePath();
    ctx.fill();

    // Cool left rim-light
    ctx.strokeStyle = '#95addb';
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(0, -25.2);
    ctx.lineTo(-8.4, -4.5);
    ctx.lineTo(-6.3, 7.4);
    ctx.lineTo(0, 23.0);
    ctx.stroke();

    // Vertical smoked-glass horizon slit recess
    ctx.fillStyle = '#04060e';
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(0, -15);
    ctx.lineTo(3.4, -2);
    ctx.lineTo(0, 13.5);
    ctx.lineTo(-3.4, -2);
    ctx.closePath();
    ctx.fill();
  }

  // Pulsing incandescent vertical horizon filament (Pass 3 + Pass 5 bloom)
  ctx.fillStyle = spireCol;
  ctx.globalAlpha = 0.94 * pulse;
  ctx.beginPath();
  ctx.moveTo(0, -12.8);
  ctx.lineTo(2.1, -1.8);
  ctx.lineTo(0, 11.2);
  ctx.lineTo(-2.1, -1.8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.9 * pulse;
  ctx.beginPath();
  ctx.moveTo(0, -9.2);
  ctx.lineTo(0.95, -1.8);
  ctx.lineTo(0, 7.8);
  ctx.lineTo(-0.95, -1.8);
  ctx.closePath();
  ctx.fill();

  // Progressive HP Fissures (glowing mint-cyan fractures at <=2 HP and <=1 HP)
  if (data.hp <= 2) {
    ctx.strokeStyle = '#38f9d7';
    ctx.lineWidth = 1.4;
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.moveTo(-6.2, -3.5);
    ctx.lineTo(-1.8, -0.5);
    ctx.lineTo(4.2, -5.2);
    ctx.stroke();
  }
  if (data.hp <= 1) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.moveTo(-4.8, 7.2);
    ctx.lineTo(0.8, 3.4);
    ctx.lineTo(5.2, 8.2);
    ctx.stroke();
  }

  ctx.restore();
}
