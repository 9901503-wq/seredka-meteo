{
'use strict';
// ---------- константы и настройки ----------
const FIELD = { lat: 58.1416, lon: 28.2037 };
const WATER = { lat: 58.03, lon: 28.1 };
const KEY = 'seredka-meteo-v1';
const DEFAULTS = {
  decl: 10.7,
  runways: [{ name: 'Асфальт', hdg: 20 }],
  aircraft: [
    { name: 'Л-145 (амфибия)', cross: 6, wind: 12, water: 8 },
    { name: 'Аэропракт A-22LS', cross: 6, wind: 12 },
    { name: 'Аэропракт A-22-912', cross: 6, wind: 12 },
    { name: 'Savanna', cross: 6, wind: 12 },
    { name: 'CH-650', cross: 6, wind: 12 },
    { name: 'Борей', cross: 5, wind: 10 },
    { name: 'TL-232 Condor', cross: 6, wind: 12 },
    { name: 'Автожир MTO-Sport 914', cross: 8, wind: 14 },
    { name: 'Автожир Nordman Sky', cross: 8, wind: 14 },
  ],
  sel: 0,
};
const clone = o => JSON.parse(JSON.stringify(o));
let S;
try { S = JSON.parse(localStorage.getItem(KEY)) || null; } catch { S = null; }
if (!S || !Array.isArray(S.aircraft) || !Array.isArray(S.runways)) S = clone(DEFAULTS);
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

// ---------- утилиты ----------
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r1 = v => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',');
const r0 = v => Math.round(v);
const pad = n => String(n).padStart(2, '0');
const pad3 = n => String(Math.round(n) % 360).padStart(3, '0');
const TZ = { timeZone: 'Europe/Moscow' };
const hhmm = t => new Date(t * 1000).toLocaleTimeString('ru-RU', { ...TZ, hour: '2-digit', minute: '2-digit' });
const hh = t => new Date(t * 1000).toLocaleTimeString('ru-RU', { ...TZ, hour: '2-digit' });
const dayKey = t => new Date(t * 1000).toLocaleDateString('ru-RU', TZ);
const dayShort = t => new Date(t * 1000).toLocaleDateString('ru-RU', { ...TZ, weekday: 'short' });
const dayLong = t => {
  const k = dayKey(t), now = Date.now() / 1000;
  if (k === dayKey(now)) return 'Сегодня';
  if (k === dayKey(now + 86400)) return 'Завтра';
  return new Date(t * 1000).toLocaleDateString('ru-RU', { ...TZ, weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase());
};
const norm = a => ((a % 360) + 360) % 360;
const magNum = h => pad(Math.round(norm(h - S.decl) / 10) || 36);
const rwyName = h => `${magNum(h)}/${magNum(h + 180)}`;
const COMPASS = ['С', 'ССВ', 'СВ', 'ВСВ', 'В', 'ВЮВ', 'ЮВ', 'ЮЮВ', 'Ю', 'ЮЮЗ', 'ЮЗ', 'ЗЮЗ', 'З', 'ЗСЗ', 'СЗ', 'ССЗ'];
const compass = d => COMPASS[Math.round(norm(d) / 22.5) % 16];
const WMO = c => c == null ? 'нет данных' : c === 0 ? 'Ясно' : c <= 1 ? 'Малооблачно' : c === 2 ? 'Переменная облачность' : c === 3 ? 'Пасмурно'
  : c <= 48 ? 'Туман' : c <= 55 ? 'Морось' : c <= 57 ? 'Ледяная морось' : c <= 65 ? 'Дождь' : c <= 67 ? 'Ледяной дождь'
  : c <= 77 ? 'Снег' : c <= 82 ? 'Ливень' : c <= 86 ? 'Снегопад' : c === 95 ? 'Гроза' : 'Гроза с градом';
const WMO_ICON = c => c == null ? 'cloud' : c <= 1 ? 'sun' : c <= 3 ? 'cloud' : c <= 48 ? 'cloud-fog' : c <= 67 ? 'cloud-rain' : c <= 86 ? 'cloud-snow' : 'cloud-lightning';
const icon = (n, extra = '') => `<i class="ph ph-${n}" aria-hidden="true"${extra}></i>`;

// ---------- расчёты ----------
function bestEnd(wdir, v) {
  let best = null;
  for (const r of S.runways) for (const h of [r.hdg, r.hdg + 180]) {
    const a = (wdir - h) * Math.PI / 180;
    const c = { rw: r, hdg: norm(h), head: v * Math.cos(a), cross: v * Math.sin(a), num: magNum(h) };
    if (!best || Math.abs(c.cross) < Math.abs(best.cross) - 1e-6 || (Math.abs(Math.abs(c.cross) - Math.abs(best.cross)) < 1e-6 && c.head > best.head)) best = c;
  }
  return best;
}
const carb = (T, rh) => (T < -10 || T > 30) ? 0 : rh >= 80 ? 2 : rh >= 60 ? 1 : 0;
const cloudBase = (T, Td, low) => low >= 50 ? Math.max(30, (T - Td) * 125) : null;
function isDark(t, sun) {
  for (let i = 0; i < sun.sunrise.length; i++)
    if (dayKey(sun.sunrise[i]) === dayKey(t)) return t < sun.sunrise[i] - 1200 || t > sun.sunset[i] + 1200;
  return false;
}
// 0 летаем, 1 на грани, 2 не летаем, 3 темно
function verdict(w, ac, opt = {}) {
  const why = []; let lvl = 0;
  const up = (l, s) => { lvl = Math.max(lvl, l); why.push(s); };
  if (opt.dark) { const wx = verdict(w, ac, { ...opt, dark: false }); return { lvl: 3, why: ['тёмное время суток', ...(wx.lvl ? wx.why : [])] }; }
  const lim = opt.water ? (ac.water || ac.wind) : ac.wind;
  if (!opt.water) {
    const e = bestEnd(w.dir, w.spd), cx = Math.abs(e.cross), cg = cx * (w.gust / Math.max(w.spd, 0.1));
    if (cx > ac.cross) up(2, `боковой ${r1(cx)} м/с при лимите ${ac.cross}`);
    else if (cg > ac.cross) up(1, `боковой в порыве ${r1(cg)} м/с`);
    else if (cx > ac.cross * 0.75) up(1, `боковой ${r1(cx)} м/с, близко к лимиту`);
  }
  if (w.gust > lim) up(2, `порывы ${r1(w.gust)} м/с при лимите ${lim}`);
  else if (w.gust > lim * 0.8) up(1, `порывы ${r1(w.gust)} м/с`);
  if (w.code >= 95) up(2, 'гроза');
  else if ([56, 57, 66, 67].includes(w.code)) up(2, 'ледяные осадки');
  else if (w.code >= 45 && w.code <= 48) up(2, 'туман');
  if (w.base != null && w.base < 150) up(2, `облачность около ${r0(w.base / 10) * 10} м`);
  else if (w.base != null && w.base < 300) up(1, `облачность около ${r0(w.base / 10) * 10} м`);
  if (w.vis != null && w.vis < 1500) up(2, `видимость ${r1(w.vis / 1000)} км`);
  else if (w.vis != null && w.vis < 5000) up(1, `видимость ${r1(w.vis / 1000)} км`);
  if (w.prec >= 1) up(1, `осадки ${r1(w.prec)} мм/ч`);
  return { lvl, why: why.length ? why : ['в пределах ограничений'] };
}
const LBL = ['Летаем', 'На грани', 'Не летаем', 'Темно'];
const VICON = ['check-circle', 'warning', 'x-circle', 'moon-stars'];
const pill = v => `<span class="pill v${v.lvl}">${icon(VICON[v.lvl])}${LBL[v.lvl]}</span>`;

function hours(f, n = 48) {
  const h = f.hourly, from = Date.now() / 1000 - 3600, out = [];
  for (let i = 0; i < h.time.length && out.length < n; i++) {
    if (h.time[i] < from) continue;
    const T = h.temperature_2m[i], Td = h.dew_point_2m[i];
    out.push({ t: h.time[i], spd: h.wind_speed_10m[i], dir: h.wind_direction_10m[i], gust: h.wind_gusts_10m[i],
      s80: h.wind_speed_80m[i], d80: h.wind_direction_80m[i], T, Td, rh: h.relative_humidity_2m[i], code: h.weather_code[i],
      prec: h.precipitation[i], pp: h.precipitation_probability[i], vis: h.visibility[i], low: h.cloud_cover_low[i],
      base: cloudBase(T, Td, h.cloud_cover_low[i]) });
  }
  return out;
}
function nowOf(f) {
  const c = f.current;
  return { t: c.time, spd: c.wind_speed_10m, dir: c.wind_direction_10m, gust: c.wind_gusts_10m, T: c.temperature_2m,
    Td: c.dew_point_2m, rh: c.relative_humidity_2m, code: c.weather_code, prec: c.precipitation, vis: c.visibility,
    low: c.cloud_cover_low, p: c.pressure_msl, base: cloudBase(c.temperature_2m, c.dew_point_2m, c.cloud_cover_low) };
}
function windows(hs, ac, sun, water) {
  const days = [];
  for (const h of hs) {
    const k = dayKey(h.t); let d = days.find(x => x.k === k);
    if (!d) days.push(d = { k, t: h.t, list: [] });
    d.list.push({ t: h.t, ok: verdict(h, ac, { dark: isDark(h.t, sun), water }).lvl === 0 });
  }
  return days.map(d => {
    const runs = []; let cur = null;
    for (const x of d.list) { if (x.ok) { if (!cur) cur = { a: x.t, b: x.t }; else cur.b = x.t; } else if (cur) { runs.push(cur); cur = null; } }
    if (cur) runs.push(cur);
    return { t: d.t, runs };
  });
}
const runTxt = r => `${hh(r.a)}:00-${hh(r.b + 3600)}:00`;

// ---------- графика ----------
function diagram(w) {
  const rw = S.runways.map(r => `<g transform="rotate(${r.hdg} 150 150)">
      <rect x="137" y="58" width="26" height="184" rx="4" fill="var(--asph)"/>
      <path d="M150 84v132" stroke="#fff" stroke-width="2" stroke-dasharray="10 9" opacity=".75"/>
      <text x="150" y="236" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">${esc(magNum(r.hdg))}</text>
      <text x="150" y="74" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">${esc(magNum(r.hdg + 180))}</text></g>`).join('');
  const ticks = Array.from({ length: 36 }, (_, i) => `<path d="M150 ${i % 9 ? 20 : 14}V26" stroke="var(--mute)" stroke-width="${i % 9 ? 1 : 2}" transform="rotate(${i * 10} 150 150)"/>`).join('');
  const len = Math.min(72, 24 + w.spd * 6);
  return `<svg class="dia" viewBox="0 0 300 300" role="img" aria-label="Схема полосы: ветер ${r0(w.dir)} градусов, ${r1(w.spd)} метра в секунду">
    <circle cx="150" cy="150" r="134" fill="var(--surface-2)"/>
    ${ticks}
    <text x="150" y="46" text-anchor="middle" font-size="14" font-weight="800" fill="var(--ink)">С</text>
    <text x="258" y="155" text-anchor="middle" font-size="13" fill="var(--mute)">В</text>
    <text x="150" y="266" text-anchor="middle" font-size="13" fill="var(--mute)">Ю</text>
    <text x="42" y="155" text-anchor="middle" font-size="13" fill="var(--mute)">З</text>
    ${rw}
    <g id="arrow" style="transform-origin:150px 150px;transform:rotate(${w.dir}deg)">
      <path d="M150 ${46 + 72 - len}V112" stroke="var(--accent)" stroke-width="9" stroke-linecap="round"/>
      <path d="M134 104L150 130L166 104Z" fill="var(--accent)"/>
    </g>
  </svg>`;
}
// линии серий, пунктир лимита, ночные полосы, полоса оценок по часам
function chart(box, hs, series, limit, lvls, sun, selIdx, onPick) {
  if (!box) return;
  const svg = box.querySelector('svg');
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight; if (!W || !H || !hs.length) return;
    const L = 30, R = 8, T = 10, B = 36, ph = H - T - B, pw = W - L - R;
    const vmax = Math.max(limit * 1.25, ...hs.map(h => Math.max(...series.map(s => s.val(h))))) || 10;
    const top = Math.ceil(vmax / 5) * 5;
    const x = i => L + (hs.length < 2 ? 0 : i * pw / (hs.length - 1)), y = v => T + ph - v / top * ph;
    const step = pw / Math.max(hs.length - 1, 1);
    let g = '';
    hs.forEach((h, i) => { if (isDark(h.t, sun)) g += `<rect x="${x(i) - step / 2}" y="${T}" width="${step + .5}" height="${ph}" fill="var(--night)" opacity=".7"/>`; });
    for (let v = 0; v <= top; v += 5) g += `<path d="M${L} ${y(v)}H${W - R}" stroke="var(--line)" stroke-width="1"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--mute)">${v}</text>`;
    g += `<path d="M${L} ${y(limit)}H${W - R}" stroke="var(--stop)" stroke-width="1.5" stroke-dasharray="5 4"/>`;
    for (const s of series) {
      const d = hs.map((h, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(s.val(h)).toFixed(1)}`).join('');
      if (s.area) g += `<path d="${d}L${x(hs.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z" fill="${s.color}" opacity=".12"/>`;
      g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    const cls = ['var(--go)', 'var(--warn)', 'var(--stop)', 'var(--night-ink)'];
    hs.forEach((h, i) => { g += `<rect x="${x(i) - step / 2}" y="${H - B + 6}" width="${step + .5}" height="6" fill="${cls[lvls[i]]}" opacity="${lvls[i] === 3 ? .35 : 1}"/>`; });
    const every = pw < 420 ? 12 : 6;
    hs.forEach((h, i) => { const hr = +hh(h.t); if (hr % every === 0) g += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="var(--mute)">${hr === 0 ? dayShort(h.t) : hr + ':00'}</text>`; });
    if (selIdx != null && hs[selIdx]) g += `<path d="M${x(selIdx)} ${T}V${H - B + 12}" stroke="var(--ink)" stroke-width="1.5"/>` + series.map(s => `<circle cx="${x(selIdx)}" cy="${y(s.val(hs[selIdx]))}" r="4" fill="${s.color}" stroke="var(--surface)" stroke-width="2"/>`).join('');
    svg.innerHTML = g;
    svg.onpointerdown = svg.onpointermove = e => {
      if (e.type === 'pointermove' && !e.buttons && e.pointerType !== 'mouse') return;
      const rc = svg.getBoundingClientRect(); const i = Math.round((e.clientX - rc.left - L) / step);
      if (i >= 0 && i < hs.length && i !== selIdx && onPick) onPick(i);
    };
  };
  if (box._ro) box._ro.disconnect();
  box._ro = new ResizeObserver(draw); box._ro.observe(box); draw();
}

