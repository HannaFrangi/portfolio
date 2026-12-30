import * as THREE from "three";
import { RAIL_LAT, ROAD_LAT, type V3 } from "@/lib/planet/ground";
import { hourOf, sunOver } from "@/lib/planet/sun";

/**
 * Light for a planet you can see all of. The usual lamps don't know that a wall on the far side is
 * in the dark, so every material here also asks which side of the planet it's standing on: full sun,
 * an orange dusk, or night with its own windows and street lamps lit.
 */
export const shared = {
  uSun: { value: new THREE.Vector3(0.5, 0.6, 0.6).normalize() },
  uTime: { value: 0 },
  /** Where the visitor's robot is. It carries a lantern, and the grass bends round it. */
  uWalker: { value: new THREE.Vector3(0, 9, 0) },
  uNoise: { value: noiseTable() },
};

/** Puts the sun where the visitor's own clock says it is, for someone standing at `d`. */
export const turnSun = (d: V3) => shared.uSun.value.set(...sunOver(d, hourOf(new Date())));

const HASH = "float h31(vec3 p) { p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.13)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }";
/** Random numbers in a block of 32 a side, for the shaders to blend between: one look-up instead of eight sums. */
function noiseTable() {
  const n = 32, data = new Uint8Array(n ** 3), part = (x: number) => x - Math.floor(x);
  // From -16 to 15 on each axis, wrapped: the same numbers HASH gives.
  const at = (i: number, add: number) => part((i < n / 2 ? i : i - n) * 0.3183099 + add) * 17;
  for (let z = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const a = at(x, 0.11), b = at(y, 0.17), c = at(z, 0.13);
        data[x + n * (y + n * z)] = Math.round(part(a * b * c * (a + b + c)) * 255);
      }
  const table = new THREE.Data3DTexture(data, n, n, n);
  table.format = THREE.RedFormat;
  table.minFilter = table.magFilter = THREE.LinearFilter;
  table.wrapS = table.wrapT = table.wrapR = THREE.RepeatWrapping;
  table.needsUpdate = true;
  return table;
}

export const lin = (hex: string, k = 1) => {
  const c = new THREE.Color(hex);
  return `vec3(${[c.r, c.g, c.b].map((v) => (v * k).toFixed(4)).join(",")})`;
};

const VERTEX_PARS = "varying vec3 vWorld;\nuniform float uTime;\nuniform vec3 uWalker;\n";
const VERTEX_END = `
  vec4 wPlanet = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wPlanet = instanceMatrix * wPlanet;
  #endif
  vWorld = (modelMatrix * wPlanet).xyz;
`;
const FRAGMENT_PARS = "varying vec3 vWorld;\nuniform vec3 uSun;\nuniform float uTime;\nuniform vec3 uWalker;\n";
const FRAGMENT_START = "float pSun = dot(normalize(vWorld), uSun);\n";
const LIGHT_END = `
  float pDay = smoothstep(-0.02, 0.34, pSun), pNight = 1.0 - smoothstep(-0.3, 0.0, pSun);
  reflectedLight.directDiffuse *= smoothstep(-0.1, 0.12, pSun) * mix(vec3(1.35, 0.55, 0.24), vec3(1.0), smoothstep(0.02, 0.42, pSun));
  reflectedLight.indirectDiffuse *= mix(mix(vec3(0.74, 0.56, 0.74), vec3(1.0), pDay), vec3(0.15, 0.24, 0.52), pNight);
  // moonlight, from high up on one side
  vec3 moon = normalize(mat3(viewMatrix) * (normalize(vWorld) + vec3(0.35, 0.3, 0.4)));
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.1, 0.17, 0.36) * pow(max(dot(normal, moon) * 0.6 + 0.4, 0.0), 2.0) * pNight;
  vec3 toLantern = vWorld - uWalker * 1.03;
  float lantern = dot(toLantern, toLantern);
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.62, 0.3) * (0.6 * exp(-lantern * 420.0) + 0.24 * exp(-lantern * 90.0)) * (1.0 - smoothstep(-0.12, 0.16, pSun));
`;
const EMISSIVE_END = "totalEmissiveRadiance *= 1.0 - smoothstep(-0.12, 0.16, pSun);\n";

type Hooks = {
  key: string;
  uniforms?: Record<string, THREE.IUniform>;
  vertexPars?: string;
  /** Runs right after `transformed` exists. */
  vertex?: string;
  fragmentPars?: string;
  start?: string;
  color?: string;
  normal?: string;
  emissive?: string;
};

