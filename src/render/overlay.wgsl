// Feld-Overlays, Zeichenteil (Task_10): Isothermen (Vollbild-Pass) und Wärmestrompfeile (instanziert)
// in Bildschirmauflösung über dem Feld. Achromatisch wie alle Feld-Overlays (docs/design.md): weißer
// Kern über schwarzem Halo; Kantenglättung über Abstandsfelder in Gerätepixeln, daher gleichmäßige
// Linienstärke bei jedem Zoom. Ausgabe vormultipliziert (Canvas alphaMode "premultiplied").
// Isothermen: Niveau, wo (T − offset)/Δ ganzzahlig ist; T bilinear aus den Zellmittelpunkten
// (exakt für lineare Felder), Abstand zur Linie = |f − round(f)| / |∇f| in Pixeln.
// Pfeillänge: linear L = Lmax·|q|/q_ref oder logarithmisch L = Lmax·(1 + log10(|q|/q_ref)/D),
// geklemmt auf [0, Lmax] – gleiche Formel wie `arrowLength` in src/render/scale.ts.

struct R {
  /// Feldrechteck im Ziel: x0, y0, Breite, Höhe (Gerätepixel, y nach unten)
  field: vec4f,
  size: vec2f,
  /// Gerätepixel je CSS-Pixel
  px: f32,
  /// größte Pfeillänge, Gerätepixel
  lmax: f32,
  nx: u32,
  ny: u32,
  /// 0 = linear, 1 = logarithmisch
  mode: u32,
  _p0: u32,
  /// Isothermen-Abstand Δ in K
  isoStep: f32,
  /// T_ref − offset (offset = 273,15 K für °C, 0 für K): f = (θ + isoC)/Δ
  isoC: f32,
  qRef: f32,
  decades: f32,
}

@group(0) @binding(0) var<uniform> r: R;
@group(0) @binding(1) var<storage, read> theta: array<f32>;
@group(0) @binding(2) var<storage, read> arrows: array<vec4f>;

/// Deckkraft von Kern und Halo (wie die Pfeile/Konturen im Entwurf: 0,85 bzw. 0,55)
const INK_A: f32 = 0.85;
const HALO_A: f32 = 0.55;

struct FullOut {
  @builtin(position) pos: vec4f,
}

@vertex
fn vs_full(@builtin(vertex_index) vi: u32) -> FullOut {
  let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
  var o: FullOut;
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  return o;
}

/// Kern (Abstand dInk ≤ 0 innen) und Halo (1 CSS-px breiter) als vormultipliziertes RGBA
fn stroke(dInk: f32) -> vec4f {
  let ci = clamp(0.5 - dInk, 0.0, 1.0) * INK_A;
  let ch = clamp(0.5 - (dInk - r.px), 0.0, 1.0) * HALO_A;
  let a = ci + ch * (1.0 - ci);
  return vec4f(ci, ci, ci, a);
}

fn th(i: u32, j: u32) -> f32 {
  return theta[j * r.nx + i];
}

/// θ bilinear an (fx, fy) in Zellkoordinaten (Mittelpunkt der Zelle i bei i + ½), an den Rändern geklemmt
fn sample(fx: f32, fy: f32) -> f32 {
  let u = clamp(fx - 0.5, 0.0, f32(r.nx - 1u));
  let v = clamp(fy - 0.5, 0.0, f32(r.ny - 1u));
  let i0 = u32(floor(u));
  let j0 = u32(floor(v));
  let i1 = min(i0 + 1u, r.nx - 1u);
  let j1 = min(j0 + 1u, r.ny - 1u);
  let tx = u - f32(i0);
  let ty = v - f32(j0);
  return mix(mix(th(i0, j0), th(i1, j0), tx), mix(th(i0, j1), th(i1, j1), tx), ty);
}