// ---------- METAR / TAF ----------
const KT = 0.5144;
const CLD = { FEW: 'незначительная', SCT: 'рассеянная', BKN: 'значительная', OVC: 'сплошная', VV: 'вертикальная видимость', CAVOK: 'CAVOK', CLR: 'нет', SKC: 'нет', NSC: 'нет значимой' };
const WX = [['TS', 'гроза'], ['FZ', 'переохлаждённый'], ['SH', 'ливневый'], ['DZ', 'морось'], ['RA', 'дождь'], ['SN', 'снег'], ['SG', 'снежные зёрна'], ['PL', 'ледяная крупа'], ['GR', 'град'], ['GS', 'крупа'], ['BR', 'дымка'], ['FG', 'туман'], ['HZ', 'мгла'], ['BL', 'метель'], ['DR', 'позёмок']];
const wxRu = s => s ? s.split(' ').map(tok => {
  const p = tok.startsWith('-') ? 'слабый ' : tok.startsWith('+') ? 'сильный ' : ''; const rest = tok.replace(/^[-+]/, '');
  const words = WX.filter(([k]) => rest.includes(k)).map(([, v]) => v); return p + (words.join(' ') || tok);
}).join(', ') : '';
const visRu = v => { if (v == null) return 'нет данных'; if (String(v).includes('+')) return '10 км и более'; const n = parseFloat(v); return isNaN(n) ? String(v) : `${r1(n * 1.609)} км`; };
const cloudsRu = cl => (cl || []).map(c => `${CLD[c.cover] || c.cover}${c.base != null ? ' ' + r0(c.base * 0.3048 / 10) * 10 + ' м' : ''}`).join(', ') || 'нет значимой';
function decodeMetar(m) {
  const out = [];
  const wd = m.wdir === 'VRB' ? 'переменный' : `${m.wdir}° (${compass(m.wdir)})`;
  out.push(['wind', `Ветер ${wd}, ${r0((m.wspd || 0) * KT)} м/с${m.wgst ? `, порывы ${r0(m.wgst * KT)} м/с` : ''}`]);
  out.push(['eye', `Видимость ${visRu(m.visib)}`]);
  if (m.wxString) out.push(['cloud-rain', `Явления: ${wxRu(m.wxString)}`]);
  out.push(['cloud', `Облачность: ${cloudsRu(m.clouds)}`]);
  out.push(['thermometer-simple', `Температура ${m.temp}°, точка росы ${m.dewp}°`]);
  out.push(['gauge', `QNH ${m.altim} гПа`]);
  const q = /QFE(\d{3})\/(\d{3,4})/.exec(m.rawOb || ''); if (q) out.push(['gauge', `QFE ${q[1]} мм рт. ст. (${q[2]} гПа), для аэродрома ${m.icaoId}`]);
  return out;
}
function decodeTaf(t) {
  return (t.fcsts || []).map(f => {
    const kind = f.fcstChange ? ({ TEMPO: 'временами', BECMG: 'изменение', FM: 'с этого времени', PROB: 'вероятно' }[f.fcstChange] || f.fcstChange) : 'основной прогноз';
    const bits = [];
    if (f.wspd != null) bits.push(`ветер ${f.wdir === 'VRB' ? 'переменный' : f.wdir + '°'} ${r0(f.wspd * KT)}${f.wgst ? '-' + r0(f.wgst * KT) : ''} м/с`);
    if (f.visib != null) bits.push(`видимость ${visRu(f.visib)}`);
    if (f.wxString) bits.push(wxRu(f.wxString));
    if (f.clouds && f.clouds.length) bits.push(`облачность ${cloudsRu(f.clouds)}`);
    return ['clock', `${hhmm(f.timeFrom)}-${hhmm(f.timeTo)}, ${kind}${f.probability ? ' ' + f.probability + '%' : ''}: ${bits.join(', ') || 'без изменений'}`];
  });
}
const li = ([i, s]) => `<li>${icon(i)}<span>${esc(s)}</span></li>`;
function station(icao, open) {
  const m = (D?.metar || []).find(x => x.icaoId === icao), t = (D?.taf || []).find(x => x.icaoId === icao);
  const name = icao === 'ULOO' ? 'Псков, ULOO' : 'Пулково, ULLI';
  if (!m && !t) return `<details><summary>${name}<small>нет сводок</small>${icon('caret-down')}</summary><p class="note">Сводки по станции пока не получены.</p></details>`;
  const age = m ? Math.max(0, Math.round((Date.now() / 1000 - m.obsTime) / 60)) : null;
  return `<details ${open ? 'open' : ''}><summary>${name}${age != null ? `<small>METAR ${age} мин назад</small>` : ''}${icon('caret-down')}</summary>
    ${m ? `<pre>${esc(m.rawOb)}</pre><ul class="dec">${decodeMetar(m).map(li).join('')}</ul>` : ''}
    ${t ? `<pre>${esc(t.rawTAF)}</pre><ul class="dec">${decodeTaf(t).map(li).join('')}</ul>` : ''}</details>`;
}