/** Gives any lit three.js material the planet's day, dusk and night. */
export function planetLit<M extends THREE.MeshLambertMaterial | THREE.MeshPhongMaterial>(material: M, h: Hooks = { key: "plain" }) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, h.uniforms);
    s.vertexShader = (VERTEX_PARS + (h.vertexPars ?? "") + s.vertexShader)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${h.vertex ?? ""}`)
      .replace("#include <project_vertex>", `#include <project_vertex>\n${VERTEX_END}`);
    s.fragmentShader = (FRAGMENT_PARS + (h.fragmentPars ?? "") + s.fragmentShader)
      .replace("void main() {", `void main() {\n${FRAGMENT_START}${h.start ?? ""}`)
      .replace("#include <map_fragment>", `#include <map_fragment>\n${h.color ?? ""}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${h.normal ?? ""}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${EMISSIVE_END}${h.emissive ?? ""}`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${LIGHT_END}`);
  };
  material.customProgramCacheKey = () => `planet-${h.key}`;
  return material;
}

export const NOISE = `
uniform highp sampler3D uNoise;
${HASH}
float vn(vec3 x) { vec3 i = floor(x), f = x - i; return texture(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 32.0).r; }
float fbm(vec3 p) { return vn(p) * 0.55 + vn(p * 2.03) * 0.28 + vn(p * 4.1) * 0.17; }
`;

/** Meadow colours. The blades ask for them too, so they grow out of ground that matches. */
const MEADOW = `
vec3 meadow(float n1, float n2) {
  vec3 g = mix(${lin("#5b8a33")}, ${lin("#83ac44")}, smoothstep(0.34, 0.52, n1));
  g = mix(g, ${lin("#b4c258")}, smoothstep(0.52, 0.72, n1));
  return mix(g, ${lin("#679a3c")}, n2 * 0.45);
}
float aliveAt(float green, float n1, float n2) { return smoothstep(0.4, 0.56, green * 1.12 + (n1 - 0.5) * 0.62 + (n2 - 0.5) * 0.12); }
`;

// ---------------------------------------------------------------- ground

export const CRATERS = 22;
export const SITES = 8;
export const LAMP_COUNT = 12;

/** Rock with craters, and meadow wherever `aGreen` says something lives. */
export function groundMaterial(craters: THREE.Vector4[], sites: THREE.Vector3[], lamps: THREE.Vector3[], fine: boolean) {
  const uniforms = {
    uCrater: { value: craters },
    uSite: { value: sites },
    uLamp: { value: lamps },
  };
  const material = planetLit(new THREE.MeshLambertMaterial({ emissive: "#ffffff", emissiveIntensity: 1 }), {
    key: `ground-${fine}`,
    uniforms,
    vertexPars: "attribute float aGreen;\nattribute float aHeight;\nvarying float vGreen;\nvarying float vHeight;\nvarying vec3 vP;\nvarying vec3 vN;\n",
    vertex: "vGreen = aGreen; vHeight = aHeight; vP = position; vN = normal;",
    fragmentPars: `
      varying float vGreen; varying float vHeight; varying vec3 vP; varying vec3 vN;
      uniform vec4 uCrater[${CRATERS}]; uniform vec3 uSite[${SITES}]; uniform vec3 uLamp[${LAMP_COUNT}];
      vec3 gTilt; float gWarm;
      ${NOISE}${MEADOW}
    `,
    start: "gTilt = vec3(0.0); gWarm = 0.0;",
    color: `
      vec3 p = normalize(vP);
      float n1 = fbm(p * 5.0), n2 = ${fine ? "fbm(p * 31.0)" : "vn(p * 31.0)"};
      float alive = aliveAt(vGreen, n1, n2);
      float edge = alive * (1.0 - alive) * 4.0;

      float n3 = ${fine ? "vn(p * 118.0) * 0.6 + vn(p * 260.0) * 0.4" : "0.5"};

      // desert: warm sand blown into ripples, redder where it lies deep
      vec3 rock = mix(${lin("#e2b67f")}, ${lin("#cf9465")}, smoothstep(0.3, 0.66, n1));
      rock = mix(rock, ${lin("#f1d09a")}, smoothstep(0.45, 0.85, n2) * 0.5);
      float dune = sin(dot(p, vec3(61.0, 34.0, 88.0)) + n1 * 26.0 + n2 * 5.0);
      rock *= (0.9 + n3 * 0.2) * (0.97 + 0.07 * dune * dune * dune);
      float dead = 1.0 - alive;
      for (int i = 0; i < ${CRATERS}; i++) {
        vec3 q = p - uCrater[i].xyz; float d = length(q) / uCrater[i].w;
        if (d > 1.5) continue;
        float bowl = d < 1.0 ? d * 1.1 : 0.0;
        float rim = -2.4 * (d - 1.0) * exp(-(d - 1.0) * (d - 1.0) * 34.0) * 6.0;
        gTilt += q / max(length(q), 1e-4) * (bowl + rim) * 0.62 * dead;
        rock *= mix(1.0, 0.78, smoothstep(1.0, 0.2, d));
      }

      // meadow, with a brighter fringe where it meets the rock
      vec3 grass = meadow(n1, n2) * (0.86 + n3 * 0.28);
      vec3 col = mix(rock, grass, alive);
      col = mix(col, ${lin("#c6d873")}, edge * 0.55);

      // beach and lake bed, snow up high once there's weather
      col = mix(col, mix(${lin("#9a8a7c")}, ${lin("#e2cf9f")}, smoothstep(0.1, 0.6, vGreen)), smoothstep(-0.004, -0.012, vHeight));
      col = mix(col, ${lin("#7f7a6d")}, smoothstep(0.045, 0.062, vHeight + (n2 - 0.5) * 0.016) * 0.75);
      col = mix(col, ${lin("#f4f3ee")}, smoothstep(0.07, 0.084, vHeight + (n2 - 0.5) * 0.02) * mix(0.35, 1.0, alive));

      // the road, worn into two paler tracks, and the gravel under the railway
      float lat = degrees(asin(clamp(p.z, -1.0, 1.0))) + (n1 - 0.5) * 1.6;
      float off = abs(lat - ${ROAD_LAT.toFixed(1)});
      col = mix(col, ${lin("#b9b683")}, smoothstep(3.0, 2.2, off) * 0.8);
      float road = smoothstep(2.25, 2.0, off + (n3 - 0.5) * ${fine ? "0.5" : "0.0"});
      vec3 dirt = mix(${lin("#d9b98a")}, ${lin("#ecd9b0")}, n2) * (0.9 + n3 * 0.16);
      dirt *= 1.0 + 0.08 * smoothstep(0.55, 0.2, abs(off - 0.95)) - 0.1 * smoothstep(1.3, 2.1, off);
      ${fine ? `
      // pebbles trodden into it
      if (off < 2.6) {
      vec3 cell = p * 92.0, home = floor(cell); float best = 9.0, which = 0.0;
      for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) for (int z = 0; z < 2; z++) {
        vec3 c = home + floor(fract(cell) + 0.5) - vec3(x, y, z), at = c + 0.25 + 0.5 * vec3(h31(c), h31(c + 7.0), h31(c + 13.0));
        float far = distance(cell, at) / (0.16 + 0.2 * h31(c + 3.0));
        if (h31(c + 19.0) > 0.42 && far < best) { best = far; which = h31(c + 5.0); }
      }
      float pebble = smoothstep(1.0, 0.8, best);
      dirt = mix(dirt * (1.0 - 0.12 * smoothstep(1.35, 1.0, best)), mix(${lin("#b8a084")}, ${lin("#efe0c2")}, which) * (1.06 - best * 0.16), pebble * 0.85);
      }` : ""}
      col = mix(col, dirt, road);
      col = mix(col, ${lin("#cdbf97")}, smoothstep(1.9, 1.2, abs(lat - ${RAIL_LAT.toFixed(1)})) * 0.45);

      // round the buildings: soft shade by day, their light on the grass by night
      for (int i = 0; i < ${SITES}; i++) {
        float d = length(p - uSite[i]);
        col *= smoothstep(0.15, 0.24, d) * 0.35 + 0.65;
        gWarm += 0.8 * exp(-d * d * 38.0) * smoothstep(0.14, 0.21, d);
      }
      for (int i = 0; i < ${LAMP_COUNT}; i++) {
        vec3 q = p - uLamp[i];
        gWarm += 1.15 * exp(-dot(q, q) * 330.0) + 0.16 * exp(-dot(q, q) * 60.0);
      }
      diffuseColor.rgb = col;
    `,
    normal: `
      gTilt += (vec3(vn(p * 40.0 + 9.1), vn(p * 40.0 + 21.7), vn(p * 40.0 + 33.3)) - 0.5) * mix(0.42, 0.16, alive);
      ${fine ? "gTilt += (vec3(vn(p * 130.0 + 9.1), vn(p * 130.0 + 21.7), vn(p * 130.0 + 33.3)) - 0.5) * mix(0.3, 0.16, alive);" : ""}
      normal = normalize(mat3(viewMatrix) * normalize(vN + gTilt - p * dot(gTilt, p)));
    `,
    emissive: `
      totalEmissiveRadiance = ${lin("#ffa24a")} * gWarm * diffuseColor.rgb * 1.6 * (1.0 - smoothstep(-0.12, 0.16, pSun));
    `,
  });
  return { material, uniforms };
}

// ---------------------------------------------------------------- buildings

/** The painted models, with their baked lamplight for the dark side. */
export const paintMaterial = (map: THREE.Texture, nightMap: THREE.Texture) =>
  planetLit(new THREE.MeshLambertMaterial({ map, emissive: "#ffffff", emissiveMap: nightMap, emissiveIntensity: 1.25 }), { key: "paint" });

/** Windows and lamps: glass with some sky in it by day, someone home at night. */
export const paneMaterial = () => planetLit(new THREE.MeshLambertMaterial({ color: "#a9c4bd", emissive: "#ffb95c", emissiveIntensity: 2.7 }), { key: "pane" });

/** A lamp between the camera and the visitor ducks out of the way. */
const DUCK = `
  #ifdef USE_INSTANCING
    vec3 post = instanceMatrix[3].xyz * 1.04, sight = uWalker * 1.03 - cameraPosition;
    float part = clamp(dot(post - cameraPosition, sight) / dot(sight, sight), 0.0, 0.8);
    transformed *= smoothstep(0.035, 0.065, distance(cameraPosition, post)) * smoothstep(0.012, 0.024, distance(cameraPosition + sight * part, post));
  #endif`;
export const postMaterial = () => planetLit(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: "post", vertex: DUCK });
/** Its light goes on and off with the colour of each one. */
export const bulbMaterial = () =>
  planetLit(new THREE.MeshLambertMaterial({ color: "#a9c4bd", emissive: "#ffb95c", emissiveIntensity: 2.7 }), { key: "bulb", vertex: DUCK, emissive: "totalEmissiveRadiance *= vColor.rgb;" });

