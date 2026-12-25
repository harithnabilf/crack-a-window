// Crack a Window: the room model and the schedule search. No dependencies, runs in the browser and in Node.
//
// One well-mixed room, stepped hour by hour. Outdoor PM2.5 is held constant inside each hour,
// which gives an exact solution for the hour instead of a numerical approximation.
//   PM2.5:  dC/dt = a*P*Cout - (a + k)*C
//   CO2:    dC/dt = a*(Cout - C) + G/V
// a = air changes per hour, P = share of outdoor particles that get through, k = deposition rate.

export const DEFAULTS = {
  volume: 75,          // m3, about a 30 m2 room with a 2.5 m ceiling
  people: 3,
  limit: 1400,         // ppm CO2, the "stuffy" line the plan tries to stay under
  achClosed: 0.5,      // air changes per hour, windows shut
  achOpen: 3,          // air changes per hour, windows open
  pClosed: 0.8,        // share of particles getting through the gaps of a shut window
  pOpen: 1,
  k: 0.39,             // 1/h, PM2.5 deposition indoors
  co2Out: 425,         // ppm
  co2PerPerson: 0.018, // m3/h per adult, light activity
};

/** Per-hour linear maps [a, b, c, d]: end = a + b*start, mean = c + d*start. */
function hourMaps(outdoor, p) {
  const step = (rate, eq) => {
    const b = Math.exp(-rate), m = (1 - b) / rate;
    return [eq * (1 - b), b, eq * (1 - m), m];
  };
  const src = (p.people * p.co2PerPerson * 1e6) / p.volume; // ppm per hour
  const make = (ach, pen) => ({
    pm: outdoor.map(c => step(ach + p.k, (ach * pen * c) / (ach + p.k))),
    co2: step(ach, p.co2Out + src / ach),
  });
  return [make(p.achClosed, p.pClosed), make(p.achOpen, p.pOpen)];
}

/** The room before hour 0: windows had been shut, CO2 half way between outdoors and the stuffy line. */
export function startState(outdoor, p) {
  return {
    pm: (p.achClosed * p.pClosed * outdoor[0]) / (p.achClosed + p.k),
    co2: (p.co2Out + p.limit) / 2,
  };
}

/** Run one plan (array of 0/1 per hour) through the room. */
export function simulate(outdoor, plan, params = {}) {
  const p = { ...DEFAULTS, ...params };
  const maps = hourMaps(outdoor, p);
  let { pm, co2 } = startState(outdoor, p);
  const pmMean = [], co2End = [], pmEnd = [];
  for (let h = 0; h < outdoor.length; h++) {
    const m = maps[plan[h] ? 1 : 0], q = m.pm[h], g = m.co2;
    pmMean.push(q[2] + q[3] * pm);
    pm = q[0] + q[1] * pm;
    co2 = g[0] + g[1] * co2;
    pmEnd.push(pm);
    co2End.push(co2);
  }
  return {
    pmMean, pmEnd, co2End,
    avgPm: pmMean.reduce((s, x) => s + x, 0) / pmMean.length,
    peakCo2: Math.max(...co2End),
    stuffyHours: co2End.filter(x => x > p.limit + 1e-9).length,
    openHours: Array.from(plan).reduce((s, x) => s + (x ? 1 : 0), 0),
  };
}

/**
 * Exact search over every open/shut schedule (2^24 of them for a day).
 * Goal: fewest stuffy hours first, then the lowest average indoor PM2.5.
 * Walks the schedules as a tree and drops a branch only when it cannot beat the best complete
 * schedule found so far, so the answer is the same as checking all of them.
 */
export function bestPlan(outdoor, params = {}) {
  const p = { ...DEFAULTS, ...params };
  const n = outdoor.length;
  const maps = hourMaps(outdoor, p);
  const s0 = startState(outdoor, p);
  const STUFFY = 1e7; // one stuffy hour outweighs any amount of PM2.5
  const cur = new Uint8Array(n);
  let best = Infinity, plan = new Uint8Array(n), visited = 0;

  // Lower bound for the hours still to come. From any indoor level x >= 0, the PM2.5 total from hour h on is
  // at least tail[h] + slope[h]*x, taking the cheaper option separately in each term.
  // Leaving everything open gives the lowest CO2 possible at every hour, so hours stuffy even then are unavoidable.
  const tail = new Float64Array(n + 1), slope = new Float64Array(n + 1);
  const forced = new Float64Array(n + 1);
  for (let h = 0, c = s0.co2; h < n; h++) {
    c = maps[1].co2[0] + maps[1].co2[1] * c;
    forced[h] = c > p.limit + 1e-9 ? STUFFY : 0;
  }
  for (let h = n - 1; h >= 0; h--) {
    const lo = i => maps[i].pm[h][2] + tail[h + 1] + slope[h + 1] * maps[i].pm[h][0];
    const sl = i => maps[i].pm[h][3] + slope[h + 1] * maps[i].pm[h][1];
    tail[h] = Math.min(lo(0), lo(1)) + forced[h];
    slope[h] = Math.min(sl(0), sl(1));
  }

  (function walk(h, pm, co2, cost) {
    visited++;
    if (cost + tail[h] + slope[h] * pm >= best - 1e-9) return;
    if (h === n) { best = cost; plan = cur.slice(); return; }
    for (let open = 0; open < 2; open++) {
      const q = maps[open].pm[h], g = maps[open].co2;
      const c2 = g[0] + g[1] * co2;
      cur[h] = open;
      walk(h + 1, q[0] + q[1] * pm, c2, cost + q[2] + q[3] * pm + (c2 > p.limit + 1e-9 ? STUFFY : 0));
    }
  })(0, s0.pm, s0.co2, 0);

  return { plan: Array.from(plan), visited, schedules: 2 ** n };
}

/** [[startIndex, endIndexExclusive], ...] for the open stretches of a plan. */
export function openStretches(plan) {
  const out = [];
  for (let i = 0; i < plan.length; i++) {
    if (!plan[i]) continue;
    const s = i;
    while (i < plan.length && plan[i]) i++;
    out.push([s, i]);
  }
  return out;
}
