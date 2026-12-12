"""Metamorphic pixel tests on frozen frames from the three production studio paths."""
import asyncio
import os
from pathlib import Path
import random
import runpy

from playwright.async_api import async_playwright

TOOLS = Path(__file__).resolve().parents[2] / "tools"
STUDIO = runpy.run_path(str(TOOLS / "verify-studio-controls.py"))
CAPTURE = STUDIO["CAPTURE"]
SEED = int(os.environ.get("PROPERTY_SEED", "20261209"))


async def reversibility(page, base, collection, scene, changes):
    stage = await STUDIO["open_fixed_scene"](page, base, collection, scene)
    edit, frame = STUDIO["edit"], STUDIO["frame"]
    before = await frame(page, stage)
    fields = [(page.locator("#studio-" + k), value) for k, value in changes]
    defaults = [(f, await f.input_value()) for f, _ in fields]
    for f, v in fields:
        await edit(f, v)
    first = await frame(page, stage)
    assert STUDIO["visibly_changed"](before, first) > 100, "Display controls failed to reach the frame"
    for f, v in defaults:
        await edit(f, v)
    STUDIO["require_same"](before, await frame(page, stage), "Restore original controls")
    for f, v in reversed(fields):
        await edit(f, v)
    STUDIO["require_same"](first, await frame(page, stage), "Independent edits commute")


async def main():
    rng = random.Random(f"{SEED}/studio")
    base = os.environ["PROPERTY_BASE_URL"].rstrip("/") + "/"
    async with async_playwright() as pw:
        async with await pw.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"]) as browser:
            context = await browser.new_context(viewport={"width": 1152, "height": 710}, device_scale_factor=1)
            await context.add_init_script(CAPTURE["INIT"])
            cases = [("unity", STUDIO["FRESNEL_FILM"]), ("unity", STUDIO["CAMERA_WATER_WAVE"]), ("urp", STUDIO["FIRE_TRAIL"])]
            for collection, scene in cases:
                changes = [("contrast", rng.randint(120,160)/100), ("saturation", rng.randint(15,70)/100),
                           ("exposure", rng.randint(-95,-35)/100)]
                rng.shuffle(changes)
                print(f"Frozen-frame edits | PROPERTY_SEED={SEED} | {collection}:{scene} {changes}", flush=True)
                page = await context.new_page()
                try:
                    await reversibility(page, base, collection, scene, changes)
                finally:
                    await page.close()
            for guid in ["63196961dad9e694f855ee7003ae6361","dc8bfcebe9f257b409d4553f48d960ac"]:
                radius, strength, exposure = rng.randint(20,85)/100, rng.randint(50,93)/100, rng.randint(70,185)/100
                print(f"HBAO diagnostic | PROPERTY_SEED={SEED} | {guid} {radius=} {strength=} {exposure=}", flush=True)
                page = await context.new_page()
                stage = await STUDIO["open_fixed_scene"](page, base, "urp", guid)
                async def change(key, value):
                    await STUDIO["edit"](page.locator("#" + key), value)
                await change("control-radius", radius)
                await change("control-view", "occlusion")
                await change("control-strength", strength)
                mask = await STUDIO["frame"](page, stage)
                red, green, blue = mask.split()
                STUDIO["require_same"](red, green, "AO is achromatic")
                STUDIO["require_same"](green, blue, "AO is achromatic")
                assert red.getextrema()[0] < 240 and red.getextrema()[1] == 255
                await change("studio-exposure", exposure)
                await change("studio-bloom", rng.randint(20,85)/100)
                STUDIO["require_same"](mask, await STUDIO["frame"](page, stage), "AO diagnostic is independent of display settings")
                await change("control-strength", 0)
                assert all(channel == (255,255) for channel in (await STUDIO["frame"](page, stage)).getextrema())
                await page.close()
            page = await context.new_page()
            await STUDIO["verify_panini_projection"](page,base)
            await context.close()

if __name__ == "__main__":
    asyncio.run(main())
