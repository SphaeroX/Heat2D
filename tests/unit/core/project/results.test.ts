// Task_52: Ergebnis einer Variante – Fingerabdruck der Szene, Status (aktuell/veraltet/fehlt), Lauf-Einstellungen,
// Feldkodierung und Prüfung beim Laden.
import { describe, expect, it } from "vitest";
import {
  DEFAULT_RUN_SETTINGS,
  decodeCaseResult,
  decodeField,
  decodeRunSettings,
  encodeField,
  resultStatus,
  sameRunSettings,
  sceneFingerprint,
} from "../../../../src/core/project/results";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { sampleScene } from "../scene/fixtures";
import { sampleResult } from "./result-fixtures";

function nth<T>(a: T[], i: number): T {
  const v = a[i];
  if (v === undefined) throw new Error(`Index ${i} fehlt`);
  return v;
}

describe("Fingerabdruck der Szene", () => {
  it("ist deterministisch und unabhängig von der Schlüsselreihenfolge", () => {
    const a = sampleScene();
    const b = JSON.parse(JSON.stringify(a)) as SceneDocument;
    const reordered = Object.fromEntries(Object.entries(b).reverse()) as unknown as SceneDocument;
    expect(sceneFingerprint(a)).toBe(sceneFingerprint(reordered));
    expect(sceneFingerprint(a)).toMatch(/^[0-9a-f]{16}$/);
  });

  it("ändert sich bei physikalisch wirksamen Änderungen", () => {
    const base = sampleScene();
    const fp = sceneFingerprint(base);
    const moved = structuredClone(base);
    nth(moved.shapes, 0).transform.x += 1e-6;
    expect(sceneFingerprint(moved)).not.toBe(fp);
    const mat = structuredClone(base);
    const key = Object.keys(mat.materials)[0] as string;
    (mat.materials[key] as { k: number }).k *= 2;
    expect(sceneFingerprint(mat)).not.toBe(fp);
    const grid = structuredClone(base);
    grid.grid.nx += 1;
    expect(sceneFingerprint(grid)).not.toBe(fp);
    const bc = structuredClone(base);
    bc.boundary.west = { type: "dirichlet", T: 350 };
    expect(sceneFingerprint(bc)).not.toBe(fp);
  });

  it("bleibt bei reiner Darstellung gleich (Name, Farbe, Muster, Beschriftung, Sperre)", () => {
    const base = sampleScene();
    const fp = sceneFingerprint(base);
    const d = structuredClone(base);
    d.name = "anders";
    nth(d.shapes, 0).name = "umbenannt";
    nth(d.shapes, 0).locked = ["position"] as never;
    for (const m of Object.values(d.materials)) {
      m.name = `${m.name} x`;
      m.color = "#123456";
      m.texture = "dots" as never;
    }
    d.annotations = [{ id: "N1", kind: "text", text: "Hallo", x: 0.01, y: 0.01, size: 0.01 } as never];
    for (const s of d.sensors ?? []) s.name = "Fühler";
    expect(sceneFingerprint(d)).toBe(fp);
  });
});

