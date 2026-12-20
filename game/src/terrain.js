// terrain.js — the alpine valley: seeded heightfield, river, pine forest,
// four landing strips, village and hangar buildings, and the software-3D
// polygon renderer (canvas 2D, manual perspective projection, painter sort).
//
// World axes: x = east, y = up, z = south. Heading 0 faces north (-z) and
// grows clockwise seen from above, so forward = (sin h, 0, -cos h).
// Everything is deterministic: one seeded PRNG drives noise and decoration.

export function makeRng(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Value noise on an integer lattice, hashed from the seed. Smoothstep blend.
function latticeHash(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  h = (h * 1274126177) >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}
export function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = latticeHash(ix, iz), b = latticeHash(ix + 1, iz);
  const c = latticeHash(ix, iz + 1), d = latticeHash(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
function fbm(x, z) {
  return valueNoise(x, z) * 0.55 + valueNoise(x * 2.13 + 7.3, z * 2.13 + 3.1) * 0.3
    + valueNoise(x * 4.7 + 13.7, z * 4.7 + 9.2) * 0.15;
}
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- strips ---
// The four landing places of the valley. `heading` is the strip direction a
// pilot lands on; `elev` is the flattened plateau height; `surface` picks the
// strip colour (packed snow, gravel, forest clearing).
export const STRIPS = {
  base:    { id: 'base',    name: 'Kestrel Base',    x: 0,    z: 700,   heading: 0,     length: 460, width: 34, elev: 6,   surface: 'snow' },
  village: { id: 'village', name: 'Alder Village',   x: -300, z: -1500, heading: 0.32,  length: 360, width: 30, elev: 26,  surface: 'gravel' },
  summit:  { id: 'summit',  name: 'Summit Strip',    x: 560,  z: -2950, heading: -0.5,  length: 250, width: 26, elev: 305, surface: 'snow' },
  clearing:{ id: 'clearing',name: 'Pine Clearing',   x: -660, z: -2350, heading: 0.9,   length: 230, width: 30, elev: 120, surface: 'clearing' },
};
export const STRIP_LIST = [STRIPS.base, STRIPS.village, STRIPS.summit, STRIPS.clearing];

export function stripPoint(strip, along, across) {
  const fx = Math.sin(strip.heading), fz = -Math.cos(strip.heading);
  const rx = Math.cos(strip.heading), rz = Math.sin(strip.heading);
  return { x: strip.x + fx * along + rx * across, z: strip.z + fz * along + rz * across };
}
// Position of a world point in strip coordinates: along (+ past centre),
// across (signed), so landing checks can ask "on the strip, aligned?".
export function stripCoords(strip, x, z) {
  const fx = Math.sin(strip.heading), fz = -Math.cos(strip.heading);
  const rx = Math.cos(strip.heading), rz = Math.sin(strip.heading);
  const dx = x - strip.x, dz = z - strip.z;
  return { along: dx * fx + dz * fz, across: dx * rx + dz * rz };
}
export function onStrip(strip, x, z, pad = 0) {
  const c = stripCoords(strip, x, z);
  return Math.abs(c.along) <= strip.length / 2 + pad && Math.abs(c.across) <= strip.width / 2 + pad;
}

// ---------------------------------------------------------------- height ---
function valleyCenterX(z) { return Math.sin(z * 0.00045) * 260; }
export function riverX(z) { return valleyCenterX(z) - 190 + Math.sin(z * 0.0016 + 1.7) * 70; }

function rawHeight(x, z) {
  const cx = valleyCenterX(z);
  const side = Math.abs(x - cx);
  // Valley floor: gentle undulation, rising slowly toward the north end.
  let h = 4 + fbm(x * 0.004, z * 0.004) * 16 + smoothstep(400, -3400, z) * 60;
  // Mountain walls both sides, craggy with height.
  const wall = smoothstep(480, 1750, side);
  const peaks = 520 + fbm(x * 0.0011 + 31, z * 0.0011 + 17) * 780;
  h += wall * wall * peaks;
  // Foothill shoulder so the tree line has somewhere to sit.
  h += smoothstep(300, 800, side) * 90 * (0.5 + fbm(x * 0.003 + 5, z * 0.003) );
  // River carves a shallow channel through the floor.
  const rd = Math.abs(x - riverX(z));
  h -= smoothstep(46, 8, rd) * 7;
  return h;
}

// Flattened plateaus around each strip so takeoffs and landings have a
// honest, level surface, blended into the mountainside.
export function terrainHeight(x, z) {
  let h = rawHeight(x, z);
  for (const strip of STRIP_LIST) {
    const c = stripCoords(strip, x, z);
    const dAlong = Math.max(0, Math.abs(c.along) - strip.length / 2);
    const dAcross = Math.max(0, Math.abs(c.across) - strip.width / 2);
    const d = Math.hypot(dAlong, dAcross);
    const blend = smoothstep(470, 30, d);
    if (blend > 0) h = lerp(h, strip.elev, blend);
  }
  return h;
}
export function groundHeightAt(x, z) {
  for (const strip of STRIP_LIST) if (onStrip(strip, x, z, 6)) return strip.elev;
  return terrainHeight(x, z);
}

// ------------------------------------------------------------- decoration ---
// Pines and buildings are placed once from the seed; the renderer culls by
// distance each frame.
export const PINES = [];
export const BUILDINGS = [];
(function scatterDecoration() {
  const rng = makeRng(20261220);
  let guard = 0;
  while (PINES.length < 2600 && guard++ < 30000) {
    const x = (rng() * 2 - 1) * 2100;
    const z = 1500 - rng() * 5600;
    const h = terrainHeight(x, z);
    if (h > 560) continue;                       // above the tree line
    if (Math.abs(x - riverX(z)) < 34) continue;  // keep the river clear
    let nearStrip = false;
    for (const s of STRIP_LIST) if (onStrip(s, x, z, 55)) { nearStrip = true; break; }
    if (nearStrip) continue;
    const density = 0.35 + fbm(x * 0.002 + 9, z * 0.002 + 4);
    if (rng() > density) continue;
    PINES.push({ x, z, y: h, size: 11 + rng() * 13, tone: rng() });
  }
  // Kestrel Base: hangar, fuel shed, rescue station, windsock pole base.
  const base = STRIPS.base;
  const hangarAt = stripPoint(base, -150, 78);
  BUILDINGS.push({ kind: 'hangar', x: hangarAt.x, z: hangarAt.z, y: base.elev, heading: base.heading, w: 46, d: 34, h: 15, tone: 0.2 });
  const stationAt = stripPoint(base, -60, 66);
  BUILDINGS.push({ kind: 'station', x: stationAt.x, z: stationAt.z, y: base.elev, heading: base.heading, w: 30, d: 20, h: 11, tone: 0.55 });
  const shedAt = stripPoint(base, 40, 58);
  BUILDINGS.push({ kind: 'shed', x: shedAt.x, z: shedAt.z, y: base.elev, heading: base.heading, w: 16, d: 12, h: 7, tone: 0.8 });
  // Alder Village: a cluster of cabins with lit windows beside the strip.
  const village = STRIPS.village;
  for (let i = 0; i < 14; i++) {
    const along = -170 + rng() * 340;
    const across = (rng() < 0.75 ? 1 : -1) * (52 + rng() * 130);
    const p = stripPoint(village, along, across);
    BUILDINGS.push({ kind: 'cabin', x: p.x, z: p.z, y: terrainHeight(p.x, p.z), heading: village.heading + (rng() - 0.5) * 0.7, w: 11 + rng() * 7, d: 9 + rng() * 5, h: 6 + rng() * 3.5, tone: rng() });
  }
  // Summit: generator hut and fuel drums shed.
  const summit = STRIPS.summit;
  const hutAt = stripPoint(summit, -70, 44);
  BUILDINGS.push({ kind: 'cabin', x: hutAt.x, z: hutAt.z, y: summit.elev, heading: summit.heading, w: 15, d: 11, h: 7, tone: 0.35 });
  // Clearing: the downed snowmobile the SAR beacon belongs to.
  const clearing = STRIPS.clearing;
  const sledAt = stripPoint(clearing, 30, 34);
  BUILDINGS.push({ kind: 'sled', x: sledAt.x, z: sledAt.z, y: clearing.elev, heading: 0.6, w: 5, d: 2.4, h: 1.6, tone: 0.1 });
})();

// --------------------------------------------------------------- palettes ---
// One palette per mission time of day. `fog` is the colour distant terrain
// melts into; `sun` shades slopes; `ambient` lifts shadowed faces.
export const PALETTES = {
  dawn:  { skyTop: '#7fb2e0', skyMid: '#cfdff0', skyLow: '#ffd9a8', fog: [216, 226, 238], fogNear: 800,  fogFar: 2500, sun: [1.0, 0.86, 0.66], sunDir: [0.75, 0.42, 0.35], ambient: 0.58, lampGlow: 0.35 },
  noon:  { skyTop: '#4f97dd', skyMid: '#a8cdf0', skyLow: '#e8f3fb', fog: [205, 224, 240], fogNear: 950,  fogFar: 2700, sun: [1.0, 0.98, 0.92], sunDir: [0.35, 0.9, 0.2],  ambient: 0.62, lampGlow: 0.12 },
  dusk:  { skyTop: '#4a5f96', skyMid: '#c98a6b', skyLow: '#ffb877', fog: [196, 168, 158], fogNear: 620,  fogFar: 2100, sun: [1.0, 0.62, 0.38], sunDir: [-0.8, 0.28, 0.3], ambient: 0.54,  lampGlow: 0.75 },
  night: { skyTop: '#0a1226', skyMid: '#16263f', skyLow: '#2c4258', fog: [38, 52, 72],    fogNear: 240,  fogFar: 1350, sun: [0.55, 0.65, 0.85], sunDir: [-0.3, 0.7, -0.4], ambient: 0.42, lampGlow: 1.0 },
};

function shade(rgb, light, palette, dist) {
  const fogT = clamp((dist - palette.fogNear) / (palette.fogFar - palette.fogNear), 0, 1);
  const r = clamp(rgb[0] * light, 0, 255), g = clamp(rgb[1] * light, 0, 255), b = clamp(rgb[2] * light, 0, 255);
  const fr = lerp(r, palette.fog[0], fogT), fg = lerp(g, palette.fog[1], fogT), fb = lerp(b, palette.fog[2], fogT);
  return `rgb(${fr | 0},${fg | 0},${fb | 0})`;
}

// Colour of one terrain quad from its height, slope and river distance.
function terrainColour(cx, cz, cy, slope) {
  let rgb;
  const rd = Math.abs(cx - riverX(cz));
  if (rd < 42 && cy < 90) rgb = [192, 212, 222];                         // river ice-blue
  else if (slope > 1.05 && cy > 260) rgb = [134, 132, 142];             // bare rock faces
  else if (cy > 380) rgb = [240, 245, 252];                             // high snowfields
  else if (cy > 190) rgb = [228, 236, 246];                             // snow with blue shade
  else if (slope > 0.62) rgb = [172, 180, 190];                         // scree
  else {
    const forest = fbm(cx * 0.0035 + 21, cz * 0.0035 + 8);
    if (forest > 0.52) rgb = [116, 150, 138];                           // pine woods floor
    else if (forest > 0.41) rgb = [176, 200, 200];                      // thin woods, snow through trees
    else rgb = [234, 240, 248];                                         // snowy meadow
  }
  const n = 0.9 + valueNoise(cx * 0.021, cz * 0.021) * 0.18;            // breakup so quads read
  return [rgb[0] * n, rgb[1] * n, rgb[2] * n];
}

// --------------------------------------------------------------- renderer ---
// Camera: position + yaw + pitch. Polygons are pushed with a depth, clipped
// against the near plane, then painted far to near.
export class Renderer {
  constructor(ctx, width, height) {
    this.ctx = ctx; this.w = width; this.h = height;
    this.cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
    this.focal = height * 0.95;
    this.polys = [];
    this.palette = PALETTES.noon;
  }
  setCamera(x, y, z, yaw, pitch) { this.cam = { x, y, z, yaw, pitch }; }
  // World point -> camera space [right, up, forward].
  toCam(x, y, z) {
    const dx = x - this.cam.x, dy = y - this.cam.y, dz = z - this.cam.z;
    const sy = Math.sin(this.cam.yaw), cy = Math.cos(this.cam.yaw);
    // forward axis (sin yaw, -cos yaw); right axis (cos yaw, sin yaw)
    const fwd = dx * sy - dz * cy;
    const right = dx * cy + dz * sy;
    const sp = Math.sin(this.cam.pitch), cp = Math.cos(this.cam.pitch);
    const up = dy * cp - fwd * sp;
    const fwd2 = dy * sp + fwd * cp;
    return [right, up, fwd2];
  }
  project(c) {
    return [this.w / 2 + (c[0] / c[2]) * this.focal, this.h / 2 - (c[1] / c[2]) * this.focal];
  }
  // Add a world-space polygon. Colour is resolved by the caller (fog/light).
  poly(points, colour) {
    const camPts = points.map(p => this.toCam(p[0], p[1], p[2]));
    // Sutherland-Hodgman clip against forward >= 1.2
    let clipped = camPts;
    const out = [];
    for (let i = 0; i < clipped.length; i++) {
      const a = clipped[i], b = clipped[(i + 1) % clipped.length];
      const aIn = a[2] >= 1.2, bIn = b[2] >= 1.2;
      if (aIn) out.push(a);
      if (aIn !== bIn) {
        const t = (1.2 - a[2]) / (b[2] - a[2]);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 1.2]);
      }
    }
    clipped = out;
    if (clipped.length < 3) return;
    let depth = 0;
    for (const c of clipped) depth += c[2];
    depth /= clipped.length;
    this.polys.push({ pts: clipped, colour, depth });
  }
  // A glowing point (runway lamp, window, beacon) drawn after polygons.
  glow(x, y, z, radius, colour, alpha) {
    const c = this.toCam(x, y, z);
    if (c[2] < 2) return;
    const [sx, sy] = this.project(c);
    if (sx < -60 || sx > this.w + 60 || sy < -60 || sy > this.h + 60) return;
    const r = clamp((radius / c[2]) * this.focal, 1.2, 46);
    this.polys.push({ glow: true, sx, sy, r, colour, alpha, depth: c[2] - 0.5 });
  }
  flush() {
    const ctx = this.ctx;
    this.polys.sort((a, b) => b.depth - a.depth);
    for (const p of this.polys) {
      if (p.glow) {
        const grad = ctx.createRadialGradient(p.sx, p.sy, 0, p.sx, p.sy, p.r);
        grad.addColorStop(0, p.colour);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(p.sx, p.sy, p.r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = p.colour;
        ctx.beginPath();
        for (let i = 0; i < p.pts.length; i++) {
          const [sx, sy] = this.project(p.pts[i]);
          if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        }
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = p.colour; ctx.lineWidth = 1.1; ctx.stroke();
      }
    }
    this.polys.length = 0;
  }
}

// Draw sky gradient + distant ridge silhouettes, then queue terrain, strips,
// trees and buildings into the renderer. Caller adds the aircraft, flushes,
// then draws weather particles and HUD on top.
export function drawWorld(r, palette, timeSec) {
  const ctx = r.ctx;
  const sky = ctx.createLinearGradient(0, 0, 0, r.h);
  sky.addColorStop(0, palette.skyTop);
  sky.addColorStop(0.55, palette.skyMid);
  sky.addColorStop(0.78, palette.skyLow);
  sky.addColorStop(1, palette.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, r.w, r.h);
  drawFarRidges(r, palette);

  const camX = r.cam.x, camZ = r.cam.z;
  const step = 64, cells = 42;
  const originX = Math.round(camX / step) * step - cells * step / 2;
  const originZ = Math.round(camZ / step) * step - cells * step / 2;
  // Height samples shared between neighbouring quads.
  const hs = [];
  for (let j = 0; j <= cells; j++) {
    hs.push([]);
    for (let i = 0; i <= cells; i++) hs[j].push(terrainHeight(originX + i * step, originZ + j * step));
  }
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const x0 = originX + i * step, z0 = originZ + j * step;
      const cx = x0 + step / 2, cz = z0 + step / 2;
      const dist = Math.hypot(cx - camX, cz - camZ);
      if (dist > palette.fogFar + 500) continue;
      const h00 = hs[j][i], h10 = hs[j][i + 1], h01 = hs[j + 1][i], h11 = hs[j + 1][i + 1];
      const cy = (h00 + h10 + h01 + h11) / 4;
      const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step;
      // Slope lighting from the sun direction.
      const nx = (h00 - h10) / step, nz = (h00 - h01) / step;
      const inv = 1 / Math.hypot(nx, 1, nz);
      const diffuse = Math.max(0, (nx * palette.sunDir[0] + palette.sunDir[1] + nz * palette.sunDir[2]) * inv);
      const light = palette.ambient + diffuse * 0.34;
      const lit = shade(terrainColour(cx, cz, cy, slope), light, palette, dist);
      r.poly([[x0, h00, z0], [x0 + step, h10, z0], [x0 + step, h11, z0 + step], [x0, h01, z0 + step]], lit);
    }
  }
  drawRiver(r, palette);
  drawStrips(r, palette, timeSec);
  drawPines(r, palette);
  drawBuildings(r, palette);
}

