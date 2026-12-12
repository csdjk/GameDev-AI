import "./action-icons.css";

const glyphs = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  hemisphere: '<path d="M3 12a9 9 0 0 1 18 0H3Zm0 0a9 9 0 0 0 18 0M12 3v18M4 8h16M4 16h16"/>',
  bulb: '<path d="M9 18h6m-5 3h4M8 15a6 6 0 1 1 8 0l-1 2H9z"/>',
  spotlight: '<path d="m4 4 5-2 5 7-5 4zM10 13l3 3 8 5-3-11-4-1M14 14l5 5"/>',
  move: '<path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3"/>',
  rotate: '<path d="M20 8a9 9 0 1 0 1 7M20 3v6h-6"/><ellipse cx="12" cy="12" rx="4" ry="8" transform="rotate(40 12 12)"/>',
  crosshair: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/><circle cx="12" cy="12" r="1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  "eye-off": '<path d="m3 3 18 18M10 5c6-1 11 7 11 7a16 16 0 0 1-4 4M7 7a19 19 0 0 0-5 5s4 7 10 7c2 0 3-.4 4-1"/>',
  save: '<path d="M4 3h13l4 4v14H3V3h1zm3 0v7h10V3M7 21v-7h10v7"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  performance: '<path d="M3 18V6m0 12h18M6 15l4-5 4 3 5-7"/><circle cx="19" cy="6" r="1.4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.2"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  settings: '<path d="M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11"/><circle cx="10" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  "chevron-left": '<path d="m14 6-6 6 6 6"/>',
  viewport:
    '<rect x="3" y="4" width="18" height="14" rx="2.4"/><path d="M9 21h6m-3-3v3"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="3"/>',
  play: '<path d="m7 4 13 8-13 8z"/>',
  focus: '<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/><circle cx="12" cy="12" r="2.5"/>',
  reset: '<path d="M3 5v6h6"/><path d="M4 10a8 8 0 1 1 1 7"/>',
  compare:
    '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M12 4v16"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  collapse: '<path d="M9 4v5H4m11-5v5h5M4 15h5v5m6 0v-5h5"/>',
  wipe: '<path d="M11 2v20M7 5H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h3m8-14h5a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-5"/><path d="m15 10 2 2-2 2"/>',
  redo: '<path d="m14 5 5 5-5 5m4-5H9a6 6 0 0 0-6 6v2"/>',
  undo: '<path d="m10 5-5 5 5 5m-4-5h9a6 6 0 0 1 6 6v2"/>',
  replay: '<path d="M3 4v6h6"/><path d="M4 10a8 8 0 1 1 1 7"/><path d="m11 9 4 3-4 3z" stroke-width="1.4"/>',
  loop: '<path d="m16 3 4 4-4 4m4-4H8a5 5 0 0 0-5 5m5 9-4-4 4-4m-4 4h12a5 5 0 0 0 5-5"/>',
  slow: '<circle cx="12" cy="13" r="8"/><path d="M10 2h4m-2 3v2m0 6-3-2"/>',
  sound: '<path d="m12 4-6 5H3v6h3l6 5z"/><path d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>',
  muted: '<path d="m12 4-6 5H3v6h3l6 5zM16 9l6 6m0-6-6 6"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  "collapse-groups": '<path d="M7 3l5 5 5-5M3 12h18M7 21l5-5 5 5"/>',
  "expand-groups": '<path d="M7 8l5-5 5 5M3 12h18M7 16l5 5 5-5"/>',
  language: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3.5 9h17M3.5 15h17"/>',
  upload: '<path d="M12 15V3M7 8l5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  external:
    '<path d="M14 3h7v7m0-7L10 14"/><path d="M10 5H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-4"/>',
  scene: '<path d="m12 2 9 5v10l-9 5-9-5V7zm-9 5 9 5 9-5m-9 5v10"/>',
  shader: '<path d="m8 7-5 5 5 5m8-10 5 5-5 5m-3-14-2 18"/>',
  compute:
    '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"/>',
};
export type ActionIcon = keyof typeof glyphs;

export function isActionIcon(value: string | undefined): value is ActionIcon {
  return Boolean(value && Object.prototype.hasOwnProperty.call(glyphs, value));
}
export function icon(name: ActionIcon) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.7",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
    focusable: "false",
    class: "u-icon",
  }))
    svg.setAttribute(key, value);
  svg.innerHTML = glyphs[name];
  return svg;
}

export function setIconAction(button: HTMLElement, glyph: ActionIcon, label: string) {
  button.classList.add("gd-icon-action");
  if (button.dataset.actionIcon !== glyph || !button.firstElementChild) {
    const caption = document.createElement("span");
    caption.hidden = true;
    button.replaceChildren(icon(glyph), caption);
    button.dataset.actionIcon = glyph;
  }
  button.lastElementChild!.textContent = label;
  button.title = label;
  button.setAttribute("aria-label", label);
}
