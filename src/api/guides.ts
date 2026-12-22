// Anleitungen für KI-Modelle (Task_86, Vorbild ScanRuler): Arbeitsablauf, Urteil und Fallstricke, die in den
// Beschreibungen der Werkzeuge keinen Platz haben. `guide.read` liefert sie gestaffelt: Index (Abschnitte und
// Kosten) → ganze Anleitung → einzelner Abschnitt. Ein `##`-Abschnitt mit der Marke `<!-- read when: … -->` als
// erster Zeile fehlt in der ganzen Anleitung und wird erst zum genannten Zeitpunkt einzeln gelesen. Die Texte
// liegen als Markdown in ./guides/ und werden erst beim Lesen geladen.

import { ApiError } from "./errors";

export interface Guide {
  /** Name in guide.read */
  id: string;
  title: string;
  /** Anlass, wie ihn Index und Werkzeugbeschreibung nennen */
  when: string;
  text: () => Promise<string>;
}

const raw = (load: () => Promise<{ default: string }>) => () => load().then((m) => m.default);

export const GUIDES: readonly Guide[] = [
  {
    id: "simulate",
    title: "Aufgabe simulieren",
    when: "immer zuerst: von der Aufgabe zur geprüften Zahl",
    text: raw(() => import("./guides/simulate.md?raw")),
  },
  {
    id: "flow",
    title: "Strömung, Strahlung, Sonne, Luftfeuchte",
    when: "sobald sich ein Fluid bewegt oder Strahlung, Sonne, Feuchte oder Partikel mitspielen",
    text: raw(() => import("./guides/flow.md?raw")),
  },
  {
    id: "drawing",
    title: "Formen zeichnen und importieren",
    when: "für Formen jenseits von Rechteck und Ellipse, SVG-Import oder ein Bild als Vorlage",
    text: raw(() => import("./guides/drawing.md?raw")),
  },
  {
    id: "compare",
    title: "Varianten, Optimierung, Berichte",
    when: "für Vergleiche von Varianten, Optimierung, Parameterstudie oder einen Bericht",
    text: raw(() => import("./guides/compare.md?raw")),
  },
  {
    id: "reference",
    title: "Nachschlagen",
    when: "abschnittsweise bei Bedarf: JSON-Formen, Antwortgrößen, Fehlermeldungen",
    text: raw(() => import("./guides/reference.md?raw")),
  },
];

interface Section {
  heading: string;
  level: number;
  /** Text ohne Marke */
  text: string;
  /** Zeitpunkt aus der Marke */
  when?: string;
}

export interface GuideIndex {
  guides: {
    topic: string;
    title: string;
    when: string;
    tokens: number;
    sections: { heading: string; level: number; tokens: number; when?: string }[];
  }[];
}
export interface GuideText {
  topic: string;
  title: string;
  /** gelesener Abschnitt; fehlt bei der ganzen Anleitung */
  section?: string;
  tokens: number;
  /** Markdown */
  text: string;
  /** Abschnitte, die erst zum genannten Zeitpunkt gelesen werden */
  later?: { section: string; when: string }[];
  note?: string;
}

const READ_WHEN = /^<!--\s*read when:\s*(.+?)\s*-->$/;

/** ungefähre Kosten: vier Zeichen je Token, auf Zehner gerundet */
const tokens = (t: string): number => Math.max(10, Math.round(t.length / 40) * 10);

/** Überschrift ohne Nummer, klein geschrieben („1. Aufbau“ → „aufbau“) */
const bare = (h: string): string =>
  h
    .toLowerCase()
    .replace(/^\d+[a-z]?\.\s*/, "")
    .trim();