const rgbCache = new Map();
function parseRgb(s) {
  let v = rgbCache.get(s);
  if (!v) { const m = s.match(/\d+/g); v = [+m[0], +m[1], +m[2]]; if (rgbCache.size > 4000) rgbCache.clear(); rgbCache.set(s, v); }
  return v;
}

// Two silhouette ridge lines on the horizon so the valley feels enclosed
// even where the heightfield grid ends.
function drawFarRidges(r, palette) {
  const ctx = r.ctx;
  for (const [dist, height, alpha] of [[5200, 1500, 0.5], [3800, 1050, 0.72]]) {
    ctx.fillStyle = shade([palette.fog[0] * 0.72 + 40, palette.fog[1] * 0.74 + 42, palette.fog[2] * 0.8 + 48], 1, palette, 0);
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    let started = false;
    for (let a = -1.25; a <= 1.25; a += 0.045) {
      const yaw = r.cam.yaw + a;
      const x = r.cam.x + Math.sin(yaw) * dist;
      const z = r.cam.z - Math.cos(yaw) * dist;
      const peak = height * (0.35 + fbm(x * 0.0011 + dist, z * 0.0011) * 1.05);
      const c = r.toCam(x, peak, z);
      const [sx, sy] = r.project([c[0], c[1], Math.max(c[2], 10)]);
      if (!started) { ctx.moveTo(sx, r.h); started = true; }
      ctx.lineTo(sx, sy);
    }
    ctx.lineTo(r.w + 50, r.h);
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// The river as a ribbon of quads following its curve, so it reads as one
// continuous ice-blue line down the valley instead of scattered cells.
function drawRiver(r, palette) {
  const camZ = r.cam.z;
  const stepZ = 55;
  const zStart = Math.round((camZ - 1500) / stepZ) * stepZ;
  for (let z = zStart; z < camZ + 1500; z += stepZ) {
    const x0 = riverX(z), x1 = riverX(z + stepZ);
    const dist = Math.hypot((x0 + x1) / 2 - r.cam.x, z + stepZ / 2 - camZ);
    if (dist > palette.fogFar) continue;
    const y0 = terrainHeight(x0, z) + 2.6;
    const y1 = terrainHeight(x1, z + stepZ) + 2.6;
    if (y0 > 120 || y1 > 120) continue;
    const wHalf = 17;
    r.poly([[x0 - wHalf, y0, z], [x0 + wHalf, y0, z], [x1 + wHalf, y1, z + stepZ], [x1 - wHalf, y1, z + stepZ]],
      shade([70, 122, 166], palette.ambient + 0.34, palette, dist));
  }
}

function drawStrips(r, palette, timeSec) {
  for (const strip of STRIP_LIST) {
    const distC = Math.hypot(strip.x - r.cam.x, strip.z - r.cam.z);
    if (distC > palette.fogFar + 600) continue;
    const hl = strip.length / 2, hw = strip.width / 2;
    const corner = (along, across, lift = 0.35) => {
      const p = stripPoint(strip, along, across);
      return [p.x, strip.elev + lift, p.z];
    };
    const surfaceRgb = strip.surface === 'gravel' ? [122, 112, 100]
      : strip.surface === 'clearing' ? [206, 220, 226] : [214, 226, 238];
    r.poly([corner(-hl, -hw), corner(hl, -hw), corner(hl, hw), corner(-hl, hw)],
      shade(surfaceRgb, palette.ambient + 0.45, palette, distC));
    // Centreline dashes and threshold bars.
    const dashRgb = strip.surface === 'gravel' ? [240, 238, 230] : [70, 92, 120];
    for (let a = -hl + 26; a < hl - 20; a += 44) {
      r.poly([corner(a, -1.1, 0.5), corner(a + 20, -1.1, 0.5), corner(a + 20, 1.1, 0.5), corner(a, 1.1, 0.5)],
        shade(dashRgb, palette.ambient + 0.5, palette, distC));
    }
    for (const end of [-hl + 8, hl - 8]) {
      for (let k = -2; k <= 2; k++) {
        r.poly([corner(end - 5, k * hw * 0.36 - 1.6, 0.5), corner(end + 5, k * hw * 0.36 - 1.6, 0.5),
                corner(end + 5, k * hw * 0.36 + 1.6, 0.5), corner(end - 5, k * hw * 0.36 + 1.6, 0.5)],
          shade(dashRgb, palette.ambient + 0.5, palette, distC));
      }
    }
    // Amber edge lamps: the lifeline on the night run home.
    const lampAlpha = 0.25 + palette.lampGlow * 0.75;
    for (let a = -hl; a <= hl; a += 46) {
      for (const side of [-hw - 2.5, hw + 2.5]) {
        const p = stripPoint(strip, a, side);
        r.glow(p.x, strip.elev + 1.6, p.z, 7, 'rgba(255,176,66,0.95)', lampAlpha);
      }
    }
    // Green threshold lamps at the near end, red at the far end.
    for (const side of [-hw, hw]) {
      const near = stripPoint(strip, -hl, side);
      const far = stripPoint(strip, hl, side);
      r.glow(near.x, strip.elev + 1.8, near.z, 8, 'rgba(80,255,140,0.95)', lampAlpha);
      r.glow(far.x, strip.elev + 1.8, far.z, 8, 'rgba(255,80,70,0.95)', lampAlpha);
    }
  }
  // SAR beacon strobe at the clearing: double flash, visible through snow.
  const sled = BUILDINGS[BUILDINGS.length - 1];
  const phase = timeSec % 1.6;
  if (phase < 0.12 || (phase > 0.28 && phase < 0.4)) {
    r.glow(sled.x, sled.y + 4, sled.z, 26, 'rgba(255,90,60,1)', 0.95);
  }
}

function drawPines(r, palette) {
  const maxDist = Math.min(palette.fogFar, 1900);
  for (const pine of PINES) {
    const dx = pine.x - r.cam.x, dz = pine.z - r.cam.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxDist || dist < 4) continue;
    const s = pine.size;
    const topY = pine.y + s;
    const midY = pine.y + s * 0.45;
    const wLow = s * 0.34, wHigh = s * 0.2;
    // Two crossed cones read as a spruce from any heading.
    const green = [38 + pine.tone * 26, 74 + pine.tone * 30, 52 + pine.tone * 18];
    const snowy = [green[0] + 66, green[1] + 72, green[2] + 66];
    const light = palette.ambient + 0.42;
    const cLow = shade(green, light, palette, dist);
    const cHigh = shade(snowy, light, palette, dist);
    r.poly([[pine.x - wLow, pine.y + s * 0.12, pine.z], [pine.x + wLow, pine.y + s * 0.12, pine.z], [pine.x, midY + s * 0.22, pine.z]], cLow);
    r.poly([[pine.x, pine.y + s * 0.12, pine.z - wLow], [pine.x, pine.y + s * 0.12, pine.z + wLow], [pine.x, midY + s * 0.22, pine.z]], cLow);
    r.poly([[pine.x - wHigh, midY, pine.z], [pine.x + wHigh, midY, pine.z], [pine.x, topY, pine.z]], cHigh);
    r.poly([[pine.x, midY, pine.z - wHigh], [pine.x, midY, pine.z + wHigh], [pine.x, topY, pine.z]], cHigh);
  }
}

// Axis-aligned-in-heading box with a prism roof; windows glow at dusk/night.
function drawBuildings(r, palette) {
  for (const b of BUILDINGS) {
    const dist = Math.hypot(b.x - r.cam.x, b.z - r.cam.z);
    if (dist > palette.fogFar + 400) continue;
    const fx = Math.sin(b.heading), fz = -Math.cos(b.heading);
    const rx = Math.cos(b.heading), rz = Math.sin(b.heading);
    const pt = (along, across, up) => [b.x + fx * along + rx * across, b.y + up, b.z + fz * along + rz * across];
    const hw = b.w / 2, hd = b.d / 2;
    const wallBase = b.kind === 'hangar' ? [148, 60, 48] : b.kind === 'station' ? [232, 226, 210]
      : b.kind === 'sled' ? [196, 64, 44] : [128 + b.tone * 40, 92 + b.tone * 26, 64];
    const roofBase = b.kind === 'hangar' ? [96, 44, 38] : [238, 242, 248];
    const light = palette.ambient + 0.45;
    const wall = shade(wallBase, light, palette, dist);
    const wallDark = shade(wallBase, light * 0.72, palette, dist);
    const roof = shade(roofBase, light + 0.12, palette, dist);
    // Walls: front (+along), back, left, right.
    r.poly([pt(hw, -hd, 0), pt(hw, hd, 0), pt(hw, hd, b.h), pt(hw, -hd, b.h)], wall);
    r.poly([pt(-hw, hd, 0), pt(-hw, -hd, 0), pt(-hw, -hd, b.h), pt(-hw, hd, b.h)], wallDark);
    r.poly([pt(hw, hd, 0), pt(-hw, hd, 0), pt(-hw, hd, b.h), pt(hw, hd, b.h)], wallDark);
    r.poly([pt(-hw, -hd, 0), pt(hw, -hd, 0), pt(hw, -hd, b.h), pt(-hw, -hd, b.h)], wall);
    // Roof prism, ridge along the building length.
    const ridge = b.h + Math.min(hd * 0.55, 6);
    r.poly([pt(-hw, -hd, b.h), pt(hw, -hd, b.h), pt(hw, 0, ridge), pt(-hw, 0, ridge)], roof);
    r.poly([pt(hw, hd, b.h), pt(-hw, hd, b.h), pt(-hw, 0, ridge), pt(hw, 0, ridge)], shade(roofBase, light * 0.85, palette, dist));
    r.poly([pt(hw, -hd, b.h), pt(hw, hd, b.h), pt(hw, 0, ridge)], wall);
    r.poly([pt(-hw, hd, b.h), pt(-hw, -hd, b.h), pt(-hw, 0, ridge)], wallDark);
    if (b.kind === 'hangar') {
      // Big dark door facing the strip.
      r.poly([pt(hw * 0.2, -hd - 0.2, 0), pt(hw * 0.95, -hd - 0.2, 0), pt(hw * 0.95, -hd - 0.2, b.h * 0.78), pt(hw * 0.2, -hd - 0.2, b.h * 0.78)],
        shade([52, 48, 52], light, palette, dist));
    }
    // Lit windows.
    if (palette.lampGlow > 0.2 && b.kind !== 'sled') {
      const wins = b.kind === 'station' ? 5 : 3;
      for (let i = 0; i < wins; i++) {
        const along = -hw + (i + 0.5) * (b.w / wins);
        const p = pt(along, -hd - 0.4, b.h * 0.55);
        r.glow(p[0], p[1], p[2], 2.6, 'rgba(255,196,96,0.95)', 0.35 + palette.lampGlow * 0.6);
      }
    }
  }
}
