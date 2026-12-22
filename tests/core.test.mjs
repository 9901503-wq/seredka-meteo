import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../core.js';

const S = { ...C.fixSettings(null), twi: 0, dur: 1 };
const AC = { name: 'Л-145', cross: 6, wind: 12, water: 8 };
const good = { spd: 3, dir: 20, gust: 4, T: 20, Td: 8, low: 10, base: null, vis: 20000, prec: 0, code: 1 };
// 20 декабря 2026, Москва; восход 09:51, закат 16:17
const T = (h, m = 0, d = 20) => Date.UTC(2026, 11, d, h - 3, m) / 1000;
const sun = { sunrise: [20, 21, 22].map(d => T(9, 51, d)), sunset: [20, 21, 22].map(d => T(16, 17, d)) };
function model(over = {}, hrs = 72, t0 = T(0)) {
  const base = { temperature_2m: 5, dew_point_2m: -5, relative_humidity_2m: 50, precipitation: 0, precipitation_probability: 0, weather_code: 1, cloud_cover: 10, cloud_cover_low: 0,
    visibility: 20000, pressure_msl: 1013, surface_pressure: 1005, wind_speed_10m: 3, wind_direction_10m: 20, wind_gusts_10m: 4 };
  const hourly = { time: Array.from({ length: hrs }, (_, i) => t0 + i * 3600) };
  for (const k in base) hourly[k] = Array.from({ length: hrs }, (_, i) => over[k] ? over[k](i) : base[k]);
  return { elevation: 70, hourly, daily: sun };
}

