"""Check gallery state, theme changes and first paint in a real browser.

Run against Vite preview or the published site with Playwright Chromium installed:
    python tools/verify-ui-states.py http://localhost:4173/GameDev-AI/
"""
import argparse
from urllib.parse import urljoin

from playwright.sync_api import sync_playwright


def check_gallery_surfaces(page):
    # Test the visible surfaces only. Icons and keyboard focus indicators still need strokes.
    frames = page.locator(
        ".gd-header, .gd-nav-marker, .feature, .finder, #filters, #filters button, "
        ".library-facets select, .effect-card, .thumb, .card-tag, .foot"
    ).evaluate_all("""elements => elements.filter(el => {
        const style = getComputedStyle(el);
        return el.getClientRects().length && ['Top', 'Right', 'Bottom', 'Left'].some(side =>
            parseFloat(style['border' + side + 'Width']) &&
            style['border' + side + 'Color'] !== 'rgba(0, 0, 0, 0)');
    }).map(el => el.id || el.className || el.tagName)""")
    assert not frames, frames[:5]
    page.keyboard.press("/")
    assert page.locator("#search").evaluate("el => el === document.activeElement")
    assert page.locator(".finder").evaluate("el => getComputedStyle(el).outlineStyle !== 'none'")
    page.keyboard.press("Tab")


def gallery(browser, base, width, scheme):
    context = browser.new_context(viewport={"width": width, "height": 844},
                                  color_scheme=scheme, locale="zh-CN")
    page = context.new_page()
    page.goto(urljoin(base, "?lang=zh#catalog"))
    cards = page.locator("#results > .effect-card")
    # The initial Skill-only batch is replaced as the full catalog arrives.
    page.locator("#results[aria-busy=false]").wait_for()
    cards.first.wait_for()
    check_gallery_surfaces(page)
    initial = cards.count()
    first = cards.first.element_handle()
    page.locator("#more-cases").click()
    assert cards.count() > initial and first.evaluate("card => card.isConnected")
    page.locator("#fewer-cases").click()
    assert cards.count() == initial and first.evaluate("card => card.isConnected")

    title = cards.first.locator(".effect-open")
    assert title.locator("h3").inner_text() and title.locator("[lang=en]").inner_text()
    assert cards.first.locator("p, .case-origin, .card-meta").count() == 0
    first_tag = cards.first.locator(".card-tag").first
    tag = first_tag.get_attribute("data-tag")
    first_tag.click()
    assert page.locator("#selected-tags button").count() == 1
    assert page.evaluate("new URLSearchParams(location.search).getAll('tag')") == [tag]
    additional = page.locator("#tag-filter option").nth(1).get_attribute("value")
    page.locator("#tag-filter").select_option(additional)
    assert page.evaluate("new URLSearchParams(location.search).getAll('tag')") == [tag, additional]
    assert page.locator("#selected-tags button").count() == 2 and cards.count() > 0
    page.go_back()
    assert page.locator("#selected-tags button").count() == 1
    page.locator("#selected-tags button").click()
    assert page.locator("#selected-tags button").count() == 0
    assert page.locator("#collection, #kind-filter, #format-field").count() == 0
    skill = page.get_by_role("checkbox", name="有 Skill")
    skill.focus()
    skill.press("Space")
    assert skill.is_checked() and cards.count() > 0
    assert page.evaluate("new URLSearchParams(location.search).get('skill')") == "1"
    # Skill availability also includes packages attached to a canonical effect.
    assert cards.locator("xpath=self::*[@data-collection!='skills']").count() > 0
    skill_tag = cards.first.locator(".card-tag").first
    skill_tag.click()
    assert skill.is_checked() and page.locator("#selected-tags button").count() == 1
    page.reload()
    page.wait_for_selector("#results[aria-busy=false]")
    assert skill.is_checked() and cards.count() > 0
    page.locator("#clear-browse").click()
    assert not skill.is_checked() and page.locator("#selected-tags button").count() == 0
    material = page.locator('#filters button[data-tag="material"]')
    material.click()
    assert material.get_attribute("aria-pressed") == "true"
    material.click()
    assert material.get_attribute("aria-pressed") == "false"

    field = page.locator("#search")
    field.fill("水")
    page.wait_for_function("new URLSearchParams(location.search).get('q') === '水'")
    page.emulate_media(reduced_motion="reduce", color_scheme="light" if scheme == "dark" else "dark")
    page.wait_for_function("document.documentElement.dataset.uiMotion === 'off'")
    assert field.input_value() == "水"
    assert page.evaluate("getComputedStyle(document.documentElement).colorScheme") == "dark"
    page.locator(".gd-theme").click()
    assert page.evaluate("getComputedStyle(document.documentElement).colorScheme") == "light"
    assert page.evaluate("localStorage.getItem('gamedev-theme')") == "light"
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    assert page.locator('#ui-motion').get_attribute("aria-disabled") == "true"

    page.locator(".gd-links").get_by_role("link", name="术语图鉴").click()
    page.locator("#term-grid a").first.wait_for()
    page.go_back()
    page.wait_for_selector("#results[aria-busy=false]")
    assert field.input_value() == "水"

    page.goto(urljoin(base, "?lang=zh&collection=urp&kind=scene&group=HBAO#catalog"))
    page.wait_for_selector("#results[aria-busy=false] .effect-card")
    assert page.locator('#selected-tags [data-tag="urp"]').count() == 1
    assert cards.count() == cards.locator("xpath=self::*[@data-kind='scene' and @data-collection='urp']").count()
    page.locator('#selected-tags [data-group="HBAO"]').click()
    page.locator('#selected-tags [data-kind="scene"]').click()
    assert page.locator("#selected-tags button").count() == 1
    assert page.evaluate("new URLSearchParams(location.search).getAll('tag')") == ["urp"]
    context.close()


