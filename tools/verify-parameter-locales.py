"""Verify all parameter locales without changing preview state or technical values.

Run against a development server, e.g.
    python tools/verify-parameter-locales.py http://localhost:4900/GameDev-AI/
"""
import argparse
import asyncio
from urllib.parse import urljoin

from playwright.async_api import async_playwright, expect

LOCALES = ["en", "zh", "ja", "ko", "fr", "de", "es", "pt-BR", "pl", "ru", "sv", "fi"]
ROUTE = "effects/?collection=unity&case=c0a98ebe50e106b4b80c9f737e91af2d&t=0.42&lang=en"
FIELDS = "#effect-parameters input, #effect-parameters select, #preview-scene-parameters input, #preview-scene-parameters select"


async def verify(base):
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"])
        context = await browser.new_context(viewport={"width": 1200, "height": 820})
        page = await context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        await page.goto(urljoin(base, ROUTE), wait_until="domcontentloaded")
        await page.locator("#stage[data-ready=true] canvas").first.wait_for(timeout=60000)
        language = page.locator(".parameter-language")
        await expect(language).to_have_attribute("data-current", "en")
        assert await language.locator("option").evaluate_all("options => options.map(option => option.value)") == ["auto"] + LOCALES

        number = page.locator("#properties .number-entry").first
        await expect(number).to_be_visible()
        slider = number.locator("..").locator("[type=range]")
        minimum = float(await slider.get_attribute("min"))
        maximum = float(await slider.get_attribute("max"))
        await number.fill(str(minimum + (maximum - minimum) * 0.37))
        await number.press("Enter")
        await page.evaluate("""selector => {
            const nodes = [...document.querySelectorAll(selector)];
            window.localeSnapshot = {
                nodes, values: nodes.map(node => [node.value, node.checked]),
                options: nodes.filter(node => node.tagName === 'SELECT').map(node => [...node.options].map(option => option.value)),
                canvas: document.querySelector('#stage canvas'),
                href: location.href,
            };
        }""", FIELDS)

        # Locales load asynchronously. A later choice must win even when an earlier pack is slower.
        async def slow_japanese(route):
            await asyncio.sleep(0.35)
            await route.continue_()
        await page.route("**/locales/messages/ja.json*", slow_japanese)
        await page.route("**/assets/ja-*.js", slow_japanese)
        await language.select_option("ja")
        await language.select_option("de")
        await expect(language).to_have_attribute("data-current", "de", timeout=30000)
        await page.wait_for_function("""async () => {
            await new Promise(resolve => setTimeout(resolve, 500));
            return document.querySelector('.parameter-language').dataset.current === 'de';
        }""")
        await page.unroute("**/locales/messages/ja.json*", slow_japanese)
        await page.unroute("**/assets/ja-*.js", slow_japanese)

        for width in (1200, 360):
            await page.set_viewport_size({"width": width, "height": 820})
            for locale in LOCALES:
                await language.select_option(locale)
                await expect(language).to_have_attribute("data-current", locale, timeout=30000)
                result = await page.evaluate("""selector => {
                    const root = document.querySelector('.parameter-scopes');
                    const tools = root.querySelector('.parameter-scope-tools').getBoundingClientRect();
                    const tabs = [...root.querySelectorAll('.parameter-scope-tabs button')].map(node => node.getBoundingClientRect());
                    const scope = root.getBoundingClientRect();
                    const saved = window.localeSnapshot;
                    const nodes = [...document.querySelectorAll(selector)];
                    return {
                        sameNodes: nodes.length === saved.nodes.length && nodes.every((node, i) => node === saved.nodes[i] && node.isConnected),
                        sameValues: JSON.stringify(nodes.map(node => [node.value, node.checked])) === JSON.stringify(saved.values),
                        sameOptions: JSON.stringify(nodes.filter(node => node.tagName === 'SELECT').map(node => [...node.options].map(option => option.value))) === JSON.stringify(saved.options),
                        sameCanvas: document.querySelector('#stage canvas') === saved.canvas,
                        sameURL: location.href === saved.href,
                        noOverlap: tabs.every(tab => tab.right <= tools.left + 1 || tab.left >= tools.right - 1 || tab.bottom <= tools.top + 1 || tab.top >= tools.bottom - 1),
                        inBounds: tabs.every(tab => tab.left >= scope.left - 1 && tab.right <= scope.right + 1) && tools.right <= scope.right + 1,
                        noOverflow: document.documentElement.scrollWidth <= innerWidth + 1,
                        preference: localStorage.getItem('gamedev.parameterLanguage'),
                    };
                }""", FIELDS)
                assert all(result[key] for key in ["sameNodes", "sameValues", "sameOptions", "sameCanvas", "sameURL", "noOverlap", "inBounds", "noOverflow"]), (width, locale, result)
                assert result["preference"] == locale, result

        # The site-language hook serializes live parameters and camera state before navigation.
        await page.evaluate("""() => {
            navigator.clipboard.writeText = async value => { window.localeShareURL = value; };
        }""")
        await page.locator("#share").click()
        await page.wait_for_function("typeof window.localeShareURL === 'string'")
        assert await page.evaluate("""() => {
            const url = new URL(location.href);
            document.dispatchEvent(new CustomEvent('beforelanguagechange', {detail: {locale: 'ja', url}}));
            const expected = new URL(window.localeShareURL);
            const entries = value => JSON.stringify([...value.searchParams.entries()].sort());
            return url.pathname === expected.pathname && entries(url) === entries(expected);
        }""")

        # Independent preference survives a reload; auto removes it and follows the site.
        await language.select_option("pt-BR")
        await expect(language).to_have_attribute("data-current", "pt-BR")
        await page.reload(wait_until="domcontentloaded")
        await page.locator("#stage[data-ready=true] canvas").first.wait_for(timeout=60000)
        await expect(language).to_have_attribute("data-current", "pt-BR")
        await expect(language).to_have_value("pt-BR")
        await language.select_option("auto")
        await expect(language).to_have_attribute("data-current", "en")
        assert await page.evaluate("localStorage.getItem('gamedev.parameterLanguage')") is None
        assert await page.locator("html").get_attribute("lang") == "en"
        assert not errors, errors
        print("12 parameter locales at 1200px/360px: no overlapping controls, latest choice, unchanged input nodes/values/options/canvas/URL, independent persistence, follow-site, and preview handoff passed")
        await browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url")
    asyncio.run(verify(parser.parse_args().url.rstrip("/") + "/"))
