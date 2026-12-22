"""Toolbar popups are mutually exclusive; closing a menu preserves its render mode."""
import asyncio
import os
import runpy
from pathlib import Path
from playwright.async_api import async_playwright, expect

BASE = os.environ.get("PROPERTY_BASE_URL", "http://localhost:5189/GameDev-AI/").rstrip("/") + "/"
CAPTURE = runpy.run_path(str(Path(__file__).resolve().parents[2] / "tools/capture-effect-covers.py"))
CASES = [
    ("unity", "c0a98ebe50e106b4b80c9f737e91af2d"),
    ("urp", "18868216aa4d9524784df7ef8823a887"),
    ("skills", "sdf-particle-collision"),
]

async def verify(page, source, key):
    url = CAPTURE["default_url"](BASE, source, key) + ("&t=0" if source == "unity" else "&paused=1&time=0")
    await CAPTURE["open_preview"](page, BASE, source, key, url)
    print("Ready", source, key, flush=True)
    surface = page.locator(".preview-workspace").first
    toolbar = surface.locator(".preview-utilities")
    buttons = {
        "performance": toolbar.locator(".preview-performance-toggle"),
        "debug": toolbar.locator(".preview-debug-toggle"),
        "guide": toolbar.locator(".learning-trigger"),
        "inspector": toolbar.locator(".preview-panel-toggle"),
        "scene": toolbar.locator(".preview-scene-toggle"),
    }
    for button in buttons.values():
        await expect(button).to_have_count(1)
    async def only(name):
        for label, button in buttons.items():
            await expect(button).to_have_attribute("aria-expanded", str(label == name).lower())
        assert await page.locator("dialog.learning-reader[open]").count() == int(name == "guide")
        await expect(surface).to_have_attribute("data-inspector-open", str(name in ("inspector","scene")).lower())
        await expect(surface).to_have_attribute("data-scene-panel-open", str(name == "scene").lower())
        assert await surface.locator(".preview-performance:not([hidden])").count() == int(name == "performance")
        assert await surface.locator(".preview-debug-menu:not([hidden])").count() == int(name == "debug")
    await only(None)
    # Hover switches immediately without taking keyboard focus. A subsequent
    # click pins the preview instead of undoing the pointer-enter action.
    await page.evaluate("window.focusBeforeHover = document.activeElement")
    for name, button in buttons.items():
        await button.hover()
        await only(name)
        assert await page.evaluate("document.activeElement === window.focusBeforeHover")
    await buttons["scene"].click()
    area = await surface.bounding_box()
    await page.mouse.move(area["x"] + 50, area["y"] + area["height"] / 2)
    await page.wait_for_timeout(500)
    await only("scene")
    await buttons["scene"].click()
    await only(None)
    # All twenty ordered transitions, including closing the same entry.
    for first in buttons:
        for second in buttons:
            if first == second:
                continue
            await buttons[first].evaluate("e=>e.click()")
            await only(first)
            await buttons[second].evaluate("e=>e.click()")
            await only(second)
            await buttons[second].evaluate("e=>e.click()")
            await only(None)
    await buttons["debug"].evaluate("e=>e.click()")
    menu = surface.locator(".preview-debug-menu")
    mode = menu.locator('[data-mode="overdraw"]')
    if await mode.is_disabled():
        mode = menu.locator('[data-mode="scene-color"]')
    if not await mode.is_disabled():
        chosen = await mode.get_attribute("data-mode")
        await mode.evaluate("e=>e.click()")
        await only(None)
        await buttons["inspector"].evaluate("e=>e.click()")
        await only("inspector")
        await expect(surface).to_have_attribute("data-debug-view", chosen)
        await buttons["performance"].evaluate("e=>e.click()")
        await only("performance")
        await expect(surface).to_have_attribute("data-debug-view", chosen)
        await buttons["debug"].evaluate("e=>e.click()")
        await only("debug")
        await expect(menu.locator(f'[data-mode="{chosen}"]')).to_have_attribute("aria-pressed", "true")
        await menu.locator('[data-mode="normal"]').evaluate("e=>e.click()")
        await only(None)
    # The edge-hover inspector must never interrupt another active popup.
    await buttons["performance"].evaluate("e=>e.click()")
    rect = await surface.bounding_box()
    await page.mouse.move(rect["x"] + rect["width"] - 5, rect["y"] + rect["height"] / 2)
    await page.wait_for_timeout(450)
    await only("performance")
    await buttons["guide"].evaluate("e=>e.click()")
    await only("guide")
    await page.keyboard.press("Escape")
    await only(None)
    print(f"PASS {source}:{key} | 20 ordered transitions, toggles, debug preservation, hover and Escape", flush=True)

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--enable-unsafe-swiftshader"])
        context = await browser.new_context(viewport={"width": 1280, "height": 820}, reduced_motion="reduce")
        await context.add_init_script(CAPTURE["CLOCK"])
        page = await context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        try:
            for source, key in CASES:
                await verify(page, source, key)
            assert not errors, errors
        finally:
            await context.close()
            await browser.close()

if __name__ == "__main__":
    asyncio.run(main())
