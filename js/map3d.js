// The level map: a winding low-poly race track that scrolls upwards (three.js). Loaded on demand by app.js.
import * as THREE from './vendor/three.module.min.js';
import { makeBuiltin, tickVehicle } from './vehicles3d.js';
import { makeRenderer, lights, beep, ease, easeIO } from './garage3d.js';

const SP = 4.4;          // distance between levels along the track
const ROAD = 3.8;        // track width
const PAD = 3;           // extra track points before the first level and after the last
const ICON = { meet: '🔤', find: '🔍', talk: '👂', drive: '🚜', build: '🧱', tricky: '⭐', sentence: '📖', review: '🔁', case: '🔠', hear: '🔊', boss: '🏆' };

// a canvas texture drawn by fn(g, w, h)
function canvasTex(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  fn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// A flat strip that follows the curve, offset sideways from its centre: from a to b (in units across the road).
function strip(curve, n, a, b, y, totalLen) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = curve.getPoint(t), d = curve.getTangent(t);
    const nx = -d.z, nz = d.x, l = Math.hypot(nx, nz) || 1;
    for (const o of [a, b]) pos.push(p.x + nx / l * o, y, p.z + nz / l * o);
    uv.push(0, t * totalLen, 1, t * totalLen);
    if (i < n) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// levels: [{ kind, state: 'done' | 'current' | 'locked', stars, sign? }]
// current: index Dig is parked at; from: index Dig drives from (after finishing a level), or -1
export async function mountMap(container, { levels, current = 0, from = -1, audio = null, onPick = () => {} } = {}) {
  const N = levels.length;
  const renderer = makeRenderer(container);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fd8f5');
  scene.fog = new THREE.Fog('#9fd8f5', 30, 58);
  const sun = lights(scene, 16);

  // ---- the track: one point per level, swinging left and right
  const pts = [];
  for (let i = -PAD; i < N + PAD; i++) pts.push(new THREE.Vector3(Math.sin(i * 0.62) * 2.9 + Math.sin(i * 0.23) * 0.9, 0, -i * SP));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
  const tOf = i => (i + PAD) / (pts.length - 1);       // curve parameter at level i (fractions allowed)
  const at = i => curve.getPoint(Math.max(0, Math.min(1, tOf(i))));
  const len = curve.getLength(), seg = (pts.length - 1) * 12;
  const zTop = pts[pts.length - 1].z - 10, zBot = pts[0].z + 12, D = zBot - zTop;

  const grass = new THREE.Mesh(new THREE.PlaneGeometry(70, D), new THREE.MeshStandardMaterial({ color: '#7cc35a', roughness: 1 }));
  grass.rotation.x = -Math.PI / 2; grass.position.z = (zTop + zBot) / 2; grass.receiveShadow = true; scene.add(grass);

  const road = new THREE.Mesh(strip(curve, seg, -ROAD / 2, ROAD / 2, 0.02, len), new THREE.MeshStandardMaterial({ color: '#5b6066', roughness: 0.95, side: THREE.DoubleSide }));
  road.receiveShadow = true; scene.add(road);
  const kerbTex = canvasTex(8, 64, (g, w, h) => { g.fillStyle = '#e53935'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h / 2); });
  kerbTex.wrapT = THREE.RepeatWrapping; kerbTex.repeat.set(1, 0.9);
  const kerbM = new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.8, side: THREE.DoubleSide });
  for (const s of [-1, 1]) { const k = new THREE.Mesh(strip(curve, seg, s * ROAD / 2, s * (ROAD / 2 + 0.45), 0.05, len), kerbM); k.receiveShadow = true; scene.add(k); }
  const dashTex = canvasTex(4, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h * 0.55); });
  dashTex.wrapT = THREE.RepeatWrapping; dashTex.repeat.set(1, 0.4);
  scene.add(new THREE.Mesh(strip(curve, seg, -0.08, 0.08, 0.04, len), new THREE.MeshBasicMaterial({ map: dashTex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide })));

  // chequered start and finish lines across the track
  const cheq = canvasTex(256, 64, (g, w, h) => { for (let x = 0; x < 8; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#222' : '#fff'; g.fillRect(x * 32, y * 32, 32, 32); } });
  const line = (i, label) => {
    const p = at(i), d = curve.getTangent(Math.max(0, Math.min(1, tOf(i))));
    const post = new THREE.MeshStandardMaterial({ color: '#eeeeee', roughness: 0.6 });
    const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(d.x, d.z); scene.add(g);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(ROAD + 0.9, 0.9), new THREE.MeshStandardMaterial({ map: cheq }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.06; g.add(m);
    for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.2, 0.25), post); c.position.set(s * (ROAD / 2 + 0.8), 1.6, 0); c.castShadow = true; g.add(c); }
    const banner = new THREE.Mesh(new THREE.BoxGeometry(ROAD + 1.9, 0.8, 0.15), [post, post, post, post,
      new THREE.MeshStandardMaterial({ map: textLabel(label, '#ffc400', '#222') }), new THREE.MeshStandardMaterial({ map: textLabel(label, '#ffc400', '#222') })]);
    banner.position.y = 3.2; banner.castShadow = true; g.add(banner);
  };
  line(-1.2, 'START'); line(N - 1 + 1.3, 'FINISH');

  // ---- scenery: trees, bushes and tyre stacks (instanced, so they draw in a few calls)
  const rng = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);
  const trackX = z => { // nearest track x for a given z (good enough: sample the two neighbouring levels)
    const f = -z / SP; const i0 = Math.floor(f); const a = at(i0), b = at(i0 + 1); const k = f - i0; return a.x + (b.x - a.x) * k;
  };
  const spots = [];
  for (let z = zBot; z > zTop; z -= 1.1) for (let n = 0; n < 2; n++) {
    const x = (rng() * 2 - 1) * 15; if (Math.abs(x - trackX(z)) < ROAD / 2 + 2.2) continue;
    spots.push([x, z + rng(), rng()]);
  }
  const trunkG = new THREE.CylinderGeometry(0.12, 0.16, 0.8, 6); trunkG.translate(0, 0.4, 0);
  const leafG = new THREE.ConeGeometry(0.85, 1.9, 7); leafG.translate(0, 1.6, 0);
  const bushG = new THREE.IcosahedronGeometry(0.6, 0); bushG.translate(0, 0.35, 0);
  const trees = spots.filter(s => s[2] < 0.55), bushes = spots.filter(s => s[2] >= 0.55 && s[2] < 0.85);
  const inst = (geo, mat, list, sc) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D();
    list.forEach(([x, z, r], i) => { o.position.set(x, 0, z); o.rotation.y = r * 6; o.scale.setScalar(sc(r)); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.castShadow = true; m.receiveShadow = true; scene.add(m);
  };
  const flat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true });
  inst(trunkG, flat('#8d6e63'), trees, r => 0.8 + r);
  inst(leafG, flat('#2e7d32'), trees.filter((_, i) => i % 2), r => 0.8 + r);
  inst(leafG, flat('#43a047'), trees.filter((_, i) => !(i % 2)), r => 0.8 + r);
  inst(bushG, flat('#66bb6a'), bushes, r => 0.7 + r);
  // tyre walls on the outside of the bends
  const tyreG = new THREE.TorusGeometry(0.32, 0.14, 6, 10); tyreG.rotateX(Math.PI / 2);
  const tyres = [];
  for (let i = 0; i < N; i += 1) {
    const a = at(i - 0.5), b = at(i + 0.5), side = Math.sign(a.x + b.x) || 1;
    if (Math.abs(a.x + b.x) < 3.5) continue;
    const p = at(i), x = p.x + side * (ROAD / 2 + 1.1);
    for (let k = -1; k <= 1; k++) for (let h = 0; h < 2; h++) tyres.push([x, p.z + k * 0.62, h]);
  }
  { const m = new THREE.InstancedMesh(tyreG, flat('#263238'), tyres.length), o = new THREE.Object3D();
    tyres.forEach(([x, z, h], i) => { o.position.set(x, 0.14 + h * 0.28, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.castShadow = true; scene.add(m); }

  // ---- grandstands beside every boss level, and a sign at the start of each letter group
  const standM = [flat('#eceff1'), flat('#e53935'), flat('#1e88e5'), flat('#ffc400')];
  levels.forEach((L, i) => {
    const p = at(i), side = p.x >= 0 ? 1 : -1;   // outside of the bend, away from the rest of the track
    if (L.kind === 'boss') {
      const g = new THREE.Group(); g.position.set(p.x + side * (ROAD / 2 + 3.4), 0, p.z); g.rotation.y = -side * Math.PI / 2; scene.add(g);
      for (let r = 0; r < 3; r++) { const step = new THREE.Mesh(new THREE.BoxGeometry(5, 0.5 + r * 0.5, 0.8), standM[0]); step.position.set(0, (0.5 + r * 0.5) / 2, -r * 0.8); step.castShadow = step.receiveShadow = true; g.add(step);
        for (let k = 0; k < 7; k++) { const fan = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.5, 0.3), standM[1 + (k + r) % 3]); fan.position.set(-2.1 + k * 0.7, 0.75 + r * 0.5, -r * 0.8); fan.castShadow = true; g.add(fan); } }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.15, 2.8), standM[1]); roof.position.set(0, 2.9, -0.8); roof.castShadow = true; g.add(roof);
      for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.9, 0.15), standM[0]); post.position.set(s * 2.6, 1.45, 0.4); g.add(post); }
    }
    if (L.sign) {
      const q = at(i - 0.45), s2 = q.x >= 0 ? 1 : -1;
      const g = new THREE.Group(); g.position.set(q.x + s2 * (ROAD / 2 + 2.3), 0, q.z); g.rotation.y = -s2 * 0.3; scene.add(g);
      for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.8, 0.16), flat('#795548')); post.position.set(s * 1.1, 0.9, 0); post.castShadow = true; g.add(post); }
      const board = new THREE.Mesh(new THREE.BoxGeometry(3, 1.25, 0.12), [flat('#ffc400'), flat('#ffc400'), flat('#ffc400'), flat('#ffc400'),
        new THREE.MeshStandardMaterial({ map: signTex(L.sign) }), flat('#ffc400')]);
      board.position.y = 2.1; board.castShadow = true; g.add(board);
    }
  });

  // ---- level discs
  const discs = [];
  levels.forEach((L, i) => {
    const p = at(i), boss = L.kind === 'boss', r = boss ? 1.45 : 1.12;
    const col = L.state === 'done' ? '#43c463' : L.state === 'current' ? '#ffc400' : '#9aa3a8';
    const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.userData = { i }; scene.add(g);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.08, 0.34, 32), new THREE.MeshStandardMaterial({ color: col, roughness: 0.55 }));
    base.position.y = 0.17; base.castShadow = true; base.receiveShadow = true; g.add(base);
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.1, r + 0.14, 0.14, 32), new THREE.MeshStandardMaterial({ color: boss ? '#222' : '#ffffff', roughness: 0.6 }));
    edge.position.y = 0.07; g.add(edge);
    const top = new THREE.Mesh(new THREE.CircleGeometry(r * 0.86, 32), new THREE.MeshStandardMaterial({ map: discTex(L, i), roughness: 0.6 }));
    top.rotation.x = -Math.PI / 2; top.position.y = 0.345; g.add(top);
    if (L.state === 'done') {
      const st = new THREE.Sprite(new THREE.SpriteMaterial({ map: starsTex(L.stars), depthWrite: false }));
      st.scale.set(2.1, 0.7, 1); st.position.set(0, 0.5, 1.75); g.add(st);
    }
    if (L.state === 'current') {
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.8, 4), new THREE.MeshStandardMaterial({ color: '#ff6d00', flatShading: true }));
      arrow.rotation.x = Math.PI; arrow.position.y = 2.1; arrow.castShadow = true; g.add(arrow); g.userData.arrow = arrow;
    }
    discs.push(g);
  });

  // ---- Dig, parked just before the current level
  const DIG_OFF = 0.42;
  const dig = makeBuiltin('digger', 1.5, 2.1);
  scene.add(dig);
  const placeDig = (f, face) => {
    const p = at(f), d = curve.getTangent(Math.max(0, Math.min(1, tOf(f))));
    dig.position.set(p.x + 0.2, 0.02, p.z);
    dig.rotation.y = face ? 0.35 : Math.atan2(d.x, d.z);
  };
  let drive = null;
  if (from >= 0 && from < current) drive = { a: from - DIG_OFF, b: current - DIG_OFF, t0: performance.now() + 700, dur: 900 + (current - from) * 700 };
  placeDig((drive ? from : current) - DIG_OFF, true);

  // ---- camera: fits about 12 units across, tilted, scrolls along the track
  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 120);
  let zc = at(drive ? from : current).z - 3, vel = 0, follow = !!drive;
  const zMax = at(0).z - 3, zMin = at(N - 1).z - 2;
  const fit = () => {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    const hHalf = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    camera.userData.dist = Math.max(16, Math.min(28, 7.4 / Math.tan(hHalf)));
    camera.updateProjectionMatrix();
  };
  fit(); window.addEventListener('resize', fit);
  const placeCam = () => {
    zc = Math.max(zMin, Math.min(zMax, zc));
    const d = camera.userData.dist, a = THREE.MathUtils.degToRad(52);
    const cx = at(-zc / SP).x * 0.7;   // drift sideways with the track
    camera.position.set(cx, Math.sin(a) * d, zc + Math.cos(a) * d);
    camera.lookAt(cx, 0, zc);
    sun.position.set(cx + 8, 18, zc + 6); sun.target.position.set(cx, 0, zc - 3);
  };

  // ---- input: drag to scroll, tap a level to open it, tap Dig to beep
  const el = renderer.domElement, ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null, lastY = 0, lastT = 0, disposed = false, hop = null;
  el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; lastY = e.clientY; lastT = down.t; vel = 0; follow = false; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => {
    if (!down) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) down.moved = true;
    const now = performance.now(), dy = e.clientY - lastY, k = (camera.userData.dist * 1.5) / el.clientHeight;
    zc -= dy * k; vel = -dy * k / Math.max(1, now - lastT) * 16; lastY = e.clientY; lastT = now;
  });
  const up = e => {
    if (!down) return;
    if (!down.moved && performance.now() - down.t < 500) {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects([dig, ...discs], true)[0];
      if (hit) {
        let o = hit.object; while (o.parent && o.parent !== scene) o = o.parent;
        if (o === dig) { if (!hop && !drive) { hop = performance.now(); beep(audio, 0, 'digger'); } }
        else onPick(o.userData.i);
      }
    }
    down = null;
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const t = clock.getElapsedTime(), now = performance.now();
    if (drive && now > drive.t0) {   // Dig drives along the track to the new level
      const p = Math.min(1, (now - drive.t0) / drive.dur), f = drive.a + (drive.b - drive.a) * easeIO(p);
      placeDig(f, false);
      if (follow) zc = dig.position.z - 3;
      if (p >= 1) { placeDig(drive.b, true); drive = null; beep(audio, 1, 'digger'); }
    } else if (!down) { zc += vel; vel *= 0.92; if (Math.abs(vel) < 0.001) vel = 0; }
    if (hop) { const p = Math.min(1, (now - hop) / 900); dig.position.y = Math.sin(Math.PI * p) * 0.8; dig.rotation.y = 0.35 + easeIO(p) * Math.PI * 2; if (p >= 1) hop = null; }
    tickVehicle(dig, t);
    discs.forEach(g => { if (g.userData.arrow) { g.userData.arrow.position.y = 2.1 + Math.sin(t * 4) * 0.25; g.userData.arrow.rotation.y = t * 1.5; } });
    placeCam();
    renderer.render(scene, camera);
  });
  window.__mapScroll = to => { zc = at(to).z - 3; vel = 0; follow = false; };
  window.__mapPick = i => onPick(i);
  window.__mapStats = () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles });

  return () => {
    disposed = true;
    renderer.setAnimationLoop(null);
    window.removeEventListener('resize', fit);
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => { m.map && m.map.dispose(); m.dispose(); }); });
    renderer.dispose(); renderer.forceContextLoss(); el.remove();
  };
}

