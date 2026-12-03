// Draws the sim state with three.js. Owns renderer, camera and effects.
import * as THREE from "three";
import { createMonster, createPlayer } from "./actors";
import { createObstacleFactory } from "./obstacles";
import { createParticles } from "./particles";
import type { GameEvent, GameState } from "./sim";
import { createWorld } from "./world";

const CAM = {
  DIST: 7.4,
  HEIGHT: 3.9,
  CHASE_DIST: 12.2,
  CHASE_HEIGHT: 8.6,
  CHASE_DIST_WIDE: 14.5,
  CHASE_HEIGHT_WIDE: 8.6,
  INTRO_ANGLE: 2.62, // looking back at the monster
  INTRO_TIME: 2.2,
  FOLLOW: 3.2,
};

export function createView(canvas: HTMLCanvasElement) {
  const lowPower = window.matchMedia("(pointer: coarse)").matches;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 1400);
  const world = createWorld(scene, lowPower);
  const factory = createObstacleFactory(world.waterTex);
  const player = createPlayer();
  const monster = createMonster();
  const sparks = createParticles(260, true);
  const smoke = createParticles(160, false);
  const moving = new THREE.Group(); // things placed in road distance
  scene.add(moving, factory.coins, player.root, monster.root, smoke.points, sparks.points);

  const obstacleMeshes = new Map<number, THREE.Group>();
  const dummy = new THREE.Object3D();
  const gold = new THREE.Color(0xffd34d);
  const goldHot = new THREE.Color(0xfff3b0);
  const smokeCol = [new THREE.Color(0x6b4a8c), new THREE.Color(0x3d2a55), new THREE.Color(0xb8a6d9)];
  const dust = new THREE.Color(0xc9a878);

  let time = 0;
  let attract = 0; // scenery drift while on the menu
  let shake = 0;
  let aspect = 1;
  let ready = false;
  const cam = { angle: 2.5, dist: CAM.DIST, height: CAM.HEIGHT, x: 0, chase: 0 };

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    aspect = w / h;
    camera.aspect = aspect;
    // keep all three lanes in view on tall phone screens
    const vfov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(27)) / aspect));
    camera.fov = THREE.MathUtils.clamp(vfov, 58, 84);
    camera.updateProjectionMatrix();
    sparks.setViewportHeight(h);
    smoke.setViewportHeight(h);
  }

  function smokeBurst(x: number, z: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * 3.5;
      smoke.emit({
        x: x + Math.cos(a) * Math.random() * 1.6,
        y: 0.4 + Math.random() * 3.6,
        z: z + Math.sin(a) * Math.random() * 1.2,
        vx: Math.cos(a) * sp,
        vy: 0.6 + Math.random() * 2.4,
        vz: Math.sin(a) * sp,
        color: smokeCol[i % 3] ?? gold,
        alpha: 0.55,
        size: 1.6 + Math.random() * 1.6,
        grow: 2.4,
        life: 1 + Math.random() * 0.9,
        drag: 1.6,
      });
    }
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      sparks.emit({
        x,
        y: 1 + Math.random() * 3,
        z,
        vx: Math.cos(a) * 4,
        vy: 1 + Math.random() * 5,
        vz: Math.sin(a) * 4,
        color: smokeCol[2] ?? gold,
        alpha: 0.9,
        size: 0.22,
        life: 0.7 + Math.random() * 0.6,
        drag: 1.2,
        gravity: -2,
      });
    }
  }

  function onEvent(e: GameEvent, s: GameState) {
    switch (e.type) {
      case "coin":
        for (let i = 0; i < 12; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 2 + Math.random() * 4;
          sparks.emit({
            x: e.x,
            y: e.y,
            z: 0,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp + 2,
            vz: -s.speed * 0.6 + (Math.random() - 0.5) * 3,
            color: i % 3 === 0 ? goldHot : gold,
            alpha: 1,
            size: 0.16 + Math.random() * 0.2,
            life: 0.35 + Math.random() * 0.35,
            drag: 2.5,
            gravity: 9,
          });
        }
        break;
      case "hit":
        shake = Math.max(shake, 0.75);
        for (let i = 0; i < 16; i++) {
          smoke.emit({
            x: s.x + (Math.random() - 0.5),
            y: 0.3 + Math.random() * 1.2,
            z: -0.6,
            vx: (Math.random() - 0.5) * 6,
            vy: 1 + Math.random() * 3,
            vz: (Math.random() - 0.5) * 3,
            color: dust,
            alpha: 0.32,
            size: 0.4 + Math.random() * 0.5,
            grow: 1.2,
            life: 0.6 + Math.random() * 0.4,
            drag: 2.5,
          });
        }
        break;
      case "land":
      case "slide":
        for (let i = 0; i < 5; i++) {
          smoke.emit({
            x: s.x + (Math.random() - 0.5) * 0.6,
            y: 0.12,
            z: 0.2,
            vx: (Math.random() - 0.5) * 2,
            vy: 0.6 + Math.random(),
            vz: 1,
            color: dust,
            alpha: 0.4,
            size: 0.45,
            grow: 1.4,
            life: 0.45,
            drag: 2,
          });
        }
        break;
      case "monsterAppear":
        shake = Math.max(shake, 0.35);
        smokeBurst(s.x * 0.55, s.monster.gap, 26);
        break;
      case "monsterVanish":
        smokeBurst(s.x * 0.55, monster.z, 44);
        break;
      case "gameover":
        shake = 1.2;
        break;
    }
  }

  /** Call when a new run starts. */
  function reset() {
    for (const g of obstacleMeshes.values()) moving.remove(g);
    obstacleMeshes.clear();
    cam.angle = CAM.INTRO_ANGLE;
    cam.chase = 1;
    cam.dist = CAM.CHASE_DIST * 0.75;
    cam.height = 3.2;
    shake = 0;
  }

  function render(s: GameState, dt: number, mode: "menu" | "running" | "paused" | "over") {
    const live = mode === "running" || mode === "over" || mode === "menu";
    const step = live ? dt : 0;
    time += step;
    if (mode === "menu") attract += dt * 7;
    const scroll = s.dist + attract;
    const speedNow = mode === "running" && s.phase === "running" ? s.speed : mode === "menu" ? 7 : 0;

    world.update(scroll, step, time);

    // obstacles
    for (const o of s.obstacles) {
      let g = obstacleMeshes.get(o.id);
      if (!g) {
        g = factory.build(o);
        obstacleMeshes.set(o.id, g);
        moving.add(g);
      }
      g.position.z = -(o.d - s.dist);
    }
    if (obstacleMeshes.size > s.obstacles.length) {
      const alive = new Set(s.obstacles.map((o) => o.id));
      for (const [id, g] of obstacleMeshes) {
        if (!alive.has(id)) {
          moving.remove(g);
          obstacleMeshes.delete(id);
        }
      }
    }

    // coins
    const coins = factory.coins;
    let n = 0;
    for (const c of s.coinList) {
      if (n >= factory.COIN_MAX) break;
      const z = -(c.d - s.dist);
      if (z < -170) continue;
      dummy.position.set(c.x, c.y + Math.sin(time * 3 + c.d * 0.5) * 0.12, z);
      dummy.rotation.set(0, time * 3.2 + c.d * 0.35, 0);
      dummy.updateMatrix();
      coins.setMatrixAt(n++, dummy.matrix);
    }
    coins.count = n;
    coins.instanceMatrix.needsUpdate = true;

    player.update(s, step, mode !== "paused");
    monster.update(s, step, time);
    sparks.update(step, speedNow);
    smoke.update(step, speedNow);

    // camera
    const intro = mode === "running" && s.time < CAM.INTRO_TIME;
    const chase = mode !== "menu" && s.monster.visible ? 1 : 0;
    const k = Math.min(1, step * CAM.FOLLOW);
    cam.chase += (chase - cam.chase) * k;
    const wantAngle = mode === "menu" ? 2.5 + Math.sin(time * 0.25) * 0.2 : intro ? CAM.INTRO_ANGLE : 0;
    cam.angle += (wantAngle - cam.angle) * Math.min(1, step * 2.6);
    const tall = aspect < 0.8 ? 1.12 : 1;
    const wide = aspect >= 0.8; // landscape: pull back so the monster stays in frame
    const front = Math.min(1, Math.abs(cam.angle) / CAM.INTRO_ANGLE);
    const wantDist =
      (THREE.MathUtils.lerp(CAM.DIST, wide ? CAM.CHASE_DIST_WIDE : CAM.CHASE_DIST, cam.chase) * (1 - front) + 7.5 * front) * tall;
    const wantHeight =
      THREE.MathUtils.lerp(CAM.HEIGHT, wide ? CAM.CHASE_HEIGHT_WIDE : CAM.CHASE_HEIGHT, cam.chase) * (1 - front) + 2.4 * front;
    cam.dist += (wantDist - cam.dist) * k;
    cam.height += (wantHeight - cam.height) * k;
    cam.x += (s.x * 0.6 - cam.x) * Math.min(1, step * 6);
    shake *= Math.exp(-5 * step);
    const sx = (Math.random() - 0.5) * shake;
    const sy = (Math.random() - 0.5) * shake;
    camera.position.set(
      cam.x + Math.sin(cam.angle) * cam.dist + sx,
      cam.height + sy,
      Math.cos(cam.angle) * cam.dist,
    );
    camera.lookAt(cam.x * 0.8 + sx * 0.5, 1.5 + front * 0.6, (-6 + (wide ? 4 * cam.chase : 0)) * Math.cos(cam.angle) + front * 2);

    renderer.render(scene, camera);
    if (!ready) {
      ready = true;
      canvas.parentElement?.setAttribute("data-scene-ready", "true");
    }
  }

  resize();

  return {
    render,
    resize,
    reset,
    onEvent,
    modelReady: player.ready,
    dispose() {
      renderer.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    },
  };
}

export type GameView = ReturnType<typeof createView>;
