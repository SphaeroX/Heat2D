// SVG-Pfaddaten (Task_44): Grammatik nach SVG 1.1 Kap. 8.3.9, Bögen → kubische Bézierkurven nach Anhang F.6.
// Rein, ohne DOM. Fehlerschranken und Orakel: docs/research/Task_44-svg-import.md, Abschnitt 2.

import type { Cubic } from "../path";

/** Fehler beim Lesen einer SVG (Meldung ohne Dateiinhalt). */
export class SvgError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SvgError";
  }
}

/** Teilpfad in Quellkoordinaten: Folge kubischer Segmente (Strecken mit Griffen = Endpunkten). */
export interface SubPath {
  cubics: Cubic[];
  closed: boolean;
}

/** Strecke als Kubik (Griffe auf den Endpunkten, wie `isLineSegment` erwartet). */
export function lineCubic(x0: number, y0: number, x1: number, y1: number): Cubic {
  return [x0, y0, x0, y0, x1, y1, x1, y1];
}

/** Restbudget an Pfadbefehlen (gemeinsam für eine Datei). */
export interface PathBudget {
  commands: number;
}

const ARGS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;

/**
 * Pfaddaten → Teilpfade. Ungültige Daten → SvgError (wie Browser, die den Pfad bis zum Fehler zeichnen,
 * würde ein Teil fehlen; der Import weist deshalb den ganzen Pfad ab).
 */
export function parsePathData(d: string, budget: PathBudget = { commands: 200_000 }): SubPath[] {
  const out: SubPath[] = [];
  let cur: SubPath | null = null;
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let prev = "";
  let lcx = 0; // letzter Kontrollpunkt (für S/T)
  let lcy = 0;
  let i = 0;
  const n = d.length;
  const ws = () => {
    while (i < n && /[\s,]/.test(d[i] as string)) i++;
  };
  const num = (): number => {
    ws();
    const m = NUMBER.exec(d.slice(i, i + 64));
    if (!m) throw new SvgError(`Pfaddaten: Zahl erwartet an Stelle ${i}`);
    i += m[0].length;
    return Number(m[0]);
  };
  const flag = (): boolean => {
    ws();
    const ch = d[i];
    if (ch !== "0" && ch !== "1") throw new SvgError(`Pfaddaten: Flag 0/1 erwartet an Stelle ${i}`);
    i++;
    return ch === "1";
  };
  const start = (px: number, py: number) => {
    if (cur && cur.cubics.length > 0) out.push(cur);
    cur = { cubics: [], closed: false };
    x = sx = px;
    y = sy = py;
  };
  const push = (c: Cubic) => {
    if (!cur) start(x, y);
    // Segment der Länge null (alle Punkte gleich) weglassen
    if (c[0] === c[6] && c[1] === c[7] && c[2] === c[0] && c[3] === c[1] && c[4] === c[0] && c[5] === c[1])
      return;
    (cur as SubPath).cubics.push(c);
  };
  let cmd = "";
  while (true) {
    ws();
    if (i >= n) break;
    const ch = d[i] as string;
    if (/[a-zA-Z]/.test(ch)) {
      if (!(ch.toLowerCase() in ARGS)) throw new SvgError(`Pfaddaten: unbekannter Befehl „${ch}“`);
      cmd = ch;
      i++;
    } else if (cmd === "" || cmd === "z" || cmd === "Z") {
      throw new SvgError(`Pfaddaten: Befehl erwartet an Stelle ${i}`);
    }
    if (--budget.commands < 0) throw new SvgError("Zu viele Pfadbefehle");
    const lc = cmd.toLowerCase();
    const rel = cmd !== cmd.toUpperCase();
    if (out.length === 0 && cur === null && lc !== "m")
      throw new SvgError("Pfaddaten: müssen mit M beginnen");
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (lc) {
      case "m": {
        const px = ox + num();
        const py = oy + num();
        start(px, py);
        cmd = rel ? "l" : "L"; // weitere Paare sind Strecken
        break;
      }
      case "l": {
        const px = ox + num();
        const py = oy + num();
        push(lineCubic(x, y, px, py));
        x = px;
        y = py;
        break;
      }
      case "h": {
        const px = ox + num();
        push(lineCubic(x, y, px, y));
        x = px;
        break;
      }
      case "v": {
        const py = oy + num();
        push(lineCubic(x, y, x, py));
        y = py;
        break;
      }
      case "c":
      case "s": {
        let x1: number;
        let y1: number;
        if (lc === "c") {
          x1 = ox + num();
          y1 = oy + num();
        } else if (prev === "c" || prev === "s") {
          x1 = 2 * x - lcx;
          y1 = 2 * y - lcy;
        } else {
          x1 = x;
          y1 = y;
        }
        const x2 = ox + num();
        const y2 = oy + num();
        const px = ox + num();
        const py = oy + num();
        push([x, y, x1, y1, x2, y2, px, py]);
        lcx = x2;
        lcy = y2;
        x = px;
        y = py;
        break;
      }
      case "q":
      case "t": {
        let qx: number;
        let qy: number;
        if (lc === "q") {
          qx = ox + num();
          qy = oy + num();
        } else if (prev === "q" || prev === "t") {
          qx = 2 * x - lcx;
          qy = 2 * y - lcy;
        } else {
          qx = x;
          qy = y;
        }
        const px = ox + num();
        const py = oy + num();
        push([
          x,
          y,
          x + (2 / 3) * (qx - x),
          y + (2 / 3) * (qy - y),
          px + (2 / 3) * (qx - px),
          py + (2 / 3) * (qy - py),
          px,
          py,
        ]);
        lcx = qx;
        lcy = qy;
        x = px;
        y = py;
        break;
      }
      case "a": {
        const rx = num();
        const ry = num();
        const phi = num();
        const large = flag();
        const sweep = flag();
        const px = ox + num();
        const py = oy + num();
        for (const c of arcToCubics(x, y, rx, ry, phi, large, sweep, px, py)) push(c);
        x = px;
        y = py;
        break;
      }
      case "z": {
        if (cur) {
          const c = cur as SubPath;
          if (x !== sx || y !== sy) push(lineCubic(x, y, sx, sy));
          c.closed = true;
          if (c.cubics.length > 0) out.push(c);
          cur = null;
        }
        x = sx;
        y = sy;
        break;
      }
    }
    prev = lc;
    if (lc === "z") cmd = "";
  }
  const last = cur as SubPath | null;
  if (last && last.cubics.length > 0) out.push(last);
  return out;
}

