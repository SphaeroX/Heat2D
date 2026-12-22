# Formen zeichnen und importieren

Leitgedanke: **Aus Maßen zeichnen, nicht nach Augenmaß; Körper mit exakt gleichen Kanten aneinandersetzen; so einfach wie möglich.** Den Ablauf der ganzen Aufgabe beschreibt `guide_read { "topic": "simulate" }`, die JSON-Formen `guide_read { "topic": "reference", "section": "1. Szenendokument" }`.

## 1. Formart wählen

| Du brauchst | Nimm |
|---|---|
| Platte, Block, Schicht, Rohrquerschnitt | `shape_add` mit `rect` oder `ellipse` |
| Umriss nur aus Geraden (Keil, L, Trapez) | `polygon` |
| gemischt aus Geraden, Kurven, Kreisbögen | `path` mit `segments` |
| Löcher oder mehrere Teile in einem Körper | `path` mit `contours`, innere Kontur = Loch |
| Blech, Leitblech, dünne Trennwand entlang einer Linie | `path` mit `segments`, `closed` false und `thickness` |
| Gefäß, Hohlprofil, Topf mit Füllung | Form mit `container` (`shape_setContainer`) |

- **Ein Einsatz braucht kein Loch.** Lege ihn einfach über den Grundkörper: Die obere Form gewinnt.
- **Segmente:** Der erste Punkt des ersten Abschnitts ist der Start. Jeder weitere Abschnitt setzt am letzten Punkt an, wiederhole diesen also nicht. Ein Bogen kann nicht der erste Abschnitt sein. Mit `through` geht er durch drei Punkte, ohne schließt er tangential an. Zwischen Gerade und Spline liegt ein Knick, außer mit `smooth`.
- **Wand:** `align` links/rechts gilt in Zeichenrichtung; von links nach rechts gezeichnet liegt „left“ oben. Die Antwort meldet `overlap` (Wand überschneidet sich oder eine sehr spitze Ecke wurde gekappt) und `thin` (dünner als eine Zelle). Die Dicke ist danach nicht mehr änderbar: `edit_undo` und neu zeichnen.
- **Behälter:** Die Wand geht von der Außenkontur nach innen. Offen und mit Wanddicke je Seite gibt es ihn nur als Rechteck; bei der Ellipse muss die Wand dünner sein als ihr kleinster Krümmungsradius. `shape_dissolveContainer` macht daraus gestapelte Körper: Geschlossen ist die „Wand“ dann ein Vollkörper, Leerraum und Füllung liegen darüber; offen ist sie ein U-Profil. Verschiebe diese Teile gemeinsam.
- **Behälter erst umformen, dann füllen:** `shape_fillet` und `shape_smooth` schließen einen offenen Behälter ohne Hinweis. Schneiden macht aus jedem Teil einen eigenen Behälter mit Wand an der Schnittkante; ein offener Behälter auf der Linie lässt den ganzen Schnitt scheitern (`ids` angeben).
- **Grenzen einer Pfadform:** 64 Konturen, zusammen 2048 Knoten, keine Überschneidungen.

## 2. Koordinaten und Lage

- x nach rechts, **y nach oben**, Ursprung unten links im Gebiet. Zahlen sind Meter, Text mit Einheit geht auch (`"5 mm"`).
- **Winkel nie als nackte Zahl:** 90 bedeutet 90 rad und wird ohne Fehler angenommen. Schreibe `"90°"` (nur `scene_apply` verlangt rad). Positiv dreht gegen den Uhrzeigersinn.
- **Bezugspunkt:** `rect` und `ellipse` werden über die **Mitte** gesetzt, nicht über eine Ecke. `polygon` und `path` nehmen Weltpunkte; ihre Lage ist danach die Mitte der Hülle ihrer Punkte, nicht der Schwerpunkt.
- In `scene_get` stehen Punkte **relativ** zu `transform`, vor der Drehung. Weltlage = `transform` + gedrehter lokaler Punkt.
- **Umlaufsinn** ist frei. Löcher entstehen durch Verschachtelung, nicht durch die Richtung.
- `shape_move` setzt Lage und Drehung **absolut**; `shape_rotate` dreht **um** einen Winkel, auf Wunsch um einen fremden Punkt.
- `shape_flip` spiegelt an der Achse durch die eigene Lage: „h“ tauscht links und rechts, „v“ oben und unten.
- **Die Größe ändert kein eigenes Werkzeug.** Schicke mit `scene_apply` ein `updateShape` mit vollständiger neuer `geometry` oder lösche und zeichne neu.
- `scene_transformAll` skaliert und verschiebt alles samt Sensoren, aber **nicht** Gebiet, Gitter und Leistungen. Passe das Gebiet mit `scene_update` selbst an.

