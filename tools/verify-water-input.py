"""Pixel regressions for water input and repeating screen waves on public gallery pages.

Start a local production preview and run:
    python tools/verify-water-input.py http://localhost:4173/GameDev-AI/
Requires Playwright Chromium and Pillow.
"""

import argparse
import asyncio
import runpy
from pathlib import Path

from PIL import ImageChops
from playwright.async_api import async_playwright

capture = runpy.run_path(str(Path(__file__).with_name("capture-effect-covers.py")))
SURFACES = {
    "Unity water contacts": ("unity", "c0a98ebe50e106b4b80c9f737e91af2d"),
    "Unity particle water": ("unity", "bff6d3012e734504aaed5ab8fa0ab0e3"),
    "URP ripple": ("urp", "1c63621284afaba4ebbec15e954feaa9"),
    "URP wet ground": ("urp", "401f0a5809e790340a852c9f1388956e"),
}
SCREEN_WAVES = {
    "Camera water wave": "32afb4b387e7d3d47b7d1370161d7656",
    "Click wave shader": "7acdff1923d2da942a140b6fcdc7b6d0",
    "Water wave shader": "4bd894ac85a866244b464fc855130da9",
}


def difference(a, b):
    channels = ImageChops.difference(a, b).split()
    return ImageChops.lighter(channels[0], ImageChops.lighter(*channels[1:])).point(
        lambda v: 255 if v > 3 else 0
    )


async def open_at(page, site, source, key, time):
    url = capture["default_url"](site, source, key)
    query = f"&t={time}" if source == "unity" else f"&paused=1&time={time}"
    stage = await capture["open_preview"](page, site, source, key, url + query)
    await page.locator(stage + " canvas").first.scroll_into_view_if_needed()
    return stage


async def tap(page, stage, fx, fy, touch=False):
    bounds = await page.locator(stage + " canvas").first.bounding_box()
    x = bounds["x"] + fx * bounds["width"]
    y = bounds["y"] + fy * bounds["height"]
    assert await page.evaluate(
        "p => document.elementFromPoint(...p) instanceof HTMLCanvasElement", [x, y]
    ), "An element covers the preview canvas"
    if touch:
        await page.touchscreen.tap(x, y)
    else:
        await page.mouse.click(x, y)
    await page.evaluate("galleryStep(0)")


async def read(page, stage):
    return await capture["frame"](page, None, stage, False)


async def verify_taps(page, site, name, source, key, surface):
    stage = await open_at(page, site, source, key, 0.82)
    previous = await read(page, stage)
    # Clicking the canvas after using the toolbar must still trigger the first ripple.
    await page.locator("#pause").evaluate("button => button.focus({preventScroll:true})")
    for i, x in enumerate((0.41, 0.59, 0.5)):
        y = 0.55 if i != 2 else 0.5
        await tap(page, stage, x, y, touch=i == 1)
        image = await read(page, stage)
        mask = difference(previous, image)
        px, py = int(x * image.width), int(y * image.height)
        neighborhood = mask.crop((px - 44, py - 40, px + 45, py + 41))
        assert neighborhood.histogram()[255] >= 30, (name, "no ripple near input", x, y)
        # The first tap on the URP ripple also removes its idle demonstration.
        # Subsequent taps isolate the exact footprint of each new wave.
        if surface and (name != "URP ripple" or i > 0):
            left, top, right, bottom = mask.getbbox()
            assert abs((left + right) / 2 - px) < 8 and abs((top + bottom) / 2 - py) < 8, (
                name, "new ripple is displaced", x, y, mask.getbbox()
            )
        previous = image
    print(name, "mouse, touch and new positions OK", flush=True)


async def verify_pool_water_settles(page, site):
    key = SURFACES["Unity water contacts"][1]
    manifest = "**/" + key + ".json*"

    async def omit_static_quad(route):
        response = await route.fetch()
        scene = await response.json()
        quad = next(node for node in scene["nodes"] if node["name"] == "Quad")
        quad["active"] = False
        await route.fulfill(response=response, json=scene)

    async def sample_wave(click):
        stage = await capture["open_preview"](page, site, "unity", key)
        await page.locator(stage + " canvas").first.scroll_into_view_if_needed()
        initial = await read(page, stage)
        if click:
            await tap(page, stage, .41, .55)
        await page.evaluate("() => { for (let i = 0; i < 6; i++) galleryStep(.08) }")
        expanded = await read(page, stage)
        await page.evaluate("() => { for (let i = 0; i < 24; i++) galleryStep(.08) }")
        return initial, expanded, await read(page, stage)

    # With the stationary normal-map quad removed from the manifest, idle water
    # should match the actual gallery, including its moving background normals.
    await page.route(manifest, omit_static_quad)
    try:
        idle = await sample_wave(click=False)
    finally:
        await page.unroute(manifest, omit_static_quad)
    touched = await sample_wave(click=True)
    changed = [difference(a, b).histogram()[255] for a, b in zip(idle, touched)]
    assert changed[0] == 0, ("stationary ripple visible before input", changed[0])
    assert changed[1] >= 100, ("tap did not produce an expanding wave", changed[1])
    assert changed[2] == 0, ("a ripple remained after settling", changed[2])
    print("Pool is clear at rest, ripples after input, and settles completely", flush=True)


async def verify_late_motion(page, site, name, key):
    # The original wave has already left the viewport at this simulation time.
    stage = await open_at(page, site, "unity", key, 16)
    first = await read(page, stage)
    await page.locator("#pause").evaluate("button => button.click()")
    peak = 0
    for _ in range(5):
        await page.evaluate("() => { for (let i = 0; i < 4; i++) galleryStep(.08) }")
        peak = max(peak, difference(first, await read(page, stage)).histogram()[255])
    assert peak >= 100, (name, "ended without another wave", peak)
    print(name, "still animating after 16 seconds", flush=True)


async def main(site):
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"])
        context = await browser.new_context(viewport={"width": 900, "height": 620}, has_touch=True)
        await context.add_init_script(capture["CLOCK"])
        page = await context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        for name, (source, key) in SURFACES.items():
            await verify_taps(page, site, name, source, key, surface=True)
        await verify_pool_water_settles(page, site)
        for name, key in SCREEN_WAVES.items():
            await verify_taps(page, site, name, "unity", key, surface=False)
            await verify_late_motion(page, site, name, key)
        assert not errors, errors
        await browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    asyncio.run(main(parser.parse_args().site.rstrip("/") + "/"))
