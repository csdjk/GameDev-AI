"""Run the catalog, glossary and contribution properties against a local built site."""
import argparse
import html
import json
import os
import random
import re
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[2]
SEED = int(os.environ.get("PROPERTY_SEED", "20261209"))
BASE = os.environ.get("PROPERTY_BASE_URL", "http://localhost:5173/GameDev-AI/").rstrip("/") + "/"
MEADOW = "urp:ad1a8d08174bcef4ebabbf60cfe8f8b3"
GROVE = "urp:f6814e41738e8324fa69d4d07f79df95"
HEAT_PATHS = ("/api/effect-heat", "/rest/v1/rpc/gallery_heat")
COPY_PATHS = ("/api/effect-heat/copy", "/rest/v1/rpc/gallery_copy")


def content(name):
    return json.loads((ROOT / "website/content" / (name + ".json")).read_text(encoding="utf-8-sig"))


def case_seed(group):
    return random.Random(f"{SEED}:{group}")


def card_keys(page):
    return page.locator("#results > article").evaluate_all(
        "cards => cards.map(c => c.dataset.collection + ':' + c.dataset.caseId)")


def public_contributions():
    return {path.parent.name: json.loads(path.read_text("utf-8-sig"))
            for path in sorted((ROOT / "community/cases").glob("*/case.json"))}


def excluded_gallery_keys():
    # Archived comparisons retain their URLs, but cannot duplicate independent cards.
    hidden = set(content("gallery-curation")["hidden"])
    hidden.update(content("gallery-removals")["removed"])
    hidden.update(content("gallery-compositions"))
    return hidden


