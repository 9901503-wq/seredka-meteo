import * as C from './core.js';
import { createMap, gridUrl, packGrid, goodGrid } from './map.js';
const { ok, r1, r0, pad3, hhmm, norm, compass, LBL } = C;

// ---------- хранилище ----------
const KEY = 'seredka-meteo-v1', CACHE = 'seredka-cache-v2', MAN = 'seredka-wind-v1';
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
let S = C.fixSettings(read(KEY));
const save = () => write(KEY, S);
// F поле, W вода, G сетка карты, M три модели, MET сводки, TAF; at: время получения каждого источника, мс
const X = { F: null, W: null, G: null, M: null, MET: {}, TAF: [], at: {}, ...(read(CACHE) || {}) };
if (!goodGrid(X.G)) { X.G = null; X.at.G = 0; } // сетка прошлой версии покрывала другой квадрат
let man = read(MAN), mode = 'field', start = null, day = 0, loading = false, dragging = false, installEvt = null, shown = '';

// ---------- мелочи ----------
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const now = () => Date.now() / 1000;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])).replace(/ м\/с/g, '\u00a0м/\u2060с');
const icon = n => `<svg class="i" aria-hidden="true"><use href="vendor/icons.svg#${n}"/></svg>`;
const VI = ['check-circle-f', 'warning-f', 'x-circle-f', 'moon-stars-f', 'question-f'];
const lim = v => String(v).replace('.', ',');
const low1 = s => s.replace(/^./, c => c.toLowerCase());
const up1 = s => s.replace(/^./, c => c.toUpperCase());
const focus = s => $(s)?.focus({ preventScroll: true });
const ac = () => S.aircraft[S.sel] || S.aircraft[0];
const isWater = () => mode === 'water' && !!ac().water;
const src = () => isWater() ? X.W : X.F;
const tag = l => `<span class="tag l${l}">${icon(VI[l])}${LBL[l]}</span>`;
const VIEWS = ['flight', 'week', 'map', 'reports', 'fleet'];
const NAME = 'погода на аэродроме Серёдка (ULOR)';
const TITLE = { flight: 'Полёт', week: 'Неделя', map: 'Карта ветра', reports: 'Сводки', fleet: 'Парк' };
const OLD = { now: 'flight', forecast: 'flight', water: 'flight', settings: 'fleet' };
const view = () => { const h = location.hash.slice(1); return VIEWS.includes(h) ? h : OLD[h] || 'flight'; };

function toast(msg, undo, label = 'Вернуть') {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button type="button">${label}</button>` : ''}`; t.hidden = false;
  if (undo) t.querySelector('button').onclick = () => { t.hidden = true; undo(); };
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, undo ? 7000 : 2600);
}
const saved = msg => toast(save() ? msg : 'Не удалось сохранить: в браузере закрыто хранилище');

// ---------- свежесть ----------
const ageS = water => X.at[water ? 'W' : 'F'] ? (Date.now() - X.at[water ? 'W' : 'F']) / 1000 : Infinity;
const dAge = () => C.dur(ageS(false));
const ago = ms => { const s = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s < 5 ? 'только что' : s < 60 ? `${s} с назад` : `${Math.round(s / 60)} мин назад`; };
function status() {
  const u = $('#upd'), last = X.at.C, live = last && Date.now() - last < 180000;
  const txt = !X.F ? (loading ? 'Загрузка' : 'Нет связи') : live ? (ageS(false) > 5400 ? `Прогнозу ${dAge()}` : `Обновлено ${ago(last)}`) : loading ? 'Обновление' : `Нет связи, прогнозу ${dAge()}`;
  if (u.textContent !== txt) u.textContent = txt;
  u.classList.toggle('bad', !live && !loading);
  // голосом озвучивается только смена состояния, а не каждая секунда
  const st = loading ? '' : !X.F ? 'Нет данных' : live ? 'Данные свежие' : 'Нет связи, показан сохранённый прогноз';
  if (st && $('#sr').textContent !== st) $('#sr').textContent = st;
}

// Полёт с учётом возраста прогноза: старый прогноз не может дать «Летаем»
function assess(a, opt = {}) {
  const water = opt.water ?? isWater();
  return C.flight(water ? X.W : X.F, a, S, { start: opt.start ?? null, now: now(), water, man, age: ageS(water) });
}
let dcache = { k: '', v: [] };
function allDays(a = ac(), water = isWater()) {
  const k = [X.at.F, X.at.W, X.at.C, man?.t, S.dur, S.twi, S.decl, JSON.stringify(S.runways), JSON.stringify(a), water, Math.floor(now() / 60), ageS(water) > 43200, ageS(water) > 86400].join('|');
  if (dcache.k !== k) dcache = { k, v: C.days(water ? X.W : X.F, a, S, { water, now: now(), man, age: ageS(water) }).slice(0, 7) };
  return dcache.v;
}

// ---------- экран «Полёт» ----------
const emptyHtml = () => `<div class="empty">${icon('wifi-slash')}<b>Прогноз не загрузился</b><p class="note">Проверьте интернет и повторите. После первой загрузки прогноз сохранится в телефоне и будет открываться без связи.</p><button class="btn main" type="button" data-retry>${icon('arrow-clockwise')}Повторить</button></div>`;
const skel = '<div class="sks"><div class="sk"></div><div class="sk big"></div><div class="sk"></div></div>';

