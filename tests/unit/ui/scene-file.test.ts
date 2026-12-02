import { describe, expect, it } from "vitest";
import { SceneFormatError } from "../../../src/core/scene/serialize";
import { type FileHost, openSceneFile, saveSceneFile, sceneFileName } from "../../../src/ui/scene-file";
import { sampleScene } from "../core/scene/fixtures";

function memoryHost() {
  let stored = "";
  const host: FileHost = {
    showSaveFilePicker: async () => ({
      createWritable: async () => ({
        write: async (t: string) => {
          stored = t;
        },
        close: async () => {},
      }),
      getFile: async () => ({ text: async () => stored }),
    }),
    showOpenFilePicker: async () => [
      {
        createWritable: async () => ({ write: async () => {}, close: async () => {} }),
        getFile: async () => ({ text: async () => stored }),
      },
    ],
  };
  return {
    host,
    get text() {
      return stored;
    },
    set text(v: string) {
      stored = v;
    },
  };
}

describe("Szenendatei laden/speichern", () => {
  it("Dateiname aus dem Szenennamen", () => {
    expect(sceneFileName({ ...sampleScene(), name: "Kupferstab in PVC (Größe 2)" })).toBe(
      "Kupferstab-in-PVC-Grosse-2.heat2d.json",
    );
    expect(sceneFileName({ ...sampleScene(), name: "  " })).toBe("szene.heat2d.json");
  });

  it("File System Access API: speichern → öffnen ergibt dasselbe Dokument", async () => {
    const m = memoryHost();
    expect(await saveSceneFile(sampleScene(), m.host)).toBe("saved");
    expect(JSON.parse(m.text).format).toBe("heat2d-scene");
    expect(await openSceneFile(m.host)).toEqual(sampleScene());
  });

  it("Abbruch im Dialog ist kein Fehler; ungültige Datei wirft SceneFormatError", async () => {
    const abort = async () => {
      throw new DOMException("abgebrochen", "AbortError");
    };
    expect(await saveSceneFile(sampleScene(), { showSaveFilePicker: abort })).toBe("cancelled");
    expect(await openSceneFile({ showOpenFilePicker: abort })).toBeNull();
    const m = memoryHost();
    m.text = '{"format":"heat2d-scene","version":1}';
    await expect(openSceneFile(m.host)).rejects.toBeInstanceOf(SceneFormatError);
  });

  it("ohne File System Access API: Download über einen Link", async () => {
    const clicked: { href: string; download: string }[] = [];
    const host: FileHost = {
      document: {
        createElement: () => {
          const a = {
            href: "",
            download: "",
            click: () => clicked.push({ href: a.href, download: a.download }),
          };
          return a;
        },
      } as unknown as Document,
      URL: { createObjectURL: () => "blob:test", revokeObjectURL: () => {} },
    };
    expect(await saveSceneFile(sampleScene(), host)).toBe("downloaded");
    expect(clicked).toEqual([{ href: "blob:test", download: "Probe.heat2d.json" }]);
  });
});
