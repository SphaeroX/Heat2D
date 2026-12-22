# Eine Wärmeaufgabe simulieren (Heat2D)

Leitsatz: **Jede Zahl braucht ein benanntes Modell, ein ausreichendes Gitter und eine geprüfte Bilanz. Berichte nie genauer, als die Rechnung trägt.** Der größte Fehler steckt meist im Modell: Wärmeübergang, Schnittebene, Stoffwerte, weggelassene Strahlung.

Weitere Anleitungen bei Bedarf: `guide_read { "topic": "flow" }` (Strömung, Strahlung, Sonne, Feuchte), `guide_read { "topic": "drawing" }` (Formen jenseits von Rechteck und Ellipse), `guide_read { "topic": "compare" }` (Varianten, Optimierung, Berichte). `guide_read { "topic": "reference" }` liest man abschnittsweise zum Nachschlagen.

## 1. Einrichten

- `heat2d_status` zuerst. Ohne Verbindung `heat2d_open`; bleibt sie aus, gib dem Nutzer `howToConnect` wörtlich weiter und rufe `heat2d_wait` auf. Erlauben kann nur der Nutzer.
- `sim_status` sagt, womit du rechnest:
  - `backend` „gpu“: volle Funktion, `gridLimit` null (sinnvoll bis etwa 2048 Zellen je Seite). `backend` „cpu“: höchstens 256 Zellen je Seite (`gridLimit`), **keine Strömung**. `scene_load` rechnet dort feinere Gitter auf 128 herunter (die Antwort nennt das wirkliche Gitter); `scene_update` prüft die Grenze nicht, halte sie selbst ein. `backend` null: startet noch, gleich noch einmal fragen.
  - `speed`: steht dort nicht „max“, läuft jeder Lauf nur mit diesem Echtzeitfaktor; vor langen Läufen `sim_setSpeed { "speed": "max" }`.
  - `running`: Die App rechnet nach dem Öffnen von selbst. Halte sie mit `sim_pause` an, bevor du baust, sonst läuft die Uhr mit.
- **`scene_get` vor jeder Änderung.** Sind Formen da, gehört die Szene dem Nutzer: nicht ungefragt überschreiben. Eigenes Modell in eine neue Variante legen: `case_add { "empty": true, "name": "Modell" }` lässt das Original unberührt, übernimmt aber Gebiet, Gitter, Ränder, Materialien und auch Strömung, Strahlung und Sonne. `scene_load` leert die Historie und ist nicht rückgängig zu machen.
- Der Nutzer sieht jeden Schritt und kann ihn zurücknehmen; jede Bearbeitung ist ein Schritt der Historie. Lies die Szene neu, wenn sie nicht mehr zu deinem Stand passt.
- Der Tab muss **sichtbar** bleiben: Die Rechnung läuft im Bildtakt des Browsers und steht im Hintergrund still. Sage das dem Nutzer.

## 2. Aufgabe in ein 2D-Modell übersetzen

### Schnitt und Tiefe

- Gerechnet wird ein ebener Schnitt durch einen Körper, der senkrecht dazu unbegrenzt gleich weitergeht. Wähle die Ebene, in der die Wärme fließt: Wandquerschnitt, Rohrquerschnitt, Kühlkörper quer zu den Rippen.
- Alles ist **je Meter Tiefe**: Leistungen in W/m, Energien in J/m. Umrechnung: W/m = W ÷ Ausdehnung senkrecht zum Schnitt in m. Ein 15-W-Bauteil von 30 mm Tiefe sind 500 W/m. Die Szenentiefe (`depth`, Standard 1 m) ändert die Rechnung nicht, nur Anzeigen und Umrechnungen in W; Ausnahme ist der Verlust über Vorder- und Rückseite dünner Platten (`scene_setDepthLoss`), dort ist sie die Bauteildicke.
- 2D kann nicht: Wärmespreizung in die dritte Richtung (kleiner Chip auf großer Platte wird zu heiß), Achsensymmetrie (ein Zylinder im Längsschnitt ist hier eine Platte), Raumecken.
- Ebenfalls nicht: temperaturabhängige Stoffwerte, Phasenwechsel, Turbulenz. Körper berühren sich ideal; einen Kontaktwiderstand zeichnest du als dünne Schicht mit k = Dicke ÷ Widerstand (m²·K/W).

### Nur Leitung oder echte Strömung?

