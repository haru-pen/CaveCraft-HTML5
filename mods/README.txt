CaveCraftAPI MOD開発ガイド / MOD Development Guide
==================================================

【1. MODの配置 / Installation】
MODごとにフォルダーを作り、その中にmanifest.jsonとJavaScriptファイルを置きます。
MキーでMODメニューを開き、「modsフォルダーを選択」を押して、このプロジェクト直下のmodsフォルダーを選んでください。

Create one folder per mod. Put manifest.json and its JavaScript entrypoint inside it.
Open the MOD menu with M, choose "modsフォルダーを選択", and select this project's root mods folder.

mods/
└── MyFirstMod/
    ├── manifest.json
    └── main.js

【2. manifest.json】
{
  "id": "my-first-mod",
  "name": "My First Mod",
  "version": "1.0.0",
  "description": "Example CaveCraftAPI mod",
  "entrypoints": { "main": "main.js" },
  "settings": [
    { "id": "showLog", "label": "ログを表示", "type": "boolean", "default": false },
    { "id": "message", "label": "メッセージ", "type": "text", "default": "Hello" },
    { "id": "amount", "label": "数値", "type": "number", "default": 1, "min": 0, "max": 10 }
  ]
}

idは英数字・ハイフン・アンダースコア・ピリオドを使い、2～64文字にしてください。
settingsのtypeはboolean / text / number / selectに対応します。
selectの場合はoptions配列を指定してください。

【3. main.js / Entrypoint】
CaveCraftAPI.registerMod({
  id: "my-first-mod",
  onInitialize({ API, modId }) {
    API.on("game:tick", (event) => {
      if (API.settings.get(modId, "showLog")) {
        console.log("Player position", event.position);
      }
    });
  }
});

manifestのentrypoints.mainで指定されたファイルが読み込まれ、registerModでMODを登録します。
onInitializeは登録後に1回呼び出されます。イベントやMixinはonInitialize内で登録してください。

【4. CaveCraftAPI】
API.getWorld()    ワールドAPIを取得
API.getPlayer()   プレイヤーAPIを取得
API.getRenderer() 描画APIを取得
API.getConfig()   ゲーム設定を取得
API.on(name, callback) イベントを購読
API.emit(name, data)   イベントを発行
API.settings.get(modId, key) 設定を取得
API.settings.set(modId, key, value) 設定を保存

主なイベント:
- game:tick                  固定更新（deltaTime、position）
- render:frame               描画後（timestamp、stats、camera）
- world:chunkGenerated       チャンク生成後（chunkX、chunkZ、blockCount、seed）
- mod:registered             MOD登録後
- mod:initialized            MOD初期化後
- mod:enabledChanged         MOD有効状態の変更時
- mod:settingChanged         MOD設定の変更時
- mod:error                  MOD初期化エラー時

主なWorld API:
- getBlock(x, y, z)
- setBlock(x, y, z, type)
- removeBlock(x, y, z)
- raycast(origin, direction, maxDistance)
- getBlockCount()
- getSeed()
- getSpawnPosition()
- updateStreaming(position, budget)

setBlockは生成済みチャンク内でのみ変更できます。チャンクが未生成の場合はnull/falseになることがあります。
高度はY=-64～255、ワールド範囲はX/Z=-4096～4095です。Y=-64の岩盤は破壊できません。

【5. Mixin風フック / Mixin-style hooks】
API.mixin("world", "setBlock", {
  before(args, thisArg) {
    // 呼び出し前。変更した引数配列をreturnできます。
    return args;
  },
  after(result, args, thisArg) {
    // 呼び出し後。undefined以外をreturnすると結果を置き換えます。
    return result;
  }
});

API.mixin("world", "setBlock", {
  around(proceed, args, thisArg) {
    // proceed(args)で元の関数と次のaroundフックを呼びます。
    // proceedを呼ばずに値をreturnすると元の関数を止められます。
    return proceed(args);
  }
});

対応対象:
- world: setBlock / removeBlock / getBlock / raycast
- player: update / getCamera
- renderer: render

target名はworld / player / rendererです。メソッド名は大文字小文字を区別します。

【6. MODメニューと注意】
MキーでMOD一覧を開き、MODごとの設定・有効状態を変更できます。
無効化するとCaveCraftAPIが管理するイベント購読とMixinフックは停止します。
ただし、JavaScriptコード自体、タイマー、DOM変更などの副作用を完全にアンロードする機能はありません。
依存関係の自動解決やサンドボックスもありません。

MODはゲームと同じページ内でJavaScriptを実行します。ファイルの内容を確認し、信頼できるMODだけを読み込んでください。
ブラウザーはfile://からローカルフォルダーを自動走査できないため、初回はMメニューでフォルダー選択が必要です。
