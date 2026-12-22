const RAID_DATA = [
  {id:"wood-wall",name:"Pared de madera",group:"PAREDES",hp:250,counts:{rocket:2,c4:1,satchel:3,ammo:47,beancan:13},best:{c4:0,rocket:0,satchel:0,ammo:47,beancan:0},sulfur:1200,plan:"47 municiones explosivas"},
  {id:"stone-wall",name:"Pared de piedra",group:"PAREDES",hp:500,counts:{rocket:4,c4:2,satchel:10,ammo:185,beancan:46,propaneDeployed:7,propaneCatapult:4},best:{c4:0,rocket:0,satchel:0,ammo:0,beancan:0,propaneCatapult:4},sulfur:3600,plan:"4 bombas explosivas de propano"},
  {id:"metal-wall",name:"Pared metálica",group:"PAREDES",hp:1000,counts:{rocket:8,c4:4,satchel:23,ammo:400,beancan:112,propaneDeployed:13,propaneCatapult:8},best:{c4:0,rocket:0,satchel:0,ammo:0,beancan:0,propaneCatapult:8},sulfur:7200,plan:"8 bombas explosivas de propano"},
  {id:"armored-wall",name:"Pared blindada (HQM)",group:"PAREDES",hp:2000,counts:{rocket:15,c4:8,satchel:46,ammo:799,beancan:223,propaneDeployed:25,propaneCatapult:15},best:{c4:0,rocket:0,satchel:0,ammo:0,beancan:0,propaneCatapult:15},sulfur:13500,plan:"15 bombas explosivas de propano"},
  {id:"wood-door",name:"Puerta de madera",group:"PUERTAS",hp:200,counts:{rocket:1,c4:1,satchel:2,ammo:19,beancan:6},best:{c4:0,rocket:0,satchel:0,ammo:19,beancan:0},sulfur:500,plan:"19 municiones explosivas"},
  {id:"sheet-door",name:"Puerta de chapa",group:"PUERTAS",hp:250,counts:{rocket:2,c4:1,satchel:4,ammo:63,beancan:18},best:{c4:0,rocket:0,satchel:0,ammo:63,beancan:0},sulfur:1600,plan:"63 municiones explosivas"},
  {id:"garage-door",name:"Puerta de garaje",group:"PUERTAS",hp:600,counts:{rocket:3,c4:2,satchel:9,ammo:150,beancan:42},best:{c4:0,rocket:0,satchel:0,ammo:0,beancan:0,propaneCatapult:3},sulfur:2700,plan:"3 bombas explosivas de propano"},
  {id:"armored-door",name:"Puerta blindada",group:"PUERTAS",hp:1000,counts:{rocket:5,c4:3,satchel:15,ammo:250,beancan:69},best:{c4:0,rocket:0,satchel:0,ammo:0,beancan:0,propaneCatapult:5},sulfur:4500,plan:"5 bombas explosivas de propano"},
  {id:"high-stone",name:"Muro externo de piedra",group:"EXTERIORES",hp:500,counts:{rocket:4,c4:2,satchel:10,ammo:173,beancan:46},best:{c4:0,rocket:0,satchel:0,ammo:0,beancan:0,propaneCatapult:4},sulfur:3600,plan:"4 bombas explosivas de propano"}

];
// Objetivos adicionales del catálogo de raid vanilla.
function addRaidTarget(id,name,group,hp,counts,best){
 RAID_DATA.push({id,name,group,hp,counts,best,sulfur:0,plan:"Consulta los métodos disponibles"});
}
const RAID_EXTRA = [
 ["wood-double","Puerta doble de madera","PUERTAS",200,{rocket:1,c4:1,satchel:2,ammo:19},{ammo:19}],
 ["sheet-double","Puerta doble de chapa","PUERTAS",250,{rocket:2,c4:1,satchel:4,ammo:63},{ammo:63}],
 ["armored-double","Puerta doble blindada","PUERTAS",1000,{rocket:5,c4:3,satchel:15,ammo:250},{ammo:250}],
 ["ladder-hatch","Trampilla de escalera","TRAMPILLAS",250,{rocket:2,c4:1,satchel:4,ammo:63},{ammo:63}],
 ["armored-ladder-hatch","Trampilla de escalera blindada","TRAMPILLAS",1000,{rocket:5,c4:3,satchel:15,ammo:250},{ammo:250}],
 ["prison-gate","Puerta de celda","PUERTAS Y PORTONES",300,{rocket:2,c4:1,satchel:5,ammo:75},{ammo:75}],
 ["chainlink-gate","Portón de valla metálica","PUERTAS Y PORTONES",75,{rocket:1,c4:1,satchel:1,ammo:15},{ammo:15}],
 ["shop-front","Fachada de tienda","MARCOS Y FACHADAS",500,{rocket:1,c4:1,satchel:3,ammo:45},{ammo:45}],
 ["wood-window-bars","Rejas de ventana de madera","VENTANAS Y TRONERAS",250,{rocket:2,c4:1,satchel:3,ammo:48},{ammo:48}],
 ["metal-window-bars","Rejas de ventana metálicas","VENTANAS Y TRONERAS",500,{rocket:4,c4:2,satchel:12,ammo:200},{c4:2}],
 ["reinforced-glass","Ventana de vidrio reforzado","VENTANAS Y TRONERAS",500,{rocket:4,c4:2,satchel:12,ammo:200},{c4:2}],
 ["strengthened-glass","Ventana de vidrio reforzado ligero","VENTANAS Y TRONERAS",350,{rocket:3,c4:2,satchel:9,ammo:140},{ammo:140}],
 ["wood-shutter","Contraventana de madera","VENTANAS Y TRONERAS",200,{rocket:1,c4:1,satchel:1,ammo:22,hv:2},{hv:2}],
 ["metal-embrasure","Tronera metálica horizontal","VENTANAS Y TRONERAS",500,{rocket:4,c4:2,satchel:13,ammo:167},{ammo:167}],
 ["high-wood","Muro externo alto de madera","EXTERIORES",500,{rocket:3,c4:2,satchel:6,ammo:96},{ammo:96}],
 ["high-wood-gate","Portón externo alto de madera","EXTERIORES",500,{rocket:3,c4:2,satchel:6,ammo:96},{ammo:96}],
 ["high-stone-gate","Portón externo alto de piedra","EXTERIORES",500,{rocket:4,c4:2,satchel:10,ammo:182},{c4:2}],
 ["high-ice","Muro externo alto de hielo","EXTERIORES",500,{rocket:4,c4:2,satchel:10,ammo:182},{c4:2}],
 ["prison-wall","Muro de celda","EXTERIORES Y VALLAS",300,{rocket:2,c4:1,satchel:5,ammo:75},{ammo:75}],
 ["chainlink-fence","Valla metálica","EXTERIORES Y VALLAS",100,{rocket:1,c4:1,satchel:2,ammo:20},{ammo:20}],
 ["netting","Red metálica","EXTERIORES Y VALLAS",100,{rocket:1,c4:1,satchel:1,ammo:10},{ammo:10}],
 ["floor-grill","Rejilla de suelo","VENTANAS Y TRONERAS",250,{rocket:2,c4:1,satchel:4,ammo:63},{ammo:63}],
 ["auto-turret","Torreta automática","DEFENSAS",1000,{rocket:4,c4:2,satchel:4,ammo:106,hv:3},{hv:3}],
 ["flame-turret","Torreta lanzallamas","DEFENSAS",300,{rocket:2,c4:1,satchel:2,ammo:32,hv:1},{hv:1}],
 ["sam-site","Sitio SAM","DEFENSAS",1000,{rocket:4,c4:2,satchel:4,ammo:200},{satchel:4}],
 ["shotgun-trap","Trampa de escopeta","DEFENSAS",300,{rocket:2,c4:1,satchel:2,ammo:32,hv:1},{hv:1}],
 ["metal-barricade","Barricada metálica","DEFENSAS",600,{rocket:3,c4:2,satchel:8,ammo:109},{ammo:109}],
 ["concrete-barricade","Barricada de hormigón","DEFENSAS",500,{rocket:2,c4:1,satchel:3,ammo:52,beancan:10},{beancan:10}],
 ["tool-cupboard","Armario de herramientas (TC)","ALMACENAMIENTO Y OBJETOS",100,{rocket:1,c4:1,satchel:1,ammo:9},{ammo:9}],
 ["large-box","Caja grande de madera","ALMACENAMIENTO Y OBJETOS",300,{rocket:1,c4:1,satchel:2,ammo:32,hv:2},{hv:2}],
 ["small-box","Caja de madera","ALMACENAMIENTO Y OBJETOS",150,{rocket:1,c4:1,satchel:1,ammo:16,hv:1},{hv:1}],
 ["locker","Taquilla","ALMACENAMIENTO Y OBJETOS",500,{rocket:2,c4:1,satchel:2,ammo:53,hv:3},{hv:3}],
 ["vending-machine","Máquina expendedora","ALMACENAMIENTO Y OBJETOS",1250,{rocket:10,c4:5,satchel:29,ammo:499},{c4:5}],
 ["fridge","Refrigerador","ALMACENAMIENTO Y OBJETOS",200,{rocket:1,c4:1,satchel:1,ammo:22,hv:2},{hv:2}],
 ["coffin","Ataúd","ALMACENAMIENTO Y OBJETOS",300,{rocket:1,c4:1,satchel:2,ammo:32,hv:2},{hv:2}],
 ["workbench-1","Mesa de trabajo nivel 1","FABRICACIÓN Y OBJETOS",500,{rocket:2,c4:1,satchel:2,ammo:53,hv:3},{hv:3}],
 ["workbench-2","Mesa de trabajo nivel 2","FABRICACIÓN Y OBJETOS",500,{rocket:4,c4:2,satchel:13,ammo:167},{ammo:167}],
 ["workbench-3","Mesa de trabajo nivel 3","FABRICACIÓN Y OBJETOS",750,{rocket:6,c4:3,satchel:19,ammo:250},{ammo:250}],
 ["furnace","Horno","FABRICACIÓN Y OBJETOS",500,{rocket:2,c4:1,satchel:2,ammo:53},{satchel:2}],
 ["large-furnace","Horno grande","FABRICACIÓN Y OBJETOS",1500,{rocket:5,c4:3,satchel:6,ammo:159,hv:8},{hv:8}],
 ["large-battery","Batería recargable grande","ENERGÍA Y OBJETOS",100,{rocket:1,c4:1,satchel:1,ammo:35},{ammo:35}],
 ["research-table","Mesa de investigación","FABRICACIÓN Y OBJETOS",200,{rocket:1,c4:1,satchel:1,ammo:22,hv:2},{hv:2}],
 ["oil-refinery","Refinería de petróleo pequeña","FABRICACIÓN Y OBJETOS",1500,{rocket:5,c4:3,satchel:6,ammo:159},{satchel:6}]
];
for(const row of RAID_EXTRA) addRaidTarget(...row);
addRaidTarget("armored-triangle-hatch","Trampilla triangular blindada","TRAMPILLAS",1000,{rocket:5,c4:3,satchel:15,ammo:250},{ammo:250});
const BLOCK_ALIASES = [
 ["foundation","Cimiento cuadrado"],["triangle-foundation","Cimiento triangular"],
 ["floor","Suelo / techo"],["triangle-floor","Suelo / techo triangular"],
 ["wall-frame","Marco de pared"],["door-frame","Marco de puerta"],
 ["window-frame","Marco de ventana"],["half-wall","Media pared"],
 ["low-wall","Pared baja"],["stairs","Escalera"],["triangle-stairs","Escalera triangular"]
];
for(const [suffix,label] of BLOCK_ALIASES){
 for(const [tier,sourceId] of [["Madera","wood-wall"],["Piedra","stone-wall"],["Chapa","metal-wall"],["Blindado","armored-wall"]]){
  const source=RAID_DATA.find(x=>x.id===sourceId);
  addRaidTarget(tier.toLowerCase()+"-"+suffix,label+" de "+tier.toLowerCase(),"PIEZAS DE CONSTRUCCIÓN",source.hp,{...source.counts},{...source.best});
 }
}
const EXPLOSIVES = [
  {id:"rocket",name:"Cohete",sulfur:1400},{id:"c4",name:"C4",sulfur:2200},
  {id:"satchel",name:"Carga explosiva (Satchel)",sulfur:480},{id:"ammo",name:"Munición explosiva 5.56",sulfur:25},
  {id:"beancan",name:"Granada de lata",sulfur:120},{id:"hv",name:"Cohete de alta velocidad",sulfur:200},
  {id:"f1",name:"Granada F1",sulfur:60},{id:"he40",name:"Granada HE de 40 mm",sulfur:null},
  {id:"mlrs",name:"Cohete MLRS",sulfur:null},{id:"propaneDeployed",name:"Bomba explosiva de propano · Colocada",sulfur:900},{id:"propaneCatapult",name:"Bomba explosiva de propano · Catapulta",sulfur:900},
  {id:"mortar",name:"Proyectil de mortero",sulfur:300},{id:"fragmortar",name:"Proyectil de mortero de fragmentación",sulfur:100},{id:"incrocket",name:"Cohete incendiario",sulfur:300,ineffective:true},
  {id:"molotov",name:"Cóctel molotov",sulfur:null},{id:"landmine",name:"Mina terrestre",sulfur:60},
  {id:"homing",name:"Misil teledirigido",sulfur:100},{id:"cannonball",name:"Bala de cañón",sulfur:15},
  {id:"torpedo",name:"Torpedo",sulfur:12},{id:"survey",name:"Carga de prospección",sulfur:60,ineffective:true},
  {id:"firebomb",name:"Bomba incendiaria",sulfur:300,ineffective:true},{id:"flashbang",name:"Granada cegadora",sulfur:50,ineffective:true},
  {id:"smoke",name:"Cohete de humo",sulfur:null,ineffective:true},{id:"scattershot",name:"Munición scattershot",sulfur:null,ineffective:true},
  {id:"firearrow",name:"Flecha incendiaria",sulfur:null},{id:"incammo",name:"Munición incendiaria 5.56",sulfur:12.5,ineffective:true},{id:"incpistol",name:"Munición incendiaria de pistola",sulfur:8.33,ineffective:true},{id:"incshell",name:"Cartucho incendiario 12G",sulfur:20,ineffective:true},{id:"bee",name:"Granada de abejas",sulfur:null,ineffective:true}
];
const EXTRA_COUNTS={"wood-wall":{hv:9,f1:189,he40:8,mlrs:1,propaneCatapult:2},"stone-wall":{hv:32,f1:870,he40:29,mlrs:3,propaneCatapult:4},"metal-wall":{hv:67,f1:9639,he40:57,mlrs:6,propaneCatapult:8},"armored-wall":{hv:134,f1:19278,he40:114,mlrs:12,propaneCatapult:15},"high-stone":{hv:32,f1:870,he40:29,mlrs:3,propaneCatapult:4},"wood-door":{propaneCatapult:1},"sheet-door":{propaneDeployed:2,propaneCatapult:2},"sheet-double":{propaneDeployed:2,propaneCatapult:2},"garage-door":{propaneCatapult:3},"armored-door":{propaneCatapult:5}};
// Combinaciones mixtas verificadas para el lado fuerte/exterior.
// Se mantienen solo objetivos con coincidencia clara entre el catálogo y la referencia.
const MIXED_RAID_COMBOS = {
 "sheet-door":[{propaneDeployed:1,ammo:8},{rocket:1,ammo:8}],
 "sheet-double":[{propaneDeployed:1,ammo:8},{rocket:1,ammo:8}],
 "stone-wall":{c4:1,ammo:84},
 "metal-wall":{c4:3,ammo:70},
 "armored-wall":{c4:7,ammo:30},
 "high-stone":{c4:1,ammo:84},
 "high-stone-gate":{c4:1,ammo:84},
 "high-wood":{c4:1,ammo:1},
 "high-wood-gate":{c4:1,ammo:1},
 "garage-door":{c4:1,ammo:40},
 "metal-embrasure":{c4:1,ammo:78},
 "armored-door":{c4:2,ammo:30},
 "armored-double":{c4:2,ammo:30},
 "metal-window-bars":{c4:2},
 "reinforced-glass":{c4:2}
};
const MELEE_DATA={
"wood-wall":{
soft:[["Motosierra",105,"21 s",3],["Motopico",167,"25 s",3],["Espada recuperada",25,"31 s",1],["Espada larga",17,"34 s",2],["Cuchillo de combate",48,"34 s",4],["Machete",36,"36 s",2],["Hoz",42,"38 s",1],["Hacha recuperada",34,"43 s",1],["Pico recuperado",42,"53 s",1],["Hacha",79,"1 min 11 s",2],["Pico",63,"1 min 35 s",2],["Hacha de piedra",120,"1 min 48 s",5],["Pico de piedra",220,"3 min 18 s",10],["Roca",1250,"27 min 5 s",37]],
hard:[["Motosierra",1042,"3 min 28 s",35],["Motopico",1667,"4 min 10 s",22],["Espada recuperada",250,"5 min 12 s",8],["Espada larga",167,"5 min 34 s",10],["Cuchillo de combate",480,"5 min 40 s",37],["Machete",358,"5 min 58 s",20],["Hoz",417,"6 min 15 s",8],["Hacha recuperada",334,"7 min 10 s",10],["Pico recuperado",417,"8 min 41 s",8],["Hacha",782,"11 min 44 s",12],["Pico",625,"15 min 38 s",11],["Hacha de piedra",1191,"17 min 52 s",46],["Pico de piedra",2193,"32 min 54 s",96],["Roca",12500,"4 h 30 min",368]]},
"metal-wall":{
 soft:[["Motopico",3334,"8 min 20 s",44],["Cuchillo de combate",1905,"22 min 14 s",147]],
 hard:[["Motopico",33334,"83 min 20 s",439],["Cuchillo de combate",19048,"3 h 42 min 14 s",1466]]},
"armored-wall":{
 soft:[["Motopico",6667,"16 min 40 s",87],["Cuchillo de combate",3810,"44 min 27 s",294]],
 hard:[["Motopico",66667,"2 h 46 min 40 s",878],["Cuchillo de combate",38096,"7 h 24 min 27 s",2931]]},
"stone-wall":{
soft:[["Motopico",667,"1 min 40 s",9],["Cuchillo de combate",409,"4 min 46 s",32],["Horca",250,"6 min 15 s",21],["Pico recuperado",358,"7 min 28 s",7],["Pico",417,"10 min 26 s",8],["Hacha recuperada",527,"10 min 59 s",10],["Espada larga",334,"11 min 8 s",23],["Machete",715,"11 min 55 s",29],["Hoz",834,"12 min 31 s",15],["Hacha",1000,"15 min",16],["Pico de piedra",782,"11 min 44 s",36],["Roca",2500,"54 min 10 s",76]],
hard:[["Motopico",6667,"16 min 40 s",88],["Cuchillo de combate",4082,"47 min 37 s",314],["Horca",2500,"62 min 30 s",209],["Pico recuperado",3572,"1 h 14 min",65],["Pico",4167,"1 h 44 min",74],["Hacha recuperada",5264,"1 h 49 min",96],["Espada larga",3334,"1 h 51 min",223],["Machete",7143,"1 h 59 min",286],["Hoz",8334,"2 h 5 min",147],["Hacha",10000,"2 h 30 min",152],["Pico de piedra",7813,"1 h 57 min",356],["Roca",25000,"9 h 1 min",758]]},
"wood-door":{hard:[["Motosierra",1112,"3 min 42 s",38],["Espada de chatarra",267,"5 min 34 s",9],["Mandoble",178,"5 min 56 s",12],["Machete",381,"6 min 21 s",15],["Motopico",2667,"6 min 40 s",36]]},
"sheet-door":{hard:[["Martillo de chatarra",1250,"20 min 50 s",23]]},
"garage-door":{hard:[["Martillo de chatarra",3000,"50 min",54]]},
"armored-door":{hard:[["Martillo de chatarra",5000,"83 min 20 s",90],["Lucero del alba",3334,"111 min 8 s",209],["Remo",6667,"138 min 54 s",152],["Porra de caramelo",11112,"185 min 12 s",506],["Porra de hueso",16667,"194 min 27 s",695]]}};

