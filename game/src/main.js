// main.js — WHITEOUT: The Last Supply Run. Game state machine
// (title -> briefing -> flying -> landing -> service -> ... -> win/loss),
// keyboard/mouse input, chase & cockpit cameras, fuel/damage bookkeeping,
// score, and the deterministic ?shot= scenes used for screenshots.

import { Renderer, PALETTES, STRIPS, stripPoint, drawWorld, groundHeightAt } from './terrain.js';
import { drawAircraft, drawShadow } from './aircraft.js';
import { newPlaneState, stepFlight, missionRating, clamp } from './flight-model.js';
import { MISSIONS, SERVICE_OPTIONS, SERVICE_CREDITS } from './missions.js';
import { drawHud } from './hud.js';
import { Weather } from './weather.js';
import { GameAudio } from './audio.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const renderer = new Renderer(ctx, canvas.width, canvas.height);
const audio = new GameAudio();
let weather = new Weather();

const $ = id => document.getElementById(id);
const SCREENS = ['title-screen', 'briefing-screen', 'landing-screen', 'service-screen',
  'win-screen', 'loss-screen', 'pause-screen'];

const game = {
  screen: 'title',
  paused: false,
  missionIndex: 0,
  fuel: 100,
  damage: 0,
  credits: SERVICE_CREDITS,
  results: [],               // {mission, grade, medal, points}
  plane: newPlaneState(),
  cameraMode: 'chase',
  lookYaw: 0, lookPitch: 0, dragging: false,
  camYaw: 0, camPitch: 0,
  message: '', messageUntil: 0,
  pendingTouchdown: null,
  missionStartFuel: 100, missionStartDamage: 0,
  time: 0,
  stallBeepAt: 0,
  wrongStripWarned: false,
  engineOutWarned: false,
  shot: null,
};

function mission() { return MISSIONS[game.missionIndex]; }
function palette() {
  if (game.paletteOverride) return PALETTES[game.paletteOverride];
  if (game.screen === 'title' || game.screen === 'win') return PALETTES.dawn;
  return PALETTES[mission().palette];
}
function showScreen(name) {
  game.screen = name;
  for (const id of SCREENS) $(id).classList.toggle('visible', id === name + '-screen');
  $('pause-screen').classList.toggle('visible', game.paused && name === 'flying');
}
function showMessage(text, seconds = 3.2) {
  game.message = text;
  game.messageUntil = game.time + seconds;
}

// ------------------------------------------------------------ mission flow ---
function placePlaneAtStrip(stripId, alongOffset = 0) {
  const strip = STRIPS[stripId];
  const p = stripPoint(strip, -strip.length / 2 + 55 + alongOffset, 0);
  const plane = game.plane;
  plane.x = p.x; plane.z = p.z; plane.y = strip.elev + 2.7;
  plane.heading = strip.heading;
  plane.pitch = -0.1; plane.bank = 0;
  plane.speed = 0; plane.vspeed = 0;
  plane.throttle = 0; plane.throttleTarget = 0;
  plane.flaps = 0; plane.onGround = true; plane.stalled = false;
  game.camYaw = strip.heading;
  game.pendingTouchdown = null;
  game.wrongStripWarned = false;
  game.engineOutWarned = false;
}

function startRun() {
  game.missionIndex = 0;
  game.fuel = 100;
  game.damage = 0;
  game.results = [];
  showBriefing();
}

function showBriefing() {
  const m = mission();
  game.missionStartFuel = game.fuel;
  game.missionStartDamage = game.damage;
  placePlaneAtStrip(m.from);
  $('briefing-kicker').textContent = `Mission ${m.id} of 4 · ${STRIPS[m.from].name} → ${STRIPS[m.to].name}`;
  $('briefing-title').textContent = m.title;
  $('briefing-text').textContent = m.briefing;
  const windKt = Math.round(Math.hypot(m.wind.x, m.wind.z) * 1.944);
  $('briefing-facts').innerHTML =
    `<span class="fact">CARGO <b>${m.cargoLabel}</b></span>`
    + `<span class="fact">FUEL <b>${Math.round(game.fuel)}%</b></span>`
    + `<span class="fact">DAMAGE <b>${Math.round(game.damage)}%</b></span>`
    + `<span class="fact">WIND <b>${windKt} KT</b></span>`
    + `<span class="fact">STRIP <b>${STRIPS[m.to].length} M</b></span>`;
  showScreen('briefing');
}

