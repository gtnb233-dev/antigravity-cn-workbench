import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { cmpVersion, normalizeVersion, readAsarBytes, asarHas, sha256, sha256File, parseArgs, readConfig, ROOT, run } from '../src/core.mjs';
import { parseYml, localizationStatus, resetLocalizationProbation, agarmorCompatibility, isRegionBasePatched } from '../src/modules.mjs';
import { checkAntigravityUpdate } from '../src/updates.mjs';
import { stageToolboxUpdate, applyStagedToolbox } from '../src/selfupdate.mjs';
import { armorStatus, enableArmorTarget, disableArmorTarget } from '../src/armor.mjs';
import { ensureRegionBeforeLaunch } from '../src/repair.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'agy-toolbox-test-'));

test('repository metadata and config are valid', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')); const cfg = readConfig();
  assert.equal(pkg.name, 'antigravity-cn-toolbox'); assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(cfg.modules.agarmor.bundledVersion, '3.6.0'); assert.equal(cfg.modules.region.bundledVersion, '2.5.0-cn2420'); const locPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vendor', 'localization', 'package.json'), 'utf8')); assert.equal(locPkg.version, '2.41.3_003'); assert.equal(cfg.modules.localization.bundledVersion, locPkg.version); assert.match(cfg.updates.repository, /^gtnb233-dev\//);
  const armorPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vendor', 'agarmor', 'package.json'), 'utf8')); assert.equal(armorPkg.name, 'agarmor'); assert.equal(armorPkg.version, cfg.modules.agarmor.bundledVersion);
  const armorCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vendor', 'agarmor', 'agarmor.config.json'), 'utf8')); assert.equal(armorCfg.divert.port, cfg.modules.agarmor.port); assert.equal(armorCfg.divert.proxy, cfg.modules.agarmor.proxy); assert.equal(armorCfg.freeze.enabled, true); assert.equal(cfg.modules.agarmor.compatibility, false, 'v1.2.2 defaults to full agarmor v3.6.0 mode'); assert.equal(armorCfg.divert.mode, 'inject'); assert.equal(armorCfg.banner.enabled, true);
  for (const rel of ['bin/antigravity-toolbox.mjs','vendor/localization/localization_engine.js','vendor/agarmor/bin/agarmor.mjs','vendor/region/bin/agy-unlock-2.42.0.exe']) assert.ok(fs.existsSync(path.join(ROOT, rel)), rel);
});

test('semantic version comparison handles v-prefix and short forms', () => {
  assert.equal(normalizeVersion('v2.42.0'), '2.42.0'); assert.equal(cmpVersion('2.43.0', '2.42.0'), 1); assert.equal(cmpVersion('2.42', '2.42.0'), 0); assert.equal(cmpVersion('2.41.9', '2.42.0'), -1);
});

test('parseArgs handles aliases and valued switches', () => {
  const a = parseArgs(['repair','--after-update','--quiet','--parent-pid','1234','--timeout-ms=90000']); assert.deepEqual(a._, ['repair']); assert.equal(a.flags['after-update'], true); assert.equal(a.flags.quiet, true); assert.equal(a.opts['parent-pid'], '1234'); assert.equal(a.opts['timeout-ms'], '90000');
});

function makeAsar(files) {
  const tree = { files: {} }; const chunks = []; let offset = 0;
  for (const [name, body] of Object.entries(files)) { const b = Buffer.from(body); const parts = name.split('/'); let node = tree.files; for (const part of parts.slice(0, -1)) node = (node[part] ||= { files: {} }).files; node[parts.at(-1)] = { size: b.length, offset: String(offset) }; chunks.push(b); offset += b.length; }
  const json = Buffer.from(JSON.stringify(tree)); const aligned = Math.ceil(json.length / 4) * 4; const pad = Buffer.alloc(aligned - json.length); const headerSize = 8 + aligned; const pre = Buffer.alloc(16); pre.writeUInt32LE(4, 0); pre.writeUInt32LE(headerSize, 4); pre.writeUInt32LE(headerSize - 4, 8); pre.writeUInt32LE(json.length, 12); return Buffer.concat([pre, json, pad, ...chunks]);
}

