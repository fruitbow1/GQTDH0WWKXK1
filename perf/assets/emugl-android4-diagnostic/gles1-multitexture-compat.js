"use strict";

// Two GLES1 texture units on WebGL2. The server active unit controls texture
// binding, enable, environment and matrix; the client active unit controls
// texture-coordinate arrays. More units remain deliberately unadvertised.
(function(root) {
  const GL = Object.freeze({
    TEXTURE0: 0x84c0, TEXTURE1: 0x84c1, TEXTURE: 0x1702,
    MODULATE: 0x2100, COMBINE: 0x8570,
    CONSTANT: 0x8576, PREVIOUS: 0x8578,
    SRC_COLOR: 0x0300, SRC_ALPHA: 0x0302,
  });
  const MAX_UNITS = 2;
  function identity() {
    return Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0,
                              0, 0, 1, 0, 0, 0, 0, 1]);
  }
  function defaultCombine() {
    // Five ivec4 uniforms per unit: modes/scales, RGB sources, alpha sources,
    // RGB operands, alpha operands. Defaults are from GLES 1.1 section 3.7.12.
    return Int32Array.from([
      GL.MODULATE, GL.MODULATE, 1, 1,
      GL.TEXTURE, GL.PREVIOUS, GL.CONSTANT, 0,
      GL.TEXTURE, GL.PREVIOUS, GL.CONSTANT, 0,
      GL.SRC_COLOR, GL.SRC_COLOR, GL.SRC_ALPHA, 0,
      GL.SRC_ALPHA, GL.SRC_ALPHA, GL.SRC_ALPHA, 0,
    ]);
  }
  function index(token) {
    const unit = token - GL.TEXTURE0;
    if (!Number.isInteger(unit) || unit < 0 || unit >= MAX_UNITS) {
      throw new Error("Unsupported GLES1 texture unit 0x" + Number(token).toString(16));
    }
    return unit;
  }
  class MultiTextureState {
    constructor(gl) {
      const available = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS);
      if (!Number.isInteger(available) || available < MAX_UNITS) {
        throw new Error("WebGL2 requires two texture image units for GLES1");
      }
      this.units = Array.from({ length: MAX_UNITS }, () => ({
        boundTexture: 0, enabled2D: false, coordEnabled: false,
        coordPointer: null, env: GL.MODULATE,
        combine: defaultCombine(),
        matrix: identity(), matrixStack: [],
      }));
      this.active = 0;
      this.client = 0;
    }
    get server() { return this.units[this.active]; }
    get clientState() { return this.units[this.client]; }
    setActive(renderer, token) {
      const next = index(token);
      if (next === this.active) {
        renderer.gl.activeTexture(token);
        return;
      }
      const current = this.units[this.active];
      current.matrix = renderer.matrices.get(GL.TEXTURE);
      current.matrixStack = renderer.matrixStacks?.get(GL.TEXTURE) || [];
      this.active = next;
      const selected = this.units[next];
      renderer.matrices.set(GL.TEXTURE, selected.matrix);
      if (renderer.matrixStacks) renderer.matrixStacks.set(GL.TEXTURE, selected.matrixStack);
      renderer.gl.activeTexture(token);
    }
    setClient(token) { this.client = index(token); }
    textureMatrix(renderer, unit) {
      return unit === this.active ? renderer.matrices.get(GL.TEXTURE) :
        this.units[unit].matrix;
    }
    detachDeletedTexture(renderer, name) {
      if (!name) return;
      const gl = renderer.gl;
      for (let unit = 0; unit < MAX_UNITS; unit++) {
        const state = this.units[unit];
        if (state.boundTexture !== name) continue;
        state.boundTexture = 0;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      gl.activeTexture(gl.TEXTURE0 + this.active);
    }
  }
  const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;
