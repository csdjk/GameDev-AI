/** Pure translation helpers shared by the runtime and its regression checks. */
export type Dictionary = Record<string, string>;
export type Translator = (source: string) => string;

const variables = /(?<!\{)\{([A-Za-z_]\w*|\d+)\}(?!\})/g;
const escapePattern = (value: string) => value.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");

export function interpolate(template: string, values: Record<string, string | number>): string {
  return template.replace(variables, (whole, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : whole);
}

type Pattern = { prefix: string; suffix: string; source: RegExp; names: string[]; target: string; specificity: number };
function compilePatterns(dictionary: Map<string, string>): Pattern[] {
  const result: Pattern[] = [];
  for (const [key, target] of dictionary) {
    const matches = [...key.matchAll(variables)];
    if (!matches.length || matches.length > 12) continue;
    const literals: string[] = [], names: string[] = [];
    let offset = 0, expression = "^";
    for (const match of matches) {
      const literal = key.slice(offset, match.index);
      literals.push(literal);
      expression += escapePattern(literal);
      const previous = names.indexOf(match[1]);
      if (previous >= 0) expression += "(?:\\" + (previous + 1) + ")";
      else {
        names.push(match[1]);
        expression += "([\\s\\S]*?)";
      }
      offset = match.index! + match[0].length;
    }
    const suffix = key.slice(offset);
    literals.push(suffix);
    const specificity = literals.join("").length;
    if (specificity < 6) continue;
    result.push({
      prefix: literals[0], suffix, specificity,
      source: new RegExp(expression + escapePattern(suffix) + "$"), names, target,
    });
  }
  return result.sort((a, b) => b.specificity - a.specificity || b.prefix.length - a.prefix.length);
}

/** Prototype keys are ordinary text, and repeated dynamic wording is only resolved once. */
export function createTranslator(content: Dictionary): Translator {
  const dictionary = new Map(Object.entries(content).filter(([, value]) =>
    typeof value === "string" && Boolean(value.trim())));
  const patterns = compilePatterns(dictionary);
  const cache = new Map<string, string>();
  return source => {
    const exact = dictionary.get(source);
    if (exact !== undefined) return exact;
    const cached = cache.get(source);
    if (cached !== undefined) return cached;
    const trimmed = source.trim();
    const translated = dictionary.get(trimmed);
    if (translated !== undefined) {
      const start = source.indexOf(trimmed);
      return source.slice(0, start) + translated + source.slice(start + trimmed.length);
    }
    let result = source;
    if (source.length <= 16000) for (const pattern of patterns) {
      if (pattern.prefix && !source.startsWith(pattern.prefix)) continue;
      if (pattern.suffix && !source.endsWith(pattern.suffix)) continue;
      const match = pattern.source.exec(source);
      if (!match) continue;
      result = interpolate(pattern.target, Object.fromEntries(pattern.names.map((name, index) => [name, match[index + 1]])));
      break;
    }
    if (cache.size >= 1024) cache.delete(cache.keys().next().value!);
    cache.set(source, result);
    return result;
  };
}

function translateProse(source: string, translate: Translator): string {
  return source.split(/((?:\r\n|\n|\r)[ \t]*(?:\r\n|\n|\r))/g).map(paragraph => {
    if (!paragraph.trim()) return paragraph;
    const whole = translate(paragraph);
    if (whole !== paragraph) return whole;
    return paragraph.split(/(\r\n|\n|\r)/g).map(line => {
      if (!line.trim()) return line;
      const translated = translate(line);
      if (translated !== line) return translated;
      const match = /^(\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s+)?)(.*)$/.exec(line)!;
      return match[1] + translate(match[2]);
    }).join("");
  }).join("");
}

/** Fences, including longer or unclosed fences, retain their exact contents and line endings. */
export function translateMarkdown(source: string, translate: Translator): string {
  const lines = source.match(/[^\r\n]*(?:\r\n|\n|\r|$)/g) ?? [];
  let result = "", prose = "", marker = "", length = 0;
  for (const line of lines) {
    if (marker) {
      result += line;
      const close = /^[ \t]*([`~]+)[ \t]*(?:\r\n|\n|\r)?$/.exec(line);
      if (close && close[1].length >= length && [...close[1]].every(char => char === marker)) marker = "";
      continue;
    }
    const open = /^[ \t]*(`{3,}|~{3,})/.exec(line);
    if (open) {
      result += translateProse(prose, translate) + line;
      prose = "";
      marker = open[1][0];
      length = open[1].length;
    } else prose += line;
  }
  return result + translateProse(prose, translate);
}