test('minimal ASAR reader finds markers without unpacking', () => {
  const dir = tmp(); const p = path.join(dir, 'fixture.asar'); fs.writeFileSync(p, makeAsar({ 'hello.txt': 'ANTIGRAVITY CHINESE LOCALIZATION START payload', 'other.bin': 'xxxxagarmor-badgeyyyy' }));
  assert.match(readAsarBytes(p, 'hello.txt').toString(), /LOCALIZATION START/); assert.equal(asarHas(p, 'hello.txt', 'LOCALIZATION START'), true); assert.equal(asarHas(p, 'other.bin', 'agarmor-badge'), true); assert.equal(asarHas(p, 'missing', 'x'), false); fs.rmSync(dir, { recursive: true, force: true });
});

test('sha256 matches known NIST vector', () => { assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'); });

test('launch guard repairs an official replacement only when host is stopped and fails closed', () => {
  const events = []; const results = [{ ok: false, stdout: 'unpatched' }, { ok: true, stdout: 'patched' }]; let i = 0;
  const repaired = ensureRegionBeforeLaunch({ inspect: () => results[i++], running: () => false, install: (opts) => { events.push(opts); return { status: 0, stdout: 'patched' }; }, log: () => {} });
  assert.equal(repaired.ok, true); assert.equal(repaired.action, 'repaired'); assert.deepEqual(events, [{ ifNeeded: true }]); assert.equal(i, 2);
  let installed = false;
  const deferred = ensureRegionBeforeLaunch({ inspect: () => ({ ok: false }), running: () => true, install: () => { installed = true; return { status: 0 }; }, log: () => {} });
  assert.equal(deferred.ok, true); assert.equal(deferred.action, 'deferred'); assert.equal(deferred.deferred, true); assert.equal(installed, false, 'must not rewrite an executable in use');
  const ready = ensureRegionBeforeLaunch({ inspect: () => ({ ok: true }), running: () => false, install: () => { throw new Error('must not reinstall healthy patch'); }, log: () => {} });
  assert.equal(ready.action, 'ready');
  const failed = ensureRegionBeforeLaunch({ inspect: () => ({ ok: false }), running: () => false, install: () => ({ status: 1, stderr: 'signature not found' }), log: () => {} });
  assert.equal(failed.ok, false); assert.match(failed.error, /signature not found/);
  const stale = ensureRegionBeforeLaunch({ inspect: () => ({ ok: false, stdout: 'still unpatched' }), running: () => false, install: () => ({ status: 0 }), log: () => {} });
  assert.equal(stale.ok, false); assert.match(stale.error, /did not produce/);
});

test('isRegionBasePatched distinguishes patched from unpatched, partial and ambiguous output', () => {
  assert.equal(isRegionBasePatched('  статус: patched  размер: 244.2 MB\n  gate auth: patched @ 0x2588002'), true);
  assert.equal(isRegionBasePatched('  статус: unpatched  размер: 244.2 MB\n  gate auth: unpatched @ 0x2588002'), false, 'unpatched contains substring patched and must not match');
  assert.equal(isRegionBasePatched('  статус: partial-auth=patched+rename=unpatched'), false);
  assert.equal(isRegionBasePatched('  статус: ambiguous-auth=patched'), false);
  assert.equal(isRegionBasePatched('  статус: unknown'), false);
  assert.equal(isRegionBasePatched(''), false);
});

test('official electron-updater YAML parser handles minimal and full manifests', () => {
  const minimal = parseYml('version: 2.42.0\n'); assert.equal(minimal.version, '2.42.0');
  const full = parseYml(['version: 2.43.0','files:','  - url: https://example.invalid/Antigravity-x64.exe','    sha512: abc+/==','    size: 12345','path: Antigravity-x64.exe','sha512: abc+/==','releaseDate: 2026-12-21T00:00:00Z'].join('\n'));
  assert.equal(full.version, '2.43.0'); assert.equal(full.files.length, 1); assert.equal(full.files[0].size, '12345'); assert.equal(full.path, 'Antigravity-x64.exe'); assert.equal(full.releaseDate, '2026-12-21T00:00:00Z');
});

test('Antigravity update detector detects newer official manifest via HTTP', async () => {
  const body = ['version: 2.43.0','files:','  - url: https://example.invalid/Antigravity-2.43.0.exe','    sha512: dGVzdA==','    size: 194475608','path: Antigravity-x64.exe','sha512: dGVzdA=='].join('\n');
  const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/yaml', 'x-seen-version': String(req.headers['x-app-version'] || '') }); res.end(body); }); await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
  try { const cfg = { updates: { antigravityManifest: 'http://127.0.0.1:' + port + '/manifest/latest-x64-win.yml', checkTimeoutMs: 5000, antigravityChannel: 'latest-x64-win' } }; const u = await checkAntigravityUpdate(cfg, { current: '2.42.0', proxy: '' }); assert.equal(u.ok, undefined); assert.equal(u.latest, '2.43.0'); assert.equal(u.updateAvailable, true); assert.equal(u.size, 194475608); const same = await checkAntigravityUpdate(cfg, { current: '2.43.0', proxy: '' }); assert.equal(same.updateAvailable, false); } finally { await new Promise(r => server.close(r)); }
});

test('toolbox self-update verifies SHA-256, extracts, validates version, and preserves runtime state', async () => {
  const dir = tmp(); const src = path.join(dir, 'src'); fs.mkdirSync(path.join(src, 'bin'), { recursive: true }); fs.mkdirSync(path.join(src, 'vendor', 'localization'), { recursive: true }); fs.mkdirSync(path.join(src, 'vendor', 'agarmor', 'bin'), { recursive: true }); fs.mkdirSync(path.join(src, 'vendor', 'region', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify({ name: 'antigravity-cn-toolbox', version: '9.9.9' })); for (const f of ['bin/antigravity-toolbox.mjs','vendor/localization/localization_engine.js','vendor/agarmor/bin/agarmor.mjs','vendor/region/bin/agy-unlock-2.42.0.exe']) fs.writeFileSync(path.join(src, f), 'fixture-' + f); fs.writeFileSync(path.join(src, 'NEW_FILE.txt'), 'new');
  const zip = path.join(dir, 'update.zip'); const z = run('tar.exe', ['-a', '-cf', zip, '-C', dir, 'src']); assert.equal(z.status, 0, z.stderr); const buf = fs.readFileSync(zip); const digest = sha256(buf);
  const server = http.createServer((req, res) => { res.writeHead(200); res.end(buf); }); await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
  try {
    const rel = { current: '1.0.0', latest: '9.9.9', updateAvailable: true, archive: { name: 'antigravity-cn-toolbox-v9.9.9.zip', url: 'http://127.0.0.1:' + port + '/u.zip', digest: 'sha256:' + digest } };
    const staged = await stageToolboxUpdate(rel, path.join(dir, 'stage'), { proxy: '' }); assert.equal(staged.ok, true); assert.equal(staged.stagedVersion, '9.9.9'); assert.equal(staged.sha256, digest);
    const target = path.join(dir, 'installed'); fs.mkdirSync(path.join(target, 'state'), { recursive: true }); fs.writeFileSync(path.join(target, 'state', 'keep.json'), '{"keep":true}'); fs.writeFileSync(path.join(target, 'OLD_KEEP.txt'), 'old'); fs.mkdirSync(path.join(target, 'vendor', 'agarmor', 'state'), { recursive: true }); fs.writeFileSync(path.join(target, 'vendor', 'agarmor', 'state', 'snapshot.json'), 'agstate');
    const res = applyStagedToolbox(staged.dir, target); assert.equal(res.ok, true); assert.equal(JSON.parse(fs.readFileSync(path.join(target, 'package.json'))).version, '9.9.9'); assert.equal(fs.readFileSync(path.join(target, 'NEW_FILE.txt'), 'utf8'), 'new'); assert.equal(fs.readFileSync(path.join(target, 'state', 'keep.json'), 'utf8'), '{"keep":true}'); assert.equal(fs.readFileSync(path.join(target, 'vendor', 'agarmor', 'state', 'snapshot.json'), 'utf8'), 'agstate');
    const badRel = { ...rel, archive: { ...rel.archive, digest: 'sha256:' + '0'.repeat(64) } }; await assert.rejects(() => stageToolboxUpdate(badRel, path.join(dir, 'badstage'), { proxy: '' }), /SHA-256 mismatch/);
  } finally { await new Promise(r => server.close(r)); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('localization status fails closed on a persisted safeMode latch and explicit repair resets only the current installation probation', async () => {
  const dir = tmp(); const app = path.join(dir, 'roaming-data', 'Programs', 'Antigravity'); const data = path.join(dir, 'roaming-data', 'Antigravity'); fs.mkdirSync(path.join(app, 'resources'), { recursive: true }); fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(app, 'resources', 'app.asar'), makeAsar({ 'dist/preload.js': '// ANTIGRAVITY CHINESE LOCALIZATION START\n// healthy payload' }));
  const localization = path.join(ROOT, 'vendor', 'localization'); const current = JSON.parse(fs.readFileSync(path.join(localization, 'package.json'), 'utf8')).version;
  const prefsFile = path.join(data, 'localization-prefs.json'); const key = app.toLowerCase(); const unrelated = { 'other-install': { locale: 'zh-TW', safeMode: true, probation: { pending: true, failures: 7 } } };
  const pref = { locale: 'zh-CN', packVersion: '2.41.3_002', repoRoot: localization, safeMode: true, probation: { pending: false, failures: 2 }, customSetting: 'keep-me' };
  fs.writeFileSync(prefsFile, JSON.stringify({ ...unrelated, [key]: pref }, null, 2) + '\n');
  const oldApp = process.env.ANTIGRAVITY_TOOLBOX_APP_ROOT, oldData = process.env.APPDATA;
  process.env.ANTIGRAVITY_TOOLBOX_APP_ROOT = app; process.env.APPDATA = path.join(dir, 'roaming-data');
  try {
    const before = await localizationStatus(); assert.equal(before.hasPayload, true); assert.equal(before.prefRootOk, true); assert.equal(before.localeOk, true); assert.equal(current, '2.41.3_003'); assert.equal(before.runtime.packedCurrent, false, 'old pack preferences are not current just because the new ASAR exists'); assert.equal(before.runtime.safeMode, true); assert.equal(before.runtime.failures, 2); assert.equal(before.runtime.active, false); assert.equal(before.ready, false, 'an intact ASAR must not mask a latched runtime');
    const reset = resetLocalizationProbation(); assert.equal(reset.changed, true); const saved = JSON.parse(fs.readFileSync(prefsFile, 'utf8')); assert.equal(saved[key].packVersion, current); assert.equal(saved[key].safeMode, false); assert.deepEqual(saved[key].probation, { pending: false, failures: 0 }); assert.equal(saved[key].customSetting, 'keep-me'); assert.equal(saved[key].locale, 'zh-CN'); assert.deepEqual(saved['other-install'], unrelated['other-install']);
    const after = await localizationStatus(); assert.equal(after.runtime.safeMode, false); assert.equal(after.runtime.active, true); assert.equal(after.ready, true); assert.equal(resetLocalizationProbation().changed, false, 'healthy preferences are not rewritten by later repairs');
    const second = resetLocalizationProbation(); assert.equal(second.changed, false);
  } finally { if (oldApp === undefined) delete process.env.ANTIGRAVITY_TOOLBOX_APP_ROOT; else process.env.ANTIGRAVITY_TOOLBOX_APP_ROOT = oldApp; if (oldData === undefined) delete process.env.APPDATA; else process.env.APPDATA = oldData; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('compatibility mode requires passive hooks, absent armor rules and an unmodified passthrough stream', () => {
  const cfg = { modules: { agarmor: { compatibility: true } } };
  const passiveCfg = { divert: { mode: 'passthrough' }, banner: { enabled: false } };
  const passiveLayers = { hooks: { exists: true, ours: 0, bom: false, drift: 0, dead: 0 }, rules: { pending: 1, notes: ['missing'] } };
  const ok = agarmorCompatibility(cfg, passiveCfg, passiveLayers);
  assert.equal(ok.verified, true); assert.equal(ok.injectionDisabled, true); assert.equal(ok.transportUnmodified, true);
  const v354 = agarmorCompatibility(cfg, passiveCfg, { ...passiveLayers, hooks: { exists: true, ours: 0, bom: false, drift: 3 } });
  assert.equal(v354.verified, true, 'v3.5.4 numeric active-hook count 0 stays healthy even when dormant deployed scripts differ from new assets');
  assert.equal(agarmorCompatibility(cfg, passiveCfg, { ...passiveLayers, hooks: { exists: true, ours: 5, bom: false, drift: 0, dead: 1 } }).verified, false, 'dead active hooks must trigger repair');
  assert.equal(agarmorCompatibility(cfg, { ...passiveCfg, divert: { mode: 'inject' } }, passiveLayers).verified, false, 'inject mode is never healthy under compatibility');
  assert.equal(agarmorCompatibility(cfg, passiveCfg, { ...passiveLayers, hooks: { ...passiveLayers.hooks, ours: 5 } }).verified, false, 'active ARMD hooks must trigger repair');
  assert.equal(agarmorCompatibility(cfg, { ...passiveCfg, banner: { enabled: true } }, passiveLayers).verified, false, 'bannered streams must trigger repair');
  assert.equal(agarmorCompatibility(cfg, passiveCfg, { ...passiveLayers, rules: { pending: 1, notes: ['drifted'] } }).verified, false, 'an armor-authored rules file must trigger cleanup');
  assert.equal(agarmorCompatibility(cfg, passiveCfg, { ...passiveLayers, rules: { pending: 1, notes: ['marker-missing'] } }).verified, true, 'a foreign hand-written AGENTS.md is preserved and is not an armor injection');
  const legacy = agarmorCompatibility({ modules: { agarmor: { compatibility: false } } }, { divert: { mode: 'inject' }, banner: { enabled: true } }, { hooks: { exists: true, ours: 5, bom: false, drift: 0, dead: 0 } });
  assert.equal(legacy.verified, true, 'legacy profile remains an explicit opt-out');
});
test('scoped armor enable/disable is exact-UUID, persistent, reversible and isolates other conversations', () => {
  const dir = tmp(); const file = path.join(dir, 'vendor', 'agarmor', 'state', 'scoped-armor.json'); const target = '8b92c6c4-de7b-4ac3-a465-b6fa93e1aa1b'; const other = '11111111-2222-4333-8444-555555555555';
  try {
    let s = armorStatus(file); assert.equal(s.enabled, false); assert.deepEqual(s.targets, []); assert.equal(s.paused, false);
    assert.throws(() => enableArmorTarget('not-a-uuid', file), /UUID/); assert.throws(() => enableArmorTarget('8b92c6c4', file), /UUID/);
    s = enableArmorTarget(target.toUpperCase(), file, 'Android anti-cheat engineering task'); assert.equal(s.enabled, true); assert.deepEqual(s.active, [target]); assert.equal(s.targets[0].id, target); assert.equal(s.targets[0].note, 'Android anti-cheat engineering task');
    s = enableArmorTarget(target, file); assert.equal(s.targets.length, 1, 're-enabling is idempotent');
    s = enableArmorTarget(other, file); assert.equal(s.targets.length, 2); assert.deepEqual(armorStatus(file).active.sort(), [target, other].sort(), 'policy persists to disk');
    s = disableArmorTarget(undefined, file); assert.equal(s.enabled, false); assert.equal(s.paused, true); assert.equal(s.targets.length, 2, 'pause keeps target list'); assert.equal(armorStatus(file).enabled, false);
    s = enableArmorTarget(other, file); assert.equal(s.enabled, true); s = disableArmorTarget(other, file); assert.equal(s.enabled, true); assert.deepEqual(s.active, [target]); s = disableArmorTarget(target, file); assert.equal(s.enabled, false); assert.deepEqual(s.targets, []);
    assert.throws(() => disableArmorTarget('bad', file), /UUID/);
    fs.writeFileSync(file, '{corrupt', 'utf8'); s = armorStatus(file); assert.equal(s.enabled, false); assert.deepEqual(s.active, []);
    const status = run(process.execPath, [path.join(ROOT, 'bin', 'antigravity-toolbox.mjs'), 'armor', 'status', '--json']); assert.equal(status.status, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
