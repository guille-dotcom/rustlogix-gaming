(() => {
  "use strict";
  const API="https://rustlogix-api.gnavapalma1.workers.dev/api";
  const slots=[
    {key:"facemask",label:"Máscara facial",short:"metal.facemask",terms:["facemask","face mask","metal facemask"]},
    {key:"hoodie",label:"Sudadera",short:"hoodie",terms:["hoodie"]},
    {key:"jacket",label:"Chaqueta",short:"jacket",terms:["jacket"]},
    {key:"chest",label:"Pechera de HQ",short:"metal.plate.torso",terms:["metal chest plate","metal chestplate","metal plate torso","chestplate","metal.plate"]},
    {key:"roadsignjacket",label:"Chaleco Road Sign",short:"roadsign.jacket",terms:["roadsign vest","road sign vest","roadsign jacket","road sign jacket"]},
    {key:"pants",label:"Pantalones",short:"pants",terms:["pants","trousers"]},
    {key:"roadsign",label:"Pantalón Road Sign",short:"roadsign.kilt",terms:["roadsign pants","road sign pants","roadsign kilt","road sign kilt","roadsign","road sign"]},
    {key:"gloves",label:"Guantes Road Sign",short:"roadsign.gloves",terms:["roadsign gloves","road sign gloves"]},
    {key:"boots",label:"Botas",short:"shoes.boots",terms:["boots","boot"]}
  ];
  const toggle=document.getElementById("skins-sets-toggle"), section=document.getElementById("skins-sets-section"), itemSection=document.getElementById("skins-item-section"), catalog=document.getElementById("skins-catalog-section"), grid=document.getElementById("skins-sets-grid"), count=document.getElementById("skins-sets-count"), filter=document.getElementById("skins-sets-filter"), status=document.getElementById("skins-status");
  if(!toggle||!section||!grid)return;
  let sets=[],loaded=false,loading=false,sortMode="cheap",activeSet=null;
  const cacheKey="rustlogix_clothing_sets_v6";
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
  async function load(){if(loading||loaded)return;loading=true;grid.innerHTML='<div class="skins-empty">Buscando skins de las nueve piezas…</div>';try{let raw=null;try{const c=JSON.parse(localStorage.getItem(cacheKey)||"null");if(c&&Date.now()-c.time<21600000)raw=c.data;}catch(_){}if(!raw){const results=await Promise.all(slots.map(async slot=>({slot,skins:await getAll(slot.short)})));raw=results.map(x=>({key:x.slot.key,skins:x.skins.map(s=>({name:s.name||"",icon:s.icon_url_large||s.icon_url||"",market:s.market_hash_name||s.name||"",price:s.price??null,item_collection:s.item_collection||s.collection||"",marketable:s.marketable===true||s.marketable===1||s.is_marketable===true,tradable:s.tradable===true||s.tradable===1,is_drop:s.is_drop??s.isDrop??s.drop??false,source:s.source||"",category:s.category||"",collection:s.collection||"",origin:s.origin||"",type:s.type||"",item_type:s.item_type||"",rarity:s.rarity||"",description:s.description||"",tags:s.tags||""})).filter(s=>!isDropSkin(s))}));try{localStorage.setItem(cacheKey,JSON.stringify({time:Date.now(),data:raw}));}catch(_){}}const grouped=new Map();for(const row of raw){const slot=slots.find(s=>s.key===row.key);if(!slot)continue;for(const skin of row.skins||[]){const collection=String(skin.item_collection||"").trim();const base=collection||baseName(skin.name,slot);if(!base||base.length<3)continue;const id=norm(base);if(!grouped.has(id))grouped.set(id,{id,name:collection||title(base),pieces:{}});const g=grouped.get(id);if(!g.pieces[slot.key]||skin.icon)g.pieces[slot.key]={...skin,slot:slot.label};}}sets=[...grouped.values()].filter(g=>Object.keys(g.pieces).length>=2&&!["blue","green","black"].includes(norm(g.name))).sort((a,b)=>a.name.localeCompare(b.name));loaded=true;render();if(status)status.textContent="Catálogo de conjuntos cargado. Se muestran las piezas encontradas, aunque no tengan precio; se excluyen drops.";}catch(e){grid.innerHTML='<div class="skins-empty">No se pudieron cargar los conjuntos. Puedes seguir usando el buscador normal.</div>';count.textContent="ERROR AL CARGAR";if(status)status.textContent="No se pudo consultar el catálogo de conjuntos.";}finally{loading=false;}}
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
      const totalNote=data.complete?"9 de 9 piezas con precio":"Incluye las piezas encontradas; el subtotal suma solo las que tienen precio";
      const pieces=data.entries.map(({slot,piece})=>{
        if(!piece)return '<div class="skins-set-piece missing">Pieza no encontrada<br>'+esc(slot.label)+'</div>';
        const img=piece.icon?'<img loading="lazy" src="'+esc(piece.icon)+'" alt="">':'<div class="skins-set-piece missing">Sin imagen</div>';
        const marketUrl="https://steamcommunity.com/market/listings/252490/"+encodeURIComponent(piece.market||piece.name||"");
        return '<div class="skins-set-piece">'+img+'<strong>'+esc(slot.label)+'</strong><small>'+esc(piece.name)+'</small><b class="skins-piece-price">'+esc(money(piece.price))+'</b>'+(piece.market||piece.name?'<a class="skins-piece-market" href="'+esc(marketUrl)+'" target="_blank" rel="noopener noreferrer">VER PIEZA EN STEAM ↗</a>':'')+'</div>';
      }).join("");
      card.innerHTML='<div class="skins-set-title"><h3>'+esc(set.name)+'</h3><span>'+available+'/9 PIEZAS</span></div><button type="button" class="skin-view-3d skin-set-view-3d">VER PRENDAS POR SEPARADO EN 3D</button><div class="skins-set-total"><small>'+totalLabel+'</small><strong>'+money(data.total)+'</strong><span>'+totalNote+'</span></div><div class="skins-set-pieces">'+pieces+'</div>';
      card.querySelector(".skin-set-view-3d").addEventListener("click",()=>openSetViewer(set));
      grid.append(card);
    }
  }
  async function openSetViewer(set){
    const pieces=slots.map(slot=>{const piece=set.pieces[slot.key];return piece?{name:piece.name,shortName:slot.short,label:slot.label}:null;}).filter(Boolean);
    const modal=document.getElementById("set-3d-modal");
    const canvas=document.getElementById("set-3d-canvas");
    const viewerStatus=document.getElementById("set-3d-status");
    const viewerTitle=document.getElementById("set-3d-title");
    const pieceList=document.getElementById("set-3d-piece-list");
    if(!modal||!canvas||!viewerStatus||!viewerTitle||!pieceList){
      console.error("RustLogix: faltan elementos del modal 3D.");
      alert("No se encuentra la ventana del visor 3D. Recarga la página con Ctrl+F5.");
      return;
    }
    modal.hidden=false;
    document.body.classList.add("skin-3d-open");
    viewerTitle.textContent=set.name+" · PRENDAS INDEPENDIENTES";
    viewerStatus.hidden=false;
    viewerStatus.textContent="Iniciando visor 3D…";
    pieceList.replaceChildren();
    try{
      if(!window.RustLogixOutfitViewer)await import("./skins-outfit-3d.js?v=5");
      if(!window.RustLogixOutfitViewer)throw new Error("El motor 3D no se ha registrado en la página.");
      await window.RustLogixOutfitViewer.open({canvas,status:viewerStatus,title:viewerTitle,pieces,list:pieceList});
    }catch(error){
      console.error("RustLogix visor de conjuntos:",error);
      viewerStatus.hidden=false;
      viewerStatus.textContent="Error al iniciar el visor 3D: "+(error.message||"fallo desconocido");
    }
  }
  const closeSetViewer=()=>{const modal=document.getElementById("set-3d-modal");if(modal){modal.hidden=true;document.body.classList.remove("skin-3d-open");}window.RustLogixOutfitViewer?.close();};
  document.querySelectorAll("[data-set-3d-close]").forEach(node=>node.addEventListener("click",closeSetViewer));
  document.addEventListener("keydown",event=>{if(event.key==="Escape")closeSetViewer();});
  toggle.addEventListener("change",()=>{const active=toggle.checked;section.hidden=!active;itemSection.hidden=active;if(catalog)catalog.hidden=true;if(active)load();});
  filter?.addEventListener("input",render);
  document.getElementById("skins-sets-sort")?.addEventListener("change",e=>{sortMode=e.target.value;render();});
})();