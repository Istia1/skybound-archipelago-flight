// render.js — the whole visible world on one canvas: a projected terrain
// mesh over a tropical sea, runway, villages, glowing rings, the courier
// plane in chase view, and a working cockpit when the pilot presses C.
// No images, no libraries: every shape is drawn from the simulation state.

import { ISLANDS, LANDMARKS, RUNWAY, TREES, VILLAGES, seededRandom, terrainColour, terrainHeight } from './world.js';
import { RING_RADIUS } from './flight.js';

const FOG = [172, 208, 222];

// Camera for this frame: focal length, horizon line and the plane's frame.
export function makeView(canvas, game) {
  const w = canvas.width, h = canvas.height;
  const p = game.plane;
  return {
    w, h,
    cx: w / 2,
    horizon: h * 0.47 + p.pitch * h * 0.85,
    focal: h * 0.98,
    camY: p.y + (game.camera === 'cockpit' ? 2.4 : 7),
    fwdX: Math.sin(p.heading), fwdZ: Math.cos(p.heading),
    rightX: Math.cos(p.heading), rightZ: -Math.sin(p.heading),
  };
}

// World point -> screen point, or null when behind the camera.
export function projectPoint(view, game, x, y, z) {
  const p = game.plane;
  const dx = x - p.x, dz = z - p.z;
  const fwd = dx * view.fwdX + dz * view.fwdZ;
  if (fwd < 6) return null;
  const right = dx * view.rightX + dz * view.rightZ;
  return {
    x: view.cx + (right / fwd) * view.focal,
    y: view.horizon - ((y - view.camY) / fwd) * view.focal,
    dist: fwd,
    scale: view.focal / fwd,
  };
}

