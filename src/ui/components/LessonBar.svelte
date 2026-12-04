<script lang="ts">
// Lektionsleiste (Task_42): Karte oben links über der Bühne mit Lektion, Schritt k/n, Schritttitel und
// Erklärtext; vor/zurück lädt die Szene des Schritts, Einklappen lässt nur Kopf und Knöpfe stehen.
// Gestaltung: Karte aus dem Design-System (docs/design.md, Abschnitt „Lektionen“), nur Tokens.
import type { Lesson } from "../../gallery/lessons";
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";

let {
  t,
  locale,
  lesson,
  step,
  onStep,
  onClose,
}: {
  t: Translate;
  locale: Locale;
  lesson: Lesson;
  step: number;
  onStep: (delta: -1 | 1) => void;
  onClose: () => void;
} = $props();

let collapsed = $state(false);
const s = $derived(lesson.steps[step]);
const n = $derived(lesson.steps.length);
</script>

<aside class="ed-lesson" aria-label={t("lesson.aria")} data-testid="lesson-bar" data-step={step + 1} data-collapsed={collapsed}>
  <div class="ed-lesson-head">
    <span class="ed-lesson-kicker">{t("lesson.kicker")} · {lesson.title[locale]}</span>
    <button class="icon-btn" type="button" aria-label={collapsed ? t("lesson.expand") : t("lesson.collapse")} aria-expanded={!collapsed} data-testid="lesson-collapse" onclick={() => (collapsed = !collapsed)}>
      <Icon name={collapsed ? "chevDown" : "chevUp"} />
    </button>
    <button class="icon-btn" type="button" aria-label={t("lesson.close")} data-testid="lesson-close" onclick={onClose}>
      <Icon name="close" />
    </button>
  </div>
  {#if s}
    <h4 class="ed-lesson-title" data-testid="lesson-title">{s.title[locale]}</h4>
    {#if !collapsed}
      <p class="ed-lesson-text" data-testid="lesson-text">{s.text[locale]}</p>
    {/if}
  {/if}
  <div class="ed-lesson-foot">
    <button class="btn btn--sm" type="button" disabled={step <= 0} data-testid="lesson-prev" onclick={() => onStep(-1)}>
      <Icon name="chevLeft" />{t("lesson.prev")}
    </button>
    <span class="ed-lesson-count" data-testid="lesson-count">{t("lesson.count", { k: step + 1, n })}</span>
    <button class="btn btn--sm btn--primary" type="button" disabled={step >= n - 1} data-testid="lesson-next" onclick={() => onStep(1)}>
      {t("lesson.next")}<Icon name="chevRight" />
    </button>
  </div>
</aside>
