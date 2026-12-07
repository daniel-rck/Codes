import { describe, expect, it } from "vitest";
import { analyzeLink } from "./linkSafety.ts";

describe("analyzeLink", () => {
  it("ignores non-web links", () => {
    expect(analyzeLink("mailto:a@b.de")).toBeNull();
    expect(analyzeLink("not a url")).toBeNull();
  });
  it("passes a normal https link without warnings", () => {
    const info = analyzeLink("https://shop.example.com/a?b=1");
    expect(info?.host).toBe("shop.example.com");
    expect(info?.warnings).toEqual([]);
  });
  it("flags http, IPs, ports and credentials", () => {
    expect(analyzeLink("http://example.com")?.warnings).toEqual(["insecure"]);
    expect(analyzeLink("https://192.168.0.1/login")?.warnings).toContain("ip-host");
    expect(analyzeLink("https://example.com:8443")?.warnings).toContain("unusual-port");
    const cred = analyzeLink("https://paypal.com@evil.example/x");
    expect(cred?.host).toBe("evil.example");
    expect(cred?.warnings).toContain("credentials");
  });
  it("flags punycode / lookalike hosts", () => {
    expect(analyzeLink("https://xn--pypal-4ve.com")?.warnings).toContain("punycode");
    expect(analyzeLink("https://pаypal.com")?.warnings).toContain("punycode");
  });
  it("flags URL shorteners", () => {
    expect(analyzeLink("https://bit.ly/abc")?.warnings).toContain("shortener");
    expect(analyzeLink("https://www.tinyurl.com/abc")?.warnings).toContain("shortener");
  });
});
