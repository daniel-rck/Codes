import { Bookmark, Check, Download, RotateCcw, ShieldAlert, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chip, Field, Input, Select, Textarea } from "../../components/form.tsx";
import { addGenerated } from "../../db/history.ts";
import {
  type CreatableBarcodeFormat,
  FORMAT_INPUT_HINTS,
  formatLabel,
  writeOther,
} from "../../generator/barcode/writeOther.ts";
import { qrMatrix } from "../../generator/qr/matrix.ts";
import { renderQrSvg } from "../../generator/qr/renderQr.ts";
import { Button, PageHeader, Spinner } from "../../lib/ui/index.ts";
import {
  downloadBlob,
  PRINT_HINTS,
  toPDFBlob,
  toPNGBlob,
  toSVGString,
} from "../../shared/export.ts";
import { clearDraft, EMPTY_DRAFT, type FormatSelection, loadDraft, saveDraft } from "./draft.ts";
import { CONTENT_TYPES, type ContentTypeDef } from "./generatorConfig.ts";
import { checkReadability, type Readability } from "./readability.ts";
import { StylePanel } from "./StylePanel.tsx";

const OTHER_FORMAT_CHIPS: CreatableBarcodeFormat[] = [
  "Code128",
  "EAN13",
  "EAN8",
  "UPCA",
  "Code39",
  "ITF",
  "PDF417",
  "DataMatrix",
  "Aztec",
];

const isCreatableFormat = (f: string): boolean => (OTHER_FORMAT_CHIPS as string[]).includes(f);

/** How long input must settle before the readability check runs. */
const READABILITY_DEBOUNCE_MS = 500;

