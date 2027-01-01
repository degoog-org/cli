/** @deprecated old extension system */

import { basename, join, relative, resolve } from "node:path";
import { t } from "../../utils/theme";
import { logger } from "../../utils/logger";
import { positionalsAfter } from "../../utils/argv";
import { ui } from "../../utils/ui";
import { promptText } from "../../utils/prompts";
import { exists } from "../../utils/files";
import { findStoreRoot, readStoreManifest } from "../../utils/store";
import { toPosix } from "../../utils/imports";
import { detectExtKind, isExtensionDir } from "../../commands/doctor/detect";
import { runChecks } from "../../commands/doctor/checks";
import { printResults } from "../../commands/doctor/report";
import { migratePlugin } from "./migrate";
import { REMOVAL_PLAN } from "./notes";

const findTarget = async (cwd: string, arg: string): Promise<string> => {
  const direct = resolve(cwd, arg);
  if (await exists(direct)) return direct;
  const store = await findStoreRoot(cwd);
  return store ? join(store.dir, "plugins", arg) : direct;
};

const pluginDirs = async (target: string): Promise<string[] | null> => {
  const store = await readStoreManifest(target);
  if (store) {
    const dirs: string[] = [];
    for (const entry of store.manifest.plugins ?? []) {
      if (typeof entry.path !== "string") continue;
      const dir = join(target, entry.path);
      if (await exists(dir)) dirs.push(dir);
    }
    return dirs;
  }
  if (!(await isExtensionDir(target))) return null;
  const kind = await detectExtKind(target);
  return kind === "plugin" || kind === "unknown" ? [target] : null;
};

export const migrateCmd = async (): Promise<boolean> => {
  ui.intro(t.brand("degoog migrate"));

  const cwd = process.cwd();
  const arg =
    positionalsAfter("migrate")[0] ??
    (await promptText({
      message: t.muted("plugin folder, plugin name or store root"),
      defaultValue: cwd,
    }));
  const target = await findTarget(cwd, arg);

  const dirs = await pluginDirs(target);
  if (!dirs) {
    logger.error(
      `not a plugin or a store: ${target}\n  - only plugins move, themes and engines stay as they are`,
    );
    return false;
  }

  const count = { move: 0, done: 0, left: 0 };
  for (const dir of dirs) {
    ui.step(t.brand(toPosix(relative(cwd, dir)) || basename(dir)));
    const migration = await migratePlugin(dir);
    count[migration.status]++;
    printResults(migration.results);
    if (migration.status !== "move") continue;
    const { results } = await runChecks(dir, false, "plugin");
    printResults(results.filter((result) => result.status !== "pass"));
  }

  console.log("");
  if (count.move > 0) {
    ui.info(
      t.muted(
        "next: finish index.draft.jsx and index.draft.css in each moved plugin, then take draft out of the names",
      ),
    );
  }
  ui.info(t.muted(`${REMOVAL_PLAN}.`));
  const summary = [
    `${count.move} moved`,
    count.done > 0 ? `${count.done} had nothing to move` : "",
    count.left > 0 ? t.warning(`${count.left} left as they are`) : "",
  ];
  ui.outro(summary.filter(Boolean).join("  "));
  return true;
};