- **Leitung mit Wärmeübergang h am Rand** ist der Normalfall und direkt stationär lösbar. h gibt es **nur an den vier Gebietsseiten** (Randtyp robin). Lege darum das Gebiet so, dass seine Seiten die Oberflächen des Körpers sind.
- Richtwerte für h in W/(m²·K), Lehrbuch-Abschätzung: ruhige Luft 5–10, Innenwand mit Strahlung etwa 8, Außenwand mit Wind etwa 25, Gebläse 20–100, Wasser frei 100–1000, Wasser gepumpt 500–10 000. h bestimmt das Ergebnis oft stärker als alles andere: rechne im Zweifel mit einem unteren und einem oberen Wert.
- **Luft als Material ruht**, solange keine Strömung eingeschaltet ist, und dämmt dann fast wie EPS (k ≈ 0,026). Ein heißer Körper in ruhender Luft wird viel zu warm. Brauchbar ist das nur für enge Spalte (grob bis 1 cm), und auch dort fehlt die Strahlung (bei Raumtemperatur bis etwa 6 W/(m²·K)).
- **Echte Strömung**, wenn h selbst gesucht ist oder ein Ventilator, Kanal oder Raum gefragt ist. Braucht WebGPU. Vorher `guide_read { "topic": "flow" }`.

Fehlt etwas Entscheidendes (Leistung, Umgebungstemperatur, Material, Tiefe), frage nach; den Rest nimm an und nenne es.

## 3. Handabschätzung zuerst

Notiere vor dem Bauen die erwartete Größenordnung, sonst fällt ein Einheitenfehler nicht auf:

- Schichten in Reihe: q = ΔT ÷ (1/h₁ + Σ d/k + 1/h₂) in W/m².
- Quelle P′ (W/m) mit Rand h auf der Länge ℓ: Oberfläche etwa P′ ÷ (h·ℓ) über Umgebung.
- Zeit, bis eine einseitig beheizte Schicht der Dicke L durchgewärmt ist: etwa L²/a mit a = k/(ρ·c_p); beidseitig etwa ein Viertel. Beton 20 cm: rund 11 h. Stahl 10 cm: rund 13 min.
- Kleiner, gut leitender Körper (Bi = h·L/k < 0,1): τ = ρ·c_p·Fläche ÷ (h·Umfang).

## 4. Szene anlegen

- **Koordinaten:** Ursprung unten links, x nach rechts, y nach oben, Gebiet von 0 bis `width` × 0 bis `height`. Bei Rechteck und Ellipse sind `x`, `y` der **Mittelpunkt**; Polygone und Pfade gibst du in Gebietskoordinaten an, ihre Lage ist danach die Mitte der Hülle. Drehungen gehen gegen den Uhrzeigersinn.
- **Reihenfolge:** Gebiet, Gitter und Anfangstemperatur (`scene_update`), Formen, Materialien, Rollen, Ränder, Sensoren.
- **Einheiten, die teuerste Falle:** Parameter mit Größe nehmen Text mit Einheit ("20 °C", "5 mm", "10 min"); eine bloße Zahl ist SI. **Innerhalb von JSON-Werten** – `role` bei `shape_add` und `shape_update`, `changes` bei `scene_update`, `scene`, `material` – gelten nur SI-Zahlen: Text wird abgelehnt, und `"temperature": 60` heißt **60 K, nicht 60 °C**, ohne Fehlermeldung. 60 °C sind 333.15.
- **Material:** `shape_add` kennt nur Schlüssel, die schon in der Szene stehen. Für die Bibliothek erst mit `material_list { "query": "beton" }` die ID suchen, dann `material_assign { "target": "background", "library": "concrete" }` bzw. mit der Form-ID als `target`. Ohne Material erbt eine neue Form das der zuletzt gezeichneten, in einer leeren Szene womöglich Luft. Eigene Stoffe legt `material_set` an; nenne dem Nutzer die Quelle der Werte.
- **Rollen:** `heater` verteilt `power` (W/m, **gesamt**, nicht je Fläche) gleichmäßig auf die sichtbare Fläche; `fixed` hält eine Temperatur und liefert dafür beliebig viel Leistung.
- **Zeichenreihenfolge:** Spätere Formen verdecken frühere. Den Chip nach der Platte anlegen oder mit `shape_reorder` ordnen.
- **Ränder:** adiabat heißt dicht und ist zugleich Symmetrieebene; nutze sie und rechne nur die Hälfte. Konvektion: `scene_setBoundary { "side": "west", "type": "robin", "h": 8, "Tinf": "20 °C" }`.
- **Anfangstemperatur** neuer oder geänderter Formen wirkt erst nach `sim_reset`; vorher behält das Feld seinen Stand. Eine andere Anfangstemperatur der Szene oder ein anderes Gitter beginnt von selbst bei t = 0; rufe trotzdem `sim_reset` auf, sonst kann `sim_runFor` die Dauer noch ab der alten Zeit zählen und zu lange rechnen.
- **Stille Fehlgriffe:** `scene_update` übergeht unbekannte Felder und meldet trotzdem true. `shape_update` ändert weder Lage noch Maße; die Lage setzt `shape_move`.

