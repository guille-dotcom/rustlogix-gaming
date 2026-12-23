import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const INDEX="https://raw.githubusercontent.com/tsgsOFFICIAL/rust-skin-archives/main/docs/skins.json";
const BASE="https://rust-skin-assets.pages.dev/models/";
const loader=new GLTFLoader();
let indexPromise=null,active=null,generation=0;
const norm=value=>String(value||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
function getIndex(){if(!indexPromise)indexPromise=fetch(INDEX).then(r=>{if(!r.ok)throw Error("No se pudo consultar el catálogo 3D.");return r.json();}).catch(e=>{indexPromise=null;throw e;});return indexPromise;}
function findRecord(index,piece){
  const name=norm(piece.name),short=norm(piece.shortName);
  const usable=record=>Array.isArray(record.modelUrls)&&record.modelUrls.length>0;
  const sameShort=record=>norm(record.itemShortName)===short;
  const sameName=record=>norm(record.displayName)===name;
  return index.find(record=>usable(record)&&sameShort(record)&&sameName(record))
    ||index.find(record=>usable(record)&&sameName(record))
    ||index.find(record=>usable(record)&&sameShort(record)&&norm(record.displayName).includes(name))
    ||null;
}
function dispose(){
  generation++;
  if(!active)return;
  cancelAnimationFrame(active.raf);
  active.observer?.disconnect();
  active.controls.dispose();
  active.renderer.dispose();
  active=null;
}
async function open({canvas,status,title,pieces,list}){
  dispose();const run=generation;status.hidden=false;status.textContent="Buscando modelos 3D disponibles…";
  try{
    const index=await getIndex();if(run!==generation)return;
    const entries=(pieces||[]).map(piece=>({piece,record:findRecord(index,piece)}));
    const found=entries.filter(entry=>entry.record);
    if(!found.length)throw Error("Este conjunto todavía no tiene prendas con modelo 3D disponible.");
    const scene=new THREE.Scene();scene.background=new THREE.Color(0x111923);
    const camera=new THREE.PerspectiveCamera(36,1,.05,100);camera.position.set(0,1.7,5.2);
    const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:"high-performance"});
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
    scene.add(new THREE.HemisphereLight(0xe2edff,0x4b4140,2.1));
    const key=new THREE.DirectionalLight(0xffe6c8,3);key.position.set(4,6,5);scene.add(key);
    const fill=new THREE.DirectionalLight(0x91baff,1.4);fill.position.set(-4,3,-4);scene.add(fill);
    const floor=new THREE.Mesh(new THREE.CircleGeometry(3.5,64),new THREE.MeshStandardMaterial({color:0x202a36,roughness:.9}));floor.rotation.x=-Math.PI/2;floor.position.y=-.02;scene.add(floor);
    const grid=new THREE.GridHelper(7,28,0x536174,0x303b49);grid.position.y=-.01;scene.add(grid);
    const controls=new OrbitControls(camera,canvas);controls.enableDamping=true;controls.minDistance=1.8;controls.maxDistance=9;controls.target.set(0,1,0);controls.update();
    const state={scene,camera,renderer,controls,raf:0,observer:null,current:null,selection:0,loadToken:0};active=state;
    const resize=()=>{const w=Math.max(canvas.clientWidth,1),h=Math.max(canvas.clientHeight,1);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};
    state.observer=new ResizeObserver(resize);state.observer.observe(canvas);resize();
    const renderList=()=>{
      list.replaceChildren();
      found.forEach((entry,i)=>{
        const button=document.createElement("button");button.type="button";button.className="skin-3d-piece-option"+(i===state.selection?" active":"");
        button.innerHTML='<span class="skin-3d-piece-index">'+String(i+1).padStart(2,"0")+'</span><span>'+String(entry.piece.label||entry.piece.name).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))+'</span>';
        button.setAttribute("aria-pressed",i===state.selection?"true":"false");
        button.addEventListener("click",()=>select(i));
        list.append(button);
      });
    };
    const select=async i=>{
      if(active!==state||run!==generation)return;
      state.selection=i;const token=++state.loadToken;renderList();
      const entry=found[i];title.textContent=entry.piece.name;
      status.hidden=false;status.textContent="Cargando "+entry.piece.name+"…";
      if(state.current){scene.remove(state.current);state.current=null;}
      try{
        const gltf=await loader.loadAsync(BASE+encodeURIComponent(entry.record.modelUrls[0]));
        if(active!==state||run!==generation||token!==state.loadToken)return;
        const root=gltf.scene;root.updateMatrixWorld(true);
        const box=new THREE.Box3().setFromObject(root);
        if(box.isEmpty())throw Error("El modelo no contiene geometría visible.");
        const size=box.getSize(new THREE.Vector3());const center=box.getCenter(new THREE.Vector3());
        const scale=2.15/(Math.max(size.x,size.y,size.z)||1);
        root.scale.setScalar(scale);
        root.position.set(-center.x*scale,-box.min.y*scale,0);
        root.traverse(obj=>{
          if(!obj.isMesh)return;
          obj.frustumCulled=false;obj.castShadow=true;obj.receiveShadow=true;
          const materials=Array.isArray(obj.material)?obj.material:[obj.material];
          materials.forEach(material=>{if(material?.map)material.map.colorSpace=THREE.SRGBColorSpace;});
        });
        scene.add(root);state.current=root;
        controls.target.set(0,Math.min(1.05,size.y*scale*.48),0);
        camera.position.set(0,Math.max(1.4,size.y*scale*.85),Math.max(3.2,size.y*scale*2.4));
        controls.update();
        status.hidden=true;
      }catch(error){
        if(active===state&&run===generation&&token===state.loadToken){status.hidden=false;status.textContent="No se pudo cargar esta prenda: "+(error.message||"error del modelo");}
      }
    };
    renderList();
    await select(0);
    const draw=()=>{if(active!==state||run!==generation)return;state.raf=requestAnimationFrame(draw);controls.update();renderer.render(scene,camera);};draw();
  }catch(error){
    console.error("RustLogix prendas 3D:",error);
    if(run===generation){dispose();status.hidden=false;status.textContent=error.message||"No se pudieron cargar los modelos 3D.";}
  }
}
window.RustLogixOutfitViewer={open,close:dispose};