test('хорошая погода: летаем', () => assert.equal(C.verdict(good, AC, S).lvl, 0));
test('пустые данные никогда не дают «Летаем»', () => {
  for (const k of ['spd', 'dir', 'gust']) assert.equal(C.verdict({ ...good, [k]: null }, AC, S).lvl, 4, k);
  for (const k of ['vis', 'low', 'prec']) assert.ok(C.verdict({ ...good, [k]: null }, AC, S).lvl >= 1, k);
  assert.equal(C.verdict(null, AC, S).lvl, 4);
});
test('поперечный порыв при штиле учитывается', () => assert.equal(C.verdict({ ...good, spd: 0, dir: 110, gust: 9 }, AC, S).lvl, 1));
test('боковой выше лимита: не летаем', () => assert.equal(C.verdict({ ...good, spd: 7, dir: 110, gust: 8 }, AC, S).lvl, 2));
test('на воде боковой не важен, важен порыв', () => {
  assert.equal(C.verdict({ ...good, spd: 6, dir: 110, gust: 6 }, AC, S, { water: true }).lvl, 0);
  assert.equal(C.verdict({ ...good, spd: 6, dir: 110, gust: 9 }, AC, S, { water: true }).lvl, 2);
});
test('облачность, видимость, явления', () => {
  assert.equal(C.verdict({ ...good, base: 100 }, AC, S).lvl, 2);
  assert.equal(C.verdict({ ...good, base: 250 }, AC, S).lvl, 1);
  assert.equal(C.verdict({ ...good, vis: 1000 }, AC, S).lvl, 2);
  for (const c of [45, 57, 66, 95, 99]) assert.equal(C.verdict({ ...good, code: c }, AC, S).lvl, 2, c);
});
test('лучший торец и номер полосы', () => {
  const e = C.bestEnd(S, 137, 2.6);
  assert.equal(e.num, '19'); assert.equal(C.rwyName(20, 10.7), '01/19');
  assert.ok(Math.abs(Math.abs(e.cross) - 2.32) < 0.02); assert.ok(e.head > 0);
});
test('порыв и осадки берутся за следующий час', () => {
  const s = C.slots(model({ wind_gusts_10m: i => i === 13 ? 15 : 4, precipitation: i => i === 13 ? 2 : 0 }));
  assert.equal(s[12].gust, 15); assert.equal(s[12].prec, 2); assert.equal(s[13].gust, 4);
});
test('порыв не бывает меньше среднего ветра', () => assert.equal(C.slots(model({ wind_speed_10m: () => 14, wind_gusts_10m: () => 5 }))[0].gust, 14));
test('окно обрезано по восходу и закату', () => {
  const d = C.days(model(), AC, S, { now: T(1) });
  assert.equal(C.runTxt(d[0].runs[0]), '09:51-16:17');
});
test('окно начинается не раньше текущего времени', () => assert.equal(C.runTxt(C.days(model(), AC, S, { now: T(12, 25) })[0].runs[0]), '12:25-16:17'));
test('сумерки добавляются только по настройке', () => assert.equal(C.runTxt(C.days(model(), AC, { ...S, twi: 20 }, { now: T(1) })[0].runs[0]), '09:31-16:37'));
test('окно короче полёта не показывается', () => {
  const m = model({ wind_speed_10m: i => i % 24 >= 12 ? 13 : 3, wind_gusts_10m: i => i % 24 > 12 ? 15 : 4 });
  assert.equal(C.days(m, AC, { ...S, dur: 2 }, { now: T(1) })[0].runs.length, 1);
  assert.equal(C.days(m, AC, { ...S, dur: 3 }, { now: T(1) })[0].runs.length, 0);
});
test('в полночь первым идёт сегодняшний день', () => assert.equal(C.days(model({}, 72), AC, S, { now: T(0, 0, 21) })[0].k, '21.12.2026'));
test('полёт: закат раньше посадки', () => {
  const r = C.flight(model(), AC, { ...S, dur: 2 }, { start: T(15), now: T(10) });
  assert.equal(r.v.lvl, 2); assert.match(r.v.why[0], /16:17/);
  assert.equal(C.flight(model(), AC, { ...S, dur: 1 }, { start: T(15), now: T(10) }).v.lvl, 0);
});
test('полёт: ухудшение к возвращению', () => {
  const r = C.flight(model({ wind_gusts_10m: i => i === 14 ? 16 : 4 }), AC, { ...S, dur: 3 }, { start: T(11), now: T(10) });
  assert.equal(r.v.lvl, 2); assert.match(r.v.why[0], /^с 13:00 порывы/);
});
test('нет данных о солнце: темно, а не день', () => assert.equal(C.flight({ ...model(), daily: {} }, AC, S, { start: T(12), now: T(10) }).v.lvl, 3));
test('устаревший прогноз не даёт оценки', () => {
  assert.equal(C.flight(model(), AC, S, { now: T(12, 0, 29) }).v.lvl, 4);
  const f = { ...model(), current: { time: T(8), wind_speed_10m: 1, wind_direction_10m: 20, wind_gusts_10m: 1 } };
  assert.equal(C.nowSlot(f, T(12)).live, false);
});
test('свой замер ветра действует час', () => {
  const man = { t: T(12), dir: 110, spd: 8, gust: 9 };
  assert.equal(C.flight(model(), AC, S, { now: T(12, 30), man }).v.lvl, 2);
  assert.equal(C.flight(model(), AC, S, { now: T(13, 30), man }).v.lvl, 0);
});
test('METAR: реальная сводка Пскова', () => {
  const m = C.parseMetar('ULOO 201330Z 14003MPS 8000 -DZ OVC004 02/02 Q1009 R19/290052 RMK OBST OBSC QFE752/1003', T(16, 45));
  assert.equal(m.t, T(16, 30)); assert.equal(m.dir, 140); assert.equal(m.spd, 3); assert.equal(m.vis, 8000);
  assert.equal(Math.round(m.ceil), 122); assert.equal(m.qnh, 1009); assert.equal(m.qfe, 752); assert.deepEqual(m.wx, ['слабая морось']); assert.equal(m.lvl, 2);
});
test('METAR: узлы, AUTO, порывы, минус, CAVOK, переход месяца', () => {
  const a = C.parseMetar('EETU 201320Z AUTO 11020G30KT 9999 OVC008/// M03/M12 Q1007', T(16, 45));
  assert.ok(Math.abs(a.gust - 15.43) < 0.01); assert.equal(a.T, -3); assert.equal(a.Td, -12); assert.equal(a.vis, 10000);
  const b = C.parseMetar('METAR ULLI 312330Z VRB01MPS CAVOK 05/01 Q1020 NOSIG', Date.UTC(2027, 0, 1, 1) / 1000);
  assert.equal(b.t, Date.UTC(2026, 11, 31, 23, 30) / 1000); assert.equal(b.lvl, 0); assert.ok(b.cavok && b.vrb);
  assert.equal(C.parseMetar('', 0), null); assert.equal(C.parseMetar('<html>', 0), null);
});
test('настройки прошлой версии сохраняются, мусор чинится', () => {
  const s = C.fixSettings({ decl: 11, runways: [{ name: 'А', hdg: 20 }, { name: 'Грунт', hdg: 100 }], aircraft: [{ name: 'X', cross: 7, wind: 10, water: 5 }], sel: 0 });
  assert.equal(s.decl, 11); assert.equal(s.runways.length, 2); assert.equal(s.aircraft[0].water, 5); assert.equal(s.dur, 1);
  assert.equal(C.fixSettings({ runways: 5, aircraft: null }).aircraft.length, 9);
});
test('грунт: сумма осадков за 48 часов', () => {
  const g = C.ground(model({ precipitation: () => 0.1 }, 72), T(12, 0, 22));
  assert.ok(Math.abs(g.sum - 4.8) < 0.01); assert.equal(C.ground(model(), T(12)), null);
});
test('плотностная высота в стандартной атмосфере', () => assert.ok(Math.abs(C.densityAlt(1013.25, 15)) < 1));

