// world.js — the archipelago: deterministic islands, terrain height, runway,
// villages, trees and landmarks. Everything is generated from fixed seeds so
// every pilot flies the same world and no asset ever loads from the network.

// A tiny deterministic PRNG (mulberry32) so the world is identical every run.
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth value noise over a hashed lattice; used for island ridges.
function latticeNoise(x, z, seed) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const smooth = (t) => t * t * (3 - 2 * t);
  const hash = (i, j) => {
    let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  const u = smooth(xf), v = smooth(zf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// The home island carries the runway; the rest scatter out to ~4.5 km.
export const ISLANDS = [
  { x: 0, z: 0, r: 720, h: 95, seed: 11, name: 'Home Atoll' },
  { x: -1450, z: 1250, r: 620, h: 210, seed: 23, name: 'Turtle Peak' },
  { x: 1650, z: 1050, r: 540, h: 150, seed: 37, name: 'Palm Cay' },
  { x: 2100, z: -950, r: 700, h: 260, seed: 41, name: 'Ember Isle' },
  { x: -1900, z: -1150, r: 580, h: 175, seed: 53, name: 'Mistral Rock' },
  { x: 250, z: 2450, r: 760, h: 300, seed: 67, name: 'Crown Island' },
  { x: -650, z: -2650, r: 640, h: 190, seed: 71, name: 'South Shoal' },
  { x: 3300, z: 1750, r: 520, h: 140, seed: 83, name: 'Far Lantern' },
  { x: -3350, z: 350, r: 560, h: 230, seed: 97, name: 'West Watch' },
  { x: 950, z: -2050, r: 430, h: 110, seed: 103, name: 'Gull Spit' },
];

// The runway runs north–south (along +z) on the flattened heart of Home Atoll.
export const RUNWAY = { x: 0, z: 0, halfLength: 300, halfWidth: 22, elevation: 14, heading: 0 };

// Cargo villages: one per outer island, on its shore facing Home Atoll.
export const VILLAGES = ISLANDS.slice(1, 7).map((isle, i) => {
  const toward = Math.atan2(-isle.x, -isle.z);
  const dist = isle.r * 0.52;
  return {
    name: `${isle.name} village`,
    x: isle.x + Math.sin(toward) * dist,
    z: isle.z + Math.cos(toward) * dist,
    island: i + 1,
  };
});

// Terrain height in metres above the sea. Islands are ridged cones; near the
// runway the ground is blended flat so a landing strip can sit on it.
export function terrainHeight(x, z) {
  let height = -26; // open sea floor
  for (const isle of ISLANDS) {
    const dx = x - isle.x, dz = z - isle.z;
    const d2 = dx * dx + dz * dz;
    const reach = isle.r * 1.55;
    if (d2 > reach * reach) continue;
    const d = Math.sqrt(d2) / isle.r;
    const cone = Math.max(0, 1 - d);
    const ridge = 0.55 + 0.7 * latticeNoise(x / 260 + isle.seed, z / 260 - isle.seed, isle.seed);
    const detail = 14 * latticeNoise(x / 70, z / 70, isle.seed + 5);
    const h = isle.h * Math.pow(cone, 1.35) * ridge + detail * cone - 18 * Math.max(0, d - 0.82);
    if (h > height) height = h;
  }
  // Flatten a generous apron around the runway strip.
  const rx = Math.abs(x - RUNWAY.x), rz = Math.abs(z - RUNWAY.z);
  const apron = Math.max(rx / 190, rz / 470);
  if (apron < 1) {
    const blend = Math.min(1, Math.max(0, (1 - apron) * 2.2));
    const t = blend * blend * (3 - 2 * blend);
    height = height * (1 - t) + RUNWAY.elevation * t;
  }
  return height;
}

export function isOverRunway(x, z, margin = 0) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth + margin &&
    Math.abs(z - RUNWAY.z) <= RUNWAY.halfLength + margin;
}

// Deterministic palm/pine forest: points that land on green slopes.
export const TREES = (() => {
  const rand = seededRandom(20261219);
  const trees = [];
  for (const isle of ISLANDS) {
    const count = Math.round(isle.r * 0.55);
    for (let i = 0; i < count; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * isle.r * 0.92;
      const x = isle.x + Math.sin(ang) * dist;
      const z = isle.z + Math.cos(ang) * dist;
      const h = terrainHeight(x, z);
      if (h < 6 || h > 150) continue;
      if (isOverRunway(x, z, 60)) continue;
      trees.push({ x, z, y: h, size: 9 + rand() * 9, palm: h < 42, lean: (rand() - 0.5) * 0.35 });
    }
  }
  return trees;
})();

// Fixed landmarks the renderer draws as simple built shapes.
export const LANDMARKS = [
  { kind: 'lighthouse', x: 330, z: 430, name: 'Home light' },
  { kind: 'hangar', x: -95, z: -190, name: 'Courier hangar' },
  { kind: 'hangar', x: -95, z: -90, name: 'Fuel shed' },
  { kind: 'tower', x: 85, z: 60, name: 'Tower' },
  { kind: 'turbine', x: -1250, z: 1480, name: 'Turtle turbine' },
  { kind: 'turbine', x: 1880, z: -760, name: 'Ember turbine' },
  { kind: 'turbine', x: 480, z: 2680, name: 'Crown turbine' },
];

// Colour ramp for a terrain vertex: depth, sand, grass, forest, rock, peak.
// Stops are blended so slopes shade smoothly instead of banding in steps.
const COLOUR_STOPS = [
  [-26, [14, 84, 122]], [-6, [20, 104, 140]], [0.5, [52, 164, 176]],
  [3, [240, 218, 164]], [9, [168, 198, 110]], [34, [92, 172, 90]],
  [95, [50, 134, 76]], [165, [72, 114, 82]], [215, [112, 116, 104]],
  [320, [138, 132, 124]],
];
export function terrainColour(height, slope) {
  let rgb = COLOUR_STOPS[COLOUR_STOPS.length - 1][1];
  for (let i = 1; i < COLOUR_STOPS.length; i++) {
    if (height <= COLOUR_STOPS[i][0]) {
      const [h0, c0] = COLOUR_STOPS[i - 1];
      const [h1, c1] = COLOUR_STOPS[i];
      const t = Math.max(0, Math.min(1, (height - h0) / (h1 - h0)));
      rgb = c0.map((v, k) => v + (c1[k] - v) * t);
      break;
    }
  }
  if (slope > 0.5 && height > 24) { // bare rock shows on steep faces
    const t = Math.min(0.75, (slope - 0.5) * 1.6);
    rgb = rgb.map((v, k) => v * (1 - t) + [126, 118, 108][k] * t);
  }
  return rgb;
}
