// Hypertrophy coach engine: program data and pure progression math.
// No DOM, no storage. Tests live in tests/selftest.mjs.

export const PROGRAM_VERSION = 'v1';

export const CYCLE_WEEKS = 6; // weeks 1-5 build, week 6 deload
export const DELOAD_WEEK = 6;

export const STEP_FLOOR = 7500;
export const STEP_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WALKS = ['Tue', 'Fri', 'Sat'];
export const DEFAULT_GOAL = 75;

export const MUSCLE_ORDER = [
  'Quads',
  'Glutes',
  'Hamstrings',
  'Chest',
  'Back',
  'Delts',
  'Biceps',
  'Triceps',
  'Abs',
];

export const PROGRAM = {
  version: PROGRAM_VERSION,
  name: 'Hypertrophy',
  changelog: [
    {
      v: 'v1',
      note: 'First build. Upper/Lower x2 on the same four days, double progression, deload every 6th week, no deadlifts.',
    },
  ],
  sessions: [
    {
      id: 'lowerA',
      name: 'Lower A',
      sub: 'Squat + glutes',
      day: 'Sun',
      exercises: [
        { id: 'la_squat', name: 'Back squat', group: 'Squat', muscle: 'Quads', sets: 4, lo: 6, hi: 8, inc: 2.5, rest: 180, pair: 0 },
        { id: 'la_ht', name: 'Barbell hip thrust', group: 'Hip thrust', muscle: 'Glutes', sets: 3, lo: 8, hi: 12, inc: 5, rest: 90, pair: 1 },
        { id: 'la_slc', name: 'Seated leg curl', group: 'Leg curl', muscle: 'Hamstrings', sets: 3, lo: 10, hi: 12, inc: 2.5, rest: 75, pair: 1 },
        { id: 'la_lp', name: 'Leg press', group: 'Leg press', muscle: 'Quads', sets: 3, lo: 10, hi: 12, inc: 5, rest: 90, pair: 2 },
        { id: 'la_cc', name: 'Cable crunch', group: 'Cable crunch', muscle: 'Abs', sets: 3, lo: 12, hi: 15, inc: 2.5, rest: 60, pair: 2 },
      ],
    },
    {
      id: 'upperA',
      name: 'Upper A',
      sub: 'Chest + delts',
      day: 'Mon',
      exercises: [
        { id: 'ua_idp', name: 'Incline DB press', group: 'Incline press', muscle: 'Chest', sets: 4, lo: 6, hi: 8, inc: 2, rest: 150, pair: 0 },
        { id: 'ua_csr', name: 'Chest-supported row', group: 'Row', muscle: 'Back', sets: 3, lo: 8, hi: 12, inc: 5, rest: 90, pair: 1 },
        { id: 'ua_lr', name: 'DB lateral raise', group: 'Lateral raise', muscle: 'Delts', sets: 4, lo: 12, hi: 15, inc: 1, rest: 60, pair: 1 },
        { id: 'ua_pd', name: 'Lat pulldown', group: 'Pulldown', muscle: 'Back', sets: 3, lo: 8, hi: 12, inc: 5, rest: 90, pair: 2 },
        { id: 'ua_dm', name: 'Dip machine', group: 'Dip', muscle: 'Chest', sets: 3, lo: 10, hi: 12, inc: 5, rest: 90, pair: 2 },
        { id: 'ua_cc', name: 'Cable curl', group: 'Biceps', muscle: 'Biceps', sets: 4, lo: 10, hi: 12, inc: 2.5, rest: 60, pair: 3 },
        { id: 'ua_pdn', name: 'Triceps pushdown', group: 'Triceps', muscle: 'Triceps', sets: 3, lo: 10, hi: 12, inc: 2.5, rest: 60, pair: 3 },
      ],
    },
    {
      id: 'lowerB',
      name: 'Lower B',
      sub: 'Hip thrust + quads',
      day: 'Wed',
      exercises: [
        { id: 'lb_hs', name: 'Hack squat', group: 'Hack squat', muscle: 'Quads', sets: 4, lo: 6, hi: 8, inc: 5, rest: 180, pair: 0, note: 'No hack squat? Leg press instead.' },
        { id: 'lb_ht', name: 'Barbell hip thrust', group: 'Hip thrust', muscle: 'Glutes', sets: 4, lo: 6, hi: 8, inc: 5, rest: 90, pair: 1 },
        { id: 'lb_llc', name: 'Lying leg curl', group: 'Leg curl', muscle: 'Hamstrings', sets: 3, lo: 10, hi: 12, inc: 2.5, rest: 75, pair: 1 },
        { id: 'lb_slp', name: 'Single-leg leg press', group: 'Single leg', muscle: 'Quads', sets: 3, lo: 10, hi: 12, inc: 2.5, rest: 75, pair: 2, perSide: true },
        { id: 'lb_rh', name: 'Reverse hyper', group: 'Reverse hyper', muscle: 'Glutes', sets: 3, lo: 12, hi: 15, inc: 5, rest: 75, pair: 2 },
        { id: 'lb_hkr', name: 'Hanging knee raise', group: 'Hanging knee raise', muscle: 'Abs', sets: 3, lo: 12, hi: 15, inc: 0, rest: 60, pair: 0, bw: true },
      ],
    },
    {
      id: 'upperB',
      name: 'Upper B',
      sub: 'Back + shoulders',
      day: 'Thu',
      exercises: [
        { id: 'ub_csr', name: 'Chest-supported row', group: 'Row', muscle: 'Back', sets: 4, lo: 6, hi: 8, inc: 5, rest: 150, pair: 0 },
        { id: 'ub_smp', name: 'Machine shoulder press', group: 'Shoulder press', muscle: 'Delts', sets: 3, lo: 8, hi: 12, inc: 5, rest: 90, pair: 1 },
        { id: 'ub_apu', name: 'Assisted pull-up', group: 'Pull-up', muscle: 'Back', sets: 3, lo: 8, hi: 12, inc: 5, rest: 90, pair: 1, invert: true, note: 'Weight is the assist. Top of the range means 5 kg less assist next time.' },
        { id: 'ub_idp', name: 'Incline DB press', group: 'Incline press', muscle: 'Chest', sets: 3, lo: 8, hi: 12, inc: 2, rest: 90, pair: 2 },
        { id: 'ub_lr', name: 'DB lateral raise', group: 'Lateral raise', muscle: 'Delts', sets: 4, lo: 12, hi: 15, inc: 1, rest: 60, pair: 2 },
        { id: 'ub_hc', name: 'Hammer curl', group: 'Hammer curl', muscle: 'Biceps', sets: 4, lo: 10, hi: 12, inc: 2, rest: 60, pair: 3 },
        { id: 'ub_ohe', name: 'Overhead triceps extension', group: 'Triceps', muscle: 'Triceps', sets: 3, lo: 10, hi: 12, inc: 2.5, rest: 60, pair: 3 },
      ],
    },
  ],
};

