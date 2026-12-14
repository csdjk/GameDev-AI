"""Generated Chromium regressions for initial paint, native navigation, editors and shares."""
import json
import os
import random
import runpy
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit

from playwright.sync_api import expect, sync_playwright


SEED = int(os.environ.get("PROPERTY_SEED", "20261209"))
BASE = os.environ["PROPERTY_BASE_URL"].rstrip("/") + "/"


def cases(name, generate, count, check):
    for i in range(count):
        sample = generate(random.Random(f"{SEED}/{name}/{i}"), i)
        try:
            check(sample)
        except Exception as exc:
            raise AssertionError(f"{name} PROPERTY_SEED={SEED} case={i}\n"
                                 f"{json.dumps(sample, ensure_ascii=False)}\n{exc}") from exc
    print(f"{name}: {count} generated browser cases passed (seed {SEED})", flush=True)


def query(url):
    return parse_qs(urlsplit(url).query, keep_blank_values=True)


def paint_case(rng, i):
    return dict(path=["terms/", "community/", "contribute/", ""][i % 4],
                scheme=rng.choice(["light", "dark"]), reduced=i % 3 == 0,
                paused=i % 3 == 1, denied=i in (2, 5), locale=rng.choice(["zh-HK", "en-GB"]),
                saved=rng.choice(["zh", "en", ""]), requested=["en", "zh", "", "xx"][i % 4],
                focus=rng.choice([".gd-brand", "[data-site-language]", ".gd-links [aria-current=page]"]))


def first_paint(browser, case):
    """The first parser-executed markup and the hydrated app must agree, even without storage."""
    locale, saved, requested = case["locale"], case["saved"], case["requested"]
    language = requested if requested in ("en", "zh") else (
        saved if saved and not case["denied"] else locale[:2])
    motion = "off" if case["reduced"] or case["paused"] and not case["denied"] else "on"
    with browser.new_context(locale=locale, color_scheme=case["scheme"],
                             reduced_motion="reduce" if case["reduced"] else "no-preference") as ctx:
        ctx.add_init_script("""(opts => {
          if (opts.denied) {
            Object.defineProperty(window, 'localStorage', {get() {throw new Error('Unavailable');}});
          } else {
            if (opts.scheme === 'light') localStorage.setItem('gamedev-theme', 'light');
            if (opts.saved) localStorage.setItem('language', opts.saved);
            if (opts.paused) localStorage.setItem('gamedev-ui-motion', 'off');
          }
        })(%s)""" % json.dumps(case))
        page = ctx.new_page()
        gate, parked = True, []

        def delay_modules(route):
            if gate and route.request.resource_type == "script":
                parked.append(route)
            else:
                route.continue_()

        page.route("**/*", delay_modules)
        page.goto(urljoin(BASE, case["path"]) + "?" + urlencode({"lang": requested, "q": "水 / glow"}),
                  wait_until="commit")
        shell = page.locator("[data-site-start]")
        expect(shell.locator("[role=status]")).to_be_visible()
        selected = shell.locator(".gd-links [aria-current=page]").inner_text()
        expect(shell.locator("[data-start-lang]")).to_have_count(1)
        expected_lang = "zh-CN" if language == "zh" else "en"

        def check_document():
            assert page.evaluate("document.documentElement.lang") == expected_lang
            assert page.evaluate("document.documentElement.dataset.uiMotion") == motion
            assert page.evaluate("getComputedStyle(document.documentElement).colorScheme") == ("dark" if case["denied"] else case["scheme"])

        check_document()
        selector = shell.locator("select[data-site-language]")
        expect(selector).to_have_value(language)
        assert selector.locator("option").evaluate_all("options => options.map(option => option.value)") == [
            "en", "zh", "ja", "ko", "fr", "de", "es", "pt-BR", "pl", "ru", "sv", "fi",
        ]
        shell.locator(case["focus"]).focus()
        gate = False
        for route in parked:
            route.continue_()
        expect(shell).to_have_count(0, timeout=30000)
        live = page.locator(".gd-header")
        expect(live.locator(case["focus"])).to_be_focused()
        assert live.locator(".gd-links [aria-current=page]").inner_text() == selected
        expect(live.locator("select[data-site-language]")).to_have_value(language)
        check_document()

        # A native selection performs the same route/query-preserving navigation as the old link.
        alternate = "en" if language == "zh" else "zh"
        expected_query = query(page.url)
        expected_query["lang"] = [alternate]
        with page.expect_navigation(wait_until="domcontentloaded"):
            live.locator("select[data-site-language]").select_option(alternate)
        expect(page.locator("[data-site-start]")).to_have_count(0, timeout=30000)
        expect(page.locator(".gd-header select[data-site-language]")).to_have_value(alternate)
        assert query(page.url) == expected_query
        assert page.evaluate("document.documentElement.lang") == ("zh-CN" if alternate == "zh" else "en")


