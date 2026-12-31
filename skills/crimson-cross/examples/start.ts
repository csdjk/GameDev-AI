import { play } from "./main";

play(document.querySelector("canvas")!).catch((error) => {
  console.error(error);
  document.body.innerText = String(error);
  document.body.style.color = "white";
});
