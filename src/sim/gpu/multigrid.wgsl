// Mehrgitter-vorkonditioniertes CG (MGPCG) in f32, generisch für symmetrische 5-Punkt-Operatoren
// (A x)_p = (σ·cap_p + s0_p + Σ w) x_p − Σ w x_N. Aufbau und Formeln:
// docs/research/Task_11-mehrgitter-stationaer.md, Abschnitte 2–4; f64-Orakel src/sim/ref/multigrid.ts.
//
// Speicher: `ops` = Operatoren aller Ebenen hintereinander (vec4: cap, s0, wx Ost, wy Nord; s0 < 0 =
// inaktive Zelle); `v` = alle Vektoren (CG-Segmente X, R, P, Q, B, Z der feinsten Ebene, danach je
// grober Ebene b und x); `sc` = CG-Skalare, Reduktionsergebnisse, Statistik und Teilsummen.
// Kompakter Operator (Task_70, „Diagonale vorhalten“): `cd` = Diagonale, `cs` = σ·cap + s0, `cw` = (wx, wy), gleiche
// Indizes wie `ops`, je Lösevorgang aus `ops` und σ vorbereitet (`prep`); inaktive Zellen cd = cs = −1. Glätter,
// Restriktion, Prolongation und CG-Kerne lesen nur die Teile, die sie brauchen (Glätter 12 statt 16 Byte je Zelle,
// Prolongation 4 statt 16), mit denselben f32-Werten wie vorher – bitgleich.

const WG2: u32 = 16u;
/// Workgroup der 2D-Zellkerne (Task_70 gemessen: 32 × 8 und 64 × 4 gleich schnell, 8 × 8 langsamer – 16 × 16 bleibt)
const WGX: u32 = 16u;
const WGY: u32 = 16u;
const WG1: u32 = 256u;

// Skalare in sc
const S_RZ: u32 = 0u;
const S_ALPHA: u32 = 1u;
const S_BETA: u32 = 2u;
const S_DONE: u32 = 3u;
const S_BNORM: u32 = 4u;
const S_ETA: u32 = 5u;
const S_IT: u32 = 6u;
const S_GAMMA: u32 = 7u;
const S_STATUS: u32 = 8u;
const S_ETA_TRUE: u32 = 9u;
/// f32-Darstellungsgrenze des wahren η (Energienorm)
const S_FLOOR: u32 = 10u;
/// r₀·z₀ zu Beginn (Bezug des Abbruchmaßes)
const S_RZ0: u32 = 11u;
/// wahres η darf das rekursive Kriterium um diesen Faktor verfehlen (f32-Rundung, gemessen ≤ 2)
const TRUE_FACTOR: f32 = 10.0;
/// Rundungseinheit f32 (2⁻²⁴) und Sicherheitsfaktor der Darstellungsgrenze
const EPS32: f32 = 5.9604645e-8;
const FLOOR_FACTOR: f32 = 4.0;
// Reduktionsergebnisse
const R_RZ: u32 = 16u;
const R_PQ: u32 = 17u;
const R_DX: u32 = 19u;
const R_SUMR: u32 = 20u;
const R_SINK: u32 = 21u;
const R_MAXX: u32 = 22u;
const R_BB: u32 = 23u;
// Statistik seit dem letzten Auslesen (Ampel)
const T_WORST_ETA: u32 = 24u;
const T_FAILED: u32 = 25u;
const T_MAX_DELTA: u32 = 26u;
const T_ITERATIONS: u32 = 27u;
const T_SOLVES: u32 = 28u;
/// Beginn der Teilsummen der Reduktion
const PART: u32 = 64u;

struct Lv {
  nx: u32,
  ny: u32,
  nxc: u32,
  nyc: u32,
  /// Offsets (Elemente) des Operators dieser und der gröberen Ebene in ops
  op: u32,
  opc: u32,
  /// Offsets der Vektoren b und x dieser Ebene bzw. der gröberen Ebene in v
  b: u32,
  x: u32,
  bc: u32,
  xc: u32,
  /// Farbe (Glätter), Reduktionsart bzw. Skalarschritt
  mode: u32,
  /// Elementanzahl (Reduktion) bzw. Anzahl der Teilsummen
  n: u32,
  /// Zielplatz in sc (Reduktion)
  slot: u32,
  /// 1 = Dispatch innerhalb einer CG-Iteration: nach S_DONE sofort zurück (Task_65, wirkungslos)
  skip: u32,
  /// red_final: anschließend CG-Skalarschritt smode − 1 im selben Dispatch (0 = keiner, Task_70)
  smode: u32,
  _p2: u32,
}

