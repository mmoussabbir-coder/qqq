/**
 * GRAVITY PROTOCOL — Studio-Grade Vector Enemy Renderers (Wave 2: V-18, R-29, D-30)
 * 1:1 Sculptural Craft Fidelity:
 * - Unit V-18 · THE PENDULUM (Adaptive Ceiling-Rail Gravitational Scythe-Bob + Sliding Mint-Cyan Clutch Core)
 * - Unit R-29 · GLAIVE (Oblique Falcon-Chassis + Dorsal Cradle + Asymmetric V-Curved Boomerang-Glaive)
 * - Unit D-30 · DREDGE (Sub-Surface Hydrodynamic Shark-Hull + Razor Dorsal Fin + Cyan Ventral Keel + Depth Mines)
 *
 * Strict Visual Constitution:
 * - Matte anodized dark titanium (#15192a -> #28314b) + cool rim-light (#95addb)
 * - Smoked glass visors (#090c14) — ZERO black outlines, ZERO round cyclops eyes
 * - Continuous quadratic Bézier plasma ribbons — ZERO stacked circles
 * - Dual-pass selective bloom (`emissiveOnly: boolean`)
 */

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const PAL = {
  armorDark: '#15192a',
  armorMid: '#1f263d',
  armorLight: '#28314b',
  armorDeep: '#0c101d',
  rim: '#95addb',
  glass: '#090c14',
  magenta: '#e040fb',
  magentaHot: '#ff3cac',
  cyan: '#38f9d7',
  cyanBright: '#b5fff3',
  white: '#eef6ff',
};

