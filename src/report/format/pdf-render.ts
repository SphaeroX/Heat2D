// PDF-Ausgabe des Berichts (Task_29): pdfmake 0.3 wird erst beim Erzeugen geladen (eigener Chunk), die
// Schrift Roboto (Regular, Medium) liegt als Asset bei und ist im Offline-Cache (`ttf` in den
// Workbox-Mustern). Roboto 3.016 hat kein U+202F (schmales geschütztes Leerzeichen, Tausendertrenner von
// `formatNumberLocale`) und kein „→“: nur im PDF wird U+202F durch U+00A0 und „→“ durch „->“ ersetzt
// (Entscheidung im Durchstich, Task_29; Glyphentest tests/unit/report/glyphs.test.ts).

import mediumUrl from "pdfmake/fonts/Roboto/Roboto-Medium.ttf?url";
import regularUrl from "pdfmake/fonts/Roboto/Roboto-Regular.ttf?url";

export interface ReportFonts {
  regular: Uint8Array;
  medium: Uint8Array;
}

/** Zeichen, die die eingebettete Schrift nicht hat, und ihr Ersatz (nur im PDF). */
export const PDF_CHAR_MAP: Readonly<Record<string, string>> = { " ": " ", "→": "->" };

const MAP_RE = new RegExp(`[${Object.keys(PDF_CHAR_MAP).join("")}]`, "g");
export const pdfText = (s: string): string => s.replace(MAP_RE, (c) => PDF_CHAR_MAP[c] ?? c);

let fontsPromise: Promise<ReportFonts> | null = null;

/** Lädt die Berichtsschrift (einmal je Sitzung). */
export function loadReportFonts(): Promise<ReportFonts> {
  fontsPromise ??= Promise.all(
    [regularUrl, mediumUrl].map(async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer())),
  ).then(([regular, medium]) => ({ regular: regular as Uint8Array, medium: medium as Uint8Array }));
  return fontsPromise;
}

/** Ersetzt in allen Texten der Dokumentdefinition die Zeichen aus `PDF_CHAR_MAP` (Binärdaten bleiben). */
// biome-ignore lint/suspicious/noExplicitAny: Dokumentdefinition von pdfmake ist frei geformt
function mapStrings(v: any, key = ""): any {
  if (typeof v === "string") return key === "image" ? v : pdfText(v);
  if (Array.isArray(v)) return v.map((x) => mapStrings(x));
  if (
    v &&
    typeof v === "object" &&
    !(v instanceof Uint8Array) &&
    !(v instanceof Date) &&
    !ArrayBuffer.isView(v)
  ) {
    // biome-ignore lint/suspicious/noExplicitAny: siehe oben
    const out: any = {};
    for (const [k, x] of Object.entries(v)) out[k] = k === "files" || k === "images" ? x : mapStrings(x, k);
    return out;
  }
  return v;
}

function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Anhänge (`files`) mit Bytes als Data-URL – pdfmake 0.3.15 bettet Uint8Array dort nicht ein. */
// biome-ignore lint/suspicious/noExplicitAny: siehe unten
function filesAsDataUrls(files: any): any {
  if (!files) return files;
  // biome-ignore lint/suspicious/noExplicitAny: frei geformt
  const out: any = {};
  for (const [k, f] of Object.entries(files as Record<string, { src: unknown; mimeType?: string }>)) {
    const src =
      f.src instanceof Uint8Array
        ? `data:${f.mimeType ?? "application/octet-stream"};base64,${base64(f.src)}`
        : f.src;
    out[k] = { ...f, src };
  }
  return out;
}

/** Erzeugt das PDF aus einer pdfmake-Dokumentdefinition. */
// biome-ignore lint/suspicious/noExplicitAny: Dokumentdefinition von pdfmake ist frei geformt
export async function renderPdf(definition: any, fonts: ReportFonts): Promise<Uint8Array> {
  const mod = await import("pdfmake/build/pdfmake");
  // biome-ignore lint/suspicious/noExplicitAny: UMD-Modul ohne passende Typen für 0.3.15
  const pdfMake: any = (mod as any).default ?? mod;
  pdfMake.addFonts({
    Roboto: { normal: fonts.regular, bold: fonts.medium, italics: fonts.regular, bolditalics: fonts.medium },
  });
  const def = mapStrings(definition);
  const doc = pdfMake.createPdf({
    defaultStyle: { font: "Roboto" },
    ...def,
    files: filesAsDataUrls(def.files),
  });
  const buf = await doc.getBuffer();
  return new Uint8Array(buf);
}

/** Berichtsmodell → PDF-Bytes (Schrift und pdfmake werden erst hier geladen). */
export async function reportPdf(model: import("../model").ReportModel): Promise<Uint8Array> {
  const [{ reportPdfDefinition }, fonts] = await Promise.all([import("./pdf"), loadReportFonts()]);
  return renderPdf(reportPdfDefinition(model), fonts);
}