def gallery(browser):
    """Tag intersection, old URLs, stable heat ties, scroll prefixes, retry and search-cache order."""
    rng = case_seed("gallery")
    hidden = excluded_gallery_keys()
    with browser.new_context(viewport={"width": rng.randint(500, 1200), "height": 730},
                             reduced_motion="reduce") as context:
        page = context.new_page()
        heat = {}
        page.route(lambda url: url.endswith(HEAT_PATHS), lambda route: route.fulfill(json={"stats": heat}))

        def show(params):
            page.goto(BASE + "?" + urlencode(params, doseq=True), wait_until="domcontentloaded")
            expect(page.locator("#results")).to_have_attribute("aria-busy", "false")
            return card_keys(page)

        language = rng.choice(["zh", "en"])
        full = show({"lang": language, "shown": 3000})
        assert full and len(set(full)) == len(full) and hidden.isdisjoint(full)
        tags = page.locator("#tag-filter option").evaluate_all("opts => opts.map(o => o.value).filter(Boolean)")
        source_index = unity_index()
        catalog = {"unity:" + x["id"] for group in ("scenes", "programs")
                   for x in source_index[group]}
        catalog.update("urp:" + x["id"] for x in json.loads((ROOT / "website/urp/source-index.json").read_text("utf-8-sig"))["items"])
        catalog.update("skills:" + p.parent.name for p in (ROOT / "skills").glob("*/entry.json"))
        catalog.update("community:" + slug for slug in public_contributions())
        catalog.add("skills:ink-slash")
        assert set(full) == catalog - hidden, "The public index must include every listed entry exactly once"
        assert full.count(MEADOW) == 1 and GROVE not in full
        for name in ("风吹实例树林", "草地交互"):
            assert MEADOW in show({"q": name, "tag": "interaction", "shown": 3000})
        page.evaluate("key => localStorage.setItem('gamedev.preview.favorites.v1',JSON.stringify([key]))", GROVE)
        assert show({"favorites": "1"}) == [MEADOW]
        # Favorites sort first. Check the migrated key, then restore the baseline
        # before comparing tag intersections and retry order with the original list.
        assert show({"shown": 3000}) == [MEADOW] + [key for key in full if key != MEADOW]
        page.evaluate("localStorage.removeItem('gamedev.preview.favorites.v1')")
        assert show({"shown": 3000}) == full
        page.goto(BASE + "terms/gpu-instancing/?lang=zh")
        expect(page.locator("#term-example-strip")).to_have_attribute("aria-busy", "false")
        examples = page.locator("#term-example-strip article")
        expect(examples.locator(".card-curation-toggle")).to_have_count(0)
        assert examples.evaluate_all("cards=>cards.map(c=>c.dataset.key)") == [MEADOW]
        show({"lang": language, "shown": 3000})
        # Each filtered sequence must be the stable intersection of its single-filter sequences.
        known_pair = page.locator("#results article").evaluate_all(
            "cards => cards.map(c => [...c.querySelectorAll('.card-tag')].map(b => b.dataset.tag)).find(a => a.length >= 2).slice(0, 2)")
        sampled = list(dict.fromkeys(known_pair + rng.sample(tags, min(len(tags), 6))))
        singles = {tag: set(show({"tag": tag, "shown": 3000})) for tag in sampled}
        for a, b in zip(sampled, sampled[1:]):
            expected = [key for key in full if key in singles[a] and key in singles[b]]
            for filters in ([a, b], [b, a, b]):
                observed = show({"tag": filters, "shown": 3000, "lang": language})
                assert observed == expected, (filters, observed, expected)

        # The old bookmark spelling and the replacement must select the same ordered IDs.
        for legacy, canonical in rng.sample([({"collection": "urp"}, {"tag": "urp"}),
                                            ({"collection": "unity"}, {"tag": "built-in"}),
                                            ({"kind": "skill"}, {"skill": "1"}),
                                            ({"category": "vfx"}, {"tag": "vfx"})], 3):
            assert show({**legacy, "shown": 3000}) == show({**canonical, "shown": 3000}), legacy

        ranked = [key for key in full if not key.startswith("community:")]
        for key in rng.sample(ranked, min(80, len(ranked))):
            week = rng.randrange(4)
            heat[key] = {"week": week, "total": week + rng.randrange(7)}
        params = {"lang": language, "sort": "heat"}
        sorted_keys = sorted(full, key=lambda key: (-heat.get(key, {}).get("week", 0),
                                                   -heat.get(key, {}).get("total", 0)))
        show(params)
        page.wait_for_function("""key => {
          const c = document.querySelector('#results article');
          return c && c.dataset.collection + ':' + c.dataset.caseId === key;
        }""", arg=sorted_keys[0])
        assert card_keys(page) == sorted_keys[:24]
        for step in range(2, rng.randint(4, 6)):
            page.locator("#results article").last.scroll_into_view_if_needed()
            expect(page.locator("#results article")).to_have_count(step * 24)
            assert card_keys(page) == sorted_keys[:step * 24], (step, params)
        page.locator("#fewer-cases").click()
        assert card_keys(page) == sorted_keys[:24]

        # Flipping direction must preserve tie order and the user's last choice.
        page.locator("#gallery-direction").click()
        by_heat = sorted(full, key=lambda key: (heat.get(key, {}).get("week", 0),
                                                heat.get(key, {}).get("total", 0)))
        assert card_keys(page) == by_heat[:24]
        order = page.locator("#gallery-sort")
        for field in ("imported", "updated"):
            order.select_option(field)
            stamps = page.locator("#results time.card-date").evaluate_all("rows => rows.map(row => row.dateTime)")
            assert stamps and stamps == sorted(stamps, reverse=True)
            page.locator("#gallery-direction").click()
            oldest = card_keys(page)
            stamps = page.locator("#results time.card-date").evaluate_all("rows => rows.map(row => row.dateTime)")
            assert stamps and stamps == sorted(stamps)
            assert show({"lang": language}) == oldest
            expect(order).to_have_value(field)
            expect(page.locator("#gallery-direction")).to_have_attribute("data-direction", "asc")
        order.select_option("name")
        expect(page.locator("#results time.card-date")).to_have_count(0)
        names = page.locator("#results h3")
        assert names.evaluate_all("""(nodes, lang) => {
            const collator = new Intl.Collator(lang, {numeric:true, sensitivity:'base'});
            return nodes.every((n,i) => !i || collator.compare(nodes[i-1].textContent,n.textContent) <= 0);
        }""", language)
        order.select_option("")
        assert card_keys(page) == full[:24]
        expect(page.locator("#gallery-direction")).to_be_hidden()

        # Change queries repeatedly on the same mounted page. A warm cache and a new
        # page must agree, including when a query yields no cards.
        queries = ["HBAO", "屏幕空间反射", "三维 LUT", "not-a-matching-technique-87651", "水体"]
        expected = {q: show({"q": q}) for q in queries}
        assert expected["三维 LUT"] == show({"q": "LUT"})
        show({"lang": language})
        for q in rng.sample(queries, len(queries)) + rng.sample(queries, 3):
            page.locator("#search").fill(q)
            page.wait_for_function("q => new URL(location.href).searchParams.get('q') === q", arg=q)
            assert card_keys(page) == expected[q], q

        # Each failed index can retry without re-fetching the source that already loaded.
        sources = ["unity-cards.json", "urp-index.json"]
        for missing in rng.sample(sources, len(sources)):
            calls = {}
            def intercept(route):
                filename = urlsplit(route.request.url).path.rsplit("/", 1)[-1]
                calls[filename] = calls.get(filename, 0) + 1
                if filename == missing and calls[filename] == 1:
                    route.fulfill(status=503, body="")
                else:
                    route.continue_()
            for name in sources:
                page.route("**/" + name, intercept)
            partial = show({"shown": 3000})
            try:
                expect(page.locator("#collection-error")).to_be_visible()
                assert set(partial) < set(full) and hidden.isdisjoint(partial), missing
                page.locator("#collection-error button").click()
                expect(page.locator("#collection-error")).to_be_hidden()
                assert card_keys(page) == full, missing
                assert calls == {name: 2 if name == missing else 1 for name in sources}, calls
            finally:
                for name in sources:
                    page.unroute("**/" + name, intercept)


