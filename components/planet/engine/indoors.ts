import * as THREE from "three";
import { HEIGHT, LENGTH, WIDTH, type RoomPlan } from "@/lib/planet/rooms";
import { smooth } from "@/lib/planet/ground";
import { AIR, NOISE, lin, shared } from "./shade";

/**
 * Light inside the halls. Blender baked where the sun falls and, apart from that, what the lamps do;
 * this mixes the two by the hour outside. It also adds what can't be baked: the visitor's own shadow
 * in the sun, beams with dust in them, a polished floor, and the view.
 */
const WINDOWS = 3;
const rgb = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b);
/** By day, at sunset, and at night, when the moon stands where the sun did. */
const HOURS = {
  /** Everything that comes in from outside. */
  uIn: [rgb(1, 1, 1), rgb(0.8, 0.42, 0.19), rgb(0.045, 0.115, 0.34)],
  uLamps: [rgb(1, 1, 1), rgb(0.8, 0.65, 0.48), rgb(0.9, 0.64, 0.38)],
  /** The sun itself, on the robots and on the dust. */
  uSunColor: [new THREE.Color("#ffe3b4"), rgb(1, 0.36, 0.13), rgb(0.05, 0.09, 0.2)],
  uBeam: [new THREE.Color("#ffe3b4").multiplyScalar(0.048), rgb(0.055, 0.024, 0.009), rgb(0.0035, 0.009, 0.024)],
  /** What a doorway looks like in the polish of the floor. */
  uDoorway: [rgb(1, 0.94, 0.84), rgb(1, 0.52, 0.3), rgb(0.04, 0.08, 0.2)],
  /** For paint without a bake of its own: signs, mirrors, dirt. */
  uLevel: [rgb(1, 1, 1), rgb(0.88, 0.72, 0.6), rgb(0.46, 0.38, 0.32)],
};
type Hour = keyof typeof HOURS;

/** The hall being drawn right now. */
export const indoor = {
  /** Per window: middle z and y, half the width, half the height. */
  uWin: { value: Array.from({ length: WINDOWS }, () => new THREE.Vector4()) },
  uWins: { value: 0 },
  uSide: { value: 1 },
  uToSun: { value: new THREE.Vector3(1, 1, 0) },
  /** How high the sun is: 1 overhead, 0 on the horizon. The planet's own shaders count the same way. */
  uHour: { value: 1 },
  ...(Object.fromEntries(Object.entries(HOURS).map(([k, [day]]) => [k, { value: day.clone() }])) as Record<Hour, { value: THREE.Color }>),
  /** The visitor's robot: where it stands and how high it has jumped. */
  uBody: { value: new THREE.Vector4() },
  /** The floor's mirror picture, and the size of the screen it's laid over. */
  uMirror: { value: null as THREE.Texture | null },
  uScreen: { value: new THREE.Vector2(1, 1) },
};

/** Points all of the above at a hall. */
export function enter(plan: RoomPlan) {
  plan.windows.forEach((w, i) => indoor.uWin.value[i].set(w.z, w.y, w.w / 2, w.h / 2));
  indoor.uWins.value = plan.windows.length;
  indoor.uSide.value = Math.sign(plan.sun[0]);
  indoor.uToSun.value.fromArray(plan.sun);
}

/** Sets the light for the hour, and says how much of day and of night it is. The limits are the sky's, from shade.ts. */
export function setHour(high: number) {
  const day = smooth(-0.04, 0.32, high), night = 1 - smooth(-0.4, -0.08, high);
  indoor.uHour.value = high;
  for (const k of Object.keys(HOURS) as Hour[]) {
    const [noon, dusk, dark] = HOURS[k];
    indoor[k].value.copy(dusk).lerp(noon, day).lerp(dark, night);
  }
  return { day, night };
}

