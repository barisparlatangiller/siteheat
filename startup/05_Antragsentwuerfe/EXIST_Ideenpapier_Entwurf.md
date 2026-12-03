# EXIST-Gründungsstipendium – Ideenpapier (Entwurf)

*Gliederung nach üblicher Struktur; die genaue Vorlage und Seitenbegrenzung kommen vom Gründungsnetzwerk der Hochschule. Platzhalter in [eckigen Klammern] ergänzen.*

## 1. Gründungsvorhaben in Kürze

SiteHeat ist eine browserbasierte Software, die für jede Fläche in Deutschland in rund zehn Sekunden die stündliche gefühlte Temperatur (UTCI) für Menschen im Freien berechnet, Hotspots priorisiert und die Wirkung von Bäumen, Verschattung und Entsiegelung quantifiziert. Eine Precision-Stufe liefert 1-m-Simulationen mit SOLWEIG und LiDAR-Daten für Planungsentscheidungen.

## 2. Problem und Kundennutzen

- Kommunen müssen nach dem Bundes-Klimaanpassungsgesetz (seit 1.7.2024) Klimaanpassungskonzepte erstellen; laut einer Umfrage des Umweltbundesamts unter 1.062 Kommunen hatten erst 12 % ein Konzept.
- Hitzebelastung im Freiraum hängt stark von Sonne, Schatten und Oberflächen ab und variiert auf wenigen Metern. Vorhandene Werkzeuge (ENVI-met, PALM-4U, SOLWEIG in QGIS) erfordern Expertenwissen und Wochen Bearbeitungszeit.
- SiteHeat liefert Klimaanpassungsmanager:innen, Planungsbüros und sozialen Trägern eine schnelle, verständliche und exportierbare Entscheidungsgrundlage.

## 3. Innovationsgehalt

- Neuer Rechenkern („Screen“), der Himmelssicht, stündliche Verschattung, eine Sechs-Richtungs-Strahlungsbilanz und den offiziellen UTCI-Polynom vollständig im Browser (Web Worker) berechnet – ohne Server, ohne Installation.
- Kalibrierung und Validierung gegen eine eigene 1-m-SOLWEIG-Simulation der Frankfurter Altstadt: Korrelation r = 0,86–0,88, 92–93 % Übereinstimmung bei Sonne/Schatten, mittlere absolute Abweichung 3,5–4,1 K.
- Automatische Ableitung von Hotspots mit Begründung und Maßnahmenempfehlung; Sommerexposition über alle Tage einer Saison.
- Direkte Übergabe in Planungswerkzeuge (GeoPackage, Shapefile, GeoTIFF, DXF).

## 4. Stand der Entwicklung

Funktionsfähiger Prototyp (GitHub Pages) für ganz Deutschland; Pilotgebiet Frankfurt Altstadt mit 1-m-SOLWEIG; automatisierte Tests und Validierungsskript. [Link zur App, Zahl der Gespräche/Pilot-LOIs ergänzen]

## 5. Arbeitsplan für die Förderphase (12 Monate)

| Monate | Arbeitspaket | Ergebnis |
|---|---|---|
| 1–3 | LiDAR-Gebäudehöhen der Länder, Copernicus-Baumbedeckung; deutsche Oberfläche | Höhere Genauigkeit außerhalb des Pilotgebiets |
| 2–6 | Messkampagne mit [Lehrstuhl] (Globe-Thermometer, mobile Messungen) in 3 Kommunen | Validierungsbericht |
| 4–8 | Stadtweite Hitzekarten, Konten, Projekte, Bezahlfunktion | Produkt für Kommunen und Büros |
| 6–12 | Pilotprojekte mit 3 Kommunen und 3 Büros, Preis- und Vertriebstest | Erste Umsätze, Referenzen |
| 10–12 | Finanzierung der Wachstumsphase (push!, Distr@l, ESA BIC, Business Angels) | Anschlussfinanzierung |

## 6. Markt und Geschäftsmodell

Siehe `03_Geschaeftsmodell_DE.md`: Freemium (Screen) → Pro-Abo für Büros → Kommunallizenzen → Precision-Aufträge. Kommunale Käufe sind über Klimaanpassungsprogramme förderfähig.

## 7. Team

- **Barış Parlatangiller** – Stadt- und Regionalplaner, Geodaten-Engineer, 8+ Jahre Projekterfahrung (Regionalplanung, Klimaanpassung, GIS-Automatisierung), Entwickler des Prototyps.
- **[Technische:r Mitgründer:in]** – [Studienabschluss Geoinformatik/Informatik, Jahr], Schwerpunkt Web-Engineering/Daten.
- **Mentor:in an der Hochschule:** [Prof. … , Fachgebiet Stadtklima/Geoinformation]

## 8. Finanzbedarf

Stipendien gemäß EXIST-Sätzen, Sachausgaben u. a. für Messgeräte, Daten, Rechenleistung, Rechts- und Gründungsberatung. Details: `06_Finanzplan_DE.md`.
