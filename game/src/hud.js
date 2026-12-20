// hud.js — the bush-plane instrument panel, drawn on the same canvas:
// airspeed / altitude / vertical-speed dials, attitude ball, compass strip,
// throttle-fuel-damage bars, objective bearing arrow and warning lamps.
// Amber-on-charcoal so it stays readable in a small screenshot, day or night.

const AMBER = '#ffb347';
const CREAM = '#f4ead6';
const PANEL = 'rgba(18,20,24,0.82)';
const RED = '#ff5348';
const GREEN = '#5ee08a';

function dial(ctx, cx, cy, r, label, valueText, frac, ticks, redFrom = -1) {
  ctx.fillStyle = PANEL;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(244,234,214,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  for (let i = 0; i <= ticks; i++) {
    const a = a0 + (a1 - a0) * (i / ticks);
    const inner = i % 2 === 0 ? r * 0.78 : r * 0.86;
    ctx.strokeStyle = redFrom >= 0 && i / ticks >= redFrom ? RED : CREAM;
    ctx.lineWidth = i % 2 === 0 ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
    ctx.stroke();
  }
  const na = a0 + (a1 - a0) * Math.max(0, Math.min(1, frac));
  ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * r * 0.16, cy - Math.sin(na) * r * 0.16);
  ctx.lineTo(cx + Math.cos(na) * r * 0.82, cy + Math.sin(na) * r * 0.82);
  ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(244,234,214,0.75)';
  ctx.font = `600 ${Math.round(r * 0.3)}px system-ui, sans-serif`;
  ctx.fillText(label, cx, cy + r * 0.52);
  ctx.fillStyle = AMBER;
  ctx.font = `700 ${Math.round(r * 0.42)}px system-ui, sans-serif`;
  ctx.fillText(valueText, cx, cy + r * 0.86);
}

function attitudeBall(ctx, cx, cy, r, pitch, bank) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-bank);
  const horizonY = pitch * r * 1.5;
  ctx.fillStyle = '#5b8fc4'; ctx.fillRect(-r * 1.6, -r * 1.6 + horizonY, r * 3.2, r * 1.6);
  ctx.fillStyle = '#7a5c3e'; ctx.fillRect(-r * 1.6, horizonY, r * 3.2, r * 1.6);
  ctx.fillStyle = CREAM; ctx.fillRect(-r * 1.6, horizonY - 1.2, r * 3.2, 2.4);
  ctx.restore();
  ctx.strokeStyle = 'rgba(244,234,214,0.55)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy); ctx.lineTo(cx - r * 0.2, cy + r * 0.16);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.2, cy); ctx.lineTo(cx + r * 0.2, cy + r * 0.16);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
}

function bar(ctx, x, y, w, h, label, frac, colour, text) {
  ctx.fillStyle = PANEL;
  ctx.fillRect(x - 6, y - 17, w + 12, h + 26);
  ctx.strokeStyle = 'rgba(244,234,214,0.4)'; ctx.lineWidth = 1.4;
  ctx.strokeRect(x - 6, y - 17, w + 12, h + 26);
  ctx.fillStyle = 'rgba(244,234,214,0.8)';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 5);
  ctx.textAlign = 'right';
  ctx.fillStyle = AMBER;
  ctx.fillText(text, x + w, y - 5);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h);
}

