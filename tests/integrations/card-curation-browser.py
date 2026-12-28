"""Exercise card curation without writing the project's real visibility data.

Usage:
    python tests/integrations/card-curation-browser.py
    python tests/integrations/card-curation-browser.py --base http://127.0.0.1:4900/GameDev-AI/
    python tests/integrations/card-curation-browser.py --production-base http://127.0.0.1:4901/GameDev-AI/

BASE and PRODUCTION_BASE environment variables provide the same overrides.
All browser writes are intercepted or rejected. The real curation file is checked
byte-for-byte before and after the run; this script never restores or rewrites it.
"""
import argparse
from copy import deepcopy
import json
import os
from pathlib import Path
import re
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
CURATION = ROOT / "website/content/gallery-curation.json"
OUT = ROOT / "Temp/card-curation"
CARD = "#results > .effect-card"
BUTTON = ".card-curation-controls > .card-curation-toggle"


def normalized_base(value):
    return value.rstrip("/") + "/"


class FakeCuration:
    """A strict, revisioned endpoint that cannot forward a mutation to the server."""

    def __init__(self, initial):
        self.state = deepcopy(initial)
        self.state["revision"] = "browser-fixture-0"
        self.counter = 0
        self.gets = 0
        self.posts = []
        self.unexpected_writes = []
        self.fail_next = False
        self.conflict_key = None

    def advance(self):
        self.counter += 1
        self.state["revision"] = "browser-fixture-" + str(self.counter)

    def install(self, context):
        def read_only(route):
            if route.request.method in {"GET", "HEAD", "OPTIONS"}:
                route.continue_()
            else:
                self.unexpected_writes.append({
                    "method": route.request.method, "url": route.request.url
                })
                route.abort("blockedbyclient")

        # Register the specific handler last: it wins over the global write guard.
        context.route("**/*", read_only)
        context.route("**/__admin/curation*", self.handle)

    def handle(self, route):
        request = route.request
        assert urlsplit(request.url).path.endswith("/__admin/curation")
        if request.method == "GET":
            self.gets += 1
            route.fulfill(json=self.state)
            return
        if request.method != "POST":
            self.unexpected_writes.append({"method": request.method, "url": request.url})
            route.abort("blockedbyclient")
            return
        body = request.post_data_json
        self.posts.append(deepcopy(body))
        assert set(body) == {"revision", "changes"}, body
        assert isinstance(body["revision"], str) and body["revision"], body
        assert len(body["changes"]) == 1, body
        change = body["changes"][0]
        assert set(change) == {"key", "hidden"}, change
        assert isinstance(change["hidden"], bool), change
        assert re.fullmatch(r"(skills|unity|urp):[^:]+", change["key"]), change
        if self.fail_next:
            self.fail_next = False
            route.fulfill(status=500, json={"error": "Injected save failure"})
            return
        if self.conflict_key:
            self.state["hidden"] = sorted(set(self.state["hidden"]) | {self.conflict_key})
            self.conflict_key = None
            self.advance()
            route.fulfill(status=409, json=self.state)
            return
        if body["revision"] != self.state["revision"]:
            route.fulfill(status=409, json=self.state)
            return
        hidden = set(self.state["hidden"])
        if change["hidden"]:
            hidden.add(change["key"])
        else:
            hidden.discard(change["key"])
        self.state["hidden"] = sorted(hidden)
        self.advance()
        route.fulfill(json=self.state)


def keys(page):
    return page.locator(CARD).evaluate_all(
        "cards => cards.map(c => c.dataset.collection + ':' + c.dataset.caseId)"
    )


def card(page, key):
    collection, identifier = key.split(":", 1)
    return page.locator(
        CARD + '[data-collection="' + collection + '"][data-case-id="' + identifier + '"]'
    )


def wait_cards(page):
    expect(page.locator("#results")).to_have_attribute("aria-busy", "false", timeout=60000)
    page.wait_for_function("""() => {
        const cards = [...document.querySelectorAll('#results > .effect-card')];
        return cards.length > 0 && cards.every(c =>
            c.querySelectorAll(':scope > .card-curation-controls > .card-curation-toggle').length ===
                (c.dataset.collection === 'community' ? 0 : 1));
    }""", timeout=30000)


def settled_button(button):
    expect(button).to_be_enabled()
    expect(button).not_to_have_attribute("data-pending", "true")


