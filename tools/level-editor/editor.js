
import { spriteList } from "../../spriteList.js";

const STORAGE_KEY = "gb-sim-layout-editor-v1";
const canvas = document.getElementById("mapCanvas");
const ctx = canvas.getContext("2d");
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const makeId = () => "id_" + Math.random().toString(36).slice(2, 10);

const DEFAULT_PROPS = [
  { type:"shelf", sprite:"props/shelf", w:250, solidW:190, solidH:40, dept:"aisle" },
  { type:"freezer", sprite:"props/freezer", w:175, solidW:165, solidH:70, dept:"freezer" },
  { type:"fridge", sprite:"props/fridge", w:150, solidW:150, solidH:50, dept:"fridge" },
  { type:"checkout", sprite:"props/checkout", w:190, solidW:150, solidH:46, dept:"" },
  { type:"bakery", sprite:"props/bakery", w:120, solidW:92, solidH:38, dept:"bakery" },
  { type:"oven", sprite:"props/oven", w:116, solidW:90, solidH:36, dept:"bakery" },
  { type:"candystand", sprite:"props/candystand", w:130, solidW:90, solidH:40, dept:"snacks" },
  { type:"cleaning", sprite:"props/cleaning", w:185, solidW:175, solidH:45, dept:"" },
  { type:"cartreturn", sprite:"props/cartreturn", w:120, solidW:100, solidH:36, dept:"" },
  { type:"door", sprite:"props/door", w:140, solidW:110, solidH:30, dept:"" },
  { type:"boxes", sprite:"props/boxes", w:96, solidW:70, solidH:34, dept:"" },
];

const DEFAULT_ZONES = [
  { name:"Frozen", element:"frozen", x:420, y:0, w:1180, h:350, color:"#bfe3f4" },
  { name:"Bakery", element:"flaming", x:0, y:0, w:420, h:350, color:"#f6d7a8" },
  { name:"Snacks", element:"candy", x:1600, y:350, w:400, h:600, color:"#f8c4e0" },
  { name:"Cleaning", element:"chemical", x:0, y:450, w:400, h:650, color:"#cbe9a8" },
  { name:"Checkout", element:"candy", x:1600, y:1100, w:400, h:300, color:"#f4cde0" },
];

const DEFAULT_PLACEMENTS = [
  ...[570,850,1130,1410].flatMap(x =>
    [550,700,850,1000].map(y => ({type:"shelf",x,y}))
  ),
  ...[600,750,900,1050,1200,1350,1500,1650,1800]
    .map(x => ({type:"fridge",x,y:90})),
  ...[625,770,1035,1185,1445,1595,1860]
    .map(x => ({type:"freezer",x,y:270})),
  {type:"bakery",x:110,y:150},
  {type:"bakery",x:280,y:150},
  {type:"oven",x:195,y:310},
  {type:"candystand",x:1730,y:510},
  {type:"candystand",x:1880,y:510},
  {type:"candystand",x:1800,y:670},
  ...[100,280].flatMap(x =>
    [600,800,1000].map(y => ({type:"cleaning",x,y}))
  ),
  {type:"checkout",x:1800,y:1350},
  {type:"door",x:200,y:1400},
  {type:"cartreturn",x:330,y:1400},
];

let propDefs = DEFAULT_PROPS.map(p => ({...p}));
let layouts = [];
let current = null;
let selected = null;
let tool = "select";
let activePropType = "shelf";

const BUILT_IN_PROP_TYPES = new Set(
  DEFAULT_PROPS.map(p => p.type)
);

function isCustomProp(type) {
  return !BUILT_IN_PROP_TYPES.has(type);
}

let scale = 1;
let offsetX = 0;
let offsetY = 0;

let drag = null;
let pan = null;
let zoneDraft = null;

let spriteImages = {};

function getKnownSprites() {
  return [...new Set(
    (Array.isArray(spriteList) ? spriteList : [])
      .filter(key => typeof key === "string" && key.trim())
      .map(key => key.trim().replace(/\\/g,"/").replace(/\.png$/i,""))
  )].sort((a,b) => a.localeCompare(b));
}

let knownSprites = getKnownSprites();

