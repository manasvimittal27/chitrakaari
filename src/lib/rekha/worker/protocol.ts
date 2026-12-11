import type { RegionInfo } from "../raster/regions";
import type { RekhaOptions } from "../engine";
import type { CropRect } from "../landmarks/normalise";
import type { PersonaInput } from "../persona/compose";
import type { StyleKit } from "../style/kit";

export interface PrepareRequest {
  artworkId: string;
  kitSlug: string;
  /** The compiled kit (a published admin version may differ from the bundled copy). */
  kit?: StyleKit;
  landmarks: Float32Array;
  image: { width: number; height: number };
  /**
   * Decoded Phase 1 category mask (decoded on the main thread: importing the intake codec into
   * this worker made Turbopack split it into a shared chunk, see CLAUDE.md "worker chunks").
   */
  mask: { width: number; height: number; data: Uint8Array };
  crop: CropRect;
  /** The cleaned photo (stays on the device), only read for the detail layer. */
  photo: Blob | null;
  /** The persona template (fetched on the main thread, SW-cached); null = portrait only. */
  persona: PersonaInput | null;
}

export type ToOutlineWorker =
  | ({ type: "prepare"; reqId: number } & PrepareRequest)
  | { type: "render"; reqId: number; artworkId: string; options: RekhaOptions }
  | { type: "finalise"; reqId: number; artworkId: string; options: RekhaOptions };

export interface RegionsJson {
  v: 1;
  engineVersion: string;
  kit: string;
  /** Kit version the outline was drawn with (older outlines have none). */
  kitVersion?: string;
  /** Persona slug, or null for portrait only (older outlines have no field). */
  persona?: string | null;
  width: number;
  height: number;
  regions: RegionInfo[];
}

export interface FinalOutline {
  svg: string;
  linePng: Blob;
  regionsPng: Blob;
  /** Compact copy of the region map for IndexedDB and the studio worker. */
  regionsRle: Uint8Array;
  regionsJson: RegionsJson;
  options: RekhaOptions;
  engineVersion: string;
}

export type FromOutlineWorker =
  | { type: "ready"; reqId: 0 }
  | { type: "prepared"; reqId: number; ms: number }
  | {
      type: "rendered";
      reqId: number;
      svg: string;
      options: RekhaOptions;
      ms: number;
      engineVersion: string;
    }
  | ({ type: "finalised"; reqId: number; ms: number } & FinalOutline)
  | { type: "error"; reqId: number; message: string };
