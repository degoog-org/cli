/** @deprecated old extension system */

import { join } from "node:path";
import type { CheckResult } from "../commands/doctor/types";
import { findOldEntry, isFile } from "../utils/extension";
import { DEPRECATED_DIR, DEPRECATED_ENTRY } from "./paths";

export const hasOldVersion = async (dir: string): Promise<boolean> =>
  ((await findOldEntry(join(dir, DEPRECATED_DIR))) ??
    (await findOldEntry(dir))) !== null;

export const checkDeprecatedEntry = async (
  dir: string,
): Promise<CheckResult[]> => {
  if (!(await isFile(join(dir, DEPRECATED_DIR, "index.js")))) return [];
  if (await isFile(join(dir, DEPRECATED_ENTRY))) return [];
  return [
    {
      label: `${DEPRECATED_DIR}/index.js`,
      status: "fail",
      detail: "anybody can download this, call it index.ts",
    },
  ];
};
