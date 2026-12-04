<script lang="ts">
import type { AccuracyVerdict } from "../../sim/balance";
import type { AccuracyMode } from "../../sim/modes";
import type { EditorLayout } from "../editor/layout";
import type { Locale, Translate } from "../i18n/translate";
import type { Theme } from "../theme/theme";
import Icon from "./Icon.svelte";
import Logo from "./Logo.svelte";
import MenuButton, { type MenuEntry } from "./MenuButton.svelte";
import SteadyButton from "./SteadyButton.svelte";
import TimeControls, { type HistoryControl, type Timing } from "./TimeControls.svelte";

let {
  t,
  locale,
  theme,
  layout = "desktop",
  running,
  ready,
  steadyBlocked = null,
  simTime = 0,
  realtimeFactor = Number.NaN,
  timing = undefined,
  history = undefined,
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
  fileEntries = [],
  editEntries = [],
  accuracy = { level: "none", checks: [] },
  accuracyDetail = "",
  mode = "interactive",
  onMode = () => {},
  steady = null,
  onSteady = () => {},
}: {
  t: Translate;
  locale: Locale;
  theme: Theme;
  layout?: EditorLayout;
  running: boolean;
  ready: boolean;
  /** Grund, warum „Stationär lösen“ gesperrt ist (Task_14: Strömung an) */
  steadyBlocked?: string | null;
  simTime?: number;
  realtimeFactor?: number;
  /** Zeitraffer und Zeit-Betriebsart (Task_15) */
  timing?: Timing | undefined;
  /** Verlauf (Task_26) */
  history?: HistoryControl | undefined;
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
  fileEntries?: readonly (MenuEntry | "sep")[];
  editEntries?: readonly (MenuEntry | "sep")[];
  /** Genauigkeitsampel (Task_09) und Begründung als Tooltip */
  accuracy?: AccuracyVerdict;
  accuracyDetail?: string;
  /** Genauigkeitsmodus (Task_11) */
  mode?: AccuracyMode;
  onMode?: (m: AccuracyMode) => void;
  /** „Stationär lösen“ läuft (Fortschritt) bzw. null */
  steady?: { progress: number } | null;
  onSteady?: () => void;
} = $props();

const ACC = $derived(
  {
    ok: { cls: "badge--ok", text: t("accuracy.good") },
    warn: { cls: "badge--warn", text: t("accuracy.check") },
    error: { cls: "badge--error", text: t("accuracy.unreliable") },
    none: { cls: "", text: "–" },
  }[accuracy.level],
);

const tablet = $derived(layout === "tablet-l" || layout === "tablet-p");
const moreEntries = $derived<MenuEntry[]>([
  {
    label: theme === "dark" ? t("theme.toggle.toLight") : t("theme.toggle.toDark"),
    action: onToggleTheme,
    testid: "theme-toggle",
  },
  {
    label: `${t("lang.toggle")} (${locale === "de" ? "EN" : "DE"})`,
    action: onToggleLocale,
    testid: "locale-toggle",
  },
]);
</script>

<header class="ed-top">
  <div class="ed-brand"><Logo />{#if !tablet}{t("app.title")}{/if}</div>
  {#if tablet}
    <MenuButton entries={[...fileEntries, "sep", ...editEntries]} label={t("menu.main")} btnClass="icon-btn" testid="file-menu">
      <Icon name="menu" />
    </MenuButton>
  {:else}
    <nav class="menus">
      <MenuButton entries={fileEntries} label={t("menu.file")} testid="file-menu">{t("menu.file")}</MenuButton>
      <MenuButton entries={editEntries} label={t("menu.edit")} testid="edit-menu">{t("menu.edit")}</MenuButton>
      <button class="btn btn--ghost btn--sm" type="button" disabled>{t("menu.view")}</button>
      <button class="btn btn--ghost btn--sm" type="button" disabled>{t("menu.help")}</button>
    </nav>
  {/if}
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
  {#if layout !== "tablet-p"}
    <TimeControls {t} {locale} {running} {ready} {simTime} {realtimeFactor} {timing} {history} {onTogglePlay} {onReset} {onStep} />
    <SteadyButton {t} {locale} {ready} blockedReason={steadyBlocked} {steady} {onSteady} />
    <span class="ed-spacer"></span>
  {/if}
  <div class="segmented" role="group" aria-label={t("mode.label")} data-testid="mode">
    <button
      type="button"
      aria-pressed={mode === "interactive"}
      data-testid="mode-interactive"
      onclick={() => onMode("interactive")}>{t("mode.interactive")}</button
    >
    <button
      type="button"
      aria-pressed={mode === "accurate"}
      data-testid="mode-accurate"
      onclick={() => onMode("accurate")}>{t("mode.accurate")}</button
    >
  </div>
  <span class="badge {ACC.cls}" data-testid="accuracy" data-level={accuracy.level} title={accuracyDetail || undefined}>
    <span class="dot"></span>{t("accuracy.label")} <span class="b-state">{ACC.text}</span>
  </span>
  <div class="sep-v"></div>
  {#if tablet}
    <MenuButton entries={moreEntries} label={t("menu.more")} btnClass="icon-btn" align="right" testid="more-menu">
      <Icon name="more" />
    </MenuButton>
  {:else}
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
  {/if}
</header>

<style>
  .menus {
    display: flex;
    gap: var(--space-0-5);
  }
</style>
