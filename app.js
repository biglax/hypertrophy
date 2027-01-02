import * as E from './engine.js?v=4';
import * as N from './nutrition.js?v=4';

const KEY = 'hyp_v1';

let state = null;
let screen = 'today'; // today | session | done | progress | program
let lastOutcomes = null;
let lastDoneName = '';
let timer = { end: 0, iv: null, on: false, total: 0 };
let toastT = null;

const view = () => document.getElementById('view');
const $ = (id) => document.getElementById(id);

/* -------------------------------------------------------------------- state */

function blank() {
  return {
    v: 1,
    prog: E.PROGRAM_VERSION,
    cycle: 1,
    week: 1,
    sessionIndex: 0,
    loads: {},
    draft: null,
    history: [],
    steps: {},
    walks: {},
    bw: [],
    waist: [],
    cfg: { goal: E.DEFAULT_GOAL, goalRate: N.DEFAULT_GOAL_RATE, protein: N.DEFAULT_PROTEIN },
    fuel: { target: null, entries: [], regulars: [], checkins: [] },
    createdAt: Date.now(),
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && s.v === 1) return s;
    }
  } catch (e) {}
  return null;
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {}
}

/* ------------------------------------------------------------------ helpers */

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function clamp(x, a, b) {
  return Math.max(a, Math.min(b, x));
}

function prettyDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function draftKey() {
  return `${state.cycle}:${state.week}:${state.sessionIndex}`;
}

function prescFor(ex) {
  return E.prescribe(state.loads[ex.id] || null, ex, state.week);
}

function siblingWeight(ex) {
  for (const id in E.EX) {
    if (id === ex.id) continue;
    if (E.EX[id].group !== ex.group) continue;
    const l = state.loads[id];
    if (l && l.w != null) return l.w;
  }
  return null;
}

function loadText(ex) {
  const p = prescFor(ex);
  if (ex.bw) return 'Bodyweight';
  if (p.calibrate) return 'calibrate';
  if (ex.invert && p.w === 0) return 'bodyweight';
  return `${ex.invert ? 'assist ' : ''}${E.fmt(p.w)} kg`;
}

function prescText(ex) {
  const p = prescFor(ex);
  return `${p.sets} × ${p.lo}-${p.hi}${ex.perSide ? ' each' : ''}`;
}

function stepMarks() {
  const k = E.weekKey(state.cycle, state.week);
  if (!Array.isArray(state.steps[k])) state.steps[k] = E.STEP_DAYS.map(() => false);
  return state.steps[k];
}

function walkMarks() {
  const k = E.weekKey(state.cycle, state.week);
  if (!Array.isArray(state.walks[k])) state.walks[k] = E.WALKS.map(() => false);
  return state.walks[k];
}

function bwSorted() {
  return (state.bw || []).slice().sort((a, b) => new Date(a.date) - new Date(b.date));
}

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('on'), 2200);
}

function openSheet(html) {
  const root = $('sheetRoot');
  root.innerHTML = `<div class="scrim" data-act="scrim"><div class="sheet">${html}</div></div>`;
  root.style.display = 'block';
}

function closeSheet() {
  const root = $('sheetRoot');
  root.style.display = 'none';
  root.innerHTML = '';
  fuelUI = null;
}

function navHtml() {
  const items = [
    ['today', 'Today'],
    ['fuel', 'Fuel'],
    ['progress', 'Progress'],
    ['program', 'Program'],
  ];
  return `<nav class="nav"><div class="nav-inner">${items
    .map(([k, label]) => `<button class="${screen === k || (k === 'today' && (screen === 'session' || screen === 'done')) ? 'on' : ''}" data-act="nav" data-screen="${k}">${label}</button>`)
    .join('')}</div></nav>`;
}

/* -------------------------------------------------------------------- today */

function railHtml() {
  return `<div class="rail">${Array.from({ length: E.CYCLE_WEEKS }, (_, i) => {
    const w = i + 1;
    const cls = w < state.week ? 'done' : w === state.week ? 'now' : '';
    return `<span class="${cls}"></span>`;
  }).join('')}</div>`;
}

function exRow(ex) {
  const ss = ex.pair ? `<span class="ss">SS${ex.pair}</span>` : '';
  return `<div class="exrow">
    <div class="exrow-l"><span class="exrow-name">${esc(ex.name)}</span>${ss}</div>
    <div class="exrow-r"><span class="exrow-sets">${prescText(ex)}</span><span class="exrow-load">${loadText(ex)}</span></div>
  </div>`;
}

function todayHtml() {
  const s = E.SESSIONS[state.sessionIndex];
  const deload = E.isDeload(state.week);
  const hasDraft = state.draft && state.draft.key === draftKey();
  const calibrating = Object.keys(state.loads).length === 0;
  const totalSets = s.exercises.reduce((a, ex) => a + prescFor(ex).sets, 0);

  return `<div class="wrap">
    <div class="top">
      <div class="top-inner">
        <div>
          <div class="eyebrow">Cycle ${state.cycle} · Week ${state.week} of ${E.CYCLE_WEEKS}</div>
          <h1 class="phase-title">${s.name}${deload ? ' · deload' : ''}</h1>
          <div class="phase-sub">${s.sub} · usually ${s.day}</div>
        </div>
        <div class="block-tag">${E.PROGRAM_VERSION}</div>
      </div>
      ${railHtml()}
    </div>

    ${deload ? `<div class="banner">Deload week. Half the sets, same weights, RIR 3. The load holds where week 5 left it and progression resumes next week.</div>` : ''}
    ${calibrating ? `<div class="banner info">Calibration: pick a load where the bottom of the rep range leaves 2 reps in reserve. The app starts progressing from whatever you log.</div>` : ''}

    <div class="card">
      <div class="card-head">
        <div>
          <h2 class="lift-name">${s.name}</h2>
          <div class="tm-note">${s.exercises.length} exercises · ${totalSets} sets</div>
        </div>
        <div class="tm-note">${seenCount()} logged</div>
      </div>
      <div class="exlist">${s.exercises.map(exRow).join('')}</div>
    </div>

    ${hasDraft
      ? `<div class="btn-row" style="margin-top:14px">
          <button class="btn ghost" data-act="discard">Discard</button>
          <button class="btn accent" data-act="resume">Resume ${s.name}</button>
        </div>`
      : `<button class="btn accent" data-act="start" style="margin-top:14px">Start ${s.name}</button>`}

    ${stepsCardHtml()}
  </div>
  ${navHtml()}`;
}

function seenCount() {
  return (state.history || []).filter((h) => h.session === E.SESSIONS[state.sessionIndex].id).length;
}

/* ------------------------------------------------------------------ session */

function draftEntry(ex) {
  const load = state.loads[ex.id] || null;
  const p = E.prescribe(load, ex, state.week);
  const lastReps = load && load.last && load.last.reps ? load.last.reps : null;
  const sets = [];
  for (let i = 0; i < p.sets; i++) {
    sets.push({
      w: p.bw ? null : p.w,
      reps: lastReps && lastReps[i] != null ? lastReps[i] : null,
      done: false,
    });
  }
  return { sets, rir: 2 };
}

function buildDraft() {
  const session = E.SESSIONS[state.sessionIndex];
  const entries = {};
  for (const slot of session.exercises) entries[slot.id] = draftEntry(slot);
  return { key: draftKey(), started: Date.now(), entries, swaps: {} };
}

/** The exercise actually trained for this slot (an alternate if it was swapped this session). */
function slotEx(slot) {
  const altId = state.draft && state.draft.swaps ? state.draft.swaps[slot.id] : null;
  return altId && E.EX[altId] ? E.EX[altId] : E.EX[slot.id] || slot;
}

function ensureEntry(ex) {
  if (!state.draft.entries[ex.id]) state.draft.entries[ex.id] = draftEntry(ex);
  return state.draft.entries[ex.id];
}

function startSession() {
  state.draft = buildDraft();
  save();
  screen = 'session';
  render();
  window.scrollTo(0, 0);
}

function sessionCounts() {
  const s = E.SESSIONS[state.sessionIndex];
  let total = 0;
  let done = 0;
  for (const slot of s.exercises) {
    const d = ensureEntry(slotEx(slot));
    total += d.sets.length;
    done += d.sets.filter((x) => x.done).length;
  }
  return { total, done };
}

