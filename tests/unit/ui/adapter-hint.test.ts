import { describe, expect, it } from "vitest";
import { adapterHint, classifyGpu } from "../../../src/ui/adapter-hint";

// Task_68: Hinweis, wenn auf einem System mit zwei GPUs (integriert + dediziert) die integrierte aktiv ist.
// Eingaben: Hersteller/Architektur des WebGPU-Adapters und die Grafikkarten-Namen des Systems (Desktop: Windows
// Win32_VideoController). Ohne Systemliste (Browser) kein Hinweis – WebGPU allein verrät nicht, ob es eine zweite
// GPU gibt.

const INTEL = "Intel(R) UHD Graphics";
const NV = "NVIDIA GeForce RTX 4080 Laptop GPU";
const AMD_IGPU = "AMD Radeon(TM) Graphics";
const AMD_DGPU = "AMD Radeon RX 7600M XT";

describe("Grafikkarten einordnen", () => {
  it("integriert / dediziert / unbekannt", () => {
    expect(classifyGpu(INTEL)).toBe("integrated");
    expect(classifyGpu("Intel(R) Iris(R) Xe Graphics")).toBe("integrated");
    expect(classifyGpu("Intel(R) HD Graphics 620")).toBe("integrated");
    expect(classifyGpu(AMD_IGPU)).toBe("integrated");
    expect(classifyGpu("AMD Radeon 780M Graphics")).toBe("integrated");
    expect(classifyGpu(NV)).toBe("discrete");
    expect(classifyGpu("NVIDIA RTX A2000")).toBe("discrete");
    expect(classifyGpu(AMD_DGPU)).toBe("discrete");
    expect(classifyGpu("Intel(R) Arc(TM) A770 Graphics")).toBe("discrete");
    expect(classifyGpu("Microsoft Basic Render Driver")).toBe("unknown");
    expect(classifyGpu("Parsec Virtual Display Adapter")).toBe("unknown");
  });
});

describe("Adapter-Hinweis (Task_68)", () => {
  it("Intel aktiv, NVIDIA vorhanden → Hinweis mit Name der dedizierten GPU", () => {
    expect(adapterHint({ vendor: "intel", architecture: "gen-12lp" }, [INTEL, NV])).toEqual({ discrete: NV });
  });

  it("AMD-iGPU aktiv, NVIDIA vorhanden → Hinweis", () => {
    expect(adapterHint({ vendor: "amd", architecture: "rdna-3" }, [AMD_IGPU, NV])).toEqual({ discrete: NV });
  });

  it("dedizierte GPU aktiv → kein Hinweis", () => {
    expect(adapterHint({ vendor: "nvidia", architecture: "lovelace" }, [INTEL, NV])).toBeNull();
    expect(adapterHint({ vendor: "amd", architecture: "rdna-3" }, [INTEL, AMD_DGPU])).toBeNull();
  });

  it("nur eine GPU, unbekannte Liste oder Software-Adapter → kein Hinweis", () => {
    expect(adapterHint({ vendor: "intel", architecture: "gen-12lp" }, [INTEL])).toBeNull();
    expect(adapterHint({ vendor: "intel", architecture: "gen-12lp" }, null)).toBeNull();
    expect(adapterHint({ vendor: "intel", architecture: "gen-12lp" }, [])).toBeNull();
    expect(adapterHint({ vendor: "google", architecture: "swiftshader" }, [INTEL, NV])).toBeNull();
    expect(adapterHint({ vendor: "", architecture: "" }, [INTEL, NV])).toBeNull();
  });

  it("Intel aktiv mit Intel-Arc als zweiter GPU: Hersteller allein entscheidet nicht → kein Hinweis", () => {
    expect(
      adapterHint({ vendor: "intel", architecture: "gen-12lp" }, [INTEL, "Intel(R) Arc(TM) A370M Graphics"]),
    ).toBeNull();
  });
});
