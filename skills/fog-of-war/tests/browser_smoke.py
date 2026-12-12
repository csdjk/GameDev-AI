"""Browser regression for the fog-of-war catalog integration.
Requires Python Playwright and a running GameDev-AI Vite/preview server.
"""
from pathlib import Path
import argparse
import json
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--base", default="http://127.0.0.1:5173/GameDev-AI/")
parser.add_argument("--output", type=Path, default=Path("Temp/selected-integrations"))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
url = args.base.rstrip("/") + "/fog-of-war/?lang=en&patrol=0&paused=1"
results = {}

with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width":1440,"height":1000}, device_scale_factor=1)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" and ("WebGL" in msg.text or "Shader" in msg.text) else None)
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_selector("canvas[data-fog-scout]", timeout=60000)
    canvas = page.locator("canvas[data-fog-scout]")
    def state():
        return canvas.evaluate("(el)=>({...el.dataset})")
    def range_value(key, value):
        page.locator("#control-" + key).evaluate("(el, value)=>{el.value=String(value);el.dispatchEvent(new Event('input',{bubbles:true}));}", value)
    initial = state()
    assert initial["fogScout"] == "18,70"
    assert initial["fogMode"] == "manual"
    range_value("radius", 3.6)
    occluded = state()
    page.locator("#control-occlusion").uncheck()
    unobstructed = state()
    assert int(unobstructed["fogVisible"]) > int(occluded["fogVisible"]), (occluded, unobstructed)
    assert int(unobstructed["fogEnemies"]) >= int(occluded["fogEnemies"])
    range_value("radius", .8)
    small = state()
    assert int(small["fogEnemies"]) == 0
    assert int(small["fogExplored"]) > int(small["fogVisible"])
    page.locator("#control-memory").uncheck()
    assert state()["fogEnemies"] == small["fogEnemies"]
    page.locator("#control-memory").check()
    page.locator("#control-occlusion").check()
    range_value("radius", 2.1)
    page.locator("[data-fog-reset]").click()
    reset = state()
    assert reset["fogExplored"] == reset["fogVisible"], reset
    assert reset["fogScout"] == "18,70"
    page.locator("#control-view").select_option("mask")
    page.locator("#control-view").select_option("terrain")
    box = canvas.bounding_box()
    before_click = state()["fogScout"]
    # This free foreground point is on the visible map, away from a wall.
    page.mouse.click(box["x"] + box["width"] * .58, box["y"] + box["height"] * .61)
    page.wait_for_timeout(150)
    assert state()["fogScout"] == before_click, "paused playback must not move the scout"
    page.locator("#preview-stage").hover()
    page.locator("#pause").click(force=True)
    page.wait_for_function("(start)=>document.querySelector('canvas[data-fog-scout]').dataset.fogScout!==start", arg=before_click, timeout=12000)
    moving = state()
    assert moving["fogMode"] == "manual"
    page.locator("#preview-stage").hover()
    page.locator("#pause").click(force=True)
    stopped = state()["fogScout"]
    page.wait_for_timeout(250)
    assert state()["fogScout"] == stopped
    page.locator("#mode-orbit").click(force=True)
    assert page.locator("[data-fog-reset]").is_disabled()
    page.mouse.click(box["x"]+box["width"]*.4,box["y"]+box["height"]*.6)
    assert state()["fogScout"] == stopped
    page.locator("#mode-interact").click(force=True)
    assert not page.locator("[data-fog-reset]").is_disabled()
    page.locator("[data-fog-reset]").click()
    assert state()["fogScout"] == "18,70"
    page.locator("#control-patrol").check()
    page.locator("#preview-stage").hover()
    page.locator("#pause").click(force=True)
    page.wait_for_function("document.querySelector('canvas[data-fog-scout]').dataset.fogScout!=='18,70'", timeout=10000)
    assert state()["fogMode"] == "patrol"
    page.wait_for_timeout(1600)
    page.screenshot(path=str(args.output / "fog-agent.png"), full_page=True)
    results["desktop"] = {"initial": initial, "occluded": occluded, "unobstructed": unobstructed, "smallRadius": small, "moved": moving, "final": state()}
    mobile = browser.new_context(viewport={"width":390,"height":844}, has_touch=True, is_mobile=True, device_scale_factor=1)
    mobile_page = mobile.new_page()
    mobile_page.on("pageerror", lambda error: errors.append(str(error)))
    mobile_page.goto(args.base.rstrip("/") + "/fog-of-war/?lang=zh&patrol=0", wait_until="domcontentloaded")
    mobile_page.wait_for_selector("canvas[data-fog-scout]", timeout=60000)
    mobile_canvas = mobile_page.locator("canvas[data-fog-scout]")
    mobile_box = mobile_canvas.bounding_box()
    mobile_page.touchscreen.tap(mobile_box["x"]+mobile_box["width"]*.58,mobile_box["y"]+mobile_box["height"]*.61)
    mobile_page.wait_for_function("document.querySelector('canvas[data-fog-scout]').dataset.fogScout!=='18,70'",timeout=12000)
    assert mobile_canvas.get_attribute("data-fog-mode") == "manual"
    mobile_page.screenshot(path=str(args.output / "fog-mobile.png"), full_page=True)
    results["mobile"] = mobile_canvas.evaluate("(el)=>({...el.dataset})")
    assert not errors, errors
    results["errors"] = errors
    (args.output / "fog-agent-report.json").write_text(json.dumps(results, indent=2),encoding="utf-8")
    print(json.dumps(results))
    mobile.close()
    browser.close()