const SUN = `
uniform vec4 uWin[${WINDOWS}]; uniform float uWins, uSide; uniform vec3 uToSun; uniform vec3 uSunColor; uniform vec4 uBody;
/** Does the sun reach this point through one of the windows? */
float sunAt(vec3 p) {
  float t = (uSide * ${(WIDTH / 2).toFixed(1)} - p.x) / uToSun.x, lit = 0.0;
  vec2 q = p.zy + uToSun.zy * t;
  for (int i = 0; i < ${WINDOWS}; i++) {
    if (float(i) >= uWins) break;
    vec2 d = abs(q - uWin[i].xy) - uWin[i].zw;
    lit = max(lit, smoothstep(0.04, -0.06, max(d.x, d.y)));
  }
  return lit;
}
/** How much of the sun the robot takes away from this point. */
float behindBody(vec3 p) {
  vec2 off = uBody.xz - p.xz;
  float s = dot(off, uToSun.xz) / dot(uToSun.xz, uToSun.xz);
  if (s < 0.05) return 0.0;
  float y = p.y + uToSun.y * s - uBody.y, wide = mix(0.2, 0.34, smoothstep(0.28, 0.42, y));
  float d = length(vec2(length(p.xz + uToSun.xz * s - uBody.xz), max(max(y - 1.18, 0.1 - y), 0.0)));
  return 1.0 - smoothstep(wide - 0.04 - s * 0.01, wide + 0.05 + s * 0.03, d);
}
`;

// ---------------------------------------------------------------- walls, floors and furniture

