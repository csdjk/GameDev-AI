import type { Study } from "./studies.ts";

export function parseHex(input: string): string | undefined {
  const hex = input.trim().replace(/^#/, "").toUpperCase();
  if (/^[0-9A-F]{6}$/.test(hex)) return "#" + hex;
  if (/^[0-9A-F]{3}$/.test(hex)) return "#" + hex.replace(/./g, "$&$&");
}

function rgb(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

// Linear sRGB → Oklab. Euclidean distances in this space account for perceived lightness.
function oklab(hex: string) {
  const [r, g, b] = rgb(hex).map(byte => {
    const v = byte / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** One result per game. Equal distances keep the original issue and swatch order. */
export function nearestPalettes<T extends { study: Study }>(cards: T[], target: string) {
  const [L, a, b] = oklab(target);
  return cards.map(card => {
    const distances = card.study.colors.map(([hex]) => {
      const [l, x, y] = oklab(hex);
      return Math.hypot(l - L, x - a, y - b);
    });
    const distance = Math.min(...distances);
    return { card, distance, swatch: distances.indexOf(distance) };
  }).sort((a, b) => a.distance - b.distance).slice(0, 5);
}

export type PaletteFormat = "hex" | "css" | "unity";

export function exportPalette(study: Study, format: PaletteFormat) {
  const colors = study.colors.map(([hex]) => hex);
  const slug = study.id.replace(/[^a-zA-Z0-9]+/g, "-");
  const stem = "palette-" + slug;
  switch (format) {
    case "hex":
      return { filename: stem + ".txt", content: colors.join("\n") };
    case "css": {
      const variables = colors.map((hex, i) => "  --" + stem + "-" + (i + 1) + ": " + hex + ";");
      return { filename: stem + ".css", content: [":root {", ...variables, "}"].join("\n") };
    }
    case "unity": {
      const name = "Palette" + slug.replace(/(^|-)(\w)/g, (_, _dash, letter) => letter.toUpperCase());
      const entries = colors.map(hex => "        new Color32(" + rgb(hex).join(", ") + ", 255),");
      const content = [
        "using UnityEngine;", "", "public static class " + name, "{",
        "    public static readonly Color32[] Colors =", "    {", ...entries, "    };", "}",
      ].join("\n");
      return { filename: name + ".cs", content };
    }
  }
}
