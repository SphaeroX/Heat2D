// Rasterung der Szene auf der GPU (Task_06). Ein Thread je Zelle: S×S Teilzellen, je Teilzelle die Formen
// von oben nach unten (Abstandsfeld + exakter Halbebenen-Schnitt des Restpolygons), Mischung der Stoffwerte
// (ρc_p volumengewichtet, k je Halbzelle: Laminat-Regel je Teilzelle, Reihe längs, parallel quer).
// f64-Referenz mit identischem Ablauf: raster-cpu.ts. Layout der Ausgabe: fields.ts (13 Werte je Zelle).

struct Params {
  nx: u32,
  ny: u32,
  i0: u32,
  j0: u32,
  ni: u32,
  nj: u32,
  count: u32,
  sub: u32,
  dx: f32,
  dy: f32,
  pad: f32,
  bg_k: f32,
  bg_rc: f32,
  bg_fluid: f32,
  bg_t0: f32,
  _p: f32,
}

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> shapes: array<f32>;
@group(0) @binding(2) var<storage, read> verts: array<vec2f>;
@group(0) @binding(3) var<storage, read_write> outv: array<f32>;

const STRIDE: u32 = 20u;
const NF: u32 = 13u;
const MAXV: u32 = 16u;

// Formdatensatz (shapes.ts)
const KIND: u32 = 0u;
const CX: u32 = 1u;
const CY: u32 = 2u;
const COS: u32 = 3u;
const SIN: u32 = 4u;
const P0: u32 = 5u;
const P1: u32 = 6u;
const V_OFF: u32 = 7u;
const V_CNT: u32 = 8u;
const BX0: u32 = 9u;
const BY0: u32 = 10u;
const BX1: u32 = 11u;
const BY1: u32 = 12u;
const K: u32 = 13u;
const RC: u32 = 14u;
const FLUID: u32 = 15u;
const ROLE: u32 = 16u;
const FIXED_T: u32 = 17u;
const HEAT_SLOT: u32 = 18u;
const T0: u32 = 19u;

var<private> rp: array<vec2f, 17>;
var<private> tp: array<vec2f, 17>;
var<private> up: array<vec2f, 17>;

// Ergebnis einer Teilzelle
var<private> a_rc: f32;
var<private> a_rct0: f32;
var<private> a_fix: f32;
var<private> a_fixt: f32;
var<private> a_heat: f32;
var<private> a_fluid: f32;
var<private> a_ka: f32;
var<private> a_ik: f32;
// Orientierung der Grenzfläche (n_x², n_y²)
var<private> a_n: vec2f;
var<private> heat_z: i32;
var<private> heat_slot: f32;

fn sh(i: u32, f: u32) -> f32 {
  return shapes[i * STRIDE + f];
}

fn sgn(v: f32) -> f32 {
  return select(1.0, -1.0, v < 0.0);
}

// Abstand (negativ innen) und äußere Normale in lokalen Koordinaten: vec3(d, nx, ny)
fn box_sdf(p: vec2f, b: vec2f) -> vec3f {
  let q = abs(p) - b;
  if (q.x > 0.0 || q.y > 0.0) {
    let m = max(q, vec2f(0.0));
    let L = length(m);
    return vec3f(L, m.x / L * sgn(p.x), m.y / L * sgn(p.y));
  }
  if (q.x > q.y) {
    return vec3f(q.x, sgn(p.x), 0.0);
  }
  return vec3f(q.y, 0.0, sgn(p.y));
}

fn ellipse_sdf(p: vec2f, ab: vec2f) -> vec3f {
  if (ab.x == ab.y) {
    let r = length(p);
    if (r > 0.0) {
      return vec3f(r - ab.x, p / r);
    }
    return vec3f(-ab.x, 1.0, 0.0);
  }
  let g = p / (ab * ab);
  let k1 = length(g);
  if (k1 == 0.0) {
    return vec3f(-min(ab.x, ab.y), 1.0, 0.0);
  }
  let k0 = length(p / ab);
  return vec3f(k0 * (k0 - 1.0) / k1, g / k1);
}

fn polygon_sdf(p: vec2f, off: u32, cnt: u32) -> vec3f {
  var best = 3.0e38;
  var bv = vec2f(0.0);
  var s = 1.0;
  var j = cnt - 1u;
  for (var i = 0u; i < cnt; i++) {
    let vi = verts[off + i];
    let vj = verts[off + j];
    let e = vj - vi;
    let w = p - vi;
    let t = clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    let b = w - e * t;
    let dd = dot(b, b);
    if (dd < best) {
      best = dd;
      bv = b;
    }
    let c1 = p.y >= vi.y;
    let c2 = p.y < vj.y;
    let c3 = e.x * w.y > e.y * w.x;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) {
      s = -s;
    }
    j = i;
  }
  let L = sqrt(best);
  if (L > 0.0) {
    return vec3f(s * L, s * bv / L);
  }
  return vec3f(0.0, 1.0, 0.0);
}

