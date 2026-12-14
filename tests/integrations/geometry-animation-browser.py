"""Exercise the animated geometry-shader preview against a running public gallery.

    python tests/integrations/geometry-animation-browser.py http://127.0.0.1:4901/GameDev-AI/

Uses the actual Three render scene to distinguish articulated movement from a
turntable. Writes diagnostic screenshots/JSON under Temp; never edits curation.
"""
import argparse
import asyncio
import json
import math
import runpy
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from PIL import ImageStat
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
STUDIO = runpy.run_path(str(ROOT / "tools/verify-studio-controls.py"))
CAPTURE = STUDIO["CAPTURE"]
SCENE = "9457c91a0a778504481140a5f7f51081"
KINDS = ("GeometryShader1", "GeometryShader2", "GeometryShader3")
MODELS = ("quinn", "sphere", "cube", "capsule", "plane", "cylinder", "cloth", "gem")
MATERIAL_CASES = {
    "a7cdc157fb292c04681a6ad51602a303": "PBR_Custom",
    "78a6f75efd6ad1946875c0a0e01c5de8": "LaserPBR",
}
STANDALONE = {
    "88d22ea66ff6f6744a03ea0ea3c07c19": "GeometryShader1",
    "287ab6c93209500428ae55d7bd2a4152": "GeometryShader2",
    "0d77c30e3ea3a634c877bbf2474137ca": "GeometryShader3",
}

PROBE = """
(() => {
  window.__THREE_DEVTOOLS__ = new EventTarget();
  let subjectScene, subjectCamera, subjectRenderer;
  const adapter = node => {
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    return materials.find(m => /^GeometryShader[123]$/.test(m?.userData?.unityShader?.adapter))
      ?.userData.unityShader.adapter;
  };
  window.__THREE_DEVTOOLS__.addEventListener('observe', ({detail: scene}) => {
    if (!scene.isScene) return;
    const original = scene.onBeforeRender;
    scene.onBeforeRender = function(renderer, current, camera, ...rest) {
      original.call(this, renderer, current, camera, ...rest);
      if (!camera.isPerspectiveCamera) return;
      let found = Boolean(scene.userData.previewModel);
      scene.traverseVisible(node => { if (adapter(node)) found = true; });
      // Lock the primary camera before the floor Reflector renders this scene again.
      if (found && (!subjectCamera || subjectScene !== scene)) {
        subjectScene = scene; subjectCamera = camera; subjectRenderer = renderer;
      }
    };
  });
  const memory = () => subjectRenderer ? {
    ...subjectRenderer.info.memory, programs: subjectRenderer.info.programs.length,
  } : null;
  const indexErrors = geometry => {
    let invalid = 0;
    const count = geometry.attributes.position.count, index = geometry.index;
    if (index) for (let i = 0; i < index.count; i++) {
      const value = index.getX(i);
      if (!Number.isInteger(value) || value < 0 || value >= count) invalid++;
    }
    return invalid;
  };
  const pureViolations = () => {
    const root = subjectScene.getObjectByName('Shared material preview'), invalid = [];
    for (const cell of root?.children ?? []) {
      let primitive = false;
      cell.traverseVisible(node => { if (/^GeometryShader[12]$/.test(adapter(node))) primitive = true; });
      if (!primitive) continue;
      cell.traverseVisible(node => {
        if (node.isMesh && node.geometry?.attributes?.position?.count)
          invalid.push({cell: cell.name, node: node.name, vertices: node.geometry.attributes.position.count,
            colorWrite: node.material?.colorWrite, depthWrite: node.material?.depthWrite});
      });
    }
    return invalid;
  };
  window.readGeometryPose = () => {
    if (!subjectScene || !subjectCamera) return null;
    subjectScene.updateMatrixWorld(true);
    const families = {};
    subjectScene.traverseVisible(node => {
      const kind = adapter(node), position = node.geometry?.attributes?.position;
      if (!kind || !position?.count) return;
      const result = families[kind] ??= {positions: [], matrices: [], centers: [], nodes: 0, vertices: 0, extent: 0,
        indices: 0, invalidIndices: 0, badAttributes: [], geometries: [], materials: [], uniforms: []};
      result.nodes++;
      result.vertices += position.count;
      result.indices += node.geometry.index?.count ?? 0;
      result.invalidIndices += indexErrors(node.geometry);
      result.geometries.push(node.geometry.uuid);
      result.materials.push(node.material.uuid);
      const color = node.material.uniforms?._Color?.value;
      result.uniforms.push({color: color?.toArray?.() ?? (color ? Array.from(color) : null),
        power: node.material.uniforms?._Power?.value ?? null});
      result.matrices.push(...node.matrixWorld.elements);
      if (node.geometry.boundingBox)
        result.centers.push(...node.geometry.boundingBox.getCenter(node.position.clone()).applyMatrix4(node.matrixWorld).toArray());
      for (const [name, attribute] of Object.entries(node.geometry.attributes))
        if (attribute.count !== position.count) result.badAttributes.push(name);
      const p = node.position.clone(), q = p.clone();
      const step = Math.max(1, Math.floor(position.count / 64));
      for (let i = 0; i < position.count; i++) {
        if (node.isSkinnedMesh) node.getVertexPosition(i, p);
        else p.fromBufferAttribute(position, i);
        if (kind === "GeometryShader3") {
          const face = node.geometry.attributes.atlasFace, random = node.geometry.attributes.atlasRandom;
          const power = node.material.uniforms?._Power?.value ?? 0;
          if (face && random) p.addScaledVector(q.fromBufferAttribute(face, i), power * random.getX(i));
        }
        p.applyMatrix4(node.matrixWorld);
        if (i % step === 0) result.positions.push(p.x, p.y, p.z);
        q.copy(p).project(subjectCamera);
        result.extent = Math.max(result.extent, Math.abs(q.x), Math.abs(q.y));
      }
    });
    return {families, camera: [...subjectCamera.matrixWorld.elements,
      ...subjectCamera.projectionMatrix.elements], aspect: subjectCamera.aspect,
      model: subjectScene.userData.previewModel, solidMeshes: pureViolations(), memory: memory()};
  };
  window.readMaterialPreview = () => {
    if (!subjectScene || !subjectCamera) return null;
    subjectScene.updateMatrixWorld(true);
    const root = subjectScene.getObjectByName('Shared material preview'), draws = [];
    root?.traverseVisible(node => {
      const geometry = node.geometry, position = geometry?.attributes?.position;
      if (!position?.count) return;
      const p = node.position.clone(), q = p.clone(), positions = [];
      let extent = 0;
      const step = Math.max(1, Math.floor(position.count / 64));
      for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
        if (i % step === 0) positions.push(p.x, p.y, p.z);
        q.copy(p).project(subjectCamera);
        extent = Math.max(extent, Math.abs(q.x), Math.abs(q.y));
      }
      draws.push({type: node.type, vertices: position.count, indices: geometry.index?.count ?? 0,
        invalidIndices: indexErrors(geometry), positions, extent, material: node.material.uuid,
        matrix: [...node.matrixWorld.elements], attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([key, attr]) => [key, attr.count]))});
    });
    return {draws, model: subjectScene.userData.previewModel, memory: memory(),
      camera: [...subjectCamera.matrixWorld.elements, ...subjectCamera.projectionMatrix.elements]};
  };
})();
"""


