// render/scenery.js
// Связная подводная сцена на бренд-палитре (baltic→ink вода, baltic-зелёные водоросли),
// мягкие лучи света от поверхности — современный, «спроектированный» вид (DESIGN_BRIEF).
import { PALETTE } from '../core/theme.js';

let bubbles = [];
let tallKelp = [], shortKelp = [], grassTufts = [], rocks = [];
let seaGrad = null, topGrad = null, botGrad = null;

// ——— Optional static backdrop image (e.g. an AI-generated foggy coral scene). Drop files at
// assets/backdrop-landscape.{avif,webp,jpg} and assets/backdrop-portrait.{...} (see assets/README).
// When present they replace the procedural sea gradient + rocks as the field's base layer;
// the light shafts, depth tint and bubbles still draw on top for life. Absent → the procedural
// scene renders unchanged (no behaviour change, no console errors). The image is decoded before
// first use, so it never paints half-loaded — the gradient shows until it's ready (no pop-in).
const BACKDROP_SOURCES = {
  landscape: ['assets/backdrop-landscape.avif', 'assets/backdrop-landscape.webp', 'assets/backdrop-landscape.jpg'],
  portrait: ['assets/backdrop-portrait.avif', 'assets/backdrop-portrait.webp', 'assets/backdrop-portrait.jpg'],
};
const backdrop = { landscape: null, portrait: null }; // { img, w, h } once decoded, else null

// Try sources in order (AVIF → WebP → JPEG); resolve with the first that loads + decodes, else null.
function loadFirst(srcs) {
  return new Promise((resolve) => {
    let i = 0;
    const img = new Image();
    const tryNext = () => { if (i >= srcs.length) return resolve(null); img.src = srcs[i++]; };
    img.onerror = tryNext;
    img.onload = () => img.decode().then(
      () => resolve({ img, w: img.naturalWidth, h: img.naturalHeight }),
      tryNext,
    );
    tryNext();
  });
}

// Kick off backdrop loading once at startup. Best-effort; never throws.
export async function initBackdrop() {
  try {
    const [l, p] = await Promise.all([loadFirst(BACKDROP_SOURCES.landscape), loadFirst(BACKDROP_SOURCES.portrait)]);
    backdrop.landscape = l;
    backdrop.portrait = p || l; // portrait falls back to the landscape image if none provided
  } catch { /* keep procedural fallback */ }
}

function activeBackdrop(world) {
  const b = world.w >= world.h ? backdrop.landscape : (backdrop.portrait || backdrop.landscape);
  return b && b.img ? b : null;
}

export function isBackdropActive(world) { return !!activeBackdrop(world); }

// Paint the active backdrop across the WHOLE viewport (field + >2:1 border), so the static art
// reads as one continuous scene; the animated boundary markers (kelp-walls / water surface + boat /
// seabed grass) draw on top to show where play ends. Cover-fit, BOTTOM-anchored (seabed on the floor,
// grounding the kelp). EXCEPTION: a NON-border portrait (≤2:1, the field fills the screen) is lifted
// a touch — PORTRAIT_BOTTOM_CUT of the VIEWPORT height — to crop the deepest dark abyss band, so the
// reef stays visible near the floor but the view isn't "so deep". Bordered (>2:1) portrait keeps a
// flush bottom anchor (the bottom border + seabed handle it), as does landscape. Cut is clamped to
// the overflow so the top edge always stays covered.
const PORTRAIT_BOTTOM_CUT = 0.11; // ~11% of viewport height (≈ 90–130px); tune to taste
let bdCache = null, bdCacheKey = ''; // offscreen canvas: the cover-fit backdrop, pre-composited once
export function drawBackdropFullscreen(ctx, view, world, dpr = 1, bakeTint = false) {
  const b = activeBackdrop(world);
  if (!b) return false;
  const W = view.dispW, H = view.dispH;
  const s = Math.max(W / b.w, H / b.h);
  const dw = b.w * s, dh = b.h * s;
  const portraitNoBorder = world.h > world.w && view.oy <= 1; // ≤2:1 portrait → no top/bottom border
  const cut = portraitNoBorder ? Math.min(H * PORTRAIT_BOTTOM_CUT, dh - H) : 0;
  const dx = (W - dw) / 2, dy = (H - dh) + cut;

  // Cache the cover-fit result in an offscreen canvas at BACKING-STORE resolution — pixel-identical
  // to drawing the source each frame (same scale, no quality loss) — and blit it 1:1, so we don't
  // re-scale the source image every frame. Rebuilt only when the viewport / image / DPR changes.
  const key = `${W}|${H}|${dpr}|${bakeTint}|${b.img.currentSrc || b.img.src}`;
  if (bdCacheKey !== key) {
    bdCache = bdCache || document.createElement('canvas');
    bdCache.width = Math.max(1, Math.round(W * dpr));
    bdCache.height = Math.max(1, Math.round(H * dpr));
    const octx = bdCache.getContext('2d');
    octx.clearRect(0, 0, bdCache.width, bdCache.height);
    octx.drawImage(b.img, dx * dpr, dy * dpr, dw * dpr, dh * dpr);
    // Without an animated border there is nothing between the backdrop and the tint.
    if (bakeTint) {
      octx.save();
      octx.scale(dpr, dpr);
      drawWaterGradient(octx, view);
      octx.restore();
    }
    bdCacheKey = key;
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0); // blit at backing-store 1:1 (caller's DPR transform restored after)
  ctx.drawImage(bdCache, 0, 0);
  ctx.restore();
  return true;
}

