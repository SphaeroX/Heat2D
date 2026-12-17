// Kürzel des Pfad-Werkzeugs (Task_72): während ein Umriss offen ist, wählen L/S/Tab den Modus des nächsten
// Abschnitts, Umschalt+S den Spline mit glattem Übergang am Übergang. Ohne offenen Umriss gelten die normalen Kürzel.
import { describe, expect, it } from "vitest";
import { type KeyLike, pathModeKey } from "../../../../src/ui/editor/shortcuts";

const K = (key: string, over: Partial<KeyLike> = {}): KeyLike => ({
  key,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  metaKey: false,
  ...over,
});

describe("pathModeKey", () => {
  it("L = Linie, S = Spline, Umschalt+S = Spline mit glattem Übergang, Tab = umschalten", () => {
    expect(pathModeKey(K("l"))).toEqual({ mode: "line", smooth: false });
    expect(pathModeKey(K("L", { shiftKey: true }))).toEqual({ mode: "line", smooth: false });
    expect(pathModeKey(K("s"))).toEqual({ mode: "spline", smooth: false });
    expect(pathModeKey(K("S", { shiftKey: true }))).toEqual({ mode: "spline", smooth: true });
    expect(pathModeKey(K("Tab"))).toEqual({ mode: "toggle", smooth: false });
  });

  it("Strg/Cmd/Alt und andere Tasten: kein Moduswechsel", () => {
    expect(pathModeKey(K("l", { ctrlKey: true }))).toBeNull();
    expect(pathModeKey(K("s", { metaKey: true }))).toBeNull();
    expect(pathModeKey(K("s", { altKey: true }))).toBeNull();
    expect(pathModeKey(K("Tab", { shiftKey: true }))).toBeNull();
    expect(pathModeKey(K("p"))).toBeNull();
  });
});
