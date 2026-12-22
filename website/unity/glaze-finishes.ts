// Cyclic ramps, from grazing to head-on. The last stop wraps to the first.
export const glazeFinishes = [
  {
    id: "peacock", zh: "孔雀釉", en: "Peacock",
    thumbnail: new URL("./assets/glaze/peacock.webp", import.meta.url).href,
    colors: ["346c71", "ffe6ab", "dfa177", "90548e", "414879", "266887", "2dabaa", "64c5aa"],
    sheen: .26,
  },
  {
    id: "pearl", zh: "珍珠釉", en: "Pearl",
    thumbnail: new URL("./assets/glaze/pearl.webp", import.meta.url).href,
    colors: ["acbdcc", "ffedc0", "f5c5ae", "dca9c3", "aaa1d1", "87bbd5", "d0e1dc", "f1dfcb"],
    sheen: .42,
  },
  {
    id: "violet-gold", zh: "紫金釉", en: "Violet Gold",
    thumbnail: new URL("./assets/glaze/violet-gold.webp", import.meta.url).href,
    colors: ["392751", "ffefb4", "ffc66d", "bc734a", "803e5d", "552f72", "754799", "39245d"],
    sheen: .18,
  },
];
