import {
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';

import { spectrumAt } from './scenes';

/**
 * The 3D piece of "Look for a different angle": the word ANGLE cut into
 * small tiles, each pushed nearer or further along the line of sight of one
 * camera position, and grown or shrunk to match. From that one position the
 * tiles line up and read as the word; from anywhere else they are a loose
 * cloud. scenes.ts imports this file (and with it Three.js) only when the
 * chapter is close to the screen.
 *
 * Returns null where WebGL is not available: the plain word stays instead.
 */
export async function makeAngle(board: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch {
    return null;
  }

  // the word, drawn flat, to find which tiles it covers
  await document.fonts?.ready;
  const W = 360;
  const H = 96;
  const STEP = 4;
  const flat = document.createElement('canvas');
  flat.width = W;
  flat.height = H;
  const ctx = flat.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.font = `800 84px ${getComputedStyle(board).fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText('ANGLE', W / 2, H / 2 + 4);
  const wide = Math.min(W, ctx.measureText('ANGLE').width);
  const ink = ctx.getImageData(0, 0, W, H).data;
  const tiles: [number, number][] = [];
  for (let y = 0; y < H; y += STEP)
    for (let x = 0; x < W; x += STEP)
      if (ink[((y + STEP / 2) * W + x + STEP / 2) * 4 + 3] > 120)
        tiles.push([x + STEP / 2 - W / 2, H / 2 - y - STEP / 2]);

  const EYE = 10;
  const camera = new PerspectiveCamera(30, 1, 0.1, 60);
  camera.position.set(0, 0, EYE);
  const scene = new Scene();
  const cloud = new Group();
  const geometry = new PlaneGeometry(1, 1);
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const mesh = new InstancedMesh(geometry, material, tiles.length);
  const k = 4.5 / wide; // the word is 4.5 units wide, seen from the eye
  let seed = 23;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const tile = new Object3D();
  const color = new Color();
  tiles.forEach(([x, y], i) => {
    // slide the tile along its line of sight, and size it to still fit
    const depth = 0.76 + random() * 0.54;
    tile.position.set(x * k * depth, y * k * depth, EYE - EYE * depth);
    tile.scale.setScalar(STEP * k * depth * 1.05);
    tile.updateMatrix();
    mesh.setMatrixAt(i, tile.matrix);
    const [r, g, b] = spectrumAt(x / wide + 0.5);
    mesh.setColorAt(i, color.setRGB(r / 255, g / 255, b / 255, SRGBColorSpace));
  });
  cloud.add(mesh);
  scene.add(cloud);

  const resize = () => {
    const size = board.clientWidth;
    if (!size) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(size, size, false);
  };
  board.appendChild(canvas);
  resize();

  return {
    /** turn: 1 is far off the reading angle, 0 is on it. lean: the pointer. */
    draw(turn: number, lean: number) {
      cloud.rotation.y = -1.2 * turn + lean * 0.9;
      cloud.rotation.x = 0.34 * turn;
      renderer.render(scene, camera);
    },
    resize,
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
