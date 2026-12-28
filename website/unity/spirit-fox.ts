import * as T from "three";
import { slider } from "./behaviors/types";
import { foxShape } from "./fox-shape";

const tau=Math.PI*2;

// Keep the exported Ghost lighting, directional noise and power control.
// The tip colour comes from the coat. Restrict the noisy displacement to
// the trailing fur so that the eyes and the planted paws keep their shape.
function coat(material:T.ShaderMaterial){
  material.side=T.DoubleSide;
  material.vertexShader=`in highp vec4 fur;
out highp vec4 foxFur;
`+material.vertexShader
    .replace("vec3(_Power);","vec3(_Power * (.032 + .118 * fur.a));")
    .replace("vs_TEXCOORD2 = u_xlat13;",`
      foxFur=fur;
      vs_TEXCOORD2=clamp(u_xlat13,0.,1.)*(.089+.34*fur.a);`);
  material.fragmentShader="in highp vec4 foxFur;\n"+material.fragmentShader.replace(
    "SV_TARGET0.xyz = u_xlat0.xyz;",`
      vec3 n=normalize(vs_COLOR0);
      float sky=.57+.43*smoothstep(-.93,.83,n.y+.28*n.x);
      vec3 dyed=mix(max(u_xlat0.xyz,vec3(.0)),_Diffuse.xyz*sky,.53)*foxFur.rgb;
      float edge=pow(max(0.,1.-abs(n.z)),3.);
      vec3 light=_GhostColor.rgb*(.29*edge+.82*foxFur.a*vs_TEXCOORD2);
      SV_TARGET0.xyz=dyed+light+foxFur.rgb*foxFur.a*.73;`,
  );
  material.needsUpdate=true;
}

