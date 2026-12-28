"""Browser regression for semantic model defaults and local surface imports."""
import argparse, asyncio, json, struct
from pathlib import Path
from io import BytesIO
from PIL import Image, ImageChops, ImageStat
from playwright.async_api import async_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
OBJ=b"o preview\nv -3 0 -1\nv 3 0 -1\nv 0 4 -1\nv 0 0 2\nvt 0 0\nvt 1 0\nvt .5 1\nvt .5 .5\nf 1/1 3/3 2/2\nf 1/1 2/2 4/4\nf 1/1 4/4 3/3\nf 2/2 3/3 4/4\n"
BIN=struct.pack("<12f12H", -3,0,-1,3,0,-1,0,4,-1,0,0,2, 0,2,1,0,1,3,0,3,2,1,2,3)
def gltf(uri=True):
    data={"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0]}],"nodes":[{"mesh":0}],
          "meshes":[{"primitives":[{"attributes":{"POSITION":0},"indices":1}]}],
          "buffers":[{"byteLength":len(BIN),**({"uri":"mesh.bin"} if uri else {})}],
          "bufferViews":[{"buffer":0,"byteOffset":0,"byteLength":48,"target":34962},{"buffer":0,"byteOffset":48,"byteLength":24,"target":34963}],
          "accessors":[{"bufferView":0,"componentType":5126,"count":4,"type":"VEC3","min":[-3,0,-1],"max":[3,4,2]},
                       {"bufferView":1,"componentType":5123,"count":12,"type":"SCALAR"}]}
    return data
def glb():
    j=json.dumps(gltf(False)).encode()
    j+=b" "*((-len(j))%4)
    return struct.pack("<III",0x46546c67,2,12+8+len(j)+8+len(BIN))+struct.pack("<II",len(j),0x4e4f534a)+j+struct.pack("<II",len(BIN),0x004e4942)+BIN
def fixture(name, data):
    return {"name":name,"mimeType":"application/octet-stream","buffer":data}
async def opening(page, base, collection, key, query=""):
    await page.goto(f"{base}effects/?collection={collection}&case={key}&lang=zh{query}", wait_until="domcontentloaded")
    await page.locator(".preview-model-tools").first.wait_for(state="visible",timeout=60000)
    await page.locator(".preview-model-tools[data-preview-model]").first.wait_for(state="attached",timeout=60000)
    await page.locator("#stage[data-ready=true],#preview-stage[data-ready=true]").first.wait_for(state="attached",timeout=60000)
    await page.wait_for_timeout(300)
    return page.locator(".preview-model-tools").first
