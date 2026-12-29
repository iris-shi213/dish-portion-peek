// Runs the depth model off the main thread. Gets a 518×518 photo, sends back one number per pixel: higher is closer.
import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.wasm.min.mjs';
ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
ort.env.wasm.numThreads = 1;                        // more threads need headers GitHub Pages can't send

const MEAN = [.485, .456, .406], SD = [.229, .224, .225];
let session;
onmessage = async ({ data: { id, px, n } }) => {
  try {
    session ??= ort.InferenceSession.create(new URL('../models/depth.onnx', import.meta.url).href).catch(e => { session = null; throw e; });
    const s = await session, x = new Float32Array(3 * n * n);
    for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) x[c * n * n + i] = (px[i * 4 + c] / 255 - MEAN[c]) / SD[c];
    const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, n, n]) });
    postMessage({ id, depth: out[s.outputNames[0]].data });
  } catch (e) { postMessage({ id, error: String(e?.message || e) }); }
};
