// Browser-Öffner (Task_81, Node): öffnet eine http(s)-Adresse im Standardbrowser des Nutzers. Die URL geht als
// ein Argument ohne Shell an das Systemprogramm (Windows `rundll32 url.dll,FileProtocolHandler`, macOS `open`,
// sonst `xdg-open`) – kein Shell-Parsing von `&`, `#` usw.

import { spawn } from "node:child_process";

export interface OpenCommand {
  command: string;
  args: string[];
}

export function openCommand(url: string, platform: NodeJS.Platform | string = process.platform): OpenCommand {
  if (!/^https?:\/\//.test(url)) throw new Error(`nur http(s)-Adressen öffnen: ${url}`);
  if (platform === "win32") return { command: "rundll32", args: ["url.dll,FileProtocolHandler", url] };
  if (platform === "darwin") return { command: "open", args: [url] };
  return { command: "xdg-open", args: [url] };
}

/** Adresse im Standardbrowser öffnen (löst auf, sobald das Systemprogramm gestartet ist). */
export function openInBrowser(url: string): Promise<void> {
  const { command, args } = openCommand(url);
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}
