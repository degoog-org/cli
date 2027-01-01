import { join } from "node:path";

const CLI = join(import.meta.dir, "../../src/index.ts");
const WAIT_MS = 4_000;

export const DOWN = "\x1b[B";
export const ENTER = "\r";

type Step = { when: string; press: string[] };

export const inTerminal = async (
  cwd: string,
  args: string[],
  steps: Step[],
  until?: string,
) => {
  let output = "";
  let seen = 0;
  const env: Record<string, string | undefined> = {
    ...process.env,
    DEGOOG_CONFIG_HOME: join(cwd, "..", "no-config"),
    HTTPS_PROXY: "http://127.0.0.1:1",
    NO_COLOR: "1",
    TERM: "xterm-256color",
  };
  delete env.CI;
  delete env.DEGOOG_HEADLESS;

  const drained = Promise.withResolvers<void>();
  const child = Bun.spawn(["bun", CLI, ...args], {
    cwd,
    env,
    terminal: {
      cols: 120,
      rows: 40,
      data: (_terminal, data) => {
        output += new TextDecoder().decode(data);
      },
      exit: () => drained.resolve(),
    },
  });

  const waitFor = async (text: string) => {
    const end = Date.now() + WAIT_MS;
    while (output.indexOf(text, seen) === -1) {
      if (Date.now() > end)
        throw new Error(`never saw "${text}" in:\n${output}`);
      await Bun.sleep(20);
    }
    seen = output.indexOf(text, seen) + text.length;
  };

  try {
    for (const { when, press } of steps) {
      await waitFor(when);
      for (const key of press) {
        child.terminal!.write(key);
        await Bun.sleep(50);
      }
    }
    if (until) {
      await waitFor(until);
      return { output, code: child.exitCode };
    }
    const code = await child.exited;
    await drained.promise;
    return { output, code };
  } finally {
    child.kill();
    child.terminal!.close();
  }
};