@fragment
fn fs_iso(in: FullOut) -> @location(0) vec4f {
  let fx = (in.pos.x - r.field.x) / r.field.z * f32(r.nx);
  let fy = (1.0 - (in.pos.y - r.field.y) / r.field.w) * f32(r.ny);
  let f = (sample(fx, fy) + r.isoC) / r.isoStep;
  // Ableitungen vor jeder Verzweigung (gleichförmiger Kontrollfluss)
  let g = length(vec2f(dpdx(f), dpdy(f)));
  let inside = fx >= 0.0 && fx <= f32(r.nx) && fy >= 0.0 && fy <= f32(r.ny);
  if (!inside || g < 1e-9) {
    return vec4f(0.0);
  }
  let d = abs(f - round(f)) / g;
  // Kern 1 CSS-px breit
  return stroke(d - 0.5 * r.px);
}

struct ArrowOut {
  @builtin(position) pos: vec4f,
  /// lokale Koordinaten (entlang, quer) in Gerätepixeln, Pfeilmitte = 0
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) len: f32,
}

fn arrow_length(m: f32) -> f32 {
  if (!(m > 0.0) || !(r.qRef > 0.0)) {
    return 0.0;
  }
  var f = m / r.qRef;
  if (r.mode == 1u) {
    f = 1.0 + log2(m / r.qRef) * 0.30102999566 / r.decades;
  }
  return r.lmax * clamp(f, 0.0, 1.0);
}

@vertex
fn vs_arrow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> ArrowOut {
  let a = arrows[ii];
  let q = a.zw;
  let m = length(q);
  let len = arrow_length(m);
  var o: ArrowOut;
  o.len = len;
  if (len < 2.0 * r.px) {
    // zu kurz: entartetes Dreieck außerhalb des Bildes
    o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
    o.uv = vec2f(0.0);
    return o;
  }
  // Bildschirmrichtung (y nach unten); Weltmaßstab ist isotrop
  let dir = vec2f(q.x, -q.y) / m;
  let nrm = vec2f(-dir.y, dir.x);
  let c = vec2f(
    r.field.x + a.x / f32(r.nx) * r.field.z,
    r.field.y + (1.0 - a.y / f32(r.ny)) * r.field.w,
  );
  let pad = 2.0 * r.px;
  let hw = 3.5 * r.px + pad;
  var corners = array<vec2f, 6>(
    vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0),
    vec2f(1.0, 0.0), vec2f(1.0, 1.0), vec2f(0.0, 1.0),
  );
  let corner = corners[vi];
  let u = mix(-0.5 * len - pad, 0.5 * len + pad, corner.x);
  let v = mix(-hw, hw, corner.y);
  let p = c + dir * u + nrm * v;
  o.pos = vec4f(p.x / r.size.x * 2.0 - 1.0, 1.0 - p.y / r.size.y * 2.0, 0.0, 1.0);
  o.uv = vec2f(u, v);
  return o;
}

fn cross2(a: vec2f, b: vec2f) -> f32 {
  return a.x * b.y - a.y * b.x;
}

/// vorzeichenbehafteter Abstand zu einem Dreieck (innen negativ), nach I. Quilez
fn sd_tri(p: vec2f, p0: vec2f, p1: vec2f, p2: vec2f) -> f32 {
  let e0 = p1 - p0;
  let e1 = p2 - p1;
  let e2 = p0 - p2;
  let v0 = p - p0;
  let v1 = p - p1;
  let v2 = p - p2;
  let pq0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  let pq1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  let pq2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  let s = sign(cross2(e0, e2));
  let d = min(
    min(vec2f(dot(pq0, pq0), s * cross2(v0, e0)), vec2f(dot(pq1, pq1), s * cross2(v1, e1))),
    vec2f(dot(pq2, pq2), s * cross2(v2, e2)),
  );
  return -sqrt(d.x) * sign(d.y);
}

@fragment
fn fs_arrow(in: ArrowOut) -> @location(0) vec4f {
  let len = in.len;
  let hl = min(5.0 * r.px, 0.5 * len);
  let hw = 0.7 * hl;
  let tip = 0.5 * len;
  // Schaft: Strecke von −len/2 bis zur Spitzenbasis, Kern 1 CSS-px
  let x = clamp(in.uv.x, -0.5 * len, tip - hl);
  let dShaft = length(in.uv - vec2f(x, 0.0)) - 0.5 * r.px;
  let dHead = sd_tri(in.uv, vec2f(tip, 0.0), vec2f(tip - hl, hw), vec2f(tip - hl, -hw));
  return stroke(min(dShaft, dHead));
}
