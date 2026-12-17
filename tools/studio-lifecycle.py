"""Run against the local dev server to check capture ownership and device lifetime."""
from pathlib import Path
from urllib.parse import urlsplit
import sys,json
from playwright.sync_api import sync_playwright

url=sys.argv[1].rstrip('/')+'/'
assert urlsplit(url).hostname in ('localhost','127.0.0.1')
out=Path(sys.argv[2] if len(sys.argv)>2 else 'docs/rendering/studio')
out.mkdir(parents=True,exist_ok=True)
report={}
errors=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='msedge',args=['--enable-gpu'])
    page=b.new_page(viewport={'width':1440,'height':900},device_scale_factor=1)
    page.on('pageerror',lambda e:errors.append(str(e)[:230]))
    page.on('console',lambda m:errors.append(m.text[:200]) if m.type=='error' else None)

    page.goto(url+'render-lab/?studio=1')
    page.evaluate('async()=>await lab.ready')
    report['attachments']=page.evaluate("""async()=>{
      const runtime=await import('../ui/preview-runtime.ts'),targets=await import('../rendering/capture.ts');
      const three=await import('../catalog/studio.ts');
      const {HalfFloatType,UnsignedByteType,Scene}=await import('../@id/three');
      const acquire=()=>runtime.acquirePreviewRuntime({reuse:true,stencil:true});
      const first=acquire(),renderer=first.renderer;
      let created=0,deleted=0;
      const gl=renderer.getContext();
      for(const method of ['createTexture','deleteTexture']){
        const original=gl[method].bind(gl);
        gl[method]=(...args)=>{if(method==='createTexture')created++;else deleted++;return original(...args)};
      }
      function bind(t){
        t.beauty.setSize(960,540);
        renderer.setRenderTarget(t.beauty);renderer.clear();renderer.setRenderTarget(null)
      }
      const one=targets.acquireCapture(renderer,HalfFloatType,true);
      bind(one);
      const initial=created;
      if(initial!==2)throw Error('missing capture texture');
      one.release();one.release();first.dispose();
      const second=acquire();
      if(renderer!==second.renderer)throw Error('no renderer reuse');
      const two=targets.acquireCapture(renderer,HalfFloatType,true);
      bind(two);
      if(one.beauty!==two.beauty||one.depthTexture!==two.depthTexture||created!==initial)throw Error('attachment reallocation');
      const reused=created-initial;
      const extra=targets.acquireCapture(renderer,HalfFloatType,false);
      if(extra.beauty===two.beauty||extra.depthTexture===two.depthTexture)throw Error('shared reference');
      bind(extra);extra.release();two.release();
      const byte=targets.acquireCapture(renderer,UnsignedByteType,true);
      if(byte.beauty===one.beauty||!byte.beauty.stencilBuffer)throw Error('incompatible color/depth');
      bind(byte);byte.release();
      const large=targets.acquireCapture(renderer,UnsignedByteType,true);
      large.beauty.setSize(3840,2160);large.beauty.samples=4;large.release();
      const fresh=targets.acquireCapture(renderer,UnsignedByteType,true);
      if(fresh.beauty===large.beauty)throw Error('oversize retained');
      fresh.release();
      if(created!==deleted)throw Error('capture leak '+created+'/'+deleted);
      const camera=three.createStudioCamera(),stage=three.createStudio(renderer,new Scene(),camera,'fault');
      stage.resize(320,180);
      stage.setPostEffect(()=>{throw Error('injected')});
      let caught=false;
      try{stage.render()}catch(e){if(e.message!=='injected')throw e;caught=true}
      if(!caught||renderer.getRenderTarget()!==null)throw Error('failed target recovery');
      stage.setPostEffect(undefined);
      stage.render();stage.dispose();second.dispose(false);
      return {initial,reused,stencil:byte.beauty.stencilBuffer,independentReference:extra.beauty!==two.beauty,
        rejectedLarge:fresh.beauty!==large.beauty,restoredAfterThrow:caught};
    }""")
    for route in 'ABC':
        report[route]=page.evaluate("""async r=>{
           const ids=['stage','fresnel','dissolve','particles','pbr','rainbow'];
           await lab.load(r,'rainbow',960,540,false);
           const renderer=lab.device.renderer, samples=[];
           for(let i=1;i<=30;i++){
             await lab.load(r,ids[(i-1)%ids.length]);
             if(document.querySelectorAll('canvas').length!==1||lab.device.renderer!==renderer)throw Error('lease');
             if(i%ids.length===0){
               await new Promise(requestAnimationFrame);
               const {geometries,textures,total}=renderer.info.memory;
               samples.push([i,geometries,textures,total??null]);
             }
           }
           return samples;
        }""",route)
        print(route,report[route],flush=True)
    page.select_option('#example','pbr')
    page.wait_for_function("document.querySelector('#status').textContent.endsWith('WebGPU')")
    page.screenshot(path=str(out/'pbr-desktop.png'))
    page.select_option('#example','stage')
    page.wait_for_function("document.querySelector('#status').textContent.endsWith('WebGPU')")
    page.screenshot(path=str(out/'desktop.png'))
    page.evaluate("""()=>{lab.state.amount=.4;lab.device.renderer.onDeviceLost({api:'WebGPU',reason:'unknown',message:'test'})}""")
    page.wait_for_function("lab.device?.route==='A'&&lab.state.amount===.4&&document.querySelector('#status').textContent.includes('回退')")
    report['lossCallback']='C to A'
    page.set_viewport_size({'width':390,'height':844})
    page.emulate_media(reduced_motion='reduce')
    page.goto(url+'render-lab/?studio=1&route=auto&case=particles')
    page.evaluate('async()=>await lab.ready')
    assert page.evaluate("lab.device.route==='A'&&document.documentElement.scrollWidth<=390")
    page.screenshot(path=str(out/'narrow.png'),full_page=True)
    report['narrow']='A'
    b.close()
    assert not errors,errors[:2]
    (out/'lifecycle.json').write_text(json.dumps(report,indent=1)+'\n','utf8')
    for route in 'ABC':
        assert report[route][-1][1:3]==report[route][1][1:3], (route,report[route])