function beginFlight() {
  audio.ensureStarted();
  audio.radio();
  showScreen('flying');
  showMessage(mission().objective, 4);
}

function retryMission() {
  game.fuel = game.missionStartFuel;
  game.damage = game.missionStartDamage;
  if (game.results.length && game.results[game.results.length - 1].mission === mission().id) game.results.pop();
  showBriefing();
}

function onTouchdown(touch) {
  const m = mission();
  audio.touchdown(touch.damage > 12 || touch.fatal);
  if (touch.fatal) {
    loseMission(touch.reason, touch);
    return;
  }
  if (touch.stripId === m.to) {
    game.pendingTouchdown = touch;
    showMessage('Touchdown — brake to a stop (Space)', 4);
  } else if (touch.onStrip) {
    if (!game.wrongStripWarned) {
      game.wrongStripWarned = true;
      showMessage(`That is ${STRIPS[touch.stripId].name} — not your destination. Take off again.`, 4.5);
      audio.radio();
    }
    game.damage = Math.min(100, game.damage + touch.damage);
  } else {
    // Forced landing in the snow: the run ends here either way.
    const reason = game.fuel <= 0
      ? 'Out of fuel, forced down in deep snow short of the strip.'
      : 'Put her down in deep snow off-strip. The valley keeps her until spring.';
    loseMission(reason, touch);
  }
}

function finishMission(touch) {
  const m = mission();
  game.damage = Math.min(100, game.damage + touch.damage);
  if (game.damage >= 100) {
    loseMission('The airframe gave up on touchdown — too much accumulated damage.', touch);
    return;
  }
  const rating = missionRating(touch, game.fuel, game.damage);
  game.results.push({ mission: m.id, title: m.title, grade: touch.grade, medal: rating.medal, points: rating.points });
  audio.radio();
  $('landing-kicker').textContent = `Mission ${m.id} complete · ${STRIPS[m.to].name}`;
  const gradeEl = $('landing-grade');
  gradeEl.textContent = touch.grade;
  gradeEl.className = 'grade-big' + (touch.damage > 20 ? ' bad' : touch.damage > 6 ? ' mid' : '');
  $('landing-params').innerHTML = paramRows([
    ['Touchdown speed', Math.round(touch.knots) + ' kt'],
    ['Descent rate', Math.round(touch.sinkFpm) + ' fpm'],
    ['Bank at touchdown', Math.round(touch.bankDeg) + '°'],
    ['Alignment with strip', Math.round(touch.alignDeg) + '°'],
    ['Flaps', touch.flaps === 0 ? 'UP' : touch.flaps < 1 ? 'HALF' : 'FULL'],
    ['Damage taken', touch.damage + '%'],
    ['Fuel remaining', Math.round(game.fuel) + '%'],
    ['Airframe damage', Math.round(game.damage) + '%'],
  ]);
  const medalEl = $('landing-medal');
  medalEl.textContent = rating.medal;
  medalEl.className = 'medal ' + rating.medal;
  $('landing-note').textContent = m.id === 4 ? 'Home. Everyone is safe.' : 'Cargo delivered.';
  $('landing-button').textContent = m.id === 4 ? 'Debrief' : 'Service stop';
  showScreen('landing');
}

function paramRows(rows) {
  return rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
}

function showService() {
  game.credits = SERVICE_CREDITS;
  renderService();
  showScreen('service');
}
function renderService() {
  $('service-facts').innerHTML =
    `<span class="fact">FUEL <b>${Math.round(game.fuel)}%</b></span>`
    + `<span class="fact">DAMAGE <b>${Math.round(game.damage)}%</b></span>`
    + `<span class="fact">NEXT <b>${MISSIONS[game.missionIndex + 1].title.toUpperCase()}</b></span>`;
  $('service-credits').textContent = game.credits + (game.credits === 1 ? ' CREDIT' : ' CREDITS');
  const grid = $('service-options');
  grid.innerHTML = '';
  for (const option of SERVICE_OPTIONS) {
    const btn = document.createElement('button');
    btn.className = 'service-option';
    btn.innerHTML = `${option.label}<span class="cost">${option.cost} CREDIT${option.cost > 1 ? 'S' : ''}</span>`;
    btn.disabled = game.credits < option.cost
      || (option.id === 'fuel30' && game.fuel >= 100)
      || (option.id !== 'fuel30' && game.damage <= 0);
    btn.onclick = () => {
      if (game.credits < option.cost) return;
      game.credits -= option.cost;
      option.apply(game);
      audio.ensureStarted(); audio.blip(660, 0.1, 0.1);
      renderService();
    };
    grid.appendChild(btn);
  }
}

