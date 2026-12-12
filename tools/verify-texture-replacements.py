"""Verify local input and drop, GPU-visible changes and history in paused public previews."""
import argparse
from io import BytesIO
from urllib.parse import urljoin

from PIL import Image, ImageChops
from playwright.sync_api import expect, sync_playwright


WATER = "effects/?collection=unity&case=c0a98ebe50e106b4b80c9f737e91af2d&lang=zh&t=.42"
SCENES = [
    ("Water normal", WATER, "_NormalTex", "drop"),
    ("Water panorama", WATER, "_Cubemap", "picker"),
    ("URP ice", "effects/?collection=urp&case=665b84ea3fd46bd4caae9d4f3b7e3024&lang=zh&paused=1&time=.42", "dataMap", "drop"),
    ("Ink", "ink-slash/?lang=zh&t=2.24", "brush", "picker"),
    ("UV painter", "effects/?collection=unity&case=72710755992a814439295f6f8fe368f9&lang=zh", "_MainTex", "drop"),
    ("MatCap", "effects/?collection=unity&case=1293db7987a8c2f4e8d21f42d946a5ed&lang=zh&t=.42", "_MatcapTex", "drop"),
]


def snapshot(canvas):
    # Allow the paused renderer to settle. Exclude inspector, HUD and playback controls.
    canvas.page.wait_for_timeout(500)
    frame = Image.open(BytesIO(canvas.screenshot())).convert("RGB")
    return frame.crop((10, 140, frame.width - 415, frame.height - 90))


def changes(a, b):
    return sum(ImageChops.difference(a, b).convert("L").histogram()[6:])


def verify(page, site, name, route, key, mode):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto(urljoin(site, route), wait_until="domcontentloaded")
    ready = "#preview-stage[data-ready=true], #stage[data-ready=true], #ink-effect-parameters [data-texture-slot]"
    page.locator(ready).first.wait_for(state="attached", timeout=60000)
    if not page.locator(".preview-floating-inspector").first.is_visible():
        page.locator(".preview-panel-toggle").click()
    rows = page.locator(f'[data-texture-slot="{key}"]')
    row = rows.first
    expect(row).to_be_visible()
    if route == WATER:
        expect(page.locator('[data-texture-slot="_RingTex"] input')).to_have_count(0)
    if key == "_MatcapTex":
        expect(rows).to_have_count(4)

    data = BytesIO()
    Image.new("RGB", (64, 32), "#c51af8").save(data, "PNG")
    filename = "测试替换.png"
    canvas = page.locator(".preview-workspace canvas").first
    baseline = rows.all_text_contents()
    quick = page.locator(".replay-quick")
    expect(quick).to_have_count(1)
    expect(quick).to_have_js_property("hidden", True)
    original = snapshot(canvas)
    if mode == "picker":
        with page.expect_file_chooser() as event:
            row.locator(".texture-slot-upload").click()
        event.value.set_files({"name": filename, "mimeType": "image/png", "buffer": data.getvalue()})
    else:
        transfer = page.evaluate_handle("""([name, bytes]) => {
            const data = new DataTransfer();
            data.items.add(new File([new Uint8Array(bytes)], name, {type:'image/png'}));
            return data;
        }""", [filename, list(data.getvalue())])
        row.dispatch_event("dragover", {"dataTransfer": transfer})
        assert row.evaluate("el=>el.classList.contains('drag-over')")
        row.dispatch_event("drop", {"dataTransfer": transfer})
        transfer.dispose()

    reset = row.locator(".texture-slot-reset")
    expect(reset).to_have_count(1)
    expect(row).to_contain_text(filename)
    expect(quick).to_have_js_property("hidden", False)
    assert row.locator("img").evaluate("async img=>{await img.decode();return img.naturalWidth===64}")
    assert rows.all_text_contents()[1:] == baseline[1:], "Unrelated materials changed"
    replaced = snapshot(canvas)
    delta = changes(original, replaced)
    assert delta > 1000, (name, "No visible change", delta)
    page.keyboard.press("Control+z")
    expect(reset).to_have_count(0)
    assert rows.all_text_contents() == baseline
    page.keyboard.press("Control+y")
    expect(reset).to_have_count(1)
    if name == "UV painter":
        # Wait until the redo has been drawn before the first raycast.
        assert changes(replaced, snapshot(canvas)) < delta * .05, "Redo did not redraw the base"
        box = canvas.bounding_box()
        x = box["x"] + box["width"] * .5
        y = box["y"] + box["height"] * .5
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 55, y + 25, steps=3)
        page.mouse.up()
        painted = snapshot(canvas)
        assert changes(replaced, painted) > 500, "Painting did not update the uploaded base"
        reset.click()
        assert changes(original, snapshot(canvas)) > 500, "Base reset erased the brush strokes"
        page.keyboard.press("Control+z")
        expect(reset).to_have_count(1)
        assert changes(painted, snapshot(canvas)) < delta * .05, "Undo lost the brush strokes"
        page.get_by_role("button", name="清空改动").click()
        assert changes(replaced, snapshot(canvas)) < delta * .05, "Clearing strokes lost the uploaded base"
    reset.click()
    expect(reset).to_have_count(0)
    assert rows.all_text_contents() == baseline
    expect(quick).to_have_js_property("hidden", True)
    remaining = changes(original, snapshot(canvas))
    assert remaining < delta * .05, (name, "Original pixels not restored", remaining, delta)
    assert not errors, errors
    print(f"{name} ({mode}) changed {delta} pixels, {remaining} after reset. Undo/redo passed.", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    base = parser.parse_args().site.rstrip("/") + "/"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--enable-webgl", "--enable-unsafe-swiftshader"])
        for case in SCENES:
            page = browser.new_page(viewport={"width": 1190, "height": 834}, color_scheme="dark")
            try:
                verify(page, base, *case)
            finally:
                page.close()
        browser.close()
