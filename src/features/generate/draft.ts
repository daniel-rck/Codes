/**
 * Generator draft persistence: what the user typed and styled survives a page
 * reload, navigation and an app restart. Secrets (password fields, e.g. the
 * WiFi password) only go to sessionStorage, so they are kept across a reload
 * but dropped once the tab or app is closed.
 */
import type { CreatableBarcodeFormat } from "../../generator/barcode/writeOther.ts";
import { CONTENT_TYPES, type ContentTypeDef, type ContentValues } from "./generatorConfig.ts";
import { DEFAULT_STYLE, type GeneratorStyle } from "./StylePanel.tsx";

export type FormatSelection = { kind: "qr" } | { kind: "other"; format: CreatableBarcodeFormat };

export type GeneratorDraft = {
  selection: FormatSelection;
  contentTypeId: ContentTypeDef["id"];
  valuesByType: Partial<Record<ContentTypeDef["id"], ContentValues>>;
  otherText: string;
  style: GeneratorStyle;
};

const DRAFT_KEY = "codes:generator-draft";
const SECRETS_KEY = "codes:generator-secrets";

export const EMPTY_DRAFT: GeneratorDraft = {
  selection: { kind: "qr" },
  contentTypeId: "url",
  valuesByType: {},
  otherText: "",
  style: DEFAULT_STYLE,
};

function isSecret(typeId: string, key: string): boolean {
  const def = CONTENT_TYPES.find((c) => c.id === typeId);
  return def?.fields.some((f) => f.key === key && f.type === "password") ?? false;
}

/** Split values into what may be stored durably and what is session-only. */
function splitSecrets(valuesByType: GeneratorDraft["valuesByType"]) {
  const plain: GeneratorDraft["valuesByType"] = {};
  const secret: GeneratorDraft["valuesByType"] = {};
  for (const [typeId, values] of Object.entries(valuesByType)) {
    for (const [key, value] of Object.entries(values ?? {})) {
      const target = isSecret(typeId, key) ? secret : plain;
      const id = typeId as ContentTypeDef["id"];
      target[id] = { ...target[id], [key]: value };
    }
  }
  return { plain, secret };
}

function readJson(storage: Storage, key: string): unknown {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeValues(value: unknown): GeneratorDraft["valuesByType"] {
  if (!isRecord(value)) return {};
  const out: GeneratorDraft["valuesByType"] = {};
  for (const [typeId, values] of Object.entries(value)) {
    if (!CONTENT_TYPES.some((c) => c.id === typeId) || !isRecord(values)) continue;
    const clean: ContentValues = {};
    for (const [k, v] of Object.entries(values)) if (typeof v === "string") clean[k] = v;
    out[typeId as ContentTypeDef["id"]] = clean;
  }
  return out;
}

export function loadDraft(isValidFormat: (f: string) => boolean): GeneratorDraft {
  if (typeof localStorage === "undefined") return EMPTY_DRAFT;
  const stored = readJson(localStorage, DRAFT_KEY);
  if (!isRecord(stored)) return EMPTY_DRAFT;

  const sel = stored.selection;
  const selection: FormatSelection =
    isRecord(sel) &&
    sel.kind === "other" &&
    typeof sel.format === "string" &&
    isValidFormat(sel.format)
      ? { kind: "other", format: sel.format as CreatableBarcodeFormat }
      : { kind: "qr" };
  const contentTypeId = CONTENT_TYPES.some((c) => c.id === stored.contentTypeId)
    ? (stored.contentTypeId as ContentTypeDef["id"])
    : EMPTY_DRAFT.contentTypeId;

  const plain = sanitizeValues(stored.valuesByType);
  const secret =
    typeof sessionStorage === "undefined"
      ? {}
      : sanitizeValues(readJson(sessionStorage, SECRETS_KEY));
  const valuesByType: GeneratorDraft["valuesByType"] = { ...plain };
  for (const [typeId, values] of Object.entries(secret)) {
    const id = typeId as ContentTypeDef["id"];
    valuesByType[id] = { ...valuesByType[id], ...values };
  }

  return {
    selection,
    contentTypeId,
    valuesByType,
    otherText: typeof stored.otherText === "string" ? stored.otherText : "",
    style: isRecord(stored.style)
      ? ({ ...DEFAULT_STYLE, ...stored.style } as GeneratorStyle)
      : DEFAULT_STYLE,
  };
}

export function saveDraft(draft: GeneratorDraft): void {
  const { plain, secret } = splitSecrets(draft.valuesByType);
  const write = (storage: Storage, key: string, value: unknown) => {
    try {
      storage.setItem(key, JSON.stringify(value));
    } catch {
      // Quota exceeded (e.g. a large logo) or storage disabled.
      if (key === DRAFT_KEY && draft.style.logo) {
        // Retry without the logo rather than losing the whole draft.
        try {
          storage.setItem(
            key,
            JSON.stringify({ ...(value as object), style: { ...draft.style, logo: undefined } }),
          );
        } catch {
          // give up silently
        }
      }
    }
  };
  if (typeof localStorage !== "undefined")
    write(localStorage, DRAFT_KEY, { ...draft, valuesByType: plain });
  if (typeof sessionStorage !== "undefined") write(sessionStorage, SECRETS_KEY, secret);
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
    sessionStorage.removeItem(SECRETS_KEY);
  } catch {
    // storage disabled
  }
}
