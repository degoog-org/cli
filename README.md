# degoog-cli

CLI tool for scaffolding degoog extensions and searching your instance from the terminal.

<p align="center">
  <img width="400" src="./screenshots/1.png" />
  <br />
  <img width="400" src="./screenshots/2.png" />
</p>

## Install

```sh
curl -fsSL https://raw.githubusercontent.com/degoog-org/cli/main/install.sh | sh
```

The installer asks whether you want Docker or a native binary. Docker is the one to pick. It has no runtime dependencies, and a pull keeps it up to date. Native binaries exist for Linux x64/arm64 and macOS x64/arm64. On Windows, use Docker.

Once installed, run it from anywhere:

```sh
degoog-cli
```

### Beta

Every push to `develop` publishes a beta. To try what's coming next:

```sh
curl -fsSL https://raw.githubusercontent.com/degoog-org/cli/develop/install.sh | sh -s -- --beta
```

It replaces your `degoog-cli`, as a native binary or as the `develop` Docker image. `degoog-cli --version` says which beta you have, such as `0.12.0-beta.87`. A beta tells you about newer betas, and about a stable release once that is newer. To go back, run the normal install command above.

<details>
<summary>Manual install for the nerds</summary>

**Docker Compose**

Grab the `docker-compose.yml` from this repo and run it from any directory:

```sh
curl -fsSL https://raw.githubusercontent.com/degoog-org/cli/main/docker-compose.yml -o docker-compose.yml
docker compose run --rm degoog-cli
```

The CLI creates extensions in whichever directory you run it from. Config persists at `~/.config/degoog` on your host.

**Native binary**