/** The monorail thins out right in front of the camera, which flies at just its height. */
export const railMaterial = () =>
  planetLit(new THREE.MeshLambertMaterial({ vertexColors: true }), {
    key: "rail",
    start: "if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > smoothstep(0.07, 0.17, distance(vWorld, cameraPosition))) discard;\n",
  });

// ---------------------------------------------------------------- living things

/** Single leaves and petals on their way down. */
export const looseMaterial = () => planetLit(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), { key: "loose", normal: "normal = normalize(mat3(viewMatrix) * normalize(vWorld));" });

/**
 * Leaves painted in their vertices. Each blade is lit as part of the whole crown, whichever way it lies,
 * and lets the sun through when it's behind.
 */
export function leafMaterial(sway: boolean) {
  return planetLit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), {
    key: `leaf-${sway}`,
    vertex: `
      #ifdef USE_INSTANCING
        vec3 foot = instanceMatrix[3].xyz;
        ${sway ? `
        float phase = foot.x * 9.0 + foot.z * 7.0, high = transformed.y * transformed.y;
        transformed.xz += vec2(sin(uTime * 1.3 + phase), cos(uTime * 1.05 + phase)) * high * 0.03;
        transformed += sin(uTime * vec3(3.1, 2.7, 3.7) + position.yzx * 34.0 + phase) * 0.006 * smoothstep(0.08, 0.3, length(position.xz) + position.y * 0.3);` : ""}
        // one that gets between the camera and the visitor steps aside
        vec3 crown = foot * 1.05, line = uWalker * 1.03 - cameraPosition;
        float along = clamp(dot(crown - cameraPosition, line) / dot(line, line), 0.0, 0.6);
        transformed *= smoothstep(0.045, 0.11, distance(cameraPosition, crown)) * smoothstep(0.026, 0.06, distance(cameraPosition + line * along, crown));
      #endif`,
    normal: "normal = normalize(vNormal);",
    emissive: `
      float through = pow(max(dot(normalize(vWorld - cameraPosition), uSun), 0.0), 4.0);
      totalEmissiveRadiance = diffuseColor.rgb * vec3(1.0, 0.92, 0.45) * through * 0.55 * smoothstep(-0.05, 0.25, pSun);`,
  });
}

