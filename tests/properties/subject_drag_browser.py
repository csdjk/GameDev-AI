"""Direct manipulation, cancellation and orbit isolation on the gallery canvas."""
import asyncio
import base64
import io
import os
import runpy
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from PIL import Image, ImageChops, ImageStat
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
CAP = runpy.run_path(str(ROOT / "tools/capture-effect-covers.py"))
BASE = os.environ.get("PROPERTY_BASE_URL", "http://localhost:5189/GameDev-AI/").rstrip("/") + "/"
BOOK = "96cfca822e4577745a1ceebb865c22d5"
MOTION_BLUR = "089f22048a59319468060344aa53150b"
FIELD_GESTURES = {
    "leaf-cyclone": ((481, 267), (620, 166)),
    "mesh-particles": ((481, 269), (568, 173)),
    "molten-cleave": ((442, 268), (568, 291)),
    "panini-projection": ((477, 424), (713, 424)),
    "rose-aegis": ((483, 265), (420, 218)),
    "sdf-particle-collision": ((490, 267), (556, 217)),
    "84c859f4fb8689d448bd9285430aaca4": ((567, 254), (428, 193)),
    "4f64947f1d8c8264ba76235c0c7ecd04": ((480, 266), (596, 186)),
}
# Start on the actual subject at t=0. An accidental camera orbit will also
# change pixels, but cannot restore the initial frame when Escape is pressed.
GESTURES = {
    **FIELD_GESTURES,
    "lens-flare": ((310, 145), (651, 122)),
    "vignette": ((465, 281), (230, 170)),
    "b84b1ee368ffe4a80aa810cfab286a4c": ((350, 312), (534, 277)),
    "04fafc34a6ef2864ca8074304488a2e8": ((470, 306), (534, 294)),
    MOTION_BLUR: ((512, 220), (323, 221)),
    "ca8d7daa819355446b5616bca36cf6fe": ((468, 262), (555, 225)),
    BOOK: ((596, 260), (456, 270)),
}


async def frame(canvas, steps=1):
    encoded = await canvas.evaluate("""(node, steps) => {
        for(let i=0; i<steps; ++i) galleryStep(.04);
        return node.toDataURL().split(',')[1];
    }""", steps)
    return Image.open(io.BytesIO(base64.b64decode(encoded))).convert("RGB")


def error(a, b):
    return sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3


async def check(page, key, start, end):
    source = "unity" if len(key) == 32 and all(c in "0123456789abcdef" for c in key) else "skills"
    stage = await CAP["open_preview"](page, BASE, source, key)
    canvas = page.locator(stage + " canvas").first
    if key != "vignette":
        pause = page.locator("#pause")
        assert await pause.get_attribute("aria-pressed") == "true", key
    idle = await frame(canvas)
    assert error(idle, await frame(canvas, 4)) < .01, (key, "motion when reduced")
    await page.mouse.move(*start)
    await page.mouse.down()
    await page.mouse.move(*end, steps=4)
    assert await canvas.evaluate("c => c.style.cursor") == "grabbing", (key, "miss")
    moved = await frame(canvas)
    delta = error(idle, moved)
    assert delta > .1, (key, "drag ignored", delta)
    await page.keyboard.press("Escape")
    await page.mouse.up()
    restore = error(idle, await frame(canvas, 4))
    assert restore < .05, (key, "cancel or camera drift", restore)
    if key in FIELD_GESTURES:
        await page.mouse.move(*start)
        await page.mouse.down()
        await page.mouse.move(*end, steps=4)
        await page.mouse.up()
        pose = await frame(canvas, 3)
        assert error(moved, pose) < .05, (key, "paused pose lost on release")
        await page.locator("#share").evaluate("el => el.click()")
        await page.wait_for_function("!!window.sharedURL", polling=50)
        url = await page.evaluate("window.sharedURL")
        query = parse_qs(urlsplit(url).query)
        assert "preview.interaction" in query, (key, query)
        await CAP["open_preview"](page, BASE, source, key, url)
        difference = error(pose, await frame(canvas, 3))
        assert difference < .08, (key, "shared gesture drift", difference)
        if key in ("mesh-particles", "sdf-particle-collision"):
            # A nonzero clock must restore both the prior emissions and the
            # paused input. Merely reloading the pose at t=0 can mask a reset.
            await pause.evaluate("b => b.click()")
            await frame(canvas, 24)
            await pause.evaluate("b => b.click()")
            await page.mouse.move(*start)
            await page.mouse.down()
            await page.mouse.move(*end, steps=4)
            await page.mouse.up()
            later = await frame(canvas, 3)
            assert error(later, pose) > .5, (key, "simulation did not advance")
            await page.locator("#share").evaluate("el => { window.sharedURL = ''; el.click() }")
            await page.wait_for_function("!!window.sharedURL", polling=50)
            link = await page.evaluate("window.sharedURL")
            assert float(parse_qs(urlsplit(link).query)["time"][0]) > .9
            await CAP["open_preview"](page, BASE, source, key, link)
            drift = error(later, await frame(canvas, 3))
            assert drift < .08, (key, "emissions lost on reload", drift)
    if key == BOOK:
        field = page.locator("#parameter-slider-1")
        original = await field.input_value()
        await page.mouse.move(*start)
        await page.mouse.down()
        await page.mouse.move(*end, steps=4)
        await page.mouse.up()
        edited = await field.input_value()
        assert original != edited
        await page.keyboard.press("Control+z")
        assert await field.input_value() == original
        await page.keyboard.press("Control+Shift+z")
        assert await field.input_value() == edited
    if key != "vignette":
        await pause.evaluate("b => b.click()")
        assert error(idle, await frame(canvas, 6)) > .05, (key, "resume")
    print(key, "drag %.3f, cancelled %.3f" % (delta, restore), flush=True)


