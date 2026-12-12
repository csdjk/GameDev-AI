// Vite fingerprints each poster and clip together. URLs in public/ otherwise
// stay unchanged when a preview is recaptured under its original effect ID.
declare const __CARD_MEDIA_VERSIONS__: Readonly<Record<string, string>>;
import mediaRegistry from "../content/preview-media.json";
type MediaRevision = {card:string;thumbnail:string;poster?:string;coverSha256:string;thumbnailSha256:string};
const liveMedia = mediaRegistry as Readonly<Record<string,MediaRevision>>;
export function livePreviewMedia(key:string) {
  return import.meta.env.DEV ? liveMedia[key] : undefined;
}

export function cardMediaURL(key: string, extension: "webp" | "mp4" = "webp") {
  const version = livePreviewMedia(key)?.card ?? __CARD_MEDIA_VERSIONS__[key];
  if (!version && extension === "mp4") return "";
  const path = "effect-covers/" + key.replace(":", "/") + "." + extension;
  return import.meta.env.BASE_URL + path + (version ? "?rev=" + version : "");
}

declare const __CARD_THUMBNAILS__: Readonly<Record<string,string>>;
export function cardThumbnailURL(key:string,image?:string) {
  if(image&&image!==cardMediaURL(key))return image;
  const revision=livePreviewMedia(key)?.thumbnail ?? __CARD_THUMBNAILS__[key];
  return revision?import.meta.env.BASE_URL+"effect-thumbnails/"+key.replace(":","/")+".webp?rev="+revision:cardMediaURL(key);
}
