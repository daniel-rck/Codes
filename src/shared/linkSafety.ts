/**
 * Heuristics for scanned web links. QR codes hide their target until opened,
 * which makes them a popular phishing vector — show the real host up front and
 * flag the classic tricks. Purely local, no lookups.
 */

export type LinkWarning =
  | "insecure"
  | "ip-host"
  | "punycode"
  | "non-ascii"
  | "credentials"
  | "shortener"
  | "unusual-port";

export type LinkInfo = {
  /** Hostname as the browser will resolve it (punycode for IDNs). */
  host: string;
  protocol: "http" | "https";
  warnings: LinkWarning[];
};

export const LINK_WARNING_TEXT: Record<LinkWarning, string> = {
  insecure: "Unverschlüsselte Verbindung (http).",
  "ip-host": "Link zeigt auf eine IP-Adresse statt auf einen Domainnamen.",
  punycode: "Domain enthält internationale Zeichen (Punycode) — mögliche Verwechslungsgefahr.",
  "non-ascii": "Link enthält ungewöhnliche Zeichen, die echte Domains imitieren können.",
  credentials: "Link enthält „…@“ vor der Domain — der Teil davor ist nicht die echte Adresse.",
  shortener: "Kurz-URL — das eigentliche Ziel ist nicht sichtbar.",
  "unusual-port": "Link nutzt einen ungewöhnlichen Port.",
};

const SHORTENERS = new Set([
  "bit.ly",
  "t.co",
  "tinyurl.com",
  "goo.gl",
  "ow.ly",
  "is.gd",
  "buff.ly",
  "rebrand.ly",
  "cutt.ly",
  "shorturl.at",
  "rb.gy",
  "t.ly",
  "s.id",
  "tiny.cc",
  "qrco.de",
  "qr.link",
  "l.ead.me",
  "urlz.fr",
  "lnkd.in",
  "bl.ink",
  "short.io",
]);

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Analyse an http(s) link; returns null for anything else or unparsable input. */
export function analyzeLink(href: string): LinkInfo | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;

  const host = url.hostname.toLowerCase();
  const warnings: LinkWarning[] = [];
  if (url.protocol === "http:") warnings.push("insecure");
  if (IPV4.test(host) || host.startsWith("[")) warnings.push("ip-host");
  if (host.split(".").some((label) => label.startsWith("xn--"))) warnings.push("punycode");
  // URL() already punycodes the host; check the raw input for lookalikes too.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: matching any non-ASCII on purpose
  if (/[^\x00-\x7f]/.test(href) && !warnings.includes("punycode")) warnings.push("non-ascii");
  if (url.username || url.password) warnings.push("credentials");
  const bare = host.replace(/^www\./, "");
  if (SHORTENERS.has(bare)) warnings.push("shortener");
  if (url.port && url.port !== "80" && url.port !== "443") warnings.push("unusual-port");

  return { host, protocol: url.protocol === "https:" ? "https" : "http", warnings };
}

/**
 * Ask before opening a link that raised red flags. Returns true when the link
 * may be opened (no warnings, not a web link, or the user confirmed).
 */
export function confirmOpenLink(href: string): boolean {
  const info = analyzeLink(href);
  if (!info || info.warnings.length === 0) return true;
  const reasons = info.warnings.map((w) => `• ${LINK_WARNING_TEXT[w]}`).join("\n");
  return window.confirm(`Link zu „${info.host}“ wirklich öffnen?\n\n${reasons}`);
}
