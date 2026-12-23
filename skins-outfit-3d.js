import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

// male-frank sigue siendo el personaje visible. Las prendas estáticas se colocan
// usando las partes corporales oficiales de Rust como referencia geométrica alineada.
const WORKER = "https://rustlogix-modelos-proxy.gnavapalma1.workers.dev";
const PLAYER_URL = WORKER + "/skins-v4/rust-25129251-20260906-r2/players/male-frank.glb";
const WEARABLE_BASE = "https://rust-skin-assets.pages.dev/models/";
const INDEX = "https://raw.githubusercontent.com/tsgsOFFICIAL/rust-skin-archives/main/docs/skins.json";

const norm = value => String(value || "")
  .toLowerCase()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

const loader = new GLTFLoader();
let indexPromise = null;
let playerPromise = null;
let referenceBodyPromise = null;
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

/*
 * Cuerpo de referencia oficial del catálogo Rust Skin Archives.
 * Solo se utiliza para calcular la colocación de las prendas; nunca se añade
 * a la escena ni sustituye al male-frank visible.
 */
const REFERENCE_PLAYER_BASE = "https://raw.githubusercontent.com/tsgsOFFICIAL/rust-skin-archives/main/docs/world/player/";
const REFERENCE_PARTS = ["head", "eyes", "torso", "legs", "hands", "feet", "shorts"];
const objLoader = new OBJLoader();

function getReferenceBody() {
  if (!referenceBodyPromise) {
    referenceBodyPromise = Promise.all(REFERENCE_PARTS.map(name =>
      objLoader.loadAsync(REFERENCE_PLAYER_BASE + name + ".obj")
    )).then(objects => {
      const body = new THREE.Group();
      body.name = "RustLogix-Reference-Only";
      objects.forEach((object, index) => {
        const name = REFERENCE_PARTS[index];
        object.name = name;
        if (name === "shorts") {
          object.position.y = 0.6;
          object.scale.set(1.12, 1, 1.18);
        }
        body.add(object);
      });
      body.updateMatrixWorld(true);
      return body;
    }).catch(error => {
      referenceBodyPromise = null;
      throw new Error("No se pudo cargar el cuerpo de referencia oficial: " + (error?.message || error));
    });
  }
  return referenceBodyPromise;
}

function collectSurfacePoints(root, relativeTo = null, limit = 420) {
  root.updateMatrixWorld(true);
  if (relativeTo) relativeTo.updateMatrixWorld(true);
  const inverse = relativeTo ? relativeTo.matrixWorld.clone().invert() : null;
  const meshes = [];
  root.traverse(object => {
    if (object.isMesh && object.geometry?.attributes?.position) meshes.push(object);
  });
  const points = [];
  const vertex = new THREE.Vector3();
  const perMesh = Math.max(8, Math.ceil(limit / Math.max(meshes.length, 1)));

  for (const object of meshes) {
    const position = object.geometry.attributes.position;
    const budget = Math.min(perMesh, limit - points.length);
    if (budget <= 0) break;
    const stride = Math.max(1, Math.floor(position.count / budget));
    for (let i = 0; i < position.count && points.length < limit; i += stride) {
      if (object.isSkinnedMesh && typeof object.getVertexPosition === "function") {
        object.getVertexPosition(i, vertex);
      } else {
        vertex.fromBufferAttribute(position, i);
      }
      vertex.applyMatrix4(object.matrixWorld);
      if (inverse) vertex.applyMatrix4(inverse);
      points.push(vertex.clone());
      if (points.length >= limit) break;
    }
  }
  return points;
}

function pointBounds(points) {
  return new THREE.Box3().setFromPoints(points);
}

function nearestDistanceSquared(point, cloud) {
  let best = Infinity;
  for (const candidate of cloud) {
    const dx = point.x - candidate.x;
    const dy = point.y - candidate.y;
    const dz = point.z - candidate.z;
    const distance = dx * dx + dy * dy + dz * dz;
    if (distance < best) best = distance;
  }
  return best;
}

/*
 * Registra geométricamente el cuerpo OBJ del catálogo con male-frank.
 * No presupone que ambos modelos miren a +X o +Z: prueba los cuatro giros
 * posibles alrededor del eje vertical y elige el que mejor superpone sus
 * superficies. Así la orientación real del GLB decide, no un giro supuesto.
 */
function nearestPoint(point, cloud) {
  let best = null, bestDistance = Infinity;
  for (const candidate of cloud) {
    const distance = point.distanceToSquared(candidate);
    if (distance < bestDistance) { bestDistance = distance; best = candidate; }
  }
  return { point: best, distance: bestDistance };
}