def browsing_case(rng, i):
    return dict(lang=["zh", "en"][i % 2], width=rng.randint(375, 1120), index=rng.randrange(8),
                composing=rng.choice(["fa", "shuimian", "guangzhao", "纹理"]),
                committed=rng.choice(["水", "光", "shader", "音", "xyz-404"]),
                lab=rng.choice([True, False]))


def browse(browser, case):
    with browser.new_context(viewport={"width": case["width"], "height": 780}) as ctx:
        page = ctx.new_page()
        page.goto(BASE + "terms/?" + urlencode({"lang": case["lang"]}), wait_until="domcontentloaded")
        cards = page.locator("#term-grid a.term-card")
        expect(cards.first).to_be_visible()
        field = page.locator("#search")
        page.keyboard.press("/")
        expect(field).to_be_focused()
        # Chromium automation cannot open an OS IME. Deliver the same DOM composition events.
        previous_ids = cards.evaluate_all("els=>els.map(e=>e.href)")
        field.evaluate("""(e, text) => {
          e.dispatchEvent(new CompositionEvent('compositionstart', {bubbles:true}));
          e.value=text;
          e.dispatchEvent(new InputEvent('input', {bubbles:true,isComposing:true,data:text}));
          e.dispatchEvent(new KeyboardEvent('keydown', {bubbles:true,key:'Escape',isComposing:true}));
        }""", case["composing"])
        assert field.input_value() == case["composing"]
        assert "q" not in query(page.url)
        assert cards.evaluate_all("els=>els.map(e=>e.href)") == previous_ids
        field.evaluate("""(e, text) => {
          e.value=text;
          e.dispatchEvent(new CompositionEvent('compositionend', {bubbles:true,data:text}));
        }""", case["committed"])
        assert query(page.url)["q"] == [case["committed"]]
        field.press("Escape")
        assert field.input_value() == "" and "q" not in query(page.url)
        if case["lab"]:
            page.locator("#term-demo-filter").check()
        link = cards.nth(case["index"] % cards.count())
        link.focus()
        opened = link.get_attribute("href")
        original = page.url
        y = page.evaluate("window.scrollY")
        link.press("Enter")
        frame = page.frame_locator(".gallery-preview-frame:not([hidden])")
        expect(frame.locator("#term-name")).to_be_visible()
        assert page.url == original
        page.reload(wait_until="domcontentloaded")
        expect(frame.locator("#term-name")).to_be_visible()
        page.locator(".gallery-preview-close").click()
        expect(page.locator(".gallery-preview-dialog")).not_to_be_visible()
        expect(cards.first).to_be_attached()
        expect(link).to_be_focused()
        assert page.url == original and link.get_attribute("href") == opened
        assert abs(page.evaluate("window.scrollY") - y) <= 2

        # A new detail tab keeps its original list even after the first tab changes filters.
        with ctx.expect_page() as opened_tab:
            link.click(modifiers=["ControlOrMeta"])
        detail = opened_tab.value
        detail.wait_for_load_state("domcontentloaded")
        back_in_tab = detail.locator(".term-detail a.back")
        expect(back_in_tab).to_be_visible()
        field.fill(case["committed"])
        detail.reload(wait_until="domcontentloaded")
        expect(back_in_tab).to_be_visible()
        assert query(back_in_tab.get_attribute("href")) == query(original)
        assert query(page.url)["q"] == [case["committed"]]


