"""Float16 weight conversion for a float32 TFLite model (the same rewrite TF's converter does
for float16 post-training quantization): every large float32 constant becomes a float16 constant
plus a DEQUANTIZE op that restores float32 at runtime. Activations stay float32."""
import os
import sys
import numpy as np
import flatbuffers
sys.path.insert(0, os.environ.get("TFLITE_SCHEMA_DIR", "."))
import schema_py_generated as S

src, dst = sys.argv[1], sys.argv[2]
MIN_ELEMS = 64
m = S.ModelT.InitFromObj(S.Model.GetRootAsModel(open(src, "rb").read(), 0))
sg = m.subgraphs[0]

# opcode for DEQUANTIZE
deq_idx = None
for i, oc in enumerate(m.operatorCodes):
    if max(oc.builtinCode, oc.deprecatedBuiltinCode) == S.BuiltinOperator.DEQUANTIZE:
        deq_idx = i
if deq_idx is None:
    oc = S.OperatorCodeT()
    oc.builtinCode = S.BuiltinOperator.DEQUANTIZE
    oc.deprecatedBuiltinCode = S.BuiltinOperator.DEQUANTIZE
    oc.version = 2  # fp16 -> fp32 dequantize
    m.operatorCodes.append(oc)
    deq_idx = len(m.operatorCodes) - 1

graph_io = set(sg.inputs) | set(sg.outputs)
new_ops, converted, max_abs, max_err = [], 0, 0.0, 0.0
for ti, t in enumerate(list(sg.tensors)):
    b = m.buffers[t.buffer]
    if t.type != S.TensorType.FLOAT32 or b.data is None or ti in graph_io:
        continue
    arr = np.frombuffer(bytes(bytearray(b.data)), dtype="<f4")
    if arr.size < MIN_ELEMS:
        continue
    half = arr.astype("<f2")
    max_abs = max(max_abs, float(np.abs(arr).max()))
    max_err = max(max_err, float(np.abs(half.astype("<f4") - arr).max()))
    if not np.all(np.isfinite(half)):
        continue
    nb = S.BufferT()
    nb.data = np.frombuffer(half.tobytes(), dtype=np.uint8)
    m.buffers.append(nb)
    nt = S.TensorT()
    nt.shape = t.shape
    nt.type = S.TensorType.FLOAT16
    nt.buffer = len(m.buffers) - 1
    nt.name = (t.name or b"") + b"_fp16"
    sg.tensors.append(nt)
    b.data = None  # original tensor is now produced at runtime by DEQUANTIZE
    op = S.OperatorT()
    op.opcodeIndex = deq_idx
    op.inputs = [len(sg.tensors) - 1]
    op.outputs = [ti]
    new_ops.append(op)
    converted += 1

sg.operators = new_ops + sg.operators
builder = flatbuffers.Builder(1024)
builder.Finish(m.Pack(builder), file_identifier=b"TFL3")
open(dst, "wb").write(builder.Output())
print(f"converted {converted} tensors; max |w| {max_abs:.3f}; max fp16 rounding error {max_err:.2e}")