Feldnamen, Rollen und Ränder im Einzelnen: `guide_read { "topic": "reference", "section": "Rollen und Ränder" }`.

## 5. Gitter

- Die Ampel zählt Zellen über die **kleinste Ausdehnung eines Körpers**: gut ab 10, prüfen ab 2, darunter unzuverlässig (Modus „accurate“: 20 und 5). Also Zellweite ≤ dünnste Schicht ÷ 10, zum Nachweis ÷ 20.
- Die Ampel sieht nur die Außenmaße der Formen und Behälterwände, **nicht** Spalte zwischen Körpern, dünne Stege in einem Pfad oder Wandpfade. Diese zählst du selbst nach.
- Zellen quadratisch halten (Breite/nx = Höhe/ny); Schichtgrenzen möglichst auf Zellkanten legen.
- Kosten: Halbe Zellweite heißt viermal so viele Zellen und viermal so viele Zeitschritte, zusammen rund 16-mal. Stationär lösen bleibt auch fein billig.
- Zu dünne Schicht: dicker zeichnen und d/k gleich halten (k im selben Verhältnis erhöhen). Das gilt für Wärme quer zur Schicht; nenne es dem Nutzer.

## 6. Messen vorbereiten

Lege Sensoren vor dem Lauf an, sonst fehlt ihr Verlauf. Sie ändern die Rechnung nicht und setzen die Bilanz nicht zurück.

- **thermometer**: mindestens eine Zelle neben Materialgrenzen, denn es interpoliert zwischen Zellmitten und liest auf der Grenze einen Mischwert. Am Gebietsrand zeigt es die Mitte der Randzelle, nicht die Oberfläche; die liegt um q·(Zellweite/2)/k daneben.
- **areaMean** für mittlere Bauteiltemperaturen.
- **heatFlux**: Linie über den **ganzen** Querschnitt; `angle` ist die Richtung der Normalen (0 = nach +x, "90°" = nach oben), das Vorzeichen folgt ihr. Zwei Linien hintereinander zeigen stationär dasselbe, wenn dazwischen nichts zu- oder abfließt.
- Höchst- und Tiefstwert des ganzen Felds stehen ohne Sensor in `sim_status` unter `field`.

## 7. Rechnen

### Stationär: `sim_solveSteady`

- Erste Wahl bei reiner Leitung. Nur verwenden, wenn `converged` true ist.
- Meldet es, das Problem sei singulär, fehlt eine feste Temperatur oder ein Rand mit h: Mit Heizung in einem dichten Gebiet gibt es keinen stationären Zustand. „unavailable“ direkt nach einer Änderung: kurz warten, noch einmal.
- **Nicht** mit Strömung, Strahlung, Sonne oder Thermostat: Es wird verweigert („unavailable“; auf der GPU auch bei Heizungen mit Zeitprofil oder Thermistor). Nimm dann `sim_runFor`. **Ausnahme Strömung im CPU-Modus:** Sie wird dort gar nicht gerechnet, `converged: true` gilt nur für die Leitung.

### In der Zeit: `sim_runFor`

