import { observeQuinnStyle, setQuinnTextured } from "../../skills/instanced-grass/src/quinn-style";
import { translate, type Locale } from "../language";
import "./quinn-style.css";

export function mountQuinnStyle(utilities: HTMLElement, lang: Locale, signal: AbortSignal) {
  const group = document.createElement("div");
  group.className = "quinn-style";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", translate("Quinn material", "Quinn 材质", lang));
  const label = document.createElement("span");
  label.textContent = "Quinn";
  group.append(label);
  function choice(textured: boolean, caption: string) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.quinnStyle = textured ? "textured" : "plain";
    button.textContent = caption;
    button.addEventListener("click", () => setQuinnTextured(textured), { signal });
    group.append(button);
    return button;
  }
  const textured = choice(true, translate("Textured", "贴图", lang));
  const plain = choice(false, translate("Solid color", "纯色", lang));
  const stop = observeQuinnStyle((enabled, available) => {
    group.hidden = !available;
    textured.setAttribute("aria-pressed", String(enabled));
    plain.setAttribute("aria-pressed", String(!enabled));
  });
  utilities.before(group);
  signal.addEventListener("abort", () => { stop(); group.remove(); }, { once: true });
}
