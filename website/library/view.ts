import { localLanguage, translate as t } from "../language";
import { siteHeader } from "../ui/navigation";
import { icon, type ActionIcon } from "../ui/action-icons";

export const el = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const glyph = (name: ActionIcon) => icon(name).outerHTML;
const symbol = (path: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
export const arrow = symbol("m6 9 6 6 6-6");
const step = (next: boolean) => symbol(next ? "M18 5v14M6 5l9 7-9 7z" : "M6 5v14M18 5l-9 7 9 7z");
function button(id: string, svg: string, label: string, text = false) {
  return `<button type="button" id="${id}" aria-label="${label}" title="${label}">${svg}${text ? `<span>${label}</span>` : ""}</button>`;
}

function panel(key: string, label: string, placeholder: string) {
  return `<aside class="rail" id="${key}" aria-label="${label}">
    <div class="rail-head"><h2>${label}</h2><span id="${key}-count"></span>
    ${button(key + "-close", glyph("close"),t("Close","关闭"))}</div>
    <label class="find">${glyph("search")}<input type="search" id="${key}-query" autocomplete="off" aria-label="${placeholder}" placeholder="${placeholder}"></label>
    <div class="rail-body" id="${key}-list"></div>
  </aside>`;
}

export function mount() {
  const title = t("Models and animations", "模型与动画");
  document.title = title + " · GameDev-AI";
  el("app").innerHTML = siteHeader("library", localLanguage()) + `
    <main class="model-library" id="main-content" tabindex="-1">
      <div class="library-head">
        <h1>${title}</h1>
        <a id="original" hidden>${t("View effect","查看原效果")}${glyph("external")}</a>
        ${button("use-motion",glyph("shader"),t("Copy code","复制调用代码"),true)}
        ${button("share",symbol("M10 13a5 5 0 0 0 7.45.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.72M14 11a5 5 0 0 0-7.45-.54l-3 3a5 5 0 0 0 7.07 7.07l1.72-1.72"),t("Copy link","复制链接"))}
      </div>
      <div class="pickers">
        <button id="pick-models">${glyph("scene")}<span></span>${arrow}</button>
        <button id="pick-motions">${glyph("play")}<span></span>${arrow}</button>
      </div>
      <div class="desk">
        ${panel("models",t("Models","模型"),t("Search models","搜索模型"))}
        <section id="player" aria-label="${t("3D preview","三维预览")}">
          <div class="viewport">
            <canvas id="subject" aria-label="${t("Drag to orbit, scroll to zoom","拖动旋转，滚轮缩放")}"></canvas>
            <div class="stage-heading"><b id="actor-name"></b><span id="motion-name"></span></div>
            <div class="view-tools">
              ${button("close-up",symbol("M18 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM16 15l5 6M8 10h6m-3-3v6"),t("Close-up","近看动作"))}
              <label title="${t("Camera view","切换视角")}">${glyph("rotate")}
                <select id="view" aria-label="${t("Camera view","切换视角")}">
                  <option value="home">${t("Default view","默认视角")}</option><option value="front">${t("Front","正面")}</option>
                  <option value="side">${t("Side","侧面")}</option><option value="back">${t("Back","背面")}</option>
                </select>
              </label>
              ${button("reset-view",glyph("focus"),t("Reset view","重置视角"))}
              ${button("focus",glyph("expand"),t("Expand preview","放大预览"))}
            </div>
            <div id="notice" role="status"><span></span><button hidden id="retry">${t("Retry","重试")}</button></div>
          </div>
          <div id="transport" hidden>
            <input type="range" id="seek" step="any" value="0" min="0" max="1" aria-label="${t("Animation timeline","动画进度")}">
            <div class="playback">
              ${button("prev",step(false),t("Previous frame","上一帧"))}
              ${button("play",glyph("play"),t("Play","播放"))}
              ${button("next",step(true),t("Next frame","下一帧"))}
              <output id="time"><span id="now"></span> / <span id="duration"></span></output>
              ${button("loop",glyph("loop"),t("Loop","循环播放"))}
              <label class="speed"><select id="speed" aria-label="${t("Playback speed","播放速度")}">
                ${[.1,.25,.5,.75,1,1.5,2].map(x => `<option value="${x}">${x}×</option>`).join("")}</select>${arrow}
              </label>
            </div>
          </div>
        </section>
        ${panel("motions",t("Animations","动画"),t("Search animations","搜索动画"))}
      </div>
      <dialog id="chooser"></dialog>
      <dialog id="manual"><div>${t("Copy manually","请手动复制")}${button("close-copy",glyph("close"),t("Close","关闭"))}</div>
        <textarea readonly></textarea></dialog>
      <div id="feedback" role="status" hidden></div>
    </main>`;
}
