// Kodierhilfen der Berichtsformate (Task_29): Base64 ohne Buffer (Browser und Node), HTML-Maskierung.

export function base64(bytes: Uint8Array): string {
  let s = "";
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode(...bytes.subarray(i, i + CH));
  return btoa(s);
}

export const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);

export const htmlEscape = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
  );

/** nur http(s)-Links sind im Bericht anklickbar */
export const isWebUrl = (u: string | undefined): u is string => !!u && /^https?:\/\//i.test(u);
