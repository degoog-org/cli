import * as p from "@clack/prompts";
import { join } from "node:path";
import { ExtType, type GeneratorCtx } from "../types";
import { promptExtType } from "../prompts/ext-type";
import { generateEngine } from "../generators/engine";
import { generateTransport } from "../generators/transport";
import { generateAutocomplete } from "../generators/autocomplete";
import { generateFavicon } from "../generators/favicon";
import {
  generateTheme,
  needsToolkit,
  pickThemeParts,
  THEME_PARTS,
} from "../generators/theme";
import { generatePluginMid } from "../generators/plugin-mid";
import {
  canHaveHomeCard,
  generatePlugin,
  howToTry,
  isToolkitPlugin,
  pluginDescription,
} from "../generators/plugin";
import { loadConfig } from "../config/store";
import { argv, positionalsAfter } from "../utils/argv";
import {
  authorJsonTpl,
  exists,
  isTaken,
  resolveOut,
  writeOut,
} from "../utils/files";
import {
  extTypeToCategory,
  findStoreRoot,
  registerExtensionInStore,
  scaffoldStore,
  startStore,
} from "../utils/store";
import { t } from "../utils/theme";
import { TOOLKIT_MIN_DEGOOG_VERSION } from "./doctor/types";
import { logger } from "../utils/logger";
import { ui } from "../utils/ui";
import { isHeadless, fail } from "../utils/headless";

const SLUG_RE = /^[a-z][a-z0-9-]*$/;

const VALID_TYPES = Object.values(ExtType) as string[]

const GENERATORS: Record<ExtType, (ctx: GeneratorCtx) => Promise<string>> = {
  [ExtType.Engine]: generateEngine,
  [ExtType.Transport]: generateTransport,
  [ExtType.Autocomplete]: generateAutocomplete,
  [ExtType.Favicon]: generateFavicon,
  [ExtType.Theme]: generateTheme,
  [ExtType.PluginBang]: generatePlugin(ExtType.PluginBang),
  [ExtType.PluginSlot]: generatePlugin(ExtType.PluginSlot),
  [ExtType.PluginTab]: generatePlugin(ExtType.PluginTab),
  [ExtType.PluginIntercept]: generatePlugin(ExtType.PluginIntercept),
  [ExtType.PluginMiddleware]: generatePluginMid,
  [ExtType.PluginRoutes]: generatePlugin(ExtType.PluginRoutes),
};

const stopsHere = async (outDir: string, name: string): Promise<boolean> => {
  const dir = resolveOut(outDir, name);
  if (!(await isTaken(dir))) return false;
  logger.error(`${dir} already exists and isn't empty, so nothing was created`);
  return true;
};

const resolveOutDir = async (
  extType: ExtType,
  name: string,
  config: Awaited<ReturnType<typeof loadConfig>>,
): Promise<string | null | false> => {
  if (argv.out) return argv.out;

  const category = extTypeToCategory(extType);
  let store = await findStoreRoot(process.cwd());

  if (store) {
    ui.info(t.muted(`store detected — creating in ${category}/`));
    return join(store.dir, category);
  }

  if (isHeadless && !argv.initStore) return ".";

  const setup = argv.initStore || await p.confirm({
    message: "No store detected. Set up a store in the current directory?",
    initialValue: true,
  });
  if (p.isCancel(setup)) return null;

  if (setup) {
    if (await stopsHere(category, name)) return false;
    await scaffoldStore(process.cwd(), config);
    store = await findStoreRoot(process.cwd());
    if (store) {
      ui.info(t.muted(`store created — creating in ${category}/`));
      return join(store.dir, category);
    }
  }

  const input = await p.text({
    message: "Output directory",
    placeholder: ".",
  });
  if (p.isCancel(input)) return null;
  return input || ".";
};

const pluginOutDir = async (
  name: string,
  config: Awaited<ReturnType<typeof loadConfig>>,
): Promise<string | false> => {
  if (argv.out) return argv.out;
  const cwd = process.cwd();
  const store = await findStoreRoot(cwd);
  if (store) return join(store.dir, "plugins");
  if (await stopsHere("plugins", name)) return false;
  if (argv.initStore) await scaffoldStore(cwd, config);
  else if (!(await exists(join(cwd, "package.json"))))
    await startStore(cwd, config);
  return join(cwd, "plugins");
};

