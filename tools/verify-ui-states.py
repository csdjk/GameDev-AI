"""Check gallery state, theme changes and first paint in a real browser.

Run against Vite preview or the published site with Playwright Chromium installed:
    python tools/verify-ui-states.py http://localhost:4173/GameDev-AI/
"""
import argparse
from urllib.parse import urljoin

from playwright.sync_api import sync_playwright


def gallery(browser, base, width, scheme):
    context = browser.new_context(viewport={"width": width, "height": 844},
                                  color_scheme=scheme, locale="zh-CN")
    page = context.new_page()
    page.goto(urljoin(base, "?lang=zh#catalog"))
    cards = page.locator("#results > .effect-card")
    cards.first.wait_for()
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
    assert page.evaluate("getComputedStyle(document.documentElement).colorScheme") != scheme
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    assert page.locator('#ui-motion').get_attribute("aria-disabled") == "true"

    page.locator(".gd-links").get_by_role("link", name="术语图鉴").click()
    page.locator("#term-grid a").first.wait_for()
    page.go_back()
    page.wait_for_selector("#results[aria-busy=false]")
    assert field.input_value() == "水"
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
    assert page.evaluate("getComputedStyle(document.documentElement).colorScheme") == scheme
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


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url")
    parser.add_argument("--measure", action="store_true", help="Also measure the populated gallery over 3 fresh runs")
    args = parser.parse_args()
    base_url = args.url.rstrip("/") + "/"
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch()
        for viewport, scheme in [(390, "light"), (1440, "dark")]:
            gallery(chromium, base_url, viewport, scheme)
            slow_entry(chromium, base_url, scheme)
            print(f"{viewport}px {scheme}: first paint, filters, card identity, motion and history passed")
        if args.measure:
            for _ in range(3):
                measure(chromium, base_url)
        chromium.close()
