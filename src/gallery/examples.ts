// Beispielgalerie (Task_21): eigene Szenen (keine Energy2D-Dateien) in Kategorien, je mit Erklärung DE/EN.
// Jede Szene nutzt nur Bibliotheksmaterialien, löst jeden Körper mit ≥ 10 Zellen auf und läuft ohne Warnung der
// Genauigkeitsampel (tests/unit/gallery/, tests/browser/ui/gallery.test.ts). Ausnahme: `coarse` (siehe dort).
// Task_56: Beispiele können ein Projekt mit Varianten tragen (`project`); `file` ist dann die Szene der aktiven
// Variante (so gelten die Szenen-Regeln unverändert), geöffnet wird das ganze Projekt (`galleryProject`).

import buendigProject from "../core/project/examples/buendig-stuetze.heat2d-project.json?raw";
import daemmungProject from "../core/project/examples/daemmung-vergleich.heat2d-project.json?raw";
import kombiKleinbusProject from "../core/project/examples/kombi-kleinbus.heat2d-project.json?raw";
import kuehlkoerperProject from "../core/project/examples/kuehlkoerper-varianten.heat2d-project.json?raw";
import { activeCase, projectFromScene } from "../core/project/project";
import { parseProject } from "../core/project/serialize";
import type { Project } from "../core/project/types";
import auto from "../core/scene/examples/auto-windkanal.json?raw";
import haus from "../core/scene/examples/haus-sonne.json?raw";
import heizkoerper from "../core/scene/examples/heizkoerper-fenster.json?raw";
import infrarot from "../core/scene/examples/infrarot-heizung.json?raw";
import kanal from "../core/scene/examples/kanal-hindernis.json?raw";
import kuehlkoerper from "../core/scene/examples/kuehlkoerper-ventilator.json?raw";
import kupferstab from "../core/scene/examples/kupferstab.json?raw";
import leiterplatte from "../core/scene/examples/leiterplatte-chip.json?raw";
import loeffel from "../core/scene/examples/loeffel-tee.json?raw";
import messingtopf from "../core/scene/examples/messingtopf-wasser.json?raw";
import optimierer from "../core/scene/examples/optimierer-daemmkern.json?raw";
import sonne from "../core/scene/examples/sonne-mauer.json?raw";
import stosslueften from "../core/scene/examples/stosslueften-winter.json?raw";
import schild from "../core/scene/examples/strahlungsschild.json?raw";
import topf from "../core/scene/examples/topf-wasser.json?raw";
import balkon from "../core/scene/examples/waermebruecke-balkon.json?raw";
import zylinder from "../core/scene/examples/zylinder-auftrieb.json?raw";
import { parseScene, serializeScene } from "../core/scene/serialize";

export type GalleryCategory = "conduction" | "convection" | "radiation" | "sun" | "electronics" | "cases";

export const CATEGORY_TITLE: Record<GalleryCategory, { de: string; en: string }> = {
  conduction: { de: "Wärmeleitung", en: "Conduction" },
  convection: { de: "Konvektion und Strömung", en: "Convection and flow" },
  radiation: { de: "Wärmestrahlung", en: "Thermal radiation" },
  sun: { de: "Sonne und Gebäude", en: "Sun and buildings" },
  electronics: { de: "Elektronik-Kühlung", en: "Electronics cooling" },
  cases: { de: "Varianten und Optimierung", en: "Variants and optimisation" },
};

export interface GalleryExample {
  id: string;
  category: GalleryCategory;
  /** Szenendatei (JSON-Format v1); bei Projekten die Szene der aktiven Variante */
  file: string;
  /** Projektdatei mit Varianten (Format `heat2d-project` v1, Task_56); fehlt bei reinen Szenen */
  project?: string;
  title: { de: string; en: string };
  text: { de: string; en: string };
  /** braucht WebGPU (Strömung) */
  gpu: boolean;
  /**
   * Ausnahme von der Regel „≥ 10 Zellen je Körper“ (mit Freigabe des Nutzers, 2026-12-04): dünne Bauteile, die
   * realistisch nicht dicker sein können (Fensterglas). Mindestens 2 Zellen; die Karte zeigt „grobes Gitter“.
   */
  coarse?: true;
}

/** Projektbeispiel: Rohtext der Projektdatei und die Szene der aktiven Variante als `file` */
function fromProject(raw: string): { file: string; project: string } {
  return { file: serializeScene(activeCase(parseProject(raw)).scene), project: raw };
}