function resolveSpriteKey(key) {
  if(typeof key !== "string" || !key.trim()) return "";

  let cleaned = key.trim().replace(/\\/g,"/");
  cleaned = cleaned.replace(/^(\.\.\/)+assets\//,"");
  cleaned = cleaned.replace(/^assets\//,"");
  cleaned = cleaned.replace(/\.png$/i,"");

  if(knownSprites.includes(cleaned)) return cleaned;

  const withProps = cleaned.startsWith("props/")
    ? cleaned
    : `props/${cleaned}`;

  if(knownSprites.includes(withProps)) return withProps;

  if(cleaned.startsWith("props/")) {
    const withoutProps = cleaned.slice(6);
    if(knownSprites.includes(withoutProps)) return withoutProps;
  }

  const basename = cleaned.split("/").pop();
  const matches = knownSprites.filter(sprite =>
    sprite.split("/").pop() === basename
  );

  if(matches.length === 1) return matches[0];

  return cleaned;
}

function normalizePropDef(p) {
  return {
    ...p,
    type:p.type||"prop",
    sprite:resolveSpriteKey(p.sprite),
    w:Math.max(1,Number(p.w)||100),
    h:Math.max(0,Number(p.h)||0),
    solidW:Math.max(0,Number(p.solidW??p.sw)||0),
    solidH:Math.max(0,Number(p.solidH??p.sh)||0),
    solidOffsetX:Number(p.solidOffsetX)||0,
    solidOffsetY:Number(p.solidOffsetY)||0,
    dept:p.dept||""
  };
}

const activePointers = new Map();
let pinchStart = null;
const HANDLE_RADIUS = 11;

function freshDefaultLayout() {
  const defs = Object.fromEntries(propDefs.map(p => [p.type,p]));

  return {
    id:makeId(),
    name:"Starter Store Layout",
    width:2000,
    height:1400,
    start:{x:250,y:880},
    zones:DEFAULT_ZONES.map(z => ({...z,id:makeId()})),
    props:DEFAULT_PLACEMENTS.map(p => {
      const def = defs[p.type] || DEFAULT_PROPS.find(d => d.type===p.type) || {};

      return {
        ...def,
        ...p,
        sprite:resolveSpriteKey(def.sprite),
        h:Number(p.h)||Number(def.h)||0,
        solidOffsetX:Number(def.solidOffsetX)||0,
        solidOffsetY:Number(def.solidOffsetY)||0,
        id:makeId()
      };
    }),
    hazards:[
      {id:makeId(),kind:"ice",x:210,y:560,r:40},
      {id:makeId(),kind:"ice",x:350,y:400,r:36},
      {id:makeId(),kind:"ice",x:230,y:250,r:34},
      {id:makeId(),kind:"slime",x:650,y:815,r:38},
      {id:makeId(),kind:"slime",x:880,y:800,r:42},
      {id:makeId(),kind:"slime",x:1100,y:840,r:36},
    ]
  };
}

function normalizeLayout(layout) {
  const safe = structuredClone(layout);

  safe.id ||= makeId();
  safe.name ||= "Imported Layout";
  safe.width = clamp(Number(safe.width)||2000,320,6000);
  safe.height = clamp(Number(safe.height)||1400,320,6000);

  safe.start ||= {
    x:Math.round(safe.width*.12),
    y:Math.round(safe.height*.7)
  };

  safe.zones = (safe.zones||[]).map(z => ({
    id:z.id||makeId(),
    name:z.name||"Department",
    element:z.element||"normal",
    x:Number(z.x)||0,
    y:Number(z.y)||0,
    w:Math.max(1,Number(z.w)||100),
    h:Math.max(1,Number(z.h)||100),
    color:z.color||"#bfe3f4"
  }));

  safe.props = (safe.props||[]).map(p => {
    const defaultDef = propDefs.find(d => d.type===p.type);
    const originalSprite = p.sprite || defaultDef?.sprite || "";
    const resolvedSprite = resolveSpriteKey(originalSprite);

    if(originalSprite && resolvedSprite !== originalSprite) {
      console.info(
        `Updated sprite for ${p.type}:`,
        originalSprite,
        "→",
        resolvedSprite
      );
    }

    return {
      id:p.id||makeId(),
      type:p.type||"prop",
      name:p.name||p.type||"Prop",
      sprite:resolvedSprite,
      x:Number(p.x)||0,
      y:Number(p.y)||0,
      w:Math.max(1,Number(p.w)||100),
      h:Math.max(0,Number(p.h)||0),
      solidW:Math.max(0,Number(p.solidW??p.sw)||0),
      solidH:Math.max(0,Number(p.solidH??p.sh)||0),
      solidOffsetX:Number(p.solidOffsetX)||0,
      solidOffsetY:Number(p.solidOffsetY)||0,
      dept:p.dept||defaultDef?.dept||""
    };
  });

  safe.hazards = (safe.hazards||[]).map(h => ({
    id:h.id||makeId(),
    kind:h.kind||"ice",
    x:Number(h.x)||0,
    y:Number(h.y)||0,
    r:Math.max(1,Number(h.r)||30)
  }));

  return safe;
}

function setStatus(message) {
  $("statusText").textContent = message;
}

function selectedObject() {
  if(!selected || !current) return null;

  if(selected.kind==="prop") {
    return current.props.find(p => p.id===selected.id);
  }

  if(selected.kind==="zone") {
    return current.zones.find(z => z.id===selected.id);
  }

  if(selected.kind==="spawn") return current.start;

  return null;
}

function spriteUrl(key) {
  if(!key) return "";
  return new URL(`../../assets/${key}.png`,import.meta.url).href;
}

function getSprite(key) {
  if(!key) return null;

  key = resolveSpriteKey(key);

  if(
    !Object.prototype.hasOwnProperty.call(spriteImages,key) ||
    spriteImages[key] === undefined
  ) {
    const img = new Image();

    img.onload = () => {
      draw();

      if(
        $("propCreatorModal") &&
        !$("propCreatorModal").classList.contains("hidden")
      ) {
        drawCreatorPreview();
      }
    };

    img.onerror = () => {
      spriteImages[key] = null;
      console.warn("Could not load sprite:",key,spriteUrl(key));
      draw();
    };

    spriteImages[key] = img;
    img.src = spriteUrl(key);
  }

  return spriteImages[key];
}

function populateSpriteSelect(selectElement) {
  if(!selectElement) return;

  const previousValue = selectElement.value;
  selectElement.innerHTML = "";

  for(const key of knownSprites) {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = key;
    selectElement.append(option);
  }

  if(knownSprites.includes(previousValue)) {
    selectElement.value = previousValue;
  } else if(knownSprites.length) {
    selectElement.value = knownSprites[0];
  }
}

function loadAllSpriteThumbs() {
  knownSprites = getKnownSprites();
  propDefs = propDefs.map(normalizePropDef);

  for(const layout of layouts) {
    layout.props = layout.props.map(p => ({
      ...p,
      sprite:resolveSpriteKey(p.sprite)
    }));
  }

  if(current) {
    current.props = current.props.map(p => ({
      ...p,
      sprite:resolveSpriteKey(p.sprite)
    }));
  }

  const datalist = $("spriteKeys");

  if(datalist) {
    datalist.innerHTML = "";

    for(const key of knownSprites) {
      const option = document.createElement("option");
      option.value = key;
      datalist.append(option);
    }
  }

  populateSpriteSelect($("editPropSprite"));
  populateSpriteSelect($("creatorSprite"));

  for(const key of knownSprites) getSprite(key);
}

function mapTransform() {
  const fit = Math.min(
    (canvas.width-70)/current.width,
    (canvas.height-70)/current.height
  );

  const s = fit*scale;
  const mapW = current.width*s;
  const mapH = current.height*s;

  return {
    s,
    ox:(canvas.width-mapW)/2+offsetX,
    oy:(canvas.height-mapH)/2+offsetY,
    mapW,
    mapH
  };
}

function screenToWorld(px,py) {
  const t = mapTransform();
  return {x:(px-t.ox)/t.s,y:(py-t.oy)/t.s};
}

function worldToScreen(x,y) {
  const t = mapTransform();
  return {x:t.ox+x*t.s,y:t.oy+y*t.s};
}

function zoomAt(px,py,newScale) {
  const before = screenToWorld(px,py);
  scale = clamp(newScale,.25,4);
  const after = worldToScreen(before.x,before.y);
  offsetX += px-after.x;
  offsetY += py-after.y;
  draw();
}

function propDimensions(p) {
  const img = getSprite(p.sprite);
  const aspect = img?.naturalWidth && img?.naturalHeight
    ? img.naturalHeight/img.naturalWidth
    : .55;

  return {
    width:p.w,
    height:p.h>0?p.h:p.w*aspect
  };
}

function drawHandle(x,y,color,t) {
  const radius = HANDLE_RADIUS/t.s;
  ctx.fillStyle = color;
  ctx.strokeStyle = "#17151d";
  ctx.lineWidth = 2/t.s;
  ctx.beginPath();
  ctx.arc(x,y,radius,0,Math.PI*2);
  ctx.fill();
  ctx.stroke();
}

function draw() {
  if(!current) return;

  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = "#17151d";
  ctx.fillRect(0,0,canvas.width,canvas.height);

  const t = mapTransform();

  ctx.save();
  ctx.translate(t.ox,t.oy);
  ctx.scale(t.s,t.s);

  ctx.fillStyle = "#e5decb";
  ctx.fillRect(0,0,current.width,current.height);

  for(let y=0;y<current.height;y+=50) {
    for(let x=0;x<current.width;x+=50) {
      ctx.fillStyle = (x+y)%100===0
        ? "rgba(255,255,255,.10)"
        : "rgba(0,0,0,.025)";
      ctx.fillRect(x,y,50,50);
    }
  }

  for(const z of current.zones) {
    ctx.globalAlpha = .48;
    ctx.fillStyle = z.color;
    ctx.fillRect(z.x,z.y,z.w,z.h);
    ctx.globalAlpha = 1;

    ctx.strokeStyle = z.color;
    ctx.lineWidth = 3/t.s;
    ctx.strokeRect(z.x,z.y,z.w,z.h);

    ctx.fillStyle = "#302a36";
    ctx.font = `bold ${18/t.s}px Arial`;
    ctx.fillText(z.name,z.x+8,z.y+24);
  }

  ctx.strokeStyle = "#6f657b";
  ctx.lineWidth = 3/t.s;
  ctx.strokeRect(0,0,current.width,current.height);

  for(const h of current.hazards) {
    ctx.fillStyle = h.kind==="ice"
      ? "rgba(90,190,255,.5)"
      : "rgba(100,190,90,.45)";
    ctx.beginPath();
    ctx.arc(h.x,h.y,h.r,0,Math.PI*2);
    ctx.fill();
  }

  for(const p of current.props) {
    const {width,height} = propDimensions(p);
    const img = getSprite(p.sprite);

    if(img?.complete&&img.naturalWidth) {
      ctx.drawImage(img,p.x-width/2,p.y-height,width,height);
    } else {
      ctx.fillStyle = "#786b8c";
      ctx.fillRect(p.x-width/2,p.y-height,width,height);
      ctx.fillStyle = "#fff";
      ctx.font = `${12/t.s}px Arial`;
      ctx.fillText(p.type,p.x-width/2+5,p.y-height/2);
    }

    const hbLeft = p.x-p.solidW/2+p.solidOffsetX;
    const hbTop = p.y-p.solidH+p.solidOffsetY;

    ctx.fillStyle = "rgba(255,70,90,.2)";
    ctx.strokeStyle = "#f16c82";
    ctx.lineWidth = 2/t.s;
    ctx.fillRect(hbLeft,hbTop,p.solidW,p.solidH);
    ctx.strokeRect(hbLeft,hbTop,p.solidW,p.solidH);

    if(selected?.kind==="prop"&&selected.id===p.id) {
      const left = p.x-width/2;
      const right = p.x+width/2;
      const top = p.y-height;
      const bottom = p.y;
      const centerX = p.x;
      const centerY = p.y-height/2;

      ctx.strokeStyle = "#f6d96d";
      ctx.lineWidth = 2/t.s;
      ctx.strokeRect(left,top,width,height);

      const spriteHandles = [
        [left,top],[centerX,top],[right,top],
        [left,centerY],[right,centerY],
        [left,bottom],[centerX,bottom],[right,bottom]
      ];

      for(const [x,y] of spriteHandles) drawHandle(x,y,"#f6d96d",t);

      ctx.strokeStyle = "rgba(255,130,149,.95)";
      ctx.lineWidth = 1.5/t.s;
      ctx.strokeRect(hbLeft,hbTop,p.solidW,p.solidH);

      drawHandle(hbLeft+p.solidW,hbTop+p.solidH/2,"#ff8295",t);
      drawHandle(hbLeft+p.solidW/2,hbTop+p.solidH,"#ff8295",t);
      drawHandle(hbLeft,hbTop+p.solidH/2,"#ff8295",t);
      drawHandle(hbLeft+p.solidW/2,hbTop,"#ff8295",t);
    }
  }

  const sp = current.start;
  ctx.fillStyle = "#ffe16b";
  ctx.strokeStyle = "#493a12";
  ctx.lineWidth = 3/t.s;
  ctx.beginPath();
  ctx.arc(sp.x,sp.y,15,0,Math.PI*2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#34280a";
  ctx.font = `bold ${17/t.s}px Arial`;
  ctx.fillText("S",sp.x-5,sp.y+6);

  if(zoneDraft) {
    ctx.strokeStyle = "#fff";
    ctx.setLineDash([8/t.s,5/t.s]);
    ctx.lineWidth = 3/t.s;
    ctx.strokeRect(zoneDraft.x,zoneDraft.y,zoneDraft.w,zoneDraft.h);
    ctx.setLineDash([]);
  }

  if(selected?.kind==="zone") {
    const z = selectedObject();
    if(z) {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 4/t.s;
      ctx.strokeRect(z.x,z.y,z.w,z.h);
    }
  }

  ctx.restore();

  $("mapDimensionsLabel").textContent =
    `${current.width} × ${current.height}`;
  $("zoomLabel").textContent = `${Math.round(scale*100)}%`;
}

function renderPropList() {
  const list = $("propList");
  list.innerHTML = "";

  for(const d of propDefs) {
    const row = document.createElement("div");

    row.style.cssText = `
      display:flex;
      align-items:center;
      gap:5px;
      width:100%;
      margin-bottom:5px;
    `;

    const b = document.createElement("button");
    b.className = "prop-item"+(activePropType===d.type?" active":"");
    b.style.flex = "1";
    b.style.minWidth = "0";

    const im = document.createElement("img");
    im.src = spriteUrl(d.sprite);
    im.onerror = () => im.style.opacity = ".15";

    const name = document.createElement("span");
    name.textContent = d.type;

    const small = document.createElement("small");
    small.textContent = `${d.w}×${d.h||"auto"}`;

    b.append(im,name,small);

    b.onclick = () => {
      activePropType = d.type;
      setTool("place");
      renderPropList();
    };

    row.append(b);

    if(isCustomProp(d.type)) {
      const edit = document.createElement("button");
      edit.textContent = "Edit";
      edit.title = `Edit ${d.type}`;
      edit.style.cssText = "padding:6px 9px;flex:none;cursor:pointer;";
      edit.onclick = () => editCustomProp(d.type);

      const remove = document.createElement("button");
      remove.textContent = "Delete";
      remove.title = `Delete ${d.type} and every placed copy`;
      remove.style.cssText = "padding:6px 9px;flex:none;cursor:pointer;color:#ff8295;";
      remove.onclick = () => deleteCustomProp(d.type);

      row.append(edit,remove);
    }

    list.append(row);
  }
}

function renderZoneList() {
  const list = $("zoneList");
  list.innerHTML = "";

  for(const z of current.zones) {
    const b = document.createElement("button");
    b.className = "zone-item"+(selected?.kind==="zone"&&selected.id===z.id?" active":"");

    const sw = document.createElement("i");
    sw.style.cssText = `width:13px;height:13px;border-radius:3px;background:${z.color};flex:none`;

    const s = document.createElement("span");
    s.textContent = z.name;

    b.append(sw,s);
    b.onclick = () => select("zone",z.id);
    list.append(b);
  }
}

function setTool(next) {
  tool = next;

  document.querySelectorAll(".tool").forEach(b => {
    b.classList.toggle("active",b.dataset.tool===tool);
  });

  $("activeToolLabel").textContent = tool.toUpperCase()+" TOOL";
  canvas.style.cursor = tool==="place"||tool==="zone"||tool==="spawn" ? "crosshair" : "default";

  setStatus(
    tool==="place" ? `Click the map to place ${activePropType}.` :
    tool==="zone" ? "Drag on the map to create a department zone." :
    tool==="spawn" ? "Click the map to move the player start point." :
    "Click or right-click to select. Drag to move. Use yellow sprite handles and pink hitbox handles to resize."
  );
}

function select(kind,id) {
  selected = {kind,id};
  updateInspector();
  renderZoneList();
  draw();
}

function showInspector(kind) {
  $("emptySelection").classList.toggle("hidden",!!kind);
  $("propInspector").classList.toggle("hidden",kind!=="prop");
  $("zoneInspector").classList.toggle("hidden",kind!=="zone");
  $("spawnInspector").classList.toggle("hidden",kind!=="spawn");
  $("selectionType").textContent = kind ? kind.toUpperCase() : "NONE";
}

function updateInspector() {
  const o = selectedObject();
  showInspector(selected?.kind);
  if(!o) return;

  if(selected.kind==="prop") {
    $("editPropName").value = o.type;
    if(knownSprites.includes(o.sprite)) $("editPropSprite").value = o.sprite;
    $("editPropX").value = Math.round(o.x);
    $("editPropY").value = Math.round(o.y);
    $("editPropW").value = o.w;
    $("editPropH").value = propDimensions(o).height;
    $("editPropSW").value = o.solidW;
    $("editPropSH").value = o.solidH;
    $("editPropDept").value = o.dept||"";

    const img = getSprite(o.sprite);
    $("spritePreview").src = spriteUrl(o.sprite);
    $("spritePreviewLabel").textContent = o.sprite;
    $("spritePreview").style.opacity = img ? "1" : ".2";
  }

  if(selected.kind==="zone") {
    $("editZoneName").value = o.name;
    $("editZoneElement").value = o.element;
    $("editZoneColor").value = o.color;
    for(const k of ["X","Y","W","H"]) {
      $("editZone"+k).value = Math.round(o[k.toLowerCase()]);
    }
  }

  if(selected.kind==="spawn") {
    $("editSpawnX").value = Math.round(o.x);
    $("editSpawnY").value = Math.round(o.y);
  }
}

function updateCurrentLayoutMeta() {
  current.name = $("layoutName").value||"Untitled Layout";
  current.width = clamp(Number($("mapWidth").value)||2000,320,6000);
  current.height = clamp(Number($("mapHeight").value)||1400,320,6000);
  $("mapWidth").value = current.width;
  $("mapHeight").value = current.height;

  current.start.x = clamp(current.start.x,0,current.width);
  current.start.y = clamp(current.start.y,0,current.height);

  current.props.forEach(p => {
    p.x = clamp(p.x,0,current.width);
    p.y = clamp(p.y,0,current.height);
  });

  current.zones.forEach(z => {
    z.x = clamp(z.x,0,current.width);
    z.y = clamp(z.y,0,current.height);
    z.w = clamp(z.w,1,current.width-z.x);
    z.h = clamp(z.h,1,current.height-z.y);
  });

  draw();
}

function syncMetaFields() {
  $("layoutName").value = current.name;
  $("mapWidth").value = current.width;
  $("mapHeight").value = current.height;
  draw();
}

function saveCurrent() {
  current = normalizeLayout(current);
  const i = layouts.findIndex(l => l.id===current.id);

  if(i>=0) layouts[i] = structuredClone(current);
  else layouts.push(structuredClone(current));

  persist();
  renderLayoutSelect();
  setStatus(`Saved “${current.name}” to this browser.`);
}

function persist() {
  localStorage.setItem(STORAGE_KEY,JSON.stringify({version:1,layouts,propDefs}));
}

function renderLayoutSelect() {
  const s = $("layoutSelect");
  s.innerHTML = "";

  layouts.forEach(l => {
    const o = document.createElement("option");
    o.value = l.id;
    o.textContent = l.name;
    s.append(o);
  });

  if(current) s.value = current.id;
  $("savedCount").textContent = `${layouts.length} layout${layouts.length===1?"":"s"} saved`;
}

function loadLayout(id) {
  const l = layouts.find(x => x.id===id);
  if(!l) return;

  current = normalizeLayout(l);
  selected = null;
  syncMetaFields();
  showInspector(null);
  renderZoneList();
  draw();
  setStatus(`Loaded “${current.name}”.`);
}

function exportLayouts() {
  saveCurrent();

  const payload = {
    format:"gb-sim-layouts",
    version:1,
    propLibrary:propDefs.map(p => ({...p})),
    layouts:layouts.map(l => normalizeLayout(l))
  };

  const blob = new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "layouts.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
  setStatus("Exported layouts.json. Put it in the GB Sim project root.");
}

function importLayouts(file) {
  const reader = new FileReader();

  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);

      if(Array.isArray(data.propLibrary)&&data.propLibrary.length) {
        propDefs = data.propLibrary.map(normalizePropDef);
      }

      const incoming = Array.isArray(data) ? data : (data.layouts||[data]);

      for(const raw of incoming) {
        const l = normalizeLayout(raw);
        const i = layouts.findIndex(x => x.id===l.id);
        if(i>=0) layouts[i] = l;
        else layouts.push(l);
      }

      if(incoming.length) {
        current = normalizeLayout(incoming[0]);
        selected = null;
        syncMetaFields();
        showInspector(null);
      }

      persist();
      renderLayoutSelect();
      renderPropList();
      renderZoneList();
      draw();
      setStatus(`Imported ${incoming.length} layout(s).`);
    } catch(e) {
      alert("Could not import that JSON file: "+e.message);
    }
  };

  reader.readAsText(file);
}