/** The wild flowers: white in the model takes the drift's own colour. */
export function meadowMaterial() {
  return planetLit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), {
    key: "meadow",
    vertex: `
      float bend = sin(uTime * 1.6 + instanceMatrix[3].x * 60.0) + 0.5 * sin(uTime * 2.9 + instanceMatrix[3].z * 90.0);
      transformed.xz += vec2(0.1, 0.07) * bend * transformed.y * transformed.y;
      transformed *= 1.0 - smoothstep(0.32, 0.52, distance(cameraPosition, instanceMatrix[3].xyz));
      #ifdef USE_INSTANCING_COLOR
        // the stalk and the middle keep their own colour
        if (min(color.r, min(color.g, color.b)) < 0.9) vColor.rgb = color.rgb;
      #endif`,
    normal: "normal = normalize(vNormal);",
  });
}

export function wingMaterial() {
  return planetLit(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: "#ffffff" }), {
    key: "wing",
    vertex: `
      float beat = instanceMatrix[3].x * 91.0 + instanceMatrix[3].z * 77.0;
      float lift = 0.35 + 0.95 * sin(uTime * 19.0 + beat), wide = abs(position.x);
      transformed.x *= cos(lift);
      transformed.y += sin(lift) * wide;
      transformed *= smoothstep(0.04, 0.12, distance(cameraPosition, instanceMatrix[3].xyz));`,
    normal: "normal = normalize(vNormal);",
    emissive: "totalEmissiveRadiance = diffuseColor.rgb * 0.35 * smoothstep(-0.05, 0.2, pSun);",
  });
}