// Pfad (Task_23): Kantenliste aus Punktpaaren, sonst wie polygon_sdf (identische Formel in sdf.ts)
fn path_sdf(p: vec2f, off: u32, cnt: u32) -> vec3f {
  var best = 3.0e38;
  var bv = vec2f(0.0);
  var s = 1.0;
  for (var e = 0u; e < cnt; e += 2u) {
    let vi = verts[off + e];
    let vj = verts[off + e + 1u];
    let d = vj - vi;
    let w = p - vi;
    let t = clamp(dot(w, d) / dot(d, d), 0.0, 1.0);
    let b = w - d * t;
    let dd = dot(b, b);
    if (dd < best) {
      best = dd;
      bv = b;
    }
    let c1 = p.y >= vi.y;
    let c2 = p.y < vj.y;
    let c3 = d.x * w.y > d.y * w.x;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) {
      s = -s;
    }
  }
  let L = sqrt(best);
  if (L > 0.0) {
    return vec3f(s * L, s * bv / L);
  }
  return vec3f(0.0, 1.0, 0.0);
}

fn shape_sdf(i: u32, x: vec2f) -> vec3f {
  let c = sh(i, COS);
  let s = sh(i, SIN);
  let r = x - vec2f(sh(i, CX), sh(i, CY));
  let p = vec2f(c * r.x + s * r.y, -s * r.x + c * r.y);
  let kind = u32(sh(i, KIND));
  var o: vec3f;
  if (kind == 0u) {
    o = box_sdf(p, vec2f(sh(i, P0), sh(i, P1)));
  } else if (kind == 1u) {
    o = ellipse_sdf(p, vec2f(sh(i, P0), sh(i, P1)));
  } else if (kind == 2u) {
    o = polygon_sdf(p, u32(sh(i, V_OFF)), u32(sh(i, V_CNT)));
  } else {
    o = path_sdf(p, u32(sh(i, V_OFF)), u32(sh(i, V_CNT)));
  }
  return vec3f(o.x, c * o.y - s * o.z, s * o.y + c * o.z);
}

fn culled(i: u32, x: vec2f) -> bool {
  let pd = P.pad;
  return x.x < sh(i, BX0) - pd || x.x > sh(i, BX1) + pd || x.y < sh(i, BY0) - pd || x.y > sh(i, BY1) + pd;
}

fn half_plane_cov(s: f32, a: f32, b: f32) -> f32 {
  let A = max(a, b);
  let B = min(a, b);
  let h = 0.5 * (A + B);
  if (s >= h) {
    return 1.0;
  }
  if (s <= -h) {
    return 0.0;
  }
  let e = 0.5 * (A - B);
  if (B <= 1e-7 * A || abs(s) <= e) {
    return 0.5 + s / A;
  }
  let t = h - abs(s);
  let r = t * t / (2.0 * A * B);
  return select(r, 1.0 - r, s > 0.0);
}

// Restpolygon rp (n Ecken) an a·x ≤ s schneiden → tp bzw. up
fn clip_in(n: u32, nrm: vec2f, s: f32) -> u32 {
  var m = 0u;
  for (var i = 0u; i < n; i++) {
    let j = select(i + 1u, 0u, i + 1u == n);
    let p = rp[i];
    let q = rp[j];
    let fp = dot(nrm, p) - s;
    let fq = dot(nrm, q) - s;
    if (fp <= 0.0) {
      tp[m] = p;
      m++;
    }
    if ((fp < 0.0 && fq > 0.0) || (fp > 0.0 && fq < 0.0)) {
      tp[m] = p + (fp / (fp - fq)) * (q - p);
      m++;
    }
  }
  return m;
}

fn clip_out(n: u32, nrm: vec2f, s: f32) -> u32 {
  var m = 0u;
  for (var i = 0u; i < n; i++) {
    let j = select(i + 1u, 0u, i + 1u == n);
    let p = rp[i];
    let q = rp[j];
    let fp = dot(nrm, p) - s;
    let fq = dot(nrm, q) - s;
    if (fp <= 0.0) {
      up[m] = p;
      m++;
    }
    if ((fp < 0.0 && fq > 0.0) || (fp > 0.0 && fq < 0.0)) {
      up[m] = p + (fp / (fp - fq)) * (q - p);
      m++;
    }
  }
  return m;
}

