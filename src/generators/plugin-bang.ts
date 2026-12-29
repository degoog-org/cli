import { scaffoldDir, authorJsonTpl, readmeTpl } from "../utils/files"
import type { GeneratorCtx } from "../types"
import { homeCardsFiles, homeCardsProp } from "./home-cards"

const indexTpl = (name: string, homeCards?: boolean) => `// If this file also exports other hooks (slot, interceptor, tab, etc.) and
// you want a single settings card for all of them, add a top-level plugin identity:
//
// export const plugin = {
//   id: "${name}",
//   name: "${name}",
//   description: "...",
//   settingsSchema: [ /* shared fields */ ],
// };
//
// Every hook in this file then shares that id and shows as one card in settings.

export default {
  name: "${name}",
  description: "${name} bang command",
  trigger: "${name}",

  /**
   * Set to true if your execute() returns HTML that causes the browser
   * to fetch external URLs (images, scripts, etc.).
   * Set to false if all network access goes through context.fetch / signProxyUrl.
   * Leave it unset and the degoog settings page shows an ambiguous badge.
   */
  isClientExposed: false,
${homeCardsProp(homeCards)}
  // aliases: ["${name}2"],
  // naturalLanguagePhrases: ["do something with"],

  // settingsSchema: [
  //   { key: "apiKey", label: "API Key", type: "password", required: true },
  //   // Field types: text, password, url, number, toggle, textarea, select,
  //   // multiselect, hex, range, file, urllist, list, info.
  //   { key: "accent", label: "Accent colour", type: "hex" },
  //   { key: "weight", label: "Weight", type: "range", min: "0", max: "10", step: "1" },
  //   // Uploaded files land in your plugin's uploads/ folder; the value is the
  //   // served path (/plugins/<folderName>/uploads/<file>).
  //   { key: "logo", label: "Logo", type: "file", accept: "image/*", maxSizeKb: "512" },
  //   // Give fields the same "fieldset" to group them under one titled section.
  //   { key: "host", label: "Host", type: "text", fieldset: "Connection" },
  //   { key: "port", label: "Port", type: "number", fieldset: "Connection" },
  //   // A "list" field lets users manage a repeatable list of structured rows
  //   // that can be reordered by drag and drop (the stored order is the position).
  //   // The value arrives in configure() as a JSON array string; JSON.parse it.
  //   // {
  //   //   key: "bangs", label: "Custom bangs", type: "list", addLabel: "+ Add bang",
  //   //   itemSchema: [
  //   //     { key: "shortcut", label: "Shortcut", type: "text" },
  //   //     // URL templates can use {{{s}}} or %s where the query goes.
  //   //     { key: "url", label: "URL template", type: "text" },
  //   //     { key: "openBase", label: "Open base path", type: "toggle" },
  //   //   ],
  //   // },
  // ],
  //
  // configure(settings) {},
  // needsAppRestart: true, // set true if this command needs a server restart to work (e.g. registers a WebSocket route)
  //
  // async init(ctx) {
  //   ctx.template // template.html contents
  //   ctx.pluginId // installed plugin folder ID assigned by degoog (alias: ctx.id)
  //   ctx.apiBase  // /api/plugin/<ctx.pluginId>, the base for your own routes
  //   ctx.routeUrl // (path) => /api/plugin/<ctx.pluginId>/<path>
  //   ctx.dir      // absolute path to plugin folder (do NOT derive route IDs from it)
  //   ctx.readFile // async file reader
  //   ctx.signProxyUrl   // (url) => signed /api/proxy/image URL for an external image
  //   ctx.signFaviconUrl // (url) => signed /api/proxy/favicon URL for the url's host, "" when no favicon provider is enabled
  // },

  async execute(args: string, context: {
    template: string
    dir: string
    readFile: (filename: string) => Promise<string>
    signProxyUrl: (url: string) => string
    fetch: typeof fetch
    authenticated: boolean
    useCache: <T>(namespace: string, defaultTtlMs: number) => {
      get: (key: string) => Promise<T | null>
      set: (key: string, value: T, ttlMs?: number) => Promise<void>
      delete: (key: string) => Promise<void>
      clear: () => Promise<void>
    }
  }) {
    return {
      title: "${name}",
      html: context.template || "<p>Result goes here</p>",
      // totalPages: 1,
    }
  },
}
`

export const generatePluginBang = async (ctx: GeneratorCtx) =>
  scaffoldDir(ctx.outDir, ctx.name, {
    "index.ts": indexTpl(ctx.name, ctx.homeCards),
    ...homeCardsFiles(ctx.name, ctx.homeCards),
    "template.html": "",
    "README.md": readmeTpl(ctx.name, `A bang command plugin. Trigger with \`!${ctx.name} <query>\`.`),
    "author.json": authorJsonTpl(ctx.config),
  })
