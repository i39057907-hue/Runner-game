// The runner and the monster, both built procedurally from simple shapes.
import * as THREE from "three";
import type { GameState } from "./sim";

interface Joints {
  thighL: number;
  thighR: number;
  kneeL: number;
  kneeR: number;
  armL: number;
  armR: number;
  elbowL: number;
  elbowR: number;
  lean: number; // forward lean of the torso
  twist: number;
}

/** A low-poly adventurer built from jointed boxes, facing -z, about 1.75 m tall. */
export function createPlayer() {
  const root = new THREE.Group();
  const tilt = new THREE.Group(); // whole-body lean, slide and fall poses
  root.add(tilt);

  const flat = (color: number) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true });
  const skin = flat(0xe9b58c);
  const shirt = flat(0xd6452b);
  const trousers = flat(0x2f4666);
  const boots = flat(0x3b2616);
  const hair = flat(0x3a2414);
  const leather = flat(0x8a5a2b);
  const scarf = flat(0xf2c744);

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const limbGeo = new THREE.BoxGeometry(1, 1, 1);
  limbGeo.translate(0, -0.5, 0); // hang from the joint
  const headGeo = new THREE.IcosahedronGeometry(1, 1);

  const part = (
    parent: THREE.Object3D,
    g: THREE.BufferGeometry,
    m: THREE.Material,
    pos: [number, number, number],
    scale: [number, number, number],
  ) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(...pos);
    o.scale.set(...scale);
    o.castShadow = true;
    parent.add(o);
    return o;
  };
  const joint = (parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  const hips = joint(tilt, 0, 0.93);
  part(hips, boxGeo, trousers, [0, 0, 0], [0.4, 0.22, 0.24]);
  const torso = joint(hips, 0, 0.08);
  part(torso, boxGeo, shirt, [0, 0.3, 0], [0.44, 0.56, 0.26]);
  part(torso, boxGeo, leather, [0, 0.07, 0], [0.46, 0.07, 0.28]); // belt
  part(torso, boxGeo, leather, [0, 0.33, 0.19], [0.32, 0.4, 0.16]); // backpack
  part(torso, boxGeo, scarf, [0, 0.58, 0], [0.34, 0.08, 0.3]);
  part(torso, boxGeo, scarf, [0.1, 0.5, 0.2], [0.09, 0.26, 0.04]);
  part(torso, boxGeo, skin, [0, 0.63, 0], [0.13, 0.1, 0.13]); // neck
  const head = joint(torso, 0, 0.8);
  part(head, headGeo, skin, [0, 0, 0], [0.17, 0.19, 0.18]);
  part(head, headGeo, hair, [0, 0.05, 0.03], [0.185, 0.17, 0.185]);
  part(head, boxGeo, skin, [0, -0.03, -0.17], [0.05, 0.06, 0.05]); // nose

  const limb = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    upper: THREE.Material,
    lower: THREE.Material,
    w: number,
    len1: number,
    len2: number,
  ) => {
    const a = joint(parent, x, y);
    part(a, limbGeo, upper, [0, 0, 0], [w, len1, w]);
    const b = joint(a, 0, -len1);
    part(b, limbGeo, lower, [0, 0, 0], [w * 0.85, len2, w * 0.85]);
    return [a, b] as const;
  };
  const [armL, elbowL] = limb(torso, -0.29, 0.54, shirt, skin, 0.12, 0.3, 0.3);
  const [armR, elbowR] = limb(torso, 0.29, 0.54, shirt, skin, 0.12, 0.3, 0.3);
  const [thighL, kneeL] = limb(hips, -0.11, -0.06, trousers, trousers, 0.17, 0.42, 0.4);
  const [thighR, kneeR] = limb(hips, 0.11, -0.06, trousers, trousers, 0.17, 0.42, 0.4);
  for (const knee of [kneeL, kneeR]) part(knee, boxGeo, boots, [0, -0.4, -0.06], [0.15, 0.1, 0.3]);

  const j: Joints = {
    thighL: 0,
    thighR: 0,
    kneeL: 0,
    kneeR: 0,
    armL: 0,
    armR: 0,
    elbowL: 1,
    elbowR: 1,
    lean: 0,
    twist: 0,
  };
  let phase = 0;
  let sway = 0;
  let pose = 0;
  let lastX = 0;

  function update(s: GameState, dt: number, moving: boolean) {
    const sliding = s.slideT > 0 && s.grounded;
    const fallen = s.phase === "over";
    root.position.set(s.x, s.y, 0);
    if (moving && !fallen) phase += dt * (7 + s.speed * 0.45);

    const sn = Math.sin(phase);
    let t: Joints;
    if (fallen) {
      t = { thighL: 0.2, thighR: -0.3, kneeL: -0.5, kneeR: -0.2, armL: 2.6, armR: 2.2, elbowL: 0.3, elbowR: 0.5, lean: 0, twist: 0 };
    } else if (!s.grounded) {
      // tucked jump, arms thrown up
      const rising = s.vy > 0 ? 1 : 0.5;
      t = { thighL: 1.25 * rising, thighR: 0.35, kneeL: -1.5 * rising, kneeR: -1.0, armL: 2.5, armR: 2.1, elbowL: 0.4, elbowR: 0.5, lean: 0.1, twist: 0 };
    } else if (sliding) {
      // feet first, one knee up, arms trailing
      t = { thighL: 1.35, thighR: 1.0, kneeL: -0.15, kneeR: -1.0, armL: -0.7, armR: -0.4, elbowL: 0.5, elbowR: 0.9, lean: -0.1, twist: 0 };
    } else {
      t = {
        thighL: sn * 0.95,
        thighR: -sn * 0.95,
        kneeL: -(0.25 + 1.15 * Math.max(0, Math.sin(phase + 2.3))),
        kneeR: -(0.25 + 1.15 * Math.max(0, Math.sin(phase + 2.3 + Math.PI))),
        armL: -sn * 0.85,
        armR: sn * 0.85,
        elbowL: 1.35 + sn * 0.25,
        elbowR: 1.35 - sn * 0.25,
        lean: 0.2,
        twist: sn * 0.14,
      };
    }
    const k = Math.min(1, dt * 20);
    (Object.keys(t) as (keyof Joints)[]).forEach((key) => {
      j[key] += (t[key] - j[key]) * k;
    });
    thighL.rotation.x = j.thighL;
    thighR.rotation.x = j.thighR;
    kneeL.rotation.x = j.kneeL;
    kneeR.rotation.x = j.kneeR;
    armL.rotation.x = j.armL;
    armR.rotation.x = j.armR;
    elbowL.rotation.x = j.elbowL;
    elbowR.rotation.x = j.elbowR;
    torso.rotation.set(-j.lean, j.twist, 0);
    head.rotation.set(j.lean * 0.6, -j.twist * 0.6, 0);
    const running = s.grounded && !sliding && !fallen;
    hips.position.y = 0.93 + (running ? Math.abs(Math.cos(phase)) * 0.07 : 0);

    // lean into lane changes
    const vx = dt > 0 ? (s.x - lastX) / dt : 0;
    lastX = s.x;
    sway += (THREE.MathUtils.clamp(-vx * 0.035, -0.45, 0.45) - sway) * Math.min(1, dt * 14);
    const targetPose = fallen ? 1.45 : sliding ? 1.2 : 0;
    pose += (targetPose - pose) * Math.min(1, dt * (fallen ? 6 : 16));
    // slide: lean back and drop low, feet first. Fallen: face down.
    tilt.rotation.set(fallen ? -pose : pose, 0, sway);
    tilt.position.y = fallen ? -0.05 * pose : -0.42 * pose;
    tilt.position.z = fallen ? 0 : -0.25 * pose;
    // blink while recovering from a hit
    root.visible = s.invuln <= 0 || fallen || Math.floor(s.invuln * 14) % 2 === 0;
  }

  return { root, ready: Promise.resolve(), update };
}