struct Params {
  /// Faktor vor cap (implizit 1/Δt, stationär 0)
  sigma: f32,
  /// Toleranz des Rückwärtsfehlers η
  tol: f32,
  /// Überkorrektur der groben Flächengewichte
  wscale: f32,
  _p: f32,
}

@group(0) @binding(0) var<storage, read_write> ops: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> v: array<f32>;
@group(0) @binding(2) var<storage, read_write> sc: array<f32>;
@group(0) @binding(3) var<storage, read_write> cd: array<f32>;
@group(0) @binding(4) var<storage, read_write> cs: array<f32>;
@group(0) @binding(5) var<storage, read_write> cw: array<vec2f>;

@group(1) @binding(0) var<uniform> lv: Lv;
@group(1) @binding(1) var<uniform> prm: Params;

var<workgroup> sh: array<f32, WG1>;
/// S_DONE für Kernel mit Barrieren (gleichförmig über workgroupUniformLoad gelesen)
var<workgroup> wdone: f32;

/// Dispatch in einer CG-Iteration nach Konvergenz: Ergebnis würde nicht verwendet (α = β = 0, Task_65).
fn skipped() -> bool {
  return lv.skip != 0u && sc[S_DONE] != 0.0;
}

/// wie `skipped`, gleichförmig für Kernel mit Barrieren (alle Threads rufen auf)
fn skipped_uniform(t: u32) -> bool {
  if (t == 0u) {
    wdone = sc[S_DONE];
  }
  let d = workgroupUniformLoad(&wdone);
  return lv.skip != 0u && d != 0.0;
}

fn is_active(o: vec4f) -> bool {
  return o.y >= 0.0;
}

/// Diagonale der Zeile (i, j) auf einer Ebene mit Operator ab `op`.
fn diag_at(op: u32, nx: u32, i: u32, j: u32) -> f32 {
  let p = j * nx + i;
  let o = ops[op + p];
  var d = prm.sigma * o.x + o.y + rnd(o.z) + rnd(o.w);
  if (i > 0u) {
    d = d + rnd(ops[op + p - 1u].z);
  }
  if (j > 0u) {
    d = d + rnd(ops[op + p - nx].w);
  }
  return d;
}

// Gewichte des kompakten Operators. Experiment f16 (Task_70, Schalter `f16Weights` in multigrid.ts): eine Variante
// dieses Moduls ersetzt die drei Funktionen (Gewichte als vec2<f16>, Diagonale aus den gerundeten Gewichten).
fn rnd(x: f32) -> f32 {
  return x;
}
fn wgt(k: u32) -> vec2f {
  return cw[k];
}
fn store_wgt(k: u32, a: f32, b: f32) {
  cw[k] = vec2f(a, b);
}

/// (A x)_p mit den f32-Gewichten aus `ops` (nur Variante f16: CG-Residuum und A p rechnen mit dem genauen Operator)
fn apply_ops(op: u32, x: u32, nx: u32, ny: u32, i: u32, j: u32) -> f32 {
  let p = j * nx + i;
  let o = ops[op + p];
  let xp = v[x + p];
  if (!is_active(o)) {
    return xp;
  }
  var r = (prm.sigma * o.x + o.y) * xp;
  if (i + 1u < nx) {
    r = r + o.z * (xp - v[x + p + 1u]);
  }
  if (i > 0u) {
    r = r + ops[op + p - 1u].z * (xp - v[x + p - 1u]);
  }
  if (j + 1u < ny) {
    r = r + o.w * (xp - v[x + p + nx]);
  }
  if (j > 0u) {
    r = r + ops[op + p - nx].w * (xp - v[x + p - nx]);
  }
  return r;
}

