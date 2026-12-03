/* SiteHeat insights: summer-long exposure, hotspots and plain-language summaries.
 * Works on a normalised result grid R (see app.js) for both engines. */
(function (root) {
  "use strict";
  const E = root.SiteHeatEngine, U = root.UTCI;
  const DAY = [10, 19];

  /* ---------------------------------------------------------------- coordinates */
  function gridToLngLat(R, c, r) {
    if (R.utm) return proj4("EPSG:25832", "EPSG:4326", [R.utm.x0 + c * R.cs, R.utm.y0 - r * R.cs]);
    const [tl, tr, , bl] = R.corners;
    return [tl[0] + (tr[0] - tl[0]) * c / R.w, tl[1] - (tl[1] - bl[1]) * r / R.h];
  }
  function gridToUTM(R, c, r) {
    if (R.utm) return [R.utm.x0 + c * R.cs, R.utm.y0 - r * R.cs];
    const ll = gridToLngLat(R, c, r); return proj4("EPSG:4326", "EPSG:25832", ll);
  }

  /* ---------------------------------------------------------------- location climate */
  function climate(summer) {
    if (!summer) return null;
    const d = summer.raw.daily, days = d.time.map((t, i) => ({ date: t, tmax: d.temperature_2m_max[i], tmin: d.temperature_2m_min ? d.temperature_2m_min[i] : null })).filter(x => x.tmax != null);
    const hot = days.filter(x => x.tmax >= 30).length, vhot = days.filter(x => x.tmax >= 35).length;
    const trop = days.filter(x => x.tmin != null && x.tmin >= 20).length;
    let run = 0, waves = 0, longest = 0;
    for (const x of days) { if (x.tmax >= 30) { run++; if (run === 3) waves++; longest = Math.max(longest, run); } else run = 0; }
    const hottest = days.reduce((a, b) => b.tmax > a.tmax ? b : a, days[0]);
    return { days, hot, vhot, trop, waves, longest, hottest, n: days.length };
  }

  /* ---------------------------------------------------------------- summer exposure */
  /**
   * Estimates heat stress for every day of summer 2026 (10–19 h) from the hottest-day sun/shade pattern.
   * Cells are grouped by (sky view, shade state, surface) so each hour needs only ~200 UTCI evaluations.
   */
  function summerExposure(R, summer, lat, lng) {
    const H = summer.raw.hourly, cells = R.idx, N = cells.length, nh = DAY[1] - DAY[0] + 1;
    const keyH = Array.from({ length: nh }, () => new Uint16Array(N));
    const svfOf = R.engine === "screen" ? (i => R.svf[i]) : (i => R.tree0[i] ? 0.25 : 0.6);
    const lcOf = R.engine === "screen" ? (i => R.LC[i] === 3 ? 0 : Math.min(2, R.LC[i])) : (() => 0);
    for (let k = 0; k < N; k++) {
      const i = cells[k], sb = Math.round(svfOf(i) * 20), lc = lcOf(i);
      for (let h = DAY[0]; h <= DAY[1]; h++) {
        const st = R.sunlit[h][i] ? 2 : R.tree0[i] ? 1 : 0;
        keyH[h - DAY[0]][k] = sb * 9 + st * 3 + lc;
      }
    }
    const h32 = new Float32Array(N), h38 = new Float32Array(N), d38 = new Uint16Array(N), dayHot = new Uint8Array(N);
    const daily = [], lut = new Float32Array(21 * 9), counts = new Uint32Array(21 * 9);
    const i0 = H.time.indexOf(summer.raw.daily.time[0] + "T00:00");
    for (let d = 0; d < summer.raw.daily.time.length; d++) {
      dayHot.fill(0);
      let dayPeak = -99, dayPeakTa = -99;
      for (let h = DAY[0]; h <= DAY[1]; h++) {
        const j = i0 + d * 24 + h; if (j >= H.time.length) break;
        const ta = H.temperature_2m[j], rh = H.relative_humidity_2m[j], v = H.wind_speed_10m[j];
        const ghi = H.shortwave_radiation[j] || 0, dhi = H.diffuse_radiation[j] || 0, dniRaw = H.direct_normal_irradiance[j] || 0;
        if (ta == null) continue;
        const utc = new Date(Date.parse(H.time[j] + ":00Z") - summer.utcOffsetSec * 1000 - 1800e3);
        const sp = E.sunPosition(utc, lat, lng), dni = sp.elev > 0 ? dniRaw : 0;
        const keys = keyH[h - DAY[0]];
        counts.fill(0); for (let k = 0; k < N; k++) counts[keys[k]]++;
        let sum = 0;
        for (let key = 0; key < lut.length; key++) {
          if (!counts[key]) continue;
          const sb = (key / 9) | 0, st = ((key % 9) / 3) | 0, lc = key % 3;
          const tau = st === 2 ? 1 : st === 1 ? 0.03 : 0;
          const tm = E.tmrtCell(ta, rh, dni, dhi, ghi, sp.elev, sb / 20, tau, lc);
          lut[key] = U.utci(ta, tm, v, rh); sum += lut[key] * counts[key];
        }
        for (let k = 0; k < N; k++) { const u = lut[keys[k]]; if (u >= 32) h32[k]++; if (u >= 38) { h38[k]++; dayHot[k]++; } }
        const mean = sum / N; if (mean > dayPeak) dayPeak = mean; if (ta > dayPeakTa) dayPeakTa = ta;
      }
      for (let k = 0; k < N; k++) if (dayHot[k] >= 4) d38[k]++;
      daily.push({ date: summer.raw.daily.time[d], peakU: dayPeak, ta: dayPeakTa });
    }
    const full = n => { const a = new Float32Array(R.w * R.h).fill(NaN); return a; };
    const F32 = full(), F38 = full(), FD = full();
    let s32 = 0, s38 = 0, sd = 0;
    for (let k = 0; k < N; k++) { const i = cells[k]; F32[i] = h32[k]; F38[i] = h38[k]; FD[i] = d38[k]; s32 += h32[k]; s38 += h38[k]; sd += d38[k]; }
    return { h32: F32, h38: F38, days38: FD, mean32: s32 / N, mean38: s38 / N, meanDays38: sd / N, daily, approx: R.engine !== "screen" };
  }

  /* ---------------------------------------------------------------- hotspots */
  function hotspots(R, score, base, k = 5) {
    const n = R.w * R.h, cand = [];
    for (const i of R.idx) if (!R.tree0[i] && score[i] === score[i]) cand.push(score[i]);
    if (!cand.length) return [];
    cand.sort((a, b) => a - b);
    const q = cand[Math.floor(cand.length * 0.7)], top = cand[cand.length - 1];
    const thr = Math.max(q, top - (top - cand[0]) * 0.35, 0.0001);
    let m = new Uint8Array(n);
    for (const i of R.idx) if (!R.tree0[i] && score[i] >= thr) m[i] = 1;
    // 3×3 majority smoothing so outlines follow real places, not single pixels
    const sm = new Uint8Array(n);
    for (let r = 1; r < R.h - 1; r++) for (let c = 1; c < R.w - 1; c++) {
      const i = r * R.w + c; if (!R.site[i]) continue;
      let s = 0; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) s += m[i + dr * R.w + dc];
      sm[i] = s >= 5 && R.H[i] === 0 && !R.tree0[i] ? 1 : 0;
    }
    m = sm;
    const lab = new Int32Array(n).fill(-1), comps = [], minCells = Math.max(6, Math.round(25 / (R.cs * R.cs)));
    for (let s = 0; s < n; s++) {
      if (!m[s] || lab[s] >= 0) continue;
      const stack = [s], cells = []; lab[s] = comps.length;
      while (stack.length) {
        const i = stack.pop(); cells.push(i);
        const r = (i / R.w) | 0, c = i % R.w;
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= R.h || cc >= R.w) continue;
          const j = rr * R.w + cc; if (m[j] && lab[j] < 0) { lab[j] = comps.length; stack.push(j); }
        }
      }
      comps.push(cells);
    }
    const ph = base.peakHour, hp = R.hp[ph];
    const out = comps.filter(c => c.length >= minCells).map(cells => {
      let su = 0, ss = 0, sv = 0, sc = 0, sr = 0, scol = 0, sealed = 0, st = 0;
      for (const i of cells) {
        su += R.utci[ph][i]; st += R.tmrt[ph][i]; ss += R.sunH[i]; sc += score[i]; sr += (i / R.w) | 0; scol += i % R.w;
        if (R.svf) sv += R.svf[i]; if (!R.LC || R.LC[i] === 0) sealed++;
      }
      const nC = cells.length, area = nC * R.cs * R.cs;
      return { cells, area, peakU: su / nC, peakT: st / nC, sunH: ss / nC, score: sc / nC, svf: R.svf ? sv / nC : null, sealed: sealed / nC,
        center: gridToLngLat(R, scol / nC + 0.5, sr / nC + 0.5), rank: area * (sc / nC) };
    }).sort((a, b) => b.rank - a.rank).slice(0, k);
    out.forEach((h, idx) => {
      h.id = idx + 1;
      const t = Math.max(hp.treeT, hp.shadeT);
      h.treeGain = hp.slope * (Math.min(h.peakT, t) - h.peakT);
      h.trees = Math.max(1, Math.round(area2trees(h.area)));
      h.reasons = reasons(h);
      // outline
      let c0 = R.w, c1 = 0, r0 = R.h, r1 = 0;
      for (const i of h.cells) { const r = (i / R.w) | 0, c = i % R.w; if (c < c0) c0 = c; if (c > c1) c1 = c; if (r < r0) r0 = r; if (r > r1) r1 = r; }
      const w = c1 - c0 + 1, hh = r1 - r0 + 1, mk = new Uint8Array(w * hh);
      for (const i of h.cells) { const r = (i / R.w) | 0, c = i % R.w; mk[(r - r0) * w + (c - c0)] = 1; }
      h.box = [c0, r0, w, hh]; h.mask = mk;
    });
    return out;
  }
  const area2trees = a => a * 0.5 / 38;            // shade half the area with 7 m crowns
  function reasons(h) {
    const r = [];
    if (h.sunH >= 8) r.push("in full sun almost all day"); else if (h.sunH >= 6) r.push(`in direct sun ${Math.round(h.sunH)} of 10 daytime hours`);
    if (h.svf != null && h.svf >= 0.75) r.push("wide open to the sky, nothing casts shade");
    if (h.sealed >= 0.8) r.push("sealed, heat-storing surface");
    r.push("no tree canopy");
    return r;
  }

  /* ---------------------------------------------------------------- plain language */
  const cls = u => u >= 46 ? "extreme" : u >= 38 ? "very strong" : u >= 32 ? "strong" : u >= 26 ? "moderate" : "little or no";
  function summary(R, b, sum, clim, hs) {
    const day = R.meta.date === "reference hot day" ? "a reference hot day" : new Date(R.meta.date).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
    const p = [];
    p.push(`On <b>${day}</b>, the hottest day of summer 2026 here (air ${R.meta.tmax.toFixed(1)} °C), open ground on this site felt like <b>${Math.round(b.peakU)} °C</b> at ${String(b.peakHour).padStart(2, "0")}:00 on average: <b>${cls(Math.round(b.peakU))} heat stress</b>.`);
    p.push(`${Math.round(100 * b.hotShare)} % of the open ground spends six hours or more above 38 °C felt temperature; trees shade ${Math.round(100 * b.canopy)} % of it.`);
    if (sum) p.push(`Across the whole summer, an average spot had <b>${Math.round(sum.mean32)} hours of strong heat stress</b> and <b>${Math.round(sum.meanDays38)} days</b> with at least four hours of very strong heat stress${sum.approx ? " (estimated)" : ""}.`);
    if (clim) p.push(`The weather here brought ${clim.hot} hot days (≥ 30 °C), ${clim.vhot} days ≥ 35 °C and ${clim.trop} tropical nights.`);
    if (hs && hs.length) {
      const a = hs.reduce((s, h) => s + h.area, 0), t = hs.reduce((s, h) => s + h.trees, 0);
      p.push(`The ${hs.length} hotspots below cover ${Math.round(a).toLocaleString("en")} m². About <b>${t} trees</b> there would cut peak felt temperature by roughly <b>${Math.abs(hs[0].treeGain).toFixed(0)} °C</b> where they stand.`);
    }
    return p;
  }

  root.SiteHeatInsights = { climate, summerExposure, hotspots, summary, gridToLngLat, gridToUTM, cls };
})(typeof self !== "undefined" ? self : this);
