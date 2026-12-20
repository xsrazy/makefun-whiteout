// aircraft.js — the bush plane itself: a red-and-cream high-wing taildragger
// built from flat-shaded polygons, transformed by heading/pitch/bank and
// queued into the terrain renderer. Also draws its ground shadow.
//
// Local axes: right = +x, up = +y, forward = +z (nose at +z).

const CREAM = [244, 234, 214];
const RED = [178, 44, 38];
const RED_DARK = [132, 32, 30];
const GLASS = [38, 58, 78];
const TYRE = [34, 34, 38];
const METAL = [120, 124, 130];
const CRATE = [150, 112, 66];

function fogShade(rgb, light, palette, dist) {
  const t = Math.max(0, Math.min(1, (dist - palette.fogNear) / (palette.fogFar - palette.fogNear)));
  const r = rgb[0] * light, g = rgb[1] * light, b = rgb[2] * light;
  return `rgb(${(r + (palette.fog[0] - r) * t) | 0},${(g + (palette.fog[1] - g) * t) | 0},${(b + (palette.fog[2] - b) * t) | 0})`;
}

// Fuselage cross-sections from nose to tail: [forward, halfWidth, top, bottom]
const SECTIONS = [
  [4.6, 0.55, 0.62, -0.55],
  [3.9, 0.78, 0.85, -0.78],
  [2.6, 0.85, 1.05, -0.85],
  [0.6, 0.88, 1.1, -0.88],
  [-1.6, 0.72, 0.92, -0.7],
  [-3.6, 0.42, 0.66, -0.4],
  [-5.0, 0.16, 0.42, -0.12],
];

