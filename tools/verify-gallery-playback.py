"""Exercise autoplay, pause, direct parameter edits and resume on real gallery pages.

Run against a dev server or deployed Pages URL. Requires Playwright Chromium and Pillow.
    python tools/verify-gallery-playback.py http://localhost:5173/GameDev-AI/
"""
import argparse
import io
from time import monotonic
from urllib.parse import urljoin, urlsplit

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import expect, sync_playwright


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
    expect(pause, route + " default autoplay").to_have_attribute("aria-pressed", "false")
    assert_motion(canvas, snapshot(canvas), route + " autoplay")
    pause.click()
    expect(pause, route + " pause status").to_have_attribute("aria-pressed", "true")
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
    if stage == "#preview-stage":
        page.locator("#tab-parameters").click()
        number = page.locator("#control-threshold-value")
        number.focus()
        focused_value = number.input_value()
        page.wait_for_function("v => document.querySelector('#control-threshold').value !== v", arg=focused_value)
        assert number.input_value() == focused_value, "Autoplay replaced the focused numeric draft"
        number.press_sequentially("0.57", delay=25)
        number.press("Enter")
        expect(field).to_have_value("0.57")
        expect(pause).to_have_attribute("aria-pressed", "true")
    print(route + " autoplay, pause, input, prompt, hold, resume: OK", flush=True)


def verify_camera_sweep(page, site, case, parameter):
    route = "effects/?collection=unity&lang=zh&case=" + case
    page.goto(urljoin(site, route), wait_until="domcontentloaded")
    canvas = page.locator('#stage[data-ready="true"] canvas').first
    canvas.wait_for(timeout=90_000)
    field = page.locator(f'input[data-parameter="{parameter}"]').first
    pause = page.locator("#pause")
    expect(pause).to_have_attribute("aria-pressed", "false")
    assert_motion(canvas, snapshot(canvas), route + " autoplay")

    # Observe both directions. An aperture closes again and a depth scan wraps.
    field.evaluate("""el => {
      const record = window.cameraSweep = {previous: +el.value, rising: false, falling: false};
      function track() {
        const next = +el.value;
        if (next - record.previous > .00005) record.rising = true;
        if (record.previous - next > .00005) record.falling = true;
        record.previous = next;
        if (!(record.rising && record.falling)) requestAnimationFrame(track);
      }
      track();
    }""")
    page.wait_for_function("() => cameraSweep.rising && cameraSweep.falling", timeout=40_000)
    manual = float(field.input_value())
    edit(field, manual)
    expect(pause).to_have_attribute("aria-pressed", "true")
    frozen = snapshot(canvas)
    page.wait_for_timeout(250)
    assert difference(frozen, snapshot(canvas)) < .25, parameter + " manual hold"
    assert abs(float(field.input_value()) - manual) < .0001
    # The playback HUD fades while observing a full cycle. Enter the scene
    # away from the split handle, then click the actual visible control.
    canvas.hover(position={"x": 72, "y": 105})
    pause.click()
    expect(pause).to_have_attribute("aria-pressed", "false")
    page.wait_for_function("""([name, prior]) => Math.abs(
      document.querySelector('input[data-parameter="'+name+'"]').value - prior) > .0002
    """, arg=[parameter, manual], timeout=10_000)
    print(route + " loop, edit, freeze and resume: OK", flush=True)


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
        if urlsplit(site).hostname in {"127.0.0.1", "localhost", "::1"}:
            # The retired standalone implementation is still tested by the local capture suite.
            page.add_init_script("window.__recordOriginalGalleryItem = location.pathname.endsWith('/noise-dissolve/')")
            verify(page, site, "noise-dissolve/?lang=zh", "#preview-stage", "#control-threshold", "#prompt-text")
        else:
            page.goto(urljoin(site, "noise-dissolve/?lesson=1&lang=zh"))
            page.wait_for_url("**/effects/**case=b0c777880bfef7648945b2a35b7d7f4e*")
        verify_camera_sweep(page, site, "0d52e1bdb3162e043a9369d8d93b207c", "size")
        verify_camera_sweep(page, site, "d0d8a7a7a7f3f2349a187574cd2e8d1a", "scanValue")
        verify_camera_sweep(page, site, "c0e4799647bee2e488326115bac8634e", "_ScanValue")
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    main()
