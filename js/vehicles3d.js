// Low-poly vehicles built from simple shapes. Every vehicle faces +Z, sits on y = 0,
// and is scaled to fit a 2 m × 3.2 m parking bay. Order matches content.json "vehicles".
import * as THREE from './vendor/three.module.min.js';

const mats = {};
function mat(color, extra) {
  const k = color + (extra ? JSON.stringify(extra) : '');
  return mats[k] || (mats[k] = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.55, metalness: 0.05, flatShading: true }, extra)));
}
const GLASS = '#9fd8f5', TYRE = '#262626', HUB = '#b0b0b0', DARK = '#3a3a3a', CHROME = '#d9d9d9';
const glow = c => mat(c, { emissive: c, emissiveIntensity: 0.6 });

function add(g, geo, m, x, y, z) {
  const o = new THREE.Mesh(geo, typeof m === 'string' ? mat(m) : m);
  o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o;
}
const box = (g, w, h, d, c, x = 0, y = 0, z = 0) => add(g, new THREE.BoxGeometry(w, h, d), c, x, y, z);
function cyl(g, r1, r2, len, c, x, y, z, axis = 'y', seg = 14) {
  const o = add(g, new THREE.CylinderGeometry(r1, r2, len, seg), c, x, y, z);
  if (axis === 'x') o.rotation.z = Math.PI / 2;
  if (axis === 'z') o.rotation.x = Math.PI / 2;
  return o;
}
const ball = (g, r, c, x, y, z, seg = 12) => add(g, new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1)), c, x, y, z);

function wheel(g, x, z, r = 0.38, w = 0.3, hub = HUB) {
  const side = Math.sign(x) || 1;
  cyl(g, r, r, w, TYRE, x, r, z, 'x', 16);
  cyl(g, r * 0.55, r * 0.55, w + 0.02, hub, x + side * 0.01, r, z, 'x', 10);
}
const axle = (g, z, half, r, w, hub) => { wheel(g, -half, z, r, w, hub); wheel(g, half, z, r, w, hub); };

// windows on a cab: front windscreen and both sides (and optionally the back)
function windows(g, w, h, d, x, y, z, { front = true, sides = true, back = false, c = GLASS } = {}) {
  const gm = mat(c, { roughness: 0.15, metalness: 0.2 });
  if (front) box(g, w * 0.82, h * 0.62, 0.04, gm, x, y + h * 0.08, z + d / 2 + 0.01);
  if (back) box(g, w * 0.82, h * 0.55, 0.04, gm, x, y + h * 0.08, z - d / 2 - 0.01);
  if (sides) for (const s of [-1, 1]) box(g, 0.04, h * 0.55, d * 0.72, gm, x + s * (w / 2 + 0.01), y + h * 0.1, z);
}
function headlights(g, z, y, half, c = '#fff8d0') { for (const s of [-1, 1]) box(g, 0.28, 0.16, 0.05, glow(c), s * half, y, z); }
function beacon(g, x, y, z, c = '#2979ff') { const b = cyl(g, 0.1, 0.12, 0.16, glow(c), x, y, z); b.userData.flash = c; return b; }
function stripe(g, len, y, half, z, c, h = 0.12) { for (const s of [-1, 1]) box(g, 0.03, h, len, c, s * half, y, z); }
function checks(g, len, y, half, z, c1, c2, n = 8) {
  const step = len / n;
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) for (const row of [0, 1])
    box(g, 0.03, 0.14, step, (i + row) % 2 ? c1 : c2, s * half, y + row * 0.14, z - len / 2 + step * (i + 0.5));
}
// a generic car: lower body, cabin with windows, four wheels, headlights
function car(g, c, { len = 3, w = 1.7, cabLen = 1.6, cabH = 0.55, cabZ = -0.15, bodyH = 0.55, r = 0.36 } = {}) {
  box(g, w, bodyH, len, c, 0, r + bodyH / 2 - 0.05, 0);
  const cy = r + bodyH - 0.05 + cabH / 2;
  box(g, w * 0.88, cabH, cabLen, c, 0, cy, cabZ);
  windows(g, w * 0.88, cabH, cabLen, 0, cy, cabZ, { back: true });
  axle(g, len / 2 - 0.6, w / 2 - 0.08, r, 0.28); axle(g, -len / 2 + 0.6, w / 2 - 0.08, r, 0.28);
  headlights(g, len / 2 + 0.01, r + bodyH / 2, w / 2 - 0.3);
  return cy + cabH / 2;   // roof height
}
// a lorry cab at the front: returns nothing; chassis is up to the caller
function lorryCab(g, c, { w = 1.8, h = 1.3, d = 1.2, z = 1.0, y0 = 0.45 } = {}) {
  box(g, w, h, d, c, 0, y0 + h / 2, z);
  windows(g, w, h * 0.7, d, 0, y0 + h * 0.62, z);
  headlights(g, z + d / 2 + 0.01, y0 + 0.25, w / 2 - 0.25);
  box(g, w * 0.9, 0.12, 0.08, CHROME, 0, y0 + 0.08, z + d / 2 + 0.03);   // bumper
}
function chassis(g, len, z = 0, y = 0.55) { box(g, 1.2, 0.25, len, DARK, 0, y, z); }

