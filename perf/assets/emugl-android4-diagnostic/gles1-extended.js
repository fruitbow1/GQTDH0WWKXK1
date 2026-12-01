"use strict";

// Experimental fixed-function GLES1 subset on top of the small wire proof.
// Opcode numbers and packet fields are from pinned KitKat AOSP emugen output.
// Unsupported calls and formats fail closed. This is not a complete GLES1.
(function(root) {
  const base = typeof module !== "undefined" && module.exports
    ? require("./emugl-wire.js") : root.EmuGLWire;
  const etc1 = typeof module !== "undefined" && module.exports
    ? require("../integration/etc1-decoder.js") : root.EmuGLETc1;
  const state = typeof module !== "undefined" && module.exports
    ? require("./gles1-state-extended.js") : root.EmuGLGLES1State;
  const transform = typeof module !== "undefined" && module.exports
    ? require("./gles1-transform-extended.js") : root.EmuGLGLES1Transform;
  const geometry = typeof module !== "undefined" && module.exports
    ? require("./gles1-geometry-extended.js") : root.EmuGLGLES1Geometry;
  const lighting = typeof module !== "undefined" && module.exports
    ? require("./gles1-lighting-compat.js") : root.EmuGLGLES1Lighting;
  const multiTexture = typeof module !== "undefined" && module.exports
    ? require("./gles1-multitexture-compat.js") : root.EmuGLGLES1MultiTexture;
  const { GLES1WireRenderer } = base;
  const OP = Object.freeze({
    alphaFunc: 1024, clearDepthf: 1026, fogf: 1030, fogfv: 1031,
    lightModelf: 1039, lightModelfv: 1040, lightf: 1041,
    lightfv: 1042, lineWidth: 1043, materialf: 1045,
    loadMatrixf: 1044,
    materialfv: 1046, multMatrixf: 1047, normal3f: 1049,
    rotatef: 1055, scalef: 1056, texParameterf: 1059, translatef: 1061,
    activeTexture: 1062, alphaFuncx: 1063, bindBuffer: 1064, blendFunc: 1066,
    bufferData: 1067, clientActiveTexture: 1073,
    compressedTexImage2D: 1078, deleteBuffers: 1083,
    deleteTextures: 1084, depthFunc: 1085, depthMask: 1086,
    disable: 1088, disableClientState: 1089, finish: 1094,
    fogx: 1096, fogxv: 1097,
    frontFace: 1098, genBuffers: 1103, genTextures: 1104,
    hint: 1116, isEnabled: 1118, lightModelx: 1120,
    lightModelxv: 1121, lightx: 1122, lightxv: 1123,
    materialx: 1128, materialxv: 1129, normal3x: 1133,
    loadIdentity: 1125, matrixMode: 1130, pixelStorei: 1136,
    scissor: 1148, shadeModel: 1149, texEnvi: 1154, texEnvx: 1155,
    texEnviv: 1156, texEnvxv: 1157, texParameterx: 1160,
    texParameteriv: 1161, texParameterxv: 1162,
    texSubImage2D: 1163,
    drawTexsOES: 1189, drawTexiOES: 1190, drawTexxOES: 1191,
    drawTexsvOES: 1192, drawTexivOES: 1193, drawTexxvOES: 1194,
    drawTexfOES: 1195, drawTexfvOES: 1196,
    alphaFuncxOES: 1199, fogxOES: 1206, fogxvOES: 1207,
    lightModelxOES: 1216, lightModelxvOES: 1217,
    lightxOES: 1218, lightxvOES: 1219,
    materialxOES: 1222, materialxvOES: 1223,
    normal3xOES: 1226,
    texEnvxOES: 1235, texEnvxvOES: 1236,
    texParameterxOES: 1237, texParameterxvOES: 1238, generateMipmapOES: 1254,
    vertexPointerOffset: 1168, colorPointerOffset: 1169,
    normalPointerOffset: 1170,
    texCoordPointerOffset: 1172, colorPointerData: 1176,
    normalPointerData: 1177,
    drawElementsOffset: 1182, drawElementsData: 1183,
    getCompressedTextureFormats: 1184, finishRoundTrip: 1185,
    getFloatv: 1034, getError: 1105, getIntegerv: 1107,
    bindRenderbufferOES: 1241, deleteRenderbuffersOES: 1242,
    genRenderbuffersOES: 1243, renderbufferStorageOES: 1244,
    deleteFramebuffersOES: 1248, framebufferRenderbufferOES: 1251,
  });
  const GL = Object.freeze({
    ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893,
    STATIC_DRAW: 0x88e4, DYNAMIC_DRAW: 0x88e8, STREAM_DRAW: 0x88e0,
    MODELVIEW: 0x1700, PROJECTION: 0x1701, TEXTURE: 0x1702,
    TEXTURE0: 0x84c0, TEXTURE1: 0x84c1,
    BLEND: 0x0be2, DEPTH_TEST: 0x0b71,
    ALPHA_TEST: 0x0bc0, ALPHA_TEST_FUNC: 0x0bc1, ALPHA_TEST_REF: 0x0bc2,
    NEVER: 0x0200, LESS: 0x0201, EQUAL: 0x0202, LEQUAL: 0x0203,
    GREATER: 0x0204, NOTEQUAL: 0x0205, GEQUAL: 0x0206, ALWAYS: 0x0207,
    SCISSOR_TEST: 0x0c11, CULL_FACE: 0x0b44,
    STENCIL_TEST: 0x0b90, POLYGON_OFFSET_FILL: 0x8037,
    DITHER: 0x0bd0, COLOR_BUFFER_BIT: 0x4000,
    DEPTH_BUFFER_BIT: 0x0100, STENCIL_BUFFER_BIT: 0x0400,
    VERTEX_ARRAY: 0x8074, NORMAL_ARRAY: 0x8075,
    COLOR_ARRAY: 0x8076,
    TEXTURE_COORD_ARRAY: 0x8078, TEXTURE_2D: 0x0de1,
    FLOAT: 0x1406, BYTE: 0x1400, SHORT: 0x1402,
    FIXED: 0x140c, UNSIGNED_BYTE: 0x1401,
    UNSIGNED_SHORT: 0x1403, TRIANGLES: 4,
    UNSIGNED_SHORT_4_4_4_4: 0x8033,
    UNSIGNED_SHORT_5_5_5_1: 0x8034,
    UNSIGNED_SHORT_5_6_5: 0x8363,
    RGB: 0x1907, RGBA: 0x1908,
    TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803,
    NEAREST: 0x2600, LINEAR: 0x2601, CLAMP_TO_EDGE: 0x812f,
    REPEAT: 0x2901, FLAT: 0x1d00, SMOOTH: 0x1d01,
    TEXTURE_CROP_RECT_OES: 0x8b9d,
    TEXTURE_ENV: 0x2300,
    TEXTURE_ENV_MODE: 0x2200, MODULATE: 0x2100, DECAL: 0x2101,
    ENV_BLEND: 0x0be2, ADD: 0x0104, REPLACE: 0x1e01,
    COMBINE: 0x8570, COMBINE_RGB: 0x8571, COMBINE_ALPHA: 0x8572,
    RGB_SCALE: 0x8573, ALPHA_SCALE: 0x0d1c,
    ADD_SIGNED: 0x8574, INTERPOLATE: 0x8575, SUBTRACT: 0x84e7,
    CONSTANT: 0x8576, PRIMARY_COLOR: 0x8577, PREVIOUS: 0x8578,
    SRC0_RGB: 0x8580, SRC2_RGB: 0x8582,
    SRC0_ALPHA: 0x8588, SRC2_ALPHA: 0x858a,
    OPERAND0_RGB: 0x8590, OPERAND2_RGB: 0x8592,
    OPERAND0_ALPHA: 0x8598, OPERAND2_ALPHA: 0x859a,
    SRC_COLOR: 0x0300, ONE_MINUS_SRC_COLOR: 0x0301,
    SRC_ALPHA: 0x0302, ONE_MINUS_SRC_ALPHA: 0x0303,
    DOT3_RGB: 0x86ae, DOT3_RGBA: 0x86af,
    RENDERBUFFER: 0x8d41, FRAMEBUFFER: 0x8d40,
    COLOR_ATTACHMENT0: 0x8ce0, FRAMEBUFFER_COMPLETE: 0x8cd5,
    DEPTH_ATTACHMENT: 0x8d00,
    DEPTH_COMPONENT16: 0x81a5,
    ETC1_RGB8_OES: 0x8d64, COMPRESSED_RGB_PVRTC_4BPPV1_IMG: 0x8c00,
    COMPRESSED_RGBA_PVRTC_4BPPV1_IMG: 0x8c02,
    NUM_COMPRESSED_TEXTURE_FORMATS: 0x86a2,
    MAX_TEXTURE_SIZE: 0x0d33, MAX_TEXTURE_UNITS: 0x84e2,
    MAX_RENDERBUFFER_SIZE: 0x84e8, MAX_VIEWPORT_DIMS: 0x0d3a,
    VIEWPORT: 0x0ba2, SCISSOR_BOX: 0x0c10,
    CURRENT_COLOR: 0x0b00, CURRENT_NORMAL: 0x0b02,
    MODELVIEW_MATRIX: 0x0ba6, PROJECTION_MATRIX: 0x0ba7,
    TEXTURE_MATRIX: 0x0ba8, MATRIX_MODE: 0x0ba0,
    DEPTH_RANGE: 0x0b70, LINE_WIDTH: 0x0b21,
    COLOR_CLEAR_VALUE: 0x0c22, BLEND_COLOR: 0x8005,
    ALIASED_POINT_SIZE_RANGE: 0x846d,
    ALIASED_LINE_WIDTH_RANGE: 0x846e,
    LIGHTING: 0x0b50, LIGHT_MODEL_TWO_SIDE: 0x0b52,
    LIGHT_MODEL_AMBIENT: 0x0b53, COLOR_MATERIAL: 0x0b57,
    NORMALIZE: 0x0ba1, LIGHT0: 0x4000,
    FOG: 0x0b60, FOG_MODE: 0x0b65,
    FOG_DENSITY: 0x0b62, FOG_START: 0x0b63,
    FOG_END: 0x0b64, FOG_COLOR: 0x0b66,
    EXP: 0x0800, EXP2: 0x0801,
    FOG_HINT: 0x0c54, PERSPECTIVE_CORRECTION_HINT: 0x0c50,
    POINT_SMOOTH_HINT: 0x0c51, LINE_SMOOTH_HINT: 0x0c52,
    GENERATE_MIPMAP: 0x8191, GENERATE_MIPMAP_HINT: 0x8192,
    MIRRORED_REPEAT: 0x8370,
    DONT_CARE: 0x1100, FASTEST: 0x1101, NICEST: 0x1102,
  });

  function identity() {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0,
                             0, 0, 1, 0, 0, 0, 0, 1]);
  }
  function multiply(a, b) {
    const out = new Float32Array(16);
    for (let col = 0; col < 4; col++) {
      for (let row = 0; row < 4; row++) {
        for (let k = 0; k < 4; k++) out[col * 4 + row] += a[k * 4 + row] * b[col * 4 + k];
      }
    }
    return out;
  }
  function shader(gl, type, source) {
    const object = gl.createShader(type);
    gl.shaderSource(object, source);
    gl.compileShader(object);
    if (!gl.getShaderParameter(object, gl.COMPILE_STATUS)) {
      throw new Error("GLES1 proof shader: " + gl.getShaderInfoLog(object));
    }
    return object;
  }
  function replyWords(callback, values) {
    const bytes = new Uint8Array(values.length * 4);
    const view = new DataView(bytes.buffer);
    values.forEach((value, index) => view.setUint32(index * 4, value >>> 0, true));
    callback(bytes);
  }
  function replyFloats(callback, values) {
    const bytes = new Uint8Array(values.length * 4);
    const view = new DataView(bytes.buffer);
    values.forEach((value, index) => view.setFloat32(index * 4, value, true));
    callback(bytes);
  }

  class ExtendedGLES1WireRenderer extends GLES1WireRenderer {
    constructor(gl, onReply) {
      super(gl, onReply);
      this.matrices = new Map([[GL.MODELVIEW, identity()],
                               [GL.PROJECTION, identity()],
                               [GL.TEXTURE, identity()]]);
      this.matrixMode = GL.MODELVIEW;
      this.multiTexture = new multiTexture.MultiTextureState(gl);
      this.buffers = new Map();
      this.nextBuffer = 1;
      this.nextTexture = 1;
      this.textureCropRects = new Map();
      this.textureSizes = new Map();
      this.autoMipmapTextures = new Set();
      this.shadeModel = GL.SMOOTH;
      this.boundArrayBuffer = 0;
      this.boundElementArrayBuffer = 0;
      this.vertexPointer = null;
      this.colorPointer = null;
      this.colorArrayEnabled = false;
      this.lighting = new lighting.LightingState({ maxPacket: this.maxPacket });
      this.fog = { enabled: false, mode: GL.EXP, density: 1,
        start: 0, end: 1, color: [0, 0, 0, 0], hint: GL.DONT_CARE };
      this.alphaTest = { enabled: false, func: GL.ALWAYS, ref: 0 };
      this.renderbuffers = new Map();
      this.nextRenderbuffer = 1;
      this.boundRenderbuffer = 0;
      this.unpackAlignment = 4;
      const program = gl.createProgram();
      gl.attachShader(program, shader(gl, gl.VERTEX_SHADER,
        lighting.VERTEX_SHADER_SOURCE));
      gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER,
        multiTexture.FRAGMENT_SHADER_SOURCE));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error("GLES1 proof link: " + gl.getProgramInfoLog(program));
      }
      this.fixedProgram = program;
      this.mvpUniform = gl.getUniformLocation(program, "uMVP");
      this.textureMatrixUniform = gl.getUniformLocation(program, "uTextureMatrix");
      this.textureMatrixUniform1 = gl.getUniformLocation(program, "uTextureMatrix1");
      this.fixedTexturedUniform = gl.getUniformLocation(program, "uTextured");
      this.fixedTexturedUniform1 = gl.getUniformLocation(program, "uTextured1");
      this.replaceUniform = gl.getUniformLocation(program, "uReplace");
      this.replaceUniform1 = gl.getUniformLocation(program, "uReplace1");
      this.envModeUniform = gl.getUniformLocation(program, "uEnvMode");
      this.envModeUniform1 = gl.getUniformLocation(program, "uEnvMode1");
      this.combineUniform = gl.getUniformLocation(program, "uCombine0[0]");
      this.combineUniform1 = gl.getUniformLocation(program, "uCombine1[0]");
      this.fixedSamplerUniform = gl.getUniformLocation(program, "uTexture");
      this.fixedSamplerUniform1 = gl.getUniformLocation(program, "uTexture1");
      this.lightingUniforms = lighting.LightingState.uniformLocations(gl, program);
      this.fogUniforms = this.fogUniformLocations(program);
      this.alphaTestUniforms = this.alphaTestUniformLocations(program);
      this.fixedVAO = gl.createVertexArray();
      this.attributeBuffers = Array.from({ length: 5 }, () => gl.createBuffer());
      this.indexBuffer = gl.createBuffer();
      const etc = !!gl.getExtension("WEBGL_compressed_texture_etc");
      const pvrtc = !!(gl.getExtension("WEBGL_compressed_texture_pvrtc") ||
                        gl.getExtension("WEBKIT_WEBGL_compressed_texture_pvrtc"));
      const supported = new Set(Array.from(gl.getParameter(gl.COMPRESSED_TEXTURE_FORMATS) || []));
      this.directETC1 = etc && supported.has(GL.ETC1_RGB8_OES);
      this.compressedFormats = [
        (this.directETC1 || !!etc1?.decodeEtc1Rgb565) && GL.ETC1_RGB8_OES,
        pvrtc && GL.COMPRESSED_RGB_PVRTC_4BPPV1_IMG,
        pvrtc && GL.COMPRESSED_RGBA_PVRTC_4BPPV1_IMG,
      ].filter(format => format && (format === GL.ETC1_RGB8_OES || supported.has(format)));
    }

    ensureFlatProgram() {
      if (this.flatProgram) return;
      const gl = this.gl;
      // GLES1 GL_FLAT applies to the primary/lighting color, while texture
      // coordinates remain interpolated. WebGL2's flat varying supplies the
      // provoking vertex's color without changing the smooth KitKat program.
      const vertex = lighting.VERTEX_SHADER_SOURCE.replace(
        "out vec4 vColor;", "flat out vec4 vColor;").replace(
        "out vec4 vBackColor;", "flat out vec4 vBackColor;");
      const fragment = multiTexture.FRAGMENT_SHADER_SOURCE.replace(
        "in vec4 vColor;", "flat in vec4 vColor;").replace(
        "in vec4 vBackColor;", "flat in vec4 vBackColor;");
      if (vertex === lighting.VERTEX_SHADER_SOURCE ||
          fragment === multiTexture.FRAGMENT_SHADER_SOURCE) {
        throw new Error("GLES1 flat shader varying was not found");
      }
      const program = gl.createProgram();
      gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, vertex));
      gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, fragment));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error("GLES1 flat shader link: " + gl.getProgramInfoLog(program));
      }
      this.flatProgram = program;
      this.flatUniforms = Object.fromEntries(Object.entries({
        mvpUniform: "uMVP", textureMatrixUniform: "uTextureMatrix",
        textureMatrixUniform1: "uTextureMatrix1",
        fixedTexturedUniform: "uTextured",
        fixedTexturedUniform1: "uTextured1", replaceUniform: "uReplace",
        replaceUniform1: "uReplace1", envModeUniform: "uEnvMode",
        envModeUniform1: "uEnvMode1", combineUniform: "uCombine0[0]",
        combineUniform1: "uCombine1[0]", fixedSamplerUniform: "uTexture",
        fixedSamplerUniform1: "uTexture1",
      }).map(([key, name]) => [key, gl.getUniformLocation(program, name)]));
      this.flatLightingUniforms = lighting.LightingState.uniformLocations(gl, program);
      this.flatFogUniforms = this.fogUniformLocations(program);
      this.flatAlphaTestUniforms = this.alphaTestUniformLocations(program);
    }

    fogUniformLocations(program) {
      const gl = this.gl;
      return Object.fromEntries([
        "uFogEnabled", "uFogMode", "uFogDensity", "uFogStart",
        "uFogEnd", "uFogColor",
      ].map(name => [name, gl.getUniformLocation(program, name)]));
    }

    alphaTestUniformLocations(program) {
      const gl = this.gl;
      return Object.fromEntries([
        "uAlphaTestEnabled", "uAlphaFunc", "uAlphaRef",
      ].map(name => [name, gl.getUniformLocation(program, name)]));
    }

    setFogParameter(parameter, values) {
      if (!values.every(Number.isFinite)) throw new Error("Non-finite GLES1 fog value");
      if (parameter === GL.FOG_COLOR) {
        if (values.length !== 4) throw new Error("Invalid GLES1 fog color size");
        this.fog.color = values.map(value => Math.max(0, Math.min(1, value)));
        return;
      }
      if (values.length !== 1) throw new Error("Invalid GLES1 fog scalar size");
      const value = values[0];
      switch (parameter) {
      case GL.FOG_MODE:
        if (![GL.EXP, GL.EXP2, GL.LINEAR].includes(value)) {
          throw new Error("Unsupported GLES1 fog mode " + value);
        }
        this.fog.mode = value;
        break;
      case GL.FOG_DENSITY:
        if (value < 0) throw new Error("Negative GLES1 fog density");
        this.fog.density = value;
        break;
      case GL.FOG_START: this.fog.start = value; break;
      case GL.FOG_END: this.fog.end = value; break;
      default: throw new Error("Unsupported GLES1 fog parameter 0x" +
        parameter.toString(16));
      }
    }

    pointerFromData(view, length, type, start, size, stride, byteCount) {
      const prefix = type === "texcoord" ? 24 : 20;
      const payloadAt = type === "texcoord" ? 28 : 24;
      if (length !== prefix + byteCount + 8 || byteCount > this.maxPacket ||
          view.getUint32(payloadAt + byteCount, true) !== byteCount ||
          stride < 0 || (type === "vertex" && ![2, 3, 4].includes(size)) ||
          (type === "texcoord" && size !== 2) ||
          (type === "color" && size !== 4)) {
        throw new Error("Invalid packed " + type + " pointer");
      }
      const dataType = view.getUint32(start + 4, true);
      if (dataType !== GL.FLOAT && !(type === "color" && dataType === GL.UNSIGNED_BYTE)) {
        throw new Error("Unsupported " + type + " pointer type");
      }
      const elementBytes = size * (dataType === GL.FLOAT ? 4 : 1);
      if (byteCount % elementBytes) throw new Error("Misaligned packed pointer");
      return { size, dataType, stride: 0,
        bytes: new Uint8Array(view.buffer, view.byteOffset + payloadAt, byteCount).slice(),
        offset: 0, bufferName: 0 };
    }

    pointerFromOffset(type, size, dataType, stride, offset) {
      if (!this.boundArrayBuffer || !this.buffers.has(this.boundArrayBuffer) ||
          stride < 0 || (type === "vertex" && ![2, 3, 4].includes(size)) ||
          (type === "texcoord" && size !== 2) ||
          (type === "color" && size !== 4) ||
          (dataType !== GL.FLOAT && !(type === "color" && dataType === GL.UNSIGNED_BYTE))) {
        throw new Error("Unsupported " + type + " buffer pointer");
      }
      return { size, dataType, stride, offset, bufferName: this.boundArrayBuffer };
    }

    attribute(index, pointer, maxIndex, constant) {
      const gl = this.gl;
      if (!pointer) {
        gl.disableVertexAttribArray(index);
        if (constant) gl.vertexAttrib4fv(index, constant);
        return;
      }
      const bytes = pointer.bufferName
        ? this.buffers.get(pointer.bufferName) : pointer.bytes;
      if (!bytes) throw new Error("Deleted attribute buffer");
      const componentBytes = index === 3
        ? lighting.normalComponentBytes(pointer.dataType)
        : pointer.dataType === GL.FLOAT ? 4 : 1;
      if (!componentBytes) throw new Error("Unsupported normal attribute type");
      const elementBytes = pointer.size * componentBytes;
      const step = pointer.stride || elementBytes;
      if (pointer.offset + maxIndex * step + elementBytes > bytes.length) {
        throw new Error("Attribute exceeds source buffer");
      }
      let upload = bytes, dataType = pointer.dataType;
      let stride = pointer.stride, offset = pointer.offset;
      if (index === 3 && (dataType === GL.FIXED ||
          stride > 255 || offset % componentBytes || step % componentBytes)) {
        // WebGL2 has no GL_FIXED attribute type and requires aligned offsets,
        // aligned strides, and a stride <= 255. Repack only those cases;
        // ordinary byte/short/float normals stay on the direct GPU path.
        const source = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const values = new Float32Array((maxIndex + 1) * 3);
        for (let vertex = 0; vertex <= maxIndex; vertex++) {
          const at = offset + vertex * step;
          for (let component = 0; component < 3; component++) {
            const position = at + component * componentBytes;
            values[vertex * 3 + component] = dataType === GL.BYTE
              ? source.getInt8(position) : dataType === GL.SHORT
              ? source.getInt16(position, true) : dataType === GL.FIXED
              ? source.getInt32(position, true) / 65536
              : source.getFloat32(position, true);
          }
        }
        upload = values;
        dataType = GL.FLOAT;
        stride = 0;
        offset = 0;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.attributeBuffers[index]);
      gl.bufferData(gl.ARRAY_BUFFER, upload, gl.STREAM_DRAW);
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, pointer.size, dataType,
                             index === 1 && dataType === GL.UNSIGNED_BYTE,
                             stride, offset);
    }

    draw(mode, first, count, indices) {
      const gl = this.gl;
      if (!geometry.MODES.has(mode) || !this.vertexArrayEnabled) {
        throw new Error("Unsupported draw mode or missing vertex array");
      }
      if (count === 0) return;
      let maxIndex = first + count - 1;
      if (indices) {
        maxIndex = 0;
        for (const index of indices) maxIndex = Math.max(maxIndex, index);
      }
      if (maxIndex > 65535) throw new Error("Index range exceeds proof bound");
      const vertex = this.vertexPointer || (this.vertexData && {
        size: 2, dataType: GL.FLOAT, stride: 0,
        bytes: new Uint8Array(this.vertexData.buffer), offset: 0, bufferName: 0,
      });
      if (!vertex) throw new Error("Missing vertex pointer");
      const textureUnits = this.multiTexture.units;
      const textured = textureUnits.map(unit => unit.enabled2D && unit.boundTexture !== 0);
      for (let unit = 0; unit < textureUnits.length; unit++) {
        if (textured[unit] && (!textureUnits[unit].coordEnabled ||
                              !textureUnits[unit].coordPointer)) {
          throw new Error("Missing enabled texture coordinate pointer on unit " + unit);
        }
      }
      const flat = this.shadeModel === GL.FLAT;
      if (flat) this.ensureFlatProgram();
      const location = name => flat ? this.flatUniforms[name] : this[name];
      const lightingUniforms = flat ? this.flatLightingUniforms : this.lightingUniforms;
      const fogUniforms = flat ? this.flatFogUniforms : this.fogUniforms;
      const alphaUniforms = flat ? this.flatAlphaTestUniforms : this.alphaTestUniforms;
      gl.useProgram(flat ? this.flatProgram : this.fixedProgram);
      gl.uniformMatrix4fv(location("mvpUniform"), false, this.drawTexMode
        ? identity() : multiply(this.matrices.get(GL.PROJECTION),
                               this.matrices.get(GL.MODELVIEW)));
      gl.uniformMatrix4fv(location("textureMatrixUniform"), false,
        this.drawTexMode ? identity() : this.multiTexture.textureMatrix(this, 0));
      gl.uniformMatrix4fv(location("textureMatrixUniform1"), false,
        this.drawTexMode ? identity() : this.multiTexture.textureMatrix(this, 1));
      gl.uniform1i(location("fixedTexturedUniform"), textured[0] ? 1 : 0);
      gl.uniform1i(location("fixedTexturedUniform1"), textured[1] ? 1 : 0);
      gl.uniform1i(location("replaceUniform"), textureUnits[0].env === GL.REPLACE ? 1 : 0);
      gl.uniform1i(location("replaceUniform1"), textureUnits[1].env === GL.REPLACE ? 1 : 0);
      gl.uniform1i(location("envModeUniform"), textureUnits[0].env);
      gl.uniform1i(location("envModeUniform1"), textureUnits[1].env);
      if (textured[0] && textureUnits[0].env === GL.COMBINE)
        gl.uniform4iv(location("combineUniform"), textureUnits[0].combine);
      if (textured[1] && textureUnits[1].env === GL.COMBINE)
        gl.uniform4iv(location("combineUniform1"), textureUnits[1].combine);
      gl.uniform1i(location("fixedSamplerUniform"), 0);
      gl.uniform1i(location("fixedSamplerUniform1"), 1);
      if (this.lighting.enabled) {
        this.lighting.uploadUniforms(gl, lightingUniforms,
                                     this.matrices.get(GL.MODELVIEW));
      } else {
        gl.uniform1i(lightingUniforms.uLightingEnabled, 0);
        if (this.fog.enabled) {
          // OES_draw_texture has fog distance zero. Its temporary vertices
          // are window coordinates, so do not transform them by model-view.
          gl.uniformMatrix4fv(lightingUniforms.uModelView, false,
            this.drawTexMode ? new Float32Array(16) : this.matrices.get(GL.MODELVIEW));
        }
      }
      gl.uniform1i(fogUniforms.uFogEnabled, this.fog.enabled ? 1 : 0);
      if (this.fog.enabled) {
        gl.uniform1i(fogUniforms.uFogMode, this.fog.mode);
        gl.uniform1f(fogUniforms.uFogDensity, this.fog.density);
        gl.uniform1f(fogUniforms.uFogStart, this.fog.start);
        gl.uniform1f(fogUniforms.uFogEnd, this.fog.end);
        gl.uniform4fv(fogUniforms.uFogColor, this.fog.color);
      }
      if (alphaUniforms) {
        const alphaTest = this.alphaTest;
        gl.uniform1i(alphaUniforms.uAlphaTestEnabled, alphaTest.enabled ? 1 : 0);
        if (alphaTest.enabled) {
          gl.uniform1i(alphaUniforms.uAlphaFunc, alphaTest.func);
          gl.uniform1f(alphaUniforms.uAlphaRef, alphaTest.ref);
        }
      }
      for (let unit = 0; unit < textureUnits.length; unit++) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        const bound = textureUnits[unit].boundTexture;
        gl.bindTexture(gl.TEXTURE_2D, bound ? this.textures.get(bound) : null);
      }
      gl.activeTexture(gl.TEXTURE0 + this.multiTexture.active);
      gl.bindVertexArray(this.fixedVAO);
      this.attribute(0, vertex, maxIndex);
      this.attribute(1, this.colorArrayEnabled ? this.colorPointer : null,
                     maxIndex, this.color);
      this.attribute(2, textured[0] ? textureUnits[0].coordPointer : null, maxIndex);
      if (this.lighting.enabled && this.lighting.normalArrayEnabled &&
          !this.lighting.normalPointer) {
        throw new Error("Missing enabled GLES1 normal pointer");
      }
      this.attribute(3, this.lighting.enabled && this.lighting.normalArrayEnabled
        ? this.lighting.normalPointer : null, maxIndex,
        [...this.lighting.currentNormal, 1]);
      this.attribute(4, textured[1] ? textureUnits[1].coordPointer : null, maxIndex);
      if (indices) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
        const typed = indices instanceof Uint16Array || indices instanceof Uint8Array
          ? indices : Uint8Array.from(indices);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, typed, gl.STREAM_DRAW);
        gl.drawElements(mode, count,
                        typed instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_BYTE, 0);
      } else gl.drawArrays(mode, first, count);
      this.draws++;
    }

    drawTex([x, y, z, width, height]) {
      // OES_draw_texture takes window coordinates, ignores model-view,
      // projection, texture matrices and lighting, but still uses the current
      // color, enabled texture units, texture environment, scissor and blend.
      // Reuse the fixed-function shader so all those fragment states match
      // normal GLES1 drawing. Only the generated vertex arrays are temporary.
      if (![x, y, z, width, height].every(Number.isFinite) ||
          width <= 0 || height <= 0) {
        throw new Error("Invalid GLES1 draw texture rectangle");
      }
      const viewport = this.viewport || this.gl.getParameter(this.gl.VIEWPORT);
      const [vx, vy, vw, vh] = viewport;
      if (vw <= 0 || vh <= 0) throw new Error("Invalid GLES1 draw texture viewport");
      const left = 2 * (x - vx) / vw - 1;
      const right = 2 * (x + width - vx) / vw - 1;
      const bottom = 2 * (y - vy) / vh - 1;
      const top = 2 * (y + height - vy) / vh - 1;
      const depth = 2 * Math.min(1, Math.max(0, z)) - 1;
      const positions = Float32Array.from([
        left, bottom, depth, right, bottom, depth, right, top, depth,
        left, bottom, depth, right, top, depth, left, top, depth,
      ]);
      const old = {
        vertexPointer: this.vertexPointer,
        vertexArrayEnabled: this.vertexArrayEnabled,
        colorArrayEnabled: this.colorArrayEnabled,
        lightingEnabled: this.lighting.enabled,
        drawTexMode: this.drawTexMode,
        texCoords: this.multiTexture.units.map(unit =>
          [unit.coordEnabled, unit.coordPointer]),
      };
      try {
        this.vertexPointer = { size: 3, dataType: GL.FLOAT, stride: 0,
          bytes: new Uint8Array(positions.buffer), offset: 0, bufferName: 0 };
        this.vertexArrayEnabled = true;
        this.colorArrayEnabled = false;
        this.lighting.enabled = false;
        this.drawTexMode = true;
        for (const unit of this.multiTexture.units) {
          if (!unit.enabled2D || !unit.boundTexture) continue;
          const [tw, th] = this.textureSizes.get(unit.boundTexture) || [];
          if (!tw || !th) throw new Error("DrawTex texture has no level-zero image");
          const [cx, cy, cw, ch] = this.textureCropRects.get(unit.boundTexture) ||
            [0, 0, 0, 0];
          const s0 = cx / tw, s1 = (cx + cw) / tw;
          const t0 = cy / th, t1 = (cy + ch) / th;
          const coords = Float32Array.from([
            s0, t0, s1, t0, s1, t1,
            s0, t0, s1, t1, s0, t1,
          ]);
          unit.coordEnabled = true;
          unit.coordPointer = { size: 2, dataType: GL.FLOAT, stride: 0,
            bytes: new Uint8Array(coords.buffer), offset: 0, bufferName: 0 };
        }
        this.draw(GL.TRIANGLES, 0, 6);
      } finally {
        this.vertexPointer = old.vertexPointer;
        this.vertexArrayEnabled = old.vertexArrayEnabled;
        this.colorArrayEnabled = old.colorArrayEnabled;
        this.lighting.enabled = old.lightingEnabled;
        this.drawTexMode = old.drawTexMode;
        this.multiTexture.units.forEach((unit, index) => {
          [unit.coordEnabled, unit.coordPointer] = old.texCoords[index];
        });
      }
    }

    execute(opcode, view, length) {
      const gl = this.gl;
      const u32 = at => view.getUint32(at, true);
      const i32 = at => view.getInt32(at, true);
      const f32 = at => view.getFloat32(at, true);
      const fixed = size => {
        if (length !== size) throw new Error("Bad length for opcode " + opcode);
      };
      const pointerBytes = (at, size) =>
        new Uint8Array(view.buffer, view.byteOffset + at, size).slice();
      const nextNames = (map, property, count, create) => {
        if (count < 0 || count > 1024) throw new Error("Bad object count");
        const ids = [];
        for (let n = 0; n < count; n++) {
          const id = this[property]++;
          map.set(id, create());
          ids.push(id);
        }
        replyWords(this.onReply, ids);
      };
      switch (opcode) {
      case OP.alphaFunc:
      case OP.alphaFuncx:
      case OP.alphaFuncxOES: {
        fixed(16);
        const func = u32(8);
        const ref = opcode === OP.alphaFunc ? f32(12) : i32(12) / 65536;
        if (func < GL.NEVER || func > GL.ALWAYS || !Number.isFinite(ref)) {
          throw new Error("Invalid GLES1 alpha function or reference");
        }
        this.alphaTest.func = func;
        this.alphaTest.ref = Math.max(0, Math.min(1, ref));
        break;
      }
      case OP.drawTexsOES:
      case OP.drawTexiOES:
      case OP.drawTexxOES:
      case OP.drawTexsvOES:
      case OP.drawTexivOES:
      case OP.drawTexxvOES:
      case OP.drawTexfOES:
      case OP.drawTexfvOES: {
        // Exact generated Marshmallow GLES1 packet layouts. The vector forms
        // include a byte-count prefix; short scalars are tightly packed.
        const short = opcode === OP.drawTexsOES || opcode === OP.drawTexsvOES;
        const vector = opcode >= OP.drawTexsvOES && opcode <= OP.drawTexxvOES ||
          opcode === OP.drawTexfvOES;
        const coordinateBytes = short ? 2 : 4;
        const countBytes = 5 * coordinateBytes;
        fixed(8 + countBytes + (vector ? 4 : 0));
        if (vector && u32(8) !== countBytes) {
          throw new Error("Invalid GLES1 DrawTex vector size");
        }
        const start = vector ? 12 : 8;
        const fixedPoint = opcode === OP.drawTexxOES ||
          opcode === OP.drawTexxvOES;
        const floating = opcode === OP.drawTexfOES ||
          opcode === OP.drawTexfvOES;
        const values = Array.from({ length: 5 }, (_, index) => {
          const at = start + index * coordinateBytes;
          return short ? view.getInt16(at, true) :
            floating ? f32(at) : fixedPoint ? i32(at) / 65536 : i32(at);
        });
        this.drawTex(values);
        break;
      }
      case OP.shadeModel:
        fixed(12);
        if (u32(8) !== GL.SMOOTH && u32(8) !== GL.FLAT) {
          throw new Error("Unsupported GLES1 shade model");
        }
        if (u32(8) === GL.FLAT) this.ensureFlatProgram();
        this.shadeModel = u32(8);
        break;
      case OP.fogf:
      case OP.fogx:
      case OP.fogxOES:
      case OP.fogfv:
      case OP.fogxv:
      case OP.fogxvOES: {
        const vector = opcode === OP.fogfv || opcode === OP.fogxv ||
          opcode === OP.fogxvOES;
        const fixedPoint = opcode === OP.fogx || opcode === OP.fogxv ||
          opcode === OP.fogxOES || opcode === OP.fogxvOES;
        const parameter = u32(8);
        const count = parameter === GL.FOG_COLOR ? 4 : 1;
        if (!vector && parameter === GL.FOG_COLOR) {
          throw new Error("GLES1 fog color requires a vector");
        }
        if (vector) {
          if (length !== 16 + count * 4 || u32(12) !== count * 4) {
            throw new Error("Invalid GLES1 fog vector size");
          }
        } else fixed(16);
        const start = vector ? 16 : 12;
        const values = Array.from({ length: count }, (_, index) => {
          const at = start + index * 4;
          // Fixed-point enum tokens are raw integers, not 16.16 values.
          return fixedPoint ? parameter === GL.FOG_MODE ? i32(at) : i32(at) / 65536 : f32(at);
        });
        this.setFogParameter(parameter, values);
        break;
      }
      case OP.hint: {
        fixed(16);
        const target = u32(8), mode = u32(12);
        if (![GL.FOG_HINT, GL.PERSPECTIVE_CORRECTION_HINT,
              GL.POINT_SMOOTH_HINT, GL.LINE_SMOOTH_HINT,
              GL.GENERATE_MIPMAP_HINT].includes(target) ||
            ![GL.DONT_CARE, GL.FASTEST, GL.NICEST].includes(mode)) {
          throw new Error("Unsupported GLES1 hint");
        }
        if (target === GL.FOG_HINT) this.fog.hint = mode;
        else if (target === GL.GENERATE_MIPMAP_HINT) gl.hint(target, mode);
        break;
      }
      case OP.isEnabled: {
        fixed(12);
        const cap = u32(8);
        let enabled;
        if (cap === GL.FOG) enabled = this.fog.enabled;
        else if (cap === GL.ALPHA_TEST) enabled = this.alphaTest.enabled;
        else if (cap === GL.TEXTURE_2D) enabled = this.multiTexture.server.enabled2D;
        else if (cap === GL.LIGHTING) enabled = this.lighting.enabled;
        else if (cap === GL.COLOR_MATERIAL) enabled = this.lighting.colorMaterial;
        else if (cap === GL.NORMALIZE) enabled = this.lighting.normalizeNormals;
        else if (cap >= GL.LIGHT0 && cap < GL.LIGHT0 + 8) {
          enabled = this.lighting.lights[cap - GL.LIGHT0].enabled;
        } else if ([GL.BLEND, GL.DEPTH_TEST, GL.SCISSOR_TEST,
                    GL.CULL_FACE, GL.DITHER, GL.STENCIL_TEST,
                    GL.POLYGON_OFFSET_FILL].includes(cap)) enabled = gl.isEnabled(cap);
        else throw new Error("Unsupported GLES1 isEnabled capability 0x" + cap.toString(16));
        this.onReply(Uint8Array.of(enabled ? 1 : 0));
        break;
      }
      case OP.getFloatv: {
        // Pinned KitKat gl_enc.cpp reserves the reply bytes in the request:
        // opcode, length, pname, byte count, then that many zero bytes.
        const parameter = u32(8), size = u32(12);
        if (size < 4 || size > 64 || size % 4 || length !== 16 + size) {
          throw new Error("Invalid GLES1 float query output buffer");
        }
        let values;
        if (parameter === GL.CURRENT_COLOR) values = this.color;
        else if (parameter === GL.CURRENT_NORMAL) values = this.lighting.currentNormal;
        else if (parameter === GL.LIGHT_MODEL_TWO_SIDE) values = [this.lighting.twoSide ? 1 : 0];
        else if (parameter === GL.LIGHT_MODEL_AMBIENT) values = this.lighting.globalAmbient;
        else if (parameter === GL.MODELVIEW_MATRIX) values = this.matrices.get(GL.MODELVIEW);
        else if (parameter === GL.PROJECTION_MATRIX) values = this.matrices.get(GL.PROJECTION);
        else if (parameter === GL.TEXTURE_MATRIX) values = this.matrices.get(GL.TEXTURE);
        else if (parameter === GL.MATRIX_MODE) values = [this.matrixMode];
        else if (parameter === GL.MAX_TEXTURE_UNITS) values = [multiTexture.MAX_UNITS];
        else if (parameter === GL.FOG_MODE) values = [this.fog.mode];
        else if (parameter === GL.FOG_DENSITY) values = [this.fog.density];
        else if (parameter === GL.FOG_START) values = [this.fog.start];
        else if (parameter === GL.FOG_END) values = [this.fog.end];
        else if (parameter === GL.FOG_COLOR) values = this.fog.color;
        else if (parameter === GL.FOG_HINT) values = [this.fog.hint];
        else if (parameter === GL.ALPHA_TEST_FUNC) values = [this.alphaTest.func];
        else if (parameter === GL.ALPHA_TEST_REF) values = [this.alphaTest.ref];
        else if ([GL.MAX_TEXTURE_SIZE, GL.MAX_RENDERBUFFER_SIZE,
                  GL.MAX_VIEWPORT_DIMS, GL.VIEWPORT, GL.SCISSOR_BOX,
                  GL.DEPTH_RANGE, GL.LINE_WIDTH, GL.COLOR_CLEAR_VALUE,
                  GL.BLEND_COLOR, GL.ALIASED_POINT_SIZE_RANGE,
                  GL.ALIASED_LINE_WIDTH_RANGE].includes(parameter)) {
          const value = gl.getParameter(parameter);
          values = typeof value === "number" ? [value] : Array.from(value || []);
          if (parameter === GL.MAX_TEXTURE_SIZE) values[0] = Math.min(2048, values[0]);
        } else {
          throw new Error("Unsupported GLES1 glGetFloatv pname=0x" +
                          parameter.toString(16) + " size=" + size);
        }
        if (values.length * 4 !== size || values.some(value => !Number.isFinite(value))) {
          throw new Error("Mismatched GLES1 glGetFloatv pname=0x" +
                          parameter.toString(16) + " size=" + size);
        }
        replyFloats(this.onReply, values);
        break;
      }
      case OP.getError:
        fixed(8);
        replyWords(this.onReply, [gl.getError()]);
        break;
      case OP.getIntegerv: {
        const parameter = u32(8), size = u32(12);
        if (size > 64 || size % 4 || length !== 16 + size) {
          throw new Error("Invalid integer query output buffer");
        }
        let values;
        if (parameter === GL.NUM_COMPRESSED_TEXTURE_FORMATS) {
          values = [this.compressedFormats.length];
        } else if (parameter === GL.MAX_TEXTURE_UNITS) {
          values = [multiTexture.MAX_UNITS];
        } else if (parameter === GL.FOG_MODE) {
          values = [this.fog.mode];
        } else if (parameter === GL.FOG_HINT) {
          values = [this.fog.hint];
        } else if (parameter === GL.ALPHA_TEST_FUNC) {
          values = [this.alphaTest.func];
        } else if (parameter === GL.ALPHA_TEST_REF) {
          // ES 1.1 maps normalized float state to the positive GLint range.
          values = [Math.round(this.alphaTest.ref * 0x7fffffff)];
        } else if (parameter === GL.LIGHT_MODEL_TWO_SIDE) {
          values = [this.lighting.twoSide ? 1 : 0];
        } else if (parameter === GL.LIGHT_MODEL_AMBIENT) {
          // GLES 1.1 maps RGBA components to the signed GLint range.
          // Values outside [-1, 1] have undefined query results; clamp them
          // so the wire reply remains a bounded signed integer.
          values = this.lighting.globalAmbient.map(component => {
            const bounded = Math.max(-1, Math.min(1, component));
            return Math.round(bounded * (bounded < 0 ? 0x80000000 : 0x7fffffff));
          });
        } else if ([GL.MAX_TEXTURE_SIZE, GL.MAX_RENDERBUFFER_SIZE,
                    GL.MAX_VIEWPORT_DIMS, GL.VIEWPORT, GL.SCISSOR_BOX].includes(parameter)) {
          const value = gl.getParameter(parameter);
          values = typeof value === "number" ? [value] : Array.from(value || []);
        } else {
          throw new Error("Unsupported integer capability query 0x" + parameter.toString(16));
        }
        if (values.length * 4 !== size) {
          throw new Error("Mismatched integer query output size");
        }
        replyWords(this.onReply, values);
        break;
      }
      case OP.getCompressedTextureFormats: {
        const count = i32(8), size = u32(12);
        if (count !== this.compressedFormats.length || size !== count * 4 ||
            length !== 16 + size) {
          throw new Error("Invalid compressed format query output buffer");
        }
        replyWords(this.onReply, this.compressedFormats);
        break;
      }
      case OP.matrixMode:
        fixed(12);
        if (!this.matrices.has(u32(8))) throw new Error("Unsupported matrix mode");
        this.matrixMode = u32(8);
        break;
      case OP.loadIdentity:
        fixed(8);
        this.matrices.set(this.matrixMode, identity());
        break;
      case OP.loadMatrixf:
      case OP.multMatrixf: {
        fixed(76);
        if (u32(8) !== 64) throw new Error("Bad matrix payload");
        const matrix = new Float32Array(16);
        for (let n = 0; n < 16; n++) matrix[n] = f32(12 + n * 4);
        this.matrices.set(this.matrixMode, opcode === OP.loadMatrixf
          ? matrix : multiply(this.matrices.get(this.matrixMode), matrix));
        break;
      }
      case OP.translatef:
      case OP.scalef: {
        fixed(20);
        const matrix = identity();
        if (opcode === OP.translatef) {
          matrix[12] = f32(8); matrix[13] = f32(12); matrix[14] = f32(16);
        } else {
          matrix[0] = f32(8); matrix[5] = f32(12); matrix[10] = f32(16);
        }
        this.matrices.set(this.matrixMode, multiply(this.matrices.get(this.matrixMode), matrix));
        break;
      }
      case OP.rotatef: {
        fixed(24);
        const angle = f32(8) * Math.PI / 180;
        let x = f32(12), y = f32(16), z = f32(20);
        const norm = Math.hypot(x, y, z);
        if (!norm) throw new Error("Zero rotation axis");
        x /= norm; y /= norm; z /= norm;
        const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
        const matrix = new Float32Array([
          t*x*x+c, t*x*y+z*s, t*x*z-y*s, 0,
          t*x*y-z*s, t*y*y+c, t*y*z+x*s, 0,
          t*x*z+y*s, t*y*z-x*s, t*z*z+c, 0,
          0, 0, 0, 1,
        ]);
        this.matrices.set(this.matrixMode, multiply(this.matrices.get(this.matrixMode), matrix));
        break;
      }
      case OP.lightModelf:
      case OP.lightModelfv:
      case OP.lightModelx:
      case OP.lightModelxv:
      case OP.lightModelxOES:
      case OP.lightModelxvOES:
      case OP.lightf:
      case OP.lightfv:
      case OP.lightx:
      case OP.lightxv:
      case OP.lightxOES:
      case OP.lightxvOES:
      case OP.materialf:
      case OP.materialfv:
      case OP.materialx:
      case OP.materialxv:
      case OP.materialxOES:
      case OP.materialxvOES:
      case OP.normal3f:
      case OP.normal3x:
      case OP.normal3xOES:
      case OP.normalPointerOffset:
      case OP.normalPointerData:
        this.lighting.executePacket(opcode, view, length, {
          modelview: this.matrices.get(GL.MODELVIEW),
          boundArrayBuffer: this.boundArrayBuffer,
        });
        break;
      case base.OP.vertexPointerData:
      case base.OP.texCoordPointerData:
      case OP.colorPointerData: {
        const type = opcode === base.OP.vertexPointerData ? "vertex" :
          opcode === base.OP.texCoordPointerData ? "texcoord" : "color";
        const start = type === "texcoord" ? 12 : 8;
        const size = i32(start), stride = i32(start + 8);
        const byteCount = u32(start + 12);
        const pointer = this.pointerFromData(view, length, type, start, size, stride, byteCount);
        if (type === "texcoord") {
          const unit = multiTexture.index(i32(8) + GL.TEXTURE0);
          this.multiTexture.units[unit].coordPointer = pointer;
        } else this[type + "Pointer"] = pointer;
        break;
      }
      case OP.vertexPointerOffset:
      case OP.texCoordPointerOffset:
      case OP.colorPointerOffset: {
        fixed(24);
        const type = opcode === OP.vertexPointerOffset ? "vertex" :
          opcode === OP.texCoordPointerOffset ? "texCoord" : "color";
        const decodedType = type === "texCoord" ? "texcoord" : type;
        const pointer = this.pointerFromOffset(decodedType,
          i32(8), u32(12), i32(16), u32(20));
        if (type === "texCoord") this.multiTexture.clientState.coordPointer = pointer;
        else this[type + "Pointer"] = pointer;
        break;
      }
      case base.OP.enableClientState:
      case OP.disableClientState: {
        fixed(12);
        const value = opcode === base.OP.enableClientState;
        if (u32(8) === GL.VERTEX_ARRAY) this.vertexArrayEnabled = value;
        else if (u32(8) === GL.NORMAL_ARRAY) this.lighting.setClientState(u32(8), value);
        else if (u32(8) === GL.COLOR_ARRAY) this.colorArrayEnabled = value;
        else if (u32(8) === GL.TEXTURE_COORD_ARRAY) {
          this.multiTexture.clientState.coordEnabled = value;
        }
        else throw new Error("Unsupported client array");
        break;
      }
      case base.OP.drawArrays:
      case OP.drawElementsOffset:
      case OP.drawElementsData: {
        const source = this.buffers.get(this.boundElementArrayBuffer);
        const decoded = geometry.decodeGeometryPacket(opcode, view, length, source);
        this.draw(decoded.mode, decoded.first, decoded.count, decoded.indices);
        break;
      }
      case OP.genBuffers:
      case OP.genTextures:
      case OP.genRenderbuffersOES: {
        const count = i32(8);
        if (count < 0 || count > 1024 || length !== 16 + count * 4 ||
            u32(12) !== count * 4) throw new Error("Invalid object reply size");
        if (opcode === OP.genBuffers) nextNames(this.buffers, "nextBuffer", count,
          () => new Uint8Array(0));
        else if (opcode === OP.genTextures) nextNames(this.textures, "nextTexture", count,
          () => gl.createTexture());
        else nextNames(this.renderbuffers, "nextRenderbuffer", count,
          () => gl.createRenderbuffer());
        break;
      }
      case base.OP.bindTexture: {
        fixed(16);
        if (u32(8) !== GL.TEXTURE_2D) throw new Error("Unsupported texture target");
        const name = u32(12);
        if (name && !this.textures.has(name)) this.textures.set(name, gl.createTexture());
        this.multiTexture.server.boundTexture = name;
        gl.activeTexture(gl.TEXTURE0 + this.multiTexture.active);
        gl.bindTexture(gl.TEXTURE_2D, name ? this.textures.get(name) : null);
        break;
      }
      case OP.bindBuffer:
        fixed(16);
        if (u32(12) && !this.buffers.has(u32(12))) this.buffers.set(u32(12), new Uint8Array(0));
        if (u32(8) === GL.ARRAY_BUFFER) this.boundArrayBuffer = u32(12);
        else if (u32(8) === GL.ELEMENT_ARRAY_BUFFER) this.boundElementArrayBuffer = u32(12);
        else throw new Error("Unsupported buffer target");
        break;
      case OP.bufferData: {
        const size = i32(12), payloadSize = u32(16);
        if (![GL.ARRAY_BUFFER, GL.ELEMENT_ARRAY_BUFFER].includes(u32(8)) ||
            size < 0 || size !== payloadSize || length !== 24 + size ||
            ![GL.STATIC_DRAW, GL.DYNAMIC_DRAW, GL.STREAM_DRAW].includes(u32(20 + payloadSize))) {
          throw new Error("Invalid buffer data packet");
        }
        const id = u32(8) === GL.ARRAY_BUFFER ? this.boundArrayBuffer : this.boundElementArrayBuffer;
        if (!id) throw new Error("No bound buffer");
        this.buffers.set(id, pointerBytes(20, size));
        break;
      }
      case OP.deleteBuffers:
      case OP.deleteTextures:
      case OP.deleteRenderbuffersOES:
      case OP.deleteFramebuffersOES: {
        const count = i32(8), size = u32(12);
        if (count < 0 || count > 1024 || size !== count * 4 || length !== 16 + size) {
          throw new Error("Invalid object deletion packet");
        }
        const target = opcode === OP.deleteBuffers ? this.buffers :
          opcode === OP.deleteTextures ? this.textures :
          opcode === OP.deleteRenderbuffersOES ? this.renderbuffers : this.framebuffers;
        for (let n = 0; n < count; n++) {
          const id = u32(16 + n * 4);
          const object = target.get(id);
          if (opcode === OP.deleteTextures) {
            this.multiTexture.detachDeletedTexture(this, id);
            this.textureCropRects?.delete(id);
            this.textureSizes?.delete(id);
            this.autoMipmapTextures?.delete(id);
            if (object) gl.deleteTexture(object);
          }
          if (opcode === OP.deleteRenderbuffersOES && object) gl.deleteRenderbuffer(object);
          if (opcode === OP.deleteFramebuffersOES && object) gl.deleteFramebuffer(object);
          target.delete(id);
        }
        break;
      }
      case base.OP.enable:
      case OP.disable: {
        fixed(12);
        const value = opcode === base.OP.enable;
        if (u32(8) === GL.TEXTURE_2D) this.multiTexture.server.enabled2D = value;
        else if (u32(8) === GL.FOG) this.fog.enabled = value;
        else if (u32(8) === GL.ALPHA_TEST) this.alphaTest.enabled = value;
        else if ([GL.BLEND, GL.DEPTH_TEST, GL.SCISSOR_TEST,
                  GL.CULL_FACE, GL.DITHER, GL.STENCIL_TEST,
                  GL.POLYGON_OFFSET_FILL].includes(u32(8))) {
          if (value) gl.enable(u32(8)); else gl.disable(u32(8));
        } else if (!this.lighting.setCapability(u32(8), value)) {
          throw new Error("Unsupported GLES1 capability " + u32(8));
        }
        break;
      }
      case OP.blendFunc:
        fixed(16);
        gl.blendFunc(u32(8), u32(12));
        break;
      case OP.depthFunc:
        fixed(12);
        gl.depthFunc(u32(8));
        break;
      case OP.lineWidth: {
        fixed(12);
        const width = f32(8);
        if (!Number.isFinite(width) || width <= 0) {
          throw new Error("Invalid GLES1 line width");
        }
        gl.lineWidth(width);
        break;
      }
      case OP.depthMask:
        fixed(9);
        gl.depthMask(!!view.getUint8(8));
        break;
      case OP.clearDepthf:
        fixed(12);
        gl.clearDepth(f32(8));
        break;
      case base.OP.clear:
        fixed(12);
        if (u32(8) & ~(GL.COLOR_BUFFER_BIT | GL.DEPTH_BUFFER_BIT | GL.STENCIL_BUFFER_BIT)) {
          throw new Error("Unsupported clear mask");
        }
        gl.clear(u32(8));
        break;
      case OP.scissor:
        fixed(24);
        gl.scissor(i32(8), i32(12), i32(16), i32(20));
        break;
      case OP.frontFace:
        fixed(12);
        gl.frontFace(u32(8));
        break;
      case OP.finish:
        fixed(8);
        gl.finish();
        break;
      case OP.finishRoundTrip:
        // Pinned KitKat glFinishRoundTrip_enc reads one GLint after this
        // header-only request; GLDecoder::s_glFinishRoundTrip flushes and
        // returns zero. It is used during GLES1 context initialization.
        fixed(8);
        gl.finish();
        replyWords(this.onReply, [0]);
        break;
      case OP.activeTexture:
      case OP.clientActiveTexture:
        fixed(12);
        if (opcode === OP.activeTexture) this.multiTexture.setActive(this, u32(8));
        else this.multiTexture.setClient(u32(8));
        break;
      case OP.texEnviv:
      case OP.texEnvxv:
      case OP.texEnvxvOES: {
        // Android's generated vector encoder prefixes the parameter bytes.
        // All enum/scale texture-environment pnames are one word, so reuse
        // the scalar enum validator. A four-color environment vector needs
        // separate shader uniforms and is intentionally rejected here.
        if (length !== 24 || u32(16) !== 4) {
          throw new Error("Unsupported texture environment vector");
        }
        const scalar = new DataView(new ArrayBuffer(20));
        scalar.setUint32(0, OP.texEnvi, true);
        scalar.setUint32(4, 20, true);
        scalar.setUint32(8, u32(8), true);
        scalar.setUint32(12, u32(12), true);
        scalar.setInt32(16, i32(20), true);
        return this.execute(OP.texEnvi, scalar, 20);
      }
      case OP.texEnvi:
      case OP.texEnvx:
      case OP.texEnvxOES:
        fixed(20);
        {
          const target = u32(8), pname = u32(12), param = i32(16);
          const unit = this.multiTexture.server;
          const combine = unit.combine;
          let accepted = target === GL.TEXTURE_ENV;
          if (accepted && pname === GL.TEXTURE_ENV_MODE) {
            accepted = [GL.MODULATE, GL.REPLACE, GL.DECAL, GL.ENV_BLEND,
              GL.ADD, GL.COMBINE].includes(param);
            if (accepted) unit.env = param;
          } else if (accepted && pname === GL.COMBINE_RGB) {
            accepted = [GL.REPLACE, GL.MODULATE, GL.ADD, GL.ADD_SIGNED,
              GL.INTERPOLATE, GL.SUBTRACT, GL.DOT3_RGB,
              GL.DOT3_RGBA].includes(param);
            if (accepted) combine[0] = param;
          } else if (accepted && pname === GL.COMBINE_ALPHA) {
            accepted = [GL.REPLACE, GL.MODULATE, GL.ADD, GL.ADD_SIGNED,
              GL.INTERPOLATE, GL.SUBTRACT].includes(param);
            if (accepted) combine[1] = param;
          } else if (accepted &&
                     (pname === GL.RGB_SCALE || pname === GL.ALPHA_SCALE)) {
            accepted = [1, 2, 4].includes(param);
            if (accepted) combine[pname === GL.RGB_SCALE ? 2 : 3] = param;
          } else if (accepted && pname >= GL.SRC0_RGB && pname <= GL.SRC2_RGB) {
            accepted = [GL.TEXTURE, GL.CONSTANT, GL.PRIMARY_COLOR,
              GL.PREVIOUS].includes(param);
            if (accepted) combine[4 + pname - GL.SRC0_RGB] = param;
          } else if (accepted && pname >= GL.SRC0_ALPHA &&
                     pname <= GL.SRC2_ALPHA) {
            accepted = [GL.TEXTURE, GL.CONSTANT, GL.PRIMARY_COLOR,
              GL.PREVIOUS].includes(param);
            if (accepted) combine[8 + pname - GL.SRC0_ALPHA] = param;
          } else if (accepted && pname >= GL.OPERAND0_RGB &&
                     pname <= GL.OPERAND2_RGB) {
            accepted = [GL.SRC_COLOR, GL.ONE_MINUS_SRC_COLOR,
              GL.SRC_ALPHA, GL.ONE_MINUS_SRC_ALPHA].includes(param);
            if (accepted) combine[12 + pname - GL.OPERAND0_RGB] = param;
          } else if (accepted && pname >= GL.OPERAND0_ALPHA &&
                     pname <= GL.OPERAND2_ALPHA) {
            accepted = [GL.SRC_ALPHA, GL.ONE_MINUS_SRC_ALPHA].includes(param);
            if (accepted) combine[16 + pname - GL.OPERAND0_ALPHA] = param;
          } else accepted = false;
          if (!accepted) {
          throw new Error("Unsupported texture environment target=0x" +
            u32(8).toString(16) + " pname=0x" + u32(12).toString(16) +
            " param=0x" + u32(16).toString(16));
          }
        }
        break;
      case base.OP.texParameteri:
      case OP.texParameterf:
      case OP.texParameterx:
      case OP.texParameterxOES: {
        fixed(20);
        const target = u32(8), pname = u32(12);
        const param = opcode === OP.texParameterf ? f32(16) : i32(16);
        const id = this.multiTexture.server.boundTexture;
        const filter = param === GL.NEAREST || param === GL.LINEAR;
        const valid = pname === GL.TEXTURE_MIN_FILTER ? filter ||
          [0x2700, 0x2701, 0x2702, 0x2703].includes(param)
          : pname === GL.TEXTURE_MAG_FILTER ? filter
          : [GL.TEXTURE_WRAP_S, GL.TEXTURE_WRAP_T].includes(pname) &&
            [GL.CLAMP_TO_EDGE, GL.REPEAT, GL.MIRRORED_REPEAT].includes(param);
        if (target === GL.TEXTURE_2D && id && pname === GL.GENERATE_MIPMAP &&
            [0, 1, 65536].includes(param)) {
          if (param) this.autoMipmapTextures.add(id);
          else this.autoMipmapTextures.delete(id);
          break;
        }
        if (target !== GL.TEXTURE_2D || !id || !valid) {
          throw new Error(`Unsupported texture parameter opcode=${opcode} target=0x${target.toString(16)} ` +
            `pname=0x${pname.toString(16)} value=${param} texture=${id}`);
        }
        gl.activeTexture(gl.TEXTURE0 + this.multiTexture.active);
        gl.bindTexture(gl.TEXTURE_2D, this.textures.get(id));
        gl.texParameteri(gl.TEXTURE_2D, pname, param);
        break;
      }
      case OP.texParameteriv:
      case OP.texParameterxv:
      case OP.texParameterxvOES: {
        // Android 6's SurfaceFlinger sends GL_TEXTURE_CROP_RECT_OES as four
        // signed integers. WebGL2 has no matching texture parameter; retain
        // it for the GLES1 draw-texture path instead of passing it to WebGL.
        const size = u32(16);
        if (length !== 20 + size || u32(8) !== GL.TEXTURE_2D ||
            !this.multiTexture.server.boundTexture) {
          throw new Error("Unsupported texture parameter vector");
        }
        if (size === 4 && u32(12) !== GL.TEXTURE_CROP_RECT_OES) {
          const scalar = new DataView(new ArrayBuffer(20));
          scalar.setUint32(0, base.OP.texParameteri, true);
          scalar.setUint32(4, 20, true);
          scalar.setUint32(8, u32(8), true);
          scalar.setUint32(12, u32(12), true);
          scalar.setInt32(16, i32(20), true);
          return this.execute(base.OP.texParameteri, scalar, 20);
        }
        if (u32(12) !== GL.TEXTURE_CROP_RECT_OES || size !== 16) {
          throw new Error("Unsupported texture parameter vector");
        }
        const fixed = opcode === OP.texParameterxv ||
          opcode === OP.texParameterxvOES;
        this.textureCropRects.set(this.multiTexture.server.boundTexture,
          [20, 24, 28, 32].map(at => fixed ? i32(at) / 65536 : i32(at)));
        break;
      }
      case OP.pixelStorei:
        fixed(16);
        if (![gl.UNPACK_ALIGNMENT, gl.PACK_ALIGNMENT].includes(u32(8)) ||
            ![1, 2, 4, 8].includes(i32(12))) throw new Error("Unsupported pixel store");
        if (u32(8) === gl.UNPACK_ALIGNMENT) this.unpackAlignment = i32(12);
        gl.pixelStorei(u32(8), i32(12));
        break;
      case base.OP.texImage2D:
      case OP.texSubImage2D: {
        const sub = opcode === OP.texSubImage2D;
        const format = u32(32), dataType = u32(36);
        const width = i32(sub ? 24 : 20), height = i32(sub ? 28 : 24);
        const size = u32(40);
        const bytePixel = dataType === GL.UNSIGNED_BYTE
          ? format === GL.RGBA ? 4 : format === GL.RGB ? 3 : 0
          : dataType === GL.UNSIGNED_SHORT_5_6_5 && format === GL.RGB ||
            [GL.UNSIGNED_SHORT_4_4_4_4, GL.UNSIGNED_SHORT_5_5_5_1].includes(dataType) &&
            format === GL.RGBA ? 2 : 0;
        const rowBytes = width * bytePixel;
        const alignedRowBytes = Math.ceil(rowBytes / this.unpackAlignment) * this.unpackAlignment;
        const expectedSize = alignedRowBytes * height;
        const level = i32(12), id = this.multiTexture.server.boundTexture;
        if (!id || u32(8) !== GL.TEXTURE_2D || level < 0 || level > 11 ||
            width <= 0 || height <= 0 || width > 2048 || height > 2048 ||
            !bytePixel || size > (this.maxPacket === 4 * 1024 * 1024
              ? 16 * 1024 * 1024 : this.maxPacket) ||
            (size !== expectedSize && !(size === 0 && !sub)) ||
            length !== 44 + size ||
            (!sub && (i32(16) !== format || i32(28) !== 0))) {
          throw new Error("Unsupported texture image or subimage");
        }
        gl.activeTexture(gl.TEXTURE0 + this.multiTexture.active);
        gl.bindTexture(gl.TEXTURE_2D,
          this.textures.get(this.multiTexture.server.boundTexture));
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, this.unpackAlignment);
        let pixels = null;
        if (size && bytePixel === 2) {
          pixels = new Uint16Array(size / 2);
          for (let index = 0; index < pixels.length; index++) {
            pixels[index] = view.getUint16(44 + index * 2, true);
          }
        } else if (size) {
          pixels = new Uint8Array(view.buffer, view.byteOffset + 44, size);
        }
        if (sub) gl.texSubImage2D(gl.TEXTURE_2D, level, i32(16), i32(20),
                                  width, height, format, dataType, pixels);
        else gl.texImage2D(gl.TEXTURE_2D, level, format, width, height, 0,
                           format, dataType, pixels);
        if (level === 0) {
          if (!sub) this.textureSizes?.set(id, [width, height]);
          if (this.autoMipmapTextures?.has(id)) gl.generateMipmap(gl.TEXTURE_2D);
        }
        break;
      }
      case OP.generateMipmapOES:
        fixed(12);
        if (u32(8) !== GL.TEXTURE_2D) throw new Error("Unsupported GLES1 mipmap target");
        gl.activeTexture(gl.TEXTURE0 + this.multiTexture.active);
        gl.bindTexture(gl.TEXTURE_2D, this.textures.get(this.multiTexture.server.boundTexture) || null);
        gl.generateMipmap(gl.TEXTURE_2D);
        break;
      case OP.compressedTexImage2D: {
        const size = u32(36), width = i32(20), height = i32(24);
        const format = u32(16), imageSize = u32(32), level = i32(12);
        const id = this.multiTexture.server.boundTexture;
        if (!id || u32(8) !== GL.TEXTURE_2D || level < 0 || level > 11 ||
            width <= 0 || height <= 0 || width > 2048 || height > 2048 || i32(28) !== 0 ||
            size !== imageSize || length !== 40 + size) {
          throw new Error("Invalid compressed texture packet");
        }
        gl.activeTexture(gl.TEXTURE0 + this.multiTexture.active);
        gl.bindTexture(gl.TEXTURE_2D,
          this.textures.get(this.multiTexture.server.boundTexture));
        if (!this.compressedFormats.includes(format)) {
          throw new Error("Compressed texture format unavailable: 0x" + format.toString(16));
        }
        const payload = new Uint8Array(view.buffer, view.byteOffset + 40, size);
        const autoMipmap = this.autoMipmapTextures?.has(id);
        if (format === GL.ETC1_RGB8_OES && (!this.directETC1 || autoMipmap)) {
          const decoded = etc1.decodeEtc1Rgb565(payload, width, height);
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
          try {
            gl.texImage2D(gl.TEXTURE_2D, level, gl.RGB, width, height, 0,
                          gl.RGB, gl.UNSIGNED_SHORT_5_6_5, decoded);
          } finally {
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, this.unpackAlignment);
          }
        } else {
          gl.compressedTexImage2D(gl.TEXTURE_2D, level, format, width, height, 0, payload);
        }
        if (level === 0) {
          this.textureSizes?.set(id, [width, height]);
          if (autoMipmap && format === GL.ETC1_RGB8_OES) gl.generateMipmap(gl.TEXTURE_2D);
        }
        break;
      }
      case OP.bindRenderbufferOES:
        fixed(16);
        if (u32(8) !== GL.RENDERBUFFER) throw new Error("Unsupported renderbuffer target");
        if (u32(12) && !this.renderbuffers.has(u32(12))) {
          this.renderbuffers.set(u32(12), gl.createRenderbuffer());
        }
        this.boundRenderbuffer = u32(12);
        gl.bindRenderbuffer(gl.RENDERBUFFER,
          this.boundRenderbuffer ? this.renderbuffers.get(this.boundRenderbuffer) : null);
        break;
      case OP.renderbufferStorageOES:
        fixed(24);
        if (u32(8) !== GL.RENDERBUFFER || u32(12) !== GL.DEPTH_COMPONENT16 ||
            !this.boundRenderbuffer || i32(16) <= 0 || i32(20) <= 0) {
          throw new Error("Unsupported renderbuffer storage");
        }
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, i32(16), i32(20));
        break;
      case OP.framebufferRenderbufferOES:
        fixed(24);
        if (u32(8) !== GL.FRAMEBUFFER || u32(12) !== GL.DEPTH_ATTACHMENT ||
            u32(16) !== GL.RENDERBUFFER || !this.renderbuffers.has(u32(20))) {
          throw new Error("Unsupported framebuffer renderbuffer attachment");
        }
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT,
          gl.RENDERBUFFER, this.renderbuffers.get(u32(20)));
        break;
      default:
        if (!state?.executeStatePacket(gl, opcode, view, length) &&
            !transform?.executeTransform(this, opcode, view, length, multiply)) {
          return super.execute(opcode, view, length);
        }
      }
      this.commands++;
    }
  }

  const api = { ExtendedGLES1WireRenderer, OP, GL, identity, multiply };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLExtended = api;
})(typeof window !== "undefined" ? window : globalThis);
