import * as T from "three";
import { mountEditingTools } from "./workspace-ui";
import type { SceneResources } from "./viewer";
import type { UnityBehaviour } from "../unity-assets/types";
import { bindCanvasTap } from "../ui/canvas-tap";
import { parameterText } from "../ui/parameter-language";
import type { ParameterHistory } from "../ui/parameter-history-core";
import { bindNumberEntry } from "../ui/number-entry";
const values = (b: UnityBehaviour, key: string) =>
  b.properties.find((p) => p.name === key)?.value;
type Ref = { node: number };
export function installGeometryLesson(
  data: SceneResources,
  host: HTMLElement,
  camera: T.Camera,
  edits?: ParameterHistory,
) {
  for (let i = 0; i < data.nodes.length; i++) {
    const n = data.manifest.nodes[i],
      root = data.nodes[i];
    for (const b of n.behaviours) {
      if (!n.active || !b.enabled) continue;
      if (b.type === "BezierMesh") {
        const groups = ["control1", "control2", "control3", "control4"].map(
          (name) =>
            ((values(b, name) ?? []) as Ref[])
              .map((r) => data.nodes[r.node])
              .filter(Boolean),
        );
        if (groups.some((g) => g.length !== 4)) continue;
        const raw = values(b, "mat");
        const material =
          data.materials.get(
            typeof raw === "string"
              ? raw
              : ((raw as { id?: string })?.id ?? ""),
          ) ?? new T.MeshStandardMaterial({ color: 0xbcbcbc });
        const mesh = new T.Mesh(new T.BufferGeometry(), material);
        root.children
          .filter((c) => c instanceof T.Mesh)
          .forEach((c) => (c.visible = false));
        root.add(mesh);
        const wrap = document.createElement("div");
        wrap.className = "edit-bar";
        const choose = document.createElement("select"),
          height = document.createElement("input"),
          steps = document.createElement("input");
        choose.id = "bezier-point";
        const pointCaption = document.createElement("label");
        pointCaption.htmlFor = choose.id;
        parameterText(pointCaption, "Control point", "控制点");
        height.type = steps.type = "range";
        steps.min = "2";
        steps.max = "100";
        steps.value = String(values(b, "smoothness") ?? 20);
        steps.step = "1";
        height.id = "bezier-height";
        steps.id = "bezier-segments";
        const all = groups.flat(),
          starts = all.map((p) => p.position.y),
          points = groups.map((group) =>
            group.map((p) => p.getWorldPosition(new T.Vector3())),
          );
        const bounds = new T.Box3().setFromPoints(points.flat()),
          extent = Math.max(1, bounds.getSize(new T.Vector3()).length() / 3);
        all.forEach((p, i) => choose.add(new Option(p.name, String(i))));
        function resetHeight() {
          const i = +choose.value;
          height.min = String(starts[i] - extent);
          height.max = String(starts[i] + extent);
          height.step = "any";
          height.value = String(all[i].position.y);
          const fresh = document.createElement("input");
          fresh.setAttribute("aria-labelledby", height.id + "-label");
          heightNumber.replaceWith(fresh);
          heightNumber = fresh;
          refreshHeight = bindNumberEntry(fresh, height, { min: +height.min, max: +height.max, step: extent / 100 },
            () => all[+choose.value].position.y, next => {
              height.value = String(next);
              applyHeight();
            }, false);
        }
        const weight = (i: number, t: number) =>
          i === 0
            ? (1 - t) ** 3
            : i === 1
              ? 3 * t * (1 - t) ** 2
              : i === 2
                ? 3 * t * t * (1 - t)
                : t * t * t;
        function build() {
          const count = +steps.value,
            pts: number[] = [],
            idx: number[] = [],
            v = new T.Vector3();
          groups.forEach((g, j) =>
            g.forEach((p, k) => p.getWorldPosition(points[j][k])),
          );
          for (let x = 0; x <= count; x++)
            for (let y = 0; y <= count; y++) {
              v.set(0, 0, 0);
              for (let j = 0; j < 4; j++)
                for (let k = 0; k < 4; k++)
                  v.addScaledVector(
                    points[j][k],
                    weight(j, y / count) * weight(k, x / count),
                  );
              pts.push(v.x, v.y, v.z);
              const a = x * (count + 1) + y;
              if (x < count && y < count)
                idx.push(
                  a,
                  a + count + 2,
                  a + 1,
                  a,
                  a + count + 1,
                  a + count + 2,
                );
            }
          const next = new T.BufferGeometry();
          next.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
          next.setIndex(idx);
          next.computeVertexNormals();
          mesh.geometry.dispose();
          mesh.geometry = next;
        }
        function controlRow(slider: HTMLInputElement, number: HTMLInputElement, en: string, cn: string) {
          const row = document.createElement("div"), label = document.createElement("label");
          row.className = "brush-setting parameter-slider-row";
          label.htmlFor = slider.id;
          label.id = slider.id + "-label";
          parameterText(label, en, cn);
          number.setAttribute("aria-labelledby", label.id);
          row.append(label, slider, number);
          return row;
        }
        let heightNumber = document.createElement("input"), refreshHeight = () => {};
        const stepNumber = document.createElement("input");
        wrap.append(pointCaption, choose, controlRow(height, heightNumber, "Point height", "控制点高度"),
          controlRow(steps, stepNumber, "Segments", "细分段数"));
        const tools = mountEditingTools(host, wrap, { en: "Bézier surface", zh: "贝塞尔曲面" }, edits);
        const changes = all.map((point, index) => {
          function write(value: number) {
            point.position.y = value;
            if (+choose.value === index) { height.value = String(value); refreshHeight(); }
            build();
          }
          return edits?.toolValue(point, () => point.position.y, write) ?? write;
        });
        function applyHeight() { changes[+choose.value](+height.value); }
        let segments = +steps.value;
        function writeSteps(value: number) { segments = value; steps.value = String(value); refreshSteps(); build(); }
        const changeSteps = edits?.toolValue(steps, () => segments, writeSteps) ?? writeSteps;
        const refreshSteps = bindNumberEntry(stepNumber, steps, { min: 2, max: 100, step: 1 },
          () => segments, changeSteps, true);
        choose.onchange = resetHeight;
        height.oninput = applyHeight;
        steps.oninput = () => changeSteps(+steps.value);
        resetHeight();
        build();
        return {
          name: b.type,
          dispose() {
            tools.remove();
            mesh.removeFromParent();
            mesh.geometry.dispose();
            if (![...data.materials.values()].includes(material))
              material.dispose();
          },
        };
      }
      if (b.type === "RayCrossTriangle") {
        const refs = (values(b, "lineDir") ?? []) as Ref[],
          a = data.nodes[refs[0]?.node],
          z = data.nodes[refs[1]?.node];
        if (!a || !z) continue;
        const p0 = new T.Vector3(-30, 0, 0),
          p1 = new T.Vector3(-30, 100, -10),
          p2 = new T.Vector3(100, 0, 10);
        const geometry = new T.BufferGeometry().setFromPoints([p0, p2, p1]);
        geometry.computeVertexNormals();
        const mat = new T.MeshStandardMaterial({ color: 0xbcbcbc });
        const triangle = new T.Mesh(geometry, mat);
        root.add(triangle);
        const solid = new T.SphereGeometry(1.5, 20, 15),
          green = new T.MeshStandardMaterial({ color: 0x00ff00 }),
          hit = new T.Mesh(solid, green);
        data.scene.add(hit);
        const canvas = host.querySelector("canvas")!,
          pointer = new T.Raycaster(),
          v = new T.Vector3(),
          end = new T.Vector3();
        const update = () => {
          a.getWorldPosition(v);
          z.getWorldPosition(end);
          const ray = new T.Ray(v, end.sub(v).normalize());
          const crossing = ray.intersectTriangle(
            p0,
            p1,
            p2,
            false,
            hit.position,
          );
          hit.visible = !!crossing;
        };
        const colliders = data.nodes.filter((g) =>
          g.userData.unity?.components.some((c: string) => c.endsWith("Collider")));
        const ndc = new T.Vector2();
        const release = bindCanvasTap(canvas, ({ x, y }) => {
          pointer.layers.mask = camera.layers.mask;
          pointer.setFromCamera(ndc.set(x * 2 - 1, y * 2 - 1), camera);
          const chosen = pointer.intersectObjects(colliders, true)[0];
          if (chosen) {
            z.position.copy(
              z.parent
                ? z.parent.worldToLocal(chosen.point.clone())
                : chosen.point,
            );
            update();
          }
        });
        update();
        return {
          name: b.type,
          interactionHint: { en: "Tap a collider to aim the ray", zh: "点按碰撞体，改变射线方向" },
          dispose() {
            release();
            triangle.removeFromParent();
            hit.removeFromParent();
            [geometry, mat, solid, green].forEach((o) => o.dispose());
          },
        };
      }
    }
  }
  return null;
}
