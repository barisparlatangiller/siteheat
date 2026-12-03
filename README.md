# SiteHeat

**How hot does your site really feel?** SiteHeat shows the felt temperature (UTCI) of any square, street or schoolyard in Germany, hour by hour, on satellite imagery. It ranks the hotspots, estimates exposure over the whole summer, tests trees, shade sails and unsealing, and exports PDF, GeoPackage, Shapefile, GeoTIFF and DXF.

![SiteHeat](docs/assets/og.png)

- **Live app:** `https://barisparlatangiller.github.io/siteheat/app.html` (after publishing, see below)
- **Landing page:** `https://barisparlatangiller.github.io/siteheat/`
- **Method & validation:** [METHOD.md](METHOD.md)
- **Pitch deck:** `docs/pitch.html` (arrow keys; Ctrl+P for PDF) · PDF in [startup/SiteHeat_Pitch_Deck.pdf](startup/SiteHeat_Pitch_Deck.pdf)
- **Startup & funding pack (DE/TR/EN):** [startup/](startup/) — start with [startup/00_YOL_HARITASI_TR.md](startup/00_YOL_HARITASI_TR.md)

## What it does

| | |
|---|---|
| **Anywhere in Germany** | Search an address or draw a rectangle/polygon (up to 35 ha). |
| **Two engines** | *Screen*: OpenStreetMap + Open-Meteo, 1–2 m, about 10 s, runs entirely in the browser. *Precision*: 1 m SOLWEIG with LiDAR, cadastre and tree register (pilot: Frankfurt old town). |
| **Hour by hour** | Felt temperature (UTCI) and radiant temperature (Tmrt) for all 24 hours of the hottest day of summer 2026, or any other summer day. |
| **Heat grade A–E** | Based on the hours of very strong heat stress (UTCI ≥ 38 °C) between 10 and 19 h. |
| **Hotspots** | Ranked problem areas with reasons (sun hours, sky view, sealed surface) and the number of trees that would fix them. |
| **Summer 2026** | Hours of heat stress per spot over June to August, hot days, tropical nights and heat waves at the location. |
| **Scenarios** | Trees (discrete 7 m crowns, spaced, kept clear of façades), shade sails and unsealing, placed on the hottest spots first or evenly. |
| **Downloads** | PDF report · GIS package (GeoPackage + Shapefiles + GeoTIFFs) · layered DXF for AutoCAD/Rhino/Vectorworks · 24-band GeoTIFF · GeoJSON · share link. All in ETRS89 / UTM 32N (EPSG:25832). |

No server is needed: everything runs as static files on GitHub Pages; computation happens in the visitor's browser (Web Worker).

## Publish on GitHub Pages

1. Create a repository `siteheat` on GitHub and upload the contents of this folder (keep the folder structure).
2. *Settings → Pages → Build and deployment*: Source **Deploy from a branch**, branch `main`, folder **/docs**.
3. Before going public in Germany, fill in [`docs/impressum.html`](docs/impressum.html) and [`docs/datenschutz.html`](docs/datenschutz.html) (legal requirement) and set your contact email in [`docs/assets/config.js`](docs/assets/config.js).

Run locally:

```bash
npm run serve          # or: python3 -m http.server -d docs 8000
# open http://localhost:8000/app.html
```

## Repository layout

```
docs/                       GitHub Pages root (the product)
  index.html                landing page (EN/DE)
  pitch.html                11-slide pitch deck
  impressum.html, datenschutz.html   legal page templates (fill in before going public)
  app.html                  the application
  assets/
    app.js                  UI, drawing, analysis, scenarios, exports
    engine.js               Screen engine: grid, sky view, shadows, Tmrt, UTCI (Web Worker + Node)
    utci.js                 official UTCI polynomial (generated, see pipeline/gen_utci_js.py)
    insights.js             summer exposure, hotspots, plain-language summary
    data.js                 OpenStreetMap (Overpass), Open-Meteo, Photon geocoder
    export.js               GeoTIFF, Shapefile, GeoPackage (sql.js), DXF writers
    zip.js                  minimal ZIP writer
    config.js               contact email etc.
  data/frankfurt-altstadt/  1 m SOLWEIG pilot (27 June 2026, 24 hours) + calibration
  vendor/                   MapLibre GL, proj4, jsPDF, sql.js, Inter font (self-hosted, no Google requests)
pipeline/
  calibrate.py              per-hour calibration from the SOLWEIG frames
  gen_utci_js.py            generates docs/assets/utci.js from pythermalcomfort
tests/
  validate_screen.js        Screen engine vs SOLWEIG (writes tests/validation.json)
  e2e.py                    headless end-to-end test with mocked APIs, checks every export
METHOD.md · ROADMAP.md · startup/
```

## Tests

```bash
npm install                       # dev dependency: pngjs
node tests/validate_screen.js     # engine validation against SOLWEIG
pip install playwright geopandas rasterio ezdxf && python tests/e2e.py
```

## Data and licences

Code: MIT (see LICENSE). Data shown or used at runtime: © OpenStreetMap contributors (ODbL), Open-Meteo.com (CC BY 4.0), Esri World Imagery and CARTO basemaps (attribution in the map), Precision pilot: HVBG Hessen (Datenlizenz Deutschland – Namensnennung 2.0), Stadt Frankfurt am Main (Baumkataster), Deutscher Wetterdienst. Vendored libraries keep their own licences in `docs/vendor/`.

SiteHeat provides screening estimates. It is not a field measurement and does not replace a planning-grade microclimate study.