// ---------- случаи из ревью: «Летаем» не должно появляться по ошибке ----------
const cur = (o = {}, t = T(10, 55)) => ({ time: t, temperature_2m: 5, dew_point_2m: -5, relative_humidity_2m: 50, precipitation: 0, weather_code: 1, cloud_cover: 10, cloud_cover_low: 0,
  visibility: 20000, pressure_msl: 1013, surface_pressure: 1005, wind_speed_10m: 3, wind_direction_10m: 20, wind_gusts_10m: 4, ...o });
const live = (over, c, opt = {}, s = S) => C.flight({ ...model(over), current: cur(c) }, AC, s, { now: T(11, 10), ...opt }).v;
test('сейчас хорошо, но прогноз на этот час плохой', () => {
  assert.equal(live({}, {}).lvl, 0);
  const v = live({ visibility: i => i === 11 ? 500 : 20000 }, {}); assert.equal(v.lvl, 2); assert.match(v.why[0], /^прогноз на этот час: видимость/);
});
test('средний ветер выше лимита при малом порыве', () => {
  assert.equal(live({}, { wind_speed_10m: 14, wind_gusts_10m: 5 }).lvl, 2);
  assert.equal(C.verdict({ ...good, spd: 14, gust: 5 }, AC, S).lvl, 2);
});
test('свой замер не отменяет прогноз порывов', () => assert.equal(live({ wind_gusts_10m: i => i === 12 ? 16 : 4 }, {}, { man: { t: T(11, 5), dir: 20, spd: 3, gust: null } }).lvl, 2));
test('облачность без высоты, осадки и явления без данных: не «Летаем»', () => {
  assert.ok(C.verdict({ ...good, low: 100, base: null }, AC, S).lvl >= 1);
  assert.ok(C.verdict({ ...good, code: null }, AC, S).lvl >= 1);
  assert.ok(live({ precipitation: () => null }, { precipitation: null }).lvl >= 1);
});
test('пропущенный час прогноза: нет данных', () => {
  const m = model(); for (const k in m.hourly) m.hourly[k].splice(12, 1);
  assert.equal(C.flight(m, AC, S, { start: T(11, 30), now: T(10) }).v.lvl, 4);
  assert.equal(C.flight(model(), AC, S, { start: T(11, 30), now: T(10) }).v.lvl, 0);
});
test('гроза ровно к посадке, и окно с этим согласовано', () => {
  const m = model({ weather_code: i => i === 12 ? 95 : 1 });
  assert.equal(C.flight(m, AC, S, { start: T(11), now: T(10) }).v.lvl, 2);
  assert.equal(C.flight(m, AC, S, { start: T(10), now: T(9) }).v.lvl, 0);
  assert.equal(C.days(m, AC, S, { now: T(11) })[0].runs.some(r => r.a === T(11)), false);
});
test('закат на минуту раньше посадки', () => {
  assert.equal(C.flight(model(), AC, S, { start: T(15, 18), now: T(10) }).v.lvl, 2);
  assert.equal(C.flight(model(), AC, S, { start: T(15, 17), now: T(10) }).v.lvl, 0);
  assert.equal(C.days(model(), AC, S, { now: T(15, 18) })[0].runs.length, 0);
  assert.equal(C.days(model(), AC, S, { now: T(15, 17) })[0].runs.length, 1);
});
test('старый прогноз: ни окон, ни «Летаем»', () => {
  const d = C.days(model(), AC, S, { now: T(11), age: 90000 }); assert.equal(d.flatMap(x => x.runs).length, 0); assert.equal(d[0].cells[12].v.lvl, 4);
  const h = C.days(model(), AC, S, { now: T(11), age: 50000 }); assert.equal(h[0].runs.length, 0); assert.equal(h[0].near.length, 1);
  assert.equal(C.flight(model(), AC, S, { now: T(11), age: Infinity }).v.lvl, 4);
});
test('плохо прямо сейчас: текущий час не входит в окно', () => {
  const d = C.days({ ...model(), current: cur({ weather_code: 95 }) }, AC, S, { now: T(11, 10) }); assert.equal(C.runTxt(d[0].runs[0]), '12:00-16:17');
});
test('окна и оценка полёта согласованы на случайной погоде', () => {
  let x = 7; const rnd = () => (x = x * 16807 % 2147483647) / 2147483647;
  for (let n = 0; n < 150; n++) {
    const g = Array.from({ length: 72 }, () => rnd() < 0.25 ? 14 : 4), w = Array.from({ length: 72 }, () => rnd() < 0.1 ? 95 : 1), s = { ...S, dur: 1 + n % 4 };
    const m = model({ wind_gusts_10m: i => g[i], weather_code: i => w[i] }), now = T(8), runs = C.days(m, AC, s, { now }).flatMap(d => d.runs);
    for (let t = T(10); t < T(16, 17); t += 600) {
      const inRun = runs.some(r => t >= r.a && (t + s.dur * 3600 < r.b || t + s.dur * 3600 === r.b && r.b === T(16, 17)));
      assert.equal(C.flight(m, AC, s, { start: t, now }).v.lvl === 0, inRun, `${n} ${C.hhmm(t)}`);
    }
  }
});
test('прогноз без часов не роняет расчёты', () => {
  for (const f of [null, {}, { hourly: {} }, { hourly: { time: [] } }]) {
    assert.deepEqual(C.days(f, AC, S, { now: T(11) }), []); assert.equal(C.flight(f, AC, S, { now: T(11) }).v.lvl, 4); assert.equal(C.ground(f, T(11)), null);
  }
  assert.equal(C.spread({ hourly: {} }, { a: 0, b: 1 }, 0), null);
});
test('осадки сейчас неизвестны: не «Летаем»', () => assert.ok(live({}, { precipitation: null }).lvl >= 1));
test('гроза начинается ровно на закате: окна впритык нет', () => {
  const sn = { sunrise: [T(9)], sunset: [T(16)] }, m = bad => ({ ...model({ weather_code: i => bad && i === 16 ? 95 : 1 }), daily: sn });
  for (const bad of [false, true]) {
    assert.equal(C.days(m(bad), AC, S, { now: T(15) })[0].runs.length, bad ? 0 : 1);
    assert.equal(C.flight(m(bad), AC, S, { start: T(15), now: T(14) }).v.lvl, bad ? 2 : 0);
  }
});

