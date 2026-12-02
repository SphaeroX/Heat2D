# GPU-Technik, Tech-Stack und Software-Architektur für einen Energy2D-Nachfolger (Stand: 2. Dezember 2026)

Hinweise zur Lesart: Alle Punkte unter "Cited Findings" stammen aus in dieser Recherche abgerufenen Quellen (Abrufdatum 2.12.2026). Aussagen aus Hintergrundwissen ohne frische Quelle stehen ausschließlich unter "Inferences" oder "Gaps" und sind dort als solche markiert. Versionsnummern/Datumsangaben sind so wiedergegeben, wie die Quelle sie am Abruftag zeigte.

---

## 1. WebGPU-Status Ende 2026 (Browser, Verbreitung, Limits, WGSL, Schmerzpunkte, WebGL2-Fallback)

### Takeaway
WebGPU inkl. Compute-Shadern ist Ende 2026 in Chrome/Edge (Windows, macOS, ChromeOS, Android 12+, teilweise Linux), Safari 26+ (macOS/iOS/iPadOS) und Firefox (Windows, macOS Apple Silicon) standardmäßig aktiv; rund 83–89 % der Nutzer haben es, auf Windows ca. 88 %. Die Lücken sind Linux (ca. 19 %), Firefox auf Linux/Android und ältere Android-Geräte — ein WebGL2-Fallback ist nur dann nötig, wenn diese Restgruppe zwingend bedient werden muss, und kostet einen zweiten Solver-Pfad (Fragment-Shader-Ping-Pong statt Compute).

### Cited Findings

