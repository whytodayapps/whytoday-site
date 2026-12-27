/* CueJay online teleprompter. Nothing here talks to a server: the script lives in
   sessionStorage (gone when the tab closes, as the privacy policy says) and the
   reader settings live in localStorage. */
(() => {
'use strict';
const $ = id => document.getElementById(id);

const SAMPLE = `Welcome to CueJay. This is a sample script, so read it out loud and watch how the words move.

Start by finding a comfortable pace. Most people speak at about 130 to 160 words per minute, but there's no right answer. If the text runs ahead of you, slow it down a little. If you're waiting for it, speed it up.

Notice the marker on the left. It points at the line you should be reading. Keep that line close to your camera, and you'll look like you're talking to people, not reading to them.

Lost your place? Pause, then click any word to continue from there. You can also step back one sentence at a time, which helps when you stumble over a long number such as 1,250,000.

Write the way you talk. Short sentences are easier to say. Contractions sound friendlier. And it's fine to pause. Viewers rarely notice a breath, but they always notice a rush.

When you're ready, go back and paste your own words. You don't need an account, and your script stays in this browser tab.

That's it. Take a breath, look up and speak naturally. You've got this.`;

/* ---------- storage ---------- */
const store = (area, key, value) => {
  try {
    const s = window[area];
    if (value === undefined) return s.getItem(key);
    if (value === null) s.removeItem(key); else s.setItem(key, value);
  } catch { /* storage blocked or full: the tool still works */ }
  return null;
};
const LIMITS = { wpm: [60, 260], size: [20, 160], spacing: [1.1, 2.2], width: [40, 100], line: [10, 60] };
const THEMES = ['dark', 'soft', 'light', 'yellow'];
const COUNTDOWNS = [0, 3, 5, 10];
const defaults = () => ({
  wpm: 140, size: Math.min(innerWidth, innerHeight) >= 700 ? 64 : 40, spacing: 1.4, width: 100, line: 28,
  theme: 'dark', countdown: 3, mirror: false,
  step: matchMedia('(prefers-reduced-motion: reduce)').matches,
});
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
const loadSettings = () => {
  const s = defaults();
  let saved = {};
  try { saved = JSON.parse(store('localStorage', 'cuejay.reader')) || {}; } catch { /* keep defaults */ }
  for (const k in LIMITS) if (Number.isFinite(saved[k])) s[k] = clamp(saved[k], LIMITS[k]);
  if (THEMES.includes(saved.theme)) s.theme = saved.theme;
  if (COUNTDOWNS.includes(saved.countdown)) s.countdown = saved.countdown;
  for (const k of ['mirror', 'step']) if (typeof saved[k] === 'boolean') s[k] = saved[k];
  return s;
};
let set = loadSettings();
const saveSettings = () => store('localStorage', 'cuejay.reader', JSON.stringify(set));

/* ---------- words ---------- */
const WORD_CHAR = /[\p{L}\p{N}]/u;
const SENTENCE_END = /[.!?…。！？]["'”’»)\]]*$/;
// Scripts written without spaces: split them with the browser's own word breaker.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const segmenter = self.Intl?.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;

function parse(text) {
  const words = [], sentences = [];
  let previousEnd = 0, ended = true;
  const add = (start, token) => {
    if (!WORD_CHAR.test(token)) { if (SENTENCE_END.test(token)) ended = true; return; }
    if (ended || text.slice(previousEnd, start).includes('\n')) sentences.push(words.length);
    previousEnd = start + token.length;
    words.push([start, previousEnd]);
    ended = SENTENCE_END.test(token);
  };
  for (const m of text.matchAll(/\S+/g)) {
    if (segmenter && UNSPACED.test(m[0])) {
      for (const s of segmenter.segment(m[0])) add(m.index + s.index, s.segment);
    } else add(m.index, m[0]);
  }
  return { words, sentences };
}
const clock = seconds => {
  const s = Math.max(0, Math.round(seconds)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0');
};

/* ---------- editor ---------- */
const box = $('script'), start = $('start'), note = $('editor-note'), undo = $('undo');
let cleared = '', parsed = parse('');
let place = 0; // word to continue from when the reader opens again

function refreshCount() {
  const n = parsed.words.length;
  $('count').textContent = n === 1 ? '1 word' : n.toLocaleString('en') + ' words';
  $('duration').textContent = clock(n / set.wpm * 60);
  $('start-wpm').value = set.wpm;
  $('start-wpm').setAttribute('aria-valuetext', set.wpm + ' words per minute');
  $('start-wpm-out').textContent = set.wpm + ' words a minute';
  start.querySelector('span').textContent = n ? 'Start reading' : 'Try a sample';
  $('clear').disabled = !box.value;
}
let countTimer = 0;
function scriptChanged() {
  store('sessionStorage', 'cuejay.script', box.value || null);
  parsed = parse(box.value);
  place = 0;
  refreshCount();
}
function setScript(text) { box.value = text; scriptChanged(); }
function say(text, canUndo) { note.textContent = text; undo.hidden = !canUndo; }

box.addEventListener('input', () => {
  say('', false);
  clearTimeout(countTimer);
  countTimer = setTimeout(scriptChanged, box.value.length > 20000 ? 300 : 0);
});
$('clear').addEventListener('click', () => {
  cleared = box.value;
  setScript('');
  say('Script cleared.', true);
  box.focus();
});
undo.addEventListener('click', () => { setScript(cleared); say('', false); box.focus(); });

function decode(buffer) {
  const b = new Uint8Array(buffer);
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); }
  catch { return new TextDecoder('windows-1252').decode(b); }
}
async function openFile(file) {
  if (!file) return;
  if (!/\.(txt|md|markdown|text)$/i.test(file.name)) {
    return say('That file type can’t be opened. Use a .txt or .md file, or copy the text and paste it here.', false);
  }
  if (file.size > 2e6) return say('That file is too big. The limit is 2 MB of text.', false);
  try {
    const text = decode(await file.arrayBuffer()).replace(/\r\n?/g, '\n');
    cleared = box.value;
    setScript(text);
    say('Opened ' + file.name + '.', !!cleared);
  } catch { say('That file couldn’t be read. Try copying the text and pasting it here.', false); }
}
$('open').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', e => { openFile(e.target.files[0]); e.target.value = ''; });
const card = $('tool');
const hasFile = e => [...(e.dataTransfer?.types || [])].includes('Files');
card.addEventListener('dragover', e => { if (hasFile(e)) { e.preventDefault(); card.classList.add('drop'); } });
card.addEventListener('dragleave', e => { if (!card.contains(e.relatedTarget)) card.classList.remove('drop'); });
card.addEventListener('drop', e => {
  card.classList.remove('drop');
  if (hasFile(e)) { e.preventDefault(); openFile(e.dataTransfer.files[0]); }
});

/* ---------- reader: layout ---------- */
const reader = $('reader'), stage = $('stage'), text = $('prompt'), panel = $('panel');
let script = parsed, spans = [], lines = [], lineOf = [], totalUnits = 0, unitPx = 1;
let units = 0;        // reading position, in average word heights, so speed in pixels is constant
let playing = false, frame = 0, last = 0, readMs = 0, counting = 0, countTick = 0, shownY = null;

function render(source) {
  const out = document.createDocumentFragment();
  let at = 0;
  spans = script.words.map(([a, b], i) => {
    out.append(source.slice(at, a));
    const s = document.createElement('span');
    s.textContent = source.slice(a, b);
    s.dataset.i = i;
    out.append(s);
    at = b;
    return s;
  });
  out.append(source.slice(at));
  text.replaceChildren(out);
}

// Each line owns the space down to the next line, so a paragraph gap is a
// natural pause and the scroll speed never changes. Same method as the app.
function measure() {
  const word = lines.length ? wordAt(units) : place;
  const origin = text.getBoundingClientRect().top;
  lines = []; lineOf = [];
  const rects = spans.map(s => s.getClientRects()[0] || s.getBoundingClientRect());
  rects.forEach((r, i) => {
    const top = r.top - origin;
    if (!lines.length || Math.abs(top - lines[lines.length - 1].top) > r.height / 2) {
      lines.push({ first: i, n: 0, top, h: set.size * set.spacing });
    }
    lines[lines.length - 1].n++;
    lineOf[i] = lines.length - 1;
  });
  unitPx = spans.length ? lines.length * set.size * set.spacing / spans.length : 1;
  let u = 0;
  lines.forEach((l, i) => {
    l.span = i + 1 < lines.length ? lines[i + 1].top - l.top : l.h;
    l.u = u;
    u += l.span / unitPx;
  });
  totalUnits = u;
  units = unitsAt(word);
}
function lineAtUnits(u) {
  let lo = 0, hi = lines.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lines[mid].u <= u) lo = mid; else hi = mid - 1; }
  return lines[lo];
}
function wordAt(u) {
  if (!lines.length) return 0;
  if (u >= totalUnits) return spans.length;
  const l = lineAtUnits(u);
  return l.first + Math.min(1, (u - l.u) * unitPx / l.span) * l.n;
}
function unitsAt(word) {
  if (!lines.length) return 0;
  if (word >= spans.length) return totalUnits;
  const l = lines[lineOf[Math.floor(word)]];
  return l.u + (word - l.first) / l.n * l.span / unitPx;
}
function draw() {
  if (!lines.length) return;
  const l = lineAtUnits(units);
  // Halfway through a line it sits exactly on the reading band.
  const y = lines[0].top + (set.step && units < totalUnits ? l.u : units) * unitPx - (set.step ? 0 : lines[0].h / 2);
  if (y !== shownY) {
    text.style.transform = `translate3d(0,${(stage.clientHeight * set.line / 100 - y).toFixed(2)}px,0)`;
    shownY = y;
  }
  const elapsed = clock(Math.floor(readMs / 1000)), seconds = Math.round((totalUnits - units) / set.wpm * 60);
  const left = (seconds ? '−' : '') + clock(seconds);
  if ($('elapsed').textContent !== elapsed) $('elapsed').textContent = elapsed;
  if ($('left').textContent !== left) $('left').textContent = left;
}

