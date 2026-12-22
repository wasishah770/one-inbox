import { DEPARTMENT_CODES, type Department } from '@one-inbox/shared';
import * as THREE from 'three';
import {
  addDaylight,
  box,
  clamp01,
  COLORS,
  createRenderer,
  departmentModel,
  disposeScene,
  easeInOut,
  easeOutBack,
  envelopeModel,
  houseModels,
  merge,
  mosqueModel,
  paint,
  plasterMaterial,
  treeModel,
} from './model';

// The entrance: a scale model of the society. Messages arrive at the gate as envelopes and are
// carried to the department that handles them.

const ROWS = [8.2, 0, -8.2] as const;
const GATE = new THREE.Vector3(0, 1.6, 13);
const RISE_SECONDS = 1.1;
const FLIGHT_SECONDS = 3.4;
const LAUNCH_EVERY_SECONDS = 1.15;

interface Standing {
  readonly object: THREE.Object3D;
  /** Seconds after the start at which it begins to rise. */
  readonly delay: number;
}

export interface Town {
  /** Moves the camera to a department's building. */
  flyTo(department: Department | null): Promise<void>;
  dispose(): void;
}

export interface TownOptions {
  /** Text placed above each building. */
  readonly labels: ReadonlyMap<Department, HTMLElement>;
  /** Shows the finished model without movement. */
  readonly still: boolean;
}

