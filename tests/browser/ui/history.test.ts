import { mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HistoryInfo } from "../../../src/sim/history/ring";
import App from "../../../src/ui/App.svelte";
import type { Runtime } from "../../../src/ui/runtime";

// Task_26, Laufzeitebene in der echten App (GPU und CPU-Modus): Anhalten legt einen Eintrag an, Spulen zeigt
// den damaligen Zustand (Feld bitgleich zur Anzeige beim Anhalten, Sensorverlauf unverändert), Weiterrechnen
// neben der Gegenwart verwirft die Zukunft (Einträge, Sensorverlauf) und ist bitgleich wiederholbar.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let rt: Runtime | null = null;

const memoryStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

function start(cpu: boolean) {
  host = document.createElement("div");
  host.style.width = "1440px";
  host.style.height = "900px";
  document.body.append(host);
  const set = (r: Runtime | null) => {
    rt = r;
  };
  app = mount(App, {
    target: host,
    props: {
      ...(cpu ? { nav: {} } : {}),
      storage: memoryStorage(),
      initialLocale: "de",
      autoplay: true,
      onRuntime: set,
      onCpuRuntime: set,
    },
  });
}

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
  rt = null;
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (cond: () => boolean, ms = 20_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await sleep(20);
  }
};
const info = (r: Runtime) => (r as unknown as { history: { info: HistoryInfo } }).history.info;
const bytes = async (r: Runtime) => {
  const f = await r.readField();
  return new Uint8Array((f?.theta ?? new Float32Array()).buffer.slice(0));
};

for (const cpu of [false, true]) {
  describe(`Verlauf in der App (${cpu ? "CPU-Modus" : "GPU"})`, () => {
    it("Anhalten, Spulen, Weiterrechnen ab früherem Zeitpunkt (bitgleich wiederholbar)", async () => {
      start(cpu);
      await waitFor(() => rt !== null);
      const r = rt as Runtime;
      await waitFor(() => info(r).supported);
      await sleep(1200);
      r.setRunning(false);
      await waitFor(() => info(r).entries.length >= 1);
      await sleep(400);
      const H = info(r).entries.at(-1) as HistoryInfo["entries"][number];
      const fH = await bytes(r);
      expect(info(r).cursor).toBeNull();

      r.setRunning(true);
      await sleep(800);
      r.setRunning(false);
      await waitFor(() => (info(r).entries.at(-1)?.id ?? 0) > H.id);
      await sleep(300);
      const later = info(r).entries.at(-1) as HistoryInfo["entries"][number];
      expect(later.time).toBeGreaterThan(H.time);
      const rows = r.log.length;

      const e = await r.historySeek({ entry: H.id });
      expect(e?.time).toBe(H.time);
      expect(info(r).cursor).toBe(H.id);
      await sleep(400);
      expect(await bytes(r)).toEqual(fH);
      expect(r.log.length).toBe(rows);
      // Schritt vor/zurück (seit Task_43 bildgenau: ein Schritt vor kann im selben Eintrag bleiben)
      expect((await r.historyStep(1))?.time).toBeGreaterThan(H.time);
      expect((await r.historyStep(-1))?.id).toBe(H.id);

      // Weiterrechnen: Zukunft verworfen, Sensorverlauf abgeschnitten
      for (let k = 0; k < 3; k++) r.stepOnce();
      await waitFor(() => info(r).cursor === null);
      expect(info(r).entries.every((x) => x.id <= H.id)).toBe(true);
      await sleep(500);
      const f3 = await bytes(r);
      expect(f3).not.toEqual(fH);
      expect(r.log.length === 0 || (r.log.times().at(-1) ?? 0) >= H.time).toBe(true);

      // noch einmal ab H: gleiche Fortsetzung
      await r.historySeek({ entry: H.id });
      await sleep(300);
      expect(await bytes(r)).toEqual(fH);
      for (let k = 0; k < 3; k++) r.stepOnce();
      await sleep(500);
      expect(await bytes(r)).toEqual(f3);
    }, 60_000);
  });
}
