"""Real frame counters and diagnostic views shared by the three preview paths."""
import asyncio, os, runpy, re
from pathlib import Path
from PIL import Image, ImageChops
import io
from playwright.async_api import async_playwright, expect
BASE=os.environ["PROPERTY_BASE_URL"].rstrip("/")+"/"
CAPTURE=runpy.run_path(str(Path(__file__).resolve().parents[2]/"tools/capture-effect-covers.py"))
POINT_DISSOLVE="ab82e2835bc186f479da67793983cc03"
CASES=[("skills","fresnel-rim"),("urp","18868216aa4d9524784df7ef8823a887"),("unity","78a6f75efd6ad1946875c0a0e01c5de8"),("skills","ink-slash"),("unity",POINT_DISSOLVE)]
async def main():
 async with async_playwright() as p:
  async with await p.chromium.launch(args=["--enable-unsafe-swiftshader"]) as b:
   ctx=await b.new_context(viewport={"width":1200,"height":800})
   page=await ctx.new_page()
   errors=[]
   page.on("pageerror",lambda e:errors.append(str(e)))
   # Deterministic coverage verification is available against the Vite dev
   # server (its original ES modules can be imported by this fixture).
   await page.goto(CAPTURE["default_url"](BASE,"skills","fresnel-rim"),wait_until="domcontentloaded")
   await page.wait_for_function("document.documentElement.dataset.previewReady==='true'",timeout=60000)
   colors=await page.evaluate(r"""async()=>{const href=performance.getEntriesByType('resource').map(x=>x.name).find(n=>/\/three\.js\?v=/.test(n));if(!href)return null;const T=await import(href),{createPreviewDiagnostics}=await import(new URL('../ui/preview-diagnostics.ts',location.href).href);const renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});renderer.setSize(64,64,false);const scene=new T.Scene(),camera=new T.PerspectiveCamera(45,1,.1,100);camera.position.z=3;camera.lookAt(0,0,0);const g=new T.PlaneGeometry(2,2),m=new T.MeshBasicMaterial({color:0xffffff}),d=createPreviewDiagnostics(renderer,scene,camera),gl=renderer.getContext();const out={};let count=0;try{for(const n of [0,1,2,4,8,12,16,24]){while(count<n){const mesh=new T.Mesh(g,m);mesh.position.z=count*.001;scene.add(mesh);count++}d.draw('overdraw');const pixel=new Uint8Array(4);gl.readPixels(32,32,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);out[n]=[...pixel]}scene.clear();const instances=new T.InstancedMesh(g,m,4);for(let i=0;i<4;i++)instances.setMatrixAt(i,new T.Matrix4().makeTranslation(0,0,i*.001));scene.add(instances);d.draw('overdraw');const pixel=new Uint8Array(4);gl.readPixels(32,32,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);out.instanced=[...pixel];instances.dispose();
    scene.clear();
    const points=new T.BufferGeometry().setFromPoints([new T.Vector3()]);
    const shader=new T.ShaderMaterial(), fixed=new T.PointsMaterial({size:3,sizeAttenuation:false});
    const point=new T.Points(points,shader);
    scene.add(point);
    function footprint(mode){
      d.draw(mode);
      const pixels=new Uint8Array(64*64*4);
      gl.readPixels(0,0,64,64,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      let covered=0;
      for(let i=2;i<pixels.length;i+=4)if(pixels[i]>100)covered++;
      return covered;
    }
    try {
      out.marker=footprint('wireframe');
      out.coverage=footprint('overdraw');
      out.pointDepth=footprint('depth');
      const direction=new T.Float32BufferAttribute([0,0,1],3);
      points.setAttribute('normal',direction);
      out.pointNormal=footprint('normals');
      points.deleteAttribute('normal');
      points.setAttribute('atlasFace',direction);
      out.emissionNormal=footprint('normals');
      point.material=fixed;
      out.fixed=footprint('wireframe');
      fixed.size=5;
      out.resized=footprint('wireframe');
      fixed.sizeAttenuation=true;
      out.attenuated=footprint('wireframe');
    } finally {points.dispose();shader.dispose();fixed.dispose()}
    scene.clear();
    const line=new T.LineSegments(g,m);
    scene.add(line);
    out.lineNormal=footprint('normals');
    scene.clear();
    const flat=g.clone();
    flat.deleteAttribute('normal');
    scene.add(new T.Mesh(flat,m));
    const focused=createPreviewDiagnostics(renderer,scene,camera,new T.Vector3());
    try {
      out.faceNormal=footprint('normals');
      focused.draw('depth');
      gl.readPixels(32,32,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      out.focusDepth=pixel[0];
      out.gl=gl.getError();
    } finally {focused.dispose();flat.dispose()}
    return out}finally{d.dispose();g.dispose();m.dispose();renderer.dispose();renderer.forceContextLoss()}}""")
   if colors is not None:
    expected={"0":[9,13,19],"1":[19,61,179],"2":[15,184,235],"4":[26,212,94],"8":[255,204,31],"12":[255,33,15],"16":[255,255,255],"24":[255,255,255],"instanced":[26,212,94]}
    for key,rgb in expected.items():
     assert all(abs(a-b)<=3 for a,b in zip(colors[key][:3],rgb)),(key,colors[key],rgb)
    print("Exact additive coverage, 16+ saturation and instance coverage passed",flush=True)
    assert colors["marker"]==colors["coverage"]==1,colors
    assert colors["pointNormal"]==colors["emissionNormal"]==colors["pointDepth"]==1,colors
    assert colors["lineNormal"]>20 and colors["faceNormal"]>1000,colors
    assert 125<=colors["focusDepth"]<=135 and colors["gl"]==0,colors
    assert (colors["fixed"],colors["resized"])==(9,25),colors
    assert colors["attenuated"]>colors["resized"],colors
   for source,key in CASES:
    # A cursor left on the previous toolbar opens the next page's hover
    # menu before we can observe its initial (closed) state.
    await page.mouse.move(2,2)
    url=CAPTURE["default_url"](BASE,source,key)
    await page.goto(url,wait_until="domcontentloaded")
    await page.wait_for_function("document.documentElement.dataset.previewReady==='true'",timeout=60000)
    toggle=page.locator(".preview-performance-toggle")
    panel=page.locator("#preview-performance")
    canvas=page.locator('canvas[data-preview-runtime=studio]')
    debug_toggle=page.locator(".preview-debug-toggle")
    menu=page.locator("#preview-debug-menu")
    legend=page.locator(".preview-debug-legend")
    await expect(toggle).to_have_count(1)
    await expect(debug_toggle).to_have_count(1)
    await expect(panel).to_be_hidden()
    await expect(menu).to_be_hidden()
    await debug_toggle.click()
    await expect(menu).to_be_visible()
    await expect(menu.locator('[data-mode=normal]')).to_have_attribute("aria-pressed","true")
    async def choose(mode):
     if not await menu.is_visible(): await debug_toggle.click()
     await menu.locator(f'[data-mode={mode}]').click()
     await expect(menu).to_be_hidden()
     await expect(canvas).to_have_attribute("data-debug-view",mode)
     await expect(debug_toggle).to_have_attribute("data-active",str(mode!="normal").lower())
    # Render the diagnostic even before enabling performance sampling.
    if source=="urp":
     assert await menu.locator('[data-mode=overdraw]').is_disabled()
     await expect(menu.locator('[data-mode=scene-color]')).to_be_enabled()
     first_mode="scene-color"
    else:
     first_mode="overdraw"
    await debug_toggle.click()
    before=Image.open(io.BytesIO(await canvas.screenshot())).convert("RGB")
    await choose(first_mode)
    await expect(panel).to_be_hidden()
    await expect(canvas).to_have_attribute("data-diagnostic-resolution",re.compile(r"^(source|[0-9]+x[0-9]+)$"),timeout=12000)
    if first_mode=="overdraw": await expect(legend).to_be_visible()
    after=Image.open(io.BytesIO(await canvas.screenshot())).convert("RGB")
    assert ImageChops.difference(before,after).getbbox()
    await toggle.click()
    await expect(panel).to_be_visible()
    await expect(panel).to_have_attribute("data-draw-calls",re.compile(r"^[1-9][0-9]*$"),timeout=12000)
    assert int(await panel.get_attribute("data-triangles"))>0
    assert "×" in await panel.locator('[data-metric=resolution]').inner_text()
    assert await panel.locator('[data-metric=cpu]').inner_text()!="—"
    assert await panel.locator("select,.perf-explanation,.perf-legend").count()==0
    await expect(canvas).to_have_attribute("data-debug-view",first_mode)
    print(source,key,"independent diagnostic and frame counters passed",flush=True)
    heading=panel.locator(".perf-heading")
    inside="e=>{const r=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect();return r.left>=p.left-1&&r.right<=p.right+1&&r.top>=p.top-1&&r.bottom<=p.bottom+1}"
    async def contained():
     assert await panel.evaluate(inside)
    if key=="fresnel-rim":
     start=await panel.bounding_box()
     header=await heading.bounding_box()
     await page.mouse.move(header["x"]+50,header["y"]+10)
     await page.mouse.down()
     await page.mouse.move(header["x"]+180,header["y"]+100,steps=3)
     await page.mouse.up()
     moved=await panel.bounding_box()
     assert moved["x"]>start["x"]+50 and moved["y"]>start["y"]+20,(start,moved)
     await contained()
     # Drag beyond the viewport: the whole panel remains inside the workspace.
     header=await heading.bounding_box()
     await page.mouse.move(header["x"]+50,header["y"]+10)
     await page.mouse.down()
     await page.mouse.move(1198,798,steps=3)
     await page.mouse.up()
     await contained()
     stored=await page.evaluate("JSON.parse(localStorage.getItem('gamedev.preview.performance-position.v1'))")
     assert 0<=stored["x"]<=1 and 0<=stored["y"]<=1,stored
     persisted=await panel.bounding_box()
     await panel.locator(".perf-close").click()
     await expect(panel).to_be_hidden()
     await expect(canvas).to_have_attribute("data-debug-view",first_mode)
     await toggle.click()
     reopened=await panel.bounding_box()
     assert abs(reopened["x"]-persisted["x"])<2 and abs(reopened["y"]-persisted["y"])<2
     await page.set_viewport_size({"width":375,"height":780})
     # ResizeObserver repositions the panel after layout, independently of the viewport event.
     await page.wait_for_function(inside,arg=await panel.element_handle())
     assert await toggle.evaluate("e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth}")
     assert await debug_toggle.evaluate("e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth}")
     await contained()
     await page.set_viewport_size({"width":1200,"height":800})
     await page.wait_for_function("""([panel,stored])=>{
       const r=panel.getBoundingClientRect();
       return Math.abs(r.x-stored.x)<3 && Math.abs(r.y-stored.y)<3;
     }""",arg=[await panel.element_handle(),persisted])
     await contained()
     await page.reload(wait_until="domcontentloaded")
     await page.wait_for_function("document.documentElement.dataset.previewReady==='true'",timeout=60000)
     await toggle.click()
     await contained()
     assert await page.evaluate("JSON.parse(localStorage.getItem('gamedev.preview.performance-position.v1'))")==stored
     reloaded=await panel.bounding_box()
     assert abs(reloaded["x"]-persisted["x"])<3 and abs(reloaded["y"]-persisted["y"])<3,(reloaded,persisted)
     print("Drag, containment, narrow viewport and position persistence passed",flush=True)
     await choose(first_mode)
     # Diagnostics and performance now share the same popup slot. Opening
     # diagnostics must close the panel without losing the selected view.
     await expect(panel).to_be_hidden()
     await toggle.click()
     await expect(panel).to_be_visible()
     await expect(canvas).to_have_attribute("data-debug-view",first_mode)
    await panel.locator(".perf-close").click()
    await expect(panel).to_be_hidden()
    await expect(canvas).to_have_attribute("data-debug-view",first_mode)
    await expect(canvas).to_have_attribute("data-diagnostic-resolution",re.compile(r"^(source|[0-9]+x[0-9]+)$"))
    if source=="urp":
     assert await canvas.get_attribute("data-diagnostic-resolution")=="source"
    else:
     for mode in ["overdraw","wireframe","normals","depth"]:
      await debug_toggle.click()
      if await menu.locator(f'[data-mode={mode}]').is_disabled():
       await debug_toggle.click()
       continue
      await choose(mode)
      await expect(canvas).to_have_attribute("data-diagnostic-resolution",re.compile(r"^(source|[0-9]+x[0-9]+)$"),timeout=12000)
      if key==POINT_DISSOLVE and mode=="wireframe":
       # A solid cyan silhouette has very few horizontal transitions per lit pixel.
       frame=Image.open(io.BytesIO(await canvas.screenshot())).convert("RGB")
       mask=frame.getchannel("B").point(lambda b:255 if b>100 else 0)
       lit=mask.histogram()[255]
       edges=ImageChops.difference(mask,ImageChops.offset(mask,1,0)).histogram()[255]
       assert lit>1000 and edges>lit*.1,(lit,edges)
      if mode=="overdraw": await expect(legend).to_be_visible()
      else: await expect(legend).to_be_hidden()
    await debug_toggle.click()
    await expect(menu.locator('[aria-pressed=true]')).to_have_count(1)
    await page.keyboard.press("Escape")
    await expect(menu).to_be_hidden()
    await choose("normal")
    await expect(legend).to_be_hidden()
    await expect(canvas).to_have_attribute("data-debug-view","normal")
    assert await canvas.get_attribute("data-diagnostic-resolution") is None
    print(source,key,"performance stats, debug capability, render/restore OK",flush=True)
   assert not errors,errors
   await ctx.close()
if __name__=="__main__":asyncio.run(main())
