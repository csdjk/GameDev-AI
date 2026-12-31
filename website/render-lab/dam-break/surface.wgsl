@group(0) @binding(1) var<storage,read> water: array<Particle>;
@group(0) @binding(2) var<storage,read> body: Box;
struct Splat {
 @builtin(position) point: vec4f,
 @location(0) disc:vec2f,
 @location(1) data:vec4f,
 @location(2) flow:vec2f,
}

@vertex fn splat(@builtin(vertex_index) j:u32,@builtin(instance_index) i:u32)->Splat {
  let a=water[i];
  let p=mix(a.old.xyz,a.p.xyz,cfg.up.w);
  let eye=project(p);
  let air=a.v.w;
  let radius=1.10-.88*smoothstep(.42,.91,air);
  let corner=vec2f(f32(j&1u),f32(j>>1u))*2.-1.;
  var o:Splat;
  o.point=toClip(eye+vec3f(corner*radius,0.));
  o.disc=corner;
  o.data=vec4f(eye.z,radius,a.p.w,air);
  o.flow=a.v.xz;
  let cut=cfg.mode.y!=1. && cfg.forward.y<-.985;
  if(air>.923 || (cut&&p.y>13.)){o.point=vec4f(3.,3.,0.,1.);}
  return o;
}
@fragment fn front(a:Splat)->@builtin(frag_depth) f32{
  let q=1.-dot(a.disc,a.disc);
  if(q<0.){discard;}
  return (a.data.x-a.data.y*sqrt(q))/360.;
}
@fragment fn thickness(a:Splat)->@location(0) vec4f{
  let q=max(0.,1.-dot(a.disc,a.disc));
  let w=q*q*.80;
  return vec4f(1.,a.data.z,a.flow)*w;
}
@group(0) @binding(3) var depths:texture_depth_2d;
@group(0) @binding(4) var passIn:texture_2d<f32>;
@group(0) @binding(5) var passOut:texture_storage_2d<r32float,write>;

// The kernel works in world units so that it resizes with the camera.
fn zAt(i:vec2i,horizontal:bool)->f32{
  if(horizontal){return 360.*textureLoad(depths,i,0);}
  return textureLoad(passIn,i,0).x;
}
fn bilateral(pixel:vec2u,horizontal:bool){
  let dims=textureDimensions(passOut);
  if(any(pixel>=dims)){return;}
  let p=vec2i(pixel);
  let z=zAt(p,horizontal);
  if(z>350.){textureStore(passOut,p,vec4f(360.));return;}
  let stepPx=clamp(cfg.axis.w*f32(dims.x)/cfg.screen.x*.34,.8,5.);
  let dir=select(vec2i(0,1),vec2i(1,0),horizontal);
  var weight=1.;
  var total=0.;
  for(var i=1;i<=6;i++){
    let delta=i32(round(f32(i)*stepPx))*dir;
    let u=zAt(clamp(p+delta,vec2i(0),vec2i(dims)-1),horizontal)-z;
    let v=zAt(clamp(p-delta,vec2i(0),vec2i(dims)-1),horizontal)-z;
    let w=exp2(vec2f(u*u,v*v)*(-.155)-f32(i*i)*.074);
    weight+=w.x+w.y;
    total+=dot(w,vec2f(u,v));
  }
  textureStore(passOut,p,vec4f(z+total/weight));
}
@compute @workgroup_size(8,8)
fn smoothX(@builtin(global_invocation_id) t:vec3u){bilateral(t.xy,true);}
@compute @workgroup_size(8,8)
fn smoothY(@builtin(global_invocation_id) t:vec3u){bilateral(t.xy,false);}
