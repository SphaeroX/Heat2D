// Task_55: Optimierer und Parameterstudie über die Kommando-API (optimize.*) – Schema, Ablauf (Hilfsvariante wird
// wieder entfernt, aktive Variante bleibt), Ablehnungen, Abbruch, Übernehmen als Variante. Die Physik prüfen die
// Orakel in optimize-phys.test.ts (f64-Referenzlöser); hier liefert der FakeHost ein gleichförmiges Feld.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { optimizeState } from "../../../src/api/optimize-run";
import { resultStatus, runSettingsOf } from "../../../src/core/project/results";
import { FakeHost } from "./fake-host";

const setup = () => {
  const host = new FakeHost();
  return { host, api: new HeatApi(host) };
};
const value = <T>(r: unknown): T => {
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
  return (r as { value: T }).value;
};
const error = (r: unknown, code: string) => {
  expect(r, JSON.stringify(r)).toMatchObject({ ok: false, error: { code } });
  return (r as { error: { message: string; path?: string } }).error;
};

const X = { target: { kind: "x", shapes: ["rect-1"] }, lo: 0.03, hi: 0.17 };
const RUN = { variables: [X], objective: { key: "field.max", sense: "min" }, budget: 25 };

interface State {
  running: boolean;
  method: string;
  base: string;
  reason: string | null;
  budget: number;
  best: number | null;
  evaluations: {
    n: number;
    x: number[];
    value: number | null;
    feasible: boolean;
    invalid: boolean;
    reason?: string;
    phase: string;
    bestSoFar: number;
  }[];
  variables: { label: string; unit: string; lo: number; hi: number; resolution: number; steps: number }[];
  diagnosis: unknown[];
  warnings: string[];
}

