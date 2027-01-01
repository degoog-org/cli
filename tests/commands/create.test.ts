import { afterAll, describe, expect, test } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { ExtType } from "../../src/types";
import { exists } from "../../src/utils/files";
import { extTypeToCategory } from "../../src/utils/store";
import { clearFolders, folder, read } from "../helpers/folders";
import { DOWN, ENTER, inTerminal } from "../helpers/terminal";

const CLI = join(import.meta.dir, "../../src/index.ts");

afterAll(clearFolders);

const run = async (cwd: string, ...args: string[]): Promise<number> => {
  const child = Bun.spawn(["bun", CLI, ...args], {
    cwd,
    env: {
      ...process.env,
      DEGOOG_CONFIG_HOME: join(cwd, "..", "no-config"),
      NO_COLOR: "1",
    },
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
  });
  return child.exited;
};

const pick = (downs: number) => [
  { when: "Extension name", press: ["books", ENTER] },
  { when: "What type of extension?", press: [...Array(5).fill(DOWN), ENTER] },
  {
    when: "Which plugin subtype?",
    press: [...Array(downs).fill(DOWN), ENTER],
  },
];

const SHAPES = [
  "plugin-bang",
  "plugin-slot",
  "plugin-tab",
  "plugin-intercept",
  "plugin-routes",
];

