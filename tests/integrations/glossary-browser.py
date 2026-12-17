"""Read-only regression checks for the expanded glossary, against a running site.

python tests/integrations/glossary-browser.py --base http://127.0.0.1:4901/GameDev-AI/
Use --block-hmr only when checking the development server during content editing.
"""
import argparse
import json
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit
from playwright.sync_api import expect, sync_playwright

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/"Temp/glossary-expansion/browser"
TERMS=json.loads((ROOT/"website/content/terms.json").read_text("utf-8"))
NOTES=json.loads((ROOT/"website/content/term-explanations.json").read_text("utf-8"))
CATEGORIES=json.loads((ROOT/"website/content/glossary-categories.json").read_text("utf-8"))
PATHS=json.loads((ROOT/"website/content/glossary-paths.json").read_text("utf-8"))
BY_SLUG={term["slug"]:term for term in TERMS}
LOCALES=["en","zh","ja","ko","fr","de","es","pt-BR","pl","ru","sv","fi"]
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("--base",default="http://127.0.0.1:4901/GameDev-AI/")
parser.add_argument("--block-hmr",action="store_true")
parser.add_argument("--only",nargs="+")
ARGS=parser.parse_args()
BASE=ARGS.base.rstrip("/")+"/"
OUT.mkdir(parents=True,exist_ok=True)
sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")
expect.set_options(timeout=20000)

def context(browser,width=1440,theme="dark"):
    ctx=browser.new_context(viewport={"width":width,"height":1000},reduced_motion="reduce",device_scale_factor=1,color_scheme=theme)
    if ARGS.block_hmr:ctx.route_web_socket("**",lambda socket:None)
    return ctx

def errors_for(page):
    errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    return errors

def ready(page,route_path="terms/",**params):
    page.goto(BASE+route_path+"?"+urlencode({"lang":"zh",**params}),wait_until="domcontentloaded")
    expect(page.locator("[data-site-language]")).to_have_count(1)
    if route_path=="terms/":
        expect(page.locator("#term-grid")).to_be_visible()
        expect(page.locator("#search-status")).not_to_be_empty()
    else:
        expect(page.locator("#term-knowledge")).to_be_visible()
        expect(page.locator("#term-knowledge")).not_to_have_attribute("aria-busy","true")
    return page

def slugs(page):
    return page.locator("#term-grid > a.term-card").evaluate_all("cards=>cards.map(card=>new URL(card.href).pathname.split('/').filter(Boolean).at(-1))")

def in_category(term,category):
    return term["category"]==category or category in term.get("areas",[])

def assert_cards(page,expected):
    expect(page.locator("#term-grid > a.term-card")).to_have_count(min(24,len(expected)))
    actual=slugs(page)
    assert len(set(actual))==len(actual)
    assert set(actual)<=set(expected),(actual,expected)
    assert str(len(expected)) in page.locator("#search-status").inner_text()

def classification(browser):
    with context(browser) as ctx:
        page=ctx.new_page();errors=errors_for(page)
        ready(page)
        expect(page.locator("[data-domain]")).to_have_count(len(CATEGORIES))
        assert str(len(TERMS)) in page.locator("#term-all").inner_text()
        for category in CATEGORIES:
            button=page.locator('[data-domain="'+category+'"]')
            button.click()
            expect(button).to_have_attribute("aria-pressed","true")
            expected=[term["slug"] for term in TERMS if in_category(term,category)]
            assert expected
            assert_cards(page,expected)
            assert parse_qs(urlsplit(page.url).query)["category"]==[category]
        sample=BY_SLUG["color-contrast"]
        ready(page,category="ui-ux",topic=sample["topic"],level=sample["level"])
        expected=[term["slug"] for term in TERMS if in_category(term,"ui-ux") and term["topic"]==sample["topic"] and term["level"]==sample["level"]]
        assert_cards(page,expected)
        page.locator("#term-demo-filter").check()
        assert_cards(page,[slug for slug in expected if BY_SLUG[slug].get("lab") or slug=="hit-stop"])
        page.locator("#clear-browse").click()
        assert_cards(page,[term["slug"] for term in TERMS])
        ready(page,topic="systems")
        assert_cards(page,[term["slug"] for term in TERMS if term["topic"]=="systems"])
        ready(page,category="__proto__",topic="missing",level="constructor",path="missing",shown="-99")
        assert_cards(page,[term["slug"] for term in TERMS])
        assert not errors,errors
        return {"domains":len(CATEGORIES),"legacyTopic":"systems","invalidFacets":"normalized","errors":errors}

