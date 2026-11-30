CaveCraftShaders シェーダーパック開発ガイド
==========================================

【配置】
シェーダーパックごとにフォルダーを作り、manifest.jsonとshaderpack.jsを置きます。
MキーでMODメニューを開き、「shaderpacksフォルダーを選択」からプロジェクト直下のshaderpacksフォルダーを選択します。

shaderpacks/
└── MyShader/
    ├── manifest.json
    └── shaderpack.js

【manifest.json】
{
  "id": "my-shader",
  "name": "My Shader",
  "version": "1.0.0",
  "description": "My CaveCraft shader",
  "entrypoint": "shaderpack.js",
  "api": "CaveCraftShaders"
}

【shaderpack.js】
CaveCraftShaders.registerPack({
  id: "my-shader",
  name: "My Shader",
  version: "1.0.0",
  description: "Custom lighting",
  vertexShader: "... GLSL vertex shader ...",
  fragmentShader: "... GLSL fragment shader ...",
  lighting: {
    sunDirection: [0.48, 0.82, 0.31],
    ambientStrength: 0.52,
    shadowStrength: 0.42
  }
});

【描画インターフェース】
WebGL 1.0のGLSLを使用します。頂点シェーダーは以下の属性・uniformを受け取ります。
- attribute vec3 aPosition
- attribute vec2 aUV
- attribute vec3 aColor
- attribute vec3 aNormal
- attribute float aShadow
- uniform mat4 uProjection
- uniform mat4 uView

フラグメントシェーダーで利用するuniform:
- uniform sampler2D uAtlas
- uniform float uHighlightMode
- uniform vec3 uSunDirection
- uniform float uAmbientStrength
- uniform float uShadowStrength

頂点シェーダーからフラグメントシェーダーへvUV、vColor、vNormal、vShadowをvaryingで渡してください。
uHighlightModeが1.0のときはターゲットブロックのハイライト描画です。

lightingは省略可能です。sunDirectionは光の方向、ambientStrengthは環境光（0～1）、shadowStrengthは影の明るさ（0～1）です。
標準パックは方向光・環境光・ブロックからの簡易的な遮蔽判定のみを実装し、高度なリアルタイムシャドウマップは使用しません。

【切り替え】
Mメニュー右側のCaveCraftShadersから使用するパックを選択します。「なし」を選択するとライティング／影の効果を停止します。
シェーダーパックはゲームと同じWebGLコンテキストで動作します。信頼できるコードだけを読み込んでください。
