"use strict";

// Resolution variants for the verified Android 4 EmuGL ISO. The packaged GPU
// payload and saved data disk stay unchanged; only the boot mode is replaced.
(function(root) {
  const MENU_OFFSET = 120500 * 2048;
  const MENU_BYTES = 2048;
  const MENU_SHA256 = "952393f65f2dff98bdeff389edc5b8865198f6922eda5180e252246e28dd5efb";
  const MENU_RECORD_OFFSETS = [62166, 65838];
  const MENU_RECORD_SHA256 = "eb200ffd6122666bf2e13a6e081540dd3869f53b70ccc5b338c53c7d4ddbae15";
  const ORIGINAL_MODE = new TextEncoder().encode("UVESA_MODE=360x640");
  const COMPACT_MODE = new TextEncoder().encode("UVESA_MODE=288x512");
  const PHONE_MODE = new TextEncoder().encode("UVESA_MODE=392x848");
  const HIGH_MODE = new TextEncoder().encode("UVESA_MODE=720x1280");

  function android4AdaptiveGpuGeometry(viewport) {
    const width = Number(viewport?.width);
    const height = Number(viewport?.height);
    if (!(width > 0) || !(height > 0)) return { width: 360, height: 640 };
    const availableWidth = Math.max(1, width - (viewport.safeLeft || 0) - (viewport.safeRight || 0));
    const availableHeight = Math.max(1, height - (viewport.safeTop || 0) -
      (viewport.safeBottom || 0) - (viewport.bottomGap || 0));
    // Keep the 16-bit framebuffer near the proven 360x640 pixel cost. A wider
    // device gets a shorter guest screen instead of a much larger one.
    const ratio = Math.max(0.42, Math.min(0.85, availableWidth / availableHeight));
    const guestHeight = Math.max(600, Math.min(680,
      Math.floor(Math.sqrt(260000 / ratio) / 8) * 8));
    const guestWidth = Math.max(288, Math.floor(guestHeight * ratio / 8) * 8);
    return { width: guestWidth, height: guestHeight };
  }

  function android4NeedsGpuRefit(currentKey, next) {
    const current = /^(\d+)x(\d+)$/.exec(currentKey || "");
    if (!current || !supportedGeometry(next)) return false;
    // Safe-area and keyboard animations can shift the rounded mode by 8px.
    // Offer a restart only for a material change in the available shape.
    return Math.abs(Number(current[1]) - next.width) >= 24 ||
      Math.abs(Number(current[2]) - next.height) >= 32;
  }

  function supportedGeometry(geometry) {
    if ([
      [360, 640], [288, 512], [392, 848], [720, 1280],
    ].some(([width, height]) => sameGeometry(geometry, width, height))) return true;
    return Number.isInteger(geometry?.width) && Number.isInteger(geometry?.height) &&
      geometry.width >= 288 && geometry.width % 8 === 0 &&
      geometry.height >= 600 && geometry.height <= 680 && geometry.height % 8 === 0 &&
      geometry.width < geometry.height && geometry.width * geometry.height <= 310000;
  }

  function sameGeometry(value, width, height) {
    return value?.width === width && value?.height === height;
  }

  function findOnce(bytes, needle) {
    let found = -1;
    for (let at = 0; at <= bytes.length - needle.length; at++) {
      if (!needle.every((byte, index) => bytes[at + index] === byte)) continue;
      if (found !== -1) throw new Error("Android GPU boot menu repeats its resolution");
      found = at;
    }
    if (found < 0) throw new Error("Android GPU boot menu resolution is unexpected");
    return found;
  }

  function menuLength(bytes) {
    const end = bytes.indexOf(0);
    if (end <= 0 || bytes.subarray(end).some(byte => byte !== 0)) {
      throw new Error("Android GPU boot menu sector has unexpected padding");
    }
    return end;
  }

  function recordLength(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== 8) {
      throw new Error("Android GPU boot menu length record is unavailable");
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const little = view.getUint32(0, true);
    if (view.getUint32(4, false) !== little) {
      throw new Error("Android GPU boot menu length record is inconsistent");
    }
    return little;
  }

  function encodedLength(length) {
    const bytes = new Uint8Array(8);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, length, true);
    view.setUint32(4, length, false);
    return bytes;
  }

  function createAndroid4GpuResolutionVariant(overlay, geometry) {
    if (!root.webkit?.messageHandlers?.debugMetrics && !root.V86BrowserHost) {
      throw new Error("Android GPU resolution is unavailable in this host");
    }
    if (!supportedGeometry(geometry)) {
      throw new Error("Unsupported Android GPU test resolution");
    }
    const patchClass = root.EmuGLBrowserPatchBuffer;
    const original = overlay?.buffer;
    const menuManifest = overlay?.manifest?.patches?.find(item => item.offset === MENU_OFFSET);
    if (typeof patchClass !== "function" || !(original instanceof patchClass) ||
        !sameGeometry(overlay.manifest.sourcePreparation?.geometry, 360, 640) ||
        menuManifest?.bytes !== MENU_BYTES || menuManifest.sha256 !== MENU_SHA256 ||
        menuManifest.file !== "boot-menu-sector.bin" ||
        original.patches.filter(item => item.offset === MENU_OFFSET).length !== 1) {
      throw new Error("Android GPU boot menu is not the verified 360x640 overlay");
    }
    const menu = original.patches.find(item => item.offset === MENU_OFFSET);
    if (!(menu.bytes instanceof Uint8Array) || menu.bytes.length !== MENU_BYTES) {
      throw new Error("Android GPU boot menu sector is unavailable");
    }
    const at = findOnce(menu.bytes, ORIGINAL_MODE);
    if (sameGeometry(geometry, 360, 640)) return original;
    const targetMode = sameGeometry(geometry, 288, 512) ? COMPACT_MODE
      : sameGeometry(geometry, 392, 848) ? PHONE_MODE
      : sameGeometry(geometry, 720, 1280) ? HIGH_MODE
      : new TextEncoder().encode(`UVESA_MODE=${geometry.width}x${geometry.height}`);
    const oldLength = menuLength(menu.bytes);
    const newLength = oldLength + targetMode.length - ORIGINAL_MODE.length;
    if (newLength > MENU_BYTES) {
      throw new Error("Android GPU boot menu sector has no room for the resolution");
    }
    const revisedMenu = new Uint8Array(MENU_BYTES);
    revisedMenu.set(menu.bytes.subarray(0, at));
    revisedMenu.set(targetMode, at);
    revisedMenu.set(menu.bytes.subarray(at + ORIGINAL_MODE.length, oldLength),
      at + targetMode.length);
    const replacements = new Map([[MENU_OFFSET, revisedMenu]]);
    if (newLength !== oldLength) {
      for (const offset of MENU_RECORD_OFFSETS) {
        const manifestRecord = overlay.manifest.patches.find(item => item.offset === offset);
        const record = original.patches.find(item => item.offset === offset);
        if (manifestRecord?.bytes !== 8 ||
            manifestRecord.sha256 !== MENU_RECORD_SHA256 || !record ||
            recordLength(record.bytes) !== oldLength) {
          throw new Error("Android GPU boot menu length records do not match the verified sector");
        }
        replacements.set(offset, encodedLength(newLength));
      }
    }
    const patches = original.patches.map(item => replacements.has(item.offset)
      ? { offset: item.offset, bytes: replacements.get(item.offset) } : item);
    // Replace the verified menu patch over the same appended ISO base. A
    // nested wrapper would add work to every CD-ROM read during the A/B run.
    return new patchClass(original.base, patches);
  }

  root.createAndroid4GpuResolutionVariant = createAndroid4GpuResolutionVariant;
  root.android4AdaptiveGpuGeometry = android4AdaptiveGpuGeometry;
  root.android4NeedsGpuRefit = android4NeedsGpuRefit;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { createAndroid4GpuResolutionVariant, android4AdaptiveGpuGeometry,
      android4NeedsGpuRefit };
  }
})(typeof window !== "undefined" ? window : globalThis);
