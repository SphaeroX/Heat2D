// Kopplung Strömung ↔ Temperatur (Task_14), Aufarbeitung docs/research/Task_14-konvektion-kopplung.md.
// - force:    Kraftfeld je Knoten (Auftrieb an u-/v-Knoten je nach Schwerkraft, Task_32; Ventilatoren w κ (U − u);
//             Partikel, Task_39) → Node.force
// - faceflux: Volumenströme θ u Δy bzw. θ v Δx je MAC-Fläche
// - advect:   advektive Netto-Zufuhr A_p (W/m, MUSCL in Flussform) und Bilanzbuchung (Rand, feste Zellen)
// Indizes wie flow.wgsl (u: j·(nx+1)+i, v: j·nx+i) und heat.wgsl (Zellen j·nx+i, θ = T − T_ref).

const WG2: u32 = 16u;
const KIND_FREE: f32 = 0.0;

struct Node {
  c: vec4f,
  e: vec4f,
  theta: f32,
  kind: f32,
  fix: f32,
  force: f32,
}

struct Prm {
  nx: u32,
  ny: u32,
  /// 1 = Heun-Stufe 1 (Zustand Y₀), 0 = Stufe 2 (Y₀ + d₁)
  first: u32,
  /// 1 = Ventilatorfeld vorhanden
  fans: u32,
  dx: f32,
  dy: f32,
  /// g β, m/(s²·K)
  gbeta: f32,
  /// T_b − T_ref (Bezug des Auftriebs)
  thb: f32,
  /// ρ c_p des Fluids, J/(m³·K)
  cf: f32,
  /// Bilanzgewicht der Stufe je Sekunde (½)
  bt: f32,
  /// Schwerkraft (Task_32): mode 0 = Standard (−y, nur v-Knoten), 1 = gleichförmig (gx, gy = −gβ·d),
  /// 2 = radial (gx, gy = Zentrum in m, Ursprung linke untere Gebietsecke)
  gx: f32,
  gy: f32,
  mode: u32,
  /// Auftriebsanteil des Skalars WQ (Task_61): Auftrieb mit θ + qr·w, K je Einheit von w; 0 = keiner
  qr: f32,
  _p1: u32,
  _p2: u32,
  /// Temperatur einströmenden Fluids je Seite (Task_63) − T_ref: (West, Ost, Süd, Nord)
  thin: vec4f,
}

struct TauScale {
  tau: f32,
  _p0: f32,
  _p1: f32,
  _p2: f32,
}

@group(0) @binding(0) var<storage, read> U: array<f32>;
@group(0) @binding(1) var<storage, read> V: array<f32>;
@group(0) @binding(2) var<storage, read_write> GU: array<Node>;
@group(0) @binding(3) var<storage, read_write> GV: array<Node>;
@group(0) @binding(4) var<storage, read> CLK: array<f32>;
@group(0) @binding(5) var<storage, read> TH: array<f32>;
/// Ventilatoren je Knoten (Zielgeschwindigkeit, Gewicht) und Partikelkraft je Masse (Task_39, m/s²):
/// erst die u-, dann die v-Knoten
@group(0) @binding(6) var<storage, read> FAN: array<vec4f>;
/// Volumenströme: erst die u-, dann die v-Flächen
@group(0) @binding(7) var<storage, read_write> FL: array<f32>;
@group(0) @binding(8) var<storage, read> T0: array<f32>;
@group(0) @binding(9) var<storage, read> DP: array<f32>;
/// (1/Cap – 0 für feste Zellen, q·V, gx, gy) wie heat.wgsl
@group(0) @binding(10) var<storage, read> CELL: array<vec4f>;
@group(0) @binding(11) var<storage, read_write> ADV: array<f32>;
@group(0) @binding(12) var<storage, read_write> BND: array<vec4f>;
@group(0) @binding(13) var<storage, read_write> M0: array<f32>;
/// Skalar mit Auftriebsanteil (Task_61, Feuchte w = q − q_b); ohne: Platzhalter, prm.qr = 0
@group(0) @binding(14) var<storage, read> WQ: array<f32>;

@group(1) @binding(0) var<uniform> prm: Prm;
@group(1) @binding(1) var<uniform> ts: TauScale;