def listed(card_locator):
    expect(card_locator).not_to_have_attribute("data-unlisted", "true")


def unlisted(card_locator):
    expect(card_locator).to_have_attribute("data-unlisted", "true")


def check_desktop(browser, base, initial):
    fixture = FakeCuration(initial)
    with browser.new_context(viewport={"width": 1440, "height": 1000},
                             device_scale_factor=1, reduced_motion="reduce") as context:
        fixture.install(context)
        page = context.new_page()
        script_errors = []
        page.on("pageerror", lambda error: script_errors.append(str(error)))
        page.goto(base + "?lang=zh#catalog", wait_until="domcontentloaded")
        wait_cards(page)
        expect(page.locator('.gd-header a[href*="admin/"]')).to_have_count(1)
        first_count = page.locator(CARD).count()
        assert first_count >= 24, first_count
        assert fixture.gets > 0, "Card controls did not read the local editor snapshot"

        # Newly appended cards must be actionable without clicking the manual More button.
        page.locator(CARD).last.scroll_into_view_if_needed()
        page.wait_for_function(
            "previous => document.querySelectorAll('#results > .effect-card').length > previous",
            arg=first_count, timeout=30000
        )
        wait_cards(page)
        loaded_count = page.locator(CARD).count()
        initial_keys = keys(page)
        target, second, third = initial_keys[:3]
        target_card = card(page, target)
        target_button = target_card.locator(BUTTON)
        target_button.scroll_into_view_if_needed()
        before_url = page.url
        before_scroll = page.evaluate("window.scrollY")
        sentinel = page.evaluate("window.__curationTestDocument = Math.random()")
        before_keys = keys(page)
        before_posts = len(fixture.posts)

        target_button.click()
        unlisted(target_card)
        settled_button(target_button)
        assert page.url == before_url, "Unlisting unexpectedly opened the effect"
        assert page.evaluate("window.__curationTestDocument") == sentinel, "Unlisting reloaded the page"
        assert keys(page) == before_keys, "The marked card moved or disappeared"
        assert abs(page.evaluate("window.scrollY") - before_scroll) <= 2, "Unlisting moved the scroll position"
        assert fixture.posts[before_posts:][0]["changes"] == [{"key": target, "hidden": True}]
        expect(page.locator(".card-curation-notice")).to_be_visible()
        assert target in fixture.state["hidden"]

        target_button.click()
        listed(target_card)
        settled_button(target_button)
        assert target not in fixture.state["hidden"]
        assert keys(page) == before_keys
        assert page.url == before_url

        # Failed persistence must not leave a false success marker; retry remains possible.
        second_card = card(page, second)
        second_button = second_card.locator(BUTTON)
        fixture.fail_next = True
        second_button.click()
        expect(page.locator(".card-curation-notice.is-error")).to_be_visible()
        settled_button(second_button)
        listed(second_card)
        assert second not in fixture.state["hidden"]
        second_button.click()
        unlisted(second_card)
        settled_button(second_button)
        second_button.click()
        listed(second_card)
        settled_button(second_button)

        # Simulate another editor hiding a different card between GET and POST.
        # Retrying must keep that concurrent change and send only the chosen card.
        third_card = card(page, third)
        third_button = third_card.locator(BUTTON)
        fixture.conflict_key = target
        before_conflict = len(fixture.posts)
        third_button.click()
        unlisted(third_card)
        settled_button(third_button)
        retried = fixture.posts[before_conflict:]
        assert len(retried) == 2, retried
        assert retried[0]["revision"] != retried[1]["revision"], retried
        assert all(p["changes"] == [{"key": third, "hidden": True}] for p in retried), retried
        assert {target, third}.issubset(fixture.state["hidden"])
        assert fixture.state.get("cards", {}) == initial.get("cards", {})

        # Saving the JSON normally causes Vite HMR. The owner page handles this
        # notification without losing card position or reloading the document.
        gets_before_hmr = fixture.gets
        allowed_default = page.evaluate("""payload => window.dispatchEvent(new CustomEvent(
            'gallery-curation-update', {cancelable:true, detail:payload}
        ))""", {
            "previous": {"hidden": initial["hidden"], "cards": {}},
            "next": {"hidden": fixture.state["hidden"], "cards": {}},
        })
        assert allowed_default is False, "The owner page did not intercept the HMR refresh"
        page.wait_for_function(
            "key => document.querySelectorAll('.effect-card[data-unlisted=true]').length > 0",
            arg=third
        )
        # Playwright's event loop must process the queued refresh before inspecting Python state.
        for _ in range(50):
            if fixture.gets > gets_before_hmr:
                break
            page.wait_for_timeout(100)
        assert fixture.gets > gets_before_hmr, "HMR did not refresh the revisioned snapshot"
        assert page.evaluate("window.__curationTestDocument") == sentinel
        assert page.url == before_url
        assert keys(page) == before_keys
        unlisted(target_card)
        unlisted(third_card)
        page.locator("#catalog").scroll_into_view_if_needed()
        page.screenshot(path=str(OUT / "desktop-marked.png"))
        assert not fixture.unexpected_writes, fixture.unexpected_writes
        assert not script_errors, script_errors
        return {
            "first_cards": first_count, "after_auto_load": loaded_count,
            "unlist_restore": True, "save_failure_retry": True,
            "conflict_keeps_other_change": True, "hmr_preserves_document": True,
            "intercepted_posts": len(fixture.posts),
        }