class Audit:
    def __init__(self, page):
        self.errors = []
        page.on("pageerror", lambda error: self.errors.append(str(error)))
        page.on("console", lambda message: self.errors.append(message.text)
                if message.type == "error" else None)
        page.on("requestfailed", lambda request: self.errors.append(
            f"{request.url}: {request.failure}")
            if ".glb" in request.url or "/unity-assets/" in request.url else None)

    def finish(self):
        assert not self.errors, self.errors


async def context_for(browser, site, mobile=False):
    context = await browser.new_context(
        viewport={"width": 390, "height": 844} if mobile else {"width": 1152, "height": 780},
        device_scale_factor=1, is_mobile=mobile, has_touch=mobile)
    await context.add_init_script(CAPTURE["CLOCK" if mobile else "INIT"])
    await context.add_init_script(PROBE)
    if urlsplit(site).hostname in {"localhost", "127.0.0.1", "::1"}:
        await context.add_init_script("window.__recordOriginalGalleryItem = true;")
    return context


async def advance(page, seconds=0):
    await page.evaluate("""async seconds => {
      const count = Math.max(1, Math.ceil(seconds / .05));
      for (let i = 0; i < count; i++) galleryStep(seconds / count);
      await galleryComposited();
      galleryStep(0);
    }""", seconds)


async def pose(page, expected=KINDS):
    await advance(page)
    result = await page.evaluate("readGeometryPose()")
    assert result and set(result["families"]) == set(expected), (
        "Point, line and triangle outputs must all render", result)
    for key, family in result["families"].items():
        assert family["positions"] and all(math.isfinite(v) for v in family["positions"]), key
        assert family["invalidIndices"] == 0 and not family["badAttributes"], (key, family)
    assert not result["solidMeshes"], ("Point/line cells contain a filled or depth-only Mesh", result["solidMeshes"])
    return result