/** The salon's mirrors: too small to draw the room again for, so they get a wall, a ceiling and a window to show. */
export function glassMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uLevel: indoor.uLevel },
    toneMapped: false,
    vertexShader: "varying vec3 vWorld; void main() { vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }",
    fragmentShader: `
      varying vec3 vWorld; uniform vec3 uLevel;
      void main() {
        vec3 r = reflect(normalize(vWorld - cameraPosition), vec3(-sign(vWorld.x), 0.0, 0.0));
        // where the reflection lands on the wall across the hall
        vec3 q = vWorld + r * (${WIDTH.toFixed(1)} / max(abs(r.x), 0.05));
        vec3 c = mix(${lin("#1a7a6d", 0.9)}, ${lin("#e6b496", 0.95)}, smoothstep(1.1, 1.2, q.y));
        c = mix(c, ${lin("#efe2cf")}, smoothstep(4.3, 4.45, q.y));
        float lamp = smoothstep(0.9, 0.5, abs(mod(-q.z - 1.3, 5.4) - 2.7)) * smoothstep(4.5, 4.9, q.y);
        float slant = fract((vWorld.z + vWorld.y) * 0.55);
        c = mix(c * uLevel, vec3(1.0) * uLevel, 0.1 + lamp * 0.6 + 0.16 * smoothstep(0.42, 0.44, slant) * smoothstep(0.62, 0.6, slant));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Plain paint times the two baked lights, with a floor worth looking at. */
export function roomMaterial(color: THREE.Color, day: THREE.Texture, lamps: THREE.Texture, floor: RoomPlan["floor"], fine: boolean) {
  const material = new THREE.MeshBasicMaterial({ color, map: day, dithering: true });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, indoor, { uNoise: shared.uNoise, uLampMap: { value: lamps } });
    s.vertexShader = `varying vec3 vWorld; varying vec3 vUp;\n${s.vertexShader}`.replace(
      "#include <project_vertex>",
      "#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz; vUp = mat3(modelMatrix) * normal;",
    );
    s.fragmentShader = `varying vec3 vWorld; varying vec3 vUp;\nuniform sampler2D uMirror, uLampMap; uniform vec2 uScreen; uniform vec3 uIn, uLamps, uDoorway; uniform float uHour;\n${NOISE}${SUN}${s.fragmentShader}`.replace(
      "#include <map_fragment>",
      `
      vec3 paint = diffuseColor.rgb, n = normalize(vUp), eye = normalize(cameraPosition - vWorld);
      float facing = clamp(dot(n, eye), 0.0, 1.0), blur = max(fwidth(vWorld.x), fwidth(vWorld.z));
      vec3 fromOutside = texture2D(map, vMapUv).rgb * uIn;
      // the visitor's shadow, wherever the sun would have been
      float sun = sunAt(vWorld) * smoothstep(0.0, 0.2, dot(n, uToSun));
      if (sun > 0.0) fromOutside *= 1.0 - 0.75 * sun * behindBody(vWorld);
      vec3 fromLamps = texture2D(uLampMap, vMapUv).rgb;
      // After dark they leave pools of light, with the corners in the dark.
      fromLamps *= mix(1.0, clamp(dot(fromLamps, vec3(0.2126, 0.7152, 0.0722)) * 4.2, 0.12, 1.35), 1.0 - smoothstep(-0.4, 0.05, uHour));
      vec3 light = (fromOutside + fromLamps * uLamps) * vec3(0.985, 1.0, 1.06);
      // Full sun comes down a little, or the brightest rugs turn neon in it.
      light *= 1.0 - 0.3 * smoothstep(0.42, 0.95, dot(light, vec3(0.2126, 0.7152, 0.0722)));
      float gloss = 0.0, bump = 0.0;
      if (vWorld.y < 0.006 && n.y > 0.9) {
        float near = smoothstep(0.05, 0.008, blur);
        ${floor === "planks" ? `
        // boards: a dark line between them, grain along them (sizes from planks() in blender/rooms.py)
        float across = (vWorld.x + ${(WIDTH / 2).toFixed(1)}) / 0.6, row = floor(across), along = mod(1.7 * row - vWorld.z, 4.0);
        float edge = min(min(fract(across), 1.0 - fract(across)) * 0.6, min(along, 4.0 - along));
        float board = h31(vec3(row, floor((1.7 * row - vWorld.z) / 4.0), 3.0));
        float grain = vn(vec3(vWorld.x * 21.0 + board * 9.0, row * 5.3, vWorld.z * 1.3)) * 0.65 + ${fine ? "vn(vec3(vWorld.x * 74.0, row * 3.1, vWorld.z * 3.4)) * 0.35" : "0.17"};
        paint *= (0.95 + board * 0.1) * mix(1.0, 0.84 + grain * 0.32, near);
        gloss = 0.6 + grain * 0.35;` : `
        // tiles: grout between them, and no two quite the same
        vec2 cell = vec2(vWorld.x + ${(WIDTH / 2).toFixed(1)}, -vWorld.z), in_ = fract(cell);
        float edge = min(min(in_.x, 1.0 - in_.x), min(in_.y, 1.0 - in_.y));
        float tile = h31(vec3(floor(cell), 5.0)), cloud = fbm(vec3(cell * 1.9 + tile * 20.0, tile * 7.0));
        paint *= 0.95 + tile * 0.06 + (cloud - 0.5) * 0.12;
        gloss = 0.95;`}
        float seam = 1.0 - smoothstep(0.004, 0.012 + blur, edge);
        paint *= 1.0 - seam * 0.42 * clamp(0.014 / (blur + 0.004), 0.12, 1.0);
        gloss *= 1.0 - seam;
        bump = (vn(vWorld * 9.0) - 0.5) * 0.012;
      } else {
        // brushed-on paint, a soft edge light, and the lamps overhead in anything rounded
        paint *= 0.985 + 0.03 * vn(vWorld * 5.0);
        vec3 lamp = normalize(vec3(-vWorld.x * 0.4, ${HEIGHT.toFixed(1)} - vWorld.y, 0.9));
        light *= 1.0 + pow(1.0 - facing, 4.0) * 0.3;
        light += light * pow(max(dot(n, normalize(lamp + eye)), 0.0), 42.0) * 0.3 * step(abs(vWorld.x), ${(WIDTH / 2 - 0.05).toFixed(2)});
      }
      diffuseColor.rgb = paint * light;
      if (gloss > 0.0) {
        float shine = gloss * mix(0.05, 0.62, pow(1.0 - facing, 3.0));
        ${fine ? `
        // what the floor reflects, smeared downwards the way polish does
        vec2 at = gl_FragCoord.xy / uScreen;
        at = vec2(1.0 - at.x + bump, at.y + bump);
        vec3 seen = textureLod(uMirror, at, 1.0).rgb * 0.3 + textureLod(uMirror, at + vec2(0.0, 0.012), 2.0).rgb * 0.25 + textureLod(uMirror, at - vec2(0.0, 0.012), 2.0).rgb * 0.25
          + (textureLod(uMirror, at + vec2(0.006, 0.03), 3.0).rgb + textureLod(uMirror, at - vec2(0.006, 0.03), 3.0).rgb) * 0.1;` : `
        // phones: just the lamps and the way out, worked out instead of drawn
        vec3 r = reflect(-eye, normalize(vec3(bump * 3.0, 1.0, bump * 3.0)));
        vec3 up = vWorld + r * (${(HEIGHT - 0.1).toFixed(1)} / max(r.y, 0.02));
        float lamps = smoothstep(1.0, 0.3, abs(mod(-up.z - 1.3, 5.4) - 2.7)) * smoothstep(2.2, 1.0, abs(up.x)) * step(up.z, 0.0) * step(${(-LENGTH).toFixed(1)}, up.z);
        vec3 back = vWorld + r * ((vWorld.z + ${LENGTH.toFixed(1)}) / max(-r.z, 0.02));
        float door = smoothstep(1.6, 0.9, abs(back.x)) * smoothstep(3.4, 2.5, back.y) * step(r.z, 0.0);
        vec3 seen = paint * light * 0.85 + (vec3(1.0, 0.94, 0.84) * lamps + uDoorway * door) * 0.9;`}
        diffuseColor.rgb = mix(diffuseColor.rgb, seen, shine);
      }`,
    );
  };
  material.customProgramCacheKey = () => `room-${floor}-${fine}`;
  return material;
}

/** Lets the robots walk into a sunbeam. */
export function roomLit<M extends THREE.MeshLambertMaterial | THREE.MeshPhongMaterial>(material: M) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, indoor);
    s.vertexShader = `varying vec3 vWorld;\n${s.vertexShader}`.replace("#include <project_vertex>", "#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    s.fragmentShader = `varying vec3 vWorld;\n${SUN}${s.fragmentShader}`.replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
      vec3 out_ = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
      reflectedLight.directDiffuse += diffuseColor.rgb * uSunColor * max(dot(out_, uToSun), 0.0) * sunAt(vWorld) * 1.5;`,
    );
  };
  material.customProgramCacheKey = () => "room-lit";
  return material;
}

