// Task_50: Projektdateien speichern und laden (beide Formate beim Öffnen).
import { describe, expect, it } from "vitest";
import { addCase, projectFromScene } from "../../../src/core/project/project";
import { serializeScene } from "../../../src/core/scene/serialize";
import { type FileHost, openProjectFile, projectFileName, saveProjectFile } from "../../../src/ui/scene-file";
import { sampleScene } from "../core/scene/fixtures";

function memoryHost() {
  let stored = "";
  let suggested = "";
  const host: FileHost = {
    showSaveFilePicker: async (o) => {
      suggested = o.suggestedName;
      return {
        createWritable: async () => ({
          write: async (t: string) => {
            stored = t;
          },
          close: async () => {},
        }),
        getFile: async () => ({ text: async () => stored }),
      };
    },
    showOpenFilePicker: async () => [
      {
        createWritable: async () => ({ write: async () => {}, close: async () => {} }),
        getFile: async () => ({ text: async () => stored }),
      },
    ],
  };
  return {
    host,
    get suggested() {
      return suggested;
    },
    get text() {
      return stored;
    },
    set text(v: string) {
      stored = v;
    },
  };
}

const twoCases = () => addCase(projectFromScene(sampleScene()), { from: "C1" }).project;

describe("Projektdatei laden/speichern", () => {
  it("Dateiname aus dem Projektnamen mit Endung .heat2d-project.json", () => {
    expect(projectFileName({ ...twoCases(), name: "Wand (Größe)" })).toBe("Wand-Grosse.heat2d-project.json");
    expect(projectFileName({ ...twoCases(), name: "" })).toBe("projekt.heat2d-project.json");
  });

  it("speichern → öffnen ergibt dasselbe Projekt", async () => {
    const m = memoryHost();
    expect(await saveProjectFile(twoCases(), m.host)).toBe("saved");
    expect(m.suggested).toBe("Probe.heat2d-project.json");
    expect(JSON.parse(m.text).format).toBe("heat2d-project");
    expect(await openProjectFile(m.host)).toEqual(twoCases());
  });

  it("öffnen erkennt Szenendateien (eine Variante); Abbruch → null", async () => {
    const m = memoryHost();
    m.text = serializeScene(sampleScene());
    expect(await openProjectFile(m.host)).toEqual(projectFromScene(sampleScene()));
    const abort = async () => {
      throw new DOMException("abgebrochen", "AbortError");
    };
    expect(await openProjectFile({ showOpenFilePicker: abort })).toBeNull();
    m.text = '{"format":"heat2d-project","version":1}';
    await expect(openProjectFile(m.host)).rejects.toThrow(/sceneVersion/);
  });
});
