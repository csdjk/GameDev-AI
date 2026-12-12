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
FRESNEL_FILM = "78a6f75efd6ad1946875c0a0e01c5de8"
CAMERA_WATER_WAVE = "32afb4b387e7d3d47b7d1370161d7656"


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


async def verify_display_controls(page, site):
    # The studio grades linear HDR. Original camera effects finish in their own
    # framebuffer first; the optional grade must also work on that display image.
    for scene, default_tone in ((FRESNEL_FILM, "1"), (CAMERA_WATER_WAVE, "0")):
        stage = await open_fixed_scene(page, site, "unity", scene)
        tone = page.locator("#studio-toneMapping")
        aa = page.locator("#studio-aa")
        if await tone.input_value() != default_tone or await aa.input_value() != "4":
            raise AssertionError("Incorrect initial display settings for " + scene)
        baseline = await frame(page, stage)
        for key, low, high in (
            ("aa", 0, 1), ("toneMapping", 0, 3), ("saturation", 0, 1.5),
            ("contrast", .6, 1.4), ("temperature", -.8, .8),
        ):
            await verify_control(page, stage, key, low, high)
        if scene == FRESNEL_FILM:
            await edit(aa, 0)
            unfiltered = await frame(page, stage)
            for index, name in ((4, "MSAA"), (5, "TAA"), (6, "SMAA")):
                if not await aa.locator(f'option[value="{index}"]').count():
                    continue
                await edit(aa, index)
                # Let SMAA's LUT decode and TAA converge without advancing simulation time.
                for _ in range(10):
                    await page.evaluate("async () => { galleryStep(0); await galleryComposited(); }")
                result = await frame(page, stage)
                if visibly_changed(unfiltered, result) <= 10:
                    raise AssertionError(name + " did not change the silhouette")
            await edit(aa, 4)
            # The 6.5% checker default must survive a round trip through the range input.
            await verify_control(page, stage, "grid", 0, 100)
        await edit(tone, 0)
        await verify_control(page, stage, "exposure", -.5, .5)
        await edit(tone, default_tone)
        require_same(baseline, await frame(page, stage), "restoring " + scene)


