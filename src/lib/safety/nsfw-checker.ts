import "server-only";

import type * as TF from "@tensorflow/tfjs";
import sharp from "sharp";

import { decideVerdict, type SafetyChecker, type SafetyScores } from "./types";

/**
 * NSFWJS (MIT) MobileNetV2 on TensorFlow.js's pure-JS CPU backend: no native build, no network
 * (the model ships inside the npm package). ~5 s to load cold, ~1 s per image after.
 * Trained on photos, not folk art: the input photo was already checked at intake, so this mainly
 * catches something explicit painted on top. Every decision is stored with its scores.
 */
const MODEL = "MobileNetV2" as const;
const INPUT = 224;

type Model = {
  classify(img: unknown, topk?: number): Promise<{ className: string; probability: number }[]>;
};
let modelPromise: Promise<{ model: Model; tf: typeof TF }> | null = null;

async function loadModel() {
  modelPromise ??= (async () => {
    const tf = await import("@tensorflow/tfjs");
    await tf.setBackend("cpu");
    const nsfw = await import("nsfwjs");
    const model = (await nsfw.load(MODEL, { size: INPUT })) as unknown as Model;
    return { model, tf };
  })().catch((error: unknown) => {
    modelPromise = null;
    throw error;
  });
  return modelPromise;
}

export function createNsfwChecker(threshold: number): SafetyChecker {
  return {
    async check(image) {
      const { model, tf } = await loadModel();
      // Flatten onto white (paintings are opaque, but be safe) and shrink to the model input.
      const { data, info } = await sharp(image)
        .flatten({ background: "#ffffff" })
        .resize(INPUT, INPUT, { fit: "fill" })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const tensor = tf.tensor3d(new Uint8Array(data), [info.height, info.width, 3], "int32");
      try {
        const preds = await model.classify(tensor, 5);
        const scores: SafetyScores = {};
        for (const p of preds) scores[p.className] = Math.round(p.probability * 1e4) / 1e4;
        return {
          verdict: decideVerdict(scores, threshold),
          scores,
          checker: "nsfwjs",
          modelVersion: `nsfwjs-4/${MODEL}`,
        };
      } finally {
        tensor.dispose();
      }
    },
  };
}
