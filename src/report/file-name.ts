// Dateinamen und Prüfsumme des Berichts (Task_29). Muster wie sceneFileName (Umlaute, Sonderzeichen).

import { serializeProject } from "../core/project/serialize";
import type { Project } from "../core/project/types";
import { serializeScene } from "../core/scene/serialize";
import type { SceneDocument } from "../core/scene/types";

/** sicherer Dateiname-Stamm aus freiem Text (ASCII, ohne Sonderzeichen) */
export function safeBase(name: string, fallback: string): string {
  return (
    name
      .replace(/ß/g, "ss")
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || fallback
  );
}

export const REPORT_EXTENSIONS = { pdf: ".pdf", html: ".html", markdown: ".zip", json: ".json" } as const;

export function reportFileName(title: string, format: keyof typeof REPORT_EXTENSIONS): string {
  return `${safeBase(title, "bericht")}${REPORT_EXTENSIONS[format]}`;
}

/** SHA-256 der gespeicherten Szenendatei als Hex (Web Crypto; Browser und Node ≥ 20) */
export async function sceneChecksum(doc: SceneDocument): Promise<string> {
  const bytes = new TextEncoder().encode(serializeScene(doc));
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** SHA-256 der gespeicherten Projektdatei als Hex (Vergleichsbericht, Task_54) */
export async function projectChecksum(p: Project): Promise<string> {
  const bytes = new TextEncoder().encode(serializeProject(p));
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}
