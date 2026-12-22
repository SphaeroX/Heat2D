<div align="center">

<img src="public/icons/icon-192.png" width="96" height="96" alt="Heat2D" />

# Heat2D

**Heat transfer in 2D – interactive, GPU-accelerated and verifiable.**

Conduction · Convection · Thermal radiation · Sun · Thermostats – in the browser and as a Windows app.

[**▶ Launch Heat2D in your browser**](https://sphaerox.github.io/Heat2D/) · [Quick guide](docs/user-guide.en.md) · [Kurzanleitung (DE)](docs/user-guide.md) · [Changelog](CHANGELOG.md)

[![CI](https://github.com/SphaeroX/Heat2D/actions/workflows/ci.yml/badge.svg)](https://github.com/SphaeroX/Heat2D/actions/workflows/ci.yml)
[![Pages](https://github.com/SphaeroX/Heat2D/actions/workflows/pages.yml/badge.svg)](https://sphaerox.github.io/Heat2D/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

![Radiator under a window: convection with streamlines, sensors and energy balance](docs/screens/hero-heizkoerper.png)

</div>

## What is Heat2D?

Heat2D is a heat-transfer sandbox in the spirit of Energy2D, rebuilt from scratch for WebGPU. Draw bodies, assign materials from a library with a source for every value, add heaters, sunlight and fans – and watch temperature and flow evolve while you keep editing. The difference: **every number is verified.** All solvers are tested against analytical solutions, an independent f64 reference solver and published benchmarks, and the app re-runs those benchmarks on your own device at the push of a button.

|                                                                         |                                                            |
| ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| ![Radiation shield](docs/screens/hero-strahlungsschild.png)             | ![Validation gallery](docs/screens/task21-validierung.png) |
| **Thermal radiation:** polished aluminium as a radiation shield         | **Validation** on your own device: target, result, status  |
| ![House in the sun](docs/screens/task17-haus-sonne.png)                 | ![Gallery](docs/screens/task21-galerie.png)                |
| **Sun and thermostat:** house with a daily cycle and controlled heating | **Gallery** with twenty examples                           |

## Features

- **Physics:** heat conduction (explicit, RKL2 super-time-stepping, implicit, "solve steady state" with multigrid-preconditioned CG) · incompressible flow and convection (Boussinesq, conjugate, fans, inlets and outlets) · grey diffuse thermal radiation with view factors · sun position from place and time with shadows and glass · on/off and PI thermostats · air masses with tracer and humidity.
- **Editor:** rectangles, ellipses, polygons and freeform shapes, edited live while the simulation runs · import bodies from SVG files or trace them from images and photos (contour detection, brush, manual tracing) · material library with 69 substances and a source for every value · boundary conditions per side · variants (A, B, C …) of a scene in one project file · undo/redo · mouse, pen and touch · English/German, light/dark theme.
- **Measure:** thermometers, heat-flux lines, area averages, anemometers, hygrometers, volume-flow lines · live graph and CSV · energy and water balance with an accuracy indicator · dimensionless numbers Ra, Re, Pr, Nu.
- **Visualise:** four colour scales, isotherms, heat-flux arrows, tracer, streamlines, vorticity, particles · time-lapse up to ×1000.
- **Share:** link containing the whole scene in the URL fragment (nothing is uploaded) · iframe embedding for learning platforms · export as PNG, video (WebM), CSV and VTK.
- **Automate:** command API with [documentation](docs/api.md) · script console (JavaScript sandbox, tasks in simulated time) · [AI connection via MCP](docs/mcp.md) for Claude Desktop/Code – without installing the app: `claude mcp add heat2d -- npx -y heat2d-mcp` opens Heat2D in your browser, paired after one click on “Allow” (npm package [`heat2d-mcp`](https://www.npmjs.com/package/heat2d-mcp)). Not connected yet? _File → AI connection (MCP)_ offers a ready-to-copy prompt that lets Claude set up the server.
- **Everywhere:** installable PWA (offline after the first visit) · Windows app (Tauri 2) · CPU mode without WebGPU (f64, smaller grids).

## Validated

| Benchmark                    | Quantity                                                       | Result                        |
| ---------------------------- | -------------------------------------------------------------- | ----------------------------- |
| ISO 10211 case 1 / case 2    | temperatures, heat flow (standard tolerance ±0.1 K / ±0.1 W/m) | 0.048 K · 0.039 K · 9.489 W/m |
| de Vahl Davis Ra = 10⁴ … 10⁶ | mean Nusselt number (Hortmann et al.)                          | +0.25 / +0.22 / +0.19 %       |
| Rayleigh-Bénard              | onset of convection at Ra_c = 1707.76                          | 1600 decays, 1800 grows       |
| Lid-driven cavity Re = 1000  | \|ψ\|min (Botella & Peyret)                                    | −0.57 %                       |
| DFG cylinder 2D-2            | Strouhal number, C_D,max (Schäfer & Turek)                     | +0.62 % · −2.08 %             |
| Lock exchange                | front speed (Froude number)                                    | within 2 %                    |
| View factors                 | Hottel's crossed-string rule                                   | < 1 %                         |

"Accurate" mode on the development GPU; the validation gallery (File → Gallery and validation) shows the values on your device. Derivations and sources: [`docs/research/`](docs/research/) (in German).

## Performance

The GPU solver is profiled per phase with timestamp queries. Release 1.7.0 runs the flow solver at about 900 sub-steps/s on a 512² grid and 280 sub-steps/s on 1024² (RTX 4080 Laptop), the first field image appears about 1.3 s after a cold start, and the CPU fallback runs a 256² grid at 60 frames/s – all optimisations bit-identical to the previous results. Details: [`docs/architecture.md`](docs/architecture.md).

## Install

- **Browser:** open <https://sphaerox.github.io/Heat2D/> in Chrome or Edge 113 or later; install it as an app via the install icon in the address bar.
- **Windows:** download the installer `Heat2D_1.10.0_x64-setup.exe` or `.msi` from the [releases](https://github.com/SphaeroX/Heat2D/releases), or build it yourself (`npm run tauri build`, see below). The packages are not signed; SmartScreen shows a warning on first launch. WebView2 is installed if missing.
- **Without WebGPU** Heat2D starts in CPU mode automatically (with a notice in the app).

## Development

Requirements: Node.js ≥ 24 and npm; for the desktop app also Rust (stable) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```bash
npm install
npm run dev            # http://localhost:5173 (force CPU mode: ?backend=cpu)
npm test               # unit and browser tests (WebGPU via Playwright/Chromium)
npm run test:e2e       # end-to-end tests
npm run build          # web app to dist/ (PWA)
npm run build:mcp      # MCP server to dist-mcp/
npm run build:mcp-package  # npm package heat2d-mcp (bundled server + app) to mcp-package/
npm run tauri build    # Windows installer (NSIS/MSI)
npm run test:desktop   # smoke test of the built desktop app
```

Heat2D is developed strictly test-driven. Project documentation is written in German: rules in [`AGENTS.md`](AGENTS.md), architecture in [`docs/architecture.md`](docs/architecture.md), test strategy in [`docs/testing.md`](docs/testing.md), design system in [`docs/design.md`](docs/design.md), scene format in [`docs/scene-format.md`](docs/scene-format.md), development history in [`Roadmap/`](Roadmap/README.md).

**Stack:** TypeScript 6 · Svelte 5 · Vite 8 · WebGPU/WGSL · Vitest + Playwright · Biome · Tauri 2 · MCP TypeScript SDK · Mediabunny.

## License

MIT – see [`LICENSE`](LICENSE). Bundled third-party packages: [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md). Heat2D contains no source code and no example files from Energy2D.
