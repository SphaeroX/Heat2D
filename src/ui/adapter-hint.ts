// Adapter-Hinweis (Task_68): Auf Systemen mit integrierter und dedizierter GPU (Notebooks) kann WebGPU die
// integrierte wählen, wenn Windows der App „Energiesparen“ zuweist – die Rechnung läuft dann um ein Vielfaches
// langsamer. WebGPU allein verrät nicht, ob eine zweite GPU existiert; die Desktop-App liest dazu die
// Grafikkarten des Systems (Rust-Kommando `system_gpus`). Rein und ohne DOM, damit testbar.

export type GpuClass = "integrated" | "discrete" | "unknown";

const DISCRETE = [/nvidia|geforce|quadro|\btesla\b|\brtx\b/i, /radeon\s*(rx|pro)\b/i, /\barc\b.*\ba\d{3}/i];
const INTEGRATED = [
  /intel.*\b(uhd|iris|hd)\b/i,
  /radeon(\(tm\))?\s*(\d{3,4}m\s*)?graphics/i,
  /vega\s*\d+\s*graphics/i,
];

/** Einordnung eines Grafikkarten-Namens (Windows-Gerätename) */
export function classifyGpu(name: string): GpuClass {
  if (DISCRETE.some((r) => r.test(name))) return "discrete";
  if (INTEGRATED.some((r) => r.test(name))) return "integrated";
  return "unknown";
}

const vendorOf = (name: string): string =>
  /nvidia|geforce|quadro/i.test(name)
    ? "nvidia"
    : /amd|radeon/i.test(name)
      ? "amd"
      : /intel/i.test(name)
        ? "intel"
        : "";

/**
 * Hinweis, wenn der aktive WebGPU-Adapter die integrierte GPU ist, obwohl eine dedizierte eines anderen
 * Herstellers vorhanden ist; sonst null (auch ohne Systemliste oder bei gleichem Hersteller, wo der Herstellername
 * allein nicht entscheidet).
 */
export function adapterHint(
  active: { vendor: string; architecture: string },
  systemGpus: readonly string[] | null,
): { discrete: string } | null {
  if (!systemGpus || systemGpus.length < 2) return null;
  const vendor = active.vendor.toLowerCase();
  if (vendor !== "intel" && vendor !== "amd") return null;
  const discrete = systemGpus.filter((n) => classifyGpu(n) === "discrete");
  // gleicher Hersteller hat auch eine dedizierte GPU: nicht unterscheidbar → kein Hinweis
  if (discrete.some((n) => vendorOf(n) === vendor)) return null;
  const other = discrete.find((n) => vendorOf(n) !== vendor);
  return other ? { discrete: other } : null;
}
