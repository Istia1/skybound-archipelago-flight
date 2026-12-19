// hud.js — instruments and words over the world: compass strip, speed and
// altitude tapes, fuel and hull bars, the mission banner, warnings, and the
// title, pause, help and crash screens. All drawn, nothing loaded.

import { currentObjective, headingDegrees, wrapAngle } from './flight.js';
import { projectPoint } from './render.js';
import { terrainHeight } from './world.js';

const INK = '#f4f9fb';
const DIM = 'rgba(220,238,245,0.82)';
const PANEL = 'rgba(10,28,40,0.62)';
const GOLD = '#ffcf54';

function pill(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function text(ctx, value, x, y, size, colour = INK, align = 'center', weight = 700) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

// Compass strip across the top, ticking past as the nose swings.
function drawCompass(ctx, view, game) {
  const { w } = view;
  const stripW = Math.min(460, w * 0.44), x0 = w / 2 - stripW / 2, y = 16;
  pill(ctx, x0, y, stripW, 40, 10);
  const heading = headingDegrees(game.plane.heading);
  const pxPerDeg = stripW / 90;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x0, y, stripW, 40, 10); ctx.clip();
  for (let deg = Math.floor((heading - 50) / 5) * 5; deg <= heading + 50; deg += 5) {
    const shown = ((deg % 360) + 360) % 360;
    const x = w / 2 + (deg - heading) * pxPerDeg;
    const major = shown % 30 === 0;
    ctx.strokeStyle = major ? INK : DIM;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(x, y + 26); ctx.lineTo(x, y + (major ? 34 : 31)); ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[shown] ?? String(shown / 10).padStart(2, '0');
      text(ctx, label, x, y + 15, 15, shown % 90 === 0 ? GOLD : INK);
    }
  }
  ctx.restore();
  // Lubber line and the digital heading.
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 7, y + 40); ctx.lineTo(w / 2 + 7, y + 40); ctx.lineTo(w / 2, y + 50);
  ctx.closePath(); ctx.fill();
  text(ctx, `${String(Math.round(heading)).padStart(3, '0')}°`, w / 2, y + 66, 17, GOLD);
}

// Vertical tape (speed on the left, altitude on the right) with a window.
function drawTape(ctx, view, side, value, step, format, label, danger) {
  const { w, h } = view;
  const tapeW = 76, tapeH = Math.min(330, h * 0.46);
  const x = side === 'left' ? 18 : w - 18 - tapeW;
  const y = h * 0.5 - tapeH / 2;
  pill(ctx, x, y, tapeW, tapeH, 10);
  const pxPerUnit = tapeH / (step * 6);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, tapeW, tapeH, 10); ctx.clip();
  const first = Math.floor((value - step * 3.4) / step) * step;
  for (let v = first; v <= value + step * 3.4; v += step) {
    if (v < 0) continue;
    const ty = h * 0.5 - (v - value) * pxPerUnit;
    ctx.strokeStyle = DIM; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(side === 'left' ? x + tapeW - 16 : x, ty);
    ctx.lineTo(side === 'left' ? x + tapeW : x + 16, ty);
    ctx.stroke();
    text(ctx, format(v), side === 'left' ? x + tapeW - 24 : x + 24, ty, 14, DIM, side === 'left' ? 'right' : 'left', 600);
  }
  ctx.restore();
  // Current-value window with a pointer toward the flight path marker.
  const winY = h * 0.5 - 21;
  ctx.beginPath(); ctx.roundRect(x - 4, winY, tapeW + 8, 42, 8);
  ctx.fillStyle = danger ? '#8c2b1e' : '#0d2f45';
  ctx.fill();
  ctx.strokeStyle = danger ? '#ff8a70' : GOLD; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, format(Math.round(value)), x + tapeW / 2, h * 0.5, 24, '#ffffff');
  text(ctx, label, x + tapeW / 2, y - 16, 13, DIM);
}

