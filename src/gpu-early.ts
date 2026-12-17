// Früher GPU-Start (Task_68): eigener Einstieg vor dem App-Chunk (index.html), fragt Adapter und Device an,
// während der App-Chunk lädt. Ohne Abhängigkeiten außer der Device-Anfrage, damit er winzig bleibt.
import { requestEarlyGpu } from "./sim/gpu/early";

requestEarlyGpu(globalThis.navigator, globalThis.location?.search ?? "");
