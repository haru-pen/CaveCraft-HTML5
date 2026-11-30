/* =========================================================
   CaveCraft-HTML5 V2 - world.js
   512x512チャンクの決定的・動的ワールド生成
   ========================================================= */
(function () {
  "use strict";
  const C = window.CaveGameConfig;
  const SIZE = C.CHUNK_SIZE;
  const MIN_Y = C.WORLD_MIN_Y;
  const MAX_Y = C.WORLD_MAX_Y;
  const HEIGHT = MAX_Y - MIN_Y + 1;
  const WIDTH = SIZE * HEIGHT;
  const ID_TO_TYPE = [null].concat(Object.keys(C.BLOCKS));
  const TYPE_TO_ID = Object.create(null);
  ID_TO_TYPE.forEach((type, i) => { if (type) TYPE_TO_ID[type] = i; });

  const columns = new Map();
  const sections = new Map();
  const columnEdits = new Map();
  let loadQueue = [];
  let currentSeed = C.WORLD_SEED | 0;
  let spawnPosition = { x: 0.5, y: 70, z: 0.5 };
  let queuedCenter = "";
  let loadedBlockCount = 0;

  const FACES = [
    { n:[1,0,0], normal:[1,0,0], corners:[[1,0,0],[1,1,0],[1,1,1],[1,0,1]] },
    { n:[-1,0,0], normal:[-1,0,0], corners:[[0,0,1],[0,1,1],[0,1,0],[0,0,0]] },
    { n:[0,1,0], normal:[0,1,0], corners:[[0,1,1],[1,1,1],[1,1,0],[0,1,0]] },
    { n:[0,-1,0], normal:[0,-1,0], corners:[[0,0,0],[1,0,0],[1,0,1],[0,0,1]] },
    { n:[0,0,1], normal:[0,0,1], corners:[[1,0,1],[1,1,1],[0,1,1],[0,0,1]] },
    { n:[0,0,-1], normal:[0,0,-1], corners:[[0,0,0],[0,1,0],[1,1,0],[1,0,0]] }
  ];
  const TRI = [0,1,2,0,2,3];

  function cKey(cx, cz) { return cx + "," + cz; }
  function sKey(cx, cy, cz) { return cx + "," + cy + "," + cz; }
  function colFromBlock(x, z) { return { cx: Math.floor(x / SIZE), cz: Math.floor(z / SIZE) }; }
  function localIndex(lx, lz, y) { return ((lx * SIZE + lz) * HEIGHT) + (y - MIN_Y); }
  function sectionY(y) { return Math.floor(y / SIZE); }
  function inXZ(x, z) {
    return x >= C.WORLD_MIN_X && x <= C.WORLD_MAX_X && z >= C.WORLD_MIN_Z && z <= C.WORLD_MAX_Z;
  }
  function inY(y) { return y >= MIN_Y && y <= MAX_Y; }

  function hash2(x, z, seed) {
    let n = Math.imul(x | 0, 374761393);
    n = (n + Math.imul(z | 0, 668265263)) | 0;
    n = (n + Math.imul(seed | 0, 1442695041)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    n ^= n >>> 16;
    return (n >>> 0) / 4294967295;
  }
  function mixSeed(x, z, seed, salt) {
    const v = Math.floor(hash2(x + salt * 17, z - salt * 31, seed + salt * 101) * 4294967295) >>> 0;
    return v || 0x6d2b79f5;
  }
  function makeRandom(seed) {
    let state = seed >>> 0;
    return function () {
      state += 0x6D2B79F5;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function smooth(t) { return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function valueNoise(x, z, seed) {
    const x0 = Math.floor(x), z0 = Math.floor(z), x1 = x0 + 1, z1 = z0 + 1;
    const sx = smooth(x - x0), sz = smooth(z - z0);
    const a = hash2(x0,z0,seed), b = hash2(x1,z0,seed), c = hash2(x0,z1,seed), d = hash2(x1,z1,seed);
    return lerp(lerp(a,b,sx), lerp(c,d,sx), sz);
  }

  function surfaceInfo(x, z) {
    const broad = valueNoise(x * 0.006, z * 0.006, currentSeed + 11);
    const middle = valueNoise(x * 0.021, z * 0.021, currentSeed + 37);
    const detail = valueNoise(x * 0.085, z * 0.085, currentSeed + 83);
    let height = Math.round(68 + (broad - 0.5) * 34 + (middle - 0.5) * 12 + (detail - 0.5) * 3);

    // 川：低周波ノイズの等高線に沿って谷を刻み、水面をY=64に固定。
    const riverSignal = valueNoise(x * 0.0045, z * 0.0045, currentSeed + 501);
    const riverDistance = Math.abs(riverSignal - 0.5);
    const river = riverDistance < 0.022;
    if (river) height = Math.min(height, 59 - Math.floor((0.022 - riverDistance) * 110));

    // 峡谷：別のリッジノイズの細い帯を深く削る。水路とは別系統。
    const canyonSignal = valueNoise(x * 0.0031, z * 0.0031, currentSeed + 907);
    const canyonDistance = Math.abs(canyonSignal - 0.5);
    const canyon = canyonDistance < 0.013;
    if (canyon) {
      const strength = 1 - canyonDistance / 0.013;
      height -= Math.round(10 + strength * 30);
    }
    height = Math.max(42, Math.min(112, height));
    const wet = river || (height < C.SEA_LEVEL && !canyon);
    return { height, wet, river, canyon };
  }

  function createSection(column, cy) {
    const key = sKey(column.cx, cy, column.cz);
    let section = sections.get(key);
    if (!section) {
      section = { key, cx: column.cx, cy, cz: column.cz, column, dirty: true, vertexBuffer: null, vertexCount: 0 };
      sections.set(key, section);
      column.sectionKeys.add(key);
    }
    return section;
  }
  function activateY(column, y, neighborLayers) {
    const cy = sectionY(y);
    createSection(column, cy);
    if (neighborLayers) {
      const localY = y - cy * SIZE;
      if (localY <= 1 && cy > -4) createSection(column, cy - 1);
      if (localY >= SIZE - 2 && cy < 15) createSection(column, cy + 1);
    }
  }
  function setRaw(column, lx, lz, y, id) {
    if (y < MIN_Y || y > MAX_Y) return false;
    const idx = localIndex(lx, lz, y);
    const old = column.data[idx];
    if (old === id) return false;
    column.data[idx] = id;
    if (old === 0 && id !== 0) { loadedBlockCount++; column.blockCount++; }
    if (old !== 0 && id === 0) { loadedBlockCount--; column.blockCount--; }
    activateY(column, y, true);
    return true;
  }

  function getColumn(cx, cz) { return columns.get(cKey(cx, cz)) || null; }
  function getBlock(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (!inXZ(x, z)) return "bedrock";
    if (y < MIN_Y || y > MAX_Y) return "bedrock";
    const c = colFromBlock(x, z);
    const column = getColumn(c.cx, c.cz);
    if (!column) return null;
    const lx = x - c.cx * SIZE, lz = z - c.cz * SIZE;
    const id = column.data[localIndex(lx,lz,y)];
    return id ? ID_TO_TYPE[id] : null;
  }

  function markNeighborSectionsDirty(x, y, z, column, cy) {
    const lx = x - column.cx * SIZE, lz = z - column.cz * SIZE, ly = y - cy * SIZE;
    const center = sections.get(sKey(column.cx,cy,column.cz));
    if (center) center.dirty = true;
    if (ly === 0) { const s=sections.get(sKey(column.cx,cy-1,column.cz)); if(s) s.dirty=true; }
    if (ly === 15) { const s=sections.get(sKey(column.cx,cy+1,column.cz)); if(s) s.dirty=true; }
    if (lx === 0) dirtySectionAt(column.cx-1,cy,column.cz);
    if (lx === 15) dirtySectionAt(column.cx+1,cy,column.cz);
    if (lz === 0) dirtySectionAt(column.cx,cy,column.cz-1);
    if (lz === 15) dirtySectionAt(column.cx,cy,column.cz+1);
  }
  function dirtySectionAt(cx, cy, cz) { const s=sections.get(sKey(cx,cy,cz)); if(s) s.dirty=true; }

  function setBlock(x, y, z, type) {
    x=Math.floor(x); y=Math.floor(y); z=Math.floor(z);
    if (!inXZ(x,z) || !inY(y) || !TYPE_TO_ID[type] || y === MIN_Y) return false;
    const c=colFromBlock(x,z), column=getColumn(c.cx,c.cz);
    if (!column) return false;
    const lx=x-c.cx*SIZE, lz=z-c.cz*SIZE, id=TYPE_TO_ID[type];
    const idx=localIndex(lx,lz,y), old=column.data[idx];
    if (old===id) return false;
    column.data[idx]=id;
    if(old===0) { loadedBlockCount++; column.blockCount++; }
    const editKey=localIndex(lx,lz,y);
    let edits=columnEdits.get(cKey(c.cx,c.cz));
    if(!edits){edits=new Map();columnEdits.set(cKey(c.cx,c.cz),edits);}
    edits.set(editKey,id);
    activateY(column,y,true);
    markNeighborSectionsDirty(x,y,z,column,sectionY(y));
    return true;
  }
  function removeBlock(x, y, z) {
    x=Math.floor(x); y=Math.floor(y); z=Math.floor(z);
    if (!inXZ(x,z) || !inY(y) || y===MIN_Y) return false;
    const c=colFromBlock(x,z), column=getColumn(c.cx,c.cz);
    if (!column) return false;
    const lx=x-c.cx*SIZE,lz=z-c.cz*SIZE,idx=localIndex(lx,lz,y),old=column.data[idx];
    if (!old || ID_TO_TYPE[old]==="bedrock") return false;
    column.data[idx]=0; loadedBlockCount--; column.blockCount--;
    let edits=columnEdits.get(cKey(c.cx,c.cz));
    if(!edits){edits=new Map();columnEdits.set(cKey(c.cx,c.cz),edits);}
    edits.set(idx,0);
    activateY(column,y,true);
    markNeighborSectionsDirty(x,y,z,column,sectionY(y));
    return true;
  }

  function carveEllipsoid(column, heights, centerX, centerY, centerZ, rx, ry, rz) {
    const minX=Math.max(column.cx*SIZE,Math.floor(centerX-rx));
    const maxX=Math.min(column.cx*SIZE+SIZE-1,Math.ceil(centerX+rx));
    const minZ=Math.max(column.cz*SIZE,Math.floor(centerZ-rz));
    const maxZ=Math.min(column.cz*SIZE+SIZE-1,Math.ceil(centerZ+rz));
    const minY=Math.max(MIN_Y+1,Math.floor(centerY-ry));
    const maxY=Math.min(MAX_Y,Math.ceil(centerY+ry));
    const rx2=rx*rx,ry2=ry*ry,rz2=rz*rz;
    for(let x=minX;x<=maxX;x++){
      const lx=x-column.cx*SIZE;
      for(let z=minZ;z<=maxZ;z++){
        const lz=z-column.cz*SIZE;
        const dx=(x+0.5-centerX)*(x+0.5-centerX)/rx2;
        const dz=(z+0.5-centerZ)*(z+0.5-centerZ)/rz2;
        if(dx+dz>=1) continue;
        const top=heights[lx*SIZE+lz]-4;
        for(let y=minY;y<=Math.min(maxY,top);y++){
          const dy=(y+0.5-centerY)*(y+0.5-centerY)/ry2;
          if(dx+dz+dy>=1) continue;
          const idx=localIndex(lx,lz,y);
          if(column.data[idx]!==0){ column.data[idx]=0; loadedBlockCount--; column.blockCount--; activateY(column,y,true); }
        }
      }
    }
  }

  function makeWormFeatures(column, type, cellSize, chance, salt) {
    const minX=column.cx*SIZE, maxX=minX+SIZE-1, minZ=column.cz*SIZE, maxZ=minZ+SIZE-1;
    const margin=type==="large"?22:(type==="normal"?80:90);
    const features=[];
    const gx0=Math.floor((minX-margin)/cellSize),gx1=Math.floor((maxX+margin)/cellSize);
    const gz0=Math.floor((minZ-margin)/cellSize),gz1=Math.floor((maxZ+margin)/cellSize);
    for(let gx=gx0;gx<=gx1;gx++) for(let gz=gz0;gz<=gz1;gz++){
      const rnd=makeRandom(mixSeed(gx,gz,currentSeed,salt));
      if(rnd()>=chance) continue;
      const startX=gx*cellSize+cellSize*(0.18+rnd()*0.64);
      const startZ=gz*cellSize+cellSize*(0.18+rnd()*0.64);
      const startY=-53+rnd()*91;
      if(type==="large"){
        features.push({x:startX,y:startY,z:startZ,rx:9+rnd()*7,ry:5+rnd()*5,rz:9+rnd()*7});
        continue;
      }
      let x=startX,z=startZ,y=startY,angle=rnd()*Math.PI*2;
      const steps=type==="normal"?5:6;
      for(let seg=0;seg<steps;seg++){
        angle+=(rnd()-0.5)*(type==="normal"?1.25:1.65);
        const length=(type==="normal"?7:8)+rnd()*(type==="normal"?4:6);
        const nextX=x+Math.cos(angle)*length;
        const nextZ=z+Math.sin(angle)*length;
        const nextY=Math.max(-55,Math.min(54,y+(rnd()-0.5)*(type==="normal"?6:4)));
        const dx=nextX-x,dy=nextY-y,dz=nextZ-z;
        const distance=Math.hypot(dx,dy,dz);
        const interval=type==="normal"?1.8:1.0;
        const count=Math.max(1,Math.ceil(distance/interval));
        for(let i=0;i<=count;i++){
          const t=i/count;
          features.push({
            x:x+dx*t,y:y+dy*t,z:z+dz*t,
            rx:type==="normal"?4.0:0.82,
            ry:type==="normal"?4.0:1.12,
            rz:type==="normal"?4.0:0.82
          });
        }
        x=nextX;z=nextZ;y=nextY;
      }
    }
    return features;
  }

  function generateCaves(column, heights) {
    const rooms=makeWormFeatures(column,"large",C.CAVE_ROOM_CELL,0.10,1201);
    const normal=makeWormFeatures(column,"normal",C.CAVE_TUNNEL_CELL,0.20,2407);
    const narrow=makeWormFeatures(column,"narrow",C.CAVE_NARROW_CELL,0.22,4801);
    for(const f of rooms) carveEllipsoid(column,heights,f.x,f.y,f.z,f.rx,f.ry,f.rz);
    for(const f of normal) carveEllipsoid(column,heights,f.x,f.y,f.z,f.rx,f.ry,f.rz);
    for(const f of narrow) carveEllipsoid(column,heights,f.x,f.y,f.z,f.rx,f.ry,f.rz);
  }

  function addTreeToColumn(column, lx, lz, groundY, treeHeight) {
    const x=column.cx*SIZE+lx,z=column.cz*SIZE+lz;
    for(let dy=1;dy<=treeHeight;dy++) setRaw(column,lx,lz,groundY+dy,TYPE_TO_ID.log);
    const leafBase=groundY+treeHeight-1;
    for(let layer=0;layer<3;layer++){
      const radius=layer===1?2:1;
      for(let dx=-radius;dx<=radius;dx++) for(let dz=-radius;dz<=radius;dz++){
        if(Math.abs(dx)===radius&&Math.abs(dz)===radius) continue;
        const tx=lx+dx,tz=lz+dz;
        if(tx<0||tx>=SIZE||tz<0||tz>=SIZE) continue;
        const y=leafBase+layer;
        if(y<=MAX_Y) setRaw(column,tx,tz,y,TYPE_TO_ID.leaves);
      }
    }
    setRaw(column,lx,lz,groundY+treeHeight+2,TYPE_TO_ID.leaves);
  }

  function generateColumn(cx,cz) {
    const key=cKey(cx,cz);
    if(columns.has(key)) return columns.get(key);
    if(cx<C.WORLD_MIN_CHUNK||cx>C.WORLD_MAX_CHUNK||cz<C.WORLD_MIN_CHUNK||cz>C.WORLD_MAX_CHUNK) return null;
    const column={cx,cz,key,data:new Uint8Array(SIZE*SIZE*HEIGHT),heights:new Int16Array(SIZE*SIZE),wet:new Uint8Array(SIZE*SIZE),surfaceTypes:new Uint8Array(SIZE*SIZE),sectionKeys:new Set(),blockCount:0};
    columns.set(key,column);
    const minX=cx*SIZE,minZ=cz*SIZE;

    // 砂浜判定のため3ブロックの余白を含む水域マップを一度だけ作る。
    // 以前のように各ブロックごとに近隣ノイズを再計算しないため、チャンク生成を軽量化できる。
    const PAD = 3;
    const PAD_SIZE = SIZE + PAD * 2;
    const paddedWet = new Uint8Array(PAD_SIZE * PAD_SIZE);
    for (let px = 0; px < PAD_SIZE; px++) {
      for (let pz = 0; pz < PAD_SIZE; pz++) {
        const info = surfaceInfo(minX + px - PAD, minZ + pz - PAD);
        paddedWet[px * PAD_SIZE + pz] = info.wet ? 1 : 0;
        if (px >= PAD && px < PAD + SIZE && pz >= PAD && pz < PAD + SIZE) {
          const lx = px - PAD, lz = pz - PAD, i = lx * SIZE + lz;
          column.heights[i] = info.height;
          column.wet[i] = info.wet ? 1 : 0;
        }
      }
    }
    // 水辺の陸地を砂浜にする。水面は常にY=64。
    for(let lx=0;lx<SIZE;lx++) for(let lz=0;lz<SIZE;lz++){
      const i=lx*SIZE+lz,h=column.heights[i];
      let beach=false;
      if(!column.wet[i]&&h<=C.SEA_LEVEL+3){
        for(let dx=-PAD;dx<=PAD&&!beach;dx++) for(let dz=-PAD;dz<=PAD;dz++){
          if(dx*dx+dz*dz>PAD*PAD) continue;
          if(paddedWet[(lx+PAD+dx)*PAD_SIZE+(lz+PAD+dz)]){beach=true;break;}
        }
      }
      column.surfaceTypes[i]=column.wet[i]||beach?TYPE_TO_ID.sand:TYPE_TO_ID.grass;
    }

    // 岩盤Y=-64、深層岩Y=-63..-1、石Y=0以降。
    for(let lx=0;lx<SIZE;lx++) for(let lz=0;lz<SIZE;lz++){
      const i=lx*SIZE+lz,top=column.heights[i],base=i*HEIGHT;
      column.data[base]=TYPE_TO_ID.bedrock;
      for(let y=MIN_Y+1;y<top;y++){
        let id;
        if(y<0) id=TYPE_TO_ID.deepslate;
        else if(top-y<=3) id=column.surfaceTypes[i]===TYPE_TO_ID.sand?TYPE_TO_ID.sand:TYPE_TO_ID.dirt;
        else id=TYPE_TO_ID.stone;
        column.data[base+(y-MIN_Y)]=id;
      }
      column.data[base+(top-MIN_Y)]=column.surfaceTypes[i];
      if(column.wet[i]){
        for(let y=top+1;y<=C.SEA_LEVEL;y++) column.data[base+(y-MIN_Y)]=TYPE_TO_ID.water;
      }
      // ブロック数を後で一度だけ数える。
    }
    for(let i=0;i<column.data.length;i++) if(column.data[i]) column.blockCount++;
    loadedBlockCount+=column.blockCount;

    // 洞窟は地形を埋めたあとに削る。生成はチャンク単位なので必要な場所だけ作られる。
    generateCaves(column,column.heights);

    // 樹木は草地のみに生成。チャンク境界から少し離して隣接列との依存をなくす。
    for(let lx=2;lx<SIZE-2;lx++) for(let lz=2;lz<SIZE-2;lz++){
      const i=lx*SIZE+lz,top=column.heights[i];
      if(column.surfaceTypes[i]!==TYPE_TO_ID.grass||column.wet[i]||top<C.SEA_LEVEL+2) continue;
      if(hash2(minX+lx,minZ+lz,currentSeed+701)>C.TREE_DENSITY) continue;
      let nearby=false;
      for(let dx=-2;dx<=2&&!nearby;dx++) for(let dz=-2;dz<=2;dz++){
        if(dx===0&&dz===0) continue;
        if(hash2(minX+lx+dx,minZ+lz+dz,currentSeed+701)<0.004){nearby=true;break;}
      }
      if(!nearby){
        const treeHeight=3+Math.floor(hash2(minX+lx,minZ+lz,currentSeed+1709)*3);
        addTreeToColumn(column,lx,lz,top,treeHeight);
      }
    }

    // 編集済みセルを再適用し、遠方から戻ってもプレイヤー変更を保つ。
    const edits=columnEdits.get(key);
    if(edits){for(const [index,id] of edits){const old=column.data[index];if(old===0&&id!==0){loadedBlockCount++;column.blockCount++;}if(old!==0&&id===0){loadedBlockCount--;column.blockCount--;}column.data[index]=id;}}

    // 表面チャンク、水面、洞窟の露出がある垂直セクションだけGPUメッシュ化対象にする。
    for(let lx=0;lx<SIZE;lx++) for(let lz=0;lz<SIZE;lz++){
      const i=lx*SIZE+lz,top=column.heights[i];
      activateY(column,top,false);
      if(column.wet[i]) activateY(column,C.SEA_LEVEL,false);
    }
    // 洞窟の削り処理と地表・水面・樹木の配置時に、必要な垂直セクションだけを登録済み。
    // 新しく隣接列が到着したとき、境界面を持つ既存メッシュも更新する。
    for (const [nx,nz] of [[cx-1,cz],[cx+1,cz],[cx,cz-1],[cx,cz+1]]) {
      const neighbor=columns.get(cKey(nx,nz));
      if(neighbor) for(const sectionKey of neighbor.sectionKeys){const sec=sections.get(sectionKey);if(sec)sec.dirty=true;}
    }
    if(window.CaveCraftAPI) window.CaveCraftAPI.emit("world:chunkGenerated",{chunkX:cx,chunkZ:cz,blockCount:column.blockCount,seed:currentSeed});
    return column;
  }

  function queueAround(position) {
    const center=colFromBlock(position.x,position.z);
    const centerKey=center.cx+","+center.cz;
    if(centerKey===queuedCenter) return;
    queuedCenter=centerKey;
    const radius=C.RENDER_DISTANCE_CHUNKS+C.GENERATION_MARGIN_CHUNKS;
    const desired=[];
    const desiredSet=new Set();
    for(let dx=-radius;dx<=radius;dx++) for(let dz=-radius;dz<=radius;dz++){
      const cx=center.cx+dx,cz=center.cz+dz;
      if(cx<C.WORLD_MIN_CHUNK||cx>C.WORLD_MAX_CHUNK||cz<C.WORLD_MIN_CHUNK||cz>C.WORLD_MAX_CHUNK) continue;
      const key=cKey(cx,cz);desiredSet.add(key);
      if(!columns.has(key)) desired.push({cx,cz,d:dx*dx+dz*dz});
    }
    desired.sort((a,b)=>a.d-b.d);
    loadQueue=desired;

    // 描画範囲から十分離れた列はメモリから外し、編集差分だけ保持する。
    const retain=C.RENDER_DISTANCE_CHUNKS+C.GENERATION_MARGIN_CHUNKS+2;
    for(const [key,column] of columns){
      const dx=column.cx-center.cx,dz=column.cz-center.cz;
      if(Math.abs(dx)>retain||Math.abs(dz)>retain){
        loadedBlockCount-=column.blockCount;
        for(const sectionKey of column.sectionKeys) sections.delete(sectionKey);
        columns.delete(key);
      }
    }
  }

  function updateStreaming(position,budget) {
    queueAround(position);
    let generated=0;
    const limit=budget===undefined?C.CHUNK_GENERATION_BUDGET:budget;
    while(generated<limit&&loadQueue.length){
      const next=loadQueue.shift();
      if(!columns.has(cKey(next.cx,next.cz))) generateColumn(next.cx,next.cz);
      generated++;
    }
    return {generated,pending:loadQueue.length,loaded:columns.size};
  }

  function findSpawn() {
    let best=null,bestScore=Infinity;
    for(let x=-24;x<=24;x++) for(let z=-24;z<=24;z++){
      const c=colFromBlock(x,z),col=getColumn(c.cx,c.cz);
      if(!col) continue;
      const lx=x-c.cx*SIZE,lz=z-c.cz*SIZE,i=lx*SIZE+lz;
      if(col.wet[i]) continue;
      const y=col.heights[i]+1;
      const feet=getBlock(x,y,z),head=getBlock(x,y+1,z);
      if(feet||head) continue;
      const score=x*x+z*z+Math.max(0,C.SEA_LEVEL+3-col.heights[i])*5;
      if(score<bestScore){bestScore=score;best={x:x+0.5,y,z:z+0.5};}
    }
    return best||{x:0.5,y:80,z:0.5};
  }

  function init(seed) {
    if(seed===undefined||seed===null||seed==="") currentSeed=C.WORLD_SEED|0;
    else {const n=Number(seed);if(!Number.isFinite(n))throw new Error("シードは数値で指定してください。");currentSeed=Math.trunc(n)|0;}
    columns.clear();sections.clear();columnEdits.clear();loadQueue=[];queuedCenter="";loadedBlockCount=0;
    // スタート地点の周囲だけ同期生成。残りはゲームループで順次ストリーミング。
    for(let cx=-1;cx<=1;cx++) for(let cz=-1;cz<=1;cz++) generateColumn(cx,cz);
    spawnPosition=findSpawn();
    updateStreaming(spawnPosition,0);
  }

  function buildChunkVertices(section) {
    const data=[];
    const col=section.column,cx=section.cx,cy=section.cy,cz=section.cz;
    const yStart=cy*SIZE,yEnd=yStart+SIZE-1;
    const shadowCache=new Map();
    function shadowAt(x,y,z){
      const key=x+","+y+","+z;
      if(shadowCache.has(key))return shadowCache.get(key);
      const dir=[0.48,0.82,0.31];
      let shadow=0;
      for(let step=2;step<=9;step+=1.5){
        const bx=Math.floor(x+0.5+dir[0]*step),by=Math.floor(y+0.5+dir[1]*step),bz=Math.floor(z+0.5+dir[2]*step);
        const t=getBlock(bx,by,bz);
        if(t&&t!=="water"){shadow=1;break;}
      }
      shadowCache.set(key,shadow);return shadow;
    }
    for(let lx=0;lx<SIZE;lx++) for(let lz=0;lz<SIZE;lz++){
      const x=cx*SIZE+lx,z=cz*SIZE+lz,base=(lx*SIZE+lz)*HEIGHT;
      const from=Math.max(MIN_Y,yStart),to=Math.min(MAX_Y,yEnd);
      for(let y=from;y<=to;y++){
        const id=col.data[base+(y-MIN_Y)];if(!id)continue;
        const type=ID_TO_TYPE[id],def=C.BLOCKS[type];if(!def)continue;
        for(let fi=0;fi<6;fi++){
          const face=FACES[fi],neighbor=getBlock(x+face.n[0],y+face.n[1],z+face.n[2]);
          if(neighbor&&!(type==="water"&&neighbor!=="water"))continue;
          const tile= C.TEXTURE_INDEX[def.textureFaces[fi]]||0;
          const tx=tile%C.TEXTURE_COLUMNS,ty=Math.floor(tile/C.TEXTURE_COLUMNS);
          const atlasW=C.TEXTURE_COLUMNS*C.TEXTURE_SIZE,atlasH=Math.ceil(C.TEXTURE_NAMES.length/C.TEXTURE_COLUMNS)*C.TEXTURE_SIZE;
          const u0=(tx*C.TEXTURE_SIZE+0.5)/atlasW,u1=((tx+1)*C.TEXTURE_SIZE-0.5)/atlasW;
          const v0=(ty*C.TEXTURE_SIZE+0.5)/atlasH,v1=((ty+1)*C.TEXTURE_SIZE-0.5)/atlasH;
          const uv=[[u0,v1],[u0,v0],[u1,v0],[u1,v1]],color=def.faces[fi],shadow=shadowAt(x,y,z);
          for(let k=0;k<6;k++){
            const ci=TRI[k],p=face.corners[ci],tuv=uv[ci];
            data.push(x+p[0],y+p[1],z+p[2],tuv[0],tuv[1],color[0],color[1],color[2],face.normal[0],face.normal[1],face.normal[2],shadow);
          }
        }
      }
    }
    return new Float32Array(data);
  }

  function raycast(origin,direction,maxDistance){
    let x=Math.floor(origin.x),y=Math.floor(origin.y),z=Math.floor(origin.z);
    let type=getBlock(x,y,z);
    if(type&&type!=="water")return{x,y,z,type,normal:{x:0,y:0,z:0},distance:0};
    const sx=direction.x>0?1:(direction.x<0?-1:0),sy=direction.y>0?1:(direction.y<0?-1:0),sz=direction.z>0?1:(direction.z<0?-1:0);
    const dx=sx===0?Infinity:Math.abs(1/direction.x),dy=sy===0?Infinity:Math.abs(1/direction.y),dz=sz===0?Infinity:Math.abs(1/direction.z);
    let mx=sx>0?(x+1-origin.x)*dx:(sx<0?(origin.x-x)*dx:Infinity);
    let my=sy>0?(y+1-origin.y)*dy:(sy<0?(origin.y-y)*dy:Infinity);
    let mz=sz>0?(z+1-origin.z)*dz:(sz<0?(origin.z-z)*dz:Infinity);
    let distance=0,nx=0,ny=0,nz=0;
    while(distance<=maxDistance){
      if(mx<my&&mx<mz){x+=sx;distance=mx;mx+=dx;nx=-sx;ny=0;nz=0;}
      else if(my<mz){y+=sy;distance=my;my+=dy;nx=0;ny=-sy;nz=0;}
      else{z+=sz;distance=mz;mz+=dz;nx=0;ny=0;nz=-sz;}
      if(distance>maxDistance)break;
      type=getBlock(x,y,z);
      if(type&&type!=="water")return{x,y,z,type,normal:{x:nx,y:ny,z:nz},distance};
    }
    return null;
  }

  function isSolidBlock(x,y,z){const t=getBlock(x,y,z);return !!t&&t!=="water";}
  function isWithinWorldBounds(x,y,z){return inXZ(Math.floor(x),Math.floor(z))&&y>=MIN_Y&&y+1<=C.WORLD_CEILING_Y;}
  function getChunks(){return sections.values();}
  function getBlockCount(){return loadedBlockCount;}
  function getSeed(){return currentSeed;}
  function getSpawnPosition(){return{x:spawnPosition.x,y:spawnPosition.y,z:spawnPosition.z};}
  function getStreamingStats(){return{loadedColumns:columns.size,pendingColumns:loadQueue.length,activeSections:sections.size};}

  window.CaveCraftWorld=window.CaveGameWorld={
    init,getBlock,setBlock,removeBlock,isSolidBlock,isWithinWorldBounds,raycast,buildChunkVertices,getChunks,
    getBlockCount,getSeed,getSpawnPosition,updateStreaming,getStreamingStats,
    getBlockId:type=>TYPE_TO_ID[type]||0,
    getTypeFromId:id=>ID_TO_TYPE[id]||null
  };
})();
