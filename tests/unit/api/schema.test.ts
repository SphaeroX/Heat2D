import { describe, expect, it } from "vitest";
import { ApiError } from "../../../src/api/errors";
import { type ParamsSpec, toJsonSchema, validateParams } from "../../../src/api/schema";

const SPEC: ParamsSpec = {
  id: { type: "string", description: "ID" },
  x: { type: "number", quantity: "length", description: "x" },
  T: { type: "number", quantity: "temperature", optional: true, description: "T" },
  n: { type: "number", integer: true, min: 1, max: 4096, optional: true, description: "n" },
  kind: { type: "string", enum: ["rect", "ellipse"], optional: true, description: "Art" },
  on: { type: "boolean", optional: true, description: "an" },
  pts: {
    type: "array",
    optional: true,
    items: {
      type: "array",
      items: { type: "number", quantity: "length", description: "Koordinate" },
      description: "Punkt",
    },
    description: "Punkte",
  },
  extra: { type: "json", optional: true, description: "frei" },
};

function err(fn: () => unknown): ApiError {
  try {
    fn();
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error("kein Fehler");
}

describe("validateParams", () => {
  it("SI-Zahlen und Texte mit Einheit (DE/EN) → SI", () => {
    const v = validateParams({ id: "a", x: "5 mm", T: "20 °C", pts: [["1 cm", 0.5]] }, SPEC, { depth: 1 });
    expect(v.x).toBeCloseTo(0.005, 15);
    expect(v.T).toBeCloseTo(293.15, 12);
    expect(v.pts).toEqual([[0.01, 0.5]]);
    expect(validateParams({ id: "a", x: "0,25 m" }, SPEC, { depth: 1 }).x).toBe(0.25);
    expect(validateParams({ id: "a", x: 2 }, SPEC, { depth: 1 }).x).toBe(2);
  });

  it("strukturierte Fehler mit Pfad", () => {
    expect(err(() => validateParams({ x: 1 }, SPEC, {})).toJSON()).toMatchObject({
      code: "invalid_params",
      path: "id",
    });
    expect(err(() => validateParams({ id: "a", x: "fünf" }, SPEC, {})).path).toBe("x");
    expect(err(() => validateParams({ id: "a", x: 1, n: 0 }, SPEC, {})).message).toMatch(/≥ 1/);
    expect(err(() => validateParams({ id: "a", x: 1, n: 2.5 }, SPEC, {})).message).toMatch(/ganze Zahl/);
    expect(err(() => validateParams({ id: "a", x: 1, kind: "dreieck" }, SPEC, {})).message).toMatch(/rect/);
    expect(err(() => validateParams({ id: "a", x: 1, pts: [[1, "x"]] }, SPEC, {})).path).toBe("pts[0][1]");
    expect(err(() => validateParams({ id: "a", x: 1, bogus: 1 }, SPEC, {})).message).toMatch(/unbekannt/);
    expect(err(() => validateParams("nein", SPEC, {})).code).toBe("invalid_params");
    expect(err(() => validateParams({ id: "a", x: Number.NaN }, SPEC, {})).path).toBe("x");
    expect(err(() => validateParams({ id: "a", x: 1, T: "-300 °C" }, SPEC, {})).path).toBe("T");
  });

  it("fehlende Parameter-Objekte gelten als leer", () => {
    expect(validateParams(undefined, {}, {})).toEqual({});
    expect(err(() => validateParams(undefined, SPEC, {})).path).toBe("id");
  });

  it("JSON-Schema für Werkzeuge (MCP, Task_19)", () => {
    const js = toJsonSchema(SPEC);
    expect(js).toMatchObject({
      type: "object",
      required: ["id", "x"],
      additionalProperties: false,
      properties: {
        x: { anyOf: [{ type: "number" }, { type: "string" }] },
        n: { type: "integer", minimum: 1, maximum: 4096 },
        kind: { type: "string", enum: ["rect", "ellipse"] },
        pts: { type: "array", items: { type: "array" } },
      },
    });
    expect(JSON.parse(JSON.stringify(js))).toEqual(js);
    expect((js.properties as Record<string, { description: string }>).x?.description).toMatch(/m/);
  });
});