def max_delta(first, second):
    assert len(first) == len(second), "Topology changed unexpectedly"
    return max((abs(a - b) for a, b in zip(first, second)), default=0)


def changed_families(first, second, label):
    assert max_delta(first["camera"], second["camera"]) < 1e-9, (
        label + ": camera moved instead of the model")
    for key in first["families"]:
        assert max_delta(first["families"][key]["matrices"], second["families"][key]["matrices"]) < 1e-9, (
            label + ": object moved instead of articulated vertices", key)
    changes = {key: max_delta(first["families"][key]["positions"],
                              second["families"][key]["positions"]) for key in first["families"]}
    assert all(delta > 1e-4 for delta in changes.values()), (label, changes)
    return changes


def same_pose(first, second, label):
    assert max_delta(first["camera"], second["camera"]) < 1e-9, label + ": camera"
    for key in first["families"]:
        assert max_delta(first["families"][key]["positions"],
                         second["families"][key]["positions"]) < 1e-8, (label, key)


async def press(page, selector):
    # The fixed screenshot stage intentionally overlaps the toolbar on desktop.
    await page.locator(selector).evaluate("button => button.click()")
    await advance(page)


async def show_scope(page, scope):
    selector = "#preview-scene-parameters-tab" if scope == "scene" else "#effect-parameters-tab"
    if await page.locator(selector).count():
        await page.locator(selector).evaluate("button => button.click()")
    await advance(page)


async def animation_fields(page):
    action = page.locator("#preview-animation")
    speed = page.locator("#preview-animation-speed")
    if await action.count():
        await show_scope(page, "scene")
    else:
        await show_scope(page, "effect")
        action = page.locator('#properties select[data-parameter="PreviewAnimation"]').first
        speed = page.locator('#properties input[type="range"][data-parameter="AnimationSpeed"]').first
    return action, speed


def geometry_color(page, kind):
    return page.locator(f'#properties [data-material~="{kind}"] input[type="color"][data-parameter="_Color"]')


def triangle_power(page):
    return page.locator('#properties [data-material~="GeometryShader3"] input[type="range"][data-parameter="_Power"]')


async def material_parameters(page, stage):
    await show_scope(page, "effect")
    results = {}
    for name in KINDS:
        field = geometry_color(page, name)
        assert await field.count() == 1, (name, "Expected one color parameter")
        original = await field.input_value()
        # Test an exact editable hex round trip. Re-entering the imported
        # displayed hex intentionally preserves its higher-precision float channels.
        baseline_color = "#42b8d8"
        await STUDIO["edit"](field, baseline_color)
        before = await STUDIO["frame"](page, stage)
        await STUDIO["edit"](field, "#ed4a93")
        after = await STUDIO["frame"](page, stage)
        pixels = STUDIO["visibly_changed"](before, after)
        assert pixels > 30, (name, "Color parameter does not reach the animated output", pixels)
        await STUDIO["edit"](field, baseline_color)
        STUDIO["require_same"](before, await STUDIO["frame"](page, stage), name + " color restore")
        await STUDIO["edit"](field, original)
        results[name] = pixels
    power = triangle_power(page)
    assert await power.count() == 1, "Expected one triangle displacement parameter"
    original = await power.input_value()
    await STUDIO["edit"](power, 0)
    low = await STUDIO["frame"](page, stage)
    low_pose = await pose(page)
    await STUDIO["edit"](power, 3)
    pixels = STUDIO["visibly_changed"](low, await STUDIO["frame"](page, stage))
    high_pose = await pose(page)
    delta = max_delta(low_pose["families"]["GeometryShader3"]["positions"],
                      high_pose["families"]["GeometryShader3"]["positions"])
    assert pixels > 30 and delta > .01, ("Triangle displacement must change geometry, not only camera fit", pixels, delta)
    assert high_pose["families"]["GeometryShader3"]["extent"] <= 1.015, ("Displaced geometry is clipped", high_pose)
    await STUDIO["edit"](power, original)
    results["displacementPixels"] = pixels
    results["displacementWorldDelta"] = delta
    return results


