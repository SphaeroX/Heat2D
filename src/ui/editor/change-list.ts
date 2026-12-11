// Änderungsliste (Task_51): Einträge des Diffs (src/core/project/diff.ts) als Textzeilen in Anzeigeeinheiten –
// Längen in mm, Winkel in °, Temperaturen und Leistungen in den gewählten Einheiten. Kein DOM.

import type { DiffStatus, ObjectList, SceneDiff, SensorChange, ShapeChange } from "../../core/project/diff";
import type { Geometry, Role, SceneDocument } from "../../core/scene/types";
import { sceneDepth } from "../../core/scene/types";
import { formatNumberLocale, formatQuantityValue } from "../../core/units/units";
import type { DisplayUnits } from "../display-units";
import { de, type MessageKey } from "../i18n/de";
import type { Locale, Translate } from "../i18n/translate";

export interface ChangeRow {
  /** eindeutiger Schlüssel (Gruppe:ID bzw. Gruppe:Feld) */
  key: string;
  group: "shape" | "sensor" | "scene" | "object";
  /** ID der Form/des Sensors/Objekts bzw. Feldname des Szenenwerts */
  id: string;
  /** Anzeigename */
  name: string;
  status: DiffStatus;
  /** eine Zeile je Merkmal */
  details: string[];
  /** Form, die sich zurücksetzen (geändert) bzw. wiederherstellen (entfernt) lässt */
  revertable: boolean;
}

export interface ChangeContext {
  t: Translate;
  locale: Locale;
  units: DisplayUnits;
  /** Ursprungs- bzw. Vergleichsszene (Materialnamen, Tiefe) */
  base: SceneDocument;
  /** verglichene Szene */
  target: SceneDocument;
}

const NBSP = " ";
const SIDES = new Set(["west", "east", "south", "north"]);

