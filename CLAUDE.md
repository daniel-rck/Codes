# Claude-Code-Hinweise für Codes

PWA zum Scannen und Erstellen von QR- und Barcodes. Alles läuft lokal im
Browser — kein Account, kein Backend, keine Telemetrie. Drei Bereiche: Scannen
(`/`), Erstellen (`/erstellen`), Verlauf (`/verlauf`).

## Quelle der Wahrheit

1. **`README.md`** — Funktionsumfang und Architektur. Eine App-Spec unter
   `docs/specs/` gibt es hier nicht; bei Designänderungen README und diese Datei
   im selben Change anpassen.
2. **Foundation [`daniel-rck/web-base`](https://github.com/daniel-rck/web-base)**
   — Stack, Layout-System, Storage-/CI-Konventionen. Bei ungeklärten
   Entscheidungen die minimale, zu den bestehenden Mustern passende Variante
   wählen. Scaffolding & Updates über die CLI
   (`bunx github:daniel-rck/web-base …`), nicht von Hand kopieren. Die CI fährt
   den Drift-Guard `web-base-check` (gepinnt `@v0.6.0`) — wer eine *owned* Datei
   anfasst, bricht sie.

## Quality Gates

Vor jedem Commit grün halten:

```bash
bun run lint        # oxlint + oxfmt --check
bun run typecheck   # tsc -b (App + Tests + SW + Worker)
bun run test        # Vitest
bun run build       # SPA + PWA
```

## Konventionen (gemäß web-base)

- **Bun** als Runtime & Package-Manager (kein npm/yarn-Lockfile).
- **oxlint + oxfmt** für Lint + Format. `oxlint.base.json` und `.oxfmtrc.json`
  gehören web-base; App-Regeln in `.oxlintrc.json` (`overrides`),
  Format-Ausnahmen in `.prettierignore`.
- **TypeScript strict** inkl. `noUncheckedIndexedAccess`;
  `verbatimModuleSyntax` (→ `import type`); `type` statt `interface`.
- **Deutsche UI + README, englischer Quellcode** (Bezeichner, Kommentare, Commits).
- **App-Daten in IndexedDB**, `localStorage` nur für Theme und Formular-Entwurf.
- Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).

## App-spezifische Leitplanken

- **zxing-wasm nur über `src/shared/zxing.ts`** importieren. Das Modul bündelt
  die `.wasm`-Datei per `?url` und überschreibt `locateFile` — ohne das lädt
  zxing sie vom jsDelivr-CDN, und die App ist offline kaputt. Das
  `OVERRIDES`-Objekt muss dieselbe Identität behalten, sonst instanziiert zxing
  neu.
- **Lesen im Worker, Schreiben im Main-Thread.** Dekodiert wird nur in
  `src/scanner/decoder.worker.ts`, erreichbar über `decoderClient.ts`: ein
  geteilter, nie beendeter Worker, Antworten werden über die Request-ID
  zugeordnet. `scanLoop.ts` hält höchstens ein Frame in Arbeit und hat einen
  Watchdog.
- **QR-Codes erzeugt der eigene Encoder** in `src/generator/qr/`
  (abhängigkeitsfrei, per Roundtrip-Test gegen zxing geprüft); alle anderen
  Formate laufen über zxing in `src/generator/barcode/writeOther.ts`. Änderungen
  am Encoder brauchen einen Roundtrip-Test.
- **zint-SVGs (Nicht-QR) sind selten quadratisch** und haben von Haus aus nur
  `width`/`height`: `writeOther` ergänzt die `viewBox`, `export.ts` rechnet die
  Rastergröße daraus aus. Keine festen quadratischen Maße einführen.
- **Der zxing-Writer der App läuft in Vitest nicht**: `ensureZXingModule()`
  überschreibt das `wasmBinary` aus `src/test/app-setup.ts` mit einer URL. Tests
  rufen `zxing-wasm/full` direkt; `writeOther` selbst prüft man im Browser.
- **Lesbarkeitsprüfung** (`src/features/generate/readability.ts`): der erzeugte
  Code wird gerastert und vom eigenen Scanner zurückgelesen. `null` heißt
  „Decoder nicht verfügbar“, nicht „unlesbar“.
- **Passwörter nie dauerhaft im Entwurf.** `draft.ts` legt Felder mit
  `type: "password"` nur in `sessionStorage` ab (`codes:generator-secrets`),
  den Rest in `localStorage` (`codes:generator-draft`). Neue geheime Felder in
  `generatorConfig.ts` deshalb immer als `type: "password"` anlegen. Im Verlauf
  steht der Inhalt im Klartext, bei einem gespeicherten WLAN-Code also auch das
  Passwort.
- **Verlauf**: IndexedDB `codes`, Version 1, Stores `scans` und `generated`
  (`src/lib/db/db.ts`, Zugriffe in `src/db/history.ts`). Scans landen
  automatisch dort, erzeugte Codes nur auf Knopfdruck. Den DB-Namen nie ändern.
- **Gescannte Inhalte sind nicht vertrauenswürdig.** Links nur über
  `src/shared/linkSafety.ts` und `links.ts` klickbar machen.
- **Service Worker precacht die wasm-Datei**: `globPatterns` enthält `wasm`,
  `maximumFileSizeToCacheInBytes` steht auf 8 MiB (`vite.config.ts`). Beides
  nicht entfernen, sonst scannt die App offline nicht.
- **Akzent ist `--accent-h: 190`** (Cyan) in `src/lib/ui/theme.css`;
  `theme_color` ist bewusst nicht der Akzent, sondern `#0a0a0a`
  (`vite.config.ts` und `index.html`).

## Abweichungen von web-base

`router`, `pwa` und `worker` sind nicht übernommen; `web-base check` ist grün,
`check --strict` scheitert deshalb absichtlich.

- **Router**: Data-Router in `src/lib/router.tsx`, eigene Fehlerseiten in
  `src/features/errors/RouteError.tsx`.
- **Service Worker**: eigener `src/sw/index.ts` mit `registerType: "autoUpdate"`
  — eine neue Version übernimmt sofort (`skipWaiting` + `clients.claim`), es
  gibt keinen Update-Hinweis.
- **Worker**: eigener minimaler Einstieg `worker/index.ts` (`/healthz`, 404 für
  `/api/*`, sonst Assets). Cloudflare Workers Builds deployt `main`, die CI nicht.
- **Keine CSP**: `public/_headers` fehlt. Wer sie einführt, muss das
  Inline-Theme-Script in `index.html` auslagern (oder hashen) und
  `'wasm-unsafe-eval'` erlauben.