/* ---------------- the vehicles ---------------- */
const BUILD = {
  digger(g) {   // Dig himself
    const Y = '#ffc400';
    for (const s of [-1, 1]) { box(g, 0.45, 0.5, 2.3, TYRE, s * 0.72, 0.25, 0); for (const z of [-0.9, 0, 0.9]) cyl(g, 0.18, 0.18, 0.47, '#777', s * 0.72, 0.25, z, 'x', 10); }
    box(g, 1.7, 0.6, 2.0, Y, 0, 0.85, -0.1);
    box(g, 1.0, 1.0, 1.0, Y, -0.3, 1.65, 0.25);
    box(g, 0.8, 0.6, 0.04, mat('#e8f6ff'), -0.3, 1.72, 0.76);
    for (const ex of [-0.48, -0.12]) { ball(g, 0.12, '#ffffff', ex, 1.74, 0.79, 10); ball(g, 0.06, '#222', ex + 0.02, 1.73, 0.88, 8); }
    box(g, 0.4, 0.06, 0.04, '#222', -0.3, 1.05, 0.91);   // smile
    const arm = new THREE.Group(); arm.position.set(0.55, 1.2, 0.6); g.add(arm);
    const boom = box(arm, 0.22, 0.22, 1.5, '#e0a800', 0, 0.45, 0.55); boom.rotation.x = -0.6;
    const stick = box(arm, 0.2, 0.2, 1.0, '#e0a800', 0, 0.55, 1.35); stick.rotation.x = 0.9;
    box(arm, 0.6, 0.4, 0.4, '#555', 0, 0.0, 1.65);
    g.userData.arm = arm;
  },
  tractor(g) {
    const G = '#2e9d3a';
    box(g, 0.9, 0.75, 1.5, G, 0, 0.95, 0.55);
    box(g, 1.3, 0.35, 1.2, G, 0, 0.85, -0.6);
    box(g, 1.2, 1.05, 1.1, mat(GLASS, { transparent: true, opacity: 0.45 }), 0, 1.55, -0.6);
    for (const x of [-0.58, 0.58]) for (const z of [-0.07, -1.13]) box(g, 0.06, 1.05, 0.06, '#222', x, 1.55, z);
    box(g, 1.35, 0.1, 1.25, G, 0, 2.12, -0.6);
    cyl(g, 0.06, 0.06, 0.7, DARK, 0.3, 1.6, 0.9);
    axle(g, -0.6, 0.78, 0.66, 0.42, '#ffc400'); axle(g, 0.95, 0.62, 0.38, 0.28, '#ffc400');
    headlights(g, 1.31, 1.0, 0.3);
  },
  dumper(g) {
    chassis(g, 3.0, -0.1);
    lorryCab(g, '#ffc400', { z: 1.0 });
    const bed = new THREE.Group(); bed.position.set(0, 0.75, -1.4); g.add(bed);
    box(bed, 1.8, 0.1, 2.0, '#ff8a00', 0, 0.05, 1.0);
    for (const s of [-1, 1]) box(bed, 0.08, 0.7, 2.0, '#ff8a00', s * 0.86, 0.4, 1.0);
    box(bed, 1.8, 0.7, 0.08, '#ff8a00', 0, 0.4, 0.04);
    box(bed, 1.6, 0.3, 1.6, '#8d6e63', 0, 0.5, 1.0);   // a load of earth
    g.userData.tip = bed;
    axle(g, 1.0, 0.82, 0.42, 0.32); axle(g, -0.7, 0.82, 0.42, 0.32); axle(g, -1.4, 0.82, 0.42, 0.32);
  },
  cementMixer(g) {
    chassis(g, 3.1);
    lorryCab(g, '#1e88e5', { z: 1.05 });
    const drum = new THREE.Group(); drum.position.set(0, 1.45, -0.55); drum.rotation.x = -0.25; g.add(drum);
    const d1 = cyl(drum, 0.75, 0.55, 1.2, '#eeeeee', 0, 0, 0.3, 'z', 12);
    const d2 = cyl(drum, 0.55, 0.3, 0.8, '#ff8a00', 0, 0, -0.7, 'z', 12);
    cyl(drum, 0.75, 0.75, 0.25, '#ff8a00', 0, 0, 0.95, 'z', 12);
    g.userData.spin = { obj: drum, axis: 'z', speed: 1.2 };
    axle(g, 1.05, 0.82, 0.42, 0.32); axle(g, -0.7, 0.82, 0.42, 0.32); axle(g, -1.35, 0.82, 0.42, 0.32);
  },
  bulldozer(g) {
    const Y = '#fbc02d';
    for (const s of [-1, 1]) { box(g, 0.45, 0.55, 2.2, TYRE, s * 0.72, 0.28, -0.2); for (const z of [-1.0, -0.2, 0.6]) cyl(g, 0.2, 0.2, 0.47, '#777', s * 0.72, 0.28, z, 'x', 10); }
    box(g, 1.5, 0.7, 2.0, Y, 0, 0.9, -0.2);
    box(g, 1.1, 0.9, 0.9, Y, 0, 1.7, -0.6);
    windows(g, 1.1, 0.9, 0.9, 0, 1.7, -0.6, { back: true });
    cyl(g, 0.07, 0.07, 0.6, DARK, 0.45, 1.5, 0.4);
    const blade = box(g, 2.0, 0.8, 0.15, '#9e9e9e', 0, 0.45, 1.3); blade.rotation.x = -0.15;
    for (const s of [-1, 1]) box(g, 0.12, 0.12, 0.6, Y, s * 0.6, 0.55, 1.0);
  },
  crane(g) {
    chassis(g, 3.2);
    lorryCab(g, '#ffa000', { z: 1.05 });
    box(g, 1.7, 0.45, 2.0, '#ffa000', 0, 0.9, -0.5);
    const boom = new THREE.Group(); boom.position.set(0, 1.25, -1.2); boom.rotation.x = -0.75; g.add(boom);
    box(boom, 0.35, 0.35, 2.8, '#ffc400', 0, 0, 1.3);
    box(boom, 0.25, 0.25, 1.4, '#e0a800', 0, 0.05, 2.9);
    const hook = new THREE.Group(); g.add(hook);
    cyl(hook, 0.015, 0.015, 1.2, DARK, 0, 0, 0); box(hook, 0.2, 0.25, 0.2, '#d32f2f', 0, -0.65, 0);
    boom.updateMatrixWorld(true);
    const tip = new THREE.Vector3(0, 0.05, 3.6).applyMatrix4(boom.matrix);
    hook.position.set(tip.x, tip.y - 0.6, tip.z);
    axle(g, 1.05, 0.82, 0.42, 0.32); axle(g, -0.6, 0.82, 0.42, 0.32); axle(g, -1.3, 0.82, 0.42, 0.32);
  },
  iceCreamVan(g) {
    const P = '#f8bbd0';
    box(g, 1.7, 0.85, 1.0, '#ffffff', 0, 0.83, 1.05);
    windows(g, 1.7, 0.6, 1.0, 0, 1.15, 1.05);
    box(g, 1.8, 1.6, 2.1, '#ffffff', 0, 1.2, -0.5);
    stripe(g, 2.1, 0.6, 0.915, -0.5, P, 0.3);
    box(g, 0.04, 0.6, 1.0, mat('#4e342e'), 0.915, 1.45, -0.5);   // serving hatch
    cyl(g, 0.22, 0.02, 0.6, '#d7a86e', 0, 2.3, -0.5, 'y', 10).rotation.x = Math.PI;
    ball(g, 0.25, P, 0, 2.62, -0.5); ball(g, 0.06, '#d32f2f', 0, 2.88, -0.5, 8);
    axle(g, 1.0, 0.78, 0.4, 0.3); axle(g, -1.0, 0.78, 0.4, 0.3);
    headlights(g, 1.56, 0.65, 0.55);
  },
  roadRoller(g) {
    const Y = '#fdd835';
    cyl(g, 0.6, 0.6, 1.7, '#757575', 0, 0.6, 0.95, 'x', 18);
    box(g, 1.9, 0.2, 0.9, Y, 0, 1.25, 0.95);
    box(g, 1.4, 0.8, 1.4, Y, 0, 1.0, -0.5);
    axle(g, -0.8, 0.75, 0.5, 0.35);
    for (const x of [-0.6, 0.6]) for (const z of [-1.1, 0.0]) box(g, 0.06, 1.0, 0.06, DARK, x, 1.9, z);
    box(g, 1.4, 0.08, 1.3, '#2e7d32', 0, 2.42, -0.55);
    box(g, 0.6, 0.5, 0.5, '#2e7d32', 0, 1.65, -0.6);
  },
  steamTrain(g) {
    const G = '#1b5e20';
    for (const s of [-1, 1]) box(g, 0.08, 0.06, 3.6, '#8d8d8d', s * 0.55, 0.03, 0);
    for (let z = -1.6; z <= 1.6; z += 0.4) box(g, 1.5, 0.05, 0.18, '#6d4c41', 0, 0.01, z);
    box(g, 1.2, 0.25, 3.0, '#212121', 0, 0.55, 0);
    cyl(g, 0.55, 0.55, 2.0, G, 0, 1.2, 0.45, 'z', 16);
    cyl(g, 0.5, 0.5, 0.06, '#212121', 0, 1.2, 1.46, 'z', 16);
    cyl(g, 0.14, 0.2, 0.6, '#212121', 0, 1.95, 1.05, 'y', 10);
    ball(g, 0.25, '#ffc400', 0, 1.8, 0.2, 10);
    box(g, 1.4, 1.4, 1.0, G, 0, 1.35, -1.05);
    box(g, 1.55, 0.1, 1.2, '#212121', 0, 2.1, -1.05);
    for (const s of [-1, 1]) box(g, 0.04, 0.45, 0.5, mat(GLASS), s * 0.71, 1.65, -1.05);
    box(g, 1.4, 0.3, 0.12, '#c62828', 0, 0.55, 1.55);
    for (const z of [-0.8, 0.0, 0.8]) for (const s of [-1, 1]) wheel(g, s * 0.62, z, 0.36, 0.12, '#c62828');
    box(g, 0.25, 0.25, 0.05, glow('#fff8d0'), 0, 1.2, 1.5);
    g.userData.steam = true;
  },
  helicopter(g) {
    const R = '#e53935';
    const body = ball(g, 0.85, R, 0, 1.3, 0.3, 14); body.scale.set(1, 0.9, 1.3);
    const front = ball(g, 0.6, mat(GLASS, { roughness: 0.15 }), 0, 1.4, 0.95, 12); front.scale.set(1.1, 0.95, 0.8);
    box(g, 0.3, 0.3, 2.0, R, 0, 1.5, -1.4);
    box(g, 0.08, 0.6, 0.4, R, 0, 1.75, -2.35);
    const tr = new THREE.Group(); tr.position.set(0.12, 1.75, -2.35); g.add(tr);
    box(tr, 0.03, 0.7, 0.08, DARK, 0, 0, 0);
    for (const s of [-1, 1]) { box(g, 0.08, 0.08, 2.0, DARK, s * 0.6, 0.05, 0.2); box(g, 0.06, 0.55, 0.06, DARK, s * 0.5, 0.35, 0.6); box(g, 0.06, 0.55, 0.06, DARK, s * 0.5, 0.35, -0.3); }
    cyl(g, 0.08, 0.08, 0.4, DARK, 0, 2.3, 0.2);
    const rotor = new THREE.Group(); rotor.position.set(0, 2.5, 0.2); g.add(rotor);
    box(rotor, 4.2, 0.04, 0.22, '#424242'); box(rotor, 0.22, 0.04, 4.2, '#424242');
    g.userData.spin = { obj: rotor, axis: 'y', speed: 3 };
    g.userData.spin2 = { obj: tr, axis: 'x', speed: 8 };
    g.userData.noScale = true;   // rotor blades overhang; scale by body instead
  },
  rocket(g) {
    box(g, 1.6, 0.15, 1.6, '#757575', 0, 0.08, 0);
    cyl(g, 0.5, 0.5, 2.4, '#fafafa', 0, 1.55, 0, 'y', 16);
    cyl(g, 0.02, 0.5, 0.9, '#e53935', 0, 3.2, 0, 'y', 16);
    for (let i = 0; i < 4; i++) { const f = box(g, 0.06, 0.8, 0.6, '#e53935', 0, 0.65, 0); f.rotation.y = i * Math.PI / 2; f.position.set(Math.sin(i * Math.PI / 2) * 0.55, 0.65, Math.cos(i * Math.PI / 2) * 0.55); f.rotation.y = i * Math.PI / 2 + Math.PI / 2; }
    for (const y of [2.0, 2.45]) { const w = cyl(g, 0.15, 0.15, 0.05, mat(GLASS), 0, y, 0.5, 'z', 12); }
    cyl(g, 0.35, 0.45, 0.25, DARK, 0, 0.3, 0, 'y', 12);
    g.userData.flame = true;
  },
  camperVan(g) {
    const T = '#26a69a', C = '#fff3e0';
    box(g, 1.7, 0.8, 3.0, T, 0, 0.75, 0);
    box(g, 1.7, 0.95, 2.7, C, 0, 1.62, -0.15);
    const gm = mat(GLASS, { roughness: 0.15 });
    box(g, 1.4, 0.5, 0.04, gm, 0, 1.7, 1.21);
    for (const s of [-1, 1]) for (const z of [0.6, -0.2, -1.0]) box(g, 0.04, 0.45, 0.6, gm, s * 0.86, 1.7, z);
    box(g, 0.9, 0.04, 0.2, '#fafafa', 0, 0.95, 1.51);
    for (const s of [-1, 1]) { const d = box(g, 0.25, 0.04, 0.25, '#fafafa', s * 0.25, 0.97, 1.51); d.rotation.z = s * 0.6; }
    box(g, 1.75, 0.08, 1.4, '#ffa726', 0, 2.14, 0.1);
    axle(g, 0.95, 0.78, 0.4, 0.3); axle(g, -0.95, 0.78, 0.4, 0.3);
    headlights(g, 1.51, 0.75, 0.6);
  },
};

