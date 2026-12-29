import * as THREE from "three";

const QUAD = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
/**
 * One pixel that isn't a number would spread through every blur into a black block. This looks at the
 * bits, because graphics drivers are allowed to assume such pixels don't exist and skip a plain test.
 */
const SOUND = "vec3 sound(highp vec3 c) { return any(equal(floatBitsToUint(c) & uvec3(0x7f800000u), uvec3(0x7f800000u))) ? vec3(0.0) : c; }\n";
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, more: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...more });

/** Brightness, colour, how far light spills, and how dark the corners go. The rooms' paint already has its light. */
export const OUTDOORS = new THREE.Vector4(1.12, 1.1, 0.36, 0.34);
export const INDOORS = new THREE.Vector4(1, 1.07, 0.42, 0.42);

/**
 * The camera's lens. The planet is drawn with more brightness than a screen can show; whatever is
 * brighter than white (the sun, lamps, windows) spills light over its surroundings, and then
 * everything is fitted back into what a screen can do.
 */
export class Glow {
  picture: THREE.WebGLRenderTarget;
  private steps: THREE.WebGLRenderTarget[];
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private down = pass(
    `uniform highp sampler2D uMap; uniform vec2 uPx; uniform float uFirst; varying vec2 vUv;
    ${SOUND}
    vec3 tap(vec2 o) {
      vec3 c = sound(texture2D(uMap, vUv + o * uPx).rgb);
      if (uFirst < 0.5) return c;
      // only what's brighter than white, and no single pixel may sparkle
      float top = max(c.r, max(c.g, c.b)), over = clamp(top - 0.82, 0.0, 0.5);
      c *= max(over * over, top - 1.07) / max(top, 1e-4);
      return c / (1.0 + top * 0.25);
    }
    void main() {
      vec3 c = tap(vec2(0.0)) * 0.25 + (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.125
        + (tap(vec2(-2.0, 0.0)) + tap(vec2(2.0, 0.0)) + tap(vec2(0.0, -2.0)) + tap(vec2(0.0, 2.0))) * 0.0625;
      gl_FragColor = vec4(c, 1.0);
    }`,
    { uMap: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 1 } },
  );
  private up = pass(
    `uniform sampler2D uMap; uniform vec2 uPx; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(uMap, vUv).rgb * 4.0;
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) if (x != 0 || y != 0) c += texture2D(uMap, vUv + vec2(x, y) * uPx).rgb * (x == 0 || y == 0 ? 2.0 : 1.0);
      gl_FragColor = vec4(c / 16.0, 1.0);
    }`,
    { uMap: { value: null }, uPx: { value: new THREE.Vector2() } },
    { blending: THREE.AdditiveBlending, transparent: true },
  );
  private last = pass(
    `uniform highp sampler2D uMap; uniform sampler2D uGlow; uniform float uTime; uniform vec4 uMood; varying vec2 vUv;
    ${SOUND}
    vec3 screen(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    void main() {
      vec3 c = sound(texture2D(uMap, vUv).rgb) * uMood.x + texture2D(uGlow, vUv).rgb * uMood.z;
      // a touch more colour and contrast, then the brightest parts roll off to white
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(l), c, uMood.y), 0.0);
      c = mix(c, c * c * (3.0 - 2.0 * min(c, vec3(1.0))), 0.16 * (1.0 - smoothstep(0.6, 1.0, l)));
      float top = max(c.r, max(c.g, c.b));
      if (top > 0.78) {
        float fit = 1.0 - 0.0484 / (top - 0.56);
        c = mix(c * (fit / top), vec3(fit), 1.0 - 1.0 / (0.16 * (top - fit) + 1.0));
      }
      vec2 q = vUv - 0.5;
      c *= 1.0 - dot(q, q) * uMood.w;
      c = screen(c);
      // fine grain, so soft skies don't show bands
      c += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 200.0;
      gl_FragColor = vec4(c, 1.0);
    }`,
    { uMap: { value: null }, uGlow: { value: null }, uTime: { value: 0 }, uMood: { value: OUTDOORS } },
  );

  constructor(private renderer: THREE.WebGLRenderer) {
    // Small floats: brighter than white, half the memory.
    const target = (samples: number) => {
      const t = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RGBFormat, internalFormat: "R11F_G11F_B10F", samples, depthBuffer: samples > 0, resolveDepthBuffer: false });
      t.texture.generateMipmaps = false;
      return t;
    };
    this.picture = target(4);
    this.steps = Array.from({ length: 5 }, () => target(0));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  resize() {
    const { x, y } = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.picture.samples = x * y > 4.5e6 ? 2 : 4;
    this.picture.setSize(x, y);
    this.steps.forEach((t, i) => t.setSize(Math.max(2, x >> (i + 2)), Math.max(2, y >> (i + 2))));
  }

  private draw(material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = material;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.scene, this.camera);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, time: number, mood: THREE.Vector4) {
    const { renderer, picture, steps, down, up, last } = this, clear = renderer.autoClear;
    renderer.setRenderTarget(picture);
    renderer.render(scene, camera);
    last.uniforms.uMap.value = picture.texture;
    last.uniforms.uMood.value = mood;
    let from = picture;
    steps.forEach((to, i) => {
      down.uniforms.uMap.value = from.texture;
      // The first step goes straight to a quarter of the size, so it looks further round.
      down.uniforms.uPx.value.set(1 / from.width, 1 / from.height).multiplyScalar(i ? 1 : 1.8);
      down.uniforms.uFirst.value = i ? 0 : 1;
      this.draw(down, to);
      from = to;
    });
    renderer.autoClear = false;
    for (let i = steps.length - 1; i > 0; i--) {
      up.uniforms.uMap.value = steps[i].texture;
      up.uniforms.uPx.value.set(1 / steps[i].width, 1 / steps[i].height);
      this.draw(up, steps[i - 1]);
    }
    renderer.autoClear = clear;
    last.uniforms.uGlow.value = steps[0].texture;
    last.uniforms.uTime.value = time;
    this.draw(last, null);
  }

  dispose() {
    for (const t of [this.picture, ...this.steps]) t.dispose();
    for (const m of [this.down, this.up, this.last]) m.dispose();
    this.quad.geometry.dispose();
  }
}
