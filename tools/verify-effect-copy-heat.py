"""Check which gallery actions report a prompt copy, without changing shared statistics."""
import argparse
import asyncio
from uuid import UUID

from playwright.async_api import async_playwright, expect

CASES = [
    ("thin-film/", "skills:thin-film", "#copy-prompt", "#tab-resources", "#share"),
    ("ink-slash/", "skills:ink-slash", "#ink-copy", "#ink-guide-tab", "#ink-share"),
    ("effects/?collection=urp&case=63196961dad9e694f855ee7003ae6361",
     "urp:63196961dad9e694f855ee7003ae6361", "#copy-prompt", "#tab-resources", "#share"),
    # This retired Skill has a listed Unity representative.
    ("noise-dissolve/", "unity:b0c777880bfef7648945b2a35b7d7f4e", "#copy", "#tab-prompt", None),
]


async def run(site):
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(args=["--disable-webgl"])
        context = await browser.new_context(permissions=["clipboard-read", "clipboard-write"])
        requests = []

        async def heat_copy(route):
            payload = route.request.post_data_json
            requests.append(payload)
            await route.fulfill(json={"counted": True, "total": 1, "week": 1})

        await context.route("**/api/effect-heat/copy", heat_copy)
        page = await context.new_page()
        try:
            await page.goto(site + "terms/view-direction/", wait_until="domcontentloaded")
            await expect(page.locator("h1:visible")).to_be_visible()
            assert not requests, "Opening a glossary term reported a copy"
            for path, key, button, panel, share_button in CASES:
                before = len(requests)
                await page.goto(site + path, wait_until="domcontentloaded")
                if button == "#ink-copy":
                    # The WebGL fallback completes a final translation and resets copy feedback.
                    await expect(page.locator("#error")).to_be_visible()
                await page.locator(panel).click()
                copy = page.locator(button)
                if share_button:
                    share = page.locator(share_button)
                    await share.click()
                    await expect(share).to_have_attribute("data-copy-state", "success")
                download = page.locator(".effect-actions a[download]").first
                if await download.count():
                    async with page.expect_download() as result:
                        await download.click()
                    await (await result.value).cancel()

                # Exercise both clipboard failure paths before any successful copy can be deduplicated.
                await page.evaluate("""() => {
                    window.writeOriginal = navigator.clipboard.writeText;
                    window.execOriginal = document.execCommand;
                    navigator.clipboard.writeText = async () => { throw new Error("Clipboard denied"); };
                    document.execCommand = () => false;
                }""")
                await copy.click()
                await expect(copy).to_have_attribute("data-copy-state", "manual")
                assert len(requests) == before, (key, "read, share, download or failed copy reported")

                # Keep the modern API denied on Ink and test its real selection-copy fallback.
                await page.evaluate("""useFallback => {
                    if (!useFallback) navigator.clipboard.writeText = window.writeOriginal;
                    document.execCommand = window.execOriginal;
                }""", button == "#ink-copy")
                async with page.expect_response(lambda res: res.url.endswith("/api/effect-heat/copy")):
                    await copy.click()
                await expect(copy).to_have_attribute("data-copy-state", "success")
                prompt = await page.evaluate("navigator.clipboard.readText()")
                assert len(prompt) > 30 and not prompt.startswith("http"), (key, "expected a prompt")
                await copy.click()
                assert [data["key"] for data in requests[before:]] == [key], (key, requests[before:])
                assert UUID(requests[-1]["visitorId"]).version == 4
                print("PASS", key, flush=True)
        finally:
            await browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", help="Local gallery URL with the heat endpoint configured")
    asyncio.run(run(parser.parse_args().site.rstrip("/") + "/"))
