// Tests for engine.js. Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, simulate, bestPlan, openStretches } from '../engine.js';

// Outdoor PM2.5 (ug/m3) for New York, 7 June 2023, hours 00 to 23. Archived CAMS model values from
// Open-Meteo, the same numbers as hourly.pm2_5.slice(0, 24) in the downloaded file.
const NEW_YORK = [
  66.1, 56.6, 49.5, 44.7, 42.4, 41.6, 41.2, 56.9, 56.9, 57.3, 59.6, 65.9,
  65.9, 63.8, 63.1, 63.3, 64, 63.1, 60.3, 99.9, 97.6, 94.8, 91.3, 86.4,
];
const NY_PARAMS = { people: 2, volume: 80, limit: 1200 };

/** Small seeded generator (mulberry32), so every run sees the same "random" cases. */
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const near = (got, want, tol, what) =>
  assert.ok(Math.abs(got - want) <= tol, `${what}: got ${got}, expected ${want} (tolerance ${tol})`);

/** Try every schedule with simulate(): fewest stuffy hours, then lowest average PM2.5. */
function bruteForce(outdoor, params) {
  const n = outdoor.length;
  let stuffyHours = Infinity, avgPm = Infinity;
  for (let bits = 0; bits < 2 ** n; bits++) {
    const r = simulate(outdoor, Array.from({ length: n }, (_, h) => (bits >> h) & 1), params);
    if (r.stuffyHours < stuffyHours || (r.stuffyHours === stuffyHours && r.avgPm < avgPm)) {
      ({ stuffyHours, avgPm } = r);
    }
  }
  return { stuffyHours, avgPm };
}

function assertMatchesBruteForce(outdoor, params, label) {
  const want = bruteForce(outdoor, params);
  const { plan, schedules } = bestPlan(outdoor, params);
  const got = simulate(outdoor, plan, params);
  assert.equal(plan.length, outdoor.length, `${label}: plan length`);
  assert.equal(schedules, 2 ** outdoor.length, `${label}: schedule count`);
  assert.equal(got.stuffyHours, want.stuffyHours, `${label}: stuffy hours`);
  near(got.avgPm, want.avgPm, 1e-6, `${label}: average PM2.5`);
  return { ...got, n: outdoor.length };
}

test('bestPlan equals brute force on 40 seeded random days of 10 to 12 hours', t => {
  const rnd = seeded(20261225), between = (lo, hi) => lo + (hi - lo) * rnd();
  const seen = [];
  for (let i = 0; i < 40; i++) {
    let level = between(5, 200);
    const outdoor = Array.from({ length: 10 + (i % 3) }, () => (level = Math.max(0, level + between(-40, 40))));
    const params = {
      people: 1 + Math.floor(rnd() * 6), volume: between(15, 120), limit: between(700, 1500),
      achClosed: between(0.1, 0.6), achOpen: between(0.8, 5),
      pClosed: between(0.5, 1), pOpen: between(0.85, 1), k: between(0.1, 0.8),
    };
    seen.push(assertMatchesBruteForce(outdoor, params, `case ${i}`));
  }
  // The cases must be a real mix, or the comparison would prove little.
  assert.ok(seen.some(r => r.stuffyHours === 0), 'some day can avoid every stuffy hour');
  assert.ok(seen.some(r => r.stuffyHours > 0 && r.stuffyHours < r.n), 'some day can avoid only part of them');
  assert.ok(seen.filter(r => r.openHours > 0 && r.openHours < r.n).length >= 5, 'several best plans mix open and shut');
  t.diagnostic(`stuffy hours in best plans: ${seen.map(r => r.stuffyHours).join(' ')}`);
  t.diagnostic(`open hours in best plans: ${seen.map(r => r.openHours).join(' ')}`);
});

