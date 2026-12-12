"""Regression for paired pre-water scene color/depth, opaque compositing and AA modes."""
import asyncio
import os
import runpy
from pathlib import Path
from urllib.parse import urlencode
from PIL import ImageChops
from playwright.async_api import async_playwright

ROOT=Path(__file__).resolve().parents[2]
TOOLS=ROOT/"tools"
CAPTURE=runpy.run_path(str(TOOLS/"capture-effect-covers.py"))
HDR=runpy.run_path(str(TOOLS/"verify-studio-hdr.py"))
BASE=os.environ["PROPERTY_BASE_URL"].rstrip("/")+"/"
CASES=["c0a98ebe50e106b4b80c9f737e91af2d","bff6d3012e734504aaed5ab8fa0ab0e3"]
PROBE=r"""
(() => {
 const glAPI=WebGL2RenderingContext.prototype;
 const shaders=new WeakSet(), programs=new WeakSet(), locs=new WeakMap();
 const stats={poolDraws:0,pairedCopies:0,pairedDraws:0,blendedDraws:0,depthWrites:0,draws:0,errors:[]};
 window.poolStats=stats;
 function wrap(name,fn) {
   const original=glAPI[name];
   glAPI[name]=function(...args){const result=original.apply(this,args);fn(this,...args);return result;};
 }
 wrap('shaderSource',(gl,shader,source)=>{if(source.includes('poolSafeSample')&&source.includes('poolPairedDepth'))shaders.add(shader)});
 wrap('attachShader',(gl,program,shader)=>{if(shaders.has(shader))programs.add(program)});
 wrap('blitFramebuffer',(gl,x0,y0,x1,y1,u0,v0,u1,v1,mask)=>{
   if((mask & gl.COLOR_BUFFER_BIT)&&(mask & gl.DEPTH_BUFFER_BIT)){
     stats.pairedCopies++;
     if(x1-x0!==u1-u0||y1-y0!==v1-v0)stats.errors.push('mismatched capture sizes');
   }
 });
 function drawn(gl){
   stats.draws++;
   const program=gl.getParameter(gl.CURRENT_PROGRAM);
   if(!programs.has(program))return;
   stats.poolDraws++;
   if(!locs.has(program))locs.set(program,gl.getUniformLocation(program,'poolPairedDepth'));
   const loc=locs.get(program);
   if(loc&&gl.getUniform(program,loc))stats.pairedDraws++;
   if(gl.isEnabled(gl.BLEND))stats.blendedDraws++;
   if(gl.getParameter(gl.DEPTH_WRITEMASK))stats.depthWrites++;
   const error=gl.getError();
   if(error!==gl.NO_ERROR)stats.errors.push('GL '+error);
 }
 wrap('drawElements',drawn);wrap('drawArrays',drawn);
})();
"""

async def main():
 async with async_playwright() as p:
  async with await p.chromium.launch(args=["--enable-webgl","--enable-unsafe-swiftshader"]) as browser:
   ctx=await browser.new_context(viewport={"width":1024,"height":720},device_scale_factor=1)
   await ctx.add_init_script(CAPTURE["capture_layout"](768,432))
   await ctx.add_init_script(path=TOOLS/"studio-hdr-probe.js")
   await ctx.add_init_script(PROBE)
   for key in CASES:
    for aa in (0,4,5):
     page=await ctx.new_page()
     errors=[]
     page.on("pageerror",lambda e: errors.append(str(e)))
     page.on("console",lambda msg: errors.append(msg.text) if msg.type=="error" and ("WebGL" in msg.text or "Shader" in msg.text or "GL_INVALID" in msg.text) else None)
     try:
      url=CAPTURE["default_url"](BASE,"unity",key)+"&studio.aa="+str(aa)
      stage=await CAPTURE["open_preview"](page,BASE,"unity",key,url)
      await page.evaluate("() => {galleryStep(.05);galleryStep(.05);}")
      before=await CAPTURE["frame"](page,None,stage,False)
      first=await page.evaluate("structuredClone(poolStats)")
      await HDR["measure"](page,key,"initial",16)
      # The canvas covers the capture viewport. Use a stroke through the visible
      # basin and step at fixed time so wave packets reach the props.
      canvas=page.locator(stage+" canvas").first
      box=await canvas.bounding_box()
      await page.mouse.move(box["x"]+box["width"]*.42,box["y"]+box["height"]*.55)
      await page.mouse.down()
      for i in range(1,7):
       await page.mouse.move(box["x"]+box["width"]*(.42+.027*i),box["y"]+box["height"]*(.55-.006*i))
       await page.evaluate("galleryStep(.035)")
      await page.mouse.up()
      await page.evaluate("() => {galleryStep(.08);galleryStep(.08);}")
      after=await CAPTURE["frame"](page,None,stage,False)
      assert ImageChops.difference(before,after).getbbox(),(key,aa,"no wave change")
      await HDR["measure"](page,key,"ripple",16)
      stats=await page.evaluate("structuredClone(poolStats)")
      assert stats["poolDraws"]>first["poolDraws"]>0,(key,aa,stats)
      assert stats["poolDraws"]==stats["pairedDraws"]==stats["depthWrites"],(key,aa,stats)
      assert stats["blendedDraws"]==0 and stats["pairedCopies"]>=stats["poolDraws"],(key,aa,stats)
      assert not stats["errors"] and not errors,(key,aa,stats,errors)
      print(key, "AA",aa, "pool draws",stats["poolDraws"],"opaque paired captures",stats["pairedDraws"],"total GL draws",stats["draws"],flush=True)
     finally:
      await page.close()
   await ctx.close()
if __name__=="__main__": asyncio.run(main())
