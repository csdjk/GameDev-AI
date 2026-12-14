import { vortexField } from "../../skills/vfx-portal/src/vortex";
import { uiMotionEnabled } from "../ui/preferences";

const vertex = `#version 300 es
void main() {
  gl_Position = vec4(float(gl_VertexID == 1)*4.-1., float(gl_VertexID == 2)*4.-1., 0., 1.);
}`;
const fragment = `#version 300 es
precision highp float;
uniform vec2 size, pointer;
uniform float elapsed;
out vec4 color;
${vortexField}
float stars(vec2 uv, float t) {
  vec2 cell=floor(uv);
  float seed=vortexHash(cell);
  vec2 p=fract(uv)-.16-.68*vec2(vortexHash(cell+9.),vortexHash(cell+31.));
  float flash=.68+.32*sin(t*1.8+seed*347.);
  float d=dot(p,p);
  float star=exp(-d*340.)+exp(-d*38.)*.08;
  return star*flash*pow(seed,9.);
}
void main(){
  float t=elapsed;
  vec2 uv=(gl_FragCoord.xy-.5*size)/size.y;
  vec2 pt=uv-vec2(.045,0.)-pointer*.023;
  float angle=.295+.045*pointer.x+.018*sin(t*.35);
  vec2 axis=vec2(cos(angle),sin(angle));
  vec2 p=vec2(dot(pt,axis),dot(pt,vec2(-axis.y,axis.x)));
  vec2 disk=p*vec2(1.57,3.47+pointer.y*.24);
  disk/=max(.76,1.-.28*p.y);
  float r=length(disk);
  vec3 ice=vec3(.087,.53,1.), violet=vec3(.25,.055,1.);
  vec3 light=vortex(disk,t,4.,ice,violet);
  // High-inclination dust belt and distant pin lights, drifting at different depths.
  vec2 s=uv+pointer*.014;
  float dust=stars(57.*s+vec2(t*.28,0.),t)*.45+stars(24.*s+vec2(.0,t*.19),t)*1.6;
  float spin=t*.115+2.*log(.2+r);
  vec2 sp=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*disk;
  float particles=stars(sp*18.,t)*1.3+stars(sp*39.,t)*.36;
  vec3 hue=mix(ice,violet,smoothstep(-.5,.5,p.x));
  light+=hue*particles*exp(-abs(r-1.)*2.3)+vec3(.64,.82,1.)*dust*.62;
  float mist=vortexCloud(sp*vec2(1.,2.8)+t*.085);
  light+=hue*mist*mist*.052*exp(-abs(r-1.2)*1.65);
  float gap=abs(p.y+.06*sin(p.x*4.+.21*t));
  light+=hue*exp(-gap*16.)*.12*mist*smoothstep(.52,.9,r);
  // Restrained glints on the approaching and receding edges.
  vec2 g=vec2(abs(p.x)-.628,p.y-.02*sin(t*.5+p.x));
  light+=hue*(.02*exp(-abs(g.y)*170.)/(.02+abs(g.x))+.00009/(.00014+dot(g,g)));
  vec3 rgb=pow(1.-exp(-light*1.65),vec3(.49));
  color=vec4(rgb,1.);
}`;