/** `##`- und `###`-Abschnitte, jeder bis zur nächsten Überschrift gleicher oder höherer Ebene */
function sectionsOf(text: string): Section[] {
  const lines = text.split("\n");
  const heads: { at: number; level: number; heading: string }[] = [];
  let fenced = false;
  for (const [at, line] of lines.entries()) {
    if (line.startsWith("```")) fenced = !fenced;
    const m = fenced ? null : /^(#{2,3}) (.+)$/.exec(line);
    if (m) heads.push({ at, level: (m[1] as string).length, heading: (m[2] as string).trim() });
  }
  return heads.map((h, i) => {
    const end = heads.slice(i + 1).find((n) => n.level <= h.level)?.at ?? lines.length;
    const own = lines.slice(h.at, end);
    const first = own.findIndex((l, k) => k > 0 && l.trim() !== "");
    const when = first > 0 ? READ_WHEN.exec((own[first] as string).trim())?.[1] : undefined;
    // Marke samt folgender Leerzeile entfernen
    if (when !== undefined) own.splice(first, own[first + 1]?.trim() === "" ? 2 : 1);
    return { heading: h.heading, level: h.level, text: own.join("\n").trim(), ...(when ? { when } : {}) };
  });
}

const load = async (g: Guide): Promise<string> => (await g.text()).replace(/\r\n/g, "\n").trim();

const readCall = (topic: string, section: string): string =>
  `guide_read { "topic": ${JSON.stringify(topic)}, "section": ${JSON.stringify(section)} }`;

function findSection(g: Guide, all: Section[], name: string): Section {
  const want = bare(name);
  const exact = all.filter((s) => bare(s.heading) === want);
  const found = exact.length ? exact : all.filter((s) => bare(s.heading).includes(want));
  if (found.length === 1) return found[0] as Section;
  const list = (found.length ? found : all).map((s) => `„${s.heading}“`).join(", ");
  throw new ApiError(
    "rejected",
    found.length
      ? `„${name}“ passt auf mehrere Abschnitte: ${list}`
      : `Die Anleitung „${g.id}“ hat keinen Abschnitt „${name}“ (vorhanden: ${list})`,
    "section",
  );
}

/** Index (ohne topic), ganze Anleitung oder ein Abschnitt; wirft ApiError. */
export async function readGuide(
  p: { topic?: string; section?: string },
  guides: readonly Guide[] = GUIDES,
): Promise<GuideIndex | GuideText> {
  if (p.topic === undefined) {
    if (p.section !== undefined) throw new ApiError("invalid_params", "section: braucht topic", "section");
    return {
      guides: await Promise.all(
        guides.map(async (g) => {
          const text = await load(g);
          return {
            topic: g.id,
            title: g.title,
            when: g.when,
            tokens: tokens(text),
            sections: sectionsOf(text).map(({ text: t, ...s }) => ({ ...s, tokens: tokens(t) })),
          };
        }),
      ),
    };
  }
  const g = guides.find((x) => x.id === p.topic);
  if (!g)
    throw new ApiError(
      "rejected",
      `Anleitung „${p.topic}“ gibt es nicht (vorhanden: ${guides.map((x) => x.id).join(", ")})`,
      "topic",
    );
  const full = await load(g);
  const all = sectionsOf(full);
  if (p.section !== undefined) {
    const s = findSection(g, all, p.section);
    return { topic: g.id, title: g.title, section: s.heading, tokens: tokens(s.text), text: s.text };
  }
  const top = all.filter((s) => s.level === 2);
  const start = full.search(/^## /m);
  const text = [
    start < 0 ? full : full.slice(0, start).trim(),
    ...top.filter((s) => !s.when).map((s) => s.text),
  ]
    .filter(Boolean)
    .join("\n\n");
  const later = top.flatMap((s) => (s.when ? [{ section: s.heading, when: s.when }] : []));
  const first = later[0];
  return {
    topic: g.id,
    title: g.title,
    tokens: tokens(text),
    text,
    ...(first
      ? {
          later,
          note: `Die Abschnitte unter later fehlen hier: jeden zum genannten Zeitpunkt lesen, z. B. ${readCall(g.id, first.section)}`,
        }
      : {}),
  };
}

/** Verweis für Server-Anweisungen und Status */
export const GUIDE_HINT =
  "Lies vor dem ersten Schritt einer Aufgabe die passende Anleitung mit guide_read (geht auch ohne verbundene App): " +
  'guide_read { "topic": "simulate" } führt von der Aufgabe zur geprüften Zahl, ohne topic kommt die Übersicht aller Anleitungen.';
