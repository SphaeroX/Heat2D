# Design – Heat2D

> Wann lesen: bevor du an der Oberfläche arbeitest (Komponenten, Layout, Farben, Feld-Overlays). Maschinenlesbare Zusammenfassung des abgenommenen Designs.

**Status:** Abnahme per Delegation am 2026-12-02 (Nutzer: „Du darfst die Entscheidungen etc. selber treffen.“); finale Sichtprüfung durch den Nutzer steht aus, Änderungen sind möglich. Details: `Roadmap/README.md`, Abschnitt "Design-Referenz".

**Quellen (verbindlich, bei Widerspruch gilt die HTML-Datei):**

- Design-System (Task_01): [`docs/design/design-system.html`](design/design-system.html)
- Haupt-Editor (Task_02): [`docs/design/haupt-editor.html`](design/haupt-editor.html)

Beide Dateien sind eigenständig (keine Netzabhängigkeit) und enthalten denselben Token- und Komponenten-CSS-Block (Marker `=== HEAT2D TOKENS ===` und `=== HEAT2D BASE + KOMPONENTEN ===`). Dieser Block ist die Vorlage für die zentrale Token-Datei im Code (Task_03). Gestaltungswerte im Code kommen ausschließlich aus diesen Tokens.

## Grundsätze

1. **Das Feld ist der Star.** UI-Chrome ist neutralgrau mit leichtem Blaustich, ohne Verläufe, Glas oder Deko. Keine Animation über dem Feld.
2. **Overlays auf dem Feld sind achromatisch:** Kern `--overlay-ink` (weiß), 1 px Halo `--overlay-halo` (schwarz). Gilt für Körperkonturen, Auswahl, Griffe, Sensor-Pins, Isothermen, Wärmestrompfeile, Stromlinien. Wert-Chips auf dem Feld sind in beiden Themes dunkel (`--overlay-chip` mit 88 % Deckkraft, Text `--overlay-chip-text`).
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
- **`viridis`** – Viridis; wahrnehmungslinear, Standard für Geschwindigkeitsbetrag: `#440154`, `#482878`, `#3E4989`, `#31688E`, `#26828E`, `#1F9E89`, `#35B779`, `#6ECE58`, `#B5DE2B`, `#FDE725`
- **`cividis`** – Cividis (farbfehlsichtig); wahrnehmungslinear, für Rot-Grün-Schwäche optimiert: `#00224E`, `#123570`, `#3B496C`, `#575D6D`, `#707173`, `#8A8678`, `#A59C74`, `#C3B369`, `#E1CC55`, `#FEE838`
- **`waermebild`** – Wärmebild (Iron); IR-Kamera-Look; Helligkeit monoton steigend, nicht streng wahrnehmungslinear: `#000000`, `#1E0B57`, `#4E0C8C`, `#8A1A8D`, `#C1306E`, `#E55A35`, `#F68C0F`, `#FBC02D`, `#FDE98A`, `#FFFFFF`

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

