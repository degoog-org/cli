import { afterAll, describe, expect, test } from "bun:test";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { draftEntry } from "../../src/deprecated/migrate/draft";
import { migratePlugin } from "../../src/deprecated/migrate/migrate";
import { exists } from "../../src/utils/files";
import { clearFolders, folder, read } from "../helpers/folders";
import { DOWN, ENTER, inTerminal } from "../helpers/terminal";

const PLAIN = "This file is deprecated, please don't maintain it.";
const OWN = "@fccview here - this file is deprecated";

afterAll(clearFolders);

describe("migrate moves a plugin", () => {
  test("old entry goes to deprecated, what old degoog opens by name stays", async () => {
    const dir = await folder({
      "index.js":
        'export default { name: "weather", init: (ctx) => ctx.readFile("card.html") };\n',
      "script.js": "console.log(1);\n",
      "style.css": "body {}\n",
      "template.html": "<p></p>\n",
      "card.html": "<p></p>\n",
      "locales/en.json": "{}\n",
    });

    const { status } = await migratePlugin(dir);

    expect(status).toBe("move");
    expect(await read(dir, "deprecated/index.ts")).toStartWith(
      "export default",
    );
    expect(await read(dir, "index.js")).toEndWith(
      'export { default } from "./deprecated/index.ts";\n',
    );
    for (const file of ["index.js", "script.js"]) {
      expect(await read(dir, file)).toContain(PLAIN);
      expect(await read(dir, file)).toContain("The one you want is index.jsx");
      expect(await read(dir, file)).toContain(
        "We plan on removing the old extension system in March 2027, this file can go then.",
      );
    }
    expect(await read(dir, "style.css")).toContain(
      "The one you want is index.css",
    );
    expect(await read(dir, "template.html")).toBe("<p></p>\n");
    expect(await read(dir, "card.html")).toBe("<p></p>\n");
    expect(await exists(join(dir, "locales/en.json"))).toBe(true);
    expect(await exists(join(dir, "index.jsx"))).toBe(false);
    expect(await exists(join(dir, "index.css"))).toBe(false);
  });

  test("imports move along and the plugin still loads with the same exports", async () => {
    const dir = await folder({
      "index.js": [
        'import { render } from "./src/render.js";',
        'import { URL_OF } from "./url.js";',
        'import tpl from "./template.html" with { type: "text" };',
        "export const routes = [];",
        "export default { name: render(URL_OF, tpl) };",
        "",
      ].join("\n"),
      "src/render.js":
        'import { dot } from "../url.js";\nexport const render = (a, b) => a + dot + b.trim();\n',
      "url.js": 'export const URL_OF = "u";\nexport const dot = ".";\n',
      "script.js": "import(`/plugins/${__PLUGIN_ID__}/url.js`);\n",
      "template.html": "tpl\n",
    });

    await migratePlugin(dir);
    const loaded = await import(join(dir, "index.js"));

    expect(loaded.default.name).toBe("u.tpl");
    expect(loaded.routes).toEqual([]);
    expect(await exists(join(dir, "src"))).toBe(false);
    expect(await exists(join(dir, "url.js"))).toBe(true);
    expect(await read(dir, "deprecated/index.ts")).toContain(
      'from "../url.js"',
    );
    expect(await read(dir, "deprecated/index.ts")).toContain(
      'from "../template.html"',
    );
    expect(await read(dir, "deprecated/src/render.js")).toContain(
      'from "../../url.js"',
    );
  });

  test("a CommonJS plugin gets both lines and keeps working", async () => {
    const dir = await folder({
      "index.js":
        'const slot = { name: "rss" };\nmodule.exports = slot;\nmodule.exports.routes = [1];\n',
    });

    await migratePlugin(dir);
    const loaded = await import(join(dir, "index.js"));

    expect(loaded.default.name).toBe("rss");
    expect(loaded.routes).toEqual([1]);
  });

  test("the store author keeps their own words", async () => {
    const root = await folder({
      "package.json": JSON.stringify({ author: "fccview", plugins: [] }),
      "plugins/a/index.js": "export default {};\n",
    });

    await migratePlugin(join(root, "plugins/a"));

    expect(await read(root, "plugins/a/index.js")).toContain(OWN);
    expect(await read(root, "plugins/a/index.js")).toContain(
      "in March 2027, this file goes with it.",
    );
  });

  test("a second run changes nothing", async () => {
    const dir = await folder({
      "index.js": "export default {};\n",
      "style.css": '@charset "utf-8";\nbody {}\n',
    });
    await migratePlugin(dir);
    const shim = await read(dir, "index.js");
    const css = await read(dir, "style.css");

    const { status } = await migratePlugin(dir);

    expect(status).toBe("done");
    expect(await read(dir, "index.js")).toBe(shim);
    expect(await read(dir, "style.css")).toBe(css);
    expect(css).toStartWith('@charset "utf-8";\n/**');
  });
});

