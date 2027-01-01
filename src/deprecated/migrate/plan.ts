/** @deprecated old extension system */

import { readFile, readdir } from "node:fs/promises";
import { isBuiltin } from "node:module";
import { basename, dirname, join, relative } from "node:path";
import {
  NEW_BROWSER_SCRIPT,
  NEW_ENTRY,
  NEW_STYLES,
  findOldEntry,
  isFile,
} from "../../utils/extension";
import {
  candidates,
  importGraph,
  isInside,
  loaderFor,
  localSpecifiers,
  resolveLocal,
  toPosix,
  type Loader,
} from "../../utils/imports";
import { DEPRECATED_DIR, DEPRECATED_ENTRY } from "../paths";

export type Move = { from: string; to: string; content?: string | undefined };

export type Plan =
  | { status: "done"; reason: string }
  | { status: "left"; reason: string }
  | { status: "move"; entry: string; moves: Move[]; shim: string };

const STAY_FILES = new Set([
  "script.js",
  "style.css",
  "template.html",
  "README.md",
  "author.json",
  NEW_ENTRY,
  ...NEW_STYLES,
]);
const STAY_DIRS = ["locales", "screenshots"];
const SKIP_DIRS = new Set([DEPRECATED_DIR, "node_modules", ...STAY_DIRS]);
const TEXT_FILE = /\.(js|mjs|cjs|ts|jsx|tsx|html|css|json)$/;

