// Task_81: npm-Paket für `npx -y heat2d-mcp` (vorbereitet, nicht veröffentlicht). Vorlage mcp-package/package.json:
// bin, Dateiliste, Node ≥ 24, keine Laufzeit-Abhängigkeiten (Server als eine gebündelte Datei), MIT; das
// Bauskript setzt die Version aus der Haupt-package.json.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { packageJsonFor } from "../../../scripts/build-mcp-package.mjs";

const root = resolve(import.meta.dirname, "../../..");
const read = (p: string) => JSON.parse(readFileSync(resolve(root, p), "utf8"));

describe("mcp-package", () => {
  const tpl = read("mcp-package/package.json");
  const main = read("package.json");

  it("Vorlage: Name, bin, Dateien, Node ≥ 24, keine Abhängigkeiten, nicht privat", () => {
    expect(tpl.name).toBe("heat2d-mcp");
    expect(tpl.bin).toEqual({ "heat2d-mcp": "dist/main.js" });
    expect(tpl.files).toEqual(["dist", "app", "LICENSE", "THIRD_PARTY_LICENSES.md", "README.md"]);
    expect(tpl.engines).toEqual({ node: ">=24" });
    expect(tpl.license).toBe("MIT");
    expect(tpl.type).toBe("module");
    expect(tpl.private).toBeUndefined();
    expect(tpl.dependencies).toBeUndefined();
  });

  it("Bauskript übernimmt die Version der App", () => {
    expect(packageJsonFor(tpl, main.version).version).toBe(main.version);
    expect(packageJsonFor(tpl, "2.0.0")).toMatchObject({ name: "heat2d-mcp", version: "2.0.0" });
  });

  it("Bauskript ist als npm-Skript eingetragen", () => {
    expect(main.scripts["build:mcp-package"]).toBe("node scripts/build-mcp-package.mjs");
  });
});
