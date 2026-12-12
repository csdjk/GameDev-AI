"""Open each published guide and check content, layout, dismissal and focus in Chromium."""
import argparse
import asyncio
import json
from collections import Counter
from pathlib import Path
from urllib.parse import urlencode

from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


def read_json(relative):
    return json.loads((ROOT / relative).read_text(encoding="utf-8-sig"))


def routes():
    hidden = set(read_json("website/content/gallery-curation.json")["hidden"])
    hidden.update(read_json("website/content/gallery-removals.json")["removed"])
    skills = {p.parent.name for p in (ROOT / "skills").glob("*/entry.json")} | {"ink-slash"}
    for slug in sorted(skills):
        if "skills:" + slug not in hidden:
            yield "skills", slug, slug + "/", {}
    archive = read_json("website/public/unity-index.json")
    sources = {
        "unity": archive["scenes"] + archive["programs"],
        "urp": read_json("website/urp/source-index.json")["items"],
    }
    for source, items in sources.items():
        for item in items:
            key = item["id"]
            if source + ":" + key not in hidden:
                yield source, key, "effects/", {"collection": source, "case": key}
    for term in read_json("website/content/terms.json"):
        yield "terms", term["slug"], "terms/" + term["slug"] + "/", {}


async def verify(page, url, source, lang):
    await page.goto(url, wait_until="domcontentloaded")
    trigger = page.locator("button.learning-trigger")
    await expect(trigger).to_be_visible(timeout=20000)
    await expect(trigger).to_have_text("")
    await expect(trigger.locator("svg")).to_be_visible()
    label = await trigger.get_attribute("aria-label")
    assert label and label.strip(), url
    await expect(trigger).to_have_accessible_name(label)
    await expect(trigger).to_have_attribute("aria-expanded", "false")
    if source == "unity":
        # Let the live preview or its poster settle before checking the reader's geometry.
        await page.locator("#stage[data-failed=true], #stage[data-ready=true]").wait_for(state="attached", timeout=30000)
        await page.evaluate("""() => Promise.all([...document.querySelectorAll('#stage img[src]')]
            .map(image => image.decode().catch(() => {})))""")
    await trigger.focus()
    measure = page.locator(".term-overview" if source == "terms" else ".preview-workspace")
    def rect(el):
        return el.evaluate("el => {const r=el.getBoundingClientRect();return [r.x+scrollX,r.y+scrollY,r.width,r.height]}")
    baseline = await rect(measure)
    await trigger.press("Enter")
    guide = page.locator("dialog.learning-reader[open]")
    await expect(guide).to_be_visible()
    assert not await guide.evaluate("el => el.matches(':modal')"), ("Guide blocked the page", url)
    await expect(guide.locator(".learning-close")).to_be_focused()
    expected = ["use"] if source == "terms" else ["what", "use", "try"]
    for section in expected:
        content = guide.locator(f'[data-reading="{section}"]')
        await expect(content).to_be_visible(timeout=20000)
        assert (await content.inner_text()).strip(), (url, section)
    if source == "terms":
        assert not await guide.locator('[data-reading="try"]').count()
        assert (await page.locator(".term-definition").text_content()).strip()
    detail = guide.locator(".learning-technical")
    assert await detail.evaluate("el => el.open"), ("The principle must be expanded on open", url)
    principle = detail.locator('[data-reading="principle"]')
    await expect(principle).to_be_visible()
    assert (await principle.inner_text()).strip(), url
    await detail.locator("summary").press("Space")
    await expect(principle).to_be_hidden()
    await detail.locator("summary").press("Space")
    await expect(principle).to_be_visible()
    assert await guide.evaluate("el => el.scrollWidth <= el.clientWidth + 1"), url
    expanded = await rect(measure)
    assert max(abs(a-b) for a,b in zip(baseline, expanded)) <= 2, ("Layout moved", url, baseline, expanded)
    await page.keyboard.press("Escape")
    await expect(guide).to_have_count(0)
    await expect(trigger).to_be_focused()
    await expect(trigger).to_have_attribute("aria-expanded", "false")


async def run(site, source_filter):
    cases = [route for route in routes() if not source_filter or route[0] in source_filter]
    queue = asyncio.Queue()
    for index, case in enumerate(cases):
        queue.put_nowait((index, case))
    failures, counts = [], Counter()
    async with async_playwright() as pw:
        async with await pw.chromium.launch(args=["--disable-webgl"]) as browser:
            # Explanations must remain readable on devices unable to create a WebGL context.
            async def worker(width):
                page = await browser.new_page(viewport={"width": width, "height": 780})
                try:
                    while not queue.empty():
                        index, (source, key, path, query) = queue.get_nowait()
                        lang = "zh" if index % 2 == 0 else "en"
                        url = site + path + "?" + urlencode({**query, "lang": lang})
                        try:
                            await verify(page, url, source, lang)
                            counts[source] += 1
                        except Exception as exc:
                            failures.append((source, key, str(exc)))
                            print("FAILED", source, key, str(exc)[:250], flush=True)
                finally:
                    await page.close()
            await asyncio.gather(*(worker(width) for width in [360, 1280, 390, 1024]))
    print(dict(counts), "/", len(cases), "public detail routes", flush=True)
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    parser.add_argument("--source", action="append", choices=["skills", "unity", "urp", "terms"])
    args = parser.parse_args()
    asyncio.run(run(args.site.rstrip("/") + "/", args.source))
