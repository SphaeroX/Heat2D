// Web Worker der Sichtfaktoren und der Sonnen-Deposition (Task_16/17): rechnet `buildRadiationModel` und
// `sunDeposit` abseits des Haupt-Threads; das Modell bleibt für weitere Sonnenstände im Cache.
// Einstieg: `RadiationClient`.

import {
  handleRadiationRequest,
  type RadiationCache,
  type RadiationRequest,
  type RadiationResponse,
} from "./protocol";

const cache: RadiationCache = { key: "", model: null };
const scope = self as unknown as {
  postMessage(msg: RadiationResponse): void;
  onmessage: ((e: MessageEvent<RadiationRequest>) => void) | null;
};
scope.onmessage = (e) => scope.postMessage(handleRadiationRequest(cache, e.data));
