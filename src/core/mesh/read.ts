// 3D-Modell lesen (Task_47): STL binär/ASCII und OBJ → verschweißtes Dreiecksnetz. Formate, Erkennung
// binär/ASCII über die Dateigröße und Verschweißen: docs/research/Task_47-3d-schnitt.md, Abschnitte 1–2.
// Kein DOM.

export type Axis = "x" | "y" | "z";
export type Vec3 = [number, number, number];

/** Verschweißtes Dreiecksnetz: Ecken (x, y, z) und Dreiecke (3 Indizes). */
export interface Mesh {
  positions: Float64Array;
  indices: Uint32Array;
  bounds: { min: Vec3; max: Vec3 };
}

export type MeshErrorCode = "empty" | "format" | "tooBig";

export class MeshError extends Error {
  constructor(
    readonly code: MeshErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "MeshError";
  }
}

/** Höchstzahl an Dreiecken (binär ≈ 250 MB) */
export const MAX_TRIANGLES = 5_000_000;

function tooBig(n: number): never {
  throw new MeshError("tooBig", `Modell hat ${n} Dreiecke (höchstens ${MAX_TRIANGLES})`);
}

/** Dreieckssuppe (9 Zahlen je Dreieck) → verschweißtes Netz; entartete Dreiecke entfallen. */
export function weldTriangles(tri: ArrayLike<number>): Mesh {
  const nt = Math.floor(tri.length / 9);
  if (nt > MAX_TRIANGLES) tooBig(nt);
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nt * 9; i++) {
    const v = tri[i] as number;
    if (!Number.isFinite(v)) throw new MeshError("format", "Modell enthält ungültige Koordinaten");
    const a = (i % 3) as 0 | 1 | 2;
    if (v < min[a]) min[a] = v;
    if (v > max[a]) max[a] = v;
  }
  if (nt === 0) throw new MeshError("empty", "Modell enthält keine Dreiecke");
  const diag = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  // Rasterweite: fängt Rundungsrauschen, trennt aber echte Ecken (≪ jede sinnvolle Netzauflösung)
  const q = Math.max(diag * 1e-9, Number.MIN_VALUE);
  const map = new Map<string, number>();
  const pos: number[] = [];
  const idx: number[] = [];
  const key = (o: number) =>
    `${Math.round((tri[o] as number) / q)},${Math.round((tri[o + 1] as number) / q)},${Math.round((tri[o + 2] as number) / q)}`;
  for (let t = 0; t < nt; t++) {
    const ids = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const o = 9 * t + 3 * k;
      const s = key(o);
      let id = map.get(s);
      if (id === undefined) {
        id = pos.length / 3;
        pos.push(tri[o] as number, tri[o + 1] as number, tri[o + 2] as number);
        map.set(s, id);
      }
      ids[k] = id;
    }
    const [a, b, c] = ids as [number, number, number];
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  if (idx.length === 0) throw new MeshError("empty", "Modell enthält keine Dreiecke");
  // Hülle aus den behaltenen Ecken
  const bmin: Vec3 = [Infinity, Infinity, Infinity];
  const bmax: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const i of idx)
    for (const a of [0, 1, 2] as const) {
      const v = pos[3 * i + a] as number;
      if (v < bmin[a]) bmin[a] = v;
      if (v > bmax[a]) bmax[a] = v;
    }
  return {
    positions: Float64Array.from(pos),
    indices: Uint32Array.from(idx),
    bounds: { min: bmin, max: bmax },
  };
}

function readStlBinary(dv: DataView): Mesh {
  const n = dv.getUint32(80, true);
  if (n > MAX_TRIANGLES) tooBig(n);
  const tri = new Float64Array(9 * n);
  for (let t = 0; t < n; t++) {
    const o = 84 + 50 * t + 12;
    for (let k = 0; k < 9; k++) tri[9 * t + k] = dv.getFloat32(o + 4 * k, true);
  }
  return weldTriangles(tri);
}

function readStlAscii(text: string): Mesh {
  const tri: number[] = [];
  const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    tri.push(Number(m[1]), Number(m[2]), Number(m[3]));
    if (tri.length > 9 * MAX_TRIANGLES) tooBig(tri.length / 9);
  }
  if (tri.length === 0) throw new MeshError("empty", "STL enthält keine Dreiecke");
  if (tri.length % 9 !== 0) throw new MeshError("format", "STL: Dreieck mit falscher Eckenzahl");
  return weldTriangles(tri);
}

function readObj(text: string): Mesh {
  const v: number[] = [];
  const tri: number[] = [];
  const lines = text.split(/\r?\n/);
  const vert = (tok: string): number => {
    const i = Number.parseInt(tok, 10);
    const n = v.length / 3;
    const k = i < 0 ? n + i : i - 1;
    if (!Number.isFinite(i) || i === 0 || k < 0 || k >= n)
      throw new MeshError("format", `OBJ: ungültiger Eckindex „${tok}“`);
    return k;
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith("v ")) {
      const p = line.split(/\s+/);
      v.push(Number(p[1]), Number(p[2]), Number(p[3]));
    } else if (line.startsWith("f ")) {
      const ids = line
        .split(/\s+/)
        .slice(1)
        .map((tok) => vert(tok.split("/")[0] as string));
      for (let i = 1; i + 1 < ids.length; i++)
        for (const k of [ids[0], ids[i], ids[i + 1]] as number[])
          tri.push(v[3 * k] as number, v[3 * k + 1] as number, v[3 * k + 2] as number);
      if (tri.length > 9 * MAX_TRIANGLES) tooBig(tri.length / 9);
    }
  }
  if (tri.length === 0) throw new MeshError("empty", "OBJ enthält keine Flächen");
  return weldTriangles(tri);
}

/** Datei lesen; Format aus Endung (.obj) bzw. Inhalt (STL binär nach Größe, sonst ASCII). */
export function readMesh(data: ArrayBuffer | Uint8Array, name = ""): Mesh {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.length === 0) throw new MeshError("empty", "Datei ist leer");
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    bytes.length >= 84 &&
    84 + 50 * dv.getUint32(80, true) === bytes.length &&
    !name.toLowerCase().endsWith(".obj")
  )
    return readStlBinary(dv);
  const text = new TextDecoder().decode(bytes);
  if (
    name.toLowerCase().endsWith(".obj") ||
    (/^\s*(v|f|o|g|#|mtllib)\s/m.test(text) && !/\bfacet\b/.test(text))
  )
    return readObj(text);
  if (/\bvertex\b/.test(text) || /^\s*solid\b/.test(text)) return readStlAscii(text);
  throw new MeshError("format", "Unbekanntes Format (erwartet STL oder OBJ)");
}