// The game's own water gradient as a translucent wash over the WHOLE viewport (field + border),
// so the backdrop art reads with consistent surface-light + depth across every screen/aspect — one
// cohesive palette on top, characters still pop above it. Subtle on purpose (don't bury the art).
let _waterGrad = null, _waterGradH = 0;
export function drawWaterGradient(ctx, view) {
  const { dispW, dispH } = view;
  if (!_waterGrad || _waterGradH !== dispH) { // gradient is static per viewport height → build once
    const g = ctx.createLinearGradient(0, 0, 0, dispH);
    g.addColorStop(0.0, 'rgba(237,241,243,0.06)'); // soft surface light up top
    g.addColorStop(0.18, 'rgba(237,241,243,0)');
    g.addColorStop(0.62, 'rgba(11,40,50,0)');
    g.addColorStop(1.0, 'rgba(11,40,50,0.34)'); // depth darkening toward the floor
    _waterGrad = g; _waterGradH = dispH;
  }
  ctx.fillStyle = _waterGrad;
  ctx.fillRect(0, 0, dispW, dispH);
}

function makeSeaGradient(ctx, world) {
  const g = ctx.createLinearGradient(0, 0, 0, world.h);
  g.addColorStop(0.0, PALETTE.water.surface);
  g.addColorStop(0.32, PALETTE.water.mid);
  g.addColorStop(0.7, PALETTE.water.deep);
  g.addColorStop(1.0, PALETTE.water.floor);
  return g;
}

// Each frond retains its own colour, silhouette and phase when motion is reduced.
function makeKelpColor() {
  return {
    hue: 142 + Math.random() * 30,   // green → teal-green (142–172); never toward cyan/blue
    sat: 44 + Math.random() * 18,    // 44–62% — stays green (not grey) even when it brightens
    lBase: 12 + Math.random() * 13,  // base lightness = the "Stufe" (12–25%; dark green)
    shimmer: Math.random() < 0.34,
    phase: Math.random() * Math.PI * 2,
  };
}

// Two cached paths per plant. Each tapered blade has a folded, lighter face.
// Build the curves once on resize. Sway shears the whole plant around its root.
function blade(plant, x, y, reach, height, width, curl) {
  const a = x + reach * .35 + curl, b = x + reach * .65 - curl;
  const y1 = y - height * .42, y2 = y - height * .78;
  for (const path of [plant.body, plant.light]) {
    path.moveTo(x, y);
    path.bezierCurveTo(a - width, y1, b - width * .7, y2, x + reach, y - height);
    const w = path === plant.body ? width : -.35 * width;
    path.bezierCurveTo(b + w * .7, y2, a + w, y1, x, y);
    path.closePath();
  }
}

function makeKelp(ctx, k, wall = false) {
  const { col, phase, h } = k;
  k.body = new Path2D();
  k.light = new Path2D();
  k.fill = ctx.createLinearGradient(0, 0, 0, -h);
  k.fill.addColorStop(0, PALETTE.water.floor);
  k.fill.addColorStop(.52, `hsl(${col.hue}, ${col.sat}%, ${col.lBase * .8}%)`);
  k.fill.addColorStop(1, `hsl(${col.hue}, ${col.sat}%, ${col.lBase + 6}%)`);
  const arc = Math.min(h * .21, wall ? 41 : 70) * (Math.cos(phase) < 0 ? 1 : -1);
  const a = arc * .8, b = -arc, tip = arc * Math.sin(phase) * .5;
  const width = wall ? k.lw * .48 : 3.2;
  const stalk = h - Math.min(35, h * .22);
  k.body.moveTo(-width, 0);
  k.body.bezierCurveTo(a - width, -stalk / 3, b - 2, -2 * stalk / 3, tip - 1, -stalk);
  k.body.lineTo(tip + 1, -stalk);
  k.body.bezierCurveTo(b + 2, -2 * stalk / 3, a + width, -stalk / 3, width, 0);
  k.body.closePath();
  // Match each blade's root to the centreline of the cubic stalk. The offsets
  // derive from its phase so decorative detail never consumes extra game RNG.
  const count = Math.min(wall ? 6 : 13, Math.ceil(stalk / 22));
  for (let i = 0; i < count; i++) {
    const u = (i + .4 + .19 * Math.sin(i * 5 + phase)) / count, v = 1 - u;
    const x = 3 * v * v * u * a + 3 * v * u * u * b + u * u * u * tip;
    const side = i % 2 ? 1 : -1;
    const size = Math.min(1, h / 132) * (1.05 - .4 * u + .24 * Math.cos(i * 2.3 + phase));
    blade(k, x, -u * stalk, side * 31 * size, size * (wall ? 87 : 43), size * 9, side * 12 * size);
  }
  blade(k, tip, -stalk + 3, (tip - b) * .3, h - stalk + 3, 7, 8 * Math.cos(phase));
  return k;
}

function makeGrass(g) {
  g.body = new Path2D();
  g.light = new Path2D();
  for (let i = 0; i < g.blades; i++) {
    const spread = 2 * i / (g.blades - 1) - 1;
    const wave = Math.sin(g.phase + i * 2.4);
    const height = g.h * (.84 - .26 * Math.abs(spread) + .21 * wave);
    const reach = spread * g.width + .19 * g.h * Math.sin(g.phase);
    blade(g, spread * g.width * .32, 0, reach, height, 3.5 + wave, height * .28 * wave);
  }
  return g;
}

function drawPlant(ctx, p, floor, extra, time, reduced, alpha) {
  const height = p.h + extra;
  const sway = reduced ? 0 : Math.min(height * .14, 17) * Math.sin(time + p.phase);
  ctx.save();
  ctx.transform(1, 0, -sway / p.h, height / p.h, p.x, floor);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = p.fill;
  ctx.fill(p.body);
  const shimmer = p.col?.shimmer && !reduced ? Math.sin(time * .7 + p.col.phase) * .05 : 0;
  ctx.globalAlpha = alpha * (.14 + shimmer);
  ctx.fillStyle = PALETTE.fish.teal.belly;
  ctx.fill(p.light);
  ctx.restore();
}

