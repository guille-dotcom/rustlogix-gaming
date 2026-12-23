import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
const INDEX="https://raw.githubusercontent.com/tsgsOFFICIAL/rust-skin-archives/main/docs/skins.json";
const ASSETS="https://rust-skin-assets.pages.dev/models/";
let indexPromise=null,active=null;
const norm=v=>String(v||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
async function getIndex(){if(!indexPromise)indexPromise=fetch(INDEX,{cache:"force-cache"}).then(r=>{if(!r.ok)throw Error("No se pudo consultar el índice 3D");return r.json();}).catch(e=>{indexPromise=null;throw e;});return indexPromise;}
function dispose(o){if(!o)return;o.traverse(n=>{if(n.geometry)n.geometry.dispose();for(const m of (Array.isArray(n.material)?n.material:n.material?[n.material]:[])){for(const k of Object.keys(m)){if(m[k]?.isTexture)m[k].dispose();}m.dispose();}});}
function close(){if(!active)return;cancelAnimationFrame(active.raf);active.ro?.disconnect();active.controls?.dispose();if(active.model){active.scene.remove(active.model);dispose(active.model);}active.environment?.dispose();active.renderer.dispose();active=null;}
async function open({canvas,status,skinName,shortName}){
 close();status.hidden=false;status.textContent="Buscando el modelo 3D de "+skinName+"…";
 try{
  const list=await getIndex(),same=list.filter(x=>norm(x.displayName)===norm(skinName));
  const item=norm(shortName);
  const record=same.find(x=>norm(x.itemShortName)===item&&x.modelUrls?.length)||null;
  if(!record){status.textContent="Esta skin todavía no tiene un modelo 3D disponible.";return false;}
  status.textContent="Cargando modelo 3D…";
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:"high-performance"});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x10151c);scene.add(new THREE.HemisphereLight(0xffffff,0x303744,1.7));
  const room=new RoomEnvironment(renderer),pmrem=new THREE.PMREMGenerator(renderer),environment=pmrem.fromScene(room).texture;scene.environment=environment;scene.environmentIntensity=0.8;pmrem.dispose();room.dispose();
  const light=(color,intensity,x,y,z,castsShadow=false)=>{const l=new THREE.DirectionalLight(color,intensity);l.position.set(x,y,z);if(castsShadow){l.castShadow=true;l.shadow.mapSize.set(1024,1024);l.shadow.camera.near=.1;l.shadow.camera.far=80;l.shadow.bias=-.00015;}scene.add(l);};
  light(0xffffff,2.5,5,8,7,true);light(0xffffff,1.15,-7,2,4);light(0xffffff,1.5,1,5,-8);
  const camera=new THREE.PerspectiveCamera(38,1,.01,1000),controls=new OrbitControls(camera,canvas);controls.enableDamping=true;controls.dampingFactor=.08;controls.enablePan=true;
  const state={renderer,scene,camera,controls,model:null,environment,raf:0,ro:null};active=state;
  const resize=()=>{const w=Math.max(canvas.clientWidth,1),h=Math.max(canvas.clientHeight,1);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};
  state.ro=new ResizeObserver(resize);state.ro.observe(canvas);resize();
  const gltf=await new GLTFLoader().loadAsync(ASSETS+encodeURIComponent(record.modelUrls[0]));
  if(active!==state){dispose(gltf.scene);return false;}
  state.model=gltf.scene;state.model.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;const materials=Array.isArray(node.material)?node.material:[node.material];for(const material of materials){if(!material)continue;if("envMapIntensity" in material)material.envMapIntensity=0.85;if(typeof material.roughness==="number")material.roughness=Math.max(.32,material.roughness*.84);for(const key of ["map","normalMap","roughnessMap","metalnessMap","aoMap","emissiveMap"]){const texture=material[key];if(texture?.isTexture){texture.anisotropy=renderer.capabilities.getMaxAnisotropy();texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;}}}}});scene.add(state.model);
  const box=new THREE.Box3().setFromObject(state.model),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()),d=Math.max(size.x,size.y,size.z,.1);
  state.model.position.sub(center);camera.position.set(d*1.8,d*1.05,d*2.6);camera.near=Math.max(d/1000,.001);camera.far=d*80;camera.updateProjectionMatrix();controls.target.set(0,0,0);controls.minDistance=d*.35;controls.maxDistance=d*12;controls.update();
  status.hidden=true;const draw=()=>{if(active!==state)return;state.raf=requestAnimationFrame(draw);controls.update();renderer.render(scene,camera);};draw();return true;
 }catch(e){console.error("RustLogix 3D:",e);if(active)close();status.hidden=false;status.textContent="No se pudo cargar el modelo 3D. Comprueba tu conexión e inténtalo de nuevo.";return false;}
}
window.RustLogixSkinViewer={open,close};
