// Kleiner XML-Leser für SVG (Task_44): Elemente, Attribute, Text/CDATA; Kommentare und Verarbeitungsanweisungen
// werden übersprungen. Keine DTD-Teilmengen, keine Entitäten außer den fünf vordefinierten und Zeichenreferenzen
// (Schutz vor XXE und Entitäten-Expansion, docs/research/Task_44-svg-import.md, Abschnitt 7). Rein, ohne DOM.

import { SvgError } from "./svg-path";

export interface XmlElement {
  /** lokaler Name ohne Präfix (z. B. „path“ für „svg:path“) */
  name: string;
  /** Attribute mit vollem Namen (z. B. „xlink:href“, „inkscape:label“) */
  attrs: Record<string, string>;
  children: XmlElement[];
  /** zusammengefügter Text der direkten Kinder (für <style>) */
  text: string;
}

export interface XmlLimits {
  maxChars: number;
  maxElements: number;
  maxDepth: number;
}

export const XML_LIMITS: XmlLimits = { maxChars: 8_000_000, maxElements: 20_000, maxDepth: 64 };

const NAMED: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

/** Entitäten auflösen (nicht rekursiv); unbekannte Entität → SvgError. */
export function decodeEntities(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&([^;\s&]{1,16});?/g, (m, name: string) => {
    if (!m.endsWith(";")) throw new SvgError("XML: unvollständige Entität");
    if (name.startsWith("#x") || name.startsWith("#X")) {
      const c = Number.parseInt(name.slice(2), 16);
      if (!Number.isFinite(c) || c > 0x10ffff) throw new SvgError("XML: ungültige Zeichenreferenz");
      return String.fromCodePoint(c);
    }
    if (name.startsWith("#")) {
      const c = Number.parseInt(name.slice(1), 10);
      if (!Number.isFinite(c) || c > 0x10ffff) throw new SvgError("XML: ungültige Zeichenreferenz");
      return String.fromCodePoint(c);
    }
    const v = NAMED[name];
    if (v === undefined)
      throw new SvgError("XML: unbekannte Entität (DTD-Entitäten werden nicht unterstützt)");
    return v;
  });
}

const localName = (q: string) => {
  const k = q.indexOf(":");
  return k < 0 ? q : q.slice(k + 1);
};

/** Text → Wurzelelement. */
export function parseXml(src: string, limits: XmlLimits = XML_LIMITS): XmlElement {
  if (src.length > limits.maxChars) throw new SvgError("Datei zu groß");
  const n = src.length;
  let i = 0;
  let count = 0;
  const stack: XmlElement[] = [];
  let root: XmlElement | null = null;
  const fail = (msg: string): never => {
    throw new SvgError(`XML: ${msg} (Stelle ${i})`);
  };
  while (i < n) {
    const lt = src.indexOf("<", i);
    if (lt < 0) {
      const rest = src.slice(i);
      if (stack.length > 0) fail("Datei endet mitten im Element");
      if (rest.trim() !== "") fail("Text außerhalb des Wurzelelements");
      break;
    }
    if (lt > i) {
      const txt = src.slice(i, lt);
      const top = stack[stack.length - 1];
      if (top) top.text += decodeEntities(txt);
      else if (txt.trim() !== "") fail("Text außerhalb des Wurzelelements");
    }
    i = lt;
    if (src.startsWith("<!--", i)) {
      const e = src.indexOf("-->", i + 4);
      if (e < 0) fail("Kommentar nicht geschlossen");
      i = e + 3;
      continue;
    }
    if (src.startsWith("<![CDATA[", i)) {
      const e = src.indexOf("]]>", i + 9);
      if (e < 0) fail("CDATA nicht geschlossen");
      const top = stack[stack.length - 1];
      if (top) top.text += src.slice(i + 9, e);
      i = e + 3;
      continue;
    }
    if (src.startsWith("<?", i)) {
      const e = src.indexOf("?>", i + 2);
      if (e < 0) fail("Verarbeitungsanweisung nicht geschlossen");
      i = e + 2;
      continue;
    }
    if (src.startsWith("<!", i)) {
      // DOCTYPE ohne interne Teilmenge wird übersprungen (nie geladen); mit Teilmenge oder ENTITY: abweisen
      const e = src.indexOf(">", i);
      if (e < 0) fail("Deklaration nicht geschlossen");
      const decl = src.slice(i, e + 1);
      if (decl.includes("[") || /<!ENTITY/i.test(decl))
        throw new SvgError("DTD mit Entitäten wird aus Sicherheitsgründen nicht gelesen");
      if (!/^<!DOCTYPE/i.test(decl)) fail("unbekannte Deklaration");
      i = e + 1;
      continue;
    }
    if (src[i + 1] === "/") {
      const e = src.indexOf(">", i);
      if (e < 0) fail("Endtag nicht geschlossen");
      const name = localName(src.slice(i + 2, e).trim());
      const top = stack.pop();
      if (!top || top.name !== name) fail("Endtag passt nicht");
      i = e + 1;
      continue;
    }
    // Starttag
    i++;
    const nm = /^[A-Za-z_][\w.:-]*/.exec(src.slice(i, i + 256));
    if (!nm) fail("Elementname erwartet");
    const el: XmlElement = { name: localName((nm as RegExpExecArray)[0]), attrs: {}, children: [], text: "" };
    i += (nm as RegExpExecArray)[0].length;
    let selfClose = false;
    while (true) {
      while (i < n && /\s/.test(src[i] as string)) i++;
      if (i >= n) fail("Tag nicht geschlossen");
      if (src[i] === ">") {
        i++;
        break;
      }
      if (src[i] === "/" && src[i + 1] === ">") {
        i += 2;
        selfClose = true;
        break;
      }
      const an = /^[A-Za-z_][\w.:-]*/.exec(src.slice(i, i + 256));
      if (!an) fail("Attributname erwartet");
      i += (an as RegExpExecArray)[0].length;
      while (i < n && /\s/.test(src[i] as string)) i++;
      if (src[i] !== "=") fail("= erwartet");
      i++;
      while (i < n && /\s/.test(src[i] as string)) i++;
      const q = src[i];
      if (q !== '"' && q !== "'") fail("Attributwert in Anführungszeichen erwartet");
      const e = src.indexOf(q as string, i + 1);
      if (e < 0) fail("Attributwert nicht geschlossen");
      el.attrs[(an as RegExpExecArray)[0]] = decodeEntities(src.slice(i + 1, e));
      i = e + 1;
    }
    if (++count > limits.maxElements)
      throw new SvgError(`Zu viele Elemente (höchstens ${limits.maxElements})`);
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(el);
    else if (root) fail("mehr als ein Wurzelelement");
    else root = el;
    if (!selfClose) {
      stack.push(el);
      if (stack.length > limits.maxDepth)
        throw new SvgError(`Zu tief verschachtelt (höchstens ${limits.maxDepth} Ebenen)`);
    }
  }
  if (stack.length > 0) throw new SvgError("XML: Datei endet mitten im Element");
  if (!root) throw new SvgError("XML: kein Element gefunden");
  return root;
}
