"use strict";

// KitKat GLESv2_enc/gl2_enc.cpp opcode 2117: glGetShaderPrecisionFormat.
// The generated wire reserves 8 bytes for range[2] and 4 for precision,
// then reads exactly those 12 reply bytes in that order.
(function(root) {
  const OPCODE = 2117;
  const SHADERS = new Set([0x8b31, 0x8b30]); // vertex, fragment
  const PRECISIONS = new Set([0x8df0, 0x8df1, 0x8df2,
                              0x8df3, 0x8df4, 0x8df5]);

  function executeShaderPrecisionQuery(gl, onReply, opcode, view, length) {
    if (opcode !== OPCODE) return false;
    if (!(view instanceof DataView) || length !== 36 || view.byteLength < length ||
        view.getUint32(0, true) !== opcode || view.getUint32(4, true) !== length ||
        view.getUint32(16, true) !== 8 || view.getUint32(20, true) !== 4) {
      throw new Error("Invalid GLES2 shader precision query packet");
    }
    const shader = view.getUint32(8, true);
    const precisionType = view.getUint32(12, true);
    if (!SHADERS.has(shader) || !PRECISIONS.has(precisionType)) {
      throw new Error("Unsupported GLES2 shader precision query enum");
    }
    const format = gl.getShaderPrecisionFormat(shader, precisionType);
    if (!format) throw new Error("WebGL2 shader precision query unavailable");
    const values = [format.rangeMin, format.rangeMax, format.precision];
    if (values.some(value => !Number.isInteger(value) ||
        value < -2147483648 || value > 2147483647)) {
      throw new Error("Invalid WebGL2 shader precision result");
    }
    const output = new Uint8Array(12);
    const result = new DataView(output.buffer);
    values.forEach((value, index) => result.setInt32(index * 4, value, true));
    onReply(output);
    return true;
  }

  const api = { OPCODE, executeShaderPrecisionQuery };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLGLES2Precision = api;
})(typeof window !== "undefined" ? window : globalThis);
