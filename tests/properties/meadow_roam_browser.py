"""Verify actual keyboard motion, camera, pause, and blade recovery in both preview hosts."""
import asyncio
import math
import os
import runpy
import subprocess
from pathlib import Path

from PIL import ImageChops, ImageStat
from playwright.async_api import async_playwright

BASE = os.environ["PROPERTY_BASE_URL"].rstrip("/") + "/"
X11 = os.environ.get("ROAM_X11") == "1"


async def launch_roam_browser(driver):
    args = ["--enable-webgl", "--use-angle=d3d11"] if os.name == "nt" else ["--enable-unsafe-swiftshader"]
    if X11:
        # Use SwiftShader for WebGL and keep Xvfb desktop compositing on the CPU.
        args += ["--use-gl=angle", "--use-angle=swiftshader", "--disable-gpu-compositing"]
    return await driver.chromium.launch(headless=not X11, args=args)


async def locked_move(page, x, y, dx, dy, steps=4):
    if not X11:
        await page.mouse.move(x, y, steps=steps)
        return
    # Headless Chromium's absolute CDP moves report zero deltas under pointer
    # lock on Linux. Preserve the full gesture: the first X11 event can be a
    # cursor warp from the virtual desktop, which the controller discards.
    moves = []
    for i in range(steps):
        def delta(d):
            return str(round(d * (i + 1) / steps) - round(d * i / steps))
        moves.append(await x11_input(page, "mousemove", "mousemove_relative", "--", delta(dx), delta(dy)))
    print("Locked mouse movement", moves, flush=True)


async def x11_input(page, event, *command):
    await page.evaluate("""type => {
        if (!document.pointerLockElement) throw Error("Mouse is not locked");
        window.lockedInput = new Promise(resolve => {
            function observe(e) {
                if (!e.isTrusted || (type === 'mousemove' && !(e.movementX || e.movementY))) return;
                document.removeEventListener(type, observe, true);
                resolve([e.movementX, e.movementY]);
            }
            document.addEventListener(type, observe, true);
        });
    }""", event)
    subprocess.run(["xdotool", *command], check=True)
    return await asyncio.wait_for(page.evaluate("window.lockedInput"), timeout=10)


async def locked_button(page, down, button="left"):
    if X11:
        action = "down" if down else "up"
        await x11_input(page, "pointer" + action, "mouse" + action, "1" if button == "left" else "3")
    elif down:
        await page.mouse.down(button=button)
    else:
        await page.mouse.up(button=button)


SHADOW_PROBE = Path(__file__).with_name("traveler-shadow.js").read_text(encoding="utf-8")
CAPTURE = runpy.run_path(str(Path(__file__).resolve().parents[2] / "tools/capture-effect-covers.py"))
CASES = {"urp": "ad1a8d08174bcef4ebabbf60cfe8f8b3", "unity": "98e86a5e8b2c4c54e85b1b38e49c1393"}
# Observe the rendered Three scene rather than binding tests to a keyboard controller.
PROBE = """
window.__THREE_DEVTOOLS__ = new EventTarget();
window.__THREE_DEVTOOLS__.addEventListener('observe', ({detail: renderer}) => {
  if (!renderer.isWebGLRenderer) return;
  const render = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    const field = scene.userData.meadowView;
    if (field && camera.isPerspectiveCamera) {
      const actor = scene.getObjectByName('Meadow traveler');
      window.liveMeadow = {scene,actor,field,renderer,camera};
      window.readWalk = () => ({
        position: actor.position.toArray(), eye: camera.position.toArray(),
        direction: camera.getWorldDirection(camera.position.clone()).toArray(),
        trail: field.uniforms.trail.value.slice(1).map(t => t.w),
        foot: field.uniforms.trail.value[0].w, visible: actor.visible,
        head: (actor.getObjectByName('head') ?? actor.getObjectByName('Head') ??
          actor.getObjectByName('Bip001_Head')).matrixWorld.toArray(),
        model: actor.children.length === 1 && document.querySelector('.roam-model').value,
      });
    }
    return render(scene, camera);
  };
});
"""


