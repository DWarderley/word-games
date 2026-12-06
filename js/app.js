/* Dig & Read — a phonics game for pre-schoolers (UK English, synthetic phonics). */
'use strict';

const ROUND = 5;            // questions per round; each round earns a vehicle
const STORE = 'digread.v1';

let C = null;               // content.json
let P = null;               // saved progress
const app = document.getElementById('app');

/* ================= progress ================= */
function loadProgress() {
  const def = { sets: [1, 2, 3], gstat: {}, wstat: {}, garage: {}, rounds: 0, heard: false };
  try { return Object.assign(def, JSON.parse(localStorage.getItem(STORE)) || {}); } catch { return def; }
}
function save() { localStorage.setItem(STORE, JSON.stringify(P)); }
function mark(table, key, ok) {
  const s = P[table][key] || (P[table][key] = { ok: 0, miss: 0 });
  ok ? s.ok++ : s.miss++;
  save();
}

/* ================= content helpers ================= */
const enabledGraphemes = () => C.sets.filter(s => P.sets.includes(s.id)).flatMap(s => s.graphemes);
const enabledWords = () => { const g = new Set(enabledGraphemes()); return C.words.filter(w => w.g.every(x => g.has(x))); };
const soundOf = g => 'sounds/' + C.graphemes[g];
const rand = n => Math.floor(Math.random() * n);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const yes = () => 'phrases/yes' + (1 + rand(4));

// Weighted pick: things he finds harder come up more often; avoid the last few picks.
function pickWeighted(items, key, table, recent) {
  const pool = items.filter(i => !recent.includes(key(i)));
  const list = pool.length ? pool : items;
  const weights = list.map(i => { const s = P[table][key(i)] || { ok: 0, miss: 0 }; return 1 + s.miss * 2 + (s.ok === 0 ? 1 : 0) - Math.min(s.ok, 6) * 0.1; });
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) { r -= weights[i]; if (r <= 0) return list[i]; }
  return list[list.length - 1];
}

/* ================= audio ================= */
let ctx = null;
const bufs = {};
let gen = 0;
const active = new Set();

function initAudio() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} // play even with iPhone silent switch on
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  // iOS unlock: play a silent buffer inside the tap
  const b = ctx.createBuffer(1, 1, 22050); const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0);
  ctx.resume();
}
function buf(key) {
  if (!bufs[key]) {
    bufs[key] = fetch('audio/' + key + '.m4a').then(r => r.arrayBuffer())
      .then(ab => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej)))
      .catch(e => { delete bufs[key]; console.warn('audio', key, e); return null; });
  }
  return bufs[key];
}
function preloadAll() {
  const keys = [...Object.keys(C.sounds).map(s => 'sounds/' + s), ...C.words.map(w => 'words/' + w.w), ...Object.keys(C.phrases).map(p => 'phrases/' + p)];
  let i = 0;   // a few at a time, so the phone (and server) aren't flooded
  const worker = async () => { while (i < keys.length) await buf(keys[i++]); };
  for (let k = 0; k < 4; k++) worker();
}
async function play(key) {
  if (!ctx) return;
  if (ctx.state !== 'running') ctx.resume();
  const b = await buf(key); if (!b) return;
  return new Promise(res => {
    const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination);
    s.onended = () => { active.delete(s); res(); };
    active.add(s); s.start();
  });
}
function stopAll() { gen++; active.forEach(s => { try { s.stop(); } catch {} }); active.clear(); }
// Say a sequence: strings are audio keys, numbers are pauses (ms). Resolves false if interrupted.
async function say(...items) {
  const g = ++gen; active.forEach(s => { try { s.stop(); } catch {} });
  for (const it of items) {
    if (g !== gen) return false;
    if (typeof it === 'number') await wait(it); else await play(it);
  }
  return g === gen;
}
// Play without cancelling what's queued by say() (for taps)
function blip(key) { return play(key); }

