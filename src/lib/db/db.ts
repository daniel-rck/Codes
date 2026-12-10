import type { DBSchema } from "idb";
import { clearStores } from "./mutations.ts";
import { createDBOpener } from "./open.ts";

/** A barcode/QR code read by the scanner. */
export type ScanEntry = {
  id: string;
  text: string;
  format: string;
  createdAt: number;
};

/** A barcode/QR code created by the generator. */
export type GeneratedEntry = {
  id: string;
  /** "QRCode" or any zxing format name. */
  format: string;
  /** The encoded content string. */
  content: string;
  /** Optional human label (e.g. content type or a short preview). */
  label?: string;
  createdAt: number;
};

export interface AppSchema extends DBSchema {
  scans: {
    key: string;
    value: ScanEntry;
    indexes: { byCreatedAt: number };
  };
  generated: {
    key: string;
    value: GeneratedEntry;
    indexes: { byCreatedAt: number };
  };
}

export const getDB = createDBOpener<AppSchema>({
  // Name and version are what existing installs have on disk — never rename.
  name: "codes",
  version: 1,
  upgrade(db, oldVersion) {
    // The migration ladder: never edit a step that has shipped; bump `version`
    // and add a new `if (oldVersion < N)` below the last one.
    if (oldVersion < 1) {
      const scans = db.createObjectStore("scans", { keyPath: "id" });
      scans.createIndex("byCreatedAt", "createdAt");
      const generated = db.createObjectStore("generated", { keyPath: "id" });
      generated.createIndex("byCreatedAt", "createdAt");
    }
  },
});

/** Wipe every store (tests' `beforeEach`, a "delete all data" action). */
export async function clearAll(): Promise<void> {
  await clearStores(await getDB());
}

export { notifyMutation } from "./mutations.ts";
