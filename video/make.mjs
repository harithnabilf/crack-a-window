// Demo video for Crack a Window. Usage: node video/make.mjs tts | preflight | record | encode
// Records the real page in headless Edge (CDP screencast), then ffmpeg mixes in the narration.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync, execSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(HERE);
const OUT = path.join(HERE, 'out'), VO = path.join(HERE, 'vo'), FR = path.join(OUT, 'frames');
const PW = process.env.PLAYWRIGHT_CORE || 'playwright-core';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const LOCK = path.resolve(ROOT, '..', '.render.lock');
const S = JSON.parse(fs.readFileSync(path.join(HERE, 'script.json'), 'utf8'));
const GAP = 0.45, LEAD = 0.5;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1e8 }); if (r.status) throw new Error(cmd + ' ' + (r.stderr || r.error || '').toString().slice(-900)); return r.stdout; };
const dur = f => +run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]);
const freeGB = () => +execSync('powershell -NoProfile -Command "(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB"').toString();
fs.mkdirSync(FR, { recursive: true }); fs.mkdirSync(VO, { recursive: true });

async function locked(fn) {
  // Poll for the shared lock; give it straight back if memory is short.
  const until = Date.now() + 8 * 60e3;
  for (;;) {
    let got = false;
    try { fs.mkdirSync(LOCK); got = true; } catch {}
    if (got) { const g = freeGB(); if (g > 1) { console.log('locked, free GB', g.toFixed(2)); break; } fs.rmdirSync(LOCK); console.log('low memory', g.toFixed(2)); await sleep(2000); }
    if (Date.now() > until) throw new Error('lock or memory not available');
    await sleep(300);
  }
  const t = Date.now();
  try { return await fn(); } finally { try { fs.rmdirSync(LOCK); } catch {} console.log('lock held s', ((Date.now() - t) / 1000).toFixed(1)); }
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
function serve() {
  const s = http.createServer((q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(fs.readFileSync(f));
  });
  return new Promise(ok => s.listen(0, '127.0.0.1', () => ok(s)));
}

async function withPage(size, fn) {
  const { chromium } = await import(pathToFileURL(path.join(PW, 'index.mjs')).href);
  const s = await serve(), b = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--hide-scrollbars', '--disable-extensions', '--mute-audio'] });
  try {
    const page = await b.newPage({ viewport: size, deviceScaleFactor: 1 });
    page.on('console', m => { if (m.type() === 'error') console.log('PAGE', m.text()); });
    page.on('pageerror', e => console.log('PAGEERROR', e.message));
    await page.goto(`http://127.0.0.1:${s.address().port}/?place=nyc`, { waitUntil: 'load' });
    await page.evaluate(async () => { await window.CAW.ready; await document.fonts.ready; });
    await sleep(500);
    return await fn(page);
  } finally { await b.close().catch(() => {}); s.close(); }
}

const state = page => page.evaluate(() => {
  const s = window.CAW.state(), t = q => document.querySelector(q)?.textContent.trim().replace(/\s+/g, ' ');
  return { place: s.place?.key || s.place?.name || s.place, plan: Array.from(s.plan || []).join(''), avg: s.sim?.avgPm, peak: s.sim?.peakCo2, stuffy: s.sim?.stuffyHours, open: s.sim?.openHours, where: document.querySelector('#where')?.textContent,
    dom: { avg: t('#avg'), peak: t('#peak'), stuffy: t('#stuffy'), plan: t('#plantext'), people: document.querySelector('#people')?.value, size: document.querySelector('#size')?.value, limit: document.querySelector('#limit')?.value } };
});

let mx = 1500, my = 700;
async function glide(page, x, y, ms = 700) {
  const n = Math.max(6, Math.round(ms / 28)), x0 = mx, y0 = my, t0 = Date.now();
  for (let i = 1; i <= n; i++) {
    const u = i / n, e = u < 0.5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2;
    await page.mouse.move(x0 + (x - x0) * e, y0 + (y - y0) * e);
    const w = t0 + ms * u - Date.now(); if (w > 0) await sleep(w);
  }
  mx = x; my = y;
}
const mid = async (page, sel) => { const b = await page.locator(sel).first().boundingBox(); if (!b) throw new Error('no box ' + sel); return [b.x + b.width / 2, b.y + b.height / 2]; };
async function press(page, sel, ms = 700) { await glide(page, ...(await mid(page, sel)), ms); await sleep(120); await page.mouse.down(); await sleep(90); await page.mouse.up(); }

const scroll = (page, y, ms = 800) => page.evaluate(([y, ms]) => new Promise(ok => { const a = scrollY, t0 = performance.now(); (function f(t) { const u = Math.min(1, Math.max(0, (t - t0) / ms)), e = u < 0.5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2; scrollTo(0, a + (y - a) * e); u < 1 ? requestAnimationFrame(f) : ok(); })(t0); }), [y, ms]);
const DRAG = [6, 8];
const win = h => `#facade .win[data-h="${h}"]`;
async function dragWindows(page, slow = 1) {
  const a = await mid(page, win(DRAG[0])), b = await mid(page, win(DRAG[1]));
  await glide(page, a[0], a[1], 900 * slow); await sleep(200 * slow); await page.mouse.down(); await sleep(250 * slow);
  await glide(page, b[0], b[1], 1700 * slow); await sleep(200 * slow); await page.mouse.up();
}
async function dragPeople(page, to, slow = 1) {
  const r = await page.evaluate(() => { const e = document.querySelector('#people'), b = e.getBoundingClientRect(); return { x: b.x, y: b.y + b.height / 2, w: b.width, h: b.height, min: +e.min || 0, max: +e.max || 100, v: +e.value }; });
  const T = 18, at = v => r.x + T / 2 + (r.w - T) * (v - r.min) / (r.max - r.min);
  await glide(page, at(r.v), r.y, 800 * slow); await sleep(150 * slow); await page.mouse.down(); await glide(page, at(to), r.y, 700 * slow); await page.mouse.up();
  if (await page.evaluate(() => +document.querySelector('#people').value) !== to) { console.log('slider drag missed, using arrow keys'); await page.focus('#people'); for (let i = r.v; i < to; i++) await page.keyboard.press('ArrowRight'); }
}

const acts = {
  intro: async (p, sec) => { await sleep(1800); const a = await mid(p, win(3)), b = await mid(p, win(20)); await glide(p, a[0], a[1] + 40, 1500); await glide(p, b[0], b[1] + 40, Math.max(1500, (sec - 4.6) * 1000)); },
  open: async p => { await scroll(p, 200); await sleep(1300); await press(p, '#open-all', 800); await sleep(900); await glide(p, ...(await mid(p, '#avg')), 800); },
  shut: async p => { await press(p, '#shut-all', 600); await sleep(3400); await glide(p, ...(await mid(p, '#stuffy')), 900); },
  drag: async p => { await dragWindows(p); await sleep(700); await glide(p, 1240, 640, 900); },
  best: async p => { await sleep(200); await press(p, '#best', 900); },
  result: async p => { await sleep(1700); await glide(p, ...(await mid(p, '#stuffy')), 900); await sleep(300); await glide(p, ...(await mid(p, '#avg')), 700); await sleep(600); await scroll(p, 430, 800); },
  people: async p => { await scroll(p, 330, 500); await dragPeople(p, 3); },
  kl: async p => { await scroll(p, 0, 600); await press(p, '#chips button[data-place="kl"]', 700); await sleep(400); await glide(p, 1500, 640, 900); },
  limits: async p => { await sleep(600); await glide(p, 1300, 760, 1200); },
};

const overlay = () => {
  const d = document.createElement('div'); d.id = '__ov';
  d.innerHTML = `<style>
   #__cap{position:fixed;left:0;right:0;bottom:0;min-height:84px;box-sizing:border-box;z-index:99998;background:#10151d;color:#fff;font:600 28px/1.3 "Segoe UI",system-ui,sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;padding:14px 60px;pointer-events:none}
   #__cur{position:fixed;left:0;top:0;z-index:99999;pointer-events:none;width:34px;height:34px;transform:translate(1500px,700px);filter:drop-shadow(0 2px 3px rgba(0,0,0,.55))}
   #__cur.dn svg{transform:scale(.82);transform-origin:3px 3px}
   #__end{position:fixed;inset:0;z-index:100000;background:#10151d;color:#fff;font-family:"Segoe UI",system-ui,sans-serif;display:none;flex-direction:column;align-items:center;justify-content:center;gap:26px;text-align:center}
   #__end h1{font:700 104px/1.05 "Segoe UI",sans-serif;margin:0 0 6px;color:#fff;letter-spacing:-1px} #__end p{margin:0;font-size:38px;color:#fff} #__end .u{font-weight:600;color:#ffd27a} #__end .s{font-size:28px;color:#b9c3d1;margin-top:34px}
  </style><div id="__cap"></div><div id="__cur"><svg width="34" height="34" viewBox="0 0 24 24"><path d="M3 2l15.5 11.2-7 .9L15 21l-3 1.4-3.6-7L3 20z" fill="#fff" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/></svg></div>
  <div id="__end"><h1>Crack a Window</h1><p>Which hours should I open my windows today?</p><p class="u">harithnabilf.github.io/crack-a-window</p><p class="u">github.com/harithnabilf/crack-a-window</p><p class="s">Narration is a synthetic voice. Built with Claude Code.</p></div>`;
  document.documentElement.appendChild(d);
  const c = d.querySelector('#__cur');
  addEventListener('mousemove', e => { c.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 3}px)`; }, true);
  addEventListener('pointermove', e => { c.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 3}px)`; }, true);
  addEventListener('pointerdown', () => c.classList.add('dn'), true); addEventListener('pointerup', () => c.classList.remove('dn'), true);
};
const FIT = process.env.FIT_CSS || '';

