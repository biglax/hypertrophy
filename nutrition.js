// Fuel engine: food search, day totals, weight trend, expenditure estimate, targets.
// Pure functions, no DOM. Tests in tests/fuel.test.mjs.
import { COMMON, FOODS } from './foods.js?v=3';

export const ENERGY_PER_KG = 7700; // blended fat/lean energy density of body weight change (kcal/kg)
export const DEFAULT_GOAL_RATE = 0.5; // kg per week, loss
export const CAL_FLOOR = 2000; // never prescribe below this
export const DEFAULT_PROTEIN = 160; // g per day
export const WINDOW_DAYS = 21;
export const MIN_LOGGED_7 = 4;
export const MIN_WINDOW_LOGGED = 7;
export const MIN_WEIGHIN_SPAN = 10;
export const TREND_HALF_LIFE = 7;

export const MEALS = [
  { id: 'breakfast', name: 'Breakfast' },
  { id: 'lunch', name: 'Lunch' },
  { id: 'dinner', name: 'Dinner' },
  { id: 'snacks', name: 'Snacks' },
];

/* -------------------------------------------------------------------- dates */

export function dateKey(d = new Date()) {
  const x = d instanceof Date ? d : new Date(d);
  const y = x.getFullYear();
  const m = String(x.getMonth() + 1).padStart(2, '0');
  const day = String(x.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function keyToDate(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key, n) {
  const d = keyToDate(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

export function daysBetween(a, b) {
  return Math.round((keyToDate(b).getTime() - keyToDate(a).getTime()) / 86400000);
}

/* -------------------------------------------------------------------- foods */

/** Case-insensitive multi-word search over the built-in list. Common foods first. */
export function searchFoods(query, limit = 30) {
  const q = String(query || '').trim().toLowerCase();
  const terms = q.split(/\s+/).filter(Boolean);
  if (!terms.length) {
    return COMMON.slice(0, limit).map((c) => ({ n: c.n, k: c.k, p: c.p, c: c.c, f: c.f, serve: c.s, common: true }));
  }
  const out = [];
  const seen = new Set();
  for (const c of COMMON) {
    const n = c.n.toLowerCase();
    if (terms.every((t) => n.includes(t))) {
      out.push({ n: c.n, k: c.k, p: c.p, c: c.c, f: c.f, serve: c.s, common: true });
      seen.add(n);
    }
  }
  const hits = [];
  for (const row of FOODS) {
    const n = row[0].toLowerCase();
    if (seen.has(n)) continue;
    let ok = true;
    for (const t of terms) {
      if (!n.includes(t)) {
        ok = false;
        break;
      }
    }
    if (ok) hits.push(row);
  }
  hits.sort((a, b) => a[0].length - b[0].length);
  for (const r of hits) {
    if (out.length >= limit) break;
    out.push({ n: r[0], k: r[1], p: r[2], c: r[3], f: r[4] });
  }
  return out.slice(0, limit);
}

/** Macros for a food row at a given number of grams (per 100 g data). */
export function portion(food, grams) {
  const g = Math.max(0, +grams || 0);
  const f = g / 100;
  return {
    kcal: Math.round((food.k || 0) * f),
    p: Math.round((food.p || 0) * f * 10) / 10,
    c: Math.round((food.c || 0) * f * 10) / 10,
    f: Math.round((food.f || 0) * f * 10) / 10,
  };
}

/* ---------------------------------------------------------------- day totals */

export function emptyTotals() {
  return { kcal: 0, p: 0, c: 0, f: 0 };
}

export function dayTotals(entries, key) {
  const t = emptyTotals();
  for (const e of entries || []) {
    if (e.date !== key) continue;
    t.kcal += e.kcal || 0;
    t.p += e.p || 0;
    t.c += e.c || 0;
    t.f += e.f || 0;
  }
  t.kcal = Math.round(t.kcal);
  t.p = Math.round(t.p * 10) / 10;
  t.c = Math.round(t.c * 10) / 10;
  t.f = Math.round(t.f * 10) / 10;
  return t;
}

export function entriesOn(entries, key, slot) {
  return (entries || []).filter((e) => e.date === key && (!slot || e.slot === slot));
}

export function loggedDays(entries, fromKey, toKey) {
  const set = new Set();
  for (const e of entries || []) {
    if (e.date >= fromKey && e.date <= toKey) set.add(e.date);
  }
  return set;
}

/* ---------------------------------------------------------------- weight trend */

/** Collapse weigh-ins to one per local day (last one wins), sorted asc. */
export function weighinDays(bw) {
  const m = new Map();
  for (const e of bw || []) {
    const k = dateKey(new Date(e.date));
    m.set(k, +e.kg);
  }
  return [...m.entries()].map(([key, kg]) => ({ key, kg })).sort((a, b) => (a.key < b.key ? -1 : 1));
}

function interpWeight(days, key) {
  if (key <= days[0].key) return days[0].kg;
  for (let i = 0; i < days.length - 1; i++) {
    const a = days[i];
    const b = days[i + 1];
    if (key === a.key) return a.kg;
    if (key > a.key && key <= b.key) {
      const span = Math.max(1, daysBetween(a.key, b.key));
      const t = daysBetween(a.key, key) / span;
      return a.kg + (b.kg - a.kg) * t;
    }
  }
  return days[days.length - 1].kg;
}

/** Daily trend weight: linearly interpolated between weigh-ins, then EWMA (7-day half-life). */
export function trendSeries(bw) {
  const days = weighinDays(bw);
  if (days.length < 2) return [];
  const alpha = 1 - Math.exp(Math.log(0.5) / TREND_HALF_LIFE);
  const out = [];
  let trend = days[0].kg;
  const n = daysBetween(days[0].key, days[days.length - 1].key);
  for (let i = 0; i <= n; i++) {
    const k = addDays(days[0].key, i);
    const w = interpWeight(days, k);
    trend += alpha * (w - trend);
    out.push({ key: k, trend: Math.round(trend * 10) / 10, weight: w });
  }
  return out;
}

export function trendNow(bw) {
  const s = trendSeries(bw);
  return s.length ? s[s.length - 1] : null;
}

/**
 * Least-squares slope of daily interpolated weight over [from, to], kg per day.
 * Weigh-ins from up to 14 days before the window are used to interpolate, and the
 * most recent weigh-in must be within STALE_DAYS of `to`.
 */
export const STALE_WEIGHIN_DAYS = 10;

export function weightSlope(bw, fromKey, toKey) {
  const all = weighinDays(bw).filter((d) => d.key >= addDays(fromKey, -14) && d.key <= toKey);
  if (all.length < 2) return null;
  const last = all[all.length - 1];
  if (daysBetween(last.key, toKey) > STALE_WEIGHIN_DAYS) return null;
  const startKey = all[0].key > fromKey ? all[0].key : fromKey;
  const span = daysBetween(startKey, toKey);
  if (span < MIN_WEIGHIN_SPAN) return null;
  const xs = [];
  const ys = [];
  for (let i = 0; i <= span; i++) {
    xs.push(i);
    ys.push(interpWeight(all, addDays(startKey, i)));
  }
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) * (xs[i] - mx);
  }
  return den ? num / den : null;
}

/* ---------------------------------------------------------------- expenditure */

/**
 * Energy expenditure from logged intake and the weight trend.
 * intake - expenditure = change in stored energy = slope(kg/day) * ENERGY_PER_KG
 * so expenditure = intake - slope * ENERGY_PER_KG.
 * One reading is smoothed against the previous check-in so a noisy week cannot swing the target.
 */
export function expenditureCalc(state, todayKey, prevExp = null) {
  const entries = state.fuel?.entries || [];
  const bw = state.bw || [];
  const fromKey = addDays(todayKey, -(WINDOW_DAYS - 1));

  const logged = loggedDays(entries, fromKey, todayKey);
  let last7 = 0;
  for (let i = 0; i < 7; i++) if (logged.has(addDays(todayKey, -i))) last7++;

  let kcalSum = 0;
  const perDay = new Map();
  for (const e of entries || []) {
    if (e.date < fromKey || e.date > todayKey) continue;
    perDay.set(e.date, (perDay.get(e.date) || 0) + (e.kcal || 0));
  }
  let partialDays = 0;
  for (const v of perDay.values()) {
    kcalSum += v;
    if (v < 800) partialDays += 1;
  }
  const avgIntake = perDay.size ? Math.round(kcalSum / perDay.size) : 0;

  const winDays = weighinDays(bw).filter((d) => d.key >= addDays(fromKey, -14) && d.key <= todayKey);
  const weighSpan = winDays.length >= 2 ? daysBetween(winDays[0].key, winDays[winDays.length - 1].key) : 0;
  const slope = weightSlope(bw, fromKey, todayKey);

  const reasons = [];
  if (last7 < MIN_LOGGED_7) reasons.push(`${MIN_LOGGED_7} of the last 7 days logged`);
  if (logged.size < MIN_WINDOW_LOGGED) reasons.push(`${MIN_WINDOW_LOGGED} logged days in the last ${WINDOW_DAYS}`);
  if (slope == null) reasons.push(`two weigh-ins at least ${MIN_WEIGHIN_SPAN} days apart`);

  const base = {
    ready: false,
    reasons,
    avgIntake,
    loggedDays: logged.size,
    last7,
    weighSpan,
    partialDays,
    trendKgWk: slope != null ? Math.round(slope * 7 * 100) / 100 : null,
  };
  if (reasons.length) return base;

  let raw = avgIntake - slope * ENERGY_PER_KG;
  raw = Math.max(1000, Math.min(5000, raw));
  let exp = raw;
  if (prevExp != null && isFinite(prevExp)) {
    const step = Math.max(-300, Math.min(300, raw - prevExp));
    exp = prevExp + step * 0.6;
  }
  return {
    ...base,
    ready: true,
    raw: Math.round(raw / 10) * 10,
    exp: Math.round(exp / 10) * 10,
    intakeAvg: avgIntake,
  };
}

/* ------------------------------------------------------------------- targets */

export function targetKcal(exp, goalRate = DEFAULT_GOAL_RATE, floor = CAL_FLOOR) {
  const deficit = (Math.abs(goalRate) * ENERGY_PER_KG) / 7;
  return Math.max(floor, Math.round((exp - deficit) / 50) * 50);
}

/** Protein fixed, fat at 0.6 g/kg, carbs take whatever is left. */
export function macrosFor(kcal, proteinG, bwKg) {
  const p = Math.round(proteinG);
  const f = Math.round((bwKg || 84) * 0.6);
  const c = Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4));
  return { kcal: Math.round(kcal), p, f, c };
}

/** Starting point before any data: maintenance guess 30 kcal/kg minus the goal deficit. */
export function startingTarget(bwKg, goalRate = DEFAULT_GOAL_RATE, proteinG = DEFAULT_PROTEIN) {
  const kg = bwKg || 84;
  const exp = Math.round((kg * 30) / 10) * 10;
  return macrosFor(targetKcal(exp, goalRate, CAL_FLOOR), proteinG, kg);
}

/** Days in the last `days` where protein cleared the target, and days logged. */
export function proteinHits(entries, targetP, todayKey, days = 7) {
  let hit = 0;
  let logged = 0;
  for (let i = 0; i < days; i++) {
    const k = addDays(todayKey, -i);
    const t = dayTotals(entries, k);
    if (t.kcal > 0) {
      logged++;
      if (t.p >= targetP) hit++;
    }
  }
  return { hit, logged, days };
}
