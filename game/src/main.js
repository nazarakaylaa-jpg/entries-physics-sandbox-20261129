// main.js — Tumbleyard: game loop, input, toolbar, challenges, scoring and the
// URL scene presets (?scene=tower&auto=1). Wires the physics world, the builder
// and the renderer together; the only file that touches the DOM.

import { createWorld, stepWorld, explode, pickBody } from './physics.js';
import { PARTS, TOOL_ORDER, TOOLS } from './parts.js';
import { SCENES, FIELD_W, FIELD_H, GROUND_Y } from './scenes.js';
import { createBuilder, builderMouseDown, builderMouseMove, builderMouseUp, builderGhost, builderStep, undo, clearDynamic, pushUndo } from './builder.js';
import { renderWorld, drawGhostBeam, drawGhostPart, drawFlag, VIEW_OFFSET_Y } from './render.js';
import {
  createParticles, updateParticles, spawnDust, spawnSplinters, spawnExplosion,
  spawnConfetti, playThud, playBoom, playCreak, playWin, playPop, ensureAudio,
  setMuted, isMuted,
} from './effects.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const sceneName = SCENES[params.get('scene')] ? params.get('scene') : 'yard';

const world = createWorld();
const particles = createParticles();
const builder = createBuilder(world, particles);
builder.onExplode = (x, y) => spawnExplosion(particles, x, y);

let scene = null;
let score = 0;
let stars = 0;
let challengeWon = false;
let challengeProgress = 0;
let driveOn = false;
let driveDir = 1;
let lastTime = 0;
let acc = 0;
let toastTimer = 0;
let wonAt = 0;

const el = (id) => document.getElementById(id);
const scoreEl = el('score');
const starsEl = el('stars');
const goalTextEl = el('goal-text');
const goalBarEl = el('goal-bar');
const goalPanelEl = el('goal-panel');
const toastEl = el('toast');
const winBannerEl = el('win-banner');

function showToast(msg, ms = 2600) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  toastTimer = ms / 1000;
}

function addScore(n, why) {
  score += n;
  scoreEl.textContent = `Score ${score}`;
  if (why) showToast(why);
}

function loadScene(name) {
  // Fresh world: rebuild everything so scenes never leak into each other.
  world.bodies.length = 0;
  world.joints.length = 0;
  world.time = 0;
  particles.list.length = 0;
  builder.undoStack.length = 0;
  builder.selected = null;
  builder.linkFrom = null;
  builder.dragBody = null;
  builder.dragStart = null;
  builder.frozen = false;
  el('freeze-btn').textContent = '⏸ Pause';
  scene = SCENES[name];
  scene.build(world);
  challengeWon = false;
  challengeProgress = 0;
  wonAt = 0;
  stars = 0;
  starsEl.textContent = '☆☆☆';
  winBannerEl.classList.remove('show');
  el('scene-name').textContent = scene.name;
  document.querySelectorAll('.scene-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.scene === name);
  });
  if (scene.challenge) {
    goalPanelEl.classList.remove('hidden');
    goalTextEl.textContent = `🎯 ${scene.challenge.goal}`;
  } else {
    goalPanelEl.classList.add('hidden');
  }
  showToast(`${scene.name} — ${scene.tagline}`, 3200);
}

// ---- toolbar ---------------------------------------------------------------

function buildToolbar() {
  const bar = el('toolbar');
  bar.innerHTML = '';
  for (const id of TOOL_ORDER) {
    const def = PARTS[id] || TOOLS[id];
    if (!def) continue;
    const btn = document.createElement('button');
    btn.className = 'tool-btn';
    btn.dataset.tool = id;
    btn.title = `${def.name} — ${def.desc}`;
    btn.innerHTML = `<span class="tool-icon">${def.icon}</span><span class="tool-name">${def.name}</span>`;
    btn.addEventListener('click', () => selectTool(id));
    bar.appendChild(btn);
  }
  selectTool('select');
}

function selectTool(id) {
  builder.tool = id;
  builder.linkFrom = null;
  builder.dragStart = null;
  document.querySelectorAll('.tool-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === id);
  });
  const def = PARTS[id] || TOOLS[id];
  el('tool-hint').textContent = def ? def.desc : '';
}

// ---- physics events -> effects ----------------------------------------------