function drawBars(ctx, view, game) {
  const { h } = view;
  const p = game.plane;
  const bars = [
    ['FUEL', p.fuel, p.fuel < 22 ? '#ff6b57' : '#7ee2a0'],
    ['HULL', p.hull, p.hull < 35 ? '#ff6b57' : '#7ec8e2'],
  ];
  bars.forEach(([label, value, colour], i) => {
    const x = 20, y = h - 86 + i * 34, wdt = 190;
    pill(ctx, x, y, wdt + 64, 26, 8);
    text(ctx, label, x + 10, y + 13, 13, DIM, 'left');
    ctx.beginPath(); ctx.roundRect(x + 56, y + 7, wdt - 46, 12, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x + 56, y + 7, Math.max(0, (wdt - 46) * value / 100), 12, 6);
    ctx.fillStyle = colour; ctx.fill();
    text(ctx, `${Math.round(value)}%`, x + wdt + 56, y + 13, 13, INK, 'right');
  });
  // Throttle lever readout beside the bars.
  const tx = 20, ty = h - 124;
  pill(ctx, tx, ty, 254, 26, 8);
  text(ctx, 'THROTTLE', tx + 10, ty + 13, 13, DIM, 'left');
  ctx.beginPath(); ctx.roundRect(tx + 96, ty + 7, 104, 12, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(tx + 96, ty + 7, 104 * p.throttle, 12, 6);
  ctx.fillStyle = GOLD; ctx.fill();
  text(ctx, `${Math.round(p.throttle * 100)}%`, tx + 246, ty + 13, 13, INK, 'right');
}

// Mission banner, score block, objective marker and warnings.
function drawMission(ctx, view, game) {
  const { w, h } = view;
  const objective = currentObjective(game);
  const dist = Math.hypot(game.plane.x - objective.x, game.plane.z - objective.z);
  const label = `${objective.label} · ${(dist / 1000).toFixed(1)} km`;
  ctx.font = '700 19px system-ui, sans-serif';
  const labelW = ctx.measureText(label).width + 44;
  pill(ctx, w / 2 - labelW / 2, 96, labelW, 38, 19);
  text(ctx, label, w / 2, 115, 19, INK);

  // Score, sortie and clock, top right.
  pill(ctx, w - 238, 16, 220, 74, 12);
  text(ctx, `SCORE ${game.score.toLocaleString('en-US')}`, w - 222, 40, 21, GOLD, 'left');
  const clock = `${Math.floor(game.time / 60)}:${String(Math.floor(game.time % 60)).padStart(2, '0')}`;
  text(ctx, `Sortie ${game.sortie} · ${clock} · best ${game.best.toLocaleString('en-US')}`, w - 222, 68, 14.5, DIM, 'left', 600);

  // Wind readout, top left.
  const wind = game.mission.wind;
  const windSpeed = Math.hypot(wind.x, wind.z) * 1.944;
  const windFrom = headingDegrees(Math.atan2(-wind.x, -wind.z));
  pill(ctx, 18, 16, 196, 74, 12);
  text(ctx, `WIND ${String(Math.round(windFrom)).padStart(3, '0')}° / ${Math.round(windSpeed)} kt`, 34, 40, 16, INK, 'left');
  text(ctx, game.camera === 'cockpit' ? 'Cockpit view · C for chase' : 'Chase view · C for cockpit', 34, 68, 14, DIM, 'left', 600);

  // Objective diamond on screen, or an edge arrow pointing the way.
  const s = projectPoint(view, game, objective.x, objective.y, objective.z);
  const bearing = Math.atan2(objective.x - game.plane.x, objective.z - game.plane.z);
  const relative = wrapAngle(bearing - game.plane.heading);
  if (s && s.x > 60 && s.x < w - 60 && s.y > 90 && s.y < h - 60) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
    ctx.strokeRect(-11, -11, 22, 22);
    ctx.restore();
  } else {
    const ax = w / 2 + Math.sin(relative) * Math.min(w, h) * 0.34;
    const ay = h * 0.46 - Math.cos(relative) * Math.min(w, h) * 0.3;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(relative);
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(13, 12); ctx.lineTo(0, 4); ctx.lineTo(-13, 12);
    ctx.closePath();
    ctx.fillStyle = GOLD; ctx.fill();
    ctx.restore();
  }

  // Flight-path marker at screen centre.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(w / 2, h * 0.46, 13, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 30, h * 0.46); ctx.lineTo(w / 2 - 15, h * 0.46);
  ctx.moveTo(w / 2 + 15, h * 0.46); ctx.lineTo(w / 2 + 30, h * 0.46);
  ctx.moveTo(w / 2, h * 0.46 - 15); ctx.lineTo(w / 2, h * 0.46 - 26);
  ctx.stroke();

  // Warnings that earn their flashing.
  const p = game.plane;
  const warnings = [];
  if (game.stalled) warnings.push(['STALL — nose down, add power', '#ff6b57']);
  if (p.fuel <= 0) warnings.push(['ENGINE OUT — glide her home', '#ff6b57']);
  else if (p.fuel < 18) warnings.push(['LOW FUEL', GOLD]);
  const clearance = p.y - Math.max(0, terrainHeight(p.x, p.z));
  if (!p.grounded && clearance < 55 && p.verticalSpeed < -4) warnings.push(['TERRAIN — pull up', '#ff6b57']);
  warnings.forEach(([label2, colour], i) => {
    if (Math.floor(game.time * 2.4) % 2 === 0 || i > 0) {
      text(ctx, label2, w / 2, h * 0.3 + i * 34, 25, colour);
    }
  });

  // Transient banner from the mission logic.
  if (game.banner && game.time < game.banner.until) {
    const fade = Math.min(1, (game.banner.until - game.time) / 0.5);
    ctx.globalAlpha = fade;
    ctx.font = '800 40px system-ui, sans-serif';
    const bw = Math.max(ctx.measureText(game.banner.text).width,
      ctx.measureText(game.banner.sub).width * 0.62) + 70;
    pill(ctx, w / 2 - bw / 2, h * 0.205, bw, 92, 16);
    text(ctx, game.banner.text, w / 2, h * 0.205 + 34, 40, GOLD, 'center', 800);
    text(ctx, game.banner.sub, w / 2, h * 0.205 + 68, 17, INK, 'center', 600);
    ctx.globalAlpha = 1;
  }
}

