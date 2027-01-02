import * as T from "three";
import { random } from "../../tide-cut/src/motion";
import { quinnMaterial } from "../../instanced-grass/src/quinn-npr";
import { barrel, radius } from "./impact";
import type { Shard } from "./fracture";

// Distance to the actual clipping planes, evaluated in the unbroken shell's
// coordinates. Both lips light up at the same time even as they pull apart.
export function fissures(hit: T.Vector3, maxPlanes: number) {
  const clock = { value: 0 },
    power = { value: 0 };
  const front = { value: hit };
  const declarations = /* glsl */ `
    uniform float fireAge,firePower;
    uniform vec3 firstTouch;
    uniform vec4 cuts[${maxPlanes}];
    varying vec4 original;
  `;
  const fragment = /* glsl */ `
    vec3 pt=original.xyz;
    float face=original.w;
    float d=1.;
    for(int i=0;i<${maxPlanes};++i){
      float atPlane=-dot(cuts[i],vec4(pt,1.));
      if(face<.5||atPlane>.00015)d=min(d,atPlane);
    }
    float radiusAt=${radius}-length(pt-vec3(0.,clamp(pt.y,-${barrel * 0.5},${barrel * 0.5}),0.));
    if(face>.5)d=min(d,radiusAt);
    vec3 k=pt*41.;
    float stria=sin(k.x+.84*k.z+sin(k.y))+sin(2.*k.z-k.y+sin(k.x*.8));
    float flicker=.57*sin(dot(k,vec3(.6,.4,-.19))-.74*fireAge)+.43*sin(stria+.39*fireAge);
    float reach=length(pt-firstTouch)+.024*stria;
    float age=fireAge-2.72*reach;
    float open=smoothstep(-.3,.27,age);
    float fresh=1.-smoothstep(5.,25.,age);
    float activeHeat=open*firePower;
    float ridge=d+.0024*stria;
    float aa=clamp(fwidth(ridge)*.57,.001,.008);
    float span=.006+.009*fresh+.002*flicker;
    float crack=1.-smoothstep(span-aa,span+aa,ridge);
    float line=1.-smoothstep(span*.36-aa,span*.36+aa,ridge);
    float charred=1.-smoothstep(span+.005,span+.016+aa,ridge);
    float glow=exp2(-37.*max(0.,ridge));
    vec3 base=outgoingLight;
    // A warm border, dark red skin, then a pale centre in the thin break.
    vec3 coal=vec3(.117,.003,.0003);
    vec3 orange=vec3(1.8,.096,.0007);
    vec3 yellow=vec3(3.8,1.83,.08);
    vec3 inside=mix(coal,vec3(.8,.032,.001),smoothstep(.03,.29,flicker*.42+stria*.07+.18*fresh));
    inside*=.47+.46*abs(normal.y);
    if(face>.5){
      base*=.6;
      outgoingLight=mix(base,inside,activeHeat);
    }else{
      outgoingLight*=mix(vec3(1.),vec3(1.,.34,.076),activeHeat*exp2(-12.*max(d,0.)));
    }
    outgoingLight=mix(outgoingLight,vec3(.064,.009,.003),open*charred*(1.-.72*face));
    outgoingLight+=activeHeat*(vec3(.386,.018,.001)*glow+orange*crack+yellow*line*(.5+.5*fresh));
    outgoingLight+=activeHeat*vec3(.35,.026,.001)*max(.0,1.-4.5*abs(age));
  `;
  return {
    draw(age: number, heat: number) {
      clock.value = age;
      power.value = heat;
    },
    surface(shard: Shard) {
      const planes = shard.planes.map(
        ({ normal: n, constant }) => new T.Vector4(n.x, n.y, n.z, constant - n.dot(shard.center)),
      );
      while (planes.length < maxPlanes) planes.push(new T.Vector4(0, 0, 0, -1));
      const geometry = shard.geometry;
      const positions = geometry.attributes.position;
      const data = new T.BufferAttribute(new Float32Array(positions.count * 4), 4);
      const p = new T.Vector3();
      for (let i = 0; i < positions.count; i++) {
        p.fromBufferAttribute(positions, i).add(shard.center);
        data.setXYZ(i, p.x, p.y, p.z);
      }
      const index = geometry.getIndex()!;
      const inner = geometry.groups[1];
      for (let i = inner.start; i < inner.start + inner.count; ++i) data.setW(index.getX(i), 1);
      geometry.setAttribute("shell", data);
      // One draw per solid. Face vertices are split from the smooth exterior.
      const material = quinnMaterial({
        uniforms: { cuts: { value: planes }, fireAge: clock, firePower: power, firstTouch: front },
        vertexDeclarations: "attribute vec4 shell; varying vec4 original;\n",
        vertex: "original=shell;",
        declarations,
        fragment,
      });
      material.color.setHex(0xffffff);
      return material;
    },
  };
}

