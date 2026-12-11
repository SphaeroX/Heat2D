// Undo/Redo über Kommandos: je Eintrag das ausgeführte Kommando und sein Inverses.

import { applyCommand, type Command } from "./commands";
import type { SceneDocument } from "./types";

interface Entry {
  cmd: Command;
  inverse: Command;
}

export class SceneHistory {
  private current: SceneDocument;
  private readonly past: Entry[] = [];
  private readonly future: Entry[] = [];
  private readonly listeners = new Set<(doc: SceneDocument) => void>();
  private readonly stepListeners = new Set<(cmd: Command, kind: "do" | "undo" | "redo") => void>();
  private readonly limit: number;

  constructor(doc: SceneDocument, opts: { limit?: number } = {}) {
    this.current = doc;
    this.limit = opts.limit ?? 500;
  }

  get doc(): SceneDocument {
    return this.current;
  }
  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /** Führt ein Kommando aus; bei Fehler (CommandError) bleibt alles unverändert. */
  execute(cmd: Command): SceneDocument {
    const r = applyCommand(this.current, cmd);
    this.current = r.doc;
    this.past.push({ cmd, inverse: r.inverse });
    if (this.past.length > this.limit) this.past.shift();
    this.future.length = 0;
    this.step(cmd, "do");
    this.notify();
    return this.current;
  }

  undo(): boolean {
    const e = this.past.pop();
    if (!e) return false;
    this.current = applyCommand(this.current, e.inverse).doc;
    this.future.push(e);
    this.step(e.cmd, "undo");
    this.notify();
    return true;
  }

  redo(): boolean {
    const e = this.future.pop();
    if (!e) return false;
    const r = applyCommand(this.current, e.cmd);
    this.current = r.doc;
    this.past.push({ cmd: e.cmd, inverse: r.inverse });
    this.step(e.cmd, "redo");
    this.notify();
    return true;
  }

  /** Ersetzt das Dokument (z. B. nach dem Laden) und leert die Historie. */
  reset(doc: SceneDocument): void {
    this.current = doc;
    this.past.length = 0;
    this.future.length = 0;
    this.notify();
  }

  subscribe(fn: (doc: SceneDocument) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * Meldet je Ausführen/Rückgängig/Wiederholen das ursprüngliche Kommando (gleiches Objekt), vor den
   * Dokument-Abonnenten (Task_53: Herkunft einer Variante im selben Undo-Schritt).
   */
  onStep(fn: (cmd: Command, kind: "do" | "undo" | "redo") => void): () => void {
    this.stepListeners.add(fn);
    return () => this.stepListeners.delete(fn);
  }

  private step(cmd: Command, kind: "do" | "undo" | "redo"): void {
    for (const fn of this.stepListeners) fn(cmd, kind);
  }

  private notify(): void {
    for (const fn of this.listeners) fn(this.current);
  }
}
