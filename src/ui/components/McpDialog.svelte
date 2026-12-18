<script lang="ts">
// KI-Verbindung (MCP, Task_19): die App verbindet sich mit dem lokalen MCP-Server erst, wenn der Nutzer hier
// „Verbinden und erlauben“ wählt (Zustimmung). Port änderbar, Status mit Fehlertext, Trennen jederzeit.
// Verbunden: klarer Status mit Trennen. Nicht verbunden: kopierfertiger Prompt, mit dem ein Assistent (z. B. Claude)
// den Server per `npx -y heat2d-mcp` einrichtet und Heat2D gekoppelt öffnet.
// Gestaltung: Dialog-Komponenten aus dem Design-System, nur Tokens.
import type { LinkStatus } from "../../api/mcp-link";
import type { Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";

let {
  t,
  status,
  error,
  calls,
  port,
  onConnect,
  onDisconnect,
  onClose,
}: {
  t: Translate;
  status: LinkStatus;
  error: string;
  calls: number;
  port: number;
  onConnect: (port: number) => void;
  onDisconnect: () => void;
  onClose: () => void;
} = $props();

let portText = $state("");
$effect.pre(() => {
  portText = String(port);
});
const portValue = $derived(Number(portText));
const portOk = $derived(Number.isInteger(portValue) && portValue > 0 && portValue < 65536);
const statusText = $derived(
  status === "connected"
    ? t("mcp.connected", { n: calls })
    : status === "connecting"
      ? t("mcp.connecting")
      : status === "error"
        ? error
        : t("mcp.disconnected"),
);

const linked = $derived(status === "connected");
const setupPrompt = $derived(t("mcp.setupPrompt"));
let copied = $state(false);

async function copyPrompt() {
  try {
    await navigator.clipboard.writeText(setupPrompt);
    copied = true;
    setTimeout(() => (copied = false), 2000);
  } catch {
    copied = false;
  }
}

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") {
    e.preventDefault();
    onClose();
  }
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="ed-scrim" onkeydown={onKey} onpointerdown={(e) => e.target === e.currentTarget && onClose()}>
  <div class="dialog" role="dialog" aria-modal="true" aria-label={t("mcp.title")} data-testid="mcp-dialog">
    <div class="dialog-head">
      {t("mcp.title")}
      <button class="icon-btn" type="button" aria-label={t("console.close")} data-testid="mcp-close" onclick={onClose}>
        <Icon name="close" />
      </button>
    </div>
    <div class="dialog-body">
      {#if linked}
        <p class="status status--ok" data-testid="mcp-status">{statusText}</p>
        <p data-testid="mcp-connected-info">{t("mcp.connectedInfo")}</p>
      {:else}
        <p>{t("mcp.intro")}</p>
        <section class="setup" aria-labelledby="mcp-setup-title" data-testid="mcp-setup">
          <h3 class="label" id="mcp-setup-title">{t("mcp.setupTitle")}</h3>
          <p class="help">{t("mcp.setupText")}</p>
          <textarea
            class="code mono"
            rows="7"
            readonly
            value={setupPrompt}
            aria-labelledby="mcp-setup-title"
            data-testid="mcp-setup-prompt"
          ></textarea>
          <div>
            <button class="btn" type="button" data-testid="mcp-setup-copy" onclick={copyPrompt}>
              {copied ? t("mcp.setupCopied") : t("mcp.setupCopy")}
            </button>
          </div>
        </section>
        <p>{t("mcp.consent")}</p>
        <div class="field-row">
          <label class="label" for="mcp-port">{t("mcp.port")}</label>
          <div class="input-wrap" class:is-error={!portOk}>
            <input
              id="mcp-port"
              class="input input--num"
              inputmode="numeric"
              bind:value={portText}
              disabled={status === "connecting"}
              data-testid="mcp-port"
            />
          </div>
        </div>
        <p class="status" class:status--error={status === "error"} data-testid="mcp-status">
          {statusText}
        </p>
        <p class="help">{t("mcp.help")}</p>
      {/if}
    </div>
    <div class="dialog-foot">
      {#if status === "connected" || status === "connecting"}
        <button class="btn btn--danger" type="button" data-testid="mcp-disconnect" onclick={onDisconnect}>{t("mcp.disconnect")}</button>
      {:else}
        <button class="btn btn--primary" type="button" disabled={!portOk} data-testid="mcp-connect" onclick={() => onConnect(portValue)}>
          {t("mcp.connect")}
        </button>
      {/if}
    </div>
  </div>
</div>

<style>
  p {
    margin: 0;
  }
  h3 {
    margin: 0;
  }
  .setup {
    display: grid;
    gap: var(--space-2);
  }
  .setup textarea {
    width: 100%;
    resize: vertical;
    font-size: var(--fs-sm);
    font-weight: var(--fw-regular);
  }
  .status {
    color: var(--text-primary);
    font-weight: var(--fw-medium);
  }
  .status--ok {
    color: var(--ok);
  }
  .status--error {
    color: var(--error);
  }
</style>