describe("create writes the new plugin shape", () => {
  test("a name is all it needs, in an empty folder", async () => {
    const root = await folder({});

    expect(await run(root, "create", "books")).toBe(0);

    const store = JSON.parse(await read(root, "package.json"));
    expect(store.plugins).toEqual([
      {
        path: "plugins/books",
        name: "books",
        description: "Say hello with !books.",
        version: "1.0.0",
        type: "command",
        minDegoogVersion: "1.4.0",
      },
    ]);
    expect(await read(root, "plugins/books/index.jsx")).toContain(
      'trigger: "books"',
    );
    for (const file of [
      "index.js",
      "index.ts",
      "template.html",
      "author.json",
      "README.md",
    ]) {
      expect(await exists(join(root, "plugins/books", file))).toBe(false);
    }
  });

  for (const type of SHAPES) {
    test(`${type} loads as a toolkit plugin and has every string it asks for`, async () => {
      const root = await folder({});

      expect(await run(root, "create", "my-books", "--type", type)).toBe(0);

      const code = await read(root, "plugins/my-books/index.jsx");
      const imports = new Bun.Transpiler({ loader: "jsx" })
        .scanImports(code)
        .map((found) => found.path);
      const asked = [...code.matchAll(/\bt\("([\w-]+)"/g)].map(
        (match) => match[1]!,
      );
      const strings =
        asked.length > 0
          ? JSON.parse(await read(root, "plugins/my-books/locales/en.json"))
          : {};

      expect(imports).toContain("degoog");
      expect(code).not.toContain("console.");
      expect(Object.keys(strings).sort()).toEqual([...new Set(asked)].sort());
      expect(await run(join(root, "plugins"), "doctor", "my-books")).toBe(0);
    });
  }

  for (const [type, hasCommand] of [
    ["plugin-bang", true],
    ["plugin-slot", false],
  ] as const) {
    test(`${type} with --home-cards puts a slot on the home page`, async () => {
      const root = await folder({});

      expect(
        await run(root, "create", "books", "--type", type, "--home-cards"),
      ).toBe(0);

      const code = await read(root, "plugins/books/index.jsx");
      const strings = JSON.parse(
        await read(root, "plugins/books/locales/en.json"),
      );
      const asked = [...code.matchAll(/\bt\("([\w-]+)"/g)].map(
        (match) => match[1]!,
      );

      expect(code).toContain('position: "home"');
      expect(code).not.toContain("homeCards");
      expect(code.includes("command:")).toBe(hasCommand);
      expect(Object.keys(strings).sort()).toEqual([...new Set(asked)].sort());
      expect(await run(root, "doctor", ".")).toBe(0);
    });
  }

  test("a folder that already has its own package.json keeps it", async () => {
    const root = await folder({ "package.json": '{ "name": "mine" }\n' });

    expect(await run(root, "create", "books")).toBe(0);

    expect(await read(root, "package.json")).toBe('{ "name": "mine" }\n');
    expect(await exists(join(root, "plugins/books/author.json"))).toBe(true);
    expect(await run(root, "doctor", "plugins/books")).toBe(0);
  });

  test("doctor passes on the store it has just written, author still empty", async () => {
    const root = await folder({});
    await run(root, "create", "books");

    expect(JSON.parse(await read(root, "package.json")).author).toBe("");
    expect(await run(root, "doctor", ".")).toBe(0);
  });
});

describe("create in a terminal", () => {
  const HOME_CARDS = "Does it put cards on the home page?";
  for (const [type, downs] of [
    ["plugin-bang", 0],
    ["plugin-slot", 1],
  ] as const) {
    for (const [answer, press] of [
      ["yes", "y"],
      ["no", "n"],
    ] as const) {
      test(`${type} asks about home cards, ${answer}`, async () => {
        const root = await folder({});

        const { code } = await inTerminal(
          root,
          ["create"],
          [...pick(downs), { when: HOME_CARDS, press: [press] }],
        );

        expect(code).toBe(0);
        expect(
          (await read(root, "plugins/books/index.jsx")).includes(
            'position: "home"',
          ),
        ).toBe(answer === "yes");
      });
    }
  }

  test("a tab isn't asked about home cards", async () => {
    const root = await folder({});

    const { code, output } = await inTerminal(root, ["create"], pick(2));

    expect(code).toBe(0);
    expect(output).not.toContain(HOME_CARDS);
  });

  test("with a name it asks nothing", async () => {
    const root = await folder({});

    const { code, output } = await inTerminal(root, ["create", "books"], []);

    expect(code).toBe(0);
    expect(output).not.toContain("?");
    expect(await read(root, "plugins/books/index.jsx")).not.toContain(
      'position: "home"',
    );
  });
});

const ALL_TYPES = Object.values(ExtType);

const snapshot = async (root: string): Promise<Record<string, string>> => {
  const files = await Array.fromAsync(
    new Bun.Glob("**/*").scan({ cwd: root, dot: true }),
  );
  return Object.fromEntries(
    await Promise.all(
      files.sort().map(async (file) => [file, await read(root, file)] as const),
    ),
  );
};

describe("create leaves a folder alone that already has something in it", () => {
  for (const type of ALL_TYPES) {
    test(`${type} in a store`, async () => {
      const category = extTypeToCategory(type);
      const root = await folder({
        "package.json": JSON.stringify({ name: "mine", [category]: [] }),
        [`${category}/books/notes.txt`]: "mine",
      });
      const before = await snapshot(root);

      expect(await run(root, "create", "books", "--type", type)).toBe(1);

      expect(await snapshot(root)).toEqual(before);
    });
  }

  for (const args of [[], ["--init-store"]]) {
    test(`without a store ${args.join(" ")}`, async () => {
      for (const type of [ExtType.PluginBang, ExtType.Engine]) {
        const category = extTypeToCategory(type);
        const root = await folder({
          [`${category}/books/notes.txt`]: "mine",
          "books/notes.txt": "mine",
        });
        const before = await snapshot(root);

        expect(
          await run(root, "create", "books", "--type", type, ...args),
        ).toBe(1);

        expect(await snapshot(root)).toEqual(before);
      }
    });
  }

  test("with --out, and with a file of that name", async () => {
    const root = await folder({
      "out/books/notes.txt": "mine",
      "out/cards": "mine",
    });
    const before = await snapshot(root);

    expect(await run(root, "create", "books", "--out", "out")).toBe(1);
    expect(await run(root, "create", "cards", "--out", "out")).toBe(1);

    expect(await snapshot(root)).toEqual(before);
  });

  test("the second time, and it says which folder", async () => {
    const root = await folder({});
    expect(await run(root, "create", "books")).toBe(0);
    const before = await snapshot(root);

    const { code, output } = await inTerminal(root, ["create", "books"], []);

    expect(code).toBe(1);
    expect(output.replace(/\s+/g, " ")).toContain(
      "plugins/books already exists and isn't empty, so nothing was created",
    );
    expect(await snapshot(root)).toEqual(before);
  });

  test("from the menu too", async () => {
    const root = await folder({ "plugins/books/notes.txt": "mine" });
    const before = await snapshot(root);

    const { code, output } = await inTerminal(root, ["create"], pick(2));

    expect(code).toBe(1);
    expect(output).toContain("already exists");
    expect(await snapshot(root)).toEqual(before);
  });

  test("the main menu comes back", async () => {
    const root = await folder({ "plugins/books/notes.txt": "mine" });
    const before = await snapshot(root);

    await inTerminal(
      root,
      [],
      [{ when: "what do you want to do?", press: [ENTER] }, ...pick(2)],
      "what do you want to do?",
    );

    expect(await snapshot(root)).toEqual(before);
  });

  test("an empty folder is fine", async () => {
    const root = await folder({});
    await mkdir(join(root, "plugins/books"), { recursive: true });

    expect(await run(root, "create", "books")).toBe(0);
    expect(await exists(join(root, "plugins/books/index.jsx"))).toBe(true);
  });
});