/// Σ w x_N der Zeile (i, j), x ab Offset `x` (kompakter Operator ab `op`).
fn off_sum(op: u32, x: u32, nx: u32, ny: u32, i: u32, j: u32) -> f32 {
  let p = j * nx + i;
  let o = wgt(op + p);
  var s = 0.0;
  if (i + 1u < nx) {
    s = s + o.x * v[x + p + 1u];
  }
  if (i > 0u) {
    s = s + wgt(op + p - 1u).x * v[x + p - 1u];
  }
  if (j + 1u < ny) {
    s = s + o.y * v[x + p + nx];
  }
  if (j > 0u) {
    s = s + wgt(op + p - nx).y * v[x + p - nx];
  }
  return s;
}

/// (A x)_p in Flussform (σ cap + s0) x_p + Σ w (x_p − x_N); inaktive Zeilen: Identität. Die Flussform
/// vermeidet die Auslöschung diag·x_p − Σ w x_N (Task_04, Fallstrick 2): Rundung ∝ Flussbeträge statt
/// ∝ diag·|x| – sonst läge die f32-Grenze des Residuums bei Metall (großes diag) weit über der Toleranz.
/// Liest den kompakten Operator (cs = σ cap + s0, cw).
fn apply_at(op: u32, x: u32, nx: u32, ny: u32, i: u32, j: u32) -> f32 {
  let p = j * nx + i;
  let s0 = cs[op + p];
  let xp = v[x + p];
  if (s0 < 0.0) {
    return xp;
  }
  let o = wgt(op + p);
  var r = s0 * xp;
  if (i + 1u < nx) {
    r = r + o.x * (xp - v[x + p + 1u]);
  }
  if (i > 0u) {
    r = r + wgt(op + p - 1u).x * (xp - v[x + p - 1u]);
  }
  if (j + 1u < ny) {
    r = r + o.y * (xp - v[x + p + nx]);
  }
  if (j > 0u) {
    r = r + wgt(op + p - nx).y * (xp - v[x + p - nx]);
  }
  return r;
}

/// Kompakten Operator aller Ebenen aus `ops` und σ vorbereiten (Task_70); lv.n = Elemente aller Ebenen, lv.nx/ny =
/// feinste Ebene, lv.x/lv.slot: zugleich x der feinsten Ebene nullen (Beginn eines Lösevorgangs, ersetzt `zero`),
/// wenn lv.mode = 1. Ebenenfolge wie in multigrid.ts (Seiten ⌈·/2⌉, Operator direkt hinter der feineren Ebene).
@compute @workgroup_size(WG1)
fn prep(@builtin(global_invocation_id) gid: vec3u) {
  let e = gid.x;
  if (lv.mode == 1u && e < lv.nx * lv.ny) {
    v[lv.x + e] = 0.0;
  }
  if (e >= lv.n) {
    return;
  }
  var nx = lv.nx;
  var ny = lv.ny;
  var op = 0u;
  loop {
    let m = nx * ny;
    if (e < op + m || (nx <= 1u && ny <= 1u)) {
      break;
    }
    op = op + m;
    nx = (nx + 1u) / 2u;
    ny = (ny + 1u) / 2u;
  }
  let p = e - op;
  let o = ops[e];
  store_wgt(e, o.z, o.w);
  if (!is_active(o)) {
    cd[e] = -1.0;
    cs[e] = -1.0;
    return;
  }
  cd[e] = max(diag_at(op, nx, p % nx, p / nx), 0.0);
  cs[e] = prm.sigma * o.x + o.y;
}

// ---------------------------------------------------------------------------------------------
// Hierarchie

