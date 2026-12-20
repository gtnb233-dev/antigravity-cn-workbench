import fs from 'node:fs';
import path from 'node:path';
import { STATE_DIR, readConfig, readHostVersion, exists, ensureDir, run, runPwsh, sha512Base64File, sha256File, cmpVersion, appendLog, sleep } from './core.mjs';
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
    const preSnap = createSnapshot('pre-upgrade-from-' + current + '-to-' + target); push('preUpgradeSnapshot', { id: preSnap.id });
    if (processRunning()) { push('stopHost', stopAntigravity()); await sleep(1500); }
    push('installBegin', { silent: true, perUser: true });
    // This workstation's Antigravity is a per-user install. Even from an elevated shell,
    // electron-builder NSIS must be told /currentuser or it tries to uninstall an all-users copy and fails with code 2.
    const ir = run(installer, ['/S', '/currentuser'], { timeout: 600000 }); push('installEnd', { exitCode: ir.status, ms: ir.ms, stderrTail: (ir.stderr || '').slice(-600) }); if (ir.status !== 0) throw new Error('Installer exited with code ' + ir.status);
    await sleep(3500); const installedVer = readHostVersion(); push('installedVersion', { version: installedVer, expected: target });
    if (target && installedVer && cmpVersion(installedVer, target) !== 0) throw new Error('Host version after install is ' + installedVer + ', expected ' + target);
    const rep = await repairAll({ reason: 'host-upgrade-' + current + '-to-' + installedVer, force: true, relaunch: false }); push('repair', { ok: rep.ok, error: rep.error || null, snapshot: rep.snapshot, rolledBack: rep.rolledBack });
    if (!rep.ok) throw new Error('Post-upgrade repair failed: ' + (rep.error || 'unknown'));
    const pid = launchAntigravity(); push('relaunch', { pid });
    return { ok: true, updated: true, from: current, to: installedVer, installer: { path: installer, version: ver, sha256: sha256File(installer) }, preUpgradeSnapshot: preSnap.id, repair: rep, pid, stages: log };
  } catch (e) {
    const error = String(e.message || e); push('error', { error }); let restored = null;
    if (log.some(x => x.stage === 'preUpgradeSnapshot')) { try { restored = restoreSnapshot('latest'); push('rollbackPreUpgrade', restored); const pid = launchAntigravity(); push('relaunchRolledBack', { pid }); } catch (re) { push('rollbackError', { error: String(re.message || re) }); } }
    appendLog('upgrade failed', { error, restored }); return { ok: false, error, restored: restored?.restored || null, stages: log };
  }
}
