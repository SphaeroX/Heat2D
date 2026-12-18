// Lokale Auslieferung der gebauten App durch den MCP-Server (Task_81, Node): gleicher Port wie die WebSocket-Brücke,
// nur GET/HEAD, nur Host 127.0.0.1/localhost/[::1] (gegen DNS-Rebinding), nur Dateien innerhalb des App-Ordners.
// Seiten von http://127.0.0.1 sind ein sicherer Kontext (WebGPU, Service Worker) und brauchen keine
// Local-Network-Access-Abfrage des Browsers (docs/research/Task_81-mcp-browser.md).

import { createReadStream, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, resolve, sep } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

const LOOPBACK_HOST = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;

function fileOf(root: string, path: string): string | null {
  const f = resolve(join(root, path));
  if (f !== root && !f.startsWith(root + sep)) return null;
  try {
    return statSync(f).isFile() ? f : null;
  } catch {
    return null;
  }
}

export function createStaticHandler(
  appDir: string | null,
): (req: IncomingMessage, res: ServerResponse) => void {
  const root = appDir ? resolve(appDir) : null;
  return (req, res) => {
    const end = (status: number, text: string) => {
      res.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
      res.end(text);
    };
    if (!LOOPBACK_HOST.test(req.headers.host ?? "")) return end(403, "forbidden host");
    if (req.method !== "GET" && req.method !== "HEAD") return end(405, "method not allowed");
    if (!root) return end(404, "Heat2D app not bundled with this server");
    let path: string;
    try {
      path = decodeURIComponent(new URL(req.url ?? "/", "http://127.0.0.1").pathname);
    } catch {
      return end(400, "bad request");
    }
    if (path.includes("\0")) return end(400, "bad request");
    let file = fileOf(root, path.endsWith("/") ? `${path}index.html` : path);
    // Navigation ohne Dateiendung → App-Einstieg (wie navigateFallback des Service Workers)
    if (!file && extname(path) === "") file = fileOf(root, "index.html");
    if (!file) return end(404, "not found");
    const type = TYPES[extname(file).toLowerCase()] ?? "application/octet-stream";
    res.writeHead(200, {
      "content-type": type,
      "cache-control":
        type.startsWith("text/html") || file.endsWith("sw.js") ? "no-cache" : "public, max-age=3600",
      "x-content-type-options": "nosniff",
    });
    if (req.method === "HEAD") return res.end();
    createReadStream(file).pipe(res);
  };
}
