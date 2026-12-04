# Task_46 – Konturauswahl und Nachzeichnen für echte Fotos (Aufarbeitung)

Stand 2026-12-04, vor der Umsetzung geschrieben. Ziel: Aus einem **echten Foto** (Beispiel des Nutzers: Seitenansicht eines Mercedes CLA aus einer Bildersuche) soll mit wenigen Klicks ein brauchbarer Körperumriss werden. Task_45 (`src/core/trace/trace.ts`, Aufarbeitung [`Task_45-konturerkennung.md`](Task_45-konturerkennung.md)) löst Zeichnungen und Freisteller über einen globalen Schwellwert; diese Aufarbeitung bewertet, was für Fotos fehlt, legt Verfahren, Standardwerte, Stufung und Testorakel fest. Empfehlungen werden per Delegation übernommen.

**Kennzeichnung:** Laufzeiten und Trefferquoten in dieser Datei sind, wo nicht anders vermerkt, **Abschätzungen** (nicht gemessen). Gemessen ist nur Abschnitt 1. Die Umsetzung misst nach und trägt die Werte in Abschnitt 13 ein.

## 1. Befund: Task_45 an echten Fotos (gemessen, lokal, 2026-12-04)

Zwei Wikimedia-Fotos (nur lokal, nicht im Repo), Standardwerte von Task_45 (Luma, Otsu, Glättung 0,7 px, Detail 1 px, Mindestfläche 0,1 %):

| Foto | Otsu | Ergebnis | Fehlerbild |
|---|---|---|---|
| CLA rot, 1920 × 686, vor gelbem Haus, Pflaster, Transporter | 0,65 | 9 Teile, 4 Löcher, 1144 Knoten | Karosserie, Pflaster und Fassade verschmelzen zu einer Fläche, der Bildrand wird Teil der Kontur; Felgen und Scheiben als Löcher. Auto nicht trennbar. |
| CLA weiß, 1920 × 715, vor Parkplatz mit Bussen und Geländer | 0,57 | 13 Teile, 7 Löcher, 829 Knoten | Auto zerfällt entlang Spiegelungen und Türfugen; Hintergrund liefert viele Teile; Reifen dunkel = Vordergrund, Lack hell = Hintergrund. |

Dazu: Ein Reglerstand kostet ≈ 50 ms – es ist Rechenzeit für aufwändigere Verfahren auf ≈ 1024 px vorhanden. Die Vorschau (4 : 3) ist für breite Fotos (≈ 2,7 : 1) zu klein für Klick-Auswahl und Nachzeichnen.

**Folgerung:** Ein globaler Schwellwert auf einem Kanal ist für Fotos grundsätzlich ungeeignet – ein Auto ist nicht „dunkler als der Rest“ (helle Lackflächen, dunkle Reifen und Scheiben, Spiegelungen der Umgebung). Nötig sind (a) eine **objektbezogene** Segmentierung, die aus einem Rahmen lernt, was Objekt und was Umgebung ist, (b) die **Auswahl per Klick**, weil keine Automatik bei unruhigem Hintergrund genau ein Teil liefert, und (c) ein **halbautomatisches Nachzeichnen**, das immer zum Ziel führt, wenn (a) scheitert.

## 2. Was echte Fotos schwierig macht

| Störung | Wirkung auf Schwelle (Task_45) | Gegenmittel in Task_46 |
|---|---|---|
| Unruhiger Hintergrund (Straße, Himmel, Gebäude, andere Fahrzeuge) | viele Teile, Verschmelzen mit dem Objekt | Rahmen + Farbmodell (Abschn. 4), Klick-Auswahl (5), Nachfahren (6) |
| Schatten unter dem Auto | dunkel wie Reifen, hängt an der Silhouette | Hintergrund-Saat in den Schatten (eigene Farbe im Modell), Rahmen-Unterkante auf der Aufstandslinie, Nachfahren |
| Spiegelungen, helle Lackflächen, Glanzlichter | Objekt zerfällt, Löcher im Lack | Farbmodell mit mehreren Objektfarben, Glättung des Entscheidungsfelds, „Löcher füllen“ |
| Dunkle Reifen und Scheiben | bei hellem Lack andere Klasse als die Karosserie | Farbmodell ist mehrgipflig (Histogramm), Objekt-Saat auf Reifen/Scheibe |
| JPEG-Artefakte, Rauschen | ausgefranste Kanten, Krümel | Glättung (σ), Mindestfläche, Entscheidung auf geglättetem Feld |
| Freisteller auf weißem/transparentem Grund | – (einfacher Fall, Task_45 genügt meist) | muss weiterhin mit einem Klick gehen; Schatten-Rest per Saat |

Nicht behandelt: perspektivische Verzerrung, verdeckte Teile, Objekte gleicher Farbe direkt hinter dem Auto (weißes Auto vor weißem Bus) – dort hilft nur das Nachfahren.

## 3. Bewertung der Verfahren

Kriterien: Nutzen an den beiden Fotos aus Abschnitt 1, Aufwand (Zeilen eigener Code), Laufzeit in JS auf dem Hauptthread bei ≈ 1 MP, Lizenz, Testbarkeit mit synthetischen Orakeln.

| Verfahren | Quelle | Nutzen bei Fotos | Aufwand | Laufzeit (geschätzt, 1 MP) | Urteil |
|---|---|---|---|---|---|
| Klick-Auswahl der Teile/Löcher | – (Punkt-in-Polygon, vorhanden) | hoch, in jedem Modus | klein (≈ 100 Z. Kern) | < 1 ms | **Task_46** |
| Rahmen (Ausschnitt) | – | hoch: entfernt Umgebung, mehr Auflösung fürs Objekt | klein | spart Zeit | **Task_46** |
| Pipette + Farbabstand (global) | Task_45 vorhanden | mittel (nur einfarbiger Hintergrund) | sehr klein (Pipette in der Vorschau) | wie bisher | **Task_46** (Pipette ergänzen) |
| Zauberstab / Region Growing (zusammenhängend, Toleranz zur Saatfarbe) | Adams & Bischof 1994 | mittel: gut bei Studio-Hintergrund, läuft bei Verläufen und Texturen aus oder bleibt hängen; ein Klick je Hintergrundfläche | klein (≈ 80 Z.) | 10–20 ms je Saat | **nicht als eigener Modus** – geht im Farbmodell auf (Saaten sind dort Stichproben) |
| **Rahmen → Farbmodell (Histogramme Objekt/Umgebung, iteriert, geglättetes Entscheidungsfeld)** | Boykov & Jolly 2001 (Histogramm-Datenterm), Rother et al. 2004 (Rahmen-Initialisierung, Iteration) – **ohne** Graphschnitt | hoch bei farblich abgesetztem Objekt (roter CLA), mittel bei hell auf unruhig (weißer CLA) | mittel (≈ 250 Z.) | 60–150 ms | **Task_46, Hauptweg für Fotos** |
| GrabCut vollständig (GMM + iterierter Min-Cut) | Rother, Kolmogorov, Blake 2004; Boykov & Kolmogorov 2004 | etwas besser an den Kanten als das Farbmodell allein | groß (Max-Flow ≈ 400–600 Z. + GMM ≈ 250 Z.) | 1–5 s je Durchlauf bei 0,25 MP | **Ausblick** (Begründung 4.5) |
| Kanten (Sobel/Canny) + Schließen + Füllen | Canny 1986 | gering als Automatik: Kanten sind offen, innen (Türfugen, Spiegelungen) gibt es mehr Kanten als außen | mittel | 40–80 ms | **nicht als Modus**; der Gradient wird Kostenkarte fürs Nachfahren |
| **Intelligent Scissors / Live-Wire** | Mortensen & Barrett 1995/1998; Falcão et al. 1998 | sehr hoch: führt immer zum Ziel, 10–25 Klicks für ein Auto | mittel (≈ 250 Z. Kern + Bedienung) | 60–150 ms je Anker, in Scheiben | **Task_46, sichere Rückfallebene** |
| Manuelles Polygon/Spline über dem Bild | Task_23 vorhanden (Werkzeug Spline, B) | sicher, aber mühsam (40+ Klicks) | sehr klein: „Schnappen aus“ im Nachfahr-Werkzeug | – | **Task_46** (Schalter) |
| Aktive Konturen (Snakes) zum Nachschärfen | Kass, Witkin, Terzopoulos 1988 | klein | mittel, heikle Parameter | – | Ausblick |
| Wasserscheide mit Markern | Vincent & Soille 1991 | ähnlich Region Growing, übersegmentiert | mittel | – | verworfen |
| Neuronale Segmentierung (SAM, U²-Net) | Kirillov et al. 2023 | sehr hoch | Modell 5–400 MB + Laufzeit (onnxruntime-web, mehrere MB WASM) | Sekunden, GPU-abhängig | **Nicht-Ziel** (Vorgabe: keine großen ML-Modelle als Pflicht, offline, PWA-Größe) |

