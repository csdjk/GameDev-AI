// One unit equals the initial particle spacing. Y points up.
struct Controls {
  axis: vec4f,     // camera right, pixels per unit
  up: vec4f,       // camera up, interpolation
  forward: vec4f,  // view ray, optical density
  aim: vec4f,      // camera target, specular strength
  screen: vec4f,   // width, height, foam, viewport offset (+X or -Y)
  poke: vec4f,    // disturbance in view units, strength, simulation clock
  mode: vec4f,     // box locked, two-way, drag X, dragging
  physics: vec4f,  // mass, gravity, initial box x, marker
}
struct Particle {
  p: vec4f, // position and whitewater
  v: vec4f, // velocity and surface indicator
  old: vec4f,
}
struct Box {
  x: f32,
  speed: f32,
  previous: f32,
  obstacle: f32,
}
const extent=vec3f(8.,10.,10.);
const basin=vec3f(76.,64.,23.);
const stepTime=1./120.;
const count=57408u;
@group(0) @binding(0) var<uniform> cfg: Controls;
fn hash(id:u32)->f32{
  var v=id*747796405u+2891336453u;
  v=((v>>((v>>28u)+4u))^v)*277803737u;
  return f32((v>>22u)^v)/4294967296.;
}
fn project(p:vec3f)->vec3f{
  let rel=p-cfg.aim.xyz;
  return vec3f(dot(rel,cfg.axis.xyz),dot(rel,cfg.up.xyz),dot(rel,cfg.forward.xyz)+170.);
}
fn toClip(p:vec3f)->vec4f{
  return vec4f(p.xy*cfg.axis.w*2./cfg.screen.xy,p.z/360.,1.);
}
