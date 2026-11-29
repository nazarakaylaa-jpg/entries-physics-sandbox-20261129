// scenes.js — preset worlds and the four challenges. Each scene builds the static
// ground and a starter construction; each challenge adds a win condition the game
// checks every frame. All coordinates are in the 1280x800 playfield.

import { makeBody, addBody, addJoint } from './physics.js';
import { weldStrength } from './parts.js';

export const FIELD_W = 1280;
export const FIELD_H = 800;
export const GROUND_Y = 760;

function ground(world, cx, w) {
  const g = makeBody('box', cx, GROUND_Y + 20, { w, h: 40, static: true, material: 'ground' });
  addBody(world, g);
  return g;
}

// A raised platform: drawn like ground, but acts as an anchor — beams weld to it.
function platform(world, cx, w) {
  const g = makeBody('box', cx, GROUND_Y + 20, { w, h: 40, static: true, material: 'platform' });
  addBody(world, g);
  return g;
}

function sideWalls(world) {
  addBody(world, makeBody('box', -30, 400, { w: 40, h: 1200, static: true, material: 'ground' }));
  addBody(world, makeBody('box', FIELD_W + 30, 400, { w: 40, h: 1200, static: true, material: 'ground' }));
}

function box(world, x, y, w, h, material = 'wood', color = '#b07a3f') {
  const b = makeBody('box', x, y, { w, h, material, color });
  addBody(world, b);
  return b;
}

function ball(world, x, y, r, color = '#e4572e') {
  const b = makeBody('circle', x, y, { r, restitution: 0.75, material: 'rubber', color });
  addBody(world, b);
  return b;
}

function wheel(world, x, y, r = 26) {
  const b = makeBody('circle', x, y, {
    r, density: 1.4, friction: 0.95, material: 'rubber', color: '#2b2f36',
  });
  addBody(world, b);
  return b;
}

/** Weld two bodies at the given world point, with the material's strength. */
export function weldAt(world, a, b, wx, wy) {
  const la = { x: wx - a.x, y: wy - a.y };
  // Rotate the local offset into each body's frame.
  const toLocal = (body, dx, dy) => {
    const c = Math.cos(-body.angle);
    const s = Math.sin(-body.angle);
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  };
  const laLocal = toLocal(a, wx - a.x, wy - a.y);
  const lbLocal = toLocal(b, wx - b.x, wy - b.y);
  const strength = weldStrength(a.material, b.material);
  const j = addJoint(world, 'rod', a, b, laLocal.x, laLocal.y, lbLocal.x, lbLocal.y, {
    breakForce: strength,
  });
  // Second anchor 14px below the first locks rotation (a weld, not a hinge).
  const la2 = toLocal(a, wx - a.x, wy - a.y + 14);
  const lb2 = toLocal(b, wx - b.x, wy - b.y + 14);
  addJoint(world, 'rod', a, b, la2.x, la2.y, lb2.x, lb2.y, { breakForce: strength });
  return j;
}

/** Pin a wheel to a chassis body at the wheel's centre (free rotation). */
export function pinWheel(world, chassis, wh) {
  const c = Math.cos(-chassis.angle);
  const s = Math.sin(-chassis.angle);
  const dx = wh.x - chassis.x;
  const dy = wh.y - chassis.y;
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return addJoint(world, 'pin', chassis, wh, lx, ly, 0, 0, { breakForce: 1600 });
}

