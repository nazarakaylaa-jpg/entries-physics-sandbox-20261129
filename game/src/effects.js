// effects.js — particles (dust, splinters, explosion fire, confetti) and synthesized
// sound effects through WebAudio. No audio files: every sound is an oscillator or
// filtered noise burst built at runtime.

export function createParticles() {
  return { list: [], shake: 0 };
}

export function spawnDust(p, x, y, n = 6, color = '#cbb98f') {
  for (let i = 0; i < n; i++) {
    p.list.push({
      kind: 'dust', x, y,
      vx: (Math.random() - 0.5) * 120, vy: -Math.random() * 90 - 20,
      life: 0.5 + Math.random() * 0.4, age: 0,
      size: 3 + Math.random() * 5, color,
    });
  }
}

export function spawnSplinters(p, x, y, color = '#b07a3f', n = 10) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 80 + Math.random() * 260;
    p.list.push({
      kind: 'chip', x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120,
      life: 0.6 + Math.random() * 0.5, age: 0,
      size: 2 + Math.random() * 4, color,
      rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 12,
    });
  }
}

export function spawnExplosion(p, x, y) {
  p.shake = Math.max(p.shake, 14);
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 120 + Math.random() * 420;
    p.list.push({
      kind: 'fire', x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: 0.4 + Math.random() * 0.5, age: 0,
      size: 5 + Math.random() * 9,
      color: ['#ffdd55', '#ff9933', '#ff5522', '#ffcc88'][i % 4],
    });
  }
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * 140;
    p.list.push({
      kind: 'smoke', x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
      life: 0.9 + Math.random() * 0.7, age: 0,
      size: 8 + Math.random() * 10, color: '#5a5a5a',
    });
  }
  spawnSplinters(p, x, y, '#3a3a3a', 12);
}

export function spawnConfetti(p, x, y, n = 40) {
  const colors = ['#ff5d8f', '#ffd23f', '#3fa7ff', '#7CFC66', '#b388ff'];
  for (let i = 0; i < n; i++) {
    p.list.push({
      kind: 'chip', x, y,
      vx: (Math.random() - 0.5) * 360, vy: -120 - Math.random() * 320,
      life: 1.2 + Math.random() * 0.8, age: 0,
      size: 3 + Math.random() * 4, color: colors[i % colors.length],
      rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 14,
    });
  }
}

export function updateParticles(p, dt) {
  p.shake = Math.max(0, p.shake - dt * 30);
  for (const pt of p.list) {
    pt.age += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    if (pt.kind === 'fire') { pt.vx *= 0.94; pt.vy = pt.vy * 0.94 + 60 * dt; }
    if (pt.kind === 'smoke') { pt.vy -= 40 * dt; pt.size += 12 * dt; }
    if (pt.kind === 'dust') { pt.vy += 160 * dt; pt.vx *= 0.97; }
    if (pt.kind === 'chip') { pt.vy += 900 * dt; pt.rot += pt.vr * dt; }
  }
  p.list = p.list.filter((pt) => pt.age < pt.life);
}

export function drawParticles(ctx, p) {
  for (const pt of p.list) {
    const t = 1 - pt.age / pt.life;
    ctx.globalAlpha = Math.max(0, Math.min(1, t * 1.4));
    if (pt.kind === 'chip') {
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rot);
      ctx.fillStyle = pt.color;
      ctx.fillRect(-pt.size / 2, -pt.size / 4, pt.size, pt.size / 2);
      ctx.restore();
    } else {
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(0.5, pt.size * (pt.kind === 'smoke' ? (1 + pt.age) : t)), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

// ---- sound: tiny WebAudio synth, created lazily on first user gesture ----

let audioCtx = null;
let muted = false;

export function ensureAudio() {
  if (!audioCtx) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
    } catch { audioCtx = null; }
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }

function noiseBuffer(ctx, seconds = 0.3) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

export function playThud(strength = 0.5) {
  if (muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, 0.15);
  const filt = ctx.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.value = 300 + strength * 400;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(Math.min(0.5, 0.1 + strength * 0.25), t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
  src.connect(filt).connect(gain).connect(ctx.destination);
  src.start(t);
  src.stop(t + 0.15);
}

export function playBoom() {
  if (muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, 0.7);
  const filt = ctx.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.setValueAtTime(900, t);
  filt.frequency.exponentialRampToValueAtTime(80, t + 0.6);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.7, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
  src.connect(filt).connect(gain).connect(ctx.destination);
  src.start(t);
  src.stop(t + 0.7);
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(120, t);
  osc.frequency.exponentialRampToValueAtTime(35, t + 0.5);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0.5, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
  osc.connect(og).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.5);
}

export function playCreak() {
  if (muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(90 + Math.random() * 60, t);
  osc.frequency.linearRampToValueAtTime(60, t + 0.18);
  const filt = ctx.createBiquadFilter();
  filt.type = 'bandpass';
  filt.frequency.value = 300;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.06, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
  osc.connect(filt).connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.2);
}

export function playWin() {
  if (muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, i) => {
    const t = ctx.currentTime + i * 0.12;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = f;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.4);
  });
}

export function playPop() {
  if (muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(600, t);
  osc.frequency.exponentialRampToValueAtTime(180, t + 0.09);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.15, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.1);
}
