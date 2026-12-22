# heat2d-mcp

MCP server for [Heat2D](https://github.com/SphaeroX/Heat2D) – an interactive 2D simulator for heat conduction, convection and thermal radiation on the GPU (WebGPU). An AI assistant (Claude Desktop, Claude Code or any MCP client) builds scenes, runs the simulation and reads sensors **in a browser tab you watch live** – nothing to install besides Node.js ≥ 24.

## Set up

Claude Code:

```bash
claude mcp add heat2d -- npx -y heat2d-mcp
```

Claude Desktop (`claude_desktop_config.json`):

```json
{ "mcpServers": { "heat2d": { "command": "npx", "args": ["-y", "heat2d-mcp"] } } }
```

## How it works

1. The assistant calls `heat2d_status`; if no app is connected it calls `heat2d_open`.
2. `heat2d_open` opens Heat2D in your default browser with a one-time pairing link (`#mcp=<port>:<token>`, valid 10 minutes). By default the server delivers the app itself from `http://127.0.0.1:47821/` (bundled in this package – works offline, in every browser, without a browser permission prompt). With `app: "pages"` it opens the published web app <https://sphaerox.github.io/Heat2D/> instead (Chrome/Edge 147+ and Firefox 151+ ask once for access to local devices; Safari is not supported for this way).
3. Heat2D asks: **“An AI assistant wants to control Heat2D”** – _Allow_, _Always allow_ (remembers this server port) or _Deny_. Nothing happens without your click; _File → AI connection (MCP)_ disconnects at any time.
4. The assistant uses the Heat2D tools (`scene_load`, `shape_add`, `sim_runFor`, `sensors_read`, `view_image`, …); every change appears live and can be undone.

The server also teaches the assistant how to work: `guide_read` serves guides (in German) on setting up and checking a simulation, flow and radiation, drawing, comparing cases and reports, plus a reference – as an overview, a whole guide or a single section.

## Settings (environment variables)

| Variable                | Meaning                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `HEAT2D_MCP_PORT`       | port for app + bridge (default 47821; if taken, a free port is used – the pairing link carries it) |
| `HEAT2D_MCP_APP`        | `local` (default), `pages` or an own http(s) address of a Heat2D build                             |
| `HEAT2D_MCP_NO_BROWSER` | `1`: `heat2d_open` does not open a browser and only returns the pairing link                       |
| `HEAT2D_MCP_ORIGINS`    | additional allowed app origins (comma-separated)                                                   |

The server listens on `127.0.0.1` only; log messages go to stderr. Details: [docs/mcp.md](https://github.com/SphaeroX/Heat2D/blob/main/docs/mcp.md).

License: MIT. Bundled third-party code: see `THIRD_PARTY_LICENSES.md`.
