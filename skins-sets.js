(() => {
  "use strict";
  const API="https://rustlogix-api.gnavapalma1.workers.dev/api";
  const slots=[
    {key:"facemask",label:"Máscara facial",short:"metal.facemask",terms:["facemask","face mask","metal facemask"]},
    {key:"hoodie",label:"Sudadera",short:"hoodie",terms:["hoodie"]},
    {key:"jacket",label:"Chaqueta",short:"jacket",terms:["jacket"]},
    {key:"chest",label:"Pechera de HQ",short:"metal.plate.torso",terms:["metal chestplate","metal plate torso","chestplate","metal.plate"]},
    {key:"pants",label:"Pantalones",short:"pants",terms:["pants","trousers"]},
    {key:"boots",label:"Botas",short:"shoes.boots",terms:["boots","boot"]}
  ];
  const toggle=document.getElementById("skins-sets-toggle"), section=document.getElementById("skins-sets-section"), itemSection=document.getElementById("skins-item-section"), catalog=document.getElementById("skins-catalog-section"), grid=document.getElementById("skins-sets-grid"), count=document.getElementById("skins-sets-count"), filter=document.getElementById("skins-sets-filter"), status=document.getElementById("skins-status");
  const viewerModal=document.getElementById("skin-3d-modal"),viewerCanvas=document.getElementById("skin-3d-canvas"),viewerStatus=document.getElementById("skin-3d-status"),viewerTitle=document.getElementById("skin-3d-title"),viewerPieceSelect=document.getElementById("skin-3d-piece-select");
  if(!toggle||!section||!grid)return;
  let sets=[],loaded=false,loading=false,sortMode="cheap",activeSet=null;
  const cacheKey="rustlogix_clothing_sets_v3";
  const norm=s=>String(s||"").toLocaleLowerCase("en").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[_-]+/g," ").replace(/\s+/g," ").trim();
  async function getAll(short){const first=await fetch(API+"/items/"+encodeURIComponent(short)+"/skins?page=1&per_page=200");if(!first.ok)throw Error(short);const data=await first.json();let rows=Array.isArray(data.results)?data.results:[];const pages=Math.max(1,Number(data.pages)||1);for(let p=2;p<=pages;p++){const r=await fetch(API+"/items/"+encodeURIComponent(short)+"/skins?page="+p+"&per_page=200");if(r.ok){const d=await r.json();if(Array.isArray(d.results))rows.push(...d.results);}}return rows;}
  function baseName(name,slot){let n=norm(name);for(const term of slot.terms.slice().sort((a,b)=>b.length-a.length)){const t=norm(term);if(n.endsWith(" "+t))n=n.slice(0,-t.length-1).trim();else if(n===t)n="";}return n.replace(/\b(skin|set|collection)\b/g,"").replace(/[\s:|–—-]+$/g,"").trim();}
  function title(s){return s.split(" ").filter(Boolean).map(x=>x[0].toUpperCase()+x.slice(1)).join(" ");}
  function money(cents){if(cents==null||!Number.isFinite(Number(cents)))return "Sin precio";return new Intl.NumberFormat("es-CL",{style:"currency",currency:"USD",minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(cents)/100);}
  function esc(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  function isDropSkin(skin){
    const name=norm([skin.name,skin.market_hash_name,skin.description,skin.tags].filter(Boolean).join(" "));
    const source=norm([skin.source,skin.category,skin.collection,skin.origin,skin.type,skin.item_type,skin.rarity].filter(Boolean).join(" "));
    return Boolean(skin.is_drop||skin.isDrop||skin.drop===true||/\b(twitch|kick|rustmas|rivals|streamer|drop reward|drop exclusive)\b/.test(name+" "+source));
  }
  function isMarketable(skin){
    return skin.marketable===true && skin.price!=null && Number.isFinite(Number(skin.price)) && Number(skin.price)>0 && !isDropSkin(skin);
  }
  function priceData(set){const entries=slots.map(slot=>({slot,piece:set.pieces[slot.key]}));const priced=entries.filter(x=>x.piece&&x.piece.price!=null&&Number.isFinite(Number(x.piece.price)));const total=priced.reduce((sum,x)=>sum+Number(x.piece.price),0);return {entries,priced,total,complete:entries.every(x=>x.piece)&&priced.length===slots.length};}
  async function load(){if(loading||loaded)return;loading=true;grid.innerHTML='<div class="skins-empty">Buscando skins de las seis piezas…</div>';try{let raw=null;try{const c=JSON.parse(localStorage.getItem(cacheKey)||"null");if(c&&Date.now()-c.time<21600000)raw=c.data;}catch(_){}if(!raw){const results=await Promise.all(slots.map(async slot=>({slot,skins:await getAll(slot.short)})));raw=results.map(x=>({key:x.slot.key,skins:x.skins.map(s=>({name:s.name||"",icon:s.icon_url_large||s.icon_url||"",market:s.market_hash_name||s.name||"",price:s.price??null,marketable:s.marketable===true||s.marketable===1||s.is_marketable===true,tradable:s.tradable===true||s.tradable===1,is_drop:s.is_drop??s.isDrop??s.drop??false,source:s.source||"",category:s.category||"",collection:s.collection||"",origin:s.origin||"",type:s.type||"",item_type:s.item_type||"",rarity:s.rarity||"",description:s.description||"",tags:s.tags||""})).filter(isMarketable)}));try{localStorage.setItem(cacheKey,JSON.stringify({time:Date.now(),data:raw}));}catch(_){}}const grouped=new Map();for(const row of raw){const slot=slots.find(s=>s.key===row.key);if(!slot)continue;for(const skin of row.skins||[]){const base=baseName(skin.name,slot);if(!base||base.length<3)continue;const id=norm(base);if(!grouped.has(id))grouped.set(id,{id,name:title(base),pieces:{}});const g=grouped.get(id);if(!g.pieces[slot.key]||skin.icon)g.pieces[slot.key]={...skin,slot:slot.label};}}sets=[...grouped.values()].filter(g=>Object.keys(g.pieces).length>=2&&!["blue","green","black"].includes(norm(g.name))).sort((a,b)=>a.name.localeCompare(b.name));loaded=true;render();if(status)status.textContent="Catálogo de conjuntos cargado. Solo se muestran piezas vendibles y con precio; se excluyen drops.";}catch(e){grid.innerHTML='<div class="skins-empty">No se pudieron cargar los conjuntos. Puedes seguir usando el buscador normal.</div>';count.textContent="ERROR AL CARGAR";if(status)status.textContent="No se pudo consultar el catálogo de conjuntos.";}finally{loading=false;}}
  async function loadSelectedSetPiece(){
    if(!activeSet||!viewerPieceSelect||!viewerModal||viewerModal.hidden)return;
    const piece=activeSet.pieces[viewerPieceSelect.value];
    const slot=slots.find(x=>x.key===viewerPieceSelect.value);
    if(!piece||!slot)return;
    viewerTitle.textContent=activeSet.name+" · "+slot.label;
    viewerStatus.hidden=false;viewerStatus.textContent="Preparando el modelo 3D…";
    try{
      if(!window.RustLogixSkinViewer){
        await new Promise((resolve,reject)=>{
          const started=Date.now();
          const check=()=>{if(window.RustLogixSkinViewer)return resolve();if(Date.now()-started>12000)return reject(Error("El visor 3D no terminó de cargar."));setTimeout(check,100);};
          check();
        });
      }
      await window.RustLogixSkinViewer.open({canvas:viewerCanvas,status:viewerStatus,skinName:piece.name,shortName:slot.short});
    }catch(error){
      viewerStatus.hidden=false;viewerStatus.textContent="No se pudo iniciar el visor 3D. Recarga la página e inténtalo de nuevo.";console.error(error);
    }
  }
  async function openSetSkin3D(set){
    if(!viewerModal||!viewerCanvas||!viewerStatus||!viewerTitle||!viewerPieceSelect)return;
    activeSet=set;
    viewerPieceSelect.replaceChildren();
    for(const slot of slots){
      const piece=set.pieces[slot.key];
      if(!piece)continue;
      const option=document.createElement("option");
      option.value=slot.key;option.textContent=slot.label+" — "+piece.name;
      viewerPieceSelect.append(option);
    }
    viewerModal.hidden=false;document.body.classList.add("skin-3d-open");
    await loadSelectedSetPiece();
  }
  function closeSetSkin3D(){
    if(!viewerModal)return;
    viewerModal.hidden=true;document.body.classList.remove("skin-3d-open");activeSet=null;
    if(window.RustLogixSkinViewer)window.RustLogixSkinViewer.close();
  }
  function render(){
    const q=norm(filter?.value||"");
    const shown=sets.filter(s=>!q||norm(s.name).includes(q));
    shown.sort((a,b)=>{const ap=priceData(a),bp=priceData(b);if(sortMode==="expensive")return bp.total-ap.total||a.name.localeCompare(b.name);if(sortMode==="name")return a.name.localeCompare(b.name);return ap.total-bp.total||a.name.localeCompare(b.name);});
    count.textContent=shown.length+" CONJUNTOS";grid.replaceChildren();
    if(!shown.length){grid.innerHTML='<div class="skins-empty">No encontramos conjuntos con ese nombre.</div>';return;}
    for(const set of shown){
      const card=document.createElement("article");card.className="skins-set-card";
      const data=priceData(set),available=data.entries.filter(x=>x.piece).length;
      const totalLabel=data.complete?"PRECIO DEL CONJUNTO COMPLETO":"SUBTOTAL DE PIEZAS CON PRECIO";
      const totalNote=data.complete?"6 de 6 piezas con precio":"Solo incluye piezas vendibles con precio";
      const pieces=data.entries.map(({slot,piece})=>{
        if(!piece)return '<div class="skins-set-piece missing">Pieza no encontrada<br>'+esc(slot.label)+'</div>';
        const img=piece.icon?'<img loading="lazy" src="'+esc(piece.icon)+'" alt="">':'<div class="skins-set-piece missing">Sin imagen</div>';
        const marketUrl="https://steamcommunity.com/market/listings/252490/"+encodeURIComponent(piece.market||piece.name||"");
        return '<div class="skins-set-piece">'+img+'<strong>'+esc(slot.label)+'</strong><small>'+esc(piece.name)+'</small><b class="skins-piece-price">'+esc(money(piece.price))+'</b>'+(piece.market||piece.name?'<a class="skins-piece-market" href="'+esc(marketUrl)+'" target="_blank" rel="noopener noreferrer">VER PIEZA EN STEAM ↗</a>':'')+'</div>';
      }).join("");
      card.innerHTML='<div class="skins-set-title"><h3>'+esc(set.name)+'</h3><span>'+available+'/6 PIEZAS</span></div><div class="skins-set-total"><small>'+totalLabel+'</small><strong>'+money(data.total)+'</strong><span>'+totalNote+'</span></div><button class="skin-view-3d skin-set-view-3d" type="button" data-set-view-3d data-set-id="'+esc(set.id)+'">VER CONJUNTO EN 3D</button><div class="skins-set-pieces">'+pieces+'</div>';
      grid.append(card);
    }
  }
  grid.addEventListener("click",event=>{
    const button=event.target.closest("[data-set-view-3d]");
    if(!button)return;
    const set=sets.find(item=>item.id===button.dataset.setId);
    if(set)openSetSkin3D(set);
  });
  viewerModal?.addEventListener("click",event=>{if(event.target.closest("[data-skin-3d-close]"))closeSetSkin3D();});
  viewerPieceSelect?.addEventListener("change",loadSelectedSetPiece);
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&viewerModal&&!viewerModal.hidden)closeSetSkin3D();});
  toggle.addEventListener("change",()=>{const active=toggle.checked;section.hidden=!active;itemSection.hidden=active;if(catalog)catalog.hidden=true;if(active)load();});
  filter?.addEventListener("input",render);
  document.getElementById("skins-sets-sort")?.addEventListener("change",e=>{sortMode=e.target.value;render();});
})();