/* ---------- reader: moving ---------- */
function tick(now) {
  if (!playing) return;
  const dt = Math.min(500, Math.max(0, now - last)); // a stalled browser must not make the text jump
  last = now;
  readMs += dt;
  units = Math.min(totalUnits, units + dt * set.wpm / 60000);
  draw();
  if (units >= totalUnits) return pause();
  frame = requestAnimationFrame(tick);
}
function play() {
  stopCountdown();
  if (playing || !spans.length) return;
  if (units >= totalUnits) { units = 0; readMs = 0; }
  playing = true;
  last = performance.now();
  frame = requestAnimationFrame(tick);
  update();
  stayAwake();
  wakeControls();
}
function pause() {
  stopCountdown();
  playing = false;
  cancelAnimationFrame(frame);
  letSleep();
  update();
  wakeControls();
}
function startCountdown() {
  counting = set.countdown;
  $('countdown-number').textContent = counting;
  $('countdown').hidden = false;
  countTick = setInterval(() => {
    counting--;
    if (counting <= 0) play(); else $('countdown-number').textContent = counting;
  }, 1000);
  stayAwake();
  update();
}
function stopCountdown() {
  if (!counting && !countTick) return;
  clearInterval(countTick);
  counting = countTick = 0;
  $('countdown').hidden = true;
}
function toggle() {
  if (counting || playing) return pause();
  closePanel();
  const atStart = units <= 0 || units >= totalUnits;
  if (atStart && set.countdown) {
    units = 0; readMs = 0; draw(); startCountdown();
  } else play();
}
function seek(word) { units = unitsAt(Math.max(0, Math.min(spans.length, word))); draw(); wakeControls(); }
function sentence(step) {
  const now = Math.floor(wordAt(units) + 0.001), s = script.sentences;
  if (step < 0) seek(s.filter(i => i < now).pop() ?? 0);
  else seek(s.find(i => i > now) ?? spans.length);
}
function restart() { stopCountdown(); readMs = 0; seek(0); update(); }