async def model_switches(page, stage):
    await show_scope(page, "effect")
    original_colors = {}
    for kind, value in zip(KINDS, ("#489ac8", "#9278d2", "#dbaa58"), strict=True):
        color = geometry_color(page, kind)
        original_colors[kind] = await color.input_value()
        await STUDIO["edit"](color, value)
    power = triangle_power(page)
    original_power = await power.input_value()
    await STUDIO["edit"](power, .07)
    before = await pose(page)
    paused = await page.locator("#pause").get_attribute("aria-pressed")
    await show_scope(page, "scene")
    select = page.locator("#studio-model")
    assert await select.count() == 1
    # The local file picker is an option, but has no geometry until a file is chosen.
    assert await select.locator("option").evaluate_all("rows=>rows.map(row=>row.value)") == [*MODELS, "custom"]
    assert await select.input_value() == "quinn"
    signatures, rounds = {}, []
    for cycle in range(2):
        for model in (*MODELS[1:], "quinn"):
            await press(page, f'button[data-preview-model-id="{model}"]')
            state = await pose(page)
            assert state["model"]["model"] == ("Quinn" if model == "quinn" else model)
            assert max(family["extent"] for family in state["families"].values()) <= 1.015, (model, "Cropped switched subject", state)
            for kind in KINDS:
                current, original = state["families"][kind], before["families"][kind]
                assert current["materials"] == original["materials"], (model, kind, "Switch replaced edited material")
                assert current["geometries"] == original["geometries"], (model, kind, "Switch abandoned stable geometry object")
                assert current["uniforms"] == original["uniforms"], (model, kind, "Switch reset color or displacement")
            assert state["families"]["GeometryShader1"]["indices"] == 0, "Point rendering must stay non-indexed"
            assert state["families"]["GeometryShader2"]["indices"] % 2 == 0
            assert state["families"]["GeometryShader3"]["vertices"] % 3 == 0
            signatures[model] = tuple(
                (state["families"][kind]["vertices"], state["families"][kind]["indices"]) for kind in KINDS)
            if model != "quinn":
                await advance(page, .13)
                same_pose(state, await pose(page), model + " static primitive")
            else:
                same_pose(before, state, "Quinn round trip")
            assert await page.locator("#pause").get_attribute("aria-pressed") == paused, "Model change unexpectedly changed playback"
        rounds.append(state["memory"])
    assert len(set(signatures.values())) == len(MODELS), ("Changing the selector must change real topology", signatures)
    assert rounds[1]["geometries"] <= rounds[0]["geometries"], ("GPU geometry count grows after a warmed model round trip", rounds)
    assert rounds[1]["textures"] <= rounds[0]["textures"], ("GPU texture count grows after a warmed model round trip", rounds)
    await show_scope(page, "effect")
    for kind, original_color in original_colors.items():
        await STUDIO["edit"](geometry_color(page, kind), original_color)
    await STUDIO["edit"](power, original_power)
    await press(page, "#reset")
    return {"topology": signatures, "memoryAfterRoundTrips": rounds, "purePrimitiveCells": True}


async def animation_controls(page):
    action, speed = await animation_fields(page)
    assert await action.count() == 1 and await speed.count() == 1, "Missing action or speed controls"
    values = await action.locator("option").evaluate_all("rows => rows.map(row => row.value)")
    assert values == ["0", "1", "2", "3"], ("Expected running, walking, dancing and idle", values)
    initial = await pose(page)
    initial_action = await action.input_value()
    action_results = {}
    for value, name in (("0", "running"), ("1", "walking"), ("2", "dance"), ("3", "idle")):
        await action.select_option(value)
        # A selection fits this clip's full motion envelope once. Motion within
        # that clip must still come from articulated vertices, never the camera.
        selected = await pose(page)
        await press(page, "#pause")
        await advance(page, .3)
        await press(page, "#pause")
        animated = await pose(page)
        action_results[name] = changed_families(selected, animated, name + " fixed-camera motion")
        assert max(f["extent"] for f in animated["families"].values()) <= 1.015, (name, "Selected action is clipped", animated)
    await action.select_option("0")
    await STUDIO["edit"](speed, .25)
    await press(page, "#reset")
    await press(page, "#pause")
    await advance(page, .32)
    await press(page, "#pause")
    slow = await pose(page)
    await STUDIO["edit"](speed, 2)
    await press(page, "#reset")
    await press(page, "#pause")
    await advance(page, .32)
    await press(page, "#pause")
    fast = await pose(page)
    changes = changed_families(slow, fast, "animation speed")
    await action.select_option(initial_action)
    await STUDIO["edit"](speed, 1)
    await press(page, "#reset")
    same_pose(initial, await pose(page), "action/speed restored")
    return {"actions": values, "actionMotion": action_results, "speedPoseDifference": changes}


