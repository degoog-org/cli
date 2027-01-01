import * as p from "@clack/prompts"
import { scaffoldDir, authorJsonTpl } from "../utils/files"
import { t } from "../utils/theme"
import { isHeadless } from "../utils/headless"
import type { GeneratorCtx } from "../types"
import { TOOLKIT_MIN_DEGOOG_VERSION } from "../commands/doctor/types"
import {
  layoutHtml, indexHtml, searchHtml, html404,
  gandalfHtml, robotsHtml,
  idxHeaderHtml, idxLogoHtml, idxSearchHtml, idxFooterHtml,
  srchHeaderHtml, srchTabsHtml, srchResultHtml,
  srchImageCardHtml, srchVideoCardHtml,
  srchMediaPreviewHtml, srchLightboxHtml, srchAtAGlanceHtml,
  srchEnginePerfHtml, srchRelatedHtml, srchImageFiltersHtml,
} from "../templates/theme-assets"
import { HTMLBundle } from "bun"

export const HTML_PAGE_KEYS = ["layout", "index", "search", "404", "gandalf", "robots-takeover"] as const
const TEMPLATE_KEYS = [
  "home-logo", "home-search", "home-header", "home-footer",
  "search-header", "search-tabs", "result", "image-card",
  "video-card", "search-media-preview", "search-lightbox", "at-a-glance",
  "engine-performance", "related-searches", "image-filters",
] as const

type HtmlPageKey = typeof HTML_PAGE_KEYS[number]
type TemplateKey = typeof TEMPLATE_KEYS[number]

const PAGE_PATHS: Record<HtmlPageKey, string> = {
  "layout": "layout.html",
  "index": "index.html",
  "search": "search.html",
  "404": "404.html",
  "gandalf": "easter-eggs/gandalf.html",
  "robots-takeover": "easter-eggs/robots-takeover.html",
}

const PAGE_CONTENT: Record<HtmlPageKey, HTMLBundle> = {
  "layout": layoutHtml,
  "index": indexHtml,
  "search": searchHtml,
  "404": html404,
  "gandalf": gandalfHtml,
  "robots-takeover": robotsHtml,
}

const TPL_PATHS: Record<TemplateKey, string> = {
  "home-logo": "index-templates/logo.html",
  "home-search": "index-templates/search.html",
  "home-header": "index-templates/header.html",
  "home-footer": "index-templates/footer.html",
  "search-header": "search-templates/header.html",
  "search-tabs": "search-templates/tabs.html",
  "result": "search-templates/result.html",
  "image-card": "search-templates/image-card.html",
  "video-card": "search-templates/video-card.html",
  "search-media-preview": "search-templates/media-preview.html",
  "search-lightbox": "search-templates/lightbox.html",
  "at-a-glance": "search-templates/at-a-glance.html",
  "engine-performance": "search-templates/engine-performance.html",
  "related-searches": "search-templates/related-searches.html",
  "image-filters": "search-templates/image-filters.html",
}

const TPL_CONTENT: Record<TemplateKey, HTMLBundle> = {
  "home-logo": idxLogoHtml,
  "home-search": idxSearchHtml,
  "home-header": idxHeaderHtml,
  "home-footer": idxFooterHtml,
  "search-header": srchHeaderHtml,
  "search-tabs": srchTabsHtml,
  "result": srchResultHtml,
  "image-card": srchImageCardHtml,
  "video-card": srchVideoCardHtml,
  "search-media-preview": srchMediaPreviewHtml,
  "search-lightbox": srchLightboxHtml,
  "at-a-glance": srchAtAGlanceHtml,
  "engine-performance": srchEnginePerfHtml,
  "related-searches": srchRelatedHtml,
  "image-filters": srchImageFiltersHtml,
}

const SCRIPT_PATH = "js/theme.js"
const APP_SCRIPT = '<script type="module" src="/public/app.js?v=__APP_VERSION__"></script>'
const THEME_SCRIPT = `<script type="module" src="__THEME_PATH__/${SCRIPT_PATH}"></script>`

const scriptTpl = () => `const { ui } = window.degoog;

ui.fadeEdges("#results-tabs", { follow: ".results-tab.active" });
ui.fitPlaceholder("#results-search-input");
`

const layoutWithScript = (): string =>
  String(layoutHtml).replace(APP_SCRIPT, `${APP_SCRIPT}\n    ${THEME_SCRIPT}`)

