import { stat } from "node:fs/promises"
import { join } from "node:path"
import { exists } from "./detect"
import {
  CHALLENGES_MIN_DEGOOG_VERSION,
  FAVICON_SIGNER_MIN_DEGOOG_VERSION,
  TOOLKIT_MIN_DEGOOG_VERSION,
  type CheckResult,
  type ExtensionCategory,
  type StoreEntry,
  type StoreManifest,
} from "./types"

export const validateTopLevel = (manifest: StoreManifest): CheckResult[] => {
  const results: CheckResult[] = []
  for (const field of ["name", "description", "author"] as const) {
    const v = manifest[field]
    if (typeof v !== "string" || v.trim() === "") {
      results.push({
        label: `package.json has "${field}"`,
        status: field === "author" ? "warn" : "fail",
        detail:
          field === "author"
            ? "empty, fill it in before you publish"
            : "missing or empty",
      });
    } else {
      results.push({ label: `package.json has "${field}"`, status: "pass" })
    }
  }
  return results
}

const REQUIRED_ENTRY_FIELDS = ["path", "name", "description", "version"] as const

export const validateEntry = (
  entry: StoreEntry,
  category: ExtensionCategory,
  index: number,
): CheckResult[] => {
  const results: CheckResult[] = []
  const label = `${category}[${index}]${entry.path ? ` "${entry.path}"` : ""}`

  for (const field of REQUIRED_ENTRY_FIELDS) {
    const v = entry[field]
    if (typeof v !== "string" || v.trim() === "") {
      results.push({
        label: `${label}.${field}`,
        status: "fail",
        detail: "missing or empty",
      })
    }
  }

  if (category === "plugins") {
    if (typeof entry.type !== "string" || entry.type.trim() === "") {
      results.push({
        label: `${label}.type`,
        status: "fail",
        detail: "missing - plugin entries require type",
      })
    }
  }

  return results
}

export const findDuplicateEntries = (
  entries: StoreEntry[],
  category: ExtensionCategory,
): CheckResult[] => {
  const seen = new Map<string, number>()
  const results: CheckResult[] = []
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    if (!entry || typeof entry.path !== "string") continue
    const prev = seen.get(entry.path)
    if (prev !== undefined) {
      results.push({
        label: `${category}[${i}] "${entry.path}"`,
        status: "fail",
        detail: `duplicate of ${category}[${prev}]`,
      })
    } else {
      seen.set(entry.path, i)
    }
  }
  return results
}

export type PathValidation = {
  results: CheckResult[]
  toRemove: Set<number>
}

export const validatePathExistence = async (
  storeDir: string,
  category: ExtensionCategory,
  entries: StoreEntry[],
  doFix: boolean,
): Promise<PathValidation> => {
  const results: CheckResult[] = []
  const toRemove = new Set<number>()

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    if (!entry || typeof entry.path !== "string") continue
    const full = join(storeDir, entry.path)
    let isDir = false
    if (await exists(full)) {
      try {
        isDir = (await stat(full)).isDirectory()
      } catch {
        isDir = false
      }
    }
    if (isDir) continue
    if (doFix) {
      toRemove.add(i)
      results.push({
        label: `${category}[${i}] "${entry.path}"`,
        status: "fix",
        detail: "removed - folder missing on disk",
      })
    } else {
      results.push({
        label: `${category}[${i}] "${entry.path}"`,
        status: "fail",
        detail: "folder does not exist on disk",
      })
    }
  }

  return { results, toRemove }
}

const versionParts = (version: string): number[] =>
  (version.trim().replace(/^v/, "").split("-")[0] ?? "")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0)

export const isVersionAtLeast = (version: string, minimum: string): boolean => {
  const have = versionParts(version)
  const want = versionParts(minimum)
  for (let i = 0; i < Math.max(have.length, want.length); i++) {
    const a = have[i] ?? 0
    const b = want[i] ?? 0
    if (a !== b) return a > b
  }
  return true
}

const validateMinVersion = (entry: StoreEntry, minimum: string, who: string): CheckResult => {
  const label = `package.json minDegoogVersion >= ${minimum}`
  const v = entry.minDegoogVersion
  if (typeof v !== "string" || v.trim() === "") {
    return { label, status: "warn", detail: `missing - ${who} need degoog ${minimum} or newer` }
  }
  if (!isVersionAtLeast(v, minimum)) {
    return { label, status: "warn", detail: `set to ${v} - ${who} need degoog ${minimum} or newer` }
  }
  return { label, status: "pass" }
}

export const validateChallengesMinVersion = (entry: StoreEntry): CheckResult =>
  validateMinVersion(entry, CHALLENGES_MIN_DEGOOG_VERSION, 'engines that set "challenges"')

export const validateFaviconSignerMinVersion = (entry: StoreEntry): CheckResult =>
  validateMinVersion(entry, FAVICON_SIGNER_MIN_DEGOOG_VERSION, "plugins that call signFaviconUrl")

export const validateToolkitMinVersion = (entry: StoreEntry): CheckResult =>
  validateMinVersion(entry, TOOLKIT_MIN_DEGOOG_VERSION, "themes that use the 1.4.0 theming features")

export const validateNewOnlyMinVersion = (
  entry: StoreEntry,
  doFix: boolean,
): CheckResult => {
  const result = validateMinVersion(
    entry,
    TOOLKIT_MIN_DEGOOG_VERSION,
    "plugins with only index.jsx",
  );
  if (result.status === "pass") return result;
  if (!doFix) return { ...result, status: "fail" };
  entry.minDegoogVersion = TOOLKIT_MIN_DEGOOG_VERSION;
  return {
    ...result,
    status: "fix",
    detail: `set to ${TOOLKIT_MIN_DEGOOG_VERSION}`,
  };
};
