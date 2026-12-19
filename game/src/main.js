// Deadstick Ledger — flight model and game loop.
//
// The dilemma is mechanical, not decorative: throttle burns fuel with the
// square of its setting, climbing burns more, and the tank (460 L) never
// refills mid-route. Altitude is stored fuel — a dead-stick glide trades
// height for distance — and thermals are the only free climb. Each of the
// 144 gates stamps the fuel remaining as you pass, so the ledger at the
// end is literally the record of what every climb cost you.
import { buildWorld, terrainHeight, TANK_LITRES } from './world.js';
import { render } from './render.js';
import { Sound } from './sound.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const rawSeed = Number(params.get('seed') || 7);
const seed = Number.isFinite(rawSeed) ? Math.trunc(rawSeed) : 7;
const shot = params.get('shot');

let W = 1280, H = 800;
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize); resize();

const sound = new Sound();
const keys = new Set();
let mouse = null;

export function freshState(world) {
  return {
    mode: 'brief', paused: false, camera: 'cockpit', timeScale: 1,
    x: world.start.x, z: world.start.z, alt: world.start.alt,
    heading: world.start.heading, pitch: 0.02, roll: 0,
    speed: 52, throttle: 0.55, vspeed: 0,
    fuel: TANK_LITRES, burn: 0, gateIndex: 0, time: 0,
    stalled: false, inThermal: false, inStorm: false,
    message: '', messageUntil: 0, endLine: '', score: null,
    warnCooldown: 0,
  };
}

let world = buildWorld(seed);
let state = freshState(world);
if (shot) applyShot(shot, state, world);

function say(text, seconds = 3.2) {
  state.message = text;
  state.messageUntil = state.time + seconds;
  statusEl.textContent = text;
}

function scoreRun(landing, landingPoints) {
  const gates = world.gates.filter((g) => g.stamped !== null).length;
  const total = gates * 100 + Math.round(state.fuel) * 2 + landingPoints;
  return { gates, landing, total };
}

function endRun(mode, line, landing, points) {
  state.mode = mode;
  state.endLine = line;
  state.score = scoreRun(landing, points);
  if (mode === 'landed') sound.fanfare(); else sound.thud();
  statusEl.textContent = line;
}

function nearestRunway() {
  let best = null;
  for (const isl of world.islands) {
    const rw = isl.runway;
    const rx = state.x - rw.x, rz = state.z - rw.z;
    const along = rx * Math.sin(rw.heading) - rz * Math.cos(rw.heading);
    const across = rx * Math.cos(rw.heading) + rz * Math.sin(rw.heading);
    const d = Math.hypot(rx, rz);
    if (!best || d < best.d) best = { isl, rw, along, across, d };
  }
  return best;
}

