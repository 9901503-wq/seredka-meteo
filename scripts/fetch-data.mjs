// Собирает METAR/TAF и прогноз в data/aviation.json.
// Запускается GitHub Actions каждые 30 минут (Node 20+, без зависимостей).
import { readFile, writeFile } from 'node:fs/promises';

const OUT = new URL('../data/aviation.json', import.meta.url);
const POINTS = {
  field: { lat: 58.1416, lon: 28.2037 },
  water: { lat: 58.03, lon: 28.1 },
};
const HOURLY = [
  'temperature_2m', 'dew_point_2m', 'relative_humidity_2m', 'precipitation',
  'precipitation_probability', 'weather_code', 'cloud_cover', 'cloud_cover_low',
  'visibility', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m',
  'wind_speed_80m', 'wind_direction_80m',
].join(',');
const CURRENT = [
  'temperature_2m', 'dew_point_2m', 'relative_humidity_2m', 'precipitation',
  'weather_code', 'cloud_cover', 'cloud_cover_low', 'visibility', 'pressure_msl',
  'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m',
].join(',');

// Сетка 5×5 точек на квадрат 20×20 км вокруг аэродрома и озера (для вкладки «Карта»)
const BOX = { N: 58.17793, S: 57.99807, W: 28.00006, E: 28.33994 };
const GN = 5, WV = 'wind_speed_10m,wind_direction_10m,wind_gusts_10m';
const gridPts = [];
for (let i = 0; i < GN; i++) for (let j = 0; j < GN; j++)
  gridPts.push([+(BOX.S + (BOX.N - BOX.S) * i / (GN - 1)).toFixed(4), +(BOX.W + (BOX.E - BOX.W) * j / (GN - 1)).toFixed(4)]);
const gridUrl = () => `https://api.open-meteo.com/v1/forecast?latitude=${gridPts.map(p => p[0])}&longitude=${gridPts.map(p => p[1])}` +
  `&current=${WV}&hourly=${WV}&forecast_days=3&wind_speed_unit=ms&timezone=Europe%2FMoscow&timeformat=unixtime`;
// компактный вид: s/d/g[точка][час], cur.s/d/g[точка]
const packGrid = arr => ({
  time: arr[0].hourly.time,
  s: arr.map(a => a.hourly.wind_speed_10m), d: arr.map(a => a.hourly.wind_direction_10m), g: arr.map(a => a.hourly.wind_gusts_10m),
  cur: { t: arr[0].current.time, s: arr.map(a => a.current.wind_speed_10m), d: arr.map(a => a.current.wind_direction_10m), g: arr.map(a => a.current.wind_gusts_10m) },
});

export const forecastUrl = ({ lat, lon }) =>
  `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
  `&current=${CURRENT}&hourly=${HOURLY}&daily=sunrise,sunset` +
  `&forecast_days=3&wind_speed_unit=ms&timezone=Europe%2FMoscow&timeformat=unixtime`;

async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'seredka-meteo/1.0' } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

let prev = {};
try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch {}

const out = { updated: new Date().toISOString(), ...prev };
out.updated = new Date().toISOString();

const jobs = {
  metar: () => getJson('https://aviationweather.gov/api/data/metar?ids=ULOO,ULLI&format=json&hours=2'),
  taf: () => getJson('https://aviationweather.gov/api/data/taf?ids=ULOO,ULLI&format=json'),
  field: () => getJson(forecastUrl(POINTS.field)),
  water: () => getJson(forecastUrl(POINTS.water)),
  grid: () => getJson(gridUrl()),
};

for (const [k, fn] of Object.entries(jobs)) {
  try {
    const v = await fn();
    if (k === 'metar') {
      // по одному, самому свежему METAR на станцию
      const best = {};
      for (const m of v) if (!best[m.icaoId] || m.obsTime > best[m.icaoId].obsTime) best[m.icaoId] = m;
      out.metar = Object.values(best);
    } else if (k === 'taf') {
      const best = {};
      for (const t of v) if (!best[t.icaoId] || t.issueTime > best[t.icaoId].issueTime) best[t.icaoId] = t;
      out.taf = Object.values(best);
    } else if (k === 'grid') {
      out.grid = packGrid(v);
    } else {
      out.forecast = { ...(out.forecast || {}), [k]: v };
    }
  } catch (e) {
    console.error('fail', k, e.message);
  }
}

await writeFile(OUT, JSON.stringify(out));
console.log('ok', out.updated, (out.metar || []).map(m => m.rawOb).join(' | '));
