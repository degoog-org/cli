/** @deprecated old extension system */

import { readsFromConfigure } from "./configured";
import { closing, isOpener, tokenize, type Token } from "./tokens";

export type Kind = "command" | "slot" | "tab" | "interceptor" | "plugin";

export type Property = {
  key: string;
  text: string;
  value: string;
  at: number;
  isFunction: boolean;
};

export type Needed = { declarations: string[]; missing: string[] };

export type OldSource = {
  parts: Partial<Record<Kind, Property[]>>;
  hasRoutes: boolean;
  neededBy: (texts: string[]) => Needed;
  triggerReads: () => string[];
};

type Declaration = { name: string; from: number; to: number };

type Range = { open: number; close: number };

const NAMES: Record<Kind, string[]> = {
  command: ["command", "Command"],
  slot: ["slot", "slotPlugin"],
  tab: ["tab", "searchResultTab"],
  interceptor: ["interceptor", "queryInterceptor"],
  plugin: ["plugin"],
};

const DEFAULT_LOOKS_LIKE: [Kind, string[]][] = [
  ["command", ["trigger", "execute"]],
  ["slot", ["position", "execute"]],
  ["tab", ["executeSearch"]],
  ["interceptor", ["intercept"]],
];

const DECLARES = new Set(["const", "let", "var", "function", "class"]);
const STARTS_STATEMENT = new Set([...DECLARES, "export", "import", "async"]);

