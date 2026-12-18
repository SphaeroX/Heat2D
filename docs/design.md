# Design – Heat2D

> Wann lesen: bevor du an der Oberfläche arbeitest (Komponenten, Layout, Farben, Feld-Overlays). Maschinenlesbare Zusammenfassung des abgenommenen Designs.

**Status:** Abnahme per Delegation am 2026-12-02 (Nutzer: „Du darfst die Entscheidungen etc. selber treffen.“); finale Sichtprüfung durch den Nutzer steht aus, Änderungen sind möglich. Details: `Roadmap/README.md`, Abschnitt "Design-Referenz".

**Quellen (verbindlich, bei Widerspruch gilt die HTML-Datei):**

- Design-System (Task_01): [`docs/design/design-system.html`](design/design-system.html)
- Haupt-Editor (Task_02): [`docs/design/haupt-editor.html`](design/haupt-editor.html)

Beide Dateien sind eigenständig (keine Netzabhängigkeit) und enthalten denselben Token- und Komponenten-CSS-Block (Marker `=== HEAT2D TOKENS ===` und `=== HEAT2D BASE + KOMPONENTEN ===`). Dieser Block ist die Vorlage für die zentrale Token-Datei im Code (Task_03). Gestaltungswerte im Code kommen ausschließlich aus diesen Tokens.

## Grundsätze

1. **Das Feld ist der Star.** UI-Chrome ist neutralgrau mit leichtem Blaustich, ohne Verläufe, Glas oder Deko. Keine Animation über dem Feld.
2. **Overlays auf dem Feld sind achromatisch:** Kern `--overlay-ink` (weiß), 1 px Halo `--overlay-halo` (schwarz). Gilt für Körperkonturen, Auswahl, Griffe, Sensor-Pins, Isothermen, Wärmestrompfeile, Stromlinien. Wert-Chips auf dem Feld sind in beiden Themes dunkel (`--overlay-chip` mit 88 % Deckkraft, Text `--overlay-chip-text`). **Ausnahmen: Materialfarben (Task_25) und die Hilfslinien des Objektfangs (Task_49, nur während einer Geste, 1 px `--accent` auf hellem Halo).** Sie erscheinen in der Mischung nur als schmaler Saum (≤ 4 px) innen an der Kontur; das Muster im Körper ist achromatisch (Doppelstrich, höchstens halb so deckend wie die Isothermen) und lässt ≥ 75 % des Körperinneren frei. Nur die Ansicht „Material“ zeigt Materialfarben als Fläche – dort gibt es keine Temperaturfarben.
3. **UI-Semantikfarben (ok/warn/error, Akzent, Serienfarben) erscheinen nie als Fläche auf dem Feld**, nur in Panels, Badges, Graphen und als kleines Kennfarben-Quadrat im Sensor-Chip.
4. **Zustand nie nur über Farbe:** Ampel = Form (Kreis ok, Dreieck warn, Quadrat error) + Text; Sensoren tragen IDs (T1, Q1, U1).
5. **Jede Zahl mit Einheit**, Tabellenziffern (`font-variant-numeric: tabular-nums`), DE: Dezimalkomma und schmales geschütztes Leerzeichen (U+202F) als Tausendertrenner; EN: Punkt und Komma.
6. **Dicht mit Maus, groß mit Finger:** gleiche Komponenten, Dichte über Tokens (`[data-density="touch"]`, automatisch bei `pointer: coarse`).
7. **Ruhiger Start:** leere Szene zeigt Feld bei Umgebungstemperatur, eine Hinweis-Karte, Leerzustände statt Nullen.
8. Dunkles Theme ist Standard beim ersten Start; Einstellung „System/Dunkel/Hell“.

## Tokens

Theme-Umschaltung über `data-theme="dark|light"` auf einem beliebigen Container (verschachtelbar), Standard `:root` = dunkel.

### Farb-Tokens

| Token | Dunkel | Hell | Verwendung |
|---|---|---|---|
| `--bg-app` | `#0F1115` | `#E6E8EC` | App-Hintergrund, Fläche hinter Panels |
| `--bg-canvas` | `#0A0C0F` | `#D3D7DD` | Umgebung des Simulationsfelds (Canvas-Bereich) |
| `--bg-panel` | `#181B20` | `#F5F6F8` | Panels, Leisten, Inspector |
| `--bg-raised` | `#20242B` | `#FFFFFF` | Karten, Popover, Menüs, Dialoge |
| `--bg-sunken` | `#121418` | `#FFFFFF` | Eingabefelder, Graph-Fläche |
| `--bg-hover` | `#272C34` | `#EBEDF1` | Hover-Hintergrund für Zeilen, Ghost-Buttons, Werkzeuge |
| `--bg-active` | `#303641` | `#DFE3E9` | Gedrückt (active) |
| `--bg-selected` | `#1C2D48` | `#DCE8FD` | Ausgewählte Listenzeile, aktives Werkzeug |
| `--border-subtle` | `#2A2F37` | `#D9DCE2` | Trennlinien, Panel-Kanten (dekorativ, kein Kontrastzwang) |
| `--border-control` | `#6C7481` | `#848C98` | Rahmen von Eingabefeldern, Checkboxen, Slidern (mind. 3:1) |
| `--text-primary` | `#E7E9EC` | `#1A1E24` | Haupttext, Werte |
| `--text-secondary` | `#AAB1BC` | `#48505B` | Beschriftungen (Labels), Einheiten |
| `--text-muted` | `#9AA2AE` | `#59616D` | Hilfstexte, Achsenbeschriftung |
| `--text-disabled` | `#5B626C` | `#A2A8B1` | Deaktivierte Texte (von WCAG ausgenommen) |
| `--text-on-accent` | `#FFFFFF` | `#FFFFFF` | Text auf Akzentfläche (Primär-Button) |
| `--accent` | `#2F6FE0` | `#2160D4` | Primäraktion, aktive Zustände, Slider-Füllung |
| `--accent-hover` | `#2B66D2` | `#1B55C0` | Primär-Button hover |
| `--accent-active` | `#2559B8` | `#174AA8` | Primär-Button gedrückt |
| `--accent-text` | `#7DB0FF` | `#1D56C0` | Akzent als Text/Icon (Links, aktives Werkzeug-Icon) |
| `--focus-ring` | `#8AB8FF` | `#2160D4` | Tastatur-Fokusrahmen (2 px) |
| `--ok` | `#4CC38A` | `#17744A` | Ampel grün, Erfolg |
| `--ok-subtle` | `#15301F` | `#DDF3E6` | Hintergrund für OK-Badge/Toast |
| `--warn` | `#E8B043` | `#895808` | Ampel gelb, Warnung |
| `--warn-subtle` | `#33280F` | `#FBEFD6` | Hintergrund für Warn-Badge/Toast |
| `--error` | `#FF6B63` | `#B82A24` | Ampel rot, Fehler, ungültige Eingabe |
| `--error-subtle` | `#3A1A19` | `#FBE1DF` | Hintergrund für Fehler-Badge/Toast |
| `--series-1` | `#6CB6FF` | `#1F6FD1` | Graph-Serie 1 / Sensor-Kennfarbe |
| `--series-2` | `#F5A35C` | `#B0560D` | Graph-Serie 2 |
| `--series-3` | `#C69CF5` | `#7D4BC4` | Graph-Serie 3 |
| `--series-4` | `#4FD1B5` | `#0B7A66` | Graph-Serie 4 |
| `--series-5` | `#F07FA9` | `#C23A72` | Graph-Serie 5 |
| `--series-6` | `#D8D26A` | `#7A7414` | Graph-Serie 6 |
| `--overlay-ink` | `#FFFFFF` | `#FFFFFF` | Zeichnungen auf dem Feld (Konturen, Pfeile, Marker): Kern |
| `--overlay-halo` | `#000000` | `#000000` | Zeichnungen auf dem Feld: Halo, 1 px außen |
| `--overlay-chip` | `#0F1115` | `#0F1115` | Wert-Chips auf dem Feld (88 % Deckkraft), in beiden Themes dunkel |
| `--overlay-chip-text` | `#E7E9EC` | `#E7E9EC` | Text in Wert-Chips auf dem Feld |
| `--scrim` | `rgba(5, 7, 10, 0.62)` | `rgba(20, 24, 30, 0.38)` | Abdunklung hinter Dialogen und Sheets |

### Schatten (Ebenen)

| Token | Dunkel | Hell | Verwendung |
|---|---|---|---|
| `--shadow-1` | `0 1px 2px rgba(0, 0, 0, 0.45)` | `0 1px 2px rgba(16, 24, 40, 0.10)` | Leichte Abhebung: Chips, schwebende Gruppen |
| `--shadow-2` | `0 6px 16px rgba(0, 0, 0, 0.50)` | `0 6px 16px rgba(16, 24, 40, 0.14)` | Menüs, Popover, Tooltips, Toasts |
| `--shadow-3` | `0 18px 48px rgba(0, 0, 0, 0.60)` | `0 18px 48px rgba(16, 24, 40, 0.22)` | Dialoge, Bottom-Sheets |

### Theme-unabhängige Tokens

| Token | Wert | Verwendung |
|---|---|---|
| `--font-ui` | `"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "SF Pro Text", Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif` | UI-Schrift (Systemschrift, kein Download) |
| `--font-mono` | `"Cascadia Mono", "Cascadia Code", ui-monospace, "SF Mono", Menlo, Consolas, "Roboto Mono", monospace` | Simulierte Zeit, Skriptkonsole, Code |
| `--fs-xs` | `11px` | Achsen, Chips auf dem Feld, Statusleiste |
| `--fs-sm` | `12px` | Standard-UI-Text (dicht), Labels, Inputs |
| `--fs-md` | `13px` | Panel-Überschriften, Menüs, Dialog-Text |
| `--fs-lg` | `15px` | Dialog-Titel, Leerzustand-Titel |
| `--fs-xl` | `18px` | Große Messwerte (Zeitanzeige im Touch-Modus) |
| `--lh-xs` | `16px` | Zeilenhöhe zu fs-xs |
| `--lh-sm` | `16px` | Zeilenhöhe zu fs-sm |
| `--lh-md` | `18px` | Zeilenhöhe zu fs-md |
| `--lh-lg` | `20px` | Zeilenhöhe zu fs-lg |
| `--lh-xl` | `24px` | Zeilenhöhe zu fs-xl |
| `--fw-regular` | `400` | Fließtext, Werte |
| `--fw-medium` | `500` | Buttons, Tabs, Labels von Abschnitten |
| `--fw-semibold` | `600` | Überschriften, hervorgehobene Werte |
| `--space-0-5` | `2px` |  |
| `--space-1` | `4px` |  |
| `--space-1-5` | `6px` |  |
| `--space-2` | `8px` |  |
| `--space-3` | `12px` |  |
| `--space-4` | `16px` |  |
| `--space-5` | `20px` |  |
| `--space-6` | `24px` |  |
| `--space-8` | `32px` |  |
| `--space-12` | `48px` |  |
| `--radius-xs` | `2px` | Chips auf dem Feld, Tastenkürzel |
| `--radius-sm` | `4px` | Buttons, Inputs, Werkzeuge |
| `--radius-md` | `6px` | Menüs, Toasts, Karten |
| `--radius-lg` | `8px` | Dialoge, Sheets |
| `--radius-full` | `999px` | Badges, Schalter, Sensor-Marker |
| `--control-h` | `28px` | Höhe Buttons/Inputs (Maus, pointer: fine) |
| `--control-h-sm` | `24px` | Kompakte Controls (Statusleiste, Tabellen) |
| `--touch-target` | `44px` | Minimale Trefferfläche bei pointer: coarse (Finger/Stift) |
| `--touch-gap` | `8px` | Mindestabstand zwischen Touch-Zielen |
| `--hit-min` | `24px` | Minimale Trefferfläche bei Maus (WCAG 2.5.8) |
| `--tool-size` | `36px` | Werkzeug-Button in der Werkzeugleiste (Maus) |
| `--icon-size` | `16px` | Icon-Größe (Maus) |
| `--icon-stroke` | `1.5` | Strichstärke der Icons im 16er-Raster |
| `--focus-width` | `2px` | Fokusrahmen-Stärke |
| `--focus-offset` | `2px` | Abstand Fokusrahmen |
| `--dur-fast` | `80ms` | Hover, Press |
| `--dur-base` | `160ms` | Aufklappen, Menüs |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | Standard-Kurve |
| `--z-overlay` | `10` | Feld-Overlays (Marker, Auswahl) |
| `--z-panel` | `20` | Panels |
| `--z-popover` | `40` | Menüs, Popover |
| `--z-toast` | `50` | Toasts |
| `--z-dialog` | `60` | Dialoge |
| `--z-tooltip` | `70` | Tooltips |

### Touch-Dichte (`[data-density="touch"]`, automatisch bei `pointer: coarse`)

| Token | Wert |
|---|---|
| `--control-h` | `44px` |
| `--control-h-sm` | `36px` |
| `--tool-size` | `48px` |
| `--icon-size` | `20px` |
| `--fs-sm` | `13px` |
| `--lh-sm` | `18px` |

### Geprüfte Kontraste (WCAG 2.1 AA)

| Vordergrund | Hintergrund | Art | Soll | Dunkel | Hell |
|---|---|---|---|---|---|
| `--text-primary` | `--bg-panel` | Text | ≥ 4.5 | 14.19 | 15.47 |
| `--text-primary` | `--bg-raised` | Text | ≥ 4.5 | 12.80 | 16.73 |
| `--text-primary` | `--bg-sunken` | Text | ≥ 4.5 | 15.16 | 16.73 |
| `--text-primary` | `--bg-hover` | Text | ≥ 4.5 | 11.54 | 14.27 |
| `--text-primary` | `--bg-active` | Text | ≥ 4.5 | 9.98 | 12.99 |
| `--text-primary` | `--bg-selected` | Text | ≥ 4.5 | 11.37 | 13.55 |
| `--text-primary` | `--bg-canvas` | Text | ≥ 4.5 | 16.10 | 11.58 |
| `--text-secondary` | `--bg-panel` | Text | ≥ 4.5 | 7.99 | 7.54 |
| `--text-secondary` | `--bg-raised` | Text | ≥ 4.5 | 7.21 | 8.16 |
| `--text-secondary` | `--bg-hover` | Text | ≥ 4.5 | 6.50 | 6.96 |
| `--text-secondary` | `--bg-active` | Text | ≥ 4.5 | 5.62 | 6.33 |
| `--text-secondary` | `--bg-selected` | Text | ≥ 4.5 | 6.40 | 6.61 |
| `--text-secondary` | `--bg-canvas` | Text | ≥ 4.5 | 9.07 | 5.65 |
| `--text-muted` | `--bg-panel` | Text | ≥ 4.5 | 6.70 | 5.79 |
| `--text-muted` | `--bg-raised` | Text | ≥ 4.5 | 6.05 | 6.26 |
| `--text-muted` | `--bg-sunken` | Text | ≥ 4.5 | 7.16 | 6.26 |
| `--text-muted` | `--bg-hover` | Text | ≥ 4.5 | 5.45 | 5.34 |
| `--text-muted` | `--bg-active` | Text | ≥ 4.5 | 4.71 | 4.86 |
| `--accent-text` | `--bg-panel` | Text | ≥ 4.5 | 7.83 | 6.18 |
| `--accent-text` | `--bg-raised` | Text | ≥ 4.5 | 7.06 | 6.68 |
| `--accent-text` | `--bg-selected` | Text | ≥ 4.5 | 6.27 | 5.41 |
| `--text-on-accent` | `--accent` | Text | ≥ 4.5 | 4.70 | 5.69 |
| `--text-on-accent` | `--accent-hover` | Text | ≥ 4.5 | 5.34 | 6.76 |
| `--text-on-accent` | `--accent-active` | Text | ≥ 4.5 | 6.56 | 8.14 |
| `--ok` | `--bg-panel` | Text | ≥ 4.5 | 7.79 | 5.34 |
| `--ok` | `--ok-subtle` | Text | ≥ 4.5 | 6.43 | 4.96 |
| `--warn` | `--bg-panel` | Text | ≥ 4.5 | 8.81 | 5.61 |
| `--warn` | `--warn-subtle` | Text | ≥ 4.5 | 7.39 | 5.32 |
| `--error` | `--bg-panel` | Text | ≥ 4.5 | 6.19 | 5.72 |
| `--error` | `--error-subtle` | Text | ≥ 4.5 | 5.62 | 4.99 |
| `--error` | `--bg-sunken` | Text | ≥ 4.5 | 6.62 | 6.19 |
| `--text-primary` | `--ok-subtle` | Text | ≥ 4.5 | 11.71 | 14.37 |
| `--text-primary` | `--warn-subtle` | Text | ≥ 4.5 | 11.90 | 14.68 |
| `--text-primary` | `--error-subtle` | Text | ≥ 4.5 | 12.87 | 13.49 |
| `--overlay-chip-text` | `--overlay-chip` | Text | ≥ 4.5 | 15.54 | 15.54 |
| `--border-control` | `--bg-panel` | UI | ≥ 3 | 3.66 | 3.14 |
| `--border-control` | `--bg-sunken` | UI | ≥ 3 | 3.91 | 3.39 |
| `--border-control` | `--bg-raised` | UI | ≥ 3 | 3.30 | 3.39 |
| `--focus-ring` | `--bg-panel` | UI | ≥ 3 | 8.53 | 5.27 |
| `--focus-ring` | `--bg-app` | UI | ≥ 3 | 9.34 | 4.64 |
| `--focus-ring` | `--bg-raised` | UI | ≥ 3 | 7.70 | 5.69 |
| `--focus-ring` | `--bg-canvas` | UI | ≥ 3 | 9.68 | 3.94 |
| `--accent` | `--bg-panel` | UI | ≥ 3 | 3.68 | 5.27 |
| `--accent` | `--bg-sunken` | UI | ≥ 3 | 3.93 | 5.69 |
| `--series-1` | `--bg-sunken` | UI | ≥ 3 | 8.58 | 4.94 |
| `--series-2` | `--bg-sunken` | UI | ≥ 3 | 9.02 | 5.02 |
| `--series-3` | `--bg-sunken` | UI | ≥ 3 | 8.32 | 5.71 |
| `--series-4` | `--bg-sunken` | UI | ≥ 3 | 9.76 | 5.26 |
| `--series-5` | `--bg-sunken` | UI | ≥ 3 | 7.30 | 5.07 |
| `--series-6` | `--bg-sunken` | UI | ≥ 3 | 11.72 | 4.84 |

### Feldfarbskalen (Stützstellen, gleichmäßig verteilt von 0 bis 1, lineare Interpolation)

- **`inferno`** – Inferno (Standard); wahrnehmungslinear, Standard für Temperatur: `#000004`, `#1B0C41`, `#4A0C6B`, `#781C6D`, `#A52C60`, `#CF4446`, `#ED6925`, `#FB9B06`, `#F7D13D`, `#FCFFA4`
- **`viridis`** – Viridis; wahrnehmungslinear, Standard für Geschwindigkeitsbetrag, fest für Markierung (Task_60) und Feuchte-Ansichten (Task_61): `#440154`, `#482878`, `#3E4989`, `#31688E`, `#26828E`, `#1F9E89`, `#35B779`, `#6ECE58`, `#B5DE2B`, `#FDE725`
- **`cividis`** – Cividis (farbfehlsichtig); wahrnehmungslinear, für Rot-Grün-Schwäche optimiert: `#00224E`, `#123570`, `#3B496C`, `#575D6D`, `#707173`, `#8A8678`, `#A59C74`, `#C3B369`, `#E1CC55`, `#FEE838`
- **`waermebild`** – Wärmebild (Iron); IR-Kamera-Look; Helligkeit monoton steigend, nicht streng wahrnehmungslinear: `#000000`, `#1E0B57`, `#4E0C8C`, `#8A1A8D`, `#C1306E`, `#E55A35`, `#F68C0F`, `#FBC02D`, `#FDE98A`, `#FFFFFF`
- **`graustufen`** – Graustufen (Task_42); unbunt, Stützstellen gleichabständig in CIE L* von 0 bis 100 (wahrnehmungslinear), für Druck und Schwarz-Weiß-Kopien; im Dropdown nach den Farbskalen: `#000000`, `#1E1E1E`, `#353535`, `#4E4E4E`, `#696969`, `#858585`, `#A2A2A2`, `#C0C0C0`, `#DFDFDF`, `#FFFFFF`
- **`differenz`** – Differenz (Task_52); divergierend (ColorBrewer RdBu, umgekehrt), nur für das Differenzfeld T_Variante − T_Bezug: Mitte unbunt = 0 K, kälter blau, wärmer rot, Bereich symmetrisch ±max|ΔT|; nicht im Farbskalen-Dropdown: `#2166AC`, `#4393C3`, `#92C5DE`, `#D1E5F0`, `#F7F7F7`, `#FDDBC7`, `#F4A582`, `#D6604D`, `#B2182B`

### CSS-Block (direkt übernehmbar)

