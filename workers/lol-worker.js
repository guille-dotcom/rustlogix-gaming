const ALLOWED_LANES=new Set(["top","jungle","middle","bottom","support"]);
const corsHeaders={"Access-Control-Allow-Origin":"https://guille-dotcom.github.io","Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Vary":"Origin"};
function json(data,status=200,cache="no-store"){return new Response(JSON.stringify(data),{status,headers:{...corsHeaders,"Content-Type":"application/json; charset=utf-8","Cache-Control":cache}});}
function htmlToText(html){return String(html).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ").replace(/<img\b[^>]*\balt=(["'])(.*?)\1[^>]*>/gi,"\nImage: $2\n").replace(/<\/(?:h[1-6]|p|li|section|article|tr|div)>/gi,"\n").replace(/<[^>]+>/g," ").replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/[ \t]+/g," ").replace(/\n[ \t]+/g,"\n").replace(/\n{3,}/g,"\n\n").trim();}
export default {
 async fetch(request){
  const url=new URL(request.url);
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
  if(request.method!=="GET")return json({error:"Método no permitido."},405);
  if(url.pathname==="/api/lol/counters"){
   const champion=(url.searchParams.get("champion")||"").trim(),lane=(url.searchParams.get("lane")||"middle").trim().toLowerCase();
   if(!/^[a-zA-ZÀ-ÿ0-9 ._'’-]{1,40}$/.test(champion))return json({error:"Debes indicar un campeón válido."},400);
   if(!ALLOWED_LANES.has(lane))return json({error:"Línea no válida."},400);
   const role=({top:"top",jungle:"jungle",middle:"mid",bottom:"bot",support:"support"})[lane];
   const slug=value=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9]/g,"").toLowerCase();
   const source="https://op.gg/lol/champions/"+slug(champion)+"/counters/"+role;
   try{
    const response=await fetch(source,{headers:{"Accept":"text/html,application/xhtml+xml","User-Agent":"Mozilla/5.0 (compatible; RustLogix/1.0)"},signal:AbortSignal.timeout(15000)});
    if(!response.ok)return json({error:"OP.GG respondió con HTTP "+response.status+".",source},502);
    const html=await response.text(),plain=htmlToText(html);
    const start=plain.toLowerCase().lastIndexOf("search a champion");
    const section=start>=0?plain.slice(start):plain;
    const markers=[...section.matchAll(/Image:\s*([^\r\n]+)/gi)];
    const counters=[],seen=new Set();
    for(let i=0;i<markers.length;i++){
     const name=markers[i][1].replace(/\s+/g," ").trim();
     const from=markers[i].index+markers[i][0].length,to=i+1<markers.length?markers[i+1].index:section.length;
     const chunk=section.slice(from,to);
     const rateMatch=chunk.match(/(?:^|\s)(\d{1,2}\.\d{1,2})%/);
     if(!rateMatch)continue;
     const afterRate=chunk.slice(rateMatch.index+rateMatch[0].length);
     const gameMatch=afterRate.match(/(?:^|\s)(\d{1,3}(?:,\d{3})+|\d{2,7})(?=\s|$)/);
     if(!gameMatch)continue;
     const key=name.toLowerCase().replace(/[^a-z]/g,"");
     if(!key||seen.has(key))continue;
     const games=Number(gameMatch[1].replace(/,/g,"")),winRate=Number(rateMatch[1]);
     if(!Number.isFinite(games)||games<=0||winRate<0||winRate>100)continue;
     counters.push({name,winRate,games});seen.add(key);
    }
    if(!counters.length)return json({error:"Se recibió la página de OP.GG, pero no se reconoció la tabla de contadores.",source,diagnostic:plain.slice(Math.max(0,start),Math.max(0,start)+900)},502);
    return json({champion,lane:role,source,counters},200,"public, max-age=300");
   }catch(error){return json({error:"No se pudo consultar OP.GG: "+String(error&&error.message||error),source},502);}
  }
  if(url.pathname!=="/api/lol/build")return json({error:"Ruta no encontrada."},404);
  const champion=(url.searchParams.get("champion")||"").trim(),enemy=(url.searchParams.get("enemy")||"").trim(),lane=(url.searchParams.get("lane")||"middle").trim().toLowerCase();
  if(!/^[a-zA-ZÀ-ÿ0-9 ._'’-]{1,40}$/.test(champion)||!/^[a-zA-ZÀ-ÿ0-9 ._'’-]{1,40}$/.test(enemy))return json({error:"Debes indicar dos campeones válidos."},400);
  if(!ALLOWED_LANES.has(lane))return json({error:"Línea no válida."},400);
  const role=({top:"TOP",jungle:"JUNGLE",middle:"MIDDLE",bottom:"BOTTOM",support:"SUPPORT"})[lane];
  const slug=value=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9]/g,"");
  const metaPage="https://metabot.gg/en/league/champion/"+slug(champion)+"/matchups/"+slug(enemy)+"?role="+role;
  const opggPage="https://op.gg/es/lol/champions/"+slug(champion).toLowerCase()+"/build?target_champion="+slug(enemy).toLowerCase()+"&tier=all";
  const cacheKey=new Request(url.toString(),{method:"GET"}),cache=caches.default,cached=await cache.match(cacheKey);
  if(cached){const h=new Headers(cached.headers);for(const [k,v] of Object.entries(corsHeaders))h.set(k,v);return new Response(cached.body,{status:cached.status,headers:h});}
  const headers={"Accept":"text/html,application/xhtml+xml","User-Agent":"Mozilla/5.0 (compatible; RustLogix/1.0)"};
  const [metaResult,opggResult]=await Promise.allSettled([fetch(metaPage,{headers,signal:AbortSignal.timeout(12000)}),fetch(opggPage,{headers,signal:AbortSignal.timeout(15000)})]);
  let metaBotText="",metaBotStatus="unavailable",opggText="",opggStatus="unavailable";
  if(metaResult.status==="fulfilled"){
    const response=metaResult.value;metaBotStatus="http_"+response.status;
    if(response.ok){const html=await response.text();if(html&&html.length>1000){const candidate=htmlToText(html),pattern=new RegExp(slug(champion)+"[\\s\\S]{0,180}"+slug(enemy),"i");if(pattern.test(candidate)&&/Best .{1,60} Build vs/i.test(candidate)&&/Best .{1,60} Runes vs/i.test(candidate)){metaBotText=candidate;metaBotStatus="ok";}else metaBotStatus="unrecognized";}else metaBotStatus="empty";}
  }else metaBotStatus="fetch_error";
  if(opggResult.status==="fulfilled"){
    const response=opggResult.value;opggStatus="http_"+response.status;
    if(response.ok){const html=await response.text();if(html&&html.length>1000){const candidate=htmlToText(html),hasChampion=candidate.toLowerCase().includes(champion.toLowerCase()),hasEnemy=candidate.toLowerCase().includes(enemy.toLowerCase())||html.toLowerCase().includes("target_champion");if(hasChampion&&hasEnemy){opggText=candidate;opggStatus="ok";}else opggStatus="matchup_not_confirmed";}else opggStatus="empty";}
  }else opggStatus="fetch_error";
  const result=json({metaBotText,metaBotStatus,opggText,opggStatus,sources:{metaBot:metaPage,opgg:opggPage}},200,"public, max-age=90");
  await cache.put(cacheKey,result.clone());return result;
 }
};