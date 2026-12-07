// 3D garage and reward scenes (three.js). Loaded on demand by app.js.
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/addons/libs/meshopt_decoder.module.js';
import { makeBuiltin, tickVehicle } from './vehicles3d.js';

const BASE = new URL('..', import.meta.url).href;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

let propsPromise = null;
function loadProps() {
  if (!propsPromise) propsPromise = loader.loadAsync(BASE + 'models/garage-props.glb').then(g => {
    const m = {}; g.scene.children.forEach(c => { c.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); m[c.name] = c; });
    return m;
  });
  return propsPromise;
}
const prop = (P, name) => P[name].clone();

// Downloaded vehicle models, loaded once each and cloned.
const models = {};
function loadModel(id) {
  if (!models[id]) models[id] = loader.loadAsync(`${BASE}models/vehicles/${id}.glb`).then(g => {
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g.scene;
  }).catch(e => { delete models[id]; throw e; });
  return models[id];
}
// How big a vehicle is shown: real size, shrunk only if it won't fit maxW × maxL (or grown to fill it if grow).
function fitScale(v, maxW, maxL, grow) {
  const [w, , l] = v.size; const s = Math.min(maxW / w, maxL / l);
  return grow ? s : Math.min(1, s);
}
async function makeVehicleObj(v, maxW, maxL, grow = false) {
  if (v.builtin) return makeBuiltin(v.builtin, maxW, maxL);
  const src = await loadModel(v.model);
  const g = new THREE.Group(), m = src.clone();
  m.scale.setScalar(fitScale(v, maxW, maxL, grow));
  g.add(m); g.userData = { kind: v.id };
  return g;
}

export function makeRenderer(container) {
  const r = new THREE.WebGLRenderer({ antialias: true });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.domElement.style.cssText = 'width:100%;height:100%;display:block;touch-action:none';
  container.appendChild(r.domElement);
  return r;
}
export function lights(scene, shadowSize) {
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a8070', 1.6));
  const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  const s = shadowSize; Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 80 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  return sun;
}
export function textTexture(text, { w = 256, h = 256, font = 'bold 180px Andika, sans-serif', color = '#fff', bg = null } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.fillStyle = color; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + h * 0.04);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function cone() {   // a traffic cone for empty bays
  const g = new THREE.Group();
  const o = new THREE.MeshStandardMaterial({ color: '#ff6d00', roughness: 0.6, flatShading: true });
  const w = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, flatShading: true });
  const add = (geo, m, y) => { const x = new THREE.Mesh(geo, m); x.position.y = y; x.castShadow = true; g.add(x); };
  add(new THREE.BoxGeometry(0.55, 0.06, 0.55), o, 0.03);
  add(new THREE.CylinderGeometry(0.06, 0.22, 0.75, 12), o, 0.43);
  add(new THREE.CylinderGeometry(0.135, 0.165, 0.14, 12), w, 0.5);
  return g;
}
export function beep(audio, i, kind) {   // "beep beep" horn; pitch varies per vehicle
  if (!audio) return;
  const train = kind === 'steamTrain';
  const f = [330, 392, 440, 494, 523, 587][i % 6] * (train ? 0.6 : 1);
  for (let k = 0; k < (train ? 1 : 2); k++) {
    const t0 = audio.currentTime + k * 0.22, dur = train ? 0.6 : 0.15;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'square'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02);
    g.gain.setValueAtTime(0.12, t0 + dur - 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(audio.destination); o.start(t0); o.stop(t0 + dur + 0.02);
  }
}
export const ease = t => 1 - Math.pow(1 - t, 3);
export const easeIO = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/* =================== the garage =================== */
const COLS = 2, BAY_W = 3.6, MAX_W = 3.2, MAX_L = 7.0, BUILTIN_W = 2.7, BUILTIN_L = 3.9;

