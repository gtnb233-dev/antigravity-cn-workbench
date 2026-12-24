import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, sha256File, run } from '../src/core.mjs';

// Offline release-closure guard. The upstream tarball contains source modules under
// src/state/, while runtime state only lives in vendor/agarmor/{state,logs}.
// A root-level broad 'state/' ignore previously kept those six modules on the
// developer machine but omitted them from Git and from every release ZIP.
test('bundled agarmor v3.5.4 is complete on disk and tracked in Git, including src/state', () => {
  const vendor = path.join(ROOT, 'vendor', 'agarmor');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'agarmor-v3.5.4-upstream.json'), 'utf8'));
  assert.equal(manifest.version, '3.5.4');
  assert.equal(Object.keys(manifest.files).length, 269);
  // Toolbox-maintained deltas on top of the pinned upstream v3.5.4 archive.
  // Keep upstream hashes in the manifest immutable and enumerate every local
  // change explicitly, so an accidental edit or missed file is still rejected.
  const maintained = {
    'agarmor.config.json': '9e8db64af489267139e1bb588a3d986b0bdf0dc5b266eb9583bd942c3144f558',
    'src/layers/outbound.mjs': '0db3a3d09c8279df8bb95cb66fc4b3dc1aca89b5a8c300850a830c758580a543',
    'tests/banner.test.mjs': '96e83cf1fdb45711d6914f5a933aa29422a1f32402dc85637fbf475a16204493',
    // v1.1.0: true streaming for compatibility passthrough (no 20 s whole-turn buffer).
    // v1.2.0: v3.5.4 base + opt-in per-conversation shaping on the maintained streaming path.
    'src/layers/divert.mjs': '83cd4b82be564ccc6d04d4f3fd4de1c014ed508b83dc3cb9c55a57ab7e414f9b',
    // Stateful clean-room continuation for explicitly selected conversations only.
    'src/layers/scoped-rebuild.mjs': 'a413290a968d47d17d4b52f33eef81c6b5d829fd5fa8b42699dfb3ce8d0a9c32',
    // New allowlist engine and its regression tests are intentionally outside upstream.
    'src/layers/scoped-armor.mjs': '01d793df5abda34b16582360a52439d004bf25e801c5fe81b7d571f9c82f1476',
    'tests/scoped-armor.test.mjs': '44c8807f818c828008a5c55bb923dd8ebbac0d629154c62f8ddb013cbacf9aeb',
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
  assert.deepEqual(actual, [...Object.keys(manifest.files), ...allowedAdditions].sort(), 'vendored file set differs from upstream v3.5.4 plus explicitly allowlisted maintenance files');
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
