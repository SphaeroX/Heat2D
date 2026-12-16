// Render-Pass des Temperaturfelds (Task_03; seit Task_33 auch Wärmeenergie ρc_p·(T − T_ref)): Vollbild-Dreieck, Zelle nachschlagen (nächster Nachbar),
// Wert auf [tMin, tMax] normieren und Farbe aus einer 256er-LUT holen (Farbskala wählbar seit Task_10;
// gleiche Formel wie `lutIndex` in src/render/scale.ts).
// Feld-Layout wie im Löser: f32, zeilenweise j·nx + i, j = 0 ist die untere Zeile.

struct RenderParams {
  nx: u32,
  ny: u32,
  tMin: f32,
  tMax: f32,
  /// 1 = Wärmeenergie (Task_33): Wert = (Feld − shift) · scale[Zelle]
  energy: u32,
  shift: f32,
  _p0: u32,
  _p1: u32,
}

@group(0) @binding(0) var<uniform> params: RenderParams;
@group(0) @binding(1) var<storage, read> field: array<f32>;
@group(0) @binding(2) var lut: texture_2d<f32>;
/// ρc_p je Zelle (Task_33), sonst ein Element
@group(0) @binding(3) var<storage, read> scale: array<f32>;

struct VsOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> VsOut {
  // Dreieck, das den Bildschirm abdeckt; uv.y = 0 oben
  let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
  var out: VsOut;
  out.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  out.uv = vec2f(p.x, 1.0 - p.y);
  return out;
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let i = min(u32(max(in.uv.x, 0.0) * f32(params.nx)), params.nx - 1u);
  let row = min(u32(max(in.uv.y, 0.0) * f32(params.ny)), params.ny - 1u);
  let j = params.ny - 1u - row;
  var v = field[j * params.nx + i];
  // Platzhalter „kein Fluid“ (Markierung, Task_60; scalar.wgsl SENT): neutrales Grau
  if (v < -1e29) {
    return vec4f(0.55, 0.55, 0.55, 1.0);
  }
  // Feuchte-Ansichten (Task_61, humidity-view.wgsl): Tauwasser-Risiko magenta, Übersättigung weiß
  if (v > 5e29) {
    return vec4f(0.89, 0.1, 0.55, 1.0);
  }
  if (v > 1e29) {
    return vec4f(1.0, 1.0, 1.0, 1.0);
  }
  if (params.energy == 1u) {
    v = (v - params.shift) * scale[j * params.nx + i];
  }
  let t = clamp((v - params.tMin) / max(params.tMax - params.tMin, 1e-30), 0.0, 1.0);
  let idx = u32(round(t * 255.0));
  return textureLoad(lut, vec2u(idx, 0u), 0);
}
