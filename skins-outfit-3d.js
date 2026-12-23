import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  specFor,
  preloadWorld,
  buildWorld,
  setWorldDay
} from "https://raw.githubusercontent.com/tsgsOFFICIAL/rust-skin-archives/main/docs/js/world3d.js";

const INDEX = "https://raw.githubusercontent.com/tsgsOFFICIAL/rust-skin-archives/main/docs/skins.json";
const MODEL_BASE = "https://rust-skin-assets.pages.dev/models/";
const norm = value => String(value || "")
  .toLowerCase()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

const loader = new GLTFLoader();
let indexPromise = null;
let active = null;
let generation = 0;

function getIndex() {
  if (!indexPromise) {
    indexPromise = fetch(INDEX, { cache: "force-cache" })
      .then(response => {
        if (!response.ok) throw new Error("No se pudo consultar el catálogo de modelos.");
        return response.json();
      })
      .catch(error => {
        indexPromise = null;
        throw error;
      });
  }
  return indexPromise;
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

function boundsOf(model) {
  model.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(model);
}

// Cada modelo GLB conserva la orientación que el convertidor del archivo
// original asignó a esa skin. El visor "En el mundo" la deshace cuando
// corresponde, antes de calcular la colocación sobre el maniquí.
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
  if (active.world) active.scene.remove(active.world.group);
  active.renderer.dispose();
  active = null;
}

async function open({ canvas, status, title, setName, pieces }) {
  stop();
  const myGeneration = generation;
  status.hidden = false;
  status.textContent = "Preparando el maniquí original de Rust y buscando las prendas…";

  try {
    const index = await getIndex();
    if (myGeneration !== generation) return false;

    const matched = (pieces || []).map(piece => ({
      piece,
      record: findRecord(index, piece)
    }));
    const available = matched.filter(entry =>
      entry.record && ["metal.facemask", "hoodie", "jacket", "metal.plate.torso", "pants", "shoes.boots"].includes(entry.piece.shortName)
    );
    const missing = matched.length - available.length;

    if (!available.length) {
      status.textContent = "Este conjunto todavía no tiene prendas con modelo 3D compatible.";
      return false;
    }

    status.textContent = "Descargando " + available.length + " modelos 3D…";
    const models = await Promise.all(available.map(async entry => {
      const url = MODEL_BASE + encodeURIComponent(entry.record.modelUrls[0]);
      const gltf = await loader.loadAsync(url);
      return { ...entry, model: gltf.scene };
    }));
    if (myGeneration !== generation) return false;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdce8ee);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 400);
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.minDistance = 2.2;
    controls.maxDistance = 16;
    controls.target.set(0, 0.95, 0);

    const state = {
      scene,
      camera,
      renderer,
      controls,
      world: null,
      raf: 0,
      resizeObserver: null
    };
    active = state;

    // Rust Skin Archives construye un maniquí masculino con las mismas
    // coordenadas de origen que sus prendas. Cada pieza aporta su soporte
    // de colocación original; todos los soportes se reúnen en una sola escena.
    for (let i = 0; i < models.length; i++) {
      if (myGeneration !== generation) return false;
      const entry = models[i];
      status.textContent = "Ajustando prenda " + (i + 1) + " de " + models.length + " al maniquí…";

      const spec = specFor(entry.piece.shortName);
      await preloadWorld(spec);
      if (myGeneration !== generation) return false;

      const model = entry.model;
      model.traverse(object => {
        if (object.isMesh) {
          object.castShadow = true;
          object.receiveShadow = true;
        }
      });

      const world = buildWorld(spec, model, {
        undoOrientation: makeOrientationHelper(model),
        bounds: boundsOf
      });

      if (!state.world) {
        state.world = world;
        scene.add(world.group);
      } else {
        // Solo añadimos el soporte de la prenda. Así todas se colocan
        // sobre el mismo cuerpo y no aparecen maniquíes duplicados.
        state.world.group.add(world.holder);
      }
    }

    if (myGeneration !== generation) return false;

    // Encuadre de cuerpo completo, independientemente de qué prenda se
    // haya cargado primero (por ejemplo, una máscara).
    camera.position.set(3.2, 2.15, 6.2);
    controls.target.set(0, 0.92, 0);
    controls.update();
    scene.fog = state.world.fog;
    scene.background = setWorldDay(state.world, true);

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

    const loaded = models.length;
    title.textContent = setName + " · " + loaded + " prendas";
    status.textContent = "Conjunto montado sobre el maniquí original: " +
      loaded + " de " + (pieces || []).length + " prendas." +
      (missing ? " Algunas piezas aún no tienen modelo 3D." : "");

    const draw = () => {
      if (active !== state || myGeneration !== generation) return;
      state.raf = requestAnimationFrame(draw);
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
      status.textContent = "No se pudo montar el maniquí o cargar las prendas. Revisa la conexión e inténtalo de nuevo.";
    }
    return false;
  }
}

window.RustLogixOutfitViewer = { open, close: stop };
