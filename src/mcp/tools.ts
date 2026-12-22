// MCP-Werkzeuge aus dem Kommandokatalog (Task_19): einzige Quelle ist `src/api/catalog.ts`. Werkzeugname =
// Kommandoname mit „_“ statt „.“ (MCP-Namen: [a-zA-Z0-9_-]), Eingabeschema = JSON-Schema der Parameter.

import type { ApiResult } from "../api/api";
import { COMMANDS, type CommandDef } from "../api/catalog";
import type { GuideIndex, GuideText } from "../api/guides";
import { toJsonSchema } from "../api/schema";

export interface ToolInfo {
  name: string;
  description: string;
  inputSchema: { type: "object"; [k: string]: unknown };
}

export const toolName = (command: string): string => command.replace(".", "_");
export const commandName = (tool: string): string => tool.replace("_", ".");

export function catalogTools(commands: readonly CommandDef[] = COMMANDS): ToolInfo[] {
  return commands.map((c) => ({
    name: toolName(c.name),
    description: `${c.summary} Rückgabe: ${c.returns}.${c.edit ? " Bearbeitung (rückgängig machbar)." : ""}`,
    inputSchema: toJsonSchema(c.params) as ToolInfo["inputSchema"],
  }));
}

export type ToolContent =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string }
  | { type: "resource"; resource: { uri: string; mimeType: string; blob: string } };

export interface ToolResult {
  content: ToolContent[];
  isError?: boolean;
  [k: string]: unknown;
}

function isImage(v: unknown): v is { mimeType: string; data: string } {
  const o = v as { mimeType?: unknown; data?: unknown } | null;
  return (
    typeof o === "object" &&
    o !== null &&
    typeof o.mimeType === "string" &&
    o.mimeType.startsWith("image/") &&
    typeof o.data === "string"
  );
}

/** Dateiergebnis (report.create): Name, MIME-Typ und Base64-Daten, kein Bild */
function isFile(v: unknown): v is { fileName: string; mimeType: string; data: string; text?: string } {
  const o = v as { fileName?: unknown; mimeType?: unknown; data?: unknown } | null;
  return (
    typeof o === "object" &&
    o !== null &&
    typeof o.fileName === "string" &&
    typeof o.mimeType === "string" &&
    typeof o.data === "string"
  );
}

/** Anleitung (Task_86): Markdown als eigener Text statt als JSON-Zeichenkette (keine \n-Maskierung im Kontext). */
export function guideResult(r: GuideIndex | GuideText): ToolResult {
  if (!("text" in r)) return { content: [{ type: "text", text: JSON.stringify(r) }] };
  const { text, ...rest } = r;
  return {
    content: [
      { type: "text", text },
      { type: "text", text: JSON.stringify(rest) },
    ],
  };
}

/**
 * Ergebnis der Kommando-API → MCP-Inhalt: Bilder als image, Dateien (Bericht, Task_29) als resource mit kurzem
 * Text – nie als Base64-Text im Kontext; Markdown-Text eines Berichts zusätzlich als Text. Sonst JSON-Text.
 */
export function toolResult(r: ApiResult): ToolResult {
  if (!r.ok) {
    const e = r.error;
    return {
      content: [{ type: "text", text: `${e.code}: ${e.message}${e.path ? ` (Parameter ${e.path})` : ""}` }],
      isError: true,
    };
  }
  if (isFile(r.value)) {
    const { data, mimeType, fileName, text, ...rest } = r.value;
    const content: ToolContent[] = [
      {
        type: "resource",
        resource: { uri: `heat2d://report/${encodeURIComponent(fileName)}`, mimeType, blob: data },
      },
      { type: "text", text: JSON.stringify({ fileName, mimeType, ...rest }) },
    ];
    if (text) content.push({ type: "text", text });
    return { content };
  }
  if (isImage(r.value)) {
    const { data, mimeType, ...rest } = r.value as { data: string; mimeType: string } & Record<
      string,
      unknown
    >;
    return {
      content: [
        { type: "image", data, mimeType },
        { type: "text", text: JSON.stringify(rest) },
      ],
    };
  }
  return {
    content: [{ type: "text", text: r.value === undefined ? "null" : JSON.stringify(r.value, null, 2) }],
  };
}
