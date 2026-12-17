// Inkompressible Strömung auf dem MAC-Gitter (Task_13), f32: Heun-Stufen für Advektion (MUSCL, van Leer)
// und Viskosität mit Wand-Geisterwerten, Divergenz/Korrektur der inkrementellen Projektion (Druck-Poisson
// im generischen Mehrgitter, multigrid.wgsl), CFL-Zeitschritt und NaN-Sperre auf der GPU, Uhr mit TwoSum.
// Schema: docs/research/Task_13-stroemung-projektion.md, Abschnitt 3; f64-Orakel src/sim/ref/flow.ts.
//
// Indizes: u(i, j) = j·(nx+1) + i (i = 0…nx), v(i, j) = j·nx + i (j = 0…ny), Zellen p = j·nx + i.
// P: Druck (n) | Randdruck pb (m) | φ_b (m) | pb neu (m), m = 2nx + 2ny, Reihenfolge West, Ost, Süd, Nord.
// CLK: Uhr, Zeitschritt, Status und Teilergebnisse der Reduktionen (Plätze unten).

const WG2: u32 = 16u;
const WG1: u32 = 256u;
/// Geisterkoeffizient: Nachbar ist Fluidknoten bzw. Tangentialkomponente am Auslass (ref/flow.ts)
const GHOST_FLUID: f32 = 9.0;
const GHOST_OUTLET: f32 = 5.0;
const KIND_FREE: f32 = 0.0;
const KIND_FIXED: f32 = 1.0;
const KIND_OUTLET: f32 = 2.0;
const BIG: f32 = 3.0e38;

// Plätze in CLK
const C_DT: u32 = 0u;
const C_THI: u32 = 1u;
const C_TLO: u32 = 2u;
const C_RATE: u32 = 3u;
const C_STATUS: u32 = 4u;
const C_STEPS: u32 = 5u;
const C_MEAN: u32 = 6u;
/// größter Betrag des zuletzt berechneten Darstellungsfelds (|u| bzw. |ω|, Task_15)
const C_FMAX: u32 = 7u;
const C_PART: u32 = 16u;

struct Prm {
  nx: u32,
  ny: u32,
  /// 1 = kein Auslass (Druck bis auf Konstante)
  singular: u32,
  /// Bits: 1 West, 2 Ost, 4 Süd, 8 Nord
  outlets: u32,
  dx: f32,
  dy: f32,
  rho: f32,
  nu: f32,
  /// CFL-Zahl (Summe der Richtungen)
  cfl: f32,
  /// viskose Grenze C_ν h²/ν
  dtv: f32,
  /// Obergrenze des Zeitschritts
  dtmax: f32,
  /// > 0: fester Zeitschritt (Tests)
  dtfixed: f32,
  /// 1 (gegen FXC-Optimierung der TwoSum, Task_05)
  one: f32,
  /// Teilsummen der Zellreduktionen
  groups: u32,
  /// aktive Zellen (Mittelwert)
  nactive: u32,
  /// Offset der Segmente B bzw. X im Mehrgitter-Vektor
  segb: u32,
  /// Zeitgrenze des Planers (Task_18) als f32-Paar: Δt ≤ t_end − t (∞ ≈ 3e38)
  tend_hi: f32,
  tend_lo: f32,
  _pad0: f32,
  _pad1: f32,
}

struct Node {
  /// Geisterkoeffizienten [W, E, S, N]: Geist = c·u_P + e
  c: vec4f,
  e: vec4f,
  theta: f32,
  kind: f32,
  fix: f32,
  /// Volumenkraft je Masse an freien Knoten, m/s² (Auftrieb, Ventilatoren; Task_14 schreibt sie je Teilschritt)
  force: f32,
}

/// Kraft nur an freien Knoten (Auslassknoten sind konvektiv)
fn nforce(nd: Node) -> f32 {
  if (nd.kind == KIND_FREE) {
    return nd.force;
  }
  return 0.0;
}

