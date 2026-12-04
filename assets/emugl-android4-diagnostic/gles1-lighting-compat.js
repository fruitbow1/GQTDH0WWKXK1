"use strict";

// KitKat GLES1 lighting/normal-array decoder used by the live renderer.
// Only one simultaneously enabled light is modeled; unsupported spotlight
// and multi-light draws fail instead of producing false colors.
(function(root) {
  const OP = Object.freeze({ lightModelf: 1039, lightModelfv: 1040,
    lightf: 1041, lightfv: 1042, materialf: 1045,
    materialfv: 1046, normal3f: 1049,
    lightModelx: 1120, lightModelxv: 1121,
    lightx: 1122, lightxv: 1123,
    materialx: 1128, materialxv: 1129, normal3x: 1133,
    normalPointerOffset: 1170, normalPointerData: 1177,
    lightModelxOES: 1216, lightModelxvOES: 1217,
    lightxOES: 1218, lightxvOES: 1219,
    materialxOES: 1222, materialxvOES: 1223,
    normal3xOES: 1226 });
  const GL = Object.freeze({
    LIGHTING: 0x0b50, COLOR_MATERIAL: 0x0b57, NORMALIZE: 0x0ba1,
    LIGHT_MODEL_TWO_SIDE: 0x0b52, LIGHT_MODEL_AMBIENT: 0x0b53,
    LIGHT0: 0x4000, NORMAL_ARRAY: 0x8075,
    BYTE: 0x1400, SHORT: 0x1402, FIXED: 0x140c, FLOAT: 0x1406,
    AMBIENT: 0x1200, DIFFUSE: 0x1201, SPECULAR: 0x1202,
    POSITION: 0x1203, SPOT_DIRECTION: 0x1204, SPOT_CUTOFF: 0x1206,
    SPOT_EXPONENT: 0x1205,
    CONSTANT_ATTENUATION: 0x1207, LINEAR_ATTENUATION: 0x1208,
    QUADRATIC_ATTENUATION: 0x1209, EMISSION: 0x1600,
    SHININESS: 0x1601, AMBIENT_AND_DIFFUSE: 0x1602,
    FRONT: 0x0404, FRONT_AND_BACK: 0x0408,
  });
  const IDENTITY = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0,
    0, 0, 1, 0, 0, 0, 0, 1]);
  const COLOR = new Set([GL.AMBIENT, GL.DIFFUSE, GL.SPECULAR]);
  const LIGHT_SCALARS = new Map([[GL.SPOT_EXPONENT, 1], [GL.SPOT_CUTOFF, 1],
    [GL.CONSTANT_ATTENUATION, 1], [GL.LINEAR_ATTENUATION, 1],
    [GL.QUADRATIC_ATTENUATION, 1]]);

  function normalComponentBytes(type) {
    return type === GL.BYTE ? 1 : type === GL.SHORT ? 2 :
      type === GL.FIXED || type === GL.FLOAT ? 4 : 0;
  }
  function normalDecode(type) {
    if (type === GL.BYTE) return [2 / 255, 1 / 255];
    if (type === GL.SHORT) return [2 / 65535, 1 / 65535];
    // GL_FIXED is repacked as float before WebGL vertexAttribPointer.
    return [1, 0];
  }

  function transform4(matrix, vector) {
    if (!matrix || matrix.length !== 16 || vector.length !== 4 ||
        !Array.from(matrix).every(Number.isFinite)) {
      throw new Error("Invalid GLES1 modelview matrix");
    }
    return [0, 1, 2, 3].map(row =>
      matrix[row] * vector[0] + matrix[4 + row] * vector[1] +
      matrix[8 + row] * vector[2] + matrix[12 + row] * vector[3]);
  }
  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function dot(a, b) { return a.reduce((sum, n, i) => sum + n * b[i], 0); }
  function normalize(a) {
    const size = Math.hypot(...a);
    return size ? a.map(n => n / size) : [0, 0, 0];
  }
  function eyeNormal(matrix, normal) {
    const a = [matrix[0], matrix[1], matrix[2]];
    const b = [matrix[4], matrix[5], matrix[6]];
    const c = [matrix[8], matrix[9], matrix[10]];
    const x = cross(b, c), y = cross(c, a), z = cross(a, b);
    const determinant = dot(a, x);
    if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) {
      throw new Error("Singular GLES1 normal matrix");
    }
    return [0, 1, 2].map(i =>
      (x[i] * normal[0] + y[i] * normal[1] + z[i] * normal[2]) / determinant);
  }
  function normalMatrix3(matrix) {
    const x = eyeNormal(matrix, [1, 0, 0]);
    const y = eyeNormal(matrix, [0, 1, 0]);
    const z = eyeNormal(matrix, [0, 0, 1]);
    return Float32Array.from([...x, ...y, ...z]);
  }
  function clamp(n) { return Math.min(1, Math.max(0, n)); }

  // Attribute 3 is the packed GL_NORMAL_ARRAY or the current constant normal.
  // Attribute 4 is the second texture unit's coordinate array.
  const VERTEX_SHADER_SOURCE = `#version 300 es
layout(location=0) in vec4 aPosition;
layout(location=1) in vec4 aColor;
layout(location=2) in vec2 aTexCoord;
layout(location=3) in vec3 aNormal;
layout(location=4) in vec2 aTexCoord1;
uniform mat4 uMVP;
uniform mat4 uModelView;
uniform bool uFogEnabled;
uniform mat4 uTextureMatrix;
uniform mat4 uTextureMatrix1;
uniform mat3 uNormalMatrix;
uniform vec2 uNormalDecode;
uniform bool uLightingEnabled;
uniform bool uTwoSideLighting;
uniform bool uColorMaterial;
uniform bool uNormalizeNormal;
uniform bool uLightEnabled;
uniform vec4 uGlobalAmbient;
uniform vec4 uMaterialAmbient;
uniform vec4 uMaterialDiffuse;
uniform vec4 uMaterialSpecular;
uniform vec4 uMaterialEmission;
uniform float uMaterialShininess;
uniform vec4 uLightPosition;
uniform vec4 uLightAmbient;
uniform vec4 uLightDiffuse;
uniform vec4 uLightSpecular;
uniform vec3 uLightAttenuation;
out vec4 vColor;
out vec4 vBackColor;
out vec2 vTexCoord;
out vec2 vTexCoord1;
out float vFogDistance;
void main() {
  gl_Position = uMVP * aPosition;
  vTexCoord = (uTextureMatrix * vec4(aTexCoord, 0., 1.)).xy;
  vTexCoord1 = (uTextureMatrix1 * vec4(aTexCoord1, 0., 1.)).xy;
  vec4 eye = vec4(0.0);
  if (uLightingEnabled || uFogEnabled) eye = uModelView * aPosition;
  // GLES 1.1 permits absolute eye-space z as the fog distance approximation.
  vFogDistance = abs(eye.z);
  if (!uLightingEnabled) { vColor = aColor; vBackColor = aColor; return; }
  vec4 ambient = uColorMaterial ? aColor : uMaterialAmbient;
  vec4 diffuse = uColorMaterial ? aColor : uMaterialDiffuse;
  vec3 rgb = uMaterialEmission.rgb + ambient.rgb * uGlobalAmbient.rgb;
  vec3 rgbBack = rgb;
  // Integer normal arrays follow GLES 1.1 Table 2.7, which gives signed
  // byte/short a half-step bias. WebGL's normalized attribute conversion
  // differs at zero, so keep the raw integer attribute and decode here.
  vec3 normal = uNormalMatrix *
    (aNormal * uNormalDecode.x + vec3(uNormalDecode.y));
  if (uNormalizeNormal && length(normal) > 0.) normal = normalize(normal);
  if (uLightEnabled) {
    bool point = uLightPosition.w != 0.;
    vec3 delta = point ? uLightPosition.xyz / uLightPosition.w - eye.xyz / eye.w
                       : uLightPosition.xyz;
    float distance = point ? length(delta) : 0.;
    vec3 lightDir = length(delta) > 0. ? normalize(delta) : vec3(0.);
    float attenuation = point ? 1. / (uLightAttenuation.x +
      uLightAttenuation.y * distance +
      uLightAttenuation.z * distance * distance) : 1.;
    float lambert = max(dot(normal, lightDir), 0.);
    vec3 halfDir = lightDir + vec3(0., 0., 1.);
    halfDir = length(halfDir) > 0. ? normalize(halfDir) : vec3(0.);
    float specular = lambert > 0. ?
      pow(max(dot(normal, halfDir), 0.), uMaterialShininess) : 0.;
    vec3 ambientLight = attenuation * ambient.rgb * uLightAmbient.rgb;
    rgb += ambientLight + attenuation * (
      lambert * diffuse.rgb * uLightDiffuse.rgb +
      specular * uMaterialSpecular.rgb * uLightSpecular.rgb);
    if (uTwoSideLighting) {
      float backLambert = max(dot(-normal, lightDir), 0.);
      float backSpecular = backLambert > 0. ?
        pow(max(dot(-normal, halfDir), 0.), uMaterialShininess) : 0.;
      rgbBack += ambientLight + attenuation * (
        backLambert * diffuse.rgb * uLightDiffuse.rgb +
        backSpecular * uMaterialSpecular.rgb * uLightSpecular.rgb);
    }
  }
  vColor = vec4(clamp(rgb, 0., 1.), clamp(diffuse.a, 0., 1.));
  vBackColor = uTwoSideLighting ?
    vec4(clamp(rgbBack, 0., 1.), clamp(diffuse.a, 0., 1.)) : vColor;
}`;

  const UNIFORM_NAMES = Object.freeze([
    "uModelView", "uNormalMatrix", "uNormalDecode", "uLightingEnabled", "uTwoSideLighting", "uColorMaterial",
    "uNormalizeNormal", "uLightEnabled", "uGlobalAmbient",
    "uMaterialAmbient", "uMaterialDiffuse", "uMaterialSpecular",
    "uMaterialEmission", "uMaterialShininess", "uLightPosition",
    "uLightAmbient", "uLightDiffuse", "uLightSpecular", "uLightAttenuation",
  ]);

  class LightingState {
    constructor({ maxPacket = 4 * 1024 * 1024 } = {}) {
      if (!Number.isSafeInteger(maxPacket) || maxPacket < 24 || maxPacket > 4 * 1024 * 1024) {
        throw new RangeError("Invalid GLES1 lighting packet limit");
      }
      this.maxPacket = maxPacket;
      this.enabled = false;
      this.twoSide = false;
      this.colorMaterial = false;
      this.normalizeNormals = false;
      this.normalArrayEnabled = false;
      this.normalPointer = null;
      this.currentNormal = [0, 0, 1];
      this.globalAmbient = [0.2, 0.2, 0.2, 1];
      this.material = {
        ambient: [0.2, 0.2, 0.2, 1], diffuse: [0.8, 0.8, 0.8, 1],
        specular: [0, 0, 0, 1], emission: [0, 0, 0, 1], shininess: 0,
      };
      this.lights = Array.from({ length: 8 }, (_, index) => ({
        enabled: false, ambient: [0, 0, 0, 1],
        diffuse: index ? [0, 0, 0, 1] : [1, 1, 1, 1],
        specular: index ? [0, 0, 0, 1] : [1, 1, 1, 1],
        position: [0, 0, 1, 0], attenuation: [1, 0, 0],
      }));
    }

    setCapability(capability, enabled) {
      if (capability === GL.LIGHTING) this.enabled = !!enabled;
      else if (capability === GL.COLOR_MATERIAL) this.colorMaterial = !!enabled;
      else if (capability === GL.NORMALIZE) this.normalizeNormals = !!enabled;
      else if (capability >= GL.LIGHT0 && capability < GL.LIGHT0 + 8) {
        this.lights[capability - GL.LIGHT0].enabled = !!enabled;
      } else return false;
      return true;
    }

    setClientState(capability, enabled) {
      if (capability !== GL.NORMAL_ARRAY) return false;
      this.normalArrayEnabled = !!enabled;
      return true;
    }

    executePacket(opcode, view, length, { modelview = IDENTITY,
        boundArrayBuffer = 0 } = {}) {
      if (!Object.values(OP).includes(opcode)) return false;
      if (!(view instanceof DataView) || !Number.isSafeInteger(length) ||
          length < 16 || length > this.maxPacket || length > view.byteLength ||
          view.getUint32(0, true) !== opcode || view.getUint32(4, true) !== length) {
        throw new Error("Malformed GLES1 lighting packet header");
      }
      const u32 = at => view.getUint32(at, true);
      const i32 = at => view.getInt32(at, true);
      if (opcode === OP.lightModelf || opcode === OP.lightModelfv ||
          opcode === OP.lightModelx || opcode === OP.lightModelxv ||
          opcode === OP.lightModelxOES || opcode === OP.lightModelxvOES) {
        const pname = u32(8);
        const isVector = opcode === OP.lightModelfv ||
          opcode === OP.lightModelxv || opcode === OP.lightModelxvOES;
        const isFixed = opcode !== OP.lightModelf && opcode !== OP.lightModelfv;
        const count = pname === GL.LIGHT_MODEL_TWO_SIDE ? 1 :
          pname === GL.LIGHT_MODEL_AMBIENT ? 4 : 0;
        if (!count || (isVector ?
            length !== 16 + count * 4 || u32(12) !== count * 4 :
            length !== 16 || count !== 1)) {
          throw new Error("Invalid GLES1 light model packet");
        }
        const values = Array.from({ length: isVector ? count : 1 }, (_, index) => {
          const offset = (isVector ? 16 : 12) + index * 4;
          return isFixed ? i32(offset) / 65536 : view.getFloat32(offset, true);
        });
        if (!values.every(Number.isFinite)) {
          throw new Error("Non-finite GLES1 light model value");
        }
        if (pname === GL.LIGHT_MODEL_TWO_SIDE) this.twoSide = values[0] !== 0;
        else this.globalAmbient = values;
        return true;
      }
      if (opcode === OP.normal3f || opcode === OP.normal3x ||
          opcode === OP.normal3xOES) {
        if (length !== 20) throw new Error("Invalid GLES1 normal packet");
        const isFixed = opcode !== OP.normal3f;
        const values = [8, 12, 16].map(offset =>
          isFixed ? i32(offset) / 65536 : view.getFloat32(offset, true));
        if (!values.every(Number.isFinite)) {
          throw new Error("Non-finite GLES1 current normal");
        }
        this.currentNormal = values;
        return true;
      }
      if (opcode === OP.normalPointerOffset) {
        if (length !== 20) {
          throw new Error("Invalid GLES1 normal VBO pointer length=" + length);
        }
        const dataType = u32(8);
        if (!normalComponentBytes(dataType) || i32(12) < 0 ||
            !Number.isSafeInteger(boundArrayBuffer) || boundArrayBuffer <= 0) {
          throw new Error("Invalid GLES1 normal VBO pointer type=0x" +
            dataType.toString(16) + " stride=" + i32(12) +
            " offset=" + u32(16) + " bound=" + boundArrayBuffer);
        }
        this.normalPointer = { size: 3, dataType,
          stride: i32(12), offset: u32(16), bufferName: boundArrayBuffer };
        return true;
      }
      if (opcode === OP.normalPointerData) {
        if (length < 24) throw new Error("Invalid packed GLES1 normal pointer");
        const size = u32(16);
        const dataType = u32(8), componentBytes = normalComponentBytes(dataType);
        if (!componentBytes || i32(12) < 0 || size > this.maxPacket - 24 ||
            size % (3 * componentBytes) || length !== 24 + size ||
            u32(20 + size) !== size) {
          throw new Error("Invalid packed GLES1 normal pointer");
        }
        // AOSP glUtilsPackPointerData has already removed the source stride.
        this.normalPointer = { size: 3, dataType, stride: 0,
          bytes: new Uint8Array(view.buffer, view.byteOffset + 20, size).slice(),
          offset: 0, bufferName: 0 };
        return true;
      }
      const target = u32(8), pname = u32(12);
      const scalar = opcode === OP.lightf || opcode === OP.lightx ||
        opcode === OP.lightxOES || opcode === OP.materialf ||
        opcode === OP.materialx || opcode === OP.materialxOES;
      const isFixed = [OP.lightx, OP.lightxv, OP.lightxOES,
        OP.lightxvOES, OP.materialx, OP.materialxv,
        OP.materialxOES, OP.materialxvOES].includes(opcode);
      const count = COLOR.has(pname) || pname === GL.POSITION ||
        pname === GL.EMISSION || pname === GL.AMBIENT_AND_DIFFUSE ? 4 :
        pname === GL.SPOT_DIRECTION ? 3 :
        pname === GL.SHININESS || LIGHT_SCALARS.has(pname) ? 1 : 0;
      if (!count || (scalar ? length !== 20 || count !== 1 :
          length !== 20 + count * 4 || u32(16) !== count * 4)) {
        throw new Error("Invalid GLES1 light/material vector size");
      }
      const values = Array.from({ length: count }, (_, i) => {
        const offset = (scalar ? 16 : 20) + i * 4;
        return isFixed ? i32(offset) / 65536 : view.getFloat32(offset, true);
      });
      if (!values.every(Number.isFinite)) throw new Error("Non-finite GLES1 light/material value");
      if ([OP.lightf, OP.lightfv, OP.lightx, OP.lightxv,
        OP.lightxOES, OP.lightxvOES].includes(opcode)) {
        if (target < GL.LIGHT0 || target >= GL.LIGHT0 + 8 ||
            ![GL.AMBIENT, GL.DIFFUSE, GL.SPECULAR, GL.POSITION,
              GL.SPOT_DIRECTION, ...LIGHT_SCALARS.keys()].includes(pname)) {
          throw new Error("Unsupported GLES1 light property");
        }
        const light = this.lights[target - GL.LIGHT0];
        if (pname === GL.POSITION) light.position = transform4(modelview, values);
        else if (COLOR.has(pname)) light[
          pname === GL.AMBIENT ? "ambient" : pname === GL.DIFFUSE ? "diffuse" : "specular"] = values;
        else if (pname === GL.SPOT_CUTOFF) {
          if (values[0] !== 180) throw new Error("GLES1 spotlights need shader support");
        } else if (pname === GL.SPOT_EXPONENT) {
          if (values[0] !== 0) throw new Error("GLES1 spotlights need shader support");
        } else if (pname === GL.SPOT_DIRECTION) {
          throw new Error("GLES1 spot direction needs shader support");
        } else {
          const component = pname === GL.CONSTANT_ATTENUATION ? 0 :
            pname === GL.LINEAR_ATTENUATION ? 1 : 2;
          if (values[0] < 0) throw new Error("Negative GLES1 light attenuation");
          light.attenuation[component] = values[0];
        }
        return true;
      }
      if (![GL.FRONT, GL.FRONT_AND_BACK].includes(target) ||
          ![GL.AMBIENT, GL.DIFFUSE, GL.SPECULAR, GL.EMISSION,
            GL.SHININESS, GL.AMBIENT_AND_DIFFUSE].includes(pname)) {
        throw new Error("Unsupported GLES1 material property");
      }
      if (pname === GL.SHININESS) {
        if (values[0] < 0 || values[0] > 128) throw new Error("Invalid GLES1 shininess");
        this.material.shininess = values[0];
      } else if (pname === GL.AMBIENT_AND_DIFFUSE) {
        this.material.ambient = values.slice();
        this.material.diffuse = values.slice();
      } else {
        this.material[pname === GL.AMBIENT ? "ambient" :
          pname === GL.DIFFUSE ? "diffuse" :
            pname === GL.SPECULAR ? "specular" : "emission"] = values;
      }
      return true;
    }

    // Reference for the live GPU vertex shader. Inputs are object-space
    // position/normal; light positions were captured in eye space when set.
    shadeVertex({ position, normal, vertexColor = [1, 1, 1, 1],
        modelview = IDENTITY }) {
      if (!this.enabled) return Array.from(vertexColor);
      if (!position || position.length < 3 || !vertexColor || vertexColor.length !== 4 ||
          !Array.from(position).every(Number.isFinite) ||
          !Array.from(vertexColor).every(Number.isFinite)) {
        throw new Error("Invalid GLES1 lighting vertex");
      }
      const active = this.lights.filter(light => light.enabled);
      if (active.length > 1) throw new Error("Multiple GLES1 lights need shader support");
      const sourceNormal = this.normalArrayEnabled ? normal : this.currentNormal;
      if (!sourceNormal || sourceNormal.length !== 3 ||
          !Array.from(sourceNormal).every(Number.isFinite)) {
        throw new Error("Missing GLES1 normal array data");
      }
      const transformed = eyeNormal(modelview, sourceNormal);
      const n = this.normalizeNormals ? normalize(transformed) : transformed;
      const eye = transform4(modelview, [position[0], position[1], position[2],
        position.length >= 4 ? position[3] : 1]);
      const ambient = this.colorMaterial ? vertexColor : this.material.ambient;
      const diffuse = this.colorMaterial ? vertexColor : this.material.diffuse;
      const rgb = [0, 1, 2].map(i => this.material.emission[i] +
        ambient[i] * this.globalAmbient[i]);
      for (const light of active) {
        const point = light.position[3] !== 0;
        const delta = point ? [0, 1, 2].map(i =>
          light.position[i] / light.position[3] - eye[i] / eye[3])
          : light.position.slice(0, 3);
        const distance = point ? Math.hypot(...delta) : 0;
        const l = normalize(delta);
        const attenuation = point ? 1 / (light.attenuation[0] +
          light.attenuation[1] * distance +
          light.attenuation[2] * distance * distance) : 1;
        if (!Number.isFinite(attenuation)) throw new Error("Invalid light attenuation");
        const lambert = Math.max(0, dot(n, l));
        const half = normalize([l[0], l[1], l[2] + 1]);
        const specular = lambert > 0 ?
          Math.pow(Math.max(0, dot(n, half)), this.material.shininess) : 0;
        for (let i = 0; i < 3; i++) rgb[i] += attenuation * (
          ambient[i] * light.ambient[i] +
          lambert * diffuse[i] * light.diffuse[i] +
          specular * this.material.specular[i] * light.specular[i]);
      }
      return [...rgb.map(clamp), clamp(diffuse[3])];
    }

    uniformValues(modelview = IDENTITY) {
      const active = this.lights.filter(light => light.enabled);
      if (active.length > 1) throw new Error("Multiple GLES1 lights need shader support");
      const light = active[0] || this.lights[0];
      return {
        uModelView: Float32Array.from(modelview),
        uNormalMatrix: normalMatrix3(modelview),
        uNormalDecode: Float32Array.from(normalDecode(this.normalArrayEnabled &&
          this.normalPointer ? this.normalPointer.dataType : GL.FLOAT)),
        uLightingEnabled: this.enabled ? 1 : 0,
        uTwoSideLighting: this.twoSide ? 1 : 0,
        uColorMaterial: this.colorMaterial ? 1 : 0,
        uNormalizeNormal: this.normalizeNormals ? 1 : 0,
        uLightEnabled: active.length ? 1 : 0,
        uGlobalAmbient: Float32Array.from(this.globalAmbient),
        uMaterialAmbient: Float32Array.from(this.material.ambient),
        uMaterialDiffuse: Float32Array.from(this.material.diffuse),
        uMaterialSpecular: Float32Array.from(this.material.specular),
        uMaterialEmission: Float32Array.from(this.material.emission),
        uMaterialShininess: this.material.shininess,
        uLightPosition: Float32Array.from(light.position),
        uLightAmbient: Float32Array.from(light.ambient),
        uLightDiffuse: Float32Array.from(light.diffuse),
        uLightSpecular: Float32Array.from(light.specular),
        uLightAttenuation: Float32Array.from(light.attenuation),
      };
    }

    static uniformLocations(gl, program) {
      return Object.fromEntries(UNIFORM_NAMES.map(name =>
        [name, gl.getUniformLocation(program, name)]));
    }

    uploadUniforms(gl, locations, modelview = IDENTITY) {
      const values = this.uniformValues(modelview);
      gl.uniformMatrix4fv(locations.uModelView, false, values.uModelView);
      gl.uniformMatrix3fv(locations.uNormalMatrix, false, values.uNormalMatrix);
      gl.uniform2fv(locations.uNormalDecode, values.uNormalDecode);
      for (const name of ["uLightingEnabled", "uTwoSideLighting", "uColorMaterial",
        "uNormalizeNormal", "uLightEnabled"]) {
        gl.uniform1i(locations[name], values[name]);
      }
      for (const name of ["uGlobalAmbient", "uMaterialAmbient",
        "uMaterialDiffuse", "uMaterialSpecular", "uMaterialEmission",
        "uLightPosition", "uLightAmbient", "uLightDiffuse", "uLightSpecular"]) {
        gl.uniform4fv(locations[name], values[name]);
      }
      gl.uniform1f(locations.uMaterialShininess, values.uMaterialShininess);
      gl.uniform3fv(locations.uLightAttenuation, values.uLightAttenuation);
    }
  }

  const api = { OP, GL, IDENTITY, LightingState, normalComponentBytes,
    normalDecode, transform4, eyeNormal,
    normalMatrix3, VERTEX_SHADER_SOURCE, UNIFORM_NAMES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.EmuGLGLES1Lighting = api;
})(typeof window !== "undefined" ? window : globalThis);
