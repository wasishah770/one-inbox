import type { Department } from '@one-inbox/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Parts of the scale model: white plaster houses, department buildings and paper envelopes.
// Each model is merged into one geometry that carries its own colours, so a whole street of
// houses is drawn in one call.

export const COLORS = {
  plaster: 0xf4f3ef,
  shade: 0xdddcd6,
  opening: 0x5b5a54,
  road: 0xcccbc4,
  lot: 0xe0dfd8,
  yellow: 0xffe100,
  fold: 0xb89f00,
  ink: 0x1c1b18,
} as const;

/** A box standing on height y, with x and z at its centre. */
export function box(
  [x, y, z]: readonly [number, number, number],
  [width, height, depth]: readonly [number, number, number],
  color: number = COLORS.plaster,
): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  geometry.translate(x, y + height / 2, z);
  return paint(geometry, color);
}

/** Colours a geometry. What stands on the ground gets darker towards it, as real models do. */
export function paint(geometry: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const flat = geometry.index === null ? geometry : geometry.toNonIndexed();
  flat.deleteAttribute('uv');
  const position = flat.getAttribute('position');
  const base = new THREE.Color(color);
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const shade = 0.84 + 0.16 * Math.min(1, Math.max(0, position.getY(i)) / 0.5);
    colors.set([base.r * shade, base.g * shade, base.b * shade], i * 3);
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return flat;
}

export function merge(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries([...parts]);
  for (const part of parts) part.dispose();
  return merged;
}

/** Flat roof with a low wall around it. */
function roof(
  x: number,
  y: number,
  z: number,
  width: number,
  depth: number,
): THREE.BufferGeometry[] {
  const [wall, height] = [0.07, 0.16];
  return [
    box([x, y, z - depth / 2 + wall / 2], [width, height, wall]),
    box([x, y, z + depth / 2 - wall / 2], [width, height, wall]),
    box([x - width / 2 + wall / 2, y, z], [wall, height, depth]),
    box([x + width / 2 - wall / 2, y, z], [wall, height, depth]),
  ];
}

/** Rows of windows on the front (+z) and right (+x) of a block. */
function windows(
  [x, y, z]: readonly [number, number, number],
  [width, height, depth]: readonly [number, number, number],
  floors: number,
  columns: number,
): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const floor = height / floors;
  for (let row = 0; row < floors; row++) {
    const bottom = y + row * floor + floor * 0.32;
    for (let column = 0; column < columns; column++) {
      const at = (column + 0.5) / columns - 0.5;
      parts.push(
        box(
          [x + at * width, bottom, z + depth / 2],
          [(width / columns) * 0.56, floor * 0.44, 0.03],
          COLORS.opening,
        ),
        box(
          [x + width / 2, bottom, z + at * depth],
          [0.03, floor * 0.44, (depth / columns) * 0.56],
          COLORS.opening,
        ),
      );
    }
  }
  return parts;
}

/** Family houses as built here: flat roofs, set-back upper floor, water tank, boundary wall. */
export function houseModels(): THREE.BufferGeometry[] {
  const house = (upperWidth: number, upperX: number, tankX: number, twoFloors: boolean) => {
    const parts = [
      box([0, 0, -0.2], [1.7, 0.85, 1.7]),
      ...windows([0, 0, -0.2], [1.7, 0.85, 1.7], 1, 2),
      ...roof(0, 0.85, -0.2, 1.7, 1.7),
      // Boundary wall with an opening for the gate.
      box([-0.62, 0, 1.15], [0.82, 0.3, 0.06]),
      box([0.78, 0, 1.15], [0.5, 0.3, 0.06]),
      box([-1, 0, 0.1], [0.06, 0.3, 2.1]),
      box([1, 0, 0.1], [0.06, 0.3, 2.1]),
    ];
    if (twoFloors) {
      parts.push(
        box([upperX, 0.85, -0.35], [upperWidth, 0.75, 1.35]),
        ...windows([upperX, 0.85, -0.35], [upperWidth, 0.75, 1.35], 1, 2),
        ...roof(upperX, 1.6, -0.35, upperWidth, 1.35),
      );
    }
    const tank = new THREE.CylinderGeometry(0.15, 0.15, 0.3, 14);
    tank.translate(tankX, (twoFloors ? 1.6 : 0.85) + 0.2, -0.6);
    parts.push(paint(tank, COLORS.shade));
    return merge(parts);
  };
  return [
    house(1.7, 0, 0.4, true),
    house(1.1, -0.3, -0.45, true),
    house(1.1, 0.3, 0.5, true),
    house(0, 0, 0.45, false),
  ];
}