const cssTpl = () => `:root {
  --primary: #5673ac;
  --primary-hover: #3b547c;
  --primary-rgb: 66, 133, 244;
  --brand-blue: #4285f4;
  --brand-yellow: #fbbc05;
  --danger: #ea4335;
  --warning: #c17d00;
  --success: #34a853;
  --bg: #f1f1f1;
  --bg-light: #fafafa;
  --bg-hover: #fafafa;
  --border: #c8d0da;
  --border-light: #dedede;
  --text-primary: #343536;
  --text-secondary: #4b5563;
  --text-link: #1a0dab;
  --text-link-visited: #681da8;
  --text-cite: #111827;
  --text-snippet: #374151;
  --search-bar-bg: #f7f8fb;
  --search-bar-bg-hover: #f7f8fb;
  --btn-bg: #f7f8fb;
  --btn-text: var(--text-primary);
  --overlay-bg: rgba(0, 0, 0, 0.4);
  --white: #fff;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --primary: #5673ac;
    --primary-hover: #3b547c;
    --primary-rgb: 66, 133, 244;
    --brand-blue: #4285f4;
    --brand-yellow: #fbbc05;
    --danger: #ea4335;
    --warning: #fbbc05;
    --success: #34a853;
    --bg: #25272e;
    --bg-light: #303134;
    --bg-hover: #3c4043;
    --border: #5f6368;
    --border-light: #303134;
    --text-primary: #dddddd;
    --text-secondary: #9aa0a6;
    --text-link: #8ab4f8;
    --text-link-visited: #c58af9;
    --text-cite: #bdc1c6;
    --text-snippet: #bdc1c6;
    --search-bar-bg: #303134;
    --search-bar-bg-hover: #303134;
    --btn-bg: #303134;
    --btn-text: var(--text-primary);
    --overlay-bg: rgba(0, 0, 0, 0.6);
    --white: #fff3f3;
  }
}

[data-theme="dark"] {
  --bg: #25272e;
  --bg-light: #303134;
  --bg-hover: #3c4043;
  --border: #5f6368;
  --border-light: #303134;
  --text-primary: #dddddd;
  --text-secondary: #9aa0a6;
  --text-link: #8ab4f8;
  --text-link-visited: #c58af9;
  --text-cite: #bdc1c6;
  --text-snippet: #bdc1c6;
  --search-bar-bg: #303134;
  --search-bar-bg-hover: #303134;
  --btn-bg: #303134;
  --btn-text: var(--text-primary);
  --overlay-bg: rgba(0, 0, 0, 0.6);
  --white: #fff3f3;
}

[data-theme="light"] {
  --bg: #f1f1f1;
  --bg-light: #fafafa;
  --bg-hover: #fafafa;
  --border: #c8d0da;
  --border-light: #dedede;
  --text-primary: #343536;
  --text-secondary: #4b5563;
  --text-link: #1a0dab;
  --text-link-visited: #681da8;
  --text-cite: #111827;
  --text-snippet: #374151;
  --search-bar-bg: #f7f8fb;
  --search-bar-bg-hover: #f7f8fb;
  --btn-bg: #f7f8fb;
  --btn-text: var(--text-primary);
  --overlay-bg: rgba(0, 0, 0, 0.4);
  --white: #fff;
}
`

const readmeSections: Record<string, string> = {
  "css-vars": `## Settings as CSS variables

\`cssVarsFromSettings\` in \`theme.json\` turns a setting into a CSS variable.
The \`radius\` setting arrives in \`style.css\` as \`var(--theme-radius)\`.
`,
  "layer-core-css": `## Layered core CSS

\`layerCoreCss\` serves degoog's own stylesheet inside \`@layer degoog\`, so any
rule in your theme wins over it without \`!important\`. Broad selectors such as
\`a {}\` or \`input {}\` now win too. Plugin CSS is not part of the layer.
`,
  "regions": `## Regions

\`regions\` in \`theme.json\` moves the sidebar, filters and preview to another
element, separately for desktop and phone. \`into\` takes a CSS selector, and
\`first: true\` puts the region before the element's other children.
\`phoneQuery\` is the media query that counts as a phone.
`,
  "script": `## Theme script

\`js/theme.js\` uses the helpers in \`window.degoog.ui\`. \`layout.html\` loads it
after \`app.js\`, which is what creates them.
`,
}

const MIN_VERSION_NOTE = `## Minimum degoog version

This theme uses features added in degoog ${TOOLKIT_MIN_DEGOOG_VERSION}. In a store, set
\`minDegoogVersion\` to \`"${TOOLKIT_MIN_DEGOOG_VERSION}"\` on its \`package.json\` entry. degoog shows
a warning on older instances and still installs it.
`

