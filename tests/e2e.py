"""Headless end-to-end check of the SiteHeat app with mocked external APIs.
Usage: python tests/e2e.py   (serves docs/ on :8765, writes screenshots + downloads to tests/shots/)"""
import json, subprocess, sys, time, pathlib, base64, zipfile
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[1]; SHOTS = ROOT / "tests/shots"; SHOTS.mkdir(exist_ok=True)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8765", "-d", str(ROOT / "docs")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
OVP = (ROOT / "tests/fixtures/overpass_frankfurt.json").read_text()
OM = (ROOT / "tests/fixtures/openmeteo_mock.json").read_text()
TILE = (ROOT / "tests/fixtures/tile.png").read_bytes() if (ROOT / "tests/fixtures/tile.png").exists() else base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=")
CLEAR = (ROOT / "tests/fixtures/clear.png").read_bytes()
errors = []
def route(r):
    u = r.request.url
    if "localhost" in u: return r.continue_()
    if "interpreter" in u: return r.fulfill(status=200, body=OVP, content_type="application/json")
    if "open-meteo" in u: return r.fulfill(status=200, body=OM, content_type="application/json")
    if "photon" in u: return r.fulfill(status=200, content_type="application/json", body=json.dumps({"features": [{"geometry": {"coordinates": [8.6788, 50.1138]}, "properties": {"name": "Hauptwache", "city": "Frankfurt am Main", "state": "Hessen"}}]}))
    if "only_labels" in u: return r.fulfill(status=200, body=CLEAR, content_type="image/png")
    if "arcgisonline" in u or "cartocdn" in u: return r.fulfill(status=200, body=TILE, content_type="image/png")
    return r.abort()
def dl(pg, sel, name):
    with pg.expect_download(timeout=60000) as d: pg.click(sel)
    d.value.save_as(str(SHOTS / name)); return SHOTS / name
def text(pg, sel): return pg.inner_text(sel).replace("\n", " | ")
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"])
        pg = b.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1, accept_downloads=True)
        pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/*", route)
        pg.goto("http://localhost:8765/app.html"); pg.wait_for_timeout(2000)
        pg.screenshot(path=str(SHOTS / "0_start.png"))
        # precision example
        t0 = time.time(); pg.click("#examples button[data-i='0']"); pg.wait_for_selector("#result:not([hidden])", timeout=90000); pg.wait_for_timeout(1500)
        print(f"precision run {time.time()-t0:.1f}s"); print("summary:", text(pg, "#summary")[:600])
        pg.screenshot(path=str(SHOTS / "1_precision.png"))
        pg.click("#tabs button[data-t='hot']"); pg.wait_for_timeout(600); pg.screenshot(path=str(SHOTS / "2_hotspots.png"))
        print("hotspots:", text(pg, "#hot-list")[:300])
        pg.click("#tabs button[data-t='summer']"); pg.wait_for_timeout(600); pg.click("#seg-layer button[data-l='summer']"); pg.wait_for_timeout(800)
        pg.screenshot(path=str(SHOTS / "3_summer.png")); print("summer:", text(pg, "#summer-kpis"), "||", text(pg, "#climate-kpis"))
        pg.click("#tabs button[data-t='scen']"); pg.click(".presets .chip[data-pre='30,10,15']"); pg.wait_for_timeout(2500)
        pg.click("#seg-layer button[data-l='utci']"); pg.wait_for_timeout(800)
        pg.screenshot(path=str(SHOTS / "4_scenario.png")); print("delta:", text(pg, "#delta")[:400])
        pg.click("#tabs button[data-t='export']"); pg.wait_for_timeout(300)
        for x, n in [("pdf", "p_report.pdf"), ("gpkg", "p_gis.zip"), ("dxf", "p_site.dxf"), ("tif", "p_stack.tif"), ("json", "p_site.geojson")]:
            dl(pg, f"#dl button[data-x='{x}']", n)
        pg.screenshot(path=str(SHOTS / "5_export.png"))
        # screen engine
        pg.goto("about:blank"); pg.goto("http://localhost:8765/app.html#s=8.6770,50.1128;8.6805,50.1128;8.6805,50.1150;8.6770,50.1150&n=Hauptwache&e=screen")
        t0 = time.time(); pg.wait_for_selector("#result:not([hidden])", timeout=180000); pg.wait_for_timeout(1500)
        print(f"screen run {time.time()-t0:.1f}s"); print("engine:", text(pg, "#engine")); print("kpis:", text(pg, "#kpis")[:300])
        pg.screenshot(path=str(SHOTS / "6_screen.png"))
        pg.click("#tabs button[data-t='scen']"); pg.fill("#r-tree", "25"); pg.dispatch_event("#r-tree", "input"); pg.wait_for_timeout(3500)
        print("screen delta:", text(pg, "#delta")[:300])
        pg.click("#tabs button[data-t='export']")
        for x, n in [("pdf", "s_report.pdf"), ("gpkg", "s_gis.zip"), ("dxf", "s_site.dxf")]: dl(pg, f"#dl button[data-x='{x}']", n)
        pg.fill("#q", "Hauptwache Frankfurt"); pg.wait_for_selector("#q-results li[data-i]", timeout=5000); print("geocoder ok")
        pg.set_viewport_size({"width": 400, "height": 860}); pg.wait_for_timeout(800); pg.screenshot(path=str(SHOTS / "7_mobile.png"))
        b.close()
finally:
    srv.terminate()
print("ERRORS:", [e for e in errors if "ERR_FAILED" not in e][:10])