```css
/* === HEAT2D TOKENS (generiert, identisch in beiden Design-Dateien und docs/design.md) === */
:root {
  --font-ui: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "SF Pro Text", Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif;
  --font-mono: "Cascadia Mono", "Cascadia Code", ui-monospace, "SF Mono", Menlo, Consolas, "Roboto Mono", monospace;
  --fs-xs: 11px;
  --fs-sm: 12px;
  --fs-md: 13px;
  --fs-lg: 15px;
  --fs-xl: 18px;
  --lh-xs: 16px;
  --lh-sm: 16px;
  --lh-md: 18px;
  --lh-lg: 20px;
  --lh-xl: 24px;
  --fw-regular: 400;
  --fw-medium: 500;
  --fw-semibold: 600;
  --space-0-5: 2px;
  --space-1: 4px;
  --space-1-5: 6px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --space-12: 48px;
  --radius-xs: 2px;
  --radius-sm: 4px;
  --radius-md: 6px;
  --radius-lg: 8px;
  --radius-full: 999px;
  --control-h: 28px;
  --control-h-sm: 24px;
  --touch-target: 44px;
  --touch-gap: 8px;
  --hit-min: 24px;
  --tool-size: 36px;
  --icon-size: 16px;
  --icon-stroke: 1.5;
  --focus-width: 2px;
  --focus-offset: 2px;
  --dur-fast: 80ms;
  --dur-base: 160ms;
  --ease-standard: cubic-bezier(0.2, 0, 0, 1);
  --z-overlay: 10;
  --z-panel: 20;
  --z-popover: 40;
  --z-toast: 50;
  --z-dialog: 60;
  --z-tooltip: 70;
}
:root, [data-theme="dark"] {
  color-scheme: dark;
  --bg-app: #0F1115;
  --bg-canvas: #0A0C0F;
  --bg-panel: #181B20;
  --bg-raised: #20242B;
  --bg-sunken: #121418;
  --bg-hover: #272C34;
  --bg-active: #303641;
  --bg-selected: #1C2D48;
  --border-subtle: #2A2F37;
  --border-control: #6C7481;
  --text-primary: #E7E9EC;
  --text-secondary: #AAB1BC;
  --text-muted: #9AA2AE;
  --text-disabled: #5B626C;
  --text-on-accent: #FFFFFF;
  --accent: #2F6FE0;
  --accent-hover: #2B66D2;
  --accent-active: #2559B8;
  --accent-text: #7DB0FF;
  --focus-ring: #8AB8FF;
  --ok: #4CC38A;
  --ok-subtle: #15301F;
  --warn: #E8B043;
  --warn-subtle: #33280F;
  --error: #FF6B63;
  --error-subtle: #3A1A19;
  --series-1: #6CB6FF;
  --series-2: #F5A35C;
  --series-3: #C69CF5;
  --series-4: #4FD1B5;
  --series-5: #F07FA9;
  --series-6: #D8D26A;
  --overlay-ink: #FFFFFF;
  --overlay-halo: #000000;
  --overlay-chip: #0F1115;
  --overlay-chip-text: #E7E9EC;
  --scrim: rgba(5, 7, 10, 0.62);
  --shadow-1: 0 1px 2px rgba(0, 0, 0, 0.45);
  --shadow-2: 0 6px 16px rgba(0, 0, 0, 0.50);
  --shadow-3: 0 18px 48px rgba(0, 0, 0, 0.60);
}
[data-theme="light"] {
  color-scheme: light;
  --bg-app: #E6E8EC;
  --bg-canvas: #D3D7DD;
  --bg-panel: #F5F6F8;
  --bg-raised: #FFFFFF;
  --bg-sunken: #FFFFFF;
  --bg-hover: #EBEDF1;
  --bg-active: #DFE3E9;
  --bg-selected: #DCE8FD;
  --border-subtle: #D9DCE2;
  --border-control: #848C98;
  --text-primary: #1A1E24;
  --text-secondary: #48505B;
  --text-muted: #59616D;
  --text-disabled: #A2A8B1;
  --text-on-accent: #FFFFFF;
  --accent: #2160D4;
  --accent-hover: #1B55C0;
  --accent-active: #174AA8;
  --accent-text: #1D56C0;
  --focus-ring: #2160D4;
  --ok: #17744A;
  --ok-subtle: #DDF3E6;
  --warn: #895808;
  --warn-subtle: #FBEFD6;
  --error: #B82A24;
  --error-subtle: #FBE1DF;
  --series-1: #1F6FD1;
  --series-2: #B0560D;
  --series-3: #7D4BC4;
  --series-4: #0B7A66;
  --series-5: #C23A72;
  --series-6: #7A7414;
  --overlay-ink: #FFFFFF;
  --overlay-halo: #000000;
  --overlay-chip: #0F1115;
  --overlay-chip-text: #E7E9EC;
  --scrim: rgba(20, 24, 30, 0.38);
  --shadow-1: 0 1px 2px rgba(16, 24, 40, 0.10);
  --shadow-2: 0 6px 16px rgba(16, 24, 40, 0.14);
  --shadow-3: 0 18px 48px rgba(16, 24, 40, 0.22);
}
[data-density="touch"] {
  --control-h: 44px;
  --control-h-sm: 36px;
  --tool-size: 48px;
  --icon-size: 20px;
  --fs-sm: 13px;
  --lh-sm: 18px;
}
@media (pointer: coarse) {
  :root:not([data-density="mouse"]) {
    --control-h: 44px;
    --control-h-sm: 36px;
    --tool-size: 48px;
    --icon-size: 20px;
    --fs-sm: 13px;
    --lh-sm: 18px;
  }
}
/* === ENDE TOKENS === */
```

## Typografie

| Rolle | Token | Größe/Zeile | Gewicht |
|---|---|---|---|
| Messwert groß (Touch-Zeitanzeige) | `--fs-xl` | 18/24 | 600 |
| Dialog-Titel, Leerzustand-Titel | `--fs-lg` | 15/20 | 600 |
| Panel-Kopf, Abschnittstitel, Dialog-Text | `--fs-md` | 13/18 | 600 bzw. 400 |
| Standard-UI (Labels, Inputs, Listen) | `--fs-sm` | 12/16 (Touch 13/18) | 400, Buttons/Tabs 500 |
| Achsen, Statusleiste, Chips, Hilfstext | `--fs-xs` | 11/16 | 400 |

- UI-Schrift `--font-ui` (Systemschrift, kein Webfont), Messwerte mit `tabular-nums`. `--font-mono` nur für simulierte Zeit und Skriptkonsole.
- Labels in Satzschreibung, keine Versalien, keine Eyebrows.

## Icons

- Eigenes Set (in beiden HTML-Dateien als `ICONS`-Objekt, SVG-Pfade im `viewBox="0 0 16 16"`): `select, rect, ellipse, polygon, thermo, flux, anemo, hand, zoom, play, pause, step, reset, steady, chevDown, chevRight, chevUp, close, check, warn, error, info, isotherm, arrows, stream, eye, gear, chip, cpu, plus, minus, more, undo, redo, menu, moon, sun, globe, lock, fit, flame, pin, material, chart, balance, trash, download, library, drag, panelR, panelB, sliders`; seit Task_09 (per Delegation) `area` (gestricheltes Rechteck mit Punkt, Bereichsmittel-Sensor); seit Task_23 (per Delegation) `spline` (Kurve mit zwei gefüllten Endknoten und Tangenten), `freehand` (Schlangenlinie), `nodes` (Linienzug mit Knotenquadraten, einer gefüllt), `union`, `subtract`, `intersect` (zwei überlappende Quadrate; Überlappung gefüllt bzw. Umriss gestrichelt), `split` (zwei getrennte Rechtecke); seit Task_77 (per Delegation) `magnet` (Hufeisenmagnet mit Polmarken, Kantenfang).
- Stil: Linie `--icon-stroke` (1,5), runde Enden/Ecken, `stroke: currentColor`, `fill: none` (Ausnahme play/step gefüllt). Größe `--icon-size` (16, Touch 20).
- Icon-only-Buttons brauchen `aria-label` und Tooltip mit Kürzel.

## Komponenten und Zustände

Klassennamen aus dem CSS-Block (Vorlage für Svelte-Komponenten). Zustände: Normal, Hover (`:hover`), Fokus (`:focus-visible`), Gedrückt (`:active`), Deaktiviert (`:disabled`/`aria-disabled`), Fehler (`.is-error`). In den Design-Dateien erzwingen `.is-hover/.is-focus/.is-active/.is-disabled` die Zustände zur Ansicht.

| Komponente | Klassen / ARIA | Varianten | Zustände |
|---|---|---|---|
| Button | `.btn`, `.btn--primary`, `.btn--ghost`, `.btn--danger`, `.btn--sm` | Primär (eine pro Bereich), Sekundär, Ghost, Gefahr | alle 5 |
| Icon-Button | `.icon-btn`, `aria-pressed` | Toggle (`aria-pressed="true"` → `--bg-selected` + `--accent-text`) | alle 5 + an |
| Werkzeugleiste | `.toolbar` (`.toolbar--h`), `.tool[aria-pressed]`, `.flyout-mark` | vertikal (Desktop/Tablet quer), horizontal (Dock) | aktiv: `--bg-selected` + 2-px-Akzentkante innen |
| Eingabefeld mit Einheit | `.field`, `.label`, `.input-wrap > .prefix? .input(.input--num) .unit`, `.help`, `.help--error` | Zahl rechtsbündig, Text linksbündig; Kürzel-Präfix (X, Y, B, H) scrubbar | Normal, Hover, Fokus, Fehler, Deaktiviert |
| Zahlen-Slider | `.num-slider > .slider(.track .fill .thumb) + .input-wrap` | – | Normal, Hover, Fokus, Deaktiviert |
| Dropdown | `.select[aria-expanded]` + `.menu > .menu-label/.menu-item[aria-selected]` | mit Trail-Wert, mit Kürzel | Normal, Hover, Fokus, offen, Fehler, Deaktiviert |
| Tabs | `.tabs > .tab[aria-selected]` | – | Normal, Hover, Fokus, ausgewählt (2-px-Akzentlinie), Deaktiviert |
| Segmented Control | `.segmented > button[aria-pressed]` | Modus Interaktiv/Genau, Randbedingung Keine/Wärmequelle/Feste Temp. | Normal, Hover, gewählt |
| Schalter / Checkbox | `.switch[role=switch][aria-checked]`, `.check[role=checkbox]` | – | an, aus, Fokus, Deaktiviert |
| Panel / Inspector-Abschnitt | `.panel`, `.panel-head`, `.section > .section-head[aria-expanded] + .section-body`, `.field-row` (96 px Label + Feld) | – | auf-/zugeklappt, Hover |
| Liste | `.list > .list-item[aria-selected]`, `.swatch`, `.meta` | Sensorliste mit Kennfarbe und Wert | Normal, Hover, ausgewählt, Deaktiviert |
| Dialog | `.scrim` + `.dialog > .dialog-head/.dialog-body/.dialog-foot` | – | – |
| Toast | `.toast(--ok/--warn/--error)` | mit Aktion | – |
| Tooltip | `.tooltip` + `.kbd` | – | – |
| Badge / Ampel | `.badge(--ok/--warn/--error/--outline) > .dot + .b-state` | Genauigkeit, Regime, GPU-Status | ok (Kreis), warn (Dreieck), error (Quadrat), neutral (–) |
| Farbskalen-Legende | `.legend.legend--v` / `.legend--h` mit `.legend-title .u`, `.ramp` (+ `.iso-mark`), `.ticks`, `button.range-lock`, `.legend-extra` (seit Task_10); Skalen-Popover `.ed-scalepop` (Task_83) | vertikal (Desktop/Tablet quer), horizontal (Tablet hoch, Export) | auto / Bereich fest (je Größe, Popover offen: `aria-expanded`) |
| Sensor-Marker | `.sensor(--flux/--anemo/--flip) > .pin + .chip(.swatch .id Wert)` | Kreis Thermometer, Quadrat Wärmestrom und Volumenstrom (Linie wie Wärmestrom, Icon `vflow`), Raute Anemometer; `--flip` setzt den Chip links (rechter Feldrand) | Normal, Hover, ausgewählt, Ziehen |
| Auswahl auf dem Feld | `.sel-box > .h.tl/.tr/.bl/.br/.t/.b/.l/.r` | – | – |
| Zeitsteuerung | `.time` mit Reset, Schritt, `.play[aria-pressed]`, `.time-readout(.t .sub)`, Zeitraffer-`.select`; dazu Button „Stationär lösen“ und Segmented Interaktiv/Genau | – | gestoppt (Play = Akzent), läuft (Pause neutral, Schritt deaktiviert) |
| Mini-Graph | `.graph` (SVG: `.grid`, `.axis`, `.series` mit `stroke: var(--series-N)`), `.graph-legend` | Graph, Sparkline | Leerzustand mit Hinweis |
| Statusleiste | `.statusbar > .item`, `.spacer` | – | – |

**Genauigkeitsampel (festgelegt in Task_09, per Delegation):** Die Ampel zeigt das schlechteste von drei Kriterien; Zustand immer als Form + Text („gut“ Kreis, „prüfen“ Dreieck, „unzuverlässig“ Quadrat, „–“ neutral), Begründung als Tooltip und im Bilanz-Panel.

| Kriterium | gut | prüfen | unzuverlässig | Begründung |
|---|---|---|---|---|
| relativer Bilanzfehler \|ΔE − Σ Zufuhr\| / Umsatz (nach Abzug der f32-Messgrenze) | < 1·10⁻⁴ | < 1·10⁻² | ≥ 1·10⁻² | Das FV-Schema ist konservativ; gemessen ≈ 5·10⁻⁷ (Beispielszene). Ein Rest ab 10⁻⁴ zeigt einen Fehler (Löser, Rasterung, f32-Drift). |
| Zeitschritt τ/Δt_pos | ≤ 100 (RKL2 s ≈ 20) | ≤ 2500 (s ≈ 100) | > 2500 | RKL2 bleibt stabil, verliert aber bei großen Stufenzahlen Genauigkeit für schnelle Vorgänge (Aufarbeitung Task_05, 7). App-Standard 27. |
| kleinster Körper in Zellen (gröbere Richtung) | ≥ 10 | ≥ 2 | < 2 | Flächenfehler < 0,05 % ab 10 Zellen, bis 5 % bei 1 × 1 Zelle (Aufarbeitung Task_06, 6). |

Ohne Bilanz (Start, Gleichgewicht ohne Umsatz) neutral „–“, außer ein anderes Kriterium warnt. Der Vorschlag aus Task_01 (gut < 1 % bzw. < 5 %) beschrieb die Ergebnisgenauigkeit gegen Benchmarks, nicht den Bilanzfehler.

**Modi und weitere Kriterien (Task_11, per Delegation):** Die Tabelle oben gilt im Modus **Interaktiv**. Modus **Genau** bewertet strenger: Bilanzfehler gut < 1·10⁻⁵ / prüfen < 1·10⁻³, τ/Δt_pos gut ≤ 10 / prüfen ≤ 100, kleinster Körper gut ≥ 20 / prüfen ≥ 5 Zellen. Zwei neue Kriterien in beiden Modi: **Gleichungslöser nicht konvergiert** (ein impliziter Schritt hat die Toleranz verfehlt) = unzuverlässig; bei **impliziten Zeitschritten** ersetzt die relative Änderung je Schritt max|δ|/ΔT_Feld das Kriterium τ/Δt_pos (Interaktiv gut ≤ 2 % / prüfen ≤ 20 %, Genau ≤ 0,5 % / ≤ 5 %; Rückwärts-Euler ist stabil, der Zeitfehler wächst mit der Änderung je Schritt). Werte in `src/sim/modes.ts` und `ACCURACY_THRESHOLDS`, Begründung: Aufarbeitung Task_11, Abschnitt 7.

## Touch- und Fokusregeln

- Touch-Ziel mindestens **44 × 44 px** (`--touch-target`), Abstand mindestens **8 px** (`--touch-gap`); Maus mindestens 24 × 24 px (`--hit-min`).
- Touch-Dichte (`[data-density="touch"]` bzw. `pointer: coarse`): Controls 44 px, Werkzeuge 48 px, Icons 20 px, Standardschrift 13/18, Slider-Daumen 22 px, Schalter 40 × 24 px. Sensor-Pin bleibt 14 px, Trefferfläche 44-px-Kreis.
- Gesten auf dem Feld: ein Finger = aktives Werkzeug (zeichnen/verschieben), zwei Finger = schwenken, Pinch = zoomen, langes Drücken = Kontextmenü, Doppeltipp auf ein Teil = Inspector öffnen. Stift wie Maus.
- Fokus: 2 px `--focus-ring`, Abstand 2 px (Eingabefelder 0), nur `:focus-visible`. Auf dem Feld statt Ring die doppelte Kontur (weiß über schwarz).
- Reihenfolge: Kopfleiste → Werkzeugleiste → Feld → Inspector → unteres Panel → Statusleiste; F6 springt zwischen Bereichen; Werkzeugleiste und Segmented Controls mit Roving Tabindex (Pfeiltasten).
- Kürzel: V Auswahl, R Rechteck, E Ellipse, P Polygon (seit Task_72 Pfad-Werkzeug, L/S/Tab wählen bei offenem Umriss Linie/Spline), B Spline, F Freihand (seit Task_23), S Sensor, H Hand, Z Zoom, Leertaste Start/Pause, `.` Schritt, Strg+0 Einpassen, Strg+Enter Stationär lösen. Seit Task_07 zusätzlich: Entf/Rücktaste löschen (Rücktaste beim Polygon: letzten Punkt), Strg+Z/Strg+Y bzw. Strg+Umschalt+Z, Strg+C/X/V/D, Pfeiltasten verschieben um eine Fangweite (Umschalt ×10), Esc bricht ab bzw. hebt die Auswahl auf, Enter schließt das Polygon (seit Task_75 Umschalt+Enter: offen als Wand), M im Pfad-Werkzeug mit eigenem Bild schaltet den Kantenfang (seit Task_77; sonst Materialdarstellung), mit Kantenfang (seit Task_82) Strg+Klick auf eine Linie = Punkt einfügen, Entf = gewählten Punkt löschen, im Entwurf nach dem Schließen Enter übernimmt und Esc verwirft, Strg+Z/Strg+Y für Punktänderungen, +/− zoomen, Strg+S/O. Alt beim Ziehen schaltet das Fangraster ab, Umschalt erzwingt Quadrat/Kreis bzw. Achsenrichtung.
- `prefers-reduced-motion`: Übergänge aus.

## Haupt-Editor (Task_02)

Quelle: [`docs/design/haupt-editor.html`](design/haupt-editor.html) – sechs Ansichten: Desktop befüllt (dunkel), Desktop leer (dunkel), Desktop befüllt (hell), Desktop Englisch mit Warnzustand, Tablet quer, Tablet hoch. Layout-CSS im Block `Editor-Layout` der Datei (Klassen `.ed-*`).

### Breakpoints und Dichte

| Name | Bedingung | Dichte | Layout |
|---|---|---|---|
| `desktop` | Breite ≥ 1280 px und `pointer: fine` | Maus | `.ed--desktop` |
| `compact` | 1024–1279 px, `pointer: fine` | Maus | wie Desktop, Inspector 280 px, unteres Panel einklappbar (nur Kopfzeile 30 px) |
| `tablet-landscape` | `pointer: coarse` und Querformat, oder Breite 900–1279 px mit Touch | Touch | `.ed--tablet-l` |
| `tablet-portrait` | Hochformat und Breite < 900 px | Touch | `.ed--tablet-p` |

Smartphones sind kein Ziel für v1.0; unter 700 px Breite greift `tablet-portrait` mit horizontal scrollendem Dock.

### Bereiche und Maße

| Bereich | Desktop (1440 × 900) | Tablet quer (1180 × 820) | Tablet hoch (820 × 1180) |
|---|---|---|---|
| Grid | Spalten `48px 1fr 300px`, Zeilen `44px 1fr 212px 24px`; Areas `top top top / tools canvas insp / tools bottom insp / status status status` | Spalten `64px 1fr 72px`, Zeilen `56px 1fr 76px`; Areas `top top top / tools canvas rail / bottom bottom bottom` | Zeilen `56px 60px 1fr 68px`; Areas `top / time / canvas / dock` |
| Kopfleiste | 44 px: Logo + „Heat2D“, Menüs (Datei, Bearbeiten, Ansicht, Hilfe), Rückgängig/Wiederholen, Dokumentname + Speicherstatus, mittig Zeitsteuerung + „Stationär lösen“, rechts Modus Interaktiv/Genau, Genauigkeitsampel, Regime-Badge, Theme, Sprache, Einstellungen | 56 px, Menü als Icon, ohne Regime-Badge und Theme/Sprache (im Menü „Mehr“) | 56 px: Menü, Dokument, Modus, Ampel, „Mehr“; Zeitsteuerung + „Stationär lösen“ in eigener Zeile 60 px |
| Werkzeuge | vertikal links 48 px, Werkzeug 36 px: Auswahl, Rechteck, Ellipse, Polygon, Spline, Freihand (seit Task_23) │ Sensor (Flyout: Thermometer, Wärmestrom, Anemometer) │ Hand, Zoom | vertikal 64 px, Werkzeug 48 px | horizontales Dock unten 68 px |
| Ansicht-Optionen | Leiste 36 px über dem Feld: Farbskala (Dropdown mit Mini-Verlauf), Schalter Isothermen, Wärmestrom, Stromlinien; rechts Zoom −/%/+/Einpassen | Rail-Knopf „Ansicht“ → Popover 280 px | Dock-Knopf „Ansicht“ → Popover |
| Feld | zentriert in `--bg-canvas`, Seitenverhältnis der Szene, 1 px `--border-subtle`-Rahmen; Beispiel 960 × 480 | 900 × 450 | volle Breite − 40 px, oben ausgerichtet |
| Legende | vertikal rechts neben dem Feld, Höhe ≈ 0,9 × Feldhöhe | vertikal rechts | horizontal unter dem Feld, 420 px |
| Inspector | 300 px rechts, volle Höhe zwischen Kopf- und Statusleiste; Tabs Objekt / Szene; Fuß mit „Löschen“ | Rail 72 px (Eigenschaften, Messwerte, Ansicht); Eigenschaften öffnen als Sheet 320 px von rechts | Bottom-Sheet 470 px über dem Dock, Griff oben, Tabs Objekt / Messwerte / Szene, zweispaltig |
| Sensoren, Graph, Energiebilanz | unteres Panel 212 px unter dem Feld, Spalten 248 px / 1fr / 288 px | Leiste 76 px: Sparkline 260 px, aktuelle Werte, Bilanzfehler, Aufklappen; rechts GPU + Schritte/s | im Sheet-Tab „Messwerte“ |
| Statusleiste | 24 px: GPU/CPU-Badge (CPU-Modus: `badge--warn` mit Tooltip, Task_12), Gitter, Δx, Δt, Schritte/s, Echtzeitfaktor; rechts Zeigerposition + T unter dem Zeiger, Genauigkeit (f32, im CPU-Modus f64) | in der unteren Leiste rechts (GPU, Schritte/s, Gitter) | im Menü „Mehr“ → Info |

### Inspector-Inhalte

- **Objekt (Teil ausgewählt):** Kopf mit Formsymbol, Namensfeld, Form-Badge. Abschnitte: Geometrie (Position X/Y, Größe B/H in mm, Drehung in °), Material (Dropdown aus der Bibliothek, darunter λ, ρ, c_p nur lesend, Link „Materialbibliothek öffnen“), Thermisch (Segmented Keine / Wärmequelle / Feste Temp.; Leistung als Zahlen-Slider in W/m mit Hinweis „je Meter Tiefe (2D-Schnitt)“ bzw. Temperatur in °C; Anfangstemperatur), Anzeige (zugeklappt).
- **Szene (nichts ausgewählt):** Feld (Größe B/H, Auflösung mit Δx), Ränder (Umgebungstemperatur, je Seite Randbedingung), Physik (Wärmeleitung immer an, Konvektion, Strahlung).
- Bearbeiten unterbricht die Simulation nicht (Fußzeile „Simulation läuft beim Bearbeiten weiter“).

### Zustände

| Zustand | Darstellung |
|---|---|
| Leere Szene | Feld gleichmäßig auf Umgebungstemperatur, Legende fest 15–65 °C (20 °C ≈ fast schwarz), Chip „Umgebung 20,0 °C“ unten links, Hinweis-Karte (`--bg-raised`, `--shadow-2`, 340 px) mit Primäraktion „Rechteck zeichnen (R)“ und „Beispiel öffnen“ sowie Schließen-X oben rechts (`.ed-hint-close`, `icon-btn`; geschlossen bleibt die Karte für die Sitzung zu, auch bei weiteren neuen Szenen); Inspector-Tab Szene; Sensorliste, Graph und Bilanz mit Leerzustand-Texten; Ampel neutral „–“; Statusleiste Δt/Schritte/s „–“ |
| Teil ausgewählt | `.sel-box` mit acht Griffen, Inspector-Tab Objekt |
| Läuft | Play → Pause (neutral), Einzelschritt deaktiviert, Zeitanzeige mit „läuft, × N erreicht“, Statusleiste mit Schritten/s und Echtzeitfaktor |
| Warnung Genauigkeit | Ampel `.badge--warn` in der Kopfleiste und am Bilanz-Kopf, Bilanzfehler-Zeile gelb, Toast unten rechts im Canvas-Bereich mit Aktion „Zu „Genau“ wechseln“ |

### Sprache

- Alle Labels über i18n-Schlüssel; Entwurf auf Deutsch dimensioniert (längere Texte), Englisch passt ohne Layoutänderung.
- Zahlen: DE `71,4 °C`, `2 380 Schritte/s` (U+202F), EN `71.4 °C`, `2,380 steps/s`. Einheiten bleiben gleich (SI, °C/K umschaltbar).
- Englische Begriffe: Interactive / Accurate, Solve steady state, Accuracy good/check, Energy balance (Supplied, Removed, Stored, Balance error), Heat source, Fixed temp., Colour scale, Isotherms, Heat flow, Streamlines.