- Eigenes Set (in beiden HTML-Dateien als `ICONS`-Objekt, SVG-Pfade im `viewBox="0 0 16 16"`): `select, rect, ellipse, polygon, thermo, flux, anemo, hand, zoom, play, pause, step, reset, steady, chevDown, chevRight, chevUp, close, check, warn, error, info, isotherm, arrows, stream, eye, gear, chip, cpu, plus, minus, more, undo, redo, menu, moon, sun, globe, lock, fit, flame, pin, material, chart, balance, trash, download, library, drag, panelR, panelB, sliders`; seit Task_09 (per Delegation) `area` (gestricheltes Rechteck mit Punkt, Bereichsmittel-Sensor).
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
| Farbskalen-Legende | `.legend.legend--v` / `.legend--h` mit `.legend-title .u`, `.ramp` (+ `.iso-mark`), `.ticks`, `button.range-lock`, `.legend-extra` (seit Task_10) | vertikal (Desktop/Tablet quer), horizontal (Tablet hoch, Export) | auto / Bereich fest |
| Sensor-Marker | `.sensor(--flux/--anemo/--flip) > .pin + .chip(.swatch .id Wert)` | Kreis Thermometer, Quadrat Wärmestrom, Raute Anemometer; `--flip` setzt den Chip links (rechter Feldrand) | Normal, Hover, ausgewählt, Ziehen |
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
- Kürzel: V Auswahl, R Rechteck, E Ellipse, P Polygon, S Sensor, H Hand, Z Zoom, Leertaste Start/Pause, `.` Schritt, Strg+0 Einpassen, Strg+Enter Stationär lösen. Seit Task_07 zusätzlich: Entf/Rücktaste löschen (Rücktaste beim Polygon: letzten Punkt), Strg+Z/Strg+Y bzw. Strg+Umschalt+Z, Strg+C/X/V/D, Pfeiltasten verschieben um eine Fangweite (Umschalt ×10), Esc bricht ab bzw. hebt die Auswahl auf, Enter schließt das Polygon, +/− zoomen, Strg+S/O. Alt beim Ziehen schaltet das Fangraster ab, Umschalt erzwingt Quadrat/Kreis bzw. Achsenrichtung.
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
| Werkzeuge | vertikal links 48 px, Werkzeug 36 px: Auswahl, Rechteck, Ellipse, Polygon │ Sensor (Flyout: Thermometer, Wärmestrom, Anemometer) │ Hand, Zoom | vertikal 64 px, Werkzeug 48 px | horizontales Dock unten 68 px |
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
| Leere Szene | Feld gleichmäßig auf Umgebungstemperatur, Legende fest 15–65 °C (20 °C ≈ fast schwarz), Chip „Umgebung 20,0 °C“ unten links, Hinweis-Karte (`--bg-raised`, `--shadow-2`, 340 px) mit Primäraktion „Rechteck zeichnen (R)“ und „Beispiel öffnen“; Inspector-Tab Szene; Sensorliste, Graph und Bilanz mit Leerzustand-Texten; Ampel neutral „–“; Statusleiste Δt/Schritte/s „–“ |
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
- **Menü „Bearbeiten“** (Rückgängig, Wiederholen, Ausschneiden, Kopieren, Einfügen, Duplizieren, Löschen mit Kürzeln) und Datei-Menü mit „Neue Szene“, „Beispiel öffnen“.
- Nicht umgesetzt (offen): Abschnitt „Anzeige“ im Inspector (Inhalt nicht entworfen), Physik-Schalter im Szenen-Tab, Kontextmenü bei langem Drücken. (Zeitraffer-Auswahl: seit Task_15.) (Link „Materialbibliothek öffnen“ und Ränder: seit Task_08.)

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
- **Anzeigeoptionen:** Skala Automatisch/Fest (Segmented); Bereich Min/Max als Eingabefelder mit Temperatureinheit (nur bei „Fest“ bearbeitbar, bei „Automatisch“ zeigen sie die aktuellen Grenzen); Hilfetext; Isothermen-Abstand als Dropdown (Automatisch mit aktuellem Wert, 0,1/0,2/0,5/1/2/5/10/20/50 K); Pfeillänge Linear/Logarithmisch. Tablet: dieselben Zeilen im Popover `.ed-pop` „Ansicht“ (Rail bzw. Dock), dafür 360 px breit (statt 280 px) und bei wenig Höhe scrollbar. Einstellungen sind Browser-Einstellungen (wie die Anzeigeeinheiten), nicht Teil der Szene.
- **Automatische Grenzen:** Feldminimum/-maximum (alle Zellen, laufend auf der GPU ermittelt), in der Anzeigeeinheit nach außen auf einen schönen Schritt (1-2-5, ≈ 6 Intervalle) gerundet, Mindestspanne 10 K mit dem Minimum am unteren Ende (gleichmäßiges Feld bleibt dunkel und ruhig). „Fest“ hält die eingegebenen Grenzen; Werte außerhalb nehmen die Endfarben an.
- **Isothermen:** Niveaus bei Vielfachen des Abstands in der Anzeigeeinheit (°C-Niveaus bei °C, K-Niveaus bei K); automatisch ≈ 8 Linien über den Skalenbereich. Gezeichnet in Bildschirmauflösung über dem Feld: 1 CSS-px weißer Kern (Deckkraft 0,85) über 1 px schwarzem Halo je Seite (0,55) – dieselben Werte wie die Pfeile/Konturen der Entwurfs-Feldzeichnung; kantengeglättet, gleiche Stärke bei jedem Zoom.
- **Wärmestrompfeile:** q = −k∇T aus den Flächenflüssen (wie die Wärmestromsensoren), auf einem groben Raster mit ≈ 28 CSS-px Abstand (Zweierpotenz in Zellen, folgt dem Zoom), Pfeil mittig am Rasterpunkt; Schaft 1 px, Spitze 5 × 7 px, Kern/Halo wie Isothermen. Länge: linear (∝ |q|) oder logarithmisch über 3 Dekaden (je Dekade ein Drittel), volle Länge = 0,9 × Rasterabstand bei der Referenz q_ref = nächster 1-2-5-Wert über dem größten sichtbaren Betrag; kürzere als 2 px entfallen.
- **Legende:** Titel „T“ + Einheit, rechts Schalter auto/fest (`button.range-lock`: „auto“ bzw. Schloss + „fest“, Klick hält die aktuellen Grenzen fest bzw. gibt sie frei). Ticks auf schönen Werten (Lage nach Wert, nicht gleichmäßig), Isothermen als Marken `.iso-mark` (weiß mit schwarzem Halo) auf dem Verlauf; darunter `.legend-extra` mit „Isothermen alle 5 K“ (Icon `isotherm`) und Referenzpfeil (`.legend-arrow`, Kern/Halo) + Betrag q_ref + „log.“/„linear“. Zwischen Titel und Verlauf `--space-2` Abstand (behebt die Überlappung von Titel und oberstem Tick seit Task_03). Horizontal (Tablet hoch): Ticks nach Lage positioniert, Extras in einer Zeile.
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

