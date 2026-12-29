import { DoubleSide, MeshBasicNodeMaterial, type Node } from "three/webgpu";
import {
  abs, attribute, cameraPosition, clamp, cross, dot, exp, float, floor, fract, fwidth,
  int, max, mix, mod, modelWorldMatrix, normalWorldGeometry, normalize, positionWorld,
  pow, reference, screenCoordinate, screenSize, select, sign, sin, smoothstep, step,
  texture, uniformArray, uv, varying, vec2, vec3, vec4,
} from "three/tsl";
import type { QuinnMaps } from "../../skills/instanced-grass/src/quinn-npr";
import type { UrpEntry } from "../urp/catalog";
import type { PatternInputs } from "../urp/pattern-preview";

type Scalar = Node<"float">;
const light = normalize(vec3(-.58, .78, .5));
const halfDir = normalize(light.add(normalize(cameraPosition.sub(positionWorld))));

function hex(amount: Scalar, scale: Scalar, glow: Scalar) {
  const a = uv().sub(.5).mul(7).div(scale);
  const tile = vec2(1, 1.7320508);
  const half = tile.mul(.5);
  const q = mod(a, tile).sub(half), r = mod(a.add(half), tile).sub(half);
  const g = select(dot(q,q).lessThan(dot(r,r)), q, r);
  const diagonal = vec2(.5,.8660254);
  const axis = mix(vec2(1,0), diagonal, step(abs(g.x),dot(abs(g),diagonal)));
  const edge = float(.5).sub(dot(abs(g),axis));
  const seed = floor(a.sub(g).mul(2).add(.1));
  const id = fract(sin(dot(seed, vec2(127.1,311.7))).mul(43758.5453));
  const aa = max(.001, dot(fwidth(a),axis).mul(.55));
  const gap = amount.mul(.052).add(.009);
  const plate = smoothstep(gap.sub(aa),gap.add(aa),edge);
  const bevel = smoothstep(gap.add(.01),gap.add(.064).add(aa),edge).oneMinus();
  const tangent = attribute("tangent","vec4");
  const u = normalize(varying(modelWorldMatrix.mul(vec4(tangent.xyz,0)).xyz));
  const v = cross(normalWorldGeometry,u).mul(varying(tangent.w));
  const tilt = axis.mul(sign(g)).mul(bevel).mul(.62).add(g.mul(.13));
  const facet = normalize(normalWorldGeometry.add(u.mul(tilt.x)).add(v.mul(tilt.y)));
  const spec = pow(max(dot(facet,halfDir),0),38);
  const groove = smoothstep(.005,aa.add(.005),abs(edge.sub(gap).sub(.087))).oneMinus();
  const diffuse = max(dot(facet,light),0);
  const base = mix(vec3(.012,.027,.058),vec3(.045,.13,.17),id).mul(diffuse.mul(.82).add(.27));
  const highlight = vec3(.44,.71,.88).mul(spec.add(bevel.mul(.21).mul(diffuse)));
  const glint = smoothstep(.003,aa.add(.004),abs(edge.sub(gap).sub(.034))).oneMinus();
  const metal = base.add(highlight).mul(groove.mul(.61).oneMinus())
    .add(vec3(.14,.29,.33).mul(glint).mul(diffuse));
  const cyan = mix(vec3(.014,.32,1.28),vec3(.036,.91,.83),uv().y.mul(.75).add(.25))
    .mul(glow).mul(id.mul(.74).add(.42));
  return mix(cyan,metal,plate).add(cyan.mul(.18).mul(exp(abs(edge.sub(gap)).mul(-22))));
}

