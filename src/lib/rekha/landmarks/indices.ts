/**
 * Pinned MediaPipe Face Mesh indices (478 points with irises). "Right" and "left" are the
 * person's own sides: the right eye appears on the left of the image.
 */
export const LANDMARK_COUNT = 478;
export const MESH_COUNT = 468;

/** Clockwise from the top of the forehead. */
export const FACE_OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148,
  176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
] as const;

export const CHIN = 152;
export const FOREHEAD = 10;
export const NOSE_TIP = 1;
export const SUBNASALE = 2;
export const UPPER_LIP_TOP = 0;
export const CHEEK_RIGHT = 234; // widest point on the image left
export const CHEEK_LEFT = 454;

export interface EyeIdx {
  outer: number;
  inner: number;
  /** outer -> inner */
  upper: readonly number[];
  /** outer -> inner */
  lower: readonly number[];
  irisCenter: number;
  irisRing: readonly number[];
}

export const RIGHT_EYE: EyeIdx = {
  outer: 33,
  inner: 133,
  upper: [33, 246, 161, 160, 159, 158, 157, 173, 133],
  lower: [33, 7, 163, 144, 145, 153, 154, 155, 133],
  irisCenter: 468,
  irisRing: [469, 470, 471, 472],
};

export const LEFT_EYE: EyeIdx = {
  outer: 263,
  inner: 362,
  upper: [263, 466, 388, 387, 386, 385, 384, 398, 362],
  lower: [263, 249, 390, 373, 374, 380, 381, 382, 362],
  irisCenter: 473,
  irisRing: [474, 475, 476, 477],
};

export interface BrowIdx {
  /** outer -> inner */
  upper: readonly number[];
  /** outer -> inner */
  lower: readonly number[];
}

export const RIGHT_BROW: BrowIdx = { upper: [70, 63, 105, 66, 107], lower: [46, 53, 52, 65, 55] };
export const LEFT_BROW: BrowIdx = {
  upper: [300, 293, 334, 296, 336],
  lower: [276, 283, 282, 295, 285],
};

/** Alar wing to alar wing along the nose base, image left to right. */
export const NOSTRIL_CURVE = [129, 64, 98, 97, 2, 326, 327, 294, 358] as const;
/** Between the brows down to the tip, slightly to the image-left side. */
export const NOSE_BRIDGE = [168, 6, 197, 195, 5] as const;

/** Mouth corners 61 (image left) -> 291 (image right). */
export const LIPS_OUTER_UPPER = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291] as const;
export const LIPS_OUTER_LOWER = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291] as const;
export const LIPS_INNER_UPPER = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308] as const;
export const LIPS_INNER_LOWER = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308] as const;

/** Groups that are drawn and therefore clamped as a unit during caricature. */
export const GROUPS = {
  faceOval: { idx: FACE_OVAL, closed: true },
  rightEye: { idx: [...RIGHT_EYE.upper, ...RIGHT_EYE.lower.slice(1, -1).reverse()], closed: true },
  leftEye: { idx: [...LEFT_EYE.upper, ...LEFT_EYE.lower.slice(1, -1).reverse()], closed: true },
  rightBrow: { idx: [...RIGHT_BROW.upper, ...RIGHT_BROW.lower.slice().reverse()], closed: true },
  leftBrow: { idx: [...LEFT_BROW.upper, ...LEFT_BROW.lower.slice().reverse()], closed: true },
  nose: { idx: [...NOSTRIL_CURVE], closed: false },
  bridge: { idx: [...NOSE_BRIDGE], closed: false },
  lipsOuter: {
    idx: [...LIPS_OUTER_UPPER, ...LIPS_OUTER_LOWER.slice(1, -1).reverse()],
    closed: true,
  },
  lipsInner: {
    idx: [...LIPS_INNER_UPPER, ...LIPS_INNER_LOWER.slice(1, -1).reverse()],
    closed: true,
  },
} as const;
export type GroupName = keyof typeof GROUPS;
