# KI-Verbindung (MCP)

> Wann lesen: bevor du Heat2D mit einem KI-Assistenten (Claude Desktop, Claude Code oder einem anderen MCP-Client) verbindest oder den MCP-Server, die Brücke zur App, die Kopplung oder das npm-Paket änderst.

Heat2D stellt seine Kommando-API ([`api.md`](api.md)) als MCP-Server bereit. Ein Assistent kann damit Szenen bauen, die Simulation starten, auf eine simulierte Zeit oder den stationären Zustand warten, Sensoren und Kennzahlen lesen und ein Bild des Felds anfordern. Die Änderungen erscheinen live im Editor und lassen sich rückgängig machen.

## Aufbau

```
MCP-Client (Claude) ──stdio──▶ heat2d-mcp (Node) ──HTTP + WebSocket 127.0.0.1:47821──▶ Heat2D im Browser bzw. Desktop
```

- Der Server ist ein lokaler Node-Prozess; er lauscht nur auf `127.0.0.1`. Auf demselben Port liefert er – falls gebündelt – die gebaute App aus (`http://127.0.0.1:47821/`) und nimmt die WebSocket-Verbindung der App an.
- Verbindungen nimmt er nur von lokalen App-Adressen (localhost, 127.0.0.1, Tauri), von der veröffentlichten Web-App `https://sphaerox.github.io` **nur mit gültigem Kopplungs-Token** und von Adressen aus `HEAT2D_MCP_ORIGINS` an.
- Die App verbindet sich erst nach deiner Zustimmung (Hinweis „KI-Assistent möchte Heat2D steuern“ bzw. **Datei → KI-Verbindung (MCP) → „Verbinden und erlauben“**). Bis dahin lehnt der Server jeden Kommando-Aufruf mit einem Hinweis ab. **Trennen** beendet den Zugriff sofort; die Statusleiste zeigt „MCP“, solange die Verbindung besteht.
- Werkzeuge: drei Sitzungswerkzeuge (`heat2d_status`, `heat2d_open`, `heat2d_wait`) und die Kommandos 1:1 aus dem Katalog (`gruppe.name` → `gruppe_name`, z. B. `shape_add`, `sim_runFor`, `sensors_read`, `view_image`).

## Anleitungen für das Modell (Task_86)

Der Server liefert dem Modell nicht nur Werkzeuge, sondern auch das Vorgehen – gestaffelt, damit nur im Kontext landet, was die Aufgabe braucht (Vorbild ScanRuler):

| Schicht | Wo | Inhalt |
|---|---|---|
| 1 | Server-Anweisungen (`instructions`, beim Verbinden) | Was Heat2D ist, `heat2d_status` → `heat2d_open`, Verweis auf `guide_read` |
| 2 | Beschreibung des Werkzeugs `guide_read` | Liste der Anleitungen mit Anlass |
| 3 | `guide_read` ohne `topic` | Übersicht: Abschnitte je Anleitung, ungefähre Kosten in Token, Zeitpunkt für spätere Abschnitte |
| 4 | `guide_read { topic }` bzw. `{ topic, section }` | ganze Anleitung als Markdown; Abschnitte für später nennt `later` und werden einzeln gelesen |

- **Anleitungen:** `simulate` (immer zuerst), `flow` (Strömung, Strahlung, Sonne, Feuchte), `drawing` (Formen, Import), `compare` (Varianten, Optimierung, Berichte), `reference` (JSON-Formen, Antwortgrößen, Fehler; nur abschnittsweise).
- **Ohne App:** `guide_read` beantwortet der Server selbst, auch vor dem Koppeln; der Text passt damit immer zu seiner Werkzeugliste. `heat2d_status`, `heat2d_open` und `heat2d_wait` nennen im Feld `guide` die Anleitungen, bis eine gelesen wurde.
- **Pflege:** Texte in `src/api/guides/*.md`, Verzeichnis `GUIDES` in `src/api/guides.ts`. Ein `##`-Abschnitt mit `<!-- read when: Zeitpunkt -->` als erster Zeile wird erst zu diesem Zeitpunkt gelesen. Blöcke mit der Angabe `calls` (ein Aufruf je Zeile, `werkzeug {JSON}`) führt der Test auf der kopflosen App aus, `calls app` (braucht WebGPU oder Browser) prüft er nur gegen das Schema: `npx vitest run tests/unit/api/guides-content.test.ts`. Ändert sich ein Kommando, ein Standardwert oder eine Grenze, die passende Anleitung im selben Schritt anpassen.

