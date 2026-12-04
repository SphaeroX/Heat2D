import { describe, expect, it } from "vitest";
import { formatScheduleText, parseScheduleText } from "../../../../src/ui/editor/schedule-text";

// Task_35: Zeitprofil als Text „t=Wert; …“ (t in s, Wert in Anzeigeeinheit) ↔ Stützstellen in SI.

describe("Zeitprofil als Text", () => {
  const pct = { to: (v: number) => v * 100, from: (v: number) => v / 100 };
  it("liest Paare mit Dezimalkomma (de) und Umrechnung", () => {
    expect(parseScheduleText("0=100; 60 = 0; 90,5=50", "de", pct.from)).toEqual([
      [0, 1],
      [60, 0],
      [90.5, 0.5],
    ]);
    expect(parseScheduleText("0=20;10.5=30", "en", (v) => v + 273.15)).toEqual([
      [0, 293.15],
      [10.5, 303.15],
    ]);
  });
  it("lehnt leere, ungeordnete und unvollständige Eingaben ab", () => {
    expect(parseScheduleText("", "de", pct.from)).toBeNull();
    expect(parseScheduleText("10=1; 5=2", "de", pct.from)).toBeNull();
    expect(parseScheduleText("10=1; 10=2", "de", pct.from)).toBeNull();
    expect(parseScheduleText("10", "de", pct.from)).toBeNull();
    expect(parseScheduleText("-1=3", "de", pct.from)).toBeNull();
  });
  it("schreibt mit Gebietsschema, ohne Tausendertrennung", () => {
    expect(
      formatScheduleText(
        [
          [0, 1],
          [3600, 0.255],
        ],
        "de",
        pct.to,
      ),
    ).toBe("0=100; 3600=25,5");
    expect(
      formatScheduleText(
        [
          [0, 1],
          [3600, 0.255],
        ],
        "en",
        pct.to,
      ),
    ).toBe("0=100; 3600=25.5");
  });
});