describe("migrate leaves a plugin alone", () => {
  const CASES: Record<string, Record<string, string>> = {
    "it reads differently as TypeScript": {
      "index.js": 'import { unused } from "./side.js";\nexport default {};\n',
      "side.js": "globalThis.side = 1;\nexport const unused = 1;\n",
    },
    "a comparison would turn into a call as TypeScript": {
      "index.js": "export default { run: (x) => x < 1 > (2) };\n",
    },
    "it needs an app restart": {
      "index.js": "export default { needsAppRestart: true };\n",
    },
    "it sets a default shortcut": {
      "index.js": 'export default { defaultBinding: { key: "k" } };\n',
    },
    "it looks for files from where it sits": {
      "index.js": "export default { dir: import.meta.dir };\n",
    },
    "it computes what to import": {
      "index.js":
        "export default { load: (name) => import(`./parts/${name}.js`) };\n",
    },
    "something is already in the way": {
      "index.js": "export default {};\n",
      "deprecated/index.ts": "export default {};\n",
    },
    "an import points nowhere": {
      "index.js": 'import "./gone.js";\nexport default {};\n',
    },
    "the new entry imports the old one": {
      "index.js": "export default {};\n",
      "index.jsx": 'import old from "./index.js";\nexport default old;\n',
    },
  };

  for (const [why, files] of Object.entries(CASES)) {
    test(why, async () => {
      const dir = await folder(files);

      const { status, results } = await migratePlugin(dir);

      expect(status).toBe("left");
      expect(results[0]?.status).toBe("warn");
      expect(await read(dir, "index.js")).toBe(files["index.js"]!);
    });
  }
});