function fogged(rgb, dist, shade = 1) {
  const t = 1 - Math.exp(-dist / 2700);
  const c = rgb.map((v, i) => Math.round((v * shade) * (1 - t) + FOG[i] * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function polygon(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

// ---------------------------------------------------------------- sky & sea
function drawSky(ctx, view, game) {
  const { w, h } = view;
  const dusk = Math.min(0.55, (game.sortie - 1) * 0.09);
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, dusk > 0.25 ? '#2c4a7c' : '#2e7fc2');
  sky.addColorStop(0.42, dusk > 0.25 ? '#7d7fb8' : '#7ec3e8');
  sky.addColorStop(0.62, dusk > 0.25 ? '#f2a56b' : '#cfe9ef');
  sky.addColorStop(1, '#f7dfae');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Sun with a warm halo, low over the western islands.
  const sunX = w * 0.78, sunY = h * 0.2 + dusk * h * 0.16;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, h * 0.42);
  halo.addColorStop(0, 'rgba(255,244,196,0.95)');
  halo.addColorStop(0.12, 'rgba(255,214,140,0.55)');
  halo.addColorStop(1, 'rgba(255,214,140,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);
  ctx.beginPath(); ctx.arc(sunX, sunY, h * 0.035, 0, Math.PI * 2);
  ctx.fillStyle = '#fff6d8'; ctx.fill();
}

function drawClouds(ctx, view, game) {
  const rand = seededRandom(777);
  for (let i = 0; i < 46; i++) {
    const wx = (rand() - 0.5) * 9000, wz = (rand() - 0.5) * 9000;
    const wy = 430 + rand() * 320;
    const s = projectPoint(view, game, wx, wy, wz);
    if (!s || s.dist > 6500) continue;
    const r = Math.max(6, (90 + rand() * 130) * s.scale);
    if (s.x < -r * 2 || s.x > view.w + r * 2 || s.y < -r || s.y > view.horizon + 30) continue;
    ctx.fillStyle = 'rgba(186,203,220,0.4)';
    ctx.beginPath();
    ctx.ellipse(s.x, s.y + r * 0.3, r * 0.95, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,252,246,0.88)';
    for (const [ox, oy, orr] of [[0, 0, 1], [-0.75, 0.14, 0.68], [0.78, 0.12, 0.74],
      [-0.3, -0.34, 0.66], [0.38, -0.4, 0.58], [0.02, -0.52, 0.5]]) {
      ctx.beginPath();
      ctx.ellipse(s.x + ox * r, s.y + oy * r * 0.62, r * orr, r * orr * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ------------------------------------------------------------- terrain mesh
function drawTerrain(ctx, view, game) {
  const p = game.plane;
  // Sea base under everything, inside the rolled layer.
  const sea = ctx.createLinearGradient(0, view.horizon - view.h * 0.1, 0, view.h * 1.3);
  sea.addColorStop(0, '#7fb8c9');
  sea.addColorStop(0.35, '#2b8aa8');
  sea.addColorStop(1, '#14607f');
  ctx.fillStyle = sea;
  ctx.fillRect(-view.w * 0.4, view.horizon - view.h * 0.06, view.w * 1.8, view.h * 1.5);

  const rows = [];
  let dist = 24;
  while (dist < 5600) { rows.push(dist); dist *= 1.155; }
  const cols = 49;
  const grid = rows.map((d) => {
    const half = d * 1.18 + 90;
    const row = [];
    for (let c = 0; c < cols; c++) {
      const lat = -half + (2 * half * c) / (cols - 1);
      const wx = p.x + view.fwdX * d + view.rightX * lat;
      const wz = p.z + view.fwdZ * d + view.rightZ * lat;
      const wy = Math.max(terrainHeight(wx, wz), -2);
      row.push({ s: projectPoint(view, game, wx, wy, wz), h: wy, d, wx, wz });
    }
    return row;
  });

  // Far rows first so nearer ground paints over them.
  for (let r = grid.length - 2; r >= 0; r--) {
    for (let c = 0; c < cols - 1; c++) {
      const a = grid[r][c], b = grid[r][c + 1], e = grid[r + 1][c + 1], f = grid[r + 1][c];
      if (!a.s || !b.s || !e.s || !f.s) continue;
      if (a.s.y < -80 && b.s.y < -80) continue;
      const avgH = (a.h + b.h + e.h + f.h) / 4;
      const slope = Math.min(1, Math.abs(f.h - a.h) / Math.max(8, f.d - a.d) * 2.4);
      // Slope shading plus a whisper of per-quad variation, hashed from the
      // world position so the texture is stable as the plane moves.
      const hash = Math.sin(Math.round(a.wx / 37) * 127.1 + Math.round(a.wz / 37) * 311.7) * 43758.5;
      const jitter = 0.965 + (hash - Math.floor(hash)) * 0.06;
      const shade = (0.84 + Math.min(0.32, Math.max(-0.2, (a.h - f.h) / 90))) * jitter;
      polygon(ctx, [a.s, b.s, e.s, f.s], fogged(terrainColour(avgH, slope), a.d, shade));
    }
  }

  // Sun glints on the water, drifting with the plane.
  ctx.strokeStyle = 'rgba(255,246,210,0.28)';
  ctx.lineWidth = 1.6;
  const rand = seededRandom(4242);
  for (let i = 0; i < 110; i++) {
    const gx = p.x + (rand() - 0.5) * 3600, gz = p.z + (rand() - 0.5) * 3600;
    if (terrainHeight(gx, gz) > -1) continue;
    const s = projectPoint(view, game, gx, 0, gz);
    if (!s || s.dist > 3200) continue;
    const len = Math.max(2, 16 * s.scale);
    ctx.beginPath(); ctx.moveTo(s.x - len, s.y); ctx.lineTo(s.x + len, s.y); ctx.stroke();
  }
}

// ------------------------------------------------------------------- runway
function drawRunway(ctx, view, game) {
  const L = RUNWAY.halfLength, W = RUNWAY.halfWidth, E = RUNWAY.elevation;
  const corners = [[-W, -L], [W, -L], [W, L], [-W, L]]
    .map(([x, z]) => projectPoint(view, game, x, E + 0.4, z));
  if (corners.some((c) => !c)) return;
  polygon(ctx, corners, '#3c4148');
  // Threshold piano keys at both ends.
  ctx.fillStyle = '#f4f6f2';
  for (const endZ of [-L + 16, L - 16]) {
    for (let i = -2; i <= 2; i++) {
      const a = projectPoint(view, game, i * 7 - 2, E + 0.6, endZ - 9);
      const b = projectPoint(view, game, i * 7 + 2, E + 0.6, endZ + 9);
      if (a && b) ctx.fillRect(a.x, Math.min(a.y, b.y), Math.max(1.5, b.x - a.x), Math.abs(b.y - a.y));
    }
  }
  // Centreline dashes.
  for (let z = -L + 55; z < L - 40; z += 46) {
    const a = projectPoint(view, game, -1.1, E + 0.6, z);
    const b = projectPoint(view, game, 1.1, E + 0.6, z + 24);
    if (a && b) polygon(ctx, [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }], '#f8faf4');
  }
  // Edge lights, glowing amber.
  for (let z = -L; z <= L; z += 50) {
    for (const side of [-W - 3, W + 3]) {
      const s = projectPoint(view, game, side, E + 1.2, z);
      if (!s) continue;
      const r = Math.max(1.2, 2.6 * s.scale);
      ctx.beginPath(); ctx.arc(s.x, s.y, r * 2.1, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,190,80,0.28)'; ctx.fill();
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd27a'; ctx.fill();
    }
  }
  // PAPI lights beside the near threshold: white = on glide, red = low.
  const glide = game.plane.y - E;
  for (let i = 0; i < 4; i++) {
    const s = projectPoint(view, game, -W - 14 - i * 5, E + 1.6, -L + 70);
    if (!s) continue;
    ctx.beginPath(); ctx.arc(s.x, s.y, Math.max(1.6, 3 * s.scale), 0, Math.PI * 2);
    ctx.fillStyle = glide > 55 + i * 26 ? '#ffffff' : '#ff4b3e';
    ctx.fill();
  }
}

// ------------------------------------------------------- built things & life
function drawBox(ctx, view, game, x, z, wdt, dep, hgt, wall, roof) {
  const base = Math.max(0, terrainHeight(x, z));
  const c = [[-wdt, -dep], [wdt, -dep], [wdt, dep], [-wdt, dep]];
  const bottom = c.map(([ox, oz]) => projectPoint(view, game, x + ox, base, z + oz));
  const top = c.map(([ox, oz]) => projectPoint(view, game, x + ox, base + hgt, z + oz));
  if (bottom.some((s) => !s) || top.some((s) => !s)) return;
  const shades = [0.78, 1, 0.88, 0.66]; // sun from the west, baked in
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const base = parseInt(wall.slice(1), 16);
    const r = Math.min(255, ((base >> 16) & 255) * shades[i]);
    const g = Math.min(255, ((base >> 8) & 255) * shades[i]);
    const b = Math.min(255, (base & 255) * shades[i]);
    polygon(ctx, [bottom[i], bottom[j], top[j], top[i]], `rgb(${r|0},${g|0},${b|0})`);
  }
  polygon(ctx, top, roof);
}

function drawLandmarks(ctx, view, game) {
  for (const mark of LANDMARKS) {
    const s = projectPoint(view, game, mark.x, Math.max(0, terrainHeight(mark.x, mark.z)), mark.z);
    if (!s || s.dist > 4200) continue;
    if (mark.kind === 'hangar') drawBox(ctx, view, game, mark.x, mark.z, 26, 18, 15, '#b8c4c9', '#c6503f');
    else if (mark.kind === 'tower') {
      drawBox(ctx, view, game, mark.x, mark.z, 7, 7, 34, '#e8e2d2', '#31556e');
      const cab = projectPoint(view, game, mark.x, terrainHeight(mark.x, mark.z) + 40, mark.z);
      if (cab) { ctx.fillStyle = '#9fd8e8'; ctx.fillRect(cab.x - 9 * cab.scale, cab.y - 6 * cab.scale, 18 * cab.scale, 9 * cab.scale); }
    } else if (mark.kind === 'lighthouse') {
      const base = Math.max(0, terrainHeight(mark.x, mark.z));
      for (let i = 0; i < 5; i++) {
        const a = projectPoint(view, game, mark.x, base + i * 11, mark.z);
        const b = projectPoint(view, game, mark.x, base + (i + 1) * 11, mark.z);
        if (!a || !b) continue;
        ctx.fillStyle = i % 2 ? '#f2ede0' : '#d84a3a';
        const wdt = Math.max(1.5, (7 - i * 0.7) * a.scale);
        ctx.fillRect(a.x - wdt, b.y, wdt * 2, a.y - b.y + 1);
      }
      const lamp = projectPoint(view, game, mark.x, base + 58, mark.z);
      if (lamp) {
        const sweep = Math.sin(game.time * 0.8) * 130 * lamp.scale;
        const beam = ctx.createLinearGradient(lamp.x, lamp.y, lamp.x + sweep, lamp.y + 26 * lamp.scale);
        beam.addColorStop(0, 'rgba(255,240,180,0.55)');
        beam.addColorStop(1, 'rgba(255,240,180,0)');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(lamp.x, lamp.y);
        ctx.lineTo(lamp.x + sweep, lamp.y - 12 * lamp.scale);
        ctx.lineTo(lamp.x + sweep, lamp.y + 34 * lamp.scale);
        ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(lamp.x, lamp.y, Math.max(2, 4.5 * lamp.scale), 0, Math.PI * 2);
        ctx.fillStyle = '#fff3b0'; ctx.fill();
      }
    } else if (mark.kind === 'turbine') {
      const base = Math.max(0, terrainHeight(mark.x, mark.z));
      const foot = projectPoint(view, game, mark.x, base, mark.z);
      const hub = projectPoint(view, game, mark.x, base + 78, mark.z);
      if (!foot || !hub) continue;
      ctx.strokeStyle = '#eef2f0';
      ctx.lineWidth = Math.max(1.4, 3.4 * hub.scale);
      ctx.beginPath(); ctx.moveTo(foot.x, foot.y); ctx.lineTo(hub.x, hub.y); ctx.stroke();
      ctx.lineWidth = Math.max(1.1, 2.6 * hub.scale);
      for (let i = 0; i < 3; i++) {
        const a = game.time * 1.7 + i * (Math.PI * 2 / 3);
        ctx.beginPath();
        ctx.moveTo(hub.x, hub.y);
        ctx.lineTo(hub.x + Math.cos(a) * 42 * hub.scale, hub.y + Math.sin(a) * 42 * hub.scale);
        ctx.stroke();
      }
    }
  }
  // Village houses with terracotta roofs, and a boat or two on the water.
  const rand = seededRandom(31337);
  for (const village of VILLAGES) {
    for (let i = 0; i < 9; i++) {
      const hx = village.x + (rand() - 0.5) * 150;
      const hz = village.z + (rand() - 0.5) * 150;
      if (terrainHeight(hx, hz) < 3) continue;
      drawBox(ctx, view, game, hx, hz, 8 + rand() * 5, 7 + rand() * 4, 8 + rand() * 5, '#f0e4c8', '#b8563c');
    }
  }
  for (const [bx, bz] of [[620, 900], [-980, -420], [1500, -1500]]) {
    const s = projectPoint(view, game, bx + Math.sin(game.time * 0.05) * 30, 2, bz);
    if (!s || s.dist > 3800) continue;
    const u = s.scale;
    polygon(ctx, [
      { x: s.x - 26 * u, y: s.y }, { x: s.x + 30 * u, y: s.y },
      { x: s.x + 18 * u, y: s.y + 8 * u }, { x: s.x - 16 * u, y: s.y + 8 * u },
    ], '#7a4a32');
    polygon(ctx, [
      { x: s.x, y: s.y - 46 * u }, { x: s.x, y: s.y - 2 * u }, { x: s.x + 24 * u, y: s.y - 2 * u },
    ], '#fdf6e3');
  }
}

function drawTrees(ctx, view, game) {
  const p = game.plane;
  const visible = [];
  for (const tree of TREES) {
    const dx = tree.x - p.x, dz = tree.z - p.z;
    const fwd = dx * view.fwdX + dz * view.fwdZ;
    if (fwd < 24 || fwd > 2800) continue;
    visible.push({ tree, fwd });
  }
  visible.sort((a, b) => b.fwd - a.fwd);
  for (const { tree } of visible.slice(0, 340)) {
    const base = projectPoint(view, game, tree.x, tree.y, tree.z);
    if (!base || base.x < -40 || base.x > view.w + 40) continue;
    const u = base.scale;
    const hgt = tree.size * u;
    if (hgt < 2.2) continue;
    ctx.strokeStyle = '#6b4a2f';
    ctx.lineWidth = Math.max(1, 1.7 * u);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.quadraticCurveTo(base.x + tree.lean * hgt, base.y - hgt * 0.6, base.x + tree.lean * hgt * 1.6, base.y - hgt);
    ctx.stroke();
    const topX = base.x + tree.lean * hgt * 1.6, topY = base.y - hgt;
    if (tree.palm) {
      ctx.strokeStyle = fogged([46, 140, 74], base.dist);
      ctx.lineWidth = Math.max(1, 2 * u);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + tree.lean * 4;
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.quadraticCurveTo(topX + Math.cos(a) * hgt * 0.55, topY - hgt * 0.34,
          topX + Math.cos(a) * hgt * 0.85, topY + hgt * 0.08);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = fogged([34, 104, 62], base.dist);
      ctx.beginPath();
      ctx.moveTo(topX, topY - hgt * 0.55);
      ctx.lineTo(topX - hgt * 0.42, topY + hgt * 0.25);
      ctx.lineTo(topX + hgt * 0.42, topY + hgt * 0.25);
      ctx.closePath(); ctx.fill();
    }
  }
}

// ------------------------------------------------------------ rings & cargo
function drawRings(ctx, view, game) {
  const m = game.mission;
  if (m.stage !== 'rings') return;
  m.rings.forEach((ring, i) => {
    if (ring.taken || i < m.ringIndex) return;
    const s = projectPoint(view, game, ring.x, ring.y, ring.z);
    if (!s) return;
    const isNext = i === m.ringIndex;
    const r = Math.max(7, RING_RADIUS * s.scale);
    // Light pillar so the ring can be found from across the archipelago.
    const foot = projectPoint(view, game, ring.x, Math.max(0, terrainHeight(ring.x, ring.z)), ring.z);
    if (foot && isNext) {
      const pillar = ctx.createLinearGradient(s.x, s.y, s.x, foot.y);
      pillar.addColorStop(0, 'rgba(255,205,84,0.4)');
      pillar.addColorStop(1, 'rgba(255,205,84,0)');
      ctx.fillStyle = pillar;
      ctx.fillRect(s.x - r * 0.16, s.y, r * 0.32, foot.y - s.y);
    }
    const pulse = 1 + Math.sin(game.time * 3.2) * 0.045;
    ctx.beginPath(); ctx.arc(s.x, s.y, r * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = isNext ? 'rgba(255,205,84,0.35)' : 'rgba(94,220,210,0.22)';
    ctx.lineWidth = Math.max(3, r * 0.22);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(s.x, s.y, r * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = isNext ? '#ffcf54' : '#5edcd2';
    ctx.lineWidth = Math.max(2, r * 0.1);
    ctx.setLineDash([r * 0.5, r * 0.22]);
    ctx.lineDashOffset = -game.time * r * 0.7;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(s.x, s.y, r * 0.82, 0, Math.PI * 2);
    ctx.fillStyle = isNext ? 'rgba(255,220,130,0.13)' : 'rgba(120,230,220,0.07)';
    ctx.fill();
    if (r > 26) {
      ctx.fillStyle = isNext ? '#fff3cf' : '#c9f4ef';
      ctx.font = `700 ${Math.max(13, r * 0.42)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), s.x, s.y);
    }
  });
}

function drawTargetAndParcels(ctx, view, game) {
  const m = game.mission;
  if (m.stage === 'drop') {
    const v = m.village;
    const groundY = Math.max(2, terrainHeight(v.x, v.z));
    const centre = projectPoint(view, game, v.x, groundY + 1, v.z);
    if (centre) {
      for (const [radius, colour] of [[90, 'rgba(255,90,70,0.75)'], [60, 'rgba(255,240,220,0.85)'], [30, 'rgba(255,90,70,0.9)']]) {
        ctx.beginPath();
        ctx.ellipse(centre.x, centre.y, radius * centre.scale, radius * centre.scale * 0.34, 0, 0, Math.PI * 2);
        ctx.fillStyle = colour; ctx.fill();
      }
      // Smoke column: the village is expecting you.
      for (let i = 0; i < 7; i++) {
        const rise = ((game.time * 9 + i * 16) % 112);
        const s = projectPoint(view, game, v.x + rise * 0.24, groundY + 8 + rise, v.z);
        if (!s) continue;
        ctx.beginPath();
        ctx.arc(s.x, s.y, Math.max(2, (4 + rise * 0.09) * s.scale), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(245,242,235,${0.5 - rise / 260})`;
        ctx.fill();
      }
    }
  }
  for (const parcel of game.parcels) {
    const s = projectPoint(view, game, parcel.x, parcel.y, parcel.z);
    if (!s) continue;
    const u = Math.max(2.2, 5.5 * s.scale);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(parcel.landed ? 0 : Math.sin(parcel.spin) * 0.5);
    if (!parcel.landed) { // little cargo parachute
      ctx.beginPath(); ctx.arc(0, -u * 1.5, u * 1.35, Math.PI, 0);
      ctx.fillStyle = '#ffcf54'; ctx.fill();
      ctx.strokeStyle = 'rgba(60,50,30,0.7)'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-u * 1.3, -u * 1.5); ctx.lineTo(0, -u * 0.4);
      ctx.moveTo(u * 1.3, -u * 1.5); ctx.lineTo(0, -u * 0.4);
      ctx.stroke();
    }
    ctx.fillStyle = '#a9743f';
    ctx.fillRect(-u * 0.62, -u * 0.45, u * 1.24, u * 0.95);
    ctx.strokeStyle = '#6e4a26'; ctx.strokeRect(-u * 0.62, -u * 0.45, u * 1.24, u * 0.95);
    ctx.restore();
  }
}

// ------------------------------------------------------------------ aircraft
function drawAircraft(ctx, view, game) {
  const p = game.plane;
  const { w, h } = view;
  // Ground shadow: the pilot's oldest altimeter.
  const groundY = Math.max(0, terrainHeight(p.x, p.z));
  const shadow = projectPoint(view, game, p.x, groundY + 0.5, p.z);
  if (shadow && p.y - groundY < 420) {
    const r = Math.max(8, 15 * shadow.scale);
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, r * 1.7, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(10,30,40,${Math.max(0.08, 0.42 - (p.y - groundY) / 1100)})`;
    ctx.fill();
  }

  const s = h / 700;
  const cx = w / 2 - p.roll * w * 0.035;
  const cy = h * 0.665 + p.pitch * h * 0.055;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.roll * 0.92);
  ctx.scale(s, s);

  // Exhaust puffs and wingtip vapour in a hard bank.
  if (Math.abs(p.roll) > 0.45 && !p.grounded) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 168, 6);
      ctx.quadraticCurveTo(side * 196, 34, side * 188, 86);
      ctx.stroke();
    }
  }

  // Main wing with red tips and ailerons.
  const wing = ctx.createLinearGradient(-175, 0, 175, 0);
  wing.addColorStop(0, '#d84a3a'); wing.addColorStop(0.14, '#f3ead2');
  wing.addColorStop(0.5, '#fbf4dd'); wing.addColorStop(0.86, '#f3ead2');
  wing.addColorStop(1, '#d84a3a');
  polygon(ctx, [{ x: -176, y: 2 }, { x: -34, y: -16 }, { x: 34, y: -16 }, { x: 176, y: 2 },
    { x: 168, y: 20 }, { x: 30, y: 12 }, { x: -30, y: 12 }, { x: -168, y: 20 }], wing);
  ctx.strokeStyle = 'rgba(90,70,40,0.45)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-160, 14); ctx.lineTo(-44, 4); ctx.moveTo(160, 14); ctx.lineTo(44, 4); ctx.stroke();
  ctx.fillStyle = '#31556e';
  ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('SKY-1', -104, 10);
  ctx.fillText('COURIER', 104, 10);

  // Tailplane and fin with the company stripe.
  polygon(ctx, [{ x: -76, y: 84 }, { x: -14, y: 72 }, { x: 14, y: 72 }, { x: 76, y: 84 },
    { x: 70, y: 96 }, { x: -70, y: 96 }], '#f3ead2');
  polygon(ctx, [{ x: -5, y: 92 }, { x: 0, y: 34 }, { x: 9, y: 40 }, { x: 12, y: 92 }], '#d84a3a');
  polygon(ctx, [{ x: 0, y: 48 }, { x: 9, y: 52 }, { x: 10, y: 66 }, { x: 1, y: 62 }], '#ffcf54');

  // Fuselage: a tapered body running nose-up-screen, belly toward camera.
  const body = ctx.createLinearGradient(-30, 0, 30, 0);
  body.addColorStop(0, '#cbbd97'); body.addColorStop(0.5, '#fdf6df'); body.addColorStop(1, '#c4b28a');
  ctx.beginPath();
  ctx.moveTo(0, -96);
  ctx.bezierCurveTo(27, -78, 31, -30, 26, 18);
  ctx.bezierCurveTo(22, 58, 13, 88, 0, 98);
  ctx.bezierCurveTo(-13, 88, -22, 58, -26, 18);
  ctx.bezierCurveTo(-31, -30, -27, -78, 0, -96);
  ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = 'rgba(90,70,40,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
  // Cheatline stripe.
  ctx.beginPath();
  ctx.moveTo(-27, -6); ctx.quadraticCurveTo(0, 8, 27, -6);
  ctx.lineTo(25, 8); ctx.quadraticCurveTo(0, 22, -25, 8);
  ctx.closePath(); ctx.fillStyle = '#d84a3a'; ctx.fill();
  // Canopy glass with a sky reflection.
  const glass = ctx.createLinearGradient(0, -72, 0, -18);
  glass.addColorStop(0, '#bfe9f5'); glass.addColorStop(0.55, '#3d7ea6'); glass.addColorStop(1, '#1d4258');
  ctx.beginPath();
  ctx.ellipse(0, -44, 17, 30, 0, 0, Math.PI * 2);
  ctx.fillStyle = glass; ctx.fill();
  ctx.beginPath(); ctx.ellipse(-6, -58, 5.5, 13, -0.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();
  // Cargo hatch on the belly.
  ctx.strokeStyle = 'rgba(90,70,40,0.65)'; ctx.lineWidth = 2;
  ctx.strokeRect(-11, 30, 22, 26);

  // Propeller blur and spinner at the nose.
  ctx.beginPath(); ctx.ellipse(0, -98, 58, 11, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40,36,30,0.20)'; ctx.fill();
  ctx.save();
  ctx.translate(0, -98); ctx.rotate(p.propAngle);
  ctx.fillStyle = 'rgba(40,36,30,0.55)';
  ctx.fillRect(-56, -2.4, 112, 4.8);
  ctx.restore();
  ctx.beginPath(); ctx.arc(0, -98, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#d84a3a'; ctx.fill();

  // Navigation lights: red port, green starboard, white tail strobe.
  const blink = (game.time % 1.1) < 0.12;
  for (const [x, y, colour] of [[-174, 8, '#ff4b3e'], [174, 8, '#3dff7a'], [0, 97, blink ? '#ffffff' : '#cfd6d2']]) {
    ctx.beginPath(); ctx.arc(x, y, 4.6, 0, Math.PI * 2);
    ctx.fillStyle = colour; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fillStyle = colour + '33'; ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------------------------- cockpit
function gauge(ctx, x, y, r, label, fraction, text, colour = '#ffcf54') {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#10181f'; ctx.fill();
  ctx.lineWidth = 2.4; ctx.strokeStyle = '#5b6b74'; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
    ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
    ctx.strokeStyle = '#cfe3ea'; ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2; ctx.stroke();
  }
  const needle = Math.PI * 0.75 + Math.max(0, Math.min(1, fraction)) * Math.PI * 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(needle) * r * 0.78, y + Math.sin(needle) * r * 0.78);
  ctx.strokeStyle = colour; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r * 0.11, 0, Math.PI * 2);
  ctx.fillStyle = '#e8eef0'; ctx.fill();
  ctx.fillStyle = '#9fb6c0';
  ctx.font = `600 ${Math.max(9, r * 0.3)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + r * 0.52);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.max(11, r * 0.42)}px system-ui, sans-serif`;
  ctx.fillText(text, x, y - r * 0.34);
}

function drawCockpit(ctx, view, game) {
  const p = game.plane;
  const { w, h } = view;
  // Nose cowling and prop arc over the panel.
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 0.94, w * 0.125, h * 0.17, 0, Math.PI, 0);
  ctx.fillStyle = '#e9dcba'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(w / 2, h * 0.775, w * 0.15, h * 0.024, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40,36,30,0.16)'; ctx.fill();
  ctx.save();
  ctx.translate(w / 2, h * 0.775); ctx.rotate(p.propAngle);
  ctx.fillStyle = 'rgba(40,36,30,0.5)';
  ctx.fillRect(-w * 0.155, -2, w * 0.31, 4);
  ctx.restore();
  // Window pillars.
  ctx.fillStyle = '#22303a';
  polygon(ctx, [{ x: 0, y: 0 }, { x: w * 0.055, y: 0 }, { x: w * 0.13, y: h * 0.72 }, { x: 0, y: h * 0.78 }], '#22303a');
  polygon(ctx, [{ x: w, y: 0 }, { x: w * 0.945, y: 0 }, { x: w * 0.87, y: h * 0.72 }, { x: w, y: h * 0.78 }], '#22303a');
  ctx.fillRect(0, 0, w, h * 0.045);
  // Instrument panel.
  const panel = ctx.createLinearGradient(0, h * 0.7, 0, h);
  panel.addColorStop(0, '#33424d'); panel.addColorStop(1, '#141e26');
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, h * 0.79);
  ctx.quadraticCurveTo(w / 2, h * 0.66, w, h * 0.79);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = panel; ctx.fill();
  ctx.strokeStyle = '#0c141a'; ctx.lineWidth = 3; ctx.stroke();

  const gy = h * 0.865, r = h * 0.072;
  gauge(ctx, w * 0.2, gy, r, 'KNOTS', p.speed * 1.944 / 180, String(Math.round(p.speed * 1.944)));
  gauge(ctx, w * 0.8, gy, r, 'ALT FT', p.y * 3.281 / 3200, String(Math.round(p.y * 3.281)));
  gauge(ctx, w * 0.335, gy, r * 0.82, 'FUEL', p.fuel / 100, `${Math.round(p.fuel)}%`, p.fuel < 22 ? '#ff6b57' : '#7ee2a0');
  gauge(ctx, w * 0.665, gy, r * 0.82, 'HULL', p.hull / 100, `${Math.round(p.hull)}%`, p.hull < 35 ? '#ff6b57' : '#7ee2a0');

  // Attitude indicator in the middle: a little horizon that banks with you.
  const ax = w / 2, ay = gy - r * 0.12, ar = r * 1.12;
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.clip();
  ctx.translate(ax, ay); ctx.rotate(-p.roll);
  ctx.fillStyle = '#3d8fc4'; ctx.fillRect(-ar * 1.5, -ar * 1.5 + p.pitch * ar * 1.4, ar * 3, ar * 1.5);
  ctx.fillStyle = '#8a6a44'; ctx.fillRect(-ar * 1.5, p.pitch * ar * 1.4, ar * 3, ar * 1.5);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-ar * 1.5, p.pitch * ar * 1.4 - 1.4, ar * 3, 2.8);
  ctx.restore();
  ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.lineWidth = 3; ctx.strokeStyle = '#5b6b74'; ctx.stroke();
  ctx.strokeStyle = '#ffcf54'; ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(ax - ar * 0.62, ay); ctx.lineTo(ax - ar * 0.2, ay); ctx.lineTo(ax, ay + ar * 0.16);
  ctx.lineTo(ax + ar * 0.2, ay); ctx.lineTo(ax + ar * 0.62, ay);
  ctx.stroke();

  // Yoke, turning and pushing with the pilot's hands.
  ctx.save();
  ctx.translate(w / 2, h * 1.0);
  ctx.rotate(p.roll * 0.85);
  ctx.strokeStyle = '#0e151b'; ctx.lineWidth = h * 0.022; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-w * 0.085, -h * 0.075);
  ctx.quadraticCurveTo(0, -h * 0.028, w * 0.085, -h * 0.075);
  ctx.stroke();
  ctx.restore();
}

// --------------------------------------------------------------------- entry
export function renderWorld(ctx, game) {
  const view = makeView(ctx.canvas, game);
  const p = game.plane;
  drawSky(ctx, view, game);

  // The world rolls around the pilot; the HUD (drawn later) stays level.
  ctx.save();
  const shakeX = game.shake > 0 ? (Math.random() - 0.5) * game.shake * 14 : 0;
  const shakeY = game.shake > 0 ? (Math.random() - 0.5) * game.shake * 11 : 0;
  ctx.translate(view.cx + shakeX, view.h * 0.55 + shakeY);
  ctx.rotate(-p.roll * 0.88);
  ctx.translate(-view.cx, -view.h * 0.55);
  drawClouds(ctx, view, game);
  drawTerrain(ctx, view, game);
  drawRunway(ctx, view, game);
  drawLandmarks(ctx, view, game);
  drawTrees(ctx, view, game);
  if (game.mode !== 'title') {
    drawTargetAndParcels(ctx, view, game);
    drawRings(ctx, view, game);
  }
  ctx.restore();

  if (game.camera === 'cockpit' && game.mode !== 'title') drawCockpit(ctx, view, game);
  else drawAircraft(ctx, view, game);
  return view;
}
