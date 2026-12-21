import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, sha256File, run } from '../src/core.mjs';

// Offline release-closure guard. The upstream tarball contains source modules under
// src/state/, while runtime state only lives in vendor/agarmor/{state,logs}.
// A root-level broad 'state/' ignore previously kept those six modules on the
// developer machine but omitted them from Git and from every release ZIP.
test('bundled agarmor v3.5.1 is complete on disk and tracked in Git, including src/state', () => {
  const vendor = path.join(ROOT, 'vendor', 'agarmor');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'agarmor-v3.5.1-upstream.json'), 'utf8'));
  assert.equal(manifest.version, '3.5.1');
  assert.equal(Object.keys(manifest.files).length, 265);
  const actual = [];
  const walk = (dir, rel = '') => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const childRel = rel ? rel + '/' + entry.name : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!rel && (entry.name === 'state' || entry.name === 'logs')) continue;
        walk(full, childRel);
      } else if (entry.isFile()) actual.push(childRel);
    }
  };
  walk(vendor);
  actual.sort();
  assert.deepEqual(actual, Object.keys(manifest.files).sort(), 'vendored file set differs from upstream v3.5.1');
  for (const rel of actual) {
    const expected = rel === 'agarmor.config.json'
      ? '49a6ea8475e81bbcdb235d9d4deb4934f77106ecbeaed51753686b0a2788b9a3'
      : manifest.files[rel];
    assert.equal(sha256File(path.join(vendor, rel)), expected, 'vendored content mismatch: ' + rel);
  }
  for (const rel of ['backups.mjs', 'crash.mjs', 'hookbudget.mjs', 'lock.mjs', 'settle.mjs', 'stamp.mjs']) {
    assert.ok(actual.includes('src/state/' + rel), 'missing runtime source module: src/state/' + rel);
  }
  if (fs.existsSync(path.join(ROOT, '.git'))) {
    const listed = run('git', ['-c', 'core.quotepath=false', 'ls-files', '-z', '--', 'vendor/agarmor'], { cwd: ROOT });
    assert.equal(listed.status, 0, listed.stderr);
    const tracked = listed.stdout.split('\0').filter(Boolean).map(p => p.replaceAll('\\', '/').replace(/^vendor\/agarmor\//, '')).sort();
    assert.deepEqual(tracked, actual, 'vendored files present on disk but absent from the Git index would be omitted from git archive releases');
  }
});
