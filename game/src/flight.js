// flight.js — the aeroplane and the courier sorties: a small honest flight
// model (throttle, stall, banked turns, wind, fuel, hull) plus the mission
// chain every sortie flies: thread the rings, drop the cargo, land home.

import { RUNWAY, VILLAGES, isOverRunway, seededRandom, terrainHeight } from './world.js';

export const STALL_SPEED = 24;      // m/s — below this the wing lets go
export const MAX_SPEED = 92;        // m/s flat out
export const RING_RADIUS = 58;      // metres — generous, but you must aim
const GRAVITY = 9.81;

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function headingDegrees(heading) {
  return ((heading * 180 / Math.PI) % 360 + 360) % 360;
}

// A fresh pilot on the apron, engine warm, first sortie briefed.
export function newGame() {
  const game = {
    mode: 'title',            // title | flying | paused | crashed | complete
    time: 0,
    sortie: 1,
    score: 0,
    best: 0,
    plane: null,
    mission: null,
    parcels: [],
    events: [],               // strings the HUD/audio layer drains each frame
    banner: null,             // { text, sub, until }
    shake: 0,
    camera: 'chase',          // chase | cockpit
    muted: false,
    help: false,
  };
  startSortie(game, 1, true);
  return game;
}

// Brief a sortie: rings over the islands, a village drop, then home to land.
// Later sorties add rings, wind and duskier light (the renderer reads sortie).
export function startSortie(game, sortie, fresh = false) {
  const rand = seededRandom(9000 + sortie * 131);
  const ringCount = Math.min(4 + sortie, 9);
  const rings = [];
  let ang = rand() * Math.PI * 2;
  for (let i = 0; i < ringCount; i++) {
    ang += 0.55 + rand() * 0.75;
    const dist = 950 + rand() * 1750;
    rings.push({
      x: Math.sin(ang) * dist,
      z: Math.cos(ang) * dist,
      y: 150 + rand() * 210,
      taken: false,
    });
  }
  const village = VILLAGES[(sortie - 1) % VILLAGES.length];
  game.sortie = sortie;
  game.mission = {
    stage: 'rings',           // rings | drop | land | done
    rings,
    ringIndex: 0,
    village,
    parcelsLeft: 3,
    dropResult: null,
    startedAt: game.time,
    wind: {
      x: (rand() - 0.5) * (4 + sortie * 2.2),
      z: (rand() - 0.5) * (4 + sortie * 2.2),
    },
  };
  game.parcels = [];
  if (fresh || !game.plane) {
    game.plane = {
      x: 0, z: -1150, y: 240,
      heading: 0.12, pitch: 0.02, roll: 0,
      speed: 52, throttle: 0.72,
      fuel: 100, hull: 100,
      verticalSpeed: 0, grounded: false, propAngle: 0,
    };
  } else {
    // Rolling again after a landing: topped up, patched, lined up on final.
    Object.assign(game.plane, {
      x: 0, z: -1150, y: 240, heading: 0.12, pitch: 0.02, roll: 0,
      speed: 52, throttle: 0.72, grounded: false,
      fuel: Math.min(100, game.plane.fuel + 70),
      hull: Math.min(100, game.plane.hull + 45),
    });
  }
}

function banner(game, text, sub, seconds = 3.2) {
  game.banner = { text, sub, until: game.time + seconds };
}

