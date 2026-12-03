"""Calibrate SiteHeat's in-browser scenario model from a SOLWEIG pilot.

The browser cannot re-run SOLWEIG, so scenarios are estimated with a few
hour-by-hour numbers taken from the simulation itself:

* tree_shade_tmrt   - median Tmrt under existing street-tree canopy
* bldg_shade_tmrt   - median Tmrt of open ground shaded by buildings
* sun_tmrt          - median Tmrt of sunlit open ground
* utci_per_tmrt     - slope of UTCI against Tmrt across all open pixels
                      (air temperature, humidity and wind are uniform per hour
                      in the pilot, so the relation is close to linear)

Sun / shade on open ground is separated per hour with Otsu's threshold on
the Tmrt histogram (the distribution is clearly bimodal by day).

Usage:  python pipeline/calibrate.py docs/data/frankfurt-altstadt
Writes: <site>/calibration.json
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image


def decode(path: Path, lo: float, hi: float) -> np.ndarray:
    v = np.asarray(Image.open(path).convert("L")).astype("float64")
    out = lo + (v - 1) / 254 * (hi - lo)
    out[v == 0] = np.nan
    return out


def otsu(x: np.ndarray) -> float:
    hist, edges = np.histogram(x, bins=256)
    mids = (edges[:-1] + edges[1:]) / 2
    w0 = np.cumsum(hist)
    w1 = w0[-1] - w0
    m0 = np.cumsum(hist * mids) / np.maximum(w0, 1)
    m1 = (np.sum(hist * mids) - np.cumsum(hist * mids)) / np.maximum(w1, 1)
    return float(mids[np.argmax(w0 * w1 * (m0 - m1) ** 2)])


def main(site: Path) -> None:
    man = json.loads((site / "manifest.json").read_text())
    (tlo, thi), (ulo, uhi) = man["ranges"]["tmrt"], man["ranges"]["utci"]
    trees = np.asarray(Image.open(site / "trees.png").convert("RGBA"))[..., 3] > 0

    hours = {}
    for f in sorted((site / "frames").glob("tmrt_*.png")):
        key = f.stem.split("_", 1)[1]                       # 20260627_14
        h = int(key[-2:])
        tm = decode(f, tlo, thi)
        ut = decode(site / "frames" / f"utci_{key}.png", ulo, uhi)
        ok = np.isfinite(tm) & np.isfinite(ut)
        open_ = ok & ~trees
        rec = {"tree_shade_tmrt": round(float(np.nanmedian(tm[ok & trees])), 2)}
        x, y = tm[ok].ravel().astype("float64"), ut[ok].ravel().astype("float64")
        xc, yc = x - x.mean(), y - y.mean()
        slope = float((xc * yc).sum() / (xc * xc).sum())
        r2 = float(1 - ((yc - slope * xc) ** 2).sum() / (yc * yc).sum())
        rec.update(utci_per_tmrt=round(float(slope), 4), utci_fit_r2=round(float(r2), 3))
        spread = np.nanpercentile(tm[open_], 95) - np.nanpercentile(tm[open_], 5)
        if spread > 8:                                       # daytime: sun and shade separate clearly
            thr = otsu(tm[open_])
            sun, shade = tm[open_ & (tm >= thr)], tm[open_ & (tm < thr)]
            rec.update(sun_threshold=round(thr, 2), sun_tmrt=round(float(np.median(sun)), 2),
                       bldg_shade_tmrt=round(float(np.median(shade)), 2),
                       sun_share=round(float(sun.size / (sun.size + shade.size)), 3))
        else:                                                # night / overcast: no sun-shade contrast
            med = round(float(np.nanmedian(tm[open_])), 2)
            rec.update(sun_threshold=None, sun_tmrt=med, bldg_shade_tmrt=med, sun_share=0.0)
        hours[h] = rec
        print(f"{h:02d} CET  sun {rec['sun_tmrt']:5.1f}  bldg-shade {rec['bldg_shade_tmrt']:5.1f}  "
              f"tree {rec['tree_shade_tmrt']:5.1f}  dUTCI/dTmrt {slope:.3f} (r2 {r2:.2f})")

    cal = {
        "day": f"{key[:4]}-{key[4:6]}-{key[6:8]}",
        "timezone": "CET (UTC+1); add 1 h for local summer time (CEST)",
        "day_hours_cet": [9, 18],
        "hours": hours,
        "assumptions": {
            "sail_extra_tmrt": 3.0,
            "unseal_sun_tmrt": -1.5,
            "unseal_shade_tmrt": -0.5,
            "note": "Shade sails: building-shade Tmrt + 3 K (warm underside, no evapotranspiration). "
                    "Unsealing: literature-based Tmrt change for paving to vegetated ground; air-temperature "
                    "cooling is NOT included. Trees: existing-canopy Tmrt from the SOLWEIG run.",
        },
    }
    (site / "calibration.json").write_text(json.dumps(cal, indent=1))
    print("written", site / "calibration.json")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "docs/data/frankfurt-altstadt"))
