# SiteHeat — method, validation and limitations

## 1. Indicators

| Indicator | Meaning |
|---|---|
| **UTCI** (Universal Thermal Climate Index) | "Felt temperature" for a person outdoors, combining air temperature, humidity, wind and radiation. Classes: 26–32 °C moderate, 32–38 strong, 38–46 very strong, ≥ 46 extreme heat stress. |
| **Tmrt** (mean radiant temperature) | Combined effect of sun, sky and surrounding surfaces on a person; the main driver of differences within a site. |
| **Hours ≥ 38 °C** | Hours between 10:00 and 19:59 local time with UTCI ≥ 38 °C, per cell. Site value = average over open ground. |
| **Heat grade** | A < 1 h, B < 3 h, C < 5 h, D < 7 h, E ≥ 7 h of very strong heat stress (site average, analysed day). |
| **Hotspot share** | Share of open ground with ≥ 6 h of very strong heat stress. |

"Open ground" = all cells inside the site that are not buildings.

## 2. Precision engine (pilot: Frankfurt old town)

SOLWEIG (UMEP, umep-dev `solweig`) at 1 m with HVBG DGM1/DOM1 LiDAR elevation, ALKIS buildings, the Frankfurt tree register (crown height and diameter), a surface map and DWD station weather for the 24–28 June 2026 heatwave. Hourly Tmrt and UTCI frames for 27 June 2026 (air temperature up to 40.8 °C) are shipped with the app. Details: [Urban-Heat-Stress---Frankfurt-Platz](https://github.com/barisparlatangiller/Urban-Heat-Stress---Frankfurt-Platz).

## 3. Screen engine (any site in Germany)

Runs in the browser in about 5–15 s.

1. **Inputs.** Buildings, trees (points and tree rows), woods, parks, grass and water from OpenStreetMap (Overpass API). Building height from `height`, else `building:levels` × 3.1 m, else type defaults (12 m for urban blocks). Hourly weather for summer 2026 from Open-Meteo (air temperature, humidity, 10 m wind, global, direct-normal and diffuse radiation).
2. **Grid.** Local equal-distance grid, 1–2 m (≤ ~90 000 analysis cells), with a 60 m buffer of surrounding buildings and trees for shading.
3. **Sky view factor.** 16-direction horizon scan up to 80 m over buildings and tree crowns.
4. **Shadows.** Sun position (NOAA algorithm) at the middle of each hour; ray marching towards the sun. Buildings are opaque; tree crowns transmit 3 % (leaf-on, as in SOLWEIG).
5. **Radiation budget.** Six-direction approach for a standing person (absorption 0.70 short-wave, 0.97 long-wave; Fanger projected-area factor). Ground temperature rises with absorbed radiation depending on surface (paved, vegetated, water); walls warm with daytime radiation. A daytime offset of +3.6 K calibrates the engine to the SOLWEIG pilot (see §5).
6. **UTCI.** Official 6th-order polynomial (Bröde et al. 2012), generated from `pythermalcomfort` and checked against it (max. difference < 0.05 °C).

## 4. Summer exposure, hotspots and scenarios

- **Summer 2026** (June–August, 10–19 h): for every day, cells are grouped by sky view, shade state (sun / tree shade / building shade, taken from the analysed day at the same clock hour) and surface; the radiation budget and UTCI are evaluated for each group with that day's weather. This gives hours ≥ 32 / ≥ 38 °C and "hot-stress days" (≥ 4 h above 38 °C) per cell. The sun path in June–August differs only moderately, so this is an estimate. For Precision sites, sky view is simplified (0.6 open, 0.25 under trees).
- **Hotspots:** cells in the top 30 % of summer hours ≥ 38 °C (or the analysed day if no summer weather) on open ground without trees, smoothed with a 3 × 3 majority filter, split into connected areas ≥ 25 m², ranked by area × severity. Suggested trees = enough 7 m crowns to shade half of the area; expected cooling = UTCI change when the area reaches tree-shade radiant temperature at the peak hour.
- **Scenarios:** trees are placed as discrete 7 m crowns (8 m spacing, ≥ 3 m from façades), shade sails as 6 × 6 m panels, unsealing on remaining cells; "hottest spots first" uses daytime mean Tmrt. Screen: Tmrt is recomputed with the physical model (tree shade: transmissivity 0.03 and reduced sky view; sails: opaque with a warm underside, +3 K; unsealed: vegetated surface). Precision: Tmrt drops to the hourly tree-shade / building-shade level of the simulation; UTCI follows the per-hour UTCI–Tmrt slope of the simulation (R² ≈ 1, because air temperature and wind are uniform). **Air-temperature cooling by trees and green ground is not included**, so effects are conservative.

## 5. Validation

Screen engine vs 1 m SOLWEIG, 27 June 2026, 16:00 CEST, same buildings (ALKIS + LiDAR heights) and trees (tree register), clear-sky weather reproducing the day, open-ground cells (`tests/validate_screen.js`, results in `tests/validation.json`):

| Site | Cells | Pearson r | Bias (K) | MAE (K) | Sun/shade agreement |
|---|---|---|---|---|---|
| Römerberg / Paulsplatz | 14 873 | 0.857 | −0.8 | 3.85 | 92.3 % |
| Hauptwache / Rossmarkt | 14 090 | 0.864 | −0.3 | 4.05 | 91.8 % |
| Konstablerwache | 9 695 | 0.879 | +0.2 | 3.52 | 93.3 % |

Before the +3.6 K calibration the bias was −3.2 to −4.2 K, consistent with SOLWEIG's known positive long-wave bias. This validates the Screen engine against SOLWEIG, **not against measurements**; a field campaign (globe thermometers, mobile transects) is on the roadmap.

## 6. Limitations

- OpenStreetMap completeness varies: missing trees or heights change results (the app shows how many buildings have height information).
- Air temperature and wind are uniform per hour (no urban heat island advection, no canyon wind reduction): felt temperatures in enclosed squares are probably underestimated.
- Temporary shade (awnings, umbrellas, market stalls), fountains, façade greening and exact surface materials are not modelled.
- Summer exposure re-uses the shade pattern of the analysed day for all days.
- Weather comes from reanalysis / model data (Open-Meteo) for the Screen engine and from the airport station for the Precision pilot, not from the site itself.