function propHitTest(world) {
  for(let i=current.props.length-1;i>=0;i--) {
    const p = current.props[i];
    const {width,height} = propDimensions(p);

    if(world.x>=p.x-width/2-8&&world.x<=p.x+width/2+8&&world.y>=p.y-height-8&&world.y<=p.y+8) {
      return {kind:"prop",id:p.id};
    }
  }
  return null;
}

function hitTest(world) {
  const prop = propHitTest(world);
  if(prop) return prop;

  if(Math.hypot(world.x-current.start.x,world.y-current.start.y)<24) {
    return {kind:"spawn",id:"spawn"};
  }

  for(let i=current.zones.length-1;i>=0;i--) {
    const z = current.zones[i];
    if(world.x>=z.x&&world.x<=z.x+z.w&&world.y>=z.y&&world.y<=z.y+z.h) {
      return {kind:"zone",id:z.id};
    }
  }
  return null;
}

function canvasPoint(e) {
  const r = canvas.getBoundingClientRect();
  return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};
}

function getPointerDistance(a,b) {
  return Math.hypot(a.x-b.x,a.y-b.y);
}

function getPointerCenter(a,b) {
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2};
}

function tryCapturePointer(e) {
  try { canvas.setPointerCapture(e.pointerId); } catch {}
}

