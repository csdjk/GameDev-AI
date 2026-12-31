import * as T from "three";
import { staticObject } from "./object";
import type { LibraryModel } from "./types";

export const weapons: readonly LibraryModel[] = [
  {
    id: "tide-blade", group: "weapon", zh: "水面斩 · 弧刀", en: "Tidal blade",
    motions: [],
    async create() {
      const { makeSword } = await import("../../skills/tide-cut/src/sword");
      const root = new T.Group();
      root.add(makeSword({ value: 0 }, false, true));
      root.rotation.z = Math.PI * .36;
      return staticObject(root);
    },
  },
  {
    id: "eclipse", group: "weapon", zh: "日蚀剑", en: "Eclipse", motions: [],
    async create() { return (await import("./field")).createEclipseModel(); },
  },
  {
    id: "ink-jian", group: "weapon", zh: "水墨长剑", en: "Ink jian", motions: [],
    async create() {
      const { createJian } = await import("../../skills/ink-slash/src/jian");
      const sword = createJian();
      sword.update(0, 0xff2914, 0);
      return staticObject(sword.group, sword.dispose);
    },
  },
  {
    id: "crimson-blade", group: "weapon", zh: "赤月剑", en: "Crimson blade", motions: [],
    async create() {
      const { weapon } = await import("../../skills/crimson-cross/src/weapon");
      const root = new T.Group();
      weapon(root, { value: .83 });
      return staticObject(root);
    },
  },
  {
    id: "cleave-blade", group: "weapon", zh: "瞬影重剑", en: "Cleave blade", motions: [],
    async create() {
      const { createCleaveSword } = await import("../../skills/perfect-parry/src/sword");
      const root = createCleaveSword();
      root.rotation.z = Math.PI * .36;
      return staticObject(root);
    },
  },
];