export function changeRows(diff: SceneDiff, ctx: ChangeContext): ChangeRow[] {
  const { t, locale } = ctx;
  /** Schlüssel ohne Eintrag (künftige Felder) liefern sich selbst */
  const tk = (key: string, params?: Record<string, string | number>) =>
    key in de ? t(key as MessageKey, params) : key;
  const num = (v: number, digits: number) => formatNumberLocale(v, locale, digits);
  const mm = (v: number) =>
    formatQuantityValue(v, "length", locale, { unit: "mm", digits: 2, withUnit: true });
  const signedMm = (v: number) => (v > 0 ? "+" : "") + mm(v);
  const deg = (rad: number) => `${num((rad * 180) / Math.PI, 1)}°`;
  const temp = (K: number) =>
    formatQuantityValue(K, "temperature", locale, { unit: ctx.units.temperature, digits: 1, withUnit: true });
  const power = (wm: number, doc: SceneDocument) =>
    formatQuantityValue(wm, "power", locale, {
      unit: ctx.units.power,
      digits: 1,
      depth: sceneDepth(doc),
      withUnit: true,
    });
  const matName = (doc: SceneDocument, key: string) => doc.materials[key]?.name ?? key;
  const size = (g: Geometry) =>
    g.kind === "rect" || g.kind === "ellipse"
      ? `${num(g.width * 1000, 2)} × ${num(g.height * 1000, 2)}${NBSP}mm`
      : null;
  const role = (r: Role, doc: SceneDocument) => {
    if (r.kind === "heater") return `${t("inspector.roleHeater")} ${power(r.power, doc)}`;
    if (r.kind === "fixed") return `${t("inspector.roleFixed")} ${temp(r.temperature)}`;
    if (r.kind === "fan") return `${t("inspector.roleFan")} ${num(r.speed, 2)}${NBSP}m/s`;
    return t("inspector.roleNone");
  };
  const moved = (c: { dx: number; dy: number }) =>
    tk("diff.moved", { dx: signedMm(c.dx), dy: signedMm(c.dy) });
  const onOff = (v: unknown) => tk(v === undefined || v === false ? "diff.off" : "diff.on");
  const fieldLabel = (f: string) => {
    const k = `diff.field.${f}`;
    const s = tk(k);
    return s === k ? f : s;
  };

  const shapeDetail = (c: ShapeChange): string => {
    switch (c.kind) {
      case "moved":
        return moved(c);
      case "rotated":
        return tk("diff.rotated", { from: deg(c.from), to: deg(c.to) });
      case "geometry": {
        const a = size(c.from);
        const b = size(c.to);
        return a && b && c.from.kind === c.to.kind
          ? tk("diff.size", { from: a, to: b })
          : tk("diff.geometry");
      }
      case "material":
        return tk("diff.material", { from: matName(ctx.base, c.from), to: matName(ctx.target, c.to) });
      case "role":
        return tk("diff.role", { from: role(c.from, ctx.base), to: role(c.to, ctx.target) });
      case "order":
        return tk("diff.order", { from: c.from + 1, to: c.to + 1 });
      case "property":
        if (c.field === "name")
          return tk("diff.value", { field: fieldLabel("name"), from: `„${c.from}“`, to: `„${c.to}“` });
        if (c.field === "initialTemperature")
          return tk("diff.value", {
            field: fieldLabel(c.field),
            from: typeof c.from === "number" ? temp(c.from) : "–",
            to: typeof c.to === "number" ? temp(c.to) : "–",
          });
        return tk("diff.fieldChanged", { field: fieldLabel(c.field) });
    }
  };

  const sensorDetail = (c: SensorChange): string => {
    if (c.kind === "moved") return moved(c);
    const v = (x: unknown) =>
      typeof x !== "number"
        ? x === undefined
          ? "–"
          : String(x)
        : c.field === "angle"
          ? deg(x)
          : ["length", "width", "height"].includes(c.field)
            ? mm(x)
            : num(x, 2);
    return tk("diff.value", { field: fieldLabel(c.field), from: v(c.from), to: v(c.to) });
  };

  const rows: ChangeRow[] = [];
  const statusText = (s: DiffStatus) => [tk(s === "added" ? "diff.added" : "diff.removed")];
  for (const s of diff.shapes)
    rows.push({
      key: `shape:${s.id}`,
      group: "shape",
      id: s.id,
      name: s.name,
      status: s.status,
      details: s.status === "changed" ? s.changes.map(shapeDetail) : statusText(s.status),
      revertable: s.status !== "added",
    });
  for (const s of diff.sensors)
    rows.push({
      key: `sensor:${s.id}`,
      group: "sensor",
      id: s.id,
      name: s.name,
      status: s.status,
      details: s.status === "changed" ? s.changes.map(sensorDetail) : statusText(s.status),
      revertable: false,
    });
  for (const c of diff.scene) {
    const [head, sub] = c.field.split(".", 2) as [string, string | undefined];
    let name: string;
    let detail: string;
    const status: DiffStatus = c.from === undefined ? "added" : c.to === undefined ? "removed" : "changed";
    if (head === "boundary" && sub && SIDES.has(sub)) {
      name = tk("diff.scene.boundary", { side: tk(`diff.side.${sub}`) });
      detail = tk("diff.changed");
    } else if (head === "materials" && sub !== undefined) {
      name = tk("diff.scene.material", { name: matName(c.to === undefined ? ctx.base : ctx.target, sub) });
      detail = status === "changed" ? tk("diff.changed") : (statusText(status)[0] as string);
    } else {
      const k = `diff.scene.${c.field}`;
      name = tk(k) === k ? c.field : tk(k);
      const f = c.from as Record<string, number> | undefined;
      const g = c.to as Record<string, number> | undefined;
      if (c.from === undefined || c.to === undefined || typeof c.from === "boolean")
        detail = `${onOff(c.from)} → ${onOff(c.to)}`;
      else if (c.field === "grid" && f && g) detail = `${f.nx} × ${f.ny} → ${g.nx} × ${g.ny}`;
      else if (c.field === "domain" && f && g)
        detail = `${num((f.width as number) * 1000, 2)} × ${mm(f.height as number)} → ${num((g.width as number) * 1000, 2)} × ${mm(g.height as number)}`;
      else if (c.field === "initialTemperature")
        detail = `${temp(c.from as number)} → ${temp(c.to as number)}`;
      else if (c.field === "depth") detail = `${mm(c.from as number)} → ${mm(c.to as number)}`;
      else if (c.field === "background")
        detail = `${matName(ctx.base, (c.from as { material: string }).material)} → ${matName(ctx.target, (c.to as { material: string }).material)}`;
      else detail = tk("diff.changed");
    }
    rows.push({
      key: `scene:${c.field}`,
      group: "scene",
      id: c.field,
      name,
      status,
      details: [detail],
      revertable: false,
    });
  }
  for (const o of diff.objects)
    rows.push({
      key: `object:${o.list}:${o.id}`,
      group: "object",
      id: o.id,
      name: `${tk(`diff.list.${o.list satisfies ObjectList}`)} ${o.name}`,
      status: o.status,
      details: o.status === "changed" ? [tk("diff.changed")] : statusText(o.status),
      revertable: false,
    });
  return rows;
}
