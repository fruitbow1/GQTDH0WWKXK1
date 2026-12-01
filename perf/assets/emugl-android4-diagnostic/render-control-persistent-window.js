"use strict";

// Experimental KitKat window-surface backing store. The guest EGL driver
// renders into a persistent pbuffer and copies it to each dequeued gralloc
// color buffer on flush. Rendering directly into rotating gralloc buffers can
// lose the unchanged part of a frame when Android redraws only a dirty region.
(function(root) {
  const base = typeof module !== "undefined" && module.exports
    ? require("./render-control-wire.js") : root.EmuGLRenderControl;

  class PersistentWindowRenderControlWire extends base.RenderControlWire {
    constructor(gl, onReply, options) {
      super(gl, onReply, options);
      this.windowBackings = new Map();
      this.windowBackingCopies = 0;
    }

    makeWindowBacking(width, height, previous = null) {
      const gl = this.gl;
      const savedTexture = gl.getParameter(gl.TEXTURE_BINDING_2D);
      const savedRenderbuffer = gl.getParameter(gl.RENDERBUFFER_BINDING);
      const savedRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      const savedDraw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      const scissor = gl.isEnabled(gl.SCISSOR_TEST);
      const texture = gl.createTexture();
      const framebuffer = gl.createFramebuffer();
      const depthStencil = gl.createRenderbuffer();
      if (!texture || !framebuffer || !depthStencil) {
        if (depthStencil) gl.deleteRenderbuffer(depthStencil);
        if (framebuffer) gl.deleteFramebuffer(framebuffer);
        if (texture) gl.deleteTexture(texture);
        throw new Error("Unable to allocate persistent window backing");
      }
      try {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0,
                      gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0,
                                gl.TEXTURE_2D, texture, 0);
        gl.bindRenderbuffer(gl.RENDERBUFFER, depthStencil);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, width, height);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT,
                                   gl.RENDERBUFFER, depthStencil);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          throw new Error("Incomplete persistent window backing");
        }
        if (previous) {
          if (scissor) gl.disable(gl.SCISSOR_TEST);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous.framebuffer);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, framebuffer);
          gl.blitFramebuffer(0, 0, previous.width, previous.height,
                             0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        }
        return { width, height, texture, framebuffer, depthStencil };
      } catch (error) {
        gl.deleteRenderbuffer(depthStencil);
        gl.deleteFramebuffer(framebuffer);
        gl.deleteTexture(texture);
        throw error;
      } finally {
        gl.bindRenderbuffer(gl.RENDERBUFFER, savedRenderbuffer);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, savedRead);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, savedDraw);
        gl.bindTexture(gl.TEXTURE_2D, savedTexture);
        if (scissor) gl.enable(gl.SCISSOR_TEST);
      }
    }

    disposeWindowBacking(backing) {
      this.gl.deleteRenderbuffer(backing.depthStencil);
      this.gl.deleteFramebuffer(backing.framebuffer);
      this.gl.deleteTexture(backing.texture);
    }

    backingFor(surfaceId) {
      const surface = this.surfaces.get(surfaceId);
      const color = surface && this.colorBuffers.get(surface.colorBuffer);
      if (!color) return null;
      let backing = this.windowBackings.get(surfaceId);
      if (!backing || backing.width !== color.width || backing.height !== color.height) {
        const next = this.makeWindowBacking(color.width, color.height, backing);
        this.windowBackings.set(surfaceId, next);
        if (this.currentDrawSurface === surfaceId) {
          this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, next.framebuffer);
        }
        if (backing) this.disposeWindowBacking(backing);
        backing = next;
      }
      return backing;
    }

    bindGuestDefaultFramebuffer() {
      const backing = this.currentDrawSurface && this.backingFor(this.currentDrawSurface);
      if (backing) this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, backing.framebuffer);
      else super.bindGuestDefaultFramebuffer();
    }

    // The persistent backing itself carries unchanged pixels across swaps.
    preserveWindowSurfaceColor() { return false; }

    flushWindowBacking(surfaceId) {
      const surface = this.surfaces.get(surfaceId);
      const color = surface && this.colorBuffers.get(surface.colorBuffer);
      const backing = this.backingFor(surfaceId);
      if (!color || !backing) return;
      const gl = this.gl;
      const savedRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      const savedDraw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      const scissor = gl.isEnabled(gl.SCISSOR_TEST);
      try {
        if (scissor) gl.disable(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, backing.framebuffer);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, color.framebuffer);
        gl.blitFramebuffer(0, 0, backing.width, backing.height,
                           0, 0, color.width, color.height,
                           gl.COLOR_BUFFER_BIT, gl.NEAREST);
        this.windowBackingCopies++;
      } finally {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, savedRead);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, savedDraw);
        if (scissor) gl.enable(gl.SCISSOR_TEST);
      }
    }

    execute(opcode, view, length) {
      if (opcode === base.OP.flushWindowColorBuffer && length === 12) {
        this.flushWindowBacking(view.getUint32(8, true));
      }
      const surfaceId = opcode === base.OP.destroyWindowSurface && length === 12
        ? view.getUint32(8, true) : 0;
      const result = super.execute(opcode, view, length);
      if (surfaceId) {
        const backing = this.windowBackings.get(surfaceId);
        if (backing) this.disposeWindowBacking(backing);
        this.windowBackings.delete(surfaceId);
      }
      return result;
    }

    destroy() {
      for (const backing of this.windowBackings.values()) {
        this.disposeWindowBacking(backing);
      }
      this.windowBackings.clear();
      super.destroy();
    }
  }

  const api = { PersistentWindowRenderControlWire };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLRenderControlPersistentWindow = api;
})(typeof window !== "undefined" ? window : globalThis);
