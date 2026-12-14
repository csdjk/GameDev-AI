/** Fullscreen orbital portal for an opaque, display-referred WebGPU target.
 * Device, render pass, canvas and time belong to the host. No texture inputs.
 */
export const portalWGSL = /* wgsl */ `
struct View {
  resolution: vec2f, pointer: vec2f, time: f32,
}
@group(0) @binding(0) var<uniform> view: View;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(xy*2.-1., 0., 1.);
}

fn hash(p: vec2f) -> f32 {
  var q = fract(p.xyx * vec3f(.1031,.1030,.0973));
  q += vec3f(dot(q, q.yzx + 33.33));
  return fract((q.x+q.y)*q.z);
}

fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = smoothstep(vec2f(0), vec2f(1), fract(p));
  return mix(mix(hash(i),hash(i+vec2f(1,0)),f.x),
             mix(hash(i+vec2f(0,1)),hash(i+1.),f.x),f.y);
}

fn cloud(p: vec2f) -> f32 {
  return .55*noise(p)+.28*noise(p*2.07)+.17*noise(p*4.09);
}

fn rotate(p: vec2f, a: f32) -> vec2f {
  let axis = vec2f(cos(a),sin(a));
  return vec2f(dot(p,axis),dot(p,vec2f(-axis.y,axis.x)));
}

fn sparks(p: vec2f, t: f32, stretch: f32) -> f32 {
  let cell = floor(p);
  let seed = hash(cell);
  let delta = (fract(p)-.19-.62*vec2f(hash(cell+9.),hash(cell+31.)))*vec2f(stretch,1.);
  let d = dot(delta,delta);
  return (exp(-d*370.)+.12*exp(-d*43.))*pow(seed,8.)*(.67+.33*sin(t*1.72+seed*387.));
}

@fragment fn fs(@builtin(position) coord: vec4f) -> @location(0) vec4f {
  let t = view.time;
  let uv = (coord.xy-.5*view.resolution)*vec2f(1.,-1.)/view.resolution.y;
  let pt = uv-vec2f(.045,0.)-view.pointer*.026;
  let p = rotate(pt,.295+.054*view.pointer.x+.018*sin(t*.35));
  let disk = p*vec2f(1.57,3.47+.28*view.pointer.y)/max(.76,1.-.28*p.y);
  let r = max(length(disk),.0001);
  let a = atan2(disk.y,disk.x+.000001);
  let ice = vec3f(.087,.53,1.);
  let violet = vec3f(.25,.055,1.);
  let u = a-.33*t+4.*log(r);
  let q = vec2f(cos(u),sin(u))*r;
  let n = cloud(3.1*q+vec2f(t*.07,0.));
  let band = r+.09*(n-.5)+.018*sin(5.*u+t*.52);
  let side = .5+.5*sin(a+.75+.53*sin(3.*u+.12*t));
  let hue = mix(violet*vec3f(1.8,.65,1.),ice,smoothstep(.04,.98,side));
  let core = abs(band-1.);
  let fall = exp(-3.5*core);
  let wisps = cloud(vec2f(5.*n+4.*q.x,band*18.-t*.22));
  let flux = pow(.3*n+.7*wisps,3.)*(.4+1.25*noise(q*23.+t*.07));
  let width = .0026+.64*clamp(fwidth(r),.0006,.06);
  // Seven wavefronts, antialiased in screen space at any display density.
  var threads = 0.;
  for (var i=0; i<7; i++) {
    let k = f32(i);
    let phase = (k+2.)*a+k*5.73-t*(.36+.08*k)+.9*n;
    let d = r-1.+(.026+.015*k)*sin(phase)+.027*(n-.5)*k;
    let focus = .5+.5*sin(a*3.+k*1.79-t*.59);
    threads += (.14+focus*focus)*(.004*width)/(width*width+d*d);
    threads += .18*exp(-abs(d)*40.)*focus;
  }
  var light = hue*(.1+flux*2.5)*fall*fall;
  light += hue*threads*(.48+1.5*flux);
  light += (hue+.18)*(.03/(.006+core))*fall*(.18+flux*3.);
  light += violet*flux*exp(-4.*abs(band-.75))*.54;
  light *= smoothstep(.32,.83,r);

  // Lens the star field tangentially, leaving the throat dark. The foreground
  // dust follows a different angular velocity from the plasma.
  let near = rotate(disk,t*.135+2.*log(.2+r));
  let warped = rotate(uv+view.pointer*.014,.22*fall);
  let stars = .46*sparks(warped*57.+vec2f(t*.28,0.),t,1.)+
              1.63*sparks(warped*24.+vec2f(0.,t*.19),t,1.);
  light += vec3f(.6,.82,1.)*stars*(.14+.55*smoothstep(.55,.9,r));
  light += hue*(sparks(near*18.,t,.68)*1.56+sparks(near*41.,t,.95)*.46)*exp(-abs(r-1.)*1.8);
  let mist = cloud(near*vec2f(1.,2.8)+t*.085);
  light += hue*mist*mist*.08*exp(-abs(r-1.2)*1.65);
  let inner = abs(r-.56-.05*sin(2.*u+t*.4));
  light += violet*exp(-inner*80.)*(.06+flux*.8);
  let arc = abs(p.y+.06*sin(p.x*4.+.21*t));
  light += hue*exp(-arc*16.)*.12*mist*smoothstep(.52,.9,r);
  let g = vec2f(abs(p.x)-.628,p.y-.02*sin(t*.5+p.x));
  light += hue*(.02*exp(-abs(g.y)*170.)/(.02+abs(g.x))+.00009/(.00014+dot(g,g)));
  return vec4f(pow(1.-exp(-light*1.65),vec3f(.49)),1.);
}
`;

// Some lib.dom releases include GPUDevice but omit the flags namespace.
declare const GPUBufferUsage: { readonly UNIFORM: number; readonly COPY_DST: number };

export async function createPortalPass(device: GPUDevice, format: GPUTextureFormat) {
  const module = device.createShaderModule({ code: portalWGSL, label: "Orbital portal" });
  const pipeline = await device.createRenderPipelineAsync({
    label: "Orbital portal", layout: "auto",
    vertex: { module, entryPoint: "vs" },
    fragment: { module, entryPoint: "fs", targets: [{ format }] },
  });
  const data = new Float32Array(6);
  const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const bindings = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer } }],
  });
  return {
    draw(pass: GPURenderPassEncoder, width: number, height: number, time: number, x = 0, y = 0) {
      data[0] = width; data[1] = height; data[2] = x; data[3] = y; data[4] = time;
      device.queue.writeBuffer(buffer, 0, data);
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindings);
      pass.draw(3);
    },
    dispose() { buffer.destroy(); },
  };
}