const mode = process.argv[2];
if (mode === 'tts') {
  let tot = 0;
  for (const l of [...S.lines, { id: 'end', text: S.end.text }]) {
    const raw = path.join(VO, l.id + '.raw.mp3'), f = path.join(VO, l.id + '.mp3');
    run('python', ['-m', 'edge_tts', '-v', S.voice, '--rate=' + S.rate, '-t', l.text, '--write-media', raw]);
    // edge-tts pads each clip with silence; trim both ends so the pauses are ours
    run('ffmpeg', ['-y', '-v', 'error', '-i', raw, '-af', 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,apad=pad_dur=0.1', '-ar', '48000', '-b:a', '128k', f]);
    fs.unlinkSync(raw); const d = dur(f); tot += d; console.log(l.id, d.toFixed(2));
  }
  console.log('voice total', tot.toFixed(1));
} else if (mode === 'preflight') {
  await locked(async () => {
    await withPage({ width: 1920, height: 1080 }, async page => {
      console.log('scroll', await page.evaluate(() => [document.documentElement.scrollHeight, innerHeight, ...['#facade', '#avg', '#best', '#people', '#chips', '#open-all'].map(q => { const b = document.querySelector(q)?.getBoundingClientRect(); return b && [q, b.x | 0, b.y | 0, b.width | 0, b.height | 0].join(' '); })]));
      const log = async n => console.log(n, JSON.stringify(await state(page)));
      await log('start'); await page.screenshot({ path: path.join(OUT, 'p0.png') });
      await press(page, '#open-all', 200); await sleep(600); await log('open');
      await press(page, '#shut-all', 200); await sleep(600); await log('shut'); await page.screenshot({ path: path.join(OUT, 'p1.png') });
      await dragWindows(page, 0.3); await sleep(600); await log('drag');
      await press(page, '#best', 200); await sleep(2500); await log('best'); await page.mouse.move(5, 5); await sleep(300); await page.screenshot({ path: path.join(OUT, 'shot1.png') });
      await dragPeople(page, 3, 0.4); await sleep(2000); await log('people'); await page.mouse.move(5, 5); await page.screenshot({ path: path.join(OUT, 'p2.png') });
      await press(page, '#chips button[data-place="kl"]', 200); await sleep(3500); await log('kl'); await press(page, '#best', 200); await sleep(2500); await log('klbest'); await page.mouse.move(5, 5); await sleep(300);
      await page.screenshot({ path: path.join(OUT, 'shot2.png') });
    });
    await withPage({ width: 1500, height: 1000 }, async page => { await page.click('#best'); await page.mouse.move(2, 2); await sleep(2500); await page.screenshot({ path: path.join(OUT, 'thumb.png') }); });
  });
} else if (mode === 'record') {
  const len = S.lines.map(l => dur(path.join(VO, l.id + '.mp3')));
  await locked(() => withPage({ width: 1920, height: 1080 }, async page => {
    await page.evaluate(overlay); if (FIT) await page.addStyleTag({ content: FIT });
    await page.mouse.move(mx, my);
    const cap = t => page.evaluate(t => { document.querySelector('#__cap').textContent = t; }, t);
    await cap(S.lines[0].cap); await sleep(400);
    for (const f of fs.readdirSync(FR)) fs.unlinkSync(path.join(FR, f));
    const cdp = await page.context().newCDPSession(page), frames = [];
    cdp.on('Page.screencastFrame', e => {
      cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {});
      const f = String(frames.length).padStart(5, '0') + '.jpg'; frames.push({ f, t: e.metadata.timestamp });
      fs.writeFile(path.join(FR, f), Buffer.from(e.data, 'base64'), () => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 2 });
    await page.mouse.move(mx + 1, my); while (!frames.length) await sleep(10);
    const t0 = frames[0].t, now = () => Date.now() / 1000 - t0, offs = [], log = [];
    await sleep(LEAD * 1000);
    for (let i = 0; i < S.lines.length; i++) {
      const l = S.lines[i], at = now(); offs.push(at);
      await cap(l.cap); await acts[l.act](page, len[i]);
      const w = at + len[i] + GAP - now(); if (w > 0) await sleep(w * 1000); else console.log('late', l.id, (-w).toFixed(2));
      log.push([l.id, at.toFixed(2), await state(page)]);
    }
    await page.evaluate(() => { document.querySelector('#__end').style.display = 'flex'; document.querySelector('#__cur').style.display = 'none'; });
    const endAt = now(); offs.push(endAt + 0.4); await sleep(S.end.seconds * 1000);
    const total = now(); await cdp.send('Page.stopScreencast'); await sleep(300);
    fs.writeFileSync(path.join(OUT, 'take.json'), JSON.stringify({ frames, t0, offs, endAt, total }));
    console.log('frames', frames.length, 'total', total.toFixed(1)); for (const x of log) console.log(JSON.stringify(x));
  }));
} else if (mode === 'encode') {
  const take = JSON.parse(fs.readFileSync(path.join(OUT, 'take.json'), 'utf8')), { t0, offs } = take;
  // The new plan for three people finishes opening just as the page scrolls up, so keep its caption
  // through the scroll, hold the full wall for a moment, then start the Kuala Lumpur line.
  const k = S.lines.findIndex(l => l.act === 'kl'), at = offs[k], SCROLL = 0.72, HOLD = 1.5, HOLD2 = 0.7;
  const idx = take.frames.map((x, i) => [i, x.t - t0]).filter(([, t]) => t >= at - 0.03 && t < at + SCROLL).map(([i]) => i);
  run('python', [path.join(HERE, 'capfix.py'), FR, take.frames[idx[0] - 1].f, String(idx[0]), String(idx.at(-1))]);
  const next = offs[k + 1] - 0.01, shift = t => (t >= at + SCROLL ? HOLD : 0) + (t >= next ? HOLD2 : 0);
  for (const x of take.frames) x.t += shift(x.t - t0);
  offs[k] = at + SCROLL + HOLD; for (let i = k + 1; i < offs.length; i++) offs[i] += HOLD + HOLD2;
  const total = take.total + HOLD + HOLD2, endAt = take.endAt + HOLD + HOLD2;
  console.log('hold frame', take.frames[idx.at(-1)].f);
  run('python', [path.join(HERE, 'endcard.py'), path.join(FR, 'end.jpg')]);
  const frames = [...take.frames.filter(x => x.t < t0 + endAt), { f: 'end.jpg', t: t0 + endAt }];
  let list = 'ffconcat version 1.0\n';
  frames.forEach((x, i) => { const n = i + 1 < frames.length ? frames[i + 1].t : t0 + total; list += `file 'frames/${x.f}'\nduration ${Math.max(0.001, n - x.t).toFixed(4)}\n`; });
  list += `file 'frames/${frames.at(-1).f}'\n`; fs.writeFileSync(path.join(OUT, 'list.ffconcat'), list);
  const vo = [...S.lines.map(l => l.id), 'end'].flatMap(id => ['-i', path.join(VO, id + '.mp3')]);
  const mix = offs.map((o, i) => `[${i + 1}:a]adelay=${Math.round(o * 1000)}:all=1[a${i}]`).join(';') + ';' + offs.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${offs.length}:normalize=0,apad,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[a]`;
  await locked(async () => run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(OUT, 'list.ffconcat'), ...vo, '-filter_complex', `[0:v]fps=30,scale=1920:1080:in_range=pc:out_range=tv,format=yuv420p[v];${mix}`, '-map', '[v]', '-map', '[a]', '-t', total.toFixed(2),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-maxrate', '780k', '-bufsize', '3000k', '-profile:v', 'high', '-color_range', 'tv', '-threads', '4', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', path.join(OUT, 'demo.mp4')]));
  console.log(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size:stream=codec_name,width,height,pix_fmt,r_frame_rate', '-of', 'compact', path.join(OUT, 'demo.mp4')]));
} else console.log('usage: node video/make.mjs tts|preflight|record|encode');
