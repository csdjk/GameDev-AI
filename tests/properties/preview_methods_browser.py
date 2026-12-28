"""Merged methods share one gallery viewer and stay linkable on their own."""
import os
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


BASE = os.environ["PROPERTY_BASE_URL"].rstrip("/") + "/"
MESH = "ab82e2835bc186f479da67793983cc03"
TRANSITION = "0d52e1bdb3162e043a9369d8d93b207c"
CLOTH = "0b2ca8cf86a0368469dbe18ca15e50b2"
EMBLEM = "97a518458138f95438a14da6e21b0ba0"
MENU = "[data-preview-methods]"


def catalog(page):
    # A former title can be a substring of several live titles.
    page.goto(BASE + "?lang=zh&q=描边#catalog")
    first = page.locator(".effect-card .effect-open").first
    expect(first).to_be_visible(timeout=30000)
    assert "f25d6d40072c1c142b24c4680c90df13" in first.get_attribute("href")

    # Both a camera-color outline and a depth-based rim are post passes,
    # even though their primary categories are VFX and lighting.
    for lang, suffix in [("zh", "（后处理）"), ("en", " (Post effects)")]:
        page.goto(BASE + f"?lang={lang}&tag=post-process&shown=192#catalog")
        expect(page.locator("#results")).to_have_attribute("aria-busy", "false", timeout=30000)
        titles = page.locator(".effect-card h3").all_text_contents()
        assert titles and all(t.endswith(suffix) and t.count(suffix) == 1 for t in titles)
        for key in ("6c8f252181f283b458a1496325371916", "c74139dce29e8764eab5360e9ae0e6c4"):
            expect(page.locator(f'.effect-card[data-case-id="{key}"]')).to_have_count(1)
        expect(page.locator('.effect-card[data-case-id="msaa"]')).to_have_count(0)


def standalone(page):
    page.goto(BASE + f"effects/?collection=unity&case={MESH}&lang=zh&q=溶解")
    expect(page.locator("html")).to_have_attribute("data-preview-ready", "true", timeout=45000)
    menu = page.locator(MENU)
    summary = menu.locator("summary")
    summary.focus()
    page.keyboard.press("Enter")
    expect(menu).to_have_attribute("open", "")
    page.keyboard.press("Escape")
    expect(summary).to_be_focused()
    expect(menu.locator("nav")).to_be_hidden()
    summary.click()
    menu.locator(f'a[href*="{TRANSITION}"]').click()
    expect(menu.locator('[aria-current="page"]')).to_have_text("画面转场", timeout=45000)
    expect(page.locator("html")).to_have_attribute("data-preview-ready", "true", timeout=45000)
    params = parse_qs(urlsplit(page.url).query)
    assert params["case"] == [TRANSITION] and params["q"] == ["溶解"]
    assert page.title().count("（后处理）") == 1
    assert page.locator(".effect-heading h1").inner_text().endswith("（后处理）")
    expect(page.locator(".gallery-preview-frame")).to_have_count(0)
    page.go_back()
    expect(menu.locator('[aria-current="page"]')).to_have_text("模型扩散", timeout=45000)
    assert "（后处理）" not in page.title()


def gallery(page):
    page.goto(BASE + "?lang=zh&q=溶解#catalog")
    link = page.locator(".effect-card .effect-open").first
    expect(link).to_be_visible(timeout=30000)
    assert MESH in link.get_attribute("href")
    link.click()
    frame = page.locator(".gallery-preview-frame")
    child = page.frame_locator(".gallery-preview-frame")
    menu = child.locator(MENU)
    expect(menu.locator('[aria-current="page"]')).to_have_text("模型扩散", timeout=45000)
    expect(frame).to_have_attribute("data-preview-ready", "true", timeout=45000)
    for key, name in [(TRANSITION, "画面转场"), (CLOTH, "布料燃烧"), (EMBLEM, "徽章消散"), (MESH, "模型扩散")]:
        menu.locator("summary").click()
        menu.locator(f'a[href*="{key}"]').click()
        expect(menu.locator('[aria-current="page"]')).to_have_text(name, timeout=45000)
        expect(frame).to_have_attribute("data-preview-ready", "true", timeout=45000)
        expect(frame).to_have_count(1)
        assert frame.evaluate("f => f.title === f.contentDocument.title")
        stack = page.evaluate("history.state.galleryPreviewStack")
        assert len(stack) == 1 and key in stack[0]
    page.keyboard.press("Escape")
    expect(page.locator("dialog.gallery-preview-dialog")).to_be_hidden()
    expect(link).to_be_focused()


def main():
    with sync_playwright() as pw, pw.chromium.launch(args=["--enable-unsafe-swiftshader"]) as browser:
        with browser.new_context(viewport={"width": 390, "height": 844},
                                 has_touch=True, reduced_motion="reduce") as ctx:
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            catalog(page)
            standalone(page)
            gallery(page)
            assert not errors, errors
            print("Merged preview links, keyboard, title, same-viewer switches and gallery return passed")


if __name__ == "__main__":
    main()

