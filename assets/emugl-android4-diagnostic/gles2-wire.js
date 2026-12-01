"use strict";

// Bounded KitKat AOSP GLESv2 host decoder for shader setup and simple draws.
// Packet layouts follow the pinned generated gl2_enc.cpp plus GL2Encoder's
// custom glShaderString (2254). Unknown calls fail closed.
(function(root) {
  const state = typeof module !== "undefined" && module.exports
    ? require("./gles2-state-extended.js") : root.EmuGLGLES2State;
  const precision = typeof module !== "undefined" && module.exports
    ? require("./gles2-precision-query.js") : root.EmuGLGLES2Precision;
  const uniform = typeof module !== "undefined" && module.exports
    ? require("./gles2-uniform-extended.js") : root.EmuGLGLES2Uniform;
  const etc1 = typeof module !== "undefined" && module.exports
    ? require("../integration/etc1-decoder.js") : root.EmuGLETc1;
  const OP = Object.freeze({
    activeTexture: 2048, attachShader: 2049, bindAttribLocation: 2050,
    bindBuffer: 2051, bindFramebuffer: 2052, bindRenderbuffer: 2053,
    bindTexture: 2054,
    blendFunc: 2058, bufferData: 2060, bufferSubData: 2061,
    checkFramebufferStatus: 2062,
    clear: 2063, clearColor: 2064, compileShader: 2068,
    compressedTexImage2D: 2069,
    copyTexImage2D: 2071, copyTexSubImage2D: 2072,
    createProgram: 2073, createShader: 2074, deleteProgram: 2078,
    deleteBuffers: 2076, deleteFramebuffers: 2077,
    deleteRenderbuffers: 2079, deleteShader: 2080,
    deleteTextures: 2081, detachShader: 2085,
    disable: 2086,
    disableVertexAttribArray: 2087, drawArrays: 2088, enable: 2090,
    enableVertexAttribArray: 2091, finish: 2092, flush: 2093,
    framebufferRenderbuffer: 2094, framebufferTexture2D: 2095,
    genBuffers: 2097, generateMipmap: 2098, genFramebuffers: 2099,
    genRenderbuffers: 2100, genTextures: 2101,
    getActiveAttrib: 2102, getActiveUniform: 2103,
    getAttribLocation: 2105, getBooleanv: 2106,
    getBufferParameteriv: 2107,
    getError: 2108, getFloatv: 2109, getProgramiv: 2112,
    getFramebufferAttachmentParameteriv: 2110, getIntegerv: 2111,
    getProgramInfoLog: 2113, getShaderiv: 2115,
    getRenderbufferParameteriv: 2114, getShaderInfoLog: 2116, getShaderSource: 2118,
    getTexParameterfv: 2120, getTexParameteriv: 2121,
    getUniformLocation: 2124,
    isEnabled: 2130, isRenderbuffer: 2133, isShader: 2134,
    linkProgram: 2137, readPixels: 2140,
    renderbufferStorage: 2142, scissor: 2144,
    texImage2D: 2153, texParameterf: 2154,
    texParameteri: 2156, texSubImage2D: 2158,
    uniform1i: 2161, uniformMatrix4fv: 2177, useProgram: 2178, validateProgram: 2179,
    vertexAttrib1f: 2180, vertexAttrib1fv: 2181,
    vertexAttrib2f: 2182, vertexAttrib2fv: 2183,
    vertexAttrib3f: 2184, vertexAttrib3fv: 2185,
    vertexAttrib4f: 2186, vertexAttrib4fv: 2187,
    viewport: 2189, vertexAttribPointerData: 2249,
    vertexAttribPointerOffset: 2250, drawElementsOffset: 2251,
    drawElementsData: 2252, getCompressedTextureFormats: 2253,
    shaderString: 2254, finishRoundTrip: 2255,
  });
  const GL = Object.freeze({
    INVALID_ENUM: 0x0500, INVALID_VALUE: 0x0501, INVALID_OPERATION: 0x0502,
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    INFO_LOG_LENGTH: 0x8b84, SHADER_SOURCE_LENGTH: 0x8b88,
    ACTIVE_UNIFORMS: 0x8b86, ACTIVE_UNIFORM_MAX_LENGTH: 0x8b87,
    ACTIVE_ATTRIBUTES: 0x8b89, ACTIVE_ATTRIBUTE_MAX_LENGTH: 0x8b8a,
    RGBA: 0x1908, RGB: 0x1907, BGRA_EXT: 0x80e1,
    ETC1_RGB8_OES: 0x8d64, COMPRESSED_RGB8_ETC2: 0x9274, COMPRESSED_RGBA8_ETC2_EAC: 0x9278,
    COMPRESSED_TEXTURE_FORMATS: 0x86a3,
    ALPHA: 0x1906, LUMINANCE: 0x1909, LUMINANCE_ALPHA: 0x190a,
    BYTE: 0x1400, UNSIGNED_BYTE: 0x1401,
    SHORT: 0x1402, UNSIGNED_SHORT: 0x1403,
    FLOAT: 0x1406, FIXED: 0x140c,
    UNSIGNED_SHORT_4_4_4_4: 0x8033,
    UNSIGNED_SHORT_5_5_5_1: 0x8034,
    UNSIGNED_SHORT_5_6_5: 0x8363,
    TEXTURE_2D: 0x0de1, TEXTURE0: 0x84c0,
    TEXTURE_CUBE_MAP: 0x8513,
    TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515,
    TEXTURE_CUBE_MAP_NEGATIVE_Z: 0x851a,
    TEXTURE_MAG_FILTER: 0x2800, TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803,
    LINEAR: 0x2601, NEAREST_MIPMAP_LINEAR: 0x2702, REPEAT: 0x2901,
    TEXTURE_BINDING_2D: 0x8069, ACTIVE_TEXTURE: 0x84e0,
    ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893,
    ARRAY_BUFFER_BINDING: 0x8894, ELEMENT_ARRAY_BUFFER_BINDING: 0x8895,
    STATIC_DRAW: 0x88e4, STREAM_DRAW: 0x88e0, DYNAMIC_DRAW: 0x88e8,
    BUFFER_SIZE: 0x8764, BUFFER_USAGE: 0x8765,
    FRAMEBUFFER: 0x8d40, FRAMEBUFFER_BINDING: 0x8ca6,
    RENDERBUFFER: 0x8d41,
    COLOR_ATTACHMENT0: 0x8ce0, DEPTH_ATTACHMENT: 0x8d00,
    STENCIL_ATTACHMENT: 0x8d20, DEPTH_STENCIL_ATTACHMENT: 0x821a,
    FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE: 0x8cd0,
    FRAMEBUFFER_ATTACHMENT_OBJECT_NAME: 0x8cd1,
    FRAMEBUFFER_ATTACHMENT_TEXTURE_LEVEL: 0x8cd2,
    FRAMEBUFFER_ATTACHMENT_TEXTURE_CUBE_MAP_FACE: 0x8cd3,
    RENDERBUFFER_WIDTH: 0x8d42, RENDERBUFFER_HEIGHT: 0x8d43,
    RENDERBUFFER_INTERNAL_FORMAT: 0x8d44,
    RENDERBUFFER_RED_SIZE: 0x8d50, RENDERBUFFER_GREEN_SIZE: 0x8d51,
    RENDERBUFFER_BLUE_SIZE: 0x8d52, RENDERBUFFER_ALPHA_SIZE: 0x8d53,
    RENDERBUFFER_DEPTH_SIZE: 0x8d54, RENDERBUFFER_STENCIL_SIZE: 0x8d55,
    RGBA4: 0x8056, RGB5_A1: 0x8057, RGB565: 0x8d62,
    DEPTH_COMPONENT16: 0x81a5, STENCIL_INDEX8: 0x8d48,
    DEPTH24_STENCIL8: 0x88f0,
    CURRENT_PROGRAM: 0x8b8d,
    RENDERBUFFER_BINDING: 0x8ca7,
    TEXTURE_BINDING_CUBE_MAP: 0x8514,
    COLOR_WRITEMASK: 0x0c23, DEPTH_WRITEMASK: 0x0b72,
    COLOR_CLEAR_VALUE: 0x0c22, DEPTH_CLEAR_VALUE: 0x0b73,
    DEPTH_RANGE: 0x0b70, LINE_WIDTH: 0x0b21,
    ALIASED_POINT_SIZE_RANGE: 0x846d, ALIASED_LINE_WIDTH_RANGE: 0x846e,
    CULL_FACE: 0x0b44, CULL_FACE_MODE: 0x0b45, FRONT_FACE: 0x0b46,
    DEPTH_TEST: 0x0b71, DEPTH_FUNC: 0x0b74, DITHER: 0x0bd0,
    BLEND: 0x0be2, BLEND_DST: 0x0be0, BLEND_SRC: 0x0be1,
    BLEND_EQUATION_RGB: 0x8009, BLEND_EQUATION_ALPHA: 0x883d,
    BLEND_COLOR: 0x8005,
    BLEND_DST_RGB: 0x80c8, BLEND_SRC_RGB: 0x80c9,
    BLEND_DST_ALPHA: 0x80ca, BLEND_SRC_ALPHA: 0x80cb,
    POLYGON_OFFSET_FILL: 0x8037,
    POLYGON_OFFSET_FACTOR: 0x8038, POLYGON_OFFSET_UNITS: 0x2a00,
    SAMPLE_ALPHA_TO_COVERAGE: 0x809e, SAMPLE_COVERAGE: 0x80a0,
    SAMPLE_COVERAGE_INVERT: 0x80ab,
    SAMPLE_COVERAGE_VALUE: 0x80aa,
    SAMPLE_BUFFERS: 0x80a8, SAMPLES: 0x80a9,
    SCISSOR_TEST: 0x0c11, SCISSOR_BOX: 0x0c10,
    STENCIL_TEST: 0x0b90, STENCIL_CLEAR_VALUE: 0x0b91,
    STENCIL_FUNC: 0x0b92, STENCIL_VALUE_MASK: 0x0b93,
    STENCIL_FAIL: 0x0b94, STENCIL_PASS_DEPTH_FAIL: 0x0b95,
    STENCIL_PASS_DEPTH_PASS: 0x0b96, STENCIL_REF: 0x0b97,
    STENCIL_WRITEMASK: 0x0b98,
    STENCIL_BACK_FUNC: 0x8800, STENCIL_BACK_FAIL: 0x8801,
    STENCIL_BACK_PASS_DEPTH_FAIL: 0x8802,
    STENCIL_BACK_PASS_DEPTH_PASS: 0x8803,
    STENCIL_BACK_REF: 0x8ca3, STENCIL_BACK_VALUE_MASK: 0x8ca4,
    STENCIL_BACK_WRITEMASK: 0x8ca5,
    VIEWPORT: 0x0ba2, GENERATE_MIPMAP_HINT: 0x8192,
    SHADER_COMPILER: 0x8dfa, NUM_SHADER_BINARY_FORMATS: 0x8df9,
    SUBPIXEL_BITS: 0x0d50, MAX_CUBE_MAP_TEXTURE_SIZE: 0x851c,
    COLOR_BUFFER_BIT: 0x4000,
    TRIANGLES: 4,
    MAX_TEXTURE_SIZE: 0x0d33, MAX_VIEWPORT_DIMS: 0x0d3a,
    MAX_RENDERBUFFER_SIZE: 0x84e8, MAX_VERTEX_ATTRIBS: 0x8869,
    MAX_VERTEX_UNIFORM_VECTORS: 0x8dfb,
    MAX_FRAGMENT_UNIFORM_VECTORS: 0x8dfd,
    MAX_VARYING_VECTORS: 0x8dfc,
    MAX_TEXTURE_IMAGE_UNITS: 0x8872,
    MAX_VERTEX_TEXTURE_IMAGE_UNITS: 0x8b4c,
    MAX_COMBINED_TEXTURE_IMAGE_UNITS: 0x8b4d,
    NUM_COMPRESSED_TEXTURE_FORMATS: 0x86a2,
    RED_BITS: 0x0d52, GREEN_BITS: 0x0d53,
    BLUE_BITS: 0x0d54, ALPHA_BITS: 0x0d55,
    DEPTH_BITS: 0x0d56, STENCIL_BITS: 0x0d57,
    IMPLEMENTATION_COLOR_READ_FORMAT: 0x8b9b,
    IMPLEMENTATION_COLOR_READ_TYPE: 0x8b9a,
    PACK_ALIGNMENT: 0x0d05, UNPACK_ALIGNMENT: 0x0cf5,
  });
  function infoLogLength(log) {
    return log ? new TextEncoder().encode(log).length + 1 : 0;
  }
  const ETC_FORMATS = [GL.ETC1_RGB8_OES, GL.COMPRESSED_RGB8_ETC2, GL.COMPRESSED_RGBA8_ETC2_EAC];
  const MAX_SHADER_SOURCE_BYTES = 1024 * 1024;
  const MAX_TEXTURE_UNITS = 8;
  const MAX_RENDERBUFFER_SIZE = 2048;
  const MAX_RENDERBUFFER_PIXELS = 8 * 1024 * 1024;
  const RENDERBUFFER_FORMATS = new Set([
    GL.RGBA4, GL.RGB5_A1, GL.RGB565, GL.DEPTH_COMPONENT16,
    GL.STENCIL_INDEX8, GL.DEPTH24_STENCIL8,
  ]);
  const FRAMEBUFFER_ATTACHMENTS = new Set([
    GL.COLOR_ATTACHMENT0, GL.DEPTH_ATTACHMENT,
    GL.STENCIL_ATTACHMENT, GL.DEPTH_STENCIL_ATTACHMENT,
  ]);
  const RENDERBUFFER_PARAMETERS = new Set([
    GL.RENDERBUFFER_WIDTH, GL.RENDERBUFFER_HEIGHT,
    GL.RENDERBUFFER_INTERNAL_FORMAT, GL.RENDERBUFFER_RED_SIZE,
    GL.RENDERBUFFER_GREEN_SIZE, GL.RENDERBUFFER_BLUE_SIZE,
    GL.RENDERBUFFER_ALPHA_SIZE, GL.RENDERBUFFER_DEPTH_SIZE,
    GL.RENDERBUFFER_STENCIL_SIZE,
  ]);
  const FRAMEBUFFER_ATTACHMENT_PARAMETERS = new Set([
    GL.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE,
    GL.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME,
    GL.FRAMEBUFFER_ATTACHMENT_TEXTURE_LEVEL,
    GL.FRAMEBUFFER_ATTACHMENT_TEXTURE_CUBE_MAP_FACE,
  ]);
  const isCubeFace = target => target >= GL.TEXTURE_CUBE_MAP_POSITIVE_X &&
    target <= GL.TEXTURE_CUBE_MAP_NEGATIVE_Z;
  const imageBindingTarget = target => target === GL.TEXTURE_2D
    ? GL.TEXTURE_2D : isCubeFace(target) ? GL.TEXTURE_CUBE_MAP : 0;
  // These GLES2 integer states are represented by the same numeric or
  // boolean enum in WebGL2. Object bindings and advertised limits are handled
  // separately below so a host object/limit never leaks into the guest.
  const HOST_INTEGER_SCALARS = new Set([
    GL.CULL_FACE, GL.CULL_FACE_MODE, GL.FRONT_FACE,
    GL.DEPTH_TEST, GL.DEPTH_FUNC, GL.DEPTH_WRITEMASK, GL.DITHER,
    GL.BLEND,
    GL.BLEND_EQUATION_RGB, GL.BLEND_EQUATION_ALPHA,
    GL.BLEND_DST_RGB, GL.BLEND_SRC_RGB,
    GL.BLEND_DST_ALPHA, GL.BLEND_SRC_ALPHA,
    GL.POLYGON_OFFSET_FILL, GL.SAMPLE_ALPHA_TO_COVERAGE,
    GL.SAMPLE_COVERAGE, GL.SAMPLE_COVERAGE_INVERT,
    GL.SAMPLE_BUFFERS, GL.SAMPLES, GL.SCISSOR_TEST,
    GL.STENCIL_TEST, GL.STENCIL_CLEAR_VALUE, GL.STENCIL_FUNC,
    GL.STENCIL_VALUE_MASK, GL.STENCIL_FAIL,
    GL.STENCIL_PASS_DEPTH_FAIL, GL.STENCIL_PASS_DEPTH_PASS,
    GL.STENCIL_REF, GL.STENCIL_WRITEMASK, GL.STENCIL_BACK_FUNC,
    GL.STENCIL_BACK_FAIL, GL.STENCIL_BACK_PASS_DEPTH_FAIL,
    GL.STENCIL_BACK_PASS_DEPTH_PASS, GL.STENCIL_BACK_REF,
    GL.STENCIL_BACK_VALUE_MASK, GL.STENCIL_BACK_WRITEMASK,
    GL.GENERATE_MIPMAP_HINT, GL.SUBPIXEL_BITS,
  ]);
  const HOST_INTEGER_VECTORS = new Map([
    [GL.SCISSOR_BOX, 4], [GL.VIEWPORT, 4], [GL.COLOR_WRITEMASK, 4],
  ]);
  const HOST_FLOAT_SCALARS = new Set([
    ...HOST_INTEGER_SCALARS,
    GL.DEPTH_CLEAR_VALUE, GL.LINE_WIDTH,
    GL.POLYGON_OFFSET_FACTOR, GL.POLYGON_OFFSET_UNITS,
    GL.SAMPLE_COVERAGE_VALUE,
  ]);
  const HOST_FLOAT_VECTORS = new Map([
    ...HOST_INTEGER_VECTORS,
    [GL.COLOR_CLEAR_VALUE, 4], [GL.BLEND_COLOR, 4],
    [GL.DEPTH_RANGE, 2],
    [GL.ALIASED_POINT_SIZE_RANGE, 2],
    [GL.ALIASED_LINE_WIDTH_RANGE, 2],
  ]);
  const GLES2_CAPS = new Set([
    GL.BLEND, GL.CULL_FACE, GL.DEPTH_TEST, GL.DITHER,
    GL.POLYGON_OFFSET_FILL, GL.SAMPLE_ALPHA_TO_COVERAGE,
    GL.SAMPLE_COVERAGE, GL.SCISSOR_TEST, GL.STENCIL_TEST,
  ]);
  const TEXTURE_PARAMETERS = new Map([
    [GL.TEXTURE_MAG_FILTER, GL.LINEAR],
    [GL.TEXTURE_MIN_FILTER, GL.NEAREST_MIPMAP_LINEAR],
    [GL.TEXTURE_WRAP_S, GL.REPEAT],
    [GL.TEXTURE_WRAP_T, GL.REPEAT],
  ]);
  function words(values) {
    const bytes = new Uint8Array(values.length * 4), view = new DataView(bytes.buffer);
    values.forEach((value, n) => view.setUint32(4 * n, value >>> 0, true));
    return bytes;
  }
  function floatWords(values) {
    const bytes = new Uint8Array(values.length * 4), view = new DataView(bytes.buffer);
    values.forEach((value, n) => view.setFloat32(4 * n, value, true));
    return bytes;
  }
  function renameGlslIdentifier(source, original, replacement,
                                includeDirectives = false) {
    if (!source.includes(original)) return source;
    let output = "", at = 0, lineStart = true;
    while (at < source.length) {
      if (lineStart && !includeDirectives) {
        let marker = at;
        while (source[marker] === " " || source[marker] === "\t") marker++;
        if (source[marker] === "#") {
          let end = marker;
          do {
            const newline = source.indexOf("\n", end);
            if (newline < 0) { end = source.length; break; }
            let previous = newline - 1;
            if (source[previous] === "\r") previous--;
            end = newline + 1;
            if (source[previous] !== "\\") break;
          } while (end < source.length);
          output += source.slice(at, end);
          at = end;
          lineStart = true;
          continue;
        }
      }
      if (source.startsWith("//", at)) {
        const end = source.indexOf("\n", at);
        const next = end < 0 ? source.length : end;
        output += source.slice(at, next);
        at = next;
        lineStart = false;
        continue;
      }
      if (source.startsWith("/*", at)) {
        const end = source.indexOf("*/", at + 2);
        const next = end < 0 ? source.length : end + 2;
        const comment = source.slice(at, next);
        output += comment;
        at = next;
        if (comment.includes("\n")) lineStart = true;
        continue;
      }
      if (/[A-Za-z_]/.test(source[at])) {
        let end = at + 1;
        while (end < source.length && /[A-Za-z_0-9]/.test(source[end])) end++;
        const token = source.slice(at, end);
        output += token === original ? replacement : token;
        at = end;
        lineStart = false;
        continue;
      }
      const character = source[at++];
      output += character;
      if (character === "\n") lineStart = true;
      else if (character !== " " && character !== "\t" && character !== "\r") lineStart = false;
    }
    return output;
  }
  function translateShader(source, type) {
    // KitKat's GLES2 guest emits GLSL ES 1.00. WebGL2 uses GLSL ES 3.00.
    // This narrow rewrite supports the common SurfaceFlinger attribute,
    // varying, sampler2D, and single-target fragment output forms; complex
    // shaders fail compile.
    if (/^\s*#version\s+300\s+es/m.test(source)) return source;
    // `texture` is a legal ES 1.00 user symbol but is also the ES 3.00
    // sampling builtin. Rename the old user symbol *before* replacing
    // texture2D calls so `texture2D(texture, uv)` stays unambiguous.
    source = source.replace(/\btexture\b/g, "emuglTexture");
    // Gecko's ES 1.00 compositor defines sample(); ES 3.00 reserves that
    // identifier. Rename code tokens while leaving comments and directives.
    source = renameGlslIdentifier(source, "sample", "emuglSample");
    // Chromium's KitKat compositor uses `#define TextureLookup texture2D`.
    // Rewriting only direct calls leaves that macro expanding to an ES 1.00
    // builtin which does not exist in GLSL ES 3.00. Rewrite identifier tokens
    // in macro directives too, while leaving comments and longer names alone.
    source = renameGlslIdentifier(source, "texture2D", "texture", true);
    source = renameGlslIdentifier(source, "textureCube", "texture", true);
    source = source.replace(/^\s*#version\s+100\s*\n/gm, "")
      .replace(/^\s*#extension\s+GL_OES_EGL_image_external[^\n]*\n/gm, "")
      .replace(/\bsamplerExternalOES\b/g, "sampler2D");
    if (type === GL.VERTEX_SHADER) {
      source = source.replace(/\battribute\b/g, "in")
        .replace(/\bvarying\b/g, "out");
    } else {
      source = source.replace(/\bvarying\b/g, "in");
      // GLES2's gl_FragData[0] names the same single color target as
      // gl_FragColor. GLSL ES 3.00 removes both built-ins in favor of a
      // declared output. Leave other indices untouched: this bridge does
      // not implement multiple draw buffers.
      if (/\bgl_FragColor\b|\bgl_FragData\s*\[\s*0\s*\]/.test(source)) {
        source = "precision highp float;\nout vec4 emuglFragColor;\n" +
          source.replace(/\bgl_FragColor\b/g, "emuglFragColor")
            .replace(/\bgl_FragData\s*\[\s*0\s*\]/g, "emuglFragColor");
      }
    }
    return "#version 300 es\n" + source;
  }
  function hostSymbolName(name) {
    return name.replace(/^texture(?=$|\[)/, "emuglTexture");
  }
  function guestSymbolName(name) {
    return name.replace(/^emuglTexture(?=$|\[)/, "texture");
  }
  class GLES2WireRenderer {
    constructor(gl, onReply, bindDefaultFramebuffer = () => gl.bindFramebuffer(gl.FRAMEBUFFER, null),
                diagnostics = {}) {
      this.gl = gl;
      this.onReply = onReply;
      this.bindDefaultFramebuffer = bindDefaultFramebuffer;
      // The native handler exists only in Debug builds. Keep failure capture
      // out of the normal draw path and bound the data written to its log.
      const debugMetrics = root.webkit?.messageHandlers?.debugMetrics;
      this.onShaderFailure = typeof diagnostics.onShaderFailure === "function"
        ? diagnostics.onShaderFailure
        : debugMetrics && typeof debugMetrics.postMessage === "function"
          ? sample => debugMetrics.postMessage(sample) : null;
      // Only Debug builds time shader work. A status query can wait for the
      // driver, so include that existing query in the measured interval.
      this.profileShaders = diagnostics.profileShaders === true || !!debugMetrics;
      this.shaderClock = typeof diagnostics.now === "function"
        ? diagnostics.now : () => performance.now();
      this.shaderCompileCount = 0;
      this.shaderCompileWallMs = 0;
      this.shaderCompileMaxWallMs = 0;
      this.shaderLinkCount = 0;
      this.shaderLinkWallMs = 0;
      this.shaderLinkMaxWallMs = 0;
      this.shaderFailuresReported = 0;
      this.localErrors = {};
      const etc = gl.getExtension?.("WEBGL_compressed_texture_etc");
      const supported = etc ? Array.from(gl.getParameter?.(gl.COMPRESSED_TEXTURE_FORMATS) || []) : [];
      this.compressedUploadFormats = new Set(supported);
      this.etc1UploadFormat = [GL.ETC1_RGB8_OES, GL.COMPRESSED_RGB8_ETC2]
        .find(format => supported.includes(format));
      this.localShaderObjects = this.createShaderObjects();
      this.useShaderObjects();
      this.textures = new Map();
      this.textureTargets = new Map();
      this.framebuffers = new Map();
      this.renderbuffers = new Map();
      this.renderbufferObjects = new Set();
      this.renderbufferPixels = new Map();
      this.totalRenderbufferPixels = 0;
      this.buffers = new Map();
      this.bufferByteLengths = new Map();
      this.attributeBuffers = new Map();
      this.attributeByteLengths = new Map();
      this.nextTexture = 1;
      this.nextFramebuffer = 1;
      this.nextRenderbuffer = 1;
      this.nextBuffer = 1;
      this.boundTexture = 0;
      this.boundCubeTexture = 0;
      this.activeTextureUnit = 0;
      this.boundTextures = new Uint32Array(MAX_TEXTURE_UNITS);
      this.boundCubeTextures = new Uint32Array(MAX_TEXTURE_UNITS);
      this.boundFramebuffer = 0;
      this.boundRenderbuffer = 0;
      this.boundArrayBuffer = 0;
      this.boundElementArrayBuffer = 0;
      this.totalBufferBytes = 0;
      this.lastUsedProgram = 0;
      this.diagnoseDraw = false;
      this.lastDrawDiagnostic = null;
      this.unpackAlignment = 4;
      this.packAlignment = 4;
      this.maxTextureUploadBytes = 16 * 1024 * 1024;
      this.draws = 0;
      this.readbacks = 0;
      this.vao = gl.createVertexArray();
      this.indexBuffer = gl.createBuffer();
    }
    measureShaderPhase(phase, run) {
      if (!this.profileShaders) return run();
      const started = this.shaderClock();
      try { return run(); }
      finally {
        const elapsed = Math.max(0, this.shaderClock() - started);
        if (phase === "compile") {
          this.shaderCompileCount++;
          this.shaderCompileWallMs += elapsed;
          this.shaderCompileMaxWallMs = Math.max(this.shaderCompileMaxWallMs, elapsed);
        } else {
          this.shaderLinkCount++;
          this.shaderLinkWallMs += elapsed;
          this.shaderLinkMaxWallMs = Math.max(this.shaderLinkMaxWallMs, elapsed);
        }
      }
    }
    createShaderObjects() {
      const { gl } = this;
      const shaders = new Map(), programs = new Map(), uniforms = new Map();
      // The KitKat translator allocates both object types from its SHADER namespace.
      return { shaders, programs, uniforms, nextName: 1, nextUniform: 1,
        dispose() {
          for (const program of programs.values()) gl.deleteProgram(program);
          for (const shader of shaders.values()) gl.deleteShader(shader.object);
          programs.clear();
          shaders.clear();
          uniforms.clear();
        },
      };
    }
    useShaderObjects(group, context) {
      this.shaderObjects = group ? group.shaderObjects ??= this.createShaderObjects() : this.localShaderObjects;
      this.shaders = this.shaderObjects.shaders;
      this.programs = this.shaderObjects.programs;
      this.uniforms = this.shaderObjects.uniforms;
      this.errors = context ?? this.localErrors;
    }
    setError(code) {
      this.errors.pendingGLESError ||= code;
    }
    get maxVertexAttribs() {
      // Client vertex packets need the fixed WebGL context limit. Query it
      // lazily so streams without client attributes never pay for it.
      return this.vertexAttribLimit ??= this.gl.getParameter(GL.MAX_VERTEX_ATTRIBS);
    }
    shaderObject(id) {
      const shader = this.shaders.get(id);
      if (!shader) this.setError(this.programs.has(id) ? GL.INVALID_OPERATION : GL.INVALID_VALUE);
      return shader;
    }
    programObject(id) {
      const program = this.programs.get(id);
      if (!program) this.setError(this.shaders.has(id) ? GL.INVALID_OPERATION : GL.INVALID_VALUE);
      return program;
    }
    reportShaderFailure(kind, id, log, shaderIds) {
      if (!this.onShaderFailure || this.shaderFailuresReported >= 8) return;
      const sourceDetails = shaderIds.map(shaderId => {
        const shader = this.shaders.get(shaderId);
        if (!shader) return { id: shaderId };
        const original = new TextDecoder().decode(shader.sourceBytes ?? undefined);
        const translated = translateShader(original, shader.type);
        return {
          id: shaderId, type: shader.type,
          originalLength: original.length,
          original: original.slice(0, 4096),
          translatedLength: translated.length,
          translated: translated.slice(0, 4096),
          compileLog: (this.gl.getShaderInfoLog(shader.object) || "").slice(0, 2048),
        };
      });
      this.shaderFailuresReported++;
      try {
        this.onShaderFailure({ event: "emugl_shader_failure", kind, id,
          log: (log || "").slice(0, 2048), shaders: sourceDetails });
      } catch (_) {
        // Diagnostics must never affect the guest's graphics stream.
      }
    }
    restoreBufferBindings() {
      const gl = this.gl;
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,
        this.boundArrayBuffer ? this.buffers.get(this.boundArrayBuffer) : null);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,
        this.boundElementArrayBuffer ? this.buffers.get(this.boundElementArrayBuffer) : null);
    }
    restoreTextureBindings(highestUnit = MAX_TEXTURE_UNITS - 1) {
      const gl = this.gl;
      if (!Number.isInteger(highestUnit) || highestUnit < 0 ||
          highestUnit >= MAX_TEXTURE_UNITS) {
        throw new Error("Invalid GLES2 texture restore unit");
      }
      for (let unit = 0; unit <= highestUnit; unit++) {
        const id = this.boundTextures[unit];
        const cubeId = this.boundCubeTextures[unit];
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, id ? this.textures.get(id) : null);
        gl.bindTexture(GL.TEXTURE_CUBE_MAP,
          cubeId ? this.textures.get(cubeId) : null);
      }
      gl.activeTexture(gl.TEXTURE0 + this.activeTextureUnit);
      this.boundTexture = this.boundTextures[this.activeTextureUnit];
      this.boundCubeTexture = this.boundCubeTextures[this.activeTextureUnit];
    }
    captureDrawDiagnostic(opcode, mode, first, count) {
      if (!this.diagnoseDraw) return;
      const gl = this.gl;
      const program = gl.getParameter(gl.CURRENT_PROGRAM);
      const expectedProgram = this.lastUsedProgram
        ? this.programs.get(this.lastUsedProgram) : null;
      const activeCount = program ? gl.getProgramParameter(program, gl.ACTIVE_ATTRIBUTES) : 0;
      const attributes = [];
      for (let index = 0; index < Math.min(activeCount, 8); index++) {
        const info = gl.getActiveAttrib(program, index);
        const location = gl.getAttribLocation(program, info.name);
        if (location < 0) continue;
        attributes.push({ name: info.name, location,
          enabled: gl.getVertexAttrib(location, gl.VERTEX_ATTRIB_ARRAY_ENABLED),
          boundBufferMatches: gl.getVertexAttrib(location,
            gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) === this.attributeBuffers.get(location),
          availableBytes: this.attributeByteLengths.get(location) || 0,
          size: gl.getVertexAttrib(location, gl.VERTEX_ATTRIB_ARRAY_SIZE),
          stride: gl.getVertexAttrib(location, gl.VERTEX_ATTRIB_ARRAY_STRIDE),
          type: gl.getVertexAttrib(location, gl.VERTEX_ATTRIB_ARRAY_TYPE),
        });
      }
      this.lastDrawDiagnostic = { opcode, mode, first, count,
        requestedProgram: this.lastUsedProgram,
        currentProgramMatches: program === expectedProgram,
        programLinked: program ? gl.getProgramParameter(program, gl.LINK_STATUS) : false,
        vaoMatches: gl.getParameter(gl.VERTEX_ARRAY_BINDING) === this.vao,
        framebufferStatus: gl.checkFramebufferStatus(gl.FRAMEBUFFER),
        textureMatches: gl.getParameter(gl.TEXTURE_BINDING_2D) ===
          (this.boundTexture ? this.textures.get(this.boundTexture) : null),
        attributes };
    }
    execute(opcode, view, length) {
      const gl = this.gl;
      const u32 = at => view.getUint32(at, true);
      const i32 = at => view.getInt32(at, true);
      const f32 = at => view.getFloat32(at, true);
      const fixed = size => {
        if (length !== size) throw new Error("Bad GLES2 packet length for " + opcode);
      };
      const object = (map, id, kind) => {
        const value = map.get(id);
        if (!value) throw new Error("Unknown GLES2 " + kind + " " + id);
        return value;
      };
      const stringBytes = (at, size) => {
        if (!size || size > MAX_SHADER_SOURCE_BYTES || at + size > length ||
            view.getUint8(at + size - 1) !== 0) {
          throw new Error("Invalid GLES2 string");
        }
        return new Uint8Array(view.buffer, view.byteOffset + at, size - 1);
      };
      const string = (at, size) => new TextDecoder().decode(stringBytes(at, size));
      const queryText = () => {
        if (length < 24) throw new Error("Truncated GLES2 text query " + opcode);
        const id = u32(8), bufsize = i32(12);
        const lengthSize = u32(16), textSize = u32(20);
        const sourceQuery = opcode === OP.getShaderSource;
        const limit = sourceQuery ? MAX_SHADER_SOURCE_BYTES : 65536;
        if (bufsize < 0 || bufsize > limit || ![0, 4].includes(lengthSize) ||
            textSize !== bufsize || length !== 24 + lengthSize + textSize) {
          throw new Error("Invalid GLES2 text output size for " + opcode);
        }
        let bytes;
        if (opcode === OP.getProgramInfoLog) {
          const program = this.programObject(id);
          if (program) bytes = new TextEncoder().encode(gl.getProgramInfoLog(program) || "");
        } else {
          const shader = this.shaderObject(id);
          bytes = sourceQuery ? shader?.sourceBytes
            : shader && new TextEncoder().encode(gl.getShaderInfoLog(shader.object) || "");
        }
        const output = new Uint8Array(lengthSize + textSize);
        const used = Math.min(bytes?.length ?? 0, Math.max(0, textSize - 1));
        if (lengthSize) new DataView(output.buffer).setUint32(0, used, true);
        if (used) output.set(bytes.subarray(0, used), lengthSize);
        this.onReply(output);
      };
      switch (opcode) {
      case OP.activeTexture:
        fixed(12);
        if (u32(8) < GL.TEXTURE0 || u32(8) >= GL.TEXTURE0 + MAX_TEXTURE_UNITS) {
          throw new Error("Unsupported GLES2 texture unit 0x" + u32(8).toString(16));
        }
        this.activeTextureUnit = u32(8) - GL.TEXTURE0;
        this.boundTexture = this.boundTextures[this.activeTextureUnit];
        this.boundCubeTexture = this.boundCubeTextures[this.activeTextureUnit];
        gl.activeTexture(u32(8));
        gl.bindTexture(gl.TEXTURE_2D,
          this.boundTexture ? this.textures.get(this.boundTexture) : null);
        gl.bindTexture(GL.TEXTURE_CUBE_MAP,
          this.boundCubeTexture ? this.textures.get(this.boundCubeTexture) : null);
        break;
      case OP.genBuffers: {
        const count = i32(8), size = u32(12);
        if (count < 0 || count > 1024 || size !== count * 4 ||
            length !== 16 + size) {
          throw new Error("Invalid GLES2 buffer-name output packet");
        }
        const ids = [];
        for (let index = 0; index < count; index++) {
          const id = this.nextBuffer++;
          this.buffers.set(id, gl.createBuffer());
          ids.push(id);
        }
        this.onReply(words(ids));
        break;
      }
      case OP.bindBuffer: {
        fixed(16);
        const target = u32(8), id = u32(12);
        if (![GL.ARRAY_BUFFER, GL.ELEMENT_ARRAY_BUFFER].includes(target) ||
            id > 1048576) throw new Error("Unsupported GLES2 buffer target/name");
        if (id && !this.buffers.has(id)) {
          this.buffers.set(id, gl.createBuffer());
          this.nextBuffer = Math.max(this.nextBuffer, id + 1);
        }
        if (target === GL.ARRAY_BUFFER) this.boundArrayBuffer = id;
        else {
          this.boundElementArrayBuffer = id;
          gl.bindVertexArray(this.vao);
        }
        gl.bindBuffer(target, id ? this.buffers.get(id) : null);
        break;
      }
      case OP.bindRenderbuffer: {
        fixed(16);
        const target = u32(8), id = u32(12);
        if (target !== GL.RENDERBUFFER || id > 1048576) {
          throw new Error("Unsupported GLES2 renderbuffer target/name");
        }
        if (id && !this.renderbuffers.has(id)) {
          this.renderbuffers.set(id, gl.createRenderbuffer());
          this.nextRenderbuffer = Math.max(this.nextRenderbuffer, id + 1);
        }
        if (id) this.renderbufferObjects.add(id);
        this.boundRenderbuffer = id;
        gl.bindRenderbuffer(GL.RENDERBUFFER,
          id ? this.renderbuffers.get(id) : null);
        break;
      }
      case OP.renderbufferStorage: {
        fixed(24);
        const target = u32(8), format = u32(12);
        const width = i32(16), height = i32(20);
        const oldPixels = this.renderbufferPixels.get(this.boundRenderbuffer) || 0;
        const pixels = width * height;
        if (target !== GL.RENDERBUFFER || !this.boundRenderbuffer ||
            !RENDERBUFFER_FORMATS.has(format) || width < 0 || height < 0 ||
            width > MAX_RENDERBUFFER_SIZE || height > MAX_RENDERBUFFER_SIZE ||
            this.totalRenderbufferPixels - oldPixels + pixels > MAX_RENDERBUFFER_PIXELS) {
          throw new Error("Unsupported GLES2 renderbuffer storage");
        }
        gl.bindRenderbuffer(GL.RENDERBUFFER,
          object(this.renderbuffers, this.boundRenderbuffer, "renderbuffer"));
        gl.renderbufferStorage(GL.RENDERBUFFER, format, width, height);
        this.renderbufferPixels.set(this.boundRenderbuffer, pixels);
        this.totalRenderbufferPixels += pixels - oldPixels;
        break;
      }
      case OP.bufferData: {
        const target = u32(8), size = i32(12), dataSize = u32(16);
        const usage = length >= 24 + dataSize ? u32(20 + dataSize) : 0;
        const id = target === GL.ARRAY_BUFFER ? this.boundArrayBuffer
          : target === GL.ELEMENT_ARRAY_BUFFER ? this.boundElementArrayBuffer : 0;
        const oldSize = this.bufferByteLengths.get(id) || 0;
        if (!id || size < 0 || size > 32 * 1024 * 1024 ||
            this.totalBufferBytes - oldSize + size > 32 * 1024 * 1024 ||
            (dataSize !== 0 && dataSize !== size) ||
            ![GL.STATIC_DRAW, GL.STREAM_DRAW, GL.DYNAMIC_DRAW].includes(usage) ||
            length !== 24 + dataSize) {
          throw new Error("Invalid GLES2 bufferData packet");
        }
        if (target === GL.ELEMENT_ARRAY_BUFFER) gl.bindVertexArray(this.vao);
        gl.bindBuffer(target, object(this.buffers, id, "buffer"));
        if (dataSize) {
          gl.bufferData(target, new Uint8Array(view.buffer,
            view.byteOffset + 20, dataSize), usage);
        } else gl.bufferData(target, size, usage);
        this.bufferByteLengths.set(id, size);
        this.totalBufferBytes += size - oldSize;
        break;
      }
      case OP.bufferSubData: {
        const target = u32(8), offset = i32(12), size = i32(16);
        const dataSize = u32(20);
        const id = target === GL.ARRAY_BUFFER ? this.boundArrayBuffer
          : target === GL.ELEMENT_ARRAY_BUFFER ? this.boundElementArrayBuffer : 0;
        if (!id || offset < 0 || size < 0 || size !== dataSize ||
            length !== 24 + dataSize ||
            offset + size > (this.bufferByteLengths.get(id) || 0)) {
          throw new Error("Invalid GLES2 bufferSubData packet");
        }
        if (target === GL.ELEMENT_ARRAY_BUFFER) gl.bindVertexArray(this.vao);
        gl.bindBuffer(target, object(this.buffers, id, "buffer"));
        gl.bufferSubData(target, offset, new Uint8Array(view.buffer,
          view.byteOffset + 24, dataSize));
        break;
      }
      case OP.deleteBuffers: {
        const count = i32(8), size = u32(12);
        if (count < 0 || count > 1024 || size !== count * 4 ||
            length !== 16 + size) {
          throw new Error("Invalid GLES2 buffer deletion packet");
        }
        for (let index = 0; index < count; index++) {
          const id = u32(16 + index * 4), buffer = this.buffers.get(id);
          if (buffer) gl.deleteBuffer(buffer);
          this.buffers.delete(id);
          this.totalBufferBytes -= this.bufferByteLengths.get(id) || 0;
          this.bufferByteLengths.delete(id);
          if (this.boundArrayBuffer === id) this.boundArrayBuffer = 0;
          if (this.boundElementArrayBuffer === id) this.boundElementArrayBuffer = 0;
        }
        this.restoreBufferBindings();
        break;
      }
      case OP.getBufferParameteriv: {
        fixed(24);
        const target = u32(8), pname = u32(12), id =
          target === GL.ARRAY_BUFFER ? this.boundArrayBuffer
          : target === GL.ELEMENT_ARRAY_BUFFER ? this.boundElementArrayBuffer : 0;
        if (!id || u32(16) !== 4 ||
            ![GL.BUFFER_SIZE, GL.BUFFER_USAGE].includes(pname)) {
          throw new Error("Unsupported GLES2 buffer parameter query");
        }
        if (target === GL.ELEMENT_ARRAY_BUFFER) gl.bindVertexArray(this.vao);
        gl.bindBuffer(target, object(this.buffers, id, "buffer"));
        this.onReply(words([gl.getBufferParameter(target, pname)]));
        break;
      }
      case OP.getBooleanv: {
        // KitKat's generated gl2_enc.cpp reserves `size` GLboolean bytes in
        // the packet, then blocks for exactly those bytes from the decoder.
        const pname = u32(8), size = u32(12);
        if (!size || size > 16 || length !== 16 + size) {
          throw new Error("Invalid GLES2 boolean query packet pname=0x" +
                          pname.toString(16) + " size=" + size);
        }
        let value;
        switch (pname) {
        case GL.NUM_COMPRESSED_TEXTURE_FORMATS: value = ETC_FORMATS.length; break;
        case GL.COMPRESSED_TEXTURE_FORMATS: value = ETC_FORMATS; break;
        // WebGL returns host objects for bindings. Android expects whether
        // the guest's GLuint is zero, independent of the host object handle.
        case GL.FRAMEBUFFER_BINDING: value = this.boundFramebuffer; break;
        case GL.RENDERBUFFER_BINDING: value = this.boundRenderbuffer; break;
        case GL.TEXTURE_BINDING_2D: value = this.boundTexture; break;
        case GL.TEXTURE_BINDING_CUBE_MAP:
          value = this.boundCubeTexture; break;
        case GL.ARRAY_BUFFER_BINDING: value = this.boundArrayBuffer; break;
        case GL.ELEMENT_ARRAY_BUFFER_BINDING:
          value = this.boundElementArrayBuffer; break;
        case GL.CURRENT_PROGRAM: value = this.lastUsedProgram; break;
        case GL.ACTIVE_TEXTURE: value = GL.TEXTURE0 + this.activeTextureUnit; break;
        case GL.PACK_ALIGNMENT: value = this.packAlignment; break;
        case GL.UNPACK_ALIGNMENT: value = this.unpackAlignment; break;
        default: value = gl.getParameter(pname);
        }
        if (value === null || value === undefined || typeof value === "string") {
          throw new Error("Unsupported GLES2 glGetBooleanv pname=0x" +
                          pname.toString(16));
        }
        const values = Array.isArray(value) || ArrayBuffer.isView(value)
          ? Array.from(value) : [value];
        if (values.length !== size || values.some(item =>
          item === null || item === undefined ||
          !["boolean", "number", "object"].includes(typeof item) ||
          (typeof item === "number" && !Number.isFinite(item)))) {
          throw new Error("Mismatched GLES2 glGetBooleanv output pname=0x" +
                          pname.toString(16) + " size=" + size);
        }
        this.onReply(Uint8Array.from(values, item => item ? 1 : 0));
        break;
      }
      case OP.getFloatv: {
        // Pinned KitKat gl2_enc.cpp sends the same sized readback packet as
        // glGetIntegerv, but the returned words are IEEE-754 GLfloat values.
        const pname = u32(8), size = u32(12);
        if (size < 4 || size > 64 || size % 4 || length !== 16 + size) {
          throw new Error("Invalid GLES2 float query packet pname=0x" +
                          pname.toString(16) + " size=" + size);
        }
        let values;
        switch (pname) {
        case GL.NUM_COMPRESSED_TEXTURE_FORMATS: values = [ETC_FORMATS.length]; break;
        case GL.COMPRESSED_TEXTURE_FORMATS: values = ETC_FORMATS; break;
        case GL.FRAMEBUFFER_BINDING: values = [this.boundFramebuffer]; break;
        case GL.TEXTURE_BINDING_2D: values = [this.boundTexture]; break;
        case GL.TEXTURE_BINDING_CUBE_MAP:
          values = [this.boundCubeTexture]; break;
        case GL.RENDERBUFFER_BINDING: values = [this.boundRenderbuffer]; break;
        case GL.ARRAY_BUFFER_BINDING: values = [this.boundArrayBuffer]; break;
        case GL.ELEMENT_ARRAY_BUFFER_BINDING:
          values = [this.boundElementArrayBuffer]; break;
        case GL.CURRENT_PROGRAM: values = [this.lastUsedProgram]; break;
        case GL.ACTIVE_TEXTURE:
          values = [GL.TEXTURE0 + this.activeTextureUnit]; break;
        case GL.PACK_ALIGNMENT: values = [this.packAlignment]; break;
        case GL.UNPACK_ALIGNMENT: values = [this.unpackAlignment]; break;
        case GL.MAX_TEXTURE_SIZE:
          values = [Math.min(2048, gl.getParameter(pname))]; break;
        case GL.MAX_RENDERBUFFER_SIZE:
          values = [Math.min(MAX_RENDERBUFFER_SIZE, gl.getParameter(pname))]; break;
        case GL.MAX_CUBE_MAP_TEXTURE_SIZE:
          values = [Math.min(2048, gl.getParameter(pname))]; break;
        case GL.MAX_VIEWPORT_DIMS:
          values = Array.from(gl.getParameter(pname), value =>
            Math.min(4096, value)); break;
        case GL.MAX_VERTEX_ATTRIBS:
          values = [Math.min(8, this.maxVertexAttribs)]; break;
        case GL.MAX_VERTEX_UNIFORM_VECTORS:
          values = [Math.min(128, gl.getParameter(pname))]; break;
        case GL.MAX_FRAGMENT_UNIFORM_VECTORS:
          values = [Math.min(64, gl.getParameter(pname))]; break;
        case GL.MAX_VARYING_VECTORS:
          values = [Math.min(8, gl.getParameter(pname))]; break;
        case GL.MAX_TEXTURE_IMAGE_UNITS:
        case GL.MAX_COMBINED_TEXTURE_IMAGE_UNITS:
          values = [MAX_TEXTURE_UNITS]; break;
        case GL.MAX_VERTEX_TEXTURE_IMAGE_UNITS:
        case GL.NUM_SHADER_BINARY_FORMATS:
        case GL.STENCIL_BITS:
          values = [0]; break;
        case GL.SHADER_COMPILER: values = [1]; break;
        case GL.BLEND_DST:
          values = [gl.getParameter(GL.BLEND_DST_RGB)]; break;
        case GL.BLEND_SRC:
          values = [gl.getParameter(GL.BLEND_SRC_RGB)]; break;
        case GL.RED_BITS:
        case GL.GREEN_BITS:
        case GL.BLUE_BITS:
        case GL.ALPHA_BITS:
          values = [8]; break;
        case GL.DEPTH_BITS: values = [16]; break;
        case GL.IMPLEMENTATION_COLOR_READ_FORMAT:
          values = [GL.RGBA]; break;
        case GL.IMPLEMENTATION_COLOR_READ_TYPE:
          values = [GL.UNSIGNED_BYTE]; break;
        default:
          if (HOST_FLOAT_SCALARS.has(pname)) {
            const value = gl.getParameter(pname);
            values = typeof value === "number" || typeof value === "boolean"
              ? [Number(value)] : [];
          } else if (HOST_FLOAT_VECTORS.has(pname)) {
            const value = gl.getParameter(pname);
            values = Array.isArray(value) || ArrayBuffer.isView(value)
              ? Array.from(value, Number) : [];
          } else {
            throw new Error("Unsupported GLES2 glGetFloatv pname=0x" +
                            pname.toString(16) + " size=" + size);
          }
          break;
        }
        if (values.length * 4 !== size || values.some(value => !Number.isFinite(value))) {
          throw new Error("Mismatched GLES2 glGetFloatv output pname=0x" +
                          pname.toString(16) + " size=" + size);
        }
        this.onReply(floatWords(values));
        break;
      }
      case OP.genTextures: {
        const count = i32(8), size = u32(12);
        if (count < 0 || count > 1024 || size !== count * 4 ||
            length !== 16 + size) {
          throw new Error("Invalid GLES2 texture-name output buffer");
        }
        const ids = [];
        for (let index = 0; index < count; index++) {
          const id = this.nextTexture++;
          this.textures.set(id, gl.createTexture());
          ids.push(id);
        }
        this.onReply(words(ids));
        break;
      }
      case OP.genRenderbuffers: {
        const count = i32(8), size = u32(12);
        if (count < 0 || count > 1024 || size !== count * 4 ||
            length !== 16 + size) {
          throw new Error("Invalid GLES2 renderbuffer-name output packet");
        }
        const ids = [];
        for (let index = 0; index < count; index++) {
          const id = this.nextRenderbuffer++;
          this.renderbuffers.set(id, gl.createRenderbuffer());
          ids.push(id);
        }
        this.onReply(words(ids));
        break;
      }
      case OP.deleteRenderbuffers: {
        const count = i32(8), size = u32(12);
        if (count < 0 || count > 1024 || size !== count * 4 ||
            length !== 16 + size) {
          throw new Error("Invalid GLES2 renderbuffer deletion packet");
        }
        for (let index = 0; index < count; index++) {
          const id = u32(16 + index * 4), renderbuffer = this.renderbuffers.get(id);
          if (renderbuffer) gl.deleteRenderbuffer(renderbuffer);
          this.renderbuffers.delete(id);
          this.renderbufferObjects.delete(id);
          this.totalRenderbufferPixels -= this.renderbufferPixels.get(id) || 0;
          this.renderbufferPixels.delete(id);
          if (this.boundRenderbuffer === id) this.boundRenderbuffer = 0;
        }
        gl.bindRenderbuffer(GL.RENDERBUFFER,
          this.boundRenderbuffer ? this.renderbuffers.get(this.boundRenderbuffer) : null);
        break;
      }
      case OP.isRenderbuffer:
        fixed(12);
        this.onReply(Uint8Array.of(this.renderbufferObjects.has(u32(8)) ? 1 : 0));
        break;
      case OP.bindTexture: {
        fixed(16);
        const target = u32(8);
        if (target !== GL.TEXTURE_2D && target !== GL.TEXTURE_CUBE_MAP) {
          throw new Error("Unsupported GLES2 texture target 0x" + target.toString(16));
        }
        const id = u32(12);
        if (id && !this.textures.has(id)) this.textures.set(id, gl.createTexture());
        if (id) {
          const previousTarget = this.textureTargets.get(id);
          if (previousTarget && previousTarget !== target) {
            throw new Error("GLES2 texture name rebound to incompatible target");
          }
          this.textureTargets.set(id, target);
        }
        if (target === GL.TEXTURE_2D) {
          this.boundTexture = id;
          this.boundTextures[this.activeTextureUnit] = id;
        } else {
          this.boundCubeTexture = id;
          this.boundCubeTextures[this.activeTextureUnit] = id;
        }
        gl.bindTexture(target, id ? this.textures.get(id) : null);
        break;
      }
      case OP.deleteTextures: {
        const count = i32(8), size = u32(12);
        if (count < 0 || count > 1024 || size !== count * 4 ||
            length !== 16 + size) {
          throw new Error("Invalid GLES2 texture deletion packet");
        }
        for (let index = 0; index < count; index++) {
          const id = u32(16 + index * 4), texture = this.textures.get(id);
          if (texture) gl.deleteTexture(texture);
          this.textures.delete(id);
          this.textureTargets.delete(id);
          if (id) {
            for (let unit = 0; unit < MAX_TEXTURE_UNITS; unit++) {
              const was2D = this.boundTextures[unit] === id;
              const wasCube = this.boundCubeTextures[unit] === id;
              if (!was2D && !wasCube) continue;
              gl.activeTexture(gl.TEXTURE0 + unit);
              if (was2D) {
                this.boundTextures[unit] = 0;
                gl.bindTexture(gl.TEXTURE_2D, null);
              }
              if (wasCube) {
                this.boundCubeTextures[unit] = 0;
                gl.bindTexture(GL.TEXTURE_CUBE_MAP, null);
              }
            }
          }
        }
        gl.activeTexture(gl.TEXTURE0 + this.activeTextureUnit);
        this.boundTexture = this.boundTextures[this.activeTextureUnit];
        this.boundCubeTexture = this.boundCubeTextures[this.activeTextureUnit];
        break;
      }
      case OP.texParameteri: {
        fixed(20);
        const target = u32(8), pname = u32(12), param = i32(16);
        if (![GL.TEXTURE_2D, GL.TEXTURE_CUBE_MAP].includes(target) ||
            !(target === GL.TEXTURE_2D
              ? this.boundTexture : this.boundCubeTexture)) {
          throw new Error("Unsupported GLES2 texture parameter target" +
            ` opcode=${opcode} target=0x${target.toString(16)}` +
            ` activeUnit=${this.activeTextureUnit}` +
            ` bound2D=${this.boundTexture} boundCube=${this.boundCubeTexture}` +
            ` pname=0x${pname.toString(16)} param=0x${(param >>> 0).toString(16)}`);
        }
        gl.texParameteri(target, pname, param);
        break;
      }
      case OP.texParameterf: {
        // Pinned KitKat gl2_enc.cpp sends target, pname, and a 32-bit float
        // in one 20-byte packet. The guest maps GL_TEXTURE_EXTERNAL_OES to
        // GL_TEXTURE_2D before encoding this call.
        fixed(20);
        const param = f32(16);
        if (![GL.TEXTURE_2D, GL.TEXTURE_CUBE_MAP].includes(u32(8)) ||
            !(u32(8) === GL.TEXTURE_2D
              ? this.boundTexture : this.boundCubeTexture) ||
            !Number.isFinite(param)) {
          throw new Error("Unsupported GLES2 float texture parameter");
        }
        gl.texParameterf(u32(8), u32(12), param);
        break;
      }
      case OP.getTexParameterfv:
      case OP.getTexParameteriv: {
        // The KitKat encoder maps TEXTURE_EXTERNAL_OES to TEXTURE_2D before
        // this exact 24-byte scalar readback packet reaches the host.
        fixed(24);
        const target = u32(8), pname = u32(12);
        if (![GL.TEXTURE_2D, GL.TEXTURE_CUBE_MAP].includes(target) ||
            !TEXTURE_PARAMETERS.has(pname) ||
            u32(16) !== 4) {
          throw new Error("Unsupported GLES2 texture parameter query");
        }
        const bound = target === GL.TEXTURE_2D
          ? this.boundTexture : this.boundCubeTexture;
        const value = bound
          ? gl.getTexParameter(target, pname)
          : TEXTURE_PARAMETERS.get(pname);
        if (typeof value !== "number" || !Number.isFinite(value)) {
          throw new Error("Invalid GLES2 texture parameter value");
        }
        this.onReply(opcode === OP.getTexParameterfv
          ? floatWords([value]) : words([value]));
        break;
      }
      case OP.copyTexSubImage2D: {
        // Pinned KitKat gl2_enc.cpp writes eight 32-bit arguments after the
        // header. The currently bound framebuffer is the copy source, and
        // the bound texture is the destination. This is used by Android's
        // app-switcher snapshot path, so do not turn it into a CPU readback.
        fixed(40);
        const target = u32(8), level = i32(12);
        const xoffset = i32(16), yoffset = i32(20);
        const x = i32(24), y = i32(28);
        const width = i32(32), height = i32(36);
        const bindingTarget = imageBindingTarget(target);
        const bound = bindingTarget === GL.TEXTURE_2D
          ? this.boundTexture : this.boundCubeTexture;
        if (!bindingTarget || !bound ||
            level < 0 || level > 11 || xoffset < 0 || yoffset < 0 ||
            xoffset > 2048 || yoffset > 2048 ||
            width < 0 || height < 0 || width > 2048 || height > 2048 ||
            xoffset + width > 2048 || yoffset + height > 2048 ||
            x < -2048 || x > 2048 || y < -2048 || y > 2048) {
          throw new Error("Unsupported GLES2 framebuffer-to-texture copy");
        }
        gl.copyTexSubImage2D(target, level, xoffset, yoffset,
                             x, y, width, height);
        break;
      }
      case OP.copyTexImage2D: {
        // Pinned KitKat encoder writes eight 32-bit fields. Copy directly
        // from the bound framebuffer to a 2D texture or cube-map face.
        fixed(40);
        const target = u32(8), level = i32(12), format = u32(16);
        const x = i32(20), y = i32(24), width = i32(28), height = i32(32);
        const bindingTarget = imageBindingTarget(target);
        const bound = bindingTarget === GL.TEXTURE_2D
          ? this.boundTexture : this.boundCubeTexture;
        if (!bindingTarget || !bound || level < 0 || level > 11 ||
            ![GL.RGB, GL.RGBA].includes(format) ||
            width < 0 || height < 0 || width > 2048 || height > 2048 ||
            (isCubeFace(target) && width !== height) || i32(36) !== 0 ||
            x < -2048 || x > 2048 || y < -2048 || y > 2048) {
          throw new Error("Unsupported GLES2 framebuffer-to-texture image copy");
        }
        gl.copyTexImage2D(target, level, format, x, y, width, height, 0);
        break;
      }
      case OP.getCompressedTextureFormats:
        fixed(16 + ETC_FORMATS.length * 4);
        if (u32(8) !== ETC_FORMATS.length || u32(12) !== ETC_FORMATS.length * 4) {
          throw new Error("Invalid GLES2 compressed format query");
        }
        this.onReply(words(ETC_FORMATS));
        break;
      case OP.generateMipmap: {
        fixed(12);
        const target = u32(8);
        if (![GL.TEXTURE_2D, GL.TEXTURE_CUBE_MAP].includes(target)) {
          throw new Error("Unsupported GLES2 mipmap target 0x" + target.toString(16));
        }
        gl.generateMipmap(target);
        break;
      }
      case OP.compressedTexImage2D: {
        if (length < 40) throw new Error("Truncated GLES2 compressed texture");
        const target = u32(8), level = i32(12), format = u32(16);
        const width = i32(20), height = i32(24), size = u32(36);
        const binding = imageBindingTarget(target);
        const bound = binding === GL.TEXTURE_2D ? this.boundTexture : this.boundCubeTexture;
        const alpha = format === GL.COMPRESSED_RGBA8_ETC2_EAC;
        const expected = Math.ceil(width / 4) * Math.ceil(height / 4) * (alpha ? 16 : 8);
        if (!ETC_FORMATS.includes(format) || !binding || !bound || level < 0 || level > 11 ||
            width < 1 || height < 1 || width > 2048 || height > 2048 ||
            (isCubeFace(target) && width !== height) || i32(28) !== 0 ||
            size !== expected || i32(32) !== size || length !== 40 + size) {
          throw new Error(`Unsupported GLES2 compressed texture format=0x${format.toString(16)} ` +
            `target=0x${target.toString(16)} level=${level} size=${width}x${height} bytes=${size}`);
        }
        const data = new Uint8Array(view.buffer, view.byteOffset + 40, size);
        const originalEtc1 = format === GL.ETC1_RGB8_OES;
        const uploadFormat = originalEtc1 ? this.etc1UploadFormat : this.compressedUploadFormats.has(format) ? format : 0;
        if (uploadFormat) {
          gl.compressedTexImage2D(target, level, uploadFormat, width, height, 0, data);
        } else {
          const pixels = originalEtc1 ? etc1.decodeEtc1Rgb565(data, width, height)
            : etc1.decodeEtc2Rgba(data, width, height, alpha);
          const channels = originalEtc1 ? GL.RGB : GL.RGBA;
          const type = originalEtc1 ? GL.UNSIGNED_SHORT_5_6_5 : GL.UNSIGNED_BYTE;
          gl.pixelStorei(GL.UNPACK_ALIGNMENT, 1);
          try {
            gl.texImage2D(target, level, channels, width, height, 0, channels, type, pixels);
          } finally {
            gl.pixelStorei(GL.UNPACK_ALIGNMENT, this.unpackAlignment);
          }
        }
        break;
      }
      case OP.texImage2D:
      case OP.texSubImage2D: {
        const sub = opcode === OP.texSubImage2D;
        const format = u32(32), type = u32(36), payloadSize = u32(40);
        const width = i32(sub ? 24 : 20), height = i32(sub ? 28 : 24);
        // Android's GLES2 UI uses ES2 alpha/luminance textures for glyphs.
        // WebGL2's RGBA storage needs the ES2 sampling values explicitly:
        // ALPHA -> (0,0,0,A), LUMINANCE -> (L,L,L,1), LA -> (L,L,L,A).
        const legacyChannels = type === GL.UNSIGNED_BYTE
          ? format === GL.ALPHA || format === GL.LUMINANCE ? 1
            : format === GL.LUMINANCE_ALPHA ? 2 : 0
          : 0;
        const bgra = type === GL.UNSIGNED_BYTE && format === GL.BGRA_EXT;
        const bytePixel = type === GL.UNSIGNED_BYTE
          ? format === GL.RGBA || bgra ? 4
            : format === GL.RGB ? 3 : legacyChannels
          : type === GL.UNSIGNED_SHORT_5_6_5 && format === GL.RGB ||
            [GL.UNSIGNED_SHORT_4_4_4_4, GL.UNSIGNED_SHORT_5_5_5_1].includes(type) &&
            format === GL.RGBA ? 2 : 0;
        const rowBytes = width * bytePixel;
        const alignedRowBytes = Math.ceil(rowBytes / this.unpackAlignment) * this.unpackAlignment;
        // The unpack alignment sets the start of each row. The sender need
        // not include padding after the final row of a tightly sized buffer.
        const minimumPayload = height > 0
          ? alignedRowBytes * (height - 1) + rowBytes : 0;
        const fullPayload = alignedRowBytes * height;
        const target = u32(8), level = i32(12);
        const internalFormat = sub ? null : i32(16);
        const border = sub ? null : i32(28);
        const bindingTarget = imageBindingTarget(target);
        const bound = bindingTarget === GL.TEXTURE_2D
          ? this.boundTexture : this.boundCubeTexture;
        if (!bindingTarget || !bound || level < 0 || level > 11 ||
            width < 0 || height < 0 || width > 2048 || height > 2048 ||
            (!sub && isCubeFace(target) && width !== height) ||
            !bytePixel || payloadSize > this.maxTextureUploadBytes ||
            (payloadSize !== fullPayload && payloadSize !== minimumPayload &&
              !(payloadSize === 0 && !sub)) ||
            length !== 44 + payloadSize ||
            (!sub && (internalFormat !== format || border !== 0))) {
          throw new Error("Unsupported GLES2 texture image or subimage" +
            ` opcode=${opcode} target=0x${target.toString(16)}` +
            ` level=${level} size=${width}x${height}` +
            (sub ? "" : ` internalFormat=0x${internalFormat.toString(16)} border=${border}`) +
            ` format=0x${format.toString(16)} type=0x${type.toString(16)}` +
            ` payload=${payloadSize} expected=${minimumPayload}/${fullPayload}` +
            ` alignment=${this.unpackAlignment} bound=${bound}` +
            ` packetLength=${length}`);
        }
        // GLES2 treats a zero-sized subimage as a no-op. WebGL's typed-array
        // overload can reject a null pointer even though no pixels are read.
        if (sub && (width === 0 || height === 0)) break;
        let pixels = null;
        if (payloadSize && (legacyChannels || bgra)) {
          const source = new Uint8Array(view.buffer, view.byteOffset + 44, payloadSize);
          pixels = new Uint8Array(width * height * 4);
          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
              const src = y * alignedRowBytes + x * (bgra ? 4 : legacyChannels);
              const dst = (y * width + x) * 4;
              if (bgra) {
                pixels[dst] = source[src + 2];
                pixels[dst + 1] = source[src + 1];
                pixels[dst + 2] = source[src];
                pixels[dst + 3] = source[src + 3];
                continue;
              }
              const lum = source[src];
              pixels[dst] = format === GL.ALPHA ? 0 : lum;
              pixels[dst + 1] = format === GL.ALPHA ? 0 : lum;
              pixels[dst + 2] = format === GL.ALPHA ? 0 : lum;
              pixels[dst + 3] = format === GL.ALPHA ? lum
                : format === GL.LUMINANCE ? 255 : source[src + 1];
            }
          }
        } else if (payloadSize && bytePixel === 2) {
          pixels = new Uint16Array(fullPayload / 2);
          for (let index = 0; index < payloadSize / 2; index++) {
            pixels[index] = view.getUint16(44 + index * 2, true);
          }
        } else if (payloadSize) {
          const source = new Uint8Array(view.buffer, view.byteOffset + 44, payloadSize);
          if (payloadSize === fullPayload) pixels = source;
          else {
            pixels = new Uint8Array(fullPayload);
            pixels.set(source);
          }
        }
        gl.pixelStorei(gl.UNPACK_ALIGNMENT,
          legacyChannels || bgra ? 1 : this.unpackAlignment);
        const hostFormat = legacyChannels || bgra ? GL.RGBA : format;
        if (sub) gl.texSubImage2D(target, level, i32(16), i32(20),
                                  width, height, hostFormat, type, pixels);
        else gl.texImage2D(target, level, hostFormat, width, height, 0,
                           hostFormat, type, pixels);
        if (legacyChannels || bgra) gl.pixelStorei(gl.UNPACK_ALIGNMENT, this.unpackAlignment);
        break;
      }
      case OP.checkFramebufferStatus:
        fixed(12);
        if (u32(8) !== GL.FRAMEBUFFER) {
          throw new Error("Unsupported GLES2 framebuffer status target");
        }
        this.onReply(words([gl.checkFramebufferStatus(gl.FRAMEBUFFER)]));
        break;
      case OP.getRenderbufferParameteriv: {
        // Generated KitKat encoder reserves four reply bytes in this exact
        // 24-byte packet after target, pname, and output size.
        fixed(24);
        const target = u32(8), pname = u32(12);
        if (target !== GL.RENDERBUFFER || !this.boundRenderbuffer ||
            !RENDERBUFFER_PARAMETERS.has(pname) || u32(16) !== 4) {
          throw new Error("Unsupported GLES2 renderbuffer parameter query");
        }
        gl.bindRenderbuffer(GL.RENDERBUFFER,
          object(this.renderbuffers, this.boundRenderbuffer, "renderbuffer"));
        const value = gl.getRenderbufferParameter(GL.RENDERBUFFER, pname);
        if (!Number.isInteger(value)) {
          throw new Error("Invalid GLES2 renderbuffer parameter value");
        }
        this.onReply(words([value]));
        break;
      }
      case OP.getFramebufferAttachmentParameteriv: {
        fixed(28);
        const target = u32(8), attachment = u32(12), pname = u32(16);
        if (target !== GL.FRAMEBUFFER || !FRAMEBUFFER_ATTACHMENTS.has(attachment) ||
            !FRAMEBUFFER_ATTACHMENT_PARAMETERS.has(pname) || u32(20) !== 4) {
          throw new Error("Unsupported GLES2 framebuffer attachment query");
        }
        let value = gl.getFramebufferAttachmentParameter(
          GL.FRAMEBUFFER, attachment, pname);
        if (pname === GL.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME) {
          if (value === null) value = 0;
          else if (typeof value === "object") {
            const entries = [...this.renderbuffers, ...this.textures];
            value = entries.find(([, hostObject]) => hostObject === value)?.[0];
          }
        }
        if (!Number.isInteger(value)) {
          throw new Error("Unknown GLES2 framebuffer attachment object/value");
        }
        this.onReply(words([value]));
        break;
      }
      case OP.genFramebuffers: {
        const count = i32(8), size = u32(12);
        if (count < 0 || count > 1024 || size !== count * 4 ||
            length !== 16 + size) {
          throw new Error("Invalid GLES2 framebuffer-name output buffer");
        }
        const ids = [];
        for (let index = 0; index < count; index++) {
          const id = this.nextFramebuffer++;
          this.framebuffers.set(id, gl.createFramebuffer());
          ids.push(id);
        }
        this.onReply(words(ids));
        break;
      }
      case OP.deleteFramebuffers: {
        const count = i32(8), size = u32(12);
        if (count < 0 || count > 1024 || size !== count * 4 ||
            length !== 16 + size) {
          throw new Error("Invalid GLES2 framebuffer deletion packet");
        }
        for (let index = 0; index < count; index++) {
          const id = u32(16 + index * 4), framebuffer = this.framebuffers.get(id);
          if (framebuffer) gl.deleteFramebuffer(framebuffer);
          this.framebuffers.delete(id);
          if (this.boundFramebuffer === id) this.boundFramebuffer = 0;
        }
        break;
      }
      case OP.framebufferRenderbuffer:
        fixed(24);
        if (u32(8) !== GL.FRAMEBUFFER ||
            !FRAMEBUFFER_ATTACHMENTS.has(u32(12)) ||
            u32(16) !== GL.RENDERBUFFER ||
            (u32(20) && !this.renderbuffers.has(u32(20)))) {
          throw new Error("Unsupported GLES2 framebuffer renderbuffer attachment");
        }
        gl.framebufferRenderbuffer(GL.FRAMEBUFFER, u32(12), GL.RENDERBUFFER,
          u32(20) ? this.renderbuffers.get(u32(20)) : null);
        break;
      case OP.framebufferTexture2D:
        fixed(28);
        if (u32(8) !== GL.FRAMEBUFFER || !imageBindingTarget(u32(16)) ||
            (u32(20) && this.textureTargets.get(u32(20)) !==
              imageBindingTarget(u32(16)))) {
          throw new Error("Unsupported GLES2 framebuffer texture attachment");
        }
        gl.framebufferTexture2D(gl.FRAMEBUFFER, u32(12), u32(16),
                                u32(20) ? this.textures.get(u32(20)) : null, i32(24));
        break;
      case OP.getIntegerv: {
        const pname = u32(8), size = u32(12);
        if (size < 4 || size > 16 || size % 4 || length !== 16 + size) {
          throw new Error("Invalid GLES2 integer query packet pname=0x" +
                          pname.toString(16) + " size=" + size);
        }
        let values;
        switch (pname) {
        case GL.NUM_COMPRESSED_TEXTURE_FORMATS: values = [ETC_FORMATS.length]; break;
        case GL.COMPRESSED_TEXTURE_FORMATS: values = ETC_FORMATS; break;
        case GL.FRAMEBUFFER_BINDING:
          // WebGL reports an object here. The guest expects its own GLuint,
          // including zero for the current EGL window surface.
          values = [this.boundFramebuffer]; break;
        case GL.ACTIVE_TEXTURE:
          values = [GL.TEXTURE0 + this.activeTextureUnit]; break;
        case GL.TEXTURE_BINDING_2D:
          values = [this.boundTexture]; break;
        case GL.TEXTURE_BINDING_CUBE_MAP:
          values = [this.boundCubeTexture]; break;
        case GL.RENDERBUFFER_BINDING:
          values = [this.boundRenderbuffer]; break;
        case GL.ARRAY_BUFFER_BINDING:
          values = [this.boundArrayBuffer]; break;
        case GL.ELEMENT_ARRAY_BUFFER_BINDING:
          values = [this.boundElementArrayBuffer]; break;
        case GL.CURRENT_PROGRAM:
          values = [this.lastUsedProgram]; break;
        case GL.PACK_ALIGNMENT:
          values = [this.packAlignment]; break;
        case GL.UNPACK_ALIGNMENT:
          values = [this.unpackAlignment]; break;
        case GL.MAX_TEXTURE_SIZE:
          values = [Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE))]; break;
        case GL.MAX_RENDERBUFFER_SIZE:
          values = [Math.min(MAX_RENDERBUFFER_SIZE,
            gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))]; break;
        case GL.MAX_CUBE_MAP_TEXTURE_SIZE:
          values = [Math.min(2048, gl.getParameter(pname))]; break;
        case GL.MAX_VIEWPORT_DIMS:
          values = Array.from(gl.getParameter(gl.MAX_VIEWPORT_DIMS), value =>
            Math.min(4096, value)); break;
        case GL.MAX_VERTEX_ATTRIBS:
          values = [Math.min(8, this.maxVertexAttribs)]; break;
        case GL.MAX_VERTEX_UNIFORM_VECTORS:
          values = [Math.min(128, gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS))]; break;
        case GL.MAX_FRAGMENT_UNIFORM_VECTORS:
          values = [Math.min(64, gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS))]; break;
        case GL.MAX_VARYING_VECTORS:
          values = [Math.min(8, gl.getParameter(gl.MAX_VARYING_VECTORS))]; break;
        case GL.MAX_TEXTURE_IMAGE_UNITS:
        case GL.MAX_COMBINED_TEXTURE_IMAGE_UNITS:
          values = [MAX_TEXTURE_UNITS]; break;
        case GL.MAX_VERTEX_TEXTURE_IMAGE_UNITS:
        case GL.NUM_SHADER_BINARY_FORMATS:
        case GL.STENCIL_BITS:
          values = [0]; break;
        case GL.SHADER_COMPILER:
          values = [1]; break;
        case GL.BLEND_DST:
          values = [gl.getParameter(GL.BLEND_DST_RGB)]; break;
        case GL.BLEND_SRC:
          values = [gl.getParameter(GL.BLEND_SRC_RGB)]; break;
        case GL.RED_BITS:
        case GL.GREEN_BITS:
        case GL.BLUE_BITS:
        case GL.ALPHA_BITS:
          values = [8]; break;
        case GL.DEPTH_BITS:
          values = [16]; break;
        case GL.IMPLEMENTATION_COLOR_READ_FORMAT:
          values = [GL.RGBA]; break;
        case GL.IMPLEMENTATION_COLOR_READ_TYPE:
          values = [GL.UNSIGNED_BYTE]; break;
        default:
          if (HOST_INTEGER_SCALARS.has(pname)) {
            const value = gl.getParameter(pname);
            values = typeof value === "number" || typeof value === "boolean"
              ? [Number(value)] : [];
          } else if (HOST_INTEGER_VECTORS.has(pname)) {
            const value = gl.getParameter(pname);
            values = Array.isArray(value) || ArrayBuffer.isView(value)
              ? Array.from(value, Number) : [];
          } else {
            throw new Error("Unsupported GLES2 glGetIntegerv pname=0x" +
                            pname.toString(16) + " size=" + size);
          }
          break;
        }
        if (values.length * 4 !== size || values.some(value => !Number.isFinite(value))) {
          throw new Error("Mismatched GLES2 glGetIntegerv output pname=0x" +
                          pname.toString(16) + " size=" + size);
        }
        this.onReply(words(values));
        break;
      }
      case OP.createShader: {
        fixed(12);
        const type = u32(8);
        if (![GL.VERTEX_SHADER, GL.FRAGMENT_SHADER].includes(type)) {
          this.setError(GL.INVALID_ENUM);
          this.onReply(words([0]));
          break;
        }
        const shader = gl.createShader(type);
        const id = shader ? this.shaderObjects.nextName++ : 0;
        if (shader) this.shaders.set(id, { type, object: shader, sourceBytes: null });
        this.onReply(words([id]));
        break;
      }
      case OP.shaderString: {
        const id = u32(8), size = u32(12);
        if (size > MAX_SHADER_SOURCE_BYTES || length !== 20 + size ||
            u32(16 + size) !== size) throw new Error("Invalid shader string packet");
        const source = stringBytes(16, size);
        const shader = this.shaderObject(id);
        if (!shader) break;
        // Keep the guest's bytes separate from the translated WebGL shader
        // and from the receive buffer, which can contain other packets.
        shader.sourceBytes = source.slice();
        gl.shaderSource(shader.object, translateShader(new TextDecoder().decode(source), shader.type));
        break;
      }
      case OP.compileShader: {
        fixed(12);
        const id = u32(8), shader = this.shaderObject(id);
        if (!shader) break;
        const compiled = this.measureShaderPhase("compile", () => {
          gl.compileShader(shader.object);
          return this.onShaderFailure
            ? gl.getShaderParameter(shader.object, GL.COMPILE_STATUS) : true;
        });
        if (!compiled) {
          this.reportShaderFailure("compile", id,
            gl.getShaderInfoLog(shader.object), [id]);
        }
        break;
      }
      case OP.getShaderiv: {
        // Generated KitKat encoder reserves the four-byte output slot in the
        // request before reading the four-byte reply from the stream.
        fixed(24);
        if (u32(16) !== 4) throw new Error("Invalid shader query output size");
        const shader = this.shaderObject(u32(8));
        if (!shader) {
          this.onReply(words([0]));
          break;
        }
        const pname = u32(12);
        const value = pname === GL.INFO_LOG_LENGTH
          ? infoLogLength(gl.getShaderInfoLog(shader.object))
          : pname === GL.SHADER_SOURCE_LENGTH ? (shader.sourceBytes ? shader.sourceBytes.length + 1 : 0)
          : +gl.getShaderParameter(shader.object, pname);
        if (!Number.isFinite(value)) throw new Error("Unsupported shader query");
        this.onReply(words([value]));
        break;
      }
      case OP.getShaderInfoLog:
      case OP.getShaderSource:
        queryText();
        break;
      case OP.isShader: {
        fixed(12);
        const shader = this.shaders.get(u32(8));
        this.onReply(Uint8Array.of(shader && gl.isShader(shader.object) ? 1 : 0));
        break;
      }
      case OP.createProgram: {
        fixed(8);
        const program = gl.createProgram();
        const id = program ? this.shaderObjects.nextName++ : 0;
        if (program) this.programs.set(id, program);
        this.onReply(words([id]));
        break;
      }
      case OP.attachShader:
      case OP.detachShader: {
        fixed(16);
        const program = this.programObject(u32(8));
        if (!program) break;
        const shader = this.shaderObject(u32(12));
        if (shader) {
          if (opcode === OP.attachShader) gl.attachShader(program, shader.object);
          else gl.detachShader(program, shader.object);
        }
        break;
      }
      case OP.deleteShader: {
        fixed(12);
        const id = u32(8);
        if (!id) break;
        // OpenGL keeps a deleted shader alive while a program still has it
        // attached. Retain the guest name until the EGL share group closes.
        const shader = this.shaderObject(id);
        if (shader) gl.deleteShader(shader.object);
        break;
      }
      case OP.deleteProgram: {
        fixed(12);
        const id = u32(8);
        if (!id) return false;
        const program = this.programObject(id);
        if (!program) return false;
        gl.deleteProgram(program);
        break;
      }
      case OP.bindAttribLocation: {
        const size = u32(16);
        if (length !== 20 + size) throw new Error("Invalid attribute-name packet");
        const name = hostSymbolName(string(20, size));
        const program = this.programObject(u32(8));
        if (program) gl.bindAttribLocation(program, u32(12), name);
        break;
      }
      case OP.linkProgram: {
        fixed(12);
        const id = u32(8), program = this.programObject(id);
        if (!program) break;
        const linked = this.measureShaderPhase("link", () => {
          gl.linkProgram(program);
          return this.onShaderFailure
            ? gl.getProgramParameter(program, GL.LINK_STATUS) : true;
        });
        if (!linked) {
          const attached = gl.getAttachedShaders(program) || [];
          const shaderIds = [...this.shaders].filter(([, shader]) =>
            attached.includes(shader.object)).map(([shaderId]) => shaderId);
          this.reportShaderFailure("link", id,
            gl.getProgramInfoLog(program), shaderIds);
        }
        break;
      }
      case OP.validateProgram: {
        fixed(12);
        const program = this.programObject(u32(8));
        if (program) gl.validateProgram(program);
        break;
      }
      case OP.getProgramiv: {
        fixed(24);
        if (u32(16) !== 4) throw new Error("Invalid program query output size");
        const program = this.programObject(u32(8));
        if (!program) {
          this.onReply(words([0]));
          break;
        }
        const pname = u32(12);
        let value;
        if (pname === GL.INFO_LOG_LENGTH) {
          value = infoLogLength(gl.getProgramInfoLog(program));
        } else if (pname === GL.ACTIVE_UNIFORM_MAX_LENGTH ||
                   pname === GL.ACTIVE_ATTRIBUTE_MAX_LENGTH) {
          // GLES2 exposes these pnames, but WebGL2 rejects them with
          // INVALID_ENUM. Compute the same value from supported active-symbol
          // queries rather than leaking a host GL error into Android.
          const uniform = pname === GL.ACTIVE_UNIFORM_MAX_LENGTH;
          const count = gl.getProgramParameter(program,
            uniform ? gl.ACTIVE_UNIFORMS : gl.ACTIVE_ATTRIBUTES);
          value = 0;
          for (let index = 0; index < count; index++) {
            const info = uniform ? gl.getActiveUniform(program, index)
                                 : gl.getActiveAttrib(program, index);
            if (!info) throw new Error("Missing active GLES2 symbol " + index);
            value = Math.max(value,
              new TextEncoder().encode(guestSymbolName(info.name)).length + 1);
          }
        } else {
          if (![0x8b80, GL.LINK_STATUS, 0x8b83, 0x8b85,
                GL.ACTIVE_UNIFORMS, GL.ACTIVE_ATTRIBUTES].includes(pname)) {
            throw new Error("Unsupported GLES2 program query 0x" + pname.toString(16));
          }
          const result = gl.getProgramParameter(program, pname);
          if (result === null) throw new Error("Unavailable GLES2 program query");
          value = +result;
        }
        if (!Number.isFinite(value)) throw new Error("Unsupported program query");
        this.onReply(words([value]));
        break;
      }
      case OP.getProgramInfoLog:
        queryText();
        break;
      case OP.getActiveAttrib:
      case OP.getActiveUniform: {
        // Pinned gl2_enc.cpp carries four output lengths followed by the
        // reserved output bytes. The reply is those four output arrays in
        // order; there is no extra status word.
        const id = u32(8), index = u32(12), bufsize = i32(16);
        const lengthSize = u32(20), sizeSize = u32(24);
        const typeSize = u32(28), nameSize = u32(32);
        if (bufsize < 0 || bufsize > 4096 || ![0, 4].includes(lengthSize) ||
            ![0, 4].includes(sizeSize) || ![0, 4].includes(typeSize) ||
            (nameSize !== 0 && nameSize !== bufsize) ||
            length !== 36 + lengthSize + sizeSize + typeSize + nameSize) {
          throw new Error("Invalid GLES2 active symbol query packet");
        }
        const reply = new Uint8Array(lengthSize + sizeSize + typeSize + nameSize);
        const program = this.programObject(id);
        if (!program) {
          this.onReply(reply);
          break;
        }
        const uniform = opcode === OP.getActiveUniform;
        const info = uniform ? gl.getActiveUniform(program, index)
          : gl.getActiveAttrib(program, index);
        if (!info) {
          throw new Error("Missing active GLES2 " + (uniform ? "uniform" : "attribute") +
            " index=" + index + " link=" + gl.getProgramParameter(program, gl.LINK_STATUS) +
            " log=" + (gl.getProgramInfoLog(program) || ""));
        }
        const name = new TextEncoder().encode(guestSymbolName(info.name));
        const used = Math.min(name.length, Math.max(0, nameSize - 1));
        const output = new DataView(reply.buffer);
        if (lengthSize) output.setInt32(0, used, true);
        if (sizeSize) output.setInt32(lengthSize, info.size, true);
        if (typeSize) output.setUint32(lengthSize + sizeSize, info.type, true);
        if (nameSize) reply.set(name.subarray(0, used), lengthSize + sizeSize + typeSize);
        this.onReply(reply);
        break;
      }
      case OP.getAttribLocation:
      case OP.getUniformLocation: {
        const size = u32(12);
        if (length !== 16 + size) throw new Error("Invalid location-name packet");
        const name = hostSymbolName(string(16, size));
        const program = this.programObject(u32(8));
        if (!program) {
          this.onReply(words([-1]));
          break;
        }
        if (opcode === OP.getAttribLocation) {
          this.onReply(words([gl.getAttribLocation(program, name)]));
        } else {
          const location = gl.getUniformLocation(program, name);
          const id = location ? this.shaderObjects.nextUniform++ : -1;
          if (location) this.uniforms.set(id, location);
          this.onReply(words([id]));
        }
        break;
      }
      case OP.useProgram: {
        fixed(12);
        const id = u32(8), program = id ? this.programObject(id) : null;
        if (id && !program) return false;
        gl.useProgram(program);
        this.lastUsedProgram = id;
        break;
      }
      case OP.uniform1i:
        fixed(16);
        if (i32(8) >= 0) gl.uniform1i(object(this.uniforms, i32(8), "uniform"), i32(12));
        break;
      case OP.uniformMatrix4fv: {
        const count = i32(12), size = u32(17);
        if (count < 0 || count > 256 || view.getUint8(16) !== 0 ||
            size !== count * 64 || length !== 21 + size) {
          throw new Error("Invalid matrix uniform packet");
        }
        if (i32(8) >= 0) {
          const values = new Float32Array(count * 16);
          for (let n = 0; n < values.length; n++) values[n] = f32(21 + n * 4);
          gl.uniformMatrix4fv(object(this.uniforms, i32(8), "uniform"), false, values);
        }
        break;
      }
      case OP.vertexAttrib1f:
      case OP.vertexAttrib1fv:
      case OP.vertexAttrib2f:
      case OP.vertexAttrib2fv:
      case OP.vertexAttrib3f:
      case OP.vertexAttrib3fv:
      case OP.vertexAttrib4f:
      case OP.vertexAttrib4fv: {
        // Pinned KitKat gl2_enc.cpp sends scalar attributes inline. The *fv
        // forms carry an explicit byte count before their float components.
        const components = 1 + ((opcode - OP.vertexAttrib1f) >> 1);
        const vector = (opcode & 1) !== 0;
        fixed(12 + components * 4 + (vector ? 4 : 0));
        if (vector && u32(12) !== components * 4) {
          throw new Error("Invalid GLES2 vertex attribute vector size");
        }
        const index = u32(8);
        const hostLimit = this.maxVertexAttribs;
        if (!Number.isInteger(hostLimit) || index >= Math.min(8, hostLimit)) {
          throw new Error("Unsupported GLES2 vertex attribute index " + index);
        }
        const values = [0, 0, 0, 1];
        for (let n = 0; n < components; n++) {
          values[n] = f32((vector ? 16 : 12) + n * 4);
        }
        if (values.some(value => !Number.isFinite(value))) {
          throw new Error("Invalid GLES2 vertex attribute value");
        }
        gl.vertexAttrib4f(index, ...values);
        break;
      }
      case OP.enableVertexAttribArray:
      case OP.disableVertexAttribArray:
        fixed(12);
        gl.bindVertexArray(this.vao);
        if (opcode === OP.enableVertexAttribArray) gl.enableVertexAttribArray(u32(8));
        else gl.disableVertexAttribArray(u32(8));
        break;
      case OP.vertexAttribPointerData: {
        const index = u32(8), size = i32(12), type = u32(16),
              normalized = !!view.getUint8(20), stride = i32(21), count = u32(25);
        const componentBytes = type === GL.BYTE || type === GL.UNSIGNED_BYTE ? 1
          : type === GL.SHORT || type === GL.UNSIGNED_SHORT ? 2
          : type === GL.FLOAT || type === GL.FIXED ? 4 : 0;
        if (index >= this.maxVertexAttribs ||
            ![1, 2, 3, 4].includes(size) || !componentBytes ||
            stride < 0 || count > 4 * 1024 * 1024 - 33 ||
            count % (size * componentBytes) !== 0 ||
            length !== 33 + count || u32(29 + count) !== count) {
          throw new Error("Unsupported packed GLES2 attribute" +
            " index=" + index + " size=" + size + " type=0x" + type.toString(16) +
            " stride=" + stride + " bytes=" + count + " packetLength=" + length);
        }
        let bytes = new Uint8Array(view.buffer, view.byteOffset + 29, count);
        let hostType = type;
        if (type === GL.FIXED) {
          // OpenGL ES 2 permits signed 16.16 fixed-point vertex components;
          // WebGL does not. Convert the already packed client array to floats.
          const converted = new Float32Array(count / 4);
          for (let n = 0; n < converted.length; n++) {
            converted[n] = view.getInt32(29 + n * 4, true) / 65536;
          }
          bytes = converted;
          hostType = GL.FLOAT;
        }
        let buffer = this.attributeBuffers.get(index);
        if (!buffer) { buffer = gl.createBuffer(); this.attributeBuffers.set(index, buffer); }
        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STREAM_DRAW);
        // GL2Encoder::sendVertexAttributes packs client arrays before sending
        // this opcode. The pinned host GL2Decoder explicitly ignores the
        // original guest stride for PointerData and binds packed bytes at 0.
        // Reusing stride here makes WebGL draw past the short packed buffer.
        gl.vertexAttribPointer(index, size, hostType,
          hostType === GL.FLOAT ? false : normalized, 0, 0);
        this.attributeByteLengths.set(index, count);
        gl.bindBuffer(gl.ARRAY_BUFFER,
          this.boundArrayBuffer ? this.buffers.get(this.boundArrayBuffer) : null);
        break;
      }
      case OP.vertexAttribPointerOffset: {
        fixed(29);
        const index = u32(8), size = i32(12), type = u32(16);
        const normalized = !!view.getUint8(20), stride = i32(21), offset = u32(25);
        if (!this.boundArrayBuffer || index >= this.maxVertexAttribs ||
            ![1, 2, 3, 4].includes(size) ||
            ![GL.FLOAT, GL.BYTE, GL.UNSIGNED_BYTE,
              GL.SHORT, GL.UNSIGNED_SHORT].includes(type) ||
            stride < 0 || stride > 2048 || offset > 32 * 1024 * 1024) {
          throw new Error("Unsupported GLES2 VBO attribute pointer" +
            " index=" + index + " size=" + size + " type=0x" + type.toString(16) +
            " stride=" + stride + " offset=" + offset +
            " bound=" + this.boundArrayBuffer + " packetLength=" + length);
        }
        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER,
          object(this.buffers, this.boundArrayBuffer, "array buffer"));
        gl.vertexAttribPointer(index, size, type, normalized, stride, offset);
        this.attributeByteLengths.set(index,
          this.bufferByteLengths.get(this.boundArrayBuffer) || 0);
        break;
      }
      case OP.drawArrays:
        fixed(20);
        if (i32(16) < 0 || i32(16) > 65535) throw new Error("Draw count exceeds proof bound");
        gl.bindVertexArray(this.vao);
        this.captureDrawDiagnostic(opcode, u32(8), i32(12), i32(16));
        gl.drawArrays(u32(8), i32(12), i32(16));
        this.draws++;
        break;
      case OP.drawElementsData: {
        const count = i32(12), type = u32(16), size = u32(20);
        const width = type === GL.UNSIGNED_SHORT ? 2 : type === GL.UNSIGNED_BYTE ? 1 : 0;
        if (!width || count < 0 || count > 65535 || size !== count * width ||
            length !== 28 + size || u32(24 + size) !== size) {
          throw new Error("Invalid indexed draw packet");
        }
        const bytes = new Uint8Array(view.buffer, view.byteOffset + 24, size);
        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, bytes, gl.STREAM_DRAW);
        gl.drawElements(u32(8), count, type, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,
          this.boundElementArrayBuffer ?
            this.buffers.get(this.boundElementArrayBuffer) : null);
        this.draws++;
        break;
      }
      case OP.drawElementsOffset: {
        fixed(24);
        const count = i32(12), type = u32(16), offset = u32(20);
        const width = type === GL.UNSIGNED_SHORT ? 2 : type === GL.UNSIGNED_BYTE ? 1 : 0;
        if (!this.boundElementArrayBuffer || !width || count < 0 || count > 65535 ||
            offset % width || offset + count * width >
              (this.bufferByteLengths.get(this.boundElementArrayBuffer) || 0)) {
          throw new Error("Invalid GLES2 indexed VBO draw");
        }
        this.restoreBufferBindings();
        gl.drawElements(u32(8), count, type, offset);
        this.draws++;
        break;
      }
      case OP.clearColor:
        fixed(24);
        gl.clearColor(f32(8), f32(12), f32(16), f32(20));
        break;
      case OP.clear:
        fixed(12);
        gl.clear(u32(8));
        break;
      case OP.viewport:
      case OP.scissor:
        fixed(24);
        if (opcode === OP.viewport) gl.viewport(i32(8), i32(12), i32(16), i32(20));
        else gl.scissor(i32(8), i32(12), i32(16), i32(20));
        break;
      case OP.bindFramebuffer:
        fixed(16);
        if (u32(8) !== GL.FRAMEBUFFER ||
            (u32(12) && !this.framebuffers.has(u32(12)))) {
          throw new Error("Unknown GLES2 framebuffer target/name");
        }
        this.boundFramebuffer = u32(12);
        if (this.boundFramebuffer) {
          gl.bindFramebuffer(gl.FRAMEBUFFER,
                             this.framebuffers.get(this.boundFramebuffer));
        } else this.bindDefaultFramebuffer();
        break;
      case OP.blendFunc:
        fixed(16);
        gl.blendFunc(u32(8), u32(12));
        break;
      case OP.enable:
      case OP.disable:
        fixed(12);
        if (opcode === OP.enable) gl.enable(u32(8)); else gl.disable(u32(8));
        break;
      case OP.isEnabled:
        fixed(12);
        if (!GLES2_CAPS.has(u32(8))) {
          throw new Error("Unsupported GLES2 isEnabled capability");
        }
        this.onReply(Uint8Array.of(gl.isEnabled(u32(8)) ? 1 : 0));
        break;
      case OP.getError: {
        fixed(8);
        const error = this.errors?.pendingGLESError;
        if (error) this.errors.pendingGLESError = 0;
        this.onReply(words([error || gl.getError()]));
        break;
      }
      case OP.readPixels: {
        const width = i32(16), height = i32(20), size = u32(32);
        if (width <= 0 || height <= 0 || width * height > 1048576 ||
            u32(24) !== GL.RGBA || u32(28) !== GL.UNSIGNED_BYTE ||
            size !== width * height * 4 || length !== 36 + size) {
          throw new Error("Unsupported GLES2 readback");
        }
        const pixels = new Uint8Array(size);
        gl.readPixels(i32(8), i32(12), width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        this.onReply(pixels);
        this.readbacks++;
        break;
      }
      case OP.finish:
      case OP.flush:
        fixed(8);
        if (opcode === OP.finish) gl.finish(); else gl.flush();
        break;
      case OP.finishRoundTrip:
        // Pinned KitKat glFinishRoundTrip_enc sends only an 8-byte header,
        // then reads a four-byte return value from GL2Decoder::s_glFinishRoundTrip.
        fixed(8);
        gl.finish();
        this.onReply(words([0]));
        break;
      default:
        if (uniform?.executeUniformPacket(this, opcode, view, length)) break;
        if (precision?.executeShaderPrecisionQuery(
          gl, this.onReply, opcode, view, length)) break;
        if (state?.executeStatePacket(gl, opcode, view, length)) {
          if (opcode === 2138 && [1, 2, 4, 8].includes(i32(12))) {
            if (u32(8) === GL.PACK_ALIGNMENT) this.packAlignment = i32(12);
            if (u32(8) === GL.UNPACK_ALIGNMENT) this.unpackAlignment = i32(12);
          }
          break;
        }
        throw new Error("Unsupported KitKat GLES2 opcode " + opcode);
      }
    }
  }
  const api = { GLES2WireRenderer, OP, GL, translateShader };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLGLES2 = api;
})(typeof window !== "undefined" ? window : globalThis);