async def prompt_controls(page):
    action, speed = await animation_fields(page)
    initial = await pose(page)
    initial_action = await action.input_value()
    await action.select_option("2")
    await STUDIO["edit"](speed, 1.35)
    await press(page, "#tab-prompt")
    prompt = await page.locator("#prompt").inner_text()
    assert "Quinn" in prompt and "RobotExpressive" not in prompt, "Prompt lost the actual animated model"
    assert prompt.count("PreviewAnimation=2") == 1 and prompt.count("AnimationSpeed=1.35") == 1, prompt
    assert "Sphere (1)" not in prompt and "Sphere (2)" not in prompt, "Prompt still describes the old scene"
    await press(page, "#tab-parameters")
    await action.select_option(initial_action)
    await STUDIO["edit"](speed, 1)
    await press(page, "#reset")
    same_pose(initial, await pose(page), "prompt edits restored")
    return {"model": "Quinn", "animation": 2, "speed": 1.35, "length": len(prompt)}


async def desktop(browser, site, output):
    context = await context_for(browser, site)
    page = await context.new_page()
    audit = Audit(page)
    try:
        url = CAPTURE["default_url"](site, "unity", SCENE) + "&studio.aa=0"
        stage = await CAPTURE["open_preview"](page, site, "unity", SCENE, url)
        pause = page.locator("#pause")
        assert not await pause.evaluate("button => button.hidden"), "Animated preview hides playback"
        assert await pause.get_attribute("aria-pressed") == "false", "Preview must start playing"
        initial = await pose(page)
        assert initial["model"]["animation"] == "Idle", initial["model"]
        first = await STUDIO["frame"](page, stage)
        assert max(ImageStat.Stat(first).stddev) > 3, "Blank geometry preview"
        first.save(output / "initial.png")
        await advance(page, .4)
        moving = await pose(page)
        changes = changed_families(initial, moving, "idle")
        active = await STUDIO["frame"](page, stage)
        assert STUDIO["visibly_changed"](first, active) > 100, "Pose changes do not reach the draw"
        active.save(output / "idle.png")
        await press(page, "#pause")
        assert await pause.get_attribute("aria-pressed") == "true"
        stopped = await pose(page)
        still = await STUDIO["frame"](page, stage)
        await advance(page, .7)
        same_pose(stopped, await pose(page), "paused")
        STUDIO["require_same"](still, await STUDIO["frame"](page, stage), "paused frame")
        await press(page, "#pause")
        await advance(page, .25)
        changed_families(stopped, await pose(page), "resumed")
        await press(page, "#pause")
        await press(page, "#reset")
        same_pose(initial, await pose(page), "reset restores camera and animation")
        STUDIO["require_same"](first, await STUDIO["frame"](page, stage), "reset first frame")
        materials = await material_parameters(page, stage)
        models = await model_switches(page, stage)
        controls = await animation_controls(page)
        prompt = await prompt_controls(page)
        audit.finish()
        print("PASS fixed-camera animation, pause/resume, materials and reset", flush=True)
        return {"movement": changes, "materials": materials, "modelSwitches": models, "animationControls": controls, "prompt": prompt}
    except Exception:
        (output / "desktop-errors.json").write_text(json.dumps({
            "errors": audit.errors,
            "state": await page.locator("body").inner_text(),
            "url": page.url,
        }, ensure_ascii=False, indent=2), encoding="utf-8")
        await page.screenshot(path=str(output / "desktop-failure.png"), full_page=True)
        raise
    finally:
        await context.close()


async def model_controls(page, stage, adapter):
    kind = (adapter,)
    before = await pose(page, kind)
    front = await STUDIO["frame"](page, stage)
    await page.mouse.move(280, 180)
    await page.mouse.down()
    await page.mouse.move(280, 262, steps=5)
    await page.mouse.up()
    same_pose(before, await pose(page, kind), adapter + " vertical drag")
    await page.mouse.move(280, 180)
    await page.mouse.down()
    await page.mouse.move(385, 199, steps=6)
    await page.mouse.up()
    turned = await pose(page, kind)
    assert max_delta(before["camera"], turned["camera"]) < 1e-9
    assert before["model"]["phase"] == turned["model"]["phase"]
    original = before["families"][adapter]["matrices"]
    rotated = turned["families"][adapter]["matrices"]
    assert max_delta(original, rotated) > .1
    for i in range(0, len(rotated), 16):
        assert max_delta(rotated[i+4:i+7], [0, 1, 0]) < 1e-8, (adapter, "Model tilted")
    # The triangle pass computes a live pose box, whose center can be slightly
    # off-axis. It must rotate about the action pivot, not about its own center.
    centers = before["families"][adapter]["centers"]
    assert centers
    for j in range(0, len(centers), 3):
        x, y, z = centers[j:j+3]
        expected = [rotated[0]*x + rotated[8]*z, y, rotated[2]*x + rotated[10]*z]
        assert max_delta(expected, turned["families"][adapter]["centers"][j:j+3]) < 1e-6, (adapter, "Pivot drift")
    assert STUDIO["visibly_changed"](front, await STUDIO["frame"](page, stage)) > 100

    if adapter != "GeometryShader1":
        return
    cursor = "getComputedStyle(document.querySelector('canvas')).cursor"
    initial = await page.evaluate(cursor)
    for exit_mode in ("release", "Escape", "blur"):
        await page.mouse.move(290, 180)
        await page.mouse.down(button="right")
        assert await page.evaluate(cursor) == "none"
        await page.mouse.move(303, 175, steps=3)
        looked = await pose(page, kind)
        await page.keyboard.down("w")
        await advance(page, .05)
        flying = await pose(page, kind)
        assert max_delta(looked["camera"][:12], flying["camera"][:12]) < 1e-8
        assert max_delta(looked["camera"][12:15], flying["camera"][12:15]) > .001
        if exit_mode == "release":
            await page.mouse.up(button="right")
        elif exit_mode == "Escape":
            await page.keyboard.press("Escape")
        else:
            await page.evaluate("window.dispatchEvent(new Event('blur'))")
        assert await page.evaluate(cursor) == initial
        stopped = await pose(page, kind)
        await advance(page, .05)
        assert max_delta(stopped["camera"], (await pose(page, kind))["camera"]) < 1e-8
        await page.keyboard.up("w")
        if exit_mode != "release":
            await page.mouse.up(button="right")
    await press(page, "#reset")
    reset = await pose(page, kind)
    assert max_delta(before["camera"], reset["camera"]) < 1e-8
    assert max_delta(original, reset["families"][adapter]["matrices"]) < 1e-8


