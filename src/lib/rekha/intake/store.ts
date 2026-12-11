/**
 * On-device storage for an in-progress creation, keyed by the client-generated artworkId.
 * Holds the cleaned photo, landmarks and mask so Phase 2 (Rekha) can draw without re-processing
 * and a reload loses nothing. Never synced anywhere. Deleted after the gift is sent
 * (deleteIntake, wired in Phase 4) or after INTAKE_TTL_MS.
 */
import type { CropRect } from "./image";
import type { IntakeAnalysis } from "./protocol";

export const INTAKE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DB_NAME = "chitrakaari-intake";
const DB_VERSION = 1;
const INTAKES = "intakes";
const META = "meta";
const CURRENT_KEY = "current";

export type Relationship = "partner" | "parent" | "grandparent" | "sibling" | "friend" | "myself";

export type CreateStep = "subject" | "photo" | "frame" | "consent" | "submitted";

export interface IntakeRecord {
  artworkId: string;
  createdAt: number;
  updatedAt: number;
  step: CreateStep;
  subject: { name: string; relationship: Relationship } | null;
  analysis: IntakeAnalysis | null;
  crop: CropRect | null;
  consent: { permission: boolean; adult: boolean };
  /** True once the server draft exists. */
  submitted: boolean;
}

function idb(): IDBFactory | null {
  return typeof indexedDB === "undefined" ? null : indexedDB;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  const factory = idb();
  if (!factory) return Promise.reject(new Error("IndexedDB unavailable"));
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = factory.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(INTAKES)) {
        db.createObjectStore(INTAKES, { keyPath: "artworkId" }).createIndex(
          "updatedAt",
          "updatedAt",
        );
      }
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
    req.onblocked = () => reject(new Error("IndexedDB blocked"));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

async function tx(stores: string[], mode: IDBTransactionMode) {
  const db = await open();
  const t = db.transaction(stores, mode);
  const complete = new Promise<void>((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error ?? new Error("IndexedDB transaction failed"));
    t.onabort = () => reject(t.error ?? new Error("IndexedDB transaction aborted"));
  });
  return { t, complete };
}

/**
 * Writes run one at a time, in call order. saveIntake awaits the photo bytes before its
 * transaction, so without this a slow save of the previous photo could land after "Start over"
 * cleared it and make a reload resume the old photo.
 */
let writes: Promise<unknown> = Promise.resolve();

function serial<T>(write: () => Promise<T>): Promise<T> {
  const next = writes.then(write, write);
  writes = next.catch(() => undefined);
  return next;
}

export function newIntake(artworkId: string, now = Date.now()): IntakeRecord {
  return {
    artworkId,
    createdAt: now,
    updatedAt: now,
    step: "subject",
    subject: null,
    analysis: null,
    crop: null,
    consent: { permission: false, adult: false },
    submitted: false,
  };
}

/**
 * The photo is stored as bytes, not as a Blob: WebKit can fail to store Blobs in IndexedDB
 * ("Error preparing Blob/File data to be stored in object store"), which lost the step on reload.
 * Records written as Blobs earlier still load.
 */
interface StoredImage {
  bytes: ArrayBuffer;
  type: string;
}

type StoredAnalysis = Omit<IntakeAnalysis, "image"> & { image: Blob | StoredImage };
type StoredRecord = Omit<IntakeRecord, "analysis"> & { analysis: StoredAnalysis | null };

export async function toStored(record: IntakeRecord): Promise<StoredRecord> {
  if (!record.analysis) return { ...record, analysis: null };
  const { image } = record.analysis;
  return {
    ...record,
    analysis: { ...record.analysis, image: { bytes: await image.arrayBuffer(), type: image.type } },
  };
}

export function fromStored(stored: StoredRecord): IntakeRecord {
  if (!stored.analysis) return { ...stored, analysis: null };
  const { image } = stored.analysis;
  return {
    ...stored,
    analysis: {
      ...stored.analysis,
      image: image instanceof Blob ? image : new Blob([image.bytes], { type: image.type }),
    },
  };
}

export function saveIntake(record: IntakeRecord): Promise<void> {
  // Read the photo bytes now, before the transaction: an await inside it would let it commit.
  const stored = toStored({ ...record, updatedAt: Date.now() });
  return serial(async () => {
    const value = await stored;
    const { t, complete } = await tx([INTAKES, META], "readwrite");
    t.objectStore(INTAKES).put(value);
    t.objectStore(META).put(record.artworkId, CURRENT_KEY);
    await complete;
  });
}

export async function loadIntake(artworkId: string): Promise<IntakeRecord | null> {
  const { t } = await tx([INTAKES], "readonly");
  const rec = (await done(t.objectStore(INTAKES).get(artworkId))) as StoredRecord | undefined;
  if (!rec || Date.now() - rec.createdAt > INTAKE_TTL_MS) return null;
  return fromStored(rec);
}

/** The creation the person was last working on, if it is still fresh. */
export async function loadCurrentIntake(): Promise<IntakeRecord | null> {
  const { t } = await tx([META], "readonly");
  const id = (await done(t.objectStore(META).get(CURRENT_KEY))) as string | undefined;
  return id ? loadIntake(id) : null;
}

export function clearCurrentIntake(): Promise<void> {
  return serial(async () => {
    const { t, complete } = await tx([META], "readwrite");
    t.objectStore(META).delete(CURRENT_KEY);
    await complete;
  });
}

/** Forget everything about one creation (call after the gift is sent). */
export function deleteIntake(artworkId: string): Promise<void> {
  return serial(async () => {
    const { t, complete } = await tx([INTAKES, META], "readwrite");
    t.objectStore(INTAKES).delete(artworkId);
    const meta = t.objectStore(META);
    const current = (await done(meta.get(CURRENT_KEY))) as string | undefined;
    if (current === artworkId) meta.delete(CURRENT_KEY);
    await complete;
  });
}

/** Delete intakes not touched for INTAKE_TTL_MS. Returns how many were removed. */
export async function sweepExpiredIntakes(now = Date.now()): Promise<number> {
  const { t, complete } = await tx([INTAKES], "readwrite");
  const range = IDBKeyRange.upperBound(now - INTAKE_TTL_MS);
  const cursorReq = t.objectStore(INTAKES).index("updatedAt").openCursor(range);
  let removed = 0;
  await new Promise<void>((resolve, reject) => {
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) return resolve();
      cursor.delete();
      removed++;
      cursor.continue();
    };
    cursorReq.onerror = () => reject(cursorReq.error ?? new Error("sweep failed"));
  });
  await complete;
  return removed;
}