function handleHitTest(world) {
  if(selected?.kind!=="prop") return null;
  const p = selectedObject();
  if(!p) return null;

  const {width,height} = propDimensions(p);
  const t = mapTransform();
  const radius = HANDLE_RADIUS/t.s;

  const left = p.x-width/2;
  const right = p.x+width/2;
  const top = p.y-height;
  const bottom = p.y;
  const centerX = p.x;
  const centerY = p.y-height/2;

  const points = [
    ["sprite-tl",{x:left,y:top}],
    ["sprite-top",{x:centerX,y:top}],
    ["sprite-tr",{x:right,y:top}],
    ["sprite-left",{x:left,y:centerY}],
    ["sprite-right",{x:right,y:centerY}],
    ["sprite-bl",{x:left,y:bottom}],
    ["sprite-bottom",{x:centerX,y:bottom}],
    ["sprite-br",{x:right,y:bottom}]
  ];

  const hbLeft = p.x-p.solidW/2+p.solidOffsetX;
  const hbTop = p.y-p.solidH+p.solidOffsetY;

  points.push(
    ["hitbox-left",{x:hbLeft,y:hbTop+p.solidH/2}],
    ["hitbox-right",{x:hbLeft+p.solidW,y:hbTop+p.solidH/2}],
    ["hitbox-top",{x:hbLeft+p.solidW/2,y:hbTop}],
    ["hitbox-bottom",{x:hbLeft+p.solidW/2,y:hbTop+p.solidH}]
  );

  let closest = null;
  let closestDistance = radius*1.7;

  for(const [name,pos] of points) {
    const distance = Math.hypot(world.x-pos.x,world.y-pos.y);
    if(distance<=closestDistance) {
      closest = name;
      closestDistance = distance;
    }
  }

  if(closest) return closest;

  if(world.x>=hbLeft&&world.x<=hbLeft+p.solidW&&world.y>=hbTop&&world.y<=hbTop+p.solidH) {
    return "hitbox-move";
  }

  return null;
}

