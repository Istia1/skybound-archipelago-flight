// main.js — boot, the frame loop and mode changes for Skybound Archipelago
// Courier. Simulation lives in flight.js, drawing in render.js and hud.js;
// this file only wires devices, time and screens together.

import { dropParcel, newGame, startSortie, stepFlight } from './flight.js';
import { renderWorld } from './render.js';
import { renderHud } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();
let game = newGame();
let frozen = false; // screenshot poses hold still for the camera

function resize() {
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();

function announce(message) {
  status.textContent = message;
}

function freshRun() {
  const best = game.best, muted = game.muted, camera = game.camera;
  game = newGame();
  game.best = best; game.muted = muted; game.camera = camera;
  game.mode = 'flying';
  announce('Sortie 1. Thread the gold rings.');
}

function handleActions(pressed) {
  if (pressed.size) audio.start();
  for (const action of pressed) {
    if (action === 'mute') {
      game.muted = !game.muted;
      audio.setMuted(game.muted);
      announce(game.muted ? 'Sound muted.' : 'Sound on.');
    } else if (action === 'camera') {
      game.camera = game.camera === 'chase' ? 'cockpit' : 'chase';
      announce(`${game.camera} view.`);
    } else if (action === 'help') {
      game.help = !game.help;
    } else if (action === 'pause') {
      if (game.mode === 'flying') game.mode = 'paused';
      else if (game.mode === 'paused') game.mode = 'flying';
    } else if (action === 'restart') {
      if (game.mode !== 'title') freshRun();
    } else if (action === 'start' || action === 'click') {
      if (game.mode === 'title' || game.mode === 'crashed') freshRun();
      else if (game.mode === 'flying' && action === 'click') {
        if (dropParcel(game)) announce('Cargo away.');
      }
    } else if (action === 'drop') {
      if (game.mode === 'flying' && dropParcel(game)) announce('Cargo away.');
    }
  }
}

// On the title screen the courier flies a gentle circuit by herself, so the
// first thing a pilot sees is the archipelago, not a menu over a void.
function demoFlight(dt) {
  const p = game.plane;
  p.fuel = 100; p.hull = 100;
  const pitch = Math.max(-0.6, Math.min(0.6, (330 - p.y) / 120));
  stepFlight(game, { pitch, roll: 0.34, throttleDelta: (0.66 - p.throttle) * 2 }, dt);
  game.banner = null;
  game.events.length = 0;
  if (game.mode === 'crashed') { game.mode = 'title'; startSortie(game, 1, true); }
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const intent = input.poll();
  if (!frozen) handleActions(intent.pressed);

  if (!frozen) {
    if (game.mode === 'flying') stepFlight(game, intent, dt);
    else if (game.mode === 'title') demoFlight(dt);
    else game.time += dt * 0.25; // banners and lights keep breathing
    game.shake = Math.max(0, game.shake - dt * 2.2);
  }

  for (const event of game.events.splice(0)) {
    audio.event(event);
    if (event === 'ring') announce('Ring threaded.');
    if (event === 'delivered') announce('Cargo delivered. Land at Home Atoll.');
    if (event === 'crash') announce(`Crashed. ${game.crashReason ?? ''}`);
  }
  audio.update(game.plane.throttle, game.plane.speed, game.mode === 'flying');

  const view = renderWorld(ctx, game);
  renderHud(ctx, view, game);
}
requestAnimationFrame(frame);

// Screenshot poses (?shot=cover|cockpit|landing|title): the real game, posed
// mid-sortie so the maker can photograph it. Nothing is faked or composited.
function poseForScreenshot(name) {
  frozen = true;
  game.time = 42;
  if (name === 'title') {
    game.mode = 'title';
    Object.assign(game.plane, { x: -620, z: -1380, y: 300, heading: 0.42, pitch: 0.03, roll: -0.09, speed: 56, throttle: 0.7 });
    return;
  }
  game.mode = 'flying';
  game.score = 1450;
  if (name === 'cockpit') {
    game.camera = 'cockpit';
    Object.assign(game.plane, { x: -540, z: -1280, y: 265, heading: 0.38, pitch: 0.04, roll: -0.14, speed: 58, throttle: 0.74, fuel: 78 });
    game.mission.rings[0] = { x: -345, z: -795, y: 278, taken: false };
  } else if (name === 'landing') {
    game.mission.stage = 'land';
    Object.assign(game.plane, { x: 135, z: -1080, y: 178, heading: -0.09, pitch: -0.04, roll: 0.05, speed: 39, throttle: 0.34, fuel: 41, hull: 88 });
    game.banner = { text: 'Cargo delivered!', sub: '38 m from the village square · +600 · now land at Home Atoll', until: game.time + 99 };
  } else { // cover: chase view, ring ahead, runway and islands in frame
    Object.assign(game.plane, { x: -660, z: -1420, y: 255, heading: 0.44, pitch: 0.02, roll: -0.17, speed: 59, throttle: 0.76, fuel: 82 });
    game.mission.rings[0] = { x: -438, z: -952, y: 270, taken: false };
    game.mission.rings[1] = { x: 520, z: 240, y: 310, taken: false };
  }
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot) poseForScreenshot(shot);

// A small handle for automated play-tests: read state, step the simulation.
window.__skybound = {
  get game() { return game; },
  step(intent, dt) { stepFlight(game, intent, dt); },
  drop() { return dropParcel(game); },
  start() { freshRun(); },
};