## 3. Bündig setzen und Reihenfolge

- **Spätere Formen liegen oben und verdrängen die unteren.** Überlappung zählt nie doppelt; `shape_reorder` mit Index 0 legt nach ganz unten.
- **Die Leistung einer Heizung** (W/m) verteilt sich auf ihre sichtbare Fläche und bleibt gleich, auch wenn ein Körper sie teils verdeckt. Ganz verdeckt wirkt sie nicht. Verlass dich darauf nicht zum Abschalten (ein exakt gleich großer Deckel lässt sie weiterheizen): Setze die Rolle auf `none`.
- **Ein Körper fester Temperatur** (`fixed`) wirkt nur in Zellen, die er mindestens zur Hälfte füllt. Dünner als eine halbe Zelle bleibt er ohne jede Wirkung und ohne Warnung.
- **Kontakt heißt: dieselbe Kante.** Rechne Kanten aus Mitte ± halbe Breite und verwende dieselbe Zahl. Ein Spalt füllt sich mit dem Hintergrund und wirkt auch dann, wenn er viel schmaler als eine Zelle ist.
- **Gemessen:** Kupfer zwischen 100 °C und 0 °C auf 100 mm, Zellweite 2,5 mm, bei 20 mm sind 80,0 °C richtig. Ein Luftspalt von 0,1 mm bei 40 mm ergibt 98,8 °C, schon 1 µm verschiebt um 2,7 K.
- **Bei schrägen oder runden Kontakten** lass den unteren Körper unter den oberen ragen, statt die Kante nachzubauen. So bleibt kein Spalt.
- **Bis an den Gebietsrand** gilt dasselbe: Endet der Körper kurz davor, trennt ihn der Hintergrund von der Randbedingung. Überstehen ist erlaubt.

Das Material zuerst: Ohne Angabe erbt eine neue Form das der zuletzt gezeichneten; in einer leeren Szene kann das der Hintergrund sein. `shape_add` kennt nur Materialien der Szene; `material_assign` holt eines aus der Bibliothek.

```calls
// Grundplatte 80 × 10 mm (Oberkante y = 15 mm), darauf bündig ein Block mit runder Oberseite
shape_add { "id": "platte", "kind": "rect", "x": "50 mm", "y": "10 mm", "width": "80 mm", "height": "10 mm" }
material_assign { "target": "platte", "library": "aluminium" }
shape_add { "id": "block", "kind": "path", "segments": [
  { "type": "line", "points": [["30 mm", "15 mm"], ["70 mm", "15 mm"], ["70 mm", "25 mm"]] },
  { "type": "arc", "through": ["50 mm", "35 mm"], "to": ["30 mm", "25 mm"] }] }
// Blech 5 mm dick, aufwärts gezeichnet: Außenkante links bei x = 10 mm
shape_add { "id": "blech", "kind": "path", "closed": false, "thickness": "5 mm", "align": "right", "segments": [
  { "type": "line", "points": [["10 mm", "15 mm"], ["10 mm", "40 mm"]] }] }
shape_fillet { "id": "platte", "radius": "2 mm", "nodes": [0, 1] }
```

## 4. Viele Formen in einem Zug

`scene_apply` führt ein Kommando des Dokumentmodells aus; `batch` fasst mehrere zusammen. Das ist **ein** Undo-Schritt, der Reihe nach und ganz oder gar nicht: Scheitert ein Teil, bleibt die Szene unverändert. Unterschiede zu den übrigen Werkzeugen:

- **Nur SI-Zahlen**, kein Text mit Einheit: m, rad, K, W/m.
- `addShape` braucht alle Pflichtfelder: `id`, `name`, `geometry`, `transform` mit `rotation`, `material`, `role`. Punkte sind lokal zu `transform`.
- Materialien müssen in der Szene stehen; lege sie im selben Stapel vorher mit `setMaterial` an.
- **Sperren gelten hier nicht.** Ein unbekannter `type` meldet nur einen internen Fehler: Prüfe die Schreibweise.

