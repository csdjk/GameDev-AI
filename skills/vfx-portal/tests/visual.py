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

def set_value(page, key, value):
    page.locator("#control-" + key).evaluate("""(el, value) => {
        if(el.type === 'checkbox') el.checked = value;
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
        ("mesh-particles", "showMesh", False),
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
        canvas.hover()
        page.locator("#pause").click()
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
    assert not errors, errors
    browser.close()
print("VFX browser checks passed.", flush=True)
