"""Dark gallery first paint, interactive hero lifetime and low-power alternatives."""
import os
from playwright.sync_api import expect, sync_playwright

BASE = os.environ["PROPERTY_BASE_URL"].rstrip("/") + "/"
TRACK = """
window.heroActivity = {contexts:0, draws:0};
if (window.disablePortal || window.glOnly)
  Object.defineProperty(navigator, "gpu", {value: undefined});
if (navigator.gpu) {
  const submit = GPUQueue.prototype.submit;
  GPUQueue.prototype.submit = function(...args) {
    if (document.querySelector('.portal-field[data-backend="webgpu"]')) heroActivity.draws++;
    return submit.apply(this,args);
  };
}
const get = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
  if (kind === "webgl2" && this.matches(".portal-field")) {
    heroActivity.contexts++;
    if (window.disablePortal) return null;
  }
  return get.call(this,kind,...args);
};
const draw = WebGL2RenderingContext.prototype.drawArrays;
WebGL2RenderingContext.prototype.drawArrays = function(...args) {
  if (this.canvas.matches(".portal-field")) heroActivity.draws++;
  return draw.apply(this,args);
};
"""


def home(page):
    page.goto(BASE + "?lang=zh", wait_until="domcontentloaded")
    expect(page.locator("#results")).to_have_attribute("aria-busy", "false", timeout=30000)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.evaluate("document.documentElement.dataset.theme !== 'light'")


def stopped(page):
    count = page.evaluate("heroActivity.draws")
    page.wait_for_timeout(220)
    assert page.evaluate("heroActivity.draws") == count


def run():
    with sync_playwright() as p, p.chromium.launch(args=["--enable-unsafe-swiftshader"]) as browser:
        page = browser.new_page(color_scheme="light", viewport={"width": 1440, "height": 900})
        page.add_init_script(TRACK)
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        home(page)
        if not page.locator(".feature").count():
            assert not page.locator('[data-case-id="vfx-portal"]').count()
            return
        page.wait_for_function("heroActivity.draws >= 2")
        page.locator("#ui-motion").click()
        expect(page.locator(".portal-field.is-live")).to_have_count(0)
        stopped(page)
        page.locator("#ui-motion").click()
        expect(page.locator(".portal-field.is-live")).to_have_count(1)
        page.locator(".feature-label").click()
        frame = page.locator('.gallery-preview-frame[data-preview-ready="true"]')
        frame.wait_for(timeout=60000)
        stopped(page)
        preview = page.frame_locator(".gallery-preview-frame")
        expect(preview.locator("#preview-stage")).to_have_attribute("data-ready", "true")
        value = preview.locator("#studio-stageBrightness")
        value.evaluate("""el=>{el.value='0.33';el.dispatchEvent(new Event('input',{bubbles:true}))}""")
        expect(value).to_have_value("0.33")
        page.locator(".gallery-preview-close").click()
        expect(page.locator(".feature")).to_be_focused()
        count = page.evaluate("heroActivity.draws")
        page.wait_for_function("n=>heroActivity.draws>n", arg=count)
        page.keyboard.press("/")
        field = page.locator("#search")
        expect(field).to_be_focused()
        field.fill("vfx-portal")
        expect(page.locator("#results .effect-card")).to_have_count(1)
        assert page.locator(".hero-random").get_attribute("href") == page.locator("#results .effect-open").first.get_attribute("href")
        field.fill("zqxnvjlwbrg9384212")
        expect(page.locator(".hero-random")).to_be_hidden()
        assert not errors, errors
        page.close()

        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.add_init_script("window.glOnly = true;" + TRACK)
        home(page)
        page.wait_for_function("heroActivity.draws >= 2")
        expect(page.locator(".portal-field")).to_have_attribute("data-backend", "webgl2")
        page.close()

        for reduced in (True, False):
            page = browser.new_page(viewport={"width": 360, "height": 790},
                                    reduced_motion="reduce" if reduced else "no-preference")
            page.add_init_script("window.disablePortal=true;" + TRACK)
            home(page)
            page.locator(".portal-still").evaluate("el=>el.decode()")
            if not reduced:
                page.wait_for_function("heroActivity.contexts===1")
            expect(page.locator(".portal-still")).to_have_css("opacity", "1")
            assert page.evaluate("heroActivity.contexts") == (0 if reduced else 1)
            stopped(page)
            page.close()
        print("Gallery hero, pause, modal, focus, random result, no-motion and WebGL fallback passed")


if __name__ == "__main__":
    run()