@group(0) @binding(0) var<storage, read_write> U: array<f32>;
@group(0) @binding(1) var<storage, read_write> V: array<f32>;
@group(0) @binding(2) var<storage, read_write> U1: array<f32>;
@group(0) @binding(3) var<storage, read_write> V1: array<f32>;
@group(0) @binding(4) var<storage, read_write> P: array<f32>;
@group(0) @binding(5) var<storage, read> GU: array<Node>;
@group(0) @binding(6) var<storage, read> GV: array<Node>;
@group(0) @binding(7) var<storage, read_write> CLK: array<f32>;
@group(0) @binding(8) var<storage, read_write> MG: array<f32>;
@group(0) @binding(9) var<storage, read_write> SPD: array<f32>;
/// Aktivität der Druckzellen (s0 des Druckoperators, inaktiv −1; Task_70: 4 statt 16 Byte je Zelle)
@group(0) @binding(10) var<storage, read> ACT: array<f32>;

@group(1) @binding(0) var<uniform> prm: Prm;

var<workgroup> sh: array<f32, WG1>;

fn finite(x: f32) -> bool {
  return (bitcast<u32>(x) & 0x7f800000u) != 0x7f800000u;
}

fn ui(i: u32, j: u32) -> u32 {
  return j * (prm.nx + 1u) + i;
}
fn vi(i: u32, j: u32) -> u32 {
  return j * prm.nx + i;
}

/// u aus Zustand (s = 0) oder Stufe (s = 1)
fn su(s: u32, k: u32) -> f32 {
  if (s == 0u) {
    return U[k];
  }
  return U1[k];
}
fn sv(s: u32, k: u32) -> f32 {
  if (s == 0u) {
    return V[k];
  }
  return V1[k];
}

fn tu(i: u32, j: u32) -> f32 {
  return GU[ui(i, j)].theta;
}
fn tv(i: u32, j: u32) -> f32 {
  return GV[vi(i, j)].theta;
}

fn vl_half(a: f32, b: f32) -> f32 {
  let ab = a * b;
  if (ab > 0.0) {
    return ab / (a + b);
  }
  return 0.0;
}

/// Aufwind-MUSCL-Wert (ref/flow.ts `muscl`); hl/hr = weiterer Nachbar vorhanden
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

fn ghost(c: f32, e: f32, up: f32, nb: f32, outflow: bool) -> f32 {
  if (c == GHOST_FLUID) {
    return nb;
  }
  if (c == GHOST_OUTLET) {
    if (outflow) {
      return up;
    }
    return -up;
  }
  return c * up + e;
}

/// u(i, j) mit Bereichsprüfung (i, j als i32)
fn uo(s: u32, i: i32, j: i32) -> vec2f {
  if (i < 0 || i > i32(prm.nx) || j < 0 || j >= i32(prm.ny)) {
    return vec2f(0.0, 0.0);
  }
  return vec2f(su(s, ui(u32(i), u32(j))), 1.0);
}
fn vo(s: u32, i: i32, j: i32) -> vec2f {
  if (i < 0 || i >= i32(prm.nx) || j < 0 || j > i32(prm.ny)) {
    return vec2f(0.0, 0.0);
  }
  return vec2f(sv(s, vi(u32(i), u32(j))), 1.0);
}