export const BUILTINS = Object.keys(BUILD);

// Build one of the hand-made vehicles by name, scaled to fit maxW × maxL.
export function makeBuiltin(key, maxW = 2.0, maxL = 3.3) {
  const g = new THREE.Group();
  const inner = new THREE.Group(); g.add(inner);
  BUILD[key](inner);
  const bb = new THREE.Box3().setFromObject(inner), size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
  const fitW = inner.userData.noScale ? Math.max(1, size.x / 2.6) : size.x / maxW;
  const fitL = inner.userData.noScale ? Math.max(1, size.z / 3.6) : size.z / maxL;
  const s = 1 / Math.max(1, fitW, fitL);
  inner.scale.setScalar(s);
  inner.position.set(-c.x * s, 0, -c.z * s);
  g.userData = { kind: key, parts: inner.userData, flashers: [] };
  inner.traverse(o => { if (o.userData && o.userData.flash) g.userData.flashers.push(o); });
  return g;
}

// Idle animation: spinning rotors and drums, flashing lights.
export function tickVehicle(v, t) {
  const p = v.userData.parts; if (!p) return;
  for (const k of ['spin', 'spin2']) if (p[k]) p[k].obj.rotation[p[k].axis] = t * p[k].speed * Math.PI;
  v.userData.flashers.forEach((b, i) => { b.material = (Math.floor(t * 3) + i) % 2 ? glow(b.userData.flash) : mat('#555'); });
  if (p.arm) p.arm.rotation.x = Math.sin(t * 1.3) * 0.12;
  if (p.lift) p.lift.position.y = (Math.sin(t * 1.1) + 1) * 0.4;
  if (p.tip) p.tip.rotation.x = Math.max(0, Math.sin(t * 0.7)) * -0.35;
}
