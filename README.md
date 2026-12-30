<p align="center">
  <img alt="Command Bar searching files, browsing a folder, opening a web address, generating a UUID, finding a symbol, converting currency, showing the time in Tokyo, converting units, switching windows, quitting processes and asking an AI agent" src="screenshots/demo.gif" width="720" />
</p>

<h1 align="center">Command Bar</h1>

<p align="center">
  <b>A Spotlight-style command bar for Omarchy.</b><br>
  Open apps, switch windows, find files, do maths, convert currencies and units, check time zones,
  find emoji and symbols, paste from your clipboard history, quit processes, ask your AI agent and jump to your T3 Code threads, all from <b>Super + Period</b>.
</p>

<p align="center">
  <a href="https://plugins.omarchy.org/plugin.html?id=io.github.saikomantisu.commandbar"><picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/badge/Omarchy-plugin-18181b.svg?logo=omarchy&variant=secondary&mode=dark" /><img alt="Omarchy plugin" src="https://shieldcn.dev/badge/Omarchy-plugin-18181b.svg?logo=omarchy&variant=secondary&mode=light" /></picture></a>
  <a href="manifest.json"><picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2FSaikomantisu%2Fomarchy-commandbar%2Fmain%2Fmanifest.json&query=%24.version&label=version&logo=false&variant=secondary&mode=dark" /><img alt="Version" src="https://shieldcn.dev/badge/dynamic/json.svg?url=https%3A%2F%2Fraw.githubusercontent.com%2FSaikomantisu%2Fomarchy-commandbar%2Fmain%2Fmanifest.json&query=%24.version&label=version&logo=false&variant=secondary&mode=light" /></picture></a>
  <a href="https://github.com/Saikomantisu/omarchy-commandbar/stargazers"><picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/github/stars/Saikomantisu/omarchy-commandbar.svg?variant=secondary&mode=dark" /><img alt="GitHub stars" src="https://shieldcn.dev/github/stars/Saikomantisu/omarchy-commandbar.svg?variant=secondary&mode=light" /></picture></a>
  <a href="LICENSE"><picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/github/license/Saikomantisu/omarchy-commandbar.svg?variant=secondary&mode=dark" /><img alt="License" src="https://shieldcn.dev/github/license/Saikomantisu/omarchy-commandbar.svg?variant=secondary&mode=light" /></picture></a>
  <a href="https://ko-fi.com/ravinathr"><picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/badge/Ko--fi-support-18181b.svg?logo=kofi&variant=secondary&mode=dark" /><img alt="Support on Ko-fi" src="https://shieldcn.dev/badge/Ko--fi-support-18181b.svg?logo=kofi&variant=secondary&mode=light" /></picture></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#features">Features</a> ·
  <a href="#why-command-bar">Why Command Bar</a> ·
  <a href="#configure">Configure</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#contributing">Contributing</a>
</p>

## Install

```sh
omarchy plugin add https://github.com/Saikomantisu/omarchy-commandbar --enable
```

Then press **Super + Period** to open it. Everything it needs comes with Omarchy.

## Features

