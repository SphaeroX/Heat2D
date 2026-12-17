// Wärmeleitung: eine Stufe eines RKL2-Superschritts bzw. ein expliziter Schritt (= erste und letzte
// Stufe mit μ̃τ = Δt). Schema: docs/research/Task_04-referenzloeser-waermeleitung.md, Abschnitt 3;
// Stufen in Zuwachsform: docs/research/Task_05-gpu-waermeleitung-rkl2.md, Abschnitte 2–4.
// Zustand θ = T − T_ref in f32, zeilenweise j·nx + i, j = 0 unten, ohne Halo.

/// Workgroup des Stufenkerns, gleich STAGE_WGX × STAGE_WGY in heat-solver.ts (Task_70: 64 × 4 schneller als 16 × 16)
const WG_X: u32 = 64u;
const WG_Y: u32 = 4u;
const MODE_FIRST: u32 = 1u;
const MODE_LAST: u32 = 2u;
/// Kopplung (Task_14): dp2 trägt die advektive Netto-Zufuhr A_p (W/m) statt Y_{j−2}; ν wird nicht benutzt
const MODE_ADV: u32 = 4u;

struct Stage {
  nx: u32,
  ny: u32,
  mode: u32,
  /// 1 = Strahlungsquellen aktiv (Task_16): je Zelle ein Eintrag in bnd hinter den Randflächen
  rad: u32,
  /// μ_j, ν_j (ν = 0 für j = 2, weil d_0 = 0)
  mu: f32,
  nu: f32,
  /// μ̃_j·τ, γ̃_j·τ in s
  mt: f32,
  gt: f32,
  /// β_{j−1}·τ in s: Gewicht der Bilanzakkumulation dieser Stufe
  bt: f32,
  /// immer 1.0: undurchsichtiger Faktor, damit der Shader-Compiler TwoSum nicht wegoptimiert
  one: f32,
  /// 1 = Wärmeverlust in die Tiefe aktiv (Task_36): je Zelle ein Eintrag in bnd hinter den Strahlungsquellen
  depth: u32,
  _pad3: f32,
}

/// (1/Cap in m·K/J – 0 für feste Zellen, Quelle q·V in W/m, Leitwert Ostfläche, Leitwert Nordfläche in W/(m·K))
@group(0) @binding(0) var<storage, read> cell: array<vec4f>;
/// je Randfläche (A, Tb − T_ref, B, Akkumulator J/m); West [0, ny), Ost [ny, 2ny), Süd [2ny, 2ny+nx), Nord;
/// danach je Zelle die linearisierte Strahlungsquelle im selben Format (Task_16, Index 2(nx+ny) + p),
/// danach je Zelle der Wärmeverlust in die Tiefe (A = h_V·V, T_∞ − T_ref, 0, Akkumulator; Task_36,
/// Index 2(nx+ny) + nx·ny + p)
@group(0) @binding(1) var<storage, read_write> bnd: array<vec4f>;

@group(1) @binding(0) var<storage, read> t0: array<f32>;
@group(1) @binding(1) var<storage, read> dp: array<f32>;
@group(1) @binding(2) var<storage, read> dp2: array<f32>;
/// freie Zellen: M(Y_0); feste Zellen: Akkumulator Wärmestrom in freie Nachbarn, J/m (m0 wird dort nie gebraucht)
@group(1) @binding(3) var<storage, read_write> m0: array<f32>;
@group(1) @binding(4) var<storage, read_write> dst: array<f32>;
/// Kompensationsterm des Zustands (θ = hi + lo), in place: nur die eigene Zelle liest/schreibt ihn
@group(1) @binding(5) var<storage, read_write> lo: array<f32>;

@group(2) @binding(0) var<uniform> st: Stage;

/// Faktor auf μ̃τ, γ̃τ, βτ: 1 im Normalbetrieb; in der Kopplung (Task_14) der Strömungsschritt Δt aus der
/// GPU-Uhr (Kopie in diesen Puffer), die Stufenwerte sind dann je Sekunde angegeben.
struct TauScale {
  tau: f32,
  _p0: f32,
  _p1: f32,
  _p2: f32,
}
@group(2) @binding(1) var<uniform> ts: TauScale;

/// Fehlerfreie Summe (Knuth TwoSum): a + b = s + e exakt. Ohne den Faktor st.one (= 1, zur Laufzeit
/// unbekannt) vereinfacht FXC (s − a) zu b und der Fehlerterm wird immer 0 (gemessen, Task_05).
fn two_sum(a: f32, b: f32) -> vec2f {
  let s = (a + b) * st.one;
  let bb = s - a;
  let e = (a - (s - bb)) + (b - bb);
  return vec2f(s, e);
}

/// θ_q − θ_p des Stufenzustands Y = Y_0 + d (erste Stufe: d = 0), Differenzen getrennt gebildet.
fn dif(q: u32, p: u32, first: bool) -> f32 {
  if (first) {
    return t0[q] - t0[p];
  }
  return (t0[q] - t0[p]) + (dp[q] - dp[p]);
}

