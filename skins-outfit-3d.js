import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

// El cuerpo y las prendas usan el mismo esqueleto de Rust.
// No usamos el maniquí ni las transformaciones por bounding-box de Rust Skin Archives.
const WORKER = "https://rustlogix-modelos-proxy.gnavapalma1.workers.dev";
const PLAYER_URL = WORKER + "/skins-v4/rust-25129251-20260906-r2/players/male-frank.glb";
const WEARABLE_BASE = "https://rust-skin-assets.pages.dev/models/";
const INDEX = "https://raw.githubusercontent.com/tsgsOFFICIAL/rust-skin-archives/main/docs/skins.json";

const norm = value => String(value || "")
  .toLowerCase()
  .normalize("NFD")
  .replace(/[\\u0300-\\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

const loader = new GLTFLoader();
let indexPromise = null;
let playerPromise = null;
let active = null;
let generation = 0;

function getIndex() {
  if (!indexPromise) {
    indexPromise = fetch(INDEX, { cache: "force-cache" }).then(response => {
      if (!response.ok) throw new Error("No se pudo consultar el catálogo de modelos.");
      return response.json();
    }).catch(error => {
      indexPromise = null;
      throw error;
    });
  }
  return indexPromise;
}

function getPlayer() {
  if (!playerPromise) {
    playerPromise = loader.loadAsync(PLAYER_URL).catch(error => {
      playerPromise = null;
      throw new Error("No se pudo cargar male-frank.glb: " + (error?.message || error));
    });
  }
  return playerPromise;
}

function findRecord(index, piece) {
  const wantedName = norm(piece.name);
  return index.find(record =>
    record.itemShortName === piece.shortName &&
    norm(record.displayName) === wantedName &&
    record.id
  );
}

function collectBones(root) {
  const bones = new Map();
  root.traverse(object => {
    if (object.isBone && !bones.has(object.name)) bones.set(object.name, object);
  });
  return bones;
}

function prepareWearable(root, key, playerBones) {
  const bones = collectBones(root);
  const skeletons = [];
  let matchedBones = 0;

  for (const name of bones.keys()) {
    if (playerBones.has(name)) matchedBones++;
  }

  root.traverse(object => {
    if (object.isSkinnedMesh && object.skeleton) skeletons.push(object.skeleton);
    if (!object.isMesh) return;
    object.frustumCulled = false;
    object.castShadow = true;
    object.receiveShadow = true;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material) continue;
      if (material.map) material.map.colorSpace = THREE.SRGBColorSpace;
      if ("roughness" in material) material.roughness = Math.min(material.roughness ?? 0.8, 0.82);
      if ("metalness" in material) material.metalness = Math.min(material.metalness ?? 0.1, 0.75);
      material.needsUpdate = true;
    }
  });

  return { root, bones, skeletons, key, matchedBones };
}

function syncWearable(wearable, playerBones) {
  for (const [name, garmentBone] of wearable.bones) {
    const bodyBone = playerBones.get(name);
    if (!bodyBone) continue;
    garmentBone.position.copy(bodyBone.position);
    garmentBone.quaternion.copy(bodyBone.quaternion);
    garmentBone.scale.copy(bodyBone.scale);
    garmentBone.updateMatrix();
  }
  wearable.root.updateMatrixWorld(true);
  for (const skeleton of wearable.skeletons) skeleton.update();
}

