// Rückwirkung der Partikel ins Gitter (Task_39, Aufarbeitung docs/research/Task_39-partikel-kopplung.md, 3–4):
// Wärme und Widerstandsimpuls mit bilinearen Gewichten (Summe 1, erhaltend), Stoßwärme in die nächste Zelle hinter
// der Oberfläche. Mengen je Meter Tiefe (Schicht = Partikeldurchmesser). Die Energie wird gesammelt und als
// Zellleistung über das nächste Bild eingespeist; der nicht eingespeiste Rest bleibt offen. Kein DOM.

import type { ParticleSink } from "./engine";

export interface CouplingGrid {
  nx: number;
  ny: number;
  dx: number;
  dy: number;
}

/** Index und Gewicht des oberen Nachbarn einer Koordinate in Knotenabständen (geklemmt; n Knoten) */
function lerp1(n: number, s: number): [number, number, number] {
  if (n <= 1) return [0, 0, 0];
  const c = Math.min(Math.max(s, 0), n - 1);
  const i0 = Math.min(Math.floor(c), n - 2);
  return [i0, i0 + 1, c - i0];
}

/**
 * Bilinear gelesene Zellwerte (Zellmitten) mit Gradient der Interpolierenden; geklemmt am Rand. Für die
 * Temperatur am Partikelort (Thermophorese, Wärmeübergang).
 */
export function cellSampler(
  g: CouplingGrid,
  f: ArrayLike<number>,
  offset = 0,
): (x: number, y: number, grad?: [number, number]) => number {
  const { nx, ny, dx, dy } = g;
  return (x, y, grad) => {
    const [i0, i1, wx] = lerp1(nx, x / dx - 0.5);
    const [j0, j1, wy] = lerp1(ny, y / dy - 0.5);
    const a = f[j0 * nx + i0] as number;
    const b = f[j0 * nx + i1] as number;
    const c = f[j1 * nx + i0] as number;
    const d = f[j1 * nx + i1] as number;
    if (grad) {
      grad[0] = nx > 1 ? ((b - a) * (1 - wy) + (d - c) * wy) / dx : 0;
      grad[1] = ny > 1 ? ((c - a) * (1 - wx) + (d - b) * wx) / dy : 0;
    }
    return offset + (a * (1 - wx) + b * wx) * (1 - wy) + (c * (1 - wx) + d * wx) * wy;
  };
}

export class ParticleCoupling implements ParticleSink {
  readonly grid: CouplingGrid;
  /** offene Wärme aus dem Austausch je Zelle, J/m */
  readonly heatE: Float64Array;
  /** offene Stoßwärme („mechanische Arbeit“) je Zelle, J/m */
  readonly mechE: Float64Array;
  /** Widerstandsimpuls an das Fluid je u- bzw. v-Knoten, N·s/m */
  readonly ju: Float64Array;
  readonly jv: Float64Array;
  private pHeat: Float64Array;
  private pMech: Float64Array;
  /** Summe der Stoßwärme seit dem Zurücksetzen, J/m (Anzeige) */
  mechTotal = 0;
  /** Summe der Austauschwärme seit dem Zurücksetzen, J/m (Anzeige) */
  heatTotal = 0;

  constructor(grid: CouplingGrid) {
    this.grid = grid;
    const n = grid.nx * grid.ny;
    this.heatE = new Float64Array(n);
    this.mechE = new Float64Array(n);
    this.pHeat = new Float64Array(n);
    this.pMech = new Float64Array(n);
    this.ju = new Float64Array((grid.nx + 1) * grid.ny);
    this.jv = new Float64Array(grid.nx * (grid.ny + 1));
  }

  clear(): void {
    for (const a of [this.heatE, this.mechE, this.pHeat, this.pMech, this.ju, this.jv]) a.fill(0);
    this.mechTotal = 0;
    this.heatTotal = 0;
  }

  /** bilinear auf die Zellmitten */
  private spread(a: Float64Array, x: number, y: number, v: number): void {
    const { nx, ny, dx, dy } = this.grid;
    const [i0, i1, wx] = lerp1(nx, x / dx - 0.5);
    const [j0, j1, wy] = lerp1(ny, y / dy - 0.5);
    a[j0 * nx + i0] = (a[j0 * nx + i0] as number) + v * (1 - wx) * (1 - wy);
    if (i1 !== i0) a[j0 * nx + i1] = (a[j0 * nx + i1] as number) + v * wx * (1 - wy);
    if (j1 !== j0) a[j1 * nx + i0] = (a[j1 * nx + i0] as number) + v * (1 - wx) * wy;
    if (i1 !== i0 && j1 !== j0) a[j1 * nx + i1] = (a[j1 * nx + i1] as number) + v * wx * wy;
  }

