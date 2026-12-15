"""Check GPU submission when gallery previews play, leave the viewport, and pause."""
import argparse
import asyncio
import runpy
from pathlib import Path

from playwright.async_api import async_playwright


CAPTURE = runpy.run_path(str(Path(__file__).with_name("capture-effect-covers.py")))
CASES = [
    ("skills", "sdf-particle-collision"),
    ("urp", "63196961dad9e694f855ee7003ae6361"),  # HBAO
    ("unity", "c0a98ebe50e106b4b80c9f737e91af2d"),  # interactive pool
    ("skills", "ink-slash"),
]
COUNT_DRAWS = """
  window.previewDraws = 0;
  for (const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']) {
    const original = WebGL2RenderingContext.prototype[name];
    WebGL2RenderingContext.prototype[name] = function(...args) {
      if (this.canvas.isConnected) window.previewDraws++;
      return original.apply(this, args);
    };
  }
"""


async def count_frames(page, count=5):
    return await page.evaluate("""count => {
      const before = previewDraws;
      for (let i = 0; i < count; i++) galleryStep(.016);
      return previewDraws - before;
    }""", count)


async def check_case(page, base, collection, slug):
    stage = await CAPTURE["open_preview"](page, base, collection, slug)
    canvas = page.locator(stage + " canvas").first
    await canvas.evaluate("el => el.scrollIntoView({block:'center',behavior:'instant'})")
    await page.evaluate("galleryComposited()")
    assert await count_frames(page) > 0, slug + " missing active preview"

    # Make room for a complete scroll past the stage on short desktop layouts.
    await page.evaluate("""() => {
      const spacer = document.createElement('div');
      spacer.style.height = '2400px';
      document.body.append(spacer);
      window.scrollTo({top: document.body.scrollHeight, behavior:'instant'});
    }""")
    await page.evaluate("galleryComposited()")
    assert await canvas.evaluate("el => el.getBoundingClientRect().bottom <= 0"), slug
    assert await count_frames(page) == 0, slug + " still draws offscreen"

    await canvas.evaluate("el => el.scrollIntoView({block:'center',behavior:'instant'})")
    await page.evaluate("galleryComposited()")
    assert await count_frames(page) > 0, slug + " failed to resume"

    await page.locator("#pause").evaluate("button => button.click()")
    await count_frames(page, 32)  # Allow temporal sampling or damping to converge.
    assert await count_frames(page) == 0, slug + " still draws a settled, paused frame"
    await page.locator("#focus-subject").evaluate("button => button.click()")
    assert await count_frames(page) > 0, slug + " ignored a paused camera change"
    print(slug + " passed", flush=True)


async def check_static_calibration(page, base):
    await CAPTURE["open_preview"](page, base, "skills", "vignette")
    await page.locator("#demo-canvas").scroll_into_view_if_needed()
    await page.evaluate("galleryComposited()")
    pause = page.locator("#pause")
    await count_frames(page, 32)
    assert await pause.is_hidden() and await count_frames(page) == 0
    await page.locator("#focus-subject").evaluate("button => button.click()")
    assert await count_frames(page) > 0, "Static calibration ignored camera refocus"

    grain = page.locator("#studio-grain")
    for amount in [0.7, 0]:
        await grain.evaluate("""(slider, value) => {
          slider.value = value;
          slider.dispatchEvent(new Event('input', {bubbles: true}));
        }""", amount)
        await count_frames(page, 4)
        if amount:
            assert await pause.is_visible() and await count_frames(page) > 0
        else:
            assert await pause.is_hidden() and await count_frames(page) == 0
    print("Static calibration and temporal override passed", flush=True)


async def run(base):
    async with async_playwright() as playwright:
        async with await playwright.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"]) as browser:
            context = await browser.new_context(viewport={"width": 980, "height": 620})
            await context.add_init_script(CAPTURE["CLOCK"] + COUNT_DRAWS)
            page = await context.new_page()
            for collection, slug in CASES:
                await check_case(page, base, collection, slug)
            await check_static_calibration(page, base)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", help="Running gallery base URL")
    asyncio.run(run(parser.parse_args().site.rstrip("/") + "/"))
