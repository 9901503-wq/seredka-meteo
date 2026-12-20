// Карта ветра 20×20 км: спутниковый снимок и частицы по сетке 5×5 точек модели.
import { FIELD, WATER, norm, compass, ok, r1, r0, pad3, hhmm, dayName } from './core.js';

export const BOX = { N: 58.17793, S: 57.99807, W: 28.00006, E: 28.33994 };
export const GN = 5;
const WV = 'wind_speed_10m,wind_direction_10m,wind_gusts_10m';
const pts = [];
for (let i = 0; i < GN; i++) for (let j = 0; j < GN; j++)
  pts.push([+(BOX.S + (BOX.N - BOX.S) * i / (GN - 1)).toFixed(4), +(BOX.W + (BOX.E - BOX.W) * j / (GN - 1)).toFixed(4)]);
export const gridUrl = () => `https://api.open-meteo.com/v1/forecast?latitude=${pts.map(p => p[0])}&longitude=${pts.map(p => p[1])}&current=${WV}&hourly=${WV}&forecast_days=3&wind_speed_unit=ms&timezone=Europe%2FMoscow&timeformat=unixtime`;
export const packGrid = a => ({
  time: a[0].hourly.time,
  s: a.map(x => x.hourly.wind_speed_10m), d: a.map(x => x.hourly.wind_direction_10m), g: a.map(x => x.hourly.wind_gusts_10m),
  cur: !a.every(x => x.current) ? null : { t: a[0].current.time, s: a.map(x => x.current.wind_speed_10m), d: a.map(x => x.current.wind_direction_10m), g: a.map(x => x.current.wind_gusts_10m) },
});

const mY = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
const toXY = (lat, lon) => [(lon - BOX.W) / (BOX.E - BOX.W), (mY(BOX.N) - mY(lat)) / (mY(BOX.N) - mY(BOX.S))];
const toLL = (x, y) => { const m = mY(BOX.N) - y * (mY(BOX.N) - mY(BOX.S)); return [(2 * Math.atan(Math.exp(m)) - Math.PI / 2) * 180 / Math.PI, BOX.W + x * (BOX.E - BOX.W)]; };
const km = (a, b) => { const dy = (b[0] - a[0]) * 111.2, dx = (b[1] - a[1]) * 111.32 * Math.cos(a[0] * Math.PI / 180); return { km: Math.hypot(dx, dy), brg: norm(Math.atan2(dx, dy) * 180 / Math.PI) }; };
const pos = (lat, lon) => { const [x, y] = toXY(lat, lon); return `left:${(x * 100).toFixed(2)}%;top:${(y * 100).toFixed(2)}%`; };
const COL = ['#8df5b0', '#ffd34d', '#ff6b5e'];
const lvl = (g, lim) => g > lim ? 2 : g > lim * 0.8 ? 1 : 0;
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const $ = s => document.querySelector(s);