function startTwoFingerGesture() {
  const points = [...activePointers.values()];
  if(points.length!==2) return;

  pinchStart = {
    distance:Math.max(1,getPointerDistance(points[0],points[1])),
    center:getPointerCenter(points[0],points[1])
  };

  drag = null;
  pan = null;
  zoneDraft = null;
  setStatus("Two fingers: move to pan, spread to zoom in, pinch to zoom out.");
}

function beginObjectDrag(found,world) {
  if(found.kind==="prop") {
    drag = {kind:"prop",id:found.id,last:world};
  } else if(found.kind==="zone") {
    drag = {kind:"zone",id:found.id,last:world};
  }
}

canvas.addEventListener("pointerdown",e => {
  const p = canvasPoint(e);

  if(e.pointerType==="touch") {
    activePointers.set(e.pointerId,p);
    tryCapturePointer(e);
    if(activePointers.size===2) {
      startTwoFingerGesture();
      return;
    }
    if(activePointers.size>2) return;
  }

  if(e.button===1||(e.button===0&&e.shiftKey)) {
    pan = {x:p.x,y:p.y,ox:offsetX,oy:offsetY};
    tryCapturePointer(e);
    return;
  }

  if(e.pointerType!=="touch"&&e.button!==0&&e.button!==2) return;

  const world = screenToWorld(p.x,p.y);
  const isRightClick = e.pointerType!=="touch"&&e.button===2;

  if(e.pointerType==="touch"&&activePointers.size>1) return;

  if(tool==="place") {
    if(isRightClick||e.pointerType==="touch") return;
    const d = propDefs.find(x => x.type===activePropType);
    if(!d) return;

    const placed = {
      ...d,
      sprite:resolveSpriteKey(d.sprite),
      id:makeId(),
      h:Number(d.h)||0,
      solidOffsetX:Number(d.solidOffsetX)||0,
      solidOffsetY:Number(d.solidOffsetY)||0,
      x:Math.round(world.x),
      y:Math.round(world.y)
    };

    current.props.push(placed);
    select("prop",placed.id);
    setStatus(`Placed ${placed.type}.`);
    tryCapturePointer(e);
    return;
  }

  if(tool==="spawn") {
    if(isRightClick) {
      const found = hitTest(world);
      if(found) select(found.kind,found.id);
      return;
    }
    current.start = {
      x:Math.round(clamp(world.x,0,current.width)),
      y:Math.round(clamp(world.y,0,current.height))
    };
    select("spawn","spawn");
    return;
  }

  if(tool==="zone") {
    if(isRightClick) {
      const found = hitTest(world);
      if(found) select(found.kind,found.id);
      return;
    }
    zoneDraft = {x:world.x,y:world.y,w:0,h:0};
    drag = {kind:"zoneDraft"};
    tryCapturePointer(e);
    draw();
    return;
  }

  if(!isRightClick) {
    const handle = handleHitTest(world);

    if(handle&&selected?.kind==="prop") {
      const prop = selectedObject();
      const {width,height} = propDimensions(prop);

      drag = {
        kind:"resizeProp",
        id:prop.id,
        handle,
        startX:world.x,
        startY:world.y,
        startW:width,
        startH:height,
        startSolidW:prop.solidW,
        startSolidH:prop.solidH,
        startOffsetX:prop.solidOffsetX||0,
        startOffsetY:prop.solidOffsetY||0,
        startXProp:prop.x,
        startYProp:prop.y
      };

      tryCapturePointer(e);
      setStatus(handle.startsWith("sprite-")
        ? "Resizing sprite. The opposite edge or corner stays anchored."
        : "Moving or resizing the collision hitbox. Release to finish.");
      return;
    }
  }

  const found = hitTest(world);

  if(found) {
    select(found.kind,found.id);
    if(!isRightClick) {
      beginObjectDrag(found,world);
      tryCapturePointer(e);
    }
  } else {
    selected = null;
    showInspector(null);
    renderZoneList();
    draw();
  }
});

canvas.addEventListener("pointermove",e => {
  const p = canvasPoint(e);

  if(e.pointerType==="touch"&&activePointers.has(e.pointerId)) {
    activePointers.set(e.pointerId,p);

    if(activePointers.size===2&&pinchStart) {
      const points = [...activePointers.values()];
      const center = getPointerCenter(points[0],points[1]);
      const distance = Math.max(1,getPointerDistance(points[0],points[1]));
      const dx = center.x-pinchStart.center.x;
      const dy = center.y-pinchStart.center.y;

      offsetX += dx;
      offsetY += dy;

      const factor = distance/pinchStart.distance;
      zoomAt(center.x-dx,center.y-dy,scale*factor);

      pinchStart = {center,distance};
      draw();
      return;
    }

    if(activePointers.size>1) return;
  }

  if(pan) {
    offsetX = pan.ox+(p.x-pan.x);
    offsetY = pan.oy+(p.y-pan.y);
    draw();
    return;
  }

  if(!drag) return;

  const world = screenToWorld(p.x,p.y);

  if(drag.kind==="zoneDraft"&&zoneDraft) {
    zoneDraft.w = world.x-zoneDraft.x;
    zoneDraft.h = world.y-zoneDraft.y;
    draw();
    return;
  }

  if(drag.kind==="resizeProp") {
    const prop = current.props.find(x => x.id===drag.id);
    if(!prop) return;

    const dx = world.x-drag.startX;
    const dy = world.y-drag.startY;
    const h = drag.handle;

    if(h.startsWith("sprite-")) {
      const startLeft = drag.startXProp-drag.startW/2;
      const startRight = drag.startXProp+drag.startW/2;
      const startTop = drag.startYProp-drag.startH;
      const startBottom = drag.startYProp;

      let left = startLeft;
      let right = startRight;
      let top = startTop;
      let bottom = startBottom;
      const minSize = 12;

      if(h==="sprite-left"||h==="sprite-tl"||h==="sprite-bl") left = Math.min(startRight-minSize,startLeft+dx);
      if(h==="sprite-right"||h==="sprite-tr"||h==="sprite-br") right = Math.max(startLeft+minSize,startRight+dx);
      if(h==="sprite-top"||h==="sprite-tl"||h==="sprite-tr") top = Math.min(startBottom-minSize,startTop+dy);
      if(h==="sprite-bottom"||h==="sprite-bl"||h==="sprite-br") bottom = Math.max(startTop+minSize,startBottom+dy);

      prop.w = Math.max(minSize,Math.round(right-left));
      prop.h = Math.max(minSize,Math.round(bottom-top));
      prop.x = Math.round((left+right)/2);
      prop.y = Math.round(bottom);

    } else if(h==="hitbox-move") {
      prop.solidOffsetX = drag.startOffsetX+dx;
      prop.solidOffsetY = drag.startOffsetY+dy;

    } else {
      if(h==="hitbox-left") {
        const right = drag.startXProp+drag.startSolidW/2+drag.startOffsetX;
        const left = drag.startXProp-drag.startSolidW/2+drag.startOffsetX+dx;
        prop.solidW = Math.max(0,Math.round(right-left));
        prop.solidOffsetX = (left+right)/2-drag.startXProp;
      }

      if(h==="hitbox-right") {
        const left = drag.startXProp-drag.startSolidW/2+drag.startOffsetX;
        const right = drag.startXProp+drag.startSolidW/2+drag.startOffsetX+dx;
        prop.solidW = Math.max(0,Math.round(right-left));
        prop.solidOffsetX = (left+right)/2-drag.startXProp;
      }

      if(h==="hitbox-top") {
        const bottom = drag.startYProp+drag.startOffsetY;
        const top = drag.startYProp-drag.startSolidH+drag.startOffsetY+dy;
        prop.solidH = Math.max(0,Math.round(bottom-top));
        prop.solidOffsetY = (top+bottom)/2-(drag.startYProp-prop.solidH/2);
      }

      if(h==="hitbox-bottom") {
        const top = drag.startYProp-drag.startSolidH+drag.startOffsetY;
        const bottom = drag.startYProp+drag.startOffsetY+dy;
        prop.solidH = Math.max(0,Math.round(bottom-top));
        prop.solidOffsetY = (top+bottom)/2-(drag.startYProp-prop.solidH/2);
      }
    }

    updateInspector();
    draw();
    return;
  }

  const o = drag.kind==="prop"
    ? current.props.find(x => x.id===drag.id)
    : current.zones.find(x => x.id===drag.id);

  if(!o) return;

  const dx = world.x-drag.last.x;
  const dy = world.y-drag.last.y;

  o.x = Math.round(o.x+dx);
  o.y = Math.round(o.y+dy);

  if(drag.kind==="zone") {
    o.x = clamp(o.x,0,current.width-o.w);
    o.y = clamp(o.y,0,current.height-o.h);
  } else {
    o.x = clamp(o.x,0,current.width);
    o.y = clamp(o.y,0,current.height);
  }

  drag.last = world;
  updateInspector();
  draw();
});

