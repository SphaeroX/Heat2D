// Markierungs-Mittel (Task_60) und Feuchte-Mittel des Hygrometers (Task_61, Einstieg `humidity`, gebunden an den
// Feuchte-Skalar w = q − q_b): eine Arbeitsgruppe je Sensor; nur Sensoren des jeweiligen Typs schreiben
// (Σ w·c, Σ w) in ihren Platz des Anteil-Puffers, die übrigen bleiben unberührt. Formel wie `rectMean` in
// `src/sim/sensors/program.ts`; Zellen ohne Fluid tragen den Platzhalter (scalar.wgsl SENT) und zählen nicht.
// Läuft nach dem Pass der Wärmestrom-Anteile (eigene Bindungen, sensors.wgsl ist bei 8 Speicherpuffern voll).

const WG: u32 = 64u;
const KIND_MARKER: u32 = 5u;
const KIND_HYGRO: u32 = 6u;
const SENT_LIMIT: f32 = -1e29;

struct Params {
  nx: u32,
  ny: u32,
  count: u32,
  flow: u32,
  dx: f32,
  dy: f32,
  _pad1: f32,
  _pad2: f32,
}

struct SensorDesc {
  kind: u32,
  samples: u32,
  _pad0: u32,
  _pad1: u32,
  p0: vec4f,
  p1: vec4f,
}

@group(0) @binding(0) var<uniform> prm: Params;
@group(0) @binding(1) var<storage, read> sensors: array<SensorDesc>;
/// Markierungsanteil c je Zelle (j·nx + i)
@group(0) @binding(2) var<storage, read> C: array<f32>;
@group(0) @binding(3) var<storage, read_write> outv: array<vec2f>;

var<workgroup> acc: array<vec2f, WG>;

@compute @workgroup_size(WG)
fn marker(@builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_index) lid: u32) {
  rect_mean(wid.x, lid, KIND_MARKER);
}

@compute @workgroup_size(WG)
fn humidity(@builtin(workgroup_id) wid: vec3u, @builtin(local_invocation_index) lid: u32) {
  rect_mean(wid.x, lid, KIND_HYGRO);
}

fn rect_mean(k: u32, lid: u32, kind: u32) {
  // gleichförmiger Kontrollfluss für die Barrieren: Sensoren anderen Typs rechnen leer mit
  let s = sensors[min(k, max(prm.count, 1u) - 1u)];
  let mine = k < prm.count && s.kind == kind;
  var part = vec2f(0.0, 0.0);
  let x0 = max(0.0, s.p0.x);
  let y0 = max(0.0, s.p0.y);
  let x1 = min(f32(prm.nx), s.p0.z);
  let y1 = min(f32(prm.ny), s.p0.w);
  if (mine && x1 > x0 && y1 > y0) {
    let i0 = u32(floor(x0));
    let j0 = u32(floor(y0));
    let w = u32(ceil(x1)) - i0;
    let h = u32(ceil(y1)) - j0;
    for (var q = lid; q < w * h; q = q + WG) {
      let i = i0 + q % w;
      let j = j0 + q / w;
      let wx = min(f32(i + 1u), x1) - max(f32(i), x0);
      let wy = min(f32(j + 1u), y1) - max(f32(j), y0);
      let c = C[j * prm.nx + i];
      if (wx > 0.0 && wy > 0.0 && c > SENT_LIMIT) {
        let wt = wx * wy;
        part = part + vec2f(wt * c, wt);
      }
    }
  }
  acc[lid] = part;
  workgroupBarrier();
  for (var stride = WG / 2u; stride > 0u; stride = stride / 2u) {
    if (lid < stride) {
      acc[lid] = acc[lid] + acc[lid + stride];
    }
    workgroupBarrier();
  }
  if (lid == 0u && mine) {
    outv[k] = acc[0];
  }
}