const MELEE_EXTRA={
 "high-wood":{hard:[["Motosierra",2084,"6 min 57 s",70],["Espada recuperada",500,"10 min 25 s",16]]},
 "high-wood-gate":{hard:[["Motosierra",2084,"6 min 57 s",70],["Espada recuperada",500,"10 min 25 s",16]]},
 "high-stone":{hard:[["Motopico",6667,"16 min 40 s",88],["Cuchillo de combate",4082,"47 min 37 s",314]]},
 "high-stone-gate":{hard:[["Motopico",6667,"16 min 40 s",88],["Cuchillo de combate",4082,"47 min 37 s",314]]},
 "high-ice":{hard:[["Motopico",6667,"16 min 40 s",88],["Cuchillo de combate",4082,"47 min 37 s",314]]},
 "wood-window-bars":{hard:[["Motosierra",1042,"3 min 28 s",35],["Espada recuperada",250,"5 min 12 s",8]]},
 "metal-window-bars":{hard:[["Motopico",16667,"41 min 40 s",220],["Cuchillo de combate",9524,"1 h 51 min 7 s",733]]},
 "reinforced-glass":{hard:[["Motopico",16667,"41 min 40 s",220],["Cuchillo de combate",9524,"1 h 51 min 7 s",733]]},
 "strengthened-glass":{hard:[["Motopico",11667,"29 min 10 s",154],["Cuchillo de combate",6667,"1 h 17 min 47 s",513]]},
 "wood-shutter":{hard:[["Motopico",27,"4 s",1],["Cuchillo de combate",12,"8 s",1]]},
 "shop-front":{hard:[["Motosierra",2778,"9 min 16 s",93],["Espada recuperada",667,"13 min 54 s",21]]},
 "prison-wall":{hard:[["Martillo de chatarra",1500,"25 min",27]]},
 "prison-gate":{hard:[["Martillo de chatarra",1500,"25 min",27]]},
 "chainlink-fence":{hard:[["Martillo de chatarra",500,"8 min 20 s",9]]},
 "chainlink-gate":{hard:[["Martillo de chatarra",375,"6 min 15 s",7]]},
 "netting":{hard:[["Motopico",334,"50 s",5],["Cuchillo de combate",143,"1 min 40 s",11]]},
 "floor-grill":{hard:[["Martillo de chatarra",125,"2 min 5 s",3]]},
 "tool-cupboard":{hard:[["Motosierra",556,"1 min 51 s",19],["Espada recuperada",134,"2 min 48 s",5]]},
 "auto-turret":{hard:[["Martillo de chatarra",34,"34 s",1],["Hacha recuperada",50,"1 min 2 s",1],["Motopico",134,"20 s",2]]},
 "flame-turret":{hard:[["Hacha recuperada",15,"19 s",1],["Motopico",40,"6 s",1],["Martillo de chatarra",50,"50 s",2]]},
 "shotgun-trap":{hard:[["Hacha recuperada",15,"19 s",1],["Motopico",40,"6 s",1],["Martillo de chatarra",50,"50 s",2]]},
 "sam-site":{hard:[["Martillo de chatarra",34,"34 s",1],["Hacha recuperada",50,"1 min 2 s",1],["Motopico",134,"20 s",2]]},
 "tool-cupboard":{hard:[["Martillo de chatarra",334,"5 min 34 s",9],["Hacha recuperada",182,"3 min 48 s",4],["Motopico",1334,"3 min 20 s",18]]},
 "coffin":{hard:[["Martillo de chatarra",10,"10 s",1],["Hacha recuperada",15,"19 s",1],["Motopico",40,"6 s",1]]},
 "large-box":{hard:[["Martillo de chatarra",10,"10 s",1],["Hacha recuperada",15,"19 s",1],["Motopico",40,"6 s",1]]},
 "small-box":{hard:[["Martillo de chatarra",5,"5 s",1],["Hacha recuperada",8,"10 s",1],["Motopico",20,"3 s",1]]},
 "fridge":{hard:[["Martillo de chatarra",7,"7 s",1],["Hacha recuperada",10,"12 s",1],["Motopico",27,"4 s",1]]},
 "locker":{hard:[["Martillo de chatarra",17,"17 s",1],["Hacha recuperada",25,"31 s",1],["Motopico",67,"10 s",1]]},
 "vending-machine":{hard:[["Martillo de chatarra",42,"42 s",2],["Hacha recuperada",63,"1 min 19 s",2],["Motopico",167,"25 s",3]]},
 "workbench-1":{hard:[["Martillo de chatarra",17,"17 s",1],["Hacha recuperada",25,"31 s",1],["Motopico",67,"10 s",1]]},
 "workbench-2":{hard:[["Martillo de chatarra",17,"17 s",1],["Hacha recuperada",25,"31 s",1],["Motopico",67,"10 s",1]]},
 "workbench-3":{hard:[["Martillo de chatarra",25,"25 s",1],["Hacha recuperada",38,"47 s",1],["Motopico",100,"15 s",2]]},
 "furnace":{hard:[["Martillo de chatarra",17,"17 s",1],["Hacha recuperada",25,"31 s",1],["Motopico",67,"10 s",1]]},
 "large-furnace":{hard:[["Martillo de chatarra",50,"50 s",2],["Hacha recuperada",75,"1 min 34 s",2],["Motopico",200,"30 s",3]]},
 "research-table":{hard:[["Martillo de chatarra",7,"7 s",1],["Hacha recuperada",10,"12 s",1],["Motopico",27,"4 s",1]]},
 "oil-refinery":{hard:[["Martillo de chatarra",50,"50 s",2],["Hacha recuperada",75,"1 min 34 s",2],["Motopico",200,"30 s",3]]},
 "metal-barricade":{hard:[["Martillo de chatarra",20,"20 s",1],["Hacha recuperada",30,"37 s",1],["Motopico",80,"12 s",2]]},
 "concrete-barricade":{hard:[["Martillo de chatarra",17,"17 s",1],["Hacha recuperada",25,"31 s",1],["Motopico",67,"10 s",1]]}
};
const MELEE_NO_SOFT=new Set([
 "wood-door","sheet-door","garage-door","armored-door","wood-double","sheet-double","armored-double",
 "ladder-hatch","armored-ladder-hatch","armored-triangle-hatch","prison-gate","chainlink-gate","high-wood","high-wood-gate",
 "high-stone","high-stone-gate","high-ice","wood-window-bars","metal-window-bars","reinforced-glass","strengthened-glass",
 "wood-shutter","metal-embrasure","shop-front","prison-wall","chainlink-fence","netting","floor-grill","tool-cupboard",
 "auto-turret","flame-turret","sam-site","shotgun-trap","large-box","small-box","locker","vending-machine","fridge","coffin",
 "workbench-1","workbench-2","workbench-3","furnace","large-furnace","research-table","oil-refinery","metal-barricade","concrete-barricade","large-battery"
]);
const MELEE_ALIAS={
 "wood-double":"wood-door","sheet-double":"sheet-door","armored-double":"armored-door",
"ladder-hatch":"sheet-door","armored-ladder-hatch":"armored-door",
 "armored-triangle-hatch":"armored-door"
};
function resolveMeleeData(item){
 if(MELEE_DATA[item.id])return MELEE_DATA[item.id];
 if(MELEE_EXTRA[item.id])return MELEE_EXTRA[item.id];
 if(MELEE_ALIAS[item.id])return MELEE_DATA[MELEE_ALIAS[item.id]];
 const tier=item.id.match(/^(wood|stone|metal|armored)-/);
 if(tier)return MELEE_DATA[({wood:"wood-wall",stone:"stone-wall",metal:"metal-wall",armored:"armored-wall"})[tier[1]]];
 return null;
}