def browse_state(browser):
    with context(browser) as ctx:
        page=ctx.new_page();errors=errors_for(page)
        ready(page)
        for query,slug in [("Forward+","forward-plus-rendering"),("G-Buffer","g-buffer"),
                           ("HRTF","head-related-transfer-function"),("阴影痤疮","shadow-acne")]:
            page.locator("#search").fill(query)
            expect(page.locator("#term-grid .term-card").first).to_have_attribute("href",urlsplit(BASE).path+"terms/"+slug+"/?lang=zh")
        page.locator("#clear-browse").click()
        page.locator('[data-domain="ui-ux"]').click()
        page.locator('[data-domain="game-feel"]').click()
        page.go_back()
        expect(page.locator('[data-domain="ui-ux"]')).to_have_attribute("aria-pressed","true")
        page.locator("#clear-browse").click()
        page.locator(".glossary-paths > summary").click()
        for path in PATHS:
            page.locator('[data-path="'+path["id"]+'"]').click()
            assert slugs(page)==path["terms"]
        sample=BY_SLUG["color-contrast"]
        ready(page,category="ui-ux",topic=sample["topic"],level=sample["level"])
        page.locator("#search").fill(sample["title"]["zh"])
        expect(page.locator('.term-card[href*="/color-contrast/"]')).to_be_visible()
        before=page.url
        page.locator('.term-card[href*="/color-contrast/"]').click()
        preview=page.frame_locator(".gallery-preview-dialog iframe.gallery-preview-frame")
        expect(preview.locator("#term-practice")).to_be_attached()
        history_length=page.evaluate("history.length")
        preview.locator('.term-reading-nav a[href="#term-practice"]').click()
        assert preview.locator("#term-practice").evaluate("el=>el.ownerDocument.location.hash")=="#term-practice"
        assert page.evaluate("history.length")==history_length
        page.locator(".gallery-preview-close").click()
        expect(page.locator(".gallery-preview-dialog")).not_to_be_visible()
        expect(page).to_have_url(before)
        expect(page.locator("#search")).to_have_value(sample["title"]["zh"])
        with page.expect_navigation(wait_until="domcontentloaded"):
            page.locator("[data-site-language]").select_option("de")
        expect(page.locator("#term-grid")).to_be_visible()
        query=parse_qs(urlsplit(page.url).query)
        assert query["category"]==["ui-ux"] and query["topic"]==[sample["topic"]] and query["level"]==[sample["level"]]
        assert query["lang"]==["de"] and query["q"]==[sample["title"]["zh"]]
        expect(page.locator('.term-card[href*="/color-contrast/"]')).to_be_visible()
        page.reload(wait_until="domcontentloaded")
        expect(page.locator("#term-level")).to_have_value(sample["level"])
        expect(page.locator("#search")).to_have_value(sample["title"]["zh"])
        assert not errors,errors
        return {"learningPaths":len(PATHS),"filterBack":True,"sectionBack":True,"languageState":True,"reload":True}

