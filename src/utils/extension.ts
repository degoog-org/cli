import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { DEPRECATED_ENTRY } from "../deprecated/paths"; // @deprecated old extension system

export const NEW_ENTRY = "index.jsx";

export const OLD_ENTRIES = ["index.js", "index.ts", "index.mjs", "index.cjs"];

export const NEW_STYLES = ["index.css", "page.css"];

export const NEW_BROWSER_SCRIPT = /\.client\.jsx?$/;

export const isFile = async (path: string): Promise<boolean> => {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
};

export const findOldEntry = async (dir: string): Promise<string | null> => {
  for (const file of OLD_ENTRIES) {
    if (await isFile(join(dir, file))) return file;
  }
  return null;
};

export const hasNewEntry = (dir: string): Promise<boolean> =>
  isFile(join(dir, NEW_ENTRY));

export const isNewOnly = async (dir: string): Promise<boolean> =>
  (await hasNewEntry(dir)) && (await findOldEntry(dir)) === null;

export const readEntrySource = async (dir: string): Promise<string | null> => {
  const sources: string[] = [];
  const files = [
    NEW_ENTRY,
    await findOldEntry(dir),
    DEPRECATED_ENTRY, // @deprecated old extension system
  ];
  for (const file of files) {
    if (file && (await isFile(join(dir, file))))
      sources.push(await readFile(join(dir, file), "utf-8"));
  }
  return sources.length > 0 ? sources.join("\n") : null;
};