// SH-17. All fine detail is painted once per resize, in logical units. Use
// a private sequence so neither the surface texture nor rocks affect spawns.
const C = PALETTE.cove;
let cove, shafts, shore;
function makeCove({ w, h }) {
  let seed = 193;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function layer(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext('2d');
  }

  const c = layer(w, h);
  const sunX = w * .67;
  const water = c.createLinearGradient(0, 0, 0, h);
  water.addColorStop(0, C.surface + 'ad');
  water.addColorStop(.16, C.blue + '38');
  water.addColorStop(.52, C.blue + '6b');
  water.addColorStop(.82, C.twilight + '61');
  water.addColorStop(1, C.abyss + '95');
  c.fillStyle = water;
  c.fillRect(0, 0, w, h);

  // The glow is wide and shallow, brightest where the slanting rays converge.
  c.save();
  c.scale(1, .61);
  const glow = c.createRadialGradient(sunX, -36, 0, sunX, -36, 480);
  glow.addColorStop(0, C.glint + 'dd');
  glow.addColorStop(.18, C.surface + '78');
  glow.addColorStop(1, C.surface + '00');
  c.fillStyle = glow;
  c.fillRect(0, 0, w, 480);
  c.restore();

  // Broken curving reflections seen from below. Flatten the distant ripples.
  c.fillStyle = C.glint;
  for (let i = 0; i < w * .48; i++) {
    const x = rand() * w;
    const depth = rand();
    const y = depth * depth * 65;
    const length = 8 + rand() * 78;
    const bend = (rand() - .5) * (5 + depth * 24);
    c.globalAlpha = (.18 + rand() * .55) * (1 - depth) * (.9 - Math.abs(x - sunX) / w);
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + length * .35, y + bend, x + length, y + bend * .35);
    c.quadraticCurveTo(x + length * .4, y + bend + rand() * 7, x, y);
    c.fill();
  }

  // Submerged ridges recede into the haze on either side of the channel.
  for (let bank = 0; bank < 2; bank++) {
    c.save();
    if (bank) { c.translate(w, 0); c.scale(-1, 1); }
    for (let i = 0; i < 2; i++) {
      const length = w * (.46 - i * .12);
      const rise = h * (.55 - i * .15 - bank * .06);
      c.fillStyle = i ? C.abyss : C.shelf;
      c.globalAlpha = i ? .22 : .32;
      c.beginPath();
      c.moveTo(0, h);
      for (let x = 0; x <= length; x += 8) {
        const d = 1 - x / length;
        const y = h - rise * Math.sqrt(d) - Math.sin(x * .042 + bank + i) * 21 - rand() * 16;
        c.quadraticCurveTo(x - 4, y - 9, x, y);
      }
      c.lineTo(length + 36, h);
      c.fill();
    }
    c.restore();
  }

  // Suspended specks, deliberately much smaller than anything catchable.
  c.fillStyle = C.shaft;
  for (let i = 0; i < 300; i++) {
    const size = .5 + rand() * 1.7;
    c.globalAlpha = .05 + rand() * .22;
    c.fillRect(rand() * w, rand() * h, size, size);
  }
  // Let the water tint fade into the image where the playing field ends
  // above the actual seabed on taller displays.
  const fade = c.createLinearGradient(0, h * .79, 0, h);
  fade.addColorStop(0, C.abyss);
  fade.addColorStop(1, C.abyss + '00');
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'destination-in';
  c.fillStyle = fade;
  c.fillRect(0, 0, w, h);
  cove = c.canvas;

  // Shafts have different widths and falloff. The soft layer only needs half
  // resolution, with a little horizontal padding for the slow surface drift.
  const beams = layer(w / 2 + 20, h / 2);
  beams.scale(.5, .5);
  beams.translate(20, 0);
  if (typeof beams.filter === 'string') beams.filter = 'blur(3px)';
  for (let i = 0; i < 21; i++) {
    const x = sunX + (rand() - .57) * w;
    const width = 4 + Math.pow(rand(), 3) * 68;
    const endY = h * (.42 + rand() * .56);
    const endX = x + ((x - sunX) / w - .24) * endY * .91;
    const beam = beams.createLinearGradient(0, 0, 0, endY);
    beam.addColorStop(0, C.shaft);
    beam.addColorStop(.52, C.shaft + '56');
    beam.addColorStop(1, C.shaft + '00');
    beams.fillStyle = beam;
    beams.globalAlpha = .06 + rand() * .19;
    beams.beginPath();
    beams.moveTo(x, -6);
    beams.lineTo(x + width, -6);
    beams.lineTo(endX + width * 1.7, endY);
    beams.lineTo(endX - width * .28, endY);
    beams.fill();
  }
  shafts = beams.canvas;

  // Near layer: silhouettes of branching sea fans and a low bed of wet stones.
  const s = layer(w, 128);
  s.lineCap = 'round';
  function branch(x, y, angle, len, depth) {
    const tx = x + Math.sin(angle) * len, ty = y - Math.cos(angle) * len;
    s.lineWidth = 1 + depth * .58;
    s.beginPath(); s.moveTo(x, y);
    s.quadraticCurveTo(x + Math.sin(angle + .22) * len * .6, (y + ty) / 2, tx, ty);
    s.stroke();
    if (depth > 1) {
      branch(tx, ty, angle * .77 - rand() * .82, len * .74, depth - 1);
      branch(tx, ty, angle * .77 + rand() * .82, len * .74, depth - 1);
    } else {
      s.beginPath(); s.arc(tx, ty, 1.65, 0, Math.PI * 2);
      s.fill();
    }
  }
  for (const x of [.025, .19, .765, .955]) {
    const coral = s.createLinearGradient(0, 20, 0, 118);
    coral.addColorStop(0, x < .1 || x > .9 ? C.fan : C.moss);
    coral.addColorStop(.52, x < .1 || x > .9 ? C.rose : C.ledge);
    coral.addColorStop(1, C.shade);
    s.strokeStyle = coral;
    s.fillStyle = x < .1 || x > .9 ? C.fan : C.moss;
    s.globalAlpha = .68;
    for (let i = -1; i <= 1; i++) branch(w * x, 114, i * .78, 20 + rand() * 15, 5);
  }

  for (let i = 0; i < w * .12; i++) {
    const x = rand() * w;
    const depth = i / (w * .12);
    const r = (12 + rand() * 34) * (Math.abs(x / w - .5) + .5);
    const y = 124 - r * .42 + depth * 22;
    const paint = s.createLinearGradient(0, y - r * .56, 0, y + r * .2);
    paint.addColorStop(0, rand() < .23 ? C.moss : C.ledge);
    paint.addColorStop(.27, C.stone);
    paint.addColorStop(1, C.shade);
    s.globalAlpha = .92;
    s.fillStyle = paint;
    s.beginPath();
    s.ellipse(x, y, r, r * .56, rand() * .68 - .34, 0, Math.PI * 2);
    s.fill();
  }
  shore = s.canvas;
}

