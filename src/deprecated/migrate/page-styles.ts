/** @deprecated old extension system */

const COMMENT = /\/\*[\s\S]*?\*\//g;
const QUOTED =
  /url\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^)]*)\s*\)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g;
const PAGE_ITSELF = /^(?:html|body|:root)(?![\w-])/;
const OWN_NAME = /[.#](-?[_a-zA-Z][\w-]*)/g;
const ADDS_TO_PAGE =
  /document\s*\.\s*(?:body|documentElement|head)\s*\.\s*(?:append|appendChild|prepend|before|after|insertBefore|insertAdjacentElement|insertAdjacentHTML)\s*\(/;

const topSelectors = (styles: string): string[] => {
  const css = styles.replace(COMMENT, "").replace(QUOTED, '""');
  const found: string[] = [];
  let start = 0;
  let skipped = 0;
  for (let i = 0; i < css.length; i++) {
    const here = css[i];
    if (skipped > 0) {
      if (here === "{") skipped++;
      if (here === "}" && --skipped === 0) start = i + 1;
      continue;
    }
    if (here === ";" || here === "}") start = i + 1;
    if (here !== "{") continue;
    const head = css.slice(start, i).trim();
    start = i + 1;
    if (/^@(?:media|supports|layer|container)\b/.test(head)) continue;
    skipped = 1;
    if (!head.startsWith("@")) found.push(...head.split(/,(?![^(]*\))/));
  }
  return found.map((selector) => selector.trim().replace(/\s+/g, " "));
};

const drawnBy = (name: string, sources: string): boolean => {
  if (sources.includes(name)) return true;
  return [...name.matchAll(/[-_]+/g)].some((dash) => {
    const stem = name.slice(0, dash.index + dash[0].length);
    return [`${stem}\${`, `${stem}"`, `${stem}'`].some((built) =>
      sources.includes(built),
    );
  });
};

const reachesOut = (selector: string, sources: string): boolean => {
  const subject = selector.split(/[ >+~](?![^(]*\))/).at(-1)!;
  if (PAGE_ITSELF.test(subject) || selector === "*") return true;
  const names = [...selector.matchAll(OWN_NAME)].map((match) => match[1]!);
  return names.length > 0 && !names.some((name) => drawnBy(name, sources));
};

export const outsideSelectors = (styles: string, sources: string): string[] => [
  ...new Set(
    topSelectors(styles).filter((selector) => reachesOut(selector, sources)),
  ),
];

export const addsToPage = (script: string): boolean =>
  ADDS_TO_PAGE.test(script);
