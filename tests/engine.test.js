// Quick unit checks: node tests/engine.test.js
const assert = require("assert");
const U = require("../docs/assets/utci.js"), E = require("../docs/assets/engine.js"), X = require("../docs/assets/export.js");
// UTCI reference value (pythermalcomfort: tdb 25, tr 25, v 1, rh 50 -> 24.6)
assert(Math.abs(U.utci(25, 25, 1, 50) - 24.6) < 0.1, "UTCI reference");
// Sun: Frankfurt, 21 June 2026 11:30 UTC -> elevation ~63°, azimuth ~180°
const sp = E.sunPosition(new Date(Date.UTC(2026, 5, 21, 11, 30)), 50.11, 8.68);
assert(sp.elev > 62 && sp.elev < 64.5 && sp.az > 170 && sp.az < 195, "sun position " + JSON.stringify(sp));
// Shadow: a 20 m block south of a point shades it at noon
const site = [[[8.68, 50.11], [8.6806, 50.11], [8.6806, 50.1104], [8.68, 50.1104], [8.68, 50.11]]];
const bld = { rings: [[[8.6801, 50.10985], [8.6805, 50.10985], [8.6805, 50.10995], [8.6801, 50.10995], [8.6801, 50.10985]]], h: 20 };
const g = E.buildGrid({ site, buildings: [bld], trees: [], cover: [] }, { cell: 1, buffer: 30 });
const tau = E.shadowTau(g, 180, 30);
const [x, y] = g.P.fwd(8.6803, 50.11005), i = Math.floor((g.y0 - y) / g.cs) * g.w + Math.floor((x - g.x0) / g.cs);
assert(tau[i] === 0, "north of building is shaded");
// Vectoriser: donut + island → 2 polygons, one with a hole
const w = 9, h = 7, m = new Uint8Array(w * h);
for (let r = 1; r < 6; r++) for (let c = 1; c < 6; c++) m[r * w + c] = 1; m[3 * w + 3] = 0; m[2 * w + 7] = 1;
const polys = X.assemble(X.traceMask(m, w, h).map(rg => rg.map(([c, r]) => [c, -r])), 0);
assert(polys.length === 2 && polys.some(p => p.length === 2), "donut + island");
// GeoTIFF header
const t = X.geotiff([new Float32Array([1, 2, 3, NaN])], 2, 2, 500000, 5500000, 1, ["test"]);
assert(t[0] === 0x49 && t[2] === 42, "tiff magic");
console.log("all engine tests passed");