function onPhysicsEvent(ev) {
  if (ev.type === 'impact') {
    const s = Math.min(1, ev.speed / 2500);
    if (s > 0.25) {
      spawnDust(particles, ev.x, ev.y, Math.round(3 + s * 6));
      playThud(s);
    }
  } else if (ev.type === 'break') {
    spawnSplinters(particles, ev.x, ev.y);
    playCreak();
    addScore(5, '');
  }
}

// ---- challenge checking ------------------------------------------------------

function checkChallenge(dt) {
  if (!scene.challenge || challengeWon) return;
  challengeProgress = scene.challenge.progress(world);
  goalBarEl.style.width = `${Math.round(challengeProgress * 100)}%`;
  if (scene.challenge.win(world)) {
    challengeWon = true;
    wonAt = world.time;
    stars = challengeProgress >= 1 ? 3 : 2;
    starsEl.textContent = '★★★';
    addScore(500, '🏆 Challenge complete! +500');
    spawnConfetti(particles, FIELD_W / 2, 240);
    playWin();
    winBannerEl.classList.add('show');
    setTimeout(() => winBannerEl.classList.remove('show'), 4000);
  }
}

// ---- input -------------------------------------------------------------------

function toLogical(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * FIELD_W,
    // The world is drawn shifted up by VIEW_OFFSET_Y, so screen y maps back up.
    y: ((clientY - rect.top) / rect.height) * FIELD_H + VIEW_OFFSET_Y,
  };
}

canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  const p = toLogical(e.clientX, e.clientY);
  canvas.setPointerCapture(e.pointerId);
  builderMouseDown(builder, p.x, p.y, e.button);
});
canvas.addEventListener('pointermove', (e) => {
  const p = toLogical(e.clientX, e.clientY);
  builderMouseMove(builder, p.x, p.y);
});
canvas.addEventListener('pointerup', (e) => {
  const p = toLogical(e.clientX, e.clientY);
  builderMouseUp(builder, p.x, p.y);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  const k = e.key.toLowerCase();
  if (k === ' ' || k === 'spacebar') {
    driveOn = true;
    driveDir = e.shiftKey ? -1 : 1;
    el('drive-btn').classList.add('active');
    e.preventDefault();
  } else if (k === 'r') {
    builder.angle += Math.PI / 12;
  } else if (k === 'f') {
    toggleFreeze();
  } else if (k === 'm') {
    toggleMute();
  } else if (k === 'h') {
    el('help').classList.toggle('hidden');
  } else if (k === 'delete' || k === 'backspace') {
    if (builder.selected && !builder.selected.static) {
      pushUndo(builder);
      // Erase through the builder's own path:
      builder.tool = 'erase';
      builderMouseDown(builder, builder.selected.x, builder.selected.y);
      builder.tool = 'select';
    }
  } else if ((e.ctrlKey || e.metaKey) && k === 'z') {
    undo(builder);
    e.preventDefault();
  } else if (/^[1-9]$/.test(k) || k === '0') {
    const idx = k === '0' ? 9 : parseInt(k, 10) - 1;
    const id = TOOL_ORDER[idx];
    if (id) selectTool(id);
  }
});
window.addEventListener('keyup', (e) => {
  if (e.key === ' ') {
    driveOn = false;
    el('drive-btn').classList.remove('active');
  }
});

// ---- buttons -----------------------------------------------------------------

function toggleFreeze() {
  builder.frozen = !builder.frozen;
  el('freeze-btn').textContent = builder.frozen ? '▶ Play' : '⏸ Pause';
}

function toggleMute() {
  setMuted(!isMuted());
  el('mute-btn').textContent = isMuted() ? '🔇 Muted' : '🔊 Sound';
}

el('freeze-btn').addEventListener('click', toggleFreeze);
el('undo-btn').addEventListener('click', () => undo(builder));
el('clear-btn').addEventListener('click', () => {
  clearDynamic(builder);
  showToast('Yard cleared. Build something new!');
});
el('mute-btn').addEventListener('click', toggleMute);
el('help-btn').addEventListener('click', () => el('help').classList.toggle('hidden'));
el('help-close').addEventListener('click', () => el('help').classList.add('hidden'));
el('drive-btn').addEventListener('pointerdown', () => { driveOn = true; driveDir = 1; el('drive-btn').classList.add('active'); });
el('drive-btn').addEventListener('pointerup', () => { driveOn = false; el('drive-btn').classList.remove('active'); });
el('drive-btn').addEventListener('pointerleave', () => { driveOn = false; el('drive-btn').classList.remove('active'); });
document.querySelectorAll('.scene-btn').forEach((b) => {
  b.addEventListener('click', () => loadScene(b.dataset.scene));
});

