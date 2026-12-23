import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const INDEX="https://raw.githubusercontent.com/tsgsOFFICIAL/rust-skin-archives/main/docs/skins.json";
const BASE="https://rust-skin-assets.pages.dev/models/";
const loader=new GLTFLoader();
let indexPromise=null,active=null,generation=0;
const norm=value=>String(value||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
function getIndex(){if(!indexPromise)indexPromise=fetch(INDEX).then(r=>{if(!r.ok)throw Error("No se pudo consultar el catálogo 3D.");return r.json();}).catch(e=>{indexPromise=null;throw e;});return indexPromise;}
function findRecord(index,piece){return index.find(record=>record.itemShortName===piece.shortName&&norm(record.displayName)===norm(piece.name)&&record.modelUrls?.length);}
function dispose(){generation++;if(!active)return;cancelAnimationFrame(active.raf);active.observer?.disconnect();active.controls.dispose();active.renderer.dispose();active=null;}
async function open({canvas,status,title,pieces}){
  dispose();const run=generation;status.hidden=false;status.textContent="Buscando los modelos 3D de cada prenda…";
  try{
    const index=await getIndex();if(run!==generation)return;
    const matches=(pieces||[]).map(piece=>({piece,record:findRecord(index,piece)}));
    const found=matches.filter(x=>x.record);if(!found.length)throw Error("No hay modelos 3D disponibles para las piezas de este conjunto.");
    const scene=new THREE.Scene();scene.background=new THREE.Color(0x111923);
    const camera=new THREE.PerspectiveCamera(38,1,.05,100);camera.position.set(0,3.2,8.5);
    const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:"high-performance"});
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
    scene.add(new THREE.HemisphereLight(0xe2edff,0x4b4140,2.1));
    const key=new THREE.DirectionalLight(0xffe6c8,3);key.position.set(4,6,5);scene.add(key);
    const fill=new THREE.DirectionalLight(0x91baff,1.4);fill.position.set(-4,3,-4);scene.add(fill);
    const floor=new THREE.Mesh(new THREE.CircleGeometry(7,64),new THREE.MeshStandardMaterial({color:0x202a36,roughness:.9}));floor.rotation.x=-Math.PI/2;floor.position.y=-.02;scene.add(floor);
    const grid=new THREE.GridHelper(12,36,0x536174,0x303b49);grid.position.y=-.01;scene.add(grid);
    const positions=[[-2.15,0.05,0],[0,0.05,0],[2.15,0.05,0],[-2.15,1.75,0],[0,1.75,0],[2.15,1.75,0]];
    let loaded=0;
    for(let i=0;i<found.length;i++){
      if(run!==generation)return;
      const {piece,record}=found[i];status.textContent="Cargando modelo "+(i+1)+" de "+found.length+": "+piece.name;
      const model=await loader.loadAsync(BASE+encodeURIComponent(record.modelUrls[0]));if(run!==generation)return;
      const root=model.scene;root.updateMatrixWorld(true);
      const box=new THREE.Box3().setFromObject(root);if(box.isEmpty())continue;
      const size=box.getSize(new THREE.Vector3());const center=box.getCenter(new THREE.Vector3());
      const maxDim=Math.max(size.x,size.y,size.z)||1;root.scale.setScalar(1.35/maxDim);root.position.set(-center.x*root.scale.x,-box.min.y*root.scale.y,0);
      const [x,y]=positions[i]||[0,0];root.position.x+=x;root.position.y+=y;
      root.traverse(obj=>{if(!obj.isMesh)return;obj.frustumCulled=false;obj.castShadow=true;obj.receiveShadow=true;const mats=Array.isArray(obj.material)?obj.material:[obj.material];mats.forEach(m=>{if(m?.map)m.map.colorSpace=THREE.SRGBColorSpace;});});
      scene.add(root);loaded++;
    }
    if(!loaded)throw Error("Los modelos encontrados no contienen geometría visible.");
    const controls=new OrbitControls(camera,canvas);controls.enableDamping=true;controls.minDistance=4;controls.maxDistance=16;controls.target.set(0,1.25,0);controls.update();
    const state={scene,camera,renderer,controls,raf:0,observer:null};active=state;
    const resize=()=>{const w=Math.max(canvas.clientWidth,1),h=Math.max(canvas.clientHeight,1);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};
    state.observer=new ResizeObserver(resize);state.observer.observe(canvas);resize();
    title.textContent=title.textContent+" · "+loaded+" MODELOS";
    status.textContent=loaded+" prendas mostradas como modelos independientes, sin personaje. Arrastra para girar la galería.";
    const draw=()=>{if(active!==state||run!==generation)return;state.raf=requestAnimationFrame(draw);controls.update();renderer.render(scene,camera);};draw();
  }catch(error){console.error("RustLogix prendas 3D:",error);if(run===generation){dispose();status.hidden=false;status.textContent=error.message||"No se pudieron cargar los modelos 3D.";}}
}
window.RustLogixOutfitViewer={open,close:dispose};
