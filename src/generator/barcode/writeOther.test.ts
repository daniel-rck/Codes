import { describe, expect, it } from "vitest";
import { cleanWriterError, withViewBox } from "./writeOther.ts";

describe("cleanWriterError", () => {
  it("strips zint error codes and return values", () => {
    expect(cleanWriterError("Error 123: Input too long (retval: 5)")).toBe("Input too long");
  });
  it("translates check-digit errors", () => {
    expect(cleanWriterError("Error 275: Invalid check digit '2', expecting '1' (retval: 7)")).toBe(
      "Ungültige Prüfziffer „2“ — erwartet wird „1“.",
    );
  });
});

describe("withViewBox", () => {
  it("makes zint's fixed-size SVG scalable", () => {
    const zint = '<svg width="113" height="55" version="1.1"><rect width="113" height="55"/></svg>';
    expect(withViewBox(zint)).toBe(
      '<svg width="113" height="55" version="1.1" viewBox="0 0 113 55"><rect width="113" height="55"/></svg>',
    );
  });
  it("keeps an existing viewBox", () => {
    const svg = '<svg width="10" height="10" viewBox="0 0 5 5"></svg>';
    expect(withViewBox(svg)).toBe(svg);
  });
});