Ein Werkzeug zum Kopieren gibt es nicht: Rippen, Raster und gespiegelte Kopien so anlegen, Koordinaten selbst rechnen.

```calls
scene_apply { "command": { "type": "batch", "commands": [
  { "type": "setMaterial", "id": "alu", "material": { "name": "Aluminium", "k": 237, "rho": 2700, "cp": 897, "phase": "solid" } },
  { "type": "addShape", "shape": { "id": "fuss", "name": "Fuß", "geometry": { "kind": "rect", "width": 0.06, "height": 0.01 }, "transform": { "x": 0.05, "y": 0.005, "rotation": 0 }, "material": "alu", "role": { "kind": "none" } } },
  { "type": "addShape", "shape": { "id": "rippe-1", "name": "Rippe 1", "geometry": { "kind": "rect", "width": 0.01, "height": 0.02 }, "transform": { "x": 0.03, "y": 0.02, "rotation": 0 }, "material": "alu", "role": { "kind": "none" } } }] } }
// zu einem Körper vereinen; die Antwort nennt die neue ID
shape_union { "ids": ["fuss", "rippe-1"] }
```

## 5. Umformen, trennen, sperren

- **Vereinigen und Schnittmenge** übernehmen Material, Rolle und Platz vom **obersten** Körper, **Abziehen** (`shape_subtract`) vom **untersten**; die Reihenfolge in `ids` ist egal. Vereinige nur Gleiches: Rollen und Leistungen der übrigen gehen verloren.
- **Arbeite mit der ID aus der Antwort weiter**, die der beteiligten Körper gelten nicht mehr (die neue kann zufällig einer alten gleichen). Beschriftungen an alten IDs bleiben verwaist: `label_update` oder `label_delete`.
- Die Vereinigung getrennter Körper ist **ein** Körper aus mehreren Teilen; `shape_split` macht je Teil einen eigenen.
- `shape_cut` schneidet nur, was die Linie ganz durchquert; beginne sie außerhalb. Ohne `ids` trifft sie alle Körper. Zurück bleibt ein Spalt von einem Millionstel der größeren Gebietskante, gefüllt mit dem, was darunter liegt: In gut leitendem Metall über Luft ist er messbar (0,1 µm im Kupferbeispiel oben: 0,3 K).
- **Nach dem Trennen einer Heizung trägt jedes Teil die volle Leistung.** Setze sie mit `shape_update` neu, sonst heizt die Szene doppelt.
- `shape_fillet` rundet nur Ecken zwischen Geraden. `limited` heißt: Radius verkleinert, weil die Rundung höchstens bis zur Mitte der kürzeren Nachbarkante reicht; `skipped`: Ecke übergangen. Ecken an einer Kontaktfläche nicht runden: Dort entsteht ein Spalt.
- `shape_smooth` beruhigt gezackte Umrisse und senkt die Knotenzahl. Faustregel für die Toleranz: eine halbe Zelle; Details darunter verschwinden.
- **Gesperrte Formen** (`shape_lock`) weisen je nach Stufe Umformen und Vereinigen (Größe), Verschieben (Lage) oder Drehen ab; `shape_cut` überspringt und zählt sie. Die Sperre hat jemand mit Absicht gesetzt: Frage nach, bevor du `force` nimmst. `scene_apply`, `scene_transformAll`, `shape_split`, `shape_setContainer` und `shape_delete` beachten Sperren **nicht**.

## 6. Prüfen und zurücknehmen

