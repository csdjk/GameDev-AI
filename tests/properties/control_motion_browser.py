"""Browser checks for spring retargeting, card-to-dialog geometry and numeric feedback."""
import os
from playwright.sync_api import expect, sync_playwright

BASE = os.environ["PROPERTY_BASE_URL"].rstrip("/") + "/"

def check_motion(page):
    page.goto(BASE + "?lang=zh", wait_until="domcontentloaded")
    page.wait_for_selector("#results[aria-busy=false] .effect-card", timeout=45000)
    nav = page.locator("nav.gd-links")
    targets = nav.locator("a")
    targets.nth(1).hover()
    targets.last.hover()
    targets.nth(1).hover()
    # Do not assume any particular monitor refresh rate. Verify the final
    # target including its width after several changes of direction.
    page.wait_for_function("""() => {
      const rail = document.querySelector('nav.gd-links');
      const link = rail.querySelectorAll('a')[1];
      return Math.abs(parseFloat(rail.style.getPropertyValue('--rail-x')) - link.offsetLeft) < .1 &&
        Math.abs(parseFloat(rail.style.getPropertyValue('--rail-w')) - link.offsetWidth) < .1;
    }""", timeout=8000)
    page.mouse.move(2, 100)
    expect(nav).not_to_have_attribute("data-tracking", "true")

    card = page.locator("#results .effect-card").first
    thumb = card.locator(".thumb")
    thumb.hover(position={"x": 32, "y": 36})
    page.wait_for_function("""()=>document.querySelector('#results .effect-card').style.getPropertyValue('--tilt-y').startsWith('-')""")
    # Freeze the entrance at well-defined points instead of sampling a
    # wall-clock delay that depends on shader compilation and IO.
    widths = card.evaluate("""el=>{
      const source = el.querySelector('.thumb').getBoundingClientRect().width;
      el.querySelector('.effect-open').click();
      const dialog = document.querySelector('.gallery-preview-dialog[open]');
      const a = dialog.getAnimations().find(a=>a.animationName==='preview-arrive');
      a.pause();
      const samples = [0,.24,1].map(f=>{
        a.currentTime = f*a.effect.getTiming().duration;
        const m = new DOMMatrix(getComputedStyle(dialog).transform);
        return dialog.offsetWidth * m.a;
      });
      a.finish();
      return [source,...samples];
    }""")
    source, start, middle, end = widths
    assert start < middle < end and abs(start-source) < source*.18, widths
    page.locator(".gallery-preview-close").click()
    expect(page.locator(".gallery-preview-dialog")).to_be_hidden()
    expect(card.locator(".effect-open")).to_be_focused()
    page.emulate_media(reduced_motion="reduce")
    targets.nth(1).hover()
    expect(nav).not_to_have_attribute("data-tracking", "true")
    expect(page.locator(".portal-field.is-live")).to_have_count(0)
    page.emulate_media(reduced_motion="no-preference")

def check_range(page):
    page.goto(BASE + "vfx-portal/?lang=zh&paused=1", wait_until="domcontentloaded")
    page.wait_for_selector("#preview-stage[data-ready=true]", timeout=70000)
    page.locator(".preview-panel-toggle").click()
    slider = page.locator(".parameter-slider-row input[type=range]:visible").first
    slider.hover()
    rect = slider.bounding_box()
    page.mouse.down()
    page.mouse.move(rect["x"] + rect["width"]*.72,rect["y"] + rect["height"]/2)
    value = page.locator(".gd-range-value[data-show]")
    expect(value).to_have_text(slider.input_value())
    # Dragging can pause while comparing the result. The keyboard timeout
    # must never dismiss a held pointer's readout.
    page.wait_for_timeout(1350)
    expect(value).to_be_visible()
    page.mouse.up()
    expect(value).to_have_count(0)
    # Observe the transient readout in the trusted keyboard input event.
    # Software rendering may block the next browser round trip past its expiry.
    slider.evaluate("""slider => window.addEventListener('input', event => {
        if (event.target === slider && event.isTrusted)
            window.keyboardReadout = document.querySelector('.gd-range-value[data-show]')?.textContent;
    }, {once:true})""")
    slider.press("Home")
    assert page.evaluate("window.keyboardReadout") == slider.input_value()

if __name__ == "__main__":
    with sync_playwright() as pw, pw.chromium.launch(args=["--enable-unsafe-swiftshader"]) as browser:
        page = browser.new_page(viewport={"width":1440,"height":900},reduced_motion="no-preference")
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        check_motion(page)
        print("PASS tabs, card tilt, preview geometry, focus and reduced motion", flush=True)
        check_range(page)
        assert not errors, errors
        print("PASS pointer and keyboard range feedback",flush=True)