export function createTown(container: HTMLElement, { labels, still }: TownOptions): Town {
  const renderer = createRenderer(container);
  const scene = new THREE.Scene();
  const material = plasterMaterial();
  const large = window.innerWidth > 900;
  addDaylight(scene, 27, large ? 4096 : 2048);

  const add = (geometry: THREE.BufferGeometry) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };

  add(groundModel());
  const table = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.ShadowMaterial({ opacity: 0.16 }),
  );
  table.rotation.x = -Math.PI / 2;
  table.position.y = -1.2;
  table.receiveShadow = true;
  scene.add(table);

  const standing: Standing[] = [];
  const buildings = new Map<Department, THREE.Mesh>();
  DEPARTMENT_CODES.forEach((department, index) => {
    const mesh = add(departmentModel(department));
    const side = index % 2 === 0 ? -1 : 1;
    mesh.position.set(side * 4.7, 0, ROWS[Math.floor(index / 2)] ?? 0);
    buildings.set(department, mesh);
    standing.push({ object: mesh, delay: 0.9 + index * 0.12 });
  });

  const mosque = add(mosqueModel());
  mosque.position.set(13.6, 0, -8.2);
  standing.push({ object: mosque, delay: 1.5 });

  const houses = placeHouses();
  const houseMeshes = houseModels().map((geometry, model) => {
    const mesh = new THREE.InstancedMesh(
      geometry,
      material,
      houses.filter((house) => house.model === model).length,
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // The bounds would be computed while the houses are still flat.
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });
  const trees = placeTrees();
  const treeMesh = new THREE.InstancedMesh(treeModel(), material, trees.length);
  treeMesh.castShadow = true;
  treeMesh.receiveShadow = true;
  treeMesh.frustumCulled = false;
  scene.add(treeMesh);

  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const scale = new THREE.Vector3();
  const place = new THREE.Vector3();

  function raise(seconds: number): void {
    const height = (delay: number) =>
      Math.max(0.001, easeOutBack(clamp01((seconds - delay) / RISE_SECONDS)));
    for (const { object, delay } of standing) object.scale.y = height(delay);
    houseMeshes.forEach((mesh, model) => {
      houses
        .filter((house) => house.model === model)
        .forEach((house, index) => {
          turn.setFromAxisAngle(up, house.turned ? Math.PI : 0);
          matrix.compose(
            place.set(house.x, 0, house.z),
            turn,
            scale.set(1, height(house.delay), 1),
          );
          mesh.setMatrixAt(index, matrix);
        });
      mesh.instanceMatrix.needsUpdate = true;
    });
    trees.forEach((tree, index) => {
      const grown = height(tree.delay) * tree.size;
      matrix.compose(place.set(tree.x, 0, tree.z), turn.identity(), scale.setScalar(grown));
      treeMesh.setMatrixAt(index, matrix);
    });
    treeMesh.instanceMatrix.needsUpdate = true;
  }

  // Envelopes: a small pool that is used again and again.
  const envelope = envelopeModel();
  const flights = Array.from({ length: 4 }, (_, index) => {
    const mesh = new THREE.Mesh(envelope, material);
    mesh.castShadow = true;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, number: index };
  });
  // Neighbouring flights go to opposite ends of the town.
  const order: readonly number[] = [3, 0, 5, 2, 1, 4];
  const middle = new THREE.Vector3();
  const goal = new THREE.Vector3();
  const curve = new THREE.QuadraticBezierCurve3();

  function fly(seconds: number): void {
    for (const flight of flights) {
      const started = flight.number * LAUNCH_EVERY_SECONDS;
      const t = (seconds - started) / FLIGHT_SECONDS;
      flight.mesh.visible = t > 0 && t < 1;
      if (t <= 0) continue;
      const department = DEPARTMENT_CODES[order[flight.number % order.length] ?? 0];
      const building = department === undefined ? undefined : buildings.get(department);
      if (building === undefined) continue;
      if (t >= 1) {
        // The building takes the letter in with a small nod.
        const after = (seconds - started - FLIGHT_SECONDS) / 0.35;
        building.scale.y = after < 1 ? 1 - 0.05 * Math.sin(after * Math.PI) : 1;
        if (after >= 1) flight.number += flights.length;
        continue;
      }
      goal.copy(building.position).setY(3.4);
      middle.lerpVectors(GATE, goal, 0.45).setY(8.5);
      curve.v0.copy(GATE);
      curve.v1.copy(middle);
      curve.v2.copy(goal);
      const eased = easeInOut(t) * 0.55 + t * 0.45;
      curve.getPoint(eased, flight.mesh.position);
      flight.mesh.rotation.set(
        0.5 + Math.sin(t * 7 + flight.number) * 0.22,
        Math.sin(t * 4 + flight.number) * 0.5,
        Math.sin(t * 6) * 0.25,
      );
      flight.mesh.scale.setScalar(1.25 * clamp01(t / 0.08) * clamp01((1 - t) / 0.1));
    }
  }

  // Camera.
  const camera = new THREE.PerspectiveCamera(20, 1, 5, 220);
  const home = new THREE.Vector3();
  const target = new THREE.Vector3(0, 0.6, 0);
  const lookAt = target.clone();
  const pointer = new THREE.Vector2();
  const eased = new THREE.Vector2();
  let journey: {
    start: number;
    readonly from: THREE.Vector3;
    readonly to: THREE.Vector3;
    readonly focus: THREE.Vector3;
    readonly done: () => void;
  } | null = null;

  function resize(): void {
    const { clientWidth: width, clientHeight: height } = container;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Beside the login form on wide screens, above it on narrow ones.
    const wide = width > 900;
    const distance = wide ? Math.max(82, 128 / camera.aspect) : Math.max(74, 88 / camera.aspect);
    home.set(0.52, 0.66, 1).normalize().multiplyScalar(distance);
    camera.setViewOffset(
      width,
      height,
      wide ? -width * 0.13 : 0,
      wide ? -height * 0.05 : height * 0.1,
      width,
      height,
    );
    if (still) draw(0);
  }

  function moveCamera(seconds: number): void {
    if (journey !== null) {
      const t = clamp01((seconds - journey.start) / 1.25);
      camera.position.lerpVectors(journey.from, journey.to, easeInOut(t));
      lookAt.lerpVectors(target, journey.focus, easeInOut(clamp01(t * 1.3)));
      camera.lookAt(lookAt);
      if (t === 1) journey.done();
      return;
    }
    eased.lerp(pointer, 0.04);
    const angle = Math.sin(seconds * 0.12) * 0.07 + eased.x * 0.09;
    camera.position.copy(home).applyAxisAngle(up, angle);
    camera.position.y += eased.y * 4;
    camera.lookAt(target);
  }

  const point = new THREE.Vector3();
  function placeLabels(seconds: number): void {
    const { clientWidth: width, clientHeight: height } = container;
    camera.updateMatrixWorld();
    for (const [department, element] of labels) {
      const building = buildings.get(department);
      if (building === undefined) continue;
      point.copy(building.position).setY(4.7).project(camera);
      element.style.transform = `translate(${((point.x + 1) / 2) * width}px, ${((1 - point.y) / 2) * height}px)`;
      element.style.opacity = journey === null && (still || seconds > 2.4) ? '1' : '0';
    }
  }

  function draw(seconds: number): void {
    moveCamera(seconds);
    placeLabels(seconds);
    renderer.render(scene, camera);
  }

  const timer = new THREE.Timer();
  timer.connect(document);
  let risen = false;
  if (still) {
    raise(60);
    fly(3.1);
  } else {
    renderer.setAnimationLoop((time) => {
      timer.update(time);
      const seconds = timer.getElapsed();
      if (!risen) {
        raise(seconds);
        risen = seconds > 5;
      }
      if (seconds > 2.6) fly(seconds - 2.6);
      draw(seconds);
    });
  }

  const onPointer = (event: PointerEvent) => {
    pointer.set(event.clientX / window.innerWidth - 0.5, event.clientY / window.innerHeight - 0.5);
  };
  window.addEventListener('pointermove', onPointer, { passive: true });
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  return {
    flyTo(department) {
      const building = department === null ? undefined : buildings.get(department);
      if (still) return Promise.resolve();
      const focus = building?.position.clone().setY(1.6) ?? new THREE.Vector3(0, 1, 0);
      return new Promise((done) => {
        camera.clearViewOffset();
        journey = {
          start: timer.getElapsed(),
          from: camera.position.clone(),
          to: focus.clone().add(home.clone().normalize().multiplyScalar(17)),
          focus,
          done,
        };
      });
    },
    dispose() {
      renderer.setAnimationLoop(null);
      timer.dispose();
      observer.disconnect();
      window.removeEventListener('pointermove', onPointer);
      disposeScene(scene, renderer);
    },
  };
}

