import { describe, expect, it } from "vitest";
import { layoutFor } from "../../../../src/ui/editor/layout";
import { type KeyLike, shortcutFor } from "../../../../src/ui/editor/shortcuts";
import { formatSimTime } from "../../../../src/ui/i18n/format";

// Tastaturkürzel nach docs/design.md (Touch- und Fokusregeln), Breakpoints nach Abschnitt „Haupt-Editor“.

const k = (key: string, mods: { ctrl?: boolean; shift?: boolean; alt?: boolean; meta?: boolean } = {}) => ({
  key,
  ctrlKey: mods.ctrl ?? false,
  shiftKey: mods.shift ?? false,
  altKey: mods.alt ?? false,
  metaKey: mods.meta ?? false,
});

describe("Tastaturkürzel", () => {
  it("Werkzeuge V R E P H Z", () => {
    expect(shortcutFor(k("v"))).toEqual({ kind: "tool", tool: "select" });
    expect(shortcutFor(k("R"))).toEqual({ kind: "tool", tool: "rect" });
    expect(shortcutFor(k("e"))).toEqual({ kind: "tool", tool: "ellipse" });
    expect(shortcutFor(k("p"))).toEqual({ kind: "tool", tool: "polygon" });
    expect(shortcutFor(k("h"))).toEqual({ kind: "tool", tool: "hand" });
    expect(shortcutFor(k("z"))).toEqual({ kind: "tool", tool: "zoom" });
  });

  it("Pfadwerkzeuge (Task_23): B = Spline, F = Freihand", () => {
    expect(shortcutFor(k("b"))).toEqual({ kind: "tool", tool: "spline" });
    expect(shortcutFor(k("F"))).toEqual({ kind: "tool", tool: "freehand" });
  });

  it("Bearbeiten: Entf, Strg+Z/Y, Strg+Umschalt+Z, Kopieren/Einfügen/Ausschneiden/Duplizieren, Esc, Enter", () => {
    expect(shortcutFor(k("Delete"))).toEqual({ kind: "delete" });
    expect(shortcutFor(k("Backspace"))).toEqual({ kind: "backspace" });
    expect(shortcutFor(k("z", { ctrl: true }))).toEqual({ kind: "undo" });
    expect(shortcutFor(k("z", { meta: true }))).toEqual({ kind: "undo" });
    expect(shortcutFor(k("y", { ctrl: true }))).toEqual({ kind: "redo" });
    expect(shortcutFor(k("Z", { ctrl: true, shift: true }))).toEqual({ kind: "redo" });
    expect(shortcutFor(k("c", { ctrl: true }))).toEqual({ kind: "copy" });
    expect(shortcutFor(k("v", { ctrl: true }))).toEqual({ kind: "paste" });
    expect(shortcutFor(k("x", { ctrl: true }))).toEqual({ kind: "cut" });
    expect(shortcutFor(k("d", { ctrl: true }))).toEqual({ kind: "duplicate" });
    expect(shortcutFor(k("Escape"))).toEqual({ kind: "escape" });
    expect(shortcutFor(k("Enter"))).toEqual({ kind: "enter" });
  });

  it("Pfeiltasten verschieben um eine Fangweite, mit Umschalt um zehn", () => {
    expect(shortcutFor(k("ArrowLeft"))).toEqual({ kind: "nudge", dx: -1, dy: 0 });
    expect(shortcutFor(k("ArrowUp", { shift: true }))).toEqual({ kind: "nudge", dx: 0, dy: 10 });
  });

  it("Zeit und Ansicht: Leertaste, Punkt, Strg+0, Strg+S/O", () => {
    expect(shortcutFor(k(" "))).toEqual({ kind: "playPause" });
    expect(shortcutFor(k("."))).toEqual({ kind: "step" });
    expect(shortcutFor(k("0", { ctrl: true }))).toEqual({ kind: "fit" });
    expect(shortcutFor(k("+"))).toEqual({ kind: "zoom", factor: 1.25 });
    expect(shortcutFor(k("-"))).toEqual({ kind: "zoom", factor: 0.8 });
    expect(shortcutFor(k("s", { ctrl: true }))).toEqual({ kind: "save" });
    expect(shortcutFor(k("o", { ctrl: true }))).toEqual({ kind: "open" });
    expect(shortcutFor(k("q"))).toBeNull();
    expect(shortcutFor(k("v", { alt: true }))).toBeNull();
  });
});