let lock = null, wantLock = false;
async function stayAwake() {
  wantLock = true;
  if (lock || !navigator.wakeLock) return;
  try {
    const l = await navigator.wakeLock.request('screen');
    if (!wantLock || lock) { l.release(); return; }
    lock = l;
    l.addEventListener('release', () => { if (lock === l) lock = null; });
  } catch { /* refused: the screen may dim by itself */ }
}
function letSleep() { wantLock = false; lock?.release().catch(() => {}); lock = null; }

/* ---------- reader: settings ---------- */
const settingInputs = { size: 'px', spacing: '×', width: '%', line: '%' };
function change(key, value) {
  if (LIMITS[key]) value = clamp(value, LIMITS[key]);
  if (set[key] === value) return;
  set[key] = value;
  saveSettings();
  apply(['size', 'spacing', 'width'].includes(key));
  if (key === 'wpm') refreshCount();
}
function apply(relayout) {
  reader.dataset.theme = set.theme;
  stage.classList.toggle('mirrored', set.mirror);
  stage.style.setProperty('--size', set.size + 'px');
  stage.style.setProperty('--spacing', set.spacing);
  stage.style.setProperty('--width', set.width / 100);
  stage.style.setProperty('--line', set.line + '%');
  shownY = null;
  if (!reader.hidden) { if (relayout) measure(); draw(); }
  update();
}
function update() {
  const active = playing || counting > 0;
  $('play').setAttribute('aria-label', counting ? 'Cancel countdown' : playing ? 'Pause' : 'Play');
  $('play').dataset.state = active ? 'pause' : 'play';
  reader.classList.toggle('playing', playing);
  $('wpm').value = set.wpm;
  $('wpm').setAttribute('aria-valuetext', set.wpm + ' words per minute');
  $('wpm-out').textContent = set.wpm;
  $('mirror').setAttribute('aria-pressed', set.mirror);
  for (const k in settingInputs) {
    $('set-' + k).value = set[k];
    $('out-' + k).textContent = (k === 'spacing' ? set[k].toFixed(1) : set[k]) + settingInputs[k];
  }
  $('set-step').checked = set.step;
  for (const r of panel.querySelectorAll('[name=theme]')) r.checked = r.value === set.theme;
  for (const r of panel.querySelectorAll('[name=countdown]')) r.checked = +r.value === set.countdown;
}
function openPanel() {
  pause();
  panel.hidden = false;
  reader.classList.add('has-panel');
  $('settings').setAttribute('aria-expanded', 'true');
  panel.querySelector('input').focus({ preventScroll: true });
}
function closePanel() {
  if (panel.hidden) return false;
  panel.hidden = true;
  reader.classList.remove('has-panel');
  $('settings').setAttribute('aria-expanded', 'false');
  return true;
}

