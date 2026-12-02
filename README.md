# Heat2D

Interaktiver 2D-Sandkasten für Wärmeübertragung im Stil von Energy2D – im Browser, auf der GPU (WebGPU/WGSL), durchgängig in SI-Einheiten und mit Lösern, die gegen analytische Lösungen, einen f64-Referenzlöser und Normfälle (ISO 10211) geprüft sind.

**Stand: Meilenstein „Leitungs-MVP“ erreicht** (Wärmeleitung mit Editor, Materialbibliothek, Sensoren, Energiebilanz, Visualisierung, „stationär lösen“ und CPU-Modus ohne WebGPU). Strömung, Strahlung, Kommando-API, Teilen und Desktop-Paket folgen – Fahrplan in [`Roadmap/README.md`](Roadmap/README.md).

- **Kurzanleitung für Nutzer:** [`docs/user-guide.md`](docs/user-guide.md) – was das MVP kann und wo seine Grenzen liegen.
- Entwicklung: [`AGENTS.md`](AGENTS.md) (Regeln, Befehle) und [`docs/`](docs/) (Architektur, Tests, Design).

```bash
npm install
npm run dev      # http://localhost:5173  (CPU-Modus erzwingen: http://localhost:5173/?backend=cpu)
npm test         # Unit- und Browser-Tests
npm run build
```

Lizenz: MIT ([`LICENSE`](LICENSE)).
