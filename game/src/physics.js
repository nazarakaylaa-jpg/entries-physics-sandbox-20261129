// physics.js — a small 2D rigid-body impulse engine: circles and boxes, gravity,
// sequential-impulse contacts with friction and restitution, breakable rod / weld /
// pin joints, springs, ropes and wheel motors. Pure logic, no DOM, so it can be
// stepped from a test harness as well as from the game loop.

export const GRAVITY = 900; // px / s^2, tuned for a 1280x800 playfield

let nextBodyId = 1;
let nextJointId = 1;

export function resetIds() {
  nextBodyId = 1;
  nextJointId = 1;
}

/** Create a dynamic or static body. Shape is 'circle' (r) or 'box' (w, h). */
export function makeBody(shape, x, y, opts = {}) {
  const density = opts.density ?? 1;
  let mass;
  let inertia;
  if (shape === 'circle') {
    mass = density * Math.PI * opts.r * opts.r * 0.001;
    inertia = 0.5 * mass * opts.r * opts.r;
  } else {
    mass = density * opts.w * opts.h * 0.001;
    inertia = (mass * (opts.w * opts.w + opts.h * opts.h)) / 12;
  }
  const isStatic = opts.static === true;
  return {
    id: nextBodyId++,
    shape,
    x, y,
    angle: opts.angle ?? 0,
    vx: 0, vy: 0,
    angVel: 0,
    r: opts.r ?? 0,
    w: opts.w ?? 0,
    h: opts.h ?? 0,
    mass: isStatic ? 0 : mass,
    invMass: isStatic ? 0 : 1 / mass,
    inertia: isStatic ? 0 : inertia,
    invInertia: isStatic ? 0 : 1 / inertia,
    restitution: opts.restitution ?? 0.15,
    friction: opts.friction ?? 0.6,
    static: isStatic,
    material: opts.material ?? 'wood',
    color: opts.color ?? '#b07a3f',
    label: opts.label ?? '',
    // gameplay flags
    motor: opts.motor ?? 0, // target angular velocity for wheels, 0 = free
    lift: opts.lift ?? 0, // upward force per second (balloons)
    bomb: opts.bomb ?? false,
    hp: opts.hp ?? Infinity, // structural health; joints break first
    dead: false,
    // scratch, reused by the solver
    _contacts: 0,
  };
}

export function createWorld(opts = {}) {
  return {
    gravity: opts.gravity ?? GRAVITY,
    bodies: [],
    joints: [],
    time: 0,
    // events the game reads each step: {type:'impact', body, speed} etc.
    events: [],
    iterations: opts.iterations ?? 10,
    wind: opts.wind ?? 0,
  };
}

export function addBody(world, body) {
  world.bodies.push(body);
  return body;
}

export function removeBody(world, body) {
  body.dead = true;
  world.bodies = world.bodies.filter((b) => b !== body);
  world.joints = world.joints.filter((j) => j.a !== body && j.b !== body);
}

/**
 * A joint between two bodies (b may be null = the world).
 * type: 'rod' (fixed distance, breakable), 'weld' (two rods = rigid link),
 * 'pin' (two anchor points glued together, free rotation), 'spring' (soft),
 * 'rope' (max distance only).
 * Anchors are local offsets from each body's centre.
 */
export function addJoint(world, type, a, b, ax, ay, bx, by, opts = {}) {
  const joint = {
    id: nextJointId++,
    type,
    a, b,
    ax, ay, bx, by,
    rest: opts.rest ?? Math.hypot(
      (b ? b.x + bx : bx) - (a.x + ax),
      (b ? b.y + by : by) - (a.y + ay),
    ),
    stiffness: opts.stiffness ?? 1,
    breakForce: opts.breakForce ?? Infinity,
    broken: false,
    // accumulated impulse this step, for break checks
    impulse: 0,
    // weld helper: second anchor pair, filled by makeWeld
    ax2: opts.ax2, ay2: opts.ay2, bx2: opts.bx2, by2: opts.by2,
  };
  world.joints.push(joint);
  return joint;
}

/** A weld is two rod constraints at offset anchors, which locks rotation too. */
export function makeWeld(world, a, b, ax, ay, opts = {}) {
  const j = addJoint(world, 'rod', a, b, ax, ay, ax, ay, opts);
  const off = opts.weldOffset ?? 14;
  j.ax2 = ax; j.ay2 = ay + off;
  j.bx2 = bxOf(b, ax); j.by2 = byOf(b, ay + off);
  return j;
  function bxOf(body, lx) { return lx; }
  function byOf(body, ly) { return ly; }
}

