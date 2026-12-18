import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import "../../../src/ui/theme/tokens.css";
import "../../../src/ui/theme/components.css";
import "../../../src/ui/theme/editor.css";
import type { CompareChoice } from "../../../src/core/project/compare-choice";
import { encodeField } from "../../../src/core/project/results";
import type { CompareSettings, Project } from "../../../src/core/project/types";
import type { ScaledField } from "../../../src/core/scene/color-scales";
import { compareFigures, compareImageSets } from "../../../src/report/compare/figures";
import { defaultReportOptions } from "../../../src/report/options";
import CompareDialog from "../../../src/ui/components/CompareDialog.svelte";
import ReportDialog from "../../../src/ui/components/ReportDialog.svelte";
import { createTranslator } from "../../../src/ui/i18n/translate";
import { compareInput, threeCases } from "../../unit/report/compare-helpers";

// Task_85: Auswahl im Berichtsdialog (Vergleich) wirkt auf die Vorschau und wird gemerkt; die Vergleichsansicht
// nutzt dieselbe Auswahl (Kennwert-Gruppen, Sensoren) für Tabelle und Kurven.

let app: ReturnType<typeof mount> | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  if (app) unmount(app);
  host?.remove();
  app = null;
  host = null;
});

const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid=${id}]`);
const waitFor = async (cond: () => boolean, ms = 10_000) => {
  const t0 = performance.now();
  while (!cond()) {
    if (performance.now() - t0 > ms) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 20));
  }
};

/** A und B mit |u|-Feld, C ohne */
function project(): Project {
  const p = threeCases();
  const speed = (m: number) => ({
    nx: 4,
    ny: 2,
    width: 0.1,
    height: 0.05,
    data: encodeField([0, m, m, m, 0, m, m, m]),
  });
  return {
    ...p,
    cases: p.cases.map((c, i) =>
      c.result && i < 2 ? { ...c, result: { ...c.result, fields: { speed: speed(i + 1) } } } : c,
    ),
  };
}

function openReport(choice?: CompareChoice) {
  const p = project();
  const saved: CompareChoice[] = [];
  const snaps: string[][] = [];
  host = document.createElement("div");
  document.body.append(host);
  app = mount(ReportDialog, {
    target: host,
    props: {
      t: createTranslator("de"),
      locale: "de",
      sceneName: "Platte",
      settings: { ...defaultReportOptions("de"), sections: [], format: "html" as const, author: "" },
      logo: null,
      snapshot: () => new Promise(() => {}),
      render: async () => ({ fileName: "x", mimeType: "text/html", bytes: new Uint8Array() }),
      save: async () => "cancelled" as const,
      onSettings: () => {},
      onLogo: () => {},
      onClose: () => {},
      initialMode: "compare" as const,
      compare: {
        cases: p.cases.map((c) => ({ id: c.id, name: c.name, status: "current" as const })),
        reference: "C1",
        target: null,
        snapshot: async (sel: { ids: string[]; reference: string; fields: ScaledField[] }) => {
          snaps.push([...sel.fields]);
          const fig = await compareFigures(p, sel.ids, sel.reference, "inferno");
          const images = await compareImageSets(p, sel.ids, sel.reference, "inferno", sel.fields, fig);
          return compareInput(p, { ids: sel.ids, reference: sel.reference, ...fig, images });
        },
        runMissing: async () => {},
        ...(choice ? { choice } : {}),
        onChoice: (c: CompareChoice) => saved.push(c),
      },
    },
  });
  flushSync();
  return { el: host, saved, snaps };
}

const frame = (el: HTMLElement) => (q(el, "report-preview") as HTMLIFrameElement | null)?.srcdoc ?? "";
/** Vergleichstabelle der Vorschau (HTML) */
const compareRows = (el: HTMLElement) => {
  const h = frame(el);
  const a = h.indexOf('data-table="compare-1"');
  return a < 0 ? "" : h.slice(a, h.indexOf("</table>", a));
};
const click = (el: HTMLElement, id: string) => {
  (q(el, id) as HTMLInputElement).click();
  flushSync();
};

describe("Berichtsdialog: Auswahl, was verglichen wird", () => {
  it("Größen nur mit Ergebnisfeld; |u| dazu → Bildvergleich in der Vorschau; Gruppen filtern; Auswahl gemerkt", async () => {
    const { el, saved, snaps } = openReport();
    await waitFor(() => frame(el).includes('data-figures="images-temperature"'));
    expect(snaps[0]).toEqual(["temperature"]);
    // erst nach dem Laden der Ergebnisse: |u| (A, B), keine Größe ohne Feld
    await waitFor(() => q(el, "report-field-speed") !== null);
    expect(q(el, "report-field-energy")).toBeNull();
    expect((q(el, "report-field-temperature") as HTMLInputElement).checked).toBe(true);
    expect(saved).toHaveLength(0); // Öffnen speichert nichts

    click(el, "report-field-speed");
    await waitFor(() => frame(el).includes('data-figures="images-speed"'));
    expect(snaps.at(-1)).toEqual(["temperature", "speed"]);
    expect(frame(el)).toContain("kein Feld dieser Größe");
    expect(saved.at(-1)?.fields).toEqual(["temperature", "speed"]);

    expect(compareRows(el)).toContain("T 1");
    click(el, "report-group-sensor");
    await waitFor(() => !compareRows(el).includes("T 1"));
    expect(saved.at(-1)?.groups).toEqual(["field", "body", "balance", "metric"]);

    click(el, "report-sensor-T1");
    await waitFor(() => !frame(el).includes('data-svg="sensor-T1"'));
    expect(saved.at(-1)?.sensors).toEqual([]);

    click(el, "report-case-C3");
    await waitFor(() => saved.at(-1)?.cases?.length === 2);
    expect(saved.at(-1)?.cases).toEqual(["C1", "C2"]);
  });

  it("gespeicherte Auswahl stellt Varianten, Größen und Gruppen wieder her", async () => {
    const { el, snaps } = openReport({ cases: ["C1", "C3"], fields: ["speed"], groups: ["field"] });
    await waitFor(() => frame(el).includes('data-figures="images-speed"'));
    expect(snaps[0]).toEqual(["speed"]);
    expect((q(el, "report-case-C2") as HTMLInputElement).checked).toBe(false);
    expect((q(el, "report-field-temperature") as HTMLInputElement).checked).toBe(false);
    expect((q(el, "report-group-sensor") as HTMLInputElement).checked).toBe(false);
    expect(frame(el)).not.toContain('data-figures="images-temperature"');
  });
});

describe("Vergleichsansicht: dieselbe Auswahl", () => {
  it("Gruppen und Sensoren filtern Tabelle und Kurven und werden gespeichert", () => {
    const p = project();
    const sets: CompareSettings[] = [];
    const show = (compare: CompareSettings) => {
      if (app) unmount(app);
      host?.remove();
      host = document.createElement("div");
      document.body.append(host);
      app = mount(CompareDialog, {
        target: host,
        props: {
          t: createTranslator("de"),
          locale: "de",
          tempUnit: "°C",
          colormap: "inferno",
          cases: p.cases.map((c) => ({
            id: c.id,
            name: c.name,
            status: "current" as const,
            ...(c.result ? { result: c.result } : {}),
          })),
          run: { kind: "steady", mode: "interactive" },
          compare,
          runState: null,
          onRunAll: () => {},
          onCancel: () => {},
          onSetRun: () => {},
          onSetCompare: (c: CompareSettings) => sets.push(c),
          onCsv: () => {},
          onClose: () => {},
        },
      });
      flushSync();
      return host;
    };
    const rows = (el: HTMLElement) =>
      [...el.querySelectorAll("[data-testid=compare-table] tbody tr")].map((r) => r.getAttribute("data-row"));
    let el = show({ reference: "C1", choice: { groups: ["field", "sensor"], fields: ["speed"] } });
    expect(rows(el)).toEqual(["field.max", "field.mean", "field.min", "sensor.T1"]);
    expect((q(el, "compare-field") as HTMLSelectElement).value).toBe("speed");
    expect(el.querySelectorAll("[data-testid=compare-curve]")).toHaveLength(1);
    click(el, "compare-sensor-T1");
    expect(sets.at(-1)?.choice).toEqual({ groups: ["field", "sensor"], fields: ["speed"], sensors: [] });
    el = show(sets.at(-1) as CompareSettings);
    expect(rows(el)).toEqual(["field.max", "field.mean", "field.min"]);
    expect(el.querySelectorAll("[data-testid=compare-curve]")).toHaveLength(0);
    click(el, "compare-group-balance");
    expect(sets.at(-1)?.choice?.groups).toEqual(["field", "sensor", "balance"]);
    el = show(sets.at(-1) as CompareSettings);
    expect(rows(el)).toContain("balance.supplied");
  });
});