export const SESSIONS = PROGRAM.sessions;

/** Flat index of every exercise slot: id -> exercise (+ sessionId). */
export const EX = {};
for (const s of SESSIONS) {
  for (const e of s.exercises) EX[e.id] = { ...e, sessionId: s.id };
}

/* ------------------------------------------------------------------ helpers */

export function roundTo(x, step) {
  if (!step) return x;
  return Math.round(Math.round(x / step) * step * 1000) / 1000;
}

export function fmt(n) {
  if (n == null || isNaN(n)) return '';
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export function isDeload(week) {
  return week === DELOAD_WEEK;
}

/** Sets for this week. Deload week runs half the sets, at least one. */
export function setsIn(ex, week) {
  if (!isDeload(week)) return ex.sets;
  return Math.max(1, Math.round(ex.sets / 2));
}

export function weekKey(cycle, week) {
  return `c${cycle}w${week}`;
}

export function sessionIdAt(index) {
  return SESSIONS[index % SESSIONS.length].id;
}

/* -------------------------------------------------------------- progression */

/**
 * What to do in the next session for this exercise.
 * load = { w, misses, climb, last: { reps, w } } or null/undefined before calibration.
 */
export function prescribe(load, ex, week) {
  const deload = isDeload(week);
  const sets = setsIn(ex, week);
  const climb = (load && load.climb) || 0;
  const lo = ex.lo + climb;
  const hi = ex.hi + climb;
  if (ex.bw) return { sets, lo, hi, w: null, bw: true, calibrate: false, deload };
  if (!load || load.w == null) return { sets, lo, hi, w: null, calibrate: true, deload };
  return { sets, lo, hi, w: load.w, calibrate: false, deload };
}

/**
 * Apply one logged exercise to its load state.
 * entry = { w, reps: [..] } where w is the working weight (assist for an inverted movement).
 * Returns { load, outcome } and outcome is one of:
 *   'up'     hit the top of the range on every set -> load goes up (or the rep target does on a bodyweight move)
 *   'hold'   inside the range -> same load, work toward the top
 *   'reset'  two consecutive sessions below the bottom -> load drops 10%
 *   'deload' deload week, no change
 */
export function advance(ex, load, entry, week) {
  const cur = load ? { ...load } : { misses: 0, climb: 0 };
  const last = { reps: (entry.reps || []).slice(), w: entry.w != null ? entry.w : (cur.w != null ? cur.w : null) };
  if (load == null && entry.w != null && !ex.bw) cur.w = entry.w;

  if (isDeload(week)) return { load: { ...cur, last }, outcome: 'deload' };

  const climb = cur.climb || 0;
  const lo = ex.lo + climb;
  const hi = ex.hi + climb;
  const reps = entry.reps || [];
  const w = ex.bw ? null : entry.w != null ? entry.w : cur.w != null ? cur.w : null;

  let misses = cur.misses || 0;
  let nextW = w;
  let nextClimb = climb;
  let outcome = 'hold';

  const hitTop = reps.length > 0 && reps.every((r) => r >= hi);
  const short = reps.some((r) => r < lo);

  if (hitTop) {
    misses = 0;
    if (ex.inc > 0) {
      if (nextW != null) {
        nextW = roundTo(ex.invert ? Math.max(0, nextW - ex.inc) : nextW + ex.inc, ex.inc);
        outcome = 'up';
      }
    } else {
      nextClimb = climb + 1;
      outcome = 'up';
    }
  } else if (short) {
    misses += 1;
    if (misses >= 2 && ex.inc > 0 && nextW != null) {
      nextW = ex.invert ? roundTo(nextW + ex.inc * 2, ex.inc) : roundTo(nextW * 0.9, ex.inc);
      misses = 0;
      outcome = 'reset';
    }
  } else {
    misses = 0;
  }

  return { load: { w: nextW, misses, climb: nextClimb, last }, outcome };
}

/* ------------------------------------------------------------- session flow */

/**
 * Record a finished session and move the pointer on.
 * results = [{ id, sets: [{ w, reps }], rir }] for every exercise that was logged.
 * Mutates state; returns the per-exercise outcomes for the summary screen.
 */
export function completeSession(state, results, nowISO) {
  const session = SESSIONS[state.sessionIndex % SESSIONS.length];
  const week = state.week;
  const byId = {};
  for (const r of results || []) byId[r.id] = r;

  const outcomes = [];
  for (const ex of session.exercises) {
    const r = byId[ex.id];
    if (!r || !r.sets || !r.sets.length) continue;
    const prev = state.loads[ex.id] || null;
    const reps = r.sets.map((s) => +s.reps || 0);
    const w = ex.bw ? null : +r.sets[0].w || (prev && prev.w != null ? prev.w : null);
    let load;
    let outcome;
    if (r.complete === false) {
      // Partial session: log the work, hold the load, do not count a miss.
      load = prev || (ex.bw ? { w: null, misses: 0, climb: 0 } : { w, misses: 0, climb: 0 });
      outcome = 'partial';
    } else {
      ({ load, outcome } = advance(ex, prev, { w, reps }, week));
    }
    state.loads[ex.id] = load;
    outcomes.push({
      id: ex.id,
      name: ex.name,
      outcome,
      from: prev && prev.w != null ? prev.w : null,
      to: load.w != null ? load.w : null,
      top: nextTop(load, ex),
      rir: r.rir != null ? +r.rir : null,
      sets: r.sets.length,
    });
  }

  state.history = state.history || [];
  state.history.push({
    date: nowISO,
    cycle: state.cycle,
    week,
    session: session.id,
    sessionName: session.name,
    entries: (results || []).map((r) => ({ id: r.id, sets: r.sets, rir: r.rir != null ? +r.rir : null })),
    outcomes: outcomes.map((o) => ({ id: o.id, outcome: o.outcome, from: o.from, to: o.to })),
  });

  state.sessionIndex += 1;
  if (state.sessionIndex >= SESSIONS.length) {
    state.sessionIndex = 0;
    state.week += 1;
    if (state.week > CYCLE_WEEKS) {
      state.week = 1;
      state.cycle += 1;
    }
  }
  return outcomes;
}

export function nextTop(load, ex) {
  if (!ex || ex.bw) return null;
  if (!load || load.w == null) return null;
  return load.w;
}

/* -------------------------------------------------------------- e1RM + math */

export function e1rm(w, reps) {
  return Math.round(w * (1 + reps / 30) * 10) / 10;
}

export function bestSet(sets) {
  let best = null;
  for (const s of sets || []) {
    const w = +s.w || 0;
    const r = +s.reps || 0;
    if (r <= 0) continue;
    const value = w > 0 ? e1rm(w, r) : r;
    if (!best || value > best.value) best = { value, w, reps: r, loaded: w > 0 };
  }
  return best;
}

/** Every best-set value for one exercise group, oldest first. */
export function seriesFor(history, group) {
  const out = [];
  for (const h of history || []) {
    for (const en of h.entries || []) {
      const ex = EX[en.id];
      if (!ex || ex.group !== group) continue;
      const best = bestSet(en.sets);
      if (!best) continue;
      out.push({ date: h.date, value: best.value, w: best.w, reps: best.reps });
    }
  }
  return out;
}

/** Groups that have at least one logged set, most recently trained first. */
export function trainedGroups(history) {
  const seen = new Map();
  for (const h of history || []) {
    for (const en of h.entries || []) {
      const ex = EX[en.id];
      if (!ex) continue;
      const best = bestSet(en.sets);
      if (!best) continue;
      const prev = seen.get(ex.group);
      if (!prev || new Date(h.date) >= new Date(prev.date)) {
        seen.set(ex.group, { group: ex.group, date: h.date, value: best.value, loaded: best.loaded });
      }
    }
  }
  return [...seen.values()].sort((a, b) => new Date(b.date) - new Date(a.date));
}

/** Rate of change per week across a series, or null when there is too little span. */
export function ratePerWeek(series) {
  if (!series || series.length < 2) return null;
  const a = series[0];
  const b = series[series.length - 1];
  const days = (new Date(b.date) - new Date(a.date)) / 86400000;
  if (days < 3) return null;
  return (b.value - a.value) / (days / 7);
}

/** Planned hard sets per muscle in a normal (non deload) week. */
export function weeklySets() {
  const m = {};
  for (const s of SESSIONS) {
    for (const ex of s.exercises) {
      m[ex.muscle] = (m[ex.muscle] || 0) + ex.sets;
    }
  }
  return MUSCLE_ORDER.filter((k) => m[k]).map((k) => ({ muscle: k, sets: m[k] }));
}

/** Short human label for an outcome line. */
export function outcomeLine(o) {
  if (o.outcome === 'up') {
    if (o.to == null) return 'rep target up';
    if (o.from != null && o.to < o.from) return `assist ${fmt(o.from)} → ${fmt(o.to)} kg`;
    if (o.from != null) return `${fmt(o.from)} → ${fmt(o.to)} kg next time`;
    return `starts at ${fmt(o.to)} kg`;
  }
  if (o.outcome === 'reset') return `${fmt(o.from)} → ${fmt(o.to)} kg (two misses, 10% reset)`;
  if (o.outcome === 'deload') return `${fmt(o.to)} kg, held for the deload`;
  if (o.outcome === 'partial') return `${fmt(o.to)} kg held, session incomplete`;
  return `${fmt(o.to)} kg held`;
}
