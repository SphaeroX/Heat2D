// Testnetze für Task_47 (im Test erzeugt, keine Fremdmodelle): Würfel, Ikosaeder-Kugel, Torus, als
// Dreieckssuppe (9 Zahlen je Dreieck, nach außen orientiert) und als STL binär/ASCII bzw. OBJ.

export type V3 = [number, number, number];

export function cube(h = 1, c: V3 = [0, 0, 0]): number[] {
  const v = (x: number, y: number, z: number): V3 => [c[0] + x * h, c[1] + y * h, c[2] + z * h];
  const quads: V3[][] = [
    [v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1), v(1, -1, -1)], // unten
    [v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)], // oben
    [v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), v(-1, -1, 1)],
    [v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1)],
    [v(1, 1, -1), v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1)],
    [v(-1, 1, -1), v(-1, -1, -1), v(-1, -1, 1), v(-1, 1, 1)],
  ];
  const out: number[] = [];
  for (const [a, b, cc, d] of quads as [V3, V3, V3, V3][]) out.push(...a, ...b, ...cc, ...a, ...cc, ...d);
  return out;
}

export function icosphere(r: number, subdiv: number): number[] {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts: V3[] = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ];
  let faces: [number, number, number][] = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  const norm = (p: V3): V3 => {
    const l = Math.hypot(...p);
    return [p[0] / l, p[1] / l, p[2] / l];
  };
  verts = verts.map(norm);
  for (let s = 0; s < subdiv; s++) {
    const mid = new Map<string, number>();
    const m = (a: number, b: number) => {
      const k = a < b ? `${a},${b}` : `${b},${a}`;
      let i = mid.get(k);
      if (i === undefined) {
        const pa = verts[a] as V3;
        const pb = verts[b] as V3;
        i = verts.push(norm([(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2])) - 1;
        mid.set(k, i);
      }
      return i;
    };
    const next: [number, number, number][] = [];
    for (const [a, b, c] of faces) {
      const ab = m(a, b);
      const bc = m(b, c);
      const ca = m(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }
  const out: number[] = [];
  for (const f of faces) for (const i of f) out.push(...(verts[i] as V3).map((x) => x * r));
  return out;
}

export function torus(R: number, r: number, nu = 96, nv = 48): number[] {
  const p = (i: number, j: number): V3 => {
    const u = (2 * Math.PI * i) / nu;
    const w = (2 * Math.PI * j) / nv;
    return [(R + r * Math.cos(w)) * Math.cos(u), (R + r * Math.cos(w)) * Math.sin(u), r * Math.sin(w)];
  };
  const out: number[] = [];
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const a = p(i, j);
      const b = p(i + 1, j);
      const c = p(i + 1, j + 1);
      const d = p(i, j + 1);
      out.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  return out;
}

export function stlBinary(tri: number[], header = "solid binary but not ascii"): Uint8Array {
  const n = tri.length / 9;
  const buf = new ArrayBuffer(84 + 50 * n);
  const dv = new DataView(buf);
  const h = new TextEncoder().encode(header.slice(0, 80));
  new Uint8Array(buf).set(h, 0);
  dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) {
    const o = 84 + 50 * t;
    for (let k = 0; k < 9; k++) dv.setFloat32(o + 12 + 4 * k, tri[9 * t + k] as number, true);
  }
  return new Uint8Array(buf);
}

export function stlAscii(tri: number[]): string {
  const lines = ["solid test"];
  for (let t = 0; t < tri.length / 9; t++) {
    lines.push("  facet normal 0 0 0", "    outer loop");
    for (let k = 0; k < 3; k++) {
      const o = 9 * t + 3 * k;
      lines.push(`      vertex ${tri[o]} ${tri[o + 1]} ${tri[o + 2]}`);
    }
    lines.push("    endloop", "  endfacet");
  }
  lines.push("endsolid test");
  return lines.join("\n");
}

/** Signierte Fläche eines geschlossenen Polygons (u, v abwechselnd). */
export function loopArea(l: ArrayLike<number>): number {
  let a = 0;
  const n = l.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += (l[2 * i] as number) * (l[2 * j + 1] as number) - (l[2 * j] as number) * (l[2 * i + 1] as number);
  }
  return a / 2;
}

function inside(x: number, y: number, l: ArrayLike<number>): boolean {
  let c = false;
  const n = l.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = l[2 * i] as number;
    const yi = l[2 * i + 1] as number;
    const xj = l[2 * j] as number;
    const yj = l[2 * j + 1] as number;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Fläche nach Füllregel evenodd (Schachtelungstiefe über Punkt-in-Polygon, unabhängig vom Prüfling). */
export function evenOddArea(loops: ArrayLike<number>[]): number {
  let a = 0;
  for (const l of loops) {
    const depth = loops.filter((o) => o !== l && inside(l[0] as number, l[1] as number, o)).length;
    a += (depth % 2 === 0 ? 1 : -1) * Math.abs(loopArea(l));
  }
  return a;
}