/** Winkel von u nach v (Vorzeichen nach dem Kreuzprodukt), F.6.5.4 */
function angle(ux: number, uy: number, vx: number, vy: number): number {
  const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  return a;
}

/**
 * Elliptischer Bogen (Endpunkt-Parametrisierung) → kubische Teilbögen ≤ 90° (Anhang F.6). rx = 0 oder ry = 0
 * → Strecke; gleiche Endpunkte → leer. Zu kleine Radien werden nach F.6.6 hochskaliert.
 */
export function arcToCubics(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  phiDeg: number,
  large: boolean,
  sweep: boolean,
  x2: number,
  y2: number,
): Cubic[] {
  if (x1 === x2 && y1 === y2) return [];
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0) return [lineCubic(x1, y1, x2, y2)];
  const phi = (phiDeg * Math.PI) / 180;
  const cp = Math.cos(phi);
  const sp = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cp * dx + sp * dy;
  const y1p = -sp * dx + cp * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) {
    const s = Math.sqrt(lam);
    rx *= s;
    ry *= s;
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const coef = (large !== sweep ? 1 : -1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;
  const cx = cp * cxp - sp * cyp + (x1 + x2) / 2;
  const cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;
  const th1 = angle(1, 0, ux, uy);
  let dth = angle(ux, uy, vx, vy);
  if (!sweep && dth > 0) dth -= 2 * Math.PI;
  else if (sweep && dth < 0) dth += 2 * Math.PI;
  const segs = Math.max(1, Math.ceil(Math.abs(dth) / (Math.PI / 2) - 1e-9));
  const step = dth / segs;
  const k = (4 / 3) * Math.tan(step / 4);
  const map = (u: number, v: number): [number, number] => [
    cx + rx * cp * u - ry * sp * v,
    cy + rx * sp * u + ry * cp * v,
  ];
  const out: Cubic[] = [];
  let a = th1;
  let p0: [number, number] = [x1, y1];
  for (let s = 0; s < segs; s++) {
    const b = s === segs - 1 ? th1 + dth : a + step;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const cb = Math.cos(b);
    const sb = Math.sin(b);
    const c1 = map(ca - k * sa, sa + k * ca);
    const c2 = map(cb + k * sb, sb - k * cb);
    const p3: [number, number] = s === segs - 1 ? [x2, y2] : map(cb, sb);
    out.push([p0[0], p0[1], c1[0], c1[1], c2[0], c2[1], p3[0], p3[1]]);
    p0 = p3;
    a = b;
  }
  return out;
}
