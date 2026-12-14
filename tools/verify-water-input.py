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
            cx, cy = (left + right) / 2, (top + bottom) / 2
            if name == "URP wet ground":
                # A detached specular glint can skew the bounds. Check that the
                # entire footprint is local and measure its changed-pixel centroid.
                assert neighborhood.histogram()[255] == mask.histogram()[255], mask.getbbox()
                pixels = mask.load()
                points = [(u, v) for v in range(top, bottom) for u in range(left, right) if pixels[u, v]]
                cx, cy = (sum(axis) / len(points) + .5 for axis in zip(*points))
            assert abs(cx - px) < 8 and abs(cy - py) < 8, (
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

    async def sample_wave(taps=()):
        stage = await capture["open_preview"](page, site, "unity", key)
        await page.locator(stage + " canvas").first.scroll_into_view_if_needed()
        initial = await read(page, stage)
        for x, y in taps:
            await tap(page, stage, x, y)
        await page.evaluate("() => { for (let i = 0; i < 6; i++) galleryStep(.08) }")
        expanded = await read(page, stage)
        await page.evaluate("() => { for (let i = 0; i < 24; i++) galleryStep(.08) }")
        return initial, expanded, await read(page, stage)

    # With the stationary normal-map quad removed from the manifest, idle water
    # should match the actual gallery, including its moving background normals.
    await page.route(manifest, omit_static_quad)
    try:
        idle = await sample_wave()
    finally:
        await page.unroute(manifest, omit_static_quad)
    touched = await sample_wave([(.41, .55)])
    changed = [difference(a, b).histogram()[255] for a, b in zip(idle, touched)]
    assert changed[0] == 0, ("stationary ripple visible before input", changed[0])
    assert changed[1] >= 100, ("tap did not produce an expanding wave", changed[1])
    assert changed[2] == 0, ("a ripple remained after settling", changed[2])
    print("Pool is clear at rest, ripples after input, and settles completely", flush=True)

    # Two nearby taps produce steep crests. Compare the same simulation instant
    # in a patch of cyan water clear of the sphere, cube and pool edge.
    _, crest, _ = await sample_wave([(.56, .50), (.566, .50)])
    w, h = crest.size
    region = (round(.465 * w), round(.38 * h), round(.66 * w), round(.62 * h))
    calm, wave = idle[1].crop(region), crest.crop(region)
    assert difference(calm, wave).histogram()[255] >= 100, "missing overlapping ripples"
    loss = ImageChops.subtract(calm.getchannel("G"), wave.getchannel("G"))
    dark = sum(loss.histogram()[100:])
    assert dark <= 3, ("near-black arcs on overlapping crests", dark)
    print("Overlapping pool ripples are visible without black arcs", flush=True)


async def verify_pool_contact_foam(page, site):
    source, key = SURFACES["Unity water contacts"]
    stage = await open_at(page, site, source, key, .82)

    async def set_parameter(name, value):
        field = page.locator(f'#properties input[data-parameter="{name}"]')
        assert await field.count() == 1, name
        await field.evaluate("""(field, value) => {
            field.value = value;
            field.dispatchEvent(new Event('input', {bubbles: true}));
            galleryStep(0); galleryStep(0);
        }""", value)

    await set_parameter("Contact foam strength", 0)
    without_foam = await read(page, stage)
    await set_parameter("Contact foam strength", 1)
    with_foam = await read(page, stage)
    mask = difference(without_foam, with_foam)
    # Foam belongs to the two props, not the entire water plane or backdrop.
    count = mask.histogram()[255]
    assert 5 < count < with_foam.width * with_foam.height * .01, ("contact foam coverage", count)
    await set_parameter("Contact foam width", 0)
    assert difference(without_foam, await read(page, stage)).histogram()[255] == 0, "zero width must disable foam"
    await set_parameter("Contact foam width", .1)
    await set_parameter("Contact foam strength", .88)
    await set_parameter("_Distortion", 0)
    undistorted = await read(page, stage)
    await set_parameter("_Distortion", 28)
    assert difference(undistorted, await read(page, stage)).histogram()[255] > 100, "refraction must respond to distortion"
    print("Pool contact foam is local, optional, and refraction remains adjustable", flush=True)

    # The original CartoonWater noise and distortion texture parameters must
    # each modify the foam independently at the same frozen simulation time.
    await set_parameter("Contact foam width", .16)
    for name, low, high, default in (
        ("Foam noise cutoff", .1, 1, .799),
        ("Foam distortion strength", 0, 1, .737),
        ("Foam distortion scale", .1, 8, 1),
        ("Foam noise scale", 2, 30, 8.5),
        ("Foam scroll X", -.1, .1, -.02),
        ("Foam scroll Y", -.1, .1, .02),
    ):
        await set_parameter(name, low)
        a = await read(page, stage)
        await set_parameter(name, high)
        b = await read(page, stage)
        assert difference(a, b).histogram()[255] > 5, ("CartoonWater foam control has no visible effect", name)
        await set_parameter(name, default)
    await set_parameter("Contact foam width", .1)
    print("Original CartoonWater foam texture controls respond to their parameters", flush=True)

    # Freeze ambient motion to isolate the foam response from ordinary water
    # refraction. Changing only the foam's wave coupling must have no effect
    # at rest, then move visible foam pixels when a real pointer wave arrives.
    await set_parameter("Foam flow speed", 0)
    await set_parameter("Foam wave influence", 0)
    calm0 = await read(page, stage)
    await set_parameter("Foam wave influence", 1.2)
    calm1 = await read(page, stage)
    assert difference(calm0, calm1).histogram()[255] == 0, "wave coupling changed calm foam"
    # At this framing (.455, .46) is open water, far from either prop.
    # Locate the ball from its actual foam mask and tap just outside its rim.
    w, h = mask.size
    ball = mask.crop((0, 0, w // 3, h)).getbbox()
    assert ball, "missing foam around the ball"
    _, top, right, bottom = ball
    await tap(page, stage, (right + 4) / w, (top + bottom) / (2 * h))
    await set_parameter("Foam wave influence", 0)
    wave0 = await read(page, stage)
    await set_parameter("Foam wave influence", 1.2)
    wave1 = await read(page, stage)
    assert difference(wave0, wave1).histogram()[255] > 10, "pointer wave did not deform foam"

    # Continue the real simulation and check the travelling wave as well.
    await page.locator("#pause").evaluate("button => button.click()")
    peak = 0
    for _ in range(3):
        await page.evaluate("() => {for(let i=0;i<3;i++)galleryStep(.08)}")
        await set_parameter("Foam wave influence", 0)
        uncoupled = await read(page, stage)
        await set_parameter("Foam wave influence", 1.2)
        coupled = await read(page, stage)
        peak = max(peak, difference(uncoupled, coupled).histogram()[255])
    assert peak > 10, ("no travelling-wave foam response", peak)
    await page.evaluate("() => {for(let i=0;i<26;i++)galleryStep(.08)}")
    await set_parameter("Foam wave influence", 0)
    settled0 = await read(page, stage)
    await set_parameter("Foam wave influence", 1.2)
    settled1 = await read(page, stage)
    assert difference(settled0, settled1).histogram()[255] == 0, "foam did not settle after the wave"
    print("Foam reacts to pointer waves, follows travelling crests, and settles", flush=True)

    # At one frozen simulation instant, changing only flow speed must change
    # the foam pattern, not the underlying water or object material.
    await page.locator("#pause").evaluate("button => button.click()")
    await set_parameter("Foam flow speed", .85)
    flowing = await read(page, stage)
    await set_parameter("Foam flow speed", -.85)
    reversed_flow = await read(page, stage)
    assert difference(flowing, reversed_flow).histogram()[255] > 10, "foam flow has no visible direction"
    await set_parameter("Contact foam strength", 0)
    off0 = await read(page, stage)
    await set_parameter("Foam flow speed", .85)
    assert difference(off0, await read(page, stage)).histogram()[255] == 0, "foam flow altered water outside foam"
    print("Foam flow is independently animated and reversible", flush=True)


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
        async with await playwright.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"]) as browser:
            context = await browser.new_context(viewport={"width": 900, "height": 620}, has_touch=True)
            await context.add_init_script(capture["CLOCK"])
            page = await context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            for name, (source, key) in SURFACES.items():
                await verify_taps(page, site, name, source, key, surface=True)
            await verify_pool_water_settles(page, site)
            await verify_pool_contact_foam(page, site)
            for name, key in SCREEN_WAVES.items():
                await verify_taps(page, site, name, "unity", key, surface=False)
                await verify_late_motion(page, site, name, key)
            assert not errors, errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    asyncio.run(main(parser.parse_args().site.rstrip("/") + "/"))