Download the binary for your platform from [releases](https://github.com/degoog-org/cli/releases/latest), make it executable, and put it on your `$PATH`:

```sh
# Linux x64 example
curl -fsSL https://github.com/degoog-org/cli/releases/latest/download/degoog-cli-linux-x64 \
  -o /usr/local/bin/degoog-cli
chmod +x /usr/local/bin/degoog-cli
```

Available filenames: `degoog-cli-linux-x64`, `degoog-cli-linux-arm64`, `degoog-cli-darwin-x64`, `degoog-cli-darwin-arm64`.

</details>

## Setup

Run login once to point the CLI at your instance and save your author details:

```sh
degoog-cli
```

Pick **Login / Setup** from the menu. The instance URL and API key unlock the search command.

## Search

Select **Search** from the menu to search your degoog instance from the terminal. Each result shows its title, URL, snippet, and sources. Pick one to open it in your browser, or keep searching.

Search needs a configured instance URL.

## Create an extension

Give it a name and it asks nothing:

```sh
degoog-cli create books
```

That writes a command plugin, `plugins/books/index.jsx` and `plugins/books/locales/en.json`, for degoog 1.4.0 or newer. In an empty folder it writes the store's `package.json` too. Copy `books/` into your degoog's `data/plugins`, restart degoog with `DEGOOG_WATCH=true` and search `!books world`. Your next edits need no restart.

For anything else, pick **Create extension** from the menu, or pass `--type`:

```sh
degoog-cli create my-engine --type engine --out ./extensions
```

The types are:

| Type                | What it is                                                  |
| ------------------- | ----------------------------------------------------------- |
| `engine`            | Custom search engine                                        |
| `transport`         | Custom HTTP fetch strategy                                  |
| `autocomplete`      | Search suggestions provider                                 |
| `favicon`           | Favicon provider for search results                         |
| `theme`             | UI theme with CSS variables and optional template overrides |
| `plugin-bang`       | Bang command (`!trigger query`)                             |
| `plugin-slot`       | Panel injected into search results                          |
| `plugin-tab`        | Custom tab in search results                                |
| `plugin-intercept`  | Modifies queries before search                              |
| `plugin-middleware` | Hooks into request flows                                    |
| `plugin-routes`     | Custom HTTP endpoints                                       |

`plugin-bang`, `plugin-slot`, `plugin-tab`, `plugin-intercept` and `plugin-routes` write the `index.jsx` shape. The other types haven't changed.

Pass `--home-cards` to `plugin-bang` for a command with a card on the home page, or to `plugin-slot` for the card alone.

## Theme parts

Pick parts from the menu, or pass `--include` with a comma-separated list.

| Part                                                             | What you get                                                        |
| ---------------------------------------------------------------- | ------------------------------------------------------------------- |
| `css`                                                            | `style.css` with the colour variables                               |
| `layout`, `index`, `search`, `404`, `easter-eggs`                | Page shells                                                         |
| `home-logo`, `home-search`, `home-header`, `home-footer`         | Home page templates                                                 |
| `search-header`, `search-tabs`, `result`, `at-a-glance`          | Results page templates                                              |
| `image-card`, `video-card`, `search-media-preview`, `search-lightbox` | Image and video templates                                      |
| `engine-performance`, `related-searches`, `image-filters`        | Sidebar and filter templates (degoog 1.4.0)                         |
| `settings-schema`                                                | An empty `settingsSchema`                                           |
| `css-vars`                                                       | A corner radius setting mapped to a CSS variable (degoog 1.4.0)     |
| `layer-core-css`                                                 | `layerCoreCss`, so your rules win without `!important` (degoog 1.4.0) |
| `regions`                                                        | `regions`, with the sidebar above the results on phones (degoog 1.4.0) |
| `script`                                                         | `layout.html` and `js/theme.js` using `window.degoog.ui` (degoog 1.4.0) |

`css-vars` and `layer-core-css` add `style.css` too. Inside a store, a theme that uses anything from 1.4.0 gets `minDegoogVersion: "1.4.0"` in `package.json`. degoog shows a warning on older instances and still installs it.

## What gets generated

The plugin types that write `index.jsx` get that file, `locales/en.json` when there are words to translate, and outside a store an `author.json`.

Engines, transports, autocomplete providers, favicon providers and middleware get:

- `index.ts`, the entry file, pre-filled with the contract for the type you picked. Favicon providers get `index.js` instead, to match the official store.
- `README.md`, which shows as docs on the extension's settings page. Fill it in.
- `author.json`, filled in from your login details.

With the `css` part, `style.css` has every CSS variable set to the degoog defaults for light and dark.

The generated theme README also covers the script-free `/nojs` page. That page reuses your ordinary templates, and you override single files by dropping them in a `nojs/` folder under the same filename, not through `theme.json`.

In a plugin, `ctx.authenticated` is `true` when the visitor is signed in to degoog settings, and a route with `auth: true` answers everybody else with a 401 before your handler runs. Use them to put private features behind the settings login, ideally behind a "Gate behind auth" setting so the instance owner decides. See [Only for people signed in](https://degoog-org.github.io/docs/developer-loading-more.html#signed-in).

Plugin templates already include `isClientExposed`. Set it to `true` if your plugin makes the browser fetch external URLs directly, or `false` if everything goes through the server. Leave it unset and degoog settings shows a warning badge.

The commented `settingsSchema` in plugin and engine templates shows `visibleWhen`, which keeps a field hidden until another field holds a given value. Give `equals` an array to show one field for several dropdown options, so a single select can swap the rest of the form. `notEquals` shows a field while the value is anything else, and `anyOf` shows it when any one of several rules matches. Hidden `required` fields don't flag the extension as needing setup.

Engines ask whether the site puts an Anubis proof-of-work page in front of its results. Answer yes and the template sets `challenges: ["anubis"]`, so degoog solves the page before your engine reads the response. Inside a store, the package.json entry also gets `minDegoogVersion: "1.0.0"`, because degoog solves these pages from 1.0.0 onwards.

Transports ask whether they drive a real browser that gets through proof-of-work pages. Answer yes and the template sets `handlesChallenges: true`, so degoog leaves those pages to the engine.

For themes, doctor checks `cssVarsFromSettings`, `layerCoreCss` and `regions`, warns about keys degoog ignores, checks that template blocks are closed, checks that the sidebar and filter templates keep the classes and data attributes degoog needs, and warns when a script uses `window.degoog.ui` before `app.js` has run. In a store it also warns when a theme needs a newer `minDegoogVersion`. For plugins it checks the value of `homeCards`.

Doctor checks both engine and transport values. It fails on an unknown `challenges` kind or a `handlesChallenges` that isn't `true` or `false`, and warns when an engine with `challenges` has a `minDegoogVersion` below 1.0.0.

Doctor also warns about any image over 250 KB in an extension folder, screenshots included. Every degoog instance that adds your store downloads them, so the warning shows the image's size and dimensions plus a `magick` command that resizes it to 1600px and converts it to WebP. Degoog shows `.webp` screenshots like any other.

## Move an old plugin

`migrate` moves a plugin from `index.js` to the `index.jsx` shape. Give it a plugin folder, a plugin name inside a store, or a store root to move every plugin in it.

```sh
degoog-cli migrate weather
```

```
FIX   index.js is now deprecated/index.ts
FIX   deprecation comment added - index.js, script.js, style.css
FIX   started the new files - index.draft.jsx, index.draft.css
FIX   version 1.4.1 is now 1.5.0
```

The old plugin keeps working. A new `index.js` points at `deprecated/index.ts`, and `minDegoogVersion` stays as it was. degoog ignores both drafts, so take your time with them.

`index.draft.jsx` has the name, description, triggers, settings and the constants they use. A panel's `trigger` is left out when it reads something `configure` changes, because a trigger gets no `ctx`. You do the rest.

1. Write `execute`, `executeSearch` or `intercept` with components. Put texts in `locales/` and read them with `t()`.
2. Copy what you still need out of `deprecated/`, such as `configure`, `init`, `isConfigured` and routes. Don't import from that folder. If the draft uses a name from a file that moved, `migrate` tells you which.
3. Cut `index.draft.css` down to what the components don't do. It only styles what your plugin draws, so rules for the rest of the page go in `page.css`.
4. Rewrite `script.js` as `page.client.js` or a `*.client.jsx` component.
5. Delete `supportsNojs: false` if your command or panel works without a script.
6. Take `draft` out of both names. Do this last, because degoog 1.4.0 uses `index.jsx` as soon as it exists.

Running `migrate` again never overwrites a draft. If moving the files would break something, it leaves the plugin as it is and says why. Themes and engines don't move.

## Running without prompts

Every command also runs without the interactive UI, for scripts, CI, or piping. The CLI goes headless when you pass `-y` / `--yes`, when stdin or stdout is not a terminal, or when `CI` or `DEGOOG_HEADLESS=1` is set. Headless runs never prompt. They read flags, fall back to defaults, and exit `1` when a required value is missing or a check fails. The CLI drops colours when output is not a terminal, or with `--no-color` / `NO_COLOR`.

```sh
degoog-cli login --yes --instance-url https://search.example.com --api-key "$DEGOOG_API_KEY" --username "Jane Dev"
degoog-cli create --yes --name my-engine --type engine --challenges
degoog-cli create --yes --name my-theme --type theme --init-store --include css,home-logo
degoog-cli search --json --limit 5 "degoog extensions"
degoog-cli doctor ./my-store --fix --plugin-type command
```

| Command   | Flags                                                                                                                                       | Headless defaults                                                                             |
| --------  | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `create`  | `<name>` (or `--name`), `--type`, `--out`, `--init-store`, `--challenges`, `--handles-challenges`, `--home-cards`, `--include <parts\|all>` | A name is required, `--type` defaults to `plugin-bang`. The new plugins go to `plugins/`, other types to the store category, otherwise `.` |
| `search`  | `<query>`, `--json`, `--limit <n>`                                                                                                          | Query is required. `--json` always skips the result browser                                   |
| `login`   | `--instance-url` (or `DEGOOG_INSTANCE_URL`), `--api-key` (or `DEGOOG_API_KEY`), `--username`, `--website`                                   | Only the values you pass are changed                                                          |
| `doctor`  | `[path]`, `--fix`, `--plugin-type <command\|slot\|interceptor\|search-result-tab>`                                                          | Path defaults to the current directory. Orphan folders are only registered with `--fix`       |
| `migrate` | `[plugin folder\|plugin name\|store root]`                                                                                                  | Path defaults to the current directory                                                        |

Boolean flags accept `--flag=false`. Themes created headless without `--include` get `css` only. Orphan plugin folders are skipped unless `--plugin-type` is given, since doctor cannot guess their type. Run `degoog-cli --help` for the full list.

## Docker Compose

If you'd rather use compose than the wrapper script:

```sh
docker compose run --rm degoog-cli
```

Extensions land in your current directory. Config persists at `~/.config/degoog` on your host.

## Dev (building from source)

Requires [Bun](https://bun.sh).

```sh
bun install
bun run dev        # run without building
bun run build      # produces binaries in dist/ for all platforms
```
