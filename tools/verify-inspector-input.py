"""Exercise real parameter edits, cancellation and brush controls in Chromium.

Run against the dev server or a production preview, for example:
    python tools/verify-inspector-input.py http://localhost:5173/GameDev-AI/
"""
import argparse
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright


def unity(page, base, guid):
    page.goto(urljoin(base, f"effects/?collection=unity&case={guid}&lang=zh&t=0.42"),
              wait_until="domcontentloaded")
    page.locator("#stage[data-ready=true] canvas").first.wait_for(timeout=60000)


def water_material(page, base):
    unity(page, base, "c0a98ebe50e106b4b80c9f737e91af2d")
    group = page.locator(".unity-color-field").nth(1)
    picker = group.locator("[type=color]")
    hex_field = group.locator(".color-hex")
    rgb = group.locator(".color-channels input")
    initial = picker.input_value()
    # The water tint contains fractional values that cannot round trip through 8-bit hex.
    original_rgb = rgb.evaluate_all("fields => fields.map(f => f.value)")
    hex_field.fill("abcdef")
    assert picker.input_value() == "#abcdef"
    hex_field.press("Escape")
    assert picker.input_value() == initial and hex_field.input_value() == initial.upper()
    assert rgb.evaluate_all("fields => fields.map(f => f.value)") == original_rgb

    hex_field.fill("35a")
    hex_field.press("Enter")
    assert picker.input_value() == "#3355aa"
    hex_field.fill("ff2200")
    hex_field.fill("ff22")
    hex_field.press("Tab")
    assert picker.input_value() == "#3355aa" and hex_field.input_value() == "#3355AA"

    number = page.locator("#effect-parameters .number-entry").first
    slider = number.locator("..").locator("[type=range]")
    initial = number.input_value()
    end = slider.get_attribute("max") if float(initial) != float(slider.get_attribute("max")) else slider.get_attribute("min")
    number.fill(end)
    number.fill("")
    number.press("Tab")
    assert number.input_value() == initial
    number.focus()
    number.press("ArrowUp" if float(initial) < float(slider.get_attribute("max")) else "ArrowDown")
    assert number.input_value() != initial
    number.press("Escape")
    assert number.input_value() == initial

    page.locator("#preview-scene-parameters-tab").click()
    exposure = page.locator("#studio-exposure")
    exact = exposure.locator("..").locator(".number-entry")
    exact.fill("1")
    exact.fill("")
    exact.press("Tab")
    assert exposure.input_value() == "0" and exact.input_value() == "0"
    exact.fill("1.8")
    exact.press("Enter")
    assert exposure.input_value() == "1.8"
    exact.fill("2.5")
    exact.press("Escape")
    assert exposure.input_value() == "1.8"


def brush(page, base, guid, setting, value):
    unity(page, base, guid)
    row = page.locator(".edit-bar .brush-setting").filter(has=page.locator("#brush-" + setting))
    number, slider, label = row.locator(".number-entry"), row.locator("[type=range]"), row.locator("label")
    number.fill(value)
    number.press("Enter")
    assert float(number.input_value()) == float(slider.input_value()) == float(value)
    slider.press("ArrowRight")
    assert number.input_value() == slider.input_value() and number.input_value() != value
    current = number.input_value()
    menu = page.locator(".parameter-language")
    old = label.inner_text()
    original_node = number.element_handle()
    next_locale = "en" if menu.get_attribute("data-current") == "zh" else "zh"
    menu.select_option(next_locale)
    expect(menu).to_have_attribute("data-current", next_locale)
    assert number.evaluate("(node, original) => node === original", original_node)
    assert label.inner_text() != old and number.input_value() == current
    slider_box, number_box = slider.bounding_box(), number.bounding_box()
    assert abs(slider_box["y"] + slider_box["height"]/2 - number_box["y"] - number_box["height"]/2) <= 1
    assert slider_box["x"] < number_box["x"] and page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url")
    base = parser.parse_args().url.rstrip("/") + "/"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"])
        ctx = browser.new_context(viewport={"width": 1200, "height": 820}, locale="zh-CN")
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        water_material(page, base)
        print("Water RGB, hex cancel, numeric cancel and exposure commits passed", flush=True)
        brush(page, base, "72710755992a814439295f6f8fe368f9", "radius", "0.125")
        page.set_viewport_size({"width": 360, "height": 800})
        brush(page, base, "dc76b4f66844baf45a033ed41991b96f", "density", "17")
        assert not errors, errors
        print("Texture and prefab brushes, independent labels and compact layout passed", flush=True)
        browser.close()