describe("Breakpoints", () => {
  it("desktop / compact / tablet-l / tablet-p", () => {
    expect(layoutFor(1440, 900, false)).toBe("desktop");
    expect(layoutFor(1280, 800, false)).toBe("desktop");
    expect(layoutFor(1100, 800, false)).toBe("compact");
    expect(layoutFor(1180, 820, true)).toBe("tablet-l");
    expect(layoutFor(820, 1180, true)).toBe("tablet-p");
    expect(layoutFor(950, 700, false)).toBe("tablet-l");
    expect(layoutFor(860, 1000, false)).toBe("tablet-p");
    expect(layoutFor(600, 900, true)).toBe("tablet-p");
  });
});

describe("Simulierte Zeit", () => {
  it("hh:mm:ss,d mit Sprachformat", () => {
    expect(formatSimTime(0, "de")).toBe("00:00:00,0");
    expect(formatSimTime(161.34, "de")).toBe("00:02:41,3");
    expect(formatSimTime(161.34, "en")).toBe("00:02:41.3");
    expect(formatSimTime(3600 * 27 + 59.96, "de")).toBe("27:01:00,0");
    expect(formatSimTime(Number.NaN, "de")).toBe("–");
  });

  it("S wählt das Sensor-Werkzeug (Task_09); Strg+S bleibt Speichern", () => {
    const k = (key: string, mod: Partial<KeyLike> = {}) =>
      shortcutFor({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mod });
    expect(k("s")).toEqual({ kind: "sensor" });
    expect(k("S")).toEqual({ kind: "sensor" });
    expect(k("s", { ctrlKey: true })).toEqual({ kind: "save" });
  });
});

describe("Materialdarstellung (Task_25)", () => {
  it("M schaltet die Materialdarstellung; Umschalt+M und Strg+M nicht", () => {
    const k = (key: string, mods: Partial<{ shiftKey: boolean; ctrlKey: boolean }> = {}) =>
      shortcutFor({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });
    expect(k("m")).toEqual({ kind: "materials" });
    expect(k("M")).toEqual({ kind: "materials" });
    expect(k("m", { shiftKey: true })).toBeNull();
    expect(k("m", { ctrlKey: true })).toBeNull();
  });
});

describe("Verlauf (Task_26)", () => {
  it("Komma spult einen Eintrag zurück, Umschalt+Komma zehn; Pfeile bleiben Verschieben (App entscheidet)", () => {
    const k = (key: string, mods: Partial<{ shiftKey: boolean; ctrlKey: boolean }> = {}) =>
      shortcutFor({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });
    expect(k(",")).toEqual({ kind: "history", direction: -1, big: false });
    expect(k(";", { shiftKey: true })).toEqual({ kind: "history", direction: -1, big: true });
    expect(k("<", { shiftKey: true })).toEqual({ kind: "history", direction: -1, big: true });
    expect(k(",", { ctrlKey: true })).toBeNull();
    expect(k("ArrowLeft")).toEqual({ kind: "nudge", dx: -1, dy: 0 });
  });
});

describe("Drehen und Sperren (Task_27)", () => {
  it("[ / ] drehen um 15°, mit Umschalt bzw. { / } um 1° (auch mit AltGr); Strg+L sperrt", () => {
    const k = (key: string, mods: Partial<{ shiftKey: boolean; ctrlKey: boolean; altKey: boolean }> = {}) =>
      shortcutFor({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });
    expect(k("[")).toEqual({ kind: "rotate", deg: 15 });
    expect(k("]")).toEqual({ kind: "rotate", deg: -15 });
    expect(k("[", { shiftKey: true })).toEqual({ kind: "rotate", deg: 1 });
    expect(k("{", { shiftKey: true })).toEqual({ kind: "rotate", deg: 1 });
    expect(k("}", { shiftKey: true })).toEqual({ kind: "rotate", deg: -1 });
    // AltGr (deutsche Tastatur) meldet Strg+Alt
    expect(k("[", { ctrlKey: true, altKey: true })).toEqual({ kind: "rotate", deg: 15 });
    expect(k("l", { ctrlKey: true })).toEqual({ kind: "lock" });
    expect(k("l")).toBeNull();
  });
});
