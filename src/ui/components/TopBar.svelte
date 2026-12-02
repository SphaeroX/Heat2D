<script lang="ts">
import { formatInteger } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import type { Theme } from "../theme/theme";
import Icon from "./Icon.svelte";
import Logo from "./Logo.svelte";

let {
  t,
  locale,
  theme,
  running,
  ready,
  stepCount,
  onToggleTheme,
  onToggleLocale,
  onTogglePlay,
  onReset,
  onStep,
  docName,
  docModified = false,
  canUndo = false,
  canRedo = false,
  onUndo = () => {},
  onRedo = () => {},
  onOpen = () => {},
  onSave = () => {},
}: {
  t: Translate;
  locale: Locale;
  theme: Theme;
  running: boolean;
  ready: boolean;
  stepCount: number;
  onToggleTheme: () => void;
  onToggleLocale: () => void;
  onTogglePlay: () => void;
  onReset: () => void;
  onStep: () => void;
  docName?: string;
  docModified?: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onOpen?: () => void;
  onSave?: () => void;
} = $props();

let fileOpen = $state(false);
function pick(action: () => void) {
  fileOpen = false;
  action();
}
function onMenuKey(e: KeyboardEvent) {
  if (e.key === "Escape") fileOpen = false;
}
</script>

<header class="ed-top">
  <div class="ed-brand"><Logo />{t("app.title")}</div>
  <nav class="menus">
    <div class="menu-anchor">
      <button
        class="btn btn--ghost btn--sm"
        type="button"
        aria-haspopup="menu"
        aria-expanded={fileOpen}
        data-testid="file-menu"
        onclick={() => (fileOpen = !fileOpen)}
        onkeydown={onMenuKey}
      >{t("menu.file")}</button>
      {#if fileOpen}
        <div class="menu file-menu" role="menu" tabindex="-1" onkeydown={onMenuKey}>
          <button class="menu-item" type="button" role="menuitem" data-testid="file-open" onclick={() => pick(onOpen)}>
            {t("file.open")}
          </button>
          <button class="menu-item" type="button" role="menuitem" data-testid="file-save" onclick={() => pick(onSave)}>
            {t("file.save")}
          </button>
        </div>
      {/if}
    </div>
    <button class="btn btn--ghost btn--sm" type="button" disabled>{t("menu.edit")}</button>
    <button class="btn btn--ghost btn--sm" type="button" disabled>{t("menu.view")}</button>
    <button class="btn btn--ghost btn--sm" type="button" disabled>{t("menu.help")}</button>
  </nav>
  <div class="sep-v"></div>
  <button
    class="icon-btn"
    type="button"
    aria-label={t("menu.undo")}
    title={t("menu.undo")}
    disabled={!canUndo}
    data-testid="undo"
    onclick={onUndo}
  >
    <Icon name="undo" />
  </button>
  <button
    class="icon-btn"
    type="button"
    aria-label={t("menu.redo")}
    title={t("menu.redo")}
    disabled={!canRedo}
    data-testid="redo"
    onclick={onRedo}
  >
    <Icon name="redo" />
  </button>
  <div class="ed-doc" data-testid="doc-name">
    <b>{docName || t("app.docName")}</b><span>{docModified ? t("app.docModified") : t("app.docSaved")}</span>
  </div>
  <span class="ed-spacer"></span>
  <div class="time">
    <button class="icon-btn" type="button" aria-label={t("time.reset")} title={t("time.reset")} disabled={!ready} onclick={onReset}>
      <Icon name="reset" />
    </button>
    <button class="icon-btn" type="button" aria-label={t("time.step")} title={t("time.step")} disabled={!ready || running} onclick={onStep}>
      <Icon name="step" />
    </button>
    <button
      class="icon-btn play"
      type="button"
      aria-pressed={running}
      aria-label={running ? t("time.pause") : t("time.play")}
      title={running ? t("time.pause") : t("time.play")}
      disabled={!ready}
      data-testid="play"
      onclick={onTogglePlay}
    >
      <Icon name={running ? "pause" : "play"} />
    </button>
    <div class="time-readout">
      <span class="t" data-testid="step-count">{formatInteger(stepCount, locale)}</span>
      <span class="sub">{t("time.steps")} · {running ? t("time.running") : t("time.paused")}</span>
    </div>
  </div>
  <button class="btn" type="button" disabled><Icon name="steady" />{t("time.steady")}</button>
  <span class="ed-spacer"></span>
  <div class="segmented" role="group" aria-label={t("mode.label")}>
    <button type="button" aria-pressed="true" disabled>{t("mode.interactive")}</button>
    <button type="button" aria-pressed="false" disabled>{t("mode.accurate")}</button>
  </div>
  <span class="badge"><span class="dot"></span>{t("accuracy.label")} <span class="b-state">–</span></span>
  <div class="sep-v"></div>
  <button
    class="icon-btn"
    type="button"
    data-testid="theme-toggle"
    aria-label={theme === "dark" ? t("theme.toggle.toLight") : t("theme.toggle.toDark")}
    title={theme === "dark" ? t("theme.toggle.toLight") : t("theme.toggle.toDark")}
    onclick={onToggleTheme}
  >
    <Icon name={theme === "dark" ? "moon" : "sun"} />
  </button>
  <button
    class="btn btn--ghost btn--sm"
    type="button"
    data-testid="locale-toggle"
    aria-label={t("lang.toggle")}
    title={t("lang.toggle")}
    onclick={onToggleLocale}
  >
    <Icon name="globe" />{locale.toUpperCase()}
  </button>
  <button class="icon-btn" type="button" aria-label={t("menu.settings")} title={t("menu.settings")} disabled>
    <Icon name="gear" />
  </button>
</header>

<style>
  .menus {
    display: flex;
    gap: var(--space-0-5);
  }
  .menu-anchor {
    position: relative;
  }
  .file-menu {
    position: absolute;
    top: calc(100% + var(--space-1));
    left: 0;
  }
  /* Menüeinträge als Buttons: Aussehen kommt aus .menu-item (Design-System) */
  .file-menu .menu-item {
    width: 100%;
    border: 0;
    background: none;
    font: inherit;
    text-align: left;
  }
  .file-menu .menu-item:hover {
    background: var(--bg-hover);
  }
</style>
