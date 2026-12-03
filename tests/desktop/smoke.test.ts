// Task_22: Rauchtest der Desktop-App (Tauri 2, WebView2). Startet die gebaute `heat2d.exe --smoke=<datei>`: die App
// rechnet mindestens 50 Schritte und löst ISO 10211 Fall 1 auf der GPU; Bericht als JSON. Ohne Build
// (`npm run tauri build`) übersprungen. Aufruf: `npm run test:desktop`.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const exe = resolve(import.meta.dirname, "../../src-tauri/target/release/heat2d.exe");

describe.skipIf(!existsSync(exe))("Desktop-App (Tauri)", () => {
  it("startet, rechnet und nutzt WebGPU in WebView2 (sonst CPU-Modus)", async () => {
    const out = join(mkdtempSync(join(tmpdir(), "heat2d-smoke-")), "report.json");
    const code = await new Promise<number | null>((res, rej) => {
      const p = spawn(exe, [`--smoke=${out}`], { stdio: "ignore" });
      const timer = setTimeout(() => {
        p.kill();
        rej(new Error("Zeitüberschreitung"));
      }, 150_000);
      p.on("exit", (c) => {
        clearTimeout(timer);
        res(c);
      });
    });
    const report = JSON.parse(readFileSync(out, "utf8"));
    console.log(`[desktop smoke] ${JSON.stringify(report)}`);
    expect(report.ok, JSON.stringify(report)).toBe(true);
    expect(code).toBe(0);
    expect(["gpu", "cpu"]).toContain(report.backend);
    expect(report.steps).toBeGreaterThanOrEqual(50);
    if (report.backend === "gpu") expect(report.iso10211case1.ok).toBe(true);
  }, 180_000);
});
