"""Generated regressions for real material bindings, image comparison and idle player controls."""
import asyncio
import json
import os
from pathlib import Path
import random
import runpy

from PIL import ImageChops
from playwright.async_api import async_playwright, expect

BASE = os.environ["PROPERTY_BASE_URL"].rstrip("/") + "/"
SEED = int(os.environ.get("PROPERTY_SEED", "20261209"))
COMPARE = runpy.run_path(str(Path(__file__).resolve().parents[2] / "tools/verify-image-comparison.py"))
CAPTURE = COMPARE["capture"]
ROUTES = [
    ("skills", "vignette"),
    ("urp", "63196961dad9e694f855ee7003ae6361"),  # HBAO
    ("unity", "57109401e33af2442986aa3ab1571d12"),
    ("skills", "vignette"),  # Odd samples exercise the divider on a narrow touch screen.
]


def sample(rng, i):
    return dict(lang=["en", "zh"][i % 2], width=rng.randint(390, 570) if i % 2 else rng.randint(920, 1280),
                height=rng.randint(740, 910), touch=i % 2 == 1, route=ROUTES[i % len(ROUTES)],
                fractions=[rng.randint(2, 98) for _ in range(3)],
                switches=[rng.choice(["collapse", "ring", "expand", "translate"]) for _ in range(5)])


async def texture_bindings(browser, c):
    async with await browser.new_context(viewport={"width": c["width"], "height": c["height"]}) as ctx:
        page = await ctx.new_page()
        url = BASE + "effects/?collection=unity&case=c0a98ebe50e106b4b80c9f737e91af2d&t=0.42&lang=" + c["lang"]
        await page.goto(url, wait_until="domcontentloaded")
        await page.locator("#stage[data-ready=true] canvas").first.wait_for(timeout=60000)
        # Material controls now live in the explicitly opened preview overlay.
        await page.locator(".preview-panel-toggle").click()
        await expect(page.locator("#material-select, #scene-material-select")).to_have_count(0)
        controls = page.locator("#material-controls")
        modules = controls.locator(".parameter-module")
        expected_rows = {"waterLayers": 22, "waterLight": 5, "waterSpecular": 3, "waterContact": 5,
                         "waterNoise": 4, "waterCaustics": 8, "waterBed": 18, "waterParticles": 5,
                         "waterSurface": 2, "waterDepth": 7, "waterRipples": 5,
                         "waterMotion": 4, "waterReflection": 7, "waterFoam": 15,
                         "animation": 2, "tone": 3}
        await expect(modules).to_have_count(len(expected_rows))
        await expect(controls.locator(".parameter-module:not([open])")).to_have_count(0)
        for group, count in expected_rows.items():
            module = controls.locator(f'[data-parameter-module$="-{group}"]')
            await expect(module.locator(".parameter-module-body > [data-material]")).to_have_count(count)
        layers = controls.locator('[data-parameter-module$="-waterLayers"]')
        await expect(layers.get_by_role("switch")).to_have_count(21)
        gain = controls.locator('[data-parameter="Caustic contrast"]')
        previous_gain = await gain.input_value()
        focus = layers.locator('[data-parameter="Dynamic caustics"]')
        await focus.click()
        await expect(focus).not_to_be_checked()
        await expect(gain).to_have_value(previous_gain)
        await focus.click()
        await expect(focus).to_be_checked()
        await expect(gain).to_have_value(previous_gain)
        foam = controls.locator('[data-parameter-module$="-waterFoam"]')
        for key in ["Contact foam width", "Contact foam strength", "Foam edge hardness", "Foam flow speed", "Foam wave influence", "Foam recovery time"]:
            await expect(foam.locator(f'[data-parameter="{key}"]')).to_be_visible()
        depth = controls.locator('[data-parameter="_DepthMaxDistance"]')
        number = controls.locator('[data-number-for="_DepthMaxDistance"]')
        initial = await number.input_value()
        await expect(depth).to_have_value(initial)
        await number.fill("2.5")
        await number.press("Enter")
        await expect(depth).to_have_value("2.5")
        ring = controls.locator('[data-parameter-module$="-waterRipples"]')
        for key in ["_RingPower", "_RingRange", "_RingWidth", "_RingSmoothness", "_BumpPower"]:
            await expect(ring.locator(f'[data-parameter="{key}"]')).to_be_visible()
        rows = page.locator('#properties [data-material^="Water_InteractionParticle"] .texture-slots li')
        water = rows.filter(has_text="waterNormal.png")
        target = rows.filter(has_text="WaterRingRT")
        for action in ["collapse", "expand", "translate"] + c["switches"]:
            if action == "translate":
                language = page.locator(".parameter-language")
                next_locale = "en" if await language.get_attribute("data-current") == "zh" else "zh"
                await language.select_option(next_locale)
                await expect(language).to_have_attribute("data-current", next_locale)
            elif action in ("collapse", "expand"):
                toggle = page.locator(".parameter-scope-tools .parameter-modules-toggle")
                # Opening the texture or ripple group can leave a mixed selection.
                # In that state the first click expands all groups.
                if await toggle.get_attribute("aria-expanded") == "false":
                    await toggle.click()
                    await expect(toggle).to_have_attribute("aria-expanded", "true")
                    await expect(controls.locator(".parameter-module[open]")).to_have_count(len(expected_rows))
                if action == "collapse":
                    await toggle.click()
                    await expect(toggle).to_have_attribute("aria-expanded", "false")
                await expect(controls.locator(".parameter-module[open]")).to_have_count(len(expected_rows) if action == "expand" else 0)
            else:
                await ring.locator("summary").click()
            await expect(water).to_have_count(1)
            await expect(target).to_have_count(1)
            await expect(target.locator("img")).to_have_count(0)
            img = water.locator("img")
            texture_group = page.locator("#effect-parameters .texture-parameter-group")
            if not await texture_group.evaluate("e=>e.open"):
                await expect(water).to_be_hidden()
                await texture_group.locator("summary").evaluate("e=>e.click()")
            await img.scroll_into_view_if_needed()
            assert await img.evaluate("async e=>{await e.decode();return e.naturalWidth>0}")
            assert "256 × 256" in (await water.get_attribute("title") or "")
            await expect(page.locator('#properties [data-material^="WaterRing "] .texture-slots')).to_have_count(0)
            await expect(number).to_have_value("2.5")
        await page.locator(".parameter-reset").click()
        await expect(depth).to_have_value(initial)
        await page.keyboard.press("Control+z")
        await expect(number).to_have_value("2.5")