def slow_entry(browser, base, scheme):
    context = browser.new_context(color_scheme=scheme, locale="zh-CN")
    page = context.new_page()
    # Keep the HTML and CSS; delay route modules indefinitely by fulfilling empty JS.
    page.route("**/*", lambda route: route.fulfill(status=200, content_type="text/javascript", body="")
               if route.request.resource_type == "script" else route.continue_())
    page.goto(urljoin(base, "terms/?lang=zh"), wait_until="domcontentloaded")
    shell = page.locator("[data-site-start]")
    assert shell.locator("a[aria-current]").inner_text() == "术语图鉴"
    logo = shell.locator(".gd-mark")
    assert logo.evaluate("async image => { await image.decode(); return image.naturalWidth > 0; }")
    assert page.evaluate("getComputedStyle(document.documentElement).colorScheme") == "dark"
    assert page.locator("dialog[open]").count() == 0
    context.close()


def measure(browser, base):
    """Report samples without making CI depend on a particular refresh rate or CPU."""
    context = browser.new_context(viewport={"width": 1280, "height": 860}, color_scheme="dark")
    page = context.new_page()
    page.goto(urljoin(base, "?lang=zh#catalog"))
    page.wait_for_selector("#results[aria-busy=false] .effect-card")
    metrics = page.evaluate("""async () => {
      const next = () => new Promise(requestAnimationFrame);
      const frames = [], append = [];
      let previous = await next(), sampling = true;
      function sample(time) {
        frames.push(time - previous);
        previous = time;
        if (sampling) requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
      const more = document.getElementById("more-cases");
      for (let i = 0; i < 18 && !more.hidden; i++) {
        const start = performance.now();
        more.click();
        append.push(performance.now() - start);
        await next(); await next();
      }
      for (let i = 0; i < 100; i++) {
        scrollTo(0, 500 + i * 110);
        await next();
      }
      sampling = false;
      const percentile = (values, fraction) => {
        const sorted = [...values].sort((a,b) => a - b);
        return sorted.length ? +sorted[Math.ceil(fraction * sorted.length) - 1].toFixed(1) : null;
      };
      return {
        cards: document.querySelectorAll("#results .effect-card").length,
        appendMedianMs: percentile(append, .5), frameP95Ms: percentile(frames, .95),
        frames: frames.length, framesOver50Ms: frames.filter(ms => ms > 50).length
      };
    }""")
    context.close()
    print(metrics)


def public_manager_access(browser, base):
    """A guest following a saved management link cannot enumerate unlisted cards."""
    with browser.new_context(locale="zh-CN") as context:
        page = context.new_page()
        admin_requests = []
        page.on("request", lambda request: admin_requests.append(request.url)
                if "/__admin/" in request.url else None)
        page.goto(urljoin(base, "?lang=zh"), wait_until="domcontentloaded")
        page.locator("#results[aria-busy=false]").wait_for()
        assert page.locator('a[href*="/admin/"]').count() == 0
        page.goto(urljoin(base, "admin/?lang=zh&focus=skills:noise-dissolve"),
                  wait_until="domcontentloaded")
        page.get_by_role("status").filter(has_text="本地开发服务").wait_for()
        assert page.locator("#rows, #visibility, [data-edit], #save-local").count() == 0
        assert not admin_requests, admin_requests


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url")
    parser.add_argument("--measure", action="store_true", help="Also measure the populated gallery over 3 fresh runs")
    parser.add_argument("--public", action="store_true", help="Also verify visitor access on a production build")
    args = parser.parse_args()
    base_url = args.url.rstrip("/") + "/"
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch()
        if args.public:
            public_manager_access(chromium, base_url)
            print("Guest navigation and direct management links passed")
        for viewport, scheme in [(390, "light"), (1440, "dark")]:
            gallery(chromium, base_url, viewport, scheme)
            slow_entry(chromium, base_url, scheme)
            print(f"{viewport}px {scheme}: first paint, filters, card identity, motion and history passed")
        if args.measure:
            for _ in range(3):
                measure(chromium, base_url)
        chromium.close()
