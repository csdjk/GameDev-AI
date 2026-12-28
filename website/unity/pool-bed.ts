import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { LayerValues } from "./pool-layers";

// Bake the small coloured parts once. Each independently movable prop costs one draw.
function painted(parts: [T.BufferGeometry, number][]) {
  const pieces = parts.map(([source, tint]) => {
    const g = source.index ? source.toNonIndexed() : source;
    const color = new T.Color(tint);
    const rgb = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    return g.setAttribute("color", new T.BufferAttribute(rgb, 3));
  });
  const geometry = mergeGeometries(pieces);
  geometry.computeBoundingBox();
  return geometry.translate(0, -geometry.boundingBox!.min.y, 0);
}

function divingRing(color: number) {
  const parts: [T.BufferGeometry, number][] = [];
  const arc = Math.PI / 2;
  for (let i = 0; i < 4; i++) {
    parts.push([new T.TorusGeometry(.53, .092, 14, 24, arc * .74).rotateZ(arc*i), color],
      [new T.TorusGeometry(.53, .092, 14, 10, arc * .26).rotateZ(arc*(i+.74)), 0xfff8d8]);
  }
  return painted(parts.map(([g, tint]) => [g.rotateX(-Math.PI/2), tint]));
}

function submarine() {
  const gold = 0xffba19, orange = 0xff5415, ink = 0x103657, white = 0xfff5cc;
  const oval = (x: number,y: number,z: number) => new T.SphereGeometry(1,32,18).scale(x,y,z);
  const parts: [T.BufferGeometry,number][] = [
    [oval(.79,.36,.36), gold],
    [new RoundedBoxGeometry(.39,.24,.3,3,.09).translate(.04,.37,0), gold],
    [new T.CylinderGeometry(.051,.051,.26,16).translate(.02,.55,0), ink],
    [new T.CylinderGeometry(.069,.069,.18,16).rotateZ(-Math.PI/2).translate(.07,.66,0), orange],
    [oval(.17,.31,.055).rotateZ(.28).translate(-.72,.08,0), orange],
    [oval(.15,.04,.46).translate(-.64,-.045,0), orange],
    [new T.CylinderGeometry(.088,.065,.22,16).rotateZ(Math.PI/2).translate(-.83,0,0), ink],
    [oval(.04,.22,.07).rotateX(.65).translate(-.94,0,0), orange],
  ];
  for (const side of [-1,1]) for (const x of [-.27,.04,.35]) {
    const z = side * .36 * Math.sqrt(1 - (x/.79)**2 - (.07/.36)**2);
    parts.push([oval(.129,.129,.052).translate(x,.07,z), white],
      [oval(.099,.099,.055).translate(x,.07,z+side*.021), ink],
      [oval(.026,.025,.018).translate(x+.025,.11,z+side*.07), 0xa4eafa]);
  }
  return painted(parts);
}

function pebble(color: number, w: number, h: number, d: number) {
  const g = new T.SphereGeometry(1,36,20);
  const p = g.attributes.position;
  for (let i=0; i<p.count; ++i) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = 1 + .08*Math.sin(x*4+z*3+y) + .04*Math.sin(y*6-z*3);
    p.setXYZ(i,w*r*(x+.18*y),h*Math.max(-.64,y*r),d*r*z);
  }
  g.computeVertexNormals();
  return painted([[g,color]]);
}

// Fine motes are composited into the opaque capture before water refraction,
// with depth testing against the steps and toys but without writing depth.
function suspended(basin: T.Vector4, layers: LayerValues) {
  const positions = new Float32Array(850*3);
  let seed = 127;
  for (let i=0; i<positions.length; i++) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    positions[i] = seed / 4294967296;
  }
  const geometry = new T.BufferGeometry().setAttribute("position",new T.BufferAttribute(positions,3));
  const clock = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { ...layers, t: clock, basin: {value: basin} },
    depthWrite: false, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneFactor,
    vertexShader: `
      uniform float t,pDustSpeed,pDustSize;
      uniform vec4 basin;
      varying float weight;
      void main() {
        float phase = t*pDustSpeed + 16.*position.y;
        vec3 p = vec3((position.x-.5)*(basin.x-.65),basin.z-.2-position.y*(basin.w-.4),
                     (position.z-.5)*(basin.y-.65));
        p += vec3(.25*sin(phase),.10*cos(phase*.7),.21*cos(phase+position.x*8.));
        vec4 v = modelViewMatrix*vec4(p,1.);
        weight = .24+.76*fract(position.z*19.);
        gl_PointSize = clamp(pDustSize*(1.2+weight)*21./max(1.,-v.z),1.,8.);
        gl_Position = projectionMatrix*v;
      }`,
    fragmentShader: `
      varying float weight;
      uniform float pDustLight;
      void main() {
        vec2 uv=gl_PointCoord-.5;
        gl_FragColor=vec4(.86,.97,1.,pDustLight*weight*(1.-smoothstep(.005,.25,dot(uv,uv))));
      }`,
  });
  const points = new T.Points(geometry,material);
  points.name = "Pool suspended particles";
  points.frustumCulled = false;
  return { points, update(time: number) {
    clock.value = time;
    points.visible = !!layers.pDust.value && layers.pView.value === 0;
    geometry.setDrawRange(0,layers.pDustCount.value);
  }};
}