/** Projekt eines Beispiels – wie „Datei → Öffnen“: Projektdatei bzw. Szene als Projekt mit einer Variante */
export function galleryProject(g: GalleryExample): Project {
  return g.project !== undefined ? parseProject(g.project) : projectFromScene(parseScene(g.file));
}

const caseCounts = new Map<string, number>();
/** Zahl der Varianten eines Beispiels (Szene: 1) */
export function galleryCaseCount(g: GalleryExample): number {
  if (g.project === undefined) return 1;
  let n = caseCounts.get(g.id);
  if (n === undefined) {
    n = parseProject(g.project).cases.length;
    caseCounts.set(g.id, n);
  }
  return n;
}

export const GALLERY: readonly GalleryExample[] = [
  {
    id: "kupferstab",
    category: "conduction",
    file: kupferstab,
    title: { de: "Kupferstab in PVC", en: "Copper rod in PVC" },
    text: {
      de: "Ein Heizblock gibt Wärme in einen Kupferstab ab; das PVC ringsum leitet kaum. Isothermen und Wärmestrompfeile zeigen, wie gut Kupfer die Wärme verteilt.",
      en: "A heater feeds heat into a copper rod; the surrounding PVC barely conducts. Isotherms and heat-flow arrows show how well copper spreads heat.",
    },
    gpu: false,
  },
  {
    id: "messingtopf",
    category: "conduction",
    file: messingtopf,
    title: { de: "Messingtopf mit Wasser", en: "Brass pot with water" },
    text: {
      de: "Ein offener Messingtopf (Behälter mit Wand und Wasserfüllung) steht auf einer 120 °C heißen Kochplatte. Die Messingwand leitet die Wärme schnell nach oben, das Wasser erwärmt sich langsam von unten und vom Rand her – hier ohne Strömung, nur durch Leitung.",
      en: "An open brass pot (a container with wall and water fill) stands on a 120 °C hot plate. The brass wall carries heat upwards quickly; the water warms slowly from the bottom and the sides – here without flow, by conduction only.",
    },
    gpu: false,
  },
  {
    id: "loeffel",
    category: "conduction",
    file: loeffel,
    title: { de: "Löffel im heißen Tee", en: "Spoons in hot tea" },
    text: {
      de: "Silber, Edelstahl und Eiche im 80 °C heißen Tee: Thermometer an den Stielenden zeigen, warum der Silberlöffel schnell heiß wird und der Holzlöffel kühl bleibt.",
      en: "Silver, stainless steel and oak in 80 °C tea: thermometers at the handle tips show why the silver spoon gets hot quickly and the wooden one stays cool.",
    },
    gpu: false,
  },
  {
    id: "balkon",
    category: "sun",
    file: balkon,
    title: { de: "Wärmebrücke Balkonplatte", en: "Thermal bridge: balcony slab" },
    text: {
      de: "Die Betonplatte durchstößt die Dämmung. Die Innenoberfläche unter der Platte wird deutlich kälter als die ungestörte Wand – Schimmelgefahr. „Stationär lösen“ zeigt den Endzustand sofort.",
      en: "The concrete slab pierces the insulation. The inner surface below the slab gets much colder than the undisturbed wall – a mould risk. “Solve steady state” shows the final state instantly.",
    },
    gpu: false,
  },
  {
    id: "sonne",
    category: "sun",
    file: sonne,
    title: { de: "Sonne, Schatten und Boden", en: "Sun, shadow and ground" },
    text: {
      de: "Eine Mauer wirft Schatten auf Granit und Sand. Sonnige Flächen erwärmen sich je nach solarem Absorptionsgrad, im Schatten bleibt der Boden kühl.",
      en: "A wall casts a shadow on granite and sand. Sunlit surfaces warm up according to their solar absorptance; in the shade the ground stays cool.",
    },
    gpu: false,
  },
  {
    id: "haus",
    category: "sun",
    file: haus,
    title: { de: "Haus in der Sonne mit geregelter Heizung", en: "House in the sun with controlled heating" },
    text: {
      de: "Die Sonne scheint durch das Fenster auf den Boden, ein Thermostat regelt die Heizung. Über den Tag ändern sich Sonnenstand und Schatten – die Heizung muss weniger leisten, wenn die Sonne den Raum wärmt.",
      en: "The sun shines through the window onto the floor while a thermostat controls the heater. Over the day the sun position and shadows change – the heater has to deliver less while the sun warms the room.",
    },
    gpu: true,
    // Fensterglas 8 cm bei 3,9 cm Zellweite = 2 Zellen; feineres Gitter (1024 × 512) rechnet ≈ 16× langsamer
    coarse: true,
  },
  {
    id: "heizkoerper",
    category: "convection",
    file: heizkoerper,
    title: { de: "Heizkörper unter dem Fenster", en: "Radiator below a window" },
    text: {
      de: "Warme Luft steigt am Heizkörper auf und hält den Kaltluftabfall am Fenster auf. Tracer und Stromlinien machen die Walze im Raum sichtbar.",
      en: "Warm air rises from the radiator and counters the cold downdraught at the window. Tracers and streamlines reveal the roll in the room.",
    },
    gpu: true,
  },
  {
    id: "zylinder",
    category: "convection",
    file: zylinder,
    title: { de: "Heißer Zylinder in Luft", en: "Hot cylinder in air" },
    text: {
      de: "Ein 60 °C warmer Kupferzylinder erzeugt eine Auftriebsfahne. Das Anemometer misst die Geschwindigkeit in der Fahne.",
      en: "A copper cylinder at 60 °C creates a buoyant plume. The anemometer measures the velocity inside the plume.",
    },
    gpu: true,
  },
  {
    id: "stosslueften",
    category: "convection",
    file: stosslueften,
    title: { de: "Stoßlüften im Winter", en: "Airing a room in winter" },
    text: {
      de: "Fenster auf: draußen 2 °C und 80 %, drinnen 21 °C und 50 %. Kaltluft fällt von der Brüstung und läuft am Boden in den Raum, warme Luft strömt oben hinaus. Die Raumluft ist markiert: Der Sensor „Raumluft im Raum“ zeigt, wie viel davon noch da ist, das Hygrometer die Feuchte der Mischluft. Erwärmt auf 21 °C hat die Außenluft nur noch etwa 23 % – kalte Luft ist trocken. Die Wände bleiben warm. Grenzen: 2D (Fenster über die ganze Raumtiefe, Zeiten etwa mal Raumtiefe/Fensterbreite), laminar ohne Turbulenzmodell – die Regime-Anzeige „turbulent – 2D nicht repräsentativ“ ist hier zu erwarten. Belastbar sind der Austausch der ersten 20 s und die Bilanzen, nicht die späte Durchmischung. Keine Kondensation.",
      en: "Window open: 2 °C and 80 % outside, 21 °C and 50 % inside. Cold air falls from the sill and runs along the floor into the room while warm air leaves at the top. The room air is marked: the sensor “Room air in room” shows how much of it is left, the hygrometer the humidity of the mixed air. Warmed to 21 °C the outdoor air holds only about 23 % – cold air is dry. The walls stay warm. Limits: 2D (window across the full room depth, times scale roughly with room depth/window width), laminar without a turbulence model – the regime display “turbulent – 2D not representative” is expected here. The exchange in the first 20 s and the balances are reliable, the late mixing is not. No condensation.",
    },
    gpu: true,
  },
  {
    id: "topf",
    category: "convection",
    file: topf,
    title: { de: "Wasser im Topf", en: "Water in a pot" },
    text: {
      de: "Von unten beheiztes Wasser bildet Konvektionszellen (Rayleigh-Bénard). Im Leitungs-Zeitraffer sieht man den Unterschied zu reiner Wärmeleitung.",
      en: "Water heated from below forms convection cells (Rayleigh–Bénard). The conduction time-lapse shows the difference to pure conduction.",
    },
    gpu: true,
  },
  {
    id: "kanal",
    category: "convection",
    file: kanal,
    title: { de: "Kanal mit Hindernis", en: "Channel with obstacle" },
    text: {
      de: "Luft strömt um einen Zylinder und ein Leitblech; hinter dem Zylinder lösen sich Wirbel ab. Feld „Wirbelstärke“ wählen.",
      en: "Air flows around a cylinder and a baffle; vortices shed behind the cylinder. Choose the “vorticity” field.",
    },
    gpu: true,
  },
  {
    id: "auto",
    category: "convection",
    file: auto,
    title: { de: "Auto im Windkanal", en: "Car in a wind tunnel" },
    text: {
      de: "Ein 30 cm langes Modellauto mit warmem Motor steht im Windkanal. Die Luft strömt über Haube und Dach, hinter dem Heck bildet sich ein Nachlauf mit Wirbeln, der die Motorwärme mitnimmt. Tracer, Stromlinien und das Feld „Wirbelstärke“ zeigen die Umströmung.",
      en: "A 30 cm model car with a warm engine stands in a wind tunnel. Air flows over bonnet and roof; behind the tail a wake with vortices forms and carries the engine heat away. Tracers, streamlines and the “vorticity” field show the flow around the car.",
    },
    gpu: true,
  },
  {
    id: "schild",
    category: "radiation",
    file: schild,
    title: { de: "Strahlungsschild", en: "Radiation shield" },
    text: {
      de: "Zwei gleiche Heizplatten strahlen auf Kupferplatten. Rechts steht ein blanker Aluminiumschild (ε ≈ 0,09) dazwischen – die rechte Kupferplatte erwärmt sich viel langsamer.",
      en: "Two identical hot plates radiate onto copper plates. On the right a bare aluminium shield (ε ≈ 0.09) sits in between – the right copper plate warms much more slowly.",
    },
    gpu: false,
  },
  {
    id: "infrarot",
    category: "radiation",
    file: infrarot,
    title: { de: "Infrarotheizung über dem Tisch", en: "Infrared heater above a table" },
    text: {
      de: "Ein 120 °C warmes Deckenpaneel erwärmt die Tischplatte vor allem durch Strahlung; der Boden unter dem Tisch liegt im Strahlungsschatten.",
      en: "A ceiling panel at 120 °C warms the table top mainly by radiation; the floor below the table lies in the radiation shadow.",
    },
    gpu: false,
  },
  {
    id: "kuehlkoerper",
    category: "electronics",
    file: kuehlkoerper,
    title: { de: "Kühlkörper mit Ventilator", en: "Heat sink with fan" },
    text: {
      de: "Ein Ventilator bläst Luft durch die Rippen eines Aluminium-Kühlkörpers über einem 40-W/m-Chip. Ventilator abschalten (Rolle ändern) und die Chiptemperatur beobachten.",
      en: "A fan blows air through the fins of an aluminium heat sink above a 40 W/m chip. Switch the fan off (change its role) and watch the chip temperature.",
    },
    gpu: true,
  },
  {
    id: "leiterplatte",
    category: "electronics",
    file: leiterplatte,
    title: { de: "Leiterplatte mit Chip", en: "Circuit board with chip" },
    text: {
      de: "Ein Chip auf einer FR4-Platine gibt seine Wärme über ein Wärmeleitpad an einen Kühlkörper ab. Material des Pads tauschen und die Chiptemperatur vergleichen.",
      en: "A chip on an FR4 board passes its heat through a thermal pad into a heat sink. Swap the pad material and compare the chip temperature.",
    },
    gpu: false,
  },
  {
    id: "daemmung-varianten",
    category: "cases",
    ...fromProject(daemmungProject),
    title: { de: "Dämmung vergleichen (3 Varianten)", en: "Comparing insulation (3 variants)" },
    text: {
      de: "Ein 1 m hohes Stück Ziegelwand ohne Dämmung, mit 6 cm und mit 16 cm EPS (beide von A abgeleitet). „Alle rechnen“ in der Variantenleiste löst jede Variante stationär, „Vergleich“ zeigt Wärmestrom (W/m = W je m² Wand) und Innenoberfläche mit Δ zu A und markiert die beste; von dort „Als Bericht exportieren“.",
      en: "A 1 m high piece of brick wall without insulation, with 6 cm and with 16 cm of EPS (both derived from A). “Compute all” in the variant bar solves each variant at steady state, “Compare” shows the heat flow (W/m = W per m² of wall) and the inner surface with Δ to A and marks the best one; from there “Export as report”.",
    },
    gpu: false,
  },
  {
    id: "kuehlkoerper-varianten",
    category: "cases",
    ...fromProject(kuehlkoerperProject),
    title: { de: "Kühlkörper-Varianten", en: "Heat sink variants" },
    text: {
      de: "Ein 20-W/m-Chip unter einer Aluminium-Grundplatte in ruhender Luft (nur Wärmeleitung, Robin-Rand): vier dicke, acht dünne (gleiche Aluminiummenge) und acht längere Rippen. In Variante B oder C zeigt „Änderungen“ die Abweichungen von A samt Umriss von A; nach „Alle rechnen“ zeigt „Vergleich“ die Chiptemperatur und das Differenzfeld zu A.",
      en: "A 20 W/m chip below an aluminium base plate in still air (conduction only, Robin boundary): four thick, eight thin (same amount of aluminium) and eight longer fins. In variant B or C, “Changes” lists the differences from A with the outline of A; after “Compute all”, “Compare” shows the chip temperature and the Difference field relative to A.",
    },
    gpu: false,
  },
  {
    id: "optimierer-daemmkern",
    category: "cases",
    file: optimierer,
    title: {
      de: "Optimierer: Dämmkern für einen Soll-Wärmestrom",
      en: "Optimiser: insulation core for a target heat flow",
    },
    text: {
      de: "40 cm Ziegelwand mit EPS-Kern, innen 20 °C, außen −5 °C. Datei → Optimieren: Stellgröße „Dämmkern (EPS)“, Breite von 50 bis 300 mm; Zielgröße „Wärmestrom durch die Wand“, Sollwert 6,25 W/m (U = 0,25 W/(m²·K), 1 m Wandhöhe); Starten. Erwartet nach der Schichtformel: ≈ 131 mm.",
      en: "40 cm brick wall with an EPS core, 20 °C inside, −5 °C outside. File → Optimize: variable “Dämmkern (EPS)”, width from 50 to 300 mm; objective “Wärmestrom durch die Wand” (heat flow through the wall), target value 6.25 W/m (U = 0.25 W/(m²·K), 1 m of wall height); Start. The layered-wall formula predicts ≈ 131 mm.",
    },
    gpu: false,
  },
  {
    id: "buendig-stuetze",
    category: "cases",
    ...fromProject(buendigProject),
    title: { de: "Bündig gebaut: Wand mit Stütze", en: "Built flush: wall with a column" },
    text: {
      de: "Ziegelwand und Betonstütze aus Rechtecken, Kante an Kante. Mit dem Objektfang rastet ein neues Rechteck an diesen Kanten ein. In Variante B ist die Stütze außen gekürzt und gedämmt: „Änderungen“ zeigt das, „Zurücksetzen“ holt die Stütze von A zurück. „Alle rechnen“ und „Vergleich“ zeigen, wie viel die Dämmung spart.",
      en: "Brick wall and concrete column built from rectangles, edge to edge. With object snap a new rectangle snaps to these edges. In variant B the column is shortened and insulated on the outside: “Changes” shows it, “Reset” brings back the column of A. “Compute all” and “Compare” show how much the insulation saves.",
    },
    gpu: false,
  },
  {
    id: "kombi-kleinbus",
    category: "cases",
    ...fromProject(kombiKleinbusProject),
    title: { de: "Kombi gegen Kleinbus im Windkanal", en: "Estate car versus minibus in a wind tunnel" },
    text: {
      de: "Zwei aus Fotos nachgezeichnete Fahrzeugsilhouetten als Modelle 1:20 (23 und 25 cm lang) im Windkanal, Anströmung 10 cm/s, warmer Motorraum (80 °C). A ist ein Kombi mit flach abfallendem Heck, B ein Kleinbus mit hohem, steilem Heck; „Änderungen“ zeigt: sonst ist alles gleich. „Alle rechnen“ (je 20 s), dann „Vergleich“: Am steilen Heck des Kleinbusses reißt die Strömung ab, sein Nachlauf ist größer – durch den unteren Kanalteil hinter dem Fahrzeug strömt rund ein Drittel weniger Luft, über dem höheren Dach strömt die verdrängte Luft schneller. Feld „Wirbelstärke“ und Stromlinien zeigen die Wirbel. Auftrieb ist aus, damit die Motorwärme wie im echten Fahrtwind nur mitgetragen wird. Grenzen: 2D-Längsschnitt (unendlich breites Fahrzeug, keine seitliche Umströmung) bei Re ≈ 1700 statt ≈ 10⁷ auf der Straße – kein cw-Wert, nur der Vergleich der Formen.",
      en: "Two vehicle silhouettes traced from photos, as 1:20 models (23 and 25 cm long) in a wind tunnel with a 10 cm/s inflow and a warm engine bay (80 °C). A is an estate car with a gently sloping tail, B a minibus with a tall, steep tail; “Changes” shows that nothing else differs. “Compute all” (20 s each), then “Compare”: the flow separates at the minibus’s steep tail and its wake is larger – about a third less air passes through the lower part of the tunnel behind the vehicle, while the displaced air flows faster over the taller roof. The “vorticity” field and streamlines show the vortices. Buoyancy is off so that the engine heat is only carried along, as in real driving wind. Limits: a 2D longitudinal section (infinitely wide vehicle, no flow around the sides) at Re ≈ 1700 instead of ≈ 10⁷ on the road – no drag coefficient, only a comparison of the shapes.",
    },
    gpu: true,
  },
];