export function treeModel(): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(0.03, 0.04, 0.45, 6);
  trunk.translate(0, 0.22, 0);
  const crown = new THREE.IcosahedronGeometry(0.34, 2);
  crown.scale(1, 1.12, 1);
  crown.translate(0, 0.72, 0);
  return merge([paint(trunk, COLORS.opening), paint(crown, COLORS.shade)]);
}

/** One recognisable building per department. Fronts face +z. */
export function departmentModel(department: Department): THREE.BufferGeometry {
  const block = (
    position: readonly [number, number, number],
    size: readonly [number, number, number],
    floors: number,
    columns: number,
  ) => [
    box(position, size),
    ...windows(position, size, floors, columns),
    ...roof(position[0], position[1] + size[1], position[2], size[0], size[2]),
  ];
  const door = (x: number, z: number) => box([x, 0, z], [0.5, 0.62, 0.05], COLORS.ink);

  switch (department) {
    case 'SALES':
      // Terraces stepping up.
      return merge([
        ...block([0, 0, 0], [3.2, 1.3, 2.8], 2, 5),
        ...block([-0.35, 1.3, -0.3], [2.4, 1.2, 2.1], 2, 4),
        ...block([-0.7, 2.5, -0.55], [1.5, 1.2, 1.5], 2, 2),
        door(0.9, 1.41),
      ]);
    case 'FINANCE': {
      // A bank front: columns under a heavy roof.
      const columns = [-1.35, -0.8, -0.27, 0.27, 0.8, 1.35].map((x) =>
        box([x, 0.24, 1.2], [0.2, 2.2, 0.2]),
      );
      return merge([
        box([0, 0, 0.1], [3.4, 0.24, 3.1], COLORS.shade),
        box([0, 0.24, -0.2], [3, 2.2, 2.3]),
        ...windows([0, 0.24, -0.2], [3, 2.2, 2.3], 2, 5),
        ...columns,
        box([0, 2.44, 0.05], [3.4, 0.42, 2.95]),
        ...block([0, 2.86, -0.3], [2.3, 0.7, 1.6], 1, 4),
      ]);
    }
    case 'RECOVERY':
      // A tower beside a low hall.
      return merge([
        ...block([0.5, 0, 0.1], [2.3, 1.2, 2.7], 2, 4),
        ...block([-1.05, 0, -0.3], [1.1, 3.9, 1.7], 6, 2),
        door(0.6, 1.46),
      ]);
    case 'CUSTOMER_SERVICE':
      // Two wings and a wide canopy over the entrance.
      return merge([
        ...block([-1.05, 0, -0.2], [1.2, 2.3, 2.6], 3, 3),
        ...block([1.05, 0, -0.2], [1.2, 1.7, 2.6], 2, 3),
        box([0, 0, -0.5], [0.95, 1.4, 1.9]),
        box([0, 0.95, 0.95], [3.4, 0.12, 1.3]),
        box([-1.55, 0, 1.45], [0.1, 0.95, 0.1]),
        box([1.55, 0, 1.45], [0.1, 0.95, 0.1]),
        door(0, 0.46),
      ]);
    case 'MARKETING_LEADS':
      // A slim tower with a billboard on its roof.
      return merge([
        ...block([0, 0, 0.1], [2.8, 0.95, 2.7], 1, 4),
        ...block([0, 0.95, -0.2], [1.8, 2.1, 1.7], 4, 3),
        box([-0.6, 3.05, 0], [0.08, 0.45, 0.08], COLORS.opening),
        box([0.6, 3.05, 0], [0.08, 0.45, 0.08], COLORS.opening),
        box([0, 3.4, 0], [2.1, 1, 0.1], COLORS.yellow),
        door(0.4, 1.46),
      ]);
    case 'FILE_TRANSFER_POSSESSION':
      // Floors shifted against each other like a pile of files.
      return merge([
        ...block([0, 0, 0], [2.9, 0.85, 2.5], 1, 5),
        ...block([0.28, 0.98, 0.1], [2.9, 0.75, 2.4], 1, 5),
        ...block([-0.22, 1.86, -0.08], [2.9, 0.75, 2.4], 1, 5),
        ...block([0.14, 2.74, 0.04], [2.9, 0.75, 2.4], 1, 5),
        door(-0.8, 1.26),
      ]);
  }
}