// A: доступ к общему состоянию { grid, aircraft, runway, limit, cellLevel(t), icon, esc, now }
export function createMap(A) {
  const M = { k: 0, pt: null, play: null, fs: false };
  let anim = null;
  const G = () => A.grid();
  // Часы, для которых сетка действительно есть. Первый пункт это «сейчас».
  const times = () => { const g = G(), n = A.now(); return g ? g.time.map((t, i) => [t, i]).filter(([t, i]) => t > n && ok(g.s[0][i]) && ok(g.d[0][i])).slice(0, 47) : []; };
  const hourIdx = () => { const g = G(), n = A.now(); return g.time.findIndex(t => t <= n && n < t + 3600); };
  const fresh = () => ok(G().cur?.t) && A.now() - G().cur.t < 5400;
  const whole = g => ['s', 'd', 'g'].every(k => g[k]?.length === GN * GN && g[k].every(Array.isArray));
  const usable = () => !!G()?.time?.length && whole(G()) && (fresh() || hourIdx() >= 0);
  function at(k) {
    const g = G(), tt = times();
    if (k > 0 && tt[k - 1]) return { t: tt[k - 1][0], i: tt[k - 1][1] };
    return fresh() ? { t: g.cur.t, i: -1 } : { t: g.time[hourIdx()], i: hourIdx() };
  }
  function field(k) {
    const g = G(), { i } = at(k), f = { u: [], v: [], g: [] };
    for (let p = 0; p < GN * GN; p++) {
      const num = x => ok(x) ? x : NaN; // пропуск не должен стать штилем
      const s = num(i < 0 ? g.cur.s[p] : g.s[p][i]), d = num(i < 0 ? g.cur.d[p] : g.d[p][i]) * Math.PI / 180, q = num(i < 0 ? g.cur.g[p] : g.g[p][i + 1]);
      f.u.push(-s * Math.sin(d)); f.v.push(-s * Math.cos(d)); f.g.push(Math.max(q, s));
    }
    return f;
  }
  function sample(f, x, y) {
    const cx = Math.min(Math.max(x, 0), 1) * (GN - 1), cy = (1 - Math.min(Math.max(y, 0), 1)) * (GN - 1);
    const j = Math.min(Math.floor(cx), GN - 2), i = Math.min(Math.floor(cy), GN - 2), tx = cx - j, ty = cy - i, e = (a, r, c) => a[r * GN + c];
    const bl = a => (e(a, i, j) * (1 - tx) + e(a, i, j + 1) * tx) * (1 - ty) + (e(a, i + 1, j) * (1 - tx) + e(a, i + 1, j + 1) * tx) * ty;
    const u = bl(f.u), v = bl(f.v);
    return { u, v, g: bl(f.g), s: Math.hypot(u, v), dir: norm(Math.atan2(-u, -v) * 180 / Math.PI) };
  }

  function stop() { if (anim) { cancelAnimationFrame(anim.raf); anim.ro.disconnect(); anim = null; } }
  function start() {
    stop();
    const box = $('#map'); if (!box || !usable()) return;
    const cv = box.querySelector('canvas'), c = cv.getContext('2d'), a = anim = { f: field(M.k), raf: 0, parts: [], W: 0, H: 0 };
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const spawn = p => { p.x = Math.random(); p.y = Math.random(); p.age = 0; p.life = 90 + Math.random() * 110 | 0; return p; };
    const still = () => {
      c.clearRect(0, 0, a.W, a.H); const n = 8, lim = A.limit();
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x = (j + .5) / n, y = (i + .5) / n, s = sample(a.f, x, y), L = 10 + Math.min(s.s, 15) * 1.6;
        c.save(); c.translate(x * a.W, y * a.H); c.rotate((s.dir + 180) * Math.PI / 180); c.strokeStyle = COL[lvl(s.g, lim)]; c.lineWidth = 2;
        c.beginPath(); c.moveTo(0, L / 2); c.lineTo(0, -L / 2); c.moveTo(-4, -L / 2 + 5); c.lineTo(0, -L / 2); c.lineTo(4, -L / 2 + 5); c.stroke(); c.restore();
      }
    };
    const size = () => {
      a.W = box.clientWidth; a.H = box.clientHeight; cv.width = a.W * dpr; cv.height = a.H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
      a.parts = Array.from({ length: Math.min(650, Math.round(a.W * a.H / 750)) }, () => { const p = spawn({}); p.age = Math.random() * p.life | 0; return p; });
      if (RM.matches) still();
    };
    a.redraw = () => { if (RM.matches) still(); };
    a.ro = new ResizeObserver(size); a.ro.observe(box); size();
    if (RM.matches) return;
    const K = 0.00026, B = [[], [], []];
    let last = 0;
    const tick = ts => {
      if (!box.isConnected) return stop();
      a.raf = requestAnimationFrame(tick);
      if (ts - last < 15) return; // на экранах 90 и 120 Гц скорость частиц та же, что на 60
      last = ts;
      const lim = A.limit();
      c.globalCompositeOperation = 'destination-out'; c.fillStyle = 'rgba(0,0,0,.045)'; c.fillRect(0, 0, a.W, a.H); c.globalCompositeOperation = 'source-over';
      B[0].length = B[1].length = B[2].length = 0;
      for (const p of a.parts) {
        const s = sample(a.f, p.x, p.y), nx = p.x + s.u * K, ny = p.y - s.v * K;
        B[lvl(s.g, lim)].push(p.x * a.W, p.y * a.H, nx * a.W, ny * a.H); p.x = nx; p.y = ny;
        if (++p.age > p.life || !(nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1)) spawn(p);
      }
      c.lineWidth = 1.5; c.lineCap = 'round'; c.globalAlpha = .85;
      B.forEach((b, i) => { if (!b.length) return; c.strokeStyle = COL[i]; c.beginPath(); for (let q = 0; q < b.length; q += 4) { c.moveTo(b[q], b[q + 1]); c.lineTo(b[q + 2], b[q + 3]); } c.stroke(); });
      c.globalAlpha = 1;
    };
    a.raf = requestAnimationFrame(tick);
  }

  const label = k => { const { t } = at(k); return k === 0 ? `Сейчас, ${hhmm(t)}` : `${dayName(t, A.now())}, ${hhmm(t)}`; };
  function readout() {
    const p = M.pt || toXY(FIELD.lat, FIELD.lon), s = sample(anim?.f || field(M.k), p[0], p[1]);
    let name = 'Аэродром Серёдка';
    if (M.pt) { const r = km([FIELD.lat, FIELD.lon], toLL(p[0], p[1])); name = r.km < 0.6 ? 'У аэродрома' : `${r1(r.km)} км от аэродрома на ${compass(r.brg)}`; }
    if (!ok(s.s) || !ok(s.g)) return `<p>${name}</p><span></span><span>нет данных на этот час</span>`;
    return `<span style="transform:rotate(${s.dir + 180}deg)">${A.icon('arrow-up')}</span><span><b>${r1(s.s)}</b> <small>м/с, ${pad3(s.dir)}° ${compass(s.dir)}<br>порывы до ${r1(s.g)} м/с, ${['ниже лимита', 'близко к лимиту', 'выше лимита'][lvl(s.g, A.limit())]}</small></span>
      <p><span>${name}${M.pt ? '' : '. Нажмите на карту, чтобы узнать ветер в другой точке.'}</span>${M.pt ? '<button class="lnk" type="button" id="map-reset">К аэродрому</button>' : ''}</p>`;
  }
  function view() {
    if (!usable()) return null;
    const tt = times(), hdg = A.runway(), p = M.pt || toXY(FIELD.lat, FIELD.lon);
    M.k = Math.min(M.k, tt.length);
    return `<div class="mapw${M.fs ? ' fs' : ''}" id="mapw">
      <div class="map" id="map" tabindex="0" role="application" aria-label="Карта ветра 20 на 20 километров вокруг аэродрома. Стрелки клавиатуры двигают точку замера.">
        <img src="img/map-20km.webp" srcset="img/map-20km-sm.webp 800w, img/map-20km.webp 1600w" sizes="(min-width:900px) 620px, 100vw" alt="" width="1600" height="1600" decoding="async">
        <canvas></canvas>
        <span class="lbl" style="${pos(58.075, 28.035)}">Псковское<br>озеро</span>
        <span class="mk wpt" style="${pos(WATER.lat, WATER.lon)}">${A.icon('waves')}</span>
        <span class="mk fld" style="${pos(FIELD.lat, FIELD.lon)}"><span class="rwy" style="transform:rotate(${hdg}deg)"></span><b>Серёдка</b></span>
        <span class="mk sel" id="map-sel" style="left:${p[0] * 100}%;top:${p[1] * 100}%" ${M.pt ? '' : 'hidden'}></span>
        <span class="north" aria-hidden="true">${A.icon('arrow-up')}С</span><span class="scale" aria-hidden="true"><span>5 км</span></span>
        <button class="fsb" type="button" id="map-fs" aria-label="${M.fs ? 'Свернуть карту' : 'Карта во весь экран'}">${A.icon(M.fs ? 'corners-in' : 'corners-out')}</button>
      </div>
      <div>
        <div class="tc"><button class="btn" type="button" id="map-play" aria-label="${M.play ? 'Пауза' : 'Проиграть прогноз'}">${A.icon(M.play ? 'pause' : 'play')}</button>
          <div><output id="map-t">${label(M.k)}</output><input type="range" id="map-k" min="0" max="${tt.length}" value="${M.k}" aria-label="Час прогноза" aria-valuetext="${label(M.k)}">
            <div class="tl" aria-hidden="true">${[at(0).t, ...tt.map(x => x[0])].map(t => `<i class="c${A.cellLevel(t)}"></i>`).join('')}</div></div></div>
        <div class="ro" id="map-ro" aria-live="polite">${readout()}</div>
        <div class="more"><div class="key"><span><i style="background:#14935c"></i>порывы ниже 80% лимита</span><span><i style="background:#f2ac0a"></i>80-100%</span><span><i style="background:#cf2a2c"></i>выше ${A.limit()} м/с</span></div>
          <p class="note" style="margin-top:12px">Лимит взят у аппарата «${A.esc(A.aircraft())}». Полоса под ползунком показывает оценку каждого часа для вылета. Сетка модели 5×5 точек, между ними значения сглажены, мелкие вихри не видны.</p>
          <p class="note" style="margin-top:8px">Снимок: Sentinel-2 cloudless 2020, s2maps.eu, EOX IT Services GmbH (содержит изменённые данные Copernicus Sentinel 2020).</p></div>
      </div></div>`;
  }
  function setK(k) {
    M.k = k; if (anim) { anim.f = field(k); anim.redraw(); }
    const o = $('#map-t'), r = $('#map-k'), ro = $('#map-ro');
    if (o) o.textContent = label(k); if (r) { r.value = k; r.setAttribute('aria-valuetext', label(k)); } if (ro) ro.innerHTML = readout();
  }
  function play(force) {
    const on = force ?? !M.play; clearInterval(M.play); M.play = null;
    if (on) M.play = setInterval(() => { if (!document.hidden) setK(M.k >= times().length ? 0 : M.k + 1); }, 900);
    const b = $('#map-play'); if (b) { b.innerHTML = A.icon(on ? 'pause' : 'play'); b.setAttribute('aria-label', on ? 'Пауза' : 'Проиграть прогноз'); }
  }
  function full(on) {
    if (on === M.fs) return;
    M.fs = on; $('#mapw')?.classList.toggle('fs', on); document.documentElement.classList.toggle('lock', on);
    const b = $('#map-fs'), de = document.documentElement; if (b) { b.innerHTML = A.icon(on ? 'corners-in' : 'corners-out'); b.setAttribute('aria-label', on ? 'Свернуть карту' : 'Карта во весь экран'); }
    if (on && !document.fullscreenElement) de.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  function point(x, y) {
    M.pt = [Math.min(Math.max(x, 0), 1), Math.min(Math.max(y, 0), 1)];
    const s = $('#map-sel'); s.hidden = false; s.style.left = M.pt[0] * 100 + '%'; s.style.top = M.pt[1] * 100 + '%'; $('#map-ro').innerHTML = readout();
  }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) full(false); });
  document.addEventListener('input', e => { if (e.target.id === 'map-k') { play(false); setK(+e.target.value); } });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && M.fs) return full(false);
    if (e.target.id !== 'map') return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return;
    e.preventDefault(); const p = M.pt || toXY(FIELD.lat, FIELD.lon); point(p[0] + d[0] * .025, p[1] + d[1] * .025);
  });
  document.addEventListener('click', e => {
    if (e.target.closest('#map-play')) return play();
    if (e.target.closest('#map-fs')) return full(!M.fs);
    if (e.target.closest('#map-reset')) { M.pt = null; $('#map-sel').hidden = true; $('#map-ro').innerHTML = readout(); return; }
    const m = e.target.closest('#map'); if (!m) return;
    const r = m.getBoundingClientRect(); point((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  });
  return { view, start, leave() { stop(); play(false); full(false); } };
}
