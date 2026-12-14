"""Check that floor settings agree across renderers, including a saved camera and color-only grabs."""
import os
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


BASE = os.environ["PROPERTY_BASE_URL"].rstrip("/") + "/"
WATER = "effects/?collection=unity&case=c0a98ebe50e106b4b80c9f737e91af2d"
SAMPLES = (
    WATER,
    "effects/?collection=unity&case=78a6f75efd6ad1946875c0a0e01c5de8",  # film
    "effects/?collection=unity&case=39f7d96091b10e646a4cbcefae891adc",  # flipbook
    "vfx-portal/",
    "effects/?collection=unity&case=88d22ea66ff6f6744a03ea0ea3c07c19",  # point cloud
    "effects/?collection=unity&case=ab82e2835bc186f479da67793983cc03",  # dissolve
    "ink-slash/",
    "effects/?collection=urp&case=63196961dad9e694f855ee7003ae6361",  # HBAO
    "effects/?collection=unity&case=edd44e7cd76bef64190e328d0fffd07d",  # color-only grab
    "effects/?collection=unity&case=a022afed91848f347bc4bf4d780893cb",
)


def open_preview(page, route, grid="20", brightness="1"):
    page.goto(BASE + route + ("&" if "?" in route else "?") + "lang=zh", wait_until="domcontentloaded")
    page.locator("html[data-preview-ready=true]").wait_for(state="attached", timeout=75000)
    for key, initial, current in (("grid", "20", grid), ("stageBrightness", "1", brightness)):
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
            open_preview(page, route)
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
