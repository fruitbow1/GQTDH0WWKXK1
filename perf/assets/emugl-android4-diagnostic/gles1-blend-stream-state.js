"use strict";

// Restore GLES1 state when guest HostConnections share one WebGL2 context.
// Capture a packet only after its normal decoder succeeds. A stream can then
// resume drawing without repeating the state calls it issued earlier.
(function(root) {
  // Pinned KitKat GLESv1_enc/gl_enc.cpp: opcode + length + 32-bit arguments.
  const OP = Object.freeze({ clearDepthf: 1026, lineWidth: 1043,
    polygonOffset: 1054, clearStencil: 1072,
    blendFunc: 1066, colorMask: 1076, depthFunc: 1085,
    depthMask: 1086, disable: 1088, enable: 1092,
    frontFace: 1098, polygonOffsetx: 1140, scissor: 1148,
    stencilFunc: 1150, stencilMask: 1151, stencilOp: 1152 });
  const GL = Object.freeze({
    BLEND: 0x0be2, CULL_FACE: 0x0b44, DEPTH_TEST: 0x0b71,
    DITHER: 0x0bd0, SCISSOR_TEST: 0x0c11,
    STENCIL_TEST: 0x0b90, POLYGON_OFFSET_FILL: 0x8037,
    LESS: 0x0201, CCW: 0x0901,
  });
  const CAPS = Object.freeze([
    GL.BLEND, GL.CULL_FACE, GL.DEPTH_TEST, GL.DITHER, GL.SCISSOR_TEST,
    GL.STENCIL_TEST, GL.POLYGON_OFFSET_FILL,
  ]);
  const CAP_SET = new Set(CAPS);
  const LENGTHS = Object.freeze({ [OP.clearDepthf]: 12,
    [OP.polygonOffset]: 16, [OP.polygonOffsetx]: 16,
    [OP.clearStencil]: 12, [OP.stencilFunc]: 20,
    [OP.stencilMask]: 12, [OP.stencilOp]: 20,
    [OP.lineWidth]: 12, [OP.blendFunc]: 16, [OP.colorMask]: 12,
    [OP.depthFunc]: 12, [OP.depthMask]: 9, [OP.disable]: 12,
    [OP.enable]: 12, [OP.frontFace]: 12, [OP.scissor]: 24 });

  class GLES1BlendStreamState {
    constructor(gl, maxContexts = 64) {
      if (!gl || !Number.isInteger(maxContexts) || maxContexts < 1) {
        throw new Error("WebGL2 context and positive context limit required");
      }
      this.gl = gl;
      this.maxContexts = maxContexts;
      this.contexts = new Map();
      this.active = null;
    }

    capture(key, opcode, view, length = view?.byteLength) {
      if (!(opcode in LENGTHS)) return false;
      if (typeof key !== "string" || !key || !(view instanceof DataView) ||
          view.byteLength < length || length !== LENGTHS[opcode] ||
          view.getUint32(0, true) !== opcode || view.getUint32(4, true) !== length) {
        throw new Error("Malformed GLES1 state packet or context key");
      }
      const capability = opcode === OP.enable || opcode === OP.disable;
      const cap = capability ? view.getUint32(8, true) : 0;
      if (capability && !CAP_SET.has(cap)) return false;
      let context = this.contexts.get(key);
      if (!context) {
        if (this.contexts.size >= this.maxContexts) {
          throw new Error("GLES1 replay context limit exceeded");
        }
        context = { caps: new Map(), blend: null, colorMask: null,
          depthMask: null, scissor: null, depthFunc: null,
          frontFace: null, lineWidth: null, clearDepth: null,
          polygonOffset: null, clearStencil: null,
          stencilFunc: null, stencilMask: null, stencilOp: null };
        this.contexts.set(key, context);
      }
      if (opcode === OP.blendFunc) {
        context.blend = [view.getUint32(8, true), view.getUint32(12, true)];
      } else if (opcode === OP.colorMask) {
        context.colorMask = [8, 9, 10, 11].map(at => view.getUint8(at) !== 0);
      } else if (opcode === OP.depthMask) {
        context.depthMask = view.getUint8(8) !== 0;
      } else if (opcode === OP.scissor) {
        context.scissor = [8, 12, 16, 20].map(at => view.getInt32(at, true));
      } else if (opcode === OP.depthFunc) {
        context.depthFunc = view.getUint32(8, true);
      } else if (opcode === OP.frontFace) {
        context.frontFace = view.getUint32(8, true);
      } else if (opcode === OP.lineWidth) {
        context.lineWidth = view.getFloat32(8, true);
      } else if (opcode === OP.clearDepthf) {
        context.clearDepth = view.getFloat32(8, true);
      } else if (opcode === OP.polygonOffset || opcode === OP.polygonOffsetx) {
        const value = at => opcode === OP.polygonOffset
          ? view.getFloat32(at, true) : view.getInt32(at, true) / 65536;
        context.polygonOffset = [value(8), value(12)];
      } else if (opcode === OP.clearStencil) {
        context.clearStencil = view.getInt32(8, true);
      } else if (opcode === OP.stencilFunc) {
        context.stencilFunc = [view.getUint32(8, true),
          view.getInt32(12, true), view.getUint32(16, true)];
      } else if (opcode === OP.stencilMask) {
        context.stencilMask = view.getUint32(8, true);
      } else if (opcode === OP.stencilOp) {
        context.stencilOp = [view.getUint32(8, true),
          view.getUint32(12, true), view.getUint32(16, true)];
      } else {
        context.caps.set(cap, opcode === OP.enable);
      }
      return true;
    }

    activate(key) {
      if (typeof key !== "string" || !key) throw new Error("Context key required");
      if (this.active === key) return false;
      const context = this.contexts.get(key);
      for (const cap of CAPS) {
        const enabled = context?.caps.has(cap)
          ? context.caps.get(cap) : cap === GL.DITHER;
        this.gl[enabled ? "enable" : "disable"](cap);
      }
      const blend = context?.blend || [this.gl.ONE, this.gl.ZERO];
      // GLES1 glBlendFunc sets both RGB and alpha factors. This also clears a
      // GLES2 stream's previous glBlendFuncSeparate before the GLES1 draw.
      this.gl.blendFunc(blend[0], blend[1]);
      this.gl.colorMask(...(context?.colorMask || [true, true, true, true]));
      this.gl.depthMask(context?.depthMask ?? true);
      this.gl.scissor(...(context?.scissor ||
        [0, 0, this.gl.drawingBufferWidth, this.gl.drawingBufferHeight]));
      this.gl.depthFunc(context?.depthFunc ?? GL.LESS);
      this.gl.frontFace(context?.frontFace ?? GL.CCW);
      this.gl.lineWidth(context?.lineWidth ?? 1);
      this.gl.clearDepth(context?.clearDepth ?? 1);
      this.gl.polygonOffset(...(context?.polygonOffset || [0, 0]));
      this.gl.clearStencil(context?.clearStencil ?? 0);
      this.gl.stencilFunc(...(context?.stencilFunc || [this.gl.ALWAYS, 0, 0xffffffff]));
      this.gl.stencilMask(context?.stencilMask ?? 0xffffffff);
      this.gl.stencilOp(...(context?.stencilOp || [this.gl.KEEP, this.gl.KEEP,
        this.gl.KEEP]));
      this.active = key;
      return true;
    }

    invalidate() { this.active = null; }

    forget(key) {
      this.contexts.delete(key);
      if (this.active === key) this.invalidate();
    }
  }

  const api = { GLES1BlendStreamState, GL, OP };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLGLES1BlendStreamState = api;
})(typeof window !== "undefined" ? window : globalThis);