// Advance the whole simulation by dt seconds under pilot input
// { pitch, roll, throttleDelta, drop } where pitch/roll are -1..1.
export function stepFlight(game, input, dt) {
  const p = game.plane;
  const m = game.mission;
  game.time += dt;
  p.propAngle += dt * (6 + p.throttle * 55);

  // --- controls: the yoke asks, the airframe answers with lag -------------
  const authority = Math.min(1, p.speed / 46);           // sloppy when slow
  const targetRoll = input.roll * 1.05;
  p.roll += (targetRoll - p.roll) * Math.min(1, dt * 3.4);
  const targetPitch = input.pitch * 0.46;
  p.pitch += (targetPitch - p.pitch) * Math.min(1, dt * 2.6 * (0.35 + authority));

  // Throttle lever, and an engine that coughs out on an empty tank.
  p.throttle = Math.max(0, Math.min(1, p.throttle + input.throttleDelta * dt * 0.55));
  const engine = p.fuel > 0 ? p.throttle : 0;
  if (p.fuel > 0) p.fuel = Math.max(0, p.fuel - dt * (0.32 + engine * 1.15));

  // --- energy: thrust, drag, gravity along the flight path ----------------
  const thrust = engine * 15;
  const drag = 0.0032 * p.speed * p.speed + Math.abs(p.roll) * 1.6;
  p.speed += (thrust - drag - Math.sin(p.pitch) * GRAVITY) * dt;
  p.speed = Math.max(6, Math.min(MAX_SPEED, p.speed));

  // Banked turn: heading rate follows tan(roll), as it should.
  if (!p.grounded) p.heading = wrapAngle(p.heading + Math.tan(p.roll) * GRAVITY / Math.max(20, p.speed) * dt * authority);

  // Stall: nose drops, sink builds, controls go mushy until speed returns.
  const stalled = p.speed < STALL_SPEED && !p.grounded;
  if (stalled) p.pitch += (-0.34 - p.pitch) * Math.min(1, dt * 1.8);

  // --- move through the air, plus the sortie's wind and its gusts ---------
  const gust = Math.sin(game.time * 0.7) * Math.min(3, game.sortie * 0.7);
  const fwdX = Math.sin(p.heading), fwdZ = Math.cos(p.heading);
  const climb = Math.sin(p.pitch) * p.speed - (stalled ? (STALL_SPEED - p.speed) * 0.55 : 0);
  p.verticalSpeed = climb;
  p.x += (fwdX * Math.cos(p.pitch) * p.speed + m.wind.x + gust) * dt;
  p.z += (fwdZ * Math.cos(p.pitch) * p.speed + m.wind.z) * dt;
  p.y += climb * dt;
  if (p.y > 950) { p.y = 950; p.pitch = Math.min(p.pitch, 0); }
  game.stalled = stalled;

  // --- cargo in the air -----------------------------------------------------
  for (const parcel of game.parcels) {
    if (parcel.landed) continue;
    parcel.vy -= GRAVITY * dt;
    parcel.x += parcel.vx * dt;
    parcel.z += parcel.vz * dt;
    parcel.y += parcel.vy * dt;
    parcel.spin += dt * 3;
    const ground = Math.max(0, terrainHeight(parcel.x, parcel.z));
    if (parcel.y <= ground + 1) {
      parcel.y = ground + 1;
      parcel.landed = true;
      settleParcel(game, parcel);
    }
  }

  // --- mission progress -----------------------------------------------------
  if (m.stage === 'rings') {
    const ring = m.rings[m.ringIndex];
    if (ring) {
      const d = Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z);
      if (d < RING_RADIUS) {
        ring.taken = true;
        m.ringIndex++;
        const points = 150 + Math.round(Math.max(0, RING_RADIUS - d) * 2);
        game.score += points;
        game.events.push('ring');
        if (m.ringIndex >= m.rings.length) {
          m.stage = 'drop';
          banner(game, 'All rings threaded!', `Now drop the cargo over ${m.village.name} — Space to release`);
        } else {
          banner(game, `Ring ${m.ringIndex} of ${m.rings.length}`, `+${points} · next ring ahead`, 1.8);
        }
      }
    }
  }

  // --- ground contact: landing, scraping, or the end of the story ----------
  const ground = terrainHeight(p.x, p.z);
  const floor = Math.max(ground, 0);
  if (p.y <= floor + 2.2 && !p.grounded) {
    touchDown(game, floor);
  }
  if (p.grounded) {
    p.y = floor + 2.2;
    p.roll *= Math.max(0, 1 - dt * 4);
    // Rollout braking fights the throttle; full power and a pull lifts her
    // off again, so an early landing is a pause, not a shortcut home.
    p.speed = Math.max(0, p.speed + dt * (engine * 11 - 10 - p.speed * 0.06));
    if (p.speed > 31 && input.pitch > 0.45) {
      p.grounded = false;
      p.pitch = 0.16;
      p.y = floor + 6;
      game.events.push('takeoff');
      banner(game, 'Airborne again', 'The sortie is still on — finish the mission', 2.2);
    } else if (p.speed < 6) {
      if (m.stage === 'land') finishSortie(game);
      else banner(game, 'Parked on the strip', 'Full throttle (Shift) and pull ↓ to take off again', 2.6);
    }
  }
}

// Release one parcel from the belly hatch; it keeps the plane's velocity.
export function dropParcel(game) {
  const p = game.plane, m = game.mission;
  if (m.stage !== 'drop' || m.parcelsLeft <= 0 || p.grounded) return false;
  m.parcelsLeft--;
  game.parcels.push({
    x: p.x, y: p.y - 3, z: p.z,
    vx: Math.sin(p.heading) * p.speed * 0.92,
    vz: Math.cos(p.heading) * p.speed * 0.92,
    vy: p.verticalSpeed * 0.4,
    spin: 0, landed: false,
  });
  game.events.push('drop');
  return true;
}