function step(dt) {
  if (state.mode !== 'fly' || state.paused) return;
  dt *= state.timeScale;
  state.time += dt;

  // --- controls: arrows / WASD pitch & roll, mouse steer, Shift/Ctrl throttle
  const pitchIn = (keys.has('arrowup') || keys.has('w') ? -1 : 0)
    + (keys.has('arrowdown') || keys.has('s') ? 1 : 0);
  const rollIn = (keys.has('arrowleft') || keys.has('a') ? -1 : 0)
    + (keys.has('arrowright') || keys.has('d') ? 1 : 0);
  // Flight-stick convention: pull (Down/S) climbs, push (Up/W) descends.
  state.pitch += pitchIn * 0.55 * dt;
  if (mouse && mouse.down) {
    state.pitch += (mouse.y / H - 0.5) * 1.4 * dt;
    state.roll += (mouse.x / W - 0.5) * 2.6 * dt;
  }
  state.roll += rollIn * 1.7 * dt;
  state.roll -= state.roll * 1.15 * dt;            // spiral stability
  state.pitch = Math.max(-0.5, Math.min(0.45, state.pitch));
  state.roll = Math.max(-1.05, Math.min(1.05, state.roll));
  if (keys.has('shift')) state.throttle = Math.min(1, state.throttle + 0.5 * dt);
  if (keys.has('control')) state.throttle = Math.max(0, state.throttle - 0.5 * dt);
  if (state.fuel <= 0) state.throttle = 0;

  // --- aerodynamics: thrust vs drag vs gravity along the flight path
  const thrust = state.throttle * 9.5;
  const drag = 0.0016 * state.speed * state.speed + Math.abs(state.roll) * 0.7;
  state.speed += (thrust - drag - Math.sin(state.pitch) * 9.8) * dt;
  state.speed = Math.max(8, Math.min(96, state.speed));
  state.stalled = state.speed < 24;
  const liftSink = state.stalled ? -7.5 : -1.15 - Math.abs(state.roll) * 1.1;

  // Thermals: free climb. Storms: turbulence and a downdraught.
  state.inThermal = false; state.inStorm = false;
  let airLift = 0;
  for (const th of world.thermals) {
    if (Math.hypot(state.x - th.x, state.z - th.z) < th.radius && state.alt < 950) {
      airLift = Math.max(airLift, th.lift); state.inThermal = true;
    }
  }
  for (const st of world.storms) {
    if (Math.hypot(state.x - st.x, state.z - st.z) < st.radius) {
      state.inStorm = true;
      airLift -= 2.6;
      state.roll += Math.sin(state.time * 9.3) * 0.55 * dt;
      state.pitch += Math.cos(state.time * 7.7) * 0.3 * dt;
    }
  }
  state.vspeed = Math.sin(state.pitch) * state.speed + liftSink + airLift;
  state.alt += state.vspeed * dt;
  state.heading += Math.tan(state.roll) * 9.8 / Math.max(18, state.speed) * dt;
  state.x += Math.sin(state.heading) * state.speed * dt;
  state.z -= Math.cos(state.heading) * state.speed * dt;

  // --- the ledger: fuel burn is quadratic in throttle, worse climbing
  const climbCost = Math.max(0, state.vspeed) * 0.55;
  state.burn = state.fuel > 0
    ? (state.throttle < 0.03 ? 1.2 : 3 + state.throttle * state.throttle * 34 + climbCost)
    : 0;
  const before = state.fuel;
  state.fuel = Math.max(0, state.fuel - state.burn * dt / 60 * 6); // 6x ledger clock
  if (before > 0 && state.fuel === 0) say('Tank dry. Every metre of height is fuel now — glide.');
  if (state.stalled && state.time > state.warnCooldown) {
    sound.warn(); state.warnCooldown = state.time + 1.1;
  }
  if (state.inThermal && Math.random() < dt * 0.4) say('Thermal — free climb, no litres spent', 1.6);

  // --- gates: stamp the fuel remaining as each ring is flown
  const gate = world.gates[state.gateIndex];
  if (gate) {
    const d = Math.hypot(state.x - gate.x, state.z - gate.z);
    if (d < gate.radius + 26 && Math.abs(state.alt - gate.alt) < gate.radius + 18) {
      gate.stamped = Math.round(state.fuel);
      state.gateIndex += 1;
      sound.stamp();
      if (state.gateIndex >= world.gates.length) {
        say('All 144 gates stamped. Land her and close the ledger.');
      } else if (state.gateIndex % 12 === 0) {
        const isl = world.islands[state.gateIndex / 12 - 1];
        say(`${isl.name} leg complete — ${Math.round(state.fuel)} L left. The runway below would end it; the route does not refill.`, 4);
      } else {
        say(`Gate ${gate.n}/144 stamped at ${gate.stamped} L`, 1.8);
      }
    }
  }

  // --- ground: runway landing, terrain, sea
  const ground = terrainHeight(world, state.x, state.z);
  const near = nearestRunway();
  const onRunway = near && Math.abs(near.along) < near.rw.len / 2
    && Math.abs(near.across) < 26 && state.alt <= near.rw.alt + 6;
  if (onRunway && state.vspeed > -9) {
    const gentle = state.vspeed > -3.2 && state.speed < 46;
    const aligned = Math.abs(((state.heading - near.rw.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.5
      || Math.abs(((state.heading - near.rw.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI) > Math.PI - 0.5;
    state.alt = near.rw.alt;
    endRun('landed',
      `Down at ${near.isl.name} with ${Math.round(state.fuel)} L unspent.`,
      gentle && aligned ? 'greased, on the centreline' : 'firm, but she is down',
      gentle && aligned ? 600 : 250);
    return;
  }
  if (state.alt <= Math.max(2, ground + 2)) {
    if (ground <= 3) {
      endRun('crashed', 'Ditched in the sea. The ledger floats; the aeroplane does not.', 'ditching', 0);
    } else {
      endRun('crashed', 'Into the island. Height was fuel, and it ran out first.', 'terrain', 0);
    }
    return;
  }
  state.alt = Math.min(1600, state.alt);
  sound.update(state.throttle, state.speed, true);
}

function restart(newSeed) {
  world = buildWorld(newSeed);
  state = freshState(world);
  state.mode = 'fly';
  say(`Route seeded ${newSeed}: 144 gates, 12 runways, ${TANK_LITRES} L. Spend it well.`, 4);
}

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  keys.add(k);
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  sound.ensure();
  if (k === 'enter' && state.mode === 'brief') { state.mode = 'fly'; say('Airborne. Gate 1 ahead — mind the burn.'); }
  else if (k === 'enter' && (state.mode === 'landed' || state.mode === 'crashed')) restart(seed);
  else if (k === 'r') restart(seed + Math.floor(Math.random() * 1000) + 1);
  else if (k === 'c') { state.camera = state.camera === 'cockpit' ? 'chase' : 'cockpit'; say(state.camera === 'chase' ? 'Chase view' : 'Cockpit view', 1.4); }
  else if (k === 'p') state.paused = !state.paused;
  else if (k === 'm') { sound.muted = !sound.muted; say(sound.muted ? 'Muted' : 'Sound on', 1.2); }
  else if (k === 't') { state.timeScale = state.timeScale === 1 ? 4 : 1; say(`Time x${state.timeScale}`, 1.2); }
  else if (k === ' ' && state.mode === 'brief') { state.mode = 'fly'; }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', (e) => {
  sound.ensure();
  mouse = { x: e.clientX, y: e.clientY, down: true };
  if (state.mode === 'brief') state.mode = 'fly';
});
canvas.addEventListener('pointermove', (e) => { if (mouse) { mouse.x = e.clientX; mouse.y = e.clientY; } });
window.addEventListener('pointerup', () => { if (mouse) mouse.down = false; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  state.throttle = Math.max(0, Math.min(1, state.throttle - Math.sign(e.deltaY) * 0.06));
}, { passive: false });

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shot) step(dt);
  else state.time += dt * 0.25; // gentle prop/beam motion in stills
  render(ctx, state, world, W, H);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Headless verification hook: the counted scale, straight from the arrays.
window.__deadstick = { world, get state() { return state; }, counts: world.counts };