describe("optimize.run", () => {
  it("Optimierung mit einer Stellgröße: Protokoll, Hilfsvariante entfernt, aktive Variante unverändert", async () => {
    const { api, host } = setup();
    const before = host.session().project.cases.map((c) => c.id);
    const s = value<State>(await api.call("optimize.run", RUN));
    expect(s.running).toBe(false);
    expect(s.method).toBe("optimize");
    expect(s.base).toBe("C1");
    expect(s.reason).toBe("resolution");
    expect(s.evaluations.length).toBeGreaterThan(0);
    expect(s.evaluations.length).toBeLessThanOrEqual(25);
    expect(s.evaluations[0]?.value).toBeCloseTo(293.15, 6);
    expect(s.best).toBe(1); // gleichförmiges Feld: Gleichstand → zuerst gerechnet
    // Auflösung δ = min(0,2/64; 0,1/32)/4, Raster auf [0,03; 0,17]
    expect(s.variables[0]?.resolution).toBeCloseTo(0.14 / Math.round(0.14 / (0.1 / 32 / 4)), 15);
    expect(s.variables[0]?.unit).toBe("m");
    expect(host.session().project.cases.map((c) => c.id)).toEqual(before);
    expect(host.session().project.active).toBe("C1");
    expect(host.session().doc.shapes[0]?.transform.x).toBe(0.05);
    // Status liefert denselben Stand
    expect(value<State>(await api.call("optimize.status"))).toEqual(s);
  });

  it("Parameterstudie: volles Raster, Stufen je Größe", async () => {
    const { api } = setup();
    const s = value<State>(
      await api.call("optimize.run", {
        method: "study",
        variables: [
          { ...X, hi: 0.13, levels: 3 },
          { target: { kind: "y", shapes: ["rect-1"] }, lo: 0.03, hi: 0.07, levels: 2 },
        ],
        objective: { key: "field.mean", sense: "max" },
      }),
    );
    expect(s.method).toBe("study");
    expect(s.evaluations.map((e) => e.x.map((v) => +v.toFixed(6)))).toEqual([
      [0.03, 0.03],
      [0.03, 0.07],
      [0.08, 0.03],
      [0.08, 0.07],
      [0.13, 0.03],
      [0.13, 0.07],
    ]);
    expect(s.evaluations.every((e) => e.phase === "study")).toBe(true);
  });

  it("Material als Auswahlliste (nur diskret: alle Kombinationen)", async () => {
    const { api } = setup();
    const s = value<State>(
      await api.call("optimize.run", {
        variables: [{ target: { kind: "material", shapes: ["rect-1"], options: ["copper", "air"] } }],
        objective: { key: "sensor.T1", sense: "target", target: 300 },
      }),
    );
    expect(s.evaluations.map((e) => e.x)).toEqual([[0], [1]]);
  });

  it("Nebenbedingung und Sollwert werden angenommen; Kennwert ohne Zeile → ungültige Auswertung", async () => {
    const { api } = setup();
    const s = value<State>(
      await api.call("optimize.run", {
        ...RUN,
        objective: { key: "field.max", sense: "target", target: 300 },
        constraints: [{ key: "field.mean", op: "<=", limit: 400 }],
      }),
    );
    expect(s.evaluations.every((e) => e.feasible)).toBe(true);
    const bad = value<State>(
      await api.call("optimize.run", { ...RUN, objective: { key: "metric.gibtsnicht", sense: "min" } }),
    );
    expect(bad.evaluations.every((e) => e.invalid && /Kennwert/.test(e.reason ?? ""))).toBe(true);
    expect(bad.reason).toBe("infeasible");
  });

  it("Ablehnungen: unbekannte Form, gesperrte Form, falsche Zeile, fehlende Grenzen, Budget zu klein", async () => {
    const { api, host } = setup();
    expect(
      error(
        await api.call("optimize.run", {
          ...RUN,
          variables: [{ ...X, target: { kind: "x", shapes: ["nope"] } }],
        }),
        "rejected",
      ).message,
    ).toMatch(/nope/);
    error(await api.call("optimize.run", { ...RUN, variables: [{ target: X.target }] }), "invalid_params");
    error(await api.call("optimize.run", { ...RUN, variables: [{ ...X, lo: 0.2, hi: 0.1 }] }), "rejected");
    error(
      await api.call("optimize.run", { ...RUN, objective: { key: "field.median", sense: "min" } }),
      "invalid_params",
    );
    error(
      await api.call("optimize.run", { ...RUN, objective: { key: "sensor.T9", sense: "min" } }),
      "rejected",
    );
    error(
      await api.call("optimize.run", { ...RUN, objective: { key: "field.max", sense: "target" } }),
      "invalid_params",
    );
    error(await api.call("optimize.run", { ...RUN, budget: 7 }), "rejected");
    error(await api.call("optimize.run", { ...RUN, base: "C9" }), "rejected");
    error(await api.call("optimize.run", { ...RUN, variables: [] }), "invalid_params");
    value(await api.call("shape.lock", { id: "rect-1", position: true }));
    expect(error(await api.call("optimize.run", RUN), "rejected").message).toMatch(/gesperrt/);
    // nichts verändert
    expect(host.session().project.cases.map((c) => c.id)).toEqual(["C1", "C2"]);
  });

  it("zweiter Lauf während eines Laufs wird abgelehnt; optimize.cancel bricht ab (bester der gerechneten)", async () => {
    const { api, host } = setup();
    const p = api.call("optimize.run", {
      ...RUN,
      budget: 30,
      variables: [X, { target: { kind: "y", shapes: ["rect-1"] }, lo: 0.02, hi: 0.08 }],
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(optimizeState(host)?.running).toBe(true);
    error(await api.call("optimize.run", RUN), "rejected");
    error(await api.call("case.run", {}), "rejected");
    // warten, bis mindestens eine Auswertung vorliegt
    for (let i = 0; i < 200 && (optimizeState(host)?.evaluations.length ?? 0) < 2; i++)
      await new Promise((r) => setTimeout(r, 1));
    expect(value<{ cancelled: boolean }>(await api.call("optimize.cancel"))).toEqual({ cancelled: true });
    const s = value<State>(await p);
    expect(s.reason).toBe("cancelled");
    expect(s.evaluations.length).toBeGreaterThanOrEqual(2);
    expect(s.evaluations.length).toBeLessThan(30);
    expect(host.session().project.cases.map((c) => c.id)).toEqual(["C1", "C2"]);
    expect(value<{ cancelled: boolean }>(await api.call("optimize.cancel"))).toEqual({ cancelled: false });
  });

  it("Fortsetzen mit demselben Speicher rechnet bekannte Punkte nicht neu; geänderte Aufgabe wird abgelehnt", async () => {
    const { api } = setup();
    value(await api.call("optimize.run", RUN));
    const again = value<State>(await api.call("optimize.run", { ...RUN, resume: true }));
    expect(again.evaluations).toHaveLength(0);
    expect(again.best).not.toBeNull();
    error(
      await api.call("optimize.run", {
        ...RUN,
        objective: { key: "field.mean", sense: "min" },
        resume: true,
      }),
      "rejected",
    );
  });
});

describe("optimize.adopt", () => {
  it("bester Punkt als neue Variante mit Ergebnis (aktuell), Herkunft optimize, Ausgangsvariante unverändert", async () => {
    const { api, host } = setup();
    const s = value<State>(await api.call("optimize.run", RUN));
    const r = value<{ cases: { id: string; name: string; evaluation: number }[] }>(
      await api.call("optimize.adopt", {}),
    );
    expect(r.cases).toHaveLength(1);
    const c = host.session().project.cases.find((x) => x.id === r.cases[0]?.id);
    expect(c?.basedOn).toBe("C1");
    expect(c?.origin?.kind).toBe("optimize");
    expect(r.cases[0]?.evaluation).toBe(s.best);
    const best = s.evaluations.find((e) => e.n === s.best);
    expect(c?.scene.shapes[0]?.transform.x).toBeCloseTo(best?.x[0] as number, 15);
    expect(c && resultStatus(c, runSettingsOf(host.session().project))).toBe("current");
    expect(host.session().project.active).toBe("C1");
  });
  it("bestimmte Auswertungen; unbekannte Nummer abgelehnt; ohne Lauf: nichts", async () => {
    const { api, host } = setup();
    value(await api.call("optimize.adopt", {}));
    expect(host.session().project.cases).toHaveLength(2);
    value(await api.call("optimize.run", RUN));
    const r = value<{ cases: { evaluation: number }[] }>(
      await api.call("optimize.adopt", { evaluations: [2, 3] }),
    );
    expect(r.cases.map((c) => c.evaluation)).toEqual([2, 3]);
    expect(host.session().project.cases).toHaveLength(4);
    error(await api.call("optimize.adopt", { evaluations: [99] }), "rejected");
  });
  it("die besten N (Reihenfolge: beste zuerst); Name aus den Stellgrößen, Notiz mit Zielwert", async () => {
    const { api, host } = setup();
    const s = value<State>(await api.call("optimize.run", RUN));
    const r = value<{ cases: { id: string; name: string; evaluation: number }[] }>(
      await api.call("optimize.adopt", { count: 3 }),
    );
    expect(r.cases).toHaveLength(3);
    // gleichförmiges Feld: alle gleich gut → Reihenfolge der Rechnung
    expect(r.cases.map((c) => c.evaluation)).toEqual([1, 2, 3]);
    const e2 = s.evaluations.find((e) => e.n === 2);
    const c2 = host.session().project.cases.find((c) => c.id === r.cases[1]?.id);
    // „x(Block) = 30 mm“ (Anzeige in mm, de)
    expect(c2?.name).toBe(
      `x(Block) = ${String(+((e2?.x[0] as number) * 1000).toPrecision(4)).replace(".", ",")} mm`,
    );
    expect(c2?.note).toMatch(/field\.max = 293,15/);
    error(await api.call("optimize.adopt", { count: 2, evaluations: [1] }), "invalid_params");
  });
  it("Zeile der Zielgröße (Gruppe, Name, Größe) für Anzeige und Bericht", async () => {
    const { api } = setup();
    const s = value<State & { objectiveRow: unknown }>(await api.call("optimize.run", RUN));
    expect(s.objectiveRow).toEqual({
      key: "field.max",
      group: "field",
      name: "",
      stat: "max",
      quantity: "temperature",
    });
  });
});