function settleParcel(game, parcel) {
  const m = game.mission;
  const dist = Math.hypot(parcel.x - m.village.x, parcel.z - m.village.z);
  if (dist < 90) {
    const points = dist < 30 ? 600 : dist < 60 ? 420 : 260;
    game.score += points;
    m.dropResult = dist;
    m.stage = 'land';
    game.events.push('delivered');
    banner(game, 'Cargo delivered!', `${Math.round(dist)} m from the village square · +${points} · now land at Home Atoll`);
  } else if (m.parcelsLeft > 0) {
    game.events.push('miss');
    banner(game, 'Wide of the village', `${Math.round(dist)} m out · ${m.parcelsLeft} parcel${m.parcelsLeft === 1 ? '' : 's'} left — lead the target less`, 2.6);
  } else {
    m.dropResult = dist;
    m.stage = 'land';
    game.events.push('miss');
    banner(game, 'Cargo lost to the sea breeze', 'No parcels left · bring her home and land', 3);
  }
}

// Wheels meet ground. On the strip, slow and level, it is a landing; anywhere
// else the terrain grades the attempt, and it grades hard.
function touchDown(game, floor) {
  const p = game.plane;
  const aligned = Math.abs(wrapAngle(p.heading)) < 0.38 || Math.abs(wrapAngle(p.heading - Math.PI)) < 0.38;
  const gentle = p.verticalSpeed > -7 && Math.abs(p.roll) < 0.42;
  if (isOverRunway(p.x, p.z, 6) && aligned && p.speed < 48 && gentle) {
    p.grounded = true;
    p.y = floor + 2.2;
    const quality = p.verticalSpeed > -2.5 && Math.abs(p.x) < 8 ? 'greased' : 'firm';
    game.events.push('landed');
    banner(game, quality === 'greased' ? 'Greased it on!' : 'Down safe', 'Roll out and stop to complete the sortie', 2.6);
    game.landingQuality = quality;
    return;
  }
  const impact = Math.abs(p.verticalSpeed) + Math.max(0, p.speed - 40) * 0.5 + Math.abs(p.roll) * 22;
  if (impact < 16 && p.speed < 55) {
    // A survivable scrape: bounce, bleed hull, keep flying if she can.
    p.hull -= Math.round(impact * 1.6);
    p.y = floor + 9;
    p.pitch = Math.max(p.pitch, 0.14);
    p.speed *= 0.82;
    game.shake = 1;
    game.events.push('scrape');
    banner(game, 'You scraped the terrain!', `Hull ${Math.max(0, Math.round(p.hull))}% · climb away`, 2.4);
    if (p.hull <= 0) crash(game, 'The airframe gave up after one scrape too many.');
    return;
  }
  crash(game, isOverRunway(p.x, p.z, 30)
    ? 'Too fast, too steep or sideways on the strip — the runway keeps the wreck.'
    : 'The island was harder than the aeroplane.');
}

function finishSortie(game) {
  const m = game.mission;
  const minutes = (game.time - m.startedAt) / 60;
  const timeBonus = Math.max(0, Math.round(500 - minutes * 55));
  const hullBonus = Math.round(game.plane.hull * 2);
  const landingBonus = game.landingQuality === 'greased' ? 300 : 140;
  const total = timeBonus + hullBonus + landingBonus;
  game.score += total;
  game.best = Math.max(game.best, game.score);
  game.events.push('sortie');
  banner(game, `Sortie ${game.sortie} complete!`,
    `Landing +${landingBonus} · hull +${hullBonus} · pace +${timeBonus} · refuelled and patched`, 4.5);
  startSortie(game, game.sortie + 1);
}

export function crash(game, reason) {
  game.mode = 'crashed';
  game.crashReason = reason;
  game.best = Math.max(game.best, game.score);
  game.shake = 1.6;
  game.events.push('crash');
}

// What the HUD should tell the pilot to do next, and where it is.
export function currentObjective(game) {
  const m = game.mission;
  if (m.stage === 'rings') {
    const ring = m.rings[m.ringIndex];
    return { label: `Thread ring ${m.ringIndex + 1} of ${m.rings.length}`, x: ring.x, y: ring.y, z: ring.z };
  }
  if (m.stage === 'drop') {
    return { label: `Drop cargo over ${m.village.name} (${m.parcelsLeft} left)`, x: m.village.x, y: 60, z: m.village.z };
  }
  return { label: 'Land on the Home Atoll runway', x: RUNWAY.x, y: RUNWAY.elevation + 30, z: RUNWAY.z };
}
