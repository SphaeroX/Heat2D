// Kopplung ohne Installation (Task_81, Node): Einmal-Token für den Kopplungslink `<app>#mcp=<port>:<token>`.
// Ein Token gilt ab der Ausgabe 10 min (Kopplungsfenster; innerhalb der Frist mehrfach nutzbar, z. B. Tab neu
// laden), Vergleich zeitkonstant. Aufarbeitung: docs/research/Task_81-mcp-browser.md.

import { randomBytes, timingSafeEqual } from "node:crypto";

/** veröffentlichte Web-App (GitHub Pages) – Origin standardmäßig erlaubt, aber nur mit gültigem Token */
export const PAGES_URL = "https://sphaerox.github.io/Heat2D/";
export const PAGES_ORIGIN = "https://sphaerox.github.io";
/** Kopplungsfenster eines Tokens, ms */
export const PAIRING_TTL_MS = 10 * 60_000;

export type TokenCheck = "ok" | "expired" | "unknown" | "missing";

export class PairingTokens {
  private readonly ttlMs: number;
  private readonly now: () => number;
  /** Token → Ausgabezeit */
  private readonly issued = new Map<string, number>();

  constructor(opts: { ttlMs?: number; now?: () => number } = {}) {
    this.ttlMs = opts.ttlMs ?? PAIRING_TTL_MS;
    this.now = opts.now ?? Date.now;
  }

  /** neuer Token: 24 Zufallsbytes, Base64url (32 Zeichen) */
  issue(): string {
    this.prune();
    const t = randomBytes(24).toString("base64url");
    this.issued.set(t, this.now());
    return t;
  }

  check(token: string | undefined): TokenCheck {
    if (token === undefined || token === "") return "missing";
    const given = Buffer.from(token);
    let at: number | undefined;
    for (const [t, time] of this.issued) {
      const own = Buffer.from(t);
      if (own.length === given.length && timingSafeEqual(own, given)) at = time;
    }
    if (at === undefined) return "unknown";
    return this.now() - at > this.ttlMs ? "expired" : "ok";
  }

  /** längst abgelaufene Token vergessen (nach doppelter Frist, damit „abgelaufen“ noch erkannt wird) */
  private prune(): void {
    const now = this.now();
    for (const [t, time] of this.issued) if (now - time > 2 * this.ttlMs) this.issued.delete(t);
  }
}

/** Kopplungslink: App-Adresse ohne Fragment + `#mcp=<port>:<token>` */
export function pairingUrl(appUrl: string, port: number, token: string): string {
  const base = appUrl.split("#")[0] ?? appUrl;
  return `${base}#mcp=${port}:${token}`;
}