function afterimage(power:T.IUniform, tint:T.IUniform, edge:T.IUniform){
  return new T.ShaderMaterial({
    uniforms:{ energy:{value:0},power,tint,edge },
    transparent:true,depthWrite:false,side:T.FrontSide,blending:T.NormalBlending,
    vertexShader:`
      varying vec3 n;
      varying vec3 at;
      varying float heat;
      attribute vec4 fur;
      void main(){
        n=normalMatrix*normal;
        at=position;
        heat=fur.w;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float energy,power,edge;
      uniform vec4 tint;
      varying vec3 n;
      varying vec3 at;
      varying float heat;
      void main(){
        float rim=pow(1.-min(1.,abs(normalize(n).z)),2.3);
        float phase=47.*at.y+6.*at.x+7.*energy+2.7*sin(4.*at.z-3.*at.x);
        float thread=pow(.5+.5*sin(phase),6.);
        float sweep=smoothstep(-.82,.28,at.x+.18*thread);
        // Keep overlapping torsos transparent. Carry the outline of each
        // historical pose on the ear tips, shoulders and articulated paws.
        float strength=(.034+(.44+.56*edge)*rim+.076*heat+.094*thread)*(.31+.69*sweep);
        vec3 c=mix(tint.rgb,vec3(.035,.026,.51),.97*(1.-energy));
        c+=edge*rim*(.42*thread+vec3(.085,.39,.48));
        gl_FragColor=vec4(c,strength*energy*clamp(power*3.7,0.,1.7));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function spiritFox(scene:T.Scene,material:T.ShaderMaterial) {
  const root=new T.Group();
  const u=material.uniforms;
  u._Diffuse.value.set([1,.96,.94,1]);
  u._GhostColor.value.set([.056,.87,1,1]);
  u._Power.value=.27;
  u._Direction.value.set([-1,0,0]);
  coat(material);
  const skin=foxShape();
  const edge={value:.81};
  const forms=Array.from({length:8},(_,i)=>{
    const {geometry,pose}=skin();
    const paint=i===0?material:afterimage(u._Power,u._GhostColor,edge);
    const body=new T.Mesh(geometry,paint);
    body.renderOrder=20-i;
    body.frustumCulled=false;
    if(i===0)body.userData.previewOccluder=true;
    root.add(body);
    return {body,paint,pose};
  });
  const data=scene.userData;
  data.showcaseDirection=new T.Vector3(.038,.116,1);
  data.showcaseBounds=new T.Box3(new T.Vector3(-3.18,-.68,-1.37),new T.Vector3(3.18,1.71,1.37));
  data.showcasePoints=[
    new T.Vector3(-2.84,-.64,0),new T.Vector3(2.84,1.56,0),
    new T.Vector3(-1.54,-.67,.51),new T.Vector3(1.54,1.32,.51),
  ];
  scene.add(root);
  let travel=1.6,lag=.07;
  const controls=[
    slider("Travel distance","横移距离",travel,.4,1.8,.05,v=>{travel=v;}),
    slider("Echo rim","残影边光",edge.value,0,1.5,.01,v=>edge.value=v),
    slider("Echo interval","残影间隔",lag,.025,.115,.005,v=>{lag=v;}),
  ];

  const time={value:0}, leap={value:0};
  const aura=new T.ShaderMaterial({
    uniforms:{t:time,color:u._GhostColor,boost:leap},
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      varying vec2 tex;
      void main(){tex=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      varying vec2 tex;
      uniform vec4 color;
      uniform float t,boost;
      void main(){
        vec2 q=tex*2.-1.;
        float r=length(q);
        float ring=exp(-100.*abs(r-.64-.15*boost));
        float dust=.5+.5*cos(atan(q.y,q.x)*6.-t*9.);
        float shadow=exp(-dot(q,q)*5.7);
        gl_FragColor=vec4(mix(vec3(.001,.003,.009),color.rgb,ring*dust),
          shadow*.72+ring*(.26+.5*boost));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const contact=new T.Mesh(new T.PlaneGeometry(2.61,1.24),aura);
  contact.rotation.x=-Math.PI/2;
  contact.position.y=-.662;
  root.add(contact);

  // Streamers are reconstructed from the same ellipse as the seven poses.
  // The inner and outer edges sample different heights around the feet.
  const trails=new T.InstancedBufferGeometry();
  const plane=new T.PlaneGeometry(1,1,64,1);
  trails.setIndex(plane.index);
  trails.setAttribute("position",plane.attributes.position);
  trails.setAttribute("uv",plane.attributes.uv);
  plane.dispose();
  trails.instanceCount=28;
  const ribbon=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{t:time,boost:leap,power:u._Power,span:{value:travel},lag:{value:lag},color:u._GhostColor,offset:{value:new T.Vector3()},vault:{value:0}},
    vertexShader:`
      uniform float t,span,lag,boost,vault;
      uniform vec3 offset;
      varying vec2 st;
      varying float lane;
      void main(){
        float i=float(gl_InstanceID);
        lane=fract(i*.618034);
        float x=uv.x;
        float past=(1.-x)*(lag*7.+.257+.28*lane);
        float a=(t-past)*2.094395+.47;
        vec3 q=vec3(span*sin(a),-.5+.46*lane,-.65*cos(a));
        q.y+=.18*sin(3.*a+6.*lane)+.71*(1.-x)*sin(3.57*lane)+.29*boost;
        q.y+=.29*x+.17*sin(2.*a+lane*6.28)*(1.-x);
        q.y+=vault*(.5+.5*sin(2.*a-.78));
        q.y=max(-.628,q.y);
        q.z+=.44*cos(lane*7.+a*2.);
        q+=offset*x;
        q.y+=(uv.y-.5)*(.036+.063*pow(lane,4.))*sin(x*3.14159);
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      varying float lane;
      uniform vec4 color;
      uniform float power,t;
      void main(){
        float d=st.y-.5;
        float pulse=.3+.7*pow(.5+.5*sin(lane*15.+st.x*5.-t*6.283),2.);
        float run=exp(-34.*d*d)+.26*exp(-9.*d*d);
        float bead=exp(-320.*pow(abs(st.x-fract(t+lane*2.)),2.));
        pulse+=bead*1.21;
        float a=sin(st.x*3.14159)*run*pulse*min(1.,power*3.6);
        vec3 fine=mix(color.rgb,vec3(.23,.08,.79),.67*(1.-st.x));
        gl_FragColor=vec4(mix(fine,vec3(2.1,.47,.054),step(.846,lane)),a*.69);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const strands=new T.Mesh(trails,ribbon);
  strands.frustumCulled=false;
  root.add(strands);

  // Fireflies shed by the moving coat. A spark draws a stretched trail in
  // the tangent of its launch point, then a four-point flash as it cools.
  const quads=new T.InstancedBufferGeometry();
  const unit=new T.PlaneGeometry(1,1);
  quads.index=unit.index;
  quads.setAttribute("position",unit.attributes.position);
  quads.setAttribute("uv",unit.attributes.uv);
  unit.dispose();
  quads.instanceCount=386;
  const wisps=new T.ShaderMaterial({
    uniforms:ribbon.uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float t,span,boost,lag,power,vault;
      uniform vec3 offset;
      varying float heat,fade;
      varying vec2 st;
      void main(){
        float i=float(gl_InstanceID);
        float r=fract(i*.75487766);
        float s=fract(i*.45779);
        heat=fract(i*.672345);
        float u=fract(t*(2.+floor(r*3.))/3.+s);
        float when=t-u*(.57+.45*heat);
        float a=when*2.094395+.47;
        vec3 at=vec3(span*sin(a),.11,-.65*cos(a));
        vec2 behind=normalize(vec2(-span*cos(a),-.65*sin(a)));
        at.xz+=behind*(.4+u*(.72+.46*r))+vec2(-behind.y,behind.x)*(.36-.74*s);
        at+=offset*(1.-u);
        at.y+=.79*(r-.49)+u*(.18+1.13*sin(i*1.7))-.6*u*u;
        at.y+=vault*(.5+.5*sin(2.*a-.78))*(1.-u*u);
        at.y=max(-.642+.042*heat,at.y);
        fade=sin(u*3.14159)*min(1.,power*3.75);
        vec3 q=vec3(position.xy*2.,0.);
        vec2 size=r<.86 ? vec2(.015+.062*s,.007+.006*s) : vec2(.027+.049*s);
        vec4 view=modelViewMatrix*vec4(at,1.);
        view.xy+=q.xy*size*(.27+fade)*(.77+.57*boost);
        st=q.xy;
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      varying vec2 st;
      varying float heat,fade;
      uniform vec4 color;
      void main(){
        float r=length(st);
        if(r>1.)discard;
        float rays=max(0.,1.-abs(st.x)-abs(st.y)-26.*abs(st.x*st.y));
        vec3 c=mix(color.rgb+.21,vec3(1.72,.47,.036),step(.73,heat));
        gl_FragColor=vec4(c,(rays*rays+.69*exp(-18.*r*r))*fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sparks=new T.Mesh(quads,wisps);
  sparks.frustumCulled=false;
  root.add(sparks);

  const ripples=new T.InstancedBufferGeometry();
  const disk=new T.PlaneGeometry(1,1);
  ripples.index=disk.index;
  ripples.setAttribute("position",disk.attributes.position);
  ripples.setAttribute("uv",disk.attributes.uv);
  disk.dispose();
  ripples.instanceCount=10;
  const rings=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true,
    uniforms:ribbon.uniforms,
    vertexShader:`
      uniform float t,span,boost,vault;
      varying vec2 st;
      varying float fade;
      void main(){
        float i=float(gl_InstanceID);
        float u=fract(t*1.6+i/10.);
        float a=(t-u*.625)*2.094395+.47;
        vec2 center=vec2(span*sin(a),-.65*cos(a));
        center+=vec2(.28*cos(3.14159*i),.1*sin(2.51327*i));
        st=position.xy*2.;
        center+=st*vec2(.57,.34)*(.13+.87*u);
        fade=sin(3.14159*u)*(1.-.41*boost);
        fade*=1.-smoothstep(.12,.96,vault*(.5+.5*sin(2.*a-.78)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(center.x,-.666,center.y,1.);
      }`,
    fragmentShader:`
      uniform vec4 color;
      varying vec2 st;
      varying float fade;
      void main(){
        float r=length(st);
        float edge=exp(-46.*abs(r-.85))+.41*exp(-32.*abs(r-.69));
        gl_FragColor=vec4(color.rgb,fade*(edge*.49+.087*exp(-5.*r*r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const wakes=new T.Mesh(ripples,rings);
  wakes.frustumCulled=false;
  root.add(wakes);

  const home=new T.Vector3(),dir=new T.Vector3();
  let vault=0;
  function update(t:number,field:T.Vector4,camera:T.Camera) {
    time.value=t;
    // A taller arc fits the narrow window without cropping the muzzle as
    // it turns. The ribbons, fireflies and historical poses share the arc.
    const aspect=camera instanceof T.PerspectiveCamera?camera.aspect:1;
    vault=1.56*(1-T.MathUtils.smootherstep(aspect,.57,1.23));
    const scale=1+.094*vault;
    root.scale.setScalar(scale);
    root.position.y=.68*(scale-1);
    const span=travel*(1-.104*vault);
    ribbon.uniforms.span.value=span;
    ribbon.uniforms.vault.value=vault;
    ribbon.uniforms.lag.value=lag;
    for(let i=0;i<forms.length;i++){
      const {body,paint,pose}=forms[i];
      const age=i*lag;
      const past=t-age;
      const a=past*tau/3+.47;
      const x=span*Math.sin(a),z=-.65*Math.cos(a);
      const arc=.5+.5*Math.sin(2*a-.78);
      const stage=field.z-age*.51;
      const pull=field.w*T.MathUtils.smoothstep(stage,0,.078);
      const boost=pull*(.57+.43*Math.sin(Math.min(Math.PI,stage*4.86)));
      const stride=pose(past,boost);
      body.position.set(x,.094+.087*Math.cos(2*stride)+vault*arc,z);
      if(i===0)home.copy(body.position);
      body.position.x=T.MathUtils.lerp(x,field.x*2.34,pull);
      const landing=.21+.45*vault+field.y*(1.11+.52*vault);
      body.position.y=T.MathUtils.lerp(body.position.y,Math.max(.06,landing),pull)+boost*.18;
      dir.set(span*Math.cos(a),0,.65*Math.sin(a)).normalize();
      body.rotation.order="YXZ";
      body.rotation.y=-Math.atan2(dir.z,dir.x);
      body.rotation.z=.076*Math.cos(stride)+boost*.192+.36*vault*Math.cos(2*a-.78);
      if (i===0){
        const tangent=u._Direction.value;
        tangent[0]=-dir.x;
        tangent[2]=dir.z;
        leap.value=boost;
        contact.position.x=body.position.x;
        contact.position.z=body.position.z;
        contact.rotation.z=-body.rotation.y;
        ribbon.uniforms.offset.value.copy(body.position).sub(home);
      }else{
        const energy=(1-i*.114)*T.MathUtils.smoothstep(body.position.distanceTo(forms[0].body.position),.034,.245);
        paint.uniforms.energy.value=energy*(i%2===0?.80:.53);
        body.visible=energy>.01 && u._Power.value>0;
      }
    }
  }
  return {
    controls,update,
    target:(point:T.Vector3,local:T.Vector2)=>{
      local.set(point.x/root.scale.x/2.34,((point.y-root.position.y)/root.scale.y-.21-.45*vault)/(1.11+.52*vault));
      return Math.abs(local.x)<1.19&&Math.abs(local.y)<1.05;
    },
    dispose(){
      root.removeFromParent();
      for(const {body,paint} of forms){
        body.geometry.dispose();
        if(paint!==material)paint.dispose();
      }
      quads.dispose();wisps.dispose();ripples.dispose();rings.dispose();
      trails.dispose();ribbon.dispose();aura.dispose();contact.geometry.dispose();
      delete data.showcaseBounds;
      delete data.showcaseDirection;
      delete data.showcasePoints;
    },
  };
}