test('кольцо под стрелкой совпадает с оценкой и при дробном направлении', () => {
  const S = C.fixSettings(null), ac = { cross: 6, wind: 30 };
  for (let dir = 0.4; dir < 360; dir += 0.7) {
    const ring = C.crossRing(S, ac, 3, 11, dir), k = C.bestEnd(S, dir, 3).k;
    assert.equal(ring.find(r => dir >= r[0] && dir < r[1])[2], C.crossLvl(6, 3 * k, 11 * k), `${dir}°`);
  }
});

test('сторона порыва верна и при штиле', () => {
  const S = { decl: 0, runways: [{ name: 'ВПП', hdg: 20 }] };
  assert.equal(C.bestEnd(S, 290, 0).side, -1);
  assert.equal(C.bestEnd(S, 60, 0).side, 1);
  assert.equal(C.bestEnd(S, 290, 5).side, Math.sign(C.bestEnd(S, 290, 5).cross));
});

test('кольцо прибора совпадает с оценкой бокового в каждом градусе', () => {
  const S = C.fixSettings(null), ac = { cross: 5, wind: 30 };
  for (const [spd, gust] of [[3, 5], [5, 6.5], [7, 9.5], [9, 9], [6, 4]]) {
    const ring = C.crossRing(S, ac, spd, gust);
    assert.equal(ring[0][0], -0.5); assert.equal(ring.at(-1)[1], 359.5);
    for (let d = 0; d < 360; d++) {
      const k = C.bestEnd(S, d, spd).k, want = C.crossLvl(ac.cross, spd * k, Math.max(spd, gust) * k);
      assert.equal(ring.find(r => d >= r[0] && d < r[1])[2], want, `${d}° при ${spd}/${gust}`);
    }
  }
});
