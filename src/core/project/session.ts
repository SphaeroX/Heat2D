// Sitzung eines Projekts mit Varianten (Task_50): je Variante eine eigene Undo-Historie (`SceneHistory`), die beim
// Wechsel innerhalb der Sitzung erhalten bleibt. Nach außen verhält sich die Sitzung für die aktive Variante wie
// eine `SceneHistory` (doc, execute, undo, redo, reset, subscribe) – Editor und Kommando-API wirken so
// unverändert auf die aktive Variante. Ohne DOM.

import { type ColorScales, normalizeColorScales } from "../scene/color-scales";
import type { Command } from "../scene/commands";
import { SceneHistory } from "../scene/history";
import type { SceneDocument } from "../scene/types";
import {
  type AddCaseOptions,
  activeCase,
  addCase,
  deleteCase,
  findCase,
  moveCase,
  renameCase,
  selectCase,
  setCaseNote,
  setCaseOrigin,
  setCaseResult,
  setCaseScene,
  setCompareSettings,
  setRunSettings,
} from "./project";
import type { CaseResult, RunSettings } from "./results";
import type { CaseOrigin, CompareSettings, Project } from "./types";

/** `switched`: die aktive Variante hat gewechselt (neue Szene, Feld und Zeit beginnen bei t = 0) */
type DocListener = (doc: SceneDocument, switched: boolean) => void;
type SwitchListener = (doc: SceneDocument, id: string) => void;

export class ProjectSession {
  private p: Project;
  private readonly histories = new Map<string, SceneHistory>();
  private readonly docListeners = new Set<DocListener>();
  private readonly switchListeners = new Set<SwitchListener>();
  private readonly projectListeners = new Set<(p: Project) => void>();
  private unsub: (() => void) | null = null;
  /** Kommandos mit Herkunftswechsel (Task_53): Variante, Herkunft vorher und nachher */
  private readonly originSteps = new WeakMap<
    Command,
    { id: string; before: CaseOrigin | undefined; after: CaseOrigin | undefined }
  >();
  private readonly limit: number | undefined;

  constructor(project: Project, opts: { limit?: number } = {}) {
    this.limit = opts.limit;
    this.p = project;
    this.attach();
  }

  /** Projekt mit der aktuellen Szene der aktiven Variante */
  get project(): Project {
    return this.p;
  }
  get activeId(): string {
    return this.p.active;
  }
  /** Historie der aktiven Variante */
  get history(): SceneHistory {
    return this.historyOf(this.p.active);
  }
  get doc(): SceneDocument {
    return this.history.doc;
  }
  get canUndo(): boolean {
    return this.history.canUndo;
  }
  get canRedo(): boolean {
    return this.history.canRedo;
  }

  execute(cmd: Command): SceneDocument {
    return this.history.execute(cmd);
  }
  undo(): boolean {
    return this.history.undo();
  }
  redo(): boolean {
    return this.history.redo();
  }
  /** Ersetzt die Szene der aktiven Variante und leert deren Historie (andere Varianten bleiben). */
  reset(doc: SceneDocument): void {
    this.history.reset(doc);
  }

  /** Änderungen der aktiven Szene (Bearbeitung, Undo, Wechsel der Variante). */
  subscribe(fn: DocListener): () => void {
    this.docListeners.add(fn);
    return () => this.docListeners.delete(fn);
  }
  /** Wechsel der aktiven Variante (Auswahl, Löschen der aktiven, Laden eines Projekts) mit der neuen Szene. */
  onSwitch(fn: SwitchListener): () => void {
    this.switchListeners.add(fn);
    return () => this.switchListeners.delete(fn);
  }
  /** jede Änderung des Projekts (Szene, Liste, Namen, Auswahl) */
  onProject(fn: (p: Project) => void): () => void {
    this.projectListeners.add(fn);
    return () => this.projectListeners.delete(fn);
  }

  /**
   * Führt ein Kommando auf der aktiven Variante aus und setzt im selben Undo-Schritt ihre Herkunft (Task_53,
   * „Schnitt neu legen“): Rückgängig stellt die alte Herkunft her, Wiederholen die neue.
   */
  executeWithOrigin(cmd: Command, origin: CaseOrigin | undefined): SceneDocument {
    const id = this.p.active;
    const before = findCase(this.p, id).origin;
    setCaseOrigin(this.p, id, origin); // prüft vorab
    this.originSteps.set(cmd, { id, before, after: origin });
    return this.history.execute(cmd);
  }

  /**
   * Ersetzt das Projekt (Task_53: Serie anlegen bzw. zurücknehmen), behält aber die Historien der Varianten,
   * deren Szene unverändert (dasselbe Objekt) ist. Ändert sich die aktive Variante oder ihre Szene, wird ein
   * Wechsel gemeldet (Laufzeit beginnt bei t = 0), sonst nur die Projektänderung.
   */
  replaceProject(next: Project): void {
    findCase(next, next.active);
    const prevActive = this.p.active;
    const prevDoc = this.doc;
    for (const [id, h] of [...this.histories]) {
      const c = next.cases.find((x) => x.id === id);
      if (!c || c.scene !== h.doc) this.histories.delete(id);
    }
    this.p = next;
    this.attach();
    if (next.active !== prevActive || this.doc !== prevDoc) this.switched();
    else this.emitProject();
  }

