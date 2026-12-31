// Position-based fluids. A cell contains a linked list, with zero as its sentinel.
@group(0) @binding(1) var<storage,read_write> particles:array<Particle>;
@group(0) @binding(2) var<storage,read_write> body:Box;
@group(0) @binding(3) var<storage,read_write> cells:array<atomic<u32>>;
@group(0) @binding(4) var<storage,read_write> nextIndex:array<u32>;
@group(0) @binding(5) var<storage,read_write> prediction:array<vec4f>;
@group(0) @binding(6) var<storage,read_write> change:array<vec4f>;
@group(0) @binding(7) var<storage,read_write> impulse:atomic<i32>;
@group(0) @binding(8) var<storage,read_write> pressure:array<vec2f>;
const kernel=1.92;
const restDensity=4.42;
const invH2=1./(kernel*kernel);
const gridW=84u;
const gridY=37u;
const gridSize=gridW*gridY*28u;

fn grid(p:vec3f)->u32{
  let a=vec3u(floor((p+vec3f(80.,3.,26.))/kernel));
  return a.x+(a.y+a.z*gridY)*gridW;
}

fn constrain(pos:vec3f)->vec3f{
  var p=clamp(pos,vec3f(-75.5,.5,-22.5),vec3f(75.5,63.5,22.5));
  let r=p-vec3f(body.obstacle,10.,0.);
  let overlap=extent+vec3f(.49)-abs(r);
  if(min(min(overlap.x,overlap.y),overlap.z)>0.){
    if(overlap.x<min(overlap.y,overlap.z)){
      let dx=select(-overlap.x,overlap.x,r.x>0.);
      p.x+=dx;
      atomicAdd(&impulse,i32(round(dx*2048.)));
    }else if(overlap.z<overlap.y){
      p.z+=select(-overlap.z,overlap.z,r.z>0.);
    }else{
      p.y+=overlap.y;
    }
  }
  return p;
}
@compute @workgroup_size(128)
fn seed(@builtin(global_invocation_id) tid:vec3u){
  let i=tid.x;
  if(i==0u){
    let x=cfg.physics.z;
    body=Box(x,0.,x,x);
    atomicStore(&impulse,0);
  }
  if(i>=count){return;}
  let a=vec3u(i%39u,(i/39u)%32u,i/(39u*32u));
  let jitter=vec3f(hash(i*3u),hash(i*3u+1u),hash(i*3u+2u))-.5;
  let q=vec4f(vec3f(a)+vec3f(-75.46,.54,-22.5)+jitter*.065,0.);
  particles[i]=Particle(q,vec4f(0.),q);
}
@compute @workgroup_size(1)
fn advanceBox(){
  let drag=cfg.mode.w>.5;
  let old=body.x;
  var v=body.speed;
  if(drag){v=clamp((cfg.mode.z-old)*29.,-76.,76.);}
  else if(cfg.mode.x>.5){v=0.;}
  let x=clamp(old+v*stepTime,-65.,67.5);
  body.previous=old;
  body.x=x;
  body.speed=(x-old)/stepTime;
  body.obstacle=select(cfg.physics.z,x,cfg.mode.y>.5);
  atomicStore(&impulse,0);
}
@compute @workgroup_size(1)
fn reaction(){
  let kick=f32(atomicLoad(&impulse))/(2048.*cfg.physics.x*stepTime);
  if(cfg.mode.w<.5&&cfg.mode.x<.5){
    body.speed=clamp((body.speed-kick)*.9915,-60.,60.);
  }
}

// Apply the pulse once per gesture even when the host catches up several steps.
@compute @workgroup_size(128)
fn splash(@builtin(global_invocation_id) tid:vec3u){
  let i=tid.x;
  if(i>=count){return;}
  let delta=particles[i].p.xyz-cfg.aim.xyz;
  let offset=vec2f(dot(delta,cfg.axis.xyz),dot(delta,cfg.up.xyz))-cfg.poke.xy;
  let radial=cfg.axis.xyz*offset.x+cfg.up.xyz*offset.y;
  let force=cfg.poke.z*exp(-dot(offset,offset)*.023);
  particles[i].v+=vec4f(radial.x*.14,1.,radial.z*.14,0.)*force;
}
@compute @workgroup_size(128)
fn predict(@builtin(global_invocation_id) tid:vec3u){
  let i=tid.x;
  if(i>=count){return;}
  let a=particles[i];
  var v=a.v.xyz*.9999-vec3f(0.,cfg.physics.y*stepTime,0.);

  prediction[i]=vec4f(constrain(a.p.xyz+v*stepTime),0.);
}
@compute @workgroup_size(128)
fn clearGrid(@builtin(global_invocation_id) tid:vec3u){
  if(tid.x<gridSize){atomicStore(&cells[tid.x],0u);}
}
@compute @workgroup_size(128)
fn bin(@builtin(global_invocation_id) tid:vec3u){
  let i=tid.x;
  if(i<count){nextIndex[i]=atomicExchange(&cells[grid(prediction[i].xyz)],i+1u);}
}