// ---------------------------------------------------------------- outside

/** What's past the windows and doors: the planet's meadow under the planet's own sky, at the same hour. */
function viewMaterial(fine: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: { uNoise: shared.uNoise, uTime: shared.uTime, uHour: indoor.uHour, uToSun: indoor.uToSun, uSide: indoor.uSide },
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: "varying vec3 vWorld; void main() { vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }",
    fragmentShader: `
      varying vec3 vWorld; uniform float uTime, uHour, uSide; uniform vec3 uToSun;
      ${NOISE}${AIR}
      void main() {
        float day = smoothstep(-0.04, 0.32, uHour), night = 1.0 - smoothstep(-0.4, -0.08, uHour);
        vec3 d = normalize(vWorld - cameraPosition);
        // the planet is small, so its edge is lower than the eye expects
        float round_ = atan(d.z, uSide * d.x) * 3.0, up = d.y + 0.07;
        float far = 0.05 + 0.07 * vn(vec3(round_ * 1.3, 4.0, 1.0)), close = 0.045 * vn(vec3(round_ * 2.1, 9.0, 2.0)) - 0.02;
        float crowns = 0.05 * pow(vn(vec3(round_ * 11.0, 2.0, 7.0)), 2.0) + 0.02 * vn(vec3(round_ * 37.0, 2.0, 7.0));
        float high = clamp(up * 1.7, 0.0, 1.0);
        vec3 c = airAt(up * mix(0.55, 1.15, day), pow(max(dot(d, uToSun), 0.0), 1.5), uHour) * mix(1.0, 1.22, max(day, 0.6 * (1.0 - night)));
        // the northern lights, a little of them, then stars and thin cloud
        float curtain = pow(abs(fract(d.x * 1.3 + d.z * 0.8 + vn(d * 3.0 + uTime * 0.02) * 1.3) - 0.5) * 2.0, 4.0) * smoothstep(0.06, 0.2, high) * night;
        c = mix(c, mix(${lin("#3fd6a0")}, ${lin("#7d8fe0")}, high), curtain * 0.42);
        vec3 star = floor(d * 150.0);
        c += step(0.965, h31(star)) * smoothstep(0.34, 0.06, length(fract(d * 150.0) - 0.5)) * smoothstep(0.08, 0.3, high) * night * (0.4 + 2.0 * h31(star + 7.0));
        float puff = ${fine ? "fbm" : "vn"}(vec3(d.xz * (1.6 / max(up + 0.25, 0.1)) + uTime * 0.006, 3.0));
        c = mix(c, mix(mix(${lin("#f0a086")}, ${lin("#ffffff", 1.35)}, day), ${lin("#33476a")}, night), smoothstep(0.5, 0.72, puff) * smoothstep(0.02, 0.2, up) * mix(mix(0.5, 0.85, day), 0.35, night));
        // The land takes its colour from the hour too.
        vec3 on = mix(mix(vec3(0.62, 0.36, 0.3), vec3(1.1), day), vec3(0.05, 0.1, 0.2), night);
        vec3 hill = mix(${lin("#a9c99c")} * on, airAt(0.05, 0.0, uHour), 0.25), wood = ${lin("#5f8f45")} * on, lawn = ${lin("#83ac44")} * on, lawn2 = ${lin("#c3cf62")} * on, path = ${lin("#e4cba0")} * on;
        c = mix(c, hill, smoothstep(0.004, -0.004, up - far));
        c = mix(c, wood * (0.8 + 0.4 * vn(vec3(round_ * 24.0, up * 60.0, 1.0))), smoothstep(0.0025, -0.0025, up - close - crowns));
        // the lawn, and the path away from the door
        vec3 g = cameraPosition + d * (cameraPosition.y / max(-d.y, 0.001));
        float n = vn(g * vec3(0.9, 1.0, 0.9)) * 0.6 + vn(g * vec3(6.0, 1.0, 6.0)) * 0.4;
        vec3 ground = mix(lawn, lawn2, n) * (0.88 + 0.2 * vn(g * vec3(19.0, 1.0, 19.0)));
        ground = mix(ground, path * (0.9 + 0.2 * n), smoothstep(1.35, 1.05, abs(g.x) + (n - 0.5) * 0.5) * step(abs(vWorld.x), 2.0));
        // After dark the lamps inside shine out onto it.
        ground *= 1.0 + vec3(9.0, 4.6, 1.6) * (1.0 - day) * mix(0.25, 1.0, night) * exp(-length(g.xz - vWorld.xz) * 0.42);
        c = mix(c, ground, smoothstep(0.004, -0.008, up - close * 0.6));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** A pane in every window and doorway. */
export function outlook(plan: RoomPlan, door: readonly number[], fine: boolean) {
  const group = new THREE.Group(), material = viewMaterial(fine);
  const pane = (w: number, h: number, x: number, y: number, z: number, turn: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    group.add(mesh);
  };
  for (const w of plan.windows) pane(w.w, w.h, w.x + Math.sign(w.x) * 0.29, w.y, w.z, (-Math.sign(w.x) * Math.PI) / 2);
  pane(door[0], door[1], 0, door[1] / 2, -LENGTH - 0.08, 0);
  pane(door[0], door[1], 0, door[1] / 2, 0.08, Math.PI);
  return group;
}

// ---------------------------------------------------------------- beams

/** Phones draw straight onto the screen, where plain adding bleaches whatever is behind. This can't go past white. */
const SCREEN = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor } as const;

/** Where a beam ends: the top edge of the window has come down to the floor. */
const reach = (w: RoomPlan["windows"][number], sun: number[]) => (w.y + w.h / 2) / sun[1];

/** Sunlight you can see in the air. Drawn from outside, or from within when the camera is in one. */
export class Beams {
  group = new THREE.Group();
  private shafts: { out: THREE.Mesh; within: THREE.Mesh; w: RoomPlan["windows"][number] }[] = [];
  private motes: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(private plan: RoomPlan, fine: boolean) {
    const { sun } = plan;
    for (const w of plan.windows) {
      const long = reach(w, sun), box = new THREE.BoxGeometry(1, 1, 1), at = box.getAttribute("position");
      for (let i = 0; i < at.count; i++) {
        const s = (at.getX(i) + 0.5) * long;
        at.setXYZ(i, w.x - sun[0] * s, w.y + at.getY(i) * w.h - sun[1] * s, w.z - Math.sign(sun[0]) * at.getZ(i) * w.w - sun[2] * s);
      }
      const make = (within: boolean) => {
        const mesh = new THREE.Mesh(box, beamMaterial(w, sun, long, within, fine));
        mesh.frustumCulled = false;
        mesh.renderOrder = 4;
        this.group.add(mesh);
        return mesh;
      };
      this.shafts.push({ out: make(false), within: make(true), w });
    }
    this.motes = this.dust(fine ? 90 : 34);
    this.group.add(this.motes);
  }

  private dust(each: number) {
    const { windows, sun } = this.plan, seed: number[] = [], win: number[] = [];
    let a = 17;
    const random = () => (a = (a * 16807) % 2147483647) / 2147483647;
    for (const w of windows)
      for (let i = 0; i < each; i++) {
        seed.push(random(), random(), random(), random());
        win.push(w.z, w.y, w.w / 2, w.h / 2);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((seed.length / 4) * 3), 3));
    g.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 4));
    g.setAttribute("aWin", new THREE.Float32BufferAttribute(win, 4));
    const points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uTime: shared.uTime, uScale: { value: 1 }, uSun: { value: new THREE.Vector3().fromArray(sun) }, uFrom: { value: windows[0].x }, uColor: indoor.uSunColor },
        vertexShader: `
          attribute vec4 aSeed; attribute vec4 aWin; varying float vOn; uniform float uTime, uScale, uFrom; uniform vec3 uSun;
          void main() {
            vec2 drift = vec2(sin(uTime * 0.13 + aSeed.w * 40.0), sin(uTime * 0.17 + aSeed.z * 40.0)) * 0.09;
            vec2 q = aWin.xy + (fract(aSeed.xy + uTime * vec2(0.004, -0.006) * (aSeed.w - 0.3)) * 1.9 - 0.95) * aWin.zw + drift;
            float s = aSeed.z * (aWin.y + aWin.w) / uSun.y;
            vec3 p = vec3(uFrom, q.y, q.x) - uSun * s;
            vec4 v = viewMatrix * vec4(p, 1.0);
            // each one catches the light only now and then
            vOn = smoothstep(0.05, 0.4, p.y) * smoothstep(1.2, 2.6, -v.z) * (0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * (0.5 + aSeed.w) + aSeed.x * 50.0), 3.0));
            gl_Position = projectionMatrix * v;
            gl_PointSize = clamp((0.012 + aSeed.w * 0.014) * uScale / -v.z, 1.0, 9.0);
          }`,
        fragmentShader: `
          varying float vOn; uniform vec3 uColor;
          void main() {
            gl_FragColor = vec4(uColor * vOn * pow(max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0), 1.5) * 0.9, 1.0);
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    points.frustumCulled = false;
    points.renderOrder = 5;
    return points;
  }

  /** `tall` is the height of the picture in pixels. */
  update(camera: THREE.PerspectiveCamera, tall: number) {
    const { sun } = this.plan, p = camera.position;
    this.motes.material.uniforms.uScale.value = tall / (2 * Math.tan((camera.fov * Math.PI) / 360));
    for (const { out, within, w } of this.shafts) {
      const s = (w.x - p.x) / sun[0], z = p.z + sun[2] * s, y = p.y + sun[1] * s, room = 0.15;
      const inside = Math.abs(z - w.z) < w.w / 2 + room && Math.abs(y - w.y) < w.h / 2 + room;
      out.visible = !inside;
      within.visible = inside;
    }
  }
}

