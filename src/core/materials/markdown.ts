// Erzeugt docs/materials.md aus der Bibliothek (eine Quelle der Wahrheit: materials.json).
// Aktualisieren: HEAT2D_WRITE_DOCS=1 npx vitest run tests/unit/core/materials/materials-doc.test.ts

import { CATEGORIES, type MaterialCategory, type MaterialLibrary } from "./library";

const CAT_DE: Record<MaterialCategory, string> = {
  metal: "Metalle",
  electronics: "Elektronik und Halbleiter",
  "glass-ceramic": "Gläser und Keramik",
  building: "Baustoffe",
  insulation: "Dämmstoffe",
  wood: "Holz",
  natural: "Naturstoffe und Böden",
  plastic: "Kunststoffe und Elastomere",
  fluid: "Fluide",
};

const num = (v: number) => String(v).replace(".", ",");
const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();

export function materialsMarkdown(lib: MaterialLibrary): string {
  const out: string[] = [];
  const srcIndex = new Map(Object.keys(lib.sources).map((id, i) => [id, i + 1]));
  out.push("# Materialbibliothek");
  out.push("");
  out.push(
    "> Wann lesen: bevor du Stoffwerte änderst oder ergänzt. **Generiert** aus `src/core/materials/materials.json` – nicht von Hand bearbeiten; aktualisieren mit `HEAT2D_WRITE_DOCS=1 npx vitest run tests/unit/core/materials/materials-doc.test.ts`.",
  );
  out.push("");
  out.push(
    `${lib.materials.length} Stoffe in ${CATEGORIES.length} Kategorien, ${Object.keys(lib.sources).length} Quellen. Konstante Stoffwerte (keine Temperaturabhängigkeit in v1) in SI: λ in W/(m·K), ρ in kg/m³, c_p in J/(kg·K), μ (dynamische Viskosität, nur Fluide, für die Strömung ab Task_13) in Pa·s, β (Wärmeausdehnungskoeffizient, nur Fluide, für den Auftrieb ab Task_14) in 1/K. Jeder Wert trägt eine Quelle mit Fundstelle (Spalte „Quellen“ verweist auf die nummerierte Liste unten; Fundstelle und Originalangabe stehen in der JSON-Datei). Emissionsgrade sind nur angegeben, wo eine Quelle sie nennt (für die Strahlung ab Task_16).`,
  );
  out.push("");
  out.push(
    "Regeln: nur Einzelwerte mit Quellenangabe, keine Normtabellen kopieren (DIN EN ISO 10456 u. a. sind kostenpflichtig); Herstellerdatenblätter und offene Datenbanken (NIST WebBook, Ioffe, EnergyPlus/ASHRAE, USDA Wood Handbook) bevorzugt, Engineering ToolBox nur als letzte Wahl. Werte gelten für den Gültigkeitsbereich der Spalte „Gültig für“ (Originaltext der Quelle, englisch).",
  );
  for (const c of CATEGORIES) {
    const items = lib.materials.filter((m) => m.category === c);
    out.push("");
    out.push(`## ${CAT_DE[c]}`);
    out.push("");
    const fluid = c === "fluid";
    out.push(
      `| ID | Name | λ | ρ | c_p |${fluid ? " μ | β |" : ""} ε |${fluid ? "" : " α_s | τ_s |"} Gültig für | Quellen |`,
    );
    out.push(`|---|---|---|---|---|${fluid ? "---|---|" : ""}---|${fluid ? "" : "---|---|"}---|---|`);
    for (const m of items) {
      const refs = (
        ["k", "rho", "cp", "mu", "beta", "emissivity", "solarAbsorptance", "solarTransmittance"] as const
      )
        .map((p) => m.refs[p])
        .filter((r) => r !== undefined)
        .map((r) => srcIndex.get(r.source));
      const uniq = [...new Set(refs)].map((i) => `[${i}]`).join(" ");
      out.push(
        `| \`${m.id}\` | ${cell(m.name.de)} | ${num(m.k)} | ${num(m.rho)} | ${num(m.cp)} |${fluid ? ` ${m.mu === undefined ? "–" : num(m.mu)} | ${m.beta === undefined ? "–" : num(m.beta)} |` : ""} ${m.emissivity === null ? "–" : num(m.emissivity)} |${fluid ? "" : ` ${m.solarAbsorptance === undefined ? "–" : num(m.solarAbsorptance)} | ${m.solarTransmittance === undefined ? "–" : num(m.solarTransmittance)} |`} ${cell(m.validity)} | ${uniq} |`,
      );
    }
  }
  out.push("");
  out.push("## Quellen");
  out.push("");
  for (const [id, s] of Object.entries(lib.sources)) {
    out.push(
      `${srcIndex.get(id)}. ${s.publisher ? `${cell(s.publisher)}: ` : ""}${cell(s.title)}. <${s.url}> (abgerufen ${s.accessed}; ID \`${id}\`)`,
    );
  }
  out.push("");
  return out.join("\n");
}
