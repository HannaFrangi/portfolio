import * as THREE from "three";

/** A fixed sky of stars, the same on every visit. */
export function stars(n: number) {
  const pos = new Float32Array(n * 3), color = new Float32Array(n * 4), size = new Float32Array(n);
  const tints = ["#ffffff", "#ffe4c4", "#cfe2ff", "#ffd0b0"].map((c) => new THREE.Color(c));
  const d = new THREE.Vector3();
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < n; i++) {
    const z = random() * 2 - 1, a = random() * 6.2832, r = Math.sqrt(1 - z * z);
    d.set(Math.cos(a) * r, Math.sin(a) * r, z).multiplyScalar(30);
    pos.set([d.x, d.y, d.z], i * 3);
    const big = random() ** 9;
    color.set([...tints[i % 4].toArray(), 0.35 + random() * 0.65], i * 4);
    size[i] = 1.3 + big * 3.4;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aColor", new THREE.BufferAttribute(color, 4));
  g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const m = new THREE.ShaderMaterial({
    uniforms: { uRatio: { value: ratio } },
    vertexShader: "attribute vec4 aColor; attribute float aSize; varying vec4 vColor; uniform float uRatio; void main() { vColor = aColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uRatio; }",
    fragmentShader: "varying vec4 vColor; void main() { float a = smoothstep(1.0, 0.2, length(gl_PointCoord - 0.5) * 2.0); gl_FragColor = vec4(vColor.rgb, vColor.a * a);\n#include <colorspace_fragment>\n}",
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(g, m);
  points.renderOrder = -9;
  return points;
}