/* ================= UI helpers ================= */
function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
function show(el) { stopAll(); app.innerHTML = ''; app.appendChild(el); window.scrollTo(0, 0); }
function wiggle(el) { el.classList.remove('wiggle'); void el.offsetWidth; el.classList.add('wiggle'); }
function confetti() {
  const c = h('<div class="confetti"></div>');
  const cols = ['#ffc400', '#ff5252', '#40c4ff', '#69f0ae', '#ff8a00', '#e040fb'];
  for (let i = 0; i < 40; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + 'vw'; p.style.background = cols[i % cols.length];
    p.style.animationDelay = Math.random() * 0.4 + 's'; p.style.animationDuration = 1.2 + Math.random() * 0.9 + 's';
    c.appendChild(p);
  }
  document.body.appendChild(c); setTimeout(() => c.remove(), 2600);
}

function digSVG(cls = '') {
  return `<svg class="dig ${cls}" viewBox="0 0 210 140" aria-label="Dig the digger">
    <path d="M128 78 L166 30 L192 58" stroke="#e0a800" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="166" cy="30" r="7" fill="#c78f00"/>
    <path d="M182 52 l26 6 l-8 28 l-28 -8 z" fill="#5d5d5d"/>
    <path d="M200 86 l-4 6 m-8 -9 l-4 6 m-8 -9 l-4 6" stroke="#5d5d5d" stroke-width="4" stroke-linecap="round"/>
    <rect x="16" y="60" width="128" height="42" rx="12" fill="#ffc400"/>
    <rect x="38" y="14" width="66" height="56" rx="12" fill="#ffc400"/>
    <rect x="46" y="22" width="50" height="34" rx="9" fill="#e8f6ff"/>
    <g class="eye"><circle cx="61" cy="39" r="8" fill="#fff" stroke="#222" stroke-width="2"/><circle cx="63" cy="40" r="4" fill="#222"/></g>
    <g class="eye"><circle cx="81" cy="39" r="8" fill="#fff" stroke="#222" stroke-width="2"/><circle cx="83" cy="40" r="4" fill="#222"/></g>
    <path d="M56 80 q16 12 32 0" stroke="#222" stroke-width="4" fill="none" stroke-linecap="round"/>
    <circle cx="44" cy="80" r="5" fill="#ff8a65" opacity=".7"/><circle cx="100" cy="80" r="5" fill="#ff8a65" opacity=".7"/>
    <rect x="8" y="102" width="144" height="30" rx="15" fill="#333"/>
    <circle cx="26" cy="117" r="9" fill="#888"/><circle cx="56" cy="117" r="6" fill="#888"/><circle cx="80" cy="117" r="6" fill="#888"/>
    <circle cx="104" cy="117" r="6" fill="#888"/><circle cx="134" cy="117" r="9" fill="#888"/>
  </svg>`;
}

function topbar(qi, onHome) {
  const el = h(`<div class="topbar"><button class="icon-btn" aria-label="Home">🏠</button>
    <div class="dots">${Array.from({ length: ROUND }, (_, i) => `<span class="${i < qi ? 'on' : ''}"></span>`).join('')}</div>
    <div style="width:56px"></div></div>`);
  el.querySelector('button').onclick = onHome || home;
  return el;
}

/* ================= screens ================= */
function start() {
  const el = h(`<div class="screen center">${digSVG()}<div class="title">Dig &amp; Read</div><button class="big-btn">▶ Play</button></div>`);
  el.querySelector('button').onclick = () => {
    initAudio(); preloadAll();
    home(true);
  };
  show(el);
}

const GAMES = [
  { id: 'find', name: 'Find the sound', ic: '🔤', fn: () => gameFind(), needWords: 0 },
  { id: 'talk', name: 'Digger talk', ic: '👂', fn: () => gameTalk(), needWords: 3 },
  { id: 'drive', name: 'Drive the word', ic: '🛣️', fn: () => gameDrive(), needWords: 2 },
  { id: 'build', name: 'Build it', ic: '🧱', fn: () => gameBuild(), needWords: 2 },
];