async def exercise(page, source, key):
    stage = await CAPTURE["open_preview"](page, BASE, source, key)

    async def step(count=1):
        return await page.evaluate("""n => {
            for(let i=0;i<n;i++) galleryStep(.05);
            if (liveMeadow.renderer.getContext().isContextLost()) throw Error("Lost meadow WebGL context");
            return readWalk();
        }""", count)

    async def drive(*keys):
        for name in keys:
            await page.keyboard.down(name)
        try:
            return await step(12)
        finally:
            for name in reversed(keys):
                await page.keyboard.up(name)

    async def wait_lock(active):
        await page.wait_for_function(
            """active => active ? document.pointerLockElement === liveMeadow.renderer.domElement
                                 : !document.pointerLockElement""",
            arg=active, polling=20, timeout=3000,
        )

    start = await step()
    await page.evaluate("checkTravelerShadow(liveMeadow)")
    assert start["model"] == "quinn"
    assert await page.locator(".field-seasons a img").count() == 3
    assert await page.locator(".field-seasons a[aria-current]").count() == 1
    assert start["visible"] and start["foot"] > 0
    # The GLB's walking clip used to face +X while idle and run faced +Z.
    # Sample the feet, not the controller's own yaw, on rendered frames.
    async def heading():
        return await page.evaluate("""() => {
          const {actor}=liveMeadow;
          const delta=side=>{
            const toe=actor.getObjectByName('ball_'+side).matrixWorld.elements;
            const heel=actor.getObjectByName('foot_'+side).matrixWorld.elements;
            return [toe[12]-heel[12],toe[14]-heel[14]];
          };
          const l=delta('l'),r=delta('r');
          return [l[0]+r[0],l[1]+r[1]];
        }""")

    forward = await drive("w")
    await wait_lock(True)
    assert await page.evaluate("getComputedStyle(liveMeadow.renderer.domElement).cursor === 'none'")
    # Chrome can clear pointerLockElement before notifying listeners. Deliver
    # the unlock between two movement keys to exercise this ordering reliably.
    await page.wait_for_function("""()=>document.querySelector('.roam-lock')?.getAttribute('aria-pressed')==='true'""", polling=20)
    await page.evaluate("""()=>{
        window.deferredUnlock=false;
        document.addEventListener('pointerlockchange',e=>{
            if(document.pointerLockElement)return;
            e.stopImmediatePropagation();
            window.deferredUnlock=true;
        },{once:true,capture:true});
        window.addEventListener('keydown',function resume(e){
            if(e.code!=='ArrowRight')return;
            window.removeEventListener('keydown',resume,true);
            document.dispatchEvent(new Event('pointerlockchange'));
        },true);
    }""")
    await page.keyboard.press("Escape")
    await wait_lock(False)
    await page.wait_for_function("window.deferredUnlock",polling=20,timeout=3000)
    assert await page.evaluate("getComputedStyle(liveMeadow.renderer.domElement).cursor !== 'none'")
    hx,hz=await heading()
    assert -hz > abs(hx), ("Quinn walk heading",hx,hz)
    assert forward["position"][2] < -.6 and max(forward["trail"]) > .4
    assert forward["eye"][2] < start["eye"][2] - .4
    assert forward["head"] != start["head"]
    await step(6)
    at_rest = await step()
    sprint = await drive("Shift", "ArrowUp", "ArrowRight")
    assert not await page.evaluate("!!document.pointerLockElement"), "Esc must survive movement keys"
    dx, _, dz = (b - a for a, b in zip(at_rest["position"], sprint["position"]))
    assert dx > 1 and abs(dx + dz) < .03, (dx, dz)
    hx,hz=await heading()
    assert hx>0 and hz<0, ("Quinn sprint heading",hx,hz)
    assert 2 * abs(forward["position"][2]) < math.hypot(dx, dz) < 2.7
    still = await step(38)
    assert max(still["trail"]) < .002, still
    assert math.dist(still["position"], (await step())["position"]) < .001

    picker = page.locator(".roam-model")
    choices = await picker.evaluate("e=>[...e.options].map(o=>o.value)")
    assert choices in (["quinn","robot"],["quinn","robot","yae"])
    if os.environ.get("MEADOW_EXPECT_YAE") == "1":
        assert "yae" in choices, "Local Yae Miko source missing from the picker"

    async def check_character(choice):
        assert await page.locator(".roam-strike").evaluate("e=>e.hidden") == (choice == "robot")
        assert await page.evaluate("""() => liveMeadow.scene.getObjectsByProperty('name','Sunshard').length""") == int(choice != "robot")
        # Check both inspectors, including collapsed or hidden groups.
        assert not await page.locator(
            '[data-character-field], [data-material="Character appearance"], '
            '[data-key^="quinn"], [data-key^="yae"], [data-parameter^="quinn"], [data-parameter^="yae"]'
        ).count()
        if choice == "quinn":
            slots = await page.evaluate("""() => liveMeadow.actor
              .getObjectByName("SKM_Quinn_Simple_LOD2").material
              .map(m => [m.metalness, !!m.metalnessMap, !!m.map,
                         .2126*m.color.r + .7152*m.color.g + .0722*m.color.b])""")
            assert [slot[:2] for slot in slots] == [[0, False], [0, False]], slots
            # The poster renderer uses the texture-free build. Its torso
            # should read as light armor, not a dark suit between white limbs.
            if not slots[1][2]:
                assert slots[1][3] >= .7 * slots[0][3], slots

    await check_character("quinn")
    for choice in choices[1:] + ["quinn"]:
        await picker.evaluate("""(e,v)=>{e.value=v;e.dispatchEvent(new Event('change'));}""", choice)
        await page.wait_for_function("()=>!document.querySelector('.roam-model').disabled", polling=50)
        switched = await step()
        assert switched["model"] == choice
        await page.evaluate("checkTravelerShadow(liveMeadow)")
        await check_character(choice)
        assert math.dist(switched["position"],still["position"]) < .001
        assert math.dist(switched["eye"],still["eye"]) < .01
        assert switched["head"] != (await step(4))["head"]
        await page.locator(stage + " canvas").first.focus()
        await page.keyboard.down("Space")
        try:
            apex = await step(9)
            assert .89 < apex["position"][1] - switched["position"][1] < .97, (choice,apex)
            assert not apex["foot"] and not max(apex["trail"])
            await page.keyboard.down("Space")  # auto-repeat is not a second launch
            if choice=="quinn" and source=="urp":
                await page.locator("#pause").evaluate("b=>b.click()")
                frozen = await step()
                later = await step(6)
                for axis in ("eye", "direction"):
                    assert math.dist(frozen.pop(axis), later.pop(axis)) < 1e-10
                assert frozen == later
                await page.locator("#pause").evaluate("b=>b.click()")
            landing = await step(8)
            assert landing["foot"] == 1 and math.dist(landing["position"],switched["position"]) < .002
            assert (await step(16))["position"] == landing["position"]
        finally:
            await page.keyboard.up("Space")
        if choice=="yae":
            async def wardrobe():
                return await page.evaluate("""() => {
                  const joints={};
                  liveMeadow.actor.traverse(b=>{
                    if(b.isBone&&b.name.startsWith('+'))joints[b.name]=b.quaternion.toArray();
                  });
                  return joints;
                }""")
            a=await wardrobe()
            await step(9)
            b=await wardrobe()
            drift={k:max(math.dist(a[n],b[n]) for n in a if n.startswith('+'+k)) for k in ('HairB','SkirtS','SleeveB','HemF')}
            print(source,"costume drift",drift)
            assert all(math.isfinite(v) and v>1e-6 for v in drift.values())
    # The animation and the grass must react to the same input. Observe
    # world poses and the uploaded texture, not just button feedback.
    async def fire_state():
        return await page.evaluate("""() => {
          const {actor,field,scene}=liveMeadow, grid=field.scars;
          const yae=!!actor.getObjectByName('Bip001_R_Hand');
          const hand=actor.getObjectByName(yae?'Bip001_R_Hand':'hand_r');
          const sword=scene.getObjectByName('Sunshard');
          const at=name=>actor.getObjectByName(name).getWorldPosition(actor.position.clone());
          const wrist=at(hand.name), elbow=at(yae?'Bip001_R_Forearm':'lowerarm_r'),
            knuckle=at(yae?'Bip001_R_Finger2':'middle_01_r');
          const bend=knuckle.sub(wrist).angleTo(wrist.sub(elbow))*180/Math.PI;
          const support=at(yae?'Bip001_R_Foot':'foot_r');
          const pixels=grid.map.image.data;
          let cut=0, ash=0;
          if (grid.window.w) for(let i=0;i<pixels.length;i+=4) {
            if (pixels[i]>128) cut++;
            if (pixels[i+1]>128) ash++;
          }
          const volume=scene.getObjectByName('Meadow fire volume');
          const flame=scene.getObjectByName('Cloud flame');
          const local=hand.matrixWorld.clone().invert().multiply(sword.matrixWorld);
          return {cut,ash,bend,support:[support.x,support.z],lit:grid.lit.length,slices:volume.geometry.instanceCount,
            flame:flame.visible,fireTime:flame.material.uniforms.clock.value,bounce:field.uniforms.bladeLight.value.w,
            capacity:volume.geometry.getAttribute('plane').count, socket:local.toArray(),
            pelvis:actor.getObjectByName(yae?'Bip001_Pelvis':'pelvis').matrixWorld.toArray().slice(12,15),
            cheekDistance:yae ? at('Bip001_L_Finger1Nub').distanceTo(at('Bip001_Head')) : null,
            tip:actor.worldToLocal(sword.localToWorld(actor.position.clone().set(0,1.16,0))).toArray(),
            tipDrop:-sword.matrixWorld.elements[5]*1.16,
            wave:field.uniforms.cutWave.value.w,hand:hand.matrixWorld.toArray().slice(12,15),
            grip:sword.position.toArray(),arc:scene.getObjectByName('Sunshard arc').visible,
            instances:scene.getObjectByName('Meadow embers').geometry.instanceCount};
        }""")

    assert await page.locator('[data-parameter-group="wildfire"]').count() >= 8
    assert await page.locator('[data-parameter-group="harvest"]').count() >= 3
    assert await page.locator('[data-parameter-group="arc"]').count() >= 3
    # A gesture entirely above the field may play an arc but must not
    # create a cut, fire or grounded footprints below the airborne actor.
    await page.keyboard.press("Space")
    await step(4)
    await page.keyboard.press("j")
    midair = await step(6)
    sky = await fire_state()
    assert not midair["foot"] and sky["arc"] and not (sky["cut"] or sky["lit"])
    await step(20)
    rest=await fire_state()
    await page.keyboard.down("j")
    try:
        await step(6)
        impact=await fire_state()
        assert impact["cut"] and impact["arc"] and impact["lit"], impact
        assert 0 < impact["slices"] <= impact["capacity"] and impact["wave"]>0,impact
        assert rest["pelvis"][1]-impact["pelvis"][1]>.15, impact
        assert math.dist(rest["hand"],impact["hand"])>.3
        assert math.dist(impact["hand"],impact["grip"])<.14
        await step(12)
        again=await fire_state()
        assert again["arc"] and again["lit"]>impact["lit"], again
        await step(15)
        finish = await fire_state()
        assert rest["pelvis"][1] - finish["pelvis"][1] > .25, finish
        for pose in (impact, again, finish):
            assert math.dist(rest["socket"],pose["socket"]) < 5e-4, pose
            assert pose["bend"] < 45, pose
            assert math.dist(rest["support"],pose["support"]) < .025, pose
        # Freeze simulation and orbit: shared depth samples must stay put.
        assert await page.evaluate("""() => {
            const {scene,camera}=liveMeadow;
            const g=scene.getObjectByName('Meadow fire volume').geometry;
            const depths=()=>{
              const p=g.getAttribute('plane'), z=[];
              for(let i=0;i<g.instanceCount;i++) if(p.getY(i)===2)z.push(p.getX(i));
              return z;
            };
            const before=depths(), eye=camera.position.clone(), q=camera.quaternion.clone();
            camera.position.x+=1.4;
            camera.rotateY(.23);
            galleryStep(0);
            const after=depths();
            camera.position.copy(eye);
            camera.quaternion.copy(q);
            galleryStep(0);
            return before.length>0 && JSON.stringify(before)===JSON.stringify(after);
        }""")
    finally:
        await page.keyboard.up("j")
    await step(17)
    spread=await fire_state()
    assert spread["lit"]>again["lit"] and spread["ash"] and spread["instances"]<=900, spread
    if source=="urp":
        await page.locator("#pause").evaluate("b=>b.click()")
        await step()
        frozen=await fire_state()
        await page.keyboard.press("k")
        await step(4)
        assert await fire_state()==frozen
        await page.locator("#pause").evaluate("b=>b.click()")
        await step()
    print(source, "sweep, combo and spread", impact["lit"],again["lit"],spread["lit"])
    # Change the climate while walking. Holding the same JS objects proves
    # this is not a document swap, WebGL reinitialization or a respawn.
    await page.evaluate("""() => {
      window.previousMeadow={...liveMeadow,rig:liveMeadow.actor.children[0],
        canvas:liveMeadow.renderer.domElement, gl:liveMeadow.renderer.getContext(),
        atlas:liveMeadow.field.trees.getObjectByName('Distant canopy').material.uniforms.treeAtlas.value,
        geometries:liveMeadow.field.trees.children.map(o=>o.geometry), resources:performance.getEntriesByType('resource').length};
    }""")
    await page.keyboard.down("w")
    try:
        prev=await step(7)
        for i in (2,3,1,3,2,1):
            await page.locator(".field-seasons a").nth(i-1).evaluate("a=>a.click()")
            now=await step(9)
            assert now["position"][2]<prev["position"][2]-.1
            prev=now
            assert (await fire_state())["ash"]>0, "Preset switch cleared the burn scar"
            state=await page.evaluate(r"""() => {
              const a=previousMeadow,b=liveMeadow;
              return {same:a.scene===b.scene&&a.camera===b.camera&&a.field===b.field&&a.actor===b.actor&&
                  a.rig===b.actor.children[0]&&a.geometries.length>0&&a.geometries.every((g,i)=>g===b.field.trees.children[i].geometry)&&a.canvas===b.renderer.domElement&&
                  a.atlas===b.field.trees.getObjectByName('Distant canopy').material.uniforms.treeAtlas.value&&
                  a.gl===b.renderer.getContext()&&b.renderer===a.renderer,
                count:b.field.trees.count,mix:b.field.uniforms.seasonMix.value,
                loads:performance.getEntriesByType('resource').slice(a.resources).map(r=>r.name).filter(n=>/\.(glb|fbx|png|exr|hdr)(\?|$)/i.test(n))};
            }""")
            assert state["same"] and not state["loads"],state
            assert state["count"]==(320 if i==3 else 200) and abs(state["mix"]-(1 if i==2 else 0))<.001,state
    finally:
        await page.keyboard.up("w")
    await step(10)
    if source=="urp":
        await page.evaluate("""() => {
          const wind=document.querySelector('#control-strength');
          wind.value='.25';wind.dispatchEvent(new Event('input',{bubbles:true}));
          const input=document.querySelector('#control-sunWarmth');
          input.value='-.75';input.dispatchEvent(new Event('input',{bubbles:true}));
          document.querySelector('.field-seasons button:last-child').click();
          document.querySelector('.field-seasons a').click();
        }""")
        await step(10)
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_function("()=>{galleryStep(0);return window.readWalk&&document.documentElement.dataset.previewReady==='true'}",polling=60)
        await page.locator(".field-seasons button").first.evaluate("b=>b.click()")
        await step(10)
        assert await page.locator('#control-sunWarmth').input_value()=='-0.75'
        assert await page.evaluate("()=>liveMeadow.field.uniforms.strength.value") == .25
        assert await page.evaluate("()=>liveMeadow.field.uniforms.sunWarmth.value") == -.75
    if source == "urp":
        await page.locator("#pause").evaluate("b => b.click()")
        frozen = await step()
        assert frozen == await drive("s"), "Paused input changed the pose or scene"
        await page.locator("#pause").evaluate("b => b.click()")
        await step()
        await page.locator("#reset").evaluate("b => b.click()")
        reset = await step()
        clean=await fire_state()
        assert not (clean["lit"] or clean["ash"] or clean["cut"]),clean
        assert reset["position"] == start["position"]
        assert math.dist(reset["eye"], start["eye"]) < .001
        await page.locator(".preview-panel-toggle").evaluate("b => b.click()")
        await step(5)
        slider = page.locator("#control-strength")
        await slider.focus()
        assert await slider.evaluate("e => document.activeElement === e")
        assert (await drive("a"))["position"] == reset["position"], "Control focus leaked to movement"
        await page.keyboard.press("Space")
        assert (await step(9))["position"] == reset["position"], "Slider focus leaked to jump"
        await page.locator(".preview-panel-toggle").evaluate("b => b.click()")
        await step(5)

    # Same clock, same camera: removing the actor must change actual pixels.
    before = await CAPTURE["frame"](page, None, stage, False)
    await page.locator(".roam-toggle").evaluate("b => b.click()")
    after = await CAPTURE["frame"](page, None, stage, False)
    delta = sum(ImageStat.Stat(ImageChops.difference(before, after)).mean) / 3
    assert delta > .25, delta
    hidden = await step()
    assert not hidden["visible"] and not hidden["foot"]
    await check_character("quinn")
    assert (await drive("a"))["position"] == hidden["position"]
    await page.locator(".roam-toggle").evaluate("b => b.click()")
    assert (await step())["visible"]
    # Free hover never steers. The acquiring click must not begin an attack.
    rect = await page.locator(stage + " canvas").first.bounding_box()
    x, y = rect["x"] + .48 * rect["width"], rect["y"] + .43 * rect["height"]
    await step(12)
    await page.mouse.move(x, y)
    origin = await step()
    grid = await fire_state()
    await page.mouse.move(x - 75, y - 12, steps=4)
    assert math.dist((await step())["direction"],origin["direction"]) < .002
    assert await page.evaluate("([x,y])=>document.elementFromPoint(x,y)===liveMeadow.renderer.domElement", [x,y])
    await page.mouse.click(x, y)
    await wait_lock(True)
    assert math.dist((await step(6))["direction"],origin["direction"]) < .002
    assert not (await fire_state())["arc"]
    await locked_move(page, x + 76, y - 20, 76, -20)
    orbit = await step()
    mouse_delta = math.dist(orbit["direction"],origin["direction"])
    assert mouse_delta > .15 and orbit["position"] == origin["position"]
    assert not (await fire_state())["arc"] and (await fire_state())["cut"] == grid["cut"]
    await locked_button(page, True)
    try:
        await locked_move(page, x + 95, y, 19, 20, steps=5)
        await step(6)
        assert (await fire_state())["arc"]
        await step(12)
        assert (await fire_state())["arc"], "Holding left did not continue the combo"
    finally:
        await locked_button(page, False)
    end=await step(19)
    assert not (await fire_state())["arc"]
    assert math.dist(orbit["direction"],end["direction"])>.05
    assert orbit["position"] == end["position"]
    await page.keyboard.press("Escape")
    await wait_lock(False)
    await page.mouse.move(x, y)
    assert math.dist((await step())["direction"],end["direction"]) < .002
    if source=="urp":
        await page.locator("#reset").evaluate("b=>b.click()")
        await step(2)
        await page.locator("#pause").evaluate("b=>b.click()")
        await step()
        burning=await fire_state()
        assert burning["flame"] and burning["bounce"]>0
        await page.locator("#control-swordFlame").evaluate("""e=>{
            e.value=0;e.dispatchEvent(new Event('input',{bubbles:true}));
        }""")
        await step()
        cold=await fire_state()
        assert not cold["flame"] and not cold["bounce"]
        assert cold["fireTime"]==burning["fireTime"]
        await page.locator("#pause").evaluate("b=>b.click()")
        await step()
        await page.keyboard.press("j")
        await step(9)
        cut=await fire_state()
        assert cut["cut"]>20 and not cut["lit"] and not cut["ash"],cut
    await page.locator(".roam-kindle").evaluate("b=>b.click()")
    await step(5)
    assert (await fire_state())["lit"]>0
    # Fast-forward only the world grid: verify it extinguishes, regrows
    # and follows either wind direction rather than a hardcoded offset.
    drift=await page.evaluate("""() => {
      const {field,actor}=liveMeadow, grid=field.scars;
      const v={...field.values,fireSpread:1,fireWind:1,fireDuration:3,cutRegrow:12};
      const measure = sign=>{
        grid.reset();
        grid.stamp(0,0,.34,true,false);
        const origin=actor.position.clone().set(0,0,0);
        const wind=field.uniforms.flow.value.clone().set(sign,0);
        for(let i=0;i<30;i++)grid.update(1/15,origin,v,wind,1);
        const mean=grid.lit.reduce((s,c)=>s+c.x,0)/grid.lit.length;
        for(let i=0;i<330;i++)grid.update(1/15,origin,v,wind,1);
        if(grid.lit.length || grid.window.w)throw Error('Grass failed to recover');
        return mean;
      };
      return [measure(1),measure(-1)];
    }""")
    assert drift[0]>1 and drift[1]<-1,drift
    # A lone tree must reseed the field after the original grass has cooled.
    # Use a narrow field pulse, then enable the overlapping crown separately.
    await page.evaluate("""() => {
      const {field,actor}=liveMeadow, {scars:grid,trees}=field;
      const {x,z}=trees.stems[0].base;
      const flow=field.uniforms.flow.value.clone().set(1,0);
      const v={...field.values, fireDuration:1,fireSpread:1,fireTreeTime:9,cutRegrow:12};
      const tick=(n)=>{for(let j=0;j<n;j++)grid.update(1/15,actor.position,v,flow,.55)};
      const start=()=>{grid.reset();grid.stamp(x,z,.31,true,false)};
      const count=trees.count;
      trees.count=1;
      start(); v.fireSpread=0; tick(20);
      if(trees.stems[0].phase!==0)throw Error("Spread off must isolate trees");
      start(); v.fireSpread=1; tick(4);
      v.fireSpread=0; tick(24); v.fireSpread=1;
      if(!(trees.stems[0].phase>0 && trees.stems[0].phase<.3))throw Error("Missing stem ignition");
      const resume=grid.snapshot(), frozen=trees.stems[0].phase;
      grid.update(0,actor.position,v,flow,.55);
      if(frozen!==trees.stems[0].phase)throw Error("Tree advanced while paused");
      tick(130);
      if(trees.stems[0].phase!==1)throw Error("Tree never charred");
      resume();
      if(frozen!==trees.stems[0].phase)throw Error("Replay lost burn phase");
      tick(35);
      if(grid.lit.length)throw Error("Primary grass not cool yet");
      tick(16);
      if(!grid.lit.length)throw Error("No new grass from canopy");
      trees.count=count;
      start(); tick(86);
      if(!trees.stems.slice(1,count).some(t=>t.phase>0))throw Error("No crown transfer");
      grid.reset();
      if(trees.stems.some(t=>t.phase!==0))throw Error("Reset left charred trees");
    }""")
    # Change only projected size, not distance. The same stem must cross
    # the overlap band, hand fire to geometry and stay bare until reset.
    await page.evaluate("""() => {
      const {field:m, camera:c, renderer:r, scene:s}=liveMeadow;
      const tree=m.trees.stems[0], card=m.trees.getObjectByName("Distant canopy");
      const old=c.clone(), count=m.values.treeCount, clock=m.snapshot();
      const {x,y,z}=tree.base;
      const inspect=(zoom)=>{
        c.zoom=zoom; c.updateProjectionMatrix(); m.update(3); r.render(s,c);
        return [card.count,m.trees.children.some(o=>o!==card && o.visible && o.count>0)];
      };
      try {
        m.values.treeCount=1;
        c.position.set(x,y+3,z+40); c.lookAt(x,y+2.7,z);
        if(!inspect(.4)[0] || inspect(4)[0])throw Error("Zoom does not select canopy LOD");
        let mixed=false;
        for(let j=5;j<=38;j++){
          const [far,mesh]=inspect(j*.1);
          if(!far&&!mesh)throw Error("Tree vanished in transition");
          if(far&&mesh){mixed=true;break;}
        }
        if(!mixed)throw Error("Tree LOD has no transition band");
        for(const phase of [.32,1]) {
          tree.phase=phase;
          const [far,mesh]=inspect(.4);
          if(far||!mesh)throw Error("Burning or charred stem replaced by green impostor");
        }
        m.scars.reset();
        if(!inspect(.4)[0])throw Error("Recovery did not restore canopy");
      } finally {
        m.values.treeCount=count;c.copy(old);m.scars.reset();clock();
      }
    }""")
    await step()
    # Right drag orbits the player, even while holding Shift, and must
    # not hijack WASD for editor flight or stamp a second cut.
    assert await page.evaluate("([x,y])=>document.elementFromPoint(x,y)===liveMeadow.renderer.domElement", [x,y])
    await page.mouse.click(x, y)
    await wait_lock(True)
    await page.keyboard.down("Shift")
    await locked_button(page, True, "right")
    try:
        origin = await step()
        await locked_move(page, x + 60, y - 40, 60, -40)
        turned = await step()
        assert math.dist(origin["eye"], turned["eye"]) > .1
        assert math.dist(origin["direction"], turned["direction"]) > .1
        assert turned["position"]==origin["position"]
        assert abs(math.dist(origin["eye"],origin["position"])-math.dist(
            turned["eye"],turned["position"]))<.6
        moved = await drive("w")
        travel = [b-a for a,b in zip(turned["position"], moved["position"])]
        assert sum(a*b for a,b in zip(travel, turned["direction"])) > .1
        assert not (await fire_state())["arc"]
    finally:
        await locked_button(page, False, "right")
        await page.keyboard.up("Shift")
    await page.evaluate("window.dispatchEvent(new Event('blur'))")
    await wait_lock(False)
    # Capture mode places the canvas at (0,0). Move beyond its right edge.
    await page.mouse.move(rect["x"] + rect["width"] + 20, y)
    stopped = await step(5)
    assert math.dist(stopped["direction"], turned["direction"]) < .002
    if "yae" in choices:
        # Start a fresh chain on the local FBX after switching back from Quinn.
        await picker.select_option("yae")
        await page.wait_for_function("()=>!document.querySelector('.roam-model').disabled", polling=50)
        if source=="urp":
            # The cold-blade test disabled flames. Switching should preserve it.
            await page.locator(stage + " canvas").first.focus()
            await page.keyboard.press("j")
            await step(6)
            cold = await fire_state()
            assert cold["cut"] and cold["arc"] and not (cold["flame"] or cold["lit"]), cold
            await page.locator("#reset").evaluate("b=>b.click()")
        await page.locator(stage + " canvas").first.focus()
        assert (await step(22))["model"] == "yae"
        await check_character("yae")
        idle = await fire_state()
        assert not (idle["arc"] or idle["cut"] or idle["lit"])
        assert idle["cheekDistance"] < .21 and idle["tipDrop"] > .2, idle
        await page.keyboard.down("j")
        try:
            # Sample the point in character space, independent of camera yaw.
            # Check the rising arc, low reversal and high-to-low finish.
            async def contact(frames):
                await step(frames)
                swing = await fire_state()
                assert swing["arc"] and swing["cut"] and swing["lit"], swing
                assert math.dist(idle["hand"], swing["hand"]) > .25, swing
                assert math.dist(idle["socket"], swing["socket"]) < 5e-4, swing
                assert swing["cheekDistance"] > .3, swing
                assert math.dist(idle["support"], swing["support"]) < .025, swing
                assert swing["bend"] < 45, swing
                return swing["tip"]

            await contact(6)
            await step(3)
            rise = (await fire_state())["tip"]
            await contact(9)
            await step(3)
            reverse = (await fire_state())["tip"]
            await step(7)
            apex = (await fire_state())["tip"]
            finish = await contact(5)
            assert rise[0] > .6 and reverse[0] < -.6, (rise, reverse)
            assert rise[1] > reverse[1] + .4, (rise, reverse)
            assert apex[1] > 1.9 and finish[1] < .8, (apex, finish)
        finally:
            await page.keyboard.up("j")
        await step(22)
        recovered = await fire_state()
        assert not recovered["arc"] and recovered["cheekDistance"] < .21, recovered
        print(source, "Yae three-hit chain, grip, cuts, fire and recovery OK")
    print(source,"recovered; mean displacement in grid cells",drift)
    print(source, choices, "walk/run, camera, trail, toggle, orbit OK; avatar MAE",
          round(delta, 3), "orbit delta", mouse_delta)


