// Second half of `npm run models`: shrinks blender/out into what the site ships.
// GLBs get meshopt compression and GPU instancing (one draw call for all the trees); the light
// bakes become WebP, with half-size copies for phones.
import { execFile } from "node:child_process";
import { mkdir, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const from = path.join(here, "out");
const to = path.join(here, "../public/models");
await mkdir(to, { recursive: true });

const models = ["world", "clouds", "robot", "devices"].map((name) =>
  run("npx", [
    "-y", "@gltf-transform/cli@4", "optimize",
    path.join(from, `${name}.glb`), path.join(to, `${name}.glb`),
    "--compress", "meshopt", "--texture-compress", "false",
    // The scenes look parts up by name and move them, so nothing may be merged away. UVs stay
    // too: the textures are put on in three.js, so they look unused from here.
    "--flatten", "false", "--join", "false", "--palette", "false", "--prune", "false",
    "--instance", "true",
    // Thins out bevels too small to see. Any stronger and thin parts start to tear.
    "--simplify", "true", "--simplify-ratio", "0.4", "--simplify-error", "0.0015", "--simplify-lock-border", "false",
  ]),
);

const webp = (src, out, size, quality) =>
  sharp(path.join(from, `${src}.png`)).resize(size, size).webp({ quality, effort: 6 }).toFile(path.join(to, `${out}.webp`));
const bakes = [
  webp("world-props", "world-props", 2048, 82),
  webp("world-props", "world-props-sm", 1024, 80),
  webp("world-ground", "world-ground", 2048, 80),
  webp("world-ground", "world-ground-sm", 1024, 78),
  webp("world-props-night", "world-props-night", 1024, 80),
  webp("world-ground-night", "world-ground-night", 1024, 80),
  webp("robot", "robot", 1024, 84),
];

await Promise.all([...models, ...bakes]);
for (const f of (await readdir(to)).sort()) console.log(f.padEnd(28), `${((await stat(path.join(to, f))).size / 1024).toFixed(0)} KB`);