function worldPoint(body, lx, ly) {
  if (!body) return { x: lx, y: ly };
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}

function localPoint(body, wx, wy) {
  if (!body) return { x: wx, y: wy };
  const c = Math.cos(-body.angle);
  const s = Math.sin(-body.angle);
  const dx = wx - body.x;
  const dy = wy - body.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

// ---- collision detection -------------------------------------------------

function circleCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rr = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr || d2 === 0) return null;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  return [{ px: a.x + nx * a.r, py: a.y + ny * a.r, nx, ny, pen: rr - d }];
}

function closestPointOnBox(box, px, py) {
  const lp = localPoint(box, px, py);
  const cx = Math.max(-box.w / 2, Math.min(box.w / 2, lp.x));
  const cy = Math.max(-box.h / 2, Math.min(box.h / 2, lp.y));
  const wp = worldPoint(box, cx, cy);
  return { x: wp.x, y: wp.y, inside: cx === lp.x && cy === lp.y, lx: lp.x, ly: lp.y };
}

function circleBox(circle, box) {
  const cp = closestPointOnBox(box, circle.x, circle.y);
  let dx = circle.x - cp.x;
  let dy = circle.y - cp.y;
  let d = Math.hypot(dx, dy);
  if (cp.inside) {
    // Circle centre inside the box: push out along the smallest axis.
    const lx = Math.abs(cp.lx);
    const ly = Math.abs(cp.ly);
    const px = box.w / 2 - lx;
    const py = box.h / 2 - ly;
    const c = Math.cos(box.angle);
    const s = Math.sin(box.angle);
    if (px < py) {
      const nx = (cp.lx >= 0 ? 1 : -1) * c;
      const ny = (cp.lx >= 0 ? 1 : -1) * s;
      return [{ px: circle.x, py: circle.y, nx, ny, pen: px + circle.r }];
    }
    const nx = (cp.ly >= 0 ? -1 : 1) * s;
    const ny = (cp.ly >= 0 ? 1 : -1) * c;
    return [{ px: circle.x, py: circle.y, nx, ny, pen: py + circle.r }];
  }
  if (d >= circle.r || d === 0) return null;
  dx /= d; dy /= d;
  return [{ px: cp.x, py: cp.y, nx: dx, ny: dy, pen: circle.r - d }];
}

function boxAxes(box) {
  const c = Math.cos(box.angle);
  const s = Math.sin(box.angle);
  return [{ x: c, y: s }, { x: -s, y: c }];
}

function boxSupport(box, nx, ny) {
  // Farthest vertex of the box along (nx, ny), in world space.
  const hw = box.w / 2;
  const hh = box.h / 2;
  const corners = [
    [-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh],
  ];
  let best = null;
  let bestD = -Infinity;
  for (const [lx, ly] of corners) {
    const wp = worldPoint(box, lx, ly);
    const d = wp.x * nx + wp.y * ny;
    if (d > bestD) { bestD = d; best = wp; }
  }
  return best;
}

function projectBox(box, ax, ay) {
  const hw = box.w / 2;
  const hh = box.h / 2;
  const c = Math.cos(box.angle);
  const s = Math.sin(box.angle);
  const r = hw * Math.abs(ax * c + ay * s) + hh * Math.abs(ax * -s + ay * c);
  const centre = box.x * ax + box.y * ay;
  return { min: centre - r, max: centre + r };
}

