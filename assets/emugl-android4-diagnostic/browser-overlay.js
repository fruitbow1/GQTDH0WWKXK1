"use strict";

// Classic-script, read-only wrapper for the prebuilt Android 4 EmuGL package.
// Load appended-iso-payload.cjs first so window.AppendedIsoPayload exists.
(function (global) {
  const SCHEMA = "v86-android4-emugl-overlay-v1";
  const ISO_SHA256 = "75b9b34c784ec057678f735a12b49541d8bf2886a442ef29c9cbe1e93187b658";
  // The Trebuchet hardware-layer repair changes only system.sfs. All ISO
  // preimages patched below (boot menu, initrd, helper sectors) are unchanged.
  // The performance branch also accepts a pinned lean system.sfs rebuild.
  const COMPATIBLE_ISO_SHA256 = new Set([
    ISO_SHA256,
    "7596bbe252e29a2f840d47736eecda1b338fe93d3538931b354ddfb51b32035c",
    "34dd4fc30b29297f57c24257848be20a836d02264a2bb3948bcbb159f2e2e599",
  ]);
  const ISO_BYTES = 507539456;
  const HOUDINI_VARIANT = "houdini-virtio-forksafe-select";
  const INITRD_BYTES = 1365019;
  const INITRD_END = 48 * 2048 + INITRD_BYTES;
  const INITRD_GAP = 715 * 2048 - INITRD_END;
  const INITRD_RECORDS = [59764, 63618];

  function bytesOf(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    throw new TypeError("Overlay asset must be binary bytes");
  }

  function hexBytes(hex) {
    if (typeof hex !== "string" || hex.length % 2 || !/^[0-9a-f]*$/.test(hex)) {
      throw new Error("Invalid overlay patch hex");
    }
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return bytes;
  }

  async function checkHash(bytes, expected, label) {
    if (!/^[0-9a-f]{64}$/.test(expected)) throw new Error(`Invalid ${label} SHA-256`);
    // WK custom URL schemes can lack SubtleCrypto. The signed app bundle and
    // native ISO hash pin are required by the caller in that case.
    if (!global.crypto?.subtle) return;
    const digest = await global.crypto.subtle.digest("SHA-256", bytes);
    const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    if (actual !== expected) throw new Error(`${label} SHA-256 mismatch`);
  }

  function intersects(offset, length, patch) {
    return offset < patch.offset + patch.bytes.length && offset + length > patch.offset;
  }

  class PatchBuffer {
    constructor(base, patches) {
      if (!base || !Number.isSafeInteger(base.byteLength)) throw new TypeError("A sized virtual ISO is required");
      this.base = base;
      this.patches = patches.slice().sort((a, b) => a.offset - b.offset);
      for (let i = 0; i < this.patches.length; i++) {
        const patch = this.patches[i];
        if (!Number.isSafeInteger(patch.offset) || patch.offset < 0 ||
            !(patch.bytes instanceof Uint8Array) || patch.offset + patch.bytes.length > base.byteLength ||
            (i && this.patches[i - 1].offset + this.patches[i - 1].bytes.length > patch.offset)) {
          throw new Error("Invalid or overlapping virtual ISO patch");
        }
      }
      this.minPatchStart = this.patches.length ? this.patches[0].offset : Infinity;
      this.maxPatchEnd = this.patches.length
        ? this.patches[this.patches.length - 1].offset + this.patches[this.patches.length - 1].bytes.length
        : 0;
      this.name = base.name;
      this.url = base.url;
      this.byteLength = base.byteLength;
      this.onload = undefined;
      this.destroyed = false;
    }

    // The app's ISO progress counters belong to the underlying bounded range
    // cache, not to AppendedIsoPayload's tail-only counters.
    get stats() { return this.base.base?.stats || this.base.stats; }
    get inFlight() { return this.base.base?.inFlight || this.base.inFlight; }

    load() {
      this.base.onload = value => this.onload?.(value);
      this.base.load();
    }

    patchCopy(offset, length, original) {
      if (!original || original.length !== length) return null;
      if (offset >= this.maxPatchEnd || offset + length <= this.minPatchStart) return original;
      let hasOverlap = false;
      for (let i = 0; i < this.patches.length; i++) {
        if (intersects(offset, length, this.patches[i])) { hasOverlap = true; break; }
      }
      // Returning the cached view unchanged avoids an allocation on the
      // common unpatched range. Never mutate the original on an overlap.
      if (!hasOverlap) return original;
      const result = new Uint8Array(original);
      for (let i = 0; i < this.patches.length; i++) {
        const patch = this.patches[i];
        if (!intersects(offset, length, patch)) continue;
        const first = Math.max(offset, patch.offset);
        const last = Math.min(offset + length, patch.offset + patch.bytes.length);
        result.set(patch.bytes.subarray(first - patch.offset, last - patch.offset), first - offset);
      }
      return result;
    }

    get_from_cache(offset, length) {
      if (this.destroyed) return null;
      const original = this.base.get_from_cache?.(offset, length) || null;
      return this.patchCopy(offset, length, original);
    }

    get(offset, length, callback, options) {
      if (this.destroyed || options?.signal?.aborted) return;
      if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) ||
          offset < 0 || length < 0 || offset + length > this.byteLength) {
        callback(undefined, new RangeError("Read outside virtual ISO"));
        return;
      }
      this.base.get(offset, length, (original, error) => {
        if (error || !original) { callback(undefined, error || new Error("Short virtual ISO read")); return; }
        const patched = this.patchCopy(offset, length, original);
        callback(patched, patched ? undefined : new Error("Short virtual ISO read"));
      }, options);
    }

    get_and_cache(offset, length, callback, options) {
      const read = this.base.get_and_cache?.bind(this.base) || this.base.get.bind(this.base);
      read(offset, length, (original, error) => {
        if (error || !original) { callback(undefined, error || new Error("Short virtual ISO read")); return; }
        const patched = this.patchCopy(offset, length, original);
        callback(patched, patched ? undefined : new Error("Short virtual ISO read"));
      }, options);
    }

    set(_offset, _bytes, callback) { callback?.(undefined, new Error("Virtual ISO is read-only")); }
    get_buffer(callback) { callback(); }
    get_state() { return []; }
    set_state() { throw new Error("Virtual ISO state cannot be restored"); }
    destroy() { this.destroyed = true; this.base.destroy?.(); }
  }

  async function defaultAssetLoader(file) {
    const response = await fetch(file, { cache: "force-cache" });
    if (!response.ok) throw new Error(`Could not load overlay asset: ${file}`);
    return new Uint8Array(await response.arrayBuffer());
  }

  function readBase(base, offset, length) {
    return new Promise((resolve, reject) => base.get(offset, length, (data, error) => {
      if (error || !data || data.length !== length) reject(error || new Error("Short prepared ISO read"));
      else resolve(bytesOf(data));
    }));
  }

  function equalBytes(a, b) {
    return a.length === b.length && a.every((byte, index) => byte === b[index]);
  }

  function initrdSuffixLength(record) {
    if (record.length !== 8) return null;
    const field = new DataView(record.buffer, record.byteOffset, record.byteLength);
    const little = field.getUint32(0, true);
    const big = field.getUint32(4, false);
    const length = little - INITRD_BYTES;
    return little === big && length > 19 && length <= INITRD_GAP ? length : null;
  }

  async function inflateBounded(gzip) {
    if (typeof global.DecompressionStream !== "function") return null;
    const reader = new Blob([gzip]).stream()
      .pipeThrough(new global.DecompressionStream("gzip")).getReader();
    const chunks = [];
    let size = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 64 * 1024) throw new Error("Prepared initrd hook is too large");
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const result = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
    return result;
  }

  // WebKit and Node can emit different DEFLATE bytes for the same small CPIO
  // hook. Only this pinned combined variant permits that difference. Both
  // directory records must describe the exact gzip length, all sector padding
  // must be zero, and the inflated archive must equal the packaged preimage.
  async function equivalentHoudiniInitrd(base, manifest, readAsset) {
    if (manifest.variant !== HOUDINI_VARIANT || manifest.transport !== "virtio" ||
        manifest.sourcePreparation?.houdini !== true) return false;
    const records = INITRD_RECORDS.map(offset => manifest.patches.find(item =>
      item.offset === offset && item.bytes === 8 && typeof item.beforeHex === "string"));
    const tailPatch = manifest.patches.find(item => item.offset === INITRD_END &&
      item.bytes === INITRD_GAP && item.beforeFile === "initrd-suffix-preimage.bin");
    if (records.some(record => !record) || !tailPatch) return false;
    try {
      const expectedTail = bytesOf(await readAsset(tailPatch.beforeFile));
      if (expectedTail.length !== INITRD_GAP) return false;
      await checkHash(expectedTail, tailPatch.beforeSha256, "Prepared ISO initrd preimage");
      const actualTail = await readBase(base, INITRD_END, INITRD_GAP);
      const expectedRecords = records.map(item => hexBytes(item.beforeHex));
      for (let i = 0; i < records.length; i++) {
        await checkHash(expectedRecords[i], records[i].beforeSha256,
          "Prepared ISO initrd record preimage");
      }
      const actualRecords = await Promise.all(INITRD_RECORDS.map(offset => readBase(base, offset, 8)));
      const expectedLength = initrdSuffixLength(expectedRecords[0]);
      const actualLength = initrdSuffixLength(actualRecords[0]);
      if (!expectedLength || !actualLength ||
          !equalBytes(expectedRecords[0], expectedRecords[1]) ||
          !equalBytes(actualRecords[0], actualRecords[1])) return false;
      for (const [tail, length] of [[expectedTail, expectedLength], [actualTail, actualLength]]) {
        if (tail[0] !== 0 || tail[1] !== 0x1f || tail[2] !== 0x8b ||
            tail.subarray(length).some(byte => byte !== 0)) return false;
      }
      const expectedArchive = await inflateBounded(expectedTail.subarray(1, expectedLength));
      const actualArchive = await inflateBounded(actualTail.subarray(1, actualLength));
      return !!expectedArchive && !!actualArchive && equalBytes(actualArchive, expectedArchive);
    } catch (_error) {
      return false;
    }
  }

  async function createBrowserEmuGLOverlay(base, manifest, readAsset = defaultAssetLoader,
      { verifiedOriginalIsoSha256 } = {}) {
    if (!global.AppendedIsoPayload) throw new Error("Load AppendedIsoPayload before browser-overlay.js");
    if (!manifest || manifest.schema !== SCHEMA || manifest.mode !== "select" ||
        manifest.originalIsoBytes !== ISO_BYTES || manifest.originalIsoSha256 !== ISO_SHA256 ||
        !COMPATIBLE_ISO_SHA256.has(verifiedOriginalIsoSha256) || base.byteLength !== ISO_BYTES ||
        manifest.payloadOffset !== ISO_BYTES || !Array.isArray(manifest.patches)) {
      throw new Error("Overlay requires the pinned Android 4 ISO and select manifest");
    }
    const payload = bytesOf(await readAsset(manifest.payload.file));
    if (payload.length !== manifest.payload.bytes) throw new Error("Overlay payload size mismatch");
    await checkHash(payload, manifest.payload.sha256, "Overlay payload");
    const tail = new global.AppendedIsoPayload(base, payload);
    if (tail.payloadOffset !== manifest.payloadOffset || tail.byteLength !== manifest.virtualIsoBytes ||
        manifest.payloadSectors !== Math.ceil(payload.length / 2048)) {
      tail.destroy();
      throw new Error("Overlay tail geometry mismatch");
    }
    const patches = [];
    let houdiniInitrdEquivalence;
    try {
      for (const item of manifest.patches) {
        let bytes;
        if (item.hex) bytes = hexBytes(item.hex);
        else if (item.file) bytes = bytesOf(await readAsset(item.file));
        else throw new Error("Overlay patch has no data");
        if (bytes.length !== item.bytes) throw new Error(`Overlay patch size mismatch at ${item.offset}`);
        await checkHash(bytes, item.sha256, `Overlay patch at ${item.offset}`);
        const before = item.beforeHex ? hexBytes(item.beforeHex)
          : item.beforeFile ? bytesOf(await readAsset(item.beforeFile)) : null;
        if (!before || before.length !== item.bytes) throw new Error(`Missing prepared ISO preimage at ${item.offset}`);
        await checkHash(before, item.beforeSha256, `Prepared ISO preimage at ${item.offset}`);
        const actual = await readBase(base, item.offset, item.bytes);
        if (!equalBytes(actual, before)) {
          if (![...INITRD_RECORDS, INITRD_END].includes(item.offset) ||
              !(await (houdiniInitrdEquivalence ??= equivalentHoudiniInitrd(base, manifest, readAsset)))) {
            throw new Error(`Prepared ISO patch preimage mismatch at ${item.offset}`);
          }
        }
        patches.push({ offset: item.offset, bytes });
      }
      return { buffer: new PatchBuffer(tail, patches), manifest };
    } catch (error) {
      tail.destroy();
      throw error;
    }
  }

  global.EmuGLBrowserPatchBuffer = PatchBuffer;
  global.createBrowserEmuGLOverlay = createBrowserEmuGLOverlay;
})(typeof window !== "undefined" ? window : globalThis);

"use strict";

// Concatenated after browser-overlay.js in the isolated VirtIO package.
// The common wrapper still verifies the pinned ISO and every patch preimage.
(function (global) {
  const expectedBrokerSha256 = "3c29617e7ff69f5287417f286df542e1ca1e300f116edf59f3c8e4e9ae21ad9b";
  const expectedCommonSha256 = "043af56eb33131d6023a2c1f8af3e62b903574f882a27fa7a22a12535059fef4";
  const create = global.createBrowserEmuGLOverlay;
  if (typeof create !== "function") throw new Error("Load browser-overlay.js before VirtIO guard");
  global.createBrowserEmuGLOverlay = function (base, manifest, readAsset, options) {
    if (manifest?.transport !== "virtio" || manifest.brokerSha256 !== expectedBrokerSha256 ||
        manifest.brokerCommonSha256 !== expectedCommonSha256) {
      throw new Error("VirtIO overlay requires the pinned broker manifest");
    }
    return create(base, manifest, readAsset, options);
  };
})(typeof window !== "undefined" ? window : globalThis);