function setRowHtml(ex, i, s) {
  const sug = s.w == null && !ex.bw ? siblingWeight(ex) : null;
  const wField = ex.bw
    ? `<span class="bwtag">BW</span>`
    : `<input class="sw" type="number" inputmode="decimal" step="${ex.inc || 2.5}" min="0"
        data-act="sw" data-ex="${ex.id}" data-i="${i}" value="${s.w != null ? s.w : ''}" placeholder="${sug != null ? sug : 'kg'}" />`;
  return `<div class="setrow ${s.done ? 'done' : ''}">
    <span class="sn">${i + 1}</span>
    ${wField}
    <span class="x">×</span>
    <input class="sr" type="number" inputmode="numeric" step="1" min="0"
      data-act="sr" data-ex="${ex.id}" data-i="${i}" value="${s.reps != null ? s.reps : ''}" placeholder="reps" />
    <button class="tick ${s.done ? 'on' : ''}" data-act="tick" data-ex="${ex.id}" data-i="${i}" aria-label="Set ${i + 1} done"></button>
  </div>`;
}

function warmupHtml(ex, w) {
  const list = E.warmups(ex, w)
    .map((s) => `${E.fmt(s.kg)} × ${s.reps}`)
    .join(' · ');
  let plates = '';
  if (ex.bar) {
    const pl = E.platesFor(w);
    plates = pl.ok
      ? pl.plates.length
        ? `20 kg bar + ${E.fmt(pl.perSide)} per side (${pl.plates.join(' + ')})`
        : 'empty 20 kg bar'
      : `${E.fmt(w)} kg does not load evenly on 25/20/15/10/5/2.5/1.25 plates`;
  }
  if (!list && !plates) return '';
  return `<div class="warm">
    ${plates ? `<div class="warm-h">${esc(plates)}</div>` : ''}
    <div class="warm-sets">Warm-up · ${list}</div>
  </div>`;
}

function exBlockHtml(slot) {
  const ex = slotEx(slot);
  const d = ensureEntry(ex);
  const p = E.prescribe(state.loads[ex.id] || null, ex, state.week);
  const load = state.loads[ex.id] || null;
  const ss = ex.pair ? `<span class="ss">SS${ex.pair}</span>` : '';
  const swapped = ex.id !== slot.id;
  const lastLine =
    p.calibrate && !ex.bw
      ? `<div class="ex-note">Calibrate: a load where ${p.lo} reps leaves 2 in reserve.${
          siblingWeight(ex) != null ? ` ${E.fmt(siblingWeight(ex))} kg on the other day.` : ''
        }</div>`
      : load && load.last && load.last.reps && load.last.reps.length
        ? `<div class="ex-note">Last: ${ex.bw ? '' : `${E.fmt(load.last.w)} kg × `}${load.last.reps.join(', ')}</div>`
        : '';
  const rir = d.rir == null ? 2 : d.rir;
  return `<div class="exblock" data-ex="${ex.id}" data-slot="${slot.id}">
    <div class="exblock-head">
      <div class="exblock-l"><span class="exblock-name">${esc(ex.name)}</span>${ss}${swapped ? '<span class="ss alt">swapped</span>' : ''}</div>
      <div class="exblock-presc">${p.sets} × ${p.lo}-${p.hi}${ex.perSide ? ' each' : ''}${ex.bw ? '' : ` · ${p.calibrate ? 'calibrate' : `${E.fmt(p.w)} kg`}`}</div>
    </div>
    ${p.w ? warmupHtml(ex, p.w) : ''}
    ${ex.note ? `<div class="ex-note dim">${esc(ex.note)}</div>` : ''}
    ${lastLine}
    <div class="setrows">${d.sets.map((s, i) => setRowHtml(ex, i, s)).join('')}</div>
    <div class="exblock-foot">
      <button class="mini" data-act="swap-open" data-ex="${slot.id}">${swapped ? 'Change back' : 'Swap'}</button>
      <span class="rirwrap"><span class="rir-label">RIR last set</span>
        ${[0, 1, 2, 3, 4]
          .map((n) => `<button class="rirbtn ${rir === n ? 'on' : ''}" data-act="set-rir" data-ex="${ex.id}" data-rir="${n}">${n === 4 ? '4+' : n}</button>`)
          .join('')}
      </span>
    </div>
  </div>`;
}

