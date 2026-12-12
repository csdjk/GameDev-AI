"""Check undo, redo and scoped resets on real gallery inputs in Chromium."""
import sys
from urllib.parse import parse_qs, urljoin, urlsplit

from playwright.sync_api import expect, sync_playwright


def open_demo(page, base, route):
    page.goto(urljoin(base, route), wait_until="domcontentloaded")
    page.locator("[data-ready=true] canvas").first.wait_for(timeout=90000)
    expect(page.locator('[data-history-action="undo"], [data-history-action="redo"]')).to_have_count(0)
    return page.locator('button[data-history-action="reset"]')


def same(field, value):
    expect(field).to_have_value(value)


def drag(page, field):
    field.scroll_into_view_if_needed()
    pos = field.bounding_box()
    start = pos["x"] + pos["width"] * .25
    fraction = field.evaluate("el => (Number(el.value) - Number(el.min)) / (Number(el.max) - Number(el.min))")
    end = pos["x"] + pos["width"] * (.12 if fraction > .5 else .88)
    y = pos["y"] + pos["height"] / 2
    page.mouse.move(start, y)
    page.mouse.down()
    page.mouse.move(end, y, steps=12)
    page.mouse.up()


def validate_scope(page, reset, slider, scene_tab, effect_tab):
    initial = slider.input_value()
    drag(page, slider)
    changed = slider.input_value()
    assert initial != changed
    page.keyboard.press("Control+z")
    same(slider, initial)
    page.keyboard.press("Control+z")
    same(slider, initial)
    page.keyboard.press("Control+Shift+z")
    same(slider, changed)
    scene_tab.click()
    exposure = page.locator("#studio-exposure")
    original_exposure = exposure.input_value()
    number = exposure.locator("..").locator(".number-entry")
    number.fill("1.2")
    number.press("Enter")
    number.press("Control+z")
    same(number, original_exposure)
    number.press("Control+y")
    same(number, "1.2")
    reset.click()
    same(number, original_exposure)
    page.keyboard.press("Control+z")
    same(number, "1.2")
    effect_tab.click()
    same(slider, changed)
    reset.click()
    same(slider, initial)
    same(exposure, "1.2")
    page.keyboard.press("Control+z")
    same(slider, changed)
    page.keyboard.press("Control+Shift+z")
    same(slider, initial)
    page.keyboard.press("Control+z")
    slider.press("Home" if changed != slider.get_attribute("min") else "End")
    branched = slider.input_value()
    page.keyboard.press("Control+Shift+z")
    same(slider, branched)


def test_unity(page, base):
    route = "effects/?collection=unity&case=c0a98ebe50e106b4b80c9f737e91af2d&lang=en&t=0.42"
    reset = open_demo(page, base, route)
    group = page.locator(".unity-color-field").nth(1)
    picker, entry = group.locator("[type=color]"), group.locator(".color-hex")
    original = picker.input_value()
    rgb = group.locator(".color-channels input")
    raw = rgb.evaluate_all("fields => fields.map(f => f.value)")
    entry.fill("ABCDEF")
    entry.press("Escape")
    same(picker, original)
    page.keyboard.press("Control+z")
    same(picker, original)
    entry.fill("ABCDEF")
    entry.press("Enter")
    entry.press("Control+z")
    same(picker, original)
    assert rgb.evaluate_all("fields => fields.map(f => f.value)") == raw
    page.keyboard.press("Control+z")
    same(picker, original)
    entry.press("Control+Shift+z")
    same(picker, "#abcdef")
    entry.press("Control+z")
    validate_scope(page, reset, page.locator("#effect-parameters input[type=range]").first,
                   page.locator("#preview-scene-parameters-tab"), page.locator("#effect-parameters-tab"))
    print("Unity color precision, one-step drag, keyboard, scoped resets and redo branch passed", flush=True)


