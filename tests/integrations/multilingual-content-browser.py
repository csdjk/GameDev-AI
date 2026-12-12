"""Audit representative glossary prose, generated prompts and standalone-demo labels.
Run --strict only against a final built snapshot. No translations or styles are injected.
"""
import argparse, json, re, sys, traceback
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "Temp/multilingual/prose"
OUT.mkdir(parents=True, exist_ok=True)
P = argparse.ArgumentParser(description=__doc__)
P.add_argument("--base", default="http://127.0.0.1:4901/GameDev-AI/")
P.add_argument("--strict", action="store_true")
P.add_argument("--only", nargs="+", choices=["glossary", "prompts", "overlays"])
A = P.parse_args()
BASE = A.base.rstrip("/") + "/"
LOCALES = ["ja", "de", "ru"]
TICK = chr(96)
FENCE = re.compile(r"(?ms)^[ \t]*(" + re.escape(TICK*3) + r"|~~~)[^\n]*\n.*?^[ \t]*\1[ \t]*$")
DICTIONARIES = {lang: json.loads((ROOT / "website/locales/messages" / (lang+".json")).read_text("utf-8"))
                for lang in LOCALES}
sys.stdout.reconfigure(encoding="utf-8")
expect.set_options(timeout=30000)
report = {"base": BASE, "strict": A.strict, "results": [], "failures": []}

def normalized(text):
    return re.sub(r"\s+", " ", text).strip()

def translated(lang, source):
    dictionary = DICTIONARIES[lang]
    if source in dictionary:
        return dictionary[source]
    core = source.strip()
    if core in dictionary:
        return source[:len(source)-len(source.lstrip())] + dictionary[core] + source[len(source.rstrip()):]
    return source

def localized_url(url, lang):
    parts = urlsplit(url)
    query = dict(parse_qsl(parts.query))
    query["lang"] = lang
    query["paused"] = "1"
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))

def open_page(page, url, lang):
    page.goto(localized_url(url, lang), wait_until="domcontentloaded")
    expect(page.locator("[data-site-language]")).to_have_count(1)
    expect(page.locator("[data-site-language]")).to_have_value(lang)

def record(name, details, failures):
    report["results"].append({"name": name, **details, "failures": failures})
    report["failures"].extend({"test": name, **failure} for failure in failures)
    print(("FAIL " if failures else "PASS ") + name + " " + json.dumps(
        {key: value for key, value in details.items() if key != "text"}, ensure_ascii=False), flush=True)
    for failure in failures[:4]:
        print("  "+json.dumps(failure, ensure_ascii=False), flush=True)

def glossary(page):
    terms = json.loads((ROOT / "website/content/terms.json").read_text("utf-8"))
    term = next(row for row in terms if row["slug"] == "surface-normal")
    notes = json.loads((ROOT / "website/content/term-explanations.json").read_text("utf-8"))["surface-normal"]
    for lang in LOCALES:
        open_page(page, BASE+"terms/surface-normal/", lang)
        page.locator("#term-explanation button").click()
        expect(page.locator("#learning-reader [data-reading='use']")).to_be_visible()
        expect(page.locator("#learning-reader details[open] [data-reading='principle']")).to_be_visible()
        fields = {"summary": (term["summary"]["en"], page.locator(".term-definition").inner_text()),
                  "tryIt": (term["tryIt"]["en"], page.locator(".try-panel p").inner_text())}
        for part in ["use", "principle", "comparison"]:
            if part in notes:
                fields[part] = (notes[part]["en"], page.locator(
                    "#learning-reader [data-reading='"+part+"']").inner_text())
        failures = []
        for field, (source, actual) in fields.items():
            expected = translated(lang, source)
            if expected == source:
                failures.append({"kind": "missing-glossary-translation", "field": field, "source": source})
            elif normalized(actual) != normalized(expected):
                failures.append({"kind": "glossary-mismatch", "field": field, "actual": actual, "expected": expected})
        (OUT/(lang+"-surface-normal.json")).write_text(json.dumps(
            {field: actual for field, (_,actual) in fields.items()}, ensure_ascii=False, indent=2),encoding="utf-8")
        if lang in {"ja","de"}:
            page.screenshot(path=str(OUT/(lang+"-glossary.png")))
        record(lang+"-glossary", {"fieldsChecked": len(fields)}, failures)
        page.locator("#learning-reader .learning-close").click()

