/* Landing page: EN/DE switch and contact form. */
(() => {
  const DE = {
    nav_how: "So funktioniert's", nav_val: "Validierung", nav_price: "Preise", nav_contact: "Kontakt", cta_open: "App öffnen",
    eyebrow: "Stadthitze, sichtbar gemacht",
    h1: "Wie heiß fühlt sich Ihr Ort <em>wirklich</em> an?",
    lead: "SiteHeat zeigt für jeden Platz, jede Straße und jeden Schulhof in Deutschland, wie heiß es sich für Menschen anfühlt, Stunde für Stunde. Es findet die Hotspots, testet Bäume und Verschattung und liefert einen Bericht für Gemeinderat, Auftraggeber oder Förderantrag. In etwa einer Minute.",
    cta_try: "Ort analysieren, kostenlos", cta_demo: "Live-Beispiel ansehen", hero_fine: "Ohne Anmeldung. Für jede Fläche in Deutschland bis 35 ha.",
    f1: "gefühlt um 16 Uhr", f2: "Hitzenote", f3: "wo neue Bäume stehen",
    built: "Auf offenen Daten und anerkannten Methoden aufgebaut",
    why_h: "Warum jetzt",
    why1: "Seit dem 1. Juli 2024 verlangt das Bundes-Klimaanpassungsgesetz (KAnG) Klimaanpassungskonzepte für Kommunen. In einer Umfrage des Umweltbundesamts gaben nur 12 % der Kommunen an, bereits eines zu haben.",
    why2: "Geschätzter volkswirtschaftlicher Schaden des Hitzesommers 2026 laut einer Greenpeace-Analyse, zitiert in einer Bundestagsdrucksache. Hitze ist heute ein Haushalts- und Gesundheitsthema.",
    why3: "Die EU-Wiederherstellungsverordnung verlangt bis 2030 keinen Nettoverlust an städtischem Grün und Baumkronen gegenüber 2024. Städte müssen wissen, wo jeder Baum am meisten bewirkt.",
    how_h: "Von der Adresse zur Antwort in drei Schritten",
    s1h: "Suchen oder zeichnen", s1: "Adresse eingeben oder ein Rechteck bzw. Polygon auf dem Luftbild zeichnen.",
    s2h: "Hitze sehen", s2: "Gefühlte Temperatur (UTCI) alle 1–2 m für jede Stunde des heißesten Tages, eine Hitzenote von A bis E, Hotspots und der ganze Sommer.",
    s3h: "Testen & teilen", s3: "Bäume, Sonnensegel oder Entsiegelung hinzufügen und die Wirkung sofort sehen. Download als PDF, GeoPackage, Shapefile, GeoTIFF oder DXF.",
    ft1h: "Stunde für Stunde", ft1: "Den heißesten Tag abspielen und sehen, wie der Schatten wandert.",
    ft2h: "Hotspots mit Begründung", ft2: "Wo es am heißesten wird, warum, und wie viele Bäume helfen.",
    ft3h: "Der ganze Sommer", ft3: "Stunden mit Hitzestress für jeden Punkt von Juni bis August.",
    ft4h: "Maßnahmen", ft4: "Bäume, Sonnensegel und Entsiegelung, dort platziert, wo sie am meisten bringen.",
    ft5h: "GIS- & CAD-fertig", ft5: "GeoPackage, Shapefile, GeoTIFF und DXF mit Layern in EPSG:25832.",
    ft6h: "Klare Sprache", ft6: "Eine Zusammenfassung, die jede und jeder im Gemeinderat in 30 Sekunden versteht.",
    eng_h: "Zwei Rechenkerne, ein Ablauf",
    t_cov: "Abdeckung", t_cov1: "Jede Fläche in Deutschland, auf Abruf", t_cov2: "Beauftragte Gebiete (Pilot: Frankfurter Altstadt)",
    t_res: "Auflösung", t_data: "Daten", t_data1: "OpenStreetMap-Gebäude, -Bäume und -Grünflächen; stündliches Wetter", t_data2: "LiDAR-Gelände & Dächer, ALKIS, Baumkataster, DWD-Wetter",
    t_phys: "Physik", t_phys1: "Himmelssicht, stündliche Schatten, Strahlungsbilanz, UTCI, an SOLWEIG kalibriert", t_phys2: "Vollständiges SOLWEIG (UMEP), anisotroper Himmel",
    t_time: "Bis zum Ergebnis", t_time1: "Etwa 10 Sekunden", t_time2: "5 Arbeitstage",
    t_use: "Ideal für", t_use1: "Screening, Priorisierung, frühe Entwurfsphase", t_use2: "Planungsentscheidungen, Förderanträge, Entwurfsvarianten",
    val_h: "Validiert an einer 1-m-SOLWEIG-Simulation",
    val_p: "Wir haben den Screen-Rechenkern auf drei Frankfurter Plätzen mit denselben Gebäuden und Bäumen wie die 1-m-SOLWEIG-Simulation laufen lassen und die mittlere Strahlungstemperatur um 16 Uhr am heißesten Tag 2026 Zelle für Zelle verglichen.",
    val_fine: "SOLWEIG selbst ist in Frankfurt noch nicht mit Messungen validiert; eine Messkampagne ist Teil unserer Roadmap.",
    v1: "Korrelation (Pearson r)", v2: "Übereinstimmung Sonne/Schatten", v3: "mittlere absolute Abweichung", v4: "vom Zeichnen bis zum Ergebnis",
    who_h: "Für wen",
    w1h: "Kommunen", w1: "Klimaanpassungsmanagerinnen und -manager priorisieren Plätze, Schulhöfe und Haltestellen für Hitzeaktionspläne und KAnG-Konzepte.",
    w2h: "Planungs- & Landschaftsarchitekturbüros", w2: "Entwurfsvarianten früh prüfen und GIS- oder CAD-Layer direkt weiterverwenden.",
    w3h: "Wohnungswirtschaft & soziale Träger", w3: "Die heißesten Innenhöfe, Spielplätze und Eingänge von Kitas und Pflegeheimen finden.",
    w4h: "Projektentwicklung & ESG", w4: "Hitzerisiko im Freiraum und Anpassungsmaßnahmen für Genehmigung, EU-Taxonomie und Berichte dokumentieren.",
    pr_h: "Einfache Preise", pr_sub: "Geplante Preise ab 2027. In der Beta-Phase sind alle Funktionen kostenlos. Kommunen können Screen- und Precision-Leistungen über Förderprogramme zur Klimaanpassung finanzieren.",
    p1a: "Screen-Analysen für jede Fläche", p1b: "Hotspots, Sommer und Szenarien", p1c: "PDF-Bericht mit Wasserzeichen", p_start: "Jetzt starten",
    pm: "/Monat", p2a: "Alles aus Free", p2b: "GIS- & CAD-Downloads ohne Wasserzeichen", p2c: "Gespeicherte Projekte, PDF im eigenen Design", p2d: "Für Planungsbüros und Beratungen", p_wait: "Auf die Warteliste",
    p3h: "Kommune", from: "ab", py: "/Jahr", p3a: "Hitzekarte und Hotspot-Ranking für die ganze Stadt", p3b: "Team-Zugänge und Schulung", p3c: "Berichte für KAnG-Konzepte und Hitzeaktionspläne", p_talk: "Gespräch vereinbaren",
    ps: "/Fläche", p4a: "1-m-LiDAR und vollständiges SOLWEIG", p4b: "Vergleich Ihrer Entwurfsvarianten", p4c: "Bericht und Daten in 5 Arbeitstagen", p_req: "Anfragen",
    rm_h: "Was als Nächstes kommt",
    rm1: "LiDAR-Gebäudehöhen für alle Länder mit offenen Daten; Copernicus-Baumbedeckung gegen Lücken in OpenStreetMap.",
    rm2: "Messkampagne mit Partnern zur Validierung beider Rechenkerne; deutsche Oberfläche.",
    rm3: "Hitzekarten für ganze Städte; QGIS- und Rhino-Plugins; API.",
    rm4: "Zukunftsklima (2050), Nachthitze und Kühlung der Luft durch Grün.",
    tm_h: "Wer SiteHeat baut", tm_role: "Gründer · Stadt- und Regionalplaner · Geodaten-Engineer",
    tm_bio: "Acht Jahre Planungs- und GIS-Arbeit in Europa und im Nahen Osten, von Regionalplänen bis zu Klimaanpassungskonzepten. Hat die 1-m-Hitzestress-Simulation der Frankfurter Plätze gebaut, aus der SiteHeat entstanden ist. Sitz in Frankfurt am Main.",
    ct_h: "Werden Sie Pilotpartner", ct_p: "Wir suchen drei Kommunen und drei Planungsbüros, die SiteHeat 2027 mitgestalten. Erzählen Sie uns von Ihrer Fläche.",
    f_send: "Senden", privacy: "Datenschutz",
    src: "Quellen: KAnG (gesetze-im-internet.de), Umfrage des Umweltbundesamts unter 1.062 Kommunen, Bundestagsdrucksache 21/8259, Verordnung (EU) 2024/1991 (Art. 8).",
  };
  const DEp = { f_name: "Name", f_org: "Organisation", f_email: "E-Mail", f_msg: "Welche Fläche oder Frage?" };
  const EN = {}, ENp = {};
  document.querySelectorAll("[data-k]").forEach(el => { EN[el.dataset.k] = el.innerHTML; });
  document.querySelectorAll("[data-kp]").forEach(el => { ENp[el.dataset.kp] = el.placeholder; });
  function setLang(l) {
    const d = l === "de" ? DE : EN, p = l === "de" ? DEp : ENp;
    document.querySelectorAll("[data-k]").forEach(el => { if (d[el.dataset.k] != null) el.innerHTML = d[el.dataset.k]; });
    document.querySelectorAll("[data-kp]").forEach(el => { if (p[el.dataset.kp]) el.placeholder = p[el.dataset.kp]; });
    document.documentElement.lang = l; document.getElementById("lang").textContent = l === "de" ? "EN" : "DE";
    try { localStorage.setItem("sh-lang", l); } catch (e) { /* private mode */ }
  }
  let lang = "en";
  try { lang = localStorage.getItem("sh-lang") || ((navigator.language || "").startsWith("de") ? "de" : "en"); } catch (e) { /* ignore */ }
  if (lang === "de") setLang("de");
  document.getElementById("lang").onclick = () => { lang = lang === "de" ? "en" : "de"; setLang(lang); };

  const CFG = window.SiteHeatConfig || {};
  document.getElementById("contact-form").addEventListener("submit", ev => {
    ev.preventDefault();
    const f = new FormData(ev.target), note = document.getElementById("form-note");
    if (!CFG.contactEmail) { note.textContent = lang === "de" ? "Kontaktadresse noch nicht eingerichtet (assets/config.js)." : "Contact address not configured yet (assets/config.js)."; return; }
    const body = `Name: ${f.get("name")}\nOrganisation: ${f.get("org")}\nEmail: ${f.get("email")}\n\n${f.get("msg")}`;
    location.href = `mailto:${CFG.contactEmail}?subject=${encodeURIComponent("SiteHeat pilot: " + (f.get("org") || f.get("name")))}&body=${encodeURIComponent(body)}`;
    note.textContent = lang === "de" ? "Ihr E-Mail-Programm öffnet sich." : "Your email app is opening.";
  });
})();
