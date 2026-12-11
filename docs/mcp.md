# KI-Verbindung (MCP)

> Wann lesen: bevor du Heat2D mit einem KI-Assistenten (Claude Desktop, Claude Code oder einem anderen MCP-Client) verbindest oder den MCP-Server änderst.

Heat2D stellt seine Kommando-API ([`api.md`](api.md)) als MCP-Server bereit. Ein Assistent kann damit Szenen bauen, die Simulation starten, auf eine simulierte Zeit oder den stationären Zustand warten, Sensoren und Kennzahlen lesen und ein Bild des Felds anfordern. Die Änderungen erscheinen live im Editor und lassen sich rückgängig machen.

## Aufbau

```
MCP-Client (Claude) ──stdio──▶ heat2d-mcp (Node) ──WebSocket 127.0.0.1:47821──▶ Heat2D im Browser bzw. Desktop
```

- Der Server ist ein lokaler Node-Prozess; er lauscht nur auf `127.0.0.1` und nimmt Verbindungen nur von lokalen App-Adressen (localhost, 127.0.0.1, Tauri) an. Weitere Adressen (z. B. eine veröffentlichte Web-App) mit `HEAT2D_MCP_ORIGINS=https://…` freigeben.
- Die App verbindet sich erst, wenn du in **Datei → KI-Verbindung (MCP) …** auf **„Verbinden und erlauben“** klickst. Bis dahin lehnt der Server jeden Aufruf mit einem Hinweis ab. **Trennen** beendet den Zugriff sofort; die Statusleiste zeigt „MCP“, solange die Verbindung besteht.
- Die Werkzeuge entstehen 1:1 aus dem Kommandokatalog (`gruppe.name` → `gruppe_name`, z. B. `shape_add`, `sim_runFor`, `sensors_read`, `view_image`).

## Einrichten

1. Abhängigkeiten installieren und den Server bauen (Node ≥ 24):

   ```bash
   npm install
   npm run build:mcp        # erzeugt dist-mcp/main.js
   ```

2. Im MCP-Client eintragen – Pfad zum Repository anpassen:

   **Claude Code**

   ```bash
   claude mcp add heat2d -- node /pfad/zu/Heat2D/dist-mcp/main.js
   ```

   **Claude Desktop** (`claude_desktop_config.json`):

   ```json
   {
     "mcpServers": {
       "heat2d": {
         "command": "node",
         "args": ["C:\\pfad\\zu\\Heat2D\\dist-mcp\\main.js"],
         "env": { "HEAT2D_MCP_PORT": "47821" }
       }
     }
   }
   ```

3. Heat2D öffnen (`npm run dev` bzw. Desktop-App), **Datei → KI-Verbindung (MCP) …**, Port prüfen (Standard 47821), **„Verbinden und erlauben“**. Status „Verbunden“.
4. Im Assistenten z. B.: „Baue in Heat2D einen Kupferblock mit 30 W/m Heizleistung und daneben einen Stahlzylinder, setze ein Thermometer in den Stahl, rechne 10 Minuten und sag mir die Temperatur.“

## Hinweise

- **Port belegt:** `HEAT2D_MCP_PORT` im Client-Eintrag und den Port im Dialog gleich setzen.
- **Warten:** `sim_runFor` (simulierte Dauer, antwortet beim Anhalten genau an der Zielzeit) bzw. `sim_solveSteady`. Antwortet die App länger als 10 min nicht, bricht der Server den Aufruf ab.
- **CPU-Modus** (ohne WebGPU): Gitter höchstens 256 Zellen je Seite, geladene Szenen werden auf 128 heruntergerechnet, keine Strömung.
- **Desktop-App:** gleiche Einrichtung – der Server ist ein eigener Node-Prozess (Node ≥ 24 nötig), die Desktop-App verbindet sich wie der Browser über **Datei → KI-Verbindung (MCP)**.
- **Mehrere Tabs:** Es gibt eine App-Verbindung; ein neu verbundener Tab ersetzt den alten.
- **Berichte** (`report_create`, Task_29): `json` liefert das Berichtsmodell, `markdown` zusätzlich den Text von `bericht.md` als Textblock; PDF, HTML und das Markdown-ZIP kommen als eingebettete MCP-Ressource (`{type: "resource", resource: {uri: "heat2d://report/<datei>", mimeType, blob}}`) plus JSON-Block mit Dateiname und Größe – nie als Base64-Text im Kontext. Der Server schreibt keine Dateien auf einen vom Modell genannten Pfad; `download: true` lädt die Datei stattdessen in der App herunter. Ob ein Client die Ressource ablegen kann, hängt vom Client ab. Ohne Bildexport (kopflos) fehlen die Ergebnisbilder, der Abschnitt sagt das. Der Vergleichsbericht (`report_compare`, Task_54) liefert genauso; Parameter `ids`, `reference`, `target` (Zeilenschlüssel wie `case_compare`), `direction` (min/max), Vorlage `short` = nur Übersicht.
- Meldungen des Servers stehen auf stderr (`[heat2d-mcp] …`), stdout gehört dem MCP-Protokoll.

Pflege: Bei Änderungen an Server, Brücke oder Einrichtung diese Datei sofort aktualisieren.
