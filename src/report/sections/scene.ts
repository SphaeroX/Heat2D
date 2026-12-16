// Abschnitte „Übersicht“ (Kopf), „Szene und Einstellungen“ und „Körper“ (Task_29).
import { formatInteger, formatScientific, formatSimTime } from "../../core/format/number";
import { localBox } from "../../core/scene/geometry";
import type { BoundarySpec, FlowBoundary, Role, SceneDocument, Side } from "../../core/scene/types";
import { minCellsAcrossBodies } from "../../sim/balance";
import { P_STD } from "../../sim/humidity";
import type { Block, ReportSection } from "../model";
import { cell, mm, NBSP, num, powerCell, type SectionContext, tempCell, tempText } from "./common";

const SIDES: readonly Side[] = ["west", "east", "south", "north"];

export const materialName = (doc: SceneDocument, key: string): string => doc.materials[key]?.name ?? key;

export function headSection(ctx: SectionContext): ReportSection {
  const { input, t, lang } = ctx;
  const s = input.stats;
  const rows: Extract<Block, { kind: "kv" }>["rows"] = [];
  if (ctx.options.author.trim())
    rows.push({ key: "author", label: t("head.author"), value: cell(ctx.options.author) });
  rows.push({ key: "date", label: t("head.date"), value: cell(reportDate(input.now, lang)) });
  rows.push({ key: "scene", label: t("head.scene"), value: cell(input.doc.name) });
  rows.push({ key: "app", label: t("head.app"), value: cell(`Heat2D ${input.app.version}`) });
  const backend = !s
    ? t("head.backendNone")
    : s.backend === "cpu"
      ? t("head.backendCpu")
      : t("head.backendGpu", { adapter: input.app.adapter || "WebGPU" });
  rows.push({ key: "backend", label: t("head.backend"), value: cell(backend) });
  rows.push({
    key: "mode",
    label: t("head.mode"),
    value: cell(t(input.mode === "accurate" ? "mode.accurate" : "mode.interactive")),
  });
  if (s) {
    rows.push({
      key: "simTime",
      label: t("head.simTime"),
      value: cell(formatSimTime(s.simTime, lang), s.simTime, "s"),
    });
    const st = input.steady;
    const state = st
      ? t(st.converged ? "head.stateSteady" : "head.stateSteadyFailed", {
          iterations: formatInteger(st.iterations, lang),
          eta: formatScientific(st.eta, lang),
        })
      : t("head.stateTransient", { steps: formatInteger(s.stepCount, lang) });
    rows.push({ key: "state", label: t("head.state"), value: cell(state) });
  }
  rows.push({ key: "checksum", label: t("head.checksum"), value: cell(input.checksum.slice(0, 12)) });
  if (input.shareUrl)
    rows.push({ key: "share", label: t("head.share"), value: cell(input.shareUrl), url: input.shareUrl });
  return { id: "head", title: t("section.head"), blocks: [{ kind: "kv", rows }] };
}

/** Datum lang und ohne Zeitzonenabhängigkeit (UTC) */
export function reportDate(d: Date, lang: "de" | "en"): string {
  return new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(d);
}

function boundaryValues(ctx: SectionContext, b: BoundarySpec): string {
  const { lang } = ctx;
  switch (b.type) {
    case "adiabatic":
      return ctx.t("common.none");
    case "dirichlet":
      return `T = ${tempText(ctx, b.T)}`;
    case "neumann":
      return `q = ${num(b.qIn, lang)}${NBSP}W/m²`;
    case "robin":
      return `h = ${num(b.h, lang)}${NBSP}W/(m²·K), T∞ = ${tempText(ctx, b.Tinf)}`;
  }
}

function flowBoundaryText(ctx: SectionContext, f: FlowBoundary): string {
  const v = (u: number) => `${num(u, ctx.lang)}${NBSP}m/s`;
  switch (f.type) {
    case "wall":
      return f.velocity ? `${ctx.t("flow.wall")}, ${v(f.velocity)}` : ctx.t("flow.wall");
    case "slip":
      return ctx.t("flow.slip");
    case "inlet":
      return `${ctx.t("flow.inlet")}, ${v(f.velocity)}`;
    case "outlet":
      return ctx.t("flow.outlet");
  }
}

