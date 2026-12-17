"""Responsive preview toolbar rows, input switching, shader wake-up and mobile scrubbing."""
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

BASE = os.environ["PROPERTY_BASE_URL"].rstrip("/") + "/"
GEM = "effects/?collection=urp&case=be6e1db7f55e03c49970d1fff643f9c1&lang=zh"
COUNTER = """
const webgl = WebGL2RenderingContext.prototype;
window.draws = 0;
for (const method of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
    const issue = webgl[method];
    webgl[method] = function(...args) {
        if (this.canvas.dataset?.previewRuntime === "studio") draws++;
        return issue.apply(this,args);
    };
}
"""


def capture(page, name):
    if os.environ.get("PREVIEW_EVIDENCE"):
        page.screenshot(path=Path(os.environ["PREVIEW_EVIDENCE"]) / f"{name}.png")


def ready(page, route):
    page.goto(BASE + route, wait_until="domcontentloaded")
    page.wait_for_selector("html[data-preview-ready=true]", state="attached", timeout=60000)
    page.evaluate("""async () => {
        await document.fonts.ready;
        await Promise.allSettled(document.getAnimations().filter(a =>
            a.effect.getTiming().iterations === 1).map(a=>a.finished));
    }""")


def toolbar(page):
    result = page.evaluate("""() => {
        const rect = sel => document.querySelector(sel).getBoundingClientRect();
        const a=rect('.preview-picker-toggle'), b=rect('.preview-utilities');
        return [a.left, a.right, b.left, b.right, innerWidth,
            Math.abs(a.top+a.height/2-b.top-b.height/2),document.documentElement.scrollWidth,
            b.top-a.bottom,a.top,b.bottom,innerHeight];
    }""")
    left, right, start, end, width, dy, scroll, gap, top, bottom, height = result
    assert 0 <= left < right <= width and 0 <= start < end <= width and scroll <= width, result
    assert 0 <= top < bottom <= height, result
    # preview-workspace.css permits wrapping only on the narrowest phones.
    assert (right <= start and dy < 5) or (width <= 360 and 0 <= gap <= 8), result


def check(browser, width, height, theme):
    ctx = browser.new_context(viewport={"width":width,"height":height}, is_mobile=True, has_touch=True,
                              device_scale_factor=1, color_scheme=theme, reduced_motion="reduce")
    ctx.add_init_script(f"localStorage.setItem('gamedev-theme', '{theme}');" + COUNTER)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    try:
        ready(page, GEM)
        expect(page.locator("html")).to_have_attribute("data-theme",theme)
        toolbar(page)
        trigger = page.locator(".preview-picker-toggle")
        grid = page.locator(".preview-picker-grid")
        canvas = page.locator("canvas[data-preview-runtime]")
        expect(canvas).to_have_attribute("data-preview-model","gem")
        capture(page,f"gem-{width}-{theme}")
        trigger.tap()
        expect(grid).to_be_visible()
        box = grid.bounding_box()
        assert box["x"] >= 0 and box["x"]+box["width"] <= width and box["y"]+box["height"] <= height, box
        if width == 320:
            capture(page,"model-picker-320")
        page.keyboard.press("Escape")
        expect(grid).to_be_hidden()
        expect(trigger).to_be_focused()
        trigger.tap()
        grid.locator('[data-preview-model-id="sphere"]').tap()
        expect(canvas).to_have_attribute("data-preview-model","sphere")
        expect(grid).to_be_hidden()
        # Once settled, wait for actual frames, not a wall-clock delay. No
        # additional colour/depth pass should be submitted until another edit.
        page.evaluate("""() => new Promise(resolve=>{
            let frames=0;
            function step(){
                if (++frames===24) draws=0;
                if (frames<40) requestAnimationFrame(step); else resolve();
            }
            step();
        })""")
        assert page.evaluate("draws") == 0
        trigger.tap()
        page.locator(".preview-panel-toggle").tap()
        expect(grid).to_be_hidden()
        expect(page.locator(".preview-floating-inspector")).to_be_visible()
        slider = page.locator("#control-strength")
        slider.scroll_into_view_if_needed()
        box = slider.bounding_box()
        x,y=box["x"],box["y"]+box["height"]/2
        page.mouse.move(x+box["width"]*.7,y)
        page.mouse.down()
        try:
            page.evaluate("draws=0")
            page.mouse.move(x+box["width"]*.21,y)
            page.wait_for_function("draws>0")
            expect(slider).to_be_visible()
            expect(page.locator(".gd-range-value[data-show]")).to_have_text(slider.input_value())
            expect(page.locator(".preview-floating-inspector")).to_have_css("visibility","hidden")
            if width == 375:
                capture(page,"slider-375")
        finally:
            page.mouse.up()
        expect(page.locator(".preview-floating-inspector")).to_have_css("visibility","visible")
        assert abs(slider.bounding_box()["y"]-box["y"]) < 1
        ready(page,"white-balance/?lang=zh")
        toolbar(page)
        expect(canvas).to_have_attribute("data-preview-image-id","game-02")
        if width == 390:
            capture(page,"reference-390")
        trigger.tap()
        expect(grid).to_be_visible()
        if width == 320:
            page.evaluate("""() => Promise.all([...document.querySelectorAll(
                '.post-image-thumb:not([hidden]) img')].map(img=>img.decode()))""")
            capture(page,"image-picker-320")
        grid.locator('[data-image-id="game-01"]').tap()
        expect(grid).to_be_hidden()
        expect(canvas).to_have_attribute("data-preview-image-id","game-01")
        assert 'studio.referenceImage=game-01' in page.url
        assert not errors, errors
        print(f"PASS {width}x{height} {theme} model, idle, slider wake-up and input selection")
    finally:
        ctx.close()


if __name__ == "__main__":
    with sync_playwright() as p, p.chromium.launch(args=["--enable-unsafe-swiftshader"]) as browser:
        for args in [(320,568,"dark"),(375,667,"light"),(390,844,"light")]:
            check(browser,*args)
