import * as T from "three";
import type { sequence } from "../../../website/rendering/elemental";

// Time, distance along the opening, bank and radius. Break a few ledges
// in sequence, then leave longer gaps as the pressure subsides.
const breaks = [
  [5.964, 0.209, -1, 0.084],
  [6.067, 0.523, 1, 0.09],
  [6.217, 0.461, -1, 0.074],
  [7.759, 0.586, -1, 0.113],
  [7.993, 0.827, 1, 0.071],
  [8.128, 0.234, 1, 0.081],
  [8.334, 0.373, -1, 0.107],
  [8.681, 0.548, 1, 0.069],
  [9.027, 0.203, -1, 0.085],
];

export function fallingStone(fx: ReturnType<typeof sequence>, ground: string) {
  const count = 3; // One slab and two chips per break.
  const stones = fx.layer(
    new T.IcosahedronGeometry(1),
    `
    riftEye=inverse(modelViewMatrix)[3].xyz;
    float chip=step(.5,mod(id,3.));
    float side=release.z;
    float u=release.y+chip*(seed.z-.5)*.021;
    float age=p-release.x-chip*(.015+.087*seed.x);
    vec2 ledge=bank(u,side);
    float span=abs(ledge.y)+widthAt(u,-side);
    if(age<0.||age>.69||span<.075){
      stone=vec3(0.);
      pos=vec3(0.);
    }else{
      float radius=min(.135*span,release.w*sqrt(fractureScale));
      radius*=mix(1.,.21+.31*seed.y,chip);
      float chipShape=hash(floor(position.xy*7.+.5)+id);
      vec3 piece=position*vec3(1.21,.76,.94)*radius*(.73+.51*chipShape);
      piece.xy=spin(tau*seed.z+age*(4.+7.*seed.x))*piece.xy;
      piece.yz=spin(.64*seed.x+side*age*(3.+5.*seed.y))*piece.yz;
      // Use a ballistic path in local space before projecting the bed.
      float fall=(.21+.42*seed.z)*age-3.93*age*age;
      float inward=.115+age*(.81+.56*seed.y);
      vec2 drift=vec2((seed.x-.5)*age*.67,-side*min(1.,span)*inward);
      stone=vec3(ledge.x+drift.x,.11+fall,ledge.y+drift.y)+piece;
      pos=pitProjection(stone);
    }
    `,
    `
    vec3 n=normalize(cross(dFdx(stone),dFdy(stone)));
    if(stone.y<.019&&inRift(point3)<0.)discard;
    float depth=max(0.,-stone.y);
    opacity=1.-smoothstep(.44,1.12,depth);
    if(opacity<.012)discard;
    float light=sat(dot(n,normalize(vec3(-.34,.86,.24))));
    float rim=sq(1.-sat(dot(n,normalize(riftEye-stone))));
    float side=sat(dot(n,normalize(vec3(.11,.48,-stone.z))));
    vec3 rock=vec3(.037,.04,.063)*(.24+.83*light);
    vec3 heat=energyAt(stone.x)*(.066+.13*seed.z)*(.24+side+.75*rim);
    col=(rock+heat)*exp(-3.15*depth);
    `,
    "glass",
    breaks.length * count,
    ground +
      `
    #ifdef IS_VERTEX
    attribute vec4 release;
    #endif
    varying vec3 stone;
    `,
  );
  stones.geometry.setAttribute(
    "release",
    new T.InstancedBufferAttribute(
      new Float32Array(breaks.flat()),
      4,
      false,
      count,
    ),
  );
  stones.material.side = T.FrontSide;
  stones.material.depthWrite = true;
  stones.renderOrder = 2.5;
  return stones;
}