### Editor-Erweiterungen (Task_07, per Delegation)

Im Entwurf nicht gezeichnete, für das Bearbeiten nötige Teile; ergänzt im Block `Editor-Erweiterungen` von [`docs/design/haupt-editor.html`](design/haupt-editor.html) (wörtlich in `src/ui/theme/editor.css`), nur aus Tokens:

- **`compact`-Raster** `.ed--compact` (Inspector 280 px) und `.is-bottom-collapsed` (unteres Panel nur Kopfzeile 30 px, Knopf im Sensoren-Kopf).
- **Feld-Viewport** `.ed-viewport` (Zoom/Schwenken, `touch-action: none`), Feld absolut positioniert; Zoomstufe relativ zu „Einpassen“ = 100 %, Grenzen 5…6400 %. Tablet hoch: Feld oben ausgerichtet.
- **Konturen** `.ed-overlay .ol-halo/.ol-ink` (weiß 1,5 px über schwarzem Halo 3 px), Körper fester Temperatur gestrichelt (`.ol-fixed`), Polygon-Entwurf gestrichelt mit Punkten (`.ol-vertex`, Startpunkt invertiert, solange Schließen möglich).
- **Auswahl** `.sel-box` wie entworfen, bei gedrehten Formen mitgedreht (lokale Hülle). Drehen: ziehen knapp außerhalb einer Ecke (Maus 6–20 px, Touch 22–44 px), Umschalt rastet auf 15°. Skalieren an den acht Griffen, Umschalt an Ecken hält das Seitenverhältnis.
- **Maß-Chip** `.ed-dim` beim Zeichnen/Skalieren („40,0 × 10,0 mm“), Aussehen wie der Wert-Chip der Sensoren (dunkel, 88 %).
- **Tablet quer:** Eigenschaften als Sheet von rechts `.ed-sheet--right` (320 px), Messwerte als Bottom-Sheet, Ansicht als `.ed-pop`; Status (GPU, Schritte/s, Gitter) rechts in der unteren Leiste. **Tablet hoch:** Sheet mit Tabs Objekt/Messwerte/Szene, einspaltig (statt zweispaltig wie im Entwurf).
- **Dropdowns** sind die Design-Komponente `.select` + `.menu` (`role=listbox`), nicht mehr native Selects; Auflösung mit Δx als Trail.
- **Eingabefelder mit Kürzel-Präfix** (X, Y, B/W, H) zeigen die Einheit wie im Entwurf im Abschnittskopf („mm“), Felder ohne Präfix im Feld; ab 100 Anzeigeeinheiten ohne Nachkommastelle. Präfix scrubbar.
- **Statusleiste** zusätzlich „Schritte N“ (Schrittzahl, früher in der Kopfleiste); Zeiger x/y in mm (T unter dem Zeiger folgt mit Task_09/10).
- **Menü „Bearbeiten“** (Rückgängig, Wiederholen, Ausschneiden, Kopieren, Einfügen, Duplizieren, Löschen mit Kürzeln) und Datei-Menü mit „Neue Szene“ und „Beispiele und Galerie …“ (Beispiele liegen seit 1.2.x nur noch in der Galerie, Nutzerwunsch).
- Nicht umgesetzt (offen): Abschnitt „Anzeige“ im Inspector (Inhalt nicht entworfen), Physik-Schalter im Szenen-Tab, Kontextmenü bei langem Drücken. (Zeitraffer-Auswahl: seit Task_15.) (Link „Materialbibliothek öffnen“ und Ränder: seit Task_08.)

### Varianten (Task_50, per Delegation)

Entschieden vom Agenten (Nutzer: Design-Entscheidungen delegiert), Abnahme mit der Durchsicht am Ende; Block `Varianten` in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test `design-copy-cases.test.ts`). Nur Tokens. Komponente `src/ui/components/CaseBar.svelte`.

- **Ort:** eigene Zeile der Bühne (`.ed-canvas.has-cases`, Zeilen `36px auto minmax(0,1fr)`, Tablets `auto minmax(0,1fr)`) direkt unter der Ansicht-Leiste, über dem Feld; volle Breite der Bühne, also an allen vier Breakpoints gleich (Desktop, kompakt, Tablet quer/hoch). Nur ab zwei Varianten, nie in der Einbettung. Mit einer Variante steht „Variante anlegen“ im Datei-Menü (im Hauptmenü der Tablets enthalten).
- **Reiter** `.ed-case` (role `tab` in einer `tablist`, eine Zeile, waagerecht scrollend, max. 240 px, Name mit Auslassung): Höhe `--control-h`, Touch-Dichte `--touch-target`; Text `--text-secondary`, aktiv `--text-primary` auf `--bg-canvas` mit 2 px Unterstrich `--accent` (wie die aktive Registerkarte, schließt optisch an das Feld an). Ursprung „von A“ `.ed-case-from` in `--fs-xs`/`--text-muted`; Notiz als Punkt `.ed-case-dot` (6 px, `--text-muted`), Text im Tooltip mit Ursprung und Bedienhinweis.
- **Aktionen rechts** `.ed-cases-actions` für die aktive Variante: „Duplizieren“ (Text-Knopf `btn--ghost btn--sm`, häufigste Aktion), Icons `plus` (neu, leer), `text` (Notiz), `download` (als Szene exportieren), `trash` (löschen). Keine Kontextmenüs, damit Touch ohne langes Drücken auskommt.
- **Umbenennen** inline: Doppelklick oder F2 ersetzt den Reiter durch ein Eingabefeld `.ed-case-input` (`input-wrap`, Enter übernimmt, Esc verwirft, Fokusverlust übernimmt). **Notiz** im Dialog (Textfeld 5 Zeilen, „Übernehmen“). **Löschen** im Bestätigungsdialog (`alertdialog`, Abbrechen hat den Fokus, „Löschen“ `btn--danger`), Text nennt Name und die Umhängung der Ableitungen.
- **Umsortieren:** Ziehen (Maus, Stift, Touch; Schwelle 6 px, Einfügemarke `.ed-case-mark` 2 px `--accent`, gezogener Reiter 50 % Deckkraft, Rand der Leiste scrollt mit) oder Alt+←/→. Tastatur: ←/→/Pos1/Ende bewegen den Fokus (roving tabindex), Enter/Leertaste wechselt, Entf fragt nach Löschen.
- **Namen und Teilen:** neue Varianten heißen nach dem ersten freien Buchstaben (A, B, C …, nach Z: AA). Der Teilen-Dialog nennt bei mehreren Varianten die geteilte (aktive) und verweist auf die Projektdatei.

### Ursprung und Änderungen (Task_51, per Delegation)

Entschieden vom Agenten (Nutzer: Design-Entscheidungen delegiert), Abnahme mit der Durchsicht am Ende; Block `Ursprung und Änderungen` in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test `design-copy-origin.test.ts`). Nur Tokens. Komponenten `src/ui/components/ChangesPanel.svelte`, Geister in `FieldView.svelte`, Zähler in `CaseBar.svelte`.

- **Geisterkonturen** `.ol-ghost` (1 px `--overlay-ink`, Strich `2 3`, 60 % Deckkraft) über `.ol-ghost-halo` (2,5 px `--overlay-halo`, 35 %), keine Füllung, **achromatisch** – kein Akzentblau (Auswahl, Fang), keine Farbe der Temperaturskala; feiner gestrichelt als die Behälter-Innenkontur (`4 3`). Gelöschte Körper `.is-removed` strichpunktiert (`6 3 2 3`). Unter den Körperkonturen gezeichnet; nicht anklickbar. Nur Darstellung: nicht im PNG-/Video-Export (die Exporte zeichnen aus der Szene), Physik unverändert.
- **Schalter:** Auge-Icon `case-overlay` in den Aktionen der Variantenleiste und „Ursprung überlagern“ in den Anzeigeoptionen (nur mit Varianten); Standard aus, gespeichert in den Editor-Einstellungen (`heat2d.editor`: `origin`, `originMode`). Modus „nur geänderte“ (Standard; geänderte und gelöschte Körper) oder „alle“.
- **Zähler** „Änderungen“ (`btn--ghost btn--sm`, `aria-pressed` = Liste offen) mit Pille `.ed-case-count` (`--bg-active`, Zahl tabellarisch; 0 in `--text-muted`); nur wenn eine Vergleichsvariante existiert.
- **Änderungsliste** `.ed-changes`: Tafel (`.panel`, `--shadow-2`, `--radius-md`) oben rechts in der Bühne, 340 px, scrollt; Kopf „Änderungen gegenüber „A““, Schließen (Esc). Darunter Vergleichsvariante (Select: „Ursprung (A)“ oder eine andere Variante), Schalter Überlagerung und Segment „nur geänderte | alle“. Einträge `.ed-change`: Name (gelöschte durchgestrichen), je Merkmal eine Zeile in Anzeigeeinheiten (Δ in mm mit Vorzeichen, Winkel in °, Rolle mit Leistung/Temperatur), Klick wählt den Körper (`aria-current`). Rechts `reset`-Icon „Zurücksetzen“ bzw. „Wiederherstellen“. Fuß: Schalter „auch Material und Rolle“ und „Alle Körper zurücksetzen“. Touch: Zeilen und Icons `--touch-target`.
- **Einrasten auf dem Ursprung:** Verschieben in die Nähe der Geisterkontur (gleiche Form und Drehung, Fangradius wie der Objektfang) setzt die Lage **exakt** auf den Ursprung (Fangpunkt-Raute am Mittelpunkt); Geisterkonturen sind zudem gewöhnliche Fangziele.
- **Bearbeiten-Menü:** „Auf Ursprung zurücksetzen“ und „… (mit Material und Rolle)“ für die Auswahl. Gesperrte Körper bleiben (Hinweis „gesperrt“).

### Ergebnisse und Vergleich (Task_52, per Delegation)

Entschieden vom Agenten (Nutzer: Design-Entscheidungen delegiert), Abnahme mit der Durchsicht am Ende; Block `Ergebnisse und Vergleich` in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test `design-copy-results.test.ts`). Nur Tokens; Feldfarben nur aus `src/render/colormap.ts` (Temperaturskala der Ansicht, Differenz `differenz`). Komponenten `CompareDialog.svelte` (Modell `src/ui/compare-view.ts`), Status und Knöpfe in `CaseBar.svelte`.

- **Variantenleiste:** je Reiter eine Status-Marke `.ed-case-res` hinter Name/„von A“: **aktuell** = Kreis 8 px `--ok`, **veraltet** = Dreieck `--warn` (Form wie `.badge--warn`), **nicht gerechnet** = keine Marke; Text für Screenreader (`.ed-sr`) und Tooltip „Ergebnis aktuell/veraltet“. Links in den Aktionen Text-Knöpfe **Rechnen** (aktive Variante) und **Vergleich** (`btn--ghost btn--sm`); während eines Laufs statt „Rechnen“ der Fortschritt `.ed-case-run` („B wird gerechnet … (1 von 2)“) und ein Abbrechen-Icon.
- **Vergleichsansicht** `.dialog--compare`: modaler Dialog bis 1120 px breit, Körper scrollt. Oben **Lauf-Einstellungen** `.ed-cmp-run` (Segment stationär | Dauer, Dauer-Feld in s, Segment Interaktiv | Genau, rechts **Alle rechnen** `btn--primary` bzw. Fortschrittsbalken (`<progress>`, `accent-color`) mit Text und „Abbrechen“). Fehlgeschlagene Varianten als Hinweis in `--error`.
- **Tabelle** `.ed-cmp-table` (Rahmen `--border-subtle`, `--radius-md`, Kopf klebt): erste Spalte Kennwert + Einheit (gedämpft) und Richtungsknopf `.ed-cmp-dir` (`·` neutral, `↓ kleiner besser`, `↑ größer besser`; Klick schaltet weiter, gespeichert im Projekt). Spaltenkopf: Variantenname, „Bezug“-Kennung, Status in `--fs-xs` (veraltet `--warn`, veraltete/fehlende Namen kursiv `--text-secondary`) und Ampel als `.badge` mit Form + Text. Zellen rechtsbündig, tabellarische Ziffern, Wert in Anzeigeeinheiten, darunter `Δ +1,23 (+4,5 %)` in `--text-secondary`/`--fs-xs` (nicht in der Bezugsspalte; relative Abweichung „–“ bei Bezugswert 0). Bezugsspalte auf `--bg-sunken`. **Bester Wert:** linker Balken 3 px `--ok`, Wert halbfett und Zeile „★ bester“ in `--ok` – Form und Text, nicht nur Farbe. Darüber Bezug (Select), **Sortieren nach** (Select: Leistenreihenfolge oder eine Zeile; beste zuerst je Richtung, ohne Wert zuletzt) und **CSV** (`btn--ghost btn--sm`, Icon `download`).
- **Feldbilder** `.ed-cmp-figs`: Raster ab 200 px je Bild, Seitenverhältnis des Gebiets, `image-rendering: pixelated` (gespeicherte Felder ≤ 128 Zellen je Seite), **gemeinsame Farbskala** über alle gezeigten Varianten in der Skala der Ansicht, darunter eine Legende `.ed-cmp-legend` (Min – Verlauf – Max). Ohne Ergebnis eine leere Fläche „nicht gerechnet“; veraltete mit „· veraltet“ in der Bildunterschrift.
- **Differenzfeld:** Select der Variante (Standard: erste Nicht-Bezugsvariante), Text „B − A“; Bild in der divergierenden Skala `differenz` (unbunt bei 0 K, symmetrisch ±max|ΔT|), Legende `−x K … +x K`, Unterschrift „größte Abweichung ±x K“. Anderes Gebiet: Hinweis statt Bild.
- **Größe der Feldbilder (Task_84, per Delegation, Sichtprüfung durch den Nutzer steht aus):** über den Bildern eine `.ed-cmp-ctl`-Zeile mit `.select` **Größe** (Testid `compare-field`; nur Größen mit Ergebnisfeld in mindestens einer Variante, Namen wie die Feldwahl der Ansicht) – ein Select statt Segment, weil bis zu acht Größen möglich sind. Bilder, Legende und Differenzfeld zeigen die gewählte Größe in der Farbskala der Ansicht (Temperatur/Energie: gewählte Skala, |u|/Markierung/Feuchte Viridis, ω Cividis); Zellen ohne Fluid grau (128, 128, 128). Die Legende beginnt mit dem Skalenmodus `.ed-cmp-scalemode` – „auto“ gedämpft bzw. Schloss + „fest“ in `--text-primary`/`--fw-medium` (`data-fixed`) – und nennt die Grenzen gerundet (`formatAxisRange`) mit Einheit der Anzeige (`scaleDisplay`). Haben die Varianten unterschiedliche feste Skalen, steht rechts neben dem Select ein `.help`-Hinweis (Testid `compare-scale-mixed`). Variante mit Ergebnis, aber ohne Feld der Größe: leere Fläche „kein Feld dieser Größe“. Differenzlegende in der Einheit der Größe (Temperatur K bzw. °F).
- **Sensorkurven** `.ed-cmp-curves`: je Sensor-ID ein kleiner Graph (320 × 120, Fläche `--bg-sunken`), eine Linie je Variante in `--series-1…6` **und** Strichmuster (durchgezogen, 6 3, 2 2, 8 3 2 3, 1 3, 10 4 – wie Berichte), gemeinsame Achsen; Bereich als Text darunter, Schlüssel mit Linienmuster und Variantenname.
- **Touch:** Richtungsknopf mindestens `--touch-target` hoch, Zellen mit mehr Innenabstand.

### Optimieren (Task_55, per Delegation)

Entschieden vom Agenten (Nutzer: Design-Entscheidungen delegiert), Abnahme mit der Durchsicht am Ende; Block `Optimieren` in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test `design-copy-optimize.test.ts`). Nur Tokens, keine neuen. Komponente `OptimizeDialog.svelte` (Modell `src/ui/optimize-view.ts`), Abgleich `app-optimieren.png` aus `tests/e2e/optimize.spec.ts` (mit `HEAT2D_E2E_SHOTS`).

- **Einstieg:** Datei-Menü „Optimieren …“ (auch mit nur einer Variante) und Ghost-Knopf **Optimieren** in der Variantenleiste neben „Vergleich“. Die Hilfsvariante eines Laufs (Herkunft `optimize-run`) erscheint nicht in der Leiste.
- **Dialog** `.dialog--optimize`: modal bis 960 px breit, Körper scrollt; Escape und Klick auf den Hintergrund schließen, der Fokus bleibt im Dialog (auch wenn „Abbrechen“ nach dem Lauf verschwindet). Oben **Verfahren** als `.segmented` „Optimierer | Parameterstudie“ und die Ausgangsvariante als Hilfetext. Während eines Laufs ist die Aufgabe (`fieldset disabled`) gesperrt.
- **Stellgrößen** `.ed-opt-var`: je Zeile ein `.select` mit Gruppen „Körper | Ränder | Materialwerte“ („Lage x · Heizer“, „Rand links · h“, „Material Kupfer · k“; gesperrte Eigenschaften und unpassende Rollen fehlen), daneben „von“/„bis“ als `.input-wrap` mit Einheit der Anzeige (mm, °, Temperatureinheit, W/m …), vorgeschlagen um den aktuellen Wert (Lage ±¼ des Gebiets im Gebiet, Größen ×0,5…1,5, Temperaturen ±20 K, Drehung ±45°); bei der Studie „Stufen“. Material zeigt statt Grenzen „alle n Materialien“. Entfernen als Icon-Knopf, „+ Stellgröße“ als Ghost-Knopf (bis 6, Studie 3).
- **Zielgröße:** `.select` mit den Zeilen der Vergleichstabelle (höchstens 360 px breit), Richtung als `.segmented` „kleinst | größt | Sollwert“, beim Sollwert ein Eingabefeld mit Einheit. **Nebenbedingungen** wie Stellgrößen-Zeilen: Kennwert, ≤/≥, Grenze. Darunter, abgesetzt mit `--border-subtle`: Budget (leer = automatisch), Kontrollkästchen „rote Genauigkeitsampel trotzdem werten“, Hinweis auf die Lauf-Einstellungen. Rechts **Starten** (`btn--primary`) bzw. Fortschritt (`<progress>`, Text „Auswertung n von N“) und „Abbrechen“.
- **Ergebnis** `.ed-opt-results`: Zusammenfassung mit Abbruchgrund (halbfett; „abgebrochen“/„kein zulässiger Punkt“ in `--warn`), bester Punkt mit Wert und Stellgrößen; Warnungen in `--warn`; Gitterhinweis je Größe („Schritt r, Optimum auf ±u bestimmt – das Gitter (nx × ny) begrenzt die Feinheit“); beim Optimierer immer der Satz zum lokalen Optimum.
- **Verlauf** (SVG 480 × 140, Fläche `--bg-sunken`): Punkte je Auswertung in `--text-secondary`, ein neuer bester Punkt größer in `--accent` mit Ring `--bg-panel`, **bester bisher** als Treppe `--accent` **gestrichelt 6 3**, ungültige Auswertungen als **Kreuz** `--error` auf der Grundlinie – Form + Muster, nicht nur Farbe. Bereich als Text darunter.
- **Studie:** Antwortkurve (1 Größe, Linie `--series-1`, Punkte wie oben) bzw. Antwortkarte (2 Größen, Zellen in der Farbskala der Ansicht, Lücken `--bg-sunken`, bester Punkt als Rahmen `--text-primary`).
- **Tabelle** `.ed-opt-table` (Muster `.ed-cmp-table`, höchstens 320 px hoch, neueste oben): Auswahl-Kontrollkästchen, Nummer, Stellgrößen in Anzeigeeinheiten, Zielwert (bester: linker Balken `--ok`, halbfett, „★ bester“), Ampel als `.badge` mit Form + Text, Schritt (Suche, Eingrenzen, Modell, Muster, Neustart, Studie). Ungültige Zeilen gedämpft mit Grund. Darüber „Auswahl übernehmen (n)“ (Ghost) und **Besten übernehmen** (`btn--primary btn--sm`).
- **Touch:** Zeilen mindestens `--touch-target` hoch, Tabellenzellen mit mehr Innenabstand.
- **Bericht** (Vergleichsbericht, Abschnitt „Optimierung“ vor den Annahmen): Schlüssel-Wert-Liste (Verfahren, Ausgangsvariante, Zielgröße mit Richtung, Nebenbedingungen, Auswertungen „n (m gültig)“, Ende, bester Punkt), Tabelle der Stellgrößen (Bereich, Schritt, bester Wert, Unsicherheit), Konvergenzgraph (480 × 200 pt, Punkte `series[0]`, Optimum `ok` mit Rand, bester bisher `accent` gestrichelt 6 3, ungültige als Kreuz `error`), die zehn besten gültigen Auswertungen mit „bester“ wie in der Vergleichstabelle, Liste der Grenzen.

### Objektfang und Zeichenwerkzeuge (Task_49, per Delegation)

Entschieden vom Agenten (Nutzer: Design-Entscheidungen delegiert), Abnahme mit der Durchsicht am Ende; Block `Objektfang` in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test `design-copy-snap.test.ts`). Nur Tokens.

- **Hilfslinien** `.ol-snap` (1 px `--accent`) über `.ol-snap-halo` (3 px `--overlay-ink`, 75 % Deckkraft), runde Enden; senkrecht bzw. waagerecht über die beteiligten Rahmen (gefangene Rahmenlinie), bei Kantenfang entlang der Kante. Bewusste Ausnahme von Grundsatz 2: Hilfslinien müssen sich von den achromatischen Konturen abheben und erscheinen nur während einer Geste bzw. beim Zielen mit Polygon/Spline; keine Fläche (Grundsatz 3 bleibt).
- **Fangpunkt** `.ol-snap-point`: Raute 8 × 8 px (um 45° gedrehtes Quadrat), Füllung `--overlay-ink`, Rand 1,5 px `--accent` – bei Knoten- und Kantenfang.
- **Versatz-Chip** beim Verschieben: `.ed-dim` wie der Maß-Chip, Text „Δx 12,0 · Δy −3,0 mm“.
- **Schalter „Objektfang“** in den Anzeigeoptionen, eigene Zeile „Zeichnen“ (`.vo-extras-row`/`.vo-extras`, `Switch`, testid `switch-objectSnap`), Standard an; Browser-Einstellung `heat2d.editor` (nicht in der Szene, nicht in `view.get/set`).
- **Fangweite** 6 px (Maus), 8 px (Stift), 12 px (Touch) wie der Drehpunkt-Marker.

### Pfadformen: Spline, Freihand, Knoten, Verbinden (Task_23, per Delegation)

Entschieden vom Agenten (Nutzer: „Design selbst entscheiden“), Abnahme mit der Durchsicht am Ende; ergänzt im Block `Pfadformen` von [`docs/design/haupt-editor.html`](design/haupt-editor.html), nur aus Tokens und achromatisch auf dem Feld:

- **Werkzeugleiste:** zwei eigene Plätze hinter dem Polygon (kein Flyout – beide werden häufig gebraucht): Spline (B), Freihand (F). Dahinter seit Task_48 (per Delegation) das **Messer** (K, Icon `knife`: Klinge mit gestrichelter Schnittkante): Ziehen zeigt die Schnittlinie als Halo + `--overlay-ink`, 2 px, gestrichelt 6/4 (`.ol-knife`), Zeiger Fadenkreuz; nach dem Schnitt sind die Teile ausgewählt (Mehrfachauswahl), Hinweise im Form-Toast („nichts durchtrennt“, „gesperrte Körper übersprungen“).
- **Luftmasse** (Task_59, per Delegation): eigene Gruppe hinter dem Messer, Taste A, Icon `airmass` (gestricheltes Rechteck mit zwei Wellen), Zeiger Fadenkreuz; Aufziehen wie ein Rechteck, Vorschau und Ergebnis an Position 0 der Formliste, danach ausgewählt. Kontur `.ol-airmass` gepunktet 1,5/3 (unterscheidbar von festen Temperaturen 4/3). Ohne Fluid in der Szene Form-Toast „airMass.noFluid“. Inspector, Abschnitt Material: bei ruhender Fluid-Form `.help`-Hinweis und Ghost-Knopf „Als {Fluid} mitströmen lassen“ (Testids `resting-fluid`, `make-flowing`). Sensor-Flyout: fünfter Typ Volumenstrom (Icon `vflow`, Linie wie Wärmestrom, Einheit m²/s, im Graph rechte Achse, wenn weder Leistung noch Geschwindigkeit da sind).
- **Markierung** (Task_60, per Delegation): Inspector, Abschnitt Material einer Luftmasse (nur mit Strömung): Schalter „Luft markieren“ (Testid `mark-air`). Feldwahl: Knopf „Markierung“ nach „Wirbelstärke“, nur sichtbar mit markierter Luftmasse (Testid `field-marker`), Farbskala viridis, Bereich fest 0–100 %, Legende „Anteil %“, Zellen ohne Fluid neutral grau (0,55). Sensor-Flyout: sechster Typ Markierungsanteil (Icon `marker`, Rechteck wie Bereichsmittel, Einheit %, im Graph rechte Achse nach Leistung, Geschwindigkeit und Volumenstrom).
- **Luftfeuchte** (Task_61, per Delegation): Szenen-Tab, Abschnitt Strömung (nach „Strömendes Fluid“): Schalter „Luftfeuchte“ (Testid `humidity-on`, Einschalten setzt 50 %), darunter „Umgebungsfeuchte“ als `UnitInput` in % (`humidity-ambient`) und eine `.help`-Zeile „Wasserbeladung …, Taupunkt …“ (`humidity-ambient-state`). Inspector, Abschnitt Material einer Luftmasse (unter „Luft markieren“): „Rel. Feuchte“ in % bei der Anfangstemperatur der Form (`air-humidity`) mit derselben `.help`-Zeile (`air-humidity-state`); Druck, Diffusivität und Feuchteauftrieb nur über Datei/API. Feldwahl: drei Knöpfe „Rel. Feuchte“, „Wasserbeladung“, „Taupunkt“ nach „Markierung“, nur sichtbar mit Luftfeuchte (Testids `field-humidity`, `field-mixingRatio`, `field-dewPoint`), deaktiviert ohne GPU-Strömung; Farbskala **viridis** (`HUMIDITY_COLORMAP`, unabhängig vom Farbskalen-Dropdown), Bereich rel. Feuchte fest 0–100 %, Wasserbeladung und Taupunkt runde Grenzen um die Anfangswerte; Legendentitel „φ %“, „x g/kg“ bzw. „Taupunkt“ mit Temperatureinheit. Markierungen außerhalb der Skala, nicht nur über Farbe erklärt: **weiß** = übersättigt (φ > 1), **magenta** (#E3198C) = Tauwasser-Risiko (Luft neben einer Oberfläche unter ihrem Taupunkt; hat Vorrang), **grau** (0,55) = kein Fluid; die Legende zeigt dazu `.legend-extra` (Testid `legend-humidity-marks`) mit zwei Farbfeldern 10 × 10 px (Rand `--border-control`) und Text sowie den Hinweis „Kondensation wird nicht gerechnet“ (Deckkraft 0,75). Sensor-Flyout: siebter Typ **Hygrometer** (Icon `hygro`: Tropfen mit Glanzlinie, Rechteck wie Bereichsmittel, `sensor--area`); im Inspector Auswahl „Messgröße“ rel. Feuchte / Wasserbeladung / Taupunkt (`sensor-measure`), Einheit %, g/kg bzw. Temperatur (Taupunkt linke Achse, sonst rechte Achse nach Markierungsanteil). Messbereich: Block **Wasserbilanz** `.ed-balance` unter der Energiebilanz (`water-balance`) mit Zeilen „Wasserdampf im Gebiet“ und „Austausch über offene Ränder“ in g/m (`water-stored`, `water-exchanged`), Erklärung im `title`. Bericht: Physik „Luftfeuchte (Transport ohne Kondensation)“, Zeile „Luftfeuchte“ (Umgebungsfeuchte, Druck in hPa, Auftrieb).
- **Spline-Entwurf:** Kontur gestrichelt wie der Polygon-Entwurf (`.ol-draft`), Knoten als `.ol-vertex` (Startknoten invertiert, solange Schließen möglich), Tangenten als dünne Linie `.ol-tangent` (1 px Tinte) mit runden Griffen `.ol-handle` (⌀ 7 px, Halo gefüllt, Tintenrand 1,5 px). Klick = Ecke, Ziehen = glatter Knoten mit symmetrischen Griffen; Schließen per Klick auf den Startknoten oder Enter, Rücktaste nimmt den letzten Knoten, Esc bricht ab. **Seit Task_57 (per Delegation) Passpunkt-Spline:** Klick = glatter Passpunkt (Kreis ⌀ 8 px, `.ol-vertex.ol-fit`), Umschalt+Klick = Eckpunkt (Quadrat 8 px, `.ol-vertex`), Startpunkt invertiert, solange Schließen möglich; die Vorschau zeigt die ganze Kurve durch alle Punkte und den Zeiger (gestrichelt), auf dem Startpunkt die geschlossene Kurve durchgezogen (`.ol-draft.is-closed`); Griffe nur bei gezogener Tangente. Werkzeughinweis `.ed-tool-hint` unten mittig im Feld (`--bg-raised`, Rand `--border-subtle`, `--shadow-1`, `--fs-sm` in `--text-secondary`, nicht klickbar) nennt Klick, Umschalt+Klick, Ziehen, Schließen, Rücktaste, Esc. Abgleich `docs/screens/task57-passpunkt-spline.png`.
- **Freihandstrich:** während des Zeichnens als durchgezogene Linie `.ol-stroke` (2 px, runde Enden) über dem Halo; abgewiesene Striche verschwinden, die Meldung kommt als Hinweis-Toast (`toast--warn`, schließt nach 6 s).
- **Pfad-Werkzeug (Task_72, per Delegation):** Polygon (P, Tooltip „Pfad“) und Spline (B) teilen einen offenen Umriss mit Abschnitten Linie bzw. Spline. Solange P oder B aktiv ist, steht unten mittig im Feld `.ed-path-bar`: darüber ein `.segmented` **Linie | Spline** (`.ed-path-mode`, Icons `polygon`/`spline`, `aria-pressed`, `--bg-raised` mit `--shadow-1`, klickbar; Touch-Höhe über `[data-density="touch"]`), darunter der Werkzeughinweis `.ed-tool-hint` (B: `spline.hint`, P: `path.hint`). Kürzel bei offenem Umriss L/S/Tab. Übergang Linie ↔ Spline standardmäßig Knick (Nutzerentscheidung 2026-12-17), Umschalt (Umschalt+S, Umschalt-Klick auf „Spline“, Umschalt+Klick auf den letzten Spline-Punkt vor der Linie) = glatt/tangential. Entwurf: rein linear wie der Polygon-Entwurf (Quadrate), sonst als Kurve `.ol-draft` mit Quadraten für Punkte an einer Linie und Kreisen für reine Spline-Punkte. Entwürfe, Fanglinien und Knotenmarker liegen in einer eigenen SVG-Ebene `.ed-overlay--draft` **über** den Bildern der Ebene „vorn“ (Nachzeichnen von Vorlagen); Konturen der Körper bleiben darunter.
- **Kreisbogen im Pfad-Werkzeug (Task_73, per Delegation):** Der Umschalter `.ed-path-mode` hat einen dritten Knopf **Bogen** (Icon `arc`, Testid `path-mode-arc`, `aria-pressed`); erneuter Klick bzw. erneutes **A** schaltet auf tangential – Beschriftung „Bogen tangential“, `data-tangent="true"`. Im Bogen-Modus zeigt `.ed-tool-hint` `arc.hint` bzw. `arc.hintTangent` (Testid `arc-hint`). Der gesetzte Durchgangspunkt erscheint als Griffkreis `.ol-handle` (Testid `arc-via`), Bogenend- und -anfangspunkte als Quadrate wie Linienpunkte; der Radius steht als Maß-Chip `.ed-dim` „R … mm“ am Zeiger (Testid `arc-radius`). Keine neuen CSS-Regeln (nur bestehende Klassen).
- **Wand im Pfad-Werkzeug (Task_75, per Delegation):** Umschalter `.ed-path-mode` und Wand-Gruppe stehen in einer Zeile `.ed-path-row` (bricht bei Platzmangel um) über dem Werkzeughinweis. Wand-Gruppe `.ed-path-wall` (Testid `path-wall`, `--bg-raised`, `--border-subtle`, `--radius-md`, `--shadow-1`): Beschriftung „Wand“ (`.label`, `--text-secondary`, `--fs-sm`), `UnitInput` Länge mit sichtbarer Einheit, Breite 6,5 rem (Testid `wall-thickness`, Scrubben ändert sofort), `.segmented` **Links | Mitte | Rechts** (Testids `wall-align-left/center/right`), `.segmented` **Stumpf | Rund** (`wall-cap-butt/round`), Knopf `btn btn--sm` **Als Wand beenden** (Testid `path-wall-finish`, deaktiviert unter zwei Punkten). Vorschau `.ol-wall` in der Entwurfsebene über den Bildern (Testid `wall-preview`): Füllung `--overlay-ink` mit Deckkraft 0,25, Rand 1 px gestrichelt 3 3 (achromatisch wie alle Overlays), gerade-ungerade; sichtbar nur, solange Umschalt gehalten wird oder Zeiger/Fokus in der Wand-Gruppe liegt – die Vorschau des geschlossenen Polygons ist dann ausgeblendet. Hinweise als Toast: `wall.tooFew`, `wall.thin`, `wall.overlap`, `wall.invalid`. Kürzel Umschalt+Enter, Umschalt-Doppelklick. CSS-Block „Wand im Pfad-Werkzeug (Task_75 …)“ in `editor.css`, nur Tokens.
- **Bildvorlage (Task_76, per Delegation):** Inspector eines Bilds, Inhalt: Zeile „Nachzeichnen“ mit Schalter **Als Vorlage sperren** (`Switch`, Testid `annot-lock`, Tooltip mit Erklärung) und Knopf `btn btn--sm` **Maßstab über Bezugsmaß …** (Icon `fit`, Testid `annot-scale`). Solange die Szene ein gesperrtes Bild enthält, steht oben mittig im Feld die **Vorlagen-Leiste** `.ed-template-bar` (Testid `template-bar`; `--bg-raised`, `--border-subtle`, `--radius-md`, `--shadow-1`, `--fs-sm`, bricht um): Icon `lock`, „Vorlage“, Deckkraft-Regler (`input[type=range]` wie `.ed-trace-range`, 7 rem, Testid `template-opacity`, Ziehen = Vorschau, Loslassen = ein Kommando), Knöpfe **Maßstab …** (`template-scale`) und **Entsperren** (Icon `unlock`, `template-unlock`). Bezugsmaß: Hinweis unten mittig wie der Werkzeughinweis (`image-scale-hint`, ersetzt solange die Pfad-Leiste), nach zwei Punkten darüber die Gruppe im Stil der Wand-Gruppe mit **Bezugslänge** (`UnitInput` in m, 3 Nachkommastellen, vorbelegt mit dem gemessenen Abstand, Testid `image-scale-length`), **Übernehmen** (primär, Enter) und **Abbrechen**. Bezugsstrecke in der Entwurfsebene (Testid `image-ref`): Halo + Tinte gestrichelt 6 4 (`.ol-ref`, achromatisch), Punkte als Kreis-Vertex, Gummiband zum Zeiger nach dem ersten Punkt; Cursor Fadenkreuz. **Sichtbarkeit (Entscheidung):** Liegt ein gesperrtes Bild hinter dem Feld, zeichnen Feld (`.ed-field.is-template`, Deckkraft 0,45) und Materialebene (`.ed-material.is-template`, 0,5) durchscheinend; eine Vorlage vor dem Feld bleibt mit ihrer eigenen Deckkraft (Regler in der Leiste). Hinweis-Toast `template.locked` bei Pfeiltasten auf ein gesperrtes Bild. CSS-Block „Bildvorlage (Task_76 …)“ in `editor.css`, nur Tokens.
- **Kantenfang (Task_77, per Delegation):** Enthält die Szene ein eigenes Bild (PNG/JPEG), steht in `.ed-path-row` zwischen Umschalter und Wand-Gruppe ein zweiter `.segmented`-Block `.ed-path-mode.ed-path-magnet` mit einem Knopf **Kantenfang** (Icon `magnet` – Hufeisen mit Polmarken, 16er-Raster, Linie 1,5; `aria-pressed`, Testid `path-magnet`, Tooltip mit Kürzel M und Alt-Hinweis). Live-Wire-Vorschau in der Entwurfsebene: Halo + Tinte **durchgezogen** (`.ol-wire`, achromatisch, Testid `magnet-wire`) vom letzten Punkt bis zum Zeiger; das gerade Gummiband entfällt solange. Gesetzte Wegpunkte erscheinen wie Polygonpunkte (Quadrate). Fangweite 6 / 8 / 12 Bildschirmpixel (Maus / Stift / Touch). Kürzel M nur im Pfad-Werkzeug mit eigenem Bild (sonst Materialdarstellung). CSS-Block „Kantenfang (Task_77 …)“ in `editor.css`, nur Tokens.
- **Kantenfang-Anker (Task_82, per Delegation):** Mit Kantenfang (bzw. im Entwurf nach dem Schließen) liegen über den Wegpunkten des Entwurfs runde **Ziehgriffe** der gesetzten Anker: `.ol-anchor` Kreis r 5 px, Füllung `--overlay-halo`, Rand 1,5 px `--overlay-ink`; Zeiger darüber: r 6 px, Rand 2,5 px (Cursor `grab`, beim Ziehen `grabbing`); gewählt: r 6 px, Füllung `--overlay-ink`, Rand 2 px `--overlay-halo` (achromatisch wie `.ol-node.is-active`; Testids `anchors` mit `data-count`/`data-closed`, je Anker `data-anchor`). Trefferfläche wie der Kantenfang 6 / 8 / 12 px (Maus / Stift / Touch). **Entwurf nach dem Schließen:** Umriss geschlossen als `.ol-draft` (gestrichelt, Testid `anchor-draft`), Auswahlrahmen der neuen Form ausgeblendet; in `.ed-path-bar` ersetzt die **Entwurfsleiste** `.ed-path-draft` (Testid `path-draft`) Hinweis und Wand-Gruppe: Hinweis (`path-draft-hint`), Primärknopf **Übernehmen** (`path-draft-apply`, Enter), Knopf **Verwerfen** (`path-draft-discard`, Esc), bricht bei Platzmangel um. **Kontextmenü** eines Ankers (Rechtsklick bzw. langes Tippen): `.menu.ed-anchor-menu` am Zeiger mit einem `.menu-item` **Punkt löschen** (Icon `trash`, Kürzel Entf; Testids `anchor-menu`, `anchor-delete`). CSS-Block „Kantenfang-Anker (Task_82 …)“ in `editor.css`, nur Tokens.
- **Knotenmodus** (Doppelklick auf Polygon/Pfadform oder Inspector „Knoten bearbeiten“): statt des Auswahlrahmens Knotenquadrate 8 px (`.ol-node`), aktiver Knoten hohl mit 2 px Rand, aktive Kante: angrenzender Knoten mit 2 px Rand; Griffe wie beim Spline-Entwurf. Trefferflächen: Maus 6 px, Stift 8 px, Touch 22 px Radius (= 44 px). Doppelklick auf eine Kante fügt ein, Entf/Rücktaste löscht den aktiven Knoten, Alt beim Griffziehen löst die Kopplung, Klick neben die Form beendet den Modus. Seit Task_57: automatische Knoten (Passpunkte) zeigen ihren Tangentengriff nur, wenn sie aktiv sind; feste Knoten zeigen ihre Griffe wie bisher. Inspector-Knopf „Knoten glatt ↔ Ecke“ (`btn--sm`) vor „Kante gerade ↔ gekrümmt“. Seit Task_74 **Knoten-Mehrfachauswahl:** Umschalt-Klick auf einen Knoten nimmt ihn zur Auswahl hinzu bzw. heraus (ohne Ziehen); alle gewählten Knoten sehen aus wie der aktive (`.ol-node.is-active`, keine neue Regel), Klick ohne Umschalt wählt nur einen.
- **Mehrfachauswahl:** Umschalt-Klick fügt hinzu/entfernt; weitere ausgewählte Konturen doppelt so dick (`.ol-multi`, 3 px), der Auswahlrahmen bleibt an der zuletzt gewählten Form.
- **Inspector-Abschnitt „Form“** (am Ende des Objekt-Tabs, damit die Materialwerte oben bleiben): bei ≥ 2 ausgewählten Körpern Hinweis „n Körper ausgewählt“ und Knöpfe Vereinigen / Abziehen / Schnitt (`btn--sm` mit Icon); bei Pfadformen Knoten- und Konturanzahl; immer die Fläche (mm²); Knöpfe „Knoten bearbeiten“ (gedrückt im Knotenmodus), „Automatisch glätten“, „In Pfad umwandeln“ (nicht bei Pfaden; bei der Ellipse mit Hinweis zur Bézier-Näherung), „Trennen“ (nur mehrteilige Pfade); im Knotenmodus „Knoten löschen“ und „Kante gerade ↔ gekrümmt“ (deaktiviert ohne aktiven Knoten bzw. aktive Kante). Ventilator auf Pfadform: seit Task_30 kein eigener Hinweis mehr (er wirkt in der echten Form). Seit Task_74 (per Delegation, nur vorhandene Komponenten) darunter **Ecken abrunden** (nicht bei Ellipsen): `.field-row` mit `.segmented` **Verrundung | Fase** (Testids `fillet-round`/`fillet-chamfer`), `.field-row` mit `UnitInput` Länge (Präfix „R“ bzw. „d“ scrubbar, Einheit sichtbar, Testid `fillet-size`; Scrubben = Vorschau ohne Historie, Übernehmen speichert nur den Wert), Knopf `btn--sm` „Alle Ecken abrunden“ bzw. „n Ecken abrunden“ bei Knotenauswahl (Testid `fillet-apply`, eine Undo-Stufe), darunter `.help`. Hinweise als Toast: `fillet.limited`, `fillet.skipped`, `fillet.none`, `fillet.invalid`. Seit Task_80 (per Delegation, nur vorhandene Komponenten) darunter **Kontur glätten** (nur Polygon und Pfad, Container `data-testid="smooth"`): `.field-row` mit `UnitInput` Länge „Toleranz“ (Einheit sichtbar, Testid `smooth-tolerance`; Standard 0,3 % der längeren Seite, gerundet; Scrubben = Vorschau ohne Historie), `Switch` „Ecken scharf halten“ (Testid `smooth-corners`, Standard an), Knopf `btn--sm` „Kontur glätten“ (Testid `smooth-apply`, eine Undo-Stufe), darunter `.help`. Hinweise: `lock.locked`, `smooth.invalid`.
- Keine eigenen Tastenkürzel für Vereinigen/Abziehen/Schnitt (Strg+U o. Ä. sind im Browser belegt); die Aktionen stehen im Inspector und in der Kommando-API.

### Materialdarstellung (Task_25, per Delegation)

Entschieden vom Agenten (Nutzer: „Design selbst entscheiden“, auch für die Änderung von Grundsatz 2), Abnahme mit der Durchsicht am Ende; Block `Materialdarstellung` in [`docs/design/haupt-editor.html`](design/haupt-editor.html). Herleitung: [`docs/research/Task_25-materialfarben-texturen.md`](research/Task_25-materialfarben-texturen.md).

- **Zwei Stufen:** Schalter „Materialien“ (Kürzel M, Standard an) legt über das Temperaturfeld je Körper einen Saum in Materialfarbe (4 px, höchstens ¼ der kleineren Körperausdehnung) und das Muster als Doppelstrich (Halo schwarz 32 %, 2,5 px; Kern weiß 38 %, 1 px). Die Ansicht „Material“ (Feld-Umschalter neben Temperatur/Geschwindigkeit/Wirbelstärke) zeigt Körper und Hintergrund deckend in Materialfarbe, Muster als Tinte schwarz bzw. weiß (50 %, 1,25 px, je nach besserem Kontrast), Isothermen bleiben, Legende unten links listet die verwendeten Materialien.
- **Muster** (eigene Gestaltung, an Schraffur-Konventionen angelehnt; Kategorie-Standard in Klammern): Gebürstet (Metall), Schraffur 45° (Elektronik), Glas – drei kurze Glanzstriche (Glas/Keramik), Körnung – Punktwolke (Bau, Naturstoffe), Faser – flache Welle (Dämmstoff), Maserung (Holz), Mauerwerk – Läuferverband (Ziegel), Punkte (Kunststoff), Glatt, Ohne (Fluide). Linienmuster haben 2–4-fachen Linienabstand der Grundperiode, damit ≥ 75 % des Körperinneren frei bleiben.
- **Maßstab:** Grundperiode P₀ = max(Breite, Höhe)/64, Stufen P₀·2ᵏ so, dass die Bildschirmperiode 12–24 px beträgt. Muster sind an die Form gebunden (drehen und wandern mit), Körper kleiner als eine Periode zeigen nur den Saum.
- **Farben:** materialnahe Bibliotheksfarben, je Kategorie unterscheidbar (ΔE_OK ≥ 0,036); eigene Materialien bekommen beim Anlegen die nächste Farbe der 12er-Palette, die den Farben der Szene am weitesten ausweicht.
- **Inspector-Zeile „Darstellung“** (Objekt-Tab unter dem Material, Szenen-Tab unter dem Hintergrund): Farbfeld (Steuerhöhe, quadratisch) öffnet den Farbwähler (Popover `.menu`, Palette 6 × 2 Felder à 24 px, aktive mit 2 px Akzentrand; Hex-Feld `#RRGGBB`, ungültig mit `is-error`), Muster-Auswahl, „Zurücksetzen“ als Symbolknopf (`icon-btn`, Icon `undo`, Name als Tooltip – Platz im 280-px-Inspector; deaktiviert ohne eigene Darstellung). Tooltip nennt die Herkunft (eigene, Bibliotheks- oder automatische Farbe). Gilt für alle Körper aus dem Material, ein Undo-Schritt.
- **Statuszeile:** Material unter dem Zeiger nach der Temperatur. **Bibliothek:** eigene Materialien zeigen ihre Farbe im Listenfeld.
- **Ansicht-Leiste:** Schalter „Materialien“ in der Leiste ohne Strömung, mit Strömung im Popover „Ansichtsoptionen“ (Platz). PNG und Video folgen dem Schalter; Einbettung zeigt die Ebene, `materials=0` blendet sie aus.

### Drehen und Sperren (Task_27, per Delegation)

Entschieden vom Agenten (Nutzer: Design-Entscheidungen delegiert), Abnahme mit der Durchsicht am Ende; Block `Drehen und Sperren` in [`docs/design/haupt-editor.html`](design/haupt-editor.html) (wörtlich in `src/ui/theme/editor.css`, per Test geprüft). Nur Tokens, Feld-Overlays achromatisch.

- **Drehgriff** `.h.rot`: Kreis 10 px an einem Stiel `.rot-stem` 24 px über der Mitte der oberen Kante, dreht mit der Form mit; Cursor `grab`. Die alte Drehzone außerhalb der Ecken bleibt. Während der Geste **Winkel-Chip** `.ed-dim.ed-angle` am Zeiger (Grad, eine Nachkommastelle; Umschalt rastet auf 15°).
- **Drehpunkt** `.ed-pivot`: Kreis mit Fadenkreuz, Standard = Lage der Form bzw. Mitte der gemeinsamen Hülle; am Standardort mit **Alt** ziehbar (sonst verschiebt Ziehen an der Mitte wie gewohnt die Form), ein versetzter Marker direkt (Trefferradius Maus 6 / Stift 8 / Touch 12 px); rastet auf Mitte, Ecken und Kantenmitten, sonst aufs Fangraster (Alt: frei). Nur Editor-Zustand, nicht in der Szene.
- **Tastatur** `[`/`]` ±15°, Umschalt bzw. `{`/`}` ±1°; Bearbeiten-Menü: 90° links/rechts, Spiegeln waagerecht/senkrecht, Sperren/Entsperren (Strg+L).
- **Touch:** zwei Finger, die **beide auf der ausgewählten Form** aufsetzen, drehen sie (eine Undo-Stufe); sonst bleibt es beim Zoomen/Schwenken der Ansicht.
- **Sperren:** Zeile „Sperren“ im Inspector (Objekt) als Segmentgruppe `.ed-lock` mit Größe/Lage/Drehung und Schloss-Knopf (alles), Hilfetext darunter; gesperrte Felder `disabled`. Im Feld Schloss-Marke `.ed-lockmark` an der rechten oberen Hüllecke jeder gesperrten Form, im Objektkopf des Inspectors ein Schloss-Badge (eine Objektliste gibt es nicht); gesperrte Griffe werden nicht gezeichnet. Gesperrte Formen bleiben auswählbar (Option „nicht auswählbar“ bewusst weggelassen: sonst ließe sich die Sperre im Feld nicht mehr lösen).

### Verlauf (Task_26, per Delegation)

Entschieden vom Agenten (Nutzer: Design-Entscheidungen delegiert), Abnahme mit der Durchsicht am Ende; Block `Verlauf` in [`docs/design/haupt-editor.html`](design/haupt-editor.html) (wörtlich in `src/ui/theme/editor.css`, per Test geprüft), Ansicht „Verlauf“. Herleitung: [`docs/research/Task_26-verlaufspuffer.md`](research/Task_26-verlaufspuffer.md).

- **Zeitleiste** `.time-hist` rechts neben der simulierten Zeit (Kopfleiste; Tablet in der Zeitleiste): Knopf „Schritt zurück“ (Icon `stepBack`), Regler (`.hist-range`, 96 px, Touch 200 px × `--touch-target`) über die Einträge – rastet ein; seit Task_43 über alle Positionen samt nachgerechneter Zwischenbilder, mit Szenenstand-Marken und Vorschau –, Anzeige `.hist-readout` „Gegenwart“ bzw. „−Δt“ in `--accent` (`.is-rewound`). Spanne, Eintragszahl und Position i/n im Tooltip und in `aria-valuetext`; nur angehalten bedienbar. Die Breite ist knapp bemessen, weil die Kopfleiste bei 1440 px sonst „Stationär lösen“ abschneidet.
- **Graph-Cursor** `.graph-cursor` (gestrichelt, `--accent`) am gewählten Zeitpunkt in allen Sensorgraphen.
- **Hinweis** beim Weiterrechnen ab einem früheren Eintrag: `toast--warn` mit Icon `stepBack`, 6 s, schließbar. Ohne Verlauf: Badge „Verlauf aus“ (`.time-hist-off`) mit Grund als Tooltip.
- **Einstellung** „Verlaufsspeicher“ im Szenen-Tab nach den Anzeigeeinheiten (Design-Dropdown: Standard, 32 MiB … 1 GiB, Aus), gespeichert im Browser (`heat2d.history`), nicht in der Szene.

### Berichte (Task_29, per Delegation)

Entschieden vom Agenten (Nutzer: Design-Entscheidungen delegiert), Abnahme mit der Durchsicht am Ende; Muster [`docs/design/bericht.html`](design/bericht.html) (Dialog und Berichtsseite), Abgleich `app-bericht.png` aus `tests/e2e/report.spec.ts` (Ablage `docs/screens/task29-bericht.png`). Herleitung: [`docs/research/Task_29-berichte.md`](research/Task_29-berichte.md), Abschnitt 6.

- **Dialog** „Bericht erstellen“ (Datei-Menü): `.dialog` bis 1120 px breit, zweispaltig – links Formular 340 px (Titel, Autor, Notizen als mehrzeiliges Feld `--bg-sunken`, darunter 2 × 2 Sprache/Papier/Vorlage/Format als `.select`, Abschnitte als Kontrollkästchen mit Hilfetext zu den Pflichthinweisen, Logo-Knopf `btn--sm`), rechts die Vorschau als `iframe` (immer hell, eigenes Stylesheet des Berichts) mit „Momentaufnahme bei t = …“ im Kopf. Fuß: Status/Fehler (`aria-live`), „Abbrechen“, „Speichern“ (`btn--primary`). Esc und Klick auf den Hintergrund schließen. Nur Tokens; Auswahl gemerkt (`heat2d.report`).
- **Berichtsseite (Druck, immer hell):** Farben wörtlich aus den hellen Tokens (`src/report/theme.ts`, per Test gegen `tokens.css`): Text `--text-primary`, Beschriftung `--text-secondary`, Linien `--border-subtle`, Tabellenkopf `--bg-panel`, Links `--accent-text`; Ampel `--ok`/`--warn`/`--error`. Schrift Roboto (PDF) bzw. Systemschrift (HTML). Größen in pt: Titel 18, Abschnitt 13, Unterabschnitt 11, Text 9,5, Tabelle 8,5, Fußzeile/Bildunterschrift 7,5. Ränder 20 mm, A4 Standard, Letter wählbar.
- **Kopf:** optionales Logo links (höchstens 110 × 40 pt), Titel, Autor · Datum, rechts im PDF QR-Code des Teilen-Links (72 pt, nur bis 1 200 Zeichen, sonst Hinweis „Link zu lang für einen QR-Code – die Szenendatei liegt dem Bericht bei.“); Linie 0,75 pt `--border-control`; darunter Kasten „Wichtige Hinweise“ (`--warn-subtle`, Rand `--warn` 0,75 pt) mit Pflichtwarnungen.
- **Tabellen:** nur waagerechte Linien 0,5 pt, Kopfzeile fett auf `--bg-panel`, wird auf jeder Seite wiederholt; Zahlenspalten rechtsbündig. Schlüssel-Wert-Tabellen 38 % / Rest, Beschriftung in `--text-secondary`.
- **Ampel:** immer Form + Text, nie nur Farbe – ● gut, ▲ Warnung, ■ Fehler, ○ ohne Bewertung (PDF als Vektorform 6 pt).
- **Graph:** 480 × 200 pt, Serien in `--series-1…6` **und** Strichmuster (durchgezogen, 6 3, 2 2, 8 3 2 3, 1 3, 10 4) – in Graustufen lesbar; rechte Achse in der Legende „(rechte Achse)“.
- **Bilder:** Temperaturfeld mit Legende im hellen Stil (weißer Grund), Bildunterschrift mit Zeit, Skala, Bereich und „Ohne Isothermen und Pfeile“.
- **Fußzeile:** „Heat2D x.y.z · Titel“ links, „Seite n von m“ rechts, 7,5 pt `--text-muted`.

### Vergleichsbericht (Task_54, per Delegation)

Entschieden vom Agenten (Design-Entscheidungen delegiert), Abnahme mit der Durchsicht am Ende; Muster [`docs/design/bericht.html`](design/bericht.html), zweite Zeile (Dialog „Vergleich“ und Übersichtsseite), Abgleich `app-vergleichsbericht.png` aus `tests/e2e/report-compare.spec.ts` (mit `HEAT2D_E2E_SHOTS`). Druckwerte wie „Berichte (Task_29)“, keine neuen Tokens.

- **Dialog** „Bericht erstellen“: bei mehr als einer Variante oben ein `.segmented` „Diese Variante | Vergleich“ (`aria-pressed`). Im Modus Vergleich: Varianten als Kontrollkästchen (Leistenreihenfolge, Status ≠ aktuell als Text „veraltet“/„nicht gerechnet“ in `--warn`), Hinweis „Mindestens zwei Varianten wählen.“ (dann „Speichern“ gesperrt); Kasten „Ohne aktuelles Ergebnis: …“ (`--warn-subtle`, Rand `--warn`) mit `btn--sm` „Fehlende jetzt rechnen“ (rechnet über `case.run` mit den Lauf-Einstellungen, danach neue Vorschau); Bezugsvariante und Richtung (2 Spalten), Zielgröße als `.select` mit „keine – ohne Rangfolge“ und den Zeilen der Vergleichstabelle (Beschriftung + Einheit). Vorlage „Nur Übersicht“ | „Vollständig“, Abschnitte des Vergleichs; Titel leer = „Variantenvergleich“ (Platzhalter). Kopf der Vorschau „Projektstand mit n Varianten“. Einstieg auch aus der Vergleichsansicht: Ghost-Knopf „Als Bericht exportieren“ neben „CSV“ öffnet den Dialog im Modus Vergleich, die Sortierzeile wird Zielgröße (Richtung der Zeile, neutral → kleiner besser).
- **Aufbau:** Kopf (Projekt, Varianten, Lauf-Einstellungen, App, Prüfsumme der Projektdatei; Tabelle „Ergebnis je Variante“ mit Status, Zustand, Rechenwerk, Gitter, Ampel) → Übersicht (Bezug, Zielgröße, Rangtabelle Rang | Variante | Wert | Δ zum Bezug | Δ relativ | Ergebnis | Genauigkeit; Vergleichstabelle Kennwert | Einheit | Varianten, höchstens **5 Variantenspalten je Tabelle** (A4 hoch, 8,5 pt), weitere als Folgetabelle; Δ-Tabelle „Δ absolut (Δ relativ)“ ohne Bezugsspalte) → je Variante ein Abschnitt (Herkunft inkl. 3D-Schnitt „Z = 20 mm aus „teil.stl““, Notiz, Änderungsliste wie „Änderungen“, Feldbild, Kennwerte, Sensoren, Bilanz, Ampel) → Differenzfelder → Sensorgraphen (ein Graph je Sensor, eine Linie je Variante) → Annahmen → Notizen → Anhang (Projektdatei, Vergleichs-CSV).
- **Markierungen (nie nur Farbe):** bester Wert fett + „★ bester“ (HTML/Markdown) bzw. Vektorstern 7 pt + fettes „bester“ (PDF; Roboto hat kein ★); Status und Ampel in Tabellen als Form + Text (● aktuell, ▲ veraltet, ○ nicht gerechnet; PDF Vektorform 6 pt wie Task_29). Spaltenkopf „Name (Bezug)“, „Name (veraltet)“.
- **Zahlen:** wie die Vergleichsansicht – Temperaturen in der Anzeigeeinheit mit 2 Nachkommastellen, Temperaturdifferenzen in K (bei °F in °F), Leistungen je Meter Tiefe (W/m), Δ relativ 1 Nachkommastelle mit Vorzeichen; „–“ ohne Wert.
- **Bilder:** Feldbilder aller Varianten mit **einer** gemeinsamen Farbskala (Bereich über alle Felder, Skala der Ansicht), Differenzfelder mit der Skala „differenz“ symmetrisch um 0 K (±größte Abweichung); Quelle das gespeicherte, auf ≤ 128 Zellen je Seite gemittelte Feld, ganzzahlig auf ≤ 384 px vergrößert (nächster Nachbar, scharf im Druck). Kurven: Serienfarbe + Strichmuster je Variante (wie Task_29/52).
- **Bildvergleich und Auswahl (Task_85, per Delegation, Sichtprüfung durch den Nutzer steht aus):** keine neuen Komponenten, Klassen oder Tokens. Im Dialog (Modus Vergleich) unter den Varianten drei weitere Kontrollkästchen-Gruppen im Muster der Abschnittswahl (`fieldset.field` + `legend.label` + `.checks` mit `.check`): **Bilder: Größen** (nur Größen mit Ergebnisfeld in einer gewählten Variante, Namen wie die Feldwahl der Ansicht; Hinweis `.help` zu Skala und Differenzbildern), **Sensoren** (nur wenn die Ergebnisse Sensoren haben), **Kennwerte** (Gebiet, Körper, Sensoren, Energiebilanz, Kennzahlen; Hinweis „wird im Projekt gespeichert“). In der Vergleichsansicht über der Tabelle zwei `.ed-cmp-ctl`-Zeilen mit `.ed-cmp-label` und `.check` (Kennwerte, Sensoren). Im Bericht neuer Abschnitt **Bildvergleich** (nach der Übersicht): je Größe ein Bildraster – HTML `display: flex; flex-wrap: wrap` mit Inline-Stil (bis drei Bilder je Zeile, das Stylesheet des Einzelberichts bleibt bytegleich), PDF Zeilen zu drei Spalten, je Zeile unteilbar, Markdown Bilder in einer Zeile –, Variantenname unter jedem Bild, Hinweis statt Bild in `--warn`-Druckfarbe; darunter die Legende als SVG (360 × 42 pt: „Größe in Einheit · feste Skala/auto“, Verlauf aus 64 Rechtecken, Grenzen gerundet mit `formatAxisRange`, Einheit über `scaleDisplay`) und bei gemischten festen Skalen ein Warnhinweis. Differenzbilder weiterer Größen als Raster im Abschnitt Differenzfelder (Temperatur unverändert einzeln).

### Materialbibliothek und Ränder (Task_08, per Delegation)

Ergänzt im Block `Materialbibliothek und Ränder` von [`docs/design/haupt-editor.html`](design/haupt-editor.html) (wörtlich in `src/ui/theme/editor.css`, per Test geprüft), nur aus Tokens; Ansichten „Materialbibliothek“, „Eigenes Material“ (hell, Englisch) und „Szene: Ränder“. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.**

- **Dialog** `.ed-scrim` (über dem ganzen Editor, `--scrim`, `--z-dialog`) + `.dialog.dialog--wide` (760 × max. 600 px): Kopf mit Titel und Schließen; Werkzeugzeile `.lib-tools` (Suchfeld mit Lupe, Kategorie-Dropdown „Alle Kategorien“ + 9 Kategorien + „Eigene Materialien“); zwei Spalten `.lib-cols`: links `.list.lib-list` mit Gruppenköpfen `.lib-group`, Zeile = Kennfarbe (`.swatch`, Datenwert der Bibliothek), Name, λ als `.meta`; rechts `.lib-detail` mit Name + Kategorie-Badge, λ/ρ/c_p/ε als `.ed-prop`, Gültigkeitsbereich, Quellen je Wert als Links (`.lib-src`), Ghost-Knopf „Als eigenes Material bearbeiten“. Fuß: „Eigenes Material“ links, „Abbrechen“, „Zuweisen“ (primär).
- **Eigenes Material:** rechte Spalte wird zum Formular (Name, λ, ρ, c_p als Eingabefelder mit Einheit, Phase Fest/Fluid als Segmented, „Übernehmen“, „Löschen“ nur wenn unbenutzt, Hinweis „wird in der Szene gespeichert“).
- **Bedienung:** Esc schließt (auch ohne Fokus im Dialog), Klick auf den Scrim schließt, Doppelklick bzw. Enter in Suche/Liste weist zu, Pfeiltasten wechseln die Auswahl. Editor-Kürzel ruhen, solange der Dialog offen ist. Touch-Dichte: Werkzeugzeile und Spalten untereinander, Dialog volle Höhe.
- **Inspector Objekt:** unter λ/ρ/c_p der Ghost-Knopf „Materialbibliothek öffnen“ wie im Entwurf. Leistung zeigt bei Einheit W den Hinweis „gesamt bei d Tiefe (2D-Schnitt)“.
- **Inspector Szene:** Feld zusätzlich „Tiefe“ (m, Standard 1 m) mit Hilfetext zur 2D-Annahme und „Hintergrund“ (Dropdown + Bibliotheks-Icon-Knopf); Abschnitt „Ränder“: Umgebungstemp. (setzt die Anfangstemperatur der Szene und zieht Ränder mit, die auf der alten Umgebung standen) und je Seite (Oben, Unten, Links, Rechts) ein Dropdown Adiabat / Feste Temp. / Wärmestrom / Wärmeübergang mit Wert als Trail, darunter eingerückt `.bnd-params` (T bzw. q bzw. h und T∞); Abschnitt „Einheiten“: Segmented Temperatur °C/K und Leistung W/m oder W (Einstellung im Browser, nicht in der Szene). Der Physik-Abschnitt des Entwurfs bleibt bis Task_14/16 weg.

### Sensoren, Graph und Energiebilanz (Task_09, per Delegation)

Ergänzt im Block `Sensoren und Messwerte` von [`docs/design/haupt-editor.html`](design/haupt-editor.html) (wörtlich in `src/ui/theme/editor.css`, per Test geprüft), nur aus Tokens; Ansichten „Messwerte“ (dunkel, DE) und „Messwerte hell (EN)“. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.**

- **Sensor-Werkzeug** (S): Knopf mit Flyout-Marke öffnet ein `.menu` mit Thermometer, Wärmestromsensor, Bereichsmittel; S wechselt den Typ der Reihe nach. Thermometer per Klick; Wärmestromlinie per Ziehen (Normale rechts der Zugrichtung) oder Klick (60 px); Bereichsmittel per Ziehen oder Klick (40 × 40 px). Danach Werkzeug Auswahl, Sensor ausgewählt. Pins haben Vorrang vor Formen; Ziehen am Pin verschiebt (ein Kommando).
- **Feld:** Pins wie entworfen (Kreis Thermometer, Quadrat Wärmestrom; Bereichsmittel neu `.sensor--area`: Ring statt Punkt), Chip mit Kennfarbe, ID und Wert; `.sensor--flip` nahe am rechten Rand. Wärmestromlinie und Rechteck als Konturen (`.ol-halo`/`.ol-ink`, Rechteck gestrichelt `.ol-area`), kleiner Pfeil `.ol-arrow` bei ¾ der Linie zeigt die positive Richtung. Alles achromatisch.
- **Sensorliste** `.list.ed-sensorlist`: Kennfarbe, ID (fett), Name, Wert; Auswahl synchron mit dem Feld; „+“ im Kopf wählt das Sensor-Werkzeug.
- **Verlauf:** Kopf mit Zeitraum-Dropdown (Gesamter Verlauf, Letzte 1 min/5 min/1 h), Anhalten/Fortsetzen (`.icon-btn[aria-pressed]`), CSV-Download (`.graph-tools`). Temperaturen an der linken Achse, Leistungen gestrichelt (`.series--right`) an der rechten Achse mit eigener Einheit; Einheiten oben an den Achsen, unten „−5 min … jetzt“ (live) bzw. Zeitpunkte (angehalten/gezoomt). Mausrad zoomt die Zeitachse, Doppelklick zurück zu live. Legende mit `.swatch--line` bzw. `.swatch--dash`.
- **Energiebilanz:** Zeilen Zugeführt, Abgeführt, Gespeichert (mittlere Leistung seit der letzten Änderung, Tooltip nennt das Fenster), Balken `.ed-bar` (Abfuhr `--series-1`, Speicher `--series-3`, Rest in Ampelfarbe), Bilanzfehler als `.badge` mit Form, darunter `.row--crit` Zeitschritt und kleinster Körper mit eigener Ampelform. Kopf-Badge mit relativem Fehler.
- **Kopfleiste:** Ampel `.badge--ok/--warn/--error` mit „gut/prüfen/unzuverlässig“ bzw. neutral „–“, Tooltip mit allen Kriterien. Bei „prüfen“/„unzuverlässig“ Toast unten rechts im Canvas-Bereich mit den Gründen (ohne Aktion „Zu Genau wechseln“, die kommt mit den Modi in Task_11).
- **Inspector Objekt (Sensor):** Kopf mit Typ-Icon, Name, Badge „ID · Typ“; Geometrie (Position X/Y in mm; Wärmestrom zusätzlich Länge und Normale in °, Bereichsmittel B/H), Erklärtext; Abschnitt Messwert; Fuß „Löschen“.
- **Statusleiste:** „T unter dem Zeiger“ neben x/y (Fühler im Sensorprogramm). **Tablet quer:** Leiste mit Sparkline (`.graph` 260 × 48), bis zu vier Werten, Bilanzfehler-Badge, Aufklappen; Tablet hoch: Tab „Messwerte“ im Sheet.

### Visualisierung Wärme (Task_10, per Delegation)

Ergänzt im Block `Visualisierung Wärme` von [`docs/design/haupt-editor.html`](design/haupt-editor.html) (wörtlich in `src/ui/theme/editor.css`, per Test geprüft), nur aus Tokens; Ansichten „Visualisierung“ (dunkel, DE, Anzeigeoptionen offen) und „Visualisierung hell (EN)“ (Cividis, Bereich fest, Farbskalen-Dropdown offen). **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.**

- **Ansicht-Leiste:** Farbskala als Dropdown (170 px) mit Mini-Verlauf `.ramp-swatch` vor dem Namen, auch in den Einträgen; Reihenfolge Inferno (Standard), Viridis, Cividis, Wärmebild. Schalter Isothermen und Wärmestrom (beim ersten Start beide an wie im Entwurf „Desktop befüllt“), dahinter Tracer und Stromlinien (Task_15; nur in Strömungsszenen, sonst deaktiviert mit Begründung). Danach Icon-Knopf `sliders` „Anzeigeoptionen“ (`aria-expanded`/`aria-pressed`) mit Popover `.ed-viewopts` (340 px, `--bg-raised`, `--shadow-2`, `--z-popover`), schließt mit Esc oder Klick daneben.
- **Anzeigeoptionen:** Skala Automatisch/Fest (Segmented); Bereich Min/Max als Eingabefelder in der Anzeigeeinheit der angezeigten Größe (seit Task_83 immer bearbeitbar – eine Eingabe bei „Automatisch“ hält die Skala fest; bei „Automatisch“ zeigen sie die aktuellen Grenzen; dieselben Zeilen wie im Skalen-Popover, Komponente `ScaleFields`); Hilfetext; Isothermen-Abstand als Dropdown (Automatisch mit aktuellem Wert, 0,1/0,2/0,5/1/2/5/10/20/50 K); Pfeillänge Linear/Logarithmisch. Tablet: dieselben Zeilen im Popover `.ed-pop` „Ansicht“ (Rail bzw. Dock), dafür 360 px breit (statt 280 px) und bei wenig Höhe scrollbar. Einstellungen sind Browser-Einstellungen (wie die Anzeigeeinheiten), nicht Teil der Szene – außer der festen Skala (seit Task_83 je Größe in der Szene).
- **Automatische Grenzen:** Feldminimum/-maximum (alle Zellen, laufend auf der GPU ermittelt), in der Anzeigeeinheit nach außen auf einen schönen Schritt (1-2-5, ≈ 6 Intervalle) gerundet, Mindestspanne 10 K mit dem Minimum am unteren Ende (gleichmäßiges Feld bleibt dunkel und ruhig). „Fest“ hält die eingegebenen Grenzen; Werte außerhalb nehmen die Endfarben an.
- **Isothermen:** Niveaus bei Vielfachen des Abstands in der Anzeigeeinheit (°C-Niveaus bei °C, K-Niveaus bei K); automatisch ≈ 8 Linien über den Skalenbereich. Gezeichnet in Bildschirmauflösung über dem Feld: 1 CSS-px weißer Kern (Deckkraft 0,85) über 1 px schwarzem Halo je Seite (0,55) – dieselben Werte wie die Pfeile/Konturen der Entwurfs-Feldzeichnung; kantengeglättet, gleiche Stärke bei jedem Zoom.
- **Wärmestrompfeile:** q = −k∇T aus den Flächenflüssen (wie die Wärmestromsensoren), auf einem groben Raster mit ≈ 28 CSS-px Abstand (Zweierpotenz in Zellen, folgt dem Zoom), Pfeil mittig am Rasterpunkt; Schaft 1 px, Spitze 5 × 7 px, Kern/Halo wie Isothermen. Länge: linear (∝ |q|) oder logarithmisch über 3 Dekaden (je Dekade ein Drittel), volle Länge = 0,9 × Rasterabstand bei der Referenz q_ref = nächster 1-2-5-Wert über dem größten sichtbaren Betrag; kürzere als 2 px entfallen.
- **Legende:** Titel „T“ + Einheit, rechts Knopf auto/fest (`button.range-lock`: „auto“ bzw. Schloss + „fest“; seit Task_83 für jede Größe, Klick öffnet das Skalen-Popover, siehe „Feste Farbskala je Größe“). Ticks auf schönen Werten (Lage nach Wert, nicht gleichmäßig), Isothermen als Marken `.iso-mark` (weiß mit schwarzem Halo) auf dem Verlauf; darunter `.legend-extra` mit „Isothermen alle 5 K“ (Icon `isotherm`) und Referenzpfeil (`.legend-arrow`, Kern/Halo) + Betrag q_ref + „log.“/„linear“. Zwischen Titel und Verlauf `--space-2` Abstand (behebt die Überlappung von Titel und oberstem Tick seit Task_03). Horizontal (Tablet hoch): Ticks nach Lage positioniert, Extras in einer Zeile.
- **Overlay-Ebene:** `.ed-overlay-gl` (Canvas über dem Feld, unter Konturen, Sensoren und Auswahl; keine Zeigerereignisse).

### Stationär lösen und Modi (Task_11, per Delegation)

Ergänzt im Block `Stationär lösen und Modi` von [`docs/design/haupt-editor.html`](design/haupt-editor.html) (wörtlich in `src/ui/theme/editor.css`, per Test geprüft), nur aus Tokens; Ansicht „Stationär lösen“ (Desktop dunkel, Modus Genau, Lösen läuft, Ergebnis-Toast). **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.**

- **Modus Interaktiv/Genau:** das vorhandene Segmented in der Kopfleiste (Tablet: ebenfalls Kopf) schaltet live um; Genau = Teilschritt 4·Δt_pos statt 27·Δt_pos (RKL2 s = 4 statt 10), Löser-Toleranz 10⁻⁶ statt 10⁻⁵ (Energienorm), strengere Ampel (oben). Browser-Einstellung (`heat2d.mode`), nicht Teil der Szene.
- **Stationär lösen** (Knopf in der Zeitsteuerung, Tablet hoch in der Zeitleiste; Kürzel Strg+Enter): Während des Lösens wird der Knopf zu `.btn.steady-run` „Abbrechen“ mit Fortschritt in Prozent (Tabellenziffern, aus der logarithmischen Abnahme des Fehlermaßes bis zur Toleranz) und einem 2-px-Balken `.steady-bar` in `--accent` an der Unterkante; die Simulation pausiert solange, Szenenänderungen werden danach übernommen. Abbrechen lässt das Feld unverändert. Bei 1024² dauert das Lösen typischerweise < 0,1 s, der Laufzustand ist dann nur kurz sichtbar.
- **Ergebnis:** Toast `.toast--ok` „Stationärer Zustand erreicht“ mit „Residuum 8,2 · 10⁻⁶ nach 14 Zyklen (31 ms)“ (verschwindet nach 6 s), bei Nicht-Konvergenz oder unlösbarem Problem (adiabat ohne feste Temperatur) `.toast--error` mit Grund. Die simulierte Zeit läuft weiter, die Energiebilanz beginnt neu (die Anzeige hält bis zur nächsten Diagnose den letzten Wert).
- **Ampel-Toast:** im Modus Interaktiv mit Aktion „Zu „Genau“ wechseln“ (`.btn.btn--sm` in `.t-action`), wie im Entwurf „Englisch, Warnung“.

### CPU-Modus (Task_12, per Delegation)

Ergänzt als Ansicht „CPU-Modus“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html) (Desktop dunkel, laufende Simulation); **keine neue Komponente und kein neues CSS** – nur vorhandene Bausteine und Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.**