async def standalone(browser, site, output):
    context = await context_for(browser, site)
    results = {}
    try:
        for key, kind in STANDALONE.items():
            page = await context.new_page()
            audit = Audit(page)
            try:
                url = CAPTURE["default_url"](site, "unity", key) + "&studio.aa=0"
                stage = await CAPTURE["open_preview"](page, site, "unity", key, url)
                before = await pose(page, (kind,))
                assert before["model"]["animation"] == "Idle", (kind, before["model"])
                await advance(page, .37)
                after = await pose(page, (kind,))
                results[kind] = changed_families(before, after, kind + " standalone")
                assert after["families"][kind]["extent"] <= 1.015, (kind, "Cropped character", after["families"][kind]["extent"])
                (await STUDIO["frame"](page, stage)).save(output / (kind + ".png"))
                await model_controls(page, stage, kind)
                await press(page, "#tab-prompt")
                prompt = await page.locator("#prompt").inner_text()
                assert "Quinn" in prompt and "RobotExpressive" not in prompt and "PreviewAnimation=3" in prompt and "AnimationSpeed=1" in prompt, (kind, prompt)
                assert "Sphere (1)" not in prompt and "Sphere (2)" not in prompt, (kind, "Old scene prompt")
                audit.finish()
            finally:
                await page.close()
    finally:
        await context.close()
    print("PASS all three standalone shader previews animate", flush=True)
    return results