function home(greet) {
  roundId++;
  const n = enabledWords().length;
  const el = h(`<div class="screen">
    <div class="home-dig">${digSVG()}<div class="title">Dig &amp; Read</div></div>
    <div class="cards">${GAMES.map((g, i) => `<button class="card c${i + 1} ${n < g.needWords ? 'locked' : ''}" data-i="${i}">
      <span class="num">${i + 1}</span><span class="ic">${g.ic}</span><span class="nm">${g.name}</span></button>`).join('')}</div>
    <div class="home-bottom"><button class="garage-btn">🚧 Garage</button><button class="cog" aria-label="Grown-ups (press and hold)"><span class="ring"></span>⚙️</button></div>
  </div>`);
  el.querySelectorAll('.card').forEach(b => b.onclick = () => {
    const g = GAMES[+b.dataset.i];
    if (n < g.needWords) { wiggle(b); return; }
    g.fn();
  });
  el.querySelector('.garage-btn').onclick = () => garage();
  el.querySelector('.home-dig').onclick = () => say('phrases/hello');
  holdToOpen(el.querySelector('.cog'), parent);
  show(el);
  if (greet && !P.heard) { P.heard = true; save(); say('phrases/hello'); }
}

function holdToOpen(btn, fn) {
  let t = null;
  const on = e => { e.preventDefault(); btn.classList.add('holding'); t = setTimeout(() => { off(); fn(); }, 1500); };
  const off = () => { clearTimeout(t); btn.classList.remove('holding'); };
  btn.addEventListener('pointerdown', on); btn.addEventListener('pointerup', off);
  btn.addEventListener('pointerleave', off); btn.addEventListener('pointercancel', off);
}

/* ---------- round runner ---------- */
// Each game supplies question(qi, next). next(ok) advances; after ROUND, reward.
let roundId = 0;           // bumped when leaving a game, so late callbacks don't resume it
function runRound(question) {
  let qi = 0; const id = ++roundId;
  const next = () => { if (id !== roundId) return; qi++; if (qi >= ROUND) reward(); else question(qi, next); };
  question(qi, next);
}

/* ---------- 1. Find the sound ---------- */
function gameFind() {
  const recent = [];
  runRound((qi, next) => {
    const all = enabledGraphemes();
    // one grapheme per distinct sound (c/k/ck all make /k/)
    const bySound = {}; all.forEach(g => { (bySound[C.graphemes[g]] ||= []).push(g); });
    const target = pickWeighted(all, g => g, 'gstat', recent);
    recent.push(target); if (recent.length > 2) recent.shift();
    const others = shuffle(Object.keys(bySound).filter(s => s !== C.graphemes[target])).slice(0, 2).map(s => bySound[s][rand(bySound[s].length)]);
    const opts = shuffle([target, ...others]);
    let missed = false, done = false;
    const el = h(`<div class="screen"></div>`);
    el.appendChild(topbar(qi));
    const st = h(`<div class="stage"><button class="speak-btn">${digSVG()}🔊</button><div class="tiles">${opts.map(g => `<button class="tile" data-g="${g}">${g}</button>`).join('')}</div></div>`);
    el.appendChild(st);
    const ask = () => say('phrases/find', 150, soundOf(target));
    st.querySelector('.speak-btn').onclick = () => say(soundOf(target));
    st.querySelectorAll('.tile').forEach(t => t.onclick = async () => {
      if (done) return;
      const g = t.dataset.g;
      if (C.graphemes[g] === C.graphemes[target]) {
        done = true; t.classList.add('good'); mark('gstat', target, !missed);
        if (!missed) confetti();
        await say(soundOf(target), 250, yes(), 300); next();
      } else {
        missed = true; wiggle(t);
        await say(soundOf(g), 400, 'phrases/again', 200, soundOf(target));
      }
    });
    show(el); ask();
  });
}