def unity_index():
    return json.loads((ROOT / "website/public/unity-index.json").read_text("utf-8-sig"))


def clipboard_heat(browser):
    """Count only a copied prompt; a service failure stays retryable and a confirmed copy deduplicates."""
    rng = case_seed("clipboard-heat")
    hidden = excluded_gallery_keys()
    skills = sorted(p.parent.name for p in (ROOT / "skills").glob("*/entry.json")
                    if "skills:" + p.parent.name not in hidden and p.parent.name != "ink-slash")
    unity = sorted(row["id"] for row in unity_index()["scenes"] if "unity:" + row["id"] not in hidden)
    urp_source = json.loads((ROOT / "website/urp/source-index.json").read_text("utf-8-sig"))
    urp = sorted(row["id"] for row in urp_source["items"] if "urp:" + row["id"] not in hidden)
    cases = [("skills", rng.choice(skills), "#copy-prompt", "#tab-resources"),
             ("unity", rng.choice(unity), "#copy", "#tab-prompt"),
             ("urp", rng.choice(urp), "#copy-prompt", "#tab-resources")]
    if "skills:ink-slash" not in hidden:
        cases.append(("skills", "ink-slash", "#ink-copy", "#ink-guide-tab"))
    rng.shuffle(cases)
    with browser.new_page() as page:
        page.add_init_script("""(() => {
          const get = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function(type, ...args) {
            return type.includes('webgl') ? null : get.call(this, type, ...args);
          };
          Object.defineProperty(navigator, 'clipboard', {value: {
            writeText: async text => {
              if (window.copyPath !== 'modern') throw Error('Clipboard denied');
              window.copiedText = text;
            }
          }});
          document.execCommand = command => command === 'copy' && window.copyPath === 'fallback';
        })()""")
        page.route(lambda url: url.endswith(HEAT_PATHS), lambda route: route.fulfill(json={"stats": {}}))
        events = []
        def intercept(route):
            data = route.request.post_data_json
            if route.request.url.endswith("/rest/v1/rpc/gallery_copy"):
                data = {"key": data["item"], "visitorId": data["visitor"]}
            events.append(data)
            route.fulfill(status=response_status, json={"counted": True, "week": 1, "total": 1})
        page.route(lambda url: url.endswith(COPY_PATHS), intercept)
        for collection, slug, button, panel in cases:
            key = collection + ":" + slug
            path = slug + "/?lang=en" if collection == "skills" else "effects/?" + urlencode(
                {"collection": collection, "case": slug, "lang": "en"})
            before = len(events)
            response_status = 503
            page.goto(BASE + path, wait_until="domcontentloaded")
            if slug == "ink-slash":
                # WebGL fallback opens Resources itself. Wait for the asynchronous
                # fallback rather than toggling the drawer during initialization.
                expect(page.locator("#tune")).to_be_disabled()
                expect(page.locator(panel)).to_be_visible()
            else:
                if not page.locator(panel).is_visible():
                    page.locator(".preview-panel-toggle").click()
                page.locator(panel).click()
            copy = page.locator(button)
            share = page.locator("#ink-share" if slug == "ink-slash" else "#share")
            def click_control(control):
                # Real pointer movement wakes an idle HUD before clicking it.
                control.scroll_into_view_if_needed()
                bounds = control.bounding_box()
                assert bounds is not None
                page.mouse.move(bounds["x"] + bounds["width"] / 2,
                                bounds["y"] + bounds["height"] / 2)
                control.focus()
                control.click()
            first = rng.choice(["modern", "fallback"])
            # Acknowledging a share or refusing both clipboard APIs must never create heat.
            for action in rng.sample(["share", "refuse"], 2) + ["refuse"] * rng.randrange(2):
                page.evaluate("mode => window.copyPath = mode", first if action == "share" else "denied")
                control = share if action == "share" else copy
                click_control(control)
                expect(control).to_have_attribute("data-copy-state", "success" if action == "share" else "manual")
            assert len(events) == before, (key, events[before:])
            for i, response_status in enumerate([503, 200]):
                mode = first if i == 0 else "modern" if first == "fallback" else "fallback"
                page.evaluate("mode => window.copyPath = mode", mode)
                with page.expect_response(lambda res: res.url.endswith(COPY_PATHS)) as received:
                    click_control(copy)
                assert received.value.status == response_status
                expect(copy).to_have_attribute("data-copy-state", "success")
                if mode == "modern":
                    copied = page.evaluate("window.copiedText")
                    assert len(copied) > 30 and not copied.startswith("http"), key
            for _ in range(rng.randint(1, 3)):
                click_control(copy)
            # Drain the click tasks before checking for accidental duplicate writes.
            page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
            assert [event["key"] for event in events[before:]] == [key, key], events[before:]
        assert len({event["visitorId"] for event in events}) == 1