def prompt(page, url, lang, collection):
    open_page(page, url, lang)
    if collection == "unity":
        page.wait_for_selector("#stage[data-ready=true]", timeout=90000)
        page.locator("#tab-prompt").click()
        expect(page.locator("#prompt")).not_to_be_empty()
        return page.locator("#prompt").inner_text()
    page.wait_for_selector("#preview-stage[data-ready=true]", timeout=90000)
    page.locator("#tab-resources").click()
    details = page.locator("#prompt-details")
    if not details.evaluate("element => element.open"):
        details.locator("summary").click()
    expect(page.locator("#prompt-text")).not_to_be_empty()
    return page.locator("#prompt-text").inner_text()

def prompt_checks(english, output, lang):
    failures = []
    prose = FENCE.sub("", english)
    output_prose = FENCE.sub("", output)
    candidates = []
    for line in prose.splitlines():
        plain = re.sub(r"^\s*(?:[-*+] |#{1,6} |\d+\. )", "", line).strip()
        if line.lstrip().startswith("#") or len(plain) < 40:
            continue
        if len(re.findall(r"[A-Za-z]{3,}", plain)) < 5 or re.search(r"\b[_A-Za-z]\w*\s*=", plain):
            continue
        candidates.append(plain)
        if normalized(plain) in normalized(output_prose):
            failures.append({"kind": "untranslated-prose", "source": plain,
                             "dictionaryHasExactKey": plain in DICTIONARIES[lang]})
    if len(candidates) < 3:
        failures.append({"kind": "insufficient-prose-probes", "count": len(candidates)})
    placeholders = re.findall(r"\{\{\s*[\w-]+\s*\}\}|⟪P\d+⟫|\[\[\d{4}\]\]", output_prose)
    if placeholders:
        failures.append({"kind": "unresolved-placeholder", "tokens": placeholders})
    fences = [match.group(0) for match in FENCE.finditer(english)]
    for block in fences:
        if block not in output:
            failures.append({"kind": "changed-code-fence", "source": block})
    inline = set(re.findall(re.escape(TICK)+r"([^"+re.escape(TICK)+r"\n]+)"+re.escape(TICK), prose))
    for code in inline:
        if TICK+code+TICK not in output:
            failures.append({"kind": "changed-inline-code", "source": code})
    urls = set(re.findall(r"https?://[^\s<>()]+", english))
    for url in urls:
        if url not in output:
            failures.append({"kind": "changed-url", "source": url})
    return failures, {"proseLinesChecked": len(candidates), "codeFencesChecked": len(fences),
                      "inlineCodeChecked": len(inline), "urlsChecked": len(urls),
                      "characters": len(output)}

def prompts(page):
    open_page(page, BASE+"?shown=3000", "en")
    expect(page.locator("#results")).to_have_attribute("aria-busy", "false", timeout=60000)
    urls = page.locator("#results > article").evaluate_all("""cards => Object.fromEntries(cards.map(
        card => [card.dataset.collection+':'+card.dataset.caseId, card.querySelector('.effect-open').href]))""")
    cases = [
        ("native", BASE+"shader-variant-stripping/"),
        ("unity", urls["unity:a1c244f88fd444c4c95f1b786eba11f7"]),
        ("urp", urls["urp:63196961dad9e694f855ee7003ae6361"]),
    ]
    for collection, url in cases:
        english = prompt(page, url, "en", collection)
        (OUT/("en-"+collection+"-prompt.md")).write_text(english, encoding="utf-8")
        for lang in LOCALES:
            output = prompt(page, url, lang, collection)
            (OUT/(lang+"-"+collection+"-prompt.md")).write_text(output, encoding="utf-8")
            failures, details = prompt_checks(english, output, lang)
            record(lang+"-"+collection+"-prompt", details, failures)