async def verify_panini_projection(page, site):
    stage = await open_fixed_scene(page, site, "skills", "panini-projection")
    # Open the default-collapsed inspector before exercising its real keyboard input.
    await page.locator(".preview-panel-toggle").click()
    enabled = page.locator("#control-enabled")
    distance = page.locator("#control-distance")
    # The fixed-size capture can cover this switch; exercise its native keyboard input.
    await enabled.press("Space")
    assert not await enabled.is_checked()
    rectilinear = await frame(page, stage)
    await enabled.press("Space")
    assert await enabled.is_checked()
    await edit(distance, 0)
    require_same(rectilinear, await frame(page, stage), "Panini distance zero")
    await edit(distance, .85)
    projected = await frame(page, stage)

    def sphere_aspect(image):
        # The outer red sphere in the default wide-angle composition.
        w, h = image.size
        patch = image.crop((0, h // 2, round(w * .19), round(h * .72)))
        red = patch.convert("RGB")
        r, g, b = red.split()
        mask = ImageChops.multiply(
            ImageChops.subtract(r, g.point(lambda v: min(255, 1.6 * v))).point(lambda v: 255 if v > 0 else 0),
            ImageChops.subtract(r, b.point(lambda v: min(255, 1.85 * v))).point(lambda v: 255 if v > 0 else 0),
        )
        left, top, right, bottom = mask.getbbox()
        return (right - left) / (bottom - top)

    before, after = sphere_aspect(rectilinear), sphere_aspect(projected)
    if before < 1.25 or not .8 < after < 1.15:
        raise AssertionError(f"Panini edge sphere aspect: {before:.2f} to {after:.2f}")
    await edit(page.locator("#control-crop"), 0)
    uncropped = await frame(page, stage)
    if max(uncropped.getpixel((0, 0))) > 2 or max(projected.getpixel((0, 0))) < 12:
        raise AssertionError("Panini full crop should fill the formerly empty corner")
    print(f"Panini bypass is pixel-exact; outer sphere aspect {before:.2f} to {after:.2f}", flush=True)


async def verify_legacy_film_link(page, site):
    url = CAPTURE["default_url"](site, "unity", FRESNEL_FILM)
    url += "&scene=993603193e1b82546a06bd4959d4ad6d&ref=play&t=0.267&studio.contrast=1.2"
    await CAPTURE["open_preview"](page, site, "unity", FRESNEL_FILM, url)
    query = parse_qs(urlsplit(page.url).query)
    if any(key in query for key in ("scene", "ref", "t")) or float(await page.locator("#studio-contrast").input_value()) != 1.2:
        raise AssertionError("Legacy film URL retained scene state or lost its studio settings")
    stage = page.locator("#stage [data-program]")
    if await stage.get_attribute("data-program") != FRESNEL_FILM or await stage.get_attribute("data-subjects") != "1":
        raise AssertionError("Legacy film link must open its single material")
    if await page.locator("#context-picker select").count() or await page.locator("#compare").is_visible():
        raise AssertionError("Original scene switch is still available on a split film demo")


async def verify_unity_reset(page, site):
    stage = await open_fixed_scene(page, site, "unity", BOX_MASK)
    material = page.locator('#properties input[type="color"][data-parameter="_Diffuse"]')
    await edit(material, "#aa7361")
    baseline = await frame(page, stage)
    exposure = page.locator("#studio-exposure")
    await edit(exposure, 1.5)
    if visibly_changed(baseline, await frame(page, stage)) <= 10:
        raise AssertionError("BoxMask exposure had no visible effect before reset")
    # The capture harness fixes the canvas outside the workbench grid for pixel tests.
    await page.locator("#preview-scene-parameters-tab").evaluate("tab => tab.click()")
    await page.locator('button[data-history-action="reset"]').evaluate("button => button.click()")
    if await material.input_value() != "#aa7361" or "studio.exposure" in parse_qs(urlsplit(page.url).query):
        raise AssertionError("Scene reset did not preserve the material and clear the exposure override")
    require_same(baseline, await frame(page, stage), "scene reset")
    print("Reset preserves material and restores studio frame", flush=True)


    for mode, time, keep_time in (("edit", "0", False), ("play", "0.267", False),
                                  ("compare", "1.5", True), ("compare-play", "0", True), ("play", "1.5", True)):
        url = CAPTURE["default_url"](site, "unity", BOX_MASK) + f"&ref={mode}&t={time}&studio.exposure=1.5"
        await CAPTURE["open_preview"](page, site, "unity", BOX_MASK, url)
        query = parse_qs(urlsplit(page.url).query)
        if "ref" in query or ("t" in query) != keep_time:
            raise AssertionError("Legacy capture timestamp was not migrated: " + mode)
        if await page.locator("#compare, #ref-frame, #match-frame, #context-picker").count():
            raise AssertionError("A retired Unity comparison control remains")
        if float(await exposure.input_value()) != 1.5:
            raise AssertionError("Legacy URL lost its studio exposure")
    print("Legacy Unity URLs open the gallery without a second frame", flush=True)


async def verify_lens_effects(page, site):
    # Exercise all three input paths: linear HDR, a decoded Unity framebuffer, and the ink compositor.
    for collection, case in (("urp", FIRE_TRAIL), ("unity", CAMERA_WATER_WAVE), ("skills", "ink-slash")):
        url = CAPTURE["default_url"](site, collection, case) + "&studio.aa=0&time=0&paused=1&t=0.21"
        stage = await CAPTURE["open_preview"](page, site, collection, case, url)
        for key, low, high in (
            ("vignette", 0, .8), ("chromaticAberration", 0, 7), ("grain", 0, 1),
            ("lensDistortion", -.7, .8), ("sharpen", 0, 1), ("tint", -.8, .8), ("lut", 1, 2),
        ):
            await verify_control(page, stage, key, low, high)
        await edit(page.locator("#studio-lut"), 1)
        await verify_control(page, stage, "lutStrength", 0, 1)
        await edit(page.locator("#studio-lut"), 0)
        strength = "#bloom" if case == "ink-slash" else "#studio-bloom"
        await edit(page.locator(strength), 1)
        await edit(page.locator("#studio-threshold"), .4)
        for key in ("bloomRadius", "bloomKnee"):
            await verify_control(page, stage, key, 0, 1)


async def verify_camera_navigation(page, site):
    cases = [("skills", "msaa"), ("urp", WORKSHOP),
             ("unity", "c0a98ebe50e106b4b80c9f737e91af2d"), ("skills", "ink-slash")]
    for collection, case in cases:
        url = CAPTURE["default_url"](site, collection, case)
        playback = "t=1.337" if collection == "unity" or case == "ink-slash" else "time=0&paused=1"
        stage = await CAPTURE["open_preview"](page, site, collection, case, url + "&" + playback)
        canvas = page.locator(stage + " canvas").first
        await canvas.hover()
        focus = page.locator("#focus-subject")
        await focus.click()
        await canvas.scroll_into_view_if_needed()
        before_zoom = await frame(page, stage)
        rect = await canvas.bounding_box()
        x, y = rect["x"] + rect["width"] * .56, rect["y"] + rect["height"] * .47
        assert await canvas.evaluate("(el, [x,y]) => document.elementFromPoint(x,y) === el", [x, y]), case
        await page.mouse.move(x, y)
        await page.mouse.wheel(0, -160)
        await page.evaluate("""async () => {
            for (let i = 0; i < 65; i++) {
                galleryStep(0);
                if (i % 8 === 0) await galleryComposited();
            }
        }""")
        await focus.evaluate("button => button.click()")
        centered = await frame(page, stage)
        assert visibly_changed(before_zoom, centered) > 300, case + " wheel zoom"
        for button in ("middle", "right"):
            await page.mouse.move(x, y)
            await page.mouse.down(button=button)
            await page.mouse.move(x + 64, y + 32, steps=6)
            await page.mouse.up(button=button)
            assert visibly_changed(centered, await frame(page, stage)) > 300, case + " " + button + " pan"
            await focus.evaluate("button => button.click()")
            require_same(centered, await frame(page, stage), case + " focus after " + button)
    print("Middle/right panning and refocus at the current zoom passed", flush=True)


async def verify_hbao(page, site):
    # Both original scene and shader URLs expose the same dedicated surface controls.
    for guid in ("63196961dad9e694f855ee7003ae6361", "dc8bfcebe9f257b409d4553f48d960ac"):
        stage = await open_fixed_scene(page, site, "urp", guid)
        assert not await page.locator("#studio-ao").count(), "Second AO overlay on HBAO lesson"
        view, strength = page.locator("#control-view"), page.locator("#control-strength")
        baseline = await frame(page, stage)
        await edit(strength, 0)
        bypass = await frame(page, stage)
        assert visibly_changed(baseline, bypass) > 1000, "Missing contact shading"
        await edit(view, "occlusion")
        neutral = await frame(page, stage)
        assert all(bounds == (255, 255) for bounds in neutral.getextrema()), "Zero AO should be solid white"
        await edit(strength, .85)
        mask = await frame(page, stage)
        red, green, blue = mask.split()
        require_same(red, green, "Achromatic AO")
        require_same(red, blue, "Achromatic AO")
        assert red.getextrema()[0] < 160 and red.histogram()[255] > red.width * red.height * .1
        await edit(page.locator("#studio-exposure"), 2)
        await edit(page.locator("#studio-bloom"), 1)
        require_same(mask, await frame(page, stage), "Diagnostic visibility independent of exposure and bloom")
        radius = page.locator("#control-radius")
        await edit(radius, .12)
        narrow = await frame(page, stage)
        await edit(radius, .85)
        assert visibly_changed(narrow, await frame(page, stage)) > 1000, "World radius does not reach the shader"
    print("HBAO scene, shader, contact radius, neutral mask and diagnostic output passed", flush=True)


async def verify_color_studies(page, site):
    neutral = {
        "white-balance": {"temperature": 0, "tint": 0},
        "channel-mixer": {row + col: int(row == col) for row in "rgb" for col in "rgb"},
        "lift-gamma-gain": {zone + col: int(zone != "lift") for zone in ("lift", "gamma", "gain") for col in "RGB"},
        "color-curves": {"shadows": .25, "midtones": .5, "highlights": .75},
    }
    for slug, settings in neutral.items():
        stage = await open_fixed_scene(page, site, "skills", slug)
        enabled = page.locator("#control-enabled")
        graded = await frame(page, stage)
        await enabled.evaluate("el => el.click()")
        bypassed = await frame(page, stage)
        assert visibly_changed(graded, bypassed) > 1000, slug + " has no visible correction"
        await enabled.evaluate("el => el.click()")
        if slug == "color-curves":
            graph = page.locator(".studio-curve-editor")
            await graph.scroll_into_view_if_needed()
            box = await graph.bounding_box()
            await page.mouse.click(box["x"] + .5 * box["width"], box["y"] + .25 * box["height"])
            assert float(await page.locator("#control-midtones").input_value()) > .65
            assert visibly_changed(graded, await frame(page, stage)) > 1000, "Curve editor did not reach the renderer"
        for key, value in settings.items():
            await edit(page.locator("#control-" + key), value)
        require_same(bypassed, await frame(page, stage), slug + " neutral settings")
    print("Color study bypass, neutral settings and curve editor passed", flush=True)


async def run(site):
    async with async_playwright() as playwright:
        async with await playwright.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"]) as browser:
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
            await verify_unity_reset(page, site)
            await verify_display_controls(page, site)
            await verify_panini_projection(page, site)
            await verify_legacy_film_link(page, site)
            await verify_lens_effects(page, site)
            await verify_hbao(page, site)
            await context.close()
            navigation = await browser.new_context(viewport={"width": 1152, "height": 770}, device_scale_factor=1)
            await navigation.add_init_script(CAPTURE["CLOCK"])
            page = await navigation.new_page()
            await verify_color_studies(page, site)
            await verify_camera_navigation(page, site)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", help="Gallery base URL")
    asyncio.run(run(parser.parse_args().site.rstrip("/") + "/"))
