/* CaveCraft-HTML5 V2 configuration */
(function () {
  "use strict";
  const textureNames = [
    "grass_top", "grass_side", "dirt", "stone", "sand",
    "planks", "log_side", "log_end", "leaves", "water", "test"
  ];
  const textureIndex = Object.create(null);
  textureNames.forEach((name, i) => { textureIndex[name] = i; });

  const shade = {
    east: [0.82, 0.82, 0.82], west: [0.76, 0.76, 0.76],
    top: [1, 1, 1], bottom: [0.62, 0.62, 0.62],
    south: [0.90, 0.90, 0.90], north: [0.74, 0.74, 0.74]
  };
  const same = name => [name, name, name, name, name, name];

  window.CaveGameConfig = Object.freeze({
    TARGET_FPS: 30,
    PHYSICS_HZ: 60,
    CHUNK_SIZE: 16,
    WORLD_CHUNKS: 512,
    WORLD_MIN_CHUNK: -256,
    WORLD_MAX_CHUNK: 255,
    WORLD_MIN_X: -4096,
    WORLD_MAX_X: 4095,
    WORLD_MIN_Z: -4096,
    WORLD_MAX_Z: 4095,
    WORLD_MIN_Y: -64,
    WORLD_MAX_Y: 255,
    WORLD_CEILING_Y: 256,
    RENDER_DISTANCE_CHUNKS: 12,
    GENERATION_MARGIN_CHUNKS: 2,
    CHUNK_GENERATION_BUDGET: 2,
    MAX_CHUNK_MESHES_PER_FRAME: 10,
    MAX_BLOCK_REACH: 6,
    MAX_PIXEL_RATIO: 1.5,

    TEXTURE_SIZE: 16,
    TEXTURE_COLUMNS: 4,
    TEXTURE_NAMES: textureNames,
    TEXTURE_INDEX: textureIndex,
    TEXTURE_ATLAS_PATH: "textures/blocks.png",

    WORLD_SEED: 20261125,
    SEA_LEVEL: 64,
    TREE_DENSITY: 0.012,
    CAVE_ROOM_CELL: 96,
    CAVE_TUNNEL_CELL: 32,
    CAVE_NARROW_CELL: 48,

    WALK_SPEED: 4.3,
    DASH_SPEED: 7.0,
    SNEAK_SPEED: 2.0,
    GRAVITY: 20.0,
    JUMP_SPEED: 8.0,
    PLAYER_RADIUS: 0.30,
    PLAYER_HEIGHT: 1.80,
    EYE_HEIGHT: 1.62,
    SNEAK_EYE_HEIGHT: 1.08,
    EYE_HEIGHT_TRANSITION_SPEED: 14,
    MOUSE_SENSITIVITY: 0.0022,

    FIELD_OF_VIEW: 70 * Math.PI / 180,
    NEAR_PLANE: 0.05,
    FAR_PLANE: 520,

    HOTBAR: [null, null, null, null, null, null, null, null, null],

    BLOCKS: {
      grass: { name: "草ブロック", uiColor: "#579b3c", textureFaces: ["grass_side","grass_side","grass_top","dirt","grass_side","grass_side"], faces: [shade.east,shade.west,shade.top,shade.bottom,shade.south,shade.north] },
      dirt: { name: "土ブロック", uiColor: "#805333", textureFaces: same("dirt"), faces: [shade.east,shade.west,shade.top,shade.bottom,shade.south,shade.north] },
      stone: { name: "石ブロック", uiColor: "#858585", textureFaces: same("stone"), faces: [shade.east,shade.west,shade.top,shade.bottom,shade.south,shade.north] },
      deepslate: { name: "深層岩", uiColor: "#454950", textureFaces: same("stone"), faces: [[0.42,0.44,0.48],[0.38,0.40,0.44],[0.52,0.54,0.58],[0.30,0.32,0.36],[0.44,0.46,0.50],[0.36,0.38,0.42]] },
      bedrock: { name: "岩盤", uiColor: "#303238", textureFaces: same("stone"), faces: [[0.34,0.35,0.37],[0.31,0.32,0.34],[0.42,0.43,0.45],[0.25,0.26,0.28],[0.36,0.37,0.39],[0.30,0.31,0.33]] },
      sand: { name: "砂ブロック", uiColor: "#d8c27b", textureFaces: same("sand"), faces: [shade.east,shade.west,shade.top,shade.bottom,shade.south,shade.north] },
      wood: { name: "板材ブロック", uiColor: "#a87643", textureFaces: same("planks"), faces: [shade.east,shade.west,shade.top,shade.bottom,shade.south,shade.north] },
      log: { name: "原木ブロック", uiColor: "#956034", textureFaces: ["log_side","log_side","log_end","log_end","log_side","log_side"], faces: [shade.east,shade.west,shade.top,shade.bottom,shade.south,shade.north] },
      leaves: { name: "葉ブロック", uiColor: "#3d8b37", textureFaces: same("leaves"), faces: [shade.east,shade.west,shade.top,shade.bottom,shade.south,shade.north] },
      water: { name: "水ブロック", uiColor: "#398fd1", textureFaces: same("water"), faces: [shade.east,shade.west,shade.top,shade.bottom,shade.south,shade.north] },
      test: { name: "テストブロック", uiColor: "#b34fba", textureFaces: same("test"), faces: [shade.east,shade.west,shade.top,shade.bottom,shade.south,shade.north] }
    },
    ITEMS: {
      bucket_empty: { name: "空のバケツ", uiColor: "#b9c1c8", kind: "bucket" },
      bucket_water: { name: "水入りバケツ", uiColor: "#398fd1", kind: "bucket" }
    }
  });
})();
