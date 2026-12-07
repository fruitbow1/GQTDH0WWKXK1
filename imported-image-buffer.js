"use strict";

const ANDROID4_ISO_BYTES = 247463936;
const ANDROID4_LZO_ISO_BYTES = 507539456;
const ANDROID4_CONFIG_OFFSET = 120500 * 2048;
const ANDROID4_CONFIG_BYTES = 1138;
const ANDROID4_CONFIG_SHA256 = "df7c399604f73f59255164b9863e70a73ec1f11b2685f1940db90d0045301e30";
const ANDROID4_BOOT_HOTSET_SCHEMA = "v86-iso-boot-hotset-v1";
const ANDROID4_BOOT_TRACE_SCHEMA = "v86-iso-window-trace-v1";
const ANDROID4_MAX_HOTSET_BYTES = 32 * 1024 * 1024;
const ANDROID4_BOOT_HOTSET_SHA256 = new Set([
  "34dd4fc30b29297f57c24257848be20a836d02264a2bb3948bcbb159f2e2e599",
]);
// The verified fastboot ISO differs from the CheckJNI-off compatibility ISO
// by only these six bytes in one compressed SquashFS block. Native code pins
// the full source ISO SHA-256 before this overlay may be enabled.
const ANDROID4_LEGACY_JNI_PATCHES = [
  { offset: 296868448, expected: [0x05], bytes: [0x07] },
  { offset: 296868457, expected: [0x58, 0x37, 0x28, 0xd3, 0x00],
    bytes: [0x3d, 0x30, 0x29, 0xff, 0x02] },
];
const ANDROID4_CONFIG = `default vesamenu.c32
timeout 600

menu background android-x86.png
menu title Android-x86 Live & Installation CD 2014-09-04
menu color border 0 #ffffffff #00000000
menu color sel 7 #ffffff00 #ff000000
menu color title 0 #ffffffff #00000000
menu color tabmsg 0 #ffffffff #00000000
menu color unsel 0 #ffffffff #00000000
menu color hotsel 0 #ffffff00 #ff000000
menu color hotkey 7 #ffffff00 #00000000

label livem
	menu label Live CD - ^Run Android-x86 without installation
	kernel /kernel
	append initrd=/initrd.img root=/dev/ram0 androidboot.hardware=android_x86 video=-16 quiet SRC= DATA=

label vesa
	menu label Live CD - ^VESA mode
	kernel /kernel
	append initrd=/initrd.img root=/dev/ram0 androidboot.hardware=android_x86 video=-16 quiet nomodeset vga=788 SRC= DATA=

label debug
	menu label Live CD - ^Debug mode
	kernel /kernel
	append initrd=/initrd.img root=/dev/ram0 androidboot.hardware=android_x86 video=-16 vga=788 DEBUG=2 SRC= DATA=

label install
	menu label Installation - ^Install Android-x86 to harddisk
	kernel /kernel
	append initrd=/initrd.img root=/dev/ram0 androidboot.hardware=android_x86 video=-16 INSTALL=1 DEBUG=
`;

// ISO9660 and Joliet directory records for the same isolinux.cfg extent.
const ANDROID4_CONFIG_RECORDS = [
  {
    offset: 62156,
    hex: "8200b4d601000001d6b47204000000000472720904030402f0000000010000010c69736f6c696e75782e6366670052520501894e4d11010069736f6c696e75782e63666750582401b4810000000081b40100000000000001e8030000000003e8e8030000000003e854461a010e720904030402f0720904030402f0720904030402f0",
  },
  {
    offset: 65828,
    hex: "3a00b4d601000001d6b47204000000000472720904030402f0000000010000011800690073006f006c0069006e00750078002e00630066006700",
  },
];

function android4PerformanceBootAvailable(image) {
  return image?.kind === "iso" &&
    (image.size === ANDROID4_ISO_BYTES || image.size === ANDROID4_LZO_ISO_BYTES);
}

// Imported CD-ROMs are read repeatedly in small sectors during Android boot.
// Keep a small, bounded LRU of range responses instead of making a WebKit
// scheme request for every sector. The guest can only read from this buffer.
class BoundedImportedImageBuffer {
  #android4BootAvailable;
  #bootPatches = [];
  #bootPreflight = null;

