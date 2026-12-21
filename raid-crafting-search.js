(() => {
  "use strict";
  const items = [
    {id:"gunpowder",category:"explosives",name:"Pólvora",sulfur:2,charcoal:3,detail:"1 unidad de pólvora; receta de mezcla x10: 20 azufre + 30 carbón."},
    {id:"explosives",category:"explosives",name:"Explosivos",sulfur:110,charcoal:150,metal:10,lowGrade:3,detail:"Desglosado: 50 pólvoras + 10 azufre + 10 fragmentos + 3 combustible de baja calidad."},
    {id:"ammo",category:"ammo",name:"Munición explosiva 5.56",sulfur:50,charcoal:60,gunpowder:20,metal:10,batch:2,detail:"Receta por lote de 2: 50 azufre, 20 pólvoras y 10 fragmentos de metal. Carbón calculado para fabricación manual o mesa de mezclas."},
    {id:"c4",category:"explosives",name:"Carga explosiva temporizada (C4)",sulfur:2200,charcoal:3000,gunpowder:1000,explosives:20,metal:200,cloth:5,tech:2,lowGrade:60,detail:"Coste total desde materias primas, incluyendo los explosivos y la pólvora."},
    {id:"rocket",category:"explosives",name:"Cohete",sulfur:1400,charcoal:1950,gunpowder:650,explosives:10,metal:100,pipes:2,lowGrade:30,detail:"Coste total desde materias primas, incluyendo los explosivos y la pólvora."},
    {id:"satchel",category:"explosives",name:"Carga explosiva (Satchel)",sulfur:480,charcoal:720,gunpowder:240,beancans:4,metal:80,cloth:10,rope:1,stash:1,detail:"Receta completa: 4 granadas de lata, 1 cuerda y 1 escondite pequeño."},
    {id:"beancan",category:"explosives",name:"Granada de lata",sulfur:120,charcoal:180,gunpowder:60,metal:20,detail:"Coste total de pólvora y materiales."},
    {id:"hv",category:"explosives",name:"Cohete de alta velocidad",sulfur:200,charcoal:300,gunpowder:100,metalPipe:1,detail:"Coste total de pólvora y tubería."},
    {id:"incrocket",category:"explosives",name:"Cohete incendiario",sulfur:300,charcoal:450,gunpowder:150,metalPipe:2,lowGrade:75,detail:"Receta completa: 2 tuberías metálicas, 150 pólvoras y 75 de combustible de baja calidad."},
    {id:"f1",category:"explosives",name:"Granada F1",sulfur:60,charcoal:90,gunpowder:30,metal:25,detail:"Coste total de pólvora."},
    {id:"landmine",category:"explosives",name:"Mina terrestre",sulfur:60,charcoal:90,gunpowder:30,metal:50,detail:"Coste total de pólvora."},
    {id:"propane",category:"explosives",name:"Bomba explosiva de propano",sulfur:900,charcoal:1350,gunpowder:450,lowGrade:20,propane:1,detail:"Incluye pólvora, combustible de baja calidad y bombona vacía."},
    {id:"mortar",category:"explosives",name:"Proyectil de mortero",sulfur:600,charcoal:900,gunpowder:300,metalPipe:1,batch:2,detail:"Lote de 2: 1 tubería metálica y 300 pólvoras."},
    {id:"fragmortar",category:"explosives",name:"Proyectil de mortero de fragmentación",sulfur:300,charcoal:450,gunpowder:150,metalPipe:1,batch:3,detail:"Lote de 3: 1 tubería metálica y 150 pólvoras."},
    {id:"flashbang",category:"explosives",name:"Granada cegadora",sulfur:50,charcoal:75,gunpowder:25,metal:50,detail:"Receta: 25 pólvoras y 50 fragmentos de metal."},
    {id:"firebomb",category:"explosives",name:"Bomba incendiaria",sulfur:300,charcoal:450,gunpowder:150,lowGrade:50,propane:2,detail:"Receta: 150 pólvoras, 50 de combustible de baja calidad y 2 bombonas vacías."},
    {id:"homing",category:"explosives",name:"Misil teledirigido",sulfur:200,charcoal:300,gunpowder:100,metalPipe:2,tech:1,batch:2,detail:"Lote de 2: 2 tuberías metálicas, 100 pólvoras y 1 basura electrónica."},
    {id:"cannonball",category:"explosives",name:"Bala de cañón",sulfur:30,charcoal:45,gunpowder:15,metal:50,batch:2,detail:"Lote de 2: 50 fragmentos de metal y 15 pólvoras."},
    {id:"torpedo",category:"explosives",name:"Torpedo",sulfur:60,charcoal:90,gunpowder:30,metal:1,batch:5,detail:"Lote de 5: 1 fragmento de metal y 30 pólvoras."},
    {id:"incammo",category:"ammo",name:"Munición incendiaria 5.56",sulfur:25,charcoal:30,gunpowder:10,metal:10,batch:2,detail:"Lote de 2: 10 fragmentos de metal, 10 pólvoras y 5 de azufre directo."},
    {id:"incpistol",category:"ammo",name:"Munición incendiaria de pistola",sulfur:25,charcoal:30,gunpowder:10,metal:10,batch:3,detail:"Lote de 3: 10 fragmentos de metal, 10 pólvoras y 5 de azufre directo."},
    {id:"pistol",category:"ammo",name:"Munición de pistola",sulfur:10,charcoal:15,gunpowder:5,metal:10,batch:4,detail:"Lote de 4: 10 fragmentos de metal y 5 pólvoras."},
    {id:"rifle",category:"ammo",name:"Munición 5.56",sulfur:10,charcoal:15,gunpowder:5,metal:10,batch:3,detail:"Receta por lote de 3: 10 fragmentos de metal + 5 pólvoras. La pólvora requiere 10 azufre y 15 carbón (o 10 carbón en mesa de mezclas)."}
  ];
  const $ = id => document.getElementById(id);
  const category = $("raid-craft-category"), search = $("raid-craft-search"), select = $("raid-craft-item"), amount = $("raid-craft-amount"), result = $("raid-craft-result");
  if (!category || !search || !select || !amount || !result) return;
  const fmt = n => Number.isInteger(n) ? n.toLocaleString("es-CL") : n.toLocaleString("es-CL",{maximumFractionDigits:2});
  const esc = s => String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function populate() {
    const q = search.value.trim().toLocaleLowerCase("es");
    const selectedCategory = category.value;
    const filtered = items.filter(x => (selectedCategory === "all" || x.category === selectedCategory) && x.name.toLocaleLowerCase("es").includes(q));
    const current = select.value;
    select.innerHTML = filtered.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join("");
    if (filtered.some(x=>x.id===current)) select.value=current;
    if (!filtered.length) {
      result.innerHTML='<p class="raid-materials-empty">No hay objetos del catálogo que coincidan con esa búsqueda.</p>';
      return;
    }
    render();
  }
  function render() {
    const item = items.find(x=>x.id===select.value);
    if (!item) return;
    const requested = Math.max(1,Math.min(9999,Math.floor(Number(amount.value)||1)));
    const units = item.batch ? Math.ceil(requested/item.batch) : requested;
    const craftCount = item.batch ? units*item.batch : requested;
    const rows = [
      ["Azufre",item.sulfur*units],
      ["Carbón · fabricación manual",item.charcoal*units],
      ["Carbón · mesa de mezclas",(item.charcoal*(2/3))*units],
      ["Pólvora usada (intermedio)",(item.gunpowder||0)*units],
      ["Fragmentos de metal",(item.metal||0)*units],
      ["Combustible de baja calidad",(item.lowGrade||0)*units],
      ["Tela",(item.cloth||0)*units],
      ["Basura electrónica",(item.tech||0)*units],
      ["Tuberías",(item.pipes||0)*units],
      ["Tubería metálica",(item.metalPipe||0)*units],
      ["Cuerda",(item.rope||0)*units],
      ["Granadas de lata",(item.beancans||0)*units],
      ["Explosivos intermedios",(item.explosives||0)*units],
      ["Bombona de propano vacía",(item.propane||0)*units],
      ["Escondite pequeño",(item.stash||0)*units]
    ].filter(x=>x[1]>0);
    result.innerHTML='<div class="raid-craft-summary"><div><span class="raid-item-group">RESULTADO DE FABRICACIÓN</span><h3>'+esc(item.name)+'</h3><p>'+esc(item.detail)+'</p></div><strong>'+fmt(item.sulfur*units)+' <small>AZUFRE TOTAL</small></strong></div>'+
      '<div class="raid-materials">'+rows.map(([name,value])=>'<div><span>'+esc(name)+'</span><b>'+fmt(value)+'</b></div>').join("")+'</div>'+
      (item.batch?'<p class="raid-craft-footnote">Solicitaste '+fmt(requested)+'; la receta produce '+fmt(craftCount)+' unidades por el tamaño del lote.</p>':'<p class="raid-craft-footnote">Cantidad calculada: '+fmt(requested)+' unidad(es).</p>');
  }
  category.addEventListener("change",populate);
  search.addEventListener("input",populate);
  select.addEventListener("change",render);
  amount.addEventListener("input",render);
  populate();
})();