const toggle = document.querySelector(".menu-toggle");
const nav = document.querySelector(".nav");
toggle?.addEventListener("click", () => {
  const open = nav.classList.toggle("open");
  toggle.setAttribute("aria-expanded", String(open));
});
nav?.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
  nav.classList.remove("open");
  toggle?.setAttribute("aria-expanded", "false");
}));

/* RUSTLOGIX — NOTICIAS AGRUPADAS POR JUEGO */
const statusEl = document.querySelector("#news-status");
const refreshButton = document.querySelector("#refresh-news");
const MAX_AGE_DAYS = 60;

/* Consultas más amplias: el filtrado de antigüedad se hace después,
   para no depender del operador when: de Google Noticias. */
const feeds = [
  { group:"rust", game:"RUST", query:'Rust Facepunch game update wipe survival', label:"SUPERVIVENCIA", image:"image-rust" },
  { group:"lol", game:"LEAGUE OF LEGENDS", query:'League of Legends Riot Games parche campeones esports', label:"MOBA / COMPETITIVO", image:"image-lol" },
  { group:"other", game:"VALORANT", query:'VALORANT Riot Games update esports', label:"FPS", image:"image-lol" },
  { group:"other", game:"FORTNITE", query:'Fortnite Epic Games update esports', label:"BATTLE ROYALE", image:"image-setup" },
  { group:"other", game:"MINECRAFT", query:'Minecraft Mojang update news', label:"SANDBOX", image:"image-rust" },
  { group:"other", game:"GRAND THEFT AUTO", query:'Grand Theft Auto GTA Rockstar Games', label:"MUNDO ABIERTO", image:"image-setup" },
  { group:"gaming", game:"GAMING", query:'videojuegos industria gaming eventos esports', label:"INDUSTRIA", image:"image-setup" }
];

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
function cleanText(value) {
  const node=document.createElement("div");
  node.innerHTML=value || "";
  return (node.textContent || "").replace(/\s+/g," ").trim();
}
function dateLabel(value) {
  const date=new Date(value);
  if(Number.isNaN(date.getTime())) return "FECHA NO DISPONIBLE";
  return new Intl.DateTimeFormat("es-CL",{day:"2-digit",month:"short",year:"numeric"}).format(date).toUpperCase();
}
async function fetchWithTimeout(url, ms=11000) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),ms);
  try {
    const response=await fetch(url,{signal:controller.signal,cache:"no-store"});
    if(!response.ok) throw new Error("HTTP "+response.status);
    return response;
  } finally {
    clearTimeout(timer);
  }
}
function normalizeItems(items, feed) {
  return items.map(item=>({
    title:item.title || "",
    description:item.description || item.content || "",
    link:item.link || "",
    pubDate:item.pubDate || item.published || item.isoDate || "",
    source:item.author || item.source || feed.game,
    game:feed.game, group:feed.group, label:feed.label, image:feed.image
  }));
}
function parseRSS(xmlText, feed) {
  const xml=new DOMParser().parseFromString(xmlText,"text/xml");
  if(xml.querySelector("parsererror")) throw new Error("Respuesta RSS no válida");
  const items=Array.from(xml.querySelectorAll("item")).map(item=>({
    title:item.querySelector("title")?.textContent || "",
    description:item.querySelector("description")?.textContent || "",
    link:item.querySelector("link")?.textContent || "",
    pubDate:item.querySelector("pubDate")?.textContent || "",
    source:item.querySelector("source")?.textContent || feed.game
  }));
  return normalizeItems(items,feed);
}
async function fetchFeed(feed) {
  const rssUrl="https://news.google.com/rss/search?q="+encodeURIComponent(feed.query)+"&hl=es-419&gl=CL&ceid=CL:es-419";
  const attempts = [
    async () => {
      const url="https://api.rss2json.com/v1/api.json?rss_url="+encodeURIComponent(rssUrl);
      const response=await fetchWithTimeout(url,9000);
      const data=await response.json();
      if(data.status!=="ok" || !Array.isArray(data.items)) throw new Error("RSS2JSON sin resultados válidos");
      return normalizeItems(data.items,feed);
    },
    async () => {
      const url="https://api.allorigins.win/raw?url="+encodeURIComponent(rssUrl);
      const response=await fetchWithTimeout(url,9000);
      return parseRSS(await response.text(),feed);
    },
    async () => {
      const url="https://corsproxy.io/?url="+encodeURIComponent(rssUrl);
      const response=await fetchWithTimeout(url,9000);
      return parseRSS(await response.text(),feed);
    }
  ];
  // Probar los servicios al mismo tiempo y usar el primero que responda.
  // Así una fuente lenta no obliga a esperar a que fallen las anteriores.
  return Promise.any(attempts.map(attempt=>attempt()));
}
function recentUnique(items) {
  const cutoff=Date.now()-MAX_AGE_DAYS*24*60*60*1000;
  const seen=new Set();
  return items.filter(item=>{
    const time=new Date(item.pubDate).getTime();
    if(!item.title || !item.link || !/^https?:\/\//i.test(item.link) ||
       !Number.isFinite(time) || time<cutoff || time>Date.now()+86400000) return false;
    const key=cleanText(item.title).toLowerCase();
    if(seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a,b)=>new Date(b.pubDate)-new Date(a.pubDate));
}
function bindNewsImages(root=document) {
  root.querySelectorAll(".news-card-image").forEach(img=>{
    if(img.dataset.fallbackBound==="1") return;
    img.dataset.fallbackBound="1";
    img.addEventListener("error",()=>{
      const original=img.dataset.originalSrc || img.src;
      const attempt=Number(img.dataset.fallbackAttempt || "0");
      const clean=original.replace(/^https?:\/\//i,"");
      const encoded=encodeURIComponent(clean);
      const alternatives=[
        "https://images.weserv.nl/?url="+encoded+"&output=webp",
        "https://wsrv.nl/?url="+encoded+"&output=webp"
      ];
      if(attempt<alternatives.length) {
        img.dataset.fallbackAttempt=String(attempt+1);
        img.src=alternatives[attempt];
      } else {
        const frame=img.closest(".card-image");
        img.remove();
        frame?.classList.remove("has-news-image");
        frame?.classList.add("image-unavailable");
      }
    });
  });
}
function card(item) {
  const title=escapeHTML(cleanText(item.title));
  const desc=escapeHTML(cleanText(item.description).slice(0,160));
  const link=/^https?:\/\//i.test(item.link || "") ? escapeHTML(item.link) : "#";
  const image=item.image&&/^https?:\/\//i.test(item.image)
    ? `<img class="news-card-image" src="${escapeHTML(item.image)}" data-original-src="${escapeHTML(item.image)}" alt="${title}" loading="lazy">`
    : "";
  const imageClass=image ? " has-news-image" : " image-unavailable";
  return `<article class="feature-card live-news-card">
    <div class="card-image${imageClass}">${image}<span class="tag">${escapeHTML(item.label)}</span></div>
    <div class="card-body"><div class="card-meta">${escapeHTML(item.source || item.game)} <span>•</span> ${dateLabel(item.pubDate)}</div>
    <h3>${title}</h3><p>${desc || "Abre la noticia original para conocer todos los detalles."}</p>
    <a class="read-link" href="${link}" target="_blank" rel="noopener noreferrer">Leer noticia <span>↗</span></a></div></article>`;
}
function renderGrid(selector,items,emptyMessage) {
  const el=document.querySelector(selector);
  if(!el) return;
  el.innerHTML=items.length ? items.slice(0,6).map(card).join("") : `<p class="news-empty">${emptyMessage}</p>`;
  bindNewsImages(el);
}
function renderOtherGames(items) {
  const root=document.querySelector("#news-other-games");
  if(!root) return;
  const games=["VALORANT","FORTNITE","MINECRAFT","GRAND THEFT AUTO"];
  root.innerHTML=games.map(game=>{
    const list=items.filter(item=>item.game===game).slice(0,3);
    return `<div class="other-game-block"><div class="other-game-heading"><h4>${game}</h4><span>${list.length} NOTICIAS</span></div><div class="news-grid">${list.length?list.map(card).join(""):'<p class="news-empty">No hay noticias recientes de este juego.</p>'}</div></div>`;
  }).join("");
  bindNewsImages(root);
}

async function loadDrops() {
  const root=document.querySelector("#rust-drops-live");
  const updated=document.querySelector("#drops-updated");
  if(!root) return;
  try {
    const response=await fetch("drops.json?ts="+Date.now(),{cache:"no-store"});
    if(!response.ok) throw new Error("No hay datos publicados todavía");
    const data=await response.json();
    const platforms=Array.isArray(data.platforms)?data.platforms:[];
    const visible=platforms.filter(platform=>platform.status==="active"||platform.status==="upcoming");
    if(!visible.length) {
      root.innerHTML='<p class="news-empty">No hay campañas activas ni próximas en este momento. Volveremos a comprobarlo automáticamente.</p>';
      if(updated) updated.textContent="SIN CAMPAÑAS ACTIVAS";
      return;
    }
    root.innerHTML=visible.map(platform=>{
      const state=platform.status==="active"?"ACTIVO":"PRÓXIMAMENTE";
      const stateClass=platform.status==="active"?"is-active":"is-upcoming";
      const dateText=platform.startChile&&platform.endChile
        ? escapeHTML(platform.startChile+" — "+platform.endChile+" (Chile)")
        : "Fechas oficiales no disponibles";
      const rewards=(platform.drops||[]).map(drop=>{
        const image=drop.image&&/^https?:\/\//i.test(drop.image)
          ? '<img src="'+escapeHTML(drop.image)+'" alt="" loading="lazy">'
          : '<span class="reward-placeholder">✦</span>';
        return '<li class="reward-tile">'+image+'<span class="reward-info"><strong>'+escapeHTML(drop.name)+'</strong><small>'+escapeHTML(drop.watch||"Tiempo no indicado")+'</small></span></li>';
      }).join("");
      return '<article class="drops-platform '+escapeHTML(platform.id)+'-drops"><div class="drops-platform-top"><span class="drops-platform-name">'+escapeHTML(platform.label)+'</span><span class="drops-state '+stateClass+'"><i></i>'+state+'</span></div><h5>'+escapeHTML(platform.campaign)+'</h5><p class="drops-dates">'+dateText+'</p><ul class="drops-rewards">'+rewards+'</ul><a class="drops-link" href="'+escapeHTML(platform.url)+'" target="_blank" rel="noopener noreferrer">VER CAMPAÑA Y STREAMERS ↗</a></article>';
    }).join("");
    if(updated) updated.textContent="VERIFICADO "+new Intl.DateTimeFormat("es-CL",{hour:"2-digit",minute:"2-digit"}).format(new Date(data.updatedAt||Date.now()));
  } catch(error) {
    console.warn("RustLogix: no se pudieron actualizar los Drops",error);
    root.innerHTML='<p class="news-empty">No se pudo consultar Facepunch ahora. Se volverá a intentar automáticamente.</p>';
    if(updated) updated.textContent="FUENTES NO DISPONIBLES";
  }
}

async function loadRustStore() {
  const root=document.querySelector("#rust-store-items");
  const expiry=document.querySelector("#rust-store-expiry");
  const updated=document.querySelector("#rust-store-updated");
  if(!root) return;
  try {
    const response=await fetch("rust-store.json?ts="+Date.now(),{cache:"no-store"});
    if(!response.ok) throw new Error("Datos de la tienda aún no publicados");
    const data=await response.json();
    const items=Array.isArray(data.items)?data.items:[];
    if(!items.length) {
      root.innerHTML='<p class="news-empty">No hay artículos limitados disponibles en este momento. Volveremos a comprobarlo.</p>';
    } else {
      root.innerHTML=items.map(item=>{
        const image=item.image&&/^https?:\/\//i.test(item.image)
          ? '<img src="'+escapeHTML(item.image)+'" alt="'+escapeHTML(item.name)+'" loading="lazy">'
          : '<div class="rust-store-no-image">RUST</div>';
        const price=item.price!=null&&Number.isFinite(Number(item.price))?'$'+Number(item.price).toFixed(2)+' USD':'Precio en Steam';
        return '<article class="rust-store-item">'+image+'<div class="rust-store-item-info"><span class="rust-store-limited">LIMITADA</span><h5>'+escapeHTML(item.name)+'</h5><strong>'+price+'</strong><a href="'+escapeHTML(item.url||"https://store.steampowered.com/itemstore/252490/browse/?filter=Limited")+'" target="_blank" rel="noopener noreferrer">VER EN STEAM ↗</a></div></article>';
      }).join("");
    }
    if(expiry) {
      const end=new Date(data.endsAt||"");
      expiry.textContent=Number.isNaN(end.getTime())?"ROTACIÓN SEMANAL": "DISPONIBLE HASTA "+new Intl.DateTimeFormat("es-CL",{weekday:"short",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"America/Santiago"}).format(end).toUpperCase();
    }
    if(updated) updated.textContent="DATOS "+(data.updatedAt?new Intl.DateTimeFormat("es-CL",{hour:"2-digit",minute:"2-digit"}).format(new Date(data.updatedAt)):"ACTUALIZADOS")+" · "+items.length+" ARTÍCULOS";
  } catch(error) {
    console.warn("RustLogix: no se pudo cargar la tienda semanal",error);
    root.innerHTML='<p class="news-empty">No se pudo consultar la tienda ahora. Se volverá a intentar automáticamente.</p>';
    if(expiry) expiry.textContent="TIENDA NO DISPONIBLE";
    if(updated) updated.textContent="ESPERANDO ACTUALIZACIÓN";
  }
}

async function loadNews() {
  if(!statusEl || !refreshButton) return;
  statusEl.textContent="ACTUALIZANDO NOTICIAS…";
  refreshButton.disabled=true;
  try {
    const response=await fetch("news.json?ts="+Date.now(),{cache:"no-store"});
    if(!response.ok) throw new Error("El archivo de noticias todavía no está publicado");
    const data=await response.json();
    const items=recentUnique(Array.isArray(data.items)?data.items:[]);
    renderGrid("#news-rust",items.filter(item=>item.group==="rust"),"No encontramos noticias recientes de Rust.");
    renderGrid("#news-lol",items.filter(item=>item.group==="lol"),"No encontramos noticias recientes de League of Legends.");
    renderOtherGames(items.filter(item=>item.group==="other"));
    renderGrid("#news-gaming",items.filter(item=>item.group==="gaming"),"No encontramos noticias generales recientes.");
    const failed=Array.isArray(data.failed)?data.failed.length:0;
    const updated=new Intl.DateTimeFormat("es-CL",{hour:"2-digit",minute:"2-digit"}).format(new Date(data.updatedAt||Date.now()));
    statusEl.textContent=items.length
      ? "ÚLTIMAS NOTICIAS · ACTUALIZADO "+updated+(failed?" · "+failed+" FUENTES SIN RESPUESTA":"")
      : "NO HAY NOTICIAS RECIENTES · SE ACTUALIZARÁN AUTOMÁTICAMENTE";
  } catch(error) {
    console.error("Error cargando noticias RustLogix:",error);
    statusEl.textContent="NOTICIAS EN ACTUALIZACIÓN · INTENTA EN UNOS MINUTOS";
  } finally {
    refreshButton.disabled=false;
  }
}
refreshButton?.addEventListener("click",()=>{loadNews();loadDrops();loadRustStore();});
loadNews();
loadDrops();
loadRustStore();
window.setInterval(loadNews,30*60*1000);
window.setInterval(loadDrops,10*60*1000);
window.setInterval(loadRustStore,20*60*1000);

/* GUÍAS DE LA COMUNIDAD */
function getYoutubeId(value){try{const u=new URL(value);if(u.hostname==="youtu.be")return u.pathname.split("/").filter(Boolean)[0]||null;if(!["youtube.com","www.youtube.com","m.youtube.com"].includes(u.hostname))return null;if(u.pathname==="/watch")return u.searchParams.get("v");const p=u.pathname.split("/").filter(Boolean);return ["embed","shorts","live"].includes(p[0])?p[1]||null:null;}catch{return null;}}
async function loadCommunityGuides(){const c=document.querySelector("#construction-guides"),e=document.querySelector("#electricity-guides");if(!c&&!e)return;try{const res=await fetch("guias.json?t="+Date.now(),{cache:"no-store"});if(!res.ok)throw Error("HTTP "+res.status);const data=await res.json(),items=Array.isArray(data.items)?data.items:[];const esc=escapeHTML;function render(cat,root){if(!root)return;const list=items.filter(x=>x.category===cat&&getYoutubeId(x.youtube));root.innerHTML=list.length?list.map(x=>{const id=getYoutubeId(x.youtube),channel=/^https:\/\//i.test(x.channel||"")?esc(x.channel):"#";return '<article class="rust-community-guide"><div class="community-guide-video"><iframe src="https://www.youtube-nocookie.com/embed/'+encodeURIComponent(id)+'" title="'+esc(x.title)+'" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div><div class="community-guide-info"><span class="guide-category">'+(cat==="construccion"?"BASE DE LA COMUNIDAD":"TUTORIAL DE ELECTRICIDAD")+'</span><h4>'+esc(x.title)+'</h4><p>'+esc(x.description||"")+'</p><div class="community-guide-by">CREADO POR <strong>'+esc(x.creator)+'</strong></div><a class="read-link" href="'+channel+'" target="_blank" rel="noopener noreferrer">VISITAR CANAL ↗</a></div></article>';}).join(""):'<p class="news-empty">Todavía no hay publicaciones en esta categoría.</p>';}render("construccion",c);render("electricidad",e);const cc=document.querySelector("#construction-count"),ec=document.querySelector("#electricity-count");if(cc)cc.textContent=items.filter(x=>x.category==="construccion"&&getYoutubeId(x.youtube)).length+" PUBLICACIONES";if(ec)ec.textContent=items.filter(x=>x.category==="electricidad"&&getYoutubeId(x.youtube)).length+" PUBLICACIONES";}catch(err){[c,e].filter(Boolean).forEach(root=>root.innerHTML='<p class="news-empty">No se pudieron cargar las publicaciones. Inténtalo más tarde.</p>');console.warn(err);}}
loadCommunityGuides();


/* CATÁLOGO DE CAMPEONES DE LEAGUE OF LEGENDS */
async function loadLolChampions(){
  const grid=document.querySelector("#lol-champion-grid");
  const status=document.querySelector("#lol-champion-status");
  if(!grid||!status)return;
  const search=document.querySelector("#lol-champion-search");
  const filters=[...document.querySelectorAll(".lol-lane-filter")];
  const modal=document.querySelector("#lol-champion-modal");
  let lane="all",query="",champions=[];
  const laneNames={top:"TOP",jungle:"JUNGLA",mid:"MEDIO",bot:"ADC",support:"SOPORTE"};
  const roleMap={
    top:"Aatrox,Akali,Ambessa,Aurora,Camille,Cho'Gath,Darius,Dr. Mundo,Fiora,Gangplank,Garen,Gnar,Gragas,Gwen,Heimerdinger,Illaoi,Irelia,Jax,Jayce,K'Sante,Kayle,Kennen,Kled,Malphite,Mordekaiser,Nasus,Olaf,Ornn,Pantheon,Quinn,Renekton,Rengar,Riven,Rumble,Sett,Shen,Singed,Sion,Skarner,Smolder,Sylas,Tahm Kench,Teemo,Trundle,Tryndamere,Udyr,Urgot,Vayne,Volibear,Warwick,Wukong,Yasuo,Yone,Yorick,Zaahen,Zac",
    jungle:"Amumu,Ambessa,Bel'Veth,Brand,Briar,Diana,Ekko,Elise,Evelynn,Fiddlesticks,Gragas,Graves,Gwen,Hecarim,Ivern,Jarvan IV,Jax,Karthus,Kayn,Kha'Zix,Kindred,Lee Sin,Lillia,Maokai,Master Yi,Nidalee,Nocturne,Nunu & Willump,Pantheon,Poppy,Rammus,Rek'Sai,Rengar,Shaco,Shyvana,Trundle,Udyr,Vi,Viego,Volibear,Warwick,Wukong,Xin Zhao,Zac,Zed",
    mid:"Ahri,Akali,Akshan,Anivia,Annie,Aurelion Sol,Aurora,Azir,Cassiopeia,Corki,Diana,Ekko,Fizz,Galio,Gragas,Heimerdinger,Hwei,Irelia,Jayce,Kassadin,Katarina,LeBlanc,LeBlanc,Lissandra,Locke,Lux,Malphite,Malzahar,Mel,Naafiri,Neeko,Orianna,Pantheon,Qiyana,Rumble,Ryze,Smolder,Sylas,Syndra,Taliyah,Tristana,Twisted Fate,Veigar,Vel'Koz,Vex,Viktor,Vladimir,Yasuo,Yone,Zed,Ziggs,Zoe",
    bot:"Aphelios,Ashe,Caitlyn,Corki,Draven,Ezreal,Jhin,Jinx,Kai'Sa,Kalista,Kog'Maw,Lucian,Miss Fortune,Nilah,Samira,Senna,Seraphine,Smolder,Sivir,Tristana,Twitch,Varus,Vayne,Xayah,Yasuo,Yunara,Zeri,Ziggs",
    support:"Alistar,Amumu,Annie,Ashe,Bard,Blitzcrank,Brand,Braum,Galio,Heimerdinger,Hwei,Janna,Karma,Leona,Lulu,Lux,Maokai,Mel,Milio,Morgana,Nami,Nautilus,Neeko,Pyke,Rakan,Rell,Renata Glasc,Senna,Seraphine,Shaco,Shen,Sona,Soraka,Swain,Tahm Kench,Taric,Teemo,Thresh,Twitch,Vel'Koz,Xerath,Yuumi,Zac,Zilean,Zyra"
  };
  const normalize=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const ids={ "Aurelion Sol":"AurelionSol","Cho'Gath":"Chogath","Dr. Mundo":"DrMundo","Fiddlesticks":"Fiddlesticks","Jarvan IV":"JarvanIV","Kai'Sa":"Kaisa","Kha'Zix":"Khazix","Kog'Maw":"KogMaw","LeBlanc":"Leblanc","Lee Sin":"LeeSin","Master Yi":"MasterYi","Miss Fortune":"MissFortune","Nunu & Willump":"Nunu","Rek'Sai":"RekSai","Renata Glasc":"Renata","Tahm Kench":"TahmKench","Twisted Fate":"TwistedFate","Vel'Koz":"Velkoz","Xin Zhao":"XinZhao","Wukong":"MonkeyKing"};
  try{
    const [response,localizedResponse]=await Promise.all([
      fetch("https://ddragon.leagueoflegends.com/cdn/16.24.1/data/en_US/champion.json",{cache:"force-cache"}),
      fetch("https://ddragon.leagueoflegends.com/cdn/16.24.1/data/es_MX/champion.json",{cache:"force-cache"})
    ]);
    if(!response.ok)throw Error("Data Dragon no disponible");
    const data=await response.json();
    const localizedData=localizedResponse.ok?await localizedResponse.json():null;
    const laneMap=Object.fromEntries(Object.entries(roleMap).map(([k,v])=>[k,new Set(v.split(","))]));
    champions=Object.values(data.data).map(ch=>{
      const lanes=Object.keys(laneMap).filter(key=>laneMap[key].has(ch.name));
      const translated=localizedData?.data?.[ch.id];
      return {...ch,nameEs:translated?.name||ch.name,titleEs:translated?.title||ch.title,blurbEs:translated?.blurb||ch.blurb,lanes,id:ids[ch.name]||ch.id};
    });
    /* COMPARADOR UNIVERSAL: genera la ficha estadística real para cualquier pareja. */
    const matchupLane=document.querySelector("#lol-matchup-lane");
    const matchupMine=document.querySelector("#lol-matchup-mine");
    const matchupEnemy=document.querySelector("#lol-matchup-enemy");
    const matchupButton=document.querySelector("#lol-matchup-check");
    const matchupResult=document.querySelector("#lol-matchup-result");
    const laneLabels={top:"Top",jungle:"Jungla",mid:"Medio",bot:"ADC",support:"Support"};
    const matchupSlugs={
      "Aurelion Sol":"aurelion-sol","Cho'Gath":"chogath","Dr. Mundo":"dr-mundo",
      "Jarvan IV":"jarvan-iv","Kai'Sa":"kaisa","Kha'Zix":"khazix","Kog'Maw":"kogmaw",
      "Lee Sin":"lee-sin","LeBlanc":"leblanc","Master Yi":"master-yi",
      "Miss Fortune":"miss-fortune","Nunu & Willump":"nunu","Rek'Sai":"reksai",
      "Renata Glasc":"renata-glasc","Tahm Kench":"tahm-kench","Twisted Fate":"twisted-fate",
      "Vel'Koz":"velkoz","Xin Zhao":"xin-zhao","Wukong":"wukong"
    };
    const matchupSlug=name=>matchupSlugs[name]||String(name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
    function fillMatchupSelects(){
      if(!matchupMine||!matchupEnemy)return;
      const all=champions.slice().sort((x,y)=>x.name.localeCompare(y.name,"es"));
      const opts=all.map(ch=>'<option value="'+escapeHTML(ch.name)+'">'+escapeHTML(ch.nameEs)+'</option>').join("");
      matchupMine.innerHTML=opts;matchupEnemy.innerHTML=opts;
      matchupMine.value="Akali";matchupEnemy.value="Yone";
    }
    function compareMatchup(){
      if(!matchupResult||!matchupMine||!matchupEnemy||!matchupLane)return;
      const laneKey=matchupLane.value,mine=matchupMine.value,enemy=matchupEnemy.value;
      const laneName=laneLabels[laneKey]||"Línea";
      if(!mine||!enemy){matchupResult.innerHTML="<p>Selecciona los dos campeones.</p>";return;}
      if(mine===enemy){matchupResult.innerHTML="<p>Selecciona dos campeones distintos para comparar.</p>";return;}
      const url="https://invade.lol/champions/"+matchupSlug(mine)+"/matchups/"+matchupSlug(enemy)+"?role="+encodeURIComponent(laneKey);
      matchupResult.innerHTML=
        '<div class="lol-matchup-result-top"><div><span>'+laneName.toUpperCase()+' · '+escapeHTML(mine)+' VS '+escapeHTML(enemy)+'</span><h3>ESTADÍSTICAS DEL <em>ENFRENTAMIENTO</em></h3></div><b class="lol-matchup-verdict">↗<small>DATOS REALES</small></b></div>'+
        '<p>La combinación está lista. Abre el análisis estadístico para consultar el porcentaje de victorias, partidas analizadas, ventaja en línea, parche y rango disponibles para este enfrentamiento.</p>'+
        '<div class="lol-matchup-meta">POSICIÓN: '+laneName.toUpperCase()+' · CAMPEONES: '+escapeHTML(mine.toUpperCase())+' / '+escapeHTML(enemy.toUpperCase())+'</div>'+
        '<a href="'+url+'" target="_blank" rel="noopener noreferrer">VER DATOS REALES DE '+escapeHTML(mine.toUpperCase())+' VS '+escapeHTML(enemy.toUpperCase())+' ↗</a>'+
        '<p class="lol-matchup-disclaimer">RustLogix no inventa porcentajes: la clasificación favorable, neutral o difícil debe basarse en la muestra actual que publica la fuente.</p>';
    }
    fillMatchupSelects();
    matchupButton?.addEventListener("click",compareMatchup);
    matchupLane?.addEventListener("change",compareMatchup);
    matchupMine?.addEventListener("change",compareMatchup);
    matchupEnemy?.addEventListener("change",compareMatchup);
    compareMatchup();
    function render(){
      const shown=champions.filter(ch=>(lane==="all"||ch.lanes.includes(lane))&&(normalize(ch.name).includes(normalize(query))||normalize(ch.nameEs).includes(normalize(query)))).sort((a,b)=>a.name.localeCompare(b.name,"es"));
      status.textContent=shown.length+" CAMPEONES · "+(lane==="all"?"TODAS LAS POSICIONES":laneNames[lane]);
      grid.innerHTML=shown.length?shown.map(ch=>'<button class="lol-champion-card" type="button" data-champion="'+escapeHTML(ch.id)+'"><img src="https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/'+encodeURIComponent(ch.id)+'.png" alt="" loading="lazy"><span class="lol-champion-card-name">'+escapeHTML(ch.nameEs)+'</span><small>'+ch.lanes.map(x=>laneNames[x]).join(" · ")+'</small></button>').join(""):'<p class="news-empty">No encontramos campeones con esa búsqueda.</p>';
    }
    filters.forEach(btn=>btn.addEventListener("click",()=>{lane=btn.dataset.lane;filters.forEach(x=>x.classList.toggle("active",x===btn));render();}));
    search?.addEventListener("input",()=>{query=search.value;render();});
    grid.addEventListener("click",event=>{
      const card=event.target.closest("[data-champion]");if(!card)return;
      const ch=champions.find(x=>x.id===card.dataset.champion);if(!ch)return;
      document.querySelector("#lol-modal-image").src="https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/"+encodeURIComponent(ch.id)+".png";
      document.querySelector("#lol-modal-image").alt=ch.name;
      document.querySelector("#lol-modal-name").textContent=ch.nameEs;
      document.querySelector("#lol-modal-title").textContent=ch.titleEs;
      document.querySelector("#lol-modal-roles").textContent=ch.lanes.map(x=>laneNames[x]).join(" / ")||"CAMPEÓN";
      document.querySelector("#lol-modal-description").textContent=ch.blurbEs||ch.tags.join(" · ");
      const guide=modal.querySelector(".lol-modal-note");
      if(ch.name==="Akali" && ch.lanes.includes("mid")){
        guide.classList.add("lol-akali-guide");
        guide.innerHTML=`
          <div class="lol-guide-heading"><span>GUÍA DE CAMPEÓN</span><b>PARCHE 26.24 · MEDIO</b></div>
          <section class="lol-guide-block"><h4>RUNAS RECOMENDADAS</h4><p><b>Dominación:</b> Electrocutar · Impacto repentino · Recuerdos macabros · Cazador definitivo.</p><p><b>Secundarias — Valor:</b> Segundo aire · Sobrecrecimiento.</p><small>Fragmentos: velocidad de ataque, fuerza adaptable y vida.</small></section>
          <section class="lol-guide-block"><h4>HECHIZOS DE INVOCADOR</h4><p><b>Destello + Prender.</b> Configuración estándar para buscar presión y remates en línea.</p></section>
          <section class="lol-guide-block"><h4>ORDEN DE HABILIDADES</h4><p><b>Nivel 1–3:</b> Q → E → W. <b>Prioridad:</b> maximiza Q, después E y deja W al final. Mejora la definitiva en los niveles 6, 11 y 16.</p><small>Q: Pleno de cinco puntas · W: Velo del crepúsculo · E: Voltereta shuriken · R: Ejecución perfecta.</small></section>
          <section class="lol-guide-block"><h4>OBJETOS</h4><p><b>Inicio:</b> Anillo de Doran + 2 pociones de vida.</p><p><b>Botas:</b> Botas de hechicero.</p><p><b>Núcleo:</b> Sable-pistola hextech → Llamasombría → Reloj de arena de Zhonya.</p><p><b>Situacionales:</b> Sello oscuro, Sombrero mortal de Rabadon, Bastón del Vacío o Velo del hada de la muerte según la partida.</p><small>Adapta el orden si necesitas defensa antes de completar daño.</small></section>
          <section class="lol-guide-block"><h4>3 MATCHUPS DIFÍCILES</h4><ul><li><b>Galio:</b> aguanta tu entrada y puede responder con control. Evita intercambios largos.</li><li><b>Twisted Fate:</b> su carta dorada puede cortar tu entrada. Busca ventanas cuando la gaste.</li><li><b>Ahri:</b> movilidad y encanto dificultan acertar tu combo. Espera a que use su control.</li></ul></section>
          <section class="lol-guide-block"><h4>3 MATCHUPS FAVORABLES</h4><ul><li><b>Viktor:</b> busca esquivar su control y castigar cuando gaste habilidades.</li><li><b>Sylas:</b> aprovecha ventanas después de que falle su cadena; cuidado con los duelos extendidos.</li><li><b>Yone:</b> castiga sus entradas predecibles y conserva tu humo para reposicionarte.</li></ul></section>
          <p class="lol-guide-source">Referencia estadística de enfrentamientos: datos Emerald+ del parche 26.24. Los resultados varían según rango, región y muestra. Revisa el parche antes de cada actualización.</p>
        `;
      } else {
        guide.classList.remove("lol-akali-guide");
        const positions=ch.lanes.map(x=>laneNames[x]).join(" / ")||"POSICIÓN POR CONFIRMAR";
        guide.innerHTML=`
          <div class="lol-guide-heading"><span>GUÍA DE CAMPEÓN</span><b>${escapeHTML(positions)}</b></div>
          <section class="lol-guide-block"><h4>RUNAS RECOMENDADAS</h4><p>La configuración de runas para este campeón se añadirá según su posición y los datos verificados del parche.</p></section>
          <section class="lol-guide-block"><h4>HECHIZOS DE INVOCADOR</h4><p>Se indicarán los hechizos más utilizados para cada posición.</p></section>
          <section class="lol-guide-block"><h4>ORDEN DE HABILIDADES</h4><p>Se añadirá el orden de subida y la prioridad de habilidades correspondiente.</p></section>
          <section class="lol-guide-block"><h4>OBJETOS RECOMENDADOS</h4><p>Se incorporarán objetos iniciales, botas, objetos principales y alternativas, con sus nombres en español.</p></section>
          <section class="lol-guide-block"><h4>3 MATCHUPS DIFÍCILES</h4><p>Los tres enfrentamientos más complicados se mostrarán cuando exista una muestra suficiente de partidas para esta posición.</p></section>
          <section class="lol-guide-block"><h4>3 MATCHUPS FAVORABLES</h4><p>Los tres enfrentamientos favorables se mostrarán con estadísticas verificables para esta posición.</p></section>
          <p class="lol-guide-source">Guía en preparación. Las recomendaciones y estadísticas se publicarán por posición y parche cuando la fuente de datos esté verificada.</p>
        `;
      }
      modal.hidden=false;document.body.classList.add("lol-modal-open");
    });
    modal.querySelectorAll("[data-close-champion]").forEach(el=>el.addEventListener("click",()=>{modal.hidden=true;document.body.classList.remove("lol-modal-open");}));
    document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!modal.hidden){modal.hidden=true;document.body.classList.remove("lol-modal-open");}});
    render();
  }catch(error){console.warn("No se pudo cargar el catálogo de campeones",error);status.textContent="CATÁLOGO NO DISPONIBLE";grid.innerHTML='<p class="news-empty">No se pudo conectar con los datos oficiales de campeones. Comprueba tu conexión e inténtalo de nuevo.</p>';}
}
loadLolChampions();
