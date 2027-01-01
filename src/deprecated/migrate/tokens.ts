/** @deprecated old extension system */

export type Token = {
  type: "word" | "text" | "punct";
  value: string;
  start: number;
  end: number;
};

const BEFORE_REGEX =
  /^(?:[(,=:[!&|?{};+\-*%<>~^]|=>|return|typeof|case|of|in|delete|void|throw|new|else|do)$/;
const OPENERS: Record<string, string> = { "{": "}", "(": ")", "[": "]" };

const endOfQuoted = (source: string, at: number): number => {
  const quote = source[at]!;
  let end = at + 1;
  while (end < source.length && source[end] !== quote && source[end] !== "\n")
    end += source[end] === "\\" ? 2 : 1;
  return end + 1;
};

const endOfTemplate = (source: string, at: number): number => {
  let end = at + 1;
  while (end < source.length && source[end] !== "`") {
    if (source[end] === "\\") end += 2;
    else if (source.startsWith("${", end)) end = endOfBraces(source, end + 1);
    else end++;
  }
  return end + 1;
};

const endOfBraces = (source: string, at: number): number => {
  let depth = 0;
  let end = at;
  while (end < source.length) {
    const here = source[end]!;
    if (here === '"' || here === "'") end = endOfQuoted(source, end);
    else if (here === "`") end = endOfTemplate(source, end);
    else {
      if (here === "{") depth++;
      if (here === "}" && --depth === 0) return end + 1;
      end++;
    }
  }
  return end;
};

const endOfRegex = (source: string, at: number): number => {
  let inClass = false;
  let end = at + 1;
  while (
    end < source.length &&
    source[end] !== "\n" &&
    (inClass || source[end] !== "/")
  ) {
    if (source[end] === "[") inClass = true;
    if (source[end] === "]") inClass = false;
    end += source[end] === "\\" ? 2 : 1;
  }
  end++;
  while (/[a-z]/i.test(source[end] ?? "")) end++;
  return end;
};

export const tokenize = (source: string): Token[] => {
  const tokens: Token[] = [];
  const add = (type: Token["type"], start: number, end: number): number => {
    tokens.push({ type, value: source.slice(start, end), start, end });
    return end;
  };

  let at = 0;
  while (at < source.length) {
    const here = source[at]!;
    const word = /^[\p{L}\p{N}_$]+/u.exec(source.slice(at, at + 200))?.[0];
    if (/\s/.test(here)) at++;
    else if (source.startsWith("//", at))
      at = source.indexOf("\n", at) + 1 || source.length;
    else if (source.startsWith("/*", at))
      at = source.indexOf("*/", at + 2) + 2 || source.length;
    else if (here === '"' || here === "'")
      at = add("text", at, endOfQuoted(source, at));
    else if (here === "`") at = add("text", at, endOfTemplate(source, at));
    else if (here === "/" && BEFORE_REGEX.test(tokens.at(-1)?.value ?? "("))
      at = add("text", at, endOfRegex(source, at));
    else if (word) at = add("word", at, at + word.length);
    else if (source.startsWith("...", at)) at = add("punct", at, at + 3);
    else if (source.startsWith("=>", at)) at = add("punct", at, at + 2);
    else at = add("punct", at, at + 1);
  }
  return tokens;
};

export const closing = (tokens: Token[], open: number): number => {
  const opener = tokens[open]!.value;
  const closer = OPENERS[opener]!;
  let depth = 0;
  for (let i = open; i < tokens.length; i++) {
    if (tokens[i]!.value === opener) depth++;
    if (tokens[i]!.value === closer && --depth === 0) return i;
  }
  return tokens.length - 1;
};

export const isOpener = (token: Token): boolean =>
  token.type === "punct" && token.value in OPENERS;