/// −A(u) + ν D(u) bzw. konvektiver Auslass für den u-Knoten (i, j) (ref/flow.ts `flowRates`)
fn rate_u(s: u32, i: u32, j: u32) -> f32 {
  let nx = prm.nx;
  let ny = prm.ny;
  let k = ui(i, j);
  let nd = GU[k];
  let up = su(s, k);
  if (nd.kind == KIND_OUTLET) {
    var out = -1.0;
    var inner = 1u;
    if (i == nx) {
      out = 1.0;
      inner = nx - 1u;
    }
    let c = max(up * out, 0.0);
    return -c * (up - su(s, ui(inner, j))) / prm.dx;
  }
  let ii = i32(i);
  let jj = i32(j);
  let uw = su(s, k - 1u);
  let ue = su(s, k + 1u);
  let Ue = 0.5 * (nd.theta * up + tu(i + 1u, j) * ue);
  let Uw = 0.5 * (tu(i - 1u, j) * uw + nd.theta * up);
  let a = uo(s, ii - 1, jj);
  let b = uo(s, ii + 2, jj);
  let qe = muscl(Ue, a.x, a.y > 0.5, up, ue, b.x, b.y > 0.5);
  let c2 = uo(s, ii - 2, jj);
  let d = uo(s, ii + 1, jj);
  let qw = muscl(Uw, c2.x, c2.y > 0.5, uw, up, d.x, d.y > 0.5);
  let Vn = 0.5 * (tv(i - 1u, j + 1u) * sv(s, vi(i - 1u, j + 1u)) + tv(i, j + 1u) * sv(s, vi(i, j + 1u)));
  let Vs = 0.5 * (tv(i - 1u, j) * sv(s, vi(i - 1u, j)) + tv(i, j) * sv(s, vi(i, j)));
  var qn = 0.0;
  var un = 0.0;
  if (j + 1u < ny) {
    un = su(s, ui(i, j + 1u));
    let m = uo(s, ii, jj - 1);
    let q = uo(s, ii, jj + 2);
    qn = muscl(Vn, m.x, m.y > 0.5, up, un, q.x, q.y > 0.5);
  } else if (Vn > 0.0) {
    qn = up;
  }
  var qs = 0.0;
  var us = 0.0;
  if (j > 0u) {
    us = su(s, ui(i, j - 1u));
    let m = uo(s, ii, jj - 2);
    let q = uo(s, ii, jj + 1);
    qs = muscl(Vs, m.x, m.y > 0.5, us, up, q.x, q.y > 0.5);
  } else if (Vs < 0.0) {
    qs = up;
  }
  let adv = (Ue * qe - Uw * qw) / prm.dx + (Vn * qn - Vs * qs) / prm.dy;
  let nW = ghost(nd.c.x, nd.e.x, up, uw, false);
  let nE = ghost(nd.c.y, nd.e.y, up, ue, false);
  let nS = ghost(nd.c.z, nd.e.z, up, us, j == 0u && Vs < 0.0);
  let nN = ghost(nd.c.w, nd.e.w, up, un, j == ny - 1u && Vn > 0.0);
  let lap = (nE - 2.0 * up + nW) / (prm.dx * prm.dx) + (nN - 2.0 * up + nS) / (prm.dy * prm.dy);
  return -adv + prm.nu * lap;
}

fn rate_v(s: u32, i: u32, j: u32) -> f32 {
  let nx = prm.nx;
  let ny = prm.ny;
  let k = vi(i, j);
  let nd = GV[k];
  let vp = sv(s, k);
  if (nd.kind == KIND_OUTLET) {
    var out = -1.0;
    var inner = 1u;
    if (j == ny) {
      out = 1.0;
      inner = ny - 1u;
    }
    let c = max(vp * out, 0.0);
    return -c * (vp - sv(s, vi(i, inner))) / prm.dy;
  }
  let ii = i32(i);
  let jj = i32(j);
  let vs = sv(s, k - nx);
  let vn = sv(s, k + nx);
  let Vn = 0.5 * (nd.theta * vp + tv(i, j + 1u) * vn);
  let Vs = 0.5 * (tv(i, j - 1u) * vs + nd.theta * vp);
  let a = vo(s, ii, jj - 1);
  let b = vo(s, ii, jj + 2);
  let qn = muscl(Vn, a.x, a.y > 0.5, vp, vn, b.x, b.y > 0.5);
  let c2 = vo(s, ii, jj - 2);
  let d = vo(s, ii, jj + 1);
  let qs = muscl(Vs, c2.x, c2.y > 0.5, vs, vp, d.x, d.y > 0.5);
  let Ue = 0.5 * (tu(i + 1u, j - 1u) * su(s, ui(i + 1u, j - 1u)) + tu(i + 1u, j) * su(s, ui(i + 1u, j)));
  let Uw = 0.5 * (tu(i, j - 1u) * su(s, ui(i, j - 1u)) + tu(i, j) * su(s, ui(i, j)));
  var qe = 0.0;
  var ve = 0.0;
  if (i + 1u < nx) {
    ve = sv(s, k + 1u);
    let m = vo(s, ii - 1, jj);
    let q = vo(s, ii + 2, jj);
    qe = muscl(Ue, m.x, m.y > 0.5, vp, ve, q.x, q.y > 0.5);
  } else if (Ue > 0.0) {
    qe = vp;
  }
  var qw = 0.0;
  var vw = 0.0;
  if (i > 0u) {
    vw = sv(s, k - 1u);
    let m = vo(s, ii - 2, jj);
    let q = vo(s, ii + 1, jj);
    qw = muscl(Uw, m.x, m.y > 0.5, vw, vp, q.x, q.y > 0.5);
  } else if (Uw < 0.0) {
    qw = vp;
  }
  let adv = (Ue * qe - Uw * qw) / prm.dx + (Vn * qn - Vs * qs) / prm.dy;
  let nW = ghost(nd.c.x, nd.e.x, vp, vw, i == 0u && Uw < 0.0);
  let nE = ghost(nd.c.y, nd.e.y, vp, ve, i == nx - 1u && Ue > 0.0);
  let nS = ghost(nd.c.z, nd.e.z, vp, vs, false);
  let nN = ghost(nd.c.w, nd.e.w, vp, vn, false);
  let lap = (nE - 2.0 * vp + nW) / (prm.dx * prm.dx) + (nN - 2.0 * vp + nS) / (prm.dy * prm.dy);
  return -adv + prm.nu * lap;
}

