/** @deprecated old extension system */

import { closing, tokenize, type Token } from "./tokens";

export type Lookups = {
  textOf: (name: string) => string | null;
  isImported: (name: string) => boolean;
  memberOf: (name: string) => string | null;
};

const READS = new Set(
  "at charAt concat entries every exec filter find findIndex flatMap forEach get has includes indexOf join keys lastIndexOf localeCompare map match reduce replace search slice some split startsWith endsWith substring test toFixed toLowerCase toString toUpperCase trim values".split(
    " ",
  ),
);
const DECLARES = new Set(["const", "let", "var"]);
const OPERATORS = new Set(["+", "-", "*", "/", "%", "&", "|", "^", "?"]);
const NOT_BEFORE_ASSIGN = new Set(["=", "!", "<", ">"]);
const OPENS: Record<string, string> = { "}": "{", "]": "[", ")": "(" };
const IS_FUNCTION =
  /^(?:async\s+)?function\b|^(?:const|let|var)\s+[\w$]+\s*=\s*(?:async\b\s*)?(?:function\b|\(|[\w$]+\s*=>)/;

const opening = (tokens: Token[], close: number): number => {
  const closer = tokens[close]!.value;
  let depth = 0;
  for (let i = close; i >= 0; i--) {
    if (tokens[i]!.value === closer) depth++;
    if (tokens[i]!.value === OPENS[closer] && --depth === 0) return i;
  }
  return 0;
};

const named = (tokens: Token[], root: number): string => {
  const word = tokens[root]!.value;
  const member = tokens[root + 2];
  return word === "this" && member ? `this.${member.value}` : word;
};

const rootOfTarget = (tokens: Token[], end: number): number | null => {
  let at = end;
  while (at >= 0) {
    const token = tokens[at]!;
    if (token.value === "]") at = opening(tokens, at) - 1;
    else if (token.type !== "word") return null;
    else if (tokens[at - 1]?.value !== ".") return at;
    else at -= tokens[at - 2]?.value === "?" ? 3 : 2;
  }
  return null;
};

const writtenBy = (text: string): string[] => {
  const tokens = tokenize(text);
  const found: string[] = [];
  const write = (end: number): void => {
    const root = rootOfTarget(tokens, end);
    if (root !== null) {
      if (!DECLARES.has(tokens[root - 1]?.value ?? ""))
        found.push(named(tokens, root));
      return;
    }
    if (!["}", "]"].includes(tokens[end]?.value ?? "")) return;
    const from = opening(tokens, end);
    if (DECLARES.has(tokens[from - 1]?.value ?? "")) return;
    for (const token of tokens.slice(from + 1, end))
      if (token.type === "word") found.push(token.value);
  };

  tokens.forEach((token, i) => {
    const next = tokens[i + 1]?.value ?? "";
    const before = tokens[i - 1]?.value ?? "";
    if (token.value === "=" && next !== "=" && !NOT_BEFORE_ASSIGN.has(before)) {
      let end = i - 1;
      while (OPERATORS.has(tokens[end]?.value ?? "")) end--;
      write(end);
    }
    if (["+", "-"].includes(token.value) && next === token.value) write(i - 1);
    if (token.type !== "word" || before === ".") return;
    if (token.value === "Object" && tokens[i + 2]?.value === "assign") {
      found.push(named(tokens, i + 4));
      return;
    }
    let at = i;
    while (tokens[at + 1]?.value === "." || tokens[at + 1]?.value === "?") {
      at += tokens[at + 1]!.value === "?" ? 3 : 2;
    }
    const method = tokens[at]?.value ?? "";
    if (at > i && tokens[at + 1]?.value === "(" && !READS.has(method)) {
      found.push(named(tokens, i));
    }
  });
  return found;
};

const usedBy = (text: string): string[] => {
  const tokens = tokenize(text);
  return tokens.flatMap((token, i) => {
    if (token.type === "text" && token.value.startsWith("`")) {
      return [...token.value.matchAll(/\$\{([^}]*)\}/g)].flatMap(([, inner]) =>
        usedBy(inner!),
      );
    }
    if (token.type !== "word" || tokens[i - 1]?.value === ".") return [];
    if (
      tokens[i + 1]?.value === ":" &&
      ["{", ","].includes(tokens[i - 1]?.value ?? "")
    )
      return [];
    return [named(tokens, i)];
  });
};

const reached = (start: string, lookups: Lookups) => {
  const texts = [start];
  const seen = new Set<string>();
  const uses: string[] = [];
  for (let i = 0; i < texts.length; i++) {
    for (const name of usedBy(texts[i]!)) {
      uses.push(name);
      if (seen.has(name)) continue;
      const isMember = name.startsWith("this.");
      const text = isMember
        ? lookups.memberOf(name.slice("this.".length))
        : lookups.textOf(name);
      if (!text || (!isMember && !IS_FUNCTION.test(text))) continue;
      seen.add(name);
      texts.push(text);
    }
  }
  return { texts, uses };
};

export const readsFromConfigure = (
  trigger: string,
  configures: string[],
  lookups: Lookups,
): string[] => {
  const written = new Set(
    configures.flatMap((configure) =>
      reached(configure, lookups).texts.flatMap(writtenBy),
    ),
  );
  const isState = (name: string): boolean =>
    name.startsWith("this.") ||
    lookups.textOf(name) !== null ||
    lookups.isImported(name);

  const found = reached(trigger, lookups).uses.filter(
    (name) => written.has(name) && isState(name),
  );
  return [...new Set(found)];
};
