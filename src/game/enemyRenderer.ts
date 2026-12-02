import { Rotation } from './types';

/* ============================================================================
   GRAVITY PROTOCOL — STUDIO-GRADE ENEMY & BOSS RENDERER (14 UNITS + Ω-01 BOSS)
   1-to-1 Canvas 2D port of the studio anodized titanium shader grammar:
   - ZERO thick flat hull outlines
   - Multi-stop matte anodized indigo-titanium directional gradients
   - Clipped skylight bevel planes + subtle 1px cool top rim-light arcs
   - Colored internal bounce light (mint-cyan cooling cores / magenta optics)
   - Recessed smoked-glass 6-blade / 8-blade mechanical irises & curved eyelids
   - Continuous single-polygon tapered Bézier ribbons (zero stacked circles)
   - True dual-pass `emissiveOnly: boolean` selective-bloom parity
   ============================================================================ */

export interface Point2D {
  x: number;
  y: number;
}

export interface MirrorShardState {
  x: number;
  y: number;
  tx: number;
  ty: number;
  rot: number;
  glow: number;
  locked: boolean;
}

export interface BeamSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface CoilSegmentState {
  x: number;
  y: number;
  ang: number;
}

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

function roundRectPath(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}

/** Standard matte anodized indigo-titanium vertical shell gradient */
function titaniumGrad(
  c: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  hitFlash = 0
): CanvasGradient {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  if (hitFlash > 0.05) {
    g.addColorStop(0, '#eef5ff');
    g.addColorStop(0.5, '#c2d8ff');
    g.addColorStop(1, '#7995c9');
    return g;
  }
  g.addColorStop(0, '#2f3b5c');
  g.addColorStop(0.32, '#212942');
  g.addColorStop(0.72, '#14192b');
  g.addColorStop(1, '#0b0e1a');
  return g;
}

/** Subtle clipped top skylight bevel highlight on an already-built path */
function applySkylightBevel(
  c: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  alpha = 0.16
): void {
  c.save();
  c.clip();
  const sg = c.createLinearGradient(x0, y0, x1, y1);
  sg.addColorStop(0, `rgba(175, 232, 255, ${alpha})`);
  sg.addColorStop(0.45, `rgba(148, 195, 255, ${alpha * 0.3})`);
  sg.addColorStop(1, 'rgba(148, 195, 255, 0)');
  c.fillStyle = sg;
  c.fillRect(Math.min(x0, x1) - 80, Math.min(y0, y1) - 80, Math.abs(x1 - x0) + 160, Math.abs(y1 - y0) + 160);
  c.restore();
}

/** Draw a 4-point optical specular star flare */
function drawOpticalStarFlare(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  alpha = 0.9
): void {
  c.save();
  c.translate(x, y);
  c.globalAlpha = alpha;
  const rg = c.createRadialGradient(0, 0, 0, 0, 0, size * 1.1);
  rg.addColorStop(0, '#ffffff');
  rg.addColorStop(0.32, color);
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = rg;
  c.beginPath();
  c.arc(0, 0, size * 1.1, 0, Math.PI * 2);
  c.fill();

  c.fillStyle = '#ffffff';
  c.beginPath();
  c.moveTo(0, -size);
  c.quadraticCurveTo(size * 0.12, -size * 0.12, size, 0);
  c.quadraticCurveTo(size * 0.12, size * 0.12, 0, size);
  c.quadraticCurveTo(-size * 0.12, size * 0.12, -size, 0);
  c.quadraticCurveTo(-size * 0.12, -size * 0.12, 0, -size);
  c.closePath();
  c.fill();
  c.restore();
}

/** Draw a continuous single-polygon tapered ribbon along a trail (zero stacked circles) */
function drawTaperedRibbon(
  c: CanvasRenderingContext2D,
  pts: Point2D[],
  headWidth: number,
  tailWidth: number,
  headColor: string,
  midColor: string,
  tailColor: string,
  alpha = 0.85
): void {
  if (pts.length < 2) return;
  const left: Point2D[] = [];
  const right: Point2D[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const w = headWidth * (1 - t) + tailWidth * t;
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    left.push({ x: pts[i].x + nx * w, y: pts[i].y + ny * w });
    right.push({ x: pts[i].x - nx * w, y: pts[i].y - ny * w });
  }
  c.save();
  c.globalAlpha = alpha;
  const g = c.createLinearGradient(pts[0].x, pts[0].y, pts[n - 1].x, pts[n - 1].y);
  g.addColorStop(0, headColor);
  g.addColorStop(0.45, midColor);
  g.addColorStop(1, tailColor);
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < n; i++) {
    const prev = left[i - 1];
    const curr = left[i];
    c.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
  }
  c.lineTo(left[n - 1].x, left[n - 1].y);
  c.lineTo(right[n - 1].x, right[n - 1].y);
  for (let i = n - 2; i >= 0; i--) {
    const prev = right[i + 1];
    const curr = right[i];
    c.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
  }
  c.closePath();
  c.fill();
  c.restore();
}

/**
 * Recessed smoked-glass cyclops optic with rotating 6-blade or 8-blade mechanical iris,
 * glowing pupil, curved metallic eyelids (squint), and specular glass arc.
 */
function drawSmokedCyclopsOptic(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  irisColor: string,
  t: number,
  opts: {
    blades?: number;
    lookX?: number;
    lookY?: number;
    squint?: number;
    verticalSlit?: boolean;
    horizontalGlare?: boolean;
    emissiveOnly?: boolean;
    lockBrackets?: boolean;
    pulse?: number;
  } = {}
): void {
  const {
    blades = 6,
    lookX = 0,
    lookY = 0,
    squint = 0.14,
    verticalSlit = false,
    horizontalGlare = false,
    emissiveOnly = false,
    lockBrackets = false,
    pulse = 0.5 + 0.5 * Math.sin(t * 5.2),
  } = opts;

  const px = cx + clamp(lookX, -radius * 0.28, radius * 0.28);
  const py = cy + clamp(lookY, -radius * 0.25, radius * 0.25);

  if (emissiveOnly) {
    c.save();
    const g = c.createRadialGradient(px, py, 0.5, px, py, radius * 1.15);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.32, irisColor);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(px, py, radius * 1.15, 0, Math.PI * 2);
    c.fill();

    if (horizontalGlare) {
      c.strokeStyle = irisColor;
      c.lineWidth = 1.8;
      c.beginPath();
      c.moveTo(cx - radius * 1.15, cy);
      c.lineTo(cx + radius * 1.15, cy);
      c.stroke();
    }
    c.restore();
    return;
  }

  c.save();
  // Recessed dark metallic bezel socket
  c.fillStyle = '#050711';
  c.beginPath();
  c.arc(cx, cy, radius + 1.4, 0, Math.PI * 2);
  c.fill();

  // Deep smoked-glass lens cavity
  const glassG = c.createRadialGradient(cx - radius * 0.25, cy - radius * 0.25, 1, cx, cy, radius);
  glassG.addColorStop(0, '#171d36');
  glassG.addColorStop(0.65, '#090c1a');
  glassG.addColorStop(1, '#04060d');
  c.fillStyle = glassG;
  c.beginPath();
  c.arc(cx, cy, radius, 0, Math.PI * 2);
  c.fill();

  // Clip inside lens cavity for iris blades, pupil, eyelids & glass highlight
  c.save();
  c.beginPath();
  c.arc(cx, cy, radius - 0.3, 0, Math.PI * 2);
  c.clip();

  // Rotating mechanical iris blades
  const rot = t * 0.48;
  c.strokeStyle = 'rgba(130, 155, 210, 0.24)';
  c.lineWidth = 0.85;
  for (let i = 0; i < blades; i++) {
    const a = rot + (i * Math.PI * 2) / blades;
    const x1 = cx + Math.cos(a) * (radius * 0.44);
    const y1 = cy + Math.sin(a) * (radius * 0.44);
    const x2 = cx + Math.cos(a + 0.52) * (radius * 1.05);
    const y2 = cy + Math.sin(a + 0.52) * (radius * 1.05);
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
  }

  // Luminous iris ring + core glow
  const irisG = c.createRadialGradient(px, py, 0.5, px, py, radius * 0.88);
  irisG.addColorStop(0, '#ffffff');
  irisG.addColorStop(0.28, irisColor);
  irisG.addColorStop(0.68, irisColor + '55');
  irisG.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = irisG;
  c.beginPath();
  c.arc(px, py, radius * 0.88, 0, Math.PI * 2);
  c.fill();

  // Crisp inner ring
  c.strokeStyle = irisColor;
  c.lineWidth = 1.15;
  c.beginPath();
  c.arc(px, py, radius * (0.44 + pulse * 0.05), 0, Math.PI * 2);
  c.stroke();

  // Pupil shape (vertical slit for Blinker, horizontal glare bar for Cutter/Boss, or crisp circular core)
  c.fillStyle = '#ffffff';
  if (verticalSlit) {
    c.beginPath();
    c.ellipse(px, py, radius * 0.14, radius * 0.52, 0, 0, Math.PI * 2);
    c.fill();
  } else {
    c.beginPath();
    c.arc(px, py, radius * 0.24, 0, Math.PI * 2);
    c.fill();
  }

  if (horizontalGlare) {
    const hg = c.createLinearGradient(cx - radius, cy, cx + radius, cy);
    hg.addColorStop(0, 'rgba(255,255,255,0)');
    hg.addColorStop(0.25, irisColor);
    hg.addColorStop(0.5, '#ffffff');
    hg.addColorStop(0.75, irisColor);
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = hg;
    c.fillRect(cx - radius, py - 1, radius * 2, 2);
  }

  // Curved metallic upper & lower eyelids (expressive squint)
  if (squint > 0.01) {
    const lidY = radius * (0.98 - squint * 0.72);
    c.fillStyle = '#14192c';
    c.beginPath();
    c.moveTo(cx - radius - 2, cy - radius - 2);
    c.lineTo(cx + radius + 2, cy - radius - 2);
    c.lineTo(cx + radius + 2, cy - lidY);
    c.quadraticCurveTo(cx, cy - lidY + radius * squint * 0.55, cx - radius - 2, cy - lidY);
    c.closePath();
    c.fill();

    c.beginPath();
    c.moveTo(cx - radius - 2, cy + radius + 2);
    c.lineTo(cx + radius + 2, cy + radius + 2);
    c.lineTo(cx + radius + 2, cy + lidY + radius * 0.16);
    c.quadraticCurveTo(cx, cy + lidY - radius * squint * 0.22, cx - radius - 2, cy + lidY + radius * 0.16);
    c.closePath();
    c.fill();
  }

  // Specular smoked-glass curved highlight arc
  c.strokeStyle = 'rgba(220, 244, 255, 0.36)';
  c.lineWidth = 1.2;
  c.beginPath();
  c.arc(cx, cy, radius * 0.78, -Math.PI * 0.82, -Math.PI * 0.28);
  c.stroke();

  c.restore(); // end clip

  // Subtle 1px machined rim along lower half of socket
  c.strokeStyle = 'rgba(155, 185, 235, 0.26)';
  c.lineWidth = 0.85;
  c.beginPath();
  c.arc(cx, cy, radius + 0.6, 0.2, Math.PI - 0.2);
  c.stroke();

  if (lockBrackets) {
    c.save();
    c.translate(cx, cy);
    c.rotate(t * 1.15);
    c.strokeStyle = irisColor;
    c.globalAlpha = 0.7;
    c.lineWidth = 1.1;
    const br = radius + 3.8;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      c.beginPath();
      c.arc(0, 0, br, a - 0.22, a + 0.22);
      c.stroke();
    }
    c.restore();
  }

  c.restore();
}

/* ============================================================================
   01. SENTINEL — UNIT S-04 (Mag-Lev Surface Patroller)
   ============================================================================ */
export function drawSentinelS04(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  t: number,
  hitFlash: number,
  emissiveOnly = false
): void {
  const hover = Math.sin(t * 4.4) * 2.4;
  const pulse = 0.65 + 0.35 * Math.sin(t * 6.5);

  c.save();
  c.translate(x, y + hover);
  c.scale(facing, 1);

  if (emissiveOnly) {
    // Repulsion pad + optic + lateral energy slit + dorsal vent
    c.fillStyle = `rgba(217, 70, 239, ${0.42 * pulse})`;
    c.beginPath();
    c.ellipse(0, 17.5 - hover, 17, 3.6, 0, 0, Math.PI * 2);
    c.fill();
    drawSmokedCyclopsOptic(c, 12.2, -0.4, 6.2, '#e879f9', t, { emissiveOnly: true });
    c.strokeStyle = '#e879f9';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-9, 1.5);
    c.lineTo(3, 1.5);
    c.stroke();
    c.fillStyle = '#38f9d7';
    c.beginPath();
    c.roundRect(-11, -12.6, 5.5, 2.2, 1);
    c.fill();
    c.restore();
    return;
  }

  // Floor magnetic repulsion cushion
  const repG = c.createRadialGradient(0, 17.5 - hover, 1, 0, 17.5 - hover, 21);
  repG.addColorStop(0, `rgba(232, 121, 249, ${0.72 * pulse})`);
  repG.addColorStop(0.55, `rgba(217, 70, 239, ${0.26 * pulse})`);
  repG.addColorStop(1, 'rgba(217, 70, 239, 0)');
  c.fillStyle = repG;
  c.beginPath();
  c.ellipse(0, 17.5 - hover, 21, 4.5, 0, 0, Math.PI * 2);
  c.fill();

  // Rear stabilizer fin
  c.fillStyle = titaniumGrad(c, -24, -9, -15, 5, hitFlash);
  c.beginPath();
  c.moveTo(-14, -6.5);
  c.lineTo(-24, -9.5);
  c.lineTo(-21.5, 4);
  c.lineTo(-13, 5.5);
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(155, 185, 238, 0.42)';
  c.lineWidth = 0.9;
  c.beginPath();
  c.moveTo(-24, -9.5);
  c.lineTo(-14, -6.5);
  c.stroke();

  // Inner dark gyro-core housing
  roundRectPath(c, -13, -9, 25, 18, 5);
  c.fillStyle = '#0a0d19';
  c.fill();

  // Lower keel plate
  c.beginPath();
  c.moveTo(-14, 5.5);
  c.quadraticCurveTo(0, 13.5, 13.5, 7.5);
  c.lineTo(10, 11.5);
  c.quadraticCurveTo(-2, 14.5, -13, 10);
  c.closePath();
  c.fillStyle = titaniumGrad(c, -14, 5, 14, 14, hitFlash);
  c.fill();

  // Sculpted dorsal cowl (zero flat outer border)
  c.beginPath();
  c.moveTo(-16.5, 2);
  c.bezierCurveTo(-17, -11, -6, -15.5, 7.5, -13.5);
  c.quadraticCurveTo(17, -12, 19.5, -4);
  c.lineTo(11, -3);
  c.quadraticCurveTo(-2, -4.5, -14.5, 3);
  c.closePath();
  c.fillStyle = titaniumGrad(c, -16, -15, 18, 4, hitFlash);
  c.fill();
  applySkylightBevel(c, -15, -15, 10, -2, 0.18);

  // Cool 1px top rim-light arc
  c.strokeStyle = '#9bb6e8';
  c.lineWidth = 1.05;
  c.beginPath();
  c.moveTo(-14, -7.5);
  c.bezierCurveTo(-9, -13.5, 2, -14.5, 13.5, -11);
  c.stroke();

  // Dorsal cyan cooling vent
  c.fillStyle = '#38f9d7';
  roundRectPath(c, -10.5, -12.4, 5.2, 2, 1);
  c.fill();

  // Lateral magenta core slit
  c.strokeStyle = '#e879f9';
  c.lineWidth = 1.7;
  c.beginPath();
  c.moveTo(-9, 1.5);
  c.lineTo(3, 1.5);
  c.stroke();

  // Front visor shroud
  roundRectPath(c, 4.2, -9.2, 16.5, 18, 6);
  c.fillStyle = titaniumGrad(c, 4, -9, 20, 9, hitFlash);
  c.fill();

  // Recessed circular smoked-glass optic
  drawSmokedCyclopsOptic(c, 12.2, -0.4, 6.2, '#e879f9', t, {
    blades: 6,
    lookX: 1.2,
    squint: 0.16,
    pulse,
  });

  c.restore();
}

