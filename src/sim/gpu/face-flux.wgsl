// Flächenflüsse des FV-Schemas an beliebigen Punkten (Task_09, gemeinsam genutzt seit Task_10):
// Sensoren (`sensors.wgsl`) und Wärmestrompfeile (`src/render/overlay-compute.wgsl`) fügen diese
// Funktionen vor ihren eigenen Quelltext ein. Das einfügende Modul deklariert:
//   prm (nx: u32, ny: u32, dx: f32, dy: f32), cell: array<vec4f> (1/Cap, q·V, G_Ost, G_Nord),
//   bnd: array<vec4f> (A, Tb − T_ref, B, ·) je Randfläche, theta/lo: array<f32> (θ = T − T_ref, hi + lo).
// Formeln identisch zur f64-Referenz `src/sim/sensors/program.ts` (qxFace/qyFace/qxAt/qyAt).

fn th(i: u32, j: u32) -> f32 {
  let p = j * prm.nx + i;
  return theta[p] + lo[p];
}

fn clampi(v: f32, hi: u32) -> u32 {
  return u32(clamp(floor(v), 0.0, f32(hi)));
}

/// eintretende Leistung der Randfläche f an der Zelle p, W/m
fn qb(f: u32, p: u32) -> f32 {
  let b = bnd[f];
  return b.x * (b.y - (theta[p] + lo[p])) + b.z;
}

/// q_x an der x-Fläche i (0…nx), Zeile j, W/m²
fn qx_face(i: u32, j: u32) -> f32 {
  let nx = prm.nx;
  if (i == 0u) {
    return qb(j, j * nx) / prm.dy;
  }
  if (i == nx) {
    return -qb(prm.ny + j, j * nx + nx - 1u) / prm.dy;
  }
  return cell[j * nx + i - 1u].z * (th(i - 1u, j) - th(i, j)) / prm.dy;
}

/// q_y an der y-Fläche j (0…ny), Spalte i, W/m²
fn qy_face(i: u32, j: u32) -> f32 {
  let nx = prm.nx;
  let ny = prm.ny;
  if (j == 0u) {
    return qb(2u * ny + i, i) / prm.dx;
  }
  if (j == ny) {
    return -qb(2u * ny + nx + i, (ny - 1u) * nx + i) / prm.dx;
  }
  return cell[(j - 1u) * nx + i].w * (th(i, j - 1u) - th(i, j)) / prm.dx;
}

fn qx_at(fx: f32, fy: f32) -> f32 {
  let i0 = clampi(fx, prm.nx - 1u);
  let tx = clamp(fx - f32(i0), 0.0, 1.0);
  let v = fy - 0.5;
  let j0 = clampi(v, prm.ny - 1u);
  let j1 = min(j0 + 1u, prm.ny - 1u);
  let ty = clamp(v - f32(j0), 0.0, 1.0);
  let a = mix(qx_face(i0, j0), qx_face(i0 + 1u, j0), tx);
  let b = mix(qx_face(i0, j1), qx_face(i0 + 1u, j1), tx);
  return mix(a, b, ty);
}

fn qy_at(fx: f32, fy: f32) -> f32 {
  let j0 = clampi(fy, prm.ny - 1u);
  let ty = clamp(fy - f32(j0), 0.0, 1.0);
  let u = fx - 0.5;
  let i0 = clampi(u, prm.nx - 1u);
  let i1 = min(i0 + 1u, prm.nx - 1u);
  let tx = clamp(u - f32(i0), 0.0, 1.0);
  let a = mix(qy_face(i0, j0), qy_face(i1, j0), tx);
  let b = mix(qy_face(i0, j0 + 1u), qy_face(i1, j0 + 1u), tx);
  return mix(a, b, ty);
}
