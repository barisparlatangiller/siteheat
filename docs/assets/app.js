/* SiteHeat app — draw a site anywhere in Germany → hourly heat stress, hotspots, summer, interventions, downloads. */
(() => {
  "use strict";
  const E = window.SiteHeatEngine, DATA = window.SiteHeatData, X = window.SiteHeatExport, I = window.SiteHeatInsights, CFG = window.SiteHeatConfig || {};
  const PILOT = "data/frankfurt-altstadt/";
  const DAY = [10, 19];
  const MAX_AREA = 350000;
  proj4.defs("EPSG:25832", "+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs");
  const toUTM = (lng, lat) => proj4("EPSG:4326", "EPSG:25832", [lng, lat]);
  const fromUTM = (x, y) => proj4("EPSG:25832", "EPSG:4326", [x, y]);
  const $ = id => document.getElementById(id);
  const fmt = (v, d = 1) => (v === v && v != null) ? v.toFixed(d) : "–";
  const pad = n => String(n).padStart(2, "0");
  const nice = n => Math.round(n).toLocaleString("en");
  const dateLabel = (d, o = { day: "numeric", month: "short" }) => d === "reference hot day" ? "Reference hot day" : new Date(d + "T12:00").toLocaleDateString("en-GB", o);

  const S = {
    result: null, scen: null, base: null, summer: null, sumExp: null, clim: null, hot: [], layer: "utci", hour: 16, place: "hot",
    p: { tree: 0, sail: 0, unseal: 0 }, rings: null, name: "", osm: null, wx: null, day: null, pilot: null, tab: "overview", markers: [],
  };

  const EXAMPLES = [
    { name: "Frankfurt · Römerberg", b: [8.6800, 50.1090, 8.6845, 50.1118], tag: "1 m Precision" },
    { name: "Berlin · Alexanderplatz", b: [13.4100, 52.5205, 13.4158, 52.5236] },
    { name: "München · Marienplatz", b: [11.5735, 48.1361, 11.5781, 48.1386] },
    { name: "Köln · Domplatte", b: [6.9555, 50.9403, 6.9603, 50.9425] },
    { name: "Hamburg · Rathausmarkt", b: [9.9902, 53.5494, 9.9950, 53.5516] },
    { name: "Leipzig · Augustusplatz", b: [12.3790, 51.3375, 12.3835, 51.3400] },
  ];

  /* ================================================================== colour ramps */
  const RAMPS = {
    utci: { lo: 18, hi: 52, unit: "°C", title: "Felt temperature (UTCI)", stops: [[18, "#3d6b8c"], [26, "#9cc5a1"], [32, "#f6e08a"], [38, "#f39246"], [46, "#c9182b"], [52, "#5a0b22"]],
      classes: [["< 26", "no/moderate"], ["26–32", "moderate"], ["32–38", "strong"], ["38–46", "very strong"], ["≥ 46", "extreme"]] },
    tmrt: { lo: 20, hi: 76, unit: "°C", title: "Radiant temperature (Tmrt)", stops: [[20, "#2b3a8f"], [34, "#6fa8d6"], [44, "#fbe89a"], [54, "#f4874b"], [64, "#cf2a2a"], [76, "#5c0a1e"]] },
    h38: { lo: 0, hi: 10, unit: "h", title: "Hours at UTCI ≥ 38 °C on this day (10–19 h)", stops: [[0, "#f4f1ea"], [2, "#f7d8a8"], [5, "#f08a4b"], [8, "#c11a2b"], [10, "#5a0b22"]] },
    summer: { lo: 0, hi: 400, unit: "h", title: "Summer 2026: hours at UTCI ≥ 32 °C (10–19 h)", stops: [[0, "#f4f1ea"], [0.25, "#f7d8a8"], [0.55, "#f08a4b"], [0.8, "#c11a2b"], [1, "#5a0b22"]], rel: true },
    sun: { lo: 0, hi: 10, unit: "h", title: "Direct sun on this day (10–19 h)", stops: [[0, "#23404f"], [3, "#5e7f86"], [6, "#d9c58a"], [10, "#ffd34d"]] },
  };
  const LUT = {};
  function buildLUT(k) {
    const r = RAMPS[k], t = new Uint8Array(256 * 3), rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const st = r.rel ? r.stops.map(([v, c]) => [r.lo + v * (r.hi - r.lo), c]) : r.stops;
    for (let i = 0; i < 256; i++) {
      const v = r.lo + (r.hi - r.lo) * i / 255;
      let j = 0; while (j < st.length - 2 && v > st[j + 1][0]) j++;
      const [v0, c0] = st[j], [v1, c1] = st[j + 1], f = Math.min(1, Math.max(0, (v - v0) / (v1 - v0))), a = rgb(c0), b = rgb(c1);
      for (let c = 0; c < 3; c++) t[i * 3 + c] = Math.round(a[c] + (b[c] - a[c]) * f);
    }
    LUT[k] = t;
  }
  Object.keys(RAMPS).forEach(buildLUT);
  const GRADE_COL = { A: "#1f8a70", B: "#7aa95c", C: "#e0a43a", D: "#ff5a1f", E: "#a1102a" };

  /* ================================================================== map */
  const sub = ["a", "b", "c", "d"];
  const BASE_STYLE = {
    version: 8,
    sources: {
      sat: { type: "raster", tileSize: 256, maxzoom: 19, attribution: "Imagery © Esri, Maxar, Earthstar Geographics",
        tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"] },
      labels: { type: "raster", tileSize: 256, maxzoom: 20, attribution: "© OpenStreetMap contributors © CARTO",
        tiles: sub.map(s => `https://${s}.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}@2x.png`) },
      carto: { type: "raster", tileSize: 256, maxzoom: 20, attribution: "© OpenStreetMap contributors © CARTO",
        tiles: sub.map(s => `https://${s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png`) },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": "#1b1b1d" } },
      { id: "sat", type: "raster", source: "sat" },
      { id: "carto", type: "raster", source: "carto", layout: { visibility: "none" }, paint: { "raster-saturation": -0.3 } },
    ],
  };
  const map = new maplibregl.Map({
    container: "map", style: BASE_STYLE, center: [10.4, 51.2], zoom: 5.4, preserveDrawingBuffer: true,
    attributionControl: { compact: true }, maxBounds: [[2, 45], [19, 57]], fadeDuration: 0,
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), "bottom-right");
  map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");

  map.on("load", async () => {
    map.addSource("result", { type: "image", url: blankPNG(), coordinates: [[0, 1], [1, 1], [1, 0], [0, 0]] });
    map.addLayer({ id: "result", type: "raster", source: "result", paint: { "raster-resampling": "nearest", "raster-fade-duration": 0, "raster-opacity": 0.78 } });
    map.addLayer({ id: "labels", type: "raster", source: "labels", paint: { "raster-opacity": 0.9 } });
    for (const id of ["pilot", "site", "sketch", "hot"]) map.addSource(id, { type: "geojson", data: empty() });
    map.addLayer({ id: "pilot", type: "line", source: "pilot", paint: { "line-color": "#ffb340", "line-width": 1.2, "line-dasharray": [3, 2], "line-opacity": 0.85 } });
    map.addLayer({ id: "hot-fill", type: "fill", source: "hot", paint: { "fill-color": "#ff5a1f", "fill-opacity": 0.08 } });
    map.addLayer({ id: "hot-line", type: "line", source: "hot", paint: { "line-color": "#ffffff", "line-width": ["case", ["boolean", ["feature-state", "sel"], false], 3, 1.6], "line-dasharray": [2, 1.2] } });
    map.addLayer({ id: "site-halo", type: "line", source: "site", paint: { "line-color": "#000", "line-width": 5, "line-opacity": 0.35 } });
    map.addLayer({ id: "site-line", type: "line", source: "site", paint: { "line-color": "#ffffff", "line-width": 2.2 } });
    map.addLayer({ id: "sketch-fill", type: "fill", source: "sketch", filter: ["==", "$type", "Polygon"], paint: { "fill-color": "#ff5a1f", "fill-opacity": 0.15 } });
    map.addLayer({ id: "sketch-line", type: "line", source: "sketch", paint: { "line-color": "#ffb340", "line-width": 2.2, "line-dasharray": [2, 1] } });
    map.addLayer({ id: "sketch-pt", type: "circle", source: "sketch", filter: ["==", "$type", "Point"], paint: { "circle-radius": 5, "circle-color": "#fff", "circle-stroke-color": "#ff5a1f", "circle-stroke-width": 2 } });
    try {
      S.pilot = await (await fetch(PILOT + "manifest.json")).json();
      S.pilot.cal = await (await fetch(PILOT + "calibration.json")).json();
      const c = S.pilot.corners;
      map.getSource("pilot").setData({ type: "Feature", geometry: { type: "LineString", coordinates: [...c, c[0]] } });
    } catch (e) { console.warn("pilot data unavailable", e); }
    fromHash();
    window.addEventListener("hashchange", () => { if (location.hash.includes("s=") && location.hash.slice(1) !== lastHash) fromHash(); });
  });
  let lastHash = "";
  function empty() { return { type: "FeatureCollection", features: [] }; }
  function blankPNG() { const c = document.createElement("canvas"); c.width = c.height = 1; return c.toDataURL(); }

  /* ================================================================== small UI helpers */
  let toastT;
  function toast(msg, ms = 3800) { const t = $("toast"); t.innerHTML = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms); }
  function progress(title, steps, active, frac) {
    const box = $("progress");
    if (!steps) { box.hidden = true; return; }
    box.hidden = false; $("p-title").textContent = title;
    $("p-steps").innerHTML = steps.map((s, i) => `<li class="${i < active ? "done" : i === active ? "on" : ""}">${s}</li>`).join("");
    $("p-bar").style.width = Math.round(100 * Math.min(1, (active + (frac || 0)) / steps.length)) + "%";
  }
  const tick = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

  $("examples").innerHTML = EXAMPLES.map((e, i) => `<button data-i="${i}">${e.name}${e.tag ? `<em>${e.tag}</em>` : ""}</button>`).join("");
  $("examples").addEventListener("click", ev => { const b = ev.target.closest("button"); if (b) { const e = EXAMPLES[+b.dataset.i]; runSite(rect(e.b), e.name); } });
  const rect = ([a, b, c, d]) => [[[a, b], [c, b], [c, d], [a, d], [a, b]]];

  /* ================================================================== search */
  let qT, qRes = [], qSel = -1;
  $("q").addEventListener("input", () => {
    clearTimeout(qT);
    const q = $("q").value.trim();
    if (q.length < 3) { $("q-results").hidden = true; return; }
    qT = setTimeout(async () => {
      try {
        qRes = await DATA.geocode(q); qSel = -1;
        $("q-results").innerHTML = qRes.map((r, i) => `<li data-i="${i}">${r.label}</li>`).join("") || "<li class='none'>No results in Germany</li>";
        $("q-results").hidden = false;
      } catch (e) { console.warn(e); }
    }, 280);
  });
  $("q").addEventListener("keydown", ev => {
    if ($("q-results").hidden || !qRes.length) return;
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); qSel = (qSel + (ev.key === "ArrowDown" ? 1 : -1) + qRes.length) % qRes.length; [...$("q-results").children].forEach((li, i) => li.classList.toggle("sel", i === qSel)); }
    if (ev.key === "Enter") pickResult(qRes[Math.max(0, qSel)]);
  });
  $("q-results").addEventListener("click", ev => { const li = ev.target.closest("li[data-i]"); if (li) pickResult(qRes[+li.dataset.i]); });
  function pickResult(r) {
    $("q-results").hidden = true; $("q").value = r.label; $("q").blur();
    const dLat = 110 / 110540, dLng = 110 / (111320 * Math.cos(r.lat * Math.PI / 180));
    runSite(rect([r.lng - dLng, r.lat - dLat, r.lng + dLng, r.lat + dLat]), r.label.split(",").slice(0, 2).join(","));
  }
  document.addEventListener("click", ev => { if (!ev.target.closest(".search")) $("q-results").hidden = true; });

  /* ================================================================== drawing */
  let draw = null;
  function startDraw(mode) {
    cancelDraw();
    draw = { mode, pts: [] };
    map.getCanvas().style.cursor = "crosshair"; map.doubleClickZoom.disable();
    $(mode === "rect" ? "b-rect" : "b-poly").classList.add("active");
    hint(mode === "rect" ? "Click two opposite corners" : "Click the corners · double-click to finish · Esc to cancel");
    if (map.getZoom() < 14) toast("Zoom in to street level, or search a place first.");
  }
  function hint(t) { const h = $("draw-hint"); if (t) { h.textContent = t; h.hidden = false; } else h.hidden = true; }
  function cancelDraw() {
    if (!draw) return;
    draw = null; map.getCanvas().style.cursor = ""; setTimeout(() => map.doubleClickZoom.enable(), 300);
    $("b-rect").classList.remove("active"); $("b-poly").classList.remove("active");
    map.getSource("sketch") && map.getSource("sketch").setData(empty()); hint(null);
  }
  function sketch(cursor) {
    if (!draw) return;
    const f = [];
    if (draw.mode === "rect" && draw.pts.length === 1 && cursor) {
      const [a, b] = draw.pts[0], [c, d] = cursor, rr = rect([Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]);
      f.push({ type: "Feature", geometry: { type: "Polygon", coordinates: rr } });
      const ar = ringArea(rr[0]); hint(`${(ar / 1e4).toFixed(2)} ha${ar > MAX_AREA ? " · too large (max. 35 ha)" : ""}`);
    } else if (draw.mode === "poly") {
      const pts = cursor ? [...draw.pts, cursor] : draw.pts;
      if (pts.length >= 3) f.push({ type: "Feature", geometry: { type: "Polygon", coordinates: [[...pts, pts[0]]] } });
      else if (pts.length === 2) f.push({ type: "Feature", geometry: { type: "LineString", coordinates: pts } });
    }
    for (const p of draw.pts) f.push({ type: "Feature", geometry: { type: "Point", coordinates: p } });
    map.getSource("sketch").setData({ type: "FeatureCollection", features: f });
  }
  map.on("mousemove", ev => { if (draw) sketch([ev.lngLat.lng, ev.lngLat.lat]); else hover(ev); });
  map.on("click", ev => {
    if (!draw) return;
    const p = [ev.lngLat.lng, ev.lngLat.lat];
    if (draw.mode === "rect") {
      draw.pts.push(p);
      if (draw.pts.length === 2) { const [[a, b], [c, d]] = draw.pts; cancelDraw(); runSite(rect([Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]), "My site"); }
    } else {
      if (draw.pts.length >= 3) { const p0 = map.project(draw.pts[0]), pc = map.project(p); if (Math.hypot(p0.x - pc.x, p0.y - pc.y) < 10) return finishPoly(); }
      draw.pts.push(p); sketch();
    }
  });
  map.on("dblclick", ev => { if (draw && draw.mode === "poly") { ev.preventDefault(); finishPoly(); } });
  function finishPoly() {
    const pts = draw.pts.filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
    cancelDraw();
    if (pts.length < 3) return toast("A polygon needs at least three corners.");
    runSite([[...pts, pts[0]]], "My site");
  }
  document.addEventListener("keydown", ev => {
    const typing = (ev.target.tagName === "INPUT" && ev.target.type !== "range" && ev.target.type !== "checkbox") || ev.target.tagName === "SELECT";
    if (ev.key === "Escape") { cancelDraw(); $("q-results").hidden = true; }
    if (typing) return;
    if (ev.key === "Enter" && draw && draw.mode === "poly") finishPoly();
    if (ev.key === "r" || ev.key === "R") startDraw("rect");
    if (ev.key === "p" || ev.key === "P") startDraw("poly");
    if (ev.key === " " && S.result) { ev.preventDefault(); togglePlay(); }
    if ((ev.key === "ArrowRight" || ev.key === "ArrowLeft") && S.result && ev.target.type !== "range") setHour((S.hour + (ev.key === "ArrowRight" ? 1 : 23)) % 24);
  });
  $("b-rect").onclick = () => startDraw("rect");
  $("b-poly").onclick = () => startDraw("poly");
  $("b-clear").onclick = () => clearSite();

  function clearSite() {
    stopPlay();
    S.result = S.scen = S.rings = S.sumExp = null; S.hot = [];
    map.getSource("site").setData(empty()); map.getSource("hot").setData(empty());
    S.markers.forEach(m => m.remove()); S.markers = [];
    map.getSource("result").updateImage({ url: blankPNG(), coordinates: [[0, 1], [1, 1], [1, 0], [0, 0]] });
    $("result").hidden = true; $("empty").hidden = false; $("mapbar").hidden = true; $("legend").hidden = true;
    history.replaceState(null, "", location.pathname); lastHash = "";
  }

  /* ================================================================== geometry utils */
  function ringArea(r) {
    const lat0 = r[0][1] * Math.PI / 180, kx = 111320 * Math.cos(lat0), ky = 110540;
    let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] * kx) * (r[i][1] * ky) - (r[i][0] * kx) * (r[j][1] * ky);
    return Math.abs(a / 2);
  }
  const centroid = r => { let x = 0, y = 0; const n = r.length - 1; for (let i = 0; i < n; i++) { x += r[i][0]; y += r[i][1]; } return [x / n, y / n]; };
  function insidePilot(rings) {
    if (!S.pilot) return false;
    const [L, B, R, T] = S.pilot.bounds_utm, m = 32;
    return rings[0].every(([lng, lat]) => { const [x, y] = toUTM(lng, lat); return x > L + m && x < R - m && y > B + m && y < T - m; });
  }

  /* ================================================================== run */
  async function runSite(rings, name, opts = {}) {
    const area = ringArea(rings[0]), [clng, clat] = centroid(rings[0]);
    if (!DATA.inGermany(clng, clat)) return toast("SiteHeat currently covers Germany.");
    if (area > MAX_AREA) return toast(`This site is ${(area / 1e4).toFixed(1)} ha. Please keep it under 35 ha (about 600 × 600 m).`, 5000);
    if (area < 400) return toast("This site is very small. Draw at least about 20 × 20 m.");
    stopPlay();
    S.rings = rings; S.name = name; S.scen = null; S.sumExp = null; S.hot = [];
    resetSliders();
    map.getSource("site").setData({ type: "Feature", geometry: { type: "Polygon", coordinates: rings } });
    map.getSource("hot").setData(empty()); S.markers.forEach(m => m.remove()); S.markers = [];
    const xs = rings[0].map(p => p[0]), ys = rings[0].map(p => p[1]);
    map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: { top: 90, bottom: 110, left: 60, right: 60 }, duration: 1200, maxZoom: 18.5 });
    try {
      if (!opts.forceScreen && insidePilot(rings)) await runPrecision(rings);
      else await runScreen(rings, opts.day);
      await finishRun();
    } catch (e) {
      console.error(e); progress(null); toast("Could not analyse this site: " + e.message, 7000);
    }
  }

  async function getSummer(lat, lng) {
    const key = lat.toFixed(1) + "," + lng.toFixed(1);
    if (S.wx && S.wx.key === key) return S.wx;
    try { S.wx = Object.assign(await DATA.fetchSummer(lat, lng), { key }); } catch (e) { console.warn(e); S.wx = null; }
    return S.wx;
  }

  async function runPrecision(rings) {
    const steps = ["Loading the 1 m SOLWEIG simulation", "Cutting out your site", "Summer weather for this place"];
    const title = "Precision analysis · 1 m";
    progress(title, steps, 0);
    const M = S.pilot, [L, , , T] = M.bounds_utm, [lo, hi] = M.ranges.tmrt, [ulo, uhi] = M.ranges.utci;
    const utm = rings.map(r => r.map(([lng, lat]) => toUTM(lng, lat)));
    const xs = utm[0].map(p => p[0]), ys = utm[0].map(p => p[1]), m = 20;
    const c0 = Math.max(0, Math.floor(Math.min(...xs) - m - L)), c1 = Math.min(M.width, Math.ceil(Math.max(...xs) + m - L));
    const r0 = Math.max(0, Math.floor(T - Math.max(...ys) - m)), r1 = Math.min(M.height, Math.ceil(T - Math.min(...ys) + m));
    const w = c1 - c0, h = r1 - r0, n = w * h;
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    const crop = img => { ctx.clearRect(0, 0, w, h); ctx.drawImage(img, c0, r0, w, h, 0, 0, w, h); return ctx.getImageData(0, 0, w, h).data; };
    const load = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("missing " + src)); im.src = src; });
    const hours = [...Array(24).keys()], tmrt = [], utci = [], sunlit = [];
    const [clng, clat] = centroid(rings[0]);
    const wxP = getSummer(clat, clng);
    const trees = crop(await load(PILOT + "trees.png"));
    let k = 0;
    const imgs = await Promise.all(hours.map(async hh => {
      const key = `20260627_${pad((hh + 23) % 24)}`;
      const r = await Promise.all([load(`${PILOT}frames/tmrt_${key}.png`), load(`${PILOT}frames/utci_${key}.png`)]);
      progress(title, steps, 0, ++k / 24); return r;
    }));
    progress(title, steps, 1); await tick();
    hours.forEach(hh => {
      const dt = crop(imgs[hh][0]), du = crop(imgs[hh][1]), T_ = new Float32Array(n), U_ = new Float32Array(n), Sn = new Uint8Array(n);
      const thr = (S.pilot.cal.hours[(hh + 23) % 24] || {}).sun_threshold;
      for (let i = 0; i < n; i++) {
        const a = dt[i * 4], b = du[i * 4];
        T_[i] = a ? lo + (a - 1) / 254 * (hi - lo) : NaN; U_[i] = b ? ulo + (b - 1) / 254 * (uhi - ulo) : NaN;
        Sn[i] = thr != null && T_[i] >= thr ? 1 : 0;
      }
      tmrt[hh] = T_; utci[hh] = U_; sunlit[hh] = Sn;
    });
    const site = new Uint8Array(n), tree0 = new Uint8Array(n), H = new Uint8Array(n);
    E.fillRings({ x0: L + c0, y0: T - r0, cs: 1, w, h }, utm, i => { site[i] = 1; });
    for (let i = 0; i < n; i++) { tree0[i] = trees[i * 4 + 3] > 0 ? 1 : 0; H[i] = tmrt[13][i] === tmrt[13][i] ? 0 : 1; }
    const corners = [[L + c0, T - r0], [L + c1, T - r0], [L + c1, T - r1], [L + c0, T - r1]].map(([x, y]) => fromUTM(x, y));
    progress(title, steps, 2);
    S.summer = await wxP; S.day = "2026-06-27";
    S.result = {
      engine: "precision", w, h, cs: 1, corners, site, H, tree0, hours, tmrt, utci, sunlit, utm: { x0: L + c0, y0: T - r0 }, lat: clat, lng: clng,
      meta: { date: "2026-06-27", tmax: 40.8, weather: "DWD station Frankfurt/Main (01420), provisional", source: "SOLWEIG 1 m · LiDAR (HVBG) · ALKIS · Frankfurt tree register · DWD" },
    };
  }

  async function runScreen(rings, day) {
    const steps = ["Buildings, trees & green space (OpenStreetMap)", "Hourly weather, summer 2026", "Sky view, sun & shadows, 24 hours", "Felt temperature for every cell"];
    const title = "Analysing your site";
    progress(title, steps, 0);
    const [clng, clat] = centroid(rings[0]);
    const xs = rings[0].map(p => p[0]), ys = rings[0].map(p => p[1]);
    const dLat = 70 / 110540, dLng = 70 / (111320 * Math.cos(clat * Math.PI / 180));
    const bbox = [Math.min(...xs) - dLng, Math.min(...ys) - dLat, Math.max(...xs) + dLng, Math.max(...ys) + dLat];
    const key = bbox.map(v => v.toFixed(5)).join(",");
    const [osm, summer] = await Promise.all([
      S.osm && S.osm.key === key ? S.osm : DATA.fetchOSM(bbox).then(o => Object.assign(o, { key })),
      getSummer(clat, clng),
    ]);
    S.osm = osm; S.summer = summer;
    progress(title, steps, 1);
    let weather;
    if (summer) { S.day = day || summer.hottest[0].date; weather = DATA.dayWeather(summer, S.day); }
    else { weather = DATA.syntheticHotDay(clat, clng, E.sunPosition); S.day = null; toast("Weather service unreachable, using a reference hot day (35 °C).", 5000); }
    if (!osm.buildings.length && !osm.trees.length) toast("OpenStreetMap has no buildings or trees here. Results show an open, unshaded site.", 6000);
    progress(title, steps, 2);
    const res = await new Promise((resolve, reject) => {
      const wk = new Worker("assets/engine.js");
      wk.onmessage = ev => {
        const m = ev.data;
        if (m.type === "progress") progress(title, steps, m.stage === "hours" ? 2 + m.p * 0.999 : 2, m.stage === "hours" ? 0 : 0.05);
        else if (m.type === "done") { wk.terminate(); resolve(m); }
        else if (m.type === "error") { wk.terminate(); reject(new Error(m.message)); }
      };
      wk.onerror = e => { wk.terminate(); reject(new Error(e.message || "engine error")); };
      wk.postMessage({ features: { site: rings, buildings: osm.buildings, trees: osm.trees, cover: osm.cover }, weather, opts: { buffer: 60 } });
    });
    progress(title, steps, 3); await tick();
    const n = res.w * res.h, sunlit = res.tau.map(t => { const s = new Uint8Array(n); for (let i = 0; i < n; i++) s[i] = t[i] > 0.5 ? 1 : 0; return s; });
    S.result = {
      engine: "screen", w: res.w, h: res.h, cs: res.cs, corners: res.corners, site: res.site, inner: res.inner, H: res.H, lat: clat, lng: clng,
      tree0: res.tree0, LC: res.LC, svf: res.svf, hours: res.hours, tmrt: res.tmrt, utci: res.utci, sunlit, tau: res.tau, sun: res.sun, weather,
      meta: { date: weather.date, tmax: Math.max(...weather.ta), weather: weather.source, osm: osm.stats, source: "OpenStreetMap · Open-Meteo" },
    };
  }

  async function finishRun() {
    const R = S.result;
    prepare(R);
    S.base = stats(R, R.tmrt, R.utci);
    S.clim = I.climate(S.summer);
    if (S.summer) {
      const st = ["Summer 2026: every day, every cell", "Finding the hotspots"];
      progress("Almost there", st, 0); await tick();
      try { S.sumExp = I.summerExposure(R, S.summer, R.lat, R.lng); } catch (e) { console.warn(e); S.sumExp = null; }
      if (S.sumExp) { const v = Array.from(R.idx, i => S.sumExp.h32[i]).sort((a, b) => a - b); RAMPS.summer.hi = Math.max(50, Math.ceil((v[Math.floor(v.length * 0.98)] || 50) / 50) * 50); buildLUT("summer"); }
      progress("Almost there", st, 1); await tick();
    }
    S.hot = I.hotspots(R, S.sumExp ? S.sumExp.h38 : S.base.h38cell, S.base, 5);
    progress(null);
    showResult();
  }

  function showResult() {
    const R = S.result, b = S.base;
    $("empty").hidden = true; $("result").hidden = false; $("mapbar").hidden = false; $("legend").hidden = false;
    $("site-name").textContent = S.name;
    const [clng, clat] = centroid(S.rings[0]);
    $("site-meta").textContent = `${(b.area / 1e4).toFixed(2)} ha · ${clat.toFixed(4)}° N, ${clng.toFixed(4)}° E`;
    const osm = R.meta.osm;
    $("engine").innerHTML = R.engine === "precision"
      ? `<span class="badge prec">Precision · 1 m</span>${R.meta.source}`
      : `<span class="badge scr">Screen · ${R.cs} m</span>${osm.buildings} buildings, ${osm.trees} trees from OpenStreetMap · Open-Meteo weather`;
    $("ring-fg").style.strokeDashoffset = 176;
    $("summary").innerHTML = I.summary(R, b, S.sumExp, S.clim, S.hot).map(p => `<p>${p}</p>`).join("");
    $("seg-layer").querySelector('[data-l="summer"]').disabled = !S.sumExp;
    if (S.layer === "summer" && !S.sumExp) setLayer("utci");
    const sel = $("sel-day");
    if (S.summer) {
      $("day-field").hidden = false;
      const opts = S.summer.hottest.map(d => d.date); if (S.day && !opts.includes(S.day)) opts.unshift(S.day);
      sel.innerHTML = opts.map(d => { const x = S.clim.days.find(y => y.date === d); return `<option value="${d}" ${d === S.day ? "selected" : ""}>${dateLabel(d, { weekday: "short", day: "numeric", month: "short" })} · ${x ? x.tmax.toFixed(1) + " °C" : ""}${R.engine === "precision" && d === "2026-06-27" ? " · Precision" : ""}</option>`; }).join("");
    } else $("day-field").hidden = true;
    $("day-meta").textContent = `${dateLabel(R.meta.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · air temperature up to ${R.meta.tmax.toFixed(1)} °C · ${R.meta.weather}`;
    renderHotspots(); renderSummer();
    setHour(R.hours.includes(S.hour) ? S.hour : 16);
    applyScenario();
    toHash();
  }
  $("sel-day").onchange = () => { const d = $("sel-day").value; runSite(S.rings, S.name, { day: d, forceScreen: !(S.result.engine === "precision" && d === "2026-06-27") }); };

  /* ================================================================== analysis */
  function prepare(R) {
    const n = R.w * R.h, idx = [];
    for (let i = 0; i < n; i++) if (R.site[i] && R.tmrt[13][i] === R.tmrt[13][i]) idx.push(i);
    R.idx = Int32Array.from(idx);
    R.dayMeanT = new Float32Array(n); R.sunH = new Float32Array(n).fill(NaN);
    for (const i of R.idx) {
      let s = 0, c = 0, sh = 0;
      for (let h = DAY[0]; h <= DAY[1]; h++) { s += R.tmrt[h][i]; c++; sh += R.sunlit[h][i]; }
      R.dayMeanT[i] = s / c; R.sunH[i] = sh;
    }
    R.hp = R.hours.map(h => {
      const T = R.tmrt[h], U = R.utci[h], shade = [], tree = [];
      let sx = 0, sy = 0, sxx = 0, sxy = 0, k = 0;
      for (let j = 0; j < R.idx.length; j += Math.max(1, Math.floor(R.idx.length / 6000))) {
        const i = R.idx[j], t = T[i], u = U[i];
        sx += t; sy += u; sxx += t * t; sxy += t * u; k++;
        if (!R.sunlit[h][i]) { shade.push(t); if (R.tree0[i]) tree.push(t); }
      }
      const slope = (k * sxy - sx * sy) / Math.max(1e-6, k * sxx - sx * sx);
      const med = a => { if (!a.length) return NaN; a.sort((x, y) => x - y); return a[a.length >> 1]; };
      const cal = R.engine === "precision" ? (S.pilot.cal.hours[(h + 23) % 24] || {}) : {};
      let shadeT = cal.bldg_shade_tmrt ?? med(shade), treeT = cal.tree_shade_tmrt ?? med(tree);
      if (!(shadeT === shadeT) && R.engine === "screen") { const W = R.weather, sp = R.sun[h]; shadeT = E.tmrtCell(W.ta[h], W.rh[h], 0, W.dhi[h], W.ghi[h], sp.elev, 0.5, 0, 0); }
      if (!(treeT === treeT)) treeT = shadeT;
      return { slope: isFinite(slope) && slope > 0.05 && slope < 1 ? slope : 0.25, treeT, shadeT };
    });
  }

  function stats(R, T, U) {
    const N = R.idx.length, hourly = [], hourlyT = [];
    for (const h of R.hours) { let su = 0, st = 0; for (const i of R.idx) { su += U[h][i]; st += T[h][i]; } hourly.push(su / N); hourlyT.push(st / N); }
    const h38 = new Float32Array(R.w * R.h).fill(NaN);
    let s38 = 0, s32 = 0, hot = 0, tree = 0, sun = 0;
    for (const i of R.idx) {
      let a = 0, b = 0;
      for (let h = DAY[0]; h <= DAY[1]; h++) { const u = U[h][i]; if (u >= 38) a++; if (u >= 32) b++; }
      h38[i] = a; s38 += a; s32 += b; if (a >= 6) hot++; if (R.tree0[i]) tree++; sun += R.sunH[i];
    }
    let peak = 0; hourly.forEach((v, i) => { if (v > hourly[peak]) peak = i; });
    const atPeak = Array.from(R.idx, i => U[peak][i]).sort((a, b) => a - b);
    let siteCells = 0; for (let i = 0; i < R.site.length; i++) siteCells += R.site[i];
    return {
      area: siteCells * R.cs * R.cs, open: N * R.cs * R.cs, canopy: tree / N, sunHours: sun / N, h38: s38 / N, h32: s32 / N, hotShare: hot / N,
      hourly, hourlyT, peakHour: R.hours[peak], peakU: hourly[peak], peakT: hourlyT[peak], p90U: atPeak[Math.floor(atPeak.length * 0.9)] || NaN, h38cell: h38,
    };
  }
  const grade = h => h < 1 ? "A" : h < 3 ? "B" : h < 5 ? "C" : h < 7 ? "D" : "E";

  /* ================================================================== interventions */
  function hash(i) { let x = (i + 1) * 2654435761 >>> 0; x ^= x >>> 16; x = Math.imul(x, 2246822519) >>> 0; return x / 4294967296; }
  function applyScenario() {
    const R = S.result; if (!R) return;
    const { tree, sail, unseal } = S.p;
    if (tree + sail + unseal === 0) { S.scen = null; updateDelta(); render(); return; }
    const open = Array.from(R.idx).filter(i => !R.tree0[i]);
    if (S.place === "hot") open.sort((a, b) => R.dayMeanT[b] - R.dayMeanT[a]); else open.sort((a, b) => hash(a) - hash(b));
    const N = open.length, role = new Uint8Array(R.w * R.h), isOpen = new Uint8Array(R.w * R.h);
    for (const i of open) isOpen[i] = 1;
    const target = { 1: Math.round(N * tree / 100), 2: Math.round(N * sail / 100), 3: Math.round(N * unseal / 100) };
    const got = { 1: 0, 2: 0, 3: 0 }, centers = [];
    const nearBuilding = (i, d) => { const r0 = (i / R.w) | 0, c0 = i % R.w; for (let r = r0 - d; r <= r0 + d; r++) for (let c = c0 - d; c <= c0 + d; c++) { if (r < 0 || c < 0 || r >= R.h || c >= R.w) continue; if (R.H[r * R.w + c] > 0) return true; } return false; };
    const stamp = (kind, rad, square, spacing) => {
      const rc = Math.max(1, Math.round(rad / R.cs)), clear = Math.max(1, Math.round(3 / R.cs)), sp2 = (spacing / R.cs) ** 2;
      for (const i of open) {
        if (got[kind] >= target[kind]) break;
        if (role[i] || nearBuilding(i, clear)) continue;
        const r0 = (i / R.w) | 0, c0 = i % R.w;
        if (centers.some(([r, c]) => (r - r0) ** 2 + (c - c0) ** 2 < sp2)) continue;
        let added = 0;
        for (let r = r0 - rc; r <= r0 + rc; r++) for (let c = c0 - rc; c <= c0 + rc; c++) {
          if (r < 0 || c < 0 || r >= R.h || c >= R.w) continue;
          if (!square && (r - r0) ** 2 + (c - c0) ** 2 > rc * rc) continue;
          const j = r * R.w + c; if (isOpen[j] && !role[j]) { role[j] = kind; added++; }
        }
        if (added) { got[kind] += added; centers.push([r0, c0, kind]); }
      }
    };
    if (target[1]) stamp(1, 3.5, false, 8);
    if (target[2]) stamp(2, 3, true, 7);
    for (const i of open) { if (got[3] >= target[3]) break; if (!role[i]) { role[i] = 3; got[3]++; } }
    const changed = open.filter(i => role[i]);
    const T2 = R.tmrt.map(a => a.slice()), U2 = R.utci.map(a => a.slice());
    for (const h of R.hours) {
      if (h < 6 || h > 21) continue;
      const hp = R.hp[h], W = R.weather;
      let sp, ta, rh, v, dni, dhi, ghi;
      if (R.engine === "screen") { sp = R.sun[h]; ta = W.ta[h]; rh = W.rh[h]; v = W.wind[h]; ghi = W.ghi[h]; dhi = W.dhi[h]; dni = sp.elev > 0 ? W.dni[h] : 0; }
      for (const i of changed) {
        const r = role[i], t0 = R.tmrt[h][i];
        let t;
        if (R.engine === "screen") {
          const svf = R.svf[i], lc = R.LC[i] === 3 ? 0 : R.LC[i];
          if (r === 1) t = E.tmrtCell(ta, rh, dni, dhi, ghi, sp.elev, Math.min(svf, 0.25), Math.min(0.03, R.tau[h][i]), lc);
          else if (r === 2) t = E.tmrtCell(ta, rh, dni, dhi, ghi, sp.elev, svf * 0.5, 0, lc) + 3 * Math.min(1, ghi / 800);
          else t = E.tmrtCell(ta, rh, dni, dhi, ghi, sp.elev, svf, R.tau[h][i], 1);
          t = Math.min(t, t0 + 0.5);
          U2[h][i] = window.UTCI.utci(ta, t, v, rh);
        } else {
          t = r === 1 ? Math.min(t0, hp.treeT) : r === 2 ? Math.min(t0, hp.shadeT + 3) : t0 + (R.sunlit[h][i] ? -1.5 : -0.5);
          U2[h][i] = R.utci[h][i] + hp.slope * (t - t0);
        }
        T2[h][i] = t;
      }
    }
    S.scen = { tmrt: T2, utci: U2, role, nT: got[1], nS: got[2], nU: got[3], cs: R.cs, centers, changed,
      trees: centers.filter(c => c[2] === 1).length, sails: centers.filter(c => c[2] === 2).length };
    S.scen.stats = stats(R, T2, U2);
    const ph = S.base.peakHour; let d = 0; for (const i of changed) d += U2[ph][i] - R.utci[ph][i];
    S.scen.localPeak = changed.length ? d / changed.length : 0;
    updateDelta(); render();
  }
  function resetSliders() { for (const k of ["tree", "sail", "unseal"]) { $("r-" + k).value = 0; $("v-" + k).textContent = "0 %"; S.p[k] = 0; } }
  let scT;
  for (const k of ["tree", "sail", "unseal"]) {
    $("r-" + k).addEventListener("input", () => { S.p[k] = +$("r-" + k).value; $("v-" + k).textContent = S.p[k] + " %"; clearTimeout(scT); scT = setTimeout(applyScenario, 140); });
  }
  document.querySelectorAll(".presets .chip").forEach(b => b.onclick = () => {
    const [t, s, u] = b.dataset.pre.split(",").map(Number);
    Object.assign(S.p, { tree: t, sail: s, unseal: u });
    for (const k of ["tree", "sail", "unseal"]) { $("r-" + k).value = S.p[k]; $("v-" + k).textContent = S.p[k] + " %"; }
    applyScenario();
  });
  $("seg-place").addEventListener("click", ev => { const b = ev.target.closest("button"); if (!b) return; S.place = b.dataset.p; for (const x of $("seg-place").children) x.classList.toggle("on", x === b); applyScenario(); });
  $("c-showscen").onchange = () => render();

  /* ================================================================== render map */
  const cv = document.createElement("canvas");
  let rq = 0;
  function render() { if (!rq) rq = requestAnimationFrame(() => { rq = 0; renderNow(); }); }
  window.addEventListener("unhandledrejection", e => { if (e.reason && e.reason.name === "AbortError") e.preventDefault(); });
  function cellValue(R, A, st, i) {
    const L = S.layer;
    if (L === "utci") return A.utci[S.hour][i];
    if (L === "tmrt") return A.tmrt[S.hour][i];
    if (L === "h38") return R.site[i] ? st.h38cell[i] : ctxCount(R, i);
    if (L === "summer") return S.sumExp ? S.sumExp.h32[i] : NaN;
    if (L === "sun") return R.sunH[i] === R.sunH[i] ? R.sunH[i] : ctxSun(R, i);
  }
  function renderNow() {
    const R = S.result; if (!R) return;
    const show = S.scen && $("c-showscen").checked, A = show ? S.scen : R, st = show ? S.scen.stats : S.base;
    const r = RAMPS[S.layer], lut = LUT[S.layer];
    cv.width = R.w; cv.height = R.h;
    const ctx = cv.getContext("2d"), img = ctx.createImageData(R.w, R.h), d = img.data;
    const scope = R.engine === "screen" ? R.inner : null;
    for (let i = 0; i < R.w * R.h; i++) {
      if (scope && !scope[i]) continue;
      const v = cellValue(R, A, st, i);
      if (!(v === v)) continue;
      const k = Math.max(0, Math.min(255, Math.round((v - r.lo) / (r.hi - r.lo) * 255))) * 3;
      let cr = lut[k], cg = lut[k + 1], cb = lut[k + 2];
      if (show && S.scen.role[i] && S.layer !== "sun" && S.layer !== "summer") {
        const ro = S.scen.role[i], tint = ro === 1 ? [34, 112, 74] : ro === 2 ? [96, 80, 200] : [120, 170, 70], f = ro === 1 ? 0.72 : 0.5;
        cr = cr * (1 - f) + tint[0] * f; cg = cg * (1 - f) + tint[1] * f; cb = cb * (1 - f) + tint[2] * f;
      }
      d[i * 4] = cr; d[i * 4 + 1] = cg; d[i * 4 + 2] = cb; d[i * 4 + 3] = R.site[i] ? 255 : 120;
    }
    ctx.putImageData(img, 0, 0);
    map.getSource("result").updateImage({ url: cv.toDataURL(), coordinates: R.corners });
    renderLegend(); renderKPIs(); drawCurve();
  }
  function ctxCount(R, i) { if (!(R.utci[13][i] === R.utci[13][i])) return NaN; let a = 0; for (let h = DAY[0]; h <= DAY[1]; h++) if (R.utci[h][i] >= 38) a++; return a; }
  function ctxSun(R, i) { if (!(R.tmrt[13][i] === R.tmrt[13][i])) return NaN; let s = 0; for (let h = DAY[0]; h <= DAY[1]; h++) s += R.sunlit[h][i]; return s; }

  function renderLegend() {
    const r = RAMPS[S.layer], st = r.rel ? r.stops.map(([v, c]) => [r.lo + v * (r.hi - r.lo), c]) : r.stops;
    const grad = st.map(([v, c]) => `${c} ${100 * (v - r.lo) / (r.hi - r.lo)}%`).join(",");
    const u = r.unit === "h" ? " h" : "°";
    $("legend").innerHTML = `<div class="t">${r.title}</div><div class="ramp" style="background:linear-gradient(90deg,${grad})"></div>
      <div class="ticks"><span>${r.lo}${u}</span><span>${Math.round((r.lo + r.hi) / 2)}</span><span>${r.hi}${u}</span></div>
      ${r.classes ? `<div class="classes">${r.classes.map(([a, b]) => `<div><b>${a}</b><br>${b}</div>`).join("")}</div>` : ""}
      ${S.scen && $("c-showscen").checked ? `<div class="roles"><span><i style="background:#22704a"></i>trees</span><span><i style="background:#6050c8"></i>shade</span><span><i style="background:#78aa46"></i>unsealed</span></div>` : ""}`;
  }

  /* ================================================================== panel: overview */
  function renderKPIs() {
    const b = S.base, s = S.scen && S.scen.stats; if (!b) return;
    const k = (v, unit, label, hot, sv) => `<div class="kpi ${hot ? "hot" : ""}"><div class="v">${v}<small>${unit}</small></div>${sv != null ? `<span class="to">→ ${sv}${unit}</span>` : ""}<div class="l">${label}</div></div>`;
    $("kpis").innerHTML =
      k(fmt(b.peakU), " °C", `peak felt temperature (${pad(b.peakHour)}:00, site average)`, b.peakU >= 38, s && fmt(s.peakU)) +
      k(fmt(b.h38), " h", "of very strong heat stress (UTCI ≥ 38 °C)", b.h38 >= 3, s && fmt(s.h38)) +
      k(fmt(100 * b.hotShare, 0), " %", "of open ground ≥ 6 h above 38 °C felt", b.hotShare > 0.3, s && fmt(100 * s.hotShare, 0)) +
      k(fmt(b.peakT, 0), " °C", "peak radiant temperature (sun + surfaces)", false, s && fmt(s.peakT, 0)) +
      k(fmt(100 * b.canopy, 0), " %", "tree canopy over open ground") +
      k(fmt(b.sunHours), " h", "direct sun between 10 and 19 h");
    const g = grade(s ? s.h38 : b.h38);
    $("ring-g").textContent = g; $("ring-g").style.color = GRADE_COL[g]; $("ring-fg").style.stroke = GRADE_COL[g];
    $("ring-fg").style.strokeDashoffset = 176 * (1 - ("ABCDE".indexOf(g) + 1) / 5);
  }

  function drawCurve() {
    const c = $("curve"), ctx = c.getContext("2d"), W = c.width, H = c.height, b = S.base; if (!b) return;
    const pl = 48, pr = 14, pt = 14, pb = 34, y0 = 15, y1 = 52;
    const Xp = h => pl + (W - pl - pr) * h / 23, Y = v => pt + (H - pt - pb) * (1 - (Math.min(y1, Math.max(y0, v)) - y0) / (y1 - y0));
    ctx.clearRect(0, 0, W, H);
    for (const [a, z, col] of [[15, 26, "#eef4f0"], [26, 32, "#fbf6e1"], [32, 38, "#fde9d6"], [38, 46, "#fadad6"], [46, 52, "#f3c9cf"]]) { ctx.fillStyle = col; ctx.fillRect(pl, Y(z), W - pl - pr, Y(a) - Y(z)); }
    ctx.fillStyle = "#8a8a90"; ctx.font = "500 19px Inter, system-ui"; ctx.textAlign = "right";
    for (const v of [20, 26, 32, 38, 46]) ctx.fillText(v + "°", pl - 8, Y(v) + 6);
    ctx.textAlign = "center"; for (let h = 0; h <= 21; h += 3) ctx.fillText(pad(h), Xp(h), H - 8);
    ctx.strokeStyle = "#111"; ctx.globalAlpha = 0.25; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(Xp(S.hour), pt); ctx.lineTo(Xp(S.hour), H - pb); ctx.stroke(); ctx.globalAlpha = 1;
    const line = (arr, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineJoin = "round"; ctx.beginPath(); arr.forEach((v, h) => h ? ctx.lineTo(Xp(h), Y(v)) : ctx.moveTo(Xp(h), Y(v))); ctx.stroke(); };
    if (S.result.weather) { ctx.setLineDash([6, 6]); line(S.result.weather.ta, "#8a8a90", 2.5); ctx.setLineDash([]); }
    line(b.hourly, "#ff5a1f", 4.5);
    if (S.scen) line(S.scen.stats.hourly, "#1f8a70", 4.5);
    const v = (S.scen ? S.scen.stats : b).hourly[S.hour];
    ctx.fillStyle = S.scen ? "#1f8a70" : "#ff5a1f"; ctx.beginPath(); ctx.arc(Xp(S.hour), Y(v), 7, 0, 7); ctx.fill();
    ctx.fillStyle = "#111"; ctx.font = "600 20px Inter, system-ui"; ctx.textAlign = Xp(S.hour) > W - 90 ? "right" : "left";
    ctx.fillText(`${v.toFixed(1)}°`, Xp(S.hour) + (ctx.textAlign === "left" ? 12 : -12), Y(v) - 10);
  }

  function updateDelta() {
    const b = S.base, s = S.scen && S.scen.stats, box = $("delta");
    if (!s) { box.innerHTML = `<div class="d zero"><span>Move a slider or pick a preset to test trees, shade or unsealing.</span><b>–</b></div>`; renderKPIs(); drawCurve(); renderLegend(); return; }
    const row = (label, v, unit) => `<div class="d ${Math.abs(v) < 0.05 ? "zero" : ""}"><span>${label}</span><b>${v > 0 ? "+" : ""}${fmt(v)}${unit}</b></div>`;
    box.innerHTML =
      `<div class="d big"><span>Where you intervene, at ${pad(b.peakHour)}:00</span><b>${fmt(S.scen.localPeak)} °C felt</b></div>` +
      row("Peak felt temperature, whole site", s.peakU - b.peakU, " °C") +
      row("Hours at UTCI ≥ 38 °C, whole site", s.h38 - b.h38, " h") +
      row("Peak radiant temperature", s.peakT - b.peakT, " °C") +
      row("Open ground ≥ 6 h above 38 °C", 100 * (s.hotShare - b.hotShare), " pp") +
      `<p class="note"><b>${S.scen.trees}</b> new trees (7 m crowns) · <b>${nice(S.scen.nS * S.scen.cs ** 2)}</b> m² of shade · <b>${nice(S.scen.nU * S.scen.cs ** 2)}</b> m² unsealed. Cooling of the air by trees and green ground is not included, so these effects are conservative.</p>`;
  }

  /* ================================================================== panel: hotspots */
  function renderHotspots() {
    const R = S.result, list = $("hot-list");
    S.markers.forEach(m => m.remove()); S.markers = [];
    $("hot-n").textContent = S.hot.length || "";
    if (!S.hot.length) { list.innerHTML = `<div class="empty-note">No distinct hotspots: heat stress is spread evenly or the site is already well shaded.</div>`; map.getSource("hot").setData(empty()); return; }
    const feats = S.hot.map(h => ({ type: "Feature", id: h.id, properties: { id: h.id }, geometry: { type: "MultiPolygon", coordinates: hotRings(R, h, "lnglat") } }));
    map.getSource("hot").setData({ type: "FeatureCollection", features: feats });
    list.innerHTML = S.hot.map(h => `
      <div class="hs" data-id="${h.id}">
        <div class="n">${h.id}</div>
        <div><h4>${nice(h.area)} m² · ${fmt(h.peakU, 0)} °C felt at ${pad(S.base.peakHour)}:00</h4>
          <div class="why">${cap(h.reasons.join(", "))}.</div>
          <div class="stat"><span><b>${fmt(h.sunH)}</b> h sun</span>${S.sumExp ? `<span><b>${nice(h.score)}</b> h ≥ 38 °C in summer</span>` : `<span><b>${fmt(h.score)}</b> h ≥ 38 °C today</span>`}<span><b>${fmt(h.peakT, 0)}</b> °C radiant</span></div>
          <div class="fix">About <b>${h.trees}</b> tree${h.trees > 1 ? "s" : ""} or ${nice(h.area * 0.5)} m² of shade would make it feel about <b>${Math.abs(h.treeGain).toFixed(0)} °C cooler</b> where shaded.</div>
        </div>
      </div>`).join("");
    for (const h of S.hot) {
      const el = document.createElement("div"); el.className = "hs-pin"; el.textContent = h.id; el.onclick = () => focusHot(h.id);
      S.markers.push(new maplibregl.Marker({ element: el }).setLngLat(h.center).addTo(map));
    }
    list.querySelectorAll(".hs").forEach(el => el.onclick = () => focusHot(+el.dataset.id));
  }
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  let selHot = null;
  function focusHot(id) {
    const h = S.hot.find(x => x.id === id); if (!h) return;
    if (selHot != null) map.setFeatureState({ source: "hot", id: selHot }, { sel: false });
    map.setFeatureState({ source: "hot", id }, { sel: true }); selHot = id;
    map.flyTo({ center: h.center, zoom: Math.max(map.getZoom(), 18.3), duration: 900 });
    setTab("hot");
  }
  /** hotspot outline as polygons in UTM or lnglat */
  function hotRings(R, h, mode) {
    const [c0, r0, w, hh] = h.box;
    const u = X.traceMask(h.mask, w, hh).map(rg => rg.map(([c, r]) => I.gridToUTM(R, c0 + c, r0 + r)));
    const polys = X.assemble(u, 0);
    return mode === "utm" ? polys : polys.map(poly => poly.map(rg => rg.map(([x, y]) => fromUTM(x, y))));
  }

  /* ================================================================== panel: summer */
  function renderSummer() {
    const se = S.sumExp, cl = S.clim;
    const k = (v, u, l) => `<div class="kpi"><div class="v">${v}<small>${u}</small></div><div class="l">${l}</div></div>`;
    $("summer-kpis").innerHTML = se
      ? k(nice(se.mean32), " h", "strong heat stress (≥ 32 °C felt) per spot") + k(nice(se.mean38), " h", "very strong (≥ 38 °C felt)") + k(nice(se.meanDays38), "", "days with ≥ 4 h above 38 °C")
      : `<div class="empty-note" style="grid-column:1/-1">Summer weather is unavailable right now.</div>`;
    $("climate-kpis").innerHTML = cl ? k(cl.hot, "", "hot days (air ≥ 30 °C)") + k(cl.vhot, "", "days ≥ 35 °C") + k(cl.trop, "", "tropical nights (≥ 20 °C)") : "";
    $("summer-note").innerHTML = se ? `Summer 2026 (June–August), 10–19 h. Each day uses that day's weather with the sun-and-shade pattern of the analysed day${se.approx ? " and a simplified sky view" : ""}, so values are estimates. ${cl && cl.waves ? `There were ${cl.waves} heat waves (≥ 3 days ≥ 30 °C), the longest lasting ${cl.longest} days.` : ""}` : "";
    drawSeason();
  }
  let seasonBars = [];
  function drawSeason() {
    const c = $("season"), ctx = c.getContext("2d"), W = c.width, H = c.height, se = S.sumExp, cl = S.clim;
    ctx.clearRect(0, 0, W, H); seasonBars = [];
    if (!se || !cl) return;
    const pl = 44, pr = 10, pt = 12, pb = 30, y0 = 10, y1 = 52, n = se.daily.length, bw = (W - pl - pr) / n;
    const Y = v => pt + (H - pt - pb) * (1 - (Math.min(y1, Math.max(y0, v)) - y0) / (y1 - y0));
    ctx.font = "500 18px Inter, system-ui"; ctx.fillStyle = "#8a8a90"; ctx.textAlign = "right";
    for (const v of [20, 32, 38, 46]) { ctx.fillText(v + "°", pl - 8, Y(v) + 6); ctx.strokeStyle = "#0000000f"; ctx.beginPath(); ctx.moveTo(pl, Y(v)); ctx.lineTo(W - pr, Y(v)); ctx.stroke(); }
    const col = u => u >= 46 ? "#a1102a" : u >= 38 ? "#f06b3a" : u >= 32 ? "#f4c25c" : u >= 26 ? "#bcd6a8" : "#9cb8c9";
    se.daily.forEach((d, i) => {
      const x = pl + i * bw, y = Y(d.peakU);
      ctx.fillStyle = d.date === S.result.meta.date ? "#111" : col(d.peakU);
      ctx.fillRect(x + 0.6, y, Math.max(1, bw - 1.2), Y(y0) - y);
      seasonBars.push({ x, w: bw, d });
    });
    ctx.strokeStyle = "#4a4a4f"; ctx.lineWidth = 2; ctx.beginPath();
    se.daily.forEach((d, i) => { const x = pl + i * bw + bw / 2, y = Y(d.ta); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke();
    ctx.fillStyle = "#8a8a90"; ctx.textAlign = "center";
    se.daily.forEach((d, i) => { if (d.date.endsWith("-01") || d.date.endsWith("-15")) ctx.fillText(dateLabel(d.date), pl + i * bw + bw / 2, H - 8); });
  }
  const seasonAt = ev => { const r = $("season").getBoundingClientRect(), x = (ev.clientX - r.left) * $("season").width / r.width; return seasonBars.find(b => x >= b.x && x < b.x + b.w); };
  $("season").addEventListener("click", ev => {
    const b = seasonAt(ev); if (!b) return;
    const d = b.d.date, prec = S.result.engine === "precision" && d === "2026-06-27";
    toast(`Analysing ${dateLabel(d, { day: "numeric", month: "long" })}…`, 2000);
    runSite(S.rings, S.name, { day: d, forceScreen: !prec });
  });
  $("season").addEventListener("mousemove", ev => { const b = seasonAt(ev); $("season").title = b ? `${dateLabel(b.d.date, { weekday: "short", day: "numeric", month: "short" })}: ${b.d.peakU.toFixed(1)} °C felt, air ${b.d.ta.toFixed(1)} °C` : ""; });

  /* ================================================================== tabs, time, layers */
  function setTab(t) {
    S.tab = t;
    for (const b of $("tabs").children) b.classList.toggle("on", b.dataset.t === t);
    for (const id of ["overview", "hot", "summer", "scen", "export"]) $("t-" + id).hidden = id !== t;
    if (t === "summer") drawSeason();
  }
  $("tabs").addEventListener("click", ev => { const b = ev.target.closest("button"); if (b) setTab(b.dataset.t); });
  function setHour(h) { S.hour = h; $("hour").value = h; $("hour-out").textContent = pad(h) + ":00"; render(); }
  $("hour").addEventListener("input", () => setHour(+$("hour").value));
  let playT = null;
  function stopPlay() { if (playT) { clearInterval(playT); playT = null; $("b-play").textContent = "▶"; } }
  function togglePlay() {
    if (playT) return stopPlay();
    if (S.layer !== "utci" && S.layer !== "tmrt") setLayer("utci");
    $("b-play").textContent = "❚❚"; if (S.hour >= 21) setHour(6);
    playT = setInterval(() => setHour(S.hour >= 21 ? 6 : S.hour + 1), 600);
  }
  $("b-play").onclick = togglePlay;
  function setLayer(l) {
    S.layer = l; for (const x of $("seg-layer").children) x.classList.toggle("on", x.dataset.l === l);
    $("time-box").classList.toggle("off", !(l === "utci" || l === "tmrt")); render();
  }
  $("seg-layer").addEventListener("click", ev => { const b = ev.target.closest("button"); if (b && !b.disabled) setLayer(b.dataset.l); });
  $("opacity").addEventListener("input", () => map.setPaintProperty("result", "raster-opacity", +$("opacity").value / 100));
  $("bm-toggle").onclick = () => {
    const sat = map.getLayoutProperty("sat", "visibility") !== "none";
    map.setLayoutProperty("sat", "visibility", sat ? "none" : "visible");
    map.setLayoutProperty("labels", "visibility", sat ? "none" : "visible");
    map.setLayoutProperty("carto", "visibility", sat ? "visible" : "none");
    $("bm-toggle").textContent = sat ? "Satellite" : "Map";
  };

  /* ================================================================== hover readout */
  const tip = document.createElement("div"); tip.className = "tip"; tip.hidden = true; document.querySelector(".layout").appendChild(tip);
  function cellAt(R, lng, lat) {
    let c, r;
    if (R.utm) { const [x, y] = toUTM(lng, lat); c = Math.floor((x - R.utm.x0) / R.cs); r = Math.floor((R.utm.y0 - y) / R.cs); }
    else { const [tl, tr, , bl] = R.corners; c = Math.floor((lng - tl[0]) / (tr[0] - tl[0]) * R.w); r = Math.floor((tl[1] - lat) / (tl[1] - bl[1]) * R.h); }
    return c < 0 || r < 0 || c >= R.w || r >= R.h ? -1 : r * R.w + c;
  }
  function hover(ev) {
    const R = S.result; if (!R) { tip.hidden = true; return; }
    const i = cellAt(R, ev.lngLat.lng, ev.lngLat.lat);
    const A = S.scen && $("c-showscen").checked ? S.scen : R;
    if (i < 0 || !(A.utci[S.hour][i] === A.utci[S.hour][i]) || (R.inner && !R.inner[i])) { tip.hidden = true; return; }
    const u = A.utci[S.hour][i], t = A.tmrt[S.hour][i];
    let extra = "";
    if (S.layer === "summer" && S.sumExp && S.sumExp.h32[i] === S.sumExp.h32[i]) extra = `<br><span>Summer: ${nice(S.sumExp.h32[i])} h ≥ 32 °C · ${nice(S.sumExp.days38[i])} hot-stress days</span>`;
    else if (S.layer === "h38" && R.site[i]) extra = `<br><span>${fmt((S.scen && $("c-showscen").checked ? S.scen.stats : S.base).h38cell[i], 0)} h ≥ 38 °C today</span>`;
    tip.innerHTML = `<b>${fmt(u)} °C</b> felt · ${I.cls(u)} heat stress<br><span>${fmt(t, 0)} °C radiant · ${R.sunlit[S.hour][i] ? "in the sun" : "in the shade"} at ${pad(S.hour)}:00</span>${extra}`;
    tip.style.left = ev.point.x + 16 + "px"; tip.style.top = ev.point.y + 16 + "px"; tip.hidden = false;
  }
  map.on("mouseout", () => tip.hidden = true);

  /* ================================================================== share link */
  function toHash() {
    const s = S.rings[0].slice(0, -1).map(p => p[0].toFixed(5) + "," + p[1].toFixed(5)).join(";");
    const q = new URLSearchParams({ s, n: S.name });
    if (S.result.engine === "screen" && S.day) q.set("d", S.day);
    if (S.result.engine === "screen" && insidePilot(S.rings)) q.set("e", "screen");
    lastHash = q.toString(); history.replaceState(null, "", "#" + lastHash);
  }
  function fromHash() {
    const q = new URLSearchParams(location.hash.slice(1)); const s = q.get("s"); if (!s) return;
    const pts = s.split(";").map(p => p.split(",").map(Number)); if (pts.length < 3 || pts.some(p => p.length !== 2 || p.some(isNaN))) return;
    lastHash = location.hash.slice(1);
    runSite([[...pts, pts[0]]], q.get("n") || "Shared site", { day: q.get("d") || undefined, forceScreen: q.get("e") === "screen" });
  }

  /* ================================================================== downloads */
  function download(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800); }
  const slug = () => (S.name || "site").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "site";
  $("dl").addEventListener("click", async ev => {
    const b = ev.target.closest("button"); if (!b || !S.result) return;
    b.classList.add("busy"); await tick();
    try { await ({ pdf: exportPDF, gpkg: exportGIS, dxf: exportDXF, tif: exportStack, json: exportJSON, link: copyLink })[b.dataset.x](); }
    catch (e) { console.error(e); toast("Export failed: " + e.message, 6000); }
    b.classList.remove("busy");
  });
  async function copyLink() { try { await navigator.clipboard.writeText(location.href); toast("Link copied"); } catch { toast(location.href, 8000); } }

  /** Resample per-cell arrays onto an ETRS89/UTM32N grid aligned to whole metres. */
  function utmGrid(R) {
    if (R.utm) return { x0: R.utm.x0, yTop: R.utm.y0, w: R.w, h: R.h, cs: R.cs, idx: (c, r) => r * R.w + c };
    const u = R.corners.map(([lng, lat]) => toUTM(lng, lat)), cs = R.cs;
    const x0 = Math.floor(Math.min(...u.map(p => p[0]))), yTop = Math.ceil(Math.max(...u.map(p => p[1])));
    const w = Math.ceil((Math.max(...u.map(p => p[0])) - x0) / cs), h = Math.ceil((yTop - Math.min(...u.map(p => p[1]))) / cs);
    const m = new Int32Array(w * h);
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const [lng, lat] = fromUTM(x0 + (c + 0.5) * cs, yTop - (r + 0.5) * cs); m[r * w + c] = cellAt(R, lng, lat); }
    return { x0, yTop, w, h, cs, idx: (c, r) => m[r * w + c] };
  }
  function band(G, R, arr, siteOnly = true) {
    const out = new Float32Array(G.w * G.h).fill(NaN);
    for (let r = 0; r < G.h; r++) for (let c = 0; c < G.w; c++) { const i = G.idx(c, r); if (i >= 0 && (!siteOnly || R.site[i]) && (!R.inner || R.inner[i])) out[r * G.w + c] = arr[i]; }
    return out;
  }
  function sunArr(R) { const a = new Float32Array(R.w * R.h).fill(NaN); for (const i of R.idx) a[i] = R.sunH[i]; return a; }
  function siteUTM() { return S.rings.map(r => r.map(([lng, lat]) => toUTM(lng, lat))); }
  function maskPolys(R, mask, minArea) {
    const rings = X.traceMask(mask, R.w, R.h).map(rg => rg.map(([c, r]) => I.gridToUTM(R, c, r)));
    return X.assemble(rings, minArea);
  }
  function zoneFeatures() {
    const R = S.result, ph = S.base.peakHour, U = R.utci[ph], n = R.w * R.h, cls = new Uint8Array(n);
    for (const i of R.idx) { const u = U[i]; cls[i] = u >= 46 ? 3 : u >= 38 ? 2 : u >= 32 ? 1 : 0; }
    const sm = new Uint8Array(n);
    for (const i of R.idx) {
      const r = (i / R.w) | 0, c = i % R.w, cnt = [0, 0, 0, 0];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= R.h || cc >= R.w) continue; const j = rr * R.w + cc; if (R.site[j] && U[j] === U[j]) cnt[cls[j]]++; }
      sm[i] = cnt.indexOf(Math.max(...cnt));
    }
    const names = [null, ["strong", "32-38"], ["very strong", "38-46"], ["extreme", ">=46"]], feats = [];
    for (let k = 1; k <= 3; k++) {
      const m = new Uint8Array(n); let any = 0; for (const i of R.idx) if (sm[i] === k) { m[i] = 1; any++; }
      if (!any) continue;
      const polys = maskPolys(R, m, 4 * R.cs * R.cs); if (!polys.length) continue;
      feats.push({ geom: polys, props: { stress: names[k][0], utci_c: names[k][1], hour: `${pad(ph)}:00`, area_m2: Math.round(any * R.cs * R.cs) } });
    }
    return feats;
  }
  const f2 = ([name, type, len, dec]) => ({ name, type, len, dec: dec || 0 });
  function vectorLayers() {
    const R = S.result, b = S.base, sc = S.scen, layers = [];
    const sp = { name: S.name, engine: R.engine, day: R.meta.date, tmax_air: +R.meta.tmax.toFixed(1), grade: grade(b.h38), peak_utci: +b.peakU.toFixed(1), peak_hour: b.peakHour,
      h38_day: +b.h38.toFixed(2), hot_share: +b.hotShare.toFixed(3), canopy: +b.canopy.toFixed(3), area_m2: Math.round(b.area),
      summer_h32: S.sumExp ? Math.round(S.sumExp.mean32) : null, summer_h38: S.sumExp ? Math.round(S.sumExp.mean38) : null };
    layers.push({ name: "site", type: "polygon", description: "Analysed site with key indicators", features: [{ geom: [siteUTM()], props: sp }],
      fields: [["name", "C", 80], ["engine", "C", 12], ["day", "C", 20], ["tmax_air", "N", 6, 1], ["grade", "C", 2], ["peak_utci", "N", 6, 1], ["peak_hour", "N", 3], ["h38_day", "N", 6, 2], ["hot_share", "N", 6, 3], ["canopy", "N", 6, 3], ["area_m2", "N", 10], ["summer_h32", "N", 6], ["summer_h38", "N", 6]].map(f2) });
    layers.push({ name: "heat_zones", type: "polygon", description: `Heat-stress classes (UTCI) at ${pad(b.peakHour)}:00`, features: zoneFeatures(),
      fields: [["stress", "C", 12], ["utci_c", "C", 8], ["hour", "C", 6], ["area_m2", "N", 10]].map(f2) });
    layers.push({ name: "hotspots", type: "polygon", description: "Ranked hotspots", features: S.hot.map(h => ({ geom: hotRings(R, h, "utm"), props: { rank: h.id, area_m2: Math.round(h.area), peak_utci: +h.peakU.toFixed(1), peak_tmrt: +h.peakT.toFixed(1), sun_h: +h.sunH.toFixed(1), trees_sug: h.trees, cool_c: +Math.abs(h.treeGain).toFixed(1), reason: h.reasons.join("; ") } })),
      fields: [["rank", "N", 3], ["area_m2", "N", 10], ["peak_utci", "N", 6, 1], ["peak_tmrt", "N", 6, 1], ["sun_h", "N", 5, 1], ["trees_sug", "N", 5], ["cool_c", "N", 5, 1], ["reason", "C", 200]].map(f2) });
    if (sc) {
      const trees = sc.centers.filter(c => c[2] === 1).map(([r, c]) => ({ geom: I.gridToUTM(R, c + 0.5, r + 0.5), props: { crown_m: 7, kind: "new tree" } }));
      const sails = sc.centers.filter(c => c[2] === 2).map(([r, c]) => { const [x, y] = I.gridToUTM(R, c + 0.5, r + 0.5); return { geom: [[[[x - 3, y - 3], [x + 3, y - 3], [x + 3, y + 3], [x - 3, y + 3], [x - 3, y - 3]]]], props: { size_m: 6, kind: "shade sail" } }; });
      const um = new Uint8Array(R.w * R.h); for (const i of sc.changed) if (sc.role[i] === 3) um[i] = 1;
      layers.push({ name: "new_trees", type: "point", description: "Scenario: new tree positions (7 m crowns)", features: trees, fields: [["crown_m", "N", 4], ["kind", "C", 12]].map(f2) });
      layers.push({ name: "shade_sails", type: "polygon", description: "Scenario: shade sails / canopies", features: sails, fields: [["size_m", "N", 4], ["kind", "C", 12]].map(f2) });
      const up = sc.nU ? maskPolys(R, um, 0) : [];
      layers.push({ name: "unsealed", type: "polygon", description: "Scenario: unsealed & greened ground", features: up.length ? [{ geom: up, props: { area_m2: Math.round(sc.nU * R.cs * R.cs) } }] : [], fields: [["area_m2", "N", 10]].map(f2) });
    }
    return layers;
  }

  async function exportGIS() {
    const R = S.result, G = utmGrid(R), ph = S.base.peakHour, files = [];
    const layers = vectorLayers();
    files.push({ name: `siteheat_${slug()}.gpkg`, data: await X.geopackage(layers) });
    for (const L of layers) {
      if (!L.features.length) continue;
      const s = X.shapefile(L);
      for (const ext of ["shp", "shx", "dbf", "prj", "cpg"]) files.push({ name: `shapefile/${L.name}.${ext}`, data: s[ext] });
    }
    const tif = (name, arr, desc) => files.push({ name: `raster/${name}.tif`, data: X.geotiff([band(G, R, arr)], G.w, G.h, G.x0, G.yTop, G.cs, [desc]) });
    tif(`utci_${pad(ph)}h`, R.utci[ph], `UTCI felt temperature degC at ${pad(ph)}:00`);
    tif(`tmrt_${pad(ph)}h`, R.tmrt[ph], `Mean radiant temperature degC at ${pad(ph)}:00`);
    tif("utci38_hours_day", S.base.h38cell, "Hours UTCI>=38 degC, 10-19 h");
    tif("sun_hours_day", sunArr(R), "Direct sun hours, 10-19 h");
    if (S.sumExp) { tif("summer_utci32_hours", S.sumExp.h32, "Summer 2026 hours UTCI>=32 degC"); tif("summer_utci38_hours", S.sumExp.h38, "Summer 2026 hours UTCI>=38 degC"); tif("summer_hot_days", S.sumExp.days38, "Summer 2026 days with >=4 h UTCI>=38 degC"); }
    if (S.scen) { tif(`scenario_utci_${pad(ph)}h`, S.scen.utci[ph], `Scenario UTCI degC at ${pad(ph)}:00`); tif("scenario_utci38_hours_day", S.scen.stats.h38cell, "Scenario hours UTCI>=38 degC"); }
    files.push({ name: "README.txt", data: readme(G) });
    download(window.SiteHeatZip.zip(files), `siteheat-${slug()}-gis.zip`);
    toast("GIS package downloaded: GeoPackage, Shapefiles and GeoTIFFs (EPSG:25832)");
  }
  function readme(G) {
    const R = S.result;
    return `SiteHeat GIS package
Site: ${S.name}
Engine: ${R.engine === "precision" ? "Precision (SOLWEIG, 1 m)" : `Screen (${R.cs} m, OpenStreetMap + Open-Meteo)`}
Weather day: ${R.meta.date} (air temperature max ${R.meta.tmax.toFixed(1)} degC)
Coordinate system: ETRS89 / UTM zone 32N (EPSG:25832). Raster cell size ${G.cs} m. NoData = -9999.

Contents
  siteheat_*.gpkg      GeoPackage with all vector layers (QGIS, ArcGIS Pro, FME)
  shapefile/*.shp      the same layers as Shapefiles
    site               analysed area with indicators (grade, peak UTCI, hours >= 38 degC ...)
    heat_zones         heat-stress classes at the peak hour (strong 32-38, very strong 38-46, extreme >= 46 degC UTCI)
    hotspots           ranked hotspots with suggested number of trees and expected cooling
    new_trees / shade_sails / unsealed   your intervention scenario (if any)
  raster/*.tif         GeoTIFF (Float32): UTCI and Tmrt at the peak hour, hours >= 38 degC, sun hours,
                       summer 2026 exposure, scenario rasters

UTCI = Universal Thermal Climate Index ("felt temperature"). Tmrt = mean radiant temperature.
Screening estimate, not a field measurement. Method: https://github.com/barisparlatangiller/siteheat/blob/main/METHOD.md
Data: (c) OpenStreetMap contributors (ODbL); weather Open-Meteo.com (CC BY 4.0); Precision pilot: HVBG Hessen (dl-de/by-2-0), Stadt Frankfurt am Main, DWD.
`;
  }
  async function exportStack() {
    const R = S.result, G = utmGrid(R);
    const bands = R.hours.map(h => band(G, R, R.utci[h], false)), names = R.hours.map(h => `UTCI ${pad(h)}:00`);
    download(new Blob([X.geotiff(bands, G.w, G.h, G.x0, G.yTop, G.cs, names)], { type: "image/tiff" }), `siteheat-${slug()}-utci-24h.tif`);
  }
  async function exportDXF() {
    const layers = vectorLayers(), col = { site: 7, hotspots: 1, new_trees: 3, shade_sails: 5, unsealed: 82 }, out = [];
    for (const L of layers) {
      if (L.name === "heat_zones") {
        const byCls = { strong: ["SH_HEAT_32_38", 50], "very strong": ["SH_HEAT_38_46", 30], extreme: ["SH_HEAT_46_PLUS", 1] };
        for (const f of L.features) { const [nm, c] = byCls[f.props.stress]; out.push({ name: nm, color: c, type: "polygon", features: [f] }); }
      } else out.push({ name: "SH_" + L.name.toUpperCase(), color: col[L.name], type: L.type, features: L.features.map(f => ({ ...f, radius: 3.5 })) });
    }
    const labels = S.hot.map(h => { const [x, y] = toUTM(h.center[0], h.center[1]); return { x, y, text: `HOTSPOT ${h.id}: ${Math.round(h.area)} m2, ${h.peakU.toFixed(0)} C felt`, size: 1.5 }; });
    const [cx, cy] = toUTM(...centroid(S.rings[0]));
    labels.push({ x: cx, y: cy, text: `${S.name} - SiteHeat grade ${grade(S.base.h38)}`, size: 2.5 });
    download(new Blob([X.dxf(out, labels)], { type: "application/dxf" }), `siteheat-${slug()}.dxf`);
    toast("DXF downloaded · coordinates in ETRS89 / UTM 32N metres");
  }
  async function exportJSON() {
    const b = S.base, s = S.scen && S.scen.stats, R = S.result;
    const props = {
      name: S.name, engine: R.engine, weather_day: R.meta.date, air_temp_max_c: +R.meta.tmax.toFixed(1), area_ha: +(b.area / 1e4).toFixed(3), heat_grade: grade(b.h38),
      utci38_hours: +b.h38.toFixed(2), peak_utci_c: +b.peakU.toFixed(1), peak_hour: b.peakHour, peak_tmrt_c: +b.peakT.toFixed(1), hotspot_share: +b.hotShare.toFixed(3), canopy_share: +b.canopy.toFixed(3),
      ...(S.sumExp ? { summer_utci32_hours: Math.round(S.sumExp.mean32), summer_utci38_hours: Math.round(S.sumExp.mean38), summer_hot_stress_days: Math.round(S.sumExp.meanDays38) } : {}),
      ...(S.clim ? { hot_days: S.clim.hot, very_hot_days: S.clim.vhot, tropical_nights: S.clim.trop } : {}),
      hotspots: S.hot.map(h => ({ rank: h.id, area_m2: Math.round(h.area), peak_utci_c: +h.peakU.toFixed(1), trees_suggested: h.trees, center: h.center.map(v => +v.toFixed(6)) })),
      ...(s ? { scenario: { tree_pct: S.p.tree, shade_pct: S.p.sail, unseal_pct: S.p.unseal, new_trees: S.scen.trees, utci38_hours: +s.h38.toFixed(2), peak_utci_c: +s.peakU.toFixed(1), heat_grade: grade(s.h38) } } : {}),
      generated: new Date().toISOString(),
    };
    download(new Blob([JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: props, geometry: { type: "Polygon", coordinates: S.rings } }] }, null, 1)], { type: "application/geo+json" }), `siteheat-${slug()}.geojson`);
  }

  async function exportPDF() {
    const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: "mm", format: "a4" }), R = S.result, b = S.base, s = S.scen && S.scen.stats;
    const t = str => String(str).replace(/<[^>]+>/g, "").replace(/m²/g, "m2").replace(/≥/g, ">=").replace(/→/g, "->").replace(/·/g, "-").replace(/[–—]/g, "-").replace(/[^\x00-\xff]/g, "");
    const head = title => {
      doc.setFillColor(17, 17, 17); doc.rect(0, 0, 210, 16, "F");
      doc.setFillColor(255, 90, 31); doc.circle(15, 8, 2.6, "F");
      doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.text("SiteHeat", 20, 10);
      doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text(t(title), 198, 10, { align: "right" });
      doc.setTextColor(17, 17, 17);
    };
    const foot = p => { doc.setFontSize(7); doc.setTextColor(138, 138, 144); doc.text(doc.splitTextToSize(t("Data: (c) OpenStreetMap contributors (ODbL) - Open-Meteo.com (CC BY 4.0) - Precision pilot: HVBG Hessen (dl-de/by-2-0), Stadt Frankfurt am Main, DWD. Screening estimate, not a field measurement."), 170), 12, 286); doc.text(`${p}/2`, 198, 286, { align: "right" }); };
    head(`Site heat check - ${new Date().toLocaleDateString("de-DE")}`);
    const g = grade(b.h38), gc = GRADE_COL[g].match(/\w\w/g).map(x => parseInt(x, 16));
    doc.setFillColor(...gc); doc.circle(22, 30, 8, "F"); doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.text(g, 22, 33, { align: "center" });
    doc.setTextColor(17, 17, 17); doc.setFontSize(16); doc.text(t(S.name), 35, 28);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.8); doc.setTextColor(74, 74, 79);
    const [clng, clat] = centroid(S.rings[0]);
    doc.text(t(`Heat grade ${g}  -  ${(b.area / 1e4).toFixed(2)} ha  -  ${clat.toFixed(5)} N, ${clng.toFixed(5)} E  -  ${R.engine === "precision" ? "Precision engine (SOLWEIG, 1 m)" : `Screen engine (${R.cs} m)`}`), 35, 33.5);
    doc.text(t(`Weather: ${dateLabel(R.meta.date, { day: "numeric", month: "long", year: "numeric" })}, air temperature up to ${R.meta.tmax.toFixed(1)} °C`), 35, 38);
    const mc = map.getCanvas(), mw = 186, mh = Math.min(92, mw * mc.height / mc.width);
    try { doc.addImage(mc.toDataURL("image/jpeg", 0.9), "JPEG", 12, 44, mw, mh); } catch (e) { console.warn(e); }
    let y = 44 + mh + 7;
    doc.setFontSize(9.3); doc.setTextColor(17, 17, 17);
    const lines = doc.splitTextToSize(I.summary(R, b, S.sumExp, S.clim, S.hot).map(t).join(" "), 186); doc.text(lines, 12, y); y += lines.length * 4.3 + 5;
    doc.setFont("helvetica", "bold"); doc.text("Indicator", 12, y); doc.text("Today", 152, y, { align: "right" }); if (s) doc.text("Scenario", 196, y, { align: "right" });
    doc.setFont("helvetica", "normal");
    const rows = [
      [`Peak felt temperature, site average (${pad(b.peakHour)}:00)`, fmt(b.peakU) + " °C", s && fmt(s.peakU) + " °C"],
      ["Hours of very strong heat stress (UTCI >= 38 °C, 10-19 h)", fmt(b.h38) + " h", s && fmt(s.h38) + " h"],
      ["Open ground with >= 6 h above 38 °C felt", fmt(100 * b.hotShare, 0) + " %", s && fmt(100 * s.hotShare, 0) + " %"],
      ["Peak radiant temperature (Tmrt)", fmt(b.peakT, 0) + " °C", s && fmt(s.peakT, 0) + " °C"],
      ["Tree canopy over open ground", fmt(100 * b.canopy, 0) + " %", ""], ["Direct sun 10-19 h", fmt(b.sunHours) + " h", ""],
      ...(S.sumExp ? [["Summer 2026: hours of strong heat stress (>= 32 °C felt)", nice(S.sumExp.mean32) + " h", ""], ["Summer 2026: days with >= 4 h above 38 °C felt", nice(S.sumExp.meanDays38), ""]] : []),
      ...(S.clim ? [["Hot days / days >= 35 °C / tropical nights (air)", `${S.clim.hot} / ${S.clim.vhot} / ${S.clim.trop}`, ""]] : []),
    ];
    for (const [a, v1, v2] of rows) { y += 5.3; doc.setDrawColor(229, 229, 234); doc.line(12, y + 1.6, 198, y + 1.6); doc.text(t(a), 12, y); doc.text(t(v1), 152, y, { align: "right" }); if (s && v2) doc.text(t(v2), 196, y, { align: "right" }); }
    foot(1);
    doc.addPage(); head(t(S.name)); y = 26;
    doc.setFont("helvetica", "bold"); doc.setFontSize(11.5); doc.text("Felt temperature through the day (site average)", 12, y); y += 3;
    const ch = 186 * 300 / 680; doc.addImage($("curve").toDataURL("image/png"), "PNG", 12, y, 186, ch); y += ch + 5;
    if (S.sumExp) {
      drawSeason(); doc.text("Every day of summer 2026 (peak felt temperature on site)", 12, y); y += 3;
      const sh = 186 * 260 / 680; doc.addImage($("season").toDataURL("image/png"), "PNG", 12, y, 186, sh); y += sh + 6;
    }
    if (S.hot.length) {
      doc.setFont("helvetica", "bold"); doc.setFontSize(11.5); doc.text("Hotspots", 12, y); y += 5.5; doc.setFontSize(8.8);
      for (const h of S.hot) {
        if (y > 262) break;
        doc.setFont("helvetica", "bold"); doc.text(t(`${h.id}. ${nice(h.area)} m2 - ${h.peakU.toFixed(0)} °C felt at ${pad(b.peakHour)}:00`), 12, y);
        doc.setFont("helvetica", "normal"); doc.text(t(`${cap(h.reasons.join(", "))}. About ${h.trees} trees would cool it by about ${Math.abs(h.treeGain).toFixed(0)} °C where shaded.`), 12, y + 4, { maxWidth: 186 }); y += 9.5;
      }
    }
    if (s && y < 262) {
      doc.setFont("helvetica", "bold"); doc.setFontSize(11.5); doc.text("Interventions tested", 12, y + 2); doc.setFont("helvetica", "normal"); doc.setFontSize(8.8);
      doc.text(t(`${S.scen.trees} new trees (7 m crowns), ${nice(S.scen.nS * R.cs ** 2)} m2 shade sails, ${nice(S.scen.nU * R.cs ** 2)} m2 unsealed ground (${S.place === "hot" ? "hottest spots first" : "spread evenly"}). Felt temperature where you intervene: ${fmt(S.scen.localPeak)} °C at ${pad(b.peakHour)}:00; whole site: ${fmt(s.peakU - b.peakU)} °C.`), 12, y + 7, { maxWidth: 186 }); y += 16;
    }
    doc.setFontSize(7.6); doc.setTextColor(74, 74, 79);
    const note = R.engine === "precision"
      ? "Method: SOLWEIG (UMEP) at 1 m with HVBG DGM1/DOM1 elevation, ALKIS buildings, Frankfurt tree register and DWD weather. Interventions and summer values are estimated from this simulation."
      : "Method: SiteHeat Screen engine. Buildings, trees and green space from OpenStreetMap; hourly weather from Open-Meteo; sky view, hourly shadows and a six-direction radiation budget give the mean radiant temperature; UTCI uses the official polynomial. Validated against a 1 m SOLWEIG simulation in Frankfurt (r = 0.86-0.88, sun/shade agreement 92-93 %).";
    doc.text(doc.splitTextToSize(t(note + " Air-temperature cooling from trees and green ground is not included."), 186), 12, Math.min(y + 4, 272));
    foot(2);
    doc.save(`siteheat-${slug()}.pdf`);
  }

  $("x-precision").onclick = ev => {
    ev.preventDefault();
    const [clng, clat] = centroid(S.rings[0]);
    const body = `Site: ${S.name}\nCentre: ${clat.toFixed(5)}, ${clng.toFixed(5)}\nArea: ${(S.base.area / 1e4).toFixed(2)} ha\nScreen result: heat grade ${grade(S.base.h38)}, ${fmt(S.base.h38)} h at UTCI >= 38 °C\nLink: ${location.href}\n\nWhat we would like to test:\n`;
    if (CFG.contactEmail) location.href = `mailto:${CFG.contactEmail}?subject=${encodeURIComponent("SiteHeat Precision run: " + S.name)}&body=${encodeURIComponent(body)}`;
    else location.href = "index.html#contact";
  };
})();