### Bibliotheken und Lizenzen

| Kandidat | Lizenz | Urteil |
|---|---|---|
| OpenCV.js (`grabCut`, `Canny`, `IntelligentScissorsMB`) | Apache-2.0 | mehrere MB WASM für drei Funktionen, asynchrones Laden, in Node-Tests schwerfällig – nein |
| GIMP (Intelligente Schere, Zauberstab, Vordergrundauswahl) | GPL | **ausgeschlossen**, auch nicht portieren; nur die Aufsätze nachbauen |
| Potrace | GPL | ausgeschlossen (wie Task_45) |
| Referenzcode Max-Flow von Boykov/Kolmogorov | nur Forschung bzw. GPL | ausgeschlossen; Verfahren nur aus dem Aufsatz |
| npm `magic-wand-tool` | laut Paket MIT (vor Einsatz prüfen) | nur Zauberstab, arbeitet auf ganzen Pixeln – eigener Code ist kleiner |
| `@imgly/background-removal` | AGPL | ausgeschlossen |
| Segment Anything / MobileSAM | Apache-2.0 (Code und Gewichte, vor Einsatz prüfen) | Nicht-Ziel, siehe oben |

**Entscheidung: eigene Umsetzung ohne neue Abhängigkeit** (wie Task_23/44/45): reine Typed-Array-Schleifen, kopflos testbar, deterministisch. Zu GrabCut gab es nach meinem Kenntnisstand ein US-Patent von Microsoft (Vordergrundextraktion mit iterierten Graphschnitten); ob es noch läuft, ist vor einer Umsetzung des vollen Verfahrens zu prüfen – ein weiterer Grund, es im Ausblick zu lassen.

## 4. Objektmodus: Rahmen → Farbmodell

Idee von GrabCut übernommen (Rahmen genügt als Eingabe; außerhalb ist sicher Umgebung; Modell und Zuordnung werden abwechselnd verbessert), der teure Graphschnitt aber durch ein **geglättetes Entscheidungsfeld** ersetzt, dessen Iso-Kontur die vorhandene Marching-Squares-Stufe mit Teilpixeln verfolgt.

### 4.1 Farbraum

