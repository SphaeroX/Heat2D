import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LIBRARY } from "../../../src/core/materials/library";
import { pdfText } from "../../../src/report/format/pdf-render";
import { REPORT_TEXTS } from "../../../src/report/texts";

// Task_29 (Aufarbeitung 7.2): Jedes Zeichen, das der Bericht ins PDF schreibt, hat eine Glyphe in der
// eingebetteten Schrift (Roboto Regular und Medium). Orakel: die cmap-Tabelle der TTF-Dateien (eigener kleiner
// Leser für Format 4 und 12), nach der Ersetzung PDF_CHAR_MAP aus pdf-render.ts (U+202F, „→“).

function cmap(file: string): Set<number> {
  const b = readFileSync(file);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = v.getUint16(4);
  let off = -1;
  for (let i = 0; i < n; i++) {
    const r = 12 + 16 * i;
    if (b.toString("latin1", r, r + 4) === "cmap") off = v.getUint32(r + 8);
  }
  const out = new Set<number>();
  const tables = v.getUint16(off + 2);
  for (let i = 0; i < tables; i++) {
    const st = off + v.getUint32(off + 4 + 8 * i + 4);
    const fmt = v.getUint16(st);
    if (fmt === 4) {
      const seg = v.getUint16(st + 6) / 2;
      for (let s = 0; s < seg; s++) {
        const end = v.getUint16(st + 14 + 2 * s);
        const start = v.getUint16(st + 16 + 2 * seg + 2 * s);
        for (let c = start; c <= end && c !== 0xffff; c++) out.add(c);
      }
    } else if (fmt === 12) {
      const groups = v.getUint32(st + 12);
      for (let g = 0; g < groups; g++) {
        const p = st + 16 + 12 * g;
        for (let c = v.getUint32(p); c <= v.getUint32(p + 4); c++) out.add(c);
      }
    }
  }
  return out;
}

const FORMATTER_CHARS = " −·×⁰¹²³⁴⁵⁶⁷⁸⁹⁻°–…≤≥≈→∞ΔλρεμβτηαΣ‰%";
const UNITS = "W/(m·K) kg/m³ J/(kg·K) W/m² W/m Pa·s 1/K m/s °C K mm";

describe("Glyphenabdeckung der PDF-Schrift", () => {
  const text = [
    ...Object.values(REPORT_TEXTS.de),
    ...Object.values(REPORT_TEXTS.en),
    ...LIBRARY.materials.flatMap((m) => [m.name.de, m.name.en]),
    FORMATTER_CHARS,
    UNITS,
    "0123456789,.;:()[]{}–-+=",
  ].join("");
  const mapped = pdfText(text);
  const need = [...new Set([...mapped].map((c) => c.codePointAt(0) as number))].filter((c) => c >= 0x20);

  for (const face of ["Regular", "Medium"])
    it(`Roboto ${face}`, () => {
      const have = cmap(`node_modules/pdfmake/fonts/Roboto/Roboto-${face}.ttf`);
      expect(have.size).toBeGreaterThan(500);
      const missing = need
        .filter((c) => !have.has(c))
        .map((c) => `U+${c.toString(16).toUpperCase()} ${String.fromCodePoint(c)}`);
      expect(missing).toEqual([]);
    });
});
