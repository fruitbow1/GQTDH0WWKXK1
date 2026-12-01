"use strict";

window.android4PortraitGeometry = function (geometry = { width: 384, height: 780 }) {
  const width = geometry?.width;
  const height = geometry?.height;
  // The VBE row uses eight-pixel character cells, and Standard v86 caps Y at 1600.
  if (!Number.isInteger(width) || width < 8 || width % 8 !== 0 ||
      !Number.isInteger(height) || height <= width || height > 1600) {
    throw new RangeError("Android portrait mode needs a width divisible by eight and a taller height of at most 1600 pixels.");
  }
  return { width, height };
};

// Use the bundled SeaVGABIOS 1920×1080 RGB565 slot for the selected portrait
// resolution. Only this VM receives the modified copy of the option ROM.
window.createAndroid4PortraitVgaBios = function (source, geometry) {
  const { width, height } = window.android4PortraitGeometry(geometry);
  const bios = new Uint8Array(source.slice(0));
  const modeOffset = 0x526a;
  const originalMode = [0x90, 0x01, 0x06, 0, 0x80, 0x07, 0x38, 0x04, 16, 8, 16, 0, 0, 0xa0];
  if (bios.length !== 0x8e00 || bios[0] !== 0x55 || bios[1] !== 0xaa ||
      bios[2] * 512 !== bios.length || bios.at(-1) !== 0 ||
      bios.reduce((sum, value) => sum + value, 0) % 256 !== 0 ||
      !originalMode.every((value, index) => bios[modeOffset + index] === value)) {
    throw new Error("Android portrait mode could not verify the bundled VGA firmware.");
  }

  const mode = new DataView(bios.buffer, modeOffset);
  mode.setUint16(4, width, true);
  mode.setUint16(6, height, true);
  // The last byte is unused ROM padding. Restore the option ROM checksum.
  bios[bios.length - 1] = -bios.reduce((sum, value) => sum + value, 0) & 0xff;
  return bios.buffer;
};
