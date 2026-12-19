# Deadstick Ledger

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/akdeaso/best-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/akdeaso/best-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

An original flight game for the browser, made for the make.fun bounty
[Make the best flight game](https://make.fun/bounty/best-flight-game-20261219-1200).

**Every litre you burn to climb is a litre you cannot spend landing.**
Deadstick Ledger is a sunset island-hopping flight over a seeded chain of
**12 islands, 12 runways and 144 fuel-stamped gates** — each island flies
all 12 combinations of 4 altitude bands × 3 lateral lanes exactly once,
generated and counted in `game/src/world.js`. One tank of 460 L, and it
never refills mid-route: throttle burns fuel with the square of its
setting, climbing burns more, altitude is stored fuel you can glide home
on, and 36 thermals are the only free climb. Every gate stamps the fuel
remaining as you pass, so the ledger you close on landing is literally
the record of what every climb cost. Land on any runway to close the
ledger early, or glide all 144 home and arrive on fumes.

![Cockpit and lit instruments, gate 10 of 144 ahead, 318 L left](screenshots/1-cover.jpg)

| Chase view in a thermal | Storm on the route, low fuel | Final approach, 23 L left |
| --- | --- | --- |
| ![Chase view banking over an island](screenshots/2-chase.jpg) | ![Storm cell, LOW FUEL and STORM lamps lit](screenshots/3-storm.jpg) | ![Runway ahead after 144 gates](screenshots/4-ledger.jpg) |

## Play

Open `game/index.html` in a desktop browser (or `node serve.ts` and open
the printed address). No network, no build step, no assets to load.

- **Arrow keys / WASD** — pitch and roll (pull Down/S to climb)
- **Hold mouse** — steer · **mouse wheel** — throttle
- **Shift / Ctrl** — throttle up / down · watch the BURN readout
- **C** cockpit/chase camera · **T** time ×4 · **P** pause · **M** mute
- **Enter** fly · **R** new seeded route

Lit instruments throughout: airspeed, attitude, altimeter, compass,
fuel gauge with a red low arc, RPM, stall/low-fuel/thermal/storm lamps,
plus HUD speed, altitude and heading tapes. Synthesized WebAudio engine,
wind, gate stamps and warnings; no audio files.

## How it is built

Plain ES modules under `game/src/`, one job each: `world.js` (the honest
combinatorial generator — 12 islands × 4 bands × 3 lanes = 144 gates,
terrain height), `main.js` (flight model, quadratic fuel burn, gate
stamps, landing), `render.js` (a small 3D projection on canvas: island
cone meshes, runway quads, true gate circles, cockpit and HUD),
`sound.js` (synthesized audio) and `shots.js` (deterministic screenshot
states). `main.ts` hands `game/` and `screenshots/` to the grader and
writes `dossier.json` with the vendored make.fun library.

MIT licensed — see `LICENSE`.