function compassStrip(ctx, w, headingDeg, targetBearingDeg) {
  const cw = Math.min(520, w * 0.52), cx = w / 2, y = 16;
  ctx.fillStyle = PANEL;
  ctx.fillRect(cx - cw / 2, y, cw, 34);
  ctx.strokeStyle = 'rgba(244,234,214,0.4)'; ctx.lineWidth = 1.4;
  ctx.strokeRect(cx - cw / 2, y, cw, 34);
  const pxPerDeg = cw / 110;
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round(headingDeg / 5) * 5 + d) % 360 + 360) % 360;
    const offset = ((deg - headingDeg + 540) % 360) - 180;
    const x = cx + offset * pxPerDeg;
    if (x < cx - cw / 2 + 4 || x > cx + cw / 2 - 4) continue;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[deg];
    if (cardinal) {
      ctx.fillStyle = cardinal === 'N' ? RED : CREAM;
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillText(cardinal, x, y + 22);
    } else if (deg % 30 === 0) {
      ctx.fillStyle = 'rgba(244,234,214,0.75)';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText(String(deg / 10), x, y + 21);
    } else {
      ctx.fillStyle = 'rgba(244,234,214,0.6)';
      ctx.fillRect(x - 0.8, y + 8, 1.6, 8);
    }
  }
  // Objective bug on the strip.
  if (targetBearingDeg !== null) {
    const offset = ((targetBearingDeg - headingDeg + 540) % 360) - 180;
    const x = cx + Math.max(-cw / 2 + 10, Math.min(cw / 2 - 10, offset * pxPerDeg));
    ctx.fillStyle = GREEN;
    ctx.beginPath();
    ctx.moveTo(x, y + 34); ctx.lineTo(x - 7, y + 24); ctx.lineTo(x + 7, y + 24);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx, y + 2); ctx.lineTo(cx - 6, y - 6 + 8); ctx.lineTo(cx + 6, y - 6 + 8);
  ctx.closePath(); ctx.fill();
}