function vFlight() {
  if (!X.F) return loading ? null : emptyHtml();
  return `<h2 class="sr">Полёт</h2><div class="fl">
      <div class="ctl"><div><label class="sr" for="sel">Аппарат</label><select id="sel">${S.aircraft.map((x, i) => `<option value="${i}" ${i === S.sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
        <div><label class="sr" for="dur">Длительность полёта</label><select id="dur">${[1, 2, 3, 4].map(h => `<option value="${h}" ${h === S.dur ? 'selected' : ''}>Полёт ${h} ч</option>`).join('')}</select></div></div>
      <div id="p-vd"></div>
      <section class="dial" id="p-wd" aria-label="Полоса и ветер"></section>
      <section id="p-ln" aria-label="Часы дня"></section>
      <div id="p-ft"></div>
    </div>
    <div class="pair"><section class="sec" id="p-lm" aria-label="Запас до лимитов"></section><section class="sec" id="p-up" aria-label="Ветер по высотам"></section></div>
    <section class="sec" id="p-air" aria-label="Воздух и земля"></section>
    <p class="note foot">Прогноз модели Open-Meteo, а не замер на поле. Решение о вылете принимает командир.</p>`;
}
// Время идёт: выбранный час мог наступить, а «завтра» стать «сегодня»
let today = '';
function syncDay(ds = allDays()) {
  if (start != null && start <= now()) start = null;
  day = start == null ? 0 : ds.findIndex(d => d.k === C.dayKey(start));
  if (day < 0) { day = 0; start = null; }
  today = C.dayKey(now());
}
function aFlight() {
  if (!X.F || !$('#p-vd')) return;
  const ds = allDays();
  syncDay(ds);
  lenta(ds); parts();
}
function factLine(v, live) {
  const m = metar('ULOO'); if (!m) return '';
  const worse = live && now() - m.t < 5400 && m.lvl > (v.wx ?? 0);
  const bits = [m.spd == null ? 'ветра нет в сводке' : `ветер ${C.windTxt(m)}`, m.ceil != null ? `облачность ${C.round10(m.ceil)} м` : m.vis != null ? `видимость ${C.visTxt(m.vis)}` : ''];
  return `<a class="fact bleed${worse ? ' worse' : ''}" href="#reports">${icon(worse ? 'warning-f' : 'broadcast')}<span>${worse ? 'Псков сообщает хуже прогноза' : 'Факт в Пскове'}, ${hhmm(m.t)}: ${esc(bits.filter(Boolean).join(', '))}</span>${icon('caret-right')}</a>`;
}
function parts() {
  const water = isWater(), r = assess(ac(), { start }), { w, v } = r, live = start == null, n = now(), ds = allDays();
  // итог
  const s = `${C.dayName(r.at ?? start ?? n, n)}, ${hhmm(r.at ?? start ?? n)}`;
  if ($('#when')) { $('#when').textContent = s; $('#hr').setAttribute('aria-valuetext', `${s}: ${LBL[v.lvl]}`); }
  const at = r.at ?? n, runs = ds.flatMap(d => d.runs), cur = runs.find(x => x.a <= at + 60 && at < x.b), nx = runs.find(x => x.a > at);
  const line = v.lvl === 0 && cur ? `<div class="nx">${icon('clock')}<span>Условия держатся до ${hhmm(cur.b)}</span></div>`
    : nx ? `<button type="button" data-go="${nx.a}">${icon('clock')}<span>${live ? 'Ближайшее' : 'Следующее'} окно: ${low1(C.dayName(nx.a, n))}, ${C.runTxt(nx)}</span>${icon('caret-right')}</button>`
    : `<div class="nx">${icon('clock')}<span>${live ? `За ${ds.length} дней` : 'Дальше'} нет окна на ${S.dur} ч</span></div>`;
  const why = v.lvl === 0 ? `всё в пределах лимитов, посадка в ${hhmm(r.end)}` : v.why.slice(0, 3).join('; ');
  $('#p-vd').innerHTML = `<div class="vd bleed l${v.lvl}"><b>${icon(VI[v.lvl])}${LBL[v.lvl]}</b><p>${esc(up1(why))}</p>${line}</div>`;
  const fact = factLine(v, live), first = fact.includes(' worse'); $('#p-ft').innerHTML = fact; $('#p-ft').classList.toggle('first', first);
  const seg = ac().water ? `<div class="seg" role="group" aria-label="Откуда летим"><button type="button" data-mode="field" aria-pressed="${!water}">Поле</button><button type="button" data-mode="water" aria-pressed="${water}">Вода</button></div>` : '';
  if (!w || !ok(w.spd) || !ok(w.dir) || !ok(w.gust)) {
    $('#p-wd').innerHTML = `<div class="no">${icon('wind')}<b>Нет данных о ветре</b><p>На это время прогноза нет. Обновите его при связи.</p></div><div class="dl-f">${seg}</div>`; $('#p-lm').innerHTML = $('#p-up').innerHTML = $('#p-air').innerHTML = ''; return;
  }
  // ветер
  const e = water ? null : C.bestEnd(S, w.dir, w.spd), mk = (water ? w.dir : e.hdg) - S.decl;
  $('#p-wd').innerHTML = `<div class="dl">${scheme(w, e)}
      <div class="q q1"><span>Ветер</span><b class="sp">${r1(w.spd)}<small> м/с</small></b><span>порыв <strong>${r1(w.gust)}</strong></span></div>
      <div class="q q2"><span>${water ? 'Посадка' : 'Взлёт'}</span><b>${water ? `МК ${pad3(mk)}°` : `ВПП ${e.num}`}</b><span>${water ? 'против ветра' : `МК ${pad3(mk)}°`}</span></div>
      <div class="q q3"><b>${pad3(w.dir)}°</b><span>дует с ${compass(w.dir)}</span></div>
      ${water ? '' : `<div class="q q4"><b>${r1(Math.abs(e.head))}</b><span>встречный, м/с</span></div>`}</div>
    ${water ? '' : `${xscale(e, w, ac())}<p class="hint">Кольцо: направления, где боковой в лимите при ветре этой силы</p>`}
    <div class="dl-f">${seg}
      ${live && !water ? `<button class="lnk" type="button" id="own">${icon('pencil-simple')}${w.man ? `Ваш замер ${hhmm(w.man)}, изменить` : 'Ввести свой замер'}</button>` : ''}</div>`;
  // лимиты
  $('#p-lm').innerHTML = `<h3>Запас до лимитов</h3><ul class="lm">${v.checks.filter(c => c.k !== 'cross').map(c => `<li class="l${c.lvl}"><span>${c.name}</span><b>${esc(c.text)}</b><div class="tr"><i style="transform:scaleX(${c.ratio == null ? 0 : Math.min(1, Math.max(0.02, c.ratio)).toFixed(3)})"></i></div><small>${esc(c.lim)}</small></li>`).join('')}</ul>${S.checked ? '' : `<a class="lnk" href="#fleet">${icon('pencil-simple')}Лимиты условные, сверьте с РЛЭ</a>`}`;
  // высоты
  const rows = [...(w.up || []).map(x => [r0(x[0] / 10) * 10, x[1], x[2]]).reverse(), [10, w.spd, w.dir]], top = Math.max(12, ...rows.map(x => x[1]));
  $('#p-up').innerHTML = `<h3>Ветер по высотам</h3><table class="up"><thead class="sr"><tr><th>Высота</th><th>Куда дует</th><th>Откуда</th><th>Сила</th><th>Скорость</th></tr></thead><tbody>${rows.map(([h, s, d]) => `<tr><th scope="row">${h} м</th><td><span class="dir" style="transform:rotate(${r0(d) + 180}deg)">${icon('arrow-up')}</span></td><td>${pad3(d)}° ${compass(d)}</td><td aria-hidden="true"><i style="transform:scaleX(${(s / top).toFixed(3)})"></i></td><td>${r1(s)} м/с</td></tr>`).join('')}</tbody></table>`;
  // условия
  const ci = C.carb(w.T, w.rh), pq = ok(w.sp) && ok(w.T) ? C.pAt(w.sp, w.T, src().elevation ?? S.elev, S.elev) : null, da = C.densityAlt(pq, w.T), L = r.L, g = water || !live ? null : C.ground(X.F, n);
  const deg = t => ok(t) ? `${r1(t)}°` : 'нет данных';
  const kv = [
    ['Погода', C.WMO(w.code), ok(w.pp) ? `вероятность осадков ${w.pp}%` : ''],
    ['Температура', deg(w.T), `точка росы ${deg(w.Td)}`],
    ['Обледенение карбюратора', ci == null ? 'нет данных' : ['риск низкий', 'риск средний', 'риск высокий'][ci], ok(w.rh) ? `влажность ${r0(w.rh)}%` : '', ci || 0],
    ['Давление по модели', ok(w.p) ? `QNH ${r0(w.p)} гПа` : 'нет данных', water || pq == null ? '' : `QFE ${r0(C.mmHg(pq))} мм на высоте ${r0(S.elev)} м`],
    water || da == null ? null : ['Плотностная высота', `${C.round10(da)} м`, 'для взлётной дистанции'],
    L ? ['Восход и закат', `${hhmm(L.rise)} и ${hhmm(L.set)}`, live && n < L.set && n > L.rise ? `до заката ${C.dur(L.set - n)}` : ''] : null,
    g ? ['Грунт', g.snow >= 0.01 ? `снег ${r0(g.snow * 100)} см` : g.sum >= 5 ? 'сырой' : g.sum >= 1 ? 'влажный' : 'сухой', `осадки за 48 ч ${r1(g.sum)} мм${ok(g.soil) ? `, почва ${r1(g.soil)}°` : ''}`] : null,
  ].filter(Boolean);
  $('#p-air').innerHTML = `<h3>Воздух и земля</h3><dl class="air">${kv.map(([k, b, s, l]) => `<div class="l${l || 0}"><dt>${k}</dt><dd>${esc(b)}${s ? `<small>${esc(s)}</small>` : ''}</dd></div>`).join('')}</dl>`;
}

// Прибор: курс взлёта всегда вверх, ветер показан относительно лётчика.
// Внешнее кольцо: при каких направлениях ветер этой же силы остаётся в лимите по боковому.
function scheme(w, e) {
  const H = e ? e.hdg : w.dir, P = (d, r) => { const z = (d - H) * Math.PI / 180; return [200 + r * Math.sin(z), 200 - r * Math.cos(z)].map(v => v.toFixed(1)); };
  const arc = (from, to, r) => to - from >= 360 ? `M200 ${200 - r}a${r} ${r} 0 1 1-.01 0` : `M${P(from, r)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${P(to, r)}`;
  const ring = e ? C.crossRing(S, ac(), w.spd, w.gust, w.dir).map(([f, t, l]) => `<path d="${arc(f, t, 191)}" stroke="var(--c${l})"/>`).join('') : '';
  const ticks = Array.from({ length: 72 }, (_, i) => `<path d="M200 ${i % 2 ? 24 : 22}v${i % 6 ? i % 2 ? 6 : 11 : 16}" transform="rotate(${i * 5 - H} 200 200)"/>`).join('');
  const card = { 0: 'С', 90: 'В', 180: 'Ю', 270: 'З' };
  const calm = w.spd < 0.3, off = d => Math.abs((d - w.dir + 540) % 360 - 180);
  const marks = Array.from({ length: 12 }, (_, i) => { const d = i * 30, [x, y] = P(d, 146), c = card[d]; return !calm && off(d) < 15 ? '' : `<text x="${x}" y="${+y + (c ? 9 : 6)}" text-anchor="middle" class="${c ? 'cd' : 'dg'}">${c || d / 10}</text>`; }).join('');
  const flow = [-96, -48, 48, 96].map(x => `<path d="M${200 + x} 52V348M${193 + x} 214l7 8 7-8M${193 + x} 134l7 8 7-8M${193 + x} 294l7 8 7-8"/>`).join('');
  const other = e ? S.runways.filter(r => r !== e.rw).map(r => `<rect x="182" y="96" width="36" height="208" rx="2" fill="#7d93ad" opacity=".55" transform="rotate(${r.hdg - H} 200 200)"/>`).join('') : '';
  const keys = y => [-22, -15, -8, 8, 15, 22].map(x => `M${200 + x} ${y}v20`).join('');
  const strip = e ? `${other}<rect x="168" y="72" width="64" height="256" rx="2" class="rw"/><path d="M173 74v252M227 74v252" class="eg"/><path d="M200 148v112" class="cl"/><path d="${keys(80)}${keys(300)}" class="ky"/>
      <text x="200" y="294" text-anchor="middle" class="nm">${e.num}</text><text x="200" y="294" text-anchor="middle" class="nm" transform="rotate(180 200 200)">${C.magNum(e.hdg + 180, S.decl)}</text>`
    : `<g class="wv">${[104, 152, 248, 296].map(y => `<path d="M${200 - Math.sqrt(118 ** 2 - (y - 200) ** 2)} ${y}${'q12-10 24 0t24 0'.repeat(Math.floor(Math.sqrt(118 ** 2 - (y - 200) ** 2) / 24))}"/>`).join('')}</g>`;
  const z = (w.dir - H) * Math.PI / 180, sn = Math.abs(Math.sin(z)), need = e ? Math.min(134, Math.max(36, 34 + 22 * Math.abs(Math.cos(z))) / Math.max(sn, 0.01)) : 0;
  const tip = Math.max(need, 174 - Math.min(1, 0.5 + w.spd / 22) * 112), plane = '<use href="vendor/icons.svg#airplane-f" x="176" y="202" width="48" height="48" class="pn"/>';
  const wind = calm ? '' : `<g transform="rotate(${w.dir - H} 200 200)"><g class="fw">${flow}</g></g>`;
  const ar = calm ? '' : `<g transform="rotate(${w.dir - H} 200 200)"><path class="ar" d="M192 26h16V${(172 - tip).toFixed(1)}h14L200 ${(200 - tip).toFixed(1)}L178 ${(172 - tip).toFixed(1)}h14z"/></g>`;
  return `<svg class="sch" viewBox="0 0 400 400" role="img" aria-label="${e ? `Взлёт с ВПП ${e.num}, курс вверх.` : 'Посадка на воду против ветра, курс вверх.'} Ветер ${r0(w.dir)} градусов, ${r1(w.spd)} метра в секунду, порывы ${r1(w.gust)}"><circle cx="200" cy="200" r="${e ? 181 : 196}" class="fc"/><g class="rg">${ring}</g>${wind}<g class="tk">${ticks}</g>${marks}${strip}${plane}${ar}</svg>`;
}
// Шкала бокового: ноль посередине, сторона показывает, откуда дует
function xscale(e, w, a) {
  const sg = e.side, cx = w.spd * e.k, cg = w.gust * e.k, p = v => (50 + sg * Math.min(v / (a.cross * 1.4) * 50, 48)).toFixed(1), side = cg < 0.5 ? '' : sg > 0 ? ' справа' : ' слева';
  return `<div class="xs"><div class="xs-h"><span>Боковой${side}</span><span><b>${r1(cx)}</b>, порывом <b>${r1(cg)}</b> м/с</span></div>
    <div class="xs-t" role="img" aria-label="Боковой ветер${side} ${r1(cx)}, в порыве ${r1(cg)} при лимите ${lim(a.cross)} метров в секунду"><i class="g" style="left:${p(cg)}%"></i><i style="left:${p(cx)}%"></i></div>
    <div class="xs-l" aria-hidden="true"><span style="left:14.3%">${lim(a.cross)} слева</span><span style="left:50%">0</span><span style="left:85.7%">${lim(a.cross)} справа</span></div></div>`;
}

// ---------- лента дня ----------
const bars = (d, L) => `<div class="bars" aria-hidden="true">${d.cells.map(c => c ? `<i class="c${c.v.lvl}${c.past ? ' past' : ''}" style="height:${ok(c.h.gust) ? Math.max(7, Math.min(100, c.h.gust / (L * 1.25) * 100)).toFixed(0) : 7}%"></i>` : '<i style="height:0"></i>').join('')}</div>`;
const gustLim = () => isWater() ? ac().water : ac().wind;
const nowHour = () => C.hourOf(now());
function lenta(ds) {
  const d = ds[day], L = gustLim(), box = $('#p-ln');
  if (!d) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="ln-h"><button class="ib" type="button" data-day="-1" aria-label="Предыдущий день" ${day ? '' : 'disabled'}>${icon('caret-left')}</button><output id="when"></output><button class="now" type="button" data-now>Сейчас</button><button class="ib" type="button" data-day="1" aria-label="Следующий день" ${day < ds.length - 1 ? '' : 'disabled'}>${icon('caret-right')}</button></div>
    <div class="band" id="band">${bars(d, L)}<span class="limln"></span><span class="limtx">порыв ${lim(L)} м/с</span><span class="cur" id="cur"></span><input type="range" id="hr" min="0" max="23" step="1" aria-label="Час вылета"></div>
    <div class="hrs" aria-hidden="true">${[0, 3, 6, 9, 12, 15, 18, 21].map(h => `<span>${h}:00</span>`).join('')}</div>
    <div class="ln-sum"><span>${d.runs.length ? `Окна на ${S.dur} ч: <b>${d.runs.map(C.runTxt).join(', ')}</b>` : `Окон на ${S.dur} ч нет`}</span>${d.sun ? `<span>светло ${hhmm(d.sun.a)}-${hhmm(d.sun.b)}</span>` : ''}</div>`;
  cursor();
}
function cursor() {
  const i = start == null ? nowHour() : C.hourOf(start); // подпись часа и оценку ставит parts()
  $('#cur').style.setProperty('--i', i); $('[data-now]').hidden = start == null; $('#hr').value = i;
}
// выбрать час на дне i; прошедшие часы сегодняшнего дня означают «сейчас»
function setHour(i, h) {
  const ds = allDays(), d = ds[i]; if (!d) return false;
  h = Math.max(0, Math.min(23, h));
  if (i === 0 && h <= nowHour()) { day = 0; start = null; return true; }
  const c = d.cells[h] || d.cells.findLast(Boolean); if (!c) return false;
  day = i; start = c.h.t; return true;
}
const pick = h => { if (today !== C.dayKey(now())) aFlight(); if (setHour(day, h)) { cursor(); parts(); } };
const goTo = t => setHour(allDays().findIndex(d => d.k === C.dayKey(t)), C.hourOf(t));
const bestT = d => (d.runs[0] || d.near[0])?.a ?? d.noon?.t ?? d.t;
function shift(by) {
  const ds = allDays(), i = day + by; if (!ds[i]) return;
  setHour(i, start == null ? C.hourOf(bestT(ds[i])) : C.hourOf(start)); aFlight();
  focus(`[data-day="${by}"]:not(:disabled)`);
}

// ---------- экран «Неделя» ----------
function vWeek() {
  if (!X.F) return loading ? null : emptyHtml();
  const ds = allDays(), n = now(), old = ageS(isWater()); if (!ds.length) return emptyHtml();
  const b = C.bestRun(ds), nb = b ? null : C.bestRun(ds, 'near'), L = gustLim();
  const span = ([x, y]) => r0(x) === r0(y) ? `${r0(x)}` : x < 0 ? `${r0(x)}…${r0(y)}` : `${r0(x)}-${r0(y)}`;
  const row = (d, i) => {
    const sp = isWater() ? null : C.spread(X.M, d.sun, n), l = d.runs.length ? 0 : d.near.length ? 1 : 2, w = d.noon || {};
    const txt = d.runs.length ? d.runs.map(C.runTxt).join(', ') : d.near.length ? `на грани ${d.near.map(C.runTxt).join(', ')}` : !d.lit ? 'светлое время прошло' : d.block ? `мешает ${low1(d.block).replace('нижняя ', '')}` : 'окон нет';
    const name = i < 2 ? `${C.dayName(d.t, n)} <small>${C.dayMonth(d.t)}</small>` : `${up1(C.weekday(d.t))} <small>${C.dayMonth(d.t)}</small>`;
    const models = !sp ? '' : sp.lvl ? `<span class="l${sp.lvl}">модели ${sp.lvl === 2 ? 'расходятся' : 'немного расходятся'}: максимум ${r0(sp.a)}-${r0(sp.b)}</span>` : '<span>модели согласны</span>';
    return `<button class="wk" type="button" data-wk="${i}"><span class="d">${name}</span><span class="w l${l}">${txt}</span>${bars(d, L)}
      <span class="m"><span>${icon(C.WMO_ICON(w.code))}${C.WMO(w.code)}</span>${d.T ? `<span>${span(d.T)}°</span>` : ''}${d.gust ? `<span>порывы ${span(d.gust)} м/с</span>` : ''}${models}</span></button>`;
  };
  return `<h2 class="page-h">Неделя</h2><p class="note">${esc(ac().name)}, ${isWater() ? 'на воде' : 'с аэродрома'}, полёт ${S.dur} ч</p>
    <div class="best bleed">${old > 86400 ? `<b>Прогноз устарел</b><span class="note">Ему ${C.dur(old)}. Окна появятся, когда вернётся связь.</span>` : b ? `<span>Лучшее окно</span><b>${C.dayName(b.a, n)}, ${C.runTxt(b)}</b><span class="note">${C.dur(b.b - b.a)} подряд в пределах лимитов</span>`
      : nb ? `<span>Чистых окон нет. Ближе всего к лимитам:</span><b>${C.dayName(nb.a, n)}, ${C.runTxt(nb)}</b>` : `<b>Окон нет</b><span class="note">За ${ds.length} дней ни одного промежутка на ${S.dur} ч, даже на грани.</span>`}</div>
    <div class="sec">${ds.map(row).join('')}</div>
    <div class="key sec">${[['c0', 'летаем'], ['c1', 'на грани'], ['c2', 'не летаем'], ['c3', 'темно']].map(([c, t]) => `<span><i style="background:var(--${c})"></i>${t}</span>`).join('')}</div>
    <p class="note gap-s">Столбик это час, высота показывает порыв. Нажмите на день, чтобы открыть его по часам. Согласие моделей считается по порывам ICON, ECMWF и GFS в светлое время. Дальше трёх дней точность заметно падает.</p>`;
}

// ---------- экран «Сводки» ----------
function metar(icao) { const m = X.MET[icao]; return m ? C.parseMetar(m.raw, now()) : null; }
function vReports() {
  const n = now();
  if (!Object.keys(X.MET).length && !X.TAF.length) return loading ? null : `<h2 class="page-h">Сводки</h2><div class="empty">${icon('broadcast')}<b>Сводки не загрузились</b><button class="btn main" type="button" data-retry>${icon('arrow-clockwise')}Повторить</button></div>`;
  const one = s => {
    const m = metar(s.icao), t = X.TAF.find(x => x.icaoId === s.icao), old = m && n - m.t > 5400, dead = t && t.validTimeTo < n;
    const kv = m ? [['Ветер', C.windTxt(m)], ['Видимость', C.visTxt(m.vis)], m.wx.length ? ['Явления', m.wx.join(', ')] : null, ['Облачность', C.cloudsTxt(m)],
      ['Температура', m.T == null ? 'нет данных' : `${m.T}°`, m.Td == null ? '' : `точка росы ${m.Td}°`], ['Давление', m.qnh ? `QNH ${m.qnh} гПа` : 'нет данных', m.qfe ? `QFE ${m.qfe} мм, аэродром ${s.name}` : '']].filter(Boolean) : [];
    return `<section class="st"><div class="st-h"><h2>${s.name} <span>${s.icao}, ${s.note}</span></h2>${m ? `<span class="${old ? 'old' : ''}">${hhmm(m.t)}, ${C.dur(n - m.t)} назад${old ? ', сводка старая' : ''}</span>` : ''}</div>
      ${m ? `<p class="raw">${esc(m.raw)}</p><dl class="kv">${kv.map(([k, v, x]) => `<div><dt>${k}</dt><dd>${esc(v)}${x ? `<small>${esc(x)}</small>` : ''}</dd></div>`).join('')}</dl>` : '<p class="note gap-s">METAR по этой станции пока нет.</p>'}
      ${t && !dead ? `<div class="taf"><h3>Прогноз TAF <small>до ${hhmm(t.validTimeTo)}, ${low1(C.dayName(t.validTimeTo, n))}</small></h3><ol>${C.decodeTaf(t).filter(x => x.b > n).map(x => `<li><b>${hhmm(x.a)}-${hhmm(x.b)}${C.dayKey(x.b - 60) !== C.dayKey(x.a) ? '<small>следующего дня</small>' : ''}</b><span>${esc(x.text)}<small>${esc(x.kind)}</small></span></li>`).join('')}</ol><p class="raw">${esc(t.rawTAF)}</p></div>`
        : dead ? '<p class="note gap-s">Последний TAF уже истёк, новый ещё не пришёл.</p>' : ''}</section>`;
  };
  return `<h2 class="page-h">Сводки</h2><p class="note">Фактическая погода соседних аэродромов. METAR выходит каждые 30 минут и приходит напрямую. TAF обновляется с задержкой до нескольких часов.</p><div class="sts">${C.STATIONS.map(one).join('')}</div>`;
}

// ---------- экран «Парк» ----------
const openAc = new Set();
function vFleet() {
  const fld = (id, f, v, l) => `<div class="f"><label for="${id}">${l}</label><input class="inp" id="${id}" name="${id}" data-f="${f}" type="text" inputmode="decimal" autocomplete="off" value="${esc(v == null ? '' : lim(v))}"${f === 'water' ? ' placeholder="нет"' : ''}></div>`;
  const name = (id, v, l) => `<div class="f"><label for="${id}">${l}</label><input class="inp" id="${id}" name="${id}" data-f="name" type="text" value="${esc(v)}" autocomplete="off"></div>`;
  const craft = (a, i) => {
    const r = X.F ? assess(a, { water: false }) : null;
    return `<details class="ac" data-ac="${i}" ${openAc.has(i) ? 'open' : ''}><summary><b>${esc(a.name)}</b>${r ? tag(r.v.lvl) : '<span></span>'}${icon('caret-down')}<small>боковой ${lim(a.cross)}, порыв ${lim(a.wind)}${a.water ? `, вода ${lim(a.water)}` : ''} м/с</small></summary>
      <div class="ed">${name(`n${i}`, a.name, 'Название')}${fld(`c${i}`, 'cross', a.cross, 'Боковой, м/с')}${fld(`w${i}`, 'wind', a.wind, 'Порыв, м/с')}${fld(`v${i}`, 'water', a.water, 'Вода, м/с')}
      <div class="btns"><button class="btn main" type="button" data-use="${i}">${icon('airplane-takeoff')}Открыть полёт</button><button class="btn bad" type="button" data-delac="${i}" ${S.aircraft.length < 2 ? 'disabled' : ''}>${icon('trash')}Удалить</button></div></div></details>`;
  };
  const strip = (r, i) => `<div class="grp" data-rw="${i}"><div class="two">${name(`rn${i}`, r.name, `Полоса ${C.rwyName(r.hdg, S.decl)}`)}${fld(`rh${i}`, 'hdg', r0(r.hdg), 'Курс истинный, °')}</div>${S.runways.length > 1 ? `<button class="lnk" type="button" data-delrw="${i}">${icon('trash')}Удалить полосу ${esc(r.name)}</button>` : ''}</div>`;
  return `<h2 class="page-h">Парк</h2><p class="note">Можно ли каждому аппарату вылететь с аэродрома сейчас на ${S.dur} ч, и его лимиты.</p>
    ${S.checked ? '' : `<div class="warnb bleed"><span><b>Лимиты в списке условные.</b> Откройте каждый аппарат, впишите цифры из РЛЭ и подтвердите.</span><button class="btn" type="button" id="checked">${icon('check')}Лимиты сверены</button></div>`}
    <div class="cols2"><section class="sec" aria-label="Аппараты">${S.aircraft.map(craft).join('')}<button class="btn gap-s" type="button" id="addac">${icon('plus')}Добавить аппарат</button></section>
    <div><section class="sec"><h2>Полосы</h2><div class="grp">${S.runways.map(strip).join('')}<div class="btns"><button class="btn" type="button" id="addrw">${icon('plus')}Добавить полосу</button></div><p class="note">Курс указывают по карте, номер полосы приложение считает само с учётом склонения.</p></div></section>
      <section class="sec"><h2>Аэродром</h2><div class="two" data-root>${fld('elev', 'elev', S.elev, 'Высота поля, м')}${fld('decl', 'decl', S.decl, 'Склонение, ° в.')}${fld('twi', 'twi', S.twi, 'Сумерки, мин')}</div><p class="note gap-s">Высота нужна для QFE. Сумерки: сколько минут до восхода и после заката считать светлыми, по умолчанию ноль.</p></section>
      <section class="sec"><h2>Приложение</h2><div class="grp"><div class="seg" role="group" aria-label="Тема">${[['auto', 'Авто'], ['light', 'Светлая'], ['dark', 'Тёмная']].map(([k, t]) => `<button type="button" data-theme-set="${k}" aria-pressed="${S.theme === k}">${t}</button>`).join('')}</div>
        <div class="btns">${installEvt ? `<button class="btn main" type="button" id="install">${icon('download-simple')}Установить на телефон</button>` : ''}<button class="btn bad" type="button" id="reset">Сбросить настройки</button></div>
        <p class="note">Настройки хранятся только на этом устройстве.</p></div></section></div></div>`;
}

// ---------- карта ----------
const map = createMap({
  grid: () => X.G, now, icon, esc, aircraft: () => ac().name + (isWater() ? ', вода' : ''), runway: () => S.runways[0].hdg, limit: gustLim,
  cellLevel: t => assess(ac(), { start: t > now() ? t : null }).v.lvl, // тот же расчёт всего полёта, что и на «Полёте»
});

// ---------- рендер ----------
const RENDER = { flight: vFlight, week: vWeek, map: () => map.view() ?? (loading ? null : emptyHtml()), reports: vReports, fleet: vFleet };
const AFTER = { flight: aFlight, map: map.start };
function render() {
  const v = view(), el = $('#v-' + v), h = RENDER[v]();
  if (v !== 'map') map.leave();
  VIEWS.forEach(k => { $('#v-' + k).hidden = k !== v; });
  $$('.nav a').forEach(a => {
    const on = a.hash.slice(1) === v; if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    a.querySelector('use').setAttribute('href', `vendor/icons.svg#${a.dataset.i}${on ? '-f' : ''}`);
  });
  if (h != null) { el.innerHTML = h; AFTER[v]?.(); } else if (!el.innerHTML.trim()) el.innerHTML = skel;
  document.title = v === 'flight' ? 'Погода на аэродроме Серёдка (ULOR), Псков: ветер, лётные окна, METAR' : `${TITLE[v]}: ${NAME}`; document.body.dataset.v = v; shown = v; status();
}
// Тихое обновление не трогает экран, где человек печатает, водит пальцем или смотрит карту
function refresh() {
  const v = view(), id = document.activeElement?.id;
  if (v !== shown) return render();
  if (v === 'fleet' && (openAc.size || $('#v-fleet').contains(document.activeElement))) return status();
  if (v === 'map' && $('#mapw')) { if (map.update()) return status(); map.leave(); return render(); }
  if (v === 'flight' && $('#p-vd')) { if (!dragging) { aFlight(); if (id === 'hr' || id === 'own') focus('#' + id); } return status(); }
  const wk = document.activeElement?.dataset?.wk; render(); if (wk != null) focus(`[data-wk="${wk}"]`);
}
function theme() {
  const r = document.documentElement; if (S.theme === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', S.theme);
  $$('meta[name=theme-color]').forEach((m, i) => { m.content = (S.theme === 'auto' ? i === 1 : S.theme === 'dark') ? '#0b1420' : '#ffffff'; });
}

// ---------- события ----------
const bandHour = e => { const r = $('#band').getBoundingClientRect(); return Math.max(0, Math.min(23, Math.floor((e.clientX - r.left) / r.width * 24))); };
document.addEventListener('pointerdown', e => { const b = e.target.closest('#band'); if (!b || e.button) return; dragging = true; b.setPointerCapture(e.pointerId); pick(bandHour(e)); });
document.addEventListener('pointermove', e => { if (dragging && $('#band') && bandHour(e) !== +$('#hr').value) pick(bandHour(e)); });
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { dragging = false; });
document.addEventListener('input', e => { if (e.target.id === 'hr') pick(+e.target.value); });

function remove(list, i, msg) {
  const sel = S.sel, [x] = S[list].splice(i, 1);
  if (list === 'aircraft') { openAc.clear(); if (S.sel >= i && S.sel > 0) S.sel--; }
  save(); render(); toast(`${msg}: ${x.name}`, () => { S[list].splice(i, 0, x); S.sel = sel; save(); render(); });
}
const BTN = {
  refresh: () => load(true), share, own: ownWind,
  checked: () => { S.checked = true; render(); saved('Лимиты подтверждены'); },
  addac: () => { const i = S.aircraft.push({ name: 'Новый аппарат', cross: 6, wind: 12 }) - 1; S.checked = false; openAc.add(i); save(); render(); $(`#n${i}`)?.select(); },
  addrw: () => { const i = S.runways.push({ name: 'Грунт', hdg: 20 }) - 1; save(); render(); $(`#rn${i}`)?.select(); },
  reset: () => { const old = S; S = C.fixSettings(null); openAc.clear(); save(); theme(); render(); toast('Настройки сброшены', () => { S = old; save(); theme(); render(); }); },
  install: () => { installEvt?.prompt(); installEvt = null; render(); offer(); }, install2: () => BTN.install(),
};
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (BTN[b.id]) BTN[b.id]();
  else if ('retry' in d) load(true);
  else if (d.mode) { mode = d.mode; render(); focus(`[data-mode="${mode}"]`); }
  else if (d.go) { goTo(+d.go); aFlight(); focus('#hr'); }
  else if (d.day) shift(+d.day);
  else if ('now' in d) { start = null; day = 0; aFlight(); focus('#hr'); }
  else if (d.wk) { goTo(bestT(allDays()[+d.wk])); location.hash = 'flight'; }
  else if (d.use) { S.sel = +d.use; mode = 'field'; start = null; day = 0; save(); location.hash = 'flight'; }
  else if (d.delac) remove('aircraft', +d.delac, 'Аппарат удалён');
  else if (d.delrw) remove('runways', +d.delrw, 'Полоса удалена');
  else if (d.themeSet) { S.theme = d.themeSet; save(); theme(); render(); focus(`[data-theme-set="${S.theme}"]`); }
});
document.addEventListener('toggle', e => { const i = e.target.dataset?.ac; if (i != null) openAc[e.target.open ? 'add' : 'delete'](+i); }, true);

