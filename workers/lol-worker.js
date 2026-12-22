const ALLOWED_LANES=new Set(["top","jungle","middle","bottom","support"]);
const corsHeaders={"Access-Control-Allow-Origin":"https://guille-dotcom.github.io","Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Vary":"Origin"};
function json(data,status=200,cache="no-store"){return new Response(JSON.stringify(data),{status,headers:{...corsHeaders,"Content-Type":"application/json; charset=utf-8","Cache-Control":cache}});}
function htmlToText(html){return String(html).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ").replace(/<img\b[^>]*\balt=(["'])(.*?)\1[^>]*>/gi,"\nImage: $2\n").replace(/<\/(?:h[1-6]|p|li|section|article|tr|div)>/gi,"\n").replace(/<[^>]+>/g," ").replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/[ \t]+/g," ").replace(/\n[ \t]+/g,"\n").replace(/\n{3,}/g,"\n\n").trim();}
export default {
 async fetch(request){
  const url=new URL(request.url);
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
  if(request.method!=="GET")return json({error:"Método no permitido."},405);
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
  try{
   const headers={"Accept":"text/html,application/xhtml+xml","User-Agent":"Mozilla/5.0 (compatible; RustLogix/1.0)"};
   const [metaResponse,opggResponse]=await Promise.all([fetch(metaPage,{headers,signal:AbortSignal.timeout(12000)}),fetch(opggPage,{headers,signal:AbortSignal.timeout(15000)}).catch(()=>null)]);
   if(!metaResponse.ok)return json({error:"MetaBot no respondió correctamente.",upstreamStatus:metaResponse.status,page:metaPage},502);
   const metaHtml=await metaResponse.text();if(!metaHtml||metaHtml.length<1000)return json({error:"MetaBot devolvió una página incompleta.",page:metaPage},502);
   const metaBotText=htmlToText(metaHtml),matchupPattern=new RegExp(slug(champion)+"[\\s\\S]{0,180}"+slug(enemy),"i");
   if(!matchupPattern.test(metaBotText)||!/Best .{1,60} Build vs/i.test(metaBotText)||!/Best .{1,60} Runes vs/i.test(metaBotText))return json({error:"MetaBot no devolvió datos reconocibles para este enfrentamiento.",page:metaPage},502);
   let opggText="",opggStatus="unavailable";
   if(opggResponse&&opggResponse.ok){const html=await opggResponse.text();if(html&&html.length>1000){const candidate=htmlToText(html),hasChampion=candidate.toLowerCase().includes(champion.toLowerCase()),hasEnemy=candidate.toLowerCase().includes(enemy.toLowerCase())||html.toLowerCase().includes("target_champion");if(hasChampion&&hasEnemy){opggText=candidate;opggStatus="ok";}else opggStatus="matchup_not_confirmed";}else opggStatus="empty";}
   else if(opggResponse)opggStatus="http_"+opggResponse.status;
   const response=json({metaBotText,opggText,opggStatus,sources:{metaBot:metaPage,opgg:opggPage}},200,"public, max-age=180");
   await cache.put(cacheKey,response.clone());return response;
  }catch(error){return json({error:"No se pudieron consultar las fuentes del enfrentamiento.",detail:String(error?.message||error),page:metaPage},502);}
 }
};