// state: everything the panel needs, assembled by main.js each frame.
export function drawHud(ctx, w, h, s) {
  const knots = s.speed * 1.944;
  const altFt = Math.max(0, s.altitudeM * 3.281);
  const vsiFpm = s.vspeed * 196.85;
  const headingDeg = ((s.heading * 57.2958) % 360 + 360) % 360;

  compassStrip(ctx, w, headingDeg, s.targetBearingDeg);

  // Objective card, top-left.
  ctx.fillStyle = PANEL;
  ctx.fillRect(14, 14, 330, 74);
  ctx.strokeStyle = 'rgba(244,234,214,0.4)'; ctx.lineWidth = 1.4;
  ctx.strokeRect(14, 14, 330, 74);
  ctx.textAlign = 'left';
  ctx.fillStyle = AMBER;
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText(s.missionTitle.toUpperCase(), 26, 36);
  ctx.fillStyle = CREAM;
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText(s.objective, 26, 58);
  ctx.fillStyle = 'rgba(244,234,214,0.8)';
  ctx.font = '600 13px system-ui, sans-serif';
  const distText = s.targetDistM > 950 ? (s.targetDistM / 1000).toFixed(1) + ' km' : Math.round(s.targetDistM) + ' m';
  ctx.fillText(`${s.targetName} · ${distText} · ${s.cargoLabel}`, 26, 78);

  // Bearing arrow beside the objective card.
  if (s.targetBearingDeg !== null) {
    const rel = ((s.targetBearingDeg - headingDeg + 540) % 360 - 180) * Math.PI / 180;
    const ax = 372, ay = 51;
    ctx.fillStyle = PANEL;
    ctx.beginPath(); ctx.arc(ax, ay, 26, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(244,234,214,0.4)'; ctx.stroke();
    ctx.save();
    ctx.translate(ax, ay); ctx.rotate(rel);
    ctx.fillStyle = GREEN;
    ctx.beginPath();
    ctx.moveTo(0, -17); ctx.lineTo(8, 9); ctx.lineTo(0, 3); ctx.lineTo(-8, 9);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // Warning lamps, top-right.
  const warnings = [];
  if (s.stalled) warnings.push(['STALL', RED]);
  if (s.fuel < 18) warnings.push(['LOW FUEL', RED]);
  else if (s.fuel < 32) warnings.push(['FUEL', AMBER]);
  if (s.damage > 55) warnings.push(['DAMAGE', RED]);
  else if (s.damage > 28) warnings.push(['DAMAGE', AMBER]);
  if (s.gearHint) warnings.push([s.gearHint, AMBER]);
  warnings.forEach(([text, colour], i) => {
    const x = w - 14 - 118, y = 14 + i * 40;
    const blink = colour === RED && Math.floor(s.time * 2.4) % 2 === 0;
    ctx.fillStyle = blink ? 'rgba(120,18,14,0.9)' : PANEL;
    ctx.fillRect(x, y, 118, 32);
    ctx.strokeStyle = colour; ctx.lineWidth = 1.8;
    ctx.strokeRect(x, y, 118, 32);
    ctx.fillStyle = colour;
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, x + 59, y + 21);
  });

  // Bottom instrument cluster: ASI, attitude, ALT, VSI.
  const r = Math.min(58, h * 0.085);
  const cy = h - r - 18;
  const cxMid = w / 2;
  dial(ctx, cxMid - r * 3.35, cy, r, 'AIRSPEED KT', String(Math.round(knots)), knots / 160, 16, 0.82);
  attitudeBall(ctx, cxMid - r * 1.12, cy, r, s.pitch, s.bank);
  dial(ctx, cxMid + r * 1.12, cy, r, 'ALTITUDE FT', String(Math.round(altFt)), (altFt % 1000) / 1000, 10);
  dial(ctx, cxMid + r * 3.35, cy, r, 'VERT FPM', (vsiFpm >= 0 ? '+' : '') + Math.round(vsiFpm / 10) * 10,
    0.5 + vsiFpm / 4000, 10);

  // Left bars: throttle + flaps. Right bars: fuel + damage.
  const barW = 150;
  bar(ctx, 20, h - 96, barW, 13, 'THROTTLE', s.throttle, AMBER, Math.round(s.throttle * 100) + '%');
  bar(ctx, 20, h - 52, barW, 13, 'FLAPS', s.flaps, GREEN, s.flaps === 0 ? 'UP' : s.flaps < 1 ? 'HALF' : 'FULL');
  bar(ctx, w - 20 - barW, h - 96, barW, 13, 'FUEL', s.fuel / 100, s.fuel < 18 ? RED : '#e8b64c', Math.round(s.fuel) + '%');
  bar(ctx, w - 20 - barW, h - 52, barW, 13, 'DAMAGE', s.damage / 100, s.damage > 55 ? RED : '#c96a4a', Math.round(s.damage) + '%');

  // Crosswind indicator above the right bars: arrow + knots, relative to nose.
  const windKt = Math.hypot(s.windX, s.windZ) * 1.944;
  const windFrom = Math.atan2(-s.windX, s.windZ);       // direction wind blows FROM, heading-style
  const relWind = windFrom - s.heading;
  const wx = w - 20 - barW / 2, wy = h - 140;
  ctx.fillStyle = PANEL;
  ctx.fillRect(wx - 62, wy - 20, 124, 40);
  ctx.strokeStyle = 'rgba(244,234,214,0.4)'; ctx.lineWidth = 1.4;
  ctx.strokeRect(wx - 62, wy - 20, 124, 40);
  ctx.save();
  ctx.translate(wx - 38, wy);
  ctx.rotate(relWind + Math.PI);
  ctx.strokeStyle = '#8fd0ff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 11); ctx.lineTo(0, -11);
  ctx.moveTo(-6, -4); ctx.lineTo(0, -12); ctx.lineTo(6, -4);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = CREAM;
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('WIND ' + Math.round(windKt) + ' KT', wx - 18, wy + 5);

  // Heading readout under the compass.
  ctx.fillStyle = PANEL;
  ctx.fillRect(cxMid - 44, 56, 88, 26);
  ctx.fillStyle = AMBER;
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(headingDeg)).padStart(3, '0') + '°', cxMid, 75);

  if (s.message) {
    ctx.font = '700 19px system-ui, sans-serif';
    const tw = ctx.measureText(s.message).width + 36;
    ctx.fillStyle = PANEL;
    ctx.fillRect(cxMid - tw / 2, h * 0.2, tw, 38);
    ctx.strokeStyle = AMBER; ctx.lineWidth = 1.6;
    ctx.strokeRect(cxMid - tw / 2, h * 0.2, tw, 38);
    ctx.fillStyle = CREAM;
    ctx.fillText(s.message, cxMid, h * 0.2 + 26);
  }
}
