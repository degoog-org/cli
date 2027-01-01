/** @deprecated old extension system */

import { mkdir, readdir, rename, rmdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Move, Plan } from "./plan";

const dropEmptied = async (root: string, moves: Move[]): Promise<void> => {
  const dirs = new Set<string>();
  for (const { from } of moves) {
    for (let dir = dirname(from); dir.length > root.length; dir = dirname(dir))
      dirs.add(dir);
  }
  for (const dir of [...dirs].sort((a, b) => b.length - a.length)) {
    if ((await readdir(dir)).length === 0) await rmdir(dir);
  }
};

export const applyMigration = async (
  dir: string,
  plan: Extract<Plan, { status: "move" }>,
): Promise<void> => {
  for (const { from, to, content } of plan.moves) {
    await mkdir(dirname(to), { recursive: true });
    await rename(from, to);
    if (content !== undefined) await writeFile(to, content, "utf-8");
  }
  await dropEmptied(dir, plan.moves);
  await writeFile(join(dir, "index.js"), plan.shim, "utf-8");
};
