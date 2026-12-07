"use strict";

// The VGA canvas stays visible until the guest posts its first GPU frame.
(function(root) {
  const contextOptions = {
    antialias: false, preserveDrawingBuffer: true, alpha: false, depth: true, stencil: true,
  };
  const outputEvent = "virtio-console1-output-bytes";
  const inputEvent = "virtio-console1-input-bytes";
  const maxBacklog = 8 * 1024 * 1024;

  function shadowWebGLState(gl) {
    const rawBindFramebuffer = gl.bindFramebuffer.bind(gl);
    const rawDeleteFramebuffer = gl.deleteFramebuffer.bind(gl);
    const rawBindRenderbuffer = gl.bindRenderbuffer.bind(gl);
    const rawDeleteRenderbuffer = gl.deleteRenderbuffer.bind(gl);
    const rawActiveTexture = gl.activeTexture.bind(gl);
    const rawBindTexture = gl.bindTexture.bind(gl);
    const rawDeleteTexture = gl.deleteTexture.bind(gl);
    const rawPixelStorei = gl.pixelStorei.bind(gl);
    const rawEnable = gl.enable.bind(gl);
    const rawDisable = gl.disable.bind(gl);
    const rawIsEnabled = gl.isEnabled.bind(gl);
    const rawGetParameter = gl.getParameter.bind(gl);
    const rawViewport = gl.viewport.bind(gl);
    const rawClearColor = gl.clearColor.bind(gl);
    const rawUseProgram = gl.useProgram.bind(gl);
    const rawDeleteProgram = gl.deleteProgram.bind(gl);
    const rawBindVertexArray = gl.bindVertexArray.bind(gl);
    const rawDeleteVertexArray = gl.deleteVertexArray.bind(gl);
    const rawBindBuffer = gl.bindBuffer.bind(gl);
    const rawDeleteBuffer = gl.deleteBuffer.bind(gl);
    const rawFlush = gl.flush.bind(gl);

    let readFbo = null, drawFbo = null, renderbuffer = null;
    let currentProgram = null, currentVao = null, arrayBuffer = null;
    let activeUnit = 0, unpackAlignment = 4;
    let vpX = 0, vpY = 0, vpW = gl.drawingBufferWidth, vpH = gl.drawingBufferHeight;
    let ccR = 0, ccG = 0, ccB = 0, ccA = 0;
    const caps = new Map([
      [gl.SCISSOR_TEST, false], [gl.BLEND, false], [gl.DEPTH_TEST, false],
      [gl.CULL_FACE, false], [gl.STENCIL_TEST, false], [gl.POLYGON_OFFSET_FILL, false],
      [gl.DITHER, true],
    ]);
    const tex2d = new Array(32).fill(null);
    const staticCache = new Map();
    const staticParams = new Set([
      gl.MAX_TEXTURE_SIZE, gl.MAX_RENDERBUFFER_SIZE, gl.MAX_CUBE_MAP_TEXTURE_SIZE,
      gl.MAX_VIEWPORT_DIMS, gl.MAX_VERTEX_ATTRIBS, gl.MAX_TEXTURE_IMAGE_UNITS,
      gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS, gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS,
      gl.MAX_VERTEX_UNIFORM_VECTORS, gl.MAX_FRAGMENT_UNIFORM_VECTORS,
      gl.MAX_VARYING_VECTORS, gl.COMPRESSED_TEXTURE_FORMATS,
    ]);

    gl.bindFramebuffer = (target, fb) => {
      const next = fb || null;
      if (target === gl.FRAMEBUFFER) {
        if (readFbo === next && drawFbo === next) return;
        readFbo = drawFbo = next;
      } else if (target === gl.READ_FRAMEBUFFER) {
        if (readFbo === next) return;
        readFbo = next;
      } else if (target === gl.DRAW_FRAMEBUFFER) {
        if (drawFbo === next) return;
        drawFbo = next;
      }
      rawBindFramebuffer(target, next);
    };
    gl.deleteFramebuffer = fb => {
      if (fb) {
        if (readFbo === fb) readFbo = null;
        if (drawFbo === fb) drawFbo = null;
      }
      rawDeleteFramebuffer(fb);
    };
    gl.bindRenderbuffer = (target, rb) => {
      const next = rb || null;
      if (target === gl.RENDERBUFFER) {
        if (renderbuffer === next) return;
        renderbuffer = next;
      }
      rawBindRenderbuffer(target, next);
    };
    gl.deleteRenderbuffer = rb => {
      if (rb && renderbuffer === rb) renderbuffer = null;
      rawDeleteRenderbuffer(rb);
    };
    gl.activeTexture = unit => {
      const idx = unit - gl.TEXTURE0;
      if (idx === activeUnit) return;
      if (idx >= 0 && idx < 32) activeUnit = idx;
      rawActiveTexture(unit);
    };
    gl.bindTexture = (target, tex) => {
      const next = tex || null;
      if (target === gl.TEXTURE_2D && activeUnit >= 0 && activeUnit < 32) {
        if (tex2d[activeUnit] === next) return;
        tex2d[activeUnit] = next;
      }
      rawBindTexture(target, next);
    };
    gl.deleteTexture = tex => {
      if (tex) {
        for (let i = 0; i < 32; i++) if (tex2d[i] === tex) tex2d[i] = null;
      }
      rawDeleteTexture(tex);
    };
    gl.pixelStorei = (pname, param) => {
      if (pname === gl.UNPACK_ALIGNMENT) {
        const value = param | 0;
        if (unpackAlignment === value) return;
        unpackAlignment = value;
      }
      rawPixelStorei(pname, param);
    };
    gl.viewport = (x, y, w, h) => {
      x |= 0; y |= 0; w |= 0; h |= 0;
      if (vpX === x && vpY === y && vpW === w && vpH === h) return;
      vpX = x; vpY = y; vpW = w; vpH = h;
      rawViewport(x, y, w, h);
    };
    gl.clearColor = (r, g, b, a) => {
      r = Math.fround(r); g = Math.fround(g); b = Math.fround(b); a = Math.fround(a);
      if (ccR === r && ccG === g && ccB === b && ccA === a) return;
      ccR = r; ccG = g; ccB = b; ccA = a;
      rawClearColor(r, g, b, a);
    };
    gl.useProgram = prog => {
      const next = prog || null;
      if (currentProgram === next) return;
      currentProgram = next;
      rawUseProgram(next);
    };
    gl.deleteProgram = prog => {
      if (prog && currentProgram === prog) currentProgram = null;
      rawDeleteProgram(prog);
    };
    gl.bindVertexArray = vao => {
      const next = vao || null;
      if (currentVao === next) return;
      currentVao = next;
      rawBindVertexArray(next);
    };
    gl.deleteVertexArray = vao => {
      if (vao && currentVao === vao) currentVao = null;
      rawDeleteVertexArray(vao);
    };
    gl.bindBuffer = (target, buf) => {
      const next = buf || null;
      if (target === gl.ARRAY_BUFFER) {
        if (arrayBuffer === next) return;
        arrayBuffer = next;
      }
      rawBindBuffer(target, next);
    };
    gl.deleteBuffer = buf => {
      if (buf && arrayBuffer === buf) arrayBuffer = null;
      rawDeleteBuffer(buf);
    };
    gl.finish = () => rawFlush();
    gl.enable = cap => {
      if (caps.has(cap)) {
        if (caps.get(cap)) return;
        caps.set(cap, true);
      }
      rawEnable(cap);
    };
    gl.disable = cap => {
      if (caps.has(cap)) {
        if (!caps.get(cap)) return;
        caps.set(cap, false);
      }
      rawDisable(cap);
    };
    gl.isEnabled = cap => caps.has(cap) ? caps.get(cap) : rawIsEnabled(cap);
    gl.getParameter = pname => {
      if (pname === gl.DRAW_FRAMEBUFFER_BINDING) return drawFbo;
      if (pname === gl.READ_FRAMEBUFFER_BINDING) return readFbo;
      if (pname === gl.RENDERBUFFER_BINDING) return renderbuffer;
      if (pname === gl.TEXTURE_BINDING_2D) return tex2d[activeUnit];
      if (pname === gl.CURRENT_PROGRAM) return currentProgram;
      if (pname === gl.VERTEX_ARRAY_BINDING) return currentVao;
      if (pname === gl.ARRAY_BUFFER_BINDING) return arrayBuffer;
      if (pname === gl.UNPACK_ALIGNMENT) return unpackAlignment;
      if (staticParams.has(pname)) {
        if (!staticCache.has(pname)) staticCache.set(pname, rawGetParameter(pname));
        return staticCache.get(pname);
      }
      return rawGetParameter(pname);
    };
    return gl;
  }

  function createEmuGLRenderer(machine, canvas, {
    width, height, normalizeCpuColorBufferY, onPresent, onError,
  }) {
    const rawGl = canvas.getContext("webgl2", contextOptions);
    if (!rawGl) throw new Error("WebGL2 is unavailable for Android graphics");
    const gl = shadowWebGLState(rawGl);
    const renderControlClass = root.EmuGLRenderControlPersistentWindow?.PersistentWindowRenderControlWire;
    if (typeof renderControlClass !== "function") {
      throw new Error("Persistent guest window renderer is unavailable");
    }
    // Preserve unchanged pixels when Android rotates through gralloc buffers.
    const createSession = root.EmuGLSession.createSharedSessionFactory(gl, {
      width, height, allowGLES2: true, rgb565Config: true, zeroRefGraceMs: 2000,
      normalizeCpuColorBufferY, renderControlClass,
    });
    const renderControl = createSession.renderControl;
    const originalPresent = renderControl.present.bind(renderControl);
    renderControl.present = id => {
      originalPresent(id);
      onPresent(renderControl.presents);
    };
    const host = new root.EmuGLVirtioPort.EmuGLVirtioHost(machine, createSession, { onError });
    return { gl, host };
  }

  function createCanvas(width, height) {
    const canvas = document.createElement("canvas");
    canvas.id = "emugl_gpu_canvas";
    canvas.width = width;
    canvas.height = height;
    Object.assign(canvas.style, {
      position: "absolute", left: "0", top: "0",
      width: `${width}px`, height: `${height}px`,
      display: "none", pointerEvents: "none",
    });
    return canvas;
  }

  function mountCanvas(container, canvas) {
    const previousPosition = container.style.position;
    if (getComputedStyle(container).position === "static") container.style.position = "relative";
    container.appendChild(canvas);
    return () => {
      canvas.remove();
      container.style.position = previousPosition;
    };
  }

  function presentCanvas(canvas, onPresent, count) {
    if (canvas.style.display === "none") canvas.style.display = "block";
    onPresent({ count, canvas });
  }

  function attachEmuGLDisplay(machine, container, {
    width = 360, height = 640, onPresent = () => {}, onError = () => {},
    normalizeCpuColorBufferY = false, copyTextureCache = false,
  } = {}) {
    if (!machine?.add_listener || !machine?.bus?.send ||
        !(container instanceof HTMLElement) ||
        !Number.isInteger(width) || !Number.isInteger(height) ||
        width < 1 || height < 1 || width > 4096 || height > 4096 ||
        typeof root.EmuGLSession?.createSharedSessionFactory !== "function" ||
        typeof root.EmuGLVirtioPort?.EmuGLVirtioHost !== "function") {
      throw new Error("EmuGL display prerequisites are unavailable");
    }
    if (copyTextureCache) {
      throw new Error("GPU texture-copy cache cannot be combined with persistent windows");
    }
    const canvas = createCanvas(width, height);
    const { gl, host } = createEmuGLRenderer(machine, canvas, {
      width, height, normalizeCpuColorBufferY, onError,
      onPresent: count => presentCanvas(canvas, onPresent, count),
    });
    const unmount = mountCanvas(container, canvas);
    let closed = false;
    return { canvas, gl, host, destroy() {
      if (closed) return;
      closed = true;
      host.destroy();
      unmount();
    } };
  }

  async function prepareEmuGLWorkerDisplay({ prefix, manifest }, options) {
    const canvas = createCanvas(options.width, options.height);
    const offscreen = canvas.transferControlToOffscreen();
    const worker = new Worker(new URL(prefix + "emugl-worker.js", location.href));
    let cleanup = () => {};
    let closed = false;
    function destroy() {
      if (closed) return;
      closed = true;
      worker.terminate();
      cleanup();
    }
    try {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("EmuGL worker startup timed out")), 5000);
        const ready = result => {
          clearTimeout(timeout);
          worker.onmessage = worker.onerror = worker.onmessageerror = null;
          if (result) reject(new Error(result));
          else resolve();
        };
        worker.onmessage = ({ data }) => {
          if (data.type === "ready") ready();
          else if (data.type === "error") ready(data.message);
        };
        worker.onerror = event => ready(event.message || "EmuGL worker failed to start");
        worker.onmessageerror = () => ready("EmuGL worker startup message could not be read");
        try {
          worker.postMessage({ type: "start", canvas: offscreen, options,
            scripts: manifest.scripts.filter(name => name !== "appended-iso-payload.js" &&
              name !== "browser-overlay.js") }, [offscreen]);
        } catch (error) { ready(error.message); }
      });
    } catch (error) {
      destroy();
      throw error;
    }

    function attach(machine, container, { onPresent, onError }) {
      const unmount = mountCanvas(container, canvas);
      let metrics = null;
      let pendingBytes = 0;
      function fail(message) {
        destroy();
        onError(new Error(message));
      }
      function send(bytes) {
        if (closed) return;
        if (pendingBytes + bytes.length > maxBacklog) return fail("EmuGL worker command queue exceeded its limit");
        const copy = bytes instanceof Uint8Array && bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
          ? bytes
          : new Uint8Array(bytes);
        pendingBytes += copy.length;
        try { worker.postMessage({ type: "commands", bytes: copy }, [copy.buffer]); }
        catch (error) { fail(error.message); }
      }
      cleanup = () => { machine.remove_listener(outputEvent, send); unmount(); };
      worker.onmessage = ({ data }) => {
        if (closed) return;
        if (data.ack) pendingBytes = Math.max(0, pendingBytes - data.ack);
        switch (data.type) {
          case "processed": break;
          case "present": presentCanvas(canvas, onPresent, data.count); break;
          case "metrics": metrics = data.value; break;
          case "reply": {
            const device = machine.v86?.cpu?.devices?.virtio_console;
            const queue = device?.pending_input?.[1];
            const backlog = queue
              ? queue.reduce((sum, bytes) => sum + bytes.length, 0) - (device.pending_input_offset?.[1] || 0)
              : 0;
            if (backlog + data.bytes.length > maxBacklog) return fail("EmuGL worker reply queue exceeded its limit");
            machine.bus.send(inputEvent, data.bytes);
            break;
          }
          case "error": fail(data.message); break;
        }
      };
      worker.onerror = event => fail(event.message || "EmuGL render worker failed");
      worker.onmessageerror = () => fail("EmuGL worker message could not be read");
      machine.add_listener(outputEvent, send);
      return { canvas, worker: true, host: { rendererMetrics: () => metrics }, destroy };
    }
    return { attach, destroy };
  }

  root.createEmuGLRenderer = createEmuGLRenderer;
  root.attachEmuGLDisplay = attachEmuGLDisplay;
  root.prepareEmuGLWorkerDisplay = prepareEmuGLWorkerDisplay;
  if (typeof module !== "undefined" && module.exports) module.exports = { attachEmuGLDisplay };
})(typeof window !== "undefined" ? window : globalThis);
