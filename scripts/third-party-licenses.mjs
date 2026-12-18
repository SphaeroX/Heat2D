// Erzeugt THIRD_PARTY_LICENSES.md (Task_22): alle Pakete, die in Web-App, MCP-Server oder Desktop-App
// ausgeliefert werden – npm-Laufzeitabhängigkeiten (inkl. mitgebündeltem Svelte-Laufzeitcode und Workbox) und
// Rust-Crates der Tauri-Hülle – mit Version, Lizenz und Quelle. Aufruf: `npm run licenses`.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const npmTree = (args) =>
  JSON.parse(execSync(`npm ls ${args} --all --json`, { encoding: "utf8", maxBuffer: 64 << 20 }));
const npm = new Map();
function walk(deps) {
  for (const [name, d] of Object.entries(deps ?? {})) {
    if (!d.version || npm.has(`${name}@${d.version}`)) continue;
    let pkg = {};
    try {
      pkg = JSON.parse(readFileSync(`node_modules/${name}/package.json`, "utf8"));
    } catch {}
    const repo = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
    npm.set(`${name}@${d.version}`, {
      name,
      version: d.version,
      license: (typeof pkg.license === "string" ? pkg.license : pkg.license?.type) ?? "siehe Paket",
      source: (repo ?? pkg.homepage ?? `https://www.npmjs.com/package/${name}`)
        .replace(/^git\+/, "")
        .replace(/\.git$/, ""),
    });
    walk(d.dependencies);
  }
}
walk(npmTree("--omit=dev").dependencies);
// zur Laufzeit gebündelte Entwicklungsabhängigkeiten: nur die Pakete selbst und ihre Abhängigkeiten (npm ls zeigt
// auch die Pfade über Entwicklungswerkzeuge, die nicht ausgeliefert werden)
const BUNDLED = new Set(["svelte", "workbox-window"]);
function pick(deps) {
  for (const [name, d] of Object.entries(deps ?? {})) {
    if (BUNDLED.has(name)) walk({ [name]: d });
    else pick(d.dependencies);
  }
}
pick(npmTree("svelte workbox-window").dependencies);

const meta = JSON.parse(
  execSync(
    "cargo metadata --format-version 1 --manifest-path src-tauri/Cargo.toml --filter-platform x86_64-pc-windows-msvc",
    {
      encoding: "utf8",
      maxBuffer: 256 << 20,
    },
  ),
);
const cargo = meta.packages
  .filter((p) => p.name !== "heat2d")
  .map((p) => ({
    name: p.name,
    version: p.version,
    license: p.license ?? "siehe Crate",
    source: p.repository ?? `https://crates.io/crates/${p.name}`,
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

const table = (rows) =>
  [
    "| Paket | Version | Lizenz | Quelle |",
    "|---|---|---|---|",
    ...rows.map((r) => `| ${r.name} | ${r.version} | ${r.license} | ${r.source} |`),
  ].join("\n");
const npmRows = [...npm.values()].sort((a, b) => a.name.localeCompare(b.name));
const md = `# Lizenzen von Drittanbietern

Heat2D selbst steht unter der MIT-Lizenz (siehe \`LICENSE\`). Ausgeliefert werden außerdem die folgenden Pakete; ihre Lizenztexte liegen den Paketen bei (npm: \`node_modules/<paket>\`, Rust: Quelle auf crates.io). **Generiert** mit \`npm run licenses\` – nicht von Hand bearbeiten.

Hinweis MPL-2.0: \`mediabunny\` (Video-Export) und einige Rust-Crates der Tauri-Hülle (z. B. \`cssparser\`, \`selectors\`) stehen unter der Mozilla Public License 2.0; Heat2D nutzt sie unverändert, der Quelltext ist unter der jeweils angegebenen Adresse verfügbar.

Hinweis Schrift: Die PDF-Berichte betten die Schrift **Roboto** (Regular, Medium; Version 3.016, © The Roboto Project Authors) aus dem Paket \`pdfmake\` ein. Sie steht unter der SIL Open Font License 1.1 (https://openfontlicense.org); „Roboto“ ist eine Marke von Google.

## Web-App und MCP-Server (npm, ${npmRows.length} Pakete)

${table(npmRows)}

## Desktop-App (Rust-Crates der Tauri-Hülle, Windows, ${cargo.length} Crates)

${table(cargo)}

## Modelle (nicht im Paket, beim ersten Gebrauch geladen)

Die KI-Erkennung im Dialog „Bild nachzeichnen“ (Task_78) lädt nach einem Hinweis einmalig Modellgewichte vom Hugging-Face-Konto des Herausgebers (Commit gepinnt, SHA-256 geprüft, danach im Browser-Cache). Sie liegen weder im Repository noch im Build.

| Modell | Variante | Lizenz | Quelle |
|---|---|---|---|
| EdgeTAM (Meta, Zhou et al. 2025) | ONNX fp16, Bild-Encoder + Prompt-Encoder/Masken-Decoder, ≈ 20,6 MB | Apache-2.0 | https://huggingface.co/onnx-community/EdgeTAM-ONNX (Commit 9c77c7bf), Original https://github.com/facebookresearch/EdgeTAM |
`;
writeFileSync("THIRD_PARTY_LICENSES.md", md);
console.log(`npm ${npmRows.length}, cargo ${cargo.length}`);
