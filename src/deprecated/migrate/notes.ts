/** @deprecated old extension system */

import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  NEW_BROWSER_SCRIPT,
  NEW_STYLES,
  hasNewEntry,
  NEW_ENTRY,
} from "../../utils/extension";
import { importGraph } from "../../utils/imports";

const OLD_SCRIPT_OR_STYLE = /\.(js|mjs|cjs|css)$/;
const ALREADY_NOTED = "is deprecated, please don't maintain it";
const MUST_STAY_FIRST =
  /^\uFEFF?(?:#!.*\r?\n|@charset\s+"[^"]*";[ \t]*\r?\n?)?/;

export const REMOVAL_PLAN =
  "We plan on removing the old extension system in March 2027";

const STORE_AUTHOR_LINES = [
  "@fccview here - this file is deprecated, please don't maintain it.",
  "Sorry for the mess, but I really wanted to make the extension system neater",
  "whilst making sure nothing broke for anyone using the old one",
  "so this is only here for old degoog versions and old themes.",
  "",
];

const EVERYONE_LINES = [
  "This file is deprecated, please don't maintain it.",
  "It's only here for old degoog versions and old themes, and not for long!",
];

export const deprecationNote = (file: string, official: boolean): string => {
  const target = file.endsWith(".css") ? "index.css" : NEW_ENTRY;
  const lines = [
    ...(official ? STORE_AUTHOR_LINES : EVERYONE_LINES),
    `The one you want is ${target}`,
    "",
    `${REMOVAL_PLAN}, this file ${official ? "goes with it" : "can go then"}.`,
  ];
  return [
    "/**",
    ...lines.map((line) => (line ? ` * ${line}` : " *")),
    " */",
    "",
  ].join("\n");
};

export const addNote = (
  source: string,
  file: string,
  official: boolean,
): string => {
  if (source.includes(ALREADY_NOTED)) return source;
  const head = MUST_STAY_FIRST.exec(source)?.[0] ?? "";
  const note = deprecationNote(file, official);
  return (
    head +
    (source.includes("\r\n") ? note.replaceAll("\n", "\r\n") : note) +
    source.slice(head.length)
  );
};

const usedByNewFiles = async (
  dir: string,
  files: string[],
): Promise<Set<string>> => {
  const entries = [
    ...((await hasNewEntry(dir)) ? [NEW_ENTRY] : []),
    ...files.filter((file) => NEW_BROWSER_SCRIPT.test(file)),
  ];
  const graph = await importGraph(dir, entries);
  return new Set(graph.files.keys());
};

export const markOldFiles = async (
  dir: string,
  official: boolean,
): Promise<string[]> => {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();
  const fresh = await usedByNewFiles(dir, files);
  const marked: string[] = [];

  for (const file of files) {
    if (!OLD_SCRIPT_OR_STYLE.test(file)) continue;
    if (
      NEW_STYLES.includes(file) ||
      NEW_BROWSER_SCRIPT.test(file) ||
      fresh.has(join(dir, file))
    )
      continue;
    const path = join(dir, file);
    const source = await readFile(path, "utf-8");
    const next = addNote(source, file, official);
    if (next === source) continue;
    await writeFile(path, next, "utf-8");
    marked.push(file);
  }

  return marked;
};