const RANGE = { cross: [0.5, 40], wind: [0.5, 40], water: [0.5, 40], hdg: [0, 360], twi: [0, 60], elev: [-50, 3000], decl: [-40, 40] };
document.addEventListener('change', e => {
  const el = e.target, f = el.dataset.f;
  if (el.id === 'sel') { S.sel = +el.value; if (!ac().water) mode = 'field'; save(); render(); focus('#sel'); return; }
  if (el.id === 'dur') { S.dur = +el.value; save(); aFlight(); return; }
  if (!f) return;
  const rw = el.closest('[data-rw]'), o = el.closest('[data-root]') ? S : rw ? S.runways[+rw.dataset.rw] : S.aircraft[+el.closest('[data-ac]').dataset.ac];
  const s = el.value.trim(), x = s === '' ? NaN : +s.replace(',', '.');
  const back = msg => { el.value = o[f] == null ? '' : f === 'name' ? o[f] : lim(o[f]); toast(msg); };
  if (f === 'name') { if (!s) return back('Название не может быть пустым'); o.name = s; }
  else if (f === 'water' && !s) delete o.water;
  else if (!ok(x) || x < RANGE[f][0] || x > RANGE[f][1]) return back(`Нужно число от ${lim(RANGE[f][0])} до ${RANGE[f][1]}`);
  else o[f] = f === 'hdg' ? norm(Math.round(x)) : x;
  saved('Сохранено');
  // перерисовать после того, как фокус уйдёт в следующее поле, и вернуть его туда
  setTimeout(() => { const id = document.activeElement?.id; render(); if (id) focus('#' + CSS.escape(id)); }, 0);
});
window.addEventListener('hashchange', () => { if (location.hash === '#water' && ac().water) mode = 'water'; render(); scrollTo(0, 0); focus('#main'); });
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; offer(); });
window.addEventListener('appinstalled', () => { installEvt = null; offer(); });
const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone;
function offer() { $('#install2').hidden = !installEvt; $('#get').hidden = !!standalone; }
if (standalone) navigator.storage?.persist?.().catch(() => {}); // чтобы телефон не стёр лимиты и прогноз

