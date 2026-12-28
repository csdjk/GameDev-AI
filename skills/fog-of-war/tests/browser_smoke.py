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
    desktop = browser.new_context(viewport={"width":1440,"height":1000}, device_scale_factor=1)
    page = desktop.new_page()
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
    page.wait_for_function("document.documentElement.dataset.previewReady === 'true'")
    initial = state()
    assert initial["fogScout"] == "91,76"
    assert initial["fogMode"] == "manual"
    page.evaluate("Object.defineProperty(navigator, 'clipboard', {value: {writeText: async url => window.sharedMap = url}})")
    def camera_pose():
        return page.evaluate("""() => {
          document.querySelector('#share').click();
          const query = new URL(location.href).searchParams;
          return [query.get('orbit'), query.get('focus')];
        }""")
    home = camera_pose()
    assert all(home)
    def drag(button):
        rect = canvas.bounding_box()
        x, y = rect["x"] + rect["width"]*.48, rect["y"] + rect["height"]*.55
        page.mouse.move(x, y)
        page.mouse.down(button=button)
        page.mouse.move(x+65, y+22, steps=5)
        page.mouse.up(button=button)
    for button in ("middle", "right"):
        drag(button)
        assert camera_pose() == home, button
    assert "WASD" not in page.locator("#stage-hint").text_content()
    def toggle_panel():
        page.locator("button.preview-panel-toggle[aria-label='Effect parameters']").click()
    toggle_panel()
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
    page.locator("#control-view").select_option("mask")
    page.locator("#control-view").select_option("terrain")
    toggle_panel()
    page.locator("[data-fog-reset]").click()
    reset = state()
    assert reset["fogExplored"] == reset["fogVisible"], reset
    assert reset["fogScout"] == "91,76"
    box = canvas.bounding_box()
    before_click = state()["fogScout"]
    # Press west of the scout, then drag to the far side of the river.
    page.mouse.move(box["x"] + box["width"] * .37, box["y"] + box["height"] * .62)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] * .73, box["y"] + box["height"] * .36, steps=8)
    page.mouse.up()
    page.wait_for_timeout(150)
    assert state()["fogScout"] == before_click, "paused playback must not move the scout"
    page.locator("#preview-stage").hover()
    page.locator("#pause").click(force=True)
    page.wait_for_function("(start)=>document.querySelector('canvas[data-fog-scout]').dataset.fogScout!==start", arg=before_click, timeout=12000)
    moving = state()
    assert moving["fogMode"] == "manual"
    # The last order takes priority over the initial press.
    assert int(moving["fogScout"].split(",")[0]) > 91
    page.locator("#pause").evaluate("b=>b.click()")
    stopped = state()["fogScout"]
    page.wait_for_timeout(250)
    assert state()["fogScout"] == stopped
    # A timestamp alone cannot recover manual travel or visibility memory.
    page.evaluate("window.sharedMap = null")
    page.locator("#share").evaluate("el => el.click()")
    page.wait_for_function("!!window.sharedMap")
    shared = page.evaluate("window.sharedMap")
    assert "preview.interaction=" in shared and len(shared) < 2048
    replay = page.context.new_page()
    replay.on("pageerror", lambda error: errors.append(str(error)))
    replay.goto(shared, wait_until="domcontentloaded")
    replay.wait_for_function("document.documentElement.dataset.previewReady === 'true'")
    replay_canvas = replay.locator("canvas[data-fog-scout]")
    restored = replay_canvas.evaluate("el => ({...el.dataset})")
    for key in ("fogScout", "fogExplored", "fogVisible", "fogEnemies", "fogMode"):
        assert restored[key] == state()[key], (key, state(), restored)
    # Log every cell change across the water, even on slower software renderers.
    replay_canvas.evaluate("""c=>{
      window.crossings = [];
      window.trackCrossings = new MutationObserver(()=>{
        window.crossings.push(c.dataset.fogScout.split(',').map(Number));
      });
      window.trackCrossings.observe(c,{attributes:true,attributeFilter:['data-fog-scout']});
    }""")
    replay.locator("#pause").evaluate("el => el.click()")
    replay.wait_for_function("""()=>{
      const [x,y] = document.querySelector('canvas[data-fog-scout]').dataset.fogScout.split(',').map(Number);
      return x >= 117;
    }""", timeout=28000)
    crossing = replay.evaluate("""()=>{
      window.trackCrossings.disconnect();
      return window.crossings.filter(([x])=>x>=105 && x<=109);
    }""")
    assert crossing and all(72 <= y < 80 for _,y in crossing), crossing
    results["bridge"] = crossing
    assert "preview.interaction" not in replay.url
    results["resumed"] = replay_canvas.evaluate("el => ({...el.dataset})")
    replay.close()
    page.bring_to_front()
    page.locator("#mode-orbit").click(force=True)
    assert page.locator("[data-fog-reset]").is_disabled()
    drag("left")
    assert camera_pose() != home
    assert state()["fogScout"] == stopped
    page.locator("#mode-interact").click(force=True)
    assert camera_pose() == home
    assert not page.locator("[data-fog-reset]").is_disabled()
    page.locator("[data-fog-reset]").click()
    assert state()["fogScout"] == "91,76"
    toggle_panel()
    page.locator("#control-patrol").check()
    toggle_panel()
    page.locator("#preview-stage").hover()
    page.locator("#pause").click(force=True)
    page.wait_for_function("document.querySelector('canvas[data-fog-scout]').dataset.fogScout!=='91,76'", timeout=10000)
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
    mobile_page.wait_for_function("document.querySelector('canvas[data-fog-scout]').dataset.fogScout!=='91,76'",timeout=12000)
    assert mobile_canvas.get_attribute("data-fog-mode") == "manual"
    mobile_page.screenshot(path=str(args.output / "fog-mobile.png"), full_page=True)
    results["mobile"] = mobile_canvas.evaluate("(el)=>({...el.dataset})")
    # Embedded gallery previews move the live panel out of its flex parent.
    # The map must fill the new dialog and preserve the paused exploration.
    page.bring_to_front()
    page.goto(args.base.rstrip("/") + "/?lang=en&q=Fog%20of%20War#catalog", wait_until="domcontentloaded")
    page.locator('a.effect-open[href*="/fog-of-war/"]').click()
    frame = page.frame_locator("iframe.gallery-preview-frame")
    board = frame.locator("canvas[data-fog-scout]")
    board.wait_for(timeout=60000)
    frame.locator("#pause").evaluate("b=>{if(b.getAttribute('aria-pressed')!=='true') b.click()}")
    clear = frame.locator("[data-fog-reset]")
    clear.hover()
    page.wait_for_timeout(200)
    assert not frame.locator(".preview-floating-inspector").is_visible()
    clear.click()
    assert board.get_attribute("data-fog-scout") == "91,76"
    original = board.element_handle()
    bounds = board.bounding_box()
    expand = frame.locator("#expand-stage")
    expand.evaluate("b=>b.click()")
    frame.locator("#expanded-preview[open] canvas[data-fog-scout]").wait_for(state="visible")
    assert board.bounding_box()["height"] >= bounds["height"]
    scene = frame.locator(".preview-scene-toggle").bounding_box()
    assert scene["x"] + scene["width"] < page.locator(".gallery-preview-close").bounding_box()["x"]
    expand.evaluate("b=>b.click()")
    assert original.evaluate("c=>c===document.querySelector('canvas[data-fog-scout]')")
    assert board.get_attribute("data-fog-scout") == "91,76"
    assert not errors, errors
    results["errors"] = errors
    (args.output / "fog-agent-report.json").write_text(json.dumps(results, indent=2),encoding="utf-8")
    print(json.dumps(results))
    mobile.close()
    desktop.close()
    browser.close()
