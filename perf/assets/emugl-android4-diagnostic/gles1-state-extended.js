"use strict";

// GLES1 fixed-function state that WebGL2 can preserve without reading pixels.
// Wire layouts are from the pinned Android 4 GLESv1_enc/gl_enc.cpp. The
// fixed-function shader handles fog, lighting and alpha test separately;
// unsupported state remains an explicit decoder gap.
(function(root) {
  const SPEC = Object.freeze({
    1029: ["depthRange", "ff"],
    1043: ["lineWidth", "f"],
    1054: ["polygonOffset", "ff"],
    1072: ["clearStencil", "i"],
    1076: ["colorMask", "bbbb"],
    1082: ["cullFace", "u"],
    1087: ["depthRange", "xx"],
    1116: ["hint", "uu"],
    1124: ["lineWidth", "x"],
    1140: ["polygonOffset", "xx"],
    1145: ["sampleCoverage", "fb"],
    1146: ["sampleCoverage", "xb"],
    1150: ["stencilFunc", "uiu"],
    1151: ["stencilMask", "u"],
    1152: ["stencilOp", "uuu"],
  });
  const SHADE_MODEL = 1149;
  const GL_SMOOTH = 0x1d01;

  function executeStatePacket(gl, opcode, view, length) {
    const spec = SPEC[opcode] || (opcode === SHADE_MODEL ? [null, "u"] : null);
    if (!spec) return false;
    if (!(view instanceof DataView) || !Number.isSafeInteger(length) ||
        length < 8 || length > view.byteLength) {
      throw new Error("Invalid GLES1 state packet view");
    }
    const [method, types] = spec;
    const expected = 8 + [...types].reduce((n, type) => n + (type === "b" ? 1 : 4), 0);
    if (length !== expected || view.getUint32(0, true) !== opcode ||
        view.getUint32(4, true) !== length) {
      throw new Error("Bad GLES1 state packet length/header for " + opcode);
    }
    const args = [];
    let at = 8;
    for (const type of types) {
      if (type === "u") args.push(view.getUint32(at, true));
      else if (type === "i") args.push(view.getInt32(at, true));
      else if (type === "f") args.push(view.getFloat32(at, true));
      else if (type === "x") args.push(view.getInt32(at, true) / 65536);
      else args.push(view.getUint8(at) !== 0);
      at += type === "b" ? 1 : 4;
    }
    if (opcode === SHADE_MODEL) {
      if (args[0] !== GL_SMOOTH) {
        throw new Error("GLES1 flat shading requires shader emulation");
      }
      return true;
    }
    if (typeof gl[method] !== "function") {
      throw new Error("Missing WebGL2 state method " + method);
    }
    gl[method](...args);
    return true;
  }

  const api = { SPEC, SHADE_MODEL, executeStatePacket };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLGLES1State = api;
})(typeof window !== "undefined" ? window : globalThis);