// vehicles: content.json list; owned: { index: count }
export async function mountGarage(container, { vehicles: list, owned = {}, fresh = -1, audio = null } = {}) {
  const P = await loadProps();
  const total = list.length;

  // layout: two bays per row, each row as deep as its longest vehicle
  const lengthOf = v => v.builtin ? BUILTIN_L : v.size[2] * fitScale(v, MAX_W, MAX_L);
  const bays = []; let z = -2.5;
  for (let r = 0; r * COLS < total; r++) {
    const idx = [...Array(COLS).keys()].map(c => r * COLS + c).filter(i => i < total);
    const depth = Math.max(...idx.map(i => lengthOf(list[i]))) + 1.5;
    idx.forEach((i, c) => bays[i] = { x: (c - (COLS - 1) / 2) * BAY_W, z: z - depth / 2, depth, z0: z });
    z -= depth;
  }
  const zEnd = z, W = COLS * BAY_W + 2 * 1.6, D = -zEnd + 5;

  const renderer = makeRenderer(container);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#cfe8f5');
  scene.fog = new THREE.Fog('#cfe8f5', 35, 70);
  const sun = lights(scene, 11);

  // floor, walls, bay lines
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D + 6), new THREE.MeshStandardMaterial({ color: '#a7acb1', roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -D / 2 + 3); floor.receiveShadow = true; scene.add(floor);
  const wallM = new THREE.MeshStandardMaterial({ color: '#efe6d6', roughness: 0.95 });
  const brickM = new THREE.MeshStandardMaterial({ color: '#b5654a', roughness: 0.95 });
  for (const s of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4, D + 6), wallM); wall.position.set(s * (W / 2 + 0.15), 2, -D / 2 + 3); wall.receiveShadow = true; scene.add(wall);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1, D + 6), brickM); band.position.set(s * (W / 2 + 0.15), 0.5, -D / 2 + 3); scene.add(band);
  }
  const zBack = -D + 0.5;
  const back = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 4.5, 0.3), wallM); back.position.set(0, 2.25, zBack - 0.15); back.receiveShadow = true; scene.add(back);
  for (let i = 0; i < 8; i++) {   // roller door
    const slat = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.36, 0.1), new THREE.MeshStandardMaterial({ color: i % 2 ? '#90a4ae' : '#a3b6bf', roughness: 0.6 }));
    slat.position.set(0, 0.2 + i * 0.38, zBack + 0.02); scene.add(slat);
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.9), new THREE.MeshBasicMaterial({ map: textTexture("Dig's Garage", { w: 1024, h: 210, font: 'bold 130px Andika, sans-serif', color: '#2b2b2b', bg: '#ffc400' }) }));
  sign.position.set(0, 3.75, zBack + 0.05); scene.add(sign);

  const lineM = new THREE.MeshStandardMaterial({ color: '#ffd54f', roughness: 0.8 });
  const line = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.01, d), lineM); m.position.set(x, 0.006, z); m.receiveShadow = true; scene.add(m); };
  for (let i = 0; i < total; i += COLS) {
    const b = bays[i];
    for (let c = 0; c <= COLS; c++) line(0.1, b.depth, (c - COLS / 2) * BAY_W, b.z);
    line(COLS * BAY_W, 0.1, 0, b.z0 - b.depth);
  }

  // bay numbers, and a cone in each empty bay; vehicles load as the camera gets near
  const vehicles = [], pending = new Set();
  for (let i = 0; i < total; i++) {
    const b = bays[i];
    const num = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshBasicMaterial({ map: textTexture(String(i + 1)), transparent: true, opacity: owned[i] ? 0.9 : 0.55 }));
    num.rotation.x = -Math.PI / 2; num.position.set(b.x, 0.012, b.z0 - 0.45); scene.add(num);
    if (owned[i]) pending.add(i); else { const k = cone(); k.position.set(b.x, 0, b.z); scene.add(k); }
  }
  const anims = [];
  function loadNear(zc) {
    for (const i of pending) {
      const b = bays[i];
      if (b.z > zc + 14 || b.z < zc - 40) continue;
      pending.delete(i);
      makeVehicleObj(list[i], list[i].builtin ? BUILTIN_W : MAX_W, list[i].builtin ? BUILTIN_L : MAX_L).then(v => {
        if (disposed) return;
        v.position.set(b.x, 0, b.z); v.userData.idx = i; v.userData.home = v.position.clone();
        scene.add(v); vehicles.push(v);
        if (i === fresh) {   // a newly won vehicle reverses into its bay
          v.position.z = b.z + 6;
          anims.push({ v, t0: performance.now() + 200, dur: 1800, kind: 'park', dist: 6, onEnd: () => beep(audio, i, v.userData.kind) });
        }
      }).catch(e => console.warn('vehicle', list[i].id, e));
    }
  }

  // props along the side walls and at the back
  const place = (name, x, z, ry = 0, y = 0, rx = 0) => { const o = prop(P, name); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); scene.add(o); return o; };
  const xl = -W / 2 + 0.35, xr = W / 2 - 0.35;
  for (let z = -3, k = 0; z > zBack + 2; z -= 4.3, k++) {
    const side = k % 2 ? 1 : -1, x = side < 0 ? xl : xr, ry = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    switch (k % 5) {
      case 0: place('StorageShelf', x, z, ry); place('Jerrycan', x + side * -0.1, z, ry, 0.42); place('CarBattery', x, z + 0.3, ry, 1.12); break;
      case 1: place('Barrel', x - side * 0.1, z); place('Barrel', x - side * 0.1, z - 0.8); place('JerrycanLarge', x - side * 0.1, z + 0.75, ry); break;
      case 2: for (let j = 0; j < 3; j++) place('CarWheel', x - side * 0.15, z, 0, 0.19 + j * 0.38, Math.PI / 2); place('TrashCan', x - side * 0.1, z - 0.9); break;
      case 3: { place('Workbench', x, z, ry); const top = 0.92;
        place('Hammer', x - side * 0.05, z - 0.25, 0.4, top, -Math.PI / 2); place('WrenchLarge', x - side * 0.05, z + 0.1, 1.2, top, -Math.PI / 2);
        place('Screwdriver', x - side * 0.1, z + 0.3, 0.3, top, -Math.PI / 2); place('BatteryLarge', x, z + 0.4, 0, top); place('Bolt', x - side * 0.15, z - 0.05, 0, top); break; }
      case 4: place('WoodenPallet', x - side * 0.25, z); place('Barrel', x - side * 0.25, z, 0, 0.15); break;
    }
  }
  place('Workbench', -3.6, zBack + 0.35); place('StorageShelf', 3.4, zBack + 0.35); place('Barrel', 2.4, zBack + 0.6);
  place('WrenchMedium', -3.4, zBack + 0.35, 0.2, 0.92, -Math.PI / 2);

  // camera: looks down the garage; drag up/down to drive along it
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 140);
  const zMax = bays[0].z, zMin = bays[total - 1].z;
  let zc = fresh >= 0 && bays[fresh] ? bays[fresh].z : zMax, vel = 0;
  const fit = () => {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    const halfW = COLS * BAY_W / 2 + 0.4;
    camera.userData.dist = Math.max(10, halfW / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.min(camera.aspect, 1.2)));
    camera.updateProjectionMatrix();
  };
  const placeCam = () => {
    zc = Math.max(zMin, Math.min(zMax, zc));
    const d = camera.userData.dist, a = THREE.MathUtils.degToRad(40), tz = zc - 2.6;
    camera.position.set(0, Math.sin(a) * d, tz + Math.cos(a) * d);
    camera.lookAt(0, 0.5, tz);
    sun.position.set(7, 16, zc + 4); sun.target.position.set(0, 0, zc - 4);
  };
  fit(); window.addEventListener('resize', fit);

  // ---------- input ----------
  // Garage: drag to scroll, tap a vehicle to hop, press and hold a vehicle to open the showroom.
  // Showroom: swipe to go round the vehicle, pinch to zoom, tap it to hop, back button to return.
  const el = renderer.domElement, ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null, lastY = 0, lastT = 0, disposed = false, mode = 'garage', hold = null;
  const HOLD_DELAY = 150, HOLD_TIME = 750;   // ring appears after 150 ms, fills in 750 ms more
  const pickAt = (x, y, cam, objs) => {
    const r = el.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const hit = ray.intersectObjects(objs, true)[0];
    if (!hit) return null;
    let v = hit.object; while (v.parent && !v.userData.home) v = v.parent;
    return v.userData.home ? v : null;
  };

  // the hold ring (an SVG circle that fills up)
  const ring = document.createElement('div');
  ring.className = 'hold-ring';
  ring.innerHTML = '<svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="32" class="bg"/><circle cx="40" cy="40" r="32" class="fg"/></svg>';
  container.appendChild(ring);
  const ringFg = ring.querySelector('.fg'), RING_LEN = 2 * Math.PI * 32;
  ringFg.style.strokeDasharray = RING_LEN;
  const showRing = (x, y, p) => {
    const r = container.getBoundingClientRect();
    ring.style.left = (x - r.left) + 'px'; ring.style.top = (y - r.top) + 'px';
    ring.style.opacity = p > 0 ? 1 : 0; ringFg.style.strokeDashoffset = RING_LEN * (1 - p);
  };
  const cancelHold = () => { hold = null; ring.style.opacity = 0; };

  // showroom overlay: back button and the vehicle's name
  const ui = document.createElement('div');
  ui.className = 'show-ui';
  ui.innerHTML = '<button class="show-back" aria-label="Back to the garage">⬅</button><div class="show-name"></div><div class="show-hint">👆 swipe to look around</div>';
  container.appendChild(ui);
  const fader = document.createElement('div'); fader.className = 'g3d-fade'; container.appendChild(fader);
  ui.querySelector('.show-back').addEventListener('click', () => closeShow());

  const pointers = new Map();
  const onDown = e => {
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (mode === 'show') return showDown(e);
    down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; lastY = e.clientY; lastT = down.t; vel = 0;
    const v = pickAt(e.clientX, e.clientY, camera, vehicles);
    hold = v ? { v, x: e.clientX, y: e.clientY, t0: performance.now() } : null;
  };
  const onMove = e => {
    const prev = pointers.get(e.pointerId); if (!prev) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (mode === 'show') return showMove(e, prev);
    if (!down) return;
    if (Math.abs(e.clientY - down.y) > 8 || Math.abs(e.clientX - down.x) > 8) { down.moved = true; cancelHold(); }
    const now = performance.now(), dy = e.clientY - lastY;
    const k = (camera.userData.dist * 1.6) / el.clientHeight;
    zc += dy * k; vel = dy * k / Math.max(1, now - lastT) * 16; lastY = e.clientY; lastT = now;
  };
  const onUp = e => {
    pointers.delete(e.pointerId);
    if (mode === 'show') return showUp(e);
    if (!down) return;
    if (!down.moved && !down.used && performance.now() - down.t < 500) {
      const v = pickAt(e.clientX, e.clientY, camera, vehicles); if (v) hop(v);
    }
    down = null; cancelHold();
  };
  el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp);
  function hop(v, list = anims) {
    if (list.some(a => a.v === v)) return;
    beep(audio, v.userData.idx, v.userData.kind);
    list.push({ v, t0: performance.now(), dur: 1100, kind: 'hop' });
  }

  // ---------- the showroom: one vehicle on a turntable ----------
  let show = null;   // { scene, cam, sun, v, idx, az, el, r, rMin, rMax, target, vAz, auto }
  function buildShowroom() {
    const s = new THREE.Scene();
    s.background = new THREE.Color('#e9e2d4'); s.fog = new THREE.Fog('#e9e2d4', 22, 40);
    const sun = lights(s, 8); sun.position.set(6, 12, 8);
    const spot = new THREE.PointLight('#fff1d6', 40, 18); spot.position.set(0, 7, 0); s.add(spot);
    const R = 12;
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(2 * R + 2, 2 * R + 2), new THREE.MeshStandardMaterial({ color: '#a7acb1', roughness: 0.9 }));
    fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; s.add(fl);
    const table = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.4, 0.16, 48), new THREE.MeshStandardMaterial({ color: '#5f6b73', roughness: 0.5, metalness: 0.2 }));
    table.position.y = 0.08; table.receiveShadow = true; s.add(table);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(4.35, 0.06, 6, 64), new THREE.MeshStandardMaterial({ color: '#ffc400', emissive: '#ffc400', emissiveIntensity: 0.3 }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.16; s.add(rim);
    const wallM = new THREE.MeshStandardMaterial({ color: '#efe6d6', roughness: 0.95 }), brickM = new THREE.MeshStandardMaterial({ color: '#b5654a', roughness: 0.95 });
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2, w = new THREE.Group(); w.rotation.y = a; s.add(w);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(2 * R, 6, 0.3), wallM); wall.position.set(0, 3, -R); wall.receiveShadow = true; w.add(wall);
      const band = new THREE.Mesh(new THREE.BoxGeometry(2 * R, 1, 0.32), brickM); band.position.set(0, 0.5, -R + 0.01); w.add(band);
      const place = (name, x, zOff = 0.4, ry = 0, y = 0, rx = 0) => { const o = prop(P, name); o.position.set(x, y, -R + zOff); o.rotation.set(rx, ry, 0); w.add(o); };
      if (k === 0) {
        const sg = new THREE.Mesh(new THREE.PlaneGeometry(5, 1), new THREE.MeshBasicMaterial({ map: textTexture("Dig's Garage", { w: 1024, h: 205, font: 'bold 130px Andika, sans-serif', color: '#2b2b2b', bg: '#ffc400' }) }));
        sg.position.set(0, 4.2, -R + 0.17); w.add(sg);
        place('Workbench', -4, 0.4); place('StorageShelf', 4.5, 0.4); place('Hammer', -4.2, 0.35, 0.4, 0.92, -Math.PI / 2); place('WrenchLarge', -3.8, 0.4, 1.2, 0.92, -Math.PI / 2);
      } else if (k === 1) { place('Barrel', -3, 0.6); place('Barrel', -2.1, 0.6); place('JerrycanLarge', 2, 0.4); for (let j = 0; j < 3; j++) place('CarWheel', 4, 0.6, 0, 0.19 + j * 0.38, Math.PI / 2); }
      else if (k === 2) { place('StorageShelf', -2, 0.4); place('StorageShelf', -0.9, 0.4); place('WoodenPallet', 3, 0.8); place('Barrel', 3, 0.8, 0, 0.15); }
      else { place('Workbench', 0, 0.4); place('TrashCan', 2, 0.4); place('Jerrycan', -2, 0.4); }
    }
    const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 80);
    return { scene: s, cam, sun, anims: [] };
  }
  const fade = () => new Promise(res => { fader.classList.add('on'); setTimeout(res, 220); });
  const unfade = () => fader.classList.remove('on');

  async function openShow(idx) {
    await fade();
    if (!show) show = buildShowroom();
    if (show.v) show.scene.remove(show.v);
    const meta = list[idx];
    const v = await makeVehicleObj(meta, meta.builtin ? 3.0 : 3.4, meta.builtin ? 4.4 : 7.5).catch(() => null);
    if (!v || disposed) { unfade(); return; }
    v.position.set(0, 0.16, 0); v.userData.home = v.position.clone(); v.userData.idx = idx; v.userData.kind = v.userData.kind || meta.id;
    // every vehicle is shown the same size, filling the turntable
    let sph = new THREE.Box3().setFromObject(v).getBoundingSphere(new THREE.Sphere());
    v.scale.multiplyScalar(2.5 / sph.radius);
    show.scene.add(v); show.v = v; show.idx = idx;
    sph = new THREE.Box3().setFromObject(v).getBoundingSphere(new THREE.Sphere());
    show.target = new THREE.Vector3(0, Math.max(0.6, sph.center.y * 0.9), 0);
    show.az = 0.7; show.el = 0.32; show.vAz = 0; show.auto = true; show.sphR = sph.radius;
    fitShow();
    show.r = show.r0; show.anims.length = 0;
    ui.querySelector('.show-name').textContent = meta.name;
    mode = 'show'; ui.classList.add('on'); cancelHold();
    unfade(); beep(audio, idx, v.userData.kind);
  }
  function fitShow() {
    if (!show) return;
    const cam = show.cam; cam.aspect = camera.aspect; cam.updateProjectionMatrix();
    const half = THREE.MathUtils.degToRad(cam.fov / 2), hHalf = Math.atan(Math.tan(half) * cam.aspect);
    show.r0 = Math.min(11, show.sphR / Math.sin(Math.min(half, hHalf)) * 1.02);
    show.rMin = Math.max(show.sphR * 1.25, 2.5); show.rMax = Math.min(11, show.r0 * 1.5);
    if (show.r) show.r = Math.max(show.rMin, Math.min(show.rMax, show.r));
  }
  async function closeShow() {
    if (mode !== 'show') return;
    await fade();
    mode = 'garage'; ui.classList.remove('on'); pointers.clear();
    unfade();
  }
  let pinch = null;
  function showDown(e) {
    show.auto = false; show.vAz = 0;
    show.tap = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), r: show.r }; show.tap = null; }
  }
  function showMove(e, prev) {
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      show.r = Math.max(show.rMin, Math.min(show.rMax, pinch.r * pinch.d / Math.max(20, d))); return;
    }
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    if (show.tap && Math.hypot(e.clientX - show.tap.x, e.clientY - show.tap.y) > 8) show.tap.moved = true;
    const k = 5.5 / el.clientWidth;   // a full-width swipe turns about 315°
    show.az -= dx * k; show.vAz = -dx * k;
    show.el = Math.max(0.05, Math.min(1.2, show.el + dy * 0.006));
  }
  function showUp(e) {
    if (pointers.size < 2) pinch = null;
    const tp = show.tap; show.tap = null;
    if (tp && !tp.moved && performance.now() - tp.t < 400) {
      const v = pickAt(e.clientX, e.clientY, show.cam, [show.v]); if (v) hop(v, show.anims);
    }
  }
  function renderShow(t, now) {
    if (show.auto) show.az += 0.003; else { show.az += show.vAz; show.vAz *= 0.94; }
    const c = show.cam, r = show.r, tg = show.target;
    c.position.set(tg.x + Math.sin(show.az) * Math.cos(show.el) * r, tg.y + Math.sin(show.el) * r, tg.z + Math.cos(show.az) * Math.cos(show.el) * r);
    c.lookAt(tg);
    tickVehicle(show.v, t);
    for (let i = show.anims.length - 1; i >= 0; i--) {
      const a = show.anims[i], p = Math.min(1, (now - a.t0) / a.dur), h = a.v.userData.home;
      a.v.position.y = h.y + Math.sin(Math.PI * p) * 0.9; a.v.rotation.y = easeIO(p) * Math.PI * 2;
      if (p >= 1) { a.v.position.copy(h); a.v.rotation.y = 0; show.anims.splice(i, 1); }
    }
    renderer.render(show.scene, c);
  }
  window.addEventListener('resize', fitShow);

  const clock = new THREE.Clock(); let frame = 0;
  renderer.setAnimationLoop(() => {
    const t = clock.getElapsedTime(), now = performance.now();
    if (mode === 'show' && show && show.v) return renderShow(t, now);
    if (hold && down && !down.moved) {   // fill the ring while a vehicle is held
      const p = (now - hold.t0 - HOLD_DELAY) / HOLD_TIME;
      showRing(hold.x, hold.y, Math.max(0, Math.min(1, p)));
      if (p >= 1) { const idx = hold.v.userData.idx; down.used = true; cancelHold(); openShow(idx); }
    }
    if (!down) { zc += vel; vel *= 0.92; if (Math.abs(vel) < 0.001) vel = 0; }
    placeCam();
    if (frame++ % 10 === 0) loadNear(zc);
    vehicles.forEach(v => { if (Math.abs(v.position.z - zc) < 30) tickVehicle(v, t + v.userData.idx); });
    for (let i = anims.length - 1; i >= 0; i--) {
      const a = anims[i], p = Math.min(1, Math.max(0, (now - a.t0) / a.dur)), h = a.v.userData.home;
      if (a.kind === 'hop') { a.v.position.y = Math.sin(Math.PI * p) * 0.9; a.v.rotation.y = easeIO(p) * Math.PI * 2; }
      else if (a.kind === 'park') { a.v.position.z = h.z + a.dist * (1 - ease(p)); }
      if (p >= 1) { a.v.position.copy(h); a.v.rotation.y = 0; anims.splice(i, 1); a.onEnd && a.onEnd(); }
    }
    renderer.render(scene, camera);
  });
  // for checking performance: draw calls and triangles in the last frame
  window.__garageStats = () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, loaded: vehicles.length, zc: +zc.toFixed(1), zMin: +zMin.toFixed(1) });
  window.__garageScroll = to => { zc = to; vel = 0; };
  window.__garageShow = i => openShow(i);

  return () => {
    disposed = true;
    renderer.setAnimationLoop(null);
    window.removeEventListener('resize', fit); window.removeEventListener('resize', fitShow);
    for (const sc of [scene, show && show.scene]) if (sc) sc.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    renderer.dispose(); renderer.forceContextLoss(); el.remove(); ring.remove(); ui.remove(); fader.remove();
  };
}