/* ---------- 2. Digger talk (oral blending with letters shown) ---------- */
function gameTalk() {
  const recent = [];
  runRound((qi, next) => {
    const words = enabledWords();
    const target = pickWeighted(words, w => w.w, 'wstat', recent);
    recent.push(target.w); if (recent.length > 3) recent.shift();
    const others = shuffle(words.filter(w => w.w !== target.w && w.pic !== target.pic)).slice(0, 2);
    const opts = shuffle([target, ...others]);
    let missed = false, done = false;
    const el = h(`<div class="screen"></div>`);
    el.appendChild(topbar(qi));
    const st = h(`<div class="stage"><button class="speak-btn">${digSVG()}🔊</button>
      <div class="slots">${target.g.map(() => `<div class="slot"></div>`).join('')}</div>
      <div class="pics">${opts.map(w => `<button class="pic" data-w="${w.w}">${w.pic}</button>`).join('')}</div></div>`);
    el.appendChild(st);
    const slots = [...st.querySelectorAll('.slot')];
    const robot = async () => {
      const g = ++gen; active.forEach(s => { try { s.stop(); } catch {} });
      slots.forEach(s => { s.textContent = ''; s.classList.remove('filled', 'lit'); });
      for (let i = 0; i < target.g.length; i++) {
        if (g !== gen) return;
        slots[i].textContent = target.g[i]; slots[i].classList.add('lit');
        await play(soundOf(target.g[i])); await wait(380);
        slots[i].classList.remove('lit');
      }
    };
    st.querySelector('.speak-btn').onclick = robot;
    st.querySelectorAll('.pic').forEach(p => p.onclick = async () => {
      if (done) return;
      const w = p.dataset.w;
      if (w === target.w) {
        done = true; p.classList.add('good'); mark('wstat', target.w, !missed);
        slots.forEach(s => s.classList.add('filled'));
        if (!missed) confetti();
        await say('words/' + target.w, 350, yes(), 300); next();
      } else {
        missed = true; wiggle(p);
        await say('words/' + w, 500, 'phrases/again'); await wait(250); robot();
      }
    });
    show(el);
    (async () => { if (await say('phrases/listen', 300)) robot(); })();
  });
}