def retired_links(browser):
    """Retired public URLs resolve to the visible representative before mounting a viewer."""
    rng = case_seed("retired-links")
    hidden = set(content("gallery-curation")["hidden"])
    duplicates = content("gallery-duplicates")
    groups = {}
    for key in sorted(hidden):
        replacement = duplicates.get(key)
        if replacement in hidden:
            replacement = None
        group = (key.split(":")[0], replacement.split(":")[0] if replacement else None)
        groups.setdefault(group, []).append((key, replacement))
    with browser.new_page() as page:
        for pairs in groups.values():
            key, replacement = rng.choice(pairs)
            collection, slug = key.split(":")
            lang = rng.choice(["zh", "en"])
            tags = rng.sample(["vfx", "material", "depth", "normals"], 2)
            params = {"lang": lang, "tag": tags, "q": "old bookmark", "sort": "heat"}
            if collection == "skills":
                path = slug + "/"
            else:
                path = "effects/"
                params.update(collection=collection, case=slug)
            page.goto(BASE + path + "?" + urlencode(params, doseq=True) + "#details", wait_until="commit")
            if replacement:
                source, target = replacement.split(":")
                if source == "skills":
                    page.wait_for_function("id => location.pathname.endsWith('/' + id + '/')", arg=target)
                else:
                    page.wait_for_function("""([source, id]) => {
                      const p = new URLSearchParams(location.search);
                      return p.get('collection') === source && p.get('case') === id;
                    }""", arg=[source, target])
                url = urlsplit(page.url)
                query = parse_qs(url.query)
                assert (query["lang"], query["tag"], query["q"], query["sort"], url.fragment) == (
                    [lang], tags, ["old bookmark"], ["heat"], "details"), (key, replacement, page.url)
            else:
                page.wait_for_function("() => new URLSearchParams(location.search).get('unlisted') === '1'")
                assert urlsplit(page.url).fragment == "catalog", (key, page.url)


