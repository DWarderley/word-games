/* Dig & Read — a phonics game for pre-schoolers (UK English, synthetic phonics). */
'use strict';

const APP_VERSION = 13;    // shown bottom-left; bump with tools/bump_version.py (keeps sw.js in step)
const ROUND = 5;            // questions per free-play round
const STORE = 'digread.v1';

const SCRIPT_URL = document.currentScript.src;
let C = null;               // content.json
let P = null;               // saved progress
const app = document.getElementById('app');

/* ================= progress ================= */
function loadProgress() {
  const def = { sets: [1, 2, 3], gstat: {}, wstat: {}, garage: {}, rounds: 0, heard: false, levels: {}, cstat: {}, won: {} };
  try { return Object.assign(def, JSON.parse(localStorage.getItem(STORE)) || {}); } catch { return def; }
}
function save() { localStorage.setItem(STORE, JSON.stringify(P)); }
function mark(table, key, ok) {
  const s = P[table][key] || (P[table][key] = { ok: 0, miss: 0 });
  ok ? s.ok++ : s.miss++;
  save();
}

/* ================= content helpers ================= */
// LV is the level being played (null in free play): it decides which sounds and words are in play.
let LV = null;
const enabledGraphemes = () => LV ? LV.g : C.sets.filter(s => P.sets.includes(s.id)).flatMap(s => s.graphemes);
const picWords = () => C.words.filter(w => w.pic && !w.tricky);
const enabledWords = () => { const g = new Set(enabledGraphemes()); return picWords().filter(w => w.g.every(x => g.has(x))); };
// words to build from their sounds: any he can sound out with three or more sounds, picture or not (has: its s says /z/)
const spellWords = () => decodable().filter(w => w.g.length >= 3 && w.spell !== false);
const wordOf = w => C.words.find(x => x.w === w);
const shown = w => w.t || w.w;
// a word's picture: a photo where an emoji would be unclear (credits on the grown-ups screen), otherwise the emoji
const picOf = w => w.img ? `<img class="wimg" src="${w.img}" alt="" draggable="false">` : w.pic;
const soundOf = g => 'sounds/' + C.graphemes[g];
const rand = n => Math.floor(Math.random() * n);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const yes = () => 'phrases/yes' + (1 + rand(4));

// Weighted pick: things he finds harder come up more often; avoid the last few picks.
function pickWeighted(items, key, table, recent) {
  const pool = items.filter(i => !recent.includes(key(i)));
  const list = pool.length ? pool : items;
  // in a level, this level's new things come up three times as often (older ones still appear, to keep them fresh)
  const focus = i => LV && (table === 'wstat' ? LV.focusW(i) : LV.focusG.includes(i)) ? 3 : 1;
  const weights = list.map(i => { const s = P[table][key(i)] || { ok: 0, miss: 0 }; return (1 + s.miss * 2 + (s.ok === 0 ? 1 : 0) - Math.min(s.ok, 6) * 0.1) * focus(i); });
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
  const keys = [...Object.keys(C.sounds).map(s => 'sounds/' + s), ...C.words.map(w => 'words/' + w.w), ...Object.keys(C.phrases).map(p => 'phrases/' + p), ...(C.sfx || []).map(s => s.key)];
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
// a vehicle's horn (real recordings, listed in content.json sfx): each vehicle always has the same one
const honk = i => C.sfx?.length && blip(C.sfx[Math.abs(i) % C.sfx.length].key);

/* ================= UI helpers ================= */
// iPhone: a long press would select text or open the copy menu, which can cover the buttons.
// Block it everywhere. The 3D scenes use pointer events, so stopping the touch's default there is safe.
document.addEventListener('selectstart', e => e.preventDefault());
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('selectionchange', () => { const s = getSelection(); if (s && s.rangeCount && !s.isCollapsed) s.removeAllRanges(); });
document.addEventListener('touchstart', e => { if (e.target.tagName === 'CANVAS') e.preventDefault(); }, { passive: false });
function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
let leave = null;          // cleanup for the current screen (3D scenes)
function show(el) { stopAll(); if (leave) { try { leave(); } catch {} leave = null; } app.innerHTML = ''; app.appendChild(el); window.scrollTo(0, 0); }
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
  const el = h(`<div class="topbar"><button class="icon-btn" aria-label="Home">${LV ? '🏁' : '🏠'}</button>
    <div class="dots">${Array.from({ length: roundLen }, (_, i) => `<span class="${i < qi ? 'on' : ''}"></span>`).join('')}</div>
    <div class="turbo" aria-label="Turbo">${[0, 1, 2].map(k => `<i class="${k < RS.streak % 3 ? 'on' : ''}">🔥</i>`).join('')}</div></div>`);
  el.querySelector('button').onclick = onHome || exitTo;
  return el;
}

/* ================= screens ================= */
function start() {
  const el = h(`<div class="screen center">${digSVG()}<div class="title">Dig &amp; Read</div><button class="big-btn">▶ Play</button></div>`);
  el.querySelector('button').onclick = () => {
    initAudio(); preloadAll();
    map(-1, true);
  };
  show(el);
}

const GAMES = [
  { id: 'find', name: 'Find the sound', ic: '🔤', fn: () => freePlay(makeFind), needWords: 0 },
  { id: 'talk', name: 'Digger talk', ic: '👂', fn: () => freePlay(makeTalk), needWords: 3 },
  { id: 'drive', name: 'Drive the word', ic: '🛣️', fn: () => freePlay(makeDrive), needWords: 2 },
  { id: 'build', name: 'Build it', ic: '🧱', fn: () => freePlay(makeBuild), needWords: 0 },
  { id: 'case', name: 'Big and little', ic: '🔠', fn: () => freePlay(makeCase), needWords: 0 },
  { id: 'hear', name: 'Which one?', ic: '🔊', fn: () => freePlay(makeHear), needWords: 0 },
];

// Free play: the games with the grown-ups' letter sets, outside the race track.
function home() {
  roundId++; LV = null;
  const n = enabledWords().length;
  const el = h(`<div class="screen">
    <div class="home-dig">${digSVG()}<div class="title">Dig &amp; Read</div></div>
    <div class="cards">${GAMES.map((g, i) => `<button class="card c${i + 1} ${n < g.needWords ? 'locked' : ''}" data-i="${i}">
      <span class="num">${i + 1}</span><span class="ic">${g.ic}</span><span class="nm">${g.name}</span></button>`).join('')}</div>
    <div class="home-bottom"><button class="garage-btn" data-a="map">🏁 Race track</button><button class="garage-btn">🚧 Garage</button></div>
  </div>`);
  el.querySelectorAll('.card').forEach(b => b.onclick = () => {
    const g = GAMES[+b.dataset.i];
    if (n < g.needWords) { wiggle(b); return; }
    g.fn();
  });
  el.querySelector('.garage-btn:not([data-a])').onclick = () => garage();
  el.querySelector('[data-a=map]').onclick = () => map();
  el.querySelector('.home-dig').onclick = () => say('phrases/hello');
  show(el);
}

function holdToOpen(btn, fn) {
  let t = null;
  const on = e => { e.preventDefault(); btn.classList.add('holding'); t = setTimeout(() => { off(); fn(); }, 1500); };
  const off = () => { clearTimeout(t); btn.classList.remove('holding'); };
  btn.addEventListener('pointerdown', on); btn.addEventListener('pointerup', off);
  btn.addEventListener('pointerleave', off); btn.addEventListener('pointercancel', off);
}

