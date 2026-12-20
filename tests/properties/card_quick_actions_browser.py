"""Gallery quick actions: real clipboard, persistent favorites and no preview navigation."""
import json
import os
import re
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright, expect

BASE = os.environ["PROPERTY_BASE_URL"].rstrip("/") + "/"
STORAGE = "gamedev.preview.favorites.v1"


def recipe(text):
    assert not re.search(r"localhost|127\.0\.0\.1|reproduce/source\.zip|recipe\.json|npm ci", text, re.I)
    match = re.search(r"```json\s*({.*?})\s*```", text, re.S)
    assert match, text[:500]
    data = json.loads(match.group(1))
    assert "sources" not in data and "site" not in data
    assert not urlsplit(data["route"]).netloc and not urlsplit(data["route"]).scheme
    return data


def keys(page):
    return page.locator("#results > article").evaluate_all(
        "cards => cards.map(c => c.dataset.collection + ':' + c.dataset.caseId)")


def card(page, key):
    source, ident = key.split(":", 1)
    return page.locator(f'#results > article[data-collection="{source}"][data-case-id="{ident}"]')


def ready(page, lang="zh", extra=""):
    page.goto(BASE + "?lang=" + lang + "&shown=3000" + extra, wait_until="domcontentloaded")
    expect(page.locator("#results")).to_have_attribute("aria-busy", "false", timeout=30000)


def main():
    with sync_playwright() as playwright, playwright.chromium.launch(args=["--enable-unsafe-swiftshader"]) as browser:
        with browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce",
                                 permissions=["clipboard-read", "clipboard-write"]) as context:
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.add_init_script("""(() => {
                window.webglRequests = 0;
                const get = HTMLCanvasElement.prototype.getContext;
                HTMLCanvasElement.prototype.getContext = function(type,...args) {
                    if (type.includes('webgl')) window.webglRequests++;
                    return get.call(this,type,...args);
                };
            })()""")
            posts = []
            page.route(lambda url: url.endswith(("/api/effect-heat", "/rest/v1/rpc/gallery_heat")),
                       lambda route: route.fulfill(json={"stats": {}}))
            def heat_copy(route):
                field = "item" if route.request.url.endswith("/rest/v1/rpc/gallery_copy") else "key"
                posts.append(route.request.post_data_json[field])
                route.fulfill(json={"counted": True, "week": 1, "total": 1})
            page.route(lambda url: url.endswith(("/api/effect-heat/copy", "/rest/v1/rpc/gallery_copy")), heat_copy)
            ready(page)
            available = keys(page)
            assert available
            chosen = [next(k for k in available if k.startswith(prefix) and k != "skills:ink-slash"
                           and card(page,k).locator(".card-prompt-copy").count())
                      for prefix in ("skills:", "unity:", "urp:")]
            if "skills:ink-slash" in available:
                chosen.append("skills:ink-slash")
            print("Testing cards", chosen, flush=True)
            original_url = page.url
            for key in chosen:
                selected = card(page, key)
                favorite = selected.locator(".card-favorite")
                expect(favorite).to_have_attribute("aria-pressed", "false")
                favorite.click()
                expect(favorite).to_have_attribute("aria-pressed", "true")
                copy = selected.locator(".card-prompt-copy")
                copy.click()
                expect(copy).to_have_attribute("data-copy-state", "success", timeout=30000)
                text = page.evaluate("navigator.clipboard.readText()")
                state = recipe(text)
                assert state["key"] == key, (key, state)
                assert state["route"] and "Three.js" in text and "Vite" in text
                assert "按默认预览复现" in text and "验收标准" in text and "交付内容" in text, key
                assert not re.search(r"\{\{\s*[\w-]+\s*\}\}",text),key
                assert page.url == original_url and page.evaluate("window.webglRequests") == 0
                assert not page.locator(".gallery-preview-open").count()
                print("Copied full prompt:", key, len(text), "characters", flush=True)
            expect(page.locator("#favorites-filter .filter-count")).to_have_text(str(len(chosen)))
            page.wait_for_function("keys => keys.every(key => JSON.parse(localStorage.getItem('"+STORAGE+"')).includes(key))", arg=chosen)
            assert set(posts) == set(chosen), posts
            page.locator("#favorites-filter").click()
            expect(page.locator("#favorites-filter")).to_have_attribute("aria-pressed","true")
            assert set(keys(page)) == set(chosen)
            assert parse_qs(urlsplit(page.url).query)["favorites"] == ["1"]
            page.reload(wait_until="domcontentloaded")
            expect(page.locator("#results")).to_have_attribute("aria-busy", "false", timeout=30000)
            assert set(keys(page)) == set(chosen)
            for key in chosen:
                expect(card(page,key).locator(".card-favorite")).to_have_attribute("aria-pressed","true")
            # Changing locale must not change the key, and must copy English instructions.
            ready(page, "en", "&favorites=1")
            assert set(keys(page)) == set(chosen)
            copy = card(page, chosen[0]).locator(".card-prompt-copy")
            copy.click()
            expect(copy).to_have_attribute("data-copy-state","success",timeout=30000)
            text = page.evaluate("navigator.clipboard.readText()")
            assert "Reproduce the default preview" in text and recipe(text)["key"] == chosen[0]
            assert parse_qs(urlsplit(recipe(text)["route"]).query)["lang"] == ["en"]
            # Clipboard errors never claim success and expose a selectable fallback.
            page.evaluate("""() => {
                Object.defineProperty(navigator,'clipboard',{value:{
                  write: async()=>{throw Error('Denied')},
                  writeText: async()=>{throw Error('Denied')}
                },configurable:true});
                document.execCommand=()=>false;
            }""")
            copy.click()
            dialog = page.locator(".card-prompt-manual")
            expect(dialog).to_be_visible(timeout=30000)
            assert recipe(dialog.locator("textarea").input_value())["key"] == chosen[0]
            dialog.locator("button").click()
            expect(dialog).to_have_count(0)
            # Narrow cards: buttons stay inside the card without overlapping the title.
            page.set_viewport_size({"width":375,"height":800})
            page.locator("#results > article").first.scroll_into_view_if_needed()
            assert page.locator("#results > article").evaluate_all("""cards => cards.every(card => {
              const c=card.getBoundingClientRect(), a=card.querySelector('.card-quick-actions').getBoundingClientRect(),
              title=card.querySelector('h3').getBoundingClientRect();
              return a.left>=c.left-1 && a.right<=c.right+1 && a.top>=c.top &&
                (title.right<=a.left+1 || title.top>=a.bottom-1);
            })""")
            # Unfavorite while filtered; only the chosen effect disappears immediately.
            card(page,chosen[-1]).locator(".card-favorite").click()
            expect(card(page,chosen[-1])).to_have_count(0)
            assert set(keys(page)) == set(chosen[:-1])
            page.reload(wait_until="domcontentloaded")
            expect(page.locator("#results")).to_have_attribute("aria-busy","false",timeout=30000)
            assert set(keys(page)) == set(chosen[:-1])
            page.locator("#clear-browse").click()
            expect(page.locator("#favorites-filter")).to_have_attribute("aria-pressed","false")
            assert "favorites" not in parse_qs(urlsplit(page.url).query)
            assert not errors, errors
            print("Favorites persistence, filtering, localization, clipboard fallback, narrow cards and no WebGL passed",flush=True)


if __name__ == "__main__":
    main()