function finalScore() {
  const missionPoints = game.results.reduce((sum, r) => sum + r.points, 0) * 10;
  return missionPoints + Math.round(game.fuel) * 5 + Math.round(100 - game.damage) * 5;
}
function showWin() {
  const score = finalScore();
  let best = 0;
  try {
    best = Number(localStorage.getItem('whiteout-best') || 0);
    if (score > best) { best = score; localStorage.setItem('whiteout-best', String(score)); }
  } catch (e) { /* storage unavailable: score still shows */ }
  $('win-stamps').innerHTML = game.results.map(r =>
    `<div class="stamp"><small>Mission ${r.mission} · ${r.medal}</small>${r.title}</div>`).join('');
  $('win-params').innerHTML = paramRows([
    ['Landing grades', game.results.map(r => r.grade).join(' · ')],
    ['Fuel remaining', Math.round(game.fuel) + '%'],
    ['Airframe damage', Math.round(game.damage) + '%'],
    ['Score', String(score)],
    ['Best score', String(best)],
  ]);
  const avg = game.results.reduce((s, r) => s + r.points, 0) / Math.max(1, game.results.length);
  const medal = avg >= 82 ? 'GOLD' : avg >= 62 ? 'SILVER' : 'BRONZE';
  const medalEl = $('win-medal');
  medalEl.textContent = medal;
  medalEl.className = 'medal ' + medal;
  // Park her by the rescue station for the debrief backdrop.
  const base = STRIPS.base;
  const p = stripPoint(base, -95, 44);
  Object.assign(game.plane, { x: p.x, z: p.z, y: base.elev + 2.7, heading: 3.7, pitch: -0.1,
    bank: 0, speed: 0, throttle: 0, throttleTarget: 0, flaps: 0, onGround: true });
  showScreen('win');
}

function loseMission(reason, touch) {
  audio.crash();
  const m = mission();
  $('loss-reason').textContent = reason;
  const rows = [
    ['Mission', `${m.id} · ${m.title}`],
    ['Objective', m.objective],
    ['Fuel remaining', Math.round(game.fuel) + '%'],
    ['Airframe damage', Math.round(Math.min(100, game.damage + (touch?.damage || 0))) + '%'],
    ['Missions completed', game.results.length + ' of 4'],
  ];
  if (touch) rows.splice(2, 0, ['Touchdown', `${Math.round(touch.knots)} kt · ${Math.round(touch.sinkFpm)} fpm · ${Math.round(touch.bankDeg)}° bank`]);
  $('loss-params').innerHTML = paramRows(rows);
  showScreen('loss');
}

// ------------------------------------------------------------------ input ---
const keys = new Set();
window.addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  audio.ensureStarted();
  if (e.repeat) return;
  if (e.code === 'KeyF' && game.screen === 'flying') {
    const p = game.plane;
    p.flaps = p.flaps === 0 ? 0.5 : p.flaps < 1 ? 1 : 0;
    audio.blip(440, 0.07, 0.07);
    showMessage('Flaps ' + (p.flaps === 0 ? 'UP' : p.flaps < 1 ? 'HALF' : 'FULL'), 1.4);
  }
  if (e.code === 'KeyC') game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
  if (e.code === 'KeyM') {
    audio.setMuted(!audio.muted);
    showMessage(audio.muted ? 'Sound off' : 'Sound on', 1.4);
  }
  if ((e.code === 'KeyP' || e.code === 'Escape') && game.screen === 'flying') togglePause();
  if (e.code === 'KeyR' && (game.screen === 'flying' || game.screen === 'loss')) retryMission();
  if (e.code === 'Enter') {
    if (game.screen === 'title') startRun();
    else if (game.screen === 'briefing') beginFlight();
    else if (game.screen === 'landing') $('landing-button').click();
    else if (game.screen === 'service') $('service-button').click();
    else if (game.screen === 'win') startRun();
    else if (game.screen === 'loss') retryMission();
  }
});
window.addEventListener('keyup', e => keys.delete(e.code));