// Horn/Kabsch: obtiene la rotación 3D que mejor lleva source hasta target.
function fitRigidTransform(source, target) {
  const count = Math.min(source.length, target.length);
  const sourceCenter = new THREE.Vector3();
  const targetCenter = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    sourceCenter.add(source[i]);
    targetCenter.add(target[i]);
  }
  sourceCenter.multiplyScalar(1 / count);
  targetCenter.multiplyScalar(1 / count);

  let sxx=0,sxy=0,sxz=0,syx=0,syy=0,syz=0,szx=0,szy=0,szz=0;
  for (let i = 0; i < count; i++) {
    const a = source[i].clone().sub(sourceCenter);
    const b = target[i].clone().sub(targetCenter);
    sxx += a.x*b.x; sxy += a.x*b.y; sxz += a.x*b.z;
    syx += a.y*b.x; syy += a.y*b.y; syz += a.y*b.z;
    szx += a.z*b.x; szy += a.z*b.y; szz += a.z*b.z;
  }

  const n = [
    [sxx+syy+szz, syz-szy, szx-sxz, sxy-syx],
    [syz-szy, sxx-syy-szz, sxy+syx, szx+sxz],
    [szx-sxz, sxy+syx, -sxx+syy-szz, syz+szy],
    [sxy-syx, szx+sxz, syz+szy, -sxx-syy+szz]
  ];
  const shift = n.reduce((sum,row)=>sum+row.reduce((a,b)=>a+Math.abs(b),0),0)+1;
  let q = [1,0,0,0];
  for (let iteration=0; iteration<64; iteration++) {
    const next = n.map((row,i)=>row.reduce((sum,value,j)=>sum+(value+(i===j?shift:0))*q[j],0));
    const length = Math.hypot(...next) || 1;
    q = next.map(value=>value/length);
  }
  const rotation = new THREE.Quaternion(q[1],q[2],q[3],q[0]).normalize();
  const translation = targetCenter.clone().sub(sourceCenter.applyQuaternion(rotation));
  return { rotation, translation };
}

/*
 * Ajusta el sistema de coordenadas del maniquí oficial al male-frank original.
 * Primero iguala las dimensiones de los tres ejes y después refina posición y
 * orientación con ICP 3D (correspondencias entre superficies), no solo cuatro
 * giros prefijados ni una escala uniforme. El personaje nunca se transforma.
 */
