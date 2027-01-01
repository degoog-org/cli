import { readFile, writeFile, readdir } from "node:fs/promises";
import type { Dirent } from "node:fs";
import { join, basename } from "node:path";
import { exists } from "./detect";
import { checkThemeManifest } from "./theme-manifest";
import { findStoreRoot } from "../../utils/store";
import { checkImageSizes } from "./images";
import { checkLayout } from "./layout";
import { NEW_BROWSER_SCRIPT, readEntrySource } from "../../utils/extension";
import { DEPRECATED_DIR } from "../../deprecated/paths"; // @deprecated old extension system
import {
  ENGINE_CHALLENGES,
  type CheckResult,
  type ExtensionKind,
  type RunSummary,
} from "./types";

const readJson = async <T>(path: string): Promise<T | null> => {
  try {
    return JSON.parse(await readFile(path, "utf-8")) as T
  } catch {
    return null
  }
}

const writeJson = async (path: string, data: unknown): Promise<void> => {
  await writeFile(path, JSON.stringify(data, null, 2) + "\n", "utf-8")
}

const checkManifestField = async (
  manifest: Record<string, unknown>,
  field: string,
  manifestPath: string,
  doFix: boolean,
  defaultVal: unknown,
  requireNonEmpty = false,
): Promise<CheckResult> => {
  const missing = manifest[field] == null
  const empty = requireNonEmpty && String(manifest[field] ?? "").trim() === ""
  if (!missing && !empty) return { label: `manifest has "${field}"`, status: "pass" }
  if (!doFix) {
    return {
      label: `manifest has "${field}"`,
      status: "fail",
      detail: missing ? "missing" : "empty",
    }
  }
  manifest[field] = defaultVal
  await writeJson(manifestPath, manifest)
  return {
    label: `manifest has "${field}"`,
    status: "fix",
    detail: `set to ${JSON.stringify(defaultVal)}`,
  }
}

const checkThemePaths = async (
  manifest: Record<string, unknown>,
  dir: string,
): Promise<CheckResult[]> => {
  const results: CheckResult[] = []
  const check = async (label: string, filePath: string): Promise<void> => {
    const full = join(dir, filePath)
    const ok = await exists(full)
    results.push({
      label,
      status: ok ? "pass" : "warn",
      detail: ok ? undefined : `missing: ${filePath}`,
    })
  }

  if (typeof manifest.css === "string") await check("css file resolves", manifest.css)

  const html = manifest.html as Record<string, string> | undefined
  if (html && typeof html === "object") {
    for (const [key, path] of Object.entries(html)) {
      if (typeof path === "string") await check(`html.${key} resolves`, path)
    }
  }

  const templates = manifest.templates as Record<string, string> | undefined
  if (templates && typeof templates === "object") {
    for (const [key, path] of Object.entries(templates)) {
      if (typeof path === "string") await check(`templates.${key} resolves`, path)
    }
  }

  return results
}

