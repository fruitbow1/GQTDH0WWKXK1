"use strict";

// Opt-in experiment only. KitKat's EGLImage aliases the producer color buffer;
// WebGL2 needs a GPU copy into the consumer texture. Reuse that snapshot while
// neither the producer color buffer nor the guest texture has changed.
(function(root) {
  const base = typeof module !== "undefined" && module.exports
    ? require("./render-control-wire.js") : root.EmuGLRenderControl;
  const guestImage = new Set([1078, 1158, 1163, 2153, 2158]);
  const guestDeleteTexture = new Set([1084, 2081]);
  const gles1DrawOrClear = new Set([1069, 1090, 1182, 1183]);
  const gles2DrawOrClear = new Set([2063, 2088, 2251, 2252]);

  class CachedRenderControlWire extends base.RenderControlWire {
    constructor(gl, onReply, options) {
      super(gl, onReply, options);
      this.colorVersions = new WeakMap();
      this.textureCopies = new WeakMap();
      this.installedSessions = new WeakSet();
      this.copyStats = { copies: 0, skips: 0, bytes: 0, invalidations: 0 };
    }

    invalidateGuestTexture(texture) {
      if (!texture) return;
      this.textureCopies.delete(texture);
      this.copyStats.invalidations++;
    }

    invalidateAllGuestTextures() {
      this.textureCopies = new WeakMap();
      this.copyStats.invalidations++;
    }

    installOnSession(session) {
      if (session.renderControl !== this) {
        throw new Error("Texture-copy cache requires the session's shared renderControl");
      }
      if (this.installedSessions.has(session)) return;
      this.installedSessions.add(session);
      const gles1FBOs = new Map();
      const execute = session.execute.bind(session);
      session.execute = (opcode, view, length) => {
        const image = guestImage.has(opcode);
        const deleteTexture = guestDeleteTexture.has(opcode);
        const drawToGuestFBO =
          gles1DrawOrClear.has(opcode) &&
            !!gles1FBOs.get(session.currentContext) ||
          gles2DrawOrClear.has(opcode) && !!session.gles2?.boundFramebuffer;
        const texture = image
          ? this.gl.getParameter(this.gl.TEXTURE_BINDING_2D) : null;
        const result = execute(opcode, view, length);
        if (opcode === 1247 && length === 16) {
          // GLES1 OES framebuffer binding is per EGL context.
          gles1FBOs.set(session.currentContext, view.getUint32(12, true));
        }
        if (opcode === base.OP.destroyContext && length === 12) {
          gles1FBOs.delete(view.getUint32(8, true));
        }
        if (image) this.invalidateGuestTexture(texture);
        if (deleteTexture || drawToGuestFBO) this.invalidateAllGuestTextures();
        return result;
      };
    }

    execute(opcode, view, length) {
      const id = length >= 12 ? view.getUint32(8, true) : 0;
      if (opcode === base.OP.bindTexture) {
        if (length !== 12) throw new Error("Bad renderControl packet length " + length);
        const color = this.colorBuffers.get(id);
        if (!color) throw new Error("Unknown color buffer texture");
        const texture = this.gl.getParameter(this.gl.TEXTURE_BINDING_2D);
        if (!texture) throw new Error("No guest texture bound for color buffer image");
        const version = this.colorVersions.get(color) || 0;
        const copied = this.textureCopies.get(texture);
        if (copied?.handle === id && copied.version === version) {
          this.copyStats.skips++;
          return;
        }
        const result = super.execute(opcode, view, length);
        this.textureCopies.set(texture, { handle: id, version });
        this.copyStats.copies++;
        this.copyStats.bytes += color.width * color.height * 4;
        return result;
      }
      const colorId = opcode === base.OP.flushWindowColorBuffer
        ? this.surfaces.get(id)?.colorBuffer : id;
      const color = this.colorBuffers.get(colorId);
      const result = super.execute(opcode, view, length);
      if (color && (opcode === base.OP.updateColorBuffer ||
                    opcode === base.OP.flushWindowColorBuffer)) {
        this.colorVersions.set(color, (this.colorVersions.get(color) || 0) + 1);
      }
      return result;
    }

    destroy() {
      super.destroy();
      this.colorVersions = new WeakMap();
      this.invalidateAllGuestTextures();
    }
  }

  const api = { CachedRenderControlWire };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLRenderControlCopyCache = api;
})(typeof window !== "undefined" ? window : globalThis);
