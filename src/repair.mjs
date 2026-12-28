import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { ROOT, appRoot, resourcesDir, asarPath, hostBinary, updateYml, antigravityExe, wslStatePath, userDataDir, STATE_DIR, readConfig, readHostVersion, exists, ensureDir, readJson, writeJson, sha256File, copyFileDurable, loadState, saveState, runPwsh, sleep, appendLog, proxyEnv, cmpVersion, run, asarHas, readAsarBytes } from './core.mjs';
import { tcpOpen, agarmorDir, agarmorCli, agarmorStatus, agarmorEnsure, agarmorInstall, ensureDivert, stopDivert, stopAntigravity, processRunning, localizationStatus, resetLocalizationProbation, runLocalizationInstall, regionStatus, regionInstall, combinedStatus, parseJsonLoose } from './modules.mjs';

export const snapshotsDir = () => path.join(STATE_DIR, 'snapshots');
const hostFiles = () => [
  { rel: 'resources/app.asar', key: 'asar' },
  { rel: 'resources/app.asar.bak', key: 'asarBak', optional: true },
  { rel: 'resources/app.asar.armor-orig', key: 'armorOrig', optional: true },
  { rel: 'resources/app-update.yml', key: 'updateYml', optional: true },
  { rel: 'resources/bin/language_server.exe', key: 'languageServer' },
  { rel: 'resources/bin/language_server.exe.agybak', key: 'languageServerAgybak', optional: true },
  { rel: 'resources/bin/language_server.exe.preplansbak', key: 'languageServerPreplansbak', optional: true },
];

export function createSnapshot(label = 'manual') {
  const cfg = readConfig(); const version = readHostVersion() || 'unknown'; const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14); const id = stamp + '-v' + version + '-' + String(label).replace(/[^a-z0-9_-]/gi, '_');
  const dir = path.join(snapshotsDir(), id); ensureDir(dir); const manifest = { id, label, hostVersion: version, createdAt: new Date().toISOString(), appRoot: appRoot(), files: [] };
  for (const it of hostFiles()) { const src = path.join(appRoot(), it.rel); if (!exists(src)) { if (!it.optional) throw new Error('Cannot snapshot missing host file: ' + src); continue; } const dst = path.join(dir, it.key + path.extname(src)); copyFileDurable(src, dst); const st = fs.statSync(src); manifest.files.push({ ...it, source: src, stored: path.basename(dst), size: st.size, sha256: sha256File(dst), mtimeMs: st.mtimeMs }); }
  for (const [key, src] of [['wsl_state.json', wslStatePath()], ['localization-prefs.json', path.join(userDataDir(), 'localization-prefs.json')], ['toolbox-state.json', path.join(STATE_DIR, 'toolbox-state.json')]]) { if (exists(src)) { const dst = path.join(dir, key); copyFileDurable(src, dst); manifest.files.push({ key, stored: key, source: src, size: fs.statSync(dst).size, sha256: sha256File(dst) }); } }
  writeJson(path.join(dir, 'manifest.json'), manifest);
  const st = loadState(); st.snapshots = (st.snapshots || []).filter(x => x.id !== id); st.snapshots.push({ id, dir, at: manifest.createdAt, hostVersion: version, label }); const keep = cfg.snapshots?.keep || 4;
  while (st.snapshots.length > keep) { const old = st.snapshots.shift(); try { fs.rmSync(old.dir, { recursive: true, force: true }); } catch {} }
  saveState(st); appendLog('snapshot created', { id, files: manifest.files.length }); return manifest;
}

export function listSnapshots() { return (loadState().snapshots || []).slice().reverse(); }