- **Datei → Galerie und Validierung …:** Tab *Beispiele*: Kategorien als Überschriften, Karten (Titel, Badge „WebGPU“ bei Strömung, Erklärung, „Öffnen“; ohne WebGPU deaktiviert mit Tooltip). Tab *Validierung*: Hinweistext mit Modus, „Schnelle Fälle ausführen“, „Alle ausführen“ bzw. „Abbrechen“; Tabelle Fall (Titel, Kenngröße · Quelle · Laufzeit, Details in Monospace, Fehler `help--error`) · Soll (± Toleranz bzw. „≤“, „<“, „>“) · Ist · Abweichung · Ampel-Badge „erfüllt“/„verfehlt“ bzw. Fortschritt in % · „Ausführen“.

### Teilen, Einbetten, Export (Task_20, per Delegation)

Neue Komponente `ShareDialog.svelte` aus Design-System-Bausteinen (`.dialog` 640 px, `.input-wrap`, `.check`, `.btn`, `.help`), nur Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.** Abgleich: `share-dialog.png`, `embed.png` aus `tests/e2e/share.spec.ts` (Ablage `docs/screens/task20-teilen.png`, `task20-embed.png`).

- **Datei → Teilen und exportieren …:** Abschnitte *Link* (Monospace-Feld, Kopieren, Hinweis mit Zeichenzahl bzw. Fehlertext `help--error` bei zu großer Szene), *Einbetten (iframe)* (Zeitsteuerung/Messwerte, Breite × Höhe; mit Messwerten Standardhöhe 640 px), Snippet-Feld mit Kopieren, *Exportieren* (Bild, Sensoren CSV, Feld CSV, Feld VTK, Video mit Dauer in s), Statuszeile.
- **Einbettung:** nur Feld mit Legende auf `--bg-canvas`; optional Zeitleiste oben (`.ed-time`, 52 px) und Messbereich unten (212 px); keine Menüs, Werkzeuge, Inspector, Statusleiste, keine Genauigkeits-/CPU-Toasts.
- **PNG-Export:** Feld (längere Seite 1024 px) und Legendenstreifen 132 px rechts in den Farben der aktuellen Ansicht (`--bg-canvas`, `--text-primary`, `--text-muted`, `--font-ui`).

### KI-Verbindung (Task_19, per Delegation)

Neue Komponente `McpDialog.svelte` aus Design-System-Bausteinen (`.ed-scrim`, `.dialog`, `.field-row`, `.input-wrap`, `.btn--primary`/`--danger`), nur Tokens. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.** Abgleich: `mcp-dialog.png`, `app-mcp.png` aus `tests/e2e/mcp.spec.ts` (Ablage `docs/screens/task19-mcp*.png`).

- **Datei → KI-Verbindung (MCP) …** öffnet einen modalen Dialog (420 px): Erklärung, Hinweis zur Zustimmung, Port, Statuszeile (Nicht verbunden · Verbinde … · `--ok` „Verbunden · n Aufrufe“ · `--error` Fehlertext), Hilfetext; Fuß „Verbinden und erlauben“ bzw. „Trennen“.
- **Statusleiste:** `.badge--ok` „MCP“ mit Tooltip, solange die Verbindung besteht.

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
- **Leitungs-Zeitraffer angezeigt:** Statusleisten-Element der Strömung wird zum `badge--outline` „Strömung eingefroren · nur Leitung“ (Tooltip: Feld eingefroren, Wärme nur durch Leitung); „Stationär lösen“ ist in dieser Betriebsart frei (rechnet ebenfalls nur Leitung).
- **Tracer und Stromlinien:** achromatisch wie alle Feld-Overlays (`stroke()`: weißer Kern, schwarzer Halo, Deckkraft 0,85/0,55, vormultipliziert) in Bildschirmauflösung über Isothermen/Pfeilen: Tracer als Punkte (Kern-Radius 1 CSS-px, sanftes Ein-/Ausblenden über die Lebensdauer), Stromlinien als 1-px-Linien mit Halo (Deckkraft 0,8) aus einem gleichmäßigen Saatraster (≈ 22 Saaten auf der längeren Seite). Über allen Feldern (Temperatur, Geschwindigkeit, Wirbelstärke) erlaubt.
- **Feld „Wirbelstärke“:** dritter Knopf im Feld-`.segmented` (ω = ∂v/∂x − ∂u/∂y, 1/s), Farbskala **Cividis** mit symmetrischem Bereich ±nice(|ω|max) (vorzeichenbehaftet, farbfehlsichtigenfreundlich), Legendentitel „ω“ mit Einheit 1/s. Der Bereich des Felds „Geschwindigkeit“ kommt jetzt aus einer echten Max-Reduktion von |u| (vorher CFL-Schranke).
- **Anemometer:** vierter Sensortyp im Flyout (Icon `anemo`, Pin `.sensor--anemo`, ID-Präfix U), Wert „|u| m/s · Richtung °“ (0° = +x, gegen den Uhrzeigersinn); im Graph rechte Achse in m/s, wenn keine Leistungssensoren da sind.