test('bestPlan equals brute force on edge cases (clean air, flat air, one spike, impossible CO2 line)', () => {
  const flat = v => Array(10).fill(v);
  assertMatchesBruteForce(flat(0), NY_PARAMS, 'zero PM2.5');
  assertMatchesBruteForce(flat(35), NY_PARAMS, 'constant PM2.5');
  assertMatchesBruteForce(flat(10).with(5, 400), NY_PARAMS, 'one-hour spike');
  assertMatchesBruteForce(NEW_YORK.slice(0, 10), { people: 8, volume: 25, limit: 800 }, 'always stuffy');
});

/**
 * Every one of the 2^n schedules, with no pruning. Shares no code with engine.js: its own constants,
 * its own one-hour formulas (distance from equilibrium shrinks by e^-rate), and stuffy hours counted
 * as a whole number instead of a penalty added to the PM2.5 total.
 */
function independentFullSearch(outdoor, { people, volume, limit }) {
  const n = outdoor.length, K = 0.39, OUT = 425;
  const shut = { a: 0.5, pen: 0.8 }, open = { a: 3, pen: 1 };
  for (const w of [shut, open]) {
    w.r = w.a + K;
    w.eq = Float64Array.from(outdoor, c => (w.a * w.pen * c) / w.r);
    w.left = Math.exp(-w.r);
    w.share = (1 - w.left) / w.r;
    w.co2Eq = OUT + (people * 18000) / (volume * w.a); // 0.018 m3/h of CO2 per person, as ppm
    w.co2Left = Math.exp(-w.a);
  }
  const line = limit + 1e-9;
  let leaves = 0, bestStuffy = Infinity, bestSum = Infinity, bestBits = 0;
  const go = (h, pm, co2, sum, stuffy, bits) => {
    if (h === n) {
      leaves++;
      if (stuffy < bestStuffy || (stuffy === bestStuffy && sum < bestSum)) {
        bestStuffy = stuffy; bestSum = sum; bestBits = bits;
      }
      return;
    }
    const s = pm - shut.eq[h], sc = shut.co2Eq + (co2 - shut.co2Eq) * shut.co2Left;
    go(h + 1, shut.eq[h] + s * shut.left, sc, sum + shut.eq[h] + s * shut.share, stuffy + (sc > line ? 1 : 0), bits);
    const o = pm - open.eq[h], oc = open.co2Eq + (co2 - open.co2Eq) * open.co2Left;
    go(h + 1, open.eq[h] + o * open.left, oc, sum + open.eq[h] + o * open.share, stuffy + (oc > line ? 1 : 0), bits | (1 << h));
  };
  go(0, shut.eq[0], (OUT + limit) / 2, 0, 0, 0);
  return { leaves, stuffyHours: bestStuffy, avgPm: bestSum / n, plan: Array.from(outdoor, (_, h) => (bestBits >> h) & 1) };
}

test('New York, 7 June 2023: bestPlan equals a full check of all 16,777,216 schedules', t => {
  let t0 = performance.now();
  const full = independentFullSearch(NEW_YORK, NY_PARAMS);
  const fullMs = performance.now() - t0;
  t0 = performance.now();
  const found = bestPlan(NEW_YORK, NY_PARAMS);
  const searchMs = performance.now() - t0;
  const best = simulate(NEW_YORK, found.plan, NY_PARAMS);

  assert.equal(full.leaves, 16_777_216);
  assert.equal(found.schedules, 16_777_216);
  assert.equal(best.stuffyHours, full.stuffyHours);
  near(best.avgPm, full.avgPm, 1e-6, 'average PM2.5');

  const show = (name, r) => t.diagnostic(`${name}: avg PM2.5 ${r.avgPm.toFixed(3)}, open hours ${r.openHours}, ` +
    `stuffy hours ${r.stuffyHours}, peak CO2 ${r.peakCo2.toFixed(1)} ppm`);
  t.diagnostic(`full check ${fullMs.toFixed(0)} ms; bestPlan ${searchMs.toFixed(1)} ms, ${found.visited} tree nodes`);
  t.diagnostic(`plan from bestPlan   ${found.plan.join('')}  open ${JSON.stringify(openStretches(found.plan))}`);
  t.diagnostic(`plan from full check ${full.plan.join('')}  avg ${full.avgPm.toFixed(9)} vs ${best.avgPm.toFixed(9)}`);
  show('best plan', best);
  show('always open', simulate(NEW_YORK, Array(24).fill(1), NY_PARAMS));
  show('always shut', simulate(NEW_YORK, Array(24).fill(0), NY_PARAMS));
});