function elapsedText(started) {
  const secs = Math.max(0, Math.floor((Date.now() - started) / 1000));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

function sessionHtml() {
  const s = E.SESSIONS[state.sessionIndex];
  const d = state.draft;
  const c = sessionCounts();
  const pct = c.total ? Math.round((c.done / c.total) * 100) : 0;
  const rir = d.rir;
  return `<div class="wrap">
    <div class="top">
      <div class="top-inner">
        <div>
          <div class="eyebrow">Cycle ${state.cycle} · Week ${state.week}${E.isDeload(state.week) ? ' · deload' : ''}</div>
          <h1 class="phase-title">${s.name}</h1>
          <div class="phase-sub">${c.done}/${c.total} sets · <span id="elapsed">${elapsedText(d.started)}</span></div>
        </div>
        <button class="xbtn" data-act="close-session">Close</button>
      </div>
    </div>
    <div class="progress"><i style="width:${pct}%"></i></div>
    ${s.exercises.map((slot) => exBlockHtml(slot)).join('')}
    <button class="btn accent" data-act="finish-session" style="margin-top:14px">Finish ${s.name}</button>
    <p class="foot">RIR = reps left in reserve on your last set. Kept at 2 unless you change it.</p>
  </div>`;
}

function tickSet(exId, i) {
  const ex = E.EX[exId];
  const cell = state.draft.entries[exId].sets[i];
  if (cell.done) {
    cell.done = false;
    save();
    render(true);
    return;
  }
  if (!ex.bw && !(cell.w > 0)) return toast('Enter a weight first');
  if (!(cell.reps > 0)) return toast('Enter reps first');
  cell.done = true;
  save();
  if (ex.rest) startTimer(ex.rest);
  render(true);
}

function finishPrompt() {
  const s = E.SESSIONS[state.sessionIndex];
  const c = sessionCounts();
  const missing = c.total - c.done;
  openSheet(`<h3>Finish ${s.name}?</h3>
    <p>${c.done} of ${c.total} sets ticked.${
      missing ? ` ${missing} unticked sets are logged as skipped and those exercises hold their load.` : ''
    }</p>
    <div class="btn-row">
      <button class="btn ghost" data-act="close-sheet">Not yet</button>
      <button class="btn accent" data-act="confirm-finish">Finish</button>
    </div>`);
}

function confirmFinish() {
  const session = E.SESSIONS[state.sessionIndex];
  const results = [];
  for (const slot of session.exercises) {
    const ex = slotEx(slot);
    const d = ensureEntry(ex);
    const doneSets = d.sets.filter((x) => x.done && x.reps > 0);
    if (!doneSets.length) continue;
    results.push({
      id: ex.id,
      sets: doneSets.map((x) => ({ w: ex.bw ? null : x.w, reps: x.reps })),
      rir: d.rir,
      complete: doneSets.length === d.sets.length,
    });
  }
  lastDoneName = session.name;
  lastOutcomes = E.completeSession(state, results, new Date().toISOString());
  state.draft = null;
  save();
  closeSheet();
  screen = 'done';
  render();
  window.scrollTo(0, 0);
}

/* --------------------------------------------------------------------- done */

function doneHtml() {
  const rows = (lastOutcomes || [])
    .map(
      (o) => `<div class="orow">
        <div class="oname">${esc(o.name)}${o.pr ? ' <span class="prbadge">PR</span>' : ''}</div>
        <div class="oval ${o.outcome}">${E.outcomeLine(o)}</div>
      </div>`
    )
    .join('');
  const next = E.SESSIONS[state.sessionIndex];
  return `<div class="wrap">
    <div class="top">
      <div class="top-inner">
        <div>
          <div class="eyebrow">Session logged</div>
          <h1 class="phase-title">${esc(lastDoneName || 'Done')}</h1>
          <div class="phase-sub">Here is what changed for next time.</div>
        </div>
        <div class="block-tag">${E.PROGRAM_VERSION}</div>
      </div>
    </div>
    <div class="card">
      <div class="section-label">Next time <b>double progression</b></div>
      ${rows || '<div class="empty">No sets were logged.</div>'}
    </div>
    <div class="nextup">Next up <b>${next.name}</b> · ${next.sub} · usually ${next.day}</div>
    <button class="btn accent" data-act="nav" data-screen="today" style="margin-top:14px">Back to Today</button>
  </div>
  ${navHtml()}`;
}

/* ------------------------------------------------------------------- steps */

function stepsCardHtml() {
  const marks = stepMarks();
  const done = marks.filter(Boolean).length;
  const wm = walkMarks();
  return `<div class="card">
    <div class="section-label">Steps <b>${done}/7 days at ${E.STEP_FLOOR.toLocaleString()}+</b></div>
    <div class="steps">
      ${E.STEP_DAYS.map(
        (d, i) => `<button class="step-day ${marks[i] ? 'hit' : ''}" data-act="step" data-idx="${i}">${d}</button>`
      ).join('')}
    </div>
    <p class="steps-note">Tick a day once you clear ${E.STEP_FLOOR.toLocaleString()}. Steps and the walks are what move the cut without adding recovery cost.</p>
    <div class="section-label">Rest-day walk <b>${wm.filter(Boolean).length}/3</b></div>
    <div class="walks">
      ${E.WALKS.map(
        (d, i) => `<button class="walk ${wm[i] ? 'hit' : ''}" data-act="walk" data-idx="${i}"><span class="wtick"></span>${d} · 30 min</button>`
      ).join('')}
    </div>
  </div>`;
}

/* --------------------------------------------------------------- bodyweight */

function bwCardHtml() {
  const list = bwSorted();
  const goal = +state.cfg.goal || E.DEFAULT_GOAL;
  const last = list[list.length - 1] || null;
  const first = list[0] || null;
  const prev = list[list.length - 2] || null;
  const pct = first && last ? clamp(((first.kg - last.kg) / Math.max(0.1, first.kg - goal)) * 100, 0, 100) : 0;
  const rate =
    list.length >= 2
      ? E.ratePerWeek(list.map((x) => ({ date: x.date, value: x.kg })))
      : null;
  const delta = last && prev ? last.kg - prev.kg : null;

  return `<div class="card">
    <div class="section-label">Bodyweight <b>${last ? `${E.fmt(last.kg)} kg` : 'no entries'}</b></div>
    <div class="bw-top">
      <div class="bw-now">${last ? E.fmt(last.kg) : '—'}<small>kg</small></div>
      <div class="bw-right">
        ${last ? `<span>goal ${E.fmt(goal)} kg · ${E.fmt(Math.round((last.kg - goal) * 10) / 10)} to go</span>` : `<span>goal ${E.fmt(goal)} kg</span>`}
        ${delta != null ? `<span class="bw-delta ${delta <= 0 ? 'good' : 'up'}">${delta > 0 ? '+' : ''}${E.fmt(delta)} vs last</span>` : ''}
      </div>
    </div>
    <div class="bw-bar"><i style="width:${pct}%"></i></div>
    <div class="bw-input">
      <input type="number" inputmode="decimal" step="0.1" id="bwIn" placeholder="weigh-in, e.g. 83.4" />
      <button class="btn ghost sm" data-act="bw-log">Log</button>
    </div>
    ${rate != null ? `<div class="bw-hist"><span>trend <b>${rate > 0 ? '+' : ''}${E.fmt(rate)} kg/wk</b></span><span>${list.length} weigh-ins</span></div>` : ''}
    ${list.length ? `<div class="bw-hist">${list
      .slice(-6)
      .map(
        (e) =>
          `<span>${prettyDate(e.date)} <b>${E.fmt(e.kg)}</b><button class="xmini" data-act="bw-del" data-date="${esc(e.date)}" aria-label="Remove weigh-in">×</button></span>`
      )
      .join('')}</div>` : ''}
  </div>`;
}

/* ----------------------------------------------------------------- progress */

function spark(series) {
  const vals = series.map((s) => s.value);
  if (!vals.length) return '';
  const w = 96;
  const h = 30;
  const pad = 3;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const pts = vals
    .map((v, i) => {
      const x = vals.length === 1 ? w / 2 : pad + (i * (w - pad * 2)) / (vals.length - 1);
      const y = max === min ? h / 2 : h - pad - ((v - min) / (max - min)) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none"><polyline points="${pts}" />${
    vals.length === 1 ? `<circle cx="${w / 2}" cy="${h / 2}" r="2.5" />` : ''
  }</svg>`;
}

function openSwapSheet(slotId) {
  const slot = E.EX[slotId];
  if (!slot || !state.draft) return;
  const cur = (state.draft.swaps && state.draft.swaps[slotId]) || '';
  const rowH = (id, name, note) => `<button class="srow" data-act="swap-pick" data-slot="${slotId}" data-alt="${id}">
      <span class="sname">${esc(name)}${id === cur ? ' ✓' : ''}</span><span class="smac">${esc(note)}</span></button>`;
  openSheet(`<h3>Swap ${esc(slot.name)}</h3>
    <p>This session only. Each movement keeps its own load and history, so swapping back loses nothing.</p>
    <div class="sheet-list">
      ${rowH('', slot.name, 'original')}
      ${E.altsFor(slotId)
        .map((a) => rowH(a.id, a.name, a.invert ? 'assist' : `${a.inc} kg steps`))
        .join('')}
    </div>
    <div class="btn-row"><button class="btn ghost" data-act="close-sheet">Close</button></div>`);
}

function weekVolumeHtml() {
  const done = {};
  for (const h of state.history || []) {
    if (h.cycle !== state.cycle || h.week !== state.week) continue;
    for (const en of h.entries || []) {
      const ex = E.EX[en.id];
      if (!ex) continue;
      done[ex.muscle] = (done[ex.muscle] || 0) + (en.sets ? en.sets.length : 0);
    }
  }
  // Plan respects the deload week, so the bars do not look half empty on week 6.
  const planMap = {};
  for (const s of E.SESSIONS) {
    for (const ex of s.exercises) planMap[ex.muscle] = (planMap[ex.muscle] || 0) + E.setsIn(ex, state.week);
  }
  const plan = E.weeklySets().map((p) => ({ muscle: p.muscle, sets: planMap[p.muscle] || p.sets }));
  const rows = plan
    .map((p) => {
      const d = done[p.muscle] || 0;
      const pct = Math.min(100, Math.round((d / p.sets) * 100));
      return `<div class="vrow">
        <span class="vname">${p.muscle}</span>
        <span class="vbar"><i style="width:${pct}%"></i></span>
        <span class="vnum">${d}/${p.sets}</span>
      </div>`;
    })
    .join('');
  const totalDone = Object.values(done).reduce((a, b) => a + b, 0);
  const totalPlan = plan.reduce((a, b) => a + b.sets, 0);
  return `<div class="card">
    <div class="section-label">This week${E.isDeload(state.week) ? ' · deload' : ''} <b>${totalDone}/${totalPlan} sets logged</b></div>
    <div class="vlist">${rows}</div>
  </div>`;
}

function progressHtml() {
  const hist = state.history || [];
  const last28 = hist.filter((h) => Date.now() - new Date(h.date) < 28 * 86400000).length;
  const groups = E.trainedGroups(hist);
  const waist = (state.waist || []).slice().sort((a, b) => new Date(a.date) - new Date(b.date));
  const wLast = waist[waist.length - 1] || null;

  const trendRows = groups
    .map((g) => {
      const ser = E.seriesFor(hist, g.group);
      if (!ser.length) return '';
      const a = ser[0];
      const b = ser[ser.length - 1];
      const delta = b.value - a.value;
      const val = g.loaded ? E.fmt(Math.round(b.value)) : `${b.value}`;
      return `<div class="trow">
        <div class="trow-l">
          <span class="tname">${esc(g.group)}</span>
          <span class="tmeta">${ser.length} session${ser.length === 1 ? '' : 's'} · ${g.loaded ? `${E.fmt(b.w)} kg × ${b.reps}` : `${b.reps} reps`}</span>
        </div>
        <div class="trow-r">
          ${spark(ser)}
          <span class="tval">${val}${
            ser.length >= 2
              ? `<small class="${delta < 0 ? 'down' : 'up'}">${delta > 0 ? '+' : ''}${E.fmt(Math.round(delta * 10) / 10)}</small>`
              : ''
          }</span>
        </div>
      </div>`;
    })
    .join('');

  return `<div class="wrap">
    <div class="top">
      <div class="top-inner">
        <div>
          <div class="eyebrow">Progress</div>
          <h1 class="phase-title">Is it working?</h1>
          <div class="phase-sub">${hist.length} session${hist.length === 1 ? '' : 's'} logged · ${last28} in the last 28 days</div>
        </div>
      </div>
    </div>

    ${bwCardHtml()}
    ${weekVolumeHtml()}

    <div class="card">
      <div class="section-label">Waist <b>${wLast ? `${E.fmt(wLast.cm)} cm` : 'no entries'}</b></div>
      <div class="bw-input">
        <input type="number" inputmode="decimal" step="0.5" id="waistIn" placeholder="at the navel, cm" />
        <button class="btn ghost sm" data-act="waist-log">Log</button>
      </div>
      ${waist.length ? `<div class="bw-hist">${waist
        .slice(-4)
        .map((e) => `<span>${prettyDate(e.date)} <b>${E.fmt(e.cm)}</b></span>`)
        .join('')}</div>` : `<p class="steps-note">Monthly, same spot, first thing. The number that shows the cut is working even when the scale stalls.</p>`}
    </div>

    <div class="card">
      <div class="section-label">Strength trend <b>best set e1RM</b></div>
      ${trendRows || '<div class="empty">Log a session and this fills in.</div>'}
    </div>

    <div class="panel">
      <p class="method-note">Review every 4 weeks: hit <b>Export</b> on the Program tab and send the file over. I read the e1RM slopes, set completion, bodyweight rate and steps, then issue the next program version.</p>
      <div class="btn-row">
        <button class="btn ghost" data-act="export">Export for review</button>
      </div>
    </div>
  </div>
  ${navHtml()}`;
}

/* --------------------------------------------------------------------- fuel */

let fuelUI = null; // open add-food / check-in sheet state
let fuelDay = null; // the day the Fuel tab is showing, null = today

function bwNow() {
  const list = bwSorted();
  return list.length ? list[list.length - 1].kg : 84;
}

function fuelToday() {
  return N.dateKey(new Date());
}

/** The day being viewed/logged on the Fuel tab (yesterday and back is reachable). */
function fuelDate() {
  return fuelDay || fuelToday();
}

/** Calorie floor: 1.1x Mifflin BMR when age and height are set, else the flat fallback. */
function calFloor() {
  const age = +state.cfg.age;
  const height = +state.cfg.height;
  if (age >= 14 && height >= 120) return N.bmrFloor(bwNow(), height, age, 'male');
  return N.CAL_FLOOR;
}

function mealName(id) {
  const m = N.MEALS.find((x) => x.id === id);
  return m ? m.name : '';
}

function autoSlot() {
  const h = new Date().getHours();
  if (h < 10) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h < 21) return 'dinner';
  return 'snacks';
}

function fuelTarget() {
  if (!state.fuel.target) {
    state.fuel.target = N.startingTarget(bwNow(), state.cfg.goalRate || N.DEFAULT_GOAL_RATE, state.cfg.protein || N.DEFAULT_PROTEIN, calFloor());
  }
  return state.fuel.target;
}

function fuelBarLine(label, val, target, unit) {
  const pct = target ? clamp((val / target) * 100, 0, 100) : 0;
  const over = target && val > target;
  return `<div class="fbar">
    <span class="fbar-l">${label}</span>
    <span class="fbar-t">${E.fmt(Math.round(val))}${unit ? ' ' + unit : ''} <i>/ ${E.fmt(target)}</i></span>
    <span class="fbar-b"><i class="${over ? 'over' : ''}" style="width:${pct}%"></i></span>
  </div>`;
}

function mealBlockHtml(id) {
  const today = fuelDate();
  const items = N.entriesOn(state.fuel.entries, today, id);
  const tot = N.dayTotals(items, today);
  return `<div class="meal">
    <div class="meal-head">
      <span class="meal-name">${mealName(id)}</span>
      <span class="meal-meta">${items.length ? `${tot.kcal} kcal · ${E.fmt(tot.p)} g P` : ''}</span>
      <span class="meal-btns">
        ${items.length ? `<button class="mini" data-act="fuel-save" data-slot="${id}">Save</button>` : ''}
        <button class="mini add" data-act="fuel-add" data-slot="${id}">+ Add</button>
      </span>
    </div>
    ${items
      .map(
        (e) => `<div class="frow">
          <span class="fname">${esc(e.name)}${e.qty ? ` <i>${esc(e.qty)}</i>` : ''}</span>
          <span class="fmac">${e.kcal} kcal · ${E.fmt(e.p)} P</span>
          <button class="xdel" data-act="fuel-del" data-id="${e.id}" aria-label="Remove">×</button>
        </div>`
      )
      .join('')}
  </div>`;
}

function checkinCardHtml() {
  const today = fuelToday();
  const f = state.fuel;
  const last = f.checkins[f.checkins.length - 1] || null;
  const calc = N.expenditureCalc(state, today, last ? last.exp : null);
  const tr = N.trendNow(state.bw);
  const due = !last || N.daysBetween(last.date, today) >= 7;

  if (calc.ready && due) {
    const nextKcal = N.targetKcal(calc.exp, state.cfg.goalRate || N.DEFAULT_GOAL_RATE, calFloor());
    return `<div class="card">
      <div class="section-label">Check-in <b>ready</b></div>
      <div class="coach-lines">
        <div class="coach-line"><span>Expenditure</span><b>${calc.exp.toLocaleString()} kcal/day</b></div>
        <div class="coach-line"><span>Average intake</span><b>${calc.avgIntake.toLocaleString()} kcal/day</b></div>
        <div class="coach-line"><span>Weight trend</span><b>${calc.trendKgWk > 0 ? '+' : ''}${E.fmt(calc.trendKgWk)} kg/wk${tr ? ` · at ${E.fmt(tr.trend)} kg` : ''}</b></div>
        <div class="coach-line"><span>New target</span><b>${nextKcal.toLocaleString()} kcal${nextKcal !== f.target.kcal ? ` (was ${f.target.kcal.toLocaleString()})` : ' · no change'}</b></div>
      </div>
      ${calc.partialDays ? `<p class="steps-note">${calc.partialDays} day${calc.partialDays === 1 ? '' : 's'} under 800 kcal ${calc.partialDays === 1 ? 'is' : 'are'} excluded from the estimate. Log the whole day or leave it out.</p>` : ''}
      <div class="card-foot"><button class="btn ghost" data-act="checkin-run">Run check-in</button></div>
    </div>`;
  }
  if (calc.ready && last) {
    const inDays = 7 - N.daysBetween(last.date, today);
    return `<div class="card">
      <div class="section-label">Check-in <b>next in ${inDays} day${inDays === 1 ? '' : 's'}</b></div>
      <div class="coach-lines">
        <div class="coach-line"><span>Expenditure at last check-in</span><b>${last.exp.toLocaleString()} kcal/day</b></div>
        <div class="coach-line"><span>Target</span><b>${f.target.kcal.toLocaleString()} kcal</b></div>
        <div class="coach-line"><span>Weight trend then</span><b>${last.trendKgWk > 0 ? '+' : ''}${E.fmt(last.trendKgWk)} kg/wk</b></div>
      </div>
    </div>`;
  }
  return `<div class="card">
    <div class="section-label">Check-in <b>building the estimate</b></div>
    <div class="coach-lines">
      <div class="coach-line"><span>Days logged, last ${N.WINDOW_DAYS}</span><b>${calc.loggedDays} of ${N.WINDOW_DAYS}</b></div>
      <div class="coach-line"><span>Days logged, last 7</span><b>${calc.last7} of 7</b></div>
      <div class="coach-line"><span>Weigh-in span</span><b>${calc.weighSpan} days</b></div>
    </div>
    <p class="steps-note">Expenditure comes from your food log and your weight trend. Still short of: ${esc(calc.reasons.join(', ') || 'a few more days')}. Until then the target is the starting estimate at ${state.cfg.goalRate || N.DEFAULT_GOAL_RATE} kg a week.</p>
  </div>`;
}

function fuelHtml() {
  const tgt = fuelTarget();
  const today = fuelDate();
  const t = N.dayTotals(state.fuel.entries, today);
  const left = tgt.kcal - t.kcal;
  const hit = N.proteinHits(state.fuel.entries, tgt.p, fuelToday(), 7);
  const dateLabel = new Date(N.keyToDate(today).getTime() + 43200000).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return `<div class="wrap">
    <div class="top">
      <div class="top-inner">
        <div>
          <div class="eyebrow">Fuel · ${dateLabel}${fuelDay ? ' <button class="mini" data-act="fuel-next">›</button>' : ''} <button class="mini" data-act="fuel-prev">‹</button></div>
          <h1 class="phase-title">${left >= 0 ? `${Math.round(left).toLocaleString()} kcal left` : `${Math.abs(Math.round(left)).toLocaleString()} kcal over`}</h1>
          <div class="phase-sub">protein ${E.fmt(Math.round(t.p))} / ${tgt.p} g · ${t.kcal.toLocaleString()} eaten of ${tgt.kcal.toLocaleString()}</div>
        </div>
        <div class="block-tag">${tgt.kcal}</div>
      </div>
    </div>

    <div class="card">
      <div class="section-label">Today <b>${hit.hit}/${hit.logged} protein days this week</b></div>
      <div class="fbars">
        ${fuelBarLine('Calories', t.kcal, tgt.kcal, '')}
        ${fuelBarLine('Protein', t.p, tgt.p, 'g')}
        ${fuelBarLine('Carbs', t.c, tgt.c, 'g')}
        ${fuelBarLine('Fat', t.f, tgt.f, 'g')}
      </div>
    </div>

    <div class="card">${N.MEALS.map((m) => mealBlockHtml(m.id)).join('')}</div>

    ${checkinCardHtml()}
    ${bwCardHtml()}
    ${stepsCardHtml()}
  </div>
  ${navHtml()}`;
}

/* ------------------------------------------------------- food logging sheets */

function paintFuelResults() {
  const box = $('fuelResults');
  if (!box || !fuelUI) return;
  const q = fuelUI.q || '';
  const rows = N.searchFoods(q, 40);
  fuelUI.results = rows;
  const ql = q.trim().toLowerCase();
  const regs = (state.fuel.regulars || []).filter((r) => !ql || r.n.toLowerCase().includes(ql));
  box.innerHTML = `
    ${regs.length ? `<div class="sheet-h">Regulars</div>${regs
      .map(
        (r) => `<div class="srow-wrap"><button class="srow" data-act="fuel-regular" data-id="${r.id}"><span class="sname">${esc(r.n)}</span><span class="smac">${r.k} kcal · ${E.fmt(r.p)} P</span></button><button class="xmini" data-act="reg-del" data-id="${r.id}" aria-label="Remove regular">×</button></div>`
      )
      .join('')}` : ''}
    <div class="sheet-h">${q ? 'Results' : 'Common foods'}</div>
    ${rows
      .map(
        (f, i) => `<button class="srow" data-act="fuel-pick" data-i="${i}"><span class="sname">${esc(f.n)}</span><span class="smac">${f.k} kcal · ${E.fmt(f.p)} P /100g</span></button>`
      )
      .join('')}
    ${rows.length ? '' : '<div class="empty">No match. Use Quick add.</div>'}
  `;
}

function paintQtyPreview() {
  const box = $('fuelPreview');
  const input = $('fuelG');
  if (!box || !fuelUI || !fuelUI.item) return;
  const g = parseFloat(input ? input.value : fuelUI.g) || 0;
  const p = N.portion(fuelUI.item, g);
  box.innerHTML = `${E.fmt(g)} g · <b>${p.kcal} kcal</b> · ${E.fmt(p.p)} P · ${E.fmt(p.c)} C · ${E.fmt(p.f)} F`;
}

function renderFuelSheet() {
  if (!fuelUI) return closeSheet();
  const root = $('sheetRoot');
  root.style.display = 'block';

  if (fuelUI.step === 'search') {
    root.innerHTML = `<div class="scrim" data-act="scrim"><div class="sheet tall">
      <h3>Add to ${mealName(fuelUI.slot)}</h3>
      <input id="fuelQ" class="search" data-act="fuel-q" type="search" autocomplete="off" placeholder="Search 7,700 foods: steak, egg, chicken" value="${esc(fuelUI.q || '')}" />
      <div id="fuelResults"></div>
      <div class="btn-row">
        <button class="btn ghost" data-act="fuel-quick">Quick add</button>
        <button class="btn ghost" data-act="close-sheet">Close</button>
      </div>
    </div></div>`;
    paintFuelResults();
    const el = $('fuelQ');
    if (el) el.focus();
    return;
  }

  if (fuelUI.step === 'qty') {
    const it = fuelUI.item;
    const serve = it.serve
      ? `<button class="chip" data-act="fuel-serve" data-g="${it.serve[1]}">${esc(it.serve[0])} · ${it.serve[1]} g</button>`
      : '';
    root.innerHTML = `<div class="scrim" data-act="scrim"><div class="sheet">
      <h3>${esc(it.n)}</h3>
      <p class="macro-line">per 100 g: ${it.k} kcal · ${E.fmt(it.p)} P · ${E.fmt(it.c)} C · ${E.fmt(it.f)} F</p>
      <div class="qty-row">
        <input id="fuelG" data-act="fuel-g" type="number" inputmode="decimal" step="5" min="0" value="${fuelUI.g}" />
        <span class="qty-u">g</span>
      </div>
      <div class="qty-quick">${serve}<button class="chip" data-act="fuel-serve" data-g="100">100 g</button></div>
      <div id="fuelPreview" class="qty-preview"></div>
      <div class="btn-row">
        <button class="btn ghost" data-act="fuel-back">Back</button>
        <button class="btn accent" data-act="fuel-add-confirm">Add</button>
      </div>
    </div></div>`;
    paintQtyPreview();
    return;
  }

  if (fuelUI.step === 'quick') {
    root.innerHTML = `<div class="scrim" data-act="scrim"><div class="sheet">
      <h3>Quick add to ${mealName(fuelUI.slot)}</h3>
      <p>For a meal you can estimate. Calories are the only required field.</p>
      <div class="field"><label>Name</label><input id="qName" placeholder="e.g. Pub steak sandwich" /></div>
      <div class="qf-row">
        <div class="field"><label>Calories</label><input id="qKcal" type="number" inputmode="numeric" placeholder="kcal" /></div>
        <div class="field"><label>Protein g</label><input id="qP" type="number" inputmode="decimal" placeholder="g" /></div>
      </div>
      <div class="qf-row">
        <div class="field"><label>Carbs g</label><input id="qC" type="number" inputmode="decimal" placeholder="optional" /></div>
        <div class="field"><label>Fat g</label><input id="qF" type="number" inputmode="decimal" placeholder="optional" /></div>
      </div>
      <div class="btn-row">
        <button class="btn ghost" data-act="fuel-back">Back</button>
        <button class="btn accent" data-act="fuel-quick-add">Add</button>
      </div>
    </div></div>`;
    return;
  }

  if (fuelUI.step === 'save') {
    root.innerHTML = `<div class="scrim" data-act="scrim"><div class="sheet">
      <h3>Save as a regular</h3>
      <p>One tap in the log next time you eat the same thing.</p>
      <div class="field"><label>Name</label><input id="regName" placeholder="e.g. Pub steak and chips" value="${esc(fuelUI.defaultName || '')}" /></div>
      <div class="btn-row">
        <button class="btn ghost" data-act="close-sheet">Cancel</button>
        <button class="btn accent" data-act="fuel-save-confirm">Save</button>
      </div>
    </div></div>`;
    const el = $('regName');
    if (el) el.focus();
    return;
  }

  if (fuelUI.step === 'checkin') {
    const { calc, newT } = fuelUI;
    root.innerHTML = `<div class="scrim" data-act="scrim"><div class="sheet">
      <h3>Weekly check-in</h3>
      <div class="coach-lines">
        <div class="coach-line"><span>Expenditure</span><b>${calc.exp.toLocaleString()} kcal/day</b></div>
        <div class="coach-line"><span>Average intake</span><b>${calc.avgIntake.toLocaleString()} kcal/day</b></div>
        <div class="coach-line"><span>Weight trend</span><b>${calc.trendKgWk > 0 ? '+' : ''}${E.fmt(calc.trendKgWk)} kg/wk</b></div>
        <div class="coach-line"><span>New target</span><b>${newT.kcal.toLocaleString()} kcal · ${newT.p} P · ${newT.c} C · ${newT.f} F</b></div>
      </div>
      <p>${newT.kcal === state.fuel.target.kcal ? 'The target stays where it is.' : `Target moves from ${state.fuel.target.kcal.toLocaleString()} to ${newT.kcal.toLocaleString()} kcal.`}</p>
      <div class="btn-row">
        <button class="btn ghost" data-act="close-sheet">Not yet</button>
        <button class="btn accent" data-act="confirm-checkin">Apply</button>
      </div>
    </div></div>`;
    return;
  }
}

function entryId() {
  return 'e' + Date.now() + Math.floor(Math.random() * 1000);
}

function addEntry(fields) {
  state.fuel.entries.push({
    id: entryId(),
    date: fuelDate(),
    slot: fields.slot,
    name: fields.name,
    qty: fields.qty || '',
    kcal: Math.round(fields.kcal || 0),
    p: Math.round((fields.p || 0) * 10) / 10,
    c: Math.round((fields.c || 0) * 10) / 10,
    f: Math.round((fields.f || 0) * 10) / 10,
  });
  save();
}

function checkinPrompt() {
  const today = fuelToday();
  const last = state.fuel.checkins[state.fuel.checkins.length - 1] || null;
  const calc = N.expenditureCalc(state, today, last ? last.exp : null);
  if (!calc.ready) return toast('Not enough data yet');
  const nextKcal = N.targetKcal(calc.exp, state.cfg.goalRate || N.DEFAULT_GOAL_RATE, calFloor());
  const newT = N.macrosFor(nextKcal, state.cfg.protein || N.DEFAULT_PROTEIN);
  fuelUI = { step: 'checkin', calc, newT };
  renderFuelSheet();
}

function confirmCheckin() {
  if (!fuelUI || fuelUI.step !== 'checkin') return;
  const { calc, newT } = fuelUI;
  state.fuel.checkins.push({
    date: fuelToday(),
    exp: calc.exp,
    avgIntake: calc.avgIntake,
    trendKgWk: calc.trendKgWk,
    target: newT.kcal,
  });
  state.fuel.target = newT;
  fuelUI = null;
  save();
  closeSheet();
  render(true);
  toast(`Target set to ${newT.kcal} kcal`);
}

/* ------------------------------------------------------------------ program */

function programHtml() {
  const weekly = E.weeklySets();
  const totalWeekly = weekly.reduce((a, b) => a + b.sets, 0);
  return `<div class="wrap">
    <div class="top">
      <div class="top-inner">
        <div>
          <div class="eyebrow">Program</div>
          <h1 class="phase-title">${E.PROGRAM.name}</h1>
          <div class="phase-sub">Upper / Lower twice a week · ${E.PROGRAM_VERSION}</div>
        </div>
        <div class="block-tag">${E.PROGRAM_VERSION}</div>
      </div>
    </div>

    <div class="panel">
      <p class="method-note">
        Four sessions: Lower A, Upper A, Lower B, Upper B. Every exercise is a named slot with a weight and a rep range;
        nothing is left as "pick a movement".
        <b>Progression:</b> hit the top of the range on every set and the load goes up by the smallest step next time.
        If that step is more than 10% of the load, the rep target climbs one instead (up to three) before the jump.
        Inside the range the load holds; two sessions below the bottom and that exercise drops 10%.
        RIR (reps in reserve on your last set) is logged per lift: aimed at 2, used in the review, not a trigger for changes.
        <b>Deload</b> on week ${E.DELOAD_WEEK} of every cycle: half the sets, same weights.
        Swap any lift for an alternate (one session) if a station is taken.
        No deadlifts: posterior chain runs on hip thrust, leg curls, reverse hyper and single-leg leg press.
      </p>
    </div>

    ${E.SESSIONS.map(
      (s) => `<div class="h2">${s.name} · ${s.day}</div>
        <div class="card">
          <div class="card-head"><div><h2 class="lift-name">${s.name}</h2><div class="tm-note">${s.sub}</div></div></div>
          <div class="exlist">${s.exercises
            .map(
              (ex) =>
                `<div class="exrow"><div class="exrow-l"><span class="exrow-name">${esc(ex.name)}</span>${
                  ex.pair ? `<span class="ss">SS${ex.pair}</span>` : ''
                }</div><div class="exrow-r"><span class="exrow-sets">${ex.sets} × ${ex.lo}-${ex.hi}${ex.perSide ? ' each' : ''}</span></div></div>`
            )
            .join('')}</div>
        </div>`
    ).join('')}

    <div class="h2">Weekly hard sets</div>
    <div class="panel">
      ${weekly
        .map(
          (m) => `<div class="row"><span class="k">${m.muscle}</span><span class="v">${m.sets}</span></div>`
        )
        .join('')}
      <div class="row"><span class="k">Total</span><span class="v">${totalWeekly}</span></div>
    </div>

    <div class="h2">Settings</div>
    <div class="panel">
      <div class="row">
        <span class="k">Goal weight<small>Drives the bodyweight bar</small></span>
        <input type="number" inputmode="decimal" step="0.1" data-act="cfg-goal" value="${state.cfg.goal}" placeholder="kg" />
      </div>
      <div class="row">
        <span class="k">Age<small>Used for the calorie floor (BMR)</small></span>
        <input type="number" inputmode="numeric" step="1" data-act="cfg-age" value="${state.cfg.age || ''}" placeholder="years" />
      </div>
      <div class="row">
        <span class="k">Height<small>Used for the calorie floor (BMR)</small></span>
        <input type="number" inputmode="numeric" step="1" data-act="cfg-height" value="${state.cfg.height || ''}" placeholder="cm" />
      </div>
      <div class="row">
        <span class="k">Cut rate<small>Target loss per week, set at check-in</small></span>
        <select data-act="cfg-rate">
          ${[0.25, 0.5, 0.75].map((v) => `<option value="${v}" ${(+state.cfg.goalRate || 0.5) === v ? 'selected' : ''}>${v} kg/wk</option>`).join('')}
        </select>
      </div>
      <div class="row">
        <span class="k">Protein target<small>Grams per day</small></span>
        <input type="number" inputmode="numeric" step="5" data-act="cfg-protein" value="${state.cfg.protein || N.DEFAULT_PROTEIN}" placeholder="g" />
      </div>
      <div class="row"><span class="k">Step floor<small>Daily target on the Steps card</small></span><span class="v">${E.STEP_FLOOR.toLocaleString()}</span></div>
    </div>

    <div class="h2">Version ${E.PROGRAM_VERSION}</div>
    <div class="panel">
      ${E.PROGRAM.changelog
        .map((c) => `<div class="row"><span class="k">${c.v}<small>${esc(c.note)}</small></span></div>`)
        .join('')}
    </div>

    <div class="h2">Data</div>
    <div class="panel">
      <div class="row"><span class="k">Export<small>JSON backup for the 4-week review</small></span>
        <button class="btn ghost sm" data-act="export">Save</button></div>
      <div class="row"><span class="k">Import<small>Restore a backup</small></span>
        <button class="btn ghost sm" data-act="import">Load</button></div>
      <div class="row"><span class="k">Reset<small>Wipes everything on this device</small></span>
        <button class="btn danger sm" data-act="reset">Wipe</button></div>
    </div>
    <input type="file" id="importFile" accept="application/json" style="display:none" />

    <p class="foot">HYPERTROPHY · APP v4 · PROGRAM ${E.PROGRAM_VERSION}</p>
  </div>
  ${navHtml()}`;
}

/* ------------------------------------------------------------------- render */

function render(keepScroll) {
  const y = keepScroll ? window.scrollY : 0;
  if (!state) state = blank();
  if (state.draft && state.draft.key !== draftKey()) state.draft = null;

  if (screen === 'session' && !state.draft) screen = 'today';

  if (screen === 'today') view().innerHTML = todayHtml();
  else if (screen === 'fuel') view().innerHTML = fuelHtml();
  else if (screen === 'session') view().innerHTML = sessionHtml();
  else if (screen === 'done') view().innerHTML = doneHtml();
  else if (screen === 'progress') view().innerHTML = progressHtml();
  else view().innerHTML = programHtml();

  window.scrollTo(0, y);
}

/* ------------------------------------------------------------------ export */

function exportData() {
  const blob = new Blob([JSON.stringify({ app: 'hypertrophy', exported: new Date().toISOString(), state }, null, 2)], {
    type: 'application/json',
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `hypertrophy-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Export downloaded');
}

function importData() {
  $('importFile').click();
}

function handleImport(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const s = parsed && parsed.state ? parsed.state : parsed;
      if (!s || s.v !== 1) return toast('Not a hypertrophy backup');
      state = Object.assign(blank(), s);
      state.draft = null;
      save();
      screen = 'today';
      render();
      toast('Backup restored');
    } catch (e) {
      toast('Could not read that file');
    }
  };
  reader.readAsText(file);
}