## Einrichten ohne Installation (empfohlen, Task_81)

Voraussetzung: Node.js ≥ 24. Kein Klonen, kein Build.

**Claude Code**

```bash
claude mcp add heat2d -- npx -y heat2d-mcp
```

**Claude Desktop** (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "heat2d": { "command": "npx", "args": ["-y", "heat2d-mcp"] }
  }
}
```

> **Stand:** Das Paket `heat2d-mcp` ist vorbereitet, aber **noch nicht auf npm veröffentlicht** (Freigabe des Nutzers offen, siehe „Veröffentlichen“). Bis dahin funktioniert derselbe Weg mit einem lokal gebauten Tarball: `npm run build:mcp-package`, `cd mcp-package && npm pack`, dann im MCP-Client `npx -y --package=<Pfad>/heat2d-mcp-<version>.tgz heat2d-mcp`.

**Ablauf:**

1. Der Assistent ruft `heat2d_status` auf. Ist keine App verbunden, ruft er `heat2d_open` auf.
2. `heat2d_open` öffnet Heat2D im **Standardbrowser** mit einem Kopplungslink `…#mcp=<port>:<token>` (Token 32 Zeichen, 10 min gültig) und wartet (Standard 45 s, `timeoutS` bis 600).
   - **`app: "local"` (Standard):** die vom Server selbst ausgelieferte App `http://127.0.0.1:<port>/` (im Paket enthalten, gleiche Version wie der Werkzeugkatalog). Keine Browser-Rückfrage, funktioniert in allen Browsern und offline.
   - **`app: "pages"`:** die veröffentlichte Web-App <https://sphaerox.github.io/Heat2D/>. Chrome/Edge ab 147 und Firefox ab 151 fragen dann einmal je Website nach **Zugriff auf Geräte im lokalen Netzwerk** („Local Network Access“) – „Zulassen“ wählen. Safari blockiert `ws://127.0.0.1` von HTTPS-Seiten (nicht unterstützt). Begründung und Quellen: [`research/Task_81-mcp-browser.md`](research/Task_81-mcp-browser.md).
3. Heat2D zeigt **„KI-Assistent möchte Heat2D steuern“** mit **Erlauben**, **Immer erlauben** (merkt den Server-Port im Browser, nächste Kopplung über diesen Port ohne Nachfrage) und **Ablehnen**. Der Token wird sofort aus der Adresse entfernt.
4. Nach „Erlauben“ meldet `heat2d_open` bzw. `heat2d_wait` `connected: true` mit App-Version und Ursprung; der Assistent arbeitet mit den Katalog-Werkzeugen.
5. Bleibt die Verbindung aus, gibt der Assistent `howToConnect` weiter (enthält einen frischen Kopplungslink) und ruft `heat2d_wait` auf.

**Sitzungswerkzeuge:**

| Werkzeug | Zweck | Antwort |
|---|---|---|
| `heat2d_status` | verbunden? | `connected`, `server` (Name, Version, Port), `app` (`origin`, `version`), `pending` (laufende Aufrufe), `localApp`; ohne Verbindung `howToConnect` mit Kopplungslink |
| `heat2d_open` | App im Browser öffnen und koppeln | wie Status, dazu `opened` (`local`/`pages`/`custom`); ohne Verbindung im Zeitlimit `link`; bei bestehender Verbindung `alreadyConnected` (nichts geöffnet) |
| `heat2d_wait` | auf Verbindung warten, danach bis laufende Aufrufe fertig sind | wie Status |