def glossary(browser):
    rng = case_seed("glossary")
    terms = content("terms")
    hidden = set(content("gallery-curation")["hidden"])
    duplicate = content("gallery-duplicates")
    studies = content("unity-term-examples")
    with browser.new_page(viewport={"width": rng.randint(370, 1200), "height": 730}) as page:
        topics = sorted({t["topic"] for t in terms})
        for topic in ["", *rng.sample(topics, min(4, len(topics)))]:
            for enabled in [True, False]:
                params = {"topic": topic, "lab": "1" if enabled else "", "lang": rng.choice(["en", "zh"]), "shown": 3000}
                page.goto(BASE + "terms/?" + urlencode(params), wait_until="domcontentloaded")
                expect(page.locator("#term-grid")).to_be_attached()
                expected = {t["slug"] for t in terms if (not topic or t["topic"] == topic) and
                            (not enabled or t.get("lab") or (t["slug"] == "hit-stop" and "skills:ink-slash" not in hidden))}
                actual = page.locator("#term-grid a").evaluate_all("a => a.map(x => x.pathname.split('/').filter(Boolean).at(-1))")
                assert set(actual) == expected and len(actual) == len(expected), params
        # Definition-only terms intentionally do not load gallery indexes.
        hidden |= set(content("gallery-removals")["removed"])
        compositions = content("gallery-compositions")
        def resolve(key):
            if key in compositions:
                return next((c for c in compositions[key] if c not in hidden), None)
            return duplicate.get(key) if key in hidden else key
        curated = [t for t in terms if t.get("exampleNotes")]
        others = [t for t in terms if not t.get("exampleNotes")]
        for t in curated + rng.sample(others, min(7, len(others))):
            lang = rng.choice(["en", "zh"])
            slug = t["slug"]
            page.goto(BASE + f"terms/{slug}/?lang={lang}", wait_until="domcontentloaded")
            if t.get("definitionOnly"):
                expect(page.locator("#related-studies")).to_be_hidden()
                assert page.locator("#term-example-strip article").count() == 0
                continue
            expect(page.locator("#term-example-strip")).to_have_attribute("aria-busy", "false")
            expect(page.locator("#term-example-error")).to_be_hidden()
            cards = page.locator("#term-example-strip article")
            found = cards.evaluate_all("cards => cards.map(c => c.dataset.key)")
            assert len(found) == len(set(found)) and hidden.isdisjoint(found), (slug, found)
            declared = list(t.get("examples", []))
            if not t.get("exampleNotes"):
                declared.extend("skills:" + d for d in t["demos"])
                declared.extend("unity:" + d["id"] for d in studies.get(slug, []))
            expected = []
            for key in declared:
                resolved = resolve(key)
                if resolved and resolved not in hidden and resolved not in expected:
                    if t.get("exampleNotes") and not (key in t["exampleNotes"] or resolved in t["exampleNotes"]):
                        continue
                    expected.append(resolved)
            if t.get("exampleNotes"):
                assert found == expected, (slug, found, expected)
            else:
                assert found[:len(expected)] == expected, (slug, found, expected)


