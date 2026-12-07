"""Compile and link every stored pass in Chromium / WebGL2, writing a machine-readable result."""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--programs',type=Path,default=Path('website/unity/shaders/programs'))
parser.add_argument('--out',type=Path,required=True)
args = parser.parse_args()
test = """bundle => {
 const bad=[];
 for (const p of bundle.programs) {
  const stages=[];
  const program=gl.createProgram();
  let issue='';
  for(const [type,source] of [[gl.VERTEX_SHADER,p.vertex],[gl.FRAGMENT_SHADER,p.fragment]]) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,'#version 300 es\\n'+source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) issue+=gl.getShaderInfoLog(shader);
    gl.attachShader(program,shader);stages.push(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))issue+=gl.getProgramInfoLog(program);
  if(issue)bad.push({index:p.index,reason:issue.slice(0,650)});
  gl.deleteProgram(program);stages.forEach(s=>gl.deleteShader(s));
 }
 return bad;
}"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page()
    page.goto('about:blank')
    page.evaluate("""() => {window.gl=document.createElement('canvas').getContext('webgl2'); if(!gl)throw Error('WebGL2 required')}""")
    failed={}
    count=0
    for file in sorted(args.programs.glob('*.unityshader')):
        bundle=json.loads(file.read_text('utf8'))
        bad=page.evaluate(test,bundle)
        count+=len(bundle['programs'])
        if bad:failed[file.stem]=bad
    args.out.parent.mkdir(parents=True,exist_ok=True)
    args.out.write_text(json.dumps({'passes':count,'failed':failed},ensure_ascii=False,indent=2),encoding='utf8')
    print('linked',count-sum(map(len,failed.values())),'/',count,flush=True)
    browser.close()
    if not count or failed:raise SystemExit(1)