- **Hinweis statt Meldungskarte:** Ohne nutzbares WebGPU (oder mit `?backend=cpu`) entfällt die Karte `.ed-hint` in der Feldmitte; stattdessen erscheint beim Start ein Toast `.toast` (Standard-Akzent-Rand, Icon `cpu`) unten rechts im Canvas-Bereich (`.ed-toasts`, gemeinsam mit Ampel-, Ergebnis- und Fehler-Toasts übereinander): Titel = Grund („WebGPU ist nicht verfügbar“, „Keine passende Grafikkarte gefunden“, „Die GPU konnte nicht gestartet werden“ bzw. „CPU-Modus“ bei manueller Wahl), Text = Erklärung, Gittergrenze („höchstens 256 Zellen je Seite“) und – falls nötig – „Die Szene wurde von 256 × 256 auf 128 × 128 Zellen heruntergerechnet.“; schließbar.
- **Statusleiste:** Badge `badge--warn` „CPU-Modus (kein WebGPU)“ bzw. „CPU-Modus“ (manuell) mit Erklärung als Tooltip (`title`), rechts „Genauigkeit f64“ statt „f32“. Tablet quer: Badge „CPU“ (`badge--warn`) in der unteren Leiste.
- **Feld und Overlays:** gleiche Farbskalen, Legende, Isothermen und Pfeile (Canvas 2D, Kern `--overlay-ink` 0,85 über Halo `--overlay-halo` 0,55 wie im WebGPU-Pfad); Isothermen enden am äußersten Zellmittelpunkt (halbe Zelle Rand).
- **Auflösung:** Dropdown im Inspector nur 32…256; geladene Szenen höchstens 128 Zellen je Seite.
- **Fehler aus der Simulation** (Worker): Toast `.toast--error` „Fehler in der Simulation“ mit Meldung.