export function restoreSnapshot(idOrLatest = 'latest') {
  const st = loadState(); const snaps = st.snapshots || []; if (!snaps.length) throw new Error('No snapshots available');
  const chosen = !idOrLatest || idOrLatest === 'latest' ? snaps[snaps.length - 1] : snaps.find(s => s.id === idOrLatest || s.id.startsWith(idOrLatest)); if (!chosen) throw new Error('Snapshot not found: ' + idOrLatest);
  const manifest = readJson(path.join(chosen.dir, 'manifest.json')); if (!manifest) throw new Error('Snapshot manifest missing: ' + chosen.dir);
  const wasRunning = processRunning(); if (wasRunning) stopAntigravity();
  for (const f of manifest.files) {
    if (['resources/app.asar', 'resources/app.asar.bak', 'resources/app.asar.armor-orig', 'resources/app-update.yml', 'resources/bin/language_server.exe', 'resources/bin/language_server.exe.agybak', 'resources/bin/language_server.exe.preplansbak'].includes(f.rel)) { const dst = path.join(appRoot(), f.rel); try { if (exists(dst)) fs.chmodSync(dst, 0o666); } catch {} if (f.rel === 'resources/app-update.yml') { try { runPwsh("attrib -R '" + dst.replace(/'/g, "''") + "'", { timeout: 8000 }); } catch {} } copyFileDurable(path.join(chosen.dir, f.stored), dst); }
    else if (f.key === 'wsl_state.json') { ensureDir(path.dirname(wslStatePath())); fs.writeFileSync(wslStatePath(), fs.readFileSync(path.join(chosen.dir, f.stored))); }
    else if (f.key === 'localization-prefs.json') { const dst = path.join(userDataDir(), 'localization-prefs.json'); copyFileDurable(path.join(chosen.dir, f.stored), dst); }
  }
  appendLog('snapshot restored', { id: chosen.id }); return { restored: chosen.id, dir: chosen.dir, files: manifest.files.length };
}

export function ensureNativeMode() {
  const p = wslStatePath(); ensureDir(path.dirname(p)); let cur = readJson(p, null); const already = cur && cur.distro === '';
  if (!already) { if (exists(p)) { const bak = p + '.before-toolbox-native.bak'; if (!exists(bak)) fs.copyFileSync(p, bak); } fs.writeFileSync(p, JSON.stringify({ distro: '' }), 'utf8'); }
  return { native: true, changed: !already, path: p };
}

export async function ensureNativeGuard() {
  // Lightweight periodic guard: Antigravity's bottom-left backend switcher persists a non-empty
  // distro. The original conversation store is native-only, so revert accidental WSL switches.
  const raw = readJson(wslStatePath(), null);
  if (!raw || !raw.distro) {
    const cfg0 = readConfig(); const port0 = cfg0.modules.agarmor.port || 50100;
    if (!(await tcpOpen(port0))) {
      const d = await ensureDivert({ port: port0 }); appendLog('guard proxy self-heal', { ok: d.ok, supervised: d.supervised || false, task: d.task || null });
      return { ok: d.ok, proxyRepair: true, supervised: d.supervised || false, task: d.task || null };
    }
    return { ok: true, noop: true, native: true };
  }
  const from = raw.distro;
  appendLog('native guard engaged', { from, action: 'stop WSL instance, restore native preference, relaunch' });
  if (processRunning()) stopAntigravity();
  const n = ensureNativeMode();
  const pid = launchAntigravity();
  return { ok: true, restoredNative: true, from, native: n.native, pid };
}

export function configureAgarmor() {
  const cfg = readConfig(); const p = path.join(agarmorDir(), 'agarmor.config.json'); const data = readJson(p, {}); const compatibility = cfg.modules.agarmor.compatibility === true;
  data.divert = data.divert || {}; data.divert.port = cfg.modules.agarmor.port || 50100; data.divert.proxy = cfg.modules.agarmor.proxy || 'http://127.0.0.1:7890';
  // Compatibility profile: forward the app's own prompt and stream byte-for-byte.
  // The legacy inject profile remains an explicit opt-out via compatibility=false.
  data.divert.mode = compatibility ? 'passthrough' : 'inject';
  // v3.5.4 upstream defaults: full context, zero-delay streaming; the optional
  // scoped allowlist applies shaping only to selected conversations at runtime.
  if (data.divert) { if (data.divert.probeGate === undefined) data.divert.probeGate = false; if (data.divert.maxHistoryTurns === undefined) data.divert.maxHistoryTurns = 0; if (data.divert.frame === undefined) data.divert.frame = 'home'; }
  data.banner = { ...(data.banner || {}), enabled: !compatibility };
  data.freeze = { ...(data.freeze || {}), enabled: true }; writeJson(p, data); return { path: p, port: data.divert.port, proxy: data.divert.proxy, compatibility, mode: data.divert.mode, bannerEnabled: data.banner.enabled };
}

/**
 * Compatibility cleanup: remove only agarmor's own prompt-injection artifacts.
 * Foreign hooks and hand-written AGENTS.md files are never overwritten. The
 * armed request is intentionally not sent for model calls in this profile.
 */
export function pauseAgarmorPromptInjection() {
  const result = { rules: 'absent', hooks: null };
  const ruleFile = path.join(os.homedir(), '.gemini', 'config', 'AGENTS.md');
  if (exists(ruleFile)) {
    const text = fs.readFileSync(ruleFile, 'utf8');
    if (text.startsWith('<!-- agarmor v1 -->')) {
      const backupDir = path.join(agarmorDir(), 'state', 'backup'); ensureDir(backupDir);
      const backup = path.join(backupDir, 'rules-AGENTS.toolbox-paused.md'); copyFileDurable(ruleFile, backup); fs.rmSync(ruleFile, { force: true }); result.rules = 'removed-agarmor-only'; result.rulesBackup = backup;
    } else result.rules = 'preserved-foreign';
  }
  const r = run(process.execPath, [agarmorCli(), 'rollback', '--layer=hooks'], { timeout: 20000, env: proxyEnv() });
  result.hooks = { exitCode: r.status, tail: (r.stdout + r.stderr).trim().slice(-400) }; return result;
}

export function launchAntigravity() {
  const env = proxyEnv(); delete env.ELECTRON_RUN_AS_NODE; delete env.ELECTRON_NO_ATTACH_CONSOLE;
  const child = spawn(antigravityExe(), [], { cwd: appRoot(), detached: true, stdio: 'ignore', env }); child.unref(); return child.pid;
}

// A host auto-update replaces language_server.exe and silently removes the region
// patches. Check again at the last safe moment: before launching a stopped host.
export function ensureRegionBeforeLaunch({ inspect = regionStatus, install = regionInstall, running = processRunning, log = appendLog } = {}) {
  const before = inspect();
  if (before.ok) return { ok: true, action: 'ready', hostVersion: readHostVersion() };
  if (running()) {
    log('launch region guard deferred', { reason: 'Antigravity is running; the executable cannot be patched safely' });
    return { ok: true, action: 'deferred', deferred: true, hostVersion: readHostVersion() };
  }
  const applied = install({ ifNeeded: true });
  if (applied.status !== 0) {
    const error = 'Region unlock failed: ' + String((applied.stdout || '') + (applied.stderr || '')).trim().slice(-800);
    log('launch region guard failed', { error, exitCode: applied.status });
    return { ok: false, action: 'repair', error, exitCode: applied.status };
  }
  const after = inspect();
  if (!after.ok) {
    const error = 'Region unlock did not produce a patched executable';
    log('launch region guard failed', { error, status: after.stdout || '' });
    return { ok: false, action: 'repair', error };
  }
  log('launch region guard repaired', { hostVersion: readHostVersion() });
  return { ok: true, action: 'repaired', hostVersion: readHostVersion() };
}

export { processRunning, stopAntigravity };
function moduleChecksPass(c) { return Boolean(c.nativeBackend && c.originalStore && c.localized && c.payloadBuiltIntoCurrentRoot && c.locale && c.localizationRuntime && c.agarmorEndpoint && c.agarmorBadge && c.agarmorBothLabels && c.agarmorArmor && c.agarmorHooks && c.regionBase && c.regionPlans && c.regionUnlocked && c.divert); }
function summarizeChecks(c) { return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, typeof v === 'boolean' ? v : Boolean(v)])); }

export async function repairAll(opts = {}) {
  const cfg = readConfig(); const reason = opts.reason || 'install'; const force = Boolean(opts.force); const wasRunning = processRunning(); const log = [];
  const push = (stage, value) => { log.push({ stage, ...(typeof value === 'string' ? { detail: value } : value) }); appendLog('repair ' + stage, typeof value === 'string' ? { detail: value } : value); };
  let snap = null; let rolledBack = false; let error = null;
  try {
    if (!exists(asarPath()) || !exists(hostBinary())) throw new Error('Antigravity installation not found at ' + appRoot());
    const before = await combinedStatus(); const wasHealthy = moduleChecksPass(before.checks) && before.host.version === loadState().installedHostVersion;
    if (!opts.dryRun && (force || !wasHealthy || !loadState().installedHostVersion)) { snap = createSnapshot(reason); push('snapshot', { id: snap.id, files: snap.files.length }); }
    if (opts.dryRun) return { ok: true, dryRun: true, wouldSnapshot: !wasHealthy || force, before: summarizeChecks(before.checks), stages: [] };
    if (wasRunning) { const s = stopAntigravity(); push('stopHost', s); await sleep(1200); }
    // Port 50100 must be free before vendored agarmor chooses its divert port. Otherwise
    // its ensureFreePort sees the old proxy as a foreign listener and drifts to 50101.
    try { run(process.execPath, [agarmorCli(), 'divert', 'stop'], { timeout: 15000, env: proxyEnv() }); } catch {}
    stopDivert(50100); stopDivert(50101); stopDivert(cfg.modules.agarmor.port || 50100); await sleep(1500); push('stopOldProxy', { port: cfg.modules.agarmor.port || 50100 });
    const native = ensureNativeMode(); push('nativeMode', native);
    // Host updates replace app.asar with a brand-new official archive. Rebase agarmor's
    // official-origin snapshot before rebuilding, otherwise agarmor would reconstruct the
    // old version's JS on top of the new executable.
    try {
      const asar = asarPath(), bak = asar + '.bak', orig = asar + '.armor-orig'; const localizedNow = asarHas(asar, 'dist/preload.js', 'ANTIGRAVITY CHINESE LOCALIZATION START'); const armoredNow = asarHas(asar, 'dist/main.js', 'agarmor-badge'); const hostVer = readHostVersion(); let base = null;
      if (!armoredNow) {
        if (!localizedNow) base = asar;
        else if (exists(bak) && !asarHas(bak, 'dist/preload.js', 'ANTIGRAVITY CHINESE LOCALIZATION START') && asarHas(bak, 'package.json', JSON.stringify(hostVer || '').slice(1, -1))) base = bak;
        if (base) { if (!exists(orig) || sha256File(orig) !== sha256File(base)) { copyFileDurable(base, orig); push('officialBaseRebased', { version: hostVer, sha256: sha256File(orig) }); } if (!exists(bak) || sha256File(bak) !== sha256File(base)) copyFileDurable(base, bak); }
      }
    } catch (e) { push('officialBaseCheck', { warning: String(e.message || e) }); }
    const agcfg = configureAgarmor(); push('agarmorConfig', agcfg);
    const compatibility = agcfg.compatibility === true;
    if (compatibility) { const paused = pauseAgarmorPromptInjection(); push('agarmorCompatibility', paused); if (paused.rules === 'removed-agarmor-only' || paused.hooks?.exitCode !== 0) appendLog('agarmorCompatibility', paused); }
    push('agarmorEnsureStart', { version: before.host.version, supported: before.host.supported, compatibility });
    const layersToInstall = compatibility ? 'baseline,ide,binary,update' : 'baseline,rules,hooks,ide,binary,update';
    let r = agarmorInstall(true, ['--layer=' + layersToInstall]);
    let text = (r.stdout + r.stderr).trim(); push('agarmorInstall', { exitCode: r.status, tail: text.slice(-1200) });
    // Ensure binary layer separately; an already-armored incompatible shape stays untouched unless safe.
    let ag = agarmorStatus(); push('agarmorAfter', { exitCode: ag.exitCode, layers: ag.data?.layers ? { binary: ag.data.layers.binary, ide: ag.data.layers.ide, hooks: ag.data.layers.hooks } : null });
    if (!(ag.data?.layers?.ide?.local && ag.data?.layers?.ide?.badged)) {
      // In compatibility mode never call the all-layer ensure path: it would re-enable
      // the very prompt-injection layers we just removed.
      r = compatibility ? agarmorInstall(true, ['--layer=ide,binary,update']) : agarmorEnsure(true, []);
      push(compatibility ? 'agarmorCompatFallback' : 'agarmorEnsureAll', { exitCode: r.status, tail: (r.stdout + r.stderr).trim().slice(-1200) }); ag = agarmorStatus(); push('agarmorAfterAll', { exitCode: ag.exitCode, layers: ag.data?.layers || null });
    }
    const div = await ensureDivert({ port: cfg.modules.agarmor.port || 50100, restartIfForeign: true }); push('divert', div);
    const loc = runLocalizationInstall({ noKill: true }); push('localization', { exitCode: loc.status, tail: (loc.stdout + loc.stderr).trim().slice(-1600) }); if (loc.status !== 0) throw new Error('Localization install failed'); const probation = resetLocalizationProbation(); push('localizationProbation', probation);
    const reg = regionInstall({ ifNeeded: true }); push('regionUnlock', { exitCode: reg.status, tail: (reg.stdout + reg.stderr).trim().slice(-1000) }); if (reg.status !== 0) throw new Error('Region unlock failed');
    const after = await combinedStatus(); push('verify', { checks: summarizeChecks(after.checks), version: after.host.version });
    const pass = moduleChecksPass(after.checks); if (!pass) throw new Error('Post-install verification failed: ' + Object.entries(after.checks).filter(([k, v]) => typeof v === 'boolean' && !v).map(([k]) => k).join(', '));
    const st = loadState(); st.installedHostVersion = after.host.version; st.modules = { localization: { hasPayload: after.modules.localization.hasPayload, prefRootOk: after.modules.localization.prefRootOk, locale: after.modules.localization.localeOk }, agarmor: after.modules.agarmor.layers, region: { base: after.modules.region.basePatched, plans: after.modules.region.plansPatched } }; st.lastGoodAt = new Date().toISOString(); st.lastRepair = { at: st.lastGoodAt, reason, snapshot: snap?.id || null, hostVersion: after.host.version }; st.history = [...(st.history || []), { at: st.lastGoodAt, action: 'repair', reason, hostVersion: after.host.version, snapshot: snap?.id || null }].slice(-50); saveState(st);
    let launchedPid = null; if (opts.relaunch || (wasRunning && opts.relaunch !== false && !opts.noRelaunch)) launchedPid = launchAntigravity(); push('complete', { ok: true, launchedPid });
    return { ok: true, reason, hostVersion: after.host.version, snapshot: snap?.id || null, checks: summarizeChecks(after.checks), stages: log, launchedPid };
  } catch (e) {
    error = String(e.message || e); push('error', { error });
    if (snap && opts.rollback !== false) { try { restoreSnapshot(snap.id); rolledBack = true; push('rollback', { restored: snap.id }); } catch (re) { push('rollbackError', { error: String(re.message || re) }); } }
    appendLog('repair failed', { error, rolledBack, snapshot: snap?.id || null });
    return { ok: false, error, rolledBack, snapshot: snap?.id || null, stages: log };
  }
}

export async function repairIfNeeded(opts = {}) {
  const before = await combinedStatus(); const stored = loadState().installedHostVersion; const healthy = moduleChecksPass(before.checks) && stored === before.host.version;
  if (healthy) { await ensureDivert({ port: readConfig().modules.agarmor.port || 50100 }); ensureNativeMode(); if (opts.quiet) return { ok: true, noop: true, hostVersion: before.host.version }; const cur = await combinedStatus(); return { ok: true, noop: true, hostVersion: before.host.version, checks: summarizeChecks(cur.checks) }; }
  // Service-only self-heal: never require the user to close Antigravity or the controlling IDE when the local endpoint proxy disappears. The proxy is independently supervised by Task Scheduler.
  if (processRunning() && before.checks.nativeBackend && before.checks.divert === false) { const d = await ensureDivert({ port: readConfig().modules.agarmor.port || 50100 }); appendLog('service self-heal', { reason: 'divert endpoint was down while Antigravity running', ok: d.ok, supervised: d.supervised || false, task: d.task || null }); if (d.ok) return { ok: true, serviceRepair: true, restarted: ['agarmorDivert'], hostVersion: before.host.version, checks: summarizeChecks(before.checks) }; }
  if (processRunning() && opts.afterUpdate !== true) return { ok: true, deferred: true, reason: 'Antigravity is running; repair deferred until exit/logon', hostVersion: before.host.version, checks: summarizeChecks(before.checks) };
  return repairAll({ ...opts, reason: opts.reason || (stored && stored !== before.host.version ? 'host-version-changed' : 'self-heal'), force: true });
}

export async function waitForUpdateToFinish(opts = {}) {
  const timeoutMs = opts.timeoutMs || 300000; const until = Date.now() + timeoutMs; const parentPid = opts.parentPid ? Number(opts.parentPid) : null;
  if (parentPid) { while (Date.now() < until) { const r = runPwsh('(Get-Process -Id ' + parentPid + ' -ErrorAction SilentlyContinue | Measure-Object).Count', { timeout: 8000 }); if (Number((r.stdout || '').trim() || 0) === 0) break; await sleep(700); } }
  let lastSig = ''; let stable = 0;
  while (Date.now() < until) {
    const sig = [exists(asarPath()) ? sha256File(asarPath()) : 'no-asar', exists(hostBinary()) ? sha256File(hostBinary()) : 'no-bin', readHostVersion() || 'no-ver'].join(':');
    const anyApp = processRunning(); const anyInstaller = runPwsh("(Get-Process -Name 'Antigravity*','*setup*','installer' -ErrorAction SilentlyContinue | Where-Object {$_.Name -notmatch 'AntigravityCNToolbox'} | Measure-Object).Count", { timeout: 8000 });
    if (sig === lastSig && !anyApp) stable++; else { stable = 0; lastSig = sig; }
    if (stable >= 4 && sig !== '') return { finished: true, signature: sig, waitedMs: timeoutMs - (until - Date.now()) };
    await sleep(900);
  }
  return { finished: false, signature: lastSig };
}