/// Eintretende Leistung einer Randfläche Q_b = A (Tb − θ_p) + B, W/m; addiert β τ Q_b in den Akkumulator.
fn boundary(f: u32, p: u32, first: bool) -> f32 {
  let b = bnd[f];
  var d = 0.0;
  if (!first) {
    d = dp[p];
  }
  let q = b.x * ((b.y - t0[p]) - d) + b.z;
  bnd[f].w = b.w + (st.bt * ts.tau) * q;
  return q;
}

@compute @workgroup_size(WG_X, WG_Y)
fn stage(@builtin(global_invocation_id) gid: vec3u) {
  let nx = st.nx;
  let ny = st.ny;
  if (gid.x >= nx || gid.y >= ny) {
    return;
  }
  let i = gid.x;
  let j = gid.y;
  let p = j * nx + i;
  let first = (st.mode & MODE_FIRST) != 0u;
  let last = (st.mode & MODE_LAST) != 0u;
  let c = cell[p];

  if (c.x == 0.0) {
    // feste Zelle: bleibt auf Y_0 (d = 0); Wärmestrom in freie Nachbarn für die Bilanz
    var f = 0.0;
    if (i > 0u) {
      let w = cell[p - 1u];
      if (w.x != 0.0) {
        f = f + w.z * dif(p, p - 1u, first);
      }
    }
    if (i + 1u < nx) {
      if (cell[p + 1u].x != 0.0) {
        f = f + c.z * dif(p, p + 1u, first);
      }
    }
    if (j > 0u) {
      let s = cell[p - nx];
      if (s.x != 0.0) {
        f = f + s.w * dif(p, p - nx, first);
      }
    }
    if (j + 1u < ny) {
      if (cell[p + nx].x != 0.0) {
        f = f + c.w * dif(p, p + nx, first);
      }
    }
    m0[p] = m0[p] + (st.bt * ts.tau) * f;
    if (last) {
      dst[p] = t0[p];
      lo[p] = 0.0;
    } else {
      dst[p] = 0.0;
    }
    return;
  }

  // Netto-Wärmezufuhr R_p, Reihenfolge Quelle, West, Ost, Süd, Nord (wie operator.ts)
  var r = c.y;
  if (i > 0u) {
    r = r + cell[p - 1u].z * dif(p - 1u, p, first);
  } else {
    r = r + boundary(j, p, first);
  }
  if (i + 1u < nx) {
    r = r + c.z * dif(p + 1u, p, first);
  } else {
    r = r + boundary(ny + j, p, first);
  }
  if (j > 0u) {
    r = r + cell[p - nx].w * dif(p - nx, p, first);
  } else {
    r = r + boundary(2u * ny + i, p, first);
  }
  if (j + 1u < ny) {
    r = r + c.w * dif(p + nx, p, first);
  } else {
    r = r + boundary(2u * ny + nx + i, p, first);
  }
  // Strahlung (Task_16): Q = A (Tb − θ) + B, nach den Flächen (wie operator.ts)
  if (st.rad != 0u) {
    r = r + boundary(2u * (nx + ny) + p, p, first);
  }
  // Wärmeverlust in die Tiefe (Task_36), zuletzt (wie operator.ts)
  if (st.depth != 0u) {
    r = r + boundary(2u * (nx + ny) + nx * ny + p, p, first);
  }
  let adv = (st.mode & MODE_ADV) != 0u;
  if (adv) {
    r = r + dp2[p];
  }
  let m = r * c.x;
  let mt = st.mt * ts.tau;

  var d: f32;
  if (first) {
    if (!last) {
      m0[p] = m; // nur RKL2 braucht M(Y_0) in späteren Stufen
    }
    d = mt * m;
  } else if (adv) {
    d = st.mu * dp[p] + mt * m;
  } else {
    d = st.mu * dp[p] + st.nu * dp2[p] + mt * m + (st.gt * ts.tau) * m0[p];
  }
  if (last) {
    // θⁿ⁺¹ = (hi + lo) + d mit Übertrag des Rundungsfehlers in lo (Aufarbeitung 3.1)
    let r2 = two_sum(t0[p], d + lo[p]);
    dst[p] = r2.x;
    lo[p] = r2.y;
  } else {
    dst[p] = d;
  }
}

/// Setzt die Bilanzakkumulatoren (bnd.w, m0 fester Zellen) nach dem Auslesen auf 0.
@compute @workgroup_size(256)
fn clear_acc(@builtin(global_invocation_id) gid: vec3u) {
  let k = gid.x;
  if (k < arrayLength(&m0)) {
    if (cell[k].x == 0.0) {
      m0[k] = 0.0;
    }
  }
  if (k < arrayLength(&bnd)) {
    bnd[k].w = 0.0;
  }
}