def check_mobile_english(browser, base, initial):
    fixture = FakeCuration(initial)
    with browser.new_context(viewport={"width": 390, "height": 844},
                             device_scale_factor=1, is_mobile=True, has_touch=True,
                             reduced_motion="reduce") as context:
        fixture.install(context)
        page = context.new_page()
        page.goto(base + "?lang=en#catalog", wait_until="domcontentloaded")
        wait_cards(page)
        expect(page.locator('.gd-header a[href*="admin/"]')).to_have_count(1)
        chosen = keys(page)[0]
        chosen_card = card(page, chosen)
        button = chosen_card.locator(BUTTON)
        button.scroll_into_view_if_needed()
        words = " ".join([button.inner_text(), button.get_attribute("aria-label") or "",
                          button.get_attribute("title") or ""]).lower()
        assert "unlist" in words, words
        rectangle = button.bounding_box()
        assert rectangle and rectangle["width"] >= 32 and rectangle["height"] >= 32, rectangle
        assert rectangle["x"] >= 0 and rectangle["x"] + rectangle["width"] <= 391, rectangle
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        before_url = page.url
        button.click()
        unlisted(chosen_card)
        settled_button(button)
        assert page.url == before_url
        words = " ".join([button.inner_text(), button.get_attribute("aria-label") or "",
                          button.get_attribute("title") or ""]).lower()
        assert "restore" in words, words
        page.screenshot(path=str(OUT / "mobile-english-marked.png"))
        button.click()
        listed(chosen_card)
        settled_button(button)
        assert not fixture.unexpected_writes, fixture.unexpected_writes
        return {"viewport": 390, "unlist_restore": True, "english_labels": True}


