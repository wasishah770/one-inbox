import type { Department, InboxOverview } from '@one-inbox/shared';
import * as THREE from 'three';
import {
  addDaylight,
  box,
  COLORS,
  createRenderer,
  departmentModel,
  disposeScene,
  envelopeModel,
  plasterMaterial,
} from './model';

// The buildings above the inbox, one per column of the page, each with its waiting letters piled
// up at the door. Admins see all six; other staff see their own.

/** How much of the scene fits in the height of the canvas, whatever its size. */
const HALF_HEIGHT = 3.9;
const MAX_LETTERS = 9;
const REST_ANGLE = -0.5;

export interface RowState {
  readonly waiting: InboxOverview['waiting'];
  readonly selected: Department | null;
  readonly hovered: Department | null;
}

export interface DepartmentRow {
  update(state: RowState): void;
  dispose(): void;
}

export function createDepartmentRow(
  container: HTMLElement,
  departments: readonly Department[],
  still: boolean,
): DepartmentRow {
  const renderer = createRenderer(container);
  const scene = new THREE.Scene();
  const material = plasterMaterial();
  addDaylight(scene, 21, 2048, 2.3);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.ShadowMaterial({ opacity: 0.18 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const letter = envelopeModel();
  const places = departments.map((department) => {
    const group = new THREE.Group();
    group.rotation.y = REST_ANGLE;

    const plinthMaterial = new THREE.MeshStandardMaterial({ color: COLORS.lot, roughness: 0.95 });
    const plinthGeometry = box([0, 0, 0.5], [4.1, 0.3, 4.7]);
    const plinth = new THREE.Mesh(plinthGeometry, plinthMaterial);
    const building = new THREE.Mesh(departmentModel(department), material);
    building.position.set(0, 0.3, -0.3);
    group.add(plinth, building);

    const letters = Array.from({ length: MAX_LETTERS }, (_, number) => {
      const mesh = new THREE.Mesh(letter, material);
      mesh.position.set(-1.15 + ((number * 5) % 3) * 0.05, 0.3 + number * 0.075, 2.25);
      mesh.rotation.y = (((number * 7) % 5) - 2) * 0.09;
      mesh.visible = false;
      group.add(mesh);
      return mesh;
    });
    for (const mesh of [plinth, building, ...letters]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    scene.add(group);
    return { department, group, plinthMaterial, letters };
  });

  const camera = new THREE.OrthographicCamera();
  camera.position.set(0, 34, 60);
  camera.lookAt(0, 0, 0);

  let state: RowState | null = null;
  let frame = 0;
  const plain = new THREE.Color(COLORS.lot);
  const yellow = new THREE.Color(COLORS.yellow);

  /** Moves everything one step closer to the wanted state. True when it has arrived. */
  function step(amount: number): boolean {
    let arrived = true;
    for (const { department, group, plinthMaterial } of places) {
      const selected = state?.selected === department;
      const active = selected || state?.hovered === department;
      const lift = active ? 0.45 : 0;
      const angle = active ? REST_ANGLE + 0.22 : REST_ANGLE;
      group.position.y += (lift - group.position.y) * amount;
      group.rotation.y += (angle - group.rotation.y) * amount;
      plinthMaterial.color.lerp(selected ? yellow : plain, amount);
      if (Math.abs(lift - group.position.y) > 0.004 || Math.abs(angle - group.rotation.y) > 0.004) {
        arrived = false;
      }
    }
    return arrived;
  }

  // Draws only while something moves, so an open inbox does not use the graphics card.
  function animate(): void {
    const arrived = step(still ? 1 : 0.14);
    if (arrived) step(1);
    renderer.render(scene, camera);
    frame = arrived ? 0 : requestAnimationFrame(animate);
  }
  function request(): void {
    if (frame === 0) frame = requestAnimationFrame(animate);
  }

  const observer = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = container;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    const halfWidth = (HALF_HEIGHT * width) / height;
    // The columns fill the width of the names below, so that each building stands above its own.
    // The canvas is a little wider than that, which leaves room for the last shadow.
    const columns = container.parentElement?.clientWidth ?? width;
    const spacing = ((columns / departments.length) * HALF_HEIGHT * 2) / height;
    places.forEach(({ group }, index) => {
      group.position.x = (index - (departments.length - 1) / 2) * spacing;
    });
    const centre = 1.35;
    Object.assign(camera, {
      left: -halfWidth,
      right: halfWidth,
      top: HALF_HEIGHT + centre,
      bottom: -HALF_HEIGHT + centre,
      near: 1,
      far: 160,
    });
    camera.updateProjectionMatrix();
    request();
  });
  observer.observe(container);

  return {
    update(next) {
      state = next;
      for (const { department, letters } of places) {
        letters.forEach((mesh, number) => {
          mesh.visible = number < (next.waiting[department] ?? 0);
        });
      }
      request();
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      disposeScene(scene, renderer);
    },
  };
}
