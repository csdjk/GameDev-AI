"""Read the real scene color attachment before gallery bloom.

Run with Playwright Chromium against a running gallery, for example:
    python tools/verify-studio-hdr.py http://localhost:5173/GameDev-AI/
"""
import argparse
import base64
import io
import asyncio
import runpy
from pathlib import Path

from PIL import Image, ImageChops, ImageStat
from playwright.async_api import async_playwright

TOOLS = Path(__file__).resolve().parent
CAPTURE = runpy.run_path(str(TOOLS / "capture-effect-covers.py"))
# Bounds are specific to these authored materials and the fixed studio settings.
CASES = {
    "5e4aa7dcb2db12e4aad3e711de1a5798": ("Mirror render texture", 32),
    "bfac5d8c22a38ee42a387cfd6b837d43": ("Mirror stencil scene", 32),
    "8f633b623ef8b8b4e851d70be6c85ccf": ("MirrorGroundStencil", 32),
    "84c859f4fb8689d448bd9285430aaca4": ("Ghost", 32),
    "eb3593dfc0c76bd41ae604dcb2a937e2": ("PBR_Anisotropy", 512),
    "ebdeac99c90c3a144b8b215bedc3ebfa": ("LcLStandardPBR", 1024),
    "d0487a73c46d5f34cbfc0701e8445435": ("PBR_Custom", 768),
    "0fa2f4aaad954e1429c609d968d8c503": ("Character", 1024),
    "60b658df2453c484c8c50bf47d29e68e": ("SimpleCharacter", 1024),
    "3974cf9b897fe8140a02111b889b7ae0": ("BoxMask", 2),
    "c0a98ebe50e106b4b80c9f737e91af2d": ("Water_InteractionParticle", 16),
    "bff6d3012e734504aaed5ab8fa0ab0e3": ("Water_InteractionParticle2", 16),
}


async def measure(page, name, phase, limit):
    result = await page.evaluate("measureStudioHDR()")
    print(f"{name} {phase}: peak={result['peak']}, non-finite pixels={result['invalidPixels']}", flush=True)
    if name in ("Character", "SimpleCharacter") and result["fractionAbove100"] >= 0.01:
        raise AssertionError(f"{name} {phase}: HDR emission escaped its material mask: {result}")
    if result["invalidPixels"] or not 0.05 < result["peak"] < limit:
        raise AssertionError(f"{name} {phase} exceeded expected HDR range: {result}")


async def verify_water_depth(page):
    materials = page.locator("#material-select")
    value = await materials.locator("option").evaluate_all(
        "options => options.find(o => o.value.startsWith('Water_Interaction'))?.value"
    )
    if value is None:
        raise AssertionError("Missing interactive water material")
    await materials.select_option(value)
    field = page.locator("#properties input[data-parameter='_DepthMaxDistance']")
    frames = []
    for endpoint in ("min", "max"):
        await field.evaluate("""(field, endpoint) => {
            field.value = field[endpoint];
            field.dispatchEvent(new Event('input', { bubbles: true }));
            galleryStep(0);
            galleryStep(0);
        }""", endpoint)
        png = await page.locator("#stage canvas").first.evaluate("c => c.toDataURL().split(',')[1]")
        frames.append(Image.open(io.BytesIO(base64.b64decode(png))).convert("RGB"))
    delta = sum(ImageStat.Stat(ImageChops.difference(*frames)).mean) / 3
    if delta < 0.5:
        raise AssertionError(f"Water depth had insufficient effect on the frozen frame: {delta:.3f}/255")
    print(f"Water depth endpoints: mean pixel change {delta:.3f}/255", flush=True)


async def run(site):
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"])
        context = await browser.new_context(viewport={"width": 1152, "height": 710}, device_scale_factor=1)
        await context.add_init_script(CAPTURE["INIT"])
        await context.add_init_script(path=TOOLS / "studio-hdr-probe.js")
        try:
            for key, (name, limit) in CASES.items():
                page = await context.new_page()
                try:
                    await CAPTURE["open_preview"](page, site, "unity", key)
                    await measure(page, name, "first frame", limit)
                    await page.evaluate("() => { for (let i = 0; i < 15; i++) galleryStep(.05); }")
                    await measure(page, name, "0.75 seconds", limit)
                    if name.startswith("Water_InteractionParticle"):
                        await verify_water_depth(page)
                    if name == "BoxMask":
                        material = page.locator("#material-select")
                        value = await material.locator("option").evaluate_all(
                            "options => options.find(o => /^BoxMask(?:\\s|$)/i.test(o.value))?.value"
                        )
                        if value is None:
                            raise AssertionError("Missing BoxMask material")
                        await material.select_option(value)
                        falloff = page.locator("#properties input[data-parameter='_Falloff']")
                        await falloff.evaluate("""input => {
                            input.value = 0;
                            input.dispatchEvent(new Event('input', { bubbles: true }));
                            galleryStep(0);
                            galleryStep(0);
                        }""")
                        await measure(page, name, "zero falloff", limit)
                finally:
                    await page.close()
        finally:
            await browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    asyncio.run(run(parser.parse_args().site.rstrip("/") + "/"))
