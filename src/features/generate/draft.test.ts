import { beforeEach, describe, expect, it } from "vitest";
import { clearDraft, EMPTY_DRAFT, loadDraft, saveDraft } from "./draft.ts";
import { DEFAULT_STYLE } from "./StylePanel.tsx";

const anyFormat = () => true;

describe("generator draft", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("returns the empty draft when nothing is stored", () => {
    expect(loadDraft(anyFormat)).toEqual(EMPTY_DRAFT);
  });

  it("round-trips inputs, selection and style", () => {
    saveDraft({
      selection: { kind: "other", format: "EAN13" },
      contentTypeId: "wifi",
      valuesByType: { wifi: { ssid: "Heim", password: "geheim" }, url: { url: "example.com" } },
      otherText: "123",
      style: { ...DEFAULT_STYLE, fg: "#ff0000" },
    });
    const draft = loadDraft(anyFormat);
    expect(draft.selection).toEqual({ kind: "other", format: "EAN13" });
    expect(draft.contentTypeId).toBe("wifi");
    expect(draft.valuesByType.wifi).toEqual({ ssid: "Heim", password: "geheim" });
    expect(draft.otherText).toBe("123");
    expect(draft.style.fg).toBe("#ff0000");
  });

  it("keeps passwords out of localStorage", () => {
    saveDraft({ ...EMPTY_DRAFT, valuesByType: { wifi: { ssid: "Heim", password: "geheim" } } });
    expect(JSON.stringify(localStorage)).not.toContain("geheim");
    sessionStorage.clear(); // tab closed
    expect(loadDraft(anyFormat).valuesByType.wifi).toEqual({ ssid: "Heim" });
  });

  it("ignores corrupt or unknown data", () => {
    localStorage.setItem("codes:generator-draft", "{nope");
    expect(loadDraft(anyFormat)).toEqual(EMPTY_DRAFT);
    localStorage.setItem(
      "codes:generator-draft",
      JSON.stringify({ selection: { kind: "other", format: "Bogus" }, contentTypeId: "x" }),
    );
    const draft = loadDraft((f) => f === "EAN13");
    expect(draft.selection).toEqual({ kind: "qr" });
    expect(draft.contentTypeId).toBe("url");
  });

  it("clears everything", () => {
    saveDraft({ ...EMPTY_DRAFT, otherText: "x" });
    clearDraft();
    expect(loadDraft(anyFormat)).toEqual(EMPTY_DRAFT);
  });
});