export function createMonster() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const flat = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...extra });
  const hide = flat(0x3a2440);
  const hideDark = flat(0x21142a);
  const belly = flat(0x5a3554);
  const bone = flat(0xe6dcc2, { roughness: 0.5 });
  const eye = new THREE.MeshBasicMaterial({ color: 0xff3b1a });
  const mouth = new THREE.MeshBasicMaterial({ color: 0x7a0c0c });

  const ico = new THREE.IcosahedronGeometry(1, 1);
  const cone = new THREE.ConeGeometry(1, 1, 6);
  const cyl = new THREE.CylinderGeometry(1, 0.8, 1, 7);
  cyl.translate(0, -0.5, 0); // hang from the joint
  const box = new THREE.BoxGeometry(1, 1, 1);

  const add = (
    parent: THREE.Object3D,
    g: THREE.BufferGeometry,
    m: THREE.Material,
    pos: [number, number, number],
    scale: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
  ) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(...pos);
    o.scale.set(...scale);
    o.rotation.set(...rot);
    o.castShadow = true;
    parent.add(o);
    return o;
  };

  // The monster faces -z (towards the runner).
  add(body, ico, hide, [0, 2.15, 0.2], [1.55, 1.35, 1.25]);
  add(body, ico, belly, [0, 1.9, -0.55], [1.05, 0.95, 0.7]);
  add(body, ico, hideDark, [0, 3.05, 0.1], [1.75, 0.85, 1.05]); // hunched shoulders
  // spine spikes
  for (let i = 0; i < 6; i++) {
    add(body, cone, bone, [0, 3.75 - i * 0.42, 0.55 + i * 0.16], [0.16, 0.75 - i * 0.06, 0.16], [0.9 + i * 0.12, 0, 0]);
  }
  // head
  const head = new THREE.Group();
  head.position.set(0, 3.25, -0.95);
  body.add(head);
  add(head, ico, hide, [0, 0.1, 0], [0.85, 0.72, 0.85]);
  add(head, box, hideDark, [0, 0.12, -0.75], [0.95, 0.42, 0.75]); // snout
  add(head, box, mouth, [0, -0.14, -0.72], [0.8, 0.14, 0.68]);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.2, -0.3);
  head.add(jaw);
  add(jaw, box, hideDark, [0, -0.12, -0.45], [0.9, 0.24, 0.8]);
  for (let i = 0; i < 5; i++) {
    const x = -0.36 + i * 0.18;
    add(jaw, cone, bone, [x, 0.1, -0.78], [0.07, 0.3, 0.07]);
    add(head, cone, bone, [x + 0.09, -0.2, -1.06], [0.07, 0.32, 0.07], [Math.PI, 0, 0]);
  }
  for (const side of [-1, 1]) {
    add(head, ico, eye, [side * 0.34, 0.42, -0.82], [0.14, 0.09, 0.1]);
    add(head, cone, bone, [side * 0.62, 0.95, 0.05], [0.2, 1.25, 0.2], [0.35, 0, -side * 0.55]);
    add(head, cone, hideDark, [side * 0.8, 0.35, 0.2], [0.2, 0.55, 0.12], [0, 0, -side * 1.2]); // ears
  }
  const glow = new THREE.PointLight(0xff3b1a, 0, 9, 2);
  glow.position.set(0, 0.4, -1.3);
  head.add(glow);

  // arms
  const arms: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 1.75, 3.05, -0.1);
    body.add(arm);
    add(arm, cyl, hide, [0, 0, 0], [0.48, 1.5, 0.48]);
    const fore = new THREE.Group();
    fore.position.set(0, -1.4, 0);
    fore.rotation.x = -1.1;
    arm.add(fore);
    add(fore, cyl, hideDark, [0, 0, 0], [0.4, 1.35, 0.4]);
    add(fore, ico, hide, [0, -1.45, 0], [0.48, 0.42, 0.48]);
    for (let c = -1; c <= 1; c++) {
      add(fore, cone, bone, [c * 0.24, -2.0, -0.05], [0.09, 0.6, 0.09], [Math.PI, 0, c * 0.25]);
    }
    arms.push(arm);
  }
  // legs
  const legs: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.8, 1.35, 0.25);
    body.add(leg);
    add(leg, cyl, hideDark, [0, 0, 0], [0.55, 1.25, 0.55]);
    add(leg, box, hide, [0, -1.22, -0.25], [0.75, 0.28, 1.15]);
    legs.push(leg);
  }

  root.scale.setScalar(0);
  root.visible = false;
  let shown = 0; // 0 hidden .. 1 fully there
  let z = 10;

  function update(s: GameState, dt: number, time: number) {
    const want = s.monster.visible ? 1 : 0;
    shown += (want - shown) * Math.min(1, dt * (want ? 5 : 9));
    if (shown < 0.02 && !want) shown = 0;
    root.visible = shown > 0;
    const caught = s.phase === "over";
    const targetZ = caught ? 1.7 : s.monster.gap;
    z += (targetZ - z) * Math.min(1, dt * (caught ? 5 : 3));
    const pace = 9 + s.speed * 0.12;
    const stride = Math.sin(time * pace);
    root.position.set(s.x * 0.55, Math.abs(stride) * 0.22, z);
    root.scale.setScalar(shown * 0.82);
    body.rotation.z = stride * 0.07;
    body.rotation.x = -0.22 - (caught ? 0.3 : 0) + Math.sin(time * pace * 2) * 0.03;
    const [armL, armR] = arms;
    const reach = caught ? -1.5 : -0.75 - s.threat * 0.25;
    if (armL) armL.rotation.x = reach + stride * 0.7;
    if (armR) armR.rotation.x = reach - stride * 0.7;
    const [legL, legR] = legs;
    if (legL) legL.rotation.x = stride * 0.75;
    if (legR) legR.rotation.x = -stride * 0.75;
    jaw.rotation.x = 0.25 + Math.abs(Math.sin(time * 5.5)) * 0.4 + (caught ? 0.4 : 0);
    head.rotation.y = Math.sin(time * 2.3) * 0.15;
    glow.intensity = shown * (10 + Math.sin(time * 18) * 3);
  }

  return { root, update, get z() { return z; } };
}