function boxBox(a, b) {
  const axes = [...boxAxes(a), ...boxAxes(b)];
  let minOverlap = Infinity;
  let minAxis = null;
  for (const ax of axes) {
    const pa = projectBox(a, ax.x, ax.y);
    const pb = projectBox(b, ax.x, ax.y);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return null;
    if (overlap < minOverlap) {
      minOverlap = overlap;
      minAxis = ax;
    }
  }
  // Normal points from A to B.
  let nx = minAxis.x;
  let ny = minAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
  // Contact points: vertices of each box that lie inside the other, plus the
  // support points along the normal. Two points are enough for stability.
  const contacts = [];
  const hwA = a.w / 2; const hhA = a.h / 2;
  const hwB = b.w / 2; const hhB = b.h / 2;
  const cornersA = [[-hwA, -hhA], [hwA, -hhA], [hwA, hhA], [-hwA, hhA]].map(([x, y]) => worldPoint(a, x, y));
  const cornersB = [[-hwB, -hhB], [hwB, -hhB], [hwB, hhB], [-hwB, hhB]].map(([x, y]) => worldPoint(b, x, y));
  const inside = (p, box) => {
    const lp = localPoint(box, p.x, p.y);
    return Math.abs(lp.x) <= box.w / 2 + 0.5 && Math.abs(lp.y) <= box.h / 2 + 0.5;
  };
  for (const p of cornersB) if (inside(p, a)) contacts.push(p);
  for (const p of cornersA) if (inside(p, b)) contacts.push(p);
  if (contacts.length === 0) {
    // Edge-edge case: use the midpoint of the two support points.
    const sa = boxSupport(a, nx, ny);
    const sb = boxSupport(b, -nx, -ny);
    contacts.push({ x: (sa.x + sb.x) / 2, y: (sa.y + sb.y) / 2 });
  }
  // Keep at most the two deepest / most separated points.
  const picked = contacts.slice(0, 2);
  return picked.map((p) => ({ px: p.x, py: p.y, nx, ny, pen: minOverlap }));
}

function collide(a, b) {
  if (a.shape === 'circle' && b.shape === 'circle') return circleCircle(a, b);
  // circleBox returns a normal pointing from the box toward the circle.
  if (a.shape === 'circle' && b.shape === 'box') {
    const c = circleBox(a, b);
    if (!c) return null;
    return c.map((pt) => ({ ...pt, nx: -pt.nx, ny: -pt.ny })); // A->B = circle->box
  }
  if (a.shape === 'box' && b.shape === 'circle') {
    return circleBox(b, a); // A->B = box->circle, as returned
  }
  return boxBox(a, b);
}

// ---- solver ---------------------------------------------------------------

function applyImpulse(body, ix, iy, px, py) {
  if (!body || body.invMass === 0) return;
  body.vx += ix * body.invMass;
  body.vy += iy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.angVel += body.invInertia * (rx * iy - ry * ix);
}

function velocityAt(body, px, py) {
  if (!body || body.invMass === 0) return { x: 0, y: 0 };
  const rx = px - body.x;
  const ry = py - body.y;
  return { x: body.vx - body.angVel * ry, y: body.vy + body.angVel * rx };
}

function solveContact(a, b, c, dt, firstIteration) {
  const va = velocityAt(a, c.px, c.py);
  const vb = velocityAt(b, c.px, c.py);
  const rvx = vb.x - va.x;
  const rvy = vb.y - va.y;
  const vn = rvx * c.nx + rvy * c.ny;
  const raX = c.px - a.x; const raY = c.py - a.y;
  const rbX = c.px - b.x; const rbY = c.py - b.y;
  const raCn = raX * c.ny - raY * c.nx;
  const rbCn = rbX * c.ny - rbY * c.nx;
  const kn = a.invMass + b.invMass + a.invInertia * raCn * raCn + b.invInertia * rbCn * rbCn;
  if (kn === 0) return 0;
  // Restitution only on the first iteration of a real impact; later iterations
  // treat the contact as inelastic so the bounce is not re-added each pass.
  const restitution = firstIteration && vn < -60 ? Math.max(a.restitution, b.restitution) : 0;
  const bias = Math.max(0, c.pen - 0.5) * 0.2 / dt;
  const targetVn = -restitution * vn;
  // Split the normal impulse: a velocity part (supporting weight, stopping
  // motion) and a bias part (pushing overlapping shapes apart). Friction is
  // clamped by the velocity part alone: a strong bias inflates the total
  // normal impulse, and letting friction scale with it lets resting weight
  // stall a wheel motor outright.
  let dJnV = (targetVn - vn) / kn;
  const prevJnV = c.jnVelAcc ?? 0;
  const newJnV = Math.max(0, prevJnV + dJnV);
  dJnV = newJnV - prevJnV;
  c.jnVelAcc = newJnV;
  let dJnB = bias / kn;
  const prevJn = c.jnAcc ?? 0;
  const newJn = Math.max(0, prevJn + dJnV + dJnB);
  dJnB = newJn - prevJn - dJnV;
  c.jnAcc = newJn;
  const dJn = dJnV + dJnB;
  // Friction, clamped by the accumulated velocity (support) impulse (Coulomb).
  const tx = -c.ny; const ty = c.nx;
  const vt = rvx * tx + rvy * ty;
  const raCt = raX * ty - raY * tx;
  const rbCt = rbX * ty - rbY * tx;
  const kt = a.invMass + b.invMass + a.invInertia * raCt * raCt + b.invInertia * rbCt * rbCt;
  const mu = Math.sqrt(a.friction * b.friction);
  let dJt = -vt / (kt || 1);
  const prevJt = c.jtAcc ?? 0;
  const maxFriction = mu * c.jnVelAcc;
  const newJt = Math.max(-maxFriction, Math.min(maxFriction, prevJt + dJt));
  dJt = newJt - prevJt;
  c.jtAcc = newJt;
  applyImpulse(a, -c.nx * dJn - tx * dJt, -c.ny * dJn - ty * dJt, c.px, c.py);
  applyImpulse(b, c.nx * dJn + tx * dJt, c.ny * dJn + ty * dJt, c.px, c.py);
  return c.jnAcc;
}

