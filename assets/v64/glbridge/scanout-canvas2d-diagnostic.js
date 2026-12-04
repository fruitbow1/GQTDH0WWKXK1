// Debug-only screen upload comparison for the pinned v64 WebGPU compositor.
// VirGL rendering and the final WebGPU compositor remain active. This changes
// only the CPU scanout upload path when the app explicitly selects Canvas2D.
(function(global) {
    "use strict";

    const Compositor = global.V86WebGPUCompositor;
    if (!Compositor || Compositor.prototype.__v86Canvas2DScanoutDiagnostic) return;
    const directUpload = Compositor.prototype.put_pixels;

    Compositor.prototype.put_pixels = function(data, stride, rows, sx, sy, sw, sh, dx, dy) {
        if (global.V86_DEBUG_SCANOUT_UPLOAD_MODE !== "canvas2d") {
            this.debugScanoutUploadMode = "direct";
            return directUpload.call(this, data, stride, rows, sx, sy, sw, sh, dx, dy);
        }
        if (!this.scanout) return;

        // Match the pinned compositor's putImageData-style clipping.
        if (dx < 0) { sx -= dx; sw += dx; dx = 0; }
        if (dy < 0) { sy -= dy; sh += dy; dy = 0; }
        if (sx < 0) { dx -= sx; sw += sx; sx = 0; }
        if (sy < 0) { dy -= sy; sh += sy; sy = 0; }
        sw = Math.min(sw, stride - sx, this.scanoutWidth - dx);
        sh = Math.min(sh, rows - sy, this.scanoutHeight - dy);
        if (sw <= 0 || sh <= 0) return;

        const queue = this.device?.queue;
        const document = this.canvas?.ownerDocument || global.document;
        if (!queue?.copyExternalImageToTexture || !document?.createElement) {
            this.debugScanoutUploadMode = "direct-fallback";
            this.stats.canvas2dFallbacks = (this.stats.canvas2dFallbacks || 0) + 1;
            return directUpload.call(this, data, stride, rows, sx, sy, sw, sh, dx, dy);
        }

        let staging = this._debugScanoutCanvas;
        if (!staging || staging.width !== this.scanoutWidth || staging.height !== this.scanoutHeight) {
            staging = document.createElement("canvas");
            staging.width = this.scanoutWidth;
            staging.height = this.scanoutHeight;
            this._debugScanoutCanvas = staging;
            this._debugScanout2D = staging.getContext("2d", { alpha: false });
        }
        if (!this._debugScanout2D) {
            this.debugScanoutUploadMode = "direct-fallback";
            this.stats.canvas2dFallbacks = (this.stats.canvas2dFallbacks || 0) + 1;
            return directUpload.call(this, data, stride, rows, sx, sy, sw, sh, dx, dy);
        }

        // A compact, reused copy avoids passing a view into the full WASM
        // memory and avoids the source row-stride/offset form of writeTexture.
        const byteCount = sw * sh * 4;
        if (!this._debugScanoutPixels || this._debugScanoutPixels.length < byteCount)
            this._debugScanoutPixels = new Uint8ClampedArray(byteCount);
        const pixels = this._debugScanoutPixels.subarray(0, byteCount);
        for (let row = 0; row < sh; row++) {
            const first = ((sy + row) * stride + sx) * 4;
            pixels.set(data.subarray(first, first + sw * 4), row * sw * 4);
        }
        this._debugScanout2D.putImageData(new ImageData(pixels, sw, sh), 0, 0);
        queue.copyExternalImageToTexture(
            { source: staging },
            { texture: this.scanout, origin: { x: dx, y: dy } },
            { width: sw, height: sh });
        this.stats.uploads++;
        this.stats.uploadBytes += byteCount;
        this.stats.canvas2dUploads = (this.stats.canvas2dUploads || 0) + 1;
        this.debugScanoutUploadMode = "canvas2d";
        this.scanoutDirty = true;
    };

    Compositor.prototype.__v86Canvas2DScanoutDiagnostic = true;
})(globalThis);

// The VirGL direct-present path bypasses put_pixels entirely. This Debug-only
// switch makes the existing virtio-gpu read_picture path run on the next flush,
// so the Canvas2D upload comparison can exercise Android's 3D scanout too.
(function(global) {
    "use strict";

    global.V86DebugSetVirglReadback = function(gpu, enabled) {
        if (!gpu || typeof gpu.direct_scanout !== "function") return false;
        if (!gpu.__v86DebugDirectScanoutOriginal) {
            const directScanout = gpu.direct_scanout;
            gpu.__v86DebugDirectScanoutOriginal = directScanout;
            gpu.direct_scanout = function(scanout) {
                return !this.__v86DebugForceReadback && directScanout.call(this, scanout);
            };
        }
        const virgl = gpu.virgl;
        if (virgl && typeof virgl.read_picture === "function" && !virgl.__v86DebugReadPictureOriginal) {
            const readPicture = virgl.read_picture;
            virgl.__v86DebugReadPictureOriginal = readPicture;
            virgl.read_picture = function(...args) {
                gpu.__v86DebugReadPictureCalls = (gpu.__v86DebugReadPictureCalls || 0) + 1;
                return readPicture.apply(this, args);
            };
        }
        gpu.__v86DebugForceReadback = !!enabled;
        return true;
    };
})(globalThis);