- Für Aufheizen, Abkühlen, Regelung und alles, was nicht direkt lösbar ist. Sauberer Start: `sim_pause`, `sim_reset`, dann `sim_runFor { "duration": "10 min" }`.
- Die Dauer zählt **ab jetzt**, die Antwort `time` ist die gesamte simulierte Zeit seit t = 0; danach ist die Simulation angehalten. Weitere Läufe setzen fort.
- Schrittzahl bei reiner Leitung vorher schätzen: Dauer ÷ (27 · `step.dtPos`) aus `sim_status`, im Modus „accurate“ ÷ (4 · `step.dtPos`). `step.dt` taugt dafür nicht: Nach einem Lauf steht dort der verkürzte letzte Schritt. CPU: je nach Rechner einige ms je Schritt bei 128² Zellen, bei 256² rund das Vierfache. Nach 10 min Wartezeit bricht der Server den Aufruf ab, die App rechnet weiter: `sim_status` zeigt, wie weit sie ist. Teile lange Läufe auf.
- `sim_play` ist zum Zuschauen; für Zahlen immer `sim_runFor`.
- **Stationär erreicht?** Zwei Läufe von je etwa L²/a: Ändern sich die gesuchten Werte im zweiten um weniger als 1 % der Temperaturspanne, reicht es. `storedPower` der Bilanz ist ein Mittel über das ganze Fenster und taugt dafür nicht.

### Modus

„interactive“ (Standard) liegt bei Benchmarks um 5 %, „accurate“ um 1 %, mit rund siebenmal so vielen (einzeln billigeren) Schritten. Für stationäre Leitung zählt stattdessen das Gitter. Für schnelle Vorgänge und alles, was du als Zahl weitergibst: `sim_setMode { "mode": "accurate" }`. Der Leitungs-Zeitraffer (`sim_setTimeMode` mit „conduction“) schaltet bei Strömungsszenen den Wärmetransport durch die Strömung ab; `warnings` meldet dann „convectionOff“.

## 8. Beispiel: gedämmte Wand

20 °C innen (h = 8), −5 °C außen (h = 25), 12 cm Beton, 12 cm EPS. Ein Streifen von 6 cm Höhe genügt, oben und unten adiabat.

```calls
scene_update { "changes": { "name": "Wand", "domain": { "width": 0.24, "height": 0.06 }, "grid": { "nx": 96, "ny": 24 }, "initialTemperature": 283.15 } }
shape_add { "id": "beton", "kind": "rect", "x": "6 cm", "y": "3 cm", "width": "12 cm", "height": "6 cm" }
shape_add { "id": "eps", "kind": "rect", "x": "18 cm", "y": "3 cm", "width": "12 cm", "height": "6 cm" }
material_assign { "target": "beton", "library": "concrete" }
material_assign { "target": "eps", "library": "eps" }
scene_setBoundary { "side": "west", "type": "robin", "h": 8, "Tinf": "20 °C" }
scene_setBoundary { "side": "east", "type": "robin", "h": 25, "Tinf": "-5 °C" }
sensor_add { "id": "Q1", "kind": "heatFlux", "x": "6 cm", "y": "3 cm", "length": "6 cm" }
sensor_add { "id": "T1", "kind": "thermometer", "x": "6 cm", "y": "3 cm", "name": "Betonmitte" }
sim_solveSteady {}
sensors_read {}
// Die Bilanz ist nach dem direkten Lösen leer: kurz weiterrechnen, dann prüfen
sim_runFor { "duration": "10 min" }
balance_get {}
// Gitterstudie: halbe Zellweite, gleiche Größen
scene_update { "changes": { "grid": { "nx": 192, "ny": 48 } } }
sim_solveSteady {}
sensors_read {}
```

Von Hand: Widerstand 1/8 + 0,12/2,15 + 0,12/0,037 + 1/25 = 3,46 m²·K/W, also q = 7,22 W/m² und auf 6 cm Höhe 0,433 W/m. Das muss `Q1` auf beiden Gittern zeigen; in der Bilanz sind Zu- und Abfuhr gleich groß.

## 9. Prüfen, bevor du eine Zahl nennst

