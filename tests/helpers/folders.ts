import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const made: string[] = [];

export const folder = async (
  files: Record<string, string>,
): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), "degoog-cli-"));
  made.push(root);
  for (const [name, body] of Object.entries(files)) {
    await mkdir(dirname(join(root, name)), { recursive: true });
    await writeFile(join(root, name), body);
  }
  return root;
};

export const read = (root: string, name: string): Promise<string> =>
  readFile(join(root, name), "utf-8");

export const clearFolders = async (): Promise<void> => {
  for (const root of made.splice(0))
    await rm(root, { recursive: true, force: true });
};
