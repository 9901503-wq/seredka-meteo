// Расчёты без интерфейса. Проверяются командой: node --test tests/
export const FIELD = { lat: 58.1416, lon: 28.2037 };
export const WATER = { lat: 58.03, lon: 28.1 };
export const STATIONS = [
  { icao: 'ULOO', name: 'Псков', note: '41 км к югу' },
  { icao: 'EETU', name: 'Тарту', note: '91 км к западу' },
  { icao: 'ULLI', name: 'Пулково', note: '219 км к северо-востоку' },
];
export const DEFAULTS = {
  decl: 10.7,
  elev: 70,
  theme: 'auto',
  twi: 0,
  dur: 1,
  checked: false,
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
export const LIM = { baseStop: 150, baseWarn: 300, visStop: 1500, visWarn: 5000, precWarn: 1 };

// ---------- формат ----------
const TZ = { timeZone: 'Europe/Moscow' };
const fHM = new Intl.DateTimeFormat('ru-RU', { ...TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fDay = new Intl.DateTimeFormat('ru-RU', { ...TZ, day: '2-digit', month: '2-digit', year: 'numeric' });
const fLong = new Intl.DateTimeFormat('ru-RU', { ...TZ, weekday: 'long', day: 'numeric', month: 'long' });
const fWd = new Intl.DateTimeFormat('ru-RU', { ...TZ, weekday: 'long' });
const fDm = new Intl.DateTimeFormat('ru-RU', { ...TZ, day: 'numeric', month: 'long' });
const D = t => new Date(t * 1000);
export const ok = v => typeof v === 'number' && Number.isFinite(v);
export const r1 = v => ok(v) ? (Math.round(v * 10) / 10).toFixed(1).replace('.', ',') : 'нет данных';
export const r0 = v => Math.round(v);
export const pad3 = n => String(Math.round(norm(n)) % 360).padStart(3, '0');
export const hhmm = t => fHM.format(D(t));
export const hourOf = t => +fHM.format(D(t)).slice(0, 2);
export const dayKey = t => fDay.format(D(t));
export const weekday = t => fWd.format(D(t));
export const dayMonth = t => fDm.format(D(t));
export const dayName = (t, now) => {
  const k = dayKey(t);
  if (k === dayKey(now)) return 'Сегодня';
  if (k === dayKey(now + 86400)) return 'Завтра';
  return fLong.format(D(t)).replace(/^./, c => c.toUpperCase());
};
export const norm = a => ((a % 360) + 360) % 360;
const COMPASS = ['С', 'ССВ', 'СВ', 'ВСВ', 'В', 'ВЮВ', 'ЮВ', 'ЮЮВ', 'Ю', 'ЮЮЗ', 'ЮЗ', 'ЗЮЗ', 'З', 'ЗСЗ', 'СЗ', 'ССЗ'];
export const compass = d => COMPASS[Math.round(norm(d) / 22.5) % 16];
export const magNum = (h, decl) => String(Math.round(norm(h - decl) / 10) || 36).padStart(2, '0');
export const rwyName = (h, decl) => `${magNum(h, decl)}/${magNum(h + 180, decl)}`;
export const round10 = v => Math.round(v / 10) * 10;
export const dur = s => { const m = Math.max(0, Math.round(s / 60)), h = Math.floor(m / 60); return h ? `${h} ч${m % 60 ? ` ${m % 60} мин` : ''}` : `${m} мин`; };

// ---------- ветер и полоса ----------
export function bestEnd(S, dir, v) {
  if (!ok(dir) || !ok(v)) return null;
  let best = null;
  for (const r of S.runways) for (const h of [r.hdg, r.hdg + 180]) {
    const a = (dir - h) * Math.PI / 180;
    const c = { rw: r, hdg: norm(h), head: v * Math.cos(a), cross: v * Math.sin(a), k: Math.abs(Math.sin(a)), side: Math.sin(a) < 0 ? -1 : 1, num: magNum(h, S.decl) };
    if (!best || c.k < best.k - 1e-6 || (Math.abs(c.k - best.k) < 1e-6 && c.head > best.head)) best = c;
  }
  return best;
}

// Уровень бокового ветра: 0 в лимите, 1 близко или порыв выше, 2 выше лимита
export const crossLvl = (lim, cx, cg) => cx > lim ? 2 : cg > lim || cx > lim * 0.75 ? 1 : 0;
// Кольцо прибора: что будет с боковым, если ветер той же силы повернёт. Считается с шагом 1° от самого ветра
// тем же правилом, что и оценка, поэтому цвет под стрелкой с ней совпадает. Возвращает дуги [от, до, уровень]
export function crossRing(S, ac, spd, gust, dir = 0) {
  const out = [], g = Math.max(spd, gust);
  for (let i = 0; i < 360; i++) {
    const d = dir + i;
    const k = bestEnd(S, d, spd).k, l = crossLvl(ac.cross, spd * k, g * k), z = out.at(-1);
    if (z && z[2] === l) z[1] = d + 0.5; else out.push([d - 0.5, d + 0.5, l]);
  }
  return out;
}

// ---------- атмосфера ----------
export const carb = (T, rh) => !ok(T) || !ok(rh) ? null : (T < -10 || T > 30) ? 0 : rh >= 80 ? 2 : rh >= 60 ? 1 : 0;
export const cloudBase = (T, Td, low) => ok(low) && low >= 50 && ok(T) && ok(Td) ? Math.max(30, (T - Td) * 125) : null;
export const pAt = (p, T, from, to) => p * Math.exp(-(to - from) / (29.27 * (T + 273.15)));
export const mmHg = p => p * 0.750062;
export function densityAlt(p, T) {
  if (!ok(p) || !ok(T)) return null;
  const pa = 44330.8 * (1 - (p / 1013.25) ** 0.190263);
  return pa + 36.2 * (T - (15 - 0.0065 * pa));
}

// ---------- светлое время ----------
// twi: сколько минут сумерек разрешено до восхода и после заката, по умолчанию ноль
export function light(t, sun, twi = 0) {
  const i = (sun?.sunrise || []).findIndex(x => dayKey(x) === dayKey(t));
  return i < 0 || !ok(sun.sunset?.[i]) ? null : { rise: sun.sunrise[i], set: sun.sunset[i], a: sun.sunrise[i] - twi * 60, b: sun.sunset[i] + twi * 60 };
}
const slotDark = (t, sun, twi) => { const l = light(t, sun, twi); return !l || t + 3600 <= l.a || t >= l.b; };

// ---------- часы ----------
// Слот описывает час от t до t+3600. Порывы, осадки и их вероятность Open-Meteo
// даёт за ПРЕДЫДУЩИЙ час, поэтому для слота они берутся из следующей записи.
export function slots(f) {
  const h = f?.hourly, out = [];
  if (!h?.time) return out;
  const g = (k, i) => h[k]?.[i] ?? null;
  for (let i = 0; i < h.time.length - 1; i++) {
    const T = g('temperature_2m', i), Td = g('dew_point_2m', i), low = g('cloud_cover_low', i);
    const spd = g('wind_speed_10m', i), gust = g('wind_gusts_10m', i + 1);
    out.push({
      t: h.time[i], spd, dir: g('wind_direction_10m', i), gust: ok(gust) && ok(spd) ? Math.max(gust, spd) : null,
      T, Td, rh: g('relative_humidity_2m', i), code: g('weather_code', i), prec: g('precipitation', i + 1), pp: g('precipitation_probability', i + 1),
      vis: g('visibility', i), low, cloud: g('cloud_cover', i), p: g('pressure_msl', i), sp: g('surface_pressure', i), base: cloudBase(T, Td, low),
      up: [[80, g('wind_speed_80m', i), g('wind_direction_80m', i)], [120, g('wind_speed_120m', i), g('wind_direction_120m', i)],
        [180, g('wind_speed_180m', i), g('wind_direction_180m', i)],
        [ok(g('geopotential_height_925hPa', i)) ? g('geopotential_height_925hPa', i) - (f.elevation || 0) : null, g('wind_speed_925hPa', i), g('wind_direction_925hPa', i)]]
        .filter(x => x.every(ok)),
    });
  }
  return out;
}
// «Сейчас»: замер модели за последние 15 минут. Если он старше 45 минут, берётся почасовой прогноз.
export function nowSlot(f, now) {
  const s = slots(f).find(x => x.t <= now && now < x.t + 3600), c = f?.current;
  if (!c || !ok(c.time) || now - c.time > 2700 || c.time - now > 900) return s ? { ...s, live: false } : null;
  const v = k => c[k] ?? null, T = v('temperature_2m'), Td = v('dew_point_2m'), low = v('cloud_cover_low');
  const mx = a => { const z = a.filter(ok); return z.length ? Math.max(...z) : null; }, gs = mx([c.wind_gusts_10m, s?.gust]);
  return { ...(s || {}), up: s?.up || [], t: c.time, live: true, spd: v('wind_speed_10m'), dir: v('wind_direction_10m'), gust: gs == null ? null : mx([gs, c.wind_speed_10m]),
    T, Td, rh: v('relative_humidity_2m'), code: v('weather_code'), prec: ok(c.precipitation) ? mx([c.precipitation, s?.prec]) : null, vis: v('visibility'), low, cloud: v('cloud_cover'),
    p: v('pressure_msl'), sp: v('surface_pressure') ?? s?.sp ?? null, base: cloudBase(T, Td, low) };
}

// ---------- оценка ----------
// 0 летаем, 1 на грани, 2 не летаем, 3 темно, 4 нет данных
export const LBL = ['Летаем', 'На грани', 'Не летаем', 'Темно', 'Нет данных'];
export function verdict(w, ac, S, { dark = false, water = false } = {}) {
  const ch = [], why = [];
  const add = (k, name, lvl, text, lim, ratio, reason) => { ch.push({ k, name, lvl, text, lim, ratio: ok(ratio) ? Math.max(0, ratio) : null }); if (lvl && reason) why.push([lvl, reason]); };
  const noWind = !w || !ok(w.spd) || !ok(w.dir) || !ok(w.gust);
  if (noWind) return { lvl: 4, why: ['модель не прислала ветер на этот час'], checks: [] };
  w = { ...w, gust: Math.max(w.gust, w.spd) };
  const lim = water ? (ac.water || ac.wind) : ac.wind;
  if (!water) {
    const e = bestEnd(S, w.dir, w.spd), cx = w.spd * e.k, cg = w.gust * e.k;
    const l = crossLvl(ac.cross, cx, cg);
    add('cross', 'Боковой ветер', l, `${r1(cx)}, порывом ${r1(cg)} м/с`, `${r1(ac.cross).replace(',0', '')} м/с`, cg / ac.cross,
      cx > ac.cross ? `боковой ${r1(cx)} м/с при лимите ${r1(ac.cross).replace(',0', '')}` : cg > ac.cross ? `боковой в порыве ${r1(cg)} м/с` : `боковой ${r1(cx)} м/с, близко к лимиту`);
  }
  const gl = w.gust > lim ? 2 : w.gust > lim * 0.8 ? 1 : 0;
  add('gust', water ? 'Порывы над водой' : 'Порывы', gl, `${r1(w.gust)} м/с`, `${r1(lim).replace(',0', '')} м/с`, w.gust / lim, `порывы ${r1(w.gust)} м/с при лимите ${r1(lim).replace(',0', '')}`);
  // для высоты и видимости запас обратный: чем ниже значение, тем длиннее полоса
  // низкая облачность есть, а высоту посчитать не из чего: это «нет данных», а не «низкой нет»
  const clear = w.base == null && ok(w.low) && w.low < 50, bl = w.base == null ? (clear ? 0 : 1) : w.base < LIM.baseStop ? 2 : w.base < LIM.baseWarn ? 1 : 0;
  add('base', 'Нижняя облачность', bl, w.base == null ? (clear ? 'низкой нет' : 'нет данных') : `около ${round10(w.base)} м`, `от ${LIM.baseWarn} м`,
    w.base == null ? (clear ? 0 : null) : LIM.baseStop / w.base, w.base == null ? 'нет данных об облачности' : `облачность около ${round10(w.base)} м`);
  const vl = !ok(w.vis) ? 1 : w.vis < LIM.visStop ? 2 : w.vis < LIM.visWarn ? 1 : 0;
  add('vis', 'Видимость', vl, !ok(w.vis) ? 'нет данных' : w.vis >= 10000 ? '10 км и более' : `${r1(w.vis / 1000)} км`, `от ${LIM.visWarn / 1000} км`, ok(w.vis) ? LIM.visStop / w.vis : null,
    ok(w.vis) ? `видимость ${r1(w.vis / 1000)} км` : 'нет данных о видимости');
  const hz = w.code >= 95 ? 'гроза' : [56, 57, 66, 67].includes(w.code) ? 'ледяные осадки' : w.code >= 45 && w.code <= 48 ? 'туман' : '';
  const pl = hz ? 2 : !ok(w.prec) || !ok(w.code) || w.prec >= LIM.precWarn ? 1 : 0;
  add('prec', 'Осадки', pl, hz || (!ok(w.prec) ? 'нет данных' : w.prec > 0 ? `${r1(w.prec)} мм/ч` : 'нет'), `до ${LIM.precWarn} мм/ч`, hz ? 1.2 : ok(w.prec) ? w.prec / LIM.precWarn * 0.8 : null,
    hz || (!ok(w.prec) ? 'нет данных об осадках' : !ok(w.code) ? 'нет данных о явлениях' : `осадки ${r1(w.prec)} мм/ч`));
  const wx = why.reduce((m, x) => Math.max(m, x[0]), 0);
  const txt = why.sort((a, b) => b[0] - a[0]).map(x => x[1]);
  if (dark) return { lvl: 3, wx, why: ['тёмное время суток', ...txt], checks: ch };
  return { lvl: wx, wx, why: txt, checks: ch };
}

// Возраст прогноза в секундах: после 12 часов «Летаем» невозможно, после суток оценки нет
export const aged = (v, age) => age > 86400 ? { ...v, lvl: 4, why: [age < Infinity ? `прогнозу ${dur(age)}, он устарел` : 'возраст прогноза неизвестен', ...v.why] }
  : age > 43200 && v.lvl === 0 ? { ...v, lvl: 1, why: [`прогнозу ${dur(age)}, нужно обновить`] } : v;

// Текущие условия: данные модели за последние минуты, ветер можно заменить своим замером
function current(f, now, man, water) {
  const w = nowSlot(f, now);
  return w && man && !water && now - man.t < 3600 && now >= man.t - 60 ? { ...w, dir: man.dir, spd: man.spd, gust: Math.max(man.gust || 0, man.spd), man: man.t } : w;
}

// Оценка всего полёта: от вылета до посадки через S.dur часов. Итог равен худшему моменту.
// Прогноз на текущий час проверяется всегда, даже если прямо сейчас хорошо или введён свой замер.
export function flight(f, ac, S, { start = null, now, water = false, man = null, sun = f?.daily, age = 0 }) {
  const sl = slots(f), live = start == null, none = { w: null, v: { lvl: 4, wx: 4, why: ['нет прогноза на это время'], checks: [] }, L: null };
  const w = live ? current(f, now, man, water) : sl.find(x => x.t <= start && start < x.t + 3600);
  if (!w) return none;
  let at = live ? now : start;
  const L = light(at, sun, S.twi);
  if (!live && L && at < L.a && L.a < w.t + 3600) at = Math.ceil(L.a / 60) * 60;
  const dark = !L || at < L.a || at >= L.b, v = verdict(w, ac, S, { dark, water }), end = at + (S.dur || 1) * 3600;
  if (dark || v.lvl === 4) return { w, v: aged(v, age), L, at, end };
  let lvl = v.lvl, worst = null, next = null; const why = [...v.why], to = Math.min(end, L.b);
  // посадка ровно в начале часа проверяется по этому часу; пропуск в прогнозе это «нет данных»
  for (const s of sl) {
    if (s.t + 3600 <= at || s.t > to) continue;
    if (s.t > (next ?? at)) { lvl = 4; why.unshift(`нет прогноза на ${hhmm(next ?? at)}`); break; }
    next = s.t + 3600;
    const x = verdict(s, ac, S, { water });
    if (x.lvl > (worst ? worst.v.lvl : v.lvl)) worst = { t: s.t, v: x };
  }
  if (lvl !== 4 && (next ?? 0) <= to && to === end) { lvl = 4; why.unshift(`нет прогноза на ${hhmm(next ?? at)}`); }
  if (worst && lvl !== 4) { lvl = worst.v.lvl; why.unshift(`${worst.t <= at ? 'прогноз на этот час:' : `с ${hhmm(worst.t)}`} ${worst.v.why[0]}`); }
  if (lvl !== 4 && end > L.b) { lvl = 2; why.unshift(`свет до ${hhmm(L.b)}, посадка в ${hhmm(end)} будет в темноте`); }
  return { w, v: aged({ ...v, lvl, why }, age), L, at, end };
}

// ---------- дни и лётные окна ----------
export function days(f, ac, S, { water = false, sun = f?.daily, now, man = null, age = 0 }) {
  const out = [], today = dayKey(now);
  for (const h of slots(f)) {
    const k = dayKey(h.t);
    let d = out.find(x => x.k === k);
    if (!d) {
      if (!out.length && k !== today) continue;
      out.push(d = { k, t: h.t, cells: Array(24).fill(null), runs: [], near: [] });
    }
    const past = h.t + 3600 <= now, here = !past && h.t <= now, dark = slotDark(h.t, sun, S.twi) || here && now >= (light(now, sun, S.twi)?.b ?? 0);
    let v = verdict(h, ac, S, { dark, water });
    if (here) { const x = verdict(current(f, now, man, water), ac, S, { dark, water }); if (x.lvl > v.lvl) v = x; }
    if (v.lvl !== 3) v = aged(v, age);
    d.cells[hourOf(h.t)] = { h, v, past };
  }
  for (const d of out) {
    const L = light(d.t, sun, S.twi);
    d.sun = L;
    for (const [key, test] of [['runs', l => l === 0], ['near', l => l <= 1]]) {
      let cur = null;
      for (const c of d.cells) {
        if (c && !c.past && test(c.v.lvl)) {
          if (cur) cur.b = c.h.t + 3600; else cur = { a: c.h.t, b: c.h.t + 3600 };
        } else if (cur) { d[key].push(cur); cur = null; }
      }
      if (cur) d[key].push(cur);
      d[key] = d[key].map(r => ({ a: Math.max(r.a, L?.a ?? r.a, Math.min(now, r.b)), b: Math.min(r.b, L?.b ?? r.b) }))
        // до заката можно лететь впритык, а к началу плохого часа надо успеть раньше
        .filter(r => { const x = r.b - r.a - (S.dur || 1) * 3600; if (x !== 0 || r.b !== L?.b) return x > 0;
          const c = d.cells[hourOf(r.b)]; return !!c && test(aged(verdict(c.h, ac, S, { water }), age).lvl); });
    }
    const lit = d.cells.filter(c => c && !c.past && c.v.lvl !== 3).map(c => c.h), use = lit.length ? lit : d.cells.filter(Boolean).map(c => c.h);
    const mm = k => { const a = use.map(h => h[k]).filter(ok); return a.length ? [Math.min(...a), Math.max(...a)] : null; };
    d.gust = mm('gust'); d.T = mm('T'); d.noon = use[Math.floor(use.length / 2)] || null; d.lit = lit.length > 0;
    // что чаще всего мешает в светлые часы
    const cnt = {}; for (const c of d.cells) if (c && !c.past && c.v.lvl === 2) for (const x of c.v.checks) if (x.lvl === 2) cnt[x.name] = (cnt[x.name] || 0) + 1;
    d.block = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  }
  return out;
}
export const runTxt = r => `${hhmm(r.a)}-${hhmm(r.b)}`;
export const nextRun = (ds, now) => ds.flatMap(d => d.runs).find(r => r.b > now) || null;
export const bestRun = (ds, key = 'runs') => ds.flatMap(d => d[key]).reduce((m, r) => !m || r.b - r.a > m.b - m.a ? r : m, null);

// Разброс порывов между тремя моделями в светлое время дня
export function spread(M, L, now) {
  const h = M?.hourly; if (!Array.isArray(h?.time) || !L) return null;
  const ks = Object.keys(h).filter(k => k.startsWith('wind_gusts_10m'));
  const mx = ks.map(k => Math.max(...h.time.map((t, i) => t > Math.max(L.a, now) && t <= L.b + 3600 && ok(h[k][i]) ? h[k][i] : -1))).filter(v => v >= 0);
  if (mx.length < 2) return null;
  const a = Math.min(...mx), b = Math.max(...mx);
  return { a, b, n: mx.length, lvl: b - a <= 3 ? 0 : b - a <= 6 ? 1 : 2 };
}

// Состояние грунта: осадки за 48 часов, снег, температура поверхности
export function ground(f, now) {
  const h = f?.hourly; if (!h?.time || h.time[0] > now - 47 * 3600) return null;
  let sum = 0, n = 0, i0 = 0;
  h.time.forEach((t, i) => { if (t > now - 172800 && t <= now && ok(h.precipitation?.[i])) { sum += h.precipitation[i]; n++; } if (t <= now) i0 = i; });
  return n < 40 ? null : { sum, snow: h.snow_depth?.[i0] ?? null, soil: h.soil_temperature_0cm?.[i0] ?? null };
}

// ---------- METAR ----------
const CLD = { FEW: 'незначительная', SCT: 'рассеянная', BKN: 'значительная', OVC: 'сплошная', VV: 'вертикальная видимость' };
const WX = { TS: 'гроза', DZ: 'морось', RA: 'дождь', SN: 'снег', SG: 'снежные зёрна', PL: 'ледяная крупа', GR: 'град', GS: 'крупа', UP: 'осадки', BR: 'дымка', FG: 'туман', HZ: 'мгла', FU: 'дым', DU: 'пыль', SA: 'песок', SQ: 'шквал', FC: 'смерч', IC: 'ледяные иглы' };
const WD = { MI: 'поземный', BC: 'местами', PR: 'частичный', DR: 'позёмок', BL: 'метель', SH: 'ливневый', FZ: 'переохлаждённый', TS: 'гроза' };
const RX_WX = new RegExp(`^(\\+|-|VC)?((?:${Object.keys(WD).join('|')})*)((?:${Object.keys(WX).join('|')})*)$`);
const wxRu = tok => {
  const m = RX_WX.exec(tok); if (!m || !(m[2] || m[3])) return null;
  const a = (m[2].match(/../g) || []).map(x => WD[x]), b = (m[3].match(/../g) || []).map(x => WX[x]);
  const pre = { '-': 'слабый', '+': 'сильный', VC: 'вблизи' }[m[1]] || '';
  return [pre, ...a, ...b].filter(Boolean).join(' ').replace(/(слабый|сильный|ливневый|переохлаждённый) морось/g, (_, x) => x.replace('ый', 'ая') + ' морось');
};
export function parseMetar(raw, now) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const m = { raw: raw.trim().replace(/^(METAR|SPECI)\s+/, ''), clouds: [], wx: [], codes: [], vis: null, ceil: null };
  const body = m.raw.replace(/=$/, '').split(/\s(?:RMK|NOSIG|BECMG|TEMPO)\b/)[0].split(/\s+/);
  m.icao = body[0];
  if (!/^[A-Z]{4}$/.test(m.icao)) return null;
  for (const t of body.slice(1)) {
    let x;
    if ((x = /^(\d{2})(\d{2})(\d{2})Z$/.exec(t))) {
      const n = new Date(now * 1000); let o = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), +x[1], +x[2], +x[3]) / 1000;
      if (o > now + 7200) o = Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - 1, +x[1], +x[2], +x[3]) / 1000;
      m.t = o;
    } else if ((x = /^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(MPS|KT)$/.exec(t))) {
      const k = x[4] === 'KT' ? 0.5144 : 1;
      m.dir = x[1] === 'VRB' ? null : +x[1]; m.vrb = x[1] === 'VRB'; m.spd = +x[2] * k; m.gust = x[3] ? +x[3] * k : null;
    } else if (t === 'CAVOK') { m.vis = 10000; m.cavok = true; }
    else if (/^\d{4}$/.test(t) && m.vis == null) m.vis = t === '9999' ? 10000 : +t;
    else if ((x = /^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU)?/.exec(t))) {
      const base = x[2] === '///' ? null : +x[2] * 30.48; m.clouds.push({ c: x[1], base, cb: x[3] });
      if (base != null && ['BKN', 'OVC', 'VV'].includes(x[1])) m.ceil = Math.min(m.ceil ?? 1e9, base);
    } else if ((x = /^(M?)(\d{2})\/(M?)(\d{2})$/.exec(t))) { m.T = (x[1] ? -1 : 1) * x[2]; m.Td = (x[3] ? -1 : 1) * x[4]; }
    else if ((x = /^Q(\d{4})$/.exec(t))) m.qnh = +x[1];
    else if ((x = /^A(\d{4})$/.exec(t))) m.qnh = Math.round(x[1] * 0.338639);
    else if (wxRu(t)) { m.wx.push(wxRu(t)); m.codes.push(t); }
  }
  const q = /QFE(\d{3})(?:\/(\d{3,4}))?/.exec(m.raw); if (q) m.qfe = +q[1];
  if (m.t == null) return null;
  const w = m.codes.join(' ');
  m.lvl = (m.ceil != null && m.ceil < LIM.baseStop) || (m.vis != null && m.vis < LIM.visStop) || /TS|FZ|FG/.test(w) ? 2
    : (m.ceil != null && m.ceil < LIM.baseWarn) || (m.vis != null && m.vis < LIM.visWarn) ? 1 : 0;
  return m;
}
export const visTxt = v => v == null ? 'нет данных' : v >= 10000 ? '10 км и более' : v < 1000 ? `${v} м` : `${r1(v / 1000).replace(',0', '')} км`;
export const cloudsTxt = m => m.cavok ? 'нет значимой' : m.clouds.map(c => `${CLD[c.c]}${c.base != null ? ` ${round10(c.base)} м` : ''}${c.cb === 'CB' ? ', кучево-дождевая' : c.cb ? ', мощно-кучевая' : ''}`).join('; ') || 'нет значимой';
export const windTxt = m => m.spd == null ? 'нет данных' : m.spd < 0.3 ? 'штиль' : `${m.vrb ? 'переменный' : `${pad3(m.dir)}° ${compass(m.dir)}`}, ${r0(m.spd)} м/с${m.gust ? `, порывы ${r0(m.gust)}` : ''}`;

