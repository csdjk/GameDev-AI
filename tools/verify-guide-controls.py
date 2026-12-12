"""Verify that opening a guide keeps the running preview and its editor state intact."""
import argparse
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright

HBAO = "effects/?collection=urp&case=63196961dad9e694f855ee7003ae6361&lang=zh&paused=1"
BRUSH = "effects/?collection=unity&case=dc76b4f66844baf45a033ed41991b96f&lang=zh&t=0.42"
VIGNETTE = "vignette/?lang=zh&paused=1"
INK = "ink-slash/?lang=zh&t=0.42"


def open_guide(page):
    trigger = page.locator("button.learning-trigger")
    expect(trigger).to_have_text("")
    expect(trigger.locator("svg")).to_be_visible()
    name = trigger.get_attribute("aria-label")
    assert name and name.strip(), "The information icon needs an accessible name"
    expect(trigger).to_have_accessible_name(name)
    trigger.click()
    guide = page.locator("dialog.learning-reader[open]")
    expect(guide.locator('[data-reading="use"]')).to_be_visible()
    expect(trigger).to_have_attribute("aria-expanded", "true")
    assert not guide.evaluate("el => el.matches(':modal')"), "The guide must allow background input"
    expect(guide.locator(".learning-technical[open] [data-reading=principle]")).to_be_visible()
    expect(guide.locator(".learning-close")).to_be_focused()
    guide.evaluate("el => Promise.allSettled(el.getAnimations().map(a => a.finished))")
    assert guide.evaluate("""el => {
        const r = el.getBoundingClientRect();
        return Math.min(r.left, innerWidth-r.right, r.top, innerHeight-r.bottom) >= -1;
    }"""), ("Guide outside viewport", guide.bounding_box())
    return guide


