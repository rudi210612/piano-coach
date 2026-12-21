/* Piano Coach v1 — original code for Rudi's piano course. No external libraries. */
{
'use strict';
const APP_VERSION = '1.8.0';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const todayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const clamp = (x,a,b) => Math.max(a, Math.min(b, x));
const rnd = n => Math.floor(Math.random()*n);
const pick = a => a[rnd(a.length)];

/* ---------------- Saved progress (on this device only) ---------------- */
const KEY = 'pianoCoach.v1';
const blank = () => ({ created: Date.now(), done: {}, runs: [], minutes: {}, best: {}, notes: {}, ladder: {}, settings: { names: true, sens: 2, metro: false, goalMin: 15 }, onboarded: false, micOk: false });
/* learners: each has their own saved progress. The first learner keeps the original storage key. */
const PKEY = 'pianoCoach.profiles';
let PROF = null;
try { PROF = JSON.parse(localStorage.getItem(PKEY) || 'null'); } catch {}
if (!PROF || !Array.isArray(PROF.list) || !PROF.list.length) PROF = { list: [{ id: 'p1', name: '', kid: false }], cur: 'p1' };
if (!PROF.list.some(x => x.id === PROF.cur)) PROF.cur = PROF.list[0].id;
const keyOf = id => id === 'p1' ? KEY : KEY + '.' + id;
const me = () => PROF.list.find(x => x.id === PROF.cur) || PROF.list[0];
const kid = () => !!me().kid;
const saveProf = () => { try { localStorage.setItem(PKEY, JSON.stringify(PROF)); } catch {} document.body.classList.toggle('kid', kid()); };
let S;
function loadS() { try { S = Object.assign(blank(), JSON.parse(localStorage.getItem(keyOf(PROF.cur)) || '{}')); S.settings = Object.assign(blank().settings, S.settings); } catch { S = blank(); } }
loadS(); document.body.classList.toggle('kid', kid());
const save = () => { try { localStorage.setItem(keyOf(PROF.cur), JSON.stringify(S)); } catch {} };
try { navigator.storage?.persist?.(); } catch {}

/* practice time: counts seconds while a lesson or exercise is open and the app is visible */
let practising = 0;
setInterval(() => { if (practising > 0 && document.visibilityState === 'visible') { const k = todayKey(); const before = S.minutes[k] || 0; S.minutes[k] = before + 1/60; if (before < dailyGoal() && S.minutes[k] >= dailyGoal() && !$('#layer .player')) { confetti(); chime(); } if (Math.random() < 0.2) save(); } }, 1000);
document.addEventListener('visibilitychange', save);

/* ---------------- Music helpers ---------------- */
const LET = ['C','D','E','F','G','A','B'], SEMI = [0,2,4,5,7,9,11];
const PCN = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
function nameToNote(n) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(n.trim()); if (!m) return null;
  const li = LET.indexOf(m[1]), acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0, oct = +m[3];
  return { name: m[1] + (m[2]||'') + oct, letter: m[1], acc, oct, midi: (oct+1)*12 + SEMI[li] + acc, step: oct*7 + li };
}
const inBass = n => n.lh || n.midi < 60;
const midiName = m => PCN[((m%12)+12)%12] + (Math.floor(m/12) - 1);
const pcName = m => PCN[((m%12)+12)%12];
const prettyName = n => n.letter + (n.acc>0 ? '♯' : n.acc<0 ? '♭' : '');

/* Parse the course's note format: PITCH:BEATS, '+' together, R rest, 's' staccato, 'and back' */
function parseNotes(str) {
  let s = String(str || '').trim(), back = false;
  if (/\b(and|then) back\b/.test(s)) { back = true; s = s.replace(/\b(and|then) back\b/, '').trim(); }
  const out = [];
  for (const tok of s.split(/\s+/).filter(Boolean)) {
    let [p, d] = tok.split(':'); let stacc = false, dur = 1;
    if (d) { if (/s$/.test(d)) { stacc = true; d = d.slice(0,-1); } dur = parseFloat(d) || 1; }
    if (p === 'R') { out.push({ rest: true, dur, notes: [] }); continue; }
    const notes = p.split('+').map(x => { const lh = x[0] === 'l', n = nameToNote(lh ? x.slice(1) : x); if (n && lh) n.lh = true; return n; }).filter(Boolean); // a leading 'l' marks a left-hand note at or above middle C
    if (notes.length) out.push({ rest: false, dur, stacc, notes });
  }
  if (back) { const up = out.slice(); for (let i = up.length-2; i >= 0; i--) out.push(Object.assign({}, up[i], { back: true })); }
  return out;
}
function fingersFor(ex, steps, hand) {
  if (!ex.fingering) return null;
  let f = ex.fingering;
  if (/RH/.test(f)) { const m = hand === 'L' ? /LH\s*([\d\s]+)/.exec(f) : /RH\s*([\d\s]+)/.exec(f); f = m ? m[1] : ''; }
  const nums = f.trim().split(/\s+/).map(Number).filter(Boolean);
  if (!nums.length) return null;
  if (nums.length === steps.length) return nums;
  const up = steps.filter(s => !s.back).length;
  if (nums.length === up) return steps.map((s,i) => i < up ? nums[i] : nums[2*up - 2 - i]);
  return null;
}

/* ---------------- Sound (simple piano-like synth) ---------------- */
let AC = null;
function ac() { if (!AC) { const C = window.AudioContext || window.webkitAudioContext; AC = new C(); } if (AC.state === 'suspended') AC.resume(); return AC; }
let BUS = null;
function out() { const a = ac(); if (!BUS) { BUS = a.createGain(); BUS.connect(a.destination); } return BUS; }
function hush() { if (!BUS || !AC) return; const b = BUS; BUS = null; try { b.gain.setTargetAtTime(0, AC.currentTime, 0.03); setTimeout(() => b.disconnect(), 400); } catch {} }
function tone(midi, when, len = 0.9, vol = 0.32) {
  const a = ac(), f = 440 * 2 ** ((midi - 69)/12), g = a.createGain(), t = when ?? a.currentTime;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(vol*0.35, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0008, t + Math.max(0.3, len) + 0.4);
  g.connect(out());
  [[1,'triangle',1],[2,'sine',0.35],[3,'sine',0.12]].forEach(([h,type,v]) => { const o = a.createOscillator(), og = a.createGain(); o.type = type; o.frequency.value = f*h; og.gain.value = v; o.connect(og).connect(g); o.start(t); o.stop(t + Math.max(0.3,len) + 0.5); });
}
function click(when, accent) {
  const a = ac(), t = when ?? a.currentTime, o = a.createOscillator(), g = a.createGain();
  o.frequency.value = accent ? 1500 : 1000; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.3, t+0.002); g.gain.exponentialRampToValueAtTime(0.0001, t+0.06);
  o.connect(g).connect(out()); o.start(t); o.stop(t+0.08);
}
function makeMetro(getBpm, bpb) {
  const a = ac(); let next = a.currentTime + 0.08, n = 0;
  const id = setInterval(() => { while (next < a.currentTime + 0.25) { click(next, bpb ? n % bpb === 0 : n === 0); n++; next += 60 / getBpm(); } }, 50);
  return id;
}
function clap(when) {
  const a = ac(), t = when ?? a.currentTime, len = 0.12, buf = a.createBuffer(1, a.sampleRate*len, a.sampleRate), d = buf.getChannelData(0);
  for (let i=0;i<d.length;i++) d[i] = (Math.random()*2-1) * (1 - i/d.length) ** 3;
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); s.buffer = buf; f.type='bandpass'; f.frequency.value=1400; g.gain.value=0.9;
  s.connect(f).connect(g).connect(out()); s.start(t);
}
function ding() { const a = ac(), t = a.currentTime, o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = 2637; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.14); Mic.ignoreUntil = performance.now() + 160; }
function confetti() {
  const L = document.createElement('div'); L.setAttribute('aria-hidden', 'true'); L.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:30;overflow:hidden';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cols = ['#C8321C','#e0a200','#1f7a4a','#2457c5','#ff7a8a'];
  for (let i = 0; i < 60; i++) { const d = document.createElement('i'), x = Math.random()*100, dx = (Math.random()-.5)*40, r = Math.random()*720;
    d.style.cssText = `position:absolute;left:${x}%;top:-12px;width:8px;height:12px;border-radius:2px;background:${cols[i%5]};transition:transform ${1.6+Math.random()}s cubic-bezier(.2,.6,.4,1),opacity 2.4s`;
    L.appendChild(d); requestAnimationFrame(() => requestAnimationFrame(() => { d.style.transform = `translate(${dx}vw,${105}vh) rotate(${r}deg)`; d.style.opacity = '.2'; })); }
  document.body.appendChild(L); setTimeout(() => L.remove(), 3200);
}
function chime() { const a = ac(), t = a.currentTime; [72,76,79,84].forEach((m,i) => tone(m, t + i*0.09, 0.5, 0.18)); }

/* ---------------- Microphone listening (pitch + loudness) ---------------- */
const Mic = {
  on: false, stream: null, an: null, buf: null, raf: 0, subs: new Set(), gate: 0.006, hist: [], lastOnset: 0, onsetCount: 0, prevMidi: -1, stable: 0,
  async start() {
    if (this.on) return true;
    try {
      const a = ac();
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const src = a.createMediaStreamSource(this.stream); this.an = a.createAnalyser(); this.an.fftSize = 2048; src.connect(this.an);
      this.buf = new Float32Array(this.an.fftSize); this.on = true; S.micOk = true; save();
      await this.calibrate(); this.loop(); return true;
    } catch (e) { console.warn(e); this.on = false; return false; }
  },
  stop() { this.on = false; cancelAnimationFrame(this.raf); this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; },
  async calibrate() {
    const vals = []; for (let i = 0; i < 12; i++) { await new Promise(r => setTimeout(r, 25)); this.an.getFloatTimeDomainData(this.buf); vals.push(rms(this.buf)); }
    vals.sort((a,b)=>a-b); const noise = vals[Math.floor(vals.length/2)] || 0.002;
    const mult = [0, 4, 2.6, 1.7][S.settings.sens] || 2.6;
    this.gate = Math.max(0.0025, noise * mult, [0,0.01,0.005,0.0028][S.settings.sens] || 0.005);
  },
  loop() {
    if (!this.on) return;
    this.an.getFloatTimeDomainData(this.buf);
    const r = rms(this.buf), now = performance.now();
    const older = this.hist.slice(0, -1); const lo = older.length ? Math.min(...older) : r;
    let onset = false;
    if (now > (this.ignoreUntil || 0) && r > this.gate && r > lo * 1.45 && now - this.lastOnset > 90) { onset = true; this.lastOnset = now; this.onsetCount++; }
    this.hist.push(r); if (this.hist.length > 7) this.hist.shift();
    let midi = -1, freq = -1;
    if (r > this.gate) { freq = yin(this.buf, AC.sampleRate); if (freq > 25 && freq < 2200) midi = Math.round(69 + 12*Math.log2(freq/440)); }
    if (midi === this.prevMidi && midi > 0) this.stable++; else this.stable = midi > 0 ? 1 : 0;
    this.prevMidi = midi;
    const fr = { rms: r, db: 20*Math.log10(r + 1e-9), midi, freq, onset, onsetCount: this.onsetCount, stable: this.stable, gate: this.gate };
    this.subs.forEach(fn => fn(fr));
    this.raf = requestAnimationFrame(() => this.loop());
  }
};
/* MIDI keyboard over a USB cable: exact notes, octaves and chords. Only some browsers allow it. */
const Midi = {
  ok: false, name: '', subs: new Set(), supported: typeof navigator.requestMIDIAccess === 'function', acc: null,
  async start() {
    if (!this.supported) return false;
    try {
      const a = this.acc || (this.acc = await navigator.requestMIDIAccess());
      const hook = () => { let nm = ''; a.inputs.forEach(i => { if (i.state === 'disconnected') return; nm = nm || i.name || 'MIDI keyboard'; i.onmidimessage = e => { const d = e.data; if (d && (d[0] & 0xf0) === 0x90 && d[2] > 0) this.subs.forEach(f => f(d[1], d[2])); }; }); const was = this.ok; this.name = nm; this.ok = !!nm; if (was !== this.ok && typeof show === 'function' && C && !$('#layer').innerHTML) show(); };
      hook(); a.onstatechange = hook; return this.ok;
    } catch (e) { console.warn(e); return false; }
  }
};
function rms(b) { let s = 0; for (let i = 0; i < b.length; i++) s += b[i]*b[i]; return Math.sqrt(s / b.length); }
function yin(buf, sr) {
  const W = Math.floor(buf.length / 2), tMin = Math.floor(sr / 1500), tMax = Math.min(W - 1, Math.floor(sr / 55));
  const d = new Float32Array(tMax + 1);
  for (let t = 1; t <= tMax; t++) { let s = 0; for (let i = 0; i < W; i++) { const x = buf[i] - buf[i+t]; s += x*x; } d[t] = s; }
  let run = 0; d[0] = 1;
  for (let t = 1; t <= tMax; t++) { run += d[t]; d[t] = run ? d[t] * t / run : 1; }
  let tau = -1;
  for (let t = tMin; t <= tMax; t++) { if (d[t] < 0.15) { while (t + 1 <= tMax && d[t+1] < d[t]) t++; tau = t; break; } }
  if (tau < 0) { let best = 1, bt = -1; for (let t = tMin; t <= tMax; t++) if (d[t] < best) { best = d[t]; bt = t; } if (best < 0.3) tau = bt; else return -1; }
  const x0 = d[tau-1] ?? d[tau], x2 = d[tau+1] ?? d[tau], den = x0 + x2 - 2*d[tau];
  const better = den ? tau + (x0 - x2) / (2*den) : tau;
  return sr / better;
}

/* ---------------- Course data ---------------- */
let C = null, LESSONS = [], EX = {}, LEVELS = { levels: [] };
const lessonIdx = id => LESSONS.findIndex(l => l.id === id);
const isDone = id => !!S.done[id];
const isEarned = id => S.done[id] > 0;
const GOALS = [
  ['fun', 'Play for fun', 'No exam. Learn to read music and play songs you like.'],
  ['initial', 'ABRSM Initial Grade', 'The first exam. About 6 to 9 months for a new learner.'],
  ...[1,2,3,4,5,6,7,8].map(n => ['g'+n, `ABRSM Grade ${n}`, n <= 3 ? 'Early grades: reading, scales and short pieces.' : n <= 5 ? 'Intermediate: harder pieces, both hands busy. A USB-MIDI cable helps.' : 'Advanced: long pieces and big scales. A human teacher is strongly advised.']),
  ['dip', 'Diploma / expert', 'Performance diplomas (ARSM and beyond). Years of study with a teacher.']
];
const START = [
  ['new', 'Complete beginner', 'Never played, or can\u2019t read music yet', 'w01d1'],
  ['some', 'I know a little', 'I can find middle C and play a few notes', 'w03d1'],
  ['simple', 'I can play simple tunes', 'I read treble and bass notes slowly', 'w05d1'],
  ['grade', 'Around Grade 1 to 3', 'I have played for a while', null],
  ['adv', 'Grade 4 or higher', 'I already play well', null]
];
const goalOf = () => GOALS.find(g => g[0] === S.goal) || GOALS[1];
const goalRank = id => GOALS.findIndex(g => g[0] === id);
/* One path, easiest first: the 12-week starter course (weeks 1-12, leads to Initial Grade),
   then Grade 1 lessons part 1 (shown as weeks 13-20). Lesson ids are unique across stages, so saved progress is unchanged. */
let ALL = {};
const starterDone = () => S.beyond || (ALL.starter ? ALL.starter.lessons.every(l => isDone(l.id)) : false);
function joinCourses(st, g1) {
  const stages = [{ id: 'starter', title: 'Starter course', from: 1, to: st.weeks.length, flag: st.meta.flag || 'Initial Grade exam' }];
  if (!g1) return Object.assign({}, st, { stages, meta: Object.assign({}, st.meta, { title: 'the starter course' }) });
  const off = st.weeks.length;
  stages.push({ id: 'g1', title: 'Grade 1 lessons, part 1', from: off + 1, to: off + g1.weeks.length, flag: g1.meta.flag || 'Grade 1' });
  return { meta: Object.assign({}, st.meta, { title: 'the starter course to Grade 1', flag: g1.meta.flag || 'Grade 1' }), stages,
    weeks: st.weeks.concat(g1.weeks.map(w => Object.assign({}, w, { week: w.week + off }))),
    lessons: st.lessons.concat(g1.lessons.map(l => Object.assign({}, l, { week: l.week + off }))) };
}
function useCourse() { if (!ALL.starter) return; C = joinCourses(ALL.starter, ALL.g1); LESSONS = C.lessons; }
const stageOf = week => C.stages.find(g => week >= g.from && week <= g.to) || C.stages[0];
const courseTitle = () => C.meta.title;
function nextLesson() { return LESSONS.find(l => !isDone(l.id)) || LESSONS[LESSONS.length-1]; }
function unlocked(l) { const i = lessonIdx(l.id); return i === 0 || isDone(l.id) || isDone(LESSONS[i-1].id) || S.done['skip:'+l.id]; }
const playable = id => EX[id] && ['play_along','scale','song'].includes(EX[id].kind);