/* =================== reward: the new vehicle drives in =================== */
export async function mountReward(container, vehicle, { audio = null, index = 0 } = {}) {
  const v = await makeVehicleObj(vehicle, 2.8, 4.6, true);
  { const hgt = new THREE.Box3().setFromObject(v).getSize(new THREE.Vector3()).y;   // tall ones (digger arm, crane) mustn't poke out of view
    if (hgt > 2.3) v.scale.multiplyScalar(2.3 / hgt); }
  const renderer = makeRenderer(container);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#a9dcf5'); scene.fog = new THREE.Fog('#a9dcf5', 25, 70);
  lights(scene, 6).position.set(4, 10, 6);
  const road = new THREE.Mesh(new THREE.BoxGeometry(40, 0.05, 3.4), new THREE.MeshStandardMaterial({ color: '#555', roughness: 0.9 }));
  road.position.y = -0.025; road.receiveShadow = true; scene.add(road);
  for (let x = -20; x < 20; x += 1.6) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.01, 0.12), new THREE.MeshStandardMaterial({ color: '#ffd54f' })); d.position.set(x, 0.005, 0); scene.add(d); }
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(300, 200), new THREE.MeshStandardMaterial({ color: '#8bc34a', roughness: 1 }));
  grass.rotation.x = -Math.PI / 2; grass.position.y = -0.03; grass.receiveShadow = true; scene.add(grass);
  scene.add(v);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  const fit = () => {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    const d = 8.5 / Math.min(1, camera.aspect * 1.4);
    camera.position.set(0, 2.8, d); camera.lookAt(0, -0.4, 0); camera.updateProjectionMatrix();
  };
  fit(); window.addEventListener('resize', fit);
  const clock = new THREE.Clock(); let beeped = false;
  renderer.setAnimationLoop(() => {
    const t = clock.getElapsedTime();
    const p = Math.min(1, t / 1.8);
    v.position.x = -14 * (1 - ease(p));
    if (t < 1.8) v.rotation.y = Math.PI / 2;                              // driving in sideways
    else if (t < 2.6) v.rotation.y = Math.PI / 2 * (1 - easeIO((t - 1.8) / 0.8));   // turn to face us
    else v.rotation.y = Math.sin((t - 2.6) * 0.8) * 0.5;                  // gentle show-off sway
    if (t > 2.6 && !beeped) { beeped = true; beep(audio, index, v.userData.kind); }
    v.position.y = t > 2.6 && t < 3.1 ? Math.sin((t - 2.6) / 0.5 * Math.PI) * 0.4 : 0;
    tickVehicle(v, t);
    renderer.render(scene, camera);
  });
  return () => {
    renderer.setAnimationLoop(null); window.removeEventListener('resize', fit);
    renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
  };
}