fn pb_off(side: u32) -> u32 {
  // 0 West, 1 Ost, 2 Süd, 3 Nord
  switch side {
    case 0u: {
      return 0u;
    }
    case 1u: {
      return prm.ny;
    }
    case 2u: {
      return 2u * prm.ny;
    }
    default: {
      return 2u * prm.ny + prm.nx;
    }
  }
}

fn n_cells() -> u32 {
  return prm.nx * prm.ny;
}
fn m_bnd() -> u32 {
  return 2u * prm.nx + 2u * prm.ny;
}

/// ∂p/∂x am u-Knoten (frei oder Auslass), sonst 0
fn grad_u(i: u32, j: u32, kind: f32) -> f32 {
  let nx = prm.nx;
  if (kind == KIND_FREE) {
    let L = j * nx + i - 1u;
    return (P[L + 1u] - P[L]) / prm.dx;
  }
  if (kind == KIND_OUTLET) {
    if (i == nx) {
      return (P[n_cells() + pb_off(1u) + j] - P[j * nx + nx - 1u]) / (0.5 * prm.dx);
    }
    return (P[j * nx] - P[n_cells() + pb_off(0u) + j]) / (0.5 * prm.dx);
  }
  return 0.0;
}
fn grad_v(i: u32, j: u32, kind: f32) -> f32 {
  let nx = prm.nx;
  let ny = prm.ny;
  if (kind == KIND_FREE) {
    let S = (j - 1u) * nx + i;
    return (P[S + nx] - P[S]) / prm.dy;
  }
  if (kind == KIND_OUTLET) {
    if (j == ny) {
      return (P[n_cells() + pb_off(3u) + i] - P[(ny - 1u) * nx + i]) / (0.5 * prm.dy);
    }
    return (P[i] - P[n_cells() + pb_off(2u) + i]) / (0.5 * prm.dy);
  }
  return 0.0;
}

// ---------------------------------------------------------------------------------------------
// Zeitschritt (CFL) und NaN-Sperre

fn cell_rate(p: u32) -> f32 {
  let i = p % prm.nx;
  let j = p / prm.nx;
  let w = ui(i, j);
  let s = vi(i, j);
  let a = max(abs(U[w]), abs(U[w + 1u]));
  let b = max(abs(V[s]), abs(V[s + prm.nx]));
  // Beschleunigung der Knoten (Auftrieb, Task_17): Δt ≤ √(CFL·h/|a|) ⇔ Rate √(CFL·|a|/h)
  let fa = max(max(abs(GU[w].force), abs(GU[w + 1u].force)), max(abs(GV[s].force), abs(GV[s + prm.nx].force)));
  let r = max(a / prm.dx + b / prm.dy, sqrt(prm.cfl * fa / min(prm.dx, prm.dy)));
  if (!finite(U[w]) || !finite(U[w + 1u]) || !finite(V[s]) || !finite(V[s + prm.nx]) || !finite(r)) {
    return BIG;
  }
  return r;
}

@compute @workgroup_size(WG1)
fn cfl_partial(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let base = wg.x * (2u * WG1);
  var a = 0.0;
  var b = 0.0;
  if (base + t < n_cells()) {
    a = cell_rate(base + t);
  }
  if (base + t + WG1 < n_cells()) {
    b = cell_rate(base + t + WG1);
  }
  sh[t] = max(a, b);
  workgroupBarrier();
  for (var s = WG1 / 2u; s > 0u; s = s >> 1u) {
    if (t < s) {
      sh[t] = max(sh[t], sh[t + s]);
    }
    workgroupBarrier();
  }
  if (t == 0u) {
    CLK[C_PART + wg.x] = sh[0];
  }
}