- **Auflösung:** Zellweite = Gebietsbreite / nx. Ab 10 Zellen über die schmalste Ausdehnung meldet `balance_get` für `resolution` `ok`, unter 2 `error` (im Modus `accurate` 20 und 5). Bei Behältern zählt die dünnste Wand, sonst nur die **Hülle**: Ein 1 mm dünnes L-Blech fällt nicht auf. Rechne Dicke / Zellweite bei Wänden, Stegen und Löchern selbst nach. Zu dünn: feineres Gitter, kleineres Gebiet oder eine dickere Ersatzschicht mit gleichem d/k (Abschätzung, nur für Wärmestrom quer zur Schicht).
- **`scene_get` ist die Wahrheit, aber groß:** Eine Form mit 2000 Knoten bringt rund 90 000 Zeichen, eingebettete Bilder kommen mit voller Quelle. Lies die Szene **vor** dem Import oder nach dem Glätten; `image_list` kürzt die Quelle.
- **`view_image` zeigt nur das Temperaturfeld**, ein Pixel je Zelle, ohne Umrisse. Bei einheitlicher Temperatur siehst du nichts. Probe: den Körpern vorübergehend verschiedene `initialTemperature` geben, `sim_reset`, Bild ansehen, danach mit `shape_update` und `clearInitialTemperature` aufräumen und erneut `sim_reset`.
- **Rückgängig:** Jede Änderung an der Szene ist ein Schritt für `edit_undo`, auch ein Import mit 50 Formen. Der Nutzer arbeitet in derselben Historie: Nimm nur zurück, was du eben selbst getan hast. `scene_load` leert sie.
- **Beschriftungen** (`label_add`) sind reine Anzeige; mit `shape` folgen sie dem Körper, `{T}` und `{P}` zeigen Mitteltemperatur und Leistung.

| Warnzeichen | Ursache und Abhilfe |
|---|---|
| Material „…“ ist nicht definiert | Form ohne `material` anlegen, dann `material_assign` mit `library` |
| Körper ohne Wirkung | Material des Hintergrunds geerbt, ganz verdeckt oder `fixed` dünner als eine halbe Zelle: `scene_get`, `shape_reorder` |
| Temperatursprung an einer Kontaktfläche | Spalt; Kanten aus `scene_get` nachrechnen |
| Drehung stimmt nicht | Winkel ohne „°“ angegeben |
| Form „…“ gibt es nicht | ID nach Vereinigen, Abziehen oder Schneiden ersetzt |
| Polygon/Kontur überschneidet sich | Punktreihenfolge prüfen, Teile einzeln zeichnen und vereinigen |
| Die Linie durchtrennt keinen Körper | Schnittlinie endet im Körper: verlängern; oder alle getroffenen Körper sind gesperrt |
| Ergebnis ist leer | Körper überlappen nicht oder der untere ist ganz bedeckt |

## 7. SVG, Umrisse und Bilder übernehmen
<!-- read when: vor dem ersten Import einer SVG-Datei, eines Umrisses oder einer Bildvorlage -->

### SVG und Umrisse

1. **Immer zuerst `dryRun`.** Lies `bounds` (Lage und Größe in m), `groups`, `stats.minWidth` gegen die Zellweite und `warnings`. `minWidth` ist 2 · Fläche / Umfang: bei Streifen etwa die Breite, bei Quadrat und Kreis nur die halbe; eine dünne Stelle an einem dicken Teil zeigt es nicht.
2. **Maßstab:** Der Standard passt ins Gebiet ein; das Maß ist dann **nicht** das der Datei. `trueSize` braucht eine Größe an der SVG-Wurzel (`width="40mm"`), sonst Ablehnung. Kennst du nur ein Maß, nimm `reference` mit `referenceLength`; es gilt für den ganzen übernommenen Inhalt. Weggelassene Gruppen zählen weder für Maß noch für Mitte.
3. **Gruppen** sind Füllfarben als `#rrggbb` (`red` wird `#ff0000`), bei reinen Strichen die Strichfarbe. Eine weiße Hintergrundfläche wird sonst ein Körper: mit `include` false weglassen. Nimm den Schlüssel genau aus `groups` der Antwort (klein geschrieben, sechsstellig; Verläufe heißen `gradient`): Ein falscher wird stillschweigend übergangen.
4. **Material:** Es muss in der Szene stehen. Einfacher: ohne Angabe importieren, dann `material_assign` je ID aus `ids`.
5. **Vereinfachung:** Umrisse aus Geraden werden ohne Warnung auf eine halbe Zelle vereinfacht; ein Kreis aus 24 Ecken mit 6 mm Durchmesser wird bei 2,5 mm Zellweite zum Quadrat. Mit `simplify` 0 bleiben alle Punkte. Echte Kurven bleiben exakt.

