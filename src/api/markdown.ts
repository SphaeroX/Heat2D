// Erzeugt docs/api.md aus dem Kommandokatalog (Task_18).
// Aktualisieren: HEAT2D_WRITE_DOCS=1 npx vitest run tests/unit/api/api-doc.test.ts

import { type CommandDef, type CommandGroup, GROUP_TITLE } from "./catalog";
import { describeParam, type ParamSpec } from "./schema";

const typeOf = (s: ParamSpec): string => {
  switch (s.type) {
    case "number":
      return s.integer ? "Ganzzahl" : s.quantity ? "Zahl | Text mit Einheit" : "Zahl";
    case "string":
      return s.enum ? s.enum.map((e) => `\`${e}\``).join(" \\| ") : "Text";
    case "boolean":
      return "true/false";
    case "array":
      return `Liste von ${typeOf(s.items)}`;
    case "json":
      return "JSON";
  }
};

const cell = (t: string) => t.replace(/\|/g, "\\|").replace(/\n/g, " ");

export function apiMarkdown(commands: readonly CommandDef[]): string {
  const out: string[] = [
    "# Kommando-API",
    "",
    "> Wann lesen: bevor du Kommandos, Skripte oder die MCP-Anbindung (Task_19) nutzt oder änderst. **Generiert** aus `src/api/catalog.ts` – nicht von Hand bearbeiten; aktualisieren mit `HEAT2D_WRITE_DOCS=1 npx vitest run tests/unit/api/api-doc.test.ts`.",
    "",
    "Alle Editor- und Simulationsaktionen sind Kommandos mit benannten Parametern. Die Oberfläche, die Skriptkonsole und (ab Task_19) der MCP-Server nutzen denselben Katalog (`HeatApi` in `src/api/api.ts`).",
    "",
    "- **Ergebnis:** `{ ok: true, value }` oder `{ ok: false, error: { code, message, path? } }`; Codes: `invalid_params` (Parameter, mit Pfad), `unknown_command`, `rejected` (z. B. Form fehlt, Szene danach ungültig – das Dokument bleibt unverändert), `unavailable` (im aktuellen Zustand nicht möglich), `internal`.",
    '- **Einheiten:** intern SI. Parameter mit Größe nehmen eine Zahl in SI oder einen Text mit Einheit an (`"20 °C"`, `"5 mm"`, `"0,04 W/(m·K)"`, `"2 h"`); Dezimalkomma wird erkannt. JSON-Parameter (Szene, Rolle, Material, Änderungen) sind SI wie im Szenenformat (`docs/scene-format.md`).',
    "- **Historie:** Kommandos mit „Bearbeitung: ja“ sind je ein Schritt von Undo/Redo; Simulationssteuerung und Abfragen nicht.",
    "",
    "## Skriptkonsole",
    "",
    "Skripte sind JavaScript (Rumpf einer `async`-Funktion, `await` erlaubt, `return` liefert das Ergebnis) und laufen in einem Web Worker ohne DOM- und Netzwerkzugriff. Sichtbar sind nur `heat` und `console`:",
    "",
    '- `await heat.<gruppe>.<name>(params)` bzw. `await heat.call("gruppe.name", params)` – Fehler werden als `HeatError` (Felder `code`, `path`) geworfen.',
    '- `heat.at(t, fn)` – einmalig bei simulierter Zeit `t` (s oder Text, z. B. `"1 h"`); `heat.every(periode, fn, { start })` – periodisch, erstmals bei `start` (Standard: jetzt + Periode); `heat.cancel(id)`.',
    "- Aufgaben feuern **exakt** zur geplanten simulierten Zeit, unabhängig von der Bildrate: die Laufzeit hält dort an (letzter Schritt verkürzt), und solange eine Aufgabe läuft (auch asynchron), steht die Simulation (höchstens 10 s Wandzeit). „Stopp“ beendet die Sandbox und meldet alle Aufgaben ab.",
    "- Grenzen: dynamisches `import()` ist gesperrt; Skripte teilen keine Variablen zwischen zwei Ausführungen.",
    "",
    "```js",
    "// alle 60 s simulierte Zeit den Sensor T1 ausgeben, nach 1 h die Heizung abschalten",
    "heat.every(60, async (t) => {",
    "  const [s] = await heat.sensors.read();",
    "  console.log(t, s.value - 273.15);",
    "});",
    'heat.at("1 h", () => heat.shape.update({ id: "rect-1", role: { kind: "none" } }));',
    "await heat.sim.play();",
    "```",
    "",
  ];
  const groups = [...new Set(commands.map((c) => c.group))] as CommandGroup[];
  for (const g of groups) {
    out.push(`## ${GROUP_TITLE[g]}`, "");
    for (const c of commands.filter((x) => x.group === g)) {
      out.push(`### \`${c.name}\``, "", c.summary, "");
      out.push(`- Bearbeitung: ${c.edit ? "ja" : "nein"}`, `- Rückgabe: ${c.returns}`, "");
      const ps = Object.entries(c.params);
      if (ps.length) {
        out.push("| Parameter | Typ | Pflicht | Beschreibung |", "|---|---|---|---|");
        for (const [k, s] of ps) {
          out.push(
            `| \`${k}\` | ${cell(typeOf(s))} | ${s.optional ? "nein" : "ja"} | ${cell(describeParam(s))} |`,
          );
        }
        out.push("");
      }
      out.push(
        "```js",
        `await heat.call(${JSON.stringify(c.name)}, ${JSON.stringify(c.example)});`,
        "```",
        "",
      );
    }
  }
  return `${out.join("\n").trimEnd()}\n`;
}