/* child mode: shorter lessons and gentler targets */
const kMin = x => kid() ? Math.max(2, Math.round(x * 0.6)) : x;
const kRuns = n => kid() ? 1 : (n || 1);
const kPct = x => kid() ? Math.max(70, x - 10) : x;
const kCards = n => kid() ? Math.max(5, Math.ceil(n / 2)) : n;
/* read aloud with the device's own voice */
const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
const sayBtn = t => canSpeak ? `<button class="btn sm ghost" data-act="say" data-arg="${plain(t)}" style="margin:4px 8px 4px 0">🔊 Read to me</button>` : '';
function hushVoice() { try { if (canSpeak) speechSynthesis.cancel(); } catch {} document.querySelectorAll('[data-act="say"]').forEach(b => { b._on = 0; b.textContent = '🔊 Read to me'; }); }
/* lesson text is written in teacher shorthand; show it in plain words */
function plain(t) {
  return esc(t).replace(/\bRH\b/g, 'right hand').replace(/\bLH\b/g, 'left hand').replace(/\bHT\b/g, 'hands together')
    .replace(/(\d+)\s*bpm\b/g, '$1 beats a minute').replace(/\bx\s?(\d+)\b/g, '$1 times').replace(/[Nn]ote-flash/g, m => m[0] === 'N' ? 'Note quiz' : 'note quiz')
    .replace(/\b(\d+) s\b/g, '$1 seconds').replace(/\b([Aa]) quarter note\b/, '$1 quarter note (also called a crotchet)').replace(/\b([Aa]) half note\b/, '$1 half note (a minim)')
    .replace(/\b([Aa]) whole note\b/, '$1 whole note (a semibreve)').replace(/\b([Aa])n eighth note\b/, '$1n eighth note (a quaver)').replace(/(^|[.!?] )([a-z])/g, (m, a, b) => a + b.toUpperCase());
}
/* ---------------- Screens & navigation ---------------- */
let tab = 'today', stack = [];
const ICONS = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  course: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5h16M4 12h16M4 19h10"/></svg>',
  practice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 5v9M12 5v9M16 5v9"/></svg>',
  progress: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 20V10M12 20V4M19 20v-7"/></svg>'
};
function renderTabs() {
  $('#tabs').innerHTML = [['today','Today'],['course','Course'],['practice','Practice'],['progress','Progress']]
    .map(([k,t]) => `<button data-tab="${k}" class="${tab===k?'on':''}" aria-label="${t}">${ICONS[k]}${t}</button>`).join('');
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; if (Mic.on && !$('#layer').innerHTML) { Mic.subs.clear(); Mic.stop(); } tab = b.dataset.tab; stack = []; show(); scrollTo(0,0); });
function show() {
  hushVoice(); useCourse();
  renderTabs();
  const top = stack[stack.length-1];
  const html = top ? top() : ({ today: viewToday, course: viewCourse, practice: viewPractice, progress: viewProgress })[tab]();
  $('#app').innerHTML = html;
  practising = stack.length ? 1 : 0;
}
function push(fn) { stack.push(fn); show(); scrollTo(0,0); }
function pop() { stack.pop(); show(); }
const backBtn = (label='Back') => `<div class="top"><button class="back" data-act="back">‹ ${label}</button></div>`;

/* generic click routing */
const ACTIONS = {};
ACTIONS.say = (t, b) => {
  const was = b._on; hushVoice(); if (was) return;
  const u = new SpeechSynthesisUtterance(t.replace(/\bf \(forte\)/g, 'forte').replace(/\bp \(piano\)/g, 'piano').replace(/([A-G])\+([A-G])/g, '$1 and $2').replace(/\//g, ' or '));
  u.lang = 'en-GB'; u.rate = kid() ? 0.85 : 0.95; u.onend = u.onerror = () => { b._on = 0; b.textContent = '🔊 Read to me'; };
  b._on = 1; b.textContent = '■ Stop reading'; speechSynthesis.speak(u);
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const fn = ACTIONS[b.dataset.act]; if (fn) { e.preventDefault(); fn(b.dataset.arg, b); }
});
ACTIONS.back = () => { if (Mic.on && !$('#layer').innerHTML) { Mic.subs.clear(); Mic.stop(); } pop(); };
ACTIONS.tab = t => { tab = t; stack = []; show(); scrollTo(0,0); };

/* modal dialog */
function dialog(html, buttons = [['OK', null]]) {
  return new Promise(res => {
    const L = $('#layer'); const id = 'm' + Date.now();
    L.insertAdjacentHTML('beforeend', `<div class="modal" id="${id}" role="dialog" aria-modal="true"><div class="box">${html}<div class="row" style="margin-top:16px">${buttons.map((b,i)=>`<button class="btn ${b[2]||''} grow" data-i="${i}">${esc(b[0])}</button>`).join('')}</div></div></div>`);
    const m = document.getElementById(id); m._res = res;
    m.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; dialog.field = m.querySelector('[data-field]')?.value ?? null; m.remove(); res(buttons[+b.dataset.i][1]); });
  });
}

/* ---------------- Today ---------------- */
const weekKey = d => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return todayKey(x); }; // Monday of that week
function streakInfo() {
  // days in a row with at least 5 minutes; each week (Mon-Sun) has one streak freeze that covers a single missed day
  let n = 0; const used = new Set(), d = new Date();
  const ok = x => (S.minutes[todayKey(x)] || 0) >= 5;
  if (!ok(d)) d.setDate(d.getDate() - 1);   // today isn't over yet
  for (let i = 0; i < 1000; i++) {
    if (ok(d)) n++;
    else {
      const prev = new Date(d); prev.setDate(prev.getDate() - 1);
      if (n === 0 || used.has(weekKey(d)) || !ok(prev)) break;
      used.add(weekKey(d));
    }
    d.setDate(d.getDate() - 1);
  }
  return { n, freezeLeft: !used.has(weekKey(new Date())) };
}
function streak() { return streakInfo().n; }
const dailyGoal = () => +S.settings.goalMin || 15;
function ring(min) {
  const DAILY_GOAL = dailyGoal(), p = clamp(min / DAILY_GOAL, 0, 1), r = 26, c = 2 * Math.PI * r;
  return `<svg width="64" height="64" viewBox="0 0 64 64" aria-label="${Math.round(min)} of ${DAILY_GOAL} minutes"><circle cx="32" cy="32" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".18" stroke-width="7"/><circle cx="32" cy="32" r="${r}" fill="none" stroke="${p >= 1 ? '#1f7a4a' : 'var(--red)'}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c*p} ${c}" transform="rotate(-90 32 32)"/><text x="32" y="38" text-anchor="middle" font-size="17" font-weight="800" fill="currentColor">${Math.round(min)}</text></svg>`;
}
const FLAME = on => `<svg width="34" height="40" viewBox="0 0 24 28" aria-hidden="true"><path d="M12 1c1 5 7 7 7 15a7 7 0 0 1-14 0c0-4 2-6 3-8 0 3 1 4 2 4 0-4-1-7 2-11z" fill="${on ? '#ff7a1a' : '#cfc8c2'}"/><path d="M12 13c.5 3 4 4 4 8a4 4 0 0 1-8 0c0-2 1-3 2-4 0 1.5.6 2 1 2 0-2-.5-4 1-6z" fill="${on ? '#ffd23f' : '#e9e4df'}"/></svg>`;
function weekMinutes() { let t = 0; const d = new Date(); for (let i = 0; i < 7; i++) { t += S.minutes[todayKey(d)] || 0; d.setDate(d.getDate()-1); } return Math.round(t); }
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;

function viewToday() {
  const l = nextLesson(), doneN = LESSONS.filter(x => isDone(x.id)).length;
  const todayMin = Math.round(S.minutes[todayKey()] || 0);
  const mins = Object.values(l.minutes||{}).reduce((a,b)=>a+kMin(b),0);
  const pct = Math.round(doneN/LESSONS.length*100), beyond = S.beyond && LESSONS.every(l => isDone(l.id));
  const stave = `<div class="stave" aria-hidden="true"><span class="clef">\u{1D11E}</span><span class="notes">\u2669 \u266A</span></div>`;
  return `<div class="wrap">
  <div class="row" style="flex-wrap:nowrap"><h1 class="grow">${me().name ? `Hello, <em>${esc(me().name)}.</em>` : 'Hello, <em>ready to play?</em>'}</h1><button class="chip" data-act="who" aria-label="Switch learner"><i>${esc((me().name || 'L')[0].toUpperCase())}</i>${esc(me().name || 'Learner')} \u25BE</button></div>
  <p class="muted" style="margin-top:2px">${new Date().toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'})}</p>
  ${beyond ? `<div class="hero">${stave}<div class="eyebrow">Today\u2019s practice</div><h2 class="title">Past the starter course</h2><p>Try a fresh sight-reading tune, then your own pieces with the speed ladder.</p><button class="btn big" data-act="sight" data-arg="3">New sight-reading tune</button><div class="row" style="margin-top:8px;gap:20px">${currentLevel() ? `<button class="link" data-act="level" data-arg="${currentLevel().id}">My ${esc(currentLevel().title)} plan</button>` : ''}<button class="link" data-act="tab" data-arg="practice">More practice tools</button></div></div>` : ''}
  <div class="hero" ${beyond ? 'hidden' : ''}>${stave}
    <div class="eyebrow">Week ${l.week} \u00B7 Day ${l.day} \u00B7 ${isDone(l.id) ? 'done' : `about ${mins} min`}</div>
    <h2 class="title">${plain(l.title)}</h2>
    <p>${plain(l.goal)}</p>
    <button class="btn big" data-act="lesson" data-arg="${l.id}">${isDone(l.id) ? 'Review lesson' : 'Start today\u2019s lesson'}</button>
  </div>
  <div class="stats">
    <div class="stat">${FLAME(streak() > 0)}<b>${streak()}</b><span>day streak${streak() > 0 && streakInfo().freezeLeft ? ' \u00B7 1 rest day spare' : ''}</span></div>
    <div class="stat">${ring(S.minutes[todayKey()] || 0)}<span>${todayMin >= dailyGoal() ? 'goal reached!' : `of ${dailyGoal()} min today`}</span></div>
    <div class="stat"><b>${doneN}<small>/${LESSONS.length}</small></b><span>lessons done</span></div>
  </div>
  ${isIOS && !standalone ? `<div class="tip"><span class="grow">Add Piano Coach to your Home Screen so your progress stays in one place.</span><button class="link" data-act="a2hs">How</button></div>` : ''}
  ${!S.micOk ? `<div class="card"><h3>First time? Let the app hear your piano</h3><p class="small muted">One minute. Put your phone on the music stand, then test it.</p><div class="row" style="margin-top:10px;gap:18px"><button class="btn sm ghost" data-act="mictest">Set up listening</button><button class="link" data-act="keymap">Keyboard map</button></div></div>` : ''}
  <div class="card"><div class="row" style="flex-wrap:nowrap;align-items:flex-start"><div class="grow"><h3>Goal: ${esc(goalOf()[1])}</h3><p class="small muted">${esc(courseTitle()[0].toUpperCase() + courseTitle().slice(1))} \u00B7 ${dailyGoal()} min a day, 6 days a week</p></div><button class="link" data-act="goal">Change</button></div>
  <div class="bar" style="margin-top:10px"><i style="width:${pct}%"></i></div><p class="small muted">${pct}% done</p></div>
  </div>`;
}
ACTIONS.a2hs = () => dialog(`<h3>Add to your Home Screen</h3><p>In Safari, tap the Share button <b>\u2B06\uFE0E</b>, then <b>Add to Home Screen</b>.</p><p class="small muted">Always open Piano Coach from that icon so your progress stays in one place.</p>`);

