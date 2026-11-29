// parts.js — the build catalogue: every part the player can place, with its shape,
// material, joint strength and look. The toolbar is built from this list.

export const PARTS = {
  beamWood: {
    id: 'beamWood', name: 'Wood Beam', kind: 'beam', icon: '━',
    shape: 'box', w: 120, h: 16, density: 1.0, restitution: 0.1, friction: 0.7,
    material: 'wood', color: '#b07a3f', colorDark: '#8a5f2e',
    jointBreak: 900, desc: 'Light beam. Drag to set its length.',
  },
  beamSteel: {
    id: 'beamSteel', name: 'Steel Beam', kind: 'beam', icon: '━',
    shape: 'box', w: 120, h: 14, density: 2.2, restitution: 0.05, friction: 0.5,
    material: 'steel', color: '#8d99a8', colorDark: '#5d6774',
    jointBreak: 2600, desc: 'Heavy and strong. Holds big loads.',
  },
  plank: {
    id: 'plank', name: 'Plank', kind: 'beam', icon: '▬',
    shape: 'box', w: 160, h: 10, density: 0.7, restitution: 0.1, friction: 0.7,
    material: 'wood', color: '#c99a5b', colorDark: '#9c7434',
    jointBreak: 700, desc: 'Long and thin. Great for bridges.',
  },
  wheel: {
    id: 'wheel', name: 'Wheel', kind: 'wheel', icon: '◉',
    shape: 'circle', r: 26, density: 1.4, restitution: 0.2, friction: 0.95,
    material: 'rubber', color: '#2b2f36', colorDark: '#14171b',
    jointBreak: 1600, desc: 'Motor wheel. Hold SPACE or DRIVE to spin it.',
  },
  ball: {
    id: 'ball', name: 'Bouncy Ball', kind: 'ball', icon: '●',
    shape: 'circle', r: 22, density: 0.9, restitution: 0.75, friction: 0.4,
    material: 'rubber', color: '#e4572e', colorDark: '#a83a1c',
    jointBreak: 0, desc: 'Very bouncy. Drops in and wreaks havoc.',
  },
  crate: {
    id: 'crate', name: 'Crate', kind: 'box', icon: '▣',
    shape: 'box', w: 52, h: 52, density: 0.8, restitution: 0.1, friction: 0.7,
    material: 'wood', color: '#d9a441', colorDark: '#a87c2c',
    jointBreak: 0, desc: 'Light box. Stack it, throw it, build with it.',
  },
  balloon: {
    id: 'balloon', name: 'Balloon', kind: 'balloon', icon: '🎈',
    shape: 'circle', r: 24, density: 0.15, restitution: 0.3, friction: 0.3,
    material: 'balloon', color: '#e84a7a', colorDark: '#b02e58',
    jointBreak: 500, lift: 1150, desc: 'Floats up. Tie it to things to lift them.',
  },
  bomb: {
    id: 'bomb', name: 'Bomb', kind: 'bomb', icon: '💣',
    shape: 'circle', r: 20, density: 1.2, restitution: 0.1, friction: 0.6,
    material: 'bomb', color: '#22242a', colorDark: '#000000',
    jointBreak: 0, desc: 'Click it (or hit it hard) to explode.',
  },
};

export const TOOL_ORDER = [
  'select', 'beamWood', 'beamSteel', 'plank', 'wheel',
  'ball', 'crate', 'balloon', 'bomb', 'spring', 'rope', 'anchor', 'erase',
];

export const TOOLS = {
  select: { id: 'select', name: 'Grab / Move', icon: '✋', desc: 'Drag bodies around. Click to inspect.' },
  spring: { id: 'spring', name: 'Spring', icon: '〰', desc: 'Click two bodies to link them with a spring.' },
  rope: { id: 'rope', name: 'Rope', icon: '➰', desc: 'Click two bodies to tie them with a rope.' },
  anchor: { id: 'anchor', name: 'Anchor', icon: '⚓', desc: 'Click a body to pin it to the sky. Click again to free it.' },
  erase: { id: 'erase', name: 'Demolish', icon: '🗑', desc: 'Click a body to remove it.' },
};

/** Joint strength for a weld between two materials (impulse scale). */
const MATERIAL_JOINTS = { wood: 900, steel: 2600, rubber: 1600, balloon: 500, bomb: 900 };
export function weldStrength(aMaterial, bMaterial) {
  return Math.min(
    MATERIAL_JOINTS[aMaterial] ?? 900,
    MATERIAL_JOINTS[bMaterial] ?? 900,
  );
}
