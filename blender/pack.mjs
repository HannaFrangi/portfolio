// Second half of `npm run models`: shrinks blender/out into what the site ships.
// GLBs get meshopt compression and GPU instancing (one draw call for all the trees); the light
// bakes become WebP, most of them with a half-size copy for phones.
import { execFile } from "node:child_process";
import { mkdir, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";

const run = promisify(execFile);
/** `node blender/pack.mjs room-` does only the files whose names start like that. */
const only = process.argv[2] ?? "";
const here = path.dirname(fileURLToPath(import.meta.url));
const from = path.join(here, "out");
const to = path.join(here, "../public/models");
await mkdir(to, { recursive: true });

// Thins out bevels too small to see. Any stronger and thin parts of the close-ups start to tear.
const FINE = ["0.4", "0.0015"];
// Drawn a few pixels tall and by the dozen, so these can lose far more.
const CROWD = ["0.09", "0.03"];

// Smooth all over and never close, but their outlines show against the sky.
const SKY = ["0.75", "0.002"];

const ROOMS = ["robostars", "thebooker", "sms", "homeroots", "reevu", "about"];

const models = [
  ["world", "world", FINE],
  ["clouds", "clouds", FINE],
  ["robot", "robot", FINE],
  ["devices", "devices", FINE],
  ["sky", "sky", SKY],
  ["egg", "egg", SKY],
  ["garden", "garden", null], // leaves are single triangles already
  ["robot", "robot-lite", CROWD],
  ...ROOMS.map((r) => [`room-${r}`, `room-${r}`, FINE]),
].filter(([, out]) => out.startsWith(only)).map(([src, out, thin]) =>
  run("npx", [
    "-y", "@gltf-transform/cli@4", "optimize",
    path.join(from, `${src}.glb`), path.join(to, `${out}.glb`),
    "--compress", "meshopt", "--texture-compress", "false",
    // The scenes look parts up by name and move them, so nothing may be merged away. UVs stay
    // too: the textures are put on in three.js, so they look unused from here.
    "--flatten", "false", "--join", "false", "--palette", "false", "--prune", "false",
    "--instance", "true",
    ...(thin ? ["--simplify", "true", "--simplify-ratio", thin[0], "--simplify-error", thin[1], "--simplify-lock-border", "false"] : ["--simplify", "false"]),
  ]),
);

const webp = async (src, out, size, quality) =>
  out.startsWith(only) &&
  sharp(path.join(from, `${src}.png`)).resize(size, size).webp({ quality, effort: 6 }).toFile(path.join(to, `${out}.webp`));
const bakes = [
  webp("world-props", "world-props", 2048, 82),
  webp("world-props", "world-props-sm", 1024, 80),
  webp("world-ground", "world-ground", 2048, 80),
  webp("world-ground", "world-ground-sm", 1024, 78),
  webp("world-props-night", "world-props-night", 1024, 80),
  webp("world-ground-night", "world-ground-night", 1024, 80),
  webp("robot", "robot", 1024, 84),
  // Only soft light in these. The lamps have no sharp edges, so half the size does for everyone.
  ...ROOMS.flatMap((r) => [webp(`room-${r}-day-clean`, `room-${r}-day`, 2048, 86), webp(`room-${r}-day-clean`, `room-${r}-day-sm`, 1024, 84), webp(`room-${r}-lamps-clean`, `room-${r}-lamps`, 1024, 88)]),
];

await Promise.all([...models, ...bakes]);
for (const f of (await readdir(to)).sort()) console.log(f.padEnd(28), `${((await stat(path.join(to, f))).size / 1024).toFixed(0)} KB`);
