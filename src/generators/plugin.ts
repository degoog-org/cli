import { ExtType, type GeneratorCtx } from "../types"
import { scaffoldDir } from "../utils/files"

type PluginShape = {
  description: (name: string) => string
  card: boolean
  part: (name: string, title: string) => string
  strings: (name: string, title: string) => Record<string, string>
  tryIt: (name: string) => string
}

const command: PluginShape = {
  description: (name) => `Say hello with !${name}.`,
  card: true,
  part: (name) => `  command: {
    trigger: "${name}",
    execute: (args, { t }) => (
      <Card title={t("title")}>
        <p>{args ? t("hello", { name: args }) : t("empty")}</p>
      </Card>
    ),
  },`,
  strings: (name, title) => ({
    title,
    hello: "Hello, {name}!",
    empty: `Type something after !${name}.`,
  }),
  tryIt: (name) => `search !${name} world`,
}

const slot: PluginShape = {
  description: (name) => `Show a panel above the results for searches with "${name}" in them.`,
  card: false,
  part: (name) => `  slot: {
    position: "above-results",
    trigger: (query) => query.toLowerCase().includes("${name}"),
    execute: (query, { t }) => ({ title: t("title"), html: <p>{t("found", { query })}</p> }),
  },`,
  strings: (_name, title) => ({ title, found: "You searched for {query}." }),
  tryIt: (name) => `search ${name}`,
}

const tab: PluginShape = {
  description: () => "Add a tab to the results.",
  card: false,
  part: (_name, title) => `  tab: {
    executeSearch: async (query, { t }) => ({
      results: [
        {
          title: t("result", { query }),
          url: \`https://example.com/?q=\${encodeURIComponent(query)}\`,
          snippet: t("snippet"),
          source: "${title}",
        },
      ],
    }),
  },`,
  strings: () => ({
    result: "A result for {query}",
    snippet: "Put your own results here.",
  }),
  tryIt: (name) => `search anything and open the ${name} tab`,
}

const interceptor: PluginShape = {
  description: (name) => `Turn "${name}: words" into "${name} words" before searching.`,
  card: false,
  part: (name) => `  interceptor: {
    intercept: async (query) => ({ query: query.replace(/^${name}:\\s*/i, "${name} ") }),
  },`,
  strings: () => ({}),
  tryIt: (name) => `search ${name}: world`,
}

const routes: PluginShape = {
  description: () => "Answer on an address of your own.",
  card: false,
  part: () => `  routes: [
    {
      method: "get",
      path: "/hello",
      handler: (request, { t, query }) => <p>{t("hello", { name: query.name ?? t("you") })}</p>,
    },
  ],`,
  strings: () => ({ hello: "Hello, {name}!", you: "you" }),
  tryIt: (name) => `open /api/plugin/${name}/hello on your degoog`,
}

const SHAPES: Partial<Record<ExtType, PluginShape>> = {
  [ExtType.PluginBang]: command,
  [ExtType.PluginSlot]: slot,
  [ExtType.PluginTab]: tab,
  [ExtType.PluginIntercept]: interceptor,
  [ExtType.PluginRoutes]: routes,
}

export const isToolkitPlugin = (extType: ExtType): boolean => extType in SHAPES

const titleOf = (name: string): string => {
  const words = name.replaceAll("-", " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export const pluginDescription = (extType: ExtType, name: string): string =>
  SHAPES[extType]?.description(name) ?? ""

export const howToTry = (extType: ExtType, name: string): string => SHAPES[extType]?.tryIt(name) ?? ""

const indexTpl = (shape: PluginShape, name: string): string => {
  const title = titleOf(name)
  return `import { ${shape.card ? "Card, " : ""}extension } from "degoog";

export default extension({
  name: "${title}",
  description: ${JSON.stringify(shape.description(name))},
  isClientExposed: false,
${shape.part(name, title)}
});
`
}

export const generatePlugin = (extType: ExtType) => async (ctx: GeneratorCtx): Promise<string> => {
  const shape = SHAPES[extType]!
  const strings = shape.strings(ctx.name, titleOf(ctx.name))
  return scaffoldDir(ctx.outDir, ctx.name, {
    "index.jsx": indexTpl(shape, ctx.name),
    ...(Object.keys(strings).length > 0 ? { "locales/en.json": `${JSON.stringify(strings, null, 2)}\n` } : {}),
  })
}