export function drawAircraft(r, plane, palette, opts = {}) {
  const dist = Math.hypot(plane.x - r.cam.x, plane.y - r.cam.y, plane.z - r.cam.z);
  const light = palette.ambient + 0.55;
  const col = (rgb, mul = 1) => fogShade(rgb, light * mul, palette, dist);

  const ch = Math.cos(plane.heading), sh = Math.sin(plane.heading);
  const cp = Math.cos(plane.pitch), sp = Math.sin(plane.pitch);
  const cb = Math.cos(plane.bank), sb = Math.sin(plane.bank);
  // Local (right, up, fwd) -> world. Bank rolls around the forward axis,
  // pitch around the right axis, heading yaws the result.
  function place(x, y, z) {
    const x1 = x * cb - y * sb;
    const y1 = x * sb + y * cb;
    const y2 = y1 * cp + z * sp;
    const z2 = -y1 * sp + z * cp;
    // forward in world = (sin h, -cos h) on (x,z); right = (cos h, sin h)
    return [
      plane.x + x1 * ch + z2 * sh,
      plane.y + y2,
      plane.z + x1 * sh - z2 * ch,
    ];
  }
  const quad = (a, b, c, d, rgb, mul) => r.poly([place(...a), place(...b), place(...c), place(...d)], col(rgb, mul));
  const tri = (a, b, c, rgb, mul) => r.poly([place(...a), place(...b), place(...c)], col(rgb, mul));

  if (!opts.cockpit) {
    // Fuselage skin between consecutive sections: top, sides, belly.
    for (let i = 0; i < SECTIONS.length - 1; i++) {
      const [zf, wf, tf, bf] = SECTIONS[i];
      const [zb, wb, tb, bb] = SECTIONS[i + 1];
      quad([-wf, tf, zf], [wf, tf, zf], [wb, tb, zb], [-wb, tb, zb], CREAM, 1.04);          // roof
      quad([wf, tf, zf], [wf, bf, zf], [wb, bb, zb], [wb, tb, zb], CREAM, 0.92);           // right side
      quad([-wf, bf, zf], [-wf, tf, zf], [-wb, tb, zb], [-wb, bb, zb], CREAM, 0.8);         // left side
      quad([wf, bf, zf], [-wf, bf, zf], [-wb, bb, zb], [wb, bb, zb], RED_DARK, 0.85);       // belly
      // Red cheatline stripe along both sides.
      const sf = bf + (tf - bf) * 0.42, sb2 = bb + (tb - bb) * 0.42;
      const sf2 = bf + (tf - bf) * 0.62, sb3 = bb + (tb - bb) * 0.62;
      quad([wf + 0.02, sf2, zf], [wf + 0.02, sf, zf], [wb + 0.02, sb2, zb], [wb + 0.02, sb3, zb], RED, 0.95);
      quad([-wf - 0.02, sf, zf], [-wf - 0.02, sf2, zf], [-wb - 0.02, sb3, zb], [-wb - 0.02, sb2, zb], RED, 0.85);
    }
    // Engine cowling face + spinner.
    quad([-0.55, 0.62, 4.62], [0.55, 0.62, 4.62], [0.55, -0.55, 4.62], [-0.55, -0.55, 4.62], RED, 0.95);
    tri([-0.2, 0.2, 4.62], [0.2, 0.2, 4.62], [0, 0.02, 5.25], METAL, 1.05);
    tri([0.2, -0.16, 4.62], [-0.2, -0.16, 4.62], [0, 0.02, 5.25], METAL, 0.9);

    // Cabin glass: windshield + side windows.
    quad([-0.72, 1.02, 2.62], [0.72, 1.02, 2.62], [0.8, 0.42, 3.35], [-0.8, 0.42, 3.35], GLASS, 1.15);
    quad([0.9, 0.95, 2.5], [0.9, 0.95, 0.7], [0.9, 0.38, 0.7], [0.9, 0.38, 2.5], GLASS, 1.05);
    quad([-0.9, 0.95, 0.7], [-0.9, 0.95, 2.5], [-0.9, 0.38, 2.5], [-0.9, 0.38, 0.7], GLASS, 0.95);
    // Passenger silhouettes behind the glass on the rescue leg.
    if (opts.passengers) {
      quad([0.91, 0.78, 1.15], [0.91, 0.78, 0.78], [0.91, 0.45, 0.78], [0.91, 0.45, 1.15], [52, 44, 40], 1);
      quad([-0.91, 0.78, 0.78], [-0.91, 0.78, 1.15], [-0.91, 0.45, 1.15], [-0.91, 0.45, 0.78], [52, 44, 40], 1);
    }

    // High wing with red tips, slight dihedral, flaps at the trailing edge.
    const flapDrop = (plane.flaps || 0) * 0.5;
    for (const side of [1, -1]) {
      const root = [side * 0.7, 1.22, 2.2], tip = [side * 5.6, 1.62, 1.9];
      const rootBack = [side * 0.7, 1.22, 0.35], tipBack = [side * 5.6, 1.62, 0.15];
      quad(root, tip, tipBack, rootBack, CREAM, side > 0 ? 1.06 : 0.98);
      quad([side * 4.5, 1.53, 1.97], tip, tipBack, [side * 4.5, 1.53, 0.2], RED, 1.0);
      // Underside.
      quad(tip, root, rootBack, tipBack, CREAM, 0.68);
      // Flap / aileron strip, droops with flap setting.
      const fx0 = side * 0.85, fx1 = side * 3.1;
      const fy = 1.24 - flapDrop;
      quad([fx0, 1.22, 0.35], [fx1, 1.4, 0.27], [fx1, fy + 0.16, -0.28], [fx0, fy, -0.2], RED, 0.92);
      // Wing strut down to the fuselage.
      quad([side * 3.2, 1.42, 1.5], [side * 3.2, 1.42, 1.28], [side * 0.82, -0.55, 1.9], [side * 0.82, -0.55, 2.12], METAL, 0.9);
    }

    // Tail: fin, rudder flash, stabiliser.
    quad([0, 0.4, -3.4], [0, 0.42, -5.05], [0, 1.95, -5.0], [0, 1.7, -4.1], RED, 0.95);
    quad([0.03, 0.42, -5.05], [0.03, 0.4, -3.4], [0.03, 1.7, -4.1], [0.03, 1.95, -5.0], RED_DARK, 0.9);
    for (const side of [1, -1]) {
      quad([0, 0.52, -4.15], [side * 2.1, 0.62, -4.35], [side * 2.1, 0.62, -5.15], [0, 0.52, -5.1], CREAM, 1.0);
      quad([side * 2.1, 0.62, -4.35], [0, 0.52, -4.15], [0, 0.52, -5.1], [side * 2.1, 0.62, -5.15], CREAM, 0.7);
    }

    // Fixed gear: legs, big tundra tyres, tailwheel.
    for (const side of [1, -1]) {
      quad([side * 0.7, -0.7, 2.5], [side * 0.7, -0.7, 2.2], [side * 1.25, -1.95, 2.35], [side * 1.25, -1.95, 2.6], METAL, 0.9);
      drawWheel(r, place, side * 1.3, -2.15, 2.45, 0.52, col);
    }
    drawWheel(r, place, 0, -0.62, -4.8, 0.24, col);

    // Cargo crate lashed under the belly (medicine / fuel drums).
    if (opts.cargo) {
      const cw = 0.62, ct = -0.95, cbm = -1.85;
      quad([-cw, ct, 1.7], [cw, ct, 1.7], [cw, cbm, 1.7], [-cw, cbm, 1.7], CRATE, 0.95);
      quad([cw, ct, 1.7], [cw, ct, -0.6], [cw, cbm, -0.6], [cw, cbm, 1.7], CRATE, 0.85);
      quad([-cw, ct, -0.6], [-cw, ct, 1.7], [-cw, cbm, 1.7], [-cw, cbm, -0.6], CRATE, 0.75);
      quad([cw, cbm, 1.7], [-cw, cbm, 1.7], [-cw, cbm, -0.6], [cw, cbm, -0.6], CRATE, 0.65);
      // Lashing straps.
      quad([cw + 0.02, ct, 1.15], [cw + 0.02, ct, 0.95], [cw + 0.02, cbm, 0.95], [cw + 0.02, cbm, 1.15], RED_DARK, 0.9);
      quad([-cw - 0.02, ct, 0.95], [-cw - 0.02, ct, 1.15], [-cw - 0.02, cbm, 1.15], [-cw - 0.02, cbm, 0.95], RED_DARK, 0.85);
    }
  } else {
    // Cockpit-ish view: cowling top and spinner only, panel drawn by HUD.
    quad([-0.6, 0.55, 4.6], [0.6, 0.55, 4.6], [0.85, 0.3, 2.4], [-0.85, 0.3, 2.4], RED, 0.95);
    tri([-0.2, 0.35, 4.62], [0.2, 0.35, 4.62], [0, 0.18, 5.25], METAL, 1.05);
  }

  // Propeller: two blades at the current angle plus a faint disc when fast.
  const angle = plane.propAngle || 0;
  const bx = Math.cos(angle) * 1.55, by = Math.sin(angle) * 1.55;
  quad([-bx, -by + 0.02, 4.78], [bx, by + 0.02, 4.78], [bx * 0.94, by * 0.94 + 0.16, 4.78], [-bx * 0.94, -by * 0.94 + 0.16, 4.78], [40, 36, 34], 1);
  if ((plane.throttle || 0) > 0.25 || (plane.speed || 0) > 18) {
    const disc = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      disc.push(place(Math.cos(a) * 1.58, Math.sin(a) * 1.58 + 0.02, 4.76));
    }
    r.poly(disc, fogShade([210, 214, 220], light * 0.55, palette, dist));
  }
  // Navigation lights: red left, green right, white tail. Bright at night.
  const glowA = 0.22 + palette.lampGlow * 0.5;
  const lw = place(-5.6, 1.62, 1.0), rw = place(5.6, 1.62, 1.0), tw = place(0, 0.55, -5.15);
  r.glow(lw[0], lw[1], lw[2], 1.7, 'rgba(255,70,60,0.95)', glowA);
  r.glow(rw[0], rw[1], rw[2], 1.7, 'rgba(70,255,130,0.95)', glowA);
  r.glow(tw[0], tw[1], tw[2], 1.5, 'rgba(255,250,235,0.95)', glowA);
}

