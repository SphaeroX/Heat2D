<script lang="ts">
import type { Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";

let { t }: { t: Translate } = $props();
</script>

<section class="ed-bottom">
  <div>
    <div class="panel-head">{t("bottom.sensors")}</div>
    <div class="ed-empty"><Icon name="thermo" /><b>{t("bottom.sensorsEmpty")}</b></div>
  </div>
  <div>
    <div class="panel-head">{t("bottom.graph")}</div>
    <div class="ed-empty">{t("bottom.graphEmpty")}</div>
  </div>
  <div>
    <div class="panel-head">{t("bottom.balance")}</div>
    <div class="ed-empty"><Icon name="balance" /><span>{t("bottom.balanceEmpty")}</span></div>
  </div>
</section>
