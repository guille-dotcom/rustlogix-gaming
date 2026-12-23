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

function getIndex(){
  if(!indexPromise)indexPromise=fetch(INDEX,{cache:"force-cache"}).then(r=>{if(!r.ok)throw Error("No se pudo consultar el catálogo de modelos.");return r.json();}).catch(e=>{indexPromise=null;throw e;});
  return indexPromise;
}
function bonesOf(root){const map=new Map();root.traverse(o=>{if(o.isBone&&!map.has(o.name))map.set(o.name,o)});return map;}
function dispose(root){if(!root)return;root.traverse(o=>{if(o.geometry)o.geometry.dispose();for(const m of (Array.isArray(o.material)?o.material:o.material?[o.material]:[])){for(const k of Object.keys(m))if(m[k]?.isTexture)m[k].dispose();m.dispose();}});}
function stop(){
  if(!active)return;
  cancelAnimationFrame(active.raf);active.resizeObserver?.disconnect();active.controls.dispose();
  for(const w of active.wearables){active.scene.remove(w.root);dispose(w.root);}
  if(active.player){active.scene.remove(active.player);dispose(active.player);}
  active.renderer.dispose();active=null;
}
async function loadGLB(url){return loader.loadAsync(url);}
function sync(w,state){
  for(const [name,garmentBone] of w.bones){
    const bodyBone=state.playerBones.get(name);if(!bodyBone)continue;
    garmentBone.position.copy(bodyBone.position);garmentBone.quaternion.copy(bodyBone.quaternion);garmentBone.scale.copy(bodyBone.scale);garmentBone.updateMatrix();
  }
  w.root.updateMatrixWorld(true);for(const skeleton of w.skeletons)skeleton.update();
}
function prepare(root){
  const bones=bonesOf(root),skeletons=[];
  root.traverse(o=>{
    if(o.isSkinnedMesh&&o.skeleton)skeletons.push(o.skeleton);
    if(o.isMesh){o.frustumCulled=false;const mats=Array.isArray(o.material)?o.material:[o.material];for(const m of mats){if(!m)continue;if(m.map)m.map.colorSpace=THREE.SRGBColorSpace;if("roughness" in m)m.roughness=Math.min(m.roughness??.8,.85);m.needsUpdate=true;}}
  });
  return {root,bones,skeletons};
}
function findRecord(index,piece){
  const target=norm(piece.name),slot=piece.shortName;
  return index.find(x=>x.itemShortName===slot&&norm(x.displayName)===target&&Array.isArray(x.modelUrls)&&x.modelUrls.length);
}
async function open({canvas,status,title,setName,pieces}){
  stop();status.hidden=false;status.textContent="Preparando personaje y buscando las piezas 3D del conjunto…";
  try{
    const [index,playerGltf]=await Promise.all([getIndex(),loadGLB(PLAYER)]);
    const scene=new THREE.Scene();scene.background=new THREE.Color(0x111923);
    const camera=new THREE.PerspectiveCamera(35,1,.1,100);camera.position.set(0,1.55,4.8);
    const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:"high-performance"});
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.18;
    scene.add(new THREE.HemisphereLight(0xddeaff,0x45404a,2));
    const key=new THREE.DirectionalLight(0xffe4c2,3);key.position.set(3,5,4);scene.add(key);
    const fill=new THREE.DirectionalLight(0x8ebaff,1.4);fill.position.set(-4,2,-3);scene.add(fill);
    const rim=new THREE.DirectionalLight(0xffffff,1.6);rim.position.set(0,4,-4);scene.add(rim);
    const floor=new THREE.Mesh(new THREE.CircleGeometry(2.8,64),new THREE.MeshStandardMaterial({color:0x202a36,roughness:.88}));floor.rotation.x=-Math.PI/2;floor.position.y=-.015;scene.add(floor);
    const grid=new THREE.GridHelper(5.5,22,0x536174,0x303b49);grid.position.y=-.005;scene.add(grid);
    const controls=new OrbitControls(camera,canvas);controls.target.set(0,1.05,0);controls.enableDamping=true;controls.minDistance=2;controls.maxDistance=7;
    const state={scene,camera,renderer,controls,player:null,playerBones:new Map(),mixer:null,wearables:[],raf:0,resizeObserver:null};active=state;
    state.player=playerGltf.scene;state.player.name="RustPlayer";
    state.player.traverse(o=>{if(o.isMesh){o.frustumCulled=false;if(o.material?.map)o.material.map.colorSpace=THREE.SRGBColorSpace;}});
    scene.add(state.player);state.playerBones=bonesOf(state.player);
    if(playerGltf.animations?.length){state.mixer=new THREE.AnimationMixer(state.player);const standing=playerGltf.animations.find(c=>c.name.toLowerCase()==="standing")||playerGltf.animations[0];state.mixer.clipAction(standing).play();}
    const resize=()=>{const w=Math.max(canvas.clientWidth,1),h=Math.max(canvas.clientHeight,1);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};
    state.resizeObserver=new ResizeObserver(resize);state.resizeObserver.observe(canvas);resize();
    const matched=(pieces||[]).map(piece=>({piece,record:findRecord(index,piece)}));
    const available=matched.filter(x=>x.record);
    const missing=matched.filter(x=>!x.record);
    status.textContent="Personaje cargado. Cargando "+available.length+" prendas disponibles…";
    const results=await Promise.allSettled(available.map(async ({record})=>{
      const gltf=await loadGLB(MODEL_BASE+encodeURIComponent(record.modelUrls[0]));
      if(active!==state){dispose(gltf.scene);return null;}
      const wearable=prepare(gltf.scene);scene.add(wearable.root);state.wearables.push(wearable);sync(wearable,state);return wearable;
    }));
    if(active!==state)return false;
    const failed=results.filter(x=>x.status==="rejected").length;
    const loaded=results.filter(x=>x.status==="fulfilled"&&x.value).length;
    title.textContent=setName+" · "+loaded+" prendas";
    if(loaded===0)status.textContent="El personaje se cargó, pero este conjunto aún no tiene prendas con modelo 3D coincidente. No se han sustituido por modelos incorrectos.";
    else status.textContent="Conjunto cargado: "+loaded+" de "+pieces.length+" prendas."+((missing.length||failed)?" Algunas piezas aún no tienen modelo 3D disponible.":"");
    const clock=new THREE.Clock();
    const draw=()=>{if(active!==state)return;state.raf=requestAnimationFrame(draw);const dt=Math.min(clock.getDelta(),.05);if(state.mixer)state.mixer.update(dt);for(const w of state.wearables)sync(w,state);controls.update();renderer.render(scene,camera);};
    draw();return true;
  }catch(e){console.error("RustLogix vestidor de conjuntos:",e);if(active)stop();status.hidden=false;status.textContent="No se pudo cargar el personaje o los modelos. Comprueba tu conexión e inténtalo de nuevo.";return false;}
}
window.RustLogixOutfitViewer={open,close:stop};
