// Baut das npm-Paket `heat2d-mcp` (Task_81) nach mcp-package/: Server als eine gebündelte Datei ohne
// Laufzeit-Abhängigkeiten (dist/main.js, mit Shebang), die gebaute App mit Basis „/“ (app/, vom Server unter
// http://127.0.0.1:<port>/ ausgeliefert), LICENSE, THIRD_PARTY_LICENSES.md und package.json mit der Version der App.
// Aufruf: `npm run build:mcp-package`, Probe: `cd mcp-package && npm pack`. Veröffentlichen nur nach Freigabe
// (Schritte in docs/mcp.md).
import { copyFileSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** package.json des Pakets: Vorlage + Version der App */
export function packageJsonFor(template, version) {
  return { ...template, version };
}

async function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const out = resolve(root, "mcp-package");
  const { build } = await import("vite");
  // 1. Server, alle Abhängigkeiten eingebunden
  await build({
    configFile: false,
    root,
    logLevel: "warn",
    publicDir: false,
    ssr: { noExternal: true, target: "node" },
    build: {
      ssr: resolve(root, "src/mcp/main.ts"),
      outDir: resolve(out, "dist"),
      emptyOutDir: true,
      target: "node24",
      minify: false,
      rolldownOptions: { output: { banner: "#!/usr/bin/env node", entryFileNames: "main.js" } },
    },
  });
  // 2. App mit Basis „/“ (lokale Auslieferung)
  process.env.HEAT2D_BASE = "/";
  await build({ root, logLevel: "warn", build: { outDir: resolve(out, "app"), emptyOutDir: true } });
  // lokale Arbeitsordner aus public/ (nicht versioniert, z. B. _tmp-…) nicht ausliefern
  for (const f of readdirSync(resolve(out, "app")))
    if (f.startsWith("_tmp")) rmSync(resolve(out, "app", f), { recursive: true });
  // 3. Lizenzen und package.json
  copyFileSync(resolve(root, "LICENSE"), resolve(out, "LICENSE"));
  copyFileSync(resolve(root, "THIRD_PARTY_LICENSES.md"), resolve(out, "THIRD_PARTY_LICENSES.md"));
  const tplPath = resolve(out, "package.json");
  const version = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")).version;
  const pkg = packageJsonFor(JSON.parse(readFileSync(tplPath, "utf8")), version);
  writeFileSync(tplPath, `${JSON.stringify(pkg, null, 2)}\n`);
  process.stdout.write(`heat2d-mcp ${version} gebaut: ${out}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((e) => {
    process.stderr.write(`${e.stack ?? e}\n`);
    process.exit(1);
  });
}
