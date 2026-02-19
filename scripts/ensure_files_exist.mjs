import { existsSync } from "node:fs";
import { resolve } from "node:path";

const files = process.argv.slice(2);

if (files.length === 0) {
  console.error("Usage: node scripts/ensure_files_exist.mjs <file> [file...]");
  process.exit(1);
}

for (const file of files) {
  const absolutePath = resolve(file);
  if (!existsSync(absolutePath)) {
    console.error(`Missing required file: ${file}`);
    process.exit(1);
  }
}

console.log(`Verified ${files.length} file(s).`);
