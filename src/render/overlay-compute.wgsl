// Feld-Overlays, Rechenteil (Task_10). Vor diesem Modul wird `src/sim/gpu/face-flux.wgsl` eingefügt
// (Flächenflüsse qx_at/qy_at wie die Wärmestromsensoren, gegen analytische Flüsse geprüft).
// - `minmax`: Minimum/Maximum von θ = T − T_ref über alle Zellen (für automatische Skalengrenzen);
//   Arbeitsgruppen-Reduktion, dann atomicMin/atomicMax auf ordnungserhaltenden u32-Schlüsseln.
// - `arrows`: Wärmestromvektor q = (q_x, q_y) in W/m² an den Pfeilorten ((a + ½)·s, (b + ½)·s) in
//   Zellkoordinaten (nur der sichtbare Ausschnitt a0…a0+na, b0…b0+nb); größter Betrag per atomicMax.
// Zustand zeilenweise j·nx + i, j = 0 unten.

const WG: u32 = 256u;

struct Params {
  nx: u32,
  ny: u32,
  cells: u32,
  spacing: u32,
  dx: f32,
  dy: f32,
  _p0: f32,
  _p1: f32,
  a0: u32,
  b0: u32,
  na: u32,
  nb: u32,
}

@group(0) @binding(0) var<uniform> prm: Params;
@group(0) @binding(1) var<storage, read> cell: array<vec4f>;
@group(0) @binding(2) var<storage, read> bnd: array<vec4f>;
@group(0) @binding(3) var<storage, read> theta: array<f32>;
@group(0) @binding(4) var<storage, read> lo: array<f32>;
/// je Pfeil (x, y in Zellen, q_x, q_y in W/m²)
@group(0) @binding(5) var<storage, read_write> arrows: array<vec4f>;
/// [Schlüssel Minimum, Schlüssel Maximum, Bits des größten |q|, frei]
@group(0) @binding(6) var<storage, read_write> stats: array<atomic<u32>, 4>;

var<workgroup> wmin: array<u32, WG>;
var<workgroup> wmax: array<u32, WG>;

/// ordnungserhaltender Schlüssel einer f32-Zahl (negativ: alle Bits kippen, sonst Vorzeichenbit setzen)
fn key(v: f32) -> u32 {
  let b = bitcast<u32>(v);
  if ((b & 0x80000000u) != 0u) {
    return ~b;
  }
  return b | 0x80000000u;
}

@compute @workgroup_size(WG)
fn minmax(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_index) lid: u32,
  @builtin(num_workgroups) nwg: vec3u,
) {
  var kmin = 0xFFFFFFFFu;
  var kmax = 0u;
  let stride = nwg.x * WG;
  for (var p = gid.x; p < prm.cells; p = p + stride) {
    let k = key(theta[p] + lo[p]);
    kmin = min(kmin, k);
    kmax = max(kmax, k);
  }
  wmin[lid] = kmin;
  wmax[lid] = kmax;
  workgroupBarrier();
  for (var s = WG / 2u; s > 0u; s = s / 2u) {
    if (lid < s) {
      wmin[lid] = min(wmin[lid], wmin[lid + s]);
      wmax[lid] = max(wmax[lid], wmax[lid + s]);
    }
    workgroupBarrier();
  }
  if (lid == 0u) {
    atomicMin(&stats[0], wmin[0]);
    atomicMax(&stats[1], wmax[0]);
  }
}

@compute @workgroup_size(64)
fn arrows_main(@builtin(global_invocation_id) gid: vec3u) {
  let k = gid.x;
  if (k >= prm.na * prm.nb) {
    return;
  }
  let a = prm.a0 + k % prm.na;
  let b = prm.b0 + k / prm.na;
  let s = f32(prm.spacing);
  let x = (f32(a) + 0.5) * s;
  let y = (f32(b) + 0.5) * s;
  var q = vec2f(0.0, 0.0);
  if (x < f32(prm.nx) && y < f32(prm.ny)) {
    q = vec2f(qx_at(x, y), qy_at(x, y));
  }
  arrows[k] = vec4f(x, y, q.x, q.y);
  atomicMax(&stats[2], bitcast<u32>(length(q)));
}
