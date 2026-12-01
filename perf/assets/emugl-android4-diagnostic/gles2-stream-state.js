"use strict";

// WebGL contexts cannot share textures, so the proof hosts independent guest
// HostConnections on one WebGL2 context. Restore persistent GLES2 draw state
// when their packets interleave. Texture/FBO, viewport and clear color are
// are rebound by EmuGLSession; this covers shader/capability state and tracks
// the highest texture unit that must be cleared when another stream resumes.
(function(root) {
  const state = typeof module !== "undefined" && module.exports
    ? require("./gles2-state-extended.js") : root.EmuGLGLES2State;

  const OP = Object.freeze({
    activeTexture: 2048, bindRenderbuffer: 2053,
    blendFunc: 2058, clearColor: 2064, deleteProgram: 2078,
    deleteRenderbuffers: 2079,
    disable: 2086, enable: 2090, scissor: 2144, useProgram: 2178,
  });
  const ACTIONS = new Set(["generateMipmap", "pixelStorei", "hint"]);
  // GLES1 uses the same host WebGL context. A GLES2 context may never send
  // these calls itself, so its ordinary touched-key replay cannot undo a
  // previous GLES1 app's scissor, masks or blend state.
  const GLES1_SHARED_DEFAULTS = Object.freeze([
    "cap:3042", "cap:2884", "cap:2929", "cap:3024", "cap:3089",
    "cap:2960", "cap:32823",
    "blendFunc", "blendFuncSeparate", "colorMask", "depthMask", "scissor",
    "depthFunc", "frontFace", "lineWidth", "clearDepth",
    "polygonOffset", "clearStencil", "stencilFunc", "stencilMask", "stencilOp",
  ]);
  const GLES1_SHARED_DEFAULT_SET = new Set(GLES1_SHARED_DEFAULTS);

  function argsFrom(view, types) {
    const args = [];
    let at = 8;
    for (const type of types) {
      args.push(type === "f" ? view.getFloat32(at, true)
        : type === "i" ? view.getInt32(at, true)
        : type === "b" ? view.getUint8(at) !== 0
        : view.getUint32(at, true));
      at += type === "b" ? 1 : 4;
    }
    return args;
  }

  function defaultCall(gl, key) {
    if (key.startsWith("cap:")) {
      const cap = Number(key.slice(4));
      gl[cap === gl.DITHER ? "enable" : "disable"](cap);
      return;
    }
    if (key.startsWith("attrib:")) {
      gl.vertexAttrib4f(Number(key.slice(7)), 0, 0, 0, 1);
      return;
    }
    const methods = {
      useProgram: ["useProgram", null],
      bindRenderbuffer: ["bindRenderbuffer", gl.RENDERBUFFER, null],
      blendFunc: ["blendFunc", gl.ONE, gl.ZERO],
      blendFuncSeparate: ["blendFuncSeparate", gl.ONE, gl.ZERO, gl.ONE, gl.ZERO],
      blendEquation: ["blendEquation", gl.FUNC_ADD],
      blendEquationSeparate: ["blendEquationSeparate", gl.FUNC_ADD, gl.FUNC_ADD],
      blendColor: ["blendColor", 0, 0, 0, 0],
      colorMask: ["colorMask", true, true, true, true],
      cullFace: ["cullFace", gl.BACK],
      depthFunc: ["depthFunc", gl.LESS],
      depthMask: ["depthMask", true],
      depthRange: ["depthRange", 0, 1],
      frontFace: ["frontFace", gl.CCW],
      lineWidth: ["lineWidth", 1],
      polygonOffset: ["polygonOffset", 0, 0],
      sampleCoverage: ["sampleCoverage", 1, false],
      scissor: ["scissor", 0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight],
      stencilFunc: ["stencilFunc", gl.ALWAYS, 0, 0xffffffff],
      stencilMask: ["stencilMask", 0xffffffff],
      stencilOp: ["stencilOp", gl.KEEP, gl.KEEP, gl.KEEP],
      clearDepth: ["clearDepth", 1],
      clearStencil: ["clearStencil", 0],
    };
    let call = methods[key];
    if (!call && key.startsWith("stencilFuncSeparate:")) {
      call = ["stencilFuncSeparate", Number(key.split(":")[1]), gl.ALWAYS, 0, 0xffffffff];
    } else if (!call && key.startsWith("stencilMaskSeparate:")) {
      call = ["stencilMaskSeparate", Number(key.split(":")[1]), 0xffffffff];
    } else if (!call && key.startsWith("stencilOpSeparate:")) {
      call = ["stencilOpSeparate", Number(key.split(":")[1]),
              gl.KEEP, gl.KEEP, gl.KEEP];
    }
    if (call) gl[call[0]](...call.slice(1));
  }

  class GLES2StreamState {
    constructor(gl) {
      this.gl = gl;
      this.streams = new Map();
      this.touched = new Set();
      this.active = null;
      this.gles1Dirty = false;
      this.sequence = 0;
      // GLES1 can use units 0 and 1 on the same WebGL2 context. Clear both
      // when a GLES2 stream resumes, even if it has only selected unit 0.
      this.maxTextureUnitUsed = 1;
    }
    capture(streamId, opcode, view, renderer) {
      let key, method, args;
      if (opcode === OP.activeTexture) {
        this.maxTextureUnitUsed = Math.max(this.maxTextureUnitUsed,
          view.getUint32(8, true) - this.gl.TEXTURE0);
        return;
      } else if (opcode === OP.useProgram) {
        const id = view.getUint32(8, true);
        key = method = "useProgram";
        args = [id ? renderer.programs.get(id) : null];
        if (id && !args[0]) throw new Error("Unknown GLES2 program for replay");
      } else if (opcode === OP.bindRenderbuffer) {
        const id = view.getUint32(12, true);
        key = method = "bindRenderbuffer";
        args = [this.gl.RENDERBUFFER,
          id ? renderer.renderbuffers.get(id) : null];
        if (id && !args[1]) throw new Error("Unknown GLES2 renderbuffer for replay");
      } else if (opcode === OP.enable || opcode === OP.disable) {
        const cap = view.getUint32(8, true);
        key = "cap:" + cap;
        method = opcode === OP.enable ? "enable" : "disable";
        args = [cap];
      } else if (opcode === OP.blendFunc) {
        key = method = "blendFunc";
        args = [view.getUint32(8, true), view.getUint32(12, true)];
      } else if (opcode === OP.scissor) {
        key = method = "scissor";
        args = [8, 12, 16, 20].map(at => view.getInt32(at, true));
      } else if (opcode >= 2180 && opcode <= 2187) {
        // Generic attribute values are WebGL context state, not VAO state.
        // Keep each index separate so Browser and Android UI streams cannot
        // inherit one another's constant colors or coordinates.
        const index = view.getUint32(8, true);
        const components = 1 + ((opcode - 2180) >> 1);
        const offset = opcode & 1 ? 16 : 12;
        const values = [0, 0, 0, 1];
        for (let n = 0; n < components; n++) {
          values[n] = view.getFloat32(offset + n * 4, true);
        }
        key = "attrib:" + index;
        method = "vertexAttrib4f";
        args = [index, ...values];
      } else if (opcode === OP.deleteProgram) {
        const records = this.streams.get(streamId);
        const old = records?.get("useProgram");
        if (old?.programId === view.getUint32(8, true)) {
          records.delete("useProgram");
          this.rebuildTouched();
        }
        return;
      } else if (opcode === OP.deleteRenderbuffers) {
        const records = this.streams.get(streamId);
        const old = records?.get("bindRenderbuffer");
        const count = view.getInt32(8, true);
        for (let index = 0; old && index < count; index++) {
          if (old.renderbufferId === view.getUint32(16 + index * 4, true)) {
            records.delete("bindRenderbuffer");
            this.rebuildTouched();
            break;
          }
        }
        return;
      } else {
        const spec = state.SPEC[opcode];
        if (!spec || !spec[0] || ACTIONS.has(spec[0])) return;
        [method] = spec;
        args = argsFrom(view, spec[1]);
        key = method;
        if (method.endsWith("Separate") && method.startsWith("stencil")) {
          key += ":" + args[0];
        }
      }
      let records = this.streams.get(streamId);
      if (!records) { records = new Map(); this.streams.set(streamId, records); }
      if (!records.has(key) && records.size >= 64) {
        throw new Error("GLES2 stream state exceeds bounded replay slots");
      }
      records.set(key, { sequence: ++this.sequence, method, args,
                         programId: opcode === OP.useProgram ? view.getUint32(8, true) : 0,
                         renderbufferId: opcode === OP.bindRenderbuffer
                           ? view.getUint32(12, true) : 0 });
      this.touched.add(key);
    }
    activate(streamId) {
      if (this.active === streamId) return false;
      const gl = this.gl;
      if (this.gles1Dirty) {
        for (const key of GLES1_SHARED_DEFAULTS) defaultCall(gl, key);
      }
      for (const key of this.touched) {
        if (!this.gles1Dirty || !GLES1_SHARED_DEFAULT_SET.has(key)) {
          defaultCall(gl, key);
        }
      }
      const records = this.streams.get(streamId);
      if (records) {
        for (const { method, args } of [...records.values()].sort((a, b) =>
          a.sequence - b.sequence)) gl[method](...args);
      }
      this.active = streamId;
      this.gles1Dirty = false;
      return true;
    }
    invalidate() { this.active = null; this.gles1Dirty = true; }
    rebuildTouched() {
      this.touched.clear();
      for (const records of this.streams.values()) {
        for (const key of records.keys()) this.touched.add(key);
      }
    }
    forget(streamId) {
      this.streams.delete(streamId);
      this.rebuildTouched();
      if (this.active === streamId) this.invalidate();
    }
  }

  const api = { GLES2StreamState, OP };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLGLES2StreamState = api;
})(typeof window !== "undefined" ? window : globalThis);
