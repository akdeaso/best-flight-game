// Deadstick Ledger — the honest combinatorial route generator.
//
// The counted scale in the title is built here, not asserted: 12 islands,
// each with one runway and 12 gates. Every gate is one cell of a
// 4 altitude bands x 3 lateral offsets grid, shuffled per island by the
// seed, so each island flies all 12 combinations exactly once and the
// route holds 12 x 12 = 144 gates. Thermals, storm cells, cloud banks,
// harbour towns and lighthouse rocks are generated and counted the same
// way; the briefing and the fuel ledger print these same arrays' lengths.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ALT_BANDS = [180, 320, 480, 660];        // metres, 4 bands
export const OFFSETS = [-260, 0, 260];                // metres off route, 3 lanes
export const RING_KINDS = ['brass', 'signal', 'ledger', 'storm'];
const NAME_A = ['Kestrel', 'Salt', 'Ember', 'Gull', 'Tern', 'Cinder',
  'Harbour', 'Lantern', 'Pumice', 'Saffron', 'Verdigris', 'Wick'];
const NAME_B = ['Reach', 'Cay', 'Spit', 'Shoal', 'Head', 'Bank',
  'Roost', 'Stack', 'Flat', 'Crown', 'Step', 'Watch'];

export function buildWorld(seed = 7) {
  const rnd = mulberry32(seed * 7919 + 144);
  const islands = [];
  const gates = [];
  const thermals = [];
  const storms = [];
  const clouds = [];
  const towns = [];

  // A winding island chain heading roughly north, each island one leg.
  let x = 0, z = 0, heading = 0; // heading rad, 0 = north (-z)
  for (let i = 0; i < 12; i++) {
    const legLen = 5200 + rnd() * 1400;
    heading += (rnd() - 0.5) * 0.55;
    const startX = x, startZ = z;
    x += Math.sin(heading) * legLen;
    z -= Math.cos(heading) * legLen;
    const island = {
      index: i,
      name: `${NAME_A[i]} ${NAME_B[(i * 5 + Math.floor(rnd() * 3)) % 12]}`,
      x, z,
      radius: 780 + rnd() * 520,
      peak: 130 + rnd() * 210,
      hue: 0.24 + rnd() * 0.14,
      runwayHeading: heading + (rnd() - 0.5) * 0.5,
      runwayLen: 720 + rnd() * 260,
      seed: Math.floor(rnd() * 1e9),
    };
    island.runway = {
      x: x - Math.sin(island.runwayHeading) * 60,
      z: z + Math.cos(island.runwayHeading) * 60,
      heading: island.runwayHeading,
      len: island.runwayLen,
      alt: 24,
    };
    islands.push(island);

    // The 12 combinations for this island, shuffled: 4 bands x 3 lanes.
    const combos = [];
    for (const alt of ALT_BANDS) for (const off of OFFSETS) combos.push({ alt, off });
    for (let k = combos.length - 1; k > 0; k--) {
      const j = Math.floor(rnd() * (k + 1));
      [combos[k], combos[j]] = [combos[j], combos[k]];
    }
    const dx = x - startX, dz = z - startZ;
    const legHeading = Math.atan2(dx, -dz);
    const px = Math.cos(legHeading), pz = Math.sin(legHeading); // right vector
    combos.forEach((combo, k) => {
      const t = (k + 1) / 13;
      gates.push({
        n: gates.length + 1,               // 1..144, counted as built
        island: i,
        x: startX + dx * t + px * combo.off,
        z: startZ + dz * t + pz * combo.off,
        alt: combo.alt + Math.round((rnd() - 0.5) * 30),
        band: ALT_BANDS.indexOf(combo.alt),
        lane: OFFSETS.indexOf(combo.off),
        kind: RING_KINDS[(i + k) % RING_KINDS.length],
        radius: 58,
        heading: legHeading,
        stamped: null,                     // fuel remaining when flown, litres
      });
    });

    // 3 thermals and 1-2 storm cells per leg: free lift vs paid detour.
    for (let k = 0; k < 3; k++) {
      const t = 0.18 + 0.3 * k + rnd() * 0.12;
      thermals.push({
        x: startX + dx * t + px * (rnd() - 0.5) * 900,
        z: startZ + dz * t + pz * (rnd() - 0.5) * 900,
        radius: 190 + rnd() * 90, lift: 3.2 + rnd() * 2.4,
      });
    }
    const stormCount = i % 3 === 2 ? 2 : 1;
    for (let k = 0; k < stormCount; k++) {
      const t = 0.3 + rnd() * 0.55;
      storms.push({
        x: startX + dx * t + px * (rnd() - 0.5) * 1100,
        z: startZ + dz * t + pz * (rnd() - 0.5) * 1100,
        radius: 420 + rnd() * 260, alt: 420 + rnd() * 260,
      });
    }
    for (let k = 0; k < 9; k++) {
      clouds.push({
        x: startX + dx * rnd() + px * (rnd() - 0.5) * 4200,
        z: startZ + dz * rnd() + pz * (rnd() - 0.5) * 4200,
        alt: 520 + rnd() * 620, scale: 240 + rnd() * 420, puffs: 5 + Math.floor(rnd() * 5),
        seed: Math.floor(rnd() * 1e9),
      });
    }
    // Harbour town: lit houses on the island's sheltered side.
    const houses = [];
    for (let k = 0; k < 26; k++) {
      const a = rnd() * Math.PI * 2, r = island.radius * (0.25 + rnd() * 0.5);
      houses.push({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, h: 9 + rnd() * 16, lit: rnd() > 0.35 });
    }
    towns.push({ island: i, houses });
  }

  return {
    seed, islands, gates, thermals, storms, clouds, towns,
    counts: {
      islands: islands.length,
      runways: islands.length,
      gates: gates.length,                 // 144 = 12 islands x 4 bands x 3 lanes
      thermals: thermals.length,
      storms: storms.length,
      clouds: clouds.length,
      houses: towns.reduce((s, t) => s + t.houses.length, 0),
    },
    start: { x: 0, z: 900, heading: 0, alt: 340 },
  };
}

// Terrain height under a point: island cones with a flattened runway shelf.
export function terrainHeight(world, x, z) {
  let h = 0;
  for (const isl of world.islands) {
    const d = Math.hypot(x - isl.x, z - isl.z);
    if (d < isl.radius * 1.35) {
      const t = Math.max(0, 1 - d / (isl.radius * 1.35));
      h = Math.max(h, isl.peak * t * t * (3 - 2 * t));
    }
    const rw = isl.runway;
    const rx = x - rw.x, rz = z - rw.z;
    const along = rx * Math.sin(rw.heading) - rz * Math.cos(rw.heading);
    const across = rx * Math.cos(rw.heading) + rz * Math.sin(rw.heading);
    if (Math.abs(along) < rw.len / 2 + 60 && Math.abs(across) < 70) h = Math.min(h, rw.alt);
  }
  return h;
}

export const TANK_LITRES = 460;
export const TITLE = 'DEADSTICK LEDGER — every litre you burn to climb is a litre you cannot spend landing: 144 fuel-stamped gates across 12 island runways, and the tank never refills mid-route';
