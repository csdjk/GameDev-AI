"""Check card media inventory and real hover playback in Chromium.

    python tools/verify-card-previews.py http://localhost:4173/GameDev-AI/ --all
"""
import argparse
import asyncio
import json
import runpy
from pathlib import Path

from playwright.async_api import async_playwright, expect

WATER = "c0a98ebe50e106b4b80c9f737e91af2d"
FRAME = """video => {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 72;
  const ctx = c.getContext("2d");
  const sample = source => {
    ctx.drawImage(source, 0, 0, c.width, c.height);
    return ctx.getImageData(0, 0, c.width, c.height).data;
  };
  const poster = sample(video.closest(".thumb").querySelector("img"));
  const frame = sample(video);
  const mae = frame.reduce((sum, value, i) => sum + Math.abs(value - poster[i]), 0) / (3 * c.width * c.height);
  return [video.currentTime, c.toDataURL(), mae];
}"""


async def play(page, card):
    await card.locator(".thumb").hover()
    video = card.locator("video.card-clip.playing")
    await expect(video).to_have_css("opacity", "1", timeout=8000)
    await expect(page.locator("video.card-clip")).to_have_count(1)
    assert await video.evaluate("""v => v.muted && v.loop && v.playsInline && !v.paused &&
        v.currentSrc === new URL(v.closest('a').dataset.clip, location.href).href""")
    return video


async def check_each_card(page, cards):
    # Decode actual moving frames, not just a successful video URL or play event.
    for i in range(await cards.count()):
        card = cards.nth(i)
        key = await card.get_attribute("data-case-id")
        await card.evaluate("c => c.scrollIntoView({block:'center',behavior:'instant'})")
        await card.locator(".thumb").hover()
        video = card.locator("video.card-clip.playing")
        try:
            await video.wait_for(timeout=6000)
            playing = await video.evaluate("""async v => {
                const time = v.currentTime;
                await new Promise(resolve => v.requestVideoFrameCallback(resolve));
                await new Promise(resolve => v.requestVideoFrameCallback(resolve));
                return v.currentTime > time && v.videoWidth && v.videoHeight &&
                    v.muted && v.loop && !v.error && document.querySelectorAll("video.card-clip").length === 1;
            }""", timeout=5000)
        except Exception as error:
            raise AssertionError(f"No decoded preview frames for {key}") from error
        assert playing, ("Preview stalled", key)
    print(f"Decoded moving hover previews on all {await cards.count()} cards")


async def verify(page, site, check_all):
    requests = []
    page.on("request", lambda req: requests.append(req.url) if req.resource_type == "media" else None)
    await page.goto(site.rstrip("/") + "/?shown=3000&lang=zh", wait_until="domcontentloaded")
    await expect(page.locator("#results")).to_have_attribute("aria-busy", "false", timeout=15000)
    cards = page.locator("#results .effect-card")
    inventory = runpy.run_path(str(Path(__file__).with_name("capture-effect-covers.py")))["inventories"]()
    settings = Path(__file__).resolve().parents[1] / "website/content/gallery-curation.json"
    curation = json.loads(settings.read_text(encoding="utf-8-sig"))
    # Legacy composites still have direct URLs, but only their children appear in the gallery.
    removed = json.loads(settings.with_name("gallery-removals.json").read_text(encoding="utf-8-sig"))
    composites = json.loads(settings.with_name("gallery-compositions.json").read_text(encoding="utf-8-sig"))
    excluded = set(curation["hidden"]) | set(removed["removed"]) | set(composites)
    expected = {f"{source}:{row['id']}" for source, rows in inventory.items() for row in rows} - excluded
    keys = await cards.evaluate_all("""cards => cards.filter(c => c.querySelector('a.effect-open')?.dataset.clip)
        .map(c => c.dataset.collection + ':' + c.dataset.caseId)""")
    missing = sorted(expected - set(keys))
    assert set(keys) == expected and len(keys) == await cards.count(), (
        f"{len(keys)} previews for {len(expected)} effects, first missing {missing[:4]}"
    )
    assert not requests, ("Eager video requests", requests)
    print(f"All {len(keys)} cards have previews, no initial media requests")

    # Pass over an entire row without pausing. No clip should be fetched.
    await cards.first.evaluate("c => c.scrollIntoView({block: 'center', behavior: 'instant'})")
    points = await cards.evaluate_all("""cards => cards.filter(c => c.offsetTop === cards[0].offsetTop)
        .map(c => { const r = c.querySelector('.thumb').getBoundingClientRect();
            return [r.left + r.width / 2, r.top + r.height / 2]; })""")
    assert len(points) >= 2
    for point in points:
        await page.mouse.move(*point)
    await page.mouse.move(1, 1)
    await page.wait_for_timeout(400)
    assert not requests, ("Transient hover started downloads", requests)

    if check_all:
        await check_each_card(page, cards)
        await page.mouse.move(1, 1)
    if "unity:" + WATER not in expected:
        return
    pool = page.locator(f'#results [data-case-id="{WATER}"]')
    await pool.evaluate("c => c.scrollIntoView({block: 'center', behavior: 'instant'})")
    poster = pool.locator(".thumb img")
    await poster.evaluate("img => img.decode()")
    video = await play(page, pool)
    before, pixels, error = await video.evaluate(FRAME)
    if not curation.get("cards", {}).get("unity:" + WATER, {}).get("image"):
        assert error < 8, ("Water cover differs from hover video", error)
    await pool.locator(".card-tag").first.hover()
    await page.wait_for_timeout(500)
    await expect(video).to_have_count(1)
    after, changed, _ = await video.evaluate(FRAME)
    assert abs(after - before) > 0.1 and pixels != changed, ("Frozen water preview", before, after)
    await page.mouse.move(1, 1)
    await expect(page.locator("video.card-clip")).to_have_count(0)
    await expect(poster).to_be_visible()

    await play(page, cards.first)
    await play(page, cards.nth(1))
    await page.emulate_media(reduced_motion="reduce")
    await expect(page.locator("video.card-clip")).to_have_count(0)
    await expect(page.locator("html")).to_have_attribute("data-ui-motion", "off")
    count = len(requests)
    await cards.first.locator(".thumb").hover()
    await page.wait_for_timeout(400)
    assert len(requests) == count, "Reduced motion requested a video"
    await expect(page.locator("video.card-clip")).to_have_count(0)

    await page.mouse.move(1, 1)
    await page.emulate_media(reduced_motion="no-preference")
    await expect(page.locator("html")).to_have_attribute("data-ui-motion", "on")
    await play(page, pool)
    target = await pool.locator("a.effect-open").evaluate("a => a.href")
    origin = page.url
    await pool.locator(".thumb").click()
    frame = page.locator(".gallery-preview-frame")
    await expect(frame).to_have_attribute("src", target)
    await expect(frame).to_have_attribute("data-preview-ready", "true", timeout=60000)
    assert page.url == origin
    await page.locator(".gallery-preview-close").click()
    await expect(frame).to_have_count(0)
    await expect(pool.locator("a.effect-open")).to_be_focused()
    print(f"Water cover MAE {error:.2f}, animation, tag hover, poster, fast pass, switching, reduced motion and click passed")


async def run(site, check_all):
    async with async_playwright() as playwright:
        async with await playwright.chromium.launch(args=["--enable-unsafe-swiftshader"]) as browser:
            page = await browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="no-preference")
            await verify(page, site, check_all)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", help="Gallery base URL")
    parser.add_argument("--all", action="store_true", help="Hover every listed card and verify frame delivery")
    args = parser.parse_args()
    asyncio.run(run(args.site, args.all))
