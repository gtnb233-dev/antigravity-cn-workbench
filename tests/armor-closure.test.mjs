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
  // Toolbox-maintained deltas on top of the pinned upstream v3.5.1 archive.
  // Keep upstream hashes in the manifest immutable and enumerate every local
  // change explicitly, so an accidental edit or missed file is still rejected.
  const maintained = {
    'agarmor.config.json': '8e497b07729718cc68b7fda39b89b2b16e36b3ffc9fe37a5d5468c95b03358ca',
    'src/layers/outbound.mjs': 'd26e4b0cd92cff293207ca1350f087a9477b5817ba9523235fc60108a6e25e69',
    'tests/banner.test.mjs': 'aaace2bef0cfc23e7a1dec3b9ba14645a4d8adb7981037a9388c99a79c202608',
    // v1.1.0: true streaming for compatibility passthrough (no 20 s whole-turn buffer).
    'src/layers/divert.mjs': 'ebe253d45657899b3fdd94c04397197987d65ab769410ec79784377a1ec5c0ab',
    'tests/passthrough-stream.test.mjs': '27848a172edc76b9db9f86e62a3bd4d39cdea44dadddad54e9c0ce88a47003dc',
    // Wait for async file-stream log flush; avoids Windows CI race in pre-existing escalation test.
    'tests/divert.test.mjs': 'ff344f82c2d146a1853db9d4cae2e749b0696b325f692e7d4656257b5c6d351a',
  };
  const allowedAdditions = Object.keys(maintained).filter((rel) => !(rel in manifest.files));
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
  assert.deepEqual(actual, [...Object.keys(manifest.files), ...allowedAdditions].sort(), 'vendored file set differs from upstream v3.5.1 plus explicitly allowlisted local tests');
  for (const rel of actual) {
    const expected = maintained[rel] || manifest.files[rel];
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
