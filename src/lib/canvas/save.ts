/**
 * Cloud autosave for the studio. Every change is already in IndexedDB; this mirrors the gzipped
 * stroke log to Storage, debounced by 2 s, flushed when the page is hidden, and sent with a
 * keepalive request on pagehide (when small enough), so closing the tab loses at most ~2 s.
 * Only the stroke log, counters and status are sent: never the photo.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { clientEnv } from "../env/client";
import type { Database } from "../supabase/database.types";
import { ARTWORK_FILES, artworkPath } from "./files";
import { gzipString } from "./log/gzip";

type Client = SupabaseClient<Database>;
export type SaveStatus = "saved" | "saving" | "local";

export const SAVE_DEBOUNCE_MS = 2000;
/** Browsers cap keepalive bodies at 64 KB in total. */
export const KEEPALIVE_MAX = 60_000;

interface Pending {
  gz: Uint8Array;
  paintSeconds: number;
  strokeCount: number;
  version: number;
}

export class CloudSaver {
  private session: { uid: string; token: string } | null = null;
  private pending: Pending | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private version = 0;
  private flushing: Promise<void> | null = null;
  private markedPainting = false;
  private unsub: (() => void) | null = null;

  constructor(
    private supabase: Client,
    private artworkId: string,
    private onStatus: (s: SaveStatus) => void,
    /** Called with the version that reached Storage. */
    private onSaved: (version: number) => void = () => {},
  ) {
    void supabase.auth.getSession().then(({ data }) => this.setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => this.setSession(s));
    this.unsub = () => data.subscription.unsubscribe();
  }

  private setSession(s: { user: { id: string }; access_token: string } | null) {
    this.session = s ? { uid: s.user.id, token: s.access_token } : null;
  }

  /** Queue the latest log. Returns once it is gzipped (the upload happens later). */
  async schedule(json: string, paintSeconds: number, strokeCount: number) {
    const version = ++this.version;
    const gz = await gzipString(json);
    if (version !== this.version) return;
    this.pending = { gz, paintSeconds, strokeCount, version };
    this.onStatus("saving");
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_DEBOUNCE_MS);
  }

  /** Upload now (page hidden, finishing). Safe to call repeatedly. */
  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.flushing) await this.flushing;
    const job = this.pending;
    if (!job) return;
    this.flushing = this.upload(job)
      .then(() => {
        if (this.pending?.version === job.version) {
          this.pending = null;
          this.onStatus("saved");
        }
        this.onSaved(job.version);
      })
      .catch(() => this.onStatus("local"))
      .finally(() => (this.flushing = null));
    await this.flushing;
  }

  private async upload(job: Pending) {
    const uid = this.session?.uid ?? (await this.supabase.auth.getUser()).data.user?.id;
    if (!uid) throw new Error("not signed in");
    const { error } = await this.supabase.storage
      .from("artworks")
      .upload(
        artworkPath(uid, this.artworkId, ARTWORK_FILES.strokes),
        new Blob([job.gz as Uint8Array<ArrayBuffer>], { type: "application/gzip" }),
        { upsert: true, contentType: "application/gzip", cacheControl: "0" },
      );
    if (error) throw new Error("stroke log upload failed");
    const { error: upd } = await this.supabase
      .from("artworks")
      .update({ paint_seconds: job.paintSeconds, stroke_count: job.strokeCount })
      .eq("id", this.artworkId);
    if (upd) throw new Error("artwork update failed");
    if (!this.markedPainting) {
      this.markedPainting = true;
      await this.supabase
        .from("artworks")
        .update({ status: "painting" })
        .eq("id", this.artworkId)
        .in("status", ["draft", "outline_pending", "outline_ready"]);
    }
  }

  /**
   * Last chance on pagehide: fire-and-forget keepalive requests (the page may be gone before a
   * normal upload finishes). Skipped when the log is too big; IndexedDB still has it.
   */
  beacon() {
    const job = this.pending;
    const s = this.session;
    if (!job || !s || job.gz.byteLength > KEEPALIVE_MAX) return;
    const base = clientEnv.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "");
    const headers = {
      apikey: clientEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      authorization: `Bearer ${s.token}`,
    };
    const path = artworkPath(s.uid, this.artworkId, ARTWORK_FILES.strokes);
    try {
      void fetch(`${base}/storage/v1/object/artworks/${path}`, {
        method: "POST",
        keepalive: true,
        headers: {
          ...headers,
          "content-type": "application/gzip",
          "x-upsert": "true",
          "cache-control": "max-age=0",
        },
        body: job.gz as Uint8Array<ArrayBuffer>,
      }).catch(() => {});
      void fetch(`${base}/rest/v1/artworks?id=eq.${encodeURIComponent(this.artworkId)}`, {
        method: "PATCH",
        keepalive: true,
        headers: { ...headers, "content-type": "application/json", prefer: "return=minimal" },
        body: JSON.stringify({ paint_seconds: job.paintSeconds, stroke_count: job.strokeCount }),
      }).catch(() => {});
    } catch {
      /* the page is going away; IndexedDB has the log */
    }
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.unsub?.();
  }
}
