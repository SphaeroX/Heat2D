import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import { reportInputFromHost, reportModelJson } from "../../../src/api/report";
import { parseScene } from "../../../src/core/scene/serialize";
import { toolResult } from "../../../src/mcp/tools";
import { buildReport } from "../../../src/report/build";
import { defaultReportOptions } from "../../../src/report/options";
import { exampleScene } from "../report/helpers";

// Task_29: report.create über die Kommando-API (kopflos, HeadlessHost) und das MCP-Dateiergebnis.

async function setup() {
  const host = new HeadlessHost(exampleScene("iso10211-fall1"));
  const api = new HeatApi(host);
  host.attach(api);
  await host.ready();
  return { host, api };
}

describe("report.create", () => {
  it("json = buildReport mit derselben Momentaufnahme (bis auf Zeitpunkt)", async () => {
    const { host, api } = await setup();
    const r = await api.call("report.create", { format: "json", template: "short", title: "T" });
    expect(r.ok).toBe(true);
    const v = r.ok ? (r.value as { created: string; sections: { id: string }[] }) : null;
    const input = await reportInputFromHost(host, new Date(v?.created as string));
    const m = buildReport(input, {
      ...defaultReportOptions("de"),
      template: "short",
      sections: ["head", "figures", "sensors", "accuracy", "notes"],
      title: "T",
    });
    expect(JSON.parse(JSON.stringify(v))).toEqual(JSON.parse(JSON.stringify(reportModelJson(m))));
    expect(v?.sections.map((s) => s.id)).toEqual(["head", "figures", "sensors", "accuracy"]);
  });

  it("html und markdown kopflos; Szene im Anhang lädt wieder; pdf nicht verfügbar", async () => {
    const { host, api } = await setup();
    const h = await api.call("report.create", { format: "html", language: "en" });
    expect(h.ok).toBe(true);
    const hv = h.ok ? (h.value as { data: string; mimeType: string; fileName: string }) : null;
    expect(hv?.mimeType).toBe("text/html");
    const html = new TextDecoder().decode(Uint8Array.from(atob(hv?.data ?? ""), (c) => c.charCodeAt(0)));
    expect(html).toContain("Images are not available in this environment");
    const md = await api.call("report.create", { format: "markdown" });
    const mv = md.ok ? (md.value as { data: string; text: string }) : null;
    expect(mv?.text).toContain("# Simulationsbericht");
    const zip = unzipSync(Uint8Array.from(atob(mv?.data ?? ""), (c) => c.charCodeAt(0)));
    const scene = Object.keys(zip).find((k) => k.endsWith(".heat2d.json")) as string;
    expect(parseScene(new TextDecoder().decode(zip[scene]))).toEqual(host.doc());
    const pdf = await api.call("report.create", { format: "pdf" });
    expect(pdf.ok ? null : pdf.error.code).toBe("unavailable");
  });

  it("ungültige Parameter → invalid_params mit Pfad", async () => {
    const { api } = await setup();
    const r = await api.call("report.create", { format: "json", sections: ["head", "bogus"] });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe("invalid_params");
      expect(r.error.path).toContain("sections");
    }
    const f = await api.call("report.create", { format: "docx" });
    expect(f.ok ? null : f.error.code).toBe("invalid_params");
  });

  it("MCP: Datei als resource, nicht als Base64-Text; Markdown-Text lesbar", async () => {
    const { api } = await setup();
    const res = toolResult(await api.call("report.create", { format: "markdown" }));
    const kinds = res.content.map((c) => c.type);
    expect(kinds).toEqual(["resource", "text", "text"]);
    const r0 = res.content[0] as { resource: { uri: string; blob: string; mimeType: string } };
    expect(r0.resource.uri).toMatch(/^heat2d:\/\/report\/.+\.zip$/);
    expect(r0.resource.mimeType).toBe("application/zip");
    const meta = (res.content[1] as { text: string }).text;
    expect(meta).not.toContain(r0.resource.blob.slice(0, 40));
    expect((res.content[2] as { text: string }).text).toContain("## ");
  });
});
