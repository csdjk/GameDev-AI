import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { seededRandom } from "../seeded-random";
import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import type { UrpEntry } from "./catalog";
import { shaderLibrary, type Controls } from "./surfaces";

/** Each column is a vertex, bone or piece; two texture rows interpolate a baked pose. */
export function texturedAnimation(item: UrpEntry, u: Controls) {
  const vat = item.kernel === "vat",
    soft = vat ? item.variant === 1 : [2, 3].includes(item.variant);
  const flat = !vat && item.variant < 3,
    rigid = vat && !soft;
  const geo = rigid
    ? new T.BoxGeometry(0.32, 0.35, 0.34).toNonIndexed()
    : new T.PlaneGeometry(1.7, 1.55, 26, 15).toNonIndexed();
  const base = geo.getAttribute("position"),
    positions: number[] = [],
    lookup: number[] = [],
    pivots: number[] = [],
    packedUV: number[] = [];
  const pieces = rigid ? 30 : 1,
    columns = rigid ? pieces : soft ? base.count : 4,
    frames = 48;
  for (let i = 0; i < pieces; i++) {
    const pivot = rigid
      ? new T.Vector3(
          ((i % 6) - 2.5) * 0.323,
          (Math.floor(i / 6) - 2) * 0.355,
          0,
        )
      : new T.Vector3();
    for (let j = 0; j < base.count; j++) {
      const v = new T.Vector3().fromBufferAttribute(base, j);
      if (rigid) v.add(pivot);
      else if (!flat) v.z += 0.24 * Math.cos(v.x * 3) * (1 - Math.abs(v.y));
      positions.push(v.x, v.y, v.z);
      pivots.push((pivot.x + 1) / 2, (pivot.y + 1) / 2, (pivot.z + 1) / 2);
      packedUV.push(-pivot.x, pivot.y, 1 - pivot.z);
      lookup.push(
        rigid ? i : soft ? j : T.MathUtils.clamp((v.x + 0.85) / 1.7, 0, 1) * 3,
      );
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("channel", new T.Float32BufferAttribute(lookup, 1));
  geometry.setAttribute("pivotColor", new T.Float32BufferAttribute(pivots, 3));
  geometry.setAttribute("pivotUV", new T.Float32BufferAttribute(packedUV, 3));
  geometry.computeVertexNormals();
  const offsets = new Float32Array(columns * frames * 4),
    rotations = new Float32Array(offsets.length);
  const q = new T.Quaternion(),
    axis = new T.Vector3();
  for (let f = 0; f < frames; f++)
    for (let j = 0; j < columns; j++) {
      const wave = (f / frames) * Math.PI * 2,
        phase = (1 - Math.cos(wave)) * 0.5,
        k = (f * columns + j) * 4;
      q.identity();
      if (rigid) {
        const dx = (j % 6) - 2.5,
          dy = Math.floor(j / 6) - 2;
        offsets.set(
          [
            dx * 0.165 * phase,
            phase * (0.36 + dy * 0.15 + Math.sin(j * 8.5) * 0.24),
            Math.sin(j * 21.2) * phase * 0.5,
            0,
          ],
          k,
        );
        axis.set(Math.cos(j * 1.7), Math.sin(j * 0.7), 0.9).normalize();
        q.setFromAxisAngle(axis, phase * (1.7 + Math.sin(j) * 0.9));
      } else if (soft) {
        const x = positions[j * 3],
          y = positions[j * 3 + 1];
        offsets.set(
          [
            0,
            Math.sin(wave + x * 3.2) * (0.12 + 0.17 * (x + 0.85)),
            flat ? 0 : Math.cos(wave + y * 4 + x) * 0.27,
            0,
          ],
          k,
        );
      } else {
        const pivotX = (j - 1.5) * 0.43;
        axis
          .set(flat ? 0 : 0.23 * Math.sin(wave + j), flat ? 0 : 0.35, 1)
          .normalize();
        q.setFromAxisAngle(axis, Math.sin(wave + j * 0.72) * 0.48);
        const pivot = new T.Vector3(pivotX, 0, 0);
        const offset = pivot.clone().sub(pivot.clone().applyQuaternion(q));
        offsets.set([offset.x, offset.y, offset.z, 0], k);
      }
      const components = q.toArray();
      if (rigid && item.variant === 3) {
        let largest = 0;
        for (let c = 1; c < 4; c++)
          if (Math.abs(components[c]) > Math.abs(components[largest]))
            largest = c;
        const sign = Math.sign(components[largest]) || 1;
        rotations.set(
          [
            ...components.filter((_, c) => c !== largest).map((v) => v * sign),
            largest,
          ],
          k,
        );
      } else rotations.set(components, k);
    }
  const makeTexture = (data: Float32Array) => {
    const t = new T.DataTexture(
      data,
      columns,
      frames,
      T.RGBAFormat,
      T.FloatType,
    );
    t.needsUpdate = true;
    t.magFilter = t.minFilter = T.NearestFilter;
    return t;
  };
  const poses = makeTexture(offsets),
    rotationMap = makeTexture(rotations);
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      ...u,
      poses: { value: poses },
      rotations: { value: rotationMap },
    },
    vertexShader: `
   attribute float channel;attribute vec3 pivotColor,pivotUV;
   uniform sampler2D poses,rotations;uniform float amount,clock;
   varying vec3 n,p;
   vec3 rotateQ(vec3 v,vec4 q){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
   vec4 decode(vec4 value){
     ${
       rigid && item.variant === 3
         ? `float missed=sqrt(max(0.,1.-dot(value.xyz,value.xyz)));
       int c=int(value.w+.5);
       if(c==0)return vec4(missed,value.xyz);
       if(c==1)return vec4(value.x,missed,value.yz);
       if(c==2)return vec4(value.xy,missed,value.z);
       return vec4(value.xyz,missed);`
         : "return value;"
     }
   }
   void samplePose(float column,vec3 center,out vec3 v,out vec3 norm){
     float row=fract(clock*.28)*${frames}.;
     vec2 first=vec2((column+.5)/${columns}.,(floor(row)+.5)/${frames}.);
     vec2 next=vec2(first.x,(mod(floor(row)+1.,${frames}.)+.5)/${frames}.);
     vec3 translation=mix(texture2D(poses,first).xyz,texture2D(poses,next).xyz,fract(row));
     vec4 a=decode(texture2D(rotations,first)),b=decode(texture2D(rotations,next));
     if(dot(a,b)<0.)b=-b;
     vec4 rotation=normalize(mix(vec4(0.,0.,0.,1.),normalize(mix(a,b,fract(row))),amount));
     v=rotateQ(position-center,rotation)+center+translation*amount;norm=rotateQ(normal,rotation);
   }
   void main(){
     vec3 center=${rigid && item.variant === 2 ? "vec3(-pivotUV.x,pivotUV.y,1.-pivotUV.z)" : "pivotColor*2.-1."};
     vec3 v,n0;samplePose(floor(channel),center,v,n0);
     ${!rigid && !soft ? `vec3 v1,n1;samplePose(min(floor(channel)+1.,3.),center,v1,n1);v=mix(v,v1,fract(channel));n0=mix(n0,n1,fract(channel));` : ""}
     n=normalize(n0);p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);
   }`,
    fragmentShader: `uniform float stripeDensity,surfaceLight;varying vec3 n,p;void main(){float band=.5+.5*sin((p.x*18.+p.y*5.)*stripeDensity);
     vec3 c=mix(vec3(.055,.34,.38),vec3(.82,.49,.18),smoothstep(.45,.7,band));
     gl_FragColor=vec4(c*surfaceLight*(.4+.7*abs(dot(normalize(n),normalize(vec3(-.3,.7,.6))))),1.);}`,
  });
  geo.dispose();
  return {
    object: new T.Mesh(geometry, mat),
    dispose: () => {
      poses.dispose();
      rotationMap.dispose();
    },
  };
}