async def verify(base, fbx=None):
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(args=["--enable-webgl","--enable-unsafe-swiftshader"])
        ctx=await browser.new_context(viewport={"width":1280,"height":860},permissions=["clipboard-read","clipboard-write"])
        await ctx.add_init_script("Object.defineProperty(navigator,'clipboard',{value:{writeText:async v=>window.lastCopy=v}})")
        page=await ctx.new_page()
        errors=[]
        page.on("pageerror",lambda error:errors.append(str(error)))
        cases=[("unity","6efaf2cbb0ed4a048a3c33f78382a88b","sphere"),
               ("urp","66a0f46dfbd4b07409bf876ee07f08f4","cylinder"),
               ("unity","0b66426601daf0a4183164fc98676b8e","knot"),
               ("unity","eb3593dfc0c76bd41ae604dcb2a937e2","knot"),
               ("unity","79d5895c217959d43afbd2f5731fa137","cloth"),
               ("urp","243352737fc02c54490ecc4d62d13e88","cloth"),
               ("urp","be6e1db7f55e03c49970d1fff643f9c1","gem"),
               ("unity","287ab6c93209500428ae55d7bd2a4152","quinn"),
               ("unity","ab82e2835bc186f479da67793983cc03","quinn"),
               ("unity","ae80de4534d85794f9709e5bdc1d4245","vessel"),
               ("unity","0c82f576186221a43982ab2087a75826","plane"),
               ("urp","665b84ea3fd46bd4caae9d4f3b7e3024","cube"),
               ("urp","5efc93e513d51664e8b19bba0e50b1b4","capsule")]
        for coll,key,expected in cases:
            toolbar=await opening(page,base,coll,key)
            await expect(toolbar).to_have_attribute("data-preview-model",expected)
            print("default",coll,key,expected,flush=True)
        # A non-character default must preserve an explicit Quinn link.
        toolbar=await opening(page,base,"unity",cases[0][1],"&studio.model=quinn")
        await expect(toolbar).to_have_attribute("data-preview-model","quinn")
        await toolbar.locator('[data-preview-model-id="cloth"]').click()
        await expect(toolbar).to_have_attribute("data-preview-model","cloth")
        await toolbar.locator('[data-preview-model-id="sphere"]').click()
        await expect(toolbar).to_have_attribute("data-preview-model","sphere")
        assert "studio.model=" not in page.url
        # Keep real parameter values and render the imported geometry.
        for coll,key in [("unity",cases[0][1]),("urp","665b84ea3fd46bd4caae9d4f3b7e3024")]:
            toolbar=await opening(page,base,coll,key)
            source=await toolbar.get_attribute("data-preview-model")
            field=toolbar.locator('input[type=file]')
            imports=[("OBJ",[fixture("shape.obj",OBJ)]),("GLB",[fixture("shape.glb",glb())]),
                     ("GLTF + BIN",[fixture("shape.gltf",json.dumps(gltf()).encode()),fixture("mesh.bin",BIN)])]
            if fbx: imports.append(("FBX",[str(fbx)]))
            for label,files in imports:
                # Every input is driven through the real UI, no controller injection.
                await field.set_input_files(files)
                await expect(toolbar.locator(".preview-model-import")).to_be_enabled(timeout=30000)
                await expect(toolbar).to_have_attribute("data-preview-model","custom",timeout=30000)
                await expect(toolbar.locator(".preview-model-status")).to_contain_text("已导入")
                await expect(page.locator(".replay-quick").first).to_have_js_property("hidden",False)
                print("import",coll,label,"ok",flush=True)
                await toolbar.locator(f'[data-preview-model-id="{source}"]').click()
                await expect(toolbar).to_have_attribute("data-preview-model",source)
                await expect(page.locator(".replay-quick").first).to_have_js_property("hidden",True)
            await toolbar.locator('[data-preview-model-id="custom"]').click()
            await expect(toolbar).to_have_attribute("data-preview-model","custom")
            await field.set_input_files([fixture("broken.obj",b"bad")])
            await expect(toolbar.locator(".preview-model-import")).to_be_enabled(timeout=30000)
            await expect(toolbar.locator(".preview-model-status")).to_contain_text("导入失败")
            await expect(toolbar).to_have_attribute("data-preview-model","custom")
            copy=page.locator("#copy" if coll=="unity" else "#copy-prompt")
            stage=page.locator("#stage[data-ready=true],#preview-stage[data-ready=true]").first
            box=await stage.bounding_box()
            await page.mouse.move(box["x"]+box["width"]*.4,box["y"]+box["height"]*.3)
            await page.evaluate("window.lastCopy=null")
            await copy.click()
            await page.wait_for_function("!!window.lastCopy")
            text=await page.evaluate("window.lastCopy")
            recipe=json.loads(text.split("\x60\x60\x60json\n")[-1].split("\x60\x60\x60")[0])
            assert recipe["model"] == "custom" and "studio.model=custom" in recipe["route"]
            assert "shape.obj" not in text and "replacements/" not in text and "gd-mesh-v1" not in text
            print("recipe",coll,recipe["model"],flush=True)
        await ctx.close()
        mobile=await browser.new_context(viewport={"width":360,"height":720},is_mobile=True,has_touch=True)
        p=await mobile.new_page()
        toolbar=await opening(p,base,"unity",cases[0][1])
        box=await toolbar.bounding_box()
        assert box and box["x"]>=0 and box["x"]+box["width"]<=361,box
        print("mobile toolbar",box,flush=True)
        await mobile.close()
        await browser.close()
        assert not errors,errors
if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("site");parser.add_argument("--fbx",type=Path)
    args=parser.parse_args();asyncio.run(verify(args.site.rstrip("/")+"/",args.fbx))
