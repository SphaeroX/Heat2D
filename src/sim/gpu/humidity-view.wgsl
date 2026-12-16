// Feuchte-Ansichten (Task_61): je Zelle aus θ = T − T_ref und w = q − q_b die relative Feuchte (0…1), die
// Wasserbeladung (g/kg) oder den Taupunkt (K); Markierungen Tauwasser-Risiko und Übersättigung. Regeln und Formeln
// wie `humidityViewField` in src/sim/humidity-view.ts (Magnus nach Alduchov & Eskridge, src/sim/humidity.ts).

const WG2: u32 = 16u;
const NO_FLUID_BELOW: f32 = -1e29;
const VIEW_NO_FLUID: f32 = -1e30;
const VIEW_SUPERSAT: f32 = 2e29;
const VIEW_RISK: f32 = 1e30;
const MA: f32 = 17.625;
const MB: f32 = 243.04;
const MC: f32 = 610.94;
const EPS_W: f32 = 0.62198;
const KELVIN: f32 = 273.15;

struct Prm {
  nx: u32,
  ny: u32,
  /// 0 = relative Feuchte, 1 = Wasserbeladung g/kg, 2 = Taupunkt K
  mode: u32,
  _p0: u32,
  tref: f32,
  qb: f32,
  p: f32,
  _p1: f32,
}

@group(0) @binding(0) var<uniform> prm: Prm;
@group(0) @binding(1) var<storage, read> TH: array<f32>;
@group(0) @binding(2) var<storage, read> W: array<f32>;
@group(0) @binding(3) var<storage, read_write> OUT: array<f32>;

fn ps(T: f32) -> f32 {
  let t = T - KELVIN;
  return MC * exp(MA * t / (MB + t));
}

fn pv(q: f32) -> f32 {
  return q * prm.p / (EPS_W + (1.0 - EPS_W) * q);
}

fn dew(q: f32) -> f32 {
  let v = pv(q);
  if (v <= 0.0) {
    return -1e20;
  }
  let g = log(v / MC);
  return MB * g / (MA - g) + KELVIN;
}

fn risky(n: u32, td: f32) -> bool {
  return W[n] < NO_FLUID_BELOW && TH[n] + prm.tref < td;
}

@compute @workgroup_size(WG2, WG2)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  if (i >= prm.nx || j >= prm.ny) {
    return;
  }
  let k = j * prm.nx + i;
  let w = W[k];
  if (w < NO_FLUID_BELOW) {
    OUT[k] = VIEW_NO_FLUID;
    return;
  }
  let q = prm.qb + w;
  let T = TH[k] + prm.tref;
  let td = dew(q);
  var risk = false;
  if (i > 0u && risky(k - 1u, td)) { risk = true; }
  if (i + 1u < prm.nx && risky(k + 1u, td)) { risk = true; }
  if (j > 0u && risky(k - prm.nx, td)) { risk = true; }
  if (j + 1u < prm.ny && risky(k + prm.nx, td)) { risk = true; }
  let phi = pv(q) / ps(T);
  var v: f32;
  if (risk) {
    v = VIEW_RISK;
  } else if (phi > 1.0) {
    v = VIEW_SUPERSAT;
  } else if (prm.mode == 0u) {
    v = phi;
  } else if (prm.mode == 1u) {
    v = q / (1.0 - q) * 1000.0;
  } else {
    v = td;
  }
  OUT[k] = v;
}
