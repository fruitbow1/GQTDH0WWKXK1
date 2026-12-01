"use strict";

// SPDX-License-Identifier: Apache-2.0
// ETC1 and ETC2 upload fallbacks for browsers without compressed GPU storage.
// Block layouts follow the Khronos ETC1 extension and OpenGL ES 3.0 spec.
(function(root) {
  const modifiers = [
    2, 8, -2, -8, 5, 17, -5, -17, 9, 29, -9, -29,
    13, 42, -13, -42, 18, 60, -18, -60, 24, 80, -24, -80,
    33, 106, -33, -106, 47, 183, -47, -183,
  ];
  const differences = [0, 1, 2, 3, -4, -3, -2, -1];
  const clamp = value => Math.max(0, Math.min(255, value));
  const expand4 = value => value * 17;
  const expand5 = value => (value << 3) | (value >>> 2);
  const expand6 = value => (value << 2) | (value >>> 4);
  const expand7 = value => (value << 1) | (value >>> 6);
  const distances = [3, 6, 11, 16, 23, 32, 41, 64];
  const alphaModifiers = [
    [-3, -6, -9, -15, 2, 5, 8, 14], [-3, -7, -10, -13, 2, 6, 9, 12],
    [-2, -5, -8, -13, 1, 4, 7, 12], [-2, -4, -6, -13, 1, 3, 5, 12],
    [-3, -6, -8, -12, 2, 5, 7, 11], [-3, -7, -9, -11, 2, 6, 8, 10],
    [-4, -7, -8, -11, 3, 6, 7, 10], [-3, -5, -8, -11, 2, 4, 7, 10],
    [-2, -6, -8, -10, 1, 5, 7, 9], [-2, -5, -8, -10, 1, 4, 7, 9],
    [-2, -4, -8, -10, 1, 3, 7, 9], [-2, -5, -7, -10, 1, 4, 6, 9],
    [-3, -4, -7, -10, 2, 3, 6, 9], [-1, -2, -3, -10, 0, 1, 2, 9],
    [-4, -6, -8, -9, 3, 5, 7, 8], [-3, -5, -7, -9, 2, 4, 6, 8],
  ];

  function decodeBlock(input, at, output, width, height, blockX, blockY, rgb565) {
    const high = ((input[at] << 24) | (input[at + 1] << 16) |
                  (input[at + 2] << 8) | input[at + 3]) >>> 0;
    const low = ((input[at + 4] << 24) | (input[at + 5] << 16) |
                 (input[at + 6] << 8) | input[at + 7]) >>> 0;
    const base = new Int16Array(6);
    if (high & 2) {
      for (let channel = 0; channel < 3; channel++) {
        const shift = 27 - channel * 8;
        const primary = (high >>> shift) & 31;
        base[channel] = expand5(primary);
        base[channel + 3] = expand5((primary + differences[(high >>> (shift - 3)) & 7]) & 31);
      }
    } else {
      for (let channel = 0; channel < 3; channel++) {
        const shift = 28 - channel * 8;
        base[channel] = expand4((high >>> shift) & 15);
        base[channel + 3] = expand4((high >>> (shift - 4)) & 15);
      }
    }
    const flipped = (high & 1) !== 0;
    const tables = [(high >>> 5) & 7, (high >>> 2) & 7];
    for (let y = 0; y < 4; y++) {
      const dstY = blockY + y;
      if (dstY >= height) continue;
      for (let x = 0; x < 4; x++) {
        const dstX = blockX + x;
        if (dstX >= width) continue;
        const half = flipped ? (y >>> 1) : (x >>> 1);
        const pixelBit = y + x * 4;
        const code = ((low >>> pixelBit) & 1) | ((low >>> (pixelBit + 15)) & 2);
        const delta = modifiers[tables[half] * 4 + code];
        const red = clamp(base[half * 3] + delta);
        const green = clamp(base[half * 3 + 1] + delta);
        const blue = clamp(base[half * 3 + 2] + delta);
        if (rgb565) {
          output[dstY * width + dstX] =
            ((red >>> 3) << 11) | ((green >>> 2) << 5) | (blue >>> 3);
        } else {
          const dst = (dstY * width + dstX) * 4;
          output[dst] = red;
          output[dst + 1] = green;
          output[dst + 2] = blue;
          output[dst + 3] = 255;
        }
      }
    }
  }

  function etc2Palette(a, b, c, d, tMode) {
    let first, second, distance;
    if (tMode) {
      first = [((a >>> 1) & 12) | (a & 3), b >>> 4, b & 15];
      second = [c >>> 4, c & 15, d >>> 4];
      distance = distances[((d >>> 1) & 6) | (d & 1)];
      return [first.map(expand4), second.map(v => clamp(expand4(v) + distance)),
        second.map(expand4), second.map(v => clamp(expand4(v) - distance))];
    }
    first = [(a >>> 3) & 15, ((a & 7) << 1) | ((b >>> 4) & 1),
      (b & 8) | ((b & 3) << 1) | (c >>> 7)];
    second = [(c >>> 3) & 15, ((c & 7) << 1) | (d >>> 7), (d >>> 3) & 15];
    const pack = rgb => rgb[0] * 256 + rgb[1] * 16 + rgb[2];
    distance = distances[(d & 4) | ((d & 1) << 1) | Number(pack(first) >= pack(second))];
    return [first, second].flatMap(rgb => [distance, -distance].map(offset =>
      rgb.map(channel => clamp(expand4(channel) + offset))));
  }

  function decodeEtc2Color(input, at, output, width, height, blockX, blockY) {
    const a = input[at], b = input[at + 1], c = input[at + 2], d = input[at + 3];
    const overflow = value => ((value >>> 3) + differences[value & 7]) >>> 0 > 31;
    if (!(d & 2) || (!overflow(a) && !overflow(b) && !overflow(c))) {
      decodeBlock(input, at, output, width, height, blockX, blockY, false);
      return;
    }
    const e = input[at + 4], f = input[at + 5], g = input[at + 6], h = input[at + 7];
    const w = Math.min(4, width - blockX), rows = Math.min(4, height - blockY);
    if (overflow(a) || overflow(b)) {
      const palette = etc2Palette(a, b, c, d, overflow(a));
      const indices = (e << 24) | (f << 16) | (g << 8) | h;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < w; x++) {
          const bit = x * 4 + y;
          const code = ((indices >>> bit) & 1) | ((indices >>> (bit + 15)) & 2);
          const pixel = ((blockY + y) * width + blockX + x) * 4;
          output.set(palette[code], pixel);
          output[pixel + 3] = 255;
        }
      }
      return;
    }
    // Planar colors anchor the origin and the horizontal and vertical axes.
    const origin = [expand6((a >>> 1) & 63), expand7(((a & 1) << 6) | ((b >>> 1) & 63)),
      expand6(((b & 1) << 5) | (c & 24) | ((c & 3) << 1) | (d >>> 7))];
    const horizontal = [expand6(((d >>> 1) & 62) | (d & 1)), expand7(e >>> 1),
      expand6(((e & 1) << 5) | (f >>> 3))];
    const vertical = [expand6(((f & 7) << 3) | (g >>> 5)), expand7(((g & 31) << 2) | (h >>> 6)),
      expand6(h & 63)];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < w; x++) {
        const pixel = ((blockY + y) * width + blockX + x) * 4;
        for (let channel = 0; channel < 3; channel++) {
          const start = origin[channel];
          const gradient = (horizontal[channel] - start) * x + (vertical[channel] - start) * y;
          output[pixel + channel] = clamp(start + ((gradient + 2) >> 2));
        }
        output[pixel + 3] = 255;
      }
    }
  }

  function decodeEtc2Alpha(input, at, output, width, height, blockX, blockY) {
    const base = input[at], multiplier = input[at + 1] >>> 4;
    const table = alphaModifiers[input[at + 1] & 15];
    for (let y = 0; y < Math.min(4, height - blockY); y++) {
      for (let x = 0; x < Math.min(4, width - blockX); x++) {
        const bit = (x * 4 + y) * 3;
        const byte = at + 2 + (bit >>> 3);
        const shift = bit & 7;
        // Alpha selectors are MSB-first and can straddle two bytes.
        const pair = (input[byte] << 8) | input[byte + 1];
        const selector = (pair >>> (13 - shift)) & 7;
        output[((blockY + y) * width + blockX + x) * 4 + 3] =
          clamp(base + multiplier * table[selector]);
      }
    }
  }

  function decode(input, width, height, rgb565, etc2 = false, alpha = false) {
    if (!(input instanceof Uint8Array) || !Number.isInteger(width) ||
        !Number.isInteger(height) || width < 1 || height < 1 ||
        width > 4096 || height > 4096) {
      throw new RangeError("Invalid ETC texture or dimensions");
    }
    const blocksX = Math.ceil(width / 4);
    const blocksY = Math.ceil(height / 4);
    const blockBytes = alpha ? 16 : 8;
    if (input.length !== blocksX * blocksY * blockBytes) {
      throw new RangeError("ETC payload has the wrong length");
    }
    const output = rgb565 ? new Uint16Array(width * height)
      : new Uint8Array(width * height * 4);
    let at = 0;
    for (let y = 0; y < height; y += 4) {
      for (let x = 0; x < width; x += 4, at += blockBytes) {
        if (etc2) decodeEtc2Color(input, at + (alpha ? 8 : 0), output, width, height, x, y);
        else decodeBlock(input, at, output, width, height, x, y, rgb565);
        if (alpha) decodeEtc2Alpha(input, at, output, width, height, x, y);
      }
    }
    return output;
  }
  const api = {
    decodeEtc1Rgba: (input, width, height) => decode(input, width, height, false),
    decodeEtc1Rgb565: (input, width, height) => decode(input, width, height, true),
    decodeEtc2Rgba: (input, width, height, alpha) => decode(input, width, height, false, true, alpha),
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLETc1 = api;
})(typeof window !== "undefined" ? window : globalThis);