/* ---------- round runner ---------- */
// A round is a list of questions, each a function (qi, next). next() moves on; at the end onEnd(stars).
//
// How the games keep him thinking instead of mashing, without ever telling him off:
//  1. Listen first: the answers stay dimmed and can't be tapped until Dig has finished asking.
//  2. Only a right answer at the first try fills a dot. A wrong one gets a short lesson (Dig says what he picked,
//     then shows and says the right one), then the same question comes back with two choices for him to get
//     right himself. That doesn't fill a dot either: a fresh question follows.
//  3. Whatever he missed comes back two questions later (and more often after that, through pickWeighted).
//  4. Two misses in a row: Dig says "Let's slow down" and questions have two choices until he gets one right.
//  5. Three right in a row fills the turbo meter: Turbo boost!
//  6. Stars count first-try answers, and a level's vehicle needs two stars (see levelDone).
// So mashing is slow and dull, and careful play is quick and exciting. A round that goes badly still ends
// after a while (MAX_EXTRA), so he's never stuck in it.
let roundId = 0;           // bumped when leaving a game, so late callbacks don't resume it
let roundLen = ROUND, roundMiss = 0, exitTo = () => map();
const RS = { streak: 0, missRow: 0, extra: 0 };   // this round: right in a row, missed in a row, extra questions
const MAX_EXTRA = 12;
function runRound(qs, onEnd) {
  let qi = 0; const id = ++roundId; roundLen = qs.length; roundMiss = 0;
  Object.assign(RS, { streak: 0, missRow: 0, extra: 0 });
  const next = async (ok = true) => {
    if (id !== roundId) return;
    if (ok) qi++;
    else if (++RS.extra > MAX_EXTRA) qi = qs.length;
    if (qi >= qs.length) return onEnd(starsFor(roundMiss));
    if (!ok && RS.missRow === 2) { await say(300, 'phrases/slow', 300); if (id !== roundId) return; }
    qs[qi](qi, next);
  };
  qs[0](qi, next);
}
// questions missed at the first try: 0–1 → 3 stars, 2–3 → 2, more → 1 (always at least one)
const starsFor = m => m <= 1 ? 3 : m <= 3 ? 2 : 1;
function freePlay(make) {
  LV = null; exitTo = home;
  const q = make(); runRound(Array(ROUND).fill(q), stars => doneScreen({ stars }));
}
// how many choices: two on a second go, or while he's struggling
const nOpts = retry => retry || RS.missRow >= 2 ? 2 : 3;
// a question's screen with its top bar
function qScreen(qi) { const el = h(`<div class="screen"></div>`); el.appendChild(topbar(qi)); return el; }
// The answers (.answers inside st) stay dimmed until Dig has finished asking (p resolves).
function listenFirst(st, p) {
  st.classList.add('waiting');
  const open = () => st.classList.remove('waiting');
  Promise.resolve(p).then(open, open); setTimeout(open, 15000);
}
// Missed things come back two questions later.
function dueList() {
  const d = [];
  return {
    add(key) { if (!d.some(x => x.key === key)) d.push({ key, n: 2 }); },
    take(items, key) {
      d.forEach(x => x.n--);
      const i = d.findIndex(x => x.n <= 0 && items.some(it => key(it) === x.key));
      if (i < 0) return null;
      const k = d.splice(i, 1)[0].key; return items.find(it => key(it) === k);
    },
  };
}
// Score the first answer to a question (second goes don't count): his stats, the missed list, stars, turbo.
// Returns true when this answer fills the turbo meter.
function judge(ok, el, retry, table, key, due) {
  if (retry) return false;
  if (table) mark(table, key, ok);
  if (!ok && due) due.add(key);
  if (ok) { RS.streak++; RS.missRow = 0; } else { RS.streak = 0; RS.missRow++; roundMiss++; }
  const lit = ok ? (RS.streak % 3 || 3) : 0;
  el.querySelectorAll('.turbo i').forEach((p, k) => p.classList.toggle('on', k < lit));
  return ok && RS.streak % 3 === 0;
}
// after a right answer (Dig has praised it): turbo if earned, then the next question
async function finishQ(el, boost, next, retry) {
  if (!el.isConnected) return;
  if (boost) await turbo();
  if (el.isConnected) next(!retry);
}
// A wrong answer: wiggle it, then glow the right one while Dig says the lines. True if still on screen.
async function teach(el, picked, right, lines) {
  wiggle(picked); await wait(350);
  if (!el.isConnected) return false;
  right && right.classList.add('show');
  await say(...lines, 700);
  return el.isConnected;
}
// Ask the same question again (two choices), unless the round has run long.
function redo(q, qi, next, force) {
  if (RS.extra >= MAX_EXTRA) return next(false);
  RS.extra++; q(qi, next, force);
  // a quiet sign that this is the same one again: a 🔁 badge, and the empty slots tinted
  const st = document.querySelector('#app .stage');
  if (st) { st.classList.add('again'); st.insertAdjacentHTML('afterbegin', '<div class="again-badge" aria-label="Same one again">🔁</div>'); }
}
async function turbo() {
  const fx = h(`<div class="turbo-fx"><div class="tf-dig">${digSVG()}<span class="tf-fire">🔥</span></div><div class="tf-txt">TURBO!</div></div>`);
  document.body.appendChild(fx); setTimeout(() => fx.remove(), 3000);
  await say('phrases/turbo'); await wait(500); fx.remove();
}
// words that look most like the target (cat: cap, hat, can), with a little randomness
function closeness(a, b) {   // same letters in the same places count most
  if (a.g.length === b.g.length) return a.g.filter((x, i) => b.g[i] === x).length + 0.5;
  return a.g.filter(x => b.g.includes(x)).length * 0.5;
}
const closeOthers = (target, pool, n) => pool.filter(w => w.w !== target.w)
  .map(w => ({ w, s: closeness(target, w) + Math.random() * 0.9 })).sort((a, b) => b.s - a.s).slice(0, n).map(o => o.w);

/* ---------- 1. Find the sound ---------- */
function makeFind() {
  const recent = [], due = dueList();
  const q = (qi, next, force) => {
    const all = enabledGraphemes(), retry = !!force;
    // one grapheme per distinct sound (c/k/ck all make /k/)
    const bySound = {}; all.forEach(g => { (bySound[C.graphemes[g]] ||= []).push(g); });
    const target = force?.target ?? due.take(all, g => g) ?? pickWeighted(all, g => g, 'gstat', recent);
    if (!retry) { recent.push(target); if (recent.length > 2) recent.shift(); }
    const others = shuffle(Object.keys(bySound).filter(s => s !== C.graphemes[target])).slice(0, nOpts(retry) - 1).map(s => bySound[s][rand(bySound[s].length)]);
    const opts = shuffle([target, ...others]);
    let done = false;
    const el = qScreen(qi);
    const st = h(`<div class="stage"><button class="speak-btn">${digSVG()}🔊</button><div class="tiles answers">${opts.map(g => `<button class="tile" data-g="${g}">${g}</button>`).join('')}</div></div>`);
    el.appendChild(st);
    st.querySelector('.speak-btn').onclick = () => say(soundOf(target));
    st.querySelectorAll('.tile').forEach(t => t.onclick = async () => {
      if (done) return; done = true;
      const g = t.dataset.g, ok = C.graphemes[g] === C.graphemes[target];
      const boost = judge(ok, el, retry, 'gstat', target, due);
      if (ok) {
        t.classList.add('good'); confetti();
        await say(soundOf(target), 250, yes(), 300); finishQ(el, boost, next, retry);
      } else {
        const right = [...st.querySelectorAll('.tile')].find(x => C.graphemes[x.dataset.g] === C.graphemes[target]);
        if (await teach(el, t, right, [soundOf(g), 500, soundOf(target), 400, soundOf(target)])) redo(q, qi, next, { target });
      }
    });
    show(el);
    listenFirst(st, say(...(retry ? ['phrases/again', 300] : ['phrases/find', 150]), soundOf(target)));
  };
  return q;
}

