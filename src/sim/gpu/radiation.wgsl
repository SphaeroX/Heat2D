// Flächenstrahlung je Bild (Task_16): Temperaturen der Flächenstücke aus dem Leitungsfeld sammeln, Radiosität
// J = εσT⁴ + (1 − ε) F J per Jacobi (warm gestartet), Einstrahlung H = F J, je Stück Linearisierung
// (a = εℓ·4σT³, b = −ℓ(J − H) bzw. −εℓσ(T⁴ − T_sur⁴) für Außenflächen) und je Zelle die Quelle
// Q = A (Tb − θ) + B in den Strahlungsbereich des Randpuffers der Leitung. Formeln und Referenz:
// docs/research/Task_16-flaechenstrahlung.md, 4–5; src/sim/radiation/model.ts (`radiationSources`).

const WG: u32 = 64u;
const SIGMA: f32 = 5.670374419e-8;
const KIND_SURFACE: f32 = 0.0;
const KIND_EXTERIOR: f32 = 3.0;

struct U {
  /// Stücke mit Sichtfaktorzeile (Formstücke, Randstücke), danach Außenflächen bis nTot
  nVF: u32,
  nTot: u32,
  /// Zellen mit Strahlungsquelle
  nCells: u32,
  /// Index des ersten Zelleintrags im Randpuffer der Leitung
  first: u32,
  tRef: f32,
  /// Faktor auf die Sonnen-Deposition (aktuelle G₂D, W/m²; die Deposition gilt für 1 W/m²)
  sunScale: f32,
  /// alle Zellen nx·ny (combine)
  nAll: u32,
  _p2: u32,
}

@group(0) @binding(0) var<uniform> u: U;
/// je Stück (ε, ℓ, T_fest bzw. T_sur in K, Art 0 Fläche / 1 Umgebung / 2 reflektierend / 3 Außenfläche)
@group(0) @binding(1) var<storage, read> P: array<vec4f>;
/// je Stück (erster Zelleintrag, Anzahl)
@group(0) @binding(2) var<storage, read> PC: array<vec2u>;
/// Zelle und Gewicht (Bitmuster f32)
@group(0) @binding(3) var<storage, read> CW: array<vec2u>;
@group(0) @binding(4) var<storage, read> TH: array<f32>;
@group(0) @binding(5) var<storage, read> LO: array<f32>;
@group(0) @binding(6) var<storage, read_write> TP: array<f32>;

fn sigma_t4(t: f32) -> f32 {
  let t2 = t * t;
  return SIGMA * t2 * t2;
}

/// Temperatur je Stück: gewichtetes Zellmittel (Flächen, Außenflächen) bzw. feste Temperatur
@compute @workgroup_size(WG)
fn gather(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u.nTot) {
    return;
  }
  let p = P[i];
  if (p.w == KIND_SURFACE || p.w == KIND_EXTERIOR) {
    let r = PC[i];
    var t = 0.0;
    for (var k = r.x; k < r.x + r.y; k = k + 1u) {
      let e = CW[k];
      t = t + bitcast<f32>(e.y) * (TH[e.x] + LO[e.x]);
    }
    TP[i] = t + u.tRef;
  } else {
    TP[i] = p.z;
  }
}

// ----- Radiosität (eigene Bindungen: Gruppe 0 wird je Einstiegspunkt per Auto-Layout gefiltert) -----

@group(0) @binding(7) var<storage, read> ROW: array<u32>;
@group(0) @binding(8) var<storage, read> COL: array<u32>;
@group(0) @binding(9) var<storage, read> VAL: array<f32>;
@group(0) @binding(10) var<storage, read> JIN: array<f32>;
@group(0) @binding(11) var<storage, read_write> JOUT: array<f32>;
@group(0) @binding(12) var<storage, read_write> HH: array<f32>;
@group(0) @binding(13) var<storage, read_write> PCOEF: array<vec2f>;

/// Startwert J = σT⁴
@compute @workgroup_size(WG)
fn jinit(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u.nVF) {
    return;
  }
  JOUT[i] = sigma_t4(TP[i]);
}

@compute @workgroup_size(WG)
fn jacobi(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u.nVF) {
    return;
  }
  var h = 0.0;
  for (var k = ROW[i]; k < ROW[i + 1u]; k = k + 1u) {
    h = h + VAL[k] * JIN[COL[k]];
  }
  let e = P[i].x;
  JOUT[i] = e * sigma_t4(TP[i]) + (1.0 - e) * h;
}

