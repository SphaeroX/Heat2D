// Task_81 (App-Seite): Kopplungsfragment #mcp=<port>:<token> lesen, danach aus der Adresse entfernen (andere
// Fragment-Teile bleiben), „Immer erlauben“ je Server-Port als Browser-Einstellung.
import { describe, expect, it } from "vitest";
import { addTrusted, isTrusted, parsePairing, stripPairing } from "../../../src/api/mcp-pairing";

const TOK = "AbCdEfGhIjKlMnOpQrStUvWxYz012_-9";

describe("Kopplungsfragment", () => {
  it("liest Port und Token", () => {
    expect(parsePairing(`#mcp=47821:${TOK}`)).toEqual({ port: 47821, token: TOK });
    expect(parsePairing(`#s=abc&mcp=5000:${TOK}`)).toEqual({ port: 5000, token: TOK });
  });

  it("ignoriert fehlende, ungültige oder unsaubere Angaben", () => {
    for (const h of [
      "",
      "#",
      "#s=abc",
      "#mcp=",
      "#mcp=abc:def",
      `#mcp=0:${TOK}`,
      `#mcp=70000:${TOK}`,
      "#mcp=47821:kurz",
      `#mcp=47821:${TOK}<x>`,
    ])
      expect(parsePairing(h), h).toBeNull();
  });

  it("entfernt nur den Kopplungsteil", () => {
    expect(stripPairing(`#mcp=47821:${TOK}`)).toBe("");
    expect(stripPairing(`#s=abc&mcp=47821:${TOK}`)).toBe("#s=abc");
    expect(stripPairing(`#mcp=47821:${TOK}&s=abc`)).toBe("#s=abc");
    expect(stripPairing("#s=abc")).toBe("#s=abc");
  });
});

describe("Immer erlauben", () => {
  it("merkt Ports, robust gegen kaputte Einträge", () => {
    expect(isTrusted(null, 47821)).toBe(false);
    const raw = addTrusted(null, 47821);
    expect(isTrusted(raw, 47821)).toBe(true);
    expect(isTrusted(raw, 47822)).toBe(false);
    expect(isTrusted(addTrusted(raw, 47821), 47821)).toBe(true);
    expect(JSON.parse(addTrusted(raw, 47821))).toEqual([47821]);
    expect(isTrusted("kaputt{", 47821)).toBe(false);
    expect(isTrusted(addTrusted("kaputt{", 1), 1)).toBe(true);
  });
});
