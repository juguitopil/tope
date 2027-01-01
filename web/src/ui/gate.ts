import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/** What the coin is doing. "demo" alternates coins that fit with one that does not. */
export type GateMood = "demo" | "waiting" | "pass" | "blocked";

export interface Gate {
  setMood(mood: GateMood): void;
  dispose(): void;
}

const PETROL = 0x0f4c55;
const BRASS = 0xd9a441;
const HOLE_RADIUS = 0.86;
const PLATE_DEPTH = 0.34;
const FRONT = 2.7;
const BEHIND = -2.5;
const OVERSIZED = 1.95;
const PASS_SECONDS = 2.6;
const BLOCK_SECONDS = 2.6;

const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

function createPlate(): THREE.Group {
  const outline = new THREE.Shape().absarc(0, 0, 1.9, 0, Math.PI * 2, false);
  outline.holes.push(new THREE.Path().absarc(0, 0, HOLE_RADIUS, 0, Math.PI * 2, true));
  const body = new THREE.Mesh(
    new THREE.ExtrudeGeometry(outline, {
      depth: PLATE_DEPTH,
      bevelSize: 0.05,
      bevelThickness: 0.05,
      bevelSegments: 6,
      curveSegments: 128,
    }).center(),
    new THREE.MeshPhysicalMaterial({ color: PETROL, roughness: 0.42, metalness: 0.25, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
  );
  body.castShadow = body.receiveShadow = true;

  // Graduations around the opening, like the face of a gauge.
  const marks = 60;
  const ticks = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.016, 1, 0.02),
    new THREE.MeshStandardMaterial({ color: 0xe8eeee, roughness: 0.6 }),
    marks,
  );
  const pose = new THREE.Object3D();
  for (let i = 0; i < marks; i++) {
    const angle = (i / marks) * Math.PI * 2;
    const length = i % 5 === 0 ? 0.26 : 0.12;
    const radius = 1.68 - length / 2;
    pose.position.set(Math.sin(angle) * radius, Math.cos(angle) * radius, PLATE_DEPTH / 2 + 0.055);
    pose.rotation.z = -angle;
    pose.scale.set(1, length, 1);
    pose.updateMatrix();
    ticks.setMatrixAt(i, pose.matrix);
  }

  const lip = new THREE.Mesh(
    new THREE.TorusGeometry(HOLE_RADIUS + 0.05, 0.035, 20, 128),
    new THREE.MeshStandardMaterial({ color: BRASS, metalness: 1, roughness: 0.3 }),
  );
  lip.position.z = PLATE_DEPTH / 2 + 0.05;

  const plate = new THREE.Group();
  plate.add(body, ticks, lip);
  return plate;
}

function createCoin(): THREE.Group {
  const metal = new THREE.MeshStandardMaterial({ color: BRASS, metalness: 1, roughness: 0.26 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.12, 96), metal);
  disc.rotation.x = Math.PI / 2;
  const coin = new THREE.Group();
  coin.add(disc);
  for (const side of [-1, 1]) {
    for (const [radius, tube] of [[0.6, 0.035], [0.3, 0.022]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 16, 96), metal);
      ring.position.z = side * 0.06;
      coin.add(ring);
    }
  }
  coin.traverse((part) => void (part.castShadow = true));
  return coin;
}

export function createGate(canvas: HTMLCanvasElement): Gate {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;

  const scene = new THREE.Scene();
  const environment = new THREE.PMREMGenerator(renderer);
  scene.environment = environment.fromScene(new RoomEnvironment(), 0.04).texture;
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
  sun.position.set(-3, 5, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const stage = new THREE.Group();
  const plate = createPlate();
  const coin = createCoin();
  stage.add(plate, coin);
  scene.add(stage);

  let mood: GateMood = "waiting";
  let moodStart = 0;
  let frame = 0;
  let visible = true;
  const pointer = { x: 0, y: 0 };
  const tilt = { x: 0, y: 0 };

  function passThrough(seconds: number) {
    const progress = easeInOut(clamp01(seconds / PASS_SECONDS));
    coin.scale.setScalar(1);
    coin.position.set(0, 0, THREE.MathUtils.lerp(FRONT, BEHIND, progress));
    coin.rotation.set(0, 0, progress * Math.PI);
  }

  function hitThePlate(seconds: number) {
    const contact = PLATE_DEPTH / 2 + 0.2;
    const approach = clamp01(seconds / 0.9);
    const after = Math.max(0, seconds - 0.9);
    const bounce = Math.abs(Math.sin(after * 7)) * Math.exp(-after * 3.2) * 0.7;
    coin.scale.set(OVERSIZED, OVERSIZED, 1.2);
    coin.position.set(0, 0, THREE.MathUtils.lerp(FRONT + 0.6, contact, approach ** 2) + bounce);
    coin.rotation.set(0, 0, 0);
    plate.position.z = after > 0 ? -Math.sin(after * 26) * Math.exp(-after * 6) * 0.09 : 0;
  }

  function hover(seconds: number) {
    coin.scale.setScalar(1);
    coin.position.set(0, Math.sin(seconds * 1.4) * 0.05, 1.55);
    coin.rotation.set(0, Math.sin(seconds * 0.8) * 0.35, 0);
  }

  function pose(seconds: number) {
    plate.position.z = 0;
    if (mood === "waiting") return hover(seconds);
    if (mood === "pass") return passThrough(seconds);
    if (mood === "blocked") return hitThePlate(seconds);
    const cycle = PASS_SECONDS + BLOCK_SECONDS + 1;
    const now = seconds % cycle;
    return now < PASS_SECONDS ? passThrough(now) : hitThePlate(now - PASS_SECONDS);
  }

  function draw(time: number) {
    const seconds = time / 1000 - moodStart;
    // Without motion, show each state at the moment that explains it.
    pose(calm ? (mood === "pass" ? PASS_SECONDS : BLOCK_SECONDS) : seconds);
    tilt.x += (pointer.y * 0.12 - tilt.x) * 0.06;
    tilt.y += (pointer.x * 0.2 - tilt.y) * 0.06;
    stage.rotation.set(0.2 + tilt.x, -0.72 + tilt.y, 0);
    renderer.render(scene, camera);
  }

  function loop(time: number) {
    draw(time);
    frame = requestAnimationFrame(loop);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    if (calm) draw(performance.now());
    else if (visible && !document.hidden) frame = requestAnimationFrame(loop);
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.position.z = camera.aspect < 1 ? 10.2 / camera.aspect : 10.2;
    camera.updateProjectionMatrix();
    if (calm) draw(performance.now());
  }

  function follow(event: PointerEvent) {
    pointer.x = (event.clientX / innerWidth) * 2 - 1;
    pointer.y = (event.clientY / innerHeight) * 2 - 1;
  }

  const sizes = new ResizeObserver(resize);
  const views = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  });
  sizes.observe(canvas);
  views.observe(canvas);
  document.addEventListener("visibilitychange", refresh);
  if (!calm) addEventListener("pointermove", follow, { passive: true });

  return {
    setMood(next) {
      mood = next;
      moodStart = performance.now() / 1000;
      refresh();
    },
    dispose() {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      views.disconnect();
      document.removeEventListener("visibilitychange", refresh);
      removeEventListener("pointermove", follow);
      scene.traverse((part) => {
        if (part instanceof THREE.Mesh) {
          part.geometry.dispose();
          part.material.dispose();
        }
      });
      environment.dispose();
      renderer.dispose();
    },
  };
}
