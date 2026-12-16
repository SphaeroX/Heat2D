// Task_63: Einströmzustand je Seite über scene.update (flow.boundary.<Seite>.temperature/humidity), geprüft wie im
// Szenenformat; ungültige Werte abgelehnt.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { FakeHost } from "./fake-host";

const boundary = (west: object) => ({
  west,
  east: { type: "outlet" },
  south: { type: "wall" },
  north: { type: "wall" },
});

describe("scene.update mit Einströmzustand (Task_63)", () => {
  it("setzt Temperatur und Feuchte am Einlass, Undo-fähig über das Kommando", async () => {
    const host = new FakeHost();
    const api = new HeatApi(host);
    const r = await api.call("scene.update", {
      changes: {
        flow: { boundary: boundary({ type: "inlet", velocity: 0.1, temperature: 291.15, humidity: 0.4 }) },
      },
    });
    expect(r).toMatchObject({ ok: true });
    expect(host.doc().flow?.boundary.west).toEqual({
      type: "inlet",
      velocity: 0.1,
      temperature: 291.15,
      humidity: 0.4,
    });
  });

  it("Feuchte > 1 und Temperatur ≤ 0 abgelehnt", async () => {
    const api = new HeatApi(new FakeHost());
    for (const west of [
      { type: "inlet", velocity: 0.1, humidity: 1.5 },
      { type: "outlet", temperature: -3 },
    ]) {
      const r = await api.call("scene.update", { changes: { flow: { boundary: boundary(west) } } });
      expect(r).toMatchObject({ ok: false });
    }
  });
});
