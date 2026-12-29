# NewTab

A personal browser new-tab page: an animated background, a clock and a terminal-style search box, with side panels for a gold price tracker and a home NAS. It's a Vite + Preact page, served by a small Go server (standard library only).

## Features
- **Terminal.** Type a command to open a site (`youtube`, `google <search>`, `git`, …) with autocomplete. The NAS and scratchpad commands below run here too.
- **Clock** and a row of **shortcuts** to frequently used sites.
- **Picture styles.** Pick a looping background. The page's accent colours follow it. Visitors who prefer reduced motion get a still image.
- **Gold.** The current value of a given number of grams of 21k gold, from MetalpriceAPI. The price is cached for 9 hours.
- **NAS panels**, for a Synology NAS running a small control API:
  - **Services**: status and start/stop for Jellyfin, Sonarr and qBittorrent.
  - **Tonight**: the episodes airing today, as poster cards.
  - Terminal commands: `nas status|start|stop <service>`, `queue`, `pending`, `tonight [all]`.
- **Scratchpad.** `note <text>`, `notes`, `note done <n>`. The notes are kept in a plain text file on the machine.

The page never calls the NAS on a timer or on page load. It only does so when you open a panel, click Refresh or run a command.

## How it works
The Go server (`server/main.go`) serves the built page and:
- proxies `/nas/*` to the NAS control API, so the page only talks to its own origin (no CORS),
- serves `/api/gold`, which keeps the MetalpriceAPI key on the server, out of the page,
- serves `/api/notes` for the scratchpad. POSTs must be JSON, so other websites can't write to it.

| Path | What |
|---|---|
| `src/App.jsx` | Page layout and the current style |
| `src/components/` | `Terminal`, `Clock`, `Gold`, `SideMenu`, `StylePicker`, `ServicesPanel`, `TonightPanel` |
| `src/lib/` | Command parsing and autocomplete, NAS API calls, the Tonight model, scratchpad commands, localStorage helpers |
| `src/data/*.json` | Terminal commands, shortcuts, picture styles |
| `server/main.go` | Static server, NAS proxy, gold and notes endpoints |
| `scripts/images.sh` | Converts background GIFs into looping WebM videos and WebP posters |
| `homepage.service` | Example systemd unit |

## Setup
Requirements: Node, Go, and ffmpeg (for the backgrounds).

```sh
npm install
npm run images -- /path/to/gifs   # make public/images/ from your own GIFs (not in the repo)
npm test
npm run dev                       # http://localhost:5173
```

Build and run:
```sh
npm run build && npm run server
GOLD_API_KEY=your-key ./.build/newtab-server -addr 127.0.0.1:5000 -dir dist
```

Server flags:
- `-addr`: listen address (default `127.0.0.1:5000`).
- `-dir`: built page directory (default `dist`).
- `-nas`: NAS control API URL.
- `-notes`: scratchpad file (default `~/Documents/notes.txt`).

Then set the browser's new-tab page to `http://localhost:5000`.

## Running as a service
`homepage.service` runs the server under systemd, reading `GOLD_API_KEY` from an environment file. The server reads `dist/` on every request, so rebuilding the page needs no restart.

On SELinux systems (Fedora), install the binary in `/usr/local/bin`. systemd can't execute a file in a home folder; it fails with `status=203/EXEC`.
