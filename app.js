import { simulate, bestPlan, openStretches } from './engine.js';

const $ = s => document.querySelector(s);
const PLACES = {
  kl: { name: 'Kuala Lumpur, Malaysia', lat: 3.14, lon: 101.69, sample: 'kl' },
  delhi: { name: 'Delhi, India', lat: 28.61, lon: 77.2 },
  nyc: { name: 'New York, 7 June 2023', archive: 'nyc' },
};
const S = { place: null, times: [], outdoor: [], plan: Array(24).fill(0), sim: null, best: null, mode: 'mine', source: '' };

// ---------- data ----------
let samples;
const getSamples = async () => (samples ??= await (await fetch('data/samples.json')).json());

async function getJson(url) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

/** The next 24 hours of forecast PM2.5 for a point, starting at the current hour there. */
async function liveForecast(lat, lon) {
  const j = await getJson(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&hourly=pm2_5&forecast_days=3&timezone=auto`);
  const now = new Date(Date.now() + j.utc_offset_seconds * 1000).toISOString().slice(0, 13) + ':00';
  const i = Math.max(0, j.hourly.time.indexOf(now));
  const time = j.hourly.time.slice(i, i + 24), pm2_5 = j.hourly.pm2_5.slice(i, i + 24);
  if (pm2_5.length < 24 || pm2_5.some(x => x == null)) throw new Error('No full 24-hour forecast for this place');
  return { time, pm2_5 };
}

let loadId = 0;
async function loadPlace(place) {
  const id = ++loadId; // a newer choice wins over a slower, older one
  $('#where').textContent = `Loading ${place.name}`;
  let d, source;
  if (place.archive) {
    d = (await getSamples())[place.archive];
    source = 'archived model data for the day wildfire smoke reached the city (hours in UTC-5)';
  } else {
    try {
      d = await liveForecast(place.lat, place.lon);
      source = 'live forecast, next 24 hours';
    } catch (e) {
      if (id !== loadId) return false;
      if (!place.sample) { $('#where').textContent = `Could not load ${place.name}. ${e.message}. Still showing the previous place.`; return false; }
      d = (await getSamples())[place.sample];
      source = 'saved forecast from 25 Dec 2026, because the live one could not be reached';
    }
  }
  if (id !== loadId) return false;
  Object.assign(S, { place: place.name, times: d.time, outdoor: d.pm2_5, source });
  $('#where').textContent = `${place.name}: ${source}`;
  document.querySelectorAll('#chips button').forEach(b => b.setAttribute('aria-pressed', PLACES[b.dataset.place] === place));
  labelWindows();
  refresh();
  return true;
}

// ---------- drawing ----------
const STOPS = [[0, [124, 196, 232]], [15, [169, 211, 220]], [35, [227, 207, 154]], [55, [217, 160, 91]], [100, [168, 100, 60]], [200, [107, 66, 51]]];
function sky(v) {
  let i = 1;
  while (i < STOPS.length - 1 && v > STOPS[i][0]) i++;
  const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return `rgb(${ca.map((c, k) => Math.round(c + (cb[k] - c) * t)).join()})`;
}
const hourOf = t => +t.slice(11, 13);
const clock = h => `${((h + 11) % 12) + 1} ${h % 24 < 12 ? 'am' : 'pm'}`;
const fmt = x => x.toFixed(1);

const facade = $('#facade'), inside = $('#inside');
for (let h = 0; h < 24; h++) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'win'; b.dataset.h = h;
  b.innerHTML = '<span class="sash"></span><b></b><small></small>';
  facade.append(b);
  inside.append(document.createElement('i'));
}
const wins = [...facade.children];

function labelWindows() {
  wins.forEach((w, h) => {
    w.style.setProperty('--sky', sky(S.outdoor[h]));
    w.children[1].textContent = clock(hourOf(S.times[h]));
    w.children[2].textContent = Math.round(S.outdoor[h]);
  });
}

const params = () => ({ people: +$('#people').value, volume: +$('#size').value, limit: +$('#limit').value });

function planSentence(plan) {
  const st = openStretches(plan), stuffy = S.sim.stuffyHours;
  const smoky = plan.filter((v, i) => v && S.outdoor[i] > 55).length;
  const warn = smoky ? ` Outdoor PM2.5 is above 55 µg/m³ in ${smoky} of the open hours. If officials say keep windows shut, keep them shut.` : '';
  const still = stuffy ? ` Still over your stuffy line for ${stuffy} of 24 hours.` : '';
  if (!st.length) return stuffy ? `Shut for all 24 hours: less smoke gets in, but the air is stuffy for ${stuffy} of them.` : 'Keep the windows shut for all 24 hours.';
  if (st.length === 1 && st[0][1] - st[0][0] === 24) return `Open for all 24 hours: the lowest CO₂, and all the outdoor PM2.5 that comes with it.${still}${warn}`;
  const at = i => clock(hourOf(S.times[0]) + i);
  const list = st.map(([a, b]) => `${at(a)} to ${at(b)}`);
  return `Open ${list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list.at(-1) : list[0]}. Shut the rest.${still}${warn}`;
}

// Each hour is a 100-unit column, so the charts line up with the windows above them.
const line = (vals, max, H) => vals.map((v, i) => `${i ? 'L' : 'M'}${i * 100 + 50} ${(H - (v / max) * H).toFixed(1)}`).join('');
function drawCharts() {
  const top = Math.max(20, ...S.outdoor) * 1.12, H = 220;
  const steps = S.outdoor.map((v, i) => { const y = (H - (v / top) * H).toFixed(1); return `L${i * 100} ${y}L${i * 100 + 100} ${y}`; }).join('');
  $('#pmchart').innerHTML = `<path d="M0 ${H}${steps}L2400 ${H}Z" fill="#dfb98a"/><path d="${line(S.sim.pmMean, top, H)}" fill="none" stroke="#12302a" stroke-width="4" stroke-linejoin="round"/>`;
  $('#pmmax').textContent = `outdoor peak ${Math.round(Math.max(...S.outdoor))}`;
  const lim = params().limit, ctop = Math.max(lim, S.sim.peakCo2) * 1.12, C = 160, y = C - (lim / ctop) * C;
  $('#cochart').innerHTML = `<path d="${line(S.sim.co2End, ctop, C)}" fill="none" stroke="#2d5fa8" stroke-width="4" stroke-linejoin="round"/><line x1="0" x2="2400" y1="${y}" y2="${y}" stroke="#a8502a" stroke-width="2" stroke-dasharray="8 6"/>`;
  $('#comax').textContent = `line at ${lim.toLocaleString('en')} ppm`;
}

function drawRows(p) {
  const rows = [
    ['Open all day', simulate(S.outdoor, Array(24).fill(1), p)],
    ['Shut all day', simulate(S.outdoor, Array(24).fill(0), p)],
    ['Your windows', S.sim],
    ['Best hours', simulate(S.outdoor, S.best.plan, p)],
  ];
  const max = Math.max(...rows.map(r => r[1].avgPm), 1);
  $('#rows').innerHTML = rows.map(([n, r], i) => `<tr class="${i === 3 ? 'win-row' : ''}"><td>${n}</td><td><span class="bar"><i style="width:${(r.avgPm / max) * 75}%"></i>${fmt(r.avgPm)}</span></td><td class="${r.stuffyHours ? 'bad' : ''}">${r.stuffyHours} of 24</td></tr>`).join('');
}

function render(stagger = false) {
  const p = params();
  S.sim = simulate(S.outdoor, S.plan, p);
  wins.forEach((w, h) => {
    w.style.setProperty('--d', stagger ? `${h * 28}ms` : '0ms');
    w.setAttribute('aria-pressed', !!S.plan[h]);
    w.setAttribute('aria-label', `${clock(hourOf(S.times[h]))}, outdoor PM2.5 ${Math.round(S.outdoor[h])}, window ${S.plan[h] ? 'open' : 'shut'}`);
    inside.children[h].style.background = sky(S.sim.pmMean[h]);
  });
  $('#avg').textContent = fmt(S.sim.avgPm);
  $('#peak').textContent = Math.round(S.sim.peakCo2).toLocaleString('en');
  $('#stuffy').textContent = S.sim.stuffyHours;
  $('#stuffy').parentElement.classList.toggle('bad', S.sim.stuffyHours > 0);
  $('#peak').parentElement.classList.toggle('bad', S.sim.peakCo2 > p.limit);
  $('#plantext').textContent = planSentence(S.plan);
  drawCharts();
  drawRows(p);
}

/** Recompute the best plan; put it on the wall if that is what the user is looking at. */
function refresh() {
  const p = params(), t = performance.now();
  S.best = bestPlan(S.outdoor, p);
  // If even open windows cannot keep this room under the line, "least smoke" would mean sealing a crowded room.
  const allOpen = Array(24).fill(1);
  const crowded = simulate(S.outdoor, allOpen, p).stuffyHours > 0;
  if (crowded) S.best.plan = allOpen;
  const ms = Math.max(1, Math.round(performance.now() - t));
  $('#o-people').textContent = p.people;
  $('#o-size').textContent = `${p.volume} m³ (about ${Math.round(p.volume / 2.5)} m² of floor)`;
  $('#o-limit').textContent = `${p.limit.toLocaleString('en')} ppm CO₂`;
  $('#searchnote').textContent = `Best hours: fewest stuffy hours first, then the least PM2.5. Your browser searched all ${S.best.schedules.toLocaleString('en')} ways to open and shut 24 windows in ${ms} ms, skipping only branches that could not win.`;
  if (crowded) $('#searchnote').textContent = 'Even with every window open, this room goes over your stuffy line, so no schedule can fix it. Best hours shows open all day, which keeps CO₂ lowest. Fewer people or a bigger room will help more.';
  if (S.mode === 'best') S.plan = S.best.plan.slice();
  render(S.mode === 'best');
}

// ---------- input ----------
// On touch, wait for a sideways drag or a clean tap, so scrolling the page never moves a window.
let paint = null, lastHour = 0, pending = null;
const settle = () => { if (pending !== null) { const h = pending; pending = null; setHour(h, paint); } };
const setHour = (h, v) => { if (S.plan[h] !== v) { S.plan[h] = v; S.mode = 'mine'; render(); } };
facade.addEventListener('pointerdown', e => {
  const w = e.target.closest('.win');
  if (!w || !S.outdoor.length) return;
  if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
  paint = S.plan[+w.dataset.h] ? 0 : 1;
  lastHour = +w.dataset.h;
  if (e.pointerType === 'mouse') setHour(lastHour, paint); else pending = lastHour;
});
addEventListener('pointermove', e => {
  if (paint === null) return;
  const w = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.win');
  if (!w) return;
  // A quick drag jumps over windows between two events, so fill in everything it passed.
  if (+w.dataset.h !== lastHour) settle();
  const to = +w.dataset.h, step = Math.sign(to - lastHour);
  while (lastHour !== to) { lastHour += step; setHour(lastHour, paint); }
});
addEventListener('pointerup', () => { settle(); paint = null; });
addEventListener('pointercancel', () => { pending = null; paint = null; });
// Enter and Space arrive as a click with no pointer behind it.
facade.addEventListener('click', e => { const w = e.target.closest('.win'); if (w && e.detail === 0 && S.outdoor.length) setHour(+w.dataset.h, S.plan[+w.dataset.h] ? 0 : 1); });

const setPlan = (plan, mode = 'mine') => { S.plan = plan.slice(); S.mode = mode; render(true); };
const showBest = () => setPlan(S.best.plan, 'best');
$('#best').onclick = () => S.best && showBest();
$('#open-all').onclick = () => S.best && setPlan(Array(24).fill(1));
$('#shut-all').onclick = () => S.best && setPlan(Array(24).fill(0));
let timer;
for (const id of ['people', 'size', 'limit']) $('#' + id).addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => S.outdoor.length && refresh(), 60); });
$('#chips').addEventListener('click', e => { const k = e.target.dataset.place; if (k) loadPlace(PLACES[k]); });
$('#search').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('#place').value.trim();
  if (!q) return;
  const id = ++loadId; // if another place is picked while the search runs, drop the search
  try {
    const hit = (await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1`)).results?.[0];
    if (id !== loadId) return;
    if (!hit) { $('#where').textContent = `No city found for “${q}”. Check the spelling or try a bigger place nearby.`; return; }
    await loadPlace({ name: [hit.name, hit.country].filter(Boolean).join(', '), lat: hit.latitude, lon: hit.longitude });
  } catch { if (id === loadId) $('#where').textContent = 'City search could not be reached. Try again, or use the buttons above.'; }
});

const first = PLACES[new URLSearchParams(location.search).get('place')] || PLACES.kl;
window.CAW = { ready: loadPlace(first), load: k => loadPlace(PLACES[k]), setPlan, best: showBest, state: () => ({ place: S.place, outdoor: S.outdoor, plan: S.plan, sim: S.sim, best: S.best }) };
