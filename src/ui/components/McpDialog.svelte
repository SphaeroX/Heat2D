<script lang="ts">
// KI-Verbindung (MCP, Task_19): die App verbindet sich mit dem lokalen MCP-Server erst, wenn der Nutzer hier
// „Verbinden und erlauben“ wählt (Zustimmung). Port änderbar, Status mit Fehlertext, Trennen jederzeit.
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
      <p>{t("mcp.intro")}</p>
      <p>{t("mcp.consent")}</p>
      <div class="field-row">
        <label class="label" for="mcp-port">{t("mcp.port")}</label>
        <div class="input-wrap" class:is-error={!portOk}>
          <input
            id="mcp-port"
            class="input input--num"
            inputmode="numeric"
            bind:value={portText}
            disabled={status === "connected" || status === "connecting"}
            data-testid="mcp-port"
          />
        </div>
      </div>
      <p class="status" class:status--ok={status === "connected"} class:status--error={status === "error"} data-testid="mcp-status">
        {statusText}
      </p>
      <p class="help">{t("mcp.help")}</p>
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
