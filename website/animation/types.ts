import type { Box3, Object3D } from "three";

/** A standalone performer, sampled in seconds, without a stage, camera or effect. */
export interface Performance {
  readonly root: Object3D;
  readonly duration: number;
  /** Original animation key times, when present. Procedural motions are continuous. */
  readonly keyTimes?: readonly number[];
  readonly floor?: number;
  readonly bounds?: Box3;
  sample(seconds: number): void;
  dispose(): void;
}

export interface Motion {
  readonly id: string;
  readonly zh: string;
  readonly en: string;
  readonly source?: string;
  /** The technique within a multi-form source scene. */
  readonly sourceForm?: string;
  readonly aliases?: { zh: readonly string[]; en: readonly string[] };
  create(): Promise<Performance>;
}

/** The parent folder selects the rig and the filename supplies the stable ID. */
export type MotionEntry = Omit<Motion, "id">;

export interface LibraryModel {
  readonly id: string;
  readonly zh: string;
  readonly en: string;
  readonly group: "character" | "weapon" | "shape" | "mesh";
  readonly motions: readonly Motion[];
  /** Static models and the unanimated pose have duration 0. */
  create(): Promise<Performance>;
}
