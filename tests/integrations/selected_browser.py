"""Validate the selected GitHub integrations through their real catalog UI.
Usage: python tests/integrations/selected_browser.py http://127.0.0.1:4899/GameDev-AI/
"""
import json, sys
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright
from PIL import Image, ImageStat
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "Temp/selected-integrations"
SLUGS = ["vfx-portal", "mesh-particles", "sdf-particle-collision", "fog-of-war", "shader-variant-stripping"]
BASE = (sys.argv[1] if len(sys.argv)>1 else "http://127.0.0.1:4899/GameDev-AI/").rstrip("/") + "/"
OUT.mkdir(parents=True, exist_ok=True)
rows = []
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=["--enable-webgl", "--ignore-gpu-blocklist"])
    context = browser.new_context(viewport={"width":1440,"height":1000}, device_scale_factor=1, accept_downloads=True)
    for slug in SLUGS:
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type=="error" and ("Shader Error" in msg.text or "VALIDATE_STATUS" in msg.text) else None)
        entry = json.loads((ROOT / "skills" / slug / "entry.json").read_text(encoding="utf-8-sig"))
        page.goto(BASE + slug + "/?lang=zh", wait_until="domcontentloaded")
        page.wait_for_selector("#preview-stage[data-ready=true]", timeout=60000)
        page.wait_for_timeout(500)
        assert page.locator("h1").inner_text() == entry["title"]["zh"]
        assert page.locator("#controls [data-key]").count() == len(entry["controls"])
        screenshot = OUT / (slug + ".png")
        page.locator("#preview-stage").screenshot(path=str(screenshot))
        assert max(ImageStat.Stat(Image.open(screenshot).convert("RGB")).stddev)>2, slug+" blank"
        page.locator("#tab-resources").click()
        page.locator("#prompt-details summary").click()
        prompt = page.locator("#prompt-text").inner_text()
        assert len(prompt)>160 and "{{" not in prompt, slug+" unresolved prompt"
        links = page.locator(".sources a").evaluate_all("(a)=>a.map(x=>x.href)")
        assert len(links)==len(entry["sourcePaths"]), (slug,links)
        assert all(url.startswith(entry["sourceRepo"]+"/blob/"+entry["sourceRevision"]+"/") for url in links), (slug,links)
        assert page.locator(".resource-files a[href='"+entry["sourceRepo"]+"']").count()==1
        page.locator("#tab-parameters").click()
        if slug=="shader-variant-stripping":
            assert page.locator("#demo-layer").get_attribute("data-variant-retained")=="20"
            page.locator("#control-active").uncheck()
            assert page.locator("#demo-layer").get_attribute("data-variant-retained")=="48"
            page.locator("#control-active").check()
            page.locator("#control-reserveCharacter").uncheck()
            assert page.locator("#demo-layer").get_attribute("data-variant-retained")=="8"
            page.locator("#control-reserveCharacter").check()
            with page.expect_download() as download:
                page.get_by_role("button",name="导出报告",exact=True).click()
            dest = OUT / "shader-variant-report.json"
            download.value.save_as(str(dest))
            report=json.loads(dest.read_text())
            assert report["sampleOnly"] is True and report["total"]==48 and report["retained"]==20
            assert report["retained"]+report["removed"]==len(report["rows"])
        assert not errors, (slug,errors)
        rows.append({"slug":slug,"rendered":True,"controls":len(entry["controls"]),"sourceLinks":len(links),"prompt":True,"errors":errors})
        print("PASS "+slug, flush=True)
        page.close()
    page=context.new_page()
    for slug in SLUGS:
        entry=json.loads((ROOT/"skills"/slug/"entry.json").read_text(encoding="utf-8-sig"))
        page.goto(BASE+"?lang=zh&q="+quote(entry["title"]["zh"]), wait_until="domcontentloaded")
        page.wait_for_selector('#results[aria-busy="false"]',timeout=60000)
        assert page.locator('.effect-card[data-collection="skills"][data-case-id="'+slug+'"]').count()==1, "Missing/duplicate card "+slug
    for slug in ["rasterization","depth-buffer","perspective-correction","fog-of-war","shader-variants"]:
        page.goto(BASE+"terms/"+slug+"/?lang=zh",wait_until="domcontentloaded")
        page.wait_for_selector("h1",timeout=30000)
        assert len(page.locator("h1").inner_text())>0
        if slug in {"rasterization", "depth-buffer", "perspective-correction"}:
            terms = json.loads((ROOT / "website/content/terms.json").read_text(encoding="utf-8"))
            term = next(item for item in terms if item["slug"] == slug)
            notes = json.loads((ROOT / "website/content/term-explanations.json").read_text(encoding="utf-8"))[slug]
            assert page.locator(".term-definition").inner_text() == term["summary"]["zh"]
            assert page.locator(".try-panel p").inner_text() == term["tryIt"]["zh"]
            assert page.locator(".try-panel h2").inner_text() == "项目自查"
            assert page.locator("main a[href*='software-rasterizer/']").count() == 0, "Retired example " + slug
            page.get_by_role("button", name="术语说明", exact=True).click()
            page.locator("#learning-reader [data-reading='use']").wait_for(state="visible")
            assert page.locator("#learning-reader [data-reading='use']").inner_text() == notes["use"]["zh"]
            page.locator("#learning-reader details[open] [data-reading='principle']").wait_for(state="visible")
            assert page.locator("#learning-reader [data-reading='principle']").inner_text() == notes["principle"]["zh"]
            page.get_by_role("button", name="关闭说明", exact=True).click()
        else:
            page.locator("main a[href*='fog-of-war/'],main a[href*='shader-variant-stripping/']").first.wait_for(state="visible")
    page.close()
    mobile=browser.new_context(viewport={"width":390,"height":844},device_scale_factor=1,is_mobile=True,has_touch=True)
    page=mobile.new_page()
    for slug in ["fog-of-war","shader-variant-stripping"]:
        page.goto(BASE+slug+"/?lang=zh",wait_until="domcontentloaded")
        page.wait_for_selector("#preview-stage[data-ready=true]",timeout=60000)
        overflow=page.evaluate("document.documentElement.scrollWidth-innerWidth")
        assert overflow<=1,(slug,"mobile overflow",overflow)
        page.screenshot(path=str(OUT/(slug+"-mobile.png")),full_page=True)
    browser.close()
(OUT/"browser.json").write_text(json.dumps({"cases":rows,"gallery":len(SLUGS),"terms":5,"mobile":2},ensure_ascii=False,indent=2),encoding="utf-8")
print(f"PASS {len(SLUGS)} detail pages and searchable cards, 5 terms, 2 mobile layouts",flush=True)
