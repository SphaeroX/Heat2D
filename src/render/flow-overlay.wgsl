// Strömungs-Overlays (Task_15): Tracer-Partikel und Stromlinien über dem Feld, in Bildschirmauflösung.
// Geschwindigkeit bilinear je Komponente auf dem MAC-Gitter (wie sensors.wgsl `velocity_at`), in Zell-
// koordinaten je Sekunde (u/Δx, v/Δy). Partikel: Mittelpunktregel (RK2) mit Teilschritten ≤ ½ Zelle, Zeit-
// schritt = Fortschritt der Strömungsuhr seit dem letzten Bild (GPU, kein Readback); verlassen sie das Gebiet,
// treffen sie einen Festkörper (Fluidanteil < ½) oder ist ihre Lebensdauer um, werden sie zufällig im Fluid
// neu gesetzt. Stromlinien: je Saatpunkt K Punkte rückwärts/vorwärts entlang der normierten Geschwindigkeit
// (RK2, Schrittweite 0,6 Zellen), Abbruch bei Stillstand, Festkörper oder Gebietsrand.
// Zeichnen achromatisch wie alle Feld-Overlays (weißer Kern, schwarzer Halo, vormultipliziert).

const WG: u32 = 64u;
const INVALID: f32 = -1.0e9;
const STEP_CELLS: f32 = 0.6;

struct C {
  nx: u32,
  ny: u32,
  count: u32,
  /// Punkte je Stromlinie
  k: u32,
  dx: f32,
  dy: f32,
  /// Basislebensdauer der Partikel, s
  life: f32,
  /// Bildzähler (Zufallsfolge)
  frame: u32,
  seedsX: u32,
  seedsY: u32,
  /// 1 = Partikel nie neu setzen (Tests)
  frozen: u32,
  _p: u32,
}

@group(0) @binding(0) var<uniform> c: C;
@group(0) @binding(1) var<storage, read> U: array<f32>;
@group(0) @binding(2) var<storage, read> V: array<f32>;
@group(0) @binding(3) var<storage, read> FLUID: array<f32>;
@group(0) @binding(4) var<storage, read> CLK: array<f32>;
/// Partikel (x, y in Zellkoordinaten, Alter s, Lebensdauer s)
@group(0) @binding(5) var<storage, read_write> P: array<vec4f>;
/// (zuletzt gesehene Strömungszeit, gültig-Flag, –, –)
@group(0) @binding(6) var<storage, read_write> TS: array<f32>;
/// Stromlinienpunkte in Zellkoordinaten; ungültig = INVALID
@group(0) @binding(7) var<storage, read_write> LINES: array<vec2f>;

/// Geschwindigkeit in Zellen je Sekunde am Punkt (fx, fy) in Zellkoordinaten
fn vel(fx: f32, fy: f32) -> vec2f {
  let nx = c.nx;
  let ny = c.ny;
  let a = clamp(fx, 0.0, f32(nx));
  let i0 = min(u32(floor(a)), nx - 1u);
  let tx = a - f32(i0);
  let b = clamp(fy - 0.5, 0.0, f32(ny - 1u));
  var j0 = 0u;
  if (ny >= 2u) {
    j0 = min(u32(floor(b)), ny - 2u);
  }
  let j1 = min(j0 + 1u, ny - 1u);
  var ty = 0.0;
  if (j1 > j0) {
    ty = b - f32(j0);
  }
  let w = nx + 1u;
  let uu = (1.0 - ty) * ((1.0 - tx) * U[j0 * w + i0] + tx * U[j0 * w + i0 + 1u])
    + ty * ((1.0 - tx) * U[j1 * w + i0] + tx * U[j1 * w + i0 + 1u]);
  let cc = clamp(fx - 0.5, 0.0, f32(nx - 1u));
  var k0 = 0u;
  if (nx >= 2u) {
    k0 = min(u32(floor(cc)), nx - 2u);
  }
  let k1 = min(k0 + 1u, nx - 1u);
  var sx = 0.0;
  if (k1 > k0) {
    sx = cc - f32(k0);
  }
  let d = clamp(fy, 0.0, f32(ny));
  let l0 = min(u32(floor(d)), ny - 1u);
  let sy = d - f32(l0);
  let vv = (1.0 - sy) * ((1.0 - sx) * V[l0 * nx + k0] + sx * V[l0 * nx + k1])
    + sy * ((1.0 - sx) * V[(l0 + 1u) * nx + k0] + sx * V[(l0 + 1u) * nx + k1]);
  return vec2f(uu / c.dx, vv / c.dy);
}