**Umgebungsvariablen:**

| Variable | Bedeutung |
|---|---|
| `HEAT2D_MCP_PORT` | Port für App und Brücke (Standard 47821; belegt → freier Port, der Kopplungslink trägt ihn). Fester Port = fester Ursprung der lokalen App (Browser-Einstellungen bleiben erhalten). |
| `HEAT2D_MCP_APP` | `local` (Standard), `pages` oder eigene http(s)-Adresse eines Heat2D-Builds (z. B. `http://localhost:5173/` für den Entwicklungsserver) |
| `HEAT2D_MCP_APP_DIR` | Ordner einer gebauten App statt der gebündelten |
| `HEAT2D_MCP_NO_BROWSER` | `1`: `heat2d_open` öffnet keinen Browser, sondern meldet nur den Kopplungslink (entfernte Rechner, Tests) |
| `HEAT2D_MCP_ORIGINS` | zusätzliche erlaubte App-Ursprünge (kommagetrennt, ohne Token) |

## Einrichten aus dem Repository (Entwicklung)

1. Abhängigkeiten installieren und den Server bauen (Node ≥ 24):

   ```bash
   npm install
   npm run build            # App nach dist/ (wird vom Server lokal ausgeliefert, falls vorhanden)
   npm run build:mcp        # erzeugt dist-mcp/main.js
   ```

2. Im MCP-Client eintragen – Pfad zum Repository anpassen:

   ```bash
   claude mcp add heat2d -- node /pfad/zu/Heat2D/dist-mcp/main.js
   ```

   bzw. in `claude_desktop_config.json` `"command": "node", "args": ["C:\\pfad\\zu\\Heat2D\\dist-mcp\\main.js"]`.

3. Wie oben über `heat2d_open` koppeln – oder von Hand: Heat2D öffnen (`npm run dev` bzw. Desktop-App), **Datei → KI-Verbindung (MCP) …**, Port prüfen (Standard 47821), **„Verbinden und erlauben“**.
4. Im Assistenten z. B.: „Baue in Heat2D einen Kupferblock mit 30 W/m Heizleistung und daneben einen Stahlzylinder, setze ein Thermometer in den Stahl, rechne 10 Minuten und sag mir die Temperatur.“

## npm-Paket `heat2d-mcp` (vorbereitet)

- Vorlage und englische README unter `mcp-package/` (versioniert), gebaut mit `npm run build:mcp-package` (`scripts/build-mcp-package.mjs`): `dist/main.js` = Server als **eine gebündelte Datei ohne Laufzeit-Abhängigkeiten** (MCP-SDK und `ws` eingebunden, Shebang, dynamische Teile unter `dist/assets/`), `app/` = gebaute App mit Basis „/“, `LICENSE`, `THIRD_PARTY_LICENSES.md`, `package.json` mit der Version der App. Unversionierte lokale Ordner `public/_tmp*` werden nicht ausgeliefert.
- Größe (1.7.0): Tarball ≈ 5,8 MB, entpackt ≈ 21 MB (davon ≈ 15 MB `onnxruntime-web`-WASM der KI-Kontur, Task_78), 68 Dateien.
- Lokale Probe ohne Veröffentlichung: `cd mcp-package && npm pack --pack-destination <leerer Ordner>`, dort `npx -y --package=./heat2d-mcp-<version>.tgz heat2d-mcp` (Achtung: `npx -y <pfad>.tgz` ohne `--package` startet nichts).

### Veröffentlichen (nur nach Freigabe des Nutzers)

Offen: Freigabe, Paketname (Vorschlag **`heat2d-mcp`**, am 2026-12-18 auf npm frei) und npm-Konto. Schritte für den Nutzer:

