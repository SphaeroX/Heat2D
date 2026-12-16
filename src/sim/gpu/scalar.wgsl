// Passiver Skalar (Task_60, Aufarbeitung docs/research/Task_59-luftaustausch-feuchte.md, 5): Heun über
// Advektion (MUSCL/van Leer in Flussform auf den Flächenflüssen FL der Konvektion) + Diffusion D·θ·A/d über
// innere offene Flächen. Kapazität ε_eff·V. f64-Orakel: src/sim/ref/scalar.ts.
// Stufe 1 liest W (Nachbarn), schreibt W1 und R0; Stufe 2 liest W1 (Nachbarn) und W/R0 der eigenen Zelle,
// schreibt W – keine Lese-/Schreibkonflikte zwischen Arbeitsgruppen.

const WG2: u32 = 16u;
/// Platzhalter in Zellen ohne Fluid (ε_eff = 0): Ansicht und Mittelwert-Sensor lassen sie aus
const SENT: f32 = -1e30;

struct Prm {
  nx: u32,
  ny: u32,
  /// 1 = Stufe 1, 0 = Stufe 2
  first: u32,
  _p0: u32,
  dx: f32,
  dy: f32,
  /// Diffusivität D, m²/s
  diff: f32,
  /// Füllwert neu geöffneter Zellen (Differenzform)
  win: f32,
  /// Wert einströmenden Fluids je Seite (Task_63): (West, Ost, Süd, Nord)
  wside: vec4f,
}

/// Volumenströme: erst die u-, dann die v-Flächen (Puffer der Konvektion)
@group(0) @binding(0) var<storage, read> FL: array<f32>;
/// ε_eff je Zelle (0 = kein Skalar)
@group(0) @binding(1) var<storage, read> EPS: array<f32>;
/// θ der Flächen: erst u, dann v
@group(0) @binding(2) var<storage, read> TH: array<f32>;
@group(0) @binding(3) var<storage, read_write> W: array<f32>;
@group(0) @binding(4) var<storage, read_write> W1: array<f32>;
@group(0) @binding(5) var<storage, read_write> R0: array<f32>;
/// Strömungsuhr: [0] = Δt des Teilschritts
@group(0) @binding(6) var<storage, read> CLK: array<f32>;

@group(1) @binding(0) var<uniform> prm: Prm;

fn ui(i: u32, j: u32) -> u32 {
  return j * (prm.nx + 1u) + i;
}
fn n_u() -> u32 {
  return (prm.nx + 1u) * prm.ny;
}

fn ws(q: u32) -> f32 {
  if (prm.first != 0u) {
    return W[q];
  }
  return W1[q];
}

/// Nachbar für den MUSCL-Begrenzer: Zellen ohne Fluid zählen wie in der f64-Referenz mit 0, nicht mit dem
/// Platzhalter (sonst steuert −1e30 den Begrenzer an die TVD-Grenze und Heun verlässt an Festkörperecken die
/// Schranken, Task_62)
fn wn(q: u32) -> f32 {
  if (EPS[q] == 0.0) {
    return 0.0;
  }
  return ws(q);
}

fn vl_half(a: f32, b: f32) -> f32 {
  let ab = a * b;
  if (ab > 0.0) {
    return ab / (a + b);
  }
  return 0.0;
}

fn muscl(w: f32, ll: f32, hl: bool, l: f32, r: f32, rr: f32, hr: bool) -> f32 {
  if (w >= 0.0) {
    if (!hl) {
      return l;
    }
    return l + vl_half(l - ll, r - l);
  }
  if (!hr) {
    return r;
  }
  return r + vl_half(r - rr, l - r);
}

/// Fluss durch die x-Fläche (i, j) in +x: Advektion + Diffusion
fn fx(i: u32, j: u32) -> f32 {
  let nx = prm.nx;
  let row = j * nx;
  let F = FL[ui(i, j)];
  var a = 0.0;
  if (F != 0.0) {
    if (i == 0u) {
      if (F > 0.0) {
        a = F * prm.wside.x;
      } else {
        a = F * ws(row);
      }
    } else if (i == nx) {
      if (F > 0.0) {
        a = F * ws(row + nx - 1u);
      } else {
        a = F * prm.wside.y;
      }
    } else {
      let hl = i >= 2u;
      let hr = i + 1u < nx;
      var ll = 0.0;
      if (hl) {
        ll = wn(row + i - 2u);
      }
      var rr = 0.0;
      if (hr) {
        rr = wn(row + i + 1u);
      }
      a = F * muscl(F, ll, hl, ws(row + i - 1u), ws(row + i), rr, hr);
    }
  }
  if (prm.diff > 0.0 && i > 0u && i < nx && EPS[row + i - 1u] != 0.0 && EPS[row + i] != 0.0) {
    a = a + prm.diff * prm.dy / prm.dx * TH[ui(i, j)] * (ws(row + i - 1u) - ws(row + i));
  }
  return a;
}

fn fy(i: u32, j: u32) -> f32 {
  let nx = prm.nx;
  let ny = prm.ny;
  let F = FL[n_u() + j * nx + i];
  var a = 0.0;
  if (F != 0.0) {
    if (j == 0u) {
      if (F > 0.0) {
        a = F * prm.wside.z;
      } else {
        a = F * ws(i);
      }
    } else if (j == ny) {
      if (F > 0.0) {
        a = F * ws((ny - 1u) * nx + i);
      } else {
        a = F * prm.wside.w;
      }
    } else {
      let hl = j >= 2u;
      let hr = j + 1u < ny;
      var ll = 0.0;
      if (hl) {
        ll = wn((j - 2u) * nx + i);
      }
      var rr = 0.0;
      if (hr) {
        rr = wn((j + 1u) * nx + i);
      }
      a = F * muscl(F, ll, hl, ws((j - 1u) * nx + i), ws(j * nx + i), rr, hr);
    }
  }
  if (prm.diff > 0.0 && j > 0u && j < ny && EPS[(j - 1u) * nx + i] != 0.0 && EPS[j * nx + i] != 0.0) {
    a = a + prm.diff * prm.dx / prm.dy * TH[n_u() + j * nx + i] * (ws((j - 1u) * nx + i) - ws(j * nx + i));
  }
  return a;
}

@compute @workgroup_size(WG2, WG2)
fn stage(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  if (i >= prm.nx || j >= prm.ny) {
    return;
  }
  let p = j * prm.nx + i;
  let e = EPS[p];
  if (e == 0.0) {
    if (prm.first != 0u) {
      W1[p] = W[p];
      R0[p] = 0.0;
    }
    return;
  }
  let r = (fx(i, j) - fx(i + 1u, j)) + (fy(i, j) - fy(i, j + 1u));
  let s = CLK[0] / (e * prm.dx * prm.dy);
  if (prm.first != 0u) {
    R0[p] = r;
    W1[p] = W[p] + s * r;
  } else {
    W[p] = W[p] + 0.5 * s * (R0[p] + r);
  }
}

/// Nach Geometrie- oder Wertewechsel: Zellen ohne Fluid erhalten den Platzhalter, neu geöffnete Zellen
/// (noch Platzhalter) den Füllwert
@compute @workgroup_size(WG2, WG2)
fn sanitize(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  let j = gid.y;
  if (i >= prm.nx || j >= prm.ny) {
    return;
  }
  let p = j * prm.nx + i;
  if (EPS[p] == 0.0) {
    W[p] = SENT;
  } else if (W[p] < 0.5 * SENT) {
    W[p] = prm.win;
  }
}