// ---------- состояние ----------
let D = null, F = null, Wt = null, mode = 'off', fetchedAt = 0, checkedAt = 0, loading = false, selH = 0, selHW = 0, confirmReset = false;
const VIEWS = ['now', 'map', 'forecast', 'water', 'reports', 'settings'];
const cur = () => { const h = location.hash.slice(1); return VIEWS.includes(h) ? h : 'now'; };
const acSel = () => S.aircraft[S.sel] || S.aircraft[0];

function toast(msg) {
  const t = $('#toast'); t.innerHTML = `${icon('check-circle')}${esc(msg)}`; t.hidden = false;
  clearTimeout(toast.tm); toast.tm = setTimeout(() => { t.hidden = true; }, 2600);
}
function setStatus() {
  const live = $('#live'), upd = $('#upd');
  live.className = 'live' + (mode === 'live' ? '' : mode === 'cached' ? ' cached' : ' off');
  if (loading && !F) { upd.textContent = 'Загрузка'; return; }
  if (mode === 'off') { upd.textContent = 'Нет связи'; return; }
  const sec = Math.max(0, Math.round((Date.now() - (mode === 'live' ? checkedAt : fetchedAt)) / 1000));
  const ago = sec < 5 ? 'только что' : sec < 60 ? `${sec} с назад` : sec < 3600 ? `${Math.round(sec / 60)} мин назад` : `${Math.round(sec / 3600)} ч назад`;
  upd.textContent = mode === 'live' ? `Обновлено ${ago}` : `Резервная копия, ${ago}`;
}
const emptyState = () => `<div class="card empty">${icon('wifi-slash')}<b>Нет данных прогноза</b><span class="note">Проверьте интернет. Последние данные покажутся здесь после первой загрузки.</span><button class="btn solid" type="button" data-retry>${icon('arrow-clockwise')}Повторить</button></div>`;
const acSelect = id => `<div class="picker"><label for="${id}">Аппарат</label><select id="${id}" data-acsel>${S.aircraft.map((a, i) => `<option value="${i}" ${i === S.sel ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div>`;
const winCards = (wins, one) => `<div class="wins"${one ? ' style="grid-template-columns:minmax(0,1fr)"' : ''}>${wins.map(d => `<div class="win ${d.runs.length ? 'ok' : 'no'}"><span>${esc(dayLong(d.t))}</span><b>${d.runs.length ? d.runs.map(runTxt).join(', ') : 'Окон нет'}</b></div>`).join('')}</div>`;

// ---------- экраны ----------
function viewNow() {
  if (!F) return loading ? null : emptyState();
  const sun = F.daily, n = nowOf(F), hs = hours(F), dark = isDark(n.t, sun), ac = acSel();
  const v = verdict(n, ac, { dark }), e = bestEnd(n.dir, n.spd), ci = carb(n.T, n.rh);
  const next = windows(hs, ac, sun).flatMap(d => d.runs.map(r => ({ ...r, day: dayLong(d.t) }))).find(r => r.b + 3600 > Date.now() / 1000);
  const sub = v.lvl === 0 ? (next ? `Окно до ${hh(next.b + 3600)}:00` : 'В пределах ограничений') : (next ? `Ближайшее окно: ${next.day.toLowerCase()}, ${runTxt(next)}` : 'Лётных окон в ближайшие 48 часов нет');
  const si = sun.sunrise.findIndex(x => dayKey(x) === dayKey(n.t));
  const h0 = hs[0] || {};
  const tiles = [
    ['thermometer-simple', 'Температура', `${r1(n.T)}°, роса ${r1(n.Td)}°`],
    ['snowflake', 'Обледенение карбюратора', ['низкий риск', 'средний риск', 'высокий риск'][ci], ['', 'mid', 'hot'][ci]],
    ['cloud', 'Нижняя облачность', n.base != null ? `около ${r0(n.base / 10) * 10} м` : `${r0(n.low)}%, высоко`],
    ['eye', 'Видимость, модель', n.vis != null ? (n.vis >= 10000 ? '10 км и более' : `${r1(n.vis / 1000)} км`) : 'нет данных'],
    ['gauge', 'Давление (QNH)', `${r0(n.p)} гПа`],
    ['wind', 'Ветер на 80 м', h0.s80 != null ? `${r0(h0.d80)}°, ${r1(h0.s80)} м/с` : 'нет данных'],
    ['sun-horizon', 'Восход и закат', si >= 0 ? `${hhmm(sun.sunrise[si])} и ${hhmm(sun.sunset[si])}` : 'нет данных'],
    [WMO_ICON(n.code), 'Погода', WMO(n.code)],
  ];
  return `
  ${mode === 'cached' ? `<div class="banner">${icon('cell-signal-slash')}<span>Живой прогноз недоступен. Показана резервная копия с сервера.</span></div>` : ''}
  <div class="cols">
    <div style="display:grid;gap:14px;align-content:start">
      ${acSelect('ac-now')}
      <div class="verdict v${v.lvl}" role="status">${icon(VICON[v.lvl])}<b>${LBL[v.lvl]}</b><span>${esc(v.lvl === 0 ? sub : v.why.join(', ') + '. ' + sub)}</span></div>
      <section class="card"><h2>${icon('compass')}Ветер на поле, ${hhmm(n.t)}</h2>
        <div class="wind">${diagram(n)}
          <div>
            <div class="speed">${r1(n.spd)} <small>м/с</small></div>
            <div class="dir">${r0(n.dir)}° ${compass(n.dir)}, порывы ${r1(n.gust)} м/с</div>
            <dl class="kv">
              <div><dt>Старт</dt><dd>ВПП ${e.num}<small>${esc(e.rw.name)}, МК ${pad3(norm(e.hdg - S.decl))}°</small></dd></div>
              <div><dt>${e.head >= 0 ? 'Встречный' : 'Попутный'}</dt><dd>${r1(Math.abs(e.head))}<small>боковой ${r1(Math.abs(e.cross))}${Math.abs(e.cross) < 0.5 ? '' : e.cross > 0 ? ' справа' : ' слева'}</small></dd></div>
            </dl>
          </div>
        </div>
      </section>
    </div>
    <div style="display:grid;gap:14px;align-content:start">
      <section class="card"><h2>${icon('cloud')}Условия</h2><div class="tiles">${tiles.map(([i, k, val, c]) => `<div class="tile ${c || ''}">${icon(i)}<span>${k}</span><b>${esc(val)}</b></div>`).join('')}</div></section>
      <section class="card"><h2>${icon('airplane-tilt')}Парк сейчас</h2>${dark ? '<p class="note" style="margin:-4px 0 12px">Сейчас темно. Оценка ниже только по ветру и погоде.</p>' : ''}<div class="fleet">${S.aircraft.map(a => { const x = verdict(n, a); return `<div class="ac"><b>${esc(a.name)}</b>${pill(x)}<small>${esc(x.why[0])}</small></div>`; }).join('')}</div></section>
    </div>
  </div>
  <p class="foot">Прогноз модели Open-Meteo, сводки aviationweather.gov. Лимиты аппаратов задаются в настройках по РЛЭ. Решение о вылете принимает командир ВС.</p>`;
}

function hourDetail(h, ac, sun, water) {
  const v = verdict(h, ac, { dark: isDark(h.t, sun), water });
  const e = bestEnd(h.dir, h.spd);
  const cells = [
    ['Время', `${dayLong(h.t)}, ${hhmm(h.t)}`],
    ['Ветер', `${r0(h.dir)}°, ${r1(h.spd)} м/с`],
    ['Порывы', `${r1(h.gust)} м/с`],
    water ? ['На 80 м', `${r1(h.s80)} м/с`] : ['Боковой', `${r1(Math.abs(e.cross))} м/с, ВПП ${e.num}`],
    ['Облачность', h.base != null ? `около ${r0(h.base / 10) * 10} м` : `${r0(h.low)}% низкой`],
    ['Осадки', h.pp ? `${h.pp}%, ${r1(h.prec)} мм` : 'нет'],
    ['Температура', `${r1(h.T)}°, роса ${r1(h.Td)}°`],
    ['Оценка', LBL[v.lvl]],
  ];
  return `<dl class="detail kv">${cells.map(([k, val]) => `<div><dt>${k}</dt><dd style="font-size:16px">${esc(val)}</dd></div>`).join('')}</dl><p class="note">${esc(v.why.join(', '))}</p>`;
}
function stripHtml(hs, ac, sun, water, sel, attr) {
  let last = '';
  return hs.map((h, i) => {
    const v = verdict(h, ac, { dark: isDark(h.t, sun), water }), dk = dayKey(h.t), nd = dk !== last; last = dk;
    return `<button class="hr" type="button" ${attr}="${i}" aria-pressed="${i === sel}" aria-label="${hh(h.t)} часов: ${LBL[v.lvl]}, ветер ${r0(h.spd)}, порывы ${r0(h.gust)} метров в секунду">
      <span class="t">${hh(h.t)}</span><span class="d">${nd ? dayShort(h.t) : ''}</span><span class="bar b${v.lvl}"></span>
      ${icon('arrow-up', ` style="transform:rotate(${h.dir + 180}deg)"`)}<span class="s">${r0(h.spd)}<span class="g">/${r0(h.gust)}</span></span></button>`;
  }).join('');
}

function viewForecast() {
  if (!F) return loading ? null : emptyState();
  const sun = F.daily, hs = hours(F), ac = acSel();
  return `
  <div class="chips" role="group" aria-label="Аппарат">${S.aircraft.map((a, i) => `<button class="chip" type="button" data-chip="${i}" aria-pressed="${i === S.sel}">${esc(a.name)}</button>`).join('')}</div>
  <section class="card"><h2>${icon('clock')}Лётные окна</h2>${winCards(windows(hs, ac, sun))}</section>
  <section class="card"><h2>${icon('chart-line-up')}Боковой ветер, 48 часов</h2>
    <div class="fig" id="fig-f" role="img" aria-label="График боковой составляющей и порывов на 48 часов относительно лимита ${esc(ac.name)}"><svg></svg></div>
    <div class="legend"><span><i style="background:var(--accent)"></i>боковой, м/с</span><span><i style="background:var(--mute)"></i>порывы</span><span><i style="background:var(--stop)"></i>лимит ${esc(ac.cross)} м/с</span><span><i style="background:var(--night-ink)"></i>ночь</span></div>
  </section>
  <section class="card"><h2>${icon('wind')}По часам</h2>
    <div class="strip" id="strip-f">${stripHtml(hs, ac, sun, false, selH, 'data-h')}</div>
    <div id="det-f">${hs[selH] ? hourDetail(hs[selH], ac, sun, false) : ''}</div>
  </section>`;
}
function afterForecast() {
  if (!F) return;
  const sun = F.daily, hs = hours(F), ac = acSel();
  const lv = hs.map(h => verdict(h, ac, { dark: isDark(h.t, sun) }).lvl);
  chart($('#fig-f'), hs, [
    { val: h => h.gust, color: 'var(--mute)', width: 1.5, dash: '2 3' },
    { val: h => Math.abs(bestEnd(h.dir, h.spd).cross), color: 'var(--accent)', width: 2.5, area: true },
  ], ac.cross, lv, sun, selH, pickHour);
}
function pickHour(i) {
  selH = i; const hs = hours(F);
  $$('#strip-f .hr').forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  $('#det-f').innerHTML = hourDetail(hs[i], acSel(), F.daily, false);
  afterForecast();
}

function viewWater() {
  const amph = S.aircraft.find(a => a.water);
  if (!amph) return `<div class="card empty">${icon('waves')}<b>Нет амфибии в списке</b><span class="note">Укажите лимит «Вода» у нужного аппарата в настройках, и здесь появится прогноз для посадки на воду.</span><a class="btn" href="#settings">${icon('gear-six')}Открыть настройки</a></div>`;
  if (!Wt || !F) return loading ? null : emptyState();
  const sun = F.daily, n = nowOf(Wt), hs = hours(Wt, 24), v = verdict(n, amph, { water: true, dark: isDark(n.t, sun) });
  return `
  <div class="verdict v${v.lvl}" role="status">${icon(VICON[v.lvl])}<b>${esc(amph.name)}: ${LBL[v.lvl].toLowerCase()}</b><span>${esc(v.why.join(', '))}</span></div>
  <div class="cols">
    <section class="card"><h2>${icon('waves')}Акватория у Талабских островов</h2>
      <div class="speed">${r1(n.spd)} <small>м/с</small></div>
      <div class="dir">${r0(n.dir)}° ${compass(n.dir)}, порывы ${r1(n.gust)} м/с</div>
      <dl class="kv"><div><dt>Лимит на воде</dt><dd>${esc(amph.water)}<small>м/с с порывами</small></dd></div><div><dt>Погода</dt><dd style="font-size:17px">${esc(WMO(n.code))}<small>${r1(n.T)}°</small></dd></div></dl>
    </section>
    <section class="card"><h2>${icon('clock')}Окна на воде</h2>${winCards(windows(hours(Wt), amph, sun, true), true)}</section>
  </div>
  <section class="card"><h2>${icon('chart-line-up')}Ветер над водой, 24 часа</h2>
    <div class="fig" id="fig-w" role="img" aria-label="График ветра и порывов над водой на 24 часа"><svg></svg></div>
    <div class="legend"><span><i style="background:var(--accent)"></i>ветер, м/с</span><span><i style="background:var(--mute)"></i>порывы</span><span><i style="background:var(--stop)"></i>лимит ${esc(amph.water)} м/с</span></div>
    <div class="strip" id="strip-w" style="margin-top:10px">${stripHtml(hs, amph, sun, true, selHW, 'data-hw')}</div>
    <div id="det-w">${hs[selHW] ? hourDetail(hs[selHW], amph, sun, true) : ''}</div>
  </section>
  <p class="foot">Точка прогноза 58,03° с. ш., 28,10° в. д. Волнение модель не считает, его оценивают на месте.</p>`;
}
function afterWater() {
  const amph = S.aircraft.find(a => a.water); if (!amph || !Wt || !F) return;
  const sun = F.daily, hs = hours(Wt, 24);
  const lv = hs.map(h => verdict(h, amph, { water: true, dark: isDark(h.t, sun) }).lvl);
  chart($('#fig-w'), hs, [
    { val: h => h.gust, color: 'var(--mute)', width: 1.5, dash: '2 3' },
    { val: h => h.spd, color: 'var(--accent)', width: 2.5, area: true },
  ], amph.water, lv, sun, selHW, pickWater);
}
function pickWater(i) {
  selHW = i; const amph = S.aircraft.find(a => a.water), hs = hours(Wt, 24);
  $$('#strip-w .hr').forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  $('#det-w').innerHTML = hourDetail(hs[i], amph, F.daily, true);
  afterWater();
}

function viewReports() {
  if (!D) return loading ? null : `<div class="card empty">${icon('broadcast')}<b>Сводки не загружены</b><span class="note">METAR и TAF обновляются на сервере каждые 30 минут.</span><button class="btn solid" type="button" data-retry>${icon('arrow-clockwise')}Повторить</button></div>`;
  const when = D.updated ? new Date(D.updated).toLocaleString('ru-RU', { ...TZ, day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  return `<section class="card"><h2>${icon('broadcast')}METAR и TAF</h2>${station('ULOO', true)}${station('ULLI', false)}
    <p class="note">Псков в 40 км от Серёдки, Пулково в 190 км. Сводки собраны ${esc(when)}, обновляются каждые 30 минут.</p></section>`;
}

function viewSettings() {
  const num = (f, v, step, lbl, id) => `<div class="f"><label for="${id}">${lbl}</label><input id="${id}" data-f="${f}" type="number" inputmode="decimal" step="${step}" value="${esc(v ?? '')}"></div>`;
  const rw = S.runways.map((r, i) => `<div class="frow rw" data-rw="${i}">
      <div class="f name"><label for="rwn${i}">Название</label><input id="rwn${i}" data-f="name" value="${esc(r.name)}" autocomplete="off"></div>
      ${num('hdg', r.hdg, 1, 'Курс истинный, °', `rwh${i}`)}
      <div class="f"><label>Обозначение</label><output>${rwyName(r.hdg)}</output></div>
      <button class="del" type="button" data-delrw="${i}" aria-label="Удалить полосу ${esc(r.name)}" ${S.runways.length < 2 ? 'disabled style="opacity:.4;cursor:not-allowed"' : ''}>${icon('trash')}</button></div>`).join('');
  const ac = S.aircraft.map((a, i) => `<div class="frow" data-ac="${i}">
      <div class="f name"><label for="acn${i}">Аппарат</label><input id="acn${i}" data-f="name" value="${esc(a.name)}" autocomplete="off"></div>
      ${num('cross', a.cross, 0.5, 'Боковой', `acc${i}`)}${num('wind', a.wind, 0.5, 'Ветер', `acw${i}`)}${num('water', a.water, 0.5, 'Вода', `acv${i}`)}
      <button class="del" type="button" data-delac="${i}" aria-label="Удалить ${esc(a.name)}" ${S.aircraft.length < 2 ? 'disabled style="opacity:.4;cursor:not-allowed"' : ''}>${icon('trash')}</button></div>`).join('');
  return `
  <section class="card"><fieldset><legend>Полосы</legend>${rw}
    <div class="row-btns"><button class="btn" type="button" id="addrw">${icon('plus')}Добавить полосу</button></div>
    <p class="note">Курс берётся по карте, он истинный. Номер полосы считается с магнитным склонением.</p></fieldset></section>
  <section class="card"><fieldset><legend>Аппараты и лимиты, м/с</legend>${ac}
    <div class="row-btns"><button class="btn" type="button" id="addac">${icon('plus')}Добавить аппарат</button></div>
    <p class="note">Значения по умолчанию условные, замените их цифрами из РЛЭ. «Боковой» это допустимая боковая составляющая, «Ветер» это максимум с учётом порывов, «Вода» заполняется только у амфибий.</p></fieldset></section>
  <section class="card"><fieldset><legend>Прочее</legend>
    <div class="f" style="max-width:220px"><label for="decl">Магнитное склонение, ° В</label><input id="decl" type="number" inputmode="decimal" step="0.1" value="${esc(S.decl)}"></div>
    <div class="row-btns">${confirmReset
      ? `<button class="btn danger" type="button" id="reset-yes">${icon('trash')}Да, сбросить всё</button><button class="btn" type="button" id="reset-no">Отмена</button>`
      : `<button class="btn danger" type="button" id="reset">Сбросить к исходным</button>`}</div>
    <p class="note">Настройки хранятся на этом телефоне.</p></fieldset></section>`;
}

// ---------- карта 20×20 км ----------
const BOX = { N: 58.17793, S: 57.99807, W: 28.00006, E: 28.33994 };
const GN = 5, WV = 'wind_speed_10m,wind_direction_10m,wind_gusts_10m';
const gridPts = [];
for (let i = 0; i < GN; i++) for (let j = 0; j < GN; j++)
  gridPts.push([+(BOX.S + (BOX.N - BOX.S) * i / (GN - 1)).toFixed(4), +(BOX.W + (BOX.E - BOX.W) * j / (GN - 1)).toFixed(4)]);
const gridUrl = () => `https://api.open-meteo.com/v1/forecast?latitude=${gridPts.map(p => p[0])}&longitude=${gridPts.map(p => p[1])}&current=${WV}&hourly=${WV}&forecast_days=3&wind_speed_unit=ms&timezone=Europe%2FMoscow&timeformat=unixtime`;
const packGrid = arr => ({
  time: arr[0].hourly.time,
  s: arr.map(a => a.hourly.wind_speed_10m), d: arr.map(a => a.hourly.wind_direction_10m), g: arr.map(a => a.hourly.wind_gusts_10m),
  cur: { t: arr[0].current.time, s: arr.map(a => a.current.wind_speed_10m), d: arr.map(a => a.current.wind_direction_10m), g: arr.map(a => a.current.wind_gusts_10m) },
});
const mercY = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
const toXY = (lat, lon) => [(lon - BOX.W) / (BOX.E - BOX.W), (mercY(BOX.N) - mercY(lat)) / (mercY(BOX.N) - mercY(BOX.S))];
const toLL = (x, y) => { const m = mercY(BOX.N) - y * (mercY(BOX.N) - mercY(BOX.S)); return [(2 * Math.atan(Math.exp(m)) - Math.PI / 2) * 180 / Math.PI, BOX.W + x * (BOX.E - BOX.W)]; };
const kmBetween = (a, b) => { const dy = (b[0] - a[0]) * 111.2, dx = (b[1] - a[1]) * 111.32 * Math.cos(a[0] * Math.PI / 180); return { km: Math.hypot(dx, dy), brg: norm(Math.atan2(dx, dy) * 180 / Math.PI) }; };
const MAPC = ['#7cf2a0', '#ffd24a', '#ff5a4e'];
let G = null, gAt = 0;
const MS = { k: 0, pt: null, play: null, fs: false };
const MAX_K = 47;
const gh0 = () => { const from = Date.now() / 1000 - 3600; const i = G.time.findIndex(t => t >= from); return i < 0 ? 0 : i; };
const kTime = k => k === 0 ? G.cur.t : G.time[Math.min(gh0() + k, G.time.length - 1)];
function field(k) {
  const src = k === 0 ? G.cur : null, hi = gh0() + k;
  const u = [], v = [], g = [];
  for (let p = 0; p < GN * GN; p++) {
    const s = src ? src.s[p] : G.s[p][hi], d = (src ? src.d[p] : G.d[p][hi]) * Math.PI / 180;
    u.push(-s * Math.sin(d)); v.push(-s * Math.cos(d)); g.push(src ? src.g[p] : G.g[p][hi]);
  }
  return { u, v, g };
}
function sample(f, x, y) {
  const cx = Math.min(Math.max(x, 0), 1) * (GN - 1), cy = (1 - Math.min(Math.max(y, 0), 1)) * (GN - 1);
  const j = Math.min(Math.floor(cx), GN - 2), i = Math.min(Math.floor(cy), GN - 2), tx = cx - j, ty = cy - i;
  const at = (a, ii, jj) => a[ii * GN + jj];
  const bl = a => (at(a, i, j) * (1 - tx) + at(a, i, j + 1) * tx) * (1 - ty) + (at(a, i + 1, j) * (1 - tx) + at(a, i + 1, j + 1) * tx) * ty;
  const u = bl(f.u), v = bl(f.v);
  return { u, v, g: bl(f.g), s: Math.hypot(u, v), dir: norm(Math.atan2(-u, -v) * 180 / Math.PI) };
}
const lvlOf = (g, lim) => g > lim ? 2 : g > lim * 0.8 ? 1 : 0;
const RM = matchMedia('(prefers-reduced-motion: reduce)');

let anim = null;
function stopMap() { if (anim) { cancelAnimationFrame(anim.raf); anim.ro.disconnect(); anim = null; } }
function startMap() {
  stopMap();
  const box = $('#map'); if (!box || !G) return;
  const cv = box.querySelector('canvas'), ctx = cv.getContext('2d');
  const a = anim = { f: field(MS.k), raf: 0, parts: [], W: 0, H: 0 };
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const spawn = p => { p.x = Math.random(); p.y = Math.random(); p.age = 0; p.life = 90 + Math.random() * 110 | 0; return p; };
  const statik = () => {
    ctx.clearRect(0, 0, a.W, a.H);
    const n = 8, lim = acSel().wind;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = (j + .5) / n, y = (i + .5) / n, s = sample(a.f, x, y), L = 10 + Math.min(s.s, 15) * 1.6;
      ctx.save(); ctx.translate(x * a.W, y * a.H); ctx.rotate((s.dir + 180) * Math.PI / 180);
      ctx.strokeStyle = ctx.fillStyle = MAPC[lvlOf(s.g, lim)]; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, L / 2); ctx.lineTo(0, -L / 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-4, -L / 2 + 5); ctx.lineTo(0, -L / 2); ctx.lineTo(4, -L / 2 + 5); ctx.stroke(); ctx.restore();
    }
  };
  const size = () => {
    a.W = box.clientWidth; a.H = box.clientHeight; cv.width = a.W * dpr; cv.height = a.H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    a.parts = Array.from({ length: Math.min(650, Math.round(a.W * a.H / 750)) }, () => { const p = spawn({}); p.age = Math.random() * p.life | 0; return p; });
    if (RM.matches) statik();
  };
  a.ro = new ResizeObserver(size); a.ro.observe(box); size();
  a.redraw = () => { if (RM.matches) statik(); };
  if (RM.matches) return;
  const K = 0.00026, buckets = [[], [], []];
  const tick = () => {
    if (!box.isConnected) return stopMap();
    const lim = acSel().wind;
    ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = 'rgba(0,0,0,.045)'; ctx.fillRect(0, 0, a.W, a.H);
    ctx.globalCompositeOperation = 'source-over';
    buckets[0].length = buckets[1].length = buckets[2].length = 0;
    for (const p of a.parts) {
      const s = sample(a.f, p.x, p.y), nx = p.x + s.u * K, ny = p.y - s.v * K;
      buckets[lvlOf(s.g, lim)].push(p.x * a.W, p.y * a.H, nx * a.W, ny * a.H);
      p.x = nx; p.y = ny;
      if (++p.age > p.life || nx < 0 || nx > 1 || ny < 0 || ny > 1) spawn(p);
    }
    ctx.lineWidth = 1.4; ctx.lineCap = 'round'; ctx.globalAlpha = .8;
    buckets.forEach((b, i) => { if (!b.length) return; ctx.strokeStyle = MAPC[i]; ctx.beginPath(); for (let q = 0; q < b.length; q += 4) { ctx.moveTo(b[q], b[q + 1]); ctx.lineTo(b[q + 2], b[q + 3]); } ctx.stroke(); });
    a.raf = requestAnimationFrame(tick);
  };
  a.raf = requestAnimationFrame(tick);
}

