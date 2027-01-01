import { relative } from "node:path";
import {
  NEW_BROWSER_SCRIPT,
  NEW_ENTRY,
  hasNewEntry,
} from "../../utils/extension";
import { checkDeprecatedEntry, hasOldVersion } from "../../deprecated/layout"; // @deprecated old extension system
import { importGraph, toPosix } from "../../utils/imports";
import type { CheckResult } from "./types";

const DOWNLOADABLE = /\.m?js$/;

const exposedServerFiles = async (dir: string): Promise<string[]> => {
  const { files } = await importGraph(dir, [NEW_ENTRY]);
  return [...files.keys()]
    .map((file) => toPosix(relative(dir, file)))
    .filter((file) => !file.startsWith("../") && DOWNLOADABLE.test(file))
    .filter((file) => file !== "script.js" && !NEW_BROWSER_SCRIPT.test(file))
    .sort();
};

export const checkLayout = async (dir: string): Promise<CheckResult[]> => {
  const results: CheckResult[] = await checkDeprecatedEntry(dir); // @deprecated old extension system

  if (!(await hasNewEntry(dir))) return results;
  if (!(await hasOldVersion(dir))) return results; // @deprecated old extension system

  for (const file of await exposedServerFiles(dir)) {
    results.push({
      label: file,
      status: "warn",
      detail: "anybody can download this, call it .ts or .jsx",
    });
  }
  return results;
};
