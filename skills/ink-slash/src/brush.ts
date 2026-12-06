import * as T from "three";
// Draw individual bristles once. The red channel stores ink density.
export function brush() {
  const c = document.createElement("canvas");
  c.width = 1536;
  c.height = 384;
  const g = c.getContext("2d")!;
  let seed = 73;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = "black";
  g.fillRect(0, 0, c.width, c.height);
  g.lineCap = "round";
  for (let i = 0; i < 2100; i++) {
    const offset = (rand() + rand() - 1) * 0.51,
      start = rand() ** 3 * 0.44,
      end = 1 - rand() ** 4 * 0.42,
      phase = rand() * 6.28;
    g.strokeStyle = "rgba(255,255,255," + (0.12 + rand() * 0.65) + ")";
    g.lineWidth = 0.45 + rand() ** 4 * 4;
    g.beginPath();
    for (let j = 0; j <= 85; j++) {
      const u = start + ((end - start) * j) / 85;
      const width = Math.pow(Math.sin(Math.PI * u), 0.65) * (0.55 + 0.78 * u);
      const y =
        0.49 +
        width *
          (offset +
            0.026 * Math.sin(19 * u + offset * 10) +
            0.011 * Math.sin(31 * u + phase)) +
        0.04 * Math.sin(7 * u);
      const x = u * 1536,
        v = y * 384 + rand() * 1.7;
      if (!j || rand() < 0.045) g.moveTo(x, v);
      else g.lineTo(x, v);
    }
    g.stroke();
  }
  for (let i = 0; i < 300; i++) {
    const offset = rand() - 0.5,
      start = rand() * 0.88,
      length = 0.03 + rand() ** 2 * 0.48;
    g.strokeStyle = "rgba(0,0,0," + (0.3 + rand() * 0.7) + ")";
    g.lineWidth = 0.6 + rand() ** 5 * 6;
    g.beginPath();
    for (let j = 0; j <= 40; j++) {
      const u = Math.min(1, start + (length * j) / 40),
        width = Math.sin(Math.PI * u) ** 0.65 * (0.55 + 0.78 * u);
      g.lineTo(
        u * 1536,
        384 *
          (0.49 +
            width * (offset + 0.026 * Math.sin(19 * u + offset * 10)) +
            0.04 * Math.sin(7 * u)) +
          rand(),
      );
    }
    g.stroke();
  }
  for (let i = 0; i < 3200; i++) {
    const u = rand(),
      v = 0.5 + (rand() - 0.5) * Math.sin(Math.PI * u);
    g.fillStyle = rand() < 0.62 ? "#0006" : "#fff9";
    g.beginPath();
    g.ellipse(
      u * 1536,
      v * 384,
      1 + rand() ** 4 * 19,
      0.25 + rand() ** 5 * 2,
      0,
      0,
      7,
    );
    g.fill();
  }
  return new T.CanvasTexture(c);
}
export const vertexShader = `
varying vec2 p;
void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
export const fragmentShader = `
uniform sampler2D ink;
uniform vec3 tint;
uniform float head,fade,dry;
varying vec2 p;
float hash(vec2 v){return fract(sin(dot(v,vec2(43.3,91.7)))*43758.54);}
void main(){
 float grain=hash(floor(p*vec2(960.,280.)));
 float density=texture2D(ink,p).r;
 float streak=texture2D(ink,vec2(.12+p.x*.64,fract(p.y*1.83+.21))).r;
 float edge=1.-smoothstep(head-.055,head,p.x+.025*grain);
 float erosion=fade*(1.4-p.x*.42)+dry*(.86-streak)*.91;
 float a=edge*smoothstep(.13,.68,density-erosion-grain*(.09+fade*.45))*(1.-fade);
 gl_FragColor=vec4(tint*(.7+grain*.5),a);
 #include <colorspace_fragment>
}`;