/* ---------- 2. Digger talk (oral blending with letters shown) ---------- */
function makeTalk() {
  const recent = [], due = dueList();
  const q = (qi, next, force) => {
    const words = enabledWords(), retry = !!force;
    const target = force?.target ?? due.take(words, w => w.w) ?? pickWeighted(words, w => w.w, 'wstat', recent);
    if (!retry) { recent.push(target.w); if (recent.length > 3) recent.shift(); }
    // close words (cat: cap, hat) so he has to listen to every sound
    const opts = shuffle([target, ...closeOthers(target, words.filter(w => w.pic !== target.pic), nOpts(retry) - 1)]);
    let done = false;
    const el = qScreen(qi);
    const st = h(`<div class="stage"><button class="speak-btn">${digSVG()}🔊</button>
      <div class="slots">${target.g.map(() => `<div class="slot"></div>`).join('')}</div>
      <div class="pics answers">${opts.map(w => `<button class="pic" data-w="${w.w}">${picOf(w)}</button>`).join('')}</div></div>`);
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
      if (done) return; done = true;
      const w = p.dataset.w, ok = w === target.w;
      const boost = judge(ok, el, retry, 'wstat', target.w, due);
      slots.forEach((s, i) => { s.textContent = target.g[i]; s.classList.add('filled'); });
      if (ok) {
        p.classList.add('good'); confetti();
        await say('words/' + target.w, 350, yes(), 300); finishQ(el, boost, next, retry);
      } else if (await teach(el, p, st.querySelector(`.pic[data-w="${target.w}"]`), ['words/' + w, 500, 'words/' + target.w])) redo(q, qi, next, { target });
    });
    show(el);
    listenFirst(st, (async () => { if (await say(retry ? 'phrases/again' : 'phrases/listen', 300)) await robot(); })());
  };
  return q;
}