def check_drag(page, guide):
    handle = guide.locator(".learning-reader-head")
    box, initial = handle.bounding_box(), guide.bounding_box()
    w, h = page.viewport_size["width"], page.viewport_size["height"]
    x, y = box["x"] + box["width"] / 3, box["y"] + box["height"] / 2
    dx = 100 if w - initial["x"] - initial["width"] > initial["x"] else -100
    dy = 100 if h - initial["y"] - initial["height"] > initial["y"] else -100
    if page.evaluate("matchMedia('(pointer:coarse)').matches"):
        # Playwright's touchscreen.tap does not model the pointermove events of a drag.
        session = page.context.new_cdp_session(page)
        try:
            def touch(kind, points):
                session.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})
            touch("touchStart", [{"x": x, "y": y}])
            for i in range(1, 9):
                touch("touchMove", [{"x": x + dx*i/8, "y": y + dy*i/8}])
            touch("touchEnd", [])
        finally:
            session.detach()
    else:
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x+dx, y+dy, steps=8)
        page.mouse.up()
    handle.evaluate("el => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    moved = guide.bounding_box()
    assert max(abs(moved[k]-initial[k]) for k in ("x", "y")) > 5, ("Guide did not move", initial, moved)
    assert moved["x"] >= -1 and moved["x"]+moved["width"] <= w+1, moved
    assert moved["y"] >= -1 and moved["y"]+moved["height"] <= h+1, moved


def check_preview_chrome(page):
    utilities = page.locator(".preview-workspace .preview-utilities")
    trigger = utilities.locator("button.learning-trigger")
    expect(trigger).to_be_visible()
    toggle = utilities.locator(".preview-panel-toggle")
    expect(toggle).to_be_visible()
    button_box, toggle_box = trigger.bounding_box(), toggle.bounding_box()
    assert abs(toggle_box["y"] - button_box["y"]) < 2, ("Guide should share the settings row", button_box, toggle_box)
    toolbar = page.locator(".stage-bar, .viewer-bar, .ink-preview-panel .controls").first
    canvas = page.locator("#demo-canvas, #live-frame canvas, .ink-preview-panel canvas").first
    canvas.scroll_into_view_if_needed()
    box = canvas.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    if page.evaluate("matchMedia('(pointer:coarse)').matches"):
        page.touchscreen.tap(x, y)
    else:
        page.mouse.move(x, y)
    expect(page.locator('[data-hud-visible="true"]')).to_have_count(1)
    action = toolbar.locator("button:visible:enabled").first
    expect(action).to_be_visible()
    action.scroll_into_view_if_needed()
    state = action.evaluate("""button => {
        const toolbar = button.closest('.stage-bar, .viewer-bar, .controls');
        const canvas = document.querySelector('#demo-canvas, #live-frame canvas, .ink-preview-panel canvas');
        const frame = canvas.getBoundingClientRect();
        const control = button.getBoundingClientRect();
        const y = control.top + control.height / 2;
        const style = getComputedStyle(toolbar);
        const hits = [];
        for (let x = frame.left + 6; x < frame.right - 6; x += 5) hits.push(document.elementFromPoint(x, y));
        return {
            inside: control.left >= frame.left && control.right <= frame.right &&
                    control.top >= frame.top && control.bottom <= frame.bottom,
            clickable: button.contains(document.elementFromPoint(control.left + control.width / 2, y)),
            reachesCanvas: hits.includes(canvas),
            intercepted: hits.some(hit => toolbar.contains(hit) && !hit?.closest('button, input, select, label, a')),
            background: style.backgroundColor, image: style.backgroundImage,
        };
    }""")
    assert state["inside"] and state["clickable"], ("Playback button must be usable over the preview", state)
    assert state["reachesCanvas"] and not state["intercepted"], ("Overlay swallowed empty-space input", state)
    assert state["background"] == "rgba(0, 0, 0, 0)" and state["image"] == "none", ("Toolbar has a backplate", state)


def check_workbench(page, site, route, field_selector):
    page.goto(urljoin(site, route), wait_until="domcontentloaded")
    panel = page.locator(".preview-inspector")
    target = page.locator(field_selector).first
    expect(target).to_be_attached(timeout=60000)
    # Pick the configuration a Chinese-speaking developer with English parameter labels sees.
    expect(panel.locator(".parameter-language")).to_have_attribute("data-current", "en")
    check_preview_chrome(page)
    page.locator(".preview-panel-toggle").click()
    expect(panel).to_be_visible()
    value = target.input_value()
    rail = panel.locator(".tab-strip, .inspector-tabs, .ink-tabs")
    resources = rail.get_by_role("tab").last
    resources.click()
    expect(resources).to_have_attribute("aria-selected", "true")
    pane = page.locator("#" + resources.get_attribute("aria-controls"))
    pos = pane.evaluate("el => {el.scrollTop=85;return el.scrollTop}")
    stage = page.locator("#preview-stage canvas, #stage canvas").first
    expect(stage).to_be_visible(timeout=60000)
    stage.evaluate("el=>{window.originalGuideCanvas=el}")
    def geometry():
        return stage.evaluate("el=>{const r=el.getBoundingClientRect();return [r.x+scrollX,r.y+scrollY,r.width,r.height]}")
    initial = geometry()
    guide = open_guide(page)
    assert max(abs(a-b) for a,b in zip(initial, geometry())) <= 2, "Guide moved the canvas"
    expect(resources).to_have_attribute("aria-selected", "true")
    check_drag(page, guide)
    guide.locator(".learning-close").click()
    expect(page.locator(".learning-trigger")).to_be_focused()
    expect(resources).to_have_attribute("aria-selected", "true")
    assert abs(pane.evaluate("el=>el.scrollTop") - pos) <= 1
    assert stage.evaluate("el=>window.originalGuideCanvas===el")
    assert target.input_value() == value

    guide = open_guide(page)
    keys = target.evaluate("el=>[el.id,el.dataset.parameter,el.dataset.key].filter(Boolean)")
    jumps = guide.locator(".learning-jump")
    matches = [button for button in jumps.all() if button.get_attribute("data-key") in keys]
    assert matches, (route, keys, jumps.all_text_contents())
    matches[0].click()
    expect(target).to_be_visible()
    expect(target).to_be_focused()
    expect(target).to_have_value(value)
    if page.viewport_size["width"] >= 1200:
        expect(guide).to_be_visible()
        assert target.evaluate("""el => {
            const rect = el.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.x+rect.width/2, rect.y+rect.height/2);
            return hit && !hit.closest(".learning-reader");
        }"""), "The guide covered the linked field"
    else:
        expect(guide).to_have_count(0)
    target.press("End" if value == target.get_attribute("min") else "Home")
    assert target.input_value() != value
    target.press("Control+z")
    expect(target).to_have_value(value)
    print(page.viewport_size["width"], route.split("?")[0], target.get_attribute("id") or field_selector, flush=True)


def check_glossary(page, base):
    page.goto(urljoin(base, "terms/jump-input-buffer/?lang=en"))
    definition = page.locator(".term-definition").inner_text()
    trigger = page.locator(".learning-trigger")
    expect(trigger).to_have_accessible_name("Term guide")
    max_page_scroll = page.evaluate("document.scrollingElement.scrollHeight - innerHeight")
    guide = open_guide(page)
    expect(guide.locator('[data-reading="comparison"]')).to_contain_text("Coyote time")
    assert definition not in guide.inner_text()
    expect(guide.locator('[data-reading="try"]')).to_have_count(0)
    # A floating reader allows the page to scroll, receive focus and accept clicks.
    point = (2, page.viewport_size["height"] / 2)
    assert guide.evaluate("(el, p) => !el.contains(document.elementFromPoint(...p))", point)
    if page.evaluate("matchMedia('(pointer:coarse)').matches"):
        page.touchscreen.tap(*point)
    else:
        start_y = page.evaluate("scrollY")
        assert max_page_scroll > 8
        page.mouse.move(*point)
        page.mouse.wheel(0, 160 if max_page_scroll - start_y > 8 else -160)
        page.wait_for_function("start => Math.abs(scrollY - start) > 2", arg=start_y, timeout=3000)
        page.mouse.click(*point)
    expect(guide).to_be_visible()
    trigger.focus()
    expect(trigger).to_be_focused()
    trigger.press("Enter")
    expect(guide).to_have_count(0)
    trigger.press("Enter")
    expect(guide.locator(".learning-close")).to_be_focused()
    page.keyboard.press("Escape")
    expect(guide).to_have_count(0)
    expect(trigger).to_be_focused()
    expect(page.locator("#term-lab")).to_be_visible()
    expect(page.locator(".try-panel")).to_be_visible()


def run(base):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--enable-gpu", "--enable-unsafe-swiftshader"])
        for width, height in [(1280, 800), (390, 800)]:
            ctx = browser.new_context(viewport={"width": width, "height": height},
                                      color_scheme="dark" if width >= 600 else "light",
                                      is_mobile=width < 600, has_touch=width < 600)
            ctx.add_init_script("localStorage.setItem('gamedev.parameterLanguage','en')")
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            for route, field in ((HBAO,"#control-radius"), (VIGNETTE,"#control-amount"), (BRUSH,"#brush-radius")):
                check_workbench(page, base, route, field)
            check_glossary(page, base)
            page.goto(urljoin(base, INK))
            expect(page.locator("#studio-contrast")).to_be_attached(timeout=60000)
            check_preview_chrome(page)
            guide = open_guide(page)
            expect(guide.locator('[data-reading="principle"]')).to_be_visible()
            page.keyboard.press("Escape")
            expect(guide).to_have_count(0)
            expect(page.locator(".preview-utilities .learning-trigger")).to_be_focused()
            if width >= 600:
                with page.expect_navigation(wait_until="domcontentloaded"):
                    page.locator("#lang").select_option("en")
                expect(page.locator("#lang")).to_have_value("en")
                expect(page.locator("#studio-contrast")).to_be_attached(timeout=60000)
                guide = open_guide(page)
                expect(guide).to_have_attribute("lang", "en")
                guide.get_by_role("button", name="Close guide").click()
            assert not errors, errors
            ctx.close()
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    run(parser.parse_args().site.rstrip("/") + "/")