function solveDistanceJoint(world, j, dt, stiff) {
  const a = j.a;
  const b = j.b;
  const pa = worldPoint(a, j.ax, j.ay);
  const pb = b ? worldPoint(b, j.bx, j.by) : { x: j.bx, y: j.by };
  let dx = pb.x - pa.x;
  let dy = pb.y - pa.y;
  const d = Math.hypot(dx, dy);
  if (d === 0) return 0;
  dx /= d; dy /= d;
  const err = d - j.rest;
  if (j.type === 'rope' && err <= 0) return 0; // rope only pulls when taut
  const va = velocityAt(a, pa.x, pa.y);
  const vb = b ? velocityAt(b, pb.x, pb.y) : { x: 0, y: 0 };
  const rvn = (vb.x - va.x) * dx + (vb.y - va.y) * dy;
  const raX = pa.x - a.x; const raY = pa.y - a.y;
  const rbX = b ? pb.x - b.x : 0; const rbY = b ? pb.y - b.y : 0;
  const raCn = raX * dy - raY * dx;
  const rbCn = rbX * dy - rbY * dx;
  const k = a.invMass + (b ? b.invMass : 0)
    + a.invInertia * raCn * raCn + (b ? b.invInertia * rbCn * rbCn : 0);
  if (k === 0) return 0;
  // Baumgarte-style bias: lambda = -(rvn + beta * err / dt) / k
  const beta = 0.2;
  const lam = (-rvn - (beta * err) / dt) / k;
  applyImpulse(a, -dx * lam, -dy * lam, pa.x, pa.y);
  if (b) applyImpulse(b, dx * lam, dy * lam, pb.x, pb.y);
  return Math.abs(lam); // impulse magnitude; joint break thresholds use this scale
}

function solvePinJoint(world, j, dt) {
  // Glue two anchor points together (position constraint on both axes).
  const a = j.a;
  const b = j.b;
  const pa = worldPoint(a, j.ax, j.ay);
  const pb = b ? worldPoint(b, j.bx, j.by) : { x: j.bx, y: j.by };
  const ex = pb.x - pa.x;
  const ey = pb.y - pa.y;
  const err = Math.hypot(ex, ey);
  if (err < 0.01) return 0;
  const nx = ex / err;
  const ny = ey / err;
  const va = velocityAt(a, pa.x, pa.y);
  const vb = b ? velocityAt(b, pb.x, pb.y) : { x: 0, y: 0 };
  const rvn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
  const raX = pa.x - a.x; const raY = pa.y - a.y;
  const rbX = b ? pb.x - b.x : 0; const rbY = b ? pb.y - b.y : 0;
  const raCn = raX * ny - raY * nx;
  const rbCn = rbX * ny - rbY * nx;
  const k = a.invMass + (b ? b.invMass : 0)
    + a.invInertia * raCn * raCn + (b ? b.invInertia * rbCn * rbCn : 0);
  if (k === 0) return 0;
  const lam = (-rvn - (0.2 * err) / dt) / k;
  applyImpulse(a, -nx * lam, -ny * lam, pa.x, pa.y);
  if (b) applyImpulse(b, nx * lam, ny * lam, pb.x, pb.y);
  return Math.abs(lam);
}

