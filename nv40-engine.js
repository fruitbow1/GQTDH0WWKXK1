"use strict";

// Opt-in v64 GeForce 6800 GT configuration. The host app decides when to load
// this file and which guest media or saved disk to attach.
(function(root) {
  const MiB = 1024 * 1024;
  const assets = Object.freeze({
    core: "/assets/v64/libv86.js",
    wasm: "/assets/v64/v86.wasm",
    webgpu: "/assets/v64/glbridge/libv86-webgpu.js",
    plugin: "/assets/v64/nv40/v86-geforce-6800.js",
    rom: "/assets/v64/nv40/vgabios-geforce6800.bin",
    bios: "/assets/seabios.bin",
  });

  function options(base, settings = {}) {
    if (!base || typeof base !== "object" || Array.isArray(base)) {
      throw new TypeError("NV40 base options must be an object");
    }
    const vramMiB = settings.vramMiB === undefined ? 128 : settings.vramMiB;
    if (vramMiB !== 128 && vramMiB !== 256) {
      throw new RangeError("NV40 VRAM must be 128 or 256 MiB");
    }
    const memoryMiB = settings.memoryMiB;
    if (memoryMiB !== undefined && (!Number.isInteger(memoryMiB) ||
        memoryMiB < 256 || memoryMiB > 1024)) {
      throw new RangeError("NV40 guest RAM must be 256–1024 MiB");
    }
    const result = {
      ...base,
      wasm_path: assets.wasm,
      bios: { url: assets.bios },
      vga_bios: { url: assets.rom },
      graphics_adapter: "geforce_6800",
      graphics_adapter_path: assets.plugin,
      cpu_type: "x86",
      acpi: false,
      vram_size: vramMiB * MiB,
      memory_size: (memoryMiB === undefined ?
        base.memory_size || 512 * MiB : memoryMiB * MiB),
    };
    // These are options for other display/CPU experiments and must not leak
    // into the independent NV40 machine profile.
    delete result.vga_memory_size;
    delete result.graphics_adapter_test;
    delete result.cpu_worker;
    delete result.cpu_worker_url;
    return result;
  }

  const api = Object.freeze({ assets, options });
  root.V86NV40Engine = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
