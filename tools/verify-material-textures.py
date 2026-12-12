"""Check material texture bindings through the published preview UI."""
import argparse
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright


def verify(base):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--enable-gpu", "--enable-unsafe-swiftshader"])
        for width in (1280, 390):
            page = browser.new_page(viewport={"width": width, "height": 800})
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            def check_texture_order(scope):
                panel = page.locator(scope)
                expect(panel.locator(".texture-slots").first).to_be_visible()
                # Check both reading order and layout, including presets and editing tools.
                assert panel.evaluate("""panel => {
                    const slots = [...panel.querySelectorAll(".texture-parameter-group")];
                    const firstControl = panel.querySelector(
                        ".parameter-module:not(.texture-parameter-group), .parameter-module-tools:not([hidden]), .ink-section-heading, #presets"
                    );
                    return !firstControl || slots.every(slot =>
                        (slot.compareDocumentPosition(firstControl) & Node.DOCUMENT_POSITION_FOLLOWING) &&
                        slot.getBoundingClientRect().bottom <= firstControl.getBoundingClientRect().top + 1
                    );
                }"""), (scope, "texture groups must precede controls", page.url)

            def visit(route):
                page.goto(urljoin(base, route), wait_until="domcontentloaded")
                page.locator("#preview-stage[data-ready=true], #stage[data-ready=true], #ink-effect-parameters .texture-slots").first.wait_for(state="attached", timeout=60000)

                toggle = page.locator(".preview-panel-toggle")
                if toggle.count() and not page.locator(".preview-floating-inspector").first.is_visible():
                    toggle.click()

            visit("effects/?collection=urp&case=665b84ea3fd46bd4caae9d4f3b7e3024&lang=zh")
            group = page.locator(".texture-slots")
            rows = group.locator("[data-texture-slot]")
            expect(rows).to_have_count(2)
            expect(group).to_contain_text("冰裂纹")
            expect(group).to_contain_text("细节法线")
            for img in group.locator("img").all():
                img.scroll_into_view_if_needed()
                assert img.evaluate("async img => {await img.decode();return img.naturalWidth>0}")
            expect(page.locator("details.texture-slots, .texture-slots summary, .parameter-module-tools")).to_have_count(0)
            toggle = page.locator(".parameter-scope-tools .parameter-modules-toggle")
            expect(toggle).to_have_count(1)
            expect(toggle.locator("svg")).to_have_count(1)
            toggle.click()
            expect(page.locator("#effect-parameters .parameter-module:not([hidden])[open]")).to_have_count(0)
            expect(rows.first).to_be_hidden()
            page.locator(".parameter-language").select_option("en")
            expect(group).to_have_attribute("aria-label", "Textures")
            toggle.click()
            expect(group).to_contain_text("Detail normal")
            check_texture_order("#effect-parameters")

            # The retired MatCap lesson redirects to four simultaneously visible bindings.
            visit("matcap-lookdev/?lesson=1&lang=zh")
            assert "case=1293db7987a8c2f4e8d21f42d946a5ed" in page.url
            expect(rows).to_have_count(4)
            check_texture_order("#effect-parameters")
            assert len(set(group.evaluate_all("nodes => nodes.map(el => el.ariaLabel)"))) == 4
            colors = page.locator('#properties [data-material] [data-parameter="_Color"]')
            expect(colors).to_have_count(3)
            original = colors.evaluate_all("nodes => nodes.map(node => node.value)")
            colors.nth(1).fill("#234567")
            assert colors.evaluate_all("nodes => nodes.map(node => node.value)") == [original[0], "#234567", original[2]]
            page.keyboard.press("Control+z")
            assert colors.evaluate_all("nodes => nodes.map(node => node.value)") == original
            visit("ink-slash/?lang=zh")
            check_texture_order("#ink-effect-parameters")
            expect(group.locator("[data-texture-slot=brush]")).to_have_count(1)
            assert group.locator("[data-texture-slot=stamp]").count() >= 1
            visit("effects/?collection=urp&case=63196961dad9e694f855ee7003ae6361&lang=zh")
            expect(group).to_have_count(0)
            visit("effects/?collection=unity&case=c0a98ebe50e106b4b80c9f737e91af2d&lang=zh")
            expect(page.locator("#material-select, #scene-material-select")).to_have_count(0)
            check_texture_order("#effect-parameters")
            water_rows = page.locator('#properties [data-material^="Water_InteractionParticle"] .texture-slots li')
            expect(water_rows.filter(has_text="waterNormal.png")).to_have_count(1)
            expect(water_rows.filter(has_text="WaterRingRT")).to_have_count(1)
            expect(water_rows.filter(has_text="WaterRingRT").locator("img, input[type=file]")).to_have_count(0)
            expect(water_rows.filter(has_text="waterNormal.png").locator("input[type=file]")).to_have_count(1)
            expect(page.locator('#properties [data-material^="WaterRing "] [data-parameter="_RingRange"]')).to_be_visible()
            expect(page.locator('#properties [data-material^="WaterRing "] .texture-slots')).to_have_count(0)
            visit("effects/?collection=unity&case=9236b284b8ae0a8489d8ddb1a3d5d671&lang=zh")
            textures = page.locator("#properties [data-material] .texture-slots")
            expect(textures).to_have_count(2)
            for material in textures.all():
                expect(material.locator("li")).to_have_count(1)
            assert len(set(textures.evaluate_all("nodes => nodes.map(el => el.ariaLabel)"))) == 2
            visit("effects/?collection=unity&case=53ca73ff3a320df4084e6145f8a5c48a&lang=zh")
            check_texture_order("#effect-parameters")
            page.locator(".preview-scene-toggle").click()
            check_texture_order("#preview-scene-parameters")
            assert not errors, errors
            print(f"{width}px: ice files, language and collapse, MatCap, ink, empty material, simultaneous Unity materials and texture-only bindings, texture-first ordering on both tabs", flush=True)
            page.close()
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site")
    verify(parser.parse_args().site.rstrip("/") + "/")
