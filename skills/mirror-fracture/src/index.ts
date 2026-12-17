import * as T from "three";
import { sequence, type Host } from "../../../website/rendering/elemental";

export function createDemo(host: Host) {
  const fx = sequence(host, {
    duration: 3.6,
    frame: [3.55, 3.55, 0.88],
    floor: -1.79,
    view: [0.15, 0.07, 1],
    extent: 2,
    fields: ["split", "twist", "rim", "depth"],
  });
  // Clip the round mirror by perpendicular bisectors. Denser sites near the
  // point of impact produce splinters surrounded by larger intact plates.
  const vertices: number[] = [],
    distances: number[] = [],
    centres: number[] = [],
    indices: number[] = [];
  const rim = Array.from({ length: 96 }, (_, i) =>
    new T.Vector2(1.23, 0).rotateAround(new T.Vector2(), (i * Math.PI) / 48),
  );
  const sites = Array.from({ length: 86 }, (_, i) => {
    const a = i * 2.399963 + 0.23 * Math.sin(i * 13);
    const radius =
      1.19 * Math.pow((i + 0.5) / 86, 1.23) * (0.94 + 0.09 * Math.sin(i * 7.7));
    return new T.Vector2(Math.cos(a), Math.sin(a)).multiplyScalar(radius);
  });
  for (const [index, site] of sites.entries()) {
    let polygon = rim;
    for (const other of sites) {
      if (site === other) continue;
      const normal = other.clone().sub(site);
      const offset = (other.lengthSq() - site.lengthSq()) * 0.5;
      const clipped: T.Vector2[] = [];
      polygon.forEach((a, j) => {
        const b = polygon[(j + 1) % polygon.length];
        const da = a.dot(normal) - offset,
          db = b.dot(normal) - offset;
        if (da <= 0) clipped.push(a);
        if (da > 0 !== db > 0) clipped.push(a.clone().lerp(b, da / (da - db)));
      });
      polygon = clipped;
    }
    polygon.forEach((a, j) => {
      const b = polygon[(j + 1) % polygon.length];
      const edge = b.clone().sub(a);
      if (edge.lengthSq() < 1e-12) return;
      const height = Math.abs(edge.cross(site.clone().sub(a))) / edge.length();
      for (const v of [site, a, b]) {
        vertices.push(v.x, v.y, 0);
        centres.push(site.x, site.y, 0);
        indices.push(index);
        distances.push(v === site ? height : 0, 0);
      }
    });
  }
  const geo = new T.BufferGeometry();
  for (const [name, data, itemSize] of [
    ["position", vertices, 3],
    ["uv", distances, 2],
    ["pivot", centres, 3],
    ["tile", indices, 1],
  ] as const)
    geo.setAttribute(name, new T.Float32BufferAttribute(data, itemSize));
  geo.computeVertexNormals();
  fx.layer(
    geo,
    `
 id=tile;
 seed=vec3(hash(vec2(tile,4.)),hash(vec2(tile,18.)),hash(vec2(tile,73.)));
 float start=.348+length(pivot)*.185;
 float fly=sat((p-start)/(.53+.24*seed.z));
 float u=(1.-pow(1.-fly,3.))*(1.-smoothstep(1.58+seed.x*.36,3.38,p));
 float drift=pulse(.47,.97,1.76,3.21)*sin((p-start)*2.5+id);
 vec3 v=(position-pivot)*(1.-u*.1);
 v.yz=spin(u*twist*(seed.y-.5)*4.+drift*.25)*v.yz;
 v.xz=spin(u*twist*(seed.x-.5)*4.)*v.xz;
 pos=v+pivot+u*split*normalize(pivot)*(.14+.85*seed.y)*(1.38-.54*length(pivot));
 pos.z+=u*depth*(seed.z-.26)*1.5+drift*.12;
 `,
    `
 float d=st.x;
 float e=1.-smoothstep(.001,.008+fwidth(d)*.74,d);
 vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
 vec3 v=reflect(normalize(point3-cameraPosition),n);
 float a=dot(v,normalize(vec3(.59,.83,.1)));
 float band=bell(a-.17,.064)+.55*bell(a+.38,.17);
 float crack=pulse(.11,.24,2.32,3.6)*smoothstep(.052,.19,p-length(point3.xy)*.136);
 float refraction=a+dot(point3.xy,vec2(.71,-.49))*.37;
 float glimmer=bell(refraction+.21,.036)+bell(refraction-.31,.013);
 vec3 glass=mix(vec3(.004,.003,.046),tint,sq(.24+.25*v.y))+
   (band+.56*bell(refraction-.36,.127))*(tint+.26)+vec3(.56,.05,.43)*bell(a-.27,.072);
 float reflectedStar=bell(length(v.xy-vec2(.3,-.16)),.17);
 glass+=vec3(.14,.08,.72)*reflectedStar+vec3(.63,.81,1.15)*glimmer+tint*.26*bell(d-.018,.008)*crack;
 col=glass+e*rim*mix(tint,vec3(1.,.33,.84),seed.x)*crack*(.5+1.2*seed.y);
 `,
    "solid",
    1,
    `
 #ifdef IS_VERTEX
 attribute vec3 pivot;
 attribute float tile;
 #endif
 `,
  );
  fx.disk(
    `pos=vec3(q*1.29,-.51);`,
    `
 float dust=fbm(spin(t*.17+r*4.)*q*3.3);
 float ring=bell(r-.42-.09*sin(3.*angle+r*9.-t),.15);
 float stars=hash(floor(q*82.));
 col=vec3(.018,.008,.059)+vec3(.62,.032,1.1)*pow(dust,2.7)+tint*(bell(r,.16)+.33*ring*dust+bell(r-.975,.012));
 col+=step(.982,stars)*bell(length(fract(q*82.)-.5),.19);
 opacity=pulse(.05,.58,2.73,3.58);
 `,
    1,
    "glass",
  );
  fx.flare(
    `
 float a=seed.x*tau;
 float u=pulse(.24,.88,1.66,3.33);
 pos=vec3(polar(a)*(.1+1.75*seed.y)*u,(seed.z-.18)*depth*u);
 radius=vec2(.014+.17*pow(seed.z,8.))*u;
 `,
    `col=tint*1.72+.51;opacity=glint(spin(id+t*.5)*q)*sq(sin(t*4.+id));`,
    116,
  );
  fx.flare(
    `pos.z=.19;radius=vec2(1.64,.64);`,
    `
 col=tint*2.+.8;opacity=pulse(.289,.37,.397,.683)*glint(q);
 `,
  );
  return fx.finish();
}