export const readOldSource = (source: string): OldSource => {
  const tokens = tokenize(source);
  const newLineBefore = (i: number): boolean =>
    source.slice(tokens[i - 1]?.end ?? 0, tokens[i]!.start).includes("\n");
  const textBetween = (from: number, to: number): string =>
    source.slice(tokens[from]!.start, tokens[to]!.end);

  const endOfStatement = (from: number, isBlock: boolean): number => {
    for (let i = from; i < tokens.length; i++) {
      const token = tokens[i]!;
      if (isOpener(token)) {
        i = closing(tokens, i);
        if (isBlock && token.value === "{") return i;
      } else if (token.value === ";") return i;
      const next = tokens[i + 1];
      if (
        !isBlock &&
        next &&
        STARTS_STATEMENT.has(next.value) &&
        newLineBefore(i + 1) &&
        tokens[i]!.value !== "="
      )
        return i;
    }
    return tokens.length - 1;
  };

  const declarations: Declaration[] = [];
  const imports = new Map<string, { statement: string; isLocal: boolean }>();
  let defaultAt = -1;
  const aliases = new Map<string, string>();

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (isOpener(token)) {
      i = closing(tokens, i);
      continue;
    }
    if (
      token.value === "import" &&
      !["(", "."].includes(tokens[i + 1]?.value ?? "")
    ) {
      let from = i + 1;
      while (from < tokens.length && tokens[from]!.type !== "text") from++;
      const to = tokens[from + 1]?.value === ";" ? from + 1 : from;
      const clause = textBetween(i, from).replace(
        /^import\s+|\s+from\s+[\s\S]*$/g,
        "",
      );
      const statement = textBetween(i, to);
      const isLocal = tokens[from]!.value.slice(1).startsWith(".");
      for (const [, name, alias] of clause.matchAll(
        /([\w$]+)(?:\s+as\s+([\w$]+))?/g,
      )) {
        imports.set(alias ?? name!, { statement, isLocal });
      }
      i = to;
      continue;
    }
    if (token.value === "default" && tokens[i - 1]?.value === "export")
      defaultAt = i + 1;
    if (token.value === "export" && tokens[i + 1]?.value === "{") {
      const close = closing(tokens, i + 1);
      for (const [, name, alias] of textBetween(i + 1, close).matchAll(
        /([\w$]+)(?:\s+as\s+([\w$]+))?/g,
      )) {
        aliases.set(alias ?? name!, name!);
      }
    }
    if (!DECLARES.has(token.value)) continue;
    const named = tokens[i + 1]?.value === "*" ? tokens[i + 2] : tokens[i + 1];
    if (named?.type !== "word") continue;
    const from = tokens[i - 1]?.value === "async" ? i - 1 : i;
    const to = endOfStatement(
      i + 1,
      token.value === "function" || token.value === "class",
    );
    declarations.push({ name: named.value, from, to });
    i = to;
  }

  const objectAt = (i: number): Range | null =>
    tokens[i]?.value === "{" ? { open: i, close: closing(tokens, i) } : null;

  const objectNamed = (name: string): Range | null => {
    const found = declarations.find((each) => each.name === name);
    if (!found) return null;
    for (let i = found.from; i <= found.to; i++) {
      if (tokens[i]!.value === "=") return objectAt(i + 1);
    }
    return null;
  };

  const propertyOf = (from: number, to: number): Property | null => {
    let at = from;
    while (
      ["async", "get", "set", "*"].includes(tokens[at]!.value) &&
      !["(", ":"].includes(tokens[at + 1]?.value ?? "") &&
      at < to
    )
      at++;
    const first = tokens[at]!;
    if (first.value === "..." || first.value === "[") return null;
    const key = first.type === "text" ? first.value.slice(1, -1) : first.value;
    const after = tokens[at + 1];
    const hasValue = at + 1 <= to && after?.value === ":";
    const valueFrom = hasValue ? at + 2 : at;
    const value = textBetween(valueFrom, to);
    const isMethod = at + 1 <= to && after?.value === "(";
    const head = tokens[valueFrom]!.value;
    const afterArguments =
      tokens[head === "(" ? closing(tokens, valueFrom) + 1 : valueFrom + 1]
        ?.value;
    const isFunction =
      isMethod ||
      (hasValue &&
        (["async", "function"].includes(head) || afterArguments === "=>"));
    return {
      key,
      text: textBetween(from, to),
      value,
      at: valueFrom,
      isFunction,
    };
  };

  const propertiesOf = ({ open, close }: Range): Property[] => {
    const found: Property[] = [];
    let from = open + 1;
    for (let i = open + 1; i <= close; i++) {
      const token = tokens[i]!;
      if (i < close && isOpener(token)) {
        i = closing(tokens, i);
        continue;
      }
      if (i < close && token.value !== ",") continue;
      const property = i > from ? propertyOf(from, i - 1) : null;
      if (property) found.push(property);
      from = i + 1;
    }
    return found;
  };

  const resolveValue = (i: number): Range | null =>
    objectAt(i) ?? objectNamed(tokens[i]?.value ?? "");
  const fallback = defaultAt >= 0 ? resolveValue(defaultAt) : null;
  const fallbackProperties = fallback ? propertiesOf(fallback) : [];

  const parts: OldSource["parts"] = {};
  const partNames = new Set<string>();

  for (const [kind, names] of Object.entries(NAMES) as [Kind, string[]][]) {
    for (const name of names) {
      const local = aliases.get(name) ?? name;
      const inside = fallbackProperties.find(
        (property) => property.key === name,
      );
      const range =
        objectNamed(local) ?? (inside ? resolveValue(inside.at) : null);
      if (!range) continue;
      parts[kind] = propertiesOf(range);
      partNames.add(local);
      break;
    }
  }

  const keys = new Set(fallbackProperties.map((property) => property.key));
  for (const [kind, needed] of DEFAULT_LOOKS_LIKE) {
    if (parts[kind] || !needed.every((key) => keys.has(key))) continue;
    parts[kind] = fallbackProperties;
    break;
  }

  const referencedIn = (text: string): string[] => {
    const words = tokenize(text);
    return words.flatMap((token, i) => {
      if (token.type === "text") {
        return [...token.value.matchAll(/\$\{([^}]*)\}/g)].flatMap(
          ([, inner]) => referencedIn(inner!),
        );
      }
      const isMember = words[i - 1]?.value === ".";
      const isKey =
        words[i + 1]?.value === ":" &&
        ["{", ",", undefined].includes(words[i - 1]?.value);
      return token.type === "word" && !isMember && !isKey ? [token.value] : [];
    });
  };

  const neededBy = (texts: string[]): Needed => {
    const wanted = new Map<string, Declaration>();
    const statements = new Set<string>();
    const missing = new Set<string>();
    const queue = texts.flatMap(referencedIn);
    while (queue.length > 0) {
      const name = queue.shift()!;
      if (wanted.has(name) || partNames.has(name)) continue;
      const found = declarations.find((each) => each.name === name);
      const imported = imports.get(name);
      if (imported?.isLocal) missing.add(name);
      else if (imported) statements.add(imported.statement);
      if (!found) continue;
      wanted.set(name, found);
      queue.push(...referencedIn(textBetween(found.from, found.to)));
    }
    const inOrder = [...wanted.values()].sort((a, b) => a.from - b.from);
    return {
      declarations: [
        ...statements,
        ...inOrder.map(({ from, to }) => textBetween(from, to)),
      ],
      missing: [...missing].sort(),
    };
  };

  const hasRoutes =
    aliases.has("routes") ||
    declarations.some((each) => each.name === "routes") ||
    [fallbackProperties, ...Object.values(parts)].some((properties) =>
      properties.some(
        (property) => property.key === "routes" && property.value !== "[]",
      ),
    );

  const textOf = (name: string): string | null => {
    const found = declarations.find((each) => each.name === name);
    return found ? textBetween(found.from, found.to) : null;
  };

  const triggerReads = (): string[] => {
    const trigger = parts.slot?.find((property) => property.key === "trigger");
    if (!trigger) return [];
    const configures = Object.values(parts).flatMap((properties) =>
      properties
        .filter((property) => property.key === "configure")
        .map((property) => property.text),
    );
    return readsFromConfigure(trigger.text, configures, {
      textOf,
      isImported: (name) => imports.get(name)?.isLocal === true,
      memberOf: (name) =>
        parts.slot?.find((property) => property.key === name)?.text ?? null,
    });
  };

  return { parts, hasRoutes, neededBy, triggerReads };
};
