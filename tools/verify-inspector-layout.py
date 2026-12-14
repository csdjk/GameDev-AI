"""Verify inspector geometry, scrolling and scoped controls through each gallery layout."""
import argparse
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright

ROUTES = {
    "native": "vignette/?paused=1&lang=en",
    "urp": "effects/?collection=urp&case=63196961dad9e694f855ee7003ae6361&paused=1&lang=en",
    "unity": "effects/?collection=unity&case=bff6d3012e734504aaed5ab8fa0ab0e3&t=0.42&lang=zh",
    "ink": "ink-slash/?lang=zh&t=0.42",
}
VIEWPORTS = [(1280, 800), (1536, 864), (360, 740), (844, 390)]
PANEL = ".preview-floating-inspector"
RAIL = ".tab-strip, .inspector-tabs, .ink-tabs"
FOOTER = ".inspector-footer, .inspector-foot, .ink-inspector-footer"
RESET = "button[data-history-action=reset]"


def height(panel):
    return panel.evaluate("el => el.getBoundingClientRect().height")


def verify_edges(page, panel, family):
    viewport = page.viewport_size
    preview, settings = panel.evaluate("""el => [el.closest('.preview-workspace'),el].map(card=>card.getBoundingClientRect().toJSON())""")
    assert settings["height"] > 0 and settings["width"] > 0
    assert settings["left"] >= preview["left"] - 1 and settings["right"] <= preview["right"] + 1, (preview,settings)
    assert settings["top"] >= preview["top"] - 1 and settings["bottom"] <= preview["bottom"] + 1, (preview,settings)
    assert settings["height"] < viewport["height"], ("Inspector exceeds viewport", settings)
    return settings["height"]


def reveal_on_page(control):
    # In a short landscape window a naturally sized preview can exceed viewport height.
    # Move only the document when needed, preserving the inspector's independent offset.
    control.evaluate("""el => {
        const {top, bottom, height} = el.getBoundingClientRect();
        const nav = document.querySelector('.gd-header')?.getBoundingClientRect().bottom || 0;
        if (top < nav || bottom > innerHeight)
            window.scrollBy({top: top + height / 2 - (Math.max(0, nav) + innerHeight) / 2, behavior: 'instant'});
    }""")


def anchors(panel):
    top = panel.bounding_box()["y"]
    return [panel.locator(selector).bounding_box()["y"] - top
            for selector in (".inspector-heading-row", ".parameter-language", RESET)]