/* ---------- 3. Drive the word (blending) ---------- */
// Tap each letter's sound, drive Dig along to blend them, then "Which one did you read?": he picks the picture.
// Dig never says the word first, so he has to blend it himself.
function makeDrive() {
  const recent = [], due = dueList();
  const q = (qi, next, force) => {
    const words = enabledWords(), retry = !!force;
    const target = force?.target ?? due.take(words, w => w.w) ?? pickWeighted(words, w => w.w, 'wstat', recent);
    if (!retry) { recent.push(target.w); if (recent.length > 3) recent.shift(); }
    const opts = shuffle([target, ...closeOthers(target, words.filter(w => w.pic !== target.pic), nOpts(retry) - 1)]);
    const el = qScreen(qi);
    const st = h(`<div class="stage">
      <div class="crate">?</div>
      <div><div class="word">${target.g.map((g, i) => `<div class="gph ${i === 0 ? 'next' : ''}" data-i="${i}"><button class="tile">${g}</button>
        <div class="btnmark">${g.length > 1 ? '<span class="dash"></span>' : '<span class="dot"></span>'}</div></div>`).join('')}</div>
      <div class="road off"><span class="flag">🏁</span><div class="mini">${digSVG()}</div></div></div>
      <div class="pics answers hide">${opts.map(w => `<button class="pic" data-w="${w.w}">${picOf(w)}</button>`).join('')}</div></div>`);
    el.appendChild(st);
    const gphs = [...st.querySelectorAll('.gph')];
    const road = st.querySelector('.road'), mini = st.querySelector('.mini'), crate = st.querySelector('.crate'), picsEl = st.querySelector('.pics');
    const tapped = new Set();
    let phase = 'tap', missedSay = false, done = false;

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
    // at the flag: a pause so he can say the word himself, then he shows which word it was
    const finish = async () => {
      if (finished) return; finished = true; road.classList.remove('ready');
      await queue; await wait(900);
      if (!el.isConnected) return;
      phase = 'pick'; road.classList.add('hide'); picsEl.classList.remove('hide');
      listenFirst(st, say('phrases/whichread'));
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

    picsEl.querySelectorAll('.pic').forEach(p => p.onclick = async () => {
      if (done) return; done = true;
      const w = p.dataset.w, ok = w === target.w;
      const boost = judge(ok, el, retry, 'wstat', target.w, due);
      if (ok) {
        p.classList.add('good'); crate.innerHTML = picOf(target); crate.classList.add('open'); confetti();
        await say('words/' + target.w, 400, 'words/' + target.w, 300, yes(), 400); finishQ(el, boost, next, retry);
      } else {
        // blend it for him: each sound, then the word
        const lines = ['words/' + w, 600];
        target.g.forEach(g => lines.push(soundOf(g), 200));
        lines.push(300, 'words/' + target.w);
        if (await teach(el, p, picsEl.querySelector(`.pic[data-w="${target.w}"]`), lines)) redo(q, qi, next, { target });
      }
    });

    show(el);
    say(...(retry ? ['phrases/again', 300] : []), 'phrases/tap');
  };
  return q;
}

/* ---------- 4. Build it (segmenting) ---------- */
function makeBuild() {
  const recent = [], due = dueList();
  const q = (qi, next, force) => {
    const words = spellWords(), retry = !!force;
    const target = force?.target ?? due.take(words, w => w.w) ?? pickWeighted(words, w => w.w, 'wstat', recent);
    if (!retry) { recent.push(target.w); if (recent.length > 3) recent.shift(); }
    const sounds = new Set(target.g.map(g => C.graphemes[g]));
    const extra = shuffle(enabledGraphemes().filter(g => !sounds.has(C.graphemes[g]))).slice(0, 2);
    const tiles = shuffle([...target.g.map((g, i) => ({ g, i })), ...extra.map(g => ({ g, i: -1 }))]);
    let pos = 0, misses = 0, done = false;
    const el = qScreen(qi);
    const st = h(`<div class="stage"><button class="pic">${target.pic ? picOf(target) : '🔊'}</button>
      <div class="slots">${target.g.map(() => `<div class="slot"></div>`).join('')}</div>
      <div class="tiles answers">${tiles.map((t, k) => `<button class="tile" data-k="${k}">${t.g}</button>`).join('')}</div></div>`);
    el.appendChild(st);
    const slots = [...st.querySelectorAll('.slot')];
    const tileEls = [...st.querySelectorAll('.tile')];
    // replay says only the word: working out its sounds is his job (a wrong tile gets a hint instead)
    st.querySelector('.pic').onclick = () => say('words/' + target.w);
    tileEls.forEach(te => te.onclick = async () => {
      if (done) return;
      const t = tiles[+te.dataset.k];
      blip(soundOf(t.g));
      if (t.g === target.g[pos]) {
        te.classList.add('used'); tileEls.forEach(x => x.classList.remove('hint'));
        slots[pos].textContent = t.g; slots[pos].classList.add('filled'); pos++;
        if (pos === target.g.length) {
          done = true;
          const boost = misses ? false : judge(true, el, retry, 'wstat', target.w, due);
          await wait(500);
          for (const s of slots) { if (!el.isConnected) return; s.classList.add('lit'); await play(soundOf(target.g[slots.indexOf(s)])); s.classList.remove('lit'); await wait(120); }
          await wait(250);
          if (misses) {   // he had help: now the same word again, by himself
            await say('words/' + target.w, 700);
            if (el.isConnected) redo(q, qi, next, { target });
          } else { confetti(); await say('words/' + target.w, 350, yes(), 300); finishQ(el, boost, next, retry); }
        }
      } else {
        // wrong tile: a pause (so mashing does nothing), then pulse the right tile and say the sound we need
        if (!misses++) judge(false, el, retry, 'wstat', target.w, due);
        wiggle(te); done = true;
        await wait(450);
        const right = tileEls.find(x => !x.classList.contains('used') && tiles[+x.dataset.k].g === target.g[pos]);
        right && right.classList.add('hint');
        await say(soundOf(target.g[pos]), 300); done = false;
      }
    });
    show(el);
    listenFirst(st, say(...(retry ? ['phrases/again', 300] : []), 'phrases/build', 150, 'words/' + target.w));
  };
  return q;
}

/* ---------- 5. Meet a new sound ---------- */
// Dig says the letter's sound twice; he taps the letter twice, saying it back.
function makeMeet(g) {
  return (qi, next) => {
    let taps = 0, ready = false;
    const el = qScreen(qi);
    const st = h(`<div class="stage"><div class="meet-dig">${digSVG('small')}</div><button class="tile huge">${g}</button><div class="tap-hint">👆</div></div>`);
    el.appendChild(st);
    const tile = st.querySelector('.tile');
    tile.onclick = async () => {
      tile.classList.remove('lit'); void tile.offsetWidth; tile.classList.add('lit');
      blip(soundOf(g));
      if (!ready) return;
      if (++taps === 2) { ready = false; st.querySelector('.tap-hint').remove(); confetti(); await wait(700); await say(yes(), 300); next(); }
    };
    show(el);
    (async () => {
      if (!(await say('phrases/meet', 250, soundOf(g), 600, soundOf(g), 500, 'phrases/yourturn'))) return;
      ready = true; st.querySelector('.tap-hint').classList.add('on');
    })();
  };
}

/* ---------- 6. Tricky words ---------- */
// Words he can't sound out yet: meet each one whole, then find it among others.
function makeMeetTricky(w) {
  return (qi, next) => {
    let taps = 0, ready = false;
    const el = qScreen(qi);
    const st = h(`<div class="stage"><div class="meet-dig">${digSVG('small')}</div><button class="tile huge word-tile tricky">${shown(wordOf(w))}</button><div class="tap-hint">👆</div></div>`);
    el.appendChild(st);
    const tile = st.querySelector('.tile');
    tile.onclick = async () => {
      tile.classList.remove('lit'); void tile.offsetWidth; tile.classList.add('lit');
      blip('words/' + w);
      if (!ready) return;
      if (++taps === 2) { ready = false; st.querySelector('.tap-hint').remove(); confetti(); await wait(700); await say(yes(), 300); next(); }
    };
    show(el);
    (async () => {
      if (!(await say('phrases/tricky', 300, 'words/' + w, 600, 'words/' + w, 500, 'phrases/yourturn'))) return;
      ready = true; st.querySelector('.tap-hint').classList.add('on');
    })();
  };
}
function makeFindWord(targets, others) {
  const recent = [], due = dueList();
  const q = (qi, next, force) => {
    const retry = !!force, pool = targets.filter(t => !recent.includes(t));
    const target = force?.target ?? due.take(targets, t => t) ?? (pool.length ? pool : targets)[rand(pool.length || targets.length)];
    if (!retry) { recent.push(target); if (recent.length > Math.max(1, targets.length - 1)) recent.shift(); }
    const opts = shuffle([target, ...shuffle(others.filter(o => o !== target)).slice(0, nOpts(retry) - 1)]);
    let done = false;
    const el = qScreen(qi);
    const st = h(`<div class="stage"><button class="speak-btn">${digSVG()}🔊</button><div class="tiles answers">${opts.map(w => `<button class="tile word-tile ${wordOf(w).tricky ? 'tricky' : ''}" data-w="${w}">${shown(wordOf(w))}</button>`).join('')}</div></div>`);
    el.appendChild(st);
    st.querySelector('.speak-btn').onclick = () => say('words/' + target);
    st.querySelectorAll('.tile').forEach(t => t.onclick = async () => {
      if (done) return; done = true;
      const ok = t.dataset.w === target;
      const boost = judge(ok, el, retry, null, target, due);
      if (ok) {
        t.classList.add('good'); confetti();
        await say('words/' + target, 250, yes(), 300); finishQ(el, boost, next, retry);
      } else if (await teach(el, t, st.querySelector(`.tile[data-w="${target}"]`), ['words/' + t.dataset.w, 500, 'words/' + target, 400, 'words/' + target])) redo(q, qi, next, { target });
    });
    show(el);
    listenFirst(st, say(...(retry ? ['phrases/again', 300] : ['phrases/find', 150]), 'words/' + target));
  };
  return q;
}

/* ---------- 7. Read a sentence ---------- */
// Tap each word in turn to blend it (tricky words are just said), Dig reads it all back, then pick the picture.
function makeSentence() {
  const recent = [];
  const q = (qi, next, force) => {
    const retry = !!force, pool = LV.sentences, fresh = pool.filter(s => !recent.includes(s.s));
    const prefer = fresh.filter(s => LV.focusS.includes(s.s));
    const from = prefer.length ? prefer : fresh.length ? fresh : pool;
    const sen = force?.target ?? from[rand(from.length)];
    if (!retry) { recent.push(sen.s); if (recent.length > 2) recent.shift(); }
    const words = sen.s.split(' ').map(wordOf);
    const others = LV.sentences.filter(s => s.pic !== sen.pic);
    const wrong = shuffle(others.length ? others : C.sentences.filter(s => s.pic !== sen.pic))[0];
    const pics = shuffle([sen, wrong]);
    let pos = 0, busy = false, done = false;
    const el = qScreen(qi);
    const st = h(`<div class="stage"><div class="sentence">${words.map((w, i) => `<button class="sw ${w.tricky ? 'tricky' : ''} ${i === 0 ? 'next' : ''}" data-i="${i}">${w.tricky ? shown(w) : w.g.map(g => `<span>${g}</span>`).join('')}</button>`).join('')}</div>
      <button class="speak-btn hide">${digSVG()}🔊</button>
      <div class="pics answers hide">${pics.map((s, k) => `<button class="pic scene" data-k="${k}">${s.pic}</button>`).join('')}</div></div>`);
    el.appendChild(st);
    const sws = [...st.querySelectorAll('.sw')], picsEl = st.querySelector('.pics'), speak = st.querySelector('.speak-btn');
    const readWord = async i => {
      const w = words[i], b = sws[i];
      if (!w.tricky) for (const [k, sp] of [...b.querySelectorAll('span')].entries()) {
        if (!el.isConnected) return; sp.classList.add('lit'); await play(soundOf(w.g[k])); sp.classList.remove('lit'); await wait(140);
      }
      b.classList.add('lit'); await play('words/' + w.w); b.classList.remove('lit');
    };
    const readAll = async () => {
      const g = ++gen;
      for (let i = 0; i < words.length; i++) { if (g !== gen || !el.isConnected) return false; sws[i].classList.add('lit'); await play('words/' + words[i].w); sws[i].classList.remove('lit'); await wait(90); }
      return true;
    };
    sws.forEach((b, i) => b.onclick = async () => {
      if (busy) return;
      if (i !== pos) { if (i < pos) { busy = true; await readWord(i); busy = false; } else wiggle(sws[pos]); return; }
      busy = true; await readWord(i); busy = false;
      b.classList.remove('next'); b.classList.add('done'); pos++;
      if (pos < words.length) { sws[pos].classList.add('next'); return; }
      await wait(400); if (!(await readAll())) return;
      speak.classList.remove('hide'); picsEl.classList.remove('hide');
      listenFirst(st, say(250, 'phrases/picture'));
    });
    speak.onclick = () => readAll();
    st.querySelectorAll('.pic').forEach(b => b.onclick = async () => {
      if (done) return; done = true;
      const ok = pics[+b.dataset.k] === sen;
      const boost = judge(ok, el, retry, null, null, null);
      if (ok) {
        b.classList.add('good'); confetti();
        await say(yes(), 300); finishQ(el, boost, next, retry);
      } else {
        wiggle(b); await wait(350);
        st.querySelector(`.pic[data-k="${pics.indexOf(sen)}"]`).classList.add('show');
        await readAll(); await wait(700);
        if (el.isConnected) redo(q, qi, next, { target: sen });
      }
    });
    show(el); say(...(retry ? ['phrases/again', 300] : []), 'phrases/sentence');
  };
  return q;
}

/* ---------- 8. Big and little letters ---------- */
// Capitals: match a big letter to its little one (and back), and find a big letter by its sound,
// because a capital makes the same sound. Only single letters (and qu): ck, ff, ll, ss and zz never start a word.
const caseable = g => g.length === 1 || g === 'qu';
const big = g => g === 'qu' ? 'Qu' : g.toUpperCase();
function makeCase() {
  const recent = [], due = dueList(); let turn = rand(3);
  const q = (qi, next, force) => {
    const all = enabledGraphemes().filter(caseable), retry = !!force;
    const target = force?.target ?? due.take(all, g => g) ?? pickWeighted(all, g => g, 'cstat', recent);
    if (!retry) { recent.push(target); if (recent.length > 2) recent.shift(); }
    const mode = force?.mode ?? ['toLittle', 'toBig', 'soundBig'][turn++ % 3];
    const others = shuffle(all.filter(g => C.graphemes[g] !== C.graphemes[target])).slice(0, nOpts(retry) - 1);
    const opts = shuffle([target, ...others]), upOpts = mode !== 'toLittle';
    let done = false;
    const el = qScreen(qi);
    const top = mode === 'soundBig' ? `<button class="speak-btn">${digSVG()}🔊</button>`
      : `<div class="case-pair"><button class="tile huge given">${mode === 'toLittle' ? big(target) : target}</button><div class="slot case-slot"></div></div>`;
    const st = h(`<div class="stage">${top}<div class="tiles answers">${opts.map(g => `<button class="tile" data-g="${g}">${upOpts ? big(g) : g}</button>`).join('')}</div></div>`);
    el.appendChild(st);
    const pre = retry ? ['phrases/again', 300] : [];
    const ask = () => mode === 'soundBig' ? say(...pre, 'phrases/findbig', 150, soundOf(target)) : say(...pre, 'phrases/meet', 200, soundOf(target), 400, 'phrases/partner');
    const head = st.querySelector('.speak-btn, .given');
    head.onclick = () => { head.classList.remove('lit'); void head.offsetWidth; head.classList.add('lit'); say(soundOf(target)); };
    st.querySelectorAll('.tiles .tile').forEach(t => t.onclick = async () => {
      if (done) return; done = true;
      const g = t.dataset.g, ok = g === target;
      const boost = judge(ok, el, retry, 'cstat', target, due);
      if (ok) {
        t.classList.add('good'); confetti();
        const slot = st.querySelector('.case-slot'); if (slot) { slot.textContent = t.textContent; slot.classList.add('filled'); t.classList.add('used'); }
        await say(soundOf(target), 250, yes(), 300); finishQ(el, boost, next, retry);
      } else if (await teach(el, t, st.querySelector(`.tiles .tile[data-g="${target}"]`), [soundOf(g), 500, soundOf(target)])) redo(q, qi, next, { target, mode });
    });
    show(el); listenFirst(st, ask());
  };
  return q;
}

/* ---------- 9. Which one says it? (reading a word, listening for it) ---------- */
// A written word and three numbered speakers. Tapping one plays a word; he picks the speaker that says the word
// he can see, then taps the tick. The other two are close words (cat: cap, hat), so he has to read every letter.
// Tapping a letter of the word says its sound, to help him sound it out (that's reading, not giving it away).
const decodable = () => { const g = new Set(enabledGraphemes()); return C.words.filter(w => !w.tricky && w.g.every(x => g.has(x))); };
function makeHear() {
  const recent = [], due = dueList();
  const q = (qi, next, force) => {
    const retry = !!force, pool = decodable(), long = pool.filter(w => w.g.length > 1), from = long.length ? long : pool;
    const target = force?.target ?? due.take(from, w => w.w) ?? pickWeighted(from, w => w.w, 'wstat', recent);
    if (!retry) { recent.push(target.w); if (recent.length > 3) recent.shift(); }
    const opts = shuffle([target, ...closeOthers(target, pool, nOpts(retry) - 1)]);
    let done = false, sel = -1;
    const el = qScreen(qi);
    const st = h(`<div class="stage"><div class="slots hear-word">${target.g.map(g => `<button class="slot filled" data-g="${g}">${g}</button>`).join('')}</div>
      <div class="hear-opts answers">${opts.map((w, k) => `<button class="horn" data-k="${k}"><span class="spk">🔊</span><span class="hn">${k + 1}</span></button>`).join('')}</div>
      <button class="tick" disabled>✔</button></div>`);
    el.appendChild(st);
    const horns = [...st.querySelectorAll('.horn')], tick = st.querySelector('.tick');
    const light = (k, on) => horns[k].classList.toggle('lit', on);
    // Dig asks, then plays each speaker's word in turn
    const intro = async () => {
      if (!(await say(...(retry ? ['phrases/again', 300] : []), 'phrases/whichsays', 400))) return;
      const g = gen;
      for (let k = 0; k < opts.length; k++) {
        if (g !== gen || !el.isConnected) return;
        light(k, true); await play('words/' + opts[k].w); light(k, false); await wait(450);
      }
    };
    st.querySelectorAll('.hear-word .slot').forEach(s => s.onclick = () => { s.classList.remove('lit'); void s.offsetWidth; s.classList.add('lit'); say(soundOf(s.dataset.g)); setTimeout(() => s.classList.remove('lit'), 500); });
    horns.forEach((b, k) => b.onclick = async () => {
      if (done) return;
      sel = k; horns.forEach(x => x.classList.toggle('sel', x === b)); tick.disabled = false;
      stopAll(); light(k, true); await say('words/' + opts[k].w); light(k, false);
    });
    tick.onclick = async () => {
      if (done || sel < 0) return; done = true;
      const b = horns[sel], ok = opts[sel] === target;
      const boost = judge(ok, el, retry, 'wstat', target.w, due);
      if (ok) {
        b.classList.add('good'); confetti();
        await say('words/' + target.w, 250, yes(), 300); finishQ(el, boost, next, retry);
      } else if (await teach(el, b, horns[opts.indexOf(target)], ['words/' + target.w, 500, 'words/' + target.w])) redo(q, qi, next, { target });
    };
    show(el); listenFirst(st, intro());
  };
  return q;
}

/* ================= the race track: levels ================= */
// Built from content.json: each letter set is a group of levels that ends in a "big race" (boss level).
let LEVELS = [];
const KIND = {
  meet: { kid: 'New sounds', what: g => `Meet the new sounds <b>${g}</b>. Dig says each sound and he taps the letter and says it back, then finds them among the others.` },
  find: { kid: 'Find the sound', what: g => `Hear a sound, tap the letter. Mostly <b>${g}</b>, with older sounds mixed in to keep them fresh.` },
  talk: { kid: 'Digger talk', what: g => `Listening: Dig says a word in sounds (c–a–t) and he picks the picture. Hearing sounds blend is the step before reading. Words use <b>${g}</b>.` },
  drive: { kid: 'Read words', what: g => `Reading: tap each letter's sound, drive Dig along to blend them, then pick the picture of the word he read. New words use <b>${g}</b>.` },
  build: { kid: 'Build words', what: g => `Spelling: hear a word and build it from letters, sound by sound. Words use <b>${g}</b>.` },
  tricky: { kid: 'Tricky words', what: g => `Tricky words: <b>${g}</b>. These can't be sounded out yet, so he learns them by sight and then finds them.` },
  review: { kid: 'Remember', what: g => `A mix of earlier sounds and words (<b>${g}</b>) so they stay fresh.` },
  hear: { kid: 'Which one?', what: g => `Reading: he sees a word and listens to three numbered speakers each saying a word, then picks the one that says it. The others sound close (cat, cap, hat), so he has to read every letter. Words use <b>${g}</b>.` },
  case: { kid: 'Big and little', what: g => `Capital letters: he matches big letters to little ones (<b>${g}</b>) and finds big letters by their sound. A capital makes the same sound as its little letter.` },
  sentence: { kid: 'Sentences', what: () => `Reading a short sentence: he blends each word in turn, Dig reads it back, then he picks the matching picture.` },
  boss: { kid: 'Big race!', what: g => `Checkpoint: a bit of everything so far, with the focus on <b>${g}</b>. Finishing it opens the next group of letters.` },
};
function buildLevels() {
  const L = [], sGroup = s => Math.max(...s.s.split(' ').map(w => {
    const x = wordOf(w);
    if (x.tricky) return +Object.keys(C.tricky).find(k => C.tricky[k].includes(w));
    return Math.max(...x.g.map(g => C.sets.find(st => st.graphemes.includes(g)).id));
  }));
  let learned = [], trickyKnown = [];
  for (const set of C.sets) {
    const grp = set.id, g = set.graphemes, half = Math.ceil(g.length / 2), A = g.slice(0, half), prev = learned.slice();
    const all = [...prev, ...g], newT = C.tricky[grp] || [];
    const sentences = C.sentences.filter(s => sGroup(s) <= grp), focusS = sentences.filter(s => sGroup(s) === grp).map(s => s.s);
    const has = new Set(g), old = new Set(prev);
    const base = { group: grp, set: g, g: all, focusG: g, focusW: w => w.g.some(x => has.has(x)), tricky: [...trickyKnown, ...newT], newT, sentences, focusS };
    // each level has a lasting id (group-kind), so adding levels later doesn't shift his saved progress
    const add = (kind, extra = {}) => L.push(Object.assign({}, base, { kind, id: `${grp}-${kind}` }, extra));
    add('meet', { g: [...prev, ...A], focusG: A, newG: A, sign: g.join(' '), id: `${grp}-meet1` });
    add('meet', { focusG: g.slice(half), newG: g.slice(half), id: `${grp}-meet2` });
    // Digger talk and Drive the word need pictures to choose from: not in group 1, where only "tap" has one
    const pics = picWords().filter(w => w.g.every(x => all.includes(x))).length >= 3;
    add('find'); if (pics) { add('talk'); add('drive'); } add('hear');
    if (newT.length) add('tricky');
    add('build');
    add('case');
    if (prev.length) add('review', { focusG: prev, focusW: w => w.g.every(x => old.has(x)) });
    if (sentences.length >= 2) add('sentence');
    add('boss');
    learned = all; trickyKnown = base.tricky;
  }
  return L;
}
// the questions for one level
function levelQuestions(L) {
  const find = makeFind(), talk = makeTalk(), drive = makeDrive(), build = makeBuild();
  switch (L.kind) {
    case 'meet': return [...L.newG.map(makeMeet), find, find, find];
    case 'find': return [find, find, find, find, find];
    case 'talk': return [talk, talk, talk, talk, talk];
    case 'drive': return [drive, drive, drive, drive];
    case 'build': return [build, build, build, build];
    case 'tricky': {
      const others = [...L.tricky, ...C.words.filter(w => !w.pic && !w.tricky && w.g.every(x => L.g.includes(x))).map(w => w.w)];
      const fw = makeFindWord(L.newT, [...new Set(others)]);
      return [...L.newT.map(makeMeetTricky), fw, fw, fw];
    }
    case 'review': return [find, drive, find, talk, drive];
    case 'sentence': { const s = makeSentence(); return [s, s, s]; }
    case 'case': { const c = makeCase(); return [c, c, c, c, c, c]; }
    case 'hear': { const q = makeHear(); return [q, q, q, q, q]; }
    case 'boss': {
      const hear = makeHear(), pics = picWords().filter(w => w.g.every(x => L.g.includes(x))).length >= 3;
      return [find, makeCase(), pics ? talk : hear, build, pics ? drive : find, ...(L.sentences.length >= 2 ? [makeSentence()] : []), hear];
    }
  }
}
const got = i => P.levels[LEVELS[i].id];     // stars for level i: undefined = not finished, 0 = skipped
const currentLevel = () => { const i = LEVELS.findIndex((_, i) => got(i) === undefined); return i < 0 ? LEVELS.length - 1 : i; };
// Progress used to be saved by level number; move it to level ids (the old track had no Big-and-little or Which-one levels).
function migrateLevels() {
  const keys = Object.keys(P.levels);
  if (!keys.length || !keys.every(k => /^\d+$/.test(k))) return;
  // the old track: no Big-and-little or Which-one levels, and every group had Digger talk and Drive the word after Find
  const oldIds = LEVELS.filter(L => L.kind !== 'case' && L.kind !== 'hear')
    .flatMap(L => L.kind === 'find' && !LEVELS.some(x => x.id === `${L.group}-talk`) ? [L.id, `${L.group}-talk`, `${L.group}-drive`] : [L.id]), out = {};
  keys.forEach(k => { if (oldIds[k]) out[oldIds[k]] = P.levels[k]; });
  P.levels = out; save();
}
function levelInfo(L) {
  const chips = L.kind === 'meet' ? L.newG : L.kind === 'tricky' ? L.newT : L.kind === 'review' ? L.focusG : L.kind === 'case' ? L.set.filter(caseable) : L.set;
  const text = c => L.kind === 'tricky' ? shown(wordOf(c)) : L.kind === 'case' ? big(c) + c : c;
  return { kid: KIND[L.kind].kid, what: KIND[L.kind].what(chips.map(text).join(' ')), chips, text };
}

let mapFrom = -1;
function map(from = -1, greet = false) {
  roundId++; LV = null;
  const cur = currentLevel(), allDone = got(LEVELS.length - 1) !== undefined;
  const stars = Object.values(P.levels).reduce((a, b) => a + b, 0);
  const el = h(`<div class="screen map-screen"><div class="map3d"></div>
    <div class="map-top"><div class="map-stars">⭐ ${stars}</div><button class="cog" aria-label="Grown-ups (press and hold)"><span class="ring"></span>⚙️</button></div>
    <div class="map-bottom"><button class="garage-btn" data-a="free">🎮 Free play</button><button class="garage-btn" data-a="garage">🚧 Garage</button></div></div>`);
  el.querySelector('[data-a=free]').onclick = () => home();
  el.querySelector('[data-a=garage]').onclick = () => garage();
  holdToOpen(el.querySelector('.cog'), parent);
  show(el);
  const levels = LEVELS.map((L, i) => ({ kind: L.kind, sign: L.sign, stars: got(i) || 0, state: got(i) !== undefined ? 'done' : i === cur && !allDone ? 'current' : 'locked' }));
  const box = el.querySelector('.map3d');
  const pick = i => levels[i].state === 'locked' ? lockedToast(el) : popup(el, i);
  mount3d(el, box, m => m.mountMap(box, { levels, current: cur, from, horn: honk, onPick: pick }), () => mapFallback(el, box, levels, pick));
  if (greet && !P.heard) { P.heard = true; save(); say(600, 'phrases/hello'); }
}
// Flat list of level circles, used if the phone can't show 3D.
function mapFallback(el, box, levels, pick) {
  box.classList.add('flat');
  box.innerHTML = levels.map((L, i) => `<button class="lvl ${L.state} ${L.kind}" data-i="${i}" style="margin-left:${50 + Math.sin(i * 0.9) * 28}%">${L.state === 'locked' ? '🔒' : i + 1}${L.stars ? `<small>${'★'.repeat(L.stars)}</small>` : ''}</button>`).reverse().join('');
  box.querySelectorAll('.lvl').forEach(b => b.onclick = () => pick(+b.dataset.i));
  const c = box.querySelector('.current'); c && c.scrollIntoView({ block: 'center' });
}
function lockedToast(el) {
  const old = el.querySelector('.toast'); old && old.remove();
  const t = h(`<div class="toast">🔒 Finish the yellow level first!</div>`); el.appendChild(t); setTimeout(() => t.remove(), 1800);
}
function popup(el, i) {
  const L = LEVELS[i], info = levelInfo(L), st = got(i);
  const soundKey = c => L.kind === 'tricky' ? 'words/' + c : soundOf(c);
  const m = h(`<div class="modal"><div class="pop ${L.kind === 'boss' ? 'boss' : ''}">
    <div class="pop-badge">${{ meet: '🔤', find: '🔍', talk: '👂', drive: '🚜', build: '🧱', tricky: '⭐', sentence: '📖', review: '🔁', case: '🔠', hear: '🔊', boss: '🏆' }[L.kind] || '★'}</div>
    <div class="pop-title">Level ${i + 1}<span>${info.kid}</span></div>
    ${st ? `<div class="pop-stars">${'★'.repeat(st)}<i>${'★'.repeat(3 - st)}</i></div>` : ''}
    <div class="pop-chips">${info.chips.map(c => `<button class="chip ${L.kind === 'tricky' ? 'word' : ''}" data-c="${c}">${info.text(c)}</button>`).join('')}</div>
    <p class="pop-what">${info.what}</p>
    <div class="pop-btns"><button class="big-btn" data-a="go">▶ Play</button><button class="pop-no" data-a="no">Not now</button></div>
  </div></div>`);
  // the tap that opened the pop-up is followed by a click on whatever is now under the finger: ignore it
  const opened = performance.now(), live = fn => e => { if (performance.now() - opened > 450) fn(e); };
  m.querySelectorAll('.chip').forEach(b => b.onclick = live(() => blip(soundKey(b.dataset.c))));
  const close = () => { stopAll(); m.remove(); };
  m.querySelector('[data-a=no]').onclick = live(close);
  m.onclick = live(e => { if (e.target === m) close(); });
  m.querySelector('[data-a=go]').onclick = live(() => startLevel(i));
  el.appendChild(m);
  if (L.kind === 'meet' || L.kind === 'tricky') say(300, ...info.chips.flatMap(c => [soundKey(c), 450]));
  else if (L.kind === 'boss') say(300, 'phrases/boss');
}
function startLevel(i) {
  LV = LEVELS[i]; exitTo = () => map();
  runRound(levelQuestions(LV), stars => levelDone(i, stars));
}
// A level's vehicle is won the first time he finishes it with two stars or more, so careful play is what pays.
// Finishing still opens the next level; with one star Dig says "So close!" and offers another go for the truck.
function levelDone(i, stars) {
  const id = LEVELS[i].id, wasCurrent = got(i) === undefined, from = wasCurrent ? i : -1;
  P.levels[id] = Math.max(got(i) || 0, stars); P.rounds++;
  const win = stars >= 2 && !P.won[id];
  if (win) P.won[id] = 1;
  save(); LV = null;
  if (win) reward({ stars, from });
  else doneScreen({ stars, again: () => startLevel(i), from, nearly: !P.won[id] });
}
// the end of a level (no new vehicle) or a free-play round
function doneScreen({ stars, again, from = -1, nearly = false }) {
  const el = h(`<div class="screen center">${digSVG()}<div class="title">${nearly ? 'So close!' : again ? 'Level complete!' : 'Well done!'}</div>
    <div class="big-stars">${[0, 1, 2].map(k => `<span class="${k < stars ? 'on' : ''}" style="animation-delay:${k * 0.25}s">★</span>`).join('')}</div>
    ${nearly ? `<div class="nearly"><span class="ns">★★</span> = 🚚</div>` : ''}
    <div class="reward-row">${again ? `<button class="big-btn alt ${nearly ? 'go' : ''}" data-a="again">🔁</button>` : `<button class="big-btn alt" data-a="free">🎮</button>`}<button class="big-btn alt" data-a="map">🏁</button></div></div>`);
  const a = el.querySelector('[data-a=again]'); a && (a.onclick = again);
  const f = el.querySelector('[data-a=free]'); f && (f.onclick = () => home());
  el.querySelector('[data-a=map]').onclick = () => map(from);
  show(el); confetti(); say(400, nearly ? 'phrases/nearly' : again ? 'phrases/level' : yes());
}

/* ---------- reward + garage ---------- */
// The 3D garage code is only loaded when needed.
let g3d = null;
const load3d = () => g3d || (g3d = Promise.all(['garage3d.js', 'map3d.js'].map(f => import(new URL(f, SCRIPT_URL).href))).then(([a, b]) => ({ ...a, ...b })).catch(e => { g3d = null; throw e; }));
// Mount a 3D scene into `box` once `el` is on screen; run `fallback` if 3D isn't available.
function mount3d(el, box, fn, fallback) {
  load3d().then(m => fn(m)).then(dispose => {
    if (el.isConnected) leave = dispose; else dispose();
  }).catch(e => { console.warn('3D unavailable', e); if (el.isConnected) fallback(); });
}

// first finish of a level: stars and the next vehicle for the garage
function reward({ stars = 3, from = -1 } = {}) {
  const owned = Object.keys(P.garage).map(Number);
  const free = C.vehicles.map((_, i) => i).filter(i => !owned.includes(i));
  const vi = free.length ? free[0] : rand(C.vehicles.length);
  P.garage[vi] = (P.garage[vi] || 0) + 1; save();
  const veh = C.vehicles[vi];
  const el = h(`<div class="screen center reward-screen"><div class="reward-3d"></div>
    <div class="big-stars small">${[0, 1, 2].map(k => `<span class="${k < stars ? 'on' : ''}" style="animation-delay:${k * 0.25}s">★</span>`).join('')}</div>
    <div class="title">Hooray!</div><div class="veh-name">${veh.name}</div>
    <div class="reward-row"><button class="big-btn alt" data-a="home">🏁</button><button class="big-btn alt" data-a="garage">🚧 Garage</button></div></div>`);
  el.querySelector('[data-a=home]').onclick = () => map(from);
  el.querySelector('[data-a=garage]').onclick = () => garage(vi);
  show(el); confetti(); setTimeout(confetti, 700);
  const box = el.querySelector('.reward-3d');
  mount3d(el, box, m => m.mountReward(box, veh, { horn: honk, index: vi }), () => { box.remove(); el.classList.remove('reward-screen'); el.insertAdjacentHTML('afterbegin', `<div class="reward-veh">${veh.emoji}</div>`); });
  say(1200, 'phrases/reward');
}

function garage(fresh) {
  roundId++;
  // preview (grown-ups screen): show every vehicle without changing his progress
  const owned = P.previewAll ? Object.fromEntries(C.vehicles.map((_, i) => [i, 1])) : P.garage;
  const got = P.previewAll ? 'all' : `${Object.keys(P.garage).length}/${C.vehicles.length}`;
  const el = h(`<div class="screen"><div class="topbar"><button class="icon-btn">🏁</button><div class="title" style="font-size:2rem;margin:0">Garage</div><div class="garage-count">${got}</div></div>
    <div class="garage3d"><div class="g3d-loading">🚧</div></div></div>`);
  el.querySelector('.icon-btn').onclick = () => map();
  show(el);
  const box = el.querySelector('.garage3d');
  mount3d(el, box, m => m.mountGarage(box, { vehicles: C.vehicles, owned, fresh: fresh ?? -1, horn: honk })
    .then(d => { const l = box.querySelector('.g3d-loading'); l && l.remove(); return d; }),
    () => { box.outerHTML = garageGrid(fresh); bindGrid(el); });
}
// Flat emoji garage, used if the phone can't show 3D.
function garageGrid(fresh) {
  return `<div class="garage">${C.vehicles.map((v, i) => `<div class="bay ${P.garage[i] ? 'got' : ''} ${i === fresh ? 'bounce' : ''}" data-i="${i}">${P.garage[i] ? v.emoji + (P.garage[i] > 1 ? `<span class="n">${P.garage[i]}</span>` : '') : ''}</div>`).join('')}</div>`;
}
function bindGrid(el) {
  el.querySelectorAll('.bay.got').forEach(b => b.onclick = () => { b.classList.remove('bounce'); void b.offsetWidth; b.classList.add('bounce'); });
}

/* ---------- grown-ups screen ---------- */
function parent() {
  roundId++;
  const stat = g => { const s = P.gstat[g]; if (!s) return ''; const t = s.ok + s.miss; const r = s.ok / t; return r >= .8 && t >= 3 ? 'g' : r >= .5 ? 'a' : 'r'; };
  const wordsRead = Object.values(P.wstat).reduce((a, s) => a + s.ok, 0);
  const el = h(`<div class="screen"><div class="topbar"><button class="icon-btn">🏁</button><div style="font-family:system-ui;font-size:1.3rem">Grown-ups</div><div style="width:56px"></div></div>
    <div class="parent">
      <h2>Race track</h2>
      <p>The race track teaches the sounds in the classic Letters and Sounds order (most school phonics programmes use a similar order). Each group of letters has about 10 levels: new sounds, finding them, hearing words, reading words, building words, tricky words, a review of older sounds and, from group 2, short sentences. It ends with a "big race" checkpoint that mixes everything. Older sounds keep coming back in later levels so they stay fresh.</p>
      <p>Finished levels: <b>${LEVELS.filter((_, i) => got(i) !== undefined).length}</b> of ${LEVELS.length}. If the early levels are too easy, start him further along. The skipped levels stay open to play, and they still win a vehicle the first time he finishes them.</p>
      <div class="jump">${C.sets.map(s => `<button class="jbtn" data-g="${s.id}">Group ${s.id}<span>${s.graphemes.join(' ')}</span></button>`).join('')}</div>
      <h2>Thinking, not mashing</h2>
      <p>Answers can't be tapped until Dig has finished asking. A wrong answer gets a short lesson, then the same question comes back with two choices, and only a right answer at the first try fills a dot. Missed things come back soon. Three right in a row is a turbo boost. A level's vehicle needs two stars; with one star the next level still opens.</p>
      <h2>Free play letter sets</h2>
      <p>Free play has the games outside the race track. Tick the sounds he knows, plus the next set. The word games use words made only from ticked sounds.</p>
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
        <li><b>Stars:</b> 3 stars for one slip or fewer, and he always gets at least one, so he can always move on. Replaying a level can earn more stars, but only the first finish wins a vehicle.</li>
        <li><b>Silent switch:</b> if there's no sound, check the iPhone's volume and the silent switch.</li>
      </ul>
      <h2>Garage</h2>
      <label class="setrow"><input type="checkbox" id="previewAll" ${P.previewAll ? 'checked' : ''}><span>Preview: show all ${C.vehicles.length} vehicles in the garage. This doesn't change what he has won, and new wins still go to the next vehicle in order.</span></label>
      <h2>Reset</h2>
      <button class="danger">Reset all progress</button>
      <h2>Picture credits</h2>
      <p class="credits">Photos from Wikimedia Commons, used under their free licences:<br>${C.words.filter(w => w.credit).map(w => {
        const c = w.credit, esc = t => t.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
        return `<b>${w.w}</b>: <a href="${esc(c.page)}" target="_blank" rel="noopener">${esc(c.title)}</a> by ${esc(c.author)} (${esc(c.licence)})`;
      }).join('<br>')}</p>
      <h2>Sound credits</h2>
      <p class="credits">Horn sounds from Freesound:<br>${(C.sfx || []).map(s => `<a href="${s.page}" target="_blank" rel="noopener">${s.title}</a> by ${s.author} (${s.licence})`).join('<br>')}</p>
    </div></div>`);
  const upd = () => { el.querySelector('#wcount').textContent = `${enabledWords().length} words available with these sets.`; };
  el.querySelector('.icon-btn').onclick = () => map();
  el.querySelectorAll('.jbtn').forEach(b => b.onclick = () => {
    const g = +b.dataset.g, first = LEVELS.findIndex(L => L.group === g);
    if (!confirm(`Start at group ${g}? Every level before it will be opened.`)) return;
    LEVELS.forEach((L, i) => { if (i < first && got(i) === undefined) P.levels[L.id] = 0; });
    save(); map();
  });
  el.querySelectorAll('input[data-id]').forEach(cb => cb.onchange = () => {
    const id = +cb.dataset.id;
    P.sets = cb.checked ? [...new Set([...P.sets, id])].sort() : P.sets.filter(x => x !== id);
    if (!P.sets.length) { P.sets = [1]; el.querySelector('input[data-id="1"]').checked = true; }
    save(); upd();
  });
  el.querySelectorAll('.stat').forEach(b => b.onclick = () => blip(soundOf(b.dataset.g)));
  el.querySelector('#previewAll').onchange = e => { P.previewAll = e.target.checked; save(); };
  el.querySelector('.danger').onclick = () => {
    if (confirm('Reset all progress, including the garage?')) { localStorage.removeItem(STORE); P = loadProgress(); parent(); }
  };
  show(el); upd();
}

/* ================= boot ================= */
(async function boot() {
  P = loadProgress();
  C = await fetch('content.json').then(r => r.json());
  LEVELS = buildLevels(); migrateLevels();
  // vehicles used to come with any first finish: count those levels as won
  if (!P.wonSet) { for (const id in P.levels) if (P.levels[id] > 0) P.won[id] = 1; P.wonSet = 1; save(); }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
  document.body.insertAdjacentHTML('beforeend', `<div class="app-ver">v${APP_VERSION}</div>`);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx) ctx.resume(); });
  start();
})();