Oklab (B. Ottosson 2020, <https://bottosson.github.io/posts/oklab/>, Formeln gemeinfrei): sRGB → linear → LMS → Kubikwurzel → (L, a, b). Gleichabständiger als sRGB, billig (eine Kubikwurzel je Kanal, per Tabelle mit 4096 Einträgen für die Linearisierung), und Helligkeit ist von Farbton getrennt – das erlaubt, **Helligkeit schwächer zu gewichten** (Schalter „Schatten und Glanz tolerieren“: L-Achse mit halber Auflösung), wodurch Schatten auf dem Boden beim Boden bleiben und Glanzlichter beim Lack. Alpha wird wie in Task_45 über Weiß zusammengesetzt; bei Bildern mit echtem Alphakanal (Anteil a < 0,5 über 2 % der Pixel) bleibt der Kanal „Transparenz“ im Schwellenmodus der bessere Weg (Hinweis in der Oberfläche).

### 4.2 Ablauf

```
RGBA → Rahmen ausschneiden (± Randstreifen) → Arbeitsgröße (lange Seite ≤ 1024, Flächenmittel je Kanal)
  → Oklab, Gauß σ (Regler „Glättung“, Standard 1,0 px im Objektmodus)
  → Histogramme H_O (Objekt), H_U (Umgebung): 3D, 16 × 16 × 16 Klassen (L 8 Klassen bei „Schatten tolerieren“)
  → Start: U = Streifen um den Rahmen + Hintergrund-Saaten; O = Inneres des Rahmens + Objekt-Saaten
  → 4 Durchläufe: ℓ(p) = ln((H_O(c_p) + ε) / (H_U(c_p) + ε)); Glätten von ℓ (Gauß σ_ℓ = 2 px);
                   Zuordnung ℓ > 0 innerhalb des Rahmens; Histogramme aus der Zuordnung neu
  → Feld v = 1 / (1 + exp(−ℓ / s)) (s = 1), außerhalb des Rahmens v = 0; Saaten erzwingen v = 1 bzw. 0 (Scheibe r = 4 px)
  → Iso-Kontur v = 0,5 + (Regler „Abgrenzung“ − 0,5) → Mindestfläche, Hierarchie, Vektorisieren (Task_45 unverändert)
```

- **Umgebungs-Stichprobe:** Streifen der Breite 4 % der langen Rahmenseite **außerhalb** des Rahmens; wo der Rahmen am Bildrand liegt, derselbe Streifen innen. Ohne gezogenen Rahmen: Rahmen = Bild mit 2 % Einzug (das Objekt darf den Rand dann nicht berühren – sonst Rahmen ziehen).
- **Histogramme** werden normiert und einmal mit einem 3 × 3 × 3-Kasten geglättet (Verallgemeinerung auf Nachbarfarben, ersetzt die Gauß-Mischungen von GrabCut); ε = 10⁻⁴. Histogramm statt GMM wie bei Boykov & Jolly 2001: kein EM, deterministisch, O(N).
- **Glätten des Log-Verhältnisses** übernimmt die Rolle des Glattheitsterms: Einzelne falsch klassifizierte Pixel (Spiegelung in der Tür, Rauschen) werden von der Nachbarschaft überstimmt; die Kante liegt dort, wo die geglättete Evidenz kippt. Verschiebung gekrümmter Kanten ≈ σ_ℓ²/(2r) (wie Task_45, Abschn. 3): bei r = 20 px 0,1 px.
- **Saaten** (Klicks „Objekt“ / „Hintergrund“) wirken doppelt: Ihre Umgebung (Scheibe r = 6 px) geht mit Gewicht 50 je Pixel in das Histogramm ein (das Modell lernt z. B. „Schattengrau gehört zur Umgebung“, „Reifenschwarz gehört zum Objekt“), und sie sind harte Vorgaben im Feld. Das deckt den klassischen Zauberstab mit ab: Ein Hintergrund-Klick auf eine einfarbige Fläche entfernt sie überall im Rahmen – nicht nur zusammenhängend, was bei Fenstern (Hintergrund hinter Scheiben) erwünscht ist.
- **Standardauswahl:** das größte Teil, dessen Fläche überwiegend im Rahmen liegt; „Löcher füllen“ ist im Objektmodus an (Silhouette als Körper; Fenster lassen sich per Klick wieder öffnen).
- **Schwellenmodus bleibt** für Zeichnungen, Pläne, Freisteller (Task_45, unverändert und Standard). Der Rahmen wirkt dort als Ausschnitt (Otsu nur über den Ausschnitt). Liefert die Schwelle mehr als 8 Teile oder berührt das größte Teil zwei Bildränder, zeigt der Dialog den Hinweis „Foto? Modus ‚Objekt‘ versuchen“ mit Knopf (kein stilles Umschalten – Determinismus und bestehende Tests).

### 4.2a Festlegungen nach der Umsetzung (gemessen an den Szenen A–C)

Abweichungen vom Entwurf oben, jede mit Messung belegt (`tests/unit/core/trace/photo-trace.test.ts`):

- **Klassen der Farbachsen:** a, b im Bereich ±0,2 (statt ±0,4; Werte darüber fallen in die Randklasse), Klassen **um 0 zentriert** – sonst liegt die Grenze zweier Klassen genau auf den unbunten Farben und trennt Grau willkürlich.
- **Glättung der Histogramme:** Gauß mit σ = 0,7 Klassen über die 3 × 3 × 3-Nachbarschaft statt Kasten. Mit dem Kasten verschmilzt das dunkle Scheibenblau mit dem großen Straßengrau (je eine Klasse daneben): Szene C IoU 0,81. Mit σ = 0,7: 0,98; stabil zwischen 0,5 und 1 (σ 0,3 zu scharf, Szene B 0,92; σ 3 wie Kasten).
- **Mischpixel bleiben aus dem Modell:** Pixel mit Oklab-Gradient (Sobel/8) über 0,06 gehen nicht in die Histogramme ein (bei texturreichen Bildern höchstens das obere Viertel der Gradienten). Ohne das landen die Mischfarben der Kante im Objekt-Histogramm, ℓ ist an der Kante +3 und der Umriss liegt rundum ≈ 0,6 px zu weit außen (Szene A IoU 0,983, Hausdorff 2,5 px); mit Ausschluss 0,992 bzw. 1,4 px. Stabil zwischen 0,04 und 0,1.
- **ε = 10⁻⁴** wie geplant.
- **Saaten gegen die Mindestfläche:** Konturen, die eine Saat enthalten, fallen nicht unter die Mindestfläche (sonst verschwindet das Loch einer Hintergrund-Saat mit r = 4 px).
- **Befund im Vektorisieren (Task_45):** Eine Kontur mit genau einer erkannten Ecke ergab keine Kurven (Abschnitt von der Ecke zu sich selbst). Behoben, Test „Tropfen mit genau einer Ecke“.

Gemessen (Node): A ohne Rahmen IoU 0,992 / Hausdorff 1,4 px / 21 Knoten; B mit 1 Saat 0,984 / 2,3 px; C mit Rahmen und 4 Saaten 0,981 / 3,8 px / 21 Knoten; 1024 × 416 in ≈ 0,3 s.

- **Farbklassen aus den ungeglätteten Kanälen, Gradient aus den geglätteten:** Mit geglätteten Kanälen lag die Kante im Test „Rot auf Grün“ 0,47 px daneben (Mischfarben wandern in Nachbarklassen); ungeglättet ≤ 0,3 px. Der Mischpixel-Gradient bleibt auf den geglätteten Kanälen (Standard 1 px), sonst schlägt das Rauschen durch.
- **Standard-Detail 1 px statt 1,5 px** (Entscheidung per Delegation): Die Annahme „1,5 px ergeben 30–60 Knoten“ ist widerlegt – gemessen 15 Knoten bei spürbarem IoU-Verlust in Szene A; mit 1 px 17–21 Knoten.

**Nachtrag nach Rückmeldung des Nutzers (2026-12-04):** Der Objektmodus ist **nicht mehr im Dialog**, nur noch in der API (`mode: "object"`). Der Nutzer hält eine vollautomatische Trennung ohne KI-Modell für nicht erreichbar und nicht nötig und wünscht stattdessen einen **Pinsel**, mit dem man die Kontur selbst grob nachfährt (Abschnitt 6b). Der Foto-Hinweis führt jetzt zum Pinsel.

### 4.3 Erwartung an den beiden Fotos (Abschätzung)

- **Rot vor Gelb/Grau:** Farbton trennt klar; Reifen und Scheiben sind dunkel wie Schatten und Asphalt → ohne Saat fehlen Reifen oder der Schatten hängt an. Erwartung: Rahmen + 2–4 Saaten (Objekt: Reifen, Scheibe; Hintergrund: Schatten) ergeben eine brauchbare Silhouette.
- **Weiß vor Parkplatz mit weißen Bussen:** Objekt- und Umgebungsfarben überlappen stark; das Farbmodell liefert bestenfalls Karosserie-Stücke. Erwartung: **Nachfahren** ist hier der richtige Weg. Das ist kein Mangel der Umsetzung, sondern die Grenze farbbasierter Verfahren – die Oberfläche muss den Wechsel leicht machen (Abschn. 9).

### 4.4 Aufwand und Laufzeit (geschätzt)

Oklab 1 MP ≈ 40–60 ms (einmal je Rahmen/Glättung, zwischengespeichert), je Durchlauf Histogramm + ℓ ≈ 8 ms, Glätten ≈ 20 ms → 4 Durchläufe ≈ 110 ms; danach Konturen wie bisher ≈ 20–50 ms. Mit 60 ms Entprellung flüssig genug für Regler; Saat-Klicks sind Einzelereignisse. Speicher: 3 Float32-Felder + ℓ + v ≈ 20 MB bei 1 MP. Überschreitet die Messung 250 ms je Änderung, die Arbeitsgröße im Objektmodus auf 768 senken (kein Worker nötig; Worker bleibt Ausblick).

### 4.5 Warum kein voller GrabCut in Task_46

(1) Max-Flow auf 250 000 Knoten mit 8er-Nachbarschaft kostet in JS geschätzt 0,3–1,5 s je Schnitt, mal 3–5 Durchläufe – das sprengt das Hauptthread-Budget und braucht einen Worker samt Fortschrittsanzeige. (2) ≈ 700–900 Zeilen heikler Code (Suchbäume nach Boykov–Kolmogorov oder Push-Relabel) nur aus dem Aufsatz. (3) Patentlage ungeprüft. (4) Der Gewinn gegenüber dem geglätteten Farbmodell liegt an den Kanten; genau dort hilft das Nachfahren ohnehin besser. Sinnvolle spätere Stufe: Graphschnitt nur in einem schmalen Band (± 8 px) um die Farbmodell-Kontur.

## 5. Auswahl per Klick

- **Treffer-Test** in Bildkoordinaten auf den **Iso-Polygonen** (nicht den Kubiken – schneller und exakt genug): Unter allen Konturen, die den Punkt enthalten, gewinnt die **tiefste** (kleinste Fläche). Gerade Tiefe → Teil, ungerade → Loch dieses Teils. Klick neben alles (≤ 6 px, Touch 12 px Fangweite zur nächsten Kontur) trifft die nächste Kontur; sonst nichts.
- **Auswahl als Punkte, nicht als Indizes:** Konturen entstehen bei jeder Regleränderung neu, Indizes sind nicht stabil. Gespeichert wird der Klickpunkt in Bildanteilen (u, v ∈ [0, 1], Ursprung oben links); nach jeder Erkennung wird neu aufgelöst: Teil, das den Punkt enthält, ist gewählt. Punkte, die kein Teil mehr treffen, bleiben als hohle Marke sichtbar und werden nicht übernommen. Dieselbe Darstellung dient der API (`select`).
- **Bedienlogik „erster Klick wählt“:** Ohne Auswahlpunkte gilt die Standardauswahl des Modus (Schwelle: alle Teile – wie Task_45; Objekt: größtes Teil im Rahmen). Der **erste Klick auf ein Teil wählt nur dieses**; weitere Klicks fügen hinzu oder nehmen weg (Umschalten). Knöpfe: „Alle“, „Nur größtes“, „Umkehren“. Damit ist der Wunsch „wenn mehrere erkannt werden, den gewünschten Pfad einfach anklicken“ ein einziger Klick, ohne dass der Nutzer erst zwölf Teile abwählen muss.
- **Löcher:** Klick in ein Loch eines gewählten Teils schaltet es zwischen „offen“ und „gefüllt“ (gefüllt = Kontur entfällt; Inseln darin entfallen mit). Schalter „Löcher füllen“ setzt den Standard für alle; Klickpunkte kehren ihn je Loch um (`holes` in der API).
- **Darstellung** (achromatisch, `docs/design.md` Grundsatz 2): gewählte Teile wie bisher (Kern 1,5 px auf Halo 3 px) plus Flächenschleier `--overlay-ink` 12 %; nicht gewählte gepunktet (1/3) mit 45 % Deckkraft; offene Löcher gestrichelt (4/3); gefüllte Löcher fein gepunktet; Kontur unter dem Zeiger 2,5 px.
- **Zugänglichkeit:** Teileliste neben der Vorschau (die zwölf größten Teile, Kontrollkästchen mit „Teil n · x % · k Löcher“) – Tastaturweg und stabiler Anker für E2E-Tests.
- Die Auswahl filtert nur das fertige Ergebnis: kein Neurechnen von Feld, Konturen oder Anpassung.

## 6. Nachfahren: Intelligent Scissors (Live-Wire)

E. N. Mortensen, W. A. Barrett, „Intelligent Scissors for Image Composition“, SIGGRAPH 1995, 191–198, doi:10.1145/218380.218442; ausführlich: „Interactive Segmentation with Intelligent Scissors“, Graphical Models and Image Processing 60 (1998) 349–384, doi:10.1006/gmip.1998.0480. Gleichzeitig A. X. Falcão et al., „User-Steered Image Segmentation Paradigms: Live Wire and Live Lane“, GMIP 60 (1998) 233–260, doi:10.1006/gmip.1998.0475.

**Prinzip:** Das Bild ist ein Graph (Pixel = Knoten, 8 Nachbarn). Kanten kosten wenig, wo der Gradient stark ist. Vom letzten **Anker** aus liefert Dijkstra (Numer. Math. 1 (1959) 269–271) den billigsten Weg zu jedem Pixel; der Weg zum Zeiger wird live angezeigt und „schnappt“ an die Objektkante. Ein Klick setzt den nächsten Anker.

**Kosten (vereinfacht gegenüber dem Original, begründet):**

- Gradient G(p) = √(G_L² + G_a² + G_b²) aus Sobel-Ableitungen der geglätteten Oklab-Kanäle (Farbgradient: trennt auch rotes Auto von gleich hellem Pflaster). Normierung auf das 98-%-Quantil G₉₈, geklemmt: g = min(1, G/G₉₈).
- Knotenkosten c(q) = 1 + round(31·(1 − g(q))) ∈ {1 … 32}; Schrittkosten = 5·c(q) gerade, 7·c(q) diagonal (7/5 ≈ √2). Ganzzahlig → **Dial-Warteschlange** (R. B. Dial, CACM 12 (1969) 632–633, doi:10.1145/363269.363610; auch Mortensen & Barrett sortieren in Fächer): Ringpuffer mit 7·32 + 1 Fächern, O(N) statt O(N log N), keine Heap-Objekte.
- Die Terme des Originals für Laplace-Nulldurchgang (Gewicht 0,43) und Gradientenrichtung (0,43) entfallen in Task_46: Der Farbgradient auf geglättetem Bild lokalisiert bereits auf ≈ 1 px, die Richtungsglättung übernimmt die anschließende Kurvenanpassung. Zeigt die Messung Zickzack an schwachen Kanten, ist der Richtungsterm die erste Nachrüstung (Ausblick). „Training“ und „Path Cooling“ (automatische Anker) sind Ausblick.
- **Anker schnappen:** Ein Klick wird auf das Gradientenmaximum im Umkreis von 4 px (Touch 8 px) gezogen (Cursor Snap des Originals).

**Rechnen ohne Ruckeln:** Nach jedem Anker die Wegekarte in **Scheiben** ausbreiten (je ≤ 8 ms im `requestAnimationFrame`, wie die „interleaved“ Ausbreitung des Originals); der Weg zum Zeiger erscheint, sobald dessen Pixel abgeschlossen ist (Welle läuft vom Anker nach außen – nahe Ziele sofort). Schätzung: 1 MP vollständig 60–150 ms. Kern-Schnittstelle rein und testbar: `livewire(cost, w, h, anker)` → Objekt mit `expand(maxKnoten): fertig`, `settled(q)`, `pathTo(q)`; Vorgänger als `Int32Array`, Distanz als `Int32Array`.

**Vom Pixelweg zur Kontur:** Geschlossener Zug aus Pixelmitten (Treppen) → zweimal zyklisch mit (1, 2, 1)/4 glätten (entfernt die Treppe, Ecken bleiben bis auf ≈ 0,5 px) → `vectorizeContour` aus Task_45 mit Toleranz max(Detail, 1 px) → Ecken, Strecken, Kubiken, Flächensicherung. Selbstüberschneidungen des Zugs (Nutzer fährt zurück) meldet die Übernahme über `validatePath`; der Dialog verhindert sie nicht, zeigt aber die Warnung.

**Ohne Schnappen = manuelles Polygon:** Schalter „An Kanten schnappen“ aus → zwischen Ankern gerade Strecken, die Anker werden Eckknoten (keine Glättung). Das ist die schlichte Rückfallebene und kostet fast nichts zusätzlich. Wer lieber glatte Splines setzt, zeichnet mit dem vorhandenen Spline-Werkzeug (B) direkt über dem Bild im Feld (Bild hinten, Task_34) – Hinweis im Benutzerhandbuch, kein neuer Code.

**Mehrere Züge:** Jeder geschlossene Zug ist eine Kontur; Füllregel gerade/ungerade – ein Zug im Inneren eines anderen ist ein Loch (Fenster). Die Züge laufen durch dieselbe Hierarchie wie Iso-Konturen.

**Bedienung:** Klick = Anker; Zeigerbewegung = Vorschau des Wegs; Klick auf den ersten Anker, Doppelklick oder Enter = schließen (letztes Stück ebenfalls als billigster Weg); Rücktaste = letzten Anker zurück; Esc = offenen Zug verwerfen. Touch (kein Schweben): Finger aufsetzen und ziehen zeigt den Weg vom letzten Anker zum Finger, Loslassen setzt den Anker. Stift wie Maus.

### 6a Festlegungen nach der Umsetzung (Live-Wire)

- **Kosten c = 8 + round(24 · (1 − min(1, G/G₉₈)^0,5)) ∈ {8 … 32}** statt 1 … 32 linear: Mit 32 : 1 nahm der Weg in Szene C lieber einen mehr als doppelt so langen Umweg über die starke innere Kante Reifen/Lack als die schwächere Außenkante Reifen/Schatten. Die Wurzel macht schwache, echte Kanten deutlich billiger als Flächen. Dial-Ring entsprechend 7 · 32 + 1 Fächer.
- **Teilpixel-Verfeinerung:** Jeder Wegpunkt wird quer zum Weg auf das Gradientenmaximum geschoben (Raster ± 1,5 px, Parabelscheitel), danach zweimal (1, 2, 1)/4 geglättet. Ohne das lag der Pixelweg am Kreis r = 60 im Mittel 1,1 px daneben, mit ≤ 1 px.
- **Szene D (Weiß vor Weiß):** Wo keine Kante ist, kann der Weg nicht schnappen; mit Ankern alle 60 px lag der Hausdorff-Abstand bei 10–14 px. Schranke für D per Delegation geändert: Anker alle ≈ 30 px, nur IoU ≥ 0,97 und ≤ 80 Knoten (gemessen 0,981–0,985), kein Hausdorff – das Verfahren hat dort keine Information, die es nutzen könnte. Für solche Stellen ist der Pinsel (6b) der bessere Weg.
- Gemessen: Szene C mit Ankern alle 60 px über acht Startwerte IoU 0,992, Hausdorff 1,56–2,02 px; Wegekarte 1 MP vollständig 92 ms (Node).

### 6b Pinsel (nach Rückmeldung des Nutzers ergänzt)

**Idee:** Der Nutzer malt mit einem runden Pinsel einen Streifen über die Kontur – ungenau, aber so, dass die echte Kante im Streifen liegt. Das ist die „Trimap“ des Bildfreistellens (Objekt sicher / Hintergrund sicher / unbekannt; z. B. Chuang et al., „A Bayesian Approach to Digital Matting“, CVPR 2001; die Vordergrundauswahl in GIMP und „Kante verbessern“ in Photoshop arbeiten mit demselben Bild) – nur ohne Alphamaske, mit einer scharfen Kontur als Ergebnis.

**Ablauf (`src/core/trace/brush.ts`):**

1. **Streifen:** Striche als Punktfolgen in Bildanteilen, Radius in Bildpixeln, gerastert als Kapseln je Segment. Ein Strich, dessen Enden höchstens 4 Radien auseinanderliegen und der länger als 8 Radien ist, wird geschlossen.
2. **Sichere Lage:** Zusammenhangskomponenten außerhalb des Streifens (4er-Nachbarschaft); Komponenten am Bildrand sind Hintergrund (Ebene 0), Komponenten, die sich mit einer Ebene-k-Komponente einen Streifen teilen, Ebene k + 1. Ungerade Ebene = Objekt. Ein Strich innen herum (Fenster) ergibt so ein Loch. Ohne umschlossene Fläche: kein Ergebnis, Hinweis „einmal ganz umfahren“.
3. **Kompakte Wasserscheide im Streifen** (Meyer 1991; „kompakt“ nach Neubert & Protzel, ICPR 2014 – Angaben aus dem Gedächtnis): Fronten von beiden sicheren Seiten, Rang = min(1, G/G₉₈) + 1 · Weg/Radius, ganzzahlige Fächer (×256). Die Fronten treffen sich an der stärksten Kante; ohne Kante ungefähr in der Mitte des Streifens.
4. **Teilpixel-Lage:** Farbmodell (Oklab-Histogramme wie Abschnitt 4) aus den Etiketten der Wasserscheide im Streifen und knapp daneben (ohne Mischpixel); nur in einer Zone ± 2 px um die Grenze der Wasserscheide setzt das Log-Verhältnis die Lage, dazu eine Vorgabe 0,5 · (Vorzeichenabstand/2 px), gewichtet mit (1 − |ℓ|/3) – sie wirkt nur, wo die Farbe nichts sagt. Außerhalb der Zone ±3. Gauß σ = 2 px, Logistik → Feld v, dann die vorhandene Iso-Kontur-, Auswahl- und Anpassungsstufe.

**Warum nicht nur das Farbmodell aus der Nachbarschaft (erster Versuch):** In Szene D steht das weiße Dach vor dunklen Busfenstern, die Stichproben neben dem Streifen enthalten innen vor allem die dunklen Autofenster – das dünne Dach kommt im Modell nicht vor und wird Hintergrund (IoU 0,958). Auch Modelle je Kachel helfen nicht (0,937). Erst die Wasserscheide auf den Kanten liefert Etiketten, aus denen sich ein passendes Modell lernen lässt.

**Festlegungen, gemessen an C und D (Startwerte 3, 4, 11):** Abstandsgewicht 0,1 … 1 geprüft – 1 hält dünne Teile zwischen zwei Kanten am besten (D Hausdorff 3,0–3,7 px statt 5,5–7 px); Zone 1 … 3 px – breiter zieht die Kontur in ähnlich gefärbte Flächen (Scheibe ≈ graues Haus in C, 3,5 px), schmaler verliert die Teilpixel-Lage (Rot auf Grün 0,48 px bei 1 px); Vorgabegewicht 1 → 0,5 (bei 1 lag „Rot auf Grün“ 0,36 px daneben, bei 0,5 innerhalb 0,3 px).

**Schranken der Tests** (`tests/unit/core/trace/brush.test.ts`, Strich entlang der Sollkontur alle 12 px, ± 2 px verrauscht, Radius 8): C und D je IoU ≥ 0,97 und Hausdorff ≤ 4 px. Die anfangs gesetzten 2,5 px für C wurden per Delegation auf 4 px geändert, mit derselben Begründung wie bei D: 2 px Rauschen des Strichs + 1 px Anpassungstoleranz + 1 px für Teile, die schmaler als ein Pixel sind (A-Säule in C; der Objektmodus erreicht dort 5 px). Gemessen: C IoU 0,989 / 3,05 px, D 0,981 / 3,2 px; „Rot auf Grün“ ≤ 0,3 px; einfarbiger Grund: Kontur 40 ± 1 px auf dem Kreis der Strichmitte.

**Bedienung:** Werkzeug Pinsel (B) mit Kreis als Zeiger; Ziehen malt, Loslassen übernimmt den Strich in den Dialog-Verlauf; Pinselgröße per Regler und [ / ] (Standard 1 % der langen Bildseite); Rücktaste nimmt den letzten Strich zurück. Striche werden als ein Pfad halbtransparent gezeichnet (Überlappungen dunkeln nicht nach).

## 7. Kanten als eigener Modus? (Canny + Schließen)

J. Canny, IEEE PAMI 8 (1986) 679–698, doi:10.1109/TPAMI.1986.4767851. Canny liefert dünne, gut lokalisierte Kantenstücke – aber **offene** Kurven, und im Foto eines Autos mehr innen (Fugen, Zierleisten, Spiegelungen, Felgen) als am Umriss. Für einen Körper braucht es eine geschlossene Fläche; „Schließen und vom Rand fluten“ läuft durch jede Lücke der Umrisskante (kontrastarme Stelle Reifen/Schatten, Dach/Himmel) aus, und die Hysterese-Schwellen sind zwei weitere Regler ohne anschauliche Bedeutung. **Urteil: kein Modus.** Die Kanteninformation wird dort genutzt, wo ein Mensch die Lücken überbrückt: als Kostenkarte des Nachfahrens. Ausblick: Kante als Zaun für das Farbmodell (ℓ an starken Gradienten nicht über die Kante glätten – anisotrope Glättung).

## 8. Ergebnis für Körper aufbereiten

- **Wenige Knoten:** Der Detailgrad (Toleranz 0,25 … 8 px) bleibt der Regler. Neu **„Höchstens N Knoten“** (optional): Bisektion der Toleranz (≤ 6 Schritte, nur die Vektorisierung der gewählten Teile, je ≈ 5–20 ms) auf die kleinste Toleranz mit Knotenzahl ≤ N; bei 8 px nicht erreichbar → Warnung. Richtwert für eine Autosilhouette: 30–60 Knoten. Im Objektmodus und beim Nachfahren ist die Standardtoleranz 1,5 px (Foto-Kanten sind nicht auf 1 px genau), im Schwellenmodus bleibt 1 px.
- **Saubere Bögen:** leistet die vorhandene Kette Ecken (55° über 2·tol) → Strecken → Schneider; durch die Glättung des Entscheidungsfelds bzw. des Pixelzugs entstehen keine Treppen. Radkästen und Dachbogen werden wenige Kubiken.
- **Boden waagerecht (Schalter, Standard aus):** Konvexe Hülle der gewählten Außenkonturen (A. M. Andrew, Inf. Process. Lett. 9 (1979) 216–219, doi:10.1016/0020-0190(79)90072-3); unter den Hüllkanten, deren Außennormale höchstens 20° von „unten“ abweicht, die längste – bei einem Fahrzeug die Verbindung der beiden Reifen-Aufstandspunkte. Ihr Winkel α wird angezeigt; bei 0,2° < |α| ≤ 15° werden alle Konturen um −α um den Mittelpunkt dieser Kante gedreht. Das Bild-Feldobjekt hat keine Drehung, Kontur und Bild liegen danach leicht versetzt – der Dialog sagt das dazu. Symmetrie-Erzwingung (links/rechts spiegeln) ist für Seitenansichten sinnlos und entfällt.
- **Gerade Unterkante:** Liegt die Unterkante des Rahmens auf der Aufstandslinie, schneidet der Rahmen die Silhouette dort gerade ab (im Objektmodus ist v außerhalb 0). Das entfernt zugleich den Schatten unter der Linie.

## 9. Bedienung und Gestaltung

- **Dialog:** Gerüst von Task_44/45 bleibt, Variante `.dialog--trace` breiter (≤ 1280 px) mit Vorschau im **Seitenverhältnis des Bilds** (begrenzt auf 1 : 1 … 3 : 1, Höhe ≤ 70 vh) statt 4 : 3; **Zoom** (Rad, Zwei-Finger-Spreizen, +/−, 0 = einpassen) und **Verschieben** (mittlere Taste, Leertaste + Ziehen, zwei Finger). Bilddeckkraft in der Vorschau 0,6 → umschaltbar 1,0 (Taste I), weil man beim Nachfahren die Kante sehen muss.
- **Verfahren** als `.segmented` über den Einstellungen: **Schwelle | Objekt | Nachfahren**. Darunter nur die Regler des Verfahrens (Schwelle: wie Task_45 + Pipette; Objekt: Abgrenzung, Glättung, Schalter „Schatten und Glanz tolerieren“, „Löcher füllen“; Nachfahren: „An Kanten schnappen“). Gemeinsam: Detailgrad, Mindestfläche, „Höchstens N Knoten“, „Boden waagerecht“, „Bild danach ausblenden“.
- **Werkzeugleiste über der Vorschau** (Icon-Knöpfe mit Tooltip und Taste): Auswählen (V), Rahmen (R), je nach Verfahren Pipette (P) bzw. Objekt-Saat (O) und Hintergrund-Saat (H) bzw. Anker (N); rechts Rückgängig/Wiederholen, Einpassen. Saat-Marken achromatisch und durch **Form** unterschieden (Objekt: gefüllter Kreis mit +, Hintergrund: Ring mit −), Rahmen gestrichelt mit acht Griffen, Anker als kleine Quadrate, erster Anker größer.
- **Rückgängig im Dialog:** eigener Stapel für Rahmen, Saaten, Anker, Auswahl, Löcher (Strg+Z / Strg+Y bzw. Strg+Umschalt+Z); Regler gehören nicht dazu. Nach „Weiter … → Übernehmen“ bleibt es bei **einer** Undo-Stufe im Dokument (Task_44).
- **Esc** zweistufig: erst offenen Zug/laufendes Ziehen abbrechen, dann Dialog schließen. Enter: Zug schließen, sonst „Weiter …“.
- **Zeiger:** Pointer Events; Fangweiten 6 px (Maus/Stift) und 12 px (Touch); Bedienelemente bei Touch-Dichte ≥ `--touch-target`. Kein Schweben vorausgesetzt.
- **Umgesetzt (Abweichungen):** Verfahren **Schwelle | Pinsel | Nachfahren** – der Objektmodus ist auf Wunsch des Nutzers durch den Pinsel ersetzt (6b), Werkzeug Pinsel (B) statt der Saaten. Die Vorschau hat kein festes Seitenverhältnis mehr: Der Dialog hat eine feste Höhe (kein Springen beim Verfahrenswechsel), die Vorschau füllt die linke Spalte (≥ 200 px), das Bild wird darin eingepasst. Fangweiten sind in Bildschirmpixeln umgerechnet (6 px Maus/Stift, 12 px Touch, unabhängig vom Zoom). Der Dialog ist selbst fokussierbar, damit Tasten nach Klicks in die Vorschau ankommen. Auf Wunsch des Nutzers lassen sich Anker nachträglich ziehen (offener und geschlossener Zug, Fangweite 7/14 Bildschirmpixel); der Weg wird beim Ziehen neu gerechnet, Loslassen ist ein Schritt im Dialog-Verlauf.
- Alle neuen Stile zuerst als Block „Konturauswahl und Nachfahren“ in `docs/design/haupt-editor.html` (wortgleich `editor.css`, Test `design-copy`), Abschnitt in `docs/design.md`; nur Tokens.

## 10. API

`image.trace` bekommt optionale Parameter; ohne sie verhält sich das Kommando bitgleich zu Task_45. Koordinaten immer in **Bildanteilen** (u nach rechts, v nach unten, 0 … 1) – unabhängig davon, dass das Dekodieren auf 2048 px begrenzt.

| Parameter | Typ | Bedeutung |
|---|---|---|
| `mode` | `"threshold"` (Standard) \| `"object"` \| `"brush"` \| `"path"` | Verfahren |
| `strokes`, `radius` | Liste von Strichen (je Liste von `[u, v]`), Radius in Bildpixeln 1 … 512 (Standard 8) | Pinselstriche (nur `brush`-Modus) |
| `frame` | `[u0, v0, u1, v1]` | Rahmen/Ausschnitt |
| `object`, `background` | Liste von `[u, v]` | Saaten (nur `object`-Modus) |
| `tolerateLightness` | boolean | Helligkeit schwächer gewichten |
| `select` | Liste von `[u, v]` | nur Teile, die einen der Punkte enthalten |
| `keep` | `"all"` \| `"largest"` | Standardauswahl ohne `select` (Standard je Modus) |
| `fillHoles` | boolean | Löcher weglassen (Standard: `object` ja, sonst nein) |
| `holes` | Liste von `[u, v]` | Löcher, für die das Gegenteil von `fillHoles` gilt |
| `path` | Liste geschlossener Züge, je Liste von `[u, v]` | Anker (nur `path`-Modus) |
| `snap` | boolean (Standard true) | Anker durch billigste Wege verbinden |
| `maxNodes` | ganze Zahl 8 … 2048 | Knotenobergrenze über alle gewählten Teile |
| `levelGround` | boolean | Boden waagerecht drehen |

Rückgabe zusätzlich: `mode`, `selected` (Zahl gewählter von erkannten Teilen), `angle` (Grad, 0 ohne Drehung), `detail` (verwendete Toleranz). Alle Listen mit beschriebenem `items` (Learning Task_34). Fehler: Punkt außerhalb [0, 1], leerer Rahmen, `path` mit weniger als 3 Ankern, `object`/`background` im falschen Modus.

## 11. Aufteilung im Kern und Zwischenspeicher

Vier Stufen, jede nur neu bei Änderung ihrer Eingaben (Learning Task_45: getrennte `$effect`s):

1. **Bild** (Rahmen, Arbeitsgröße, Glättung): Oklab-Kanäle bzw. Kanal v (Schwelle), Gradient G bei Bedarf.
2. **Feld** (Verfahren, Saaten, Kanal/Farbe/Invertieren): v ∈ [0, 1].
3. **Konturen** (Schwelle/Abgrenzung, Mindestfläche): Iso-Polygone + Hierarchie – **als eigener Wert herausgeben** (Treffer-Test braucht sie).
4. **Ergebnis** (Auswahl, Löcher, Detail, `maxNodes`, Boden): Vektorisieren nur der gewählten Teile.

Dateien (Vorschlag): `src/core/trace/color.ts` (Oklab, Sobel), `object.ts` (Farbmodell), `livewire.ts`, `select.ts` (Treffer-Test, Auswahl, Löcher, Hülle/Boden, `maxNodes`); `trace.ts` wird um Rahmen und die Stufen 3/4 erweitert, `traceImage`/`tracePrepared` behalten Signatur und Ergebnis für die alten Optionen.

## 12. Testorakel ohne Fremdbilder

Fremdfotos (auch die beiden aus Abschnitt 1) liegen **nur lokal** zur Sichtprüfung; im Repo entstehen alle Bilder im Test.

**Erzeuger** (`tests/unit/core/trace/photo-fixtures.ts`, reiner Code, Zufall mit festem Startwert, z. B. mulberry32):

- **Sollform „Auto“** analytisch: Karosserie (abgerundetes Rechteck) ∪ Dach (Trapez) ∪ zwei Räder (Kreise), optional zwei Fenster als Löcher. Soll-Maske = exakte Flächenabdeckung je Pixel per 8 × 8-Überabtastung der analytischen Innen-Funktion (unabhängig vom zu prüfenden Code); Sollkontur als dichtes Polygon aus derselben Beschreibung.
- **Szenen** (je 640 × 260 px, Auto ≈ 60 % der Breite):
  - **A Freisteller:** weißer Grund, einfarbiger Lack, dunkle Räder.
  - **B Freisteller mit Schatten:** wie A + weiche graue Ellipse unter dem Auto (Gauß-Rand).
  - **C Foto, farbig:** Himmel-Verlauf oben, Fassade (Rechtecke anderer Farbe), Pflaster unten mit Textur (Rauschen σ = 6/255, niederfrequent + hochfrequent), roter Lack mit hellem Glanzband und dunklerem Schweller, Scheiben blaugrau, Schatten.
  - **D Foto, schwer:** heller Lack vor Hintergrund mit hellen Kästen („Busse“), Geländer-Linien, Schatten – Objekt- und Umgebungsfarben überlappen.
  - **JPEG-Ersatz** für B–D: je 8 × 8-Block Mischung aus Pixelwert und Blockmittel (30 %) + Blockkanten-Versatz ± 2/255 – bildet Blockartefakte nach, ohne einen JPEG-Codec in den Tests.
- **Kennzahlen:** **IoU** = |M ∩ S| / |M ∪ S| mit M = Ergebnis (gewählte Konturen, 4 × 4 überabgetastet gerastert im Test, eigener kleiner Rasterer per Punkt-in-Polygon auf den dicht abgetasteten Kubiken) und S = Soll-Maske; **Hausdorff-Abstand** (beidseitig, dichte Abtastung) zwischen Ergebnis- und Sollkontur in px; **Knotenzahl**; Teile/Löcher.

**Schranken (Richtwerte dieser Aufarbeitung; die Umsetzung darf sie verschärfen, ein Lockern nur mit Begründung in den Task-Notizen und nie nach dem Muster „Ist-Wert + Luft“):**

| Fall | Verfahren und Eingabe | IoU | Hausdorff | Knoten |
|---|---|---|---|---|
| A | Schwelle (Task_45-Standard), Auswahl „Nur größtes“ bzw. ein Klick | ≥ 0,99 | ≤ 1,5 px | ≤ 60 |
| A | Objekt, nur Standardrahmen | ≥ 0,985 | ≤ 2 px | ≤ 60 |
| B | Objekt, Rahmen + 1 Hintergrund-Saat im Schatten | ≥ 0,97 | ≤ 3 px | ≤ 60 |
| C | Objekt, Rahmen (Soll-Hülle + 6 %) + ≤ 4 Saaten an festen Stellen (Reifen, Scheibe, Schatten) | ≥ 0,95 | ≤ 5 px | ≤ 80 |
| C | Schwelle (zum Beleg des Befunds): größtes Teil | **< 0,8** (Regressionsbeleg, dass der Fall wirklich schwer ist) | – | – |
| D | Objekt, Rahmen + ≤ 6 Saaten | keine Schranke; nur: läuft, deterministisch, Ergebnis gültig | – | – |
| C, D | Nachfahren, Anker = Punkte der Sollkontur alle ≈ 60 px, auf ± 3 px verrauscht (fester Startwert) | ≥ 0,97 | ≤ 2,5 px | ≤ 80 |
| C | Nachfahren ohne Schnappen (Polygon durch dieselben Anker) | **schlechter** als mit Schnappen (Hausdorff größer) – belegt den Nutzen | | |

**Einzelorakel:**

- Oklab: Weiß → (1, 0, 0), Schwarz → (0, 0, 0), Grau a = b = 0 (10⁻⁴); Rundreise sRGB → Oklab → sRGB mit unabhängig eingetragenen Referenzwerten der Veröffentlichung für Rot/Grün/Blau.
- Farbmodell: zwei Farben, Halbebene → Kontur auf der Kante (≤ 0,3 px), unabhängig von Rahmenlage; Saat erzwingt Zugehörigkeit.
- Live-Wire: (a) **Kürzeste Wege gegen Brute-Force** – auf Zufallskosten 24 × 24 liefert die Dial-Ausbreitung dieselben Distanzen wie ein schlichter Bellman-Ford im Test (unabhängiges Orakel); (b) konstante Kosten → Weglänge = Oktil-Abstand 5·max + 2·min der Koordinatendifferenzen (analytisch); (c) Stufenkante (Halbebene, Kreis r = 60): Weg zwischen zwei Kantenpunkten bleibt ≤ 1 px neben der Kante, während die Sehne beim Kreis bis r(1 − cos(φ/2)) abweicht; (d) Scheiben-Ausbreitung = Ausbreitung in einem Stück (gleiche Vorgänger).
- Auswahl: Ring mit Insel → Klick in den Ring wählt das Teil, Klick ins Loch füllt es (Fläche πR² statt π(R² − r²)), Klick auf die Insel wählt die Insel; Auswahlpunkt übersteht Schwellen- und Detailänderung; „Nur größtes“ bei zwei Scheiben.
- Rahmen: Erkennung im Rahmen = Erkennung auf dem vorher ausgeschnittenen Bild, verschoben (10⁻⁹); Koordinaten in Originalpixeln.
- Boden: Sollform um 3° und −7° gedreht gerastert → α auf ± 0,3°, nach Drehung Unterkante der Räder auf gleicher Höhe (± 0,5 px).
- `maxNodes`: Ergebnis ≤ N, und mit N + Spielraum ist die Toleranz nicht größer als nötig (Monotonie: größere N → kleinere oder gleiche Toleranz).
- Rückwärtskompatibilität: alle Tests aus Task_45 unverändert grün; `image.trace` ohne neue Parameter liefert identische Knoten wie vorher (Vergleich gegen die analytischen Fälle von Task_45, nicht gegen gespeicherte Ausgaben).
- Physik: aus Szene C erkannte Silhouette als Körper gerastert → Fläche in Weltmaß gegen die analytische Sollfläche (Schranke aus IoU-Fehler), `validatePath` besteht.
- Laufzeit (Node, großzügig): Objektmodus 1024 × 416 < 1,5 s kalt; Live-Wire-Karte 1 MP < 1,5 s; Messwerte im Browser in Abschnitt 13.

## 13. Messungen

**Node (Entwicklungsmaschine):** Objektmodus 1024 × 416 ≈ 0,3 s; Live-Wire-Karte 1 MP vollständig 92 ms; Pinsel 1024 × 416 (Vorbereitung 70 ms einmalig, dann je Strich Feld ≈ 130 ms + Konturen ≈ 15 ms). Die erste Fassung des Pinsels brauchte 240–265 ms je Strich: Die Wasserscheide besuchte zu Beginn alle sicheren Pixel, zwei Quantile wurden je Strich neu sortiert und Abstände, Farbklassen und Glättung liefen über das ganze Bild. Jetzt starten die Fronten nur an den Nachbarn des Streifens, die Quantile sind je Vorbereitung zwischengespeichert, alles Weitere läuft im Rechteck um den Streifen.

**Browser (Dev-Server, Chromium):** Pinsel am selbst gezeichneten Foto 960 × 390: 223–279 ms je Strich vor der Beschleunigung, Nachfahren 30 Knoten in 45 ms. Lokales CLA-Foto 1920 × 686 (Arbeitsgröße 1024): ein Strich um das Auto, Radius 30 px → 1 Teil, 72–74 Knoten, 250 ms vor der Beschleunigung. Dach, Haube, Front, Heckschürze, Schweller und Reifen liegen an der Kante; am Heckfenster lag der (aus einem Gitterbild abgelesene) Strich über dem dahinter parkenden Auto, der Streifen deckte die echte Kante nicht – dort folgt die Kontur dem Strich. Daraus folgt der Hinweis in der Hilfe: Der Streifen muss die Kante überdecken; lieber den Pinsel größer stellen.

**Szenen A–D:** siehe 4.2a (Objekt), 6a (Nachfahren), 6b (Pinsel).

## 14. Stufung

**In Task_46 (Kern):** größere Vorschau mit Zoom; Rahmen; Klick-Auswahl mit Löchern, Teileliste und Standardauswahl; Objektmodus (Farbmodell mit Saaten, nur API); Pinsel (6b, im Dialog statt des Objektmodus); Nachfahren mit Live-Wire und Schalter für gerade Strecken; Pipette; `maxNodes`; Boden waagerecht; API; synthetische Foto-Orakel.

**Ausblick (nicht umsetzen):** Graphschnitt im Kantenband (GrabCut-Verfeinerung, nach Patentprüfung); Richtungsterm, Path Cooling und Training der Live-Wire-Kosten; kantenbewusste Glättung des Entscheidungsfelds; Nachschärfen per aktiver Kontur; Worker für Arbeitsgrößen > 1024; neuronale Segmentierung als frei nachladbare Zugabe; Mehrfarben-Materialzuordnung (Karosserie/Reifen/Scheiben als getrennte Körper mit eigenem Material – naheliegender Folge-Task, die Klick-Auswahl ist die Vorarbeit); perspektivische Entzerrung; Drehung des Bild-Feldobjekts.

## 15. Quellen

- R. Adams, L. Bischof, „Seeded Region Growing“, IEEE PAMI 16 (1994) 641–647, doi:10.1109/34.295913.
- A. M. Andrew, „Another efficient algorithm for convex hulls in two dimensions“, Inf. Process. Lett. 9 (1979) 216–219, doi:10.1016/0020-0190(79)90072-3.
- Y. Boykov, M.-P. Jolly, „Interactive Graph Cuts for Optimal Boundary & Region Segmentation of Objects in N-D Images“, ICCV 2001, doi:10.1109/ICCV.2001.937505.
- Y. Boykov, V. Kolmogorov, „An Experimental Comparison of Min-Cut/Max-Flow Algorithms for Energy Minimization in Vision“, IEEE PAMI 26 (2004) 1124–1137, doi:10.1109/TPAMI.2004.60.
- J. Canny, „A Computational Approach to Edge Detection“, IEEE PAMI 8 (1986) 679–698, doi:10.1109/TPAMI.1986.4767851.
- R. B. Dial, „Algorithm 360: Shortest-Path Forest with Topological Ordering“, CACM 12 (1969) 632–633, doi:10.1145/363269.363610.
- E. W. Dijkstra, „A Note on Two Problems in Connexion with Graphs“, Numer. Math. 1 (1959) 269–271, doi:10.1007/BF01386390.
- A. X. Falcão et al., „User-Steered Image Segmentation Paradigms: Live Wire and Live Lane“, GMIP 60 (1998) 233–260, doi:10.1006/gmip.1998.0475.
- M. Kass, A. Witkin, D. Terzopoulos, „Snakes: Active Contour Models“, IJCV 1 (1988) 321–331, doi:10.1007/BF00133570.
- A. Kirillov et al., „Segment Anything“, 2023, arXiv:2304.02643.
- E. N. Mortensen, W. A. Barrett, SIGGRAPH 1995, doi:10.1145/218380.218442; GMIP 60 (1998) 349–384, doi:10.1006/gmip.1998.0480.
- B. Ottosson, „A perceptual color space for image processing“ (Oklab), 2020, <https://bottosson.github.io/posts/oklab/>.
- C. Rother, V. Kolmogorov, A. Blake, „GrabCut – Interactive Foreground Extraction using Iterated Graph Cuts“, ACM TOG 23 (2004) 309–314, doi:10.1145/1015706.1015720.
- L. Vincent, P. Soille, „Watersheds in Digital Spaces“, IEEE PAMI 13 (1991) 583–598, doi:10.1109/34.87344.
- Verfahren aus Task_45 (Otsu, Marching Squares, Schneider): siehe [`Task_45-konturerkennung.md`](Task_45-konturerkennung.md).

Die Literaturangaben sind aus dem Gedächtnis zusammengestellt; die Umsetzung prüft DOI und Seitenzahlen beim Lesen der Quellen und korrigiert hier bei Abweichung.
