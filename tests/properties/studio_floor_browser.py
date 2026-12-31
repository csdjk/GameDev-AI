"""Check that floor settings agree across renderers, including a saved camera and color-only grabs."""
import json
import os
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


BASE = os.environ["PROPERTY_BASE_URL"].rstrip("/") + "/"
WATER = "effects/?collection=unity&case=c0a98ebe50e106b4b80c9f737e91af2d"
DEFAULTS = json.loads((Path(__file__).resolve().parents[2]/"website/content/preview-defaults.json").read_text("utf8"))["defaults"]
SAMPLES = (
    WATER,
    "effects/?collection=unity&case=78a6f75efd6ad1946875c0a0e01c5de8",  # film
    "effects/?collection=unity&case=39f7d96091b10e646a4cbcefae891adc",  # flipbook
    "vfx-portal/",
    "effects/?collection=unity&case=88d22ea66ff6f6744a03ea0ea3c07c19",  # point cloud
    "effects/?collection=unity&case=ab82e2835bc186f479da67793983cc03",  # dissolve
    "ink-slash/",
    "effects/?collection=urp&case=63196961dad9e694f855ee7003ae6361",  # HBAO
    "effects/?collection=unity&case=e1031e72d327348328d07bb0afb82fcc",  # glass without grab
    "effects/?collection=unity&case=a022afed91848f347bc4bf4d780893cb",  # color-only grab
)


def open_preview(page, route, grid="20", brightness="1", *, initial_grid="20"):
    page.goto(BASE + route + ("&" if "?" in route else "?") + "lang=zh", wait_until="domcontentloaded")
    page.locator("html[data-preview-ready=true]").wait_for(state="attached", timeout=75000)
    for key, initial, current in (("grid", initial_grid, grid), ("stageBrightness", "1", brightness)):
        slider = page.locator("#studio-" + key)
        expect(slider).to_have_attribute("data-initial", initial)
        expect(slider).to_have_value(current)
    print("PASS", route, grid, brightness, flush=True)


def query(page):
    return parse_qs(urlsplit(page.url).query)


def main():
    with sync_playwright() as pw, pw.chromium.launch(args=["--enable-unsafe-swiftshader"]) as browser:
        page = browser.new_page(viewport={"width": 1260, "height": 800})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        for route in SAMPLES:
            url = urlsplit(route)
            q = parse_qs(url.query)
            key = q["collection"][0]+":"+q["case"][0] if "case" in q else "skills:"+url.path.rstrip("/")
            published = dict(DEFAULTS.get(key, []))
            open_preview(page, route, published.get("studio.grid","20"), published.get("studio.stageBrightness","1"))
        for slug in ("crimson-cross", "water-strike", "tide-cut", "thunder-flash", "rising-flame"):
            open_preview(page, slug + "/?paused=1", "45", initial_grid="45")
            canvas = page.locator("#preview-stage canvas")
            expect(canvas).to_have_attribute("data-environment-active", "rain-night")
            expect(canvas).to_have_attribute("data-skybox-state", "hidden")
            expect(page.locator("#studio-environmentBackground")).not_to_be_checked()
            for key in ("environmentRotation", "skyboxResolution", "skyboxBlur"):
                expect(page.locator("#studio-" + key)).to_have_value("0")
            expect(page.locator("#studio-environmentIntensity")).to_have_value("1")
        open_preview(page, "crimson-cross/?paused=1&shot=wide&studio.environment=default&studio.grid=0&studio.stageBrightness=0.4",
                     "0", "0.4", initial_grid="45")
        expect(page.locator("#preview-stage canvas")).to_have_attribute("data-environment-active", "default")
        page.locator(".preview-scene-toggle").click()
        page.get_by_role("button", name="重置场景设置", exact=True).click()
        expect(page.locator("#studio-grid")).to_have_value("45")
        expect(page.locator("#studio-stageBrightness")).to_have_value("1")
        expect(page.locator("#preview-stage canvas")).to_have_attribute("data-environment-active", "rain-night")
        assert query(page)["shot"] == ["wide"]
        # An explicit share overrides the defaults. Restoring the scene must
        # keep the pool's authored camera, environment and water edits.
        open_preview(page, WATER + "&studio.grid=34.5&studio.stageBrightness=0.47", "34.5", "0.47")
        before = query(page)
        assert before["studio.environment"] == ["studio-soft"] and before["camera"] and before["edit"]
        page.locator(".preview-scene-toggle").click()
        page.get_by_role("button", name="重置场景设置", exact=True).click()
        expect(page.locator("#studio-grid")).to_have_value("20")
        expect(page.locator("#studio-stageBrightness")).to_have_value("1")
        after = query(page)
        assert "studio.grid" not in after and "studio.stageBrightness" not in after
        for key in ("camera", "edit", "studio.environment", "studio.environmentIntensity"):
            assert before[key] == after[key], key
        assert not errors, errors
        print("PASS shared overrides and reset with pool defaults preserved")


if __name__ == "__main__":
    main()
