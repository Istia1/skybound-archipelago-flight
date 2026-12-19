// input.js — keyboard, mouse and touch, folded into one pilot intent:
// pitch and roll in -1..1, a throttle nudge, and one-shot action presses.

export function createInput(canvas) {
  const keys = new Set();
  const input = {
    pitch: 0, roll: 0, throttleDelta: 0,
    pressed: new Set(),       // one-shot actions drained by main each frame
    pointerActive: false, pointerX: 0, pointerY: 0,
  };

  const KEY_ACTIONS = {
    Enter: 'start', Space: 'drop', KeyP: 'pause', Escape: 'pause',
    KeyM: 'mute', KeyC: 'camera', KeyH: 'help', KeyR: 'restart',
  };

  addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat && KEY_ACTIONS[event.code]) input.pressed.add(KEY_ACTIONS[event.code]);
    keys.add(event.code);
  });
  addEventListener('keyup', (event) => keys.delete(event.code));
  addEventListener('blur', () => keys.clear());

  // Mouse: position relative to centre is the yoke; wheel works the throttle;
  // a click starts, drops cargo, or restarts, depending on the mode.
  canvas.addEventListener('pointermove', (event) => {
    input.pointerActive = true;
    input.pointerX = (event.clientX / innerWidth) * 2 - 1;
    input.pointerY = (event.clientY / innerHeight) * 2 - 1;
  });
  canvas.addEventListener('pointerdown', (event) => {
    input.pointerActive = true;
    input.pointerX = (event.clientX / innerWidth) * 2 - 1;
    input.pointerY = (event.clientY / innerHeight) * 2 - 1;
    input.pressed.add('click');
  });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    input.throttleDelta += event.deltaY < 0 ? 0.9 : -0.9;
  }, { passive: false });

  // Fold the raw devices into this frame's intent.
  input.poll = () => {
    let pitch = 0, roll = 0, throttle = 0;
    if (keys.has('ArrowUp') || keys.has('KeyW')) pitch -= 1;    // push: nose down
    if (keys.has('ArrowDown') || keys.has('KeyS')) pitch += 1;  // pull: nose up
    if (keys.has('ArrowLeft') || keys.has('KeyA')) roll -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) roll += 1;
    if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyE')) throttle += 1;
    if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyQ')) throttle -= 1;
    if (pitch === 0 && roll === 0 && input.pointerActive) {
      // A gentle dead zone so a parked mouse does not steer the plane.
      const dead = (v) => (Math.abs(v) < 0.09 ? 0 : v);
      roll = dead(input.pointerX) * 1.15;
      pitch = dead(-input.pointerY) * 1.1;
    }
    input.pitch = Math.max(-1, Math.min(1, pitch));
    input.roll = Math.max(-1, Math.min(1, roll));
    input.throttleDelta = Math.max(-1.4, Math.min(1.4, throttle + input.throttleDelta));
    const frame = {
      pitch: input.pitch, roll: input.roll,
      throttleDelta: input.throttleDelta,
      pressed: new Set(input.pressed),
    };
    input.throttleDelta = 0;
    input.pressed.clear();
    return frame;
  };

  return input;
}
