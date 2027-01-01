/** @deprecated old extension system */

import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { NEW_ENTRY, isFile } from "../../utils/extension";
import { findStoreRoot } from "../../utils/store";
import { DEPRECATED_ENTRY } from "../paths";
import { readOldSource, type Kind, type Property } from "./read-old";

export const DRAFT_ENTRY = "index.draft.jsx";
export const DRAFT_STYLES = "index.draft.css";

const OLD_STYLES = "style.css";
const NEW_STYLE_FILE = "index.css";
const OLD_NOTE =
  /\/\*\*(?:(?!\*\/)[\s\S])*?is deprecated, please don't maintain it(?:(?!\*\/)[\s\S])*\*\/\r?\n?/;

type Part = Exclude<Kind, "plugin">;

const PARTS: Part[] = ["command", "slot", "tab", "interceptor"];

const STUBS: Record<Part, string> = {
  command: "execute: (args, ctx) => {},",
  slot: "execute: (query, ctx) => {},",
  tab: "executeSearch: async (query, ctx) => ({ results: [] }),",
  interceptor: "intercept: async (query) => ({ query }),",
};

const SHOWN_ON_NOJS: Part[] = ["command", "slot"];
const NOT_COPIED = new Set([
  "id",
  "name",
  "description",
  "settingsSchema",
  "routes",
  "template",
  "t",
]);

const reindent = (text: string, source: string, indent: number): string => {
  const pad = " ".repeat(indent);
  if (/`[^`]*\n[^`]*`/.test(text)) return `${pad}${text}`;
  const at = source.indexOf(text);
  const lead = /^[ \t]*/.exec(
    source.slice(source.lastIndexOf("\n", at) + 1),
  )![0];
  const moved = text.split("\n").map((line, i) => {
    if (i === 0 || !line) return line;
    return `${pad}${line.startsWith(lead) ? line.slice(lead.length) : line.trimStart()}`;
  });
  return `${pad}${moved.join("\n")}`;
};

export type Draft = { code: string; missing: string[]; routes: boolean };

export const draftEntry = (source: string): Draft | null => {
  const { parts, hasRoutes, neededBy } = readOldSource(source);
  const present = PARTS.filter((kind) => parts[kind]);
  if (present.length === 0) return null;

  const manifest = parts.plugin ?? [];
  const find = (properties: Property[], key: string): Property | undefined =>
    properties.find((property) => property.key === key);
  const everywhere = [manifest, ...present.map((kind) => parts[kind]!)];
  const first = (key: string): Property | undefined =>
    everywhere.map((properties) => find(properties, key)).find(Boolean);
  const line = (property: Property, indent: number): string =>
    `${reindent(property.text, source, indent)},`;

  const top = [
    find(manifest, "id"),
    first("name"),
    first("description"),
  ].filter((property) => !!property);
  const schemas = everywhere
    .map((properties) => find(properties, "settingsSchema"))
    .filter((property) => !!property);
  const copied: Property[] = [...top, ...schemas];

  const lines = top.map((property) => line(property, 2));
  if (schemas.length === 1) lines.push(line(schemas[0]!, 2));
  if (schemas.length > 1) {
    const fields = schemas
      .map(({ value }) =>
        value.startsWith("[")
          ? value.slice(1, -1).trim().replace(/,$/, "")
          : `...${value}`,
      )
      .filter(Boolean)
      .map((field) => `${reindent(field, source, 4)},`);
    lines.push(["  settingsSchema: [", ...fields, "  ],"].join("\n"));
  }

  for (const kind of present) {
    const properties = parts[kind]!;
    const own = ["name", "description"]
      .map((key) => find(properties, key))
      .filter(
        (property) =>
          !!property && property.value !== find(top, property.key)?.value,
      ) as Property[];
    const kept = properties.filter(
      (property) =>
        !NOT_COPIED.has(property.key) &&
        (!property.isFunction ||
          (kind === "slot" && property.key === "trigger")),
    );
    copied.push(...own, ...kept);

    const body = [...own, ...kept].map((property) => line(property, 4));
    if (SHOWN_ON_NOJS.includes(kind) && !find(properties, "supportsNojs"))
      body.push("    supportsNojs: false,");
    body.push(`    ${STUBS[kind]}`);
    lines.push(`  ${kind}: {\n${body.join("\n")}\n  },`);
  }

  const needed = neededBy(
    copied.map((property) =>
      property.isFunction ? property.text : property.value,
    ),
  );
  const imported = needed.declarations.filter((each) =>
    each.startsWith("import "),
  );
  const declared = needed.declarations.filter(
    (each) => !each.startsWith("import "),
  );
  const code = [
    'import { extension } from "degoog";',
    ...imported,
    "",
    ...declared.flatMap((declaration) => [declaration, ""]),
    "export default extension({",
    ...lines,
    "});",
    "",
  ].join("\n");
  return { code, missing: needed.missing, routes: hasRoutes };
};

const readIfThere = async (path: string): Promise<string | null> =>
  (await isFile(path)) ? readFile(path, "utf-8") : null;

export type Drafts = {
  written: string[];
  unread: boolean;
  missing: string[];
  routes: boolean;
};

export const writeDrafts = async (dir: string): Promise<Drafts> => {
  const written: string[] = [];
  const source = await readIfThere(join(dir, DEPRECATED_ENTRY));
  if (source === null)
    return { written, unread: false, missing: [], routes: false };

  let unread = false;
  let missing: string[] = [];
  let routes = false;
  if (
    !(await isFile(join(dir, NEW_ENTRY))) &&
    !(await isFile(join(dir, DRAFT_ENTRY)))
  ) {
    const draft = draftEntry(source);
    unread = draft === null;
    if (draft !== null) {
      missing = draft.missing;
      routes = draft.routes;
      await writeFile(join(dir, DRAFT_ENTRY), draft.code, "utf-8");
      written.push(DRAFT_ENTRY);
    }
  }

  const styles = await readIfThere(join(dir, OLD_STYLES));
  if (
    styles !== null &&
    !(await isFile(join(dir, NEW_STYLE_FILE))) &&
    !(await isFile(join(dir, DRAFT_STYLES)))
  ) {
    await writeFile(
      join(dir, DRAFT_STYLES),
      styles.replace(OLD_NOTE, ""),
      "utf-8",
    );
    written.push(DRAFT_STYLES);
  }

  return { written, unread, missing, routes };
};

export const bumpVersion = async (
  dir: string,
): Promise<{ from: string; to: string } | null> => {
  const store = await findStoreRoot(dir);
  const entry = store?.manifest.plugins?.find(
    (each) =>
      typeof each.path === "string" &&
      resolve(store.dir, each.path) === resolve(dir),
  );
  const parsed = /^(\d+)\.(\d+)\.\d+$/.exec(String(entry?.version ?? ""));
  if (!store || !entry || !parsed) return null;

  const from = parsed[0];
  const to = `${parsed[1]}.${Number(parsed[2]) + 1}.0`;
  const raw = await readFile(store.manifestPath, "utf-8");
  const path = raw.indexOf(`"${entry.path}"`);
  const open = raw.lastIndexOf("{", path);
  const close = raw.indexOf("}", path);
  if (path < 0 || open < 0 || close < 0) return null;

  const block = raw.slice(open, close);
  const next = block.replace(/("version"\s*:\s*)"[^"]*"/, `$1"${to}"`);
  if (next === block) return null;
  await writeFile(
    store.manifestPath,
    raw.slice(0, open) + next + raw.slice(close),
    "utf-8",
  );
  return { from, to };
};
