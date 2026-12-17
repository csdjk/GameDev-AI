import { DoubleSide, MeshBasicNodeMaterial, type Node } from "three/webgpu";
import {
  abs, attribute, cameraPosition, clamp, cross, dot, exp, float, floor, fract, fwidth,
  int, max, mix, mod, modelWorldMatrix, normalWorldGeometry, normalize, positionWorld,
  pow, reference, screenCoordinate, screenSize, select, sign, sin, smoothstep, step,
  uniformArray, uv, varying, vec2, vec3, vec4,
} from "three/tsl";
import type { UrpEntry } from "../urp/catalog";
import type { PatternInputs } from "../urp/pattern-preview";

type Scalar = Node<"float">;
const light = normalize(vec3(-.58, .78, .5));
const halfDir = normalize(light.add(normalize(cameraPosition.sub(positionWorld))));

function hex(amount: Scalar, scale: Scalar) {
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
  const metal = base.add(highlight).mul(groove.mul(.61).oneMinus());
  const cyan = vec3(.018,.75,1.15).mul(id.mul(.74).add(.42));
  return mix(cyan,metal,plate).add(cyan.mul(.18).mul(exp(abs(edge.sub(gap)).mul(-22))));
}

function bands(amount: Scalar) {
  const levels = floor(amount.mul(7)).add(2);
  const nl = dot(normalWorldGeometry,light);
  const band = floor(clamp(nl.mul(.5).add(.5),0,.999).mul(levels)).div(levels.sub(1));
  const spec = smoothstep(.59,.66,pow(max(dot(normalWorldGeometry,halfDir),0),18));
  const diffuse = mix(vec3(.18,.16,.27),vec3(.73,.51,.35),
    clamp(band.mul(.4).add(step(.2,nl).mul(.60)),0,1));
  const line = smoothstep(.015,.053,abs(sin(uv().y.mul(16).add(sin(uv().x.mul(15)).mul(.4)))));
  return mix(diffuse.mul(mix(.93,1,line)),vec3(1.15,.95,.73),spec);
}

function dither(amount: Scalar, cellSize: Scalar) {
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
  return vec3(floor(gradient.mul(7).add(threshold)).div(7))
    .mul(smoothstep(.0005,fwidth(uv().y).add(.0005),gap));
}

export function nodePattern(item: UrpEntry, controls: PatternInputs) {
  const input = (key: keyof PatternInputs) => reference("value","float",controls[key]);
  const amount = input("amount");
  const color = item.kernel === "hex" ? hex(amount,input("patternScale"))
    : item.kernel === "bands" && item.variant === 2 ? bands(amount)
    : item.kernel === "dither" ? dither(amount,input("ditherStep")) : undefined;
  if (!color) throw Error("Unsupported node pattern " + item.id);
  const material = new MeshBasicNodeMaterial({side: DoubleSide});
  material.fragmentNode = vec4(max(color.mul(input("surfaceLight")),0),1);
  return material;
}
