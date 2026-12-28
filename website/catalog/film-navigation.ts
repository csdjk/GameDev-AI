import methods from "../content/film-methods.json";
import { localized, translate, type Locale } from "../language";
import { cardThumbnailURL } from "./card-media";
import { copyGalleryFilters } from "./study-route";
import { effectURL, listed, visibleKey } from "./visibility";
import { savedCard } from "./card-overrides";
import "./film-navigation.css";

document.addEventListener("pointerdown", event => {
  const open = document.querySelector<HTMLDetailsElement>(".film-methods[open]");
  if (open && event.target instanceof Node && !open.contains(event.target)) open.open = false;
});

// Only distinct implementations go here. Simple parameter variations stay in the live inspector.
const variants: Record<string, { zh: string; en: string }> = {
  "unity:ad1894442724c64408d50677c6b49d71": { zh: "模板遮挡", en: "Stencil" },
  "unity:ad7cda773ace5024090bd33dc88e6a3a": { zh: "菲涅尔", en: "Fresnel" },
  "unity:9981e4ac7184e3f48a8900459cbf9c67": { zh: "法线外扩", en: "Expanded normals" },
  "unity:1aaa60f69f6401147821b0ad6b5140c9": { zh: "深度交界", en: "Depth contact" },
  "unity:ae80de4534d85794f9709e5bdc1d4245": { zh: "平行光透射", en: "Directional light" },
  "unity:7e1a1a3a85f059d44a557449f241a923": { zh: "薄层背光", en: "Thin shell" },
  "unity:fde5154cf3c31784988f689141f2d95e": { zh: "局部补光", en: "Local fill" },
  "unity:f9e42823709e1f146baee2045d7894e8": { zh: "卡通分层", en: "Cel shading" },
  "unity:6fd8739583b9a96418081d124a28b4ef": { zh: "色带采样", en: "Ramp shading" },
  "unity:576c4d9017d03164ab79bf2beefc10aa": { zh: "分层光照", en: "Layered lighting" },
  "urp:74ce1b20355dc554d9d3ae66c9aaff0a": { zh: "双层遮罩", en: "Two-layer mask" },
  "urp:d1c3109bdb54ad54c8a2b2838528e640": { zh: "反向外壳", en: "Inverted hull" },
  "skills:rift-strike": { zh: "次元雷斩", en: "Lightning slash" },
  "urp:e4f2160a60338774299b65736d5bba57": { zh: "星空裂缝", en: "Starfield rift" },
  "unity:69ecde46d8f11ee4aba851be1c9eb98d": { zh: "徽章热流", en: "Emblem" },
  "unity:ef48c6c03723e1d47ab1a5b727f96190": { zh: "建筑外墙", en: "Facade" },
  "urp:da2a55c96690e364f84fa3974a1a4fe6": { zh: "高斯权重", en: "Gaussian weights" },
  "unity:599a6706848d54f169df9e37fcb67574": { zh: "分轴标尺", en: "Axis chart" },
  "unity:2151c4542a5b5684b8e8eb63669522a2": { zh: "七点采样", en: "Seven taps" },
  "unity:ab82e2835bc186f479da67793983cc03": { zh: "模型扩散", en: "Mesh dissolve" },
  "urp:0b2ca8cf86a0368469dbe18ca15e50b2": { zh: "布料燃烧", en: "Burning fabric" },
  "unity:97a518458138f95438a14da6e21b0ba0": { zh: "徽章消散", en: "Emblem dissolve" },
  "unity:0d52e1bdb3162e043a9369d8d93b207c": { zh: "画面转场", en: "Scene transition" },
  "unity:e04eb4f9c14501a4990effb01e2613b4": { zh: "轮廓提取", en: "Outline extraction" },
  "unity:8cddd5daa4920254eaea04fc0e619f9e": { zh: "轮廓合成", en: "Outline composite" },
  "unity:261aa692abd013045a512ba2b577a45c": { zh: "材质透视", en: "X-ray material" },
  "unity:34cecdcb15c0d794bb5c8df1f0caf592": { zh: "场景遮挡", en: "Occluder study" },
  "unity:655e5e30d2ded01438e4162447f9629e": { zh: "流动核心", en: "Flowing core" },
  "unity:a5379d55fecfd03469bd3bcf2dd4d26a": { zh: "背面光纹", en: "Back faces" },
  "unity:68dea671dbc3fbd4e8f32b753f0412ba": { zh: "明亮外层", en: "Bright shell" },
  "unity:8b4c3c1efb2e21646a501c45eb71d35f": { zh: "暗色外层", en: "Dark shell" },
  "unity:0fc7dffcc9e1fda45aa7720cc103654e": { zh: "中心束", en: "Beam core" },
  "unity:c70b01e1cd9ca1a4a8bae367e80f1f82": { zh: "分层混合", en: "Layered blend" },
  "unity:66062da4bd6ac4a4a9f434525e05be42": { zh: "柔边窗口", en: "Soft window" },
  "unity:d25c4c35539944241a1e1bf58cbd4440": { zh: "透明裁切", en: "Cutout" },
  "unity:e1baf28cd9bcaa44caf3cb039ec98200": { zh: "电影色调", en: "Filmic" },
  "unity:27509f6486a585343a9324bab362ede8": { zh: "移动端近似", en: "Mobile approximation" },
  "urp:d266159a58a21cd47bc749136d9ecc91": { zh: "反射追踪", en: "Ray traversal" },
  "urp:a0d45f0e9cb93114f8d293fca5b16c91": { zh: "反射合成", en: "Reflection composite" },
  "urp:c74139dce29e8764eab5360e9ae0e6c4": { zh: "方向约束", en: "Directional rim" },
  "urp:127dcad8265fd774088ae27f2158bfd0": { zh: "全轮廓", en: "Full rim" },
  "urp:8db48615fc40f104290b6816e64e3c51": { zh: "多点扩散", en: "Tiled waves" },
  "urp:1c63621284afaba4ebbec15e954feaa9": { zh: "单点扩散", en: "Single origin" },
  "urp:b390ee449bff4c740b656c17341d707c": { zh: "分层云", en: "Layered" },
  "urp:0ad35bd381e84934689c3877f7dbea7e": { zh: "多层光照", en: "Shell lighting" },
  "urp:bbc12339b0348bc46857ef8b14e4e185": { zh: "卡通云", en: "Cel shading" },
  "urp:f26d49fd2f0b1924bac702e1ae5e4e40": { zh: "彩色纤维", en: "Colored fibers" },
  "urp:069eff8f78b7bb140b03b674e0862e82": { zh: "微表面闪片", en: "Specular flakes" },
};

