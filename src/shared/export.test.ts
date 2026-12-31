import { describe, expect, it } from "vitest";
import { rasterSize } from "./export.ts";

describe("rasterSize", () => {
  it("keeps the proportions of a linear code", () => {
    expect(rasterSize('<svg width="113" height="55" version="1.1">', 1024)).toEqual({
      width: 1024,
      height: 498,
    });
  });
  it("keeps the proportions of a framed QR code", () => {
    expect(rasterSize('<svg viewBox="0 0 100 125">', 1000)).toEqual({ width: 800, height: 1000 });
  });
  it("falls back to a square without dimensions", () => {
    expect(rasterSize("<svg>", 500)).toEqual({ width: 500, height: 500 });
  });
});