/// Galerkin-Vergröberung über 2×2-Aggregate (Abschnitt 3.2): cap, s0 summiert, Flächen summiert·wscale.
@compute @workgroup_size(WGX, WGY)
fn coarsen(@builtin(global_invocation_id) gid: vec3u) {
  let I = gid.x;
  let J = gid.y;
  if (I >= lv.nxc || J >= lv.nyc) {
    return;
  }
  var cap = 0.0;
  var s0 = 0.0;
  var wx = 0.0;
  var wy = 0.0;
  var found = false;
  for (var b = 0u; b < 2u; b = b + 1u) {
    let j = 2u * J + b;
    if (j >= lv.ny) {
      continue;
    }
    for (var a = 0u; a < 2u; a = a + 1u) {
      let i = 2u * I + a;
      if (i >= lv.nx) {
        continue;
      }
      let o = ops[lv.op + j * lv.nx + i];
      if (!is_active(o)) {
        continue;
      }
      found = true;
      cap = cap + o.x;
      s0 = s0 + o.y;
      if (a == 1u || i == lv.nx - 1u) {
        wx = wx + o.z;
      }
      if (b == 1u || j == lv.ny - 1u) {
        wy = wy + o.w;
      }
    }
  }
  var res = vec4f(0.0, -1.0, 0.0, 0.0);
  if (found) {
    res = vec4f(cap, s0, wx * prm.wscale, wy * prm.wscale);
  }
  ops[lv.opc + J * lv.nxc + I] = res;
}

// ---------------------------------------------------------------------------------------------
// V-Zyklus

/// Halbdurchlauf Rot-Schwarz-Gauß-Seidel an der Zelle (i, j) einer Ebene, in place. `first`: erster Halbschritt
/// nach Startwert x = 0 – die Nachbarn (andere Farbe) sind 0, x wird nicht gelesen (ersetzt das Nullsetzen, Task_65).
fn rbgs_cell(op: u32, b: u32, x: u32, nx: u32, ny: u32, i: u32, j: u32, first: bool) {
  let p = j * nx + i;
  var xn = 0.0;
  // inaktiv: cd = −1; aktiv mit Diagonale 0: cd = 0 (beides x = 0 wie vorher)
  let d = cd[op + p];
  if (d > 0.0) {
    if (first) {
      xn = (v[b + p] + 0.0) / d;
    } else {
      xn = (v[b + p] + off_sum(op, x, nx, ny, i, j)) / d;
    }
  }
  v[x + p] = xn;
}

/// Spalte der Farbe lv.mode in Zeile j zum kompakten Index gx (halbe Workgroup-Zahl, Task_65)
fn color_col(gx: u32, j: u32) -> u32 {
  return 2u * gx + ((j + lv.mode) & 1u);
}

/// Halbdurchlauf Rot-Schwarz-Gauß-Seidel (Farbe lv.mode), in place; ein Thread je Zelle dieser Farbe.
@compute @workgroup_size(WGX, WGY)
fn rbgs(@builtin(global_invocation_id) gid: vec3u) {
  if (skipped()) {
    return;
  }
  let j = gid.y;
  let i = color_col(gid.x, j);
  if (i >= lv.nx || j >= lv.ny) {
    return;
  }
  rbgs_cell(lv.op, lv.b, lv.x, lv.nx, lv.ny, i, j, false);
}

/// erster Halbschritt des V-Zyklus auf einer Ebene (Startwert x = 0, Farbe lv.mode)
@compute @workgroup_size(WGX, WGY)
fn rbgs_first(@builtin(global_invocation_id) gid: vec3u) {
  if (skipped()) {
    return;
  }
  let j = gid.y;
  let i = color_col(gid.x, j);
  if (i >= lv.nx || j >= lv.ny) {
    return;
  }
  rbgs_cell(lv.op, lv.b, lv.x, lv.nx, lv.ny, i, j, true);
}

/// b_c = Pᵀ (b − A x) über das Aggregat (I, J). x_c wird nicht genullt: der erste Halbschritt der gröberen Ebene
/// liest x nicht (Task_65).
fn restrict_cell(op: u32, b: u32, x: u32, nx: u32, ny: u32, bc: u32, nxc: u32, I: u32, J: u32) {
  var s = 0.0;
  for (var bb = 0u; bb < 2u; bb = bb + 1u) {
    let j = 2u * J + bb;
    if (j >= ny) {
      continue;
    }
    for (var a = 0u; a < 2u; a = a + 1u) {
      let i = 2u * I + a;
      if (i >= nx) {
        continue;
      }
      let p = j * nx + i;
      if (cs[op + p] >= 0.0) {
        s = s + (v[b + p] - apply_at(op, x, nx, ny, i, j));
      }
    }
  }
  v[bc + J * nxc + I] = s;
}