1. `npm login` (eigenes npm-Konto, 2FA empfohlen).
2. `npm run licenses` (falls Abhängigkeiten geändert), `npm run build:mcp-package`.
3. Prüfen: `cd mcp-package && npm pack --dry-run` (Dateiliste, Version = App-Version).
4. `npm publish` im Ordner `mcp-package/` (bei Erstveröffentlichung ggf. `--access public`; optional `--provenance` aus GitHub Actions).
5. Bei jeder neuen App-Version: Version in der Haupt-`package.json` erhöhen, Schritte 2–4 wiederholen (die Pages-App und das Paket sollten dieselbe Version tragen).

Optional später: Claude-Desktop-Erweiterung (`.mcpb`) aus demselben Paketinhalt (Ein-Klick-Installation, bringt Node mit) – in Task_81 nicht gebaut.

## Hinweise

- **Sicherheit:** nur Loopback; Kopplungs-Token (192 bit, 10 min, zeitkonstanter Vergleich) für die Pages-App, ein falscher oder abgelaufener Token wird immer abgelehnt; die HTTP-Auslieferung antwortet nur auf `Host` 127.0.0.1/localhost/[::1] (DNS-Rebinding) und nur mit Dateien aus dem App-Ordner. Ohne Klick in der App keine Verbindung.
- **Port belegt:** Der Server weicht auf einen freien Port aus (Meldung auf stderr); der Kopplungslink trägt den Port. Für die manuelle Verbindung `HEAT2D_MCP_PORT` und den Port im Dialog gleich setzen.
- **Verbindung fehlgeschlagen** (Hinweis in der App): Server beendet, Link älter als 10 min (neu mit `heat2d_open`) oder Browser-Abfrage „lokales Netzwerk“ abgelehnt (Website-Einstellungen → wieder erlauben).
- **Warten:** `sim_runFor` (simulierte Dauer, antwortet beim Anhalten genau an der Zielzeit) bzw. `sim_solveSteady`. Antwortet die App länger als 10 min nicht, bricht der Server den Aufruf ab.
- **CPU-Modus** (ohne WebGPU): Gitter höchstens 256 Zellen je Seite, geladene Szenen werden auf 128 heruntergerechnet, keine Strömung.
- **Desktop-App:** gleiche Einrichtung – der Server ist ein eigener Node-Prozess, die Desktop-App verbindet sich über **Datei → KI-Verbindung (MCP)** (Tauri-Ursprünge sind erlaubt).
- **Mehrere Tabs:** Es gibt eine App-Verbindung; ein neu verbundener Tab ersetzt den alten. Mehrere MCP-Clients gleichzeitig: jeder Server nimmt einen eigenen Port.
- **Berichte** (`report_create`, Task_29): `json` liefert das Berichtsmodell, `markdown` zusätzlich den Text von `bericht.md` als Textblock; PDF, HTML und das Markdown-ZIP kommen als eingebettete MCP-Ressource (`{type: "resource", resource: {uri: "heat2d://report/<datei>", mimeType, blob}}`) plus JSON-Block mit Dateiname und Größe – nie als Base64-Text im Kontext. Der Server schreibt keine Dateien auf einen vom Modell genannten Pfad; `download: true` lädt die Datei stattdessen in der App herunter. Ob ein Client die Ressource ablegen kann, hängt vom Client ab. Ohne Bildexport (kopflos) fehlen die Ergebnisbilder, der Abschnitt sagt das. Der Vergleichsbericht (`report_compare`, Task_54) liefert genauso; Parameter `ids`, `reference`, `target` (Zeilenschlüssel wie `case_compare`), `direction` (min/max), Vorlage `short` = nur Übersicht.
- Meldungen des Servers stehen auf stderr (`[heat2d-mcp] …`), stdout gehört dem MCP-Protokoll.

Pflege: Bei Änderungen an Server, Brücke, Kopplung, Anleitungen, Paket oder Einrichtung diese Datei sofort aktualisieren.
