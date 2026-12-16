// Sensorauswertung (Task_09): eine Arbeitsgruppe je Sensor, Ergebnis in einen kleinen Buffer (f32).
// Formeln identisch zur f64-Referenz `src/sim/sensors/program.ts`. Zustand θ = T − T_ref (hi + lo),
// zeilenweise j·nx + i, j = 0 unten. Ausgabe: Thermometer/Bereichsmittel θ in K (relativ T_ref),
// Wärmestrom in W/m; je Sensor (Wert, Gewicht) – Gewicht 0 = nichts im Gebiet (CPU setzt dann NaN).
// Paarweise Reduktion im Workgroup-Speicher. Flächenflüsse (qx_at/qy_at) aus `face-flux.wgsl`, das
// vor diesem Modul eingefügt wird (gemeinsam mit den Wärmestrompfeilen, Task_10).

const WG: u32 = 64u;
const KIND_THERMO: u32 = 0u;
const KIND_FLUX: u32 = 1u;
const KIND_AREA: u32 = 2u;
const KIND_ANEMO: u32 = 3u;
const KIND_VFLOW: u32 = 4u;
/// Hygrometer (Task_61): hier das Temperaturmittel wie KIND_AREA, die Feuchte im Pass sensor-marker.wgsl
const KIND_HYGRO: u32 = 6u;
/// Anemometer: Richtung wird um diesen Wert verschoben im Gewicht abgelegt (Gewicht bleibt > 0)
const DIR_SHIFT: f32 = 4.0;

struct Params {
  nx: u32,
  ny: u32,
  count: u32,
  /// 1 = Strömungsfeld gebunden (Anemometer), 0 = ruhendes Fluid
  flow: u32,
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
/// MAC-Geschwindigkeiten (Task_15): u an x-Flächen j·(nx+1)+i, v an y-Flächen j·nx+i
@group(0) @binding(7) var<storage, read> U: array<f32>;
@group(0) @binding(8) var<storage, read> V: array<f32>;

var<workgroup> acc: array<vec2f, WG>;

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

/// (u, v) am Punkt (fx, fy) in Zellkoordinaten, bilinear je Komponente auf ihrem Gitter (wie program.ts `velocityAt`)
fn velocity_at(fx: f32, fy: f32) -> vec2f {
  let nx = prm.nx;
  let ny = prm.ny;
  let a = clamp(fx, 0.0, f32(nx));
  let i0 = min(u32(floor(a)), nx - 1u);
  let tx = a - f32(i0);
  let b = clamp(fy - 0.5, 0.0, f32(ny - 1u));
  var j0 = u32(floor(b));
  if (ny >= 2u) {
    j0 = min(j0, ny - 2u);
  } else {
    j0 = 0u;
  }
  let j1 = min(j0 + 1u, ny - 1u);
  var ty = 0.0;
  if (j1 > j0) {
    ty = b - f32(j0);
  }
  let w = nx + 1u;
  let uu = (1.0 - ty) * ((1.0 - tx) * U[j0 * w + i0] + tx * U[j0 * w + i0 + 1u])
    + ty * ((1.0 - tx) * U[j1 * w + i0] + tx * U[j1 * w + i0 + 1u]);
  let c = clamp(fx - 0.5, 0.0, f32(nx - 1u));
  var k0 = u32(floor(c));
  if (nx >= 2u) {
    k0 = min(k0, nx - 2u);
  } else {
    k0 = 0u;
  }
  let k1 = min(k0 + 1u, nx - 1u);
  var sx = 0.0;
  if (k1 > k0) {
    sx = c - f32(k0);
  }
  let d = clamp(fy, 0.0, f32(ny));
  let l0 = min(u32(floor(d)), ny - 1u);
  let sy = d - f32(l0);
  let vv = (1.0 - sy) * ((1.0 - sx) * V[l0 * nx + k0] + sx * V[l0 * nx + k1])
    + sy * ((1.0 - sx) * V[(l0 + 1u) * nx + k0] + sx * V[(l0 + 1u) * nx + k1]);
  return vec2f(uu, vv);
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
  if (s.kind == KIND_ANEMO) {
    if (lid == 0u) {
      if (prm.flow != 0u) {
        let q = velocity_at(s.p0.x, s.p0.y);
        part = vec2f(length(q), atan2(q.y, q.x) + DIR_SHIFT);
      } else {
        part = vec2f(0.0, DIR_SHIFT);
      }
    }
  } else if (s.kind == KIND_THERMO) {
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
  } else if (s.kind == KIND_VFLOW) {
    // Volumenstrom (Task_59): (Σ u·n, Σ max(u·n, 0)) über die Stützstellen, mal ds unten
    let m = s.samples;
    for (var q = lid; q < m; q = q + WG) {
      let t = (f32(q) + 0.5) / f32(m);
      let fx = s.p0.x + t * (s.p0.z - s.p0.x);
      let fy = s.p0.y + t * (s.p0.w - s.p0.y);
      if (prm.flow != 0u && fx >= 0.0 && fx <= nxf && fy >= 0.0 && fy <= nyf) {
        let un = dot(velocity_at(fx, fy), s.p1.xy);
        part = part + vec2f(un, max(un, 0.0));
      }
    }
  } else if (s.kind == KIND_AREA || s.kind == KIND_HYGRO) {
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
    } else if (s.kind == KIND_VFLOW) {
      outv[k] = r * s.p1.z;
    } else if (s.kind == KIND_ANEMO) {
      outv[k] = r;
    } else if (r.y > 0.0) {
      outv[k] = vec2f(r.x / r.y, r.y);
    } else {
      outv[k] = vec2f(0.0, 0.0);
    }
  }
}
