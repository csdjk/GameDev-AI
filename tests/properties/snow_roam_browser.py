"""Run the snow scene with real keyboard events and the shared preview clock."""
import asyncio
import os
from pathlib import Path

from playwright.async_api import async_playwright

from meadow_roam_browser import BASE, CAPTURE

PROBE = Path(__file__).with_name("snow-roam-probe.js").read_text(encoding="utf-8")


async def exercise(page):
    await CAPTURE["open_preview"](page, BASE, "unity", "626f74928aede7549953dc6119b9aefa")
    await page.evaluate("checkSnowShadow()")
    await page.keyboard.down("Shift")
    await page.keyboard.down("w")
    try:
        await page.evaluate("() => { for(let i=0; i<36; i++) galleryStep(.05); }")
        assert await page.evaluate("snow.actor.position.length() > 8")
        await page.evaluate("checkSnowShadow()")
    finally:
        await page.keyboard.up("w")
        await page.keyboard.up("Shift")


async def main():
    async with async_playwright() as driver:
        args = ["--enable-webgl", "--use-angle=d3d11"] if os.name == "nt" else ["--enable-unsafe-swiftshader"]
        browser = await driver.chromium.launch(args=args)
        try:
            page = await browser.new_page(viewport={"width": 1152, "height": 760})
            await page.add_init_script(CAPTURE["INIT"])
            await page.add_init_script(PROBE)
            await exercise(page)
        finally:
            await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
