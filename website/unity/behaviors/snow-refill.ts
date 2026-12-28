import * as T from "three";
import { slider } from "./types";

// Only the brush-and-refill study has this snowfall. Read compression and
// its gradient from the live mask, so fresh tracks and older ones light alike.
export function snowfall(scene:T.Scene, surface:T.Mesh, mat:T.ShaderMaterial) {
  const original=mat.fragmentShader, vertex=mat.vertexShader;
  // The exported pass subtracts one whole unit at full pressure. Keep the
  // compacted sole above the ground and raise a narrow lip around its heel.
  mat.vertexShader=vertex.replace(
    "gl_Position=clip(position+normal*(_Displacement-textureLod(_MaskTex,uv,0.).r));", `
    float press=textureLod(_MaskTex,uv,0.).r;
    float rim=smoothstep(.02,.16,press)*(1.-smoothstep(.16,.4,press));
    float thickness=.034+.62*(1.-exp(-6.*max(0.,_Displacement)))+.064*_Displacement;
    gl_Position=clip(position+normal*thickness*(1.+.09*rim-.88*press));`);
  const time=mat.uniforms.snowTime={value:0};
  const sparkle=mat.uniforms.snowSparkle={value:.74};
  mat.uniforms._FloorColor.value.set([.26,.42,.66,1]);
  mat.uniforms._SnowColor.value.set([.92,.968,1,1]);
  mat.fragmentShader=original
    .replace("void main()", `
      uniform float snowTime,snowSparkle;
      float stamp(vec2 p){return textureLod(_MaskTex,p,0.).r;}
      void main()`)
    // Alpha is the coverage of each pigment, not a hole in the opaque ground.
    .replace("u_xlat3 = u_xlat1 * _SnowColor;", `
      vec4 powderTint=mix(vec4(1.),_SnowColor,_SnowColor.a);
      vec4 trackTint=mix(vec4(1.),_FloorColor,_FloorColor.a);
      u_xlat3 = u_xlat1 * powderTint;`)
    .replace("u_xlat1 * _FloorColor", "u_xlat1 * trackTint")
    .replace("SV_Target0 = u_xlat0;", `
      vec2 p=ds_TEXCOORD0;
      float depth=stamp(p);
      vec2 texel=vec2(.002,0.);
      vec2 tilt=vec2(stamp(p+texel)-stamp(p-texel),stamp(p+texel.yx)-stamp(p-texel.yx));
      float bank=dot(tilt,vec2(-.61,.34));
      float powder=texture(_FloorTex,p).r;
      float slope=.5+.5*cos(p.x*57.+4.*sin(p.y*13.)+powder*1.7);
      float drift=.51+.25*cos(31.*p.x+16.*p.y)+.24*slope;
      vec3 tint=mix(powderTint.rgb,trackTint.rgb,smoothstep(.0,.85,depth));
      vec3 c=mix(tint*vec3(.72,.81,.94),tint*vec3(1.09,1.025,.96),drift);
      c=mix(c,u_xlat0.rgb,.29)+vec3(.64,.74,.88)*bank;
      float lip=smoothstep(.012,.125,depth)*(1.-smoothstep(.125,.35,depth));
      c+=lip*vec3(.065,.079,.096);
      vec2 cell=floor(p*762.);
      float grain=fract(sin(dot(cell,vec2(17.11,37.51)))*1246.31);
      float pulse=.5+.5*sin(dot(cell,vec2(1.8,3.39))+snowTime*2.9);
      float glint=smoothstep(.97,1.,grain)*pow(pulse,5.)*(1.-depth);
      SV_Target0=vec4(c+vec3(.74,.88,1.)*snowSparkle*glint,u_xlat0.a);`);
  mat.needsUpdate=true;

  const bounds=new T.Box3().setFromObject(surface);
  const size=bounds.getSize(new T.Vector3());
  const span=Math.max(size.x,size.z);
  const geo=new T.BufferGeometry();
  const seeds=new Float32Array(2304*3);
  for(let i=0;i<seeds.length;i++)seeds[i]=T.MathUtils.euclideanModulo(Math.sin(i*93.27)*4369.19,1);
  geo.setAttribute("position",new T.BufferAttribute(seeds,3));
  const paint=new T.ShaderMaterial({
    uniforms:{time,fall:{value:.18}},
    transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time,fall;
      varying float opacity;
      void main(){
        float id=float(gl_VertexID);
        float seed=fract(id*.6127);
        float a=fract(position.y+time*(.11+.13*seed));
        vec3 p=vec3(position.x-.5,.21*(1.-a),position.z-.5);
        p.x+=.036*a+.009*sin(id+time*1.67);
        p.z+=.012*cos(id-time*1.23);
        vec4 eye=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp((.39+seed*seed*1.09)*length(modelMatrix[0].xyz)/max(.01,-eye.z),1.,10.);
        opacity=(.39+.52*seed)*smoothstep(0.,.14,a)*(1.-smoothstep(.90,1.,a));
        opacity*=smoothstep(0.,.09,fall)*step(fract(284.7*seed),min(1.,.2+fall*1.8));
      }`,
    fragmentShader:`
      varying float opacity;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(vec3(.95,.99,1.11),opacity*(1.-smoothstep(.18,.50,r)));
      }`,
  });
  const flakes=new T.Points(geo,paint);
  bounds.getCenter(flakes.position);
  flakes.position.y=bounds.max.y;
  flakes.scale.setScalar(span);
  flakes.layers.mask=surface.layers.mask;
  flakes.frustumCulled=false;
  flakes.userData.studyBackdrop=true;
  scene.add(flakes);
  return {
    control:slider("Crystal glints","雪晶闪光",sparkle.value,0,1.5,.01,v=>sparkle.value=v),
    update(t:number,rate:number){
      time.value=t;
      paint.uniforms.fall.value=rate;
      flakes.visible=rate>0;
    },
    dispose(){
      flakes.removeFromParent();geo.dispose();paint.dispose();
      mat.fragmentShader=original;
      mat.vertexShader=vertex;
      delete mat.uniforms.snowTime;
      delete mat.uniforms.snowSparkle;
      mat.needsUpdate=true;
    },
  };
}
