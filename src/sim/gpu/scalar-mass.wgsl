// Menge eines Skalars (Task_66, Wasserbilanz): Teilsumme Σ ε·w je 512 Zellen in f32 (paarweise, wie reduce.wgsl);
// die Endsumme der Teilsummen rechnet die CPU in f64 (GpuScalars.massGpu). Zellen ohne Fluid (ε = 0, Platzhalter
// −10³⁰) zählen nicht.

const WG: u32 = 256u;

struct Prm {
  n: u32,
  _p0: u32,
  _p1: u32,
  _p2: u32,
}

@group(0) @binding(0) var<uniform> prm: Prm;
@group(0) @binding(1) var<storage, read> EPS: array<f32>;
@group(0) @binding(2) var<storage, read> W: array<f32>;
@group(0) @binding(3) var<storage, read_write> OUT: array<f32>;

var<workgroup> sh: array<f32, WG>;

fn load(i: u32) -> f32 {
  if (i >= prm.n) {
    return 0.0;
  }
  let e = EPS[i];
  if (e <= 0.0) {
    return 0.0;
  }
  return e * W[i];
}

@compute @workgroup_size(WG)
fn main(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  let base = wg.x * (2u * WG);
  sh[t] = load(base + t) + load(base + t + WG);
  workgroupBarrier();
  for (var s = WG / 2u; s > 0u; s = s >> 1u) {
    if (t < s) {
      sh[t] = sh[t] + sh[t + s];
    }
    workgroupBarrier();
  }
  if (t == 0u) {
    OUT[wg.x] = sh[0];
  }
}
