# Deriving the float16 segmentation model

MediaPipe only publishes `selfie_multiclass_256x256` with float32 weights (16.4 MB, barely
compressible). `convert_fp16.py` applies the same rewrite as TensorFlow's float16 post-training
quantization: every float32 weight becomes a float16 constant plus a `DEQUANTIZE` op that restores
float32 at runtime. Activations stay float32. Result: 8.3 MB, byte-for-byte reproducible.

Verified (2026-12-10, tasks-vision 1.3.0, category masks at 512 px on 3 test photos):
GPU delegate 100.000% pixel agreement with float32, CPU (XNNPACK) 99.995%.

## Reproduce

```bash
python3 -m venv /tmp/fp16 && /tmp/fp16/bin/pip install flatbuffers numpy
# schema_py_generated.py ships inside the tensorflow wheel (Apache-2.0):
pip download tensorflow-cpu==2.20.0 --no-deps -d /tmp/tfwheel
unzip -j /tmp/tfwheel/*.whl tensorflow/lite/python/schema_py_generated.py -d /tmp/tfschema
curl -LO https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite
TFLITE_SCHEMA_DIR=/tmp/tfschema /tmp/fp16/bin/python -I scripts/models/convert_fp16.py \
  selfie_multiclass_256x256.tflite models/selfie_multiclass_256x256_fp16.tflite
sha256sum models/selfie_multiclass_256x256_fp16.tflite   # must match models.manifest.json
```