### Konvektion (Task_14, per Delegation)

Ergänzt als Ansicht „Konvektion“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html) (Beschreibung). **Kein neues CSS, keine neue Komponente.** **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.**

- **Szenen-Tab „Strömung“:** `.segmented` Aus | An (An deaktiviert ohne Fluid, mit Hilfetext); je Seite Design-Dropdown Haftwand / Gleitwand / Einlass / Auslass, Einlass mit `UnitInput` Geschwindigkeit (Einheiten m/s, cm/s, km/h).
- **Rolle „Ventilator“:** vierter Knopf im Rollen-`.segmented`; `UnitInput` Geschwindigkeit, Hilfetext zur Blasrichtung (lokale +x-Achse = Drehung der Form).
- **Kennzahlen** im Messbereich unter der Energiebilanz (`.ed-balance`): Regime-Badge (ok/warn/error = laminar / unteraufgelöst / turbulent; immer Form + Text), Ra, Re, Pr, Nu je Wärmestromsensor, Boussinesq-Warnung als `badge--warn`.
- **„Stationär lösen“** mit Strömung deaktiviert, Begründung als Tooltip.

### Strömung (Task_13, per Delegation)

Ergänzt als Ansicht „Strömung“ in [`docs/design/haupt-editor.html`](design/haupt-editor.html) (nur als Beschreibung; das Bild zeigt den Grundrahmen mit Viridis, die echte Ansicht liefert `tests/e2e/flow.spec.ts` als `app-stroemung.png`). **Kein neues CSS, keine neue Komponente** – `.segmented`, `.badge`, Legende und Statusleiste wie vorhanden. **Delegierte Design-Entscheidung, finale Sichtprüfung durch den Nutzer steht aus.**

- **Feldwahl:** nur in Szenen mit Strömung steht vorn in der Ansicht-Leiste (Tablet: im Ansicht-Popover) „Feld“ als `.segmented` Temperatur | Geschwindigkeit; Browser-Einstellung (`heat2d.view`, Feld `field`), nicht Teil der Szene. Geschwindigkeit = |u| in den Zellmitten, Farbskala immer **Viridis** (Grundsatz „Geschwindigkeit: viridis“); Isothermen/Wärmestrom deaktiviert mit Tooltip.
- **Legende Geschwindigkeit:** Titel „|u|“ mit Einheit m/s, Bereich automatisch 0 … schöne Obergrenze der CFL-Schranke max(|u|/Δx + |v|/Δy)·max(Δx, Δy) (kann |u|max um bis zu √2 überschätzen), Text „auto“ statt Schloss-Knopf.
- **Statusleiste:** „Strömung Δt … · n Teilschritte/Bild“ (Tooltip mit Strömungszeit); Fehler als `badge--error` (NaN/Inf, ungültige Szene), CPU-Modus `badge--warn` „Strömung: nur mit WebGPU“ und Feldwahl „Geschwindigkeit“ deaktiviert mit Begründung.
- **Datei-Menü:** „Beispiel: Kanal mit Hindernis“ (`src/core/scene/examples/kanal-hindernis.json`).

### Touch-Gesten (Tablet)

Ein Finger: aktives Werkzeug (zeichnen, verschieben, auswählen). Zwei Finger: schwenken. Pinch: zoomen. Langes Drücken: Kontextmenü. Doppeltipp auf ein Teil: Inspector-Sheet öffnen. Stift: wie Maus (Hover über Sensoren zeigt Werte). Bottom-Sheet: ziehen am Griff vergrößert/schließt.