const themeReadmeTpl = (name: string, parts: string[]) =>
  `# ${name}

A custom UI theme for degoog.

## Customising colours

All colours live in \`style.css\` as CSS custom properties on \`:root\`.
Override only what you need. Everything else falls back to the default theme.

The file contains blocks for \`:root\` (light), \`[data-theme="dark"]\`,
\`[data-theme="light"]\`, and a \`@media (prefers-color-scheme: dark)\` query.

## Overriding templates

Each template listed under the \`templates\` key in \`theme.json\` replaces one
UI section and leaves the rest alone. Only include the keys you want to change.

## The no-JS page

If the instance serves the script-free page at \`/nojs\`, your theme already
covers it. That page loads the same \`html\` shells and the same \`templates\`
entries listed above and fills them in on the server, so anything you restyle
here shows up there.

Only override a section that cannot work without scripts. Drop a
\`nojs/<name>.html\` file in your theme folder, no \`theme.json\` entry needed.
Each name resolves through your \`nojs/\` folder, then degoog's, then your own
template for that name, then degoog's.

\`\`\`
nojs/
  logo.html    tabs.html    pagination.html
\`\`\`

Those three are the ones degoog itself overrides: a monospace logo, a filter
form of real \`<select>\`s instead of JS dropdowns, and page links the client
otherwise builds in code. Everything else is inherited.

You do not need to strip your own scripts. degoog sanitises every template the
no-JS page renders. It removes \`<script>\` blocks, inline \`on*=\` handlers and
module preloads, and injects the CSS bot check link for you. Do check what a
template looks like with its behaviour taken away, because a section that only
fills in once a script runs will render empty.

## Static assets

Any file inside your theme folder is served at \`/themes/<theme-id>/<path>\`.
In HTML templates use \`__THEME_PATH__\` for absolute references:

\`\`\`html
<img src="__THEME_PATH__/images/logo.png" />
\`\`\`

See the [full theme docs](https://degoog.org/docs/themes.html) for all available
template keys, inner IDs, and placeholder tokens.
` + [
    ...parts.map((part) => readmeSections[part]).filter(Boolean),
    ...(needsToolkit(parts) ? [MIN_VERSION_NOTE] : []),
  ].map((section) => `\n${section}`).join("")

const TOOLKIT_PARTS = [
  "css-vars", "layer-core-css", "regions", "script",
  "engine-performance", "related-searches", "image-filters",
]

export const needsToolkit = (parts: string[]): boolean =>
  parts.some((part) => TOOLKIT_PARTS.includes(part))

const radiusField = {
  key: "radius",
  label: "Corner radius",
  type: "range",
  min: "0",
  max: "24",
  step: "1",
  default: "8",
}

const radiusCss = `
.degoog-panel,
.degoog-search-bar {
  border-radius: var(--theme-radius);
}
`

const exampleRegions = {
  phoneQuery: "(max-width: 767px)",
  sidebar: {
    phone: { into: "#results-main", first: true },
  },
}

type Selection = {
  includeCss: boolean
  pages: HtmlPageKey[]
  templates: TemplateKey[]
  includeSettings: boolean
  cssVars: boolean
  layerCoreCss: boolean
  regions: boolean
  script: boolean
}

const buildThemeJson = (name: string, sel: Selection): string => {
  type Manifest = {
    name: string;
    description: string;
    toolkit: number;
    css?: string;
    html?: Partial<Record<HtmlPageKey, string>>;
    templates?: Partial<Record<TemplateKey, string>>;
    settingsSchema?: unknown[];
    dataAttrsFromSettings?: Record<string, string>;
    cssVarsFromSettings?: Record<string, { name: string; unit: string }>;
    layerCoreCss?: boolean;
    regions?: typeof exampleRegions;
  };

  const manifest: Manifest = { name, description: "", toolkit: 1 };

  if (sel.includeCss) manifest.css = "style.css"

  if (sel.pages.length > 0) {
    const html: Partial<Record<HtmlPageKey, string>> = {}
    for (const key of sel.pages) html[key] = PAGE_PATHS[key]
    manifest.html = html
  }

  if (sel.templates.length > 0) {
    const templates: Partial<Record<TemplateKey, string>> = {}
    for (const key of sel.templates) templates[key] = TPL_PATHS[key]
    manifest.templates = templates
  }

  if (sel.includeSettings) {
    manifest.settingsSchema = []
    manifest.dataAttrsFromSettings = {}
  }

  if (sel.cssVars) {
    manifest.settingsSchema = [radiusField]
    manifest.cssVarsFromSettings = { radius: { name: "--theme-radius", unit: "px" } }
  }

  if (sel.layerCoreCss) manifest.layerCoreCss = true
  if (sel.regions) manifest.regions = exampleRegions

  return JSON.stringify(manifest, null, 2) + "\n"
}