async def check_journal(page):
    stage = await CAP["open_preview"](page, BASE, "unity", BOOK)
    canvas = page.locator(stage + " canvas").first

    async def tap(x):
        await page.mouse.click(x, 268)
        return await frame(canvas, 3)

    spreads = [await tap(365)]
    for _ in range(5):
        turned = await tap(596)
        assert min(error(previous, turned) for previous in spreads) > .5, "repeated spread"
        spreads.append(turned)
    assert error(spreads[-1], await tap(596)) < .05, "past the last spread"
    for previous in reversed(spreads[:-1]):
        assert error(previous, await tap(365)) < .05, "wrong verso on return"
    assert error(spreads[0], await tap(365)) < .05, "before the first spread"

    # The angle is identical on consecutive open spreads. History and links
    # need the leaf as well as the angle to distinguish these two positions.
    await tap(596)
    await tap(596)
    await page.keyboard.press("Control+z")
    assert error(spreads[1], await frame(canvas, 3)) < .05, "undo spread"
    await page.keyboard.press("Control+Shift+z")
    assert error(spreads[2], await frame(canvas, 3)) < .05, "redo spread"
    await page.mouse.move(365, 268)
    await page.mouse.down()
    await page.mouse.move(486, 268, steps=5)
    await page.mouse.up()
    partial = await frame(canvas, 3)
    assert min(error(partial, image) for image in spreads) > .5, "reverse drag ignored"
    await page.locator("#share").evaluate("el => el.click()")
    await page.wait_for_function("!!window.sharedURL", polling=50)
    url = await page.evaluate("window.sharedURL")
    await CAP["open_preview"](page, BASE, "unity", BOOK, url)
    assert error(partial, await frame(canvas, 3)) < .05, "shared leaf or angle lost"
    jump = page.locator('input[type=range][data-parameter="_PageSpread"]')
    for number in (6, 1, 4, 2, 5, 3):
        await jump.evaluate("""(el, value) => {
            el.value = value;
            el.dispatchEvent(new Event('input', {bubbles:true}));
            el.dispatchEvent(new Event('change', {bubbles:true}));
        }""", number)
        assert error(spreads[number-1], await frame(canvas, 3)) < .05, ("jump", number)
    await page.keyboard.press("Control+z")
    assert error(spreads[4], await frame(canvas, 3)) < .05, "undo jump"
    angle = page.locator('input[type=range][data-parameter="_Angle"]')
    for degrees, number in [(180, 6), (0, 5), (180, 6)]:
        await angle.evaluate("""(el, value) => {
            el.value = value;
            el.dispatchEvent(new Event('input', {bubbles:true}));
        }""", degrees)
        assert await jump.input_value() == str(number), ("spread after angle", degrees)
        assert error(spreads[number-1], await frame(canvas, 3)) < .05, "wrong leaf at endpoint"
    print(BOOK, "six spreads, bounds, reverse, jump, history and sharing", flush=True)


async def check_comparison_link(page, source, key):
    await CAP["open_preview"](page, BASE, source, key)
    button = page.locator("#compare-original")
    divider = page.locator(".image-comparison-handle")
    await button.evaluate("el => el.click()")
    await divider.evaluate("el => el.dispatchEvent(new KeyboardEvent('keydown',{key:'PageUp',bubbles:true}))")
    for enabled in ("1", "0"):
        await page.locator("#share").evaluate("el => el.click()")
        await page.wait_for_function("!!window.sharedURL", polling=50)
        url = await page.evaluate("window.sharedURL")
        params = parse_qs(urlsplit(url).query)
        assert params.get("compare") == [enabled] and params.get("compareAt") == ["60"], (key, params)
        await CAP["open_preview"](page, BASE, source, key, url)
        assert await button.get_attribute("aria-pressed") == ("true" if enabled == "1" else "false")
        if enabled == "0":
            await button.evaluate("el => el.click()")
        assert await divider.get_attribute("aria-valuenow") == "60", key
        await button.evaluate("el => el.click()")
    print(key, "comparison links restore both states at 60%", flush=True)