/* ---------- 3. Drive the word (blending) ---------- */
function gameDrive() {
  const recent = [];
  runRound((qi, next) => {
    const target = pickWeighted(enabledWords(), w => w.w, 'wstat', recent);
    recent.push(target.w); if (recent.length > 3) recent.shift();
    const el = h(`<div class="screen"></div>`);
    el.appendChild(topbar(qi));
    const st = h(`<div class="stage">
      <div class="crate">?</div>
      <div><div class="word">${target.g.map((g, i) => `<div class="gph ${i === 0 ? 'next' : ''}" data-i="${i}"><button class="tile">${g}</button>
        <div class="btnmark">${g.length > 1 ? '<span class="dash"></span>' : '<span class="dot"></span>'}</div></div>`).join('')}</div>
      <div class="road off"><span class="flag">🏁</span><div class="mini">${digSVG()}</div></div></div></div>`);
    el.appendChild(st);
    const gphs = [...st.querySelectorAll('.gph')];
    const road = st.querySelector('.road'), mini = st.querySelector('.mini'), crate = st.querySelector('.crate');
    const tapped = new Set();
    let phase = 'tap', missedSay = false;

    gphs.forEach((gp, i) => gp.onclick = async () => {
      const t = gp.querySelector('.tile');
      t.classList.remove('lit'); void t.offsetWidth; t.classList.add('lit');
      blip(soundOf(target.g[i]));
      setTimeout(() => t.classList.remove('lit'), 400);
      if (phase !== 'tap') return;
      tapped.add(i); gp.classList.add('done'); gp.classList.remove('next');
      const nx = gphs.find((g, j) => !tapped.has(j)); if (nx) nx.classList.add('next');
      if (tapped.size === target.g.length) {
        phase = 'drive'; road.classList.remove('off'); road.classList.add('ready');
        await wait(500); say('phrases/drive');
      }
    });

    // --- driving: drag the digger, or tap it to drive by itself
    const centres = () => { const r = road.getBoundingClientRect(); return gphs.map(g => { const b = g.getBoundingClientRect(); return b.left + b.width / 2 - r.left; }); };
    let played = new Set(), queue = Promise.resolve(), finished = false;
    const sound = i => { played.add(i); const t = gphs[i].querySelector('.tile'); t.classList.add('lit'); queue = queue.then(() => play(soundOf(target.g[i]))).then(() => t.classList.remove('lit')); };
    const maxX = () => road.clientWidth - mini.clientWidth;
    const setX = x => { mini.style.left = x + 'px'; const nose = x + mini.clientWidth * 0.75; centres().forEach((c, i) => { if (nose >= c && !played.has(i)) sound(i); }); if (x >= maxX() - 4) finish(); };
    const finish = async () => {
      if (finished) return; finished = true; road.classList.remove('ready');
      await queue; await wait(900);     // a pause so he can say the word himself first
      if (!el.isConnected) return;
      crate.textContent = target.pic; crate.classList.add('open');
      mark('wstat', target.w, true); confetti();
      await say('words/' + target.w, 400, 'words/' + target.w, 300, yes(), 400); next();
    };
    const auto = async () => {
      mini.classList.remove('dragging');
      const cs = centres();
      for (let i = 0; i < cs.length; i++) {
        if (finished || !el.isConnected) return;
        if (played.has(i)) continue;
        mini.style.left = Math.max(0, Math.min(maxX(), cs[i] - mini.clientWidth * 0.75)) + 'px';
        await wait(250); played.add(i);
        const t = gphs[i].querySelector('.tile'); t.classList.add('lit');
        await play(soundOf(target.g[i])); t.classList.remove('lit');
        await wait(120);
      }
      mini.style.left = maxX() + 'px'; await wait(250); finish();
    };
    let dragging = false, startX = 0, startLeft = 0, moved = false;
    road.addEventListener('pointerdown', e => {
      if (phase !== 'drive' || finished) { if (phase === 'tap' && !missedSay) { missedSay = true; say('phrases/tap'); } return; }
      dragging = true; moved = false; startX = e.clientX; startLeft = mini.offsetLeft;
      road.setPointerCapture(e.pointerId); mini.classList.add('dragging'); road.classList.remove('ready');
    });
    road.addEventListener('pointermove', e => {
      if (!dragging) return;
      const dx = e.clientX - startX; if (Math.abs(dx) > 8) moved = true;
      setX(Math.max(startLeft, Math.min(maxX(), startLeft + dx)));   // only forwards: left to right
    });
    const up = () => { if (!dragging) return; dragging = false; mini.classList.remove('dragging'); if (!moved) auto(); };
    road.addEventListener('pointerup', up); road.addEventListener('pointercancel', up);

    show(el);
    say('phrases/tap');
  });
}