in vec4 vColor;
in vec4 vBackColor;
in vec2 vTexCoord;
in vec2 vTexCoord1;
in float vFogDistance;
uniform bool uTextured;
uniform bool uTextured1;
uniform bool uReplace;
uniform bool uReplace1;
uniform int uEnvMode;
uniform int uEnvMode1;
uniform ivec4 uCombine0[5];
uniform ivec4 uCombine1[5];
uniform sampler2D uTexture;
uniform sampler2D uTexture1;
uniform bool uFogEnabled;
uniform int uFogMode;
uniform float uFogDensity;
uniform float uFogStart;
uniform float uFogEnd;
uniform vec4 uFogColor;
uniform bool uAlphaTestEnabled;
uniform int uAlphaFunc;
uniform float uAlphaRef;
out vec4 fragColor;
vec4 combineSource(int source, vec4 previous, vec4 texel, vec4 primary) {
  if (source == 5890) return texel;         // GL_TEXTURE
  if (source == 34167) return primary;      // GL_PRIMARY_COLOR
  if (source == 34168) return previous;     // GL_PREVIOUS
  return vec4(0.0);                        // GL_CONSTANT default color
}
vec3 rgbArg(int source, int operand, vec4 previous, vec4 texel, vec4 primary) {
  vec4 value = combineSource(source, previous, texel, primary);
  if (operand == 769) return vec3(1.0) - value.rgb;
  if (operand == 770) return vec3(value.a);
  if (operand == 771) return vec3(1.0 - value.a);
  return value.rgb;                        // GL_SRC_COLOR
}
float alphaArg(int source, int operand, vec4 previous, vec4 texel, vec4 primary) {
  float value = combineSource(source, previous, texel, primary).a;
  return operand == 771 ? 1.0 - value : value;
}
vec4 applyTextureEnv(vec4 color, vec4 texel, vec4 primary,
                     bool replaceMode, int mode, ivec4 config,
                     ivec4 rgbSource, ivec4 alphaSource,
                     ivec4 rgbOperand, ivec4 alphaOperand) {
  if (replaceMode) return texel;
  if (mode == 34160) { // GL_COMBINE
    vec3 a0 = rgbArg(rgbSource.x, rgbOperand.x, color, texel, primary);
    vec3 a1 = rgbArg(rgbSource.y, rgbOperand.y, color, texel, primary);
    vec3 a2 = rgbArg(rgbSource.z, rgbOperand.z, color, texel, primary);
    vec3 rgb = a0 * a1;
    if (config.x == 7681) rgb = a0;                     // REPLACE
    else if (config.x == 260) rgb = a0 + a1;            // ADD
    else if (config.x == 34164) rgb = a0 + a1 - 0.5;    // ADD_SIGNED
    else if (config.x == 34165) rgb = a0 * a2 + a1 * (1.0 - a2);
    else if (config.x == 34023) rgb = a0 - a1;          // SUBTRACT
    else if (config.x == 34478 || config.x == 34479) {
      rgb = vec3(4.0 * dot(a0 - 0.5, a1 - 0.5));       // DOT3
    }
    float b0 = alphaArg(alphaSource.x, alphaOperand.x, color, texel, primary);
    float b1 = alphaArg(alphaSource.y, alphaOperand.y, color, texel, primary);
    float b2 = alphaArg(alphaSource.z, alphaOperand.z, color, texel, primary);
    float alpha = b0 * b1;
    if (config.y == 7681) alpha = b0;
    else if (config.y == 260) alpha = b0 + b1;
    else if (config.y == 34164) alpha = b0 + b1 - 0.5;
    else if (config.y == 34165) alpha = b0 * b2 + b1 * (1.0 - b2);
    else if (config.y == 34023) alpha = b0 - b1;
    rgb = clamp(rgb * float(config.z), 0.0, 1.0);
    alpha = config.x == 34479 ? rgb.r :
      clamp(alpha * float(config.w), 0.0, 1.0);
    return vec4(rgb, alpha);
  }
  if (mode == 8449) { // GL_DECAL
    return vec4(mix(color.rgb, texel.rgb, texel.a), color.a);
  }
  if (mode == 3042) { // GL_BLEND; default GL_TEXTURE_ENV_COLOR is zero
    return vec4(color.rgb * (vec3(1.0) - texel.rgb), color.a * texel.a);
  }
  if (mode == 260) { // GL_ADD
    return vec4(min(color.rgb + texel.rgb, vec3(1.0)), color.a * texel.a);
  }
  return color * texel; // GL_MODULATE
}
void main() {
  vec4 primaryColor = gl_FrontFacing ? vColor : vBackColor;
  vec4 color = primaryColor;
  if (uTextured) {
    vec4 sampleColor = texture(uTexture, vTexCoord);
    color = applyTextureEnv(color, sampleColor, primaryColor, uReplace, uEnvMode,
      uCombine0[0], uCombine0[1], uCombine0[2], uCombine0[3], uCombine0[4]);
  }
  if (uTextured1) {
    vec4 sampleColor = texture(uTexture1, vTexCoord1);
    color = applyTextureEnv(color, sampleColor, primaryColor, uReplace1, uEnvMode1,
      uCombine1[0], uCombine1[1], uCombine1[2], uCombine1[3], uCombine1[4]);
  }
  // Fog is applied after texture environment and changes RGB, not alpha.
  if (uFogEnabled) {
    float factor;
    float scaled = uFogDensity * vFogDistance;
    if (uFogMode == 2048) factor = exp(-scaled);             // GL_EXP
    else if (uFogMode == 2049) factor = exp(-scaled * scaled); // GL_EXP2
    else factor = uFogEnd == uFogStart ?
      (vFogDistance <= uFogStart ? 1.0 : 0.0) :
      (uFogEnd - vFogDistance) / (uFogEnd - uFogStart);       // GL_LINEAR
    color.rgb = mix(uFogColor.rgb, color.rgb, clamp(factor, 0.0, 1.0));
  }
  // GLES1 tests the fragment alpha after texture environment processing.
  // The Android guest's RGBA8 surface compares rounded 8-bit values.
  if (uAlphaTestEnabled) {
    float alpha = floor(clamp(color.a, 0.0, 1.0) * 255.0 + 0.5);
    float reference = floor(uAlphaRef * 255.0 + 0.5);
    bool pass = uAlphaFunc == 519 ||                       // GL_ALWAYS
      (uAlphaFunc == 513 && alpha < reference) ||          // GL_LESS
      (uAlphaFunc == 514 && alpha == reference) ||         // GL_EQUAL
      (uAlphaFunc == 515 && alpha <= reference) ||         // GL_LEQUAL
      (uAlphaFunc == 516 && alpha > reference) ||          // GL_GREATER
      (uAlphaFunc == 517 && alpha != reference) ||         // GL_NOTEQUAL
      (uAlphaFunc == 518 && alpha >= reference);           // GL_GEQUAL
    if (!pass) discard;                                   // GL_NEVER also fails
  }
  fragColor = color;
}`;
  const api = { GL, MAX_UNITS, MultiTextureState, FRAGMENT_SHADER_SOURCE,
    defaultCombine, index };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLGLES1MultiTexture = api;
})(typeof window !== "undefined" ? window : globalThis);