### Auslieferung (Task_22, per Delegation)

- **App-Icon:** das Logo aus dem Design (Inferno-Stützstellen) als `public/icons/icon.svg` (abgerundet) und `maskable.svg` (Vollfläche mit Schutzrand), PNG 192/512/1024, Apple-Touch 180; Tauri-Icons daraus erzeugt.
- **Update-Hinweis der PWA:** Toast (`.toast` mit Info-Icon) „Neue Version verfügbar“ mit `btn--primary` „Neu laden“, unten rechts wie die übrigen Toasts.
- **Ansicht-Leiste mit Strömung:** Variante `ed-viewbar--dense` (Abstand `--space-3`, Beschriftungen „Feld“/„Farbskala“ nur als aria-label), damit bei 1440 px die Farbskala-Auswahl nicht unter die Schalter rutscht (Befund beim Abgleich).
- **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.** Screenshots: `docs/screens/hero-*.png`.

### Galerie und Validierung (Task_21, per Delegation)

Neue Komponente `GalleryDialog.svelte` aus Design-System-Bausteinen (`.dialog` 880 × 720 px, `.tabs`/`.tab`, Karten auf `--bg-panel` mit `--radius-md`, `.badge--outline` „WebGPU“, `.badge--ok`/`--error`), nur Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus** (der Task sah eine Abnahme im Artefakt vor). Abgleich: `galerie.png`, `validierung.png` aus `tests/e2e/gallery.spec.ts` (Ablage `docs/screens/task21-*.png`).

- **Datei → Beispiele und Galerie …** (bis 1.2.0 „Galerie und Validierung …“; die Menüeinträge „Beispiel öffnen“, „Beispiel: Kanal …“, „Beispiel: Haus …“ sind entfallen, die leere Szene bietet „Beispiele …“): Tab *Beispiele*: Kategorien als Überschriften, Karten (Titel, Badge „WebGPU“ bei Strömung, Badge „grobes Gitter“ mit Tooltip bei Ausnahmen von der Zellregel (`coarse`, nur „Haus in der Sonne“), Erklärung, „Öffnen“; ohne WebGPU öffnen Beispiele mit Strömung trotzdem und laufen ohne Strömung, Tooltip am Badge und Knopf erklärt es – wie früher über das Datei-Menü). Tab *Validierung*: Hinweistext mit Modus, „Schnelle Fälle ausführen“, „Alle ausführen“ bzw. „Abbrechen“; Tabelle Fall (Titel, Kenngröße · Quelle · Laufzeit, Details in Monospace, Fehler `help--error`) · Soll (± Toleranz bzw. „≤“, „<“, „>“) · Ist · Abweichung · Ampel-Badge „erfüllt“/„verfehlt“ bzw. Fortschritt in % · „Ausführen“.
- **Projektbeispiele (Task_56, per Delegation):** Kategorie „Varianten und Optimierung“ wie die übrigen Kategorien. Karten eines Projekts tragen vor den anderen Badges ein `.badge.badge--outline` „3 Varianten“ / „3 variants“ (Zahl + Wort, also Form und Text statt Farbe; Tooltip erklärt „öffnet mit Variantenleiste“). Kein neues CSS und kein neues Symbol (die Symbolbibliothek hat kein passendes „Ebenen“-Zeichen; ein Text-Badge ist eindeutiger). „Öffnen“ bleibt der gleiche Knopf. Das Design-Artefakt hat keine Galerie-Ansicht; maßgeblich ist dieser Abschnitt.

### Teilen, Einbetten, Export (Task_20, per Delegation)

Neue Komponente `ShareDialog.svelte` aus Design-System-Bausteinen (`.dialog` 640 px, `.input-wrap`, `.check`, `.btn`, `.help`), nur Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.** Abgleich: `share-dialog.png`, `embed.png` aus `tests/e2e/share.spec.ts` (Ablage `docs/screens/task20-teilen.png`, `task20-embed.png`).

- **Datei → Teilen und exportieren …:** Abschnitte *Link* (Monospace-Feld, Kopieren, Hinweis mit Zeichenzahl bzw. Fehlertext `help--error` bei zu großer Szene), *Einbetten (iframe)* (Zeitsteuerung/Messwerte, Breite × Höhe; mit Messwerten Standardhöhe 640 px), Snippet-Feld mit Kopieren, *Exportieren* (Bild, Sensoren CSV, Feld CSV, Feld VTK, Video mit Dauer in s), Statuszeile.
- **Einbettung:** nur Feld mit Legende auf `--bg-canvas`; optional Zeitleiste oben (`.ed-time`, 52 px) und Messbereich unten (212 px); keine Menüs, Werkzeuge, Inspector, Statusleiste, keine Genauigkeits-/CPU-Toasts.
- **PNG-Export:** Feld (längere Seite 1024 px) und Legendenstreifen 132 px rechts in den Farben der aktuellen Ansicht (`--bg-canvas`, `--text-primary`, `--text-muted`, `--font-ui`).

### KI-Verbindung (Task_19, per Delegation)

Neue Komponente `McpDialog.svelte` aus Design-System-Bausteinen (`.ed-scrim`, `.dialog`, `.field-row`, `.input-wrap`, `.btn--primary`/`--danger`), nur Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.** Abgleich: `mcp-dialog.png`, `app-mcp.png` aus `tests/e2e/mcp.spec.ts` (Ablage `docs/screens/task19-mcp*.png`).

- **Datei → KI-Verbindung (MCP) …** öffnet einen modalen Dialog (420 px). **Nicht verbunden:** Erklärung; Abschnitt „Von einem Assistenten einrichten lassen“ mit Hilfetext, schreibgeschütztem Prompt (`textarea.code.mono`, 7 Zeilen, Sprache der App, enthält `npx -y heat2d-mcp`, `claude mcp add …`, Claude-Desktop-Eintrag und `heat2d_open`) und Knopf „Prompt kopieren“ (2 s „Kopiert“); Hinweis zur Zustimmung, Port, Statuszeile (Nicht verbunden · Verbinde … · `--error` Fehlertext), Hilfetext; Fuß „Verbinden und erlauben“. **Verbunden:** nur Statuszeile `--ok` „Verbunden · n Aufrufe“ und Hinweis zum Zugriff; Fuß „Trennen“.
- **Statusleiste:** `.badge--ok` „MCP“ mit Tooltip, solange die Verbindung besteht.
- **Kopplung ohne Installation (Task_81, per Delegation, kein neues CSS):** Öffnet ein MCP-Server die App mit Kopplungslink, erscheint unten rechts in `.ed-toasts` ein `.toast` (Icon `info`, Rolle `alertdialog`) „KI-Assistent möchte Heat2D steuern“ mit Text (Port, was erlaubt wird, wo man trennt) und drei Knöpfen `btn--sm btn--primary` „Erlauben“, `btn--sm` „Immer erlauben“, `btn--sm btn--ghost` „Ablehnen“; kein Schließen-Kreuz (eine Entscheidung ist nötig). Schlägt die Kopplung fehl: `.toast--error` „KI-Verbindung fehlgeschlagen“ mit Grund und Hinweis (Server, 10-min-Frist, Browser-Abfrage), schließbar. Abgleich: `docs/screens/task81-mcp-pair.png`.

### Skriptkonsole (Task_18, per Delegation)

Neue Komponente `ScriptConsole.svelte`, nur aus Tokens (komponenteneigenes CSS, Rahmen `.dialog`). **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.** Abgleich: `app-konsole.png` aus `tests/e2e/console.spec.ts` (Ablage `docs/screens/task18-konsole.png`).

- Öffnen über **Bearbeiten → Skriptkonsole …**; nicht-modales Panel unten links im Feldbereich (`--z-panel`, 560 × 420 px, kleiner bei wenig Platz), Toasts bleiben rechts sichtbar; die Simulation läuft weiter.
- Kopf: Titel, `.badge--outline` „n Aufgaben“ (nur bei geplanten Aufgaben), `btn--ghost` „Leeren“, `btn--danger` „Stopp“ (nur aktiv, wenn ein Skript läuft oder Aufgaben geplant sind), Schließen.
- Ausgabe `--bg-sunken`, Monospace `--fs-sm`: Eingabe-Echo „›“ in `--text-secondary`, Ergebnis `--accent-text`, Warnung `--warn`, Fehler `--error`; leer ein Hinweistext.
- Fuß: mehrzeiliges Eingabefeld (Monospace, Fokusring wie `.input-wrap`), „Ausführen“ (`btn--primary`); Strg+Enter führt aus, Esc schließt.

### Sonne und Thermostat (Task_17, per Delegation)

Nur Beschreibung, **kein neues CSS**; neue Komponente `NumberInput.svelte` (Zahlenfeld ohne Einheitenumrechnung im Stil von `UnitInput`: `.input-wrap > .input--num .unit`, Fehlerzustand `.is-error`). **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.** Abgleich: `inspector-sonne.png`, `inspector-thermostat.png`, `app-haus-sonne.png` aus `tests/e2e/sun.spec.ts` (Ablage `docs/screens/task17-haus-sonne.png`).

- **Szenen-Tab „Sonne“** (vor „Strahlung“): `.segmented` Aus | Winkel | Ort/Zeit. Winkel: `UnitInput` Einfallswinkel (°) und Bestrahlung (W/m²). Ort/Zeit: Start als Textfeld (ISO ohne „Z“, Einheit „UTC“), Breite, Länge, Ausrichtung +x (°), Direktstrahlung (W/m²), Tagesgang Aus | An; Hilfetext zur Projektion.
- **Objekt-Tab, Rolle Wärmequelle:** Zeile „Thermostat“ `.segmented` Aus | Zweipunkt | PI (deaktiviert ohne Temperatursensor, Hinweistext); darunter Sensor (Dropdown der Thermometer/Bereichsmittel), Sollwert (Temperatur), Zweipunkt: Schaltdiff. (K), PI: K_p (1/K), T_i (s); Hilfetext je Modus.
- **Material:** Zeile „α_s / τ_s“ unter ε; eigenes Material im Bibliotheksdialog mit Feldern α_s und τ_s (leer = Standard).
- **Messbereich:** Block „Thermostate“ (wie Kennzahlen, `.ed-balance`) mit „Heizkörper ← T1 · 100 %“. **Abweichung:** Die Stellgröße steht dort statt als Kurve im Graphen (der Graph hat nur zwei Achsen: Temperatur links, Leistung bzw. Geschwindigkeit rechts).
- **Statusleiste:** „Sonne β · G₂D“ bzw. „Sonne unter dem Horizont“ / „Sonne · wird berechnet …“.
- **„Stationär lösen“** mit Sonne oder Thermostat deaktiviert (Tooltip).

### Strahlung (Task_16, per Delegation)

Nur Beschreibung, **kein neues CSS, keine neue Komponente**. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.**

- **Szenen-Tab „Strahlung“** (nach „Strömung“): `.segmented` Aus | An; je Seite Design-Dropdown Umgebung (Trail: Strahlungstemperatur) | Reflektierend, bei Umgebung darunter eingerückt `.bnd-params` mit `UnitInput` „Strahlungstemp.“ in der Temperatur-Anzeigeeinheit; Hilfetext zum Modell.
- **Material:** im Objekt-Tab unter λ/ρ/c_p eine Zeile „ε“ (nur Festkörper; ohne Angabe „0,90 *“ mit Tooltip „Standardwert“); im Bibliotheksdialog beim eigenen Material ein Zahlenfeld „ε“ (leer = Standard, Fehlerzustand außerhalb 0…1).
- **Statusleiste:** „Strahlung · n Flächen · Sichtfaktoren x ms“ (Tooltip: Stücke, Außenflächen, größte simulierte Zeit je Bild); während der Neuberechnung „Sichtfaktoren werden berechnet …“, Fehler als `badge--error`.
- **„Stationär lösen“** mit Strahlung deaktiviert (Tooltip mit Begründung).

### Strömungsvisualisierung und Zeitraffer (Task_15, per Delegation)

Umgesetzt mit vorhandenen Komponenten; einzige CSS-Ergänzung `.time-select .select { width: auto }` (Zeitraffer-Dropdown wie im Entwurf `style="width:auto"`, auch im Artefakt nachgezogen). **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.** Abgleich: Screenshots `app-tracer-stromlinien.png`, `app-leitungs-zeitraffer.png` aus `tests/e2e/flow-overlay.spec.ts`.

- **Zeitsteuerung:** hinter `.time-readout` das Zeitraffer-Dropdown (`Select`, Testid `speed`) „× 1 | × 10 | × 100 | × 1000 | max“ (Standard max = so schnell das Bildbudget erlaubt; Tooltip erklärt das Ziel „simulierte Sekunden je Sekunde“); der erreichte Faktor steht wie bisher in `.sub` („läuft, × N erreicht“). In Strömungsszenen daneben die Zeit-Betriebsart (`Select`, Testid `time-mode`) „Transient | Leitungs-Zeitraffer“ mit Tooltip zu allen drei Betriebsarten (stationär = Knopf „Stationär lösen“). Einstellung im Browser (`heat2d.time`), nicht in der Szene. Tablet hoch: in der Zeitleiste.
- **Leitungs-Zeitraffer angezeigt (Task_24: Konvektion fehlt, deutlich warnen):** Statusleisten-Element der Strömung wird zum `badge--warn` „Strömung eingefroren · nur Leitung“ (Tooltip: Konvektion wird nicht gerechnet); dauerhaft rechts neben der Betriebsart-Auswahl ein `badge--warn` nur mit Warnsymbol (`.conv-flag`, zugänglicher Name „ohne Konvektion“, Erklärung als Tooltip; ohne Text, weil die Kopfleiste bei 1440 px sonst überläuft; Testid `convection-flag`), solange der Zustand gilt. Beim Wechsel in den Zustand (Umschalten oder Laden/Öffnen einer Strömungsszene mit gespeichertem Leitungs-Zeitraffer, auch in Galerie, Teilen-Link und Einbettung) erscheint ein `toast--warn` „Konvektion wird nicht gerechnet“ mit Text und Aktion „Zu „Transient“ wechseln“ (Testids `convection-toast`, `switch-transient`) – Muster wie „Zu „Genau“ wechseln“. Schließen blendet nur den Toast aus; er kommt beim nächsten Eintritt in den Zustand oder beim Laden wieder. Kein Hinweis ohne Strömung, in „Transient“ oder im CPU-Modus (Strömung läuft dort nicht, eigener Hinweis). Die Genauigkeitsampel bleibt unverändert (sie bewertet Numerik, nicht die gewählte Physik). Nicht automatisch umschalten; „Stationär lösen“ ist in dieser Betriebsart frei (rechnet ebenfalls nur Leitung).
- **Tracer und Stromlinien:** achromatisch wie alle Feld-Overlays (`stroke()`: weißer Kern, schwarzer Halo, Deckkraft 0,85/0,55, vormultipliziert) in Bildschirmauflösung über Isothermen/Pfeilen: Tracer als Punkte (Kern-Radius 1 CSS-px, sanftes Ein-/Ausblenden über die Lebensdauer), Stromlinien als 1-px-Linien mit Halo (Deckkraft 0,8) aus einem gleichmäßigen Saatraster (≈ 22 Saaten auf der längeren Seite). Über allen Feldern (Temperatur, Geschwindigkeit, Wirbelstärke) erlaubt.
- **Feld „Wirbelstärke“:** dritter Knopf im Feld-`.segmented` (ω = ∂v/∂x − ∂u/∂y, 1/s), Farbskala **Cividis** mit symmetrischem Bereich ±nice(|ω|max) (vorzeichenbehaftet, farbfehlsichtigenfreundlich), Legendentitel „ω“ mit Einheit 1/s. Der Bereich des Felds „Geschwindigkeit“ kommt jetzt aus einer echten Max-Reduktion von |u| (vorher CFL-Schranke).
- **Anemometer:** vierter Sensortyp im Flyout (Icon `anemo`, Pin `.sensor--anemo`, ID-Präfix U), Wert „|u| m/s · Richtung °“ (0° = +x, gegen den Uhrzeigersinn); im Graph rechte Achse in m/s, wenn keine Leistungssensoren da sind.

### Umrisse erkennen (Task_45, per Delegation)

CSS-Block „Umrisse erkennen“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test); nur Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.** Screenshot: `docs/screens/task45-konturerkennung.png`.

