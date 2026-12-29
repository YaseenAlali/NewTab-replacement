# newtab: browser NewTab page (rewrite of `~/homepage`)

Vite + Preact page plus a stdlib Go server. Same features and look as `~/homepage`: clock, 21k gold value, terminal (URL commands, autocomplete, NAS commands), picture styles, shortcuts, side menu with Gold / Services / Tonight. Dropped: yt-dlp routes and extension, the monthly buy checklist.

## What's different
- **No CORS needed.** The Go server proxies `/nas/*` to controlSite (`http://192.168.1.2:8080`), so the page only talks to its own origin. Preview on any port works.
- **Gold API key is out of the bundle and the repo.** `/api/gold` on the Go server calls MetalpriceAPI with `GOLD_API_KEY` and caches it for 9 h in memory. The page also caches it for 9 h in localStorage.
- **Layout** is one CSS grid (`side menu | main`) in `src/app.css`, with no inline styles, fixed pixel widths or `width: 0` boxes. Below 900 px wide the menu stacks above the main column.
- **NAS rule unchanged.** Nothing calls the NAS on a timer. Tonight reuses its last result for 15 min (`tonightCache`). Services fetches only when opened or refreshed. Start/stop always asks first.
- The localStorage keys are the same as before (`selectedImageId`, `goldGrams`, `extraOptionsOpen`, `tonightCache`; the Tonight panel's open/closed state is per tab, not saved), so settings carry over on `localhost:5000`.

## Files
| Path | What |
|---|---|
| `src/App.jsx` | Page grid, style (CSS variables `--main` / `--secondary`) |
| `src/components/` | `Terminal`, `Clock`, `Gold` (value + grams panel), `SideMenu`, `StylePicker`, `ServicesPanel`, `TonightPanel` |
| `src/lib/nasApi.js` | Every controlSite call (through `/nas`) |
| `src/lib/nasCommands.js` | Terminal NAS commands and the Tonight model (pure, tested) |
| `src/lib/noteCommands.js` | Scratchpad commands `note <text>`, `notes`, `note done <n>` (tested) |
| `src/lib/commands.js` | URL commands and autocomplete |
| `src/lib/store.js` | localStorage helpers |
| `src/data/*.json` | Commands, shortcuts, picture styles (from `~/homepage/src/Resources`) |
| `server/main.go` | Static server + `/nas` proxy + `/api/gold` + `/api/notes` (scratchpad in `~/Documents/notes.txt`, `-notes` to change; POSTs must be JSON, so other websites can't write to it) |
| `public/images/` | Backgrounds as looping VP9 `.webm` + still `.webp` posters (~9 MB, gitignored), made by `npm run images` (`scripts/images.sh`, ffmpeg) from the original GIFs in `~/homepage/public/images` (28 MB). Keep those GIFs somewhere if `~/homepage` is ever deleted: `bash scripts/images.sh <dir>` |
| `scripts/images.sh` | GIF → WebM + poster conversion; skips files already up to date |

## Develop
```sh
cd /home/cow/Source/automations/NAS/newtab
npm install
npm run images        # once: convert the GIFs to WebM + posters (needs ffmpeg)
npm test              # vitest: nasCommands + URL commands
npm run dev           # http://localhost:5173, /nas proxied to the NAS by Vite
```
In dev, `/api/gold` is proxied to `127.0.0.1:5000`, so the gold value shows only while a newtab-server is running there.

## Build and preview
```sh
cd /home/cow/Source/automations/NAS/newtab
npm run build && npm run server
GOLD_API_KEY=... ./.build/newtab-server -addr 127.0.0.1:5055 -dir dist
```

## Running as `homepage.service` (live since 2026-12-14)
- Unit: `homepage.service` (repo copy: `homepage.service` in this folder, installed at `/etc/systemd/system/homepage.service`). It runs `/usr/local/bin/newtab-server -addr 127.0.0.1:5000 -dir /home/cow/Source/automations/NAS/newtab/dist` as `cow`, with `GOLD_API_KEY` from `/home/cow/.config/newtab/newtab.env` (mode 600, outside the repo).
- **Why the binary is in `/usr/local/bin`**: SELinux won't let systemd execute a file in your home folder (label `user_home_t`). The service then fails with `status=203/EXEC` and "Permission denied" even though the file is mode 755. Reading `dist/` from the home folder is allowed.
- **Page release**: `npm test && npm run build`. The server reads `dist/` per request, so it needs no restart.
- **Server change** (`server/main.go`): `npm run server`, then:
  ```sh
  sudo install -m 755 -o root -g root /home/cow/Source/automations/NAS/newtab/.build/newtab-server /usr/local/bin/newtab-server && sudo restorecon -v /usr/local/bin/newtab-server && sudo systemctl restart homepage.service
  ```
- **Roll back to `~/homepage`**: `sudo mv /etc/systemd/system/homepage.service.bak /etc/systemd/system/homepage.service && sudo systemctl daemon-reload && sudo systemctl restart homepage.service`

The old server listened on all interfaces (`:5000`). The new one listens on `127.0.0.1` only.