export function poolBed(scene: T.Scene, basin: T.Vector4, layers: LayerValues) {
  const {x:width,y:length,z:level,w:depth} = basin;
  const root = new T.Scene();
  root.name = "Submerged pool props";
  root.position.y = level - depth;
  const plastic = new T.MeshStandardMaterial({vertexColors:true, roughness:.32, metalness:.04});
  const stone = new T.MeshStandardMaterial({vertexColors:true, roughness:.81});
  const liner = (scene.getObjectByName("Pool tiled floor") as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>).material;
  const tile = liner.clone();
  const trim = new T.MeshStandardMaterial({color:0x126686,roughness:.41});
  function add(name: string, geometry: T.BufferGeometry, material: T.MeshStandardMaterial, x: number, z: number) {
    const item = new T.Mesh(geometry,material);
    item.userData.poolBed = true;
    item.name = name;
    item.position.set(x,0,z);
    // The shadow projection uses its own orthographic volume.
    item.frustumCulled = false;
    root.add(item);
    return item;
  }
  const steps = Array.from({length:3},(_,i)=>{
    const g = new RoundedBoxGeometry(1,1,1,2,.024);
    const uv = g.attributes.uv, pos = g.attributes.position, normal = g.attributes.normal;
    for (let k=0;k<pos.count;k++) {
      const side = Math.abs(normal.getX(k))>.5;
      uv.setXY(k,(side ? pos.getZ(k)*4.8 : pos.getX(k)*.89)/2.6,
        (Math.abs(normal.getY(k))>.5 ? pos.getZ(k)*4.8 : pos.getY(k)*.38*(3-i))/2.6);
    }
    const x = -width*.5+.45+.89*i;
    const step = add("Pool step "+i,g,tile,x,-length*.16);
    const edge = add("Pool step trim "+i,new T.BoxGeometry(.074,.018,1),trim,x+.34,-length*.16);
    return {step,edge};
  });
  const coral = add("Coral ring",divingRing(0xff4324),plastic,width*.132,length*.247);
  const blue = add("Blue ring",divingRing(0x166bff),plastic,width*.19,length*.125);
  const toy = add("Diving submarine",submarine(),plastic,width*.228,-length*.136);
  const pale = add("Light river stone",pebble(0xdac9a8,1.03,.52,.72),stone,-width*.31,length*.20);
  const dark = add("Dark river stone",pebble(0x748287,.56,.33,.44),stone,-width*.20,length*.26);
  const motes = suspended(basin,layers);
  scene.add(root,motes.points);
  const edits = [layers.pSteps,layers.pStairHeight,layers.pStairWidth,layers.pCoral,layers.pCoralSize,
    layers.pAzure,layers.pAzureSize,layers.pToy,layers.pToySize,layers.pToyAngle,
    layers.pStone,layers.pStoneSize,layers.pRock,layers.pRockSize];
  const previous: number[] = [];
  return {
    root,
    update(time: number) {
      motes.update(time);
      if (edits.every((v,i)=>v.value===previous[i])) return false;
      edits.forEach((v,i)=>previous[i]=v.value);
      steps.forEach(({step,edge},i)=>{
        const h = layers.pStairHeight.value*(3-i)/3;
        step.visible = edge.visible = !!layers.pSteps.value;
        step.scale.set(.89,h,layers.pStairWidth.value);
        step.position.y = h*.5;
        edge.scale.z = layers.pStairWidth.value-.07;
        edge.position.y = h;
      });
      coral.visible = !!layers.pCoral.value;
      coral.scale.setScalar(layers.pCoralSize.value);
      blue.visible = !!layers.pAzure.value;
      blue.rotation.y = .52;
      blue.scale.setScalar(layers.pAzureSize.value);
      toy.visible = !!layers.pToy.value;
      toy.scale.setScalar(layers.pToySize.value);
      toy.rotation.y = T.MathUtils.degToRad(layers.pToyAngle.value);
      pale.visible = !!layers.pStone.value;
      pale.scale.setScalar(layers.pStoneSize.value);
      dark.visible = !!layers.pRock.value;
      dark.scale.setScalar(layers.pRockSize.value);
      return true;
    },
    dispose() {
      root.removeFromParent();
      for (const mesh of root.children) (mesh as T.Mesh).geometry.dispose();
      for (const mat of [tile,trim,plastic,stone]) mat.dispose();
      motes.points.removeFromParent();
      motes.points.geometry.dispose();
      motes.points.material.dispose();
    },
  };
}
