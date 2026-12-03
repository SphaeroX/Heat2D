<script lang="ts">
// Skriptkonsole (Task_18): nicht-modales Panel unten links im Feldbereich (Toasts bleiben rechts). Eingabe (JavaScript, Strg+Enter führt aus),
// Ausgabe (console.*, Ergebnis, Fehler), Anzahl geplanter Aufgaben, Stopp (beendet die Sandbox und meldet
// alle Aufgaben ab). Die Simulation läuft beim Tippen weiter. Gestaltung nur aus Tokens.
import { onMount } from "svelte";
import type { PrintEntry, ScriptHost } from "../../api/script/host";
import type { Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";

const MAX_LINES = 500;

let {
  t,
  host,
  onClose,
}: {
  t: Translate;
  host: ScriptHost;
  onClose: () => void;
} = $props();

let source = $state("");
let lines = $state<(PrintEntry & { n: number })[]>([]);
let busy = $state(false);
let tasks = $state(0);
let n = 0;
let out = $state<HTMLElement | null>(null);
let input = $state<HTMLTextAreaElement | null>(null);

function push(e: PrintEntry) {
  lines = [...lines.slice(-(MAX_LINES - 1)), { ...e, n: ++n }];
  queueMicrotask(() => out?.scrollTo({ top: out.scrollHeight }));
}

onMount(() => {
  host.onPrint = push;
  host.onTasks = (k) => {
    tasks = k;
  };
  tasks = host.taskCount;
  input?.focus();
  return () => {
    host.onPrint = null;
    host.onTasks = null;
  };
});

async function run() {
  const src = source.trim();
  if (!src || busy) return;
  push({ level: "input", text: src });
  busy = true;
  const r = await host.run(src);
  busy = false;
  if (!r.ok) push({ level: "error", text: r.text });
  else if (r.text) push({ level: "result", text: r.text });
}

function stop() {
  host.stop();
  busy = false;
  push({ level: "warn", text: t("console.stopped") });
}

function onKey(e: KeyboardEvent) {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    void run();
  } else if (e.key === "Escape") {
    e.preventDefault();
    onClose();
  }
}
</script>

<div class="dialog console" role="dialog" aria-modal="false" aria-label={t("console.title")} data-testid="console">
  <div class="dialog-head">
    <span class="title">
      {t("console.title")}
      {#if tasks > 0}
        <span class="badge badge--outline" data-testid="console-tasks">{t("console.tasks", { n: tasks })}</span>
      {/if}
    </span>
    <span class="head-tools">
      <button class="btn btn--sm btn--ghost" type="button" data-testid="console-clear" onclick={() => (lines = [])}>
        {t("console.clear")}
      </button>
      <button
        class="btn btn--sm btn--danger"
        type="button"
        data-testid="console-stop"
        disabled={!busy && tasks === 0}
        onclick={stop}
      >
        {t("console.stop")}
      </button>
      <button class="icon-btn" type="button" aria-label={t("console.close")} data-testid="console-close" onclick={onClose}>
        <Icon name="close" />
      </button>
    </span>
  </div>
  <div class="out mono" bind:this={out} data-testid="console-output" aria-live="polite">
    {#if lines.length === 0}
      <p class="hint">{t("console.hint")}</p>
    {/if}
    {#each lines as l (l.n)}
      <pre class="line line--{l.level}">{l.level === "input" ? "› " : ""}{l.text}</pre>
    {/each}
  </div>
  <div class="dialog-foot">
    <textarea
      class="code mono"
      rows="4"
      spellcheck="false"
      bind:this={input}
      bind:value={source}
      onkeydown={onKey}
      placeholder={t("console.placeholder")}
      aria-label={t("console.input")}
      data-testid="console-input"
    ></textarea>
    <button class="btn btn--primary" type="button" disabled={busy} data-testid="console-run" onclick={run}>
      {t("console.run")}
    </button>
  </div>
</div>

<style>
  .console {
    position: absolute;
    left: var(--space-3);
    bottom: var(--space-3);
    z-index: var(--z-panel);
    width: min(560px, calc(100% - 2 * var(--space-3)));
    height: min(420px, calc(100% - 2 * var(--space-3)));
    display: flex;
    flex-direction: column;
  }
  .title {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }
  .head-tools {
    font-size: var(--fs-md);
    font-weight: var(--fw-regular);
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
  }
  .out {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: var(--space-2) var(--space-4);
    background: var(--bg-sunken);
    border-top: 1px solid var(--border-subtle);
    font-size: var(--fs-sm);
  }
  .hint {
    margin: 0;
    color: var(--text-muted);
    font-family: var(--font-ui);
  }
  .line {
    margin: 0;
    white-space: pre-wrap;
    word-break: break-word;
    color: var(--text-primary);
  }
  .line--input {
    color: var(--text-secondary);
  }
  .line--result {
    color: var(--accent-text);
  }
  .line--warn {
    color: var(--warn);
  }
  .line--error {
    color: var(--error);
  }
  .dialog-foot {
    align-items: flex-end;
  }
  .code {
    flex: 1;
    min-width: 0;
    resize: vertical;
    padding: var(--space-1-5) var(--space-2);
    border: 1px solid var(--border-control);
    border-radius: var(--radius-sm);
    background: var(--bg-sunken);
    color: var(--text-primary);
    font-size: var(--fs-sm);
  }
  .code:focus-visible {
    outline: var(--focus-width) solid var(--focus-ring);
    border-color: var(--accent);
  }
</style>