const SPECIFIER_RE =
  /((?<![\w$.])(?:from|import|require)\s*\(?\s*)(["'`])(\.\.?(?:\/[^"'`\n$]*)?)\2/g;
const NEEDS_APP_RESTART = /\bneedsAppRestart\s*[:=]\s*true\b/;
const DEFAULT_SHORTCUT = /\bdefaultBinding\b/;
const COMMONJS = /(?<![\w$.])(?:module\.exports|exports\.[A-Za-z_$])/;
const EXPORT_STAR = /^\s*export\s*\*\s*from\b/m;
const OWN_LOCATION =
  /(?<![\w$.])(?:__dirname|__filename)(?![\w$])|\bimport\.meta\b/;
const COMPUTED_IMPORT =
  /(?<![\w$.])(?:import|require)\s*\(\s*(?!(["'])[^"'\n]*\1\s*[,)])/;

const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

const compile = (
  source: string,
  loader: Loader,
  trimUnusedImports = false,
): string =>
  new Bun.Transpiler({
    loader,
    target: "bun",
    trimUnusedImports,
  }).transformSync(source);

const importedBy = (source: string): string[] =>
  new Bun.Transpiler({ loader: "js" })
    .scanImports(source)
    .map((found) => found.path);

export const readsDifferentlyAsTypeScript = (source: string): boolean => {
  try {
    if (compile(source, "js") !== compile(source, "ts")) return true;
    const kept = new Set(importedBy(compile(source, "ts", true)));
    return importedBy(compile(source, "js")).some(
      (path) => !isBuiltin(path) && !kept.has(path),
    );
  } catch {
    return true;
  }
};

const readable = (source: string, file: string): string => {
  const loader = loaderFor(file);
  if (!loader) return source;
  try {
    return new Bun.Transpiler({ loader }).transformSync(source);
  } catch {
    return source;
  }
};

export const reExportLines = (
  source: string,
  loader: Loader,
): string | null => {
  const transpiler = new Bun.Transpiler({ loader });
  const { exports } = transpiler.scan(source);
  const commonjs = exports.length === 0 && COMMONJS.test(stripComments(source));
  const hasDefault = commonjs || exports.includes("default");
  const hasNamed =
    commonjs ||
    exports.some((name) => name !== "default") ||
    EXPORT_STAR.test(transpiler.transformSync(source));

  const lines = [
    ...(hasDefault ? [`export { default } from "./${DEPRECATED_ENTRY}";`] : []),
    ...(hasNamed ? [`export * from "./${DEPRECATED_ENTRY}";`] : []),
  ];
  return lines.length > 0 ? `${lines.join("\n")}\n` : null;
};

const listFiles = async (dir: string, root = dir): Promise<string[]> => {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (dir === root && SKIP_DIRS.has(entry.name)) continue;
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      found.push(...(await listFiles(full, root)));
    } else if (entry.isFile() && TEXT_FILE.test(entry.name)) {
      found.push(full);
    }
  }
  return found;
};

const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const mentions = (text: string, file: string): boolean => {
  const name = basename(file).startsWith("index.")
    ? `${basename(dirname(file))}/${basename(file)}`
    : basename(file);
  return new RegExp(`(?<![\\w.-])${escapeRegExp(name)}(?![\\w-])`).test(text);
};

const staysByName = (rel: string): boolean =>
  STAY_FILES.has(rel) ||
  NEW_BROWSER_SCRIPT.test(rel) ||
  STAY_DIRS.some((dir) => rel.startsWith(`${dir}/`));

const filesThatStay = async (
  dir: string,
  entry: string,
  closure: Map<string, string[]>,
): Promise<{ keep: Set<string>; entryImporter: string | null }> => {
  const others = await listFiles(dir);
  const keep = new Set<string>();
  let entryImporter: string | null = null;

  const texts = new Map<string, string>();
  for (const file of new Set([...others, ...closure.keys()])) {
    if (!TEXT_FILE.test(file) || basename(file) === "author.json") continue;
    const source = readable(await readFile(file, "utf-8"), file);
    texts.set(file, source.replace(SPECIFIER_RE, '$1""'));
  }

  for (const file of closure.keys()) {
    if (file === entry || !isInside(dir, file)) continue;
    if (staysByName(toPosix(relative(dir, file)))) keep.add(file);
    else if (
      [...texts].some(([other, text]) => other !== file && mentions(text, file))
    )
      keep.add(file);
  }

  for (const file of others) {
    const loader = loaderFor(file);
    if (!loader || closure.has(file)) continue;
    let specs: string[];
    try {
      specs = localSpecifiers(await readFile(file, "utf-8"), loader);
    } catch {
      continue;
    }
    for (const spec of specs) {
      const target = resolveLocal(dirname(file), spec);
      if (target === entry) entryImporter = file;
      else if (target && closure.has(target)) keep.add(target);
    }
  }

  for (const file of keep) {
    for (const target of closure.get(file) ?? []) {
      if (target === entry) entryImporter = file;
      else if (closure.has(target)) keep.add(target);
    }
  }

  return { keep, entryImporter };
};

const rewriteImports = (
  source: string,
  from: string,
  to: string,
  moved: Map<string, string>,
): string =>
  source.replace(
    SPECIFIER_RE,
    (match, lead: string, quote: string, spec: string) => {
      const target = resolveLocal(dirname(from), spec);
      if (!target) return match;
      const next = moved.get(target) ?? target;
      if (relative(dirname(from), target) === relative(dirname(to), next))
        return match;
      const path = toPosix(relative(dirname(to), next));
      return `${lead}${quote}${path.startsWith(".") ? path : `./${path}`}${quote}`;
    },
  );

const landsWhereExpected = (
  source: string,
  loader: Loader,
  to: string,
  expected: Set<string>,
): boolean =>
  localSpecifiers(source, loader).every((spec) =>
    candidates(dirname(to), spec).some((path) => expected.has(path)),
  );

export const planMigration = async (dir: string): Promise<Plan> => {
  const entry = await findOldEntry(dir);
  if (!entry) {
    const moved = await isFile(join(dir, DEPRECATED_ENTRY));
    return {
      status: "done",
      reason: moved ? "already moved" : "no old index.js to move",
    };
  }

  const left = (reason: string): Plan => ({ status: "left", reason });
  const source = await readFile(join(dir, entry), "utf-8");
  const code = stripComments(source);
  const loader = loaderFor(entry)!;

  if (new RegExp(`from\\s*["']\\./${DEPRECATED_DIR}/`).test(code))
    return { status: "done", reason: "already moved" };
  if (await isFile(join(dir, DEPRECATED_ENTRY)))
    return left(`${DEPRECATED_ENTRY} is already there`);
  if (NEEDS_APP_RESTART.test(code)) {
    return left(
      `it sets needsAppRestart, which an old degoog reads out of the text of ${entry}`,
    );
  }
  if (DEFAULT_SHORTCUT.test(source)) {
    return left(
      `it sets a default shortcut, which an old degoog reads out of the text of ${entry}`,
    );
  }
  if (loader === "js" && readsDifferentlyAsTypeScript(source)) {
    return left(
      `${entry} reads differently as TypeScript, so renaming it would change what it does`,
    );
  }

  const graph = await importGraph(dir, [entry]);
  const rel = (file: string): string => toPosix(relative(dir, file));
  if (graph.unreadable.length > 0)
    return left(`cannot read ${rel(graph.unreadable[0]!)}`);
  if (graph.missing.length > 0) {
    const { from, spec } = graph.missing[0]!;
    return left(`${rel(from)} imports ${spec} and that file is not there`);
  }

  const shim = reExportLines(source, loader);
  if (!shim) return left(`cannot find anything that ${entry} exports`);

  const entryPath = join(dir, entry);
  const { keep, entryImporter } = await filesThatStay(
    dir,
    entryPath,
    graph.files,
  );
  if (entryImporter) return left(`${rel(entryImporter)} imports ${entry}`);

  const moved = new Map<string, string>();
  for (const file of graph.files.keys()) {
    if (!isInside(dir, file) || keep.has(file)) continue;
    const to =
      file === entryPath
        ? join(dir, DEPRECATED_ENTRY)
        : join(dir, DEPRECATED_DIR, relative(dir, file));
    if (await isFile(to)) return left(`${rel(to)} is already there`);
    moved.set(file, to);
  }

  const moves: Move[] = [];
  for (const [from, to] of moved) {
    const fileLoader = loaderFor(from);
    if (!fileLoader) {
      moves.push({ from, to });
      continue;
    }
    const before = await readFile(from, "utf-8");
    const compiled = readable(before, from);
    if (OWN_LOCATION.test(compiled) || COMPUTED_IMPORT.test(compiled)) {
      return left(
        `${rel(from)} finds files from where it sits (import.meta, __dirname or a computed import)`,
      );
    }
    const content = rewriteImports(before, from, to, moved);
    const expected = new Set(
      (graph.files.get(from) ?? []).map(
        (target) => moved.get(target) ?? target,
      ),
    );
    if (!landsWhereExpected(content, fileLoader, to, expected))
      return left(`cannot rewrite the imports of ${rel(from)}`);
    moves.push({ from, to, content: content === before ? undefined : content });
  }

  return { status: "move", entry, moves, shim };
};