/** Radial explosion: push bodies away, break weak joints nearby. Returns hit count. */
export function explode(world, x, y, radius, power) {
  let hits = 0;
  for (const b of world.bodies) {
    if (b.static) continue;
    const dx = b.x - x;
    const dy = b.y - y;
    const d = Math.hypot(dx, dy);
    if (d > radius + 40) continue;
    const fall = Math.max(0, 1 - d / (radius + 40));
    const f = power * fall;
    const nx = d === 0 ? 0 : dx / d;
    const ny = d === 0 ? -1 : dy / d;
    b.vx += nx * f;
    b.vy += ny * f - f * 0.35;
    b.angVel += (Math.random() - 0.5) * f * 0.02;
    hits++;
  }
  for (const j of world.joints) {
    const pa = worldPoint(j.a, j.ax, j.ay);
    const d = Math.hypot(pa.x - x, pa.y - y);
    if (d < radius && j.breakForce < Infinity) {
      j.broken = true;
    }
  }
  world.joints = world.joints.filter((j) => !j.broken);
  return hits;
}

export function stepWorld(world, dt) {
  const sub = 2;
  const h = dt / sub;
  for (let s = 0; s < sub; s++) {
    stepOnce(world, h);
  }
  world.time += dt;
}

function stepOnce(world, dt) {
  world.events.length = 0;
  // Forces.
  for (const b of world.bodies) {
    if (b.static) continue;
    b.vy += world.gravity * dt;
    b.vx += world.wind * dt;
    if (b.lift) b.vy -= b.lift * dt;
    // Wheel motors: spin toward the target angular velocity.
    if (b.motor !== 0) {
      const diff = b.motor - b.angVel;
      b.angVel += diff * Math.min(1, 40 * dt);
    }
    // Traction: a spinning wheel that touches something grips it. The push is
    // applied to the wheel's centre velocity and to any chassis pinned to the
    // wheel, so the pin has nothing to fight and the drive never pitches the
    // vehicle the way a force at the ground contact patch would. Only while
    // grounded (flag from the previous substep).
    if (b.motor !== 0 && b._grounded && b.shape === 'circle') {
      const targetVx = b.motor * b.r;
      const maxA = 500; // px/s^2: enough to climb the 17° ramps in the scenes
      const dv = Math.max(-maxA * dt, Math.min(maxA * dt, targetVx - b.vx));
      b.vx += dv;
      for (const j of world.joints) {
        if (j.type !== 'pin') continue;
        const other = j.a === b ? j.b : j.b === b ? j.a : null;
        if (other && !other.static) other.vx += dv;
      }
    }
    b.vx *= 0.999;
    b.vy *= 0.999;
    b.angVel *= 0.995;
  }
  // Springs apply forces before the velocity solve.
  for (const j of world.joints) {
    if (j.type !== 'spring' || j.broken) continue;
    const pa = worldPoint(j.a, j.ax, j.ay);
    const pb = j.b ? worldPoint(j.b, j.bx, j.by) : { x: j.bx, y: j.by };
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const d = Math.hypot(dx, dy) || 0.001;
    const stretch = d - j.rest;
    const f = stretch * 30; // spring constant
    const nx = dx / d;
    const ny = dy / d;
    if (!j.a.static) { j.a.vx += nx * f * dt * j.a.invMass * 60; j.a.vy += ny * f * dt * j.a.invMass * 60; }
    if (j.b && !j.b.static) { j.b.vx -= nx * f * dt * j.b.invMass * 60; j.b.vy -= ny * f * dt * j.b.invMass * 60; }
  }
  // Broadphase: naive pairs, fine for a few hundred bodies.
  const bodies = world.bodies;
  const contacts = [];
  // Bodies rigidly joined (pin / rod) never collide with each other: a wheel
  // pinned under a chassis overlaps it by design, and welded beams cross.
  // Without this the joint's own bodies explode apart on the first step.
  const joined = new Set();
  for (const j of world.joints) {
    if (j.type !== 'pin' && j.type !== 'rod') continue;
    if (!j.b) continue;
    joined.add(`${Math.min(j.a.id, j.b.id)}:${Math.max(j.a.id, j.b.id)}`);
  }
  for (const b of bodies) b._grounded = false;
  for (let i = 0; i < bodies.length; i++) {
    for (let k = i + 1; k < bodies.length; k++) {
      const a = bodies[i];
      const b = bodies[k];
      if (a.invMass === 0 && b.invMass === 0) continue;
      if (joined.has(`${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`)) continue;
      // Cheap AABB reject.
      const ra = a.shape === 'circle' ? a.r : Math.hypot(a.w, a.h) / 2;
      const rb = b.shape === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
      if (Math.abs(a.x - b.x) > ra + rb || Math.abs(a.y - b.y) > ra + rb) continue;
      const cs = collide(a, b);
      if (cs) {
        for (const c of cs) contacts.push({ a, b, ...c });
        a._grounded = true;
        b._grounded = true;
      }
    }
  }
  // Solve joints + contacts together, several iterations.
  const iters = world.iterations;
  for (let it = 0; it < iters; it++) {
    for (const j of world.joints) {
      if (j.broken) continue;
      let imp = 0;
      if (j.type === 'rod' || j.type === 'rope') {
        imp = solveDistanceJoint(world, j, dt, 1);
        // Weld second anchor.
        if (j.ax2 !== undefined && j.b) {
          const j2 = { ...j, ax: j.ax2, ay: j.ay2, bx: j.bx2, by: j.by2 };
          imp += solveDistanceJoint(world, j2, dt, 1);
        }
      } else if (j.type === 'pin') {
        imp = solvePinJoint(world, j, dt);
      }
      j.impulse = Math.max(j.impulse, imp);
    }
    for (const c of contacts) {
      const imp = solveContact(c.a, c.b, c, dt, it === 0);
      if (it === 0 && imp > 900) {
        world.events.push({ type: 'impact', body: c.a, speed: imp, x: c.px, y: c.py });
      }
    }
  }
  // Break overloaded joints.
  let broke = false;
  for (const j of world.joints) {
    if (!j.broken && j.breakForce < Infinity && j.impulse > j.breakForce) {
      j.broken = true;
      broke = true;
      const pa = worldPoint(j.a, j.ax, j.ay);
      world.events.push({ type: 'break', x: pa.x, y: pa.y });
    }
    j.impulse = 0;
  }
  if (broke) world.joints = world.joints.filter((j) => !j.broken);
  // Integrate positions.
  for (const b of bodies) {
    if (b.static) continue;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle += b.angVel * dt;
    // Kill runaway bodies far below the world.
    if (b.y > 4000 || b.x < -4000 || b.x > 8000) b.dead = true;
  }
  world.bodies = bodies.filter((b) => !b.dead);
  world.joints = world.joints.filter((j) => !j.a.dead && !(j.b && j.b.dead));
}

