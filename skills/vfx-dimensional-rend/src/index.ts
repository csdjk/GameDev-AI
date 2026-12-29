import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";

export function createDemo(host: Host & { camera?: T.Camera; reflectionCube?: T.CubeTexture; reflectionSize?: number; reflectionLayers?: number }) {
  const fx = sequence({ scene: host.scene }, {
    duration: 3.4,
    view: [0.109, 0.052, 1],
    frame: [16.8, 13.6, 7.2],
    extent: 21,
    fields: ["bladeReach","bladeWidth","tilt","warp","splitGap","throwRange","shardCount"],
  });
  const slashGLSL = `
    const vec3 origin=vec3(0.,5.9,0.);
    const vec3 hot=vec3(8.9,9.6,10.3);
    const vec3 gold=vec3(2.76,1.03,.29);
    const vec3 blue=vec3(.06,.84,1.78);
    vec3 ice(){return .63*tint+vec3(.10,.44,.54);}
    float angleOfCut(){return tilt*tau/360.;}
    float tail(float a,float b,float x){return 1.-smoothstep(a,b,x);}
    float reach(){return bladeReach/7.62;}
    vec3 toWorld(vec3 v){v.xy=spin(angleOfCut())*v.xy;return v+origin;}
    float bladeTime(float u){return .301+.203*u;}
    float tip(){return sat((p-.301)/.203);}
    float tCut(vec2 q){return bladeTime(.5+.48*q.x/bladeReach);}
    float hitTime(vec2 q){
     float across=abs(q.y);
     return max(tCut(q),.398+.014*abs(q.x)+.027*across+.015*length(q)+.024*sin(3.*q.y+.32*q.x));
    }
    float distCut(vec2 q){return length(vec2(q.x/(1.46*reach()),q.y));}
    float breaksFree(float dist,vec4 roll){
     float limit=2.21+1.16*splitGap+.96*roll.z+1.54*roll.w;
     return tail(limit,limit+.53,dist);
    }
    float launch(float dist,vec4 roll){return .723+.023*dist+.127*roll.z;}
    vec3 trail(float u){return toWorld(vec3((2.*u-1.)*bladeReach,.073+.063*sin(5.*u),.12));}
    vec3 recoil(){
     // The impulse moves the fracture field locally. The user's orbit is untouched.
     float dt=max(0.,p-.722);
     return vec3(sin(dt*86.),-.55*sin(dt*113.),1.62*sin(dt*45.))*.157*exp(-dt*13.);
    }
  `;

  const xyz: number[] = [], facets: number[] = [], cuts: number[] = [];
  const pivots: number[] = [], variation: number[] = [];
  const footprint: number[] = [], hinges: number[] = [], masks: number[] = [];
  const highlights: number[] = [], streaks: number[] = [], seeds: number[] = [], uvs: number[] = [];
  let state = 0x53ab98;
  const random = () => ((state = Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  type V = T.Vector2;
  const vec = (x: number, y: number) => new T.Vector2(x, y);
  function splinter(points: V[], fleck = -1) {
    const mid = points.reduce((v, q) => v.add(q), vec(0,0)).multiplyScalar(1/points.length);
    const normals = points.map((a,i) => {
      const b = points[(i+1)%points.length];
      return vec(b.y-a.y, a.x-b.x).normalize();
    });
    const size = Math.min(...points.map((v,i) => Math.abs(normals[i].dot(v.clone().sub(mid)))));
    const near = fleck >= 0;
    const thickness = Math.min(.018 + .063*random(), size*.56);
    const bevel = Math.min(near ? .16 : .071, .012 / Math.max(.025,size));
    const s0 = random(), s1 = random(), s2 = random(), s3 = random();
    // A stationary front point and an inset generate a closed prism.
    function vertex(q: V, z: number, shrink: number, nx: number, ny: number, nz: number, d: number, kind: number) {
      xyz.push(q.x+(mid.x-q.x)*shrink,q.y+(mid.y-q.y)*shrink,(z-1)*thickness);
      facets.push(nx,ny,nz);
      cuts.push(d,kind);
      pivots.push(mid.x,mid.y,thickness,fleck);
      variation.push(s0,s1,s2,s3);
    }
    // Use the very same endpoints for the cavity and the corner caustics.
    if (!near) {
      points.forEach((a,i)=>{
        for (const v of [mid,a,points[(i+1)%points.length]]) {
          footprint.push(v.x,v.y,0);
          hinges.push(mid.x,mid.y,0,0);
          masks.push(s0,s1,s2,s3);
        }
      });
    }
    for (const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) {
      const q=points[0];
      highlights.push(q.x,q.y,0);
      streaks.push(mid.x,mid.y,thickness,fleck);
      seeds.push(s0,s1,s2,s3);
      uvs.push(u,v);
    }
    points.forEach((a,i) => {
      const b=points[(i+1)%points.length], n=normals[i];
      const d = Math.abs((a.x-mid.x)*n.x+(a.y-mid.y)*n.y);
      for (const sign of [1,-1]) {
        const l=sign>0?a:b, r=sign>0?b:a;
        vertex(mid,sign,0,0,0,sign,d,0);
        vertex(l,sign,bevel,0,0,sign,0,0);
        vertex(r,sign,bevel,0,0,sign,0,0);
        const k = sign*.39, nz=sign*bevel*d/(.61*thickness);
        vertex(l,sign,bevel,n.x,n.y,nz,1,1);
        vertex(l,k,0,n.x,n.y,nz,0,1);
        vertex(r,k,0,n.x,n.y,nz,0,1);
        vertex(l,sign,bevel,n.x,n.y,nz,1,1);
        vertex(r,k,0,n.x,n.y,nz,0,1);
        vertex(r,sign,bevel,n.x,n.y,nz,1,1);
      }
      vertex(a,.39,0,n.x,n.y,0,1,2);
      vertex(a,-.39,0,n.x,n.y,0,0,2);
      vertex(b,-.39,0,n.x,n.y,0,0,2);
      vertex(a,.39,0,n.x,n.y,0,1,2);
      vertex(b,-.39,0,n.x,n.y,0,0,2);
      vertex(b,.39,0,n.x,n.y,0,1,2);
    });
  }
  // Ragged radial cracks with secondary forks. Adjacent cells reuse
  // endpoints exactly. Test diagonals to avoid concave or flipped caps.
  const N = 26;
  const spokes = Array.from({length:N},(_,i) =>
    (i + (i%(N/2)===0 ? 0 : (random()-.5)*.73))*2*Math.PI/N);
  const rings = [.34,1.02,2.23,3.93,5.77,8.35,12.7,19].map((r,k) =>
    spokes.map((a,i) => {
      const phi=a + (i%(N/2)===0 ? .012 : .045)*(random()-.5)*2.;
      const len=r*(1+(random()-.5)*[.91,.8,.64,.49,.35,.32,.23,.15][k]);
      return vec(1.31*Math.cos(phi)*len-.43+.027*len,.92*Math.sin(phi)*len+.08);
    }));
  const area = (a:V,b:V,c:V) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  for (let i=0;i<N;i++) {
    const j=(i+1)%N;
    splinter([vec(-.43,.08),rings[0][i],rings[0][j]]);
    for (let k=1;k<rings.length;k++) {
      const a=rings[k-1][i],b=rings[k][i],c=rings[k][j],d=rings[k-1][j];
      const ac=area(a,b,c)>0 && area(c,d,a)>0;
      const bd=area(b,c,d)>0 && area(d,a,b)>0;
      if (ac && bd && random()>.49) splinter([a,b,c,d]);
      else if (ac && (!bd || random()>.5)) { splinter([a,b,c]);splinter([c,d,a]); }
      else { splinter([a,b,d]);splinter([b,c,d]); }
    }
  }
  // Secondary chips originate on the cut. Vary the aspect ratio instead
  // of scaling one tetrahedron, including occasional long needle shapes.
  for (let i=0;i<192;i++) {
    const x=(random()-.5)*11, y=(random()-.5)*1.29;
    const w=.045+.54*Math.pow(random(),3), h=w*(.09+.36*random());
    splinter([vec(x-w,y-h),vec(x+w,y-h*.31),vec(x-w*random(),y+h)],i);
  }
  const cavity = new T.BufferGeometry();
  const caustics = new T.BufferGeometry();
  cavity.setAttribute("position",new T.Float32BufferAttribute(footprint,3));
  cavity.setAttribute("pivot",new T.Float32BufferAttribute(hinges,4));
  cavity.setAttribute("dice",new T.Float32BufferAttribute(masks,4));
  caustics.setAttribute("position",new T.Float32BufferAttribute(highlights,3));
  caustics.setAttribute("pivot",new T.Float32BufferAttribute(streaks,4));
  caustics.setAttribute("dice",new T.Float32BufferAttribute(seeds,4));
  caustics.setAttribute("uv",new T.Float32BufferAttribute(uvs,2));
  const prisms = new T.BufferGeometry();
  for (const [name,values,stride] of [
    ["position",xyz,3], ["normal",facets,3], ["uv",cuts,2],
    ["pivot",pivots,4], ["dice",variation,4],
  ] as const) prisms.setAttribute(name,new T.Float32BufferAttribute(values,stride));

  const facetsGLSL = slashGLSL + `
    #ifdef IS_VERTEX
    attribute vec4 pivot, dice;
    #endif
    varying vec3 paneNormal,eyeLocal,relativePos;
    varying vec2 rayStep;
    varying vec4 fractureData,lightData;
    varying vec2 atRest;
    varying vec4 ndc;
    mat3 rotateAbout(vec3 n,float a) {
     float s=sin(a),c=cos(a);
     return mat3(c)+outerProduct(n,n)*(1.-c)+mat3(0.,n.z,-n.y,-n.z,0.,n.x,n.y,-n.x,0.)*s;
    }
    #ifndef IS_VERTEX
    uniform sampler2D transmissionSamplerMap;
    uniform samplerCube radiance;
    uniform samplerCube radialDepth;
    uniform vec2 clipPair;
    uniform float cubeSign;
    vec3 worldRay(vec3 v){return normalize(v*mat3(viewMatrix));}
    // Recover the distance to the surface hit from the probe. A second
    // direction from the displaced prism approximates local parallax.
    vec3 lookup(vec3 v) {
     vec3 ray=worldRay(v);
     vec3 d=ray;
     if(clipPair.x>0.) {
       float z=textureCube(radialDepth,ray).r;
       #ifdef USE_REVERSED_DEPTH_BUFFER
         z=1.-z;
       #endif
       float axial=clipPair.x*clipPair.y/max(clipPair.x,clipPair.y-z*(clipPair.y-clipPair.x));
       vec3 mag=abs(ray);
       float range=axial/max(max(mag.x,mag.y),mag.z);
       vec3 delta=relativePos-ray*dot(relativePos,ray);
       float inverse=1./max(range,1.24*length(relativePos));
       d=normalize(ray+delta*inverse);
     }
     d.x*=cubeSign;
     return textureCube(radiance,d).rgb;
    }
    // Secondary splinter cracks in the glass use the original, unbent
    // coordinates. That way they stay etched in the flying facets.
    float smallCracks(vec2 q,float scale){
     float r=max(.01,length(q));
     float phi=atan(q.y,q.x);
     float a=phi*scale;
     float ix=floor(a),seed1=hash(vec2(ix,scale));
     float shift=.17*grain2(q*4.1)+.022*grain2(q*39.);
     float rail=fract(a)-.12-.56*seed1-shift;
     float offset=abs(rail)*r/scale;
     float w=clamp(.45*fwidth(offset),.003,.021);
     float h=bell(offset,w);
     float endR=1.39+seed1*6.;
     float fork=abs(rail+.12*max(0.,r-.47*endR))*r/scale;
     return max(h,.47*bell(fork,w))*tail(.37*endR,endR,r);
    }
    vec3 prism(vec2 uv0,vec2 stepUv,float chromatic,vec3 direct){
     vec2 a=uv0+stepUv;
     vec2 e=stepUv*chromatic;
     vec2 border=min(a,1.-a)-abs(e);
     float visible=smoothstep(.003,.042,min(border.x,border.y));
     vec3 pass=vec3(texture2D(transmissionSamplerMap,clamp(a-e,.001,.999)).r,
                    texture2D(transmissionSamplerMap,clamp(a,.001,.999)).g,
                    texture2D(transmissionSamplerMap,clamp(a+e,.001,.999)).b);
     if(visible<1.)pass=mix(lookup(direct),pass,visible);
     return pass;
    }
    #endif
  `;
  const cutShadow = fx.layer(cavity, `
    vec2 home=pivot.xy*vec2(reach(),1.);
    float d=distCut(home);
    atRest=position.xy*vec2(reach(),1.);
    pos=toWorld(vec3(atRest,-.28*sign(modelViewMatrix[2].z)))+recoil();
    fractureData=vec4(breaksFree(d,dice),p-launch(d,dice),0.,dice.y);
    if(fractureData.x<.001)pos=origin;
  `, `
    float age=fractureData.y;
    float seedV=fractureData.w;
    // Only the fresh cut casts a shadow. The space between the flying
    // prisms opens back onto the scene as the impact subsides.
    float strike=bell(atRest.y,.17)*tail(.025,.25,age);
    float shade=bell(atRest.y,.62+seedV)*tail(.09,.64,age);
    col=gold*.38*strike+ice()*.008;
    opacity=fractureData.x*smoothstep(.003,.069,age)*(.43*shade+.12*seedV*tail(.03,.55,age));
  `, "glass", 1, facetsGLSL);
  const shards = fx.layer(prisms, `
 vec2 local=position.xy*vec2(reach(),1.);
 vec2 home=pivot.xy*vec2(reach(),1.);
 vec3 offset=vec3(local-home,position.z+pivot.z);
 float chip=step(-.5,pivot.w);
 float d=distCut(home),rim=tail(5.4,9.4,d);
 float elapsed=p-hitTime(home);
 float crack=smoothstep(-.006,.048,elapsed);
 float freePane=mix(breaksFree(d,dice),1.,chip);
 float delay=launch(d,dice)+.073*chip*dice.x;
 float age=max(.0,p-delay);
 float k=1.-exp(-age*7.4);
 float velocity=mix(.71,1.29,dice.w);
 float fly=(.52*k+.37*age)*velocity;
 float sink=smoothstep(1.92+.33*dice.y,2.87+.24*dice.z,p);
 float vanish=smoothstep(2.55,3.22,p);
 float detach=freePane*fly*(1.-sink);
 float size=(1.-sink*freePane)*(1.-vanish);
 vec2 heading=normalize(vec2(home.x*.59,home.y*1.62)+
       vec2(1.06*(dice.x-.4),1.26*(dice.y-.52))+.03);
 float depth=mix(.23,1.93,dice.y);
 vec3 speed=vec3(heading*(.34+.48*dice.z)+vec2(.086,.0),depth);
 speed.xy*=mix(1.,1.68,chip);
 float yaw=6.28*dice.w;
 vec3 axis=normalize(vec3(polar(yaw),dice.x-.5));
 float signT=sign(dice.y-.34);
 float snap=crack*(.041+.173*dice.w)*(.29+warp*.71)*rim;
 float tumble=(.51+.97*dice.x)*freePane*(fly*1.7+.47*age)*mix(1.,2.5,chip);
 mat3 rotation=rotateAbout(axis,signT*(snap+tumble+sink*freePane*3.3));
 vec3 hub=vec3(home,-pivot.z);
 hub.xy+=crack*heading*(.018+.022*dice.x)*splitGap*rim*(.36+.64*bladeWidth);
 hub.z+=snap*(.34+dice.y);
 hub+=speed*throwRange*detach;
 hub.xy+=heading*k*freePane*splitGap*(.36+.31*dice.z)*(1.-sink);
 hub.xy+=spin(-angleOfCut())*vec2(.02,-.56)*sq(age)*freePane*(1.-sink);
 hub=mix(hub,vec3(0.,0.,-.31),sink*freePane);
 hub.xy=spin(sink*freePane*.78)*hub.xy;

 vec3 localN=rotation*normalize(vec3(normal.x/reach(),normal.yz));
 paneNormal=vec3(spin(angleOfCut())*localN.xy,localN.z);
 pos=toWorld(hub+rotation*(offset*size))+recoil();
 atRest=local;
 // Transmission is sampled in camera space, with the actual prism
 // thickness determining the exit position for the refracted ray.
 vec3 cam=(modelViewMatrix*vec4(pos,1.)).xyz;
 float unit=length(modelViewMatrix[0].xyz);
 eyeLocal=-cam;
 relativePos=mat3(modelMatrix)*(pos-origin);
 vec3 n=normalize(normalMatrix*paneNormal);
 paneNormal=n;
 vec3 inc=normalize(cam);
 if(dot(inc,n)>0.)n=-n;
 float eta=1./(1.+.54*warp);
 vec3 through=refract(inc,n,eta);
 float path=(.57+32.6*pivot.z)*unit*(1.53+1.48*dice.y)*(1.-.58*k)/max(.29,-dot(n,through));
 ndc=projectionMatrix*vec4(cam,1.);
 vec4 exitPoint=projectionMatrix*vec4(cam+through*path,1.);
 rayStep=.5*(exitPoint.xy/max(.001,exitPoint.w)-ndc.xy/max(ndc.w,.001));
 fractureData=vec4(dice.x,dice.y,k*freePane,chip);
 lightData=vec4(freePane,rim,dice.w,vanish);
 if((chip>.5 && (pivot.w>=shardCount||age<=0.)) || size<.003)pos=origin;
`, `
 vec3 n=normalize(paneNormal);
 vec3 v=normalize(eyeLocal);
 if(dot(v,n)<0.)n=-n;
 float angle=clamp(abs(dot(v,n)),0.,1.);
 float a=p-hitTime(atRest);
 float travelled=fractureData.z;
 float chip=fractureData.w;
 float flex=lightData.y;
 float disc=fractureData.x;
 float move=lightData.x;
 float marked=fractureData.y;
 float fade=lightData.w;
 float crack=max(chip,smoothstep(-.006,.023,a));
 float strength=flex*crack*(1.-fade)*tail(7.3,12.,length(atRest));
 if(strength<.001)discard;
 vec2 screenUV=.5+.5*ndc.xy/ndc.w;
 float wall=step(.5,st.y);
 float dispersion=.048+.076*wall+.034*(1.-angle);
 vec3 through=prism(screenUV,rayStep*crack,dispersion,refract(-v,n,1./(1.+.54*warp)));
 vec3 reflected=reflect(-v,n);
 vec3 bounce=lookup(reflected);
 float fresnel=.052+.948*pow(1.-angle,5.);
 float diff=.39+.61*marked;
 float age=max(.0,p-.718);
 float flash=bell(a-.017,.074)+1.7*bell(age-.105,.081)*step(.718,p);
 float stress=tail(.72,1.35,p);
 float edge=bell(st.x,.002+.37*min(.038,fwidth(st.x)));
 float polish=pow(sat(.5+.5*dot(n,normalize(vec3(-.57,.37,.9)))),7.);
 float split=travelled+.17*lightData.x;
 vec3 silver=mix(ice(),vec3(.81,.94,1.17),marked);
 float exposure=.88+.46*split+.21*disc;
 // Three distinct paths through each facet keep colours separated at
 // grazing angles. Only a thin rim brightens where light is trapped.
 col=through*mix(vec3(.973,.998,1.),mix(vec3(.35,.77,1.),vec3(.96,.85,1.),disc),split*.39);
 float mirror=mix(.082,.36,clamp(split,0.,1.))*diff;
 col=mix(col,bounce*exposure,mix(mirror,1.,fresnel));
 col+=ice()*(.001+.006*polish)*split;
 if(wall>.5){
   float incidence=1.-angle;
   float band=smoothstep(.52,.83,fract(marked*5.+incidence*3.2));
   float ribs=.08+.34*band+.28*bell(st.x-.18,.081)+.31*bell(st.x-.92,.088);
   col=col*.78+(bounce*(.72+.56*incidence)+silver*.24)*ribs;
   col+=silver*(.047+.09*incidence+.73*bell(st.x-.02,.1))*ribs;
   if(st.y>1.5)col*=.18+.32*ribs;
 }else{
   col+=edge*(silver*.079+.11*bounce)*(.32+split);
   col+=silver*bell(st.x-.037,.004)*(.01+.035*split);
 }
 float vein=wall>.5?(.18+.082*st.x):edge;
 float intensity=.48+.52*sin(dot(atRest,vec2(1.76,1.29))+marked*7.6+p*4.3);
 col+=vein*silver*(.081+.92*flash+.11*stress)*diff*(.37+intensity);
 col+=vein*gold*bell(atRest.y,.28)*stress*(.66*flash+.26);
 // The hot line is etched into the sheet at contact. After release it
 // breaks apart with the facets, rather than sliding over them.
 float scar=atRest.y-.073-.063*sin(5.*(.5+.5*atRest.x/bladeReach));
 float heat=pulse(.656,.786,1.,1.45)*tail(.89,1.,abs(atRest.x)/bladeReach);
 float etch=bell(scar,.026*bladeWidth+.61*min(.04,fwidth(scar)));
 float coat=bell(scar,.33*bladeWidth);
 vec3 hotEdge=mix(gold,vec3(1.98,.33,.045),disc);
 col+=(hotEdge*(.26*coat+.52*vein*bell(scar,.72))+hot*etch*.51)*heat*(.47+marked);
 float hair=smallCracks(atRest+vec2(.43,-.08),8.12)+.86*smallCracks(atRest-vec2(3.67,.04),4.8)+.86*smallCracks(atRest+vec2(3.4,.0),4.26);
 col+=hair*silver*(.27+flash*.78)*(.32+diff)*(.25+.75*stress);
 col+=edge*silver*(.042+.19*intensity)*split;
 col*=1.-.86*fade;
 opacity=strength;
`, "solid", 1, facetsGLSL);
  const original = shards.material;
  const crystal = new T.MeshPhysicalMaterial({ transmission:1, depthWrite:true, side:T.FrontSide });
  crystal.blending=T.CustomBlending;
  crystal.blendSrc=T.SrcAlphaFactor;
  crystal.blendDst=T.OneMinusSrcAlphaFactor;
  crystal.userData.previewDeformation=true;
  crystal.customProgramCacheKey=()=>"vfx-dimensional-rend/prism";

  const optical = {
    radiance: { value: host.reflectionCube ?? null as T.CubeTexture | null },
    radialDepth: { value: null as T.CubeDepthTexture | null },
    clipPair: { value: new T.Vector2() },
    cubeSign: { value: host.reflectionCube && !host.reflectionCube.isRenderTargetTexture ? -1 : 1 }
  };
  const size = Math.max(64, Math.min(512, Math.round(host.reflectionSize || 192)));
  const probeOrigin = new T.Vector3();
  let target: T.WebGLCubeRenderTarget | undefined;
  let probe: T.CubeCamera | undefined;
  const group = shards.parent!;
  const hidden: T.Object3D[] = [];
  group.userData.rendFragments = true;
  const omit = (obj: T.Object3D) => {
    if (obj.visible && (obj.userData.rendFragments || (obj as T.Object3D & {isReflector?:boolean}).isReflector)) {
      hidden.push(obj);
      obj.visible=false;
    }
  };
  const release = () => {
    target?.dispose();
    target=undefined;
    probe=undefined;
    optical.radiance.value=null;
    optical.radialDepth.value=null;
  };
  crystal.addEventListener("dispose",release);
  shards.onBeforeRender = (renderer, scene, camera) => {
    const previous = renderer.getRenderTarget();
    if (host.reflectionCube || scene.overrideMaterial || camera.parent?.type==="CubeCamera" ||
        (host.camera && camera!==host.camera) || (previous as T.WebGLCubeRenderTarget | null)?.isWebGLCubeRenderTarget) return;
    const scale = Math.max(.0001,shards.matrixWorld.getMaxScaleOnAxis());
    const near = .06*scale;
    const far = Math.max(180*scale,(camera as T.PerspectiveCamera).far || 0);
    if (!probe) {
      const depth = new T.CubeDepthTexture(size);
      target = new T.WebGLCubeRenderTarget(size,{
        type: renderer.extensions.has("EXT_color_buffer_float") ? T.HalfFloatType : T.UnsignedByteType,
        generateMipmaps:false, minFilter:T.LinearFilter,
        // r187 accepts cube depth attachments, its declaration still expects a 2D image.
        depthTexture:depth as unknown as T.DepthTexture
      });
      probe = new T.CubeCamera(near,far,target);
      optical.radiance.value=target.texture;
      optical.radialDepth.value=depth;
    }
    for (const child of probe.children) {
      const face = child as T.PerspectiveCamera;
      if (face.near!==near || face.far!==far) {
        face.near=near;
        face.far=far;
        face.updateProjectionMatrix();
      }
      face.layers.mask=host.reflectionLayers ?? camera.layers.mask;
    }
    probe.position.copy(probeOrigin.set(0,5.9,0).applyMatrix4(shards.matrixWorld));
    optical.clipPair.value.set(near,far);
    const face=renderer.getActiveCubeFace(), mip=renderer.getActiveMipmapLevel();
    const xr=renderer.xr.enabled, reset=renderer.info.autoReset;
    const clear=renderer.autoClear, color=renderer.autoClearColor;
    const depth=renderer.autoClearDepth, stencil=renderer.autoClearStencil;
    const shadows=renderer.shadowMap, update=shadows.autoUpdate, needs=shadows.needsUpdate;
    try {
      // The gallery reflector is a mesh with a delegated planar pass.
      const floor=scene.userData.studioBackdrop?.[0] as T.Object3D | undefined;
      if (floor?.visible) { hidden.push(floor); floor.visible=false; }
      scene.traverseVisible(omit);
      renderer.info.autoReset=false;
      renderer.autoClear=renderer.autoClearColor=renderer.autoClearDepth=renderer.autoClearStencil=true;
      shadows.autoUpdate=shadows.needsUpdate=false;
      probe.update(renderer,scene);
    } finally {
      if (renderer.getRenderTarget()!==previous || renderer.getActiveCubeFace()!==face ||
          renderer.getActiveMipmapLevel()!==mip) renderer.setRenderTarget(previous,face,mip);
      renderer.xr.enabled=xr;
      renderer.info.autoReset=reset;
      renderer.autoClear=clear;
      renderer.autoClearColor=color;
      renderer.autoClearDepth=depth;
      renderer.autoClearStencil=stencil;
      shadows.autoUpdate=update;
      shadows.needsUpdate=needs;
      for (const mesh of hidden) mesh.visible=true;
      hidden.length=0;
    }
  };
  crystal.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,original.uniforms,optical);
    shader.vertexShader=original.vertexShader;
    shader.fragmentShader=original.fragmentShader;
  };
  (shards as T.Mesh).material=crystal;
  original.dispose();
  const stars=fx.layer(caustics, `
 vec2 local=position.xy*vec2(reach(),1.);
 vec2 home=pivot.xy*vec2(reach(),1.);
 vec3 offset=vec3(local-home,position.z+pivot.z);
 float chip=step(-.5,pivot.w);
 float d=distCut(home),rim=tail(5.4,9.4,d);
 float elapsed=p-hitTime(home);
 float crack=smoothstep(-.006,.048,elapsed);
 float freePane=mix(breaksFree(d,dice),1.,chip);
 float delay=launch(d,dice)+.073*chip*dice.x;
 float age=max(.0,p-delay);
 float k=1.-exp(-age*7.4);
 float velocity=mix(.71,1.29,dice.w);
 float fly=(.52*k+.37*age)*velocity;
 float sink=smoothstep(1.92+.33*dice.y,2.87+.24*dice.z,p);
 float vanish=smoothstep(2.55,3.22,p);
 float detach=freePane*fly*(1.-sink);
 float size=(1.-sink*freePane)*(1.-vanish);
 vec2 heading=normalize(vec2(home.x*.59,home.y*1.62)+
       vec2(1.06*(dice.x-.4),1.26*(dice.y-.52))+.03);
 float depth=mix(.23,1.93,dice.y);
 vec3 speed=vec3(heading*(.34+.48*dice.z)+vec2(.086,.0),depth);
 speed.xy*=mix(1.,1.68,chip);
 float yaw=6.28*dice.w;
 vec3 axis=normalize(vec3(polar(yaw),dice.x-.5));
 float signT=sign(dice.y-.34);
 float snap=crack*(.041+.173*dice.w)*(.29+warp*.71)*rim;
 float tumble=(.51+.97*dice.x)*freePane*(fly*1.7+.47*age)*mix(1.,2.5,chip);
 mat3 rotation=rotateAbout(axis,signT*(snap+tumble+sink*freePane*3.3));
 vec3 hub=vec3(home,-pivot.z);
 hub.xy+=crack*heading*(.018+.022*dice.x)*splitGap*rim*(.36+.64*bladeWidth);
 hub.z+=snap*(.34+dice.y);
 hub+=speed*throwRange*detach;
 hub.xy+=heading*k*freePane*splitGap*(.36+.31*dice.z)*(1.-sink);
 hub.xy+=spin(-angleOfCut())*vec2(.02,-.56)*sq(age)*freePane*(1.-sink);
 hub=mix(hub,vec3(0.,0.,-.31),sink*freePane);
 hub.xy=spin(sink*freePane*.78)*hub.xy;

    pos=toWorld(hub+rotation*(offset*size))+recoil();
    float sparkle=bell(p-(.56+1.94*dice.z+.21*dice.x),.063+.064*dice.w);
    float dust=bell(age-.24*dice.y,.035)*step(.01,age);
    float glimmer=(sparkle+crack*dust*.39)*rim*(1.-sink)*freePane;
    float radius=(.14+.81*pow(dice.w,5.))*glimmer*mix(1.,.76,chip);
    vec2 q=uv*2.-1.;
    pos+=vec3(q*radius,.011)*mat3(modelViewMatrix)/max(.0001,length(modelViewMatrix[0].xyz));
    fractureData=vec4(glimmer,dice.y,dice.z,dice.w);
    if(radius<.011 || (chip>.5 && (pivot.w>=shardCount || age<=0.)))pos=origin;
 `, `
    vec2 q=st*2.-1.;
    vec2 a=spin(.31+fractureData.z*.89)*q;
    float light=glint(a)+glint(spin(.79)*a*2.21)*.46;
    vec3 accent=mix(ice(),gold,smoothstep(.46,.8,fractureData.y));
    col=light*hot*(.77+fractureData.w*.8)+accent*(bell(length(q),.43)*.49+bell(length(q),.146));
    opacity=fractureData.x*tail(.49,1.,length(q));
  `, "glow", 1, facetsGLSL);
  const slash = fx.strip(1, 128, `
    float u=uv.x;
     float v=uv.y-.5;
     float k=sin(3.1415926*u);
     float y=-.17*k*sin(7.*max(.0,p-.3));
     pos=trail(u)+vec3(spin(angleOfCut())*vec2(0.,(v*2.23*bladeWidth+y)*(.12+.88*k)),.19)+recoil();
  `, `
    float u=st.x,v=st.y-.5,a=p-bladeTime(u);
     if(a<-.004)discard;
     float n=fbm(vec2(2.78*u-1.43*a,v*11.));
     float x=v+.012*(n-.46);
     float t=grain2(vec2(7.31*u-3.2*a,v*133.));
     float w=max(.011,.48*fwidth(x));
     vec3 core=hot*bell(x,w)+gold*bell(x,.068)+vec3(1.26,.13,.018)*bell(x,.24);
     vec3 jet=ice()*(.55+t)*bell(x+.11,.137)*smoothstep(.34,.71,n+.23*t);
     col=core*(.91+.46*t)+jet*1.32+hot*.37*bell(x-.054,.003+.43*w);
     opacity=(.83*tail(.04,.235,a)+.62*tail(.52,.96,p))*tail(.0,.012,-a)*smoothstep(.0,.16,min(u,1.-u));
  `, "glow", 1, slashGLSL);
  const tipFlash = fx.flare(`
    pos=trail(tip())+vec3(0.,0.,.37);
     radius=vec2(1.)*(.13+1.05*pulse(.03,.27,.39,.59)+2.8*pulse(.286,.355,.503,.528));

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    vec2 g=spin(-angleOfCut())*q;
     col=hot*(1.35*glint(g)+.62*glint(spin(1.)*g*1.7))+gold*(bell(r,.168)+.62*bell(r,.39));
     opacity=pulse(.03,.23,.491,.589);
  `, 1, slashGLSL);
  const shock = fx.flare(`
    pos=origin+vec3(-.25,.0,.77)+recoil();
     radius=vec2(9.7);

    radius/=max(.0001,length(modelViewMatrix[0].xyz));
  `, `
    vec2 g=spin(-angleOfCut())*q;
     col=hot*(bell(g.y,.0045)*bell(g.x,.52)+.84*glint(g*1.37));
     col+=gold*(.88*bell(r,.19)+.54*bell(g.y,.043)*bell(g.x,.46));
     col+=ice()*(.59*bell(r,.68)+bell(g.x,.025)*bell(g.y,.36));
     opacity=bell(p-.741,.032)+.31*bell(p-.419,.042);
  `, 1, slashGLSL);
  const sparks = fx.strip(360, 2, `
    float a=max(0.,p-.721-seed.x*.14);
     float u=seed.z;
     float stepOut=1.-exp(-a*5.8);
     float size=.023+.33*sq(seed.y);
     vec3 dir=normalize(vec3(polar(id*2.4),.5+seed.y));
     vec3 base=trail(.18+.64*u);
     vec3 motion=dir*(.45+throwRange*(.31+1.2*seed.x))*stepOut*1.46;
     pos=base+motion*(1.-uv.x*size*exp(-4.8*a));
     pos.xy+=vec2(-dir.y,dir.x)*(.014+.036*seed.y)*(uv.y-.5);
     pos.y-=.72*a*a;
     pos.z+=.15;
  `, `
    float a=p-.721-seed.x*.14;
     col=mix(gold,hot,seed.z)*.96;
     opacity=smoothstep(.0,.026,a)*tail(.071,.43+.66*seed.z,a)*bell(st.y-.5,.35)*tail(.0,1.,st.x);
  `, "glow", 1, slashGLSL);
  const ejecta = fx.strip(816, 2, `
    float age=max(0.,p-.744-.173*hash(vec2(id,1.)));
     float mode=step(.83,hash(vec2(id,8.)));
     float rate=(.34+1.11*seed.x)*(1.-exp(-age*6.9));
     float v=sign(.5-seed.z);
     vec2 drift=polar(1.42+.95*sin(17.24*id))*v;
     vec2 side=vec2(-drift.y,drift.x);
     float len=(.028+.42*mode)*(.12+exp(-age*7.2))*uv.x;
     vec3 motion=vec3(drift*throwRange,1.1+seed.z*2.81)*rate;
     vec2 jitter=side*(uv.y-.5)*(.012+.034*sq(seed.z))*(1.-.65*mode);
     pos=trail(.12+.76*seed.y)+vec3(spin(angleOfCut())*(motion.xy*(1.-len)+jitter),motion.z+.23);
     pos.y-=age*age*.82;
  `, `
    float age=p-.744-.173*hash(vec2(id,1.));
     float glitter=.5+.5*sin(17.*age+55.*seed.z);
     float ray=step(.83,hash(vec2(id,8.)));
     vec3 shine=mix(gold,ice(),step(.49,seed.z));
     col=shine*(.48+glitter)+hot*.33*pow(glitter,5.);
     opacity=bell(st.y-.5,.28)*bell(st.x-.41,.47)*smoothstep(.0,.058,age)*tail(.21,.92+.42*seed.z,age);
     opacity*=mix(.65,.91*tail(.08,.39,age),ray);
  `, "glow", 1, slashGLSL);
  const demo = fx.finish();
  const step = demo.update;
  demo.update = (seconds: number) => {
    const time = seconds % demo.timeline.duration;
    seconds -= Math.max(0, Math.min(.056, time - .645, .757 - time));
    shards.visible = time > .385 && time < 3.22;
    stars.visible = time > .41 && time < 3.1;
    cutShadow.visible = time > .72 && time < 1.7;
    slash.visible = time > .295 && time < .91;
    tipFlash.visible = time > .025 && time < .595;
    shock.visible = time > .28 && time < .91;
    sparks.visible = time > .72 && time < 2.02;
    ejecta.visible = time > .74 && time < 2.27;
    return step(seconds);
  };
  const framing = new T.Box3().setFromCenterAndSize(
    new T.Vector3(0, 5.9, 0), new T.Vector3(16.8, 13.6, 7.2),
  );
  const motion = framing.clone().expandByScalar(21);
  const layout = { kind: "floating" as const, motion, framing };
  return { ...demo, layout };
}