@compute @workgroup_size(WGX, WGY)
fn restrict_res(@builtin(global_invocation_id) gid: vec3u) {
  if (skipped()) {
    return;
  }
  let I = gid.x;
  let J = gid.y;
  if (I >= lv.nxc || J >= lv.nyc) {
    return;
  }
  restrict_cell(lv.op, lv.b, lv.x, lv.nx, lv.ny, lv.bc, lv.nxc, I, J);
}

/// x += P x_c (stückweise konstant, nur aktive Zellen) an der Zelle (i, j).
fn prolong_cell(op: u32, x: u32, nx: u32, xc: u32, nxc: u32, i: u32, j: u32) {
  let p = j * nx + i;
  if (cd[op + p] >= 0.0) {
    v[x + p] = v[x + p] + v[xc + (j >> 1u) * nxc + (i >> 1u)];
  }
}

@compute @workgroup_size(WGX, WGY)
fn prolong(@builtin(global_invocation_id) gid: vec3u) {
  if (skipped()) {
    return;
  }
  let i = gid.x;
  let j = gid.y;
  if (i >= lv.nx || j >= lv.ny) {
    return;
  }
  prolong_cell(lv.op, lv.x, lv.nx, lv.xc, lv.nxc, i, j);
}

/// Höchstzahl der Grobebenen im Grobkernel (Seiten ≤ 32: 32, 16, 8, 4, 2, 1)
const MAX_COARSE: u32 = 8u;

/// Halbschritt einer Farbe auf einer Grobebene im Grobkernel: Thread t rechnet die Zellen t, t + 256, …
fn coarse_half(op: u32, b: u32, x: u32, nx: u32, ny: u32, t: u32, color: u32, first: bool) {
  for (var c = t; c < nx * ny; c = c + WG1) {
    let i = c % nx;
    let j = c / nx;
    if (((i + j) & 1u) == color) {
      rbgs_cell(op, b, x, nx, ny, i, j, first);
    }
  }
}

/// V-Zyklus aller Ebenen ab lv (Seiten ≤ COARSE in multigrid.ts) in einer Workgroup 16 × 16 (Task_65): dieselben
/// Halbschritte, Restriktionen und Prolongationen in derselben Reihenfolge wie die Einzelkernel, getrennt durch
/// storageBarrier(). lv.n = Glättungsdurchläufe je Seite. Ebenenfolge wie in multigrid.ts: Seiten ⌈·/2⌉,
/// Operator direkt hinter der feineren Ebene, b_c = x + m, x_c = b_c + m_c.
@compute @workgroup_size(WG2, WG2)
fn coarse_vcycle(@builtin(local_invocation_index) t: u32) {
  if (skipped_uniform(t)) {
    return;
  }
  var lnx: array<u32, MAX_COARSE>;
  var lny: array<u32, MAX_COARSE>;
  var lop: array<u32, MAX_COARSE>;
  var lb: array<u32, MAX_COARSE>;
  var lx: array<u32, MAX_COARSE>;
  var cnt = 0u;
  var cnx = lv.nx;
  var cny = lv.ny;
  var cop = lv.op;
  var cb = lv.b;
  var cx = lv.x;
  loop {
    lnx[cnt] = cnx;
    lny[cnt] = cny;
    lop[cnt] = cop;
    lb[cnt] = cb;
    lx[cnt] = cx;
    cnt = cnt + 1u;
    if ((cnx <= 1u && cny <= 1u) || cnt >= MAX_COARSE) {
      break;
    }
    let m = cnx * cny;
    cop = cop + m;
    cb = cx + m;
    cnx = (cnx + 1u) / 2u;
    cny = (cny + 1u) / 2u;
    cx = cb + cnx * cny;
  }
  let sweeps = lv.n;
  // abwärts: Vorglättung (erster Halbschritt ohne Lesen von x), Restriktion
  for (var l = 0u; l < cnt; l = l + 1u) {
    // erster Durchlauf getrennt: `first` als Konstante je Aufrufstelle (FXC scheitert an einem Laufzeitwert hier)
    coarse_half(lop[l], lb[l], lx[l], lnx[l], lny[l], t, 0u, true);
    storageBarrier();
    coarse_half(lop[l], lb[l], lx[l], lnx[l], lny[l], t, 1u, false);
    storageBarrier();
    for (var k = 1u; k < sweeps; k = k + 1u) {
      coarse_half(lop[l], lb[l], lx[l], lnx[l], lny[l], t, 0u, false);
      storageBarrier();
      coarse_half(lop[l], lb[l], lx[l], lnx[l], lny[l], t, 1u, false);
      storageBarrier();
    }
    if (l + 1u < cnt) {
      let ncx = lnx[l + 1u];
      for (var c = t; c < ncx * lny[l + 1u]; c = c + WG1) {
        restrict_cell(lop[l], lb[l], lx[l], lnx[l], lny[l], lb[l + 1u], ncx, c % ncx, c / ncx);
      }
      storageBarrier();
    }
  }
  // aufwärts: Prolongation, Nachglättung (Farben umgekehrt)
  for (var u = cnt; u > 0u; u = u - 1u) {
    let l = u - 1u;
    if (l + 1u < cnt) {
      let nxl = lnx[l];
      for (var c = t; c < nxl * lny[l]; c = c + WG1) {
        prolong_cell(lop[l], lx[l], nxl, lx[l + 1u], lnx[l + 1u], c % nxl, c / nxl);
      }
      storageBarrier();
    }
    for (var k = 0u; k < sweeps; k = k + 1u) {
      coarse_half(lop[l], lb[l], lx[l], lnx[l], lny[l], t, 1u, false);
      storageBarrier();
      coarse_half(lop[l], lb[l], lx[l], lnx[l], lny[l], t, 0u, false);
      storageBarrier();
    }
  }
}