async def check_underwater_orbit(page):
    key = "rose-shafts"
    base = CAP["default_url"](BASE, "skills", key) + "&paused=1"

    def pose(x, y, z, time=2.1):
        return base + f"&time={time}&orbit={x},{y},{z}&focus=0,1.76,0"

    home = base + "&time=2.1"
    stage = await CAP["open_preview"](page, BASE, "skills", key, home)
    canvas = page.locator(stage + " canvas").first
    slope = page.locator("#control-slope")
    original = await frame(canvas)
    # A light gesture saved by an older build cannot take over the camera.
    await CAP["open_preview"](page, BASE, "skills", key, home + "&preview.interaction=0.6,-0.4,0.085,1")
    assert error(original, await frame(canvas)) < .05, "stale pointer changed the light"
    angle = await slope.input_value()
    await page.mouse.move(525, 261)
    await page.mouse.down()
    await page.mouse.move(361, 167, steps=6)
    await page.mouse.up()
    moved = await frame(canvas, 3)
    assert error(original, moved) > 4, "drag over the whale should orbit"
    assert await slope.input_value() == angle
    await page.locator("#share").evaluate("b => b.click()")
    await page.wait_for_function("!!window.sharedURL", polling=50)
    url = await page.evaluate("window.sharedURL")
    params = parse_qs(urlsplit(url).query)
    assert "preview.interaction" not in params
    assert abs(float(params["orbit"][0].split(",")[0])) > 2, params
    await CAP["open_preview"](page, BASE, "skills", key, url)
    drift = error(moved, await frame(canvas, 3))
    assert drift < .08, ("underwater view drift", drift)

    # Sweep through the two views parallel to the whale's long axis.
    # Small consecutive changes should preserve both brightness and detail.
    for x in (-7.5, 7.5):
        side = pose(x, 1.76, 0)
        await CAP["open_preview"](page, BASE, "skills", key, side)
        view = await frame(canvas)
        for z in (-.025, .025):
            await CAP["open_preview"](page, BASE, "skills", key, pose(x, 1.76, z))
            assert error(view, await frame(canvas)) < 3, ("discontinuity", x, z)
        await CAP["open_preview"](page, BASE, "skills", key, side + "&density=0.1")
        dim = await frame(canvas)
        region = (0, view.height // 5, view.width, 2 * view.height // 3)
        assert error(view.crop(region), dim.crop(region)) > 3, ("missing light shafts", x)
    # From below the sand and from the longer portrait orbit the moving
    # subject should still be visible, without a floor or reef in the way.
    for position in [(-.8, -1.54, 6.82), (6.45, 3.12, 17.59)]:
        center = []
        for time in (0, 2.1):
            await CAP["open_preview"](page, BASE, "skills", key, pose(*position, time))
            view = await frame(canvas)
            w, h = view.size
            center.append(view.crop((w*2//5, h*2//5, w*3//5, h*3//5)))
        assert error(*center) > 4, ("occluded subject", position)
    print("underwater orbit, shared camera, visibility and side lighting passed", flush=True)


async def check_vignette_focus(page):
    href = CAP["default_url"](BASE, "skills", "vignette") + "&compare=1&compareAt=35"
    stage = await CAP["open_preview"](page, BASE, "skills", "vignette", href)
    canvas = page.locator(stage + " canvas").first
    divider = page.locator(".image-comparison-handle")
    await page.mouse.move(125, 270)
    base = await frame(canvas)
    await page.mouse.move(770, 290, steps=4)
    assert error(base, await frame(canvas, 10)) < .01, "hover ignored reduced motion"
    await page.emulate_media(reduced_motion="no-preference")
    await page.mouse.move(805, 228, steps=3)
    focused = await frame(canvas, 10)
    assert await divider.get_attribute("aria-valuenow") == "35"
    left = (0, 0, int(base.width * .35), base.height)
    assert error(base.crop(left), focused.crop(left)) < .01, "hover changed the reference"
    assert error(base, focused) > .25, "hover did not move the falloff"
    await page.mouse.move(140, 270)
    assert error(base, await frame(canvas, 12)) < .01, "focus stayed on the reference side"
    await page.mouse.move(793, 270)
    assert error(base, await frame(canvas, 10)) > .25
    await page.emulate_media(reduced_motion="reduce")
    assert error(base, await frame(canvas, 3)) < .01, "focus stayed after enabling reduced motion"
    print("vignette hover, reference, restoration and reduced motion passed", flush=True)


async def main():
    async with async_playwright() as api:
        browser = await api.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"])
        try:
            ctx = await browser.new_context(viewport={"width": 1080, "height": 720}, reduced_motion="reduce")
            await ctx.add_init_script(CAP["capture_layout"](960, 540))
            await ctx.add_init_script("Object.defineProperty(navigator,'clipboard',{value:{writeText:async v=>window.sharedURL=v}})")
            page = await ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Shader" in m.text else None)
            for key, (start, end) in GESTURES.items():
                await check(page, key, start, end)
                assert not errors, errors
            await check_journal(page)
            assert not errors, errors
            for source, key in [("skills", "lens-flare"), ("skills", "vignette"), ("unity", MOTION_BLUR)]:
                await check_comparison_link(page, source, key)
                assert not errors, errors
            await check_underwater_orbit(page)
            await check_vignette_focus(page)
            assert not errors, errors
            await ctx.close()
        finally:
            await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
