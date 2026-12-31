/**
 * Readability check: decode the generated code with the app's own scanner.
 * Colours, gradients, logos and shapes can quietly break a code — this catches
 * it before it gets printed. Runs fully local in the shared decode worker.
 */
import { decodeImageFile } from "../../scanner/decodeImage.ts";
import { toPNGBlob } from "../../shared/export.ts";

export type Readability = "ok" | "mismatch" | "unreadable";

/** Raster size for the check: big enough for dense codes, cheap to decode. */
const CHECK_SIZE = 800;

/**
 * Compare decoded and expected content. Linear formats may add (EAN/UPC check
 * digit) or normalise digits, so a prefix match in either direction counts. The
 * scanner reports UPC-A as the EAN-13 it is equivalent to, with a leading zero.
 */
export function matchesContent(decoded: string, expected: string, exact: boolean): boolean {
  if (decoded === expected) return true;
  if (exact) return decoded.replace(/\r\n/g, "\n") === expected.replace(/\r\n/g, "\n");
  if (/^\d{11,12}$/.test(expected) && /^0\d{12}$/.test(decoded)) {
    return decoded.startsWith(`0${expected}`) || decoded.startsWith(expected);
  }
  return decoded.startsWith(expected) || expected.startsWith(decoded);
}

export async function checkReadability(
  svg: string,
  expected: string,
  exact: boolean,
): Promise<Readability> {
  const png = await toPNGBlob(svg, { size: CHECK_SIZE, background: "#ffffff" });
  const hits = await decodeImageFile(png);
  if (hits.length === 0) return "unreadable";
  return hits.some((h) => matchesContent(h.text, expected, exact)) ? "ok" : "mismatch";
}