async def ordinary_materials(browser, site, output):
    context = await context_for(browser, site)
    results = {}
    try:
        for key, name in MATERIAL_CASES.items():
            page = await context.new_page()
            audit = Audit(page)
            try:
                url = CAPTURE["default_url"](site, "unity", key) + "&studio.aa=0"
                stage = await CAPTURE["open_preview"](page, site, "unity", key, url)
                await advance(page)
                # PBR previews open on a sphere. Exercise the same picker as the point study.
                assert await page.locator("#studio-model").input_value() == "sphere", name
                await press(page, 'button[data-preview-model-id="quinn"]')
                # Quinn loads asynchronously and the capture clock owns requestAnimationFrame.
                await page.wait_for_function("() => { galleryStep(0); return readMaterialPreview()?.model?.model === 'Quinn'; }",
                                             polling=60)
                await advance(page)
                initial = await page.evaluate("readMaterialPreview()")
                assert initial and initial["model"]["model"] == "Quinn" and initial["draws"], (name, initial)
                assert initial["model"]["animation"] == "Idle", (name, initial["model"])
                assert all(draw["invalidIndices"] == 0 and draw["extent"] <= 1.015 for draw in initial["draws"]), (name, initial)
                await advance(page, .23)
                moving = await page.evaluate("readMaterialPreview()")
                assert max_delta(initial["camera"], moving["camera"]) < 1e-9, (name, "camera turntable")
                for first, current in zip(initial["draws"], moving["draws"]):
                    assert max_delta(first["matrix"], current["matrix"]) < 1e-9, (name, "object turntable")
                    assert max_delta(first["positions"], current["positions"]) > 1e-4, (name, "Quinn is not animated")
                await press(page, "#pause")
                await show_scope(page, "effect")
                values = await page.locator("#properties [data-parameter]").evaluate_all(
                    "rows=>rows.map(row=>[row.dataset.parameter,row.type,row.value])")
                await show_scope(page, "scene")
                select = page.locator("#studio-model")
                assert await select.input_value() == "quinn", (name, "Shared selector missing")
                counts = {}
                for model in ("cube", "quinn"):
                    await press(page, f'button[data-preview-model-id="{model}"]')
                    await advance(page)
                    state = await page.evaluate("readMaterialPreview()")
                    assert state["model"]["model"] == ("Quinn" if model == "quinn" else model)
                    assert [draw["material"] for draw in state["draws"]] == [draw["material"] for draw in initial["draws"]], (name, "Material replaced")
                    assert all(draw["invalidIndices"] == 0 and draw["extent"] <= 1.015 for draw in state["draws"]), (name, model, state)
                    for draw in state["draws"]:
                        assert all(count == draw["vertices"] for count in draw["attributes"].values()), (name, model, draw)
                    assert await page.locator("#properties [data-parameter]").evaluate_all(
                        "rows=>rows.map(row=>[row.dataset.parameter,row.type,row.value])") == values, (name, "Effect parameters reset")
                    counts[model] = [(draw["vertices"], draw["indices"]) for draw in state["draws"]]
                assert counts["cube"] != counts["quinn"], (name, "The geometry did not switch")
                (await STUDIO["frame"](page, stage)).save(output / (name + ".png"))
                await press(page, "#tab-prompt")
                prompt = await page.locator("#prompt").inner_text()
                assert "Quinn" in prompt and "RobotExpressive" not in prompt, (name, prompt)
                results[name] = {"counts": counts, "draws": len(initial["draws"]), "animated": True}
                audit.finish()
            except Exception:
                await page.screenshot(path=str(output / (name + "-failure.png")), full_page=True)
                (output / (name + "-errors.json")).write_text(json.dumps({
                    "errors": audit.errors, "body": await page.locator("body").inner_text(), "url": page.url,
                }, ensure_ascii=False, indent=2), encoding="utf-8")
                raise
            finally:
                await page.close()
    finally:
        await context.close()
    print("PASS PBR and film materials share Quinn and preserve materials while switching", flush=True)
    return results


async def shared_camera(browser, site, output):
    """Use the real share button, then check absolute camera state after model/action restore."""
    context = await context_for(browser, site)
    await context.add_init_script("""Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: {writeText: async text => { window.__previewLinkCopied = text; }},
    });""")
    results = {}

    async def copied_link(page):
        await page.evaluate("window.__previewLinkCopied = null")
        await press(page, "#share")
        await page.wait_for_function("typeof window.__previewLinkCopied === 'string'")
        return await page.evaluate("window.__previewLinkCopied")

    try:
        for model in ("sphere", "plane", "quinn"):
            page = await context.new_page()
            audit = Audit(page)
            try:
                stage = await CAPTURE["open_preview"](page, site, "unity", SCENE)
                await show_scope(page, "scene")
                await press(page, f'button[data-preview-model-id="{model}"]')
                if model == "quinn":
                    action, speed = await animation_fields(page)
                    await action.select_option("2")
                    await STUDIO["edit"](speed, "1.35")
                await advance(page, .17)
                original = await pose(page)
                # Change orbit, target and distance through the canvas controls.
                await page.mouse.move(280, 180)
                await page.mouse.down()
                await page.mouse.move(325, 155, steps=5)
                await page.mouse.up()
                await page.mouse.move(280, 180)
                await page.mouse.down(button="middle")
                await page.mouse.move(295, 192, steps=3)
                await page.mouse.up(button="middle")
                await page.mouse.wheel(0, -80)
                # Let orbit damping settle before the precision-limited share snapshot.
                for _ in range(90):
                    await advance(page)
                if await page.locator("#pause").get_attribute("aria-pressed") != "true":
                    await press(page, "#pause")
                before = await pose(page)
                assert max_delta(original["camera"], before["camera"]) > 1e-3, (
                    model, "Camera controls did not change the actual view")
                shared_url = await copied_link(page)
                query = parse_qs(urlsplit(shared_url).query)
                saved = list(map(float, query["camera"][0].split(",")))
                assert len(saved) == 11 and all(math.isfinite(value) for value in saved), shared_url
                assert max_delta(saved[:3], before["camera"][12:15]) < 2e-7, (
                    model, "Share URL does not describe the actual camera")
                assert query.get("studio.model", ["quinn"])[0] == model, query
                if model == "quinn":
                    assert query.get("preview.animation") == ["2"] and query.get("preview.speed") == ["1.35"], query

                await CAPTURE["open_preview"](page, site, "unity", SCENE, shared_url)
                restored = await pose(page)
                matrix_delta = max_delta(before["camera"], restored["camera"])
                assert matrix_delta < 2e-7, (model, "Model/action restore reframed the shared camera", matrix_delta)
                assert restored["model"]["model"] == ("Quinn" if model == "quinn" else model), restored["model"]
                assert await page.locator("#studio-model").input_value() == model
                if model == "quinn":
                    action, speed = await animation_fields(page)
                    assert await action.input_value() == "2" and await speed.input_value() == "1.35"
                    assert restored["model"]["animation"] == "Dance", restored["model"]
                second_url = await copied_link(page)
                copied = list(map(float, parse_qs(urlsplit(second_url).query)["camera"][0].split(",")))
                target_delta = max_delta(saved[3:6], copied[3:6])
                assert max_delta(saved, copied) < 2e-7, (model, "Shared camera or target changed after reload", saved, copied)
                await advance(page, .23)
                settled = await pose(page)
                assert max_delta(restored["camera"], settled["camera"]) < 2e-7, (
                    model, "Deferred framing changed the restored camera")
                results[model] = {"cameraMatrixDelta": matrix_delta, "targetDelta": target_delta,
                                  "model": restored["model"]["model"], "animation": restored["model"]["animation"]}
                audit.finish()
            except Exception:
                await page.screenshot(path=str(output / ("shared-camera-" + model + "-failure.png")), full_page=True)
                (output / ("shared-camera-" + model + "-errors.json")).write_text(json.dumps({
                    "errors": audit.errors, "body": await page.locator("body").inner_text(), "url": page.url,
                }, ensure_ascii=False, indent=2), encoding="utf-8")
                raise
            finally:
                await page.close()
    finally:
        await context.close()
    print("PASS real share links restore sphere, plane and Quinn Dance without reframing camera/target", flush=True)
    return results


