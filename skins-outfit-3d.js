import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const INDEX="https://raw.githubusercontent.com/tsgsOFFICIAL/rust-skin-archives/main/docs/skins.json";
const MODEL_BASE="https://rust-skin-assets.pages.dev/models/";
const WORKER="https://rustlogix-modelos-proxy.gnavapalma1.workers.dev";
const PLAYER=WORKER+"/skins-v4/rust-25129251-20260906-r2/players/male-frank.glb";
const norm=v=>String(v||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
let indexPromise=null,active=null;
const loader=new GLTFLoader();

// Los modelos del archivo son prendas estáticas en coordenadas del juego.
// Se colocan por el encuadre de cada pieza, no copiando las posiciones locales
// de sus huesos: hacerlo desplazaba mangas y pantalones fuera del personaje.
const WEAR={
  "metal.facemask":{center:1.58},
  hoodie:{top:1.52,depth:1.15},
  jacket:{top:1.52,depth:1.15},
  "metal.plate.torso":{top:1.48,depth:1.15},
  pants:{top:1.06,depth:1.15},
  "shoes.boots":{bottom:0}
};

function getIndex(){
  if(!indexPromise)indexPromise=fetch(INDEX,{cache:"force-cache"}).then(r=>{if(!r.ok)throw Error("No se pudo consultar el catálogo de modelos.");return r.json();}).catch(e=>{indexPromise=null;throw e;});
  return indexPromise;
}
function dispose(root){
  if(!root)return;
  root.traverse(o=>{
    if(o.geometry)o.geometry.dispose();
    for(const m of (Array.isArray(o.material)?o.material:o.material?[o.material]:[])){
      for(const k of Object.keys(m))if(m[k]?.isTexture)m[k].dispose();
      m.dispose();
    }
  });
}
function stop(){
  if(!active)return;
  cancelAnimationFrame(active.raf);
  active.resizeObserver?.disconnect();
  active.controls.dispose();
  for(const w of active.wearables){active.scene.remove(w);dispose(w);}
  if(active.player){active.scene.remove(active.player);dispose(active.player);}
  active.renderer.dispose();
  active=null;
}
async function loadGLB(url){return loader.loadAsync(url);}
function prepare(root){
  root.traverse(o=>{
    if(o.isMesh){
      o.frustumCulled=false;
      const mats=Array.isArray(o.material)?o.material:[o.material];
      for(const m of mats){
        if(!m)continue;
        if(m.map)m.map.colorSpace=THREE.SRGBColorSpace;
        if("roughness" in m)m.roughness=Math.min(m.roughness??.8,.85);
        m.needsUpdate=true;
      }
    }
  });
  return root;
}
function fitWearable(root,shortName,playerBounds){
  const spec=WEAR[shortName];
  if(!spec)return false;
  root.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(root);
  if(box.isEmpty())return false;
  const center=box.getCenter(new THREE.Vector3());
  const depth=spec.depth||1;
  const playerCenter=playerBounds.getCenter(new THREE.Vector3());
  let dy=0;
  if(spec.top!==undefined)dy=spec.top-box.max.y;
  else if(spec.bottom!==undefined)dy=spec.bottom-box.min.y;
  else if(spec.center!==undefined)dy=spec.center-center.y;
  // Mantiene la escala original del modelo y corrige el grosor frontal/trasero
  // de las prendas de torso y piernas, igual que el visor de referencia.
  root.scale.z*=depth;
  root.position.set(-center.x,dy,playerCenter.z-center.z*depth);
  root.updateMatrixWorld(true);
  return true;
}
function findRecord(index,piece){
  const target=norm(piece.name),slot=piece.shortName;
  return index.find(x=>x.itemShortName===slot&&norm(x.displayName)===target&&Array.isArray(x.modelUrls)&&x.modelUrls.length);
}
async function open({canvas,status,title,setName,pieces}){
  stop();
  status.hidden=false;
  status.textContent="Preparando personaje y buscando las piezas 3D del conjunto…";
  try{
    const [index,playerGltf]=await Promise.all([getIndex(),loadGLB(PLAYER)]);
    const scene=new THREE.Scene();
    scene.background=new THREE.Color(0x111923);
    const camera=new THREE.PerspectiveCamera(35,1,.1,100);
    camera.position.set(0,1.55,4.8);
    const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:"high-performance"});
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.18;
    scene.add(new THREE.HemisphereLight(0xddeaff,0x45404a,2));
    const key=new THREE.DirectionalLight(0xffe4c2,3);key.position.set(3,5,4);scene.add(key);
    const fill=new THREE.DirectionalLight(0x8ebaff,1.4);fill.position.set(-4,2,-3);scene.add(fill);
    const rim=new THREE.DirectionalLight(0xffffff,1.6);rim.position.set(0,4,-4);scene.add(rim);
    const floor=new THREE.Mesh(new THREE.CircleGeometry(2.8,64),new THREE.MeshStandardMaterial({color:0x202a36,roughness:.88}));
    floor.rotation.x=-Math.PI/2;floor.position.y=-.015;scene.add(floor);
    const grid=new THREE.GridHelper(5.5,22,0x536174,0x303b49);grid.position.y=-.005;scene.add(grid);
    const controls=new OrbitControls(camera,canvas);
    controls.target.set(0,1.0,0);controls.enableDamping=true;controls.minDistance=2;controls.maxDistance=7;
    const state={scene,camera,renderer,controls,player:null,wearables:[],raf:0,resizeObserver:null};
    active=state;
    state.player=prepare(playerGltf.scene);
    state.player.name="RustPlayer";
    scene.add(state.player);
    state.player.updateMatrixWorld(true);
    const playerBounds=new THREE.Box3().setFromObject(state.player);
    if(playerBounds.isEmpty())throw Error("El modelo del personaje no tiene geometría visible.");
    const resize=()=>{
      const w=Math.max(canvas.clientWidth,1),h=Math.max(canvas.clientHeight,1);
      renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
    };
    state.resizeObserver=new ResizeObserver(resize);state.resizeObserver.observe(canvas);resize();
    const matched=(pieces||[]).map(piece=>({piece,record:findRecord(index,piece)}));
    const available=matched.filter(x=>x.record&&WEAR[x.piece.shortName]);
    const missing=matched.filter(x=>!x.record||!WEAR[x.piece.shortName]);
    status.textContent="Personaje cargado. Ajustando "+available.length+" prendas al cuerpo…";
    const results=await Promise.allSettled(available.map(async ({piece,record})=>{
      const gltf=await loadGLB(MODEL_BASE+encodeURIComponent(record.modelUrls[0]));
      if(active!==state){dispose(gltf.scene);return null;}
      const root=prepare(gltf.scene);
      if(!fitWearable(root,piece.shortName,playerBounds)){dispose(root);throw Error("No se pudo ajustar "+piece.label);}
      scene.add(root);state.wearables.push(root);return root;
    }));
    if(active!==state)return false;
    const failed=results.filter(x=>x.status==="rejected").length;
    const loaded=results.filter(x=>x.status==="fulfilled"&&x.value).length;
    title.textContent=setName+" · "+loaded+" prendas";
    if(loaded===0)status.textContent="El personaje se cargó, pero este conjunto aún no tiene prendas con modelo 3D compatible.";
    else status.textContent="Conjunto cargado: "+loaded+" de "+pieces.length+" prendas."+((missing.length||failed)?" Algunas piezas aún no tienen modelo 3D disponible.":"");
    const clock=new THREE.Clock();
    const draw=()=>{
      if(active!==state)return;
      state.raf=requestAnimationFrame(draw);
      controls.update();
      renderer.render(scene,camera);
    };
    draw();
    return true;
  }catch(e){
    console.error("RustLogix vestidor de conjuntos:",e);
    if(active)stop();
    status.hidden=false;
    status.textContent="No se pudo cargar el personaje o los modelos. Comprueba tu conexión e inténtalo de nuevo.";
    return false;
  }
}
window.RustLogixOutfitViewer={open,close:stop};
