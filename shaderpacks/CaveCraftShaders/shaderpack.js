/* =========================================================
   CaveCraftShaders - default optional shader pack
   Directional sunlight, ambient lighting, voxel ray shadows.
   ========================================================= */
(function () {
  "use strict";
  if (!window.CaveCraftShaders) return;
  const vertexShader = `
    attribute vec3 aPosition;
    attribute vec2 aUV;
    attribute vec3 aColor;
    attribute vec3 aNormal;
    attribute float aShadow;
    uniform mat4 uProjection;
    uniform mat4 uView;
    varying vec2 vUV;
    varying vec3 vColor;
    varying vec3 vNormal;
    varying float vShadow;
    void main(void) {
      vUV = aUV;
      vColor = aColor;
      vNormal = aNormal;
      vShadow = aShadow;
      gl_Position = uProjection * uView * vec4(aPosition, 1.0);
    }
  `;
  const fragmentShader = `
    precision mediump float;
    uniform sampler2D uAtlas;
    uniform float uHighlightMode;
    uniform vec3 uSunDirection;
    uniform float uAmbientStrength;
    uniform float uShadowStrength;
    varying vec2 vUV;
    varying vec3 vColor;
    varying vec3 vNormal;
    varying float vShadow;
    void main(void) {
      if (uHighlightMode > 0.5) {
        gl_FragColor = vec4(vColor, 1.0);
      } else {
        vec4 texel = texture2D(uAtlas, vUV);
        vec3 n = normalize(vNormal);
        float diffuse = max(dot(n, normalize(uSunDirection)), 0.0);
        float lighting = uAmbientStrength + (1.0 - uAmbientStrength) * diffuse;
        float shadow = mix(1.0, uShadowStrength, clamp(vShadow, 0.0, 1.0));
        gl_FragColor = vec4(texel.rgb * vColor * lighting * shadow, texel.a);
      }
    }
  `;
  window.CaveCraftShaders.registerPack({
    id: "cavecraft-default-lighting",
    name: "CaveCraft Default Shadows",
    version: "1.0.0",
    description: "基本的な太陽光・環境光・ブロック形状による簡易シャドウ",
    vertexShader,
    fragmentShader,
    lighting: {
      sunDirection: [0.48, 0.82, 0.31],
      ambientStrength: 0.52,
      shadowStrength: 0.42
    }
  });
})();