describe("migrate starts the new files", () => {
  const STORE = JSON.stringify(
    {
      name: "my-store",
      description: "d",
      author: "me",
      plugins: [
        {
          path: "plugins/stats",
          name: "Stats",
          version: "1.1.3",
          type: "command",
          minDegoogVersion: "1.3.0",
        },
        {
          path: "plugins/other",
          name: "Other",
          version: "2.0.0",
          type: "command",
        },
      ],
    },
    null,
    2,
  );

  const OLD = [
    'import { join } from "path";',
    'import { dot } from "./dot.js";',
    "const WINDOWS = ['1h', '6h']",
    "const DATA = join(process.cwd(), dot)",
    "const fallback = () => {",
    "  return /[{(]/.test(DATA)",
    "}",
    "export const plugin = {",
    '  id: "stats",',
    '  name: "Stats",',
    '  settingsSchema: [{ key: "language", label: "Language", type: "text" }],',
    "}",
    "export const command = {",
    '  name: "Stats",',
    '  trigger: "stats",',
    '  aliases: ["st"],',
    "  settingsSchema: [",
    '    { key: "window", label: "Window", type: "select", options: WINDOWS },',
    "  ],",
    "  configure(settings) {},",
    "  execute: async (args) => ({ html: fallback() }),",
    "}",
    "export const slot = {",
    '  position: "above-results",',
    "  trigger(query) {",
    "    return query === DATA",
    "  },",
    "  async execute() {},",
    "}",
    "",
  ].join("\n");

  const moved = async () => {
    const root = await folder({
      "package.json": `${STORE}\n`,
      "plugins/stats/index.js": OLD,
      "plugins/stats/dot.js": 'export const dot = ".";\n',
      "plugins/stats/style.css": ".stats {}\n",
    });
    const dir = join(root, "plugins/stats");
    const migration = await migratePlugin(dir);
    return { root, dir, migration };
  };

  test("the draft carries what copies over unchanged and nothing that runs", async () => {
    const { dir } = await moved();
    const draft = await read(dir, "index.draft.jsx");

    expect(draft).toStartWith(
      'import { extension } from "degoog";\nimport { join } from "path";\n',
    );
    expect(draft).toContain("const WINDOWS = ['1h', '6h']");
    expect(draft).toContain("const DATA = join(process.cwd(), dot)");
    expect(draft).toContain('  id: "stats",\n  name: "Stats",');
    expect(draft).toContain(
      '    { key: "language", label: "Language", type: "text" },',
    );
    expect(draft).toContain(
      '    { key: "window", label: "Window", type: "select", options: WINDOWS },',
    );
    expect(draft).toContain('    aliases: ["st"],');
    expect(draft).toContain(
      "    trigger(query) {\n      return query === DATA\n    },",
    );
    expect(draft).toContain("    execute: (query, ctx) => {},");
    expect(draft).not.toContain("configure");
    expect(draft).not.toContain("fallback");
    expect(() =>
      new Bun.Transpiler({ loader: "jsx" }).transformSync(draft),
    ).not.toThrow();
    expect(await exists(join(dir, "index.jsx"))).toBe(false);
  });

  test("it names what the draft still needs from the moved files", async () => {
    const { migration } = await moved();

    expect(
      migration.results.find((result) => result.status === "warn")?.detail,
    ).toStartWith("dot, ");
  });

  test("the styles copy over without the deprecation comment", async () => {
    const { dir } = await moved();

    expect(await read(dir, "index.draft.css")).toBe(".stats {}\n");
    expect(await exists(join(dir, "index.css"))).toBe(false);
  });

  test("the version of that plugin goes up and nothing else in package.json changes", async () => {
    const { root } = await moved();

    expect(await read(root, "package.json")).toBe(
      `${STORE.replace('"1.1.3"', '"1.2.0"')}\n`,
    );
  });

  test("it says when the routes were left for the author", async () => {
    const shapes = [
      'export default { name: "x", trigger: "x", execute() {}, routes: [{ method: "get", path: "/a" }] };\n',
      'export const command = { trigger: "x", execute() {} };\nexport const routes = [{ method: "get", path: "/a" }];\n',
    ];
    const left = async (source: string) => {
      const { results } = await migratePlugin(
        await folder({ "index.js": source }),
      );
      return results.some(
        (result) => result.label === "routes are not in index.draft.jsx",
      );
    };

    for (const source of shapes) expect(await left(source)).toBe(true);
    expect(
      await left(
        'export default { name: "x", trigger: "x", execute() {}, routes: [] };\n',
      ),
    ).toBe(false);
  });

  test("a second run keeps the author's draft and the version", async () => {
    const { root, dir } = await moved();
    await writeFile(join(dir, "index.draft.jsx"), "mine\n");
    const { status } = await migratePlugin(dir);

    expect(status).toBe("done");
    expect(await read(dir, "index.draft.jsx")).toBe("mine\n");
    expect(await read(root, "package.json")).toContain('"1.2.0"');
    expect(await read(dir, "index.draft.css")).toBe(".stats {}\n");
  });

  test("a plugin that already has index.jsx gets no draft of it", async () => {
    const dir = await folder({
      "index.js": 'export default { name: "x", trigger: "x", execute() {} };\n',
      "index.jsx": "mine\n",
    });

    await migratePlugin(dir);

    expect(await exists(join(dir, "index.draft.jsx"))).toBe(false);
  });

  test("settings it cannot read are left to the author", async () => {
    const dir = await folder({
      "index.js": "export default makePlugin();\nfunction makePlugin() {}\n",
    });

    const { results } = await migratePlugin(dir);

    expect(await exists(join(dir, "index.draft.jsx"))).toBe(false);
    expect(
      results.some((result) => result.label === "no index.draft.jsx"),
    ).toBe(true);
  });
});

const panel = (before: string[], members: string[]): string =>
  [
    ...before,
    "export const slot = {",
    '  name: "Panel",',
    ...members.map((member) => `  ${member},`),
    "  execute() {},",
    "};",
    "",
  ].join("\n");