const SOURCE_EXT = /\.(js|mjs|cjs|ts|jsx|tsx)$/;
const PLUGIN_LITERAL_RE =
  /(["'`])\/api\/plugin\/([A-Za-z0-9._-]+)((?:\/[^"'`]*)?)\1/g;
const PLUGIN_LITERAL_TEST = /(["'`])\/api\/plugin\/[A-Za-z0-9._-]+/;
const BASENAME_DIR_RE = /basename\(\s*ctx\.dir\s*\)/g;
const BASENAME_IMPORT_RE =
  /^\s*import\s*\{\s*basename\s*\}\s*from\s*["'](?:node:)?path["'];?\s*$\n?/m;

const migrateClientScript = (src: string): { out: string; count: number } => {
  let count = 0
  const out = src.replace(PLUGIN_LITERAL_RE, (_m, _q, _id, rest: string) => {
    count++
    return "`/api/plugin/${__PLUGIN_ID__}" + (rest || "") + "`"
  })
  return { out, count }
}

const migrateServerSource = (src: string): { out: string; basenameFixed: number } => {
  let basenameFixed = 0
  let out = src.replace(BASENAME_DIR_RE, () => {
    basenameFixed++
    return "ctx.pluginId"
  })
  if (basenameFixed > 0) {
    const withoutImport = out.replace(BASENAME_IMPORT_RE, "")
    if (!/\bbasename\b/.test(withoutImport)) out = withoutImport
  }
  return { out, basenameFixed }
}

const checkRouteConventions = async (dir: string, doFix: boolean): Promise<CheckResult[]> => {
  const results: CheckResult[] = []
  let entries: string[]
  try {
    entries = await readdir(dir)
  } catch {
    return results
  }
  const deprecated = await readdir(join(dir, DEPRECATED_DIR)).catch(
    (): string[] => [],
  );
  const sourceFiles = [
    ...entries,
    ...deprecated.map((file) => `${DEPRECATED_DIR}/${file}`),
  ].filter((file) => SOURCE_EXT.test(file) && !NEW_BROWSER_SCRIPT.test(file));
  let hadFindings = false;

  for (const file of sourceFiles) {
    const full = join(dir, file)
    let src: string
    try {
      src = await readFile(full, "utf-8")
    } catch {
      continue
    }
    const isClientScript = file === "script.js"

    if (isClientScript) {
      const { out, count } = migrateClientScript(src)
      if (count === 0) continue
      hadFindings = true
      if (doFix) {
        await writeFile(full, out, "utf-8")
        results.push({
          label: `${file} route IDs`,
          status: "fix",
          detail: `rewrote ${count} hardcoded /api/plugin/<id> to __PLUGIN_ID__`,
        })
      } else {
        results.push({
          label: `${file} route IDs`,
          status: "fail",
          detail: `${count} hardcoded /api/plugin/<id> - use \`/api/plugin/\${__PLUGIN_ID__}/...\``,
        })
      }
      continue
    }

    const { out, basenameFixed } = migrateServerSource(src)
    if (doFix && basenameFixed > 0) {
      hadFindings = true
      await writeFile(full, out, "utf-8")
      results.push({
        label: `${file} route IDs`,
        status: "fix",
        detail: `replaced ${basenameFixed} basename(ctx.dir) with ctx.pluginId`,
      })
    } else if (basenameFixed > 0) {
      hadFindings = true
      results.push({
        label: `${file} route IDs`,
        status: "fail",
        detail: "basename(ctx.dir) used for route ID - use ctx.pluginId / ctx.apiBase",
      })
    }

    const finalSrc = doFix ? out : src
    if (PLUGIN_LITERAL_TEST.test(finalSrc)) {
      hadFindings = true
      results.push({
        label: `${file} route IDs`,
        status: "warn",
        detail: "hardcoded /api/plugin/<id> in backend - build URLs from ctx.apiBase / ctx.routeUrl()",
      })
    }
  }

  if (!hadFindings) {
    results.push({ label: "route IDs use __PLUGIN_ID__ / ctx.apiBase", status: "pass" })
  }
  return results
}

const FAVICON_SOURCE_EXT = /\.(js|mjs|cjs|ts|jsx|tsx|html)$/;
const HAND_BUILT_FAVICON_RE = /\/api\/proxy\/favicon\?domain=/;
const FAVICON_SIGNER_RE = /\bsignFaviconUrl\b/;

const readPluginSources = async (dir: string, rel = ""): Promise<{ file: string; src: string }[]> => {
  let entries: Dirent[]
  try {
    entries = await readdir(join(dir, rel), { withFileTypes: true })
  } catch {
    return []
  }
  const out: { file: string; src: string }[] = []
  for (const entry of entries) {
    const file = rel ? `${rel}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue
      out.push(...(await readPluginSources(dir, file)))
    } else if (FAVICON_SOURCE_EXT.test(entry.name)) {
      try {
        out.push({ file, src: await readFile(join(dir, file), "utf-8") })
      } catch {
        continue
      }
    }
  }
  return out
}

export const checkFaviconUrls = async (dir: string): Promise<CheckResult[]> => {
  const offenders = (await readPluginSources(dir))
    .filter(({ src }) => HAND_BUILT_FAVICON_RE.test(src))
    .map(({ file }) => file)
  if (offenders.length === 0) {
    return [{ label: "favicon URLs are signed by degoog", status: "pass" }]
  }
  return offenders.map((file) => ({
    label: `${file} favicon URLs`,
    status: "fail",
    detail: "hand-built /api/proxy/favicon URL gets a 403 - sign it on the server with ctx.signFaviconUrl(url)",
  }))
}

export const usesFaviconSigner = async (dir: string): Promise<boolean> =>
  (await readPluginSources(dir)).some(({ src }) => FAVICON_SIGNER_RE.test(src))

const CHALLENGES_RE = /(?<![.\w$])challenges\s*[:=]\s*(\[[^\]]*\]|[^\s,;}]+)/;
const HANDLES_CHALLENGES_RE =
  /(?<![.\w$])handlesChallenges\s*[:=]\s*([^\s,;}]+)/;
const STRING_LITERAL_RE = /^(["'`])([^"'`]*)\1$/;

const HOME_CARDS_RE = /(?<![.\w$])homeCards\s*:\s*([^,}\n]+)/
const NOT_A_SWITCH_RE = /^(["'`\d[{]|null\b|undefined\b)/

const hasBrowserScript = async (dir: string): Promise<boolean> =>
  (await readdir(dir)).some(
    (file) => file === "script.js" || NEW_BROWSER_SCRIPT.test(file),
  );

export const checkChallengesValue = (raw: string): CheckResult => {
  const label = '"challenges" is valid'
  if (!raw.startsWith("[")) {
    return { label, status: "fail", detail: 'must be an array, e.g. ["anubis"]' }
  }
  const items = raw
    .slice(1, -1)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
  const unknown = items.filter((item) => {
    const kind = STRING_LITERAL_RE.exec(item)?.[2]
    return kind === undefined || !ENGINE_CHALLENGES.includes(kind)
  })
  if (unknown.length > 0) {
    return {
      label,
      status: "fail",
      detail: `unknown kind ${unknown.join(", ")} - supported: ${ENGINE_CHALLENGES.map((k) => `"${k}"`).join(", ")}`,
    }
  }
  return { label, status: "pass" }
}

export const checkHandlesChallengesValue = (raw: string): CheckResult => {
  const label = '"handlesChallenges" is valid'
  if (raw === "true" || raw === "false") return { label, status: "pass" }
  return { label, status: "fail", detail: `must be true or false, got ${raw}` }
}

export const declaresChallenges = async (dir: string): Promise<boolean> => {
  const src = await readEntrySource(dir)
  return src !== null && CHALLENGES_RE.test(src)
}

export const checkHomeCards = async (dir: string): Promise<CheckResult[]> => {
  const src = await readEntrySource(dir)
  const raw = src === null ? undefined : HOME_CARDS_RE.exec(src)?.[1]?.trim()
  if (raw === undefined) return []
  const label = '"homeCards" is valid'
  if (NOT_A_SWITCH_RE.test(raw)) {
    return [{ label, status: "fail", detail: `must be true, false or a function, got ${raw}` }]
  }
  if (raw !== "false" && !(await hasBrowserScript(dir))) {
    return [
      {
        label,
        status: "warn",
        detail: "no script.js or .client.jsx to add the cards to the home page",
      },
    ];
  }
  return [{ label, status: "pass" }]
}

const checkChallengeProps = async (
  dir: string,
  kind: ExtensionKind,
): Promise<CheckResult[]> => {
  const src = await readEntrySource(dir)
  if (src === null) return []
  if (kind === "engine") {
    const raw = CHALLENGES_RE.exec(src)?.[1]
    return raw === undefined ? [] : [checkChallengesValue(raw)]
  }
  if (kind === "transport") {
    const raw = HANDLES_CHALLENGES_RE.exec(src)?.[1]
    return raw === undefined ? [] : [checkHandlesChallengesValue(raw)]
  }
  return []
}

const runThemeChecks = async (dir: string, doFix: boolean): Promise<RunSummary> => {
  const results: CheckResult[] = []
  let failed = false

  const themePath = join(dir, "theme.json")
  let manifest = await readJson<Record<string, unknown>>(themePath)

  if (!manifest) {
    if (doFix) {
      manifest = { name: basename(dir), description: "" }
      await writeJson(themePath, manifest)
      results.push({ label: "theme.json exists", status: "fix", detail: "created minimal manifest" })
    } else {
      results.push({ label: "theme.json exists", status: "fail" })
      failed = true
      manifest = {}
    }
  } else {
    results.push({ label: "theme.json exists", status: "pass" })
  }

  if ("version" in manifest) {
    if (doFix) {
      delete manifest.version
      await writeJson(themePath, manifest)
      results.push({
        label: 'theme.json has no "version"',
        status: "fix",
        detail: "removed deprecated field",
      })
    } else {
      results.push({
        label: 'theme.json has no "version"',
        status: "warn",
        detail: "deprecated - version lives in store package.json",
      })
    }
  }

  for (const [field, def, req] of [
    ["name", basename(dir), true],
    ["description", "", false],
  ] as const) {
    const r = await checkManifestField(manifest, field, themePath, doFix, def, req)
    results.push(r)
    if (r.status === "fail") failed = true
  }

  const pathChecks = await checkThemePaths(manifest, dir)
  results.push(...pathChecks)
  if (pathChecks.some((c) => c.status === "warn")) failed = true

  const manifestChecks = await checkThemeManifest(manifest, dir)
  results.push(...manifestChecks)
  if (manifestChecks.some((c) => c.status === "fail")) failed = true

  return { results, failed }
}

const checkAuthorJson = async (
  dir: string,
  doFix: boolean,
): Promise<{ result: CheckResult; failed: boolean }> => {
  const authorPath = join(dir, "author.json")
  if (await exists(authorPath)) {
    return { result: { label: "author.json exists", status: "pass" }, failed: false }
  }
  if (doFix) {
    await writeJson(authorPath, { name: "", url: "" })
    return {
      result: { label: "author.json exists", status: "fix", detail: "created with empty fields" },
      failed: false,
    }
  }
  return { result: { label: "author.json exists", status: "fail" }, failed: true }
}

export const runChecks = async (
  dir: string,
  doFix: boolean,
  kind: ExtensionKind,
): Promise<RunSummary> => {
  const results: CheckResult[] = []
  let failed = false

  if (kind === "unknown") {
    results.push({
      label: "extension type detected",
      status: "fail",
      detail:
        "the type comes from the parent folder, name it plugins, engines, transports, autocomplete or favicon",
    });
    return { results, failed: true };
  }

  results.push({ label: `extension type: ${kind}`, status: "pass" })

  if (kind === "theme") {
    const themeRes = await runThemeChecks(dir, doFix)
    results.push(...themeRes.results)
    if (themeRes.failed) failed = true
  }

  const inStore = await findStoreRoot(dir)
  if (!inStore) {
    const authorRes = await checkAuthorJson(dir, doFix)
    results.push(authorRes.result)
    if (authorRes.failed) failed = true
  }

  if (kind === "engine" || kind === "transport") {
    const challengeChecks = await checkChallengeProps(dir, kind)
    results.push(...challengeChecks)
    if (challengeChecks.some((c) => c.status === "fail")) failed = true
  }

  if (kind === "plugin") {
    const routeChecks = await checkRouteConventions(dir, doFix);
    results.push(...routeChecks);
    if (routeChecks.some((c) => c.status === "fail")) failed = true;
    const faviconChecks = await checkFaviconUrls(dir);
    results.push(...faviconChecks);
    if (faviconChecks.some((c) => c.status === "fail")) failed = true;
    const homeChecks = await checkHomeCards(dir);
    results.push(...homeChecks);
    if (homeChecks.some((c) => c.status === "fail")) failed = true;
    const layoutChecks = await checkLayout(dir);
    results.push(...layoutChecks);
    if (layoutChecks.some((c) => c.status === "fail")) failed = true;
  }

  results.push(...(await checkImageSizes(dir)))

  return { results, failed }
}