// ---------- свой замер ветра ----------
function ownWind() {
  const dlg = $('#dlg'), cur = man && now() - man.t < 3600 ? man : null, q = s => dlg.querySelector(s);
  const num = s => { const v = q(s).value.trim().replace(',', '.'); return v === '' ? null : +v; };
  const inp = (id, l, v) => `<div class="f"><label for="${id}">${l}</label><input class="inp" id="${id}" name="${id}" type="text" inputmode="decimal" autocomplete="off" value="${v == null ? '' : lim(v)}"></div>`;
  dlg.innerHTML = `<form novalidate><h2>Свой замер ветра</h2><p class="note">По анемометру или колдуну. Действует час. Оценка берёт худшее из замера и прогноза на этот час.</p>
    <div class="f"><span id="rl">Откуда дует</span><div class="rose" role="group" aria-labelledby="rl">${['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'].map((t, i) => `<button class="btn" type="button" data-dir="${i * 45}">${t}</button>`).join('')}</div></div>
    <div class="ed3">${inp('md', 'Градусы', cur && r0(cur.dir))}${inp('ms', 'Ветер, м/с', cur?.spd)}${inp('mg', 'Порыв, м/с', cur?.gust)}</div>
    <p class="err" id="me" role="alert"></p>
    <div class="btns"><button class="btn main" type="submit">Пересчитать</button>${cur ? '<button class="btn bad" type="button" id="mdel">Убрать замер</button>' : ''}<button class="btn" type="button" id="mx">Отмена</button></div></form>`;
  const mark = () => dlg.querySelectorAll('[data-dir]').forEach(b => b.setAttribute('aria-pressed', num('#md') != null && norm(num('#md')) === +b.dataset.dir));
  dlg.onclick = e => {
    const b = e.target.closest('button');
    if (e.target === dlg || b?.id === 'mx') dlg.close();
    else if (b?.dataset.dir) { q('#md').value = b.dataset.dir; mark(); }
    else if (b?.id === 'mdel') { man = null; write(MAN, null); dlg.close(); parts(); }
  };
  q('#md').oninput = mark; mark();
  q('form').onsubmit = e => {
    e.preventDefault();
    const D = num('#md'), s = num('#ms'), g = num('#mg');
    const bad = !ok(D) || D < 0 || D > 360 ? ['#md', 'Укажите, откуда дует: кнопкой или числом от 0 до 360.'] : !ok(s) || s < 0 || s > 50 ? ['#ms', 'Укажите ветер от 0 до 50 м/с.'] : g != null && (!ok(g) || g < s || g > 60) ? ['#mg', 'Порыв не может быть меньше ветра.'] : null;
    if (bad) { q('#me').textContent = bad[1]; q(bad[0]).focus(); return; }
    man = { t: Math.floor(now()), dir: norm(D), spd: s, gust: g }; write(MAN, man); start = null; day = 0; dlg.close(); aFlight(); toast('Оценка пересчитана по вашему замеру');
  };
  dlg.showModal();
}

