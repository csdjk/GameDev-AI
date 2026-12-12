"""Pixel and input regression for the gallery before/after divider (running Vite site)."""
import argparse
import asyncio
import base64
import io
import runpy
from pathlib import Path

from PIL import Image, ImageChops
from playwright.async_api import async_playwright


capture = runpy.run_path(str(Path(__file__).with_name("capture-effect-covers.py")))
CASES = [
    ("skills", "vignette"), ("skills", "msaa"), ("skills", "color-curves"),
    ("skills", "panini-projection"), ("skills", "lens-flare"),
    ("skills", "white-balance"), ("skills", "lift-gamma-gain"), ("skills", "channel-mixer"),
    ("skills", "lens-distortion"), ("skills", "fxaa"), ("skills", "smaa"),
    ("skills", "auto-exposure"), ("skills", "image-sharpening"),
    ("skills", "film-grain"), ("skills", "color-grading-lut"),
    ("urp", "5739713acbdee3d4ab4aeee474b6b388"),  # green channel
    ("urp", "63196961dad9e694f855ee7003ae6361"),  # HBAO
    ("unity", "57109401e33af2442986aa3ab1571d12"),  # camera edge detection
    ("unity", "ebf6cab03d3811340849de4190b29331"),  # independent edge shader
    ("unity", "2151c4542a5b5684b8e8eb63669522a2"),  # multi-pass Gaussian blur
    ("unity", "32afb4b387e7d3d47b7d1370161d7656"),  # interactive water ripple
    ("unity", "880f9e3cfabc57e4e87db8f518a818ad"),  # accumulated motion blur
    ("urp", "1d553470f634ace418ffd893916b1cda"),  # jittered temporal AA
]


async def frame(page, stage):
    data = await page.evaluate("""stage => {
      galleryStep(0);
      return document.querySelector(stage + ' canvas').toDataURL().split(',')[1];
    }""", stage)
    return Image.open(io.BytesIO(base64.b64decode(data))).convert("RGB")


def same(a, b, label):
    delta = ImageChops.difference(a, b)
    assert delta.getbbox() is None, (label, delta.getextrema())


async def check(page, site, source, key, touch=None):
    href = capture["default_url"](site, source, key)
    href += "&t=0" if source == "unity" else "&paused=1&time=0"
    if key == "57109401e33af2442986aa3ab1571d12":
        href += "&studio.lensDistortion=.7&studio.bloom=.35"
    if touch:
        href = href.replace("lang=en", "lang=zh")
    stage = await capture["open_preview"](page, site, source, key, href)
    button = page.locator("#compare-original")
    slider = page.locator(".image-comparison-handle")
    assert await button.count() == 1, ("comparison unavailable", source, key)
    if key in {"32afb4b387e7d3d47b7d1370161d7656","880f9e3cfabc57e4e87db8f518a818ad","1d553470f634ace418ffd893916b1cda"}:
        # Establish a real temporal history (or water impulse), then freeze the simulation.
        pause = page.locator("#pause")
        if await pause.get_attribute("aria-pressed") == "true":
            await pause.evaluate("b => b.click()")
        if key == "32afb4b387e7d3d47b7d1370161d7656":
            area = await page.locator(stage).bounding_box()
            await page.mouse.click(area["x"] + area["width"] * .52, area["y"] + area["height"] * .56)
        for _ in range(7):
            await page.evaluate("galleryStep(.035)")
        await pause.evaluate("b => b.click()")
    if key == "smaa":
        for _ in range(8):
            await page.evaluate("async()=>{galleryStep(0);await galleryComposited()}")
    processed = await frame(page, stage)
    await button.evaluate("b => b.click()")
    assert await button.get_attribute("aria-pressed") == "true"
    assert await slider.get_attribute("aria-valuenow") == "50"
    if touch:
        assert await slider.get_attribute("aria-label") == "原图对比位置"
    half = await frame(page, stage)
    if key == "vignette" and not touch:
        strength = page.locator("#control-amount")
        await strength.evaluate("""field => {
            field.value = Number(field.value) < .4 ? '.85' : '.15';
            field.dispatchEvent(new Event('input', {bubbles:true}));
            field.dispatchEvent(new Event('change', {bubbles:true}));
        }""")
        adjusted = await frame(page, stage)
        w, h = half.size
        left = (0, 0, w // 2, h)
        same(adjusted.crop(left), half.crop(left), "parameter edit preserves original")
        assert ImageChops.difference(adjusted, half).getbbox()
        await slider.focus()
        await page.keyboard.press("Control+z")
        same(half, await frame(page, stage), "undo while comparing")
        assert await slider.get_attribute("aria-valuenow") == "50"
    await slider.focus()
    await page.keyboard.press("End")
    reference = await frame(page, stage)
    await page.keyboard.press("Home")
    effect = await frame(page, stage)
    same(effect, processed, key + " full effect")
    w, h = processed.size
    left = (0, 0, w // 2, h)
    right = ((w + 1) // 2, 0, w, h)
    same(half.crop(left), reference.crop(left), key + " left")
    same(half.crop(right), processed.crop(right), key + " right")
    delta = ImageChops.difference(reference, effect)
    assert delta.getbbox(), key + " reference should differ"
    if source == "skills":
        field = page.locator("#control-enabled")
        await field.evaluate("b => b.click()")
        same(reference, await frame(page, stage), key + " actual bypass")
        await field.evaluate("b => b.click()")
        if key == "smaa":
            for _ in range(8):
                await page.evaluate("async()=>{galleryStep(0);await galleryComposited()}")
    await page.keyboard.press("ArrowRight")
    await page.keyboard.press("Shift+ArrowRight")
    assert await slider.get_attribute("aria-valuenow") == "11"
    # The genuine pointer stream must not reach the orbit controls.
    box = await slider.bounding_box()
    area = await page.locator(stage).bounding_box()
    x = box["x"] + box["width"] / 2
    y = box["y"] + box["height"] / 2
    to = area["x"] + .74 * area["width"]
    if touch:
        for method, points in (("touchStart", [{"x":x,"y":y}]), ("touchMove", [{"x":to,"y":y}]), ("touchEnd", [])):
            await touch.send("Input.dispatchTouchEvent", {"type":method, "touchPoints":points})
    else:
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(to, y, steps=3)
        await page.mouse.up()
    assert abs(int(await slider.get_attribute("aria-valuenow")) - 74) <= 1
    await page.keyboard.press("Escape")
    assert await button.get_attribute("aria-pressed") == "false"
    same(await frame(page, stage), processed, key + " closed")
    print(source, key, "pixel-exact halves and restored full frame", flush=True)


async def run(site):
    async with async_playwright() as browser_api:
        async with await browser_api.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"]) as browser:
            for mobile in (False, True):
                context = await browser.new_context(viewport={"width":390 if mobile else 1080,"height":800}, has_touch=mobile, is_mobile=mobile)
                await context.add_init_script(capture["CLOCK"])
                page = await context.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.on("console", lambda msg: errors.append(msg.text) if msg.type=="error" and "Shader" in msg.text else None)
                touch = await context.new_cdp_session(page) if mobile else None
                for source, key in (CASES[:1] if mobile else CASES):
                    await check(page,site,source,key,touch)
                stage = await capture["open_preview"](page,site,"unity","78a6f75efd6ad1946875c0a0e01c5de8")
                assert stage and await page.locator("#compare-original").count() == 0
                assert not errors, errors
                await context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("site", nargs="?", default="http://localhost:5173/GameDev-AI/")
    asyncio.run(run(parser.parse_args().site.rstrip("/") + "/"))