function finishZoneDraft() {
  if(!zoneDraft) return;

  const x = Math.min(zoneDraft.x,zoneDraft.x+zoneDraft.w);
  const y = Math.min(zoneDraft.y,zoneDraft.y+zoneDraft.h);
  const w = Math.abs(zoneDraft.w);
  const h = Math.abs(zoneDraft.h);

  if(w>8&&h>8) {
    const z = {
      id:makeId(),
      name:"New Department",
      element:"normal",
      x:Math.round(x),
      y:Math.round(y),
      w:Math.round(w),
      h:Math.round(h),
      color:"#bfe3f4"
    };
    current.zones.push(z);
    select("zone",z.id);
  }

  zoneDraft = null;
  draw();
}

function finishPointer(e) {
  if(e.pointerType==="touch") {
    activePointers.delete(e.pointerId);

    if(activePointers.size===0) {
      pinchStart = null;
    } else {
      pinchStart = null;
      drag = null;
      pan = null;
      return;
    }
  }

  if(drag?.kind==="zoneDraft") finishZoneDraft();
  drag = null;
  pan = null;
}

canvas.addEventListener("pointerup",finishPointer);
canvas.addEventListener("pointercancel",finishPointer);

canvas.addEventListener("lostpointercapture",e => {
  if(e.pointerType==="touch") {
    activePointers.delete(e.pointerId);
    if(activePointers.size<2) pinchStart = null;
  }
});

canvas.addEventListener("contextmenu",e => e.preventDefault());

canvas.addEventListener("wheel",e => {
  e.preventDefault();
  const p = canvasPoint(e);

  if(e.ctrlKey) {
    const factor = Math.exp(-e.deltaY*.01);
    zoomAt(p.x,p.y,scale*factor);
    return;
  }

  offsetX -= e.deltaX;
  offsetY -= e.deltaY;
  draw();
},{passive:false});

function bindPropField(id,key,convert=v=>v) {
  $(id).addEventListener("input",() => {
    if(selected?.kind!=="prop") return;
    const p = selectedObject();
    if(!p) return;

    p[key] = convert($(id).value);
    if(key==="type") p.name = p.type;

    if(key==="sprite") {
      p.sprite = resolveSpriteKey(p.sprite);
      spriteImages[p.sprite] = undefined;
      $("spritePreview").src = spriteUrl(p.sprite);
      $("spritePreviewLabel").textContent = p.sprite;
    }
    draw();
  });
}

bindPropField("editPropName","type",v=>v.trim()||"prop");

$("editPropSprite").addEventListener("change",e => {
  if(selected?.kind!=="prop") return;
  const p = selectedObject();

  if(!knownSprites.includes(e.target.value)) {
    e.target.value = p.sprite;
    setStatus("Choose a sprite from spriteList.js.");
    return;
  }

  p.sprite = e.target.value;
  spriteImages[p.sprite] = undefined;
  $("spritePreview").src = spriteUrl(p.sprite);
  $("spritePreviewLabel").textContent = p.sprite;
  getSprite(p.sprite);
  draw();
});

bindPropField("editPropX","x",Number);
bindPropField("editPropY","y",Number);
bindPropField("editPropW","w",v=>Math.max(1,Number(v)||1));
bindPropField("editPropH","h",v=>Math.max(1,Number(v)||1));
bindPropField("editPropSW","solidW",v=>Math.max(0,Number(v)||0));
bindPropField("editPropSH","solidH",v=>Math.max(0,Number(v)||0));

$("editPropDept").addEventListener("change",e => {
  const p = selectedObject();
  if(selected?.kind==="prop"&&p) p.dept = e.target.value;
});

for(const [id,key,conv] of [
  ["editZoneName","name",v=>v],
  ["editZoneElement","element",v=>v],
  ["editZoneColor","color",v=>v],
  ["editZoneX","x",Number],
  ["editZoneY","y",Number],
  ["editZoneW","w",v=>Math.max(1,Number(v)||1)],
  ["editZoneH","h",v=>Math.max(1,Number(v)||1)]
]) {
  $(id).addEventListener("input",e => {
    if(selected?.kind!=="zone") return;
    selectedObject()[key] = conv(e.target.value);
    renderZoneList();
    draw();
  });
}

$("editSpawnX").addEventListener("input",e => {
  if(selected?.kind==="spawn") {
    current.start.x = clamp(Number(e.target.value)||0,0,current.width);
    draw();
  }
});

$("editSpawnY").addEventListener("input",e => {
  if(selected?.kind==="spawn") {
    current.start.y = clamp(Number(e.target.value)||0,0,current.height);
    draw();
  }
});

$("deleteSelectionBtn").onclick = () => {
  if(selected?.kind!=="prop") return;
  current.props = current.props.filter(p => p.id!==selected.id);
  selected = null;
  showInspector(null);
  draw();
};

$("deleteZoneBtn").onclick = () => {
  if(selected?.kind!=="zone") return;
  current.zones = current.zones.filter(z => z.id!==selected.id);
  selected = null;
  showInspector(null);
  renderZoneList();
  draw();
};

$("addZoneBtn").onclick = () => {
  const z = {
    id:makeId(),
    name:"New Department",
    element:"normal",
    x:100,y:100,w:250,h:180,
    color:"#bfe3f4"
  };
  current.zones.push(z);
  select("zone",z.id);
};

const creator = {
  sprite:"",
  image:null,
  width:140,
  height:100,
  hitW:110,
  hitH:40,
  hitX:0,
  hitY:0,
  drag:null,
  editingType:null
};

function fillSpriteSelect() {
  knownSprites = getKnownSprites();
  const select = $("creatorSprite");
  populateSpriteSelect(select);

  creator.sprite = knownSprites.includes(select.value)
    ? select.value
    : (knownSprites[0]||"");

  select.value = creator.sprite;
  loadCreatorSprite();
}

function loadCreatorSprite() {
  creator.sprite = $("creatorSprite").value;
  creator.image = getSprite(creator.sprite);
  $("creatorSpriteLabel").textContent = creator.sprite || "No sprites found";
  drawCreatorPreview();
}

