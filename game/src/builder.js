// builder.js — the build interaction: placing parts, dragging beams to length,
// auto-welding parts that touch, pinning wheels, springs, ropes, anchors, erasing,
// dragging bodies with the mouse, and undo. No DOM here except the canvas events
// the game hands in; the toolbar lives in main.js.

import {
  makeBody, addBody, removeBody, addJoint, stepWorld,
  pickBody, snapshotWorld, restoreWorld, explode,
} from './physics.js';
import { PARTS } from './parts.js';
import { weldAt, pinWheel } from './scenes.js';
import { playPop, playBoom, playThud } from './effects.js';

const WELD_RADIUS = 42; // how close a new part's end must be to weld to a neighbour

export function createBuilder(world, particles) {
  return {
    world,
    particles,
    tool: 'select',
    angle: 0, // ghost rotation, radians
    snap: true,
    dragStart: null, // {x, y} for beam drags
    dragBody: null, // body being dragged with the mouse
    dragOffset: { x: 0, y: 0 },
    mouse: { x: 0, y: 0, down: false },
    linkFrom: null, // first body picked for spring / rope
    selected: null,
    frozen: false,
    undoStack: [],
    undoLimit: 40,
  };
}

export function pushUndo(b) {
  b.undoStack.push(snapshotWorld(b.world));
  if (b.undoStack.length > b.undoLimit) b.undoStack.shift();
}

export function undo(b) {
  const snap = b.undoStack.pop();
  if (!snap) return false;
  restoreWorld(b.world, snap);
  b.selected = null;
  b.linkFrom = null;
  return true;
}

function snapCoord(b, v) {
  return b.snap ? Math.round(v / 10) * 10 : v;
}

/** Find a body whose edge is near (x, y), for welding a new part onto it. */
function nearBody(world, x, y, except) {
  let best = null;
  let bestD = WELD_RADIUS;
  for (const other of world.bodies) {
    // Static scene pieces (platforms, walls, ramps) are anchors: a beam end
    // placed near one welds to it, so a bridge can be built across a gap.
    // The flat ground and side walls (material 'ground') are not anchors.
    if (other === except || (other.static && other.material === 'ground')) continue;
    let d;
    if (other.shape === 'circle') {
      d = Math.abs(Math.hypot(x - other.x, y - other.y) - other.r);
    } else {
      const c = Math.cos(-other.angle);
      const s = Math.sin(-other.angle);
      const dx = x - other.x;
      const dy = y - other.y;
      const lx = dx * c - dy * s;
      const ly = dx * s + dy * c;
      const ex = Math.max(Math.abs(lx) - other.w / 2, 0);
      const ey = Math.max(Math.abs(ly) - other.h / 2, 0);
      d = Math.hypot(ex, ey);
    }
    if (d < bestD) { bestD = d; best = other; }
  }
  return best;
}

/** After placing a part, weld it to whatever it touches, so builds hold together. */
function autoWeld(b, placed) {
  const world = b.world;
  const points = [];
  if (placed.shape === 'box') {
    const c = Math.cos(placed.angle);
    const s = Math.sin(placed.angle);
    for (const [lx, ly] of [[-placed.w / 2, 0], [placed.w / 2, 0]]) {
      points.push({ x: placed.x + lx * c - ly * s, y: placed.y + lx * s + ly * c });
    }
  } else {
    points.push({ x: placed.x, y: placed.y });
  }
  for (const p of points) {
    const other = nearBody(world, p.x, p.y, placed);
    if (!other) continue;
    if (placed.material === 'rubber' && placed.shape === 'circle' && placed.label === 'wheel') {
      pinWheel(world, other, placed);
    } else {
      weldAt(world, placed, other, p.x, p.y);
    }
  }
}

function placePart(b, partId, x, y) {
  const part = PARTS[partId];
  if (!part) return null;
  pushUndo(b);
  const opts = {
    material: part.material, color: part.color,
    density: part.density, restitution: part.restitution, friction: part.friction,
    angle: b.angle,
  };
  let body;
  if (part.shape === 'circle') {
    body = makeBody('circle', x, y, { ...opts, r: part.r, lift: part.lift ?? 0, bomb: partId === 'bomb' });
  } else {
    body = makeBody('box', x, y, { ...opts, w: part.w, h: part.h });
  }
  if (partId === 'wheel') body.label = 'wheel';
  addBody(b.world, body);
  autoWeld(b, body);
  playPop();
  return body;
}

function placeBeam(b, x1, y1, x2, y2) {
  const part = PARTS[b.tool];
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 24) return null;
  const clamped = Math.min(len, 340);
  const t = clamped / len;
  const ex = x1 + (x2 - x1) * t;
  const ey = y1 + (y2 - y1) * t;
  const cx = (x1 + ex) / 2;
  const cy = (y1 + ey) / 2;
  const angle = Math.atan2(ey - y1, ex - x1);
  pushUndo(b);
  const body = makeBody('box', cx, cy, {
    w: clamped, h: part.h, angle,
    material: part.material, color: part.color,
    density: part.density, restitution: part.restitution, friction: part.friction,
  });
  addBody(b.world, body);
  autoWeld(b, body);
  playPop();
  return body;
}

