<script lang="ts">
import { COLORMAPS } from "../../render/colormap";

// Logo aus docs/design/haupt-editor.html; Farben sind Inferno-Stützstellen (Feldfarben, keine UI-Tokens).
const c = COLORMAPS.inferno;
</script>

<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
  <rect x="1" y="1" width="18" height="18" rx="4" fill={c[1]} />
  <circle cx="8" cy="12" r="5" fill={c[5]} />
  <circle cx="8" cy="12" r="2.4" fill={c[7]} />
  <path d="M13 4v8" stroke={c[9]} stroke-width="1.6" stroke-linecap="round" />
</svg>