// These passes use separate buffers so that all particles read the same step.
@compute @workgroup_size(128)
fn density(@builtin(global_invocation_id) tid:vec3u){
  let i=tid.x;
  if(i>=count){return;}
  let p=prediction[i].xyz;
  let home=grid(p)-1u-gridW-gridW*gridY;
  var rho=0.;
  var gradient=vec3f(0.);
  var denom=0.;
  for(var z=0u;z<3u;z++){
    for(var y=0u;y<3u;y++){
      for(var x=0u;x<3u;x++){
        var k=atomicLoad(&cells[home+x+gridW*(y+gridY*z)]);
        while(k!=0u){
          let j=k-1u;
          let gap=p-prediction[j].xyz;
          let k0=max(0.,1.-dot(gap,gap)*invH2);
          let g=gap*((-6.*invH2/restDensity)*k0*k0);
          gradient+=g;
          denom+=dot(g,g);
          rho+=k0*k0*k0;
          k=nextIndex[j];
        }
      }
    }
  }
  let ratio=rho/restDensity;
  pressure[i]=vec2f(-max(ratio-1.,0.)/(denom+dot(gradient,gradient)+.046),ratio);
}

@compute @workgroup_size(128)
fn projectFluid(@builtin(global_invocation_id) tid:vec3u){
  let i=tid.x;
  if(i>=count){return;}
  let p=prediction[i].xyz;
  let home=grid(p)-1u-gridW-gridW*gridY;
  var offset=vec3f(0.);
  var blend=vec3f(0.);
  var weight=0.;
  let lambda=pressure[i].x;
  for(var z=0u;z<3u;z++){
    for(var y=0u;y<3u;y++){
      for(var x=0u;x<3u;x++){
        var k=atomicLoad(&cells[home+x+gridW*(y+gridY*z)]);
        while(k!=0u){
          let j=k-1u;
          let gap=p-prediction[j].xyz;
          let r2=dot(gap,gap);
          if(r2<kernel*kernel&&j!=i){
            let w=1.-r2*invH2;
            let h=w*w;
            let correction=(lambda+pressure[j].x-.0022*h*h)*(-6.*invH2/restDensity)*h;
            let push=max(0.,.92*inverseSqrt(max(.00001,r2))-1.)*.2;
            offset+=gap*(correction+push);
            blend+=particles[j].v.xyz*h;
            weight+=h;
          }
          k=nextIndex[j];
        }
      }
    }
  }
  let viscosity=(blend-particles[i].v.xyz*weight)*(.023*stepTime/max(1.,weight));
  change[i]=vec4f(offset/max(1.,length(offset)*2.4)+viscosity,0.);
}

@compute @workgroup_size(128)
fn relax(@builtin(global_invocation_id) tid:vec3u){
  let i=tid.x;
  if(i<count){prediction[i]=vec4f(constrain(prediction[i].xyz+change[i].xyz),0.);}
}
@compute @workgroup_size(128)
fn integrate(@builtin(global_invocation_id) tid:vec3u){
  let i=tid.x;
  if(i>=count){return;}
  let x=prediction[i].xyz;
  let prior=particles[i].p;
  var v=(x-prior.xyz)/stepTime;
  v/=max(1.,length(v)/104.);
  if(x.y<.53){v*=vec3f(.973,1.,.973);}
  let air=clamp((.87-pressure[i].y)*1.85,0.,1.);
  let rise=smoothstep(5.,31.,v.y);
  let shear=smoothstep(6.,27.,abs(v.z));
  let speed=smoothstep(24.,60.,length(v));
  let foam=max(rise*(.55+.45*air),air*speed*.62+shear*.4);
  let froth=max(prior.w*.974,mix(prior.w,foam,.38));
  particles[i]=Particle(vec4f(x,froth),vec4f(v,air),prior);
}