fn inside(p: vec2f) -> bool {
  if (p.x < 0.0 || p.y < 0.0 || p.x >= f32(c.nx) || p.y >= f32(c.ny)) {
    return false;
  }
  let i = u32(floor(p.x));
  let j = u32(floor(p.y));
  return FLUID[j * c.nx + i] >= 0.5;
}

/// PCG-Hash (O'Neill) für eine reproduzierbare Zufallsfolge je Partikel und Bild
fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn rnd(seed: ptr<function, u32>) -> f32 {
  *seed = pcg(*seed);
  return f32(*seed) / 4294967295.0;
}

fn respawn(idx: u32) -> vec4f {
  var seed = pcg(idx * 9781u + c.frame * 6271u + 1u);
  for (var t = 0u; t < 8u; t = t + 1u) {
    let p = vec2f(rnd(&seed) * f32(c.nx), rnd(&seed) * f32(c.ny));
    if (inside(p)) {
      let life = c.life * (0.5 + rnd(&seed));
      // zufälliges Anfangsalter verteilt die Neusetzungen über die Zeit
      return vec4f(p, rnd(&seed) * 0.3 * life, life);
    }
  }
  return vec4f(0.0, 0.0, 1.0, 0.0);
}

@compute @workgroup_size(WG)
fn tracers(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= c.count) {
    return;
  }
  let t = CLK[1] + CLK[2];
  var dt = t - TS[0];
  let fresh = TS[1] == 0.0;
  var q = P[idx];
  if (fresh || dt < 0.0 || dt > 1.0e6) {
    if (c.frozen == 0u) {
      P[idx] = respawn(idx);
    }
    return;
  }
  if (q.w <= 0.0 || q.z >= q.w) {
    if (c.frozen == 0u) {
      P[idx] = respawn(idx);
    }
    return;
  }
  var p = q.xy;
  // Teilschritte, damit ein Schritt höchstens ½ Zelle weit geht
  let v0 = vel(p.x, p.y);
  let n = clamp(u32(ceil(2.0 * length(v0) * dt)), 1u, 16u);
  let h = dt / f32(n);
  var ok = true;
  for (var s = 0u; s < n; s = s + 1u) {
    let k1 = vel(p.x, p.y);
    let pm = p + 0.5 * h * k1;
    let k2 = vel(pm.x, pm.y);
    let pn = p + h * k2;
    if (!inside(pn)) {
      ok = false;
      break;
    }
    p = pn;
  }
  if (!ok) {
    if (c.frozen == 0u) {
      P[idx] = respawn(idx);
    } else {
      P[idx] = vec4f(p, q.z + dt, q.w);
    }
    return;
  }
  P[idx] = vec4f(p, q.z + dt, q.w);
}

/// nach `tracers`: zuletzt gesehene Strömungszeit merken
@compute @workgroup_size(1)
fn tracers_time() {
  TS[0] = CLK[1] + CLK[2];
  TS[1] = 1.0;
}