  /** Ersetzt das ganze Projekt (alle Historien leer) und meldet einen Wechsel. */
  loadProject(project: Project): void {
    findCase(project, project.active);
    this.histories.clear();
    this.p = project;
    this.attach();
    this.switched();
  }

  /** Legt eine Variante an (ohne Wechsel) und liefert ihre ID. */
  addCase(opts: AddCaseOptions = {}): string {
    const r = addCase(this.p, opts);
    this.setProject(r.project);
    return r.id;
  }

  /** Wechselt die aktive Variante; false, wenn sie schon aktiv ist. */
  select(id: string): boolean {
    if (id === this.p.active) {
      findCase(this.p, id);
      return false;
    }
    this.p = selectCase(this.p, id);
    this.attach();
    this.switched();
    return true;
  }

  rename(id: string, name: string): void {
    this.setProject(renameCase(this.p, id, name));
  }
  setNote(id: string, note: string): void {
    this.setProject(setCaseNote(this.p, id, note));
  }
  move(id: string, index: number): void {
    this.setProject(moveCase(this.p, id, index));
  }
  /** Ergebnis einer Variante festhalten bzw. entfernen (Task_52); kein Undo-Schritt, kein Wechsel. */
  setResult(id: string, result: CaseResult | undefined): void {
    this.setProject(setCaseResult(this.p, id, result));
  }
  /** Lauf-Einstellungen des Projekts (Task_52) */
  setRunSettings(run: RunSettings): void {
    this.setProject(setRunSettings(this.p, run));
  }
  /** Einstellungen der Vergleichsansicht (Task_52) */
  setCompare(compare: CompareSettings): void {
    this.setProject(setCompareSettings(this.p, compare));
  }
  /**
   * Feste Farbskalen (Task_83) einer Variante (`from`, Standard: aktive) auf andere übertragen (`to`, Standard:
   * alle übrigen) – die Skalen der Ziele werden ersetzt (auch entfernt). Je geänderter Variante ein Schritt in
   * deren eigener Historie (Task_84). Unbekannte IDs: ProjectError, nichts geändert. Liefert die geänderten IDs.
   */
  applyColorScales(opts: { from?: string; to?: readonly string[] } = {}): string[] {
    const src = findCase(this.p, opts.from ?? this.p.active);
    const targets = opts.to
      ? opts.to.map((id) => findCase(this.p, id))
      : this.p.cases.filter((c) => c.id !== src.id);
    const scales = normalizeColorScales(src.scene.colorScales);
    const changed: string[] = [];
    for (const c of targets) {
      if (c.id === src.id || changed.includes(c.id) || sameScales(c.scene.colorScales, scales)) continue;
      const doc = this.historyOf(c.id).execute({
        type: "updateScene",
        changes: { colorScales: scales ? structuredClone(scales) : null },
      });
      // die aktive Variante folgt über ihr Abonnement, die übrigen hier
      if (c.id !== this.p.active) this.p = setCaseScene(this.p, c.id, doc);
      changed.push(c.id);
    }
    if (changed.length > 0) this.emitProject();
    return changed;
  }
  /** Löscht eine Variante (nicht die letzte); war sie aktiv, wird ein Nachbar aktiv (Wechsel). */
  remove(id: string): void {
    const wasActive = id === this.p.active;
    this.p = deleteCase(this.p, id);
    this.histories.delete(id);
    if (wasActive) {
      this.attach();
      this.switched();
    } else this.emitProject();
  }

  private historyOf(id: string): SceneHistory {
    let h = this.histories.get(id);
    if (!h) {
      h = new SceneHistory(findCase(this.p, id).scene, this.limit === undefined ? {} : { limit: this.limit });
      this.histories.set(id, h);
    }
    return h;
  }

  /** Abonniert die Historie der aktiven Variante (und nur diese). */
  private attach(): void {
    this.unsub?.();
    const id = this.p.active;
    const h = this.historyOf(id);
    const offStep = h.onStep((cmd, kind) => {
      const e = this.originSteps.get(cmd);
      if (e && e.id === id) this.p = setCaseOrigin(this.p, id, kind === "undo" ? e.before : e.after);
    });
    const offDoc = h.subscribe((d) => {
      this.p = setCaseScene(this.p, id, d);
      for (const fn of this.docListeners) fn(d, false);
      this.emitProject();
    });
    this.unsub = () => {
      offStep();
      offDoc();
    };
  }

  private setProject(p: Project): void {
    if (p === this.p) return;
    this.p = p;
    this.emitProject();
  }

  private switched(): void {
    const d = activeCase(this.p).scene;
    for (const fn of this.docListeners) fn(d, true);
    for (const fn of this.switchListeners) fn(d, this.p.active);
    this.emitProject();
  }

  private emitProject(): void {
    for (const fn of this.projectListeners) fn(this.p);
  }
}

/** gleiche feste Skalen (normalisiert verglichen) */
function sameScales(a: ColorScales | undefined, b: ColorScales | undefined): boolean {
  return JSON.stringify(normalizeColorScales(a) ?? null) === JSON.stringify(normalizeColorScales(b) ?? null);
}
