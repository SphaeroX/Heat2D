// Regression (Task_23): Die Rasterfelder aller mitgelieferten Beispielszenen bleiben bitgleich zum Stand vor
// der Einführung der Pfadformen. Prüfsummen vor jeder Rasteränderung erzeugt (fixtures/example-raster.json).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseScene } from "../../../../src/core/scene/serialize";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";

const DIR = join(__dirname, "../../../../src/core/scene/examples");

/** FNV-1a über die Bytes der f64-Felder. */
function fieldHash(data: Float64Array): string {
  const b = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) {
    h ^= b[i] as number;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

function exampleHashes(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of readdirSync(DIR)
    .filter((n) => n.endsWith(".json"))
    .sort()) {
    out[f] = fieldHash(rasterizeScene(parseScene(readFileSync(join(DIR, f), "utf8"))).data);
  }
  return out;
}

describe("Rasterung der Beispielszenen (Task_23-Regression)", () => {
  it.runIf(process.env.WRITE_RASTER_FIXTURE)(
    "schreibt die Prüfsummen",
    () => {
      writeFileSync(
        join(__dirname, "fixtures/example-raster.json"),
        `${JSON.stringify(exampleHashes(), null, 2)}
`,
      );
    },
    60_000,
  );

  it.skipIf(process.env.WRITE_RASTER_FIXTURE)(
    "ist bitgleich zu den gespeicherten Prüfsummen",
    () => {
      const expected = JSON.parse(readFileSync(join(__dirname, "fixtures/example-raster.json"), "utf8"));
      expect(exampleHashes()).toEqual(expected);
    },
    60_000,
  );
});