function discTex(L, i) {
  return canvasTex(256, 256, (g, w, h) => {
    const locked = L.state === 'locked', boss = L.kind === 'boss';
    if (boss) { for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) { g.fillStyle = (x + y) % 2 ? '#333' : '#f5f5f5'; g.fillRect(x * 32, y * 32, 32, 32); } }
    else { g.fillStyle = locked ? '#c5cbcf' : L.state === 'current' ? '#fff3c4' : '#e8f8ec'; g.fillRect(0, 0, w, h); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (boss) { g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(128, 128, 82, 0, Math.PI * 2); g.fill(); }
    g.globalAlpha = locked ? 0.45 : 1;
    g.font = '120px "Apple Color Emoji", "Segoe UI Emoji", sans-serif'; g.fillText(ICON[L.kind] || '★', 128, 120);
    g.globalAlpha = 1;
    if (locked) { g.font = '70px "Apple Color Emoji", sans-serif'; g.fillText('🔒', 190, 196); }
    g.fillStyle = '#2b2b2b'; g.font = 'bold 44px Andika, sans-serif';
    if (!locked) g.fillText(String(i + 1), 128, 214);
  });
}
function starsTex(n) {
  return canvasTex(384, 128, (g) => {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 110px sans-serif'; g.lineWidth = 10; g.lineJoin = 'round';
    for (let k = 0; k < 3; k++) {
      const x = 64 + k * 128, y = k === 1 ? 56 : 72;
      g.strokeStyle = '#7a5a00'; g.strokeText('★', x, y);
      g.fillStyle = k < n ? '#ffc400' : '#e0e0e0'; g.fillText('★', x, y);
    }
  });
}
function signTex(text) {
  return canvasTex(512, 214, (g, w, h) => {
    g.fillStyle = '#ffc400'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.fillRect(12, 12, w - 24, h - 24);
    g.fillStyle = '#2b2b2b'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 120; g.font = `bold ${size}px Andika, sans-serif`;
    while (g.measureText(text).width > w - 50 && size > 40) { size -= 6; g.font = `bold ${size}px Andika, sans-serif`; }
    g.fillText(text, w / 2, h / 2 + 6);
  });
}
function textLabel(text, bg, fg) {
  return canvasTex(512, 96, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.font = 'bold 70px Andika, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 4);
  });
}