/** Ray / point pick: topmost body containing (x, y). */
export function pickBody(world, x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const b = world.bodies[i];
    if (b.shape === 'circle') {
      if (Math.hypot(x - b.x, y - b.y) <= b.r + 2) return b;
    } else {
      const lp = localPoint(b, x, y);
      if (Math.abs(lp.x) <= b.w / 2 + 2 && Math.abs(lp.y) <= b.h / 2 + 2) return b;
    }
  }
  return null;
}

/** Serialize the dynamic bodies + joints for undo snapshots. */
export function snapshotWorld(world) {
  return JSON.stringify({
    bodies: world.bodies.filter((b) => !b.static).map((b) => ({
      shape: b.shape, x: b.x, y: b.y, angle: b.angle, r: b.r, w: b.w, h: b.h,
      material: b.material, color: b.color, restitution: b.restitution,
      friction: b.friction, motor: b.motor, lift: b.lift, bomb: b.bomb, label: b.label,
    })),
    joints: world.joints.map((j) => ({
      type: j.type, ai: j.a.id, bi: j.b ? j.b.id : null,
      ax: j.ax, ay: j.ay, bx: j.bx, by: j.by, rest: j.rest,
      breakForce: j.breakForce, ax2: j.ax2, ay2: j.ay2, bx2: j.bx2, by2: j.by2,
    })),
    ids: world.bodies.filter((b) => !b.static).map((b) => b.id),
  });
}

export function restoreWorld(world, snapJson) {
  const snap = JSON.parse(snapJson);
  const byId = new Map();
  world.bodies = world.bodies.filter((b) => b.static);
  world.joints = world.joints.filter((j) => j.a.static && (!j.b || j.b.static));
  snap.bodies.forEach((s, idx) => {
    const b = makeBody(s.shape, s.x, s.y, s);
    b.angle = s.angle;
    addBody(world, b);
    byId.set(snap.ids[idx], b);
  });
  for (const js of snap.joints) {
    const a = byId.get(js.ai);
    const b = js.bi === null ? null : byId.get(js.bi);
    if (!a) continue;
    if (js.bi !== null && !b) continue;
    addJoint(world, js.type, a, b, js.ax, js.ay, js.bx, js.by, {
      rest: js.rest, breakForce: js.breakForce,
      ax2: js.ax2, ay2: js.ay2, bx2: js.bx2, by2: js.by2,
    });
  }
}
