import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ROOT, STATE_DIR, ensureDir, run, sha256File, normalizeVersion, appendLog, readConfig } from './core.mjs';
import { checkToolboxUpdate, httpGetText } from './updates.mjs';

export async function downloadFile(url, dest, { timeoutMs = 300000, proxy } = {}) {
  ensureDir(path.dirname(dest));
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(?::|\/)/i.test(url)) { const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), timeoutMs); try { const res = await fetch(url, { signal: ctrl.signal }); if (!res.ok) throw new Error('HTTP ' + res.status); fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer())); return { dest, size: fs.statSync(dest).size }; } finally { clearTimeout(timer); } }
  const args = ['-sS', '-L', '--fail', '--connect-timeout', '20', '--max-time', String(Math.ceil(timeoutMs / 1000)), '-A', 'antigravity-cn-toolbox/1.0', '-o', dest];
  let proxyUrl = proxy; if (proxyUrl === undefined) { const cfg = readConfig(); proxyUrl = cfg.modules?.agarmor?.proxy || ''; }
  if (proxyUrl) args.push('-x', proxyUrl);
  args.push(url); const r = run('curl.exe', args, { timeout: timeoutMs + 5000 });
  if (r.status !== 0 || !fs.existsSync(dest)) throw new Error('Download failed: ' + (r.stderr || r.error || 'curl exit ' + r.status)); return { dest, size: fs.statSync(dest).size };
}

export async function resolveReleaseChecksum(release, archiveName, opts = {}) {
  if (release.archive?.digest?.startsWith('sha256:')) return release.archive.digest.slice(7).toLowerCase();
  if (release.checksums?.url) { const res = await httpGetText(release.checksums.url, { proxy: opts.proxy }); if (res.ok) { for (const line of res.body.split(/\r?\n/)) { const m = line.trim().match(/^([a-f0-9]{64})\s+[* ]?(.+)$/i); if (m && path.basename(m[2]) === archiveName) return m[1].toLowerCase(); } } }
  return null;
}

export async function stageToolboxUpdate(release, workDir, opts = {}) {
  if (!release.archive?.url) throw new Error('Release has no toolbox ZIP asset');
  const dl = ensureDir(path.join(workDir || path.join(STATE_DIR, 'updates'), 'toolbox-' + (release.latest || 'latest')));
  const zip = path.join(dl, release.archive.name || 'toolbox.zip'); const expected = await resolveReleaseChecksum(release, path.basename(zip), opts); if (!expected) throw new Error('No SHA-256 digest/checksum available for toolbox archive');
  await downloadFile(release.archive.url, zip, { timeoutMs: 180000, proxy: opts.proxy }); const actual = sha256File(zip); if (actual !== expected) { fs.rmSync(zip, { force: true }); throw new Error('Toolbox archive SHA-256 mismatch'); }
  const extractDir = path.join(dl, 'extract'); fs.rmSync(extractDir, { recursive: true, force: true }); ensureDir(extractDir);
  const t = run('tar.exe', ['-xf', zip, '-C', extractDir], { timeout: 60000 }); if (t.status !== 0) throw new Error('Archive extraction failed: ' + (t.stderr || t.error));
  let pkgDir = null;
  const walk = (dir, depth) => { if (depth > 3 || pkgDir) return; for (const ent of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, ent.name); if (ent.isDirectory()) walk(p, depth + 1); else if (ent.name === 'package.json' && depth <= 2) { try { const pj = JSON.parse(fs.readFileSync(p, 'utf8')); if (pj.name === 'antigravity-cn-toolbox') { pkgDir = dir; return; } } catch {} } } };
  walk(extractDir, 0); if (!pkgDir) throw new Error('Toolbox package.json not found after extraction');
  const stagedVersion = normalizeVersion(JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8')).version); if (release.latest && normalizeVersion(release.latest) !== stagedVersion) throw new Error('Release version mismatch: ' + release.latest + ' vs ' + stagedVersion);
  for (const req of ['bin/antigravity-toolbox.mjs', 'vendor/localization/localization_engine.js', 'vendor/agarmor/bin/agarmor.mjs', 'vendor/region/bin/agy-unlock-2.42.0.exe']) if (!fs.existsSync(path.join(pkgDir, req))) throw new Error('Staged toolbox missing ' + req);
  return { ok: true, zip, sha256: actual, expected, stagedVersion, dir: pkgDir };
}

export function applyStagedToolbox(stagedDir, targetRoot = ROOT) {
  const skipTop = new Set(['state', 'logs', '.git']); let copied = 0;
  for (const ent of fs.readdirSync(stagedDir, { withFileTypes: true })) {
    if (skipTop.has(ent.name)) continue; const src = path.join(stagedDir, ent.name), dst = path.join(targetRoot, ent.name);
    if (ent.name === 'vendor') { for (const vend of fs.readdirSync(src, { withFileTypes: true })) { if (!vend.isDirectory()) continue; const vsrc = path.join(src, vend.name), vdst = path.join(dst, vend.name); fs.mkdirSync(vdst, { recursive: true }); for (const item of fs.readdirSync(vsrc, { withFileTypes: true })) { if ((vend.name === 'agarmor' && ['state', 'logs'].includes(item.name)) || item.name === '.git') continue; fs.cpSync(path.join(vsrc, item.name), path.join(vdst, item.name), { recursive: true, force: true }); copied++; } } continue; }
    if (ent.name === 'scripts') {
      // run-hidden.exe can be executing as the persistent proxy task's GUI-subsystem supervisor.
      // Windows forbids overwriting its image: skip byte-identical files, defer changed ones to .next.
      fs.mkdirSync(dst, { recursive: true });
      for (const item of fs.readdirSync(src, { withFileTypes: true })) {
        const s = path.join(src, item.name), d = path.join(dst, item.name);
        if (item.isFile() && fs.existsSync(d)) { try { if (sha256File(s) === sha256File(d)) { copied++; continue; } } catch {} }
        try { fs.cpSync(s, d, { recursive: true, force: true }); copied++; }
        catch (e) { if (['EBUSY', 'EPERM', 'EPIPE', 'EACCES'].includes(e.code) && item.isFile()) { const next = d + '.next'; fs.copyFileSync(s, next); appendLog('self-update deferred locked file', { file: d, next, code: e.code }); copied++; } else throw e; }
      }
      continue;
    }
    fs.cpSync(src, dst, { recursive: true, force: true }); copied++;
  }
  appendLog('self-update applied', { stagedDir, targetRoot, copied }); return { ok: true, copied, targetRoot };
}

export async function runSelfUpdate({ apply = false, release = null, targetRoot = ROOT, workDir } = {}) {
  const rel = release || await checkToolboxUpdate(); if (!rel.updateAvailable && !release) return { ok: true, updated: false, reason: 'up-to-date', current: rel.current, latest: rel.latest };
  if (!apply) return { ok: true, updated: false, dryRun: true, current: rel.current, latest: rel.latest, archive: rel.archive };
  const staged = await stageToolboxUpdate(rel, workDir); if (targetRoot !== ROOT) { const res = applyStagedToolbox(staged.dir, targetRoot); return { ok: true, updated: true, from: rel.current, to: staged.stagedVersion, archiveSha256: staged.sha256, ...res }; }
  return { ok: true, updated: true, staged }; // caller finalizes live root after process exit via applyStagedToolbox
}