/* ------------------------------------------------------------------- timer */

function startTimer(secs) {
  if (!secs) return;
  timer.end = Date.now() + secs * 1000;
  timer.total = secs;
  timer.on = true;
  const bar = $('timer');
  bar.classList.add('on');
  bar.classList.remove('done');
  const label = $('tLabel');
  if (label) label.textContent = 'Rest';
  tickTimer();
  clearInterval(timer.iv);
  timer.iv = setInterval(tickTimer, 250);
}

function tickTimer() {
  const bar = $('timer');
  if (!timer.on) {
    bar.classList.remove('on');
    clearInterval(timer.iv);
    return;
  }
  const left = Math.max(0, Math.ceil((timer.end - Date.now()) / 1000));
  const m = Math.floor(left / 60);
  const s = String(left % 60).padStart(2, '0');
  const t = $('tTime');
  if (t) t.textContent = `${m}:${s}`;
  const pct = 100 - Math.min(100, (left / timer.total) * 100);
  const fill = $('tFill');
  if (fill) fill.style.width = pct + '%';

  if (left <= 0) {
    timer.on = false;
    bar.classList.add('done');
    const label = $('tLabel');
    if (label) label.textContent = 'Rest done';
    beep();
    if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
    clearInterval(timer.iv);
    setTimeout(() => bar.classList.remove('on'), 4000);
  }
}

