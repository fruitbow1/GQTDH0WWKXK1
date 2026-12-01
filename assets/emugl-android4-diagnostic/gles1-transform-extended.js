"use strict";

// Android 4 GLES1 matrix-stack operations absent from WebGL2. The caller
// supplies its existing column-major matrix multiply routine and matrix state.
(function(root) {
  const OP = Object.freeze({
    frustumf: 1032, orthof: 1050, frustumx: 1099,
    loadMatrixx: 1126, multMatrixx: 1131, orthox: 1135,
    popMatrix: 1141, pushMatrix: 1142,
    rotatex: 1144, scalex: 1147, translatex: 1164,
  });
  const GL_MODELVIEW = 0x1700;
  const GL_PROJECTION = 0x1701;
  const GL_TEXTURE = 0x1702;

  function identity() {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0,
                             0, 0, 1, 0, 0, 0, 0, 1]);
  }
  function executeTransform(renderer, opcode, view, length, multiply) {
    if (!Object.values(OP).includes(opcode)) return false;
    if (!(view instanceof DataView) || length > view.byteLength ||
        view.getUint32(0, true) !== opcode || view.getUint32(4, true) !== length ||
        !renderer?.matrices?.has(renderer.matrixMode) || typeof multiply !== "function") {
      throw new Error("Invalid GLES1 transform packet or renderer state");
    }
    const fixed = expected => {
      if (length !== expected) throw new Error("Bad GLES1 transform packet length for " + opcode);
    };
    const matrix = renderer.matrices.get(renderer.matrixMode);
    const x = at => view.getInt32(at, true) / 65536;
    const f = at => view.getFloat32(at, true);
    const mul = next => renderer.matrices.set(renderer.matrixMode, multiply(matrix, next));

    switch (opcode) {
    case OP.pushMatrix: {
      fixed(8);
      if (!renderer.matrixStacks) renderer.matrixStacks = new Map();
      let stack = renderer.matrixStacks.get(renderer.matrixMode);
      if (!stack) renderer.matrixStacks.set(renderer.matrixMode, stack = []);
      const capacity = renderer.matrixMode === GL_MODELVIEW ? 15 :
        renderer.matrixMode === GL_PROJECTION || renderer.matrixMode === GL_TEXTURE ? 1 : 0;
      if (stack.length >= capacity) throw new Error("GLES1 matrix stack overflow");
      stack.push(matrix.slice());
      break;
    }
    case OP.popMatrix: {
      fixed(8);
      const stack = renderer.matrixStacks?.get(renderer.matrixMode);
      if (!stack?.length) throw new Error("GLES1 matrix stack underflow");
      renderer.matrices.set(renderer.matrixMode, stack.pop());
      break;
    }
    case OP.orthof:
    case OP.orthox:
    case OP.frustumf:
    case OP.frustumx: {
      fixed(32);
      const read = opcode === OP.orthof || opcode === OP.frustumf ? f : x;
      const [left, right, bottom, top, near, far] =
        [8, 12, 16, 20, 24, 28].map(read);
      const dx = right - left, dy = top - bottom, dz = far - near;
      if (!dx || !dy || !dz || ![left, right, bottom, top, near, far]
        .every(Number.isFinite)) throw new Error("Invalid GLES1 projection bounds");
      const out = identity();
      if (opcode === OP.orthof || opcode === OP.orthox) {
        out[0] = 2 / dx; out[5] = 2 / dy; out[10] = -2 / dz;
        out[12] = -(right + left) / dx;
        out[13] = -(top + bottom) / dy;
        out[14] = -(far + near) / dz;
      } else {
        if (near <= 0 || far <= 0) throw new Error("Invalid GLES1 frustum depth");
        out.fill(0);
        out[0] = 2 * near / dx; out[5] = 2 * near / dy;
        out[8] = (right + left) / dx;
        out[9] = (top + bottom) / dy;
        out[10] = -(far + near) / dz; out[11] = -1;
        out[14] = -2 * far * near / dz;
      }
      mul(out);
      break;
    }
    case OP.loadMatrixx:
    case OP.multMatrixx: {
      fixed(76);
      if (view.getUint32(8, true) !== 64) throw new Error("Invalid fixed matrix payload");
      const values = Float32Array.from({ length: 16 }, (_, index) => x(12 + index * 4));
      if (opcode === OP.loadMatrixx) renderer.matrices.set(renderer.matrixMode, values);
      else mul(values);
      break;
    }
    case OP.translatex:
    case OP.scalex: {
      fixed(20);
      const out = identity();
      if (opcode === OP.translatex) {
        out[12] = x(8); out[13] = x(12); out[14] = x(16);
      } else {
        out[0] = x(8); out[5] = x(12); out[10] = x(16);
      }
      mul(out);
      break;
    }
    case OP.rotatex: {
      fixed(24);
      const angle = x(8) * Math.PI / 180;
      let xx = x(12), yy = x(16), zz = x(20);
      const magnitude = Math.hypot(xx, yy, zz);
      if (!magnitude || !Number.isFinite(magnitude)) throw new Error("Invalid GLES1 rotation axis");
      xx /= magnitude; yy /= magnitude; zz /= magnitude;
      const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
      mul(new Float32Array([
        t*xx*xx+c, t*xx*yy+zz*s, t*xx*zz-yy*s, 0,
        t*xx*yy-zz*s, t*yy*yy+c, t*yy*zz+xx*s, 0,
        t*xx*zz+yy*s, t*yy*zz-xx*s, t*zz*zz+c, 0,
        0, 0, 0, 1,
      ]));
      break;
    }
    }
    return true;
  }
  const api = { OP, executeTransform };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLGLES1Transform = api;
})(typeof window !== "undefined" ? window : globalThis);