fn area_t(n: u32) -> f32 {
  var A = 0.0;
  var j = n - 1u;
  for (var i = 0u; i < n; i++) {
    A += tp[j].x * tp[i].y - tp[i].x * tp[j].y;
    j = i;
  }
  return abs(A) * 0.5;
}

fn area_r(n: u32) -> f32 {
  var A = 0.0;
  var j = n - 1u;
  for (var i = 0u; i < n; i++) {
    A += rp[j].x * rp[i].y - rp[i].x * rp[j].y;
    j = i;
  }
  return abs(A) * 0.5;
}

fn add_shape(i: u32, w: f32) {
  if (w <= 0.0) {
    return;
  }
  let k = sh(i, K);
  let rc = sh(i, RC);
  a_rc += w * rc;
  a_rct0 += w * rc * sh(i, T0);
  a_fluid += w * sh(i, FLUID);
  a_ka += w * k;
  a_ik += w / k;
  let role = u32(sh(i, ROLE));
  if (role == 2u) {
    a_fix += w;
    a_fixt += w * sh(i, FIXED_T);
  } else if (role == 1u) {
    a_heat += w;
    if (i32(i) > heat_z) {
      heat_z = i32(i);
      heat_slot = sh(i, HEAT_SLOT);
    }
  }
}

fn add_background(w: f32) {
  if (w <= 0.0) {
    return;
  }
  a_rc += w * P.bg_rc;
  a_rct0 += w * P.bg_rc * P.bg_t0;
  a_fluid += w * P.bg_fluid;
  a_ka += w * P.bg_k;
  a_ik += w / P.bg_k;
}

fn sample_area(x: vec2f, hs: vec2f) {
  a_rc = 0.0;
  a_rct0 = 0.0;
  a_fix = 0.0;
  a_fixt = 0.0;
  a_heat = 0.0;
  a_fluid = 0.0;
  a_ka = 0.0;
  a_ik = 0.0;
  var m2 = vec2f(0.0);
  let A = hs.x * hs.y;
  let hh = 0.5 * hs;
  rp[0] = vec2f(-hh.x, -hh.y);
  rp[1] = vec2f(hh.x, -hh.y);
  rp[2] = vec2f(hh.x, hh.y);
  rp[3] = vec2f(-hh.x, hh.y);
  var rn = 4u;
  var area_rem = A;
  var exact = true;
  for (var ii = i32(P.count) - 1; ii >= 0; ii--) {
    let i = u32(ii);
    if (culled(i, x)) {
      continue;
    }
    let o = shape_sdf(i, x);
    let n = o.yz;
    let c = half_plane_cov(-o.x, abs(n.x) * hs.x, abs(n.y) * hs.y);
    if (c <= 0.0) {
      continue;
    }
    var w: f32;
    if (c >= 1.0) {
      w = area_rem / A;
      area_rem = 0.0;
    } else {
      if (exact && rn < MAXV) {
        let m = clip_in(rn, n, -o.x);
        w = area_t(m) / A;
        rn = clip_out(rn, -n, o.x);
        for (var k = 0u; k < rn; k++) {
          rp[k] = up[k];
        }
        area_rem = select(0.0, area_r(rn), rn >= 3u);
      } else {
        exact = false;
        w = c * area_rem / A;
        area_rem *= 1.0 - c;
      }
    }
    if (c < 1.0) {
      m2 += w * (1.0 - w) * (1.0 - c) * n * n;
    }
    add_shape(i, w);
    if (area_rem <= 1e-6 * A) {
      area_rem = 0.0;
      break;
    }
  }
  add_background(area_rem / A);
  let om = m2.x + m2.y;
  a_n = select(vec2f(1.0, 0.0), m2 / om, om > 0.0);
}

// Fluidanteil einer Strecke der Länge h um x in Richtung e
fn segment_fluid(x: vec2f, e: vec2f, h: f32) -> f32 {
  var t0 = -0.5 * h;
  var t1 = 0.5 * h;
  var fl = 0.0;
  for (var ii = i32(P.count) - 1; ii >= 0; ii--) {
    let i = u32(ii);
    if (culled(i, x)) {
      continue;
    }
    let o = shape_sdf(i, x);
    let g = dot(o.yz, e);
    let ag = abs(g) * h;
    var cov: f32;
    if (ag <= 0.0) {
      cov = select(0.0, 1.0, -o.x >= 0.0);
    } else {
      cov = clamp(0.5 - o.x / ag, 0.0, 1.0);
    }
    if (cov <= 0.0) {
      continue;
    }
    var inside: f32;
    if (abs(g) <= 1e-6) {
      inside = t1 - t0;
      t1 = t0;
    } else {
      let tau = -o.x / g;
      if (g > 0.0) {
        inside = max(0.0, min(t1, tau) - t0);
        t0 = max(t0, tau);
      } else {
        inside = max(0.0, t1 - max(t0, tau));
        t1 = min(t1, tau);
      }
    }
    fl += inside / h * sh(i, FLUID);
    if (t1 - t0 <= 1e-6 * h) {
      t1 = t0;
      break;
    }
  }
  return fl + (t1 - t0) / h * P.bg_fluid;
}

