"""Exercise Ink presets, scene settings, real slider gestures and shared-URL history."""
import argparse
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


def shared_settings(page):
    page.evaluate("window.lastInkCopy = null; document.querySelector('#ink-share').click()")
    page.wait_for_function("!!window.lastInkCopy")
    return parse_qs(urlsplit(page.evaluate("window.lastInkCopy")).query)


def drag_slider(page, slider):
    slider.scroll_into_view_if_needed()
    box = slider.bounding_box()
    y = box["y"] + box["height"] / 2
    page.mouse.move(box["x"] + box["width"] * .28, y)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] * .78, y, steps=13)
    page.mouse.up()


def run(site):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1200, "height": 840}, locale="zh-CN")
        page.add_init_script("""
            Object.defineProperty(navigator, 'clipboard', {
              value: {writeText: async text => { window.lastInkCopy = text; }}
            });
        """)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        base = site.rstrip("/") + "/ink-slash/"
        page.goto(base + "?lang=zh&t=1.337&radius=2.9&preset=moon&studio.contrast=0.5")
        reset = page.locator('button[data-history-action="reset"]')
        expect(reset).to_be_visible(timeout=45000)
        expect(page.locator('[data-history-action="undo"], [data-history-action="redo"]')).to_have_count(0)
        initial = shared_settings(page)
        assert initial["preset"] == ["moon"] and initial["studio.contrast"] == ["0.5"]

        radius = page.locator("#radius")
        expect(radius).to_have_value("2.9")
        drag_slider(page, radius)
        edited = radius.input_value()
        assert edited != "2.9"
        page.keyboard.press("Control+z")
        expect(radius).to_have_value("2.9")
        page.keyboard.press("Control+z")
        expect(radius).to_have_value("2.9")
        page.keyboard.press("Control+Shift+z")
        expect(radius).to_have_value(edited)

        number = page.locator("#speed").locator("..").locator("input[type=number]")
        number.fill("1.43")
        number.press("Enter")
        page.keyboard.press("Control+z")
        expect(page.locator("#speed")).to_have_value("1")
        expect(number).to_have_value("1")
        page.keyboard.press("Control+y")
        expect(number).to_have_value("1.43")

        color = page.locator(".ink-hex")
        color.fill("#2a8e51")
        color.press("Enter")
        before_preset = shared_settings(page)
        page.locator("#astral").click()
        assert shared_settings(page)["preset"] == ["astral"]
        page.keyboard.press("Control+z")
        assert shared_settings(page) == before_preset

        reset.click()
        defaults = shared_settings(page)
        assert defaults["preset"] == ["ink"] and defaults["radius"] == ["2.5"] and defaults["speed"] == ["1"]
        for key in ("bloom", "exposure", "shake", "t", "camera", "studio.contrast"):
            assert defaults.get(key) == before_preset.get(key), key
        page.keyboard.press("Control+z")
        assert shared_settings(page) == before_preset

        scene_tab = page.locator("#ink-preview-parameters-tab")
        scene_tab.click()
        shake = page.locator("#shake").locator("..").locator("input[type=number]")
        shake.fill("1.7")
        shake.press("Enter")
        scene_before = shared_settings(page)
        assert scene_before["shake"] == ["1.7"]
        expect(reset).to_have_accessible_name("重置场景设置")
        reset.click()
        scene_defaults = shared_settings(page)
        assert "studio.contrast" not in scene_defaults and scene_defaults["shake"] == ["1"]
        for key in ("preset", "radius", "speed", "color", "t", "camera"):
            assert scene_defaults.get(key) == scene_before.get(key), key
        page.keyboard.press("Control+z")
        assert shared_settings(page) == scene_before
        page.keyboard.press("Control+Shift+z")
        assert shared_settings(page) == scene_defaults
        expect(page.locator("#studio-contrast")).to_have_value("1")
        expect(reset).to_be_disabled()

        # An imported preset can change only Ink's own scene tuning.
        page.goto(base + "?lang=zh&preset=moon&t=1.337")
        scene_tab.click()
        imported = shared_settings(page)
        page.keyboard.press("Control+z")
        assert shared_settings(page) == imported
        expect(reset).to_be_enabled()
        reset.click()
        expect(reset).to_be_disabled()
        page.keyboard.press("Control+z")
        expect(reset).to_be_enabled()

        assert not errors, errors
        browser.close()
        print("Ink gestures, entry, preset hydration, scoped resets, undo/redo and shares passed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    run(parser.parse_args().site)