export function initScenery(world, ctx) {
  seaGrad = makeSeaGradient(ctx, world);

  const topH = Math.min(180, world.h * 0.24);
  topGrad = ctx.createLinearGradient(0, 0, 0, topH);
  topGrad.addColorStop(0, 'rgba(237,241,243,0.10)');
  topGrad.addColorStop(1, 'rgba(237,241,243,0.00)');

  const botY = world.h * 0.66;
  botGrad = ctx.createLinearGradient(0, botY, 0, world.h);
  botGrad.addColorStop(0, 'rgba(11,40,50,0.00)');
  botGrad.addColorStop(1, 'rgba(11,40,50,0.45)');

  makeCove(world);

  bubbles = Array.from({ length: 26 }, () => ({
    x: Math.random() * world.w, y: Math.random() * world.h,
    r: 1 + Math.random() * 3, s: 8 + Math.random() * 12,
  }));

  const rockCount = Math.max(2, Math.round(world.w / 500));
  rocks = Array.from({ length: rockCount }, () => ({
    x: Math.random() * world.w, w: 60 + Math.random() * 120, h: 20 + Math.random() * 30,
  }));

  const kelpCols = Math.max(3, Math.round(world.w / 320));
  tallKelp = Array.from({ length: kelpCols }, (_, i) => {
    // Keep the taller fronds around the edges of the cove.
    const height = .36 + Math.random() * .23;
    const col = makeKelpColor(), phase = Math.random() * Math.PI * 2;
    const position = .09 + .82 * i / (kelpCols - 1) + Math.sin(phase) * .057;
    const h = Math.min(world.h, 670) * height * (.45 + 1.25 * Math.abs(.5 - position));
    return makeKelp(ctx, { x: world.w * position, h, col, phase });
  });

  const shortCount = Math.max(4, Math.round(world.w / 260));
  shortKelp = Array.from({ length: shortCount }, (_, i) => makeKelp(ctx, {
    x: i < kelpCols
      ? tallKelp[i].x + (i % 2 ? -1 : 1) * (22 + Math.random() * 42)
      : Math.random() * world.w,
    h: Math.min(world.h, 670) * (.13 + Math.random() * .14),
    col: makeKelpColor(),
    phase: Math.random() * Math.PI * 2,
  }));

  const tuftCount = Math.max(5, Math.round(world.w / 280));
  grassTufts = Array.from({ length: tuftCount }, () => makeGrass({
    x: Math.random() * world.w,
    blades: 6 + (Math.random() * 5 | 0),
    h: 48 + Math.random() * 42,
    width: 18 + Math.random() * 21,
    fill: `hsl(${160 + Math.random() * 22}, 40%, ${15 + Math.random() * 7}%)`, // dark, slightly varied
    phase: Math.random() * Math.PI * 2,
  }));
}

