# Heat2D – Quick guide

> Version 1.0 (2026-12-03). Deutsch: [`user-guide.md`](user-guide.md). Heat2D simulates **heat conduction**, **convection** (buoyancy-driven flow), **thermal radiation** between surfaces, **sunlight** and **thermostat-controlled heaters** in a 2D cross-section – on the GPU, with numbers checked against benchmarks.

## Start and install

- **In the browser:** open <https://sphaerox.github.io/Heat2D/> in a current Chrome or Edge (desktop or tablet). The install icon in the address bar turns Heat2D into an app; after the first visit it also works **offline**. When a new version is available, a “Reload” notice appears.
- **Windows desktop app:** run the installer (`Heat2D_1.1.0_x64-setup.exe` or `.msi`, [Releases](https://github.com/SphaeroX/Heat2D/releases)); WebView2 is installed if missing. The packages are not signed (yet) – Windows SmartScreen shows a warning (“More info → Run anyway”).
- **Requirements:** a WebGPU browser (Chrome/Edge 113+) and a GPU with a current driver for full performance (grids up to 2048 × 2048). **Without WebGPU** Heat2D starts in **CPU mode** automatically (notice at the bottom right, status bar “CPU mode”): the same solver in double precision on a background thread, grids up to 256 × 256 (loaded scenes are reduced to 128 cells per side), **no flow**. Force it with `?backend=cpu`.
- **Build it yourself:** `npm install`, then `npm run dev` and <http://localhost:5173>.

## Build a scene

- Draw rectangles (R), ellipses (E) and polygons (P); select (V) to move and scale (handles). The simulation keeps running while you edit.
- **Rotate:** drag the round handle above the selection (Shift snaps to 15°, a chip shows the angle), press `[` / `]` for 15° (Shift: 1°) or use two fingers on the selected shape. Rotation is about the **pivot** (cross marker, default: the shape's position); Alt-drag it elsewhere – it snaps to the centre, corners and edge midpoints; once moved, it can be dragged directly. Several selected bodies rotate together about the centre of their bounding box. "Edit" offers rotate 90° left/right and flip horizontal/vertical.
- **Lock:** in the inspector under "Lock", lock size, position or rotation individually (padlock: all); Ctrl+L locks the size or unlocks. Locked bodies show a padlock in the field and stay selectable (material and role can change); locked handles and fields are disabled. Scripts and AI tools must pass `force: true` to change a locked body.
- **Freeform shapes** (since Task_23): **Spline** (B) – click sets a corner, drag sets a smooth node, click the start node or press Enter to close; **Freehand** (F) – just draw, the stroke is smoothed and closed (a small loop at the end is trimmed, a stroke crossing itself is rejected). Double-click a polygon or path shape to **edit nodes**: drag nodes and handles (Alt decouples linked handles), double-click an edge to insert a node, Delete removes the selected node; the inspector offers "Edge straight ↔ curved" and "Smooth automatically".
- **Combine bodies:** Shift-click to select several bodies, then use **Union**, **Subtract** (from the bottom-most body) or **Intersect** in the inspector (section "Shape"); the result is a path shape – possibly with holes or several parts – that takes its properties from the top-most (subtract: bottom-most) body. "Split" turns a multi-part path back into separate bodies, "Convert to path" makes rectangles, ellipses and polygons editable node by node. Everything can be undone.
- Limits of path shapes: an **ellipse converted to a path is a Bézier approximation** (four arcs, radius up to 0.027 % larger than the true circle), so a circle over a hole of the same size does not cover it completely – use the same contour for a snug fit (e.g. convert both). Overlapping bodies of the same material already behave thermally like one body without combining.
- Assign a **material** to every body – a library of 69 materials with a source for every value – or create your own.
- Role per body: none, **heat source** (power in W per metre of depth, optionally with a **thermostat**), **fixed temperature** or **fan**; initial temperature per body.
- **Variable sources** (inspector, below the role): heat sources as a **thermistor** – power P·(1 + α(T − T₀)) per cell, α < 0 limits itself (PTC), α > 0 heats itself up (NTC, careful: runs away when P·α ≥ heat loss); heat sources and fixed temperatures with a **schedule** "t=value; …" (seconds, linear in between, optionally periodic; a factor on the power for sources, the temperature for fixed bodies). Limits: the schedule acts per frame as a staircase (≤ 10 s), with a schedule or thermistor "Solve steady state" only works in CPU mode, labels with `{P}` show the nominal power.
- **Gravity** (Scene tab, Flow section): preset Earth/Moon/Mars/0 g or a custom magnitude in m/s², kind **uniform** (direction as an angle, 0° = down, counter-clockwise) or **radial** (constant magnitude towards a centre, a model without 1/r²). It acts only on the buoyancy of the flow; an arrow in the field shows the direction once gravity differs from the default. Limit: obliquely stratified, stable fluids need small time steps – buoyancy is explicit.
- **Containers** (inspector section “Container”): any shape except a fan can be a container – wall made of the shape's material, cavity with a **fill** (e.g. water) and **fill level**; rectangles can also be **open at the top**. The fill level is measured in the shape's frame (it rotates with it, no gravity). “Dissolve” turns wall, fill and empty space into separate shapes (same results). Limits: fills are **at rest** when flow is on (conduction only) unless their material is the chosen **flowing fluid** (Flow section); radiation treats water as transparent; a fill with fixed temperature fixes its cell centres – with a poorly conducting fill (water) half a cell of resistance remains up to the wall; the wall should be at least 10 cells thick (accuracy light).
- **Heat flux sensor:** measures the sum of conduction, heat carried by the flow (relative to the reference temperature) and thermal radiation crossing the line. When flow or radiation contribute, the sensor list shows the parts below; CSV and API contain them too. Limit: direct sunlight is not counted, the graph shows the sum only.
- **Loss through faces** (Scene tab below “Depth”): thin plates and sheets lose heat through front and back (h per face, T∞); the depth is then the part’s thickness. The energy balance shows the item “of which front/back faces”. A hint appears when Bi = h·thickness/2k exceeds 0.1 – then the temperature is not uniform through the thickness and the loss is too large. Limit: one value for the whole scene, not per material.
- **Boundary profile:** a fixed boundary temperature can vary along the side – field “Profile” “s=T; …” (s in m from the bottom or left), linear in between.
- Scene (inspector tab “Scene”): domain size, resolution, depth of the 2D section, background, **boundaries** per side (adiabatic, fixed temperature, heat flux, heat transfer), **flow**, **radiation**, **sun**, display units (°C, K or °F; W/m or W). °F is display only: files, API and computation stay in K; isotherm spacings are in °F when °F is selected.
- Undo/redo (Ctrl+Z / Ctrl+Y), copy/paste/duplicate, arrow keys move (Shift = ×10). Save and open (Ctrl+S / Ctrl+O, JSON, SI units). **Edit → Move/scale everything …** moves and scales all shapes, sensors, field objects, particles and shades in one step (scale in %, reference point domain centre or origin); domain, grid, material properties, powers, rotation angles and particle diameters stay.

## Measure and evaluate

- **Heat brush** (W, flame icon): with the simulation running, press and hold in the field – heats the spot under the pointer with the set power (inspector: radius, power in W/m), Shift cools; also with finger or pen. The energy supplied is its own item in the energy balance; the brush does not change the scene (no undo entries, not in reports or share links).
- **Sensors** (S, press again to change type): thermometer, heat flow through a line, area average, anemometer. Values in the list, in the field and in the **live graph**; CSV export.
- **Energy balance** (supplied, removed and stored power, balance error) and the **accuracy indicator** (good/check/unreliable) from balance error, time step and resolution of the smallest bodies – if it warns, choose “Accurate” or increase the resolution.
- With flow: Ra, Re, Pr, Nu and regime in the measurement panel; thermostats with their control output.

## Display

- Fields temperature, velocity, vorticity; four colour maps (Inferno, Viridis, Cividis, thermal) and **greyscale** (perceptually linear, for print and black and white), automatic or fixed range.
- **Materials** (M, on by default): a rim in the material colour and a pattern per material inside each body; the **Material** view shows bodies filled with their material colour plus a legend (for building the scene). Colour and pattern per material in the inspector under “Appearance” (does not change the physics); PNG and video follow the setting.
- **Isotherms**, **heat-flow arrows**, **tracers** and **streamlines**; zoom (wheel, +/−, Ctrl+0, pinch), pan (H or two fingers).
- **Energy** field: thermal energy density e = ρc_p·(T − T_initial) in kJ/m³ or MJ/m³; the reference is the scene's initial temperature (as in the energy balance), negative values = colder than at the start.
- **Extra views** (display options): **heat flux lines** (tangent to q = −k∇T, in flux direction), **velocity arrows** (full length = largest magnitude), **rulers** along the bottom and left edge, **grid** at the snap grid spacing, **view factors** (lines between radiating surfaces, weight by F ≥ 0.05) and **sun rays** up to the first body (shadow edges). All of them also appear in PNG and video export. Under the pointer the status bar shows e, |u| and |q| next to T.
- Limits: in **CPU mode** only rulers and grid work; energy, heat flux lines, view factors and sun rays are disabled there (hint on the switch), and without flow there are no velocity arrows anyway. Data-dependent views update about 2.5 times per second. Sun rays draw glass like an opaque body.
- **Texts, labels and images:** the **Text** tool (T) places a text with a click; text, size and alignment in the inspector. **Add label** (inspector of a body) attaches a text to the body that follows it when moved; placeholders `{name}`, `{T}` (mean temperature of the body, updated about twice per second) and `{P}` (heater power, the current one with a thermostat). **Insert** (toolbar) adds **images** from a file (PNG, JPEG, SVG), built-in **clipart** and a **graph in the field** (sensor history). Images can be semi-transparent and placed **behind the field**; “Fit as background” covers the whole domain – e.g. a thermal image for comparison (the field then becomes semi-transparent). Everything is saved with the scene and can be undone; the computation does not change. PNG and video export contain texts, labels, images and a **clock** with the simulated time.
- Limits: own images are stored in the file only, not in the share link (the dialog says so); the field graph is not exported; texts are single-line and not translated.

## Compute

- Start/pause (space), single step (.), reset to t = 0; **time-lapse** ×1 … ×1000 or “max”.
- Modes **Interactive** (fast, ≈ 5 % on benchmarks) and **Accurate** (≈ 1 %).
- **Solve steady state** (Ctrl+Enter): jumps straight to equilibrium (multigrid, typically < 0.1 s) – conduction only (not with flow, radiation, sun or thermostats).
- With flow: **conduction time-lapse** freezes the flow and computes conduction only with large steps (for slow walls) – **conduction only, no convection**: the frozen flow carries no heat. The app warns clearly ("no convection", notice with "Switch to “Transient”"); the setting is stored in the browser and also applies to flow scenes opened later.

- **Rewind** (timeline next to the time, paused only): while running, Heat2D keeps roughly the last 60 s of wall-clock time at even intervals and remembers what was computed in between. The slider, the "step back" button, comma (Shift: 10 frames) and ←/→ with nothing selected move **frame by frame** – frames in between are recomputed exactly from the nearest stored point (on very large grids a far jump can take about a second). Hovering the slider shows a **preview image**; field, sensors, balance and the graph cursor show that state. **Continuing from there** (start, single step or an edit) discards the later future – the app tells you once. Memory in the Scene tab under "History memory" (default 256 MiB, CPU mode 64 MiB; "Off" disables it).
- **Editing and history:** changing the scene no longer clears the history; a mark on the slider shows where a new **scene state** begins. Rewinding before it puts the scene of that time back into the editor (undoable) and continues with it. **Video from history** (Share dialog) steps through the stored frames (at most 600) and records them without recomputing.
- **History limits:** a new grid, switching time mode or accuracy mode, reset and loading clear the history. In CPU mode everything except particles is recomputed exactly, in GPU mode only pure heat conduction – with flow, radiation, sun, thermostats, time profiles, the heat brush or particles rewinding snaps to the stored points. Variables inside scripts are not rewound (scheduled tasks are: they fire again after continuing). Continuing is identical for the same frame sequence; with sun, radiation or thermostats the computation depends on the frame sequence and may differ slightly.

## Flow, radiation, sun

- **Flow/convection** (WebGPU only): incompressible with Boussinesq buoyancy, boundaries as wall, slip wall, inlet or outlet, fans as a body role. Checked against the lid-driven cavity, the DFG cylinder and de Vahl Davis.
- **Fans:** arrows in the field show the blow direction. Choose the **outlet** in the inspector ("Outlet": an edge, default = local +x, or an angle in field direction), with "Pick in field" and one click on the edge (ellipse: a boundary point; Shift snaps to 15°) or by **Alt-clicking** an edge of the selected fan. "Reverse" sucks instead of blowing. The fan acts over its whole area (true shape) as a **target velocity, not a flow-rate controller**: the speed reached depends on the time step and on the body's extent in the blow direction – an elongated body blows harder along its length than across it.
- **Thermal radiation**, grey and diffuse between solids (fluids are transparent); emissivity from the material; domain sides as environment or reflective.
- **Sun** as an angle or from location and time with a daily course; shadows, solar absorptance and transmittance (glass), diffuse reflection.
- **Sun shades** (Insert → Cloud or Tree; edit them in the Scene tab, section “Sun shades”): they only attenuate direct sunlight by the transmittance τ (template: cloud 0.3, tree crown 0.4; 0 = opaque) and do not affect conduction, flow or surface radiation. A cloud moves uniformly and re-enters at the opposite edge; it may also lie above the domain. The tree trunk is drawn only. Limits: a moving shade limits the simulated time per frame to “cell size / speed” (time-lapse gets slower) – for daily averages use a resting shade with a mean τ; diffuse reflection and sky scattering ignore shades.
- **Mirrors, heliostats, photovoltaics** (inspector section “Sun” of a shape, material field “s_s” in the material library): a material with a **specular fraction** s_s sends that part of the solar reflection back specularly (angle of incidence = angle of reflection, also repeatedly, e.g. a parabolic trough); the rest scatters diffusely. A **heliostat** orients its mirror surface so the sun hits the target point; tracking is optical only (the shape itself does not rotate), the field shows the current mirror plane and the target. A flat mirror produces a spot about as wide as itself. **Photovoltaics** takes the fraction η of the absorbed sunlight as electric power (status bar “PV … W/m”) and deposits only the rest as heat; the temperature dependence of η is not modelled. Glass stays diffuse (no refraction).
- **Particles** (Insert → Particle or Particle feeder; edit them in the Scene tab, section "Particles"): spheres with diameter and density under gravity, buoyancy and drag (Stokes/Schiller-Naumann) in the scene's fluid; they follow the flow, bounce off solid bodies (restitution per material, default 0.8) and the domain edge and collide with each other (can be switched off). A **feeder** releases particles at a fixed rate along a line; inlet and outlet sides let them leave. Particles with **prescribed motion** (linear or circular, via file or API) can carry a thermometer or anemometer (`sensor.attach`). With the **Heat** switch a particle has a temperature and exchanges heat with the fluid (Ranz-Marshall; heat capacity via file/API, default 800 J/(kg·K)); with a conductivity (file/API) it drifts down temperature gradients (thermophoresis after Talbot, for gases). **Coupling** (Scene tab) returns released heat, impact heat ½m(1−e²)v_n² and drag to the temperature field and the flow; each sphere stands for a layer of its own diameter, the balance shows the posts “particles” and “mechanical work”. Limits: uniform temperature inside the particle (Bi ≪ 1), displaced volume neglected, frictional heating from drag not included, in GPU mode the particle reads the field temperature every 100 ms; particles are not part of the history (rewinding leaves them in place), cannot be dragged in the field and are limited to 5000; without a fluid (solid background) they fly ballistically.
- **Limits:** no turbulence models (laminar), no specular surfaces, no spectrum, no phase change, no temperature-dependent properties, no axisymmetry.

## Gallery, validation, sharing

- **File → Gallery and validation …:** twelve examples in five categories; **validation** recomputes ISO 10211, de Vahl Davis, Rayleigh–Bénard, the cavity, the DFG cylinder and view factors on your device and shows target, measured value, deviation and verdict.
- **Lessons** (tab in the gallery): sequences of example scenes with an explanation per step; **Next**/**Back** in the card at the top left loads the scene of the step (time 0) and sets the matching view, collapsing leaves only title and buttons. Open directly via `?lesson=waermeleitung&step=2`, also embedded (`?embed=1&lesson=…`). Limits: two built-in lessons, no custom lessons yet.
- **File → Share and export …:** a link that contains the whole scene (nothing is uploaded), an iframe snippet for embedding (e.g. in Moodle), export as PNG with legend, video (WebM), sensor CSV and temperature field (CSV, VTK).

## Reports

**File → Create report …** summarises the current simulation as a snapshot: scene and settings, bodies, materials with sources, result image with legend, sensors (current value, mean, min/max, graph), energy balance and accuracy indicator with key figures, assumptions and limits, your own notes, and an appendix with the scene file and sensor CSV. You choose language, paper (A4/Letter), template (short/full), individual sections, your own logo (PNG) and the format **PDF**, **HTML** (single printable file, scene embedded) or **Markdown** (ZIP with images). The preview shows the report before saving. The note “2D section, values per metre of depth” and accuracy warnings always appear. Everything is created locally, offline too; from scripts or AI via the `report.create` command. Limits: images show only the temperature field without overlays; one grid, no grid study; not a standards-compliant verification.

## Scripts and AI

- **Edit → Script console …:** JavaScript with the command API, e.g. `await heat.shape.add({ kind: "rect", width: "2 cm", height: "1 cm" })` or `heat.every(60, fn)` in simulated time. All commands: [`api.md`](api.md) (German). Scripts run sandboxed without access to the page, files or network. The **view** (field, colour map, range, isotherms, overlays, temperature unit) can be read and set with `heat.view.get()` / `heat.view.set({ … })`, e.g. `await heat.view.set({ colormap: "graustufen", range: { min: "20 °C", max: "80 °C" } })`.
- **File → AI connection (MCP) …:** Claude or another MCP client can operate Heat2D after you choose “Connect and allow”. Setup: [`mcp.md`](mcp.md) (German).

## How reliable are the numbers?

- All computations in SI units; power and energy **per metre of depth** (2D section), shown in W via the configured depth.
- Every solver is checked against analytical solutions, an independent f64 reference solver and published benchmarks (ISO 10211 cases 1/2: largest deviation 0.048 K and 0.039 K with a ±0.1 K tolerance; cavity Re 1000: 0.6 %; de Vahl Davis: ≤ 0.25 % in Accurate mode). The validation gallery shows the values on your device.
- Simulated time and the temperature field are not stored in the scene file (only the scene).

## Keyboard shortcuts (selection)

| Key | Action |
|---|---|
| V, R, E, P, H, Z | select, rectangle, ellipse, polygon, hand, zoom |
| B, F | spline, freehand |
| Shift-click | add a body to the selection (combine) |
| [ / ] (Shift: 1°) | rotate the selection by 15° (left / right) |
| Ctrl+L | lock / unlock size |
| S | sensor (again: change type) |
| W | heat brush (press = heat, Shift = cool) |
| Space / . | start/pause / single step |
| Ctrl+Enter | solve steady state |
| Ctrl+Z / Ctrl+Y | undo / redo |
| Ctrl+C / V / X / D | copy / paste / cut / duplicate |
| Del | delete selection |
| Ctrl+S / Ctrl+O | save / open |
| + / − / Ctrl+0 | zoom / fit |
| M | material display on/off |
| , (Shift: 10) / ← → | paused: step back in history / back and forward (nothing selected) |
