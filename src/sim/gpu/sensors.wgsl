// Sensorauswertung (Task_09): eine Arbeitsgruppe je Sensor, Ergebnis in einen kleinen Buffer (f32).
// Formeln identisch zur f64-Referenz `src/sim/sensors/program.ts`. Zustand θ = T − T_ref (hi + lo),
// zeilenweise j·nx + i, j = 0 unten. Ausgabe: Thermometer/Bereichsmittel θ in K (relativ T_ref),
// Wärmestrom in W/m; je Sensor (Wert, Gewicht) – Gewicht 0 = nichts im Gebiet (CPU setzt dann NaN).
// Paarweise Reduktion im Workgroup-Speicher.

const WG: u32 = 64u;
const KIND_THERMO: u32 = 0u;
const KIND_FLUX: u32 = 1u;
const KIND_AREA: u32 = 2u;

struct Params {
  nx: u32,
  ny: u32,
  count: u32,
  _pad0: u32,
  dx: f32,
  dy: f32,
  _pad1: f32,
  _pad2: f32,
}

struct SensorDesc {
  kind: u32,
  samples: u32,
  _pad0: u32,
  _pad1: u32,
  p0: vec4f,
  p1: vec4f,
}

@group(0) @binding(0) var<uniform> prm: Params;
/// (1/Cap, q·V, Leitwert Ostfläche, Leitwert Nordfläche)
@group(0) @binding(1) var<storage, read> cell: array<vec4f>;
/// je Randfläche (A, Tb − T_ref, B, Akkumulator); West [0, ny), Ost [ny, 2ny), Süd [2ny, 2ny+nx), Nord
@group(0) @binding(2) var<storage, read> bnd: array<vec4f>;
@group(0) @binding(3) var<storage, read> theta: array<f32>;
@group(0) @binding(4) var<storage, read> lo: array<f32>;
@group(0) @binding(5) var<storage, read> sensors: array<SensorDesc>;
@group(0) @binding(6) var<storage, read_write> outv: array<vec2f>;

var<workgroup> acc: array<vec2f, WG>;

fn th(i: u32, j: u32) -> f32 {
  let p = j * prm.nx + i;
  return theta[p] + lo[p];
}

fn clampi(v: f32, hi: u32) -> u32 {
  return u32(clamp(floor(v), 0.0, f32(hi)));
}

/// eintretende Leistung der Randfläche f an der Zelle p, W/m
fn qb(f: u32, p: u32) -> f32 {
  let b = bnd[f];
  return b.x * (b.y - (theta[p] + lo[p])) + b.z;
}

/// q_x an der x-Fläche i (0…nx), Zeile j, W/m²
fn qx_face(i: u32, j: u32) -> f32 {
  let nx = prm.nx;
  if (i == 0u) {
    return qb(j, j * nx) / prm.dy;
  }
  if (i == nx) {
    return -qb(prm.ny + j, j * nx + nx - 1u) / prm.dy;
  }
  return cell[j * nx + i - 1u].z * (th(i - 1u, j) - th(i, j)) / prm.dy;
}

/// q_y an der y-Fläche j (0…ny), Spalte i, W/m²
fn qy_face(i: u32, j: u32) -> f32 {
  let nx = prm.nx;
  let ny = prm.ny;
  if (j == 0u) {
    return qb(2u * ny + i, i) / prm.dx;
  }
  if (j == ny) {
    return -qb(2u * ny + nx + i, (ny - 1u) * nx + i) / prm.dx;
  }
  return cell[(j - 1u) * nx + i].w * (th(i, j - 1u) - th(i, j)) / prm.dx;
}

fn qx_at(fx: f32, fy: f32) -> f32 {
  let i0 = clampi(fx, prm.nx - 1u);
  let tx = clamp(fx - f32(i0), 0.0, 1.0);
  let v = fy - 0.5;
  let j0 = clampi(v, prm.ny - 1u);
  let j1 = min(j0 + 1u, prm.ny - 1u);
  let ty = clamp(v - f32(j0), 0.0, 1.0);
  let a = mix(qx_face(i0, j0), qx_face(i0 + 1u, j0), tx);
  let b = mix(qx_face(i0, j1), qx_face(i0 + 1u, j1), tx);
  return mix(a, b, ty);
}

