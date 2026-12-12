"""Exercise idle player controls with a mouse, keyboard and emulated touch input."""
import argparse
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright

CASES = {
    "native": ("vignette/?lang=en&paused=1", "#demo-canvas", "#compare-original"),
    "urp": ("effects/?collection=urp&case=665b84ea3fd46bd4caae9d4f3b7e3024&lang=zh&paused=1", "#demo-canvas", "#pause"),
    "unity": ("effects/?collection=unity&case=bff6d3012e734504aaed5ab8fa0ab0e3&lang=zh&t=0.42", "#stage canvas", "#pause"),
    "ink": ("ink-slash/?lang=zh&t=0.42", ".viewport canvas", "#pause"),
}


def center(locator):
    box = locator.bounding_box()
    return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2


def check(page, root, family, case, touch):
    path, canvas_selector, button_selector = case
    page.goto(urljoin(root, path), wait_until="domcontentloaded")
    canvas = page.locator(canvas_selector).first
    expect(canvas).to_be_visible(timeout=60000)
    if family != "ink":
        page.locator("#stage[data-ready=true], #preview-stage[data-ready=true]").wait_for(state="attached", timeout=60000)
    canvas.scroll_into_view_if_needed()
    hud = page.locator("[data-hud-visible]").first
    expect(hud).to_have_attribute("data-hud-visible", "false")
    button = hud.locator(button_selector)
    expect(button).to_be_enabled(timeout=60000)
    point = center(button)
    assert canvas.evaluate("""(el,p)=>document.elementFromPoint(p[0],p[1])===el""", point), "Idle controls captured input"
    if touch:
        page.touchscreen.tap(*center(canvas))
        expect(hud).to_have_attribute("data-hud-visible", "true")
        expect(hud).to_have_attribute("data-hud-visible", "false", timeout=6500)
        page.touchscreen.tap(*center(canvas))
        before = button.get_attribute("aria-pressed")
        button.tap()
        assert button.get_attribute("aria-pressed") != before
        expect(hud).to_have_attribute("data-hud-visible", "false", timeout=6500)
        print(f"{family} touch: canvas tap, player action and idle", flush=True)
        return

    page.mouse.move(*center(canvas))
    expect(hud).to_have_attribute("data-hud-visible", "true")
    expect(hud).to_have_attribute("data-hud-visible", "false", timeout=6000)
    page.mouse.move(*point)
    expect(hud).to_have_attribute("data-hud-visible", "true")
    page.wait_for_timeout(2050)
    expect(hud).to_have_attribute("data-hud-visible", "true")
    assert button.evaluate("""el => {const r=el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}"""), "Hovered control is unreachable"
    page.mouse.move(0, 0)
    expect(hud).to_have_attribute("data-hud-visible", "false")
    button.focus()
    page.keyboard.press("Tab")
    page.keyboard.press("Shift+Tab")
    expect(button).to_be_focused()
    expect(hud).to_have_attribute("data-hud-visible", "true")
    page.wait_for_timeout(2050)
    expect(hud).to_have_attribute("data-hud-visible", "true")
    if family == "ink":
        timeline = hud.locator("#timeline")
        page.mouse.move(*center(timeline))
        page.mouse.down()
        page.mouse.move(1, 1)
        page.wait_for_timeout(2050)
        expect(hud).to_have_attribute("data-hud-visible", "true")
        page.mouse.up()
    print(f"{family} desktop: hover, idle, leave and keyboard focus", flush=True)


def run(root):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
        for touch in (False, True):
            context = browser.new_context(viewport={"width": 390 if touch else 1280, "height": 800},
                                          has_touch=touch, is_mobile=touch)
            for family, case in CASES.items():
                page = context.new_page()
                try:
                    check(page, root.rstrip("/") + "/", family, case, touch)
                finally:
                    page.close()
            context.close()
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    run(parser.parse_args().site)
