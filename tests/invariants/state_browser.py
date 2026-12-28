"""Replay the UI witnesses in fresh Chromium contexts. Read-only requests to the project site."""
import json
import os
from urllib.parse import parse_qs, urlencode, urlsplit

from playwright.sync_api import expect, sync_playwright

BASE = (os.getenv("INVARIANT_BASE_URL") or os.getenv("PROPERTY_BASE_URL")
        or "http://127.0.0.1:5173/GameDev-AI/").rstrip("/") + "/"

def ink(browser, width, webgl):
    url = BASE + "ink-slash/?lang=en&count=200&width=1.2&studio.contrast=1.2"
    with browser.new_context(viewport={"width":width,"height":760}) as context:
        if not webgl:
            context.add_init_script("""const get=HTMLCanvasElement.prototype.getContext;
                HTMLCanvasElement.prototype.getContext=function(kind,...args) {
                return kind.startsWith('webgl') ? null : get.call(this,kind,...args); };""")
        page = context.new_page()
        page.goto(url, wait_until="domcontentloaded")
        if webgl:
            expect(page.locator("#ink-label-radius")).to_be_attached(timeout=60000)
        else:
            expect(page.locator("#error")).to_be_visible(timeout=60000)
        toggle = page.locator(".preview-panel-toggle")
        if toggle.is_visible() and toggle.get_attribute("aria-expanded") != "true":
            toggle.click()
        if not page.locator("#ink-guide summary").is_visible():
            page.locator("#ink-guide-tab").click()
        page.locator("#ink-guide summary").click()
        text = page.locator("#ink-prompt").inner_text()
        brush = next(line for line in text.splitlines() if "droplets on impact" in line)
        return dict(brush=brush, width="Width 1.2" in text, contrast="Contrast 1.2" in text)


def copied(page):
    page.locator("#share").evaluate("button=>button.click()")
    page.wait_for_function("typeof window.auditShare==='string'")
    return parse_qs(urlsplit(page.evaluate("window.auditShare")).query)


def other_shares(browser):
    with browser.new_context() as context:
        context.add_init_script("""Object.defineProperty(navigator,'clipboard',{value:{
            writeText:async value=>{window.auditShare=value;}}});""")
        for value in [1,.5]:
            page = context.new_page()
            data = {"case":"ae1931b79fcd5a64e993e7bf217d8bc2","collection":"unity","lang":"en",
                    "edit":json.dumps(["ShaderGUI_Built-in","_CullMode",value])}
            page.goto(BASE+"effects/?"+urlencode(data),wait_until="domcontentloaded")
            # The shader GUI used by the original witness has been retired.
            # Even an edit payload must not resurrect its viewer.
            page.wait_for_function("new URLSearchParams(location.search).get('unlisted') === '1'")
            expect(page.locator("#stage")).to_have_count(0)
            page.close()
        # Exercise numeric select serialization on a live three-choice inspector.
        for value in [4, 4.5]:
            page=context.new_page()
            page.goto(BASE+"msaa/?lang=en&samples="+str(value),wait_until="domcontentloaded")
            expect(page.locator("#preview-stage")).to_have_attribute("data-ready","true",timeout=60000)
            select=page.locator("#control-samples")
            state=select.evaluate("s=>({options:[...s.options].map(o=>o.value),index:s.selectedIndex,value:s.value})")
            assert state["options"] == ["2","4","8"]
            serialized=copied(page).get("samples",["8"])[0]
            assert state["value"]==serialized and state["index"]>=0, (value,state,serialized)
            if value==4:
                assert state["index"]==1
            print(f"D1 discrete sample count, input {value}: {state}, share={serialized}",flush=True)
            page.close()
        page=context.new_page()
        page.goto(BASE+"film-grain/?lang=en&paused=1&time=1.23456&orbit=3.00123,2.00542,4.00678",wait_until="domcontentloaded")
        expect(page.locator("#preview-stage")).to_have_attribute("data-ready","true",timeout=60000)
        query=copied(page)
        print("Q1 numeric share precision: time 1.23456 ->",query["time"][0],
              ", orbit 3.00123,2.00542,4.00678 ->",query["orbit"][0],flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        with pw.chromium.launch(args=["--enable-webgl","--enable-unsafe-swiftshader"]) as browser:
            desktop=ink(browser,1100,True)
            fallback=ink(browser,1100,False)
            mobile=ink(browser,390,True)
            assert desktop["width"] and desktop["contrast"] and "200 droplets" in desktop["brush"]
            assert desktop["brush"]==fallback["brush"],(desktop,fallback)
            print("W1 full ink prompt", "COUNTEREXAMPLE" if desktop!=fallback else "same sampled settings",
                  json.dumps({"webgl":desktop,"noWebGL":fallback}),flush=True)
            print("W2 cross-device count",json.dumps({"desktop":desktop["brush"],"mobile":mobile["brush"]}),flush=True)
            other_shares(browser)