const THEME_PART_OPTIONS = [
  { value: "css", label: t.text("Custom styles"), hint: "CSS variable overrides for colours and spacing" },
  { value: "layout", label: t.text("Base layout"), hint: "Full HTML shell - head, scripts, tokens. Override with care" },
  { value: "index", label: t.text("Home page"), hint: "index.html - the landing page" },
  { value: "search", label: t.text("Search results page"), hint: "search.html - the full results listing" },
  { value: "404", label: t.text("404 page"), hint: "Custom not-found page" },
  { value: "easter-eggs", label: t.text("Easter eggs"), hint: "Gandalf and robots-takeover pages" },
  { value: "home-logo", label: t.text("Home: logo"), hint: "Replace the logo area on the home page" },
  { value: "home-search", label: t.text("Home: search bar"), hint: "Replace the search form on the home page" },
  { value: "home-header", label: t.text("Home: header"), hint: "Replace the top navigation on the home page" },
  { value: "home-footer", label: t.text("Home: footer"), hint: "Replace the page footer" },
  { value: "search-header", label: t.text("Search: header bar"), hint: "Logo + search bar + settings gear on results page" },
  { value: "search-tabs", label: t.text("Search: result tabs"), hint: "Web / Images / Videos / News tab strip" },
  { value: "result", label: t.text("Search: result card"), hint: "Individual web and news result items" },
  { value: "image-card", label: t.text("Search: image card"), hint: "Image grid thumbnails" },
  { value: "video-card", label: t.text("Search: video card"), hint: "Video result cards" },
  { value: "search-media-preview", label: t.text("Search: media preview"), hint: "Expanded image/video preview panel" },
  { value: "search-lightbox", label: t.text("Search: lightbox"), hint: "Full-screen image lightbox" },
  { value: "at-a-glance", label: t.text("Search: at-a-glance"), hint: "AI / knowledge panel" },
  { value: "engine-performance", label: t.text("Sidebar: engine performance"), hint: "Engine timings and retry links" },
  { value: "related-searches", label: t.text("Sidebar: related searches"), hint: "People also search for" },
  { value: "image-filters", label: t.text("Images: filter groups"), hint: "Time, size and other image filters" },
  { value: "settings-schema", label: t.text("User settings"), hint: "Adds configurable options (e.g. colour variants)" },
  { value: "css-vars", label: t.text("Settings as CSS variables"), hint: "A corner radius setting read by style.css (degoog 1.4.0)" },
  { value: "layer-core-css", label: t.text("Layered core CSS"), hint: "Your rules win without !important (degoog 1.4.0)" },
  { value: "regions", label: t.text("Regions"), hint: "Move sidebar, filters and preview (degoog 1.4.0)" },
  { value: "script", label: t.text("Theme script"), hint: "Example using window.degoog.ui, adds the layout (degoog 1.4.0)" },
] as const

export const THEME_PARTS: string[] = THEME_PART_OPTIONS.map((o) => o.value)

export const pickThemeParts = async (): Promise<string[]> => {
  if (isHeadless) return ["css"]
  const chosen = await p.multiselect<string>({
    message: t.muted("what do you want to include in your theme?"),
    options: [...THEME_PART_OPTIONS],
    required: false,
  })

  if (p.isCancel(chosen)) {
    p.cancel(t.muted("cancelled"))
    process.exit(0)
  }
  return chosen
}

export const generateTheme = async (ctx: GeneratorCtx) => {
  const chosen = ctx.themeParts ?? (await pickThemeParts())

  const script = chosen.includes("script")

  const sel: Selection = {
    includeCss: ["css", "css-vars", "layer-core-css"].some((part) => chosen.includes(part)),
    pages: [
      ...(chosen.includes("layout") || script ? ["layout" as HtmlPageKey] : []),
      ...(chosen.includes("index") ? ["index" as HtmlPageKey] : []),
      ...(chosen.includes("search") ? ["search" as HtmlPageKey] : []),
      ...(chosen.includes("404") ? ["404" as HtmlPageKey] : []),
      ...(chosen.includes("easter-eggs") ? ["gandalf" as HtmlPageKey, "robots-takeover" as HtmlPageKey] : []),
    ],
    templates: TEMPLATE_KEYS.filter(k => chosen.includes(k)),
    includeSettings: chosen.includes("settings-schema"),
    cssVars: chosen.includes("css-vars"),
    layerCoreCss: chosen.includes("layer-core-css"),
    regions: chosen.includes("regions"),
    script,
  }

  const files: Record<string, string | HTMLBundle> = {
    "theme.json": buildThemeJson(ctx.name, sel),
    "README.md": themeReadmeTpl(ctx.name, chosen),
    "author.json": authorJsonTpl(ctx.config),
  }

  if (sel.includeCss) files["style.css"] = cssTpl() + (sel.cssVars ? radiusCss : "")
  for (const key of sel.pages) files[PAGE_PATHS[key]] = PAGE_CONTENT[key]
  for (const key of sel.templates) files[TPL_PATHS[key]] = TPL_CONTENT[key]
  if (sel.script) {
    files[PAGE_PATHS.layout] = layoutWithScript()
    files[SCRIPT_PATH] = scriptTpl()
  }

  return scaffoldDir(ctx.outDir, ctx.name, files)
}
  