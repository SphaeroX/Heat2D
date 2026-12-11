// Editoreinstellungen (Task_49): Objektfang an/aus als Browser-Einstellung, nicht in der Szene.
import { describe, expect, it } from "vitest";
import {
  DEFAULT_EDITOR_SETTINGS,
  EDITOR_SETTINGS_STORAGE_KEY,
  parseEditorSettings,
  serializeEditorSettings,
} from "../../../../src/ui/editor/editor-settings";

describe("Editoreinstellungen", () => {
  it("Standard: Objektfang an; eigener Speicherschlüssel", () => {
    expect(DEFAULT_EDITOR_SETTINGS.objectSnap).toBe(true);
    expect(parseEditorSettings(null)).toEqual(DEFAULT_EDITOR_SETTINGS);
    expect(EDITOR_SETTINGS_STORAGE_KEY).toBe("heat2d.editor");
  });

  it("Rundreise und Schutz gegen ungültige Einträge", () => {
    const off = { ...DEFAULT_EDITOR_SETTINGS, objectSnap: false };
    expect(parseEditorSettings(serializeEditorSettings(off))).toEqual(off);
    expect(parseEditorSettings("{kaputt")).toEqual(DEFAULT_EDITOR_SETTINGS);
    expect(parseEditorSettings('{"objectSnap":"nein"}')).toEqual(DEFAULT_EDITOR_SETTINGS);
  });
});
