// flight-model.js — arcade-but-weighted flight physics for the bush plane:
// throttle momentum, lift from airspeed/pitch/flaps, stall with nose-drop,
// bank-to-turn, rudder, crosswind drift, cargo weight, damage, ground
// handling, and the landing evaluation that grades every touchdown.

import { groundHeightAt, onStrip, STRIP_LIST } from './terrain.js';

const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const lerp = (a, b, t) => a + (b - a) * t;

export function newPlaneState() {
  return {
    x: 0, y: 10, z: 700,
    heading: 0, pitch: 0, bank: 0,
    speed: 0,            // m/s along the flight path
    vspeed: 0,           // m/s vertical, for the VSI and landing grade
    throttle: 0,         // 0..1 lever position (spools with lag)
    throttleTarget: 0,
    flaps: 0,            // 0, 0.5, 1
    onGround: true,
    propAngle: 0,
    stalled: false,
    groundSpeed: 0,
  };
}

// Performance numbers, all nudged by cargo weight and damage.
export function performance(cargoKg, damage) {
  const weight = 1 + cargoKg / 900;               // 0..~1.5
  const hurt = 1 - damage / 100 * 0.45;
  return {
    maxSpeed: 78 * hurt / Math.sqrt(weight),
    climbRate: 11 * hurt / weight,
    stallSpeed: 21 * Math.sqrt(weight) * (2 - hurt),
    rotateSpeed: 24 * Math.sqrt(weight),
    accel: 9.5 * hurt / weight,
  };
}

// controls: {pitch, bank, rudder} each -1..1, throttleDelta, brake bool.
// env: {windX, windZ} m/s. Returns events: {touchdown, crashed, reason}.
export function stepFlight(plane, controls, env, cargoKg, damage, dt) {
  const perf = performance(cargoKg, damage);
  const events = {};
  dt = Math.min(dt, 0.05);

  // Throttle lever moves, engine spools behind it.
  plane.throttleTarget = clamp(plane.throttleTarget + controls.throttleDelta * dt * 0.55, 0, 1);
  plane.throttle += (plane.throttleTarget - plane.throttle) * Math.min(1, dt * 2.2);
  plane.propAngle += dt * (4 + plane.throttle * 55 + plane.speed * 0.35);

  const groundY = groundHeightAt(plane.x, plane.z);
  const gearY = groundY + 2.7;                    // fuselage centre when parked
  const flapLift = plane.flaps * 5.5;             // flaps lower the stall
  const stallAt = Math.max(13, perf.stallSpeed - flapLift);

  if (plane.onGround) {
    // --- ground roll: taxi, takeoff run, landing rollout -------------------
    const thrust = plane.throttle * perf.accel;
    const drag = plane.speed * 0.045 + (controls.brake ? 7.5 : 0.7);
    plane.speed = Math.max(0, plane.speed + (thrust - drag) * dt);
    // Steering: rudder authority grows with speed; bank input also nudges.
    const steer = (controls.rudder * 0.55 + controls.bank * 0.25) * clamp(plane.speed / 16, 0, 1);
    plane.heading += steer * dt * (plane.speed > 0.5 ? 1 : 0);
    plane.bank += (0 - plane.bank) * Math.min(1, dt * 6);
    // Pitch: tail sits low at rest, levels with speed, rotates on command.
    const restPitch = plane.speed < 9 ? -0.1 : 0.0;
    const wantPitch = controls.pitch > 0.25 && plane.speed > perf.rotateSpeed * 0.82
      ? 0.24 : restPitch;
    plane.pitch += (wantPitch - plane.pitch) * Math.min(1, dt * 3.2);
    plane.y = gearY;
    plane.vspeed = 0;
    plane.stalled = false;
    moveAlongHeading(plane, env, dt, 0.25);
    // Liftoff once the wing carries the weight.
    if (plane.speed > perf.rotateSpeed && plane.pitch > 0.1) {
      plane.onGround = false;
      events.liftoff = true;
    }
    return events;
  }

  // --- airborne -------------------------------------------------------------
  // Pitch and bank respond to the stick, softened at low airspeed.
  const authority = clamp(plane.speed / 34, 0.35, 1.15);
  const pitchRate = controls.pitch * 0.85 * authority;
  plane.pitch = clamp(plane.pitch + pitchRate * dt, -0.62, 0.58);
  if (Math.abs(controls.pitch) < 0.05) plane.pitch += (0.02 - plane.pitch) * dt * 0.35;
  const wantBank = controls.bank * 1.05;
  plane.bank += (wantBank - plane.bank) * Math.min(1, dt * 2.6 * authority);
  // Bank-to-turn, plus a little rudder yaw.
  const turnRate = Math.tan(clamp(plane.bank, -1.1, 1.1)) * 9.81 / Math.max(plane.speed, 16);
  plane.heading += (turnRate + controls.rudder * 0.16 * authority) * dt;

  // Energy: thrust vs drag vs gravity along the flight path. Heavy cargo
  // and damage both eat the climb.
  const thrust = plane.throttle * perf.accel * 1.35;
  const drag = 0.011 * plane.speed * plane.speed * (1 + plane.flaps * 0.55)
    + Math.abs(plane.bank) * 1.4;
  const gravityAlong = Math.sin(plane.pitch) * 9.81;
  plane.speed = clamp(plane.speed + (thrust - drag - gravityAlong) * dt, 0, 105);

  // Lift: below stall speed the wing lets go — nose drops, sink builds,
  // controls go mushy. Flaps buy back a few knots.
  const liftRatio = clamp(plane.speed / stallAt, 0, 1.25);
  plane.stalled = plane.speed < stallAt;
  let flightPath = plane.pitch;
  if (plane.stalled) {
    const depth = 1 - liftRatio;
    flightPath = plane.pitch - depth * 0.85;
    plane.pitch -= depth * dt * 1.15;              // nose drop
    plane.bank += Math.sin(plane.propAngle * 0.7) * depth * dt * 0.8;
  }
  const climbCap = perf.climbRate + plane.flaps * 1.5;
  let vy = Math.sin(flightPath) * plane.speed;
  if (vy > climbCap) vy = climbCap + (vy - climbCap) * 0.25;
  if (plane.throttle < 0.08 && plane.speed < stallAt + 6) vy -= 2.2; // dead-stick sink
  plane.vspeed = vy;

  const horiz = Math.cos(flightPath) * plane.speed;
  plane.x += (Math.sin(plane.heading) * horiz + env.windX) * dt;
  plane.z += (-Math.cos(plane.heading) * horiz + env.windZ) * dt;
  plane.y += vy * dt;

  // --- ground contact --------------------------------------------------------
  const newGroundY = groundHeightAt(plane.x, plane.z);
  if (plane.y <= newGroundY + 2.7) {
    plane.y = newGroundY + 2.7;
    const strip = STRIP_LIST.find(s => onStrip(s, plane.x, plane.z, 4));
    events.touchdown = evaluateTouchdown(plane, strip);
    if (events.touchdown.fatal) {
      events.crashed = true;
      events.reason = events.touchdown.reason;
    } else {
      plane.onGround = true;
      plane.pitch = Math.min(plane.pitch, 0.05);
      plane.bank *= 0.25;
    }
  }
  return events;
}

