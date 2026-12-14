"""Fixed-frame regression for the local preview. Requires Pillow and Playwright."""
from pathlib import Path
import argparse
import base64
import io
import json
from urllib.parse import urlencode

from PIL import Image, ImageChops, ImageDraw, ImageStat
from playwright.sync_api import sync_playwright


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("url", help="The normal preview URL, without query parameters")
    parser.add_argument("--comparison", type=Path, help="Optional path for the A/B image")
    args = parser.parse_args()
    entry = json.loads(Path(__file__).resolve().parents[1].joinpath("entry.json").read_text("utf8"))
    assert len({control["key"] for control in entry["controls"]}) == len(entry["controls"])
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
        desktop = browser.new_page(viewport={"width": 960, "height": 690}, device_scale_factor=1)
        errors = []
        desktop.on("pageerror", lambda e: errors.append(str(e)))
        desktop.on("console", lambda e: errors.append(e.text) if e.type in ("error", "warning")
                   and ("Shader Error" in e.text or "GL_INVALID" in e.text or "WebGL:" in e.text) else None)
        desktop.goto(args.url + "?" + urlencode({"lang": "zh", "capture": 1}))
        desktop.wait_for_function("!!window.__atlasCapture && document.documentElement.dataset.previewReady==='true'")

        def frame(value):
            raw = desktop.evaluate(
                """async (lens) => {
                   await window.__atlasCapture(1.55,{lens,burst:0,jetIntensity:.35,sparks:55});
                   return document.getElementById('demo-canvas').toDataURL().split(',')[1];
                 }""", value)
            return Image.open(io.BytesIO(base64.b64decode(raw))).convert("RGB")

        unlensed, lensed, reset = (frame(value) for value in [0, 1, 0])
        assert ImageChops.difference(unlensed, reset).getbbox() is None, "toggle must be reversible"
        diff = ImageChops.difference(unlensed, lensed)
        w, h = lensed.size
        cx, cy = w // 2, h // 2
        mask = Image.new("L", (w, h))
        draw = ImageDraw.Draw(mask)
        draw.ellipse((cx-174, cy-174, cx+174, cy+174), fill=255)
        draw.ellipse((cx-61, cy-61, cx+61, cy+61), fill=0)
        near = sum(ImageStat.Stat(diff, mask=mask).mean) / 3
        core = diff.crop((cx-10, cy-10, cx+10, cy+10))
        far_mask = Image.new("L", (w, h), 255)
        ImageDraw.Draw(far_mask).ellipse((cx-420, cy-420, cx+420, cy+420), fill=0)
        far = sum(ImageStat.Stat(diff, mask=far_mask).mean) / 3
        # The lens must sample the real studio floor below the disk, not
        # just emit a different color from the black-hole geometry.
        grid_roi = (cx+42, cy+102, cx+148, cy+157)
        grid_shift = sum(ImageStat.Stat(diff.crop(grid_roi)).mean) / 3
        assert grid_shift > .6, f"nearby scene grid should visibly shift, mean RGB delta {grid_shift}"
        assert near > 1, f"lens must change the nearby background, mean RGB delta {near}"
        assert core.getbbox() is None, "the black core may not brighten or move"
        assert far < .40, f"far field should remain stable, mean RGB delta {far}"

        for width,height in [(1440,900),(390,844)]:
            page = browser.new_page(viewport={"width":width,"height":height}, device_scale_factor=1,
                                    has_touch=width<500, reduced_motion="reduce" if width<500 else "no-preference")
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(args.url + "?" + urlencode({"lang":"zh","paused":1,"time":1.55,"lens":0}))
            page.wait_for_function("document.querySelector('#preview-stage')?.dataset.ready==='true'")
            assert page.evaluate("document.body.scrollWidth <= innerWidth")
            page.locator('button[aria-label="效果参数"]').click()
            lens = page.locator('#control-lens')
            assert float(lens.input_value()) == 0
            lens.press("End")
            assert float(lens.input_value()) == 1.6
            page.reload()
            page.wait_for_function("document.querySelector('#preview-stage')?.dataset.ready==='true'")
            if not lens.is_visible():
                page.locator('button[aria-label="效果参数"]').click()
            assert float(lens.input_value()) == 1.6, "share URL must preserve the lens value"
            page.close()
        assert not errors, errors
        print(f"{w}x{h}; near-field RGB shift {near:.3f}, far-field {far:.3f}, grid {grid_shift:.3f}; core and reset match; desktop and narrow controls OK")

    if args.comparison:
        panel=(640,360)
        sheet=Image.new("RGB",(1280,402),(7,11,22))
        d=ImageDraw.Draw(sheet)
        for i,(title,im) in enumerate([("LENS OFF  /  0",unlensed),("LENS ON  /  1",lensed)]):
            x=i*640
            d.text((x+16,15),title,fill=(234,240,253))
            sheet.paste(im.resize(panel,Image.Resampling.LANCZOS),(x,42))
        args.comparison.parent.mkdir(parents=True,exist_ok=True)
        sheet.save(args.comparison,quality=94)


if __name__ == "__main__":
    main()
