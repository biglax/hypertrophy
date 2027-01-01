// Engine regression tests. Run: node tests/selftest.mjs
import * as E from '../engine.js';

let pass = 0;
let fail = 0;
const fails = [];
function ok(name, cond) {
  if (cond) pass += 1;
  else {
    fail += 1;
    fails.push(name);
  }
}
function eq(name, a, b) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (!same) fails.push(`${name}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
  if (same) pass += 1;
  else fail += 1;
}

/* ---------------------------------------------------------------- program */
eq('four sessions', E.SESSIONS.map((s) => s.id), ['lowerA', 'upperA', 'lowerB', 'upperB']);
eq('days', E.SESSIONS.map((s) => s.day), ['Sun', 'Mon', 'Wed', 'Thu']);
const ids = [];
for (const s of E.SESSIONS) for (const x of s.exercises) ids.push(x.id);
eq('unique ids', new Set(ids).size, ids.length);
ok('25 exercise slots', ids.length === 25);
ok('no deadlift in names', E.SESSIONS.every((s) => s.exercises.every((x) => !/deadlift/i.test(x.name))));
ok('every exercise has a muscle', Object.values(E.EX).every((x) => E.MUSCLE_ORDER.includes(x.muscle)));
ok('every exercise has a pair key', Object.values(E.EX).every((x) => Number.isInteger(x.pair)));

/* ------------------------------------------------------------------ deload */
eq('normal sets 4', E.setsIn(E.EX.la_squat, 1), 4);
eq('deload sets 4 -> 2', E.setsIn(E.EX.la_squat, 6), 2);
eq('deload sets 3 -> 2', E.setsIn(E.EX.la_csr || E.EX.la_lp, 6), 2);
ok('isDeload true on week 6', E.isDeload(6));
ok('isDeload false on week 5', !E.isDeload(5));

/* --------------------------------------------------------------- prescribe */
const sq = E.EX.la_squat;
eq('calibrate when no load', E.prescribe(null, sq, 1).calibrate, true);
eq('calibrate weight null', E.prescribe(null, sq, 1).w, null);
const p = E.prescribe({ w: 80, misses: 0, climb: 0 }, sq, 1);
eq('prescribe weight', p.w, 80);
eq('prescribe range', [p.lo, p.hi], [6, 8]);
eq('prescribe sets', p.sets, 4);
eq('bw is never calibrating', E.prescribe(null, E.EX.lb_hkr, 1).calibrate, false);

/* ----------------------------------------------------------------- advance */
// hit the top of the range on every set -> weight up by the increment
let r = E.advance(sq, { w: 80, misses: 0, climb: 0 }, { w: 80, reps: [8, 8, 8, 8] }, 1);
eq('hit top outcome', r.outcome, 'up');
eq('hit top weight', r.load.w, 82.5);
eq('hit top clears misses', r.load.misses, 0);
eq('last reps stored', r.load.last.reps, [8, 8, 8, 8]);

// inside the range -> hold the weight, no miss
r = E.advance(sq, { w: 80, misses: 1, climb: 0 }, { w: 80, reps: [7, 7, 6, 6] }, 1);
eq('inside range holds', r.load.w, 80);
eq('inside range outcome', r.outcome, 'hold');
eq('inside range clears misses', r.load.misses, 0);

// one miss below bottom -> hold, miss count 1
r = E.advance(sq, { w: 80, misses: 0, climb: 0 }, { w: 80, reps: [6, 6, 5, 5] }, 1);
eq('first miss counts', r.load.misses, 1);
eq('first miss holds weight', r.load.w, 80);
eq('first miss outcome', r.outcome, 'hold');

// second consecutive miss -> 10% reset, misses cleared
r = E.advance(sq, { w: 80, misses: 1, climb: 0 }, { w: 80, reps: [5, 5, 5, 5] }, 1);
eq('second miss resets', r.outcome, 'reset');
eq('second miss drops 10 percent', r.load.w, 72.5); // 72 rounded to 2.5 grid
eq('reset clears misses', r.load.misses, 0);

// one set at the top but not all -> hold
r = E.advance(sq, { w: 80, misses: 0, climb: 0 }, { w: 80, reps: [8, 7, 7, 7] }, 1);
eq('partial top holds', r.outcome, 'hold');
eq('partial top weight', r.load.w, 80);

// first ever session that hits the top of the range calibrates and moves up
r = E.advance(sq, null, { w: 60, reps: [8, 8, 8, 8] }, 1);
eq('first session up', r.outcome, 'up');
eq('first session weight', r.load.w, 62.5);

// inverted load: assist goes down when the top of the range is hit
const apu = E.EX.ub_apu;
r = E.advance(apu, { w: 30, misses: 0, climb: 0 }, { w: 30, reps: [12, 12, 12] }, 1);
eq('assist hit top lowers assist', r.load.w, 25);
eq('assist outcome up', r.outcome, 'up');
r = E.advance(apu, { w: 5, misses: 0, climb: 0 }, { w: 5, reps: [12, 12, 12] }, 1);
eq('assist floors at zero', r.load.w, 0);
r = E.advance(apu, { w: 20, misses: 1, climb: 0 }, { w: 20, reps: [6, 6, 6] }, 1);
eq('assist two misses adds assistance', r.load.w, 30);
eq('assist miss resets', r.outcome, 'reset');

// bodyweight exercise: rep climb instead of load
const hkr = E.EX.lb_hkr;
r = E.advance(hkr, { w: null, misses: 0, climb: 0 }, { w: null, reps: [15, 15, 15] }, 1);
eq('bw climb up', r.outcome, 'up');
eq('bw climb stored', r.load.climb, 1);
const pp = E.prescribe(r.load, hkr, 1);
eq('bw range climbs', [pp.lo, pp.hi], [13, 16]);
r = E.advance(hkr, r.load, { w: null, reps: [12, 12, 12] }, 1);
eq('bw below new bottom misses', r.load.misses, 1);

// deload week never changes the load
r = E.advance(sq, { w: 80, misses: 0, climb: 0 }, { w: 80, reps: [8, 8] }, 6);
eq('deload holds weight', r.load.w, 80);
eq('deload outcome', r.outcome, 'deload');

/* ---------------------------------------------------------- completeSession */
function fresh() {
  return { cycle: 1, week: 1, sessionIndex: 0, loads: {}, history: [] };
}
let st = fresh();
let out = E.completeSession(st, [
  { id: 'la_squat', sets: [{ w: 80, reps: 8 }, { w: 80, reps: 8 }, { w: 80, reps: 8 }, { w: 80, reps: 8 }], rir: 2 },
  { id: 'la_ht', sets: [{ w: 100, reps: 12 }, { w: 100, reps: 12 }, { w: 100, reps: 12 }], rir: 2 },
], '2027-01-03T21:00:00.000Z');
eq('pointer advances', st.sessionIndex, 1);
eq('squat load stored', st.loads.la_squat.w, 82.5);
eq('hip thrust load stored', st.loads.la_ht.w, 105);
eq('history entry', st.history.length, 1);
eq('history entries', st.history[0].entries.length, 2);
eq('outcomes count', out.length, 2);
eq('untrained exercise untouched', st.loads.la_lp, undefined);

// walk a whole cycle, four sessions per week, six weeks
st = fresh();
for (let i = 0; i < 4 * 6; i++) {
  const s = E.SESSIONS[st.sessionIndex];
  const results = s.exercises.map((x) => ({
    id: x.id,
    sets: Array.from({ length: E.setsIn(x, st.week) }, () => ({ w: x.bw ? null : 50, reps: x.lo })),
  }));
  E.completeSession(st, results, new Date(Date.UTC(2027, 0, 3 + i)).toISOString());
}
eq('after 6 weeks pointer back to first session', st.sessionIndex, 0);
eq('cycle rolled to 2', st.cycle, 2);
eq('week back to 1', st.week, 1);
eq('24 sessions logged', st.history.length, 24);
eq('ranges held across a whole cycle', st.loads.la_squat.w, 50);

// deload week (week 6) must not move any weight even if every set hits the top
st = fresh();
st.week = 6;
const dres = [{ id: 'la_squat', sets: [{ w: 80, reps: 8 }, { w: 80, reps: 8 }] }];
E.completeSession(st, dres, '2027-02-10T21:00:00.000Z');
eq('deload keeps load', st.loads.la_squat.w, 80);
eq('deload loaded outcome', st.history[0].outcomes[0].outcome, 'deload');

/* --------------------------------------------------------------------- e1rm */
eq('e1rm 100x5', E.e1rm(100, 5), 116.7);
eq('e1rm 80x8', E.e1rm(80, 8), 101.3);
eq('best set picks max', E.bestSet([{ w: 80, reps: 6 }, { w: 80, reps: 9 }]).reps, 9);
eq('best set on bw uses reps', E.bestSet([{ w: null, reps: 15 }]).value, 15);

const hist = [
  { date: '2027-01-03T21:00:00.000Z', entries: [{ id: 'la_squat', sets: [{ w: 80, reps: 8 }] }] },
  { date: '2027-01-10T21:00:00.000Z', entries: [{ id: 'la_squat', sets: [{ w: 85, reps: 8 }] }] },
];
const ser = E.seriesFor(hist, 'Squat');
eq('series length', ser.length, 2);
ok('series rates up', E.ratePerWeek(ser) > 5);
eq('no rate on one point', E.ratePerWeek(ser.slice(0, 1)), null);

const ws = E.weeklySets();
const total = ws.reduce((a, b) => a + b.sets, 0);
ok('weekly sets total is 84', total === 84);
ok('muscle order', ws[0].muscle === 'Quads');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) {
  console.log(fails.join('\n'));
  process.exit(1);
}
