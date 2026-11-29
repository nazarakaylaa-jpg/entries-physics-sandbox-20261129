// render.js — all canvas drawing: sky, hills and ground, bodies with material
// textures, joints, ghost previews, flags and the challenge markers.

import { FIELD_W, FIELD_H, GROUND_Y } from './scenes.js';
import { drawParticles } from './effects.js';

// The bottom toolbar overlays the canvas, so the world is drawn shifted up by
// this many pixels: the ground line sits just above the toolbar buttons and the
// sky that scrolls off the top is empty anyway.
export const VIEW_OFFSET_Y = 110;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawBackground(ctx, time) {
  // The ground line as drawn on screen (the world is shifted up by the offset).
  const gy = GROUND_Y - VIEW_OFFSET_Y;
  // Sky.
  const sky = ctx.createLinearGradient(0, 0, 0, FIELD_H);
  sky.addColorStop(0, '#7ec8f7');
  sky.addColorStop(0.55, '#bfe6fb');
  sky.addColorStop(0.75, '#e8f6e3');
  sky.addColorStop(1, '#d8ecc8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, FIELD_W, FIELD_H);
  // Sun.
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath();
  ctx.arc(1120, 210, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 217, 77, 0.25)';
  ctx.beginPath();
  ctx.arc(1120, 210, 70, 0, Math.PI * 2);
  ctx.fill();
  // Drifting clouds.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 4; i++) {
    const cx = ((i * 340 + time * 12) % (FIELD_W + 240)) - 120;
    const cy = 180 + i * 42;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 62, 20, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 34, cy + 6, 44, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 38, cy + 7, 40, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant hills.
  ctx.fillStyle = '#a8d18d';
  ctx.beginPath();
  ctx.moveTo(0, gy);
  ctx.quadraticCurveTo(220, gy - 150, 480, gy);
  ctx.quadraticCurveTo(700, gy - 110, 900, gy);
  ctx.quadraticCurveTo(1120, gy - 170, FIELD_W, gy);
  ctx.lineTo(FIELD_W, gy);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#93c47d';
  ctx.beginPath();
  ctx.moveTo(0, gy);
  ctx.quadraticCurveTo(320, gy - 80, 640, gy);
  ctx.quadraticCurveTo(960, gy - 95, FIELD_W, gy);
  ctx.lineTo(FIELD_W, gy);
  ctx.closePath();
  ctx.fill();
  // Ground: dirt with a grass cap and speckles.
  const dirt = ctx.createLinearGradient(0, gy, 0, FIELD_H);
  dirt.addColorStop(0, '#8a6b45');
  dirt.addColorStop(0.25, '#77592f');
  dirt.addColorStop(1, '#5d4526');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, gy, FIELD_W, FIELD_H - gy);
  ctx.fillStyle = '#69b455';
  ctx.fillRect(0, gy, FIELD_W, 12);
  ctx.fillStyle = '#57a047';
  ctx.fillRect(0, gy + 12, FIELD_W, 4);
  // Deterministic speckles.
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let i = 0; i < 90; i++) {
    const sx = (i * 137.5) % FIELD_W;
    const sy = gy + 22 + ((i * 61.3) % 16);
    ctx.fillRect(sx, sy, 3, 2);
  }
}

function shade(color, f) {
  // Darken a #rrggbb colour by factor f (0..1).
  const n = parseInt(color.slice(1), 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * f)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * f)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

function drawWoodGrain(ctx, w, h) {
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 1;
  for (const off of [-h / 4, 0, h / 4]) {
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 6, off);
    ctx.lineTo(w / 2 - 6, off + (off === 0 ? 0 : 1.5));
    ctx.stroke();
  }
}