def infinite_scroll(browser):
    with context(browser) as ctx:
        page=ctx.new_page();errors=errors_for(page)
        ready(page)
        expect(page.locator(".term-card")).to_have_count(24)
        page.evaluate("window.firstGlossaryCard=document.querySelector('.term-card')")
        page.locator(".term-card").last.scroll_into_view_if_needed()
        page.wait_for_function("document.querySelectorAll('.term-card').length>24")
        count=page.locator(".term-card").count()
        assert len(slugs(page))==len(set(slugs(page)))
        assert page.evaluate("window.firstGlossaryCard===document.querySelector('.term-card')")
        assert int(parse_qs(urlsplit(page.url).query)["shown"][0])>=count
        page.reload(wait_until="domcontentloaded")
        expect(page.locator(".term-card")).to_have_count(count)
        page.locator("#fewer-terms").click()
        expect(page.locator(".term-card")).to_have_count(24)
        page.locator("#more-terms").evaluate("button=>button.focus({preventScroll:true})")
        page.keyboard.press("Enter")
        expect(page.locator(".term-card")).to_have_count(48)
        assert page.evaluate("document.activeElement===document.querySelectorAll('.term-card')[24]")
        assert not errors,errors
        return {"initial":24,"afterScroll":count,"keyboardAppend":48,"retainedNodes":True}

def guides(browser):
    selected=["sprite-atlas","physically-based-rendering","easing-functions","input-latency","color-contrast","core-loop",
              "difficulty-curve","audio-ducking","finite-state-machine","spring-damping","frame-budget","event-bus",
              "forward-plus-rendering","clustered-forward-rendering","terrain-erosion","hydraulic-erosion",
              "3d-gaussian-splatting","vibe-coding"]
    with context(browser) as ctx:
        page=ctx.new_page();errors=errors_for(page)
        for slug in selected:
            ready(page,"terms/"+slug+"/")
            note=NOTES[slug]
            expect(page.locator("#term-name")).to_have_text(BY_SLUG[slug]["title"]["zh"])
            for key in ["use","principle","example","tradeoffs"]:
                assert note[key]["zh"] in page.locator("#term-knowledge").inner_text(),(slug,key)
            expect(page.locator("#term-practice li")).to_have_text([step["zh"] for step in note["steps"]])
            expect(page.locator(".term-pitfalls li")).to_have_count(len(note["pitfalls"]))
            expect(page.locator(".term-reference-list a")).to_have_count(len(note["references"]))
            if slug in ("forward-plus-rendering","clustered-forward-rendering"):
                page.locator("#term-explanation button").click()
                reader=page.locator("#learning-reader")
                for field in ("use","principle","example"):
                    expect(reader.locator('[data-reading="'+field+'"]')).to_have_text(note[field]["zh"])
                expect(reader.locator("ol li")).to_have_text([step["zh"] for step in note["steps"]])
                reader.locator(".learning-close").click()
            if BY_SLUG[slug].get("lab")=="concept":
                expect(page.locator('[data-concept-lab="'+slug+'"] .concept-stage')).to_be_visible()
        ready(page,"terms/surface-normal/")
        expect(page.locator("#term-lab canvas")).to_be_visible(timeout=60000)
        expect(page.locator("#term-example-strip .term-case").first).to_be_visible(timeout=60000)
        assert not errors,errors
        return {"deepGuides":len(selected),"oldSurfaceNormal":True,"appliedExamples":True}

