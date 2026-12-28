"""Exercise gallery navigation with delayed or unavailable indexes using Playwright.

    python tools/verify-catalog-browsing.py http://localhost:5173/GameDev-AI/
"""
import argparse
import asyncio
from urllib.parse import parse_qs, urlsplit

from playwright.async_api import async_playwright, expect


async def browse_with_slow_indexes(browser, site, width, lang):
    context = await browser.new_context(viewport={"width": width, "height": 760}, has_touch=width < 600)
    page = await context.new_page()
    unity_ready, urp_ready = asyncio.Event(), asyncio.Event()

    async def delay_unity(route):
        await unity_ready.wait()
        await route.continue_()

    async def delay_urp(route):
        await urp_ready.wait()
        await route.continue_()

    try:
        await page.route("**/unity-cards.json", delay_unity)
        await page.route("**/urp-index.json", delay_urp)
        await page.goto(site + "?lang=" + lang + "#catalog", wait_until="domcontentloaded")
        results = page.locator("#results")
        await expect(results.locator('[data-collection="skills"]').first).to_be_visible()
        await expect(results).to_have_attribute("aria-busy", "true")
        await expect(page.locator("#skill-filter")).to_be_enabled()

        await page.keyboard.press("/")
        field = page.locator("#search")
        await expect(field).to_be_focused()
        await field.fill("no-such-effect-12345")
        assert await results.locator(".empty").count() == 0, "A pending index may still contain matches"
        await page.keyboard.press("Escape")
        await expect(field).to_have_value("")
        await field.fill("HBAO")
        urp_ready.set()
        card = results.locator('[data-collection="urp"]').first
        await expect(card).to_be_visible()
        await expect(results).to_have_attribute("aria-busy", "true")
        tag = card.locator(".card-tag").first
        tag_id = await tag.get_attribute("data-tag")
        await tag.click()
        assert tag_id in parse_qs(urlsplit(page.url).query)["tag"]
        unity_ready.set()
        await expect(results).to_have_attribute("aria-busy", "false")
        await expect(page.locator("#selected-tags button")).to_be_focused()
        await page.go_back(wait_until="domcontentloaded")
        await expect(page.locator("#selected-tags button")).to_have_count(0)
        await expect(field).to_have_value("HBAO")

        link = card.locator(".effect-open")
        href = await link.get_attribute("href")
        await link.focus()
        scroll_before = await page.evaluate("scrollY")
        await link.press("Enter")
        await page.wait_for_url("**/effects/**", wait_until="domcontentloaded")
        await page.locator("a.back").first.click()
        await expect(results).to_have_attribute("aria-busy", "false")
        await expect(link).to_be_focused()
        assert await link.get_attribute("href") == href
        assert abs(await page.evaluate("scrollY") - scroll_before) <= 2
        assert await page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}px {lang}: progressive results, search, tag history and card return passed", flush=True)
    finally:
        unity_ready.set()
        urp_ready.set()
        await context.close()


async def append_cards_on_scroll(browser, site, width, lang):
    page = await browser.new_page(viewport={"width": width, "height": 760}, reduced_motion="reduce")
    try:
        await page.goto(site + "?lang=" + lang + "#catalog", wait_until="domcontentloaded")
        results = page.locator("#results")
        await expect(results).to_have_attribute("aria-busy", "false")
        cards = results.locator(".effect-card")
        await expect(cards).to_have_count(24)
        first = await cards.first.element_handle()
        history_length = await page.evaluate("history.length")
        for count in (48, 72):
            await cards.last.scroll_into_view_if_needed()
            await expect(cards).to_have_count(count)
            assert await first.evaluate("el => el.isConnected")
            assert parse_qs(urlsplit(page.url).query)["shown"] == [str(count)]
            assert await page.evaluate("history.length") == history_length

        # A collapse is intentional even if the old end of the list was visible.
        await page.locator("#fewer-cases").click()
        await expect(cards).to_have_count(24)
        await expect(page.locator("#catalog-title")).to_be_focused()
        await cards.last.scroll_into_view_if_needed()
        await expect(cards).to_have_count(48)
        print(f"{width}px {lang}: automatic batches, collapse and continued scrolling passed", flush=True)
    finally:
        await page.close()


