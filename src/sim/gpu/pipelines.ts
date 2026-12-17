// Pipeline-Ablage je Device (Task_68): Pipelines werden über „Rezepte“ (Schlüssel + Deskriptor-Bauer) erzeugt und
// je Device einmal abgelegt. `prewarmPipelines` baut sie parallel mit `create…PipelineAsync` vor (Übersetzung in
// Worker-Threads des GPU-Prozesses, ohne dessen Hauptthread zu blockieren); die Module holen sie danach synchron
// (`computePipeline`/`renderPipeline`) – Treffer ohne GPU-Arbeit, sonst wie bisher synchron erzeugt. Gleicher
// WGSL-Text, gleicher Einstiegspunkt, gleiches Layout → gleiche Rechnung (bitgleich zum synchronen Weg).
// Bind-Group-Layouts und Shader-Module liegen ebenfalls je Device in der Ablage, damit Bind-Gruppen der Module und
// vorgebaute Pipelines dieselben Layout-Objekte nutzen. Neues Device (Geräteverlust) = neue, leere Ablage.

/**
 * GPUShaderStage-Werte (WebGPU-Spezifikation) als Konstanten: Rezepte und Layout-Deskriptoren entstehen beim
 * Laden des Moduls, auch ohne WebGPU (CPU-Modus, Node-Tests) – dort gibt es `GPUShaderStage` nicht.
 */
export const STAGE = { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 } as const;

export interface ComputeRecipe {
  readonly kind: "compute";
  /** eindeutig je WGSL-Text, Einstiegspunkt, Layout und Konstanten */
  readonly key: string;
  build(device: GPUDevice): GPUComputePipelineDescriptor;
}

export interface RenderRecipe {
  readonly kind: "render";
  /** eindeutig je WGSL-Text, Einstiegspunkten, Layout und Zielformat */
  readonly key: string;
  build(device: GPUDevice): GPURenderPipelineDescriptor;
}

export type PipelineRecipe = ComputeRecipe | RenderRecipe;

export interface PipelineStats {
  /** synchron erzeugte Pipelines (kein Treffer in der Ablage) */
  sync: number;
  /** vorgebaute Pipelines (asynchron) */
  async: number;
  /** Treffer beim synchronen Abholen */
  hits: number;
  /** Rezepte, deren Vorbau scheiterte (der synchrone Weg meldet den Fehler wie bisher) */
  failed: string[];
}

export interface PrewarmResult {
  /** neu vorgebaut */
  built: number;
  /** schon vorhanden */
  cached: number;
  failed: string[];
}

interface Store {
  pipes: Map<string, GPUComputePipeline | GPURenderPipeline>;
  pending: Map<string, Promise<boolean>>;
  modules: Map<string, GPUShaderModule>;
  layouts: Map<string, GPUBindGroupLayout>;
  stats: PipelineStats;
}

const stores = new WeakMap<GPUDevice, Store>();

function store(device: GPUDevice): Store {
  let s = stores.get(device);
  if (!s) {
    s = {
      pipes: new Map(),
      pending: new Map(),
      modules: new Map(),
      layouts: new Map(),
      stats: { sync: 0, async: 0, hits: 0, failed: [] },
    };
    stores.set(device, s);
  }
  return s;
}

export const computeRecipe = (key: string, build: ComputeRecipe["build"]): ComputeRecipe => ({
  kind: "compute",
  key,
  build,
});

export const renderRecipe = (key: string, build: RenderRecipe["build"]): RenderRecipe => ({
  kind: "render",
  key,
  build,
});

/** Shader-Modul je Device und Text (ein Modul für alle Einstiegspunkte). */
export function shaderModule(device: GPUDevice, label: string, code: string): GPUShaderModule {
  const s = store(device);
  const k = `${label}\n${code}`;
  let m = s.modules.get(k);
  if (!m) {
    m = device.createShaderModule({ label, code });
    s.modules.set(k, m);
  }
  return m;
}

/** Bind-Group-Layout je Device und Deskriptor (gleicher Deskriptor → dasselbe Objekt). */
export function bindGroupLayout(device: GPUDevice, desc: GPUBindGroupLayoutDescriptor): GPUBindGroupLayout {
  const s = store(device);
  const k = JSON.stringify(desc);
  let l = s.layouts.get(k);
  if (!l) {
    l = device.createBindGroupLayout(desc);
    s.layouts.set(k, l);
  }
  return l;
}

/** Pipeline-Layout aus Bind-Group-Layout-Deskriptoren (Layouts aus der Ablage). */
export function pipelineLayout(
  device: GPUDevice,
  descs: readonly GPUBindGroupLayoutDescriptor[],
): GPUPipelineLayout {
  return device.createPipelineLayout({ bindGroupLayouts: descs.map((d) => bindGroupLayout(device, d)) });
}

function take<T extends GPUComputePipeline | GPURenderPipeline>(
  device: GPUDevice,
  recipe: PipelineRecipe,
  create: () => T,
): T {
  const s = store(device);
  const hit = s.pipes.get(recipe.key);
  if (hit) {
    s.stats.hits++;
    return hit as T;
  }
  const p = create();
  s.pipes.set(recipe.key, p);
  s.stats.sync++;
  return p;
}

/** Compute-Pipeline aus der Ablage, sonst synchron erzeugt (und abgelegt). */
export function computePipeline(device: GPUDevice, recipe: ComputeRecipe): GPUComputePipeline {
  return take(device, recipe, () => device.createComputePipeline(recipe.build(device)));
}

/** Render-Pipeline aus der Ablage, sonst synchron erzeugt (und abgelegt). */
export function renderPipeline(device: GPUDevice, recipe: RenderRecipe): GPURenderPipeline {
  return take(device, recipe, () => device.createRenderPipeline(recipe.build(device)));
}

/**
 * Baut die Rezepte parallel asynchron vor. Läuft schon ein Vorbau desselben Schlüssels, wird auf ihn gewartet.
 * Wirft nie: gescheiterte Rezepte (Übersetzungsfehler, Geräteverlust) stehen in `failed`.
 */
export async function prewarmPipelines(
  device: GPUDevice,
  recipes: readonly PipelineRecipe[],
): Promise<PrewarmResult> {
  const s = store(device);
  const res: PrewarmResult = { built: 0, cached: 0, failed: [] };
  const jobs = recipes.map(async (r) => {
    if (s.pipes.has(r.key)) {
      res.cached++;
      return;
    }
    let job = s.pending.get(r.key);
    if (!job) {
      job = (async () => {
        try {
          const p =
            r.kind === "compute"
              ? await device.createComputePipelineAsync(r.build(device))
              : await device.createRenderPipelineAsync(r.build(device));
          if (!s.pipes.has(r.key)) {
            s.pipes.set(r.key, p);
            s.stats.async++;
          }
          return true;
        } catch {
          s.stats.failed.push(r.key);
          return false;
        } finally {
          s.pending.delete(r.key);
        }
      })();
      s.pending.set(r.key, job);
    }
    if (await job) res.built++;
    else res.failed.push(r.key);
  });
  await Promise.all(jobs);
  return res;
}

/** true, wenn alle Rezepte in der Ablage liegen (Bereit-Zustand). */
export function pipelinesReady(device: GPUDevice, recipes: readonly PipelineRecipe[]): boolean {
  const s = stores.get(device);
  return !!s && recipes.every((r) => s.pipes.has(r.key));
}

/** Zähler der Ablage (Kopie). */
export function pipelineStats(device: GPUDevice): PipelineStats {
  const s = store(device).stats;
  return { ...s, failed: [...s.failed] };
}
