"use strict";

// Release objects owned by one HostConnection. renderControl color buffers are
// shared across streams and must be released by their own reference tracker.
(function(root) {
  function disposeSession(session) {
    if (!session || session.resourcesDisposed) return false;
    const gl = session.gl;
    if (!gl) throw new Error("Cannot dispose EmuGL session without WebGL2 context");
    session.resourcesDisposed = true;
    const gles2 = session.gles2;
    const collect = (set, value) => { if (value) set.add(value); };
    const fromMap = (set, map, pick = value => value) => {
      for (const value of map?.values?.() || []) collect(set, pick(value));
    };
    const programs = new Set(), shaders = new Set(), textures = new Set(),
          framebuffers = new Set(), renderbuffers = new Set(),
          buffers = new Set(), vaos = new Set();

    collect(programs, session.program);
    collect(programs, session.fixedProgram);
    collect(programs, session.flatProgram);
    fromMap(programs, gles2?.programs);
    fromMap(shaders, gles2?.shaders, value => value?.object);
    for (const program of programs) {
      for (const shader of gl.getAttachedShaders(program) || []) collect(shaders, shader);
    }
    fromMap(textures, session.textures);
    fromMap(textures, gles2?.textures);
    fromMap(framebuffers, session.framebuffers);
    fromMap(framebuffers, gles2?.framebuffers);
    fromMap(renderbuffers, session.renderbuffers);
    fromMap(renderbuffers, gles2?.renderbuffers);
    collect(buffers, session.buffer);
    collect(buffers, session.texCoordBuffer);
    collect(buffers, session.indexBuffer);
    for (const buffer of session.attributeBuffers || []) collect(buffers, buffer);
    collect(buffers, gles2?.indexBuffer);
    fromMap(buffers, gles2?.buffers);
    fromMap(buffers, gles2?.attributeBuffers);
    collect(vaos, session.vertexArray);
    collect(vaos, session.fixedVAO);
    collect(vaos, gles2?.vao);

    for (const value of shaders) gl.deleteShader(value);
    for (const value of programs) gl.deleteProgram(value);
    for (const value of textures) gl.deleteTexture(value);
    for (const value of framebuffers) gl.deleteFramebuffer(value);
    for (const value of renderbuffers) gl.deleteRenderbuffer(value);
    for (const value of buffers) gl.deleteBuffer(value);
    for (const value of vaos) gl.deleteVertexArray(value);
    for (const map of [session.textures, session.framebuffers, session.renderbuffers,
                       session.buffers, gles2?.textures, gles2?.textureTargets,
                       gles2?.framebuffers,
                       gles2?.renderbuffers, gles2?.renderbufferObjects,
                       gles2?.renderbufferPixels,
                       gles2?.shaders, gles2?.programs, gles2?.uniforms,
                       gles2?.attributeBuffers, gles2?.buffers]) map?.clear?.();
    session.pendingBuffer = null;
    session.pending = new Uint8Array(0);
    session.vertexData = session.texCoordData = null;
    session.vertexPointer = session.colorPointer = session.texCoordPointer = null;
    session.textureCropRects?.clear?.();
    session.textureSizes?.clear?.();
    return true;
  }

  const api = { disposeSession };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLResourceDisposal = api;
})(typeof window !== "undefined" ? window : globalThis);