/* ---------- reader: open and close ---------- */
const behind = () => [...document.body.children].filter(e => e !== reader && e.tagName !== 'SCRIPT');
function openReader() {
  clearTimeout(countTimer);
  if (!parse(box.value).words.length) setScript(SAMPLE); else parsed = parse(box.value);
  say('', false);
  script = parsed;
  reader.hidden = false;
  document.documentElement.classList.add('reading');
  behind().forEach(e => { e.inert = true; });
  lines = []; readMs = 0;
  render(box.value);
  apply(true);
  // Lets the phone's Back button close the reader instead of leaving the page.
  try { history.pushState({ cuejayReader: 1 }, ''); } catch { /* not allowed here */ }
  $('play').focus({ preventScroll: true });
  if (units <= 0) toggle(); else wakeControls();
}
function closeReader(fromHistory) {
  if (reader.hidden) return;
  pause();
  closePanel();
  place = units >= totalUnits ? 0 : Math.floor(wordAt(units));
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  reader.hidden = true;
  text.replaceChildren();
  document.documentElement.classList.remove('reading');
  behind().forEach(e => { e.inert = false; });
  refreshCount();
  start.focus({ preventScroll: true });
  if (fromHistory !== true && history.state?.cuejayReader) history.back();
}
addEventListener('popstate', () => closeReader(true));