export function fur(item: UrpEntry, u: Controls) {
  const mesh = new T.SphereGeometry(0.69, 48, 36),
    group = new T.Group(),
    layers = 22;
  // Composite from roots to tips over an opaque undercoat. Depth writes
  // keep the far side of a fold from showing through the near side.
  const shader = (inst: boolean, base = false) => {
    const material = new T.ShaderMaterial({
      uniforms: { ...u, layer: { value: 0 } },
      side: T.DoubleSide,
      transparent: !base,
      forceSinglePass: true,
      vertexShader: /* glsl */ `
        uniform float amount,clock,layer,furSag,furSway,furSheen,furComb,furPattern;
        uniform vec3 sampleTint;
        attribute float foldOcclusion;
        attribute vec3 furRoot,furNormal;
        ${base ? "varying float fabric;" : ""}
        varying vec2 tc;
        varying float height;
        varying vec3 coat;
        void main(){
          height=${inst ? `float(gl_InstanceID+1)/${layers}.` : "layer"};
          tc=uv;
          vec3 N=normalize(mat3(modelMatrix)*normal);
          vec3 world=(modelMatrix*vec4(position,1.)).xyz;
          // Pigment and grooming stay attached to the original cloth fibers.
          bool draped=dot(furNormal,furNormal)>0.;
          ${base ? "fabric=draped ? 1. : 0.;" : ""}
          vec3 root=draped ? furRoot : position;
          float tuft=sin(13.*root.y+1.6*sin(5.*root.x+root.z*2.)+.7*sin(9.*root.z));
          float sway=sin(clock*1.6+root.y*3.4+tuft*.3);
          float curl=sin(16.*root.x+tuft+7.*root.z);
          // A shared nap follows the surface. Tightly folded fabric compresses
          // the pile, while the exposed tips sweep further than the roots.
          float wave=sin(19.*uv.x+8.*uv.y+.72*curl);
          float reach=(.022+.215*amount)*(.98+.08*wave+.06*tuft)*(1.-.46*foldOcclusion);
          vec3 groom=mat3(modelMatrix)*vec3(.56+.32*wave,-.18+.16*tuft,.86+.22*curl);
          vec3 force=furComb*groom+vec3(.14*furSway*sway,-.52*furSag,0.);
          vec3 bend=force-N*dot(force,N);
          vec3 shaft=normalize(N+(.32+.84*height)*bend);
          vec3 P=world+reach*height*shaft;
          vec3 V=normalize(cameraPosition-P), L=normalize(vec3(-.88,.58,-.28));
          vec3 T=normalize(N+(.32+1.68*height)*bend);
          float facing=clamp(abs(dot(N,V)),0.,1.);
          float wrap=smoothstep(-.42,1.,dot(N,L));
          float streak=dot(T,normalize(V+L));
          float glint=pow(max(0.,1.-streak*streak),4.);
          float rim=pow(1.-facing,3.);
          float stripe=smoothstep(-.97,-.08,tuft+.17*curl);
          vec3 pigment=mix(vec3(.083,.023,.014),vec3(.84,.243,.037),stripe);
          float bib=smoothstep(.52,.88,(draped ? furNormal.z : normal.z)-.54*(root.y-.86)+tuft*.075);
          pigment=mix(pigment,vec3(1.,.795,.51),bib);
          pigment=sampleTint*mix(vec3(1.),pigment,furPattern);
          vec3 bounce=vec3(.145,.15,.195)+vec3(.93,.845,.725)*wrap;
          vec3 fiber=mix(sqrt(pigment),vec3(1.),.38);
          coat=pigment*bounce + fiber*furSheen*height*
            (.32*glint*(.18+.82*wrap)+vec3(.38,.43,.51)*rim*(.4+.6*wrap));
          coat*=exp(-2.2*foldOcclusion);
          gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform float furDensity,furTaper,furOcclusion,furClump;
        ${base ? "varying float fabric;" : ""}
        varying vec2 tc;
        varying float height;
        varying vec3 coat;
        // A jittered centre, length and tint are constant along each strand.
        vec3 strandSeed(vec2 cell){
          vec3 q=fract(cell.xyx*vec3(.1031,.1030,.0973));
          q+=dot(q,q.yxz+33.33);
          return fract((q.xxy+q.yxx)*q.zyx);
        }
        void main(){
          ${base ? `
          vec3 dye=coat*(1.-.68*furOcclusion);
          if(!gl_FrontFacing && fabric>.5){
            // Lifting the hem exposes the woven backing under the pile.
            vec2 yarn=tc*vec2(194.,182.);
            vec2 contrast=1.-smoothstep(vec2(.22),vec2(.65),fwidth(yarn));
            vec2 thread=cos(yarn*6.2831853)*contrast;
            float over=sin(yarn.x*3.14159)*sin(yarn.y*3.14159);
            dye*=1.14+.23*mix(thread.x,thread.y,.5+.5*over)+.07*over*min(contrast.x,contrast.y);
          }
          gl_FragColor=vec4(dye,1.);` : `
          // Coarse locks and individual hairs share the same UV field on
          // every shell. The roots stay fixed as the tips converge.
          vec2 p=tc*6.2831853;
          vec2 warp=sin(p.yx*vec2(8.,11.)+sin(p*5.));
          vec2 locks=sin(p*vec2(35.,27.)+3.*warp+2.*sin(p.yx*17.));
          float tuft=.5+.25*(locks.x+locks.y);
          vec2 cells=round(vec2(325.,309.)*sqrt(furDensity));
          vec2 grid=tc*cells+.9*warp+.65*height*furClump*locks;
          vec3 seed=strandSeed(mod(floor(grid),cells));
          vec2 d=fract(grid)-.5-.65*(seed.xy-.5);
          // Leave a few long fibers visible through the tip fade on shell 22.
          float lengthScale=(.53+.57*seed.z)*(1.-.26*furClump*tuft);
          float t=height/lengthScale;
          float radius=.51*(1.-furTaper*t*t);
          float aa=clamp(.48*max(fwidth(grid.x),fwidth(grid.y)),.055,.31);
          float coverage=(1.-smoothstep(radius-aa,radius+aa,length(d)))
            *(1.-smoothstep(.88,1.,t));
          if(coverage<.04)discard;
          float ao=1.-.9*furOcclusion*(1.-smoothstep(0.,.92,height));
          float tone=(.89+.21*seed.x+.08*seed.y)*(1.+.35*furClump*(.5-tuft));
          gl_FragColor=vec4(coat*ao*tone,coverage);`}
        }`,
    });
    Object.assign(material.defaultAttributeValues, { foldOcclusion: [0], furRoot: [0,0,0], furNormal: [0,0,0] });
    return material;
  };
  group.add(new T.Mesh(mesh, shader(false, true)));
  if (item.variant === 1) {
    group.add(new T.InstancedMesh(mesh, shader(true), layers));
  } else {
    for (let i = 1; i <= layers; i++) {
      const mat = shader(false);
      mat.uniforms.layer.value = i / layers;
      const shell = new T.Mesh(mesh, mat);
      shell.renderOrder = i;
      group.add(shell);
    }
  }
  return group;
}