// ---------------------------------------------------------------------------------------------
// CG auf der feinsten Ebene (Segmente: X 0, R n, P 2n, Q 3n, B 4n, Z 5n; Operator ab 0)

/// q_k = (A p)_k, Rückgabe p_k·q_k (0 außerhalb)
fn apply_pq(k: u32, n: u32) -> f32 {
  if (k >= n) {
    return 0.0;
  }
  let q = apply_at(0u, 2u * n, lv.nx, lv.ny, k % lv.nx, k / lv.nx);
  v[3u * n + k] = q;
  return v[2u * n + k] * q;
}

/// q = A p und zugleich die Teilsummen von p·q (Task_70): eine Workgroup rechnet die 512 Elemente, deren Teilsumme
/// sie bildet – dieselbe Summationsreihenfolge wie `red_partial` (bitgleich), ohne p und q erneut zu lesen.
@compute @workgroup_size(WG1)
fn cg_apply_pq(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  if (skipped_uniform(t)) {
    return;
  }
  let n = lv.nx * lv.ny;
  let base = wg.x * (2u * WG1);
  sh[t] = apply_pq(base + t, n) + apply_pq(base + t + WG1, n);
  workgroupBarrier();
  for (var s = WG1 / 2u; s > 0u; s = s >> 1u) {
    if (t < s) {
      sh[t] = sh[t] + sh[t + s];
    }
    workgroupBarrier();
  }
  if (t == 0u) {
    sc[PART + wg.x] = sh[0];
  }
}

/// r = b − A x (inaktive Zellen 0)
@compute @workgroup_size(WGX, WGY)
fn cg_residual(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  if (i >= lv.nx || j >= lv.ny) {
    return;
  }
  let n = lv.nx * lv.ny;
  let p = j * lv.nx + i;
  var r = 0.0;
  if (cs[p] >= 0.0) {
    r = v[4u * n + p] - apply_at(0u, 0u, lv.nx, lv.ny, i, j);
  }
  v[n + p] = r;
}

/// x += α p, r −= α q
@compute @workgroup_size(WG1)
fn cg_xr(@builtin(global_invocation_id) gid: vec3u) {
  if (skipped()) {
    return;
  }
  let n = lv.n;
  let p = gid.x;
  if (p >= n) {
    return;
  }
  let a = sc[S_ALPHA];
  v[p] = v[p] + a * v[2u * n + p];
  v[n + p] = v[n + p] - a * v[3u * n + p];
}

