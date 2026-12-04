// Wärmeleitung implizit/stationär: Brücke zwischen dem Zustand des Leitungslösers (heat.wgsl) und dem
// generischen MGPCG (multigrid.wgsl). Aufarbeitung docs/research/Task_11-mehrgitter-stationaer.md,
// Abschnitt 4.1. Zuwachsform (cap/Δt + L) δ = R(θⁿ), θⁿ⁺¹ = θⁿ + δ mit TwoSum-Kompensation.

const WG2: u32 = 16u;

struct Imp {
  nx: u32,
  ny: u32,
  /// Gewicht der Bilanzakkumulation (Δt in s), 0 = keine Bilanz (stationär)
  dt: f32,
  /// immer 1.0: undurchsichtiger Faktor gegen die FXC-Vereinfachung von TwoSum (Task_05)
  one: f32,
}

/// Leitungskoeffizienten (1/Cap bzw. 0 bei fester Zelle, q·V, Leitwert Ost, Leitwert Nord)
@group(0) @binding(0) var<storage, read> cell: array<vec4f>;
/// Randflächen (A, Tb − T_ref, B, Bilanzakkumulator)
@group(0) @binding(1) var<storage, read_write> bnd: array<vec4f>;
/// Zustand θ (hi) und Kompensationsterm lo
@group(0) @binding(2) var<storage, read_write> theta: array<f32>;
@group(0) @binding(3) var<storage, read_write> lo: array<f32>;
/// feste Zellen: Bilanzakkumulator Wärmestrom in freie Nachbarn
@group(0) @binding(4) var<storage, read_write> m0: array<f32>;
/// Operator der feinsten Ebene (cap, s0, wx, wy; s0 < 0 inaktiv) und MGPCG-Vektoren (X ab 0, B ab 4n)
@group(0) @binding(5) var<storage, read_write> ops: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> v: array<f32>;

@group(1) @binding(0) var<uniform> im: Imp;

fn is_free(p: u32) -> bool {
  return cell[p].x != 0.0;
}

/// Feinste Mehrgitter-Ebene aus den Leitungskoeffizienten (wie fineLevel in src/sim/ref/multigrid.ts).
@compute @workgroup_size(WG2, WG2)
fn build_fine(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  let nx = im.nx;
  let ny = im.ny;
  if (i >= nx || j >= ny) {
    return;
  }
  let p = j * nx + i;
  let c = cell[p];
  if (c.x == 0.0) {
    ops[p] = vec4f(0.0, -1.0, 0.0, 0.0);
    return;
  }
  var s0 = 0.0;
  var wx = 0.0;
  var wy = 0.0;
  if (i + 1u < nx) {
    if (is_free(p + 1u)) {
      wx = c.z;
    } else {
      s0 = s0 + c.z;
    }
  } else {
    s0 = s0 + bnd[ny + j].x;
  }
  if (i > 0u) {
    if (!is_free(p - 1u)) {
      s0 = s0 + cell[p - 1u].z;
    }
  } else {
    s0 = s0 + bnd[j].x;
  }
  if (j + 1u < ny) {
    if (is_free(p + nx)) {
      wy = c.w;
    } else {
      s0 = s0 + c.w;
    }
  } else {
    s0 = s0 + bnd[2u * ny + nx + i].x;
  }
  if (j > 0u) {
    if (!is_free(p - nx)) {
      s0 = s0 + cell[p - nx].w;
    }
  } else {
    s0 = s0 + bnd[2u * ny + i].x;
  }
  // Wärmeverlust in die Tiefe (Task_36): Kopplung an T_∞ wie an eine feste Zelle (0 ohne)
  s0 = s0 + bnd[depth_index(p)].x;
  ops[p] = vec4f(1.0 / c.x, s0, wx, wy);
}

/// Eintrag des Tiefenverlusts einer Zelle in bnd (Task_36; A = 0 ohne Tiefenverlust).
fn depth_index(p: u32) -> u32 {
  return 2u * (im.nx + im.ny) + im.nx * im.ny + p;
}

/// Eintretende Randleistung Q_b = A (Tb − θ_p) + B.
fn bq(f: u32, p: u32) -> f32 {
  let b = bnd[f];
  return b.x * (b.y - theta[p]) + b.z;
}

