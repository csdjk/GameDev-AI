import * as T from "three";
import type { SceneResources } from "./viewer";
import type { UnityBehaviour } from "../unity-assets/types";
import { localLanguage } from "../language";
const values = (b: UnityBehaviour, key: string) =>
  b.properties.find((p) => p.name === key)?.value;
type Ref = { node: number };
export function installGeometryLesson(
  data: SceneResources,
  host: HTMLElement,
  camera: T.Camera,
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
        const zh = localLanguage() === "zh";
        choose.ariaLabel = zh ? "控制点" : "Control point";
        height.type = steps.type = "range";
        steps.min = "2";
        steps.max = "100";
        steps.value = String(values(b, "smoothness") ?? 20);
        steps.ariaLabel = zh ? "细分段数" : "Segments";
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
          height.step = String(extent / 100);
          height.value = String(all[i].position.y);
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
        const h = document.createElement("label"),
          s = document.createElement("label");
        h.textContent = zh ? "控制点高度" : "Point height";
        s.textContent = zh ? "细分段数" : "Segments";
        h.append(height);
        s.append(steps);
        wrap.append(choose, h, s);
        (host.closest(".viewport") ?? host).after(wrap);
        choose.onchange = resetHeight;
        height.oninput = () => {
          all[+choose.value].position.y = +height.value;
          build();
        };
        steps.oninput = build;
        resetHeight();
        build();
        return {
          name: b.type,
          dispose() {
            wrap.remove();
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
        const move = (e: PointerEvent) => {
          if (!(e.buttons & 1)) return;
          const bb = canvas.getBoundingClientRect();
          pointer.setFromCamera(
            new T.Vector2(
              ((e.clientX - bb.left) / bb.width) * 2 - 1,
              1 - (2 * (e.clientY - bb.top)) / bb.height,
            ),
            camera,
          );
          const colliders = data.nodes.filter((g) =>
            g.userData.unity?.components.some((c: string) =>
              c.endsWith("Collider"),
            ),
          );
          const chosen = pointer.intersectObjects(colliders, true)[0];
          if (chosen) {
            z.position.copy(
              z.parent
                ? z.parent.worldToLocal(chosen.point.clone())
                : chosen.point,
            );
            update();
          }
        };
        canvas.addEventListener("pointerdown", move);
        canvas.addEventListener("pointermove", move);
        update();
        return {
          name: b.type,
          dispose() {
            canvas.removeEventListener("pointerdown", move);
            canvas.removeEventListener("pointermove", move);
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
