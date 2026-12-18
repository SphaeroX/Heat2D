# Task_81 – MCP-Server ohne Installation: Browser-Sicherheit, Kopplung, Verteilung

Stand: 2026-12-18. Research vorab zu [Task_81](../../Roadmap/Archiv/Task_81.md) (Opus-Subagent, eigene Websuche). Ziel: Ein KI-Assistent startet `heat2d-mcp` ohne geklontes Repo, öffnet Heat2D im Browser des Nutzers, koppelt sich automatisch und steuert die App live – Vorbild ScanRuler.

## 1. Vorbild ScanRuler (beobachtet)

`scanruler_status` (scanruler-mcp 0.6.4, auf dem Rechner des Nutzers) meldet ohne Verbindung `howToConnect`: „ScanRuler – https://scanruler.com/ – in Chrome, Edge oder Firefox öffnen und einmal den Kopplungslink `https://scanruler.com/#agent=<port>:<token>` öffnen – oder in den Einstellungen Port und Token eintragen. Beim ersten Mal warnt ScanRuler … und verbindet erst nach Bestätigung.“ Also: gehostete HTTPS-Seite → `ws://127.0.0.1:<port>`, Kopplung über **Port + Token im URL-Fragment**, Zustimmung in der App, Safari nicht genannt. Werkzeuge `status`/`open`/`wait`, Server-Anweisungen „zuerst status, sonst open, dann wait“.

## 2. Browser-Sicherheit: HTTPS-Seite → `ws://127.0.0.1`