export function sceneSection(ctx: SectionContext): ReportSection {
  const { input, t, lang } = ctx;
  const d = input.doc;
  const x = `${NBSP}×${NBSP}`;
  const nx = d.grid.nx;
  const ny = d.grid.ny;
  const dx = d.domain.width / nx;
  const dy = d.domain.height / ny;
  const rows: Extract<Block, { kind: "kv" }>["rows"] = [
    {
      key: "domain",
      label: t("scene.domain"),
      value: cell(
        `${mm(d.domain.width, lang)}${x}${mm(d.domain.height, lang)}${NBSP}mm`,
        d.domain.width * d.domain.height,
        "m²",
      ),
    },
    {
      key: "depth",
      label: t("scene.depth"),
      value: cell(`${num(d.depth ?? 1, lang)}${NBSP}m`, d.depth ?? 1, "m"),
    },
    {
      key: "grid",
      label: t("scene.grid"),
      value: cell(`${formatInteger(nx, lang)}${x}${formatInteger(ny, lang)}`, nx * ny),
    },
    {
      key: "cells",
      label: t("scene.cells"),
      value: cell(`${mm(dx, lang)}${x}${mm(dy, lang)}${NBSP}mm`, dx, "m"),
    },
    { key: "initial", label: t("scene.initial"), value: tempCell(ctx, d.initialTemperature) },
    { key: "background", label: t("scene.background"), value: cell(materialName(d, d.background.material)) },
  ];
  const phys = [t("scene.physConduction")];
  if (d.flow) phys.push(t("scene.physFlow"));
  const hum = d.flow?.humidity;
  if (hum) phys.push(t("scene.physHumidity"));
  if (d.radiation) phys.push(t("scene.physRadiation"));
  if (d.sun) phys.push(t("scene.physSun"));
  const thermostats = d.shapes.filter((s) => s.role.kind === "heater" && s.role.thermostat).length;
  if (thermostats) phys.push(t("scene.physThermostats", { n: thermostats }));
  rows.push({ key: "physics", label: t("scene.physics"), value: cell(phys.join(", ")) });
  if (hum) {
    const parts = [
      t("scene.humidityAmbient", { v: formatInteger(Math.round(hum.ambient * 100), lang) }),
      `${formatInteger(Math.round((hum.pressure ?? P_STD) / 100), lang)}${NBSP}hPa`,
    ];
    if (hum.buoyancy !== false) parts.push(t("scene.humidityBuoyancy"));
    rows.push({ key: "humidity", label: t("scene.humidity"), value: cell(parts.join(", "), hum.ambient) });
  }
  rows.push({
    key: "timeMode",
    label: t("scene.timeMode"),
    value: cell(t(input.timeMode === "conduction" ? "time.conduction" : "time.transient")),
  });
  const p = input.stats?.plan;
  if (p) {
    const scheme =
      p.scheme === "explicit"
        ? t("scene.schemeExplicit")
        : p.scheme === "rkl2"
          ? t("scene.schemeRkl2", { s: p.stages })
          : t("scene.schemeImplicit");
    rows.push({ key: "scheme", label: t("scene.scheme"), value: cell(scheme) });
    rows.push({
      key: "timeStep",
      label: t("scene.timeStep"),
      value: cell(`${num(p.dt, lang)}${NBSP}s`, p.dt, "s"),
    });
    rows.push({
      key: "dtPos",
      label: t("scene.dtPos"),
      value: cell(`${num(p.dtPos, lang)}${NBSP}s`, p.dtPos, "s"),
    });
  }
  const columns = [t("scene.side"), t("scene.type"), t("scene.values")];
  if (d.flow) columns.push(t("scene.flowBoundary"));
  const tableRows = SIDES.map((side) => {
    const b = d.boundary[side];
    const r = [cell(t(`side.${side}`)), cell(t(`boundary.${b.type}`)), cell(boundaryValues(ctx, b))];
    if (d.flow) r.push(cell(flowBoundaryText(ctx, d.flow.boundary[side])));
    return r;
  });
  return {
    id: "scene",
    title: t("section.scene"),
    blocks: [
      { kind: "kv", rows },
      { kind: "table", id: "boundaries", columns, numeric: columns.map(() => false), rows: tableRows },
    ],
  };
}

function roleCell(ctx: SectionContext, role: Role, doc: SceneDocument) {
  const { t, lang } = ctx;
  switch (role.kind) {
    case "none":
      return cell(t("role.none"));
    case "heater": {
      const p = powerCell(ctx, role.power);
      const th = role.thermostat;
      const name = th ? ((doc.sensors ?? []).find((s) => s.id === th.sensor)?.name ?? th.sensor) : "";
      const text = `${t("role.heater")}, ${p.text}${th ? ` (${t("bodies.thermostat", { sensor: name })})` : ""}`;
      return cell(text, role.power, "W/m");
    }
    case "fixed":
      return cell(`${t("role.fixed")}, ${tempText(ctx, role.temperature)}`, role.temperature, "K");
    case "fan":
      return cell(`${t("role.fan")}, ${num(role.speed, lang)}${NBSP}m/s`, role.speed, "m/s");
  }
}

export function bodiesSection(ctx: SectionContext): ReportSection {
  const { input, t, lang } = ctx;
  const d = input.doc;
  const blocks: Block[] = [];
  if (d.shapes.length === 0) blocks.push({ kind: "text", text: t("bodies.none") });
  else {
    const rows = d.shapes.map((s) => {
      const b = localBox(s.geometry);
      const w = b.x1 - b.x0;
      const h = b.y1 - b.y0;
      const deg = (s.transform.rotation * 180) / Math.PI;
      return [
        cell(s.name),
        cell(t(`shape.${s.geometry.kind}`)),
        cell(`${mm(w, lang)}${NBSP}×${NBSP}${mm(h, lang)}${NBSP}mm`, w * h, "m²"),
        cell(`${mm(s.transform.x, lang)}; ${mm(s.transform.y, lang)}${NBSP}mm`),
        cell(`${num(Number(deg.toFixed(1)), lang)}°`, s.transform.rotation, "rad"),
        cell(materialName(d, s.material)),
        roleCell(ctx, s.role, d),
      ];
    });
    const columns = [
      t("bodies.name"),
      t("bodies.shape"),
      t("bodies.size"),
      t("bodies.position"),
      t("bodies.rotation"),
      t("bodies.material"),
      t("bodies.role"),
    ];
    blocks.push({
      kind: "table",
      id: "bodies",
      columns,
      numeric: [false, false, true, true, true, false, false],
      rows,
    });
    const n = minCellsAcrossBodies(d);
    if (n !== null)
      blocks.push({ kind: "text", text: t("bodies.minCells", { n: num(Number(n.toFixed(1)), lang) }) });
  }
  return { id: "bodies", title: t("section.bodies"), blocks };
}