describe("migrate and a trigger that needs configure", () => {
  const needs: [string, string, string[]][] = [
    [
      "a client that configure feeds",
      panel(
        ["const client = createClient();"],
        [
          "configure(settings) { client.useCredentials(settings); }",
          "trigger(query) { return client.isReady() && query.length > 1; }",
        ],
      ),
      ["client"],
    ],
    [
      "a variable that configure sets",
      panel(
        ['let apiKey = "";'],
        [
          'configure: (settings) => { apiKey = settings.apiKey || ""; }',
          "trigger: (query) => Boolean(apiKey && query)",
        ],
      ),
      ["apiKey"],
    ],
    [
      "functions on both sides",
      panel(
        [
          "const state = { key: null };",
          "function apply(settings) { state.key = settings.key; }",
          "const isReady = () => state.key !== null;",
        ],
        ["configure: apply", "trigger: () => isReady()"],
      ),
      ["state"],
    ],
    [
      "this",
      panel(
        [],
        [
          "configure(settings) { this.key = settings.key; }",
          "isReady() { return Boolean(this.key); }",
          "trigger() { return this.isReady(); }",
        ],
      ),
      ["this.key"],
    ],
    [
      "an imported object",
      panel(
        ['import { client } from "./client.js";'],
        [
          "configure(settings) { client.use(settings.key); }",
          "trigger: () => client.ready",
        ],
      ),
      ["client"],
    ],
  ];

  test.each(needs)("leaves it out: %s", (_, source, reads) => {
    const draft = draftEntry(source)!;

    expect(draft.trigger).toEqual(reads);
    expect(draft.code).not.toContain("trigger");
  });

  test("keeps a pure function that shares a file with what configure calls", () => {
    const draft = draftEntry(
      panel(
        ['import { isQuestion, forget } from "./llm.js";'],
        [
          "configure(settings) { forget(settings.url); }",
          "trigger: (query) => isQuestion(query)",
        ],
      ),
    )!;

    expect(draft.trigger).toEqual([]);
  });

  test("keeps one that only reads the query and constants", () => {
    const draft = draftEntry(
      panel(
        ["const MIN = 2;", 'const MODES = ["a"];', 'let mode = "a";'],
        [
          'configure(settings) { const MIN = 1; mode = MODES.includes(settings.mode) ? settings.mode : "a"; if (mode === "a") return; }',
          "trigger(query) { return query.length >= MIN && MODES.length > 0; }",
        ],
      ),
    )!;

    expect(draft.trigger).toEqual([]);
    expect(draft.code).toContain("trigger(query)");
  });

  test("says why", async () => {
    const dir = await folder({
      "index.js": panel(
        ['let key = "";'],
        ["configure(s) { key = s.key; }", "trigger: () => !!key"],
      ),
    });

    const { results } = await migratePlugin(dir);
    const said = results.find(
      (each) => each.label === "trigger is not in index.draft.jsx",
    );

    expect(said?.status).toBe("warn");
    expect(said?.detail).toContain("reads key, which configure changes");
  });
});

describe("migrate and CSS for the rest of the page", () => {
  const advice = async (files: Record<string, string>) => {
    const dir = await folder({
      "index.js":
        'export const slot = { name: "P", trigger: () => true, execute: () => ({ html: `<div class="card card--${1}"><a>x</a></div>` }) };\n',
      ...files,
    });
    const { results } = await migratePlugin(dir);
    return results.find(
      (each) => each.label === "some of the CSS probably belongs in page.css",
    )?.detail;
  };

  test("names the rules that reach outside the plugin", async () => {
    const detail = await advice({
      "style.css": [
        ":root { --x: 1px; }",
        "@media (min-width: 1px) { body.has-results::before, .settings-page { top: 0; } }",
        '.card { background: url("data:image/svg+xml;utf8,<svg>{body}</svg>"); }',
        "@keyframes fall { from { top: 0; } to { top: 1px; } }",
        "body .card a:hover { color: red; }",
        "",
      ].join("\n"),
    });

    expect(detail).toStartWith(
      "nothing in the plugin seems to draw :root, body.has-results::before, .settings-page. index.css",
    );
  });

  test("says so when a script adds elements to the page", async () => {
    const detail = await advice({
      "style.css": ".petal { top: 0; }\n",
      "script.js":
        'const petal = document.createElement("div");\npetal.className = "petal";\ndocument.body.appendChild(petal);\n',
    });

    expect(detail).toStartWith("script.js adds elements to the page.");
  });

  test("says nothing about CSS for what the plugin draws", async () => {
    const detail = await advice({
      "style.css":
        ".card { top: 0; }\n.card--wide > a, .card .card__title, a:hover { top: 0; }\n.card :not(.x) * { top: 0; }\n",
    });

    expect(detail).toBeUndefined();
  });
});

describe("migrate on a folder that isn't there", () => {
  const ERROR = "not a plugin or a store";
  const MENU = "what do you want to do?";

  test("exits with 1 inline", async () => {
    const root = await folder({});

    const { code, output } = await inTerminal(root, ["migrate", "nothere"], []);

    expect(code).toBe(1);
    expect(output).toContain(ERROR);
  });

  test("goes back to the menu", async () => {
    const root = await folder({});

    const { code, output } = await inTerminal(
      root,
      [],
      [
        { when: MENU, press: [...Array(4).fill(DOWN), ENTER] },
        {
          when: "plugin folder, plugin name or store root",
          press: ["nothere", ENTER],
        },
        { when: ERROR, press: [] },
      ],
      MENU,
    );

    expect(code).toBeNull();
    expect(output).toContain(ERROR);
  });
});