function painter(canvas: HTMLCanvasElement) {
  const gl=canvas.getContext("webgl2",{alpha:false,antialias:false,depth:false,powerPreference:"low-power"});
  if (!gl) return;
  const program=gl.createProgram();
  if (!program) return;
  for (const [kind,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
    const shader=gl.createShader(kind);
    if (!shader) { gl.deleteProgram(program); return; }
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    console.warn("Portal WebGL2 link failed", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const size=gl.getUniformLocation(program,"size");
  const pointer=gl.getUniformLocation(program,"pointer");
  const elapsed=gl.getUniformLocation(program,"elapsed");
  return {
    draw(time:number, x:number, y:number) {
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform2f(size,canvas.width,canvas.height);
      gl.uniform2f(pointer,x,y);
      gl.uniform1f(elapsed,time);
      gl.drawArrays(gl.TRIANGLES,0,3);
    },
    dispose(){ gl.deleteProgram(program); },
  };
}

async function gpuPainter(canvas: HTMLCanvasElement, lost: (message: string) => void) {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "low-power" });
  if (!adapter || adapter.info.isFallbackAdapter) return;
  const { createPortalPass } = await import("../../skills/vfx-portal/src/portal-webgpu");
  const device = await adapter.requestDevice();
  try {
    const format = navigator.gpu.getPreferredCanvasFormat();
    const portal = await createPortalPass(device, format);
    // Only commit this canvas to WebGPU after successful pipeline compilation.
    const context = canvas.getContext("webgpu");
    if (!(context instanceof GPUCanvasContext)) throw Error("WebGPU canvas unavailable");
    context.configure({ device, format, alphaMode: "opaque" });
    let disposed = false;
    void device.lost.then(info => { if (!disposed) lost(info.message); });
    return {
      draw(time: number, x: number, y: number) {
        const commands = device.createCommandEncoder();
        const pass = commands.beginRenderPass({
          colorAttachments: [{ view: context.getCurrentTexture().createView(),
            loadOp: "clear", clearValue: [0,0,0,1], storeOp: "store" }],
        });
        portal.draw(pass, canvas.width, canvas.height, time, x, y);
        pass.end();
        device.queue.submit([commands.finish()]);
      },
      dispose() {
        disposed = true;
        context.unconfigure();
        portal.dispose();
        device.destroy();
      },
    };
  } catch (error) {
    device.destroy();
    throw error;
  }
}

/** No Three.js dependency or scene graph on the landing page. Keep the static plate
 * for reduced motion, blocked contexts and devices that cannot keep up. */
export function mountPortal(canvas: HTMLCanvasElement) {
  let renderer: ReturnType<typeof painter>;
  let pending=false, disposed=false, tryGpu=!!navigator.gpu;
  let frame=0, visible=false, suspended=false, failed=false, last=0, time=2.8;
  let interactiveUntil=0;
  let targetX=0, targetY=0, x=0, y=0, slow=0;
  function resize() {
    const {clientWidth:w,clientHeight:h}=canvas;
    const ratio=Math.min(devicePixelRatio, 1.5, Math.sqrt(435000/Math.max(1,w*h)));
    const width=Math.max(1,Math.round(w*ratio)), height=Math.max(1,Math.round(h*ratio));
    if (width!==canvas.width) canvas.width=width;
    if (height!==canvas.height) canvas.height=height;
  }
  function draw(now:number) {
    frame=requestAnimationFrame(draw);
    // Follow the cursor at display speed, then conserve GPU time while idle.
    if (now-last<(now<interactiveUntil ? 15 : 30)) return;
    const dt=last ? Math.min(120,now-last) : 0;
    last=now;
    if(dt>85) slow++; else slow=0;
    if (slow>9) { failed=true; sync(); return; }
    time+=dt*.00082;
    const mix=1-Math.exp(-dt*.009);
    x+=(targetX-x)*mix;
    y+=(targetY-y)*mix;
    try {
      renderer!.draw(time,x,y);
    } catch (error) {
      if (canvas.dataset.backend === "webgpu") recover(error);
      else { console.warn("Portal renderer stopped", error); failed=true; sync(); }
      return;
    }
    if (!canvas.classList.contains("is-live")) canvas.classList.add("is-live");
  }
  function recover(error: unknown) {
    if (disposed) return;
    console.warn("Portal WebGPU unavailable, switching to WebGL2", error);
    cancelAnimationFrame(frame);
    frame=last=slow=0;
    renderer?.dispose();
    renderer=undefined;
    // A canvas that has acquired a GPU context may not change context type.
    observer.unobserve(canvas);
    sizes.unobserve(canvas);
    const next=canvas.cloneNode(false) as HTMLCanvasElement;
    next.classList.remove("is-live");
    delete next.dataset.backend;
    canvas.replaceWith(next);
    canvas=next;
    watch();
    sync();
  }
  async function prepareGpu() {
    tryGpu=false;
    pending=true;
    try {
      const candidate=await gpuPainter(canvas,recover);
      if (disposed) { candidate?.dispose(); return; }
      if (candidate) { renderer=candidate; canvas.dataset.backend="webgpu"; }
    } catch (error) {
      recover(error);
    } finally {
      pending=false;
      sync();
    }
  }
  function sync() {
    const run=visible && !disposed && !failed && !suspended && !document.hidden && uiMotionEnabled() &&
      !document.documentElement.classList.contains("gallery-preview-open");
    if (!run) {
      cancelAnimationFrame(frame);
      last=frame=slow=0;
      if (failed || !uiMotionEnabled()) canvas.classList.remove("is-live");
    } else if (!frame && !pending) {
      if (tryGpu) { void prepareGpu(); return; }
      if (!renderer) {
        renderer=painter(canvas);
        canvas.dataset.backend=renderer?"webgl2":"static";
      }
      if (renderer) frame=requestAnimationFrame(draw);
      else failed=true;
    }
  }
  // A sliver behind the sticky header should never keep the shader running.
  const observer=new IntersectionObserver(entries=>{
    visible=entries[entries.length-1].intersectionRatio>=.12;
    sync();
  },{threshold:.12});
  const sizes=new ResizeObserver(resize);
  function watch() {
    sizes.observe(canvas);
    observer.observe(canvas);
    canvas.addEventListener("pointermove",event=>{
      if (!frame || event.pointerType!=="mouse") return;
      interactiveUntil=performance.now()+450;
      targetX=2*event.offsetX/canvas.clientWidth-1;
      targetY=1-2*event.offsetY/canvas.clientHeight;
    });
    canvas.addEventListener("pointerleave",()=>{targetX=targetY=0;});
    canvas.addEventListener("webglcontextlost",event=>{event.preventDefault();renderer=undefined;failed=true;sync();});
    canvas.addEventListener("webglcontextrestored",()=>{failed=false;sync();});
  }
  watch();
  for(const event of ["visibilitychange","gallerypreviewvisibility","ui-motion-change"])
    document.addEventListener(event,sync);
  window.addEventListener("pageshow",()=>{suspended=false;sync();});
  window.addEventListener("pagehide",event=>{
    suspended=true;
    sync();
    if(!event.persisted){disposed=true;sizes.disconnect();observer.disconnect();renderer?.dispose();}
  });
}
