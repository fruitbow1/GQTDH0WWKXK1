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

    let readFbo = null, drawFbo = null, renderbuffer = null;
    let activeUnit = 0, unpackAlignment = 4, scissorEnabled = false;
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
    gl.enable = cap => {
      if (cap === gl.SCISSOR_TEST) {
        if (scissorEnabled) return;
        scissorEnabled = true;
      }
      rawEnable(cap);
    };
    gl.disable = cap => {
      if (cap === gl.SCISSOR_TEST) {
        if (!scissorEnabled) return;
        scissorEnabled = false;
      }
      rawDisable(cap);
    };
    gl.isEnabled = cap => cap === gl.SCISSOR_TEST ? scissorEnabled : rawIsEnabled(cap);
    gl.getParameter = pname => {
      if (pname === gl.DRAW_FRAMEBUFFER_BINDING) return drawFbo;
      if (pname === gl.READ_FRAMEBUFFER_BINDING) return readFbo;
      if (pname === gl.RENDERBUFFER_BINDING) return renderbuffer;
      if (pname === gl.TEXTURE_BINDING_2D) return tex2d[activeUnit];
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
        // v86 can reuse the source view after dispatch.
        const copy = new Uint8Array(bytes);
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