// --------------------------------------------------------------- full screens
function dim(ctx, view, alpha = 0.42) {
  ctx.fillStyle = `rgba(6,22,34,${alpha})`;
  ctx.fillRect(0, 0, view.w, view.h);
}

function drawTitle(ctx, view, game) {
  const { w, h } = view;
  dim(ctx, view, 0.3);
  text(ctx, 'SKYBOUND', w / 2, h * 0.2, Math.min(96, w * 0.09), '#ffffff', 'center', 900);
  text(ctx, 'A R C H I P E L A G O   C O U R I E R', w / 2, h * 0.2 + Math.min(64, w * 0.06), Math.min(30, w * 0.028), GOLD, 'center', 800);
  text(ctx, 'Thread the rings · drop the cargo · land her home. Every sortie, the wind rises.',
    w / 2, h * 0.2 + Math.min(104, w * 0.1), 19, INK, 'center', 600);

  const cardW = Math.min(660, w * 0.86), cardX = w / 2 - cardW / 2, cardY = h * 0.47;
  pill(ctx, cardX, cardY, cardW, 218, 18);
  const rows = [
    ['↑ ↓ ← →  or  W A S D / mouse', 'pitch and bank (pull ↓ to climb)'],
    ['Shift / Ctrl  or  mouse wheel', 'throttle up and down'],
    ['Space / click', 'release cargo over the village'],
    ['C · P · M · H', 'cockpit · pause · mute · help'],
  ];
  rows.forEach(([keys, what], i) => {
    text(ctx, keys, cardX + 34, cardY + 42 + i * 40, 18, GOLD, 'left', 800);
    text(ctx, what, cardX + cardW - 34, cardY + 42 + i * 40, 17, INK, 'right', 600);
  });
  text(ctx, 'Mind the stall, the fuel gauge and the islands. They are all harder than you.',
    w / 2, cardY + 196, 15.5, DIM, 'center', 600);

  const pulse = 0.75 + Math.sin(game.time * 3) * 0.25;
  ctx.globalAlpha = pulse;
  text(ctx, 'Press ENTER or click to fly', w / 2, cardY + 272, 30, '#ffffff', 'center', 900);
  ctx.globalAlpha = 1;
}

