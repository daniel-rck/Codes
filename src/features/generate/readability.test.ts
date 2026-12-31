import { describe, expect, it } from "vitest";
import { matchesContent } from "./readability.ts";

describe("matchesContent", () => {
  it("requires an exact match for QR content", () => {
    expect(matchesContent("https://a.de", "https://a.de", true)).toBe(true);
    expect(matchesContent("https://a.de/", "https://a.de", true)).toBe(false);
    expect(matchesContent("A\r\nB", "A\nB", true)).toBe(true);
  });
  it("tolerates added check digits for linear formats", () => {
    expect(matchesContent("4006381333931", "400638133393", false)).toBe(true);
    expect(matchesContent("999", "123", false)).toBe(false);
  });
  it("accepts UPC-A read back as its EAN-13 equivalent", () => {
    expect(matchesContent("0036000291452", "03600029145", false)).toBe(true);
    expect(matchesContent("0036000291452", "036000291452", false)).toBe(true);
    expect(matchesContent("0036000291452", "03600029146", false)).toBe(false);
  });
});
