// Task_20: Teilen per Link. Szene → JSON → deflate-raw → Base64url im URL-Fragment (geht nicht an einen
// Server). Rundreise verlustfrei für alle Beispielszenen; zu große Szenen und kaputte Links mit
// verständlicher Meldung.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import {
  decodeShareFragment,
  embedOptionsFromUrl,
  encodeShareFragment,
  MAX_SHARE_CHARS,
  materialsFromUrl,
  ShareError,
  shareUrl,
} from "../../../../src/core/scene/share";

const dir = resolve(import.meta.dirname, "../../../../src/core/scene/examples");
const examples = readdirSync(dir).filter((f) => f.endsWith(".json"));

describe("Teilen-Link", () => {
  it("Rundreise für alle Beispielszenen verlustfrei, Fragment nur aus URL-sicheren Zeichen", async () => {
    expect(examples.length).toBeGreaterThanOrEqual(7);
    for (const f of examples) {
      const doc = parseScene(readFileSync(resolve(dir, f), "utf8"));
      const frag = await encodeShareFragment(doc);
      expect(frag, f).toMatch(/^s=[A-Za-z0-9_-]+$/);
      expect(frag.length, f).toBeLessThan(MAX_SHARE_CHARS);
      const back = await decodeShareFragment(`#${frag}`);
      expect(serializeScene(back), f).toBe(serializeScene(doc));
    }
  });

  it("komprimiert deutlich (Haus in der Sonne)", async () => {
    const text = readFileSync(resolve(dir, "haus-sonne.json"), "utf8");
    const frag = await encodeShareFragment(parseScene(text));
    expect(frag.length).toBeLessThan(text.length / 2);
  });

  it("zu große Szene: ShareError mit Größe und Rat statt kaputtem Link", async () => {
    const doc = parseScene(readFileSync(resolve(dir, "kupferstab.json"), "utf8"));
    // viele zufällige Polygone (schlecht komprimierbar)
    let seed = 7;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const big = {
      ...doc,
      shapes: Array.from({ length: 900 }, (_, i) => ({
        ...(doc.shapes[0] as (typeof doc.shapes)[number]),
        id: `p-${i}`,
        name: `Teil ${i}`,
        geometry: {
          kind: "polygon" as const,
          points: [
            [rnd() * 0.01, rnd() * 0.01],
            [0.01 + rnd() * 0.01, rnd() * 0.01],
            [rnd() * 0.01, 0.01 + rnd() * 0.01],
          ] as [number, number][],
        },
      })),
    };
    await expect(encodeShareFragment(big)).rejects.toThrow(ShareError);
    await expect(encodeShareFragment(big)).rejects.toThrow(/zu groß.*kB.*Datei/);
  });

  it("kaputte bzw. fremde Fragmente: verständliche Fehler", async () => {
    await expect(decodeShareFragment("#s=%%%")).rejects.toThrow(/Link ist beschädigt/);
    await expect(decodeShareFragment("#s=AAAA")).rejects.toThrow(/Link ist beschädigt/);
    await expect(decodeShareFragment("#x=1")).rejects.toThrow(/keine geteilte Szene/);
    // gültig komprimiert, aber keine Szene
    const bad = await encodeShareFragment(parseScene(readFileSync(resolve(dir, "kupferstab.json"), "utf8")));
    const tampered = `${bad.slice(0, -6)}AAAAAA`;
    await expect(decodeShareFragment(`#${tampered}`)).rejects.toThrow(ShareError);
  });

  it("URL: Basis ohne altes Fragment, Einbettung als Parameter", async () => {
    const doc = parseScene(readFileSync(resolve(dir, "kupferstab.json"), "utf8"));
    const u = await shareUrl(doc, "https://heat2d.example/app/?backend=cpu#s=alt", { embed: false });
    expect(u).toMatch(/^https:\/\/heat2d\.example\/app\/\?backend=cpu#s=[A-Za-z0-9_-]+$/);
    const e = await shareUrl(doc, "https://heat2d.example/app/", {
      embed: true,
      controls: true,
      sensors: false,
    });
    expect(e).toMatch(/^https:\/\/heat2d\.example\/app\/\?embed=1&controls=1&sensors=0#s=/);
    expect(embedOptionsFromUrl(e)).toEqual({ embed: true, controls: true, sensors: false });
    expect(embedOptionsFromUrl("https://x/?embed=1")).toEqual({
      embed: true,
      controls: true,
      sensors: false,
    });
    expect(embedOptionsFromUrl("https://x/")).toEqual({ embed: false, controls: true, sensors: false });
  });
});

describe("Einbettung: Materialdarstellung (Task_25)", () => {
  it("materials=0/1 im Link, sonst keine Vorgabe", () => {
    expect(materialsFromUrl("https://x/?embed=1&materials=0")).toBe(false);
    expect(materialsFromUrl("https://x/?embed=1&materials=1")).toBe(true);
    expect(materialsFromUrl("https://x/?embed=1")).toBeNull();
    expect(materialsFromUrl("kein link")).toBeNull();
  });
});
