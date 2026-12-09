# newtab: browser NewTab page (rewrite of `~/homepage`)

Vite + Preact page plus a stdlib Go server. Same features and look as `~/homepage`: clock, 21k gold value, terminal (URL commands, autocomplete, NAS commands), picture styles, shortcuts, side menu with Gold / Services / Tonight. Dropped: yt-dlp routes and extension, the monthly buy checklist.

## What's different
- **No CORS needed.** The Go server proxies `/nas/*` to controlSite (`http://192.168.1.2:8080`), so the page only talks to its own origin. Preview on any port works.
- **Gold API key is out of the bundle and the repo.** `/api/gold` on the Go server calls MetalpriceAPI with `GOLD_API_KEY` and caches it for 9 h in memory. The page also caches it for 9 h in localStorage.
- **Layout** is one CSS grid (`side menu | main`) in `src/app.css`, with no inline styles, fixed pixel widths or `width: 0` boxes. Below 900 px wide the menu stacks above the main column.
- **NAS rule unchanged.** Nothing calls the NAS on a timer. Tonight reuses its last result for 15 min (`tonightCache`). Services fetches only when opened or refreshed. Start/stop always asks first.
- The localStorage keys are the same as before (`selectedImageId`, `goldGrams`, `extraOptionsOpen`, `showTonight`, `tonightCache`), so settings carry over on `localhost:5000`.

## Files
| Path | What |
|---|---|
| `src/App.jsx` | Page grid, style (CSS variables `--main` / `--secondary`) |
| `src/components/` | `Terminal`, `Clock`, `Gold` (value + grams panel), `SideMenu`, `StylePicker`, `ServicesPanel`, `TonightPanel` |
| `src/lib/nasApi.js` | Every controlSite call (through `/nas`) |
| `src/lib/nasCommands.js` | Terminal NAS commands and the Tonight model (pure, tested) |
| `src/lib/commands.js` | URL commands and autocomplete |
| `src/lib/store.js` | localStorage helpers |
| `src/data/*.json` | Commands, shortcuts, picture styles (from `~/homepage/src/Resources`) |
| `server/main.go` | Static server + `/nas` proxy + `/api/gold` |
| `public/images/` | The GIFs (28 MB, gitignored; `npm run images` copies them from `~/homepage`) |

## Develop
```sh
cd /home/cow/Source/automations/NAS/newtab
npm install
npm run images        # once: copy the GIFs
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

## Switch over from `~/homepage` (not done yet: you run these)
1. Put the gold key in a gitignored env file:
   ```sh
   mkdir -p /home/cow/.config/newtab && printf 'GOLD_API_KEY=%s\n' 'PASTE_KEY_HERE' > /home/cow/.config/newtab/newtab.env && chmod 600 /home/cow/.config/newtab/newtab.env
   ```
2. Build:
   ```sh
   cd /home/cow/Source/automations/NAS/newtab && npm run build && npm run server
   ```
3. Point `homepage.service` at the new server (backs up the old unit first):
   ```sh
   sudo cp /etc/systemd/system/homepage.service /etc/systemd/system/homepage.service.bak
   sudo tee /etc/systemd/system/homepage.service >/dev/null <<'EOF'
   [Unit]
   Description=NewTab page server
   After=network.target

   [Service]
   Type=simple
   User=cow
   WorkingDirectory=/home/cow/Source/automations/NAS/newtab
   EnvironmentFile=/home/cow/.config/newtab/newtab.env
   ExecStart=/home/cow/Source/automations/NAS/newtab/.build/newtab-server -addr 127.0.0.1:5000 -dir dist
   Restart=always
   RestartSec=5

   [Install]
   WantedBy=multi-user.target
   EOF
   sudo systemctl daemon-reload && sudo systemctl restart homepage.service && systemctl status homepage.service --no-pager
   ```
   To roll back: `sudo mv /etc/systemd/system/homepage.service.bak /etc/systemd/system/homepage.service && sudo systemctl daemon-reload && sudo systemctl restart homepage.service`
4. After a release, run `npm run build` only. The server reads `dist/` per request, so it needs no restart. Rebuild the binary only when `server/main.go` changes, then restart the service.

The old server listened on all interfaces (`:5000`). The new one listens on `127.0.0.1` only.
