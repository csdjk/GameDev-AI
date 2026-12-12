"""Regression for author defaults. Uses the real local admin endpoint, then restores test records."""
import asyncio
import json
import runpy
import sys
from pathlib import Path
from urllib.parse import urlencode
from playwright.async_api import async_playwright

W = runpy.run_path(str(Path(__file__).with_name("verify-water-input.py")))
site = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5189/GameDev-AI/").rstrip("/") + "/"
origin = site.split("/GameDev-AI/")[0]
api = site + "__admin/preview-defaults"
key = W["SURFACES"]["Unity water contacts"][1]
effect = "unity:" + key

async def set_field(page, selector, value):
    field = page.locator(selector)
    assert await field.count() == 1, (selector, await field.count())
    await field.evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));galleryStep(0);galleryStep(0);}", str(value))

async def registry(ctx):
    response = await ctx.request.get(site + "preview-defaults.json")
    assert response.ok, await response.text()
    return (await response.json())["defaults"]

async def post(ctx, key, expected, values, headers=None):
    return await ctx.request.post(api, headers=headers or {"Origin": origin}, data={"key": key, "expected": expected, "values": values})

async def main():
    async with async_playwright() as pw:
        async with await pw.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"]) as browser:
            ctx = await browser.new_context(viewport={"width": 1152, "height": 710})
            await ctx.add_init_script(W["capture"]["CLOCK"])
            page = await ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            before = await registry(ctx)
            original = before.get(effect)
            stored = None
            foam = '#properties input[data-parameter="Contact foam width"]'
            try:
                await W["capture"]["open_preview"](page, site, "unity", key)
                await page.locator('[data-preview-defaults="save"]').wait_for(state="attached")
                await set_field(page, foam, .23)
                await set_field(page, "#studio-exposure", .65)
                await set_field(page, "#studio-grid", 35)
                async with page.expect_response(lambda r: r.url == api and r.request.method == "POST") as pending:
                    await page.locator('[data-preview-defaults="save"]').evaluate("b=>b.click()")
                response = await pending.value
                assert response.ok, response.status
                stored = (await registry(ctx)).get(effect)
                assert stored and any(p[0] == "edit" and json.loads(p[1])[1:] == ["Contact foam width", .23] for p in stored), stored
                assert ["studio.exposure", "0.65"] in stored and ["studio.grid", "35"] in stored, stored
                assert any(p[0] == "camera" for p in stored), stored
                print("UI save persisted material, scene and camera values", flush=True)
                await page.close()
                page = await ctx.new_page()
                page.on("pageerror", lambda e: errors.append(str(e)))
                await W["capture"]["open_preview"](page, site, "unity", key)
                assert await page.locator(foam).input_value() == "0.23"
                assert await page.locator("#studio-exposure").input_value() == "0.65"
                assert await page.locator("#studio-grid").input_value() == "35"
                await set_field(page, foam, .31)
                await set_field(page, "#studio-exposure", 1.2)
                await page.locator('[data-history-action="reset"]').evaluate("b=>b.click()")
                await page.evaluate("galleryStep(0);galleryStep(0)")
                assert await page.locator(foam).input_value() == "0.23"
                await page.locator(".studio-reset").evaluate("b=>b.click()")
                await page.evaluate("galleryStep(0);galleryStep(0)")
                assert await page.locator("#studio-exposure").input_value() == "0.65"
                print("Reopening and both scoped resets use saved values", flush=True)
                other = await ctx.new_page()
                otherkey = W["SURFACES"]["Unity particle water"][1]
                await W["capture"]["open_preview"](other, site, "unity", otherkey)
                if "unity:" + otherkey not in before:
                    assert await other.locator(foam).input_value() == "0.1"
                await other.close()
                explicit = site + "effects/?" + urlencode(dict(case=key, collection="unity", lang="en", compare=0,
                    edit=json.dumps(["Water appearance", "Contact foam width", .35]), **{"studio.exposure": "1.1"}))
                await W["capture"]["open_preview"](page, site, "unity", key, explicit)
                assert await page.locator(foam).input_value() == "0.35"
                assert await page.locator("#studio-exposure").input_value() == "1.1"
                await page.locator('[data-history-action="reset"]').evaluate("b=>b.click()")
                assert await page.locator(foam).input_value() == "0.23"
                assert (await post(ctx, effect, stored, None, {"Origin": "https://invalid.example"})).status == 403
                assert (await post(ctx, effect, stored, None, {"Origin": origin, "X-Forwarded-For": "127.0.0.1"})).status == 403
                assert (await post(ctx, effect, None, [["studio.exposure","1.5"]])).status == 409
                print("Effect isolation, share precedence, write authorization and conflict rejection", flush=True)
                await page.locator('[data-preview-defaults="restore"]').wait_for(state="attached")
                page.once("dialog", lambda dialog: dialog.accept())
                async with page.expect_response(lambda r: r.url == api and r.request.method == "POST") as pending:
                    await page.locator('[data-preview-defaults="restore"]').evaluate("b=>b.click()")
                assert (await pending.value).ok
                assert effect not in await registry(ctx)
                stored = None
                await page.close()
                page = await ctx.new_page()
                page.on("pageerror", lambda e: errors.append(str(e)))
                await W["capture"]["open_preview"](page, site, "unity", key)
                assert await page.locator(foam).input_value() == "0.1"
                print("Restore original removes override and reloads authored defaults", flush=True)
                assert not errors, errors
            finally:
                current = (await registry(ctx)).get(effect)
                if current == stored:
                    if current != original:
                        response = await post(ctx, effect, current, original)
                        assert response.ok, await response.text()
                    print("Test record restored", flush=True)
                else:
                    print("Record changed externally; leaving it intact", flush=True)
            await ctx.close()

if __name__ == "__main__":
    asyncio.run(main())
