// Tastaturkürzel des Editors (docs/design.md, „Touch- und Fokusregeln“) → Aktionen. Kein DOM.

import type { Tool } from "./controller";

export type Shortcut =
  | { kind: "tool"; tool: Tool }
  | { kind: "delete" | "backspace" | "undo" | "redo" | "copy" | "paste" | "cut" | "duplicate" }
  | { kind: "escape" | "enter" | "playPause" | "step" | "fit" | "save" | "open" }
  /** Strg+Enter: stationär lösen (Task_11) */
  | { kind: "steady" }
  /** S: Sensor-Werkzeug (erneut drücken wechselt Thermometer → Wärmestrom → Bereichsmittel) */
  | { kind: "sensor" }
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
  Enter: { kind: "steady" },
};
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
  if (e.altKey) return null;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.ctrlKey || e.metaKey) {
    if (key === "z") return { kind: e.shiftKey ? "redo" : "undo" };
    return MOD_KEYS[key] ?? null;
  }
  const tool = TOOL_KEYS[key];
  if (tool && !e.shiftKey) return { kind: "tool", tool };
  if (key === "s" && !e.shiftKey) return { kind: "sensor" };
  const arrow = ARROWS[key];
  if (arrow) {
    const f = e.shiftKey ? 10 : 1;
    return { kind: "nudge", dx: arrow[0] * f, dy: arrow[1] * f };
  }
  return PLAIN_KEYS[key] ?? null;
}