function drawWheel(r, place, x, y, z, radius, col) {
  const seg = 8;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const w = radius * 0.42;
    r.poly([
      place(x - w, y + Math.sin(a0) * radius, z + Math.cos(a0) * radius),
      place(x + w, y + Math.sin(a0) * radius, z + Math.cos(a0) * radius),
      place(x + w, y + Math.sin(a1) * radius, z + Math.cos(a1) * radius),
      place(x - w, y + Math.sin(a1) * radius, z + Math.cos(a1) * radius),
    ], col(TYRE, i % 2 ? 0.85 : 1.05));
  }
  // Hub cap.
  r.poly([place(x - radius * 0.44, y - radius * 0.3, z - radius * 0.3),
          place(x - radius * 0.44, y + radius * 0.3, z - radius * 0.3),
          place(x - radius * 0.44, y + radius * 0.3, z + radius * 0.3),
          place(x - radius * 0.44, y - radius * 0.3, z + radius * 0.3)], col(METAL, 0.95));
}

// Soft contact shadow: a dark flattened ellipse on the ground, fading with
// height. Drawn as a polygon so it sorts with the terrain.
export function drawShadow(r, plane, groundY, palette) {
  const height = plane.y - groundY;
  if (height > 160) return;
  const fade = Math.max(0, 1 - height / 160);
  const rx = 6.4 + height * 0.05, rz = 5.2 + height * 0.05;
  const ch = Math.cos(plane.heading), sh = Math.sin(plane.heading);
  const pts = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const lx = Math.cos(a) * rx, lz = Math.sin(a) * rz;
    pts.push([plane.x + lx * ch + lz * sh, groundY + 0.55, plane.z + lx * sh - lz * ch]);
  }
  const base = 150 - fade * 62;
  r.poly(pts, fogShade([base, base + 12, base + 30], palette.ambient + 0.4, palette, 0));
}