def community(browser):
    """Published contributions share the gallery's search, filters, favorites and navigation."""
    with browser.new_page(reduced_motion="reduce") as page:
        def load(path, **params):
            page.goto(BASE + path + "?" + urlencode(params, doseq=True), wait_until="domcontentloaded")
            expect(page.locator("#results")).to_have_attribute("aria-busy", "false")
            assert urlsplit(page.url).path == urlsplit(BASE).path
            assert "community" not in parse_qs(urlsplit(page.url).query).get("tag", [])
            expect(page.locator('[data-tag="community"], #tag-filter option[value="community"]')).to_have_count(0)
            return card_keys(page)

        legacy = load("community/", lang="en", q="HBAO")
        expect(page.locator("#search")).to_have_value("HBAO")
        assert legacy == load("", lang="en", q="HBAO")
        manifests = public_contributions()
        for slug, filters in [
            ("gallery-cover-capture", {}),
            ("studio-hdr-regression", {"q": "HDR", "kind": "workflow", "engine": "WebGL2", "tag": "HDR"}),
        ]:
            assert slug not in manifests
            load("community/", case=slug, lang="zh", **filters)
            assert page.url == BASE + "?lang=zh#catalog", page.url
            expect(page.locator("#search")).to_have_value("")
        assert load("", lang="en", tag="community", shown=3000) == load("", lang="en", shown=3000)
        nav = page.locator(".gd-header .gd-links")
        expect(nav.locator('a[href*="/community/"]')).to_have_count(0)
        nav.locator('a[href*="/contribute/"]').click()
        expect(page.locator("#case-form")).to_be_visible()
        page.locator("main a.back").click()
        expect(page.locator("#results")).to_have_attribute("aria-busy", "false")
        assert urlsplit(page.url).path == urlsplit(BASE).path

        hidden = excluded_gallery_keys()
        published = {slug: entry for slug, entry in manifests.items()
                     if "community:" + slug not in hidden}
        if not published:
            return
        for kind in sorted({entry.get("kind", "other") for entry in published.values()}):
            matches = load("", tag=kind, shown=3000)
            assert {k for k in matches if k.startswith("community:")} == {
                "community:" + slug for slug, entry in published.items() if entry.get("kind", "other") == kind}

        slug, manifest = max(published.items(), key=lambda pair: sum(
            bool(pair[1].get(field)) for field in ("author", "tags", "engines")))
        key = "community:" + slug
        title = manifest["title"]
        names = title if isinstance(title, dict) else {"en": title}
        for language, name in names.items():
            assert key in load("", lang="zh" if language == "en" else "en", q=name, shown=3000)
        author = manifest.get("author", {}).get("name", "").strip()
        filters = {"kind": manifest.get("kind", "other")}
        expected = {filters["kind"]}
        for field in ("engine", "tag"):
            if manifest.get(field + "s"):
                filters[field] = manifest[field + "s"][0]
                expected.add("community:" + filters[field])
        assert key in load("community/", lang="en", q=author or slug, **filters)
        query = parse_qs(urlsplit(page.url).query)
        assert set(query["tag"]) == expected and query["q"] == [author or slug] and query["lang"] == ["en"]
        card = page.locator(f'#results article[data-collection="community"][data-case-id="{slug}"]')
        if author:
            expect(card).to_contain_text(author)
        expect(card.locator(".card-prompt-copy, .card-curation-toggle, [data-heat-key]")).to_have_count(0)
        card.locator(".card-favorite").click()
        expect(card.locator(".card-favorite")).to_have_attribute("aria-pressed", "true")
        assert load("", lang="zh", favorites=1) == [key]
        card.locator(".effect-open").click()
        expect(page.locator(".case-detail h1")).to_have_text(names.get("zh") or names["en"])
        assert parse_qs(urlsplit(page.url).query)["case"] == [slug]
        source = manifest["source"]
        if source == ".":
            source = "https://github.com/csdjk/GameDev-AI/tree/main/community/cases/" + slug
        expect(page.locator(".case-actions a").first).to_have_attribute("href", page.evaluate("s => new URL(s).href", source))
        if "tag" in filters:
            page.locator(".case-tags a").first.click()
            expect(page.locator("#results")).to_have_attribute("aria-busy", "false")
            assert urlsplit(page.url).path == urlsplit(BASE).path
            assert parse_qs(urlsplit(page.url).query)["tag"] == ["community:" + filters["tag"]]
            assert key in card_keys(page)


