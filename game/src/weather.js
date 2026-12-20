// weather.js — snow particles, wind streaks and gusting crosswind. Snow
// density is per-mission: a few dawn flakes on the medicine run, a full
// whiteout on the night leg home.

import { makeRng } from './terrain.js';

export class Weather {
  constructor() {
    this.rng = makeRng(777001);
    this.flakes = [];
    for (let i = 0; i < 900; i++) {
      this.flakes.push({ x: this.rng(), y: this.rng(), z: this.rng(), s: 0.6 + this.rng() * 1.7 });
    }
    this.streaks = [];
    for (let i = 0; i < 60; i++) this.streaks.push({ x: this.rng(), y: this.rng(), len: 0.5 + this.rng() });
    this.time = 0;
  }

  // Gusting wind around the mission mean: slow swells plus chop.
  windAt(mission, t) {
    const g = mission.gust;
    const swell = Math.sin(t * 0.45) * 0.6 + Math.sin(t * 1.7 + 2.1) * 0.4;
    return {
      x: mission.wind.x + swell * g,
      z: mission.wind.z + Math.cos(t * 0.6 + 1.3) * g * 0.55,
    };
  }

  // Draw snow in screen space, blown sideways by wind and rushing past with
  // airspeed. `intensity` 0..1 from the mission.
  drawSnow(ctx, w, h, intensity, windX, speed, dt) {
    if (intensity <= 0.01) return;
    this.time += dt;
    const count = Math.floor(this.flakes.length * Math.min(1, intensity));
    const fall = 26 + intensity * 60;
    const drift = windX * 9 + speed * 0.35;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (let i = 0; i < count; i++) {
      const f = this.flakes[i];
      f.y += (fall * f.s * dt) / h;
      f.x += ((drift * f.s + Math.sin(this.time * 2 + i) * 14) * dt) / w;
      if (f.y > 1) { f.y -= 1; f.x = this.rng(); }
      if (f.x > 1) f.x -= 1; else if (f.x < 0) f.x += 1;
      const size = f.s * (1.1 + intensity * 1.5);
      ctx.globalAlpha = 0.35 + f.z * 0.6;
      ctx.fillRect(f.x * w, f.y * h, size, size * (1 + speed / 55));
    }
    ctx.globalAlpha = 1;
    // Whiteout veil: the world washes toward white as the storm builds.
    if (intensity > 0.55) {
      ctx.fillStyle = `rgba(232,238,246,${(intensity - 0.55) * 0.34})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // Slipstream streaks at the screen edges when fast or in strong wind.
  drawStreaks(ctx, w, h, speed, dt) {
    if (speed < 34) return;
    const alpha = Math.min(0.4, (speed - 34) / 130);
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (const s of this.streaks) {
      s.x -= dt * (0.5 + speed / 60);
      if (s.x < -0.1) { s.x = 1.05; s.y = this.rng(); }
      const edge = Math.abs(s.y - 0.5) * 2;         // only near top/bottom edges
      if (edge < 0.45) continue;
      const x = s.x * w, y = s.y * h;
      ctx.moveTo(x, y);
      ctx.lineTo(x + s.len * speed * 0.55, y);
    }
    ctx.stroke();
  }
}
