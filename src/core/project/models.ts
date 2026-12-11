// 3D-Modell in der Projektdatei (Task_53): Prüfsumme, kompakte Kodierung (verschweißte Ecken + Indizes, binär,
// Base64), strenge Prüfung beim Laden und Größengrenze. Ohne DOM (btoa/atob gibt es in Node und im Browser).
// Format: docs/project-format.md, „Eingebettete Modelle“.

import type { Mesh, Vec3 } from "../mesh/read";
import { SceneValidationError } from "../scene/validate";
import { orderProject, ProjectError } from "./project";
import { CHECKSUM_RE } from "./slice-origin";
import type { Project, ProjectModel } from "./types";

/** Höchstgröße eines eingebetteten Modells (Binärdaten vor Base64, ≈ 10,7 MB in der Datei) */
export const MODEL_EMBED_MAX_BYTES = 8 * 1024 * 1024;

const MODEL_KEYS = ["checksum", "name", "vertices", "triangles", "precision", "positions", "indices"];

/** FNV-1a über zwei 32-Bit-Bahnen (wie der Szenen-Fingerabdruck) über Bytes → 16 Hex-Zeichen. */
function hashBytes(parts: readonly Uint8Array[]): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x9e3779b9;
  for (const bytes of parts)
    for (let i = 0; i < bytes.length; i++) {
      const c = bytes[i] as number;
      a = Math.imul(a ^ c, 0x01000193);
      b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 15);
    }
  const hex = (x: number) => (x >>> 0).toString(16).padStart(8, "0");
  return hex(a) + hex(b);
}

const le = (a: Float64Array | Float32Array | Uint32Array): Uint8Array => {
  // Little Endian unabhängig von der Plattform
  const n = a.BYTES_PER_ELEMENT;
  const out = new Uint8Array(a.length * n);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < a.length; i++) {
    const v = a[i] as number;
    if (a instanceof Float64Array) dv.setFloat64(i * n, v, true);
    else if (a instanceof Float32Array) dv.setFloat32(i * n, v, true);
    else dv.setUint32(i * n, v, true);
  }
  return out;
};

/** Prüfsumme des verschweißten Netzes (Ecken als f64, Indizes als u32); gleich für jede Datei desselben Netzes. */
export function meshChecksum(mesh: Mesh): string {
  return hashBytes([le(mesh.positions), le(mesh.indices)]);
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** f32 nur, wenn jede Koordinate exakt darstellbar ist (STL speichert float32). */
function lossless32(p: Float64Array): boolean {
  for (let i = 0; i < p.length; i++) if (Math.fround(p[i] as number) !== p[i]) return false;
  return true;
}

/** Größe der Binärdaten eines eingebetteten Modells in Byte. */
export function modelBytes(mesh: Mesh): number {
  const per = lossless32(mesh.positions) ? 4 : 8;
  return mesh.positions.length * per + mesh.indices.length * 4;
}

/**
 * Netz → eingebettetes Modell.
 * @throws ProjectError, wenn die Binärdaten `maxBytes` (Standard MODEL_EMBED_MAX_BYTES) überschreiten
 */
export function encodeModel(mesh: Mesh, name: string, opts: { maxBytes?: number } = {}): ProjectModel {
  const max = opts.maxBytes ?? MODEL_EMBED_MAX_BYTES;
  const bytes = modelBytes(mesh);
  if (bytes > max)
    throw new ProjectError(
      `Modell zu groß zum Einbetten (${Math.ceil(bytes / 1024)} KiB, höchstens ${Math.floor(max / 1024)} KiB)`,
    );
  const f32 = lossless32(mesh.positions);
  return {
    checksum: meshChecksum(mesh),
    name,
    vertices: mesh.positions.length / 3,
    triangles: mesh.indices.length / 3,
    precision: f32 ? "f32" : "f64",
    positions: toBase64(le(f32 ? Float32Array.from(mesh.positions) : mesh.positions)),
    indices: toBase64(le(mesh.indices)),
  };
}

/** Eingebettetes Modell → Netz (Hülle aus den Ecken). Prüft Längen, Indizes und Prüfsumme. */
export function decodeModel(m: ProjectModel, path = "model"): Mesh {
  const fail = (p: string, r: string): never => {
    throw new SceneValidationError(`${path}.${p}`, r);
  };
  let pb: Uint8Array;
  let ib: Uint8Array;
  try {
    pb = fromBase64(m.positions);
  } catch {
    return fail("positions", "kein gültiges Base64");
  }
  try {
    ib = fromBase64(m.indices);
  } catch {
    return fail("indices", "kein gültiges Base64");
  }
  const per = m.precision === "f32" ? 4 : 8;
  if (pb.length !== m.vertices * 3 * per) fail("positions", `erwartet ${m.vertices} Ecken`);
  if (ib.length !== m.triangles * 12) fail("indices", `erwartet ${m.triangles} Dreiecke`);
  const pv = new DataView(pb.buffer, pb.byteOffset, pb.byteLength);
  const iv = new DataView(ib.buffer, ib.byteOffset, ib.byteLength);
  const positions = new Float64Array(m.vertices * 3);
  for (let i = 0; i < positions.length; i++)
    positions[i] = per === 4 ? pv.getFloat32(4 * i, true) : pv.getFloat64(8 * i, true);
  const indices = new Uint32Array(m.triangles * 3);
  for (let i = 0; i < indices.length; i++) {
    const k = iv.getUint32(4 * i, true);
    if (k >= m.vertices) fail("indices", `Eckindex ${k} außerhalb`);
    indices[i] = k;
  }
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const v = positions[i] as number;
    if (!Number.isFinite(v)) fail("positions", "ungültige Koordinate");
    const a = (i % 3) as 0 | 1 | 2;
    if (v < min[a]) min[a] = v;
    if (v > max[a]) max[a] = v;
  }
  const mesh: Mesh = { positions, indices, bounds: { min, max } };
  if (meshChecksum(mesh) !== m.checksum) fail("checksum", "passt nicht zu den Daten (Datei beschädigt?)");
  return mesh;
}