export function drawBackground(ctx, world, t, reducedMotion = false, bottomExtra = 0, dt = 1 / 60) {
  // `bottomExtra` (world units) extends the seabed flora below the field down to the SCREEN bottom
  // in backdrop mode, so kelp/grass grow from the real (art) seabed on >1:2 screens instead of the
  // field edge that floats above it. floorY = where the plants are rooted (tips keep their y).
  const floorY = world.h + bottomExtra;
  // Base layer: when a backdrop is active it's already painted across the whole viewport (by
  // drawBackdropFullscreen), so here we fill the procedural sea gradient only when there's none.
  // Everything below (light shafts, tint, bubbles, swaying kelp/grass) draws on top either way.
  const bd = activeBackdrop(world);
  if (!bd) {
    ctx.fillStyle = seaGrad || PALETTE.water.mid;
    ctx.fillRect(0, 0, world.w, world.h);
  }

  ctx.drawImage(cove, 0, 0);
  const drift = reducedMotion ? 0 : Math.sin(t * .35) * 13;
  // Pan inside the overscan so light never spills onto the side markers.
  ctx.drawImage(shafts, 10 - drift / 2, 0, world.w / 2, world.h / 2, 0, 0, world.w, world.h);

  // Surface glow + depth vignette — field-only. In backdrop mode these are replaced by the
  // screen-wide drawWaterGradient (applied to field + border) so the tint is consistent everywhere.
  if (!bd) {
    const topH = Math.min(180, world.h * 0.24);
    ctx.fillStyle = topGrad || 'rgba(0,0,0,0)';
    ctx.fillRect(0, 0, world.w, topH);

    const botY = world.h * 0.66;
    ctx.fillStyle = botGrad || 'rgba(0,0,0,0)';
    ctx.fillRect(0, botY, world.w, world.h - botY);
  }

  // Light catches on the upper edge of rising bubbles. Keep the centre clear.
  ctx.save();
  ctx.strokeStyle = C.glint;
  ctx.fillStyle = C.glint;
  for (const b of bubbles) {
    const x = b.x + (reducedMotion ? 0 : Math.sin(t + b.s) * b.r);
    ctx.beginPath();
    ctx.arc(x, b.y, b.r, 0, Math.PI * 2);
    ctx.lineWidth = .8;
    ctx.globalAlpha = .3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x - b.r * .36, b.y - b.r * .48, b.r * .22, 0, Math.PI * 2);
    ctx.globalAlpha = .56;
    ctx.fill();
    if (!reducedMotion) b.y -= (23 + b.s) * dt;
    if (b.y < -10) { b.y = world.h + 10; b.x = (b.x + 123.7) % world.w; }
  }
  ctx.restore();

  // Bluer, more translucent plants behind the foreground tufts.
  for (const k of tallKelp) drawPlant(ctx, k, floorY, bottomExtra, t * .68, reducedMotion, .54);
  for (const k of shortKelp) drawPlant(ctx, k, floorY, bottomExtra, t * .85, reducedMotion, .75);
  for (const g of grassTufts) drawPlant(ctx, g, floorY, bottomExtra, t, reducedMotion, .74);

  ctx.drawImage(shore, 0, floorY - shore.height);

  // Seabed rocks (static) — skipped when a backdrop image is active (the art provides the rocks).
  if (!bd) {
    ctx.fillStyle = PALETTE.rock;
    for (const r of rocks) {
      ctx.beginPath();
      ctx.ellipse(r.x, world.h - 8, r.w, r.h, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ——————————————————————————————————————————————————————————————————————
// Diegetic border — appears when the screen is not exactly the fixed 16:9 / 9:16 play field
// (SH-12: любой не-16:9 экран получает бордюр — 16:10/4:3 сверху-снизу, 21:9 по бокам,
// портретные планшеты по бокам, вытянутые телефоны сверху-снизу). The leftover strips are
// NOT play space; we dress them as the world around the cove so they read as an intentional
// boundary instead of black bars. Contain-fit of a fixed-aspect field leaves leftover on at
// most ONE axis, so a screen shows EITHER side kelp walls OR seabed + sea surface — never
// both (initBorder keys off the REAL ox/oy gaps, not orientation). Coords are CSS px.

let B = null; // border scene, rebuilt each resize
const _mod = (a, n) => ((a % n) + n) % n;
const BOAT_H = 70; // waterline to pennant, in local drawing units

// view = { dispW, dispH, ox, oy, scale }; world = the clamped play field in logical units.
export function initBorder(view, world, ctx) {
  const { dispW, dispH, ox, oy, scale } = view;
  const aw = world.w * scale, ah = world.h * scale;
  const ax0 = ox, ay0 = oy, ax1 = ox + aw, ay1 = oy + ah;

  const deepGrad = ctx.createLinearGradient(0, 0, 0, dispH);
  deepGrad.addColorStop(0, PALETTE.water.deep);
  deepGrad.addColorStop(1, PALETTE.brand.INK); // darker than the lit field → field pops

  B = {
    ax0, ay0, ax1, ay1, dispW, dispH,
    hasSides: ox > 1, hasTopBottom: oy > 1,
    deepGrad, kelp: [], rocks: [], sky: null, seabed: null,
  };

  if (B.hasSides) buildSideWalls(ctx, dispW, dispH, ax0, ax1);
  if (B.hasTopBottom) { B.sky = buildSky(ctx, dispW, ay0); B.seabed = buildSeabed(ctx, dispW, ay1, dispH); }
}

// — Sides: rocky kelp walls (rocks at the base, kelp tallest/densest toward the field edge).
function buildSideWalls(ctx, dispW, dispH, ax0, ax1) {
  const kelp = [], rocks = [];
  const wall = (x0, x1, edgeX) => {
    const w = x1 - x0;
    if (w < 6) return;
    const nr = Math.max(2, Math.round(w / 55));
    for (let i = 0; i < nr; i++) {
      const x = x0 + Math.random() * w;
      rocks.push({
        x, y: dispH - (2 + Math.random() * 12),
        rw: 24 + Math.random() * Math.min(70, w * 0.6), rh: 16 + Math.random() * 26,
        c: Math.random() < 0.5 ? '#2A4750' : '#21404A',
      });
    }
    const n = Math.max(3, Math.round(w / 15));
    for (let i = 0; i < n; i++) {
      const x = x0 + Math.random() * w;
      const nearEdge = 1 - Math.min(1, Math.abs(x - edgeX) / w);
      kelp.push(makeKelp(ctx, {
        x, h: dispH * (0.5 + 0.46 * nearEdge + Math.random() * 0.14),
        col: makeKelpColor(),
        lw: 5 + nearEdge * 6 + Math.random() * 3, phase: Math.random() * Math.PI * 2,
      }, true));
    }
  };
  wall(0, ax0, ax0); wall(ax1, dispW, ax1);
  B.kelp = kelp; B.rocks = rocks;
}

// Air above the cove. Keep the same five rolls per cloud and six per boat:
// changing the illustration must not move the game's random sequence.
function buildSky(ctx, dispW, ay0) {
  const grad = ctx.createLinearGradient(0, 0, 0, Math.max(1, ay0));
  grad.addColorStop(0, '#7bc6e6');
  grad.addColorStop(.68, '#d7f3f5');
  grad.addColorStop(1, '#fff0d3');
  const clouds = Array.from({ length: Math.max(2, Math.round((dispW * ay0) / 55000)) }, () => ({
    x: Math.random() * dispW, y: (0.21 + Math.random() * .52) * ay0,
    s: 0.55 + Math.random() * 1.1, v: 4 + Math.random() * 7, a: 0.3 + Math.random() * 0.3,
  }));
  const boats = [];
  if (ay0 > 56) {
    const fit = (ay0 - 10) / BOAT_H;
    for (let i = 0, n = Math.max(1, Math.round(dispW / 850)); i < n; i++) {
      // Start clear of the goal in the middle on wider displays too.
      const lane = (i + .5) / n;
      const start = lane === .5 ? (n === 1 ? .75 : .64) : lane;
      const boat = {
        x: (start + (Math.random() - .5) * .08) * dispW, v: 7 + Math.random() * 9,
        s: Math.min(1.1 + Math.random() * .65, fit),
        dir: Math.random() < .5 ? 1 : -1,
        flag: Math.random() < .5 ? PALETTE.brand.BUOY : '#dc3849',
        phase: Math.random() * Math.PI * 2,
      };
      if (dispW <= 850) {
        // On phones the goal sits below the stats. Keep the boat in the
        // opening between that panel and the tools, even with motion off.
        const left = 12 + Math.min(.56 * dispW, 230);
        const right = dispW - 20 - 2 * Math.max(36, Math.min(46, dispW * .085));
        const gap = Math.max(30, right - left);
        boat.s = Math.min(boat.s, gap / 72);
        // The hull is wider than the mast. It can extend below the tools.
        boat.x = left + gap / 2 + 12 * boat.s;
        boat.drift = Math.max(2, gap / 2 - 33 * boat.s);
      }
      boats.push(boat);
    }
  }
  return { grad, clouds, boats, sloop: boats.length ? makeSloop(ctx) : null };
}

// — Bottom: sandy seabed (graded shades) with ripples, pebbles, driftwood, boulders, eelgrass
//   and dunes; a depth-fog dissolves the seam so the seabed emerges from the murk, not a line.
function buildSeabed(ctx, dispW, ay1, dispH) {
  const h = dispH - ay1;
  const grad = ctx.createLinearGradient(0, ay1, 0, dispH);
  grad.addColorStop(0.0, PALETTE.water.floor);
  grad.addColorStop(0.2, '#33403C');
  grad.addColorStop(0.46, '#7E7058');
  grad.addColorStop(0.68, '#C7B591');
  grad.addColorStop(0.87, '#AD9B7C');
  grad.addColorStop(1.0, '#927C5C');
  const hazeH = Math.min(h * 0.62, 150);
  const haze = ctx.createLinearGradient(0, ay1, 0, ay1 + hazeH);
  haze.addColorStop(0.0, 'rgba(11,40,50,0.96)');
  haze.addColorStop(0.5, 'rgba(11,40,50,0.5)');
  haze.addColorStop(1.0, 'rgba(11,40,50,0)');
  const yIn = (lo, hi) => ay1 + h * (lo + Math.random() * (hi - lo));
  const dunes = Array.from({ length: Math.max(2, Math.round(dispW / 340)) }, () => ({
    x: Math.random() * dispW, y: ay1 + h * (0.22 + Math.random() * 0.2),
    rw: 130 + Math.random() * 240, rh: 26 + Math.random() * 34,
    c: Math.random() < 0.5 ? '#5E5440' : '#6C6049',
  }));
  const ripples = Array.from({ length: Math.max(3, Math.round(dispW / 110)) }, () => ({
    x: Math.random() * dispW, y: yIn(0.32, 0.85), w: 40 + Math.random() * 120, a: 0.05 + Math.random() * 0.06,
  }));
  const pebbles = Array.from({ length: Math.max(8, Math.round(dispW / 38)) }, () => ({
    x: Math.random() * dispW, y: yIn(0.28, 0.95), r: 1.4 + Math.random() * 3,
    c: Math.random() < 0.5 ? '#B6A488' : '#8E8270',
  }));
  const rocks = Array.from({ length: Math.max(2, Math.round(dispW / 210)) }, () => ({
    x: Math.random() * dispW, y: yIn(0.4, 0.9), rw: 16 + Math.random() * 40, rh: 9 + Math.random() * 18,
    c: Math.random() < 0.5 ? '#8B8472' : '#6E6857',
  }));
  const driftwood = Array.from({ length: Math.max(1, Math.round(dispW / 520)) }, () => ({
    x: 40 + Math.random() * (dispW - 80), y: yIn(0.45, 0.85), len: 60 + Math.random() * 90,
    ang: -0.5 + Math.random(), thick: 5 + Math.random() * 5, c: Math.random() < 0.5 ? '#5C4A38' : '#6B5A46',
  }));
  const grass = Array.from({ length: Math.max(3, Math.round(dispW / 150)) }, () => makeGrass({
    x: Math.random() * dispW, baseY: yIn(0.2, 0.55), blades: 4 + (Math.random() * 4 | 0),
    h: 22 + Math.random() * Math.min(64, h * 0.85), width: 10 + Math.random() * 16,
    fill: `hsl(${160 + Math.random() * 22}, 40%, ${15 + Math.random() * 7}%)`, phase: Math.random() * Math.PI * 2,
  }));
  return { grad, haze, hazeH, dunes, ripples, pebbles, rocks, driftwood, grass };
}

// Deep backdrop over the whole canvas (covers any strip). The opaque play field is painted
// over its own rect next; sky/seabed paint over their strips.
export function drawDeepBackdrop(ctx, view) {
  ctx.fillStyle = (B && B.deepGrad) || PALETTE.water.floor;
  ctx.fillRect(0, 0, view.dispW, view.dispH);
}

// Border layers behind the play field (seabed, sky + clouds, side-wall rocks).
export function drawBorderBack(ctx, view, world, t, reducedMotion = false, bd = false) {
  if (!B) return;
  if (B.hasTopBottom) { drawSeabed(ctx, t, reducedMotion, bd); drawSkyBack(ctx, t, reducedMotion); }
  if (B.hasSides) drawSideWallRocks(ctx, bd);
}

// Border layers IN FRONT of the play field: side kelp walls, the wavy water surface + edge vignette.
export function drawBorderFront(ctx, view, world, t, reducedMotion = false) {
  if (!B) return;
  if (B.hasSides) drawSideWallKelp(ctx, t, reducedMotion);
  if (B.hasTopBottom) {
    if (B.sky.boats.length) drawBoats(ctx, t, reducedMotion);
    drawWaterline(ctx, B.ay0, B.dispW, t, reducedMotion);
  }
  drawEdgeVignette(ctx);
}

function drawSideWallRocks(ctx, bd = false) {
  if (bd) return; // static base rocks -- the art provides them in backdrop mode
  for (const r of B.rocks) {
    ctx.fillStyle = r.c;
    ctx.beginPath(); ctx.ellipse(r.x, r.y, r.rw, r.rh, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(237,241,243,0.05)';
    ctx.beginPath(); ctx.ellipse(r.x - r.rw * 0.3, r.y - r.rh * 0.4, r.rw * 0.5, r.rh * 0.4, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function drawSideWallKelp(ctx, t, reduced) {
  // The border is drawn over the animals. Leave the entire playfield visible.
  const { dispH, dispW, ax0, ax1 } = B;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, ax0, dispH);
  ctx.rect(ax1, 0, dispW - ax1, dispH);
  ctx.clip();
  for (const k of B.kelp) drawPlant(ctx, k, dispH, 0, t * .66, reduced, .82);
  ctx.restore();
}

function drawSkyBack(ctx, t, reduced) {
  const { dispW, ay0 } = B, S = B.sky;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, dispW, ay0); ctx.clip();
  ctx.fillStyle = S.grad; ctx.fillRect(0, 0, dispW, ay0);
  for (const c of S.clouds) {
    const x = reduced ? c.x : _mod(c.x + t * c.v + 100, dispW + 200) - 100;
    drawCloud(ctx, x, c.y, Math.min(ay0 / 44, c.s), c.a);
  }
  // Two distant headlands in the sea mist.
  ctx.save();
  ctx.translate(0, ay0);
  ctx.scale(dispW, Math.min(ay0, 180));
  ctx.fillStyle = '#67acbc59';
  ctx.beginPath();
  ctx.moveTo(0, -.34);
  ctx.bezierCurveTo(.12, -.3, .11, -.16, .19, -.19);
  ctx.bezierCurveTo(.25, -.22, .31, -.05, .49, -.09);
  ctx.lineTo(.54, 0); ctx.lineTo(0, 0); ctx.fill();
  ctx.fillStyle = '#5294ab55';
  ctx.beginPath();
  ctx.moveTo(.73, 0);
  ctx.bezierCurveTo(.8, -.18, .84, -.08, .9, -.19);
  ctx.quadraticCurveTo(.95, -.28, 1, -.25);
  ctx.lineTo(1, 0); ctx.fill();
  ctx.restore();
  ctx.restore();
}

// Keep the narrow sail and the scrolling wave on the same frame clock.
function drawBoats(ctx, t, reduced) {
  const { dispW, ay0, sky: S } = B;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, dispW, ay0); ctx.clip();
  for (const bo of S.boats) {
    let x = bo.x;
    if (!reduced) {
      x = bo.drift
        ? bo.x + bo.drift * Math.sin(bo.phase + t * bo.v / Math.max(48, bo.drift))
        : _mod(bo.x + t * bo.v * bo.dir + 140, dispW + 280) - 140;
    }
    drawBoat(ctx, S.sloop, bo, x, ay0, reduced ? 0 : t * 1.6);
  }
  ctx.restore();
}

function drawCloud(ctx, x, y, s, a) {
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#F4F8FA';
  ctx.translate(x, y); ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(-60, 2);
  ctx.quadraticCurveTo(-40, 1, -28, -5);
  ctx.bezierCurveTo(-8, -15, 2, -15, 12, -6);
  ctx.quadraticCurveTo(32, -9, 41, -2);
  ctx.lineTo(60, 0);
  ctx.quadraticCurveTo(7, 6, -60, 2);
  ctx.fill(); ctx.restore();
}

// Port view. Cache the painted paths on resize; only the pennant, foam
// and the whole boat's pose respond to the swell.
function makeSloop(ctx) {
  const ink = C.shade, ivory = '#fff9e6';
  const main = ctx.createLinearGradient(-24, -23, 3, -29);
  main.addColorStop(0, '#d33936');
  main.addColorStop(.58, '#ff7042');
  main.addColorStop(1, '#ffb357');
  const jib = ctx.createLinearGradient(4, -26, 34, -35);
  jib.addColorStop(0, '#86b8ce');
  jib.addColorStop(.5, ivory);
  jib.addColorStop(1, '#ffffff');
  const hull = ctx.createLinearGradient(0, -11, 0, 1);
  hull.addColorStop(0, '#226084');
  hull.addColorStop(1, ink);
  return [
    // Mast, stays and boom.
    [ink, 'M1 -69h1.7L4 -11H2ZM-30 -22L3 -20V-18L-29 -20Z'],
    ['#214e6590', 'M-37 -10L1 -63L39 -13L2 -61Z'],
    // Cambered mainsail, broad reefing band and panel seams.
    [main, 'M0 -61Q-19 -48 -28 -22Q-17 -20 1 -20Z'],
    [ivory, 'M-22.9 -34Q-12 -30 1 -30V-26Q-11 -26 -24.9 -29Z'],
    ['#ffe7b0ba', 'M-15 -46Q-8 -43 1 -43V-42Q-8 -42 -15 -46M-27 -23L1 -21V-20Z'],
    // Jib, coral foot and leech shadow.
    ['#39728b', 'M4 -59Q24 -45 35 -14Q23 -18 7 -17Q13 -35 4 -59'],
    [jib, 'M4 -59Q23 -44 34 -15Q23 -19 8 -18Q14 -36 4 -59'],
    ['#ee7449', 'M9.3 -23Q18 -24 32.5 -19L31 -22.5Q19 -27 9.8 -26Z'],
    // Glazed coachroof, swept bow, sheer stripe and portlights.
    [ink, 'M-22 -8L-16 -17H9Q13 -17 22 -10Z'],
    [ivory, 'M-20 -8L-15 -16H9L20 -9Z'],
    ['#1b5776', 'M-16 -11L-14 -14.5H-8L-9 -11ZM-7 -11L-6 -14.5H0V-11ZM2 -11V-14.5H9L14 -11Z'],
    [ink, 'M-40 -12Q-6 -7 41 -15Q37 -5 26 2H-29Q-38 -3 -40 -12'],
    [hull, 'M-38 -10Q-4 -5 38 -13Q32 -2 23 1H-26Q-35 -3 -38 -10'],
    [ivory, 'M-38 -11Q-6 -6 39 -14L38 -12Q-5 -4 -37 -9Z'],
    [PALETTE.brand.BUOY, 'M-34 -4Q-4 -2 32 -5L29 -2Q-2 0 -31 -2Z'],
    ['#dffaff', ['M15 -6', 'M21 -6.5', 'M27 -7']
      .map(start => start + 'a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0').join('')],
  ].map(([paint, d]) => ({ paint, path: new Path2D(d) }));
}

// Keep the crest and the yacht above the fixed playfield. Sample the
// same swell at bow and stern so pitching follows the slope of the wave.
const swell = (x, phase) => 2 * Math.sin(x * .025 + phase) - 2;
function drawBoat(ctx, parts, boat, x, y, phase) {
  const { s, dir } = boat;
  const span = 30 * s;
  const right = swell(x + span, phase), left = swell(x - span, phase);
  const flutter = Math.sin(phase * 2.4 + boat.phase);
  ctx.save();
  ctx.translate(x, y + (right + left) * .5);
  ctx.rotate(Math.atan2(right - left, 2 * span));
  ctx.scale(dir * s, s);
  for (const part of parts) {
    ctx.fillStyle = part.paint;
    ctx.fill(part.path);
  }
  ctx.fillStyle = boat.flag;
  ctx.beginPath();
  ctx.moveTo(1, -69);
  ctx.bezierCurveTo(-6, -72, -8, -66 - flutter, -17, -68 + 2 * flutter);
  ctx.quadraticCurveTo(-9, -65 + flutter, 1, -62);
  ctx.fill();
  ctx.fillStyle = C.glint;
  ctx.beginPath();
  ctx.moveTo(-62, -1.5);
  ctx.quadraticCurveTo(-52, -1, -47, -3 - flutter);
  ctx.quadraticCurveTo(-44, -1, -35, -3 + flutter);
  ctx.lineTo(-27, -1);
  ctx.lineTo(23, -.5);
  ctx.quadraticCurveTo(30, -1, 35, -4 - flutter);
  ctx.lineTo(41, 0);
  ctx.lineTo(22, 1);
  ctx.lineTo(-31, 1);
  ctx.fill();
  ctx.restore();
}

function drawWaterline(ctx, y, w, t, reduced) {
  const ph = reduced ? 0 : t * 1.6;
  ctx.save();
  ctx.beginPath(); ctx.moveTo(0, y + swell(0, ph));
  for (let x = 8; x < w; x += 8) ctx.lineTo(x, y + swell(x, ph));
  ctx.lineTo(w, y + swell(w, ph));
  ctx.strokeStyle = C.glint; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.lineTo(w, y); ctx.lineTo(0, y); ctx.closePath();
  ctx.fillStyle = '#40c6d9bb'; ctx.fill();
  ctx.restore();
}

function drawSeabed(ctx, t, reduced, bd = false) {
  const { dispW, ay1, dispH } = B, S = B.seabed;
  if (!bd) { // opaque sand + static dunes/ripples/pebbles/driftwood/rocks — the art supplies these
  ctx.fillStyle = S.grad; ctx.fillRect(0, ay1, dispW, dispH - ay1);
  for (const d of S.dunes) {
    ctx.fillStyle = d.c;
    ctx.beginPath(); ctx.ellipse(d.x, d.y, d.rw, d.rh, 0, 0, Math.PI * 2); ctx.fill();
  }
  for (const r of S.ripples) {
    ctx.strokeStyle = `rgba(74,60,42,${r.a})`; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(r.x - r.w / 2, r.y); ctx.quadraticCurveTo(r.x, r.y - 5, r.x + r.w / 2, r.y); ctx.stroke();
  }
  for (const p of S.pebbles) { ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
  for (const d of S.driftwood) drawDriftwood(ctx, d);
  for (const r of S.rocks) {
    ctx.fillStyle = r.c; ctx.beginPath(); ctx.ellipse(r.x, r.y, r.rw, r.rh, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(237,241,243,0.08)';
    ctx.beginPath(); ctx.ellipse(r.x - r.rw * 0.3, r.y - r.rh * 0.35, r.rw * 0.5, r.rh * 0.4, 0, 0, Math.PI * 2); ctx.fill();
  }
  } // end if (!bd) — static seabed
  for (const g of S.grass) {
    drawPlant(ctx, g, bd ? dispH : g.baseY, 0, t, reduced, .8);
  }
  if (!bd) { ctx.fillStyle = S.haze; ctx.fillRect(0, ay1, dispW, S.hazeH); }
}

function drawDriftwood(ctx, d) {
  ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.ang);
  ctx.strokeStyle = d.c; ctx.lineWidth = d.thick; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-d.len / 2, 0); ctx.quadraticCurveTo(0, -6, d.len / 2, 2); ctx.stroke();
  ctx.lineWidth = d.thick * 0.6;
  ctx.beginPath(); ctx.moveTo(d.len * 0.1, -1); ctx.lineTo(d.len * 0.25, -d.len * 0.22); ctx.stroke();
  ctx.restore();
}

// Soft inner vignette seating the field — only on the side edges (kelp walls); the surface
// waterline and seabed shadow handle the top/bottom transition.
function drawEdgeVignette(ctx) {
  if (!B.hasSides) return;
  const { ax0, ay0, ax1, ay1 } = B, ah = ay1 - ay0;
  const SH = 'rgba(11,40,50,0.5)', CLR = 'rgba(11,40,50,0)', V = 24;
  let g = ctx.createLinearGradient(ax0, 0, ax0 + V, 0); g.addColorStop(0, SH); g.addColorStop(1, CLR);
  ctx.fillStyle = g; ctx.fillRect(ax0, ay0, V, ah);
  g = ctx.createLinearGradient(ax1, 0, ax1 - V, 0); g.addColorStop(0, SH); g.addColorStop(1, CLR);
  ctx.fillStyle = g; ctx.fillRect(ax1 - V, ay0, V, ah);
}
