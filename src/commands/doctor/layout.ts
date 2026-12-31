import { join, relative } from "node:path"
import { DEPRECATED_DIR, NEW_BROWSER_SCRIPT, NEW_ENTRY, hasNewEntry, isFile } from "../../utils/extension"
import { importGraph, toPosix } from "../../utils/imports"
import type { CheckResult } from "./types"

const DOWNLOADABLE = /\.(js|mjs|cjs)$/

const exposedServerFiles = async (dir: string): Promise<string[]> => {
  const { files } = await importGraph(dir, [NEW_ENTRY])
  return [...files.keys()]
    .map((file) => toPosix(relative(dir, file)))
    .filter((file) => !file.startsWith("../") && DOWNLOADABLE.test(file))
    .filter((file) => file !== "script.js" && !NEW_BROWSER_SCRIPT.test(file))
    .sort()
}

export const checkLayout = async (dir: string): Promise<CheckResult[]> => {
  const results: CheckResult[] = []

  if (await isFile(join(dir, DEPRECATED_DIR, "index.js"))) {
    results.push({
      label: `${DEPRECATED_DIR}/index.js`,
      status: "fail",
      detail: "anybody can download this, call it index.ts",
    })
  }

  if (!(await hasNewEntry(dir))) return results

  for (const file of await exposedServerFiles(dir)) {
    results.push({
      label: file,
      status: "warn",
      detail: "anybody can download this, call it .ts or .jsx",
    })
  }
  return results
}