fn qy_at(fx: f32, fy: f32) -> f32 {
  let j0 = clampi(fy, prm.ny - 1u);
  let ty = clamp(fy - f32(j0), 0.0, 1.0);
  let u = fx - 0.5;
  let i0 = clampi(u, prm.nx - 1u);
  let i1 = min(i0 + 1u, prm.nx - 1u);
  let tx = clamp(u - f32(i0), 0.0, 1.0);
  let a = mix(qy_face(i0, j0), qy_face(i1, j0), tx);
  let b = mix(qy_face(i0, j0 + 1u), qy_face(i1, j0 + 1u), tx);
  return mix(a, b, ty);
}

fn thermometer(fx: f32, fy: f32) -> f32 {
  let u = fx - 0.5;
  let v = fy - 0.5;
  let i0 = clampi(u, prm.nx - 1u);
  let j0 = clampi(v, prm.ny - 1u);
  let i1 = min(i0 + 1u, prm.nx - 1u);
  let j1 = min(j0 + 1u, prm.ny - 1u);
  let tx = clamp(u - f32(i0), 0.0, 1.0);
  let ty = clamp(v - f32(j0), 0.0, 1.0);
  let a = mix(th(i0, j0), th(i1, j0), tx);
  let b = mix(th(i0, j1), th(i1, j1), tx);
  return mix(a, b, ty);
}

@compute @workgroup_size(WG)
fn main(@builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_index) lid: u32) {
  let k = wid.x;
  if (k >= prm.count) {
    return;
  }
  let s = sensors[k];
  var part = vec2f(0.0, 0.0);
  let nxf = f32(prm.nx);
  let nyf = f32(prm.ny);
  if (s.kind == KIND_THERMO) {
    if (lid == 0u) {
      part = vec2f(thermometer(s.p0.x, s.p0.y), 1.0);
    }
  } else if (s.kind == KIND_FLUX) {
    let m = s.samples;
    for (var q = lid; q < m; q = q + WG) {
      let t = (f32(q) + 0.5) / f32(m);
      let fx = s.p0.x + t * (s.p0.z - s.p0.x);
      let fy = s.p0.y + t * (s.p0.w - s.p0.y);
      if (fx >= 0.0 && fx <= nxf && fy >= 0.0 && fy <= nyf) {
        part = part + vec2f(qx_at(fx, fy) * s.p1.x + qy_at(fx, fy) * s.p1.y, 1.0);
      }
    }
  } else if (s.kind == KIND_AREA) {
    let x0 = max(0.0, s.p0.x);
    let y0 = max(0.0, s.p0.y);
    let x1 = min(nxf, s.p0.z);
    let y1 = min(nyf, s.p0.w);
    if (x1 > x0 && y1 > y0) {
      let i0 = u32(floor(x0));
      let j0 = u32(floor(y0));
      let w = u32(ceil(x1)) - i0;
      let h = u32(ceil(y1)) - j0;
      for (var q = lid; q < w * h; q = q + WG) {
        let i = i0 + q % w;
        let j = j0 + q / w;
        let wx = min(f32(i + 1u), x1) - max(f32(i), x0);
        let wy = min(f32(j + 1u), y1) - max(f32(j), y0);
        if (wx > 0.0 && wy > 0.0) {
          let wt = wx * wy;
          part = part + vec2f(wt * th(i, j), wt);
        }
      }
    }
  }
  acc[lid] = part;
  workgroupBarrier();
  for (var stride = WG / 2u; stride > 0u; stride = stride / 2u) {
    if (lid < stride) {
      acc[lid] = acc[lid] + acc[lid + stride];
    }
    workgroupBarrier();
  }
  if (lid == 0u) {
    let r = acc[0];
    if (s.kind == KIND_FLUX) {
      outv[k] = vec2f(r.x * s.p1.z, r.y);
    } else if (r.y > 0.0) {
      outv[k] = vec2f(r.x / r.y, r.y);
    } else {
      outv[k] = vec2f(0.0, 0.0);
    }
  }
}
