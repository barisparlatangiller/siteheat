// Validate the Screen engine against the 1 m SOLWEIG pilot (Frankfurt Altstadt, 27 June 2026).
// Same buildings (ALKIS + LiDAR heights) and trees (Baumkataster) as SOLWEIG; synthetic clear-sky
// weather reproducing the day (Tmax 40.8 °C). Compares Tmrt at 16:00 CEST on open ground.
// Usage: node tests/validate_screen.js  → prints metrics and writes tests/validation.json
const fs = require("fs"), path = require("path");
const { PNG } = require("pngjs");
const E = require("../docs/assets/engine.js");
const D = path.join(__dirname, "../docs/data/frankfurt-altstadt");
const man = JSON.parse(fs.readFileSync(path.join(D, "manifest.json")));

// ---- features from pilot data
const bjson = JSON.parse(fs.readFileSync(path.join(D, "buildings.geojson")));
const buildings = [];
for (const f of bjson.features) {
  const g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  for (const p of polys) buildings.push({ rings: p, h: f.properties.h });
}
const trees = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/frankfurt_trees.json")));

const SITES = {
  "Römerberg / Paulsplatz": [8.6800, 50.1090, 8.6845, 50.1118],
  "Hauptwache / Rossmarkt": [8.6750, 50.1125, 8.6800, 50.1150],
  "Konstablerwache": [8.6845, 50.1135, 8.6885, 50.1160],
};

// ---- synthetic weather for 27 June 2026 (CEST), clear sky
function weatherFor() {
  const times = [], ta = [], rh = [], wind = [], ghi = [], dni = [], dhi = [];
  for (let hh = 0; hh < 24; hh++) {
    const t = `2026-06-27T${String(hh).padStart(2, "0")}:00`;
    times.push(t);
    const x = Math.cos((hh - 16) / 24 * 2 * Math.PI);           // max at 16:00 CEST
    ta.push(32.5 + 8.3 * x); rh.push(38 - 16 * x); wind.push(2.5);
    const sp = E.sunPosition(new Date(Date.parse(t + ":00Z") - 7200e3 - 1800e3), 50.11, 8.68);
    const s = Math.max(0, Math.sin(sp.elev * Math.PI / 180));
    const dn = s > 0.02 ? 920 * Math.exp(-0.16 / s) : 0, df = s > 0 ? 60 + 90 * s : 0;
    dni.push(dn); dhi.push(df); ghi.push(dn * s + df);
  }
  return { times, ta, rh, wind, ghi, dni, dhi, utcOffsetSec: 7200 };
}

// ---- SOLWEIG frame at 15 CET = 16 CEST
const png = PNG.sync.read(fs.readFileSync(path.join(D, "frames/tmrt_20260627_15.png")));
const [lo, hi] = man.ranges.tmrt, [L, B, R, T] = man.bounds_utm;
const proj = require("../docs/vendor/proj4.js");
proj.defs("EPSG:25832", "+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs");
function solweigAt(lng, lat) {
  const [x, y] = proj("EPSG:4326", "EPSG:25832", [lng, lat]);
  const c = Math.floor(x - L), r = Math.floor(T - y);
  if (c < 0 || r < 0 || c >= man.width || r >= man.height) return NaN;
  const v = png.data[(r * man.width + c) * 4];
  return v === 0 ? NaN : lo + (v - 1) / 254 * (hi - lo);
}

const W = weatherFor(), results = {};
for (const [name, [a, b, c, d]] of Object.entries(SITES)) {
  const site = [[[a, b], [c, b], [c, d], [a, d], [a, b]]];
  const grid = E.buildGrid({ site, buildings, trees, cover: [] }, { cell: 2, buffer: 60 });
  const t0 = Date.now();
  const k = 16;
  const w1 = { ...W, times: [W.times[k]], ta: [W.ta[k]], rh: [W.rh[k]], wind: [W.wind[k]], ghi: [W.ghi[k]], dni: [W.dni[k]], dhi: [W.dhi[k]] };
  const res = E.simulate(grid, w1, grid.lat0, grid.lng0);
  const ms = Date.now() - t0;
  const xs = [], ys = [];
  for (let r = 0; r < grid.h; r++) for (let cc = 0; cc < grid.w; cc++) {
    const i = r * grid.w + cc;
    if (!grid.site[i] || !(res.tmrt[0][i] === res.tmrt[0][i])) continue;
    const [lng, lat] = grid.P.inv(grid.x0 + (cc + 0.5) * grid.cs, grid.y0 - (r + 0.5) * grid.cs);
    const s = solweigAt(lng, lat);
    if (s === s) { xs.push(s); ys.push(res.tmrt[0][i]); }
  }
  const n = xs.length, mx = xs.reduce((p, q) => p + q) / n, my = ys.reduce((p, q) => p + q) / n;
  let sxy = 0, sxx = 0, syy = 0, mae = 0, agree = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; mae += Math.abs(xs[i] - ys[i]);
    if ((xs[i] > 58) === (ys[i] > 54)) agree++;
  }
  results[name] = {
    cells: n, pearson_r: +(sxy / Math.sqrt(sxx * syy)).toFixed(3), bias_screen_minus_solweig: +(my - mx).toFixed(2),
    mae: +(mae / n).toFixed(2), sun_shade_agreement: +(agree / n).toFixed(3), grid: `${grid.w}x${grid.h} @ ${grid.cs} m`, runtime_ms_one_hour: ms,
  };
  console.log(name, results[name]);
}
fs.writeFileSync(path.join(__dirname, "validation.json"), JSON.stringify({ hour: "2026-06-27 16:00 CEST", reference: "SOLWEIG 1 m pilot", results }, null, 1));
