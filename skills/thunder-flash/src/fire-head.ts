import * as T from "three";

// A sectional loft gives each antler, whisker and brush-shaped plate a
// closed cross section. The same markings wrap around to its far side.
type Section = [x: number, y: number, z: number, radius: number, depth?: number];
type Paint = T.ColorRepresentation[];
const dark = 0x361020, red = 0xad2b06, copper = 0xf56203, gold = 0xffba12;
const ivory = new T.Color(1.45, 1.29, 0.63);
const fire = [dark, red, copper, gold, ivory, gold, dark];
const amber = [dark, 0x8b1a0b, 0xf74803, 0xff9000, gold, ivory, dark];
const white = [red, gold, ivory, new T.Color(2.45, 2.21, 1.63), ivory, gold, red];
const obsidian = Array<number>(7).fill(0x130f23);
const widths = [-1, -0.85, -0.62, -0.26, 0.26, 0.69, 0.89, 1];

function plates(material: T.ShaderMaterial) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  function sweep(palette: Paint, points: Section[], symmetric = true) {
    const bands = palette.map(c => new T.Color(c));
    for (const side of symmetric ? [1, -1] : [1]) {
      for (let i = 0; i < points.length; ++i) {
        const [x, y, z, r, depth = r * 0.66] = points[i];
        const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const size = r / Math.hypot(dx, dy);
        for (const face of [1, -1]) {
          for (let j = 0; j < bands.length; ++j) {
            const n = positions.length / 3;
            for (const v of [widths[j], widths[j + 1]]) {
              positions.push((x - dy * size * v) / 100, (y + dx * size * v) / 100,
                side * (z + face * depth * Math.sqrt(1 - v * v)) / 100);
              colors.push(bands[j].r, bands[j].g, bands[j].b);
            }
            if (i) {
              const prev = n - 4 * bands.length;
              if (i > 1) indices.push(prev, prev + 1, n);
              if (i + 1 < points.length) indices.push(n, prev + 1, n + 1);
            }
          }
        }
      }
    }
  }
  function mesh() {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    return new T.Mesh(geo, material);
  }
  return { sweep, mesh };
}

