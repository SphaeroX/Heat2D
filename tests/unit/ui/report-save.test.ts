import { describe, expect, it } from "vitest";
import { type ReportSaveHost, saveReportFile } from "../../../src/ui/report-save";

// Task_29: Bericht speichern – File System Access API (Desktop/Chrome) mit passendem Dateityp, sonst Download;
// Abbruch im Dialog ist kein Fehler.

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46]);

describe("saveReportFile", () => {
  it("Speicherdialog mit Name und Dateityp, schreibt die Bytes", async () => {
    let written: unknown = null;
    const seen: { suggestedName: string; types: { accept: Record<string, string[]> }[] }[] = [];
    const host: ReportSaveHost = {
      showSaveFilePicker: async (o) => {
        seen.push(o);
        return {
          createWritable: async () => ({
            write: async (d: unknown) => {
              written = d;
            },
            close: async () => {},
          }),
        };
      },
    };
    expect(await saveReportFile("b.pdf", "application/pdf", PDF, host)).toBe("saved");
    expect(written).toEqual(PDF);
    expect(seen[0]?.suggestedName).toBe("b.pdf");
    expect(seen[0]?.types[0]?.accept).toEqual({ "application/pdf": [".pdf"] });
  });

  it("Abbruch → cancelled; ohne Dialog → Download", async () => {
    const abort: ReportSaveHost = {
      showSaveFilePicker: async () => {
        throw new DOMException("x", "AbortError");
      },
    };
    expect(await saveReportFile("b.html", "text/html", PDF, abort)).toBe("cancelled");
    const clicks: string[] = [];
    const dl: ReportSaveHost = {
      document: {
        createElement: () => ({
          href: "",
          download: "",
          click() {
            clicks.push(this.download);
          },
        }),
      } as unknown as Document,
      URL: { createObjectURL: () => "blob:x", revokeObjectURL: () => {} },
    };
    expect(await saveReportFile("b.zip", "application/zip", PDF, dl)).toBe("downloaded");
    expect(clicks).toEqual(["b.zip"]);
  });
});
