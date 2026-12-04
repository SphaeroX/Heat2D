// Beispielgalerie (Task_21): eigene Szenen (keine Energy2D-Dateien) in Kategorien, je mit Erklärung DE/EN.
// Jede Szene nutzt nur Bibliotheksmaterialien, löst jeden Körper mit ≥ 10 Zellen auf und läuft ohne Warnung der
// Genauigkeitsampel (tests/unit/gallery/, tests/browser/ui/gallery.test.ts). Ausnahme: `coarse` (siehe dort).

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
import sonne from "../core/scene/examples/sonne-mauer.json?raw";
import schild from "../core/scene/examples/strahlungsschild.json?raw";
import topf from "../core/scene/examples/topf-wasser.json?raw";
import balkon from "../core/scene/examples/waermebruecke-balkon.json?raw";
import zylinder from "../core/scene/examples/zylinder-auftrieb.json?raw";

export type GalleryCategory = "conduction" | "convection" | "radiation" | "sun" | "electronics";

export const CATEGORY_TITLE: Record<GalleryCategory, { de: string; en: string }> = {
  conduction: { de: "Wärmeleitung", en: "Conduction" },
  convection: { de: "Konvektion und Strömung", en: "Convection and flow" },
  radiation: { de: "Wärmestrahlung", en: "Thermal radiation" },
  sun: { de: "Sonne und Gebäude", en: "Sun and buildings" },
  electronics: { de: "Elektronik-Kühlung", en: "Electronics cooling" },
};

export interface GalleryExample {
  id: string;
  category: GalleryCategory;
  /** Szenendatei (JSON-Format v1) */
  file: string;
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
];
