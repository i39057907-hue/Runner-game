// Procedural obstacle and coin meshes. Geometries and materials are shared.
import * as THREE from "three";
import { LANE_W, type Obstacle } from "./sim";

export function createObstacleFactory(waterTex: THREE.Texture) {
  const flat = (color: number, roughness = 1) =>
    new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
  const mats = {
    rock: flat(0xa39d90),
    rockDark: flat(0x7d786e),
    moss: flat(0x5f8f3e),
    bark: flat(0x5d3f24),
    wood: flat(0x9a6b3c),
    woodLight: flat(0xc79a5e),
    woodDark: flat(0x4a301b),
    leaf: flat(0x3f7d33),
    hole: new THREE.MeshBasicMaterial({ color: 0x080604 }),
    holeRim: new THREE.MeshBasicMaterial({ color: 0x3a2814 }),
    earth: flat(0x5a4027),
    water: new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.2, color: 0xd8f2ff }),
    rope: flat(0xd9c08a),
  };
  for (const m of [mats.hole, mats.holeRim, mats.water]) {
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.polygonOffsetUnits = -2;
  }
  mats.hole.polygonOffsetFactor = -4;
  mats.hole.polygonOffsetUnits = -4;

  const geo = {
    rock: new THREE.IcosahedronGeometry(1, 0),
    dodeca: new THREE.DodecahedronGeometry(1, 0),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 9),
    box: new THREE.BoxGeometry(1, 1, 1),
    cone: new THREE.ConeGeometry(1, 1, 7),
    circle: new THREE.CircleGeometry(1, 20),
    arc: new THREE.TorusGeometry(0.55, 0.11, 6, 10, Math.PI),
  };

  let seed = 1;
  const r = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  function mesh(
    parent: THREE.Object3D,
    g: THREE.BufferGeometry,
    m: THREE.Material,
    pos: [number, number, number],
    scale: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
    shadow = true,
  ) {
    const o = new THREE.Mesh(g, m);
    o.position.set(...pos);
    o.scale.set(...scale);
    o.rotation.set(...rot);
    o.castShadow = shadow;
    o.receiveShadow = true;
    parent.add(o);
    return o;
  }

  function build(o: Obstacle): THREE.Group {
    seed = o.id * 7919 + 13;
    const g = new THREE.Group();
    const minX = Math.min(...o.lanes) * LANE_W;
    const maxX = Math.max(...o.lanes) * LANE_W;
    const midX = (minX + maxX) / 2;
    const width = maxX - minX + LANE_W;

    switch (o.kind) {
      case "rock":
        for (const lane of o.lanes) {
          const x = lane * LANE_W;
          mesh(g, geo.rock, mats.rock, [x, 0.85, 0], [1.05, 1.15 + r() * 0.25, 0.95], [r(), r() * 3, r()]);
          mesh(g, geo.dodeca, mats.rockDark, [x - 0.65, 0.35, 0.5], [0.5, 0.45, 0.5], [r(), r(), r()]);
          mesh(g, geo.dodeca, mats.rock, [x + 0.6, 0.3, -0.45], [0.45, 0.4, 0.5], [r(), r(), r()]);
          mesh(g, geo.rock, mats.moss, [x - 0.1, 1.72, 0], [0.55, 0.22, 0.5], [0, r() * 3, 0], false);
        }
        break;
      case "log": {
        const len = width + 2.4;
        mesh(g, geo.cyl, mats.bark, [midX + 0.4, 0.42, 0], [0.42, len, 0.42], [0, 0, Math.PI / 2]);
        mesh(g, geo.cyl, mats.woodLight, [midX + 0.4 - len / 2 - 0.01, 0.42, 0], [0.36, 0.04, 0.36], [0, 0, Math.PI / 2]);
        for (const lane of o.lanes) {
          mesh(g, geo.cyl, mats.bark, [lane * LANE_W + 0.5, 0.82, (r() - 0.5) * 0.3], [0.09, 0.6, 0.09], [r() - 0.5, 0, r() - 0.5]);
        }
        // crown of the fallen tree lies off the road
        mesh(g, geo.cone, mats.leaf, [midX + len / 2 + 1.6, 0.9, 0], [1.5, 3.4, 1.5], [0, 0, -Math.PI / 2]);
        mesh(g, geo.cone, mats.leaf, [midX + len / 2 + 3.2, 0.8, 0.2], [1.1, 2.6, 1.1], [0, 0, -Math.PI / 2]);
        // torn root plate on the other side
        mesh(g, geo.dodeca, mats.earth, [midX + 0.4 - len / 2 - 0.5, 0.6, 0], [0.4, 0.95, 0.95], [0, 0, 0.3]);
        break;
      }
      case "barrier": {
        const left = minX - LANE_W / 2 + 0.12;
        const right = maxX + LANE_W / 2 - 0.12;
        for (const x of [left, right]) {
          mesh(g, geo.box, mats.woodDark, [x, 1.2, 0], [0.22, 2.4, 0.22], [0, 0, (r() - 0.5) * 0.06]);
        }
        mesh(g, geo.box, mats.wood, [midX, 1.48, 0], [width, 0.3, 0.14], [0, 0, 0.015]);
        mesh(g, geo.box, mats.woodLight, [midX, 1.92, 0], [width, 0.3, 0.14], [0, 0, -0.02]);
        mesh(g, geo.box, mats.wood, [midX, 2.3, 0], [width + 0.3, 0.16, 0.2]);
        const span = Math.hypot(width, 0.55);
        mesh(g, geo.box, mats.woodDark, [midX, 1.7, 0.05], [span, 0.12, 0.08], [0, 0, Math.atan2(0.5, width)]);
        break;
      }
      case "hole":
        for (const lane of o.lanes) {
          const x = lane * LANE_W;
          const rim = mesh(g, geo.circle, mats.holeRim, [x, 0.02, 0], [1.2, o.len / 2 + 0.15, 1], [-Math.PI / 2, 0, 0], false);
          rim.receiveShadow = false;
          const pit = mesh(g, geo.circle, mats.hole, [x, 0.03, 0], [1.02, o.len / 2 - 0.05, 1], [-Math.PI / 2, 0, 0], false);
          pit.receiveShadow = false;
          for (let k = 0; k < 9; k++) {
            const a = (k / 9) * Math.PI * 2 + r();
            mesh(
              g,
              geo.dodeca,
              k % 3 === 0 ? mats.rockDark : mats.rock,
              [x + Math.cos(a) * 1.15, 0.08, Math.sin(a) * (o.len / 2 + 0.1)],
              [0.2 + r() * 0.16, 0.14, 0.2 + r() * 0.16],
              [0, r() * 3, 0],
            );
          }
        }
        break;
      case "bridge": {
        const safe = ([-1, 0, 1] as const).find((l) => !o.lanes.includes(l)) ?? 0;
        const sx = safe * LANE_W;
        const river = mesh(g, geo.box, mats.water, [0, -0.41, 0], [19.5, 1, o.len], [0, 0, 0], false);
        river.rotation.y = 0;
        for (const z of [-o.len / 2 - 0.2, o.len / 2 + 0.2]) {
          mesh(g, geo.box, mats.earth, [0, 0.03, z], [19.5, 0.18, 0.5]);
        }
        const planks = Math.round(o.len / 0.62) + 1;
        for (let k = 0; k < planks; k++) {
          const z = -o.len / 2 - 0.2 + k * 0.62;
          mesh(g, geo.box, k % 2 ? mats.wood : mats.woodLight, [sx, 0.17, z], [LANE_W - 0.25, 0.1, 0.52], [0, (r() - 0.5) * 0.08, 0]);
        }
        for (const z of [-o.len / 2 - 0.2, o.len / 2 + 0.2]) {
          for (const x of [sx - LANE_W / 2 + 0.05, sx + LANE_W / 2 - 0.05]) {
            mesh(g, geo.cyl, mats.woodDark, [x, 0.55, z], [0.09, 1.1, 0.09]);
          }
        }
        for (const x of [sx - LANE_W / 2 + 0.05, sx + LANE_W / 2 - 0.05]) {
          mesh(g, geo.cyl, mats.rope, [x, 0.95, 0], [0.03, o.len + 0.4, 0.03], [Math.PI / 2, 0, 0], false);
        }
        // snapped planks hanging over the gap
        for (const lane of o.lanes) {
          const x = lane * LANE_W;
          mesh(g, geo.box, mats.wood, [x - 0.3, 0.05, o.len / 2 - 0.25], [0.8, 0.1, 0.5], [0.5, 0.2, 0.1]);
          mesh(g, geo.box, mats.woodDark, [x + 0.4, 0, o.len / 2 - 0.35], [0.7, 0.1, 0.5], [0.8, -0.3, -0.1]);
          mesh(g, geo.box, mats.woodLight, [x, 0.02, -o.len / 2 + 0.3], [0.9, 0.1, 0.5], [-0.6, 0.1, 0.2]);
        }
        break;
      }
      case "roots":
        for (const lane of o.lanes) {
          const x = lane * LANE_W;
          for (let k = 0; k < 4; k++) {
            const s = 0.8 + r() * 0.45;
            mesh(
              g,
              geo.arc,
              k % 2 ? mats.bark : mats.woodDark,
              [x - 0.7 + k * 0.45 + r() * 0.2, -0.04, (r() - 0.5) * 0.6],
              [s, s * (0.95 + r() * 0.2), s],
              [0, r() * 1.2 - 0.6 + (k % 2 ? Math.PI / 2 : 0), 0],
            );
          }
          mesh(g, geo.dodeca, mats.woodDark, [x, 0.12, 0], [0.5, 0.22, 0.45], [0, r(), 0]);
        }
        break;
    }
    return g;
  }

  // Coins: one instanced mesh
  const coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.09, 18);
  coinGeo.rotateX(Math.PI / 2);
  const coinMat = new THREE.MeshStandardMaterial({
    color: 0xffcf33,
    metalness: 0.25,
    roughness: 0.3,
    emissive: 0xffa200,
    emissiveIntensity: 0.55,
  });
  const COIN_MAX = 160;
  const coins = new THREE.InstancedMesh(coinGeo, coinMat, COIN_MAX);
  coins.castShadow = true;
  coins.frustumCulled = false;
  coins.count = 0;

  return { build, coins, COIN_MAX };
}
