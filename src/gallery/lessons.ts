// Lektionen (Task_42): Folge von Galerieszenen mit Erklärtext je Schritt (vor/zurück), in der Galerie und in der
// Einbettung (?lesson=<id>&step=<n>, n ab 1). Eigene Texte, keine Energy2D-Inhalte. Nur Beispiele ohne
// WebGPU-Pflicht, damit jede Lektion auch im CPU-Modus läuft (tests/unit/gallery/lessons.test.ts).

import type { ViewSettings } from "../render/view-settings";

type Text = { de: string; en: string };

export interface LessonStep {
  /** ID eines Galeriebeispiels (src/gallery/examples.ts) */
  example: string;
  title: Text;
  text: Text;
  /** Ansicht für diesen Schritt (Teil der Ansichtseinstellungen); fehlt: Ansicht bleibt */
  view?: Partial<ViewSettings>;
}

export interface Lesson {
  id: string;
  title: Text;
  text: Text;
  steps: readonly LessonStep[];
}

export const LESSONS: readonly Lesson[] = [
  {
    id: "waermeleitung",
    title: { de: "Wie Wärme durch Stoffe wandert", en: "How heat travels through materials" },
    text: {
      de: "Drei Schritte zur Wärmeleitung: gute und schlechte Leiter, Alltagsbeispiel, Wärmebrücke am Bau.",
      en: "Three steps on conduction: good and poor conductors, an everyday example, a thermal bridge in a building.",
    },
    steps: [
      {
        example: "kupferstab",
        title: { de: "Leiter und Isolator", en: "Conductor and insulator" },
        text: {
          de: "Starte die Simulation. Die Wärme läuft schnell durch das Kupfer, kaum aber ins PVC. Die Isothermen drängen sich dort, wo der Stoff schlecht leitet: Großer Temperatursprung auf kurzem Weg bedeutet kleine Wärmeleitfähigkeit.",
          en: "Start the simulation. Heat runs quickly through the copper but hardly into the PVC. Isotherms crowd where the material conducts poorly: a large temperature drop over a short distance means low conductivity.",
        },
        view: { field: "temperature", isotherms: true, arrows: true },
      },
      {
        example: "loeffel",
        title: { de: "Drei Löffel im Tee", en: "Three spoons in tea" },
        text: {
          de: "Silber, Edelstahl und Eiche stehen im selben heißen Tee. Vergleiche die Thermometer an den Stielenden: Je größer die Temperaturleitfähigkeit a = k/(ρc), desto schneller kommt die Wärme oben an.",
          en: "Silver, stainless steel and oak stand in the same hot tea. Compare the thermometers at the handle tips: the larger the thermal diffusivity a = k/(ρc), the sooner the heat arrives at the top.",
        },
      },
      {
        example: "balkon",
        title: { de: "Wärmebrücke", en: "Thermal bridge" },
        text: {
          de: "Die Betonplatte durchstößt die Dämmung. „Stationär lösen“ zeigt den Endzustand; die Graustufen-Skala macht die kalte Innenecke unter der Platte auch im Ausdruck sichtbar.",
          en: "The concrete slab pierces the insulation. “Solve steady state” shows the final state; the greyscale map keeps the cold inner corner below the slab visible even in print.",
        },
        view: { colormap: "graustufen", isotherms: true },
      },
    ],
  },
  {
    id: "strahlung",
    title: { de: "Strahlung und Sonne", en: "Radiation and sun" },
    text: {
      de: "Wärme ohne Berührung: Strahlung zwischen Flächen, ein Schild dazwischen und die Sonne auf dem Boden.",
      en: "Heat without contact: radiation between surfaces, a shield in between, and the sun on the ground.",
    },
    steps: [
      {
        example: "infrarot",
        title: { de: "Infrarotheizung", en: "Infrared heater" },
        text: {
          de: "Das warme Deckenpaneel heizt die Tischplatte vor allem durch Strahlung. Unter dem Tisch liegt der Boden im Strahlungsschatten und bleibt kühler.",
          en: "The warm ceiling panel heats the table top mainly by radiation. Below the table the floor lies in the radiation shadow and stays cooler.",
        },
      },
      {
        example: "schild",
        title: { de: "Strahlungsschild", en: "Radiation shield" },
        text: {
          de: "Ein blanker Aluminiumschild mit kleinem Emissionsgrad halbiert grob den Strahlungsaustausch und mehr: Die rechte Kupferplatte erwärmt sich deutlich langsamer als die linke.",
          en: "A bare aluminium shield with low emissivity roughly halves the radiative exchange and more: the right copper plate warms much more slowly than the left one.",
        },
      },
      {
        example: "sonne",
        title: { de: "Sonne und Schatten", en: "Sun and shadow" },
        text: {
          de: "Die Mauer wirft Schatten. Granit und Sand erwärmen sich je nach solarem Absorptionsgrad; schalte „Sonnenstrahlen“ ein, um den Strahlengang zu sehen.",
          en: "The wall casts a shadow. Granite and sand warm up according to their solar absorptance; switch on “Sun rays” to see the beam path.",
        },
        view: { sunRays: true },
      },
    ],
  },
];

export function lessonById(id: string): Lesson | null {
  return LESSONS.find((l) => l.id === id) ?? null;
}

/** nächster Schritt (delta −1, 0, +1), begrenzt auf 0 … n − 1 */
export function lessonStepIndex(l: Lesson, step: number, delta: number): number {
  return Math.max(0, Math.min(l.steps.length - 1, Math.trunc(step) + delta));
}

/** Lektion aus der Adresse (?lesson=<id>&step=<n>, n ab 1); null ohne gültige Lektion */
export function lessonFromUrl(url: string): { lesson: Lesson; step: number } | null {
  let p: URLSearchParams;
  try {
    p = new URL(url).searchParams;
  } catch {
    return null;
  }
  const id = p.get("lesson");
  const lesson = id ? lessonById(id) : null;
  if (!lesson) return null;
  const n = Number.parseInt(p.get("step") ?? "1", 10);
  return { lesson, step: lessonStepIndex(lesson, Number.isFinite(n) ? n - 1 : 0, 0) };
}