**Browser-/OS-Support (gpuweb Implementation-Status-Wiki, zuletzt bearbeitet 2.10.2026)**
- Chromium (Chrome, Edge): Windows x86/x64, macOS, ChromeOS seit Version 113 standardmäßig aktiv; Windows ARM64 laut Wiki noch hinter Flag (`chrome://flags/#enable-unsafe-webgpu`). — [gpuweb Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status)
- Chromium Linux: Intel Gen12+ ab Version 144; NVIDIA (Wayland, Treiber ≥ 535.183.01) ab Version 147; andere Hardware nur per Flags (`--enable-unsafe-webgpu --ozone-platform=x11 --use-angle=vulkan --enable-features=Vulkan,VulkanFromANGLE`). — [gpuweb Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status)
- Chromium Android: ARM/Qualcomm/Intel-GPUs ab Android 12 seit Version 121; Imagination-GPUs ab Android 16 seit Version 139; Samsung Xclipse und übrige Geräte "TBD". — [gpuweb Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status)
- Firefox: Windows ab 141; macOS Apple Silicon ab 145 (macOS 26+) bzw. ab 147 (alle macOS-Versionen); Intel-Macs nur Nightly; Linux nur Nightly ("Mozilla expects to ship on Linux in 2026"); Android hinter Flag (`gfx.webgpu.ignore-blocklist`). — [gpuweb Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status)
- Safari: WebGPU standardmäßig aktiv in Safari 26 auf macOS Tahoe 26, iOS 26, iPadOS 26, visionOS 26. — [gpuweb Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status); [web.dev, 25.11.2025](https://web.dev/blog/webgpu-supported-major-browsers)
- caniuse (Abruf 2.12.2026): 86,83 % volle + 1,8 % partielle Unterstützung = 88,63 % globaler Nutzungsanteil; Chrome 113–161 ✓, Edge 113–158 ✓, Safari iOS 26.0–27.2 ✓, Safari Desktop 26.0+ "partial", Chrome for Android 158 ✓, Samsung Internet 24–31 ✓, Firefox for Android ✗. — [caniuse.com/webgpu](https://caniuse.com/webgpu)
- Widerspruch: caniuse führt Firefox Desktop bis Version 164 als "disabled by default", während das gpuweb-Wiki Firefox 141+ (Windows) und 145/147+ (macOS ARM) als ausgeliefert nennt. Vermutlich wertet caniuse wegen fehlender Linux/Intel-Mac-Unterstützung konservativ. — [caniuse.com/webgpu](https://caniuse.com/webgpu); widersprochen von [gpuweb Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status)
- Zum Vergleich: am 24.8.2026 zitierte ein Drittanbieter caniuse mit 83,99 % voll + 2,95 % partiell (also steigender Trend bis Dezember). — [enterno.io](https://enterno.io/en/s/research-webgpu-adoption-browsers-2026)

**Verbreitung laut Web3DSurvey (Abruf 2.12.2026; Seite nennt keinen Erhebungszeitraum)**
- Gesamt: 83,45 % aller Reports liefern einen funktionierenden WebGPU-Adapter; nur 0,09 % davon sind Fallback-(Software-)Adapter. (Suchmaschinen-Snippets derselben Site zeigten 82,89 % bzw. 83,78 % — leichte Schwankung je nach Abrufzeitpunkt.) — [web3dsurvey.com/webgpu](https://web3dsurvey.com/webgpu)
- Nach Plattform: Windows 87,95 %, macOS 90,4 %, iOS 88,83 %, ChromeOS 92,97 %, Android 75,11 %, Linux 18,62 %. — [web3dsurvey.com/webgpu](https://web3dsurvey.com/webgpu)
- Nach Browser: Edge 92,63 %, Chrome/Chromium 83,98 %, Safari 82,94 %, Samsung Internet 73,67 %, Firefox 67,5 %. — [web3dsurvey.com/webgpu](https://web3dsurvey.com/webgpu)
- WebGL-Vergleich: WebGL 98,15 %, WebGL2 98,27 % (Homepage-Werte). — [web3dsurvey.com](https://web3dsurvey.com/)

**Optionale Features (Anteil unter WebGPU-fähigen Browsern, Web3DSurvey)**
- `shader-f16` 93,53 %; `float32-filterable` 92 %; `float32-blendable` 94,32 %; `timestamp-query` 98,93 %; `texture-formats-tier1` 90,48 %; `texture-formats-tier2` 84,29 %; `bgra8unorm-storage` 95,87 %; `subgroups` 69,96 %; `dual-source-blending` 83,24 %; `core-features-and-limits` 99,07 %; `chromium-experimental-read-write-storage-texture` 0 %; `timestamp-query-inside-passes` 0 %. — [web3dsurvey.com/webgpu](https://web3dsurvey.com/webgpu)

**Limits (Verteilung laut Web3DSurvey)**
- `maxTextureDimension2D`: ≥ 8192 bei 100 %, ≥ 16383 bei 99 %. — [web3dsurvey.com/webgpu](https://web3dsurvey.com/webgpu)
- `maxStorageBufferBindingSize`: ≥ 128 MiB bei 100 %, ≥ 256 MiB 98 %, ≥ 1 GiB 92 %, ≥ 2 GiB−1 nur 15 %. — [web3dsurvey.com/webgpu](https://web3dsurvey.com/webgpu)
- `maxBufferSize`: ≥ 256 MiB bei 100 %, ≥ 1 GiB 97 %, ≥ 2 GiB−1 79 %. — [web3dsurvey.com/webgpu](https://web3dsurvey.com/webgpu)
- `maxComputeInvocationsPerWorkgroup`: ≥ 256 bei 100 %, ≥ 768 bei 94 %; `maxComputeWorkgroupStorageSize`: ≥ 16384 bei 100 %, ≥ 32768 bei 99 %. — [web3dsurvey.com/webgpu](https://web3dsurvey.com/webgpu)

**Spec-/Feature-Entwicklung 2025–2026 (Chrome "What's New in WebGPU")**
- Chrome 132: 32-bit-float-Blending (`float32-blendable`); Chrome 133: Compatibility Mode via `featureLevel`; Chrome 139: Feature `core-features-and-limits`, Origin Trial für Compatibility Mode; Chrome 142: "Extended texture format capability support", `primitive_index`; Chrome 143: Texture component swizzle; Chrome 144: WebGPU auf Linux, schnelleres `writeBuffer`/`writeTexture`; Chrome 145: synchrones Buffer-Mapping in Workern (experimentell); Chrome 146: Compatibility Mode auf OpenGL ES 3.1, Transient Attachments; Chrome 147–148: Linux NVIDIA; Chrome 149–150: "Immediates"; Chrome 151–152: Subgroup size control; Chrome 153–154: WGSL `buffer_view`, `swizzle_assignment`; Chrome 155–156 (neueste gelistete): WGSL `fragment_depth`, `texture-compression-unaligned`, Canvas-Farbräume `srgb-linear`/`display-p3-linear`, `shader-f16` auf Linux/NVIDIA. — [developer.chrome.com WebGPU news index](https://developer.chrome.com/docs/web-platform/webgpu/news)
- Read-only und read-write Storage-Texturen sind im Chrome-Index als Feature von Chrome 124 gelistet (experimentell ab 118). — [Chrome 155–156 Post / Index](https://developer.chrome.com/blog/new-in-webgpu-155-156)
- Chrome 155–156: `fragment_depth` wegen Shader-Kompilierfehlern auf Windows vorübergehend auf allen Plattformen deaktiviert; Bindless-Rendering als frühe Preview auf Android/Linux/Windows. — [New in WebGPU 155–156](https://developer.chrome.com/blog/new-in-webgpu-155-156)
- Compatibility Mode (Post vom 25.2.2026): Opt-in via `navigator.gpu.requestAdapter({ featureLevel: "compatibility" })`; erlaubt WebGPU auf älteren APIs wie OpenGL ES 3.1; Start auf Android; ChromeOS (GLES 3.1) und Windows (Direct3D 11) werden "erkundet", sind nicht zugesagt; "slightly restricted subset of the WebGPU spec". — [New in WebGPU 146](https://developer.chrome.com/blog/new-in-webgpu-146)
- WGSL liegt als W3C "Candidate Recommendation Draft" vor (Fassung vom 19.1.2026). — [W3C WGSL CRD 2026-01-19](https://www.w3.org/TR/2026/CRD-WGSL-20260119/)
- wgpu 30 (Juli 2026) fügte 16-bit-Integer-Unterstützung in WGSL hinter Feature-Flag hinzu (Vulkan, Metal, DX12 SM 6.2+). — [wgpu v30.0.0 (SourceForge-Mirror der Release Notes)](https://sourceforge.net/projects/wgpu.mirror/files/v30.0.0/)

**Bekannte Schmerzpunkte**
- Readback: Standardmuster ist ein Staging-Buffer (`MAP_READ | COPY_DST`), in den kopiert und der dann per `await buffer.mapAsync(GPUMapMode.READ)` gemappt wird. — [MDN GPUBuffer.mapAsync](https://developer.mozilla.org/en-US/docs/Web/API/GPUBuffer/mapAsync)
- Die Spec-Diskussion akzeptiert ausdrücklich zusätzliche Latenz durch `mapAsync`-Scheduling. — [gpuweb issue 2646](https://github.com/gpuweb/gpuweb/issues/2646)
- WebKit-Bug: `mapAsync` wartet auf nicht zusammenhängende Command Buffers (längere Promise-Wartezeit); zweiter WebKit-Bug: es sollte nur der benötigte Bereich gemappt werden (1 GB mappen, um 16 Byte zu lesen, schiebt 1 GB zwischen Prozessen). — [WebKit 272804](https://bugs.webkit.org/show_bug.cgi?id=272804); [WebKit 273028](https://bugs.webkit.org/show_bug.cgi?id=273028)
- Offener Firefox-Bug zu inkorrektem Inhalt read-gemappter Buffer unter bestimmten Submit-Reihenfolgen. — [Mozilla Bug 1994733](https://bugzilla.mozilla.org/show_bug.cgi?id=1994733)
- Device Loss: `device.lost` löst u. a. bei Out-of-Memory, Treiber-Reset oder `destroy()` aus; danach darf nichts mehr an das Device submitted werden, alle Device-Ressourcen müssen nach Neuanforderung neu erzeugt werden. — [luma.gl GPU cookbook](https://luma.gl/docs/api-guide/gpu/cookbook)
- Three.js-Nutzer berichten, dass einzelne WebGPU-Beispiele in Firefox nicht laufen (Implementierungsunterschiede). — [three.js forum](https://discourse.threejs.org/t/some-threejs-webgpu-examples-run-fine-on-firefox-but-others-dont/77110/1)

**WebGL2 als Fallback**
- Three.js `WebGPURenderer` nutzt WebGPU und fällt automatisch auf ein WebGL2-Backend zurück; TSL kompiliert nach WGSL und GLSL — Compute-Shader sind im WebGL-Fallback aber nicht bzw. nicht vollständig verfügbar. — [three.js Manual WebGPURenderer](https://threejs.org/manual/en/webgpurenderer); [three.js forum: TSL and webgl2 vs webgpu](https://discourse.threejs.org/t/tsl-and-webgl2-vs-webgpu/87974)
- Das experimentelle "WebGL 2.0 Compute" wurde zugunsten von WebGPU eingestellt ("WebGPU will be the path forward for compute shaders on the web"). — [Khronos WebGL 2.0 Compute](https://registry.khronos.org/webgl/specs/latest/2.0-compute/)
- TypeGPUs experimenteller WebGL-Fallback deckt Compute nicht ab. — [TypeGPU 0.12 Blog](https://docs.swmansion.com/TypeGPU/blog/typegpu-012/)

### Inferences
- Für die Primärzielgruppe (Windows 11, Chrome/Edge/Firefox) ist WebGPU mit Compute faktisch vorausgesetzt nutzbar (Windows ca. 88 % laut Web3DSurvey; der Rest sind vermutlich alte GPUs/Blocklists/alte Browser). iPads mit iPadOS 26+ und Android-12+-Tablets sind ebenfalls abgedeckt.
- Feldgrößen sind kein Engpass: 8192² Texturen sind garantiert, 16384² bei 99 %. Ein 4096²-Feld als `r32float` belegt 64 MiB pro Feld — die Zahl der Felder (T, u, v, p, Material …) und Ping-Pong-Kopien bestimmt den VRAM-Bedarf, nicht das API-Limit.
- Kein f64 in WGSL (Hintergrundwissen, nicht frisch verifiziert: WGSL kennt nur `f32`, optional `f16`, `i32`, `u32`, `bool`). Konsequenz: Der GPU-Solver rechnet in f32; ein CPU-f64-Referenzpfad ist für Validierung sinnvoll (siehe Abschnitt 4).
- `shader-f16` (93,5 %) und `float32-filterable` (92 %) sind verbreitet genug als optionale Optimierung, aber nicht als harte Voraussetzung — beide brauchen einen Codepfad ohne das Feature (z. B. manuelle bilineare Interpolation im Shader bei semi-Lagrange-Advektion).
- Read-write-Storage-Texturen: Core-WebGPU erlaubt read-write nur für wenige Formate (Hintergrundwissen: `r32float`, `r32sint`, `r32uint`); für mehrkanalige Felder ist das klassische Ping-Pong (lesen aus Textur A, schreiben in B) oder die Nutzung von Storage-Buffern der portable Weg. `texture-formats-tier2` (84 %) erweitert das, ist aber nicht universell.
- WebGL2-Fallback-Kosten: zweite Shader-Sprache (GLSL ES 3.0), keine Compute-Shader, keine Storage-Buffer, Reduktionen/Histogramme nur über Render-Pässe, `EXT_color_buffer_float` nötig. Bei ca. 98 % WebGL2 vs. 83–89 % WebGPU bringt der Fallback 10–15 Prozentpunkte Reichweite (v. a. Linux, Firefox-Rest, alte Androids). Pragmatische Alternative: CPU/WASM-Fallback mit kleinerem Gitter statt eines zweiten GPU-Pfads.
- Compatibility Mode ist für dieses Projekt kaum relevant: Er zielt auf GLES-3.1-Android-Geräte; D3D11-Windows ist nur "in Erkundung".

### Gaps
- Kein Erhebungszeitraum auf Web3DSurvey ausgewiesen; die Stichprobe (Besucher teilnehmender 3D-Websites) ist nicht repräsentativ für Schul-/Hochschul-PCs.
- Ob Firefox WebGPU auf Linux bis Dezember 2026 in Stable ausgeliefert hat, ließ sich nicht bestätigen (Wiki-Stand 2.10.2026: nur Nightly).
- Exakte Core-Default-Limits (z. B. `maxStorageBuffersPerShaderStage`, `maxComputeWorkgroupSizeX`) wurden nicht frisch aus der Spec abgerufen; siehe [W3C WebGPU](https://www.w3.org/TR/webgpu/).
- Status der read-write-Storage-Texture-Formate je Tier wurde nicht aus Primärquelle verifiziert.
- Keine belastbaren Zahlen zur typischen `mapAsync`-Latenz (in Frames) je Browser gefunden.

---

## 2. Native GPU-Optionen (wgpu, Dawn, Vulkan/DirectX, CUDA/OpenCL, Metal) und "Rust+wgpu einmal schreiben, nativ und im Browser ausliefern"

### Takeaway
wgpu (Rust) ist Ende 2026 bei Version 30.0.2 mit Quartals-Major-Releases, Backends Vulkan/Metal/DX12/GLES/WebGPU und denselben WGSL-Shadern nativ wie im Web; Rerun und egui/eframe belegen, dass "ein Rust-Codebase → nativ + WASM" produktiv funktioniert, mit den bekannten Kosten: Breaking Changes pro Major-Release, keine Threads in WASM ohne Zusatzaufwand, kein Compute im WebGL2-Backend. Dawn (C++) ist der Weg von Figma; CUDA/OpenCL sind für ein einfach zu verteilendes Endnutzer-Tool wegen Vendor-Lock-in bzw. fehlender Web-Story nicht erste Wahl.

### Cited Findings
- wgpu-Releases: v28.0.0 (18.12.[2025]), v29.0.0 (19.3.2026), v30.0.0 (1.7.2026), v30.0.1 (22.8.), v30.0.2 (12.11.2026, "Latest"). — [gfx-rs/wgpu releases](https://github.com/gfx-rs/wgpu/releases)
- wgpu v30: Surface-Farbraumwahl für HDR/Wide-Gamut (DX12: scRGB und PQ; Metal: die meisten Farbräume; WebGPU: sRGB, extended sRGB, Display P3; GLES nur sRGB), neues Crate `naga-types`, 16-bit-Integer in WGSL, Instanz-Flag `STRICT_WEBGPU_COMPLIANCE`. Breaking: Vertex-Buffer-Slots optional (`Some(...)`), Integer-Shader-I/O braucht explizit `@interpolate(flat)`. — [gfx-rs/wgpu releases](https://github.com/gfx-rs/wgpu/releases)
- wgpu v29: `get_current_texture` liefert Enum `CurrentSurfaceTexture`, D3D12 Agility SDK, MSRV 1.87, mehrere Breaking Changes (u. a. `SurfaceError` entfernt, `WriteOnly<[u8]>` für gemappte Schreibpuffer). — [gfx-rs/wgpu releases](https://github.com/gfx-rs/wgpu/releases)
- wgpu v28: Mesh-Shader, `enumerate_adapters` async und auch auf WebGPU verfügbar, Vulkan-Allocator-Wechsel auf `gpu-allocator`. — [gfx-rs/wgpu releases](https://github.com/gfx-rs/wgpu/releases)
- Fixes in 30.0.1/30.0.2 betreffen u. a. WebGPU-Backend (`requestAdapter()`-Fehler-Panic, premultiplied alpha), Use-after-free bei gemappten Buffern nach Device Loss, Vulkan-Fence-Validierung. — [gfx-rs/wgpu releases](https://github.com/gfx-rs/wgpu/releases)
- wgpus `Limits::downlevel_webgl2_defaults()` ist für WebGL2 im Browser gedacht; diese Limits schließen Compute-Shader aus (ggez musste deshalb Limits backend-abhängig setzen). — [wgpu limits.rs](https://wgpu.rs/doc/src/wgpu_types/limits.rs.html); [ggez PR 1249](https://www.github.com/ggez/ggez/pull/1249)
- Rerun: Viewer-GUI mit egui, `eframe` für nativ und Web; die Renderer-Abstraktion über wgpu erlaubt "the same graphics code for native as for web"; Web-Viewer besteht aus dünner .html, .wasm-Blob und generierter .js-Brücke; "Threading support in Wasm is nascent" — es dürfen in wasm32 keine Threads gespawnt werden. — [rerun ARCHITECTURE.md](https://github.com/rerun-io/rerun/blob/main/ARCHITECTURE.md)
- egui/eframe: 0.34.1 (27.3.2026) aktivierte den WebGL-Fallback im wgpu-Backend von eframe; 0.34.3 behob zufällige Hänger durch besseres `wgpu::Surface`-Lifecycle-Handling. — [emilk/egui releases](https://github.com/emilk/egui/releases)
- Figma: C++-Renderer wird nach WebAssembly (Browser) und nativ x64/arm64 (Server-Rendering, Tests, Debugging) kompiliert; beim WebGPU-Umstieg musste WebGL-Kompatibilität erhalten bleiben; die bestehende Abstraktionsschicht war eng an WebGL angelehnt und musste neu entworfen werden. — [Figma Blog: Figma rendering: Powered by WebGPU](https://www.figma.com/blog/figma-rendering-powered-by-webgpu/)
- Figma nutzt nativ Dawn (WebGPU → Metal/Vulkan/D3D) und Compute-Shader u. a. für Blur (Sekundärzusammenfassung). — [sysdesign-wiki Zusammenfassung](https://sysdesign-wiki.pages.dev/sources/2026-04-21-figma-rendering-powered-by-webgpu/)
- Dawn: Chrome meldet in jedem Release "Dawn updates"; Dawn-eigene End-to-End-Tests laufen u. a. auf Windows/WARP. — [Chrome WebGPU news](https://developer.chrome.com/docs/web-platform/webgpu/news); [Dawn commit: Enable Win/Debug/WARP dawn_end2end_tests](https://dawn.googlesource.com/dawn/+/54b5a7cb2e6bd04bfce81216f0daec5c9cdcc22e)
- OpenCL als portabler Compute-Weg: FluidX3D läuft "on all GPUs and CPUs via OpenCL" (Nvidia, AMD, Intel …); Lizenz "Free for non-commercial use". — [FluidX3D](https://github.com/ProjectPhysX/FluidX3D)
- CUDA-basierte Frameworks: NVIDIA Warp unterstützt x86-CPUs und CUDA-GPUs; GPU-Support erfordert CUDA-fähige NVIDIA-GPU (min. GTX 9xx). — [NVIDIA Warp README](https://raw.githubusercontent.com/NVIDIA/warp/main/README.md)

### Inferences
- "Write once in Rust+wgpu" funktioniert in der Praxis, wenn (a) die Solver-Logik in WGSL liegt (identisch auf allen Zielen), (b) plattformspezifisches (Datei-I/O, Threads, Zeit) hinter `cfg(target_arch = "wasm32")` gekapselt wird und (c) man wgpu-Upgrades (alle ca. 3 Monate breaking) einplant. Das Risiko liegt weniger in der GPU-Schicht als in der UI-Schicht (siehe Abschnitt 5).
- Nativ bietet wgpu gegenüber Browser-WebGPU: synchrones Polling/Readback (`device.poll`), native-only Features (z. B. f64 in Shadern auf manchen Backends, Push Constants, größere Limits), Headless-Betrieb ohne Browser für CLI/Batch und Tests. Das ist der Hauptnutzen eines nativen Ziels für ein Simulationstool (Hintergrundwissen, nicht frisch verifiziert).
- Vulkan/DirectX direkt bringen für 2D-Stencil-Codes keinen relevanten Leistungsvorteil gegenüber wgpu/Dawn, vervielfachen aber den Portierungsaufwand; Metal allein wäre nur für Apple-only sinnvoll.
- CUDA scheidet für "einfach verteilbar, läuft überall" aus (nur NVIDIA; Intel-/AMD-iGPUs in Schul-Laptops wären ausgeschlossen). OpenCL ist auf Desktop-GPUs breit verfügbar, hat aber keine Browser-/Tablet-Story und auf macOS ist es deprecated (Hintergrundwissen).
- Eine C++/Dawn-Lösung (Figma-Weg, Emscripten) ist gleichwertig machbar, hat aber ein schwächeres Paket-/Build-Ökosystem als Rust/cargo für einen Einzelentwickler auf Windows.

### Gaps
- Keine frischen, belastbaren Zahlen zu WASM-Binärgröße und Startzeit einer wgpu+egui-App gefunden (Rerun nennt nur "ein .wasm-Blob"). Erfahrungswert (unverifiziert): mehrere MB komprimiert; muss per Prototyp gemessen werden.
- Aktuelle Backend-Tabelle von wgpu 30 (insb. Status GLES/WebGL2 und ob D3D11 noch existiert) nicht aus Primärquelle abgerufen; Reruns ARCHITECTURE.md nennt noch D3D11 und ist vermutlich veraltet.
- Dawn-Versionierung/Paketierung für Dritte (vcpkg, Prebuilts) nicht recherchiert.

---

## 3. Höherwertige GPU-Compute-Frameworks und ihre Eignung für eine Endnutzer-App

### Takeaway
Für eine auslieferbare interaktive App sind 2026 vor allem direktes WGSL (über wgpu oder die Browser-API), TypeGPU (TypeScript→WGSL, MIT, noch pre-1.0) und Three.js TSL (Compute nur mit WebGPU-Backend) realistisch; Taichi ist im Wartungsmodus, NVIDIA Warp ist CUDA/CPU-only und Python-gebunden, CubeCL ist aktiv, aber jung und ML-getrieben. Diese Frameworks eignen sich eher als Prototyping-/Referenzwerkzeuge denn als Fundament des Produkts.

### Cited Findings
- Taichi: In GitHub-Diskussion #8506 wird (unter Berufung auf einen Maintainer-Kommentar) berichtet, Taichi sei nur noch im "maintenance/bugfix mode"; ein Maintainer entgegnet, das Entwicklungstempo habe sich "moderated", das Projekt sei "still very much alive and maintained", Fokus liege auf einem kommerziellen GenAI-Produkt. — [taichi-dev/taichi Discussion 8506](https://github.com/taichi-dev/taichi/discussions/8506)
- NVIDIA Warp: Lizenz Apache 2.0 (Wechsel von der früheren NVIDIA-Lizenz, berichtet von heise); kompiliert Python-Funktionen zu Kernels für x86-CPU und CUDA-GPU. — [heise](https://heise.de/-10381872); [Warp README](https://raw.githubusercontent.com/NVIDIA/warp/main/README.md)
- Burn/CubeCL: Burn 0.20 erschien am 15.1.2026 und führte "CubeK" (Multi-Plattform-Kernels in CubeCL) ein; CubeCL unterstützt CUDA, ROCm HIP, Metal, WebGPU (via wgpu/WGSL), Vulkan (SPIR-V) und CPU-SIMD; `burn-cubecl` 0.21.0 vom 7.5.2026; `cubecl` 0.10 stabil, 0.11 im Pre-Release. — [Phoronix](https://phoronix.com/news/burn-0.20-released); [docs.rs burn-cubecl](https://docs.rs/crate/burn-cubecl/latest); [docs.rs cubecl](https://docs.rs/crate/cubecl/latest); [tracel-ai/cubecl](https://github.com/tracel-ai/cubecl)
- TypeGPU (Software Mansion, MIT): aktuelle Linie 0.12 (laut Tutorial am 12.8.2026 erschienen), weiterhin pre-1.0, Minor-Versionen haben deprecated APIs entfernt; Shader werden als TypeScript-Funktionen mit `'use gpu'`-Direktive geschrieben und per Build-Plugin `unplugin-typegpu` nach WGSL transformiert; Compute-Pipelines (`createGuardedComputePipeline`, `dispatchThreads()`); experimenteller WebGL-Fallback ohne Compute. — [TypeGPU 0.12 Blog](https://docs.swmansion.com/TypeGPU/blog/typegpu-012/); [OpenReplay-Tutorial](https://blog.openreplay.com/gpu-shaders-typescript-typegpu/); [TypeGPU README](https://cdn.jsdelivr.net/gh/software-mansion/typegpu@main/README.md)
- Three.js: `WebGPURenderer` mit WebGPU-Backend und WebGL2-Fallback; laut Manual bleibt `WebGLRenderer` gepflegt und empfohlen für reine WebGL2-Apps; TSL→WGSL/GLSL; Compute nur eingeschränkt/nicht im Fallback; Community rät, Three.js-Versionen zu pinnen, weil sich API-Oberflächen zwischen Releases ändern. — [three.js Manual](https://threejs.org/manual/en/webgpurenderer); [three.js forum](https://discourse.threejs.org/t/tsl-and-webgl2-vs-webgpu/87974)
- Slang: seit der Khronos-Slang-Initiative unter offener Khronos-Governance (Compiler von NVIDIA beigesteuert); ein SIGGRAPH-2026-Foliensatz führt WGSL neben GLSL, HLSL, MSL, CUDA als Ziel; Khronos-Shader-Umfrage Juli 2026 (404 Antworten): GLSL 60 %, HLSL und Slang in der Spitzengruppe. — [Khronos News](https://www.khronos.org/news/permalink/khronos-group-launches-slang-initiative-hosting-open-source-compiler-contributed-by-nvidia); [SlangLab Slides 2026](https://developer.download.nvidia.com/ProGraphics/nvpro-samples/SlangLab/Slides-2026.pdf); [Khronos Real-Time Shading BoF SIGGRAPH 2026](https://www.khronos.org/developers/linkto/real-time-shading-bof-sigg26)
- WESL (Community-Erweiterung von WGSL um Module/Imports) wurde im Februar 2026 auf dem Shader Languages Symposium vorgestellt; Ziele 2026: Tests, Doku, IDE-Tools. — [Khronos: WESL talk](https://www.khronos.org/developers/linkto/wesl-a-pioneer-language-for-webgpu)
- FluidX3D (OpenCL, C++): nur "free for non-commercial use" — als Bibliothek/Codebasis für ein eigenes Produkt lizenzrechtlich ungeeignet, als Benchmark-Referenz wertvoll. — [FluidX3D](https://github.com/ProjectPhysX/FluidX3D)

### Inferences
- Einordnung "produktionsreif für eine ausgelieferte interaktive App": (1) rohes WGSL + wgpu bzw. Browser-WebGPU — ja; (2) Three.js/TSL — ja für Rendering, Compute nur WebGPU; (3) TypeGPU — nutzbar, aber API-Bruchrisiko pre-1.0; (4) CubeCL — technisch möglich (Rust-Kernels → WGSL/CUDA/CPU), aber ML-zentriert, 0.x; (5) Taichi/taichi.js, Warp — Forschung/Prototyping, nicht als Laufzeit einer verteilbaren Desktop-/Web-App (Python-Runtime bzw. CUDA-Bindung, Wartungsstatus).
- Für 2D-Stencil-Solver ist die Shader-Komplexität gering (wenige hundert Zeilen WGSL je Operator); der Abstraktionsgewinn höherer Frameworks ist klein, das Abhängigkeitsrisiko dagegen real. Ein dünner eigener "Pass-Graph" (Liste von Compute-/Render-Pässen mit Ping-Pong-Ressourcen) reicht.
- Slang oder WESL werden interessant, wenn Shader-Code modularisiert oder zusätzlich nach HLSL/MSL/CUDA exportiert werden soll; für WGSL-only ist beides optional.
- Taichi/Warp/NumPy eignen sich gut für den unabhängigen Referenzlöser bzw. zum schnellen Ausprobieren numerischer Schemata, bevor sie in WGSL portiert werden.

### Gaps
- rust-gpu: kein aktueller Statusbeleg 2026 gefunden.
- taichi.js: kein aktueller Statusbeleg gefunden.
- Babylon.js Compute Shaders, regl/luma.gl, wgpu-py, Bevy: in dieser Recherche nicht frisch belegt. Hintergrundwissen (unverifiziert): Babylon.js bietet eine `ComputeShader`-Klasse nur unter WebGPU; regl ist WebGL1-zentriert und kaum noch gepflegt; luma.gl v9 hat ein WebGPU-Backend; wgpu-py bindet wgpu-native an Python (gut für Skripte/Referenz, nicht für Endnutzer-Distribution); Bevy ist eine Game-Engine mit wgpu-Renderer — für ein Editor-Tool mit Formularen/Graphen überdimensioniert und UI-seitig schwächer als egui/Web.
- Genaues Releasedatum von TypeGPU 0.12 nur aus Sekundärquelle.

---

## 4. CPU-Fallback und Referenzpfad (WASM SIMD + Threads, Rust rayon nativ, CPU-f64-Referenz)

### Takeaway
Ein CPU-Pfad ist als Fallback (kein WebGPU) und vor allem als deterministische f64-Referenz zur Validierung des f32-GPU-Solvers wertvoll; im Browser erfordert Multithreading Cross-Origin-Isolation (COOP/COEP), was Hosting und Einbettung (iframe/LMS) einschränkt. Größenordnung laut FluidX3D-Benchmarks: Desktop-GPUs sind ca. 10–20× schneller als Desktop-CPUs, integrierte GPUs liegen etwa gleichauf mit schnellen Desktop-CPUs.

### Cited Findings
- WebAssembly-Threads brauchen `SharedArrayBuffer`, der nur in cross-origin-isolierten Seiten verfügbar ist (Opt-in über COOP- und COEP-Header). — [web.dev: WebAssembly threads](https://web.dev/articles/webassembly-threads); [web.dev: Cross-origin isolation guide](https://web.dev/articles/cross-origin-isolation-guide)
- `wasm-bindgen-rayon` (aktuell 1.3.0) bringt Rayon ins Web (wasm-bindgen + Web Workers + SharedArrayBuffer); Initialisierung über `initThreadPool(navigator.hardwareConcurrency)`; erfordert `--target web`; Demo-Benchmark Mandelbrot: 273 ms single-threaded vs. 87 ms mit allen Threads. — [wasm-bindgen-rayon (docs.rs)](https://docs.rs/crate/wasm-bindgen-rayon/latest); [RReverser/wasm-bindgen-rayon](https://www.github.com/RReverser/wasm-bindgen-rayon)
- GitHub Pages erlaubt keine eigenen Response-Header (COOP/COEP nicht setzbar); Workaround `coi-serviceworker` emuliert die Header per Service Worker und lädt die Seite beim ersten Besuch neu; die Community bezeichnet solche Workarounds als "hacky". — [GitHub Community Discussion 13309](https://github.com/orgs/community/discussions/13309); [coi-serviceworker](https://www.github.com/gzuidhof/coi-serviceworker)
- Rerun vermeidet in wasm32 das Spawnen von Threads ("Threading support in Wasm is nascent"). — [rerun ARCHITECTURE.md](https://github.com/rerun-io/rerun/blob/main/ARCHITECTURE.md)
- CPU-vs-GPU-Größenordnung (FluidX3D, D3Q19-LBM, FP32, MLUPs/s): RTX 5090 9522; RTX 4090 5624; RTX 3090 5418; RX 7900 XTX 3665; Arc B580 2549; iGPU Arc 140V 636; iGPU Radeon 780M 443; iGPU Iris Xe (i7-1265U) 342; iGPU UHD 770 342; CPU Core i7-13700K 504; Core i9-14900K 443; Ryzen 7 7800X3D 296 (CPU-Werte teils vor v3.9-CPU-Optimierungen). — [FluidX3D README](https://github.com/ProjectPhysX/FluidX3D)
- Ein JS-vs-WebGPU-Benchmark fand WebGPU ca. 2× schneller für Matrixmultiplikation/Bildverarbeitung, aber kaum Unterschied bei einfachem Partikel-Update. — [DEV Community](https://dev.to/sylwia-lask/why-are-we-still-doing-gpu-work-in-javascript-live-webgpu-benchmark-demo-4j6i)

### Inferences
- Stencil-Codes sind speicherbandbreitenlimitiert (FluidX3D weist deshalb "Roofline-Effizienz" aus). Daraus: diskrete GPU ≈ 10–20× Desktop-CPU (alle Kerne, OpenCL-vektorisiert); iGPU ≈ 0,7–1,3× Desktop-CPU. WASM (ohne Threads, 128-bit-SIMD) dürfte nochmals deutlich unter nativer Multi-Core-Leistung liegen — der CPU-Fallback im Browser taugt für kleine Gitter (Größenordnung Energy2D, ca. 100×100 bis 256×256), nicht für die "viel mehr Performance"-Ziele.
- Wert eines CPU-f64-Referenzlösers: (a) Regressionstests gegen analytische Lösungen ohne GPU in CI; (b) Quantifizierung des f32-Fehlers (z. B. Energiebilanz-Drift, kleine Temperaturdifferenzen bei großen Absolutwerten in Kelvin); (c) deterministische "Golden"-Ergebnisse; (d) Headless/Batch auf Servern ohne GPU. In Rust lässt sich derselbe Solver generisch über `f32`/`f64` schreiben und nativ mit rayon parallelisieren.
- Cross-Origin-Isolation kollidiert mit Einbettung: Eine per iframe in ein LMS eingebettete App ist nur isoliert, wenn auch die einbettende Seite mitspielt (COEP/`credentialless`, `allow="cross-origin-isolated"`; Hintergrundwissen). Empfehlung daraus: Browser-CPU-Fallback single-threaded (ggf. im Web Worker) auslegen, Threads nur als optionale Beschleunigung.
- WASM-SIMD (128 bit, fixed-width) ist in allen aktuellen Browsern verfügbar (Hintergrundwissen, nicht frisch verifiziert).

### Gaps
- Keine gemessenen Zahlen für 2D-Wärmeleitungs-/Navier-Stokes-Stencils in WASM-SIMD vs. WebGPU gefunden; eigener Mikro-Benchmark nötig.
- FluidX3D-Zahlen sind 3D-LBM über OpenCL — als Verhältniswerte brauchbar, nicht als absolute Prognose für WGSL-2D-Solver.
- Status WebAssembly-Features 2026 (relaxed SIMD, Memory64, Threads in Safari) nicht frisch geprüft.

---

## 5. App-Shell und UI (PWA, Tauri 2, Electron, native Rust-UI, Qt, Flutter, .NET) sowie Frontend-Frameworks

### Takeaway
Für einen canvas-lastigen Editor mit Property-Panels, Graphen und Timeline sind zwei Wege belegt: Web-UI (HTML/TS-Framework + WebGPU-Canvas; als PWA und/oder in Tauri verpackt) und Rust-nativ mit egui/eframe (Rerun-Modell, läuft nativ und als WASM). Tauri 2 (2.12.x) liefert auf Windows 11 über das vorinstallierte, selbstaktualisierende WebView2 ein aktuelles Chromium und damit WebGPU bei ca. 1–12 MB Installer; auf Linux (WebKitGTK) ist WebGPU nicht gesichert — dort ist Tauri das Risiko, nicht WebGPU.

### Cited Findings

**Tauri 2**
- Neueste gefundene Version `tauri@2.12.6` (16.11.2026); 2.12.0 am 26.9.2026. — [Tauri release 2.12.6](https://v2.tauri.app/de/release/tauri/v2.12.6/); [Tauri release 2.12.0](https://v2.tauri.app/release/tauri/v2.12.0/)
- Webviews je Plattform: Windows WebView2 (Edge/Chromium), macOS/iOS WKWebView, Linux WebKitGTK, Android System-WebView. WebView2 aktualisiert sich selbst ("you are guaranteed a relatively recent chromium build on all Windows targets") und ist auf Windows 11 vorinstalliert; auf älteren Windows-Versionen stellt der Tauri-Installer WebView2 sicher. WebKit auf macOS wird nur mit OS-Updates aktualisiert; WebKitGTK-Version hängt von der Distribution ab. — [Tauri Webview Versions](https://v2.tauri.app/reference/webview-versions/)
- WKWebView: laut Apple-Entwicklerforum funktioniert WebGPU in WKWebView, sobald es systemseitig standardmäßig aktiv ist — das ist ab iOS 26 (Beta) der Fall. — [Apple Developer Forums](https://developer.apple.com/forums/thread/770862)
- WebKit upstream: Bug "Enable WebGPU in OpenSource builds" am 25.1.2026 angelegt und committet; weiterer Bug zu einem ANGLE-WebGPU-Backend-Build-Schalter am 24.9.2026 behoben. Ob WebKitGTK-Releases damit WebGPU standardmäßig ausliefern, ist nicht belegt. — [WebKit Bug 306223](https://bugs.webkit.org/show_bug.cgi?id=306223); [WebKit Bug 325140](https://bugs.webkit.org/show_bug.cgi?id=325140)
- Ältere Tauri-Aussage (2023/24): WebGPU-Flag nur in Nicht-Stable-WebView2-Kanälen, Feature-Flags in WKWebView nicht setzbar — durch WebGPU-Default in Chromium 113+ und Safari 26 inzwischen überholt, aber als historischer Kontext relevant. — [tauri issue 6381](https://github.com/tauri-apps/tauri/issues/6381)
- Größenvergleiche (Blog-Messungen, keine kontrollierten Benchmarks): gleicher App-Code auf Windows 11: Tauri-Installer 1,05 MB vs. Electron 106,1 MB; anderer Test ca. 2,5 MB vs. ca. 85 MB; reale Apps 12 MB (Tauri) vs. 201 MB (Electron, andere App); Speicher z. B. 172 MB vs. 409 MB (Sechs-Fenster-App) bzw. 42 MB vs. 168 MB idle. Einschränkung der Quellen selbst: Der Webview-Speicher verschwindet nicht, nur weil der Installer klein ist. — [dev.to/gethopp](https://dev.to/gethopp/tauri-vs-electron-performance-bundle-size-and-the-real-trade-offs-1el4); [hackernoon](https://hackernoon.com/six-months-with-tauri-the-benefits-and-the-bill); [betterstack](https://betterstack.com/community/guides/scaling-nodejs/tauri-vs-electron-vs-deno-vs-electrobun/)

**Web-Plattform-APIs für PWA**
- File System Access API (`showOpenFilePicker`/`showSaveFilePicker`, echter Dateizugriff): nur Chromium-Desktop (Chrome/Edge 105+ voll, Opera); nicht in Safari, Firefox, Chrome for Android, Samsung Internet; ca. 30,9 % globaler Nutzungsanteil. — [caniuse: File System Access API](https://caniuse.com/native-filesystem-api)
- WebCodecs `VideoEncoder`: Chromium seit 94, Firefox Desktop seit 130 (nicht Firefox Android), Safari 16.4–18.7 partiell, ab 26.0 unterstützt; AAC-Encoding fehlt in Firefox, HEVC/AV1-Encoding lückenhaft. — [caniuse VideoEncoder](https://caniuse.com/mdn-api_videoencoder); [MDN WebCodecs Codec selection](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection)

**Native Rust-UI**
- egui: neueste Version 0.38.0 (1.12.2026) mit `egui::EmbeddedView` (Einbetten nativer Views wie Video/Webview); 0.37.0 (15.10.2026): Rendering beliebiger System-Glyphen inkl. Farb-Emoji und nicht-lateinischer Schriften, großer AccessKit-Umbau (`accesskit::Role`), neue Widgets (`RangeSlider`, `CompletionPopup`); 0.36.0 (5.8.2026): bessere Mobil-Tastatur/IME in eframe-Web; 0.35.0 (25.6.2026): Inspektionsprotokoll + `egui_mcp`, `harfrust` für Kerning/Ligaturen; 0.34.0 (26.3.2026): Font-Rendering auf `skrifa` + `vello_cpu` (Hinting, Variable Fonts). — [emilk/egui releases](https://github.com/emilk/egui/releases)
- egui ist weiterhin 0.x mit Breaking Changes je Release (z. B. 0.37: `default_fonts` kein Default-Feature mehr, `Id::new` deprecated). — [emilk/egui releases](https://github.com/emilk/egui/releases)
- Verbreitung: egui ca. 13 Mio. Downloads, "around ten times as many as both iced and slint"; GitHub-Sterne (August 2026): iced 31.350, egui 30.160, Slint 23.588. — [tritium.legal: Rust GUI Observations](https://tritium.legal/blog/desktop); [pistack.xyz Vergleich 25.8.2026](https://www.pistack.xyz/posts/2026-08-25-rust-gui-frameworks-egui-iced-slint-comparison/)
- iced: Version 0.14 veröffentlicht, MIT; Web-Support "experimental". Slint: Version 1.16 in einem Vergleich genutzt; Lizenz GPLv3 oder "Slint Royalty-Free"; Markup wird ahead-of-time kompiliert, Embedded-tauglich. — [users.rust-lang.org](https://users.rust-lang.org/t/rust-and-gui-coding/134742); [libhunt iced vs slint](https://www.libhunt.com/compare-iced-vs-slint); [pistack.xyz](https://www.pistack.xyz/posts/2026-08-25-rust-gui-frameworks-egui-iced-slint-comparison/)
- Rerun (kommerziell entwickelter Daten-Viewer mit 2D/3D-Views, Timeline, Panels) nutzt egui+eframe+wgpu nativ und im Web; egui-Entwicklung wird von Rerun gesponsert. — [rerun ARCHITECTURE.md](https://github.com/rerun-io/rerun/blob/main/ARCHITECTURE.md); [egui README (Fork-Kopie)](https://github.com/Future75/egui)

**Referenz: Figma**
- Figma (canvas-lastiger Editor mit Panels) kombiniert eine Web-UI mit einem C++→WASM-Renderer auf WebGPU/WebGL. — [Figma Blog](https://www.figma.com/blog/figma-rendering-powered-by-webgpu/)

### Inferences
- Windows 11 + Tauri: WebView2 = Evergreen-Chromium ⇒ WebGPU inkl. Compute wie in Edge; keine separat zu installierende Runtime (WebView2 ist Teil von Windows 11). Das erfüllt die Anforderung "keine vom Nutzer zu installierende Laufzeit" und beseitigt den Java-Schmerzpunkt.
- Tauri-Risiko je Plattform: Windows niedrig; macOS ab 26 (Tahoe) voraussichtlich ok, auf älteren macOS-Versionen kein WebGPU im WKWebView (WebKit hängt am OS); Linux unklar/unsicher. Abhilfe im Hybrid-Ansatz: Auf Linux/alten Macs auf die Browser-PWA (Chrome) verweisen oder den Solver in Tauris Rust-Prozess nativ mit wgpu rechnen lassen (dann ist die Webview nur noch UI; kostet aber Frame-Transport zwischen Rust und Webview bzw. ein natives Child-Surface).
- Electron bündelt eigenes Chromium (≈ 85–200 MB), garantiert dafür identisches WebGPU-Verhalten auf Windows/macOS/Linux — die robusteste, aber schwerste Desktop-Hülle; sinnvoll nur, wenn Linux-Desktop mit WebGPU ein Muss wird.
- Reine PWA: null Installationsaufwand, Offline über Service Worker, automatische Updates; Schwächen: Dateisystemzugriff außerhalb Chromium-Desktop nur über Download/Upload-Dialoge bzw. OPFS, kein natives Menü/Dateiverknüpfung in Firefox/Safari. Für Lehre/LMS-Einbettung ist die Web-Variante trotzdem die reichweitenstärkste.
- UI-Framework-Wahl im Web: React (größtes Ökosystem für Editor-Bausteine: Dock-Layouts, Property-Grids, Chart-Bibliotheken), Svelte 5 und SolidJS (feingranulare Reaktivität, kleinere Bundles — günstig für hochfrequent aktualisierte Messwert-Anzeigen). Der Simulations-Canvas selbst sollte framework-unabhängig sein (eigene WebGPU-Schicht), das Framework nur Panels/Dialoge/Graphen rendern. (Einordnung aus Hintergrundwissen; keine frischen Vergleichsdaten erhoben.)
- egui-Weg: sehr schnelle Entwicklung von Tool-UIs (Immediate Mode), identischer Code nativ/Web, direkter wgpu-Zugriff im selben Prozess (kein Readback-/IPC-Umweg für die Anzeige). Schwächen: Web-Variante rendert alles in ein Canvas (Barrierefreiheit nur über AccessKit-Brücke, kein natives DOM/Textauswahl/Browser-Zoom-Verhalten), i18n und "Produkt-Look" erfordern mehr Eigenarbeit; pre-1.0-API-Brüche. Die 2026er-Releases (System-Glyphen, AccessKit-Umbau, Mobile-IME) haben genau diese Lücken verkleinert.
- Qt, Flutter, .NET (Avalonia/WinUI + ComputeSharp/Silk.NET/Veldrid): alle können einen GPU-Viewport hosten, aber keiner bietet "ein Codebase → Browser mit WebGPU-Compute" in vergleichbarer Reife; ComputeSharp ist DX12/Windows-only, Veldrid kaum noch gepflegt, Qt bringt LGPL/kommerzielle Lizenzfragen und große Laufzeit (Hintergrundwissen, unverifiziert). Für die Ziele (Windows zuerst, aber Browser/Tablets erwünscht) fallen sie hinter Web/Tauri bzw. Rust+wgpu zurück.

### Gaps
- Kein Primärbeleg, dass WebView2 WebGPU identisch zu Edge Stable freischaltet (plausibel, da gleiche Chromium-Basis; per 10-Minuten-Prototyp verifizierbar).
- WebKitGTK-WebGPU-Status in Distributionen Ende 2026 unbelegt.
- Tauri-Updater-, MSIX- und Mobile-Details (Tauri iOS/Android) nicht frisch aus der Doku belegt.
- Dioxus, GPUI (Zed), Flutter, Qt, Avalonia: keine frischen Quellen in dieser Recherche; Aussagen dazu sind Hintergrundwissen.
- Keine frischen Daten zu React vs. Svelte 5 vs. SolidJS und zu Canvas-/Scene-Bibliotheken (z. B. PixiJS, Konva) erhoben.

---

## 6. Architekturmuster für einen interaktiven Simulations-Editor

### Takeaway
Bewährt ist eine strikte Dreiteilung: (1) headless, deterministischer Simulationskern mit klarer Schnittstelle (Szene rein → Felder/Probes raus), (2) Renderer/Visualisierung, (3) UI/Dokumentmodell mit Undo/Redo — so wie Figma (ein Renderer-Kern für Browser, Server und Tests) und Rerun (gleicher Code nativ/Web) es vormachen. GPU-seitig: Vektor-Szene bei jeder Bearbeitung in Property-Texturen rasterisieren, Felder als Ping-Pong-Texturen, N Substeps pro Frame, Messwerte auf der GPU reduzieren und nur kleine Puffer asynchron zurücklesen.

### Cited Findings
- Figma kompiliert denselben Renderer nach WASM (Browser) und nativ (Server-Rendering, Tests, Debugging); die Renderer-Abstraktion musste für WebGPU neu geschnitten werden (explizite Zustandsübergabe pro Draw Call statt globalem WebGL-Zustand); Rollout parallel zum WebGL-Pfad mit Fallback. — [Figma Blog](https://www.figma.com/blog/figma-rendering-powered-by-webgpu/); [conffab-Zusammenfassung](https://conffab.com/elsewhere/figma-rendering-powered-by-webgpu/)
- Rerun: gleiche Grafik-/UI-Codebasis nativ und Web; `cfg(target_arch = "wasm32")`-Weichen für Persistenz, Netzwerk, Zeit; keine Threads in wasm32. — [rerun ARCHITECTURE.md](https://github.com/rerun-io/rerun/blob/main/ARCHITECTURE.md)
- Readback ist asynchron (Staging-Buffer + `mapAsync`); `queue.submit` bedeutet nicht, dass die Arbeit schon ausgeführt ist; jedes unnötige `await` auf der Content-Timeline ist ein potenzieller Stall. — [MDN mapAsync](https://developer.mozilla.org/en-US/docs/Web/API/GPUBuffer/mapAsync); [SitePoint WebGPU concurrency guide](https://www.sitepoint.com/the-webgpu-concurrency-guide-mastering-async-compute-shaders)
- Nur den benötigten Bereich mappen (Kosten proportional zur gemappten Größe über Prozessgrenzen). — [WebKit 273028](https://bugs.webkit.org/show_bug.cgi?id=273028)
- Chrome 145 führt experimentell synchrones Buffer-Mapping in Workern ein. — [Chrome WebGPU news](https://developer.chrome.com/docs/web-platform/webgpu/news)
- `timestamp-query` ist bei 98,93 % der WebGPU-Browser verfügbar (GPU-Profiling der Solver-Pässe möglich). — [web3dsurvey.com/webgpu](https://web3dsurvey.com/webgpu)
- Device Loss behandeln: Rendering stoppen, Fehler melden, Neustart anbieten, alle Ressourcen neu erzeugen. — [luma.gl cookbook](https://luma.gl/docs/api-guide/gpu/cookbook)
- Tests in CI: Headless Chrome deaktiviert die GPU standardmäßig; empfohlen werden neuer Headless-Modus, ANGLE-Vulkan-Backend und `--enable-unsafe-webgpu`; auf Standard-Runnern landet man bei SwiftShader. — [Chrome Blog: Supercharge Web AI model testing](https://developer.chrome.com/blog/supercharge-web-ai-testing)
- Containerisierter Ansatz: Docker-Image mit Headless Chrome + WebGPU + Lavapipe (Mesa-Software-Vulkan) + Playwright, kein physischer GPU nötig. — [cerbsim WebGPU testing](https://cerbsim.github.io/webgpu/testing.html)
- Lavapipe 22.1.2 wurde 2022 als konforme Vulkan-Implementierung zertifiziert und wird für die WebGPU-CTS unter Linux benötigt; es gibt Berichte über Hänger auf bestimmten Hardwareprofilen. — [Mozilla Bug 1837027](https://bugzilla.mozilla.org/show_bug.cgi?id=1837027)
- wgpu testet (Stand der 0.20-Doku, evtl. veraltet) DX12 über WARP, Vulkan/Linux über lavapipe, GL über llvmpipe, WebGL über SwiftShader; Testlauf mit `cargo nextest`; Beispiele werden per Bildvergleich gegen Referenz-Screenshots geprüft. — [wgpu 0.20 docs](https://docs.rs/crate/wgpu/^0.20.0)
- Dawn führt End-to-End-Tests auf Windows/WARP aus. — [Dawn commit](https://dawn.googlesource.com/dawn/+/54b5a7cb2e6bd04bfce81216f0daec5c9cdcc22e)
- GitHub-hosted Standard-Runner haben keine GPUs; ein Projekt verlagerte WebGPU-E2E-Tests deshalb in einen lokalen Docker-Pre-Push-Workflow. — [devlux76/q2 PR 68](https://github.com/devlux76/q2/pull/68)
- egui 0.35 bietet ein Inspektionsprotokoll, das den AccessKit-Baum einer laufenden App für Automatisierung/Tests exponiert. — [emilk/egui releases](https://github.com/emilk/egui/releases)
- Barrierefreiheit in Rust-UI: egui 0.37 mit überarbeiteter AccessKit-Integration. — [emilk/egui releases](https://github.com/emilk/egui/releases)

### Inferences (Entwurfsempfehlungen, abgeleitet)
- Schichten: `core` (Dokumentmodell, Material-/Randbedingungs-Definitionen, Serialisierung, Einheiten) → `sim` (Solver-Trait mit Implementierungen `GpuSolver` [WGSL] und `CpuSolver` [f64-Referenz]) → `viz` (Colormap, Isolinien, Partikel) → `ui`. `core` und `sim` ohne UI-/Fenster-Abhängigkeit, damit CLI/Batch, Tests und (später) Server-Rendering möglich sind.
- Dokumentmodell: unveränderliche bzw. strukturell geteilte Szene + Command-Pattern (oder Patch-basierte History) für Undo/Redo; Simulationszustand (Felder) gehört nicht ins Undo, wohl aber "Reset auf t=0" und Snapshots.
- Rasterisierung: Formen (Rechteck, Ellipse, Polygon, Ring, Freiform) werden bei Bearbeitung per Render-Pass in Property-Texturen geschrieben: Material-ID (`r8uint`/`r16uint`) plus Lookup-Tabelle oder direkt k, ρ·c_p, Emissivität, Quellterm, Festkörper-/Geschwindigkeitsmaske (`rgba16float`/`rgba32float`). Vorteile: Solver ist unabhängig von der Zahl der Objekte; Editieren während der Simulation = nur Property-Texturen neu schreiben. Anti-Aliasing/Teilzellen-Abdeckung (Volumenanteil) verbessert Genauigkeit an schrägen Kanten.
- Felder: Ping-Pong-Paare (`r32float` für T, `rg32float` für Geschwindigkeit, Druck separat); pro Frame K Substeps in einem Command Encoder, K adaptiv aus Zeitbudget (per `timestamp-query` gemessen) und Stabilitätsbedingung. Simulationszeit von Anzeigezeit entkoppeln (fester Δt, Akkumulator; Anzeige zeigt den letzten fertigen Zustand).
- Probes/Sensoren/Graphen: Reduktions-Compute-Pass (Mittel/Min/Max/Integral über Sensorflächen, Energiebilanz) schreibt in einen kleinen Storage-Buffer (wenige kB); Ring aus 2–3 Staging-Buffern, `mapAsync` ohne zu blockieren; Graphen akzeptieren 1–3 Frames Latenz. Volle Feld-Readbacks nur für Export/Snapshot.
- Web-Worker/OffscreenCanvas: Solver + Rendering in einem Worker halten den UI-Thread frei; Voraussetzung ist WebGPU in Workern (Chromium ja; für Firefox/Safari zu prüfen). Nativ entspricht dem ein eigener Sim-Thread.
- Dateiformat: versioniertes JSON (Schema-Version, SI-Einheiten explizit, stabile IDs), optional ZIP-Container für eingebettete Feld-Snapshots/Bilder; Migrationsfunktionen je Version; separater Importer für Energy2D-`.e2d`-XML (reines Datenformat, kein Code — lizenzrechtlich unkritischer als Code-Übernahme, siehe Abschnitt 9).
- Teilen per URL: Modell komprimiert im URL-Fragment (`#...`, wird nicht an Server gesendet) für kleine Szenen; größere über Datei/Hosting. Einbettung: `<iframe>` mit `?embed=1`-Modus und/oder Web Component; `postMessage`-API für LMS-Interaktion.
- Scripting: Im Web ist JavaScript die natürliche Automations-API (gleiche Kommandos wie das Undo-System); Python via Pyodide ist möglich, aber schwergewichtig (zweistelliger MB-Download; Hintergrundwissen) — als optionales Lazy-Load-Modul. In einer Rust-nativen App wären Rhai/Lua (mlua) die leichten Einbettungen. Eine saubere Kommando-API ist wichtiger als die Sprachwahl; daraus fallen CLI/Batch und Parameter-Sweeps ab.
- Headless/CLI: nativ trivial mit wgpu (kein Fenster) bzw. CPU-Solver; im reinen Web-Stack nur über Headless-Browser oder Node/Deno mit WebGPU-Bindings (Dawn/wgpu) — ein Argument für einen Rust-Kern.
- i18n (DE/EN): Web: ICU-MessageFormat-Bibliotheken; Rust: Fluent. Zahlen-/Einheitenformatierung (Dezimalkomma) von Beginn an über Locale-APIs.
- Teststrategie: (1) CPU-f64-Solver gegen analytische Lösungen (Unit-Tests ohne GPU); (2) GPU-Solver gegen CPU-Referenz mit Toleranzen (rel./abs., Norm-basiert) auf Software-Adaptern (WARP unter Windows, lavapipe unter Linux, SwiftShader in Chrome) in CI; (3) Golden-Image-Tests der Visualisierung mit Toleranz (Software-Rasterizer sind deterministischer als echte GPUs); (4) nächtliche/gelegentliche Läufe auf echter Hardware (eigener PC, ggf. Self-hosted Runner), weil Treiberunterschiede nur dort sichtbar werden.
- Erweiterbarkeit: zuerst datengetriebene Erweiterung (Materialbibliothek, Beispielszenen, Colormaps als JSON), später Skript-Plugins; WGSL-Plugins (benutzerdefinierte Quellterme) sind technisch möglich, aber ein Sicherheits-/Stabilitätsrisiko.

### Gaps
- Keine Primärquelle zu WebGPU-in-Worker/OffscreenCanvas-Support in Firefox/Safari 26 abgerufen.
- Keine veröffentlichten Erfahrungsberichte speziell zu "Vektor-Szene → Property-Texturen" in Wärme-/CFD-Lehrtools gefunden; Muster ist aus GPU-Fluid-Demos abgeleitet.
- Pyodide-Größe/Startzeit 2026 nicht frisch belegt.
- Aktuelle wgpu-CI-Konfiguration (welche Software-Adapter heute) nicht aus dem offiziellen Repo verifiziert.

---

## 7. Visualisierungstechnik

### Takeaway
Alle gewünschten Darstellungen (Colormaps, Isothermen, Stromlinien/LIC, Partikel-Tracer, Glyphen, Wärmestromlinien, Schlieren-/IR-Ansicht) sind als Fragment-/Compute-Shader auf den Feldtexturen umsetzbar; 2026 neu hilfreich sind lineare Wide-Gamut/HDR-Canvas-Farbräume in Chrome und HDR-Surfaces in wgpu 30 sowie WebCodecs in allen drei Browser-Engines für Video-Export. Belege für konkrete Verfahren in Wärme-Lehrtools sind dünn — dieser Abschnitt stützt sich überwiegend auf abgeleitete Empfehlungen.

### Cited Findings
- Chrome 155–156: neue Canvas-Farbräume `srgb-linear` und `display-p3-linear` für extended-range lineare Ausgabe auf Wide-Gamut-Displays; Beispiel "Particles (HDR)". — [New in WebGPU 155–156](https://developer.chrome.com/blog/new-in-webgpu-155-156)
- wgpu v30: Surface-Farbraumwahl für HDR/Wide Gamut und `Surface::display_hdr_info`; Unterstützung je Backend unterschiedlich (DX12: scRGB, PQ; Metal am breitesten; WebGPU: sRGB, extended sRGB, Display P3). — [gfx-rs/wgpu releases](https://github.com/gfx-rs/wgpu/releases)
- `float32-filterable` (lineares Sampling von 32-bit-Float-Texturen, z. B. für glatte Colormap-Darstellung und Partikel-Advektion) bei 92 %, `float32-blendable` bei 94,32 % der WebGPU-Browser. — [web3dsurvey.com/webgpu](https://web3dsurvey.com/webgpu)
- WebCodecs `VideoEncoder`: Chromium 94+, Firefox Desktop 130+, Safari 26.0+; Codec-Lücken (AAC in Firefox, HEVC/AV1-Encoding). — [caniuse VideoEncoder](https://caniuse.com/mdn-api_videoencoder); [MDN Codec selection](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection)
- GPU-Partikel/Tracer und Fluid-Rendering als WebGPU-Compute sind durch offene Demos belegt (z. B. `particles-webgpu`, `water-webgpu`, Reaction-Diffusion-Compute-Tutorial). — [piellardj/particles-webgpu](https://github.com/piellardj/particles-webgpu); [piellardj/water-webgpu](https://github.com/piellardj/water-webgpu); [Codrops Reaction-Diffusion](https://tympanus.net/codrops/?p=77056)
- Chrome 144: schnelleres `writeBuffer`/`writeTexture` (relevant für CPU→GPU-Uploads, z. B. Colormap-LUTs, Szenen-Updates). — [Chrome WebGPU news](https://developer.chrome.com/docs/web-platform/webgpu/news)

### Inferences (Hintergrundwissen, nicht frisch belegt)
- Colormaps: 256×1-LUT-Textur (viridis, inferno, magma, plasma, cividis für Farbfehlsichtige, turbo als "Regenbogen-Ersatz"); die matplotlib-Maps sind CC0, Turbo (Google) Apache-2.0 — vor Übernahme Lizenztext prüfen. Wertebereich (min/max, log/linear, symmetrisch) als Uniform; Auto-Range über GPU-Reduktion.
- Isothermen: im Fragment-Shader über `fract(T/ΔT)` und Bildschirmraum-Ableitungen (`fwidth`) für konstante Linienbreite; alternativ Marching Squares im Compute-Shader für Vektor-Export (SVG).
- Stromlinien: (a) LIC (Rauschtextur entlang des Vektorfelds falten, 20–40 Samples/Pixel) als dichte Darstellung; (b) advektierte Partikel/Trails (Compute-Update + Instanced-Rendering, Trail-Textur mit Abklingen); (c) Stromfunktion ψ lösen und deren Isolinien zeichnen (in 2D inkompressibel exakt). Wärmestromlinien analog über q = −k∇T (+ ρc_p·u·T konvektiv) bzw. "Heatlines" über die Wärmefunktion.
- Vektor-Glyphen: Instanced-Pfeile auf grobem Raster, Länge/Farbe aus Betrag.
- Großer Temperaturbereich: Colormapping ist bereits eine Tonabbildung; HDR-Ausgabe lohnt nur für "Glüh"-/IR-Darstellungen. Sinnvoller: log-/Potenz-Skalierung, benutzerdefinierte Bereichsklammern, Sättigungs-Markierung.
- Schlieren/Shadowgraph: Schlieren ∝ |∇ρ| bzw. eine Komponente davon, Shadowgraph ∝ ∇²ρ; mit Boussinesq ρ(T) direkt aus T ableitbar — ein Fragment-Shader mit zentralen Differenzen. Synthetische IR-Kamera: ε·σ·T⁴ (ggf. Bandintegral) + Emissivitätsmaske + Colormap "ironbow"/Graustufen.
- Export: PNG über Canvas/Offscreen-Render in Zielauflösung; Video über WebCodecs + MP4/WebM-Muxer (Bibliothek nötig) oder `MediaRecorder` (einfacher, weniger Kontrolle); nativ über ffmpeg-Pipe oder Bildsequenz. Daten: CSV (Probes/Zeitreihen), VTI (VTK ImageData, XML + base64/appended raw — einfach selbst zu schreiben, ParaView-kompatibel), NPY (triviales Headerformat), HDF5 (im Browser nur über WASM-Build, z. B. h5wasm; nativ über hdf5-Crate) — HDF5 als optionales Extra, VTI+NPY als Pflichtformate.

### Gaps
- Keine frischen Quellen zu GPU-LIC/Isolinien-Implementierungen in WebGPU, zu Colormap-Lizenzen, zu MP4-Muxer-Bibliotheken und zu h5wasm abgerufen — alles oben unter Inferences ist Hintergrundwissen und sollte vor Übernahme in den Bericht punktuell verifiziert werden.
- HDR-Canvas-Support (`toneMapping: extended`) in Firefox/Safari nicht geprüft.

---

## 8. Open-Source-Referenzprojekte und Leistungsdaten

### Takeaway
Die Machbarkeit GPU-beschleunigter 2D-Fluid-/Wärmesimulation im Browser ist seit Jahren durch WebGL-Demos (Pavel Dobryakov, 17k Sterne) und inzwischen durch zahlreiche WebGPU-Compute-Demos belegt; harte, vergleichbare Messwerte (Gittergröße vs. fps je GPU) sind dagegen rar. Die belastbarste Leistungsreferenz ist FluidX3D (OpenCL), dessen MLUPs-Tabelle eine Obergrenze für speicherbandbreitenlimitierte Stencil-Codes je GPU-Klasse liefert.

### Cited Findings
- Energy2D selbst: Java-Quellcode unter `Institute-for-Future-Intelligence/multiphysics` (frühere URL `github.com/charxie/energy2d`), LGPL-3.0, 70 Sterne, 62 Commits; README: "This product has been superseded by Energy2D 2.0, a modern cloud-native version" (https://energy2d.intofuture.org), "the Java code is no longer maintained". — [IFI multiphysics Repo](https://github.com/Institute-for-Future-Intelligence/multiphysics)
- Frühere JS-Portierungen: `concord-consortium/energy2d-js` (JavaScript-Port, archiviert, letzter Push 2012); `supipd/energy2d-js-svg` (Canvas+SVG-Port, LGPL-2.1, 2020); `Epants101/energy2d-pcm` (Java-Rewrite mit Phasenwechselmaterial, LGPL-2.1, 2021); `TIDAL-Lab/Energy2D` (Dart-Port, 2014). — [GitHub-Suche "energy2d"](https://api.github.com/search/repositories?q=energy2d+in:name)
- Energy2D-Downloads: Windows `energy2d.exe`, Mac `.dmg`, Linux `.jnlp` (Java Web Start), Raspberry Pi `.zip`; "Android/Chrome OS/iOS versions coming soon" (alte Seite). — [energy.concord.org/energy2d](https://energy.concord.org/energy2d/)
- Pavel Dobryakov, WebGL-Fluid-Simulation: MIT-Lizenz, 17,0k Sterne, 1,9k Forks; basiert auf GPU Gems Kap. 38 (Fast Fluid Dynamics Simulation on the GPU); "works even on mobile". — [PavelDoGreat/WebGL-Fluid-Simulation](https://github.com/PavelDoGreat/WebGL-Fluid-Simulation)
- WebGPU-Stam-Solver mit Compute- statt Fragment-Shadern: `indiana-dev/WebGPU-Fluid-Simulation`, `kishimisu/WebGPU-Fluid-Simulation`, `isjackwild/stable-fluids-in-webgpu`, `ngwnos/webgpu-fluid`; Compute-Demo-Sammlung `s-macke/WebGPU-Lab`. Keine davon nennt in den gefundenen Auszügen Gittergrößen/fps. — [indiana-dev](https://github.com/indiana-dev/WebGPU-Fluid-Simulation); [kishimisu (Listing)](https://awesome.ecosyste.ms/projects/github.com%2Fkishimisu%2FWebGPU-Fluid-Simulation); [isjackwild](https://github.com/isjackwild/stable-fluids-in-webgpu); [ngwnos](https://github.com/ngwnos/webgpu-fluid); [s-macke WebGPU-Lab (Listing)](https://awesome.ecosyste.ms/projects/github.com%2Fs-macke%2Fwebgpu-lab)
- LBM im Browser: `rafaelanderka/lattice-boltzmann-simulator` — WebGL2-LBM für Advektions-Diffusions-Probleme (thematisch am nächsten an Wärmetransport); `willuhd/karman-vortex` — D2Q9-LBM-Echtzeit-Demo auf 320×180 Zellen; Codeberg `CFDSolve` (D2Q9, WebGL2). — [rafaelanderka](https://github.com/rafaelanderka/lattice-boltzmann-simulator); [karman-vortex](https://willuhd.github.io/karman-vortex/); [CFDSolve](https://codeberg.org/nabilkd/CFDSolve)
- Partikelbasierte WebGPU-Fluide (MLS-MPM/SPH) sind in Codrops-Artikeln 2025 dokumentiert ("WebGPU Fluid Simulations: High Performance & Real-Time Rendering", 26.2.2025). — [Codrops](https://tympanus.net/codrops/2025/02/26/webgpu-fluid-simulations-high-performance-real-time-rendering/)
- FluidX3D v3.9 (15.11.2026), D3Q19-LBM, MLUPs/s (FP32/FP32): H100 17602; A100 9657; RTX 5090 9522; RTX 4090 5624; RTX 3090 5418; RX 7900 XTX 3665; Arc B580 2549; iGPUs: Arc 140V 636, Radeon 780M 443, Iris Xe 342, UHD 770 342; CPUs: 2× EPYC 9754 3276, i7-13700K 504, i9-14900K 443, 7800X3D 296. Speicherbedarf 55 Byte/Zelle (FP16-Kompression) bzw. 93 Byte/Zelle. — [FluidX3D README](https://github.com/ProjectPhysX/FluidX3D)
- Rendering-Benchmark-Warnung: In einem Three.js-Forumstest war WebGL beim reinen Rendern schneller als WebGPU (z. B. 350 vs. 140 fps bei 5k Würfeln auf M4 Pro) — WebGPU ist nicht automatisch schneller; der Gewinn liegt bei Compute. — [three.js forum](https://discourse.threejs.org/t/webgpu-performance-issue/87939)
- Chrome-Team: ca. 3× Leistungsgewinn beim Umstieg eines TensorFlow.js-Diffusionsmodells von WebGL auf WebGPU. — [Chrome Blog WebGPU I/O 2023](https://developer.chrome.com/blog/webgpu-io2023)
- arXiv-Studie 2025 zu hochauflösender Stoffsimulation mit WebGPU-Compute belegt Echtzeit-Simulation im Browser jenseits der WebGL-Möglichkeiten. — [arXiv 2507.11794](https://arxiv.org/pdf/2507.11794)

### Inferences
- Überschlag für die Zielgröße: Ein expliziter 2D-Wärmeleitungs-/Advektionsschritt liest/schreibt pro Zelle deutlich weniger als D3Q19-LBM (19 Verteilungen, 55–93 Byte/Zelle). Nimmt man konservativ dieselben Zell-Update-Raten wie FluidX3D an, schafft eine iGPU (≈ 350–650 M Updates/s) ein 1024²-Gitter (1,05 M Zellen) mit ≈ 300–600 Substeps/s, eine RTX-4090-Klasse (≈ 5600 M/s) ein 4096²-Gitter (16,8 M Zellen) mit ≈ 300 Substeps/s. Navier-Stokes mit Druck-Poisson-Iterationen (z. B. 20–40 Jacobi-/Multigrid-Sweeps pro Schritt) teilt diese Raten durch etwa diesen Faktor. Gegenüber Energy2D (CPU-Java, typ. ca. 100×100) sind also realistisch 2–3 Größenordnungen mehr Zell-Updates pro Sekunde erreichbar. (Abgeleitete Schätzung; WebGPU-Overhead gegenüber OpenCL nicht eingerechnet.)
- Energy2D 2.0 als "cloud-native" Web-Version des Originalautors bedeutet: Der Web-Weg ist auch vom Original eingeschlagen worden; technische Details (WebGL/WebGPU? serverseitig?) sind unbekannt und sollten vom Wettbewerbs-Researcher geklärt werden.
- Als Code-Referenzen für eigene WGSL-Solver eignen sich die MIT-lizenzierten Stam-Demos; `rafaelanderka/lattice-boltzmann-simulator` ist die inhaltlich nächste Referenz für gekoppelten Wärme-/Stofftransport (Lizenz vor Übernahme prüfen).

### Gaps
- Kein dedizierter WebGPU-Wärmeübertragungs-Simulator mit veröffentlichten Leistungsdaten gefunden.
- Kein WebGPU-D2Q9-LBM-Projekt mit MLUPs-Angaben gefunden.
- Codrops-Artikel war nicht abrufbar (HTTP 403); konkrete Partikelzahlen/fps (Erinnerung, unverifiziert: Größenordnung 100k Partikel auf iGPUs, mehrere 100k auf Mittelklasse-GPUs für MLS-MPM in "WebGPU-Ocean") konnten nicht bestätigt werden.
- Lizenzen der einzelnen WebGPU-Demo-Repos nicht einzeln geprüft.
- Technik hinter Energy2D 2.0 nicht recherchiert (außerhalb des Auftrags).

---

## 9. Distribution und Nachhaltigkeit (Installer, Auto-Update, Code-Signing, Stores, Lizenzen, Hosting)

### Takeaway
Die billigste und reibungsärmste Distribution ist eine statische Web-App (kein Signing, kein Installer) plus optional ein signierter Windows-Build; für Einzelentwickler in der EU ist Azure Artifact Signing (≈ 9,99 $/Monat) laut Microsoft derzeit nicht verfügbar — Alternativen sind Microsoft Store (MSIX, kostenlos signiert), SignPath Foundation (kostenlos für qualifizierte Open-Source-Projekte) oder ein OV-Zertifikat (150–300 $/Jahr). Energy2D-Code steht je nach Version unter MIT (alte Concord-Releases) bzw. LGPL-3.0 (aktuelles Java-Repo) — ein Clean-Room-Neubau mit eigenem Code und reinem `.e2d`-Datenimport hält die Lizenzwahl frei.

### Cited Findings

**Windows-Code-Signing (Microsoft Learn, Stand 29.10.2026 / aktualisiert 10.11.2026)**
- Microsoft Store mit MSIX: Signierung kostenlos und automatisch (Store signiert neu), keine SmartScreen-Warnungen, weltweit; kostenloses Entwicklerkonto über storedeveloper.microsoft.com. Bei MSI/EXE-Einreichung im Store muss der Publisher selbst mit einem CA-Zertifikat signieren. — [Microsoft Learn: Code signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options)
- Azure Artifact Signing (früher Trusted Signing): ca. 9,99 $/Monat; verfügbar für Organisationen in USA, Kanada, EU, UK — Einzelentwickler nur USA und Kanada; kein Hardware-Token nötig, CI-Integration (GitHub Actions); keine sofortige SmartScreen-Reputation ("initial warnings expected"), Reputation baut sich über konsistente Publisher-Identität auf. — [Microsoft Learn: Code signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options)
- Basic-Plan: 9,99 USD/Monat für bis zu 5.000 Signaturen, 0,005 USD je weitere Signatur. — [Azure Artifact Signing Pricing](https://azure.microsoft.com/pricing/details/artifact-signing/)
- OV-Zertifikat: typ. 150–300 $/Jahr, weltweit; seit Juni 2023 müssen private Schlüssel auf HSM/Hardware-Token liegen; SmartScreen-Verhalten wie Artifact Signing. — [Microsoft Learn: Code signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options)
- EV-Zertifikat: 400+ $/Jahr; der frühere sofortige SmartScreen-Bypass wurde 2024 entfernt — "no longer justified" allein wegen SmartScreen. — [Microsoft Learn: Code signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options)
- Selbstsigniert/unsigniert: SmartScreen blockiert bzw. warnt stark; nur für Entwicklung/Enterprise-interne Verteilung. — [Microsoft Learn: Code signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options)
- SignPath Foundation bietet kostenloses Code-Signing (OV-Niveau, verwaltete Pipeline) für qualifizierte Open-Source-Projekte. — [Microsoft Learn: Code signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options)
- Abweichender Bericht: DevClass (14.1.2026) meldet allgemeine Verfügbarkeit von Azure Artifact Signing in USA, Kanada und Europa, ohne klar zwischen Einzelpersonen und Organisationen zu trennen; die Microsoft-Doku (jünger) ist maßgeblich. — [DevClass](https://www.devclass.com/security/2026/01/14/code-signing-windows-apps-may-be-easier-and-more-secure-with-new-azure-artifact-service/4079554); widersprochen/präzisiert von [Microsoft Learn](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options)

**Tauri/Electron-Paketierung**
- Tauri nutzt das System-Webview; auf Windows 11 ist WebView2 vorinstalliert, auf älteren Versionen sorgt der Tauri-Installer für dessen Installation. — [Tauri Webview Versions](https://v2.tauri.app/reference/webview-versions/)
- Installergrößen Tauri ≈ 1–12 MB vs. Electron ≈ 85–200 MB (Blog-Messungen). — [dev.to/gethopp](https://dev.to/gethopp/tauri-vs-electron-performance-bundle-size-and-the-real-trade-offs-1el4); [betterstack](https://betterstack.com/community/guides/scaling-nodejs/tauri-vs-electron-vs-deno-vs-electrobun/)
- In den Tauri-Releases wird ein RustSec-Hinweis (RUSTSEC-2026-0192, `ttf-parser` unmaintained, 28.6.2026) geführt — Beispiel für laufenden Wartungsaufwand in der Abhängigkeitskette. — [tauri-apps/tauri releases](https://github.com/tauri-apps/tauri/releases)

**Energy2D-Lizenzlage**
- Concord-Download-Seite: "Energy2D is licensed to you under the MIT License" (ältere Releases). — [energy.concord.org Download](https://energy.concord.org/energy2d/download.html)
- Aktuelles Java-Repo (IFI `multiphysics`, vormals `charxie/energy2d`): LGPL-3.0; Debian-ITP-Eintrag führt ebenfalls LGPL 3.0. — [IFI multiphysics](https://github.com/Institute-for-Future-Intelligence/multiphysics); [Debian Bug 924949](https://bugs.debian.org/cgi-bin/bugreport.cgi?bug=924949)
- OSArch-Wiki: frühere Versionen unter Concord Consortium mit permissiver MIT-Lizenz. — [OSArch Wiki](https://wiki.osarch.org/index.php?title=Energy2d)
- Forks/Ports unter LGPL-2.1 (`supipd/energy2d-js-svg`, `Epants101/energy2d-pcm`); die archivierten Concord-Repos (`energy2d`, `energy2d-js`) haben auf GitHub keine erkannte Lizenzdatei. — [GitHub-Suche](https://api.github.com/search/repositories?q=energy2d+in:name)

**Lizenzen wichtiger Bausteine**
- TypeGPU: MIT. iced: MIT. Slint: GPLv3 oder Slint Royalty-Free. NVIDIA Warp: Apache 2.0. FluidX3D: nur nicht-kommerzielle Nutzung frei. Pavel Dobryakovs WebGL-Fluid: MIT. — [TypeGPU README](https://cdn.jsdelivr.net/gh/software-mansion/typegpu@main/README.md); [libhunt iced vs slint](https://www.libhunt.com/compare-iced-vs-slint); [Warp README](https://raw.githubusercontent.com/NVIDIA/warp/main/README.md); [FluidX3D](https://github.com/ProjectPhysX/FluidX3D); [WebGL-Fluid-Simulation](https://github.com/PavelDoGreat/WebGL-Fluid-Simulation)

**Hosting**
- GitHub Pages kann keine eigenen Response-Header setzen (relevant für COOP/COEP → WASM-Threads); Workaround `coi-serviceworker`. — [GitHub Community Discussion 13309](https://github.com/orgs/community/discussions/13309); [coi-serviceworker](https://www.github.com/gzuidhof/coi-serviceworker)

### Inferences
- Für den Nutzer (Einzelentwickler, mutmaßlich in Deutschland): Azure Artifact Signing fällt als Einzelperson derzeit aus; Reihenfolge der sinnvollen Optionen: (1) Web-App/PWA ohne Signing; (2) Microsoft Store als MSIX (kostenlos signiert, Auto-Update über Store); (3) bei Open-Source-Lizenz Antrag bei SignPath Foundation für direkt verteilte Installer; (4) OV-Zertifikat. Unsigniert direkt verteilen funktioniert technisch, erzeugt aber SmartScreen-Warnungen — für Schulen/Behörden-PCs oft ein Showstopper.
- macOS (Hintergrundwissen, nicht frisch belegt): Apple Developer Program 99 USD/Jahr für Developer-ID-Signatur + Notarisierung; ohne das blockiert Gatekeeper. winget-Einträge sind kostenlos (Manifest-PR im Community-Repo), setzen aber einen stabil gehosteten Installer voraus. Tauri bringt ein Updater-Plugin mit eigener Signaturprüfung der Update-Artefakte mit (unabhängig vom OS-Code-Signing).
- Lizenzstrategie: Wird kein Energy2D-Code übernommen (Neuimplementierung in WGSL/Rust/TS; nur Dateiformat-Kompatibilität und physikalische Modelle, die nicht urheberrechtlich schützbar sind), ist die Lizenz frei wählbar. MIT oder Apache-2.0 (Patentklausel, üblich im Rust-Ökosystem als Dual-Lizenz MIT/Apache-2.0) maximieren Nachnutzung in Lehre und Einbettung; GPL/AGPL schützen vor proprietären Forks, erschweren aber Einbettung in kommerzielle LMS/Verlagsangebote; AGPL ist nur relevant, wenn Serverbetrieb durch Dritte verhindert werden soll. Übernahme von Code aus dem aktuellen LGPL-3.0-Repo würde die betreffenden Teile unter LGPL stellen (bei statisch gelinktem WASM/Rust praktisch schwer sauber zu trennen) — vermeiden. Beispielszenen (`.e2d`-Dateien) aus Energy2D sind eigenständige Werke; ihre Lizenz (MIT bei alten Concord-Paketen, LGPL im neuen Repo?) vor Bündelung klären oder eigene Beispiele erstellen.
- Hosting-Kosten: Eine statische App (einige MB JS/WASM) ist auf GitHub Pages/Cloudflare Pages/Netlify im Gratis-Kontingent betreibbar (Hintergrundwissen; aktuelle Kontingente nicht geprüft). Wer WASM-Threads will, braucht einen Host mit frei setzbaren Headern (z. B. Cloudflare Pages `_headers`, unverifiziert) oder den Service-Worker-Workaround.
- Nachhaltigkeit: Die langlebigsten Bausteine sind Web-Standards (WebGPU/WGSL als W3C-Spezifikation mit drei unabhängigen Implementierungen: Dawn, wgpu, WebKit). Höchstes Bruchrisiko tragen pre-1.0-Bibliotheken (egui, TypeGPU, CubeCL) und plattformabhängige Webviews (WebKitGTK).

### Gaps
- Apple-Kosten, winget-Prozess, Tauri-Updater-Details und Hosting-Kontingente nicht frisch belegt.
- Exakter Zeitpunkt/Version des Energy2D-Lizenzwechsels MIT → LGPL-3.0 nicht ermittelt; Lizenz der mitgelieferten Beispielmodelle nicht geprüft.
- SignPath-Foundation-Aufnahmebedingungen nicht im Detail geprüft.
- Microsoft-Store-Regeln für Tauri/WebView2-Apps (MSIX-Packaging mit Tauri) nicht recherchiert.

---

## 10. Entscheidungsgrundlage: web-first vs. native-first vs. hybrid (ein Kern, beide Ziele)

### Takeaway
Die Faktenlage spricht für einen WebGPU/WGSL-zentrierten Solver, der sowohl im Browser als auch in einer Desktop-Hülle läuft; die eigentliche Richtungsentscheidung ist die UI-/Sprachwahl: (A) TypeScript-Web-App (PWA) + Tauri-Hülle für Windows oder (B) Rust-Kern (wgpu) mit egui nativ und als WASM. A maximiert Reichweite, Einbettbarkeit und UI-Komfort bei minimalem Distributionsaufwand; B liefert den saubersten Headless-/CLI-/Test-Pfad und native Leistung ohne Browser-Sandbox, kostet aber Web-UI-Qualität (Canvas-UI) und mehr Eigenbau.

### Cited Findings (verdichtet aus den Abschnitten oben)
- WebGPU-Verfügbarkeit: 86,83 % voll (caniuse) bzw. 83,45 % gemessen (Web3DSurvey), Windows 87,95 %, iOS 88,83 %, Android 75,11 %, Linux 18,62 %. — [caniuse](https://caniuse.com/webgpu); [web3dsurvey](https://web3dsurvey.com/webgpu)
- Gleiche WGSL-Shader laufen in Browser-WebGPU und nativ über wgpu (Vulkan/Metal/DX12); wgpu 30.0.2 aktuell, Major-Release ca. alle 3 Monate mit Breaking Changes. — [gfx-rs/wgpu releases](https://github.com/gfx-rs/wgpu/releases)
- Produktive Vorbilder: Figma (C++-Kern → WASM + nativ, WebGPU mit WebGL-Fallback, Web-UI); Rerun (Rust + egui + wgpu, nativ + Web aus einer Codebasis). — [Figma Blog](https://www.figma.com/blog/figma-rendering-powered-by-webgpu/); [rerun ARCHITECTURE.md](https://github.com/rerun-io/rerun/blob/main/ARCHITECTURE.md)
- Tauri 2.12.x: WebView2 auf Windows 11 vorinstalliert und selbstaktualisierend; Linux-WebKitGTK ohne belegtes WebGPU. — [Tauri Webview Versions](https://v2.tauri.app/reference/webview-versions/); [WebKit Bug 306223](https://bugs.webkit.org/show_bug.cgi?id=306223)
- Dateizugriff im Browser (File System Access API) nur in Chromium-Desktop (≈ 31 % global). — [caniuse](https://caniuse.com/native-filesystem-api)
- WASM-Threads erfordern Cross-Origin-Isolation; statische Hoster wie GitHub Pages können die Header nicht setzen. — [web.dev](https://web.dev/articles/webassembly-threads); [GitHub Discussion 13309](https://github.com/orgs/community/discussions/13309)
- Compute-Shader gibt es in keinem WebGL2-Fallback (Three.js, TypeGPU, wgpu-WebGL2-Limits). — [three.js forum](https://discourse.threejs.org/t/tsl-and-webgl2-vs-webgpu/87974); [TypeGPU 0.12](https://docs.swmansion.com/TypeGPU/blog/typegpu-012/); [ggez PR 1249](https://www.github.com/ggez/ggez/pull/1249)
- Signing für EU-Einzelentwickler: Store-MSIX kostenlos; Artifact Signing nicht verfügbar; OV 150–300 $/Jahr; SignPath für OSS kostenlos. — [Microsoft Learn](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options)
- Der Originalautor hat Energy2D selbst durch eine "cloud-native" Version 2.0 ersetzt und den Java-Code eingestellt. — [IFI multiphysics](https://github.com/Institute-for-Future-Intelligence/multiphysics)

### Inferences (Vergleich der drei Strategien)

| Kriterium | Web-first (TS + WebGPU, PWA; optional Tauri) | Native-first (Rust + wgpu + egui/iced, nur Desktop) | Hybrid (Rust-Kern + wgpu; Ziele: nativ und WASM) |
|---|---|---|---|
| Distribution Windows | URL öffnen; optional 1–12 MB Tauri-Installer; kein Runtime-Install | Einzelne .exe (statisch gelinkt), Signing nötig | beides |
| Reichweite (macOS, Linux, Tablets, LMS-Einbettung) | sehr hoch (alles mit WebGPU-Browser); iframe-Einbettung trivial | Desktop-Builds je OS; keine Tablets/Einbettung | hoch, aber Web-UI als Canvas (egui) oder zweite UI nötig |
| Solver-Leistung | WebGPU-Compute ≈ native GPU-Leistung für Stencils; Browser-Limits/async Readback | volle Kontrolle, sync Readback, native Features | wie nativ bzw. wie Web je Ziel |
| CPU-f64-Referenz/Headless/CLI | in TS/WASM möglich, Headless nur via Node/Deno/Headless-Browser | ideal (cargo test, rayon, CLI) | ideal |
| UI-Produktivität (Panels, Graphen, i18n, A11y) | am höchsten (DOM, riesiges Ökosystem) | egui schnell für Tools, aber Eigenbau bei Look/i18n | egui in beiden Zielen oder Web-UI + WASM-Kern (komplexere Brücke) |
| Testbarkeit GPU-Code in CI | Headless Chrome + SwiftShader/lavapipe | wgpu + WARP/lavapipe, `cargo nextest` | beide |
| Langzeitrisiko | Web-Standards stabil; Framework-Churn im Frontend | wgpu/egui pre-1.0-Brüche; Rust-Toolchain stabil | Summe aus beidem, aber Kern bleibt portabel |
| Einstiegshürde für Mitwirkende/Lehrende | niedrig (TS/JS) | höher (Rust) | höher |

- Eine tragfähige Hybrid-Variante mit geringem Doppelaufwand: Solver ausschließlich in WGSL + dünne Orchestrierung; Orchestrierung und Dokumentmodell entweder (i) in TypeScript (Web + Tauri-Webview teilen 100 % Code; Headless via Deno/Node-WebGPU oder Headless-Chrome) oder (ii) in Rust (wgpu nativ + WASM; UI per egui überall oder Web-UI über wasm-bindgen). Variante (i) ist für "Windows 11 zuerst, einfach verteilbar, Browser/Tablets erwünscht" der kürzeste Weg zum Produkt; Variante (ii) ist die robustere Basis, wenn Batch/Parameter-Sweeps, f64-Referenz und maximale Kontrolle Priorität haben.
- Der WGSL-Solver ist in beiden Varianten identisch und damit die "sichere Investition"; die UI-/Sprachwahl lässt sich nach einem 1–2-wöchigen Prototyp (Wärmeleitung + Colormap + ein Probe-Graph in beiden Stacks) faktenbasiert treffen.
- WebGL2-Fallback: nicht in Version 1 einplanen; stattdessen klare "WebGPU erforderlich"-Erkennung mit Hinweis (Chrome/Edge/Safari 26/Firefox-Windows) und optional CPU-WASM-Modus mit kleinem Gitter.

### Gaps
- Keine eigenen Messungen: WASM-Größe/Startzeit eines Rust+wgpu+egui-Builds, WebGPU-Verhalten in WebView2/WKWebView unter Tauri, reale Substep-Raten eines WGSL-Wärme-/Konvektionslösers auf iGPU vs. dGPU — alle drei sollten per Prototyp vor der endgültigen Stack-Entscheidung erhoben werden.
- Zielgruppen-Hardware (Schul-PCs/iGPUs, verwaltete Browser mit GPU-Blocklist) ist nicht erhoben; sie bestimmt, wie wichtig der CPU-Fallback ist.
- Technischer Aufbau von Energy2D 2.0 (direkter Vergleichsmaßstab) unbekannt.