def ink_case(rng, i):
    return dict(lang=["en", "zh"][i % 2], width=rng.randint(390, 1300),
                radius=f"{rng.randint(20, 68) * 5 / 100:g}", speed=f"{rng.randint(40, 200)/100:g}",
                dry=f"{rng.randint(0,100)/100:g}", color=f"#{rng.randrange(1 << 24):06x}",
                shake=f"{rng.randint(1, 19)/10:g}", time=f"{rng.randint(17, 2900)/1000:g}",
                contrast=rng.choice(["0.5", "0.75", "1.25"]), short=f"{rng.randrange(1<<12):03x}",
                number=rng.choice(["4.37", "-3.2", "1.33", "2.476", "3.03"]),
                orbit=rng.choice(["ArrowLeft", "ArrowRight", "ArrowUp", "-"]),
                keys=[rng.choice(["Home", "End", "ArrowRight", "ArrowLeft"]) for _ in range(6)])


def click_share(page):
    button = page.locator("#ink-share")
    button.scroll_into_view_if_needed()
    bounds = button.bounding_box()
    # The HUD deliberately ignores pointer hits while hidden. Wake it the same
    # way a mouse user does, then test the real button, not a synthetic click.
    page.mouse.move(bounds["x"]+bounds["width"]/2, bounds["y"]+bounds["height"]/2)
    button.focus()
    button.click()


def share(page):
    page.evaluate("window.copiedInk = null")
    click_share(page)
    page.wait_for_function("typeof window.copiedInk === 'string'")
    return page.evaluate("window.copiedInk")