export function GeneratePage() {
  // Restored from the last visit so a reload or tab switch doesn't lose work.
  const [initial] = useState(() => loadDraft(isCreatableFormat));
  const [selection, setSelection] = useState<FormatSelection>(initial.selection);
  const [contentTypeId, setContentTypeId] = useState(initial.contentTypeId);
  // Inputs are kept per content type so switching chips doesn't wipe them.
  const [valuesByType, setValuesByType] = useState(initial.valuesByType);
  const [otherText, setOtherText] = useState(initial.otherText);
  const [style, setStyle] = useState(initial.style);

  useEffect(() => {
    saveDraft({ selection, contentTypeId, valuesByType, otherText, style });
  }, [selection, contentTypeId, valuesByType, otherText, style]);

  const resetDraft = useCallback(() => {
    clearDraft();
    setSelection(EMPTY_DRAFT.selection);
    setContentTypeId(EMPTY_DRAFT.contentTypeId);
    setValuesByType(EMPTY_DRAFT.valuesByType);
    setOtherText(EMPTY_DRAFT.otherText);
    setStyle(EMPTY_DRAFT.style);
  }, []);

  const [otherSvg, setOtherSvg] = useState<string | null>(null);
  const [otherError, setOtherError] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const contentType = useMemo(
    () => CONTENT_TYPES.find((c) => c.id === contentTypeId) ?? (CONTENT_TYPES[0] as ContentTypeDef),
    [contentTypeId],
  );
  const values = useMemo(() => valuesByType[contentTypeId] ?? {}, [valuesByType, contentTypeId]);
  const setField = useCallback(
    (key: string, value: string) =>
      setValuesByType((all) => ({
        ...all,
        [contentTypeId]: { ...all[contentTypeId], [key]: value },
      })),
    [contentTypeId],
  );

  // Once something was typed, explain why there is no preview instead of
  // silently showing the empty-state hint.
  const validation = useMemo(() => contentType.validate(values), [contentType, values]);
  const hasInput = Object.values(values).some((v) => v.trim().length > 0);

  // QR preview as staged derivations: encoding (mask evaluation is the
  // expensive part) only re-runs when the text or EC level changes — colour
  // and shape tweaks re-run just the cheap SVG render.
  const qrText = useMemo(() => {
    if (selection.kind !== "qr") return null;
    if (!validation.ok) return null;
    try {
      return contentType.build(values);
    } catch {
      return null;
    }
  }, [selection.kind, validation, contentType, values]);

  const qrEncoded = useMemo(() => {
    if (qrText == null) return null;
    try {
      return { matrix: qrMatrix(qrText, style.ecc), error: null };
    } catch (err) {
      return {
        matrix: null,
        error: err instanceof Error ? err.message : "Fehler beim Erzeugen.",
      };
    }
  }, [qrText, style.ecc]);

  const qrSvg = useMemo(
    () => (qrEncoded?.matrix ? renderQrSvg(qrEncoded.matrix, style) : null),
    [qrEncoded, style],
  );

  // Build the non-QR preview (async via zxing writer, debounced).
  useEffect(() => {
    if (selection.kind !== "other") return;
    if (otherText.trim().length === 0) {
      // oxlint-disable-next-line react/set-state-in-effect -- drops the async preview when the input is emptied; deriving it in render would flash the stale preview once typing resumes
      setOtherSvg(null);
      setOtherError(null);
      return;
    }
    let cancelled = false;
    const handle = setTimeout(async () => {
      try {
        const { svg: out } = await writeOther(selection.format, otherText);
        if (cancelled) return;
        setOtherSvg(out);
        setOtherError(null);
      } catch (err) {
        if (cancelled) return;
        setOtherSvg(null);
        setOtherError(err instanceof Error ? err.message : "Format passt nicht zum Inhalt.");
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [selection, otherText]);

  const isQr = selection.kind === "qr";
  const svg = isQr ? qrSvg : otherSvg;
  const qrError =
    qrEncoded?.error ?? (!validation.ok && hasInput ? validation.error : null) ?? null;
  const error = isQr ? qrError : otherError;
  const otherHint = selection.kind === "other" ? FORMAT_INPUT_HINTS[selection.format] : undefined;
  const content = isQr ? (qrText ?? "") : otherText;
  const currentFormat = selection.kind === "qr" ? "QRCode" : selection.format;
  const saveKey = `${currentFormat}\u0000${content}`;
  const saved = savedKey === saveKey;

  // Decode the preview with our own scanner once input settles.
  // Only settled checks are stored (`null` = decoder unavailable); "checking"
  // is derived below for every key that has not settled yet.
  const [readability, setReadability] = useState<{
    key: string;
    result: Readability | null;
  } | null>(null);
  const checkKey = svg ? `${saveKey}\u0000${svg}` : null;
  useEffect(() => {
    if (!svg || !checkKey) return;
    let cancelled = false;
    const handle = setTimeout(() => {
      checkReadability(svg, content, isQr)
        .then((result) => {
          if (!cancelled) setReadability({ key: checkKey, result });
        })
        .catch(() => {
          // Decoder unavailable — don't claim anything either way.
          if (!cancelled) setReadability({ key: checkKey, result: null });
        });
    }, READABILITY_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [svg, checkKey, content, isQr]);
  const readabilityResult =
    checkKey === null ? null : readability?.key === checkKey ? readability.result : "checking";

  const onSave = useCallback(async () => {
    if (!svg || saved) return;
    const label = selection.kind === "qr" ? contentType.label : formatLabel(selection.format);
    await addGenerated({ format: currentFormat, content, label });
    setSavedKey(saveKey);
  }, [svg, saved, selection, contentType, content, currentFormat, saveKey]);

  const exportAs = useCallback(
    async (kind: "svg" | "png" | "pdf") => {
      if (!svg) return;
      setExportError(null);
      const base = `codes-${currentFormat.toLowerCase()}`;
      try {
        if (kind === "svg") {
          downloadBlob(new Blob([toSVGString(svg)], { type: "image/svg+xml" }), `${base}.svg`);
        } else if (kind === "png") {
          downloadBlob(await toPNGBlob(svg, { size: 1024 }), `${base}.png`);
        } else {
          downloadBlob(await toPDFBlob(svg, { size: 1024 }), `${base}.pdf`);
        }
      } catch {
        setExportError(`Export als ${kind.toUpperCase()} fehlgeschlagen.`);
      }
    },
    [svg, currentFormat],
  );

  return (
    <>
      <PageHeader
        title="Erstellen"
        subtitle="Barcodes und QR-Codes lokal erzeugen — Live-Vorschau."
        actions={
          <Button variant="ghost" size="sm" onClick={resetDraft}>
            <RotateCcw size={16} aria-hidden /> Zurücksetzen
          </Button>
        }
      />

      <div className="space-y-6">
        <div className="flex flex-wrap gap-2">
          <Chip active={selection.kind === "qr"} onClick={() => setSelection({ kind: "qr" })}>
            QR-Code
          </Chip>
          {OTHER_FORMAT_CHIPS.map((f) => (
            <Chip
              key={f}
              active={selection.kind === "other" && selection.format === f}
              onClick={() => setSelection({ kind: "other", format: f })}
            >
              {formatLabel(f)}
            </Chip>
          ))}
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4">
            {selection.kind === "qr" ? (
              <>
                <div className="flex flex-wrap gap-2">
                  {CONTENT_TYPES.map((c) => (
                    <Chip
                      key={c.id}
                      active={contentTypeId === c.id}
                      onClick={() => setContentTypeId(c.id)}
                    >
                      {c.label}
                    </Chip>
                  ))}
                </div>

                {contentType.fields.map((field) => (
                  <Field key={field.key} label={field.label}>
                    {(id) =>
                      field.type === "textarea" ? (
                        <Textarea
                          id={id}
                          placeholder={field.placeholder}
                          value={values[field.key] ?? ""}
                          onChange={(e) => setField(field.key, e.target.value)}
                        />
                      ) : field.type === "select" ? (
                        <Select
                          id={id}
                          value={values[field.key] ?? field.options?.[0]?.value ?? ""}
                          onChange={(e) => setField(field.key, e.target.value)}
                        >
                          {field.options?.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <Input
                          id={id}
                          type={field.type}
                          placeholder={field.placeholder}
                          value={values[field.key] ?? ""}
                          onChange={(e) => setField(field.key, e.target.value)}
                        />
                      )
                    }
                  </Field>
                ))}

                <StylePanel value={style} onChange={setStyle} />
              </>
            ) : (
              <Field
                label={`Inhalt für ${formatLabel(selection.format)}`}
                hint={otherHint?.hint}
                error={error ?? undefined}
              >
                {(id) => (
                  <Input
                    id={id}
                    value={otherText}
                    onChange={(e) => setOtherText(e.target.value)}
                    placeholder={otherHint?.placeholder ?? "Inhalt eingeben …"}
                    inputMode={otherHint?.numeric ? "numeric" : undefined}
                    aria-invalid={error ? true : undefined}
                  />
                )}
              </Field>
            )}
          </div>

          <div className="space-y-4">
            <Preview
              svg={svg}
              error={
                selection.kind === "qr"
                  ? error
                  : error
                    ? "Keine Vorschau — bitte die Eingabe prüfen."
                    : null
              }
            />
            {svg ? (
              <>
                <ReadabilityNote result={readabilityResult} />
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => exportAs("png")}>
                    <Download size={16} aria-hidden /> PNG
                  </Button>
                  <Button variant="secondary" onClick={() => exportAs("svg")}>
                    SVG
                  </Button>
                  <Button variant="secondary" onClick={() => exportAs("pdf")}>
                    PDF
                  </Button>
                  <Button variant="ghost" onClick={onSave} disabled={saved}>
                    {saved ? <Check size={16} aria-hidden /> : <Bookmark size={16} aria-hidden />}{" "}
                    {saved ? "Im Verlauf gespeichert" : "Im Verlauf speichern"}
                  </Button>
                </div>
                {exportError ? (
                  <p role="alert" className="text-sm text-danger-fg">
                    {exportError}
                  </p>
                ) : null}
                <ul className="space-y-1 text-xs text-fg-muted">
                  {PRINT_HINTS.map((hint) => (
                    <li key={hint}>• {hint}</li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}

function Preview({ svg, error }: { svg: string | null; error: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = svg ?? "";
  }, [svg]);

  return (
    <div className="flex aspect-square w-full items-center justify-center rounded-lg border border-border bg-white p-4">
      {svg ? (
        <div
          ref={ref}
          role="img"
          className="h-full w-full [&>svg]:h-full [&>svg]:w-full"
          aria-label="Vorschau"
        />
      ) : (
        <p className="px-6 text-center text-sm text-fg-muted">
          {error ?? "Inhalt eingeben, um eine Vorschau zu sehen."}
        </p>
      )}
    </div>
  );
}

function ReadabilityNote({ result }: { result: Readability | "checking" | null }) {
  if (!result) return null;
  if (result === "checking") {
    return (
      <p className="flex items-center gap-2 text-sm text-fg-muted" aria-live="polite">
        <Spinner size="sm" label="Lesbarkeit wird geprüft …" /> Lesbarkeit wird geprüft …
      </p>
    );
  }
  if (result === "ok") {
    return (
      <p className="flex items-center gap-2 text-sm text-success-fg" aria-live="polite">
        <ShieldCheck size={16} aria-hidden /> Lesbarkeit geprüft — der Code lässt sich scannen.
      </p>
    );
  }
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm text-fg"
    >
      <ShieldAlert size={16} aria-hidden className="mt-0.5 shrink-0 text-warning" />
      {result === "unreadable"
        ? "Der eigene Scanner kann diesen Code nicht lesen. Mehr Kontrast, kleineres Logo, eckige Formen oder eine höhere Fehlerkorrektur helfen meist."
        : "Der Code wird gelesen, liefert aber einen anderen Inhalt als eingegeben."}
    </p>
  );
}