function alignReferenceSpace(referenceBody, player) {
  referenceBody.updateMatrixWorld(true);
  player.updateMatrixWorld(true);

  const referencePoints = collectSurfacePoints(referenceBody, null, 360);
  const playerPoints = collectSurfacePoints(player, player, 360);
  if (referencePoints.length < 30 || playerPoints.length < 30) {
    throw new Error("No hay suficientes vértices para adaptar las prendas al personaje.");
  }

  const referenceBox = pointBounds(referencePoints);
  const playerBox = pointBounds(playerPoints);
  const referenceSize = referenceBox.getSize(new THREE.Vector3());
  const playerSize = playerBox.getSize(new THREE.Vector3());
  const scale = new THREE.Vector3(
    playerSize.x / Math.max(referenceSize.x, 0.0001),
    playerSize.y / Math.max(referenceSize.y, 0.0001),
    playerSize.z / Math.max(referenceSize.z, 0.0001)
  );
  const referenceCenter = referenceBox.getCenter(new THREE.Vector3());
  const playerCenter = playerBox.getCenter(new THREE.Vector3());
  const scaledSource = referencePoints.map(point => point.clone().multiply(scale));
  const initialAngles = [0, Math.PI/2, Math.PI, -Math.PI/2];
  let best = null;

  for (const angle of initialAngles) {
    let rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),angle);
    let translation = playerCenter.clone().sub(referenceCenter.clone().multiply(scale).applyQuaternion(rotation));

    // ICP con recorte de correspondencias lejanas para ignorar diferencias de malla.
    for (let iteration=0; iteration<14; iteration++) {
      const pairs = [];
      for (const source of scaledSource) {
        const transformed = source.clone().applyQuaternion(rotation).add(translation);
        const nearest = nearestPoint(transformed,playerPoints);
        if (nearest.point) pairs.push({source,target:nearest.point,distance:nearest.distance});
      }
      pairs.sort((a,b)=>a.distance-b.distance);
      const kept = pairs.slice(0,Math.max(30,Math.floor(pairs.length*0.82)));
      const fit = fitRigidTransform(kept.map(pair=>pair.source),kept.map(pair=>pair.target));
      rotation = fit.rotation;
      translation = fit.translation;
    }

    const transformed = scaledSource.map(point=>point.clone().applyQuaternion(rotation).add(translation));
    let score = 0;
    for (const point of transformed) score += nearestDistanceSquared(point,playerPoints);
    for (const point of playerPoints) score += nearestDistanceSquared(point,transformed);
    score /= transformed.length + playerPoints.length;

    if (!best || score < best.score) best = {rotation,translation,score};
  }

  const localMatrix = new THREE.Matrix4().compose(best.translation,best.rotation,scale);
  player.updateMatrixWorld(true);
  const worldMatrix = player.matrixWorld.clone().multiply(localMatrix);
  const space = new THREE.Group();
  space.name = "RustLogix-Clothing-Alignment-ICP";
  space.matrixAutoUpdate = false;
  space.matrix.copy(worldMatrix);
  space.matrixWorldNeedsUpdate = true;
  space.userData.alignmentScore = best.score;
  space.updateMatrixWorld(true);
  console.info(
    "[RustLogix 3D] Alineación ICP:",
    "escala", scale.toArray().map(value=>value.toFixed(3)).join(", "),
    "error", Math.sqrt(best.score).toFixed(4)
  );
  return space;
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
function fitStaticWearable(wearable, referenceBody, referenceSpace, shortName) {
  // Este mapa replica los slots y las alturas del visor oficial.
  const specs = {
    "hat.beenie": ["head", { top: 1.76 }],
    "hat.cap": ["head", { top: 1.76 }],
    "hat.boonie": ["head", { top: 1.76 }],
    "hat.miner": ["head", { top: 1.76 }],
    "bucket.helmet": ["head", { top: 1.76 }],
    "riot.helmet": ["head", { top: 1.76 }],
    "coffeecan.helmet": ["head", { top: 1.76 }],
    "wood.armor.helmet": ["head", { top: 1.76 }],
    "burlap.headwrap": ["head", { top: 1.76 }],
    "mask.balaclava": ["head", { cy: 1.58 }],
    "mask.bandana": ["head", { cy: 1.56 }],
    "metal.facemask": ["head", { cy: 1.58 }],
    "deer.skull.mask": ["head", { cy: 1.62 }],
    tshirt: ["torso", { top: 1.5 }],
    "tshirt.long": ["torso", { top: 1.5 }],
    "shirt.collared": ["torso", { top: 1.5 }],
    "shirt.tanktop": ["torso", { top: 1.5 }],
    "burlap.shirt": ["torso", { top: 1.5 }],
    "attire.hide.vest": ["torso", { top: 1.48 }],
    "attire.hide.poncho": ["torso", { top: 1.52 }],
    hoodie: ["torso", { top: 1.52 }],
    jacket: ["torso", { top: 1.52 }],
    "jacket.snow": ["torso", { top: 1.52 }],
    "roadsign.jacket": ["torso", { top: 1.48 }],
    "metal.plate.torso": ["torso", { top: 1.48 }],
    "wood.armor.jacket": ["torso", { top: 1.52 }],
    pants: ["legs", { top: 1.06 }],
    "pants.shorts": ["legs", { top: 1.06 }],
    "burlap.trousers": ["legs", { top: 1.06 }],
    "attire.hide.pants": ["legs", { top: 1.06 }],
    "attire.hide.skirt": ["legs", { top: 1.06 }],
    "roadsign.kilt": ["legs", { top: 1.06 }],
    "wood.armor.pants": ["legs", { top: 1.06 }],
    "shoes.boots": ["feet", { bottom: 0 }],
    "attire.hide.boots": ["feet", { bottom: 0 }],
    "burlap.shoes": ["feet", { bottom: 0 }],
    "burlap.gloves": ["hands", { cy: 1.03 }],
    "tactical.gloves": ["hands", { cy: 1.03 }],
    "roadsign.gloves": ["hands", { cy: 1.03 }],
    "woodarmor.gloves": ["hands", { cy: 1.03 }],
    smallbackpack: ["back", { top: 1.45 }],
    largebackpack: ["back", { top: 1.47 }]
  };

  referenceBody.updateMatrixWorld(true);
  wearable.root.updateMatrixWorld(true);
  const garmentBox = new THREE.Box3().setFromObject(wearable.root);
  if (garmentBox.isEmpty()) return false;

  const center = garmentBox.getCenter(new THREE.Vector3());
  const [slotName, placementSpec] = specs[shortName] || ["torso", { top: 1.5 }];
  const partName = slotName === "back" ? "torso" : slotName;
  const part = referenceBody.getObjectByName(partName);
  const partCenter = part
    ? new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3())
    : new THREE.Vector3(0, 0, 0);

  let dy = 0;
  if (placementSpec.top !== undefined) dy = placementSpec.top - garmentBox.max.y;
  else if (placementSpec.bottom !== undefined) dy = placementSpec.bottom - garmentBox.min.y;
  else if (placementSpec.cy !== undefined) dy = placementSpec.cy - center.y;

  // El torso y las piernas se centran en la profundidad real de su malla,
  // no en una franja aproximada de todo el personaje.
  let zCenter = partCenter.z;
  let depthScale = 1;
  const windows = {
    torso: [1.1, 1.45, 0.18],
    legs: [0.85, 1.05, 0.3]
  };
  const windowSpec = windows[slotName];
  if (part && windowSpec) {
    const [y0, y1, halfWidth] = windowSpec;
    let zMin = Infinity, zMax = -Infinity;
    const vertex = new THREE.Vector3();
    part.updateMatrixWorld(true);
    part.traverse(object => {
      if (!object.isMesh || !object.geometry?.attributes?.position) return;
      const positions = object.geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        vertex.fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld);
        if (vertex.y >= y0 && vertex.y <= y1 && Math.abs(vertex.x) < halfWidth) {
          zMin = Math.min(zMin, vertex.z);
          zMax = Math.max(zMax, vertex.z);
        }
      }
    });
    if (Number.isFinite(zMin) && Number.isFinite(zMax)) {
      zCenter = (zMin + zMax) / 2;
      depthScale = 1.15;
    }
  }

  const holder = new THREE.Group();
  holder.name = "RustLogix-OfficialFit-" + shortName;
  holder.scale.z = depthScale;
  if (slotName === "back") {
    holder.position.set(-center.x, dy, -0.17 - center.z);
  } else if (slotName === "hands" && part) {
    holder.position.set(
      partCenter.x - center.x,
      partCenter.y - center.y,
      partCenter.z - center.z
    );
  } else {
    holder.position.set(-center.x, dy, zCenter - center.z * depthScale);
  }
  holder.add(wearable.root);
  wearable.placement = holder;
  wearable.staticFit = true;
  referenceSpace.add(holder);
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
    const [index, playerGltf, referenceBody] = await Promise.all([getIndex(), getPlayer(), getReferenceBody()]);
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
    let referencePose = "T-pose";
    if (playerGltf.animations?.length) {
      mixer = new THREE.AnimationMixer(player);
      // Las prendas del catálogo están construidas sobre el cuerpo de Rust en pose T.
      // Colocarlas con el personaje en standing deja mangas, hombros y torso fuera
      // de su sitio. Aplicamos la pose T antes de medir/colocar cualquier prenda.
      const tPose = playerGltf.animations.find(clip => {
        const name = clip.name.toLowerCase().replace(/[ _]/g, "-");
        return name === "t-pose" || name.includes("t-pose") || name.includes("tpose");
      });
      const standing = playerGltf.animations.find(clip => clip.name.toLowerCase() === "standing");
      const referenceClip = tPose || standing || playerGltf.animations[0];
      referencePose = referenceClip.name;
      const action = mixer.clipAction(referenceClip);
      action.reset();
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.play();
      // Fuerza la evaluación inicial para que las medidas se tomen ya en pose T.
      mixer.update(0);
    }

    // Alinear el cuerpo de referencia DESPUÉS de aplicar la pose de male-frank.
    const referenceSpace = alignReferenceSpace(referenceBody, player);
    scene.add(referenceSpace);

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
      status.textContent = "Montando prenda " + (i + 1) + " de " + available.length + " sobre el cuerpo de referencia…";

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
      totalMatchedBones += wearable.matchedBones;
      // Los GLB del catálogo no deben sincronizarse con huesos de male-frank:
      // pueden contener nombres de huesos coincidentes por casualidad, pero su
      // armature no es el del personaje. El visor oficial los monta como mallas
      // estáticas usando el cuerpo de referencia. Aplicamos ese método siempre.
      if (!fitStaticWearable(wearable, referenceBody, referenceSpace, entry.piece.shortName)) {
        console.warn("No se pudo ajustar la prenda por medidas:", entry.piece.name);
        continue;
      }
      wearable.matchedBones = 0;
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
    status.textContent = "Personaje male-frank conservado · montaje con cuerpo de referencia oficial alineado · pose: " + referencePose + ". " + available.length + " de " + (pieces || []).length +
      " prendas colocadas sobre el cuerpo." +
      (missing ? " " + missing + " piezas no tienen modelo disponible." : "");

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
