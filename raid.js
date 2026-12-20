const RAID_DATA = [
  {id:"wood-wall",name:"Pared de madera",group:"PAREDES",hp:250,counts:{rocket:2,c4:1,satchel:3,ammo:47,beancan:13},best:{c4:0,rocket:0,satchel:0,ammo:47,beancan:0},sulfur:1200,plan:"47 municiones explosivas"},
  {id:"stone-wall",name:"Pared de piedra",group:"PAREDES",hp:500,counts:{rocket:4,c4:2,satchel:10,ammo:185,beancan:46},best:{c4:1,rocket:0,satchel:0,ammo:84,beancan:0},sulfur:4300,plan:"1 C4 + 84 municiones explosivas"},
  {id:"metal-wall",name:"Pared metálica",group:"PAREDES",hp:1000,counts:{rocket:8,c4:4,satchel:23,ammo:400,beancan:112},best:{c4:3,rocket:0,satchel:0,ammo:70,beancan:0},sulfur:8350,plan:"3 C4 + 70 municiones explosivas"},
  {id:"armored-wall",name:"Pared blindada (HQM)",group:"PAREDES",hp:2000,counts:{rocket:15,c4:8,satchel:46,ammo:799,beancan:223},best:{c4:7,rocket:0,satchel:0,ammo:30,beancan:0},sulfur:16150,plan:"7 C4 + 30 municiones explosivas"},
  {id:"wood-door",name:"Puerta de madera",group:"PUERTAS",hp:200,counts:{rocket:1,c4:1,satchel:2,ammo:19,beancan:6},best:{c4:0,rocket:0,satchel:0,ammo:19,beancan:0},sulfur:500,plan:"19 municiones explosivas"},
  {id:"sheet-door",name:"Puerta de chapa",group:"PUERTAS",hp:250,counts:{rocket:2,c4:1,satchel:4,ammo:63,beancan:18},best:{c4:0,rocket:0,satchel:0,ammo:63,beancan:0},sulfur:1600,plan:"63 municiones explosivas"},
  {id:"garage-door",name:"Puerta de garaje",group:"PUERTAS",hp:600,counts:{rocket:3,c4:2,satchel:9,ammo:150,beancan:42},best:{c4:1,rocket:0,satchel:0,ammo:40,beancan:0},sulfur:3200,plan:"1 C4 + 40 municiones explosivas"},
  {id:"armored-door",name:"Puerta blindada",group:"PUERTAS",hp:1000,counts:{rocket:5,c4:3,satchel:15,ammo:250,beancan:69},best:{c4:2,rocket:0,satchel:0,ammo:30,beancan:0},sulfur:5150,plan:"2 C4 + 30 municiones explosivas"},
  {id:"high-stone",name:"Muro externo de piedra",group:"EXTERIORES",hp:500,counts:{rocket:4,c4:2,satchel:10,ammo:173,beancan:46},best:{c4:1,rocket:0,satchel:0,ammo:78,beancan:0},sulfur:4150,plan:"1 C4 + 78 municiones explosivas"}
];
const EXPLOSIVES = [
  {id:"rocket",name:"Cohetes",sulfur:1400},
  {id:"c4",name:"C4",sulfur:2200},
  {id:"satchel",name:"Satchels",sulfur:480},
  {id:"ammo",name:"Munición explosiva",sulfur:25},
  {id:"beancan",name:"Granadas de lata",sulfur:120}
];
const fmt = n => Math.round(n).toLocaleString("es-CL");
const plan = [];
const targetSelect = document.querySelector("#raid-target");
const addButton = document.querySelector("#raid-add");
const planList = document.querySelector("#raid-plan-list");
const totalSulfur = document.querySelector("#raid-total-sulfur");
const totalEntries = document.querySelector("#raid-total-entries");
const budgetInput = document.querySelector("#raid-budget");
const budgetResult = document.querySelector("#raid-budget-result");
const clearButton = document.querySelector("#raid-clear");
const copyButton = document.querySelector("#raid-copy");
const compareBody = document.querySelector("#raid-compare-body");
const escapeHtml = value => String(value).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
function addTarget(id,amount=1){
  const item=RAID_DATA.find(x=>x.id===id);if(!item)return;
  const existing=plan.find(x=>x.id===id);
  if(existing)existing.amount+=amount;else plan.push({id,amount});
  render();
}
function changeAmount(id,delta){
  const item=plan.find(x=>x.id===id);if(!item)return;
  item.amount=Math.max(0,item.amount+delta);
  if(!item.amount)plan.splice(plan.indexOf(item),1);
  render();
}
function itemCost(item){
  return Object.entries(item.best).reduce((sum,[id,count])=>sum+count*(EXPLOSIVES.find(x=>x.id===id)?.sulfur||0),0);
}
function entrySulfur(item,amount){return Object.entries(item.best).reduce((sum,[id,count])=>sum+(id==="ammo"?Math.ceil(count*amount/2)*50:count*amount*(EXPLOSIVES.find(x=>x.id===id)?.sulfur||0)),0);}
function renderPlan(){
  if(!plan.length){
    planList.innerHTML='<div class="raid-empty"><span>＋</span><b>Tu plan está vacío</b><p>Añade paredes o puertas para calcular la ruta más barata.</p></div>';
    return;
  }
  planList.innerHTML=plan.map(entry=>{
    const item=RAID_DATA.find(x=>x.id===entry.id);
    const parts=Object.entries(item.best).filter(([,count])=>count>0).map(([id,count])=>count*entry.amount+" "+(EXPLOSIVES.find(x=>x.id===id)?.name||id));
    return '<article class="raid-plan-item"><div class="raid-plan-main"><div><span class="raid-item-group">'+item.group+' · '+item.hp+' HP</span><h4>'+escapeHtml(item.name)+'</h4><p>'+escapeHtml(parts.join(" + "))+'</p></div><strong>'+fmt(entrySulfur(item,entry.amount))+' <small>AZUFRE</small></strong></div><div class="raid-item-controls"><button type="button" data-minus="'+item.id+'" aria-label="Quitar uno">−</button><span>'+entry.amount+'</span><button type="button" data-plus="'+item.id+'" aria-label="Añadir uno">+</button><button type="button" class="raid-remove" data-remove="'+item.id+'">ELIMINAR</button></div></article>';
  }).join("");
}
function renderCompare(){
  const item=RAID_DATA.find(x=>x.id===targetSelect.value)||RAID_DATA[0];
  const targetLabel=document.querySelector("#raid-compare-target");
  if(targetLabel)targetLabel.textContent="OBJETIVO: "+item.name.toUpperCase()+" · "+fmt(item.hp)+" HP";
  compareBody.innerHTML=EXPLOSIVES.map(explosive=>{
    const count=item.counts[explosive.id]||0;
    const sulfur=explosive.id==="ammo"?Math.ceil(count/2)*50:count*explosive.sulfur;
    return '<tr><td><b>'+escapeHtml(explosive.name)+'</b></td><td>'+count+'</td><td class="raid-cost">'+fmt(sulfur)+' azufre</td></tr>';
  }).join("");
}
function getCraftingMaterials(){
  const totals={sulfur:0,charcoal:0,fragments:0,gunpowder:0,lowGrade:0,animalFat:0,cloth:0,techTrash:0,metalPipes:0,rope:0,stash:0};
  for(const entry of plan){
    const best=RAID_DATA.find(x=>x.id===entry.id).best;
    const c4=(best.c4||0)*entry.amount, rockets=(best.rocket||0)*entry.amount, satchels=(best.satchel||0)*entry.amount, ammo=(best.ammo||0)*entry.amount, beans=(best.beancan||0)*entry.amount;
    totals.sulfur+=c4*2200+rockets*1400+satchels*480+Math.ceil(ammo/2)*50+beans*120;
    totals.charcoal+=c4*3000+rockets*1950+satchels*720+Math.ceil(ammo/2)*60+beans*180;
    totals.fragments+=c4*200+rockets*100+satchels*80+Math.ceil(ammo/2)*10+beans*20;
    totals.gunpowder+=c4*1000+rockets*650+satchels*240+Math.ceil(ammo/2)*20+beans*60;
    totals.lowGrade+=c4*60+rockets*30;
    totals.animalFat+=Math.ceil((c4*60+rockets*30)/4)*3;
    totals.cloth+=c4*20+rockets*8+satchels*10;
    totals.techTrash+=c4*2;totals.metalPipes+=rockets*2;totals.rope+=satchels;totals.stash+=satchels;
  }
  return totals;
}
function renderMaterials(){
  const m=getCraftingMaterials();
  const rows=[["Azufre",m.sulfur],["Carbón",m.charcoal],["Fragmentos de metal",m.fragments],["Pólvora (intermedio)",m.gunpowder],["Combustible de baja calidad",m.lowGrade],["Grasa animal",m.animalFat],["Tela",m.cloth],["Chatarra tecnológica",m.techTrash],["Tuberías metálicas",m.metalPipes],["Cuerda",m.rope],["Alijo pequeño",m.stash]].filter(([,v])=>v>0);
  document.querySelector("#raid-materials").innerHTML=rows.map(([name,value])=>'<div><span>'+name+'</span><b>'+fmt(value)+'</b></div>').join("")||'<span class="raid-materials-empty">Añade estructuras para calcular los materiales.</span>';
}
function renderTotals(){
  const sulfur=getCraftingMaterials().sulfur;
  const pieces=plan.reduce((sum,entry)=>sum+entry.amount,0);
  totalSulfur.textContent=fmt(sulfur);
  totalEntries.textContent=pieces+" "+(pieces===1?"PIEZA":"PIEZAS");
  renderMaterials();
  const budget=Math.max(0,Number(budgetInput.value)||0);
  if(!budget){budgetResult.innerHTML='<span>Introduce tu azufre disponible para saber hasta dónde te alcanza.</span>';return;}
  const ratio=sulfur?Math.min(100,budget/sulfur*100):100;
  budgetResult.innerHTML='<div class="raid-budget-track"><i style="width:'+ratio+'%"></i></div><b>'+ (budget>=sulfur?"Te alcanza para todo el plan.":"Te faltan "+fmt(sulfur-budget)+" de azufre.")+'</b><span>Presupuesto: '+fmt(budget)+' · Plan: '+fmt(sulfur)+' · '+(sulfur?Math.floor(budget/sulfur*100):0)+'% cubierto</span>';
}
function render(){renderPlan();renderTotals();}
function populateSelect(){
  targetSelect.innerHTML=RAID_DATA.map(x=>'<option value="'+x.id+'">'+x.name+'</option>').join("");
  renderCompare();
}
targetSelect.addEventListener("change",renderCompare);
addButton.addEventListener("click",()=>addTarget(targetSelect.value));
planList.addEventListener("click",event=>{
  const button=event.target.closest("button");if(!button)return;
  if(button.dataset.plus)changeAmount(button.dataset.plus,1);
  if(button.dataset.minus)changeAmount(button.dataset.minus,-1);
  if(button.dataset.remove){const index=plan.findIndex(x=>x.id===button.dataset.remove);if(index>=0)plan.splice(index,1);render();}
});
budgetInput.addEventListener("input",renderTotals);
clearButton.addEventListener("click",()=>{plan.splice(0,plan.length);render();});
copyButton.addEventListener("click",async()=>{
  const sulfur=getCraftingMaterials().sulfur;
  const lines=["PLAN DE RAID · RUSTLOGIX",...plan.map(entry=>{const item=RAID_DATA.find(x=>x.id===entry.id);return entry.amount+" × "+item.name+" — "+item.plan+" — "+fmt(item.sulfur*entry.amount)+" azufre";}),"TOTAL: "+fmt(sulfur)+" azufre"];
  try{await navigator.clipboard.writeText(lines.join("\n"));copyButton.textContent="COPIADO ✓";setTimeout(()=>copyButton.textContent="COPIAR PLAN",1800);}catch{copyButton.textContent="NO SE PUDO COPIAR";}
});
populateSelect();
renderCompare();
render();
