// Druckwerte des Berichts (Task_29): immer hell, Farben wörtlich aus den hellen Tokens (src/ui/theme/tokens.css,
// [data-theme="light"]; Test „Druckfarben“ in tests/unit/report/graph-svg.test.ts), Größen in pt. Abgenommen: docs/design.md, „Berichte“.

export const REPORT_THEME = {
  color: {
    text: "#1A1E24", // --text-primary
    textSecondary: "#48505B", // --text-secondary
    textMuted: "#59616D", // --text-muted
    border: "#D9DCE2", // --border-subtle
    borderStrong: "#848C98", // --border-control
    headerFill: "#F5F6F8", // --bg-panel
    accent: "#1D56C0", // --accent-text (Links)
    ok: "#17744A",
    okSubtle: "#DDF3E6",
    warn: "#895808",
    warnSubtle: "#FBEFD6",
    error: "#B82A24",
    errorSubtle: "#FBE1DF",
    series: ["#1F6FD1", "#B0560D", "#7D4BC4", "#0B7A66", "#C23A72", "#7A7414"],
  },
  /** Strichmuster je Serie (Graustufen lesbar) */
  dash: ["", "6 3", "2 2", "8 3 2 3", "1 3", "10 4"],
  /** Schriftgrößen, pt */
  size: { title: 18, h1: 13, h2: 11, body: 9.5, table: 8.5, small: 7.5 },
  /** Seitenränder, mm */
  marginMm: 20,
  /** Graph (pt) */
  graph: { width: 480, height: 200 },
} as const;

/** Tokenname → Wert für den Test gegen tokens.css */
export const THEME_TOKENS: Record<string, string> = {
  "--text-primary": REPORT_THEME.color.text,
  "--text-secondary": REPORT_THEME.color.textSecondary,
  "--text-muted": REPORT_THEME.color.textMuted,
  "--border-subtle": REPORT_THEME.color.border,
  "--border-control": REPORT_THEME.color.borderStrong,
  "--bg-panel": REPORT_THEME.color.headerFill,
  "--accent-text": REPORT_THEME.color.accent,
  "--ok": REPORT_THEME.color.ok,
  "--ok-subtle": REPORT_THEME.color.okSubtle,
  "--warn": REPORT_THEME.color.warn,
  "--warn-subtle": REPORT_THEME.color.warnSubtle,
  "--error": REPORT_THEME.color.error,
  "--error-subtle": REPORT_THEME.color.errorSubtle,
  ...Object.fromEntries(REPORT_THEME.color.series.map((c, i) => [`--series-${i + 1}`, c])),
};
