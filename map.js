// Карта ветра 36×36 км на весь экран: снимок, частицы по сетке 5×5 точек модели, сдвиг и масштаб.
import { FIELD, WATER, norm, compass, ok, r1, pad3, hhmm, dayName } from './core.js';

export const BOX = { N: 58.25187, S: 57.92813, W: 27.8641, E: 28.4759 };
export const GN = 5;
const KM = 36, WV = 'wind_speed_10m,wind_direction_10m,wind_gusts_10m';
const pts = [];
for (let i = 0; i < GN; i++) for (let j = 0; j < GN; j++)
  pts.push([+(BOX.S + (BOX.N - BOX.S) * i / (GN - 1)).toFixed(4), +(BOX.W + (BOX.E - BOX.W) * j / (GN - 1)).toFixed(4)]);
export const gridUrl = () => `https://api.open-meteo.com/v1/forecast?latitude=${pts.map(p => p[0])}&longitude=${pts.map(p => p[1])}&current=${WV}&hourly=${WV}&forecast_days=3&wind_speed_unit=ms&timezone=Europe%2FMoscow&timeformat=unixtime`;
export const packGrid = a => ({
  box: KM, time: a[0].hourly.time,
  s: a.map(x => x.hourly.wind_speed_10m), d: a.map(x => x.hourly.wind_direction_10m), g: a.map(x => x.hourly.wind_gusts_10m),
  cur: !a.every(x => x.current) ? null : { t: a[0].current.time, s: a.map(x => x.current.wind_speed_10m), d: a.map(x => x.current.wind_direction_10m), g: a.map(x => x.current.wind_gusts_10m) },
});
export const goodGrid = g => g?.box === KM && g.time?.length > 0 && ['s', 'd', 'g'].every(k => g[k]?.length === GN * GN && g[k].every(Array.isArray));

const mY = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
const toXY = (lat, lon) => [(lon - BOX.W) / (BOX.E - BOX.W), (mY(BOX.N) - mY(lat)) / (mY(BOX.N) - mY(BOX.S))];
const toLL = (x, y) => { const m = mY(BOX.N) - y * (mY(BOX.N) - mY(BOX.S)); return [(2 * Math.atan(Math.exp(m)) - Math.PI / 2) * 180 / Math.PI, BOX.W + x * (BOX.E - BOX.W)]; };
const km = (a, b) => { const dy = (b[0] - a[0]) * 111.2, dx = (b[1] - a[1]) * 111.32 * Math.cos(a[0] * Math.PI / 180); return { km: Math.hypot(dx, dy), brg: norm(Math.atan2(dx, dy) * 180 / Math.PI) }; };
const pos = (lat, lon) => { const [x, y] = toXY(lat, lon); return `left:${(x * 100).toFixed(2)}%;top:${(y * 100).toFixed(2)}%`; };
const PLACES = [['Серёдка', 58.1625, 28.1908], ['Гверздонь', 58.1123, 28.3738], ['Верхолино', 58.0187, 28.2576], ['Ершово', 57.9418, 28.2199]];
const WATERS = [['Псковское<br>озеро', 58.074, 28.02], ['Псковское<br>озеро', 58.125, 27.955], ['Талабские<br>острова', 57.985, 28.045]];
const COL = ['#c4ffd9', '#ffd34d', '#ff7a6b', '#b9c4d0']; // последний: порывов в прогнозе нет
const lvl = (g, lim) => !ok(g) ? 3 : g > lim ? 2 : g > lim * 0.8 ? 1 : 0;
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const $ = s => document.querySelector(s);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