def contribution(browser):
    """A valid form generates files accepted by the real review CLI, with the correct license."""
    rng = case_seed("contribution")
    with tempfile.TemporaryDirectory() as temp, browser.new_page() as page:
        root = Path(temp)
        expected_credits = []
        for i in range(8):
            with_license = bool(i & 2)
            bundled = bool(i & 1)
            lang = rng.choice(["en", "zh"])
            page.goto(BASE + "contribute/?lang=" + lang, wait_until="domcontentloaded")
            page.evaluate("sessionStorage.clear()")
            page.reload(wait_until="domcontentloaded")
            project = "Demo-" + str(rng.randrange(100000))
            source = f"https://github.com/example/{project}" + rng.choice(["", ".git", "/tree/main", "/releases"])
            page.locator("#source").fill(source)
            assert page.locator("#case-title").input_value() == project
            if bundled:
                page.locator("#source-mode").select_option("bundled")
                page.locator("#author").fill("Example Author")
            if bundled or i % 3:
                title = rng.choice(["光照与阴影", "Démo à la carte", "水墨 / 🎮", "Render study"]) + str(i)
                page.locator("#case-title").fill(title)
            else:
                title = project
            summary = rng.choice(["One effect.", "一段互动演示。", "Précis et lisible."]) * rng.choice([1, 8, 25])
            page.locator("#summary").fill(summary)
            if with_license:
                page.locator("#case-options > summary").click()
                page.locator("#license-options > summary").click()
                page.locator("#license").fill("BSD-3-Clause")
            page.locator("#export-options > summary").click()
            credits = page.locator("#preview-credits").inner_text()
            if with_license:
                assert "BSD-3-Clause" in credits
            else:
                assert ("MIT" in credits) == bundled
            assert page.locator("#case-form").evaluate("f => f.checkValidity()")
            manifest = json.loads(page.locator("#manifest-json").input_value())
            path = page.locator("#preview-path").inner_text()
            assert re.fullmatch(r"community/cases/[a-z0-9]+(?:-[a-z0-9]+)*/case\.json", path)
            assert manifest["source"] == ("." if bundled else source) and manifest["title"] == title
            assert manifest["summary"] == summary and ("license" in manifest) == with_license
            href = page.locator("#create-file").get_attribute("href")
            params = parse_qs(urlsplit(href).query)
            assert params["filename"] == [path] and len(href) <= 1800
            if "value" in params:
                assert json.loads(params["value"][0]) == manifest
            page.reload(wait_until="domcontentloaded")
            assert json.loads(page.locator("#manifest-json").input_value()) == manifest
            case_file = root / path
            case_file.parent.mkdir(parents=True)
            case_file.write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
            if bundled:
                (case_file.parent / "main.js").write_text("export default 1;", encoding="utf-8")
            expected_credits.append((title, "BSD-3-Clause" if with_license else
                                     "Repository MIT (original code)" if bundled else "See upstream project"))
        subprocess.run(["node", str(ROOT / "tools/check-community.mjs"), "--root", temp,
                        "--preview", str(root / "preview")], cwd=ROOT, check=True, capture_output=True)
        review = (root / "preview/index.html").read_text("utf-8")
        articles = re.findall(r"<article>.*?</article>", review, re.S)
        for title, credit in expected_credits:
            article, = [a for a in articles if "<h2>" + html.escape(title) + "</h2>" in a]
            assert credit in article, title


def covers(browser):
    """Replacing a cover must be atomic, and removing it must be reversible."""
    rng = case_seed("covers")
    sample = (ROOT / "website/public/effect-covers/skills/ink-slash.webp").read_bytes()
    with browser.new_page() as page:
        page.goto(BASE + "contribute/?lang=en")
        page.locator("#case-options > summary").click()
        previous = ""
        removed = ""
        operations = ["valid", "invalid", "remove", "undo"]
        operations.extend(rng.choices(["valid", "invalid", "remove", "undo"], k=10))
        for i, op in enumerate(operations):
            name = f"封面 {i}.{rng.choice(['webp', 'WEBP'])}"
            if op == "valid":
                page.locator("#cover").set_input_files({"name": name, "mimeType": "image/webp", "buffer": sample})
                expect(page.locator("#cover-selected span")).to_have_text(name)
                previous, removed = name, ""
            elif op == "invalid":
                # Include both a bad signature and a plausible header with a truncated body.
                bad = rng.choice([b"broken", sample[:12]])
                page.locator("#cover").set_input_files({"name": name, "mimeType": "image/webp", "buffer": bad})
                expect(page.locator("#cover-status")).not_to_be_empty()
            elif op == "remove" and previous:
                page.locator("#remove-cover").click()
                previous, removed = "", previous
            elif op == "undo" and removed:
                page.locator("#undo-cover").click()
                previous, removed = removed, ""
            manifest = json.loads(page.locator("#manifest-json").input_value())
            assert manifest.get("cover", "") == previous, (i, op, operations)
            assert page.locator("#cover-selected").is_visible() == bool(previous)
            assert page.locator("#undo-cover").is_visible() == bool(removed)


