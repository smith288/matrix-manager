# Matrix Manager

A web-based controller for LED matrix boards powered by [Pixlet](https://github.com/tidbyt/pixlet). Matrix Manager schedules Tidbyt community apps, renders them to GIFs, and pushes them to one or more displays over the network. A single-page web UI lets you manage boards, configure app targets, preview renders, edit `.star` source files, and sync apps from the [tidbyt/community](https://github.com/tidbyt/community) repository.

Built for Raspberry Pi deployments but runs anywhere Node.js and Pixlet are available.

## Features

- **Multi-board scheduling** — Rotate through enabled app targets on each board independently, with per-target loop times and optional render caching
- **Web dashboard** — Live board status via WebSocket, current-app previews, and scheduler controls
- **Structured config UI** — Parses Pixlet `.star` files to build forms for `config.get()`, `config.str()`, and `config.bool()` parameters (with raw key=value fallback)
- **In-browser preview** — Render any app with current config before saving (`Test in Browser`)
- **Star file editor** — Edit `.star` source in the browser with automatic backup on save
- **GitHub sync** — Compare local apps against `tidbyt/community`, download missing apps, and check for updates
- **Automatic backups** — Timestamped backups of `target.json` before every save (retained 7 days)
- **GIF frame extraction** — Server-side API for animated GIF apps (e.g. TrendGIF) where Pixlet only captures the first frame

## Architecture

```
┌─────────────┐     HTTP/WS      ┌──────────────────┐
│  Web UI     │ ◄──────────────► │  Express Server  │
│ (public/)   │                  │  + WebSocket     │
└─────────────┘                  └────────┬─────────┘
                                          │
                    ┌─────────────────────┼─────────────────────┐
                    ▼                     ▼                     ▼
             ┌────────────┐       ┌────────────┐       ┌────────────┐
             │ Scheduler  │       │   Pixlet   │       │  GitHub    │
             │ (per board)│──────►│   render   │       │  API sync  │
             └─────┬──────┘       └────────────┘       └────────────┘
                   │
                   ▼
             ┌────────────┐
             │ send-image │──────► Flaschen-Taschen matrix board(s)
             └────────────┘
```

For each board, the scheduler cycles through enabled targets assigned to that board. For each target it:

1. Renders the Pixlet app to a GIF (or reuses a cached render)
2. Sends the GIF to the board with `send-image`
3. Waits for the target's loop time, then advances to the next target

Targets can be assigned to multiple boards using a comma-separated board list (e.g. `"Scoreboard,Utilities"`).

## Prerequisites

| Requirement | Notes |
|-------------|-------|
| **Node.js** 18+ | Tested with Node 18+ on Raspberry Pi OS |
| **Pixlet** | [Install Pixlet](https://github.com/tidbyt/pixlet#installation) — CLI used to render `.star` apps to GIF |
| **LED matrix board(s)** | Must accept images via [Flaschen-Taschen](https://github.com/hzeller/flaschen-taschen) protocol (`send-image -h <host>`) |
| **Pixlet apps** | `.star` app directories under `APPS_DIR` (download via GitHub Sync or copy manually) |

> **Raspberry Pi 3 and older:** `pixlet render` may not support some `.star` files that use newer concepts as those platforms have software limitations; use a Pi 4 or newer for best results (for example, unsupported CPU architecture or older system libraries). Matrix Manager can still manage boards and schedules on those devices, but local rendering may fail. Use a Raspberry Pi 4 or newer for reliable `.star` rendering.

The repo includes prebuilt `send-image` and `send-video` binaries for pushing content to Flaschen-Taschen displays. Override the path with `SEND_IMAGE_PATH` if you use a different build.

## Installation

```bash
git clone <your-repo-url> matrix-manager
cd matrix-manager
npm install
```

### Environment variables

Create a `.env` file in the project root (see defaults in `lib/config.js` and `lib/pixlet.js`):

```bash
PORT=3000
PIXLET_PATH=/usr/local/bin/pixlet
SEND_IMAGE_PATH=/home/pi/matrix-manager/send-image
APPS_DIR=/home/pi/matrix-manager/apps
TARGET_JSON=/home/pi/.config/matrix-manager/target.json
TMP_DIR=/home/pi/matrix-manager/tmp
GITHUB_REPO=tidbyt/community
GITHUB_APPS_PATH=apps
```

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | HTTP server port |
| `PIXLET_PATH` | `/usr/local/bin/pixlet` | Path to the Pixlet CLI |
| `SEND_IMAGE_PATH` | `/home/pi/pixletcommunity/send-image` | Path to Flaschen-Taschen send utility |
| `APPS_DIR` | `/home/pi/pixletcommunity/apps` | Directory containing Pixlet app folders |
| `TARGET_JSON` | `~/.config/matrix-manager/target.json` | Local config file (not in git; created from `target.json.example` on first run) |
| `TMP_DIR` | `/home/pi/matrix-manager/tmp` | Rendered GIF cache directory |
| `GITHUB_REPO` | `tidbyt/community` | GitHub repo for app sync |
| `GITHUB_APPS_PATH` | `apps` | Subdirectory within the repo containing apps |
| `GITHUB_CACHE_DIR` | `.cache` | On-disk cache for GitHub API responses |

### Configuration file (`target.json`)

`target.json` is **not** part of the repository. It lives at the path set by `TARGET_JSON` (default: `~/.config/matrix-manager/target.json`). On first start, if that file is missing, Matrix Manager copies `target.json.example` there automatically.

To set up manually:

```bash
mkdir -p ~/.config/matrix-manager
cp target.json.example ~/.config/matrix-manager/target.json
```

Structure:

```json
{
  "looptime": 30,
  "boards": [
    {
      "name": "Scoreboard",
      "host": "scoreboard.local",
      "geo": "128x64"
    }
  ],
  "targets": [
    {
      "board": "Scoreboard",
      "pixlet": "customclock",
      "config": "location={\"lat\":\"\",\"lng\":\"\",\"timezone\":\"America/New_York\"}",
      "enabled": true,
      "looptime": 5,
      "cache_minutes": 0,
      "filename": ""
    }
  ]
}
```

#### Board fields

| Field | Description |
|-------|-------------|
| `name` | Unique display name used in the UI and target assignments |
| `host` | Hostname or IP of the Flaschen-Taschen display |
| `geo` | Display geometry, e.g. `128x64`, `64x32`, `64x64`, `128x32` |

#### Target fields

| Field | Description |
|-------|-------------|
| `board` | Board name, or comma-separated list for multi-board targets |
| `pixlet` | App directory name under `APPS_DIR` |
| `config` | Space-separated `key=value` pairs passed to `pixlet render` |
| `enabled` | When `false`, target is skipped by the scheduler |
| `looptime` | Seconds to display this app before rotating (minimum 3; falls back to global `looptime`) |
| `cache_minutes` | Reuse the last render for this many minutes (0 = always re-render). Useful for API-heavy apps like weather |
| `filename` | Optional suffix for output files when running the same app multiple times with different configs |

Config is saved automatically with timestamped backups in a `backups/` directory next to `target.json`.

## Running

### Development

```bash
npm run dev
```

Uses Node's `--watch` flag to restart on file changes.

### Production

```bash
npm start
```

The server listens on `0.0.0.0` (all interfaces). Open `http://<host>:3000` in a browser.

### systemd service

A unit file is included for running at boot:

```bash
sudo cp matrix-manager.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now matrix-manager
```

The service runs as user `pi` from `/home/pi/matrix-manager`. Adjust paths in the unit file if your install location differs. Environment variables are loaded from `.env` via `dotenv` in `server.js`.

## Web UI

| Tab | Purpose |
|-----|---------|
| **Dashboard** | Overview stats, live board status, current app per board, and live preview images |
| **Apps & Targets** | Add, edit, enable/disable, reorder, and preview scheduled app targets |
| **Boards** | Register matrix boards (name, host, geometry) |
| **Star Editor** | Browse and edit `.star` source files with save/revert |
| **GitHub Sync** | Compare local apps with tidbyt/community; download new apps |
| **Logs** | Scheduler activity log with auto-scroll |

The dashboard connects to `/ws` for real-time updates when boards change apps or the scheduler restarts.

### Config UI modes

When adding or editing a target, the UI parses the selected app's `.star` file and builds a structured form. Toggle **Raw mode** to edit the config string directly (`key1=value1 key2=value2`), which is how values are stored in `target.json` and passed to Pixlet.

## Pixlet apps

Each app lives in `APPS_DIR/<appname>/` and must contain at least one `.star` file. Optional `manifest.yaml` provides metadata shown in the UI.

To add apps:

1. Use **GitHub Sync** in the web UI to download from tidbyt/community
2. Manually copy app folders into `APPS_DIR`
3. Clone or symlink from another Pixlet installation

The `apps/` directory is gitignored — apps are managed locally per deployment.

## API reference

All endpoints are prefixed with `/api`. JSON request/response unless noted.

### Configuration

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/config` | Full configuration object |
| `PUT` | `/config` | Replace entire configuration |

### Boards

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/boards` | List boards |
| `POST` | `/boards` | Create board (`name`, `host`, `geo` required) |
| `PUT` | `/boards/:name` | Update board |
| `DELETE` | `/boards/:name` | Delete board |

### Targets

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/targets` | List targets |
| `POST` | `/targets` | Create target |
| `PUT` | `/targets/:index` | Update target by index |
| `DELETE` | `/targets/:index` | Delete target |
| `POST` | `/targets/reorder` | Reorder targets (`{ "order": [2, 0, 1] }`) |

### Apps

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/apps` | List installed apps |
| `GET` | `/apps/:name/star` | Read `.star` file content |
| `PUT` | `/apps/:name/star` | Write `.star` file (`{ "content": "..." }`) |
| `GET` | `/apps/:name/metadata` | App name, summary, description, author |
| `GET` | `/apps/:name/config-schema` | Parsed config fields for the UI |

### Scheduler

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/status` | Scheduler state per board |
| `GET` | `/logs?since=0` | Log entries from index `since` |
| `POST` | `/restart` | Reload config and restart scheduler |
| `POST` | `/start` | Start scheduler |
| `POST` | `/stop` | Stop scheduler |

### Preview

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/preview?app=&config=` | HTML preview page |
| `GET` | `/preview/image?app=&config=` | Rendered GIF (`image/gif`) |
| `GET` | `/board-preview/:boardName` | Current image on a board |
| `GET` | `/gif-frames?url=` | Extract animated GIF frames as base64 PNGs |

### GitHub

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/github/compare` | Compare local vs remote apps |
| `GET` | `/github/check/:name` | Check single app for updates |
| `POST` | `/github/download/:name` | Download app from GitHub |

### WebSocket

Connect to `ws://<host>:<port>/ws`. Messages are JSON:

```json
{ "type": "board-update", "status": { "running": true, "boards": { ... } } }
```

## Project structure

```
matrix-manager/
├── server.js              # Express + HTTP server entry point
├── routes/api.js          # REST API routes
├── lib/
│   ├── config.js          # Load/save target.json, app file I/O
│   ├── scheduler.js       # Per-board render/send loop
│   ├── pixlet.js          # Pixlet CLI wrapper
│   ├── sender.js          # send-image wrapper
│   ├── github.js          # tidbyt/community sync
│   ├── schemaParser.js    # .star config schema extraction
│   ├── gifFrames.js       # Animated GIF frame extraction
│   └── ws.js              # WebSocket broadcast
├── public/
│   ├── index.html         # Single-page web UI
│   └── app.js             # Frontend logic
├── send-image             # Flaschen-Taschen image sender (binary)
├── send-video             # Flaschen-Taschen video sender (binary)
├── target.json.example    # Example configuration (copy to TARGET_JSON path)
├── .env.example           # Environment variable template
├── matrix-manager.service # systemd unit file
├── apps/                  # Pixlet apps (local, gitignored)
├── tmp/                   # Rendered GIFs (gitignored)
└── .cache/                # GitHub API cache (gitignored)

Runtime config and backups live outside the repo at `~/.config/matrix-manager/` by default (`target.json`, `backups/`).
```

## Troubleshooting

### Scheduler shows errors for a target

Check the **Logs** tab or server console. Common causes:

- Pixlet not installed or wrong `PIXLET_PATH`
- Missing or invalid app in `APPS_DIR`
- Invalid config parameters for the app
- Pixlet render timeout (30 seconds)
- Raspberry Pi 3 or older — `pixlet render` may not support some `.star` files that use newer concepts as those platforms have software limitations; use a Pi 4 or newer for best results.

### Board not updating

- Confirm the board host is reachable from the Pi (`ping scoreboard.local`)
- Verify `SEND_IMAGE_PATH` points to a working `send-image` binary
- Check that the target is **enabled** and assigned to the correct board name
- Ensure geometry (`geo`) matches the physical display

### GitHub sync rate limited

The GitHub API is unauthenticated and rate-limited. Responses are cached for 24 hours on disk in `.cache/`. Wait and retry, or use a GitHub token in a future enhancement.

### Preview works but board does not

Preview renders locally via Pixlet; sending requires network access to the board. Check firewall rules and that Flaschen-Taschen is running on the display host.

### Render cache showing stale data

Set `cache_minutes` to `0` on the target, or restart the scheduler (clears `tmp/`). Cached files are keyed by `{host}_{filename|pixlet}_pixlet.gif`.

## License

ISC