/* ---------- 4. Build it (segmenting) ---------- */
function gameBuild() {
  const recent = [];
  runRound((qi, next) => {
    const target = pickWeighted(enabledWords(), w => w.w, 'wstat', recent);
    recent.push(target.w); if (recent.length > 3) recent.shift();
    const sounds = new Set(target.g.map(g => C.graphemes[g]));
    const extra = shuffle(enabledGraphemes().filter(g => !sounds.has(C.graphemes[g]))).slice(0, 2);
    const tiles = shuffle([...target.g.map((g, i) => ({ g, i })), ...extra.map(g => ({ g, i: -1 }))]);
    let pos = 0, misses = 0, done = false;
    const el = h(`<div class="screen"></div>`);
    el.appendChild(topbar(qi));
    const st = h(`<div class="stage"><button class="pic">${target.pic}</button>
      <div class="slots">${target.g.map(() => `<div class="slot"></div>`).join('')}</div>
      <div class="tiles">${tiles.map((t, k) => `<button class="tile" data-k="${k}">${t.g}</button>`).join('')}</div></div>`);
    el.appendChild(st);
    const slots = [...st.querySelectorAll('.slot')];
    const tileEls = [...st.querySelectorAll('.tile')];
    const ask = () => say('phrases/build', 150, 'words/' + target.w);
    const stretch = async () => {   // say the word, then its sounds slowly
      if (!(await say('words/' + target.w, 500))) return;
      for (const g of target.g) { if (!(await say(soundOf(g), 300))) return; }
    };
    st.querySelector('.pic').onclick = stretch;
    tileEls.forEach(te => te.onclick = async () => {
      if (done) return;
      const t = tiles[+te.dataset.k];
      blip(soundOf(t.g));
      if (t.g === target.g[pos]) {
        te.classList.add('used'); tileEls.forEach(x => x.classList.remove('hint'));
        slots[pos].textContent = t.g; slots[pos].classList.add('filled'); pos++;
        if (pos === target.g.length) {
          done = true; mark('wstat', target.w, misses === 0); await wait(500);
          for (const s of slots) { if (!el.isConnected) return; s.classList.add('lit'); await play(soundOf(target.g[slots.indexOf(s)])); s.classList.remove('lit'); await wait(120); }
          await wait(250); if (misses === 0) confetti();
          await say('words/' + target.w, 350, yes(), 300); next();
        }
      } else {
        misses++; wiggle(te);
        await wait(450);
        if (misses >= 2) {   // help: pulse the right tile and say the sound we need
          const right = tileEls.find(x => !x.classList.contains('used') && tiles[+x.dataset.k].g === target.g[pos]);
          right && right.classList.add('hint');
          say(soundOf(target.g[pos]));
        } else say('phrases/again');
      }
    });
    show(el); ask();
  });
}

/* ---------- reward + garage ---------- */
function reward() {
  P.rounds++;
  const owned = Object.keys(P.garage).map(Number);
  const free = C.vehicles.map((_, i) => i).filter(i => !owned.includes(i));
  const vi = free.length ? free[0] : rand(C.vehicles.length);
  P.garage[vi] = (P.garage[vi] || 0) + 1; save();
  const el = h(`<div class="screen center"><div class="reward-veh">${C.vehicles[vi]}</div>
    <div class="title">Hooray!</div>
    <div class="reward-row"><button class="big-btn alt" data-a="home">🏠</button><button class="big-btn alt" data-a="garage">🚧 Garage</button></div></div>`);
  el.querySelector('[data-a=home]').onclick = () => home();
  el.querySelector('[data-a=garage]').onclick = () => garage(vi);
  show(el); confetti(); setTimeout(confetti, 700);
  say(1200, 'phrases/reward');
}

function garage(fresh) {
  roundId++;
  const el = h(`<div class="screen"><div class="topbar"><button class="icon-btn">🏠</button><div class="title" style="font-size:2rem;margin:0">Garage</div><div style="width:56px"></div></div>
    <div class="garage">${C.vehicles.map((v, i) => `<div class="bay ${P.garage[i] ? 'got' : ''} ${i === fresh ? 'bounce' : ''}" data-i="${i}">${P.garage[i] ? v + (P.garage[i] > 1 ? `<span class="n">${P.garage[i]}</span>` : '') : ''}</div>`).join('')}</div></div>`);
  el.querySelector('.icon-btn').onclick = () => home();
  el.querySelectorAll('.bay.got').forEach(b => b.onclick = () => { b.classList.remove('bounce'); void b.offsetWidth; b.classList.add('bounce'); });
  show(el);
}

