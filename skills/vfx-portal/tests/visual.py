"""Focused VFX shader compilation, animation, pause and parameter checks."""
import io
import json
import os
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

site = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4899/GameDev-AI/").rstrip("/") + "/"
output = Path(os.environ.get("TEMP", ".")) / "gamedev-vfx-integration"
output.mkdir(exist_ok=True)

def shot(canvas):
    image = Image.open(io.BytesIO(canvas.screenshot())).convert("RGB")
    image.thumbnail((400, 300))
    return image

def delta(a, b):
    return sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3

def center(image):
    x, y = image.width // 2, image.height // 2
    r = image.height // 10
    return image.crop((x-r, y-r, x+r, y+r))

def set_value(page, key, value):
    page.locator("#control-" + key).evaluate("""(el, value) => {
        if(el.type === 'checkbox') el.checked = !el.checked;
        else el.value = String(value);
        el.dispatchEvent(new Event('input', {bubbles: true}));
    }""", value)

with sync_playwright() as pw:
    browser = pw.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"])
    page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
    # Keep the test document stable while other workers edit unrelated sources.
    # New page navigations still load fresh modules; only dev-server HMR is held.
    page.route_web_socket(site.replace("http://", "ws://").replace("https://", "wss://") + "**", lambda socket: None)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" and ("Shader" in msg.text or "WebGL" in msg.text) else None)
    for slug, key, value in [
        ("vfx-portal", "dissolve", 1),
        ("mesh-particles", "showMesh", None),
        ("sdf-particle-collision", "shape", "sphere"),
    ]:
        page.goto(site + slug + "/?lang=zh", wait_until="domcontentloaded")
        canvas = page.locator('#preview-stage[data-ready="true"] canvas').first
        canvas.wait_for(timeout=90000)
        page.wait_for_timeout(1300)
        first = shot(canvas)
        page.wait_for_timeout(600)
        second = shot(canvas)
        movement = delta(first, second)
        assert movement > .025, (slug, "No visible animation", movement)
        canvas.screenshot(path=str(output / (slug + ".png")))
        # Move onto the floating controls as a user would. They hide after
        # 1.8 s of inactivity, even if the cursor is resting on the canvas.
        pause = page.locator("#pause")
        box = pause.bounding_box()
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        pause.click()
        page.wait_for_timeout(600)
        frozen = shot(canvas)
        page.wait_for_timeout(300)
        still = delta(frozen, shot(canvas))
        assert still < .2, (slug, "Pause failed", still)
        set_value(page, key, value)
        page.wait_for_timeout(450)
        change = delta(frozen, shot(canvas))
        assert change > .025, (slug, "Parameter had no visual effect", key, change)
        print(json.dumps({"slug": slug, "motion": movement, "paused": still, "parameterDelta": change, "screenshot": str(output / (slug + ".png"))}), flush=True)
    # Isolate the tunnel from rim motion and compare identical times and cameras.
    page.goto(site + "vfx-portal/?capture=1&orbit=2.85,0.65,4.95&focus=0,0,0")
    canvas = page.locator('#preview-stage[data-ready="true"] canvas').first
    canvas.wait_for(timeout=90000)
    def portal_frame(seconds, **values):
        page.evaluate("([t,v]) => window.__atlasCapture(t,v)", [seconds, values])
        return shot(canvas)

    first = portal_frame(0)
    flowing = portal_frame(.75)
    frozen = portal_frame(1.5, speed=0)
    flat = portal_frame(1.5, depth=0)
    clear = portal_frame(1.5, refraction=0)
    assert delta(center(first), center(flowing)) > 4, "Stationary portal center"
    assert delta(flowing, frozen) < .2, "Zero speed did not freeze motion"
    assert delta(center(frozen), center(flat)) > 4, "Missing parallax at an oblique angle"
    assert delta(flat, clear) > .1, "Missing air distortion"
    assert delta(center(flat), center(clear)) < .2, "Refraction leaked into the tunnel"
    # Compare identical elapsed times with only the radial motion switched off.
    portal_frame(0, speed=.8, depth=1.2, refraction=1, inflow=0)
    orbiting = portal_frame(.75)
    assert delta(center(first), center(orbiting)) > 4, "Orbit stopped with inward speed"
    assert delta(center(flowing), center(orbiting)) > 4, "Inward speed had no effect"
    # A rate edit must not rescale elapsed travel or restart the vortex.
    changed_rate = portal_frame(.75, inflow=2)
    assert delta(orbiting, changed_rate) < .2, "Inward speed edit displaced the flow"
    gone = portal_frame(1, dissolve=1)
    assert delta(gone, portal_frame(2, sparks=0, refraction=0)) < .2, "Residual light after dissolve"
    assert not errors, errors
    browser.close()
print("VFX browser checks passed.", flush=True)
