const el = (id: string) => document.getElementById(id)!;
let zh = (localStorage.getItem("language") || navigator.language).startsWith(
  "zh",
);
function translate() {
  document.documentElement.lang = zh ? "zh-CN" : "en";
  el("lang").textContent = zh ? "English" : "中文";
  document
    .querySelectorAll<HTMLElement>("[data-t]")
    .forEach((e) => (e.textContent = e.dataset.t!.split("|")[Number(zh)]));
}
el("lang").onclick = () => {
  zh = !zh;
  localStorage.setItem("language", zh ? "zh" : "en");
  translate();
};
translate();
if (el("stage"))
  import("./demo")
    .then((m) => {
      m.start();
      translate();
    })
    .catch((e) => {
      console.error(e);
      const error = el("error");
      error.hidden = false;
      error.dataset.t =
        "Preview unavailable. Check WebGL 2 and reload.|预览加载失败，请检查 WebGL 2 支持并刷新。";
      translate();
    });
