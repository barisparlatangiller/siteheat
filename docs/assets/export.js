/* SiteHeat exporters: GeoTIFF, Shapefile, GeoPackage, DXF — written in the browser, no server.
 * All outputs use ETRS89 / UTM zone 32N (EPSG:25832). */
(function (root) {
  "use strict";
  const EPSG = 25832;
  const WKT_ESRI = 'PROJCS["ETRS_1989_UTM_Zone_32N",GEOGCS["GCS_ETRS_1989",DATUM["D_ETRS_1989",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",9.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]';
  const WKT_OGC = 'PROJCS["ETRS89 / UTM zone 32N",GEOGCS["ETRS89",DATUM["European_Terrestrial_Reference_System_1989",SPHEROID["GRS 1980",6378137,298.257222101,AUTHORITY["EPSG","7019"]],AUTHORITY["EPSG","6258"]],PRIMEM["Greenwich",0,AUTHORITY["EPSG","8901"]],UNIT["degree",0.0174532925199433,AUTHORITY["EPSG","9122"]],AUTHORITY["EPSG","4258"]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",9],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1,AUTHORITY["EPSG","9001"]],AXIS["Easting",EAST],AXIS["Northing",NORTH],AUTHORITY["EPSG","25832"]]';

  /* ------------------------------------------------------------ binary helper */
  class Buf {
    constructor(n = 1 << 16) { this.b = new ArrayBuffer(n); this.v = new DataView(this.b); this.p = 0; }
    need(k) { if (this.p + k <= this.b.byteLength) return; let n = this.b.byteLength * 2; while (n < this.p + k) n *= 2; const nb = new ArrayBuffer(n); new Uint8Array(nb).set(new Uint8Array(this.b)); this.b = nb; this.v = new DataView(nb); }
    u8(x) { this.need(1); this.v.setUint8(this.p, x); this.p += 1; return this; }
    u16(x, be) { this.need(2); this.v.setUint16(this.p, x, !be); this.p += 2; return this; }
    i32(x, be) { this.need(4); this.v.setInt32(this.p, x, !be); this.p += 4; return this; }
    u32(x, be) { this.need(4); this.v.setUint32(this.p, x, !be); this.p += 4; return this; }
    f64(x, be) { this.need(8); this.v.setFloat64(this.p, x, !be); this.p += 8; return this; }
    f32(x) { this.need(4); this.v.setFloat32(this.p, x, true); this.p += 4; return this; }
    bytes(a) { this.need(a.length); new Uint8Array(this.b, this.p, a.length).set(a); this.p += a.length; return this; }
    out() { return new Uint8Array(this.b, 0, this.p).slice(); }
  }
  const enc = s => new TextEncoder().encode(s);

  /* ------------------------------------------------------------ GeoTIFF */
  /** bands: Float32Array[] (row-major, NaN = nodata); names: band descriptions */
  function geotiff(bands, w, h, x0, yTop, cs, names = []) {
    const nb = bands.length, entries = [];
    const SHORT = 3, LONG = 4, DOUBLE = 12, ASCII = 2;
    const meta = `<GDALMetadata>${names.map((n, i) => `<Item name="DESCRIPTION" sample="${i}" role="description">${n}</Item>`).join("")}</GDALMetadata>\0`;
    const add = (tag, type, vals) => entries.push({ tag, type, vals });
    add(256, LONG, [w]); add(257, LONG, [h]); add(258, SHORT, Array(nb).fill(32)); add(259, SHORT, [1]); add(262, SHORT, [1]);
    add(273, LONG, Array(nb).fill(0)); add(277, SHORT, [nb]); add(278, LONG, [h]); add(279, LONG, Array(nb).fill(w * h * 4));
    add(284, SHORT, [nb > 1 ? 2 : 1]); if (nb > 1) add(338, SHORT, Array(nb - 1).fill(0)); add(339, SHORT, Array(nb).fill(3));
    add(33550, DOUBLE, [cs, cs, 0]); add(33922, DOUBLE, [0, 0, 0, x0, yTop, 0]);
    add(34735, SHORT, [1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, EPSG]);
    if (names.length) add(42112, ASCII, meta); add(42113, ASCII, "-9999\0");
    entries.sort((a, b) => a.tag - b.tag);
    const size = { [SHORT]: 2, [LONG]: 4, [DOUBLE]: 8, [ASCII]: 1 };
    const ifdSize = 2 + entries.length * 12 + 4;
    let extra = 8 + ifdSize;
    for (const e of entries) { const n = e.type === ASCII ? e.vals.length : e.vals.length; e.n = n; const bytes = n * size[e.type]; if (bytes > 4) { e.off = extra; extra += bytes + (bytes & 1); } }
    const dataStart = extra, stripOffs = bands.map((_, i) => dataStart + i * w * h * 4);
    entries.find(e => e.tag === 273).vals = stripOffs;
    const B = new Buf(dataStart + nb * w * h * 4 + 16);
    B.u8(0x49).u8(0x49).u16(42).u32(8).u16(entries.length);
    const wr = (e) => { if (e.type === ASCII) B.bytes(enc(e.vals)); else for (const v of e.vals) e.type === SHORT ? B.u16(v) : e.type === LONG ? B.u32(v) : B.f64(v); };
    for (const e of entries) {
      B.u16(e.tag).u16(e.type).u32(e.n);
      const bytes = e.n * size[e.type];
      if (bytes > 4) B.u32(e.off);
      else { const p0 = B.p; wr(e); while (B.p < p0 + 4) B.u8(0); }
    }
    B.u32(0);
    for (const e of entries) if (e.off) { B.p = e.off; wr(e); if (B.p & 1) B.u8(0); }
    B.p = dataStart;
    for (const band of bands) for (let i = 0; i < w * h; i++) { const v = band[i]; B.f32(v === v ? v : -9999); }
    return B.out();
  }

  /* ------------------------------------------------------------ raster → polygons */
  /** Trace the outlines of a binary mask (grid units, y down). Returns rings [[c,r],...] closed. */
  function traceMask(mask, w, h) {
    const out = new Map(), key = (x, y) => y * (w + 1) + x;
    const push = (x0, y0, x1, y1) => { const k = key(x0, y0); if (!out.has(k)) out.set(k, []); out.get(k).push([x1, y1, false]); };
    const at = (c, r) => c >= 0 && r >= 0 && c < w && r < h && mask[r * w + c];
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      if (!mask[r * w + c]) continue;
      if (!at(c, r - 1)) push(c, r, c + 1, r);
      if (!at(c + 1, r)) push(c + 1, r, c + 1, r + 1);
      if (!at(c, r + 1)) push(c + 1, r + 1, c, r + 1);
      if (!at(c - 1, r)) push(c, r + 1, c, r);
    }
    const rings = [];
    for (const [k0, list] of out) for (const e0 of list) {
      if (e0[2]) continue;
      const sx = k0 % (w + 1), sy = (k0 / (w + 1)) | 0, ring = [[sx, sy]];
      let px = sx, py = sy, e = e0;
      while (e) {
        e[2] = true; const dx = Math.sign(e[0] - px), dy = Math.sign(e[1] - py);
        px = e[0]; py = e[1]; ring.push([px, py]);
        if (px === sx && py === sy) break;
        const cand = (out.get(key(px, py)) || []).filter(x => !x[2]);
        if (!cand.length) break;
        // prefer turning right (interior is on the right) to split diagonal pinch points
        cand.sort((a, b) => turn(dx, dy, a[0] - px, a[1] - py) - turn(dx, dy, b[0] - px, b[1] - py));
        e = cand[0];
      }
      for (const part of splitRing(ring)) if (part.length >= 4) rings.push(simplify(part));
    }
    return rings;
  }
  /** Split a ring that passes through the same vertex twice (diagonal pinch) into simple rings. */
  function splitRing(ring) {
    const out = [], stack = [], seen = new Map();
    for (const p of ring.slice(0, -1)) {
      const k = p[0] + "," + p[1];
      if (seen.has(k)) {
        const loop = stack.splice(seen.get(k));
        for (const q of loop) seen.delete(q[0] + "," + q[1]);
        if (loop.length >= 3) out.push([...loop, loop[0]]);
      }
      seen.set(k, stack.length); stack.push(p);
    }
    if (stack.length >= 3) out.push([...stack, stack[0]]);
    return out;
  }
  function turn(dx, dy, nx, ny) { const cr = dx * ny - dy * nx; return cr > 0 ? 0 : cr === 0 ? 1 : 2; }
  function simplify(r) {
    const o = [r[0]];
    for (let i = 1; i < r.length - 1; i++) { const a = o[o.length - 1], b = r[i], c = r[i + 1]; if ((b[0] - a[0]) * (c[1] - b[1]) !== (b[1] - a[1]) * (c[0] - b[0])) o.push(b); }
    o.push(r[r.length - 1]); return o;
  }
  const signedArea = ring => { let a = 0; for (let i = 0; i + 1 < ring.length; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]; return a / 2; };
  function pip(pt, ring) {
    let ins = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) ins = !ins;
    }
    return ins;
  }
  /** Rings in world coords (y up) → polygons [[outer(CCW), hole(CW)...], ...], dropping outers below minArea. */
  function assemble(rings, minArea = 0) {
    if (!rings.length) return [];
    // traced outer boundaries all share one orientation; the largest ring is always an outer boundary
    const sg = Math.sign(signedArea(rings.reduce((m, r) => Math.abs(signedArea(r)) > Math.abs(signedArea(m)) ? r : m, rings[0])));
    const outers = [], holes = [];
    for (const r of rings) { const a = signedArea(r) * sg; if (a > 0) outers.push({ r, a, holes: [] }); else if (a < 0) holes.push(r); }
    outers.sort((x, y) => x.a - y.a);
    for (const hl of holes) { const p = [(hl[0][0] + hl[1][0]) / 2, (hl[0][1] + hl[1][1]) / 2]; const o = outers.find(o => pip(p, o.r)); if (o) o.holes.push(hl); }
    return outers.filter(o => o.a >= minArea).map(o => [o.r, ...o.holes]);
  }

  /* ------------------------------------------------------------ Shapefile */
  /** layer: {type:"polygon"|"point", features:[{geom, props}], fields:[{name,type:"C"|"N",len,dec}]} */
  function shapefile(layer) {
    const isPt = layer.type === "point", stype = isPt ? 1 : 5;
    const recs = layer.features.map(f => {
      const B = new Buf(256);
      if (isPt) { B.i32(1).f64(f.geom[0]).f64(f.geom[1]); return { b: B.out(), box: [f.geom[0], f.geom[1], f.geom[0], f.geom[1]] }; }
      const parts = [];
      for (const poly of f.geom) poly.forEach((ring, k) => { const ccw = signedArea(ring) > 0; parts.push(k === 0 ? (ccw ? ring.slice().reverse() : ring) : (ccw ? ring : ring.slice().reverse())); });
      const pts = parts.flat(), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      B.i32(5); box.forEach(v => B.f64(v)); B.i32(parts.length).i32(pts.length);
      let k = 0; for (const p of parts) { B.i32(k); k += p.length; }
      for (const [x, y] of pts) B.f64(x).f64(y);
      return { b: B.out(), box };
    });
    const bbox = recs.length ? [Math.min(...recs.map(r => r.box[0])), Math.min(...recs.map(r => r.box[1])), Math.max(...recs.map(r => r.box[2])), Math.max(...recs.map(r => r.box[3]))] : [0, 0, 0, 0];
    const header = (len) => { const B = new Buf(100); B.i32(9994, true); for (let i = 0; i < 5; i++) B.i32(0, true); B.i32(len / 2, true); B.i32(1000).i32(stype); bbox.forEach(v => B.f64(v)); for (let i = 0; i < 4; i++) B.f64(0); return B.out(); };
    const shpLen = 100 + recs.reduce((s, r) => s + 8 + r.b.length, 0), shxLen = 100 + 8 * recs.length;
    const S = new Buf(shpLen), X = new Buf(shxLen);
    S.bytes(header(shpLen)); X.bytes(header(shxLen));
    let off = 100;
    recs.forEach((r, i) => { S.i32(i + 1, true).i32(r.b.length / 2, true).bytes(r.b); X.i32(off / 2, true).i32(r.b.length / 2, true); off += 8 + r.b.length; });
    // DBF
    const fields = layer.fields, recLen = 1 + fields.reduce((s, f) => s + f.len, 0), hdrLen = 32 + 32 * fields.length + 1;
    const D = new Buf(hdrLen + recLen * recs.length + 1), now = new Date();
    D.u8(3).u8(now.getFullYear() - 1900).u8(now.getMonth() + 1).u8(now.getDate()).u32(recs.length).u16(hdrLen).u16(recLen);
    for (let i = 0; i < 20; i++) D.u8(0);
    for (const f of fields) {
      const nm = enc(f.name.slice(0, 10)); D.bytes(nm); for (let i = nm.length; i < 11; i++) D.u8(0);
      D.u8(f.type.charCodeAt(0)).u32(0).u8(f.len).u8(f.dec || 0); for (let i = 0; i < 14; i++) D.u8(0);
    }
    D.u8(0x0d);
    for (const f of layer.features) {
      D.u8(0x20);
      for (const fd of fields) {
        let v = f.props[fd.name]; v = v == null ? "" : fd.type === "N" ? Number(v).toFixed(fd.dec || 0) : String(v);
        let b = enc(v); if (b.length > fd.len) b = b.slice(0, fd.len);
        const padb = new Uint8Array(fd.len).fill(0x20);
        if (fd.type === "N") padb.set(b, fd.len - b.length); else padb.set(b, 0);
        D.bytes(padb);
      }
    }
    D.u8(0x1a);
    return { shp: S.out(), shx: X.out(), dbf: D.out(), prj: WKT_ESRI, cpg: "UTF-8" };
  }

  /* ------------------------------------------------------------ WKB / GeoPackage */
  function wkb(geom, type) {
    const B = new Buf(256);
    const ring = r => { B.u32(r.length); for (const [x, y] of r) B.f64(x).f64(y); };
    if (type === "point") { B.u8(1).u32(1).f64(geom[0]).f64(geom[1]); }
    else {
      B.u8(1).u32(6).u32(geom.length);
      for (const poly of geom) { B.u8(1).u32(3).u32(poly.length); poly.forEach((r, k) => ring(k === 0 ? (signedArea(r) > 0 ? r : r.slice().reverse()) : (signedArea(r) < 0 ? r : r.slice().reverse()))); }
    }
    return B.out();
  }
  function gpkgGeom(geom, type) { const w = wkb(geom, type), B = new Buf(w.length + 8); B.u8(0x47).u8(0x50).u8(0).u8(1).i32(EPSG).bytes(w); return B.out(); }

  let sqlPromise;
  function loadSql() {
    if (!sqlPromise) sqlPromise = new Promise((res, rej) => {
      const s = document.createElement("script"); s.src = "vendor/sql-wasm.js";
      s.onload = () => root.initSqlJs({ locateFile: f => "vendor/" + f }).then(res, rej);
      s.onerror = () => rej(new Error("could not load SQLite engine")); document.head.appendChild(s);
    });
    return sqlPromise;
  }
  /** layers: [{name, type, features, fields, description}] → Uint8Array (.gpkg) */
  async function geopackage(layers) {
    const SQL = await loadSql(), db = new SQL.Database();
    db.run(`PRAGMA application_id = 1196444487; PRAGMA user_version = 10400;
      CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT NOT NULL, srs_id INTEGER PRIMARY KEY, organization TEXT NOT NULL, organization_coordsys_id INTEGER NOT NULL, definition TEXT NOT NULL, description TEXT);
      CREATE TABLE gpkg_contents (table_name TEXT NOT NULL PRIMARY KEY, data_type TEXT NOT NULL, identifier TEXT UNIQUE, description TEXT DEFAULT '', last_change DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), min_x DOUBLE, min_y DOUBLE, max_x DOUBLE, max_y DOUBLE, srs_id INTEGER, CONSTRAINT fk_gc_r_srs_id FOREIGN KEY (srs_id) REFERENCES gpkg_spatial_ref_sys(srs_id));
      CREATE TABLE gpkg_geometry_columns (table_name TEXT NOT NULL, column_name TEXT NOT NULL, geometry_type_name TEXT NOT NULL, srs_id INTEGER NOT NULL, z TINYINT NOT NULL, m TINYINT NOT NULL, CONSTRAINT pk_geom_cols PRIMARY KEY (table_name, column_name));`);
    const srs = db.prepare("INSERT INTO gpkg_spatial_ref_sys VALUES (?,?,?,?,?,?)");
    srs.run(["Undefined cartesian SRS", -1, "NONE", -1, "undefined", ""]); srs.run(["Undefined geographic SRS", 0, "NONE", 0, "undefined", ""]);
    srs.run(["ETRS89 / UTM zone 32N", EPSG, "EPSG", EPSG, WKT_OGC, ""]); srs.free();
    for (const L of layers) {
      const t = L.name, isPt = L.type === "point";
      const cols = L.fields.map(f => `"${f.name}" ${f.type === "N" ? (f.dec ? "REAL" : "INTEGER") : "TEXT"}`).join(", ");
      db.run(`CREATE TABLE "${t}" (fid INTEGER PRIMARY KEY AUTOINCREMENT, geom ${isPt ? "POINT" : "MULTIPOLYGON"}${cols ? ", " + cols : ""})`);
      const ins = db.prepare(`INSERT INTO "${t}" (geom${L.fields.map(f => `, "${f.name}"`).join("")}) VALUES (?${L.fields.map(() => ",?").join("")})`);
      let bb = [Infinity, Infinity, -Infinity, -Infinity];
      for (const f of L.features) {
        const pts = isPt ? [f.geom] : f.geom.flat(2);
        for (const [x, y] of pts) { bb = [Math.min(bb[0], x), Math.min(bb[1], y), Math.max(bb[2], x), Math.max(bb[3], y)]; }
        ins.run([gpkgGeom(f.geom, L.type), ...L.fields.map(fd => f.props[fd.name] ?? null)]);
      }
      ins.free();
      if (!isFinite(bb[0])) bb = [0, 0, 0, 0];
      db.run("INSERT INTO gpkg_contents (table_name, data_type, identifier, description, min_x, min_y, max_x, max_y, srs_id) VALUES (?,?,?,?,?,?,?,?,?)", [t, "features", t, L.description || "", ...bb, EPSG]);
      db.run("INSERT INTO gpkg_geometry_columns VALUES (?,?,?,?,0,0)", [t, "geom", isPt ? "POINT" : "MULTIPOLYGON", EPSG]);
    }
    const out = db.export(); db.close(); return out;
  }

  /* ------------------------------------------------------------ DXF (R12, opens in AutoCAD, Rhino, Vectorworks, QGIS) */
  function dxf(layers, labels = []) {
    const L = [];
    const g = (c, v) => L.push(String(c), String(v));
    g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, "AC1009"); g(9, "$INSUNITS"); g(70, 6); g(0, "ENDSEC");
    g(0, "SECTION"); g(2, "TABLES"); g(0, "TABLE"); g(2, "LAYER"); g(70, layers.length + 1);
    for (const ly of [...layers, { name: "SH_LABELS", color: 7 }]) { g(0, "LAYER"); g(2, ly.name); g(70, 0); g(62, ly.color); g(6, "CONTINUOUS"); }
    g(0, "ENDTAB"); g(0, "ENDSEC");
    g(0, "SECTION"); g(2, "ENTITIES");
    for (const ly of layers) for (const f of ly.features) {
      if (ly.type === "point") { g(0, "CIRCLE"); g(8, ly.name); g(10, f.geom[0].toFixed(3)); g(20, f.geom[1].toFixed(3)); g(30, 0); g(40, f.radius || 3.5); continue; }
      for (const poly of f.geom) for (const ring of poly) {
        g(0, "POLYLINE"); g(8, ly.name); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, 1);
        for (let i = 0; i < ring.length - 1; i++) { g(0, "VERTEX"); g(8, ly.name); g(10, ring[i][0].toFixed(3)); g(20, ring[i][1].toFixed(3)); g(30, 0); }
        g(0, "SEQEND"); g(8, ly.name);
      }
    }
    for (const t of labels) { g(0, "TEXT"); g(8, "SH_LABELS"); g(10, t.x.toFixed(2)); g(20, t.y.toFixed(2)); g(30, 0); g(40, t.size || 2); g(1, t.text.replace(/[^\x20-\x7e]/g, "")); }
    g(0, "ENDSEC"); g(0, "EOF");
    return L.join("\r\n") + "\r\n";
  }

  root.SiteHeatExport = { geotiff, traceMask, assemble, shapefile, geopackage, dxf, wkb, WKT_ESRI, WKT_OGC, signedArea };
  if (typeof module !== "undefined" && module.exports) module.exports = root.SiteHeatExport;
})(typeof self !== "undefined" ? self : this);