const parseThemeParts = (): string[] | undefined => {
  if (argv.include === undefined) return undefined
  const parts = argv.include.split(",").map((s) => s.trim()).filter(Boolean)
  if (parts.includes("all")) return THEME_PARTS
  const unknown = parts.filter((s) => !THEME_PARTS.includes(s))
  if (unknown.length) {
    fail(`unknown --include value(s): ${unknown.join(", ")}. Valid: all, ${THEME_PARTS.join(", ")}`)
  }
  return parts
}

const askConfirm = async (
  preset: boolean | undefined,
  message: string,
): Promise<boolean | null> => {
  if (preset !== undefined) return preset
  if (isHeadless) return false
  const picked = await p.confirm({ message, initialValue: false })
  if (p.isCancel(picked)) return null
  return picked
}

export const createCmd = async () => {
  let name: string;
  const given = positionalsAfter("create")[0] ?? argv.name;

  if (given && SLUG_RE.test(given)) {
    name = given;
  } else if (isHeadless) {
    return fail(
      given
        ? `invalid name "${given}": lowercase letters, numbers and hyphens only`
        : "a name is required when running without a terminal: degoog-cli create <name>",
    );
  } else {
    const input = await p.text({
      message: "Extension name",
      placeholder: "my-extension",
      initialValue: given ?? "",
      validate: (v) => {
        if (!v) return "Name is required"
        if (!SLUG_RE.test(v)) return "Lowercase letters, numbers and hyphens only"
      },
    })
    if (p.isCancel(input)) return
    name = input
  }

  let extType: ExtType;
  let fromMenu = false;

  if (argv.type && VALID_TYPES.includes(argv.type)) {
    extType = argv.type as ExtType
  } else if (!argv.type && given) {
    extType = ExtType.PluginBang;
  } else if (isHeadless) {
    return fail(
      `invalid --type "${argv.type}". Valid: ${VALID_TYPES.join(", ")}`,
    );
  } else {
    const picked = await promptExtType();
    if (!picked) return;
    extType = picked;
    fromMenu = true;
  }

  let challenges = false
  let handlesChallenges = false

  if (extType === ExtType.Engine) {
    const picked = await askConfirm(
      argv.challenges,
      "Does the site put an Anubis proof-of-work page in front of its results?",
    )
    if (picked === null) return
    challenges = picked
  }

  if (extType === ExtType.Transport) {
    const picked = await askConfirm(
      argv.handlesChallenges,
      "Does this transport drive a real browser that gets through proof-of-work pages?",
    )
    if (picked === null) return
    handlesChallenges = picked
  }

  let homeCards = argv.homeCards === true && canHaveHomeCard(extType);

  if (fromMenu && canHaveHomeCard(extType)) {
    const picked = await askConfirm(
      argv.homeCards,
      "Does it put cards on the home page?",
    )
    if (picked === null) return
    homeCards = picked
  }

  const themeParts = extType === ExtType.Theme ? parseThemeParts() : undefined

  const config = await loadConfig();
  const toolkitPlugin = isToolkitPlugin(extType);
  const outDir = toolkitPlugin
    ? await pluginOutDir(name, config)
    : await resolveOutDir(extType, name, config);
  if (outDir === null) return;
  if (!outDir || (await stopsHere(outDir, name))) return false;

  if (toolkitPlugin && argv.homeCards && !homeCards) {
    ui.warn(
      `home cards go with ${ExtType.PluginBang} or ${ExtType.PluginSlot}, made without them`,
    );
  }

  const ctx: GeneratorCtx = { name, outDir, config, challenges, handlesChallenges, homeCards }
  if (themeParts) ctx.themeParts = themeParts

  let toolkit = toolkitPlugin;
  if (extType === ExtType.Theme) {
    ctx.themeParts ??= await pickThemeParts()
    toolkit = needsToolkit(ctx.themeParts)
  }

  const createdPath = await GENERATORS[extType](ctx)

  const store = await findStoreRoot(createdPath)
  if (store) {
    await registerExtensionInStore(
      store.dir,
      name,
      extType,
      challenges,
      toolkit,
      pluginDescription(extType, name, homeCards),
    );
  } else if (toolkitPlugin) {
    await writeOut(join(createdPath, "author.json"), authorJsonTpl(config));
  }

  ui.note(
    toolkitPlugin
      ? [
          `put ${name}/ in your degoog's data/plugins folder`,
          `restart degoog ${TOOLKIT_MIN_DEGOOG_VERSION} or newer with DEGOOG_WATCH=true, then ${howToTry(extType, name, homeCards)}`,
          "your next edits need no restart",
        ].join("\n")
      : `That's it, you now have a sexy template for your extension. Have fun making it your own!`,
    "done",
  )
}