  heat(x: number, y: number, q: number, d: number): void {
    this.spread(this.heatE, x, y, q / d);
    this.heatTotal += q / d;
  }

  impact(x: number, y: number, nx: number, ny: number, q: number, d: number): void {
    const g = this.grid;
    const px = x + 0.5 * nx * g.dx;
    const py = y + 0.5 * ny * g.dy;
    const i = Math.min(g.nx - 1, Math.max(0, Math.floor(px / g.dx)));
    const j = Math.min(g.ny - 1, Math.max(0, Math.floor(py / g.dy)));
    const k = j * g.nx + i;
    this.mechE[k] = (this.mechE[k] as number) + q / d;
    this.mechTotal += q / d;
  }

  momentum(x: number, y: number, jx: number, jy: number, d: number): void {
    const { nx, ny, dx, dy } = this.grid;
    // u-Knoten bei (i·Δx, (j+½)Δy): nx+1 je Zeile; v-Knoten bei ((i+½)Δx, j·Δy): ny+1 Zeilen
    {
      const [i0, i1, wx] = lerp1(nx + 1, x / dx);
      const [j0, j1, wy] = lerp1(ny, y / dy - 0.5);
      const w = nx + 1;
      const add = (i: number, j: number, f: number) => {
        this.ju[j * w + i] = (this.ju[j * w + i] as number) + (f * jx) / d;
      };
      add(i0, j0, (1 - wx) * (1 - wy));
      add(i1, j0, wx * (1 - wy));
      if (j1 !== j0) {
        add(i0, j1, (1 - wx) * wy);
        add(i1, j1, wx * wy);
      }
    }
    {
      const [i0, i1, wx] = lerp1(nx, x / dx - 0.5);
      const [j0, j1, wy] = lerp1(ny + 1, y / dy);
      const add = (i: number, j: number, f: number) => {
        this.jv[j * nx + i] = (this.jv[j * nx + i] as number) + (f * jy) / d;
      };
      add(i0, j0, (1 - wx) * (1 - wy));
      add(i0, j1, (1 - wx) * wy);
      if (i1 !== i0) {
        add(i1, j0, wx * (1 - wy));
        add(i1, j1, wx * wy);
      }
    }
  }

  /** offene Energie (Austausch + Stoß), J/m */
  pending(): number {
    let s = 0;
    for (let k = 0; k < this.heatE.length; k++) s += (this.heatE[k] as number) + (this.mechE[k] as number);
    return s;
  }

  /**
   * Zellleistungen für ein Bild der erwarteten Dauer dt (s): P = E/dt (W/m). null, wenn nichts offen ist.
   * Nach dem Bild `settle(dt_ist)` aufrufen.
   */
  power(dt: number): { cells: Float64Array; heat: number; mech: number } | null {
    const n = this.heatE.length;
    let any = false;
    let heat = 0;
    let mech = 0;
    const cells = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const a = dt > 0 ? (this.heatE[k] as number) / dt : 0;
      const b = dt > 0 ? (this.mechE[k] as number) / dt : 0;
      this.pHeat[k] = a;
      this.pMech[k] = b;
      cells[k] = a + b;
      heat += a;
      mech += b;
      if (a !== 0 || b !== 0) any = true;
    }
    return any ? { cells, heat, mech } : null;
  }

  /** eingespeist über dt (s) mit den Leistungen des letzten `power` */
  settle(dt: number): void {
    for (let k = 0; k < this.heatE.length; k++) {
      this.heatE[k] = (this.heatE[k] as number) - (this.pHeat[k] as number) * dt;
      this.mechE[k] = (this.mechE[k] as number) - (this.pMech[k] as number) * dt;
    }
    this.pHeat.fill(0);
    this.pMech.fill(0);
  }

  /**
   * Volumenkraft je Masse (m/s²) an den Knoten für ein Bild der Dauer dt: f = J/(ρ Δx Δy dt); leert die
   * Impulse. null ohne Impuls.
   */
  force(rho: number, dt: number): { u: Float64Array; v: Float64Array } | null {
    const { dx, dy } = this.grid;
    const s = rho * dx * dy * dt;
    let any = false;
    const u = new Float64Array(this.ju.length);
    const v = new Float64Array(this.jv.length);
    if (s > 0) {
      for (let k = 0; k < u.length; k++) {
        u[k] = (this.ju[k] as number) / s;
        if (u[k] !== 0) any = true;
      }
      for (let k = 0; k < v.length; k++) {
        v[k] = (this.jv[k] as number) / s;
        if (v[k] !== 0) any = true;
      }
    }
    this.ju.fill(0);
    this.jv.fill(0);
    return any ? { u, v } : null;
  }
}
