// Tastaturkürzel des Editors (docs/design.md, „Touch- und Fokusregeln“) → Aktionen. Kein DOM.

import type { Tool } from "./controller";

export type Shortcut =
  | { kind: "tool"; tool: Tool }
  | { kind: "delete" | "backspace" | "undo" | "redo" | "copy" | "paste" | "cut" | "duplicate" }
  | { kind: "escape" | "enter" | "playPause" | "step" | "fit" | "save" | "open" }
  /** Umschalt+Enter: offenen Umriss des Pfad-Werkzeugs als Wand beenden (Task_75) */
  | { kind: "finishWall" }
  /** Strg+Enter: stationär lösen (Task_11) */
  | { kind: "steady" }
  /** S: Sensor-Werkzeug (erneut drücken wechselt Thermometer → Wärmestrom → Bereichsmittel) */
  | { kind: "sensor" }
  /** M: Materialdarstellung ein/aus (Task_25) */
  | { kind: "materials" }
  /** Komma: Verlauf einen Eintrag zurück, Umschalt: zehn (Task_26; ←/→ ohne Auswahl entscheidet die App) */
  | { kind: "history"; direction: -1 | 1; big: boolean }
  /** [ / ]: Auswahl um ±15° drehen, mit Umschalt bzw. { / } um ±1° (Task_27; positiv = gegen den Uhrzeigersinn) */
  | { kind: "rotate"; deg: number }
  /** Strg+L: Sperre der Auswahl umschalten (Task_27) */
  | { kind: "lock" }
  | { kind: "nudge"; dx: number; dy: number }
  | { kind: "zoom"; factor: number };

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

const TOOL_KEYS: Record<string, Tool> = {
  v: "select",
  r: "rect",
  e: "ellipse",
  p: "polygon",
  b: "spline",
  f: "freehand",
  k: "knife",
  a: "airMass",
  t: "text",
  w: "heat",
  h: "hand",
  z: "zoom",
};
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};
const MOD_KEYS: Record<string, Shortcut> = {
  y: { kind: "redo" },
  c: { kind: "copy" },
  v: { kind: "paste" },
  x: { kind: "cut" },
  d: { kind: "duplicate" },
  "0": { kind: "fit" },
  s: { kind: "save" },
  o: { kind: "open" },
  l: { kind: "lock" },
  Enter: { kind: "steady" },
};
const ROTATE_KEYS: Record<string, number> = { "[": 15, "]": -15, "{": 1, "}": -1 };
const PLAIN_KEYS: Record<string, Shortcut> = {
  Delete: { kind: "delete" },
  Backspace: { kind: "backspace" },
  Escape: { kind: "escape" },
  Enter: { kind: "enter" },
  " ": { kind: "playPause" },
  ".": { kind: "step" },
  "+": { kind: "zoom", factor: 1.25 },
  "=": { kind: "zoom", factor: 1.25 },
  "-": { kind: "zoom", factor: 0.8 },
};

/** Aktion zur Taste oder null. Strg und Cmd (macOS) sind gleichwertig; Alt-Kombinationen bleiben frei. */
export function shortcutFor(e: KeyLike): Shortcut | null {
  // Klammern vor der Alt-Regel: auf deutschen Tastaturen kommen sie über AltGr (= Strg+Alt)
  const rot = ROTATE_KEYS[e.key];
  if (rot !== undefined && !e.metaKey) {
    const fine = e.shiftKey || e.key === "{" || e.key === "}";
    return { kind: "rotate", deg: fine ? Math.sign(rot) : rot };
  }
  if (e.altKey) return null;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.ctrlKey || e.metaKey) {
    if (key === "z") return { kind: e.shiftKey ? "redo" : "undo" };
    return MOD_KEYS[key] ?? null;
  }
  if (key === "Enter" && e.shiftKey) return { kind: "finishWall" };
  const tool = TOOL_KEYS[key];
  if (tool && !e.shiftKey) return { kind: "tool", tool };
  if (key === "s" && !e.shiftKey) return { kind: "sensor" };
  if (key === "m") return e.shiftKey ? null : { kind: "materials" };
  // Komma; mit Umschalt je nach Tastatur „;“ (DE) bzw. „<“ (US)
  if (key === "," || (e.shiftKey && (key === ";" || key === "<")))
    return { kind: "history", direction: -1, big: e.shiftKey };
  const arrow = ARROWS[key];
  if (arrow) {
    const f = e.shiftKey ? 10 : 1;
    return { kind: "nudge", dx: arrow[0] * f, dy: arrow[1] * f };
  }
  return PLAIN_KEYS[key] ?? null;
}

/**
 * Moduswechsel des Pfad-Werkzeugs (Task_72), nur solange ein Umriss offen ist (die App fragt das vor
 * `shortcutFor`): L = Linie, S = Spline, Umschalt+S = Spline mit glattem (tangentialem) Übergang, Tab = umschalten,
 * A = Bogen (Task_73; erneut A: tangential ↔ über drei Punkte).
 */
export function pathModeKey(
  e: KeyLike,
): { mode: "line" | "spline" | "arc" | "toggle"; smooth: boolean } | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === "Tab") return e.shiftKey ? null : { mode: "toggle", smooth: false };
  const key = e.key.toLowerCase();
  if (key === "l") return { mode: "line", smooth: false };
  if (key === "s") return { mode: "spline", smooth: e.shiftKey };
  if (key === "a") return { mode: "arc", smooth: false };
  return null;
}

/**
 * Kantenfang (Task_77): M schaltet ihn um, solange das Pfad-Werkzeug aktiv ist und die Szene ein eigenes Bild
 * enthält (die App fragt das vor `shortcutFor`; sonst bleibt M die Materialdarstellung).
 */
export function pathMagnetKey(e: KeyLike): boolean {
  return !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "m";
}