export function drawBody(ctx, b, time) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  // Soft contact shadow is drawn by the caller; here the body itself.
  if (b.shape === 'circle') {
    const r = b.r;
    if (b.material === 'rubber' && b.label === 'wheel') {
      // Wheel: tyre, hub, spokes that show rotation.
      const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
      grad.addColorStop(0, '#3a3f47');
      grad.addColorStop(1, '#14171b');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0a0c0e';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = '#c8ccd2';
      ctx.lineWidth = 3;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * (r - 6), Math.sin(a) * (r - 6));
        ctx.stroke();
      }
      ctx.fillStyle = '#8d99a8';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2b2f36';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
    } else if (b.material === 'balloon') {
      const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
      grad.addColorStop(0, '#ff8fb0');
      grad.addColorStop(1, '#c22e5e');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.92, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.35, -r * 0.45, r * 0.22, r * 0.32, -0.4, 0, Math.PI * 2);
      ctx.fill();
      // Knot + string.
      ctx.fillStyle = '#8a2440';
      ctx.beginPath();
      ctx.moveTo(-5, r * 0.95);
      ctx.lineTo(5, r * 0.95);
      ctx.lineTo(0, r * 1.15);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,60,60,0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, r * 1.15);
      ctx.quadraticCurveTo(6, r * 1.6, -2, r * 2.1);
      ctx.stroke();
    } else if (b.material === 'bomb') {
      const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.15, 0, 0, r);
      grad.addColorStop(0, '#4a4d55');
      grad.addColorStop(1, '#0c0d10');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      // Fuse with a spark.
      ctx.strokeStyle = '#8a6b45';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.9);
      ctx.quadraticCurveTo(8, -r * 1.3, 2, -r * 1.5);
      ctx.stroke();
      const flick = 3 + Math.sin(time * 18) * 1.5;
      ctx.fillStyle = '#ffdd55';
      ctx.beginPath();
      ctx.arc(2, -r * 1.5, flick, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff7722';
      ctx.beginPath();
      ctx.arc(2, -r * 1.5, flick * 0.55, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Ball: glossy sphere.
      const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.25, b.color);
      grad.addColorStop(1, shade(b.color, 0.55));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // A stripe so spin is visible.
      ctx.save();
      ctx.rotate(b.angle * 0.5);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, -0.5, 0.9);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    return;
  }
  // Box.
  const w = b.w;
  const h = b.h;
  if (b.material === 'steel') {
    const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    grad.addColorStop(0, '#aeb8c4');
    grad.addColorStop(0.5, '#8d99a8');
    grad.addColorStop(1, '#6b7684');
    ctx.fillStyle = grad;
    roundRect(ctx, -w / 2, -h / 2, w, h, 3);
    ctx.fill();
    ctx.strokeStyle = '#4d5765';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Rivets along the length.
    ctx.fillStyle = '#5d6774';
    const n = Math.max(2, Math.floor(w / 34));
    for (let i = 0; i < n; i++) {
      const rx = -w / 2 + 14 + (i * (w - 28)) / Math.max(1, n - 1);
      ctx.beginPath();
      ctx.arc(rx, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (b.material === 'ground' || b.material === 'platform') {
    ctx.fillStyle = '#6b5636';
    ctx.fillRect(-w / 2, -h / 2, w, h);
  } else {
    const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    grad.addColorStop(0, b.color);
    grad.addColorStop(1, shade(b.color, 0.72));
    ctx.fillStyle = grad;
    roundRect(ctx, -w / 2, -h / 2, w, h, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (h > 20) drawWoodGrain(ctx, w, h);
    // Bolts at the ends (also mark the weld points).
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (const bx of [-w / 2 + 8, w / 2 - 8]) {
      ctx.beginPath();
      ctx.arc(bx, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawJoint(ctx, j) {
  const a = j.a;
  const b = j.b;
  const pa = worldPointOf(a, j.ax, j.ay);
  const pb = b ? worldPointOf(b, j.bx, j.by) : { x: j.bx, y: j.by };
  if (j.type === 'spring') {
    ctx.strokeStyle = '#e8b13c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    const coils = 8;
    for (let i = 0; i <= coils * 2; i++) {
      const t = i / (coils * 2);
      const x = pa.x + (pb.x - pa.x) * t;
      const y = pa.y + (pb.y - pa.y) * t + (i % 2 === 0 ? 0 : 6);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else if (j.type === 'rope') {
    ctx.strokeStyle = '#7a5a2e';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    const sag = Math.max(0, j.rest - Math.hypot(pb.x - pa.x, pb.y - pa.y)) * 0.4;
    ctx.quadraticCurveTo((pa.x + pb.x) / 2, (pa.y + pb.y) / 2 + sag + 8, pb.x, pb.y);
    ctx.stroke();
  } else {
    // Rod / weld / pin: a bolt at each anchor.
    for (const p of [pa, pb]) {
      ctx.fillStyle = '#3c3f45';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c8ccd2';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function worldPointOf(body, lx, ly) {
  if (!body) return { x: lx, y: ly };
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}

export function drawFlag(ctx, x, y, color, label) {
  ctx.strokeStyle = '#5a4632';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 64);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - 64);
  ctx.lineTo(x + 44, y - 52);
  ctx.lineTo(x, y - 40);
  ctx.closePath();
  ctx.fill();
  if (label) {
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = '#333';
    ctx.textAlign = 'left';
    ctx.fillText(label, x - 8, y + 18);
  }
}

export function drawGhostBeam(ctx, x1, y1, x2, y2, valid) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const ang = Math.atan2(y2 - y1, x2 - x1);
  ctx.save();
  ctx.translate((x1 + x2) / 2, (y1 + y2) / 2);
  ctx.rotate(ang);
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = valid ? '#b07a3f' : '#d23c3c';
  roundRect(ctx, -len / 2, -8, len, 16, 3);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = valid ? '#7a5222' : '#8f1f1f';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  roundRect(ctx, -len / 2, -8, len, 16, 3);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  // Length label.
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillStyle = valid ? '#5a4632' : '#8f1f1f';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.round(len)} px`, (x1 + x2) / 2, (y1 + y2) / 2 - 16);
}

export function drawGhostPart(ctx, part, x, y, angle, valid) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = 0.6;
  if (part.shape === 'circle') {
    ctx.fillStyle = valid ? part.color : '#d23c3c';
    ctx.beginPath();
    ctx.arc(0, 0, part.r, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = valid ? part.color : '#d23c3c';
    roundRect(ctx, -part.w / 2, -part.h / 2, part.w, part.h, 3);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = valid ? '#333' : '#8f1f1f';
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.5;
  if (part.shape === 'circle') {
    ctx.beginPath();
    ctx.arc(0, 0, part.r, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    roundRect(ctx, -part.w / 2, -part.h / 2, part.w, part.h, 3);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

export function renderWorld(ctx, world, particles, view, time) {
  ctx.save();
  if (particles.shake > 0.5) {
    ctx.translate((Math.random() - 0.5) * particles.shake, (Math.random() - 0.5) * particles.shake);
  }
  drawBackground(ctx, time);
  ctx.translate(0, -VIEW_OFFSET_Y);
  // Contact shadows under dynamic bodies.
  for (const b of world.bodies) {
    if (b.static || b.material === 'ground') continue;
    const groundGap = GROUND_Y - b.y;
    if (groundGap > 0 && groundGap < 260) {
      const a = 0.16 * (1 - groundGap / 260);
      ctx.fillStyle = `rgba(0,0,0,${a.toFixed(3)})`;
      const w = b.shape === 'circle' ? b.r * 1.6 : b.w * 0.7;
      ctx.beginPath();
      ctx.ellipse(b.x, GROUND_Y + 4, w, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const b of world.bodies) drawBody(ctx, b, time);
  for (const j of world.joints) drawJoint(ctx, j);
  drawParticles(ctx, particles);
  if (view) view(ctx);
  ctx.restore();
}