| Feature | Try typing |
|---------|------------|
| Calculator | `12*8 + 15%` |
| Currency | `100 usd to eur` |
| Units | `5 km to mi` |
| Time zones | `time in tokyo` |
| Dates | `days until dec 25` |
| Apps and windows | `browser`, `w term` |
| Files | `.pdf` to search by name, `~/Downloads/` to browse (Tab goes into a folder) |
| Emoji and symbols | `:fire`, `:arrow`, `:degree` |
| Processes | `kill chrome` |
| Web addresses | `example.com`, `localhost:3000` |
| Browser bookmarks | `b gh iss` (letters can be spread out) |
| Clipboard history | `v` for everything you copied, `v invoice` to search it (see below) |
| UUIDs, hashes, encoding | `uuid`, `sha256 hello`, `base64 hello` |
| Your AI agent | `ai why is my wifi slow` |
| [T3 Code](https://github.com/pingdotgg/t3code) threads | `t3` for the ones waiting on you, `t3 new fix the footer` (see below) |
| Keyword commands | `g …`, `yt …`, or your own |

If nothing matches, Command Bar checks for one typo in an app name. Try `brvae` for Brave or `firefx` for Firefox. Both the search and the app name need at least four characters.

Type `?` in the bar for help: topics on the left, and the selected one's examples beside them with live answers. Enter or → moves to the examples, Enter tries one, and Esc or ← goes back.

### Clipboard history

`v` and a space opens Omarchy's own clipboard history in a wider view, with the selected entry previewed beside the list. Words match in any order in the first 2,000 characters of every entry, and clear matches also show up in normal search.

| Key | What it does |
|-----|--------------|
| Enter | Paste into the app you were in |
| Ctrl + Enter | Copy without pasting |
| Alt + Enter | Open a link, show a file in its folder, copy a colour as RGB or hex, or copy JSON tidied |
| Alt + P | Pin or unpin, so it stays after Omarchy drops it |
| Tab, Shift + Tab | Show only text, links, colours, code, files or images |
| Page Down, Page Up | Scroll the preview |

Deleting entries stays in Omarchy's own clipboard panel on Super + Ctrl + V. Pins can be up to 32,000 characters, and you can keep 50.

### T3 Code

Needs T3 Code 0.1.16 or later and its `t3` command, and stays hidden without the command. `t3 usage` needs a version after 0.1.17, which for now means a nightly. If you have your own `"providers"` list, add `"t3"` to it.

List the projects whose threads you want in your [settings](#configure). Each has to be a project in T3 Code already:

```jsonc
{ "t3": { "projects": ["~/Code/my-app", "~/Code/my-site"] } }
```

| Type | What you get |
|------|--------------|
| `t3` | Your threads: waiting on you first, then working, failed and recent, with their provider's logo. Settled ones are left out |
| `t3 footer` | Threads with that in the title or project, settled ones too. Enter opens it in the desktop app |
| `t3 failed` | Every thread in that state: `needs`, `working`, `failed`, `completed` or `settled` |
| `t3 code` | Opens the desktop app |
| `t3 new fix the footer` | A draft with that prompt. Nothing runs until you send it |
| `t3 pr` | Open pull requests from your threads, `t3 pr 12` to find one |
| `t3 usage` | What's left of your subscription limits, and when they reset. The line on each bar is where even spending would be |

Command Bar is unofficial. It isn't affiliated with, endorsed by or maintained by T3 Tools. The provider logos come from [T3 Code's source](https://github.com/pingdotgg/t3code) ([licence](assets/t3/LICENSE)) and belong to their owners.

## Why Command Bar

Omarchy already has an emoji picker, a calculator and an agent picker, each on its own key. I wanted one key for all of that, plus currency, time zones, units, windows and killing processes. Command Bar is that key. It sits on Super + Period, leaves the menu on Super + Space alone and needs nothing Omarchy doesn't already ship.

It isn't going anywhere. It has tests, and each release goes through the Omarchy marketplace's verification before it shows up there. There have been nine releases since 1.0 on 24 September.

If you'd rather replace the Omarchy menu itself, [Keystroke](https://github.com/evindor/keystroke) does that.

## Configure

Put your settings in `~/.config/omarchy/extensions/commandbar.json`. They override the defaults in [`config.default.json`](config.default.json), and changes apply when you save.

```jsonc
{
  "hotkey": "SUPER + PERIOD",
  "currency": { "home": "EUR", "favorites": ["USD", "GBP"] }
}
```

To keep bookmarks out of normal search and show them only after `b `, set `"bookmarks": { "inGlobalSearch": false }`. The same goes for clipboard history with `"clipboard": { "inGlobalSearch": false }`, or leave `"clipboard"` out of `"providers"` to turn it off.

If your theme's menu is see-through and the bar is hard to read over other windows, set `"opaque": true` to give it a solid background.

> [!WARNING]
> `ai` starts your Omarchy agent with its auto-approve setting, so the agent runs commands without asking. The row says so before you press Enter.

## Privacy

- The only network request is for exchange rates, at most once a day. What you type isn't sent anywhere, except web keyword searches like `g`, prompts you give your agent with `ai`, and drafts you open in T3 Code with `t3 new`.
- File search and browsing run `fd` only while files are on screen. They read file names, not their contents. Searching by name covers your home folder and leaves out hidden files; browsing lists the folder you type.
- A typed web address opens only when you press Enter, and only `http` and `https` addresses open.
- Bookmarks come from your default browser's profile folder, and only `http` and `https` ones are listed. The list is kept in `~/.cache/omarchy-commandbar/bookmarks.json` and read again only when the browser's bookmark files change. Firefox-family bookmarks are read from a copy made in `~/.cache/omarchy-commandbar/` and removed straight after, even if reading it fails. At most 20,000 bookmarks are listed, and a profile is left out when its bookmark file is over 32 MB (256 MB for Firefox-family browsers, whose file also holds the history).
- Clipboard history is read from Omarchy's own file and never changed. Nothing is recorded by the bar itself, and copies that a password manager marks as secret don't show up, because Omarchy skips them. Clips are shown as plain text with control and hidden characters taken out, and the preview says when an entry holds hidden characters. A clip is pasted only through `wl-copy`'s input, never a command line. Links open only when they are plain `http`, `https` or `mailto` addresses, a copied file is never opened or run, only its folder is shown, and images are previewed only from Omarchy's own image folder. Pins are copies kept in `~/.cache/omarchy-commandbar/clipboard-pins.json`, readable only by you.
- T3 Code threads and limits are read with its own `t3` command, only while a `t3` search is on screen and at most every 10 seconds. The bar never sends a thread anything. `t3 new` hands your prompt to the T3 Code app as a draft, and pull requests open only when they are `https` addresses.
- It writes only to `~/.cache/omarchy-commandbar/` and never changes your Hyprland or Omarchy config files.
- Its hotkey is set in the running Hyprland and removed with the plugin.

## Remove

```sh
omarchy plugin remove io.github.saikomantisu.commandbar
rm -rf ~/.cache/omarchy-commandbar ~/.config/omarchy/extensions/commandbar.json
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
