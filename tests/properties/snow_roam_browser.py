"""Run the snow scene with real keyboard events and the shared preview clock."""
import asyncio
import os
from pathlib import Path

from playwright.async_api import async_playwright

from meadow_roam_browser import BASE, CAPTURE, SHADOW_PROBE, X11, locked_move

PROBE = Path(__file__).with_name("snow-roam-probe.js").read_text(encoding="utf-8")


async def exercise(page):
    await CAPTURE["open_preview"](page, BASE, "unity", "626f74928aede7549953dc6119b9aefa")
    await page.evaluate("checkTravelerShadow(snow)")
    await page.evaluate("""() => {
        const gl = snow.renderer.getContext();
        if (gl.isContextLost()) throw Error("Lost snow WebGL context during shadow comparison");
    }""")
    await page.mouse.move(320, 200)
    await page.evaluate("snow.renderer.domElement.focus({preventScroll:true})")
    await page.keyboard.down("Shift")
    await page.keyboard.down("w")
    try:
        await page.wait_for_function("""document.pointerLockElement === snow.renderer.domElement &&
            getComputedStyle(snow.renderer.domElement).cursor === 'none'""", polling=20, timeout=3000)
        await page.evaluate("checkSnowRun()")
        assert await page.evaluate("snow.actor.position.length() > 8")
        await page.evaluate("checkTravelerShadow(snow)")
    finally:
        await page.keyboard.up("w")
        await page.keyboard.up("Shift")
    await page.evaluate("() => { for (let i=0; i<20; i++) galleryStep(.05); }")
    assert await page.evaluate("!snow.scene.getObjectByName('Kicked snow').visible")
    before = await page.evaluate("checkSnowLook(true)")
    await locked_move(page, 404, 232, 84, 32)
    after = await page.evaluate("before => { galleryStep(.05); return checkSnowLook(true, before); }", before)
    await page.keyboard.press("Escape")
    await page.wait_for_function("!document.pointerLockElement", polling=20, timeout=3000)
    await page.mouse.move(480, 215)
    await page.evaluate("after => { galleryStep(.05); checkSnowLook(false, after); }", after)
    await page.mouse.click(320, 200)
    await page.wait_for_function("document.pointerLockElement === snow.renderer.domElement", polling=20, timeout=3000)
    await page.evaluate("window.dispatchEvent(new Event('blur'))")
    await page.wait_for_function("!document.pointerLockElement", polling=20, timeout=3000)
    await page.evaluate("checkSnowLook(false)")

    # Embedded documents may refuse native lock. Check the actual cursor
    # style too, since the viewer applies an inline cursor on this canvas.
    await page.evaluate("""() => {
        snow.renderer.domElement.requestPointerLock = async () => {
            throw new DOMException("Embedded preview", "WrongDocumentError");
        };
    }""")
    await page.mouse.click(320, 200)
    before = await page.evaluate("checkSnowLook(true, null, true)")
    await page.mouse.move(385, 225, steps=4)
    await page.evaluate("v => { galleryStep(.05); checkSnowLook(true, v, true); }", before)
    await page.evaluate("document.querySelector('#pause').click()")
    await page.evaluate("checkSnowLook(false)")
    await page.evaluate("document.querySelector('#pause').click()")
    await page.mouse.click(320, 200)
    await page.evaluate("checkSnowLook(true, null, true)")
    await page.mouse.move(920, 550)
    await page.evaluate("checkSnowLook(false)")


async def main():
    async with async_playwright() as driver:
        args = ["--enable-webgl", "--use-angle=d3d11"] if os.name == "nt" else ["--enable-unsafe-swiftshader"]
        if X11:
            # Use SwiftShader for WebGL and keep Xvfb desktop compositing on the CPU.
            args += ["--use-gl=angle", "--use-angle=swiftshader", "--disable-gpu-compositing"]
        browser = await driver.chromium.launch(headless=not X11, args=args)
        try:
            # Snow spray is deliberately disabled for reduced motion.
            page = await browser.new_page(viewport={"width": 1152, "height": 760}, reduced_motion="no-preference")
            page.on("console", lambda message: print(message.text, flush=True)
                    if "context lost" in message.text.lower() or message.type == "error" else None)
            await page.add_init_script(CAPTURE["INIT"])
            await page.add_init_script(PROBE)
            await page.add_init_script(SHADOW_PROBE)
            await exercise(page)
        finally:
            await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