/** Little lights that come and go, each in its own time. */
export function fireflyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uScale: { value: 1 }, uNight: { value: 0 } },
    vertexShader: `
      attribute float aPhase; varying float vOn; uniform float uTime, uScale, uNight;
      void main() {
        vOn = uNight * smoothstep(-0.1, 0.8, sin(uTime * (0.8 + fract(aPhase) * 0.9) + aPhase * 7.0));
        vec4 v = modelViewMatrix * vec4(position, 1.0);
        vOn *= smoothstep(0.02, 0.06, -v.z);
        gl_Position = projectionMatrix * v;
        gl_PointSize = max(2.0, 0.011 * uScale / -v.z);
      }`,
    fragmentShader: `
      varying float vOn;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0, core = smoothstep(0.3, 0.05, d), halo = pow(max(0.0, 1.0 - d), 3.0);
        gl_FragColor = vec4(mix(${lin("#c8e84a")}, ${lin("#fff6b0")}, core) * (core * 3.0 + halo * 0.5) * vOn, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** Tufts of grass. Only the ones near the camera are drawn, and they lean away from the visitor's feet. */
export function grassMaterial() {
  return planetLit(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
    key: "grass",
    vertexPars: `attribute float aGreen; varying vec3 vTint;\n${NOISE}${MEADOW}`,
    vertex: `
      vec3 root = instanceMatrix[3].xyz, p = normalize(root);
      float n1 = fbm(p * 5.0), n2 = vn(p * 31.0);
      float tall = transformed.y;
      vTint = meadow(n1, n2) * mix(0.62, 1.4, tall) * mix(vec3(1.0), vec3(1.12, 1.04, 0.72), tall * tall);
      transformed *= aliveAt(aGreen, n1, n2) * (1.0 - smoothstep(0.55, 0.95, distance(cameraPosition, root))) * (0.65 + n2 * 0.7);
      float gust = sin(uTime * 1.7 + p.x * 21.0 + p.z * 17.0) + 0.5 * sin(uTime * 3.1 + p.y * 43.0);
      transformed.xz += vec2(0.13, 0.09) * gust * tall * tall;
      vec3 away = root - uWalker;
      float near = 1.0 - smoothstep(0.008, 0.026, length(away));
      transformed.xz += normalize((transpose(mat3(instanceMatrix)) * away).xz + 1e-5) * near * tall * 1.1;
      transformed.y *= 1.0 - near * 0.55;
    `,
    fragmentPars: "varying vec3 vTint;\n",
    color: "diffuseColor.rgb = vTint;",
    normal: "normal = normalize(vNormal);",
    emissive: `
      float through = pow(max(dot(normalize(vWorld - cameraPosition), uSun), 0.0), 3.0);
      totalEmissiveRadiance = vTint * vec3(1.0, 0.95, 0.4) * through * 0.45 * smoothstep(-0.05, 0.25, pSun);`,
  });
}

/** Flowers open where the visitor has walked. */
export function flowerMaterial() {
  return planetLit(new THREE.MeshLambertMaterial({ vertexColors: true }), {
    key: "flower",
    vertexPars: "attribute float aBorn; attribute vec3 aPetal; varying vec3 vPetal;\n",
    vertex: `
      float age = clamp((uTime - aBorn) / 0.9, 0.0, 1.0);
      float left = age - 1.0, grown = age <= 0.0 ? 0.0 : 1.0 + (2.2 * left + 1.2) * left * left;
      vPetal = aPetal;
      transformed.xz += vec2(sin(uTime * 1.6 + aBorn * 7.0), cos(uTime * 1.3 + aBorn * 5.0)) * 0.08 * transformed.y;
      transformed *= max(grown, 0.0001) * (1.0 - smoothstep(0.8, 1.2, distance(cameraPosition, instanceMatrix[3].xyz)));
    `,
    fragmentPars: "varying vec3 vPetal;\n",
    // White in the model means "petal"; anything else keeps its own colour.
    color: "diffuseColor.rgb = mix(vColor.rgb, vPetal, step(0.98, min(vColor.r, min(vColor.g, vColor.b))));",
  });
}

/** The lake: the sky on its surface, the bed showing through where it's shallow, and foam along the shore. */
export function waterMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    vertexShader: "attribute float aDepth; varying float vDepth; varying vec3 vWorld; void main() { vDepth = aDepth; vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }",
    fragmentShader: `
      uniform vec3 uSun; uniform float uTime; varying float vDepth; varying vec3 vWorld;
      ${NOISE}${AIR}
      void main() {
        vec3 up = normalize(vWorld), dir = normalize(vWorld - cameraPosition), q = vWorld * 38.0;
        float s = dot(up, uSun), far = distance(cameraPosition, vWorld), calm = 1.0 - smoothstep(0.4, 2.0, far);
        vec3 wave = vec3(vn(q + uTime * 0.5), vn(q + 17.0 - uTime * 0.42), vn(q + 41.0 + uTime * 0.36)) - 0.5;
        wave += 0.7 * (vec3(vn(q * 2.7 - uTime * 0.8), vn(q * 2.7 + 7.0 + uTime * 0.7), vn(q * 2.7 + 23.0 - uTime * 0.6)) - 0.5);
        vec3 n = normalize(up + wave * 0.13 * calm), back = reflect(dir, n);
        float face = max(dot(-dir, n), 0.0), mirror = 0.04 + 0.96 * pow(max(1.0 - face, 0.0), 5.0);
        float light = mix(0.1, 1.0, smoothstep(-0.22, 0.26, s)), deep = smoothstep(0.0, 0.03, vDepth);
        vec3 col = mix(${lin("#5fd0bd")}, ${lin("#14708f")}, deep) * light;
        col = mix(col, airAt(dot(back, up), pow(max(dot(back, uSun), 0.0), 1.5), s), clamp(mirror + 0.08, 0.0, 1.0));
        col += mix(${lin("#ff9a4d")}, ${lin("#fff3d6")}, smoothstep(0.0, 0.4, s)) * pow(max(dot(back, uSun), 0.0), 420.0) * 5.0 * smoothstep(-0.1, 0.06, s);
        // two lines of foam that wash in and out
        float ripple = vn(q * 1.6) * 0.0022, wash = 0.0011 * sin(uTime * 0.9 + vn(q * 0.3) * 6.0);
        float foam = smoothstep(0.0022, 0.0006, vDepth - ripple - wash) + 0.5 * smoothstep(0.0009, 0.0, abs(vDepth - 0.0052 - ripple - wash * 1.6));
        col = mix(col, vec3(0.96, 1.0, 0.98) * light, clamp(foam, 0.0, 1.0) * 0.85);
        gl_FragColor = vec4(col, clamp(mix(0.62, 0.96, deep) + mirror + foam, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// ---------------------------------------------------------------- sky

/** Air: thin and dusty over dead rock, blue and thick once things grow. */
export function airMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uLife: { value: 1 }, uInside: { value: 0 } },
    vertexShader: "varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `
      uniform vec3 uSun; uniform float uLife; uniform float uInside; varying vec3 vWorld;
      void main() {
        vec3 dir = normalize(vWorld - cameraPosition);
        float b = length(cross(dir, cameraPosition));
        vec3 near = cameraPosition - dir * dot(dir, cameraPosition);
        float a = b > 1.0 ? exp(-(b - 1.0) * mix(26.0, 13.0, uLife)) * smoothstep(1.22, 1.1, b) : pow(b, 14.0);
        float s = dot(normalize(near), uSun);
        vec3 day = mix(${lin("#d8a47e")}, ${lin("#8fd0e8")}, uLife);
        vec3 col = mix(${lin("#ff8a4a")}, day, smoothstep(-0.05, 0.5, s));
        gl_FragColor = vec4(col, a * smoothstep(-0.42, 0.45, s) * mix(0.26, 0.42, uLife) * (1.0 - uInside));
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** The colour of the air in a direction: `el` is the height over the horizon, `near` how close to the sun, `s` the hour. */
export const AIR = `
vec3 airAt(float el, float near, float s) {
  float up = clamp(el, 0.0, 1.3), low = exp(-up * 3.4);
  vec3 day = mix(mix(${lin("#2a86cf")}, ${lin("#8ed6f0")}, exp(-up * 1.5)), ${lin("#fff0d2")}, pow(low, 2.2) * 0.9);
  vec3 dusk = mix(${lin("#3b4a96")}, ${lin("#b8629f")}, smoothstep(0.75, 0.22, up));
  dusk = mix(dusk, ${lin("#ff8757")}, smoothstep(0.38, 0.08, up) * (0.45 + 0.55 * near));
  dusk = mix(dusk, ${lin("#ffcf7d")}, smoothstep(0.16, -0.02, up) * (0.25 + 0.75 * near));
  vec3 night = mix(${lin("#0a1430")}, ${lin("#27437a")}, pow(low, 1.3));
  float d = smoothstep(0.0, 0.36, s), n = 1.0 - smoothstep(-0.4, -0.08, s);
  return mix(mix(dusk, day, d), night, n);
}
`;

/**
 * The sky from the ground: blue-green and cream by day, orange low down at dusk, stars at night.
 * Thin cloud drifts high up, and after dark there's a little green light in it.
 */
export function skyMaterial(low: boolean) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    uniforms: { ...shared, uInside: { value: 0 } },
    vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); }",
    fragmentShader: `
      uniform vec3 uSun; uniform float uInside; uniform float uTime; varying vec3 vDir;
      ${NOISE}${AIR}
      // where this line of sight meets a shell of radius r around the planet
      vec3 shell(vec3 dir, float r) { float b = dot(cameraPosition, dir); return cameraPosition + dir * (-b + sqrt(max(b * b - dot(cameraPosition, cameraPosition) + r * r, 0.0))); }
      void main() {
        vec3 dir = normalize(vDir), up = normalize(cameraPosition);
        float s = dot(up, uSun), rise = dot(dir, up), el = rise + sqrt(max(0.0, 1.0 - 1.0 / dot(cameraPosition, cameraPosition))), near = max(dot(dir, uSun), 0.0);
        float day = smoothstep(-0.04, 0.32, s), night = 1.0 - smoothstep(-0.4, -0.08, s), dusk = (1.0 - day) * (1.0 - night);
        float low = exp(-max(el, 0.0) * 2.1);
        vec3 col = airAt(el, pow(near, 1.5), s);
        // How much of the stars it hides.
        float a = mix(mix(mix(0.86, 1.0, low), 0.99, day), mix(0.5, 0.92, low), night);
        ${low ? "" : `
        // thin cloud, combed out sideways; it covers the whole sky, so it has to be cheap
        vec3 p = shell(dir, 2.1);
        float comb = 0.5 + 0.25 * (sin(p.x * 4.1 + p.z * 9.0 + uTime * 0.01) + sin(p.y * 3.7 - p.z * 7.0));
        vec3 strand = vec3(p.xy * 3.4, p.z * 9.0) + comb * 1.7 + vec3(0.0, uTime * 0.004, 3.0);
        float wisp = smoothstep(0.46, 0.8, vn(strand) * 0.62 + vn(strand * 2.7) * 0.38) * smoothstep(-0.22, 0.05, rise);
        vec3 lit = mix(${lin("#33476a")}, mix(${lin("#ffab86")}, ${lin("#ffffff")}, day), 1.0 - night);
        col = mix(col, lit, wisp * mix(0.35, 0.72, day));
        a = max(a, wisp * mix(0.3, 0.72, day));`}
        // the northern lights: hanging curtains, only when it's properly dark
        float dark = 1.0 - smoothstep(-0.32, -0.04, s);
        if (dark > 0.0) {
          vec3 q = shell(dir, 1.75);
          float fold = ${low ? "vn" : "fbm"}(q * 1.5 + vec3(0.0, 0.0, uTime * 0.02)), curtain = abs(fract(q.z * 1.15 + fold * 1.5 + 0.2) - 0.5) * 2.0;
          float band = pow(curtain, 4.0) * smoothstep(0.22, 0.46, vn(q * 1.3 + 4.0 + uTime * 0.012));
          ${low ? "" : "band *= 0.65 + 0.35 * vn(vec3(q.xy * 26.0, uTime * 0.25));"}
          band *= smoothstep(-0.27, -0.06, rise) * smoothstep(0.6, 0.12, rise) * dark;
          vec3 glow = mix(${lin("#3fd6a0")}, ${lin("#7d8fe0")}, smoothstep(-0.12, 0.3, rise));
          col = mix(col, glow, clamp(band * 0.8, 0.0, 1.0));
          a = max(a, band * 0.8);
        }
        // the sun itself
        vec3 sun = mix(${lin("#ff9a4d")}, ${lin("#fff3d6")}, smoothstep(0.0, 0.4, s));
        float disc = smoothstep(0.9986, 0.9991, dot(dir, uSun)), glow = pow(near, 90.0) * 0.6 + pow(near, 10.0) * 0.2;
        col = mix(col, sun, clamp(glow, 0.0, 1.0)) + sun * disc * 5.0;
        gl_FragColor = vec4(col, clamp(max(a, glow * 0.8) * uInside + disc, 0.0, 1.0));
        #include <colorspace_fragment>
      }`,
  });
}

