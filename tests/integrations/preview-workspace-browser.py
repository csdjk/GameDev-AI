"""Exercise the edge drawer on real gallery previews, including gestures and motion preferences."""
import argparse
from playwright.sync_api import expect, sync_playwright

ROUTES = {
    "Unity": "effects/?collection=unity&case=c0a98ebe50e106b4b80c9f737e91af2d&lang=zh&t=.42",
    "URP": "effects/?collection=urp&case=63196961dad9e694f855ee7003ae6361&lang=zh&paused=1",
    "Ink": "ink-slash/?lang=zh&t=.42",
    "Skill": "vignette/?lang=zh&paused=1",
}


def ready(page, url):
    page.set_default_timeout(7000)
    page.goto(url, wait_until="domcontentloaded")
    canvas = page.locator(".preview-workspace canvas").first
    canvas.wait_for(timeout=30000)
    page.locator(".preview-panel-toggle").wait_for()
    page.evaluate("document.fonts.ready")
    page.wait_for_function("document.querySelector('.preview-workspace').style.getPropertyValue('--preview-available-height')")
    return canvas


def edge(page):
    r = page.locator(".preview-workspace").bounding_box()
    return r["x"] + r["width"] - 6, r["y"] + r["height"] / 2


def settle(panel):
    panel.evaluate("el => Promise.allSettled(el.getAnimations().map(a => a.finished))")


def desktop(page, url, name):
    canvas = ready(page, url)
    panel = page.locator(".preview-floating-inspector")
    toggle = page.locator(".preview-panel-toggle")
    close = panel.locator(".preview-panel-close")
    expect(panel).to_be_hidden()
    x, y = edge(page)
    far = x - 610
    page.mouse.move(far, y)
    before = canvas.bounding_box()
    # Passing over the edge or orbiting with a held button should never summon the drawer.
    page.mouse.move(x, y)
    page.mouse.move(far, y)
    page.wait_for_timeout(200)
    expect(panel).to_be_hidden()
    if name == "Unity":
        page.mouse.down(button="right")
        page.mouse.move(x, y, steps=6)
        page.wait_for_timeout(200)
        expect(panel).to_be_hidden()
        page.mouse.up(button="right")
        page.mouse.move(far, y)
    toggle.focus()
    page.mouse.move(x, y)
    expect(toggle).to_have_attribute("aria-expanded", "true")
    settle(panel)
    expect(panel).to_be_visible()
    expect(toggle).to_be_focused()
    assert not panel.evaluate("el => el.inert")
    assert before == canvas.bounding_box(), (name, before, canvas.bounding_box())
    page.mouse.move(x-140, y)
    page.mouse.move(far, y)
    page.wait_for_timeout(120)
    page.mouse.move(x-100, y)
    page.wait_for_timeout(410)
    expect(panel).to_be_visible()
    page.mouse.move(far, y)
    expect(panel).to_be_hidden()
    assert panel.evaluate("el => el.inert")
    if name == "Unity":
        page.mouse.move(x, y)
        expect(panel).to_be_visible()
        settle(panel)
        slider = panel.locator('#properties input[type="range"]').first
        rect = slider.bounding_box()
        page.mouse.move(rect["x"]+rect["width"]/2, rect["y"]+rect["height"]/2)
        page.mouse.down()
        page.mouse.move(far, y, steps=6)
        page.wait_for_timeout(480)
        expect(panel).to_be_visible()
        page.mouse.up()
        expect(panel).to_be_hidden()
        page.mouse.move(x, y)
        expect(panel).to_be_visible()
        field = panel.locator("#properties .number-entry").first
        field.click()
        page.mouse.move(far, y)
        page.wait_for_timeout(430)
        expect(field).to_be_focused()
        page.mouse.click(far, y)
        expect(panel).to_be_hidden()
    toggle.click()
    settle(panel)
    page.mouse.move(far, y)
    page.wait_for_timeout(540)
    expect(panel).to_be_visible()
    close.click()
    expect(panel).to_be_hidden()
    page.mouse.move(far, y)
    page.mouse.move(x, y)
    expect(toggle).to_have_attribute("aria-expanded", "true")
    page.keyboard.press("Escape")
    expect(panel).to_be_hidden()
    print(name, "hover, drag safety, hover return, manual pin, Escape and stable canvas passed", flush=True)


def preferences(page, url):
    ready(page, url)
    panel = page.locator(".preview-floating-inspector")
    page.emulate_media(reduced_motion="reduce")
    page.mouse.move(*edge(page))
    expect(panel).to_be_visible()
    assert panel.evaluate("el => el.getAnimations().length === 0")
    page.mouse.move(20, 20)
    expect(panel).to_be_hidden()
    page.emulate_media(reduced_motion="no-preference")
    page.locator("#ui-motion").click()
    expect(page.locator("html")).to_have_attribute("data-ui-motion", "off")
    page.locator(".preview-panel-toggle").click()
    assert panel.evaluate("el => el.getAnimations().length === 0")
    print("System and site reduced motion passed", flush=True)


def touch(page, url):
    ready(page, url)
    panel = page.locator(".preview-floating-inspector")
    page.touchscreen.tap(*edge(page))
    page.wait_for_timeout(300)
    expect(panel).to_be_hidden()
    page.locator(".preview-panel-toggle").tap()
    expect(panel).to_be_visible()
    settle(panel)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    # Compact portrait and landscape must leave room to scroll past the scope tabs.
    for width, height in [(320, 480), (844, 390)]:
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_function("""() => {
            const body = document.querySelector('.preview-floating-inspector .inspector-scroll');
            const scopes = body.querySelector('.parameter-scopes');
            return body.clientHeight >= 100 && body.scrollWidth <= body.clientWidth + 1 &&
                getComputedStyle(scopes).position !== 'sticky';
        }""")
        panel.locator('#properties input[type="range"]').first.tap()
        field = panel.locator("#properties .number-entry").first
        field.tap()
        expect(field).to_be_focused()
        page.keyboard.press("Tab")
        expect(panel).to_be_visible()
    panel.locator(".preview-panel-close").tap()
    expect(panel).to_be_hidden()
    print("Touch edge, manual controls, small portrait and landscape passed", flush=True)


def run(site):
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--enable-gpu", "--enable-unsafe-swiftshader"])
        for name, route in ROUTES.items():
            page = browser.new_page(viewport={"width": 1440, "height": 930})
            page.on("pageerror", lambda e: errors.append(str(e)))
            desktop(page, site+route, name)
            if name == "Unity":
                preferences(page, site+route)
            page.close()
        mobile = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        mobile.on("pageerror", lambda e: errors.append(str(e)))
        touch(mobile, site+ROUTES["Unity"])
        browser.close()
    assert not errors, errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    run(parser.parse_args().site.rstrip("/")+"/")