1. **Bilanz** (`balance_get`). Sie zählt ab der letzten wirksamen Änderung, dem letzten Reset oder dem letzten stationären Lösen. Direkt danach fehlt sie (Posten `balance` in `checks` ist „none“): erst `sim_runFor`. `window` ist die Länge des Zeitfensters; passt es nicht zum Lauf, noch einmal lesen, die GPU liefert die Bilanz verzögert. Urteile nach dem Posten `balance` in `accuracy.checks`: gut unter 1e-4, prüfen bis 1e-2, darüber unbrauchbar („accurate“: 1e-5 und 1e-3). Sein Wert ist `relError` abzüglich der Messgrenze `floor`; nahe am stationären Zustand oder nach kurzen Läufen ist `floor` groß, dann ist ein höherer roher `relError` nur Rundung.
2. **Ampel** (`accuracy.level` ist der schlechteste Posten aus `checks`): `balance`, `resolution` (Zellen über den kleinsten Körper), `timeStep` bzw. `implicitStep`, `solver`. „ok“ heißt: das Modell ist sauber gelöst, nicht: es ist richtig.
3. **`warnings`** in `sim_status` muss leer sein. Mit Strömung zusätzlich `metrics_get` (ohne Strömung null).
4. **Leistung:** `energy.supplied` nennt je Seite, Quellen (`source`) und feste Körper (`fixed`) die Energie in J/m, positiv ins Gebiet. Geteilt durch `energy.time` ist das die mittlere Leistung in W/m. `source` muss zur eingegebenen Heizleistung passen; 0 heißt: Quelle verdeckt oder außerhalb.
5. **Grenzen:** Ohne Quellen und ohne vorgegebenen Wärmestrom am Rand liegt keine Temperatur außerhalb der festen, Rand-, Umgebungs- und Anfangswerte.
6. **Handabschätzung:** Mehr als Faktor 2 daneben: Fehler in Modell oder Einheit suchen.
7. **Gitterstudie:** Zellweite halbieren, neu rechnen (Transientes nach `sim_reset` mit derselben Dauer). Die Änderung der gesuchten Größe ist deine Fehlerangabe. Über 2 %: weiter verfeinern oder als grob kennzeichnen.

## 10. Ablesen

- `sensors_read` liefert Kelvin, W/m und m/s; rechne für den Nutzer in °C und mit der Tiefe in W um. Das Feld `time` muss zur Zeit des Laufs passen, sonst noch einmal lesen. `sim_solveSteady` lässt die Zeit unverändert; die Werte danach gehören trotzdem zum neuen Feld.
- `sensors_log` liefert den ganzen Verlauf (bis 4096 Zeilen) und füllt den Kontext. Nur für Zeitkurven; sonst kurze Läufe mit je einem `sensors_read`.
- `view_image { "maxSize": 512 }` zeigt **immer nur das Temperaturfeld**, ohne Umrisse, Sensoren oder Legende, auch wenn der Nutzer Geschwindigkeit sieht. `range` ist der Bereich der Farbskala, nicht unbedingt der des Felds. Es deckt Baufehler auf; Zahlen liefern die Sensoren.
- `view_set` ändert die Ansicht des Nutzers: am Ende etwa `view_set { "isotherms": true, "unit": "°C" }`.

## 11. Antwort an den Nutzer

- Ergebnis zuerst, mit Einheit und sinnvoller Rundung: Temperaturen auf 1 K, Leistungen auf zwei bis drei Stellen, sofern die Gitterstudie das trägt.
- Modell in ein, zwei Sätzen (Schnitt, Tiefe, h, Stoffe, Zeitpunkt), Güte (Gitter, Änderung beim Verfeinern, Bilanz).
- Offen: angenommene Werte und ihre Wirkungsrichtung, weggelassene Effekte, größter Hebel zuerst.

## 12. Warnzeichen

Fehlermeldungen nennen den Pfad des falschen Werts; Bedeutung und Abhilfe: `guide_read { "topic": "reference", "section": "Fehlermeldungen" }`.

| Symptom | Bedeutung | Abhilfe |
|---|---|---|
| Temperaturen um 20–100 K im Feld | °C-Zahl als Kelvin in einer Rolle oder in `scene_update` | 273,15 addieren |
| Alles bleibt auf Anfangstemperatur | Quelle verdeckt oder Dauer zu kurz | `energy.supplied.source` prüfen, `shape_reorder`, L²/a schätzen |
| Stationär „singulär“, oder die Temperatur steigt immer weiter | dichtes Gebiet, nichts führt Wärme ab | Rand mit h oder feste Temperatur setzen |
| Körper in Luft viel zu heiß | ruhende Luft dämmt | h am Rand oder echte Strömung |
| `converged` im CPU-Modus trotz Strömung | nur die Leitung ist gerechnet | WebGPU nötig, sonst über h rechnen |
| `sim_runFor` antwortet nicht | Tab verdeckt, vom Nutzer angehalten, `speed` klein oder zu viele Schritte | `sim_status`; Tab nach vorn, „max“, kürzere Läufe |
