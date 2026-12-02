// Paarweise Pyramiden-Reduktion (Summe) in f32: je Workgroup 512 Elemente → 1 Teilsumme.
// docs/research/Task_05-gpu-waermeleitung-rkl2.md, Abschnitt 4.3.
// Modus 0: a[k]; Modus 1: v[k].w (Randakkumulatoren); Modus 2: (a[k] + b[k]) / v[k].x (Energie
// (hi + lo)·Cap, v = Zellkoeffizienten mit x = 1/Cap; feste Zellen haben x = 0 und zählen nicht);
// Modus 3: a[k] nur, wo v[k].x = 0 (Akkumulator der festen Zellen).

const WG: u32 = 256u;

struct Params {
  n: u32,
  offset: u32,
  mode: u32,
  dst: u32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> a: array<f32>;
@group(0) @binding(2) var<storage, read> v: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> out: array<f32>;
@group(0) @binding(4) var<storage, read> b: array<f32>;

var<workgroup> sh: array<f32, WG>;

fn load(i: u32) -> f32 {
  if (i >= params.n) {
    return 0.0;
  }
  let k = i + params.offset;
  if (params.mode == 0u) {
    return a[k];
  }
  if (params.mode == 1u) {
    return v[k].w;
  }
  let inv = v[k].x;
  if (params.mode == 3u) {
    return select(0.0, a[k], inv == 0.0);
  }
  if (inv == 0.0) {
    return 0.0;
  }
  return (a[k] + b[k]) / inv;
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
    out[params.dst + wg.x] = sh[0];
  }
}