- **Dialog** nutzt das Gerüst von Task_44 (`.dialog--import`, `.ed-import-preview`, `.ed-import-settings`, `.ed-import-stats`): links das Bild (Deckkraft 0,6) mit den erkannten Konturen darüber – achromatisch wie alle Feld-Overlays (`--overlay-ink` 1,5 px auf `--overlay-halo` 3 px), **Löcher gestrichelt** (4/3) –, darunter Quellname · Pixelmaß, Kennzahlen Teile/Löcher/Knoten/Rechenzeit und bei leerem Ergebnis ein Hinweis in `--warn`. Rechts: **Kanal** (Select Helligkeit/Transparenz/Farbabstand, beim Farbabstand Farbfeld `.ed-trace-color`), **Schwelle** (Regler, deaktiviert solange „automatisch (Otsu)“ an ist; zeigt dann den Otsu-Wert), Schalter **Invertieren**, Regler **Glättung** (px), **Glätte** (seit Task_80, vorher „Detailgrad“; rechts = glatter, Anzeige der Toleranz in px, logarithmisch 0,25–8 px, Standard 4 px; alle Verfahren laufen durch die Konturglättung), **Mindestfläche** (% der Bildfläche), Schalter **Bild danach ausblenden**, Hilfetext. Regler `.ed-trace-slider` = natives `range` (`accent-color: var(--accent)`) + Wert rechts (64 px, Tabellenziffern); Touch-Dichte hebt die Höhe auf `--touch-target`. Fuß: **Abbrechen**, **Weiter …** (primär, deaktiviert ohne Teile) → Übernahme-Dialog aus Task_44 mit der Lage des Bilds und „eine Form je Teil“.
- **Einstiege:** Einfügen-Flyout und Datei-Menü „Bild nachzeichnen …“ (Icon `freehand`; lädt PNG/JPEG als Bild hinter dem Feld, größtmöglich in 90 % des Gebiets, und öffnet den Dialog), Inspector eines PNG/JPEG-Bilds „Umrisse erkennen …“ (`btn--sm` neben „Als Hintergrund“).

### Konturauswahl und Nachfahren (Task_46, per Delegation)

Erweitert den Dialog „Umrisse erkennen“; CSS wortgleich in Artefakt und `editor.css` (Test). **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.** Screenshot: `docs/screens/task46-konturauswahl.png`. Aufarbeitung: [`docs/research/Task_46-konturauswahl-fotos.md`](research/Task_46-konturauswahl-fotos.md).

- **Dialog** (`.dialog--trace`) feste Höhe (Fensterhöhe − 2 × `--space-4`), damit der Wechsel des Verfahrens nicht springt; Vorschau (`.ed-trace-stage`) füllt die Höhe der linken Spalte (mindestens 200 px, unter 900 px Breite 50vh). Der Dialog selbst ist fokussierbar (ohne Fokusrahmen), damit Tastenkürzel nach Klicks in die Vorschau ankommen.
- **Verfahren** (Segmente): **Schwelle** (Task_45), **Pinsel**, **Nachfahren**. Der Objektmodus (Farbmodell mit Saaten) ist nur noch über die API erreichbar – Nutzerwunsch: ohne KI-Modell ist eine automatische Trennung von Fotos nicht verlässlich, selbst nachmalen ist der bessere Weg. Seit Task_78 (per Delegation) viertes Segment **KI (ein Klick)**.
- **Werkzeugleiste** über der Vorschau: Auswählen (V), Rahmen (R, nur Schwelle) bzw. Pinsel (B, nur Pinsel), Pipette (P), Anker (N); Rückgängig/Wiederholen des Dialogs (Strg+Z/Strg+Y), Einpassen (0), Zoom (+/−, Mausrad, Pinch), Bild deckend (I). Zeiger: Fadenkreuz für Rahmen/Anker/Pipette, Kreis in Pinselgröße für den Pinsel.
- **Pinsel:** Striche halbtransparent in `--accent` (ein Pfad, Alpha 0,28, runde Enden), Pinselgröße als Regler und [ / ], Rücktaste nimmt den letzten Strich zurück. Leer: „einmal ganz um das Objekt malen“.
- **Nachfahren:** Anker als Punkte, der geschnappte Weg als Overlay-Linie, offenes Ende folgt dem Zeiger; Schließen per Klick auf den ersten Anker (Fangweite in Bildschirmpixeln), Doppelklick oder Enter; Rücktaste/Esc. **Anker ziehen** (Nutzerwunsch): Anker im offenen oder geschlossenen Zug anfassen (7 px, Touch 14 px, mit Anker- oder Auswahlwerkzeug), Zeiger `move` beim Überfahren; der Weg rechnet beim Ziehen mit, Loslassen ist ein Schritt im Dialog-Verlauf.
- **Auswahl:** Teileliste (`.ed-trace-parts`, je Teil Fläche in % und Löcher) mit Alle / Nur größtes / Umkehren und „n von m gewählt“; abgewählte Teile in der Vorschau blass, Klick in ein Loch füllt es. Standard: alle Teile gewählt, Löcher bleiben.
- **KI (Task_78, per Delegation):** Werkzeuge Auswählen (V), Klick auf das Objekt (O, Icon `plus`), Hintergrund-Klick (H, Icon `minus`), Rahmen (R); Standardwerkzeug O. Marken achromatisch in `--overlay-ink`/`--overlay-halo`: Objekt gefüllter Kreis (r 5 px), Hintergrund Ring mit Kreuz – nach Form unterschieden. Rücktaste nimmt den letzten Klick zurück. Status über der Bildzeile (`.ed-trace-ai`, `role="status"`): vor dem ersten Laden Hinweis mit Größe, Lizenz und Herkunft und Knopf **Modell laden** (`btn--primary`, Testid `trace-ai-load`) – ohne Zustimmung kein Download; dann „Modell wird geladen … n %“ mit `<progress>` (`.ed-trace-progress`), „KI erkennt das Objekt …“, Fehler in `--warn`. Liegt das Modell im Cache, entfällt der Hinweis. Einstellungen: „Räder als Kreise“, „Schatten und Glanz tolerieren“; Standardauswahl größtes Teil, Löcher gefüllt; der Rand wird immer verfeinert.
- **Pinsel, Rand verfeinern (Task_78):** Schalter „Rand verfeinern“ (Standard aus, Testid `trace-refine`); eingeschaltet erscheint darunter „Räder als Kreise“.
- **Foto-Hinweis** (`--warn`), wenn die Schwelle mehr als 8 Teile liefert oder das größte Teil zwei Bildränder berührt, mit Knopf „Pinsel verwenden“.
- **Ergebnis:** „Höchstens Knoten“ (Zahlenfeld, leer = aus), „Boden waagerecht“ mit Hinweis auf den Drehwinkel, „Löcher füllen“, „An Kanten schnappen“ (Nachfahren), „Schatten und Glanz tolerieren“ (Pinsel).

### 3D-Modell schneiden (Task_47, per Delegation)

CSS-Block „3D-Modell schneiden“ wortgleich in [`docs/design/haupt-editor.html`](design/haupt-editor.html) und `editor.css` (Test); nur Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.** Screenshot: `docs/screens/task47-3d-schnitt.png`. Aufarbeitung: [`docs/research/Task_47-3d-schnitt.md`](research/Task_47-3d-schnitt.md).

- **Dialog** (`.dialog--mesh` auf `.dialog--import`, ≤ 1180 × 760 px): links oben die **Seitenansicht** (`.ed-mesh-side`, 2 Teile der Höhe) mit der Silhouette des Modells in `--text-disabled` und der Schnittlinie in `--overlay-ink` mit 4 px Halo `--overlay-halo`; Ziehen verschiebt die Ebene (Zeiger `col-resize` bei senkrechter Linie für X/Y, `row-resize` bei waagerechter Linie für Z). Links unten die **Schnittfläche** (3 Teile der Höhe): Projektion des Modells blass (`--text-disabled`, Deckkraft 0,35), Schnitt gefüllt in `--overlay-ink` (evenodd, Löcher frei), Rand `--overlay-halo`. Beide Canvas auf `--bg-sunken` mit `--border-subtle`, gemeinsamer Maßstab je Ansicht, 12 px Rand, v-Achse nach oben.
- **Einstellungen** rechts (320 px): Dateiname, Kennzeile „Dreiecke · B × T × H Einheit“, **Schnittachse** `.segmented` X | Y | Z, **Lage der Ebene** als Regler im Muster `.ed-trace-slider` mit Wert „z = … mm“, **Modelleinheit** (Select mm/cm/m/in), Kennzahlen (`.ed-import-stats`: Teile, Löcher, Punkte), Hinweise in `.ed-import-warn` (leer, offene Ketten) und ein Tipp zur Strömung. Fuß: Abbrechen, **Weiter** (primär, gesperrt bei leerem Schnitt) → Dialog „Umrisse als Körper importieren“.
- **Einstiege:** Einfügen-Flyout und Datei-Menü „3D-Modell schneiden …“ (Icon `cube`: Würfel mit gestrichelter Schnittlinie).
- Unter 900 px Breite eine Spalte (Ansichten 30vh/40vh).

### Schnittserie (Task_53, per Delegation)

CSS-Block „Schnittserie“ wortgleich in [`docs/design/haupt-editor.html`](design/haupt-editor.html) und `editor.css` (Test `design-copy-slices.test.ts`); nur Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.** Screenshot: `docs/screens/task53-schnittserie.png` (erzeugt mit `HEAT2D_E2E_SHOTS=docs/screens`).

- **Liste „Schnitte“** (`.ed-mesh-slices`) im Dialog „3D-Modell schneiden“ unter dem Strömungstipp, abgesetzt durch eine Linie `--border-subtle`: Kopf „Schnitte · n“ mit `btn--sm` **Ebene hinzufügen** (Icon `plus`); Serie (`.ed-mesh-series`, drei Spalten **Anzahl**, **von**, **bis** als Zahlenfelder mit Einheit) und darunter `.ed-mesh-series-actions` mit **Ränder** (Select: ohne Ränder – Standard –, mit Rändern, mittig) und **Serie erzeugen**. Einträge (`.ed-mesh-plane`, Höhe `--control-h-sm`, Touch `--touch-target`, Fläche `--bg-sunken`): Namensfeld (leer = automatisch „Z = 120 mm“), Lage-Knopf „z = 120“ in `--text-secondary` mit Tabellenziffern (zeigt die Ebene), Entfernen (`close`). Aktueller Eintrag `.is-current` mit `--bg-active` und 2 px Akzentkante links; leere Ebene `.is-empty` mit Lage in `--warn` und Zusatz „leer“ (Hinweis „n Ebene(n) … übersprungen“). Darunter Schalter **Modell in der Projektdatei speichern** mit Größe bzw. Grund, warum es zu groß ist.
- **Seitenansicht:** Ebenen der Liste auf derselben Achse als feine Linien (1 px `--overlay-ink` auf 3 px Halo, Deckkraft 0,7), die aktuelle Ebene wie bisher kräftig (2 px auf 4 px).
- **Fuß:** „Weiter (n Schnitte)“, solange die Liste Einträge hat (gesperrt, wenn alle leer sind); leere Liste = Verhalten von Task_47.
- **Übernahme-Dialog:** bei einer Serie Hinweis „n Schnitte → n Varianten (gleicher Maßstab, gleiche Lage)“ unter der Vorschau (Vorschau = erster Schnitt); bei einem Einzelschnitt `.segmented` **Ziel**: Aktive Variante | Neue Variante.
- **Variantenleiste:** in einer Schnitt-Variante Knopf **Schnitt neu legen …** (`btn--ghost btn--sm`) vor „Vergleich“; der Reiter-Titel nennt „Schnitt aus <Modell>“. Der Dialog „Schnitt neu legen“ ist der Schnitt-Dialog mit fester Achse und Einheit, ohne Liste, Fuß **Schnitt neu legen**.
- **Hinweis nach der Serie:** Toast „n Schnitt-Varianten angelegt“ (Icon `check`) mit `btn--ghost btn--sm` **Rückgängig** und Schließen; bleibt bis zum Schließen.

### Umrisse als Körper importieren (Task_44, per Delegation)

CSS-Block „Umrisse als Körper importieren“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test); nur Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.** Screenshot: `docs/screens/task44-svg-import.png`.

- **Dialog** (`.dialog--import`, ≤ 920 px, höchstens Fensterhöhe, Inhalt scrollt): links die **Vorschau** (`.ed-import-preview`, Canvas 4 : 3 auf `--bg-sunken`, Gebietsrahmen in `--border-control`, geplante Formen in ihrer Gruppenfarbe mit Deckkraft 0,75 und Kontur `--text-primary`), darunter Quellname (`--text-muted`, gekürzt), Kennzahlen `.ed-import-stats` (Formen, Teile, Löcher, Knoten, Breite × Höhe; Tabellenziffern) und Warnungen `.ed-import-warn` in `--warn`. Rechts die Einstellungen (`.ed-import-settings`, 380 px, Beschriftung 88 px): **Maßstab** `.segmented` Einpassen | Wahre Größe | Bezugsmaß (Wahre Größe deaktiviert, wenn die Datei keine Einheit hat, Tooltip mit Grund), beim Bezugsmaß Breite/Höhe und wahre Länge; **Lage** Mitte | Auf dem Boden; **Geschlossene Striche** (Select: als Fläche/als Wand/weglassen), Schalter „Offene Striche als Wand“ und „Teile je Gruppe zu einer Form“, **Vereinfachung** (Länge, Standard ½ Zelle). Unten die **Gruppenliste** `.ed-import-groups`: je Gruppe eine Karte (`.ed-import-group` auf `--bg-panel`) mit Farbfeld, Name · Anzahl, Material-Select, Schalter „übernehmen“ (aus → Karte `.is-off`, Deckkraft 0,55), Rolle (Körper/feste Temperatur) und Temperatur. Fuß: **Abbrechen**, **Übernehmen** (primär; deaktiviert ohne übernehmbare Fläche). Unter 760 px eine Spalte.
- **Einstiege:** Einfügen-Flyout „Formen aus SVG …“ (Icon `spline`), Datei-Menü „SVG als Körper importieren …“, Inspector eines SVG-Bilds „In Körper umwandeln“ (`btn--sm` neben „Als Hintergrund“; Dialog ohne Maßstabswahl, Lage des Bilds mit Knopf zum Zurücksetzen).
- **Ziehen einer `.svg` aufs Feld:** kleiner Standarddialog „SVG-Datei einfügen“ mit Frage und den Knöpfen **Als Bild** und **Als Körper** (primär, `.ed-import-choice`).

### Verlauf Stufe 2: Zeitleiste mit Vorschau (Task_43, per Delegation)

CSS-Block „Verlauf Stufe 2: Zeitleiste mit Vorschau“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test); nur Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.** Screenshot: `docs/screens/task43-verlauf-vorschau.png`.

- **Regler über Positionen:** Der Regler `.hist-range` läuft jetzt über alle Positionen – Schlüssel und die exakt nachgerechneten Bilder dazwischen; Schritt zurück/vor (Komma, ←/→) geht Bild für Bild, Umschalt zehn Positionen. Breite unverändert (96 px), damit die Kopfleiste bei 1440 px nicht überläuft.
- **Marken der Szenenstände** (`.hist-scene`): 2-px-Strich in `--text-muted` quer über dem Regler an der Position, an der eine Bearbeitung einen neuen Szenenstand beginnt; nur Grafik (kein Fokus, `aria-hidden`).
- **Vorschau beim Überfahren** (`.hist-preview`): kleine Karte unter dem Regler an der Zeigerposition (`--bg-raised`, `--shadow-2`, Ebene `--z-popover`) mit dem Vorschaubild des Eintrags (96 px breit, Pixel scharf, Farbskala der Ansicht über den Bereich des Bilds) und der simulierten Zeit (`--fs-xs`, Tabellenziffern). Nur angehalten; erscheint nicht im Lauf und nicht auf Touch (kein Überfahren).
- **Szenenstand beim Spulen:** Spulen vor eine Bearbeitung setzt die damalige Szene in den Editor (ein Undo-Schritt), kein eigenes Bedienelement.
- **Teilen-Dialog, Export:** zweite Video-Zeile **Video aus dem Verlauf** (`btn`, Testid `export-history-video`) mit Hilfetext „spult durch die n gespeicherten Bilder (höchstens 600) – ohne neu zu rechnen“; deaktiviert ohne Verlauf (Hilfetext „noch kein Verlauf“).

### Lektionen, Ansicht und Kleinigkeiten (Task_42, per Delegation)

CSS-Block „Lektionen und Alles verschieben“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test); nur Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.** Screenshot: `docs/screens/task42-lektion.png`.

- **Lektionsleiste** (`.ed-lesson`): Karte oben links über der Bühne (`--bg-raised`, `--shadow-2`, Breite ≤ 360 px, Ebene `--z-toast`), Kopf „Lektion · Titel“ in `--text-muted` mit Einklappen (Chevron) und Schließen, Schritttitel (`--fs-lg`, halbfett), Erklärtext (`--fs-sm`, bei Bedarf scrollend bis 40 % der Höhe), Fuß mit **Zurück** (`btn--sm`), „Schritt k von n“ (Mitte, Ziffern tabellarisch) und **Weiter** (`btn--sm btn--primary`); an den Enden deaktiviert. Auch in der Einbettung.
- **Galerie, Reiter „Lektionen“** zwischen „Beispiele“ und „Validierung“: Karten wie die Beispiele mit Badge „n Schritte“, nummerierter Schrittliste (`.ed-lesson-steps`) und Knopf **Lektion starten** (primär).
- **Bearbeiten → Alles verschieben/skalieren …:** kleiner Dialog (`.ed-xform`, ≤ 420 px) mit Hilfetext, Maßstab in % (Zahlenfeld), Bezugspunkt `.segmented` Gebietsmitte/Ursprung, Verschiebung x/y (`.ed-pair` mit Längenfeldern); **Anwenden** primär, deaktiviert bei 100 % ohne Verschiebung.
- **Farbskala „Graustufen“** im Farbskalen-Dropdown nach den vier Farbskalen (Stützstellen oben bei den Feldfarbskalen).
- **Anzeigeeinheit °F:** dritter Knopf im `.segmented` der Temperatureinheit (°C | K | °F); Legendentitel „T °F“, Isothermen-Abstand in °F.

### Verschatter (Task_41, per Delegation)

CSS-Block „Verschatter“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test); nur Tokens, Feld-Overlays achromatisch. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.** Screenshot: `docs/screens/task41-verschatter.png`.

- **Einfügen-Menü:** zwei neue Einträge **Wolke** (Icon `cloud`) und **Baum** (Icon `tree`, Krone mit Stamm); beide setzen die Vorlage und öffnen den Szenen-Tab.
- **Szenen-Tab, Abschnitt „Verschatter“** (nur, wenn es Verschatter gibt; vor „Partikel“): je Verschatter eine Karte wie bei Partikeln (`.ed-pcard`) mit Icon, Name, Badge „ID · Art“, Löschen; Paare x/y, B/H, τ/vₓ. Hilfetext mit den Grenzen bzw. Hinweis, wenn keine Sonne an ist.
- **Im Feld:** Wolke als Wolkenumriss (Pfad im Rahmen der Ellipse), Baum als Kronenellipse mit Stamm-Strich (`.ol-shade-trunk`, nur Grafik), Rechteck als Rahmen; Fläche in Kernfarbe mit Deckkraft 0,05 + 0,25·(1 − τ) (`--shade-o`), Rand 1,5 px unabhängig vom Zoom. Lage zur simulierten Zeit (zieht beim Abspielen). Nicht auswählbar (Bearbeitung im Szenen-Tab).

### Sonne II: Heliostat und Photovoltaik (Task_40, per Delegation)

CSS-Block „Sonne II“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test); nur Tokens, Feld-Overlays achromatisch. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.** Screenshot: `docs/screens/task40-heliostat.png`.

- **Objekt-Tab, Abschnitt „Sonne“** (nur, wenn die Szene eine Sonne hat oder die Form schon Sonnenfelder trägt; nach „Behälter“): Zeile **Heliostat** mit `.segmented` Aus/An, eingeschaltet Zielpunkt x/y (`.ed-solar-target`, zwei Längenfelder; Startwert Mitte oben im Gebiet) und ein Hinweis, falls das Material nicht spiegelt; Zeile **Photovoltaik** Aus/An, eingeschaltet **Wirkungsgrad η** (Startwert 0,18). Hilfetext mit den Grenzen.
- **Materialbibliothek:** unter α_s/τ_s das Feld **s_s** (spiegelnder Anteil, 0…1, Tooltip).
- **Im Feld:** Spiegelebene als breite achromatische Linie (`.ol-helio`, 3 px mit Halo) durch die Formmitte in der Länge der größeren Ausdehnung, gepunktete Linie zum Ziel (`.ol-helio-ray`, 70 % Deckkraft) und Zielring (`.ol-helio-target`). Ohne berechneten Sonnenstand nur Linie und Ring.
- **Statuszeile:** an „Sonne β · G“ angehängt „PV … W/m“, solange Photovoltaik Leistung liefert.

### Partikel II (Task_39, per Delegation)

CSS-Block „Partikel II“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test); nur Tokens, Feld-Overlays achromatisch. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.** Screenshot: `docs/screens/task39-partikel-waerme.png`.

- **Szenen-Tab, Abschnitt „Partikel“:** unter „Stöße“ der Schalter **Rückwirkung – auf Feld und Strömung**; je Partikel- und Quellenkarte eine Zeile (`.ed-pheat`) mit Schalter **Wärme** und, eingeschaltet, dem Temperaturfeld in der Temperatureinheit (Startwert: Anfangstemperatur der Szene). Wärmekapazität und Leitfähigkeit nur per Datei/API (seltene Fachwerte, Karte bleibt kompakt).
- **Im Feld:** Partikel mit Temperatur haben einen breiteren Halo-Rand (`.is-thermal`, 2,5 px) – „thermisch aktiv“ ohne Farbe; die Temperatur selbst zeigt das Feld rundherum.

### Partikel (Task_38, per Delegation)

CSS-Block „Partikel“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test); nur Tokens, Feld-Overlays achromatisch. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.** Screenshot: `docs/screens/task38-partikel.png`.

- **Einfügen-Menü:** zwei neue Einträge **Partikel** (Icon `particle`, drei Kreise) und **Partikelquelle** (Icon `feeder`, Linie mit zwei Pfeilen nach unten). Beide setzen das Objekt oben mittig ins Gebiet und öffnen den Szenen-Tab.
- **Im Feld:** freie Partikel als gefüllte Kreise (`.ol-particle`, Kern `--overlay-ink`, Rand `--overlay-halo`) in ihrem Durchmesser, mindestens 3 px; vorgegebene Partikel hohl (`.is-driven`, Fläche Halo, Rand Kern), damit „angetrieben“ ohne Farbe erkennbar ist. Quellen als gestrichelte Strecke (`.ol-feeder`) mit Richtungspfeil wie bei Ventilatoren. Partikel sind nicht auswählbar oder ziehbar (Lage im Szenen-Tab). **Seit Task_67 (per Delegation):** über 100 Partikel zeichnet die Oberfläche dieselben Kreise in ein Canvas (`.ed-particles`, über dem Feld-Overlay, unter den SVG-Umrissen) statt als SVG-Elemente – gleiche Farben, Größen und Ränder; PNG- und Video-Export zeigen die Partikel ebenso.
- **Szenen-Tab, Abschnitt „Partikel“** (nur, wenn die Szene Partikel oder Quellen hat; vor „Einheiten“): Schalter „Stöße untereinander“, darunter je Quelle und je Partikel eine Karte (`.ed-pcard`, Trennlinie oben) mit Icon, Name, ID-Badge („· vorgegeben“ bei Bahn) und Löschen-Knopf; Felder als Paare: x/y, bei Quellen Rate (1/s) und ⌀, bei Partikeln ⌀ und ρ. Hilfetext mit den Grenzen (keine Rückwirkung, bleiben beim Spulen stehen).

### Wärmestromanteile (Task_37, per Delegation)

CSS-Block „Wärmestromanteile“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test); nur Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.**