def localization(browser):
    with context(browser) as ctx:
        page=ctx.new_page();errors=errors_for(page)
        for locale in LOCALES:
            dictionary={} if locale in ["en","zh"] else json.loads((ROOT/"website/locales/messages"/(locale+".json")).read_text("utf-8"))
            def value(text):
                if locale=="zh":return text["zh"]
                return text["en"] if locale=="en" else dictionary[text["en"]]
            ready(page,lang=locale,category="ui-ux")
            expect(page.locator('[data-domain="ui-ux"] > span')).to_have_text(value(CATEGORIES["ui-ux"]["title"]))
            expect(page.locator("[data-site-language]")).to_have_value(locale)
            for slug in ["core-loop","forward-plus-rendering"]:
                ready(page,"terms/"+slug+"/",lang=locale)
                expect(page.locator("#term-name")).to_have_text(value(BY_SLUG[slug]["title"]))
                expect(page.locator(".term-definition")).to_have_text(value(BY_SLUG[slug]["summary"]))
                note=NOTES[slug]
                for key in ["use","principle","example","tradeoffs"]:
                    assert value(note[key]) in page.locator("#term-knowledge").inner_text(),(locale,slug,key)
                expect(page.locator("#term-practice li")).to_have_text([value(step) for step in note["steps"]])
                assert "undefined" not in page.locator("main").inner_text()
        assert not errors,errors
        return {"locales":len(LOCALES),"localizedDeepContent":True}

def layouts(browser):
    snapshots=[]
    for width,locale,theme in [(1440,"zh","dark"),(1440,"en","light"),(360,"de","dark"),(390,"fi","light")]:
        with context(browser,width,theme) as ctx:
            page=ctx.new_page();errors=errors_for(page)
            for path in ["terms/","terms/color-contrast/","terms/core-loop/"]:
                ready(page,path,lang=locale)
                assert not page.evaluate("document.documentElement.scrollWidth>innerWidth+1"),(width,locale,path)
                if path=="terms/color-contrast/":
                    expect(page.locator(".concept-stage")).to_be_visible()
                    box=page.locator(".concept-lab").bounding_box()
                    assert abs(box["x"]+box["width"]/2-width/2)<2,("centered demo",width,locale,box)
                name=path.strip("/").replace("/","-")+"-"+str(width)+"-"+locale+"-"+theme+".png"
                page.screenshot(path=str(OUT/name),full_page=width<500 and path!="terms/")
                snapshots.append(name)
            assert not errors,errors
    return {"responsiveSnapshots":snapshots,"horizontalOverflow":False}

def loading_recovery(browser):
    with context(browser) as ctx:
        page=ctx.new_page();errors=errors_for(page)
        blocked={"name":"glossary-index"}
        def intercept(route):
            name=urlsplit(route.request.url).path.rsplit("/",1)[-1]
            if blocked["name"] and name.startswith(blocked["name"]) and name.endswith((".js",".ts")):
                route.abort()
            else:route.continue_()
        ctx.route("**/*",intercept)
        target=BASE+"terms/?lang=zh&category=ui-ux"
        page.goto(target,wait_until="domcontentloaded")
        expect(page.locator("#retry-glossary")).to_be_visible()
        blocked["name"]=""
        with page.expect_navigation(wait_until="domcontentloaded"):
            page.locator("#retry-glossary").click()
        expect(page.locator("#term-grid")).to_be_visible()
        assert page.url==target
        blocked["name"]="term-knowledge"
        page.goto(BASE+"terms/core-loop/?lang=zh",wait_until="domcontentloaded")
        expect(page.locator("#term-knowledge button")).to_be_visible()
        blocked["name"]=""
        with page.expect_navigation(wait_until="domcontentloaded"):
            page.locator("#term-knowledge button").click()
        expect(page.locator("#term-practice")).to_be_attached()
        assert not errors,errors
        return {"glossaryChunk":True,"guideChunk":True,"filterPreserved":True}

GROUPS={"classification":classification,"browse_state":browse_state,"infinite_scroll":infinite_scroll,
        "guides":guides,"localization":localization,"layouts":layouts,"loading_recovery":loading_recovery}
report={"base":BASE,"termCount":len(TERMS),"groups":{}}
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,args=["--use-angle=swiftshader"])
    try:
        for name,check in GROUPS.items():
            if ARGS.only and name not in ARGS.only:continue
            report["groups"][name]=check(browser)
            print(json.dumps({name:report["groups"][name]},ensure_ascii=False),flush=True)
            (OUT/"report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    finally:browser.close()
