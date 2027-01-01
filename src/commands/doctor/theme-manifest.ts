import { readFile } from "node:fs/promises"
import { join } from "node:path"
import type { CheckResult } from "./types"

type Manifest = Record<string, unknown>

const MANIFEST_KEYS = [
  "name",
  "author",
  "description",
  "version",
  "css",
  "js",
  "settingsSchema",
  "dataAttrsFromSettings",
  "cssVarsFromSettings",
  "regions",
  "layerCoreCss",
  "html",
  "templates",
  "toolkit",
];

const HTML_KEYS = [
  "layout", "index", "search", "settings", "gandalf", "robots-takeover", "teapot", "404",
]

const TEMPLATE_IDS = [
  "home-logo", "home-search", "home-header", "home-footer",
  "search-header", "search-tabs", "result", "image-card", "video-card",
  "search-media-preview", "search-lightbox", "at-a-glance",
  "engine-performance", "related-searches", "image-filters",
]

const REGION_KEYS = ["phoneQuery", "sidebar", "filters", "preview"]
const PLACE_KEYS = ["desktop", "phone"]
const SPOT_KEYS = ["into", "first"]

const VAR_NAME = /^--[\w-]+$/
const UNIT = /^(?:%|[a-z]{1,5})$/i
const BLOCK_TAG = /\{\{([#^/])(if|each)(?:\s+([\w.]+))?\s*\}\}/g
const SCRIPT_TAG = /<script\b[^>]*>/gi
const SRC_ATTR = /\bsrc\s*=\s*["']([^"']+)["']/i
const UI_KIT_USE = /\bdegoog\??\.ui\b|\{[^}]*\bui\b[^}]*\}\s*=\s*window\.degoog/

type TemplateHook = {
  needle: RegExp
  what: string
  status: "fail" | "warn"
}

const TEMPLATE_HOOKS: Record<string, TemplateHook[]> = {
  "engine-performance": [
    { needle: /\bengine-retry-link\b/, what: 'an "engine-retry-link" element, or failed engines cannot be retried', status: "warn" },
    { needle: /data-engine\s*=/, what: "data-engine on the retry link and the engine-origin slot", status: "warn" },
  ],
  "related-searches": [
    { needle: /\brelated-search-link\b/, what: 'a "related-search-link" element', status: "fail" },
    { needle: /data-query\s*=/, what: "data-query on each link", status: "fail" },
  ],
  "image-filters": [
    { needle: /\bdegoog-img-filter-option\b(?!s)/, what: 'a "degoog-img-filter-option" element', status: "fail" },
    { needle: /data-group\s*=/, what: "data-group on each option", status: "fail" },
    { needle: /data-value\s*=/, what: "data-value on each option", status: "fail" },
    { needle: /\bdegoog-img-filter-options\b/, what: 'a "degoog-img-filter-options" wrapper around the options', status: "warn" },
  ],
}

export const TOOLKIT_KEYS = ["cssVarsFromSettings", "layerCoreCss", "regions"]
export const TOOLKIT_TEMPLATES = Object.keys(TEMPLATE_HOOKS)

const isRecord = (value: unknown): value is Manifest =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const fail = (label: string, detail: string): CheckResult => ({ label, status: "fail", detail })
const warn = (label: string, detail: string): CheckResult => ({ label, status: "warn", detail })
const pass = (label: string): CheckResult => ({ label, status: "pass" })

const unknownKeys = (
  found: Manifest,
  known: string[],
  where: string,
  status: "fail" | "warn",
): CheckResult[] =>
  Object.keys(found)
    .filter((key) => !known.includes(key))
    .map((key) => ({
      label: `${where} key "${key}"`,
      status,
      detail: `degoog ignores it. Known keys: ${known.join(", ")}`,
    }))

const checkCssVars = (manifest: Manifest): CheckResult[] => {
  const mapping = manifest.cssVarsFromSettings
  if (mapping === undefined) return []
  const label = "cssVarsFromSettings"
  if (!isRecord(mapping)) return [fail(label, "must be an object of setting key to CSS variable")]

  const schema = Array.isArray(manifest.settingsSchema) ? manifest.settingsSchema : []
  const keys = schema.filter(isRecord).map((field) => field.key)
  const problems: CheckResult[] = []

  for (const [key, target] of Object.entries(mapping)) {
    const at = `${label}.${key}`
    if (!keys.includes(key)) problems.push(fail(at, `no setting "${key}" in settingsSchema`))
    const name = isRecord(target) ? target.name : target
    if (typeof name !== "string" || !VAR_NAME.test(name)) {
      problems.push(fail(at, `${JSON.stringify(name)} is not a CSS variable name, it must look like "--radius"`))
    }
    if (!isRecord(target)) continue
    problems.push(...unknownKeys(target, ["name", "unit"], at, "warn"))
    const { unit } = target
    if (unit !== undefined && (typeof unit !== "string" || !UNIT.test(unit))) {
      problems.push(fail(at, `unit ${JSON.stringify(unit)} is ignored, use letters such as "px" or "%"`))
    }
  }

  return problems.length > 0 ? problems : [pass(`${label} is valid`)]
}

const checkSpot = (spot: unknown, at: string): CheckResult[] => {
  if (typeof spot === "string") {
    return spot.trim() ? [] : [fail(at, "empty selector")]
  }
  if (!isRecord(spot)) return [fail(at, 'must be a selector or { "into": selector, "first": boolean }')]
  const problems = unknownKeys(spot, SPOT_KEYS, at, "fail")
  if (typeof spot.into !== "string" || !spot.into.trim()) problems.push(fail(at, 'needs "into" with a CSS selector'))
  if (spot.first !== undefined && typeof spot.first !== "boolean") problems.push(fail(at, '"first" must be true or false'))
  return problems
}

const checkRegions = (manifest: Manifest): CheckResult[] => {
  const regions = manifest.regions
  if (regions === undefined) return []
  if (!isRecord(regions)) return [fail("regions", "must be an object")]

  const problems = unknownKeys(regions, REGION_KEYS, "regions", "fail")
  const query = regions.phoneQuery
  if (query !== undefined && (typeof query !== "string" || !query.trim())) {
    problems.push(fail("regions.phoneQuery", "must be a media query string"))
  }

  for (const name of REGION_KEYS.filter((key) => key !== "phoneQuery")) {
    const places = regions[name]
    if (places === undefined) continue
    const at = `regions.${name}`
    if (!isRecord(places) || !PLACE_KEYS.some((key) => key in places)) {
      problems.push(fail(at, 'needs "desktop", "phone" or both'))
      continue
    }
    problems.push(...unknownKeys(places, PLACE_KEYS, at, "fail"))
    for (const key of PLACE_KEYS) {
      if (places[key] !== undefined) problems.push(...checkSpot(places[key], `${at}.${key}`))
    }
  }

  return problems.length > 0 ? problems : [pass("regions is valid")]
}

const checkLayer = (manifest: Manifest): CheckResult[] => {
  const value = manifest.layerCoreCss
  if (value === undefined) return []
  if (typeof value !== "boolean") {
    return [fail("layerCoreCss", `must be true or false, got ${JSON.stringify(value)}`)]
  }
  return [pass("layerCoreCss is valid")]
}

const readText = async (path: string): Promise<string | null> => {
  try {
    return await readFile(path, "utf-8")
  } catch {
    return null
  }
}

const blockProblem = (html: string): string | null => {
  const open: string[] = []
  for (const [tag, mark, type, key] of html.matchAll(BLOCK_TAG)) {
    if (!key) return `${tag} has no name, write it as {{${mark}${type} name}}`
    const id = `${type} ${key}`
    if (mark !== "/") {
      open.push(id)
      continue
    }
    if (open.pop() !== id) return `${tag} closes a block that is not open`
  }
  return open.length > 0 ? `{{#${open[open.length - 1]}}} is never closed` : null
}

const checkTemplates = async (manifest: Manifest, dir: string): Promise<CheckResult[]> => {
  const templates = manifest.templates
  if (!isRecord(templates)) return []
  const results: CheckResult[] = []

  for (const [id, path] of Object.entries(templates)) {
    const label = `templates.${id}`
    if (!TEMPLATE_IDS.includes(id)) {
      results.push(warn(label, "degoog has no template with this id, only your own scripts can use it"))
    }
    if (typeof path !== "string") {
      results.push(fail(label, "must be a file path"))
      continue
    }
    const html = await readText(join(dir, path))
    if (html === null) continue

    const problems: CheckResult[] = []
    const blocks = blockProblem(html)
    if (blocks) problems.push(fail(label, blocks))
    for (const { needle, what, status } of TEMPLATE_HOOKS[id] ?? []) {
      if (!needle.test(html)) problems.push({ label, status, detail: `missing ${what}` })
    }
    if (problems.length > 0) results.push(...problems)
    else if (TEMPLATE_HOOKS[id]) results.push(pass(`${label} keeps what degoog needs`))
  }

  return results
}

const themeScripts = (layout: string): { src: string; runsInOrder: boolean; afterApp: boolean }[] => {
  const tags = [...layout.matchAll(SCRIPT_TAG)].map(([tag]) => ({
    src: SRC_ATTR.exec(tag)?.[1] ?? "",
    runsInOrder: /\btype\s*=\s*["']module["']|\bdefer\b/i.test(tag) && !/\basync\b/i.test(tag),
  }))
  const app = tags.findIndex((tag) => tag.src.includes("/public/app.js"))
  return tags.map((tag, index) => ({ ...tag, afterApp: app !== -1 && index > app }))
}

const checkScriptOrder = async (manifest: Manifest, dir: string): Promise<CheckResult[]> => {
  const html = manifest.html
  if (!isRecord(html) || typeof html.layout !== "string") return []
  const layout = await readText(join(dir, html.layout))
  if (layout === null) return []

  const results: CheckResult[] = []
  for (const { src, runsInOrder, afterApp } of themeScripts(layout)) {
    if (!src.startsWith("__THEME_PATH__/")) continue
    const file = src.slice("__THEME_PATH__/".length).split("?")[0] ?? ""
    const source = await readText(join(dir, file))
    if (source === null) {
      results.push(warn(`layout script ${file}`, "missing on disk"))
      continue
    }
    if (!UI_KIT_USE.test(source)) continue
    const ready = (runsInOrder && afterApp) || source.includes("DOMContentLoaded")
    results.push(ready
      ? pass(`${file} loads after app.js`)
      : warn(`${file} load order`, 'uses window.degoog.ui before app.js has run. Load it with type="module" after app.js, or wait for DOMContentLoaded'))
  }
  return results
}

export const checkThemeManifest = async (manifest: Manifest, dir: string): Promise<CheckResult[]> => [
  ...unknownKeys(manifest, MANIFEST_KEYS, "theme.json", "warn"),
  ...(isRecord(manifest.html) ? unknownKeys(manifest.html, HTML_KEYS, "theme.json html", "warn") : []),
  ...checkCssVars(manifest),
  ...checkRegions(manifest),
  ...checkLayer(manifest),
  ...(await checkTemplates(manifest, dir)),
  ...(await checkScriptOrder(manifest, dir)),
]

export const usesThemeToolkit = async (dir: string): Promise<boolean> => {
  let manifest: Manifest
  try {
    manifest = JSON.parse(await readFile(join(dir, "theme.json"), "utf-8")) as Manifest
  } catch {
    return false
  }
  if (TOOLKIT_KEYS.some((key) => manifest[key] !== undefined)) return true
  const templates = isRecord(manifest.templates) ? Object.keys(manifest.templates) : []
  if (templates.some((id) => TOOLKIT_TEMPLATES.includes(id))) return true

  const html = manifest.html
  if (!isRecord(html) || typeof html.layout !== "string") return false
  const layout = await readText(join(dir, html.layout))
  if (layout === null) return false
  for (const { src } of themeScripts(layout)) {
    if (!src.startsWith("__THEME_PATH__/")) continue
    const source = await readText(join(dir, src.slice("__THEME_PATH__/".length).split("?")[0] ?? ""))
    if (source && UI_KIT_USE.test(source)) return true
  }
  return false
}