function drawCreatorPreview() {
  const c = $("creatorCanvas");
  if(!c) return;

  const g = c.getContext("2d");
  g.clearRect(0,0,c.width,c.height);
  g.fillStyle = "#17151d";
  g.fillRect(0,0,c.width,c.height);

  const cx = c.width/2;
  const cy = c.height/2;
  const maxW = c.width*.62;
  const maxH = c.height*.62;

  const fit = Math.min(maxW/Math.max(1,creator.width),maxH/Math.max(1,creator.height));
  const w = creator.width*fit;
  const h = creator.height*fit;
  const left = cx-w/2;
  const top = cy-h/2;

  if(creator.image?.complete&&creator.image.naturalWidth) {
    g.drawImage(creator.image,left,top,w,h);
  } else {
    g.fillStyle = "#716681";
    g.fillRect(left,top,w,h);
    g.fillStyle = "#fff";
    g.font = "12px Arial";
    g.fillText("Sprite preview",left+8,top+20);
  }

  g.strokeStyle = "#f6d96d";
  g.lineWidth = 2;
  g.strokeRect(left,top,w,h);

  const hitW = creator.hitW*fit;
  const hitH = creator.hitH*fit;
  const hitX = cx+creator.hitX*fit-hitW/2;
  const hitY = cy+creator.hitY*fit-hitH/2;

  g.fillStyle = "rgba(255,70,100,.24)";
  g.strokeStyle = "#ff8295";
  g.lineWidth = 2;
  g.fillRect(hitX,hitY,hitW,hitH);
  g.strokeRect(hitX,hitY,hitW,hitH);

  const r = 5;
  for(const [x,y] of [
    [hitX,hitY+hitH/2],
    [hitX+hitW,hitY+hitH/2],
    [hitX+hitW/2,hitY],
    [hitX+hitW/2,hitY+hitH]
  ]) {
    g.fillStyle = "#ff8295";
    g.beginPath();
    g.arc(x,y,r,0,Math.PI*2);
    g.fill();
  }

  $("creatorSizeLabel").textContent =
    `Sprite: ${creator.width} × ${creator.height}px · Hitbox: ${creator.hitW} × ${creator.hitH}px`;
}

function openPropCreator() {
  knownSprites = getKnownSprites();

  if(!knownSprites.length) {
    alert("No sprites were found in spriteList.js.");
    return;
  }

  creator.editingType = null;
  creator.width = 140;
  creator.height = 100;
  creator.hitW = 110;
  creator.hitH = 40;
  creator.hitX = 0;
  creator.hitY = 0;
  creator.drag = null;

  $("creatorType").value = "";
  $("creatorType").disabled = false;
  $("creatorWidth").value = creator.width;
  $("creatorHeight").value = creator.height;
  $("creatorHitW").value = creator.hitW;
  $("creatorHitH").value = creator.hitH;
  $("creatorDept").value = "";
  $("creatorSaveBtn").textContent = "Create Prop";

  $("propCreatorModal").classList.remove("hidden");
  fillSpriteSelect();
  drawCreatorPreview();
}

function closePropCreator() {
  $("propCreatorModal").classList.add("hidden");
  creator.drag = null;
  creator.editingType = null;
  $("creatorType").disabled = false;
}

$("addPropToggle").onclick = openPropCreator;
$("creatorCancelBtn").onclick = closePropCreator;
$("creatorCancelBtn2").onclick = closePropCreator;
$("creatorSprite").onchange = loadCreatorSprite;

for(const [id,key] of [
  ["creatorWidth","width"],
  ["creatorHeight","height"],
  ["creatorHitW","hitW"],
  ["creatorHitH","hitH"]
]) {
  $(id).addEventListener("input",() => {
    creator[key] = Math.max(1,Number($(id).value)||1);
    drawCreatorPreview();
  });
}

function creatorPoint(e) {
  const c = $("creatorCanvas");
  const r = c.getBoundingClientRect();
  return {
    x:(e.clientX-r.left)*c.width/r.width,
    y:(e.clientY-r.top)*c.height/r.height
  };
}

$("creatorCanvas").addEventListener("pointerdown",e => {
  const c = $("creatorCanvas");
  const p = creatorPoint(e);
  const cx = c.width/2;
  const cy = c.height/2;
  const maxW = c.width*.62;
  const maxH = c.height*.62;
  const fit = Math.min(maxW/creator.width,maxH/creator.height);

  const hitW = creator.hitW*fit;
  const hitH = creator.hitH*fit;
  const hx = cx+creator.hitX*fit;
  const hy = cy+creator.hitY*fit;

  const left = hx-hitW/2;
  const right = hx+hitW/2;
  const top = hy-hitH/2;
  const bottom = hy+hitH/2;
  const near = (x,y) => Math.hypot(p.x-x,p.y-y)<13;

  let mode = "move";
  if(near(left,hy)) mode = "left";
  else if(near(right,hy)) mode = "right";
  else if(near(hx,top)) mode = "top";
  else if(near(hx,bottom)) mode = "bottom";

  creator.drag = {
    mode,
    startX:p.x,
    startY:p.y,
    fit,
    left:creator.hitX-creator.hitW/2,
    right:creator.hitX+creator.hitW/2,
    top:creator.hitY-creator.hitH/2,
    bottom:creator.hitY+creator.hitH/2,
    startHitX:creator.hitX,
    startHitY:creator.hitY
  };

  c.setPointerCapture(e.pointerId);
});

$("creatorCanvas").addEventListener("pointermove",e => {
  if(!creator.drag) return;

  const p = creatorPoint(e);
  const d = creator.drag;
  const dx = (p.x-d.startX)/d.fit;
  const dy = (p.y-d.startY)/d.fit;

  if(d.mode==="move") {
    creator.hitX = d.startHitX+dx;
    creator.hitY = d.startHitY+dy;
  }

  if(d.mode==="left") {
    const left = Math.min(d.right-1,d.left+dx);
    creator.hitW = d.right-left;
    creator.hitX = (left+d.right)/2;
  }

  if(d.mode==="right") {
    const right = Math.max(d.left+1,d.right+dx);
    creator.hitW = right-d.left;
    creator.hitX = (d.left+right)/2;
  }

  if(d.mode==="top") {
    const top = Math.min(d.bottom-1,d.top+dy);
    creator.hitH = d.bottom-top;
    creator.hitY = (top+d.bottom)/2;
  }

  if(d.mode==="bottom") {
    const bottom = Math.max(d.top+1,d.bottom+dy);
    creator.hitH = bottom-d.top;
    creator.hitY = (d.top+bottom)/2;
  }

  creator.hitW = Math.max(1,creator.hitW);
  creator.hitH = Math.max(1,creator.hitH);

  $("creatorHitW").value = Math.round(creator.hitW);
  $("creatorHitH").value = Math.round(creator.hitH);
  drawCreatorPreview();
});

$("creatorCanvas").addEventListener("pointerup",() => creator.drag=null);
$("creatorCanvas").addEventListener("pointercancel",() => creator.drag=null);
$("creatorCanvas").addEventListener("lostpointercapture",() => creator.drag=null);