/** The base board with its lots, lane markings and entrance gate. The streets are the board. */
function groundModel(): THREE.BufferGeometry {
  const board = new THREE.BoxGeometry(42, 1.2, 28);
  board.translate(0, -0.6, 0);
  const flat = board.toNonIndexed();
  const parts = [paint(flat, COLORS.road)];
  for (const z of ROWS) {
    for (const side of [-1, 1]) {
      parts.push(
        box([side * 4.7, 0, z], [5.4, 0.08, 6.2], COLORS.lot),
        box([side * 14, 0, z], [12, 0.08, 6.2], COLORS.lot),
      );
    }
  }
  for (let z = -12; z <= 12; z += 1.6) {
    parts.push(box([0, 0, z], [0.1, 0.012, 0.8], COLORS.plaster));
  }
  parts.push(
    box([-1.85, 0, 12.9], [0.55, 2.3, 0.7]),
    box([1.85, 0, 12.9], [0.55, 2.3, 0.7]),
    box([0, 2.3, 12.9], [5, 0.5, 0.9]),
    box([0, 2.42, 13.37], [3.6, 0.26, 0.03], COLORS.yellow),
  );
  // Lots still for sale carry a yellow marker.
  for (const x of [-18.2, -15.7, -13.2]) {
    parts.push(
      box([x, 0.08, -10], [1.9, 0.03, 2.3], COLORS.plaster),
      box([x, 0.08, -9.2], [0.05, 0.8, 0.05], COLORS.opening),
      box([x, 0.7, -9.2], [0.7, 0.36, 0.05], COLORS.yellow),
    );
  }
  return merge(parts);
}

function placeHouses() {
  const houses: { x: number; z: number; turned: boolean; model: number; delay: number }[] = [];
  ROWS.forEach((row, rowIndex) => {
    for (const side of [-1, 1]) {
      // The mosque and its garden take the last block on the right.
      if (row === -8.2 && side === 1) continue;
      for (let column = 0; column < 5; column++) {
        const x = side * (9.1 + column * 2.45);
        for (const turned of [false, true]) {
          if (row === -8.2 && turned && column >= 2) continue;
          const model = (column * 3 + rowIndex + (turned ? 2 : 0) + (side === 1 ? 1 : 0)) % 4;
          houses.push({
            x,
            z: row + (turned ? -1.65 : 1.65),
            turned,
            model,
            delay: 0.25 + Math.hypot(x, row - 8) * 0.07,
          });
        }
      }
    }
  });
  return houses;
}

function placeTrees() {
  const trees: { x: number; z: number; size: number; delay: number }[] = [];
  const plant = (x: number, z: number, size: number) => {
    trees.push({ x, z, size, delay: 1.2 + Math.hypot(x, z - 8) * 0.06 });
  };
  for (const z of ROWS) {
    for (const x of [-7.6, -1.75, 1.75, 7.6]) {
      for (const step of [-2.4, 0, 2.4]) plant(x, z + step, 1.05);
    }
  }
  // Garden around the mosque.
  for (let index = 0; index < 9; index++) {
    plant(8.9 + index * 1.15, -11, 0.9 + ((index * 7) % 5) * 0.09);
    if (index < 3) plant(9.2, -10 + index * 1.7, 1.1);
    if (index < 4) plant(18.4, -10 + index * 1.5, 1.05);
  }
  return trees;
}
