"""Real-browser locale QA and runtime gallery string extraction.

Use a stable built site:
  python tests/integrations/multilingual-browser.py --base http://127.0.0.1:4901/GameDev-AI/
Add --content after building final dictionaries. --extract-only --block-hmr is for dev extraction.
No form submission or curation write is performed.
"""
import argparse
import json
import sys
import traceback
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "Temp/multilingual/browser"
RUNTIME = ROOT / "Temp/multilingual/runtime-gallery-strings.json"
LOCALES = ["en", "zh", "ja", "ko", "fr", "de", "es", "pt-BR", "pl", "ru", "sv", "fi"]
NAMES = ["English", "简体中文", "日本語", "한국어", "Français", "Deutsch", "Español",
         "Português (Brasil)", "Polski", "Русский", "Svenska", "Suomi"]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--base", default="http://127.0.0.1:4901/GameDev-AI/")
parser.add_argument("--extract-only", action="store_true")
parser.add_argument("--block-hmr", action="store_true")
parser.add_argument("--content", action="store_true")
parser.add_argument("--only", nargs="+", help="Run only the named regression groups")
ARGS = parser.parse_args()
BASE = ARGS.base.rstrip("/") + "/"
ORIGIN = urlsplit(BASE).scheme + "://" + urlsplit(BASE).netloc
OUT.mkdir(parents=True, exist_ok=True)
sys.stdout.reconfigure(encoding="utf-8")
expect.set_options(timeout=20000)

def context(browser, language="en-US", stored=None, mobile=False):
    options = dict(locale=language, reduced_motion="reduce", device_scale_factor=1,
                   viewport={"width": 390 if mobile else 1440, "height": 844 if mobile else 950})
    if mobile:
        options.update(is_mobile=True, has_touch=True)
    if stored is not None:
        options["storage_state"] = {"cookies": [], "origins": [
            {"origin": ORIGIN, "localStorage": [{"name": "language", "value": stored}]}]}
    ctx = browser.new_context(**options)
    if ARGS.block_hmr:
        ctx.route_web_socket("**", lambda socket: None)
    return ctx