def management(browser, require_editor=False):
    """Published sites disclose no editor; on dev, exercise staged undo and version conflicts."""
    rng = case_seed("management")
    initial = {"hidden": [], "cards": {}, "baseline": [], "baselineCards": {}, "revision": "mock-1"}
    with browser.new_page() as page:
        calls = []
        desired = []
        def endpoint(route):
            calls.append(route.request.method)
            if route.request.method == "GET":
                route.fulfill(json=initial)
                return
            changes = route.request.post_data_json
            desired.append(changes)
            pending = {entry["key"] for entry in changes["changes"] if entry["hidden"]}
            if len(desired) == 1:
                # Another editor has completed just one of the staged edits.
                initial.update(hidden=[sorted(pending)[0]], revision="mock-2")
                route.fulfill(status=409, json=initial)
            else:
                initial.update(hidden=sorted(set(initial["hidden"]) | pending), revision="mock-3")
                route.fulfill(json=initial)
        # Every write is either fulfilled by the fake curation endpoint below or aborted.
        # This keeps admin properties isolated even if a future client changes its URL.
        unexpected_writes = []
        def read_only(route):
            if route.request.method in {"GET", "HEAD", "OPTIONS"}:
                route.continue_()
            else:
                unexpected_writes.append(route.request.url)
                route.abort()
        page.route("**/*", read_only)
        page.route("**/__admin/curation", endpoint)
        page.goto(BASE + "admin/?lang=en", wait_until="domcontentloaded")
        if not page.locator('script[src*="/@vite/client"]').count():
            assert not require_editor, "--admin-only requires a local Vite dev server with the editor enabled"
            for focus in rng.sample(["skills:ink-slash", "skills:noise-dissolve", "skills:thin-film"], 2):
                page.goto(BASE + "admin/?" + urlencode({"lang": "en", "focus": focus}))
                expect(page.locator("#admin-root [role=status]")).to_contain_text("local development server")
                assert not (calls or unexpected_writes) and not page.locator("#rows, #save-local").count()
            return
        expect(page.locator("#rows")).to_have_attribute("aria-busy", "false")
        search = page.locator("#search-admin")
        search.fill(MEADOW)
        expect(page.locator(f'.pick[data-key="{MEADOW}"]')).to_be_disabled()
        expect(page.locator("#select-page")).to_be_disabled()
        search.fill("")
        expect(page.locator("#select-page")).to_be_enabled()
        keys = page.locator("#rows .pick:enabled").evaluate_all("boxes => boxes.map(x => x.dataset.key)")
        chosen = rng.sample(keys, rng.randint(3, 6))
        for key in chosen:
            page.locator(f'.pick[data-key="{key}"]').check()
        page.locator("#hide").click()
        for name, expected in [("undo", "Listed"), ("redo", "Pending unlist")]:
            page.locator(f"#{name}-stage").click()
            for key in chosen:
                expect(page.locator(f'.admin-row[data-key="{key}"] .state')).to_have_text(expected)
        page.reload()
        expect(page.locator("#rows")).to_have_attribute("aria-busy", "false")
        for key in chosen:
            expect(page.locator(f'.admin-row[data-key="{key}"] .state')).to_have_text("Pending unlist")
        page.locator("#save-local").click()
        expect(page.locator("#feedback")).to_contain_text("Another editor")
        assert {c["key"] for c in desired[0]["changes"]} == set(chosen)
        assert desired[0]["revision"] == "mock-1"
        page.locator("#save-local").click()
        expect(page.locator("#save-local")).to_be_hidden()
        assert {c["key"] for c in desired[1]["changes"]} == set(chosen) - {sorted(chosen)[0]}
        assert desired[1]["revision"] == "mock-2"
        assert initial["hidden"] == sorted(chosen)
        assert not unexpected_writes, unexpected_writes


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--admin-only", action="store_true", help="Require the local editor and run its intercepted-write properties.")
    args = parser.parse_args()
    print(f"Catalog properties: PROPERTY_SEED={SEED}", flush=True)
    with sync_playwright() as playwright:
        with playwright.chromium.launch(args=["--enable-unsafe-swiftshader"]) as browser:
            if args.admin_only:
                management(browser, require_editor=True)
                print(f"PASS catalog.management (local editor) seed={SEED}", flush=True)
            else:
                for check in (gallery, retired_links, clipboard_heat, glossary, community, contribution, covers, management):
                    check(browser)
                    print(f"PASS catalog.{check.__name__} seed={SEED}", flush=True)
