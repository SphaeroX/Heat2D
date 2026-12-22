// Task_86: Anleitungen für das KI-Modell (guide.read, Vorbild ScanRuler) – Index, ganze Anleitung, Abschnitte für
// später, einzelner Abschnitt, Fehler; Kommando im Katalog.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { COMMANDS } from "../../../src/api/catalog";
import { GUIDES, type Guide, readGuide } from "../../../src/api/guides";
import { FakeHost } from "./fake-host";

const text = [
  "# Testanleitung",
  "",
  "Vorspann.",
  "",
  "## 1. Aufbau",
  "Szene anlegen.",
  "",
  "### 1a. Gitter",
  "Zehn Zellen je Körper.",
  "",
  "## 2. Messen",
  "",
  "<!-- read when: vor dem ersten Sensor -->",
  "",
  "Sensor setzen.",
  "",
  "## 3. Aufbau prüfen",
  "Bilanz lesen.",
  "",
].join("\r\n");
const guides: Guide[] = [
  { id: "test", title: "Test", when: "zum Testen", text: async () => text },
  { id: "kurz", title: "Kurz", when: "nie", text: async () => "# Kurz\n\n## Alles\nText." },
];

describe("readGuide", () => {
  it("ohne topic: Index mit Abschnitten, Kosten und Zeitpunkt", async () => {
    const r = await readGuide({}, guides);
    if (!("guides" in r)) throw new Error("Index erwartet");
    expect(r.guides.map((g) => g.topic)).toEqual(["test", "kurz"]);
    const g = r.guides[0];
    expect(g).toMatchObject({ title: "Test", when: "zum Testen" });
    expect(g?.tokens).toBeGreaterThan(0);
    expect(g?.sections.map((s) => [s.heading, s.level, s.when])).toEqual([
      ["1. Aufbau", 2, undefined],
      ["1a. Gitter", 3, undefined],
      ["2. Messen", 2, "vor dem ersten Sensor"],
      ["3. Aufbau prüfen", 2, undefined],
    ]);
  });

  it("ganze Anleitung: spätere Abschnitte fehlen im Text und stehen in later, mit Hinweis zum Aufruf", async () => {
    const r = await readGuide({ topic: "test" }, guides);
    if (!("text" in r)) throw new Error("Text erwartet");
    expect(r.text).toBe(
      "# Testanleitung\n\nVorspann.\n\n## 1. Aufbau\nSzene anlegen.\n\n### 1a. Gitter\nZehn Zellen je Körper.\n\n## 3. Aufbau prüfen\nBilanz lesen.",
    );
    expect(r.later).toEqual([{ section: "2. Messen", when: "vor dem ersten Sensor" }]);
    expect(r.note).toContain('guide_read { "topic": "test", "section": "2. Messen" }');
    const k = await readGuide({ topic: "kurz" }, guides);
    expect(k).not.toHaveProperty("later");
    expect(k).not.toHaveProperty("note");
  });

  it("einzelner Abschnitt: mit oder ohne Nummer, Teil des Namens, samt Unterabschnitten, ohne Marke", async () => {
    const r = await readGuide({ topic: "test", section: "Aufbau" }, guides);
    expect(r).toMatchObject({
      section: "1. Aufbau",
      text: "## 1. Aufbau\nSzene anlegen.\n\n### 1a. Gitter\nZehn Zellen je Körper.",
    });
    expect(await readGuide({ topic: "test", section: "gitter" }, guides)).toMatchObject({
      section: "1a. Gitter",
    });
    expect(await readGuide({ topic: "test", section: "2. Messen" }, guides)).toMatchObject({
      text: "## 2. Messen\n\nSensor setzen.",
    });
  });

  it("Fehler nennen, was es gibt", async () => {
    await expect(readGuide({ topic: "x" }, guides)).rejects.toMatchObject({
      code: "rejected",
      message: expect.stringContaining("test, kurz"),
    });
    await expect(readGuide({ topic: "test", section: "Wetter" }, guides)).rejects.toMatchObject({
      code: "rejected",
      message: expect.stringContaining("„1. Aufbau“"),
    });
    await expect(readGuide({ topic: "test", section: "auf" }, guides)).rejects.toMatchObject({
      code: "rejected",
      message: expect.stringContaining("mehrere"),
    });
    await expect(readGuide({ section: "Aufbau" }, guides)).rejects.toMatchObject({
      code: "invalid_params",
      path: "section",
    });
  });
});

describe("guide.read im Katalog", () => {
  it("die Beschreibung nennt jede Anleitung mit Anlass", () => {
    const c = COMMANDS.find((x) => x.name === "guide.read");
    expect(GUIDES.length).toBeGreaterThan(0);
    for (const g of GUIDES) expect(c?.summary).toContain(`${g.id} – ${g.when}`);
  });

  it("liefert über die Kommando-API denselben Index wie readGuide", async () => {
    const r = await new HeatApi(new FakeHost()).call("guide.read", {});
    expect(r).toEqual({ ok: true, value: await readGuide({}) });
  });
});
