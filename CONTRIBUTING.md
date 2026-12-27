# Contributing

Thanks for helping. Bug reports, fixes and new features are all welcome.

## Before you start

- For a bug, open an issue with what you typed, what you expected and what happened.
- For a new feature, open an issue first so we can agree on it before you build it.
- Keep pull requests small and focused on one thing.

## Working on the plugin

Clone your fork into Omarchy's plugin folder so the shell loads it:

```sh
omarchy plugin remove io.github.saikomantisu.commandbar   # if the released version is installed
git clone https://github.com/<you>/omarchy-commandbar ~/.config/omarchy/plugins/io.github.saikomantisu.commandbar
omarchy plugin enable io.github.saikomantisu.commandbar
```

Keep only one copy in that folder. Two copies register the same plugin ID.

After changing the code, run `omarchy restart shell` to load it. The shell reloads plugins on its own when files change, but that isn't always reliable, so restart before you decide something works. `journalctl --user -f | grep -i commandbar` shows the bar's warnings and errors.

New features go in `providers/`. See [Adding a feature](#adding-a-feature) for the format.

## Adding a feature

Each feature is a JavaScript file in `providers/`:

```js
.pragma library

var provider = {
  id: "units",
  name: "Units",
  icon: "󰕒",
  // Found by name: typing "unit" shows this command.
  commands: [{ title: "Convert Units", keywords: "unit convert", text: "e.g. 5 km to mi", complete: "5 km to mi", select: true }],
  // Shown in the "?" list. `keywords` are other words a help search finds it by.
  // An example says what you get (`title`) and what to type (`q`); its live answer shows under the title,
  // or `note` instead.
  help: [{ title: "Units", keywords: "convert length", examples: [{ q: "5 km to mi", title: "Convert a distance" }] }],
  // Return [] if the query isn't for this feature.
  match: function(query, ctx) {
    return [{ title: "3.11 mi", subtitle: "5 km → mi", score: 80, copy: "3.11" }]
  }
}
```

A result can include `run: { kind: "open" | "run", target }` to open or run something on Enter, `group` to list it under its own heading instead of the feature's name, and `fallback: true` to show it only when no other result does. `ctx.settings` is the provider's section of the config. `ctx` also has `rates`, `zones`, `localZone`, `emojis`, `processes`, `bookmarks`, `browserName`, `clipboard`, `clipFilter`, `inMode`, `files`, `folder`, `home`, `uuid`, `t3`, `now()`, `format(n)` and `plain(n)`.

To enable it, import it in [`providers/index.js`](providers/index.js), add it to the list there, and add its `id` to `"providers"` in the config.

## Dependencies

All of these come with Omarchy:

- `curl`: exchange rates
- `wl-copy` (from `wl-clipboard`): copying results, and copying and pasting from clipboard history
- `xdg-open`: web keyword commands, web addresses and opening files
- `fd` and `awk`: searching and browsing files
- `head`: reading a random UUID from the kernel, and capping the size of the bookmarks helper's output
- `ps` and `kill` (from `procps-ng`): the process list
- `date` and `timedatectl`: time zones
- `uwsm-app` and `gtk-launch`: opening apps, the same way Omarchy's own launcher does
- `hyprctl`: setting the hotkey, listing and focusing windows, and pressing paste for clipboard history
- `notify-send`: warning when the hotkey is already taken, or when a clipboard action can't be done
- `python3`: reading and writing the cache files safely (`bin/commandbar-cache`), reading browser bookmarks (`bin/commandbar-bookmarks`), and reading Omarchy's clipboard history and keeping pins (`bin/commandbar-clipboard`)
- `omarchy-cmd-default-browser`, or `xdg-settings` (from `xdg-utils`) when it's missing: finding the default browser for bookmarks
- `omarchy-menu-emoji-insert` and Omarchy's `emojis.json`: emoji
- `omarchy-default-agent`, `omarchy-cmd-missing`, `omarchy-agent-prompt` and `omarchy-agent --pick`: asking your agent (`bin/commandbar-agent`)

One is optional, and its feature stays hidden without it:

- `t3`: T3 Code threads and limits (`bin/commandbar-t3`, which also uses `xdg-mime`, `xdg-open` and `hyprctl` to open and focus the app)

## Tests

```sh
node tests/run.js
```

All tests must pass. `node tests/t3.js` runs only the T3 Code ones. Add tests for anything you add or fix. They run without the shell, using sample rates, time zones and processes.

The tests need Omarchy's `emojis.json` and `fd`. Without an Omarchy machine, run them on a [tesser](https://tesser.sh) box:

```sh
tesser exec -- bash .agents/skills/tesser/test.sh
```

## Rules

The plugin is published through the Omarchy plugin marketplace, and its automated security check and review require these:

- Don't ask for administrator rights, and don't start, stop or change system services. The marketplace's automated check flags these.
- Don't download something and then run it.
- Don't add network requests unless the feature needs one, and only make them when the user asks for that feature.
- Don't write to the user's config files. The bar writes only to `~/.cache/omarchy-commandbar/`.
- Keep the defaults neutral. Personal choices, such as a currency, time zone or hotkey, go in your own `~/.config/omarchy/extensions/commandbar.json`, not in `config.default.json`.
- Put what the user types into shell commands only through the existing quoting. See `{q}` handling in `providers/commands.js`.
- List any new command-line tool in [Dependencies](#dependencies) above.

## License

By contributing, you agree that your changes are released under the project's [MIT license](LICENSE).