const pctPos = (lat, lon) => { const [x, y] = toXY(lat, lon); return `left:${(x * 100).toFixed(2)}%;top:${(y * 100).toFixed(2)}%`; };
function mapReadout() {
  const ac = acSel(), f = anim?.f || field(MS.k);
  const pt = MS.pt || toXY(FIELD.lat, FIELD.lon), s = sample(f, pt[0], pt[1]), lv = lvlOf(s.g, ac.wind);
  let title = 'Серёдка, ULOR';
  if (MS.pt) { const ll = toLL(pt[0], pt[1]), r = kmBetween([FIELD.lat, FIELD.lon], ll); title = r.km < 0.6 ? 'У аэродрома' : `${r1(r.km)} км на ${compass(r.brg)} от аэродрома`; }
  const st = [['check-circle', 'Ниже лимита'], ['warning', 'Близко к лимиту'], ['x-circle', 'Выше лимита']][lv];
  return `<div class="ro-h"><span>${esc(title)}</span>${MS.pt ? `<button class="linkbtn" type="button" id="map-reset">${icon('crosshair')}К аэродрому</button>` : ''}</div>
    <div class="ro-row"><span class="ro-arrow" style="transform:rotate(${s.dir + 180}deg)">${icon('arrow-up')}</span>
      <div class="ro-txt"><b>${r1(s.s)} <small>м/с</small></b><span>${r0(s.dir)}° ${compass(s.dir)}, порывы ${r1(s.g)} м/с</span></div>
      <span class="pill v${lv}">${icon(st[0])}${st[1]}</span></div>`;
}
function tlHtml() {
  if (!F) return '';
  const hs = hours(F), sun = F.daily, ac = acSel(), out = [];
  for (let k = 0; k <= MAX_K; k++) {
    const t = kTime(k), h = hs.find(x => x.t === t) || (k === 0 ? hs[0] : null);
    out.push(`<i class="b${h ? verdict(h, ac, { dark: isDark(h.t, sun) }).lvl : 3}"></i>`);
  }
  return `<div class="tl" aria-hidden="true">${out.join('')}</div>`;
}
const kLabel = k => k === 0 ? `Сейчас, ${hhmm(G.cur.t)}` : `${dayLong(kTime(k))}, ${hhmm(kTime(k))}`;
function viewMap() {
  if (!G) return loading ? null : emptyState();
  const ac = acSel(), rw = S.runways[0];
  const pt = MS.pt || toXY(FIELD.lat, FIELD.lon);
  const amph = S.aircraft.find(a => a.water);
  return `
  <div class="mapwrap${MS.fs ? ' fs' : ''}" id="mapwrap">
    <div class="map" id="map" role="img" aria-label="Спутниковая карта 20 на 20 километров вокруг аэродрома Серёдка с анимацией ветра. Нажмите на точку карты, чтобы узнать ветер в ней.">
      <img src="img/map-20km.webp" srcset="img/map-20km-sm.webp 800w, img/map-20km.webp 1600w" sizes="(min-width:900px) 620px, 100vw" alt="" width="1600" height="1600" decoding="async">
      <canvas></canvas>
      <span class="lbl" style="${pctPos(58.075, 28.035)}">Псковское<br>озеро</span>
      ${amph ? `<span class="mk wpt" style="${pctPos(WATER.lat, WATER.lon)}" title="Точка прогноза для воды">${icon('waves')}</span>` : ''}
      <span class="mk fld" style="${pctPos(FIELD.lat, FIELD.lon)}"><span class="rwy" style="transform:rotate(${rw ? rw.hdg : 20}deg)"></span><b>Серёдка</b></span>
      <span class="mk sel" id="map-sel" style="left:${pt[0] * 100}%;top:${pt[1] * 100}%" ${MS.pt ? '' : 'hidden'}></span>
      <button class="map-btn" type="button" id="map-fs" aria-label="${MS.fs ? 'Свернуть карту' : 'Карта во весь экран'}">${icon(MS.fs ? 'corners-in' : 'corners-out')}</button>
      <span class="north" aria-hidden="true">С</span>
      <span class="scale" aria-hidden="true"><i></i>5 км</span>
    </div>
    <div class="mside">
    <section class="card mpanel">
      <div class="tctl">
        <button class="icon-btn" type="button" id="map-play" aria-label="${MS.play ? 'Пауза' : 'Проиграть 48 часов'}">${icon(MS.play ? 'pause' : 'play')}</button>
        <div class="tsl"><output id="map-t">${esc(kLabel(MS.k))}</output>
          <input type="range" id="map-k" min="0" max="${MAX_K}" step="1" value="${MS.k}" aria-label="Час прогноза">${tlHtml()}</div>
      </div>
      <div class="ro" id="map-ro" aria-live="polite">${mapReadout()}</div>
    </section>
  <section class="card mset">
    ${acSelect('ac-map')}
    <div class="legend"><span><i style="background:${MAPC[0]}"></i>порывы ниже 80% лимита</span><span><i style="background:${MAPC[1]}"></i>80-100%</span><span><i style="background:${MAPC[2]}"></i>выше ${esc(ac.wind)} м/с</span></div>
    <p class="note">Полоса под ползунком показывает оценку вылета с аэродрома по часам: зелёный летаем, жёлтый на грани, красный не летаем, серый темно.</p>
  </section>
    </div>
  </div>
  <p class="foot">Ветер на 10 м по сетке 5×5 точек модели Open-Meteo, между точками значения сглажены, мелкие вихри модель не видит. Снимок: Sentinel-2 cloudless 2020, s2maps.eu, EOX IT Services GmbH (содержит изменённые данные Copernicus Sentinel 2020).</p>`;
}
function setFs(on) {
  MS.fs = on;
  const w = $('#mapwrap'); if (w) w.classList.toggle('fs', on);
  document.documentElement.classList.toggle('noscroll', on);
  const b = $('#map-fs'); if (b) { b.innerHTML = icon(on ? 'corners-in' : 'corners-out'); b.setAttribute('aria-label', on ? 'Свернуть карту' : 'Карта во весь экран'); }
  const de = document.documentElement;
  if (on && !document.fullscreenElement && de.requestFullscreen) de.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && MS.fs) setFs(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && MS.fs) setFs(false); });
