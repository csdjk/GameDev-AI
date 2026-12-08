"""Verify that each gallery studio control changes a fixed WebGL frame.

Requires Playwright Chromium and Pillow. Pass a running gallery's base URL:
    python tools/verify-studio-controls.py http://localhost:5173/GameDev-AI/
"""
import argparse
import asyncio
import runpy
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from PIL import ImageChops
from playwright.async_api import async_playwright


CAPTURE = runpy.run_path(str(Path(__file__).with_name("capture-effect-covers.py")))
WORKSHOP = "3f10287296a6c6c4dbb971e4262b613a"
FIRE_TRAIL = "9d6974a7dcdd5e14cac1cf808c3721ab"
BOX_MASK = "3974cf9b897fe8140a02111b889b7ae0"


async def open_fixed_scene(page, site, collection, scene):
    url = CAPTURE["default_url"](site, collection, scene)
    playback = "t=0" if collection == "unity" else "time=0&paused=1"
    return await CAPTURE["open_preview"](page, site, collection, scene, url + "&" + playback)


async def frame(page, stage):
    # Drain pending callbacks without advancing the clock. The harness reads the canvas itself.
    await page.evaluate("galleryStep(0)")
    return await CAPTURE["frame"](page, None, stage, layered=False)


async def edit(field, value):
    await field.evaluate("""(input, value) => {
        input.value = String(value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
    }""", value)


def require_same(a, b, label):
    if ImageChops.difference(a, b).getbbox() is not None:
        raise AssertionError(label + ": frames differ")


def visibly_changed(a, b):
    red, green, blue = ImageChops.difference(a, b).split()
    maximum = ImageChops.lighter(red, ImageChops.lighter(green, blue))
    # Count pixels where at least one 8-bit channel changes by more than two steps.
    return sum(maximum.histogram()[3:])


async def verify_control(page, stage, key, low, high):
    field = page.locator("#studio-" + key)
    initial = await field.input_value()
    await edit(field, low)
    baseline = await frame(page, stage)
    require_same(baseline, await frame(page, stage), key + " paused baseline")
    await edit(field, high)
    changed = visibly_changed(baseline, await frame(page, stage))
    if changed <= 10:
        raise AssertionError(f"{key}: only {changed} visibly changed pixels")
    await edit(field, low)
    require_same(baseline, await frame(page, stage), key + " restored to lower value")
    await edit(field, initial)
    print(f"{key}: {changed} visibly changed pixels", flush=True)


async def toggle_comparison(page):
    entering = await page.locator("#compare").get_attribute("aria-pressed") != "true"
    await page.locator("#compare").evaluate("button => button.click()")
    if entering:
        await page.locator("#match-frame").evaluate("button => button.click()")
    await page.wait_for_function("""() => {
        galleryStep(0);
        return document.querySelector('#stage[data-ready="true"] canvas');
    }""", polling=60, timeout=75000)


async def verify_unity_modes(page, site):
    stage = await open_fixed_scene(page, site, "unity", BOX_MASK)
    material = page.locator('#properties input[type="color"][data-parameter="_Diffuse"]')
    await edit(material, "#aa7361")
    baseline = await frame(page, stage)
    exposure = page.locator("#studio-exposure")
    await edit(exposure, 1.5)
    if visibly_changed(baseline, await frame(page, stage)) <= 10:
        raise AssertionError("BoxMask exposure had no visible effect before reset")
    await page.locator(".studio-reset").evaluate("button => button.click()")
    if await material.input_value() != "#aa7361" or "studio.exposure" in parse_qs(urlsplit(page.url).query):
        raise AssertionError("Scene reset did not preserve the material and clear the exposure override")
    require_same(baseline, await frame(page, stage), "scene reset")
    print("Reset preserves material and restores studio frame", flush=True)

    # Start with the authored material for both visits to the gallery camera.
    await open_fixed_scene(page, site, "unity", BOX_MASK)
    await edit(exposure, 1.5)
    bright = await frame(page, stage)
    await toggle_comparison(page)
    if await exposure.count() or parse_qs(urlsplit(page.url).query).get("ref") != ["edit"]:
        raise AssertionError("Unity reference view did not isolate studio exposure")
    reference = await frame(page, stage)
    await toggle_comparison(page)
    if float(await exposure.input_value()) != 1.5:
        raise AssertionError("Gallery exposure was lost on return from Unity comparison")
    require_same(bright, await frame(page, stage), "return to gallery")
    await edit(exposure, 0)
    await toggle_comparison(page)
    require_same(reference, await frame(page, stage), "Unity comparison at 0 EV and +1.5 EV")
    print("Unity reference is exposure-independent; gallery return restores exposure and frame", flush=True)


async def run(site):
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"])
        try:
            context = await browser.new_context(viewport={"width": 1152, "height": 710}, device_scale_factor=1)
            await context.add_init_script(CAPTURE["INIT"])
            page = await context.new_page()
            stage = await open_fixed_scene(page, site, "urp", WORKSHOP)
            for key, low, high in (
                ("exposure", -1, 1), ("ao", 0, 1), ("key", 0, 2), ("fill", 0, 2), ("grid", 0, 100),
            ):
                await verify_control(page, stage, key, low, high)
            stage = await open_fixed_scene(page, site, "urp", FIRE_TRAIL)
            # Isolate strength with eligible highlights, then isolate threshold with bloom active.
            await edit(page.locator("#studio-threshold"), 0.5)
            await verify_control(page, stage, "bloom", 0, 1)
            await edit(page.locator("#studio-bloom"), 1)
            await verify_control(page, stage, "threshold", 0, 4)
            await verify_unity_modes(page, site)
        finally:
            await browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", help="Gallery base URL")
    asyncio.run(run(parser.parse_args().site.rstrip("/") + "/"))