// A: доступ к общему состоянию { grid, aircraft, runway, limit, cellLevel(t), icon, esc, now }
export function createMap(A) {
  const home = toXY(FIELD.lat, FIELD.lon);
  const M = { k: 0, pt: null, play: null, fs: false, z: 1, c: [.5, home[1]] };
  let anim = null, W = 0, H = 0;
  const G = () => A.grid();
  // Часы, для которых сетка действительно есть. Первый пункт это «сейчас».
  const times = () => { const g = G(), n = A.now(); return g ? g.time.map((t, i) => [t, i]).filter(([t, i]) => t > n && ok(g.s[0][i]) && ok(g.d[0][i]) && ok(g.g[0][i + 1])).slice(0, 47) : []; };
  const hourIdx = () => { const g = G(), n = A.now(); return g.time.findIndex(t => t <= n && n < t + 3600); };
  const fresh = () => ok(G().cur?.t) && A.now() - G().cur.t < 5400;
  const usable = () => goodGrid(G()) && (fresh() || hourIdx() >= 0);
  function at(k) {
    const g = G(), tt = times();
    if (k > 0 && tt[k - 1]) return { t: tt[k - 1][0], i: tt[k - 1][1] };
    return fresh() ? { t: g.cur.t, i: -1 } : { t: g.time[hourIdx()], i: hourIdx() };
  }
  function field(k) {
    const g = G(), { i } = at(k), f = { u: [], v: [], g: [] }, num = x => ok(x) ? x : NaN; // пропуск не должен стать штилем
    for (let p = 0; p < GN * GN; p++) {
      const s = num(i < 0 ? g.cur.s[p] : g.s[p][i]), d = num(i < 0 ? g.cur.d[p] : g.d[p][i]) * Math.PI / 180, q = num(i < 0 ? g.cur.g[p] : g.g[p][i + 1]);
      f.u.push(-s * Math.sin(d)); f.v.push(-s * Math.cos(d)); f.g.push(Math.max(q, s));
    }
    return f;
  }
  function sample(f, x, y) {
    const cx = clamp(x, 0, 1) * (GN - 1), cy = (1 - clamp(y, 0, 1)) * (GN - 1);
    const j = Math.min(Math.floor(cx), GN - 2), i = Math.min(Math.floor(cy), GN - 2), tx = cx - j, ty = cy - i, e = (a, r, c) => a[r * GN + c];
    const bl = a => (e(a, i, j) * (1 - tx) + e(a, i, j + 1) * tx) * (1 - ty) + (e(a, i + 1, j) * (1 - tx) + e(a, i + 1, j + 1) * tx) * ty;
    const u = bl(f.u), v = bl(f.v);
    return { u, v, g: bl(f.g), s: Math.hypot(u, v), dir: norm(Math.atan2(-u, -v) * 180 / Math.PI) };
  }

  // ---------- камера: снимок всегда закрывает экран целиком ----------
  const size = () => Math.max(W, H) * M.z;
  const org = () => [W / 2 - M.c[0] * size(), H / 2 - M.c[1] * size()];
  function cam() {
    const st = $('#map-st'); if (!st || !W || !H) return;
    const s = size(), hx = W / 2 / s, hy = H / 2 / s;
    M.c = [clamp(M.c[0], hx, 1 - hx), clamp(M.c[1], hy, 1 - hy)];
    const [ox, oy] = org();
    for (const q of [st, $('#map-mk')]) { q.style.width = q.style.height = s + 'px'; q.style.transform = `translate(${ox}px,${oy}px)`; }
    const step = [10, 5, 2, 1].find(q => q / KM * s <= 130) || 1; $('#map-sc').style.width = step / KM * s + 'px'; $('#map-sc').firstChild.textContent = step + ' км';
    $('#map-in').disabled = M.z >= 5; $('#map-out').disabled = M.z <= 1;
    anim?.clear();
  }
  // масштаб вокруг точки экрана (px, py)
  function zoom(z, px = W / 2, py = H / 2) {
    const [ox, oy] = org(), s0 = size(), mx = (px - ox) / s0, my = (py - oy) / s0;
    M.z = clamp(z, 1, 5); const s = size(); M.c = [mx + (W / 2 - px) / s, my + (H / 2 - py) / s]; cam();
  }

  function stop() { if (anim) { cancelAnimationFrame(anim.raf); anim.ro.disconnect(); anim = null; } }
  function start() {
    stop();
    const box = $('#map'); if (!box || !usable()) return;
    const cv = box.querySelector('canvas'), c = cv.getContext('2d'), a = anim = { f: field(M.k), raf: 0, parts: [] };
    const dpr = Math.min(devicePixelRatio || 1, 2);
    // частицы живут в пикселях экрана, поэтому при любом масштабе скорость спокойная
    const spawn = p => { p.x = Math.random() * W; p.y = Math.random() * H; p.age = 0; p.life = 110 + Math.random() * 130 | 0; return p; };
    const look = (x, y) => { const [ox, oy] = org(), s = size(); return sample(a.f, (x - ox) / s, (y - oy) / s); };
    const still = () => {
      c.clearRect(0, 0, W, H); const g = 64, lim = A.limit();
      for (let y = g / 2; y < H; y += g) for (let x = g / 2; x < W; x += g) {
        const s = look(x, y), L = 12 + Math.min(s.s, 15) * 1.6; if (!ok(s.s)) continue;
        c.save(); c.translate(x, y); c.rotate((s.dir + 180) * Math.PI / 180); c.strokeStyle = COL[lvl(s.g, lim)]; c.lineWidth = 2;
        c.beginPath(); c.moveTo(0, L / 2); c.lineTo(0, -L / 2); c.moveTo(-4, -L / 2 + 5); c.lineTo(0, -L / 2); c.lineTo(4, -L / 2 + 5); c.stroke(); c.restore();
      }
    };
    const fit = () => {
      W = box.clientWidth; H = box.clientHeight; if (!W || !H) return;
      cv.width = W * dpr; cv.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
      a.parts = Array.from({ length: Math.min(900, Math.round(W * H / 900)) }, () => { const p = spawn({}); p.age = Math.random() * p.life | 0; return p; });
      cam(); if (RM.matches) still();
    };
    a.clear = () => { c.clearRect(0, 0, W, H); if (RM.matches) still(); };
    a.redraw = () => { if (RM.matches) still(); };
    a.ro = new ResizeObserver(fit); a.ro.observe(box); fit();
    if (RM.matches) return;
    const B = [[], [], [], []];
    let last = 0;
    const tick = ts => {
      if (!box.isConnected) return stop();
      a.raf = requestAnimationFrame(tick);
      if (ts - last < 15) return; // на экранах 90 и 120 Гц скорость частиц та же, что на 60
      last = ts;
      const lim = A.limit(), K = 0.1;
      c.globalCompositeOperation = 'destination-out'; c.fillStyle = 'rgba(0,0,0,.035)'; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over';
      B.forEach(b => { b.length = 0; });
      for (const p of a.parts) {
        const s = look(p.x, p.y), nx = p.x + s.u * K, ny = p.y - s.v * K;
        B[lvl(s.g, lim)].push(p.x, p.y, nx, ny); p.x = nx; p.y = ny;
        if (++p.age > p.life || !(nx >= 0 && nx <= W && ny >= 0 && ny <= H)) spawn(p);
      }
      c.lineWidth = 1.6; c.lineCap = 'round'; c.globalAlpha = .8;
      B.forEach((b, i) => { if (!b.length) return; c.strokeStyle = COL[i]; c.beginPath(); for (let q = 0; q < b.length; q += 4) { c.moveTo(b[q], b[q + 1]); c.lineTo(b[q + 2], b[q + 3]); } c.stroke(); });
      c.globalAlpha = 1;
    };
    a.raf = requestAnimationFrame(tick);
  }

  const label = k => { const { t } = at(k); return k === 0 ? `Сейчас, ${hhmm(t)}` : `${dayName(t, A.now())}, ${hhmm(t)}`; };
  function readout() {
    const p = M.pt || home, s = sample(anim?.f || field(M.k), p[0], p[1]);
    let name = 'Аэродром Серёдка';
    if (M.pt) { const r = km([FIELD.lat, FIELD.lon], toLL(p[0], p[1])); name = r.km < 0.6 ? 'У аэродрома' : `${r1(r.km)} км от аэродрома на ${compass(r.brg)}`; }
    const back = M.pt ? '<button class="lnk" type="button" id="map-reset">К аэродрому</button>' : '';
    if (!ok(s.s) || !ok(s.g)) return `<p><span>${name}: нет данных на этот час</span>${back}</p>`;
    const l = lvl(s.g, A.limit());
    return `<p><span>${name}</span>${back}</p><span class="wa" style="transform:rotate(${s.dir + 180}deg)">${A.icon('arrow-up')}</span><b>${r1(s.s)}<small> м/с</small></b>
      <span class="wt">${pad3(s.dir)}° ${compass(s.dir)}<br><span class="l${l}">порывы ${r1(s.g)}, ${['ниже лимита', 'близко к лимиту', 'выше лимита'][l]}</span></span>`;
  }
  const bar = () => [at(0).t, ...times().map(x => x[0])].map(t => `<i class="c${A.cellLevel(t)}"></i>`).join('');
  // выбранный час держится за время, а не за место на ползунке: со сменой часа и прогноза список сдвигается
  const keep = () => M.k ? times().findIndex(x => x[0] === M.t) + 1 : 0;
  // пришёл новый прогноз, а карта открыта: обновить ветер и подписи, не трогая сдвиг и масштаб
  function update() {
    if (!usable()) return false; // прогноз кончился: экран сменится на «нет данных»
    $('#map-k').max = times().length; $('.mapw .tl').innerHTML = bar(); setK(keep()); return true;
  }
  function view() {
    if (!usable()) return null;
    const hdg = A.runway(), tt = times(), p = M.pt || home, btn = (id, n, l) => `<button type="button" id="${id}" aria-label="${l}">${A.icon(n)}</button>`;
    M.k = keep();
    return `<h2 class="sr">Карта ветра</h2><div class="mapw${M.fs ? ' fs' : ''}" id="mapw">
      <div class="map" id="map" tabindex="0" role="application" aria-label="Карта ветра 36 на 36 километров вокруг аэродрома. Стрелки двигают точку замера, плюс и минус меняют масштаб.">
        <div class="stg" id="map-st"><img src="img/map-36km.webp" srcset="img/map-36km-sm.webp 1400w, img/map-36km.webp 2800w" sizes="max(100vw,100vh)" alt="" width="2800" height="2800" decoding="async" draggable="false"></div>
        <canvas></canvas>
        <div class="stg" id="map-mk">${WATERS.map(([n, a, b]) => `<span class="lbl wat" style="${pos(a, b)}">${n}</span>`).join('')}${PLACES.map(([n, a, b]) => `<span class="lbl" style="${pos(a, b)}">${n}</span>`).join('')}
          <span class="mk wpt" style="${pos(WATER.lat, WATER.lon)}">${A.icon('waves')}</span>
          <span class="mk fld" style="${pos(FIELD.lat, FIELD.lon)}"><span class="rwy" style="transform:rotate(${hdg}deg)"></span><b>ULOR</b></span>
          <span class="mk sel" id="map-sel" style="left:${p[0] * 100}%;top:${p[1] * 100}%" ${M.pt ? '' : 'hidden'}></span></div>
      </div>
      <div class="mt"><span class="north" aria-hidden="true">${A.icon('arrow-up')}С</span><span class="scale" id="map-sc" aria-hidden="true"><span>5 км</span></span></div>
      <div class="mb">${btn('map-fs', M.fs ? 'corners-in' : 'corners-out', M.fs ? 'Свернуть карту' : 'Карта во весь экран')}${btn('map-in', 'plus', 'Приблизить')}${btn('map-out', 'minus', 'Отдалить')}${btn('map-home', 'crosshair', 'К аэродрому, исходный масштаб')}${btn('map-i', 'info', 'О карте')}</div>
      <div class="mp"><div class="ro" id="map-ro" aria-live="polite">${readout()}</div>
        <div class="tc"><button class="pl" type="button" id="map-play" aria-label="${M.play ? 'Пауза' : 'Проиграть прогноз'}">${A.icon(M.play ? 'pause' : 'play')}</button>
          <div><output id="map-t">${label(M.k)}</output><input type="range" id="map-k" min="0" max="${tt.length}" value="${M.k}" aria-label="Час прогноза" aria-valuetext="${label(M.k)}">
            <div class="tl" aria-hidden="true">${bar()}</div></div></div>
        <div class="mi" id="map-info" hidden><p>Нажмите на карту, чтобы узнать ветер в точке. Цвет линий: порывы <span class="l0">ниже 80% лимита</span>, <span class="l1">80-100%</span>, <span class="l2">выше ${String(A.limit()).replace('.', ',')} м/с</span>. Лимит взят у аппарата «${A.esc(A.aircraft())}».</p>
          <p>Полоса под ползунком показывает оценку каждого часа для вылета. Сетка модели 5×5 точек, между ними значения сглажены, мелкие вихри не видны.</p>
          <p>Снимок: Sentinel-2 cloudless 2020, s2maps.eu, EOX IT Services GmbH (содержит изменённые данные Copernicus Sentinel 2020). Контур озера и названия: участники OpenStreetMap.</p></div></div></div>`;
  }
  function setK(k) {
    if (!usable()) return;
    M.k = k; M.t = k ? times()[k - 1]?.[0] : 0; if (anim) { anim.f = field(k); anim.redraw(); }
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
    M.pt = [clamp(x, 0, 1), clamp(y, 0, 1)];
    const s = $('#map-sel'); s.hidden = false; s.style.left = M.pt[0] * 100 + '%'; s.style.top = M.pt[1] * 100 + '%'; $('#map-ro').innerHTML = readout();
  }

  // ---------- жесты: один палец двигает, два масштабируют, короткое касание ставит точку ----------
  const touch = new Map(); let g0 = null, moved = false;
  const rel = e => { const r = $('#map').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const grab = () => { const p = [...touch.values()]; g0 = p.length ? { p: p.map(q => [...q]), z: M.z, c: [...M.c] } : null; };
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#map') || e.button) return; if (!touch.size) moved = false; touch.set(e.pointerId, rel(e)); $('#map').setPointerCapture(e.pointerId); grab(); });
  document.addEventListener('pointermove', e => {
    if (!touch.has(e.pointerId) || !g0 || !$('#map')) return;
    touch.set(e.pointerId, rel(e)); const p = [...touch.values()], a = g0.p, mid = q => q.length > 1 ? [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2] : q[0], m0 = mid(a), m1 = mid(p);
    if (!moved && p.length < 2 && Math.hypot(m1[0] - m0[0], m1[1] - m0[1]) < 7) return;
    const d = q => q.length > 1 ? Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]) || 1 : 1, s0 = Math.max(W, H) * g0.z;
    moved = true; M.z = clamp(g0.z * d(p) / d(a), 1, 5); const s = size();
    // точка снимка под пальцами остаётся под ними; край проверяется один раз, уже после сдвига
    M.c = [g0.c[0] + (m0[0] - W / 2) / s0 - (m1[0] - W / 2) / s, g0.c[1] + (m0[1] - H / 2) / s0 - (m1[1] - H / 2) / s]; cam();
  });
  const drop = e => {
    if (!touch.delete(e.pointerId)) return;
    if (!moved && e.type === 'pointerup' && !touch.size && $('#map')) { const [x, y] = rel(e), [ox, oy] = org(), s = size(); point((x - ox) / s, (y - oy) / s); }
    grab();
  };
  document.addEventListener('pointerup', drop); document.addEventListener('pointercancel', drop);
  document.addEventListener('wheel', e => { if (!e.target.closest?.('#map')) return; e.preventDefault(); const [x, y] = rel(e); zoom(M.z * Math.exp(-e.deltaY * 0.0015), x, y); if (touch.size) grab(); }, { passive: false });

  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) full(false); });
  document.addEventListener('input', e => { if (e.target.id === 'map-k') { play(false); setK(+e.target.value); } });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && M.fs) return full(false);
    if (e.target.id !== 'map') return;
    if (e.key === '+' || e.key === '=') return zoom(M.z * 1.4);
    if (e.key === '-') return zoom(M.z / 1.4);
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return;
    e.preventDefault(); const p = M.pt || home, s = .02 / M.z; point(p[0] + d[0] * s, p[1] + d[1] * s);
    const z = size(), [ox, oy] = org(), x = M.pt[0] * z + ox, y = M.pt[1] * z + oy; // точка ушла за край: карта идёт за ней
    if (x < 40 || y < 40 || x > W - 40 || y > H - 40) { M.c = [...M.pt]; cam(); }
  });
  const CLICK = {
    'map-play': () => play(), 'map-fs': () => full(!M.fs), 'map-in': () => zoom(M.z * 1.5), 'map-out': () => zoom(M.z / 1.5),
    'map-home': () => { M.z = 1; M.c = [.5, home[1]]; cam(); }, 'map-reset': () => { M.pt = null; $('#map-sel').hidden = true; $('#map-ro').innerHTML = readout(); },
    'map-i': b => { const i = $('#map-info'); i.hidden = !i.hidden; b.setAttribute('aria-expanded', !i.hidden); },
  };
  document.addEventListener('click', e => { const b = e.target.closest('button'); if (b) CLICK[b.id]?.(b); });
  return { view, start, update, leave() { stop(); play(false); full(false); touch.clear(); g0 = null; } };
}