def overlays(page):
    cases = [("shader-variant-stripping","ja"), ("fog-of-war","ru"), ("coyote-time","de"), ("msaa","ja")]
    for slug, lang in cases:
        page.set_viewport_size({"width":390 if slug in {"fog-of-war","coyote-time"} else 1440,"height":950})
        open_page(page, BASE+slug+"/", lang)
        page.wait_for_selector("#preview-stage[data-ready=true]",timeout=90000)
        failures, details = [], {"slug":slug, "locale":lang}
        if slug == "shader-variant-stripping":
            button = page.locator("#demo-layer button").filter(has_text=translated(lang,"Export report"))
            if button.count() != 1:
                failures.append({"kind":"missing-localized-export-button","actual":page.locator("#demo-layer").inner_text()})
            else:
                expected = translated(lang,"Download the sample decision report as JSON")
                if button.get_attribute("title") != expected:
                    failures.append({"kind":"untranslated-export-title","expected":expected,"actual":button.get_attribute("title")})
            metrics = page.locator("#metrics").inner_text()
            counts = page.locator("#demo-layer").evaluate("""element => ({
                retained:Number(element.dataset.variantRetained),
                removed:Number(element.dataset.variantRemoved)})""")
            expected = translated(lang, "{retained} / {total} sample variants retained").replace(
                "{retained}", str(counts["retained"])).replace("{total}", str(counts["retained"]+counts["removed"]))
            if normalized(metrics) != normalized(expected):
                failures.append({"kind":"incorrect-metrics-template","actual":metrics,"expected":expected})
            details["metrics"] = metrics
            details["expectedMetrics"] = expected
        elif slug == "fog-of-war":
            actual = page.locator("[data-fog-hud] > span > span").all_text_contents()
            expected = [translated(lang,key) for key in ["Unknown","Explored","Visible"]]
            if actual != expected:
                failures.append({"kind":"untranslated-fog-legend","actual":actual,"expected":expected})
            if page.locator("[data-fog-reset]").get_attribute("title") != translated(lang,"Clear exploration and restart patrol"):
                failures.append({"kind":"untranslated-fog-reset"})
            hud = page.locator("[data-fog-hud]").bounding_box()
            reset = page.locator("[data-fog-reset]").bounding_box()
            if hud and reset and hud["x"]+hud["width"] > reset["x"]:
                failures.append({"kind":"overlapping-fog-reset","hud":hud,"reset":reset})
            details["labels"] = actual
        elif slug == "coyote-time":
            for action, source in [("jump","Jump"),("replay","Replay late press")]:
                actual = page.locator("#demo-layer [data-action='"+action+"']").inner_text()
                if actual != translated(lang, source):
                    failures.append({"kind":"untranslated-coyote-button","action":action,"actual":actual})
            details["buttons"] = page.locator("#demo-layer button").all_text_contents()
        else:
            metrics = page.locator("#metrics").inner_text()
            if not metrics or "Effective multisampling" in metrics or metrics.endswith("Off"):
                failures.append({"kind":"untranslated-msaa-metrics","actual":metrics})
            details["metrics"] = metrics
        overflow = page.evaluate("document.documentElement.scrollWidth-innerWidth")
        if overflow > 1:
            failures.append({"kind":"page-overflow","pixels":overflow})
        details["overflow"] = overflow
        page.locator("#preview-stage").screenshot(path=str(OUT/(lang+"-"+slug+"-preview.png")))
        record(lang+"-"+slug+"-overlay",details,failures)
    page.set_viewport_size({"width":1440,"height":950})

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,args=["--enable-webgl","--ignore-gpu-blocklist"])
    with browser.new_context(viewport={"width":1440,"height":950},locale="en-US",reduced_motion="reduce") as ctx:
        page=ctx.new_page()
        errors=[]
        page.on("pageerror",lambda error:errors.append(str(error)))
        for name, run in [("glossary",glossary),("prompts",prompts),("overlays",overlays)]:
            if A.only and name not in A.only:
                continue
            try:
                run(page)
            except Exception:
                failure={"kind":"runtime-or-test-error","traceback":traceback.format_exc()}
                record(name,{},[failure])
                print(failure["traceback"],flush=True)
        if errors:
            record("page-errors",{},[{"kind":"pageerror","message":error} for error in errors])
    browser.close()
report["passed"]=not report["failures"]
target=OUT/("representative-"+("-".join(A.only) if A.only else "all")+"-results.json")
target.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
print(str(target),flush=True)
raise SystemExit(1 if A.strict and report["failures"] else 0)