def test_shared_defaults(page, base):
    address = ("effects/?collection=unity&case=c0a98ebe50e106b4b80c9f737e91af2d&lang=en&t=0.42"
               "&studio.exposure=1.2")
    reset = open_demo(page, base, address)
    field = page.locator("#effect-parameters input[type=range]").first
    original = field.input_value()
    drag(page, field)
    changed = field.input_value()

    def share():
        page.evaluate("window.lastLink = null")
        page.locator("#share").click()
        page.wait_for_function("typeof window.lastLink === 'string'")
        return page.evaluate("window.lastLink")

    url = share()
    overrides = parse_qs(urlsplit(url).query)["edit"]
    reset = open_demo(page, base, url)
    same(field, changed)
    page.keyboard.press("Control+z")
    same(field, changed)
    reset.click()
    same(field, original)
    current = parse_qs(urlsplit(share()).query)
    assert "edit" not in current and current["studio.exposure"] == ["1.2"]
    page.keyboard.press("Control+z")
    assert parse_qs(urlsplit(share()).query)["edit"] == overrides

    language = page.locator(".parameter-language")
    language.select_option("zh")
    expect(reset).to_have_attribute("title", "重置效果参数")
    expect(reset).to_have_accessible_name("重置效果参数")
    page.locator("#preview-scene-parameters-tab").click()
    expect(reset).to_have_attribute("title", "重置场景设置")
    language.select_option("en")
    expect(reset).to_have_attribute("title", "Reset scene settings")
    number = page.locator("#studio-exposure").locator("..").locator(".number-entry")
    number.fill("1.5")
    number.press("Enter")
    number.press("Control+a")
    number.press_sequentially("1.7")
    number.press("Control+z")
    same(field, changed)
    number.press("Escape")
    same(number, "1.5")
    number.press("ArrowUp")
    assert number.input_value() != "1.5"
    number.press("Control+z")
    same(number, "1.5")
    # A search box elsewhere on the page owns its native history.
    page.evaluate("""() => {
      const input = document.createElement('input');
      input.type = 'search'; input.id = 'history-search'; document.body.append(input);
    }""")
    search = page.locator("#history-search")
    search.press_sequentially("demo")
    search.press("Control+z")
    same(search, "")
    same(number, "1.5")
    search.evaluate("element => element.remove()")
    page.keyboard.press("Control+z")
    same(number, "1.2")
    print("Shared defaults, override URLs, localized actions and native text/search undo passed", flush=True)


def test_catalog(page, base, route):
    reset = open_demo(page, base, route)
    field = page.locator("#controls input[type=range]").first
    default = field.input_value()
    validate_scope(page, reset, field, page.locator("#scene-parameters-tab"), page.locator("#effect-parameters-tab"))
    field.press("End" if default == field.get_attribute("min") else "Home")
    changed = field.input_value()
    assert changed != default
    preview_reset = page.locator("#reset")
    preview_reset.click()
    same(field, default)
    expect(preview_reset).to_have_accessible_name("Reset preview")
    page.keyboard.press("Control+z")
    same(field, changed)
    page.keyboard.press("Control+Shift+z")
    same(field, default)
    print("Catalog history and preview reset passed", route.split("?")[0], flush=True)


def test_brush(page, base):
    reset = open_demo(page, base, "effects/?collection=unity&case=72710755992a814439295f6f8fe368f9&lang=en&t=0.42")
    number = page.locator("#brush-radius").locator("..").locator(".number-entry")
    default = number.input_value()
    number.fill("0.125")
    number.press("Enter")
    number.press("Control+z")
    same(number, default)
    number.press("Control+Shift+z")
    same(number, "0.125")
    reset.click()
    same(number, default)
    page.keyboard.press("Control+z")
    same(number, "0.125")
    print("Brush exact value, reset and undo passed", flush=True)


if __name__ == "__main__":
    base = sys.argv[1].rstrip("/") + "/"
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1200, "height": 820})
        page.add_init_script("Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>{window.lastLink=s}}})")
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        test_unity(page, base)
        test_catalog(page, base, "thin-film/?lang=en&paused=1")
        test_catalog(page, base, "effects/?collection=urp&case=63196961dad9e694f855ee7003ae6361&lang=en&paused=1")
        test_brush(page, base)
        test_shared_defaults(page, base)
        assert not errors, errors
        browser.close()