function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    o.frequency.value = 760;
    g.gain.value = 0.06;
    o.start();
    setTimeout(() => {
      o.stop();
      ctx.close();
    }, 320);
  } catch (e) {}
}

function tickElapsed() {
  const el = $('elapsed');
  if (el && state && state.draft) el.textContent = elapsedText(state.draft.started);
}

/* ----------------------------------------------------------------- events */

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;

  if (act === 'nav') {
    screen = t.dataset.screen;
    closeSheet();
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (act === 'start') return startSession();
  if (act === 'resume') {
    screen = 'session';
    render();
    return;
  }
  if (act === 'discard') {
    openSheet(`<h3>Discard this session?</h3>
      <p>Everything ticked in the started session is cleared. Your loads and history stay as they were.</p>
      <div class="btn-row">
        <button class="btn ghost" data-act="close-sheet">Keep it</button>
        <button class="btn accent" data-act="confirm-discard">Discard</button>
      </div>`);
    return;
  }
  if (act === 'confirm-discard') {
    state.draft = null;
    save();
    closeSheet();
    screen = 'today';
    render();
    return;
  }
  if (act === 'close-session') {
    screen = 'today';
    render();
    return;
  }
  if (act === 'tick') return tickSet(t.dataset.ex, +t.dataset.i);
  if (act === 'finish-session') return finishPrompt();
  if (act === 'stop-timer') {
    timer.on = false;
    clearInterval(timer.iv);
    $('timer').classList.remove('on');
    return;
  }
  if (act === 'confirm-finish') return confirmFinish();
  if (act === 'close-sheet') return closeSheet();
  if (act === 'scrim') {
    if (e.target === t) closeSheet();
    return;
  }
  if (act === 'step') {
    const marks = stepMarks();
    const i = +t.dataset.idx;
    marks[i] = !marks[i];
    save();
    render(true);
    return;
  }
  if (act === 'walk') {
    const wm = walkMarks();
    const i = +t.dataset.idx;
    wm[i] = !wm[i];
    save();
    render(true);
    return;
  }
  if (act === 'bw-log') {
    const el = $('bwIn');
    const kg = parseFloat(el && el.value);
    if (!kg || kg < 30 || kg > 250) return toast('Enter a weight in kg');
    const today = N.dateKey(new Date());
    const last = state.bw[state.bw.length - 1];
    if (last && last.date.slice(0, 10) === today) last.kg = Math.round(kg * 10) / 10;
    else state.bw.push({ date: new Date().toISOString(), kg: Math.round(kg * 10) / 10 });
    save();
    render(true);
    toast('Weigh-in logged');
    return;
  }
  if (act === 'waist-log') {
    const el = $('waistIn');
    const cm = parseFloat(el && el.value);
    if (!cm || cm < 40 || cm > 200) return toast('Enter a waist in cm');
    state.waist.push({ date: new Date().toISOString(), cm: Math.round(cm * 10) / 10 });
    save();
    render(true);
    toast('Waist logged');
    return;
  }
  if (act === 'fuel-prev') {
    fuelDay = N.addDays(fuelDate(), -1);
    render();
    return;
  }
  if (act === 'fuel-next') {
    const nx = N.addDays(fuelDate(), 1);
    fuelDay = nx >= fuelToday() ? null : nx;
    render();
    return;
  }
  if (act === 'bw-del') {
    const keep = t.dataset.date;
    state.bw = (state.bw || []).filter((e) => e.date !== keep);
    save();
    render(true);
    return;
  }
  if (act === 'reg-del') {
    state.fuel.regulars = (state.fuel.regulars || []).filter((r) => r.id !== t.dataset.id);
    save();
    paintFuelResults();
    return;
  }
  if (act === 'fuel-add') {
    const slot = t.dataset.slot === 'auto' ? autoSlot() : t.dataset.slot;
    fuelUI = { step: 'search', slot, q: '' };
    renderFuelSheet();
    return;
  }
  if (act === 'fuel-pick') {
    const item = fuelUI && fuelUI.results ? fuelUI.results[+t.dataset.i] : null;
    if (!item) return;
    fuelUI = { step: 'qty', slot: fuelUI.slot, item, g: item.serve ? item.serve[1] : 100, q: fuelUI.q };
    renderFuelSheet();
    return;
  }
  if (act === 'fuel-serve') {
    fuelUI.g = +t.dataset.g;
    const inp = $('fuelG');
    if (inp) inp.value = fuelUI.g;
    paintQtyPreview();
    return;
  }
  if (act === 'fuel-back') {
    fuelUI = { step: 'search', slot: fuelUI.slot, q: fuelUI.q || '' };
    renderFuelSheet();
    return;
  }
  if (act === 'fuel-add-confirm') {
    const it = fuelUI.item;
    const g = parseFloat(($('fuelG') || {}).value) || 0;
    if (!(g > 0)) return toast('Enter grams');
    const pr = N.portion(it, g);
    addEntry({ slot: fuelUI.slot, name: it.n, qty: `${E.fmt(g)} g`, kcal: pr.kcal, p: pr.p, c: pr.c, f: pr.f });
    fuelUI = null;
    closeSheet();
    render(true);
    return;
  }
  if (act === 'fuel-quick') {
    fuelUI = { step: 'quick', slot: fuelUI.slot };
    renderFuelSheet();
    return;
  }
  if (act === 'fuel-quick-add') {
    const name = (($('qName') || {}).value || '').trim() || 'Quick add';
    const kcal = parseFloat(($('qKcal') || {}).value);
    if (!(kcal > 0)) return toast('Calories required');
    const pr = parseFloat(($('qP') || {}).value) || 0;
    const cc = parseFloat(($('qC') || {}).value) || 0;
    const ff = parseFloat(($('qF') || {}).value) || 0;
    addEntry({ slot: fuelUI.slot, name, qty: '', kcal, p: pr, c: cc, f: ff });
    fuelUI = null;
    closeSheet();
    render(true);
    return;
  }
  if (act === 'fuel-del') {
    state.fuel.entries = state.fuel.entries.filter((x) => x.id !== t.dataset.id);
    save();
    render(true);
    return;
  }
  if (act === 'fuel-regular') {
    const r = (state.fuel.regulars || []).find((x) => x.id === t.dataset.id);
    if (!r) return;
    addEntry({ slot: fuelUI.slot, name: r.n, qty: '', kcal: r.k, p: r.p, c: r.c, f: r.f });
    fuelUI = null;
    closeSheet();
    render(true);
    toast(`Added ${r.n}`);
    return;
  }
  if (act === 'fuel-save') {
    fuelUI = { step: 'save', slot: t.dataset.slot, defaultName: '' };
    renderFuelSheet();
    return;
  }
  if (act === 'fuel-save-confirm') {
    const name = (($('regName') || {}).value || '').trim();
    if (!name) return toast('Name it first');
    const totals = N.dayTotals(N.entriesOn(state.fuel.entries, fuelDate(), fuelUI.slot), fuelDate());
    state.fuel.regulars = state.fuel.regulars || [];
    state.fuel.regulars.push({ id: 'r' + Date.now(), n: name, k: totals.kcal, p: totals.p, c: totals.c, f: totals.f });
    fuelUI = null;
    save();
    closeSheet();
    render(true);
    toast('Regular saved');
    return;
  }
  if (act === 'checkin-run') return checkinPrompt();
  if (act === 'confirm-checkin') return confirmCheckin();
  if (act === 'swap-open') {
    openSwapSheet(t.dataset.ex);
    return;
  }
  if (act === 'swap-pick') {
    if (!state.draft) return;
    const slotId = t.dataset.slot;
    const altId = t.dataset.alt || '';
    state.draft.swaps = state.draft.swaps || {};
    if (altId) {
      state.draft.swaps[slotId] = altId;
      ensureEntry(E.EX[altId]);
    } else {
      delete state.draft.swaps[slotId];
    }
    save();
    closeSheet();
    render(true);
    return;
  }
  if (act === 'set-rir') {
    if (!state.draft) return;
    const exId = t.dataset.ex;
    ensureEntry(E.EX[exId]).rir = +t.dataset.rir;
    save();
    render(true);
    return;
  }
  if (act === 'export') return exportData();
  if (act === 'import') return importData();
  if (act === 'reset') {
    openSheet(`<h3>Wipe everything?</h3>
      <p>Loads, history, weigh-ins and steps go for good on this device. Export first if you want a copy.</p>
      <div class="btn-row">
        <button class="btn ghost" data-act="close-sheet">Cancel</button>
        <button class="btn danger" data-act="confirm-reset">Wipe</button>
      </div>`);
    return;
  }
  if (act === 'confirm-reset') {
    localStorage.removeItem(KEY);
    state = blank();
    save();
    closeSheet();
    screen = 'today';
    render();
    toast('Wiped');
    return;
  }
});

