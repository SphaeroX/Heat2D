// Task_68: Die GPU-Rasterung läuft in zwei Pipelines (Volumen-/Halbzellenwerte und offene Flächenanteile), damit der
// Übersetzer (FXC) beide parallel und je schneller übersetzt (≈ 1,1 s → ≈ 0,6 s kalt). Das Ergebnis muss bitgleich
// zum Stand vor der Teilung bleiben: SHA-256 der Rasterfelder je Adapter in __fixtures__/raster-fields.json, angelegt
// mit dem ungeteilten Shader (fehlt der Adapter, wird sein Eintrag wie ein Golden-Image angelegt). Szenen: alle
// Beispielszenen der Galerie (Rechtecke, Ellipsen, Polygone, Pfade, Behälter) plus 20 zufällige Szenen mit
// gedrehten Formen; Teilzellen 4 (Standard) und 2/8 an einer Szene, Bänder (maxBandBytes klein) an einer Szene.
import { describe, expect, it } from "vitest";
import { commands } from "vitest/browser";
import { applyCommand } from "../../../../src/core/scene/commands";
import { parseScene } from "../../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { summarizeAdapter } from "../../../../src/sim/gpu/detect";
import { sceneGrid } from "../../../../src/sim/raster/compiler";
import { allocateFields, fullRegion } from "../../../../src/sim/raster/fields";
import { GpuRasterizer } from "../../../../src/sim/raster/raster-gpu";
import { compileShapes } from "../../../../src/sim/raster/shapes";
import { randomCommand, rng, sampleScene } from "../../../unit/core/scene/fixtures";
import { requireDevice } from "../../helpers/gpu";
import { hashFields } from "../../helpers/profile-scenes";

const FIXTURE = "tests/browser/sim/raster/__fixtures__/raster-fields.json";
const EXAMPLES = import.meta.glob("../../../../src/core/scene/examples/*.json", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

type Fixture = Record<string, Record<string, string>>;

async function loadFixture(): Promise<Fixture> {
  try {
    return JSON.parse(await commands.readFile(FIXTURE)) as Fixture;
  } catch {
    return {};
  }
}

function randomScenes(n: number): SceneDocument[] {
  const r = rng(68);
  const out: SceneDocument[] = [];
  let doc = sampleScene();
  const counter = { n: 0 };
  for (let k = 0; k < n; k++) {
    for (let c = 0; c < 6; c++) {
      try {
        doc = applyCommand(doc, randomCommand(r, doc, counter)).doc;
      } catch {
        // ungültiger Zufallsbefehl: überspringen
      }
    }
    out.push(doc);
  }
  return out;
}

async function hashOf(r: GpuRasterizer, doc: SceneDocument): Promise<string> {
  const grid = sceneGrid(doc);
  const out = allocateFields(grid);
  await r.rasterize(compileShapes(doc), grid, fullRegion(grid), out);
  expect(out.data.every(Number.isFinite)).toBe(true);
  return hashFields([out.data]);
}

describe("GPU-Rasterung bitgleich zum ungeteilten Shader (Task_68)", () => {
  it("Beispielszenen, Zufallsszenen, Teilzellen 2/8 und Bänder", async () => {
    const { device, adapter } = await requireDevice();
    const s = summarizeAdapter(adapter);
    const key = `${s.vendor}/${s.architecture}/${s.description}`;
    const fixture = await loadFixture();
    const hashes: Record<string, string> = {};
    const std = new GpuRasterizer(device);
    const names = Object.keys(EXAMPLES).sort();
    expect(names.length).toBeGreaterThan(10);
    for (const name of names) {
      const doc = parseScene(EXAMPLES[name] as string);
      hashes[name.replace(/.*\//, "")] = await hashOf(std, doc);
    }
    const rand = randomScenes(20);
    for (const [k, doc] of rand.entries()) hashes[`random-${k}`] = await hashOf(std, doc);
    const probe = parseScene(
      EXAMPLES[names.find((n) => n.endsWith("kanal-hindernis.json")) as string] as string,
    );
    for (const sub of [2, 8]) {
      const r = new GpuRasterizer(device, { subsamples: sub });
      hashes[`kanal-sub${sub}`] = await hashOf(r, probe);
      r.destroy();
    }
    const banded = new GpuRasterizer(device, { maxBandBytes: 64 * 1024 });
    hashes["kanal-bands"] = await hashOf(banded, probe);
    banded.destroy();
    std.destroy();
    device.destroy();
    const ref = fixture[key];
    if (!ref) {
      fixture[key] = hashes;
      await commands.writeFile(FIXTURE, `${JSON.stringify(fixture, null, 2)}\n`);
      console.warn(`Raster-Fixture für „${key}“ fehlte und wurde angelegt: ${FIXTURE}`);
      return;
    }
    expect(hashes).toEqual(ref);
  }, 120_000);
});