export function mosqueModel(): THREE.BufferGeometry {
  const dome = (radius: number, x: number, y: number, z: number) => {
    const half = new THREE.SphereGeometry(radius, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    half.scale(1, 1.15, 1);
    half.translate(x, y, z);
    return paint(half, COLORS.plaster);
  };
  const minaret = (x: number, z: number) => {
    const shaft = new THREE.CylinderGeometry(0.13, 0.18, 4, 12);
    shaft.translate(x, 2, z);
    const balcony = new THREE.CylinderGeometry(0.25, 0.2, 0.14, 12);
    balcony.translate(x, 3.35, z);
    const tip = new THREE.ConeGeometry(0.17, 0.55, 12);
    tip.translate(x, 4.27, z);
    return [shaft, balcony, tip].map((part) => paint(part, COLORS.plaster));
  };
  const arches = [-1, 0, 1].map((x) => box([x, 0, 1.31], [0.6, 0.95, 0.04], COLORS.opening));
  return merge([
    box([0, 0, 0], [3.4, 1.45, 2.6]),
    ...arches,
    ...roof(0, 1.45, 0, 3.4, 2.6),
    dome(0.85, 0, 1.55, 0),
    dome(0.4, -1.15, 1.5, 0.2),
    dome(0.4, 1.15, 1.5, 0.2),
    ...minaret(-2, 1.1),
    ...minaret(2, 1.1),
  ]);
}

/** A closed paper envelope lying flat, with its folds drawn in. */
export function envelopeModel(): THREE.BufferGeometry {
  const [width, depth, thickness] = [1.05, 0.7, 0.05];
  const top = thickness + 0.004;
  const fold = (x1: number, z1: number, x2: number, z2: number) => {
    const line = new THREE.BoxGeometry(Math.hypot(x2 - x1, z2 - z1), 0.006, 0.025);
    line.rotateY(-Math.atan2(z2 - z1, x2 - x1));
    line.translate((x1 + x2) / 2, top, (z1 + z2) / 2);
    return paint(line, COLORS.fold);
  };
  const [w, d] = [width / 2, depth / 2];
  return merge([
    box([0, 0, 0], [width, thickness, depth], COLORS.yellow),
    fold(-w, -d, 0, 0.08),
    fold(w, -d, 0, 0.08),
    fold(-w, d, -0.17, -0.04),
    fold(w, d, 0.17, -0.04),
  ]);
}

export function plasterMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
}

/** Daylight from the upper left, the same direction as the shadows of the page itself. */
export function addDaylight(
  scene: THREE.Scene,
  reach: number,
  mapSize: number,
  sunHeight = 1.25,
): void {
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d8d2, 2.15));
  const sun = new THREE.DirectionalLight(0xfffaf2, 1.9);
  sun.position.set(-reach * 0.9, reach * sunHeight, reach * 0.55);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mapSize, mapSize);
  sun.shadow.radius = 3;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, {
    left: -reach,
    right: reach,
    top: reach,
    bottom: -reach,
    near: 1,
    far: reach * 4,
  });
  scene.add(sun);
}

/** Throws when the browser cannot draw 3D; the page then simply has no model. */
export function createRenderer(container: HTMLElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
  container.append(renderer.domElement);
  return renderer;
}

export function disposeScene(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      (object.geometry as THREE.BufferGeometry).dispose();
      for (const material of [object.material].flat() as THREE.Material[]) material.dispose();
    }
    if (object instanceof THREE.InstancedMesh || object instanceof THREE.DirectionalLight) {
      object.dispose();
    }
  });
  renderer.dispose();
  renderer.domElement.remove();
}

export const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
/** Rises past the end a little and settles. */
export const easeOutBack = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
