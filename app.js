import * as E from './engine.js?v=1';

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
    cfg: { goal: E.DEFAULT_GOAL },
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
}

function navHtml() {
  const items = [
    ['today', 'Today'],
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
    ${bwCardHtml()}
  </div>
  ${navHtml()}`;
}

function seenCount() {
  return (state.history || []).filter((h) => h.session === E.SESSIONS[state.sessionIndex].id).length;
}

/* ------------------------------------------------------------------ session */

function buildDraft() {
  const session = E.SESSIONS[state.sessionIndex];
  const entries = {};
  for (const ex of session.exercises) {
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
    entries[ex.id] = { sets };
  }
  return { key: draftKey(), started: Date.now(), entries, rir: null };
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
  for (const ex of s.exercises) {
    const d = state.draft.entries[ex.id];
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

function exBlockHtml(ex) {
  const d = state.draft.entries[ex.id];
  const p = E.prescribe(state.loads[ex.id] || null, ex, state.week);
  const load = state.loads[ex.id] || null;
  const ss = ex.pair ? `<span class="ss">SS${ex.pair}</span>` : '';
  const lastLine =
    p.calibrate && !ex.bw
      ? `<div class="ex-note">Calibrate: a load where ${p.lo} reps leaves 2 in reserve.${
          siblingWeight(ex) != null ? ` ${E.fmt(siblingWeight(ex))} kg on the other day.` : ''
        }</div>`
      : load && load.last && load.last.reps && load.last.reps.length
        ? `<div class="ex-note">Last: ${ex.bw ? '' : `${E.fmt(load.last.w)} kg × `}${load.last.reps.join(', ')}</div>`
        : '';
  return `<div class="exblock" data-ex="${ex.id}">
    <div class="exblock-head">
      <div class="exblock-l"><span class="exblock-name">${esc(ex.name)}</span>${ss}</div>
      <div class="exblock-presc">${p.sets} × ${p.lo}-${p.hi}${ex.perSide ? ' each' : ''}${ex.bw ? '' : ` · ${p.calibrate ? 'calibrate' : `${E.fmt(p.w)} kg`}`}</div>
    </div>
    ${ex.note ? `<div class="ex-note dim">${esc(ex.note)}</div>` : ''}
    ${lastLine}
    <div class="setrows">${d.sets.map((s, i) => setRowHtml(ex, i, s)).join('')}</div>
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
    ${s.exercises.map(exBlockHtml).join('')}
    <div class="panel rir-panel">
      <div class="row">
        <span class="k">Reps in reserve on your hardest last set<small>Optional, 0-4. Feeds the 4-week review.</small></span>
        <select data-act="rir">
          <option value="" ${rir == null ? 'selected' : ''}>—</option>
          ${[0, 1, 2, 3, 4]
            .map((n) => `<option value="${n}" ${rir === n ? 'selected' : ''}>${n}</option>`)
            .join('')}
        </select>
      </div>
    </div>
    <button class="btn accent" data-act="finish-session" style="margin-top:14px">Finish ${s.name}</button>
    <p class="foot">Rest timer starts when you tick a set. Tick a set again to undo.</p>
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
  for (const ex of session.exercises) {
    const d = state.draft.entries[ex.id];
    const doneSets = d.sets.filter((x) => x.done && x.reps > 0);
    if (!doneSets.length) continue;
    results.push({
      id: ex.id,
      sets: doneSets.map((x) => ({ w: ex.bw ? null : x.w, reps: x.reps })),
      rir: state.draft.rir,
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
        <div class="oname">${esc(o.name)}</div>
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
      .map((e) => `<span>${prettyDate(e.date)} <b>${E.fmt(e.kg)}</b></span>`)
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
        <b>Double progression:</b> hit the top of the range on every set and the load goes up by the smallest step next time.
        Inside the range, the load holds. Two sessions below the bottom of the range and that exercise drops 10%.
        <b>Deload</b> on week ${E.DELOAD_WEEK} of every cycle: half the sets, same weights, RIR 3. Aim for RIR 2 on working sets.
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

    <p class="foot">HYPERTROPHY · ${E.PROGRAM_VERSION}</p>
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
    const today = new Date().toISOString().slice(0, 10);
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
  if (!t || !state.draft) return;
  const act = t.dataset.act;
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
  if (act === 'rir' && state.draft) {
    state.draft.rir = t.value === '' ? null : +t.value;
    save();
    return;
  }
  if (act === 'cfg-goal') {
    const v = parseFloat(t.value);
    if (v > 0) {
      state.cfg.goal = v;
      save();
      render(true);
    }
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
  save();
  render();
  setInterval(tickElapsed, 1000);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
