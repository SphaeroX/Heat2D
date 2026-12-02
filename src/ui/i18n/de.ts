/** Deutsches Wörterbuch (Referenz für alle Schlüssel). Schema: bereich.element(.zweck). */
export const de = {
  "app.title": "Heat2D",
  "app.docName": "Unbenannt",
  "app.docState": "Platzhalter-Szene",

  "menu.file": "Datei",
  "menu.edit": "Bearbeiten",
  "menu.view": "Ansicht",
  "menu.help": "Hilfe",
  "menu.undo": "Rückgängig",
  "menu.redo": "Wiederholen",
  "menu.settings": "Einstellungen",

  "time.reset": "Zurücksetzen auf t = 0",
  "time.step": "Einzelschritt",
  "time.play": "Start",
  "time.pause": "Pause",
  "time.running": "läuft",
  "time.paused": "pausiert",
  "time.steps": "Schritte",
  "time.steady": "Stationär lösen",

  "mode.label": "Genauigkeitsmodus",
  "mode.interactive": "Interaktiv",
  "mode.accurate": "Genau",
  "accuracy.label": "Genauigkeit",
  "accuracy.none": "Genauigkeit –",

  "theme.toggle.toDark": "Dunkles Theme",
  "theme.toggle.toLight": "Helles Theme",
  "lang.toggle": "Sprache wechseln",

  "toolbar.label": "Werkzeuge",
  "toolbar.select.tooltip": "Auswahl (V)",
  "toolbar.rect.tooltip": "Rechteck (R)",
  "toolbar.ellipse.tooltip": "Ellipse (E)",
  "toolbar.polygon.tooltip": "Polygon (P)",
  "toolbar.sensor.tooltip": "Sensor (S)",
  "toolbar.hand.tooltip": "Hand (H)",
  "toolbar.zoom.tooltip": "Zoom (Z)",

  "view.colorScale": "Farbskala",
  "view.inferno": "Inferno",
  "view.isotherms": "Isothermen",
  "view.heatFlow": "Wärmestrom",
  "view.streamlines": "Stromlinien",
  "view.fieldLabel": "Simulationsfeld",
  "legend.temperature": "Temperatur",

  "inspector.object": "Objekt",
  "inspector.scene": "Szene",
  "inspector.field": "Feld",
  "inspector.resolution": "Auflösung",
  "inspector.substeps": "Schritte je Bild (max.)",
  "inspector.sceneInfo":
    "Testszene: Kupferstab in PVC, Heizkörper 70 °C, Übergang h = 10 W/(m²·K) zu 20 °C. Wärmeleitung mit RKL2-Superschritten.",
  "inspector.objectEmpty": "Kein Teil ausgewählt",
  "inspector.objectEmptyHint": "Zeichenwerkzeuge folgen in einer späteren Version.",

  "bottom.sensors": "Sensoren",
  "bottom.sensorsEmpty": "Noch keine Sensoren",
  "bottom.graph": "Verlauf",
  "bottom.graphEmpty": "Der Graph erscheint, sobald ein Sensor gesetzt ist.",
  "bottom.balance": "Energiebilanz",
  "bottom.balanceEmpty": "Noch keine Bilanz verfügbar",

  "status.gpu": "GPU (WebGPU)",
  "status.gpuSoftware": "GPU (Software)",
  "status.noGpu": "Kein WebGPU",
  "status.gpuPending": "GPU wird gestartet …",
  "status.grid": "Gitter {n}",
  "status.dt": "Δt {v}",
  "status.stepsPerSecond": "{v} Schritte/s",
  "status.schemeExplicit": "explizit",
  "status.schemeRkl2": "RKL2 · {s} Stufen",
  "status.precision": "Genauigkeit f32",

  "gpu.unsupported.title": "WebGPU ist nicht verfügbar",
  "gpu.unsupported.body":
    "Dieser Browser unterstützt WebGPU nicht oder es ist abgeschaltet. Bitte eine aktuelle Version von Chrome, Edge oder Firefox verwenden. Ein CPU-Modus folgt in einer späteren Version.",
  "gpu.noAdapter.title": "Keine passende Grafikkarte gefunden",
  "gpu.noAdapter.body":
    "WebGPU ist vorhanden, aber es wurde kein Grafikadapter bereitgestellt. Grafiktreiber aktualisieren oder die Hardwarebeschleunigung im Browser einschalten.",
  "gpu.error.title": "Die GPU konnte nicht gestartet werden",
  "gpu.error.body": "Fehler beim Einrichten von WebGPU: {message}",
  "gpu.lost.title": "Verbindung zur GPU verloren",
  "gpu.lost.body": "Die GPU-Ressourcen werden neu erzeugt …",
} satisfies Record<string, string>;

export type MessageKey = keyof typeof de;