export function fireHead() {
  const root = new T.Group();
  root.name = "Thunder dragon";
  const frame = { value: 0 }, erosion = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { frame, erosion },
    side: T.DoubleSide,
    vertexColors: true,
    vertexShader: `
      uniform float frame,erosion;
      varying vec3 paint,local;
      void main(){
        local=position;
        vec3 p=position;
        float fringe=smoothstep(.25,1.5,p.x);
        float phase=frame*.31-5.2*p.x+3.1*p.y+4.1*p.z;
        p.y+=fringe*(.104*sin(phase)+.05*sin(phase*1.6));
        p.z+=fringe*.124*cos(phase);
        p.x+=erosion*.26*(1.+sin(46.*p.y+2.3*p.z));
        paint=color;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      uniform float frame,erosion;
      varying vec3 paint,local;
      void main(){
        vec3 c=paint;
        if(erosion>.0){
          float rip=.48-.19*local.x+.125*sin(29.*local.y+4.*local.x+frame*.29)
            +.077*cos(57.*local.y-7.*local.x+local.z*3.)+.055*sin(133.*local.y+local.x*10.);
          if(rip<erosion)discard;
          c+=vec3(2.6,1.6,.35)*(1.-smoothstep(.0,.065,rip-erosion));
        }
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const skull = plates(material), jaw = plates(material);
  const h = skull.sweep, j = jaw.sweep;

  // Flared nose, a short concave bridge and a faceted crown.
  h(amber, [[-130,8,0,0],[-120,10,0,13,16],[-108,10,0,15,19],[-90,7,0,10,14],
    [-71,9,0,12,18],[-54,11,0,21,24],[-28,9,0,30,30],[-4,4,0,35,33],
    [25,4,0,28,28],[54,4,0,18,19],[73,12,0,0]], false);
  h(white, [[-128,10,7,0],[-117,24,9,4],[-106,23,9,3],[-89,16,7,2],[-70,21,10,4],[-54,34,10,0]]);
  h(obsidian, [[-124,10,16,0],[-117,16,18,4],[-110,17,19,3],[-105,15,17,0]]);
  h(fire, [[-128,6,13,0],[-112,1,18,5],[-86,1,17,5],[-61,-4,20,4],[-43,-4,26,5],[-21,-12,28,0]]);
  h(obsidian, [[-83,0,0,0],[-56,-8,0,12,15],[-28,-9,0,15,24],[-3,-5,0,10,19],[17,-6,0,0]], false);
  h(amber, [[-64,-6,17,0],[-38,-12,25,5],[-18,-10,29,9],[13,-4,33,8],[42,10,28,0]]);

  // Recessed turquoise eyes retain their outline when the gold is very hot.
  const cyan = new T.Color(0.17, 2.78, 3.54);
  h(obsidian, [[-69,7,20,0],[-52,10,28,10],[-31,15,33,14],[-9,22,34,8],[9,35,27,0]]);
  h([dark,0x006979,0x00fada,cyan,0x00eeff,0x147595,dark],
    [[-61,8,30,0],[-46,10,37,5],[-34,15,39,8],[-18,22,37,4],[0,29,35,0]]);
  h(obsidian, [[-38,7,45,0],[-39,14,46,2.7],[-39,21,45,0]]);
  h(white, [[-63,11,24,0],[-50,22,34,5],[-24,35,34,8],[4,42,31,5],[29,54,29,0]]);
  h(fire, [[-63,4,25,0],[-47,-1,32,4],[-26,3,35,3],[10,20,34,0]]);
  h(white, [[-43,-4,26,0],[-17,-9,34,5],[9,3,35,5],[40,7,31,0]]);
  h(amber, [[-34,27,0,0],[-17,38,0,10,15],[6,50,0,5,9],[19,64,0,0]], false);
  for (const [x, length] of [[-114,23],[-102,13],[-91,9],[-82,10],[-72,12],[-60,14]]) {
    h(white, [[x - 6,2,13,0],[x,-3,14,4.6],[x+2,-0.66*length,14,2.9],[x+6,-length,13,0]]);
  }
  // The mouth hinge carries the lower teeth, beard and the tongue as a unit.
  j(amber, [[-117,-25,0,0],[-110,-34,0,7,12],[-89,-39,0,10,15],
    [-55,-33,0,12,19],[-28,-25,0,13,18],[-12,-10,0,0]], false);
  j(white, [[-116,-29,8,0],[-103,-40,14,4],[-75,-43,18,4],[-53,-39,18,4],[-21,-19,21,0]]);
  j(fire, [[-109,-35,11,0],[-89,-49,13,7],[-52,-50,17,6],[-16,-42,19,0]]);
  j([dark,red,red,0xff4a2d,0xff9773,red,dark], [[-103,-27,0,0],[-81,-28,0,4,7],
    [-53,-20,0,8,10],[-21,-16,0,0]], false);
  for (const [x, y, length] of [[-102,-34,16],[-91,-34,11],[-78,-32,10],[-67,-30,10],[-56,-27,9]]) {
    j(white, [[x-6,y-3,14,0],[x,y,15,4],[x+1,y+length*.55,14,2.6],[x+4,y+length,12,0]]);
  }
  // Branch tips, angular flame tufts and long whiskers are paired in depth.
  h(fire, [[-29,23,11,0],[-12,41,19,10],[13,52,24,8],[47,75,38,6],[86,97,56,0]]);
  h(white, [[3,45,22,0],[21,60,27,5],[23,81,35,3],[38,98,43,0]]);
  h(white, [[25,54,29,0],[48,66,35,4],[72,68,42,0]]);
  h(amber, [[-8,16,19,0],[21,26,29,13],[63,48,43,0]]);
  h(white, [[-12,31,26,0],[24,36,29,6],[66,52,42,0]]);
  for (let i = 0; i < 7; i++) {
    const y = 24 - i * 9, rise = 44 - i * 13, z = 29 + 5 * Math.sin(i * 0.73);
    const length = 123 + 33 * Math.sin(5 * i + 1);
    h(i % 2 ? amber : fire, [[-22,y,z,0],[17,y*.8,z,13],[52,y+.34*rise,z+6,12],
      [47,y+.14*rise,z+6,8],[84,y+.38*rise,z+4,7],[length,y+rise,z+3,0]]);
    h(white, [[8,y+5,z+6,0],[38,y+4+.21*rise,z+11,3],[92,y+rise*.51,z+8,0]]);
  }
  h(white, [[-115,8,20,0],[-132,2,24,3],[-143,-12,31,2.6],[-138,-34,39,2.2],[-116,-52,47,2],
    [-82,-65,50,1.9],[-44,-60,53,1.8],[4,-41,54,1.6],[40,-43,54,1.35],[76,-58,57,1],[108,-55,58,0]]);
  h(fire, [[-114,16,16,0],[-134,22,23,2.2],[-146,39,28,0]]);

  const head = skull.mesh(), chin = jaw.mesh();
  chin.geometry.translate(.28, .14, 0);
  chin.position.set(-.28, -.14, 0);
  root.add(head, chin);
  return {
    root,
    pose(f: number, opening: number, burn: number) {
      frame.value = f;
      erosion.value = burn;
      chin.rotation.z = -0.19 + 0.42 * opening;
    },
    dispose() {
      head.geometry.dispose();
      chin.geometry.dispose();
      material.dispose();
    },
  };
}
