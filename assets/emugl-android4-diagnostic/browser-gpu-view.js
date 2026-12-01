"use strict";

// Opt-in browser display for the Android 4 EmuGL proof. The guest renders to
// WebGL2 through VirtIO port 1; v86's VGA canvas remains visible until the
// first real rcFBPost. Keep pointer events on the existing v86 input surface.
(function(root) {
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
    const canvas = document.createElement("canvas");
    canvas.id = "emugl_gpu_canvas";
    canvas.width = width;
    canvas.height = height;
    Object.assign(canvas.style, {
      position: "absolute", left: "0", top: "0",
      width: `${width}px`, height: `${height}px`,
      display: "none", pointerEvents: "none",
    });
    const gl = canvas.getContext("webgl2", {
      antialias: false, preserveDrawingBuffer: true,
      // Android's display is opaque. The host color buffer is RGBA8 even
      // when the guest selected RGB565, so avoid exposing transient alpha
      // from an in-progress framebuffer as a black CSS flash.
      alpha: false, depth: true, stencil: true,
    });
    if (!gl) throw new Error("WebGL2 is unavailable for Android graphics");
    const previousPosition = container.style.position;
    if (getComputedStyle(container).position === "static") {
      container.style.position = "relative";
    }
    container.appendChild(canvas);
    let host;
    try {
      // The snapshot cache is an explicit Debug A/B option. The default
      // keeps the proved uncached path; Release has no Debug metrics bridge.
      if (copyTextureCache && !root.webkit?.messageHandlers?.debugMetrics) {
        throw new Error("GPU texture-copy cache requires a Debug build");
      }
      // KitKat's window EGL surface is persistent while the gralloc buffer it
      // flushes into rotates.  Rendering directly into those rotating buffers
      // loses unchanged dirty-region pixels (most visibly Launcher All Apps).
      // Use a persistent host backing so every flush receives a complete frame.
      const renderControlClass = root.EmuGLRenderControlPersistentWindow
        ?.PersistentWindowRenderControlWire;
      if (typeof renderControlClass !== "function") {
        throw new Error("Persistent guest window renderer is unavailable");
      }
      if (copyTextureCache) {
        // The copy-cache experiment is incompatible with the correctness
        // backing renderer because both customise RenderControl's texture path.
        // Keep it as an explicit A/B capability rather than silently combining
        // two cache policies.
        throw new Error("GPU texture-copy cache cannot be combined with persistent windows");
      }
      const createSession = root.EmuGLSession.createSharedSessionFactory(gl,
        { width, height, allowGLES2: true, rgb565Config: true,
          zeroRefGraceMs: 2000, normalizeCpuColorBufferY,
          renderControlClass });
      const renderControl = createSession.renderControl;
      const originalPresent = renderControl.present.bind(renderControl);
      renderControl.present = id => {
        originalPresent(id);
        if (canvas.style.display === "none") canvas.style.display = "block";
        onPresent({ count: renderControl.presents, canvas });
      };
      host = new root.EmuGLVirtioPort.EmuGLVirtioHost(machine, createSession,
        { onError });
    } catch (error) {
      canvas.remove();
      container.style.position = previousPosition;
      throw error;
    }
    let closed = false;
    return {
      canvas, gl, host,
      destroy() {
        if (closed) return;
        closed = true;
        host.destroy();
        canvas.remove();
        container.style.position = previousPosition;
      },
    };
  }

  root.attachEmuGLDisplay = attachEmuGLDisplay;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { attachEmuGLDisplay };
  }
})(typeof window !== "undefined" ? window : globalThis);