| Browser | Verhalten (Dezember 2026) | Quelle |
|---|---|---|
| **Chrome ≥ 147** (April 2026, Desktop und Android) | Local Network Access (LNA) gilt auch für WebSockets: eine öffentliche Seite (z. B. `https://sphaerox.github.io`) braucht für `ws://127.0.0.1`/`localhost`/`[::1]` die Berechtigung **`loopback-network`** → Berechtigungsabfrage des Browsers (Erlauben/Blockieren, je Website gespeichert). `ws://` zu Loopback ist dabei **von der Mixed-Content-Sperre ausgenommen**. Abfrage über `navigator.permissions.query({ name: "loopback-network" })`; bei `prompt` die Verbindung aus einer Nutzergeste (Klick) starten; bei `denied` Hinweis, wie man es in den Website-Einstellungen wieder erlaubt. Unsichere `http://`-Seiten (öffentlich) werden automatisch abgelehnt. Seiten **von localhost selbst** sind nicht betroffen. Unternehmensrichtlinien `LocalNetworkAccessAllowedForUrls` u. a. | [Chrome-Leitfaden LNA](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access), [Intent to Ship WebSockets (M147)](https://groups.google.com/a/chromium.org/g/Blink-dev/c/O6GMKt44Ups), [Chrome-Blog LNA (fetch, Chrome 142)](https://developer.chrome.com/blog/local-network-access), [QZ Tray: LNA](https://qz.io/docs/lna) |
| **Edge** (Chromium) | folgt Chromium (gleiche Abfrage); keine eigene Ankündigung gefunden. | [QZ Tray: LNA](https://qz.io/docs/lna) |
| **Firefox ≥ 151** (gestaffelt) | eigene LNA-Abfrage an der Adressleiste (Einstellung `network.lna.enabled`, Standard an; Richtlinie `LocalNetworkAccess`); offene Fehler, bei denen vor der Abfrage blockiert wird (`*.local`). Loopback-WebSockets von HTTPS-Seiten waren in Firefox schon vorher kein Mixed Content. | [Mozilla-Hilfe](https://support.mozilla.org/en-US/kb/control-personal-device-local-network-permissions-firefox), [Firefox-Richtlinie](https://firefox-admin-docs.mozilla.org/reference/policies/localnetworkaccess/), [Bug 2081728](https://bugzilla.mozilla.org/show_bug.cgi?id=2081728) |
| **Safari** | keine LNA-Ankündigung; WebKit behandelt `ws://127.0.0.1` von HTTPS-Seiten je nach Version als **Mixed Content und blockiert** („not allowed to run insecure content from ws://127.0.0.1“; Rückschritt in Safari 18). Nicht verlässlich. | [WebKit Bug 171934](https://bugs.webkit.org/show_bug.cgi?id=171934), [WebKit Bug 281149](https://bugs.webkit.org/show_bug.cgi?id=281149) |
| **Tauri 2 (WebView2)** | Desktop-App lädt von `http(s)://tauri.localhost` bzw. `tauri://localhost` – bereits erlaubte Origins (Task_19); kein öffentlicher Ursprung, keine LNA-Abfrage zu erwarten. | Task_19, `src/mcp/bridge.ts` |

**Folgerung:** Der Weg „Pages-App + `ws://127.0.0.1`“ funktioniert in Chrome/Edge/Firefox, kostet aber **eine zusätzliche Browser-Abfrage** (einmal je Website) und versagt in Safari. Seiten, die **selbst von `http://127.0.0.1:<port>`** kommen, sind gleich-ursprünglich zum Server: keine LNA-Abfrage, kein Mixed Content, `127.0.0.1` ist ein sicherer Kontext (WebGPU, Service Worker, Cache Storage verfügbar) – in allen Browsern.

### Alternativen

- **(A) Server liefert die App selbst aus** `http://127.0.0.1:<port>/` (gebaute Dateien im npm-Paket, HTTP und WebSocket auf demselben Port). Vorteile: keine Browser-Abfrage, auch Safari, offline, und **App-Version = Werkzeugkatalog des Servers** (die Werkzeuge entstehen aus `src/api/catalog.ts` derselben Version – keine Abweichung zwischen veröffentlichter App und Server). Nachteile: Paket ≈ 19 MB entpackt (davon 15 MB `onnxruntime-web`-WASM für die KI-Kontur), Einstellungen im Browser getrennt von der Pages-App (anderer Ursprung), Port fest halten für stabilen Ursprung.
- **(B) Pages-App + Loopback-WebSocket** (ScanRuler-Weg): kleinstes Paket, immer die neueste App; Browser-Abfrage in Chrome ≥ 147/Firefox ≥ 151, Safari nicht.
- **(C) WebRTC/Relay:** braucht einen Signalisierungs- bzw. Relay-Server im Netz → verworfen (kein eigener Server, Daten verließen den Rechner).
- **wss:// mit lokalem Zertifikat:** braucht eine eigene vertrauenswürdige CA auf dem Rechner → verworfen (Installation).

**Empfehlung (umgesetzt):** **(A) als Standard**, **(B) als Option** (`heat2d_open { app: "pages" }` bzw. `HEAT2D_MCP_APP=pages`). Die Pages-Origin `https://sphaerox.github.io` ist dafür standardmäßig erlaubt, aber **nur mit gültigem Kopplungs-Token**. Begründung: Der Auftrag lautet „App nicht extra installieren“ – beide Wege erfüllen das; (A) hat keine Browser-Abfrage, keine Browser-Ausnahme und keinen Versionsversatz und wird deshalb Standard. Die Verbindung aus der App heraus startet in beiden Fällen erst nach dem Klick „Erlauben“ – damit ist auch die von Chrome empfohlene Nutzergeste für die LNA-Abfrage gegeben.

## 3. Kopplung

- **Link:** `<app>#mcp=<port>:<token>`; das Fragment geht nie an den Webserver (GitHub sieht den Token nicht), bleibt aber im Browserverlauf → die App entfernt es sofort nach dem Lesen (`history.replaceState`), andere Fragment-Teile (z. B. Teilen-Link `s=`) bleiben.
- **Token:** 24 Zufallsbytes, Base64url (32 Zeichen, 192 bit), je `heat2d_open` neu; **gültig 10 min** (Kopplungsfenster, mehrfach nutzbar innerhalb der Frist, z. B. Neuladen des Tabs); Vergleich zeitkonstant (`timingSafeEqual`). Eine bestehende Verbindung bleibt nach Fristablauf bestehen.
- **Herkunftsprüfung:** wie Task_19 (Loopback-Adressen, Tauri, `HEAT2D_MCP_ORIGINS`) plus `https://sphaerox.github.io` – diese nur mit gültigem Token. Ein falscher oder abgelaufener Token wird immer abgelehnt (auch von lokalen Ursprüngen). Die HTTP-Auslieferung prüft zusätzlich den `Host`-Kopf (nur `127.0.0.1`/`localhost`/`[::1]`) gegen DNS-Rebinding.
- **Zustimmung in der App:** Hinweis „KI-Assistent möchte Heat2D steuern“ mit **Erlauben**, **Immer erlauben** (merkt den Server-Port in der Browser-Einstellung `heat2d.mcp.trusted`; nächste Kopplung über diesen Port ohne Nachfrage) und **Ablehnen**. Ohne Klick keine Verbindung.
- **Missbrauch:** (1) Fremde Webseite kennt den Port: Origin nicht erlaubt → Handschlag abgewiesen; selbst eine erlaubte Origin bräuchte den Token. (2) Fremde Seite verlinkt die Pages-App mit erfundenem `#mcp=`-Fragment: die App fragt nach Zustimmung, der Server lehnt den falschen Token ab. (3) Anderer lokaler Prozess: hat ohnehin Nutzerrechte – außerhalb des Bedrohungsmodells. (4) Token im Verlauf: Fragment wird sofort entfernt, Frist 10 min.

## 4. Verteilung ohne Klonen

| Weg | Bewertung |
|---|---|
| **`npx -y heat2d-mcp`** (npm-Paket mit `bin`) | Ein Befehl in jedem MCP-Client (`claude mcp add heat2d -- npx -y heat2d-mcp`; Claude Desktop: `"command": "npx", "args": ["-y", "heat2d-mcp"]`). Voraussetzung Node ≥ 24. Server als **eine gebündelte Datei ohne Laufzeit-Abhängigkeiten** (SDK und `ws` eingebunden), dazu die gebaute App (`app/`). **Empfohlen.** Name `heat2d-mcp` am 2026-12-18 auf npm frei (`npm view heat2d-mcp` → 404). |
| Claude-Desktop-Erweiterung (`.mcpb`, früher `.dxt`) | Ein-Klick-Installation in Claude Desktop, bringt Node mit; nur Claude Desktop, eigenes Manifest und Signierung. Optional später aus demselben Paketinhalt; in Task_81 nicht gebaut. |

Veröffentlichen ist eine nach außen wirkende Aktion und bleibt der Freigabe des Nutzers vorbehalten (Schritte in [`docs/mcp.md`](../mcp.md)).

## 5. Testorakel

- Token: Länge/Alphabet, Frist (gefälschte Uhr), unbekannt/abgelaufen/gültig; Pages-Origin ohne Token abgelehnt.
- `heat2d_status` ohne Verbindung → `connected: false`, `howToConnect` mit Link; `heat2d_open` → Browser-Öffner (Attrappe) mit `…#mcp=<port>:<token>`, löst bei Verbindung auf bzw. meldet Zeitlimit.
- App: Fragment gelesen und entfernt, ohne Klick keine Verbindung.
- E2E: Server im Testprozess, Kopplungslink in Playwright öffnen, „Erlauben“, `shape_add` → Form erscheint.
- Paketprobe: `npm pack` in einem leeren Ordner, `npx` aus dem Tarball, MCP-Handschlag über stdio.
