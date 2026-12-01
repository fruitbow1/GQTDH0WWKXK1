"use strict";

// A deliberately small KitKat EmuGL GLESv1 command receiver. Opcode values
// and field order come from emugen at the source-lock.json host commit. This
// proof rejects every command outside the subset exercised by fixture.js.
(function(root) {
  const OP = Object.freeze({
    clearColor: 1025, color4f: 1028, clear: 1069, drawArrays: 1090,
    bindTexture: 1065, enable: 1092, enableClientState: 1093,
    flush: 1095, readPixels: 1143, texImage2D: 1158,
    texParameteri: 1159, viewport: 1166, vertexPointerData: 1175,
    texCoordPointerData: 1178, bindFramebufferOES: 1247,
    genFramebuffersOES: 1249, checkFramebufferStatusOES: 1250,
    framebufferTexture2DOES: 1252,
  });
  const GL = Object.freeze({
    COLOR_BUFFER_BIT: 0x4000, FLOAT: 0x1406, RGBA: 0x1908,
    TRIANGLES: 0x0004, UNSIGNED_BYTE: 0x1401, VERTEX_ARRAY: 0x8074,
    TEXTURE_COORD_ARRAY: 0x8078, TEXTURE_2D: 0x0DE1,
    TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800,
    NEAREST: 0x2600, FRAMEBUFFER: 0x8D40,
    COLOR_ATTACHMENT0: 0x8CE0, FRAMEBUFFER_COMPLETE: 0x8CD5,
  });
  const DEFAULT_PACKET_LIMIT = 4 * 1024 * 1024;
  const MAX_TEXTURE_UPLOAD_BYTES = 16 * 1024 * 1024;

  function imageUploadOpcode(opcode) {
    return opcode === OP.texImage2D || opcode === 1163 ||
      opcode === 2153 || opcode === 2158 || opcode === 2069;
  }

  // Keep the ordinary command cap at 4 MiB. A 2048x2048 RGBA image needs up
  // to 16 MiB plus the generated encoder's 44-byte header. Larger Mac test
  // caps remain total packet limits, rather than silently gaining an image
  // exception of their own.
  function validPacketLength(opcode, length, maxPacket) {
    return length >= 8 && (length <= maxPacket ||
      (maxPacket === DEFAULT_PACKET_LIMIT && imageUploadOpcode(opcode) &&
       length <= (opcode === 2069 ? DEFAULT_PACKET_LIMIT + 40 : MAX_TEXTURE_UPLOAD_BYTES + 44)));
  }

  function largeImageUpload(opcode, length) {
    return imageUploadOpcode(opcode) && length > DEFAULT_PACKET_LIMIT;
  }

  // Check the complete generated image header before reserving a large
  // fragmented packet. The per-context GLES decoder will also verify the
  // active unpack alignment, texture target and binding before uploading.
  function validateLargeImageHeader(opcode, view, length) {
    if (length < 44 || view.byteLength < 44) {
      throw new Error("Invalid EmuGL texture image header opcode " + opcode);
    }
    if (opcode === 2069) {
      const width = view.getInt32(20, true), height = view.getInt32(24, true);
      const bytes = Math.ceil(width / 4) * Math.ceil(height / 4) * 16;
      if (width < 1 || height < 1 || width > 2048 || height > 2048 ||
          view.getUint32(16, true) !== 0x9278 || length !== bytes + 40 ||
          view.getInt32(32, true) !== bytes || view.getUint32(36, true) !== bytes) {
        throw new Error("Invalid EmuGL ETC2 RGBA image header");
      }
      return;
    }
    const sub = opcode === 1163 || opcode === 2158;
    const width = view.getInt32(sub ? 24 : 20, true);
    const height = view.getInt32(sub ? 28 : 24, true);
    const format = view.getUint32(32, true);
    const type = view.getUint32(36, true);
    const payloadSize = view.getUint32(40, true);
    const bytePixel = type === GL.UNSIGNED_BYTE
      ? format === GL.RGBA ? 4 : format === 0x1907 ? 3
        : format === 0x190a ? 2
          : format === 0x1906 || format === 0x1909 ? 1 : 0
      : type === 0x8363 && format === 0x1907 ||
        (type === 0x8033 || type === 0x8034) && format === GL.RGBA ? 2 : 0;
    const rowBytes = width * bytePixel;
    const plausibleStride = [1, 2, 4, 8].some(alignment =>
      Math.ceil(rowBytes / alignment) * alignment * height === payloadSize);
    if (width <= 0 || height <= 0 || width > 2048 || height > 2048 ||
        !bytePixel || payloadSize > MAX_TEXTURE_UPLOAD_BYTES ||
        length !== 44 + payloadSize || !plausibleStride) {
      throw new Error("Invalid EmuGL texture image header opcode " + opcode);
    }
  }

  function shader(gl, type, source) {
    const object = gl.createShader(type);
    gl.shaderSource(object, source);
    gl.compileShader(object);
    if (!gl.getShaderParameter(object, gl.COMPILE_STATUS)) {
      throw new Error("Shader compile: " + gl.getShaderInfoLog(object));
    }
    return object;
  }

  class GLES1WireRenderer {
    constructor(gl, onReply = () => {}) {
      if (!gl) throw new Error("WebGL2 context is required");
      this.gl = gl;
      this.onReply = onReply;
      this.pending = new Uint8Array(0);
      this.pendingBuffer = null;
      this.pendingUsed = 0;
      this.pendingLength = 0;
      this.handshake = new Uint8Array(4);
      this.handshakeUsed = 0;
      this.streamCopyBytes = 0;
      this.handshakeDone = false;
      this.color = [1, 1, 1, 1];
      this.vertexArrayEnabled = false;
      this.vertexData = null;
      this.texCoordArrayEnabled = false;
      this.texCoordData = null;
      this.texture2DEnabled = false;
      this.textures = new Map();
      this.framebuffers = new Map();
      this.nextFramebuffer = 1;
      this.boundTexture = 0;
      this.commands = 0;
      this.draws = 0;
      this.readbacks = 0;
      this.maxPacket = DEFAULT_PACKET_LIMIT;
      const program = gl.createProgram();
      gl.attachShader(program, shader(gl, gl.VERTEX_SHADER,
        "#version 300 es\nlayout(location=0) in vec2 aPosition;\n" +
        "layout(location=1) in vec2 aTexCoord;\nout vec2 vTexCoord;\n" +
        "void main(){gl_Position=vec4(aPosition,0.0,1.0);vTexCoord=aTexCoord;}"));
      gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER,
        "#version 300 es\nprecision highp float;\nin vec2 vTexCoord;\n" +
        "uniform vec4 uColor;\nuniform bool uTextured;\n" +
        "uniform sampler2D uTexture;\nout vec4 fragColor;\n" +
        "void main(){fragColor=uColor*(uTextured?texture(uTexture,vTexCoord):vec4(1.0));}"));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error("Shader link: " + gl.getProgramInfoLog(program));
      }
      this.program = program;
      this.colorUniform = gl.getUniformLocation(program, "uColor");
      this.texturedUniform = gl.getUniformLocation(program, "uTextured");
      this.textureUniform = gl.getUniformLocation(program, "uTexture");
      this.buffer = gl.createBuffer();
      this.texCoordBuffer = gl.createBuffer();
      this.vertexArray = gl.createVertexArray();
    }

    feed(bytes) {
      if (!(bytes instanceof Uint8Array)) throw new TypeError("Expected Uint8Array");
      let offset = 0;
      let completed = 0;
      if (!this.handshakeDone) {
        const take = Math.min(4 - this.handshakeUsed, bytes.length);
        this.handshake.set(bytes.subarray(0, take), this.handshakeUsed);
        this.handshakeUsed += take;
        this.streamCopyBytes += take;
        offset += take;
        if (this.handshakeUsed < 4) {
          this.pending = this.handshake.subarray(0, this.handshakeUsed);
          return 0;
        }
        if (this.handshake.some(value => value !== 0)) {
          throw new Error("Missing KitKat EmuGL four-byte clientFlags handshake");
        }
        this.handshakeDone = true;
        this.pending = new Uint8Array(0);
      }

      // A complete packet can be decoded in place. For a split packet,
      // allocate its exact declared size once and append each chunk once.
      // Large texture uploads then cost O(packet bytes), not one recopied
      // prefix for every 64 KiB VirtIO frame.
      while (offset < bytes.length) {
        if (this.pendingBuffer) {
          const target = this.pendingBuffer.length;
          const take = Math.min(target - this.pendingUsed, bytes.length - offset);
          this.pendingBuffer.set(bytes.subarray(offset, offset + take), this.pendingUsed);
          this.streamCopyBytes += take;
          this.pendingUsed += take;
          offset += take;
          if (this.pendingUsed === 8 && this.pendingLength === 0) {
            const header = new DataView(this.pendingBuffer.buffer);
            this.pendingLength = header.getUint32(4, true);
            if (!validPacketLength(header.getUint32(0, true),
                                   this.pendingLength, this.maxPacket)) {
              throw new Error("Invalid EmuGL packet length " + this.pendingLength +
                " opcode " + header.getUint32(0, true));
            }
            if (this.pendingLength > 8) {
              const prefix = largeImageUpload(header.getUint32(0, true),
                                               this.pendingLength) ? 44 : this.pendingLength;
              const full = new Uint8Array(prefix);
              full.set(this.pendingBuffer);
              this.streamCopyBytes += 8;
              this.pendingBuffer = full;
            }
          }
          if (this.pendingBuffer.length === 44 && this.pendingUsed === 44) {
            const imageHeader = new DataView(this.pendingBuffer.buffer);
            const opcode = imageHeader.getUint32(0, true);
            if (largeImageUpload(opcode, this.pendingLength)) {
              validateLargeImageHeader(opcode, imageHeader, this.pendingLength);
              const full = new Uint8Array(this.pendingLength);
              full.set(this.pendingBuffer);
              this.streamCopyBytes += 44;
              this.pendingBuffer = full;
            }
          }
          if (this.pendingUsed === this.pendingLength) {
            const view = new DataView(this.pendingBuffer.buffer, 0, this.pendingLength);
            this.execute(view.getUint32(0, true), view, this.pendingLength);
            this.pendingBuffer = null;
            this.pendingUsed = this.pendingLength = 0;
            this.pending = new Uint8Array(0);
            completed++;
          } else {
            this.pending = this.pendingBuffer.subarray(0, this.pendingUsed);
          }
          continue;
        }
        const remaining = bytes.length - offset;
        if (remaining < 8) {
          this.pendingBuffer = new Uint8Array(8);
          this.pendingBuffer.set(bytes.subarray(offset));
          this.streamCopyBytes += remaining;
          this.pendingUsed = remaining;
          this.pendingLength = 0;
          this.pending = this.pendingBuffer.subarray(0, remaining);
          break;
        }
        const view = new DataView(bytes.buffer, bytes.byteOffset + offset, remaining);
        const opcode = view.getUint32(0, true);
        const length = view.getUint32(4, true);
        if (!validPacketLength(opcode, length, this.maxPacket)) {
          throw new Error("Invalid EmuGL packet length " + length +
            " opcode " + opcode);
        }
        const largeImage = largeImageUpload(opcode, length);
        if (largeImage && remaining >= 44) {
          validateLargeImageHeader(opcode, view, length);
        }
        if (remaining < length) {
          this.pendingBuffer = new Uint8Array(largeImage && remaining < 44 ? 44 : length);
          this.pendingBuffer.set(bytes.subarray(offset));
          this.streamCopyBytes += remaining;
          this.pendingUsed = remaining;
          this.pendingLength = length;
          this.pending = this.pendingBuffer.subarray(0, remaining);
          break;
        }
        this.execute(opcode, view, length);
        offset += length;
        completed++;
      }
      return completed;
    }

    execute(opcode, view, length) {
      const gl = this.gl;
      const u32 = offset => view.getUint32(offset, true);
      const i32 = offset => view.getInt32(offset, true);
      const f32 = offset => view.getFloat32(offset, true);
      const fixed = expected => {
        if (length !== expected) throw new Error("Bad length for opcode " + opcode);
      };
      switch (opcode) {
      case OP.clearColor:
        fixed(24);
        gl.clearColor(f32(8), f32(12), f32(16), f32(20));
        break;
      case OP.clear:
        fixed(12);
        if (u32(8) !== GL.COLOR_BUFFER_BIT) throw new Error("Unsupported clear mask");
        gl.clear(gl.COLOR_BUFFER_BIT);
        break;
      case OP.color4f:
        fixed(24);
        this.color = [f32(8), f32(12), f32(16), f32(20)];
        break;
      case OP.viewport:
        fixed(24);
        gl.viewport(i32(8), i32(12), i32(16), i32(20));
        break;
      case OP.enableClientState:
        fixed(12);
        if (u32(8) === GL.VERTEX_ARRAY) this.vertexArrayEnabled = true;
        else if (u32(8) === GL.TEXTURE_COORD_ARRAY) this.texCoordArrayEnabled = true;
        else throw new Error("Unsupported client state");
        break;
      case OP.enable:
        fixed(12);
        if (u32(8) !== GL.TEXTURE_2D) throw new Error("Unsupported enable capability");
        this.texture2DEnabled = true;
        break;
      case OP.bindTexture: {
        fixed(16);
        if (u32(8) !== GL.TEXTURE_2D) throw new Error("Unsupported texture target");
        const id = u32(12);
        if (id && !this.textures.has(id)) this.textures.set(id, gl.createTexture());
        this.boundTexture = id;
        gl.bindTexture(gl.TEXTURE_2D, id ? this.textures.get(id) : null);
        break;
      }
      case OP.texParameteri:
        fixed(20);
        if (u32(8) !== GL.TEXTURE_2D || !this.boundTexture ||
            ![GL.TEXTURE_MIN_FILTER, GL.TEXTURE_MAG_FILTER].includes(u32(12)) ||
            i32(16) !== GL.NEAREST) throw new Error("Unsupported texture parameter");
        gl.texParameteri(gl.TEXTURE_2D, u32(12), i32(16));
        break;
      case OP.texImage2D: {
        if (length < 44 || u32(8) !== GL.TEXTURE_2D || i32(12) !== 0 ||
            i32(16) !== GL.RGBA || i32(28) !== 0 || u32(32) !== GL.RGBA ||
            u32(36) !== GL.UNSIGNED_BYTE || !this.boundTexture) {
          throw new Error("Unsupported texture image format");
        }
        const width = i32(20), height = i32(24), size = u32(40);
        if (width <= 0 || height <= 0 || width > 2048 || height > 2048 ||
            size !== width * height * 4 || length !== 44 + size) {
          throw new Error("Invalid texture image length");
        }
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0,
                      gl.RGBA, gl.UNSIGNED_BYTE,
                      new Uint8Array(view.buffer, view.byteOffset + 44, size));
        break;
      }
      case OP.texCoordPointerData: {
        if (length < 32 || i32(8) !== 0 || i32(12) !== 2 ||
            u32(16) !== GL.FLOAT || i32(20) !== 0) {
          throw new Error("Unsupported texture-coordinate format");
        }
        const size = u32(24);
        if (size > this.maxPacket || size % 8 || length !== 32 + size || u32(28 + size) !== size) {
          throw new Error("Invalid texture-coordinate payload length");
        }
        const values = new Float32Array(size / 4);
        for (let n = 0; n < values.length; n++) values[n] = f32(28 + 4 * n);
        this.texCoordData = values;
        break;
      }
      case OP.vertexPointerData: {
        if (length < 28 || i32(8) !== 2 || u32(12) !== GL.FLOAT || i32(16) !== 0) {
          throw new Error("Unsupported vertex pointer format");
        }
        const size = u32(20);
        if (size > this.maxPacket || size % 8 || length !== 28 + size || u32(24 + size) !== size) {
          throw new Error("Invalid vertex payload length");
        }
        const values = new Float32Array(size / 4);
        for (let n = 0; n < values.length; n++) values[n] = f32(24 + 4 * n);
        this.vertexData = values;
        break;
      }
      case OP.drawArrays: {
        fixed(20);
        const first = i32(12), count = i32(16);
        if (u32(8) !== GL.TRIANGLES || !this.vertexArrayEnabled ||
            !this.vertexData || first < 0 || count < 0 ||
            (first + count) * 2 > this.vertexData.length) {
          throw new Error("Unsupported draw call");
        }
        gl.useProgram(this.program);
        gl.uniform4fv(this.colorUniform, this.color);
        const textured = this.texture2DEnabled && this.boundTexture !== 0;
        if (textured && (!this.texCoordArrayEnabled || !this.texCoordData ||
            (first + count) * 2 > this.texCoordData.length)) {
          throw new Error("Missing texture coordinates");
        }
        gl.uniform1i(this.texturedUniform, textured ? 1 : 0);
        gl.uniform1i(this.textureUniform, 0);
        if (textured) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, this.textures.get(this.boundTexture));
        }
        gl.bindVertexArray(this.vertexArray);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.vertexData, gl.STREAM_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        if (textured) {
          gl.bindBuffer(gl.ARRAY_BUFFER, this.texCoordBuffer);
          gl.bufferData(gl.ARRAY_BUFFER, this.texCoordData, gl.STREAM_DRAW);
          gl.enableVertexAttribArray(1);
          gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
        } else gl.disableVertexAttribArray(1);
        gl.drawArrays(gl.TRIANGLES, first, count);
        this.draws++;
        break;
      }
      case OP.flush:
        fixed(8);
        gl.flush();
        break;
      case OP.readPixels: {
        // AOSP's out pointer reserves its byte count in the request packet,
        // then sends the actual pixels as a separate raw reply.
        fixed(40);
        const x = i32(8), y = i32(12), width = i32(16), height = i32(20);
        if (width !== 1 || height !== 1 || u32(24) !== GL.RGBA ||
            u32(28) !== GL.UNSIGNED_BYTE || u32(32) !== 4) {
          throw new Error("Unsupported readback format");
        }
        const rgba = new Uint8Array(4);
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        this.onReply(rgba);
        this.readbacks++;
        break;
      }
      case OP.genFramebuffersOES: {
        fixed(20);
        if (i32(8) !== 1 || u32(12) !== 4) throw new Error("Unsupported framebuffer count");
        const id = this.nextFramebuffer++;
        this.framebuffers.set(id, gl.createFramebuffer());
        const reply = new Uint8Array(4);
        new DataView(reply.buffer).setUint32(0, id, true);
        this.onReply(reply);
        break;
      }
      case OP.bindFramebufferOES: {
        fixed(16);
        if (u32(8) !== GL.FRAMEBUFFER) throw new Error("Unsupported framebuffer target");
        const id = u32(12);
        if (id && !this.framebuffers.has(id)) throw new Error("Unknown framebuffer name");
        gl.bindFramebuffer(gl.FRAMEBUFFER, id ? this.framebuffers.get(id) : null);
        break;
      }
      case OP.framebufferTexture2DOES:
        fixed(28);
        if (u32(8) !== GL.FRAMEBUFFER || u32(12) !== GL.COLOR_ATTACHMENT0 ||
            u32(16) !== GL.TEXTURE_2D || !this.textures.has(u32(20)) || i32(24) !== 0) {
          throw new Error("Unsupported framebuffer attachment");
        }
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0,
                                gl.TEXTURE_2D, this.textures.get(u32(20)), 0);
        break;
      case OP.checkFramebufferStatusOES: {
        fixed(12);
        if (u32(8) !== GL.FRAMEBUFFER) throw new Error("Unsupported framebuffer target");
        const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
        const reply = new Uint8Array(4);
        new DataView(reply.buffer).setUint32(0, status, true);
        this.onReply(reply);
        break;
      }
      default:
        throw new Error("Unsupported KitKat GLESv1 opcode " + opcode);
      }
      this.commands++;
    }
  }

  const api = { GLES1WireRenderer, OP, GL };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLWire = api;
})(typeof window !== "undefined" ? window : globalThis);
