"""
Local product segmentation with BiRefNet (MIT-licensed weights), run on the CPU with onnxruntime.

No network: the model file must already be on disk (see tools/photo/README.md).
Protocol on stdin/stdout, one request at a time, so the model is loaded only once per batch:
  request : 4-byte big-endian length + an encoded image (JPEG/PNG)
  response: 4-byte big-endian length + a greyscale PNG mask at the input size (255 = product)
            or length 0 + 4-byte length + UTF-8 error text.
Started by providers.ts (birefnetSegmenter).
"""
import io
import struct
import sys

import numpy as np
import onnxruntime as ort
from PIL import Image

SIZE = 1024
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def read_exact(stream, n):
    buf = b""
    while len(buf) < n:
        chunk = stream.read(n - len(buf))
        if not chunk:
            return None
        buf += chunk
    return buf


def mask_png(session, data):
    img = Image.open(io.BytesIO(data)).convert("RGB")
    w, h = img.size
    x = np.asarray(img.resize((SIZE, SIZE), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    x = ((x - MEAN) / STD).transpose(2, 0, 1)[None]
    out = session.run(None, {session.get_inputs()[0].name: x})[0]
    logits = out[0, 0].astype(np.float32)
    prob = 1.0 / (1.0 + np.exp(-logits))
    m = Image.fromarray((prob * 255).clip(0, 255).astype(np.uint8), "L").resize((w, h), Image.Resampling.BILINEAR)
    buf = io.BytesIO()
    m.save(buf, "PNG")
    return buf.getvalue()


def main():
    model = sys.argv[1]
    opts = ort.SessionOptions()
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    # This machine has ~8 GB RAM: no arena / pre-planned buffers, so freed tensors go back to the OS.
    opts.enable_cpu_mem_arena = False
    opts.enable_mem_pattern = False
    session = ort.InferenceSession(model, opts, providers=["CPUExecutionProvider"])
    stdin, stdout = sys.stdin.buffer, sys.stdout.buffer
    stdout.write(b"READY\n")
    stdout.flush()
    while True:
        head = read_exact(stdin, 4)
        if head is None:
            return
        data = read_exact(stdin, struct.unpack(">I", head)[0])
        if data is None:
            return
        try:
            png = mask_png(session, data)
            stdout.write(struct.pack(">I", len(png)) + png)
        except Exception as e:  # report and keep serving the batch
            msg = str(e).encode("utf-8")[:2000]
            stdout.write(struct.pack(">I", 0) + struct.pack(">I", len(msg)) + msg)
        stdout.flush()


if __name__ == "__main__":
    main()
