// The valley: sky, light, scrolling road and recycled mountain/forest chunks.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const CHUNK = 120;
const CHUNKS = 4;
const ROAD_HALF = 3.7;
export const FOG_COLOR = 0xc4dcee;
export const SUN_DIR = new THREE.Vector3(-0.56, 0.7, 0.3).normalize();

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Ground height beside the road. Periodic over one chunk so chunks tile. */
export function terrainHeight(ax: number, d: number, side: number): number {
  const u = (d / CHUNK) * Math.PI * 2;
  const ph = side > 0 ? 0 : 2.1;
  const t = ax - 10;
  const floor = 0.07 * smooth(4.2, 7, ax) * (1 + Math.sin(ax * 1.7 + u * 6 + ph));
  if (t <= 0) return -0.06 + floor;
  const ridge =
    1 +
    0.28 * Math.sin(u + ph) +
    0.2 * Math.sin(u * 2 + ph * 2 + ax * 0.02) +
    0.12 * Math.sin(u * 5 + ax * 0.09 + ph);
  const crag = Math.sin(ax * 0.31 + u * 3 + ph) * Math.sin(u * 4 - ax * 0.17) * 5 * smooth(8, 40, t);
  return (
    -0.06 + floor + 3.2 * smooth(0, 9, t) + 92 * Math.pow(smooth(0, 105, t), 1.35) * ridge + crag
  );
}

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (g) draw(g, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function roadTexture() {
  return canvasTexture(512, (g, s) => {
    g.fillStyle = "#b39266";
    g.fillRect(0, 0, s, s);
    let seed = 7;
    const r = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 2600; i++) {
      const v = r();
      g.fillStyle = v > 0.5 ? `rgba(255,236,196,${0.05 + r() * 0.1})` : `rgba(70,45,20,${0.05 + r() * 0.12})`;
      g.beginPath();
      g.arc(r() * s, r() * s, 1 + r() * 4, 0, 6.3);
      g.fill();
    }
    // flat stones
    for (let i = 0; i < 46; i++) {
      const x = r() * s;
      const y = r() * s;
      const w = 10 + r() * 22;
      g.fillStyle = `rgba(${120 + r() * 40},${112 + r() * 30},${100 + r() * 30},0.75)`;
      g.beginPath();
      g.ellipse(x, y, w, w * (0.5 + r() * 0.3), r() * 3, 0, 6.3);
      g.fill();
      g.strokeStyle = "rgba(50,35,20,0.35)";
      g.lineWidth = 2;
      g.stroke();
    }
    // worn lane tracks
    for (const cx of [s / 6, s / 2, (s * 5) / 6]) {
      const grad = g.createLinearGradient(cx - 50, 0, cx + 50, 0);
      grad.addColorStop(0, "rgba(255,240,205,0)");
      grad.addColorStop(0.5, "rgba(255,240,205,0.16)");
      grad.addColorStop(1, "rgba(255,240,205,0)");
      g.fillStyle = grad;
      g.fillRect(cx - 50, 0, 100, s);
    }
    // grassy, darker edges
    for (const [x0, x1] of [
      [0, 34],
      [s, s - 34],
    ] as const) {
      const grad = g.createLinearGradient(x0, 0, x1, 0);
      grad.addColorStop(0, "rgba(64,110,42,0.95)");
      grad.addColorStop(0.5, "rgba(78,70,36,0.6)");
      grad.addColorStop(1, "rgba(78,70,36,0)");
      g.fillStyle = grad;
      g.fillRect(Math.min(x0, x1), 0, 34, s);
    }
  });
}

