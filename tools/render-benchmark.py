"""Use the standalone production build served on localhost. Each cold trial has its own browser profile."""
import argparse, json, statistics
from pathlib import Path
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser()
parser.add_argument('url')
parser.add_argument('--out',default='docs/rendering/results')
parser.add_argument('--frames',type=int,default=600)
parser.add_argument('--rounds',type=int,default=3)
parser.add_argument('--cold',type=int,default=5)
parser.add_argument('--hot',type=int,default=10)
parser.add_argument('--case',action='append')
args=parser.parse_args()
dest=Path(args.out)
dest.mkdir(parents=True,exist_ok=True)
cases=args.case or ['stage','fresnel','dissolve','particles','rainbow']
errors=[]
def save(name,data):
    (dest/(name+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=1)+'\n',encoding='utf-8')
def start(p):
    b=p.chromium.launch(channel='msedge',args=['--enable-gpu','--disable-frame-rate-limit'])
    page=b.new_page(viewport=dict(width=1440,height=900),device_scale_factor=1)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text[:500]) if m.type=='error' and '404' not in m.text else None)
    page.goto(args.url)
    page.evaluate('async()=>await lab.ready')
    return b,page
def summarize(a):
    a=sorted(a)
    return dict(n=len(a),**{f'p{p}':round(a[round((len(a)-1)*p/100)],4) for p in (50,95,99)}) if a else None

sample="""async ([route,id,n,rounds,hot])=>{
const tick=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now())));
const timings=[];
for(let i=0;i<hot;i++)timings.push(await lab.load(route,id));
const r=lab.device.renderer;
const runs=[];
let counts;
if(lab.integration&&route==='A'){
  // The production post stack restores host mesh counts. Count all submissions.
  const update=r.info.update;
  r.info.update=function(...args){
    const calls=this.render.calls, triangles=this.render.triangles;
    update.apply(this,args);
    counts.calls+=this.render.calls-calls;counts.triangles+=this.render.triangles-triangles;
  };
  counts={calls:0,triangles:0};
}
const draw=i=>{if(counts)counts.calls=counts.triangles=0;lab.state.time=(i%600)/60;lab.state.angle=.22+Math.sin(i*Math.PI/300)*.4;lab.draw()};
for(let j=0;j<rounds;j++){
  for(let i=0;i<60;i++){await tick();draw(i)}
  const frame=[],cpu=[];
  let prev=await tick();
  for(let i=0;i<n;i++){
    const t=performance.now();draw(i);cpu.push(performance.now()-t);
    const end=await tick();frame.push(end-prev);prev=end;
  }
  const {memory:m,render:v}=r.info;
  runs.push({frame,cpu,calls:counts?.calls??v.drawCalls??v.calls,triangles:counts?.triangles??v.triangles,textures:m.textures,geometries:m.geometries,bytes:m.total??null});
}
Object.assign(lab.state,lab.defaults);
const variants={};
const modes=lab.integration?[]:[['direct',false,false],['hdr',false,true],['mirror',true,true]];
if(!lab.integration&&route!=='A')modes.push(['graph',true,true]);
for(const [name,reflection,post] of modes){
 Object.assign(lab.state,{reflection,post,graph:name==='graph'});
 for(let i=0;i<15;i++){await tick();draw(i)}
 const a=[];
 for(let i=0;i<90;i++){const st=performance.now();draw(i);a.push(performance.now()-st);await tick()}
 variants[name]={cpu:a,calls:r.info.render.drawCalls??r.info.render.calls};
}
Object.assign(lab.state,lab.defaults);
return {timings,runs,variants};
}"""
gpu="""async ([route,id])=>{
 await lab.load(route,id,960,540,false,true);
 const r=lab.device.renderer,gl=route==='A'?r.getContext():null,ext=gl?.getExtension('EXT_disjoint_timer_query_webgl2');
 const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve));
 const gpu=[];
 if(route==='A'&&!ext||route!=='A'&&!r.backend.trackTimestamp)return gpu;
 for(let i=0;i<36;i++){
  await tick();lab.state.time=i/60;
  let duration;
  if(gl){
    const q=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,q);lab.draw();gl.endQuery(ext.TIME_ELAPSED_EXT);
    while(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))await tick();
    if(!gl.getParameter(ext.GPU_DISJOINT_EXT))duration=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;
    gl.deleteQuery(q);
  }else{
    lab.draw();duration=await r.resolveTimestampsAsync('render');
  }
  if(i>=6&&duration>0)gpu.push(duration);
 }
 return gpu;
}"""
if __name__=='__main__':
 with sync_playwright() as p:
    out={}
    for id in cases:
      for route in 'ABC':
        key=id+'-'+route
        cold=[]
        for i in range(args.cold):
            b=p.chromium.launch(channel='msedge',args=['--enable-gpu','--disable-frame-rate-limit'])
            page=b.new_page(viewport=dict(width=1440,height=900),device_scale_factor=1)
            page.goto(args.url+('&' if '?' in args.url else '?')+'case='+id+'&route='+route)
            cold.append(page.evaluate("""async route=>{await lab.ready;if(lab.device.route!==route)throw Error('fallback');return performance.now()}""",route))
            b.close()
        b,page=start(p)
        try:
            if not out:
                save('device',page.evaluate("""async()=>{const gl=lab.device.renderer.getContext(),a=await navigator.gpu?.requestAdapter();
                return {ua:navigator.userAgent,gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),architecture:a?.info.architecture,timestamp:a?.features.has('timestamp-query'),dpr:devicePixelRatio}}"""))
            page.evaluate("([route,id])=>lab.load(route,id)",[route,id])
            result=page.evaluate(sample,[route,id,args.frames,args.rounds,args.hot])
            values=page.evaluate(gpu,[route,id])
            out[key]=dict(coldMs=cold,hot=result['timings'],gpuMs=summarize(values),runs=[dict(run,cpu=summarize(run['cpu']),frame=summarize(run['frame'])) for run in result['runs']],
                variants={k:dict(v,cpu=summarize(v['cpu'])) for k,v in result['variants'].items()})
            save('performance',out)
            save('errors',errors)
            print(key,out[key]['runs'][0],out[key]['gpuMs'],errors[:1],flush=True)
        finally:b.close()
    if errors:raise RuntimeError(errors[:2])