// ---------- отправка сводки ----------
async function share() {
  const r = X.F ? assess(ac(), { start }) : null, w = r?.w, n = now();
  if (!w || !ok(w.spd) || !ok(w.dir) || !ok(w.gust)) return toast('Нет данных для отправки');
  const e = isWater() ? null : C.bestEnd(S, w.dir, w.spd), nx = C.nextRun(allDays(), n);
  const text = [`Серёдка ULOR, ${low1(C.dayName(r.at, n))} ${hhmm(r.at)}`,
    `${ac().name}${isWater() ? ', вода' : ''}, полёт ${S.dur} ч: ${LBL[r.v.lvl].toLowerCase()}${r.v.why.length ? ` (${r.v.why.slice(0, 3).join('; ')})` : ''}`,
    `Ветер ${pad3(w.dir)}° ${r1(w.spd)} м/с, порывы ${r1(w.gust)}, ${w.man ? 'замер на поле' : 'прогноз'}`,
    e ? `ВПП ${e.num}, боковой ${r1(w.spd * e.k)}, порывом ${r1(w.gust * e.k)} м/с` : '',
    nx ? `Ближайшее окно: ${low1(C.dayName(nx.a, n))} ${C.runTxt(nx)}` : ''].filter(Boolean).join('\n');
  const url = location.origin + location.pathname;
  try {
    if (navigator.share) await navigator.share({ title: 'Погода, Серёдка', text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Сводка скопирована'); }
  } catch (x) { if (x.name !== 'AbortError') toast('Не удалось отправить сводку'); }
}

// ---------- загрузка ----------
const HRS = 'temperature_2m,dew_point_2m,relative_humidity_2m,precipitation,precipitation_probability,weather_code,cloud_cover,cloud_cover_low,visibility,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m,wind_speed_80m,wind_direction_80m,wind_speed_120m,wind_direction_120m,wind_speed_180m,wind_direction_180m,wind_speed_925hPa,wind_direction_925hPa,geopotential_height_925hPa,snow_depth,soil_temperature_0cm';
const CUR = 'temperature_2m,dew_point_2m,relative_humidity_2m,precipitation,weather_code,cloud_cover,cloud_cover_low,visibility,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m';
const OM = 'https://api.open-meteo.com/v1/forecast?', TAIL = '&wind_speed_unit=ms&timezone=Europe%2FMoscow&timeformat=unixtime';
const BOTH = `latitude=${C.FIELD.lat},${C.WATER.lat}&longitude=${C.FIELD.lon},${C.WATER.lon}`;
async function get(url, kind = 'json', ms = 10000) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' }); if (!r.ok) throw new Error(r.status); return await r[kind](); } finally { clearTimeout(tm); }
}
const pair = a => { if (!Array.isArray(a) || a.length !== 2 || !a[0].current || !a[1].current) throw new Error('неожиданный ответ'); return a; };
const hours = f => Array.isArray(f?.hourly?.time) && f.hourly.time.length >= 2;
const JOBS = { // [период в минутах, работа]; false означает «пропущено»
  F: [10, async () => { const [f, w] = pair(await get(`${OM}${BOTH}&current=${CUR}&hourly=${HRS}&daily=sunrise,sunset&past_days=2&forecast_days=7${TAIL}`, 'json', 15000)); if (!hours(f) || !hours(w)) throw new Error('нет часов'); X.F = f; X.W = w; X.at.W = X.at.C = Date.now(); }],
  C: [1, async () => { if (!X.F?.hourly || !X.W?.hourly) return false; const [f, w] = pair(await get(`${OM}${BOTH}&current=${CUR}${TAIL}`)); X.F.current = f.current; X.W.current = w.current; }],
  MET: [5, async () => { const t = await get('https://metar.vatsim.net/' + C.STATIONS.map(s => s.icao).join(','), 'text'); if (!t.split('\n').filter(putMetar).length) throw new Error('нет сводок'); }],
  G: [15, async () => { const g = await get(gridUrl(), 'json', 15000); if (!Array.isArray(g) || g.length !== 25) throw new Error('неожиданный ответ'); X.G = packGrid(g); }],
  M: [60, async () => { X.M = await get(`${OM}latitude=${C.FIELD.lat}&longitude=${C.FIELD.lon}&hourly=wind_gusts_10m&models=icon_eu,ecmwf_ifs025,gfs_seamless&forecast_days=7${TAIL}`); }],
  D: [15, async () => server(await get('data/aviation.json'))],
};
function putMetar(raw) { // принимаем только сводку не старше той, что уже есть
  const m = C.parseMetar(raw, now()); if (!m || !C.STATIONS.some(s => s.icao === m.icao)) return false;
  const o = metar(m.icao); if (!o || m.t >= o.t) X.MET[m.icao] = { raw: m.raw }; return true;
}
function server(d) { // данные, собранные на GitHub: TAF и резерв, если прямые источники недоступны
  if (Array.isArray(d.taf)) X.TAF = d.taf;
  (d.metar || []).forEach(m => putMetar(m.rawOb || ''));
  for (const [k, n] of [['F', 'field'], ['W', 'water']]) { // у поля и воды свой возраст
    const t = Date.parse(d.at?.[n]), x = d.forecast?.[n];
    if (hours(x) && t > (X.at[k] || 0)) { X[k] = x; X.at[k] = t; }
  }
  const gt = Date.parse(d.at?.grid ?? d.updated) || 0;
  if (goodGrid(d.grid) && (!X.G || gt > (X.at.G || 0) || X.G.time.at(-1) <= now())) { X.G = d.grid; X.at.G = gt; }
}
const tried = {};
async function run(k, force) {
  if (!force && Date.now() - Math.max(X.at[k] || 0, tried[k] || 0) < JOBS[k][0] * 60000 - 2000) return;
  tried[k] = Date.now(); if (await JOBS[k][1]() !== false) X.at[k] = Date.now();
}
async function load(force = false) {
  if (loading) return; loading = true; const b = $('#refresh');
  if (force) { b.setAttribute('aria-busy', 'true'); b.disabled = true; }
  status();
  const main = run('F', force); main.then(() => { if (shown !== 'map') refresh(); }, () => {}); // прогноз показываем, не дожидаясь остального
  const [f] = await Promise.allSettled([main, run('MET', force), run('G', force), run('M', force)]);
  if (f.status === 'fulfilled') await run('C').catch(() => {});
  await run('D', force).catch(() => {}); // после прямых источников, чтобы резерв не перебил свежий прогноз
  loading = false; b.removeAttribute('aria-busy'); b.disabled = false;
  write(CACHE, X); refresh();
  if (force) toast(f.status === 'fulfilled' ? 'Данные обновлены' : 'Нет связи с сервером погоды');
}
setInterval(() => { status(); if (shown === 'flight' && !dragging && (start != null && start <= now() || today !== C.dayKey(now()))) aFlight(); }, 1000);
setInterval(() => { if (!document.hidden) load(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
window.addEventListener('online', () => { for (const k in tried) tried[k] = 0; load(); });
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller; // при первом открытии предлагать нечего
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('Вышла новая версия', () => location.reload(), 'Открыть'); });
}
if (location.hash === '#water' && ac().water) mode = 'water';
theme(); offer(); const first = load(); render(); first.catch(() => {});