def box_center(bounds):
    return bounds["x"] + bounds["width"]/2, bounds["y"] + bounds["height"]/2


async def compare(browser, c):
    async with await browser.new_context(viewport={"width": c["width"], "height": c["height"]},
                                         has_touch=c["touch"], is_mobile=c["touch"]) as ctx:
        await ctx.add_init_script(CAPTURE["CLOCK"])
        page = await ctx.new_page()
        source, key = c["route"]
        href = CAPTURE["default_url"](BASE, source, key).replace("lang=en", "lang=" + c["lang"])
        href += "&t=0" if source == "unity" else "&paused=1&time=0"
        stage = await CAPTURE["open_preview"](page, BASE, source, key, href)
        canvas = page.locator(stage + " canvas").first
        await canvas.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
        hud = page.locator("[data-hud-visible]").first
        button = page.locator("#compare-original")
        await expect(hud).to_have_attribute("data-hud-visible", "false")
        point = box_center(await button.bounding_box())
        assert await canvas.evaluate("(e,p)=>document.elementFromPoint(...p)===e", point)
        if c["touch"]:
            await page.touchscreen.tap(*box_center(await canvas.bounding_box()))
        else:
            await page.mouse.move(*point)
        await expect(hud).to_have_attribute("data-hud-visible", "true")
        assert await button.evaluate("(e,p)=>e.contains(document.elementFromPoint(...p))", point)
        before = await COMPARE["frame"](page, stage)
        if c["touch"]:
            await page.touchscreen.tap(*point)
        else:
            await page.mouse.click(*point)
        divider = page.locator(".image-comparison-handle")
        await expect(divider).to_have_attribute("aria-valuenow", "50")
        await divider.press("End")
        reference = await COMPARE["frame"](page, stage)
        await divider.press("Home")
        COMPARE["same"](before, await COMPARE["frame"](page, stage), "full processed")
        assert ImageChops.difference(before, reference).getbbox()
        for percent in c["fractions"]:
            await divider.press("Home")
            for _ in range(percent // 10):
                await divider.press("PageUp")
            for _ in range(percent % 10):
                await divider.press("ArrowRight")
            await expect(divider).to_have_attribute("aria-valuenow", str(percent))
            image = await COMPARE["frame"](page, stage)
            w, h = image.size
            boundary = w*percent/100
            # The exact tie pixel is backend-dependent. Compare every pixel on either side.
            left = (0, 0, int(boundary), h)
            right = (int(boundary) + 1, 0, w, h)
            COMPARE["same"](reference.crop(left), image.crop(left), "left " + str(percent))
            COMPARE["same"](before.crop(right), image.crop(right), "right " + str(percent))
        await divider.press("Escape")
        await expect(button).to_be_focused()
        await expect(button).to_have_attribute("aria-pressed", "false")
        COMPARE["same"](before, await COMPARE["frame"](page, stage), "restored frame")


async def main():
    async with async_playwright() as pw:
        async with await pw.chromium.launch(args=["--enable-unsafe-swiftshader"]) as browser:
            for fn, runs in ((texture_bindings, 3), (compare, len(ROUTES))):
                for i in range(runs):
                    c = sample(random.Random(f"{SEED}/{fn.__name__}/{i}"), i)
                    try:
                        await fn(browser, c)
                    except Exception as exc:
                        raise AssertionError(f"{fn.__name__} PROPERTY_SEED={SEED} case={i}\n"
                                             f"{json.dumps(c, ensure_ascii=False)}\n{exc}") from exc
                print(f"{fn.__name__}: {runs} generated browser cases passed (seed {SEED})", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
