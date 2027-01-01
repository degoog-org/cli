import { afterAll, describe, expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  declaresChallenges,
  runChecks,
} from "../../src/commands/doctor/checks";
import { isExtensionDir } from "../../src/commands/doctor/detect";
import { checkLayout } from "../../src/commands/doctor/layout";
import { runStoreChecks } from "../../src/commands/doctor/store";
import type { StoreManifest } from "../../src/commands/doctor/types";
import { clearFolders, folder, read } from "../helpers/folders";
import { DOWN, ENTER, inTerminal } from "../helpers/terminal";

afterAll(clearFolders);

const NEW_ONLY = "export default {};\n";

const store = async () => {
  const manifest: StoreManifest = {
    name: "s",
    description: "d",
    author: "a",
    plugins: [
      {
        path: "plugins/books",
        name: "books",
        description: "d",
        version: "1.0.0",
        type: "command",
      },
    ],
  };
  const root = await folder({
    "package.json": JSON.stringify(manifest),
    "plugins/books/index.jsx": NEW_ONLY,
  });
  return { root, manifest, path: join(root, "package.json") };
};

describe("doctor and index.jsx", () => {
  test("a folder with only index.jsx is an extension", async () => {
    const root = await folder({ "plugins/books/index.jsx": NEW_ONLY });
    const dir = join(root, "plugins/books");

    expect(await isExtensionDir(dir)).toBe(true);
    expect((await runChecks(dir, true, "plugin")).failed).toBe(false);
  });

  test("a new-only entry needs minDegoogVersion", async () => {
    const { root, manifest, path } = await store();

    const summary = await runStoreChecks(root, path, manifest, false);

    expect(summary.failed).toBe(1);
  });

  test("a folder missing from package.json is no failure", async () => {
    const manifest: StoreManifest = {
      name: "s",
      description: "d",
      author: "a",
    };
    const root = await folder({
      "package.json": JSON.stringify(manifest),
      "transports/left-behind/index.js": NEW_ONLY,
    });

    const summary = await runStoreChecks(
      root,
      join(root, "package.json"),
      manifest,
      false,
    );

    expect(summary.failed).toBe(0);
  });

  test("--fix keeps the entry and writes minDegoogVersion", async () => {
    const { root, manifest, path } = await store();

    const summary = await runStoreChecks(root, path, manifest, true);
    const written = JSON.parse(
      await read(root, "package.json"),
    ) as StoreManifest;

    expect(summary.failed).toBe(0);
    expect(written.plugins).toHaveLength(1);
    expect(written.plugins?.[0]?.minDegoogVersion).toBe("1.4.0");
  });

  test("server files anybody can download are pointed out", async () => {
    const dir = await folder({
      "index.jsx":
        'import "./lib/db.js";\nimport "./keys.ts";\nimport "./page.client.js";\nexport default {};\n',
      "lib/db.js": 'import "./more.js";\n',
      "lib/more.js": "export const a = 1;\n",
      "keys.ts": "export const b = 1;\n",
      "page.client.js": "export const c = 1;\n",
      "deprecated/index.js": "export default {};\n",
    });

    const { results, failed } = await runChecks(dir, false, "plugin");
    const flagged = results.filter(
      (r) => r.status !== "pass" && r.detail?.startsWith("anybody"),
    );

    expect(failed).toBe(true);
    expect(flagged.map((r) => `${r.status} ${r.label}`)).toEqual([
      "fail deprecated/index.js",
      "warn lib/db.js",
      "warn lib/more.js",
    ]);
  });

  test("without an old version the server keeps its .js files to itself", async () => {
    const dir = await folder({
      "index.jsx": 'import "./lib/db.js";\nexport default {};\n',
      "lib/db.js": "export const a = 1;\n",
    });

    expect(await checkLayout(dir)).toEqual([]);
  });

  test("moving the old index.js in next to index.ts is fine", async () => {
    const dir = await folder({
      "index.jsx": NEW_ONLY,
      "deprecated/index.js": 'export * from "./deprecated/index.ts";\n',
      "deprecated/index.ts": "export default {};\n",
    });

    expect(
      (await checkLayout(dir)).filter((result) => result.status === "fail"),
    ).toEqual([]);
  });

  test("settings are still read after the old entry moved", async () => {
    const dir = await folder({
      "index.js": 'export * from "./deprecated/index.ts";\n',
      "deprecated/index.ts":
        'export const engine = { challenges: ["anubis"] };\n',
    });

    expect(await declaresChallenges(dir)).toBe(true);
  });
});

describe("doctor finds something wrong", () => {
  const MENU = "what do you want to do?";
  const CASES = [
    ["a folder that isn't there", "nothere", "directory not found"],
    [
      "a folder that is no extension",
      "empty",
      "not a recognisable extension or store",
    ],
    ["an extension with a problem", "elsewhere/plugins/broken", "issues found"],
    ["a store with a problem", ".", "store has issues"],
  ] as const;

  const broken = async () => {
    const { root } = await store();
    await mkdir(join(root, "empty"));
    await mkdir(join(root, "elsewhere/plugins/broken/deprecated"), {
      recursive: true,
    });
    await writeFile(join(root, "elsewhere/plugins/broken/index.jsx"), NEW_ONLY);
    await writeFile(
      join(root, "elsewhere/plugins/broken/deprecated/index.js"),
      NEW_ONLY,
    );
    return root;
  };

  for (const [name, target, message] of CASES) {
    test(`${name}: exits with 1 inline`, async () => {
      const { code, output } = await inTerminal(
        await broken(),
        ["doctor", target],
        [{ when: "apply safe fixes automatically?", press: ["n"] }],
      );

      expect(code).toBe(1);
      expect(output).toContain(message);
    });

    test(`${name}: goes back to the menu`, async () => {
      const { code } = await inTerminal(
        await broken(),
        [],
        [
          { when: MENU, press: [DOWN, DOWN, DOWN, ENTER] },
          {
            when: "path to extension folder or store root",
            press: [target, ENTER],
          },
          { when: "apply safe fixes automatically?", press: ["n"] },
          { when: message, press: [] },
        ],
        MENU,
      );

      expect(code).toBeNull();
    });
  }
});