test('the hourly solution agrees with fine-step Euler integration of the two equations', t => {
  const rnd = seeded(7);
  const plan = NEW_YORK.map(() => (rnd() < 0.5 ? 1 : 0));
  const p = { ...DEFAULTS, ...NY_PARAMS };
  const exact = simulate(NEW_YORK, plan, NY_PARAMS);
  const steps = 20_000, dt = 1 / steps;
  let pm = (0.5 * 0.8 * NEW_YORK[0]) / (0.5 + 0.39), co2 = (425 + 1200) / 2, worstPm = 0, worstCo2 = 0;
  NEW_YORK.forEach((out, h) => {
    const a = plan[h] ? p.achOpen : p.achClosed, pen = plan[h] ? p.pOpen : p.pClosed;
    let sum = 0;
    for (let i = 0; i < steps; i++) {
      sum += pm * dt;
      pm += dt * (a * pen * out - (a + p.k) * pm);
      co2 += dt * (a * (p.co2Out - co2) + (p.people * p.co2PerPerson * 1e6) / p.volume);
    }
    worstPm = Math.max(worstPm, Math.abs(pm - exact.pmEnd[h]), Math.abs(sum - exact.pmMean[h]));
    worstCo2 = Math.max(worstCo2, Math.abs(co2 - exact.co2End[h]));
  });
  t.diagnostic(`largest gap: PM2.5 ${worstPm.toExponential(2)} ug/m3, CO2 ${worstCo2.toExponential(2)} ppm`);
  assert.ok(worstPm < 0.01, `PM2.5 gap ${worstPm}`);
  assert.ok(worstCo2 < 0.1, `CO2 gap ${worstCo2}`);
});

test('a shut room never goes above the outdoor maximum', () => {
  const rnd = seeded(99);
  const days = [NEW_YORK, ...Array.from({ length: 50 }, () => Array.from({ length: 24 }, () => rnd() * 300))];
  for (const day of days) {
    const r = simulate(day, Array(24).fill(0), NY_PARAMS), max = Math.max(...day);
    assert.ok(Math.max(...r.pmEnd, ...r.pmMean) <= max);
    assert.ok(Math.min(...r.pmEnd, ...r.pmMean) >= 0);
  }
});

test('an always-open room tracks a/(a+k) of the outdoor level, a shut one a*P/(a+k)', () => {
  const { achOpen, achClosed, pClosed, k } = DEFAULTS;
  const openShare = achOpen / (achOpen + k), shutShare = (achClosed * pClosed) / (achClosed + k);
  const steady = Array(24).fill(50);
  near(simulate(steady, Array(24).fill(1)).pmEnd.at(-1), 50 * openShare, 1e-6, 'open, steady air');
  near(simulate(steady, Array(24).fill(0)).pmEnd.at(-1), 50 * shutShare, 1e-6, 'shut, steady air');
  const mean = NEW_YORK.reduce((s, x) => s + x, 0) / 24;
  near(simulate(NEW_YORK, Array(24).fill(1), NY_PARAMS).avgPm / mean, openShare, 0.03, 'open share, New York');
});

test('CO2 settles at outdoor + source / air changes, and opening the windows lowers it', () => {
  const source = (2 * 0.018 * 1e6) / 80; // 450 ppm per hour
  const long = Array(48).fill(20);
  near(simulate(long, Array(48).fill(1), NY_PARAMS).co2End.at(-1), 425 + source / 3, 1e-6, 'open');
  near(simulate(long, Array(48).fill(0), NY_PARAMS).co2End.at(-1), 425 + source / 0.5, 1e-6, 'shut');
});
