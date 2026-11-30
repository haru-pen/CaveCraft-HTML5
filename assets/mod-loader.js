/* =========================================================
   CaveCraft built-in Mod Menu / Mod Loader
   M key opens the mod list and settings. Folder selection is
   required because browsers do not allow silent file:// scans.
   ========================================================= */
(function () {
  "use strict";
  const API = window.CaveCraftAPI;
  const Shaders = window.CaveCraftShaders;
  let overlay, list, settingsPanel, status, modInput, shaderInput, closeButton;
  let wasPointerLocked = false;
  let initialized = false;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function setStatus(message) { if (status) status.textContent = message; }
  function openMenu() {
    if (!overlay) return;
    wasPointerLocked = !!(document.pointerLockElement && document.pointerLockElement.id === "gameCanvas");
    if (document.exitPointerLock && document.pointerLockElement) document.exitPointerLock();
    overlay.classList.remove("hidden");
    renderAll();
  }
  function closeMenu() {
    if (!overlay) return;
    overlay.classList.add("hidden");
    if (wasPointerLocked && window.CaveGamePlayer) window.CaveGamePlayer.requestPointerLock();
    wasPointerLocked = false;
  }
  function makeSettingControl(mod, setting) {
    const wrap = el("label", "mod-setting");
    const title = el("span", "mod-setting-label", setting.label || setting.name || setting.id);
    wrap.appendChild(title);
    const value = API.settings.get(mod.id, setting.id);
    let input;
    if (setting.type === "boolean") {
      input = document.createElement("input"); input.type = "checkbox"; input.checked = value === undefined ? !!setting.default : !!value;
      input.addEventListener("change", () => API.settings.set(mod.id, setting.id, input.checked));
    } else if (setting.type === "select" && Array.isArray(setting.options)) {
      input = document.createElement("select");
      for (const option of setting.options) {
        const item = document.createElement("option");
        if (typeof option === "object") { item.value = option.value; item.textContent = option.label || option.value; }
        else { item.value = option; item.textContent = option; }
        input.appendChild(item);
      }
      input.value = value === undefined ? setting.default : value;
      input.addEventListener("change", () => API.settings.set(mod.id, setting.id, input.value));
    } else {
      input = document.createElement("input");
      input.type = setting.type === "number" ? "number" : "text";
      if (setting.min !== undefined) input.min = setting.min;
      if (setting.max !== undefined) input.max = setting.max;
      input.value = value === undefined ? (setting.default === undefined ? "" : setting.default) : value;
      input.addEventListener("change", () => API.settings.set(mod.id, setting.id, setting.type === "number" ? Number(input.value) : input.value));
    }
    wrap.appendChild(input);
    return wrap;
  }
  function renderMods() {
    list.textContent = "";
    const mods = API.getModList();
    if (!mods.length) list.appendChild(el("p", "mod-empty", "読み込まれたMODはありません。modsフォルダーを選択してください。"));
    for (const mod of mods) {
      const card = el("section", "mod-card");
      const head = el("div", "mod-card-head");
      const identity = el("div", "mod-identity");
      identity.appendChild(el("strong", "mod-name", mod.name));
      identity.appendChild(el("small", "mod-version", mod.id + " / v" + mod.version));
      head.appendChild(identity);
      const enabled = document.createElement("input"); enabled.type = "checkbox"; enabled.checked = mod.enabled;
      enabled.setAttribute("aria-label", mod.name + "を有効化");
      enabled.addEventListener("change", () => { API.setModEnabled(mod.id, enabled.checked); renderAll(); });
      head.appendChild(enabled); card.appendChild(head);
      if (mod.description) card.appendChild(el("p", "mod-description", mod.description));
      if (mod.error) card.appendChild(el("p", "mod-error", "読み込みエラー: " + mod.error));
      if (mod.settings && mod.settings.length) {
        const settings = el("div", "mod-settings");
        settings.appendChild(el("h4", "", "設定"));
        for (const setting of mod.settings) settings.appendChild(makeSettingControl(mod, setting));
        card.appendChild(settings);
      }
      list.appendChild(card);
    }
  }
  function renderShaders() {
    settingsPanel.textContent = "";
    settingsPanel.appendChild(el("h3", "mod-section-title", "CaveCraftShaders"));
    settingsPanel.appendChild(el("p", "mod-hint", "標準シェーダーは影とライティングのみです。なしを選ぶとシェーダー効果を停止します。"));
    const active = Shaders.getActivePack();
    const row = el("div", "shader-row");
    const select = document.createElement("select");
    const none = document.createElement("option"); none.value = ""; none.textContent = "なし"; select.appendChild(none);
    for (const pack of Shaders.list()) {
      const option = document.createElement("option"); option.value = pack.id; option.textContent = pack.name + " v" + pack.version; select.appendChild(option);
    }
    select.value = active ? active.id : "";
    select.addEventListener("change", () => { Shaders.setActive(select.value || null); setStatus("シェーダー設定を変更しました。"); });
    row.appendChild(select); settingsPanel.appendChild(row);
    if (active) settingsPanel.appendChild(el("p", "mod-description", active.description || ""));
    settingsPanel.appendChild(el("p", "mod-hint", "shaderpacksフォルダーを選択すると、追加パックを読み込めます。"));
  }
  function renderAll() { renderMods(); renderShaders(); }

  function relativePath(file) { return String(file.webkitRelativePath || file.name).replace(/\\/g, "/"); }
  function folderAndFiles(files, marker) {
    const map = new Map();
    for (const file of files) {
      const path = relativePath(file);
      const parts = path.split("/").filter(Boolean);
      const markerIndex = parts.indexOf(marker);
      // ChromeのwebkitRelativePathには選択したフォルダー名が含まれる場合と、
      // その中身からの相対パスだけが返る場合がある。どちらの形式にも対応する。
      const trimmed = markerIndex >= 0 ? parts.slice(markerIndex + 1) : parts;
      if (trimmed.length < 2) continue;
      const folder = trimmed[0];
      if (!map.has(folder)) map.set(folder, new Map());
      map.get(folder).set(trimmed.slice(1).join("/"), file);
    }
    return map;
  }
  async function readText(file) {
    if (file.text) return file.text();
    return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsText(file); });
  }
  async function executeScript(source, label) {
    const blob = new Blob([source + "\n//# sourceURL=" + label.replace(/[^a-z0-9_.-]/gi,"_")], { type: "text/javascript" });
    const url = URL.createObjectURL(blob);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = url;
      script.onload = () => { URL.revokeObjectURL(url); script.remove(); resolve(); };
      script.onerror = () => { URL.revokeObjectURL(url); script.remove(); reject(new Error("スクリプトを実行できませんでした: " + label)); };
      document.head.appendChild(script);
    });
  }
  async function loadMods(fileList) {
    const folders = folderAndFiles(Array.from(fileList), "mods");
    let loaded = 0, failed = 0;
    for (const [folder, files] of folders) {
      const manifestFile = files.get("manifest.json");
      if (!manifestFile) continue;
      try {
        const manifest = JSON.parse(await readText(manifestFile));
        const entry = manifest.entrypoints && (manifest.entrypoints.main || manifest.entrypoints.client) || manifest.entrypoint || "main.js";
        const entryFile = files.get(entry);
        if (!entryFile) throw new Error("エントリーポイントが見つかりません: " + entry);
        API.setLoadingManifest(manifest);
        await executeScript(await readText(entryFile), "CaveCraftMod_" + folder);
        if (!API.getMod(manifest.id)) throw new Error("CaveCraftAPI.registerMod() が呼び出されていません。");
        if (API.initializeMod(manifest.id)) loaded++; else failed++;
      } catch (error) {
        API.setLoadingManifest(null); failed++; console.error("MOD load error:", folder, error);
      }
    }
    setStatus("MOD読み込み完了：成功 " + loaded + " / 失敗 " + failed + "。信頼できるMODだけを読み込んでください。");
    renderAll();
  }
  async function loadShaderPacks(fileList) {
    const folders = folderAndFiles(Array.from(fileList), "shaderpacks");
    let loaded=0, failed=0;
    for(const [folder,files] of folders){
      const manifestFile=files.get("manifest.json");if(!manifestFile)continue;
      try{
        const manifest=JSON.parse(await readText(manifestFile));
        const entry=manifest.entrypoint||"shaderpack.js";
        const entryFile=files.get(entry);if(!entryFile)throw new Error("シェーダーのエントリーポイントがありません。");
        await executeScript(await readText(entryFile),"CaveCraftShader_"+folder);
        loaded++;
      }catch(error){failed++;console.error("Shader pack error:",folder,error);}
    }
    setStatus("シェーダーパック読み込み：成功 " + loaded + " / 失敗 " + failed);
    renderAll();
  }

  function init() {
    if (initialized) return; initialized = true;
    overlay=document.getElementById("modMenuOverlay");
    list=document.getElementById("modList");
    settingsPanel=document.getElementById("shaderPanel");
    status=document.getElementById("modMenuStatus");
    modInput=document.getElementById("modFolderInput");
    shaderInput=document.getElementById("shaderFolderInput");
    closeButton=document.getElementById("modMenuCloseButton");
    document.getElementById("selectModsFolderButton").addEventListener("click",()=>modInput.click());
    document.getElementById("selectShaderFolderButton").addEventListener("click",()=>shaderInput.click());
    closeButton.addEventListener("click",closeMenu);
    modInput.addEventListener("change",async()=>{if(modInput.files.length)await loadMods(modInput.files);modInput.value="";});
    shaderInput.addEventListener("change",async()=>{if(shaderInput.files.length)await loadShaderPacks(shaderInput.files);shaderInput.value="";});
    document.addEventListener("keydown",event=>{
      if(event.code!=="KeyM" || event.repeat) return;
      const tag=event.target&&event.target.tagName;
      if(tag==="INPUT"||tag==="TEXTAREA"||tag==="SELECT")return;
      event.preventDefault();
      if(overlay.classList.contains("hidden"))openMenu();else closeMenu();
    });
    API.on("mod:registered",renderAll);
    API.on("mod:initialized",renderAll);
    API.on("mod:enabledChanged",renderAll);
    Shaders.list();
    renderAll();
  }

  window.CaveCraftModLoader = { init, openMenu, closeMenu, loadMods, loadShaderPacks };
})();
