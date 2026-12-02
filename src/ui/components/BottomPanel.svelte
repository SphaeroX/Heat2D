<script lang="ts">
import type { Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";

let {
  t,
  collapsible = false,
  collapsed = $bindable(false),
}: { t: Translate; collapsible?: boolean; collapsed?: boolean } = $props();
</script>

<section class="ed-bottom">
  <div>
    <div class="panel-head">
      {#if collapsible}
        <button
          class="icon-btn"
          type="button"
          aria-expanded={!collapsed}
          aria-label={t("bottom.collapse")}
          title={t("bottom.collapse")}
          data-testid="bottom-collapse"
          onclick={() => (collapsed = !collapsed)}
        >
          <Icon name={collapsed ? "chevUp" : "chevDown"} />
        </button>
      {/if}
      {t("bottom.sensors")}
    </div>
    {#if !collapsed}<div class="ed-empty"><Icon name="thermo" /><b>{t("bottom.sensorsEmpty")}</b></div>{/if}
  </div>
  <div>
    <div class="panel-head">{t("bottom.graph")}</div>
    {#if !collapsed}<div class="ed-empty">{t("bottom.graphEmpty")}</div>{/if}
  </div>
  <div>
    <div class="panel-head">{t("bottom.balance")}</div>
    {#if !collapsed}<div class="ed-empty"><Icon name="balance" /><span>{t("bottom.balanceEmpty")}</span></div>{/if}
  </div>
</section>