function bands(amount: Scalar, rim: Scalar, maps?: QuinnMaps) {
  let normal: Node<"vec3"> = normalWorldGeometry;
  let albedo: Node<"vec3"> = vec3(1);
  let gloss: Scalar = float(18), ao: Scalar = float(1);
  if (maps) {
    const slot = varying(attribute("quinnSlot", "float"));
    const sample = (key: keyof QuinnMaps[number]) =>
      mix(texture(maps[0][key], uv()).rgb, texture(maps[1][key], uv()).rgb, slot);
    albedo = sample("map");
    const msa = sample("roughnessMap");
    gloss = mix(36, 84, msa.g);
    ao = msa.b.mul(.85).add(.15);
    const map = sample("normalMap").mul(2).sub(1).mul(vec3(.84, .84, 1));
    const tangent = attribute("tangent", "vec4");
    const dir = varying(modelWorldMatrix.mul(vec4(tangent.xyz, 0)).xyz);
    const u = normalize(dir.sub(normal.mul(dot(normal, dir))));
    const v = cross(normal, u).mul(varying(tangent.w));
    normal = normalize(u.mul(map.x).add(v.mul(map.y)).add(normal.mul(map.z)));
  }
  const levels = floor(amount.mul(7)).add(2);
  const nl = dot(normal,light);
  const band = floor(clamp(nl.mul(.5).add(.5),0,.999).mul(levels)).div(levels.sub(1));
  const spec = smoothstep(.59,.66,pow(max(dot(normal,halfDir),0),gloss));
  const pixel = max(.002,fwidth(nl).mul(.65));
  const shadow = smoothstep(float(.2).sub(pixel),pixel.add(.2),nl);
  const view = normalize(cameraPosition.sub(positionWorld));
  const contour = smoothstep(.63,.79,abs(dot(normal,view)).oneMinus())
    .mul(max(normal.x,0).mul(.72).add(.28));
  const diffuse = mix(vec3(.046,.035,.137),vec3(.85,.406,.19),
    clamp(band.mul(.53).add(shadow.mul(.47)),0,1)).mul(albedo)
    .add(vec3(.26,.67,1.18).mul(rim).mul(contour));
  const line = smoothstep(.015,.053,abs(sin(uv().y.mul(16).add(sin(uv().x.mul(15)).mul(.4)))));
  return mix(diffuse.mul(mix(.93,1,line)),vec3(1.15,.95,.73),spec).mul(ao);
}

function dither(amount: Scalar, cellSize: Scalar, levels: Scalar) {
  const bayer = uniformArray<"float">([1,9,3,11,13,5,15,7,4,12,2,10,16,8,14,6],"float");
  const row = floor(uv().y.mul(3));
  const scale = select(row.lessThan(1),float(5),float(1));
  // TSL screen coordinates start at the top. Keep the original lower-left Bayer phase.
  const pixel = vec2(screenCoordinate.x,screenSize.y.sub(screenCoordinate.y));
  const cell = mod(floor(pixel.div(cellSize.mul(scale))),vec2(4));
  const threshold = select(row.greaterThanEqual(2),float(.5),
    bayer.element(int(cell.y.mul(4).add(cell.x))).sub(.5).div(16));
  const gradient = pow(max(uv().x,.000001),amount.mul(5));
  const gap = abs(abs(uv().y.sub(.5)).sub(1/6));
  const intervals = levels.sub(1);
  return vec3(floor(gradient.mul(intervals).add(threshold)).div(intervals))
    .mul(smoothstep(.0005,fwidth(uv().y).add(.0005),gap));
}

export function nodePattern(item: UrpEntry, controls: PatternInputs, maps?: QuinnMaps) {
  const input = (key: keyof PatternInputs) => reference("value","float",controls[key]);
  const amount = input("amount");
  const color = item.kernel === "hex" ? hex(amount,input("patternScale"),input("hexGlow"))
    : item.kernel === "bands" && item.variant === 2 ? bands(amount,input("bandRim"),maps)
    : item.kernel === "dither" ? dither(amount,input("ditherStep"),input("grayLevels")) : undefined;
  if (!color) throw Error("Unsupported node pattern " + item.id);
  const material = new MeshBasicNodeMaterial({side: DoubleSide});
  material.fragmentNode = vec4(max(color.mul(input("surfaceLight")),0),1);
  return material;
}