/** Pack 32 density and distance slices in an 8 by 4 RG atlas for WebGL2. */
function bakeCloudDensity() {
  const size = 32,
    cols = 8,
    width = size * cols,
    height = size * 4,
    pixels = new Uint8Array(width * height * 4);
  const noise = (x: number, y: number, z: number) => {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      iz = Math.floor(z);
    const smooth = (v: number) => v * v * (3 - 2 * v);
    const fx = smooth(x - ix),
      fy = smooth(y - iy),
      fz = smooth(z - iz);
    let value = 0;
    for (let dz = 0; dz < 2; dz++)
      for (let dy = 0; dy < 2; dy++)
        for (let dx = 0; dx < 2; dx++) {
          let h =
            Math.imul(ix + dx, 374761393) +
            Math.imul(iy + dy, 668265263) +
            Math.imul(iz + dz, 69069);
          h = Math.imul(h ^ (h >>> 13), 1274126177);
          value +=
            ((h >>> 0) / 4294967296) *
            (dx ? fx : 1 - fx) *
            (dy ? fy : 1 - fy) *
            (dz ? fz : 1 - fz);
        }
    return value;
  };
  for (let z = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const nx = (x / (size - 1)) * 2 - 1,
          ny = (y / (size - 1)) * 2 - 1,
          nz = (z / (size - 1)) * 2 - 1;
        const f =
          0.6 * noise(nx * 3, ny * 2.6, nz * 3) +
          0.28 * noise(nx * 6 + 8, ny * 5, nz * 6) +
          0.12 * noise(nx * 12, ny * 11 + 7, nz * 12);
        const distance = Math.hypot(nx, ny, nz) - 0.8 + (f - 0.5) * 0.52;
        const ix = (z % cols) * size + x,
          iy = Math.floor(z / cols) * size + y,
          offset = (iy * width + ix) * 4;
        pixels[offset] = Math.round(
          255 * T.MathUtils.clamp(0.5 + distance * 0.5, 0, 1),
        );
        pixels[offset + 1] = Math.round(
          255 * T.MathUtils.clamp(-distance * 1.5, 0, 1),
        );
        pixels[offset + 3] = 255;
      }
  const texture = new T.DataTexture(pixels, width, height, T.RGBAFormat);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function cloud(item: UrpEntry, u: Controls) {
  if (item.kernel === "volume") {
    const geometry = new T.BoxGeometry(2.2, 1.44, 1.65);
    const baked = item.variant !== 0;
    if (baked) u.dataMap.value = bakeCloudDensity();
    const mat = new T.ShaderMaterial({
      uniforms: u,
      side: T.FrontSide,
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec3 local,eye;
        void main(){
          eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
          local=position;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `uniform sampler2D dataMap;uniform float clock,amount,scatterGain,cloudCurl;varying vec3 local,eye;
 ${shaderLibrary}
 vec2 sliceAt(vec2 xy,float z){vec2 tile=vec2(mod(z,8.),floor(z/8.));return texture2D(dataMap,(tile*32.+xy*31.+.5)/vec2(256.,128.)).rg;}
 vec2 sampleVolume(vec3 q){vec3 uvw=clamp(q/vec3(2.2,1.44,1.65)+.5,0.,1.);float z=uvw.z*31.;return mix(sliceAt(uvw.xy,floor(z)),sliceAt(uvw.xy,min(31.,floor(z)+1.)),fract(z));}
 float density(vec3 q){
   ${baked ? "return sampleVolume(q).g;" : `
   // Intersect three rounded lobes before eroding the edge. Fade the
   // density out inside the volume so no ray ever exposes the box wall.
   vec3 p=q/vec3(1.10,.72,.825);
   float bound=max(abs(p.x),max(abs(p.y),abs(p.z)));
   if(bound>=1.)return 0.;
   float body=length((p-vec3(.034,.18,.0))*vec3(1.81,1.38,1.37));
   float left=length((p+vec3(.435,.13,.03))*vec3(1.98,2.15,1.58));
   float right=length((p-vec3(.45,-.236,.11))*vec3(2.18,2.23,1.93));
   float lobe=min(body,min(left,right));
   if(lobe>1.41)return 0.;
   vec3 flow=vec3(.09*clock,-.037*clock,.018*clock);
   float detail=fb(q*(2.39+1.72*cloudCurl)+flow);
   float eroded=.89-lobe*.77+(detail-.54)*(.62+.53*cloudCurl);
   return max(eroded,0.)*(1.-smoothstep(.82,1.,bound));`}
 }
 void main(){
   vec3 ray=normalize(local-eye),ro=local+ray*.003;float trans=1.,distance=0.,integral=0.;vec3 accum=vec3(0.);
   for(int i=0;i<52;i++){
     vec3 q=ro+ray*distance;
     if(any(greaterThan(abs(q),vec3(1.102,.722,.827))))break;
     float stepSize=.047;
     ${item.variant === 2 ? "stepSize=max(stepSize,(sampleVolume(q).r-.5)*.80);" : ""}
     float d=density(q)*(.6+2.8*amount),extinction=1.-exp(-d*stepSize*5.);
     if(d>.001){
       float obscurity=0.;vec3 lightDirection=normalize(vec3(-.67,.63,-.46));
       for(int k=1;k<=3;k++)obscurity+=density(q+lightDirection*.12*float(k));
       float transmit=exp(-obscurity*2.12);
       vec3 ambient=mix(vec3(.092,.143,.298),vec3(.275,.39,.61),smoothstep(-.64,.57,q.y));
       vec3 light=mix(ambient,vec3(1.56,1.19,.85),transmit);
       float softRim=transmit*(1.-smoothstep(.13,1.06,d));
       light+=vec3(.71,.45,.25)*softRim;
       accum+=trans*extinction*light;
     }
     integral+=d*stepSize;trans*=1.-extinction;distance+=stepSize;if(trans<.015)break;
   }
   if(trans>.992)discard;
   ${item.variant === 2 ? "vec3 outputColor=vec3(clamp(integral*1.65,0.,1.));" : "vec3 outputColor=accum/max(.001,1.-trans);"}
   gl_FragColor=vec4(outputColor*scatterGain,1.-trans);
 }`,
    });
    return new T.Mesh(geometry, mat);
  }
  // Vary the lobe sizes and heights to build a single cumulus silhouette.
  // The normal drives the cel bands, including when the outline is in motion.
  const group = new T.Group(), shape = new T.SphereGeometry(1,40,26);
  const puff = new T.ShaderMaterial({
    uniforms:u,
    vertexShader: /* glsl */ `
      uniform float amount,clock;
      varying vec3 world,normalWS;
      void main(){
        vec3 p=(modelMatrix*vec4(position,1.)).xyz;
        float ripple=.046*sin(7.*p.x+3.*p.z+.29*clock)*cos(8.*p.y-.21*clock)
                     +.018*cos(15.*p.z-7.*p.x+.42*clock);
        normalWS=normalize(mat3(modelMatrix)*normal);
        world=p+normalWS*amount*ripple;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform float scatterGain,clock,silverLining;
      varying vec3 world,normalWS;
      ${shaderLibrary}
      void main(){
        vec3 N=normalize(normalWS), V=normalize(cameraPosition-world);
        vec3 L=normalize(vec3(-.79,.69,.26));
        float h=smoothstep(-.25,.57,world.y);
        float d=dot(N,L)+.16*(fb(world*5.+vec3(-clock*.1,0.,0.))-.5)+.23*h;
        float aa=clamp(fwidth(d),.022,.075);
        vec3 shade=mix(vec3(.17,.25,.54),vec3(.46,.57,.88),h);
        vec3 haze=mix(shade,vec3(.70,.78,.95),smoothstep(.16-aa,.16+aa,d));
        vec3 cloud=mix(haze,vec3(1.17,1.01,.82),smoothstep(.52-aa,.52+aa,d));
        float fresnel=pow(1.-clamp(dot(N,V),0.,1.),3.);
        vec3 rim=mix(vec3(.18,.28,.5),vec3(1.2,.94,.61),smoothstep(.1,.8,d));
        gl_FragColor=vec4(scatterGain*(cloud+silverLining*rim*fresnel),1.);
      }`,
  });
  const lobes = [
    [-.83,-.08,.03,.245],[-.52,.025,.025,.37],[-.14,.17,-.08,.49],
    [.32,.09,.015,.41],[.68,-.04,.03,.30],[.95,-.13,.02,.17],
    [-.66,-.15,.235,.19],[-.34,-.09,.26,.29],[.03,-.14,.28,.22],
    [.32,-.16,.235,.21],[.58,-.135,.22,.19],[.08,.14,-.31,.36],
    [-.46,-.14,-.3,.26],[.46,-.095,-.28,.28],
  ];
  for(const [x,y,z,r] of lobes) {
    const ball = new T.Mesh(shape,puff);
    ball.position.set(x,y,z);
    ball.scale.setScalar(r);
    group.add(ball);
  }
  return group;
}
export function lightning(item: UrpEntry, u: Controls, end: T.Vector3, mainCamera: T.Camera) {
  const parts = 64, maxForks = 8, twigs = 14;
  // One camera-facing strip per segment. The same distance field shades the
  // hot core, round joints and corona, without a full-screen blur pass.
  const mat = new T.ShaderMaterial({
    transparent: true, blending: T.AdditiveBlending, depthWrite: false,
    uniforms: { tint: { value: item.variant ? new T.Color(.65,.72,1) : new T.Color(.16,.35,1) } },
    vertexShader: /* glsl */ `
      varying vec2 offset;
      varying float halfLength;
      void main() {
        vec4 center = modelViewMatrix * instanceMatrix[3];
        vec3 axis = mat3(modelViewMatrix) * instanceMatrix[1].xyz;
        float radius = max(.0001,length(instanceMatrix[0].xyz));
        float len = length(axis.xy);
        vec2 along = len > .00001 ? axis.xy/len : vec2(0.,1.);
        halfLength = .5*len/radius;
        offset = vec2(position.x*10., position.y*(2.*halfLength+20.));
        center.xy += (along*offset.y + vec2(along.y,-along.x)*offset.x)*radius;
        center.z += axis.z*clamp(offset.y/max(.001,2.*halfLength),-.5,.5);
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 offset;
      varying float halfLength;
      uniform vec3 tint; uniform float passGain;
      void main() {
        float tip = max(0.,abs(offset.y)-halfLength);
        float d2 = offset.x*offset.x+tip*tip;
        float glow = exp2(-d2*.27)*.83 + exp2(-d2*.055)*.13;
        float core = exp2(-d2*2.4);
        vec3 corona=mix(tint,vec3(.66,.13,1.5),smoothstep(1.,4.,d2));
        gl_FragColor = vec4((corona*glow+vec3(1.86,2.13,2.83)*core)*passGain,1.);
      }`,
  });
  mat.uniforms.passGain = {value:1};
  mat.onBeforeRender = (_renderer,_scene,camera) => { mat.uniforms.passGain.value = camera === mainCamera ? 1 : .15; };
  const rods = new T.InstancedMesh(new T.PlaneGeometry(2,1),mat,parts+maxForks*twigs);
  rods.instanceMatrix.setUsage(T.DynamicDrawUsage);
  rods.frustumCulled = false;
  const obj = new T.Object3D(), up = new T.Vector3(0,1,0);
  const points = Array.from({ length: parts+1 }, () => new T.Vector3());
  const direction = new T.Vector3(), tip = new T.Vector3(), next = new T.Vector3();
  points[0].set(-1,.4,0);
  function segment(a: T.Vector3, b: T.Vector3, i: number, radius: number) {
    direction.subVectors(b,a);
    obj.position.copy(a).addScaledVector(direction,.5);
    obj.scale.set(radius,direction.length(),radius);
    obj.quaternion.setFromUnitVectors(up,direction.normalize());
    obj.updateMatrix();
    rods.setMatrixAt(i,obj.matrix);
  }
  let lastFrame = -1, lastWidth = -1, lastAmount = -1, lastForks = -1;
  const tick = () => {
    const frame = Math.floor(u.clock.value * u.boltRate.value);
    const forks=T.MathUtils.clamp(Math.round(u.boltForks!.value),0,maxForks);
    if (lastWidth === u.boltWidth.value && frame === lastFrame && lastAmount === u.amount.value &&
        forks===lastForks && points[parts].equals(end)) return;
    rods.count=parts+forks*twigs;
    lastForks=forks;
    lastFrame = frame;
    lastAmount = u.amount.value;
    points[parts].copy(end);
    const rand = seededRandom(33 + frame * 13);
    let jump = .3 + lastAmount*.65, depth = .36;
    for (let step=parts/2; step>=1; step/=2) {
      for (let i=parts-step; i>0; i-=step*2) {
        const mid = points[i].lerpVectors(points[i-step],points[i+step],.5);
        mid.y += (rand()-.5)*jump;
        mid.z += (rand()-.5)*depth;
      }
      jump *= .6373; depth *= .6156;
    }
    lastWidth = u.boltWidth.value;
    const radius = (.008 + lastAmount*.009)*lastWidth;
    for (let i=0; i<parts; i++) segment(points[i],points[i+1],i,radius*(.76+.24*rand()));
    for (let j=0; j<forks; j++) {
      tip.copy(points[Math.floor(parts*(j+.73)/(forks+.66))]);
      const angle=Math.atan2(end.y-points[0].y,end.x-points[0].x)+(j%2?1:-1)*(.65+.53*rand());
      for (let k=0; k<twigs; k++) {
        const a=angle+(rand()-.5)*1.85, length=.021+.023*rand();
        next.set(Math.cos(a)*length,Math.sin(a)*length,(rand()-.5)*.046).add(tip);
        segment(tip,next,parts+j*twigs+k,radius*(.41-.32*k/twigs));
        tip.copy(next);
      }
    }
    rods.instanceMatrix.needsUpdate = true;
    rods.boundingBox = null;
  };
  tick();
  return { object: rods, tick };
}
export function rain(u: Controls, contact: T.Vector2) {
  const group = new T.Group();
  const roof = new T.Mesh(
    new RoundedBoxGeometry(.9,.1,.72,3,.024),
    new T.MeshStandardMaterial({ color:0x11627d, metalness:.56, roughness:.32, envMapIntensity:.36 }),
  );
  const basin = new T.Mesh(
    new RoundedBoxGeometry(2.96,.14,1.96,3,.045),
    new T.MeshStandardMaterial({ color:0x10243a, metalness:.67, roughness:.28, envMapIntensity:.31 }),
  );
  basin.position.y = -.83;
  basin.material.onBeforeCompile=shader=>{
    shader.uniforms.shelter={ value:contact };
    shader.fragmentShader="uniform vec2 shelter;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
      vec3 world=(vec4(-vViewPosition,1.)*viewMatrix).xyz+cameraPosition;
      vec2 delta=world.xz-shelter;
      float trace=exp(-4.5*abs(delta.x+.06)-2.6*abs(delta.y-.42));
      float ripple=.5+.5*cos(192.*world.z+2.1*sin(81.*world.x+27.*world.z));
      outgoingLight+=vec3(1.12,.39,.05)*trace*(.24+.66*ripple);
      #include <opaque_fragment>`);
  };
  roof.position.set(contact.x,.05,contact.y);
  group.add(basin,roof);
  const timber = new T.MeshStandardMaterial({color:0x854b32,roughness:.66});
  function plank(w:number,h:number,d:number,x:number,y:number,z:number,mat:T.Material=timber) {
    const part = new T.Mesh(new T.BoxGeometry(w,h,d),mat);
    part.position.set(x,y,z);
    roof.add(part);
  }
  for (const x of [-.32,.32])
    for (const z of [-.23,.23]) plank(.05,.76,.05,x,-.43,z);
  plank(.69,.76,.05,0,-.43,-.24);
  plank(.71,.055,.55,0,-.78,0);
  plank(.85,.04,.66,0,-.075,0);
  const glow = new T.MeshBasicMaterial({color: new T.Color(2.1,.94,.27)});
  for (let i=-1; i<=1; i++) plank(.14,.28,.02,i*.17,-.36,-.205,glow);
  plank(.58,.018,.06,0,-.36,-.20);
  const fascia=new T.MeshStandardMaterial({color:0xb68c49,roughness:.35,metalness:.74});
  plank(.91,.021,.022,0,-.026,.361,fascia);
  plank(.69,.035,.068,0,-.58,.181);
  for(const x of [-.27,.27]){
    plank(.058,.027,.062,x,-.178,.224,fascia);
    plank(.043,.106,.046,x,-.246,.224,glow);
    plank(.058,.024,.062,x,-.309,.224,fascia);
  }
  // A drop and its impact share one seed. The same roof test clips streaks
  // at the actual roof height and routes each ripple to the right surface.
  const random = seededRandom(90), count = 900;
  const seeds = new Float32Array(count*6);
  for (let i=0; i<count; i++) {
    const x = (random()-.5)*2.8, z=(random()-.5)*1.8, y=random();
    seeds.set([x,y,z,x,y,z],i*6);
  }
  const uniforms = { ...u, shelter: { value:contact } };
  const rainVertex = /* glsl */ `
    uniform float clock,amount,rainLength,rainDrift;
    uniform vec2 shelter;
    varying float alpha;
    void main(){
      int id=gl_VertexID/2;
      float seed=fract(float(id)*.61803);
      vec2 atRoof = position.xz-vec2(rainDrift*.86,0.);
      bool roof=all(lessThan(abs(atRoof-shelter),vec2(.45,.36)));
      float floorY=roof ? .10 : -.76;
      float phase=fract(position.y+clock*(.68+.12*seed));
      float y=.94-1.7*phase;
      alpha=step(seed+.0001,amount);
      vec3 p=position;
      #ifdef IMPACT
        float age=fract(phase-(.94-floorY)/1.7);
        alpha*=1.-smoothstep(.0,.098,age);
        p.y=floorY+.003;
        if (roof) p.x=atRoof.x;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((.003+age*.58)*projectionMatrix[1][1]*pixelHeight/max(.01,-mv.z),1.,34.);
      #else
        float tail=float(gl_VertexID%2);
        alpha*=step(floorY,y)*(.31+seed*.59)*mix(.2,1.,tail);
        float fall=min(max(0.,y-floorY),tail*rainLength*(.055+.097*seed));
        p.y=y-fall;
        p.x-=rainDrift*(p.y+.76);
        // Keep the foreground drizzle translucent against the open porch.
        if (p.z>shelter.y+.36 && p.y<.1) alpha*=mix(.23,1.,smoothstep(.32,.51,abs(p.x-shelter.x)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      #endif
    }`;
  const drops = new T.BufferGeometry();
  drops.setAttribute("position",new T.BufferAttribute(seeds,3));
  const lines = new T.LineSegments(drops,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:rainVertex,
    fragmentShader:`varying float alpha;void main(){gl_FragColor=vec4(.42,.74,1.,alpha);}`,
  }));
  const hits = new T.BufferGeometry();
  hits.setAttribute("position",drops.getAttribute("position"));
  hits.setIndex(Array.from({length:count},(_,i)=>i*2));
  const pixelHeight = { value:1 };
  const rings = new T.Points(hits,new T.ShaderMaterial({
    uniforms:{ ...uniforms,pixelHeight },transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    defines:{IMPACT:1},vertexShader:"uniform float pixelHeight;\n"+rainVertex,
    fragmentShader: /* glsl */ `
      varying float alpha;
      uniform float splashGain;
      void main(){
        float d=length((gl_PointCoord-.5)*vec2(2.,3.9));
        float line=1.-smoothstep(.025,.08+fwidth(d),abs(d-.68));
        float flash=exp(-21.*d*d);
        gl_FragColor=vec4(.24,.72,1.14,splashGain*alpha*(line+flash));
      }`,
  }));
  const viewport = new T.Vector4();
  rings.onBeforeRender = renderer => { pixelHeight.value=renderer.getCurrentViewport(viewport).w; };
  rings.frustumCulled=lines.frustumCulled=false;
  group.add(lines,rings);
  return { object:group, tick:() => roof.position.set(contact.x,.05,contact.y) };
}
export function mirror(u: Controls) {
  const o = new Reflector(new T.CircleGeometry(1.12, 128), {
    textureWidth: 1024,
    textureHeight: 1024,
    color: 0xbbbfc4,
    clipBias: 0.002,
    multisample: 4,
  });
  const mirror = o.material as T.ShaderMaterial;
  mirror.fragmentShader = mirror.fragmentShader.replace("blendOverlay( base.rgb, color )",
    "blendOverlay( base.rgb, color ) + vec3(.043,.066,.096) * (1. - clamp(dot(base.rgb,vec3(.33)),0.,1.))");
  o.rotation.x = -Math.PI * 0.5;
  o.position.y = -0.66;
  return o;
}
