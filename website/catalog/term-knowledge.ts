import { base, esc, terms, type Term, type Text } from "./data";
import { localized, translate, type Locale } from "../language";
import explanations from "../content/term-explanations.json";
export type TermKnowledge = {
  use: Text; principle: Text; example?: Text; tradeoffs?: Text;
  steps?: Text[]; pitfalls?: Text[]; comparison?: Text;
  references?: { label: Text; url: string }[];
};
export function knowledgeFor(slug: string): TermKnowledge {
  const content = (explanations as Record<string,TermKnowledge>)[slug];
  if (!content) throw new Error("Missing term knowledge: " + slug);
  return content;
}
export function renderTermKnowledge(host: HTMLElement, term: Term, locale: Locale) {
  const content = knowledgeFor(term.slug);
  const t = (en:string,zh:string) => esc(translate(en,zh,locale));
  const text = (value:Text) => localized(value,locale);
  const paragraphs = (value:Text) => text(value).split(/\n\s*\n/).map(part=>"<p>"+esc(part)+"</p>").join("");
  const items = (values:Text[]) => values.map(value=>"<li>"+esc(text(value))+"</li>").join("");
  const links = (slugs:string[]) => slugs.flatMap(slug => {
    const item = terms.find(item=>item.slug===slug);
    return item ? ['<a href="'+base+'terms/'+esc(slug)+'/?lang='+locale+'">'+esc(localized(item.title,locale))+"</a>"] : [];
  }).join("");
  const references = (content.references ?? []).flatMap(reference => {
    try {
      const url = new URL(reference.url);
      if (url.protocol !== "https:" && url.protocol !== "http:") return [];
      return ['<li><a href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">'+esc(text(reference.label))+' <span aria-hidden="true">↗</span></a><small>'+esc(url.hostname.replace(/^www\./,""))+"</small></li>"];
    } catch { return []; }
  }).join("");
  const sections = [
    ["term-use",t("When to use it","适用场景")],
    ["term-principle",t("How it works","工作原理")],
    ...(content.steps?.length ? [["term-practice",t("Put it into practice","落地步骤")]] : []),
    ...(content.tradeoffs || content.pitfalls?.length ? [["term-cautions",t("Tradeoffs & pitfalls","取舍与误区")]] : []),
    ...(references ? [["term-references",t("References","参考资料")]] : []),
  ];
  host.innerHTML = (term.prerequisites?.length ? '<aside class="term-prerequisites"><span>'+t("Useful foundations","先了解这些")+'</span><div>'+links(term.prerequisites)+"</div></aside>" : "") +
    '<nav class="term-reading-nav" aria-label="'+t("Guide sections","词条说明章节")+'">'+sections.map(([id,label])=>'<a href="#'+id+'">'+label+"</a>").join("")+"</nav>" +
    '<div class="term-reading-content"><section id="term-use"><h2>'+t("When to use it","适用场景")+'</h2>'+paragraphs(content.use)+"</section>" +
    (content.example ? '<aside class="term-project-example"><h3>'+t("A project example","项目中的例子")+"</h3>"+paragraphs(content.example)+"</aside>" : "") +
    '<section id="term-principle"><h2>'+t("How it works","工作原理")+"</h2>"+paragraphs(content.principle)+"</section>" +
    (content.steps?.length ? '<section id="term-practice"><h2>'+t("Put it into practice","落地步骤")+"</h2><ol>"+items(content.steps)+"</ol></section>" : "") +
    (content.tradeoffs || content.pitfalls?.length ? '<section id="term-cautions"><h2>'+t("Tradeoffs & pitfalls","取舍与误区")+"</h2>" +
      (content.tradeoffs ? paragraphs(content.tradeoffs) : "") +
      (content.pitfalls?.length ? '<div class="term-pitfalls"><h3>'+t("Common mistakes","常见误区")+"</h3><ul>"+items(content.pitfalls)+"</ul></div>" : "")+"</section>" : "") +
    (content.comparison ? '<section id="term-comparison"><h2>'+t("Distinguish related concepts","相近概念辨析")+"</h2>"+paragraphs(content.comparison)+"</section>" : "") +
    (references ? '<section id="term-references"><h2>'+t("References","参考资料")+'</h2><ul class="term-reference-list">'+references+"</ul></section>" : "") +
    "</div>";
  host.removeAttribute("aria-busy");
  // Reading within a guide should not insert extra Back steps before its source list.
  host.querySelector(".term-reading-nav")?.addEventListener("click", event => {
    if (!(event instanceof MouseEvent) || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href^='#']") : null;
    const section = link ? host.querySelector<HTMLElement>(link.hash) : null;
    if (!link || !section) return;
    event.preventDefault();
    history.replaceState(history.state, "", link.href);
    section.tabIndex = -1;
    section.focus({ preventScroll: true });
    section.scrollIntoView({ block: "start", behavior: "instant" });
  });
  const anchor = sections.find(([id]) => location.hash === "#" + id)?.[0];
  if (anchor && window.scrollY === 0) host.querySelector<HTMLElement>("#" + anchor)?.scrollIntoView({ block: "start" });
}
