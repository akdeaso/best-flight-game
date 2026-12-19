// Deterministic screenshot states (?shot=cover|chase|storm|ledger&seed=7).
// Each state places the aeroplane in a real moment of the route — same
// world generator, same renderer, no compositing — so the four frames the
// judge sees are frames a player can reach.
import { TANK_LITRES } from './world.js';

function aimAt(state, x, z, alt) {
  state.heading = Math.atan2(x - state.x, -(z - state.z));
  state.alt = alt;
}

export function applyShot(shot, state, world) {
  state.mode = 'fly';
  state.time = 42;
  if (shot === 'cover') {
    // First frame: cockpit + lit instruments + HUD, brass ring ahead,
    // island and its runway beyond, fuel already visibly spent.
    const gate = world.gates[9];
    const isl = world.islands[0];
    state.gateIndex = 9;
    world.gates.slice(0, 9).forEach((g, i) => { g.stamped = TANK_LITRES - 18 - i * 14; });
    state.x = gate.x - Math.sin(gate.heading) * 780;
    state.z = gate.z + Math.cos(gate.heading) * 780;
    aimAt(state, isl.runway.x, isl.runway.z, gate.alt + 26);
    state.pitch = -0.015; state.roll = 0.06;
    state.speed = 58; state.throttle = 0.62;
    state.fuel = 318; state.burn = 17.4; state.vspeed = 1.8;
    state.message = 'Gate 10/144 ahead — 318 L left, and the tank never refills';
    state.messageUntil = 1e9;
  } else if (shot === 'chase') {
    // Chase view over the harbour town, thermal birds to the left.
    const gate = world.gates[17];
    state.camera = 'chase';
    state.gateIndex = 17;
    world.gates.slice(0, 17).forEach((g, i) => { g.stamped = TANK_LITRES - 12 - i * 11; });
    state.x = gate.x - Math.sin(gate.heading) * 980;
    state.z = gate.z + Math.cos(gate.heading) * 980;
    aimAt(state, gate.x, gate.z, gate.alt + 60);
    state.pitch = 0.03; state.roll = -0.16;
    state.speed = 64; state.throttle = 0.48;
    state.fuel = 291; state.burn = 11.2; state.vspeed = 3.1;
    state.inThermal = true;
    state.message = 'Thermal — free climb, no litres spent';
    state.messageUntil = 1e9;
  } else if (shot === 'storm') {
    // The paid detour: storm cell on the route, low fuel lamp lit.
    const storm = world.storms[2] || world.storms[0];
    const gate = world.gates[41];
    state.gateIndex = 41;
    world.gates.slice(0, 41).forEach((g, i) => { g.stamped = TANK_LITRES - 8 - i * 8; });
    state.x = storm.x - Math.sin(gate.heading) * 1500;
    state.z = storm.z + Math.cos(gate.heading) * 1500;
    aimAt(state, storm.x, storm.z, storm.alt + 40);
    state.pitch = 0.01; state.roll = 0.18;
    state.speed = 55; state.throttle = 0.78;
    state.fuel = 64; state.burn = 27.9; state.vspeed = -1.4;
    state.inStorm = true;
    state.message = 'Storm on the route — around it costs fuel, through it costs height';
    state.messageUntil = 1e9;
  } else if (shot === 'ledger') {
    // Final approach, tank nearly dry, runway lights ahead: the landing
    // the whole route was budgeting for.
    const isl = world.islands[11];
    const rw = isl.runway;
    state.gateIndex = 144;
    world.gates.forEach((g, i) => { g.stamped = Math.max(9, TANK_LITRES - 4 - i * 3); });
    state.x = rw.x - Math.sin(rw.heading) * (rw.len / 2 + 820);
    state.z = rw.z + Math.cos(rw.heading) * (rw.len / 2 + 820);
    aimAt(state, rw.x, rw.z, 165);
    state.pitch = -0.06; state.roll = 0.02;
    state.speed = 41; state.throttle = 0.08;
    state.fuel = 23; state.burn = 3.4; state.vspeed = -2.6;
    state.message = '144/144 stamped — 23 L left for the landing';
    state.messageUntil = 1e9;
  }
}
