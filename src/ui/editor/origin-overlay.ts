// Überlagerung der Ursprungsvariante (Task_51): welche Formen als blasse, gestrichelte Geisterkonturen im Feld
// erscheinen und gegen welche Variante verglichen wird. Rein darstellend (die Szene geht unverändert an die
// Laufzeit, nicht in Exporte). Kein DOM.

import { changedShapeIds, diffCount, diffScenes, type SceneDiff } from "../../core/project/diff";
import { activeCase } from "../../core/project/project";
import type { Project, ProjectCase } from "../../core/project/types";
import type { SceneDocument, Shape } from "../../core/scene/types";

export type OriginMode = "changed" | "all";

export interface OriginOverlayState {
  /** Geisterkonturen zeigen */
  on: boolean;
  /** nur geänderte/entfernte Formen oder alle Formen der Vergleichsvariante */
  mode: OriginMode;
  /** frei gewählte Vergleichsvariante (null bzw. ungültig = Ursprung der aktiven Variante) */
  compareTo: string | null;
}

/** Vergleichsvariante: die gewählte (wenn vorhanden und nicht die aktive), sonst der Ursprung (`basedOn`). */
export function comparisonCase(p: Project, compareTo: string | null): ProjectCase | null {
  if (compareTo && compareTo !== p.active) {
    const c = p.cases.find((x) => x.id === compareTo);
    if (c) return c;
  }
  const from = activeCase(p).basedOn;
  return from ? (p.cases.find((x) => x.id === from) ?? null) : null;
}

export interface OriginOverlay {
  /** Vergleichsvariante oder null (dann keine Geister, kein Diff) */
  base: ProjectCase | null;
  /** Diff Vergleichsvariante → aktuelle Szene */
  diff: SceneDiff | null;
  /** Zahl der Änderungen (Zähler in der Variantenleiste) */
  count: number;
  /** Formen der Vergleichsvariante als Geisterkonturen (leer, wenn aus) */
  ghosts: Shape[];
}

const NONE: OriginOverlay = { base: null, diff: null, count: 0, ghosts: [] };

/** Überlagerung für die Szene `doc` der aktiven Variante (bei Gesten die Vorschau oder das Dokument). */
export function originOverlay(p: Project, doc: SceneDocument, s: OriginOverlayState): OriginOverlay {
  const base = comparisonCase(p, s.compareTo);
  if (!base) return NONE;
  const diff = diffScenes(base.scene, doc);
  let ghosts: Shape[] = [];
  if (s.on) {
    if (s.mode === "all") ghosts = base.scene.shapes.slice();
    else {
      const ids = new Set(changedShapeIds(diff));
      ghosts = base.scene.shapes.filter((x) => ids.has(x.id));
    }
  }
  return { base, diff, count: diffCount(diff), ghosts };
}