@compute @workgroup_size(WG)
fn irradiance(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u.nVF) {
    return;
  }
  var h = 0.0;
  for (var k = ROW[i]; k < ROW[i + 1u]; k = k + 1u) {
    h = h + VAL[k] * JIN[COL[k]];
  }
  HH[i] = h;
}

/// je Stück a = εℓ·4σT³ und b (W/m): Flächen −ℓ(J − H), Außenflächen −εℓσ(T⁴ − T_sur⁴)
@compute @workgroup_size(WG)
fn patchcoef(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u.nTot) {
    return;
  }
  let p = P[i];
  let t = TP[i];
  if (p.w == KIND_SURFACE) {
    PCOEF[i] = vec2f(p.x * p.y * 4.0 * SIGMA * t * t * t, -p.y * (JIN[i] - HH[i]));
  } else if (p.w == KIND_EXTERIOR) {
    PCOEF[i] = vec2f(p.x * p.y * 4.0 * SIGMA * t * t * t, -p.x * p.y * (sigma_t4(t) - sigma_t4(p.z)));
  } else {
    PCOEF[i] = vec2f(0.0, 0.0);
  }
}

// ----- Zellquellen -----

/// je Zelle mit Strahlung (Zellindex, erster Eintrag); der Eintrag nCells ist der Abschluss
@group(0) @binding(14) var<storage, read> CELLS: array<vec2u>;
/// (Stück, Gewicht als Bitmuster)
@group(0) @binding(15) var<storage, read> ENT: array<vec2u>;
@group(0) @binding(16) var<storage, read_write> BND: array<vec4f>;
/// je Zelle (A, B) der Flächenstrahlung (dicht; 0 ohne Strahlung)
@group(0) @binding(17) var<storage, read_write> RAD: array<vec2f>;
/// je Zelle Sonnen-Deposition bei 1 W/m², W/m
@group(0) @binding(18) var<storage, read> SUN: array<f32>;
/// je Zelle (Index der Wärmequelle oder 0xffffffff, Bitmuster q·V in W/m)
@group(0) @binding(19) var<storage, read> HEAT: array<vec2u>;
/// je Wärmequelle (Task_17/35): (U = Stellgröße·Profilfaktor, α in 1/K, θ₀ = T₀ − T_ref, frei)
@group(0) @binding(20) var<storage, read> UCTL: array<vec4f>;
/// Wärmetropfer je Zelle, W/m (Task_35)
@group(0) @binding(21) var<storage, read> BRUSH: array<f32>;

@compute @workgroup_size(WG)
fn cellsrc(@builtin(global_invocation_id) gid: vec3u) {
  let q = gid.x;
  if (q >= u.nCells) {
    return;
  }
  let c = CELLS[q];
  let end = CELLS[q + 1u].y;
  var a = 0.0;
  var b = 0.0;
  for (var k = c.y; k < end; k = k + 1u) {
    let e = ENT[k];
    let w = bitcast<f32>(e.y);
    let pc = PCOEF[e.x];
    a = a + w * pc.x;
    b = b + w * pc.y;
  }
  RAD[c.x] = vec2f(a, b);
}

/// Zellquelle der Leitung je Zelle: Strahlung + Sonne + Regelkorrektur (U − 1)·q·V (Task_17), Thermistor
/// linearisiert um θ des Bildanfangs (α < 0 als A-Anteil, α > 0 verzögert, Begrenzung ≥ 0) und Wärmetropfer
/// (Task_35); Formeln: src/sim/dynamics.ts (`combineSources`), Aufarbeitung Task_35, 3.
@compute @workgroup_size(WG)
fn combine(@builtin(global_invocation_id) gid: vec3u) {
  let c = gid.x;
  if (c >= u.nAll) {
    return;
  }
  let r = RAD[c];
  var a = r.x;
  var b = r.y + u.sunScale * SUN[c];
  let th = TH[c] + LO[c];
  let h = HEAT[c];
  if (h.x != 0xffffffffu) {
    let k = UCTL[h.x];
    let qv = bitcast<f32>(h.y);
    if (k.y == 0.0) {
      b = b + (k.x - 1.0) * qv;
    } else {
      let f = 1.0 + k.y * (th - k.z);
      if (f > 0.0) {
        let g = k.x * qv;
        b = b + g * f - qv;
        if (k.y < 0.0) {
          a = a - g * k.y;
        }
      } else {
        b = b - qv;
      }
    }
  }
  b = b + BRUSH[c];
  let idx = u.first + c;
  BND[idx] = vec4f(a, th, b, BND[idx].w);
}