const KT = 0.5144;
export function decodeTaf(t) {
  return (t?.fcsts || []).map(f => {
    const kind = { TEMPO: 'временами', BECMG: 'постепенно', FM: 'с этого времени', PROB: 'вероятно' }[f.fcstChange] || (f.fcstChange ? f.fcstChange : 'основной прогноз');
    const bits = [], v = f.visib == null ? null : String(f.visib).includes('+') ? 10000 : Math.round(parseFloat(f.visib) * 1609 / 100) * 100;
    if (f.wspd != null) bits.push(`ветер ${ok(f.wdir) ? pad3(f.wdir) + '°' : 'переменный'} ${r0(f.wspd * KT)}${f.wgst ? `, порывы ${r0(f.wgst * KT)}` : ''} м/с`);
    if (ok(v)) bits.push(`видимость ${visTxt(v)}`);
    if (f.wxString) bits.push(f.wxString.split(' ').map(x => wxRu(x) || x).join(', '));
    const cl = (f.clouds || []).filter(c => CLD[c.cover]); if (cl.length) bits.push(`облачность ${cl.map(c => `${CLD[c.cover]}${c.base != null ? ` ${round10(c.base * 0.3048)} м` : ''}`).join(', ')}`);
    return { a: f.timeFrom, b: f.timeTo, kind: kind + (f.probability ? `, ${f.probability}%` : ''), text: bits.join('; ') || 'без изменений' };
  });
}
export const WMO = c => c == null ? 'нет данных' : c === 0 ? 'Ясно' : c === 1 ? 'Малооблачно' : c === 2 ? 'Облачно с прояснениями' : c === 3 ? 'Пасмурно'
  : c <= 48 ? 'Туман' : c <= 55 ? 'Морось' : c <= 57 ? 'Ледяная морось' : c <= 65 ? 'Дождь' : c <= 67 ? 'Ледяной дождь'
  : c <= 77 ? 'Снег' : c <= 82 ? 'Ливень' : c <= 86 ? 'Снегопад' : c === 95 ? 'Гроза' : 'Гроза с градом';