const fmt = n => Math.round(n).toLocaleString("es-CL");
const plan = [];
const selectedRaidMethod = "best";
let prioritizeSpeed = false;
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
let raidIconByShort = new Map();
// Solo iconos de objetos vanilla predeterminados. No añadir shortnames de skins.
const RAID_ICON_ALIASES = {
  "wood-door": "door.hinged.wood",
  "sheet-door": "door.hinged.metal",
  "armored-door": "door.hinged.toptier",
  "wood-double": "door.double.hinged.wood",
  "sheet-double": "door.double.hinged.metal",
  "armored-double": "door.double.hinged.toptier",
  "garage-door": "wall.frame.garagedoor",
  "ladder-hatch": "floor.ladder.hatch",
  "armored-ladder-hatch": "floor.ladder.hatch.toptier",
  "armored-triangle-hatch": "floor.triangle.ladder.hatch.toptier",
  "high-stone": "wall.external.high.stone",
  "high-wood": "wall.external.high",
  "high-wood-gate": "gates.external.high.wood",
  "high-stone-gate": "gates.external.high.stone",
  "high-ice": "wall.external.high.ice",
  "shop-front": "wall.frame.shopfront",
  "wood-window-bars": "wall.window.bars.wood",
  "metal-window-bars": "wall.window.bars.metal",
  "reinforced-glass": "wall.window.bars.toptier",
  "strengthened-glass": "wall.window.glass.reinforced",
  "wood-shutter": "shutter.wood.a",
  "metal-embrasure": "shutter.metal.embrasure.a",
  "floor-grill": "floor.grill",
  "prison-wall": "wall.frame.cell",
  "prison-gate": "wall.frame.cell.gate",
  "chainlink-fence": "wall.frame.fence",
  "chainlink-gate": "wall.frame.fence.gate",
  "netting": "wall.frame.netting",
  "auto-turret": "autoturret",
  "flame-turret": "flameturret",
  "sam-site": "samsite",
  "shotgun-trap": "guntrap",
  "metal-barricade": "barricade.metal",
  "concrete-barricade": "barricade.concrete",
  "tool-cupboard": "cupboard.tool",
  "large-box": "box.wooden.large",
  "small-box": "box.wooden",
  "locker": "locker",
  "vending-machine": "vending.machine",
  "fridge": "fridge",
  "workbench-1": "workbench1",
  "workbench-2": "workbench2",
  "workbench-3": "workbench3",
  "furnace": "furnace",
  "large-furnace": "furnace.large",
  "research-table": "research.table",
  "oil-refinery": "small.oil.refinery",
  "large-battery": "electric.battery.rechargable.large"
};
// Capturas oficiales del modelo de cada pared en Rust Wiki (una imagen distinta por material).
const RAID_WALL_IMAGES = {
  "wood-wall": "https://wiki.rustclash.com/img/screenshots/wall1.png",
  "stone-wall": "https://wiki.rustclash.com/img/screenshots/wall2.png",
  "metal-wall": "https://wiki.rustclash.com/img/screenshots/wall3.png",
  "armored-wall": "https://wiki.rustclash.com/img/screenshots/wall4.png"
};
function getRaidIcon(item){
  // Las paredes usan su captura específica; el resto usa únicamente el shortname vanilla exacto, nunca variantes de skins.
  if(RAID_WALL_IMAGES[item.id])return RAID_WALL_IMAGES[item.id];
  const short=RAID_ICON_ALIASES[item.id];
  if(!short)return "";
  const icon=raidIconByShort.get(short);
  if(!icon || icon.s!==short)return "";
  return "https://wiki.rustclash.com/img/items180/"+encodeURIComponent(short)+".png";
}
fetch("raid-icons.json?v=3",{cache:"no-cache"}).then(r=>r.ok?r.json():null).then(data=>{
  if(!data?.items)return;
  for(const icon of data.items)raidIconByShort.set(icon.s,icon);
  renderPlan();
}).catch(()=>{});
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
function estimateRaidSeconds(counts){
  let seconds=0;
  for(const [id,count] of Object.entries(counts)){
    if(count<=0)continue;
    if(id==="ammo"){
      const reloads=Math.max(0,Math.ceil(count/30)-1);
      seconds+=1+count*0.13+reloads*4.4;
    }else if(id==="rocket"||id==="hv"){
      seconds+=3+Math.max(0,count-1)*6.16;
    }else if(id==="c4"){
      seconds+=0.75+Math.max(0,count-1)*1.5+10;
    }else if(id==="satchel"){
      seconds+=0.75+Math.max(0,count-1)*1.5+count*10.4*1.25;
    }else if(id==="beancan"){
      seconds+=0.75+Math.max(0,count-1)*0.5+count*3.75*1.18;
    }else if(id==="propaneDeployed"){
      seconds+=0.75+Math.max(0,count-1)*1.5+count*6;
    }else{
      seconds+=count*5;
    }
  }
  return seconds;
}
function getEntryCounts(item){
  const extra=EXTRA_COUNTS[item.id]||{};
  const candidates=[];
  for(const e of EXPLOSIVES){
    if(e.id==="propaneCatapult"||e.ineffective||e.id==="molotov")continue;
    const count=item.counts[e.id]??extra[e.id]??null;
    if(count==null||e.sulfur===null||count<=0)continue;
    const counts={[e.id]:count};
    candidates.push({counts,cost:getExplosiveMaterials(e.id,count).sulfur,time:estimateRaidSeconds(counts)});
  }
  const comboSet=MIXED_RAID_COMBOS[item.id];
  const combos=Array.isArray(comboSet)?comboSet:(comboSet?[comboSet]:[]);
  for(const combo of combos){
    const counts={...combo};
    const cost=Object.entries(counts).reduce((sum,[id,count])=>sum+getExplosiveMaterials(id,count).sulfur,0);
    if(Object.keys(counts).length>1)candidates.push({counts,cost,time:estimateRaidSeconds(counts)});
  }
  candidates.sort((a,b)=>prioritizeSpeed?(a.time-b.time||a.cost-b.cost):(a.cost-b.cost||a.time-b.time));
  return candidates[0]?.counts||item.best||{};
}
function itemCost(item){
  return Object.entries(getEntryCounts(item)).reduce((sum,[id,count])=>sum+count*(EXPLOSIVES.find(x=>x.id===id)?.sulfur||0),0);
}
function entrySulfur(item,amount){
  return Object.entries(getEntryCounts(item)).reduce((sum,[id,count])=>sum+getExplosiveMaterials(id,count*amount).sulfur,0);
}
function renderPlan(){
  if(!plan.length){
    planList.innerHTML='<div class="raid-empty"><span>＋</span><b>Tu plan está vacío</b><p>Añade paredes o puertas para calcular la ruta más barata.</p></div>';
    return;
  }
  planList.innerHTML=plan.map(entry=>{
    const item=RAID_DATA.find(x=>x.id===entry.id);
    const selectedCounts=getEntryCounts(item);
    const parts=Object.entries(selectedCounts).filter(([,count])=>count>0).map(([id,count])=>count*entry.amount+" "+(EXPLOSIVES.find(x=>x.id===id)?.name||id));
    const methodUnavailable=!Object.keys(selectedCounts).length;
    const icon=getRaidIcon(item);return '<article class="raid-plan-item"><div class="raid-plan-main"><div class="raid-plan-heading">'+(icon?'<img class="raid-plan-image" src="'+icon+'" alt="" loading="lazy" onerror="this.hidden=true">':'')+'<div class="raid-plan-copy"><span class="raid-item-group">'+item.group+' · '+item.hp+' HP</span><h4>'+escapeHtml(item.name)+'</h4><p>'+escapeHtml(methodUnavailable?"Este objetivo no tiene datos para el método seleccionado.":parts.join(" + "))+'</p></div></div><strong>'+(methodUnavailable?"SIN DATOS":fmt(entrySulfur(item,entry.amount))+' <small>AZUFRE</small>')+'</strong></div><div class="raid-item-controls"><button type="button" data-minus="'+item.id+'" aria-label="Quitar uno">−</button><span>'+entry.amount+'</span><button type="button" data-plus="'+item.id+'" aria-label="Añadir uno">+</button><button type="button" class="raid-remove" data-remove="'+item.id+'">ELIMINAR</button></div></article>';
  }).join("");
}
function renderCompare(){
 const item=RAID_DATA.find(x=>x.id===targetSelect.value)||RAID_DATA[0],extra=EXTRA_COUNTS[item.id]||{};
 const label=document.querySelector("#raid-compare-target");
 if(label)label.textContent="OBJETIVO: "+item.name.toUpperCase()+" · "+fmt(item.hp)+" HP"+(item.group==="PUERTAS"?" · SIN LADO DÉBIL":" · LADO FUERTE");
 const methods=EXPLOSIVES.map(e=>{
  const count=item.counts[e.id]??extra[e.id]??null;
  if(count===null||e.sulfur===null||e.ineffective||e.id==="molotov"||e.id==="propaneCatapult")return null;
  const mats=getExplosiveMaterials(e.id,count);
  const cost=mats.sulfur;
  let note=e.id==="ammo"?"Requiere arma compatible":e.id==="satchel"||e.id==="beancan"?"Puede fallar (dud)":e.id==="propaneDeployed"?"Requiere bombona vacía y banco de trabajo nivel 2":"";
  return {e,count,cost,note,mats,time:estimateRaidSeconds({[e.id]:count})};
 }).filter(Boolean);
 const comboSet=MIXED_RAID_COMBOS[item.id];
 const combos=Array.isArray(comboSet)?comboSet:(comboSet?[comboSet]:[]);
 for(const combo of combos){
  const totals={sulfur:0,gunpowder:0,charcoal:0,lowGrade:0,components:[]};
  const componentTotals={};
  const parts=[];
  for(const [id,count] of Object.entries(combo)){
   const explosive=EXPLOSIVES.find(x=>x.id===id);
   if(!explosive||count<=0)continue;
   const mats=getExplosiveMaterials(id,count);
   totals.sulfur+=mats.sulfur;totals.gunpowder+=mats.gunpowder;totals.charcoal+=mats.charcoal;totals.lowGrade+=mats.lowGrade;
   for(const [name,amount] of (mats.components||[]))componentTotals[name]=(componentTotals[name]||0)+amount;
   parts.push(fmt(count)+" "+explosive.name);
  }
  totals.components=Object.entries(componentTotals);
  if(parts.length>1)methods.push({e:{id:"mixed",name:"Combinación: "+parts.join(" + ")},count:parts.join(" + "),cost:totals.sulfur,note:"Combinación mixta · daño por objetivo contrastado",mats:totals,time:estimateRaidSeconds(combo)});
 }
 methods.sort((a,b)=>prioritizeSpeed?(a.time-b.time||a.cost-b.cost||a.e.name.localeCompare(b.e.name)):(a.cost-b.cost||a.time-b.time||a.e.name.localeCompare(b.e.name)));
 const bestLabel=prioritizeSpeed?"MÁS RÁPIDO":"MÁS ECONÓMICO";
 compareBody.innerHTML=methods.length?methods.map(({e,count,cost,note,mats},index)=>
  '<tr'+(index===0?' class="raid-cheapest-row"':'')+'><td><b>'+escapeHtml(e.name)+'</b>'+(index===0?' <span class="raid-cheapest-label">'+bestLabel+'</span>':'')+'</td><td>'+(typeof count==='number'?fmt(count):escapeHtml(count))+'</td><td class="raid-cost">'+fmt(cost)+' azufre</td><td>'+fmt(mats.gunpowder)+'</td><td>'+fmt(mats.charcoal)+'</td><td>'+fmt(mats.lowGrade)+'</td><td>'+((mats.components||[]).map(([name,amount])=>escapeHtml(name)+": "+fmt(amount)).join(" · ")||"—")+'</td><td>'+note+'</td></tr>'
 ).join(""):'<tr><td colspan="8">No hay métodos con cantidades y costes verificados para esta estructura.</td></tr>';
 renderMelee();
}
function renderMelee(){
 const item=RAID_DATA.find(x=>x.id===targetSelect.value)||RAID_DATA[0],sideControl=document.querySelector("#raid-melee-side-control"),sideSelect=document.querySelector("#raid-melee-side");
 const noSoft=MELEE_NO_SOFT.has(item.id),side=noSoft?"hard":sideSelect.value;
 const body=document.querySelector("#raid-melee-body"),label=document.querySelector("#raid-melee-target"),data=resolveMeleeData(item);
 sideControl.hidden=noSoft;sideControl.style.display=noSoft?"none":"flex";
 if(!data||!data[side]){label.textContent="OBJETIVO: "+item.name.toUpperCase()+(noSoft?" · SIN LADO DÉBIL":"");body.innerHTML='<tr><td colspan="4">Todavía no hay datos de golpes verificados para esta estructura. No mostraremos estimaciones inventadas.</td></tr>';return;}
 label.textContent="OBJETIVO: "+item.name.toUpperCase()+" · "+(noSoft?"SIN LADO DÉBIL (PROTECCIÓN EXTERIOR)":side==="soft"?"LADO DÉBIL / INTERIOR":"LADO FUERTE / EXTERIOR");
 body.innerHTML=data[side].map(([tool,hits,time,worn],i)=>'<tr><td><b>'+escapeHtml(tool)+'</b>'+(i===0?'<small>Más rápido en esta lista</small>':'')+'</td><td>'+fmt(hits)+'</td><td>'+time+'</td><td>'+fmt(worn)+'</td></tr>').join("");
}
function getExplosiveMaterials(id,count){
  const recipes={
    c4:{sulfur:2200,gunpowder:1000,lowGrade:60,components:[["Explosivos",20],["Fragmentos de metal",200],["Tela",5],["Basura electrónica",2]]},
    rocket:{sulfur:1400,gunpowder:650,lowGrade:30,components:[["Explosivos",10],["Fragmentos de metal",100],["Tubería",2]]},
    satchel:{sulfur:480,gunpowder:240,components:[["Granadas de lata",4],["Alijo",1],["Fragmentos de metal",80],["Tela",10],["Cuerda",1]]},
    ammo:{sulfur:50,gunpowder:20,batch:2,components:[["Fragmentos de metal",10]]},
    hv:{sulfur:200,gunpowder:100,components:[["Tubería",1]]},
    beancan:{sulfur:120,gunpowder:60,components:[["Fragmentos de metal",20]]},
    propaneDeployed:{sulfur:900,gunpowder:450,lowGrade:20,components:[["Bombona de propano vacía",1]]},
     propaneCatapult:{sulfur:900,gunpowder:450,lowGrade:20,components:[["Bombona de propano vacía",1]]}
  };
  const recipe=recipes[id];
  if(!recipe)return {sulfur:count*(EXPLOSIVES.find(x=>x.id===id)?.sulfur||0),gunpowder:0,charcoal:0,lowGrade:0,components:[]};
  const units=recipe.batch?Math.ceil(count/recipe.batch):count;
  const gunpowder=units*recipe.gunpowder;
  return {sulfur:units*recipe.sulfur,gunpowder,charcoal:gunpowder*2,lowGrade:units*(recipe.lowGrade||0),components:(recipe.components||[]).map(([name,amount])=>[name,amount*units])};
}
function getCraftingMaterials(){
  const totals={sulfur:0,charcoal:0,gunpowder:0,lowGrade:0,propaneTanks:0};
  for(const entry of plan){
    const item=RAID_DATA.find(x=>x.id===entry.id);
    for(const [id,count] of Object.entries(getEntryCounts(item))){
      if(count<=0)continue;
      const mats=getExplosiveMaterials(id,count*entry.amount);
      totals.sulfur+=mats.sulfur;
      totals.gunpowder+=mats.gunpowder;
      totals.charcoal+=mats.charcoal;
      totals.lowGrade+=mats.lowGrade;
      totals.propaneTanks+=mats.propaneTanks||0;
      if(id==="propaneDeployed"||id==="propaneCatapult")totals.propaneTanks+=count*entry.amount;
    }
  }
  return totals;
}
function renderMaterials(){
  const m=getCraftingMaterials();
  const rows=[["Azufre",m.sulfur],["Carbón (mesa de mezclas)",m.charcoal],["Pólvora resultante (intermedio; no sumar)",m.gunpowder],["Combustible de baja calidad",m.lowGrade],["Bombona de propano vacía",m.propaneTanks]].filter(([,v])=>v>0);
  document.querySelector("#raid-materials").innerHTML=rows.map(([name,value])=>'<div><span>'+name+'</span><b>'+fmt(value)+'</b></div>').join("")||'<span class="raid-materials-empty">Añade estructuras para calcular los materiales.</span>';
}
function renderTotals(){
  const materials=getCraftingMaterials(),sulfur=materials.sulfur;
  const pieces=plan.reduce((sum,entry)=>sum+entry.amount,0);
  totalSulfur.textContent=fmt(sulfur);
  totalEntries.textContent=pieces+" "+(pieces===1?"PIEZA":"PIEZAS");
  const explosiveTotals={};
  for(const entry of plan){
    const item=RAID_DATA.find(x=>x.id===entry.id);
    for(const [id,count] of Object.entries(getEntryCounts(item))){
      if(count>0)explosiveTotals[id]=(explosiveTotals[id]||0)+count*entry.amount;
    }
  }
  const explosiveNames=Object.entries(explosiveTotals).map(([id,count])=>'<div><span>'+(EXPLOSIVES.find(x=>x.id===id)?.name||id)+'</span><b>'+fmt(count)+'</b></div>');
  const breakdown=document.querySelector("#raid-cost-breakdown");
  if(breakdown)breakdown.innerHTML='<div><span>Azufre necesario</span><b>'+fmt(materials.sulfur)+'</b></div><div><span>Carbón (mesa de mezclas)</span><b>'+fmt(materials.charcoal)+'</b></div><div><span>Pólvora resultante (intermedio)</span><b>'+fmt(materials.gunpowder)+'</b></div><div><span>Combustible de baja calidad</span><b>'+fmt(materials.lowGrade)+'</b></div><div><span>Bombonas de propano vacías</span><b>'+fmt(materials.propaneTanks)+'</b></div><div class="raid-breakdown-heading">EXPLOSIVOS A FABRICAR</div>'+(explosiveNames.join("")||'<span class="raid-materials-empty">Sin explosivos todavía.</span>');
  renderMaterials();
  const budget=Math.max(0,Number(budgetInput.value)||0);
  if(!budget){budgetResult.innerHTML='<span>Introduce tu azufre disponible para saber hasta dónde te alcanza.</span>';return;}
  const ratio=sulfur?Math.min(100,budget/sulfur*100):100;
  budgetResult.innerHTML='<div class="raid-budget-track"><i style="width:'+ratio+'%"></i></div><b>'+ (budget>=sulfur?"Te alcanza para todo el plan.":"Te faltan "+fmt(sulfur-budget)+" de azufre.")+'</b><span>Presupuesto: '+fmt(budget)+' · Plan: '+fmt(sulfur)+' · '+(sulfur?Math.floor(budget/sulfur*100):0)+'% cubierto</span>';
}
function render(){renderPlan();renderTotals();renderCompare();}
function populateSelect(filter=""){
  const query=filter.trim().toLocaleLowerCase("es");
  const filtered=RAID_DATA.filter(x=>!query||(x.name+" "+x.group).toLocaleLowerCase("es").includes(query));
  targetSelect.innerHTML=[...new Set(filtered.map(x=>x.group))].map(group=>'<optgroup label="'+group+'">'+filtered.filter(x=>x.group===group).map(x=>'<option value="'+x.id+'">'+x.name+'</option>').join("")+'</optgroup>').join("");
  if(!filtered.length)targetSelect.innerHTML='<option value="">No se encontraron objetivos</option>';
  renderCompare();
}
const raidSearch=document.querySelector("#raid-search");
raidSearch?.addEventListener("input",()=>populateSelect(raidSearch.value));