  constructor(image, windowSize = 512 * 1024, cacheBytes = 64 * 1024 * 1024,
    { traceWindows = false } = {}) {
    this.#android4BootAvailable = android4PerformanceBootAvailable(image);
    this.name = image.name;
    this.url = image.url;
    this.file = image.file;
    this.byteLength = image.size;
    this.windowSize = windowSize;
    this.cacheByteBudget = Math.max(windowSize, cacheBytes);
    this.maxWindows = Math.max(1, Math.floor(cacheBytes / windowSize));
    this.windows = new Map();
    this.hotsetWindows = new Map();
    this.inFlight = new Map();
    this.windowTrace = traceWindows ? new Map() : null;
    this.traceSequence = 0;
    this.destroyed = false;
    this.onload = undefined;
    this.stats = {
      readCalls: 0, readBytes: 0, cacheHits: 0, cacheMisses: 0,
      rangeRequests: 0, rangeBytes: 0, rangeWaitMs: 0, maxRangeWaitMs: 0,
      readWaitMs: 0, maxReadWaitMs: 0,
      hotsetHits: 0, hotsetBytes: 0, hotsetWindows: 0,
    };
  }

  load() { queueMicrotask(() => this.onload?.(Object.create(null))); }

  async enableAndroid4PerformanceBoot({ persistData = false, portrait = false, touch = false, keyboard = false,
    geometry, shareDevice = null, houdini = false, softwareOpenGL = false,
    legacyJNI = false, serialConsole = false, fixAbi = false, dalvikFast = false, guestTuning = "" } = {}) {
    if (this.destroyed) throw new Error("The ISO was closed before Android fast boot could start.");
    if (!this.#android4BootAvailable) {
      throw new Error("Android fast boot requires a verified Android-x86 4.4-r1 no-SSE3 ISO.");
    }
    if (shareDevice !== null && shareDevice !== "sda" && shareDevice !== "sdb") {
      throw new Error("Invalid Android Share disk slot.");
    }
    if (typeof houdini !== "boolean") throw new Error("Invalid Android ARM compatibility option.");
    if (typeof softwareOpenGL !== "boolean") throw new Error("Invalid Android software OpenGL option.");
    if (typeof legacyJNI !== "boolean") throw new Error("Invalid Android legacy app compatibility option.");
    if (typeof fixAbi !== "boolean") throw new Error("Invalid Android CPU ABI option.");
    if (legacyJNI && this.byteLength !== ANDROID4_LZO_ISO_BYTES) {
      throw new Error("Legacy app compatibility requires the verified Android 4 fastboot ISO.");
    }
    if (houdini && persistData !== true) throw new Error("Android ARM compatibility requires a prepared data disk.");
    if (houdini && shareDevice === "sda") throw new Error("Android ARM compatibility reserves sda for its data disk.");
    let videoMode = portrait ? "384x780" : "640x480";
    if (geometry !== undefined) {
      if (!portrait) throw new Error("Custom Android boot geometry requires portrait mode.");
      const { width, height } = window.android4PortraitGeometry(geometry);
      videoMode = `${width}x${height}`;
    }
    if (this.#bootPreflight && (this.#bootPreflight.persistData !== persistData ||
        this.#bootPreflight.videoMode !== videoMode || this.#bootPreflight.touch !== touch ||
        this.#bootPreflight.keyboard !== keyboard || this.#bootPreflight.shareDevice !== shareDevice ||
        this.#bootPreflight.houdini !== houdini || this.#bootPreflight.softwareOpenGL !== softwareOpenGL ||
        this.#bootPreflight.legacyJNI !== legacyJNI ||
        this.#bootPreflight.serialConsole !== serialConsole || this.#bootPreflight.fixAbi !== fixAbi ||
        this.#bootPreflight.dalvikFast !== dalvikFast || this.#bootPreflight.guestTuning !== guestTuning)) {
      throw new Error("Android fast boot options cannot change after preparation starts.");
    }
    const preflight = this.#bootPreflight ??= {
      persistData, videoMode, touch, keyboard, shareDevice, houdini, softwareOpenGL, legacyJNI,
      serialConsole, fixAbi, dalvikFast, guestTuning,
      preparation: this.#prepareAndroid4BootPatches({ persistData, videoMode, touch, keyboard, shareDevice,
        houdini, softwareOpenGL, legacyJNI, serialConsole, fixAbi, dalvikFast, guestTuning }),
    };
    try {
      await preflight.preparation;
    } catch (error) {
      if (this.#bootPreflight === preflight) this.#bootPreflight = null;
      throw error;
    }
  }

  async #prepareAndroid4BootPatches({ persistData, videoMode, touch, keyboard, shareDevice,
    houdini, softwareOpenGL, legacyJNI, serialConsole, fixAbi, dalvikFast, guestTuning }) {
    const readRecord = async ({ offset, hex }) => {
      const expected = Uint8Array.from(hex.match(/../g), (byte) => Number.parseInt(byte, 16));
      const actual = await this.#readBytes(offset, expected.length);
      return actual.every((byte, index) => byte === expected[index]);
    };
    const [sector, ...validRecords] = await Promise.all([
      this.#readBytes(ANDROID4_CONFIG_OFFSET, 2048),
      ...ANDROID4_CONFIG_RECORDS.map(readRecord),
    ]);
    const encoder = new TextEncoder();
    const expectedConfig = encoder.encode(ANDROID4_CONFIG);
    const config = sector.subarray(0, ANDROID4_CONFIG_BYTES);
    if (!validRecords.every(Boolean) || expectedConfig.length !== config.length ||
        !config.every((byte, index) => byte === expectedConfig[index]) ||
        sector.subarray(config.length).some((byte) => byte !== 0)) {
      throw new Error("Android fast boot could not verify the original ISO boot menu.");
    }
    // Custom WebKit schemes can lack SubtleCrypto. The full byte check above
    // verifies the same pinned file independently of WebCrypto availability.
    if (globalThis.crypto?.subtle) {
      const digest = await globalThis.crypto.subtle.digest("SHA-256", config);
      const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      if (hash !== ANDROID4_CONFIG_SHA256) {
        throw new Error("Android fast boot could not verify the original ISO boot menu.");
      }
    }
    const guestPatches = persistData || touch || shareDevice || houdini || softwareOpenGL || fixAbi || dalvikFast || guestTuning ?
      await window.prepareAndroid4TouchGuestPatches(this.#readBytes.bind(this), {
        touch, keyboard, share: shareDevice !== null, swap: persistData, houdini, softwareOpenGL,
        fixAbi, dalvikFast, guestTuning,
    }) : [];
    const legacyJNIPatches = legacyJNI ? await this.#prepareLegacyJNIPatches() : [];
    if (this.destroyed) throw new Error("The ISO was closed before Android fast boot could start.");

    const dataDevice = persistData === true ? "/dev/sda1" : "";
    const fastKernel = guestTuning ? " ROOT=/dev/sr0 lpj=5000000 pnpbios=off" : "";
    const shareOption = shareDevice ? ` V86SHARE=${shareDevice}` : "";
    const consoleOption = serialConsole ? " console=ttyS0,115200n8 androidboot.console=ttyS0" : "";
    const menu = encoder.encode(ANDROID4_CONFIG.replace("default vesamenu.c32\ntimeout 600\n", "default livem\nprompt 0\n")
      .replace("quiet SRC= DATA=\n", `quiet SRC= DATA=${dataDevice} UVESA_MODE=${videoMode}${fastKernel}${shareOption}${consoleOption}\n`));
    const menuSector = new Uint8Array(sector.length);
    menuSector.set(menu);
    const lengths = new Uint8Array(8);
    const fields = new DataView(lengths.buffer);
    fields.setUint32(0, menu.length, true);
    fields.setUint32(4, menu.length, false);
    this.#bootPatches = [
      ...ANDROID4_CONFIG_RECORDS.map(({ offset }) => ({ offset: offset + 10, bytes: lengths })),
      { offset: ANDROID4_CONFIG_OFFSET, bytes: menuSector },
      ...guestPatches,
      ...legacyJNIPatches,
    ];
    for (const cache of [this.windows, this.hotsetWindows]) {
      for (const [index, bytes] of cache) this.#applyBootPatches(index * this.windowSize, bytes);
    }
  }

  async #prepareLegacyJNIPatches() {
    const patches = [];
    for (const patch of ANDROID4_LEGACY_JNI_PATCHES) {
      const actual = await this.#readBytes(patch.offset, patch.expected.length);
      if (!patch.expected.every((byte, index) => actual[index] === byte)) {
        throw new Error("Legacy app compatibility could not verify the Android 4 ISO bytes.");
      }
      patches.push({ offset: patch.offset, bytes: Uint8Array.from(patch.bytes) });
    }
    return patches;
  }

  #applyBootPatches(start, bytes) {
    for (const patch of this.#bootPatches) {
      const first = Math.max(start, patch.offset);
      const last = Math.min(start + bytes.length, patch.offset + patch.bytes.length);
      if (first < last) bytes.set(patch.bytes.subarray(first - patch.offset, last - patch.offset), first - start);
    }
  }

  #prefetchSequential(last) {
    if (last <= 0 || (!this.windows.has(last - 1) && !this.hotsetWindows.has(last - 1))) return;
    const next = last + 1;
    if (next * this.windowSize < this.byteLength && !this.windows.has(next) &&
        !this.hotsetWindows.has(next) && !this.inFlight.has(next)) {
      void this.readWindow(next).catch(() => {});
    }
  }

  get_from_cache(offset, length) {
    if (!length) return new Uint8Array(0);
    const first = Math.floor(offset / this.windowSize);
    const last = Math.floor((offset + length - 1) / this.windowSize);
    if (first === last) {
      const hot = this.hotsetWindows.get(first);
      const bytes = hot || this.windows.get(first);
      const within = offset - first * this.windowSize;
      if (!bytes || within + length > bytes.length) return null;
      if (hot) this.stats.hotsetHits++;
      else {
        this.windows.delete(first);
        this.windows.set(first, bytes);
      }
      return bytes.subarray(within, within + length);
    }
    for (let index = first; index <= last; index++) {
      if (!this.hotsetWindows.has(index) && !this.windows.has(index)) return null;
    }
    const result = new Uint8Array(length);
    for (let index = first; index <= last; index++) {
      const hot = this.hotsetWindows.get(index);
      const bytes = hot || this.windows.get(index);
      if (hot) this.stats.hotsetHits++;
      else {
        this.windows.delete(index);
        this.windows.set(index, bytes);
      }
      const windowStart = index * this.windowSize;
      const copyStart = Math.max(offset, windowStart);
      const copyEnd = Math.min(offset + length, windowStart + bytes.length);
      result.set(bytes.subarray(copyStart - windowStart, copyEnd - windowStart), copyStart - offset);
    }
    return result;
  }

  async readWindow(index) {
    const hot = this.hotsetWindows.get(index);
    if (hot) {
      this.stats.cacheHits++;
      this.stats.hotsetHits++;
      return hot;
    }
    const cached = this.windows.get(index);
    if (cached) {
      this.stats.cacheHits++;
      this.windows.delete(index);
      this.windows.set(index, cached);
      return cached;
    }
    this.stats.cacheMisses++;
    const pending = this.inFlight.get(index);
    if (pending) return pending;

    const start = index * this.windowSize;
    const length = Math.min(this.windowSize, this.byteLength - start);
    const begun = performance.now();
    this.stats.rangeRequests++;
    if (this.windowTrace) {
      let trace = this.windowTrace.get(index);
      if (!trace) {
        trace = { requests: 0, fetches: 0, first: null };
        this.windowTrace.set(index, trace);
      }
      trace.fetches++;
    }
    const fetchWindow = this.file
      ? this.file.slice(start, start + length).arrayBuffer().then(buffer => {
          if (buffer.byteLength !== length) throw new Error("Local ISO returned an incorrect length");
          return new Uint8Array(buffer);
        })
      : new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("GET", this.url, true);
      xhr.responseType = "arraybuffer";
      xhr.setRequestHeader("Range", `bytes=${start}-${start + length - 1}`);
      xhr.onload = () => {
        const bytes = xhr.response && new Uint8Array(xhr.response);
        if (xhr.status !== 206 || bytes?.length !== length) {
          reject(new Error(`ISO read returned HTTP ${xhr.status} or an incorrect length`));
        } else {
          resolve(bytes);
        }
      };
      xhr.onerror = () => reject(new Error("ISO read failed"));
      xhr.onabort = () => reject(new Error("ISO read was cancelled"));
      xhr.send();
    });
    const request = fetchWindow.then((bytes) => {
      const elapsed = performance.now() - begun;
      this.stats.rangeBytes += bytes.length;
      this.stats.rangeWaitMs += elapsed;
      this.stats.maxRangeWaitMs = Math.max(this.stats.maxRangeWaitMs, elapsed);
      if (this.#bootPatches.length) this.#applyBootPatches(start, bytes);
      if (!this.destroyed) {
        this.windows.set(index, bytes);
        while (this.windows.size > this.maxWindows) {
          this.windows.delete(this.windows.keys().next().value);
        }
      }
      return bytes;
    }).finally(() => this.inFlight.delete(index));
    this.inFlight.set(index, request);
    return request;
  }

  #traceDemand(offset, length) {
    if (!this.windowTrace) return;
    const first = Math.floor(offset / this.windowSize);
    const last = Math.floor((offset + length - 1) / this.windowSize);
    for (let index = first; index <= last; index++) {
      let trace = this.windowTrace.get(index);
      if (!trace) {
        trace = { requests: 0, fetches: 0, first: null };
        this.windowTrace.set(index, trace);
      }
      if (trace.first === null) trace.first = this.traceSequence++;
      trace.requests++;
    }
  }

  async #readBytes(offset, length, recordDemand = true) {
    const first = Math.floor(offset / this.windowSize);
    const last = Math.floor((offset + length - 1) / this.windowSize);
    if (recordDemand) this.#traceDemand(offset, length);
    this.#prefetchSequential(last);
    const result = new Uint8Array(length);
    for (let index = first; index <= last; index += 4) {
      const indices = Array.from({ length: Math.min(4, last - index + 1) },
        (_, n) => index + n);
      const windows = await Promise.all(indices.map((i) => this.readWindow(i)));
      for (let n = 0; n < indices.length; n++) {
        const windowStart = indices[n] * this.windowSize;
        const copyStart = Math.max(offset, windowStart);
        const copyEnd = Math.min(offset + length, windowStart + windows[n].length);
        result.set(windows[n].subarray(copyStart - windowStart, copyEnd - windowStart),
          copyStart - offset);
      }
    }
    return result;
  }

  bootTrace(sourceSha256 = null) {
    if (!this.windowTrace) throw new Error("ISO window tracing is disabled");
    return {
      schema: ANDROID4_BOOT_TRACE_SCHEMA,
      sourceSha256,
      sourceBytes: this.byteLength,
      windowSize: this.windowSize,
      windows: Array.from(this.windowTrace, ([index, trace]) => ({ index, ...trace })),
    };
  }

  async installBootHotset(manifest, payload, sourceSha256) {
    if (this.destroyed) throw new Error("The ISO was closed before its boot hotset could load");
    const bytes = payload instanceof Uint8Array ? payload : new Uint8Array(payload);
    if (!manifest || manifest.schema !== ANDROID4_BOOT_HOTSET_SCHEMA ||
        manifest.sourceSha256 !== sourceSha256 || manifest.sourceBytes !== this.byteLength ||
        manifest.windowSize !== this.windowSize || manifest.payloadBytes !== bytes.byteLength ||
        !Array.isArray(manifest.windows) || !manifest.windows.length ||
        bytes.byteLength > ANDROID4_MAX_HOTSET_BYTES ||
        bytes.byteLength > this.cacheByteBudget - this.windowSize) {
      throw new Error("The Android boot hotset does not match this verified ISO");
    }
    if (manifest.payloadSha256 && globalThis.crypto?.subtle) {
      const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
      const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      if (actual !== manifest.payloadSha256) throw new Error("The Android boot hotset failed verification");
    }
    const windows = new Map();
    let at = 0;
    for (const index of manifest.windows) {
      if (!Number.isSafeInteger(index) || index < 0 || windows.has(index)) {
        throw new Error("The Android boot hotset window index is invalid");
      }
      const start = index * this.windowSize;
      const length = Math.min(this.windowSize, this.byteLength - start);
      if (length <= 0 || at + length > bytes.byteLength) {
        throw new Error("The Android boot hotset window is outside the ISO");
      }
      const window = bytes.subarray(at, at + length);
      if (this.#bootPatches.length) this.#applyBootPatches(start, window);
      windows.set(index, window);
      this.windows.delete(index);
      at += length;
    }
    if (at !== bytes.byteLength) throw new Error("The Android boot hotset has trailing bytes");
    this.hotsetWindows = windows;
    this.maxWindows = Math.max(1,
      Math.floor(Math.max(this.windowSize, this.cacheByteBudget - bytes.byteLength) / this.windowSize));
    while (this.windows.size > this.maxWindows) {
      this.windows.delete(this.windows.keys().next().value);
    }
    this.stats.hotsetBytes = bytes.byteLength;
    this.stats.hotsetWindows = windows.size;
  }

  get(offset, length, callback, options) {
    if (this.destroyed || options?.signal?.aborted) return;
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) ||
        offset < 0 || length < 0 || offset + length > this.byteLength) {
      callback(undefined, new Error("ISO read is outside the imported image"));
      return;
    }
    this.stats.readCalls++;
    this.stats.readBytes += length;
    if (!length) { callback(new Uint8Array(0)); return; }
    this.#traceDemand(offset, length);
    const cached = this.get_from_cache(offset, length);
    if (cached) {
      this.stats.cacheHits++;
      callback(cached);
      return;
    }

    const begun = performance.now();
    this.#readBytes(offset, length, false).then((bytes) => {
      const elapsed = performance.now() - begun;
      this.stats.readWaitMs += elapsed;
      this.stats.maxReadWaitMs = Math.max(this.stats.maxReadWaitMs, elapsed);
      if (!this.destroyed && !options?.signal?.aborted) callback(bytes);
    }, (error) => {
      if (!this.destroyed && !options?.signal?.aborted) callback(undefined, error);
    });
  }

  get_and_cache(offset, length, callback, options) {
    this.get(offset, length, callback, options);
  }

  set(_offset, _bytes, callback) {
    callback(undefined, new Error("Imported CD-ROM is read-only"));
  }

  get_buffer(callback) { callback(); }
  get_state() { return []; }
  set_state() { this.windows.clear(); }
  destroy() {
    this.destroyed = true;
    this.windows.clear();
    this.hotsetWindows.clear();
    this.windowTrace?.clear();
  }
}

async function installAndroid4BootHotset(buffer, sourceSha256) {
  if (!(buffer instanceof BoundedImportedImageBuffer) ||
      !ANDROID4_BOOT_HOTSET_SHA256.has(sourceSha256)) return false;
  const prefix = `/assets/android4-boot-hotsets/${sourceSha256}`;
  const [manifestResponse, payloadResponse] = await Promise.all([
    fetch(`${prefix}.json`, { cache: "force-cache" }),
    fetch(`${prefix}.bin`, { cache: "force-cache" }),
  ]);
  if (!manifestResponse.ok || !payloadResponse.ok) {
    throw new Error(`Android boot hotset returned HTTP ${manifestResponse.status}/${payloadResponse.status}`);
  }
  const [manifest, payload] = await Promise.all([
    manifestResponse.json(), payloadResponse.arrayBuffer(),
  ]);
  await buffer.installBootHotset(manifest, payload, sourceSha256);
  return true;
}

window.BoundedImportedImageBuffer = BoundedImportedImageBuffer;
window.android4PerformanceBootAvailable = android4PerformanceBootAvailable;
window.installAndroid4BootHotset = installAndroid4BootHotset;
