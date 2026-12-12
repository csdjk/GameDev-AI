"""Verify a real reflected color attachment, GPU-skinned Quinn and refresh budget."""
import asyncio, os, runpy, json, tempfile
from pathlib import Path
from PIL import ImageChops, ImageStat
from playwright.async_api import async_playwright

ROOT=Path(__file__).resolve().parents[2]
CAP=runpy.run_path(str(ROOT/"tools/capture-effect-covers.py"))
BASE=os.environ["PROPERTY_BASE_URL"].rstrip("/")+"/"
CASES=["c0a98ebe50e106b4b80c9f737e91af2d","bff6d3012e734504aaed5ab8fa0ab0e3"]
PROBE=r"""
(()=>{
 const api=WebGL2RenderingContext.prototype, shaders=new WeakSet(),water=new WeakSet(),locations=new WeakMap();
 const attachments=new WeakMap(), frameStats=new WeakMap(), skins=new WeakMap(), dimensions=new WeakMap();
 let gl,tex,fb,active=0,waterDraws=0,invalid=0;
 function wrap(name,fn){const old=api[name];api[name]=function(...args){const result=old.apply(this,args);fn(this,...args);return result;};}
 wrap('shaderSource',(g,s,code)=>{if(code.includes('poolReflectionAvailable')&&code.includes('poolSafeSample'))shaders.add(s);});
 wrap('attachShader',(g,p,s)=>{if(shaders.has(s))water.add(p);});
 function recordSize(g,target,w,h){if(target===g.TEXTURE_2D){const t=g.getParameter(g.TEXTURE_BINDING_2D);if(t)dimensions.set(t,[w,h]);}}
 wrap('texStorage2D',(g,target,levels,format,w,h)=>recordSize(g,target,w,h));
 wrap('texImage2D',(g,target,level,format,w,h,...rest)=>{if(level===0&&rest.length>=4)recordSize(g,target,w,h);});
 wrap('framebufferTexture2D',(g,target,attachment,textureTarget,t)=>{if(attachment===g.COLOR_ATTACHMENT0&&t){const f=g.getParameter(target===g.READ_FRAMEBUFFER?g.READ_FRAMEBUFFER_BINDING:g.DRAW_FRAMEBUFFER_BINDING);if(f)attachments.set(t,f);}});
 function stats(f){let s=frameStats.get(f);if(!s){s={draws:0,skinned:0,water:0,clears:0};frameStats.set(f,s);}return s;}
 wrap('clear',(g,mask)=>{const f=g.getParameter(g.DRAW_FRAMEBUFFER_BINDING);if(f&&(mask&g.COLOR_BUFFER_BIT))stats(f).clears++;});
 function drawn(g){
   const p=g.getParameter(g.CURRENT_PROGRAM),f=g.getParameter(g.DRAW_FRAMEBUFFER_BINDING);
   if(!p)return;
   if(!skins.has(p))skins.set(p,!!g.getUniformLocation(p,'boneTexture'));
   if(f){const s=stats(f);s.draws++;if(skins.get(p))s.skinned++;}
   if(!water.has(p))return;
   waterDraws++;if(f)stats(f).water++;
   if(!locations.has(p))locations.set(p,[g.getUniformLocation(p,'poolReflectionAvailable'),g.getUniformLocation(p,'poolReflectionTexture')]);
   const [a,b]=locations.get(p);
   if(!a||!b||!g.getUniform(p,a)){active=0;return;}
   active=1;const unit=g.getUniform(p,b),previous=g.getParameter(g.ACTIVE_TEXTURE);
   g.activeTexture(g.TEXTURE0+unit);tex=g.getParameter(g.TEXTURE_BINDING_2D);g.activeTexture(previous);
   fb=attachments.get(tex);gl=g;
   if(!fb||fb===f||g.getError()!==g.NO_ERROR)invalid++;
 }
 wrap('drawElements',drawn);wrap('drawArrays',drawn);wrap('drawElementsInstanced',drawn);wrap('drawArraysInstanced',drawn);
 window.poolMirrorStats=()=>({active,waterDraws,invalid,dimensions:tex?dimensions.get(tex):null,reflection:fb?{...stats(fb)}:null});
 window.readPoolMirror=()=>{
   if(!gl||!fb||!tex)throw Error('Missing real reflection attachment');
   const [w,h]=dimensions.get(tex),values=new Float32Array(w*h*4),old=gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
   gl.bindFramebuffer(gl.READ_FRAMEBUFFER,fb);
   gl.readPixels(0,0,w,h,gl.RGBA,gl.FLOAT,values);
   gl.bindFramebuffer(gl.READ_FRAMEBUFFER,old);
   if(gl.getError()!==gl.NO_ERROR)throw Error('Reflection readback failed');
   let bad=0,min=Infinity,max=-Infinity,sum=0,hash=0,transparent=0,covered=0;
   for(let i=0;i<values.length;i+=4){
     if(values[i+3]<.001)transparent++;if(values[i+3]>.01)covered++;
     for(let c=0;c<3;c++){let v=values[i+c];if(!Number.isFinite(v)){bad++;continue;}min=Math.min(v,min);max=Math.max(v,max);sum+=v;hash+=v*((i+c)%97+1);}
   }
   return {bad,min,max,sum,hash,w,h,transparent,covered};
 };
})();
"""
async def set_parameter(page,key,value):
 field=page.locator('[data-parameter="'+key+'"]')
 assert await field.count()==1,key
 await field.evaluate("""(el,v)=>{if(el.type==='checkbox'){el.checked=!!v;el.dispatchEvent(new Event('change',{bubbles:true}));}else{el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));}}""",value)

