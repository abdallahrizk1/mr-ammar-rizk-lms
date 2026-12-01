import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const entries = fs
  .readdirSync(__dirname)
  .filter((name) => name === 'codebase_audit.mjs' || name.endsWith('.test.mjs'))
  .sort();

let passedFiles = 0;
let failedFiles = 0;
const failedNames = [];

for (const file of entries) {
  const fullPath = path.join(__dirname, file);
  console.log(`\n▶ Running ${file} ...`);
  const nodeArgs = [
    '--wasm-jitless',
    '--expose-gc',
    ...(file === 'phase1-verification.test.mjs' ? ['--conditions=react-server'] : []),
    '--test-isolation=none',
    '--test-concurrency=1',
    '--experimental-strip-types',
    '--test',
    fullPath,
  ];
  const res = spawnSync(
    process.execPath,
    nodeArgs,
    {
      stdio: 'inherit',
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env },
    }
  );

  if (res.status === 0) {
    passedFiles += 1;
  } else {
    failedFiles += 1;
    failedNames.push(file);
  }
}

console.log('\n======================================================');
console.log(`Test Suite Summary: ${passedFiles} passed, ${failedFiles} failed (Total: ${entries.length} files)`);
if (failedFiles > 0) {
  console.error(`Failed files: ${failedNames.join(', ')}`);
  process.exit(1);
}
console.log('All test suites passed cleanly!');