/// Rechte Seite b = R(θ) (Netto-Zufuhr, Reihenfolge wie heat.wgsl), feste Zellen 0.
@compute @workgroup_size(WG2, WG2)
fn rhs(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  let nx = im.nx;
  let ny = im.ny;
  if (i >= nx || j >= ny) {
    return;
  }
  let p = j * nx + i;
  let n = nx * ny;
  let c = cell[p];
  if (c.x == 0.0) {
    v[4u * n + p] = 0.0;
    return;
  }
  var r = c.y;
  if (i > 0u) {
    r = r + cell[p - 1u].z * (theta[p - 1u] - theta[p]);
  } else {
    r = r + bq(j, p);
  }
  if (i + 1u < nx) {
    r = r + c.z * (theta[p + 1u] - theta[p]);
  } else {
    r = r + bq(ny + j, p);
  }
  if (j > 0u) {
    r = r + cell[p - nx].w * (theta[p - nx] - theta[p]);
  } else {
    r = r + bq(2u * ny + i, p);
  }
  if (j + 1u < ny) {
    r = r + c.w * (theta[p + nx] - theta[p]);
  } else {
    r = r + bq(2u * ny + nx + i, p);
  }
  r = r + bq(depth_index(p), p);
  v[4u * n + p] = r;
}

/// Fehlerfreie Summe (Knuth TwoSum) mit undurchsichtigem Faktor (Task_05, 3.1 Punkt 6).
fn two_sum(a: f32, b: f32) -> vec2f {
  let s = (a + b) * im.one;
  let bb = s - a;
  let e = (a - (s - bb)) + (b - bb);
  return vec2f(s, e);
}

/// θ ← θ + δ (freie Zellen), Rundungsfehler in lo.
@compute @workgroup_size(WG2, WG2)
fn apply_delta(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  if (i >= im.nx || j >= im.ny) {
    return;
  }
  let p = j * im.nx + i;
  if (!is_free(p)) {
    return;
  }
  let r = two_sum(theta[p], v[p] + lo[p]);
  theta[p] = r.x;
  lo[p] = r.y;
}

/// Bilanz des Rückwärts-Euler-Schritts: Δt·Q_b(θⁿ⁺¹) je Randfläche freier Zellen, Δt·Σ G (θ_F − θ_N)
/// je fester Zelle (Task_04, Abschnitt 6: E(Tⁿ⁺¹) − E(Tⁿ) = Δt·P(Tⁿ⁺¹)).
@compute @workgroup_size(WG2, WG2)
fn accumulate(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  let nx = im.nx;
  let ny = im.ny;
  if (i >= nx || j >= ny) {
    return;
  }
  let p = j * nx + i;
  let c = cell[p];
  let dt = im.dt;
  if (c.x == 0.0) {
    var f = 0.0;
    if (i > 0u && is_free(p - 1u)) {
      f = f + cell[p - 1u].z * (theta[p] - theta[p - 1u]);
    }
    if (i + 1u < nx && is_free(p + 1u)) {
      f = f + c.z * (theta[p] - theta[p + 1u]);
    }
    if (j > 0u && is_free(p - nx)) {
      f = f + cell[p - nx].w * (theta[p] - theta[p - nx]);
    }
    if (j + 1u < ny && is_free(p + nx)) {
      f = f + c.w * (theta[p] - theta[p + nx]);
    }
    m0[p] = m0[p] + dt * f;
    return;
  }
  if (i == 0u) {
    bnd[j].w = bnd[j].w + dt * bq(j, p);
  }
  if (i + 1u == nx) {
    bnd[ny + j].w = bnd[ny + j].w + dt * bq(ny + j, p);
  }
  if (j == 0u) {
    let f = 2u * ny + i;
    bnd[f].w = bnd[f].w + dt * bq(f, p);
  }
  if (j + 1u == ny) {
    let f = 2u * ny + nx + i;
    bnd[f].w = bnd[f].w + dt * bq(f, p);
  }
  let fd = depth_index(p);
  bnd[fd].w = bnd[fd].w + dt * bq(fd, p);
}