let lastPointer = null;
canvas.addEventListener('pointerdown', e => { game.dragging = true; lastPointer = [e.clientX, e.clientY]; audio.ensureStarted(); });
window.addEventListener('pointerup', () => { game.dragging = false; lastPointer = null; });
window.addEventListener('pointermove', e => {
  if (!game.dragging || !lastPointer) return;
  game.lookYaw = clamp(game.lookYaw - (e.clientX - lastPointer[0]) * 0.005, -2.5, 2.5);
  game.lookPitch = clamp(game.lookPitch - (e.clientY - lastPointer[1]) * 0.004, -0.7, 0.7);
  lastPointer = [e.clientX, e.clientY];
});

function togglePause() {
  game.paused = !game.paused;
  $('pause-screen').classList.toggle('visible', game.paused);
}

$('start-button').onclick = () => { audio.ensureStarted(); startRun(); };
$('briefing-button').onclick = beginFlight;
$('landing-button').onclick = () => {
  if (mission().id === 4) showWin();
  else showService();
};
$('service-button').onclick = () => { game.missionIndex++; showBriefing(); };
$('win-button').onclick = startRun;
$('loss-button').onclick = retryMission;
$('loss-restart').onclick = startRun;
$('pause-resume').onclick = togglePause;
$('pause-restart').onclick = () => { game.paused = false; $('pause-screen').classList.remove('visible'); retryMission(); };

// ----------------------------------------------------------------- update ---
function readControls() {
  const pitch = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0)
    - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
  const bank = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0)
    - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const rudder = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
  let throttleDelta = 0;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) throttleDelta += 1;
  if (keys.has('ControlLeft') || keys.has('ControlRight')) throttleDelta -= 1;
  return { pitch, bank, rudder, throttleDelta, brake: keys.has('Space') };
}

function update(dt) {
  game.time += dt;
  if (!game.dragging) {
    game.lookYaw *= Math.max(0, 1 - dt * 1.6);
    game.lookPitch *= Math.max(0, 1 - dt * 1.6);
  }
  if (game.screen !== 'flying' || game.paused) {
    audio.update(0, 0, false);
    return;
  }
  const m = mission();
  const plane = game.plane;
  const controls = readControls();
  if (game.fuel <= 0) {
    plane.throttleTarget = 0;
    controls.throttleDelta = Math.min(0, controls.throttleDelta);
    if (!game.engineOutWarned) {
      game.engineOutWarned = true;
      showMessage('ENGINE OUT — glide for the strip', 5);
      audio.radio();
    }
  }
  const wind = weather.windAt(m, game.time);
  const events = stepFlight(plane, controls, { windX: wind.x, windZ: wind.z }, m.cargoKg, game.damage, dt);

  // Fuel burn follows the throttle lever.
  if (plane.throttle > 0.03 && game.fuel > 0) {
    game.fuel = Math.max(0, game.fuel - (0.1 + plane.throttle * 0.42) * dt);
  }
  if (events.liftoff) {
    game.pendingTouchdown = null;
    showMessage('Airborne — ' + m.objective, 3);
  }
  if (events.touchdown && game.screen === 'flying') onTouchdown(events.touchdown);
  if (game.screen !== 'flying') return;

  // Mission complete once stopped on the destination strip.
  if (game.pendingTouchdown && plane.onGround && plane.speed < 3.5) {
    const touch = game.pendingTouchdown;
    game.pendingTouchdown = null;
    plane.throttleTarget = 0;
    finishMission(touch);
    return;
  }
  // Rolled off the end into the trees at speed.
  if (plane.onGround && plane.speed > 26) {
    const groundY = groundHeightAt(plane.x, plane.z);
    if (Math.abs(plane.y - (groundY + 2.7)) > 6) { /* terrain dropped away: airborne again */ plane.onGround = false; }
  }
  if (plane.stalled && game.time > game.stallBeepAt) {
    game.stallBeepAt = game.time + 0.55;
    audio.stallWarning();
  }
  if (m.beacon && !plane.onGround) {
    const dest = STRIPS[m.to];
    audio.beaconTick(dt, Math.hypot(dest.x - plane.x, dest.z - plane.z));
  }
  audio.update(plane.throttle, plane.speed, true);
}