export function waterTexture() {
  return canvasTexture(256, (g, s) => {
    const grad = g.createLinearGradient(0, 0, s, 0);
    grad.addColorStop(0, "#3d9fd6");
    grad.addColorStop(0.5, "#7fd0f2");
    grad.addColorStop(1, "#3d9fd6");
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    let seed = 3;
    const r = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 90; i++) {
      g.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.5})`;
      const x = r() * s;
      const y = r() * s;
      const h = 20 + r() * 70;
      g.fillRect(x, y, 2 + r() * 5, h);
      g.fillRect(x, y - s, 2 + r() * 5, h);
    }
  });
}

function mistTexture() {
  const tex = canvasTexture(128, (g, s) => {
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, "rgba(255,255,255,0.9)");
    grad.addColorStop(0.5, "rgba(255,255,255,0.35)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
  });
  return tex;
}

function skyDome() {
  const geo = new THREE.SphereGeometry(900, 24, 12);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x2f7fd8) },
      horizon: { value: new THREE.Color(FOG_COLOR) },
      sunDir: { value: SUN_DIR.clone() },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; varying vec3 vDir;
      void main(){
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(horizon, top, pow(h, 0.55));
        float s = max(dot(normalize(vDir), sunDir), 0.0);
        col += vec3(1.0,0.85,0.55) * pow(s, 24.0) * 0.45;
        col += vec3(1.0,0.97,0.85) * smoothstep(0.9975, 0.9988, s);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -10;
  return mesh;
}

function sideTerrainGeometry(side: number) {
  const xs = [3.6, 4.6, 5.8, 7, 8.4, 10, 11.6, 13.4, 15.5, 18, 21, 25, 30, 36, 43, 51, 60, 70, 81, 93, 106, 120, 136];
  const zSeg = 30;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= zSeg; j++) {
    const d = (j / zSeg) * CHUNK;
    for (const ax of xs) pos.push(side * ax, terrainHeight(ax, d, side), -d);
  }
  const w = xs.length;
  for (let j = 0; j < zSeg; j++) {
    for (let i = 0; i < w - 1; i++) {
      const a = j * w + i;
      const b = a + 1;
      const c = a + w;
      const e = c + 1;
      if (side > 0) idx.push(a, b, c, b, e, c);
      else idx.push(a, c, b, b, c, e);
    }
  }
  let geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo = geo.toNonIndexed();
  geo.computeVertexNormals();
  const p = geo.getAttribute("position");
  const n = geo.getAttribute("normal");
  const colors = new Float32Array(p.count * 3);
  const grassA = new THREE.Color(0x6aa744);
  const grassB = new THREE.Color(0x4f8f38);
  const forest = new THREE.Color(0x356b31);
  const rock = new THREE.Color(0x837f76);
  const rockDark = new THREE.Color(0x66625c);
  const snow = new THREE.Color(0xf3f6fb);
  const col = new THREE.Color();
  let seed = side > 0 ? 11 : 29;
  const r = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let f = 0; f < p.count; f += 3) {
    const h = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3;
    const ny = n.getY(f);
    const v = r();
    if (h > 58 + v * 12 && ny > 0.45) col.copy(snow);
    else if (h > 34 + v * 8 || (ny < 0.62 && h > 9)) col.copy(rock).lerp(rockDark, v);
    else if (h > 5) col.copy(grassB).lerp(forest, Math.min(1, (h - 5) / 14) * (0.6 + v * 0.4));
    else col.copy(grassA).lerp(grassB, v);
    for (let k = 0; k < 3; k++) col.toArray(colors, (f + k) * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

export interface World {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  update(scroll: number, dt: number, time: number): void;
  waterTex: THREE.Texture;
}

export function createWorld(scene: THREE.Scene, lowPower: boolean): World {
  const group = new THREE.Group();
  scene.add(group);
  scene.background = new THREE.Color(FOG_COLOR);
  scene.fog = new THREE.Fog(FOG_COLOR, 60, 340);
  scene.add(skyDome());

  // Light: warm sun, cool sky fill
  const hemi = new THREE.HemisphereLight(0xd6ecff, 0x7f8f5c, 1.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.4);
  sun.target.position.set(0, 0, -14);
  sun.position.copy(SUN_DIR).multiplyScalar(42).add(sun.target.position);
  sun.castShadow = true;
  const size = lowPower ? 1024 : 2048;
  sun.shadow.mapSize.set(size, size);
  const cam = sun.shadow.camera;
  cam.left = -16;
  cam.right = 16;
  cam.top = 30;
  cam.bottom = -30;
  cam.near = 1;
  cam.far = 80;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  // Road: one long strip whose texture scrolls
  const roadTex = roadTexture();
  const ROAD_LEN = 420;
  roadTex.repeat.set(1, ROAD_LEN / 9);
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_HALF * 2, ROAD_LEN),
    new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.95 }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0, -ROAD_LEN / 2 + 30);
  road.receiveShadow = true;
  group.add(road);

  // Distant giants on both sides of the valley (static backdrop)
  const farMat = new THREE.MeshLambertMaterial({ color: 0x7f9bbb, flatShading: true, fog: false });
  const farSnow = new THREE.MeshLambertMaterial({ color: 0xf2f6fc, flatShading: true, fog: false });
  const giants: [number, number, number, number][] = [
    [-210, -520, 230, 330],
    [215, -540, 250, 360],
    [-60, -760, 260, 250],
    [90, -820, 300, 280],
    [-420, -380, 240, 260],
    [430, -400, 240, 250],
  ];
  for (const [x, z, radius, height] of giants) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 7, 1), farMat);
    peak.position.set(x, height / 2 - 20, z);
    peak.rotation.y = x * 0.01;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.3, height * 0.3, 7, 1), farSnow);
    cap.position.set(x, height - 20 - height * 0.149, z);
    cap.rotation.y = peak.rotation.y;
    cap.scale.setScalar(1.02);
    scene.add(peak, cap);
  }

  // Clouds
  const cloudMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    emissive: 0x9fb0c4,
    fog: false,
    flatShading: true,
  });
  const cloudGeo = new THREE.IcosahedronGeometry(1, 1);
  const clouds: THREE.Group[] = [];
  let cseed = 5;
  const cr = () => {
    cseed = (cseed * 16807) % 2147483647;
    return cseed / 2147483647;
  };
  for (let i = 0; i < 12; i++) {
    const c = new THREE.Group();
    const puffs = 3 + Math.floor(cr() * 3);
    for (let k = 0; k < puffs; k++) {
      const m = new THREE.Mesh(cloudGeo, cloudMat);
      m.position.set((k - puffs / 2) * 16 + cr() * 6, cr() * 5, cr() * 10);
      m.scale.set(14 + cr() * 10, 7 + cr() * 5, 10 + cr() * 6);
      c.add(m);
    }
    c.position.set(-420 + cr() * 840, 150 + cr() * 110, -250 - cr() * 450);
    clouds.push(c);
    scene.add(c);
  }

  // Shared chunk resources
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 1,
  });
  const terrainGeo = { left: sideTerrainGeometry(-1), right: sideTerrainGeometry(1) };

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 1.8, 6);
  trunkGeo.translate(0, 0.9, 0);
  const pineA = new THREE.ConeGeometry(1.5, 2.6, 7);
  pineA.translate(0, 2.7, 0);
  const pineB = new THREE.ConeGeometry(1.15, 2.2, 7);
  pineB.translate(0, 4.1, 0);
  const pineC = new THREE.ConeGeometry(0.75, 1.8, 7);
  pineC.translate(0, 5.3, 0);
  const pineGeo = mergeGeometries([pineA, pineB, pineC]);
  const roundGeo = new THREE.IcosahedronGeometry(1.6, 1);
  roundGeo.scale(1, 1.15, 1);
  roundGeo.translate(0, 3.1, 0);
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 1, flatShading: true });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a867d, roughness: 1, flatShading: true });
  const waterTex = waterTexture();
  const fallTex = waterTex.clone();
  fallTex.needsUpdate = true;
  fallTex.repeat.set(1, 3);
  const fallMat = new THREE.MeshBasicMaterial({ map: fallTex, transparent: true, opacity: 0.92 });
  const pondMat = new THREE.MeshStandardMaterial({ color: 0x4fb2e6, roughness: 0.15, metalness: 0.1 });
  const mistMat = new THREE.SpriteMaterial({
    map: mistTexture(),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });

  const chunks: THREE.Group[] = [];
  const mists: THREE.Sprite[] = [];
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (let i = 0; i < CHUNKS; i++) {
    const chunk = new THREE.Group();
    let seed = 101 + i * 977;
    const r = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    for (const key of ["left", "right"] as const) {
      const m = new THREE.Mesh(terrainGeo[key], terrainMat);
      m.receiveShadow = true;
      chunk.add(m);
    }

    // Waterfall spot: alternate sides
    const fallSide = i % 2 === 0 ? -1 : 1;
    const fallD = 30 + r() * 60;

    // Trees
    const count = lowPower ? 70 : 110;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const pines = new THREE.InstancedMesh(pineGeo, leafMat, count);
    const rounds = new THREE.InstancedMesh(roundGeo, leafMat, count);
    let np = 0;
    let nr = 0;
    for (let t = 0; t < count; t++) {
      const side = r() < 0.5 ? -1 : 1;
      const ax = 5.4 + Math.pow(r(), 1.7) * 46;
      const d = r() * CHUNK;
      if (side === fallSide && Math.abs(d - fallD) < 7 && ax < 22) {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        trunks.setMatrixAt(t, dummy.matrix);
        continue;
      }
      const s = 0.8 + r() * 0.9 + (ax > 20 ? 0.5 : 0);
      dummy.position.set(side * ax, terrainHeight(ax, d, side) - 0.1, -d);
      dummy.rotation.set(0, r() * 6.3, 0);
      dummy.scale.set(s, s * (0.9 + r() * 0.3), s);
      dummy.updateMatrix();
      trunks.setMatrixAt(t, dummy.matrix);
      if (r() < 0.68) {
        pines.setMatrixAt(np, dummy.matrix);
        pines.setColorAt(np++, tint.setHSL(0.33 + r() * 0.06, 0.45 + r() * 0.15, 0.2 + r() * 0.08));
      } else {
        rounds.setMatrixAt(nr, dummy.matrix);
        rounds.setColorAt(nr++, tint.setHSL(0.24 + r() * 0.1, 0.55 + r() * 0.15, 0.3 + r() * 0.1));
      }
    }
    pines.count = np;
    rounds.count = nr;
    for (const m of [trunks, pines, rounds]) {
      m.castShadow = true;
      m.frustumCulled = false;
      chunk.add(m);
    }

    // Boulders along the verge
    const rockCount = 26;
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    for (let k = 0; k < rockCount; k++) {
      const side = r() < 0.5 ? -1 : 1;
      const ax = 4.4 + r() * 16;
      const d = r() * CHUNK;
      const s = 0.25 + r() * r() * 1.5;
      dummy.position.set(side * ax, terrainHeight(ax, d, side) + s * 0.25, -d);
      dummy.rotation.set(r() * 3, r() * 3, r() * 3);
      dummy.scale.set(s, s * 0.75, s * 1.1);
      dummy.updateMatrix();
      rocks.setMatrixAt(k, dummy.matrix);
    }
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    rocks.frustumCulled = false;
    chunk.add(rocks);

    // Waterfall: a cliff outcrop, falling water, a pond and mist
    const fall = new THREE.Group();
    const cliffX = 15.5;
    for (let k = 0; k < 7; k++) {
      const c = new THREE.Mesh(rockGeo, rockMat);
      const lift = k * 2.3;
      c.position.set(cliffX + 1.5 + r() * 2 + lift * 0.18, 1.5 + lift, (r() - 0.5) * 6);
      c.scale.set(3.4 + r() * 1.6, 2.4 + r(), 3.6 + r() * 2);
      c.rotation.set(r(), r() * 3, r());
      c.castShadow = true;
      fall.add(c);
    }
    const water = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 17), fallMat);
    water.position.set(cliffX - 0.6, 8.3, 0);
    water.rotation.set(0, -Math.PI / 2, 0);
    fall.add(water);
    const pond = new THREE.Mesh(new THREE.CircleGeometry(3.6, 14), pondMat);
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(cliffX - 3.6, 0.42, 0);
    fall.add(pond);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const stone = new THREE.Mesh(rockGeo, rockMat);
      stone.position.set(cliffX - 3.6 + Math.cos(a) * 3.7, 0.3, Math.sin(a) * 3.7);
      stone.scale.set(0.7 + r() * 0.5, 0.5, 0.7 + r() * 0.5);
      stone.rotation.y = r() * 3;
      fall.add(stone);
    }
    const mist = new THREE.Sprite(mistMat);
    mist.position.set(cliffX - 1.6, 1.8, 0);
    mist.scale.set(8, 5, 1);
    fall.add(mist);
    mists.push(mist);
    fall.position.set(0, 0, -fallD);
    fall.scale.x = fallSide;
    chunk.add(fall);

    // Low drifting valley fog
    for (let k = 0; k < 2; k++) {
      const fog = new THREE.Sprite(mistMat);
      const side = r() < 0.5 ? -1 : 1;
      fog.position.set(side * (26 + r() * 30), 14 + r() * 14, -r() * CHUNK);
      fog.scale.set(60 + r() * 30, 14 + r() * 8, 1);
      chunk.add(fog);
    }

    chunks.push(chunk);
    group.add(chunk);
  }

  function update(scroll: number, dt: number, time: number) {
    roadTex.offset.y = (scroll / 9) % 1;
    fallTex.offset.y = (time * 0.9) % 1;
    waterTex.offset.y = (time * 0.35) % 1;
    const base = Math.floor((scroll - 40) / CHUNK);
    chunks.forEach((chunk, i) => {
      const k = i + CHUNKS * Math.ceil((base - i) / CHUNKS);
      chunk.position.z = -(k * CHUNK - scroll);
    });
    mists.forEach((m, i) => {
      const s = 1 + Math.sin(time * 1.3 + i) * 0.12;
      m.scale.set(8 * s, 5 * s, 1);
    });
    for (const c of clouds) {
      c.position.x += dt * 2.5;
      if (c.position.x > 460) c.position.x = -460;
    }
  }

  return { group, sun, update, waterTex };
}