async def retry_missing_source(browser, site):
    page = await browser.new_page()
    unity_requests = urp_requests = 0

    async def fail_first_unity(route):
        nonlocal unity_requests
        unity_requests += 1
        if unity_requests == 1:
            await route.fulfill(status=503, body="")
        else:
            await route.continue_()

    async def count_urp(route):
        nonlocal urp_requests
        urp_requests += 1
        await route.continue_()

    try:
        await page.route("**/unity-cards.json", fail_first_unity)
        await page.route("**/urp-index.json", count_urp)
        await page.goto(site + "?lang=en&q=HBAO", wait_until="domcontentloaded")
        error = page.locator("#collection-error")
        await expect(error).to_be_visible()
        await expect(page.locator("#results .effect-open").first).to_be_visible()
        await error.get_by_role("button").click()
        await expect(error).to_be_hidden()
        await expect(page.locator("#results")).to_have_attribute("aria-busy", "false")
        await expect(page.locator("#search")).to_have_value("HBAO")
        assert (unity_requests, urp_requests) == (2, 1)
        print("Partial failure and single-source retry passed", flush=True)
    finally:
        await page.close()


async def verify_glossary_return(browser, site):
    page = await browser.new_page()
    try:
        await page.goto(site + "terms/?lang=en&q=HBAO")
        term = page.locator(".term-card").filter(has_text="Ambient Occlusion").first
        await term.focus()
        await term.press("Enter")
        await expect(page.locator(".term-demos .effect-open").first).to_be_visible()
        await page.locator("a.back").click()
        await expect(term).to_be_focused()
        await expect(page.locator("#search")).to_have_value("HBAO")
        print("Glossary technique aliases and keyboard return passed", flush=True)
    finally:
        await page.close()


async def verify_community_return(browser, site):
    page = await browser.new_page()
    try:
        await page.goto(site + "community/?lang=en&q=HBAO")
        await expect(page.locator("#results")).to_have_attribute("aria-busy", "false")
        assert urlsplit(page.url).path == urlsplit(site).path
        await expect(page.locator("#search")).to_have_value("HBAO")
        assert "community" not in parse_qs(urlsplit(page.url).query).get("tag", [])
        await page.goto(site + "?lang=en&shown=3000&tag=community")
        await expect(page.locator("#results")).to_have_attribute("aria-busy", "false")
        assert "community" not in parse_qs(urlsplit(page.url).query).get("tag", [])
        await expect(page.locator('[data-tag="community"], #tag-filter option[value="community"]')).to_have_count(0)
        await expect(page.locator('.gd-links a[href*="/contribute/"]')).to_have_count(1)
        submitted = page.locator('#results [data-collection="community"]')
        if await submitted.count():
            slug = await submitted.first.get_attribute("data-case-id")
            search = "community:" + slug
            await page.locator("#search").fill(search)
            await expect(page.locator("#results article")).to_have_count(1)
            card = submitted.locator(".effect-open")
            original = page.url
            await card.focus()
            await card.press("Enter")
            await expect(page.locator(".case-detail")).to_be_visible()
            await page.locator("main > a.back-link").click()
            await expect(card).to_be_focused()
            await expect(page.locator("#search")).to_have_value(search)
            assert page.url == original
        print("Contribution navigation passed", flush=True)
    finally:
        await page.close()


async def run(site):
    async with async_playwright() as playwright:
        async with await playwright.chromium.launch(args=["--disable-back-forward-cache", "--enable-unsafe-swiftshader"]) as browser:
            await verify_community_return(browser, site)
            for width, lang in [(1100, "zh"), (360, "en")]:
                await browse_with_slow_indexes(browser, site, width, lang)
                await append_cards_on_scroll(browser, site, width, lang)
            await retry_missing_source(browser, site)
            await verify_glossary_return(browser, site)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", help="Gallery base URL")
    asyncio.run(run(parser.parse_args().site.rstrip("/") + "/"))