def verify_inspector(page, base, family, route):
    page.goto(urljoin(base, route), wait_until="domcontentloaded")
    panel = page.locator(PANEL).first
    groups = panel.locator(".parameter-scope-tabs")
    groups.wait_for(state="attached",timeout=45000)
    canvas = page.locator("#preview-stage canvas, #stage canvas").first
    before = canvas.evaluate("el=>[el.offsetWidth,el.offsetHeight]")
    page.locator(".preview-panel-toggle").click()
    expect(panel).to_be_visible()
    panel.evaluate("el=>Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{})))")
    assert canvas.evaluate("el=>[el.offsetWidth,el.offsetHeight]") == before, "Opening inspector resized the renderer"
    # The two scopes share an inspector, with separate buttons in the floating toolbar.
    effect_tab = page.locator(".preview-panel-toggle")
    scene_tab = page.locator(".preview-scene-toggle")
    expect(effect_tab).to_have_attribute("aria-expanded", "true")
    # Scene controls arrive after the WebGL preview initializes.
    page.locator("#studio-contrast").wait_for(state="attached", timeout=90000)
    base_height = verify_edges(page, panel, family)
    expect(panel.locator('[data-history-action=undo]:visible, [data-history-action=redo]:visible')).to_have_count(0)
    reset = panel.locator(RESET)
    expect(reset).to_be_visible()
    scene_tab.click()
    expect(scene_tab).to_have_attribute("aria-expanded", "true")
    expect(effect_tab).to_have_attribute("aria-expanded", "false")
    expect(panel.locator(".preview-scene-heading")).to_be_visible()
    assert abs(height(panel) - base_height) <= 1, ("Height changed on scope switch", base_height, height(panel))
    verify_edges(page, panel, family)
    assert panel.evaluate("el => el.scrollWidth <= el.clientWidth + 1"), "Horizontal overflow"
    scope = panel.locator(".parameter-scopes")
    visible_buttons = [scope.locator(".parameter-modules-toggle"), scope.locator(".parameter-language"), reset]
    boxes = [b.bounding_box() for b in visible_buttons]
    language_box, reset_box = boxes[1:]
    toolbar_overlap = min(b["y"] + b["height"] for b in (language_box, reset_box)) - max(b["y"] for b in (language_box, reset_box))
    assert toolbar_overlap > 5, ("Language and reset should share a compact toolbar", boxes)
    scope_box = scope.bounding_box()
    for index, first in enumerate(boxes):
        assert first["x"] >= scope_box["x"] - 1 and first["x"] + first["width"] <= scope_box["x"] + scope_box["width"] + 1, ("Scope control is clipped", boxes)
        for second in boxes[index + 1:]:
            overlap_x = min(first["x"] + first["width"], second["x"] + second["width"]) - max(first["x"], second["x"])
            overlap_y = min(first["y"] + first["height"], second["y"] + second["height"]) - max(first["y"], second["y"])
            assert overlap_x <= 1 or overlap_y <= 1, ("Scope controls overlap", boxes)

    # New studio modules start collapsed. Expand them before exercising
    # the full long-form editor and its scroll/undo invariants.
    panel.locator(".studio-adjustments details").evaluate_all("nodes=>nodes.forEach(d=>d.open=true)")
    sliders = panel.locator(".studio-adjustments input[type=range]:enabled:visible:not(details:not([open]) *)")
    field = sliders.last
    # Find the actual overflow container by walking from the last editable field.
    scroller = field.evaluate_handle("""(field, panelSelector) => {
        const panel = field.closest(panelSelector);
        for (let el = field.parentElement; el && el !== panel; el = el.parentElement) {
            if (['auto', 'scroll'].includes(getComputedStyle(el).overflowY)
                    && el.scrollHeight > el.clientHeight + 1) return el;
        }
        return null;
    }""", PANEL).as_element()
    assert scroller is not None, "Long scene settings must scroll inside the inspector"
    panel.evaluate("el => el.scrollIntoView({block:'center',behavior:'instant'})")
    scroller.evaluate("el => { el.scrollTop = 0; }")
    before = anchors(panel)
    scroll_y = page.evaluate("window.scrollY")
    remaining = scroller.evaluate("""el => {
        el.scrollTop = el.scrollHeight;
        return el.scrollHeight - el.clientHeight - el.scrollTop;
    }""")
    assert abs(remaining) <= 1
    after = anchors(panel)
    assert max(abs(a - b) for a, b in zip(before, after)) <= 3, ("Inspector controls scrolled away", before, after)
    assert abs(scroll_y - page.evaluate("window.scrollY")) <= 1, "Reading the last field moved the page"
    # Ink ends with collapsible groups. Their summary is the last reachable control
    # when closed, and expanding one reveals additional sliders below it.
    last = panel.locator(".studio-adjustments :is(summary, input[type=range]:enabled:not(details:not([open]) *), "
                         "select:enabled:not(details:not([open]) *)):visible").last
    hit = """el => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }"""
    # Trial clicks require a stable, hit-testable target and exercise normal
    # scrolling without changing the input's value.
    last.click(trial=True,timeout=5000)
    if last.evaluate("el => el.tagName === 'SUMMARY' && !el.parentElement.open"):
        last.click()
    field = sliders.last
    field.click(trial=True,timeout=5000)
    original = field.input_value()
    field.press("Home" if original != field.get_attribute("min") else "End")
    edited = field.input_value()
    assert edited != original
    expect(reset).to_be_enabled()
    reset.click()
    expect(field).to_have_value(original)
    page.keyboard.press("Control+z")
    expect(field).to_have_value(edited)
    page.keyboard.press("Control+Shift+z")
    expect(field).to_have_value(original)
    expect(reset).to_be_disabled()

    # Tabs must remain operable after the user has scrolled all the way down.
    scroller.evaluate("el => { el.scrollTop = el.scrollHeight; }")
    scene_offset = scroller.evaluate("el => el.scrollTop")
    # Playwright's locator.click/press can scroll a sticky tab toward its original
    # flow position before dispatch. Hit its visible pixels as a user does.
    reveal_on_page(effect_tab)
    assert effect_tab.evaluate(hit), "Effect tab is covered at the end of the scene"
    box = effect_tab.bounding_box()
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    expect(effect_tab).to_have_attribute("aria-expanded", "true")
    expect(scene_tab).to_have_attribute("aria-expanded", "false")
    assert scroller.evaluate("el => el.scrollTop") <= 2, "Short effect scope inherited the scene offset"
    effect_offset = scroller.evaluate("el => { el.scrollTop = 48; return el.scrollTop; }")
    scene_tab.press("Enter")
    expect(scene_tab).to_have_attribute("aria-expanded", "true")
    restored = scroller.evaluate("el => el.scrollTop")
    assert abs(restored - scene_offset) <= 2, ("Lost scene scroll position", scene_offset, restored)
    effect_tab.press("Enter")
    expect(effect_tab).to_have_attribute("aria-expanded", "true")
    assert abs(scroller.evaluate("el => el.scrollTop") - effect_offset) <= 2, "Lost effect scroll position"
    top_tabs = panel.locator(RAIL).get_by_role("tab")
    resource = top_tabs.last
    resource.click()
    expect(resource).to_have_attribute("aria-selected", "true")
    assert abs(verify_edges(page, panel, family) - base_height) <= 1, "Resources resized the inspector"
    top_tabs.first.click()
    expect(panel.locator('[data-parameter-scope="effect"]')).to_be_visible()
    assert abs(height(panel) - base_height) <= 1
    if page.viewport_size["width"] == 1280:
        viewport = page.viewport_size
        page.set_viewport_size({"width": 780, "height": 800})
        verify_edges(page, panel, family)
        page.set_viewport_size(viewport)
        verify_edges(page, panel, family)
        if family == "unity":
            expect(page.locator("#compare, #ref-frame, #context-picker")).to_have_count(0)
    return round(base_height, 1)


def main(base):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
        for width, viewport_height in VIEWPORTS:
            page = browser.new_page(viewport={"width": width, "height": viewport_height},
                                    has_touch=width < 900, is_mobile=width < 900)
            try:
                measurements = {}
                for family, route in ROUTES.items():
                    try:
                        measurements[family] = verify_inspector(page, base, family, route)
                        print(f"{family} {width}x{viewport_height}: {measurements[family]} px", flush=True)
                    except Exception as exc:
                        raise AssertionError(f"{family}, {width}x{viewport_height}: {exc}") from exc
                if width == 360:
                    assert max(measurements.values()) - min(measurements.values()) <= 1, measurements
            finally:
                page.close()
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    main(parser.parse_args().site.rstrip("/") + "/")