// ----------------------------------------------------------------- render ---
function lookAtCamera(camPos, target) {
  const dx = target[0] - camPos[0], dy = target[1] - camPos[1], dz = target[2] - camPos[2];
  const yaw = Math.atan2(dx, -dz);
  const pitch = Math.atan2(dy, Math.hypot(dx, dz));
  renderer.setCamera(camPos[0], camPos[1], camPos[2], yaw, pitch);
}

function positionCamera(dt) {
  const plane = game.plane;
  if (game.screen === 'title') {
    // Parked on the apron in front of the hangar, camera out on the strip
    // looking east: plane in the foreground, hangar and peaks behind.
    const base = STRIPS.base;
    const p = stripPoint(base, -70, 40);
    Object.assign(plane, { x: p.x, z: p.z, y: base.elev + 2.7, heading: 3.9, pitch: -0.1,
      bank: 0, speed: 0, throttle: 0, flaps: 0, onGround: true });
    plane.propAngle = game.shot ? 0.7 : game.time * 0.6;
    const sway = game.shot ? 0 : Math.sin(game.time * 0.11) * 6;
    lookAtCamera([p.x - 24 + sway, base.elev + 6, p.z - 21], [p.x + 22, base.elev + 7, p.z + 22]);
    return;
  }
  if (game.screen === 'win') {
    const base = STRIPS.base;
    lookAtCamera([plane.x - 44, base.elev + 9, plane.z + 32], [plane.x + 82, base.elev + 6, plane.z - 34]);
    return;
  }
  if (game.cameraMode === 'cockpit' && game.screen === 'flying') {
    const fx = Math.sin(plane.heading), fz = -Math.cos(plane.heading);
    renderer.setCamera(plane.x + fx * 1.2, plane.y + 1.35, plane.z + fz * 1.2,
      plane.heading + game.lookYaw, plane.pitch * 0.85 + game.lookPitch);
    return;
  }
  // Chase: settle behind the heading, allow mouse look offset, shake near stall.
  let yawDiff = ((plane.heading - game.camYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  game.camYaw += yawDiff * Math.min(1, dt * 3.2);
  const yaw = game.camYaw + game.lookYaw;
  const dist = 27, height = 8.5 + game.lookPitch * 16;
  let shakeX = 0, shakeY = 0;
  if (plane.stalled && !game.shot) {
    shakeX = Math.sin(game.time * 47) * 0.35;
    shakeY = Math.cos(game.time * 53) * 0.3;
  }
  const camX = plane.x - Math.sin(yaw) * dist + shakeX;
  const camZ = plane.z + Math.cos(yaw) * dist;
  let camY = plane.y + height + shakeY;
  const floorY = groundHeightAt(camX, camZ) + 3.2;
  if (camY < floorY) camY = floorY;
  lookAtCamera([camX, camY, camZ],
    [plane.x + Math.sin(plane.heading) * 26, plane.y + 1.5 + plane.pitch * 14, plane.z - Math.cos(plane.heading) * 26]);
}

function render(dt) {
  const w = canvas.width, h = canvas.height;
  renderer.w = w; renderer.h = h;
  renderer.focal = h * 0.95;
  const pal = palette();
  renderer.palette = pal;
  positionCamera(dt);
  drawWorld(renderer, pal, game.shot ? 12.0 : game.time);
  const plane = game.plane;
  drawShadow(renderer, plane, groundHeightAt(plane.x, plane.z), pal);
  const m = mission();
  drawAircraft(renderer, plane, pal, {
    cockpit: game.cameraMode === 'cockpit' && game.screen === 'flying',
    cargo: game.screen === 'title' ? true : m.cargoVisible,
    passengers: m.passengers,
  });
  renderer.flush();

  const snowIntensity = game.screen === 'title' ? 0.14 : m.snow;
  const wind = weather.windAt(m, game.time);
  weather.drawSnow(ctx, w, h, snowIntensity, wind.x, plane.speed, game.shot ? 0.016 : dt);
  if (game.screen === 'flying') weather.drawStreaks(ctx, w, h, plane.speed, dt);

  if (game.screen === 'flying' || game.screen === 'landing') {
    const dest = STRIPS[m.to];
    const dx = dest.x - plane.x, dz = dest.z - plane.z;
    const dist = Math.hypot(dx, dz);
    drawHud(ctx, w, h, {
      speed: plane.speed, altitudeM: plane.y, vspeed: plane.vspeed,
      heading: plane.heading, pitch: plane.pitch, bank: plane.bank,
      throttle: plane.throttle, flaps: plane.flaps,
      fuel: game.fuel, damage: game.damage, stalled: plane.stalled,
      windX: wind.x, windZ: wind.z,
      missionTitle: `Mission ${m.id} · ${m.title}`,
      objective: m.objective,
      targetName: dest.name, targetDistM: dist,
      targetBearingDeg: ((Math.atan2(dx, -dz) * 57.2958) % 360 + 360) % 360,
      cargoLabel: m.cargoLabel,
      gearHint: !plane.onGround && plane.speed * 1.944 < 62 && plane.flaps === 0 && dist < 1400 ? 'FLAPS' : '',
      message: game.time < game.messageUntil ? game.message : '',
      time: game.time,
    });
  }
}

// ------------------------------------------------------------ shot scenes ---
// Deterministic scenes for screenshots: fixed state, fixed clock, fresh
// weather each frame so the render never depends on how long the page sat.
function setupShot(name) {
  game.shot = name;
  game.time = 12.0;
  const plane = game.plane;
  if (name === 'title') {
    showScreen('title');
  } else if (name === 'day') {
    // Daylight approach to Alder Village: river below, strip and cabins ahead.
    game.missionIndex = 0; game.fuel = 84; game.damage = 0;
    game.paletteOverride = 'noon';
    Object.assign(plane, { x: -445, y: 196, z: -1020, heading: 0.3, pitch: 0.03, bank: -0.48,
      speed: 52, vspeed: 1.6, throttle: 0.78, throttleTarget: 0.78, flaps: 0,
      onGround: false, stalled: false, propAngle: 0.9 });
    game.camYaw = plane.heading;
    showScreen('flying');
    showMessage('', 0);
  } else if (name === 'storm') {
    game.missionIndex = 3; game.fuel = 24; game.damage = 18;
    Object.assign(plane, { x: 30, y: 80, z: 1175, heading: -0.055, pitch: -0.05, bank: 0.14,
      speed: 33, vspeed: -2.4, throttle: 0.38, throttleTarget: 0.38, flaps: 1,
      onGround: false, stalled: false, propAngle: 2.1 });
    game.camYaw = plane.heading;
    showScreen('flying');
    showMessage('Runway in sight — amber lamps ahead', 999);
  } else if (name === 'win') {
    game.missionIndex = 3; game.fuel = 21; game.damage = 14;
    game.results = [
      { mission: 1, title: 'Medicine Run', grade: 'GREASED', medal: 'GOLD', points: 91 },
      { mission: 2, title: 'Heavy Lift', grade: 'SMOOTH', medal: 'SILVER', points: 74 },
      { mission: 3, title: 'Lost in the Pines', grade: 'FIRM', medal: 'SILVER', points: 68 },
      { mission: 4, title: 'The Last Light', grade: 'SMOOTH', medal: 'GOLD', points: 84 },
    ];
    showWin();
  } else if (name === 'loss') {
    game.missionIndex = 3; game.fuel = 9; game.damage = 64;
    game.results = game.results.slice(0, 3);
    showScreen('loss');
    $('loss-reason').textContent = 'Slammed in at 1,240 fpm descent in the whiteout.';
    $('loss-params').innerHTML = paramRows([
      ['Mission', '4 · The Last Light'], ['Fuel remaining', '9%'],
      ['Airframe damage', '100%'], ['Missions completed', '3 of 4'],
    ]);
  }
}

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
if (shotName) setupShot(shotName);
else {
  try {
    const best = Number(localStorage.getItem('whiteout-best') || 0);
    if (best > 0) $('best-score').textContent = 'BEST SCORE ' + best;
  } catch (e) { /* no storage */ }
  placePlaneAtStrip('base');
  showScreen('title');
}

let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  if (game.shot) {
    weather = new Weather();
    render(0.016);
  } else {
    update(dt);
    render(dt);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
