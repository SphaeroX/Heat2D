// Task_26: Verlauf im CPU-Rechenkern (Research 8.2). Folge `frame({ steps: 3 })`: 30 Bilder gegen
// 11 + Sichern + 7 + Zurücksetzen + 19 – theta, Sensoren, Bilanz, Thermostate, Zeit und Schrittzahl jedes
// Bilds bitgleich; zusätzlich Zurücksetzen in eine Fremdinstanz (Zustand übertragen).
import { describe, expect, it } from "vitest";
import { sceneSensors } from "../../../../src/core/scene/sensors";
import { parseScene } from "../../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { GALLERY } from "../../../../src/gallery/examples";
import { CpuEngine, type CpuFrame } from "../../../../src/sim/cpu/engine";
import { scene, shape } from "../raster/helpers";

function gallery(id: string, n = 40): SceneDocument {
  const g = GALLERY.find((x) => x.id === id);
  if (!g) throw new Error(id);
  const d = parseScene(g.file);
  const ny = Math.max(8, Math.round((n * d.domain.height) / d.domain.width));
  return { ...d, grid: { nx: n, ny } };
}

function thermostat(): SceneDocument {
  const L = 0.05;
  const robin = { type: "robin" as const, h: 10, Tinf: 278.15 };
  return {
    ...scene({
      domain: { width: L, height: L },
      grid: { nx: 16, ny: 16 },
      background: { material: "copper" },
      initialTemperature: 278.15,
      boundary: { west: robin, east: robin, south: robin, north: robin },
      shapes: [
        shape(
          { kind: "rect", width: L, height: L },
          { x: L / 2, y: L / 2 },
          {
            role: {
              kind: "heater",
              power: 100,
              thermostat: { sensor: "T1", mode: "pi", setpoint: 293.15, kp: 0.5, ti: 600 },
            },
          },
        ),
      ],
    }),
    sensors: [{ id: "T1", name: "Block", kind: "thermometer", x: L / 2, y: L / 2 }],
  };
}

async function engine(doc: SceneDocument, limit = Number.POSITIVE_INFINITY) {
  const e = new CpuEngine();
  await e.setScene(doc, true);
  e.setProbe(sceneSensors(doc).map((s) => s as never));
  e.setTimeLimit(limit);
  e.setHistoryBudget(64 * 2 ** 20);
  return e;
}

const key = (f: CpuFrame | null) => {
  if (!f) throw new Error("kein Bild");
  return {
    theta: Array.from(new Uint8Array(f.theta.buffer)),
    sensors: Array.from(new Uint8Array(f.sensors.buffer)),
    energy: f.energy,
    thermostats: f.thermostats,
    time: f.time,
    stepCount: f.stepCount,
  };
};

const SCENES: [string, () => SceneDocument, number?][] = [
  ["Leitung (Kupferstab)", () => gallery("kupferstab")],
  ["Thermostat PI", thermostat],
  ["Sonne mit Tagesgang", () => gallery("sonne", 32)],
  ["Flächenstrahlung", () => gallery("infrarot", 32)],
];

describe("CpuEngine Verlauf", () => {
  for (const [name, make, limit] of SCENES) {
    it(`${name}: Fortsetzung bitgleich zum ununterbrochenen Lauf, auch in einer Fremdinstanz`, async () => {
      const doc = make();
      const ref = await engine(doc, limit);
      const want: ReturnType<typeof key>[] = [];
      for (let i = 0; i < 30; i++) want.push(key(await ref.frame({ steps: 3, arrows: null })));

      const a = await engine(doc, limit);
      for (let i = 0; i < 11; i++) await a.frame({ steps: 3, arrows: null });
      const entry = a.historyCapture();
      expect(entry.time).toBe(want[10]?.time);
      for (let i = 0; i < 7; i++) await a.frame({ steps: 3, arrows: null });
      const back = a.historyRestore(entry.id);
      expect(back?.id).toBe(entry.id);
      // Anzeige am Verlaufspunkt ohne Rechnen
      expect(key(await a.frame({ steps: 0, arrows: null }))).toEqual({ ...want[10] });
      for (let i = 11; i < 30; i++)
        expect(key(await a.frame({ steps: 3, arrows: null })), `${i}`).toEqual(want[i]);

      // Fremdinstanz: Zustand exportieren und in einer neuen Engine einsetzen
      const b = await engine(doc, limit);
      await b.frame({ steps: 3, arrows: null });
      b.historyImport(a.historyExport(entry.id));
      for (let i = 11; i < 30; i++)
        expect(key(await b.frame({ steps: 3, arrows: null })), `fremd ${i}`).toEqual(want[i]);
    }, 60_000);
  }

  it("Zeitgrenze des Planers mit verkürztem Schritt: bitgleich", async () => {
    const doc = gallery("kupferstab");
    const probe = await engine(doc);
    for (let i = 0; i < 14; i++) await probe.frame({ steps: 3, arrows: null });
    const f = await probe.frame({ steps: 3, arrows: null });
    const limit = (f?.time ?? 0) * 1.37;
    const ref = await engine(doc, limit);
    const want: ReturnType<typeof key>[] = [];
    for (let i = 0; i < 30; i++) want.push(key(await ref.frame({ steps: 3, arrows: null })));
    const a = await engine(doc, limit);
    for (let i = 0; i < 11; i++) await a.frame({ steps: 3, arrows: null });
    const e = a.historyCapture();
    for (let i = 0; i < 7; i++) await a.frame({ steps: 3, arrows: null });
    a.historyRestore(e.id);
    for (let i = 11; i < 30; i++)
      expect(key(await a.frame({ steps: 3, arrows: null })), `${i}`).toEqual(want[i]);
  });

  it("Budget: Plätze aus 8 B je Zelle, ältester wird überschrieben; Grenzen leeren den Verlauf", async () => {
    const doc = gallery("kupferstab");
    const e = await engine(doc);
    const n = doc.grid.nx * doc.grid.ny;
    e.setHistoryBudget(n * 8 * 5);
    for (let i = 0; i < 8; i++) {
      await e.frame({ steps: 1, arrows: null });
      e.historyCapture();
    }
    const info = e.historyInfo();
    expect(info.supported).toBe(true);
    expect(info.entries.length).toBe(5);
    expect(info.usedBytes).toBeLessThanOrEqual(info.budgetBytes);
    // Zukunft verwerfen
    e.historyTruncate(info.entries[1]?.id as number);
    expect(e.historyInfo().entries.length).toBe(2);
    // Reset leert
    e.reset();
    expect(e.historyInfo().entries.length).toBe(0);
    // zu kleines Budget
    e.setHistoryBudget(n * 8 * 3);
    expect(e.historyInfo().supported).toBe(false);
    expect(e.historyInfo().reason).toBe("budget");
  });

  it("physikalische Szenenänderung und Moduswechsel leeren den Verlauf, reine Sensoränderung nicht", async () => {
    const doc = gallery("kupferstab");
    const e = await engine(doc);
    await e.frame({ steps: 1, arrows: null });
    e.historyCapture();
    await e.setScene({ ...doc, name: "anders", sensors: [] }, false);
    expect(e.historyInfo().entries.length).toBe(1);
    await e.setScene({ ...doc, initialTemperature: doc.initialTemperature + 1 }, false);
    expect(e.historyInfo().entries.length).toBe(0);
    e.historyCapture();
    e.setMode("accurate");
    expect(e.historyInfo().entries.length).toBe(0);
  });
});
