import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const source = path.join(root, "web");
const target = path.join(root, "dist");

await fs.rm(target, { recursive: true, force: true });
await fs.mkdir(target, { recursive: true });
await fs.cp(source, target, { recursive: true });

console.log(`Built ${target}`);
