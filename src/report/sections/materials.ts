// Abschnitt „Materialien“ (Task_29): Kennwerte mit Einheiten und Quelle je Wert aus der Bibliothek
// (`matchLibrary`); geänderte oder eigene Materialien tragen keine Quelle.
import {
  LIBRARY,
  type LibraryMaterial,
  matchLibrary,
  materialEmissivity,
} from "../../core/materials/library";
import type { Block, ListItem, ReportSection } from "../model";
import { cell, NBSP, num, type SectionContext } from "./common";

/** verwendete Materialschlüssel: Hintergrund, dann Formen in Zeichenreihenfolge */
export function usedMaterials(doc: {
  background: { material: string };
  shapes: { material: string }[];
}): string[] {
  return [...new Set([doc.background.material, ...doc.shapes.map((s) => s.material)])];
}

const REF_KEYS = [
  "k",
  "rho",
  "cp",
  "emissivity",
  "mu",
  "beta",
  "solarAbsorptance",
  "solarTransmittance",
] as const;

function sourceIds(e: LibraryMaterial): string[] {
  const refs = e.refs as Partial<Record<(typeof REF_KEYS)[number], { source: string }>>;
  return [...new Set(REF_KEYS.flatMap((k) => (refs[k] ? [refs[k].source] : [])))];
}

export function materialsSection(ctx: SectionContext): ReportSection {
  const { input, t, lang } = ctx;
  const d = input.doc;
  const numbering = new Map<string, number>();
  const rows = usedMaterials(d).flatMap((key) => {
    const m = d.materials[key];
    if (!m) return [];
    const lib = matchLibrary(key, m);
    const extra: string[] = [];
    if (m.phase === "fluid") {
      if (m.mu !== undefined) extra.push(`μ = ${num(m.mu, lang)}${NBSP}Pa·s`);
      if (m.beta !== undefined) extra.push(`β = ${num(m.beta, lang)}${NBSP}1/K`);
    } else if (d.radiation) extra.push(`ε = ${num(materialEmissivity(key, m), lang)}`);
    let source = t("materials.own");
    if (lib) {
      const ids = sourceIds(lib);
      for (const id of ids) if (!numbering.has(id)) numbering.set(id, numbering.size + 1);
      source = ids.map((id) => `[${numbering.get(id)}]`).join(" ");
    }
    return [
      [
        cell(m.name),
        cell(`${num(m.k, lang)}${NBSP}W/(m·K)`, m.k, "W/(m·K)"),
        cell(`${num(m.rho, lang)}${NBSP}kg/m³`, m.rho, "kg/m³"),
        cell(`${num(m.cp, lang)}${NBSP}J/(kg·K)`, m.cp, "J/(kg·K)"),
        cell(extra.join(", ") || t("common.none")),
        cell(source),
      ],
    ];
  });
  const blocks: Block[] = [
    {
      kind: "table",
      id: "materials",
      columns: [
        t("materials.name"),
        t("materials.k"),
        t("materials.rho"),
        t("materials.cp"),
        t("materials.extra"),
        t("materials.source"),
      ],
      numeric: [false, true, true, true, false, false],
      rows,
    },
  ];
  if (numbering.size > 0) {
    const items: ListItem[] = [...numbering.entries()].map(([id, n]) => {
      const s = LIBRARY.sources[id];
      const text = s
        ? `[${n}] ${s.title}. ${s.publisher}, ${t("materials.accessed", { date: s.accessed })}.`
        : `[${n}] ${id}`;
      return s?.url ? { text, url: s.url } : { text };
    });
    blocks.push({ kind: "text", text: t("materials.sources") });
    blocks.push({ kind: "list", items });
  }
  return { id: "materials", title: t("section.materials"), blocks };
}