def check_hmr_restore(browser, base, initial):
    """A hidden card edited elsewhere must refresh when its new content returns."""
    fixture = FakeCuration(initial)
    with browser.new_context(viewport={"width": 1280, "height": 900},
                             reduced_motion="reduce") as context:
        fixture.install(context)
        page = context.new_page()
        page.goto(base + "?lang=en#catalog", wait_until="domcontentloaded")
        wait_cards(page)
        target = keys(page)[0]
        target_card = card(page, target)
        initial_hidden = list(fixture.state["hidden"])
        initial_cards = deepcopy(fixture.state.get("cards", {}))
        sentinel = page.evaluate("window.__hmrRestoreSentinel = Math.random()")

        def public_state():
            hidden = set(fixture.state["hidden"])
            return {
                "hidden": sorted(hidden),
                "cards": {key: value for key, value in fixture.state.get("cards", {}).items()
                          if key not in hidden},
            }

        def notify(previous, next_state, handled):
            before_gets = fixture.gets
            allowed = page.evaluate("""payload => window.dispatchEvent(new CustomEvent(
                'gallery-curation-update', {cancelable:true, detail:payload}
            ))""", {"previous": previous, "next": next_state})
            assert allowed is not handled, (handled, allowed)
            if handled:
                for _ in range(50):
                    if fixture.gets > before_gets:
                        break
                    page.wait_for_timeout(100)
                assert fixture.gets > before_gets, "Handled HMR update never refreshed the snapshot"
                assert page.evaluate("window.__hmrRestoreSentinel") == sentinel

        before = public_state()
        fixture.state["hidden"] = sorted(set(initial_hidden) | {target})
        fixture.advance()
        after_hide = public_state()
        notify(before, after_hide, handled=True)
        unlisted(target_card)

        fixture.state["hidden"] = initial_hidden
        fixture.advance()
        after_unchanged_restore = public_state()
        notify(after_hide, after_unchanged_restore, handled=True)
        listed(target_card)

        # Repeat with a concurrent edit while hidden. Public projection omits the
        # hidden override, so its reappearance on restore must be checked against
        # the last visible content rather than ignored because it was hidden.
        fixture.state["hidden"] = sorted(set(initial_hidden) | {target})
        fixture.advance()
        hidden_again = public_state()
        notify(after_unchanged_restore, hidden_again, handled=True)
        unlisted(target_card)
        changed = deepcopy(initial_cards.get(target, {}))
        changed["title"] = {"en": "Concurrent card edit", "zh": "另一个窗口编辑后的卡片"}
        fixture.state.setdefault("cards", {})[target] = changed
        fixture.advance()
        hidden_edited = public_state()
        notify(hidden_again, hidden_edited, handled=True)
        fixture.state["hidden"] = initial_hidden
        fixture.advance()
        notify(hidden_edited, public_state(), handled=False)

        # dispatchEvent alone intentionally does not reload. Returning true is the
        # signal the real curation-state HMR bridge uses to refresh changed cards.
        assert not fixture.posts and not fixture.unexpected_writes
        return {"unchanged_restore_keeps_document": True, "edited_restore_requests_reload": True}


def check_production(browser, base, initial):
    fixture = FakeCuration(initial)
    with browser.new_context(viewport={"width": 1280, "height": 900},
                             reduced_motion="reduce") as context:
        fixture.install(context)
        page = context.new_page()
        page.goto(base + "?lang=en#catalog", wait_until="domcontentloaded")
        expect(page.locator("#results")).to_have_attribute("aria-busy", "false", timeout=60000)
        assert page.locator(CARD).count() > 0
        assert page.locator(".card-curation-controls").count() == 0
        assert page.locator('.gd-header a[href*="admin/"]').count() == 0
        page.goto(base + "admin/?lang=en", wait_until="domcontentloaded")
        expect(page.locator("#admin-root [role=status]")).to_contain_text("local development server")
        assert page.locator("#rows").count() == 0
        assert fixture.gets == 0 and not fixture.posts
        assert not fixture.unexpected_writes, fixture.unexpected_writes
        return {"controls_absent": True, "admin_page_denied": True, "admin_requests": 0}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default=os.environ.get("BASE", "http://127.0.0.1:4900/GameDev-AI/"))
    parser.add_argument("--production-base", default=os.environ.get("PRODUCTION_BASE", ""))
    args = parser.parse_args()
    base = normalized_base(args.base)
    before = CURATION.read_bytes()
    OUT.mkdir(parents=True, exist_ok=True)
    report = {"base": base}
    try:
        with sync_playwright() as playwright:
            # This is the only direct endpoint call and is strictly read-only.
            request = playwright.request.new_context()
            try:
                response = request.get(base + "__admin/curation")
                assert response.ok, "A loopback development server with management is required"
                initial = response.json()
                assert isinstance(initial.get("revision"), str) and isinstance(initial.get("hidden"), list)
            finally:
                request.dispose()
            with playwright.chromium.launch(headless=True) as browser:
                report["desktop"] = check_desktop(browser, base, initial)
                report["mobile_english"] = check_mobile_english(browser, base, initial)
                report["hmr_restore"] = check_hmr_restore(browser, base, initial)
                if args.production_base:
                    report["production"] = check_production(browser, normalized_base(args.production_base), initial)
        report["real_curation_unchanged"] = CURATION.read_bytes() == before
        assert report["real_curation_unchanged"], "The real curation file changed during the test"
        (OUT / "browser-verification.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        print(json.dumps(report, ensure_ascii=False, indent=2))
    finally:
        assert CURATION.read_bytes() == before, "Real curation data changed; no automatic rollback was performed"


if __name__ == "__main__":
    main()
