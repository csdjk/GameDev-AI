export interface Asset {
  id: string;
  path: string;
}
interface RecordBase extends Asset {
  name: string;
  group: string;
}
export interface Study extends RecordBase {
  kind: "scene";
  programs: string[];
  scripts: Asset[];
  materials: Asset[];
  models: Asset[];
  textures: Asset[];
}
export interface Property {
  key: string;
  label: string;
  type: string;
  default: string;
}
export interface Program extends RecordBase {
  kind: "shader" | "compute";
  shaderName: string;
  properties: Property[];
  kernels: string[];
  scenes: string[];
}
export type Item = Study | Program;
export interface Archive {
  source: string;
  revision: string;
  modules?: { path: string; url: string; revision: string }[];
  groups: Record<string, string>;
  scenes: Study[];
  programs: Program[];
  /** Source-only inputs retained for active previews; these are not gallery routes. */
  dependencies?: { scenes: Study[]; programs: Program[] };
}