function drawCrashed(ctx, view, game) {
  const { w, h } = view;
  dim(ctx, view, 0.55);
  text(ctx, 'DOWN IN THE ARCHIPELAGO', w / 2, h * 0.34, Math.min(58, w * 0.055), '#ff8a70', 'center', 900);
  text(ctx, game.crashReason ?? 'The flight ended early.', w / 2, h * 0.34 + 58, 20, INK, 'center', 600);
  text(ctx, `Score ${game.score.toLocaleString('en-US')} · reached sortie ${game.sortie} · best ${game.best.toLocaleString('en-US')}`,
    w / 2, h * 0.34 + 108, 21, GOLD);
  text(ctx, 'Press ENTER or click to fly again', w / 2, h * 0.34 + 168, 26, '#ffffff', 'center', 900);
}

function drawPaused(ctx, view) {
  dim(ctx, view, 0.45);
  text(ctx, 'PAUSED', view.w / 2, view.h * 0.42, 54, '#ffffff', 'center', 900);
  text(ctx, 'P or Esc to resume · R to restart the run', view.w / 2, view.h * 0.42 + 58, 19, DIM, 'center', 600);
}

function drawHelp(ctx, view) {
  const { w, h } = view;
  dim(ctx, view, 0.5);
  const cardW = Math.min(700, w * 0.88), cardX = w / 2 - cardW / 2, cardY = h * 0.2;
  pill(ctx, cardX, cardY, cardW, 400, 18);
  text(ctx, 'HOW TO FLY THE COURIER RUN', w / 2, cardY + 44, 26, GOLD, 'center', 900);
  const lines = [
    '1. Thread each gold ring in order — the pillar of light marks the next.',
    '2. Over the village, release cargo with Space. Lead the target:',
    '    the parcel keeps your speed and drifts with the wind.',
    '3. Land on the Home Atoll strip: lined up, under 95 kt, gentle sink.',
    '    The PAPI lights beside the threshold grade your glide path.',
    'Bank to turn, pull to climb, and watch the speed tape: below the',
    'stall the nose drops until the wing flies again. Fuel burns with',
    'throttle, hull is spent on scrapes, and each sortie adds a ring,',
    'more wind and later light. H closes this card.',
  ];
  lines.forEach((line, i) => text(ctx, line, cardX + 40, cardY + 96 + i * 32, 17.5, INK, 'left', 600));
}

// --------------------------------------------------------------------- entry
export function renderHud(ctx, view, game) {
  const p = game.plane;
  if (game.mode !== 'title') {
    drawCompass(ctx, view, game);
    if (game.camera !== 'cockpit') { // the panel gauges carry these instead
      drawTape(ctx, view, 'left', p.speed * 1.944, 20, (v) => String(v), 'KNOTS', game.stalled);
      drawTape(ctx, view, 'right', p.y * 3.281, 200, (v) => String(v), 'ALT FT', false);
      drawBars(ctx, view, game);
    }
    drawMission(ctx, view, game);
    text(ctx, 'Arrows/WASD or mouse fly · Shift/Ctrl throttle · Space drop · C cockpit · P pause · M mute · H help',
      view.w / 2, view.h - 18, 14, 'rgba(230,244,248,0.85)', 'center', 600);
  }
  if (game.mode === 'title') drawTitle(ctx, view, game);
  else if (game.mode === 'crashed') drawCrashed(ctx, view, game);
  else if (game.mode === 'paused') drawPaused(ctx, view);
  if (game.help && game.mode === 'flying') drawHelp(ctx, view);
}
