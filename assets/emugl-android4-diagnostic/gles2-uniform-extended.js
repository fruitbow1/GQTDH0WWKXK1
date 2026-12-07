"use strict";

// KitKat's generated GLESv2 encoder sends these exact little-endian packets.
// A guest uniform ID is a token returned by our getUniformLocation handler,
// never a WebGLUniformLocation or a native pointer.
(function(root) {
  const SPEC = Object.freeze({
    2159: ["uniform1f", "scalar", 1, "f"],
    2160: ["uniform1fv", "vector", 1, "f"],
    2161: ["uniform1i", "scalar", 1, "i"],
    2162: ["uniform1iv", "vector", 1, "i"],
    2163: ["uniform2f", "scalar", 2, "f"],
    2164: ["uniform2fv", "vector", 2, "f"],
    2165: ["uniform2i", "scalar", 2, "i"],
    2166: ["uniform2iv", "vector", 2, "i"],
    2167: ["uniform3f", "scalar", 3, "f"],
    2168: ["uniform3fv", "vector", 3, "f"],
    2169: ["uniform3i", "scalar", 3, "i"],
    2170: ["uniform3iv", "vector", 3, "i"],
    2171: ["uniform4f", "scalar", 4, "f"],
    2172: ["uniform4fv", "vector", 4, "f"],
    2173: ["uniform4i", "scalar", 4, "i"],
    2174: ["uniform4iv", "vector", 4, "i"],
    2175: ["uniformMatrix2fv", "matrix", 4, "f"],
    2176: ["uniformMatrix3fv", "matrix", 9, "f"],
    2177: ["uniformMatrix4fv", "matrix", 16, "f"],
  });
  const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  const MAX_COUNT = 256;

  function values(view, offset, count, type) {
    const absolute = view.byteOffset + offset;
    if (littleEndian && absolute % 4 === 0) {
      return type === "f"
        ? new Float32Array(view.buffer, absolute, count)
        : new Int32Array(view.buffer, absolute, count);
    }
    const result = type === "f" ? new Float32Array(count) : new Int32Array(count);
    for (let index = 0; index < count; index++) {
      result[index] = type === "f"
        ? view.getFloat32(offset + index * 4, true)
        : view.getInt32(offset + index * 4, true);
    }
    return result;
  }

  function executeUniformPacket(renderer, opcode, view, length) {
    const spec = SPEC[opcode];
    if (!spec) return false;
    if (!(view instanceof DataView) || !Number.isSafeInteger(length) ||
        length < 12 || length > view.byteLength ||
        view.getUint32(0, true) !== opcode || view.getUint32(4, true) !== length) {
      throw new Error("Invalid GLES2 uniform packet header");
    }
    const [method, kind, components, type] = spec;
    const location = view.getInt32(8, true);
    let args;
    if (kind === "scalar") {
      if (length !== 12 + components * 4) {
        throw new Error("Invalid GLES2 scalar uniform packet length");
      }
      args = [];
      for (let index = 0; index < components; index++) {
        args.push(type === "f"
          ? view.getFloat32(12 + index * 4, true)
          : view.getInt32(12 + index * 4, true));
      }
    } else {
      const offset = kind === "matrix" ? 21 : 20;
      if (length < offset) throw new Error("Invalid GLES2 array uniform packet length");
      const count = view.getInt32(12, true);
      if (count < 0 || count > MAX_COUNT ||
          (kind === "matrix" && view.getUint8(16) !== 0) ||
          view.getUint32(offset - 4, true) !== count * components * 4 ||
          length !== offset + count * components * 4) {
        throw new Error("Invalid GLES2 array uniform packet length");
      }
      const array = values(view, offset, count * components, type);
      args = kind === "matrix" ? [false, array] : [array];
    }
    if (location >= 0) {
      const webglLocation = renderer.uniforms.get(location);
      if (!webglLocation) throw new Error("Unknown GLES2 uniform " + location);
      if (typeof renderer.gl[method] !== "function") {
        throw new Error("Missing WebGL2 uniform method " + method);
      }
      renderer.gl[method](webglLocation, ...args);
    }
    return true;
  }

  const api = { SPEC, executeUniformPacket };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLGLES2Uniform = api;
})(typeof window !== "undefined" ? window : globalThis);