async def main():
 async with async_playwright() as p:
  async with await p.chromium.launch(args=["--enable-webgl","--enable-unsafe-swiftshader"]) as browser:
   ctx=await browser.new_context(viewport={"width":1024,"height":720},device_scale_factor=1)
   await ctx.add_init_script(CAP["capture_layout"](768,432))
   await ctx.add_init_script(PROBE)
   for key in CASES:
    page=await ctx.new_page();errors=[];models=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda m: errors.append(m.text) if m.type=="error" and ("WebGL" in m.text or "Shader" in m.text or "GL_INVALID" in m.text) else None)
    page.on("response",lambda r: models.append(r.status) if "models/Quinn.glb" in r.url else None)
    try:
     stage=await CAP["open_preview"](page,BASE,"unity",key,CAP["default_url"](BASE,"unity",key)+"&studio.aa=0")
     canvas=page.locator(stage+" canvas").first
     await page.evaluate("()=>{galleryStep(.05);galleryStep(.05);}")
     assert await canvas.get_attribute("data-pool-reflection")=="active",(key,await canvas.get_attribute("data-pool-reflection"))
     assert await page.locator('[data-parameter="Planar reflection"]').get_attribute("type")=="checkbox"
     s=await page.evaluate("poolMirrorStats()"); a=await page.evaluate("readPoolMirror()")
     assert s["active"]==1 and s["invalid"]==0 and s["reflection"]["skinned"]>0 and s["reflection"]["water"]==0,(key,s)
     assert s["reflection"]["clears"]>0 and a["bad"]==0 and a["max"]>a["min"]+.02,(key,a)
     assert a["w"]==384 and a["h"]==216,(key,a)
     assert models and all(200<=code<400 for code in models),(key,models)
     # The 30Hz default must reuse the target at 120Hz display cadence.
     count=s["reflection"]["clears"]
     await page.evaluate("()=>{for(let i=0;i<12;i++)galleryStep(1/120);}")
     s2=await page.evaluate("poolMirrorStats()")
     b=await page.evaluate("readPoolMirror()")
     assert 1<=s2["reflection"]["clears"]-count<=4,(key,s,s2)
     assert abs(a["hash"]-b["hash"])>.001,(key,a,b)
     # Hold time constant: actual color changes only when real reflection is enabled.
     await page.evaluate("()=>{galleryStep(0);}")
     on=await CAP["frame"](page,None,stage,False)
     on.save(Path(tempfile.gettempdir())/("gamedev-pool-"+key+"-reflection.png"))
     await set_parameter(page,"Planar reflection",0)
     await page.evaluate("()=>{galleryStep(0);galleryStep(0);}")
     off=await CAP["frame"](page,None,stage,False)
     off.save(Path(tempfile.gettempdir())/("gamedev-pool-"+key+"-environment.png"))
     s3=await page.evaluate("poolMirrorStats()")
     assert s3["active"]==0 and await canvas.get_attribute("data-pool-reflection")=="off",(key,s3)
     count=s3["reflection"]["clears"]
     await page.evaluate("()=>{for(let i=0;i<4;i++)galleryStep(.05);}")
     assert (await page.evaluate("poolMirrorStats()"))["reflection"]["clears"]==count
     diff=ImageStat.Stat(ImageChops.difference(on,off)).mean
     assert sum(diff)>.06,(key,diff)
     await set_parameter(page,"Reflection resolution",.25)
     await set_parameter(page,"Planar reflection",1)
     await page.evaluate("()=>{galleryStep(.05);galleryStep(.05);}")
     s4=await page.evaluate("poolMirrorStats()")
     assert s4["active"] and s4["dimensions"]==[192,108],(key,s4)
     assert s4["reflection"]["water"]==0 and s4["reflection"]["skinned"]>0 and not s4["invalid"],(key,s4)
     assert not errors,(key,errors)
     print(key,"reflection",a["w"],a["h"],"skinned draws",s["reflection"]["skinned"],"120Hz refreshes",s2["reflection"]["clears"]-s["reflection"]["clears"],"on/off RGB difference",diff,flush=True)
    finally:await page.close()
   await ctx.close()
if __name__=="__main__":asyncio.run(main())
