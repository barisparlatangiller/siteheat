/* SiteHeat Screen engine — outdoor heat stress for any site in Germany, in the browser.
 *
 * Inputs: building footprints with heights, trees, land cover (from OpenStreetMap),
 * hourly weather (Open-Meteo). Output: hourly mean radiant temperature (Tmrt) and
 * UTCI on a 1–2 m grid.
 *
 * Physics (simplified SOLWEIG-style, see METHOD.md):
 *  - sky view factor from 16-direction horizon scan over a height raster
 *  - hourly sun position (NOAA) and shadow casting by ray marching
 *    (buildings opaque, tree crowns transmissivity 0.03, leaf-on)
 *  - six-direction radiation budget for a standing person (Fanger fp, ak 0.70, ep 0.97)
 *  - ground and wall surface temperatures from simple radiation-driven excess terms,
 *    tuned against the Frankfurt SOLWEIG pilot
 *  - UTCI from the official 6th-order polynomial (utci.js)
 *
 * Works as a Web Worker (postMessage {cmd:"run", ...}) and as a Node module (tests).
 */
(function (root) {
  "use strict";
  const SIGMA = 5.670374e-8, AK = 0.70, EP = 0.97, Z_PERSON = 1.1;
  const TAU_TREE = 0.03, WALL_EX = 10, GROUND_SHADE_EX = 6;
  // daytime offset calibrated against the Frankfurt SOLWEIG pilot (tests/validate_screen.js)
  const PILOT_CAL_K = 3.6;
  // land-cover classes: 0 paved, 1 vegetated, 2 water, 3 building
  const LC = [
    { albedo: 0.15, kg: 0.035, em: 0.95 },
    { albedo: 0.20, kg: 0.015, em: 0.98 },
    { albedo: 0.08, kg: 0.003, em: 0.98 },
    { albedo: 0.20, kg: 0.0, em: 0.90 },
  ];

  let UTCI = root.UTCI;
  if (!UTCI && typeof require !== "undefined") UTCI = require("./utci.js");

  /* ---------------- geometry ---------------- */
  function makeProjection(lng0, lat0) {
    const kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
    return {
      fwd: (lng, lat) => [(lng - lng0) * kx, (lat - lat0) * ky],
      inv: (x, y) => [lng0 + x / kx, lat0 + y / ky],
    };
  }

  function ringsBBox(rings) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const r of rings) for (const [x, y] of r) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
    return [a, b, c, d];
  }

  /** Even-odd scanline fill of polygon rings (local metres) into grid; calls set(idx). */
  function fillRings(grid, rings, set) {
    const { x0, y0, cs, w, h } = grid;
    const [minx, miny, maxx, maxy] = ringsBBox(rings);
    const r0 = Math.max(0, Math.floor((y0 - maxy) / cs)), r1 = Math.min(h - 1, Math.ceil((y0 - miny) / cs));
    if (maxx < x0 || minx > x0 + w * cs) return;
    for (let r = r0; r <= r1; r++) {
      const yc = y0 - (r + 0.5) * cs, xs = [];
      for (const ring of rings) {
        for (let i = 0, n = ring.length, j = n - 1; i < n; j = i++) {
          const [xi, yi] = ring[i], [xj, yj] = ring[j];
          if ((yi > yc) !== (yj > yc)) xs.push(xi + (yc - yi) / (yj - yi) * (xj - xi));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil((xs[k] - x0) / cs - 0.5)), c1 = Math.min(w - 1, Math.floor((xs[k + 1] - x0) / cs - 0.5));
        for (let c = c0; c <= c1; c++) set(r * w + c);
      }
    }
  }

  function fillDisc(grid, cx, cy, rad, set) {
    const { x0, y0, cs, w, h } = grid;
    const c0 = Math.max(0, Math.floor((cx - rad - x0) / cs)), c1 = Math.min(w - 1, Math.ceil((cx + rad - x0) / cs));
    const r0 = Math.max(0, Math.floor((y0 - cy - rad) / cs)), r1 = Math.min(h - 1, Math.ceil((y0 - cy + rad) / cs));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const x = x0 + (c + 0.5) * cs, y = y0 - (r + 0.5) * cs;
      if ((x - cx) ** 2 + (y - cy) ** 2 <= rad * rad) set(r * w + c);
    }
  }

  /* ---------------- sun ---------------- */
  /** NOAA solar position. Returns {elev, az} in degrees, az clockwise from north. */
  function sunPosition(dateUTC, lat, lng) {
    const rad = Math.PI / 180;
    const jd = dateUTC.getTime() / 86400000 + 2440587.5, T = (jd - 2451545) / 36525;
    const L0 = (280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360;
    const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    const C = Math.sin(M * rad) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * rad) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * rad) * 0.000289;
    const lam = L0 + C - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * T) * rad);
    const eps = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * Math.cos((125.04 - 1934.136 * T) * rad);
    const decl = Math.asin(Math.sin(eps * rad) * Math.sin(lam * rad));
    const y = Math.tan(eps * rad / 2) ** 2;
    const eqt = 4 / rad * (y * Math.sin(2 * L0 * rad) - 2 * e * Math.sin(M * rad) + 4 * e * y * Math.sin(M * rad) * Math.cos(2 * L0 * rad)
      - 0.5 * y * y * Math.sin(4 * L0 * rad) - 1.25 * e * e * Math.sin(2 * M * rad));
    const mins = dateUTC.getUTCHours() * 60 + dateUTC.getUTCMinutes() + dateUTC.getUTCSeconds() / 60;
    const tst = (mins + eqt + 4 * lng) % 1440;
    const ha = (tst / 4 < 0 ? tst / 4 + 180 : tst / 4 - 180) * rad;
    const zen = Math.acos(Math.sin(lat * rad) * Math.sin(decl) + Math.cos(lat * rad) * Math.cos(decl) * Math.cos(ha));
    let az = Math.acos(((Math.sin(lat * rad) * Math.cos(zen)) - Math.sin(decl)) / (Math.cos(lat * rad) * Math.sin(zen))) / rad;
    az = ha > 0 ? (az + 180) % 360 : (540 - az) % 360;
    return { elev: 90 - zen / rad, az };
  }

  /* ---------------- grid build ---------------- */
  /**
   * features: { site: rings(lnglat)[], buildings:[{rings, h}], trees:[{lng,lat,h,cd}], cover:[{rings, cls}] }
   * opts: { cell, buffer }
   */
  function buildGrid(features, opts = {}) {
    const siteRings = features.site;
    const [a, b, c, d] = ringsBBox(siteRings);
    const lng0 = (a + c) / 2, lat0 = (b + d) / 2, P = makeProjection(lng0, lat0);
    const site = siteRings.map(r => r.map(p => P.fwd(p[0], p[1])));
    const [sx0, sy0, sx1, sy1] = ringsBBox(site);
    const area = (sx1 - sx0) * (sy1 - sy0);
    const cs = opts.cell || Math.max(1, Math.ceil(Math.sqrt(area / 90000)));      // ≤ ~90k analysis cells
    const buf = opts.buffer ?? 60;
    const x0 = Math.floor((sx0 - buf) / cs) * cs, y0 = Math.ceil((sy1 + buf) / cs) * cs;
    const w = Math.ceil((sx1 + buf - x0) / cs), h = Math.ceil((y0 - (sy0 - buf)) / cs);
    const n = w * h, grid = { x0, y0, cs, w, h, P, lng0, lat0 };
    grid.H = new Float32Array(n);           // building height (m)
    grid.CT = new Float32Array(n);          // canopy top (m)
    grid.CB = new Float32Array(n);          // canopy base (m)
    grid.LC = new Uint8Array(n);            // land cover
    grid.site = new Uint8Array(n);
    grid.inner = new Uint8Array(n);         // site bbox (analysis window)
    grid.tree0 = new Uint8Array(n);         // existing canopy
    fillRings(grid, site, i => { grid.site[i] = 1; });
    for (let r = 0; r < h; r++) for (let cc = 0; cc < w; cc++) {
      const x = x0 + (cc + 0.5) * cs, y = y0 - (r + 0.5) * cs;
      if (x >= sx0 - 4 && x <= sx1 + 4 && y >= sy0 - 4 && y <= sy1 + 4) grid.inner[r * w + cc] = 1;
    }
    for (const f of features.cover || []) {
      const rings = f.rings.map(r => r.map(p => P.fwd(p[0], p[1])));
      fillRings(grid, rings, i => {
        if (grid.LC[i] === 3) return;
        grid.LC[i] = f.cls;
        if (f.canopy && f.canopy.top > grid.CT[i]) { grid.CT[i] = f.canopy.top; grid.CB[i] = f.canopy.base; if (f.canopy.top > 2) grid.tree0[i] = 1; }
      });
    }
    for (const bld of features.buildings || []) {
      const rings = bld.rings.map(r => r.map(p => P.fwd(p[0], p[1])));
      fillRings(grid, rings, i => { if (bld.h > grid.H[i]) grid.H[i] = bld.h; grid.LC[i] = 3; });
    }
    for (const t of features.trees || []) {
      const [tx, ty] = P.fwd(t.lng, t.lat);
      addTree(grid, tx, ty, t.h, t.cd, grid.tree0);
    }
    return grid;
  }

  function addTree(grid, x, y, h, cd, mark) {
    const top = h, base = Math.max(2, 0.25 * h);
    fillDisc(grid, x, y, Math.max(1, cd / 2), i => {
      if (grid.LC[i] === 3) return;
      if (top > grid.CT[i]) { grid.CT[i] = top; grid.CB[i] = base; }
      if (mark) mark[i] = 1;
    });
  }

  /* ---------------- sky view factor ---------------- */
  function skyView(grid, maxDist = 80) {
    const { w, h, cs, H, CT, inner } = grid, n = w * h, svf = new Float32Array(n).fill(1);
    const dirs = 16, steps = Math.ceil(maxDist / cs);
    const dx = [], dy = [];
    for (let k = 0; k < dirs; k++) { const a = 2 * Math.PI * k / dirs; dx.push(Math.sin(a)); dy.push(-Math.cos(a)); }
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const i = r * w + c;
      if (!inner[i] || H[i] > 0) continue;
      let acc = 0;
      for (let k = 0; k < dirs; k++) {
        let best = 0;
        for (let s = 1; s <= steps; s++) {
          const cc = Math.round(c + dx[k] * s), rr = Math.round(r + dy[k] * s);
          if (cc < 0 || rr < 0 || cc >= w || rr >= h) break;
          const j = rr * w + cc, z = Math.max(H[j], CT[j]) - Z_PERSON;
          if (z > 0) { const t = z / (s * cs); if (t > best) best = t; }
        }
        const sinb2 = best * best / (1 + best * best);
        acc += sinb2;
      }
      let v = 1 - acc / dirs;
      if (CT[i] > Z_PERSON) v = Math.min(v, 0.25);     // under own crown
      svf[i] = v;
    }
    return svf;
  }

  /* ---------------- shadows ---------------- */
  function shadowTau(grid, az, elev) {
    const { w, h, cs, H, CT, CB, inner } = grid, n = w * h, tau = new Float32Array(n);
    if (elev <= 0.5) return tau;
    const te = Math.tan(elev * Math.PI / 180), sx = Math.sin(az * Math.PI / 180), sy = -Math.cos(az * Math.PI / 180);
    let hmax = 0; for (let i = 0; i < n; i++) { const z = Math.max(H[i], CT[i]); if (z > hmax) hmax = z; }
    const maxSteps = Math.ceil(Math.min(300, (hmax - Z_PERSON) / te) / cs) + 1;
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const i = r * w + c;
      if (!inner[i] || H[i] > 0) continue;
      let t = CT[i] > Z_PERSON ? TAU_TREE : 1;
      for (let s = 1; s <= maxSteps && t > 0; s++) {
        const cc = Math.round(c + sx * s), rr = Math.round(r + sy * s);
        if (cc < 0 || rr < 0 || cc >= w || rr >= h) break;
        const j = rr * w + cc, z = Z_PERSON + s * cs * te;
        if (H[j] > z) { t = 0; break; }
        if (CT[j] > z && CB[j] < z && t > TAU_TREE) t = TAU_TREE;
      }
      tau[i] = t;
    }
    return tau;
  }

  /* ---------------- radiation & comfort ---------------- */
  function tmrtCell(ta, rh, dni, dhi, ghi, elev, svf, tau, lc) {
    const p = LC[lc], taK = ta + 273.15;
    const ea = 6.112 * Math.exp(17.62 * ta / (243.12 + ta)) * rh / 100;
    const Lsky = 1.24 * Math.pow(ea / taK, 1 / 7) * SIGMA * taK ** 4;
    const day = Math.min(1, ghi / 800);
    const Lwall = 0.95 * SIGMA * (taK + WALL_EX * day) ** 4;
    const sinE = Math.max(0, Math.sin(elev * Math.PI / 180));
    const Gg = dni * sinE * tau + dhi * svf;
    const tg = lc === 2 ? ta - 1 : ta + p.kg * (1 - p.albedo) * Gg + GROUND_SHADE_EX * Math.min(1, ghi / 700) * (1 - tau);
    const Lg = p.em * SIGMA * (tg + 273.15) ** 4;
    const Kup = dhi * svf, Kdn = p.albedo * Gg, Ks = 0.5 * dhi * svf + 0.5 * p.albedo * Gg;
    const Lup = svf * Lsky + (1 - svf) * Lwall, Ls = 0.5 * Lup + 0.5 * Lg;
    const e = Math.max(0, elev);
    const fp = 0.308 * Math.cos(e * (1 - e * e / 48402) * Math.PI / 180);
    const R = AK * (0.06 * Kup + 0.06 * Kdn + 0.88 * Ks) + EP * (0.06 * Lup + 0.06 * Lg + 0.88 * Ls) + AK * fp * dni * tau * (elev > 0 ? 1 : 0);
    return Math.pow(R / (EP * SIGMA), 0.25) - 273.15 + PILOT_CAL_K * day;
  }

  /**
   * weather: { times: ["2026-06-27T00:00", ...] local, utcOffsetSec, ta[], rh[], wind[] (m/s, 10 m), ghi[], dni[], dhi[] }
   * Radiation values are means over the preceding hour (Open-Meteo convention) → sun at mid-hour.
   */
  function simulate(grid, weather, lat, lng, onProgress) {
    const n = grid.w * grid.h;
    const svf = grid.svf || (grid.svf = skyView(grid));
    const out = { hours: [], tmrt: [], utci: [], tau: [], sun: [] };
    const nh = weather.times.length;
    for (let k = 0; k < nh; k++) {
      const tLocal = weather.times[k];
      const utc = new Date(Date.parse(tLocal + ":00Z") - weather.utcOffsetSec * 1000 - 1800 * 1000);
      const sp = sunPosition(utc, lat, lng);
      const ta = weather.ta[k], rh = weather.rh[k], v = weather.wind[k];
      const ghi = weather.ghi[k] || 0, dni = sp.elev > 0 ? (weather.dni[k] || 0) : 0, dhi = weather.dhi[k] || 0;
      const tau = shadowTau(grid, sp.az, sp.elev);
      const T = new Float32Array(n).fill(NaN), U = new Float32Array(n).fill(NaN);
      for (let i = 0; i < n; i++) {
        if (!grid.inner[i] || grid.H[i] > 0) continue;
        const tm = tmrtCell(ta, rh, dni, dhi, ghi, sp.elev, svf[i], tau[i], grid.LC[i]);
        T[i] = tm; U[i] = UTCI.utci(ta, tm, v, rh);
      }
      out.hours.push(+tLocal.slice(11, 13)); out.tmrt.push(T); out.utci.push(U); out.tau.push(tau);
      out.sun.push(sp);
      if (onProgress) onProgress((k + 1) / nh);
    }
    return out;
  }

  /** Corners (TL, TR, BR, BL) in lng/lat for a MapLibre image source. */
  function gridCorners(grid) {
    const { x0, y0, cs, w, h, P } = grid;
    return [P.inv(x0, y0), P.inv(x0 + w * cs, y0), P.inv(x0 + w * cs, y0 - h * cs), P.inv(x0, y0 - h * cs)];
  }

  const api = { buildGrid, addTree, skyView, shadowTau, sunPosition, tmrtCell, simulate, gridCorners, makeProjection, fillRings };

  /* ---------------- worker protocol ---------------- */
  if (typeof self !== "undefined" && typeof window === "undefined" && typeof importScripts === "function") {
    importScripts("utci.js"); UTCI = self.UTCI;
    self.onmessage = (ev) => {
      const { features, weather, opts } = ev.data;
      try {
        const grid = buildGrid(features, opts);
        self.postMessage({ type: "progress", stage: "sky view", p: 0 });
        grid.svf = skyView(grid);
        const lat = grid.lat0, lng = grid.lng0;
        const res = simulate(grid, weather, lat, lng, p => self.postMessage({ type: "progress", stage: "hours", p }));
        const msg = {
          type: "done", w: grid.w, h: grid.h, cs: grid.cs, corners: gridCorners(grid),
          site: grid.site, inner: grid.inner, H: grid.H, tree0: grid.tree0, LC: grid.LC, svf: grid.svf,
          hours: res.hours, tmrt: res.tmrt, utci: res.utci, tau: res.tau, sun: res.sun,
        };
        const transfer = [...res.tmrt, ...res.utci, ...res.tau].map(a => a.buffer);
        self.postMessage(msg, transfer);
      } catch (e) { self.postMessage({ type: "error", message: String(e && e.message || e) }); }
    };
  }
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.SiteHeatEngine = api;
})(typeof self !== "undefined" ? self : this);