const canFullscreen = !!(document.fullscreenEnabled && document.documentElement.requestFullscreen);
$('full').hidden = !canFullscreen;
function toggleFull() {
  if (!canFullscreen) return;
  (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
}
document.addEventListener('fullscreenchange', () => {
  $('full').setAttribute('aria-label', document.fullscreenElement ? 'Leave full screen' : 'Full screen');
});

/* Controls step aside while the text moves, and come back on any movement. */
let idle = 0;
function wakeControls() {
  reader.classList.remove('quiet');
  clearTimeout(idle);
  if (playing) idle = setTimeout(() => {
    if (playing && !reader.querySelector('.bar :focus-visible')) reader.classList.add('quiet');
  }, 2500);
}

/* ---------- reader: input ---------- */
const actions = {
  play: toggle, back: () => sentence(-1), restart, close: () => closeReader(), full: toggleFull,
  slower: () => change('wpm', set.wpm - 5), faster: () => change('wpm', set.wpm + 5),
  smaller: () => change('size', set.size - 4), larger: () => change('size', set.size + 4),
  mirror: () => change('mirror', !set.mirror),
  settings: () => { if (!closePanel()) openPanel(); },
  'panel-close': () => { closePanel(); $('settings').focus({ preventScroll: true }); },
  'panel-reset': () => { const { wpm } = set; set = { ...defaults(), wpm }; saveSettings(); apply(true); },
};
for (const id in actions) $(id).addEventListener('click', e => {
  actions[id]();
  // After a mouse or touch click, Space should play or pause, not press the same button again.
  if (e.detail && !reader.hidden && panel.hidden) stage.focus({ preventScroll: true });
  if (!reader.hidden) wakeControls();
});
start.addEventListener('click', openReader);
$('countdown').addEventListener('click', pause);
$('start-wpm').addEventListener('input', e => change('wpm', +e.target.value));
$('wpm').addEventListener('input', e => { change('wpm', +e.target.value); wakeControls(); });
$('wpm').addEventListener('pointerup', () => setTimeout(() => stage.focus({ preventScroll: true })));
for (const k in settingInputs) $('set-' + k).addEventListener('input', e => change(k, +e.target.value));
$('set-step').addEventListener('change', e => change('step', e.target.checked));
panel.addEventListener('change', e => {
  if (e.target.name === 'theme') change('theme', e.target.value);
  if (e.target.name === 'countdown') change('countdown', +e.target.value);
});

let drag = null;
stage.addEventListener('pointerdown', e => {
  if (e.button) return;
  drag = { id: e.pointerId, y: e.clientY, from: units, moved: false, playing };
  try { stage.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
});
stage.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') wakeControls();
  if (!drag || e.pointerId !== drag.id) return;
  const dy = e.clientY - drag.y;
  if (!drag.moved && Math.abs(dy) < 8) return;
  if (!drag.moved) { drag.moved = true; drag.y = e.clientY; drag.from = units; return; }
  units = Math.max(0, Math.min(totalUnits, drag.from - dy / unitPx));
  draw();
});
stage.addEventListener('pointerup', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const { moved, playing: was } = drag;
  drag = null;
  if (moved) return wakeControls();
  if (closePanel()) return;
  if (was) return pause();
  // Pointer capture retargets the event, so look up the word under the finger.
  const hit = document.elementsFromPoint(e.clientX, e.clientY).find(n => n.dataset?.i);
  if (hit) seek(+hit.dataset.i); else wakeControls();
});
stage.addEventListener('pointercancel', () => { drag = null; });
stage.addEventListener('wheel', e => {
  if (e.ctrlKey) return;
  e.preventDefault();
  const px = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? stage.clientHeight : 1);
  units = Math.max(0, Math.min(totalUnits, units + px / unitPx));
  draw();
  wakeControls();
}, { passive: false });

const KEYS = {
  ' ': toggle, PageDown: toggle, PageUp: () => sentence(-1), // PageUp and PageDown: presentation remotes
  ArrowUp: actions.faster, ArrowDown: actions.slower,
  ArrowLeft: () => sentence(-1), ArrowRight: () => sentence(1), Home: restart,
  '+': actions.larger, '=': actions.larger, '-': actions.smaller, _: actions.smaller,
  m: actions.mirror, f: toggleFull, s: actions.settings,
};
document.addEventListener('keydown', e => {
  if (reader.hidden || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    if (closePanel()) $('settings').focus({ preventScroll: true });
    else if (document.fullscreenElement) toggleFull();
    else closeReader();
    return;
  }
  const field = e.target.closest?.('input'), button = e.target.closest?.('button');
  if (field && /^(Arrow|Home|End|Page| )/.test(e.key)) return;
  if (button && e.key === ' ') return;
  const action = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!action) return;
  e.preventDefault();
  if (e.repeat && !/^(Arrow(Up|Down)|[-+=_])/.test(e.key)) return;
  action();
  wakeControls();
});
document.addEventListener('visibilitychange', () => { if (document.hidden && !reader.hidden) pause(); });
let resizeTimer = 0;
new ResizeObserver(() => {
  if (reader.hidden) return;
  cancelAnimationFrame(resizeTimer);
  resizeTimer = requestAnimationFrame(() => { if (!reader.hidden) { measure(); shownY = null; draw(); } });
}).observe(stage);

/* ---------- boot ---------- */
box.value = box.value || store('sessionStorage', 'cuejay.script') || '';
parsed = parse(box.value);
refreshCount();
update();
start.disabled = false;
})();
