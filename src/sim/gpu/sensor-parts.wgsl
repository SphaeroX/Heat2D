// Anteile der Wärmestromsensoren (Task_37): Enthalpiestrom und Strahlung, eine Arbeitsgruppe je Sensor.
// Formeln identisch zur f64-Referenz `src/sim/sensors/program.ts` (`evaluateSensorsCpu` mit `FluxExtras`):
// - Enthalpiestrom: Mittelpunktregel wie der Leitungsanteil (sensors.wgsl) auf den advektiven
//   Flächenflüssen ρc_p F θ_Fläche/ℓ (MUSCL wie convection.wgsl `hx`/`hy`, θ = T − T_ref, also relativ zur
//   Bezugstemperatur), F = Volumenströme der Kopplung (FL: erst u-, dann v-Flächen).
// - Strahlung: Σ w·J über die Gewichte des Sensors (`radiationLineWeights`), J = Radiosität je Flächenstück.
// Ausgabe je Sensor (Enthalpiestrom, Strahlung) in W/m; andere Sensoren 0.

const PWG: u32 = 64u;
const PKIND_FLUX: u32 = 1u;

struct PartsPrm {
  nx: u32,
  ny: u32,
  count: u32,
  /// Bit 0: Strömung gebunden, Bit 1: Radiosität gebunden
  flags: u32,
  dx: f32,
  dy: f32,
  /// ρ c_p des Fluids, J/(m³·K)
  cf: f32,
  _p0: f32,
  /// T_ein − T_ref je Seite (Task_63): (West, Ost, Süd, Nord)
  thin: vec4f,
}

struct PartsDesc {
  kind: u32,
  samples: u32,
  /// Strahlungsgewichte in [rad0, rad1)
  rad0: u32,
  rad1: u32,
  p0: vec4f,
  p1: vec4f,
}

struct RadW {
  pid: u32,
  w: f32,
}

@group(0) @binding(0) var<uniform> pp: PartsPrm;
@group(0) @binding(1) var<storage, read> pdesc: array<PartsDesc>;
@group(0) @binding(2) var<storage, read> ptheta: array<f32>;
@group(0) @binding(3) var<storage, read> plo: array<f32>;
@group(0) @binding(4) var<storage, read> FL: array<f32>;
@group(0) @binding(5) var<storage, read> RW: array<RadW>;
@group(0) @binding(6) var<storage, read> JR: array<f32>;
@group(0) @binding(7) var<storage, read_write> pout: array<vec2f>;

var<workgroup> pacc: array<vec2f, PWG>;

fn pth(q: u32) -> f32 {
  return ptheta[q] + plo[q];
}

fn pclampi(v: f32, hi: u32) -> u32 {
  return u32(clamp(floor(v), 0.0, f32(hi)));
}

fn vl_half(a: f32, b: f32) -> f32 {
  let ab = a * b;
  if (ab > 0.0) {
    return ab / (a + b);
  }
  return 0.0;
}

fn muscl(w: f32, ll: f32, hl: bool, l: f32, r: f32, rr: f32, hr: bool) -> f32 {
  if (w >= 0.0) {
    if (!hl) {
      return l;
    }
    return l + vl_half(l - ll, r - l);
  }
  if (!hr) {
    return r;
  }
  return r + vl_half(r - rr, l - r);
}

/// advektiver Wärmestrom durch die x-Fläche (i, j), W/m (wie convection.wgsl `hx`)
fn ahx(i: u32, j: u32) -> f32 {
  let F = FL[j * (pp.nx + 1u) + i];
  if (F == 0.0) {
    return 0.0;
  }
  let nx = pp.nx;
  let row = j * nx;
  if (i == 0u) {
    if (F > 0.0) {
      return pp.cf * F * pp.thin.x;
    }
    return pp.cf * F * pth(row);
  }
  if (i == nx) {
    if (F > 0.0) {
      return pp.cf * F * pth(row + nx - 1u);
    }
    return pp.cf * F * pp.thin.y;
  }
  let hl = i >= 2u;
  let hr = i + 1u < nx;
  var ll = 0.0;
  if (hl) {
    ll = pth(row + i - 2u);
  }
  var rr = 0.0;
  if (hr) {
    rr = pth(row + i + 1u);
  }
  return pp.cf * F * muscl(F, ll, hl, pth(row + i - 1u), pth(row + i), rr, hr);
}

