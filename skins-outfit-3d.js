import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  specFor,
  preloadWorld,
  buildWorld
} from "https://cdn.jsdelivr.net/gh/tsgsOFFICIAL/rust-skin-archives@main/docs/js/world3d.js";

// Se conserva exactamente el mismo personaje base que utiliza vestidor.html.
const PLAYER_URL = "https://rustlogix-modelos-proxy.gnavapalma1.workers.dev/skins-v4/rust-25129251-20260906-r2/players/male-frank.glb";
const INDEX = "https://raw.githubusercontent.com/tsgsOFFICIAL/rust-skin-archives/main/docs/skins.json";
const MODEL_BASE = "https://rust-skin-assets.pages.dev/models/";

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
      throw new Error("No se pudo cargar el personaje original male-frank: " + (error?.message || error));
    });
  }
  return playerPromise;
}

function findRecord(index, piece) {
  const wantedName = norm(piece.name);
  return index.find(record =>
    record.itemShortName === piece.shortName &&
    norm(record.displayName) === wantedName &&
    Array.isArray(record.modelUrls) &&
    record.modelUrls.length > 0
  );
}

function makeOrientationHelper(model) {
  return raw => {
    for (const node of model.children) {
      if (!node.userData._rustlogixOriginalQuaternion) {
        node.userData._rustlogixOriginalQuaternion = node.quaternion.clone();
      }
      if (raw) node.quaternion.identity();
      else node.quaternion.copy(node.userData._rustlogixOriginalQuaternion);
      node.updateMatrix();
    }
  };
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
    const allowedSlots = ["metal.facemask", "hoodie", "jacket", "metal.plate.torso", "pants", "shoes.boots"];
    const available = matched.filter(entry => entry.record && allowedSlots.includes(entry.piece.shortName));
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

    // El personaje nunca se sustituye por los maniquíes auxiliares del catálogo.
    // Solo se añade a la escena el male-frank.glb que ya funciona en vestidor.html.
    const player = playerGltf.scene.clone(true);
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
      scene, camera, renderer, controls, mixer,
      raf: 0, resizeObserver: null,
      clock: new THREE.Clock()
    };
    active = state;

    if (!available.length) {
      status.textContent = "Personaje original cargado. Este conjunto todavía no tiene prendas con modelo 3D compatible.";
    } else {
      for (let i = 0; i < available.length; i++) {
        if (myGeneration !== generation) return false;
        const entry = available[i];
        status.textContent = "Adaptando prenda " + (i + 1) + " de " + available.length + " al personaje original…";

        const gltf = await loader.loadAsync(MODEL_BASE + encodeURIComponent(entry.record.modelUrls[0]));
        if (myGeneration !== generation) return false;

        const model = gltf.scene;
        model.name = "RustLogix-Outfit-" + entry.piece.shortName;
        model.traverse(object => {
          if (object.isMesh) {
            object.frustumCulled = false;
            object.castShadow = true;
            object.receiveShadow = true;
          }
        });

        // El catálogo calcula la colocación correcta de cada prenda sobre la
        // anatomía estándar de Rust. Conservamos únicamente el soporte y la
        // prenda resultante; descartamos su maniquí y su escenario completos.
        const spec = specFor(entry.piece.shortName);
        await preloadWorld(spec);
        if (myGeneration !== generation) return false;
        const placement = buildWorld(spec, model, {
          undoOrientation: makeOrientationHelper(model),
          bounds: object => {
            object.updateMatrixWorld(true);
            return new THREE.Box3().setFromObject(object);
          }
        });
        scene.add(placement.holder);
      }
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
      " prendas colocadas sobre male-frank." +
      (missing ? " Algunas piezas aún no tienen modelo 3D compatible." : "");

    const draw = () => {
      if (active !== state || myGeneration !== generation) return;
      state.raf = requestAnimationFrame(draw);
      const delta = Math.min(state.clock.getDelta(), 0.05);
      if (state.mixer) state.mixer.update(delta);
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
      status.textContent = "No se pudo cargar el personaje original o adaptar las prendas. Revisa la conexión e inténtalo de nuevo.";
    }
    return false;
  }
}

window.RustLogixOutfitViewer = { open, close: stop };
