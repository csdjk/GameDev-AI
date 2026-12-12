import * as T from "three";
import { parameterText } from "../ui/parameter-language";
import type { Values } from "./data";
import { mountCurveEditor } from "./curve-editor";
import { colorChart } from "./photography-studies";
import { disposeStudyGroup } from "./post-study-subjects";
import type { PostStudyContext } from "./post-studies";
import type { StudioColorStudy } from "./studio-color-transform";
import { setStudioEffectOverrides } from "./studio-panel";

type Study = "white-balance" | StudioColorStudy["type"];
const channels = ["r", "g", "b"] as const;

// Keep the output rows of the mixer and the three tonal ranges together in the inspector.
function groupRows(keys: string[], en: string, zh: string) {
  const rows = keys.map(key => document.getElementById("control-" + key)?.closest(".control-row"));
  if (!rows[0]) return;
  const group = document.createElement("fieldset");
  group.className = "studio-group";
  const legend = document.createElement("legend");
  parameterText(legend, en, zh);
  group.append(legend);
  rows[0].before(group);
  for (const row of rows) if (row) group.append(row);
}

export function createColorStudy({ scene, canvas }: PostStudyContext, study: Study) {
  const root = new T.Group();
  root.rotation.y = .65;
  scene.add(root);
  if (!scene.userData.studioReferenceImage) colorChart(root);
  if (study === "channel-mixer") {
    channels.forEach((c,i) => groupRows(channels.map(s => c+s),
      ["Red output", "Green output", "Blue output"][i], ["红色输出", "绿色输出", "蓝色输出"][i]));
  } else if (study === "lift-gamma-gain") {
    for (const [key, en, zh] of [["lift","Lift","暗部 Lift"],["gamma","Gamma","中间调 Gamma"],["gain","Gain","增益 Gain"]]) {
      groupRows(channels.map(c => key+c.toUpperCase()), en, zh);
    }
  }
  const graph = study === "color-curves" ? mountCurveEditor() : undefined;
  return {
    staticPreview: true,
    set(v: Values) {
      const enabled = v.enabled !== false;
      if (study === "white-balance") {
        setStudioEffectOverrides(canvas, {
          temperature: enabled ? Number(v.temperature) : 0, tint: enabled ? Number(v.tint) : 0,
        });
        return;
      }
      let grade: StudioColorStudy;
      if (study === "channel-mixer") {
        grade = { type: study, matrix: channels.flatMap(row => channels.map(col => Number(v[row + col]))) };
      } else if (study === "lift-gamma-gain") {
        const triplet = (key: string) => channels.map(c => Number(v[key + c.toUpperCase()]));
        grade = { type: study, lift: triplet("lift"), gamma: triplet("gamma"), gain: triplet("gain") };
      } else {
        const channel = v.channel === "red" || v.channel === "green" || v.channel === "blue" ? v.channel : "master";
        const points = [Number(v.shadows), Number(v.midtones), Number(v.highlights)];
        grade = { type: "color-curves", channel, points };
        graph?.draw(points, channel);
      }
      if (enabled) scene.userData.studioColorStudy = grade;
      else delete scene.userData.studioColorStudy;
    },
    update() {},
    dispose() {
      graph?.dispose();
      if (study === "white-balance") setStudioEffectOverrides(canvas, {});
      delete scene.userData.studioColorStudy;
      disposeStudyGroup(root);
    },
  };
}
