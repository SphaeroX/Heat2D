// Task_76: Bildvorlage über die Kommando-API – Sperre (image.add/image.update `locked`) und Maßstab über
// Bezugsmaß (image.scale). Orakel: `scaleImageToReference` (analytisch geprüft in
// tests/unit/core/scene/image-template.test.ts), Einheiten wie im Inspector, ein Schritt in der Historie.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { scaleImageToReference, sceneAnnotations } from "../../../src/core/scene/annotations";
import type { Annotation } from "../../../src/core/scene/types";
import { FakeHost } from "./fake-host";

type Img = Annotation & { kind: "image" };
const setup = () => {
  const host = new FakeHost();
  return { host, api: new HeatApi(host) };
};
const value = (r: unknown) => (r as { value: unknown }).value;
const img = (host: FakeHost, id: string) => sceneAnnotations(host.doc()).find((a) => a.id === id) as Img;

describe("image.* als Vorlage", () => {
  it("image.add mit locked, image.update entsperrt (Feld verschwindet) und sperrt wieder", async () => {
    const { api, host } = setup();
    const r = await api.call("image.add", { src: "clipart:sun", locked: true });
    const id = (value(r) as { id: string }).id;
    expect(img(host, id).locked).toBe(true);
    expect(await api.call("image.update", { id, locked: false })).toMatchObject({ ok: true });
    expect("locked" in img(host, id)).toBe(false);
    await api.call("image.update", { id, locked: true });
    expect(img(host, id).locked).toBe(true);
  });

  it("image.scale: zwei Bezugspunkte (mm) und wahre Länge → Lage und Größe wie scaleImageToReference", async () => {
    const { api, host } = setup();
    const r = await api.call("image.add", { src: "clipart:sun", x: "100 mm", y: "50 mm", width: "40 mm" });
    const id = (value(r) as { id: string }).id;
    const before = img(host, id);
    const s = await api.call("image.scale", {
      id,
      ax: "90 mm",
      ay: "45 mm",
      bx: "106 mm",
      by: "45 mm",
      length: "2.7 m",
    });
    expect(s).toMatchObject({ ok: true });
    const want = scaleImageToReference(before, [0.09, 0.045], [0.106, 0.045], 2.7);
    const got = img(host, id);
    expect(got.width).toBeCloseTo(want?.width as number, 12);
    expect(got.height).toBeCloseTo(want?.height as number, 12);
    expect(got.x).toBeCloseTo(want?.x as number, 12);
    expect(got.y).toBeCloseTo(want?.y as number, 12);
  });

  it("image.scale lehnt gleiche Punkte und unbekannte Bilder ab", async () => {
    const { api } = setup();
    const r = await api.call("image.add", { src: "clipart:sun" });
    const id = (value(r) as { id: string }).id;
    const same = { ax: "1 mm", ay: "1 mm", bx: "1 mm", by: "1 mm", length: "1 m" };
    expect(await api.call("image.scale", { id, ...same })).toMatchObject({ ok: false });
    expect(await api.call("image.scale", { id: "N99", ...same, bx: "2 mm" })).toMatchObject({ ok: false });
  });
});