export function showMethodNavigation(container: HTMLElement, collection: string, id: string, lang: Locale) {
  container.replaceChildren();
  const key = collection + ":" + id;
  const film = collection === "unity" && methods.some(method => method.id === id);
  const owner = visibleKey(key);
  if (!owner || (!film && !variants[key])) return;
  const visible = film
    ? methods.filter(method => listed("unity", method.id)).map(method => {
        const key = "unity:" + method.id;
        return { key, title: savedCard(key)?.title ?? method.title };
      })
    : Object.entries(variants).filter(([other]) => visibleKey(other) === owner)
        .map(([key, title]) => ({ key, title }));
  if (visible.length < 2) return;

  const details = document.createElement("details");
  details.className = "film-methods";
  if (!film) details.dataset.previewMethods = "";
  const summary = document.createElement("summary");
  summary.textContent = translate("Switch method", "切换实现", lang);
  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", summary.textContent);
  for (const entry of visible) {
    const choice = document.createElement(entry.key === key ? "span" : "a");
    const image = document.createElement("img");
    image.alt = "";
    image.loading = "lazy";
    image.src = cardThumbnailURL(entry.key);
    choice.append(image, localized(entry.title, lang));
    if (choice instanceof HTMLAnchorElement) {
      const url = new URL(effectURL(entry.key, lang), location.origin);
      copyGalleryFilters(new URL(location.href), url);
      choice.href = url.href;
    } else choice.setAttribute("aria-current", "page");
    nav.append(choice);
  }
  details.append(summary, nav);
  container.append(details);
  details.addEventListener("keydown", event => {
    if (event.key === "Escape" && details.open) {
      event.preventDefault();
      details.open = false;
      summary.focus();
    }
  });
  details.addEventListener("focusout", event => {
    if (event.relatedTarget instanceof Node && !details.contains(event.relatedTarget)) details.open = false;
  });
}
