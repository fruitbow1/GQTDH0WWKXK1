"use strict";

// One KitKat HostConnection byte stream can carry GLESv1 and renderControl
// opcodes. This proof shares the same WebGL2 context and raw reply callback.
(function(root) {
  const gles = typeof module !== "undefined" && module.exports
    ? require("./gles1-extended.js") : root.EmuGLExtended;
  const control = typeof module !== "undefined" && module.exports
    ? require("./render-control-wire.js") : root.EmuGLRenderControl;
  const gles2 = typeof module !== "undefined" && module.exports
    ? require("./gles2-wire.js") : root.EmuGLGLES2;
  const streamState = typeof module !== "undefined" && module.exports
    ? require("./gles2-stream-state.js") : root.EmuGLGLES2StreamState;
  const gles1StreamState = typeof module !== "undefined" && module.exports
    ? require("./gles1-blend-stream-state.js") : root.EmuGLGLES1BlendStreamState;
  const disposal = typeof module !== "undefined" && module.exports
    ? require("./emugl-resource-disposal.js") : root.EmuGLResourceDisposal;
  const base = typeof module !== "undefined" && module.exports
    ? require("./emugl-wire.js") : root.EmuGLWire;
  // Fixed KitKat emugen opcodes. Keep these independent of the browser test
  // harness's small renderer stubs, which need not export their OP tables.
  const GLES1_DRAWS = new Set([1090, 1182, 1183,
    1189, 1190, 1191, 1192, 1193, 1194, 1195, 1196]);
  const GLES2_DRAWS = new Set([2088, 2251, 2252]);
  const GLES1_IMAGES = new Set([1158, 1163, 1078]);
  const GLES2_IMAGES = new Set([2069, 2153, 2158]);
  class EmuGLSession extends gles.ExtendedGLES1WireRenderer {
    constructor(gl, onReply, options) {
      super(gl, onReply);
      if (Number.isSafeInteger(options?.maxPacket) &&
          options.maxPacket >= this.maxPacket && options.maxPacket <= 16 * 1024 * 1024) {
        this.maxPacket = options.maxPacket;
      }
      this.renderControl = options?.sharedRenderControl ||
        new control.RenderControlWire(gl, onReply, options);
      this.gles2 = new gles2.GLES2WireRenderer(gl, onReply,
        () => this.renderControl.bindGuestDefaultFramebuffer());
      // The stream parser caps ordinary packets at maxPacket, but admits
      // texture images with up to 16 MiB of pixels plus their 44-byte header.
      // Keep the GLES2 decoder's matching 16 MiB pixel limit. Deriving it
      // from maxPacket would reject a valid 4 MiB upload by exactly 44 bytes.
      this.streamId = options?.streamId ?? 0;
      this.gles2StreamState = options?.sharedGLES2StreamState ||
        new streamState.GLES2StreamState(gl);
      this.gles2StateKeys = new Set();
      this.gles1StreamState = options?.sharedGLES1StreamState ||
        new gles1StreamState.GLES1BlendStreamState(gl);
      this.gles1StateKeys = new Set();
      // GL_FRAMEBUFFER_BINDING is per guest EGL context, even though every
      // HostConnection is decoded into one host WebGL2 context.
      this.gles1FramebufferByContext = new Map();
      this.gles2FramebufferByContext = new Map();
      this.currentColorBuffer = 0;
      this.currentContext = 0;
      this.currentDrawSurface = 0;
      this.clearColor = [0, 0, 0, 0];
      this.viewport = [0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight];
      // The host WebGL context is shared, but these values belong to the
      // selected guest EGL context, including contexts on one HostConnection.
      this.drawStateByContext = new Map();
      this.opcodeCounts = Object.create(null);
      this.wireBytes = 0;
      this.textureUploadBytes = 0;
      this.readbackBytes = 0;
      this.decodeWallMs = 0;
      this.presentTimes = [];
      this.liveTextureScratch = [];
    }
    get gles2ShaderCompileCount() { return this.gles2.shaderCompileCount; }
    get gles2ShaderCompileWallMs() { return this.gles2.shaderCompileWallMs; }
    get gles2ShaderCompileMaxWallMs() { return this.gles2.shaderCompileMaxWallMs; }
    get gles2ShaderLinkCount() { return this.gles2.shaderLinkCount; }
    get gles2ShaderLinkWallMs() { return this.gles2.shaderLinkWallMs; }
    get gles2ShaderLinkMaxWallMs() { return this.gles2.shaderLinkMaxWallMs; }
    gles2StateKey() {
      const key = `${this.streamId}:${this.currentContext}`;
      this.gles2StateKeys.add(key);
      return key;
    }
    gles1StateKey() {
      const key = `${this.streamId}:${this.currentContext}`;
      this.gles1StateKeys.add(key);
      return key;
    }
    currentDrawState() {
      const states = this.drawStateByContext || (this.drawStateByContext = new Map());
      let state = states.get(this.currentContext);
      if (!state) {
        state = { clearColor: [0, 0, 0, 0],
          viewport: [0, 0, this.gl.drawingBufferWidth, this.gl.drawingBufferHeight] };
        states.set(this.currentContext, state);
      }
      return state;
    }
    restoreDrawState() {
      const state = this.currentDrawState();
      this.clearColor = state.clearColor;
      this.viewport = state.viewport;
      this.gl.clearColor(...state.clearColor);
      this.gl.viewport(...state.viewport);
    }
    restoreGuestFramebuffer() {
      this.renderControl.bindGuestDefaultFramebuffer();
      const context = this.renderControl.contexts.get(this.currentContext);
      const contextVersion = context?.version || 1;
      this.gles2.useShaderObjects?.(contextVersion === 2 ? context.shareGroup : null,
        contextVersion === 2 ? context : null);
      const framebufferId = contextVersion === 2
        ? this.gles2FramebufferByContext.get(this.currentContext) || 0
        : this.gles1FramebufferByContext.get(this.currentContext) || 0;
      // The GLES2 wire renderer is shared by contexts on this HostConnection.
      // Its guest-name query must follow the selected EGL context as well.
      if (contextVersion === 2) this.gles2.boundFramebuffer = framebufferId;
      if (framebufferId) {
        const framebuffers = contextVersion === 2 ? this.gles2.framebuffers : this.framebuffers;
        const framebuffer = framebuffers.get(framebufferId);
        if (!framebuffer) throw new Error("Missing current GLES framebuffer");
        this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, framebuffer);
      }
      return contextVersion;
    }
    restoreGLES1TextureBindings() {
      const gl = this.gl;
      for (let unit = 0; unit < this.multiTexture.units.length; unit++) {
        const id = this.multiTexture.units[unit].boundTexture;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, id ? this.textures.get(id) || null : null);
      }
      gl.activeTexture(gl.TEXTURE0 + this.multiTexture.active);
    }
    refreshGLES2LiveImages() {
      const textures = this.liveTextureScratch || (this.liveTextureScratch = []);
      textures.length = 0;
      for (const id of this.gles2.boundTextures || []) {
        if (id) textures.push(this.gles2.textures.get(id));
      }
      this.renderControl.refreshLiveColorImages?.(textures,
        this.gles2.boundFramebuffer ? 0 : this.currentColorBuffer);
    }
    refreshGLES1LiveImages() {
      const textures = this.liveTextureScratch || (this.liveTextureScratch = []);
      textures.length = 0;
      for (const unit of this.multiTexture?.units || []) {
        if (unit.boundTexture) textures.push(this.textures.get(unit.boundTexture));
      }
      this.renderControl.refreshLiveColorImages?.(textures,
        this.gles1FramebufferByContext.get(this.currentContext)
          ? 0 : this.currentColorBuffer);
    }
    feed(bytes) {
      this.wireBytes += bytes.length;
      const started = performance.now();
      // One WebGL2 context backs multiple independent HostConnection byte
      // streams. The shared renderControl registry owns global color handles;
      // the stream owns its current surface and minimal GLES draw state.
      this.renderControl.onReply = this.onReply;
      this.renderControl.currentContext = this.currentContext;
      this.renderControl.currentDrawSurface = this.currentDrawSurface;
      const attached = this.renderControl.surfaces.get(this.currentDrawSurface)?.colorBuffer;
      if (attached) this.currentColorBuffer = attached;
      this.renderControl.currentColorBuffer = this.currentColorBuffer;
      const contextVersion = this.restoreGuestFramebuffer();
      if (contextVersion === 2) {
        this.gles2.restoreBufferBindings();
        if (this.gles2StreamState.activate(this.gles2StateKey())) {
          this.gles1StreamState.invalidate();
          this.gles2.restoreTextureBindings(this.gles2StreamState.maxTextureUnitUsed);
        }
      } else {
        if (this.gles1StreamState.activate(this.gles1StateKey())) {
          this.gles2StreamState.invalidate();
          // Extended GLES1 tracks each unit in multiTexture. The base
          // renderer's boundTexture field is not updated by that decoder.
          // Restore both units when another HostConnection has used WebGL.
          this.restoreGLES1TextureBindings();
        }
      }
      this.restoreDrawState();
      if (contextVersion !== 2) this.gles2StreamState.invalidate();
      try { return super.feed(bytes); }
      finally { this.decodeWallMs += performance.now() - started; }
    }
    execute(opcode, view, length) {
      this.opcodeCounts[opcode] = (this.opcodeCounts[opcode] || 0) + 1;
      if (opcode === base.OP.clearColor && length === 24) {
        this.clearColor = this.currentDrawState().clearColor =
          [8, 12, 16, 20].map(at => view.getFloat32(at, true));
      } else if (opcode === base.OP.viewport && length === 24) {
        this.viewport = this.currentDrawState().viewport =
          [8, 12, 16, 20].map(at => view.getInt32(at, true));
      } else if (opcode === gles2.OP.clearColor && length === 24) {
        this.clearColor = this.currentDrawState().clearColor =
          [8, 12, 16, 20].map(at => view.getFloat32(at, true));
      } else if (opcode === gles2.OP.viewport && length === 24) {
        this.viewport = this.currentDrawState().viewport =
          [8, 12, 16, 20].map(at => view.getInt32(at, true));
      }
      if (opcode === base.OP.texImage2D || opcode === gles.OP.texSubImage2D ||
          opcode === gles2.OP.texImage2D || opcode === gles2.OP.texSubImage2D) {
        this.textureUploadBytes += view.getUint32(40, true);
      } else if (opcode === gles.OP.compressedTexImage2D || opcode === gles2.OP.compressedTexImage2D ||
                 opcode === control.OP.updateColorBuffer) {
        this.textureUploadBytes += view.getUint32(36, true);
      }
      if (opcode >= 2048 && opcode <= 2255) {
        this.gles1StreamState.invalidate();
        const drawsBefore = this.gles2.draws, readsBefore = this.gles2.readbacks;
        const readbackSize = opcode === gles2.OP.readPixels && length >= 36
          ? view.getUint32(32, true) : 0;
        const stateKey = this.gles2StateKey();
        if (this.gles2StreamState.activate(stateKey)) {
          this.gles2.restoreTextureBindings(this.gles2StreamState.maxTextureUnitUsed);
        }
        if (GLES2_DRAWS.has(opcode)) this.refreshGLES2LiveImages();
        const executed = this.gles2.execute(opcode, view, length);
        if (GLES2_IMAGES.has(opcode) && view.getUint32(8, true) === this.gl.TEXTURE_2D) {
          this.renderControl.forgetLiveColorImage?.(
            this.gles2.textures.get(this.gles2.boundTexture));
        }
        if (opcode === gles2.OP.bindFramebuffer) {
          this.gles2FramebufferByContext.set(this.currentContext,
            this.gles2.boundFramebuffer);
        } else if (opcode === gles2.OP.deleteFramebuffers) {
          const deleted = new Set();
          for (let index = 0, count = view.getInt32(8, true); index < count; index++) {
            deleted.add(view.getUint32(16 + index * 4, true));
          }
          for (const [context, framebufferId] of this.gles2FramebufferByContext) {
            if (deleted.has(framebufferId)) this.gles2FramebufferByContext.delete(context);
          }
          // Deleting a bound WebGL FBO can unbind it. Rebind this context's
          // window surface or surviving offscreen FBO before the next draw.
          this.restoreGuestFramebuffer();
        }
        if (executed !== false) this.gles2StreamState.capture(stateKey, opcode, view, this.gles2);
        this.draws += this.gles2.draws - drawsBefore;
        this.readbacks += this.gles2.readbacks - readsBefore;
        this.readbackBytes += readbackSize;
        this.commands++;
      } else if (opcode >= 10000 && opcode <= 10025) {
        this.renderControl.execute(opcode, view, length);
        this.commands++;
        if (opcode === control.OP.readColorBuffer) {
          this.readbacks++;
          this.readbackBytes += view.getUint32(36, true);
        }
        if (opcode === control.OP.makeCurrent || opcode === control.OP.destroyContext ||
            opcode === control.OP.setWindowColorBuffer ||
            opcode === control.OP.destroyWindowSurface) {
          this.currentContext = this.renderControl.currentContext;
          this.currentDrawSurface = this.renderControl.currentDrawSurface;
          this.currentColorBuffer = this.renderControl.currentColorBuffer;
        }
        if (opcode === control.OP.destroyContext) {
          const gles1Key = `${this.streamId}:${view.getUint32(8, true)}`;
          this.gles1StreamState.forget(gles1Key);
          this.gles1StateKeys.delete(gles1Key);
          const destroyedContext = view.getUint32(8, true);
          this.gles1FramebufferByContext.delete(destroyedContext);
          this.gles2FramebufferByContext.delete(destroyedContext);
          this.drawStateByContext?.delete(destroyedContext);
          this.gles2.boundFramebuffer =
            this.gles2FramebufferByContext.get(this.currentContext) || 0;
          this.restoreGuestFramebuffer();
        }
        if (opcode === control.OP.setWindowColorBuffer || opcode === control.OP.makeCurrent) {
          // RenderControl binds guest FBO zero while changing the surface.
          // Preserve any offscreen FBO selected in this same wire batch.
          this.restoreGuestFramebuffer();
        }
        if (opcode === control.OP.makeCurrent || opcode === control.OP.destroyContext) {
          // makeCurrent can occur between GLES packets in one feed call.
          this.restoreDrawState();
        }
        if (opcode === control.OP.fbPost) {
          this.presentTimes.push(performance.now());
          if (this.presentTimes.length > 120) this.presentTimes.shift();
        }
      } else if (opcode === base.OP.bindFramebufferOES &&
                 length === 16 && view.getUint32(12, true) === 0) {
        if (view.getUint32(8, true) !== gles.GL.FRAMEBUFFER) {
          throw new Error("Unsupported guest default framebuffer target");
        }
        this.gles1FramebufferByContext.set(this.currentContext, 0);
        this.renderControl.bindGuestDefaultFramebuffer();
        this.commands++;
      } else {
        // GLES1 uses its own fixed-function shader and changes global WebGL2
        // state; the next GLES2 packet must restore that context's state.
        this.gles2StreamState.invalidate();
        const stateKey = this.gles1StateKey();
        this.gles1StreamState.activate(stateKey);
        if (GLES1_DRAWS.has(opcode)) this.refreshGLES1LiveImages();
        super.execute(opcode, view, length);
        if (GLES1_IMAGES.has(opcode)) {
          const id = this.multiTexture?.units?.[this.multiTexture.active]?.boundTexture;
          if (id) this.renderControl.forgetLiveColorImage?.(this.textures.get(id));
        }
        this.gles1StreamState.capture(stateKey, opcode, view, length);
        if (opcode === base.OP.bindFramebufferOES) {
          this.gles1FramebufferByContext.set(this.currentContext, view.getUint32(12, true));
        } else if (opcode === gles.OP.deleteFramebuffersOES) {
          const count = view.getInt32(8, true);
          const deleted = new Set();
          for (let index = 0; index < count; index++) {
            deleted.add(view.getUint32(16 + index * 4, true));
          }
          for (const [context, framebufferId] of this.gles1FramebufferByContext) {
            if (deleted.has(framebufferId)) this.gles1FramebufferByContext.delete(context);
          }
          if (deleted.size) this.restoreGuestFramebuffer();
        }
        if (opcode === base.OP.readPixels) this.readbackBytes += 4;
      }
    }
    destroy() {
      for (const key of this.gles2StateKeys) this.gles2StreamState.forget(key);
      this.gles2StateKeys.clear();
      for (const key of this.gles1StateKeys) this.gles1StreamState.forget(key);
      this.gles1StateKeys.clear();
      this.gles2.useShaderObjects?.();
      disposal.disposeSession(this);
    }
  }
  function createSharedSessionFactory(gl, options = {}) {
    const RenderControlClass = options.renderControlClass || control.RenderControlWire;
    if (typeof RenderControlClass !== "function") {
      throw new TypeError("Render control class must be a constructor");
    }
    const sharedRenderControl = new RenderControlClass(gl, () => {}, options);
    const sharedGLES2StreamState = new streamState.GLES2StreamState(gl);
    const sharedGLES1StreamState = new gles1StreamState.GLES1BlendStreamState(gl);
    const createSession = (streamId, onReply) => {
      const session = new EmuGLSession(gl, onReply,
        { ...options, streamId, sharedRenderControl,
          sharedGLES2StreamState, sharedGLES1StreamState });
      sharedRenderControl.installOnSession?.(session);
      return session;
    };
    createSession.renderControl = sharedRenderControl;
    return createSession;
  }
  const api = { EmuGLSession, createSharedSessionFactory };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLSession = api;
})(typeof window !== "undefined" ? window : globalThis);
