"use strict";

// The pinned KitKat GLESv1 encoder emits draw arrays (1090) and two forms of
// indexed draws (1182/1183). Keep packet parsing out of the WebGL draw path so
// game geometry can be validated without staging an extra byte copy.
(function(root) {
  const OP = Object.freeze({ drawArrays: 1090, drawElementsOffset: 1182,
                             drawElementsData: 1183 });
  const GL = Object.freeze({ POINTS: 0, LINES: 1, LINE_LOOP: 2,
    LINE_STRIP: 3, TRIANGLES: 4, TRIANGLE_STRIP: 5, TRIANGLE_FAN: 6,
    UNSIGNED_BYTE: 0x1401, UNSIGNED_SHORT: 0x1403 });
  const MODES = new Set([GL.POINTS, GL.LINES, GL.LINE_LOOP, GL.LINE_STRIP,
                         GL.TRIANGLES, GL.TRIANGLE_STRIP, GL.TRIANGLE_FAN]);
  const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  const MAX_COUNT = 65535;

  function typedIndices(bytes, type, count) {
    if (type === GL.UNSIGNED_BYTE) return bytes;
    const absolute = bytes.byteOffset;
    if (littleEndian && absolute % 2 === 0) {
      return new Uint16Array(bytes.buffer, absolute, count);
    }
    const values = new Uint16Array(count);
    const view = new DataView(bytes.buffer, absolute, bytes.byteLength);
    for (let index = 0; index < count; index++) {
      values[index] = view.getUint16(index * 2, true);
    }
    return values;
  }

  function decodeGeometryPacket(opcode, view, length, elementBuffer) {
    if (![OP.drawArrays, OP.drawElementsOffset, OP.drawElementsData].includes(opcode)) {
      return null;
    }
    if (!(view instanceof DataView) || !Number.isSafeInteger(length) ||
        length > view.byteLength || length < 20 ||
        view.getUint32(0, true) !== opcode || view.getUint32(4, true) !== length) {
      throw new Error("Invalid GLES1 geometry packet header");
    }
    const mode = view.getUint32(8, true);
    const count = opcode === OP.drawArrays ? view.getInt32(16, true)
      : view.getInt32(12, true);
    if (!MODES.has(mode) || count < 0 || count > MAX_COUNT) {
      throw new Error("Invalid GLES1 primitive mode or count");
    }
    if (opcode === OP.drawArrays) {
      const first = view.getInt32(12, true);
      if (length !== 20 || first < 0 || first + count > MAX_COUNT + 1) {
        throw new Error("Invalid GLES1 draw-arrays range");
      }
      return { mode, first, count, indices: null };
    }
    const type = view.getUint32(16, true);
    const width = type === GL.UNSIGNED_SHORT ? 2 : type === GL.UNSIGNED_BYTE ? 1 : 0;
    if (!width) throw new Error("Invalid GLES1 element index type");
    let bytes;
    if (opcode === OP.drawElementsOffset) {
      if (length !== 24) throw new Error("Invalid GLES1 element-buffer offset");
      const at = view.getUint32(20, true);
      if (!(elementBuffer instanceof Uint8Array) ||
          at + count * width > elementBuffer.byteLength) {
        throw new Error("Invalid GLES1 element-buffer offset");
      }
      bytes = elementBuffer.subarray(at, at + count * width);
    } else {
      if (length < 28) throw new Error("Invalid GLES1 packed element payload");
      const size = view.getUint32(20, true);
      if (size !== count * width || length !== 28 + size ||
          view.getUint32(24 + size, true) !== size) {
        throw new Error("Invalid GLES1 packed element payload");
      }
      bytes = new Uint8Array(view.buffer, view.byteOffset + 24, size);
    }
    return { mode, first: 0, count, indices: typedIndices(bytes, type, count) };
  }

  const api = { OP, GL, MODES, decodeGeometryPacket };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLGLES1Geometry = api;
})(typeof window !== "undefined" ? window : globalThis);