function beamMaterial(w: RoomPlan["windows"][number], sun: number[], long: number, within: boolean, fine: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime,
      uNoise: shared.uNoise,
      uSun: { value: new THREE.Vector3().fromArray(sun) },
      uAt: { value: new THREE.Vector4(w.z, w.y, w.w / 2, w.h / 2) },
      uFrom: { value: w.x },
      uLong: { value: long },
      uColor: indoor.uBeam,
    },
    vertexShader: "varying vec3 vWorld; void main() { vWorld = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      varying vec3 vWorld; uniform float uTime, uFrom, uLong; uniform vec3 uSun, uColor; uniform vec4 uAt;
      ${NOISE}
      vec2 span(float a, float b, float lo, float hi, vec2 t) {
        b = abs(b) < 1e-5 ? 1e-5 : b;
        float x = (lo - a) / b, y = (hi - a) / b;
        return vec2(max(t.x, min(x, y)), min(t.y, max(x, y)));
      }
      void main() {
        // slide everything back along the light, and the beam becomes a box as big as the window
        vec3 o = cameraPosition, d = normalize(vWorld - cameraPosition);
        float s0 = (uFrom - o.x) / uSun.x, s1 = -d.x / uSun.x;
        vec2 q0 = o.zy + uSun.zy * s0 - uAt.xy, q1 = d.zy + uSun.zy * s1;
        vec2 t = span(s0, s1, 0.0, uLong, vec2(0.0, 60.0));
        t = span(q0.x, q1.x, -uAt.z, uAt.z, t);
        t = span(q0.y, q1.y, -uAt.w, uAt.w, t);
        t = span(o.y, d.y, 0.0, 9.0, t);
        float thick = max(t.y - t.x, 0.0), mid = (t.x + t.y) * 0.5, s = s0 + s1 * mid;
        vec2 q = q0 + q1 * mid;
        float streak = 0.55 + 0.9 * vn(vec3(q * 2.6, uTime * 0.09)) * (0.6 + 0.8 * vn(vec3(q * 9.0, 4.0 + uTime * 0.05)));
        float bars = max(smoothstep(0.12, 0.02, abs(q.x)), smoothstep(0.12, 0.02, abs(q.y - uAt.w * 0.32)));
        vec2 rim = smoothstep(vec2(0.0), vec2(0.5, 0.35), uAt.zw - abs(q));
        float haze = rim.x * rim.y * (1.0 - exp(-thick * 0.9)) * streak * (1.0 - bars * 0.35) * exp(-s * 0.16) * 1.35;
        // Standing in one, it's everywhere you look: half of it is plenty.
        haze *= mix(0.45, 1.0, smoothstep(0.0, 1.5, t.x));
        gl_FragColor = vec4(uColor * haze * 4.0, 1.0);
        #include <colorspace_fragment>
        ${fine ? "" : "gl_FragColor.rgb = min(gl_FragColor.rgb, 1.0) * 0.3;"}
      }`,
    transparent: true,
    depthWrite: false,
    depthTest: !within,
    side: within ? THREE.BackSide : THREE.FrontSide,
    toneMapped: false,
    ...(fine ? { blending: THREE.AdditiveBlending } : SCREEN),
  });
}

// ---------------------------------------------------------------- the polished floor

/** Draws the hall once more from under the floor, small and soft, for the floor to reflect. */
export class Mirror {
  private target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private camera = new THREE.PerspectiveCamera();
  private plane = new THREE.Plane();
  private clip = new THREE.Vector4();
  private corner = new THREE.Vector4();
  private under = new THREE.Vector3();
  private aim = new THREE.Vector3();
  /** Rugs lie on the floor; anything lower than this would only show its underside. */
  private static LOW = 0.058;

  resize(w: number, h: number) {
    this.target.setSize(Math.max(2, Math.round(w / 2.5)), Math.max(2, Math.round(h / 2.5)));
    indoor.uScreen.value.set(w, h);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, from: THREE.PerspectiveCamera, hidden: THREE.Object3D[]) {
    const { camera, clip, corner, plane, under, aim } = this;
    camera.position.copy(from.position).setY(-from.position.y);
    from.getWorldDirection(aim);
    camera.up.set(0, 1, 0).applyQuaternion(from.quaternion);
    camera.up.y *= -1;
    camera.lookAt(under.copy(camera.position).add(aim.setY(-aim.y)));
    camera.updateMatrixWorld();
    camera.projectionMatrix.copy(from.projectionMatrix);
    // Bends the near edge of the view onto the floor, so nothing below it gets in the way.
    plane.setComponents(0, 1, 0, -Mirror.LOW).applyMatrix4(camera.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = camera.projectionMatrix.elements;
    corner.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    clip.multiplyScalar(2 / clip.dot(corner));
    [p[2], p[6], p[10], p[14]] = [clip.x, clip.y, clip.z + 1, clip.w];

    const shown = hidden.filter((o) => o.visible);
    shown.forEach((o) => (o.visible = false));
    indoor.uMirror.value = null;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    indoor.uMirror.value = this.target.texture;
    shown.forEach((o) => (o.visible = true));
  }
  dispose() {
    this.target.dispose();
  }
}
