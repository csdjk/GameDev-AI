import { play } from "./main";

play(document.querySelector("canvas")!, typeof __QUINN__ === "string" ? __QUINN__ : undefined, new URLSearchParams(location.search)).catch((error) => {
  console.error(error);
  document.body.innerText = String(error);
  document.body.style.color = "white";
});

declare const __QUINN__: string;