function setK(k) {
  MS.k = k; if (anim) { anim.f = field(k); anim.redraw?.(); }
  const o = $('#map-t'), r = $('#map-k'); if (o) o.textContent = kLabel(k); if (r && +r.value !== k) r.value = k;
  const ro = $('#map-ro'); if (ro) ro.innerHTML = mapReadout();
}
function togglePlay(force) {
  const on = force ?? !MS.play;
  clearInterval(MS.play); MS.play = null;
  if (on) MS.play = setInterval(() => setK(MS.k >= MAX_K ? 0 : MS.k + 1), 900);
  const b = $('#map-play'); if (b) { b.innerHTML = icon(on ? 'pause' : 'play'); b.setAttribute('aria-label', on ? 'Пауза' : 'Проиграть 48 часов'); }
}
document.addEventListener('input', e => { if (e.target.id === 'map-k') { togglePlay(false); setK(+e.target.value); } });
document.addEventListener('click', e => {
  if (e.target.closest('#map-play')) return togglePlay();
  if (e.target.closest('#map-fs')) return setFs(!MS.fs);
  if (e.target.closest('#map-reset')) { MS.pt = null; $('#map-sel').hidden = true; $('#map-ro').innerHTML = mapReadout(); return; }
  const m = e.target.closest('#map'); if (!m) return;
  const rc = m.getBoundingClientRect(); MS.pt = [(e.clientX - rc.left) / rc.width, (e.clientY - rc.top) / rc.height];
  const sel = $('#map-sel'); sel.hidden = false; sel.style.left = MS.pt[0] * 100 + '%'; sel.style.top = MS.pt[1] * 100 + '%';
  $('#map-ro').innerHTML = mapReadout();
});

