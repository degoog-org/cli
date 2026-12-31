import { readFile } from "node:fs/promises"
import { statSync } from "node:fs"
import { dirname, extname, join, relative, resolve, sep } from "node:path"

export type Loader = "js" | "jsx" | "ts" | "tsx"

const LOADERS: Record<string, Loader> = {
  ".js": "js",
  ".mjs": "js",
  ".cjs": "js",
  ".jsx": "jsx",
  ".ts": "ts",
  ".tsx": "tsx",
}

const SUFFIXES = [".js", ".mjs", ".cjs", ".ts", ".jsx", ".tsx", ".json"]

export const SPECIFIER_RE = /((?<![\w$.])(?:from|import|require)\s*\(?\s*)(["'`])(\.\.?(?:\/[^"'`\n$]*)?)\2/g

export const loaderFor = (file: string): Loader | undefined => LOADERS[extname(file)]

export const toPosix = (path: string): string => path.split(sep).join("/")

export const isInside = (root: string, path: string): boolean => {
  const rel = toPosix(relative(root, path))
  return rel !== "" && !rel.startsWith("../") && !rel.split("/").includes("node_modules")
}

const isFileSync = (path: string): boolean => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

export const candidates = (from: string, spec: string): string[] => {
  const base = resolve(from, spec)
  return [
    base,
    ...SUFFIXES.map((suffix) => base + suffix),
    ...SUFFIXES.map((suffix) => join(base, `index${suffix}`)),
    ...(base.endsWith(".js") ? [`${base.slice(0, -3)}.ts`, `${base.slice(0, -3)}.tsx`] : []),
  ]
}

export const resolveLocal = (from: string, spec: string): string | null =>
  candidates(from, spec).find(isFileSync) ?? null

export const localSpecifiers = (source: string, loader: Loader): string[] =>
  new Bun.Transpiler({ loader })
    .scanImports(source)
    .map((found) => found.path)
    .filter((path) => path.startsWith("."))

export type ImportGraph = {
  files: Map<string, string[]>
  missing: { from: string; spec: string }[]
  unreadable: string[]
}

export const importGraph = async (root: string, entries: string[]): Promise<ImportGraph> => {
  const graph: ImportGraph = { files: new Map(), missing: [], unreadable: [] }
  const queue = entries.map((entry) => join(root, entry))

  while (queue.length > 0) {
    const file = queue.shift()!
    if (graph.files.has(file)) continue
    const targets: string[] = []
    graph.files.set(file, targets)

    const loader = loaderFor(file)
    if (!loader) continue

    let specs: string[]
    try {
      specs = localSpecifiers(await readFile(file, "utf-8"), loader)
    } catch {
      graph.unreadable.push(file)
      continue
    }

    for (const spec of specs) {
      const target = resolveLocal(dirname(file), spec)
      if (!target) {
        graph.missing.push({ from: file, spec })
        continue
      }
      targets.push(target)
      if (isInside(root, target)) queue.push(target)
    }
  }

  return graph
}
