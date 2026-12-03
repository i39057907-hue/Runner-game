// Pooled point particles with per-particle colour, size and fade.
import * as THREE from "three";

export function createParticles(max: number, additive: boolean) {
  const pos = new Float32Array(max * 3);
  const col = new Float32Array(max * 4);
  const size = new Float32Array(max);
  const vel = new Float32Array(max * 3);
  const life = new Float32Array(max);
  const ttl = new Float32Array(max);
  const base = new Float32Array(max);
  const grow = new Float32Array(max);
  const drag = new Float32Array(max);
  const grav = new Float32Array(max);
  let cursor = 0;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("tint", new THREE.BufferAttribute(col, 4));
  geo.setAttribute("psize", new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { scale: { value: 600 } },
    vertexShader: `attribute vec4 tint; attribute float psize; uniform float scale; varying vec4 vTint;
      void main(){ vTint = tint; vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_PointSize = psize * scale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec4 vTint;
      void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, ${additive ? "0.1" : "0.35"}, d);
        if (a * vTint.a < 0.01) discard; gl_FragColor = vec4(vTint.rgb, vTint.a * a); }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;

  return {
    points,
    setViewportHeight(h: number) {
      mat.uniforms["scale"]!.value = h * 0.9;
    },
    emit(p: {
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      color: THREE.Color;
      alpha: number;
      size: number;
      grow?: number;
      life: number;
      drag?: number;
      gravity?: number;
    }) {
      const i = cursor;
      cursor = (cursor + 1) % max;
      pos.set([p.x, p.y, p.z], i * 3);
      vel.set([p.vx, p.vy, p.vz], i * 3);
      col.set([p.color.r, p.color.g, p.color.b, p.alpha], i * 4);
      base[i] = p.alpha;
      size[i] = p.size;
      grow[i] = p.grow ?? 0;
      life[i] = p.life;
      ttl[i] = p.life;
      drag[i] = p.drag ?? 0;
      grav[i] = p.gravity ?? 0;
    },
    update(dt: number, scrollZ: number) {
      for (let i = 0; i < max; i++) {
        const l = life[i] ?? 0;
        if (l <= 0) continue;
        const nl = l - dt;
        life[i] = nl;
        if (nl <= 0) {
          col[i * 4 + 3] = 0;
          size[i] = 0;
          continue;
        }
        const k = Math.exp(-(drag[i] ?? 0) * dt);
        const vx = (vel[i * 3] ?? 0) * k;
        const vy = ((vel[i * 3 + 1] ?? 0) - (grav[i] ?? 0) * dt) * k;
        const vz = (vel[i * 3 + 2] ?? 0) * k;
        vel[i * 3] = vx;
        vel[i * 3 + 1] = vy;
        vel[i * 3 + 2] = vz;
        pos[i * 3] = (pos[i * 3] ?? 0) + vx * dt;
        pos[i * 3 + 1] = (pos[i * 3 + 1] ?? 0) + vy * dt;
        pos[i * 3 + 2] = (pos[i * 3 + 2] ?? 0) + (vz + scrollZ) * dt;
        const t = nl / (ttl[i] ?? 1);
        col[i * 4 + 3] = (base[i] ?? 1) * Math.min(1, t * 2);
        size[i] = (size[i] ?? 0) + (grow[i] ?? 0) * dt;
      }
      geo.attributes["position"]!.needsUpdate = true;
      geo.attributes["tint"]!.needsUpdate = true;
      geo.attributes["psize"]!.needsUpdate = true;
    },
  };
}

export type Particles = ReturnType<typeof createParticles>;