/* ============================================================================
   02. THE DRONE — UNIT D-02 (Orbital Searchlight Probe)
   ============================================================================ */
export function drawDroneD02(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  t: number,
  hitFlash: number,
  activeSearchlight: boolean,
  emissiveOnly = false
): void {
  const hover = Math.sin(t * 3.8) * 3.2;
  const tilt = facing * 0.08 + Math.sin(t * 2.2) * 0.04;
  const pulse = 0.65 + 0.35 * Math.sin(t * 5.8);

  c.save();
  c.translate(x, y + hover);
  c.rotate(tilt);

  if (emissiveOnly) {
    // Halo rotor emissive
    c.strokeStyle = '#38bdf8';
    c.lineWidth = 2.6;
    c.beginPath();
    c.ellipse(0, -21.5, 24.5, 5.4, 0, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = '#e0f7ff';
    c.lineWidth = 1.1;
    c.beginPath();
    c.ellipse(0, -21.5, 24.5, 5.4, 0, 0, Math.PI * 2);
    c.stroke();
    // Twin thruster plumes
    for (const s of [-1, 1]) {
      const pg = c.createLinearGradient(s * 7.5, 15, s * 8.5, 31);
      pg.addColorStop(0, '#38f9d7');
      pg.addColorStop(0.55, '#d946ef');
      pg.addColorStop(1, 'rgba(217,70,239,0)');
      c.fillStyle = pg;
      c.beginPath();
      c.moveTo(s * 5.2, 15);
      c.lineTo(s * 9.8, 15);
      c.lineTo(s * 7.8, 30 + pulse * 4);
      c.closePath();
      c.fill();
    }
    // Optic + crown LEDs
    drawSmokedCyclopsOptic(c, 0, 0.5, 8.4, '#e879f9', t, { emissiveOnly: true });
    c.fillStyle = '#38f9d7';
    c.fillRect(-5.5, -13.5, 3.2, 1.5);
    c.fillStyle = '#e879f9';
    c.fillRect(2.3, -13.5, 3.2, 1.5);
    c.restore();
    return;
  }

  // Subtle volumetric searchlight cone (when active)
  if (activeSearchlight) {
    c.save();
    const coneG = c.createLinearGradient(0, 6, facing * 42, 118);
    coneG.addColorStop(0, 'rgba(232, 121, 249, 0.22)');
    coneG.addColorStop(0.6, 'rgba(217, 70, 239, 0.07)');
    coneG.addColorStop(1, 'rgba(217, 70, 239, 0)');
    c.fillStyle = coneG;
    c.beginPath();
    c.moveTo(-5, 6);
    c.lineTo(5, 6);
    c.lineTo(facing * 56 + 44, 122);
    c.lineTo(facing * 56 - 44, 122);
    c.closePath();
    c.fill();
    c.restore();
  }

  // Twin continuous tapered thruster plumes (zero stacked circles)
  for (const s of [-1, 1]) {
    const len = 15 + pulse * 5;
    const pg = c.createLinearGradient(s * 7.5, 14.5, s * 7.5, 14.5 + len);
    pg.addColorStop(0, '#ffffff');
    pg.addColorStop(0.25, '#38f9d7');
    pg.addColorStop(0.65, 'rgba(217, 70, 239, 0.65)');
    pg.addColorStop(1, 'rgba(217, 70, 239, 0)');
    c.fillStyle = pg;
    c.beginPath();
    c.moveTo(s * 5.2, 14.5);
    c.lineTo(s * 9.8, 14.5);
    c.lineTo(s * 7.5, 14.5 + len);
    c.closePath();
    c.fill();
  }

  // Central halo rotor pylon shaft
  c.fillStyle = '#151b2e';
  c.fillRect(-1.8, -21.5, 3.6, 10);

  // Floating Halo Rotor (back gimbal + 3 motion blur arcs + luminous cyan halo)
  c.save();
  c.translate(0, -21.5);
  c.strokeStyle = '#202844';
  c.lineWidth = 2.4;
  c.beginPath();
  c.ellipse(0, 0, 15.5, 3.4, 0, 0, Math.PI * 2);
  c.stroke();

  for (let i = 0; i < 3; i++) {
    const a = t * 11 + (i * Math.PI * 2) / 3;
    c.strokeStyle = 'rgba(56, 249, 215, 0.34)';
    c.lineWidth = 2.6;
    c.beginPath();
    c.ellipse(0, 0, 21.5, 4.7, 0, a, a + 1.15);
    c.stroke();
  }

  c.strokeStyle = '#38bdf8';
  c.lineWidth = 2.1;
  c.beginPath();
  c.ellipse(0, 0, 24.5, 5.4, 0, 0, Math.PI * 2);
  c.stroke();
  c.strokeStyle = 'rgba(230, 252, 255, 0.85)';
  c.lineWidth = 0.85;
  c.beginPath();
  c.ellipse(0, 0, 24.5, 5.4, 0, 0, Math.PI * 2);
  c.stroke();
  c.restore();

  // Recessed inverted hexagonal dark gyro-core
  c.beginPath();
  c.moveTo(-12.5, -10.5);
  c.lineTo(12.5, -10.5);
  c.lineTo(16, 1);
  c.lineTo(10, 14);
  c.lineTo(-10, 14);
  c.lineTo(-16, 1);
  c.closePath();
  c.fillStyle = '#090d1a';
  c.fill();

  // Internal curved magenta arc slits + cyan lower vent
  c.strokeStyle = 'rgba(232, 121, 249, 0.65)';
  c.lineWidth = 1.25;
  c.beginPath();
  c.arc(0, 0.5, 11.4, -0.5, 0.5);
  c.stroke();
  c.beginPath();
  c.arc(0, 0.5, 11.4, Math.PI - 0.5, Math.PI + 0.5);
  c.stroke();
  c.strokeStyle = '#38f9d7';
  c.lineWidth = 1.4;
  c.beginPath();
  c.moveTo(-4.5, 11.8);
  c.lineTo(4.5, 11.8);
  c.stroke();

  // Plate 1: Upper Crown Hood
  c.beginPath();
  c.moveTo(-13.5, -9.5);
  c.quadraticCurveTo(0, -17.5, 13.5, -9.5);
  c.lineTo(10.5, -5.8);
  c.quadraticCurveTo(0, -9.5, -10.5, -5.8);
  c.closePath();
  c.fillStyle = titaniumGrad(c, 0, -17, 0, -5, hitFlash);
  c.fill();
  applySkylightBevel(c, 0, -17, 0, -6, 0.2);
  c.strokeStyle = '#9bb6e8';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(-12.2, -10.2);
  c.quadraticCurveTo(0, -16.8, 12.2, -10.2);
  c.stroke();
  // Crown micro LEDs
  c.fillStyle = '#38f9d7';
  c.fillRect(-5.6, -13.2, 3.2, 1.4);
  c.fillStyle = '#e879f9';
  c.fillRect(2.4, -13.2, 3.2, 1.4);

  // Plates 2 & 3: Twin angled wing-cheeks with micro-slits
  for (const s of [-1, 1]) {
    c.beginPath();
    c.moveTo(s * 11.2, -7.8);
    c.lineTo(s * 20.5, -4.5);
    c.lineTo(s * 18.8, 8.2);
    c.lineTo(s * 11.8, 10.6);
    c.quadraticCurveTo(s * 13.5, 1, s * 11.2, -7.8);
    c.closePath();
    c.fillStyle = titaniumGrad(c, s * 11, -8, s * 20, 11, hitFlash);
    c.fill();
    applySkylightBevel(c, s * 11, -8, s * 18, 2, 0.14);
    c.strokeStyle = '#8faae0';
    c.lineWidth = 0.85;
    c.beginPath();
    c.moveTo(s * 11.5, -7.8);
    c.lineTo(s * 20.3, -4.5);
    c.stroke();
    // Recessed vertical micro-slit
    c.strokeStyle = 'rgba(4, 6, 12, 0.78)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(s * 16.4, -2.5);
    c.lineTo(s * 15.8, 5.2);
    c.stroke();
  }

  // Plate 4: Twin-pronged thruster keel
  c.beginPath();
  c.moveTo(-11.5, 10);
  c.lineTo(-4.2, 10.6);
  c.lineTo(-5.5, 15.5);
  c.lineTo(-10.2, 15.5);
  c.closePath();
  c.moveTo(11.5, 10);
  c.lineTo(4.2, 10.6);
  c.lineTo(5.5, 15.5);
  c.lineTo(10.2, 15.5);
  c.closePath();
  c.fillStyle = titaniumGrad(c, 0, 9.5, 0, 16, hitFlash);
  c.fill();

  // Central recessed smoked-glass 6-blade optic with targeting brackets
  drawSmokedCyclopsOptic(c, 0, 0.5, 8.4, '#e879f9', t, {
    blades: 6,
    lookX: facing * 1.8,
    lookY: 0.6,
    squint: 0.18,
    lockBrackets: true,
    pulse,
  });

  c.restore();
}

/* ============================================================================
   03. THE TURRET — UNIT T-03 (4-Wall Armored Plasma Turret · 2 HP)
   ============================================================================ */
export function drawTurretT03(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  aimAngle: number,
  t: number,
  hp: number,
  telegraphing: boolean,
  chargeAmt: number,
  recoil: number,
  hitFlash: number,
  rotation: Rotation = 0,
  emissiveOnly = false
): void {
  const damaged = hp <= 1;
  const eyeCol = damaged ? '#ff2266' : '#e879f9';
  const mountAngle =
    rotation === 0 ? 0 : rotation === 1 ? -Math.PI * 0.5 : rotation === 2 ? Math.PI : Math.PI * 0.5;
  const localAim = aimAngle - mountAngle;

  c.save();
  c.translate(x, y);
  c.rotate(mountAngle);

  if (emissiveOnly) {
    // Magnetic gimbal ring + cannon coils + eye + charge flare
    c.strokeStyle = damaged ? '#ff2266' : '#a855f7';
    c.lineWidth = 1.8;
    c.beginPath();
    c.ellipse(0, -10, 17, 3.6, 0, 0, Math.PI * 2);
    c.stroke();

    c.save();
    c.translate(0, 4);
    c.rotate(localAim);
    const rec = recoil * 6;
    c.fillStyle = eyeCol;
    for (let i = 0; i < 4; i++) {
      c.fillRect(10 - rec + i * 4.5, -2.1, 2.2, 4.2);
    }
    if (telegraphing || chargeAmt > 0.15) {
      drawOpticalStarFlare(c, 30 - rec, 0, 6 + chargeAmt * 8, eyeCol, 0.9);
    }
    c.restore();

    drawSmokedCyclopsOptic(c, 0, 4, 8.8, eyeCol, t, { emissiveOnly: true });
    c.restore();
    return;
  }

  // Heavy beveled trapezoidal wall docking clamp
  c.beginPath();
  c.moveTo(-27, -22);
  c.lineTo(27, -22);
  c.lineTo(21, -12);
  c.lineTo(-21, -12);
  c.closePath();
  c.fillStyle = titaniumGrad(c, 0, -22, 0, -12, hitFlash);
  c.fill();
  c.strokeStyle = '#9bb6e8';
  c.lineWidth = 0.9;
  c.beginPath();
  c.moveTo(-25, -21.2);
  c.lineTo(25, -21.2);
  c.stroke();

  // Dual cyan lock-pins on clamp
  c.fillStyle = '#38f9d7';
  c.fillRect(-19, -18.5, 4.5, 2.2);
  c.fillRect(14.5, -18.5, 4.5, 2.2);

  // Hydraulic suspension pistons compressing on recoil
  const pistonComp = recoil * 2.5;
  c.fillStyle = '#25304d';
  c.fillRect(-13, -12, 3.2, 10 - pistonComp);
  c.fillRect(9.8, -12, 3.2, 10 - pistonComp);

  // Violet/crimson magnetic gimbal suspension ring
  c.strokeStyle = damaged ? '#ff2266' : '#c084fc';
  c.lineWidth = 1.9;
  c.beginPath();
  c.ellipse(0, -10, 17, 3.6, 0, 0, Math.PI * 2);
  c.stroke();

  // Telescoping dual-rail plasma cannon (aimed along localAim)
  c.save();
  c.translate(0, 4);
  c.rotate(localAim);
  const rec = recoil * 6;
  const spread = chargeAmt * 2.4;

  // Servo yoke
  roundRectPath(c, 2 - rec, -7, 10, 14, 3);
  c.fillStyle = '#13182a';
  c.fill();

  // Incandescent magnetic accelerator coil ribs inside barrel channel
  for (let i = 0; i < 4; i++) {
    c.fillStyle = telegraphing ? '#ffffff' : eyeCol;
    c.fillRect(10 - rec + i * 4.5, -2.4, 2.1, 4.8);
  }

  // Upper & lower split rail barrels
  for (const s of [-1, 1]) {
    c.beginPath();
    c.moveTo(7 - rec, s * (2.6 + spread));
    c.lineTo(29 - rec, s * (2.2 + spread));
    c.lineTo(26 - rec, s * (6.2 + spread));
    c.lineTo(7 - rec, s * (7.2 + spread));
    c.closePath();
    c.fillStyle = titaniumGrad(c, 7, -8, 29, 8, hitFlash);
    c.fill();
    if (s === -1) {
      c.strokeStyle = '#9bb6e8';
      c.lineWidth = 0.85;
      c.beginPath();
      c.moveTo(8 - rec, -7.1 - spread);
      c.lineTo(26 - rec, -6.1 - spread);
      c.stroke();
    }
  }

  if (telegraphing || chargeAmt > 0.15) {
    // Targeting laser sightline during telegraph
    if (telegraphing) {
      c.save();
      c.strokeStyle = eyeCol;
      c.globalAlpha = 0.55;
      c.lineWidth = 1.2;
      c.setLineDash([6, 6]);
      c.beginPath();
      c.moveTo(30 - rec, 0);
      c.lineTo(155, 0);
      c.stroke();
      c.setLineDash([]);
      c.restore();
    }
    drawOpticalStarFlare(c, 30 - rec, 0, 5.5 + chargeAmt * 7, eyeCol, 0.92);
  }
  c.restore();

  // Suspended inverted armored dome housing
  c.beginPath();
  c.moveTo(-16.5, -8);
  c.lineTo(16.5, -8);
  c.bezierCurveTo(18.5, 4, 12.5, 16, 0, 17.5);
  c.bezierCurveTo(-12.5, 16, -18.5, 4, -16.5, -8);
  c.closePath();
  c.fillStyle = titaniumGrad(c, 0, -9, 0, 18, hitFlash);
  c.fill();
  applySkylightBevel(c, -16, -8, 12, 8, 0.16);
  c.strokeStyle = '#9bb6e8';
  c.lineWidth = 0.95;
  c.beginPath();
  c.moveTo(-15.5, -7.6);
  c.lineTo(15.5, -7.6);
  c.stroke();

  // Asymmetric left & right cheek armor plates (left pops loose at 1 HP exposing sparking coils!)
  for (const s of [-1, 1]) {
    const loose = damaged && s === -1;
    c.save();
    if (loose) {
      c.translate(-4.5, 2.5);
      c.rotate(-0.32 + Math.sin(t * 28) * 0.05);
    }
    c.beginPath();
    c.moveTo(s * 12, -6);
    c.lineTo(s * 20.5, -3);
    c.lineTo(s * 18.5, 9.5);
    c.lineTo(s * 11.5, 12);
    c.closePath();
    c.fillStyle = titaniumGrad(c, s * 11, -6, s * 20, 12, hitFlash);
    c.fill();
    c.restore();

    if (loose) {
      // Exposed sparking crimson/cyan coils underneath detached cheek!
      c.strokeStyle = Math.sin(t * 24) > 0 ? '#38f9d7' : '#ff2266';
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(-13, -1);
      c.lineTo(-16, 2);
      c.lineTo(-12.5, 5.5);
      c.lineTo(-15.5, 8);
      c.stroke();
    }
  }

  // Subtle recessed stencil mark
  c.fillStyle = 'rgba(170, 198, 245, 0.28)';
  c.font = '700 5.5px monospace';
  c.textAlign = 'center';
  c.fillText('T-03', 0, -3.5);

  // Recessed smoked-glass 6-blade optic
  drawSmokedCyclopsOptic(c, 0, 4, 8.8, eyeCol, t, {
    blades: 6,
    lookX: Math.cos(localAim) * 2.2,
    lookY: Math.sin(localAim) * 2.2,
    squint: telegraphing ? 0.34 : 0.16,
    lockBrackets: telegraphing || damaged,
  });

  c.restore();
}

/* ============================================================================
   04. THE JUMPER — UNIT J-04 (Kinetic Charging Leaper)
   ============================================================================ */
export function drawJumperJ04(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  t: number,
  scaleX: number,
  scaleY: number,
  chargeAmt: number,
  launchRibbonAlpha: number,
  hitFlash: number,
  emissiveOnly = false
): void {
  const pulse = 0.65 + 0.35 * Math.sin(t * 7);
  const coreCol = chargeAmt > 0.25 ? '#f472b6' : '#38f9d7';

  c.save();
  c.translate(x, y + 22); // anchor to feet/floor plane

  if (emissiveOnly) {
    // Tapered vertical launch energy ribbon
    if (launchRibbonAlpha > 0.04) {
      const rg = c.createLinearGradient(0, -10, 0, 44);
      rg.addColorStop(0, `rgba(244, 114, 182, ${launchRibbonAlpha * 0.9})`);
      rg.addColorStop(0.5, `rgba(56, 249, 215, ${launchRibbonAlpha * 0.45})`);
      rg.addColorStop(1, 'rgba(56, 249, 215, 0)');
      c.fillStyle = rg;
      c.beginPath();
      c.moveTo(-10, -8);
      c.lineTo(10, -8);
      c.lineTo(0, 48);
      c.closePath();
      c.fill();
    }
    // Luminous pulse core under base collar + visor optic
    c.scale(scaleX, scaleY);
    c.fillStyle = coreCol;
    c.beginPath();
    c.ellipse(0, -4.5, 9 + chargeAmt * 3, 3.8, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#e879f9';
    c.beginPath();
    c.arc(facing * 2.5, -24.5, 4.2, 0, Math.PI * 2);
    c.fill();
    c.restore();
    return;
  }

  // Floor contact puddle + contracting kinetic ring while charging
  const pg = c.createRadialGradient(0, 0, 1, 0, 0, 22);
  pg.addColorStop(0, `rgba(244, 114, 182, ${0.32 + chargeAmt * 0.45})`);
  pg.addColorStop(1, 'rgba(244, 114, 182, 0)');
  c.fillStyle = pg;
  c.beginPath();
  c.ellipse(0, 0, 22, 5, 0, 0, Math.PI * 2);
  c.fill();

  if (chargeAmt > 0.05) {
    c.strokeStyle = `rgba(244, 114, 182, ${0.4 + chargeAmt * 0.55})`;
    c.lineWidth = 1.6;
    const kr = 28 - chargeAmt * 12;
    c.beginPath();
    c.ellipse(0, 0, kr, kr * 0.24, 0, 0, Math.PI * 2);
    c.stroke();
  }

  // Tapered vertical launch energy ribbon
  if (launchRibbonAlpha > 0.04) {
    const rg = c.createLinearGradient(0, -8, 0, 48);
    rg.addColorStop(0, `rgba(255, 255, 255, ${launchRibbonAlpha * 0.85})`);
    rg.addColorStop(0.35, `rgba(244, 114, 182, ${launchRibbonAlpha * 0.72})`);
    rg.addColorStop(1, 'rgba(56, 249, 215, 0)');
    c.fillStyle = rg;
    c.beginPath();
    c.moveTo(-9, -8);
    c.lineTo(9, -8);
    c.lineTo(0, 48);
    c.closePath();
    c.fill();
  }

  // Squash & stretch kinetic body
  c.scale(scaleX, scaleY);

  // Single luminous cyan -> magenta pulse core beneath base collar
  const cg = c.createRadialGradient(0, -4.5, 1, 0, -4.5, 12 + chargeAmt * 3);
  cg.addColorStop(0, '#ffffff');
  cg.addColorStop(0.45, coreCol);
  cg.addColorStop(1, 'rgba(56, 249, 215, 0)');
  c.fillStyle = cg;
  c.beginPath();
  c.ellipse(0, -4.5, 11 + chargeAmt * 3, 4.8, 0, 0, Math.PI * 2);
  c.fill();

  // Floating dark anodized base collar
  roundRectPath(c, -15.5, -9.8, 31, 4.4, 2.2);
  c.fillStyle = titaniumGrad(c, -15.5, -10, 15.5, -5, hitFlash);
  c.fill();

  // Monolithic chamfered bell/wedge shell (~42x38)
  c.beginPath();
  c.moveTo(-19.5, -10.5);
  c.bezierCurveTo(-21, -24, -15.5, -39.5, 0, -41.5);
  c.bezierCurveTo(15.5, -39.5, 21, -24, 19.5, -10.5);
  c.quadraticCurveTo(0, -8.5, -19.5, -10.5);
  c.closePath();
  c.fillStyle = titaniumGrad(c, -20, -42, 20, -9, hitFlash);
  c.fill();
  applySkylightBevel(c, -18, -42, 14, -22, 0.2);

  // Subtle internal bounce light from kinetic base
  c.save();
  c.clip();
  const bg = c.createLinearGradient(0, -9, 0, -22);
  bg.addColorStop(0, chargeAmt > 0.25 ? 'rgba(244, 114, 182, 0.34)' : 'rgba(56, 249, 215, 0.22)');
  bg.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = bg;
  c.fillRect(-22, -24, 44, 18);
  c.restore();

  // Single recessed horizontal waist seam
  c.strokeStyle = 'rgba(4, 6, 12, 0.72)';
  c.lineWidth = 1.1;
  c.beginPath();
  c.moveTo(-18.5, -16.5);
  c.quadraticCurveTo(0, -14.5, 18.5, -16.5);
  c.stroke();

  // Cool 1px top rim-light arc
  c.strokeStyle = '#a4c0f0';
  c.lineWidth = 1.05;
  c.beginPath();
  c.moveTo(-13, -36);
  c.quadraticCurveTo(0, -42.2, 13, -36);
  c.stroke();

  // Flush rounded smoked-glass visor
  roundRectPath(c, -11.4, -30.5, 22.8, 12.2, 6);
  c.fillStyle = '#060914';
  c.fill();

  c.save();
  roundRectPath(c, -11.4, -30.5, 22.8, 12.2, 6);
  c.clip();
  const eyeX = facing * 2.8;
  const eyeY = -24.4 + chargeAmt * 1.4;
  const eg = c.createRadialGradient(eyeX, eyeY, 0.8, eyeX, eyeY, 8.5);
  eg.addColorStop(0, '#ffffff');
  eg.addColorStop(0.35, '#e879f9');
  eg.addColorStop(1, 'rgba(232, 121, 249, 0)');
  c.fillStyle = eg;
  c.beginPath();
  c.arc(eyeX, eyeY, 8.5, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(eyeX, eyeY, 2.3 + pulse * 0.4, 0, Math.PI * 2);
  c.fill();
  // Diagonal smoked-glass sheen
  c.strokeStyle = 'rgba(225, 245, 255, 0.34)';
  c.lineWidth = 1.4;
  c.beginPath();
  c.moveTo(-8.5, -28.5);
  c.lineTo(-2.5, -20.5);
  c.stroke();
  c.restore();

  c.restore();
}

/* ============================================================================
   05. THE SHIELD — UNIT SH-05 (Aegis Vanguard · Exposed Mint-Cyan Rear Core)
   ============================================================================ */
export function drawShieldSH05(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  t: number,
  aegisPower: number,
  blockRipple: number,
  blockFlash: number,
  hitFlash: number,
  emissiveOnly = false
): void {
  const hover = Math.sin(t * 3.4) * 2.5;
  const pulse = 0.65 + 0.35 * Math.sin(t * 5.2);

  c.save();
  c.translate(x, y + 27); // floor anchor
  c.scale(facing, 1);

  if (emissiveOnly) {
    c.translate(0, hover);
    // Exposed rear weak-point mint-cyan capsule
    roundRectPath(c, -21, -34.5, 6.4, 15.5, 3.2);
    c.fillStyle = '#4ef2d2';
    c.fill();
    // Visor glare
    c.fillStyle = '#e879f9';
    c.beginPath();
    c.arc(8.5, -42.5, 3.8, 0, Math.PI * 2);
    c.fill();
    // Floating crescent plasma-glass Aegis leading rim
    if (aegisPower > 0.1) {
      c.strokeStyle = blockFlash > 0 ? '#ffffff' : '#ea7cff';
      c.lineWidth = 3.2;
      c.beginPath();
      c.moveTo(22.5, -52);
      c.quadraticCurveTo(35, -28, 22.5, -4);
      c.stroke();
      // Tip emitter cyan dots
      c.fillStyle = '#38f9d7';
      c.beginPath();
      c.arc(21.5, -52.5, 2.1, 0, Math.PI * 2);
      c.arc(21.5, -3.5, 2.1, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
    return;
  }

  // Floor magnetic cushion
  const fg = c.createRadialGradient(0, 0, 1, 0, 0, 24);
  fg.addColorStop(0, `rgba(192, 132, 252, ${0.46 * pulse})`);
  fg.addColorStop(0.6, 'rgba(56, 249, 215, 0.16)');
  fg.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = fg;
  c.beginPath();
  c.ellipse(0, 0, 24, 5, 0, 0, Math.PI * 2);
  c.fill();

  c.translate(0, hover);

  // Dark internal spine column + rear weak-point recess
  roundRectPath(c, -19.5, -43, 33, 34, 6);
  c.fillStyle = '#080b16';
  c.fill();

  // EXPOSED REAR WEAK-POINT MINT-CYAN CAPSULE (x = -18.2)
  const capG = c.createRadialGradient(-17.8, -26.8, 1, -17.8, -26.8, 13);
  capG.addColorStop(0, '#ffffff');
  capG.addColorStop(0.35, '#4ef2d2');
  capG.addColorStop(1, 'rgba(78, 242, 210, 0)');
  c.fillStyle = capG;
  c.beginPath();
  c.arc(-17.8, -26.8, 13, 0, Math.PI * 2);
  c.fill();
  roundRectPath(c, -20.8, -34.5, 6, 15.5, 3);
  c.fillStyle = '#4ef2d2';
  c.fill();
  roundRectPath(c, -19.1, -32.2, 2.4, 11, 1.2);
  c.fillStyle = '#e8fffb';
  c.fill();

  // Shell 1: Lower weighted satin-obsidian monolith hull (with rear notch)
  c.beginPath();
  c.moveTo(-14, -36);
  c.lineTo(14.5, -35.5);
  c.bezierCurveTo(17.5, -24, 15, -10, 8.5, -5.5);
  c.lineTo(-10.5, -5.5);
  c.quadraticCurveTo(-16.5, -10.5, -15, -17.5);
  c.lineTo(-11.5, -20);
  c.lineTo(-11.5, -33);
  c.closePath();
  c.fillStyle = titaniumGrad(c, -15, -36, 16, -5, hitFlash);
  c.fill();
  // Front violet Aegis bounce & rear cyan core bounce clipped inside lower hull
  c.save();
  c.clip();
  const frontB = c.createLinearGradient(17, -22, 4, -22);
  frontB.addColorStop(0, `rgba(232, 121, 249, ${0.28 * aegisPower})`);
  frontB.addColorStop(1, 'rgba(232, 121, 249, 0)');
  c.fillStyle = frontB;
  c.fillRect(2, -37, 16, 33);
  const rearB = c.createLinearGradient(-15, -26, -3, -26);
  rearB.addColorStop(0, 'rgba(78, 242, 210, 0.34)');
  rearB.addColorStop(1, 'rgba(78, 242, 210, 0)');
  c.fillStyle = rearB;
  c.fillRect(-16, -36, 14, 24);
  c.restore();

  // Shell 2: Upper visor crown monolith
  c.beginPath();
  c.moveTo(-15.5, -38.5);
  c.bezierCurveTo(-15.5, -51, -4, -55, 11, -52.5);
  c.quadraticCurveTo(18.5, -50.5, 19.5, -39.5);
  c.lineTo(-15.5, -38.5);
  c.closePath();
  c.fillStyle = titaniumGrad(c, -15, -55, 18, -38, hitFlash);
  c.fill();
  applySkylightBevel(c, -14, -55, 12, -40, 0.2);
  c.strokeStyle = '#9db7eb';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(-13, -47.5);
  c.bezierCurveTo(-5, -54.2, 6, -54.2, 15.5, -49.5);
  c.stroke();

  // Flush horizontal smoked-glass visor slit
  roundRectPath(c, -2.2, -47.2, 20.6, 9.4, 4.6);
  c.fillStyle = '#050814';
  c.fill();
  c.save();
  roundRectPath(c, -2.2, -47.2, 20.6, 9.4, 4.6);
  c.clip();
  const ig = c.createRadialGradient(10, -42.5, 0.8, 10, -42.5, 8);
  ig.addColorStop(0, '#ffffff');
  ig.addColorStop(0.36, '#e879f9');
  ig.addColorStop(1, 'rgba(232,121,249,0)');
  c.fillStyle = ig;
  c.beginPath();
  c.arc(10, -42.5, 8, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(10, -42.5, 2.1, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(220,244,255,0.34)';
  c.lineWidth = 1.1;
  c.beginPath();
  c.moveTo(0, -45.8);
  c.lineTo(15, -45.8);
  c.stroke();
  c.restore();

  // Floating curved crescent plasma-glass Energy Aegis
  if (aegisPower > 0.08) {
    c.save();
    c.globalAlpha = clamp(aegisPower, 0, 1);
    const ag = c.createLinearGradient(17, -28, 36, -28);
    ag.addColorStop(0, 'rgba(56, 249, 215, 0.05)');
    ag.addColorStop(0.55, 'rgba(192, 132, 252, 0.28)');
    ag.addColorStop(1, blockFlash > 0 ? 'rgba(255, 255, 255, 0.72)' : 'rgba(234, 124, 255, 0.56)');
    c.fillStyle = ag;
    c.beginPath();
    c.moveTo(22, -52.5);
    c.quadraticCurveTo(35.5, -28, 22, -3.5);
    c.quadraticCurveTo(28, -28, 22, -52.5);
    c.closePath();
    c.fill();

    // Vertical scan wave inside Aegis
    const scanY = -50 + ((t * 48) % 44);
    c.strokeStyle = 'rgba(165, 243, 252, 0.42)';
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(24.5, scanY);
    c.lineTo(30.5, scanY);
    c.stroke();

    // Razor leading rim
    c.strokeStyle = blockFlash > 0 ? '#ffffff' : '#ea7cff';
    c.lineWidth = 2.3;
    c.beginPath();
    c.moveTo(22.2, -52.2);
    c.quadraticCurveTo(35.2, -28, 22.2, -3.8);
    c.stroke();
    c.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    c.lineWidth = 0.9;
    c.beginPath();
    c.moveTo(22.8, -51);
    c.quadraticCurveTo(34.6, -28, 22.8, -5);
    c.stroke();

    // Twin minimal dark bevel tip emitters with cyan dots
    for (const sy of [-52.5, -3.5]) {
      c.fillStyle = '#182038';
      roundRectPath(c, 18.5, sy - 2.6, 5.8, 5.2, 1.8);
      c.fill();
      c.fillStyle = '#38f9d7';
      c.beginPath();
      c.arc(21.5, sy, 1.5, 0, Math.PI * 2);
      c.fill();
    }

    // Impact ripple ring on deflect
    if (blockRipple > 0.02) {
      c.strokeStyle = `rgba(255, 255, 255, ${blockRipple * 0.85})`;
      c.lineWidth = 1.8;
      c.beginPath();
      c.ellipse(31, -28, 4 + (1 - blockRipple) * 16, 8 + (1 - blockRipple) * 26, 0, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
  }

  c.restore();
}

/* ============================================================================
   06. THE PARASITE — UNIT P-06 (Conduit Siphon Limpet)
   ============================================================================ */
export function drawParasiteP06(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  hitFlash: number,
  alive: boolean,
  emissiveOnly = false
): void {
  const throb = 0.5 + 0.5 * Math.sin(t * 5.6);
  const swell = 1 + throb * 0.14;

  c.save();
  c.translate(x, y + 14);

  if (emissiveOnly) {
    // Swelling translucent dorsal energy bladder + nose optic + suction glow
    c.save();
    c.translate(-6.5, -18.5);
    c.rotate(-0.26);
    c.fillStyle = `rgba(217, 70, 239, ${0.65 + throb * 0.25})`;
    c.beginPath();
    c.ellipse(0, 0, 10.5 * swell, 6.2 * swell, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
    c.fillStyle = '#e879f9';
    c.beginPath();
    c.arc(12.5, -13, 3.2, 0, Math.PI * 2);
    c.fill();
    if (alive) {
      c.strokeStyle = 'rgba(56, 249, 215, 0.55)';
      c.lineWidth = 1.6;
      c.beginPath();
      c.ellipse(0, 1.5, 14, 3.2, 0, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
    return;
  }

  // Floor magnetic suction vortex + rising heartbeat siphon ellipses
  if (alive) {
    const vg = c.createRadialGradient(0, 2, 1, 0, 2, 22);
    vg.addColorStop(0, 'rgba(56, 249, 215, 0.52)');
    vg.addColorStop(0.55, 'rgba(217, 70, 239, 0.24)');
    vg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = vg;
    c.beginPath();
    c.ellipse(0, 2, 22, 5.2, 0, 0, Math.PI * 2);
    c.fill();

    for (let i = 0; i < 2; i++) {
      const ph = (t * 1.4 + i * 0.5) % 1;
      const ry = 2 - ph * 12;
      c.strokeStyle = ph < 0.5 ? `rgba(56, 249, 215, ${(1 - ph) * 0.6})` : `rgba(232, 121, 249, ${(1 - ph) * 0.6})`;
      c.lineWidth = 1.2;
      c.beginPath();
      c.ellipse(0, ry, 15 * (1 - ph * 0.45), 3.2 * (1 - ph * 0.4), 0, 0, Math.PI * 2);
      c.stroke();
    }
  }

  // Recessed dark inner gyro-core
  c.beginPath();
  c.ellipse(0, -10, 17, 9, 0, 0, Math.PI * 2);
  c.fillStyle = '#090c18';
  c.fill();

  // Swelling translucent violet-magenta dorsal energy bladder (behind upper carapace rim)
  c.save();
  c.translate(-6.5, -18.5);
  c.rotate(-0.26);
  const bg = c.createRadialGradient(-2, -1.5, 1, 0, 0, 12 * swell);
  bg.addColorStop(0, '#fdf4ff');
  bg.addColorStop(0.32, '#e879f9');
  bg.addColorStop(0.75, '#9333ea');
  bg.addColorStop(1, '#3b0764');
  c.fillStyle = bg;
  c.beginPath();
  c.ellipse(0, 0, 10.5 * swell, 6.2 * swell, 0, 0, Math.PI * 2);
  c.fill();
  // Glass dome crescent specular highlight
  c.strokeStyle = 'rgba(255, 255, 255, 0.58)';
  c.lineWidth = 1.25;
  c.beginPath();
  c.ellipse(-1.5, -1.8, 6.4 * swell, 2.5 * swell, 0, Math.PI * 1.1, Math.PI * 1.85);
  c.stroke();
  c.restore();

  // Lower flat-bellied limpet skirt
  c.beginPath();
  c.moveTo(-21, -4.5);
  c.quadraticCurveTo(0, -2.5, 21.5, -5);
  c.lineTo(18, -9.5);
  c.lineTo(-18, -9.5);
  c.closePath();
  c.fillStyle = titaniumGrad(c, -21, -10, 21, -3, hitFlash);
  c.fill();

  // Sweeping aerodynamic teardrop upper carapace
  c.beginPath();
  c.moveTo(-19.5, -8.5);
  c.bezierCurveTo(-15, -17, 2, -23.5, 18.5, -16);
  c.quadraticCurveTo(22.5, -13.5, 21, -7.5);
  c.quadraticCurveTo(4, -10.5, -19.5, -8.5);
  c.closePath();
  c.fillStyle = titaniumGrad(c, -18, -23, 21, -7, hitFlash);
  c.fill();
  applySkylightBevel(c, -12, -23, 16, -12, 0.18);
  c.strokeStyle = '#9bb6e8';
  c.lineWidth = 0.95;
  c.beginPath();
  c.moveTo(-10, -16.5);
  c.quadraticCurveTo(4, -22.2, 17, -16.2);
  c.stroke();

  // Flush angled nose slit visor
  c.save();
  c.translate(12.8, -13);
  c.rotate(0.28);
  roundRectPath(c, -5.2, -2.6, 10.4, 5.2, 2.4);
  c.fillStyle = '#050814';
  c.fill();
  c.fillStyle = '#e879f9';
  c.beginPath();
  c.arc(1.2, 0, 2.1, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(1.2, 0, 0.9, 0, Math.PI * 2);
  c.fill();
  c.restore();

  c.restore();
}

/* ============================================================================
   07. THE BLINKER — UNIT B-07 (3D Phase-Halo Dimensional Warper)
   ============================================================================ */
export function drawBlinkerB07(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  vulnTimer: number,
  alpha: number,
  isGhost: boolean,
  hitFlash: number,
  emissiveOnly = false
): void {
  const hover = Math.sin(t * 4.2) * 3;
  const vuln = vulnTimer > 0;
  const coreCol = vuln ? '#5eead4' : '#d946ef';
  const haloTilt = -0.22;

  c.save();
  c.translate(x, y + (isGhost ? 0 : hover));
  c.globalAlpha *= alpha;

  // Holographic wireframe diamond ghost destination
  if (isGhost) {
    c.strokeStyle = '#e879f9';
    c.lineWidth = 1.4;
    c.setLineDash([4, 4]);
    c.beginPath();
    c.moveTo(0, -26);
    c.lineTo(15, 0);
    c.lineTo(0, 26);
    c.lineTo(-15, 0);
    c.closePath();
    c.stroke();
    c.setLineDash([]);
    c.strokeStyle = 'rgba(94, 234, 212, 0.6)';
    c.beginPath();
    c.ellipse(0, 0, 25, 6.2, haloTilt, 0, Math.PI * 2);
    c.stroke();
    c.restore();
    return;
  }

  if (emissiveOnly) {
    // Phase halo + spindle core cleft + optic slit
    c.strokeStyle = coreCol;
    c.lineWidth = 2.4;
    c.beginPath();
    c.ellipse(0, 0, 27.5, 6.8, haloTilt, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = coreCol;
    c.beginPath();
    c.ellipse(0, 0, 11.5, 4.2, 0, 0, Math.PI * 2);
    c.fill();
    drawSmokedCyclopsOptic(c, 0, -9.5, 7.8, coreCol, t, { emissiveOnly: true });
    c.restore();
    return;
  }

  // Back half of 3D-sorted tilted phase halo
  c.save();
  c.rotate(haloTilt);
  c.strokeStyle = vuln ? 'rgba(94, 234, 212, 0.72)' : 'rgba(217, 70, 239, 0.65)';
  c.lineWidth = 2.1;
  c.beginPath();
  c.ellipse(0, 0, 27.5, 6.8, 0, Math.PI, Math.PI * 2);
  c.stroke();
  c.restore();

  // Recessed dark spindle core cleft
  c.beginPath();
  c.ellipse(0, 0, 12.5, 7.5, 0, 0, Math.PI * 2);
  c.fillStyle = '#070a15';
  c.fill();
  const cg = c.createRadialGradient(0, 0, 1, 0, 0, 12.5);
  cg.addColorStop(0, '#ffffff');
  cg.addColorStop(0.4, coreCol);
  cg.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = cg;
  c.beginPath();
  c.ellipse(0, 0, 12.5, 5.2, 0, 0, Math.PI * 2);
  c.fill();

  const split = vuln ? 3.5 : 0;

  // Upper tapered chevron crown shell (0, -28.5)
  c.beginPath();
  c.moveTo(0, -28.5 - split);
  c.lineTo(15.5, -6.5 - split);
  c.quadraticCurveTo(0, -2.5 - split, -15.5, -6.5 - split);
  c.closePath();
  c.fillStyle = titaniumGrad(c, -15, -29, 15, -3, hitFlash);
  c.fill();
  applySkylightBevel(c, -12, -29, 12, -10, 0.18);
  // Hairline center crease
  c.strokeStyle = 'rgba(4, 6, 12, 0.62)';
  c.lineWidth = 0.85;
  c.beginPath();
  c.moveTo(0, -27.5 - split);
  c.lineTo(0, -17 - split);
  c.stroke();
  c.strokeStyle = '#a2bdf0';
  c.lineWidth = 0.95;
  c.beginPath();
  c.moveTo(-14.2, -7.5 - split);
  c.lineTo(0, -28.2 - split);
  c.lineTo(14.2, -7.5 - split);
  c.stroke();

  // Lower needle-sharp pointed keel shell (0, +28.5)
  c.beginPath();
  c.moveTo(-13.5, 4.5 + split);
  c.quadraticCurveTo(0, 1.8 + split, 13.5, 4.5 + split);
  c.lineTo(0, 28.5 + split);
  c.closePath();
  c.fillStyle = titaniumGrad(c, -13, 2, 13, 28, hitFlash);
  c.fill();
  // Bounce glow from cleft onto upper rim of keel
  c.strokeStyle = vuln ? 'rgba(94, 234, 212, 0.55)' : 'rgba(217, 70, 239, 0.48)';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(-11.5, 4.6 + split);
  c.quadraticCurveTo(0, 2.2 + split, 11.5, 4.6 + split);
  c.stroke();

  // Recessed circular smoked-glass optic with VERTICAL SLIT WHITE PUPIL
  drawSmokedCyclopsOptic(c, 0, -9.5 - split, 7.8, coreCol, t, {
    blades: 6,
    squint: 0.1,
    verticalSlit: true,
    lockBrackets: vuln,
  });

  // Front half of 3D-sorted tilted phase halo + orbiting white phase node
  c.save();
  c.rotate(haloTilt);
  const hg = c.createLinearGradient(-27.5, 0, 27.5, 0);
  hg.addColorStop(0, '#5eead4');
  hg.addColorStop(0.5, coreCol);
  hg.addColorStop(1, '#5eead4');
  c.strokeStyle = hg;
  c.lineWidth = 2.2;
  c.beginPath();
  c.ellipse(0, 0, 27.5, 6.8, 0, 0, Math.PI);
  c.stroke();

  const orbA = t * 3.8;
  const ox = Math.cos(orbA) * 27.5;
  const oy = Math.sin(orbA) * 6.8;
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(ox, oy, 2.6, 0, Math.PI * 2);
  c.fill();
  c.restore();

  c.restore();
}

/* ============================================================================
   10. THE ALARM — UNIT A-10 (Bi-Rotor Acoustic Beacon)
   ============================================================================ */
export function drawAlarmA10(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  aimAngle: number,
  t: number,
  shellOpen: number,
  rotorAngle: number,
  state: string,
  hitFlash: number,
  emissiveOnly = false
): void {
  const isAlarm = state === 'alarm';
  const isLock = state === 'lock';
  const eyeCol = isAlarm ? '#38f9d7' : '#ff2a78';
  const open = clamp(shellOpen, 0, 12);
  const hover = Math.sin(t * 4) * 2.5;

  c.save();
  c.translate(x, y + hover);

  if (emissiveOnly) {
    // Twin tilted halo-rotors
    for (const s of [-1, 1]) {
      c.save();
      c.translate(s * 17, -18.5);
      c.rotate(s * 0.16);
      c.strokeStyle = '#38f9d7';
      c.lineWidth = 2.2;
      c.beginPath();
      c.ellipse(0, 0, 14.5, 3.8, 0, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
    // Exposed acoustic resonance chamber tuning rods
    if (open > 1.2) {
      c.fillStyle = '#38f9d7';
      c.fillRect(-10.5, -10, 2.2, 20);
      c.fillRect(8.3, -10, 2.2, 20);
    }
    drawSmokedCyclopsOptic(c, 0, 0, 8.4, eyeCol, t, { emissiveOnly: true });
    c.restore();
    return;
  }

  // Volumetric diagonal magenta-violet scanner cone
  if (!isAlarm) {
    c.save();
    c.rotate(aimAngle - Math.PI * 0.5);
    const cg = c.createLinearGradient(0, 6, 0, 145);
    cg.addColorStop(0, isLock ? 'rgba(255, 42, 120, 0.34)' : 'rgba(232, 121, 249, 0.18)');
    cg.addColorStop(0.7, isLock ? 'rgba(255, 42, 120, 0.08)' : 'rgba(192, 132, 252, 0.04)');
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = cg;
    c.beginPath();
    c.moveTo(-4, 6);
    c.lineTo(4, 6);
    c.lineTo(46, 148);
    c.lineTo(-46, 148);
    c.closePath();
    c.fill();
    c.restore();
  }

  // Twin counter-rotating tilted halo-rotors (back arcs + pylons)
  for (const s of [-1, 1]) {
    c.fillStyle = '#141b2e';
    c.beginPath();
    c.moveTo(s * 8, -11);
    c.lineTo(s * 17, -18.5);
    c.lineTo(s * 19.5, -17);
    c.lineTo(s * 11, -9);
    c.closePath();
    c.fill();

    c.save();
    c.translate(s * 17, -18.5);
    c.rotate(s * 0.16);
    // Dark metallic inner gimbal
    c.strokeStyle = '#202945';
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(0, 0, 9.2, 2.4, 0, 0, Math.PI * 2);
    c.stroke();
    // Spinning motion arcs
    const rA = rotorAngle * s;
    c.strokeStyle = 'rgba(56, 249, 215, 0.42)';
    c.lineWidth = 2.4;
    c.beginPath();
    c.ellipse(0, 0, 12.6, 3.2, 0, rA, rA + 1.3);
    c.stroke();
    c.beginPath();
    c.ellipse(0, 0, 12.6, 3.2, 0, rA + Math.PI, rA + Math.PI + 1.3);
    c.stroke();
    // Outer luminous mint-cyan halo
    c.strokeStyle = '#38f9d7';
    c.lineWidth = 1.8;
    c.beginPath();
    c.ellipse(0, 0, 14.5, 3.8, 0, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }

  // Dark hexagonal resonance chamber + twin vertical mint-cyan tuning rods
  c.beginPath();
  c.moveTo(-11, -14);
  c.lineTo(11, -14);
  c.lineTo(15.5, 0);
  c.lineTo(11, 14);
  c.lineTo(-11, 14);
  c.lineTo(-15.5, 0);
  c.closePath();
  c.fillStyle = '#070a15';
  c.fill();

  // Internal tuning rods glowing brightly when side shells open
  const rodAlpha = 0.35 + (open / 12) * 0.65;
  c.save();
  c.globalAlpha = rodAlpha;
  c.fillStyle = '#38f9d7';
  roundRectPath(c, -11.5, -10.5, 2.4, 21, 1.2);
  c.fill();
  roundRectPath(c, 9.1, -10.5, 2.4, 21, 1.2);
  c.fill();
  if (isAlarm) {
    const cg = c.createRadialGradient(0, 0, 2, 0, 0, 18);
    cg.addColorStop(0, 'rgba(56, 249, 215, 0.45)');
    cg.addColorStop(1, 'rgba(56, 249, 215, 0)');
    c.fillStyle = cg;
    c.beginPath();
    c.arc(0, 0, 18, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();

  // Dark ventral keel with downward status dot
  c.beginPath();
  c.moveTo(-8, 12);
  c.lineTo(8, 12);
  c.lineTo(3.5, 19);
  c.lineTo(-3.5, 19);
  c.closePath();
  c.fillStyle = titaniumGrad(c, 0, 11, 0, 20, hitFlash);
  c.fill();
  c.fillStyle = eyeCol;
  c.beginPath();
  c.arc(0, 16.5, 1.6, 0, Math.PI * 2);
  c.fill();

  // Twin split curved anodized left & right side shells cradling the central optic
  for (const s of [-1, 1]) {
    c.save();
    c.translate(s * open, 0);
    c.beginPath();
    c.moveTo(s * 2.5, -15.5);
    c.bezierCurveTo(s * 16.5, -15.5, s * 22, -6, s * 20.5, 5.5);
    c.bezierCurveTo(s * 18.5, 13.5, s * 11, 16, s * 3.5, 15.5);
    c.quadraticCurveTo(s * 10.5, 8.5, s * 10.5, 0);
    c.quadraticCurveTo(s * 10.5, -8.5, s * 2.5, -15.5);
    c.closePath();
    c.fillStyle = titaniumGrad(c, s * 2, -16, s * 21, 16, hitFlash);
    c.fill();
    applySkylightBevel(c, s * 4, -16, s * 18, -2, 0.16);
    c.strokeStyle = '#9db7eb';
    c.lineWidth = 0.95;
    c.beginPath();
    c.moveTo(s * 3.5, -15.2);
    c.quadraticCurveTo(s * 14, -14.8, s * 18.5, -8);
    c.stroke();
    c.restore();
  }

  // Recessed smoked-glass 6-blade Œil-Sonique
  drawSmokedCyclopsOptic(c, 0, 0, 8.4, eyeCol, t, {
    blades: 6,
    lookX: Math.cos(aimAngle) * 2.2,
    lookY: Math.sin(aimAngle) * 2.2,
    squint: isLock ? 0.34 : isAlarm ? 0.05 : 0.16,
    lockBrackets: isLock || isAlarm,
  });

  // Expanding inner sonic ring during alarm
  if (isAlarm) {
    const r = 10 + ((t * 36) % 16);
    c.strokeStyle = `rgba(56, 249, 215, ${1 - (r - 10) / 16})`;
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.stroke();
  }

  c.restore();
}

/* ============================================================================
   11. THE MAGNET — UNIT M-11 (True 3D Dual Orthogonal Gyroscopic Dipole)
   ============================================================================ */
function draw3DGyroRing(
  c: CanvasRenderingContext2D,
  radius: number,
  pitch: number,
  yaw: number,
  roll: number,
  color: string,
  frontHalf: boolean,
  beadPhase: number,
  emissiveOnly: boolean
): void {
  const steps = 40;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cr = Math.cos(roll), sr = Math.sin(roll);

  const project = (a: number) => {
    const x0 = Math.cos(a) * radius;
    const y0 = Math.sin(a) * radius;
    const z0 = 0;
    // Rotate X (pitch)
    const y1 = y0 * cp - z0 * sp;
    const z1 = y0 * sp + z0 * cp;
    // Rotate Y (yaw)
    const x2 = x0 * cy + z1 * sy;
    const z2 = -x0 * sy + z1 * cy;
    // Rotate Z (roll)
    const x3 = x2 * cr - y1 * sr;
    const y3 = x2 * sr + y1 * cr;
    return { x: x3, y: y3, z: z2 };
  };

  c.save();
  c.strokeStyle = color;
  c.lineWidth = emissiveOnly ? 2.4 : 1.75;
  c.globalAlpha = frontHalf ? 0.92 : 0.42;

  let drawing = false;
  c.beginPath();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const pt = project(a);
    const keep = frontHalf ? pt.z >= 0 : pt.z < 0;
    if (keep) {
      if (!drawing) {
        c.moveTo(pt.x, pt.y);
        drawing = true;
      } else {
        c.lineTo(pt.x, pt.y);
      }
    } else {
      drawing = false;
    }
  }
  c.stroke();

  // Traveling white energy bead
  const bPt = project(beadPhase);
  if (frontHalf ? bPt.z >= 0 : bPt.z < 0) {
    c.globalAlpha = 1;
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(bPt.x, bPt.y, emissiveOnly ? 3.2 : 2.5, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

export function drawMagnetM11(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  shellOpen: number,
  rotorAngle: number,
  ringAngle2: number,
  state: string,
  hitFlash: number,
  emissiveOnly = false
): void {
  const isAttract = state === 'attract';
  const isRepulse = state === 'repulse';
  const open = clamp(shellOpen, -4, 12);
  const ring1Col = isRepulse ? '#38f9d7' : '#ff2e93';
  const ring2Col = isAttract ? '#e879f9' : '#38f9d7';
  const eyeCol = isRepulse ? '#38f9d7' : isAttract ? '#ff2e93' : '#f472b6';

  c.save();
  c.translate(x, y);

  if (emissiveOnly) {
    draw3DGyroRing(c, 31.5, 1.05, rotorAngle, 0.38, ring1Col, false, t * 4.5, true);
    draw3DGyroRing(c, 28.5, 1.12, ringAngle2, -0.78, ring2Col, false, -t * 3.8, true);
    draw3DGyroRing(c, 31.5, 1.05, rotorAngle, 0.38, ring1Col, true, t * 4.5, true);
    draw3DGyroRing(c, 28.5, 1.12, ringAngle2, -0.78, ring2Col, true, -t * 3.8, true);
    if (isRepulse || open > 3) {
      c.fillStyle = '#38f9d7';
      c.beginPath();
      c.arc(0, 0, 12, 0, Math.PI * 2);
      c.fill();
    }
    drawSmokedCyclopsOptic(c, 0, 0, 9.4, eyeCol, t, { emissiveOnly: true });
    c.restore();
    return;
  }

  // Curved inward magenta flux ribbons during Attraction
  if (isAttract) {
    c.save();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + t * 1.4;
      const ph = (t * 2.2 + i * 0.27) % 1;
      const rOuter = 66 - ph * 42;
      const rInner = Math.max(18, rOuter - 20);
      c.strokeStyle = `rgba(255, 46, 147, ${(1 - ph) * 0.72})`;
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(Math.cos(a) * rOuter, Math.sin(a) * rOuter);
      c.quadraticCurveTo(
        Math.cos(a + 0.35) * ((rOuter + rInner) * 0.5),
        Math.sin(a + 0.35) * ((rOuter + rInner) * 0.5),
        Math.cos(a + 0.15) * rInner,
        Math.sin(a + 0.15) * rInner
      );
      c.stroke();
    }
    c.restore();
  }

  // Back halves of BOTH 3D orthogonal gyroscopic rings
  draw3DGyroRing(c, 31.5, 1.05, rotorAngle, 0.38, ring1Col, false, t * 4.5, false);
  draw3DGyroRing(c, 28.5, 1.12, ringAngle2, -0.78, ring2Col, false, -t * 3.8, false);

  // Recessed spherical dark dipole chamber (r = 17.5)
  c.fillStyle = '#070a15';
  c.beginPath();
  c.arc(0, 0, 17.5, 0, Math.PI * 2);
  c.fill();

  // Internal vertical core filament + arched mint-cyan dipole filaments when shells open
  const openAmt = clamp((open + 2) / 14, 0, 1);
  if (openAmt > 0.15) {
    const cg = c.createRadialGradient(0, 0, 2, 0, 0, 17);
    cg.addColorStop(0, `rgba(56, 249, 215, ${0.55 * openAmt})`);
    cg.addColorStop(1, 'rgba(56, 249, 215, 0)');
    c.fillStyle = cg;
    c.beginPath();
    c.arc(0, 0, 17, 0, Math.PI * 2);
    c.fill();

    c.strokeStyle = `rgba(56, 249, 215, ${0.85 * openAmt})`;
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(0, -15);
    c.lineTo(0, 15);
    c.stroke();
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(0, -13);
      c.quadraticCurveTo(s * (9 + open * 0.5), 0, 0, 13);
      c.stroke();
    }
  }

  // Two floating curved LEFT & RIGHT crescent polar shells (r = 24)
  for (const s of [-1, 1]) {
    c.save();
    c.translate(s * open, 0);
    c.beginPath();
    if (s === -1) {
      c.arc(0, 0, 23.5, Math.PI * 0.58, Math.PI * 1.42);
      c.arc(3.5, 0, 15.5, Math.PI * 1.38, Math.PI * 0.62, true);
    } else {
      c.arc(0, 0, 23.5, -Math.PI * 0.42, Math.PI * 0.42);
      c.arc(-3.5, 0, 15.5, Math.PI * 0.38, -Math.PI * 0.38, true);
    }
    c.closePath();
    c.fillStyle = titaniumGrad(c, s * 5, -23, s * 24, 23, hitFlash);
    c.fill();
    applySkylightBevel(c, s * 4, -24, s * 22, -4, 0.16);

    // Cool top rim-light on crescent
    c.strokeStyle = '#9bb6e8';
    c.lineWidth = 0.95;
    c.beginPath();
    if (s === -1) c.arc(0, 0, 23.2, Math.PI * 1.05, Math.PI * 1.4);
    else c.arc(0, 0, 23.2, -Math.PI * 0.4, -Math.PI * 0.05);
    c.stroke();

    // Single fine outer polar accent slit
    c.strokeStyle = s === -1 ? '#ff2e93' : '#38f9d7';
    c.lineWidth = 1.4;
    c.beginPath();
    if (s === -1) c.arc(0, 0, 19.6, Math.PI * 0.82, Math.PI * 1.18);
    else c.arc(0, 0, 19.6, -Math.PI * 0.18, Math.PI * 0.18);
    c.stroke();
    c.restore();
  }

  // Recessed smoked-glass 6-blade dipole optic
  drawSmokedCyclopsOptic(c, 0, 0, 9.4, eyeCol, t, {
    blades: 6,
    squint: isAttract ? 0.32 : isRepulse ? 0.04 : 0.14,
    lockBrackets: isAttract || isRepulse,
  });

  // Front halves of BOTH 3D orthogonal gyroscopic rings
  draw3DGyroRing(c, 31.5, 1.05, rotorAngle, 0.38, ring1Col, true, t * 4.5, false);
  draw3DGyroRing(c, 28.5, 1.12, ringAngle2, -0.78, ring2Col, true, -t * 3.8, false);

  c.restore();
}

/* ============================================================================
   12. THE MANTA — UNIT H-12 (Basin Hunter · Single Continuous Fluid Ribbon)
   ============================================================================ */
export function drawMantaH12(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  t: number,
  wingSpread: number,
  state: string,
  spine: Point2D[],
  breachTarget: { x: number; y: number; startX: number; startY: number } | null,
  hitFlash: number,
  emissiveOnly = false
): void {
  const isCooling = state === 'cooling';
  const isLock = state === 'lock';
  const eyeCol = isCooling ? '#38f9d7' : '#ff2e97';
  const spread = clamp(wingSpread, -4, 12);

  // World-space parabolic dashed breach preview arc (drawn before local transform)
  if (!emissiveOnly && isLock && breachTarget) {
    c.save();
    c.strokeStyle = '#ff2e97';
    c.globalAlpha = 0.72;
    c.lineWidth = 1.6;
    c.setLineDash([6, 6]);
    c.lineDashOffset = -t * 58;
    const midX = (breachTarget.startX + breachTarget.x) * 0.5;
    const apexY = Math.min(breachTarget.startY, breachTarget.y) - 90;
    c.beginPath();
    c.moveTo(breachTarget.startX, breachTarget.startY);
    c.quadraticCurveTo(midX, apexY, breachTarget.x, breachTarget.y);
    c.stroke();
    c.setLineDash([]);
    // Target diamond
    c.translate(breachTarget.x, breachTarget.y);
    c.rotate(Math.PI / 4);
    c.strokeRect(-5, -5, 10, 10);
    c.restore();
  }

  // World-space single continuous tapered Bézier fluid ribbon tail (zero stacked circles!)
  if (spine.length >= 2) {
    drawTaperedRibbon(
      c,
      spine,
      5.2,
      0.8,
      isCooling ? 'rgba(56, 249, 215, 0.85)' : 'rgba(232, 121, 249, 0.82)',
      isCooling ? 'rgba(56, 249, 215, 0.42)' : 'rgba(139, 92, 246, 0.44)',
      'rgba(56, 249, 215, 0)',
      emissiveOnly ? 0.75 : 0.88
    );
  }

  c.save();
  c.translate(x, y);
  c.scale(facing, 1);

  if (emissiveOnly) {
    if (isCooling || spread > 3) {
      c.fillStyle = '#38f9d7';
      c.beginPath();
      c.ellipse(-2, 0, 12, 4.5 + spread * 0.35, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = eyeCol;
    c.beginPath();
    c.arc(12.5, 0, 3.8, 0, Math.PI * 2);
    c.fill();
    c.restore();
    return;
  }

  // Internal hydro-thermal core chamber (glows mint-cyan veins when wings spread open!)
  c.beginPath();
  c.ellipse(-2, 0, 14, 7.5 + Math.max(0, spread) * 0.45, 0, 0, Math.PI * 2);
  c.fillStyle = '#070a15';
  c.fill();
  if (isCooling || spread > 2) {
    const cg = c.createRadialGradient(-2, 0, 1, -2, 0, 15);
    cg.addColorStop(0, '#ffffff');
    cg.addColorStop(0.4, '#38f9d7');
    cg.addColorStop(1, 'rgba(56, 249, 215, 0)');
    c.fillStyle = cg;
    c.beginPath();
    c.ellipse(-2, 0, 14, 6 + spread * 0.4, 0, 0, Math.PI * 2);
    c.fill();
  }

  // Two floating swept-back curved delta wings
  for (const s of [-1, 1]) {
    c.save();
    c.translate(0, s * (4.2 + spread));
    c.beginPath();
    c.moveTo(15, s * 1);
    c.bezierCurveTo(4, s * 12, -10, s * 16.5, -23, s * 14.5);
    c.lineTo(-14, s * 4.5);
    c.quadraticCurveTo(0, s * 2, 15, s * 1);
    c.closePath();
    c.fillStyle = titaniumGrad(c, -22, s * 16, 15, 0, hitFlash);
    c.fill();
    if (s === -1) {
      applySkylightBevel(c, -20, -16, 14, -2, 0.16);
      c.strokeStyle = '#9bb6e8';
      c.lineWidth = 0.95;
      c.beginPath();
      c.moveTo(-21, -14.2);
      c.quadraticCurveTo(-2, -14, 14, -1.5);
      c.stroke();
    }
    // Wing-vein micro slit
    c.strokeStyle = isCooling ? '#38f9d7' : 'rgba(232, 121, 249, 0.72)';
    c.lineWidth = 1.25;
    c.beginPath();
    c.moveTo(4, s * 5.2);
    c.lineTo(-13, s * 10.5);
    c.stroke();
    c.restore();
  }

  // Streamlined anodized central hydro-fuselage (x = +24 nose to -17.5 tail)
  c.beginPath();
  c.moveTo(24, 0);
  c.bezierCurveTo(18, -8.8, -2, -9.8, -17.5, -3.5);
  c.lineTo(-14, 0);
  c.lineTo(-17.5, 3.5);
  c.bezierCurveTo(-2, 9.8, 18, 8.8, 24, 0);
  c.closePath();
  c.fillStyle = titaniumGrad(c, -17, -10, 24, 10, hitFlash);
  c.fill();
  applySkylightBevel(c, -12, -10, 22, 0, 0.18);
  c.strokeStyle = '#a2bdf0';
  c.lineWidth = 0.95;
  c.beginPath();
  c.moveTo(-13, -5.2);
  c.quadraticCurveTo(6, -9.2, 22.5, -1);
  c.stroke();

  // Flush recessed nose smoked-glass visor
  roundRectPath(c, 4.6, -4.2, 14.8, 8.4, 4);
  c.fillStyle = '#050814';
  c.fill();
  c.save();
  roundRectPath(c, 4.6, -4.2, 14.8, 8.4, 4);
  c.clip();
  drawSmokedCyclopsOptic(c, 12.2, 0, 4.1, eyeCol, t, { blades: 6, squint: 0.12 });
  // Diagonal glass slash
  c.strokeStyle = 'rgba(225, 245, 255, 0.36)';
  c.lineWidth = 1.1;
  c.beginPath();
  c.moveTo(7, -3.5);
  c.lineTo(10.5, 3.5);
  c.stroke();
  c.restore();

  c.restore();
}

/* ============================================================================
   13. THE CUTTER — UNIT C-13 (Faucheur de Surface · 3 Floating Plasma Blades)
   ============================================================================ */
export function drawCutterC13(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  surface: 1 | -1,
  t: number,
  state: string,
  bladeAngle: number,
  bladeSpread: number,
  shellOpen: number,
  ribbon: Point2D[],
  slashTarget: { x: number; y: number } | null,
  hitFlash: number,
  emissiveOnly = false
): void {
  const isArm = state === 'arm';
  const isSlash = state === 'slash';
  const isOverheat = state === 'overheat';
  const eyeCol = isOverheat ? '#38f9d7' : isSlash || isArm ? '#ff2e97' : '#e879f9';
  const open = clamp(shellOpen, 0, 9);
  const spread = clamp(bladeSpread, -3, 12);
  const hover = Math.sin(t * 5.2) * 2 * surface;

  // World-space dashed laser cut-line during ARM
  if (isArm && slashTarget) {
    c.save();
    c.strokeStyle = '#ff2e97';
    c.globalAlpha = emissiveOnly ? 0.72 : 0.82;
    c.lineWidth = emissiveOnly ? 2.4 : 1.5;
    c.setLineDash([8, 6]);
    c.lineDashOffset = -t * 84;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(slashTarget.x, slashTarget.y);
    c.stroke();
    c.setLineDash([]);
    // Impact diamond
    c.translate(slashTarget.x, slashTarget.y);
    c.rotate(Math.PI / 4);
    c.strokeRect(-5.5, -5.5, 11, 11);
    c.restore();
  }

  // World-space continuous tapered magenta-white plasma ribbon trail during SLASH
  if (ribbon.length >= 2) {
    drawTaperedRibbon(
      c,
      ribbon,
      11,
      1.2,
      'rgba(255, 255, 255, 0.9)',
      'rgba(255, 46, 151, 0.72)',
      'rgba(232, 121, 249, 0)',
      emissiveOnly ? 0.85 : 0.78
    );
  }

  c.save();
  c.translate(x, y + hover);

  // Helper for the 3 floating detached curved titanium plasma blades
  const drawBlades = (onlyBevel: boolean) => {
    const rIn = 17.8 + spread;
    const rOut = 23.2 + spread;
    c.save();
    c.rotate(bladeAngle);

    // High-speed spin blur ring during arm / slash
    if (isArm || isSlash) {
      c.strokeStyle = isSlash ? 'rgba(255, 46, 151, 0.55)' : 'rgba(232, 121, 249, 0.34)';
      c.lineWidth = isSlash ? 4.5 : 2.6;
      c.beginPath();
      c.arc(0, 0, rOut - 1.2, 0, Math.PI * 2);
      c.stroke();
    }

    for (let i = 0; i < 3; i++) {
      const a0 = (i * Math.PI * 2) / 3;
      const a1 = a0 + 1.22;
      if (!onlyBevel) {
        c.beginPath();
        c.arc(0, 0, rOut, a0, a1);
        c.arc(0, 0, rIn, a1 - 0.16, a0 + 0.08, true);
        c.closePath();
        c.fillStyle = titaniumGrad(c, -rOut, -rOut, rOut, rOut, hitFlash);
        c.fill();
      }
      // Razor outer magenta-white plasma cutting bevel
      c.strokeStyle = isOverheat ? '#38f9d7' : '#ff2e97';
      c.lineWidth = onlyBevel ? 3 : 2.2;
      c.beginPath();
      c.arc(0, 0, rOut, a0 + 0.04, a1);
      c.stroke();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 0.95;
      c.beginPath();
      c.arc(0, 0, rOut + 0.3, a0 + 0.25, a1 - 0.05);
      c.stroke();
    }
    c.restore();
  };

  if (emissiveOnly) {
    drawBlades(true);
    if (isOverheat || open > 1.5) {
      c.strokeStyle = '#38f9d7';
      c.lineWidth = 2.8;
      c.beginPath();
      c.arc(0, 0, 12.2, -0.8, 0.8);
      c.stroke();
      c.beginPath();
      c.arc(0, 0, 12.2, Math.PI - 0.8, Math.PI + 0.8);
      c.stroke();
    }
    drawSmokedCyclopsOptic(c, 0, 0, 8.4, eyeCol, t, { horizontalGlare: true, emissiveOnly: true });
    c.restore();
    return;
  }

  // Elliptical surface hover cushion (floor surface=1 or ceiling surface=-1)
  const cushY = surface * 24 - hover;
  const cg = c.createRadialGradient(0, cushY, 1, 0, cushY, 22);
  cg.addColorStop(0, isOverheat ? 'rgba(56, 249, 215, 0.56)' : 'rgba(255, 46, 151, 0.54)');
  cg.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = cg;
  c.beginPath();
  c.ellipse(0, cushY, 22, 4.4, 0, 0, Math.PI * 2);
  c.fill();

  // 3 detached floating curved titanium plasma blades
  drawBlades(false);

  // Recessed dark cooling chamber (r = 13.5) with twin curved mint-cyan heat-exchanger arcs
  c.fillStyle = '#070a15';
  c.beginPath();
  c.arc(0, 0, 13.5, 0, Math.PI * 2);
  c.fill();
  if (isOverheat || open > 1) {
    const heatG = c.createRadialGradient(0, 0, 1, 0, 0, 15);
    heatG.addColorStop(0, 'rgba(56, 249, 215, 0.55)');
    heatG.addColorStop(1, 'rgba(56, 249, 215, 0)');
    c.fillStyle = heatG;
    c.beginPath();
    c.arc(0, 0, 15, 0, Math.PI * 2);
    c.fill();

    c.strokeStyle = '#38f9d7';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, 11.8, -0.78, 0.78);
    c.stroke();
    c.beginPath();
    c.arc(0, 0, 11.8, Math.PI - 0.78, Math.PI + 0.78);
    c.stroke();
  }

  // 2 split chamfered crescent/hex hub half-shells (±open in overheat)
  for (const s of [-1, 1]) {
    c.save();
    c.translate(0, s * open);
    c.beginPath();
    c.moveTo(-14.5, s * 2);
    c.lineTo(-10.5, s * 13.5);
    c.lineTo(10.5, s * 13.5);
    c.lineTo(14.5, s * 2);
    c.quadraticCurveTo(0, s * 5.8, -14.5, s * 2);
    c.closePath();
    c.fillStyle = titaniumGrad(c, -14, -14, 14, 14, hitFlash);
    c.fill();
    if (s === -1) {
      applySkylightBevel(c, -12, -14, 12, -2, 0.18);
      c.strokeStyle = '#9bb6e8';
      c.lineWidth = 0.95;
      c.beginPath();
      c.moveTo(-10.5, -13.3);
      c.lineTo(10.5, -13.3);
      c.stroke();
    }
    c.restore();
  }

  // Recessed smoked-glass 6-blade cyclops optic with horizontal razor glare slit
  drawSmokedCyclopsOptic(c, 0, 0, 8.4, eyeCol, t, {
    blades: 6,
    squint: isArm || isSlash ? 0.36 : isOverheat ? 0.04 : 0.16,
    horizontalGlare: true,
    lockBrackets: isArm || isSlash,
  });

  c.restore();
}

/* ============================================================================
   14. THE LENS — UNIT L-14 (Prisme Réfracteur · Mirror-Shards & Bounce Laser)
   ============================================================================ */
export function drawLensL14(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: number,
  state: string,
  shellOpen: number,
  mirrors: MirrorShardState[],
  beamSegments: BeamSegment[],
  hitFlash: number,
  emissiveOnly = false,
  aimLocked = false
): void {
  const isAlign = state === 'align';
  const isFire = state === 'fire';
  const isOverheat = state === 'overheat';
  const open = clamp(shellOpen, 0, 11);
  const eyeCol = isOverheat ? '#38f9d7' : '#ff2e97';
  const hover = Math.sin(t * 3.1) * 3.2;

  // World-space multi-bounce sightlines (align) or continuous white-core magenta refracted beam (fire)
  if ((isAlign || isFire) && beamSegments.length > 0) {
    c.save();
    if (isAlign) {
      const lockPulse = 0.65 + 0.35 * Math.sin(t * 36);
      c.strokeStyle = aimLocked ? '#ffffff' : '#ff2e97';
      c.globalAlpha = emissiveOnly ? (aimLocked ? 0.92 : 0.6) : aimLocked ? 0.72 + lockPulse * 0.26 : 0.72;
      c.lineWidth = aimLocked ? (emissiveOnly ? 3.2 : 2.2) : emissiveOnly ? 2 : 1.3;
      if (!aimLocked) {
        c.setLineDash([7, 6]);
        c.lineDashOffset = -t * 68;
      }
      c.beginPath();
      for (const seg of beamSegments) {
        c.moveTo(seg.x1, seg.y1);
        c.lineTo(seg.x2, seg.y2);
      }
      c.stroke();
      if (aimLocked) {
        c.strokeStyle = '#ff2e97';
        c.globalAlpha = 0.55 * lockPulse;
        c.lineWidth = 6.0;
        c.stroke();
      }
      c.setLineDash([]);
      // Bounce node diamonds
      for (let i = 0; i < beamSegments.length; i++) {
        const seg = beamSegments[i];
        c.save();
        c.translate(seg.x2, seg.y2);
        c.rotate(Math.PI / 4);
        c.strokeStyle = aimLocked ? '#ffffff' : i < beamSegments.length - 1 ? '#67f2e8' : '#ff2e97';
        const r = aimLocked ? 5.8 : 4.5;
        c.strokeRect(-r, -r, r * 2, r * 2);
        c.restore();
      }
    } else if (isFire) {
      // Wide outer magenta halo
      c.strokeStyle = 'rgba(255, 46, 151, 0.52)';
      c.lineWidth = emissiveOnly ? 14 : 11;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      for (const seg of beamSegments) {
        c.moveTo(seg.x1, seg.y1);
        c.lineTo(seg.x2, seg.y2);
      }
      c.stroke();

      // Vibrant plasma mid-core
      c.strokeStyle = '#ff3ea5';
      c.lineWidth = 5.2;
      c.stroke();

      // Crisp pure white optical core
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2.1;
      c.stroke();

      // 4-point optical star flares at crystal + mirrors + impact!
      drawOpticalStarFlare(c, beamSegments[0].x1, beamSegments[0].y1, 12, '#ff2e97', 0.95);
      for (let i = 0; i < beamSegments.length; i++) {
        const seg = beamSegments[i];
        drawOpticalStarFlare(
          c,
          seg.x2,
          seg.y2,
          i === beamSegments.length - 1 ? 15 : 11,
          i === beamSegments.length - 1 ? '#ff2e97' : '#67f2e8',
          0.92
        );
      }
    }
    c.restore();
  }

  // World-space 2 orbiting beveled titanium/cyan mirror-shards
  for (const m of mirrors) {
    c.save();
    c.translate(m.x, m.y);
    c.rotate(m.rot);
    if (emissiveOnly) {
      c.strokeStyle = m.locked || isFire ? '#67f2e8' : 'rgba(103, 242, 232, 0.72)';
      c.lineWidth = 2.6;
      c.beginPath();
      c.moveTo(-11.5, -1.6);
      c.lineTo(11.5, -1.6);
      c.stroke();
    } else {
      // Titanium backing wedge
      c.beginPath();
      c.moveTo(-12, -1);
      c.lineTo(12, -1);
      c.lineTo(8.5, 4.8);
      c.lineTo(-8.5, 4.8);
      c.closePath();
      c.fillStyle = titaniumGrad(c, -12, -1, 12, 5, 0);
      c.fill();
      // Bright #67f2e8 reflective mirror face
      c.strokeStyle = '#67f2e8';
      c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(-11.5, -1.5);
      c.lineTo(11.5, -1.5);
      c.stroke();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 0.9;
      c.beginPath();
      c.moveTo(-9, -1.8);
      c.lineTo(9, -1.8);
      c.stroke();
      // Lock-on diamond bracket when aligned
      if (m.locked || isAlign || isFire) {
        c.strokeStyle = 'rgba(103, 242, 232, 0.7)';
        c.lineWidth = 1;
        c.strokeRect(-14, -5.5, 28, 12);
      }
    }
    c.restore();
  }

  // Central Obelisk Body
  c.save();
  c.translate(x, y + hover);

  if (emissiveOnly) {
    if (isOverheat || open > 1.5) {
      c.fillStyle = '#38f9d7';
      c.fillRect(-2.2, -19, 4.4, 38);
      c.fillRect(-8.5, -12, 2, 24);
      c.fillRect(6.5, -12, 2, 24);
    }
    drawSmokedCyclopsOptic(c, 0, 0, 8.8, eyeCol, t, { emissiveOnly: true });
    // Floating focal crystal glow
    c.fillStyle = isOverheat ? '#38f9d7' : '#ffffff';
    c.beginPath();
    c.moveTo(0, -6.5);
    c.lineTo(3.8, 0);
    c.lineTo(0, 6.5);
    c.lineTo(-3.8, 0);
    c.closePath();
    c.fill();
    c.restore();
    return;
  }

  // Internal prismatic mint-cyan cooling chamber
  c.beginPath();
  c.moveTo(0, -23);
  c.lineTo(13, -10);
  c.lineTo(13, 10);
  c.lineTo(0, 23);
  c.lineTo(-13, 10);
  c.lineTo(-13, -10);
  c.closePath();
  c.fillStyle = '#070a15';
  c.fill();

  const coolGlow = isOverheat ? 1 : clamp(open / 11, 0, 1);
  if (coolGlow > 0.12) {
    const cg = c.createRadialGradient(0, 0, 1, 0, 0, 20);
    cg.addColorStop(0, `rgba(56, 249, 215, ${0.65 * coolGlow})`);
    cg.addColorStop(1, 'rgba(56, 249, 215, 0)');
    c.fillStyle = cg;
    c.beginPath();
    c.arc(0, 0, 20, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = `rgba(56, 249, 215, ${0.92 * coolGlow})`;
    roundRectPath(c, -2, -18, 4, 36, 2);
    c.fill();
    roundRectPath(c, -8.5, -11, 2, 22, 1);
    c.fill();
    roundRectPath(c, 6.5, -11, 2, 22, 1);
    c.fill();
  }

  // 2 vertical tapered crescent/obelisk half-shells (~42x54)
  for (const s of [-1, 1]) {
    c.save();
    c.translate(s * open, 0);
    c.beginPath();
    c.moveTo(s * 1.5, -27);
    c.lineTo(s * 15.5, -15);
    c.lineTo(s * 20.5, 0);
    c.lineTo(s * 15.5, 15);
    c.lineTo(s * 1.5, 27);
    c.quadraticCurveTo(s * 10.5, 12, s * 10.5, 0);
    c.quadraticCurveTo(s * 10.5, -12, s * 1.5, -27);
    c.closePath();
    c.fillStyle = titaniumGrad(c, s * 2, -27, s * 20, 27, hitFlash);
    c.fill();
    applySkylightBevel(c, s * 2, -27, s * 18, -4, 0.18);

    // Hairline chamfer fold
    c.strokeStyle = 'rgba(4, 6, 12, 0.65)';
    c.lineWidth = 0.85;
    c.beginPath();
    c.moveTo(s * 15, -14.5);
    c.lineTo(s * 15, 14.5);
    c.stroke();

    // Cool top rim-light
    c.strokeStyle = '#9bb6e8';
    c.lineWidth = 0.95;
    c.beginPath();
    c.moveTo(s * 2, -26.6);
    c.lineTo(s * 15.5, -15);
    c.stroke();
    c.restore();
  }

  // Recessed concave smoked-glass 6-blade oculus
  drawSmokedCyclopsOptic(c, 0, 0, 8.8, eyeCol, t, {
    blades: 6,
    squint: isAlign || isFire ? 0.28 : 0.1,
    lockBrackets: isAlign || isFire,
  });

  // Floating translucent glass diamond focal crystal in center of oculus
  c.save();
  const cPulse = 1 + Math.sin(t * 7) * 0.08;
  c.scale(cPulse, cPulse);
  const dg = c.createLinearGradient(-3.8, -6.4, 3.8, 6.4);
  dg.addColorStop(0, '#ffffff');
  dg.addColorStop(0.45, isOverheat ? '#38f9d7' : '#a5f3fc');
  dg.addColorStop(1, isOverheat ? '#0ea5e9' : '#e879f9');
  c.fillStyle = dg;
  c.globalAlpha = 0.88;
  c.beginPath();
  c.moveTo(0, -6.4);
  c.lineTo(3.8, 0);
  c.lineTo(0, 6.4);
  c.lineTo(-3.8, 0);
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(255, 255, 255, 0.82)';
  c.lineWidth = 0.8;
  c.stroke();
  c.restore();

  c.restore();
}

/* ============================================================================
   15. THE COIL — UNIT W-15 (Harpon Serpentine · 5 Detached Floating Chevrons)
   ============================================================================ */
export function drawCoilW15(
  c: CanvasRenderingContext2D,
  segs: CoilSegmentState[],
  t: number,
  state: string,
  ribbon: Point2D[],
  strikeTarget: Point2D | null,
  hitFlash: number,
  emissiveOnly = false,
  aimLocked = false
): void {
  if (segs.length === 0) return;
  const isCoil = state === 'coil';
  const isStrike = state === 'strike';
  const isAnchored = state === 'anchored';
  const spineCol = isAnchored ? '#38f9d7' : isCoil || isStrike ? '#ff2e97' : '#c06cff';

  // World-space dotted magenta harpoon lock laser during COIL (snaps solid white/magenta when HARD LOCKED!)
  if (isCoil && strikeTarget) {
    c.save();
    const lockPulse = 0.65 + 0.35 * Math.sin(t * 38);
    if (aimLocked) {
      c.strokeStyle = `rgba(255, 46, 151, ${0.42 + lockPulse * 0.32})`;
      c.lineWidth = emissiveOnly ? 6.5 : 5.2;
      c.beginPath();
      c.moveTo(segs[0].x, segs[0].y);
      c.lineTo(strikeTarget.x, strikeTarget.y);
      c.stroke();

      c.strokeStyle = '#ffffff';
      c.globalAlpha = 0.94;
      c.lineWidth = emissiveOnly ? 2.2 : 1.7;
      c.beginPath();
      c.moveTo(segs[0].x, segs[0].y);
      c.lineTo(strikeTarget.x, strikeTarget.y);
      c.stroke();
    } else {
      c.strokeStyle = '#ff2e97';
      c.globalAlpha = emissiveOnly ? 0.65 : 0.78;
      c.lineWidth = emissiveOnly ? 2.2 : 1.4;
      c.setLineDash([5, 6]);
      c.lineDashOffset = -t * 78;
      c.beginPath();
      c.moveTo(segs[0].x, segs[0].y);
      c.lineTo(strikeTarget.x, strikeTarget.y);
      c.stroke();
      c.setLineDash([]);
    }
    c.translate(strikeTarget.x, strikeTarget.y);
    c.rotate(Math.PI / 4);
    c.strokeStyle = aimLocked ? '#ffffff' : '#ff2e97';
    c.lineWidth = aimLocked ? 2.0 : 1.4;
    const sz = aimLocked ? 6.5 : 5;
    c.strokeRect(-sz, -sz, sz * 2, sz * 2);
    c.restore();
  }

  // World-space continuous tapered wake ribbon during STRIKE
  if (ribbon.length >= 2) {
    drawTaperedRibbon(
      c,
      ribbon,
      8.5,
      1,
      'rgba(255, 255, 255, 0.85)',
      'rgba(255, 46, 151, 0.68)',
      'rgba(192, 108, 255, 0)',
      emissiveOnly ? 0.8 : 0.72
    );
  }

  // Continuous Catmull-Rom Cubic-Bézier spine energy filament threading all 5 segments
  if (segs.length >= 2) {
    c.save();
    c.beginPath();
    c.moveTo(segs[0].x, segs[0].y);
    for (let i = 0; i < segs.length - 1; i++) {
      const p0 = segs[Math.max(0, i - 1)];
      const p1 = segs[i];
      const p2 = segs[i + 1];
      const p3 = segs[Math.min(segs.length - 1, i + 2)];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      c.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
    }
    c.strokeStyle = spineCol;
    c.lineWidth = emissiveOnly ? 5.2 : 3.6;
    c.lineCap = 'round';
    c.stroke();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 1.25;
    c.stroke();

    // 4 articulation bead nodes between segments
    for (let i = 0; i < segs.length - 1; i++) {
      const mx = (segs[i].x + segs[i + 1].x) * 0.5;
      const my = (segs[i].y + segs[i + 1].y) * 0.5;
      c.fillStyle = isAnchored || i >= 2 ? '#38f9d7' : spineCol;
      c.beginPath();
      c.arc(mx, my, emissiveOnly ? 3.5 : 2.7, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(mx, my, 1.1, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  // Draw 5 detached floating chevron armor segments TAIL -> PROW (index 4 down to 0)
  for (let i = segs.length - 1; i >= 0; i--) {
    const seg = segs[i];
    c.save();
    c.translate(seg.x, seg.y);
    c.rotate(seg.ang);

    if (i === segs.length - 1) {
      // Segment 4: Slim diamond tail stabilizer (ALWAYS mint-cyan critical weakpoint glow!)
      if (emissiveOnly) {
        c.fillStyle = '#38f9d7';
        c.beginPath();
        c.moveTo(8, 0);
        c.lineTo(0, -4);
        c.lineTo(-10, 0);
        c.lineTo(0, 4);
        c.closePath();
        c.fill();
      } else {
        c.beginPath();
        c.moveTo(9, 0);
        c.lineTo(0, -5.5);
        c.lineTo(-13, 0);
        c.lineTo(0, 5.5);
        c.closePath();
        c.fillStyle = titaniumGrad(c, -13, -5.5, 9, 5.5, hitFlash);
        c.fill();
        c.fillStyle = '#38f9d7';
        c.beginPath();
        c.moveTo(5, 0);
        c.lineTo(0, -2.5);
        c.lineTo(-7, 0);
        c.lineTo(0, 2.5);
        c.closePath();
        c.fill();
      }
    } else if (i > 0) {
      // Segments 3..1: Tapering swept-back chevron mantles with concave rear notches & dorsal vents
      const sc = 1 - (i - 1) * 0.16;
      const w = 12 * sc;
      const h = 10.5 * sc;
      const ventCol = isAnchored || i >= 3 ? '#38f9d7' : '#e879f9';

      if (emissiveOnly) {
        c.strokeStyle = ventCol;
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(w * 0.2, -h * 0.48);
        c.lineTo(-w * 0.45, -h * 0.78);
        c.moveTo(w * 0.2, h * 0.48);
        c.lineTo(-w * 0.45, h * 0.78);
        c.stroke();
      } else {
        c.beginPath();
        c.moveTo(w * 0.95, 0);
        c.lineTo(-w * 0.2, -h);
        c.lineTo(-w * 0.95, -h * 0.82);
        c.quadraticCurveTo(-w * 0.25, 0, -w * 0.95, h * 0.82);
        c.lineTo(-w * 0.2, h);
        c.closePath();
        c.fillStyle = titaniumGrad(c, -w, -h, w, h, hitFlash);
        c.fill();
        applySkylightBevel(c, -w, -h, w, 0, 0.16);
        c.strokeStyle = '#9bb6e8';
        c.lineWidth = 0.85;
        c.beginPath();
        c.moveTo(-w * 0.2, -h + 0.3);
        c.lineTo(w * 0.9, -0.3);
        c.stroke();

        // Dorsal mint-cyan / magenta chevron vents
        c.strokeStyle = ventCol;
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(w * 0.2, -h * 0.46);
        c.lineTo(-w * 0.42, -h * 0.74);
        c.moveTo(w * 0.2, h * 0.46);
        c.lineTo(-w * 0.42, h * 0.74);
        c.stroke();
      }
    } else {
      // Segment 0: Swept aerodynamic arrowhead prow hood (~26x18) with HORIZONTAL SLEEK SMOKED-GLASS VISOR SLIT
      const visorCol = isAnchored ? '#38f9d7' : '#ff2e97';
      if (emissiveOnly) {
        c.fillStyle = visorCol;
        roundRectPath(c, -1, -2.1, 13, 4.2, 2);
        c.fill();
      } else {
        c.beginPath();
        c.moveTo(16.5, 0);
        c.bezierCurveTo(10, -8, -2, -10.5, -11.5, -9.2);
        c.quadraticCurveTo(-6.5, 0, -11.5, 9.2);
        c.bezierCurveTo(-2, 10.5, 10, 8, 16.5, 0);
        c.closePath();
        c.fillStyle = titaniumGrad(c, -12, -10, 16.5, 10, hitFlash);
        c.fill();
        applySkylightBevel(c, -10, -10, 15, 0, 0.2);

        // Cool rim along leading arrowhead edge
        c.strokeStyle = '#a4c0f0';
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(-10, -9);
        c.quadraticCurveTo(4, -9.2, 15.8, -0.5);
        c.stroke();

        // Horizontal sleek smoked-glass visor slit (NO round cyclops eye!)
        roundRectPath(c, -3.5, -3.2, 15.5, 6.4, 3);
        c.fillStyle = '#050814';
        c.fill();
        c.save();
        roundRectPath(c, -3.5, -3.2, 15.5, 6.4, 3);
        c.clip();
        const glide = Math.sin(t * 6.2) * 2.5;
        const vg = c.createLinearGradient(-3, 0, 12, 0);
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(0.5, visorCol);
        vg.addColorStop(1, '#ffffff');
        c.fillStyle = vg;
        roundRectPath(c, -1 + glide, -1.6, 10.5, 3.2, 1.5);
        c.fill();
        c.fillStyle = '#ffffff';
        roundRectPath(c, 2.5 + glide, -0.9, 5.2, 1.8, 0.9);
        c.fill();
        c.restore();
      }
    }

    c.restore();
  }
}

/* ============================================================================
   BOSS FINAL: SENTINEL PRIME — UNIT Ω-01 (6-HP Sovereign Monolith)
   ============================================================================ */
export function drawSentinelPrimeBoss(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  floorY: number,
  t: number,
  shellOpen: number,
  rotorAngle: number,
  pylonSpread: number,
  overdrive: boolean,
  state: string,
  beamAngle: number,
  beamTelegraph: boolean,
  beamActive: boolean,
  hitFlash: number,
  emissiveOnly = false,
  pylonTargets?: Array<{ x: number; y: number; aimAngle: number; locked: boolean }>
): void {
  const isOverheat = state === 'overheat';
  const isSlam = state === 'slam' || state === 'slam_rise';
  const isPylonAttack = state === 'pylon_tele' || state === 'pylon_barrage';
  const open = clamp(shellOpen, 0, 18);
  const eyeCol = isOverheat ? '#38f9d7' : overdrive ? '#ff2a78' : '#e879f9';
  const haloCol = isOverheat ? '#38f9d7' : overdrive ? '#ff2a78' : '#d946ef';
  const hover = state === 'slam' ? 0 : Math.sin(t * 2.6) * 4;
  const cy = y + hover;

  // Twin orbiting anodized diamond pylon positions (detach smoothly during pylon barrage!)
  const pylonPos = [-1, 1].map((side, idx) => {
    if (isPylonAttack && pylonTargets && pylonTargets[idx]) {
      return { side, x: pylonTargets[idx].x, y: pylonTargets[idx].y };
    }
    const px = x + side * (62 + pylonSpread * 20) + Math.cos(rotorAngle * 1.1 + (side < 0 ? 0 : Math.PI)) * 6;
    const py = cy - 18 + Math.sin(rotorAngle * 1.6 + (side < 0 ? 0 : 1.5)) * 10 - pylonSpread * 12;
    return { side, x: px, y: py };
  });

  const muzzleX = x;
  const muzzleY = cy + 8;

  // Twin Pylon Cross-Fire Sightlines during pylon_tele / pylon_barrage
  if (isPylonAttack && pylonTargets && pylonTargets.length > 0) {
    c.save();
    const lockPulse = 0.65 + 0.35 * Math.sin(t * 36);
    for (const pt of pylonTargets) {
      const tx = pt.x + Math.cos(pt.aimAngle) * 760;
      const ty = pt.y + Math.sin(pt.aimAngle) * 760;
      if (state === 'pylon_tele') {
        c.strokeStyle = pt.locked ? '#ffffff' : overdrive ? '#ff2a78' : '#f0abfc';
        c.globalAlpha = pt.locked ? 0.72 + lockPulse * 0.25 : 0.65;
        c.lineWidth = pt.locked ? 2.4 : 1.5;
        if (!pt.locked) {
          c.setLineDash([8, 6]);
          c.lineDashOffset = -t * 92;
        }
        c.beginPath();
        c.moveTo(pt.x, pt.y);
        c.lineTo(tx, ty);
        c.stroke();
        if (pt.locked) {
          c.strokeStyle = overdrive ? '#ff2a78' : '#e879f9';
          c.globalAlpha = 0.45 * lockPulse;
          c.lineWidth = 6.5;
          c.stroke();
        }
        c.setLineDash([]);
      }
      drawOpticalStarFlare(c, pt.x, pt.y, state === 'pylon_barrage' ? 16 : 11, eyeCol, 0.9);
    }
    c.restore();
  }

  // Sovereign Beam (telegraph or active sweep — synced 1:1 with 820px simulation reach!)
  if (beamTelegraph || beamActive) {
    const bx = muzzleX + Math.cos(beamAngle) * 820;
    const by = muzzleY + Math.sin(beamAngle) * 820;
    c.save();
    // Pylon energy convergence channels into central optic
    for (const py of pylonPos) {
      c.strokeStyle = overdrive ? '#ff2a78' : '#e879f9';
      c.globalAlpha = beamActive ? 0.85 : 0.45;
      c.lineWidth = beamActive ? 3.2 : 1.5;
      c.beginPath();
      c.moveTo(py.x, py.y);
      c.lineTo(muzzleX, muzzleY);
      c.stroke();
    }

    if (beamTelegraph) {
      const lockPulse = 0.65 + 0.35 * Math.sin(t * 36);
      c.strokeStyle = overdrive ? '#ff2a78' : '#f0abfc';
      c.globalAlpha = 0.6 + lockPulse * 0.32;
      c.lineWidth = 2.4;
      c.setLineDash([12, 7]);
      c.lineDashOffset = -t * 110;
      c.beginPath();
      c.moveTo(muzzleX, muzzleY);
      c.lineTo(bx, by);
      c.stroke();
      c.setLineDash([]);
    } else if (beamActive) {
      // Wide sovereign aura
      c.strokeStyle = overdrive ? 'rgba(255, 42, 120, 0.48)' : 'rgba(232, 121, 249, 0.44)';
      c.lineWidth = emissiveOnly ? 30 : 24;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(muzzleX, muzzleY);
      c.lineTo(bx, by);
      c.stroke();
      // Mid plasma
      c.strokeStyle = overdrive ? '#ff2a78' : '#f0abfc';
      c.lineWidth = 11;
      c.stroke();
      // Pure white core
      c.strokeStyle = '#ffffff';
      c.lineWidth = 4.2;
      c.stroke();
      drawOpticalStarFlare(c, muzzleX, muzzleY, 24, eyeCol, 0.98);
    }
    c.restore();
  }

  if (emissiveOnly) {
    c.save();
    c.translate(x, cy);
    // Orbital halo
    c.strokeStyle = haloCol;
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(0, 0, 68, 18, -0.14, 0, Math.PI * 2);
    c.stroke();
    // Open Singularity Core slit
    if (isOverheat || open > 3) {
      c.fillStyle = '#38f9d7';
      roundRectPath(c, -4.5, -30, 9, 60, 4.5);
      c.fill();
      c.strokeStyle = '#38f9d7';
      c.lineWidth = 2.6;
      c.beginPath();
      c.arc(0, 0, 24, -0.9, 0.9);
      c.stroke();
      c.beginPath();
      c.arc(0, 0, 24, Math.PI - 0.9, Math.PI + 0.9);
      c.stroke();
    }
    // 8-blade cyclopean eye emissive
    drawSmokedCyclopsOptic(c, 0, -2, 14.5, eyeCol, t, { blades: 8, horizontalGlare: true, emissiveOnly: true });
    c.restore();

    // Pylon crystal cores
    for (const py of pylonPos) {
      c.fillStyle = eyeCol;
      c.beginPath();
      c.moveTo(py.x, py.y - 7);
      c.lineTo(py.x + 4.5, py.y);
      c.lineTo(py.x, py.y + 7);
      c.lineTo(py.x - 4.5, py.y);
      c.closePath();
      c.fill();
    }
    return;
  }

  // Multi-ring gravitational floor repulsion field
  const distToFloor = Math.max(20, floorY - cy);
  const fAlpha = clamp(1 - distToFloor / 360, 0.18, 0.85);
  c.save();
  const fg = c.createRadialGradient(x, floorY - 2, 4, x, floorY - 2, 74);
  fg.addColorStop(0, isOverheat ? `rgba(56, 249, 215, ${0.55 * fAlpha})` : `rgba(232, 121, 249, ${0.52 * fAlpha})`);
  fg.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = fg;
  c.beginPath();
  c.ellipse(x, floorY - 2, 74, 12, 0, 0, Math.PI * 2);
  c.fill();

  c.strokeStyle = isSlam ? '#ff2a78' : haloCol;
  c.globalAlpha = 0.55 * fAlpha;
  c.lineWidth = 1.6;
  const slamR = isSlam ? 38 + Math.sin(t * 24) * 8 : 56 + Math.sin(t * 4) * 5;
  c.beginPath();
  c.ellipse(x, floorY - 2, slamR, slamR * 0.16, 0, 0, Math.PI * 2);
  c.stroke();
  c.restore();

  c.save();
  c.translate(x, cy);

  // Back half of 3D-sorted tilted orbital halo (rx=68, ry=18)
  c.save();
  c.rotate(-0.14);
  c.strokeStyle = haloCol;
  c.globalAlpha = 0.45;
  c.lineWidth = 2.4;
  c.beginPath();
  c.ellipse(0, 0, 68, 18, 0, Math.PI, Math.PI * 2);
  c.stroke();
  c.restore();

  // Recessed dark machined concentric gyro-chamber (68x76)
  c.beginPath();
  c.ellipse(0, 0, 32, 36, 0, 0, Math.PI * 2);
  c.fillStyle = '#060914';
  c.fill();
  c.strokeStyle = 'rgba(130, 155, 215, 0.22)';
  c.lineWidth = 1;
  c.beginPath();
  c.arc(0, 0, 26, 0, Math.PI * 2);
  c.stroke();

  // Vertical mint-cyan Singularity Core slit + twin curved reactor arcs
  const coreGlow = isOverheat ? 1 : clamp(open / 18, 0.22, 1);
  const sg = c.createRadialGradient(0, 0, 2, 0, 0, 34);
  sg.addColorStop(0, `rgba(56, 249, 215, ${0.72 * coreGlow})`);
  sg.addColorStop(0.55, `rgba(56, 249, 215, ${0.22 * coreGlow})`);
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = sg;
  c.beginPath();
  c.arc(0, 0, 34, 0, Math.PI * 2);
  c.fill();

  c.fillStyle = isOverheat ? '#ffffff' : '#38f9d7';
  c.globalAlpha = coreGlow;
  roundRectPath(c, -3.5, -28, 7, 56, 3.5);
  c.fill();
  c.strokeStyle = '#38f9d7';
  c.lineWidth = 2;
  c.beginPath();
  c.arc(0, 0, 23, -0.82, 0.82);
  c.stroke();
  c.beginPath();
  c.arc(0, 0, 23, Math.PI - 0.82, Math.PI + 0.82);
  c.stroke();
  c.globalAlpha = 1;

  // Monolith Shell 1: Top Regal Crown Crescent (-56.5)
  c.save();
  c.translate(0, -open * 0.55);
  c.beginPath();
  c.moveTo(0, -56.5);
  c.lineTo(24, -36);
  c.lineTo(19, -22);
  c.quadraticCurveTo(0, -29, -19, -22);
  c.lineTo(-24, -36);
  c.closePath();
  c.fillStyle = titaniumGrad(c, -24, -56.5, 24, -22, hitFlash);
  c.fill();
  applySkylightBevel(c, -22, -56.5, 22, -30, 0.22);
  c.strokeStyle = '#a8c3f4';
  c.lineWidth = 1.1;
  c.beginPath();
  c.moveTo(-23, -36);
  c.lineTo(0, -56);
  c.lineTo(23, -36);
  c.stroke();
  c.restore();

  // Monolith Shell 4: Lower Pointed Keel Plate (+56.5) with energy chevron
  c.save();
  c.translate(0, open * 0.55);
  c.beginPath();
  c.moveTo(-21, 22);
  c.quadraticCurveTo(0, 28, 21, 22);
  c.lineTo(15, 40);
  c.lineTo(0, 56.5);
  c.lineTo(-15, 40);
  c.closePath();
  c.fillStyle = titaniumGrad(c, -21, 22, 21, 56.5, hitFlash);
  c.fill();
  c.strokeStyle = eyeCol;
  c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(-9, 34);
  c.lineTo(0, 42);
  c.lineTo(9, 34);
  c.stroke();
  c.restore();

  // Monolith Shells 2 & 3: Left & Right Sweeping Armored Pauldrons (±53.5, +open in overheat)
  for (const s of [-1, 1]) {
    c.save();
    c.translate(s * open, 0);
    c.beginPath();
    c.moveTo(s * 17, -30);
    c.lineTo(s * 43, -24);
    c.lineTo(s * 53.5, -2);
    c.lineTo(s * 41, 26);
    c.lineTo(s * 17, 30);
    c.quadraticCurveTo(s * 26, 0, s * 17, -30);
    c.closePath();
    c.fillStyle = titaniumGrad(c, s * 17, -30, s * 53.5, 30, hitFlash);
    c.fill();
    applySkylightBevel(c, s * 18, -30, s * 50, -2, 0.18);

    // Diagonal chamfer bevel crease
    c.strokeStyle = 'rgba(4, 6, 12, 0.72)';
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(s * 24, -22);
    c.lineTo(s * 43, 8);
    c.stroke();

    // Cool top rim-light on pauldron
    c.strokeStyle = '#a4c0f0';
    c.lineWidth = 1.05;
    c.beginPath();
    c.moveTo(s * 18, -29.5);
    c.lineTo(s * 42.5, -23.5);
    c.lineTo(s * 52.5, -2.5);
    c.stroke();

    // Subtle energy accent slit
    c.strokeStyle = isOverheat ? '#38f9d7' : eyeCol;
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(s * 34, -12);
    c.lineTo(s * 39, 8);
    c.stroke();
    c.restore();
  }

  // 8-Blade Rotating Cyclopean Smoked-Glass Eye (r = 14.5)
  drawSmokedCyclopsOptic(c, 0, -2, 14.5, eyeCol, t, {
    blades: 8,
    squint: beamActive || beamTelegraph ? 0.34 : isOverheat ? 0.04 : 0.16,
    horizontalGlare: true,
    lockBrackets: overdrive || beamTelegraph || beamActive,
  });

  // Front half of 3D-sorted tilted orbital halo + twin orbiting white nodes
  c.save();
  c.rotate(-0.14);
  c.strokeStyle = haloCol;
  c.lineWidth = 2.6;
  c.beginPath();
  c.ellipse(0, 0, 68, 18, 0, 0, Math.PI);
  c.stroke();
  for (let i = 0; i < 2; i++) {
    const a = rotorAngle * 1.4 + i * Math.PI;
    const ox = Math.cos(a) * 68;
    const oy = Math.sin(a) * 18;
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(ox, oy, 3.2, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();

  c.restore(); // end central boss transform

  // Twin Orbiting Anodized Diamond Pylons (16x26 with luminous diamond crystal cores)
  for (const py of pylonPos) {
    c.save();
    c.translate(py.x, py.y);
    c.beginPath();
    c.moveTo(0, -13);
    c.lineTo(8, 0);
    c.lineTo(0, 13);
    c.lineTo(-8, 0);
    c.closePath();
    c.fillStyle = titaniumGrad(c, -8, -13, 8, 13, hitFlash);
    c.fill();
    applySkylightBevel(c, -8, -13, 8, 0, 0.18);
    c.strokeStyle = '#9bb6e8';
    c.lineWidth = 0.85;
    c.beginPath();
    c.moveTo(-7.5, -0.5);
    c.lineTo(0, -12.6);
    c.lineTo(7.5, -0.5);
    c.stroke();
    // Luminous crystal core
    c.fillStyle = eyeCol;
    c.beginPath();
    c.moveTo(0, -6.5);
    c.lineTo(3.8, 0);
    c.lineTo(0, 6.5);
    c.lineTo(-3.8, 0);
    c.closePath();
    c.fill();
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(0, 0, 1.5, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
}