/// p = z + β p
@compute @workgroup_size(WG1)
fn cg_p(@builtin(global_invocation_id) gid: vec3u) {
  if (skipped()) {
    return;
  }
  let n = lv.n;
  let p = gid.x;
  if (p >= n) {
    return;
  }
  v[2u * n + p] = v[5u * n + p] + sc[S_BETA] * v[2u * n + p];
}

/// Deflation entlang der Konstanten: x += γ, r −= γ·(σ cap + s0) auf aktiven Zellen (Abschnitt 3.4).
@compute @workgroup_size(WG1)
fn cg_deflate(@builtin(global_invocation_id) gid: vec3u) {
  let n = lv.n;
  let p = gid.x;
  if (p >= n) {
    return;
  }
  let s0 = cs[p];
  if (s0 < 0.0) {
    return;
  }
  let g = sc[S_GAMMA];
  v[p] = v[p] + g;
  v[n + p] = v[n + p] - g * s0;
}

// ---------------------------------------------------------------------------------------------
// Reduktionen: Teilsummen je Workgroup (512 Elemente) nach sc[PART + wg], dann eine Workgroup

fn red_load(k: u32) -> f32 {
  if (k >= lv.n) {
    return 0.0; // neutral für Summe und Maximum von Beträgen
  }
  switch lv.mode {
    case 0u: {
      return v[lv.b + k] * v[lv.x + k];
    }
    case 1u: {
      // diag_p·x_p²: Energie der f32-Rundung von x (Darstellungsgrenze des wahren η, Abschnitt 4.2)
      let d = cd[k];
      if (d < 0.0) {
        return 0.0;
      }
      let xp = v[lv.x + k];
      return d * xp * xp;
    }
    case 2u: {
      return abs(v[lv.x + k]);
    }
    case 3u: {
      return v[lv.x + k];
    }
    default: {
      // Senke σ cap + s0 aktiver Zellen
      let s0 = cs[k];
      if (s0 < 0.0) {
        return 0.0;
      }
      return s0;
    }
  }
}

fn combine(a: f32, b: f32) -> f32 {
  if (lv.mode == 2u) {
    return max(a, b);
  }
  return a + b;
}

@compute @workgroup_size(WG1)
fn red_partial(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  if (skipped_uniform(t)) {
    return;
  }
  let base = wg.x * (2u * WG1);
  sh[t] = combine(red_load(base + t), red_load(base + t + WG1));
  workgroupBarrier();
  for (var s = WG1 / 2u; s > 0u; s = s >> 1u) {
    if (t < s) {
      sh[t] = combine(sh[t], sh[t + s]);
    }
    workgroupBarrier();
  }
  if (t == 0u) {
    sc[PART + wg.x] = sh[0];
  }
}

/// Eine Workgroup reduziert lv.n Teilsummen nach sc[lv.slot]; lv.smode > 0: danach CG-Skalarschritt lv.smode − 1
/// (Task_70: spart den Dispatch von `scalars`; nach Konvergenz in einer CG-Iteration entfällt nur die Reduktion –
/// der Skalarschritt läuft wie vorher und liest dann den alten Wert, den er nicht verwendet).
@compute @workgroup_size(WG1)
fn red_final(@builtin(local_invocation_index) t: u32) {
  let skip = skipped_uniform(t);
  if (!skip) {
    var acc = 0.0;
    for (var k = t; k < lv.n; k = k + WG1) {
      acc = combine(acc, sc[PART + k]);
    }
    sh[t] = acc;
    workgroupBarrier();
    for (var s = WG1 / 2u; s > 0u; s = s >> 1u) {
      if (t < s) {
        sh[t] = combine(sh[t], sh[t + s]);
      }
      workgroupBarrier();
    }
    if (t == 0u) {
      sc[lv.slot] = sh[0];
    }
  }
  if (t == 0u && lv.smode != 0u) {
    scalar_step(lv.smode - 1u);
  }
}

// ---------------------------------------------------------------------------------------------
// CG-Skalare (ein Thread), Schritt lv.mode

@compute @workgroup_size(1)
fn scalars() {
  scalar_step(lv.mode);
}

