#!/usr/bin/env node
// Run the upstream agarmor suite from its own directory. The upstream release ZIP
// ships empty state/ and logs/ directories, while Git trees cannot track them;
// recreate those runtime-only directories before launching the tests.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const armor = path.join(root, 'vendor', 'agarmor');
for (const dir of ['state', 'logs']) fs.mkdirSync(path.join(armor, dir), { recursive: true });
const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-force-exit', 'tests/*.test.mjs'], { cwd: armor, stdio: 'inherit', windowsHide: true });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