async def check_grove(page):
    await CAPTURE["open_preview"](page, BASE, "urp", "f6814e41738e8324fa69d4d07f79df95")
    await page.evaluate("checkTravelerShadow(liveMeadow)")
    await page.evaluate("""() => {
        liveMeadow.renderer.domElement.requestPointerLock = async () => {
            throw new DOMException("Embedded preview", "WrongDocumentError");
        };
    }""")
    await page.mouse.click(320, 200)
    origin = await page.evaluate("readWalk().direction")
    await page.mouse.move(404, 226, steps=4)
    turned = await page.evaluate("() => { galleryStep(.05); return readWalk().direction; }")
    assert math.dist(origin, turned) > .1
    assert await page.evaluate("getComputedStyle(liveMeadow.renderer.domElement).cursor === 'none'")
    await page.keyboard.press("Escape")
    await page.mouse.move(465, 216)
    stopped = await page.evaluate("() => { galleryStep(.05); return readWalk().direction; }")
    assert math.dist(turned, stopped) < .002
    assert await page.evaluate("getComputedStyle(liveMeadow.renderer.domElement).cursor !== 'none'")
    print("Grove shadow, bounded mouse look and release OK")


async def check_gallery_lock(browser):
    # Use the real dialog and normal browser clock: the first Esc belongs
    # to the scene. Only a subsequent Esc should leave the gallery preview.
    page = await browser.new_page(viewport={"width": 1440, "height": 900})
    try:
        await page.goto(BASE + "?lang=zh")
        await page.locator("#search").fill("动态交互草海")
        await page.locator(f'#results .effect-open[href*="{CASES["urp"]}"]').first.click()
        dialog = page.locator(".gallery-preview-dialog[open]")
        frame = dialog.locator('.gallery-preview-frame[data-preview-ready="true"]:not([hidden])')
        child = await (await frame.element_handle()).content_frame()
        canvas = child.locator("canvas").first
        # SwiftShader can keep the next animation frame busy past the lock
        # deadline. Observe native transitions, including ones during click().
        transitions = asyncio.Queue()
        await page.expose_function("reportGalleryEvent", transitions.put_nowait)
        await dialog.evaluate("""dialog => {
            dialog.addEventListener("close", () => window.reportGalleryEvent("closed"));
        }""")
        await canvas.evaluate("""canvas => {
            document.addEventListener("pointerlockchange", () => {
                const target = document.pointerLockElement;
                window.reportGalleryEvent(!target ? "released" : target === canvas ? "locked" : "wrong element");
            });
            document.addEventListener("pointerlockerror", () => window.reportGalleryEvent("denied"));
        }""")

        async def expect_event(expected):
            try:
                actual = await asyncio.wait_for(transitions.get(), timeout=10)
            except asyncio.TimeoutError as error:
                raise AssertionError(f"Gallery preview: no {expected} event") from error
            assert actual == expected, (expected, actual)

        # Both targets are in the ready iframe. Use their actual screen
        # positions without waiting for extra frames to sample layout stability.
        async def click_preview(target):
            box = await target.bounding_box()
            assert box and box["width"] and box["height"], box
            await page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)

        for index in (1, 0):
            await click_preview(canvas)
            await expect_event("locked")
            await page.keyboard.press("Escape")
            await expect_event("released")
            assert await dialog.is_visible()
            preset = child.locator(".field-seasons a").nth(index)
            await click_preview(preset)
            assert await preset.get_attribute("aria-current") == "true"
            assert not await child.evaluate("!!document.pointerLockElement")
        await page.keyboard.press("Escape")
        await expect_event("closed")
        assert not await dialog.is_visible()
        print("Gallery lock, Esc, presets and re-entry OK")
    finally:
        await page.close()


async def main():
    async with async_playwright() as driver:
        browser = await launch_roam_browser(driver)
        try:
            context = await browser.new_context(viewport={"width": 1152, "height": 760})
            await context.add_init_script(CAPTURE["INIT"])
            await context.add_init_script(PROBE)
            await context.add_init_script(SHADOW_PROBE)
            page = await context.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            for source, key in CASES.items():
                await exercise(page, source, key)
                assert not errors, errors
            await check_grove(page)
            assert not errors, errors
            await context.close()
            await check_gallery_lock(browser)
        finally:
            await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
