import entries from "../content/post-inputs.json";

const base = import.meta.env.BASE_URL + "media/";
const landscape = base + "post-process-reference.webp";
export const postImages = [
  { id: "default", label: { en: "Green valley", zh: "翠绿山谷" }, url: landscape, thumbnail: landscape, focusX: .5 },
  ...entries.map(({ id, label, file, thumbnail, focusX }) => ({
    id, label, focusX, url: base + "post-inputs/" + file, thumbnail: base + "post-inputs/" + thumbnail,
  })),
];

export function selectedPostImage() {
  const id = new URLSearchParams(location.search).get("studio.referenceImage");
  return postImages.find(entry => entry.id === id) ?? postImages[0];
}