/* ---------- grown-ups screen ---------- */
function parent() {
  roundId++;
  const stat = g => { const s = P.gstat[g]; if (!s) return ''; const t = s.ok + s.miss; const r = s.ok / t; return r >= .8 && t >= 3 ? 'g' : r >= .5 ? 'a' : 'r'; };
  const wordsRead = Object.values(P.wstat).reduce((a, s) => a + s.ok, 0);
  const el = h(`<div class="screen"><div class="topbar"><button class="icon-btn">🏠</button><div style="font-family:system-ui;font-size:1.3rem">Grown-ups</div><div style="width:56px"></div></div>
    <div class="parent">
      <h2>Letter sets in play</h2>
      <p>Sets follow the classic Letters and Sounds order (most school phonics programmes teach the sounds in a similar order). Tick the sounds he knows, plus the next set. The word games use words made only from ticked sounds.</p>
      ${C.sets.map(s => `<label class="setrow"><input type="checkbox" data-id="${s.id}" ${P.sets.includes(s.id) ? 'checked' : ''}>
        <span class="gs">${s.graphemes.join(' ')}</span><span class="wc">Set ${s.id}</span></label>`).join('')}
      <p id="wcount"></p>
      <h2>How he's doing (Find the sound)</h2>
      <p>Green = solid, amber = getting there, pink = needs practice. Tap a letter to hear its sound.</p>
      <div class="stat-grid">${Object.keys(C.graphemes).map(g => { const s = P.gstat[g]; return `<button class="stat ${stat(g)}" data-g="${g}">${g}<small>${s ? s.ok + '/' + (s.ok + s.miss) : '–'}</small></button>`; }).join('')}</div>
      <p>Words read or built correctly: <b>${wordsRead}</b> · Rounds finished: <b>${P.rounds}</b></p>
      <h2>Tips</h2>
      <ul>
        <li><b>Use pure sounds:</b> say "mmm", not "muh", and "sss", not "suh". The extra "uh" stops sounds blending into words.</li>
        <li><b>Little and often:</b> one or two rounds a day (about 5 minutes) is plenty at this age. Stop while he's still enjoying it.</li>
        <li><b>Play next to him:</b> in <i>Drive the word</i>, the digger pauses before saying the word. Ask "what's the word?" and let him blend it first.</li>
        <li><b>Suggested order:</b> games 1 → 2 → 3 → 4. Build it (spelling by sounds) is the hardest, so save it until blending feels easy.</li>
        <li><b>Silent switch:</b> if there's no sound, check the iPhone's volume and the silent switch.</li>
      </ul>
      <h2>Reset</h2>
      <button class="danger">Reset all progress</button>
    </div></div>`);
  const upd = () => { el.querySelector('#wcount').textContent = `${enabledWords().length} words available with these sets.`; };
  el.querySelector('.icon-btn').onclick = () => home();
  el.querySelectorAll('input[type=checkbox]').forEach(cb => cb.onchange = () => {
    const id = +cb.dataset.id;
    P.sets = cb.checked ? [...new Set([...P.sets, id])].sort() : P.sets.filter(x => x !== id);
    if (!P.sets.length) { P.sets = [1]; el.querySelector('input[data-id="1"]').checked = true; }
    save(); upd();
  });
  el.querySelectorAll('.stat').forEach(b => b.onclick = () => blip(soundOf(b.dataset.g)));
  el.querySelector('.danger').onclick = () => {
    if (confirm('Reset all progress, including the garage?')) { localStorage.removeItem(STORE); P = loadProgress(); parent(); }
  };
  show(el); upd();
}

/* ================= boot ================= */
(async function boot() {
  P = loadProgress();
  C = await fetch('content.json').then(r => r.json());
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx) ctx.resume(); });
  start();
})();