// ---------------------------------------------------------------- things in the sky

/** White on top, blue-grey underneath, whichever way up the planet has it. The creases come from Blender. */
export function cloudMaterial() {
  return planetLit(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: "#ffffff" }), {
    key: "cloud",
    vertexPars: "varying float vTop;\n",
    vertex: "vTop = normal.y;",
    fragmentPars: "varying float vTop;\n",
    // Up there the sun sets later than on the ground, and they take most of their light from the sky you're under.
    start: "pSun = mix(pSun, dot(normalize(uWalker), uSun), 0.6) + 0.16;",
    color: `
      float under = smoothstep(0.35, -0.6, vTop), awake = smoothstep(-0.2, 0.16, pSun);
      diffuseColor.rgb = mix(diffuseColor.rgb, ${lin("#c9dbe6")}, under) * mix(0.2, 1.0, awake);`,
    // Light finds its way through a cloud, so its shaded side never goes muddy.
    emissive: `
      vec3 dim = ${lin("#46536f", 0.6)} * (1.25 - 0.85 * under);
      vec3 ember = mix(${lin("#ffb489", 0.62)}, ${lin("#c9788c", 0.6)}, under);
      totalEmissiveRadiance = vColor.rgb * mix(dim, mix(ember, mix(vec3(0.82, 0.84, 0.87), vec3(0.36, 0.45, 0.6), under), smoothstep(0.12, 0.5, pSun)), awake);
      // From space it's their bright tops you see, which need no help.
      totalEmissiveRadiance *= 1.0 - 0.66 * smoothstep(1.4, 2.8, length(cameraPosition));`,
  });
}

