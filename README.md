# WHITEOUT: The Last Supply Run

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/xsrazy/makefun-whiteout/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/xsrazy/makefun-whiteout/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

A bush-pilot flight game in a snowbound alpine valley. You fly a red-and-cream
taildragger through four sorties as a storm closes in: deliver medicine to a
village at dawn, haul heavy generator fuel to a short summit strip in a
crosswind, find a lost snowmobile party by their SAR beacon at dusk, then bring
two survivors home through a night whiteout, flying the instruments and the
amber runway lamps.

Fuel and airframe damage carry between missions, and the ground crew only has
three service credits per stop — every landing is graded on speed, descent
rate, bank, alignment and flaps, so how you fly the first leg decides whether
you can finish the last one.

## How to play

Open `game/index.html` in a desktop browser. No build step, no network, no
libraries: the 3D valley is software-rendered polygons on a 2D canvas, and all
sound is procedural WebAudio.

| Key | Action |
| --- | --- |
| W / S | Pitch down / up |
| A / D | Bank left / right (bank to turn) |
| Q / E | Rudder |
| Shift / Ctrl | Throttle up / down |
| F | Flaps (up / half / full) |
| Space | Wheel brakes |
| Mouse drag | Look around |
| C | Camera: chase / cockpit |
| P / Esc | Pause |
| M | Mute |
| R | Restart mission |

Fly the green bearing bug on the compass strip to your destination. Watch the
airspeed: below stall speed the nose drops and the airframe shakes. Heavy
cargo climbs slower and needs a longer takeoff run; crosswind pushes you
sideways on approach, so crab into it and straighten with rudder before
touchdown. Land slow, flat, aligned and with flaps down for a GREASED grade
and a GOLD rating.

## The four missions

1. **Medicine Run** — dawn, clear, light cargo, village gravel strip.
2. **Heavy Lift** — noon crosswind, 420 kg of fuel drums, short high strip.
3. **Lost in the Pines** — dusk snowfall; follow the beacon beeps (they
   quicken as you close in) and land in a forest clearing.
4. **The Last Light** — night whiteout with two survivors aboard; instruments
   and runway lamps only.

Between missions you get 3 service credits: refuel +30% (1), patch damage
−25% (1), or a full workshop −60% damage (2). Finish all four and the debrief
stamps your run; crash, slam a landing, or run the tanks dry short of a strip
and the mission is lost.

## Source layout

- `game/index.html` — page, overlay screens (title, briefing, landing,
  service, debrief), styling.
- `game/src/main.js` — state machine, input, cameras, mission flow, score.
- `game/src/terrain.js` — seeded heightfield valley, river, pines, strips,
  buildings, and the software-3D polygon renderer.
- `game/src/aircraft.js` — the bush plane model and its ground shadow.
- `game/src/flight-model.js` — flight physics, stall, ground handling,
  touchdown evaluation, mission rating.
- `game/src/missions.js` — the four sorties and service options.
- `game/src/hud.js` — instrument panel: dials, compass, bars, warnings.
- `game/src/weather.js` — snow, wind streaks, gusting crosswind.
- `game/src/audio.js` — procedural engine, wind, beacon and radio sounds.
- `main.ts` — copies `game/` and `screenshots/` to the output directory and
  writes `dossier.json` via `vendor/makefun-game.ts` (the make.fun kit).

Screenshot scenes are built into the game: `game/index.html?shot=title`,
`?shot=day`, `?shot=storm`, `?shot=win` render deterministic states.

## License

MIT — see [LICENSE](LICENSE).