@compute @workgroup_size(WG1)
fn cfl_final(@builtin(local_invocation_index) t: u32) {
  var acc = 0.0;
  for (var k = t; k < prm.groups; k = k + WG1) {
    acc = max(acc, CLK[C_PART + k]);
  }
  sh[t] = acc;
  workgroupBarrier();
  for (var s = WG1 / 2u; s > 0u; s = s >> 1u) {
    if (t < s) {
      sh[t] = max(sh[t], sh[t + s]);
    }
    workgroupBarrier();
  }
  if (t == 0u) {
    let r = sh[0];
    CLK[C_RATE] = r;
    if (r >= BIG) {
      CLK[C_STATUS] = 1.0;
    }
    var dt = prm.dtfixed;
    if (!(dt > 0.0)) {
      dt = min(prm.dtv, prm.dtmax);
      if (r > 0.0) {
        dt = min(dt, prm.cfl / r);
      }
    }
    // Zeitgrenze (Task_18): letzter Teilschritt endet genau an t_end, danach Δt = 0 (Feld steht)
    let rem = (prm.tend_hi - CLK[C_THI]) + (prm.tend_lo - CLK[C_TLO]);
    if (rem <= 1e-7 * max(1.0, abs(prm.tend_hi))) {
      dt = 0.0;
    } else {
      dt = min(dt, rem);
    }
    if (CLK[C_STATUS] != 0.0) {
      dt = 0.0;
    }
    CLK[C_DT] = dt;
  }
}

/// Uhr: t += Δt kompensiert (TwoSum mit `one`, Task_05), Schrittzähler
@compute @workgroup_size(1)
fn clock() {
  let dt = CLK[C_DT];
  if (!(dt > 0.0)) {
    return;
  }
  let a = CLK[C_THI];
  let b = dt + CLK[C_TLO];
  let s = (a + b) * prm.one;
  let bb = s - a;
  let err = (a - (s - bb)) + (b - bb);
  CLK[C_THI] = s;
  CLK[C_TLO] = err;
  CLK[C_STEPS] = CLK[C_STEPS] + 1.0;
}

// ---------------------------------------------------------------------------------------------
// Heun-Stufen (ein Thread je (i, j) ∈ [0, nx] × [0, ny]: u-Knoten für j < ny, v-Knoten für i < nx)

@compute @workgroup_size(WG2, WG2)
fn stage1(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  let dt = CLK[C_DT];
  let ir = 1.0 / prm.rho;
  if (i <= prm.nx && j < prm.ny) {
    let k = ui(i, j);
    let nd = GU[k];
    var r = 0.0;
    if (nd.kind == KIND_FREE || nd.kind == KIND_OUTLET) {
      r = U[k] + dt * (rate_u(0u, i, j) - ir * grad_u(i, j, nd.kind) + nforce(nd));
    } else if (nd.kind == KIND_FIXED) {
      r = nd.fix;
    }
    U1[k] = r;
  }
  if (i < prm.nx && j <= prm.ny) {
    let k = vi(i, j);
    let nd = GV[k];
    var r = 0.0;
    if (nd.kind == KIND_FREE || nd.kind == KIND_OUTLET) {
      r = V[k] + dt * (rate_v(0u, i, j) - ir * grad_v(i, j, nd.kind) + nforce(nd));
    } else if (nd.kind == KIND_FIXED) {
      r = nd.fix;
    }
    V1[k] = r;
  }
}

/// u* = ½(uⁿ + u⁽¹⁾ + Δt (L(u⁽¹⁾) − G p/ρ)) an Ort und Stelle (liest Nachbarn nur aus der Stufe)
@compute @workgroup_size(WG2, WG2)
fn stage2(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  let dt = CLK[C_DT];
  let ir = 1.0 / prm.rho;
  if (i <= prm.nx && j < prm.ny) {
    let k = ui(i, j);
    let nd = GU[k];
    var r = 0.0;
    if (nd.kind == KIND_FREE || nd.kind == KIND_OUTLET) {
      r = 0.5 * (U[k] + U1[k] + dt * (rate_u(1u, i, j) - ir * grad_u(i, j, nd.kind) + nforce(nd)));
    } else if (nd.kind == KIND_FIXED) {
      r = nd.fix;
    }
    U[k] = r;
  }
  if (i < prm.nx && j <= prm.ny) {
    let k = vi(i, j);
    let nd = GV[k];
    var r = 0.0;
    if (nd.kind == KIND_FREE || nd.kind == KIND_OUTLET) {
      r = 0.5 * (V[k] + V1[k] + dt * (rate_v(1u, i, j) - ir * grad_v(i, j, nd.kind) + nforce(nd)));
    } else if (nd.kind == KIND_FIXED) {
      r = nd.fix;
    }
    V[k] = r;
  }
}

