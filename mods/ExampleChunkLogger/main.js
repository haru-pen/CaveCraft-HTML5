/* Example mod: entrypoint is invoked by CaveCraftAPI after loading. */
CaveCraftAPI.registerMod({
  id: "example-chunk-logger",
  onInitialize(context) {
    const API = context.API;

    API.on("world:chunkGenerated", (event) => {
      if (API.settings.get(context.modId, "logChunkGeneration")) {
        console.info("[ExampleChunkLogger] chunk generated", event.chunkX, event.chunkZ);
      }
    });

    // Fabric Mixin風の before hook。setBlock呼び出し前に引数を確認できます。
    API.mixin("world", "setBlock", {
      before(args) {
        if (API.settings.get(context.modId, "logBlockChanges")) {
          console.info("[ExampleChunkLogger] setBlock", args[0], args[1], args[2], args[3]);
        }
        return args;
      }
    });
  }
});