// Los modelos de ropa del catálogo son normalmente mallas estáticas, no ropa
// skinned con el mismo armature de male-frank. Se colocan por medidas, como
// hace el visor original de Rust Skin Archives, sin sustituir el cuerpo.
function fitStaticWearable(wearable, player, shortName) {
  const slot = ({
    pants: { top: 1.06, depth: 1.15 },
    "pants.shorts": { top: 1.06, depth: 1.15 },
    "burlap.trousers": { top: 1.06, depth: 1.15 },
    "attire.hide.pants": { top: 1.06, depth: 1.15 },
    "attire.hide.skirt": { top: 1.06, depth: 1.15 },
    "roadsign.kilt": { top: 1.06, depth: 1.15 },
    "wood.armor.pants": { top: 1.06, depth: 1.15 },
    hoodie: { top: 1.52, depth: 1.15 },
    jacket: { top: 1.52, depth: 1.15 },
    "jacket.snow": { top: 1.52, depth: 1.15 },
    "metal.plate.torso": { top: 1.48, depth: 1.15 },
    "roadsign.jacket": { top: 1.48, depth: 1.15 },
    "wood.armor.jacket": { top: 1.52, depth: 1.15 },
    "attire.hide.vest": { top: 1.48, depth: 1.15 },
    "attire.hide.poncho": { top: 1.52, depth: 1.15 },
    "tshirt": { top: 1.5, depth: 1.15 },
    "tshirt.long": { top: 1.5, depth: 1.15 },
    "shirt.collared": { top: 1.5, depth: 1.15 },
    "shirt.tanktop": { top: 1.5, depth: 1.15 },
    "burlap.shirt": { top: 1.5, depth: 1.15 },
    "hat.beenie": { top: 1.76 },
    "hat.cap": { top: 1.76 },
    "hat.boonie": { top: 1.76 },
    "hat.miner": { top: 1.76 },
    "bucket.helmet": { top: 1.76 },
    "riot.helmet": { top: 1.76 },
    "coffeecan.helmet": { top: 1.76 },
    "wood.armor.helmet": { top: 1.76 },
    "burlap.headwrap": { top: 1.76 },
    "metal.facemask": { center: 1.58 },
    "mask.bandana": { center: 1.56 },
    "mask.balaclava": { center: 1.58 },
    "deer.skull.mask": { center: 1.62 },
    "shoes.boots": { bottom: true },
    "attire.hide.boots": { bottom: true },
    "burlap.shoes": { bottom: true }
  })[shortName] || { top: 1.06, depth: 1.15 };

  player.updateMatrixWorld(true);
  wearable.root.updateMatrixWorld(true);
  const bodyBox = new THREE.Box3().setFromObject(player);
  const garmentBox = new THREE.Box3().setFromObject(wearable.root);
  if (bodyBox.isEmpty() || garmentBox.isEmpty()) return false;

  const bodySize = bodyBox.getSize(new THREE.Vector3());
  const bodyCenter = bodyBox.getCenter(new THREE.Vector3());
  const garmentCenter = garmentBox.getCenter(new THREE.Vector3());
  const heightScale = bodySize.y / 1.8;
  let targetY;
  if (slot.bottom) targetY = bodyBox.min.y;
  else if (slot.center !== undefined) targetY = bodyBox.min.y + slot.center * heightScale;
  else targetY = bodyBox.min.y + slot.top * heightScale;

  const placement = new THREE.Group();
  placement.name = "RustLogix-Fitted-" + shortName;
  placement.scale.set(1, 1, slot.depth || 1);
  placement.position.set(
    bodyCenter.x - garmentCenter.x,
    slot.bottom ? targetY - garmentBox.min.y : slot.center !== undefined
      ? targetY - garmentCenter.y : targetY - garmentBox.max.y,
    bodyCenter.z - garmentCenter.z * placement.scale.z
  );
  placement.add(wearable.root);
  wearable.placement = placement;
  wearable.staticFit = true;
  return true;
}

function stop() {
  generation++;
  if (!active) return;
  cancelAnimationFrame(active.raf);
  active.resizeObserver?.disconnect();
  active.controls.dispose();
  active.renderer.dispose();
  active = null;
}