targetSelect.addEventListener("change",renderCompare);
const raidSpeedMode=document.querySelector("#raid-speed-mode");
raidSpeedMode?.addEventListener("change",()=>{
 prioritizeSpeed=raidSpeedMode.checked;
 const title=document.querySelector("#raid-mode-title");
 const description=document.querySelector("#raid-mode-description");
 if(title)title.textContent=prioritizeSpeed?"MÉTODO RÁPIDO · MENOR TIEMPO ESTIMADO":"MÉTODO ECONÓMICO · MENOR COSTE";
 if(description)description.textContent=prioritizeSpeed?"Prioriza las combinaciones que estimamos que destruyen cada estructura en menos tiempo.":"Elige automáticamente la combinación que necesita menos azufre para cada estructura.";
  const compareDescription=document.querySelector("#raid-compare-description");
  if(compareDescription)compareDescription.textContent=prioritizeSpeed?"La tabla compara explosivos individuales y combinaciones mixtas verificadas para el lado fuerte. El método con menor tiempo estimado aparece primero. Los objetivos sin combinación contrastada muestran solo los métodos individuales disponibles.":"La tabla compara explosivos individuales y combinaciones mixtas verificadas para el lado fuerte. El método más económico aparece primero. Los objetivos sin combinación contrastada muestran solo los métodos individuales disponibles.";
 render();
});
document.querySelector("#raid-melee-side").addEventListener("change",renderMelee);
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
  const lines=["PLAN DE RAID · RUSTLOGIX",...plan.map(entry=>{const item=RAID_DATA.find(x=>x.id===entry.id);const counts=getEntryCounts(item);const method=Object.entries(counts).map(([id,count])=>count*entry.amount+" "+(EXPLOSIVES.find(x=>x.id===id)?.name||id)).join(" + ")||"Sin datos para el método";return entry.amount+" × "+item.name+" — "+method+" — "+fmt(entrySulfur(item,entry.amount))+" azufre";}),"TOTAL: "+fmt(sulfur)+" azufre"];
  try{await navigator.clipboard.writeText(lines.join("\n"));copyButton.textContent="COPIADO ✓";setTimeout(()=>copyButton.textContent="COPIAR PLAN",1800);}catch{copyButton.textContent="NO SE PUDO COPIAR";}
});
populateSelect();
renderCompare();
render();
