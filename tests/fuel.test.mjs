// Fuel engine tests. Run: node tests/fuel.test.mjs
import * as N from '../nutrition.js';

let pass = 0;
let fail = 0;
const fails = [];
function ok(name, cond) {
  if (cond) pass++;
  else {
    fail++;
    fails.push(name);
  }
}
function eq(name, a, b) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (same) pass++;
  else {
    fail++;
    fails.push(`${name}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
  }
}

/* dates */
eq('dateKey', N.dateKey(new Date(2027, 0, 1)), '2027-01-01');
eq('addDays forward', N.addDays('2027-01-31', 1), '2027-02-01');
eq('addDays back', N.addDays('2027-03-01', -1), '2027-02-28');
eq('daysBetween', N.daysBetween('2027-01-01', '2027-01-15'), 14);

/* food search */
const st = N.searchFoods('steak');
ok('steak hits common first', st[0].common === true && /steak/i.test(st[0].n));
ok('steak has usda hits', st.some((f) => !f.common));
ok('chicken breast finds entries', N.searchFoods('chicken breast').length > 0);
ok('multi word narrows', N.searchFoods('chicken breast').length <= N.searchFoods('chicken').length);
ok('empty query lists common', N.searchFoods('').length > 10 && N.searchFoods('').every((f) => f.common));
ok('no match is empty', N.searchFoods('zzzzqqq').length === 0);
ok('limit respected', N.searchFoods('a', 5).length === 5);
ok('all foods have four numbers', N.searchFoods('beef', 50).every((f) => [f.k, f.p, f.c, f.f].every((v) => typeof v === 'number')));
// the whole table is numeric
ok('foods table numeric', N.searchFoods('e', 200).every((f) => isFinite(f.k) && isFinite(f.p)));

/* portions */
eq('ribeye 250 g', N.portion({ k: 208, p: 28.4, c: 0.5, f: 10.3 }, 250), { kcal: 520, p: 71, c: 1.3, f: 25.8 });
eq('portion 0 g', N.portion({ k: 200, p: 20, c: 0, f: 5 }, 0), { kcal: 0, p: 0, c: 0, f: 0 });

/* day totals */
const entries = [
  { date: '2027-01-01', slot: 'breakfast', name: 'Eggs', kcal: 200, p: 18, c: 2, f: 13 },
  { date: '2027-01-01', slot: 'dinner', name: 'Steak', kcal: 520, p: 71, c: 1.3, f: 25.8 },
  { date: '2027-01-02', slot: 'lunch', name: 'Chicken', kcal: 280, p: 53, c: 0, f: 6 },
];
eq('day totals', N.dayTotals(entries, '2027-01-01'), { kcal: 720, p: 89, c: 3.3, f: 38.8 });
eq('empty day', N.dayTotals(entries, '2027-01-09'), { kcal: 0, p: 0, c: 0, f: 0 });
eq('entries on slot', N.entriesOn(entries, '2027-01-01', 'dinner').length, 1);

/* weigh-ins */
const bw = [
  { date: '2027-01-01T06:00:00.000Z', kg: 84 },
  { date: '2027-01-01T20:00:00.000Z', kg: 83.8 }, // same local day, later wins
  { date: '2027-01-15T06:00:00.000Z', kg: 82 },
];
const wd = N.weighinDays(bw);
ok('one per day', wd.length <= 3);
ok('sorted asc', wd.every((d, i) => i === 0 || wd[i - 1].key <= d.key));

/* linear weight loss: 84 -> 82 in 14 days = -0.1428 kg/day */
const linear = [
  { date: '2027-01-01T06:00:00.000Z', kg: 84 },
  { date: '2027-01-15T06:00:00.000Z', kg: 82 },
];
const slope = N.weightSlope(linear, '2027-01-01', '2027-01-15');
ok('slope is negative', slope < 0);
ok('slope close to -0.1429', Math.abs(slope + 2 / 14) < 0.01);
eq('slope needs span', N.weightSlope([linear[0]], '2027-01-01', '2027-01-15'), null);

/* trend series */
const tr = N.trendSeries(linear);
ok('trend length is 15 days', tr.length === 15);
ok('trend falls', tr[tr.length - 1].trend < tr[0].trend);
ok('trend lags raw at end', tr[tr.length - 1].trend > 82 && tr[tr.length - 1].trend < 84);

/* expenditure: 21 days logged at 2200 kcal, losing 0.5 kg/wk (0.0714 kg/day) */
function makeEntries(nDays, kcalPerDay, endKey) {
  const out = [];
  for (let i = 0; i < nDays; i++) {
    out.push({ date: N.addDays(endKey, -i), slot: 'dinner', name: 'x', kcal: kcalPerDay, p: 100, c: 0, f: 0 });
  }
  return out;
}
const endKey = '2027-01-31';
const bw2 = [
  { date: '2027-01-05T06:00:00.000Z', kg: 84 },
  { date: '2027-01-31T06:00:00.000Z', kg: 84 - 0.5 * (26 / 7) }, // 0.5 kg/wk loss
];
const state = { fuel: { entries: makeEntries(21, 2200, endKey) }, bw: bw2 };
const ec = N.expenditureCalc(state, endKey, null);
ok('expenditure ready', ec.ready === true);
ok('expenditure near 2750', Math.abs(ec.exp - 2750) <= 60);
eq('avg intake', ec.avgIntake, 2200);
ok('trend rate about -0.5', Math.abs(ec.trendKgWk + 0.5) < 0.06);

/* not enough data */
const thin = N.expenditureCalc({ fuel: { entries: makeEntries(3, 2200, endKey) }, bw: bw2 }, endKey, null);
ok('thin log not ready', thin.ready === false);
ok('thin log gives reasons', Array.isArray(thin.reasons) && thin.reasons.length > 0);
const noWeight = N.expenditureCalc({ fuel: { entries: makeEntries(21, 2200, endKey) }, bw: [] }, endKey, null);
ok('no weigh-ins not ready', noWeight.ready === false);

/* smoothing against previous check-in */
const smooth = N.expenditureCalc(state, endKey, 3000);
ok('smoothing pulls toward previous', smooth.exp > ec.exp && smooth.exp < 3000);

/* targets */
eq('target from 2750', N.targetKcal(2750, 0.5), 2200);
eq('floor holds', N.targetKcal(2300, 0.5), 1750);
eq('explicit floor works', N.targetKcal(2300, 0.5, 2000), 2000);
eq('slower rate', N.targetKcal(2750, 0.25), 2500);
eq('macros default', N.macrosFor(2000, 160), { kcal: 2000, p: 160, f: 67, c: 189 });
eq('macros carbs floor at zero', N.macrosFor(900, 160, 84).c, 0);
eq('starting target', N.startingTarget(84).kcal, 1950);
ok('starting protein fixed', N.startingTarget(84).p === 160);
eq('bmr mifflin', N.bmr(84, 180, 40), 1770);
eq('bmr floor is 1.1x bmr rounded to 50', N.bmrFloor(84, 180, 40), 1950);
eq('bmr floor falls back without inputs', N.bmrFloor(84, null, null), N.CAL_FLOOR);

/* protein hits */
const hits = N.proteinHits(
  [
    { date: '2027-01-30', kcal: 2000, p: 170 },
    { date: '2027-01-30', kcal: 100, p: 10 },
    { date: '2027-01-29', kcal: 2000, p: 120 },
  ],
  160,
  '2027-01-31',
  7
);
eq('protein hit day', hits.hit, 1);
eq('protein logged days', hits.logged, 2);

/* partial days are excluded from the average and the counts */
const mixed = [];
for (let i = 1; i <= 21; i++) {
  const day = N.addDays('2027-01-31', -i);
  mixed.push({ date: day, kcal: i <= 3 ? 350 : 2200, p: 100 });
}
const pmix = N.expenditureCalc({ fuel: { entries: mixed }, bw: bw2 }, '2027-01-31', null);
eq('partial days excluded from avg', pmix.avgIntake, 2200);
eq('partial days counted', pmix.partialDays, 3);
eq('partial days not counted as logged', pmix.loggedDays, 17);

/* stale weigh-in: slope uses the measured span only, no flat tail */
const stale = [
  { date: '2027-01-01T06:00:00.000Z', kg: 84 },
  { date: '2027-01-15T06:00:00.000Z', kg: 83 },
];
const ec3 = N.expenditureCalc({ fuel: { entries: makeEntries(21, 2200, '2027-01-23') }, bw: stale }, '2027-01-23', null);
ok('stale slope not diluted', ec3.ready && Math.abs(ec3.trendKgWk + 0.5) < 0.06);
ok('too old weigh-in is rejected', N.expenditureCalc({ fuel: { entries: makeEntries(21, 2200, '2027-02-20') }, bw: stale }, '2027-02-20', null).ready === false);

/* thin logging fails the 10-day gate */
const thinLog = { fuel: { entries: makeEntries(8, 2200, '2027-01-31') }, bw: bw2 };
ok('8 logged days of 21 not enough', N.expenditureCalc(thinLog, '2027-01-31', null).ready === false);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) {
  console.log(fails.join('\n'));
  process.exit(1);
}
