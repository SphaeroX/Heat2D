// Task_68: Kommentare aus WGSL-Quellen entfernen, die als `?raw` in den Produktions-Build eingehen (≈ 130 kB
// Shadertext im Start-Chunk, davon mehr als die Hälfte Kommentare). WGSL hat keine Zeichenkettenliterale, daher
// sind `//` und `/* … */` (verschachtelbar) außerhalb von Kommentaren immer Kommentaranfänge. Der Code bleibt
// Token für Token gleich; Zeilen ohne Code entfallen, Einrückung und Leerraum am Zeilenende ebenso (in WGSL bedeutungslos).
import type { Plugin } from "vite";

export function stripWgslComments(src: string): string {
  let out = "";
  let depth = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const n = src[i + 1];
    if (depth > 0) {
      if (c === "/" && n === "*") {
        depth++;
        i++;
      } else if (c === "*" && n === "/") {
        depth--;
        i++;
      } else if (c === "\n") out += "\n";
      continue;
    }
    if (c === "/" && n === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      if (i < src.length) out += "\n";
      continue;
    }
    if (c === "/" && n === "*") {
      depth = 1;
      i++;
      continue;
    }
    out += c;
  }
  return out
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.trim() !== "")
    .join("\n");
}

const RAW = /^export default (".*")\s*;?\s*$/s;

/** Vite-Plugin (nur Build): `*.wgsl?raw` ohne Kommentare */
export function wgslStripPlugin(): Plugin {
  return {
    name: "heat2d-wgsl-strip",
    apply: "build",
    transform(code: string, id: string) {
      if (!/\.wgsl\?raw$/.test(id)) return null;
      const m = RAW.exec(code);
      if (!m) return null;
      return {
        code: `export default ${JSON.stringify(stripWgslComments(JSON.parse(m[1] as string) as string))}`,
        map: null,
      };
    },
  };
}
