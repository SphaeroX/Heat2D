# Heat2D – Quick guide

> Version 1.0 (2026-12-03). Deutsch: [`user-guide.md`](user-guide.md). Heat2D simulates **heat conduction**, **convection** (buoyancy-driven flow), **thermal radiation** between surfaces, **sunlight** and **thermostat-controlled heaters** in a 2D cross-section – on the GPU, with numbers checked against benchmarks.

## Start and install

- **In the browser:** open <https://sphaerox.github.io/Heat2D/> in a current Chrome or Edge (desktop or tablet). The install icon in the address bar turns Heat2D into an app; after the first visit it also works **offline**. When a new version is available, a “Reload” notice appears.
- **Windows desktop app:** run the installer (`Heat2D_1.0.0_x64-setup.exe` or `.msi`); WebView2 is installed if missing. The packages are not signed (yet) – Windows SmartScreen shows a warning (“More info → Run anyway”).
- **Requirements:** a WebGPU browser (Chrome/Edge 113+) and a GPU with a current driver for full performance (grids up to 2048 × 2048). **Without WebGPU** Heat2D starts in **CPU mode** automatically (notice at the bottom right, status bar “CPU mode”): the same solver in double precision on a background thread, grids up to 256 × 256 (loaded scenes are reduced to 128 cells per side), **no flow**. Force it with `?backend=cpu`.
- **Build it yourself:** `npm install`, then `npm run dev` and <http://localhost:5173>.

## Build a scene

- Draw rectangles (R), ellipses (E) and polygons (P); select (V) to move, rotate (drag outside the corners) and scale (handles). The simulation keeps running while you edit.
- Assign a **material** to every body – a library of 69 materials with a source for every value – or create your own.
- Role per body: none, **heat source** (power in W per metre of depth, optionally with a **thermostat**), **fixed temperature** or **fan**; initial temperature per body.
- Scene (inspector tab “Scene”): domain size, resolution, depth of the 2D section, background, **boundaries** per side (adiabatic, fixed temperature, heat flux, heat transfer), **flow**, **radiation**, **sun**, display units (°C/K, W/m or W).
- Undo/redo (Ctrl+Z / Ctrl+Y), copy/paste/duplicate, arrow keys move (Shift = ×10). Save and open (Ctrl+S / Ctrl+O, JSON, SI units).

## Measure and evaluate

- **Sensors** (S, press again to change type): thermometer, heat flow through a line, area average, anemometer. Values in the list, in the field and in the **live graph**; CSV export.
- **Energy balance** (supplied, removed and stored power, balance error) and the **accuracy indicator** (good/check/unreliable) from balance error, time step and resolution of the smallest bodies – if it warns, choose “Accurate” or increase the resolution.
- With flow: Ra, Re, Pr, Nu and regime in the measurement panel; thermostats with their control output.

## Display

- Fields temperature, velocity, vorticity; four colour maps (Inferno, Viridis, Cividis, thermal), automatic or fixed range.
- **Isotherms**, **heat-flow arrows**, **tracers** and **streamlines**; zoom (wheel, +/−, Ctrl+0, pinch), pan (H or two fingers).

## Compute

- Start/pause (space), single step (.), reset to t = 0; **time-lapse** ×1 … ×1000 or “max”.
- Modes **Interactive** (fast, ≈ 5 % on benchmarks) and **Accurate** (≈ 1 %).
- **Solve steady state** (Ctrl+Enter): jumps straight to equilibrium (multigrid, typically < 0.1 s) – conduction only (not with flow, radiation, sun or thermostats).
- With flow: **conduction time-lapse** freezes the flow and computes conduction only with large steps (for slow walls).

## Flow, radiation, sun

- **Flow/convection** (WebGPU only): incompressible with Boussinesq buoyancy, boundaries as wall, slip wall, inlet or outlet, fans as a body role. Checked against the lid-driven cavity, the DFG cylinder and de Vahl Davis.
- **Thermal radiation**, grey and diffuse between solids (fluids are transparent); emissivity from the material; domain sides as environment or reflective.
- **Sun** as an angle or from location and time with a daily course; shadows, solar absorptance and transmittance (glass), diffuse reflection.
- **Limits:** no turbulence models (laminar), no specular surfaces, no spectrum, no phase change, no temperature-dependent properties, no axisymmetry.

## Gallery, validation, sharing

- **File → Gallery and validation …:** twelve examples in five categories; **validation** recomputes ISO 10211, de Vahl Davis, Rayleigh–Bénard, the cavity, the DFG cylinder and view factors on your device and shows target, measured value, deviation and verdict.
- **File → Share and export …:** a link that contains the whole scene (nothing is uploaded), an iframe snippet for embedding (e.g. in Moodle), export as PNG with legend, video (WebM), sensor CSV and temperature field (CSV, VTK).

## Scripts and AI

- **Edit → Script console …:** JavaScript with the command API, e.g. `await heat.shape.add({ kind: "rect", width: "2 cm", height: "1 cm" })` or `heat.every(60, fn)` in simulated time. All commands: [`api.md`](api.md) (German). Scripts run sandboxed without access to the page, files or network.
- **File → AI connection (MCP) …:** Claude or another MCP client can operate Heat2D after you choose “Connect and allow”. Setup: [`mcp.md`](mcp.md) (German).

## How reliable are the numbers?

- All computations in SI units; power and energy **per metre of depth** (2D section), shown in W via the configured depth.
- Every solver is checked against analytical solutions, an independent f64 reference solver and published benchmarks (ISO 10211 cases 1/2: largest deviation 0.048 K and 0.039 K with a ±0.1 K tolerance; cavity Re 1000: 0.6 %; de Vahl Davis: ≤ 0.25 % in Accurate mode). The validation gallery shows the values on your device.
- Simulated time and the temperature field are not stored in the scene file (only the scene).

## Keyboard shortcuts (selection)

| Key | Action |
|---|---|
| V, R, E, P, H, Z | select, rectangle, ellipse, polygon, hand, zoom |
| S | sensor (again: change type) |
| Space / . | start/pause / single step |
| Ctrl+Enter | solve steady state |
| Ctrl+Z / Ctrl+Y | undo / redo |
| Ctrl+C / V / X / D | copy / paste / cut / duplicate |
| Del | delete selection |
| Ctrl+S / Ctrl+O | save / open |
| + / − / Ctrl+0 | zoom / fit |
