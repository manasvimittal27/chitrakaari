import type { Pt } from "../math/vec";
import data from "./mean-face.v0.json";

export const MEAN_FACE_VERSION = data.version;
/** 468 mesh points in the canonical frame (no irises). */
export const MEAN_FACE: readonly Pt[] = data.points as Pt[];