// ---- main loop -----------------------------------------------------------------

function applyDrive() {
  const speed = driveOn ? 7 * driveDir : 0;
  for (const b of world.bodies) {
    if (b.label === 'wheel') b.motor = speed;
  }
}

function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (t - lastTime) / 1000 || 0.016);
  lastTime = t;
  acc += dt;
  const step = 1 / 60;
  let n = 0;
  while (acc >= step && n < 4) {
    applyDrive();
    builderStep(builder, step, onPhysicsEvent);
    acc -= step;
    n++;
  }
  if (n === 4) acc = 0;
  updateParticles(particles, dt);
  checkChallenge(dt);
  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) toastEl.classList.remove('show');
  }
  renderWorld(ctx, world, particles, (c) => {
    // Scene markers.
    if (sceneName === 'tower') {
      // Flag line for the tower challenge.
      c.strokeStyle = 'rgba(212,175,55,0.9)';
      c.lineWidth = 3;
      c.setLineDash([10, 8]);
      c.beginPath();
      c.moveTo(80, 200);
      c.lineTo(FIELD_W - 80, 200);
      c.stroke();
      c.setLineDash([]);
      drawFlag(c, 1080, 200, '#d4af37', 'FLAG — reach this line');
    }
    if (sceneName === 'rover') drawFlag(c, 1150, GROUND_Y, '#2fae4e', 'FINISH');
    if (sceneName === 'bridge') {
      drawFlag(c, 1000, GROUND_Y, '#2fae4e', 'TARGET');
      c.fillStyle = 'rgba(47,174,78,0.15)';
      c.fillRect(800, GROUND_Y - 120, 480, 120);
    }
    // Ghost preview for the active tool.
    const ghost = builderGhost(builder);
    if (ghost) {
      if (ghost.kind === 'beam') {
        const len = Math.hypot(ghost.x2 - ghost.x1, ghost.y2 - ghost.y1);
        drawGhostBeam(c, ghost.x1, ghost.y1, ghost.x2, ghost.y2, len >= 24 && len <= 340);
      } else {
        drawGhostPart(c, ghost.part, ghost.x, ghost.y, ghost.angle, true);
      }
    }
    // Link-in-progress line for spring / rope.
    if (builder.linkFrom) {
      c.strokeStyle = '#e8b13c';
      c.lineWidth = 2;
      c.setLineDash([6, 5]);
      c.beginPath();
      c.moveTo(builder.linkFrom.x, builder.linkFrom.y);
      c.lineTo(builder.mouse.x, builder.mouse.y);
      c.stroke();
      c.setLineDash([]);
    }
    // Selection ring.
    if (builder.selected && !builder.selected.dead) {
      const s = builder.selected;
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2;
      c.setLineDash([6, 4]);
      c.beginPath();
      if (s.shape === 'circle') c.arc(s.x, s.y, s.r + 6, 0, Math.PI * 2);
      else c.rect(s.x - s.w / 2 - 6, s.y - s.h / 2 - 6, s.w + 12, s.h + 12);
      c.stroke();
      c.setLineDash([]);
    }
  }, world.time / 1000);
}

// ---- boot ----------------------------------------------------------------------

buildToolbar();
loadScene(sceneName);
if (params.get('auto') === '1') {
  driveOn = true;
  driveDir = 1;
  el('drive-btn').classList.add('active');
}
if (params.get('tool')) selectTool(params.get('tool'));
if (params.get('frozen') === '1') toggleFreeze();

// Debug / automation handle for screenshots and play-tests.
window.__tumbleyard = {
  state: () => ({
    scene: sceneName,
    bodies: world.bodies.length,
    joints: world.joints.length,
    score,
    challengeProgress,
    challengeWon,
    driveOn,
  }),
  bodies: () => world.bodies.map((b) => ({
    label: b.label, material: b.material, x: Math.round(b.x), y: Math.round(b.y),
    vx: Math.round(b.vx), angVel: +b.angVel.toFixed(2), motor: b.motor,
  })),
  loadScene,
  setDrive: (on, dir = 1) => { driveOn = on; driveDir = dir; },
  explodeAt: (x, y) => { explode(world, x, y, 190, 950); spawnExplosion(particles, x, y); playBoom(); },
  selectTool,
};

requestAnimationFrame(frame);
