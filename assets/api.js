/* =========================================================
   CaveCraftAPI - stable public mod API (Fabric-inspired)
   Event hooks, entrypoints, settings, and Mixin-style patches.
   Mods are trusted JavaScript: only load files from sources you trust.
   ========================================================= */
(function () {
  "use strict";
  const mods = new Map();
  const listeners = new Map();
  const pendingMixins = [];
  let loadingManifest = null;
  let currentModId = null;

  function emit(eventName, payload) {
    const list = listeners.get(eventName);
    if (!list) return;
    for (const item of list.slice()) {
      const owner = item.modId && mods.get(item.modId);
      if (owner && !owner.enabled) continue;
      try { item.callback(payload); } catch (error) { console.error("[CaveCraftAPI] event error:", eventName, error); }
    }
  }
  function on(eventName, callback) {
    if (typeof callback !== "function") throw new TypeError("callback must be a function");
    if (!listeners.has(eventName)) listeners.set(eventName, []);
    const record = { callback, modId: currentModId };
    listeners.get(eventName).push(record);
    return function off() {
      const list = listeners.get(eventName) || [];
      const index = list.indexOf(record);
      if (index >= 0) list.splice(index, 1);
    };
  }
  function targetObject(name) {
    const table = {
      world: () => window.CaveCraftWorld || window.CaveGameWorld,
      player: () => window.CaveGamePlayer,
      renderer: () => window.CaveGameRenderer
    };
    return table[name] ? table[name]() : null;
  }
  function registerMixin(targetName, methodName, handlers) {
    if (!handlers || typeof handlers !== "object") throw new TypeError("Mixin handlers are required");
    const ownedHandlers = Object.assign({ __ownerModId: currentModId }, handlers);
    const target = targetObject(targetName);
    if (!target || typeof target[methodName] !== "function") {
      pendingMixins.push({ targetName, methodName, handlers: ownedHandlers });
      return false;
    }
    const original = target[methodName];
    if (original.__caveCraftWrapped) {
      original.__caveCraftMixins.push(ownedHandlers);
      return true;
    }
    const wrapper = function () {
      let args = Array.from(arguments);
      const mixins = wrapper.__caveCraftMixins;
      for (const mixin of mixins) {
        const owner = mixin.__ownerModId && mods.get(mixin.__ownerModId);
        if (owner && !owner.enabled) continue;
        if (typeof mixin.before === "function") {
          const nextArgs = mixin.before(args, this);
          if (Array.isArray(nextArgs)) args = nextArgs;
        }
      }
      let result;
      const hasAround = mixins.some(m => {
        const owner = m.__ownerModId && mods.get(m.__ownerModId);
        return (!owner || owner.enabled) && typeof m.around === "function";
      });
      if (hasAround) {
        let index = 0;
        const proceed = nextArgs => {
          while (index < mixins.length) {
            const current = mixins[index++];
            const owner = current.__ownerModId && mods.get(current.__ownerModId);
            if (owner && !owner.enabled) continue;
            if (typeof current.around === "function") return current.around(proceed, nextArgs || args, this);
          }
          return original.apply(this, nextArgs || args);
        };
        result = proceed(args);
      } else {
        result = original.apply(this, args);
      }
      for (const mixin of mixins) {
        const owner = mixin.__ownerModId && mods.get(mixin.__ownerModId);
        if (owner && !owner.enabled) continue;
        if (typeof mixin.after === "function") {
          const changed = mixin.after(result, args, this);
          if (changed !== undefined) result = changed;
        }
      }
      return result;
    };
    wrapper.__caveCraftWrapped = true;
    wrapper.__caveCraftMixins = [ownedHandlers];
    target[methodName] = wrapper;
    return true;
  }
  function applyPendingMixins() {
    for (let i = pendingMixins.length - 1; i >= 0; i--) {
      const item = pendingMixins[i];
      if (registerMixin(item.targetName, item.methodName, item.handlers)) pendingMixins.splice(i, 1);
    }
  }
  function setLoadingManifest(manifest) { loadingManifest = manifest || null; }
  function registerMod(definition) {
    if (!definition || typeof definition !== "object") throw new TypeError("Mod definition is required");
    const id = String(definition.id || (loadingManifest && loadingManifest.id) || "").trim();
    if (!/^[a-z0-9][a-z0-9_.-]{1,63}$/i.test(id)) throw new Error("Invalid mod id: " + id);
    const manifest = loadingManifest && loadingManifest.id === id ? loadingManifest : {};
    const mod = {
      id,
      name: definition.name || manifest.name || id,
      version: definition.version || manifest.version || "0.0.0",
      description: definition.description || manifest.description || "",
      authors: definition.authors || manifest.authors || [],
      settings: definition.settings || manifest.settings || [],
      entrypoints: definition.entrypoints || {},
      onInitialize: definition.onInitialize,
      onClientInitialize: definition.onClientInitialize,
      enabled: true,
      initialized: false,
      source: "folder"
    };
    if (mods.has(id)) throw new Error("Duplicate mod id: " + id);
    mods.set(id, mod);
    emit("mod:registered", mod);
    loadingManifest = null;
    return mod;
  }
  function initializeMod(id) {
    const mod = mods.get(id);
    if (!mod || mod.initialized) return false;
    try {
      const context = Object.freeze({ API, modId: id, version: "2.0.0" });
      currentModId = id;
      if (typeof mod.onInitialize === "function") mod.onInitialize(context);
      if (typeof mod.entrypoints.main === "function") mod.entrypoints.main(context);
      if (typeof mod.onClientInitialize === "function") mod.onClientInitialize(context);
      if (typeof mod.entrypoints.client === "function") mod.entrypoints.client(context);
      currentModId = null;
      mod.initialized = true;
      emit("mod:initialized", mod);
      applyPendingMixins();
      return true;
    } catch (error) {
      currentModId = null;
      mod.enabled = false;
      mod.error = String(error && error.message ? error.message : error);
      console.error("[CaveCraftAPI] failed to initialize mod", id, error);
      emit("mod:error", { mod, error });
      return false;
    }
  }
  function getModList() { return Array.from(mods.values()); }
  function getMod(id) { return mods.get(id) || null; }
  function setModEnabled(id, enabled) {
    const mod = mods.get(id);
    if (!mod) return false;
    // JavaScriptを安全にアンロードする仕組みはないため、無効化はフック通知として扱う。
    mod.enabled = !!enabled;
    emit("mod:enabledChanged", { mod, enabled: mod.enabled });
    return true;
  }

  const settings = {
    get(modId, key) {
      const mod = mods.get(modId); const schema = mod && mod.settings.find(s => s.id === key);
      const storageKey = "cavecraft.mod." + modId + "." + key;
      try { const saved = localStorage.getItem(storageKey); if (saved !== null) return JSON.parse(saved); } catch (_) {}
      return schema ? schema.default : undefined;
    },
    set(modId, key, value) {
      const mod = mods.get(modId); if (!mod) return false;
      const schema = mod.settings.find(s => s.id === key); if (!schema) return false;
      try { localStorage.setItem("cavecraft.mod." + modId + "." + key, JSON.stringify(value)); } catch (_) {}
      emit("mod:settingChanged", { modId, key, value });
      return true;
    }
  };

  const API = {
    name: "CaveCraftAPI",
    version: "2.0.0",
    registerMod,
    initializeMod,
    getMod,
    getModList,
    setModEnabled,
    on,
    emit,
    registerMixin,
    mixin: registerMixin,
    setLoadingManifest,
    settings,
    getWorld: () => window.CaveCraftWorld || window.CaveGameWorld,
    getPlayer: () => window.CaveGamePlayer,
    getRenderer: () => window.CaveGameRenderer,
    getConfig: () => window.CaveGameConfig
  };
  window.CaveCraftAPI = API;

  // Shader packs use the same API and are optional. The renderer falls back to unlit mode if none are active.
  const shaderPacks = new Map();
  let activeShaderPackId = null;
  const shaders = {
    name: "CaveCraftShaders",
    version: "2.0.0",
    registerPack(pack) {
      if (!pack || !pack.id || !pack.vertexShader || !pack.fragmentShader) throw new Error("Invalid shader pack");
      shaderPacks.set(pack.id, Object.assign({ enabled: true, settings: [] }, pack));
      if (!activeShaderPackId) activeShaderPackId = pack.id;
      emit("shader:registered", pack);
      return pack;
    },
    list() { return Array.from(shaderPacks.values()); },
    getActivePack() { return activeShaderPackId ? shaderPacks.get(activeShaderPackId) || null : null; },
    setActive(id) {
      if (id !== null && !shaderPacks.has(id)) return false;
      activeShaderPackId = id;
      emit("shader:changed", this.getActivePack());
      return true;
    },
    removePack(id) {
      shaderPacks.delete(id);
      if (activeShaderPackId === id) activeShaderPackId = shaderPacks.size ? shaderPacks.keys().next().value : null;
      emit("shader:changed", this.getActivePack());
    }
  };
  window.CaveCraftShaders = shaders;
})();
