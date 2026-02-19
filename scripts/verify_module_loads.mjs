import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const files = process.argv.slice(2);

if (files.length === 0) {
  console.error("Usage: node scripts/verify_module_loads.mjs <file> [file...]");
  process.exit(1);
}

for (const file of files) {
  const absolutePath = resolve(file);
  if (!existsSync(absolutePath)) {
    console.error(`Missing module file: ${file}`);
    process.exit(1);
  }

  const moduleUrl = pathToFileURL(absolutePath).href;
  const result = spawnSync(
    process.execPath,
    [
      "--experimental-strip-types",
      "--input-type=module",
      "--eval",
      `await import(${JSON.stringify(moduleUrl)});`
    ],
    {
      stdio: "pipe",
      encoding: "utf8"
    }
  );

  if (result.status !== 0) {
    if (result.stdout) {
      process.stdout.write(result.stdout);
    }
    if (result.stderr) {
      process.stderr.write(result.stderr);
    }
    console.error(`Failed to load TypeScript module: ${file}`);
    process.exit(result.status ?? 1);
  }
}

console.log(`Verified ${files.length} TypeScript module(s).`);