function drawBezierRibbon(
  ctx: CanvasRenderingContext2D,
  points: Array<{ x: number; y: number }>,
  maxWidth: number,
  colorStart: string,
  colorEnd: string,
  coreColor: string | null = null
): void {
  const n = points.length;
  if (n < 2) return;

  const leftPts: Array<{ x: number; y: number }> = [];
  const rightPts: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < n; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    let tx = next.x - prev.x;
    let ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    const nx = -ty;
    const ny = tx;

    const t = i / (n - 1);
    const taper = Math.pow(1 - t, 1.3);
    const halfW = maxWidth * 0.5 * taper;
    leftPts.push({ x: p.x + nx * halfW, y: p.y + ny * halfW });
    rightPts.push({ x: p.x - nx * halfW, y: p.y - ny * halfW });
  }

  const head = points[0];
  const tail = points[n - 1];
  const grad = ctx.createLinearGradient(head.x, head.y, tail.x, tail.y);
  grad.addColorStop(0, colorStart);
  grad.addColorStop(1, colorEnd);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(leftPts[0].x, leftPts[0].y);
  for (let i = 1; i < n - 1; i++) {
    const mx = (leftPts[i].x + leftPts[i + 1].x) * 0.5;
    const my = (leftPts[i].y + leftPts[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(leftPts[i].x, leftPts[i].y, mx, my);
  }
  ctx.lineTo(tail.x, tail.y);
  for (let i = n - 2; i >= 1; i--) {
    const mx = (rightPts[i].x + rightPts[i - 1].x) * 0.5;
    const my = (rightPts[i].y + rightPts[i - 1].y) * 0.5;
    ctx.quadraticCurveTo(rightPts[i].x, rightPts[i].y, mx, my);
  }
  ctx.lineTo(rightPts[0].x, rightPts[0].y);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  if (coreColor && n >= 2) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < n - 1; i++) {
      const mx = (points[i].x + points[i + 1].x) * 0.5;
      const my = (points[i].y + points[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
    }
    ctx.lineTo(tail.x, tail.y);
    const coreGrad = ctx.createLinearGradient(head.x, head.y, tail.x, tail.y);
    coreGrad.addColorStop(0, coreColor);
    coreGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = coreGrad;
    ctx.lineWidth = Math.max(1.1, maxWidth * 0.24);
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

function drawTitaniumPoly(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  gradY0: number,
  gradY1: number,
  rimIndices: number[] | null = null,
  rimWidth = 1.45,
  flash = false
): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();

  if (flash) {
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    return;
  }

  const grad = ctx.createLinearGradient(0, gradY0, 0, gradY1);
  grad.addColorStop(0, PAL.armorLight);
  grad.addColorStop(0.52, PAL.armorMid);
  grad.addColorStop(1, PAL.armorDark);
  ctx.fillStyle = grad;
  ctx.fill();

  if (rimIndices && rimIndices.length >= 2) {
    ctx.beginPath();
    ctx.moveTo(pts[rimIndices[0]][0], pts[rimIndices[0]][1]);
    for (let i = 1; i < rimIndices.length; i++) {
      ctx.lineTo(pts[rimIndices[i]][0], pts[rimIndices[i]][1]);
    }
    ctx.strokeStyle = PAL.rim;
    ctx.lineWidth = rimWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

/* ============================================================================
   1. UNIT V-18 · THE PENDULUM (BALANCIER GRAVITATIONNEL ADAPTATIF)
   ============================================================================ */

export interface PendulumVeilPoint {
  ox: number;
  oy: number;
  ix: number;
  iy: number;
  life: number;
  maxLife: number;
}

export interface PendulumShockwaveState {
  x: number;
  y: number;
  startX: number;
  dir: 1 | -1;
  speed: number;
  maxDist: number;
  alpha: number;
  hitPlayer: boolean;
}

export interface PendulumSteamWisp {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  grow: number;
  life: number;
  maxLife: number;
}

export interface PendulumRenderData {
  x: number;
  pivotY: number;
  ceilY: number;
  floorY: number;
  railMinX: number;
  railMaxX: number;
  baseArmLen: number;
  armStretch: number;
  theta: number;
  torsionBend: number;
  sweepDir: 1 | -1;
  state: string;
  zenithProgress: number;
  cowlLift: number;
  clutchDrop: number;
  coreExposure: number;
  opticTrack: number;
  opticTight: number;
  pivotOx: number;
  pivotOy: number;
  pivotRipple: number;
  bobRipple: number;
  bobVib: number;
  perturbTimer: number;
  chromaticTimer: number;
  shiver: number;
  hitFlash: number;
  hp: number;
  maxHp: number;
  sweepVeil: PendulumVeilPoint[];
  shockwaves: PendulumShockwaveState[];
  steamWisps: PendulumSteamWisp[];
}

export function drawPendulumV18(
  ctx: CanvasRenderingContext2D,
  d: PendulumRenderData,
  time: number,
  emissiveOnly: boolean
): void {
  const flash = d.hitFlash > 0.14;
  const shX = d.shiver > 0.04 ? Math.sin(time * 73) * d.shiver * 1.1 : 0;
  const shY = d.shiver > 0.04 ? Math.cos(time * 67) * d.shiver * 0.9 : 0;

  const px = d.x + d.pivotOx + shX;
  const py = d.pivotY + d.pivotOy + shY;
  const armLen = d.baseArmLen + d.armStretch;
  const bx = px + Math.sin(d.theta) * armLen + (d.bobVib > 0.05 ? Math.sin(time * 95) * d.bobVib * 2.2 : 0);
  const by = py + Math.cos(d.theta) * armLen;

  const isStall = d.state === 'stall';
  const isSweep = d.state === 'sweep';
  const isZenith = d.state === 'zenith';
  const isHot = isSweep || isZenith;
  const isCyan = d.coreExposure > 0.35;

  // 1. Overhead Glowing Magnetic Ceiling Rail
  {
    const ry = d.ceilY + 1.5;
    const x1 = d.railMinX + 8;
    const x2 = d.railMaxX - 8;
    if (x2 > x1 + 8) {
      ctx.save();
      if (!emissiveOnly) {
        ctx.fillStyle = '#090d18';
        ctx.fillRect(x1, d.ceilY, x2 - x1, 4.6);
        ctx.fillStyle = '#252f49';
        ctx.fillRect(x1 - 4, d.ceilY, 5, 6.2);
        ctx.fillRect(x2 - 1, d.ceilY, 5, 6.2);
      }
      const railCol = isCyan ? PAL.cyan : isHot ? PAL.magentaHot : PAL.cyan;
      ctx.strokeStyle = railCol;
      ctx.globalAlpha = emissiveOnly ? 0.62 : 0.45;
      ctx.lineWidth = emissiveOnly ? 2.2 : 1.1;
      ctx.beginPath();
      ctx.moveTo(x1, ry + 1.2);
      ctx.lineTo(x2, ry + 1.2);
      ctx.stroke();

      const span = 52;
      const gx1 = clamp(px - span, x1, x2);
      const gx2 = clamp(px + span, x1, x2);
      if (gx2 > gx1 + 1) {
        const g = ctx.createLinearGradient(px - span, ry, px + span, ry);
        g.addColorStop(0.0, 'rgba(0,0,0,0)');
        g.addColorStop(0.5, isCyan ? PAL.cyan : '#f5d0fe');
        g.addColorStop(1.0, 'rgba(0,0,0,0)');
        ctx.strokeStyle = g;
        ctx.globalAlpha = 0.92;
        ctx.lineWidth = emissiveOnly ? 3.4 : 1.8;
        ctx.beginPath();
        ctx.moveTo(gx1, ry + 1.2);
        ctx.lineTo(gx2, ry + 1.2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 2. Floor Shadow & Moving Light Spill beneath Crescent Bob
  if (!emissiveOnly) {
    const height = Math.max(8, d.floorY - by);
    const prox = clamp(1 - height / 210, 0.14, 1);
    const rgb = isCyan ? '56, 249, 215' : isHot ? '255, 60, 172' : '224, 64, 251';
    ctx.save();
    const sh = ctx.createRadialGradient(bx, d.floorY, 4, bx, d.floorY, 40 * prox);
    sh.addColorStop(0, `rgba(2, 4, 10, ${(0.72 * prox).toFixed(3)})`);
    sh.addColorStop(1, 'rgba(2, 4, 10, 0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(bx, d.floorY + 0.5, 40 * prox, 5.2 * prox, 0, 0, Math.PI * 2);
    ctx.fill();

    const pool = ctx.createRadialGradient(bx, d.floorY, 2, bx, d.floorY, 44 * prox);
    pool.addColorStop(0, `rgba(${rgb}, ${(0.34 * prox).toFixed(3)})`);
    pool.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.ellipse(bx, d.floorY + 0.5, 44 * prox, 6.2 * prox, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Dashed Magenta Arc Telegraph & Nadir Impact Chevron during ZÉNITH
  if (isZenith) {
    const p = clamp(d.zenithProgress, 0, 1);
    const alpha = 0.42 + p * 0.52;
    const R = d.baseArmLen + 9;
    const aStart = Math.PI * 0.5 + d.sweepDir * 1.257;
    const aEnd = Math.PI * 0.5 - d.sweepDir * 1.275;

    ctx.save();
    ctx.strokeStyle = `rgba(255, 60, 172, ${alpha.toFixed(3)})`;
    ctx.lineWidth = emissiveOnly ? 2.6 : 1.2;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -time * 95 * d.sweepDir;
    ctx.beginPath();
    ctx.arc(px, py, R, aStart, aEnd, d.sweepDir > 0);
    ctx.stroke();
    ctx.setLineDash([]);

    // Sharp directional impact chevron at nadir
    const nx = px;
    const ny = Math.min(d.floorY - 6, py + R);
    const chevScale = lerp(1.25, 0.92, p);
    ctx.save();
    ctx.translate(nx, ny);
    ctx.scale(d.sweepDir * chevScale, chevScale);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#ff6ec2';
    ctx.lineWidth = emissiveOnly ? 3.2 : 1.7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-8, -7);
    ctx.lineTo(4, 0);
    ctx.lineTo(-8, 7);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  // 4. Continuous Tapered Bézier Plasma Sweep Veil during FAUCHAGE
  if (d.sweepVeil.length > 1) {
    const pts = d.sweepVeil;
    ctx.save();
    const head = pts[0];
    const tail = pts[pts.length - 1];
    const g = ctx.createLinearGradient(head.ox, head.oy, tail.ox, tail.oy);
    g.addColorStop(0.0, emissiveOnly ? 'rgba(255, 240, 255, 0.88)' : 'rgba(255, 60, 172, 0.62)');
    g.addColorStop(0.38, 'rgba(224, 64, 251, 0.34)');
    g.addColorStop(1.0, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = g;

    ctx.beginPath();
    ctx.moveTo(pts[0].ox, pts[0].oy);
    for (let i = 1; i < pts.length - 1; i++) {
      ctx.quadraticCurveTo(
        pts[i].ox,
        pts[i].oy,
        (pts[i].ox + pts[i + 1].ox) * 0.5,
        (pts[i].oy + pts[i + 1].oy) * 0.5
      );
    }
    ctx.lineTo(tail.ox, tail.oy);
    ctx.lineTo(tail.ix, tail.iy);
    for (let i = pts.length - 2; i >= 1; i--) {
      ctx.quadraticCurveTo(
        pts[i].ix,
        pts[i].iy,
        (pts[i].ix + pts[i - 1].ix) * 0.5,
        (pts[i].iy + pts[i - 1].iy) * 0.5
      );
    }
    ctx.lineTo(pts[0].ix, pts[0].iy);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 244, 255, 0.85)';
    ctx.lineWidth = emissiveOnly ? 2.4 : 1.25;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].ox, pts[0].oy);
    for (let i = 1; i < pts.length - 1; i++) {
      ctx.quadraticCurveTo(
        pts[i].ox,
        pts[i].oy,
        (pts[i].ox + pts[i + 1].ox) * 0.5,
        (pts[i].oy + pts[i + 1].oy) * 0.5
      );
    }
    ctx.stroke();
    ctx.restore();
  }

  // 5. Low Floor-Skimming Nadir Shockwaves
  for (const w of d.shockwaves) {
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.scale(w.dir, 1);
    ctx.globalAlpha = clamp(w.alpha, 0, 1);

    const wg = ctx.createLinearGradient(12, -10, -30, 0);
    wg.addColorStop(0.0, 'rgba(255, 246, 255, 0.96)');
    wg.addColorStop(0.24, 'rgba(255, 60, 172, 0.90)');
    wg.addColorStop(0.66, 'rgba(224, 64, 251, 0.36)');
    wg.addColorStop(1.0, 'rgba(224, 64, 251, 0)');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.quadraticCurveTo(14, -13, 1.5, -20);
    ctx.quadraticCurveTo(-8, -10, -30, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = emissiveOnly ? 2.4 : 1.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(11.4, -0.5);
    ctx.quadraticCurveTo(13.4, -12.4, 1.8, -19.2);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Thermal Cooling Mist Wisps venting from Open Cyan Clutch
  if (!emissiveOnly && d.steamWisps.length > 0) {
    ctx.save();
    for (const w of d.steamWisps) {
      const a = clamp(w.life / w.maxLife, 0, 1);
      ctx.fillStyle = `rgba(115, 250, 232, ${(a * 0.25).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 7. Chromatic Cyan/Magenta Aberration Split on CRITIQUE (170 ms)
  if (d.chromaticTimer > 0.005) {
    const p = clamp(d.chromaticTimer / 0.17, 0, 1);
    const off = (3.4 + p * 8.6) * Math.sin(p * Math.PI * 2.5);
    for (const ghost of [
      { ox: -off, col: PAL.cyan },
      { ox: off, col: PAL.magentaHot },
    ]) {
      ctx.save();
      ctx.globalAlpha = clamp(0.44 * p, 0, 1);
      ctx.fillStyle = ghost.col;
      ctx.beginPath();
      ctx.roundRect(px + ghost.ox - 18, py - 8, 36, 16, 4);
      ctx.fill();
      ctx.save();
      ctx.translate(bx + ghost.ox, by);
      ctx.rotate(-d.theta);
      ctx.beginPath();
      ctx.ellipse(0, 0, 28, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();
    }
  }

  // 8. ELEMENT 2: DOUBLE TAUT PLASMA TORSION ARM (QUADRATIC BÉZIER INERTIA)
  {
    const x1 = px;
    const y1 = py + 5 + d.clutchDrop * 0.75;
    const dx = bx - x1;
    const dy = by - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const perturb = d.perturbTimer > 0;
    const crackle = isStall || perturb ? Math.sin(time * 58) * 3.2 : 0;
    const midX = (x1 + bx) * 0.5 + nx * (d.torsionBend + crackle);
    const midY = (y1 + by) * 0.5 + ny * (d.torsionBend + crackle);

    let mainCol = '#d946ef';
    let coreCol = '#f8e6ff';
    if (isHot) {
      mainCol = perturb ? PAL.cyan : PAL.magentaHot;
      coreCol = '#ffffff';
    } else if (isStall) {
      mainCol = '#67f5e6';
      coreCol = '#e6fffb';
    }

    const strandGap = isStall ? 3.2 : isSweep ? 1.8 : 2.5;
    const pulse = isStall ? 0.45 + 0.45 * Math.sin(time * 36) : 0.86 + 0.14 * Math.sin(time * 12);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.globalAlpha = clamp(pulse, 0.2, 1);

    for (const side of [-1, 1]) {
      const sx1 = x1 + nx * (side * strandGap * 1.15);
      const sy1 = y1 + ny * (side * strandGap * 1.15);
      const smx = midX + nx * (side * strandGap * 0.72);
      const smy = midY + ny * (side * strandGap * 0.72);
      const sx2 = bx + nx * (side * strandGap * 0.45);
      const sy2 = by + ny * (side * strandGap * 0.45);

      ctx.strokeStyle = mainCol;
      ctx.lineWidth = (emissiveOnly ? 3.8 : 2.1) + (isSweep ? 1.2 : 0);
      ctx.beginPath();
      ctx.moveTo(sx1, sy1);
      ctx.quadraticCurveTo(smx, smy, sx2, sy2);
      ctx.stroke();

      ctx.strokeStyle = coreCol;
      ctx.lineWidth = (emissiveOnly ? 1.3 : 0.75) + (isSweep ? 0.45 : 0);
      ctx.stroke();
    }

    const ag = ctx.createRadialGradient(bx, by, 0.5, bx, by, isSweep ? 11 : 7);
    ag.addColorStop(0.0, '#ffffff');
    ag.addColorStop(0.4, mainCol);
    ag.addColorStop(1.0, 'rgba(224, 64, 251, 0)');
    ctx.fillStyle = ag;
    ctx.beginPath();
    ctx.arc(bx, by, isSweep ? 11 : 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 9. ELEMENT 1: CEILING PIVOT SLED (~36×16 px) + SLIDING MINT-CYAN CLUTCH CORE
  {
    const exp = d.coreExposure;
    const pulse = 0.85 + 0.15 * Math.sin(time * (5.5 + exp * 10));

    ctx.save();
    ctx.translate(px, py);

    // A. Sliding Cylindrical Clutch Core
    if (d.clutchDrop > 0.6 || exp > 0.04) {
      ctx.save();
      ctx.translate(0, 4.0 + d.clutchDrop);
      if (!emissiveOnly) {
        const cg = ctx.createLinearGradient(-9, -6, 9, 6);
        cg.addColorStop(0.0, '#0c101c');
        cg.addColorStop(0.5, '#1d253d');
        cg.addColorStop(1.0, '#0a0d17');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.roundRect(-8.5, -5.8, 17.0, 11.4, 4.0);
        ctx.fill();
      }
      if (exp > 0.04) {
        ctx.save();
        ctx.globalAlpha = clamp(exp * 1.15 * pulse, 0, 1);
        const ag = ctx.createRadialGradient(0, 0, 1, 0, 0, 17);
        ag.addColorStop(0.0, 'rgba(235, 255, 252, 0.98)');
        ag.addColorStop(0.38, 'rgba(56, 249, 215, 0.88)');
        ag.addColorStop(1.0, 'rgba(56, 249, 215, 0)');
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.ellipse(0, 0, 17, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = PAL.cyan;
        ctx.beginPath();
        ctx.roundRect(-6.8, -3.2, 13.6, emissiveOnly ? 6.8 : 5.6, 2.8);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(-4.6, -1.5, 9.2, 2.8, 1.4);
        ctx.fill();
        ctx.restore();

        // Crisp diegetic [SHIFT] hint when clutch core is exposed
        if (!emissiveOnly && exp > 0.55) {
          ctx.save();
          ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillStyle = PAL.cyan;
          ctx.textAlign = 'center';
          ctx.fillText('[SHIFT]', 0, 21);
          ctx.restore();
        }
      }
      ctx.restore();
    }

    // B. Tapered Trapezoidal Ceiling Pivot Sled
    ctx.save();
    ctx.translate(0, -d.cowlLift * 0.55);

    if (!emissiveOnly) {
      ctx.beginPath();
      ctx.moveTo(-19.5, -7.2);
      ctx.lineTo(19.5, -7.2);
      ctx.lineTo(15.2, 4.8);
      ctx.quadraticCurveTo(13.8, 7.6, 10.2, 7.6);
      ctx.lineTo(-10.2, 7.6);
      ctx.quadraticCurveTo(-13.8, 7.6, -15.2, 4.8);
      ctx.closePath();

      if (flash) {
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      } else {
        const pg = ctx.createLinearGradient(-18, -7.5, 18, 8);
        pg.addColorStop(0.0, PAL.armorLight);
        pg.addColorStop(0.4, PAL.armorMid);
        pg.addColorStop(0.78, PAL.armorDark);
        pg.addColorStop(1.0, '#0e1220');
        ctx.fillStyle = pg;
        ctx.fill();

        ctx.save();
        ctx.clip();

        const ao = ctx.createLinearGradient(0, -7.5, 0, -2.5);
        ao.addColorStop(0.0, 'rgba(3, 5, 11, 0.72)');
        ao.addColorStop(1.0, 'rgba(3, 5, 11, 0)');
        ctx.fillStyle = ao;
        ctx.fillRect(-20, -7.5, 40, 5.2);

        const bRgb = exp > 0.25 ? '56, 249, 215' : '224, 64, 251';
        const bnc = ctx.createLinearGradient(0, 8, 0, 2);
        bnc.addColorStop(0, `rgba(${bRgb}, ${(0.22 + exp * 0.42).toFixed(3)})`);
        bnc.addColorStop(1, `rgba(${bRgb}, 0)`);
        ctx.fillStyle = bnc;
        ctx.fillRect(-18, 2, 36, 6);

        ctx.strokeStyle = 'rgba(4, 6, 12, 0.65)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(-11.5, -7.2);
        ctx.lineTo(-9.5, 7.6);
        ctx.moveTo(11.5, -7.2);
        ctx.lineTo(9.5, 7.6);
        ctx.stroke();
        ctx.restore();

        // Crisp cool lower/side bevel rim-light (#95addb)
        ctx.strokeStyle = PAL.rim;
        ctx.globalAlpha = 0.88;
        ctx.lineWidth = 1.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-14.6, 5.2);
        ctx.quadraticCurveTo(-13.2, 7.3, -10.0, 7.3);
        ctx.lineTo(10.0, 7.3);
        ctx.quadraticCurveTo(13.2, 7.3, 14.6, 5.2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // C. Horizontal Smoked-Glass Visor Slit (ZERO round eye!)
    const traceVisor = () => {
      ctx.beginPath();
      ctx.roundRect(-9.6, -2.2, 19.2, 4.6, 2.3);
    };
    ctx.save();
    if (!emissiveOnly) {
      traceVisor();
      ctx.fillStyle = '#04060e';
      ctx.fill();
    }
    traceVisor();
    ctx.clip();

    const tight = d.opticTight;
    const visorCyan = exp > 0.45;
    const barW = lerp(5.6, 15.8, tight);
    const barH = lerp(2.2, 1.15, tight) * (emissiveOnly ? 1.35 : 1.0);
    const bxOff = d.opticTrack * (1 - tight * 0.72) * 5.2;
    const col = visorCyan ? PAL.cyan : tight > 0.35 ? PAL.magentaHot : PAL.magenta;

    const hg = ctx.createRadialGradient(bxOff, 0, 0.4, bxOff, 0, 8.5);
    hg.addColorStop(0.0, 'rgba(255, 246, 255, 0.96)');
    hg.addColorStop(0.35, col);
    hg.addColorStop(1.0, 'rgba(224, 64, 251, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.ellipse(bxOff, 0, 9.5, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.roundRect(bxOff - barW * 0.5, -barH * 0.5, barW, barH, barH * 0.5);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(bxOff - barW * 0.36, -barH * 0.28, barW * 0.72, barH * 0.56, barH * 0.28);
    ctx.fill();
    ctx.restore();

    // Armored Deflection Ripple on Pivot
    if (d.pivotRipple > 0.03) {
      ctx.save();
      ctx.globalAlpha = d.pivotRipple;
      ctx.strokeStyle = '#e8ffff';
      ctx.lineWidth = emissiveOnly ? 3.0 : 1.5;
      ctx.beginPath();
      ctx.moveTo(-17, 5);
      ctx.lineTo(-10, 9.2);
      ctx.lineTo(10, 9.2);
      ctx.lineTo(17, 5);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore(); // cowlLift
    ctx.restore(); // pivot
  }

  // 10. ELEMENT 3: CRESCENT SCYTHE-BOB (~58×22 px AERODYNAMIC TITANIUM BLADE)
  {
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(-d.theta);

    const traceCrescent = () => {
      ctx.beginPath();
      ctx.moveTo(-30.0, -7.2);
      ctx.quadraticCurveTo(0, -0.5, 30.0, -7.2);
      ctx.bezierCurveTo(25.5, 6.2, 13.5, 13.8, 0, 14.2);
      ctx.bezierCurveTo(-13.5, 13.8, -25.5, 6.2, -30.0, -7.2);
      ctx.closePath();
    };

    if (!emissiveOnly) {
      traceCrescent();
      if (flash) {
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      } else {
        const bg = ctx.createLinearGradient(-26, -8, 26, 15);
        bg.addColorStop(0.0, '#2a3450');
        bg.addColorStop(0.36, PAL.armorMid);
        bg.addColorStop(0.76, PAL.armorDark);
        bg.addColorStop(1.0, '#0d101c');
        ctx.fillStyle = bg;
        ctx.fill();

        ctx.save();
        ctx.clip();

        const topF = ctx.createLinearGradient(0, -8, 0, 4);
        topF.addColorStop(0.0, 'rgba(149, 173, 219, 0.16)');
        topF.addColorStop(1.0, 'rgba(149, 173, 219, 0)');
        ctx.fillStyle = topF;
        ctx.fillRect(-31, -8, 62, 11);

        const bRgb = isStall ? '56, 249, 215' : isHot ? '255, 60, 172' : '224, 64, 251';
        const bnc = ctx.createLinearGradient(0, 15, 0, 5);
        bnc.addColorStop(0, `rgba(${bRgb}, ${(isHot ? 0.42 : 0.24).toFixed(3)})`);
        bnc.addColorStop(1, `rgba(${bRgb}, 0)`);
        ctx.fillStyle = bnc;
        ctx.fillRect(-30, 5, 60, 10);

        ctx.strokeStyle = 'rgba(4, 6, 12, 0.68)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-22, -2.5);
        ctx.quadraticCurveTo(0, 6.2, 22, -2.5);
        ctx.stroke();
        ctx.restore();

        // Crisp cool dorsal rim-light (#95addb)
        ctx.strokeStyle = PAL.rim;
        ctx.globalAlpha = 0.88;
        ctx.lineWidth = 1.05;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-28.4, -6.5);
        ctx.quadraticCurveTo(0, -0.3, 28.4, -6.5);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // Razor lower outer plasma cutting edge
    const edgeCol = d.bobRipple > 0.2 ? '#e8ffff' : isStall ? '#67f5e6' : isHot ? PAL.magentaHot : PAL.magenta;
    const edgeAlpha = isStall ? 0.58 : isHot ? 1.0 : 0.8;
    ctx.save();
    ctx.globalAlpha = edgeAlpha;
    ctx.lineCap = 'round';
    ctx.strokeStyle = edgeCol;
    ctx.lineWidth = emissiveOnly ? (isHot ? 4.2 : 2.8) : isHot ? 2.2 : 1.45;
    ctx.beginPath();
    ctx.moveTo(-28.8, -5.8);
    ctx.bezierCurveTo(-24.8, 6.5, -13.2, 14.0, 0, 14.4);
    ctx.bezierCurveTo(13.2, 14.0, 24.8, 6.5, 28.8, -5.8);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = edgeAlpha * (isHot ? 0.94 : 0.65);
    ctx.lineWidth = isHot ? 1.0 : 0.65;
    ctx.beginPath();
    ctx.moveTo(-23.5, 2.2);
    ctx.bezierCurveTo(-18.5, 10.2, -9.5, 14.0, 0, 14.4);
    ctx.bezierCurveTo(9.5, 14.0, 18.5, 10.2, 23.5, 2.2);
    ctx.stroke();
    ctx.restore();

    if (d.bobRipple > 0.03) {
      ctx.save();
      ctx.globalAlpha = d.bobRipple;
      ctx.strokeStyle = '#e8ffff';
      ctx.lineWidth = emissiveOnly ? 3.2 : 1.6;
      ctx.beginPath();
      ctx.moveTo(-31, -6);
      ctx.bezierCurveTo(-26, 9, -13, 17, 0, 17.5);
      ctx.bezierCurveTo(13, 17, 26, 9, 31, -6);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  // Compact HP pips above ceiling sled (non-emissive)
  if (!emissiveOnly && d.maxHp > 1 && d.hp < d.maxHp) {
    drawCompactHpPips(ctx, px, d.ceilY - 9, d.hp, d.maxHp, isCyan ? PAL.cyan : PAL.magenta);
  }
}

/* ============================================================================
   2. UNIT R-29 · GLAIVE (FAUCHEUR BOOMERANG)
   ============================================================================ */

export interface GlaiveBoomerangState {
  x: number;
  y: number;
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  apexX: number;
  apexY: number;
  vx: number;
  vy: number;
  curveSign: 1 | -1;
  scale: number;
  spin: number;
  state: 'DELAY' | 'OUTBOUND' | 'APEX' | 'RETURN' | 'DEFLECTED' | 'FROZEN';
  delayTimer: number;
  t: number;
  outDur: number;
  apexTimer: number;
  apexNotified: boolean;
  retDur: number;
  retCtrlOffset: number;
  isCyan: boolean;
  freezeTimer: number;
  freezeMax: number;
  life: number;
  trail: Array<{ x: number; y: number }>;
}

export interface GlaiveDartState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  trail: Array<{ x: number; y: number }>;
}

export interface GlaiveRenderData {
  x: number;
  y: number;
  facing: 1 | -1;
  gDir: 1 | -1;
  armed: boolean;
  cradleSpread: number;
  lean: number;
  lookY: number;
  charge: number;
  critFlash: number;
  hitFlash: number;
  hp: number;
  maxHp: number;
  boomerangs: GlaiveBoomerangState[];
  darts: GlaiveDartState[];
}

function drawBoomerangBlade(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: {
    angle: number;
    scale: number;
    isCyan: boolean;
    isFrozen: boolean;
    isDeflected: boolean;
    freezeFrac: number;
    time: number;
    trailPts: Array<{ x: number; y: number }> | null;
    hintKey: string | null;
    emissiveOnly: boolean;
  }
): void {
  const { angle, scale, isCyan, isFrozen, isDeflected, freezeFrac, time, trailPts, hintKey, emissiveOnly } = opts;

  ctx.save();

  // Continuous Bézier plasma trail
  if (trailPts && trailPts.length >= 2 && !isFrozen) {
    drawBezierRibbon(
      ctx,
      trailPts,
      (isDeflected ? 22 : isCyan ? 17 : 15) * scale,
      isCyan ? 'rgba(56, 249, 215, 0.98)' : 'rgba(255, 60, 172, 0.92)',
      isCyan ? 'rgba(56, 249, 215, 0)' : 'rgba(224, 64, 251, 0)',
      '#ffffff'
    );
  }

  ctx.translate(x, y);

  // Volumetric Cyan Halo + Ring in APEX / FROZEN / DEFLECTED
  if (isCyan || isFrozen || isDeflected) {
    const pulse = 0.86 + Math.sin(time * 18) * 0.14;
    const haloR = (isDeflected ? 34 : 29) * scale * pulse;
    const rad = ctx.createRadialGradient(0, 0, 2, 0, 0, haloR);
    rad.addColorStop(0, isDeflected ? 'rgba(181, 255, 243, 0.72)' : 'rgba(56, 249, 215, 0.44)');
    rad.addColorStop(0.55, 'rgba(56, 249, 215, 0.14)');
    rad.addColorStop(1, 'rgba(56, 249, 215, 0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    ctx.fill();

    if (!isDeflected) {
      ctx.save();
      ctx.strokeStyle = PAL.cyan;
      ctx.lineWidth = (isFrozen ? 2.4 : 1.8) * scale * (emissiveOnly ? 1.35 : 1);
      ctx.beginPath();
      if (isFrozen) {
        ctx.arc(0, 0, 23 * scale, -Math.PI * 0.5, -Math.PI * 0.5 + clamp(freezeFrac, 0, 1) * Math.PI * 2);
      } else {
        ctx.arc(0, 0, 22 * scale, time * 4, time * 4 + Math.PI * 1.15);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.save();
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // Asymmetric V-Curved Boomerang-Glaive (100% Bézier)
  if (!emissiveOnly) {
    ctx.beginPath();
    ctx.moveTo(23, -15);
    ctx.bezierCurveTo(6, -15, -7, -9, -12, 0);
    ctx.bezierCurveTo(-7, 9, 4, 16, 17, 18);
    ctx.bezierCurveTo(8, 10, 2, 5, -1.5, 0);
    ctx.bezierCurveTo(2.5, -5, 11, -9, 23, -15);
    ctx.closePath();

    const grad = ctx.createLinearGradient(-12, -16, 23, 18);
    grad.addColorStop(0, PAL.armorLight);
    grad.addColorStop(0.55, PAL.armorMid);
    grad.addColorStop(1, PAL.armorDark);
    ctx.fillStyle = grad;
    ctx.fill();

    // Fine outer rim-light (#95addb or cyanBright)
    ctx.beginPath();
    ctx.moveTo(23, -15);
    ctx.bezierCurveTo(6, -15, -7, -9, -12, 0);
    ctx.bezierCurveTo(-7, 9, 4, 16, 17, 18);
    ctx.strokeStyle = isCyan ? PAL.cyanBright : PAL.rim;
    ctx.lineWidth = 1.45;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Incandescent inner plasma cutting edge
  const edgeCol = isCyan ? PAL.cyan : PAL.magentaHot;
  ctx.save();
  ctx.strokeStyle = edgeCol;
  ctx.lineWidth = (isCyan ? 2.4 : 2.0) * (emissiveOnly ? 1.55 : 1);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(21, -13.5);
  ctx.bezierCurveTo(10, -8, 2.2, -4.5, -1.5, 0);
  ctx.bezierCurveTo(2, 4.5, 8, 9.5, 15.5, 16.5);
  ctx.stroke();

  // Crystalline central elbow core
  ctx.fillStyle = isCyan ? '#ffffff' : PAL.magentaHot;
  ctx.beginPath();
  ctx.moveTo(-7.5, 0);
  ctx.lineTo(-3.5, -2.8);
  ctx.lineTo(0.2, 0);
  ctx.lineTo(-3.5, 2.8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore(); // rotate + scale

  if (!emissiveOnly && hintKey) {
    ctx.save();
    ctx.font = `700 ${Math.round(9.5 * scale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = PAL.cyan;
    ctx.textAlign = 'center';
    ctx.fillText(hintKey, 0, -29 * scale);
    ctx.restore();
  }

  ctx.restore();
}

export function drawGlaiveR29(
  ctx: CanvasRenderingContext2D,
  d: GlaiveRenderData,
  time: number,
  emissiveOnly: boolean
): void {
  const isCyan = d.critFlash > 0.15;
  const flash = d.hitFlash > 0.14;
  const energyCol = isCyan ? PAL.cyan : d.charge > 0.45 ? PAL.magentaHot : PAL.magenta;

  // 1. Subtle recall dashed curve guide for active boomerangs
  if (!emissiveOnly) {
    for (const bm of d.boomerangs) {
      if (bm.state === 'DELAY') continue;
      ctx.save();
      const lg = ctx.createLinearGradient(bm.x, bm.y, d.x, d.y);
      lg.addColorStop(0, bm.isCyan ? 'rgba(56, 249, 215, 0.48)' : 'rgba(255, 60, 172, 0.28)');
      lg.addColorStop(1, 'rgba(149, 173, 219, 0.05)');
      ctx.strokeStyle = lg;
      ctx.lineWidth = 1.15;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(bm.x, bm.y);
      ctx.quadraticCurveTo((bm.x + d.x) * 0.5, (bm.y + d.y) * 0.5 + bm.retCtrlOffset * 0.35, d.x, d.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // 2. Harass Feather Darts
  for (const dart of d.darts) {
    if (dart.trail.length >= 2) {
      drawBezierRibbon(
        ctx,
        dart.trail,
        emissiveOnly ? 8 : 6,
        'rgba(255, 60, 172, 0.92)',
        'rgba(224, 64, 251, 0)',
        '#ffffff'
      );
    }
    const ang = Math.atan2(dart.vy, dart.vx);
    ctx.save();
    ctx.translate(dart.x, dart.y);
    ctx.rotate(ang);
    ctx.fillStyle = PAL.magentaHot;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-4, -3.4);
    ctx.lineTo(-1.5, 0);
    ctx.lineTo(-4, 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-1, -1.3);
    ctx.lineTo(-1, 1.3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 3. R-29 GLAIVE Chassis (Oblique Falcon-Chassis + Dorsal Cradle + Docked Boomerang)
  ctx.save();
  ctx.translate(d.x, d.y);
  ctx.scale(d.facing, d.gDir);
  ctx.rotate(d.lean);

  // Element 3 (when armed): Docked V-Curved Boomerang-Glaive on dorsal cradle
  if (d.armed) {
    ctx.save();
    ctx.translate(-8 - d.charge * 3, -9 - d.cradleSpread * 0.35);
    drawBoomerangBlade(ctx, 0, 0, {
      angle: -0.45 - d.charge * 0.38,
      scale: 1.02,
      isCyan,
      isFrozen: false,
      isDeflected: false,
      freezeFrac: 1,
      time,
      trailPts: null,
      hintKey: null,
      emissiveOnly,
    });
    ctx.restore();
  }

  // Element 1B: Floating Dorsal Cradle Jaws
  const sp = (d.armed ? 0 : 4.2) + d.cradleSpread;
  if (!emissiveOnly) {
    drawTitaniumPoly(
      ctx,
      [
        [-17, -14 - sp],
        [-4, -18 - sp],
        [3, -11 - sp * 0.5],
        [-11, -9 - sp * 0.5],
      ],
      -19 - sp,
      -9,
      [0, 1, 2],
      1.25,
      flash
    );
    drawTitaniumPoly(
      ctx,
      [
        [-20, 4 + sp * 0.6],
        [-8, 1 + sp * 0.3],
        [-4, 10 + sp * 0.5],
        [-16, 12 + sp * 0.7],
      ],
      1,
      13 + sp,
      [0, 1],
      1.15,
      flash
    );
  }

  // Subtle magnetic recall arc inside empty cradle when boomerang is in flight
  if (!d.armed) {
    ctx.save();
    ctx.strokeStyle = isCyan ? PAL.cyan : 'rgba(224, 64, 251, 0.72)';
    ctx.lineWidth = emissiveOnly ? 2.4 : 1.3;
    ctx.beginPath();
    ctx.arc(-11, -4, 7 + Math.sin(time * 12) * 1.2, Math.PI * 0.65, Math.PI * 1.45);
    ctx.stroke();
    ctx.restore();
  }

  // Element 1A: Oblique Falcon-Chassis
  if (!emissiveOnly) {
    const bodyPts: Array<[number, number]> = [
      [18.5, -6.5],
      [7, -15.5],
      [-8, -11.5],
      [-15, 1],
      [-17, 16],
      [-4, 13],
      [6, 17],
      [12.5, 2.5],
    ];
    drawTitaniumPoly(ctx, bodyPts, -16, 17, [2, 1, 0], 1.55, flash);

    if (!flash) {
      ctx.beginPath();
      ctx.moveTo(18.5, -6.5);
      ctx.lineTo(12.5, 2.5);
      ctx.lineTo(6, 17);
      ctx.lineTo(-4, 13);
      ctx.lineTo(-17, 16);
      ctx.lineTo(-6, 1);
      ctx.closePath();
      ctx.fillStyle = 'rgba(9, 12, 22, 0.36)';
      ctx.fill();
    }
  }

  // Progressive Damage Cracks at <= 2 HP & <= 1 HP
  if (d.hp <= 2) {
    ctx.strokeStyle = isCyan ? PAL.cyan : PAL.magentaHot;
    ctx.lineWidth = emissiveOnly ? 2.0 : 1.1;
    ctx.beginPath();
    ctx.moveTo(2, -13);
    ctx.lineTo(-3, -7);
    ctx.lineTo(2, -2);
    if (d.hp <= 1) {
      ctx.moveTo(-10, 3);
      ctx.lineTo(-4, 7);
      ctx.lineTo(-9, 13);
    }
    ctx.stroke();
  }

  // Element 2: Narrow Raptor Beak Visor (#090c14, ZERO round eye!)
  if (!emissiveOnly) {
    ctx.beginPath();
    ctx.moveTo(15.5, -6.2);
    ctx.lineTo(5.5, -11.2);
    ctx.lineTo(-1.5, -6.8);
    ctx.lineTo(10.5, -2.5);
    ctx.closePath();
    ctx.fillStyle = PAL.glass;
    ctx.fill();
  }

  const aimShift = clamp(d.lookY, -1, 1) * 1.8;
  const pulse = 0.84 + Math.sin(time * (isCyan ? 24 : 9)) * 0.16;
  ctx.save();
  ctx.strokeStyle = energyCol;
  ctx.lineWidth = (2.0 + d.charge * 0.9) * pulse * (emissiveOnly ? 1.6 : 1);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(2.5, -7.2 + aimShift * 0.4);
  ctx.lineTo(12.2, -5.8 + aimShift);
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(6.2, -6.7 + aimShift * 0.6);
  ctx.lineTo(10.8, -6.0 + aimShift * 0.9);
  ctx.stroke();
  ctx.restore();

  ctx.restore(); // end chassis transform

  // 4. Flying Boomerang-Glaives
  for (const bm of d.boomerangs) {
    if (bm.state === 'DELAY') continue;
    const isFrozen = bm.state === 'FROZEN';
    const isDeflected = bm.state === 'DEFLECTED';
    const hintKey = isFrozen ? '[SHIFT / X-V]' : bm.isCyan && !isDeflected ? '[SHIFT]' : null;
    drawBoomerangBlade(ctx, bm.x, bm.y, {
      angle: bm.spin,
      scale: bm.scale,
      isCyan: bm.isCyan || isFrozen || isDeflected,
      isFrozen,
      isDeflected,
      freezeFrac: bm.freezeMax > 0 ? bm.freezeTimer / bm.freezeMax : 1,
      time,
      trailPts: bm.trail,
      hintKey,
      emissiveOnly,
    });
  }

  if (!emissiveOnly && d.maxHp > 1 && d.hp < d.maxHp) {
    drawCompactHpPips(ctx, d.x, d.y - d.gDir * 28, d.hp, d.maxHp, isCyan ? PAL.cyan : PAL.magenta);
  }
}

/* ============================================================================
   3. UNIT D-30 · DREDGE (REQUIN SUB-SURFACE)
   ============================================================================ */

export interface DredgeMineState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  state: 'HOSTILE' | 'FROZEN' | 'MAGNETIZED';
  timer: number;
  maxTimer: number;
  freezeTimer: number;
  freezeMax: number;
  life: number;
  trail: Array<{ x: number; y: number }>;
}

export interface DredgeSplashState {
  x: number;
  y: number;
  vx: number;
  gDir: 1 | -1;
  life: number;
  maxLife: number;
  pts: Array<{ x: number; y: number }>;
}

export interface DredgeCrossBlastState {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  isCyan: boolean;
}

export interface DredgeRenderData {
  x: number;
  y: number;
  angle: number;
  flipY: 1 | -1;
  surface: 1 | -1;
  surfaceY: number;
  state: string;
  tailWag: number;
  finFlare: number;
  telegraphX: number;
  telegraphProgress: number;
  freezeTimer: number;
  freezeMax: number;
  critFlash: number;
  hitFlash: number;
  hp: number;
  maxHp: number;
  trailPts: Array<{ x: number; y: number }>;
  mines: DredgeMineState[];
  splashWaves: DredgeSplashState[];
  crossBlasts: DredgeCrossBlastState[];
}

function drawSurfaceRupture(
  ctx: CanvasRenderingContext2D,
  cx: number,
  surfaceY: number,
  isCeiling: boolean,
  progress: number,
  time: number,
  emissiveOnly: boolean
): void {
  const dirIn = isCeiling ? 1 : -1;
  const w = lerp(22, 74, clamp(progress, 0, 1));
  const pulse = 0.82 + Math.sin(time * 28) * 0.18;

  ctx.save();
  // Predictive vertical breach cone
  const beamH = 40 + progress * 150;
  const bg = ctx.createLinearGradient(cx, surfaceY, cx, surfaceY + dirIn * beamH);
  bg.addColorStop(0, `rgba(255, 60, 172, ${(0.24 + progress * 0.42) * pulse})`);
  bg.addColorStop(1, 'rgba(255, 60, 172, 0)');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.42, surfaceY);
  ctx.lineTo(cx + w * 0.42, surfaceY);
  ctx.lineTo(cx + w * 0.18, surfaceY + dirIn * beamH);
  ctx.lineTo(cx - w * 0.18, surfaceY + dirIn * beamH);
  ctx.closePath();
  ctx.fill();

  // Glowing incision seam right on the tile surface edge
  ctx.strokeStyle = PAL.magentaHot;
  ctx.lineWidth = (2.4 + progress * 2.4) * (emissiveOnly ? 1.55 : 1);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.5, surfaceY);
  ctx.lineTo(cx + w * 0.5, surfaceY);
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.28, surfaceY);
  ctx.lineTo(cx + w * 0.28, surfaceY);
  ctx.stroke();
  ctx.restore();
}

export function drawDredgeD30(
  ctx: CanvasRenderingContext2D,
  d: DredgeRenderData,
  time: number,
  emissiveOnly: boolean
): void {
  const isSwim = d.state === 'swim';
  const isTelegraph = d.state === 'telegraph';
  const isBreach = d.state === 'breach';
  const isFrozen = d.state === 'frozen_air';
  const isSlammed = d.state === 'magnet_slam';
  const bellyExposed = isBreach || isFrozen || isSlammed;
  const isCyan = bellyExposed || d.critFlash > 0.15;
  const flash = d.hitFlash > 0.14;
  const dorsalCol = isFrozen || isSlammed || d.critFlash > 0.15 ? PAL.cyan : PAL.magentaHot;
  const bellyCol = isCyan ? PAL.cyan : PAL.magenta;

  // 1. Cross Blasts from Depth Mines
  for (const cb of d.crossBlasts) {
    const a = clamp(cb.life / cb.maxLife, 0, 1);
    const arm = 76 * (1 - a * 0.25);
    const col = cb.isCyan ? PAL.cyan : PAL.magentaHot;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = col;
    ctx.lineWidth = (emissiveOnly ? 11 : 7) * a + 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cb.x - arm, cb.y);
    ctx.lineTo(cb.x + arm, cb.y);
    ctx.moveTo(cb.x, cb.y - arm);
    ctx.lineTo(cb.x, cb.y + arm);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2 * a + 0.6;
    ctx.stroke();
    ctx.restore();
  }

  // 2. Surface Splash Waves
  for (const sw of d.splashWaves) {
    if (sw.pts.length >= 2) {
      drawBezierRibbon(
        ctx,
        sw.pts,
        emissiveOnly ? 16 : 12,
        'rgba(255, 60, 172, 0.92)',
        'rgba(224, 64, 251, 0)',
        '#ffffff'
      );
    }
    const a = clamp(sw.life / sw.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(sw.x, sw.y);
    ctx.scale(sw.vx >= 0 ? 1 : -1, sw.gDir);
    ctx.fillStyle = PAL.magentaHot;
    ctx.beginPath();
    ctx.moveTo(10, 8);
    ctx.quadraticCurveTo(10, -8, -4, -12);
    ctx.quadraticCurveTo(-8, 0, -18, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 3. Floating Octahedral Depth Mines
  for (const mine of d.mines) {
    const mFrozen = mine.state === 'FROZEN';
    const mMag = mine.state === 'MAGNETIZED';
    const mCyan = mFrozen || mMag;

    ctx.save();
    if (mMag && mine.trail.length >= 2) {
      drawBezierRibbon(ctx, mine.trail, 15, 'rgba(56, 249, 215, 1)', 'rgba(56, 249, 215, 0)', '#ffffff');
    }
    ctx.translate(mine.x, mine.y);
    const pulse = 0.85 + Math.sin(time * (mine.timer < 0.75 ? 24 : 10)) * 0.15;

    const haloR = (mCyan ? 25 : 21) * pulse;
    const rad = ctx.createRadialGradient(0, 0, 2, 0, 0, haloR);
    rad.addColorStop(0, mCyan ? 'rgba(56, 249, 215, 0.45)' : 'rgba(255, 60, 172, 0.36)');
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    ctx.fill();

    const frac = mFrozen
      ? clamp(mine.freezeTimer / Math.max(0.01, mine.freezeMax), 0, 1)
      : clamp(mine.timer / Math.max(0.01, mine.maxTimer), 0, 1);
    ctx.strokeStyle = mCyan ? PAL.cyan : PAL.magentaHot;
    ctx.lineWidth = emissiveOnly ? 2.6 : 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 14, -Math.PI * 0.5, -Math.PI * 0.5 + frac * Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.rotate(mine.rot);
    if (!emissiveOnly) {
      drawTitaniumPoly(
        ctx,
        [
          [0, -10.5],
          [10.5, 0],
          [0, 10.5],
          [-10.5, 0],
        ],
        -10.5,
        10.5,
        [3, 0, 1],
        1.3
      );
    }
    ctx.fillStyle = mCyan ? '#ffffff' : PAL.magentaHot;
    ctx.beginPath();
    ctx.moveTo(0, -4.2);
    ctx.lineTo(4.2, 0);
    ctx.lineTo(0, 4.2);
    ctx.lineTo(-4.2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (!emissiveOnly && mFrozen) {
      ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = PAL.cyan;
      ctx.textAlign = 'center';
      ctx.fillText('[X/V]', 0, -21);
    }
    ctx.restore();
  }

  // 4. D-30 Shark Hull (clipped cleanly against host solid surface when submerged in swim/telegraph!)
  ctx.save();
  if (isSwim || isTelegraph) {
    ctx.beginPath();
    if (d.surface > 0) {
      // Floor swimmer: only draw above floor surfaceY + 2
      ctx.rect(d.x - 160, d.surfaceY - 120, 320, 122);
    } else {
      // Ceiling swimmer: only draw below ceiling surfaceY - 2
      ctx.rect(d.x - 160, d.surfaceY - 2, 320, 122);
    }
    ctx.clip();
  }

  // Continuous Bézier wake ribbon
  if (d.trailPts.length >= 2 && !isFrozen) {
    drawBezierRibbon(
      ctx,
      d.trailPts,
      isSlammed ? 22 : bellyExposed ? 16 : 11,
      isSlammed
        ? 'rgba(56, 249, 215, 0.98)'
        : bellyExposed
          ? 'rgba(255, 60, 172, 0.82)'
          : 'rgba(224, 64, 251, 0.65)',
      'rgba(224, 64, 251, 0)',
      isSlammed ? '#ffffff' : 'rgba(255, 232, 255, 0.85)'
    );
  }

  ctx.save();
  ctx.translate(d.x, d.y);

  // Cryo Stasis Halo & Countdown Ring when frozen in mid-air
  if (isFrozen) {
    const pulse = 0.88 + Math.sin(time * 18) * 0.12;
    const haloR = 42 * pulse;
    const rad = ctx.createRadialGradient(0, 0, 4, 0, 0, haloR);
    rad.addColorStop(0, 'rgba(181, 255, 243, 0.52)');
    rad.addColorStop(0.55, 'rgba(56, 249, 215, 0.18)');
    rad.addColorStop(1, 'rgba(56, 249, 215, 0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    ctx.fill();

    const frac = d.freezeMax > 0 ? clamp(d.freezeTimer / d.freezeMax, 0, 1) : 1;
    ctx.strokeStyle = PAL.cyan;
    ctx.lineWidth = emissiveOnly ? 3.2 : 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 32, -Math.PI * 0.5, -Math.PI * 0.5 + frac * Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  ctx.rotate(d.angle);
  ctx.scale(1, d.flipY);

  // Element 1B: Floating Split Crescent Caudal Tail Fin
  if (!emissiveOnly) {
    ctx.save();
    ctx.translate(-27 - d.finFlare * 0.45, d.tailWag * 0.65);
    ctx.rotate(d.tailWag * 0.045);

    ctx.beginPath();
    ctx.moveTo(4, -2);
    ctx.bezierCurveTo(-4, -9, -11, -18, -16, -21 - d.finFlare * 0.4);
    ctx.bezierCurveTo(-13, -10, -10, -4, -5, 1);
    ctx.closePath();
    const cg1 = ctx.createLinearGradient(-16, -21, 4, 1);
    cg1.addColorStop(0, flash ? '#ffffff' : PAL.armorLight);
    cg1.addColorStop(1, flash ? '#ffffff' : PAL.armorDark);
    ctx.fillStyle = cg1;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(4, -2);
    ctx.bezierCurveTo(-4, -9, -11, -18, -16, -21 - d.finFlare * 0.4);
    ctx.strokeStyle = PAL.rim;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(2, 2);
    ctx.bezierCurveTo(-4, 6, -9, 11, -11, 14 + d.finFlare * 0.3);
    ctx.bezierCurveTo(-6, 9, -2, 6, 4, 3);
    ctx.closePath();
    ctx.fillStyle = flash ? '#ffffff' : PAL.armorDark;
    ctx.fill();
    ctx.restore();
  }

  // Element 1A: Hydrodynamic Shark-Hull + Razor Dorsal Scythe Fin (100% Bézier)
  if (!emissiveOnly) {
    ctx.beginPath();
    ctx.moveTo(31, 1.5);
    ctx.bezierCurveTo(21, -7, 10, -9, 2, -10);
    ctx.bezierCurveTo(-3, -18, -8, -24, -14, -26.5);
    ctx.bezierCurveTo(-10, -17, -9, -12, -13, -8.5);
    ctx.bezierCurveTo(-19, -7, -24, -4.5, -26, 0);
    ctx.bezierCurveTo(-20, 6.5, -9, 10, 4, 10.5);
    ctx.bezierCurveTo(16, 10.5, 25, 6.5, 31, 1.5);
    ctx.closePath();

    if (flash) {
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    } else {
      const hullGrad = ctx.createLinearGradient(0, -26, 0, 11);
      hullGrad.addColorStop(0, PAL.armorLight);
      hullGrad.addColorStop(0.55, PAL.armorMid);
      hullGrad.addColorStop(1, PAL.armorDark);
      ctx.fillStyle = hullGrad;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(31, 1.5);
      ctx.bezierCurveTo(14, 2, -8, 1.5, -26, 0);
      ctx.bezierCurveTo(-20, 6.5, -9, 10, 4, 10.5);
      ctx.bezierCurveTo(16, 10.5, 25, 6.5, 31, 1.5);
      ctx.closePath();
      ctx.fillStyle = 'rgba(9, 12, 22, 0.36)';
      ctx.fill();

      // Continuous cool dorsal rim-light from nose to dorsal fin tip (#95addb)
      ctx.beginPath();
      ctx.moveTo(31, 1.5);
      ctx.bezierCurveTo(21, -7, 10, -9, 2, -10);
      ctx.bezierCurveTo(-3, -18, -8, -24, -14, -26.5);
      ctx.strokeStyle = isFrozen ? PAL.cyanBright : PAL.rim;
      ctx.lineWidth = 1.55;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }

  // Glowing dorsal trailing edge (slices through surface in swim mode!)
  ctx.save();
  ctx.strokeStyle = dorsalCol;
  ctx.lineWidth = emissiveOnly ? 2.6 : 1.5;
  ctx.beginPath();
  ctx.moveTo(-13.5, -25.8);
  ctx.bezierCurveTo(-10, -17, -9.5, -12, -12.5, -9);
  ctx.stroke();
  ctx.restore();

  // Progressive Damage Cracks at <= 2 HP & <= 1 HP
  if (d.hp <= 2) {
    ctx.strokeStyle = isCyan ? PAL.cyan : PAL.magentaHot;
    ctx.lineWidth = emissiveOnly ? 2.0 : 1.05;
    ctx.beginPath();
    ctx.moveTo(-4, -14);
    ctx.lineTo(-1, -8);
    ctx.lineTo(-6, -4);
    if (d.hp <= 1) {
      ctx.moveTo(10, -6);
      ctx.lineTo(6, -1);
      ctx.lineTo(11, 4);
    }
    ctx.stroke();
  }

  // Element 2A: Vulnerable Cyan Ventral Keel (blazes Mint-Cyan during breach/frozen/slam!)
  ctx.save();
  if (isCyan) {
    const pulse = 0.85 + Math.sin(time * 20) * 0.15;
    ctx.strokeStyle = PAL.cyan;
    ctx.lineWidth = (emissiveOnly ? 4.6 : 3.2) * pulse;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-13, 8.2);
    ctx.quadraticCurveTo(4, 11.4, 21, 6.2);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-7, 8.8);
    ctx.quadraticCurveTo(4, 10.6, 15, 7.4);
    ctx.stroke();
  } else if (!emissiveOnly) {
    ctx.strokeStyle = 'rgba(149, 173, 219, 0.25)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-12, 8.2);
    ctx.quadraticCurveTo(4, 10.8, 19, 6.5);
    ctx.stroke();
  }
  ctx.restore();

  // Element 2B: Gill-Slit Visor (#090c14, ZERO round eye!)
  if (!emissiveOnly) {
    ctx.beginPath();
    ctx.moveTo(25.5, 0.8);
    ctx.lineTo(12, -5.2);
    ctx.lineTo(6, -1.8);
    ctx.lineTo(18.5, 2.2);
    ctx.closePath();
    ctx.fillStyle = PAL.glass;
    ctx.fill();
  }

  const visPulse = 0.84 + Math.sin(time * (isCyan ? 22 : 9)) * 0.16;
  ctx.save();
  ctx.strokeStyle = bellyCol;
  ctx.lineWidth = 1.9 * visPulse * (emissiveOnly ? 1.55 : 1);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(9.5, -2.0);
  ctx.lineTo(22.2, 0.4);
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(14.5, -1.1);
  ctx.lineTo(20.5, 0.1);
  ctx.stroke();
  ctx.restore();

  ctx.restore(); // end angle + flipY

  // Diegetic counter key hints (accurate game bindings: [E] Freeze, [X/V] Magnet, [SHIFT] Dash!)
  if (!emissiveOnly) {
    const hintKey = isFrozen ? '[X/V] / [SHIFT]' : isBreach ? '[SHIFT] / [E]' : null;
    if (hintKey) {
      ctx.save();
      ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = PAL.cyan;
      ctx.textAlign = 'center';
      ctx.fillText(hintKey, 0, -34);
      ctx.restore();
    }
  }

  ctx.restore(); // end translate
  ctx.restore(); // end sub-surface clip

  // 5. Glowing Surface Rupture Seam during swim or telegraph!
  if (isTelegraph) {
    drawSurfaceRupture(ctx, d.telegraphX, d.surfaceY, d.surface < 0, d.telegraphProgress, time, emissiveOnly);
  } else if (isSwim) {
    drawSurfaceRupture(ctx, d.x, d.surfaceY, d.surface < 0, 0.34, time, emissiveOnly);
  }

  if (!emissiveOnly && d.maxHp > 1 && d.hp < d.maxHp) {
    drawCompactHpPips(ctx, d.x, d.y - 38, d.hp, d.maxHp, isCyan ? PAL.cyan : PAL.magenta);
  }
}

function drawCompactHpPips(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  hp: number,
  maxHp: number,
  activeCol: string
): void {
  const pipW = 7;
  const gap = 3;
  const totalW = maxHp * pipW + (maxHp - 1) * gap;
  const startX = cx - totalW * 0.5;
  ctx.save();
  for (let i = 0; i < maxHp; i++) {
    ctx.fillStyle = i < hp ? activeCol : 'rgba(149, 173, 219, 0.2)';
    ctx.fillRect(startX + i * (pipW + gap), y, pipW, 3.2);
  }
  ctx.restore();
}

/* ============================================================================
   4. UNIT R-08 · THE SHOOTER (ARTILLEUR TRI-RAIL)
   Strictly 3 sculptural elements — zero clunky outlines, full dual-pass bloom:
     1. Floating Sloped Monolithic Cowl (2 detached anodized shells + gyro-core)
     2. Recessed Smoked-Glass Visor & Expressive Magenta Iris (gaze, blink, slit)
     3. Signature 3 Floating Parallel Magnetic Rails (center longer, independent
        damped recoil, magenta charge channels -> 0.85s mint-cyan cooling vents)
   ============================================================================ */

export interface ShooterBoltState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ang: number;
  life: number;
  trail: Array<{ x: number; y: number }>;
}

export interface ShooterRingState {
  x: number;
  y: number;
  ang: number;
  r: number;
  maxR: number;
  alpha: number;
}

export interface ShooterMistState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  grow: number;
  life: number;
  maxLife: number;
}

export interface ShooterRenderData {
  x: number;
  floorY: number;
  facing: 1 | -1;
  alive: boolean;
  state: string;
  hoverY: number;
  bodyPitch: number;
  aimPitch: number;
  shellSplit: number;
  railRecoil: [number, number, number];
  railSpread: number;
  railEnergy: number;
  railFlash: [number, number, number];
  coolingTimer: number;
  coolingMix: number;
  gazeX: number;
  gazeY: number;
  slitNarrow: number;
  eyeFlare: number;
  blinkTimer: number;
  hitFlash: number;
  chromaticTimer: number;
  cushionMagenta: number;
  laserStart: { x: number; y: number } | null;
  laserEnd: { x: number; y: number } | null;
  hp: number;
  maxHp: number;
  bolts: ShooterBoltState[];
  muzzleRings: ShooterRingState[];
  coolMist: ShooterMistState[];
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, rad);
  } else {
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }
}

export function getShooterPivot(x: number, floorY: number, hoverY: number): { x: number; y: number } {
  return { x, y: floorY - hoverY - 22 };
}

export function getShooterRailMuzzle(
  x: number,
  floorY: number,
  hoverY: number,
  facing: 1 | -1,
  aimPitch: number,
  bodyPitch: number,
  railSpread: number,
  railRecoil: [number, number, number],
  railIdx: 0 | 1 | 2
): { x: number; y: number; ang: number } {
  const piv = getShooterPivot(x, floorY, hoverY);
  const ang = (aimPitch + bodyPitch * 0.35) * facing;
  const spreadPx = railSpread * 3.5;
  const localY = (railIdx - 1) * (5.2 + spreadPx) - 1.2;
  const railLen = railIdx === 1 ? 37.5 : 32.0; // Center rail slightly longer!
  const localX = (railLen - railRecoil[railIdx]) * facing;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return {
    x: piv.x + localX * c - localY * s,
    y: piv.y + localX * s + localY * c,
    ang: facing > 0 ? ang : Math.PI + ang,
  };
}

function drawShooterChromaticGhost(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: 1 | -1,
  color: string,
  alpha: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-22, 6);
  ctx.lineTo(-16, -15);
  ctx.lineTo(12, -14);
  ctx.lineTo(22, 2);
  ctx.lineTo(16, 13);
  ctx.lineTo(-17, 13);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawShooterR08(
  ctx: CanvasRenderingContext2D,
  d: ShooterRenderData,
  time: number,
  emissiveOnly: boolean
): void {
  const dir = d.facing;
  const piv = getShooterPivot(d.x, d.floorY, d.hoverY);
  const flash = d.hitFlash > 0.45;
  const rimCol = 'rgba(155, 220, 255, 0.58)';

  // 1. Magnetic Hover Cushion anchored cleanly to floorY
  {
    const x = d.x;
    const fy = d.floorY;
    const pulse = 0.85 + 0.15 * Math.sin(time * 4.5);
    const mag = clamp(d.cushionMagenta + d.railEnergy * 0.45, 0, 1);
    const r = Math.round(lerp(56, 232, mag));
    const g = Math.round(lerp(220, 74, mag));
    const b = Math.round(lerp(245, 248, mag));
    const rgb = `${r}, ${g}, ${b}`;

    ctx.save();
    if (!emissiveOnly) {
      const ao = ctx.createRadialGradient(x, fy, 4, x, fy, 32);
      ao.addColorStop(0, 'rgba(2, 4, 10, 0.78)');
      ao.addColorStop(0.65, 'rgba(2, 4, 10, 0.26)');
      ao.addColorStop(1, 'rgba(2, 4, 10, 0)');
      ctx.fillStyle = ao;
      ctx.beginPath();
      ctx.ellipse(x, fy + 0.5, 32, 4.8, 0, 0, Math.PI * 2);
      ctx.fill();

      const pool = ctx.createRadialGradient(x, fy, 2, x, fy, 36);
      pool.addColorStop(0, `rgba(${rgb}, ${(0.34 * pulse).toFixed(3)})`);
      pool.addColorStop(0.55, `rgba(${rgb}, ${(0.12 * pulse).toFixed(3)})`);
      pool.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.ellipse(x, fy + 0.6, 36, 5.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const cy = fy - 2.8;
    const rx = 19.5 + mag * 3.0;
    const ry = 2.8;
    const cg = ctx.createRadialGradient(x, cy, 1, x, cy, rx * 1.15);
    cg.addColorStop(0, `rgba(248, 245, 255, ${(0.9 * pulse).toFixed(3)})`);
    cg.addColorStop(0.36, `rgba(${rgb}, ${(0.74 * pulse).toFixed(3)})`);
    cg.addColorStop(0.75, `rgba(${rgb}, ${(0.24 * pulse).toFixed(3)})`);
    cg.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(x, cy, rx * 1.15, ry * 1.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8ffff';
    ctx.globalAlpha = 0.86 * pulse;
    ctx.beginPath();
    ctx.ellipse(x, cy, rx * 0.48, ry * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Razor-Thin Dashed Targeting Laser during VISÉE & active SALVE (before cooling)
  const showLaser =
    d.alive &&
    (d.state === 'lock' || (d.state === 'burst' && d.coolingTimer <= 0)) &&
    d.laserStart !== null &&
    d.laserEnd !== null;
  if (showLaser && d.laserStart && d.laserEnd) {
    const ray = { x1: d.laserStart.x, y1: d.laserStart.y, x2: d.laserEnd.x, y2: d.laserEnd.y };
    const alpha = d.state === 'burst' ? 0.74 : 0.52 + 0.16 * Math.sin(time * 14);
    ctx.save();
    const lg = ctx.createLinearGradient(ray.x1, ray.y1, ray.x2, ray.y2);
    lg.addColorStop(0, `rgba(240, 171, 252, ${alpha.toFixed(3)})`);
    lg.addColorStop(0.82, `rgba(217, 70, 239, ${(alpha * 0.75).toFixed(3)})`);
    lg.addColorStop(1, `rgba(255, 240, 252, ${(alpha * 0.95).toFixed(3)})`);
    ctx.strokeStyle = lg;
    ctx.lineWidth = emissiveOnly ? 2.2 : 1.05;
    ctx.setLineDash([5, 5]);
    ctx.lineDashOffset = -time * 52;
    ctx.beginPath();
    ctx.moveTo(ray.x1, ray.y1);
    ctx.lineTo(ray.x2, ray.y2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#f0abfc';
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(ray.x2, ray.y2, emissiveOnly ? 2.9 : 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ray.x2, ray.y2, 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Soft Mint-Cyan Thermal Cooling Mist Wisps rising during Cooling Window
  if (!emissiveOnly && d.coolMist.length > 0) {
    ctx.save();
    for (const m of d.coolMist) {
      const a = clamp(m.life / m.maxLife, 0, 1);
      ctx.fillStyle = `rgba(94, 246, 224, ${(a * 0.28).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. Sleek Chromatic Cyan/Magenta Ghost Split on IMPACT (160ms)
  if (d.chromaticTimer > 0.005) {
    const p = d.chromaticTimer / 0.16;
    const off = (3.0 + p * 7.5) * Math.sin(p * Math.PI * 2.4);
    drawShooterChromaticGhost(ctx, piv.x - off, piv.y, dir, '#38f6d2', 0.42 * p);
    drawShooterChromaticGhost(ctx, piv.x + off, piv.y, dir, '#ff2a85', 0.42 * p);
  }

  // === BODY TRANSFORM (origin at pivot center of hovering cowl) ===
  ctx.save();
  ctx.translate(piv.x, piv.y);
  ctx.rotate((d.aimPitch * 0.28 + d.bodyPitch) * dir);
  ctx.scale(dir, 1); // Local +X = Forward toward rails

  // ELEMENT 3: SIGNATURE 3 FLOATING PARALLEL MAGNETIC RAILS (Cantilevered Forward)
  ctx.save();
  ctx.rotate(d.aimPitch * 0.72);
  {
    const spreadPx = d.railSpread * 3.5;
    const energy = d.railEnergy;
    const cool = d.coolingMix;
    const harmonic = Math.sin(time * 2.8) * 0.45;

    // 3A. Focused Plasma Energy Channels (magenta charging -> mint-cyan cooling!)
    if (energy > 0.04 || cool > 0.04) {
      const isCool = cool > energy;
      const strength = Math.max(energy, cool);
      const colRgb = isCool ? '56, 246, 210' : '217, 70, 239';
      const colHi = isCool ? '#a8fff0' : '#f5d0fe';
      const pulse = 0.84 + 0.16 * Math.sin(time * (isCool ? 7 : 18));

      ctx.save();
      ctx.globalAlpha = clamp(strength * pulse, 0, 1);
      for (const chIdx of [0, 1]) {
        const cy = (chIdx === 0 ? -0.5 : 0.5) * (5.2 + spreadPx) - 1.2;
        const chLen = 20.5;
        const chH = (emissiveOnly ? 2.6 : 1.45) + spreadPx * 0.16;
        const cg = ctx.createLinearGradient(12, cy, 12 + chLen, cy);
        cg.addColorStop(0.0, `rgba(${colRgb}, 0.25)`);
        cg.addColorStop(0.5, `rgba(${colRgb}, 0.94)`);
        cg.addColorStop(1.0, `rgba(${colRgb}, 0.05)`);
        ctx.fillStyle = cg;
        traceRoundedRect(ctx, 11.5, cy - chH * 0.5, chLen, chH, chH * 0.5);
        ctx.fill();

        ctx.fillStyle = colHi;
        ctx.fillRect(13.5, cy - 0.35, chLen - 4.5, 0.7);
      }
      ctx.restore();
    }

    // 3B. Three Sleek Beveled Floating Parallel Dark-Titanium Rail Blades
    const railSpecs: Array<{ idx: 0 | 1 | 2; startX: number; len: number; thick: number; phase: number }> = [
      { idx: 0, startX: 11.5, len: 20.5, thick: 2.8, phase: 0.0 },
      { idx: 1, startX: 11.0, len: 26.5, thick: 3.3, phase: 1.1 },
      { idx: 2, startX: 11.5, len: 20.5, thick: 2.8, phase: 2.2 },
    ];

    for (const r of railSpecs) {
      const rec = d.railRecoil[r.idx];
      const rFlash = d.railFlash[r.idx];
      const breath = Math.sin(time * 2.8 + r.phase) * 0.42;
      const rx = r.startX - rec + breath;
      const ry =
        (r.idx - 1) * (5.2 + spreadPx) -
        1.2 +
        (r.idx === 1 ? 0 : r.idx === 0 ? -harmonic * 0.3 : harmonic * 0.3);
      const halfT = r.thick * 0.5;

      ctx.save();
      ctx.translate(rx, ry);

      if (!emissiveOnly) {
        ctx.beginPath();
        ctx.moveTo(0, -halfT * 0.72);
        ctx.lineTo(r.len - 3.6, -halfT);
        ctx.lineTo(r.len, 0);
        ctx.lineTo(r.len - 3.6, halfT);
        ctx.lineTo(0, halfT * 0.72);
        ctx.closePath();

        if (flash) {
          ctx.fillStyle = '#ffffff';
          ctx.fill();
        } else {
          const rg = ctx.createLinearGradient(0, -halfT, 0, halfT);
          rg.addColorStop(0.0, '#313d5e');
          rg.addColorStop(0.45, '#1d243b');
          rg.addColorStop(1.0, '#0c101b');
          ctx.fillStyle = rg;
          ctx.fill();

          ctx.strokeStyle = rimCol;
          ctx.globalAlpha = 0.78;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(0.8, -halfT * 0.72);
          ctx.lineTo(r.len - 3.6, -halfT + 0.15);
          ctx.lineTo(r.len - 0.4, -0.1);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }

      // Recessed micro-accelerator / cooling accent slit along each rail
      const accentAlpha = clamp(0.28 + energy * 0.55 + cool * 0.72 + rFlash * 0.8, 0, 1);
      const accentCol = rFlash > 0.25 ? '#ffffff' : cool > 0.25 ? '#38f6d2' : '#e879f9';
      ctx.save();
      ctx.globalAlpha = accentAlpha;
      ctx.fillStyle = accentCol;
      traceRoundedRect(ctx, r.len * 0.36, -0.5, r.len * 0.4, 1.0, 0.5);
      ctx.fill();
      ctx.restore();

      // Sharp muzzle flash bloom right at fired rail's tip
      if (rFlash > 0.05) {
        ctx.save();
        ctx.globalAlpha = rFlash;
        const fr = 9.5 * rFlash;
        const fg = ctx.createRadialGradient(r.len, 0, 0.5, r.len, 0, fr);
        fg.addColorStop(0, '#ffffff');
        fg.addColorStop(0.35, '#f0abfc');
        fg.addColorStop(1, 'rgba(217, 70, 239, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.ellipse(r.len + 2 * rFlash, 0, fr * 1.35, fr * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    }
  }
  ctx.restore();

  // ELEMENT 1: FLOATING SLOPED MONOLITHIC COWL (2 DETACHED ANODIZED SHELLS + GYRO-CORE)
  {
    const split = d.shellSplit;

    // 1A. Recessed Dark Gyro-Core
    if (!emissiveOnly) {
      const coreG = ctx.createLinearGradient(-14, -8, 12, 10);
      coreG.addColorStop(0, flash ? '#ffffff' : '#0a0d17');
      coreG.addColorStop(0.5, flash ? '#e8ffff' : '#131828');
      coreG.addColorStop(1, flash ? '#ffffff' : '#070a12');
      ctx.fillStyle = coreG;
      traceRoundedRect(ctx, -14.5, -7.5, 27.5, 16.5, 4.5);
      ctx.fill();
    }
    // Glowing horizontal core slit inside seam
    const seamGlow = clamp(0.24 + d.railEnergy * 0.55 + d.coolingMix * 0.65 + split * 0.14, 0, 1);
    ctx.save();
    ctx.globalAlpha = seamGlow;
    ctx.fillStyle = d.coolingMix > 0.25 ? '#38f6d2' : '#d946ef';
    traceRoundedRect(ctx, -14.0, 2.2, 25.0, 1.4, 0.7);
    ctx.fill();
    ctx.restore();

    // 1B. Lower Counterweight Keel Shell
    if (!emissiveOnly) {
      ctx.save();
      ctx.translate(0, split * 0.45);
      ctx.beginPath();
      ctx.moveTo(-18.8, 4.6);
      ctx.lineTo(14.5, 4.8);
      ctx.lineTo(11.4, 12.6);
      ctx.quadraticCurveTo(9.2, 14.4, 4.5, 14.4);
      ctx.lineTo(-13.8, 14.2);
      ctx.quadraticCurveTo(-18.2, 14.0, -19.5, 9.6);
      ctx.closePath();

      if (flash) {
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      } else {
        const kg = ctx.createLinearGradient(-19, 4.5, 15, 14.5);
        kg.addColorStop(0.0, '#232c44');
        kg.addColorStop(0.45, '#161b2c');
        kg.addColorStop(1.0, '#0d1019');
        ctx.fillStyle = kg;
        ctx.fill();

        ctx.save();
        ctx.clip();
        const ao = ctx.createLinearGradient(0, 4.5, 0, 8.2);
        ao.addColorStop(0, 'rgba(3, 5, 11, 0.78)');
        ao.addColorStop(1, 'rgba(3, 5, 11, 0)');
        ctx.fillStyle = ao;
        ctx.fillRect(-20, 4.5, 36, 4.0);

        const ubRgb = d.cushionMagenta > 0.25 ? '217, 70, 239' : '56, 246, 210';
        const ub = ctx.createLinearGradient(0, 14.5, 0, 9.5);
        ub.addColorStop(0, `rgba(${ubRgb}, 0.26)`);
        ub.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = ub;
        ctx.fillRect(-20, 9.5, 36, 5.2);
        ctx.restore();

        ctx.strokeStyle = 'rgba(155, 220, 255, 0.16)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(-17.5, 4.9);
        ctx.lineTo(13.6, 5.0);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 1C. Upper Aerodynamic Wedge Cowl Hood
    if (!emissiveOnly) {
      ctx.save();
      ctx.translate(0, -split * 0.85);
      ctx.beginPath();
      ctx.moveTo(-21.2, 2.2);
      ctx.lineTo(-17.8, -10.8);
      ctx.quadraticCurveTo(-16.2, -16.2, -9.5, -16.8);
      ctx.lineTo(5.8, -16.0);
      ctx.quadraticCurveTo(12.2, -15.4, 15.8, -9.2);
      ctx.lineTo(18.6, -1.2);
      ctx.quadraticCurveTo(19.0, 2.4, 15.2, 2.4);
      ctx.closePath();

      if (flash) {
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      } else {
        const cg = ctx.createLinearGradient(-18, -17, 16, 3);
        cg.addColorStop(0.0, '#2a344f');
        cg.addColorStop(0.32, '#1f273d');
        cg.addColorStop(0.74, '#151a28');
        cg.addColorStop(1.0, '#0d1019');
        ctx.fillStyle = cg;
        ctx.fill();

        ctx.save();
        ctx.clip();

        const topPlane = ctx.createLinearGradient(0, -17, 0, -10);
        topPlane.addColorStop(0, 'rgba(182, 224, 255, 0.10)');
        topPlane.addColorStop(1, 'rgba(182, 224, 255, 0)');
        ctx.fillStyle = topPlane;
        ctx.fillRect(-22, -17, 42, 7.5);

        const frontRgb = d.coolingMix > 0.25 ? '56, 246, 210' : '217, 70, 239';
        const fSpill = ctx.createLinearGradient(19, -4, 7, -4);
        fSpill.addColorStop(0, `rgba(${frontRgb}, ${(0.18 + d.railEnergy * 0.24 + d.coolingMix * 0.24).toFixed(3)})`);
        fSpill.addColorStop(1, `rgba(${frontRgb}, 0)`);
        ctx.fillStyle = fSpill;
        ctx.fillRect(7, -16, 13, 19);

        // Single razor-clean recessed diagonal panel seam
        ctx.strokeStyle = 'rgba(4, 6, 12, 0.72)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-6.2, -16.8);
        ctx.lineTo(-9.8, 2.4);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(165, 215, 255, 0.13)';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(-5.3, -16.8);
        ctx.lineTo(-8.9, 2.4);
        ctx.stroke();
        ctx.restore();

        // Crisp subtle cool rim-light along top aerodynamic bevel
        ctx.strokeStyle = rimCol;
        ctx.lineWidth = 1.05;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-16.8, -11.5);
        ctx.quadraticCurveTo(-15.2, -16.1, -9.4, -16.5);
        ctx.lineTo(5.6, -15.7);
        ctx.quadraticCurveTo(11.4, -15.1, 14.8, -9.8);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // ELEMENT 2: RECESSED SMOKED-GLASS VISOR & EXPRESSIVE MAGENTA IRIS
  {
    const split = d.shellSplit;
    ctx.save();
    ctx.translate(4.8, -6.6 - split * 0.85);
    ctx.rotate(0.24);

    const vx = -6.8;
    const vy = -4.0;
    const vw = 13.8;
    const vh = 8.0;

    if (!emissiveOnly) {
      const lip = ctx.createLinearGradient(0, vy - 0.8, 0, vy + vh + 0.8);
      lip.addColorStop(0, 'rgba(3, 5, 11, 0.88)');
      lip.addColorStop(1, 'rgba(155, 210, 255, 0.16)');
      ctx.fillStyle = lip;
      traceRoundedRect(ctx, vx - 0.7, vy - 0.7, vw + 1.4, vh + 1.4, 4.5);
      ctx.fill();

      traceRoundedRect(ctx, vx, vy, vw, vh, 4.0);
      const g = ctx.createLinearGradient(0, vy, 0, vy + vh);
      g.addColorStop(0, '#03050b');
      g.addColorStop(0.55, '#070a15');
      g.addColorStop(1, '#0e1326');
      ctx.fillStyle = g;
      ctx.fill();
    }

    traceRoundedRect(ctx, vx, vy, vw, vh, 4.0);
    ctx.clip();

    const ex = d.gazeX * 2.6;
    const ey = d.gazeY * 1.6;
    const blink = d.blinkTimer > 0 ? Math.sin((d.blinkTimer / 0.12) * Math.PI) : 0;
    const slit = d.slitNarrow;
    const openY = clamp((1 - slit * 0.62) * (1 - blink * 0.94), 0.08, 1.1);
    const flare = 1 + d.eyeFlare * 0.55;

    ctx.save();
    ctx.translate(ex, ey);
    ctx.scale(1 + slit * 0.45, openY);

    const haloR = 6.6 * flare;
    const hg = ctx.createRadialGradient(0, 0, 0.3, 0, 0, haloR);
    hg.addColorStop(0.0, 'rgba(255, 246, 255, 0.98)');
    hg.addColorStop(0.3, 'rgba(240, 120, 255, 0.92)');
    hg.addColorStop(0.64, 'rgba(217, 70, 239, 0.46)');
    hg.addColorStop(1.0, 'rgba(217, 70, 239, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    ctx.fill();

    const r = (2.3 + d.eyeFlare * 0.7) * (emissiveOnly ? 1.15 : 1.0);
    ctx.strokeStyle = '#f0abfc';
    ctx.lineWidth = emissiveOnly ? 1.4 : 0.9;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.38, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.74, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Smoked eyelid shutter sweep on blink / narrow lock-on
    if (!emissiveOnly && (blink > 0.02 || slit > 0.12)) {
      const drop = clamp(blink * 0.56 + slit * 0.24, 0, 0.62) * vh;
      const rise = clamp(blink * 0.44 + slit * 0.18, 0, 0.46) * vh;
      ctx.fillStyle = flash ? '#ffffff' : '#080c17';
      ctx.fillRect(vx - 1, vy - 1, vw + 2, drop + 1);
      ctx.fillRect(vx - 1, vy + vh - rise, vw + 2, rise + 1);
    }

    // Single clean smoked-glass reflection slash
    if (!emissiveOnly) {
      ctx.fillStyle = 'rgba(232, 248, 255, 0.16)';
      ctx.beginPath();
      ctx.moveTo(vx + 2.2, vy);
      ctx.lineTo(vx + 6.0, vy);
      ctx.lineTo(vx + 4.0, vy + vh);
      ctx.lineTo(vx + 0.6, vy + vh);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore(); // End body transform

  // 5. Elongated Tapered Magenta Plasma Bolts & Elliptical Muzzle Shockwave Rings
  for (const b of d.bolts) {
    ctx.save();
    if (b.trail.length > 1) {
      const tail = b.trail[b.trail.length - 1];
      const tg = ctx.createLinearGradient(b.x, b.y, tail.x, tail.y);
      tg.addColorStop(0.0, 'rgba(255, 236, 255, 0.94)');
      tg.addColorStop(0.35, 'rgba(240, 108, 255, 0.62)');
      tg.addColorStop(1.0, 'rgba(217, 70, 239, 0)');
      ctx.strokeStyle = tg;
      ctx.lineWidth = emissiveOnly ? 5.0 : 2.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(tail.x, tail.y);
      ctx.stroke();
    }

    ctx.translate(b.x, b.y);
    ctx.rotate(b.ang);
    ctx.fillStyle = '#e879f9';
    ctx.beginPath();
    ctx.moveTo(7.8, 0);
    ctx.quadraticCurveTo(1.5, -2.6, -7.4, 0);
    ctx.quadraticCurveTo(1.5, 2.6, 7.8, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(1.6, 0, 3.6, 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const mr of d.muzzleRings) {
    ctx.save();
    ctx.translate(mr.x, mr.y);
    ctx.rotate(mr.ang);
    ctx.globalAlpha = clamp(mr.alpha, 0, 1);
    ctx.strokeStyle = '#f0abfc';
    ctx.lineWidth = emissiveOnly ? 2.2 : 1.1;
    ctx.beginPath();
    ctx.ellipse(0, 0, mr.r * 0.34, mr.r, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Diegetic cyan [SHIFT] punish hint during 0.85s cooling window + compact HP pips
  if (!emissiveOnly && d.alive) {
    if (d.coolingTimer > 0.05) {
      ctx.save();
      ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = PAL.cyan;
      ctx.textAlign = 'center';
      ctx.fillText('[SHIFT CRIT]', piv.x, piv.y - 26);
      ctx.restore();
    }
    if (d.maxHp > 1 && d.hp < d.maxHp) {
      drawCompactHpPips(ctx, piv.x, piv.y - 24, d.hp, d.maxHp, d.coolingMix > 0.25 ? PAL.cyan : PAL.magenta);
    }
  }
}