async function open({ canvas, status, title, setName, pieces }) {
  stop();
  const myGeneration = generation;
  status.hidden = false;
  status.textContent = "Cargando el personaje original y preparando las prendas…";

  try {
    const [index, playerGltf] = await Promise.all([getIndex(), getPlayer()]);
    if (myGeneration !== generation) return false;

    const matched = (pieces || []).map(piece => ({ piece, record: findRecord(index, piece) }));
    const available = matched.filter(entry => entry.record);
    const missing = matched.length - available.length;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111923);
    const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
    camera.position.set(0, 1.55, 4.8);

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    scene.add(new THREE.HemisphereLight(0xddeaff, 0x45404a, 2));
    const keyLight = new THREE.DirectionalLight(0xffe4c2, 3);
    keyLight.position.set(3, 5, 4);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0x8ebaff, 1.4);
    fillLight.position.set(-4, 2, -3);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight(0xffffff, 1.6);
    rimLight.position.set(0, 4, -4);
    scene.add(rimLight);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(2.8, 64),
      new THREE.MeshStandardMaterial({ color: 0x202a36, roughness: 0.88 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.015;
    scene.add(floor);
    const grid = new THREE.GridHelper(5.5, 22, 0x536174, 0x303b49);
    grid.position.y = -0.005;
    scene.add(grid);

    // Se reutiliza el modelo y la misma orientación del vestidor.html.
    const player = playerGltf.scene;
    player.name = "RustLogix-Male-Frank-Original";
    player.traverse(object => {
      if (!object.isMesh) return;
      object.frustumCulled = false;
      object.castShadow = true;
      object.receiveShadow = true;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material?.map) material.map.colorSpace = THREE.SRGBColorSpace;
      }
    });
    scene.add(player);

    const playerBones = collectBones(player);
    let mixer = null;
    if (playerGltf.animations?.length) {
      mixer = new THREE.AnimationMixer(player);
      const standing = playerGltf.animations.find(clip => clip.name.toLowerCase() === "standing")
        || playerGltf.animations[0];
      mixer.clipAction(standing).play();
    }

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.minDistance = 2;
    controls.maxDistance = 7;
    controls.target.set(0, 1.05, 0);

    const state = {
      scene, camera, renderer, controls, mixer, playerBones, wearables: [],
      raf: 0, resizeObserver: null, clock: new THREE.Clock()
    };
    active = state;

    let totalMatchedBones = 0;
    for (let i = 0; i < available.length; i++) {
      if (myGeneration !== generation) return false;
      const entry = available[i];
      status.textContent = "Adaptando prenda " + (i + 1) + " de " + available.length + " al esqueleto del personaje…";

      const modelFile = entry.record.modelUrls?.[0];
      if (!modelFile) {
        console.warn("La skin no tiene un modelo 3D publicado:", entry.piece.name, entry.record);
        continue;
      }
      // Los GLB del catálogo se publican en /models/ usando el nombre de modelUrls.
      const url = WEARABLE_BASE + encodeURIComponent(modelFile);
      const gltf = await loader.loadAsync(url);
      if (myGeneration !== generation) return false;

      const wearable = prepareWearable(gltf.scene, entry.piece.shortName, playerBones);
      wearable.root.name = "RustLogix-Outfit-" + entry.piece.shortName;
      if (!wearable.matchedBones) {
        console.warn("La prenda no comparte huesos con male-frank:", entry.piece.name, url);
      }
      totalMatchedBones += wearable.matchedBones;
      if (!wearable.matchedBones) {
        if (!fitStaticWearable(wearable, player, entry.piece.shortName)) {
          console.warn("No se pudo ajustar la prenda por medidas:", entry.piece.name);
          continue;
        }
        scene.add(wearable.placement);
      } else {
        scene.add(wearable.root);
        syncWearable(wearable, playerBones);
      }
      state.wearables.push(wearable);
    }

    camera.position.set(0, 1.55, 4.8);
    controls.target.set(0, 1.05, 0);
    controls.update();

    const resize = () => {
      const width = Math.max(canvas.clientWidth, 1);
      const height = Math.max(canvas.clientHeight, 1);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    state.resizeObserver = new ResizeObserver(resize);
    state.resizeObserver.observe(canvas);
    resize();

    title.textContent = setName + " · " + available.length + " prendas";
    status.textContent = "Personaje original conservado. " + available.length + " de " + (pieces || []).length +
      " prendas colocadas sobre el cuerpo." +
      (missing ? " " + missing + " piezas no tienen modelo disponible." : "") +
      (totalMatchedBones === 0 && available.length ? " Aviso: no se detectaron huesos compartidos; revisaremos esos modelos." : "");

    const draw = () => {
      if (active !== state || myGeneration !== generation) return;
      state.raf = requestAnimationFrame(draw);
      const delta = Math.min(state.clock.getDelta(), 0.05);
      if (state.mixer) state.mixer.update(delta);
      for (const wearable of state.wearables) {
        if (!wearable.staticFit) syncWearable(wearable, playerBones);
      }
      controls.update();
      renderer.render(scene, camera);
    };
    draw();
    return true;
  } catch (error) {
    console.error("RustLogix vestidor 3D:", error);
    if (myGeneration === generation) {
      stop();
      status.hidden = false;
      status.textContent = "No se pudo cargar el personaje o una de las prendas. Revisa la consola para identificar el modelo que falló.";
    }
    return false;
  }
}

window.RustLogixOutfitViewer = { open, close: stop };
