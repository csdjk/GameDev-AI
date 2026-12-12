"""Verify that a copied effect preview opens with the same settings on a clean session."""
import argparse
import asyncio
import runpy
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from PIL import ImageChops, ImageStat
from playwright.async_api import async_playwright

capture = runpy.run_path(str(Path(__file__).with_name("capture-effect-covers.py")))
FILM = "78a6f75efd6ad1946875c0a0e01c5de8"


async def session(browser):
    context = await browser.new_context(viewport={"width": 1152, "height": 770})
    await context.add_init_script(capture["CLOCK"])
    await context.add_init_script("""Object.defineProperty(navigator,'clipboard',{value:{
      writeText:async value=>{window.copiedPreview=value}
    }});""")
    return context


async def snapshot(page, stage):
    await page.evaluate("""async () => {
      for(let i=0;i<8;i++){galleryStep(0);await galleryComposited()}
    }""")
    return await capture["frame"](page, None, stage, False)


async def copied_link(page, button):
    await page.evaluate("window.copiedPreview = null")
    await button.click()
    await page.wait_for_function("typeof window.copiedPreview === 'string'")
    return await page.evaluate("window.copiedPreview")


async def verify(browser, base, collection, key):
    ink = key == "ink-slash"
    first, second = await session(browser), await session(browser)
    try:
        page = await first.new_page()
        url = capture["default_url"](base, collection, key) + "&t=1.337&studio.saturation=1.2"
        stage = await capture["open_preview"](page, base, collection, key, url)
        button = "#ink-share" if ink else "#share"
        if ink:
            await page.locator("#ink-label-radius").wait_for(state="attached")
            await page.locator("#stage .viewport").hover()
            await page.locator("#slow").click()
            control = page.locator("#width")
        else:
            control = page.locator("#properties input[type=range]").first
        original_value = await control.input_value()
        await control.evaluate("""e=>{
          const low=Number(e.min), high=Number(e.max);
          e.value=String(+e.value<(low+high)/2?high:low);
          for(const type of ['input','change']) e.dispatchEvent(new Event(type,{bubbles:true}));
        }""")
        value = await control.input_value()
        assert value != original_value
        canvas = page.locator(stage + " canvas").first
        await canvas.scroll_into_view_if_needed()
        rect = await canvas.bounding_box()
        x, y = rect["x"] + rect["width"] * .5, rect["y"] + rect["height"] * .5
        await page.mouse.move(x, y)
        await page.mouse.down(button="right")
        await page.mouse.move(x + 86, y - 33, steps=8)
        await page.mouse.up(button="right")
        await page.mouse.wheel(0, -160)
        # Settle orbit damping at a fixed simulation time.
        await page.evaluate("""async()=>{for(let i=0;i<150;i++){
          galleryStep(0);if(i%8===0) await galleryComposited();
        }}""")
        link = await copied_link(page, page.locator(button))
        before = await snapshot(page, stage)
        params = parse_qs(urlsplit(link).query)
        assert "camera" in params and abs(float(params["t"][0])-1.337) < .001, params
        assert ("width" if ink else "edit") in params

        fresh = await second.new_page()
        stage = await capture["open_preview"](fresh, base, collection, key, link)
        if ink:
            await fresh.locator("#ink-label-radius").wait_for(state="attached")
            assert await fresh.locator("#slow").get_attribute("aria-pressed") == "true"
            field = fresh.locator("#width")
        else:
            assert await fresh.locator("#pause").get_attribute("aria-pressed") == "true"
            field = fresh.locator("#properties input[type=range]").first
        assert await field.input_value() == value, (key, value, await field.input_value())
        after = await snapshot(fresh, stage)
        delta = sum(ImageStat.Stat(ImageChops.difference(before, after)).mean) / 3
        assert delta < .2, (key, "mean pixel error after opening link", delta)
        again = parse_qs(urlsplit(await copied_link(fresh, fresh.locator(button))).query)
        pose = [float(v) for v in params["camera"][0].split(",")]
        restored = [float(v) for v in again["camera"][0].split(",")]
        assert len(pose) == len(restored) and max(abs(a-b) for a,b in zip(pose,restored)) < .00001
        # Clipboard denial must leave a visible, fully selected manual link.
        await fresh.evaluate("""() => {
          navigator.clipboard.writeText=async()=>{throw Error('denied')};
          document.execCommand=()=>false;
        }""")
        await fresh.locator(button).click()
        manual = fresh.locator("#ink-manual" if ink else "#manual-url")
        await manual.wait_for(state="visible")
        assert await manual.evaluate("el=>el===document.activeElement && el.selectionStart===0 && el.selectionEnd===el.value.length")
        print(f"{key}: fresh-session camera, time, edits and clipboard fallback passed (mean image error {delta:.4f})", flush=True)
    finally:
        await first.close()
        await second.close()


async def verify_without_webgl(browser, base):
    context = await session(browser)
    await context.add_init_script("""const get=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(kind,...args) {
          return kind.startsWith('webgl') ? null : get.call(this,kind,...args);
        };""")
    try:
        page = await context.new_page()
        for collection, key, status, button in (
            ("unity", FILM, "#stage[data-failed=true]", "#share"),
            ("skills", "ink-slash", "#error:not([hidden])", "#ink-share"),
        ):
            url = capture["default_url"](base, collection, key) + "&t=1.337&studio.exposure=1.25"
            await page.goto(url, wait_until="domcontentloaded")
            await page.locator(status).wait_for(state="attached")
            link = await copied_link(page, page.locator(button))
            assert parse_qs(urlsplit(link).query) == parse_qs(urlsplit(url).query), link
        print("Preview links remain shareable without WebGL", flush=True)
    finally:
        await context.close()


async def main(site):
    async with async_playwright() as playwright:
        async with await playwright.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"]) as browser:
            for source, key in (("unity", FILM), ("skills", "ink-slash")):
                await verify(browser, site.rstrip("/") + "/", source, key)
            await verify_without_webgl(browser, site.rstrip("/") + "/")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", help="Running gallery base URL")
    asyncio.run(main(parser.parse_args().site))
