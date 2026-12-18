import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { HeatApi } from "../../../src/api/api";
import kombiKleinbus from "../../../src/core/project/examples/kombi-kleinbus.heat2d-project.json?raw";
import App from "../../../src/ui/App.svelte";

// Task_79: Beispielprojekt „Kombi gegen Kleinbus im Windkanal“ auf der GPU. „Alle rechnen“ (case.run) mit den
// Lauf-Einstellungen der Datei; Plausibilität ohne absolute Widerstandsbeiwerte: Hinter dem Kleinbus (hohes,
// steiles Heck, größere Ablösung) ist der Nachlauf größer – im unteren Kanalteil hinter dem Fahrzeug strömt
// weniger Luft durch (V1), über dem höheren Dach strömt die verdrängte Luft schneller (U1) als über dem Kombi.
// Beide Varianten ohne Warnung der Genauigkeitsampel und in vertretbarer Zeit.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;
let api: HeatApi | null = null;

const memoryStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const waitFor = async (cond: () => boolean, ms = 30_000, what = "") => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error(`Zeitüberschreitung ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
  api = null;
});

interface Sensor {
  id: string;
  value: number | null;
  mean: number | null;
  series: { t: number[]; v: (number | null)[] };
}
interface Result {
  time: number;
  backend: string;
  accuracy: { level: string; checks: unknown };
  sensors: Sensor[];
}

/** Mittel der zweiten Hälfte der Zeitreihe (nach dem Anlaufen der Strömung) */
const lateMean = (s: Sensor) => {
  const t1 = s.series.t[s.series.t.length - 1] ?? 0;
  const v = s.series.v.filter((x, i) => x !== null && (s.series.t[i] ?? 0) >= t1 / 2) as number[];
  return v.reduce((a, x) => a + x, 0) / v.length;
};

describe("Kombi gegen Kleinbus im Windkanal (GPU)", () => {
  it("Alle rechnen: Kleinbus mit größerem Nachlauf, beide ohne Warnung", async () => {
    host = document.createElement("div");
    host.style.width = "1440px";
    host.style.height = "900px";
    document.body.append(host);
    app = mount(App, {
      target: host,
      props: {
        storage: memoryStorage(),
        initialLocale: "de",
        autoplay: false,
        onApi: (a: HeatApi) => (api = a),
      },
    });
    flushSync();
    await waitFor(() => api !== null);
    const a = api as HeatApi;
    expect((await a.call("project.load", { project: JSON.parse(kombiKleinbus) })).ok).toBe(true);
    const t0 = performance.now();
    const run = (await a.call("case.run", { all: true })) as {
      ok: boolean;
      value: { cases: { id: string; status: string; error?: string }[] };
    };
    const wall = (performance.now() - t0) / 1000;
    expect(run.ok).toBe(true);
    expect(run.value.cases.map((c) => c.status)).toEqual(["computed", "computed"]);
    const res = (await a.call("case.results", { full: true })) as {
      value: { cases: { id: string; result: Result }[] };
    };
    const [k, b] = res.value.cases.map((c) => c.result) as [Result, Result];
    const s = (r: Result, id: string) => r.sensors.find((x) => x.id === id) as Sensor;
    const info = {
      wall,
      kombi: { U1: lateMean(s(k, "U1")), V1: lateMean(s(k, "V1")), T1: lateMean(s(k, "T1")) },
      kleinbus: { U1: lateMean(s(b, "U1")), V1: lateMean(s(b, "V1")), T1: lateMean(s(b, "T1")) },
      acc: [k.accuracy, b.accuracy],
    };
    console.log(JSON.stringify(info));
    for (const r of [k, b]) {
      expect(r.backend).toBe("gpu");
      expect(r.accuracy.level, JSON.stringify(r.accuracy.checks)).toBe("ok");
    }
    expect(info.kleinbus.V1).toBeLessThan(info.kombi.V1);
    expect(info.kleinbus.U1).toBeGreaterThan(info.kombi.U1);
    // vertretbare Zeit: beide Varianten zusammen unter 3 min Wandzeit
    expect(wall).toBeLessThan(180);
  }, 400_000);
});