@compute @workgroup_size(8, 8)
fn raster(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= P.ni || gid.y >= P.nj) {
    return;
  }
  let i = P.i0 + gid.x;
  let j = P.j0 + gid.y;
  let S = P.sub;
  let Sf = f32(S);
  let hl = S / 2u;
  let hs = vec2f(P.dx / Sf, P.dy / Sf);
  var Rw: array<f32, 8>;
  var Re: array<f32, 8>;
  var Rs: array<f32, 8>;
  var Rn: array<f32, 8>;
  var rc = 0.0;
  var rct0 = 0.0;
  var fix = 0.0;
  var fixt = 0.0;
  var heat = 0.0;
  var fluid = 0.0;
  heat_z = -1;
  heat_slot = -1.0;
  for (var b = 0u; b < S; b++) {
    let py = (f32(j) + (f32(b) + 0.5) / Sf) * P.dy;
    for (var a = 0u; a < S; a++) {
      let px = (f32(i) + (f32(a) + 0.5) / Sf) * P.dx;
      sample_area(vec2f(px, py), hs);
      rc += a_rc;
      rct0 += a_rct0;
      fix += a_fix;
      fixt += a_fixt;
      heat += a_heat;
      fluid += a_fluid;
      let kh = 1.0 / a_ik;
      let kxx = a_n.x * kh + a_n.y * a_ka;
      let kyy = a_n.y * kh + a_n.x * a_ka;
      if (a < hl) {
        Rw[b] += 1.0 / kxx;
      } else {
        Re[b] += 1.0 / kxx;
      }
      if (b < hl) {
        Rs[a] += 1.0 / kyy;
      } else {
        Rn[a] += 1.0 / kyy;
      }
    }
  }
  var kW = 0.0;
  var kE = 0.0;
  var kS = 0.0;
  var kN = 0.0;
  let hf = f32(hl);
  for (var m = 0u; m < S; m++) {
    kW += hf / Rw[m];
    kE += hf / Re[m];
    kS += hf / Rs[m];
    kN += hf / Rn[m];
  }
  let inv = 1.0 / (Sf * Sf);
  let o = (gid.y * P.ni + gid.x) * NF;
  outv[o + 0u] = rc * inv;
  outv[o + 1u] = kW / Sf;
  outv[o + 2u] = kE / Sf;
  outv[o + 3u] = kS / Sf;
  outv[o + 4u] = kN / Sf;
  outv[o + 5u] = fix * inv;
  outv[o + 6u] = fixt * inv;
  outv[o + 7u] = heat * inv;
  outv[o + 8u] = heat_slot;
  outv[o + 9u] = rct0 * inv;
  outv[o + 10u] = 1.0 - fluid * inv;
}

// Offene Flächenanteile der West- und Südfläche (Werte 11 und 12). Eigener Einstiegspunkt (Task_68): FXC übersetzt
// beide Pipelines parallel und je schneller als einen gemeinsamen Shader (≈ 0,6 s statt ≈ 1,1 s kalt); Rechnung und
// Reihenfolge unverändert (bitgleich, tests/browser/sim/raster/raster-split-bitgleich.test.ts).
@compute @workgroup_size(8, 8)
fn raster_open(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= P.ni || gid.y >= P.nj) {
    return;
  }
  let i = P.i0 + gid.x;
  let j = P.j0 + gid.y;
  let S = P.sub;
  let Sf = f32(S);
  let hs = vec2f(P.dx / Sf, P.dy / Sf);
  var openW = 0.0;
  var openS = 0.0;
  for (var m = 0u; m < S; m++) {
    openW += segment_fluid(vec2f(f32(i) * P.dx, (f32(j) + (f32(m) + 0.5) / Sf) * P.dy), vec2f(0.0, 1.0), hs.y);
    openS += segment_fluid(vec2f((f32(i) + (f32(m) + 0.5) / Sf) * P.dx, f32(j) * P.dy), vec2f(1.0, 0.0), hs.x);
  }
  let o = (gid.y * P.ni + gid.x) * NF;
  outv[o + 11u] = openW / Sf;
  outv[o + 12u] = openS / Sf;
}
