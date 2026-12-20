import fs from 'node:fs';
import path from 'node:path';
import { STATE_DIR, appRoot, antigravityExe, readConfig, readHostVersion, exists, ensureDir, run, runPwsh, sha512Base64File, sha256File, cmpVersion, appendLog, sleep } from './core.mjs';
import { checkAntigravityUpdate } from './updates.mjs';
import { downloadFile } from './selfupdate.mjs';
import { createSnapshot, restoreSnapshot, repairAll, stopAntigravity, launchAntigravity, processRunning } from './repair.mjs';

export function fileProductVersion(p) {
  const r = runPwsh("(Get-Item -LiteralPath '" + String(p).replace(/'/g, "''") + "').VersionInfo.ProductVersion", { timeout: 10000 }); return (r.stdout || '').trim() || null;
}

export async function upgradeAntigravity(opts = {}) {
  const cfg = readConfig(); const current = readHostVersion(); let manifest = null; let target = null; let installer = opts.installer || null; let expectedSha512 = null; let downloadUrl = null;
  if (opts.manifest) { manifest = opts.manifest; target = manifest.latest || null; }
  if (!opts.force && !opts.manifest) {
    const u = await checkAntigravityUpdate(cfg, opts); manifest = u; target = u.latest;
    if (!installer && !u.updateAvailable) return { ok: true, updated: false, reason: 'up-to-date', current, latest: u.latest, error: u.error || null };
    if (!target) target = opts.targetVersion || current; downloadUrl = u.downloadUrl; expectedSha512 = u.sha512;
  } else if (!target) target = opts.targetVersion || current;
  const log = []; const push = (stage, value) => { log.push({ stage, ...(typeof value === 'string' ? { detail: value } : value) }); appendLog('upgrade ' + stage, typeof value === 'string' ? { detail: value } : value); };
  if (opts.dryRun) return { ok: true, dryRun: true, current, target, downloadUrl, installer, stages: log };
  let stagedOldDir = null; let uninstallKey = null; let registryBackup = null; let preSnapId = null;
  try {
    ensureDir(path.join(STATE_DIR, 'downloads'));
    if (!installer) {
      if (!downloadUrl) throw new Error('Official manifest did not provide a download URL');
      installer = path.join(STATE_DIR, 'downloads', 'Antigravity-' + target + '.exe');
      if (!exists(installer) || (expectedSha512 && sha512Base64File(installer) !== expectedSha512)) { push('download', { url: downloadUrl, dest: installer }); await downloadFile(downloadUrl, installer, { timeoutMs: 600000 }); }
      if (expectedSha512) { const actual = sha512Base64File(installer); if (actual !== expectedSha512) { try { fs.rmSync(installer, { force: true }); } catch {} throw new Error('Official installer SHA-512 mismatch'); } push('verifyInstaller', { sha512Ok: true }); }
    } else { if (!exists(installer)) throw new Error('Installer not found: ' + installer); const resolved = path.resolve(installer); installer = resolved; }
    const ver = fileProductVersion(installer); push('installer', { path: installer, productVersion: ver, size: fs.statSync(installer).size, sha256: sha256File(installer) });
    if (target && ver && cmpVersion(ver, target) !== 0) throw new Error('Installer version ' + ver + ' does not match target ' + target);
    const preSnap = createSnapshot('pre-upgrade-from-' + current + '-to-' + target); preSnapId = preSnap.id; push('preUpgradeSnapshot', { id: preSnap.id });
    if (processRunning()) { push('stopHost', stopAntigravity()); await sleep(1500); }
    // Official electron-builder NSIS tries to run the OLD bundled uninstaller before overwriting.
    // That legacy uninstaller can return code 2 on this host (locked/read-only/modified old files).
    // Strategy: keep the entire old installation as a same-volume rollback directory, export+remove
    // its HKCU uninstall registration, then let the official installer perform a clean fresh install.
    // Nothing from the old copy is executed or deleted before the replacement is verified.
    if (opts.stageOld !== false) {
      const found = runPwsh("Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall' -ErrorAction SilentlyContinue | ForEach-Object { $v = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue; if ($v.DisplayName -like 'Antigravity 2.*') { $_.PSChildName } } | Select-Object -First 1", { timeout: 15000 });
      uninstallKey = (found.stdout || '').trim().split(/\r?\n/)[0] || null;
      if (uninstallKey) {
        registryBackup = path.join(STATE_DIR, 'snapshots', preSnap.id, 'uninstall-registry.reg');
        const ex = run('reg.exe', ['export', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + uninstallKey, registryBackup, '/y'], { timeout: 15000 });
        if (ex.status !== 0) throw new Error('Could not export uninstall registry: ' + ex.stderr);
        const del = run('reg.exe', ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + uninstallKey, '/f'], { timeout: 15000 });
        if (del.status !== 0) throw new Error('Could not stage uninstall registry: ' + del.stderr);
      }
      stagedOldDir = path.join(path.dirname(appRoot()), path.basename(appRoot()) + '.pre-toolbox-upgrade-' + Date.now());
      try { fs.renameSync(appRoot(), stagedOldDir); } catch (e) { stagedOldDir = null; throw new Error('Could not stage old installation aside: ' + String(e.message || e)); }
      push('stageOldInstallation', { stagedOldDir, previousUninstallKey: uninstallKey, registryBackup });
    }
    push('installBegin', { silent: true, perUser: true, cleanFreshInstall: Boolean(stagedOldDir) });
    let ir = run(installer, ['/S', '/currentuser'], { timeout: 600000 });
    push('installEnd', { exitCode: ir.status, ms: ir.ms, stderrTail: (ir.stderr || '').slice(-600) });
    if (ir.status === 0 && stagedOldDir && !exists(path.join(appRoot(), 'Antigravity.exe'))) { await sleep(2500); }
    if (ir.status !== 0) throw new Error('Installer exited with code ' + ir.status);
    if (stagedOldDir && !exists(antigravityExe())) throw new Error('Fresh installer exited 0 but Antigravity.exe is missing');
    await sleep(2500); const installedVer = readHostVersion(); push('installedVersion', { version: installedVer, expected: target });
    if (target && installedVer && cmpVersion(installedVer, target) !== 0) throw new Error('Host version after install is ' + installedVer + ', expected ' + target);
    const rep = await repairAll({ reason: 'host-upgrade-' + current + '-to-' + installedVer, force: true, relaunch: false }); push('repair', { ok: rep.ok, error: rep.error || null, snapshot: rep.snapshot, rolledBack: rep.rolledBack });
    if (!rep.ok) throw new Error('Post-upgrade repair failed: ' + (rep.error || 'unknown'));
    if (stagedOldDir && exists(stagedOldDir)) { try { fs.rmSync(stagedOldDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); push('removeStagedOldInstallation', { dir: stagedOldDir }); } catch (ce) { push('removeStagedOldInstallationWarning', { dir: stagedOldDir, error: String(ce.message || ce) }); } }
    const pid = launchAntigravity(); push('relaunch', { pid });
    return { ok: true, updated: true, from: current, to: installedVer, installer: { path: installer, version: ver, sha256: sha256File(installer) }, preUpgradeSnapshot: preSnap.id, repair: rep, pid, stages: log };
  } catch (e) {
    const error = String(e.message || e); push('error', { error }); let restored = null;
    if (preSnapId) {
      try {
        if (stagedOldDir && exists(stagedOldDir)) {
          let failedDir = null;
          if (exists(appRoot())) { failedDir = path.join(path.dirname(appRoot()), path.basename(appRoot()) + '.failed-toolbox-upgrade-' + Date.now()); try { fs.renameSync(appRoot(), failedDir); } catch { try { fs.rmSync(appRoot(), { recursive: true, force: true, maxRetries: 6, retryDelay: 400 }); } catch {} failedDir = null; } }
          fs.renameSync(stagedOldDir, appRoot()); stagedOldDir = null; push('restoreOldInstallationDir', { restoredTo: appRoot() });
          if (failedDir) { try { fs.rmSync(failedDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 }); push('removeFailedNewInstallation', { dir: failedDir }); } catch (fe) { push('removeFailedNewInstallationWarning', { dir: failedDir, error: String(fe.message || fe) }); } }
        }
        if (uninstallKey && registryBackup && exists(registryBackup)) { const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + uninstallKey; run('reg.exe', ['delete', key, '/f'], { timeout: 15000 }); const im = run('reg.exe', ['import', registryBackup], { timeout: 15000 }); push('restoreUninstallRegistry', { key: uninstallKey, exitCode: im.status }); }
        restored = restoreSnapshot(preSnapId); push('rollbackPreUpgrade', restored); const pid = launchAntigravity(); push('relaunchRolledBack', { pid });
      } catch (re) { push('rollbackError', { error: String(re.message || re) }); }
    }
    appendLog('upgrade failed', { error, restored }); return { ok: false, error, restored: restored?.restored || null, stages: log };
  }
}