fn ui(i: u32, j: u32) -> u32 {
  return j * (prm.nx + 1u) + i;
}
fn vi(i: u32, j: u32) -> u32 {
  return j * prm.nx + i;
}
fn n_u() -> u32 {
  return (prm.nx + 1u) * prm.ny;
}

// ---------------------------------------------------------------------------------------------
// Kraftfeld: Auftrieb vor der Δt-Bestimmung (die CFL-Reduktion begrenzt Δt ≤ √(CFL·h/|a|), Befund Task_17),
// Ventilatoren danach (weiche Vorgabe mit κ = ½/Δt)

/// Abstand der Zellmitte (i, j) vom Zentrum der radialen Schwerkraft, m
fn rad(i: u32, j: u32) -> f32 {
  return length(vec2f((f32(i) + 0.5) * prm.dx - prm.gx, (f32(j) + 0.5) * prm.dy - prm.gy));
}

/// θ der Zelle k für den Auftrieb: + qr·w (Task_61); Zellen ohne Fluid (Platzhalter < −10²⁹) tragen kein w
fn thb_cell(k: u32) -> f32 {
  if (prm.qr == 0.0) {
    return TH[k];
  }
  let w = WQ[k];
  return TH[k] + select(prm.qr * w, 0.0, w < -1e29);
}

@compute @workgroup_size(WG2, WG2)
fn force_buoy(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  if (i <= prm.nx && j < prm.ny) {
    let k = ui(i, j);
    var f = 0.0;
    if (prm.mode != 0u && GU[k].kind == KIND_FREE && i > 0u && i < prm.nx) {
      let tu = 0.5 * (thb_cell(j * prm.nx + i - 1u) + thb_cell(j * prm.nx + i));
      var b = prm.gx;
      if (prm.mode == 2u) {
        b = prm.gbeta * (rad(i, j) - rad(i - 1u, j)) / prm.dx;
      }
      f = b * (tu - prm.thb);
    }
    GU[k].force = f;
  }
  if (i < prm.nx && j <= prm.ny) {
    let k = vi(i, j);
    var f = 0.0;
    if (GV[k].kind == KIND_FREE && j > 0u && j < prm.ny) {
      let tv = 0.5 * (thb_cell((j - 1u) * prm.nx + i) + thb_cell(j * prm.nx + i));
      if (prm.mode == 0u) {
        f = prm.gbeta * (tv - prm.thb);
      } else if (prm.mode == 1u) {
        f = prm.gy * (tv - prm.thb);
      } else {
        f = prm.gbeta * (rad(i, j) - rad(i, j - 1u)) / prm.dy * (tv - prm.thb);
      }
    }
    GV[k].force = f;
  }
}