function detonateBomb(b, bomb) {
  const x = bomb.x;
  const y = bomb.y;
  removeBody(b.world, bomb);
  explode(b.world, x, y, 190, 950);
  if (b.onExplode) b.onExplode(x, y);
  playBoom();
}

export function builderMouseDown(b, x, y, button = 0) {
  b.mouse.down = true;
  b.mouse.x = x; b.mouse.y = y;
  const tool = b.tool;
  if (tool === 'select') {
    const hit = pickBody(b.world, x, y);
    if (hit) {
      if (hit.material === 'bomb') { detonateBomb(b, hit); return; }
      b.dragBody = hit;
      b.dragOffset = { x: hit.x - x, y: hit.y - y };
      b.selected = hit;
      hit.vx *= 0.4; hit.vy *= 0.4;
    } else {
      b.selected = null;
    }
    return;
  }
  if (tool === 'erase') {
    const hit = pickBody(b.world, x, y);
    if (hit && !hit.static) {
      pushUndo(b);
      removeBody(b.world, hit);
      playThud(0.3);
    }
    return;
  }
  if (tool === 'anchor') {
    const hit = pickBody(b.world, x, y);
    if (hit && !hit.static) {
      pushUndo(b);
      const existing = b.world.joints.find((j) => j.type === 'pin' && j.b === null && j.a === hit);
      if (existing) {
        b.world.joints = b.world.joints.filter((j) => j !== existing);
      } else {
        addJoint(b.world, 'pin', hit, null, 0, 0, hit.x, hit.y, { breakForce: Infinity });
      }
      playPop();
    }
    return;
  }
  if (tool === 'spring' || tool === 'rope') {
    const hit = pickBody(b.world, x, y);
    if (!hit) { b.linkFrom = null; return; }
    if (!b.linkFrom) { b.linkFrom = hit; return; }
    if (b.linkFrom === hit) { b.linkFrom = null; return; }
    pushUndo(b);
    const a = b.linkFrom;
    const bb = hit;
    // Anchor at each body's centre.
    addJoint(b.world, tool, a, bb, 0, 0, 0, 0, {
      rest: Math.hypot(bb.x - a.x, bb.y - a.y),
      breakForce: tool === 'spring' ? 2000 : 1500,
    });
    b.linkFrom = null;
    playPop();
    return;
  }
  const part = PARTS[tool];
  if (!part) return;
  if (part.kind === 'beam') {
    b.dragStart = { x: snapCoord(b, x), y: snapCoord(b, y) };
    return;
  }
  placePart(b, tool, snapCoord(b, x), snapCoord(b, y));
}

export function builderMouseMove(b, x, y) {
  b.mouse.x = x; b.mouse.y = y;
  if (b.dragBody && !b.dragBody.static) {
    // Drag with a stiff spring toward the cursor.
    const tx = x + b.dragOffset.x;
    const ty = y + b.dragOffset.y;
    b.dragBody.vx += (tx - b.dragBody.x) * 0.9;
    b.dragBody.vy += (ty - b.dragBody.y) * 0.9;
    b.dragBody.vx *= 0.7;
    b.dragBody.vy *= 0.7;
  }
}

export function builderMouseUp(b, x, y) {
  b.mouse.down = false;
  if (b.dragBody) { b.dragBody = null; return; }
  if (b.dragStart) {
    const part = PARTS[b.tool];
    if (part && part.kind === 'beam') {
      placeBeam(b, b.dragStart.x, b.dragStart.y, snapCoord(b, x), snapCoord(b, y));
    }
    b.dragStart = null;
  }
}

/** Ghost preview for the current tool, drawn by render. Returns null when none. */
export function builderGhost(b) {
  const { x, y } = b.mouse;
  const part = PARTS[b.tool];
  if (!part) return null;
  if (part.kind === 'beam') {
    if (!b.dragStart) return null;
    return { kind: 'beam', x1: b.dragStart.x, y1: b.dragStart.y, x2: snapCoord(b, x), y2: snapCoord(b, y) };
  }
  return { kind: 'part', part, x: snapCoord(b, x), y: snapCoord(b, y), angle: b.angle };
}

/** Remove every dynamic body (keep the ground and statics). */
export function clearDynamic(b) {
  pushUndo(b);
  for (const body of [...b.world.bodies]) {
    if (!body.static) removeBody(b.world, body);
  }
  b.selected = null;
  b.linkFrom = null;
}

/** Step the world once when unfrozen; always drain its events for effects. */
export function builderStep(b, dt, onEvent) {
  if (!b.frozen) stepWorld(b.world, dt);
  for (const ev of b.world.events) onEvent(ev);
}
