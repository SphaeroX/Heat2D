// Task_64: Der Profilmodus darf die Rechnung nicht verändern. (1) Profilmodus aus: Felder bitgleich zum Stand vor
// Task_64 (SHA-256 je Adapter in __fixtures__/profile-fields.json, angelegt vor dem Umbau; fehlt der Adapter, wird
// sein Eintrag wie ein Golden-Image angelegt). Szenen: Leitung (RKL2 und implizit), Strömung (Hohlraum, Kanal),
// gekoppelt, gekoppelt mit zwei Skalaren – je 40 Teilschritte auf 80 × 64. Software-Adapter: Beträge < 10⁻¹² zählen
// als 0 (SwiftShader ist im Skalarpass bei Werten um 10⁻¹⁶ nicht reproduzierbar – Subnormale in Zwischenwerten
// je nach Ausführungspfad –, schon vor Task_64; Hardware vergleicht exakt).
import { describe, expect, it } from "vitest";
import { commands } from "vitest/browser";
import { summarizeAdapter } from "../../../../src/sim/gpu/detect";
import { requireDevice } from "../../helpers/gpu";
import { BITGLEICH_SCENES, buildProfileRig, hashFields } from "../../helpers/profile-scenes";

const FIXTURE = "tests/browser/sim/gpu/__fixtures__/profile-fields.json";
const NX = 80;
const NY = 64;
const STEPS = 40;

type Fixture = Record<string, Record<string, string>>;

async function loadFixture(): Promise<Fixture> {
  try {
    return JSON.parse(await commands.readFile(FIXTURE)) as Fixture;
  } catch {
    return {};
  }
}

describe("Profilmodus aus (Task_64)", () => {
  it("Felder nach 40 Teilschritten bitgleich zum Stand vor dem Task", async () => {
    const { device, adapter } = await requireDevice();
    const s = summarizeAdapter(adapter);
    const key = `${s.vendor}/${s.architecture}/${s.description}`;
    const floor = s.isFallback ? 1e-12 : 0;
    const fixture = await loadFixture();
    const hashes: Record<string, string> = {};
    for (const [kind, mode] of BITGLEICH_SCENES) {
      const rig = buildProfileRig(device, kind, NX, NY, mode);
      for (let done = 0; done < STEPS; done += 10) {
        const enc = device.createCommandEncoder();
        rig.encode(enc, 10);
        device.queue.submit([enc.finish()]);
      }
      const fields = await rig.read();
      // Szene rechnet wirklich (endlich, nicht trivial): sonst wäre der Hash wertlos
      for (const f of fields) {
        expect(f.every(Number.isFinite), `${kind}: endlich`).toBe(true);
        expect(
          f.some((x) => x !== 0),
          `${kind}: nicht null`,
        ).toBe(true);
      }
      hashes[`${kind}-${mode}`] = await hashFields(fields, floor);
      rig.destroy();
    }
    device.destroy();
    const ref = fixture[key];
    if (!ref) {
      fixture[key] = hashes;
      await commands.writeFile(FIXTURE, `${JSON.stringify(fixture, null, 2)}\n`);
      console.warn(`Bitgleich-Fixture für „${key}“ fehlte und wurde angelegt: ${FIXTURE}`);
      return;
    }
    expect(hashes).toEqual(ref);
  }, 120_000);
});