// ---------- рендер и события ----------
const RENDER = { now: viewNow, map: viewMap, forecast: viewForecast, water: viewWater, reports: viewReports, settings: viewSettings };
const AFTER = { forecast: afterForecast, water: afterWater, map: startMap };
function render() {
  const v = cur();
  VIEWS.forEach(k => { $('#v-' + k).hidden = k !== v; });
  if (v !== 'map') { stopMap(); togglePlay(false); if (MS.fs) setFs(false); }
  $$('.tab, #gear').forEach(t => { if (t.dataset.view === v) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); });
  const html = RENDER[v]();
  const sec = $('#v-' + v);
  if (html != null) sec.innerHTML = html;
  else if (!sec.innerHTML.trim()) sec.innerHTML = '<div class="sk" style="height:340px"></div><div class="sk" style="height:150px;margin-top:12px"></div>';
  AFTER[v]?.();
  setStatus();
}
$$('.tab').forEach(t => t.addEventListener('click', () => {
  if (location.hash.slice(1) !== t.dataset.view) { location.hash = t.dataset.view; window.scrollTo({ top: 0 }); }
}));
window.addEventListener('hashchange', () => { render(); $('#main').focus({ preventScroll: true }); });

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.matches('[data-retry]')) load();
  else if (b.matches('[data-chip]')) { S.sel = +b.dataset.chip; save(); selH = 0; render(); $(`[data-chip="${S.sel}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest' }); }
  else if (b.matches('[data-h]')) pickHour(+b.dataset.h);
  else if (b.matches('[data-hw]')) pickWater(+b.dataset.hw);
  else if (b.matches('[data-delrw]')) { S.runways.splice(+b.dataset.delrw, 1); save(); render(); toast('Полоса удалена'); }
  else if (b.matches('[data-delac]')) { S.aircraft.splice(+b.dataset.delac, 1); S.sel = 0; save(); render(); toast('Аппарат удалён'); }
  else if (b.id === 'addrw') { S.runways.push({ name: 'Грунт', hdg: 20 }); save(); render(); $(`#rwn${S.runways.length - 1}`)?.focus(); }
  else if (b.id === 'addac') { S.aircraft.push({ name: 'Новый аппарат', cross: 6, wind: 12 }); save(); render(); $(`#acn${S.aircraft.length - 1}`)?.select(); }
  else if (b.id === 'reset') { confirmReset = true; render(); $('#reset-yes')?.focus(); }
  else if (b.id === 'reset-no') { confirmReset = false; render(); }
  else if (b.id === 'reset-yes') { S = clone(DEFAULTS); confirmReset = false; save(); render(); toast('Настройки сброшены'); }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.matches('[data-acsel]')) { S.sel = +el.value; save(); selH = 0; render(); return; }
  if (el.id === 'decl') { const v = parseFloat(el.value.replace(',', '.')); if (!isNaN(v)) { S.decl = v; save(); render(); toast('Сохранено'); } return; }
  const row = el.closest('.frow'); if (!row || !el.dataset.f) return;
  const obj = row.dataset.rw != null ? S.runways[+row.dataset.rw] : S.aircraft[+row.dataset.ac], f = el.dataset.f;
  if (f === 'name') obj.name = el.value.trim() || obj.name;
  else if (el.value === '' && f === 'water') delete obj.water;
  else { const v = parseFloat(el.value.replace(',', '.')); if (isNaN(v) || v < 0) { el.value = obj[f] ?? ''; return; } obj[f] = f === 'hdg' ? norm(Math.round(v)) : v; }
  save(); render(); toast('Сохранено');
});

