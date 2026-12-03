import { describe, expect, it } from "vitest";
import { SimScheduler } from "../../../src/api/scheduler";

// Task_18: Aufgaben in simulierter Zeit. Die Laufzeit hält an der nächsten Ereigniszeit an (`limit`), der
// Planer feuert dort; das Ergebnis hängt nicht davon ab, in welchen Häppchen die Zeit vergeht.

/** Simuliert eine Laufzeit, die je Bild `chunk` Sekunden weiterläuft, aber nie über `limit` hinaus. */
function drive(s: SimScheduler, chunk: number, until: number) {
  let t = 0;
  const fired: number[] = [];
  s.onFire = (ev) => fired.push(ev.time);
  let guard = 0;
  while (t < until && guard++ < 1e6) {
    t = Math.min(t + chunk, s.limit, until);
    s.advance(t);
  }
  return fired;
}

describe("SimScheduler", () => {
  it("periodisch: feuert exakt bei k·Periode, unabhängig von der Bildgröße", () => {
    for (const chunk of [0.7, 13, 59.99, 250]) {
      const s = new SimScheduler();
      const log: number[] = [];
      s.every(60, (t) => log.push(t));
      const fired = drive(s, chunk, 600);
      expect(log).toEqual([60, 120, 180, 240, 300, 360, 420, 480, 540, 600]);
      expect(fired).toEqual(log);
    }
  });

  it("einmalig, mit Startzeit und Abbruch", () => {
    const s = new SimScheduler();
    const log: string[] = [];
    s.at(3600, (t) => log.push(`aus@${t}`));
    const id = s.every(1000, (t) => log.push(`p@${t}`), { start: 500 });
    s.at(2000, () => s.cancel(id));
    drive(s, 77, 5000);
    expect(log).toEqual(["p@500", "p@1500", "aus@3600"]);
    expect(s.pending).toBe(0);
    expect(s.limit).toBe(Number.POSITIVE_INFINITY);
  });

  it("Ereignisse zur selben Zeit in Anmeldereihenfolge; vergangene Zeiten feuern sofort", () => {
    const s = new SimScheduler();
    const log: string[] = [];
    s.advance(100);
    s.at(50, () => log.push("vergangen"));
    s.at(200, () => log.push("a"));
    s.at(200, () => log.push("b"));
    expect(s.limit).toBe(100);
    s.advance(100);
    expect(log).toEqual(["vergangen"]);
    s.advance(200);
    expect(log).toEqual(["vergangen", "a", "b"]);
  });

  it("Halten: solange ein Ereignis bearbeitet wird, bleibt die Grenze bei seiner Zeit", async () => {
    const s = new SimScheduler();
    let release: () => void = () => {};
    s.every(10, () => new Promise<void>((r) => (release = r)));
    s.advance(10);
    expect(s.busy).toBe(true);
    expect(s.limit).toBe(10);
    release();
    await Promise.resolve();
    await Promise.resolve();
    expect(s.busy).toBe(false);
    expect(s.limit).toBe(20);
  });

  it("Zeitrücksprung (Reset) verwirft geplante Aufgaben nicht, sondern plant ab der neuen Zeit", () => {
    const s = new SimScheduler();
    const log: number[] = [];
    s.every(60, (t) => log.push(t));
    s.advance(130);
    expect(log).toEqual([60, 120]);
    s.reset(0);
    expect(s.limit).toBe(60);
    s.advance(60);
    expect(log).toEqual([60, 120, 60]);
  });

  it("ungültige Zeiten werden abgelehnt", () => {
    const s = new SimScheduler();
    expect(() => s.every(0, () => {})).toThrow(/Periode/);
    expect(() => s.at(Number.NaN, () => {})).toThrow(/Zeit/);
  });
});
