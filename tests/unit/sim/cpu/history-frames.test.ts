// Task_43: Verlauf Stufe 2 im CPU-Rechenkern (f64). Orakel ist der ununterbrochene Lauf derselben Szene mit
// derselben Bildfolge (Research 1): Jede Bildposition im Fenster – Schlüssel und Journal-Bilder dazwischen –
// muss nach `historyGoto` bitgleich zum Durchlauf sein (θ, Sensoren, Bilanz, Thermostate, Zeit, Schrittzahl),
// auch rückwärts Bild für Bild (Bisektion mit Arbeitsplätzen) und nach dem Weiterrechnen ab einer
// Zwischenposition. Szenenstände (Variante B): Bearbeiten legt einen neuen Stand an, Spulen in einen älteren
// Stand rechnet mit dessen Szene weiter; Vorschaubild = Blockmittel des Feldes.
import { describe, expect, it } from "vitest";
import { sceneSensors } from "../../../../src/core/scene/sensors";
import { parseScene } from "../../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { GALLERY } from "../../../../src/gallery/examples";
import { CpuEngine, type CpuFrame, type FrameRequest } from "../../../../src/sim/cpu/engine";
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

async function engine(doc: SceneDocument) {
  const e = new CpuEngine();
  await e.setScene(doc, true);
  e.setProbe(sceneSensors(doc).map((s) => s as never));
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

/** Bildfolge: wechselnde Schrittzahl, in Bild 7 und 8 ein Wärmetropfer (Eingabe gehört ins Journal) */
function request(doc: SceneDocument, i: number): FrameRequest {
  const brush =
    i === 7 || i === 8
      ? { x: doc.domain.width * 0.3, y: doc.domain.height * 0.5, radius: doc.domain.width * 0.08, power: 40 }
      : null;
  return { steps: 1 + (i % 3), arrows: null, brush };
}

const N = 30;
/** Schlüssel nach diesen Bildern (wie der Controller: Sichern nach dem Bild) */
const KEYS = [4, 14, 24];
const FIRST = 4;

async function recorded(doc: SceneDocument) {
  const ref = await engine(doc);
  const want: ReturnType<typeof key>[] = [];
  for (let i = 0; i < N; i++) want.push(key(await ref.frame(request(doc, i))));
  const a = await engine(doc);
  a.setSceneStates(true);
  const ids: number[] = [];
  for (let i = 0; i < N; i++) {
    await a.frame(request(doc, i));
    if (KEYS.includes(i)) ids.push(a.historyCapture().id);
  }
  return { a, want, ids };
}

/** (Eintrag, Bild) → Index in `want`; die Einträge gehören der Reihe nach zu KEYS */
function positions(a: CpuEngine) {
  const out: { id: number; k: number; i: number }[] = [];
  a.historyInfo().entries.forEach((e, n) => {
    const base = KEYS[n] as number;
    out.push({ id: e.id, k: 0, i: base });
    (e.frames ?? []).forEach((_, k) => {
      out.push({ id: e.id, k: k + 1, i: base + k + 1 });
    });
  });
  return out;
}

const SCENES: [string, () => SceneDocument][] = [
  ["Leitung mit Wärmetropfer (Kupferstab)", () => gallery("kupferstab")],
  ["Thermostat PI", thermostat],
  ["Sonne mit Tagesgang", () => gallery("sonne", 32)],
  ["Flächenstrahlung", () => gallery("infrarot", 32)],
];

describe("CpuEngine Verlauf Stufe 2: exakte Zwischenpositionen", () => {
  for (const [name, make] of SCENES) {
    it(`${name}: jede Bildposition bitgleich, rückwärts und vorwärts; Weiterrechnen ab einer Zwischenposition`, async () => {
      const doc = make();
      const { a, want } = await recorded(doc);
      const pos = positions(a);
      // lückenlos: Schlüssel und Bilder decken das Fenster von Bild 4 bis 29 ab
      expect(pos.map((p) => p.i)).toEqual(Array.from({ length: N - FIRST }, (_, i) => i + FIRST));
      for (const p of [...pos].reverse()) {
        const e = await a.historyGoto(p.id, p.k);
        expect(e?.time, `Zeit ${p.i}`).toBe(want[p.i]?.time);
        expect(key(await a.frame({ steps: 0, arrows: null })), `rückwärts ${p.i}`).toEqual(want[p.i]);
      }
      for (const p of pos) {
        await a.historyGoto(p.id, p.k);
        expect(key(await a.frame({ steps: 0, arrows: null })), `vorwärts ${p.i}`).toEqual(want[p.i]);
      }
      // Weiterrechnen ab Bild 9 (Zwischenposition hinter dem ersten Schlüssel): Zukunft verworfen, Fortsetzung exakt
      const mid = pos.find((p) => p.i === 9);
      if (!mid) throw new Error("Bild 9 fehlt");
      await a.historyGoto(mid.id, mid.k);
      a.historyTruncate(mid.id, mid.k);
      expect(a.historyInfo().entries.length).toBe(1);
      expect(a.historyInfo().entries[0]?.frames?.length).toBe(mid.k);
      for (let i = 10; i < N; i++)
        expect(key(await a.frame(request(doc, i))), `weiter ${i}`).toEqual(want[i]);
      // die neue Zukunft ist wieder aufgezeichnet und exakt erreichbar
      expect(a.historyInfo().entries[0]?.frames?.length).toBe(N - 1 - FIRST);
      await a.historyGoto(mid.id, 12 - FIRST);
      expect(key(await a.frame({ steps: 0, arrows: null }))).toEqual(want[12]);
    }, 120_000);
  }

  it("Wartezeit: Einzelsprung ≤ K Bilder, Rückwärtslauf ≤ K·(log₂K + 2); Messung der Wandzeit", async () => {
    const doc = gallery("kupferstab", 96);
    const a = await engine(doc);
    a.setSceneStates(true);
    const K = 24;
    const id = a.historyCapture().id;
    const t0 = performance.now();
    for (let i = 0; i < K; i++) await a.frame({ steps: 2, arrows: null });
    const frameMs = (performance.now() - t0) / K;
    expect(a.historyInfo().entries[0]?.frames?.length).toBe(K);
    let total = 0;
    let worstMs = 0;
    for (let k = K; k >= 0; k--) {
      const s = performance.now();
      await a.historyGoto(id, k);
      worstMs = Math.max(worstMs, performance.now() - s);
      expect(a.historyStats.replayed, `Bild ${k}`).toBeLessThanOrEqual(K);
      total += a.historyStats.replayed;
    }
    expect(total).toBeLessThanOrEqual(Math.ceil(K * (Math.log2(K) + 2)));
    // Wartezeit eines Sprungs: höchstens K nachgerechnete Bilder (großzügig: Faktor 3 für Laufzeitschwankung)
    expect(worstMs).toBeLessThanOrEqual(3 * K * frameMs + 100);
  }, 60_000);

  it("Partikel sind nicht nachrechenbar: das Journal endet, Spulen rastet auf Schlüssel", async () => {
    const doc = gallery("kupferstab");
    const withParticle: SceneDocument = {
      ...doc,
      particles: [
        {
          id: "p1",
          x: doc.domain.width / 2,
          y: doc.domain.height / 2,
          diameter: doc.domain.width / 50,
          material: Object.keys(doc.materials ?? {})[0] ?? "copper",
        } as never,
      ],
    };
    const a = await engine(withParticle);
    a.setSceneStates(true);
    const id = a.historyCapture().id;
    for (let i = 0; i < 4; i++) await a.frame({ steps: 1, arrows: null });
    expect(a.historyInfo().entries[0]?.frames ?? []).toEqual([]);
    expect(await a.historyGoto(id, 2)).toBeNull();
    expect((await a.historyGoto(id, 0))?.id).toBe(id);
  });
});

describe("Szenenstände (Variante B)", () => {
  it("Bearbeiten leert den Verlauf nicht; Spulen in den alten Stand rechnet mit dessen Szene exakt weiter", async () => {
    const A = gallery("kupferstab");
    const B: SceneDocument = { ...A, boundary: { ...A.boundary, east: { type: "dirichlet", T: 360 } } };
    // Orakel A: ununterbrochener Lauf mit A
    const refA = await engine(A);
    const wantA: ReturnType<typeof key>[] = [];
    for (let i = 0; i < 16; i++) wantA.push(key(await refA.frame({ steps: 2, arrows: null })));
    // Orakel B: 9 Bilder A, dann Szene B, 5 Bilder
    const refB = await engine(A);
    for (let i = 0; i < 9; i++) await refB.frame({ steps: 2, arrows: null });
    await refB.setScene(B, false);
    const wantB: ReturnType<typeof key>[] = [];
    for (let i = 0; i < 5; i++) wantB.push(key(await refB.frame({ steps: 2, arrows: null })));

    const a = await engine(A);
    a.setSceneStates(true);
    for (let i = 0; i < 6; i++) await a.frame({ steps: 2, arrows: null });
    const e1 = a.historyCapture();
    for (let i = 6; i < 9; i++) await a.frame({ steps: 2, arrows: null });
    const info = await a.setScene(B, false);
    expect(info.physicsChanged).toBe(true);
    expect(a.historyInfo().entries.length).toBe(1); // kein Leeren
    const e2 = a.historyCapture(); // Schlüssel am Szenenwechsel (Laufzeit)
    for (let i = 0; i < 5; i++) await a.frame({ steps: 2, arrows: null });
    const entries = a.historyInfo().entries;
    expect(entries[0]?.scene).not.toBe(entries[1]?.scene);
    expect(entries[1]?.scene).toBe(info.scene);
    // zurück in den Stand A (Schlüssel nach Bild 5, Journal-Bilder 6–8): Szene A gilt wieder, Bild 7 exakt
    const back = await a.historyGoto(e1.id, 2);
    expect(back?.scene).toBe(entries[0]?.scene);
    expect(a.appliedScene).toEqual(A);
    expect(key(await a.frame({ steps: 0, arrows: null }))).toEqual(wantA[7]);
    // wieder vor in den Stand B
    await a.historyGoto(e2.id, 5);
    expect(a.appliedScene).toBe(B);
    expect(key(await a.frame({ steps: 0, arrows: null }))).toEqual(wantB[4]);
    await a.historyGoto(e2.id, 2);
    expect(key(await a.frame({ steps: 0, arrows: null }))).toEqual(wantB[1]);
    // Weiterrechnen im Stand A ab Bild 7
    await a.historyGoto(e1.id, 1);
    a.historyTruncate(e1.id, 1);
    for (let i = 7; i < 16; i++)
      expect(key(await a.frame({ steps: 2, arrows: null })), `A ${i}`).toEqual(wantA[i]);
  }, 60_000);

  it("Gitterwechsel bleibt eine Verlaufsgrenze", async () => {
    const A = gallery("kupferstab");
    const a = await engine(A);
    a.setSceneStates(true);
    await a.frame({ steps: 1, arrows: null });
    a.historyCapture();
    await a.setScene({ ...A, grid: { nx: A.grid.nx * 2, ny: A.grid.ny * 2 } }, false);
    expect(a.historyInfo().entries.length).toBe(0);
  });

  it("Vorschaubild: Blockmittel des Feldes eines Eintrags (längere Seite ≤ max)", async () => {
    const doc = gallery("kupferstab", 40);
    const a = await engine(doc);
    a.setSceneStates(true);
    for (let i = 0; i < 5; i++) await a.frame({ steps: 3, arrows: null });
    const e = a.historyCapture();
    const st = a.historyExport(e.id);
    const th = a.historyThumb(e.id, 16);
    if (!th) throw new Error("kein Vorschaubild");
    const { nx, ny } = doc.grid;
    expect(Math.max(th.w, th.h)).toBeLessThanOrEqual(16);
    expect(th.w).toBe(Math.ceil(nx / Math.ceil(Math.max(nx, ny) / 16)));
    const b = Math.ceil(Math.max(nx, ny) / 16);
    let sum = 0;
    let cnt = 0;
    for (let j = 0; j < Math.min(b, ny); j++)
      for (let i = 0; i < Math.min(b, nx); i++) {
        sum += st.solver.T[j * nx + i] as number;
        cnt++;
      }
    expect(th.data[0]).toBeCloseTo(sum / cnt, 9);
    expect(a.historyThumb(9999, 16)).toBeNull();
  });
});