def ink(browser, case):
    settings = {k: case[k] for k in ("lang", "radius", "speed", "dry", "color", "shake")}
    settings.update({"t": case["time"], "studio.contrast": case["contrast"]})
    clipboard = """Object.defineProperty(navigator, 'clipboard', {value:{
        writeText:async text=>{window.copiedInk=text}
    }});"""
    with browser.new_context(viewport={"width": case["width"], "height": 800}) as ctx:
        ctx.add_init_script(clipboard)
        page = ctx.new_page()
        page.goto(BASE + "ink-slash/?" + urlencode(settings), wait_until="domcontentloaded")
        radius = page.locator("#radius")
        number = radius.locator("..").locator("input[type=number]")
        expect(number).to_be_attached(timeout=45000)
        if not number.is_visible():
            page.locator(".preview-panel-toggle").click()
        expect(number).to_be_visible()
        page.locator("#stage .viewport canvas").press(case["orbit"])
        selected = 0
        outer = [page.locator("#tune"), page.locator("#ink-guide-tab")]
        for key in case["keys"]:
            outer[selected].press(key)
            selected = 0 if key == "Home" else 1 if key == "End" else 1 - selected
            expect(outer[selected]).to_be_focused()
            expect(outer[selected]).to_have_attribute("aria-selected", "true")
            expect(outer[1-selected]).to_have_attribute("tabindex", "-1")
            expect(page.locator("#" + outer[selected].get_attribute("aria-controls"))).to_be_visible()
        outer[0].click()
        expected = query(share(page))
        for key, value in settings.items():
            if key == "t":
                assert abs(float(expected[key][0]) - float(value)) < .001
            else:
                assert expected[key] == [value], (key, expected[key], value)
        number.fill(case["number"])
        number.press("Escape")
        assert radius.input_value() == case["radius"]
        number.fill(case["number"])
        number.press("Enter")
        snapped = min(3.4, max(1, round(float(case["number"]), 2)))
        assert float(radius.input_value()) == float(snapped)
        color = page.locator(".ink-hex")
        color.fill("ABCDEF")
        color.press("Escape")
        assert page.locator("#color").input_value() == case["color"]
        color.fill(case["short"])
        color.press("Enter")
        expanded = "#" + "".join(c * 2 for c in case["short"])
        assert page.locator("#color").input_value() == expanded
        if expanded != case["color"]:
            page.keyboard.press("Control+z")
            expect(page.locator("#color")).to_have_value(case["color"])
            page.keyboard.press("Control+Shift+z")
            expect(page.locator("#color")).to_have_value(expanded)
        language = page.locator(".parameter-language")
        lang = "en" if case["lang"] == "zh" else "zh"
        language.select_option(lang)
        expect(language).to_have_attribute("data-current", lang)
        scene = page.locator(".preview-scene-toggle")
        scene.click()
        expect(scene).to_have_attribute("aria-expanded", "true")
        expect(page.locator("#ink-preview-parameters")).to_be_visible()
        reset = page.locator("[data-history-action=reset]")
        expect(reset).to_have_accessible_name("重置场景设置" if lang == "zh" else "Reset scene settings")
        reset.click()
        after = query(share(page))
        assert "studio.contrast" not in after and float(after["shake"][0]) == 1
        assert float(after["radius"][0]) == float(snapped) and after["color"] == [expanded]
        page.keyboard.press("Control+z")
        link = share(page)
        state = query(link)
        assert state["studio.contrast"] == [case["contrast"]] and state["shake"] == [case["shake"]]
        assert float(state["radius"][0]) == float(snapped) and state["color"] == [expanded]
        # A denied clipboard still yields the full public URL, focused and selected.
        page.evaluate("""()=>{navigator.clipboard.writeText=async()=>{throw Error('denied')};
          document.execCommand=()=>false;}""")
        click_share(page)
        manual = page.locator("#ink-manual")
        expect(manual).to_be_focused()
        assert query(manual.input_value()) == state
        assert manual.evaluate("e=>e.selectionStart===0 && e.selectionEnd===e.value.length")

    with browser.new_context(viewport={"width": case["width"], "height": 800}) as fresh:
        fresh.add_init_script(clipboard)
        page = fresh.new_page()
        page.goto(link, wait_until="domcontentloaded")
        expect(page.locator("#ink-label-radius")).to_be_attached(timeout=45000)
        assert page.locator("#color").input_value() == expanded
        assert float(page.locator("#radius").input_value()) == float(snapped)
        restored = query(share(page))
        assert state.keys() == restored.keys()
        # Orbit coordinates are serialized after floating-point matrix decomposition.
        pose = lambda qs: [float(v) for v in qs["camera"][0].split(",")]
        before, after = pose(state), pose(restored)
        assert len(before) == len(after) and max(abs(a-b) for a, b in zip(before, after)) <= 1e-5
        assert {k: v for k, v in state.items() if k != "camera"} == {
            k: v for k, v in restored.items() if k != "camera"}


def fallback_case(rng, i):
    return dict(lang=["en", "zh"][i % 2], width=rng.randint(380, 650) if i % 2 else rng.randint(900, 1200),
                preset=["ink", "moon", "astral", "dryPreset", "redPreset", "moonPreset"][i % 6], radius=f"{rng.randint(120, 240)/100+.001:.3f}",
                count=rng.choice([148, 167, 206, 300]), time=f"{rng.random():.3f}", override=i not in (0, 3))


