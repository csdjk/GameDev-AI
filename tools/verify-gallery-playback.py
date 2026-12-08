"""Exercise autoplay, pause, direct parameter edits and resume on real gallery pages.

Run against a dev server or deployed Pages URL. Requires Playwright Chromium and Pillow.
    python tools/verify-gallery-playback.py http://localhost:5173/GameDev-AI/
"""
import argparse
import io
from time import monotonic
from urllib.parse import urljoin

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright


DISSOLVE_SCENE = "effects/?case=b0c777880bfef7648945b2a35b7d7f4e&collection=unity&lang=zh"


def snapshot(canvas):
    image = Image.open(io.BytesIO(canvas.screenshot())).convert("RGB")
    image.thumbnail((400, 225))
    return image


def difference(first, second):
    return sum(ImageStat.Stat(ImageChops.difference(first, second)).mean) / 3


def assert_motion(canvas, before, label):
    deadline = monotonic() + 10
    while monotonic() < deadline:
        if difference(before, snapshot(canvas)) > 0.35:
            return
        canvas.page.wait_for_timeout(150)
    raise AssertionError(label + " did not change the canvas")


def edit(field, value):
    field.evaluate("""(node, v) => {
      node.value = String(v);
      node.dispatchEvent(new Event('input', {bubbles:true}));
    }""", value)


def verify(page, site, route, stage, field_selector, prompt_selector):
    page.goto(urljoin(site, route), wait_until="domcontentloaded")
    canvas = page.locator(stage + '[data-ready="true"] canvas').first
    canvas.wait_for(timeout=90_000)
    field = page.locator(field_selector).first
    pause = page.locator("#pause")
    assert pause.get_attribute("aria-pressed") == "false", route
    assert_motion(canvas, snapshot(canvas), route + " autoplay")
    pause.click()
    assert pause.get_attribute("aria-pressed") == "true", route
    page.wait_for_timeout(150)
    frozen = snapshot(canvas)
    page.wait_for_timeout(240)
    assert difference(frozen, snapshot(canvas)) < 0.25, route + " pause"
    edit(field, 0.12)
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
    low = snapshot(canvas)
    edit(field, 0.85)
    assert_motion(canvas, low, route + " input")
    assert field.input_value() == "0.85", route
    if prompt_selector == "#prompt":
        page.locator("#tab-prompt").click()
    else:
        page.locator("#tab-resources").click()
        page.locator("#prompt-details summary").click()
    prompt = page.locator(prompt_selector)
    prompt.wait_for(state="visible")
    assert "0.85" in prompt.inner_text(), route + " prompt"
    held = snapshot(canvas)
    page.wait_for_timeout(240)
    assert difference(held, snapshot(canvas)) < 0.25, route + " manual hold"
    pause.click()
    assert_motion(canvas, held, route + " resume")
    print(route + " autoplay, pause, input, prompt, hold, resume: OK", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    site = parser.parse_args().site.rstrip("/") + "/"
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1100, "height": 720})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        verify(page, site, DISSOLVE_SCENE, "#stage", '#properties input[data-parameter="_Threshold"]', "#prompt")
        verify(page, site, "noise-dissolve/?lesson=1&lang=zh", "#preview-stage", "#control-threshold", "#prompt-text")
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    main()
