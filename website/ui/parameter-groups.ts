import type { Language } from "../language";
import "./parameter-groups.css";

type Scope = "effect" | "scene";

export function mountParameterGroups(
  host: HTMLElement,
  effect: HTMLElement,
  scene: HTMLElement,
  lang: Language,
) {
  const panels = { effect, scene };
  const labels = lang === "zh"
    ? { effect: "效果参数", scene: "预览场景" }
    : { effect: "Effect parameters", scene: "Preview scene" };
  const scopes: Scope[] = ["effect", "scene"];
  const rail = document.createElement("div");
  rail.className = "parameter-scope-tabs";
  rail.setAttribute("role", "tablist");
  rail.setAttribute("aria-label", lang === "zh" ? "参数分类" : "Parameter categories");
  const heading = document.createElement("h3");
  heading.id = effect.id + "-scope-title";
  heading.className = "parameter-scope-title";
  const buttons = scopes.map(scope => {
    const button = document.createElement("button");
    button.type = "button";
    button.id = panels[scope].id + "-tab";
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", panels[scope].id);
    button.textContent = labels[scope];
    rail.append(button);
    return button;
  });
  host.classList.add("parameter-scopes");
  host.replaceChildren(rail, heading);
  let active: Scope = "effect";
  const scroll = { effect: 0, scene: 0 };
  function select(scope: Scope) {
    active = scope;
    scopes.forEach((name, i) => {
      const selected = name === scope;
      buttons[i].setAttribute("aria-selected", String(selected));
      buttons[i].tabIndex = selected ? 0 : -1;
      panels[name].hidden = !selected;
    });
  }
  function navigate(scope: Scope) {
    if (scope === active) return;
    const body = host.closest<HTMLElement>(".inspector-body");
    if (body) scroll[active] = body.scrollTop;
    select(scope);
    if (body) body.scrollTop = scroll[scope];
  }
  buttons.forEach((button, i) => {
    button.onclick = () => navigate(scopes[i]);
    button.onkeydown = event => {
      let next: number;
      switch (event.key) {
        case "ArrowLeft":
        case "ArrowRight": next = 1 - i; break;
        case "Home": next = 0; break;
        case "End": next = 1; break;
        default: return;
      }
      event.preventDefault();
      navigate(scopes[next]);
      buttons[next].focus({ preventScroll: true });
    };
  });
  function update(hasEffect: boolean, hasScene: boolean, preferred = active) {
    const both = hasEffect && hasScene;
    host.hidden = !hasEffect && !hasScene;
    rail.hidden = !both;
    heading.hidden = both;
    select(hasEffect && hasScene ? preferred : hasScene ? "scene" : "effect");
    heading.textContent = labels[active];
    for (const [i, scope] of scopes.entries()) {
      const panel = panels[scope];
      panel.setAttribute("role", both ? "tabpanel" : "region");
      panel.setAttribute("aria-labelledby", both ? buttons[i].id : heading.id);
    }
    if (host.hidden) {
      effect.hidden = scene.hidden = true;
      scroll.effect = scroll.scene = 0;
    }
  }
  update(false, false);
  return { update, get active() { return active; } };
}