def fallback(browser, case):
    """An identical shared URL describes the same brush on hardware without WebGL."""
    settings = {k: case[k] for k in ("lang", "preset")}
    if case["override"]:
        settings.update({k: case[k] for k in ("radius", "count")})
    if case["preset"] in ("dryPreset", "redPreset"):
        settings.update(dry="unfinished", color="#bad")
    settings["t"] = case["time"]
    url = BASE + "ink-slash/?" + urlencode(settings)
    lines = []
    for offline in [False, True]:
        with browser.new_context(viewport={"width":case["width"], "height":800}) as ctx:
            if offline:
                ctx.add_init_script("""const original = HTMLCanvasElement.prototype.getContext;
                  HTMLCanvasElement.prototype.getContext = function(kind,...args) {
                    return kind.startsWith('webgl') ? null : original.call(this,kind,...args)
                  }""")
            page = ctx.new_page()
            page.goto(url, wait_until="domcontentloaded")
            if offline:
                expect(page.locator("#error")).to_be_visible(timeout=45000)
            else:
                expect(page.locator("#ink-label-radius")).to_be_attached(timeout=45000)
                if not page.locator("#ink-guide-tab").is_visible():
                    page.locator(".preview-panel-toggle").click()
                page.locator("#ink-guide-tab").click()
            if not page.locator("#ink-guide summary").is_visible() and page.locator(".preview-panel-toggle").is_visible():
                if page.locator(".preview-panel-toggle").get_attribute("aria-expanded") != "true":
                    page.locator(".preview-panel-toggle").click()
                page.locator("#ink-guide-tab").click()
            page.locator("#ink-guide summary").click()
            content = page.locator("#ink-prompt").inner_text()
            lines.append(next(line for line in content.splitlines() if "scene units" in line or "个场景单位" in line))
    assert lines[0] == lines[1], lines


def layout_case(rng, i):
    family = ["native", "urp", "unity", "ink"][i % 4]
    return dict(family=family, width=rng.choice([rng.randint(370, 550), rng.randint(850, 1360)]),
                height=rng.randint(710, 880))


TOOLS = Path(__file__).resolve().parents[2] / "tools"
LAYOUT = runpy.run_path(str(TOOLS / "verify-inspector-layout.py"))
GUIDE = runpy.run_path(str(TOOLS / "verify-guide-controls.py"))


def layout(browser, case):
    with browser.new_context(viewport={"width": case["width"], "height": case["height"]}) as ctx:
        page = ctx.new_page()
        family = case["family"]
        LAYOUT["verify_inspector"](page, BASE, family, LAYOUT["ROUTES"][family])
        panel = page.locator(LAYOUT["PANEL"]).first
        canvas = page.locator("#preview-stage canvas, #stage canvas").first
        original = canvas.element_handle()
        bounds = canvas.evaluate("el=>[el.offsetWidth,el.offsetHeight]")
        body_height = LAYOUT["height"](panel)
        dialog = GUIDE["open_guide"](page)
        expect(dialog).to_be_visible()
        expect(panel).to_be_hidden()
        assert canvas.evaluate("el=>[el.offsetWidth,el.offsetHeight]") == bounds
        page.keyboard.press("Escape")
        expect(page.locator(".learning-trigger")).to_be_focused()
        page.locator(".preview-panel-toggle").click()
        expect(panel).to_be_visible()
        panel.evaluate("el=>Promise.allSettled(el.getAnimations().map(a=>a.finished))")
        assert abs(LAYOUT["height"](panel) - body_height) <= 1
        assert original.evaluate("el=>el.isConnected")


def main():
    with sync_playwright() as pw, pw.chromium.launch(args=["--enable-unsafe-swiftshader"]) as browser:
        cases("first paint, focus and hydration", paint_case, 8, lambda c: first_paint(browser, c))
        cases("IME, term detail and browser Back", browsing_case, 5, lambda c: browse(browser, c))
        cases("inspector, undo, translation and fresh share", ink_case, 4, lambda c: ink(browser, c))
        cases("workbench geometry, reachable controls and modal", layout_case, 4, lambda c: layout(browser, c))
        cases("shared prompt with and without WebGL", fallback_case, 6, lambda c: fallback(browser, c))


if __name__ == "__main__":
    main()
