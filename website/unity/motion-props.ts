import * as T from "three";
import { bindCanvasTap } from "../ui/canvas-tap";
import { slider } from "./behaviors/types";
import { translate } from "../language";

/** The liquid program clips a sphere in object space. Keep the animated
 * surface spherical and model the neck and fittings outside its two passes. */
export function motionProp(scene:T.Scene, material:T.ShaderMaterial, liquid:boolean, detail:boolean) {
  const owned: (T.Material|T.BufferGeometry)[]=[];
  const mount = new T.Group();
  const body = new T.Group();
  scene.add(mount);
  mount.add(body);
  function part(parent:T.Group, geometry:T.BufferGeometry, paint:T.Material, y=0) {
    const mesh = new T.Mesh(geometry,paint);
    owned.push(geometry);
    if (paint!==material && !owned.includes(paint)) owned.push(paint);
    mesh.position.y=y;
    parent.add(mesh);
    return mesh;
  }
  const u = material.uniforms;
  const ball = part(body,new T.SphereGeometry(.5,88,64),material);
  ball.userData.previewOccluder=true;
  const brass=new T.MeshStandardMaterial({color:0xe4ac58,roughness:.25,metalness:.78});
  const dark=new T.MeshStandardMaterial({color:0x1a3042,roughness:.38,metalness:.36});
  const ghosts:T.Mesh<T.SphereGeometry,T.ShaderMaterial>[]=[];
  let travel=1.6, lag=.071, surge=.085, rate=1, clock=0, pulse=-10;
  const controls=liquid ? [
    slider("Slosh amplitude","晃动幅度",surge,0,.2,.005,v=>{surge=v;update(clock);}),
    slider("Slosh frequency","晃动频率",rate,.25,2,.05,v=>{rate=v;update(clock);}),
  ] : [
    slider("Travel distance","横移距离",travel,.4,1.8,.05,v=>{travel=v;update(clock);}),
    slider("Echo interval","残影间隔",lag,.025,.115,.005,v=>{lag=v;update(clock);}),
  ];
  if (liquid) {
    scene.userData.showcaseDirection=new T.Vector3(.23,.24,1);
    u._FluidHeight.value=.048;
    u._Color.value.set(detail?[.69,.15,.025,.93]:[.035,.54,.53,.93]);
    u._TopColor.value.set(detail?[1,.68,.24,1]:[.45,1,.81,1]);
    u._FoamColor.value.set([.91,1,.88,1]);
    // The glass is transparent, so the camera depth only includes the
    // distant stage. Include the distance to the vessel wall in the
    // original foam fade, in the liquid's coordinates before it tips.
    material.vertexShader=material.vertexShader
      .replace("void main()", "out highp vec3 liquidPosition;\nvoid main()")
      .replace("u_xlat16_4.x / u_xlat1.x","max(0.,u_xlat16_4.x) / max(1.e-9,u_xlat1.x)")
      .replace("u_xlat5.x = dot", "liquidPosition = u_xlat5.ywz;\n    u_xlat5.x = dot");
    material.fragmentShader=material.fragmentShader
      .replace("void main()", "in highp vec3 liquidPosition;\nvoid main()")
      .replace("u_xlat5.x / _DepthMaxDistance;", `
        min(max(0.,u_xlat5.x), max(0.,.5-length(liquidPosition))) / max(.0001,_DepthMaxDistance);`)
      .replace("SV_Target0 = u_xlat0;", `
        float wall = max(0.,.5 - length(liquidPosition));
        float rim = exp(-110.*abs(wall-.012));
        float depth = max(0.,.12-liquidPosition.y);
        u_xlat0.rgb *= mix(vec3(1.),vec3(.61,.39,.56),smoothstep(.09,.61,depth));
        u_xlat0.rgb += u_xlat16_4 * vec3(.20,.21,.17) * rim;
        SV_Target0 = u_xlat0;`);
    // A turned brass foot, a glass shoulder ring, a rim and cork.
    part(body,new T.CylinderGeometry(.29,.313,.049,64),dark,-.446);
    part(body,new T.CylinderGeometry(.31,.31,.019,64),brass,-.473);
    part(body,new T.CylinderGeometry(.168,.208,.097,64),brass,.475);
    part(body,new T.CylinderGeometry(.143,.15,.16,64),new T.MeshPhysicalMaterial({
      color:0x8fe5e4, transparent:true,opacity:.32,roughness:.15,clearcoat:1,depthWrite:false
    }),.591);
    part(body,new T.CylinderGeometry(.157,.157,.048,64),brass,.677);
    part(body,new T.CylinderGeometry(.129,.111,.13,48),new T.MeshStandardMaterial({
      color:0x9e512a,roughness:.84
    }),.714);
    part(body,new T.CylinderGeometry(.132,.132,.023,48),dark,.772).userData.previewOccluder=true;
    for (const y of [.47,.515,.65,.699]) {
      const ring=part(body,new T.TorusGeometry(y<.5?.2:.163,.008,10,64),dark,y);
      ring.rotation.x=Math.PI/2;
    }
    // Tick marks follow the glass curvature, just outside the glass pass.
    for(let i=-5;i<=5;i++) {
      const y=i*.054;
      const w=i%5===0?.105:.048;
      const tick=part(body,new T.BoxGeometry(w,.009,.008),brass,y);
      const x=-.145+w/2;
      tick.position.set(x,y,Math.sqrt(.521**2-x*x-y*y));
      tick.rotation.y=-.22;
      tick.renderOrder=4000;
    }
  } else {
    scene.userData.showcaseDirection=new T.Vector3(.08,.22,1);
    u._Diffuse.value.set(detail?[.05,.47,.98,1]:[1,.28,.055,1]);
    u._GhostColor.value.set(detail?[.2,.89,1,1]:[1,.76,.17,1]);
    u._Power.value=.27;
    u._Direction.value.set([-1,0,0]);
    const rail = part(mount,new T.BoxGeometry(4.9,.07,.46),dark,-.70);
    rail.userData.previewOccluder=true;
    part(mount,new T.BoxGeometry(4.78,.016,.052),brass,-.658);
    // Each echo is a shell on the same trajectory. Keep its center clear
    // enough to read overlapping positions when the ball changes direction.
    for(let i=0;i<7;i++) {
      const shell = new T.ShaderMaterial({
        transparent:true,depthWrite:false,blending:T.AdditiveBlending,
        uniforms:{tint:u._GhostColor, strength:u._Power, density:{value:0}, age:{value:i/6}},
        vertexShader:`varying float facing;
          void main(){
            vec4 p = modelViewMatrix * vec4(position,1.);
            facing = max(0.,dot(normalize(normalMatrix*normal),normalize(-p.xyz)));
            gl_Position = projectionMatrix*p;
          }`,
        fragmentShader:`varying float facing;
          uniform vec4 tint;
          uniform float density, age, strength;
          void main(){
            float rim = exp(-44.*pow(abs(facing-.28),2.));
            vec3 rgb = tint.rgb * vec3(1.,1.-.57*age,1.) + vec3(.18,.19,.25)*rim;
            float profile = (.21 + .31*facing + .78*rim)*smoothstep(.0,.18,facing);
            gl_FragColor = vec4(rgb,tint.a*density*profile*clamp(3.7*strength,0.,1.));
          }`,
      });
      const echo=new T.Mesh(new T.SphereGeometry(.485-i*.024,48,32),shell);
      echo.renderOrder=10-i;
      owned.push(echo.geometry,echo.material);
      ghosts.push(echo);
      mount.add(echo);
    }
  }
  // Closed-form paths make pause, seeking and reduced motion deterministic.
  const wave=(time:number)=>Math.sin(2.1*time+.36);
  const at=(time:number)=>travel*wave(time) + .14*Math.sin(11*Math.max(0,time-pulse))*Math.exp(-3*Math.max(0,time-pulse));
  function update(t:number) {
    clock=t;
    const elapsed=Math.max(0,t-pulse);
    if (liquid) {
      const theta=t*rate;
      const shake=Math.sin(elapsed*13)*Math.exp(-3*elapsed);
      const lean=.23*Math.sin(2.1*theta+.38)+.38*shake;
      body.rotation.z=lean;
      body.position.x=.11*Math.sin(2.1*theta)+.18*shake;
      // Counter the vessel tilt, then damp the extra wave independently.
      u._WobbleX.value=2*Math.tan(lean)+surge*(Math.sin(4.2*theta)+3*shake);
      u._WobbleZ.value=surge*.5*Math.cos(4.2*theta);
      return;
    }
    body.position.x=at(t);
    const velocity=(body.position.x-at(t-.04))/.04;
    u._Direction.value[0]=-Math.tanh(velocity);
    for(let i=0;i<ghosts.length;i++) {
      const echo=ghosts[i], age=(i+1)*lag;
      echo.position.x=at(t-age);
      const delta=Math.abs(echo.position.x-body.position.x);
      echo.material.uniforms.density.value=Math.min(1,delta*2)*(.56-i*.072);
    }
  }
  function gestures(host:HTMLElement,camera:T.Camera) {
    const canvas=host.querySelector("canvas")!;
    const ray=new T.Raycaster(), point=new T.Vector2();
    const activate=()=>{pulse=clock;};
    const release=bindCanvasTap(canvas,({x,y})=>{
      ray.setFromCamera(point.set(2*x-1,1-2*y),camera);
      if(ray.intersectObject(body,true).length) activate();
    });
    const button=document.createElement("button");
    button.type="button";
    button.textContent=translate("Move model","移动模型");
    button.onclick=activate;
    (host.closest(".viewport")??host).after(button);
    return {
      implemented:[liquid?"WaterBottle":"Ghost"], controls, update,
      interactionHint:liquid ? {zh:"点按瓶身，观察液面回弹",en:"Tap the flask to set the liquid in motion"}
        : {zh:"点按光球，观察残影",en:"Tap the orb to nudge it"},
      dispose(){ release();button.remove(); },
    };
  }
  return { gestures, dispose(){mount.removeFromParent();owned.forEach(o=>o.dispose());} };
}