// ---------- загрузка ----------
const H = 'temperature_2m,dew_point_2m,relative_humidity_2m,precipitation,precipitation_probability,weather_code,cloud_cover,cloud_cover_low,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m,wind_speed_80m,wind_direction_80m';
const C = 'temperature_2m,dew_point_2m,relative_humidity_2m,precipitation,weather_code,cloud_cover,cloud_cover_low,visibility,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m';
const om = p => `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=${C}&hourly=${H}&daily=sunrise,sunset&forecast_days=3&wind_speed_unit=ms&timezone=Europe%2FMoscow&timeformat=unixtime`;
async function getJ(url, ms = 9000) {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' }); if (!r.ok) throw new Error(r.status); return await r.json(); }
  finally { clearTimeout(tm); }
}
const sig = () => [F?.current?.time, Wt?.current?.time, D?.updated, G?.cur?.t].join('|');
async function load(silent = false) {
  if (loading) return;
  loading = true; const btn = $('#refresh');
  if (!silent) { btn.setAttribute('aria-busy', 'true'); btn.disabled = true; }
  setStatus();
  const before = sig(), needGrid = !G || Date.now() - gAt > 15 * 60000;
  const [d, f, w, g] = await Promise.allSettled([getJ('data/aviation.json?t=' + Date.now()), getJ(om(FIELD)), getJ(om(WATER)), needGrid ? getJ(gridUrl(), 12000) : Promise.reject(0)]);
  if (d.status === 'fulfilled') D = d.value;
  if (f.status === 'fulfilled') { F = f.value; mode = 'live'; fetchedAt = checkedAt = Date.now(); }
  else if (D?.forecast?.field) { F = D.forecast.field; mode = 'cached'; fetchedAt = new Date(D.updated).getTime(); }
  else if (!F) mode = 'off';
  if (w.status === 'fulfilled') Wt = w.value; else if (D?.forecast?.water && !Wt) Wt = D.forecast.water;
  if (g.status === 'fulfilled' && Array.isArray(g.value)) { G = packGrid(g.value); gAt = Date.now(); }
  else if (needGrid && !G && D?.grid) G = D.grid;
  loading = false; btn.removeAttribute('aria-busy'); btn.disabled = false;
  if (!silent || sig() !== before) render(); else setStatus();
}
$('#refresh').addEventListener('click', () => load());
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - checkedAt > 60000) load(true); });
setInterval(setStatus, 1000);
setInterval(() => { if (!document.hidden) load(true); }, 60000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
load();
render();
}