- **Sensorliste:** Unter einem Wärmestromsensor steht eine zweite Zeile (`.sensor-parts`, `--fs-xs`, `--text-secondary`, eingerückt, Ziffern tabellarisch) „Leitung … · Strömung … · Strahlung …“ in der Leistungseinheit. Sie erscheint nur, wenn Strömung oder Strahlung beitragen; reine Leitung sieht aus wie bisher.
- Graph und Feld-Chip zeigen die Summe.

### Tiefenverlust und Randprofile (Task_36, per Delegation)

CSS-Block „Tiefenverlust und Randprofile“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test); nur Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.**

- **Szenen-Tab:** unter „Tiefe“ der Schalter **Verlust in die Tiefe** (Aus/Ein, `DepthLoss.svelte`); eingeschaltet h je Seite in W/(m²K) und T∞ in der Temperatureinheit, Hilfetext „Vorder- und Rückseite, Tiefe = Dicke“. Darunter die Biot-Zahl „Bi = …“ (Stoff mit dem größten Wert); ab 0,1 in `--warn` mit „▲ “ davor (Form und Farbe), dazu der Hinweis, dass der Verlust dann überschätzt wird. Die Tiefe zeigt bei Werten unter 0,1 m vier Nachkommastellen.
- **Randprofil:** bei „Feste Temperatur“ einer Seite ein einzeiliges Feld **Profil** „s=T; …“ (s in der Längeneinheit ab unten bzw. links, T in der Temperatureinheit), leer = konstant; ungültige Eingabe rot umrandet mit Fehlertext, Dokument unverändert.
- **Bilanz:** im Bilanzbereich unter „Abgeführt“ die eingerückte Zeile „davon Vorder-/Rückseite“ (`.row--sub`), solange der Tiefenverlust aktiv ist.

### Wärmetropfer und veränderliche Quellen (Task_35, per Delegation)

CSS-Block „Wärmetropfer und veränderliche Quellen“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test); nur Tokens, Feld-Overlays achromatisch. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.**

- **Werkzeugleiste:** Werkzeug **Wärme** (Icon Flamme, Kürzel W) in der Sensorgruppe nach dem Sensor-Knopf. Drücken und Ziehen (Maus, Stift, Finger) heizt bei laufender Simulation, mit gehaltener Umschalttaste beim Drücken wird gekühlt; Loslassen beendet. Kein Dokumentkommando, also nicht in der Undo-Historie.
- **Im Feld:** solange gedrückt, ein Kreis mit dem Tropfer-Radius um den Zeiger (`.ol-brush-halo` 3,5 px + `.ol-brush` 1,5 px), beim Kühlen gestrichelt (`.is-cool`); in der Mitte ein kleines „+“ bzw. „−“ (`.ol-brush-sign`), damit Heizen/Kühlen auch ohne Farbe erkennbar ist.
- **Inspector** (Objekt-Tab, oben, solange das Werkzeug aktiv ist): Abschnitt **Wärmetropfer** (`.brush-panel`) mit Radius (Länge) und Leistung (W/m bzw. W) und dem Hinweis „Umschalt beim Drücken kühlt; wirkt nur bei laufender Simulation“.
- **Heizung:** unter dem Thermostat Schalter **Thermistor** (Aus/Ein) mit α in 1/K und Bezugstemperatur T₀, Hilfetext zu PTC (α < 0, selbstregelnd) und NTC (α > 0, kann durchgehen); darunter **Zeitprofil** als einzeiliges Feld „t=Wert; …“ (t in s, Wert in % der Leistung) mit Kästchen „periodisch“ (`.sched-row`, `.sched-check`). Feste Temperatur: dasselbe Zeitprofil mit Werten in der Temperatureinheit.
- **Bilanz:** im Bilanzbereich unter „Zugeführt“ die eingerückte Zeile „davon Wärmetropfer“ (`.row--sub`), sobald im Bilanzfenster getropft wurde.
- „Stationär lösen“ ist mit Thermistor oder Zeitprofil im GPU-Modus gesperrt (wie mit Thermostat); im CPU-Modus und über die API löst eine Picard-Iteration den Thermistor.

### Beschriftungen und Bilder (Task_34, per Delegation)

CSS-Block „Beschriftungen und Bilder“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test); nur Tokens, Feld-Overlays achromatisch. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.**

- **Werkzeugleiste:** neue Gruppe nach dem Sensor: Werkzeug **Text** (Icon „T“, Kürzel T; Klick setzt einen Text 16 px hoch am Fangpunkt, wählt ihn aus, zurück zu „Auswahl“) und Knopf **Einfügen** (Icon Bild, Flyout wie beim Sensor mit „Bild aus Datei …“, „Clipart“, „Graph im Feld“; neue Objekte ausgewählt; eigenes Bild mittig, Clipart oben rechts, Graph unten rechts – damit nichts die Körper in der Mitte verdeckt). Pfeiltasten wechseln nur Werkzeuge, Einfügen ist eine Aktion.
- **Im Feld** (SVG `.ed-annot` über den Formkonturen, unter den Sensoren): Texte und Beschriftungen als `text.ol-annot-text` in `--overlay-ink` mit Halo `--overlay-halo` (3 px, `paint-order`), Schrift `--font-ui`, Höhe = `size` im Maßstab; Beschriftungen mittig am Körper + Versatz. Clipart als Umriss (`.ol-clip-halo` 3,5 px + `.ol-clip` 1,5 px, nicht mitskalierend), achromatisch wie alle Overlays; eigene Bilder unverändert mit ihrer Deckkraft. Ausgewähltes Objekt: gestrichelter Rahmen `.ol-annot-sel` 3 px außen. **Hintergrundbilder** in `.ed-annot--back` unter dem Feld, das Feld dann mit Deckkraft 0,6 (`.ed-field.is-under`). **Feldgraph** als Kasten `.ed-fgraph` (Panel-Hintergrund zu 85 % deckend, Rand, `--radius-sm`) mit dem Sensorgraph in der kompakten Form; Auswahl als 1-px-Rahmen.
- **Bedienung:** Auswahl-Werkzeug trifft Feldobjekte vor Formen (Treffer im Umriss + 2 px, Touch 12 px), Hintergrundbilder erst, wenn keine Form getroffen ist; Ziehen verschiebt (Beschriftung: Versatz zur Form), Pfeiltasten schieben um das Fangraster, Entf löscht.
- **Inspector** (Objekt-Tab, `AnnotationInspector.svelte`): Kopf mit Icon, Art und ID; Abschnitt **Inhalt** – Text bzw. Vorlage (mit Hilfetext zu den Platzhaltern, Auswahl des Körpers), Schriftgröße (Länge), Ausrichtung (Links/Mitte/Rechts); beim Bild Quelle (Clipart-Liste oder „Eigenes Bild“), Knöpfe „Bild laden …“ und „Als Hintergrund einpassen“, Deckkraft in %, Ebene (vor/hinter dem Feld), Hinweis „nur in der Datei“; beim Feldgraph Sensoren als Kästchen. Abschnitt **Geometrie** – Lage (bzw. Versatz) und Größe. Im Formen-Inspector Knopf **Beschriftung hinzufügen** bei den Formwerkzeugen.
- **Teilen-Dialog:** unter der Linklänge der Hinweis „Eigene Bilder (n) sind nur in der Datei enthalten, nicht im Link.“
- **Export:** PNG und Video zeichnen Texte, Beschriftungen und Bilder mit Canvas 2D in denselben Tokens und oben links im Feld die **Uhr** „t = …“ (14 px, Halo). Hintergrundbilder werden mit Deckkraft 0,4 über das Feld gelegt (gleiche Mischung wie die Anzeige). Der Feldgraph fehlt im Export.

### Zusatzansichten (Task_33, per Delegation)

CSS-Block „Zusatzansichten“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css` (Test); nur Tokens, Feld-Overlays achromatisch. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.**

- **Feld-Umschalter:** Knopf **Energie** zwischen „Wirbelstärke“ und „Material“ (immer sichtbar; im CPU-Modus deaktiviert mit Hinweis). Farbskala = gewählte Temperatur-Farbskala, Bereich automatisch [−a, b] mit 1-2-5-Grenzen, der 0 einschließt; Legendentitel „e“ mit kJ/m³ (bis 1 MJ/m³) bzw. MJ/m³.
- **Anzeigeoptionen**, neue Zeile **Zusatzansichten** (`.vo-extras-row`, Spalte `.vo-extras`): sechs `Switch` – Wärmestromlinien, Geschwindigkeitspfeile, Lineale, Raster, Sichtfaktoren, Sonnenstrahlen; nicht verfügbare deaktiviert mit Grund im `title` (CPU-Modus, ohne Strömung, ohne Strahlung, ohne Sonne, Wärmestromlinien nicht über Geschwindigkeit/Wirbelstärke).
- **Im Feld** (SVG `g[data-testid=view-extras]` unter den Formkonturen; Linien gleicher Art als **ein** Pfad mit `.ol-halo` + `.ol-ink`, Breite und Deckkraft je Art): Raster 1 px, Deckkraft 0,25, nur wenn ≥ 8 px Abstand; Wärmestromlinien 1 px, 0,85 (Saaten etwa alle 64 px, 80 Punkte, Schritt 0,6 Zellen, nur wo |q| ≥ 1 % des größten Betrags – sonst zeichnet Rundungsrauschen Kringel); Geschwindigkeitspfeile 1,25 px, Abstand ≈ 32 px, Länge ≤ 0,85 Abstand linear zum Betrag (Spitze 5 × 6 px, `.ol-fan-head`); Sichtfaktorlinien 0,5–2,5 px und Deckkraft 0,3–0,9 nach F/F_max (≤ 200 Linien, F ≥ 0,05); Sonnenstrahlen 24 parallele Linien gestrichelt 6/4, Deckkraft 0,7 (Schattenstrahlen enden am Körper); Lineale innen an der unteren und linken Gebietskante, Striche 8 px, Hauptmarken ≥ 64 px Abstand, Beschriftung `.ol-x-text` (`--fs-xs`, Halo über `paint-order`), Einheit nach Schrittweite (mm/cm/m) an der 0.
- **Statusleiste:** nach „T …“ unter dem Zeiger „e … kJ/m³“ (GPU), „|u| … m/s“ (mit Strömung), „|q| … W/m²“ bzw. kW/m² ab 10⁴ (GPU).
- **Ansicht-Leiste bei Strömung** (`ed-viewbar--flow`): Mit fünf Feldknöpfen lief die Leiste bei 1440 px über (die Farbskala überlappte schon vorher den Isothermen-Schalter, Befund beim Abgleich). Deshalb zeigt die Farbskala-Auswahl dort nur den Verlauf (64 px, Name im Menü und als `aria-label`), Abstand `--space-2`. Browser-Test prüft: nichts überlappt, nichts läuft über.
- **Export:** PNG und Video zeichnen dieselben Primitive mit Canvas 2D (Tokens `--overlay-ink`/`--overlay-halo`); PNG im Feld „Energie“ mit Skala in kJ/m³ bzw. MJ/m³ und Titel „e“.

### Schwerkraft (Task_32, per Delegation)

Kein neues CSS, nur vorhandene Komponenten. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.**

- **Szenen-Tab, Abschnitt „Strömung“** (nur mit eingeschalteter Strömung, unter „Strömendes Fluid“): Design-Dropdown „Schwerkraft“ (Erde 9,81 / Mond 1,62 / Mars 3,71 m/s² / 0 g (aus) / Eigener Wert – passt kein Betrag, steht „Eigener Wert“), `NumberInput` „Betrag“ in m/s² (≥ 0), `.segmented` Art Gleichförmig | Radial, dann `UnitInput` „Richtung“ (Winkel, 0° = nach unten, gegen den Uhrzeigersinn) bzw. `UnitInput` Zentrum x und y (Länge; beim Umschalten Gebietsmitte), Hilfetext.
- **Im Feld** (nur mit Strömung und ausdrücklich gesetztem `gravity`, Betrag > 0): gleichförmig ein Pfeil 36 px oben links im Gebiet (34 px vom Eck) in Richtung von g; radial ein Kreis (r 4 px) am Zentrum mit vier Pfeilen von 30 auf 12 px nach innen. Achromatisch wie alle Feld-Overlays (`.ol-halo` + `.ol-ink` + `.ol-fan-head`).

### Behälter (Task_31, per Delegation)

Eine CSS-Zeile `.ed-overlay .ol-inner` in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css`; sonst nur vorhandene Komponenten. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer offen.**

- **Inspector, Tab Objekt, Abschnitt „Behälter“** (zwischen „Thermisch“ und „Werkzeuge“, nicht bei Ventilatoren): `.segmented` Vollkörper | Behälter; darunter `UnitInput` Wanddicke (Länge), beim Rechteck `.segmented` Oben Geschlossen | Offen, Design-Dropdown Füllung (Keine + Szenenmaterialien), bei Füllung `NumberInput` Füllstand in % und `UnitInput` T₀ Füllung, bei geschlossenem, nicht vollem Behälter Dropdown Leerraum (Hintergrund + Materialien), Knopf „Auflösen“ (`.btn--sm` in `.ed-outlet`), Hilfetext zu Füllstand im Formkoordinatensystem, ruhenden Füllungen und Strahlung. Zu dicke Wand: Eingabe wird nicht übernommen, Hinweis `.help--error` mit `role="alert"`. „Behälter“ ergänzt Wasser aus der Bibliothek, falls es fehlt (ein Undo-Schritt). Rolle „Ventilator“ ist bei Behältern deaktiviert.
- **Im Feld:** Außenkontur wie jede Form (`.ol-halo` + `.ol-ink`); die Füllung zusätzlich gestrichelt (`.ol-inner`, 1 px, Strich 4/3, Deckkraft 0,8, achromatisch). Die Materialebene zeichnet Wand, Leerraum und Füllung als Teile.
- **Szenen-Tab „Strömung“:** Dropdown „Strömendes Fluid“, sobald die Szene mehr als ein Fluid enthält (Standard = Hintergrund bzw. erstes Fluid).
- **Nicht umgesetzt (Umfang gekürzt):** eigenes Werkzeug „Behälter“ in der Werkzeugleiste, Griffe für Wanddicke und Füllstand im Feld, Wanddicke je Seite im Inspector (nur Datei/API).

### Ausströmrichtung (Task_30, per Delegation)

CSS-Block „Ausströmrichtung“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html), wortgleich in `src/ui/theme/editor.css`; nur Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.**

- **Pfeile im Feld** (immer sichtbar, auch bei laufender Simulation und im CPU-Modus): achromatisch wie alle Feld-Overlays (`.ol-halo` + `.ol-ink` als Schaft, Spitze `.ol-fan-head` = Dreieck 6 × 7 px in `--overlay-ink` mit Halo). Länge fest **14 px**, Abstand **28 px** entlang der Austrittskante, 1…7 Pfeile (`round(Kantenlänge_px / 28)`), unabhängig von Geschwindigkeit und Zoom. Ausblasen: Pfeile beginnen an der Kante und zeigen nach außen; Ansaugen (negative Geschwindigkeit): Spitze an der Kante, Richtung in den Körper. Ohne Kante (Ellipse, Winkel): Strahlen quer zur Blasrichtung, Pfeil am Austrittspunkt aus der Form.
- **Modus „Im Feld wählen“:** Knopf im Inspector (gedrückt = `.btn.is-active` mit `--bg-selected`), Cursor Fadenkreuz; Überfahren hebt die nächste Kante als `.ol-outlet` (3 px, Halo 6 px) hervor, bei Ellipsen und gekrümmten Kanten ein Vorschaupfeil (18 px) am Randpunkt; Trefferzone wie die Griffe (Maus 6, Stift 8, Touch 22 px), Klick im Inneren wählt die nächste Kante. Ein Klick setzt die Fläche und beendet den Modus, ein Klick außerhalb oder Esc bricht ab. Schnellweg: **Alt-Klick** auf eine Kante des ausgewählten Ventilators (Doppelklick ist belegt). Gesperrte Formen bleiben wählbar (die Richtung ändert weder Größe, Lage noch Drehung).
- **Inspector** (unter der Geschwindigkeit, Zeile `.ed-outlet`): Dropdown „Austritt“ – Standard (lokal +x), Rechteck: Rechte/Obere/Linke/Untere Kante (lokal), Polygon/Pfad: Kante 1…n (nur gerade Kanten), dazu „Winkel“; bei „Winkel“ ein `UnitInput` „Richtung“ in **Feldrichtung** (0° = rechts, gegen den Uhrzeigersinn; gespeichert relativ zur Form). Knöpfe „Im Feld wählen“ und „Umkehren“ (`btn--sm`). Hilfetext: ganze Fläche, Alt-Klick.
- **Nicht umgesetzt:** Pfeile an Einlass/Auslass der Gebietsränder (optional laut Task; offen).

### Konvektion (Task_14, per Delegation)

Ergänzt als Ansicht „Konvektion“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html) (Beschreibung). **Kein neues CSS, keine neue Komponente.** **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.**

- **Szenen-Tab „Strömung“:** `.segmented` Aus | An (An deaktiviert ohne Fluid, mit Hilfetext); je Seite Design-Dropdown Haftwand / Gleitwand / Einlass / Auslass, Einlass mit `UnitInput` Geschwindigkeit (Einheiten m/s, cm/s, km/h). Seit Task_63 an Einlass und Auslass ein `Switch` „Eigene Zuluft“ (`flow-<Seite>-own`, Titel mit Erklärung), eingeschaltet in derselben `.bnd-params`-Einrückung `UnitInput` Zulufttemperatur (Temperatureinheit der Anzeige) und mit Luftfeuchte Zuluftfeuchte (%) mit Hilfezeile Wasserbeladung/Taupunkt wie bei der Umgebungsfeuchte. Entscheidung per Delegation.
- **Rolle „Ventilator“:** vierter Knopf im Rollen-`.segmented`; `UnitInput` Geschwindigkeit, Hilfetext zur Blasrichtung (seit Task_30: Austritt wählbar, siehe „Ausströmrichtung“).
- **Kennzahlen** im Messbereich unter der Energiebilanz (`.ed-balance`): Regime-Badge (ok/warn/error = laminar / unteraufgelöst / turbulent; immer Form + Text), Ra, Re, Pr, Nu je Wärmestromsensor, Boussinesq-Warnung als `badge--warn`.
- **„Stationär lösen“** mit Strömung deaktiviert, Begründung als Tooltip.

### Feste Farbskala je Größe (Task_83, per Delegation)

Neues Muster ohne Entwurf im Artefakt, nur aus Tokens (CSS im Komponenten-`<style>` von `ScalePopover.svelte`, nicht in `editor.css`). **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.**

- **Auslöser:** `button.range-lock` im Legendentitel bei **jeder** Größe (vorher bei Geschwindigkeit, Wirbelstärke, Energie, Feuchte nur Text „auto“); `aria-haspopup="dialog"`, `aria-expanded`; Tooltip „Bereich automatisch – klicken für die Farbskala“ bzw. „Bereich fest (min … max) – …“. Der Klick friert nicht mehr sofort ein.
- **Popover `.ed-scalepop`** (`role="dialog"`, Testid `scale-popover`): 300 px, `--bg-raised`, `--border-subtle`, `--radius-md`, `--shadow-2`, `--z-popover`, Innenabstand `--space-3`, Zeilenabstand `--space-2`; links neben der senkrechten Legende (Abstand `--space-2`, oben bündig), über der waagerechten (Tablet hoch). Inhalt: Titel „Farbskala T“ (bzw. |u|, ω, e, Anteil, φ, x, Taupunkt), Segmented Automatisch | Fest (`scale-auto`/`scale-fixed`), Bereich min/max als `.input-wrap` mit Präfix und Einheit der Anzeige (°C/K/°F, m/s, 1/s, kJ/m³ bzw. MJ/m³, %, g/kg; Testids `scale-min`/`scale-max`), `.help` „Gilt für diese Größe und wird mit der Szene gespeichert …“, darunter zwei `.btn`: „Aktuellen Bereich übernehmen“ (`scale-take`) und „Zurücksetzen“ (`scale-reset`, deaktiviert bei „Automatisch“).
- **Bedienung:** Enter oder Verlassen übernimmt die Eingabe, Esc verwirft eine begonnene Eingabe, sonst schließt Esc das Popover und gibt den Fokus an `button.range-lock` zurück; Klick daneben schließt ohne Fokus-Rückgabe. Ungültige Eingabe (keine Zahl, max ≤ min) zeigt `is-error` und wird nicht übernommen. Jede Änderung ist ein Schritt der Historie (Strg+Z). Touch: Knöpfe und Felder in `--control-h` (Touch-Dichte 44 px).
- **Legende bei fester Skala:** Schloss + „fest“ im Titel, darunter `.legend-extra` (Testid `legend-fixed`) „fest 20 °C … 100 °C“ hinter dem Icon `lock` – die festen Grenzen auch dann, wenn sie keine runden Tick-Werte sind.
- **Auf alle Varianten übertragen (Task_84, per Delegation):** nur im Projekt mit mehreren Varianten ein dritter Knopf `btn btn--ghost` „Auf alle Varianten übertragen“ (Testid `scale-apply-all`, Tooltip „Übernimmt die festen Skalen dieser Variante (alle Größen) …“) in der Knopfzeile des Popovers, die umbricht; kein eigener Eintrag in der Variantenleiste (das Popover ist der Ort der Skalen).

### Strömung (Task_13, per Delegation)

Ergänzt als Ansicht „Strömung“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html) (nur als Beschreibung; das Bild zeigt den Grundrahmen mit Viridis, die echte Ansicht liefert `tests/e2e/flow.spec.ts` als `app-stroemung.png`). **Kein neues CSS, keine neue Komponente** – `.segmented`, `.badge`, Legende und Statusleiste wie vorhanden. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.**

- **Feldwahl:** nur in Szenen mit Strömung steht vorn in der Ansicht-Leiste (Tablet: im Ansicht-Popover) „Feld“ als `.segmented` Temperatur | Geschwindigkeit; Browser-Einstellung (`heat2d.view`, Feld `field`), nicht Teil der Szene. Geschwindigkeit = |u| in den Zellmitten, Farbskala immer **Viridis** (Grundsatz „Geschwindigkeit: viridis“); Isothermen/Wärmestrom deaktiviert mit Tooltip.
- **Legende Geschwindigkeit:** Titel „|u|“ mit Einheit m/s, Bereich automatisch 0 … schöne Obergrenze der CFL-Schranke max(|u|/Δx + |v|/Δy)·max(Δx, Δy) (kann |u|max um bis zu √2 überschätzen), Text „auto“ statt Schloss-Knopf.
- **Statusleiste:** „Strömung Δt … · n Teilschritte/Bild“ (Tooltip mit Strömungszeit); Fehler als `badge--error` (NaN/Inf, ungültige Szene), CPU-Modus `badge--warn` „Strömung: nur mit WebGPU“ und Feldwahl „Geschwindigkeit“ deaktiviert mit Begründung.
- **Galerie:** „Kanal mit Hindernis“ (`src/core/scene/examples/kanal-hindernis.json`; bis 1.2.0 im Datei-Menü).

### Touch-Gesten (Tablet)

Ein Finger: aktives Werkzeug (zeichnen, verschieben, auswählen). Zwei Finger: schwenken. Pinch: zoomen. Langes Drücken: Kontextmenü. Doppeltipp auf ein Teil: Inspector-Sheet öffnen. Stift: wie Maus (Hover über Sensoren zeigt Werte). Bottom-Sheet: ziehen am Griff vergrößert/schließt.

