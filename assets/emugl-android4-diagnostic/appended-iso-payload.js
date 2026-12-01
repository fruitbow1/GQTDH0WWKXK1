"use strict";

// Experimental, read-only CD-ROM tail. Keeps every original ISO byte intact
// while exposing extra sectors through v86's ATAPI capacity and range reads.
// The guest can read the payload directly by sector number; no ISO9660 table
// or saved Android data disk is changed.
class AppendedIsoPayload {
    constructor(base, payload, sectorSize = 2048) {
        if (!base || !Number.isSafeInteger(base.byteLength) || base.byteLength <= 0) {
            throw new TypeError("A sized read-only ISO buffer is required");
        }
        if (!Number.isSafeInteger(sectorSize) || sectorSize <= 0 || sectorSize & sectorSize - 1) {
            throw new RangeError("Sector size must be a positive power of two");
        }
        this.base = base;
        this.name = base.name;
        this.url = base.url;
        this.originalSize = base.byteLength;
        this.payloadOffset = Math.ceil(this.originalSize / sectorSize) * sectorSize;
        const contents = payload instanceof ArrayBuffer
            ? new Uint8Array(payload) : Uint8Array.from(payload);
        const tailLength = Math.ceil(contents.length / sectorSize) * sectorSize;
        this.tail = new Uint8Array(this.payloadOffset - this.originalSize + tailLength);
        this.tail.set(contents, this.payloadOffset - this.originalSize);
        this.byteLength = this.originalSize + this.tail.length;
        this.onload = undefined;
        this.destroyed = false;
        this.stats = { originalReads: 0, tailReads: 0 };
    }

    load() {
        this.base.onload = information => this.onload?.(information);
        this.base.load();
    }

    get_from_cache(offset, length) {
        if (offset >= this.originalSize && offset + length <= this.byteLength) {
            return this.tail.subarray(offset - this.originalSize, offset - this.originalSize + length);
        }
        if (offset + length <= this.originalSize) return this.base.get_from_cache?.(offset, length) || null;
        return null;
    }

    get(offset, length, callback, options) {
        if (this.destroyed || options?.signal?.aborted) return;
        if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) ||
            offset < 0 || length < 0 || offset + length > this.byteLength) {
            callback(undefined, new RangeError("Read outside virtual ISO"));
            return;
        }
        if (offset >= this.originalSize) {
            this.stats.tailReads++;
            callback(this.tail.slice(offset - this.originalSize, offset - this.originalSize + length));
            return;
        }
        this.stats.originalReads++;
        if (offset + length <= this.originalSize) {
            this.base.get(offset, length, callback, options);
            return;
        }
        const originalLength = this.originalSize - offset;
        this.base.get(offset, originalLength, (first, error) => {
            if (this.destroyed || options?.signal?.aborted) return;
            if (error || !first || first.length !== originalLength) {
                callback(undefined, error || new Error("Short original ISO read"));
                return;
            }
            const bytes = new Uint8Array(length);
            bytes.set(first);
            bytes.set(this.tail.subarray(0, length - originalLength), originalLength);
            callback(bytes);
        }, options);
    }

    get_and_cache(offset, length, callback, options) { this.get(offset, length, callback, options); }
    set(_offset, _bytes, callback) { callback(undefined, new Error("Virtual ISO is read-only")); }
    get_buffer(callback) { callback(); }
    get_state() { return []; }
    set_state() { this.base.set_state?.(); }
    destroy() { this.destroyed = true; this.base.destroy?.(); }
}

if (typeof module !== "undefined" && module.exports) module.exports = { AppendedIsoPayload };
if (typeof window !== "undefined") window.AppendedIsoPayload = AppendedIsoPayload;
