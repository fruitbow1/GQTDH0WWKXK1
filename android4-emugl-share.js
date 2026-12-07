"use strict";

// Add the x86 ABI declaration and, when present, the read-only Files snapshot
// to the verified Android 4 GPU overlay. The packaged GPU hook replaces the
// ordinary fastboot post_detect, so its initrd must be composed afterward.
(function(root) {
  const INITRD_BYTES = 1365019;
  const INITRD_END = 48 * 2048 + INITRD_BYTES;
  const INITRD_GAP = 715 * 2048 - INITRD_END;
  const INITRD_RECORDS = [59764, 63618];
  const MENU_OFFSET = 120500 * 2048;
  const MENU_RECORDS = [62166, 65838];
  const MENU_BYTES = 2048;
  const MENU_SHA256 = "952393f65f2dff98bdeff389edc5b8865198f6922eda5180e252246e28dd5efb";
  const TAIL_SHA256 = {
    touch: "9f9eebbdb6f7c461fe618e8216841d1d3ba829679437e6cf26d8ae6bb64632a1",
    houdini: "9e145447f798acd029272ccf36293142ed8fc83d3ba6174be11e0110d553e9ca",
  };
  const HOUDINI_VARIANT = "houdini-virtio-forksafe-select";
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const align4 = value => (value + 3) & ~3;

  function exactlyOnePatch(overlay, offset, length) {
    const matching = overlay.buffer.patches.filter(patch => patch.offset === offset);
    if (matching.length !== 1 || matching[0].bytes.length !== length ||
        !overlay.manifest.patches.some(item => item.offset === offset && item.bytes === length)) {
      throw new Error(`Android GPU Share lacks verified ISO patch at ${offset}`);
    }
    return matching[0].bytes;
  }

  function lengthRecord(bytes, expected) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const size = view.getUint32(0, true);
    if (bytes.length !== 8 || view.getUint32(4, false) !== size || size !== expected) {
      throw new Error("Android GPU Share ISO9660 length record is inconsistent");
    }
  }

  function encodedLength(size) {
    const bytes = new Uint8Array(8);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, size, true);
    view.setUint32(4, size, false);
    return bytes;
  }

  function parseEntry(bytes, at) {
    if (decoder.decode(bytes.subarray(at, at + 6)) !== "070701" || at + 110 > bytes.length) {
      throw new Error("Android GPU Share initrd has an unexpected CPIO header");
    }
    const field = index => {
      const hex = decoder.decode(bytes.subarray(at + 6 + 8 * index, at + 14 + 8 * index));
      if (!/^[0-9a-fA-F]{8}$/.test(hex)) throw new Error("Invalid Android GPU Share CPIO field");
      return Number.parseInt(hex, 16);
    };
    const size = field(6), nameSize = field(11);
    if (nameSize < 2 || nameSize > 128 || size > 16 * 1024) {
      throw new Error("Android GPU Share CPIO entry exceeds its bound");
    }
    const nameStart = at + 110, dataStart = align4(nameStart + nameSize);
    const next = align4(dataStart + size);
    if (next > bytes.length || bytes[nameStart + nameSize - 1] !== 0) {
      throw new Error("Android GPU Share CPIO entry is truncated");
    }
    return { name: decoder.decode(bytes.subarray(nameStart, nameStart + nameSize - 1)),
      data: bytes.subarray(dataStart, dataStart + size), next };
  }

  function originalHook(archive) {
    const script = parseEntry(archive, 0);
    const trailer = parseEntry(archive, script.next);
    if (script.name !== "scripts/zz-v86-emugl" || trailer.name !== "TRAILER!!!" ||
        trailer.data.length !== 0 || archive.subarray(trailer.next).some(byte => byte !== 0)) {
      throw new Error("Android GPU Share initrd has unexpected files");
    }
    const text = decoder.decode(script.data);
    if (!text.startsWith("post_detect()\n{\n") || !text.endsWith("}\n") ||
        !text.includes("sh /android/v86emugl/setup.sh\n") || text.includes("v86-share")) {
      throw new Error("Android GPU Share post_detect hook is unexpected");
    }
    return text;
  }

  function cpioEntry(inode, mode, name, data) {
    const nameBytes = encoder.encode(`${name}\0`);
    const fields = [inode, mode, 0, 0, 1, 0, data.length, 0, 0, 0, 0, nameBytes.length, 0];
    const header = encoder.encode("070701" + fields.map(value => value.toString(16).padStart(8, "0")).join(""));
    const dataStart = align4(header.length + nameBytes.length);
    const result = new Uint8Array(dataStart + align4(data.length));
    result.set(header);
    result.set(nameBytes, header.length);
    result.set(data, dataStart);
    return result;
  }

  function archiveHook(text) {
    const script = cpioEntry(1, 0o100644, "scripts/zz-v86-emugl", encoder.encode(text));
    const trailer = cpioEntry(0, 0, "TRAILER!!!", new Uint8Array(0));
    const result = new Uint8Array(script.length + trailer.length);
    result.set(script);
    result.set(trailer, script.length);
    return result;
  }

  async function decompress(gzip) {
    const reader = new Blob([gzip]).stream()
      .pipeThrough(new DecompressionStream("gzip")).getReader();
    const chunks = [];
    let size = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 16 * 1024) throw new Error("Android GPU Share initrd hook exceeds its bound");
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const result = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) { result.set(chunk, at); at += chunk.length; }
    return result;
  }

  async function compress(archive) {
    const packed = await new Response(new Blob([archive]).stream()
      .pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
    return new Uint8Array(packed);
  }

  async function createAndroid4GpuShareVariant(overlay, shareDevice,
    { soundBlaster = false, hostVideo = false, dalvikFast = false, guestTuning = "", netDriver = "" } = {}) {
    // The GPU path always has a prepared Android data disk at sda. The Files
    // snapshot, when present, is the second IDE disk, sdb, for the entire boot.
    if (shareDevice !== null && shareDevice !== "sdb") {
      throw new Error("Android GPU Share requires disk sdb");
    }
    const patchClass = root.EmuGLBrowserPatchBuffer;
    const original = overlay?.buffer;
    const manifest = overlay?.manifest;
    const houdini = manifest?.sourcePreparation?.houdini === true;
    const expectedTail = houdini ? TAIL_SHA256.houdini : TAIL_SHA256.touch;
    const tailManifest = manifest?.patches?.find(item => item.offset === INITRD_END);
    const menuManifest = manifest?.patches?.find(item => item.offset === MENU_OFFSET);
    if (typeof patchClass !== "function" || !(original instanceof patchClass) ||
        manifest?.transport !== "virtio" || manifest.runtimeTouch !== true ||
        manifest.sourcePreparation?.persistData !== true ||
        manifest.sourcePreparation?.shareDevice != null ||
        (houdini && manifest.variant !== HOUDINI_VARIANT) ||
        tailManifest?.sha256 !== expectedTail || tailManifest.bytes !== INITRD_GAP ||
        menuManifest?.sha256 !== MENU_SHA256 || menuManifest.bytes !== MENU_BYTES) {
      throw new Error("Android GPU Share requires the verified touch overlay");
    }
    const tail = exactlyOnePatch(overlay, INITRD_END, INITRD_GAP);
    const initrdRecord = exactlyOnePatch(overlay, INITRD_RECORDS[0], 8);
    const originalInitrdSize = new DataView(initrdRecord.buffer,
      initrdRecord.byteOffset, 8).getUint32(0, true);
    lengthRecord(initrdRecord, originalInitrdSize);
    lengthRecord(exactlyOnePatch(overlay, INITRD_RECORDS[1], 8), originalInitrdSize);
    const suffixSize = originalInitrdSize - INITRD_BYTES;
    if (suffixSize < 2 || suffixSize > INITRD_GAP || tail[0] !== 0 ||
        tail.subarray(suffixSize).some(byte => byte !== 0)) {
      throw new Error("Android GPU Share initrd tail is unexpected");
    }
    const packedOriginal = tail.subarray(1, suffixSize);
    const archive = packedOriginal[0] === 0x1f && packedOriginal[1] === 0x8b
      ? await decompress(packedOriginal) : packedOriginal;
    const hook = originalHook(archive);
    const shareInstall = shareDevice ? root.android4ShareInitSnippet : "";
    if (shareDevice && (typeof shareInstall !== "string" ||
        !shareInstall.includes("service v86-share /system/bin/sh /v86-share $V86SHARE"))) {
      throw new Error("Android GPU Share installer is unavailable");
    }
    // The stock guest reports ro.product.cpu.abi=none and refuses native x86
    // APKs. Set x86 before optional Houdini setup and suppress the stock ARM
    // fallback until its translator has actually mounted. A missing archive
    // must not make PackageManager install ARM libraries it cannot load.
    const abi = `printf '\\nro.product.cpu.abi=x86\\n${houdini ? "" : "ro.product.cpu.abi2=none\\n"}' >>/android/default.prop\n`;
    const armAbi = houdini ?
      "if awk '$2==\"/android/system/lib/arm\" { mounted=1 } END { exit !mounted }' /proc/mounts; then v86_arm_abi=armeabi-v7a; else v86_arm_abi=none; fi\nprintf '\\nro.product.cpu.abi2=%s\\n' \"$v86_arm_abi\" >>/android/default.prop\n" : "";
    // The ISA sound card has no PCI ID for the guest's module auto-detection.
    // Probe v86's fixed resources before Android starts its audio service.
    const audioDriver = soundBlaster ?
      "modprobe snd-sb16 isapnp=0 port=0x220 irq=5 dma8=1 dma16=5 || echo 'v86-audio: SB16 driver unavailable'\n" : "";
    // COM3 only carries requests. The host validates every frame and asks
    // before opening a stream. No host data is sent through this device.
    const videoPort = hostVideo ? `cat >>/android/init.rc <<'V86_VIDEO_PORT'

on property:sys.boot_completed=1
    chmod 0222 /dev/ttyS2
V86_VIDEO_PORT
` : "";
    const functionStart = "post_detect()\n{\n";
    const dalvik = dalvikFast ?
      `printf '\ndalvik.vm.execution-mode=int:fast\n' >>/android/default.prop
` : "";
    const perfHelper = guestTuning && await root.android4GuestTuningPatch(
      (offset, length) => new Promise((resolve, reject) =>
        original.get(offset, length, (bytes, error) => error ? reject(error) : resolve(bytes))),
      guestTuning,
    );
    const fastModules = perfHelper
      ? `load_modules(){ modprobe -a virtio_console atkbd psmouse${netDriver === "ne2k" ? " ne2k-pci" : netDriver === "virtio" ? " virtio_net" : ""} 2>/dev/null;}\nfind_network_dev_name(){ :;}\n`
      : "";
    const hookBody = perfHelper && houdini
      ? hook.slice(functionStart.length, -2).replace(
          "dd if=/dev/sr0 bs=2048 skip=120600 count=2 2>/dev/null|sh",
          '[ -n "$V86SHARE" -o -d data/v86-arm-kitkat-v1 ]&&dd if=/dev/sr0 bs=2048 skip=120600 count=2 2>/dev/null|sh',
        )
      : hook.slice(functionStart.length, -2);
    const merged = fastModules + functionStart + abi + dalvik + hookBody +
      armAbi + audioDriver + (perfHelper ? root.android4RunGuestTuning : "") + shareInstall + videoPort + "}\n";
    const packed = await compress(archiveHook(merged));
    const suffixLength = 1 + packed.length;
    if (suffixLength > INITRD_GAP) throw new Error("Android GPU Share hook exceeds the ISO sector");
    const revisedTail = new Uint8Array(INITRD_GAP);
    revisedTail.set(packed, 1);

    const replacements = new Map([
      [INITRD_END, revisedTail],
      ...INITRD_RECORDS.map(offset => [offset, encodedLength(INITRD_BYTES + suffixLength)]),
    ]);
    if (shareDevice || guestTuning) {
      const menu = exactlyOnePatch(overlay, MENU_OFFSET, MENU_BYTES);
      const oldMenuLength = menu.indexOf(0);
      if (oldMenuLength < 0 || menu.subarray(oldMenuLength).some(byte => byte !== 0)) {
        throw new Error("Android GPU Share boot menu is unexpected");
      }
      const oldMenu = decoder.decode(menu.subarray(0, oldMenuLength));
      const needle = " HWACCEL=1 console=ttyS0,115200n8";
      if (oldMenu.split(needle).length !== 2 || oldMenu.includes("V86SHARE=")) {
        throw new Error("Android GPU Share boot arguments are unexpected");
      }
      const extraArgs = [
        ...(guestTuning ? ["ROOT=/dev/sr0", "lpj=5000000", "pnpbios=off"] : []),
        ...(shareDevice ? ["V86SHARE=sdb"] : []),
      ].join(" ");
      const revisedText = oldMenu.replace(needle,
        ` HWACCEL=1 ${extraArgs} console=ttyS0,115200n8`);
      const revisedMenuBytes = encoder.encode(revisedText);
      if (revisedMenuBytes.length >= MENU_BYTES) throw new Error("Android GPU Share boot menu is too long");
      const revisedMenu = new Uint8Array(MENU_BYTES);
      revisedMenu.set(revisedMenuBytes);
      for (const offset of MENU_RECORDS) {
        lengthRecord(exactlyOnePatch(overlay, offset, 8), oldMenuLength);
      }
      replacements.set(MENU_OFFSET, revisedMenu);
      for (const offset of MENU_RECORDS) replacements.set(offset, encodedLength(revisedMenuBytes.length));
    }
    const patches = original.patches.map(item => replacements.has(item.offset)
      ? { offset: item.offset, bytes: replacements.get(item.offset) } : item);
    if (perfHelper) patches.push(perfHelper);
    return new patchClass(original.base, patches);
  }

  root.createAndroid4GpuShareVariant = createAndroid4GpuShareVariant;
  if (typeof module !== "undefined" && module.exports) module.exports = { createAndroid4GpuShareVariant };
})(typeof window !== "undefined" ? window : globalThis);