/* ---------------- Course map ---------------- */
function journeySVG() {
  const W = 340, rowH = 58, pts = [];
  const NW = C.weeks.length, LAST = NW - 1;
  for (let i = 0; i < NW; i++) { const row = Math.floor(i / 4), col = i % 4, x = 40 + (row % 2 ? 3 - col : col) * 87, y = 48 + row * rowH * 1.4; pts.push([x, y]); }
  const ex = [W - 40 + (pts[LAST][0] > 170 ? 0 : -260), pts[LAST][1] + rowH * 1.4]; const flag = [pts[LAST][0], ex[1]];
  let d = `M${pts[0][0]} ${pts[0][1]}`; for (let i = 1; i < NW; i++) { const [x0,y0] = pts[i-1], [x,y] = pts[i]; d += y === y0 ? ` L${x} ${y}` : ` C${x0 + (x0 > 170 ? 50 : -50)} ${y0} ${x + (x > 170 ? 50 : -50)} ${y} ${x} ${y}`; }
  d += ` C${pts[LAST][0] + (pts[LAST][0] > 170 ? 50 : -50)} ${pts[LAST][1]} ${flag[0] + (flag[0] > 170 ? 50 : -50)} ${flag[1]} ${flag[0]} ${flag[1]}`;
  const cur = nextLesson().week; let s = `<path d="${d}" fill="none" stroke="var(--line)" stroke-width="8" stroke-linecap="round" stroke-dasharray="2 12"/>`;
  pts.forEach(([x,y], i) => { const w = i + 1, ls = LESSONS.filter(l => l.week === w), dn = ls.filter(l => isDone(l.id)).length, full = dn === ls.length, here = w === cur && !full;
    s += `<a href="#week-${w}" aria-label="Week ${w}"><circle cx="${x}" cy="${y}" r="${here ? 21 : 18}" fill="${full ? '#1f7a4a' : here ? 'var(--red)' : 'var(--bg)'}" stroke="${full ? '#1f7a4a' : here ? 'var(--red)' : 'var(--line)'}" stroke-width="3"/>
      ${dn && !full ? `<circle cx="${x}" cy="${y}" r="18" fill="none" stroke="#1f7a4a" stroke-width="4" stroke-dasharray="${113*dn/ls.length} 113" transform="rotate(-90 ${x} ${y})"/>` : ''}
      <text x="${x}" y="${y + 5}" text-anchor="middle" font-size="15" font-weight="800" fill="${full || here ? '#fff' : 'currentColor'}">${full ? '✓' : w}</text></a>`;
    if (here) s += `<text x="${x}" y="${y - 28}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--red)">you are here</text>`;
    const mile = C.stages.find(g => g.to === w && i < LAST);
    if (mile && !here) s += `<text x="${x}" y="${y - 27}" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">\u2605 ${esc(mile.flag.replace(' exam', ''))}</text>`; });
  s += `<g transform="translate(${flag[0]} ${flag[1]})"><line x1="0" y1="14" x2="0" y2="-22" stroke="currentColor" stroke-width="3"/><path d="M0 -22 L26 -14 L0 -6Z" fill="var(--red)"/><text x="${flag[0] > 170 ? -10 : 34}" y="8" text-anchor="${flag[0] > 170 ? 'end' : 'start'}" font-size="14" font-weight="800" fill="currentColor">${esc(C.meta.flag || 'Initial Grade exam')}</text></g>`;
  return `<div class="card" style="padding:8px"><svg viewBox="0 0 ${W} ${flag[1] + 30}" style="width:100%;height:auto;color:var(--ink)" role="img" aria-label="Journey map: ${NW} weeks to ${esc(C.meta.flag || 'the Initial Grade exam')}">${s}</svg></div>`;
}
function viewCourse() {
  const nl = nextLesson(), cur = nl.week;
  const lessonList = ls => `<div class="list">${ls.map(l => { const dn = isDone(l.id), nx = l.id === nl.id && !dn, lk = !unlocked(l);
      return `<button class="item ${dn?'done':nx?'next':lk?'locked':''}" data-act="lesson" data-arg="${l.id}"><span class="ic">${dn?'\u2713':lk?'\u{1F512}\uFE0E':l.day}</span><span class="t">${plain(l.title)}<small>${dn && S.done[l.id] !== -1 ? starRow(lessonStars(l)) + ' \u00B7 ' : ''}${plain(l.goal)}</small></span><span class="chev">\u203A</span></button>`; }).join('')}</div>`;
  const wkInfo = w => { const ls = LESSONS.filter(l => l.week === w.week); return [ls, ls.filter(l => isDone(l.id)).length]; };
  const cw = C.weeks.find(w => w.week === cur) || C.weeks[0], [cls, cd] = wkInfo(cw);
  const stageList = C.stages.map((g, gi) => { const wks = C.weeks.filter(w => w.week >= g.from && w.week <= g.to), ls = LESSONS.filter(l => l.week >= g.from && l.week <= g.to), dn = ls.filter(l => isDone(l.id)).length;
    return `<div class="stage"><span class="eyebrow">Stage ${gi + 1} \u00B7 weeks ${g.from}\u2013${g.to} \u00B7 ${dn} of ${ls.length} done</span><h3>${esc(g.title)}</h3><p class="small muted">Ends with: ${esc(g.flag)}${g.id === 'g1' && LEVELS.levels.some(L => L.id === 'g1') ? ` \u00B7 <button class="link small" data-act="level" data-arg="g1" style="min-height:auto">Grade 1 exam details</button>` : ''}</p></div>
    <div class="list">${wks.filter(w => w.week !== cw.week).map(w => { const [wl, d] = wkInfo(w);
      return `<details class="wk" id="week-${w.week}"><summary><span class="ic ${d===wl.length?'done':''}">${d===wl.length?'\u2713':w.week}</span><span class="t">${esc(w.theme)}<small>Week ${w.week} \u00B7 ${d} of ${wl.length} done</small></span><span class="chev">\u203A</span></summary>${lessonList(wl)}</details>`; }).join('')}${cw.week >= g.from && cw.week <= g.to ? `<p class="small muted" style="margin:0 4px">Week ${cw.week} is this week, shown at the top.</p>` : ''}</div>`; }).join('');
  return `<div class="wrap"><h1>Your course</h1>
  <p class="muted">${C.stages.length > 1 ? `One path from your first lesson to Grade 1, easiest first. ` : ''}${C.weeks.length} weeks \u00B7 6 short lessons a week \u00B7 finish a lesson to open the next.</p>
  <div class="eyebrow" style="margin-top:20px">This week \u00B7 ${esc(stageOf(cw.week).title)} \u00B7 ${cd} of ${cls.length} done</div>
  <h2 id="week-${cw.week}" style="margin-top:2px">Week ${cw.week}: ${esc(cw.theme)}</h2>${lessonList(cls)}
  <h2>Your journey</h2>${journeySVG()}
  <h2>All weeks</h2>${stageList}
  ${pathHtml()}</div>`;
}
document.addEventListener('click', e => { const a = e.target.closest?.('a[href^="#week-"]'); if (!a) return; e.preventDefault(); const t = document.getElementById(a.getAttribute('href').slice(1)); if (!t) return; if (t.tagName === 'DETAILS') t.open = true; t.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
ACTIONS.lesson = async id => {
  const l = LESSONS[lessonIdx(id)];
  if (!unlocked(l)) {
    const ok = await dialog(`<h3>Skip ahead?</h3><p>This lesson opens after you finish the one before. You can still open it now if you already know the earlier material.</p>`, [['Not now', false, 'ghost'], ['Open it', true]]);
    if (!ok) return; S.done['skip:'+id] = true; save();
  }
  push(() => viewLesson(id));
};

/* ---------------- Lesson player ---------------- */
const KIND_LABEL = { play_along: 'Play along', scale: 'Scale', song: 'Song', rhythm_tap: 'Rhythm', sight_read: 'Sight-reading' };
function viewLesson(id) {
  const l = LESSONS[lessonIdx(id)], m = l.minutes || {};
  const exs = l.exercises.filter(e => EX[e]);
  const exList = exs.length ? `<div class="list" style="margin-top:10px">${exs.map(e => `<button class="item" data-act="ex" data-arg="${e}|${l.id}"><span class="ic">♪</span><span class="t">${plain(EX[e].title)}<small>${KIND_LABEL[EX[e].kind]||''}${bestStars(e)}</small></span><span class="chev">›</span></button>`).join('')}</div>` : '';
  return `<div class="wrap">${backBtn()}
  <div class="small muted">Week ${l.week} · Day ${l.day}</div><h1>${plain(l.title)}</h1><p>${plain(l.goal)}</p>
  <div class="step on"><h3><span class="pill">1</span> Warm-up <span class="muted small">${kMin(m.warmup||3)} min</span></h3><p>${plain(l.warmup)}</p>${sayBtn(l.warmup)}${timerBtn(kMin(m.warmup||3))}</div>
  <div class="step on"><h3><span class="pill">2</span> Learn <span class="muted small">${kMin(m.main||10)} min</span></h3><p>${plain(l.main)}</p>${sayBtn(l.main)}${aidsFor(l.id)}${exList}</div>
  <div class="step on"><h3><span class="pill">3</span> Check <span class="muted small">${kMin(m.check||3)} min</span></h3><p>${plain(l.check)}</p>${sayBtn(l.check)}${kid() ? '<p class="small muted">Child mode: one good run is enough, and the pass marks are a little lower.</p>' : ''}${checkWidget(l)}</div>
  <div style="margin:22px 0">${isDone(l.id) ? `<p class="pill ok">Lesson done ✓</p> <span style="font-size:22px">${starRow(lessonStars(l))}</span><button class="btn ghost big" style="margin-top:10px" data-act="undone" data-arg="${l.id}">Mark as not done</button>`
    : `<button class="btn ok big" data-act="finish" data-arg="${l.id}">I finished this lesson</button><p class="small muted" style="text-align:center">You can finish even if the check isn\u2019t perfect yet. Your results are saved for your weekly check-in.</p>`}</div>
  </div>`;
}
function aidsFor(id) { const km = ['w01d2','w01d3','w01d4','w02d1'].includes(id) ? `<button class="btn sm" data-act="keymap" style="margin:8px 0">🎹 Open the keyboard map</button>` : ''; const ids = window.AIDS?.byLesson[id] || []; if (!ids.length) return km; return `${km}<div class="card" style="padding:10px"><h3 style="margin:4px 6px 0">Picture guide</h3>${ids.map(a => AIDS.get(a)).join('')}</div>`; }
function lessonStars(l) {
  if (!S.done[l.id] || S.done[l.id] === -1) return 0;
  const c = l.criteria || {}, runs = S.runs.filter(r => r.lesson === l.id);
  if (['video_review','self_check','articulation','mock_exam'].includes(c.type) || (!runs.length && ['accuracy','rhythm'].includes(c.type) && !l.exercises.some(e => EX[e]))) {
    const ticked = Object.keys(S.notes).filter(k => k.startsWith(l.id + ':') && S.notes[k]).length; return ticked >= 2 ? 3 : ticked ? 2 : 1;
  }
  if (!runs.length) return 1;
  const goal = c.min_note_accuracy_pct || c.min_timing_accuracy_pct || c.min_pct || c.min_avg_pct || 85;
  const good = runs.filter(r => r.pct >= goal);
  if (!good.length) return 1;
  const great = good.some(r => (r.steady == null ? r.pct >= 95 : r.steady >= 80 && r.pct >= Math.max(goal, 90)));
  return great ? 3 : 2;
}
const starRow = n => n ? `<span style="color:#e0a200;letter-spacing:1px">${'★'.repeat(n)}</span><span style="color:var(--line)">${'★'.repeat(3-n)}</span>` : '';
function bestStars(e) { const b = S.best[e]; return b ? ` · ${'★'.repeat(b)}${'☆'.repeat(3-b)}` : ''; }
function timerBtn(min) { return `<button class="btn sm ghost" data-act="timer" data-arg="${min}">⏱ Start ${min}-minute timer</button>`; }
ACTIONS.timer = (min, b) => {
  if (b._t) { clearInterval(b._t); b._t = 0; b.textContent = `⏱ Start ${min}-minute timer`; return; }
  ac(); let left = min * 60;
  const upd = () => { b.textContent = `⏱ ${Math.floor(left/60)}:${String(left%60).padStart(2,'0')} left · tap to stop`; };
  upd(); b._t = setInterval(() => { left--; if (!document.body.contains(b)) { clearInterval(b._t); return; } if (left <= 0) { clearInterval(b._t); b._t = 0; b.textContent = '✓ Time is up'; chime(); } else upd(); }, 1000);
};
ACTIONS.finish = async id => {
  S.done[id] = Date.now(); save(); chime();
  const l = LESSONS[lessonIdx(id)], nx = LESSONS[lessonIdx(id)+1];
  const n = lessonStars(l); confetti();
  const go = await dialog(`${starsHtml(n)}<h3>Lesson complete!</h3><p>“${plain(l.title)}” is finished.${nx ? ` Next time: <b>${plain(nx.title)}</b>.` : ''}</p><p class="small muted">${n < 3 ? 'Stars come from accuracy and a steady beat, not speed. Replay the lesson any time to earn more.' : 'Three stars: accurate and steady. Brilliant!'}</p>`, [['Back to course', 'course', 'ghost'], ['Home', 'home']]);
  stack = []; tab = go === 'course' ? 'course' : 'today'; show();
};
ACTIONS.undone = id => { delete S.done[id]; save(); show(); };

/* Check step: one widget per criteria type */
function cleanRuns(exId, lessonId, minPct) { return S.runs.filter(r => r.ex === exId && r.lesson === lessonId && r.pct >= minPct).length; }
function checkWidget(l) {
  const c = l.criteria || {}, t = c.type;
  const playEx = l.exercises.filter(e => EX[e] && EX[e].kind !== 'sight_read');
  if ((t === 'accuracy' || t === 'rhythm') && playEx.length) {
    const need = kRuns(c.clean_runs);
    const lines = playEx.map(e => { const pct = kPct(EX[e].kind === 'rhythm_tap' ? (c.min_timing_accuracy_pct || 85) : (c.min_note_accuracy_pct || 85));
      const n = Math.min(need, cleanRuns(e, l.id, pct));
      return `<button class="item ${n>=need?'done':''}" data-act="ex" data-arg="${e}|${l.id}"><span class="ic">${n>=need?'✓':n}</span><span class="t">${plain(EX[e].title)}<small>${n}/${need} runs at ${pct}% or better${c.min_bpm ? ` · speed goal ${c.min_bpm} beats a minute` : ''}</small></span><span class="chev">›</span></button>`; }).join('');
    return `<p class="small muted">The app counts your good runs here:</p><div class="list">${lines}</div>`;
  }
  if (t === 'note_flash') return `<button class="btn sm" data-act="flash" data-arg="${l.id}">Start note quiz (${kCards(c.cards)} cards)</button>${quizResult(l.id)}`;
  if (t === 'interval_flash') return `<button class="btn sm" data-act="interval" data-arg="${l.id}">Start interval quiz (${kCards(c.cards)} cards)</button>${quizResult(l.id)}`;
  if (t === 'ear_quiz') return `<button class="btn sm" data-act="ear" data-arg="${l.id}">Start listening quiz (${kCards(c.questions)} questions)</button>${quizResult(l.id)}`;
  if (t === 'sight_read') return `<button class="btn sm" data-act="sight" data-arg="${sightLevel(l)}|${l.id}">Start sight-reading (${c.cards} new tunes)</button>${quizResult(l.id)}`;
  if (t === 'dynamics') return `<button class="btn sm" data-act="dyn" data-arg="${l.id}">Open loud/soft meter</button>${quizResult(l.id)}`;
  if (t === 'tempo_ladder') return `<button class="btn sm" data-act="ladder" data-arg="${l.id}">Open speed ladder</button>`;
  if (t === 'run_through' || t === 'no_stop') return `<button class="btn sm" data-act="runthrough" data-arg="${l.id}">Open run-through timer</button>${quizResult(l.id)}`;
  if (t === 'progress_check') {
    const exs = l.exercises.filter(playable), avg = exs.length ? Math.round(exs.reduce((a,e) => a + bestPct(e), 0) / exs.length) : 0;
    return `<p>Your best scores: ${exs.map(e => `${esc(EX[e].title)}: <b>${bestPct(e)}%</b>`).join(' · ')}</p><p>Average <b>${avg}%</b> (goal ${c.min_avg_pct}%). ${avg >= c.min_avg_pct ? '<span class="pill ok">Passed</span>' : 'Play each one above to update it.'}</p>`;
  }
  if (t === 'video_review') return ticks(l.id, ['I filmed 30 to 60 seconds from the side (or someone watched me play)', 'Feet flat, back tall, wrists level, fingers curved', 'I watched it back, or showed a teacher or grown-up']) + `<p class="small muted">Tip: for a posture check from Claude, send a still photo taken from the side with your weekly report.</p>`;
  if (t === 'mock_exam') return ticks(l.id, ['I said my name and each piece title', 'I played everything in one take without stopping', 'I watched it back and wrote down a mark for notes, beat, sound, loud and soft, and confidence']);
  if (t === 'self_check') {
    const qs = c.questions || ['What went well today?', 'What was hardest?', 'What will you practise next time?'];
    return qs.map((q,i) => `<label class="small"><b>${esc(q)}</b><textarea rows="2" data-note="${l.id}:${i}">${esc(S.notes[l.id+':'+i]||'')}</textarea></label>`).join('');
  }
  if (t === 'articulation') return ticks(l.id, ['Smooth notes join with no gap (legato)', 'Bouncy notes are short and light (staccato)', 'I can hear a clear difference between them']);
  return ticks(l.id, ['I played it twice without big mistakes', 'I kept a steady beat']);
}
function sightLevel(l) { const e = l.exercises.find(x => EX[x]?.kind === 'sight_read'); return e ? +e.slice(-1) : 1; }
function bestPct(e) { return S.runs.filter(r => r.ex === e).reduce((m,r) => Math.max(m, r.pct), 0); }
function quizResult(id) { const q = S.runs.filter(r => r.lesson === id && r.ex.startsWith('@')); if (!q.length) return ''; const b = Math.max(...q.map(r => r.pct)); return ` <p class="small">Best so far: <b>${b}%</b></p>`; }
function ticks(id, items) { return items.map((t,i) => `<label class="tick"><input type="checkbox" data-tick="${id}:${i}" ${S.notes[id+':t'+i]?'checked':''}><span>${esc(t)}</span></label>`).join(''); }
document.addEventListener('change', e => { const t = e.target.dataset.tick; if (t) { const [id,i] = t.split(':'); S.notes[id+':t'+i] = e.target.checked; save(); } });
document.addEventListener('input', e => { const n = e.target.dataset.note; if (n) { S.notes[n] = e.target.value; save(); } });

function logRun(ex, lesson, pct, extra = {}) {
  S.runs.push(Object.assign({ ex, lesson: lesson || null, pct: Math.round(pct), t: Date.now() }, extra));
  if (S.runs.length > 3000) S.runs = S.runs.slice(-3000);
  if (!ex.startsWith('@')) { const st = starsFor(pct); S.best[ex] = Math.max(S.best[ex] || 0, st); }
  save();
}
const starsFor = p => p >= 95 ? 3 : p >= 85 ? 2 : p >= 60 ? 1 : 0;
const starsHtml = n => `<div class="stars">${'★'.repeat(n)}<span class="off">${'★'.repeat(3-n)}</span></div>`;

/* ---------------- Staff drawing (SVG) ---------------- */
const TREB_TOP = 38, BASS_TOP = 26; // F5 and A3 as diatonic steps
/* On a grand staff a hand that plays one note while the other hand moves really holds that note: work out how long (up to the bar line). */
const STD_DUR = [0.5, 0.75, 1, 1.5, 2, 3, 4];
function holdDurs(steps, clefs, bpb) {
  const clefOf = n => clefs === 'grand' ? (inBass(n) ? 'bass' : 'treble') : clefs;
  let beat = 0; const starts = steps.map(s => { const b = beat; beat += s.dur; return b; });
  return steps.map((s, i) => {
    const o = {}; if (s.rest) return o;
    ['treble', 'bass'].forEach(c => {
      if (!s.notes.some(n => clefOf(n) === c)) return;
      let d = s.dur;
      if (clefs === 'grand' && bpb) { const barEnd = (Math.floor(starts[i] / bpb + 1e-6) + 1) * bpb;
        for (let j = i + 1; j < steps.length && starts[j] < barEnd - 1e-6; j++) { if (steps[j].rest || steps[j].notes.some(n => clefOf(n) === c)) break; d += steps[j].dur; } }
      o[c] = STD_DUR.includes(d) ? d : s.dur;
    });
    return o;
  });
}
function staffSVG(steps, opt = {}) {
  const sp = 5, clefs = opt.clefs, cur = opt.cur ?? -1, names = S.settings.names;
  const clefOf = n => clefs === 'grand' ? (inBass(n) ? 'bass' : 'treble') : clefs;
  const topClef = clefs === 'bass' ? 'bass' : 'treble', topSteps = steps.flatMap(s => s.notes.filter(n => clefOf(n) === topClef).map(n => n.step));
  const pad = Math.max(0, 34 - (40 + ((topClef === 'bass' ? BASS_TOP : TREB_TOP) - Math.max(...topSteps, 0)) * sp)) + (clefs === 'treble' ? 0 : 0);
  const lowSteps = clefs === 'grand' ? [] : steps.flatMap(s => s.notes.map(n => n.step)), lowPad = lowSteps.length ? Math.max(0, (40 + ((topClef === 'bass' ? BASS_TOP : TREB_TOP) - Math.min(...lowSteps)) * sp) - 108) : 0;
  const trebY = 40 + pad, bassY = (clefs === 'grand' ? 130 : 40) + pad, H = (clefs === 'grand' ? 230 : 140) + pad + lowPad;
  const yOf = (step, clef) => clef === 'bass' ? bassY + (BASS_TOP - step)*sp : trebY + (TREB_TOP - step)*sp;
  const bpb = opt.beatsPerBar || 0, hold = holdDurs(steps, clefs, bpb);
  let x = bpb ? 84 : 62; const xs = [];
  let beat = 0, body = '', barX0 = x - 16, bar = { t: false, b: false, rest: false }; const bars = [];
  const wholeRest = (cx, y0, col) => `<rect x="${cx-6}" y="${y0+10}" width="12" height="5" fill="${col}"/>`;
  steps.forEach((s, i) => {
    xs.push(x);
    const col = i < cur ? '#9aa39e' : i === cur ? '#C8321C' : '#1b1a19';
    if (i === cur) body += `<rect x="${x-14}" y="8" width="28" height="${H-16}" rx="8" fill="#fbe4e5"/>`;
    if (s.rest) {
      const ry = clefs === 'bass' ? bassY : trebY, fullBar = bpb && s.dur === bpb && Math.abs(beat % bpb) < 1e-6;
      if (fullBar) bar.rest = true;
      if (s.dur >= 4 || fullBar) body += wholeRest(x, ry, col);
      else if (s.dur >= 2) body += `<rect x="${x-6}" y="${ry+15}" width="12" height="5" fill="${col}"/>${s.dur===3?`<circle cx="${x+10}" cy="${ry+17}" r="1.8" fill="${col}"/>`:''}`;
      else body += `<path d="M${x-3} ${ry+5} l6 7 l-5 6 l6 7 c-5 -2 -8 1 -4 5" fill="none" stroke="${col}" stroke-width="2.2"/>`;
      if (clefs !== 'grand') bar[clefs === 'bass' ? 'b' : 't'] = true; else bar.t = true;
    } else {
      ['treble', 'bass'].forEach(cl => {
        const grp = s.notes.filter(n => clefOf(n) === cl); if (!grp.length) return;
        bar[cl === 'bass' ? 'b' : 't'] = true;
        const d = hold[i][cl] ?? s.dur, base = cl === 'bass' ? 18 : 30, top = cl === 'bass' ? 26 : 38, hollow = d >= 2;
        grp.forEach(n => {
          const y = yOf(n.step, cl);
          for (let L = base - 2; L >= n.step; L -= 2) body += `<line x1="${x-10}" x2="${x+10}" y1="${yOf(L,cl)}" y2="${yOf(L,cl)}" stroke="#1b1a19" stroke-width="1.3"/>`;
          for (let L = top + 2; L <= n.step; L += 2) body += `<line x1="${x-10}" x2="${x+10}" y1="${yOf(L,cl)}" y2="${yOf(L,cl)}" stroke="#1b1a19" stroke-width="1.3"/>`;
          body += `<ellipse cx="${x}" cy="${y}" rx="6.2" ry="4.6" transform="rotate(-20 ${x} ${y})" fill="${hollow?'#fff':col}" stroke="${col}" stroke-width="${hollow?2:1}"/>`;
          if (n.acc) body += `<text x="${x-17}" y="${y+5}" font-size="16" fill="${col}">${n.acc>0?'♯':'♭'}</text>`;
          if (d === 1.5 || d === 3 || d === 0.75) body += `<circle cx="${x+10}" cy="${y-(n.step%2?0:2)}" r="1.8" fill="${col}"/>`;
        });
        if (d < 4) {
          const mid = cl === 'bass' ? 22 : 34, up = grp[0].step < mid, sx = up ? x + 5.6 : x - 5.6, y = yOf(grp[0].step, cl);
          const ys = grp.map(n => yOf(n.step, cl)), y1 = up ? Math.max(...ys) : Math.min(...ys), y2 = up ? Math.min(...ys) - 32 : Math.max(...ys) + 32;
          body += `<line x1="${sx}" x2="${sx}" y1="${y1}" y2="${y2}" stroke="${col}" stroke-width="1.5"/>`;
          if (d <= 0.5) body += `<path d="M${sx} ${y2} q9 ${up?8:-8} 6 ${up?18:-18}" fill="none" stroke="${col}" stroke-width="2"/>`;
          if (s.stacc) body += `<circle cx="${x}" cy="${up ? y + 10 : y - 10}" r="1.8" fill="${col}"/>`;
        }
      });
      if (opt.fingers?.[i]) body += `<text x="${x}" y="20" font-size="13" text-anchor="middle" fill="#2457c5" font-weight="700">${opt.fingers[i]}</text>`;
      if (names) body += `<text x="${x}" y="${H-8}" font-size="12" text-anchor="middle" fill="${i===cur?'#C8321C':'#6b6460'}" font-weight="${i===cur?700:500}">${s.notes.map(prettyName).join('·')}</text>`;
    }
    beat += s.dur;
    const w = 40 + Math.min(s.dur, 2) * 9;
    x += w;
    if (bpb && Math.abs(beat % bpb) < 1e-6) { const bx = x - w/2 + 2; bars.push(Object.assign({ x0: barX0, x1: i < steps.length - 1 ? bx : x }, bar)); barX0 = bx; bar = { t: false, b: false, rest: false }; if (i < steps.length - 1) body += barline(bx); }
  });
  // a hand with nothing to play in a bar gets a whole-bar rest, as in printed music
  if (clefs === 'grand') bars.forEach(b => { const cx = (b.x0 + b.x1) / 2; if (!b.b) body += wholeRest(cx, bassY, '#1b1a19'); if (!b.t) body += wholeRest(cx, trebY, '#1b1a19'); });
  const W = x + 20;
  function barline(bx) { return clefs === 'grand' ? `<line x1="${bx}" x2="${bx}" y1="${trebY}" y2="${bassY+40}" stroke="#1b1a19"/>` : `<line x1="${bx}" x2="${bx}" y1="${trebY}" y2="${trebY+40}" stroke="#1b1a19"/>`; }
  let lines = '';
  const staffLines = y0 => [0,1,2,3,4].map(k => `<line x1="8" x2="${W-8}" y1="${y0+k*10}" y2="${y0+k*10}" stroke="#1b1a19" stroke-width="1"/>`).join('');
  const timeSig = y0 => bpb ? `<text x="56" y="${y0+19}" font-size="25" font-weight="800" font-family="Georgia,'Times New Roman',serif" text-anchor="middle" fill="#1b1a19">${bpb}</text><text x="56" y="${y0+39}" font-size="25" font-weight="800" font-family="Georgia,'Times New Roman',serif" text-anchor="middle" fill="#1b1a19">4</text>` : '';
  if (clefs !== 'bass') lines += staffLines(trebY) + `<text x="10" y="${trebY+35}" font-size="44" fill="#1b1a19">𝄞</text>` + timeSig(trebY);
  if (clefs !== 'treble') lines += staffLines(bassY) + `<text x="12" y="${bassY+31}" font-size="34" fill="#1b1a19">𝄢</text>` + timeSig(bassY);
  if (clefs === 'grand') lines += `<line x1="8" x2="8" y1="${trebY}" y2="${bassY+40}" stroke="#1b1a19" stroke-width="2"/>`;
  lines += `<line x1="${W-8}" x2="${W-8}" y1="${trebY}" y2="${clefs==='grand'?bassY+40:trebY+40}" stroke="#1b1a19" stroke-width="2"/><line x1="${W-12}" x2="${W-12}" y1="${trebY}" y2="${clefs==='grand'?bassY+40:trebY+40}" stroke="#1b1a19" stroke-width="1"/>`;
  return { svg: `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sheet music for this exercise">${lines}${body}</svg>`, xs };
}

/* ---------------- Keyboard drawing ---------------- */
function kbRange(midis) {
  let lo = Math.min(...midis), hi = Math.max(...midis);
  lo = Math.floor(lo/12)*12; hi = Math.ceil((hi+1)/12)*12 - 1;
  if (hi - lo < 23) { if (lo >= 60) hi = lo + 23; else hi = lo + 23; }
  return [lo, hi];
}
function keyboardSVG(lo, hi, marks = {}) {
  const whites = []; for (let m = lo; m <= hi; m++) if (SEMI.includes(m % 12)) whites.push(m);
  const ww = 30, W = whites.length * ww, H = 130; let s = '';
  whites.forEach((m, i) => {
    const mk = marks[m];
    s += `<rect x="${i*ww}" y="0" width="${ww}" height="${H}" rx="3" fill="${mk ? mk.fill : '#fff'}" stroke="#7c7470"/>`;
    if (S.settings.names || m === 60) s += `<text x="${i*ww+ww/2}" y="${H-10}" text-anchor="middle" font-size="12" fill="${mk?'#fff':'#6b6460'}" font-weight="600">${LET[SEMI.indexOf(m%12)]}${m===60?'':''}</text>`;
    if (m === 60) s += `<circle cx="${i*ww+ww/2}" cy="${H-30}" r="3.5" fill="${mk?'#fff':'#C8321C'}"/>`;
    if (mk?.label) s += `<text x="${i*ww+ww/2}" y="${H-44}" text-anchor="middle" font-size="16" font-weight="800" fill="#fff">${mk.label}</text>`;
  });
  for (let m = lo; m <= hi; m++) {
    if (SEMI.includes(m % 12)) continue;
    const wi = whites.indexOf(m - 1); if (wi < 0) continue;
    const mk = marks[m], x = (wi+1)*ww - 9;
    s += `<rect x="${x}" y="0" width="18" height="${H*0.62}" rx="2" fill="${mk ? mk.fill : '#1b1a19'}"/>`;
    if (mk?.label) s += `<text x="${x+9}" y="${H*0.62-8}" text-anchor="middle" font-size="12" font-weight="800" fill="#fff">${mk.label}</text>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" aria-label="Keyboard">${s}</svg>`;
}

/* ---------------- Exercise player (wait mode with mic) ---------------- */
let P = null; // current player state
ACTIONS.ex = arg => { const [id, lesson] = arg.split('|'); openPlayer(id, lesson && lesson !== 'undefined' ? lesson : null); };
function closeLayer() { stopAll(); $('#layer').innerHTML = ''; practising = stack.length ? 1 : 0; show(); }
function stopAll() { Mic.subs.clear(); Mic.stop(); if (P?.metro) clearInterval(P.metro); if (P?.demoTimers) P.demoTimers.forEach(clearTimeout); if (P?.rTimers) P.rTimers.forEach(clearTimeout); if (P) { P.taps = null; P.running = false; } hush(); }
ACTIONS.close = () => closeLayer();

function openPlayer(id, lesson, custom) {
  const ex = custom || EX[id]; if (!ex) return;
  if (ex.kind === 'rhythm_tap') return openRhythm(id, lesson);
  if (ex.kind === 'sight_read') return ACTIONS.sight((+id.slice(-1)||1) + '|' + (lesson||''));
  const hands = ex.hand === 'B' ? 'B' : ex.hand || 'R';
  P = { id, lesson, ex, hand: hands, twoHand: ex.hand === 'R' && /each hand/i.test(ex.title), mode: 'play', idx: 0, right: 0, wrong: 0, times: [], tempo: ex.bpm || 60, listening: false, judgedOnset: -1, judgedPc: -1 };
  buildSteps(); practising++; renderPlayer();
}
function buildSteps() {
  let all = parseNotes(P.ex.notes);
  const h = P.hand;
  if (P.twoHand && h === 'L') { let sh = 12; const lo0 = Math.min(...all.flatMap(s => s.notes.map(n => n.midi))); if (lo0 - 12 >= 53) sh = 24; all = all.map(s => Object.assign({}, s, { notes: s.notes.map(n => Object.assign({}, n, { midi: n.midi - sh, oct: n.oct - sh/12, step: n.step - 7*sh/12, name: n.letter + (n.acc > 0 ? '#' : n.acc < 0 ? 'b' : '') + (n.oct - sh/12) })) })); }
  let steps = all.map(s => {
    if (s.rest || P.ex.hand !== 'B' || h === 'B') return s;
    const ns = s.notes.filter(n => h === 'R' ? !inBass(n) : inBass(n));
    return ns.length ? Object.assign({}, s, { notes: ns }) : Object.assign({}, s, { rest: true, notes: [], held: true });
  });
  if (P.ex.hand === 'B' && h !== 'B') { // merge rests created by filtering into the previous note so the music reads well
    const m = []; steps.forEach(s => { if (s.held && m.length && !m[m.length-1].rest) m[m.length-1] = Object.assign({}, m[m.length-1], { dur: m[m.length-1].dur + s.dur }); else m.push(s); }); steps = m;
  }
  P.steps = steps;
  P.play = steps.map((s,i) => s.rest ? -1 : i).filter(i => i >= 0);
  const midis = steps.flatMap(s => s.notes.map(n => n.midi));
  P.range = kbRange(midis.length ? midis : [60]);
  const lo = Math.min(...midis), hi = Math.max(...midis);
  P.clefs = P.ex.hand === 'B' && h === 'B' ? 'grand' : (P.ex.hand === 'L' || h === 'L' || hi < 60) ? (hi <= 67 ? 'bass' : 'grand') : (lo < 53 ? 'grand' : 'treble');
  P.fingers = fingersFor(P.ex, steps, h); P.fingersL = h === 'B' ? fingersFor(P.ex, steps, 'L') : null;
  P.bpb = /3\/4/.test(P.ex.time||'') ? 3 : /2\/4/.test(P.ex.time||'') ? 2 : P.ex.kind === 'scale' ? 0 : 4;
  P.idx = 0; P.right = 0; P.wrong = 0; P.times = []; P.lastWrong = null; P.finished = false;
}
function exNote(ex) { if (!ex.note) return /s/.test(ex.notes||'') ? '' : ''; const t = /'s'/.test(ex.note) ? 'A dot above or below a note means play it short and bouncy (staccato).' : ex.note; return `<p class="small muted">${esc(t)}</p>`; }
function curStep() { return P.steps[P.play[P.idx]]; }
function renderPlayer() {
  const ex = P.ex, s = curStep(), done = P.idx >= P.play.length;
  const st = staffSVG(P.steps, { clefs: P.clefs, cur: done ? P.steps.length : P.play[P.idx], fingers: P.fingers, beatsPerBar: P.bpb });
  const marks = {};
  if (s && !done) s.notes.forEach(n => marks[n.midi] = { fill: '#C8321C', label: (P.fingersL && inBass(n) ? P.fingersL : P.fingers)?.[P.play[P.idx]] || '' });
  if (P.heard != null) marks[P.heard.m] = Object.assign({}, marks[P.heard.m] || {}, { fill: P.heard.ok ? '#1f7a4a' : '#d97a00' });
  const name = s ? s.notes.map(prettyName).join(' + ') : '';
  const finger = P.fingers?.[P.play[P.idx]];
  const pct = P.right + P.wrong ? Math.round(P.right / (P.right + P.wrong) * 100) : 100;
  $('#layer').innerHTML = `<div class="player"><div class="wrap">
    <div class="top"><button class="back" data-act="close">✕ Close</button><div class="grow"></div>${P.ex.hand==='B'||P.twoHand?`<div class="seg" style="width:${P.twoHand?150:200}px">${(P.twoHand?['R','L']:['R','L','B']).map(h=>`<button class="${P.hand===h?'on':''}" data-act="hand" data-arg="${h}">${h==='R'?'Right':h==='L'?'Left':'Both'}</button>`).join('')}</div>`:''}</div>
    <h2 style="margin-top:4px">${plain(ex.title)}</h2>
    ${exNote(ex)}
    <div class="say ${P.glow && Date.now() - P.glow < 400 ? 'glow' : ''}" id="say">${done ? 'Finished!' : P.listening ? `Play <span style="color:var(--red)">${esc(name)}</span>${finger?`<small>finger ${finger}</small>`:'<small>&nbsp;</small>'}` : `Tap <b>Start</b>, then play along<small>The music waits for you. No rush.</small>`}</div>
    <div class="staffbox" id="staffbox">${st.svg}</div>
    <div class="kbbox">${keyboardSVG(P.range[0], P.range[1], marks)}</div>
    <div class="row" style="margin:10px 0"><span class="pill ok">Right ${P.right}</span><span class="pill warn">Try again ${P.wrong}</span><span class="pill">Note ${Math.min(P.idx+1, P.play.length)} of ${P.play.length}</span><span class="muted small" id="heard"></span></div>
    ${Midi.ok ? `<p class="small" style="margin:0"><span class="pill ok">🎹 MIDI keyboard connected</span> Every note and both hands are checked.</p>` : `<div class="row small muted" style="gap:8px"><span>🎤 Sound level</span><div class="meter grow"><i id="lvl"></i></div></div>`}
    <div class="row" style="margin-top:12px">
      ${P.listening ? `<button class="btn grow" data-act="pstop">Pause</button>` : `<button class="btn grow" data-act="pstart">${P.idx ? 'Continue' : 'Start'}</button>`}
      <button class="btn ghost grow" data-act="demo">▶︎ Hear it</button>
    </div>
    <div class="row" style="margin-top:10px">
      <button class="btn ghost sm grow" data-act="prestart">↺ Restart</button>
      <button class="btn ghost sm grow" data-act="pnext">Skip ›</button>
      <button class="btn ghost sm grow" data-act="metro">${P.metro ? 'Clicks off' : 'Clicks on'}</button>
    </div>
    <label class="small muted" style="display:block;margin-top:12px">Speed for Hear it and metronome: <b id="bpmv">${P.tempo}</b> beats a minute
      <input type="range" min="40" max="120" step="2" value="${P.tempo}" id="bpm"></label>
    <p class="small muted" ${Midi.ok ? 'hidden' : ''}>Tip: the app checks the note name, so it is fine if it hears the note an octave off. For chords it listens for any one of the notes. No sound from the app? Turn off silent mode and turn the volume up.</p>
  </div></div>`;
  const box = $('#staffbox'), i = P.play[P.idx];
  if (box && st.xs[i] != null) box.scrollLeft = Math.max(0, st.xs[i] - box.clientWidth / 3);
  $('#bpm').oninput = e => { P.tempo = +e.target.value; $('#bpmv').textContent = P.tempo; };
}
ACTIONS.hand = h => { P.hand = h; buildSteps(); renderPlayer(); };
ACTIONS.prestart = () => { buildSteps(); renderPlayer(); };
ACTIONS.pnext = () => { if (P.idx < P.play.length) { P.idx++; P.skipped = (P.skipped||0)+1; P.wrong++; if (P.idx >= P.play.length) finishRun(); else renderPlayer(); } };
ACTIONS.pstop = () => { P.listening = false; P.midi = false; Mic.subs.clear(); Mic.stop(); renderPlayer(); };
ACTIONS.pstart = async () => {
  if (P.demoTimers) P.demoTimers.forEach(clearTimeout);
  ac();
  if (Midi.ok) { P.listening = true; P.midi = true; P.hit = new Set(); renderPlayer(); return; }
  const ok = await Mic.start();
  if (!ok) { await micHelp(); return; }
  P.listening = true; P.judgedOnset = Mic.onsetCount; P.judgedPc = -1; renderPlayer();
  Mic.subs.clear(); Mic.subs.add(onFrame);
};
function onFrame(f) {
  const lvl = $('#lvl'); if (lvl) lvl.style.width = clamp((f.db + 60) / 50 * 100, 0, 100) + '%';
  if (!P || !P.listening || P.idx >= P.play.length) return;
  if (f.midi < 0) return;
  const pc = ((f.midi % 12) + 12) % 12, h = $('#heard'); if (h && f.stable >= 2) h.textContent = 'Hearing ' + midiName(f.midi);
  if (f.stable < 2) return;
  const newEvent = f.onsetCount > P.judgedOnset || pc !== P.judgedPc;
  if (!newEvent) return;
  const s = curStep(), want = s.notes.map(n => ((n.midi % 12) + 12) % 12);
  if (want.includes(pc)) {
    P.judgedOnset = f.onsetCount; P.judgedPc = pc; P.right++; P.times.push(performance.now()); P.heard = { m: f.midi, ok: true }; P.idx++; if (S.settings.ding !== false) ding(); P.glow = Date.now();
    if (P.idx >= P.play.length) { finishRun(); return; }
    renderPlayer(); setTimeout(() => { if (P && P.heard?.ok) { P.heard = null; } }, 300);
  } else if (f.stable >= 4) {
    const prev = P.idx > 0 ? P.steps[P.play[P.idx-1]].notes.map(n => ((n.midi%12)+12)%12) : [];
    P.judgedOnset = f.onsetCount; P.judgedPc = pc;
    if (prev.includes(pc)) return; // the last note still ringing or played again: no penalty
    P.wrong++; P.heard = { m: f.midi, ok: false }; renderPlayer();
    const sy = $('#say'); if (sy) sy.innerHTML = `That was ${esc(pcName(f.midi))}. Try <span style="color:var(--red)">${esc(s.notes.map(prettyName).join(' + '))}</span><small>Look for the red key below</small>`;
  }
}
function onMidiNote(n) {
  ac();
  if ($('#kmbox')) { KM.heard = n; KM.tapped = null; kmRedraw(false); return; }
  if ($('#tapbtn') && P && P.taps && !P.clapMode) { P.taps.push(ac().currentTime); return; }
  if (Q && !Q.answered && Q.next === flashNext && $('.choices')) { const i = SEMI.indexOf(n % 12); ACTIONS.fans(i >= 0 ? LET[i] : pcName(n), null, true); return; }
  if (!P || !P.listening || !P.midi || !P.steps || P.idx >= P.play.length) return;
  const s = curStep(), want = s.notes.map(x => x.midi), nm = s.notes.map(prettyName).join(' + ');
  if (want.includes(n)) {
    P.hit.add(n); P.heard = { m: n, ok: true };
    if (want.every(w => P.hit.has(w))) { P.hit = new Set(); P.right++; P.times.push(performance.now()); P.idx++; if (S.settings.ding !== false) ding(); P.glow = Date.now(); if (P.idx >= P.play.length) { finishRun(); return; } }
    renderPlayer(); return;
  }
  const prev = P.idx > 0 ? P.steps[P.play[P.idx-1]].notes.map(x => x.midi) : [];
  if (prev.includes(n)) return; // repeating the note just played: no penalty
  P.wrong++; P.hit = new Set(); P.heard = { m: n, ok: false }; renderPlayer();
  const sy = $('#say'), sameName = want.some(w => (w - n) % 12 === 0);
  if (sy) sy.innerHTML = sameName ? `Right note name, wrong place. Try the ${esc(nm)} ${want[0] > n ? 'higher up (to the right)' : 'lower down (to the left)'}<small>Look for the red key below</small>` : `That was ${esc(pcName(n))}. Try <span style="color:var(--red)">${esc(nm)}</span><small>Look for the red key below</small>`;
}
Midi.subs.add(onMidiNote);
ACTIONS.midi = async () => {
  if (!Midi.supported) return dialog(`<h3>MIDI is not available in this browser</h3><p>iPhone and iPad browsers do not allow web apps to use a MIDI keyboard, so on those the app listens with the microphone instead.</p><p><b>Where MIDI works:</b> the Chrome or Edge browser on a Mac, Windows PC, Chromebook or Android phone or tablet. Plug the keyboard in with a USB cable, open Piano Coach there, and come back to this screen.</p><p class="small muted">With MIDI the app checks every note, the exact octave and both hands together.</p>`);
  const ok = await Midi.start(); S.settings.midi = true; save();
  await dialog(ok ? `<h3>Connected ✓</h3><p><b>${esc(Midi.name)}</b> is ready. In any exercise, tap <b>Start</b> and play: the app now checks every note, the exact octave and both hands together. The microphone is not needed.</p>` : `<h3>No MIDI keyboard found</h3><ol class="small"><li>Plug the keyboard into this device with a USB cable (or a USB-MIDI cable if it only has round MIDI sockets).</li><li>Switch the keyboard on.</li><li>If the browser asks to use MIDI devices, choose <b>Allow</b>.</li><li>Open this screen again.</li></ol>`);
  show();
};
function steadiness() {
  // how even the beat was: compares the gap before each note with how long that note should last
  if (P.times.length < 5) return null;
  const r = [];
  for (let k = 1; k < P.times.length; k++) { const a = P.play[k-1], b = P.play[k]; const beats = P.steps.slice(a, b).reduce((x,s)=>x+s.dur,0); if (beats > 0) r.push((P.times[k]-P.times[k-1]) / beats); }
  r.sort((x,y)=>x-y); const core = r.slice(0, Math.max(3, Math.ceil(r.length*0.9))); // ignore the slowest 10% (thinking pauses)
  const m = core.reduce((x,y)=>x+y,0)/core.length, sd = Math.sqrt(core.reduce((x,y)=>x+(y-m)**2,0)/core.length);
  return Math.max(0, Math.round((1 - sd/m) * 100));
}
function measuredBpm() {
  if (P.times.length < 4) return null;
  const i0 = P.play[0], beats = P.steps.slice(i0, P.play[P.play.length - 1]).reduce((a,s) => a + s.dur, 0);
  const min = (P.times[P.times.length-1] - P.times[0]) / 60000; if (min <= 0) return null;
  return Math.round(beats / min);
}
async function finishRun() {
  P.listening = false; P.midi = false; Mic.subs.clear(); Mic.stop(); P.finished = true;
  const pct = P.right + P.wrong ? P.right / (P.right + P.wrong) * 100 : 0, bpm = measuredBpm(), st = starsFor(pct);
  const steady = steadiness(); logRun(P.id, P.lesson, pct, { bpm, hand: P.hand, steady });
  chime(); renderPlayer();
  const L = P.lesson ? LESSONS[lessonIdx(P.lesson)] : null, c = L?.criteria || {};
  const goal = c.min_note_accuracy_pct ? kPct(c.min_note_accuracy_pct) : 0;
  const msg = pct >= 95 ? 'Excellent! Clean run.' : pct >= 85 ? 'Great work.' : pct >= 60 ? 'Good start. Try it once more, slowly.' : 'Keep going. Slow and steady wins.';
  if (st === 3) confetti();
  const go = await dialog(`${starsHtml(st)}<h3>${msg}</h3><p>Accuracy <b>${Math.round(pct)}%</b>${goal ? ` (goal ${goal}%)` : ''}.${bpm ? ` Your speed was about <b>${bpm}</b> beats a minute${c.min_bpm ? ` (goal ${c.min_bpm})` : ''}.` : ''}${steadiness() != null ? ` Steady beat: <b>${steadiness()}%</b>.` : ''}</p>${goal && pct >= goal ? '<p class="pill ok">Counts as a clean run ✓</p>' : ''}`, [['Done', 'close', 'ghost'], ['Play again', 'again']]);
  if (go === 'again') { buildSteps(); renderPlayer(); } else closeLayer();
}
async function micHelp() {
  const steps = isIOS ? `<li>Open the <b>Settings</b> app on this iPhone or iPad.</li><li>Tap <b>Apps</b>, then <b>Safari</b> (on older versions, Safari is in the main list).</li><li>Tap <b>Microphone</b> and choose <b>Ask</b> or <b>Allow</b>.</li><li>Come back here and tap <b>Start</b> again. When asked, tap <b>Allow</b>.</li>`
    : `<li>Look for a microphone or lock icon next to the web address at the top.</li><li>Tap it and set <b>Microphone</b> to <b>Allow</b>.</li><li>Reload this page, then tap <b>Start</b> again.</li>`;
  await dialog(`<h3>The app can\u2019t hear you yet</h3><p>Please allow the microphone:</p><ol class="small">${steps}</ol><p class="small muted">The sound is only used on this device to spot which note you play. Nothing is recorded or sent anywhere.</p><p class="small muted">No microphone? You can still practise: use <b>Skip ›</b> after each note.</p>`);
}

/* Demo playback */
ACTIONS.demo = () => {
  if (P.listening) ACTIONS.pstop();
  if (P.demoTimers) P.demoTimers.forEach(clearTimeout);
  const a = ac(), spb = 60 / P.tempo; let t = a.currentTime + 0.15, ms = 150; P.demoTimers = [];
  const hd = holdDurs(P.steps, P.clefs, P.bpb), clefOf = n => P.clefs === 'grand' ? (inBass(n) ? 'bass' : 'treble') : P.clefs;
  P.steps.forEach((s, i) => {
    if (!s.rest) s.notes.forEach(n => tone(n.midi, t, s.stacc ? 0.15 : (hd[i][clefOf(n)] ?? s.dur) * spb * 0.95));
    const k = P.play.indexOf(i);
    if (k >= 0) P.demoTimers.push(setTimeout(() => { if (!P || P.listening) return; P.idx = k; renderPlayer(); }, ms));
    t += s.dur * spb; ms += s.dur * spb * 1000;
  });
  P.demoTimers.push(setTimeout(() => { if (P && !P.listening) { P.idx = 0; renderPlayer(); } }, ms + 300));
};
/* Metronome */
function startMetro() { P.metro = makeMetro(() => P.tempo, P.bpb); }
function stopMetro() { clearInterval(P.metro); P.metro = 0; hush(); }
ACTIONS.metro = () => { if (P.metro) stopMetro(); else startMetro(); renderPlayer(); };

/* ---------------- Rhythm tap ---------------- */
function parsePattern(p) { return p.replace(/\|/g, ' ').split(/\s+/).filter(Boolean).map(t => t.startsWith('R') ? { rest: true, dur: parseFloat(t.slice(1)) } : { rest: false, dur: parseFloat(t) }); }
function openRhythm(id, lesson) {
  const ex = EX[id]; practising++;
  P = { id, lesson, ex, tempo: ex.bpm || 60, pat: parsePattern(ex.pattern), bpb: /3\/4/.test(ex.time) ? 3 : /2\/4/.test(ex.time) ? 2 : 4 };
  renderRhythm();
}
const fmtBeat = d => ({0.5:'½',1.5:'1½',0.25:'¼'})[d] || String(d);
function noteIcon(d, col) { // small drawn note for a beat length, so rhythm practice links to real notation
  const hollow = d >= 2, stem = d < 4, dot = d === 1.5 || d === 3, flag = d <= 0.5;
  return `<svg width="20" height="26" viewBox="0 0 20 26" aria-hidden="true"><ellipse cx="8" cy="20" rx="5.2" ry="3.8" transform="rotate(-20 8 20)" fill="${hollow ? 'none' : col}" stroke="${col}" stroke-width="1.8"/>${stem ? `<line x1="12.6" y1="19" x2="12.6" y2="3" stroke="${col}" stroke-width="1.6"/>` : ''}${flag ? `<path d="M12.6 3 q6 4 3 11" fill="none" stroke="${col}" stroke-width="1.8"/>` : ''}${dot ? `<circle cx="17" cy="20" r="1.6" fill="${col}"/>` : ''}</svg>`;
}
function rhythmStrip(pat, marks = [], bpb = 4) {
  const total = pat.reduce((a,s)=>a+s.dur,0);
  let t = 0; return `<div style="display:flex;gap:3px;margin:10px 0">${pat.map((s,i) => { const w = s.dur/total*100, m = marks[i]; t += s.dur; const barEnd = Math.abs(t % bpb) < 1e-6 && i < pat.length - 1;
    const fg = s.rest ? 'var(--soft)' : m != null ? '#fff' : 'var(--redtext)';
    return `<div style="flex:1 1 ${w}%;min-width:0;height:54px;border-radius:8px;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:11px;font-weight:700;line-height:1;background:${s.rest?'var(--card)':m===true?'#1f7a4a':m===false?'#b35a00':'var(--redsoft)'};color:${fg};${barEnd?'margin-right:7px':''}">${s.rest ? 'rest' : noteIcon(s.dur, 'currentColor')}<span>${fmtBeat(s.dur)}</span></div>`; }).join('')}</div>`;
}
function renderRhythm(result) {
  $('#layer').innerHTML = `<div class="player"><div class="wrap">
  <div class="top"><button class="back" data-act="close">✕ Close</button></div>
  <h2>${plain(P.ex.title)}</h2>
  <div class="seg" style="margin:6px 0 10px"><button class="${P.clapMode?'':'on'}" data-act="rmode" data-arg="tap">Tap the screen</button><button class="${P.clapMode?'on':''}" data-act="rmode" data-arg="clap">Clap (app listens)</button></div>
  <p class="small muted">${P.clapMode ? 'Clap your hands near the phone. After the count-in the clicks stop and the dot flashes the beat, so the app only hears you. Clapping is scored a little less precisely than tapping.' : 'Each box is one tap. The number under the note is how many beats to wait before the next tap. Grey boxes are rests: stay silent. A wider gap marks the end of a bar.'}</p>
  ${rhythmStrip(P.pat, result?.marks, P.bpb)}
  <div class="say" id="rsay">${result ? `${result.pct}% on time<small>${result.pct >= 85 ? 'Lovely steady beat!' : result.pct >= 60 ? 'Nearly there. Green boxes were on time, orange ones were early, late or missed.' : 'Tap \u201cHear it\u201d first, count out loud, then try again. Slower is fine.'}</small>` : `Listen to ${P.bpb} clicks, then ${P.clapMode ? 'clap' : 'tap'}`}</div>
  ${P.clapMode ? `<div class="tap" id="tapbtn" style="display:grid;place-items:center;background:var(--card);color:var(--ink)"><span id="beatdot" style="width:70px;height:70px;border-radius:50%;background:var(--line);display:block"></span></div>` : `<button class="tap" id="tapbtn">TAP</button>`}
  <div class="row" style="margin-top:12px"><button class="btn grow" data-act="rgo">${result ? 'Try again' : 'Start'}</button><button class="btn ghost grow" data-act="rdemo">▶︎ Hear it</button></div>
  <label class="small muted" style="display:block;margin-top:12px">Speed: <b id="bpmv">${P.tempo}</b> beats a minute<input type="range" min="40" max="120" step="2" value="${P.tempo}" id="bpm"></label>
  <p class="small muted">${P.clapMode ? '' : 'Tap the red button with one finger. '}Use the phone\u2019s own speaker: wireless (Bluetooth) headphones add a delay that spoils the score. No sound? Turn off silent mode and turn the volume up.</p>
  </div></div>`;
  $('#bpm').oninput = e => { P.tempo = +e.target.value; $('#bpmv').textContent = P.tempo; };
  const tb = $('#tapbtn');
  if (!P.clapMode) tb.addEventListener('pointerdown', e => { e.preventDefault(); if (P.taps) { P.taps.push(ac().currentTime); clap(); } });
}
ACTIONS.rmode = m => { if (P.running) return; P.clapMode = m === 'clap'; renderRhythm(); };
function schedulePattern(withClaps, quiet) {
  const a = ac(), spb = 60 / P.tempo, t0 = a.currentTime + 0.2;
  for (let b = 0; b < P.bpb; b++) click(t0 + b*spb, b === 0);
  const start = t0 + P.bpb*spb; let t = start; const on = [];
  const total = P.pat.reduce((x,s)=>x+s.dur,0);
  if (!quiet) for (let b = 0; b < Math.ceil(total); b++) click(start + b*spb, b % P.bpb === 0);
  P.pat.forEach(s => { if (!s.rest) { on.push(t); if (withClaps) clap(t); } else on.push(null); t += s.dur*spb; });
  return { on, end: t, spb, start };
}
ACTIONS.rdemo = () => { if (P.running) return; hush(); schedulePattern(true); };
ACTIONS.rgo = async () => {
  if (P.running) return; P.running = true; hush(); P.rTimers = [];
  const later = (fn, ms) => P.rTimers.push(setTimeout(fn, ms));
  const clapMode = P.clapMode;
  if (clapMode) { const ok = await Mic.start(); if (!ok) { P.running = false; await micHelp(); return; } }
  const sch = schedulePattern(false, clapMode); P.taps = [];
  if (clapMode) {
    Mic.subs.clear(); Mic.subs.add(f => { if (!P.taps || !f.onset) return; const t = ac().currentTime - 0.045; if (t > sch.start - 0.25) P.taps.push(t); });
    const total = P.pat.reduce((x,s)=>x+s.dur,0);
    for (let b = 0; b < Math.ceil(total); b++) later(() => { const d = $('#beatdot'); if (!d) return; d.style.background = 'var(--red)'; setTimeout(() => d.style.background = 'var(--line)', 120); }, (sch.start + b*sch.spb - ac().currentTime) * 1000);
  }
  $('#rsay').textContent = 'Count in: 1, 2, 3' + (P.bpb===4?', 4':'') + '…';
  later(() => { const r = $('#rsay'); if (r) r.textContent = clapMode ? 'Clap now!' : 'Tap now!'; }, (sch.start - ac().currentTime) * 1000);
  later(() => {
    if (!P || !P.taps) return; P.running = false;
    const win = Math.min(0.15, sch.spb * 0.3), used = new Set(); let hits = 0, expected = 0; const marks = [];
    sch.on.forEach((t, i) => { if (t == null) { marks.push(null); return; } expected++;
      let best = -1, bd = 9; P.taps.forEach((x, j) => { const d = Math.abs(x - t); if (!used.has(j) && d < bd) { bd = d; best = j; } });
      if (best >= 0 && bd <= (clapMode ? win * 1.3 : win)) { used.add(best); hits++; marks.push(true); } else marks.push(false); });
    const extra = P.taps.length - used.size, pct = Math.max(0, Math.round(hits / (expected + extra) * 100));
    P.taps = null; if (clapMode) { Mic.subs.clear(); Mic.stop(); } logRun(P.id, P.lesson, pct, { bpm: P.tempo, clap: clapMode || undefined }); chime();
    renderRhythm({ pct, marks });
  }, (sch.end - ac().currentTime + 0.5) * 1000);
};

/* ---------------- Quizzes: note flash, intervals, ear ---------------- */
const bigSvg = svg => svg.replace('<svg ', '<svg style="width:min(100%,340px);height:auto" ');
function quizShell(title, inner, sub = '') { return `<div class="player"><div class="wrap"><div class="top"><button class="back" data-act="close">✕ Close</button></div><h2>${esc(title)}</h2>${sub}${inner}</div></div>`; }
function startQuiz(opts) { practising++; Q = Object.assign({ i: 0, right: 0, t0: 0 }, opts); Q.next(); }
let Q = null;
function endQuiz() {
  const pct = Math.round(Q.right / Q.total * 100); Mic.subs.clear(); Mic.stop();
  logRun(Q.key, Q.lesson, pct); chime();
  $('#layer').innerHTML = quizShell(Q.title, `${starsHtml(starsFor(pct))}<div class="say">${pct}% correct</div>${Q.goal ? `<p style="text-align:center">Goal ${Q.goal}%. ${pct >= Q.goal ? '<span class="pill ok">Passed ✓</span>' : 'Have another go when ready.'}</p>${Q.quick != null && Q.maxS ? `<p class="small muted" style="text-align:center">${Q.quick} of ${Q.total} were quick (under ${Q.maxS} seconds). Speed comes with practice.</p>` : ''}` : ''}<div class="row"><button class="btn ghost grow" data-act="close">Done</button><button class="btn grow" data-act="qagain">Again</button></div>`);
}
ACTIONS.qagain = () => { const o = Q; startQuiz({ title: o.title, total: o.total, key: o.key, lesson: o.lesson, goal: o.goal, next: o.next, maxS: o.maxS, pool: o.pool }); };

ACTIONS.flash = id => {
  const l = id ? LESSONS[lessonIdx(id)] : null, c = l?.criteria || { notes: 'C4 D4 E4 F4 G4 C3 D3 E3 F3 G3', cards: 20, min_pct: 85, max_seconds: 4 };
  const pool = c.notes.split(/\s+/).map(nameToNote);
  startQuiz({ title: 'Note quiz', total: kCards(c.cards), key: '@flash', lesson: id || null, goal: kPct(c.min_pct), maxS: c.max_seconds + (kid() ? 2 : 0), pool, next: flashNext });
};
function flashNext() {
  if (Q.i >= Q.total) return endQuiz();
  let n; do { n = pick(Q.pool); } while (Q.pool.length > 1 && Q.prev === n.name); Q.prev = n.name; Q.cur = n; Q.t0 = performance.now(); Q.answered = false; Q.on0 = Mic.onsetCount;
  const clef = n.midi >= 60 ? 'treble' : 'bass';
  const st = staffSVG([{ rest: false, dur: 4, notes: [n] }], { clefs: clef });
  const save0 = S.settings.names; S.settings.names = false; const st2 = staffSVG([{ rest: false, dur: 4, notes: [n] }], { clefs: clef }); S.settings.names = save0;
  $('#layer').innerHTML = quizShell(Q.title, `<p class="small muted">Card ${Q.i+1} of ${Q.total} · ${Q.right} right · ${Q.quick||0} quick (under ${Q.maxS} seconds)</p>
   <div class="staffbox" style="display:flex;justify-content:center">${bigSvg(st2.svg)}</div>
   <p style="margin-top:12px">Play it on the piano, or tap its name:</p>
   <div class="choices">${LET.map(L => `<button data-act="fans" data-arg="${L}">${L}</button>`).join('')}</div>
   <div class="row" style="margin-top:12px"><button class="btn ghost sm" data-act="flashmic">${Mic.on ? '🎤 Listening' : 'Use the piano (microphone)'}</button><span class="small muted" id="heard"></span></div>`);
  if (Mic.on) { Mic.subs.clear(); Mic.subs.add(flashFrame); }
}
function flashFrame(f) { if (!Q || Q.answered || f.stable < 3 || f.midi < 0 || f.onsetCount <= Q.on0) return; if (performance.now() - Q.t0 < 250) return; ACTIONS.fans(LET[SEMI.indexOf(((f.midi%12)+12)%12)] ?? pcName(f.midi), null, true); }
ACTIONS.flashmic = async () => { const ok = await Mic.start(); if (!ok) return micHelp(); Mic.subs.clear(); Mic.subs.add(flashFrame); const b = document.querySelector('[data-act="flashmic"]'); if (b) b.textContent = '🎤 Listening'; Q.on0 = Mic.onsetCount; };
ACTIONS.fans = (L, b, fromMic) => {
  if (!Q || Q.answered) return; Q.answered = true;
  const ok = L === Q.cur.letter, fast = (performance.now() - Q.t0) / 1000 <= Q.maxS;
  if (ok) { Q.right++; if (fast) Q.quick = (Q.quick||0) + 1; }
  document.querySelectorAll('.choices button').forEach(x => { if (x.dataset.arg === Q.cur.letter) x.classList.add('right'); else if (x.dataset.arg === L) x.classList.add('wrong'); });
  if (!fromMic) tone(Q.cur.midi);
  const h = $('#heard'); if (h) h.textContent = ok ? (fast ? 'Right, and quick!' : 'Right! Next time, try to be a little quicker.') : `That was ${L}. It is ${Q.cur.letter}.`;
  Q.i++; setTimeout(() => Q && Q.next(), ok ? 700 : 1500);
};

ACTIONS.interval = id => {
  const l = id ? LESSONS[lessonIdx(id)] : null, c = l?.criteria || { intervals: [2,3,4,5], cards: 20, min_pct: 80 };
  startQuiz({ title: 'Interval quiz', total: kCards(c.cards), key: '@interval', lesson: id || null, goal: kPct(c.min_pct), pool: c.intervals, next: intNext });
};
const NAMES_INT = { 2: '2nd (step)', 3: '3rd (skip)', 4: '4th', 5: '5th' };
function intNext() {
  if (Q.i >= Q.total) return endQuiz();
  const iv = pick(Q.pool), startL = rnd(7 - iv + 1) , up = Math.random() < .7;
  const a = nameToNote(LET[startL] + '4'), b = nameToNote(LET[startL + iv - 1] + '4');
  const [n1, n2] = up ? [a, b] : [b, a]; Q.cur = iv; Q.answered = false;
  const sv = S.settings.names; S.settings.names = false;
  const st = staffSVG([{ dur: 2, notes: [n1] }, { dur: 2, notes: [n2] }], { clefs: 'treble' }); S.settings.names = sv;
  Q.play = () => { const t = ac().currentTime; tone(n1.midi, t, .6); tone(n2.midi, t + .6, .8); };
  $('#layer').innerHTML = quizShell(Q.title, `<p class="small muted">Card ${Q.i+1} of ${Q.total} · ${Q.right} right</p>
  <p>How far apart are the two notes? Count the lines and spaces, including both notes.</p>
  <div class="staffbox" style="display:flex;justify-content:center">${bigSvg(st.svg)}</div>
  <div class="choices" style="margin-top:12px">${Q.pool.map(k => `<button data-act="ians" data-arg="${k}" style="font-size:16px">${NAMES_INT[k]}</button>`).join('')}</div>
  <p class="small muted" id="heard" style="margin-top:8px"></p>`);
}
ACTIONS.ians = k => {
  if (Q.answered) return; Q.answered = true; k = +k; const ok = k === Q.cur; if (ok) Q.right++;
  document.querySelectorAll('.choices button').forEach(x => { if (+x.dataset.arg === Q.cur) x.classList.add('right'); else if (+x.dataset.arg === k) x.classList.add('wrong'); });
  Q.play(); $('#heard').textContent = ok ? 'Right!' : `It is a ${NAMES_INT[Q.cur]}.`;
  Q.i++; setTimeout(() => Q && Q.next(), 1600);
};

ACTIONS.ear = id => {
  const l = id ? LESSONS[lessonIdx(id)] : null, c = l?.criteria || { questions: 10, min_pct: 80 };
  startQuiz({ title: 'Major or minor?', total: kCards(c.questions), key: '@ear', lesson: id || null, goal: kPct(c.min_pct), next: earNext });
};
function earNext() {
  if (Q.i >= Q.total) return endQuiz();
  const root = 48 + rnd(12), major = Math.random() < .5; Q.cur = major ? 'major' : 'minor'; Q.answered = false;
  Q.play = () => { const t = ac().currentTime, third = root + (major ? 4 : 3); [root, third, root+7].forEach((m,i) => tone(m, t + i*.35, .5)); [root, third, root+7].forEach(m => tone(m, t + 1.2, 1.4, .22)); };
  $('#layer').innerHTML = quizShell(Q.title, `<p class="small muted">Question ${Q.i+1} of ${Q.total} · ${Q.right} right</p>
  <p>Listen. <b>Major</b> sounds bright and happy. <b>Minor</b> sounds darker or sad.</p>
  <button class="btn big ghost" data-act="earplay">▶︎ Play the sound</button>
  <div class="choices" style="margin-top:14px"><button data-act="eans" data-arg="major">Major</button><button data-act="eans" data-arg="minor">Minor</button></div>
  <p class="small muted" id="heard" style="margin-top:8px"></p>`);
  Q.play();
}
ACTIONS.earplay = () => Q.play();
ACTIONS.eans = k => {
  if (Q.answered) return; Q.answered = true; const ok = k === Q.cur; if (ok) Q.right++;
  document.querySelectorAll('.choices button').forEach(x => { if (x.dataset.arg === Q.cur) x.classList.add('right'); else if (x.dataset.arg === k) x.classList.add('wrong'); });
  $('#heard').textContent = ok ? 'Right!' : `It was ${Q.cur}.`; Q.i++; setTimeout(() => Q && Q.next(), 1400);
};

/* ---------------- Sight-reading generator (original 4-bar tunes) ---------------- */
function genTune(level) {
  const pos = level === 1 ? 'C' : level === 2 ? pick(['C','G']) : level === 3 ? pick(['C','Dm']) : pick(['G','F','Am']);
  const scale = { C: ['C4','D4','E4','F4','G4'], G: ['G4','A4','B4','C5','D5'], Dm: ['D4','E4','F4','G4','A4'], F: ['F4','G4','A4','Bb4','C5'], Am: ['A4','B4','C5','D5','E5'] }[pos];
  const bpb = level === 1 ? 4 : level === 2 ? pick([4,3]) : level === 3 ? pick([4,2]) : pick([4,3,2]);
  const rhythms = { 4: level === 1 ? [[1,1,1,1],[2,1,1],[1,1,2],[2,2],[4]] : [[1,1,1,1],[2,1,1],[1,1,2],[2,2],[1,'R1',1,1],[3,1]].concat(level === 4 ? [[1.5,0.5,1,1],[1,1,1.5,0.5]] : []), 3: [[1,1,1],[2,1],[3],[1,2]], 2: [[1,1],[2]] }[bpb];
  let i = 0, steps = []; const maxLeap = level === 1 ? 1 : 2;
  for (let bar = 0; bar < 4; bar++) {
    const r = bar === 3 ? (bpb === 4 ? pick([[2,2],[4],[1,1,2]]) : bpb === 3 ? [3] : [2]) : pick(rhythms);
    r.forEach((d, k) => {
      if (typeof d === 'string') { steps.push(`R:${d.slice(1)}`); return; }
      const last = bar === 3 && k === r.length - 1;
      if (last) i = 0; else if (steps.length) { const mv = rnd(maxLeap*2+1) - maxLeap; i = clamp(i + (mv === 0 && level === 1 ? (i < 2 ? 1 : -1) : mv), 0, 4); }
      steps.push(`${scale[i]}:${d}${level === 3 && d === 1 && Math.random() < .2 ? 's' : ''}`);
    });
  }
  const posName = { C: 'C position', G: 'G position', Dm: 'D minor position', F: 'F position (B is flat)', Am: 'A minor position' }[pos];
  return { title: `New tune · ${posName} · ${bpb}/4`, kind: 'song', hand: 'R', bpm: 60, time: `${bpb}/4`, notes: steps.join(' '), note: `Before you play: find your hand position (${posName}), tap the beat, then play slowly without stopping.` };
}
ACTIONS.sight = arg => {
  const [lv, lesson] = String(arg).split('|'); const level = +lv || 1;
  const t = genTune(level); EX['@sight'] = t; openPlayer('@sight', lesson || null, t);
};

/* ---------------- Dynamics meter ---------------- */
ACTIONS.dyn = async id => {
  practising++; const L = id ? LESSONS[lessonIdx(id)] : null, need = L?.criteria?.min_db_difference || 6;
  const D = { soft: null, loud: null, rec: null, peaks: [] };
  const draw = () => { $('#layer').innerHTML = quizShell('Loud and soft', `<p>Play the five-finger walk <b>softly</b> (p) and record it. Then play it <b>loudly</b> (f) and record it. Keep the phone in the same place.</p>
    <div class="meter" style="height:24px"><i id="lvl"></i></div>
    <div class="stats" style="margin-top:12px"><div class="stat"><b>${D.soft==null?'–':D.soft.toFixed(0)}</b><span>soft level</span></div><div class="stat"><b>${D.loud==null?'–':D.loud.toFixed(0)}</b><span>loud level</span></div><div class="stat"><b>${D.soft!=null&&D.loud!=null?(D.loud-D.soft).toFixed(0):'–'}</b><span>difference (goal ${need})</span></div></div>
    <div class="row" style="margin-top:12px"><button class="btn grow" data-act="drec" data-arg="soft">${D.rec==='soft'?'■ Stop':'● Record soft'}</button><button class="btn grow" data-act="drec" data-arg="loud">${D.rec==='loud'?'■ Stop':'● Record loud'}</button></div>
    <p class="small muted">Numbers are a guide only. They depend on your room and where the phone is.</p>`); };
  const ok = await Mic.start(); if (!ok) return micHelp();
  Mic.subs.clear(); Mic.subs.add(f => { const l = $('#lvl'); if (l) l.style.width = clamp((f.db+60)/50*100,0,100)+'%'; if (D.rec && f.rms > f.gate) D.peaks.push(f.db); });
  ACTIONS.drec = which => {
    if (D.rec === which) { const p = D.peaks.sort((a,b)=>b-a); const top = p.slice(0, Math.max(5, Math.floor(p.length*0.3))); D[which] = top.length ? top.reduce((a,b)=>a+b,0)/top.length + 60 : 0; D.rec = null;
      if (D.soft != null && D.loud != null) { const diff = D.loud - D.soft; logRun('@dyn', id || null, clamp(diff/need*100, 0, 100), { db: Math.round(diff) }); if (diff >= need) chime(); }
    } else { D.rec = which; D.peaks = []; }
    draw();
  };
  draw();
};

/* ---------------- Speed ladder & run-through ---------------- */
ACTIONS.ladder = id => {
  practising++; const L = LESSONS[lessonIdx(id)], stepB = L?.criteria?.step_bpm || 4, key = id;
  let bpm = S.ladder[key] || 60, metro = 0;
  const draw = () => { $('#layer').innerHTML = quizShell('Speed ladder', `<p>Play the piece with the clicks. If it was clean, step up ${stepB}. If not, stay or step down.</p>
   <div class="big-note">${bpm}</div><p style="text-align:center" class="muted">beats a minute</p>
   <div class="row"><button class="btn ghost grow" data-act="lmin">− ${stepB}</button><button class="btn grow" data-act="lmet">${metro?'■ Stop clicks':'▶︎ Start clicks'}</button><button class="btn ok grow" data-act="lplus">Clean! + ${stepB}</button></div>`); };
  const run = () => { clearInterval(metro); hush(); metro = makeMetro(() => bpm, 4); };
  ACTIONS.lmet = () => { if (metro) { clearInterval(metro); metro = 0; hush(); } else run(); draw(); };
  ACTIONS.lplus = () => { bpm = Math.min(200, bpm + stepB); S.ladder[key] = bpm; logRun('@ladder', id, 100, { bpm }); draw(); };
  ACTIONS.lmin = () => { bpm = Math.max(40, bpm - stepB); S.ladder[key] = bpm; save(); draw(); };
  P = { metro: 0 }; draw();
  const obs = setInterval(() => { if (!document.querySelector('.player')) { clearInterval(metro); clearInterval(obs); } }, 500);
};
ACTIONS.runthrough = id => {
  practising++; const L = LESSONS[lessonIdx(id)], max = (L?.criteria?.max_minutes || 5) * 60; let t0 = 0, iv = 0, stops = 0;
  const draw = () => { const el = t0 ? Math.floor((Date.now() - t0)/1000) : 0;
    $('#layer').innerHTML = quizShell('Run-through', `<p>Play all your pieces in one go, like the video exam. Tap <b>I stopped</b> each time you stop or restart.</p>
    <div class="big-note" id="clock" style="color:${el > max ? 'var(--red)' : 'inherit'}">${Math.floor(el/60)}:${String(el%60).padStart(2,'0')}</div><p style="text-align:center" class="muted">limit ${max/60} minutes</p>
    <div class="stats"><div class="stat"><b>${stops}</b><span>stops</span></div></div>
    <div class="row" style="margin-top:12px"><button class="btn grow" data-act="rtgo">${t0 ? '■ Finish' : '▶︎ Start'}</button><button class="btn ghost grow" data-act="rtstop" ${t0?'':'disabled'}>I stopped</button></div>`); };
  ACTIONS.rtgo = async () => { if (!t0) { t0 = Date.now(); iv = setInterval(() => { const c = $('#clock'); if (!c) return clearInterval(iv); const el = Math.floor((Date.now()-t0)/1000); c.textContent = `${Math.floor(el/60)}:${String(el%60).padStart(2,'0')}`; }, 500); draw(); }
    else { clearInterval(iv); const el = Math.round((Date.now()-t0)/1000); logRun('@run', id, stops === 0 ? 100 : Math.max(0, 100 - stops*20), { stops, secs: el }); chime();
      await dialog(`<h3>${stops === 0 ? 'No stops. Brilliant!' : `${stops} stop${stops>1?'s':''}`}</h3><p>Time: ${Math.floor(el/60)} min ${el%60} s${el > max ? ' (over the limit)' : ''}.</p><p class="small muted">In the exam, keeping going matters more than perfect notes.</p>`); t0 = 0; stops = 0; draw(); } };
  ACTIONS.rtstop = () => { stops++; draw(); };
  draw();
};

/* ---------------- Microphone test ---------------- */
ACTIONS.mictest = async () => {
  practising++;
  $('#layer').innerHTML = quizShell('Set up listening', `<ol><li>Put your phone or iPad on the music stand, screen facing you.</li><li>Tap <b>Start listening</b> and allow the microphone when asked.</li><li>Play <b>middle C</b> (the white key just left of the two black keys, near the middle). You should see <b>C4</b> (the 4 just means \u201cthe middle one\u201d).</li></ol><p class="small muted">Private: the sound is only used on this device to spot the note. Nothing is recorded or sent anywhere.</p>
  <div class="big-note" id="mnote">–</div><div class="meter" style="height:20px;margin-top:10px"><i id="lvl"></i></div>
  <div class="row" style="margin-top:12px"><button class="btn grow" data-act="micgo">Start listening</button></div>
  <label class="small" style="display:block;margin-top:14px"><b>Sensitivity</b> (raise it if the app misses quiet notes; lower it in a noisy room)
   <div class="seg" style="margin-top:6px">${[['1','Low'],['2','Normal'],['3','High']].map(([v,t]) => `<button class="${S.settings.sens==v?'on':''}" data-act="sens" data-arg="${v}">${t}</button>`).join('')}</div></label>`);
};
ACTIONS.micgo = async () => {
  const ok = await Mic.start(); if (!ok) return micHelp();
  Mic.subs.clear(); Mic.subs.add(f => { const l = $('#lvl'), n = $('#mnote'); if (l) l.style.width = clamp((f.db+60)/50*100,0,100)+'%'; if (n && f.midi > 0 && f.stable >= 3) n.textContent = midiName(f.midi); });
  const b = document.querySelector('[data-act="micgo"]'); if (b) { b.textContent = '🎤 Listening…'; b.disabled = true; }
};
ACTIONS.sens = async v => { S.settings.sens = +v; save(); document.querySelectorAll('[data-act="sens"]').forEach(b => b.classList.toggle('on', b.dataset.arg === v)); if (Mic.on) await Mic.calibrate(); };

/* ---------------- Practice library ---------------- */
function viewPractice() {
  const groups = [['Songs', 'song'], ['Hand positions & chords', 'play_along'], ['Scales & broken chords', 'scale'], ['Rhythm', 'rhythm_tap']];
  return `<div class="wrap"><h1>Free practice</h1><p class="muted">Play anything, any time. Lessons stay where you left them.</p>
  <h2>Quick tools</h2><div class="list">
   ${[['keymap','','Keyboard map','Note names, black-key groups, middle C'],['sight','1','New sight-reading tune','A fresh 4-bar tune, made up for you'],['flash','','Note quiz','Name notes on the stave'],['interval','','Interval quiz','Steps, skips, 4ths and 5ths'],['ear','','Major or minor?','Train your ear'],['mictest','','Microphone check','See which note the app hears']]
     .map(([a,g,t,s]) => `<button class="item" data-act="${a}" data-arg="${g}"><span class="ic">•</span><span class="t">${t}<small>${s}</small></span><span class="chev">›</span></button>`).join('')}
  </div>
  ${groups.map(([t,k]) => `<h2>${t}</h2><div class="list">${Object.entries(EX).filter(([id,e]) => e.kind === k && !id.startsWith('@')).map(([id,e]) => `<button class="item" data-act="ex" data-arg="${id}|"><span class="ic">♪</span><span class="t">${plain(e.title)}<small>${e.bpm ? e.bpm + ' beats a minute' : ''}${bestStars(id)}</small></span><span class="chev">›</span></button>`).join('')}</div>`).join('')}
  <h2>Picture guides</h2><div class="list">${[['posture','How to sit'],['handShape','Hand shape'],['fingers','Finger numbers'],['findC','Finding C and middle C'],['cRH','Right hand C position'],['cLH','Left hand C position'],['gRH','G position'],['thumbRH','Thumb under (right hand scale)'],['thumbLH','Finger over (left hand scale)']].map(([a,t]) => `<button class="item" data-act="aid" data-arg="${a}"><span class="ic">◐</span><span class="t">${t}</span><span class="chev">›</span></button>`).join('')}</div>
  <h2>Sight-reading levels</h2><div class="list">${[1,2,3,4].filter(n => EX['sr_level'+n]).map(n => `<button class="item" data-act="sight" data-arg="${n}"><span class="ic">${n}</span><span class="t">Level ${n}<small>${esc(EX['sr_level'+n]?.rules||'')}</small></span><span class="chev">›</span></button>`).join('')}</div>
  </div>`;
}

ACTIONS.aid = a => push(() => `<div class="wrap">${backBtn()}${AIDS.get(a)}</div>`);

/* ---------------- Keyboard map ---------------- */
const KM_STEPS = [
  ['Black keys come in groups', 'Look at the black keys: a group of TWO, then a group of THREE, again and again. These groups are your map.', m => [1,3].includes(m%12) ? 'two' : [6,8,10].includes(m%12) ? 'three' : null],
  ['C sits left of the TWO', 'Every white key just to the left of a two-black-key group is C. There is one C in every set.', m => m%12 === 0 ? 'c' : [1,3].includes(m%12) ? 'two' : null],
  ['Middle C', 'Middle C is the C nearest the middle of your piano, usually in front of the brand name. Most first tunes start here.', m => m === 60 ? 'mid' : null],
  ['The musical alphabet', 'White keys go C D E F G A B, then start again at C. Going right sounds higher, going left sounds lower.', m => 'name'],
  ['F sits left of the THREE', 'F is the white key just to the left of each three-black-key group. C and F are your two landmarks.', m => m%12 === 5 ? 'f' : [6,8,10].includes(m%12) ? 'three' : m%12 === 0 ? 'c' : null]
];
let KM = { step: 0, heard: null, tapped: null };
function keyMapSVG() {
  const lo = 36, hi = 84, ww = 34, H = 170; const whites = []; for (let m = lo; m <= hi; m++) if (SEMI.includes(m%12)) whites.push(m);
  const role = KM_STEPS[KM.step][2], col = { two: '#2457c5', three: '#7a3fb8', c: '#C8321C', mid: '#C8321C', f: '#1f7a4a' };
  let s = '';
  whites.forEach((m, i) => { const r = role(m), hl = KM.heard === m ? '#1f7a4a' : KM.tapped === m ? '#e0a200' : (r && r !== 'name' && col[r]) || '#fff';
    s += `<rect data-km="${m}" x="${i*ww}" y="0" width="${ww}" height="${H}" rx="3" fill="${hl}" stroke="#7c7470"/>`;
    const lab = LET[SEMI.indexOf(m%12)], show = r === 'name' || r || m === 60 || KM.heard === m || KM.tapped === m || m%12 === 0;
    if (show) s += `<text x="${i*ww+ww/2}" y="${H-12}" text-anchor="middle" font-size="15" font-weight="800" fill="${hl==='#fff'?'#1b1a19':'#fff'}" pointer-events="none">${lab}</text>`;
    if (m%12 === 0) s += `<text x="${i*ww+ww/2}" y="${H+16}" text-anchor="middle" font-size="12" fill="#6b6460" pointer-events="none">${m===60?'middle C':'C'+(m/12-1)}</text>`;
  });
  for (let m = lo; m <= hi; m++) { if (SEMI.includes(m%12)) continue; const wi = whites.indexOf(m-1), r = role(m), x = (wi+1)*ww - 11;
    s += `<rect data-km="${m}" x="${x}" y="0" width="22" height="${H*0.6}" rx="2" fill="${KM.heard===m?'#1f7a4a':KM.tapped===m?'#e0a200':(r && col[r]) || '#1b1a19'}"/>`; }
  return `<svg width="${whites.length*ww}" height="${H+24}" viewBox="0 0 ${whites.length*ww} ${H+24}" aria-label="Keyboard map">${s}</svg>`;
}
function viewKeyMap() {
  const st = KM_STEPS[KM.step];
  return `<div class="wrap">${backBtn()}<h1>Map the keyboard</h1><p class="muted">Five quick steps. Tap any key to hear it, or turn on listening and play your piano: the key you play lights up green.</p>
  <div class="seg" style="margin:10px 0">${KM_STEPS.map((x,i) => `<button class="${KM.step===i?'on':''}" data-act="kmstep" data-arg="${i}">${i+1}</button>`).join('')}</div>
  <div class="card"><h3>${KM.step+1}. ${esc(st[0])}</h3><p>${esc(st[1])}</p></div>
  <div class="staffbox" id="kmbox" style="background:#fff;padding:6px">${keyMapSVG()}</div>
  <p class="small muted" style="margin-top:4px">Swipe the keyboard sideways to see more. Real pianos have 88 keys; this shows the middle four octaves.</p>
  <div class="say" id="kmsay" style="min-height:40px">${KM.heard ? 'You played ' + midiName(KM.heard) : KM.tapped ? midiName(KM.tapped) : ''}</div>
  <div class="row"><button class="btn grow" data-act="kmmic">${Mic.on ? '🎤 Stop listening' : '🎤 Listen'}</button>${KM.step < KM_STEPS.length-1 ? `<button class="btn ghost grow" data-act="kmstep" data-arg="${KM.step+1}">Next step ›</button>` : ''}</div>
  </div>`;
}
function kmRedraw(scroll) { const b = $('#kmbox'); if (!b) return; const left = b.scrollLeft; b.innerHTML = keyMapSVG(); b.scrollLeft = scroll ? 34*14 + 17 - b.clientWidth/2 : left; const say = $('#kmsay'); if (say) say.textContent = KM.heard ? 'You played ' + midiName(KM.heard) : KM.tapped ? midiName(KM.tapped) : ''; }
ACTIONS.keymap = () => { KM = { step: 0, heard: null, tapped: null }; push(viewKeyMap); setTimeout(() => kmRedraw(true), 30); };
ACTIONS.kmstep = i => { KM.step = +i; show(); setTimeout(() => kmRedraw(true), 30); };
ACTIONS.kmmic = async () => {
  if (Mic.on) { Mic.subs.clear(); Mic.stop(); KM.heard = null; show(); setTimeout(() => kmRedraw(true), 30); return; }
  const ok = await Mic.start(); if (!ok) return micHelp();
  Mic.subs.clear(); Mic.subs.add(f => { if (f.midi > 0 && f.stable >= 3 && f.midi !== KM.heard && $('#kmbox')) { KM.heard = f.midi; kmRedraw(false); } });
  show(); setTimeout(() => kmRedraw(true), 30);
};
document.addEventListener('pointerdown', e => { const k = e.target.closest?.('[data-km]'); if (!k) return; const m = +k.dataset.km; KM.tapped = m; KM.heard = null; tone(m, undefined, 0.8); kmRedraw(false); });

/* ---------------- Level outlines (Grades 1-8, diploma) ---------------- */
function pathLevels() {
  const r = goalRank(goalOf()[0]); // 0 fun, 1 initial, 2.. g1.., 10 dip
  return LEVELS.levels.filter(L => goalRank(L.id) <= r);
}
function currentLevel() {
  const path = pathLevels(); if (!path.length) return null;
  const startRank = S.start === 'adv' ? goalRank('g4') : S.start === 'grade' ? goalRank('g1') : goalRank('g1');
  return path.find(L => goalRank(L.id) >= startRank && !S.notes['lvl:' + L.id]) || path[path.length - 1];
}
function viewLevel(id) {
  const L = LEVELS.levels.find(x => x.id === id); if (!L) return '';
  const li = arr => `<ul>${arr.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  return `<div class="wrap">${backBtn()}<h1>${esc(L.title)}</h1><p class="muted">About ${L.weeks} weeks at ${esc(L.minutes_per_day)} minutes a day. ${L.id === 'g1' && ALL.g1 ? 'Part 1 is in your course as weeks 13 to 20, with daily lessons.' : 'This is an outline; detailed daily lessons are added grade by grade.'}</p>${L.id === 'g1' && ALL.g1 ? `<button class="btn big" data-act="opencourse" data-arg="g1">Open the Grade 1 lessons</button>` : ''}
  <div class="card"><h3>The exam</h3><p class="small">${esc(L.exam)}</p>${L.prerequisite ? `<p class="small"><b>Before you can book:</b> ${esc(L.prerequisite)}</p>` : ''}</div>
  <h2>Your plan</h2>${L.blocks.map((b,i) => `<div class="step on"><h3><span class="pill">Weeks ${esc(b.weeks)}</span> ${esc(b.theme)}</h3>${li(b.focus)}<label class="tick"><input type="checkbox" data-tick="blk-${L.id}:${i}" ${S.notes['blk-'+L.id+':t'+i]?'checked':''}><span>This part is done</span></label></div>`).join('')}
  <h2>Scales and arpeggios</h2>${li(L.technique)}<p class="small muted">Target speeds: ${esc(L.speeds)}.</p>
  <h2>Sight-reading</h2><p>${esc(L.sight_reading)}</p>
  <h2>Listening (aural)</h2><p>${esc(L.aural)}</p>
  <h2>New skills</h2>${li(L.new_skills)}
  <div class="card"><h3>What the app can check</h3><p class="small">${esc(L.app_support)}</p></div>
  <label class="tick"><input type="checkbox" data-lvl="${L.id}" ${S.notes['lvl:'+L.id]?'checked':''}><span><b>I have finished this level</b></span></label>
  <p class="small muted">${esc(LEVELS.source_note || '')}</p></div>`;
}
document.addEventListener('change', e => { const v = e.target.dataset.lvl; if (v) { S.notes['lvl:' + v] = e.target.checked; save(); } });
ACTIONS.level = id => push(() => viewLevel(id));
ACTIONS.opencourse = () => { tab = 'course'; stack = []; show(); scrollTo(0, 0); };
function pathHtml() {
  const path = pathLevels().filter(L => goalRank(L.id) > goalRank('g1')); if (!path.length) return '';
  const cur = currentLevel();
  return `<h2>After Grade 1: your plan to ${esc(goalOf()[1])}</h2><p class="small muted">Outlines for now. Daily lessons are added grade by grade.</p><div class="list">
   ${path.map(L => { const d = S.notes['lvl:'+L.id], c = cur && cur.id === L.id && starterDone();
     return `<button class="item ${d?'done':c?'next':''}" data-act="level" data-arg="${L.id}"><span class="ic">${d?'\u2713':(L.id === 'dip' ? '\u2605' : L.id.slice(1))}</span><span class="t">${esc(L.title)}<small>About ${L.weeks} weeks \u00B7 ${esc(L.minutes_per_day)} min a day</small></span><span class="chev">\u203A</span></button>`; }).join('')}
  </div>`;
}

/* ---------------- Progress ---------------- */
function viewProgress() {
  const days = []; const d = new Date(); d.setDate(d.getDate() - 13);
  for (let i = 0; i < 14; i++) { days.push([new Date(d), Math.round(S.minutes[todayKey(d)] || 0)]); d.setDate(d.getDate() + 1); }
  const mx = Math.max(20, ...days.map(x => x[1]));
  const doneN = LESSONS.filter(l => isDone(l.id)).length;
  const recent = S.runs.slice(-8).reverse();
  return `<div class="wrap"><h1>Your progress</h1><p class="muted">Saved on this device only.</p>
  <div class="stats"><div class="stat"><b>${streak()}</b><span>day streak</span></div><div class="stat"><b>${weekMinutes()}</b><span>min this week</span></div><div class="stat"><b>${doneN}</b><span>lessons done</span></div></div>
  <div class="card"><h3>Minutes practised, last 14 days</h3><div class="chart">${days.map(([dt,m]) => `<div><i class="${m?'':'zero'}" style="height:${m/mx*100}%"></i><span>${dt.toLocaleDateString(undefined,{weekday:'narrow'})}</span></div>`).join('')}</div><p class="small muted">Your goal: ${dailyGoal()} minutes a day.</p></div>
  <h2>Weeks</h2>${C.weeks.map(w => { const ls = LESSONS.filter(l => l.week === w.week), n = ls.filter(l => isDone(l.id)).length; return `<div class="row" style="margin:6px 0"><span style="width:70px" class="small">Week ${w.week}</span><div class="bar grow ${n===ls.length?'ok':''}"><i style="width:${n/ls.length*100}%"></i></div><span class="small muted" style="width:34px;text-align:right">${n}/${ls.length}</span></div>`; }).join('')}
  <h2>Recent results</h2>${recent.length ? `<div class="list">${recent.map(r => `<div class="item"><span class="ic">${r.pct}</span><span class="t">${esc(runTitle(r.ex))}<small>${new Date(r.t).toLocaleString(undefined,{weekday:'short',hour:'2-digit',minute:'2-digit'})}${r.bpm?` · ${r.bpm} bpm`:''}</small></span></div>`).join('')}</div>` : '<p class="muted">Play an exercise to see results here.</p>'}
  <h2>Weekly check-in</h2><p class="small">Copies a short summary of your last 7 days. Paste it into your Claude chat, or send it to your teacher or parent.</p><button class="btn" data-act="report">Copy my weekly report</button>
  <h2>Settings</h2>
  <label class="tick"><input type="checkbox" id="setnames" ${S.settings.names?'checked':''}><span>Show note names under the music and on the keys (turn off when you can read notes)</span></label>
  <label class="tick"><input type="checkbox" id="setding" ${S.settings.ding !== false ? 'checked' : ''}><span>Soft “ding” when you play a right note</span></label>
  <p style="margin:14px 0 6px"><b>Learner</b> <span class="small muted">${esc(me().name || 'no name yet')}</span></p><div class="seg"><button class="${kid()?'on':''}" data-act="kidmode" data-arg="1">Child mode</button><button class="${kid()?'':'on'}" data-act="kidmode" data-arg="0">Teenager or adult</button></div><p class="small muted">Child mode: shorter lessons, one good run to pass, gentler pass marks, bigger text.</p>
  <p style="margin:14px 0 6px"><b>Daily practice goal</b> <span class="small muted">(10 minutes suits young children)</span></p><div class="seg">${[5,10,15,20,30].map(n => `<button class="${dailyGoal()===n?'on':''}" data-act="goalmin" data-arg="${n}">${n} min</button>`).join('')}</div>
  <div class="list" style="margin-top:8px"><button class="item" data-act="goal"><span class="t">My goal and starting level<small>${esc(goalOf()[1])}</small></span><span class="chev">›</span></button>
  <button class="item" data-act="who"><span class="t">Switch or add a learner<small>${PROF.list.length} on this device</small></span><span class="chev">›</span></button>
  <button class="item" data-act="rename"><span class="t">Change this learner\u2019s name</span><span class="chev">›</span></button>
  <button class="item" data-act="mictest"><span class="t">Microphone check and sensitivity</span><span class="chev">›</span></button>
  <button class="item" data-act="midi"><span class="t">MIDI keyboard (USB cable)<small>${Midi.ok ? 'Connected: ' + esc(Midi.name) : Midi.supported ? 'Not connected' : 'Not available in this browser'}</small></span><span class="chev">›</span></button>
  <button class="item" data-act="backup"><span class="t">Back up or move progress<small>For moving between iPhone and iPad</small></span><span class="chev">›</span></button>
  <button class="item" data-act="reset"><span class="t">Start again from zero<small>This learner only</small></span><span class="chev">›</span></button>${PROF.list.length > 1 ? `<button class="item" data-act="delprof"><span class="t">Remove this learner</span><span class="chev">›</span></button>` : ''}</div>
  <p class="small muted" style="margin-top:20px">Piano Coach ${APP_VERSION} · Course ${esc(C.meta.version)} · Made with Claude. Your progress and sound stay on this device.</p></div>`;
}
ACTIONS.goalmin = n => { S.settings.goalMin = +n; save(); show(); };
function runTitle(ex) { return ({ '@flash': 'Note quiz', '@interval': 'Interval quiz', '@ear': 'Major or minor quiz', '@dyn': 'Loud and soft', '@run': 'Run-through', '@ladder': 'Speed ladder', '@sight': 'Sight-reading tune' })[ex] || EX[ex]?.title || ex; }
document.addEventListener('change', e => { if (e.target.id === 'setnames') { S.settings.names = e.target.checked; save(); } if (e.target.id === 'setding') { S.settings.ding = e.target.checked; save(); } });
function weeklyReport() {
  const since = Date.now() - 7*864e5, runs = S.runs.filter(r => r.t >= since);
  const lessons = LESSONS.filter(l => S.done[l.id] && S.done[l.id] >= since);
  const by = {}; runs.forEach(r => { (by[r.ex] = by[r.ex] || []).push(r); });
  const d = new Date(), mins = []; for (let i = 6; i >= 0; i--) { const x = new Date(d); x.setDate(d.getDate()-i); mins.push(`${x.toLocaleDateString('en-GB',{weekday:'short'})} ${Math.round(S.minutes[todayKey(x)]||0)}`); }
  const nl = nextLesson();
  const notes = Object.entries(S.notes).filter(([k,v]) => typeof v === 'string' && v.trim()).slice(-6).map(([k,v]) => `- ${k}: ${v.trim()}`);
  return [`Piano Coach weekly report (${todayKey()})${me().name ? ' for ' + me().name : ''}${kid() ? ' (child mode)' : ''}`, `Minutes per day: ${mins.join(', ')} (total ${weekMinutes()})`, `Streak: ${streak()} days`, `Course: ${courseTitle()}`, `Goal: ${goalOf()[1]}${S.start ? ` (started as: ${START.find(x=>x[0]===S.start)?.[1]})` : ''}`,
    `Lessons finished this week: ${lessons.map(l => `${l.id} ${l.title}`).join('; ') || 'none'}`, `Next lesson: ${nl.id} ${nl.title}`,
    `Results (best / runs):`, ...Object.entries(by).map(([k,rs]) => `- ${runTitle(k)}: best ${Math.max(...rs.map(r=>r.pct))}%, ${rs.length} runs${rs.some(r=>r.bpm)?`, top speed ${Math.max(...rs.map(r=>r.bpm||0))} bpm`:''}`),
    ...(notes.length ? ['My notes:', ...notes] : []), `How I feel / questions for Claude: (type here)`].join('\n');
}
ACTIONS.report = async () => {
  const txt = weeklyReport(); let ok = false;
  try { await navigator.clipboard.writeText(txt); ok = true; } catch {}
  await dialog(`<h3>${ok ? 'Copied ✓' : 'Your weekly report'}</h3><p class="small">${ok ? 'Now paste it into your Claude chat (or a message to your teacher or parent) and send.' : 'Press and hold in the box, Select All, Copy, then paste into Claude.'}</p><textarea rows="9" readonly>${esc(txt)}</textarea>`);
};
ACTIONS.backup = async () => {
  const code = btoa(unescape(encodeURIComponent(JSON.stringify(S))));
  const r = await dialog(`<h3>Back up or move progress</h3><p class="small"><b>To move:</b> on the old device tap <b>Copy backup</b>, send it to yourself (for example in Notes or Claude), then on the new device paste it below and tap <b>Restore</b>.</p><textarea id="bk" rows="4">${esc(code)}</textarea>`, [['Close', null, 'ghost'], ['Copy backup', 'copy'], ['Restore', 'restore']]);
  if (r === 'copy') { try { await navigator.clipboard.writeText(code); await dialog('<h3>Copied ✓</h3>'); } catch { await dialog('<p>Press and hold in the box to copy.</p>'); } }
};
// restore reads the textarea before the dialog closes
document.addEventListener('click', async e => {
  const b = e.target.closest('.modal [data-i]'); if (!b) return;
  const ta = document.getElementById('bk'); if (!ta || b.textContent !== 'Restore') return;
  try { const obj = JSON.parse(decodeURIComponent(escape(atob(ta.value.trim())))); if (!obj || !obj.done) throw 0; S = Object.assign(blank(), obj); save(); setTimeout(() => { dialog('<h3>Restored ✓</h3>'); show(); }, 50); }
  catch { setTimeout(() => dialog('<h3>That code didn\u2019t work</h3><p>Copy the whole backup code and try again.</p>'), 50); }
}, true);
ACTIONS.reset = async () => { const ok = await dialog('<h3>Start again from zero?</h3><p>This clears all lessons, scores and minutes for this learner on this device. It cannot be undone.</p>', [['Cancel', false, 'ghost'], ['Clear everything', true]]); if (ok) { S = blank(); S.onboarded = true; S.who = true; save(); show(); } };

/* ---------------- Welcome ---------------- */
async function pickGoal(first) {
  const g = await dialog(`<h2 style="margin-top:0">${first ? 'What would you like to reach?' : 'Change my goal'}</h2><p class="small muted">Pick anything, from just for fun up to expert. You can change it any time in Progress.</p>
    <div class="list">${GOALS.map(([id,t,d]) => `<button class="item ${S.goal===id?'next':''}" data-goal="${id}"><span class="t">${esc(t)}<small>${esc(d)}</small></span></button>`).join('')}</div>`, [['Skip for now', null, 'ghost']]);
  return g;
}
document.addEventListener('click', e => { const b = e.target.closest('.modal [data-goal],.modal [data-start]'); if (!b) return; const m = b.closest('.modal'); const ok = m.querySelector('[data-i]'); m._val = b.dataset.goal || b.dataset.start; m.remove(); m._res?.(m._val); }, true);
async function pickStart() {
  return dialog(`<h2 style="margin-top:0">Where are you starting?</h2><p class="small muted">This decides your first lesson. Not sure? Choose the lower one.</p>
    <div class="list">${START.map(([id,t,d]) => `<button class="item" data-start="${id}"><span class="t">${esc(t)}<small>${esc(d)}</small></span></button>`).join('')}</div>`, [['Skip for now', null, 'ghost']]);
}
function applyStart(id) {
  const st = START.find(x => x[0] === id); if (!st) return;
  S.start = id; S.beyond = !st[3];
  const SL = LESSONS, upto = st[3] ? SL.findIndex(l => l.id === st[3]) : id === 'adv' ? SL.length : ALL.starter.lessons.length; delete S.course;
  SL.forEach((l, i) => { if (i < upto && !S.done[l.id]) S.done[l.id] = -1; if (i >= upto && S.done[l.id] === -1) delete S.done[l.id]; });
  save();
}
ACTIONS.goal = async () => { const g = await pickGoal(false); if (g) { S.goal = g; save(); } const st = g ? await pickStart() : null; if (st) applyStart(st); show(); };
async function askWho(title) {
  const r = await dialog(`<h2 style="margin-top:0">${title}</h2><label class="small"><b>First name</b> (so the app knows whose progress this is)<input type="text" data-field maxlength="20" autocomplete="off" value="${esc(me().name || '')}" style="margin-top:6px"></label><p style="margin:14px 0 4px"><b>Who is learning?</b></p><p class="small muted">Child mode gives shorter lessons, gentler pass marks and bigger text. You can change it later in Progress.</p>`, [['A child (about 5 to 10)', 'kid'], ['A teenager or adult', 'adult']]);
  return { name: String(dialog.field || '').trim().slice(0, 20), kid: r === 'kid' };
}
async function welcome() {
  await dialog(`<h1>Welcome to Piano Coach</h1><p>Your own piano teacher in your pocket.</p><ul><li><b>One short lesson a day</b>, 10 to 20 minutes.</li><li><b>The app listens</b> to your piano and waits for the right note.</li><li><b>Read to me:</b> every lesson step can be read aloud.</li><li><b>Everything saves</b> on this device. Nothing you play is recorded or sent anywhere.</li></ul><p class="small muted">Tip: put your phone or iPad on the piano\u2019s music stand. A grown-up should sit with a young child for the first lessons.</p>`, [['Let\u2019s start', true]]);
  if (!S.who) { const w = await askWho('Who is this for?'); Object.assign(me(), w); S.who = true; if (w.kid && S.settings.goalMin === 15) S.settings.goalMin = 10; saveProf(); save(); }
  const g = await pickGoal(true); if (g) S.goal = g;
  const st = await pickStart(); if (st) applyStart(st);
  S.onboarded = true; save(); show();
  if (S.goal && goalRank(S.goal) >= goalRank('g4')) dialog(`<h3>A big goal. Great!</h3><p>Everyone builds on the same basics, so the app gives you the starter course first, then Grade 1 lessons. After that you follow a grade-by-grade plan, shown in the Course tab.</p><p class="small muted">From about Grade 4, a USB-MIDI cable (so the app hears every note exactly) and some lessons with a human teacher will help a lot.</p>`);
}
function switchProfile(id) { save(); stopAll(); $('#layer').innerHTML = ''; PROF.cur = id; saveProf(); loadS(); tab = 'today'; stack = []; show(); scrollTo(0, 0); if (!S.onboarded) welcome(); }
ACTIONS.who = async () => {
  const r = await dialog(`<h2 style="margin-top:0">Who is playing?</h2><p class="small muted">Each learner has their own lessons, stars and streak on this device.</p><div class="list">${PROF.list.map(x => `<button class="item ${x.id === PROF.cur ? 'next' : ''}" data-prof="${x.id}"><span class="ic">${x.kid ? '🧒' : '🙂'}</span><span class="t">${esc(x.name || 'Learner')}<small>${x.kid ? 'Child mode' : 'Teenager or adult'}${x.id === PROF.cur ? ' · playing now' : ''}</small></span></button>`).join('')}</div>`, [['Close', null, 'ghost'], ['Add a learner', 'add']]);
  if (r === 'add') {
    if (PROF.list.length >= 6) return dialog('<h3>Six learners is the limit</h3><p>Remove one in Progress, under Settings, to add another.</p>');
    save(); const id = 'p' + Date.now(); PROF.list.push({ id, name: '', kid: false }); PROF.cur = id; loadS();
    const w = await askWho('New learner'); Object.assign(me(), w); S.who = true; if (w.kid) S.settings.goalMin = 10; saveProf(); save(); tab = 'today'; stack = []; show(); scrollTo(0, 0); welcome();
  } else if (r && r !== PROF.cur) switchProfile(r);
};
document.addEventListener('click', e => { const b = e.target.closest('.modal [data-prof]'); if (!b) return; const m = b.closest('.modal'); m.remove(); m._res?.(b.dataset.prof); }, true);
ACTIONS.kidmode = v => { me().kid = v === '1'; saveProf(); show(); };
ACTIONS.rename = async () => { const r = await dialog(`<h3>Learner name</h3><input type="text" data-field maxlength="20" value="${esc(me().name || '')}">`, [['Cancel', false, 'ghost'], ['Save', true]]); if (r) { me().name = String(dialog.field || '').trim().slice(0, 20); saveProf(); show(); } };
ACTIONS.delprof = async () => {
  if (PROF.list.length < 2) return;
  const ok = await dialog(`<h3>Remove ${esc(me().name || 'this learner')}?</h3><p>This clears this learner\u2019s lessons, scores and minutes on this device. Other learners are not touched. It cannot be undone.</p>`, [['Cancel', false, 'ghost'], ['Remove learner', true]]);
  if (!ok) return; const id = PROF.cur;
  PROF.list = PROF.list.filter(x => x.id !== id);
  try {
    localStorage.removeItem(keyOf(id));
    if (id === 'p1') { const keep = PROF.list[0]; localStorage.setItem(KEY, localStorage.getItem(keyOf(keep.id)) || '{}'); localStorage.removeItem(keyOf(keep.id)); keep.id = 'p1'; } // the first slot uses the original storage key
  } catch {}
  PROF.cur = PROF.list[0].id; saveProf(); loadS(); tab = 'today'; stack = []; show();
};

/* ---------------- Start ---------------- */
Promise.all([fetch('course.json').then(r => r.json()), fetch('levels.json').then(r => r.json()).catch(() => ({ levels: [] })), fetch('grade1.json').then(r => r.json()).catch(() => null)]).then(([data, lv, g1]) => {
  ALL = { starter: data }; EX = Object.assign({}, data.exercises);
  if (g1 && g1.lessons) { ALL.g1 = g1; Object.assign(EX, g1.exercises); }
  LEVELS = lv; useCourse(); show();
  if (S.settings.midi) Midi.start();
  if (!S.onboarded) welcome();
}).catch(e => { console.error(e); $('#app').innerHTML = '<div class="wrap"><h1>Piano Coach</h1><p>Could not load lessons. Check your internet connection and reopen the app.</p></div>'; });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.__pc = { parseNotes, yin, genTune, S: () => S, Mic };
}