document.addEventListener('input', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;
  if (act === 'fuel-q') {
    if (fuelUI) {
      fuelUI.q = t.value;
      paintFuelResults();
    }
    return;
  }
  if (act === 'fuel-g') {
    if (fuelUI) {
      fuelUI.g = parseFloat(t.value) || 0;
      paintQtyPreview();
    }
    return;
  }
  if (!state.draft) return;
  if (act !== 'sw' && act !== 'sr') return;
  const exId = t.dataset.ex;
  const i = +t.dataset.i;
  const cell = state.draft.entries[exId].sets[i];
  const v = t.value === '' ? null : +t.value;
  if (act === 'sw') {
    cell.w = v;
    // One weight for the whole exercise: fill any empty set on the same movement.
    if (v != null && v > 0) {
      const slots = state.draft.entries[exId].sets;
      slots.forEach((s, j) => {
        if (j !== i && s.w == null) s.w = v;
      });
      view()
        .querySelectorAll(`input.sw[data-ex="${exId}"]`)
        .forEach((inp) => {
          if (inp !== t && inp.value === '') inp.value = v;
        });
    }
  } else {
    cell.reps = v;
  }
  save();
});

document.addEventListener('change', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;
  if (act === 'cfg-goal') {
    const v = parseFloat(t.value);
    if (v > 0) {
      state.cfg.goal = v;
      save();
      render(true);
    }
    return;
  }
  if (act === 'cfg-rate') {
    const oldRate = state.cfg.goalRate || N.DEFAULT_GOAL_RATE;
    const newRate = parseFloat(t.value) || N.DEFAULT_GOAL_RATE;
    state.cfg.goalRate = newRate;
    // Re-price the current target now instead of waiting for the next check-in.
    const last = state.fuel.checkins[state.fuel.checkins.length - 1] || null;
    const exp = last ? last.exp : state.fuel.target.kcal + (oldRate * N.ENERGY_PER_KG) / 7;
    const kcal = N.targetKcal(exp, newRate, calFloor());
    state.fuel.target = N.macrosFor(kcal, state.cfg.protein || N.DEFAULT_PROTEIN);
    save();
    render(true);
    return;
  }
  if (act === 'cfg-protein') {
    const v = parseFloat(t.value);
    if (v > 0) {
      state.cfg.protein = v;
      const tgt = fuelTarget();
      state.fuel.target = N.macrosFor(tgt.kcal, v);
      save();
      render(true);
    }
    return;
  }
  if (act === 'cfg-age' || act === 'cfg-height') {
    const v = parseFloat(t.value);
    state.cfg[act === 'cfg-age' ? 'age' : 'height'] = v > 0 ? v : null;
    const tgt = fuelTarget();
    state.fuel.target = N.macrosFor(N.targetKcal(tgt.kcal + ((state.cfg.goalRate || N.DEFAULT_GOAL_RATE) * N.ENERGY_PER_KG) / 7, state.cfg.goalRate || N.DEFAULT_GOAL_RATE, calFloor()), state.cfg.protein || N.DEFAULT_PROTEIN);
    save();
    render(true);
    return;
  }
});