function moveAlongHeading(plane, env, dt, windFactor) {
  plane.x += (Math.sin(plane.heading) * plane.speed + env.windX * windFactor) * dt;
  plane.z += (-Math.cos(plane.heading) * plane.speed + env.windZ * windFactor) * dt;
  plane.groundSpeed = plane.speed;
}

// Grade a touchdown on speed, descent, bank, alignment and flaps. Returns
// damage points (0 = greased it) and whether the airframe survives.
export function evaluateTouchdown(plane, strip) {
  const knots = plane.speed * 1.944;
  const sinkFpm = -plane.vspeed * 196.85;
  const bankDeg = Math.abs(plane.bank) * 57.3;
  let alignDeg = 0;
  if (strip) {
    let diff = Math.abs(((plane.heading - strip.heading) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
    alignDeg = Math.min(diff, Math.PI - diff) * 57.3;
  }
  const report = { knots, sinkFpm, bankDeg, alignDeg, flaps: plane.flaps, onStrip: !!strip, stripId: strip?.id };

  if (!strip) {
    // Off-strip: survivable only slow, flat and gentle (a forced landing).
    if (knots < 58 && sinkFpm < 480 && bankDeg < 14) {
      return { ...report, grade: 'ROUGH', damage: 26, fatal: false, reason: 'Forced landing in the snow' };
    }
    return { ...report, grade: 'CRASH', damage: 100, fatal: true, reason: 'Hit the terrain off-strip at ' + Math.round(knots) + ' kt' };
  }
  if (sinkFpm > 1150) return { ...report, grade: 'CRASH', damage: 100, fatal: true, reason: 'Slammed in at ' + Math.round(sinkFpm) + ' fpm descent' };
  if (bankDeg > 34) return { ...report, grade: 'CRASH', damage: 100, fatal: true, reason: 'Caught a wingtip at ' + Math.round(bankDeg) + ' degrees of bank' };
  if (knots > 118) return { ...report, grade: 'CRASH', damage: 100, fatal: true, reason: 'Touched down far too fast at ' + Math.round(knots) + ' kt' };

  let damage = 0;
  if (sinkFpm > 620) damage += (sinkFpm - 620) / 16;
  else if (sinkFpm > 380) damage += (sinkFpm - 380) / 60;
  if (knots > 82) damage += (knots - 82) / 2.4;
  if (bankDeg > 13) damage += (bankDeg - 13) * 1.1;
  if (alignDeg > 16) damage += (alignDeg - 16) * 0.8;
  if (plane.flaps < 0.5 && knots > 68) damage += 5;   // fast and clean: floats, then thumps
  damage = Math.round(clamp(damage, 0, 70));

  let grade;
  if (damage === 0 && sinkFpm < 300 && knots >= 48 && knots <= 76 && bankDeg < 7 && alignDeg < 8) grade = 'GREASED';
  else if (damage <= 3) grade = 'SMOOTH';
  else if (damage <= 12) grade = 'FIRM';
  else if (damage <= 30) grade = 'HARD';
  else grade = 'DAMAGING';
  return { ...report, grade, damage, fatal: false, reason: '' };
}

// Mission rating from landing grade, remaining fuel and airframe condition.
export function missionRating(touchdown, fuelPct, damage) {
  let points = 0;
  points += { GREASED: 50, SMOOTH: 42, FIRM: 32, HARD: 20, DAMAGING: 10, ROUGH: 8 }[touchdown.grade] || 10;
  points += clamp(fuelPct, 0, 100) * 0.25;
  points += (100 - damage) * 0.25;
  if (points >= 82) return { medal: 'GOLD', points: Math.round(points) };
  if (points >= 62) return { medal: 'SILVER', points: Math.round(points) };
  return { medal: 'BRONZE', points: Math.round(points) };
}

export { clamp, lerp };