// Place tongues by physical distance along the real fracture edges, not by
// triangle count. Consecutive points on the rounded ends can be very close.
export function makeSeamFire(pieces: Shard[], contact: T.Vector3, contours: T.Texture) {
  const rand = random(12709);
  const roots: number[] = [],
    shape: number[] = [];
  for (const [id, shard] of pieces.entries()) {
    let s = rand() * 0.105;
    for (const [a, b] of shard.seams) {
      const len = a.distanceTo(b);
      while (s < len) {
        const p = a.clone().lerp(b, s / len);
        const dist = p.clone().add(shard.center).distanceTo(contact);
        const side = rand();
        roots.push(p.x, p.y, p.z, id);
        shape.push(2.72 * dist, side * 6.283, 0.24 + 0.4 * rand() ** 1.65, Math.floor(rand() * 3));
        s += 0.25 + 0.18 * rand();
      }
      s -= len;
    }
  }
  const basis = new T.PlaneGeometry(1, 1, 1, 8);
  const geo = new T.InstancedBufferGeometry();
  geo.setIndex(basis.index);
  geo.setAttribute("position", basis.attributes.position);
  geo.setAttribute("anchor", new T.InstancedBufferAttribute(new Float32Array(roots), 4));
  geo.setAttribute("shape", new T.InstancedBufferAttribute(new Float32Array(shape), 4));
  geo.instanceCount = shape.length / 4;
  basis.dispose();

  const clock = { value: 0 },
    power = { value: 0 },
    curl = { value: 1 };
  const poses = pieces.map(() => new T.Matrix4());
  const velocities = pieces.map(() => new T.Vector3());
  const material = new T.ShaderMaterial({
    uniforms: {
      clock,
      power,
      curl,
      brush: { value: contours },
      parts: { value: poses },
      speed: { value: velocities },
    },
    side: T.DoubleSide,
    transparent: true,
    forceSinglePass: true,
    depthWrite: false,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      attribute vec4 anchor,shape;
      uniform mat4 parts[${pieces.length}];
      uniform vec3 speed[${pieces.length}];
      uniform float clock,power,curl;
      varying vec4 flame;
      void main(){
        int id=int(anchor.w);
        float age=clock-shape.x;
        vec3 base=(parts[id]*vec4(anchor.xyz,1.)).xyz;
        float phase=shape.y+.38*age;
        float noise=.68*sin(phase)+.32*sin(2.33*phase+shape.z*21.);
        float up=smoothstep(.0,2.45,age);
        float live=up*smoothstep(-.95,.06,noise+.26)*power;
        float h=shape.z*(.91+.31*noise)*live;
        float u=position.x+.5,v=position.y+.5;
        vec4 p=modelViewMatrix*vec4(base,1.);
        // Let the moving shards pull the tongue away from its root. At
        // rest buoyancy wins. Narrow the base so that the fire grows from
        // the edge rather than from a horizontal strip in screen space.
        vec2 flow=(mat3(modelViewMatrix)*speed[id]).xy;
        float rise=1.-.098*clamp(flow.y,-3.,5.);
        float bend=.19*curl*sin(6.1*v+phase)+.11*sin(1.2*phase);
        float span=.54*(.19+.81*smoothstep(0.,.26,v));
        p.xy+=h*vec2((u-.5)*span+v*(bend-.23*flow.x),v*rise-.057);
        p.z+=.013;
        flame=vec4(u,v,shape.w,live);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: /* glsl */ `
      uniform float clock;
      uniform sampler2D brush;
      varying vec4 flame;
      void main(){
        float u=flame.x,v=flame.y;
        float across=(u+flame.z+.046*sin(8.*v+clock*.41+flame.z))/3.;
        vec2 d=texture2D(brush,vec2(across,v*.92)).rg;
        float center=abs(u-.5);
        float mask=smoothstep(.0,.14,u)*(1.-smoothstep(.86,1.,u))*smoothstep(0.,.11,v)
                  *(1.-smoothstep(.77,1.,v));
        float a=smoothstep(.26,.56,d.x)*mask*flame.w;
        vec3 color=mix(vec3(.73,.003,.0001),vec3(1.9,.073,.002),1.-v);
        color=mix(color,vec3(2.14,.68,.005),smoothstep(.48,.64,d.y));
        color+=vec3(1.8,.83,.27)*(1.-smoothstep(.03,.14,abs(d.x-.49)))*smoothstep(.13,.49,v);
        gl_FragColor=vec4(color,a);
        #include <colorspace_fragment>
        gl_FragColor.rgb=gl_FragColor.rgb*a+vec3(.26,.016,0.)*flame.w*mask*exp2(-5.*center-3.*v)*(1.-a);
      }`,
  });
  const mesh = new T.Mesh(geo, material);
  mesh.name = "Flame along broken edges";
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  return {
    mesh,
    velocities,
    draw(age: number, heat: number, amount: number, parts: T.Mesh[]) {
      mesh.visible = heat > 0 && age > 0;
      clock.value = age;
      power.value = heat;
      curl.value = amount;
      if (mesh.visible) for (let i = 0; i < parts.length; i++) poses[i].copy(parts[i].matrix);
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}
