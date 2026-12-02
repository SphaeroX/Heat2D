// Platzhalter-Diffusionskernel (Task_03): expliziter 5-Punkt-Stern in Flussform,
// adiabate Ränder (fehlender Nachbar = kein Fluss). Der physikalische Löser folgt in Task_05.
// Feld: f32, Differenzform T − T_ref, zeilenweise (Index j·nx + i), Ping-Pong zwischen zwei Buffern.

const WG_X: u32 = 16u;
const WG_Y: u32 = 16u;

struct Params {
  nx: u32,
  ny: u32,
  /// α = D·Δt/Δx² (dimensionslos, ≤ 1/4 für Stabilität)
  alpha: f32,
  _pad: f32,
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> src: array<f32>;
@group(0) @binding(2) var<storage, read_write> dst: array<f32>;

@compute @workgroup_size(WG_X, WG_Y)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let nx = params.nx;
  let ny = params.ny;
  if (gid.x >= nx || gid.y >= ny) {
    return;
  }
  let i = gid.x;
  let j = gid.y;
  let k = j * nx + i;
  let c = src[k];
  // Randzellen: Nachbar = eigene Zelle → Differenz 0 (Nullfluss).
  let w = src[select(k - 1u, k, i == 0u)];
  let e = src[select(k + 1u, k, i + 1u == nx)];
  let s = src[select(k - nx, k, j == 0u)];
  let n = src[select(k + nx, k, j + 1u == ny)];
  // Paarweise, kommutative Summen: gespiegelte Zellen rechnen bitgleich (keine Richtungsasymmetrie).
  let flux = ((w - c) + (e - c)) + ((s - c) + (n - c));
  dst[k] = c + params.alpha * flux;
}