`shape_importOutlines` geht denselben Weg für berechnete Konturen; `unit` ist die Länge einer Quelleinheit, `yDown` für Bildkoordinaten.

```calls
shape_importSvg { "svg": "<svg xmlns='http://www.w3.org/2000/svg' width='40mm' height='20mm' viewBox='0 0 40 20'><rect width='40' height='20' fill='#ffffff'/><path d='M5 5H35V15H5Z' fill='#b87333'/></svg>", "placement": "trueSize", "groups": { "#ffffff": { "include": false } }, "dryRun": true }
shape_importOutlines { "outlines": [{ "contours": [[[0, 0], [30, 0], [30, 10], [0, 10]]] }], "unit": "1 mm", "placement": "trueSize", "x": "50 mm", "y": "25 mm" }
```

| Warnung | Bedeutung |
|---|---|
| `outside` | ragt über das Gebiet: Maßstab oder Gebiet ändern |
| `thin`, `tooSmall` | dünner als eine Zelle; zu klein und weggelassen |
| `ignored` | nicht übernommen (`detail` nennt es), z. B. Text: vorher in Pfade wandeln |
| `openStroke` | offene Striche fehlen: `openStrokes` auf `wall` |
| `split`, `simplified` | Grenze für Knoten oder Konturen: Gruppe geteilt bzw. Teil vergröbert |
| `invalid` | Teil nicht übernommen: Umriss reparieren oder selbst zeichnen |

### Bild als Vorlage

- **Quelle:** `image_add` nimmt nur eine Daten-URL (`data:image/png;base64,…`; PNG, JPEG, SVG; höchstens 8 Mio. Zeichen) oder Clipart, keinen Dateipfad und keine Webadresse. Du musst die Datei selbst lesen und kodieren können; sonst bitte den Nutzer, das Bild in der App einzufügen, und suche es mit `image_list`.
- **Seitenverhältnis:** Ohne `height` wird das Bild quadratisch, mit `background` auf das Gebiet gezerrt. Gib Breite und Höhe im Verhältnis der Pixel an.
- **Maßstab vor dem Erkennen:** `image_scale` mit zwei Punkten in **Feldkoordinaten**, deren wahren Abstand du kennst. Punkt (u, v) im Bild (Anteile, v nach unten) liegt bei x + (u − ½)·Breite, y + (½ − v)·Höhe. Die Umrisse entstehen dort, wo das Bild liegt; Gebiet passend wählen.
- Einfache Umrisse besser nach Maßen selbst zeichnen als erkennen lassen.

`image_trace` läuft nur in der App, nicht kopflos, und nicht mit Clipart. Punkte sind Bildanteile.

| Bild | `mode` |
|---|---|
| Schwarz-Weiß-Zeichnung, Logo, freigestelltes Objekt | `threshold`: dunkel ist Körper, sonst `invert`; transparent: `channel` alpha |
| Objekt hebt sich farblich ab | `object` mit `frame` und Punkten auf Objekt und Hintergrund |
| Foto mit unruhigem Hintergrund | `ai` mit einem Klick auf das Objekt; lädt einmalig rund 21 MB (dem Nutzer vorher sagen) |
| ungefährer Umriss bekannt | `brush`: ein Strich rundum, der die Kante überdeckt |
| Kante klar, aber Umgebung stört | `path`: Anker an markanten Stellen, der Weg folgt der Bildkante |

```calls app
image_scale { "id": "N1", "ax": "20 mm", "ay": "20 mm", "bx": "80 mm", "by": "20 mm", "length": "50 mm" }
image_trace { "id": "N1", "mode": "ai", "object": [[0.5, 0.5]], "smooth": true, "detail": 4, "dryRun": true }
```

- **Antwort lesen**, dann ohne `dryRun` wiederholen. Viele `detected` bei einem einzigen Objekt heißt falsches Verfahren oder Rahmen. `unmatched` sind Auswahlpunkte ohne Treffer.
- **Löcher:** `object` und `ai` füllen sie, `threshold` lässt sie offen.
- **Grenzen:** Wo Objekt und Hintergrund gleich aussehen, rät jedes Verfahren. Schrägsicht wird nicht entzerrt. Vergleiche Breite und Höhe des Ergebnisses mit bekannten Maßen und nenne die Unsicherheit.