/** Painted in its vertices, and lit enough by its own lamps to be seen in the dark. */
export const nightlightMaterial = () =>
  planetLit(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: "#ffffff" }), {
    key: "nightlight",
    emissive: "totalEmissiveRadiance = diffuseColor.rgb * mix(vec3(0.42, 0.62, 0.55), vec3(0.1), smoothstep(-0.12, 0.2, pSun));",
  });

/** A column of green light with rings rising in it, or the pool it makes on the ground. */
export function beamMaterial(pool: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv; varying vec3 vOut, vEye;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vUv = ${pool ? "position.xz" : "uv"};
        vOut = normalize(mat3(modelMatrix) * vec3(position.x, 0.0, position.z));
        vEye = cameraPosition - w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform float uTime; varying vec2 vUv; varying vec3 vOut, vEye;
      void main() {
        ${pool ? `
        float r = length(vUv), a = smoothstep(1.0, 0.55, r) * 0.5 + smoothstep(0.1, 0.0, abs(r - 0.8)) * 0.35;` : `
        // thickest through the middle, gone at the edges
        float a = pow(abs(dot(normalize(vEye), vOut)), 1.6) * 0.34;
        a *= 0.75 + 0.55 * smoothstep(0.25, 0.0, abs(fract(vUv.y * 5.0 - uTime * 0.7) - 0.5));
        a *= smoothstep(0.0, 0.04, vUv.y) * (0.55 + 0.7 * vUv.y);`}
        gl_FragColor = vec4(${lin("#7dffc6")}, a);
        #include <colorspace_fragment>
      }`,
  });
}

/** Anything painted in its vertices. */
export const paintedMaterial = () => planetLit(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: "painted" });

export function birdMaterial() {
  return planetLit(new THREE.MeshLambertMaterial({ vertexColors: true }), {
    key: "bird",
    // Each one flaps to its own time, and glides now and then.
    vertex: `
      float beat = instanceMatrix[3].x * 41.0 + instanceMatrix[3].y * 57.0 + instanceMatrix[3].z * 35.0;
      transformed.y += max(abs(position.x) - 0.06, 0.0) * (0.12 + sin(uTime * 8.5 + beat) * 0.55 * smoothstep(-0.5, 0.3, sin(uTime * 0.7 + beat * 0.4)));`,
  });
}

/** Striped cloth that glows from the burner once it's dark. The basket doesn't. */
export function balloonMaterial() {
  return planetLit(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: "#ffffff" }), {
    key: "balloon",
    vertexPars: "varying float vGlow;\n",
    vertex: "vGlow = smoothstep(-0.7, -0.58, position.y) * (0.6 + 0.6 * smoothstep(0.4, -0.6, position.y));",
    fragmentPars: "varying float vGlow;\n",
    emissive: "totalEmissiveRadiance = diffuseColor.rgb * mix(vec3(1.0, 0.72, 0.42) * vGlow * (1.0 + 0.14 * sin(uTime * 5.0) * sin(uTime * 2.3)), vec3(0.14), smoothstep(-0.12, 0.16, pSun));",
  });
}

const HAZE = `
  float dayAt = smoothstep(-0.16, 0.26, dot(normalize(cameraPosition), uSun));
  // paler by day, and lost in the haze low down
  float clear = smoothstep(-0.34, -0.12, dot(normalize(vWorld - cameraPosition), normalize(cameraPosition)));
`;

/** A moon or a neighbouring planet: far too far away to care which side of ours is lit. */
export function bodyMaterial(light: string, shade: string, banded: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uInside: { value: 0 } },
    transparent: true,
    vertexShader: "varying vec3 vWorld; varying vec3 vN; varying vec3 vP; void main() { vP = normalize(position); vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `
      uniform vec3 uSun; uniform float uInside; varying vec3 vWorld; varying vec3 vN; varying vec3 vP;
      ${NOISE}
      void main() {
        ${HAZE}
        ${banded ? `
        float mark = smoothstep(0.35, 0.65, fbm(vec3(vP.xy * 1.6, vP.z * 6.5))) * 0.75;` : `
        // seas, and round craters with a bright lip
        float mark = smoothstep(0.42, 0.62, fbm(vP * 2.1 + 3.0)) * 0.6;
        for (int i = 0; i < 9; i++) {
          float f = float(i), z = 1.0 - (f + 0.5) / 4.5, r = sqrt(1.0 - z * z);
          float size = 0.12 + 0.2 * fract(f * 0.618), k = distance(vP, vec3(cos(f * 2.4) * r, sin(f * 2.4) * r, z)) / size;
          mark += (1.0 - smoothstep(0.7, 0.95, k)) * 0.4 - smoothstep(0.8, 0.98, k) * (1.0 - smoothstep(1.0, 1.25, k)) * 0.35;
        }`}
        vec3 col = mix(${lin(light)}, ${lin(shade)}, clamp(mark, 0.0, 1.0));
        // Lit from the sun's side, with enough of the rest showing to read as a ball.
        float sun = smoothstep(-0.55, 0.5, dot(vN, normalize(uSun + 0.35 * normalize(cameraPosition - vWorld))));
        col *= mix(0.2 + 1.05 * sun, 0.8 + 0.35 * sun, dayAt);
        float a = mix(1.0, 0.5 + 0.18 * sun, dayAt);
        gl_FragColor = vec4(col, a * clear * uInside);
        #include <colorspace_fragment>
      }`,
  });
}

export function ringMaterial(color: string, shade: string, inner: number, outer: number) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uInside: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: "varying vec3 vWorld; varying vec2 vP; void main() { vP = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `
      uniform vec3 uSun; uniform float uInside; varying vec3 vWorld; varying vec2 vP;
      ${NOISE}
      void main() {
        ${HAZE}
        float k = (length(vP) - ${inner.toFixed(3)}) / ${(outer - inner).toFixed(3)};
        float grooves = 0.45 + 0.55 * vn(vec3(k * 11.0, 0.5, 0.5)), gap = smoothstep(0.03, 0.06, abs(k - 0.62));
        float a = grooves * gap * smoothstep(0.0, 0.05, k) * smoothstep(1.0, 0.9, k);
        gl_FragColor = vec4(mix(mix(${lin(color)}, vec3(1.0, 0.95, 0.84), 0.45), ${lin(shade)}, dayAt * 0.8), a * 0.8 * clear * uInside);
        #include <colorspace_fragment>
      }`,
  });
}

/** A falling star: bright at the head, thinning out behind. */
export function streakMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uAlpha: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform float uAlpha; varying vec2 vUv;
      void main() {
        float w = 1.0 - abs(vUv.y - 0.5) * 2.0, a = pow(max(vUv.x, 0.0), 2.5) * pow(max(w, 0.0), 1.5) * smoothstep(1.0, 0.985, vUv.x);
        gl_FragColor = vec4(1.0, 0.95, 0.86, a * uAlpha);
        #include <colorspace_fragment>
      }`,
  });
}