export const WMO_ICON = c => c == null ? 'cloud' : c <= 1 ? 'sun' : c === 2 ? 'cloud-sun' : c === 3 ? 'cloud' : c <= 48 ? 'cloud-fog' : c <= 67 ? 'cloud-rain' : c <= 77 ? 'cloud-snow' : c <= 82 ? 'cloud-rain' : c <= 86 ? 'cloud-snow' : 'cloud-lightning';

// Настройки могли остаться от прошлой версии или быть повреждены
export function fixSettings(s) {
  const d = JSON.parse(JSON.stringify(DEFAULTS));
  if (!s || typeof s !== 'object') return d;
  const pos = v => ok(+v) && +v > 0 ? +v : null;
  const rw = (Array.isArray(s.runways) ? s.runways : []).filter(r => r && ok(+r.hdg)).map(r => ({ name: String(r.name || 'Полоса'), hdg: norm(+r.hdg) }));
  const ac = (Array.isArray(s.aircraft) ? s.aircraft : []).filter(a => a && a.name).map(a => ({ name: String(a.name), cross: pos(a.cross) ?? 6, wind: pos(a.wind) ?? 12, ...(pos(a.water) ? { water: pos(a.water) } : {}) }));
  return { decl: s.decl != null && ok(+s.decl) ? +s.decl : d.decl, elev: s.elev != null && ok(+s.elev) ? +s.elev : d.elev, twi: ok(+s.twi) && +s.twi >= 0 && +s.twi <= 60 ? +s.twi : 0, dur: [1, 2, 3, 4].includes(s.dur) ? s.dur : 1, checked: s.checked === true, theme: ['auto', 'light', 'dark'].includes(s.theme) ? s.theme : 'auto',
    runways: rw.length ? rw : d.runways, aircraft: ac.length ? ac : d.aircraft, sel: ac[s.sel] ? +s.sel : 0 };
}
