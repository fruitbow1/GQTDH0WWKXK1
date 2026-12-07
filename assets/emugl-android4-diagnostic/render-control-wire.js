"use strict";

// KitKat AOSP renderControl protocol subset plus Marshmallow's
// rcOpenColorBuffer2. Packet layouts are from the matching generated encoders.
// The baseline advertises one RGBA8888 EGL config. An opt-in second RGB565
// config tests legacy games that require exact component sizes.
(function(root) {
  const OP = Object.freeze({
    getRendererVersion: 10000, getEGLVersion: 10001,
    queryEGLString: 10002, getGLString: 10003,
    getNumConfigs: 10004, getConfigs: 10005,
    chooseConfig: 10006, getFBParam: 10007,
    createContext: 10008, destroyContext: 10009,
    createWindowSurface: 10010, destroyWindowSurface: 10011,
    createColorBuffer: 10012, openColorBuffer: 10013,
    closeColorBuffer: 10014, setWindowColorBuffer: 10015,
    flushWindowColorBuffer: 10016, makeCurrent: 10017,
    fbPost: 10018, fbSetSwapInterval: 10019,
    bindTexture: 10020, bindRenderbuffer: 10021,
    colorBufferCacheFlush: 10022, readColorBuffer: 10023,
    updateColorBuffer: 10024, openColorBuffer2: 10025,
  });
  const EGL = Object.freeze({
    DEPTH_SIZE: 0x3025, STENCIL_SIZE: 0x3026,
    RENDERABLE_TYPE: 0x3040, SURFACE_TYPE: 0x3033,
    CONFIG_ID: 0x3028, BUFFER_SIZE: 0x3020,
    ALPHA_SIZE: 0x3021, BLUE_SIZE: 0x3022,
    GREEN_SIZE: 0x3023, RED_SIZE: 0x3024,
    CONFIG_CAVEAT: 0x3027, LEVEL: 0x3029,
    MAX_PBUFFER_HEIGHT: 0x302a, MAX_PBUFFER_PIXELS: 0x302b,
    MAX_PBUFFER_WIDTH: 0x302c, NATIVE_RENDERABLE: 0x302d,
    NATIVE_VISUAL_ID: 0x302e, NATIVE_VISUAL_TYPE: 0x302f,
    SAMPLES: 0x3031, SAMPLE_BUFFERS: 0x3032,
    TRANSPARENT_TYPE: 0x3034, TRANSPARENT_BLUE_VALUE: 0x3035,
    TRANSPARENT_GREEN_VALUE: 0x3036, TRANSPARENT_RED_VALUE: 0x3037,
    BIND_TO_TEXTURE_RGB: 0x3039, BIND_TO_TEXTURE_RGBA: 0x303a,
    MIN_SWAP_INTERVAL: 0x303b, MAX_SWAP_INTERVAL: 0x303c,
    LUMINANCE_SIZE: 0x303d, ALPHA_MASK_SIZE: 0x303e,
    COLOR_BUFFER_TYPE: 0x303f, CONFORMANT: 0x3042,
    NONE: 0x3038, RGB_BUFFER: 0x308e,
    OPENGL_ES_BIT: 1, PBUFFER_BIT: 1, WINDOW_BIT: 4,
    VENDOR: 0x3053, VERSION: 0x3054,
    EXTENSIONS: 0x3055, CLIENT_APIS: 0x308d,
  });
  const FB = Object.freeze({ WIDTH: 1, HEIGHT: 2, XDPI: 3,
                             YDPI: 4, FPS: 5, MIN_SWAP_INTERVAL: 6,
                             MAX_SWAP_INTERVAL: 7 });
  // KitKat eglDisplay maps its RGB565 EGL config to this GLES extension
  // internal format before calling rcCreateColorBuffer for a pbuffer.
  const GL_RGB565_OES = 0x8d62;
  // Same ordering as KitKat host/libs/libOpenglRender/FBConfig.cpp.
  const CONFIG_ATTRS = Object.freeze([
    EGL.DEPTH_SIZE, EGL.STENCIL_SIZE, EGL.RENDERABLE_TYPE,
    EGL.SURFACE_TYPE, EGL.CONFIG_ID, EGL.BUFFER_SIZE,
    EGL.ALPHA_SIZE, EGL.BLUE_SIZE, EGL.GREEN_SIZE, EGL.RED_SIZE,
    EGL.CONFIG_CAVEAT, EGL.LEVEL, EGL.MAX_PBUFFER_HEIGHT,
    EGL.MAX_PBUFFER_PIXELS, EGL.MAX_PBUFFER_WIDTH,
    EGL.NATIVE_RENDERABLE, EGL.NATIVE_VISUAL_ID,
    EGL.NATIVE_VISUAL_TYPE, EGL.SAMPLES, EGL.SAMPLE_BUFFERS,
    EGL.TRANSPARENT_TYPE, EGL.TRANSPARENT_BLUE_VALUE,
    EGL.TRANSPARENT_GREEN_VALUE, EGL.TRANSPARENT_RED_VALUE,
    EGL.BIND_TO_TEXTURE_RGB, EGL.BIND_TO_TEXTURE_RGBA,
    EGL.MIN_SWAP_INTERVAL, EGL.MAX_SWAP_INTERVAL,
    EGL.LUMINANCE_SIZE, EGL.ALPHA_MASK_SIZE,
    EGL.COLOR_BUFFER_TYPE, EGL.CONFORMANT,
  ]);
  function wordBytes(values) {
    const bytes = new Uint8Array(values.length * 4);
    const view = new DataView(bytes.buffer);
    values.forEach((value, index) => view.setInt32(index * 4, value | 0, true));
    return bytes;
  }
  function stringBytes(value, size) {
    const bytes = new Uint8Array(size);
    if (size) {
      const encoded = new TextEncoder().encode(value + "\0");
      bytes.set(encoded.subarray(0, size));
    }
    return bytes;
  }
  function concatenate(...parts) {
    const bytes = new Uint8Array(parts.reduce((sum, item) => sum + item.length, 0));
    let offset = 0;
    for (const item of parts) { bytes.set(item, offset); offset += item.length; }
    return bytes;
  }

  function reversePixelRows(pixels, rowBytes, height) {
    if (height <= 1) return pixels;
    const reversed = new Uint8Array(pixels.length);
    for (let row = 0; row < height; row++) {
      const source = row * rowBytes;
      reversed.set(pixels.subarray(source, source + rowBytes),
                   (height - 1 - row) * rowBytes);
    }
    return reversed;
  }

  class RenderControlWire {
    constructor(gl, onReply, options = {}) {
      if (!gl) throw new Error("WebGL2 context required");
      this.gl = gl;
      this.onReply = onReply;
      this.allowGLES2 = options.allowGLES2 === true;
      this.rgb565Config = options.rgb565Config === true;
      // Debug-only comparison for Android gralloc's top-down software buffers.
      // GLES-rendered color buffers and fbPost retain their existing origin.
      this.normalizeCpuColorBufferY = options.normalizeCpuColorBufferY === true;
      this.width = options.width || gl.drawingBufferWidth;
      this.height = options.height || gl.drawingBufferHeight;
      this.contexts = new Map();
      this.surfaces = new Map();
      this.colorBuffers = new Map();
      this.colorBufferPixels = 0;
      this.depthStencilPixels = 0;
      this.maxColorBufferPixels = Number.isSafeInteger(options.maxColorBufferPixels) &&
        options.maxColorBufferPixels > 0 ? options.maxColorBufferPixels : 16 * 1024 * 1024;
      this.maxDepthStencilPixels = Number.isSafeInteger(options.maxDepthStencilPixels) &&
        options.maxDepthStencilPixels > 0 ? options.maxDepthStencilPixels : 4 * 1024 * 1024;
      // Independent guest HostConnections can deliver gralloc's unregister
      // before another process's register for the same exported handle. The
      // default keeps KitKat's immediate deletion; the browser GPU path opts
      // into a short, bounded handoff window.
      this.zeroRefGraceMs = Number.isFinite(options.zeroRefGraceMs) &&
        options.zeroRefGraceMs >= 0 ? options.zeroRefGraceMs : 0;
      this.now = typeof options.now === "function" ? options.now : () => performance.now();
      this.nextContext = 1;
      this.nextSurface = 1;
      this.nextColorBuffer = 1;
      this.currentContext = 0;
      this.currentDrawSurface = 0;
      this.currentColorBuffer = 0;
      this.presentedColorBuffer = 0;
      this.textureCopyFramebuffer = null;
      // Android's rcBindTexture creates an EGLImage alias, so a texture that
      // SurfaceFlinger already bound must see later producer buffer writes.
      // WebGL2 cannot alias texture storage across these guest objects; keep
      // a weak binding and refresh its GPU snapshot when the source changes.
      this.liveColorImages = new WeakMap();
      this.liveImageRefreshCopies = 0;
      this.presents = 0;
      this.presentWallMs = 0;
      this.surfacePreserveCopies = 0;
      this.configValues = new Map([
        [EGL.DEPTH_SIZE, 24], [EGL.STENCIL_SIZE, 8],
        [EGL.RENDERABLE_TYPE, EGL.OPENGL_ES_BIT | (this.allowGLES2 ? 4 : 0)],
        [EGL.SURFACE_TYPE, EGL.PBUFFER_BIT | EGL.WINDOW_BIT],
        [EGL.CONFIG_ID, 1], [EGL.BUFFER_SIZE, 32],
        [EGL.ALPHA_SIZE, 8], [EGL.BLUE_SIZE, 8],
        [EGL.GREEN_SIZE, 8], [EGL.RED_SIZE, 8],
        [EGL.CONFIG_CAVEAT, EGL.NONE], [EGL.LEVEL, 0],
        [EGL.MAX_PBUFFER_HEIGHT, this.height],
        [EGL.MAX_PBUFFER_PIXELS, this.width * this.height],
        [EGL.MAX_PBUFFER_WIDTH, this.width],
        [EGL.NATIVE_RENDERABLE, 0], [EGL.NATIVE_VISUAL_ID, 1],
        [EGL.NATIVE_VISUAL_TYPE, EGL.NONE],
        [EGL.SAMPLES, 0], [EGL.SAMPLE_BUFFERS, 0],
        [EGL.TRANSPARENT_TYPE, EGL.NONE],
        [EGL.TRANSPARENT_BLUE_VALUE, 0],
        [EGL.TRANSPARENT_GREEN_VALUE, 0],
        [EGL.TRANSPARENT_RED_VALUE, 0],
        [EGL.BIND_TO_TEXTURE_RGB, 0], [EGL.BIND_TO_TEXTURE_RGBA, 0],
        [EGL.MIN_SWAP_INTERVAL, 1], [EGL.MAX_SWAP_INTERVAL, 1],
        [EGL.LUMINANCE_SIZE, 0], [EGL.ALPHA_MASK_SIZE, 0],
        [EGL.COLOR_BUFFER_TYPE, EGL.RGB_BUFFER],
        [EGL.CONFORMANT, EGL.OPENGL_ES_BIT | (this.allowGLES2 ? 4 : 0)],
      ]);
      this.configs = [this.configValues];
      if (this.rgb565Config) {
        const rgb565 = new Map(this.configValues);
        for (const [key, value] of [
          [EGL.CONFIG_ID, 2], [EGL.BUFFER_SIZE, 16],
          [EGL.ALPHA_SIZE, 0], [EGL.RED_SIZE, 5],
          [EGL.GREEN_SIZE, 6], [EGL.BLUE_SIZE, 5],
          [EGL.DEPTH_SIZE, 16], [EGL.STENCIL_SIZE, 0],
          [EGL.NATIVE_VISUAL_ID, 4],
        ]) rgb565.set(key, value);
        this.configs.push(rgb565);
      }
    }

    reply(values) { this.onReply(wordBytes(values)); }
    packedConfigs() {
      return wordBytes(CONFIG_ATTRS.concat(...this.configs.map(config =>
        CONFIG_ATTRS.map(key => config.get(key)))));
    }
    bindGuestDefaultFramebuffer() {
      const color = this.colorBuffers.get(this.currentColorBuffer);
      // Each guest HostConnection retains its own current EGL surface. A
      // depth attachment evicted while another stream runs must be restored
      // when this stream resumes, even without another makeCurrent packet.
      if (color && !color.depthStencil) this.ensureDepthStencil(this.currentColorBuffer);
      this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, color ? color.framebuffer : null);
    }
    preserveWindowSurfaceColor(oldId, nextId) {
      const old = this.colorBuffers.get(oldId);
      const next = this.colorBuffers.get(nextId);
      if (!old || !next || oldId === nextId ||
          old.width !== next.width || old.height !== next.height) return false;
      const gl = this.gl;
      const previousRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      const previousDraw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      const scissorEnabled = gl.isEnabled?.(gl.SCISSOR_TEST) === true;
      try {
        if (scissorEnabled) gl.disable(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, old.framebuffer);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, next.framebuffer);
        // KitKat's window surface keeps a persistent pbuffer and copies it
        // into each newly dequeued gralloc buffer on flush. We draw directly
        // into gralloc buffers, so carry the prior frame across rotation.
        // This lets a guest partial redraw retain unchanged UI layers.
        gl.blitFramebuffer(0, 0, old.width, old.height,
                           0, 0, next.width, next.height,
                           gl.COLOR_BUFFER_BIT, gl.NEAREST);
      } finally {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previousRead);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, previousDraw);
        if (scissorEnabled) gl.enable(gl.SCISSOR_TEST);
      }
      this.surfacePreserveCopies++;
      this.markColorBufferWritten(nextId);
      return true;
    }
    markColorBufferWritten(id) {
      const color = this.colorBuffers.get(id);
      if (color) color.version = (color.version || 0) + 1;
    }
    forgetLiveColorImage(texture) {
      if (texture) this.liveColorImages.delete(texture);
    }
    refreshLiveColorImages(textures, currentDrawTarget = 0) {
      if (!textures) return 0;
      let refreshed = 0;
      for (const texture of textures) {
        const image = texture && this.liveColorImages.get(texture);
        if (!image || image.colorBuffer === currentDrawTarget) continue;
        const color = this.colorBuffers.get(image.colorBuffer);
        if (!color) {
          this.liveColorImages.delete(texture);
          continue;
        }
        if (image.version === color.version) continue;
        this.copyColorBufferToGuestTexture(color, texture, false);
        image.version = color.version;
        refreshed++;
      }
      this.liveImageRefreshCopies += refreshed;
      return refreshed;
    }
    copyColorBufferToGuestTexture(color, guestTexture, allocate) {
      const gl = this.gl;
      const previousRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      const previousDraw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      const scissorEnabled = gl.isEnabled?.(gl.SCISSOR_TEST) === true;
      if (!this.textureCopyFramebuffer) {
        this.textureCopyFramebuffer = gl.createFramebuffer();
        if (!this.textureCopyFramebuffer) {
          throw new Error("Unable to allocate color buffer copy framebuffer");
        }
      }
      try {
        if (allocate) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, color.width, color.height,
                        0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        }
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, color.framebuffer);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.textureCopyFramebuffer);
        gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0,
                                gl.TEXTURE_2D, guestTexture, 0);
        if (allocate && gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          throw new Error("Unable to attach guest color buffer texture");
        }
        if (scissorEnabled) gl.disable(gl.SCISSOR_TEST);
        gl.blitFramebuffer(0, 0, color.width, color.height,
                           0, color.height, color.width, 0,
                           gl.COLOR_BUFFER_BIT, gl.NEAREST);
      } finally {
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.textureCopyFramebuffer);
        gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0,
                                gl.TEXTURE_2D, null, 0);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previousRead);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, previousDraw);
        if (scissorEnabled) gl.enable(gl.SCISSOR_TEST);
      }
    }
    releaseDepthStencil(id) {
      const color = this.colorBuffers.get(id);
      if (!color?.depthStencil) return false;
      const gl = this.gl;
      const previousRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      const previousDraw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      const renderbuffer = color.depthStencil;
      try {
        gl.bindFramebuffer(gl.FRAMEBUFFER, color.framebuffer);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT,
                                   gl.RENDERBUFFER, null);
        gl.deleteRenderbuffer(renderbuffer);
        color.depthStencil = null;
        this.depthStencilPixels -= color.width * color.height;
      } finally {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previousRead);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, previousDraw);
      }
      return true;
    }
    reclaimIdleDepthStencil(requiredPixels, protectedId, relinquishedCurrentId = 0) {
      for (const [id, color] of this.colorBuffers) {
        if (this.depthStencilPixels + requiredPixels <= this.maxDepthStencilPixels) break;
        if (!color.depthStencil || id === protectedId ||
            (id === this.currentColorBuffer && id !== relinquishedCurrentId)) continue;
        // EGL window depth contents do not survive a buffer switch. Retain
        // the color texture and handle; recreate only its depth attachment
        // when the guest next renders into this buffer.
        this.releaseDepthStencil(id);
      }
    }
    ensureDepthStencil(id, relinquishedCurrentId = 0) {
      const color = this.colorBuffers.get(id);
      if (!color) throw new Error("Unknown surface color buffer");
      if (color.depthStencil) return;
      const pixels = color.width * color.height;
      if (pixels > this.maxDepthStencilPixels) {
        throw new Error("Surface depth/stencil pixel budget exceeded");
      }
      this.reclaimIdleDepthStencil(pixels, id, relinquishedCurrentId);
      if (pixels > this.maxDepthStencilPixels - this.depthStencilPixels) {
        throw new Error("Surface depth/stencil pixel budget exceeded");
      }
      const gl = this.gl;
      const previousRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      const previousDraw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      const previousRenderbuffer = gl.getParameter(gl.RENDERBUFFER_BINDING);
      const renderbuffer = gl.createRenderbuffer();
      if (!renderbuffer) throw new Error("Unable to allocate surface depth/stencil");
      try {
        gl.bindRenderbuffer(gl.RENDERBUFFER, renderbuffer);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8,
                               color.width, color.height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, color.framebuffer);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT,
                                   gl.RENDERBUFFER, renderbuffer);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          throw new Error("Unable to attach surface depth/stencil");
        }
        color.depthStencil = renderbuffer;
        this.depthStencilPixels += pixels;
      } catch (error) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, color.framebuffer);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT,
                                   gl.RENDERBUFFER, null);
        gl.deleteRenderbuffer(renderbuffer);
        throw error;
      } finally {
        gl.bindRenderbuffer(gl.RENDERBUFFER, previousRenderbuffer);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previousRead);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, previousDraw);
      }
    }
    reclaimColorBuffer(id, force = false) {
      const color = this.colorBuffers.get(id);
      if (!color || color.refs !== 0 || this.currentColorBuffer === id ||
          this.presentedColorBuffer === id) {
        return false;
      }
      for (const surface of this.surfaces.values()) {
        if (surface.colorBuffer === id) return false;
      }
      if (!force && color.zeroRefUntil > this.now()) return false;
      this.colorBuffers.delete(id);
      this.colorBufferPixels -= color.width * color.height;
      if (color.depthStencil) {
        this.gl.deleteRenderbuffer(color.depthStencil);
        this.depthStencilPixels -= color.width * color.height;
      }
      this.gl.deleteFramebuffer(color.framebuffer);
      this.gl.deleteTexture(color.texture);
      return true;
    }
    reclaimRetiredColorBuffers(requiredPixels = 0) {
      const now = this.now();
      for (const [id, color] of this.colorBuffers) {
        if (color.refs === 0 &&
            (color.zeroRefUntil <= now ||
             this.colorBufferPixels + requiredPixels > this.maxColorBufferPixels)) {
          this.reclaimColorBuffer(id, true);
        }
      }
    }
    destroy() {
      for (const color of this.colorBuffers.values()) {
        if (color.depthStencil) this.gl.deleteRenderbuffer(color.depthStencil);
        this.gl.deleteFramebuffer(color.framebuffer);
        this.gl.deleteTexture(color.texture);
      }
      this.colorBuffers.clear();
      this.liveColorImages = new WeakMap();
      if (this.textureCopyFramebuffer) {
        this.gl.deleteFramebuffer(this.textureCopyFramebuffer);
        this.textureCopyFramebuffer = null;
      }
      this.colorBufferPixels = 0;
      this.depthStencilPixels = 0;
      this.surfaces.clear();
      const groups = new Set(Array.from(this.contexts.values(), context => context.shareGroup));
      for (const group of groups) group?.shaderObjects?.dispose();
      this.contexts.clear();
      this.currentContext = this.currentDrawSurface =
        this.currentColorBuffer = this.presentedColorBuffer = 0;
    }
    present(id) {
      const color = this.colorBuffers.get(id);
      if (!color) throw new Error("Unknown renderControl color buffer");
      const started = performance.now();
      const gl = this.gl;
      const previousRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      const previousDraw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      const scissorEnabled = gl.isEnabled?.(gl.SCISSOR_TEST) === true;
      try {
        if (scissorEnabled) gl.disable(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, color.framebuffer);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        // SurfaceFlinger positions its independent layers in this framebuffer.
        // The texture-origin conversion belongs at rcBindTexture, before layer
        // composition; flipping the completed frame swaps the status and nav bars.
        gl.blitFramebuffer(0, 0, color.width, color.height,
                           0, 0, this.width, this.height,
                           gl.COLOR_BUFFER_BIT, gl.NEAREST);
      } finally {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previousRead);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, previousDraw);
        if (scissorEnabled) gl.enable(gl.SCISSOR_TEST);
      }
      const previousPresented = this.presentedColorBuffer;
      this.presentedColorBuffer = id;
      this.presents++;
      if (previousPresented && previousPresented !== id) {
        this.reclaimColorBuffer(previousPresented);
      }
      // CPU wall time for framebuffer state changes and the WebGL blit call.
      // The GPU may finish asynchronously, so this is not GPU execution time.
      this.presentWallMs += performance.now() - started;
    }

    execute(opcode, view, length) {
      const gl = this.gl;
      const u32 = at => view.getUint32(at, true);
      const i32 = at => view.getInt32(at, true);
      const fixed = size => {
        if (length !== size) throw new Error("Bad renderControl packet length " + length);
      };
      switch (opcode) {
      case OP.getRendererVersion:
        fixed(8);
        this.reply([1]);
        break;
      case OP.getEGLVersion:
        fixed(24);
        if (u32(8) !== 4 || u32(12) !== 4) throw new Error("Bad EGL version output sizes");
        this.reply([1, 4, 1]);
        break;
      case OP.getNumConfigs:
        fixed(16);
        if (u32(8) !== 4) throw new Error("Bad config count output size");
        this.reply([CONFIG_ATTRS.length, this.configs.length]);
        break;
      case OP.getConfigs: {
        const size = u32(8), reserved = u32(12);
        if (size > 4 * 1024 * 1024 || size !== reserved || length !== 16 + size) {
          throw new Error("Invalid config output buffer");
        }
        const packed = this.packedConfigs();
        const output = new Uint8Array(size);
        const result = size >= packed.length ? this.configs.length : -packed.length;
        if (result > 0) output.set(packed);
        this.onReply(concatenate(output, wordBytes([result])));
        break;
      }
      case OP.getFBParam: {
        fixed(12);
        const values = new Map([[FB.WIDTH, this.width], [FB.HEIGHT, this.height],
          [FB.XDPI, 72], [FB.YDPI, 72], [FB.FPS, 60],
          [FB.MIN_SWAP_INTERVAL, 1], [FB.MAX_SWAP_INTERVAL, 1]]);
        this.reply([values.get(i32(8)) || 0]);
        break;
      }
      case OP.queryEGLString:
      case OP.getGLString: {
        const size = u32(12), bufferSize = i32(16);
        if (size > 65536 || size !== bufferSize || length !== 20 + size) {
          throw new Error("Invalid string output buffer");
        }
        const strings = opcode === OP.queryEGLString
          ? new Map([[EGL.VENDOR, "V86 EmuGL proof"],
                     [EGL.VERSION, "1.4"], [EGL.EXTENSIONS, ""],
                     [EGL.CLIENT_APIS, "OpenGL_ES"]])
          : new Map([[0x1f00, "V86 EmuGL proof"],
                     [0x1f01, "WebGL2"],
                     [0x1f02, this.contexts.get(this.currentContext)?.version === 2
                       ? "OpenGL ES 2.0" : "OpenGL ES-CM 1.1"],
                     [0x1f03, ""]]);
        const value = strings.get(u32(8));
        const len = value === undefined ? 0 : new TextEncoder().encode(value + "\0").length;
        const result = !len ? 0 : !size || len > size ? -len : len;
        this.onReply(concatenate(stringBytes(value || "", size), wordBytes([result])));
        break;
      }
      case OP.chooseConfig: {
        const inputBytes = u32(8);
        const outAt = 16 + inputBytes;
        if (inputBytes > 65536 || inputBytes % 4 || length < outAt + 8 ||
            u32(12 + inputBytes) !== inputBytes) {
          throw new Error("Invalid EGL config attributes");
        }
        const outputBytes = u32(outAt), capacity = u32(outAt + 4);
        if (outputBytes > 65536 || outputBytes !== capacity * 4 ||
            length !== outAt + 8 + outputBytes) {
          throw new Error("Invalid chosen config output size");
        }
        const matches = this.configs.flatMap((config, index) => {
          for (let at = 12; at < 12 + inputBytes; at += 8) {
            const key = u32(at);
            if (key === EGL.NONE) break;
            if (at + 8 > 12 + inputBytes || !config.has(key)) return [];
            const requested = i32(at + 4), supported = config.get(key);
            if ([EGL.SURFACE_TYPE, EGL.RENDERABLE_TYPE, EGL.CONFORMANT].includes(key)) {
              if ((supported & requested) !== requested) return [];
            } else if ([EGL.RED_SIZE, EGL.GREEN_SIZE, EGL.BLUE_SIZE,
                        EGL.ALPHA_SIZE, EGL.DEPTH_SIZE, EGL.STENCIL_SIZE].includes(key)) {
              if (supported < requested) return [];
            } else if (requested !== supported) return [];
          }
          return [index];
        });
        const output = new Uint8Array(outputBytes);
        const count = capacity ? Math.min(matches.length, capacity) : matches.length;
        for (let index = 0; index < Math.min(matches.length, capacity); index++) {
          new DataView(output.buffer).setUint32(index * 4, matches[index], true);
        }
        this.onReply(concatenate(output, wordBytes([count])));
        break;
      }
      case OP.createContext: {
        fixed(20);
        if (u32(8) >= this.configs.length ||
            (u32(16) !== 1 && !(this.allowGLES2 && u32(16) === 2)) ||
            (u32(12) && !this.contexts.has(u32(12)))) {
          this.reply([0]); break;
        }
        const share = u32(12), version = u32(16);
        const shareGroup = this.contexts.get(share)?.shareGroup ?? { count: 0 };
        shareGroup.count++;
        this.contexts.set(this.nextContext, { share, version, shareGroup });
        this.reply([this.nextContext++]);
        break;
      }
      case OP.destroyContext: {
        fixed(12);
        const group = this.contexts.get(u32(8))?.shareGroup;
        if (group && --group.count === 0) group.shaderObjects?.dispose();
        this.contexts.delete(u32(8));
        if (this.currentContext === u32(8)) {
          const oldColor = this.currentColorBuffer;
          this.currentContext = this.currentDrawSurface = this.currentColorBuffer = 0;
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          if (oldColor) this.reclaimColorBuffer(oldColor);
        }
        break;
      }
      case OP.createWindowSurface:
        fixed(20);
        if (u32(8) >= this.configs.length || !u32(12) || !u32(16) ||
            u32(12) > 4096 || u32(16) > 4096) {
          this.reply([0]); break;
        }
        this.surfaces.set(this.nextSurface,
          { width: u32(12), height: u32(16), colorBuffer: 0 });
        this.reply([this.nextSurface++]);
        break;
      case OP.destroyWindowSurface:
        fixed(12);
        {
          const oldColor = this.surfaces.get(u32(8))?.colorBuffer;
          this.surfaces.delete(u32(8));
          if (this.currentDrawSurface === u32(8)) {
            this.currentDrawSurface = this.currentColorBuffer = 0;
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          }
          if (oldColor) this.reclaimColorBuffer(oldColor);
        }
        break;
      case OP.createColorBuffer: {
        fixed(20);
        const width = u32(8), height = u32(12), format = u32(16);
        const supportedFormat = format === gl.RGBA ||
          (this.rgb565Config &&
            (format === gl.RGB || format === GL_RGB565_OES));
        if (width > 0 && height > 0 && width <= 4096 && height <= 4096 &&
            supportedFormat) {
          this.reclaimRetiredColorBuffers(width * height);
        }
        if (!width || !height || width > 4096 || height > 4096 || !supportedFormat ||
            width * height > this.maxColorBufferPixels - this.colorBufferPixels) {
          this.reply([0]); break;
        }
        const texture = gl.createTexture(), framebuffer = gl.createFramebuffer();
        const previousTexture = gl.getParameter(gl.TEXTURE_BINDING_2D);
        const previousFBO = gl.getParameter(gl.FRAMEBUFFER_BINDING);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0,
                      gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0,
                                gl.TEXTURE_2D, texture, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          gl.deleteFramebuffer(framebuffer);
          gl.deleteTexture(texture);
          throw new Error("Unable to create renderControl color buffer");
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, previousFBO);
        gl.bindTexture(gl.TEXTURE_2D, previousTexture);
        this.colorBuffers.set(this.nextColorBuffer,
          { width, height, guestFormat: format, texture, framebuffer, refs: 1,
            version: 0 });
        this.colorBufferPixels += width * height;
        this.reply([this.nextColorBuffer++]);
        break;
      }
      case OP.openColorBuffer:
      case OP.closeColorBuffer: {
        fixed(12);
        const color = this.colorBuffers.get(u32(8));
        if (!color) throw new Error("Unknown color buffer handle");
        color.refs += opcode === OP.openColorBuffer ? 1 : -1;
        if (color.refs < 0) throw new Error("Color buffer refcount underflow");
        if (color.refs === 0) {
          color.zeroRefUntil = this.now() + this.zeroRefGraceMs;
          this.reclaimColorBuffer(u32(8));
        } else color.zeroRefUntil = 0;
        break;
      }
      case OP.openColorBuffer2: {
        // Android 6 gralloc registers a shared handle with this synchronous
        // variant. Unlike the KitKat void command, it expects an int reply.
        fixed(12);
        const color = this.colorBuffers.get(u32(8));
        if (!color) { this.reply([-1]); break; }
        color.refs++;
        color.zeroRefUntil = 0;
        this.reply([0]);
        break;
      }
      case OP.setWindowColorBuffer:
        fixed(16);
        if (!this.surfaces.has(u32(8)) || !this.colorBuffers.has(u32(12))) {
          throw new Error("Unknown window or color buffer handle");
        }
        {
          const surface = this.surfaces.get(u32(8));
          const oldColor = surface.colorBuffer;
          this.preserveWindowSurfaceColor(oldColor, u32(12));
          // An inactive surface needs no depth storage until makeCurrent.
          // In particular, avoid reserving depth for gralloc buffers that
          // SurfaceFlinger only uses as color textures.
          if (this.currentDrawSurface === u32(8)) {
            this.ensureDepthStencil(u32(12), this.currentColorBuffer);
          }
          surface.colorBuffer = u32(12);
          if (this.currentDrawSurface === u32(8)) {
            // This proof renders directly to the attached color buffer.
            // KitKat instead renders to an EGL pbuffer, flushes it to the
            // previous attachment, then rotates to the next one. Rebinding
            // here preserves that rotation without a separate pbuffer copy.
            this.currentColorBuffer = surface.colorBuffer;
            this.bindGuestDefaultFramebuffer();
          }
          if (oldColor && oldColor !== surface.colorBuffer) {
            this.reclaimColorBuffer(oldColor);
          }
        }
        break;
      case OP.flushWindowColorBuffer:
        fixed(12);
        if (!this.surfaces.has(u32(8))) throw new Error("Unknown window surface");
        gl.flush();
        this.markColorBufferWritten(this.surfaces.get(u32(8)).colorBuffer);
        this.reply([0]);
        break;
      case OP.makeCurrent: {
        fixed(20);
        const context = u32(8), draw = u32(12), read = u32(16);
        if (!context && !draw && !read) {
          const oldColor = this.currentColorBuffer;
          this.currentContext = 0;
          this.currentDrawSurface = 0;
          this.currentColorBuffer = 0;
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          if (oldColor) this.reclaimColorBuffer(oldColor);
          this.reply([1]); break;
        }
        const surface = this.surfaces.get(draw);
        if (!this.contexts.has(context) || !surface || read !== draw ||
            !this.colorBuffers.has(surface.colorBuffer)) {
          this.reply([0]); break;
        }
        const oldColor = this.currentColorBuffer;
        this.ensureDepthStencil(surface.colorBuffer, oldColor);
        this.currentColorBuffer = surface.colorBuffer;
        this.currentContext = context;
        this.currentDrawSurface = draw;
        this.bindGuestDefaultFramebuffer();
        if (oldColor && oldColor !== this.currentColorBuffer) {
          this.reclaimColorBuffer(oldColor);
        }
        this.reply([1]);
        break;
      }
      case OP.fbPost:
        fixed(12);
        this.present(u32(8));
        break;
      case OP.fbSetSwapInterval:
        fixed(12);
        break;
      case OP.bindTexture: {
        fixed(12);
        const color = this.colorBuffers.get(u32(8));
        if (!color) throw new Error("Unknown color buffer texture");
        // KitKat's rcBindTexture calls glEGLImageTargetTexture2DOES on the
        // guest texture that is already bound. WebGL2 has no EGLImage target;
        // allocate that texture from the host color buffer on the GPU. The
        // host image is upside down relative to the guest's layer sampler, so
        // reverse Y here while retaining SurfaceFlinger's layer positions.
        // This is a snapshot, not persistent image sharing.
        const guestTexture = gl.getParameter(gl.TEXTURE_BINDING_2D);
        if (!guestTexture) {
          throw new Error("No guest texture bound for color buffer image");
        }
        this.copyColorBufferToGuestTexture(color, guestTexture, true);
        this.liveColorImages.set(guestTexture,
          { colorBuffer: u32(8), version: color.version });
        break;
      }
      case OP.colorBufferCacheFlush:
        fixed(20);
        if (!this.colorBuffers.has(u32(8))) throw new Error("Unknown color buffer cache handle");
        // Pinned AOSP host RenderControl.cpp returns zero without work here.
        this.reply([0]);
        break;
      case OP.readColorBuffer:
      case OP.updateColorBuffer: {
        const id = u32(8), x = i32(12), y = i32(16);
        const width = i32(20), height = i32(24);
        const format = u32(28), type = u32(32), size = u32(36);
        const color = this.colorBuffers.get(id);
        const rgba8 = format === gl.RGBA && type === gl.UNSIGNED_BYTE;
        const rgb565 = this.rgb565Config &&
          (format === gl.RGB || format === GL_RGB565_OES) &&
          type === gl.UNSIGNED_SHORT_5_6_5;
        const rgb8 = this.rgb565Config && format === gl.RGB &&
          type === gl.UNSIGNED_BYTE;
        const bytesPerPixel = rgba8 ? 4 : rgb565 ? 2 : rgb8 ? 3 : 0;
        if (!color || width < 0 || height < 0 || x < 0 || y < 0 ||
            x + width > color.width || y + height > color.height ||
            !bytesPerPixel || size > 4 * 1024 * 1024 ||
            size !== width * height * bytesPerPixel ||
            length !== 40 + size) {
          throw new Error("Unsupported color buffer pixel transfer");
        }
        if (opcode === OP.readColorBuffer) {
          const previousFBO = gl.getParameter(gl.FRAMEBUFFER_BINDING);
          let pixels = new Uint8Array(width * height * 4);
          try {
            gl.bindFramebuffer(gl.FRAMEBUFFER, color.framebuffer);
            // The guest's CPU pointer and rectangle coordinates use top-left
            // origin, while readPixels returns rows from the lower-left.
            gl.readPixels(x, this.normalizeCpuColorBufferY
              ? color.height - y - height : y,
              width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          } finally {
            gl.bindFramebuffer(gl.FRAMEBUFFER, previousFBO);
          }
          if (this.normalizeCpuColorBufferY) {
            pixels = reversePixelRows(pixels, width * 4, height);
          }
          if (rgba8) this.onReply(pixels);
          else {
            const packed = new Uint8Array(size);
            for (let at = 0, out = 0; at < pixels.length; at += 4) {
              if (rgb565) {
                const value = (pixels[at] >> 3) << 11 |
                  (pixels[at + 1] >> 2) << 5 | (pixels[at + 2] >> 3);
                packed[out++] = value & 255;
                packed[out++] = value >> 8;
              } else {
                packed[out++] = pixels[at];
                packed[out++] = pixels[at + 1];
                packed[out++] = pixels[at + 2];
              }
            }
            this.onReply(packed);
          }
        } else {
          const previousTexture = gl.getParameter(gl.TEXTURE_BINDING_2D);
          const previousUnpack = gl.getParameter(gl.UNPACK_ALIGNMENT);
          let pixels = new Uint8Array(view.buffer, view.byteOffset + 40, size);
          if (!rgba8) {
            const expanded = new Uint8Array(width * height * 4);
            const upload = new DataView(expanded.buffer);
            const rowBytes = width * 4;
            let at = 0;
            // Convert CPU-written RGB frames in upload order so portrait
            // presentation can skip a second full-frame allocation and copy.
            for (let row = 0; row < height; row++) {
              const uploadRow = this.normalizeCpuColorBufferY ? height - 1 - row : row;
              const end = (uploadRow + 1) * rowBytes;
              for (let out = uploadRow * rowBytes; out < end; out += 4) {
                let red, green, blue;
                if (rgb565) {
                  const value = pixels[at++] | pixels[at++] << 8;
                  red = value >> 11 & 31;
                  green = value >> 5 & 63;
                  blue = value & 31;
                  red = red << 3 | red >> 2;
                  green = green << 2 | green >> 4;
                  blue = blue << 3 | blue >> 2;
                } else {
                  red = pixels[at++];
                  green = pixels[at++];
                  blue = pixels[at++];
                }
                upload.setUint32(out, 0xff000000 | blue << 16 | green << 8 | red, true);
              }
            }
            pixels = expanded;
          } else if (this.normalizeCpuColorBufferY) {
            pixels = reversePixelRows(pixels, width * 4, height);
          }
          try {
            gl.bindTexture(gl.TEXTURE_2D, color.texture);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, x,
                             this.normalizeCpuColorBufferY
                               ? color.height - y - height : y,
                             width, height,
                             gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          } finally {
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, previousUnpack);
            gl.bindTexture(gl.TEXTURE_2D, previousTexture);
          }
          this.reply([0]);
          this.markColorBufferWritten(id);
        }
        break;
      }
      case OP.bindRenderbuffer:
        throw new Error("Color buffer renderbuffer binding is not implemented");
      default:
        throw new Error("Unsupported renderControl opcode " + opcode);
      }
    }
  }

  const api = { RenderControlWire, OP, EGL, FB, CONFIG_ATTRS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLRenderControl = api;
})(typeof window !== "undefined" ? window : globalThis);