describe("Lauf-Einstellungen", () => {
  it("Standard: stationär, Interaktiv; Prüfung mit Pfad", () => {
    expect(DEFAULT_RUN_SETTINGS).toEqual({ kind: "steady", mode: "interactive" });
    expect(decodeRunSettings({ kind: "duration", duration: 60, mode: "accurate" })).toEqual({
      kind: "duration",
      duration: 60,
      mode: "accurate",
    });
    expect(() => decodeRunSettings({ kind: "duration", mode: "interactive" }, "run")).toThrow(
      /run\.duration/,
    );
    expect(() => decodeRunSettings({ kind: "duration", duration: 0, mode: "interactive" })).toThrow(
      /duration/,
    );
    expect(() => decodeRunSettings({ kind: "steady", mode: "fast" }, "run")).toThrow(/run\.mode/);
    expect(() => decodeRunSettings({ kind: "steady", mode: "interactive", x: 1 }, "run")).toThrow(/run\.x/);
    expect(() => decodeRunSettings({ kind: "steady", duration: 5, mode: "interactive" }, "run")).toThrow(
      /run\.duration/,
    );
  });

  it("sameRunSettings vergleicht Art, Dauer und Modus", () => {
    expect(sameRunSettings({ kind: "steady", mode: "interactive" }, DEFAULT_RUN_SETTINGS)).toBe(true);
    expect(sameRunSettings({ kind: "steady", mode: "accurate" }, DEFAULT_RUN_SETTINGS)).toBe(false);
    expect(
      sameRunSettings(
        { kind: "duration", duration: 10, mode: "interactive" },
        { kind: "duration", duration: 20, mode: "interactive" },
      ),
    ).toBe(false);
  });
});

describe("Status eines Ergebnisses", () => {
  it("fehlt / aktuell / veraltet nach Änderung der Szene oder der Lauf-Einstellungen", () => {
    const scene = sampleScene();
    expect(resultStatus({ scene }, DEFAULT_RUN_SETTINGS)).toBe("missing");
    const result = sampleResult(scene);
    expect(resultStatus({ scene, result }, DEFAULT_RUN_SETTINGS)).toBe("current");
    const changed = structuredClone(scene);
    nth(changed.shapes, 0).transform.y += 0.001;
    expect(resultStatus({ scene: changed, result }, DEFAULT_RUN_SETTINGS)).toBe("stale");
    expect(resultStatus({ scene, result }, { kind: "steady", mode: "accurate" })).toBe("stale");
    // reine Darstellung: bleibt aktuell
    const renamed = structuredClone(scene);
    nth(renamed.shapes, 0).name = "neu";
    expect(resultStatus({ scene: renamed, result }, DEFAULT_RUN_SETTINGS)).toBe("current");
  });
});

describe("Feldkodierung", () => {
  it("Float32 als Base64, verlustfrei für f32-Werte", () => {
    const v = Float64Array.of(293.15, 300.5, -1, 0, 1e-3, 373.15);
    const back = decodeField(encodeField(v), v.length);
    for (let i = 0; i < v.length; i++) expect(back[i]).toBe(Math.fround(v[i] as number));
    expect(() => decodeField(encodeField(v), 5)).toThrow(/Länge/);
  });
});

describe("Prüfung beim Laden", () => {
  it("nimmt ein gültiges Ergebnis an (Rundreise über JSON)", () => {
    const r = sampleResult(sampleScene());
    expect(decodeCaseResult(JSON.parse(JSON.stringify(r)))).toEqual(r);
  });

  it("lehnt ungültige Ergebnisse mit Pfad ab", () => {
    const r = sampleResult(sampleScene()) as unknown as Record<string, unknown>;
    expect(() => decodeCaseResult({ ...r, extra: 1 }, "cases[0].result")).toThrow(
      /cases\[0\]\.result\.extra/,
    );
    expect(() => decodeCaseResult({ ...r, fingerprint: 3 }, "r")).toThrow(/r\.fingerprint/);
    expect(() => decodeCaseResult({ ...r, time: "x" }, "r")).toThrow(/r\.time/);
    expect(() => decodeCaseResult({ ...r, settings: { kind: "x", mode: "interactive" } }, "r")).toThrow(
      /r\.settings\.kind/,
    );
    const bad = structuredClone(r) as { temperature: { data: string; nx: number } };
    bad.temperature.nx = 5;
    expect(() => decodeCaseResult(bad, "r")).toThrow(/r\.temperature/);
    const badSensor = structuredClone(r) as { sensors: { value: unknown }[] };
    (badSensor.sensors[0] as { value: unknown }).value = "warm";
    expect(() => decodeCaseResult(badSensor, "r")).toThrow(/r\.sensors\[0\]\.value/);
  });
});