export const SCENES = {
  yard: {
    name: 'Free Play Yard',
    tagline: 'An open yard. Build anything, break everything.',
    build(world) {
      ground(world, FIELD_W / 2, 2800);
      sideWalls(world);
      // Starter stack: a little tower of crates and a plank roof.
      box(world, 300, 734, 52, 52, 'wood', '#d9a441');
      box(world, 352, 734, 52, 52, 'wood', '#d9a441');
      box(world, 326, 682, 52, 52, 'wood', '#d9a441');
      box(world, 326, 630, 160, 10, 'wood', '#c99a5b');
      ball(world, 700, 700, 22);
      ball(world, 760, 700, 22, '#3fa7ff');
      // A ramp on the right for launching vehicles. Its left end is buried
      // below the ground line so wheels roll onto it instead of hitting a wall.
      const ramp = makeBody('box', 1080, 730, { w: 240, h: 18, angle: -0.3, static: true, material: 'steel', color: '#8d99a8' });
      addBody(world, ramp);
    },
  },

  tower: {
    name: 'Tower High',
    tagline: 'Stack a tower that reaches the golden flag line.',
    challenge: {
      goal: 'Build a tower whose top reaches the flag line (y = 200)',
      progress(world) {
        let top = GROUND_Y;
        for (const b of world.bodies) {
          if (b.static || b.material === 'bomb' || b.lift > 0) continue; // balloons don't count
          const half = b.shape === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
          top = Math.min(top, b.y - half * 0.7);
        }
        return Math.max(0, Math.min(1, (GROUND_Y - top) / (GROUND_Y - 200)));
      },
      win(world) { return this.progress(world) >= 1; },
    },
    build(world) {
      ground(world, FIELD_W / 2, 2800);
      sideWalls(world);
      box(world, 640, 734, 52, 52, 'wood', '#d9a441');
      box(world, 640, 682, 52, 52, 'wood', '#d9a441');
      box(world, 540, 734, 52, 52, 'wood', '#d9a441');
      box(world, 740, 734, 52, 52, 'wood', '#d9a441');
      ball(world, 200, 700, 22, '#3fa7ff');
    },
  },

  bridge: {
    name: 'Bridge the Gap',
    tagline: 'Span the canyon so the ball can roll to the far side.',
    challenge: {
      goal: 'Get the blue ball onto the far platform (past x = 800)',
      progress(world) {
        const b = world.bodies.find((x) => x.label === 'bridgeBall');
        if (!b) return 0;
        return Math.max(0, Math.min(1, (b.x - 520) / (800 - 520)));
      },
      win(world) {
        const b = world.bodies.find((x) => x.label === 'bridgeBall');
        return !!b && b.x > 800 && b.y < GROUND_Y - 10;
      },
    },
    build(world) {
      platform(world, 260, 520);
      platform(world, 1020, 520);
      sideWalls(world);
      // Pit floor far below, so dropped parts are visibly lost, not stuck.
      addBody(world, makeBody('box', 640, 1150, { w: 300, h: 40, static: true, material: 'ground' }));
      const b = ball(world, 300, 700, 22, '#3fa7ff');
      b.label = 'bridgeBall';
      box(world, 200, 734, 52, 52, 'wood', '#d9a441');
      box(world, 252, 734, 52, 52, 'wood', '#d9a441');
    },
  },

  rover: {
    name: 'Rover Run',
    tagline: 'Build a wheeled vehicle and drive it past the finish flag.',
    challenge: {
      goal: 'Drive any wheel past the finish line (x = 1150)',
      progress(world) {
        let best = 0;
        for (const b of world.bodies) {
          if (b.material === 'rubber' && b.shape === 'circle' && b.r >= 20) {
            best = Math.max(best, b.x);
          }
        }
        return Math.max(0, Math.min(1, (best - 200) / (1150 - 200)));
      },
      win(world) {
        return world.bodies.some((b) => b.material === 'rubber' && b.shape === 'circle' && b.r >= 20 && b.x > 1150);
      },
    },
    build(world) {
      ground(world, FIELD_W / 2, 2800);
      sideWalls(world);
      // A hill to climb, then flat ground to the finish. The jump ramp sits
      // past the finish line, so it never blocks the win.
      const hill = makeBody('box', 880, 722, { w: 260, h: 18, angle: -0.22, static: true, material: 'steel', color: '#8d99a8' });
      addBody(world, hill);
      const ramp = makeBody('box', 1250, 735, { w: 120, h: 16, angle: -0.25, static: true, material: 'steel', color: '#8d99a8' });
      addBody(world, ramp);
      // Starter chassis + two wheels, pinned on: drive it right away with SPACE.
      const chassis = box(world, 250, 700, 150, 18, 'steel', '#8d99a8');
      chassis.label = 'chassis';
      const w1 = wheel(world, 200, 724);
      const w2 = wheel(world, 300, 724);
      w1.label = 'wheel'; w2.label = 'wheel';
      pinWheel(world, chassis, w1);
      pinWheel(world, chassis, w2);
      box(world, 420, 734, 52, 52, 'wood', '#d9a441');
    },
  },

  castle: {
    name: 'Castle Crash',
    tagline: 'Knock the castle down. Bombs and balls provided.',
    challenge: {
      goal: 'Topple 80% of the castle blocks',
      progress(world) {
        const blocks = world.bodies.filter((b) => b.label === 'castle');
        if (!blocks.length) return 0;
        let toppled = 0;
        for (const b of blocks) {
          if (Math.abs(b.angle) > 0.5 || b.y > GROUND_Y - 60) toppled++;
        }
        return toppled / blocks.length;
      },
      win(world) { return this.progress(world) >= 0.8; },
    },
    build(world) {
      ground(world, FIELD_W / 2, 2800);
      sideWalls(world);
      // Castle: two towers with a plank bridge, on the right.
      const mk = (x, y) => {
        const b = box(world, x, y, 54, 54, 'wood', '#c9853e');
        b.label = 'castle';
        return b;
      };
      mk(950, 733); mk(1010, 733); mk(980, 679); mk(950, 625); mk(1010, 625); mk(980, 571);
      mk(1120, 733); mk(1180, 733); mk(1150, 679); mk(1120, 625); mk(1180, 625); mk(1150, 571);
      const bridge = box(world, 1065, 640, 220, 12, 'wood', '#c99a5b');
      bridge.label = 'castle';
      const flag = box(world, 1065, 560, 14, 60, 'steel', '#e4572e');
      flag.label = 'castle';
      // Ammo on the left.
      ball(world, 200, 700, 22);
      ball(world, 260, 700, 22, '#3fa7ff');
      const bomb = makeBody('circle', 320, 720, { r: 20, material: 'bomb', color: '#22242a', bomb: true });
      addBody(world, bomb);
    },
  },

  chaos: {
    name: 'Showcase Chaos',
    tagline: 'A rover mid-jump and a tower mid-collapse.',
    build(world) {
      ground(world, FIELD_W / 2, 2800);
      sideWalls(world);
      // A rover built from beams + wheels, already rolling toward a ramp.
      const chassis = box(world, 380, 690, 170, 18, 'steel', '#8d99a8');
      const w1 = wheel(world, 330, 716);
      const w2 = wheel(world, 430, 716);
      w1.motor = 7; w2.motor = 7;
      w1.label = 'wheel'; w2.label = 'wheel';
      pinWheel(world, chassis, w1);
      pinWheel(world, chassis, w2);
      const mast = box(world, 380, 640, 16, 90, 'wood', '#b07a3f');
      weldAt(world, chassis, mast, 380, 660);
      const ramp = makeBody('box', 800, 745, { w: 300, h: 18, angle: -0.28, static: true, material: 'steel', color: '#8d99a8' });
      addBody(world, ramp);
      // A tall tower, already leaning, about to come down.
      const tx = 1020;
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 2; col++) {
          const b = box(world, tx + col * 56 - 28, 734 - row * 56, 54, 54, 'wood', row % 2 ? '#c9853e' : '#d9a441');
          b.angle = row === 4 ? 0.12 : 0.02 * row;
        }
      }
      ball(world, 180, 690, 22);
      ball(world, 240, 660, 22, '#3fa7ff');
      const bal = makeBody('circle', 620, 300, { r: 24, density: 0.15, material: 'balloon', color: '#e84a7a', lift: 1150 });
      addBody(world, bal);
    },
  },
};