/** Strenge Prüfung eines eingebetteten Modells aus der Datei (inkl. Dekodieren und Prüfsumme). */
export function decodeModelJson(v: unknown, path: string): ProjectModel {
  const fail = (p: string, r: string): never => {
    throw new SceneValidationError(p, r);
  };
  if (typeof v !== "object" || v === null || Array.isArray(v)) fail(path, "muss ein Objekt sein");
  const o = v as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!MODEL_KEYS.includes(k)) fail(`${path}.${k}`, "unbekanntes Feld");
  if (typeof o.checksum !== "string" || !CHECKSUM_RE.test(o.checksum))
    fail(`${path}.checksum`, "muss 16 Hex-Zeichen haben");
  if (typeof o.name !== "string") fail(`${path}.name`, "muss ein Text sein");
  for (const k of ["vertices", "triangles"] as const)
    if (typeof o[k] !== "number" || !Number.isInteger(o[k]) || (o[k] as number) < 1)
      fail(`${path}.${k}`, "muss eine ganze Zahl ≥ 1 sein");
  if (o.precision !== "f32" && o.precision !== "f64") fail(`${path}.precision`, "muss f32 oder f64 sein");
  for (const k of ["positions", "indices"] as const)
    if (typeof o[k] !== "string") fail(`${path}.${k}`, "muss ein Text (Base64) sein");
  const m: ProjectModel = {
    checksum: o.checksum as string,
    name: o.name as string,
    vertices: o.vertices as number,
    triangles: o.triangles as number,
    precision: o.precision as "f32" | "f64",
    positions: o.positions as string,
    indices: o.indices as string,
  };
  decodeModel(m, path);
  return m;
}

/** Modell einbetten (ersetzt eines mit derselben Prüfsumme). */
export function setModel(p: Project, model: ProjectModel): Project {
  const models = [...(p.models ?? []).filter((m) => m.checksum !== model.checksum), model];
  return orderProject({ ...p, models });
}

/** eingebettetes Modell zur Prüfsumme (oder undefined) */
export function findModel(p: Project, checksum: string): ProjectModel | undefined {
  return p.models?.find((m) => m.checksum === checksum);
}
