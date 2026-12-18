// App-Seite der Kopplung ohne Installation (Task_81): Kopplungsfragment `#mcp=<port>:<token>` lesen und danach
// aus der Adresse entfernen (andere Fragment-Teile wie der Teilen-Link `s=` bleiben), „Immer erlauben“ je
// Server-Port als Browser-Einstellung (`heat2d.mcp.trusted`, JSON-Liste der Ports).

export interface Pairing {
  port: number;
  token: string;
}

export const MCP_TRUST_KEY = "heat2d.mcp.trusted";

const PART = /^mcp=(\d{1,5}):([A-Za-z0-9_-]{16,128})$/;

const parts = (hash: string): string[] => hash.replace(/^#/, "").split("&").filter(Boolean);

export function parsePairing(hash: string): Pairing | null {
  for (const p of parts(hash)) {
    const m = PART.exec(p);
    if (!m) continue;
    const port = Number(m[1]);
    if (port < 1 || port > 65535) return null;
    return { port, token: m[2] as string };
  }
  return null;
}

/** Fragment ohne Kopplungsteil ("" wenn nichts bleibt) */
export function stripPairing(hash: string): string {
  const rest = parts(hash).filter((p) => !p.startsWith("mcp="));
  return rest.length ? `#${rest.join("&")}` : "";
}

function trustedPorts(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((p): p is number => Number.isInteger(p)) : [];
  } catch {
    return [];
  }
}

export const isTrusted = (raw: string | null, port: number): boolean => trustedPorts(raw).includes(port);

export function addTrusted(raw: string | null, port: number): string {
  const ports = trustedPorts(raw);
  if (!ports.includes(port)) ports.push(port);
  return JSON.stringify(ports);
}