def errors_for(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    return errors

def ready(page, path="", params=None):
    target = BASE + path
    if params is not None:
        target += "?" + urlencode(params, doseq=True)
    page.goto(target, wait_until="domcontentloaded")
    expect(page.locator("[data-site-language]")).to_have_count(1)
    expect(page.locator("main")).to_be_visible()
    if page.locator("#results").count():
        expect(page.locator("#results")).to_have_attribute("aria-busy", "false", timeout=60000)
    if page.locator("#term-lab").count():
        page.wait_for_function("document.querySelector('#term-lab').childElementCount > 0")
    return page.locator("[data-site-language]")

def selected(page, locale):
    choice = page.locator("[data-site-language]")
    # The static fallback header may overlap briefly while the locale chunk hydrates.
    expect(choice).to_have_count(1)
    expect(choice).to_have_value(locale)
    assert choice.get_attribute("aria-label")
    assert page.locator("html").get_attribute("lang") == ("zh-CN" if locale == "zh" else locale)
    assert page.locator("html").get_attribute("data-locale") == locale

def switch(page, locale):
    with page.expect_navigation(wait_until="domcontentloaded"):
        page.locator("[data-site-language]").select_option(locale)
    selected(page, locale)
    if page.locator("#results").count():
        expect(page.locator("#results")).to_have_attribute("aria-busy", "false", timeout=60000)
    assert parse_qs(urlsplit(page.url).query)["lang"] == [locale]
    assert page.evaluate("localStorage.getItem('language')") == locale

def gallery_rows(page):
    return page.locator("#results > article").evaluate_all("""cards => cards.map(card => ({
      key: card.dataset.collection + ':' + card.dataset.caseId,
      title: card.querySelector('h3')?.textContent.trim() || '',
      summary: card.querySelector('.effect-open')?.title || '',
      tags: [...card.querySelectorAll('.card-tag')].map(tag => tag.textContent.trim())
    }))""")

def extract_gallery(browser):
    with context(browser) as ctx:
        page = ctx.new_page()
        errors = errors_for(page)
        ready(page, params={"lang": "en"})
        counts = [page.locator("#results > article").count()]
        assert counts[0] > 0
        for _ in range(50):
            if page.locator("#more-cases").is_hidden():
                break
            before = page.locator("#results > article").count()
            page.locator("#results > article").last.scroll_into_view_if_needed()
            page.wait_for_function(
                "count => document.querySelectorAll('#results > article').length > count",
                arg=before, timeout=20000)
            counts.append(page.locator("#results > article").count())
        expect(page.locator("#more-cases")).to_be_hidden()
        rows = gallery_rows(page)
        assert rows and len({row["key"] for row in rows}) == len(rows)
        strings = sorted({text for row in rows for text in [row["title"], row["summary"], *row["tags"]]
                          if text and not text.startswith(("https://", "http://", chr(96)*3))})
        assert not errors, errors
        report = {"locale": "en", "cardCount": len(rows), "uniqueStringCount": len(strings),
                  "autoLoadCounts": counts, "strings": strings, "cards": rows,
                  "pageErrors": errors, "hmrIsolated": ARGS.block_hmr}
        RUNTIME.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        return {"cardCount": len(rows), "uniqueStringCount": len(strings), "autoLoadCounts": counts}

def locale_contract(browser):
    with context(browser) as ctx:
        page = ctx.new_page()
        errors = errors_for(page)
        rows = []
        for locale in LOCALES:
            ready(page, "terms/", {"lang": locale})
            selected(page, locale)
            options = page.locator("[data-site-language] option")
            assert options.evaluate_all("a => a.map(o => o.value)") == LOCALES
            assert options.all_text_contents() == NAMES
            assert page.locator("h1").inner_text().strip()
            assert "undefined" not in page.locator("main").inner_text()
            assert page.locator(".term-card").count() > 10
            if locale == "zh":
                assert page.locator("h1").inner_text() == "术语图鉴"
            if locale == "en":
                assert page.locator("h1").inner_text() == "Game development glossary"
            rows.append({"locale": locale, "options": options.count(),
                         "heading": page.locator("h1").inner_text()})
        assert not errors, errors
        return rows

def locale_resolution(browser):
    cases = [
        ("PT_br", "fr", "en-US", "pt-BR"), ("fr-CA", "ja", "en-US", "fr"),
        ("ZH_hans_CN", "de", "en-US", "zh"), ("EN_us", "zh", "ja-JP", "en"),
        ("ko-KR", None, "en-US", "ko"), ("sv-FI", None, "en-US", "sv"),
        (None, "de-DE", "ja-JP", "de"), ("not-supported", "ru-RU", "ja-JP", "ru"),
        (None, None, "ko-KR", "ko"), (None, None, "it-IT", "en"),
    ]
    for query, stored, preferred, expected in cases:
        with context(browser, preferred, stored) as ctx:
            page = ctx.new_page()
            errors = errors_for(page)
            ready(page, "terms/", {"lang": query} if query else None)
            selected(page, expected)
            if query and query != "not-supported":
                assert page.evaluate("localStorage.getItem('language')") == expected
                ready(page, "terms/")
                selected(page, expected)
            assert not errors, errors
    return {"cases": len(cases), "precedence": "URL > stored choice > browser > English"}


def missing_pack_fallback(browser):
    with context(browser) as ctx:
        blocked = []
        def intercept(route):
            name = urlsplit(route.request.url).path.rsplit("/", 1)[-1]
            if name == "ja.json" or name.startswith("ja-"):
                blocked.append(name)
                route.abort()
            else:
                route.continue_()
        ctx.route("**/*", intercept)
        page = ctx.new_page()
        errors = errors_for(page)
        ready(page, "terms/", {"lang": "ja"})
        selected(page, "ja")
        assert page.locator("h1").inner_text() == "Game development glossary"
        assert page.locator(".term-card").count() > 10
        assert not errors, errors
        return {"effectiveLocale": "ja", "fallbackLanguage": "en", "blockedPackRequests": blocked}

def gallery_state(browser):
    with context(browser) as ctx:
        page = ctx.new_page()
        errors = errors_for(page)
        ready(page, params={"lang": "en"})
        page.locator("#search").fill("blur")
        page.wait_for_function("new URL(location.href).searchParams.get('q') === 'blur'")
        tag = page.locator("#tag-filter option").evaluate_all(
            "opts => opts.map(o => o.value).find(Boolean)")
        assert tag
        page.locator("#tag-filter").select_option(tag)
        page.locator("#skill-filter").check()
        page.locator("#gallery-sort").select_option("heat")
        before = parse_qs(urlsplit(page.url).query)
        before.pop("lang", None)
        assert before.get("q") == ["blur"] and before.get("tag")
        switch(page, "ja")
        after = parse_qs(urlsplit(page.url).query)
        after.pop("lang", None)
        assert before == after, (before, after)
        expect(page.locator("#search")).to_have_value("blur")
        expect(page.locator("#skill-filter")).to_be_checked()
        expect(page.locator("#gallery-sort")).to_have_value("heat")
        assert page.locator("#selected-tags button").count() > 0
        assert not errors, errors
        return {"query": before, "switchedTo": "ja"}

def detail_state(browser):
    with context(browser) as ctx:
        page = ctx.new_page()
        errors = errors_for(page)
        ready(page, "fog-of-war/", {"lang": "en", "radius": "2.7", "softness": "0.4",
                                   "paused": "1", "time": "0.7"})
        expect(page.locator("#control-radius")).to_have_value("2.7")
        page.wait_for_selector('#preview-stage[data-ready="true"]', timeout=90000)
        page.locator("#control-radius").focus()
        page.locator("#control-radius").press("ArrowRight")
        radius = page.locator("#control-radius").input_value()
        assert radius != "2.7"
        page.locator("#control-memory").uncheck()
        switch(page, "ko")
        expect(page.locator("#control-radius")).to_have_value(radius)
        expect(page.locator("#control-softness")).to_have_value("0.4")
        expect(page.locator("#control-memory")).not_to_be_checked()
        query = parse_qs(urlsplit(page.url).query)
        assert query["radius"] == [radius] and query["softness"] == ["0.4"]
        assert query["memory"] == ["false"]
        assert query["paused"] == ["1"] and abs(float(query["time"][0]) - .7) < .001
        assert len(query.get("orbit", [""])[0].split(",")) == 3
        assert len(query.get("focus", [""])[0].split(",")) == 3
        page.locator("#tab-resources").click()
        if not page.locator("#prompt-details").evaluate("element => element.open"):
            page.locator("#prompt-details summary").click()
        prompt = page.locator("#prompt-text").inner_text()
        assert len(prompt) > 160 and "{{" not in prompt
        assert not errors, errors
        return {"controlsPreserved": True, "cameraSnapshot": True,
                "pausedTimePreserved": True, "promptHasResolvedValues": True}

def contribution_draft(browser):
    with context(browser) as ctx:
        page = ctx.new_page()
        errors = errors_for(page)
        ready(page, "contribute/", {"lang": "en"})
        values = {"source": "https://github.com/csdjk/LcL-VisualEffectGraph",
                  "case-title": "Locale QA — keep this title",
                  "summary": "Draft text remains unchanged across language switches."}
        for key, value in values.items():
            page.locator("#" + key).fill(value)
        page.locator("#case-options > summary").click()
        fence = chr(96)*3
        usage = "Keep the following source unchanged:\n" + fence + "hlsl\nfloat3 N = normalize(input.normal);\n" + fence
        page.locator("#usage").fill(usage)
        page.locator("#kind").select_option("tool")
        switch(page, "fr")
        for key, value in {**values, "usage": usage, "kind": "tool"}.items():
            expect(page.locator("#" + key)).to_have_value(value)
        assert page.locator("#case-options").evaluate("element => element.open")
        assert not errors, errors
        return {"textFieldsPreserved": len(values) + 1, "categoryPreserved": True,
                "detailsOpenPreserved": True, "noSubmission": True}

def mobile_layout(browser):
    cases = [("", "de"), ("terms/", "ru"), ("community/", "ja"),
             ("contribute/", "pt-BR"), ("terms/view-direction/", "fi")]
    records = []
    with context(browser, mobile=True) as ctx:
        page = ctx.new_page()
        errors = errors_for(page)
        for path, locale in cases:
            ready(page, path, {"lang": locale})
            selected(page, locale)
            overflow = page.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert overflow <= 1, (path, locale, overflow)
            bounds = page.locator("[data-site-language]").bounding_box()
            assert bounds and bounds["width"] >= 24 and bounds["height"] >= 24
            assert bounds["x"] >= 0 and bounds["x"] + bounds["width"] <= 391
            assert page.locator("[data-site-language]").is_enabled()
            name = (path.strip("/").replace("/", "-") or "gallery") + "-" + locale
            page.screenshot(path=str(OUT / (name + "-mobile.png")))
            records.append({"page": path or "gallery", "locale": locale,
                            "overflow": overflow, "selectorWidth": bounds["width"]})
        assert not errors, errors
    return records

def translated_content(browser):
    runtime = json.loads(RUNTIME.read_text(encoding="utf-8"))
    source_rows = {row["key"]: row for row in runtime["cards"]}
    checks = []
    with context(browser) as ctx:
        page = ctx.new_page()
        errors = errors_for(page)
        for locale in [value for value in LOCALES if value not in {"en", "zh"}]:
            dictionary = json.loads((ROOT / "website/locales/messages" / (locale + ".json")).read_text(encoding="utf-8"))
            missing = sorted(set(runtime["strings"]) - set(dictionary))
            assert not missing, (locale, "missing runtime card keys", missing[:12], len(missing))
            ready(page, params={"lang": locale, "shown": 3000})
            selected(page, locale)
            rows = gallery_rows(page)
            assert {row["key"] for row in rows} == set(source_rows)
            for row in rows:
                source = source_rows[row["key"]]
                for field in ["title", "summary"]:
                    expected = dictionary[source[field]] if source[field] else ""
                    assert row[field] == expected, (locale, row["key"], field, row[field], expected)
                assert row["tags"] == [dictionary[tag] for tag in source["tags"]], (locale, row["key"], "tags")
            candidate = next(row for row in rows if len(row["title"]) > 3)
            page.locator("#search").fill(candidate["title"])
            input_value = page.locator("#search").input_value()
            assert input_value == candidate["title"], {
                "locale": locale, "title": candidate["title"], "inputValue": input_value,
                "url": page.url, "pageErrors": errors}
            page.wait_for_function("text => new URL(location.href).searchParams.get('q') === text",
                                   arg=candidate["title"])
            assert candidate["key"] in {row["key"] for row in gallery_rows(page)}
            checks.append({"locale": locale, "cards": len(rows), "runtimeKeys": len(runtime["strings"]),
                           "localizedTitleSearch": True})
        assert not errors, errors
    return checks

report = {"base": BASE, "contentRequired": ARGS.content, "hmrIsolated": ARGS.block_hmr, "tests": []}
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True, args=["--enable-webgl", "--ignore-gpu-blocklist"])
    jobs = [("runtime-gallery", extract_gallery)]
    if not ARGS.extract_only:
        jobs += [("locale-contract", locale_contract), ("locale-resolution", locale_resolution),
                 ("missing-pack-fallback", missing_pack_fallback),
                 ("gallery-state", gallery_state), ("detail-state", detail_state),
                 ("contribution-draft", contribution_draft), ("mobile-layout", mobile_layout)]
        if ARGS.content:
            jobs.append(("translated-content", translated_content))
    if ARGS.only:
        unknown = set(ARGS.only) - {name for name, _ in jobs}
        assert not unknown, ("Unknown regression groups", unknown)
        jobs = [(name, run) for name, run in jobs if name in ARGS.only]
    for name, run in jobs:
        try:
            details = run(browser)
            report["tests"].append({"name": name, "passed": True, "details": details})
            print("PASS " + name + " " + json.dumps(details, ensure_ascii=False), flush=True)
        except Exception as error:
            report["tests"].append({"name": name, "passed": False, "error": str(error),
                                    "traceback": traceback.format_exc()})
            print("FAIL " + name + "\n" + traceback.format_exc(), flush=True)
    browser.close()
report["passed"] = all(row["passed"] for row in report["tests"])
target = OUT / ("targeted-" + "-".join(ARGS.only) + "-results.json" if ARGS.only else "content-results.json" if ARGS.content else "structure-results.json")
target.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print(str(target), flush=True)
raise SystemExit(0 if report["passed"] else 1)
