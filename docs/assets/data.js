/* SiteHeat data access: OpenStreetMap (Overpass) features, Open-Meteo weather, Photon geocoding.
 * All requests run from the visitor's browser against public, CORS-enabled APIs. */
(function (root) {
  "use strict";
  const OVERPASS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  ];
  const DE_BBOX = [5.8, 47.2, 15.1, 55.1];
  const SUMMER = ["2026-06-01", "2026-08-31"];

  async function fetchJSON(url, init, timeoutMs = 30000) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetch(url, { ...init, signal: ctl.signal });
      if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
      return await r.json();
    } finally { clearTimeout(t); }
  }

  /* ---------------- OpenStreetMap ---------------- */
  function overpassQuery([w, s, e, n]) {
    const b = `(${s},${w},${n},${e})`;
    return `[out:json][timeout:40];(
      way["building"]${b};relation["building"]${b};
      node["natural"="tree"]${b};way["natural"="tree_row"]${b};
      way["landuse"~"^(grass|meadow|forest|recreation_ground|village_green|allotments|cemetery|flowerbed)$"]${b};
      way["leisure"~"^(park|garden|pitch|playground|golf_course)$"]${b};
      way["natural"~"^(wood|scrub|grassland|heath|water|wetland)$"]${b};
      relation["natural"~"^(wood|water)$"]${b};relation["landuse"~"^(forest|grass|meadow)$"]${b};relation["leisure"="park"]${b};
      way["waterway"="riverbank"]${b};
    );out geom;`;
  }

  const num = v => { const x = parseFloat(String(v || "").replace(",", ".")); return isFinite(x) ? x : NaN; };

  function buildingHeight(t) {
    const h = num(t.height) || num(t["building:height"]);
    if (h > 0) return Math.min(h, 200);
    const lv = num(t["building:levels"]), rl = num(t["roof:levels"]) || 0;
    if (lv > 0) return Math.min(200, lv * 3.1 + rl * 1.5 + 1);
    const ty = t.building;
    if (/^(garage|garages|shed|carport|kiosk|hut|cabin|container|service|toilets|transformer_tower)$/.test(ty)) return 3;
    if (/^(church|cathedral|chapel)$/.test(ty)) return 18;
    if (/^(industrial|warehouse|retail|supermarket|commercial|hangar)$/.test(ty)) return 9;
    if (/^(house|detached|semidetached_house|terrace|bungalow)$/.test(ty)) return 8;
    return 12;                                   // typical German multi-storey urban block (~4 floors)
  }

  const closed = g => g.length > 3 && g[0].lat === g[g.length - 1].lat && g[0].lon === g[g.length - 1].lon;
  const ring = g => g.map(p => [p.lon, p.lat]);

  function coverClass(t) {
    if (t.natural === "water" || t.natural === "wetland" || t.waterway === "riverbank") return { cls: 2 };
    if (t.landuse === "forest" || t.natural === "wood") return { cls: 1, canopy: { top: 16, base: 4 } };
    if (t.natural === "scrub") return { cls: 1, canopy: { top: 3, base: 0.5 } };
    return { cls: 1 };
  }

  /** Returns {buildings:[{rings,h}], trees:[{lng,lat,h,cd}], cover:[{rings,cls,canopy?}], stats} */
  function parseOverpass(json) {
    const buildings = [], trees = [], cover = [];
    for (const el of json.elements || []) {
      const t = el.tags || {};
      if (el.type === "node" && t.natural === "tree") {
        trees.push({ lng: el.lon, lat: el.lat, h: num(t.height) > 0 ? num(t.height) : 12,
          cd: num(t.diameter_crown) > 0 ? num(t.diameter_crown) : 7, src: "osm" });
        continue;
      }
      let rings = [];
      if (el.type === "way" && el.geometry) {
        if (t.natural === "tree_row") {
          const g = el.geometry;
          for (let i = 0; i + 1 < g.length; i++) {
            const dx = (g[i + 1].lon - g[i].lon) * 71500, dy = (g[i + 1].lat - g[i].lat) * 111000;
            const L = Math.hypot(dx, dy), k = Math.max(1, Math.round(L / 8));
            for (let j = 0; j < k; j++) trees.push({ lng: g[i].lon + (g[i + 1].lon - g[i].lon) * j / k, lat: g[i].lat + (g[i + 1].lat - g[i].lat) * j / k, h: 12, cd: 7, src: "row" });
          }
          continue;
        }
        if (closed(el.geometry)) rings = [ring(el.geometry)];
      } else if (el.type === "relation" && el.members) {
        for (const m of el.members) if (m.geometry && closed(m.geometry) && (m.role === "outer" || m.role === "inner")) rings.push(ring(m.geometry));
      }
      if (!rings.length) continue;
      if (t.building) {
        if (t.location === "underground" || num(t.layer) < 0 || t.building === "roof") continue;
        buildings.push({ rings, h: buildingHeight(t), tagged: !!(t.height || t["building:levels"]) });
      } else {
        cover.push({ rings, ...coverClass(t) });
      }
    }
    const tagged = buildings.filter(b => b.tagged).length;
    return { buildings, trees, cover, stats: { buildings: buildings.length, heightTagged: tagged, trees: trees.length, cover: cover.length } };
  }

  async function fetchOSM(bbox) {
    const body = "data=" + encodeURIComponent(overpassQuery(bbox));
    let lastErr;
    for (const url of OVERPASS) {
      try {
        const json = await fetchJSON(url, { method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded" } }, 45000);
        return parseOverpass(json);
      } catch (e) { lastErr = e; }
    }
    throw new Error("OpenStreetMap servers are busy (" + (lastErr && lastErr.message) + "). Please try again in a minute.");
  }

  /* ---------------- weather ---------------- */
  async function fetchSummer(lat, lng) {
    const p = new URLSearchParams({
      latitude: lat.toFixed(4), longitude: lng.toFixed(4), start_date: SUMMER[0], end_date: SUMMER[1],
      hourly: "temperature_2m,relative_humidity_2m,wind_speed_10m,shortwave_radiation,direct_normal_irradiance,diffuse_radiation",
      daily: "temperature_2m_max,temperature_2m_min", timezone: "Europe/Berlin", wind_speed_unit: "ms",
    });
    const j = await fetchJSON("https://archive-api.open-meteo.com/v1/archive?" + p, {}, 30000);
    const days = j.daily.time.map((d, i) => ({ date: d, tmax: j.daily.temperature_2m_max[i] })).filter(d => d.tmax != null);
    const hottest = [...days].sort((a, b) => b.tmax - a.tmax).slice(0, 5);
    return { raw: j, hottest, utcOffsetSec: j.utc_offset_seconds };
  }

  function dayWeather(summer, date) {
    const H = summer.raw.hourly, i0 = H.time.indexOf(date + "T00:00");
    if (i0 < 0) throw new Error("No weather for " + date);
    const sl = k => H[k].slice(i0, i0 + 24).map(v => v == null ? 0 : v);
    return {
      times: H.time.slice(i0, i0 + 24), ta: sl("temperature_2m"), rh: sl("relative_humidity_2m"), wind: sl("wind_speed_10m"),
      ghi: sl("shortwave_radiation"), dni: sl("direct_normal_irradiance"), dhi: sl("diffuse_radiation"),
      utcOffsetSec: summer.utcOffsetSec, date, source: "Open-Meteo historical weather (ERA5 / national models)",
    };
  }

  /** Fallback when the weather API is unreachable: clear-sky hot day (Tmax 35 °C). */
  function syntheticHotDay(lat, lng, sunPosition, tmax = 35) {
    const times = [], ta = [], rh = [], wind = [], ghi = [], dni = [], dhi = [];
    for (let h = 0; h < 24; h++) {
      const t = `2026-07-01T${String(h).padStart(2, "0")}:00`; times.push(t);
      const x = Math.cos((h - 16) / 24 * 2 * Math.PI);
      ta.push(tmax - 8 + 8 * x); rh.push(40 - 15 * x); wind.push(2.5);
      const sp = sunPosition(new Date(Date.parse(t + ":00Z") - 7200e3 - 1800e3), lat, lng);
      const s = Math.max(0, Math.sin(sp.elev * Math.PI / 180));
      const dn = s > 0.02 ? 900 * Math.exp(-0.16 / s) : 0, df = s > 0 ? 60 + 90 * s : 0;
      dni.push(dn); dhi.push(df); ghi.push(dn * s + df);
    }
    return { times, ta, rh, wind, ghi, dni, dhi, utcOffsetSec: 7200, date: "reference hot day", source: "Synthetic clear-sky reference day (weather service unreachable)" };
  }

  /* ---------------- geocoding ---------------- */
  async function geocode(q) {
    const p = new URLSearchParams({ q, limit: "6", lang: "de", bbox: DE_BBOX.join(",") });
    const j = await fetchJSON("https://photon.komoot.io/api/?" + p, {}, 10000);
    return (j.features || []).map(f => {
      const pr = f.properties, parts = [pr.name, pr.street && (pr.street + (pr.housenumber ? " " + pr.housenumber : "")), pr.city || pr.town || pr.village, pr.state].filter(Boolean);
      return { label: [...new Set(parts)].join(", "), lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], extent: pr.extent };
    });
  }

  const inGermany = (lng, lat) => lng >= DE_BBOX[0] && lng <= DE_BBOX[2] && lat >= DE_BBOX[1] && lat <= DE_BBOX[3];

  root.SiteHeatData = { fetchOSM, parseOverpass, fetchSummer, dayWeather, syntheticHotDay, geocode, inGermany, DE_BBOX };
})(typeof self !== "undefined" ? self : this);