document.addEventListener('change', (e) => {
  if (e.target && e.target.id === 'importFile') {
    const f = e.target.files && e.target.files[0];
    if (f) handleImport(f);
  }
});

/* -------------------------------------------------------------------- init */

function init() {
  state = load() || blank();
  if (!state.bw) state.bw = [];
  if (!state.waist) state.waist = [];
  if (!state.history) state.history = [];
  if (!state.steps) state.steps = {};
  if (!state.walks) state.walks = {};
  if (!state.loads) state.loads = {};
  if (!state.cfg) state.cfg = { goal: E.DEFAULT_GOAL };
  if (state.cfg.goalRate == null) state.cfg.goalRate = N.DEFAULT_GOAL_RATE;
  if (state.cfg.protein == null) state.cfg.protein = N.DEFAULT_PROTEIN;
  if (!state.fuel) state.fuel = { target: null, entries: [], regulars: [], checkins: [] };
  if (!Array.isArray(state.fuel.entries)) state.fuel.entries = [];
  if (!Array.isArray(state.fuel.regulars)) state.fuel.regulars = [];
  if (!Array.isArray(state.fuel.checkins)) state.fuel.checkins = [];
  if (!state.fuel.target) {
    state.fuel.target = N.startingTarget(bwNow(), state.cfg.goalRate, state.cfg.protein, calFloor());
  }
  save();
  render();
  setInterval(tickElapsed, 1000);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