@compute @workgroup_size(WG2, WG2)
fn force(@builtin(global_invocation_id) gid: vec3u) {
  if (prm.fans == 0u) {
    return;
  }
  let i = gid.x;
  let j = gid.y;
  let dt = CLK[0];
  var kappa = 0.0;
  if (dt > 0.0) {
    kappa = 0.5 / dt;
  }
  if (i <= prm.nx && j < prm.ny) {
    let k = ui(i, j);
    if (GU[k].kind == KIND_FREE) {
      let fw = FAN[k];
      var f = GU[k].force + fw.z;
      if (fw.y != 0.0) {
        f = f + fw.y * kappa * (fw.x - U[k]);
      }
      GU[k].force = f;
    }
  }
  if (i < prm.nx && j <= prm.ny) {
    let k = vi(i, j);
    if (GV[k].kind == KIND_FREE) {
      let fw = FAN[n_u() + k];
      var f = GV[k].force + fw.z;
      if (fw.y != 0.0) {
        f = f + fw.y * kappa * (fw.x - V[k]);
      }
      GV[k].force = f;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Volumenströme je Fläche (aus uⁿ⁺¹)

@compute @workgroup_size(WG2, WG2)
fn faceflux(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  if (i <= prm.nx && j < prm.ny) {
    let k = ui(i, j);
    FL[k] = GU[k].theta * U[k] * prm.dy;
  }
  if (i < prm.nx && j <= prm.ny) {
    let k = vi(i, j);
    FL[n_u() + k] = GV[k].theta * V[k] * prm.dx;
  }
}

// ---------------------------------------------------------------------------------------------
// Advektion (Flussform, MUSCL van Leer wie flow.wgsl/ref/flow.ts `muscl`)

fn th(q: u32) -> f32 {
  if (prm.first != 0u) {
    return T0[q];
  }
  return T0[q] + DP[q];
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

/// Wärmestrom durch die x-Fläche (i, j) zwischen Zelle (i−1, j) und (i, j), positiv in +x, W/m
fn hx(i: u32, j: u32) -> f32 {
  let F = FL[ui(i, j)];
  if (F == 0.0) {
    return 0.0;
  }
  let nx = prm.nx;
  let row = j * nx;
  if (i == 0u) {
    if (F > 0.0) {
      return prm.cf * F * prm.thin.x;
    }
    return prm.cf * F * th(row);
  }
  if (i == nx) {
    if (F > 0.0) {
      return prm.cf * F * th(row + nx - 1u);
    }
    return prm.cf * F * prm.thin.y;
  }
  let hl = i >= 2u;
  let hr = i + 1u < nx;
  var ll = 0.0;
  if (hl) {
    ll = th(row + i - 2u);
  }
  var rr = 0.0;
  if (hr) {
    rr = th(row + i + 1u);
  }
  return prm.cf * F * muscl(F, ll, hl, th(row + i - 1u), th(row + i), rr, hr);
}

fn hy(i: u32, j: u32) -> f32 {
  let F = FL[n_u() + vi(i, j)];
  if (F == 0.0) {
    return 0.0;
  }
  let nx = prm.nx;
  let ny = prm.ny;
  if (j == 0u) {
    if (F > 0.0) {
      return prm.cf * F * prm.thin.z;
    }
    return prm.cf * F * th(i);
  }
  if (j == ny) {
    if (F > 0.0) {
      return prm.cf * F * th((ny - 1u) * nx + i);
    }
    return prm.cf * F * prm.thin.w;
  }
  let hl = j >= 2u;
  let hr = j + 1u < ny;
  var ll = 0.0;
  if (hl) {
    ll = th((j - 2u) * nx + i);
  }
  var rr = 0.0;
  if (hr) {
    rr = th((j + 1u) * nx + i);
  }
  return prm.cf * F * muscl(F, ll, hl, th((j - 1u) * nx + i), th(j * nx + i), rr, hr);
}

fn free_cell(q: u32) -> bool {
  return CELL[q].x != 0.0;
}

@compute @workgroup_size(WG2, WG2)
fn advect(@builtin(global_invocation_id) gid: vec3u) {
  let nx = prm.nx;
  let ny = prm.ny;
  let i = gid.x;
  let j = gid.y;
  if (i >= nx || j >= ny) {
    return;
  }
  let p = j * nx + i;
  let w = hx(i, j);
  let e = hx(i + 1u, j);
  let s = hy(i, j);
  let n = hy(i, j + 1u);
  ADV[p] = (w - e) + (s - n);
  let wt = prm.bt * ts.tau;
  if (!free_cell(p)) {
    // feste Zelle: nur innere Flächen zu freien Nachbarn; Abgabe = −(Zufuhr in die feste Zelle)
    var a = 0.0;
    if (i > 0u && free_cell(p - 1u)) {
      a = a + w;
    }
    if (i + 1u < nx && free_cell(p + 1u)) {
      a = a - e;
    }
    if (j > 0u && free_cell(p - nx)) {
      a = a + s;
    }
    if (j + 1u < ny && free_cell(p + nx)) {
      a = a - n;
    }
    M0[p] = M0[p] - wt * a;
    return;
  }
  if (i == 0u) {
    BND[j].w = BND[j].w + wt * w;
  }
  if (i == nx - 1u) {
    BND[ny + j].w = BND[ny + j].w - wt * e;
  }
  if (j == 0u) {
    BND[2u * ny + i].w = BND[2u * ny + i].w + wt * s;
  }
  if (j == ny - 1u) {
    BND[2u * ny + nx + i].w = BND[2u * ny + nx + i].w - wt * n;
  }
}
