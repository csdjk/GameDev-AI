import * as T from "three";
import grassTuft from "./assets/grass-tuft.json";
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
    fragmentShader: `varying vec3 n,p;void main(){float band=.5+.5*sin(p.x*18.+p.y*5.);
     vec3 c=mix(vec3(.055,.34,.38),vec3(.82,.49,.18),smoothstep(.45,.7,band));
     gl_FragColor=vec4(c*(.4+.7*abs(dot(normalize(n),normalize(vec3(-.3,.7,.6))))),1.);}`,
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

function material(u: Controls, vs: string, fs: string) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: u,
    vertexShader: `uniform float amount,clock; varying vec2 tc; varying vec3 p,n; void main(){tc=uv;p=position;n=normal;${vs}}`,
    fragmentShader: `uniform float amount,clock; varying vec2 tc; varying vec3 p,n;${shaderLibrary}void main(){${fs}}`,
  });
}
function rng(seed: number) {
  let x = seed;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}
function grass(u: Controls, contact: T.Vector2) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(grassTuft.position, 3));
  g.setAttribute("paint", new T.Uint8BufferAttribute(grassTuft.mask, 3, true));
  g.setIndex(grassTuft.index);
  g.computeVertexNormals();
  const m = new T.ShaderMaterial({
    uniforms: { ...u, contact: { value: contact } },
    side: T.DoubleSide,
    vertexShader: `uniform float amount,clock; uniform vec2 contact; attribute vec3 paint;
      varying vec3 bladeNormal, albedo;
      ${shaderLibrary}
      void main() {
        vec3 world=(instanceMatrix*vec4(position,1.)).xyz;
        float wave=sin(1.48*(clock+length(position.xz)));
        float gust=noise(world.xz*3.-vec2(clock*.42,0.));
        float bend=(mix(wave*.5+.5,wave,.144)*.063+gust*.262)*paint.r*amount;
        world.x += bend;
        world.y -= paint.r*pow(abs(bend),1.5);
        vec2 fromPlayer=world.xz-contact;
        float push=(1.-smoothstep(.12,.42,length(fromPlayer)))*paint.r;
        world.xz += normalize(fromPlayer+vec2(.0001))*.22*push;
        bladeNormal=normalize(mat3(instanceMatrix)*normal);
        vec3 shade=mix(vec3(.048,.255,0.),vec3(.182,.594,.025),paint.b);
        albedo=mix(shade,vec3(.755,.906,0.),gust*paint.r*.60);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `varying vec3 bladeNormal,albedo;void main(){
      float ndl=max(0.,dot(normalize(bladeNormal),normalize(vec3(-.55,.79,.34))));
      vec3 diffuse=mix(vec3(.547,.718,0.),vec3(.114,.745,0.),ndl);
      gl_FragColor=vec4(albedo*(vec3(.28)+diffuse),1.);
    }`,
  });
  const count = 164, random = rng(1707);
  const tufts = new T.InstancedMesh(g,m,count);
  const seed = new T.Object3D();
  for (let i=0;i<count;i++) {
    const angle = random()*2*Math.PI, radius=Math.sqrt(random());
    seed.position.set(Math.cos(angle)*radius*1.20,-.54,Math.sin(angle)*radius*.88);
    seed.rotation.y=random()*2*Math.PI;
    seed.scale.set(.136,.30,.136);
    seed.updateMatrix();
    tufts.setMatrixAt(i,seed.matrix);
  }
  tufts.computeBoundingSphere();
  return tufts;
}

export function foliage(item: UrpEntry, u: Controls, contact: T.Vector2) {
  if (item.kernel === "grass") return grass(u, contact);
  const group = new T.Group(), count = 30, random = rng(1707);
  const geo = new T.IcosahedronGeometry(.21,1);
  const mat = material(
    u,
    `vec4 world=instanceMatrix*vec4(p,1.);float phase=clock*(${item.variant === 1 ? "1.2" : "1.8"})+world.x*2.1+world.z;float bend=max(0.,p.y+.22)*1.6;world.x+=amount*bend*(sin(phase)+.4*sin(phase*2.2));p=world.xyz;gl_Position=projectionMatrix*modelViewMatrix*world;`,
    `float g=.5+.5*sin(p.x*4.3+p.z*.7);vec3 c=mix(vec3(.045,.16,.035),vec3(.38,.62,.14),g*.45+.45*tc.y);gl_FragColor=vec4(c*(.66+.34*abs(n.y)),1.);`,
  );
  const blades = new T.InstancedMesh(geo, mat, count),
    wood = new T.InstancedMesh(
      new T.CylinderGeometry(.035,.048,.48,6),
      new T.MeshStandardMaterial({color:0x77523a}),count);
  const obj = new T.Object3D();
  for (let i = 0; i < count; i++) {
    const x = (random() - 0.5) * 2.35,
      z = (random() - 0.5) * 1.9,
      h = 0.72 + random() * 0.65;
    obj.position.set(x, -0.53 + 0.54 * h, z);
    obj.rotation.set(0, random() * 6.28, 0);
    obj.scale.set(h, h, h);
    obj.updateMatrix();
    blades.setMatrixAt(i, obj.matrix);
    obj.position.y = -0.53 + 0.24 * h;
    obj.updateMatrix();
    wood.setMatrixAt(i, obj.matrix);
  }
  group.add(blades);
  group.add(wood);
  return group;
}
export function fur(item: UrpEntry, u: Controls) {
  const mesh = new T.SphereGeometry(0.69, 48, 36),
    group = new T.Group(),
    layers = 22;
  const base = new T.Mesh(
    mesh,
    new T.MeshStandardMaterial({ color: 0x704b34, roughness: 0.97 }),
  );
  group.add(base);
  const shader = (inst: boolean) =>
    new T.ShaderMaterial({
      uniforms: { ...u, layer: { value: 0 } },
      side: T.DoubleSide,
      vertexShader: `uniform float amount,clock,layer;varying vec2 tc;varying float height;varying vec3 norm;void main(){height=${inst ? `float(gl_InstanceID+1)/${layers}.` : "layer"};tc=uv;norm=normal;vec3 p=position+normal*(.035+.22*amount)*height;p.y-=height*height*.045;p.x+=height*height*.035*sin(3.*position.y+clock);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader: `uniform float amount;varying vec2 tc;varying float height;varying vec3 norm;${shaderLibrary}void main(){vec2 a=tc*vec2(370.,160.);float hair=hash(floor(a));if(hair<.17+height*.76)discard;vec3 c=mix(vec3(.10,.052,.028),vec3(.75,.50,.28),height*.8+hair*.2);gl_FragColor=vec4(c*(.52+.48*max(0.,dot(norm,normalize(vec3(-.5,.7,.5))))),1.);}`,
    });
  if (item.variant === 1) {
    const hairs = new T.InstancedMesh(mesh, shader(true), layers);
    let id = new T.Matrix4();
    for (let i = 0; i < layers; i++) hairs.setMatrixAt(i, id);
    group.add(hairs);
  } else
    for (let i = 1; i <= layers; i++) {
      let mat = shader(false);
      mat.uniforms.layer.value = i / layers;
      group.add(new T.Mesh(mesh, mat));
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
      vertexShader: `varying vec3 local;void main(){local=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform sampler2D dataMap;uniform float clock,amount;varying vec3 local;
 ${shaderLibrary}
 vec2 sliceAt(vec2 xy,float z){vec2 tile=vec2(mod(z,8.),floor(z/8.));return texture2D(dataMap,(tile*32.+xy*31.+.5)/vec2(256.,128.)).rg;}
 vec2 sampleVolume(vec3 q){vec3 uvw=clamp(q/vec3(2.2,1.44,1.65)+.5,0.,1.);float z=uvw.z*31.;return mix(sliceAt(uvw.xy,floor(z)),sliceAt(uvw.xy,min(31.,floor(z)+1.)),fract(z));}
 float density(vec3 q){${baked ? "return sampleVolume(q).g;" : "return max(0.,.98*(1.-length(q/vec3(1.05,.68,.78)))+fb(q*3.5+vec3(clock*.12,0.,0.))-.56);"}}
 void main(){
   vec3 ray=normalize(local-cameraPosition),ro=local+ray*.003;float trans=1.,distance=0.,integral=0.;vec3 accum=vec3(0.);
   for(int i=0;i<52;i++){
     vec3 q=ro+ray*distance;
     if(any(greaterThan(abs(q),vec3(1.102,.722,.827))))break;
     float stepSize=.047;
     ${item.variant === 2 ? "stepSize=max(stepSize,(sampleVolume(q).r-.5)*.80);" : ""}
     float d=density(q)*(.6+2.8*amount),extinction=1.-exp(-d*stepSize*5.);
     if(d>.001){
       float obscurity=0.;vec3 lightDirection=normalize(vec3(-.55,.8,.45));
       for(int k=1;k<=3;k++)obscurity+=density(q+lightDirection*.12*float(k));
       vec3 light=mix(vec3(.27,.34,.50),vec3(1.48,1.40,1.25),exp(-obscurity*1.7));
       accum+=trans*extinction*light;
     }
     integral+=d*stepSize;trans*=1.-extinction;distance+=stepSize;if(trans<.015)break;
   }
   if(trans>.992)discard;
   ${item.variant === 2 ? "vec3 outputColor=vec3(clamp(integral*1.65,0.,1.));" : "vec3 outputColor=accum/max(.001,1.-trans);"}
   gl_FragColor=vec4(outputColor,1.-trans);
 }`,
    });
    return new T.Mesh(geometry, mat);
  }
  const group = new T.Group(),
    random = rng(485),
    g = new T.IcosahedronGeometry(1, 3);
  const m = material(
    u,
    `vec3 point=p+n*.075*amount*sin(9.*p.y+4.*p.z+clock*.13)*cos(p.x*7.);gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);`,
    `float d=max(0.,dot(normalize(n),normalize(vec3(-.65,.6,.5))));d+=.13*(fb(p*5.+clock*.06)-.5);d=${item.variant === 0 ? "smoothstep(.02,.8,d)" : item.variant === 1 ? "floor(clamp(d,0.,.99)*4.)/3." : "smoothstep(.22,.27,d)"};gl_FragColor=vec4(mix(vec3(.26,.34,.52),vec3(1.04,1.03,.99),d),1.);`,
  );
  for (let i = 0; i < 22; i++) {
    const o = new T.Mesh(g, m);
    o.position.set(
      (random() - 0.5) * 1.52,
      (random() - 0.5) * 0.44,
      (random() - 0.5) * 0.68,
    );
    o.scale.setScalar(0.21 + random() * 0.32);
    group.add(o);
  }
  return group;
}
export function lightning(item: UrpEntry, u: Controls, end: T.Vector3) {
  const group = new T.Group(),
    parts = 64,
    count = parts + 22;
  const geo = new T.CylinderGeometry(1, 1, 1, 6),
    mat = new T.MeshBasicMaterial({
      color: item.variant
        ? new T.Color(1.2, 1.3, 1.4)
        : new T.Color(0.5, 1.15, 3),
    });
  const rods = new T.InstancedMesh(geo, mat, count);
  const obj = new T.Object3D(),
    up = new T.Vector3(0, 1, 0);
  group.add(rods);
  let prev = "";
  const tick = () => {
    const frame = Math.floor(u.clock.value * 7);
    const stamp = [frame, u.amount.value, end.x, end.y, end.z].join(":");
    if (stamp === prev) return;
    prev = stamp;
    const rand = rng(33 + frame * 13),
      xs = [new T.Vector3(-1, 0.4, 0), end.clone()];
    for (let iteration = 0; iteration < 6; iteration++) {
      for (let i = xs.length - 1; i > 0; i--) {
        const mid = xs[i].clone().lerp(xs[i - 1], 0.5);
        mid.y +=
          ((rand() - 0.5) * (0.3 + u.amount.value * 0.65)) /
          2 ** (iteration * 0.65);
        mid.z += ((rand() - 0.5) * 0.36) / 2 ** (iteration * 0.7);
        xs.splice(i, 0, mid);
      }
    }
    function segment(a: T.Vector3, b: T.Vector3, i: number, rad: number) {
      const d = b.clone().sub(a);
      obj.position.copy(a).addScaledVector(d, 0.5);
      obj.quaternion.setFromUnitVectors(up, d.clone().normalize());
      obj.scale.set(rad, d.length(), rad);
      obj.updateMatrix();
      rods.setMatrixAt(i, obj.matrix);
    }
    for (let i = 0; i < parts; i++)
      segment(xs[i], xs[i + 1], i, 0.008 + u.amount.value * 0.009);
    let at = xs[12].clone();
    for (let i = 0; i < 22; i++) {
      if (i === 11) at = xs[39].clone();
      const next = at
        .clone()
        .add(
          new T.Vector3(
            0.022 + rand() * 0.035,
            -0.017 - rand() * 0.05,
            (rand() - 0.5) * 0.05,
          ),
        );
      segment(at, next, parts + i, 0.007);
      at = next;
    }
    rods.instanceMatrix.needsUpdate = true;
    rods.computeBoundingSphere();
  };
  tick();
  return { object: group, tick };
}
export function rain(u: Controls, contact: T.Vector2) {
  const group = new T.Group(),
    roof = new T.Mesh(
      new T.BoxGeometry(0.9, 0.1, 0.72),
      new T.MeshStandardMaterial({ color: 0x356075 }),
    );
  roof.position.set(contact.x, 0.05, contact.y);
  group.add(roof);
  const random = rng(90),
    a: number[] = [];
  for (let i = 0; i < 900; i++) {
    const x = (random() - 0.5) * 2.8,
      z = (random() - 0.5) * 1.8,
      y = random();
    a.push(x, y, z, x, y, z);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(a, 3));
  const m = new T.ShaderMaterial({
    uniforms: { ...u, shelter: { value: contact } },
    transparent: true,
    depthWrite: false,
    vertexShader: `uniform float clock,amount;uniform vec2 shelter;varying float alpha;void main(){float y=.94-1.7*fract(position.y+clock*.72);bool roof=abs(position.x-shelter.x)<.45&&abs(position.z-shelter.y)<.36;alpha=(roof&&y<.1?0.:1.)*step(fract(float(gl_VertexID/2)*.61803),amount);vec3 p=vec3(position.x,y,position.z);if(gl_VertexID%2==1)p+=vec3(.015,-.105,0.);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying float alpha;void main(){if(alpha<.1)discard;gl_FragColor=vec4(.57,.78,.98,.75);}`,
  });
  let lines = new T.LineSegments(g, m);
  lines.frustumCulled = false;
  group.add(lines);
  return { object: group, tick: () => roof.position.set(contact.x, 0.05, contact.y) };
}
export function mirror(u: Controls) {
  const o = new Reflector(new T.CircleGeometry(1.12, 64), {
    textureWidth: 384,
    textureHeight: 384,
    color: 0xbbbfc4,
    clipBias: 0.002,
    multisample: 0,
  });
  o.rotation.x = -Math.PI * 0.5;
  o.position.y = -0.66;
  return o;
}