/// Randwerte setzen und Festkörperknoten 0 (nach Geometrieänderung)
@compute @workgroup_size(WG2, WG2)
fn apply_bc(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  if (i <= prm.nx && j < prm.ny) {
    let k = ui(i, j);
    let nd = GU[k];
    if (nd.kind == KIND_FIXED) {
      U[k] = nd.fix;
    } else if (nd.kind != KIND_FREE && nd.kind != KIND_OUTLET) {
      U[k] = 0.0;
    }
  }
  if (i < prm.nx && j <= prm.ny) {
    let k = vi(i, j);
    let nd = GV[k];
    if (nd.kind == KIND_FIXED) {
      V[k] = nd.fix;
    } else if (nd.kind != KIND_FREE && nd.kind != KIND_OUTLET) {
      V[k] = 0.0;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Projektion

/// Auslass-Randfläche: neuer Randdruck, φ_b, Beitrag zur rechten Seite (Aufarbeitung 3.3/3.6)
fn outlet_rhs(side: u32, s: u32, un: f32, theta: f32, wgt: f32, dt: f32) -> f32 {
  if (!(theta > 0.0)) {
    return 0.0;
  }
  let o = pb_off(side) + s;
  let n = n_cells();
  let m = m_bnd();
  var pbn = 0.0;
  if (un < 0.0) {
    pbn = -0.5 * prm.rho * un * un;
  }
  let ph = (pbn - P[n + o]) * dt / prm.rho;
  P[n + m + o] = ph;
  P[n + 2u * m + o] = pbn;
  return wgt * ph;
}

/// b = −Div_θ(u*) (+ Auslass-Dirichlet) an der Zelle (i, j), nach MG[segb + p]
fn divergence_cell(i: u32, j: u32) -> f32 {
  let nx = prm.nx;
  let ny = prm.ny;
  let w = ui(i, j);
  let s = vi(i, j);
  let tw = GU[w].theta;
  let te = GU[w + 1u].theta;
  let ts = GV[s].theta;
  let tn = GV[s + nx].theta;
  var b = -((te * U[w + 1u] - tw * U[w]) * prm.dy + (tn * V[s + nx] - ts * V[s]) * prm.dx);
  let dt = CLK[C_DT];
  if (i == 0u && (prm.outlets & 1u) != 0u) {
    b = b + outlet_rhs(0u, j, -U[w], tw, tw * prm.dy / (0.5 * prm.dx), dt);
  }
  if (i == nx - 1u && (prm.outlets & 2u) != 0u) {
    b = b + outlet_rhs(1u, j, U[w + 1u], te, te * prm.dy / (0.5 * prm.dx), dt);
  }
  if (j == 0u && (prm.outlets & 4u) != 0u) {
    b = b + outlet_rhs(2u, i, -V[s], ts, ts * prm.dx / (0.5 * prm.dy), dt);
  }
  if (j == ny - 1u && (prm.outlets & 8u) != 0u) {
    b = b + outlet_rhs(3u, i, V[s + nx], tn, tn * prm.dx / (0.5 * prm.dy), dt);
  }
  let p = j * nx + i;
  MG[prm.segb + p] = b;
  return b;
}

/// b der Zelle k (lineare Nummer) und ihr Beitrag zur Summe über aktive Zellen (0 außerhalb/inaktiv)
fn divergence_masked(k: u32) -> f32 {
  if (k >= n_cells()) {
    return 0.0;
  }
  let b = divergence_cell(k % prm.nx, k / prm.nx);
  if (ACT[k] < 0.0) {
    return 0.0;
  }
  return b;
}

/// b = −Div_θ(u*) für 512 Zellen je Workgroup; singulär zugleich die Teilsummen von b über aktive Zellen
/// (Task_70: ersetzt `sum_b`, dieselbe Summationsreihenfolge wie `sum_partial` – bitgleich).
@compute @workgroup_size(WG1)
fn divergence(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let base = wg.x * (2u * WG1);
  sh[t] = divergence_masked(base + t) + divergence_masked(base + t + WG1);
  if (prm.singular == 0u) {
    return;
  }
  workgroupBarrier();
  for (var s = WG1 / 2u; s > 0u; s = s >> 1u) {
    if (t < s) {
      sh[t] = sh[t] + sh[t + s];
    }
    workgroupBarrier();
  }
  if (t == 0u) {
    CLK[C_PART + wg.x] = sh[0];
  }
}

/// φ an der Zelle k; singulär abzüglich des Mittelwerts über aktive Zellen (Task_70: ersetzt `sub_x`, gleiche
/// Rundung wie das frühere Zurückschreiben von φ − φ̄)
fn phi(k: u32) -> f32 {
  let x = MG[k];
  if (prm.singular != 0u && ACT[k] >= 0.0) {
    return x - CLK[C_MEAN];
  }
  return x;
}

/// Korrektur u −= G φ, p += ρ φ/Δt, pb ← pb neu (φ ab MG[0])
@compute @workgroup_size(WG2, WG2)
fn correct(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  let nx = prm.nx;
  let ny = prm.ny;
  let n = n_cells();
  let m = m_bnd();
  let dt = CLK[C_DT];
  if (!(dt > 0.0)) {
    return;
  }
  if (i <= nx && j < ny) {
    let k = ui(i, j);
    let kind = GU[k].kind;
    if (kind == KIND_FREE) {
      let L = j * nx + i - 1u;
      U[k] = U[k] - (phi(L + 1u) - phi(L)) / prm.dx;
    } else if (kind == KIND_OUTLET) {
      if (i == nx) {
        U[k] = U[k] - (P[n + m + pb_off(1u) + j] - phi(j * nx + nx - 1u)) / (0.5 * prm.dx);
        P[n + pb_off(1u) + j] = P[n + 2u * m + pb_off(1u) + j];
      } else {
        U[k] = U[k] - (phi(j * nx) - P[n + m + pb_off(0u) + j]) / (0.5 * prm.dx);
        P[n + pb_off(0u) + j] = P[n + 2u * m + pb_off(0u) + j];
      }
    }
  }
  if (i < nx && j <= ny) {
    let k = vi(i, j);
    let kind = GV[k].kind;
    if (kind == KIND_FREE) {
      let S = (j - 1u) * nx + i;
      V[k] = V[k] - (phi(S + nx) - phi(S)) / prm.dy;
    } else if (kind == KIND_OUTLET) {
      if (j == ny) {
        V[k] = V[k] - (P[n + m + pb_off(3u) + i] - phi((ny - 1u) * nx + i)) / (0.5 * prm.dy);
        P[n + pb_off(3u) + i] = P[n + 2u * m + pb_off(3u) + i];
      } else {
        V[k] = V[k] - (phi(i) - P[n + m + pb_off(2u) + i]) / (0.5 * prm.dy);
        P[n + pb_off(2u) + i] = P[n + 2u * m + pb_off(2u) + i];
      }
    }
  }
  if (i < nx && j < ny) {
    let p = j * nx + i;
    P[p] = P[p] + prm.rho / dt * phi(p);
  }
}

// Mittelwert über aktive Zellen (singulärer Druck): Segment b (mode 0, ab segb) bzw. x (ab 0)

fn masked(seg: u32, p: u32) -> f32 {
  if (p >= n_cells() || ACT[p] < 0.0) {
    return 0.0;
  }
  return MG[seg + p];
}

fn sum_partial(seg: u32, t: u32, wg: u32) {
  let base = wg * (2u * WG1);
  sh[t] = masked(seg, base + t) + masked(seg, base + t + WG1);
  workgroupBarrier();
  for (var s = WG1 / 2u; s > 0u; s = s >> 1u) {
    if (t < s) {
      sh[t] = sh[t] + sh[t + s];
    }
    workgroupBarrier();
  }
  if (t == 0u) {
    CLK[C_PART + wg] = sh[0];
  }
}

@compute @workgroup_size(WG1)
fn sum_x(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  sum_partial(0u, t, wg.x);
}

@compute @workgroup_size(WG1)
fn mean_final(@builtin(local_invocation_index) t: u32) {
  var acc = 0.0;
  for (var k = t; k < prm.groups; k = k + WG1) {
    acc = acc + CLK[C_PART + k];
  }
  sh[t] = acc;
  workgroupBarrier();
  for (var s = WG1 / 2u; s > 0u; s = s >> 1u) {
    if (t < s) {
      sh[t] = sh[t] + sh[t + s];
    }
    workgroupBarrier();
  }
  if (t == 0u) {
    CLK[C_MEAN] = sh[0] / f32(max(prm.nactive, 1u));
  }
}

fn sub_mean(seg: u32, p: u32) {
  if (p < n_cells() && ACT[p] >= 0.0) {
    MG[seg + p] = MG[seg + p] - CLK[C_MEAN];
  }
}

@compute @workgroup_size(WG1)
fn sub_b(@builtin(global_invocation_id) gid: vec3u) {
  sub_mean(prm.segb, gid.x);
}

// ---------------------------------------------------------------------------------------------
// Darstellung: Geschwindigkeitsbetrag in den Zellmitten

fn vorticity_at(i: u32, j: u32) -> f32 {
  // Zellmittelpunkt-Geschwindigkeiten der Nachbarn, zentrale Differenzen (einseitig am Rand)
  let nx = prm.nx;
  let ny = prm.ny;
  let il = select(i - 1u, i, i == 0u);
  let ir = min(i + 1u, nx - 1u);
  let jb = select(j - 1u, j, j == 0u);
  let jt = min(j + 1u, ny - 1u);
  let vl = 0.5 * (V[vi(il, j)] + V[vi(il, j) + nx]);
  let vr = 0.5 * (V[vi(ir, j)] + V[vi(ir, j) + nx]);
  let ub = 0.5 * (U[ui(i, jb)] + U[ui(i, jb) + 1u]);
  let ut = 0.5 * (U[ui(i, jt)] + U[ui(i, jt) + 1u]);
  let ddx = f32(ir - il) * prm.dx;
  let ddy = f32(jt - jb) * prm.dy;
  var w = 0.0;
  if (ddx > 0.0) {
    w = w + (vr - vl) / ddx;
  }
  if (ddy > 0.0) {
    w = w - (ut - ub) / ddy;
  }
  return w;
}

/// Wirbelstärke ω = ∂v/∂x − ∂u/∂y in den Zellmitten (Darstellungsfeld, Task_15), in SPD
@compute @workgroup_size(WG2, WG2)
fn vorticity(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  if (i >= prm.nx || j >= prm.ny) {
    return;
  }
  SPD[j * prm.nx + i] = vorticity_at(i, j);
}

/// Betragsmaximum des Darstellungsfelds SPD: Teilmaxima je Arbeitsgruppe
@compute @workgroup_size(WG1)
fn fmax_partial(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let base = wg.x * (2u * WG1);
  var a = 0.0;
  var b = 0.0;
  if (base + t < n_cells()) {
    a = abs(SPD[base + t]);
  }
  if (base + t + WG1 < n_cells()) {
    b = abs(SPD[base + t + WG1]);
  }
  sh[t] = max(a, b);
  workgroupBarrier();
  for (var s = WG1 / 2u; s > 0u; s = s >> 1u) {
    if (t < s) {
      sh[t] = max(sh[t], sh[t + s]);
    }
    workgroupBarrier();
  }
  if (t == 0u) {
    CLK[C_PART + wg.x] = sh[0];
  }
}

@compute @workgroup_size(WG1)
fn fmax_final(@builtin(local_invocation_index) t: u32) {
  var acc = 0.0;
  for (var k = t; k < prm.groups; k = k + WG1) {
    acc = max(acc, CLK[C_PART + k]);
  }
  sh[t] = acc;
  workgroupBarrier();
  for (var s = WG1 / 2u; s > 0u; s = s >> 1u) {
    if (t < s) {
      sh[t] = max(sh[t], sh[t + s]);
    }
    workgroupBarrier();
  }
  if (t == 0u) {
    CLK[C_FMAX] = sh[0];
  }
}

@compute @workgroup_size(WG2, WG2)
fn speed(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  if (i >= prm.nx || j >= prm.ny) {
    return;
  }
  let w = ui(i, j);
  let s = vi(i, j);
  let uc = 0.5 * (U[w] + U[w + 1u]);
  let vc = 0.5 * (V[s] + V[s + prm.nx]);
  SPD[j * prm.nx + i] = sqrt(uc * uc + vc * vc);
}
