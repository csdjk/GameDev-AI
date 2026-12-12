import { sampleStudioCurve } from "./studio-color-transform";

const inset = 9;
const colors = { master: "#e6ecf2", red: "#ff8a80", green: "#8ed8a1", blue: "#8bbfff" };

export function mountCurveEditor() {
  const sliders = ["shadows", "midtones", "highlights"].map(key =>
    document.querySelector<HTMLInputElement>("#control-" + key));
  const row = sliders[0]?.closest(".control-row");
  if (!row) return;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  // Every point is also exposed as a labeled keyboard-accessible slider and number field.
  canvas.className = "studio-curve-editor";
  canvas.setAttribute("aria-hidden", "true");
  row.before(canvas);
  let channel: keyof typeof colors = "master", points: readonly number[] = [.25, .5, .75];
  function paint() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height || !ctx) return;
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(width*dpr);
    canvas.height = Math.round(height*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const x = (f: number) => inset + f*(width-2*inset);
    const y = (f: number) => height-inset - f*(height-2*inset);
    ctx.strokeStyle = "#30383f";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i=0;i<=4;i++) {
      ctx.moveTo(x(i/4),y(0)); ctx.lineTo(x(i/4),y(1));
      ctx.moveTo(x(0),y(i/4)); ctx.lineTo(x(1),y(i/4));
    }
    ctx.stroke();
    ctx.strokeStyle = "#67717c";
    ctx.setLineDash([3,4]); ctx.beginPath(); ctx.moveTo(x(0),y(0)); ctx.lineTo(x(1),y(1)); ctx.stroke();
    ctx.setLineDash([]); ctx.strokeStyle = colors[channel]; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x(0),y(0));
    for (let i=1;i<=128;i++) ctx.lineTo(x(i/128),y(sampleStudioCurve(i/128,points)));
    ctx.stroke();
    ctx.fillStyle = colors[channel];
    points.forEach((v,i) => { ctx.beginPath(); ctx.arc(x((i+1)/4),y(v),4,0,2*Math.PI); ctx.fill(); });
  }
  const observer = new ResizeObserver(paint);
  observer.observe(canvas);
  let active = -1, pointer: number | undefined;
  function move(event: PointerEvent) {
    if (event.pointerId !== pointer) return;
    const field = sliders[active];
    if (!field) return;
    const box = canvas.getBoundingClientRect();
    const y = (box.bottom - event.clientY - inset)/(box.height - 2*inset);
    field.value = String(Math.round(Math.max(0,Math.min(1,y))*100)/100);
    field.dispatchEvent(new Event("input",{bubbles:true}));
  }
  function end(event: PointerEvent) {
    if (event.pointerId !== pointer) return;
    sliders[active]?.dispatchEvent(new Event("change",{bubbles:true}));
    pointer = undefined; active = -1;
  }
  canvas.onpointerdown = event => {
    if (pointer !== undefined || event.button !== 0) return;
    const box = canvas.getBoundingClientRect();
    const x = (event.clientX - box.left - inset)/(box.width - 2*inset);
    active = Math.max(0,Math.min(2,Math.round(x*4)-1));
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer); move(event);
  };
  canvas.onpointermove = move;
  canvas.onpointerup = canvas.onlostpointercapture = end;
  return {
    draw(values: readonly number[], c: keyof typeof colors) { points = values; channel = c; paint(); },
    dispose() { observer.disconnect(); canvas.remove(); },
  };
}
