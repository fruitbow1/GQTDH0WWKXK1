"use strict";

// Fixed-size GLES2 state packets from the pinned Android 4 gl2_enc.cpp.
// This adapter only forwards state to WebGL2; object IDs and memory-bearing
// commands belong to the main GLES2 decoder. Unknown commands fail closed.
(function(root) {
  const SPEC = Object.freeze({
    2055: ["blendColor", "ffff"],
    2056: ["blendEquation", "u"],
    2057: ["blendEquationSeparate", "uu"],
    2059: ["blendFuncSeparate", "uuuu"],
    2065: ["clearDepth", "f"],
    2066: ["clearStencil", "i"],
    2067: ["colorMask", "bbbb"],
    2075: ["cullFace", "u"],
    2082: ["depthFunc", "u"],
    2083: ["depthMask", "b"],
    2084: ["depthRange", "ff"],
    2096: ["frontFace", "u"],
    2098: ["generateMipmap", "u"],
    2128: ["hint", "uu"],
    2136: ["lineWidth", "f"],
    2138: ["pixelStorei", "ui"],
    2139: ["polygonOffset", "ff"],
    2141: [null, ""], // GLES2 glReleaseShaderCompiler has no WebGL analogue.
    2143: ["sampleCoverage", "fb"],
    2147: ["stencilFunc", "uiu"],
    2148: ["stencilFuncSeparate", "uuiu"],
    2149: ["stencilMask", "u"],
    2150: ["stencilMaskSeparate", "uu"],
    2151: ["stencilOp", "uuu"],
    2152: ["stencilOpSeparate", "uuuu"],
  });

  function executeStatePacket(gl, opcode, view, length) {
    const spec = SPEC[opcode];
    if (!spec) return false;
    if (!(view instanceof DataView) || !Number.isSafeInteger(length) ||
        length < 8 || length > view.byteLength) {
      throw new Error("Invalid GLES2 state packet view");
    }
    const [method, types] = spec;
    const expected = 8 + [...types].reduce((n, type) => n + (type === "b" ? 1 : 4), 0);
    if (length !== expected || view.getUint32(0, true) !== opcode ||
        view.getUint32(4, true) !== length) {
      throw new Error("Bad GLES2 state packet length/header for " + opcode);
    }
    const args = [];
    let offset = 8;
    for (const type of types) {
      if (type === "u") args.push(view.getUint32(offset, true));
      else if (type === "i") args.push(view.getInt32(offset, true));
      else if (type === "f") args.push(view.getFloat32(offset, true));
      else args.push(view.getUint8(offset) !== 0);
      offset += type === "b" ? 1 : 4;
    }
    if (method) {
      if (typeof gl[method] !== "function") {
        throw new Error("Missing WebGL2 state method " + method);
      }
      gl[method](...args);
    }
    return true;
  }

  const api = { SPEC, executeStatePacket };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLGLES2State = api;
})(typeof window !== "undefined" ? window : globalThis);