function editCustomProp(type) {
  const d = propDefs.find(p => p.type===type);
  if(!d || !isCustomProp(type)) return;

  creator.editingType = type;
  creator.width = Number(d.w)||140;
  creator.height = Number(d.h)||100;
  creator.hitW = Number(d.solidW)||110;
  creator.hitH = Number(d.solidH)||40;
  creator.hitX = Number(d.solidOffsetX)||0;
  creator.hitY = (Number(d.solidOffsetY)||0)-creator.hitH/2+creator.height/2;
  creator.drag = null;

  $("propCreatorModal").classList.remove("hidden");
  fillSpriteSelect();

  creator.sprite = resolveSpriteKey(d.sprite);
  $("creatorSprite").value = creator.sprite;
  creator.image = getSprite(creator.sprite);

  $("creatorType").value = d.type;
  $("creatorType").disabled = true;
  $("creatorWidth").value = creator.width;
  $("creatorHeight").value = creator.height;
  $("creatorHitW").value = creator.hitW;
  $("creatorHitH").value = creator.hitH;
  $("creatorDept").value = d.dept||"";
  $("creatorSaveBtn").textContent = "Save Changes";
  $("creatorSpriteLabel").textContent = creator.sprite;

  drawCreatorPreview();
  setStatus(`Editing custom prop: ${type}.`);
}

function deleteCustomProp(type) {
  if(!isCustomProp(type)) {
    alert("Built-in props cannot be deleted.");
    return;
  }

  if(!propDefs.some(p => p.type===type)) return;

  const copiesInLayouts = layouts.reduce(
    (total,layout) => total+(layout.props||[]).filter(p => p.type===type).length,
    0
  );

  const copiesInCurrent = current
    ? current.props.filter(p => p.type===type).length
    : 0;

  const totalCopies = Math.max(copiesInLayouts,copiesInCurrent);

  if(!confirm(
    `Delete "${type}"?\n\n`+
    `This will permanently remove:\n`+
    `• The custom prop definition\n`+
    `• Every placed copy in every saved layout\n`+
    `• Every placed copy in the current map\n\n`+
    `Copies found: ${totalCopies}\n\n`+
    `This cannot be undone.`
  )) return;

  propDefs = propDefs.filter(p => p.type!==type);

  for(const layout of layouts) {
    layout.props = (layout.props||[]).filter(p => p.type!==type);
  }

  if(current) {
    current.props = current.props.filter(p => p.type!==type);
  }

  if(activePropType===type) {
    activePropType = propDefs[0]?.type||"";
  }

  if(selected?.kind==="prop") {
    const stillExists = current?.props.some(p => p.id===selected.id);
    if(!stillExists) {
      selected = null;
      showInspector(null);
    }
  }

  if(creator.editingType===type) closePropCreator();

  persist();
  renderPropList();
  renderLayoutSelect();
  renderZoneList();
  draw();

  setStatus(`Deleted ${type} and all ${totalCopies} placed copies.`);
}

$("creatorSaveBtn").onclick = () => {
  const editing = creator.editingType;
  const type = editing || $("creatorType").value.trim().replace(/\s+/g,"_");

  if(!type) {
    alert("Enter a prop ID.");
    return;
  }

  if(!creator.sprite||!knownSprites.includes(creator.sprite)) {
    alert("Choose a sprite from the sprite list.");
    return;
  }

  if(!isCustomProp(type)) {
    alert("That ID belongs to a built-in prop. Choose another ID.");
    return;
  }

  const existing = propDefs.find(p => p.type===type);

  if(!editing && existing) {
    alert("A prop with that ID already exists.");
    return;
  }

  const def = {
    type,
    sprite:resolveSpriteKey(creator.sprite),
    w:Math.max(1,Math.round(creator.width)),
    h:Math.max(1,Math.round(creator.height)),
    solidW:Math.max(0,Math.round(creator.hitW)),
    solidH:Math.max(0,Math.round(creator.hitH)),
    solidOffsetX:Math.round(creator.hitX),
    solidOffsetY:Math.round(creator.hitY+creator.hitH/2-creator.height/2),
    dept:$("creatorDept").value
  };

  if(editing) {
    const index = propDefs.findIndex(p => p.type===editing);

    if(index<0) {
      alert("This custom prop no longer exists.");
      return;
    }

    propDefs[index] = def;

    for(const layout of layouts) {
      layout.props = (layout.props||[]).map(p => {
        if(p.type!==editing) return p;
        return {...p,...def,id:p.id,x:p.x,y:p.y};
      });
    }

    if(current) {
      current.props = current.props.map(p => {
        if(p.type!==editing) return p;
        return {...p,...def,id:p.id,x:p.x,y:p.y};
      });
    }

    setStatus(`Updated ${type} and all its placed copies.`);
  } else {
    propDefs.push(def);
    setStatus(`Created ${type}. Click the map to place it.`);
  }

  activePropType = type;
  creator.editingType = null;
  $("creatorType").disabled = false;

  persist();
  renderPropList();
  closePropCreator();
  setTool("place");
};

$("newLayoutBtn").onclick = () => {
  current = freshDefaultLayout();
  current.name = "New Store Layout";
  selected = null;
  syncMetaFields();
  showInspector(null);
  renderZoneList();
  draw();
  setStatus("Created a new layout from the starter template.");
};

$("saveBtn").onclick = saveCurrent;
$("exportBtn").onclick = exportLayouts;

$("importInput").onchange = e => {
  if(e.target.files[0]) importLayouts(e.target.files[0]);
  e.target.value = "";
};

$("layoutSelect").onchange = e => loadLayout(e.target.value);

$("layoutName").oninput = () => {
  current.name = $("layoutName").value;
};

$("mapWidth").onchange = updateCurrentLayoutMeta;
$("mapHeight").onchange = updateCurrentLayoutMeta;

$("zoomInBtn").onclick = () => {
  scale = clamp(scale*1.15,.25,4);
  draw();
};

$("zoomOutBtn").onclick = () => {
  scale = clamp(scale/1.15,.25,4);
  draw();
};

$("fitBtn").onclick = () => {
  scale = 1;
  offsetX = 0;
  offsetY = 0;
  draw();
};

$("deletePresetBtn").onclick = () => {
  if(!current||!confirm(`Delete saved preset “${current.name}”?`)) return;

  layouts = layouts.filter(l => l.id!==current.id);
  persist();
  renderLayoutSelect();

  current = freshDefaultLayout();
  selected = null;
  syncMetaFields();
  showInspector(null);
  renderZoneList();
  draw();
};

document.querySelectorAll(".tool").forEach(b => {
  b.onclick = () => setTool(b.dataset.tool);
});

document.addEventListener("keydown",e => {
  if(e.key==="Delete"||e.key==="Backspace") {
    const tag = document.activeElement?.tagName;
    if(tag==="INPUT"||tag==="SELECT"||tag==="TEXTAREA") return;

    if(selected?.kind==="prop") $("deleteSelectionBtn").click();
    else if(selected?.kind==="zone") $("deleteZoneBtn").click();
  }

  if(e.key==="Escape") {
    zoneDraft = null;
    drag = null;
    pan = null;
    draw();
  }
});

function init() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)||"null");

    if(stored) {
      if(Array.isArray(stored.propDefs)&&stored.propDefs.length) {
        propDefs = stored.propDefs.map(normalizePropDef);
      } else {
        propDefs = DEFAULT_PROPS.map(normalizePropDef);
      }

      layouts = (stored.layouts||[]).map(normalizeLayout);
      persist();
    }
  } catch(e) {
    console.warn("Could not load saved editor data:",e);
    layouts = [];
    propDefs = DEFAULT_PROPS.map(normalizePropDef);
  }

  if(!layouts.length) layouts = [freshDefaultLayout()];

  current = normalizeLayout(layouts[0]);

  syncMetaFields();
  renderLayoutSelect();
  renderPropList();
  renderZoneList();
  showInspector(null);
  loadAllSpriteThumbs();
  draw();
  setTool("select");
}

init();
