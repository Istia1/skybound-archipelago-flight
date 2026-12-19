// audio.js — every sound is synthesised with WebAudio: a puttering engine,
// slipstream wind, ring chimes, cargo thuds and a small victory arpeggio.
// No audio files, so the game stays a handful of text files.

export function createAudio() {
  let ctx = null;
  let engineOsc = null, engineGain = null, windGain = null, master = null;
  let muted = false;

  function ensureStarted() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);

    // Engine: a low sawtooth through a muffling filter, pitch follows throttle.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 62;
    const muffle = ctx.createBiquadFilter();
    muffle.type = 'lowpass'; muffle.frequency.value = 420;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(muffle).connect(engineGain).connect(master);
    engineOsc.start();

    // Wind: looping filtered noise whose gain follows airspeed.
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = noise; source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass'; band.frequency.value = 900; band.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    source.connect(band).connect(windGain).connect(master);
    source.start();
  }

  function tone(freq, seconds, type = 'sine', gain = 0.16, delay = 0, slideTo = null) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + seconds);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(g).connect(master);
    osc.start(t); osc.stop(t + seconds + 0.05);
  }

  return {
    start: ensureStarted,
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.55;
    },
    // Called every frame while flying.
    update(throttle, speed, flying) {
      if (!ctx) return;
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(48 + throttle * 86, t, 0.08);
      engineGain.gain.setTargetAtTime(flying ? 0.028 + throttle * 0.05 : 0, t, 0.1);
      windGain.gain.setTargetAtTime(flying ? Math.min(0.14, speed / 700) : 0, t, 0.15);
    },
    event(name) {
      if (!ctx) return;
      if (name === 'ring') { tone(880, 0.35, 'sine', 0.18); tone(1318, 0.5, 'sine', 0.14, 0.09); }
      else if (name === 'drop') tone(520, 0.7, 'sine', 0.1, 0, 140);
      else if (name === 'delivered') [659, 880, 1175].forEach((f, i) => tone(f, 0.4, 'triangle', 0.16, i * 0.11));
      else if (name === 'miss') tone(220, 0.45, 'triangle', 0.13, 0, 150);
      else if (name === 'landed') { tone(96, 0.3, 'sine', 0.24); tone(64, 0.45, 'sine', 0.2, 0.05); }
      else if (name === 'scrape') tone(180, 0.35, 'square', 0.07, 0, 70);
      else if (name === 'crash') { tone(70, 1.1, 'sawtooth', 0.26, 0, 32); tone(140, 0.8, 'square', 0.1, 0, 40); }
      else if (name === 'sortie') [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.55, 'triangle', 0.16, i * 0.13));
    },
  };
}