fn scalar_step(mode: u32) {
  switch mode {
    case 0u: {
      // Beginn: ‖b‖, r₀·z₀ (Bezug des Abbruchmaßes), β = 0
      sc[S_BNORM] = sqrt(max(sc[R_BB], 0.0));
      let rz = max(sc[R_RZ], 0.0);
      sc[S_RZ] = rz;
      sc[S_RZ0] = rz;
      sc[S_BETA] = 0.0;
      sc[S_ALPHA] = 0.0;
      sc[S_IT] = 0.0;
      sc[S_STATUS] = 0.0;
      sc[S_ETA_TRUE] = 0.0;
      if (rz > 0.0) {
        sc[S_DONE] = 0.0;
        sc[S_ETA] = 1.0;
      } else {
        sc[S_DONE] = 1.0;
        sc[S_ETA] = 0.0;
      }
    }
    case 1u: {
      // α = r·z / p·q
      let pq = sc[R_PQ];
      if (sc[S_DONE] != 0.0 || !(pq > 0.0)) {
        sc[S_ALPHA] = 0.0;
        sc[S_DONE] = 1.0;
      } else {
        sc[S_ALPHA] = sc[S_RZ] / pq;
      }
    }
    case 3u: {
      // Abbruchprüfung η = √(r·z / r₀·z₀) (≈ relativer Fehler in der Energienorm, Abschnitt 3.4), dann β
      if (sc[S_DONE] == 0.0) {
        sc[S_IT] = sc[S_IT] + 1.0;
        sc[T_ITERATIONS] = sc[T_ITERATIONS] + 1.0;
        let rz = max(sc[R_RZ], 0.0);
        let eta = sqrt(rz / sc[S_RZ0]);
        sc[S_ETA] = eta;
        if (eta <= prm.tol || !(sc[S_RZ] > 0.0)) {
          sc[S_DONE] = 1.0;
          sc[S_BETA] = 0.0;
        } else {
          sc[S_BETA] = rz / sc[S_RZ];
          sc[S_RZ] = rz;
        }
      } else {
        sc[S_BETA] = 0.0;
      }
    }
    case 4u: {
      // wahres Residuum r = b − A x mit z = B r: η wahr = √(r·z / r₀·z₀); Status 1 = konvergiert
      // (η wahr ≤ max(10·tol, f32-Grenze 4ε√(Σ diag x² / r₀·z₀))), 2 = nicht (Neustart möglich).
      // Aufarbeitung Task_11, 4.2.
      var eta = 0.0;
      if (sc[S_RZ0] > 0.0) {
        eta = sqrt(max(sc[R_RZ], 0.0) / sc[S_RZ0]);
      }
      sc[S_ETA_TRUE] = eta;
      var fl = 0.0;
      if (sc[S_RZ0] > 0.0) {
        fl = FLOOR_FACTOR * EPS32 * sqrt(max(sc[R_DX], 0.0) / sc[S_RZ0]);
      }
      sc[S_FLOOR] = fl;
      if (eta <= max(TRUE_FACTOR * prm.tol, fl)) {
        sc[S_STATUS] = 1.0;
      } else {
        sc[S_STATUS] = 2.0;
        sc[S_DONE] = 0.0;
      }
    }
    case 5u: {
      // Deflation γ = Σr / Σ Senke
      let s = sc[R_SINK];
      if (s > 0.0) {
        sc[S_GAMMA] = sc[R_SUMR] / s;
      } else {
        sc[S_GAMMA] = 0.0;
      }
    }
    case 6u: {
      // Neustart mit dem wahren Residuum (z und r·z aus encodeFinish): p = z
      sc[S_RZ] = max(sc[R_RZ], 0.0);
      sc[S_BETA] = 0.0;
      sc[S_ALPHA] = 0.0;
      sc[S_DONE] = 0.0;
    }
    default: {
      // Abschluss eines Lösevorgangs: Statistik für die Ampel
      sc[T_WORST_ETA] = max(sc[T_WORST_ETA], sc[S_ETA_TRUE]);
      if (sc[S_STATUS] != 1.0) {
        sc[T_FAILED] = sc[T_FAILED] + 1.0;
      }
      sc[T_MAX_DELTA] = max(sc[T_MAX_DELTA], sc[R_MAXX]);
      sc[T_SOLVES] = sc[T_SOLVES] + 1.0;
    }
  }
}