fn ahy(i: u32, j: u32) -> f32 {
  let F = FL[(pp.nx + 1u) * pp.ny + j * pp.nx + i];
  if (F == 0.0) {
    return 0.0;
  }
  let nx = pp.nx;
  let ny = pp.ny;
  if (j == 0u) {
    if (F > 0.0) {
      return pp.cf * F * pp.thin.z;
    }
    return pp.cf * F * pth(i);
  }
  if (j == ny) {
    if (F > 0.0) {
      return pp.cf * F * pth((ny - 1u) * nx + i);
    }
    return pp.cf * F * pp.thin.w;
  }
  let hl = j >= 2u;
  let hr = j + 1u < ny;
  var ll = 0.0;
  if (hl) {
    ll = pth((j - 2u) * nx + i);
  }
  var rr = 0.0;
  if (hr) {
    rr = pth((j + 1u) * nx + i);
  }
  return pp.cf * F * muscl(F, ll, hl, pth((j - 1u) * nx + i), pth(j * nx + i), rr, hr);
}

fn ax_at(fx: f32, fy: f32) -> f32 {
  let i0 = pclampi(fx, pp.nx - 1u);
  let tx = clamp(fx - f32(i0), 0.0, 1.0);
  let v = fy - 0.5;
  let j0 = pclampi(v, pp.ny - 1u);
  let j1 = min(j0 + 1u, pp.ny - 1u);
  let ty = clamp(v - f32(j0), 0.0, 1.0);
  let a = mix(ahx(i0, j0), ahx(i0 + 1u, j0), tx);
  let b = mix(ahx(i0, j1), ahx(i0 + 1u, j1), tx);
  return mix(a, b, ty) / pp.dy;
}

fn ay_at(fx: f32, fy: f32) -> f32 {
  let j0 = pclampi(fy, pp.ny - 1u);
  let ty = clamp(fy - f32(j0), 0.0, 1.0);
  let u = fx - 0.5;
  let i0 = pclampi(u, pp.nx - 1u);
  let i1 = min(i0 + 1u, pp.nx - 1u);
  let tx = clamp(u - f32(i0), 0.0, 1.0);
  let a = mix(ahy(i0, j0), ahy(i1, j0), tx);
  let b = mix(ahy(i0, j0 + 1u), ahy(i1, j0 + 1u), tx);
  return mix(a, b, ty) / pp.dx;
}

@compute @workgroup_size(PWG)
fn parts(@builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_index) lid: u32) {
  let k = wid.x;
  if (k >= pp.count) {
    return;
  }
  let s = pdesc[k];
  var part = vec2f(0.0, 0.0);
  if (s.kind == PKIND_FLUX) {
    if ((pp.flags & 1u) != 0u) {
      let m = s.samples;
      let nxf = f32(pp.nx);
      let nyf = f32(pp.ny);
      for (var q = lid; q < m; q = q + PWG) {
        let t = (f32(q) + 0.5) / f32(m);
        let fx = s.p0.x + t * (s.p0.z - s.p0.x);
        let fy = s.p0.y + t * (s.p0.w - s.p0.y);
        if (fx >= 0.0 && fx <= nxf && fy >= 0.0 && fy <= nyf) {
          part.x = part.x + ax_at(fx, fy) * s.p1.x + ay_at(fx, fy) * s.p1.y;
        }
      }
    }
    if ((pp.flags & 2u) != 0u) {
      for (var e = s.rad0 + lid; e < s.rad1; e = e + PWG) {
        let r = RW[e];
        part.y = part.y + r.w * JR[r.pid];
      }
    }
  }
  pacc[lid] = part;
  workgroupBarrier();
  for (var stride = PWG / 2u; stride > 0u; stride = stride / 2u) {
    if (lid < stride) {
      pacc[lid] = pacc[lid] + pacc[lid + stride];
    }
    workgroupBarrier();
  }
  if (lid == 0u) {
    pout[k] = vec2f(pacc[0].x * s.p1.z, pacc[0].y);
  }
}
