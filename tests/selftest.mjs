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
ok('26 exercise slots', ids.length === 26);
ok('no deadlift in names', E.SESSIONS.every((s) => s.exercises.every((x) => !/deadlift/i.test(x.name))));
ok('every exercise has a muscle', Object.values(E.EX).every((x) => E.MUSCLE_ORDER.includes(x.muscle)));
ok('every exercise has a pair key', Object.values(E.EX).every((x) => Number.isInteger(x.pair)));

/* ------------------------------------------------------------------ deload */
eq('normal sets 4', E.setsIn(E.EX.la_squat, 1), 4);
eq('deload sets 4 -> 2', E.setsIn(E.EX.la_squat, 6), 2);
eq('deload sets round down (3 -> 1)', E.setsIn(E.EX.la_lp, 6), 1);
eq('deload sets 4 -> 2', E.setsIn(E.EX.la_squat, 6), 2);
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
// once at bodyweight the assist cannot go lower, so the rep target climbs instead
r = E.advance(apu, { w: 0, misses: 0, climb: 0 }, { w: 0, reps: [12, 12, 12] }, 1);
eq('assist at zero climbs reps', r.load.climb, 1);
eq('assist at zero outcome up', r.outcome, 'up');
eq('assist at zero stays zero', r.load.w, 0);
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
ok('weekly sets total is 74', total === 74);
ok('muscle order', ws[0].muscle === 'Quads');

/* ------------------------------------------------------ v2: RIR + expand */
// top of the range with 4 in reserve -> still one normal step (no double jump)
r = E.advance(sq, { w: 80, misses: 0, climb: 0 }, { w: 80, reps: [8, 8, 8, 8], rir: 4 }, 1);
eq('rir 4 does not double the step', r.load.w, 82.5);
eq('rir 4 outcome is up', r.outcome, 'up');
// top of the range with 2 in reserve -> normal step
r = E.advance(sq, { w: 80, misses: 0, climb: 0 }, { w: 80, reps: [8, 8, 8, 8], rir: 2 }, 1);
eq('rir 2 normal step', r.load.w, 82.5);
// inside the range with 3 in reserve -> the range holds, no rep ratchet
r = E.advance(sq, { w: 80, misses: 0, climb: 0 }, { w: 80, reps: [7, 7, 7, 7], rir: 3 }, 1);
eq('inside range rir 3 holds', r.outcome, 'hold');
eq('inside range rir 3 keeps load', r.load.w, 80);
eq('inside range rir 3 does not climb', r.load.climb, 0);
// a 10%+ jump climbs the rep target instead of jumping the load (leg curl 2.5 on 20 kg)
const lr = E.EX.la_slc;
r = E.advance(lr, { w: 20, misses: 0, climb: 0 }, { w: 20, reps: [12, 12, 12], rir: 2 }, 1);
eq('oversized jump expands', r.outcome, 'expand');
eq('oversized jump holds load', r.load.w, 20);
eq('oversized jump climbs target', r.load.climb, 1);
// climbs three times, then the load moves and the climb resets
let lrl = { w: 20, misses: 0, climb: 0 };
for (let i = 0; i < 4; i++) {
  const hi = lr.hi + lrl.climb;
  lrl = E.advance(lr, lrl, { w: 20, reps: [hi, hi, hi], rir: 2 }, 1).load;
}
eq('climb capped at three reps', lrl.climb, 0);
eq('forced jump after cap', lrl.w, 22.5);
// a set below the bottom with 0 in reserve is one miss, not an instant reset
r = E.advance(sq, { w: 80, misses: 0, climb: 0 }, { w: 80, reps: [6, 6, 5, 5], rir: 0 }, 1);
eq('rir 0 short counts one miss', r.load.misses, 1);
eq('rir 0 short holds load', r.load.w, 80);
r = E.advance(sq, r.load, { w: 80, reps: [6, 6, 5, 5], rir: 0 }, 1);
eq('second short resets', r.outcome, 'reset');
// below the bottom with reps left in reserve does not reset straight away
r = E.advance(sq, { w: 80, misses: 0, climb: 0 }, { w: 80, reps: [6, 6, 5, 5], rir: 2 }, 1);
eq('short with reserve only counts one miss', r.load.misses, 1);
eq('short with reserve holds load', r.load.w, 80);

/* ------------------------------------------------------------ v2: warm-ups */
const wu = E.warmups(E.EX.la_squat, 100);
eq('three warm-up sets', wu.length, 3);
eq('warm-up first 50 percent', [wu[0].kg, wu[0].reps], [50, 6]);
eq('warm-up last 85 percent', [wu[2].kg, wu[2].reps], [85, 1]);
ok('warm-ups only on flagged lifts', E.warmups(E.EX.la_lp, 50).length === 0);
eq('plate maths 100 kg', E.platesFor(100).plates, [25, 15]);
eq('plate maths 20 kg bar', E.platesFor(20).plates, []);
ok('plate maths 61 kg not exact', E.platesFor(61).ok === false);
eq('plate maths 62.5', E.platesFor(62.5).plates, [20, 1.25]);

/* ------------------------------------------------------- v2: swap slate */
ok('alt is registered', !!E.EX['la_squat~1']);
eq('alt keeps the slot sets', E.EX['la_squat~1'].sets, E.EX.la_squat.sets);
eq('alt has its own id', E.EX['la_squat~1'].id, 'la_squat~1');
eq('alt link back', E.EX['la_squat~1'].altOf, 'la_squat');
eq('two alts for squat', E.altsFor('la_squat').length, 2);
ok('alt progression is independent', E.prescribe(null, E.EX['la_squat~1'], 1).calibrate === true);

/* --------------------------------------------------- v2: PR + outcome text */
st = fresh();
E.completeSession(st, [{ id: 'la_squat', sets: [{ w: 80, reps: 8 }, { w: 80, reps: 8 }], rir: 2 }], '2027-01-03T21:00:00.000Z');
out = E.completeSession(st, [{ id: 'la_squat', sets: [{ w: 85, reps: 6 }, { w: 85, reps: 6 }], rir: 2 }], '2027-01-10T21:00:00.000Z');
eq('first entry is not a PR', st.history[0].outcomes[0].pr, false);
ok('better e1RM is a PR', out[0].pr === true);
ok('outcome line mentions kg', /kg/.test(E.outcomeLine(out[0])));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) {
  console.log(fails.join('\n'));
  process.exit(1);
}
