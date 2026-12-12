"""Check default pool framing through portrait, wide, fullscreen and reset transitions.

Run against an already running local preview:
    python tools/verify-preview-framing.py http://localhost:5173/GameDev-AI/

Uses the gallery's deterministic capture clock in an isolated Chromium profile.
No catalog, user browser session or production data is changed.
"""
import argparse
import asyncio
import base64
import io
import json
import runpy
from pathlib import Path

from PIL import Image, ImageChops, ImageStat
from playwright.async_api import async_playwright

CAPTURE = runpy.run_path(str(Path(__file__).with_name("capture-effect-covers.py")))
POOLS = {
    "water-contacts": "c0a98ebe50e106b4b80c9f737e91af2d",
    "particle-water": "bff6d3012e734504aaed5ab8fa0ab0e3",
}
PORTRAIT = {"width": 390, "height": 844}
WIDE = {"width": 1863, "height": 987}


async def settle(page):
    # Advance registered draw/resize callbacks without advancing simulation time.
    for _ in range(4):
        await page.evaluate("async () => { galleryStep(0); await galleryComposited(); }")


def water_mask(image):
    red, green, blue = image.split()
    positive = [0] + [255] * 255
    greener = ImageChops.subtract(green, red.point(lambda value: min(255, round(value * 1.22)))).point(positive)
    bluer = ImageChops.subtract(blue, red.point(lambda value: min(255, round(value * 1.25)))).point(positive)
    mask = ImageChops.darker(greener, bluer)
    mask = ImageChops.darker(mask, green.point(lambda value: 255 if value > 65 else 0))
    return ImageChops.darker(mask, blue.point(lambda value: 255 if value > 70 else 0))


async def snapshot(page, label, output, measurements):
    await settle(page)
    data = await page.locator("#stage canvas").first.evaluate("""canvas => ({
        png: canvas.toDataURL().split(',')[1],
        width: canvas.width, height: canvas.height,
        cssWidth: canvas.clientWidth, cssHeight: canvas.clientHeight
    })""")
    image = Image.open(io.BytesIO(base64.b64decode(data.pop("png")))).convert("RGB")
    bounds = water_mask(image).getbbox()
    assert bounds, label + ": water is missing"
    data.update(label=label, water_bbox=list(bounds),
                water_width=(bounds[2] - bounds[0]) / image.width,
                water_height=(bounds[3] - bounds[1]) / image.height)
    image.save(output / (label + ".png"))
    measurements.append(data)
    return image, data


def visible_water(frame, label, wide=False):
    _, data = frame
    assert data["water_width"] > (.50 if wide else .75), (label, "water is too small", data)
    assert data["water_width"] < .96, (label, "water is cropped horizontally", data)
    if wide:
        assert .50 < data["water_height"] < .88, (label, "water height is unreasonable", data)


def same_framing(actual, expected, label):
    actual_image, actual_data = actual
    expected_image, expected_data = expected
    assert actual_image.size == expected_image.size, (label, "different canvas size")
    assert max(abs(a - b) for a, b in zip(actual_data["water_bbox"], expected_data["water_bbox"])) <= 2, (
        label, "reset differs from a fresh opening at this viewport", actual_data, expected_data)
    # The frozen clock makes actual render output comparable, including the floor,
    # rim and pool props. Allow subpixel antialiasing and driver rounding.
    mean_error = sum(ImageStat.Stat(ImageChops.difference(actual_image, expected_image)).mean) / 3
    assert mean_error < 1.0, (label, "visible render drift", mean_error)


async def enter_fullscreen(page):
    await page.locator("#expand").evaluate("button => button.click()")
    await page.wait_for_function(
        "() => { galleryStep(0); return !!document.fullscreenElement; }",
        polling=60, timeout=10000)
    await settle(page)


async def exit_fullscreen(page):
    await page.evaluate("document.exitFullscreen()")
    await settle(page)


async def reset(page):
    await page.locator("#reset").evaluate("button => button.click()")
    await settle(page)


async def check_pool(browser, site, name, key, output, measurements):
    context = await browser.new_context(viewport=PORTRAIT, device_scale_factor=1)
    await context.add_init_script(CAPTURE["CLOCK"])
    errors = []
    try:
        page = await context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        await CAPTURE["open_preview"](page, site, "unity", key)
        portrait = await snapshot(page, name + "-portrait", output, measurements)
        visible_water(portrait, name + " portrait")
        await page.set_viewport_size(WIDE)
        resized = await snapshot(page, name + "-resized-wide", output, measurements)
        visible_water(resized, name + " resized wide", wide=True)
        await reset(page)
        wide_reset = await snapshot(page, name + "-wide-reset", output, measurements)
        visible_water(wide_reset, name + " wide reset", wide=True)
        await enter_fullscreen(page)
        fullscreen = await snapshot(page, name + "-fullscreen", output, measurements)
        visible_water(fullscreen, name + " fullscreen", wide=True)
        await reset(page)
        fullscreen_reset = await snapshot(page, name + "-fullscreen-reset", output, measurements)
        visible_water(fullscreen_reset, name + " fullscreen reset", wide=True)
        await exit_fullscreen(page)

        # The same scene opened directly at the destination size is the reference.
        fresh = await context.new_page()
        fresh.on("pageerror", lambda error: errors.append(str(error)))
        await fresh.set_viewport_size(WIDE)
        await CAPTURE["open_preview"](fresh, site, "unity", key)
        direct = await snapshot(fresh, name + "-direct-wide", output, measurements)
        same_framing(resized, direct, name + " resize")
        same_framing(wide_reset, direct, name + " wide reset")
        await enter_fullscreen(fresh)
        direct_full = await snapshot(fresh, name + "-direct-fullscreen", output, measurements)
        same_framing(fullscreen, direct_full, name + " fullscreen")
        same_framing(fullscreen_reset, direct_full, name + " fullscreen reset")
        await exit_fullscreen(fresh)
        assert not errors, errors
        print(name + ": portrait -> wide -> fullscreen, reset and fresh-opening parity OK", flush=True)
    finally:
        await context.close()


async def main(site, output):
    output.mkdir(parents=True, exist_ok=True)
    measurements = []
    try:
        async with async_playwright() as playwright:
            browser = await playwright.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"])
            try:
                for name, key in POOLS.items():
                    await check_pool(browser, site, name, key, output, measurements)
            finally:
                await browser.close()
    finally:
        (output / "measurements.json").write_text(json.dumps(measurements, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    parser.add_argument("--output", type=Path, default=Path("Temp/preview-framing"))
    args = parser.parse_args()
    asyncio.run(main(args.site.rstrip("/") + "/", args.output))
