"""Replay ordinary glossary and contribution witnesses against the public build. No GitHub requests."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from os import environ
from pathlib import Path
import re
from threading import Thread
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

DIST = Path(__file__).resolve().parents[2] / "dist"

class PublicBuild(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        prefix = "/GameDev-AI/"
        if path.startswith(prefix):
            path = "/" + path[len(prefix):]
        return super().translate_path(path)

    def copyfile(self, source, outputfile):
        try:
            super().copyfile(source, outputfile)
        except (ConnectionResetError, ConnectionAbortedError, BrokenPipeError):
            pass  # The browser can cancel unrelated assets on navigation.

    def log_message(self, *args):
        pass

def replay(base):
    base = base.rstrip("/") + "/"
    origin = urlsplit(base)
    if origin.scheme not in ("http", "https") or not origin.hostname or origin.username or origin.password:
        raise ValueError("Provide an HTTP(S) site base URL without credentials.")
    def same_origin_read(route):
        url = urlsplit(route.request.url)
        if route.request.method in ("GET", "HEAD") and (url.scheme, url.netloc) == (origin.scheme, origin.netloc):
            route.continue_()
        else:
            route.abort()
    with sync_playwright() as pw, pw.chromium.launch() as browser:
        results = []
        for title in ("水波 2", "描边 2"):
            with browser.new_context(service_workers="block") as ctx:
                ctx.route("**/*", same_origin_read)
                page = ctx.new_page()
                page.goto(base + "contribute/?lang=zh")
                page.locator("#source").fill("https://example.com/project")
                page.locator("#case-title").fill(title)
                page.locator("#summary").fill("独立游戏开发案例")
                assert page.locator("#case-form").evaluate("form => form.checkValidity()")
                href = page.locator("#create-file").get_attribute("href")
                path, = parse_qs(urlsplit(href).query)["filename"]
                assert path == page.locator("#preview-path").text_content()
                results.append(path)
        verdict = "witness reproduced" if len(set(results)) == 1 else "no longer reproduced; review"
        print("Independent valid draft directory collision:", verdict, results)
        with browser.new_context(service_workers="block") as ctx:
            ctx.route("**/*", same_origin_read)
            page = ctx.new_page()
            for word, slugs in [("ink", ["attack-combo", "mass-spring-system"]), ("rain", ["film-grain"])]:
                page.goto(base + "terms/?lang=en&q=" + word)
                page.locator("#term-grid > *").first.wait_for(state="attached")
                returned = [slug for slug in slugs if page.locator(f'#term-grid a[href*="/terms/{slug}/"]').is_visible()]
                verdict = "witness reproduced" if returned else "no longer reproduced; review"
                print(f"Public glossary {word!r}:", verdict, returned)

            page.goto(base + "?lang=en")
            page.locator('#results[aria-busy="false"]').wait_for(state="attached")
            status = page.locator("#search-status").inner_text()
            match = re.search(r"Showing (\d+) of (\d+) effects", status)
            assert match, status
            shown, total = map(int, match.groups())
            cards = page.locator("#results .effect-open")
            paths = lambda: cards.evaluate_all("(nodes) => nodes.map(node => node.href)")
            first = paths()
            assert len(first) == shown == min(24, total)
            if total > shown:
                # Change the actual window scroll position. No load-more button is activated.
                page.locator("#more-cases").evaluate("node => node.scrollIntoView({block:'center',behavior:'instant'})")
                expected = min(shown + 24, total)
                page.wait_for_function("n => document.querySelectorAll('#results .effect-open').length === n", arg=expected)
                expanded = paths()
                assert expanded[:shown] == first and len(expanded) == len(set(expanded))
                assert page.locator("#more-cases").is_visible() == (expected < total)
                print(f"Gallery automatic scroll kept the first {shown} cards and displayed {expected} of {total}")
            else:
                assert page.locator("#more-cases").is_hidden()
                print(f"Gallery exhausted its {total} cards in the first batch")

if __name__ == "__main__":
    if environ.get("INVARIANT_BASE_URL"):
        replay(environ["INVARIANT_BASE_URL"])
        raise SystemExit(0)
    if not (DIST / "contribute/index.html").is_file():
        raise SystemExit("Build the site with npm run build first.")
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(PublicBuild, directory=str(DIST))) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            replay(f"http://127.0.0.1:{server.server_port}/GameDev-AI/")
        finally:
            server.shutdown()
            thread.join()