export function spaceMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: "varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      varying vec3 vP;
      ${NOISE}
      void main() {
        float side = dot(vP, normalize(vec3(0.35, 0.8, -0.45))) * 2.6, band = exp(-side * side);
        float cloud = fbm(vP * 3.2 + fbm(vP * 2.1) * 1.4);
        vec3 col = ${lin("#0a0d14")};
        col = mix(col, ${lin("#1b2b33")}, band * smoothstep(0.35, 0.8, cloud));
        col = mix(col, ${lin("#4a2c22")}, band * smoothstep(0.58, 0.9, cloud) * 0.6);
        // a pinch of noise, so the dark never bands
        col += (h31(vP * 913.0) - 0.5) * 0.004;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Round points whose size, colour and fade come from the CPU. */
export function dotMaterial(additive: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1 } },
    vertexShader: `
      attribute vec4 aColor; attribute float aSize; varying vec4 vColor; uniform float uScale;
      void main() { vColor = aColor; vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = aSize * uScale / -v.z; vColor.a *= smoothstep(0.035, 0.1, -v.z); }`,
    fragmentShader: `
      varying vec4 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = ${additive ? "pow(max(0.0, 1.0 - d), 2.0)" : "smoothstep(1.0, 0.55, d)"};
        if (a * vColor.a < 0.004) discard;
        gl_FragColor = vec4(vColor.rgb, a * vColor.a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}