async def mobile(browser, site, output):
    context = await context_for(browser, site, mobile=True)
    page = await context.new_page()
    audit = Audit(page)
    rows = []
    try:
        stage = await CAPTURE["open_preview"](page, site, "unity", SCENE)
        canvas = page.locator(stage + " canvas").first
        await canvas.tap()
        await page.locator("#pause").tap()
        await advance(page)
        assert await page.locator("#pause").get_attribute("aria-pressed") == "true"
        frozen = await pose(page)
        await advance(page, .4)
        same_pose(frozen, await pose(page), "phone pause")
        await canvas.tap()
        await page.locator("#pause").tap()
        for label, ratio in (("phone", None), ("square", 1), ("portrait", 2 / 3)):
            if ratio is not None:
                await page.locator(stage).evaluate("""(stage, ratio) => {
                  stage.style.setProperty('height', stage.clientWidth / ratio + 'px', 'important');
                  stage.style.setProperty('aspect-ratio', 'auto', 'important');
                }""", ratio)
                await page.evaluate("window.dispatchEvent(new Event('resize'))")
                await page.evaluate("galleryComposited()")
            extents = []
            for _ in range(5):
                await advance(page, .17)
                state = await pose(page)
                extents.append(max(f["extent"] for f in state["families"].values()))
            assert max(extents) <= 1.015, (label, "Animated limbs are clipped", extents)
            assert await page.evaluate("document.documentElement.scrollWidth-innerWidth") <= 1, (
                label, "Horizontal overflow")
            await page.screenshot(path=str(output / (label + ".png")), full_page=True)
            rows.append({"layout": label, "aspect": state["aspect"], "maximumExtent": max(extents)})
        audit.finish()
        print("PASS phone touch controls and animated bounds after resize", flush=True)
        return rows
    except Exception:
        await page.screenshot(path=str(output / "phone-failure.png"), full_page=True)
        raise
    finally:
        await context.close()


async def run(site, output):
    site = site.rstrip("/") + "/"
    output.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(
            args=["--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"])
        try:
            report = {"desktop": await desktop(browser, site, output),
                      "standalone": await standalone(browser, site, output),
                      "ordinaryMaterials": await ordinary_materials(browser, site, output),
                      "sharedCamera": await shared_camera(browser, site, output),
                      "mobile": await mobile(browser, site, output)}
        finally:
            await browser.close()
    (output / "browser.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("PASS geometry animation browser regression", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", nargs="?", default="http://127.0.0.1:4900/GameDev-AI/")
    parser.add_argument("--output", type=Path, default=ROOT / "Temp/geometry-animation/browser")
    args = parser.parse_args()
    asyncio.run(run(args.site, args.output))