@compute @workgroup_size(WG)
fn streamlines(@builtin(global_invocation_id) gid: vec3u) {
  let sid = gid.x;
  let ns = c.seedsX * c.seedsY;
  if (sid >= ns) {
    return;
  }
  let K = c.k;
  let mid = K / 2u;
  let si = sid % c.seedsX;
  let sj = sid / c.seedsX;
  let seed = vec2f((f32(si) + 0.5) / f32(c.seedsX) * f32(c.nx), (f32(sj) + 0.5) / f32(c.seedsY) * f32(c.ny));
  let base = sid * K;
  for (var k = 0u; k < K; k = k + 1u) {
    LINES[base + k] = vec2f(INVALID, INVALID);
  }
  if (!inside(seed)) {
    return;
  }
  LINES[base + mid] = seed;
  for (var dir = 0u; dir < 2u; dir = dir + 1u) {
    let sgn = select(1.0, -1.0, dir == 0u);
    var p = seed;
    var k = mid;
    loop {
      if ((dir == 0u && k == 0u) || (dir == 1u && k + 1u >= K)) {
        break;
      }
      let a = vel(p.x, p.y);
      let la = length(a);
      if (la < 1.0e-12) {
        break;
      }
      let pm = p + sgn * 0.5 * STEP_CELLS * a / la;
      let b = vel(pm.x, pm.y);
      let lb = length(b);
      if (lb < 1.0e-12) {
        break;
      }
      let pn = p + sgn * STEP_CELLS * b / lb;
      if (!inside(pn)) {
        break;
      }
      p = pn;
      if (dir == 0u) {
        k = k - 1u;
      } else {
        k = k + 1u;
      }
      LINES[base + k] = p;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Zeichnen

struct R {
  /// Feldrechteck im Ziel (Gerätepixel, y nach unten)
  field: vec4f,
  size: vec2f,
  px: f32,
  _p0: f32,
  nx: u32,
  ny: u32,
  k: u32,
  _p1: u32,
}

/// eigene Gruppe, damit sich Rechen- und Zeichenbindungen nicht überschneiden
@group(1) @binding(0) var<uniform> r: R;
@group(1) @binding(1) var<storage, read> PR: array<vec4f>;
@group(1) @binding(2) var<storage, read> LR: array<vec2f>;

const INK_A: f32 = 0.85;
const HALO_A: f32 = 0.55;

fn stroke(dInk: f32, fade: f32) -> vec4f {
  let ci = clamp(0.5 - dInk, 0.0, 1.0) * INK_A * fade;
  let ch = clamp(0.5 - (dInk - r.px), 0.0, 1.0) * HALO_A * fade;
  let a = ci + ch * (1.0 - ci);
  return vec4f(ci, ci, ci, a);
}

fn to_screen(p: vec2f) -> vec2f {
  return vec2f(
    r.field.x + p.x / f32(r.nx) * r.field.z,
    r.field.y + (1.0 - p.y / f32(r.ny)) * r.field.w,
  );
}

fn to_clip(s: vec2f) -> vec4f {
  return vec4f(s.x / r.size.x * 2.0 - 1.0, 1.0 - s.y / r.size.y * 2.0, 0.0, 1.0);
}

struct DotOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) fade: f32,
}

const CORNERS = array<vec2f, 6>(
  vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
  vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0),
);

@vertex
fn vs_dot(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> DotOut {
  let q = PR[ii];
  var o: DotOut;
  if (q.w <= 0.0 || q.z >= q.w) {
    o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
    o.uv = vec2f(0.0);
    o.fade = 0.0;
    return o;
  }
  let rad = 3.5 * r.px;
  let corner = CORNERS[vi];
  let s = to_screen(q.xy) + corner * rad;
  o.pos = to_clip(s);
  o.uv = corner * rad;
  // weich ein- und ausblenden über die Lebensdauer
  let f = q.z / q.w;
  o.fade = clamp(min(f * 6.0, (1.0 - f) * 3.0), 0.0, 1.0);
  return o;
}

@fragment
fn fs_dot(in: DotOut) -> @location(0) vec4f {
  return stroke(length(in.uv) - 1.0 * r.px, in.fade);
}

struct SegOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) len: f32,
}

@vertex
fn vs_seg(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SegOut {
  // Segment ii verbindet Punkt (ii + Linie) und den nächsten derselben Linie
  let line = ii / (r.k - 1u);
  let k = ii % (r.k - 1u);
  let a = LR[line * r.k + k];
  let b = LR[line * r.k + k + 1u];
  var o: SegOut;
  if (a.x < -1.0e8 || b.x < -1.0e8) {
    o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
    o.uv = vec2f(0.0);
    o.len = 0.0;
    return o;
  }
  let sa = to_screen(a);
  let sb = to_screen(b);
  let d = sb - sa;
  let len = max(length(d), 1.0e-6);
  let dir = d / len;
  let nrm = vec2f(-dir.y, dir.x);
  let pad = 2.5 * r.px;
  let corner = CORNERS[vi];
  let u = mix(-pad, len + pad, 0.5 * (corner.x + 1.0));
  let v = corner.y * pad;
  o.pos = to_clip(sa + dir * u + nrm * v);
  o.uv = vec2f(u, v);
  o.len = len;
  return o;
}

@fragment
fn fs_seg(in: SegOut) -> @location(0) vec4f {
  let x = clamp(in.uv.x, 0.0, in.len);
  let d = length(in.uv - vec2f(x, 0.0)) - 0.5 * r.px;
  return stroke(d, 0.8);
}
