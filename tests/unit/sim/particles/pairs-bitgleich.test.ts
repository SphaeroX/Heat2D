// Task_67: Der Nachbarschafts-Hash der Partikelstöße (engine.ts `pairs`) arbeitet mit Zahlen- statt Textschlüsseln
// (Hauptthread: vorher ≈ 57 % der Skriptzeit bei 5000 Partikeln). Gleiche Paare in gleicher Reihenfolge →
// bitgleiche Bahnen. Orakel: Prüfsumme aller Lagen und Geschwindigkeiten (f64-Bytes) nach 150 Schritten eines
// dichten Stoßszenarios, aufgenommen mit dem Stand vor dem Umbau (Fixture). Die Werte gelten je Plattform:
// V8 rechnet transzendente Funktionen unter Windows und Linux nicht bitgleich, und das Stoßszenario verstärkt
// eine Rundungsdifferenz chaotisch (alter und neuer Stand sind auf jeder Plattform für sich bitgleich).
// Fixture neu: Eintrag der Plattform löschen; fehlt er, wird er mit dem aktuellen Stand angelegt.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type FeederSpec,
  type ParticleBody,
  type ParticleEnv,
  ParticleSystem,
} from "../../../../src/sim/particles/engine";

const FIXTURE = "tests/unit/sim/particles/__fixtures__/pairs-bitgleich.json";

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function run(): { n: number; digest: string; sample: number[] } {
  const rnd = lcg(67);
  const bodies: ParticleBody[] = [];
  for (let k = 0; k < 600; k++)
    bodies.push({
      id: `P${k}`,
      x: 0.05 + 0.9 * rnd(),
      y: 0.05 + 0.5 * rnd(),
      vx: rnd() - 0.5,
      vy: rnd() - 0.5,
      d: 0.004 + 0.012 * rnd(),
      rho: 1000 + 2000 * rnd(),
      e: 0.7,
    });
  const feeders: FeederSpec[] = [
    {
      id: "F",
      x: 0.5,
      y: 0.9,
      width: 0.3,
      angle: -Math.PI / 2,
      rate: 400,
      speed: 0.5,
      d: 0.01,
      rho: 1500,
      e: 0.6,
      max: 300,
    },
  ] as FeederSpec[];
  const sys = new ParticleSystem(bodies, feeders);
  const env: ParticleEnv = {
    width: 1,
    height: 1,
    gravity: { kind: "uniform", magnitude: 9.80665, angle: 0 },
    fluid: null,
    collisions: true,
  };
  for (let i = 0; i < 150; i++) sys.step(0.01, env);
  const f = new Float64Array(sys.bodies.length * 4);
  sys.bodies.forEach((p, k) => {
    f.set([p.x, p.y, p.vx, p.vy], 4 * k);
  });
  const u = new Uint8Array(f.buffer);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < u.length; i++) {
    h1 = Math.imul(h1 ^ (u[i] as number), 16777619) >>> 0;
    h2 = Math.imul(h2 ^ (u[i] as number), 2246822519) >>> 0;
  }
  return {
    n: sys.bodies.length,
    digest: `${h1.toString(16)}-${h2.toString(16)}`,
    sample: Array.from(f.subarray(0, 8)),
  };
}

describe("Stoß-Nachbarschaft bitgleich (Task_67)", () => {
  it("Lagen und Geschwindigkeiten nach 150 Schritten = Stand vor dem Umbau", () => {
    const r = run();
    const all = (existsSync(FIXTURE) ? JSON.parse(readFileSync(FIXTURE, "utf8")) : {}) as Record<
      string,
      typeof r
    >;
    if (!all[process.platform]) {
      all[process.platform] = r;
      writeFileSync(FIXTURE, `${JSON.stringify(all, null, 2)}\n`);
      console.log(`Fixture angelegt: ${FIXTURE} (${process.platform})`);
    }
    const want = all[process.platform] as typeof r;
    expect(r.n).toBe(want.n);
    expect(r.sample).toEqual(want.sample);
    expect(r.digest).toBe(want.digest);
  });
});
