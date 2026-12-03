# Geschäftsmodell SiteHeat

## Wertversprechen

> „Von der Adresse zur Hitzeantwort in einer Minute – für Menschen, nicht für Gebäude.“

- **Schnell:** Ergebnis in ~10 Sekunden statt wochenlanger Mikroklimastudie.
- **Verständlich:** gefühlte Temperatur, Hitzenote A–E, Hotspots mit Begründung, Zusammenfassung in Alltagssprache.
- **Handlungsorientiert:** Bäume, Sonnensegel, Entsiegelung sofort testen; Effekt in °C.
- **Anschlussfähig:** GeoPackage, Shapefile, GeoTIFF, DXF (EPSG:25832) direkt in QGIS, ArcGIS, AutoCAD, Rhino.
- **Ehrlich:** Methode offen, Validierung gegen SOLWEIG veröffentlicht, Grenzen benannt.

## Kundensegmente

| Segment | Problem | Kaufanlass | Zahlungsbereitschaft |
|---|---|---|---|
| Kommunen (Klimaanpassungsmanagement, Stadtplanung, Grünflächenamt) | KAnG-Konzepte, Hitzeaktionspläne, Priorisierung von Maßnahmen | Konzepterstellung, Förderanträge, Ratsvorlagen | Lizenz 2.400–12.000 €/Jahr, Precision-Aufträge |
| Landschaftsarchitektur- & Planungsbüros | Wettbewerbe und Entwürfe brauchen Hitzenachweis | Wettbewerbsbeiträge, Entwurfsvarianten | Pro 39 €/Monat, Precision im Auftrag |
| Wohnungswirtschaft & soziale Träger (Kitas, Pflege) | Hitzeschutz im Außenraum, Förderprogramme | Sanierung, Hofgestaltung | Precision je Standort |
| Projektentwicklung & ESG | Klimarisiko-Dokumentation (EU-Taxonomie, Genehmigung) | Due Diligence, Berichte | Precision, API (später) |

## Erlösmodell

| Produkt | Preis (Pilot) | Leistung |
|---|---|---|
| Free | 0 € | Screen-Analysen, Hotspots, Szenarien, PDF mit Wasserzeichen |
| Pro | 39 €/Monat | GIS-/CAD-Downloads, gespeicherte Projekte, PDF im eigenen Design |
| Kommune | ab 2.400 €/Jahr | Stadtweite Hitzekarte, Hotspot-Ranking, Team-Zugänge, Schulung |
| Precision | ab 1.490 € je Fläche | 1-m-SOLWEIG mit LiDAR, Variantenvergleich, Bericht in 5 Arbeitstagen |

**Kosten:** Hosting statisch (GitHub Pages / CDN, nahe 0 €); Rechenlast im Browser des Nutzers; Precision-Rechnungen auf eigener Hardware/Cloud (je Fläche ca. 1–2 Personentage inkl. Datenaufbereitung).

## Markt (grobe Größenordnung)

- Rund 10.800 Gemeinden in Deutschland, alle mit KAnG-Bezug über Länder/Kreise; 324 geförderte Klimaanpassungsmanager:innen (BMUKN, Juni 2026).
- Tausende Landschaftsarchitektur- und Planungsbüros; jährlich zahlreiche Wettbewerbe mit Freiraumbezug.
- Ziel 2029: 40 Kommunen × Ø 4.000 € + 400 Pro-Nutzer × 468 € + 60 Precision-Aufträge × 2.500 € ≈ 0,5 Mio. € Umsatz (Planannahme, nicht validiert).

## Wettbewerb und Positionierung

| Lösung | Stärke | Schwäche aus Kundensicht | SiteHeat |
|---|---|---|---|
| ENVI-met (kommerzielle CFD-Software) | Physikalisch detailliert inkl. Luftströmung | Expertenwerkzeug, lange Rechenzeiten, Lizenzkosten | Screening vorab, Precision als Brücke |
| PALM-4U (Forschungsmodell) | Wissenschaftlich stark | Hochleistungsrechner, Expertise | Für Alltag in Planung zu schwer |
| UMEP/SOLWEIG (QGIS-Plugin, frei) | Gute Strahlungsphysik | GIS-Expertise, Datenaufbereitung | Wir nutzen SOLWEIG im Precision-Kern |
| Städtische Klimaanalysekarten (Gutachterbüros) | Flächendeckend, amtlich | Meist Nachtsituation/Kaltluft, grob, statisch | Tagsüber, menschbezogen, interaktiv |
| syte (Immobilienpotenzial-KI) | Grundstücksdaten, große Kunden | Kein Fokus auf Hitze im Freiraum | Komplementär / möglicher Partner |
| Cityweft (3D-Kontextmodelle) | Schnelle 3D-Daten für Architektur | Kein Klima | Komplementär / API-Partner |

## Vertrieb

1. **Produktgetrieben:** kostenloser Zugang, teilbare Links, PDF mit Logo → Verbreitung über LinkedIn und Planungscommunity.
2. **Kommunen:** Pilotprojekte mit 3 Kommunen in Rhein-Main, Vorträge bei Netzwerken der Klimaanpassung, Referenzberichte.
3. **Büros:** Wettbewerbs-Paket (Precision für Wettbewerbsflächen), Partnerschaften mit Landschaftsarchitekturbüros.
4. **Partnerschaften:** Hochschulen (Validierung), Datenanbieter, Plattformen (API).

## Risiken und Gegenmaßnahmen

| Risiko | Gegenmaßnahme |
|---|---|
| Datenlücken in OpenStreetMap (Höhen, Bäume) | LiDAR-Gebäudehöhen der Länder, Copernicus-Baumbedeckung, Transparenz in der App |
| Fehlende Validierung mit Messungen | Messkampagne 2027 mit Hochschulpartner |
| Lange Beschaffungszyklen in Kommunen | Förderfähige Pakete, kleine Einstiegspreise, Büro-Segment parallel |
| Ein-Personen-Gründung | Technische Mitgründerin/Mitgründer, Beirat aus Klimawissenschaft und Kommune |
