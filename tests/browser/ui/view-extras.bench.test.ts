import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import App from "../../../src/ui/App.svelte";
import type { SimRuntime } from "../../../src/ui/sim-runtime";
import { VIEW_SETTINGS_STORAGE_KEY } from "../../../src/ui/view-settings";

// Task_33 Abnahme: alle Zusatzansichten zusammen kosten ≤ 7 % Schrittrate (Strömungsbeispiel, Zeiger über
// dem Feld, also auch der Feldleser). Median der Schrittrate über 4 s nach 3 s Einlauf, aus und an dreimal im
// Wechsel, verglichen werden die Mediane der drei Läufe.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let runtime: SimRuntime | null = null;

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
  runtime = null;
});

const waitFor = async (cond: () => boolean, ms = 30_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 25));
  }
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid=${id}]`);

async function measure(view: Record<string, unknown>): Promise<number> {
  const m = new Map<string, string>([[VIEW_SETTINGS_STORAGE_KEY, JSON.stringify(view)]]);
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  const el = host;
  app = mount(App, {
    target: host,
    props: {
      storage: {
        getItem: (k: string) => m.get(k) ?? null,
        setItem: (k: string, v: string) => void m.set(k, v),
      },
      initialLocale: "de",
      autoplay: true,
      onRuntime: (rt: SimRuntime | null) => (runtime = rt),
    },
  });
  await waitFor(() => runtime !== null && q(el, "file-menu") !== null);
  q(el, "file-menu")?.click();
  flushSync();
  await waitFor(() => q(el, "file-gallery") !== null);
  q(el, "file-gallery")?.click();
  flushSync();
  await waitFor(() => q(el, "gallery-open-kanal") !== null);
  q(el, "gallery-open-kanal")?.click();
  flushSync();
  const f = (el.querySelector(".ed-field") as HTMLElement).getBoundingClientRect();
  q(el, "field-viewport")?.dispatchEvent(
    new PointerEvent("pointermove", {
      bubbles: true,
      clientX: f.left + f.width / 2,
      clientY: f.top + f.height / 2,
      pointerType: "mouse",
    }),
  );
  flushSync();
  await sleep(3000);
  const rt = runtime as unknown as { sps: number };
  const s: number[] = [];
  for (let k = 0; k < 16; k++) {
    await sleep(250);
    if (Number.isFinite(rt.sps)) s.push(rt.sps);
  }
  unmount(app);
  app = null;
  host.remove();
  host = null;
  runtime = null;
  s.sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? Number.NaN;
}

describe("Zusatzansichten: Kosten (Task_33)", () => {
  it("alle an ≤ 7 % langsamer als alle aus", async () => {
    const all = {
      fluxLines: true,
      velocityArrows: true,
      rulers: true,
      grid: true,
      viewFactors: true,
      sunRays: true,
    };
    const off: number[] = [];
    const on: number[] = [];
    for (let r = 0; r < 3; r++) {
      off.push(await measure({}));
      on.push(await measure(all));
    }
    const med = (x: number[]) => [...x].sort((p, q) => p - q)[1] as number;
    const a = med(off);
    const b = med(on);
    console.log(
      `Schrittrate aus ${off.map((x) => x.toFixed(1)).join("/")}, an ${on.map((x) => x.toFixed(1)).join("/")} → ${((1 - b / a) * 100).toFixed(1)} %`,
    );
    expect(b / a).toBeGreaterThanOrEqual(0.93);
  }, 200_000);
});
